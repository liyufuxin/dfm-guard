#!/usr/bin/env node
/**
 * DFM Guard MCP Server（stdio，零依赖）。
 *
 * 协议：JSON-RPC 2.0，按行分隔（MCP 的 stdio 传输）。只实现 tools 能力。
 * 目的：让任意 Agent（Claude / MiniMax / DeepSeek / 本地模型）直接把"这块板能不能做"当成一个工具调用，
 * 而不是让模型自己拼接命令行。
 */
import { loadBoard } from '../reader/project.mjs';
import { summarize } from '../reader/model.mjs';
import { renderMarkdown } from '../report/markdown.mjs';
import { buildReport } from '../core/report.mjs';
import { compareReports } from '../core/compare.mjs';
import { renderCompareMarkdown } from '../report/compare-md.mjs';
import { makeProfile } from '../rules/index.mjs';
import { queryRules, renderRuleText } from '../rules/query.mjs';
import { verify } from '../verify/gate.mjs';
import { renderVerifyMarkdown } from '../verify/report.mjs';

export { buildReport };

const SERVER_INFO = { name: 'dfm-guard', version: '0.4.0' };
const PROTOCOL_VERSION = '2024-11-05';

const TOOLS = [
  {
    name: 'dfm_check',
    description:
      '检查一块嘉立创EDA专业版工程（.eprj3 目录或文件）的可制造性风险。返回结构化 JSON：结论、P0/P1/P2 计数、逐条违规（规则ID、层、坐标mm、实测值、阈值、修复建议、工艺依据链接）。只读，不修改工程。',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string', description: '工程目录或 .eprj3 文件路径' },
        copperOz: { type: 'number', description: '铜厚（oz），默认 1；2 会收紧线宽与阻焊桥下限', default: 1 },
        solderMask: {
          type: 'string',
          description: '阻焊颜色：green/blue/red/white/black，默认 green；白/黑油阻焊桥更严',
          default: 'green',
        },
      },
      required: ['project'],
    },
  },
  {
    name: 'dfm_dump',
    description: '只读解析工程 PCB 源文件，返回板级统计（走线/过孔/焊盘/丝印/覆铜数量、最小线宽、最小环宽、板框尺寸、解析警告）。用于确认工具是否读到了数据。',
    inputSchema: {
      type: 'object',
      properties: { project: { type: 'string', description: '工程目录或 .eprj3 文件路径' } },
      required: ['project'],
    },
  },
  {
    name: 'dfm_explain',
    description: '同上检查，但输出 Markdown 版整改清单（按 P0→P2 分组），适合直接展示给人看或让模型接着写修复步骤。',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string' },
        copperOz: { type: 'number', default: 1 },
        solderMask: { type: 'string', default: 'green' },
      },
      required: ['project'],
    },
  },
  {
    name: 'dfm_verify_claim',
    description:
      '外部验证钩子：核对「AI 自己的完工声明」与独立算出的外部信号是否一致。传入声明文件（JSON: {model, task, claims:[{id,kind,value|assert,net,currentA,maxTempC}]}）与工程路径。返回 decision=SIGNED / SIGNED_WITH_GAPS / NOT_SIGNED / REFUSED 及逐条比对。REFUSED 时不得把任务标记为完成，必须先给出差异解释再复验。默认不连 EDA 客户端，因此 drc_pass 这类声明会判为不可核实（不签字）。',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string', description: '工程目录或 .eprj3 文件路径' },
        claimsFile: { type: 'string', description: '声明文件路径（JSON）' },
        baseline: { type: 'string', description: '可选：变更前基线快照，用于锁定项比对' },
        explain: { type: 'string', description: '可选：AI 对上次差异的解释文件（Markdown/文本）' },
        copperOz: { type: 'number', default: 1 },
        solderMask: { type: 'string', default: 'green' },
        allowUnverified: { type: 'boolean', description: '是否接受"带缺口签字"（默认 false，不可核实即不签字）' },
      },
      required: ['project', 'claimsFile'],
    },
  },
  {
    name: 'dfm_compare',
    description:
      '对比两个版本的 DFM 风险差异（改前 vs 改后）：返回新增 / 消失 / 同一处变化 三组，以及 regressed 标志。regressed=true 表示改后引入了原来没有的 P0，迭代时必须先解释这处新增再继续。容差默认 1mm：同一规则内坐标距离 ≤ 容差视为同一处问题，超出则拆成"消失+新增"，工具不猜测它是被移动了。',
    inputSchema: {
      type: 'object',
      properties: {
        projectBefore: { type: 'string', description: '改前：工程目录或 .eprj3 文件路径' },
        projectAfter: { type: 'string', description: '改后：工程目录或 .eprj3 文件路径' },
        copperOz: { type: 'number', default: 1 },
        solderMask: { type: 'string', default: 'green' },
        tolerance: { type: 'number', description: '同一问题的坐标容差（mm），默认 1', default: 1 },
        format: { type: 'string', description: 'json（默认）或 md', default: 'json' },
      },
      required: ['projectBefore', 'projectAfter'],
    },
  },
  {
    name: 'dfm_query_rule',
    description:
      '查询 DFM 规则的阈值与出处，返回结构化事实：规则ID、级别、依据说明、当前工艺档下的具体阈值、来源文档标题与链接、抓取日期、置信度（doc/industry/assumption）。可传 ruleId 精确查，也可传 query 用中文关键词模糊查。只返回已收录的事实，查不到返回 found=false 与 missing 说明——不会编造阈值。',
    inputSchema: {
      type: 'object',
      properties: {
        ruleId: { type: 'string', description: '如 DFM-W01；不传则返回全部规则' },
        query: { type: 'string', description: '中文关键词，如"线宽""阻焊桥""Mark"' },
        copperOz: { type: 'number', default: 1 },
        solderMask: { type: 'string', default: 'green' },
        format: { type: 'string', description: 'json（默认）或 md', default: 'json' },
      },
      required: [],
    },
  },
];

/** 纯函数式处理一次 JSON-RPC 请求，返回响应对象（或 null 表示通知） */
export function handleRequest(req) {
  if (!req || req.jsonrpc !== '2.0') return rpcError(req?.id ?? null, -32600, 'Invalid Request');
  const { id, method, params } = req;

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: params?.protocolVersion || PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
      },
    };
  }
  if (method === 'notifications/initialized' || method === 'initialized') return null;
  if (method === 'ping') return { jsonrpc: '2.0', id, result: {} };
  if (method === 'tools/list') return { jsonrpc: '2.0', id, result: { tools: TOOLS } };

  if (method === 'tools/call') {
    const name = params?.name;
    const args = params?.arguments || {};
    try {
      if (name === 'dfm_check') {
        const report = buildReport(args);
        return textResult(id, JSON.stringify(report, null, 2));
      }
      if (name === 'dfm_dump') {
        const loaded = loadBoard(args.project);
        return textResult(
          id,
          JSON.stringify(
            { project: loaded.project, recordCount: loaded.recordCount, model: summarize(loaded.model) },
            null,
            2
          )
        );
      }
      if (name === 'dfm_explain') {
        return textResult(id, renderMarkdown(buildReport(args)));
      }
      if (name === 'dfm_verify_claim') {
        const report = verify({
          project: args.project,
          claimsFile: args.claimsFile,
          baseline: args.baseline || null,
          explain: args.explain || null,
          copperOz: args.copperOz ?? 1,
          solderMask: args.solderMask || 'green',
          allowUnverified: Boolean(args.allowUnverified),
        });
        const fmt = args.format === 'md' ? renderVerifyMarkdown(report) : JSON.stringify(report, null, 2);
        return textResult(id, fmt);
      }
      if (name === 'dfm_compare') {
        const before = buildReport({
          project: args.projectBefore,
          copperOz: args.copperOz ?? 1,
          solderMask: args.solderMask || 'green',
        });
        const after = buildReport({
          project: args.projectAfter,
          copperOz: args.copperOz ?? 1,
          solderMask: args.solderMask || 'green',
        });
        const cmp = compareReports(before, after, { tolerance: args.tolerance ?? 1 });
        return textResult(
          id,
          args.format === 'md' ? renderCompareMarkdown(cmp) : JSON.stringify(cmp, null, 2)
        );
      }
      if (name === 'dfm_query_rule') {
        const profile = makeProfile({
          copperOz: args.copperOz ?? 1,
          solderMask: args.solderMask || 'green',
        });
        const res = queryRules({ ruleId: args.ruleId, q: args.query, profile });
        return textResult(id, args.format === 'md' ? renderRuleText(res) : JSON.stringify(res, null, 2));
      }
      return rpcError(id, -32602, `未知工具：${name}`);
    } catch (e) {
      return {
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: `检查失败：${e.message}` }], isError: true },
      };
    }
  }

  return rpcError(id, -32601, `Method not found: ${method}`);
}

const textResult = (id, text) => ({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }] } });
const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

/** stdio 主循环：逐行读 JSON-RPC，逐行写响应 */
export function startStdio(input = process.stdin, output = process.stdout) {
  let buffer = '';
  input.setEncoding('utf8');
  input.on('data', (chunk) => {
    buffer += chunk;
    let idx;
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line) continue;
      let res;
      try {
        res = handleRequest(JSON.parse(line));
      } catch (e) {
        res = rpcError(null, -32700, `Parse error: ${e.message}`);
      }
      if (res) output.write(`${JSON.stringify(res)}\n`);
    }
  });
}

if (process.argv[1] && process.argv[1].endsWith('server.mjs')) startStdio();

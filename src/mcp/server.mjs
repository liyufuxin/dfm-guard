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
import { verify } from '../verify/gate.mjs';
import { renderVerifyMarkdown } from '../verify/report.mjs';

export { buildReport };

const SERVER_INFO = { name: 'dfm-guard', version: '0.3.0' };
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

#!/usr/bin/env node
/**
 * dfm-guard CLI
 *   dump  <项目路径>                     打印板级模型摘要（数据层自检）
 *   check <项目路径> [选项]              跑 DFM 规则，P0 => 退出码 1
 *   mcp                                 以 MCP server（stdio）启动，供任意 Agent 调用
 *
 * check 选项：--json  --format md  --copper 1|2  --solder-mask green|white|black|blue|red
 */
import { loadBoard } from '../reader/project.mjs';
import { summarize } from '../reader/model.mjs';
import { buildReport } from '../core/report.mjs';
import { renderMarkdown } from '../report/markdown.mjs';
import { startStdio } from '../mcp/server.mjs';
import { interpret } from '../ai/interpret.mjs';

const argv = process.argv.slice(2);
const cmd = argv[0];
const target = argv[1];

/** 解析 `--key value` 与开关式 `--json` */
function parseFlags(rest) {
  const out = { _: [] };
  for (let i = 0; i < rest.length; i += 1) {
    const a = rest[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = rest[i + 1];
      if (next && !next.startsWith('--')) {
        out[key] = next;
        i += 1;
      } else out[key] = true;
    } else out._.push(a);
  }
  return out;
}

function die(msg, code = 2) {
  console.error(`\n[dfm-guard] ${msg}\n`);
  process.exit(code);
}

if (cmd === 'mcp') {
  startStdio();
} else {
  run();
}

function run() {  if (!cmd || !target) {
    die(
      '用法：dfm-guard dump|check <工程目录或.eprj3文件> [--json] [--format md] [--copper 2] [--solder-mask white]\n      dfm-guard mcp'
    );
  }

  const flags = parseFlags(argv.slice(2));

  if (cmd === 'dump') {
    let loaded;
    try {
      loaded = loadBoard(target);
    } catch (e) {
      die(e.message);
    }
    console.log(
      JSON.stringify(
        { project: loaded.project, recordCount: loaded.recordCount, model: summarize(loaded.model) },
        null,
        2
      )
    );
    process.exit(0);
  }

  if (cmd === 'check') {
    let report;
    try {
      report = buildReport({
        project: target,
        copperOz: flags.copper ? Number(flags.copper) : 1,
        solderMask: flags['solder-mask'] || 'green',
      });
    } catch (e) {
      die(e.message);
    }

    if (flags.json) {
      console.log(JSON.stringify(report, null, 2));
    } else if (flags.format === 'md') {
      console.log(renderMarkdown(report));
    } else {
      const s = report.summary;
      console.log(`\n  DFM 检查 · ${report.project.name} / ${report.project.pcb}`);
      console.log(
        `  工艺 ${report.process.copperOz}oz · ${report.process.solderMask} 油 · 阻焊桥下限 ${report.process.maskBridgeMin}mm`
      );
      console.log(`  结论 ${s.verdict}   P0=${s.P0} P1=${s.P1} P2=${s.P2}   共 ${s.total} 条\n`);
      for (const f of report.findings) {
        console.log(`  [${f.severity}] ${f.ruleId} ${f.message}`);
        console.log(`        位置 (${f.location.x}, ${f.location.y})mm · ${f.suggestion}`);
      }
      if (!report.findings.length) console.log('  未发现该工艺档位下的可制造性风险。\n');
      else console.log('');
    }
    if (flags.ai) {
      runAi(report, flags).then(() => process.exit(report.summary.P0 > 0 ? 1 : 0));
      return;
    }
    process.exit(report.summary.P0 > 0 ? 1 : 0);
  }

  die(`未知命令：${cmd}`);
}

/** AI 解读：把报告交给指定厂商，失败不改变退出码（报告本身已是完整结论） */
async function runAi(report, flags) {
  const provider = flags.ai === true ? 'deepseek' : flags.ai;
  console.log(`\n  ── AI 解读（${provider}）${flags['ai-model'] ? ` · ${flags['ai-model']}` : ''}\n`);
  try {
    const out = await interpret(report, { provider, model: flags['ai-model'] });
    console.log(out.text);
    console.log('');
  } catch (e) {
    console.error(`  [AI 解读失败] ${e.message}\n`);
  }
}

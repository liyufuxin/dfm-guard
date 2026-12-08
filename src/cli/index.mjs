#!/usr/bin/env node
/**
 * dfm-guard CLI
 *   dump  <项目路径>            打印板级模型摘要（数据层自检）
 *   check <项目路径> [--json]   跑 DFM 规则，P0 => 退出码 1
 */
import { loadBoard } from '../reader/project.mjs';
import { summarize } from '../reader/model.mjs';
import { runRules, DEFAULT_PROFILE } from '../rules/index.mjs';

const argv = process.argv.slice(2);
const cmd = argv[0];
const target = argv[1];
const flags = new Set(argv.slice(2));

function die(msg, code = 2) {
  console.error(`\n[dfm-guard] ${msg}\n`);
  process.exit(code);
}

if (!cmd || !target) {
  die('用法：dfm-guard dump|check <工程目录或.eprj3文件> [--json]');
}

let loaded;
try {
  loaded = loadBoard(target);
} catch (e) {
  die(e.message);
}

if (cmd === 'dump') {
  const out = {
    project: loaded.project,
    recordCount: loaded.recordCount,
    model: summarize(loaded.model),
  };
  console.log(JSON.stringify(out, null, 2));
  process.exit(0);
}

if (cmd === 'check') {
  const result = runRules(loaded.model, DEFAULT_PROFILE);
  const report = {
    schemaVersion: '1.0',
    tool: { name: 'dfm-guard', version: '0.1.0' },
    project: loaded.project,
    process: {
      profile: DEFAULT_PROFILE.name,
      copperOz: DEFAULT_PROFILE.copperOz,
      solderMask: DEFAULT_PROFILE.solderMask,
    },
    summary: result.summary,
    findings: result.findings,
  };

  if (flags.has('--json')) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    const s = report.summary;
    console.log(`\n  DFM 检查 · ${report.project.name} / ${report.project.pcb}`);
    console.log(`  结论 ${s.verdict}   P0=${s.P0} P1=${s.P1} P2=${s.P2}   共 ${s.total} 条\n`);
    for (const f of report.findings) {
      console.log(`  [${f.severity}] ${f.ruleId} ${f.message}`);
      console.log(`        位置 (${f.location.x}, ${f.location.y})mm · ${f.suggestion}`);
    }
    if (!report.findings.length) console.log('  未发现常规档下的可制造性风险。\n');
    else console.log('');
  }
  process.exit(result.summary.P0 > 0 ? 1 : 0);
}

die(`未知命令：${cmd}`);

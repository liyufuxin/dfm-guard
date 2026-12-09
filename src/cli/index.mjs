#!/usr/bin/env node
/**
 * dfm-guard CLI
 *   dump  <项目路径>                          打印板级模型摘要（数据层自检）
 *   check <项目路径> [选项]                   跑 DFM 规则，P0 => 退出码 1
 *
 * 选项：--json  --copper 1|2  --solder-mask green|white|black|blue|red
 */
import { loadBoard } from '../reader/project.mjs';
import { summarize } from '../reader/model.mjs';
import { runRules, DEFAULT_PROFILE, makeProfile, maskBridgeMin } from '../rules/index.mjs';

const argv = process.argv.slice(2);
const cmd = argv[0];
const target = argv[1];

if (!cmd || !target) die('用法：dfm-guard dump|check <工程目录或.eprj3文件> [--json] [--copper 2] [--solder-mask white]');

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

const flags = parseFlags(argv.slice(2));

function die(msg, code = 2) {
  console.error(`\n[dfm-guard] ${msg}\n`);
  process.exit(code);
}

let loaded;
try {
  loaded = loadBoard(target);
} catch (e) {
  die(e.message);
}

if (cmd === 'dump') {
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
  const profile =
    flags.copper || flags['solder-mask'] || flags.process
      ? makeProfile({
          copperOz: flags.copper ? Number(flags.copper) : 1,
          solderMask: flags['solder-mask'] || 'green',
          name: flags.process,
        })
      : DEFAULT_PROFILE;

  const result = runRules(loaded.model, profile);
  const report = {
    schemaVersion: '1.1',
    tool: { name: 'dfm-guard', version: '0.2.0' },
    project: loaded.project,
    process: {
      profile: profile.name,
      copperOz: profile.copperOz,
      solderMask: profile.solderMask,
      maskBridgeMin: maskBridgeMin(profile),
      minTrackWidth: profile.minTrackWidth,
    },
    summary: result.summary,
    findings: result.findings,
  };

  if (flags.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    const s = report.summary;
    console.log(`\n  DFM 检查 · ${report.project.name} / ${report.project.pcb}`);
    console.log(
      `  工艺 ${profile.copperOz}oz · ${profile.solderMask} 油 · 阻焊桥下限 ${report.process.maskBridgeMin}mm`
    );
    console.log(`  结论 ${s.verdict}   P0=${s.P0} P1=${s.P1} P2=${s.P2}   共 ${s.total} 条\n`);
    for (const f of report.findings) {
      console.log(`  [${f.severity}] ${f.ruleId} ${f.message}`);
      console.log(`        位置 (${f.location.x}, ${f.location.y})mm · ${f.suggestion}`);
    }
    if (!report.findings.length) console.log('  未发现该工艺档位下的可制造性风险。\n');
    else console.log('');
  }
  process.exit(result.summary.P0 > 0 ? 1 : 0);
}

die(`未知命令：${cmd}`);

#!/usr/bin/env node
/**
 * dfm-guard CLI
 *   dump     <项目路径>                  打印板级模型摘要（数据层自检）
 *   check    <项目路径> [选项]           跑 DFM 规则，P0 => 退出码 1
 *   baseline <项目路径> [--out f]        生成锁定项基线快照
 *   verify   <项目路径> --claim f        外部验证钩子：核对 AI 声明，不一致则拒绝签字
 *   compare  <改前> <改后> [选项]        版本对比：新增 P0 => 退出码 1（可挂 CI）
 *   rule     [--id DFM-x01] [--q 关键词] 查规则阈值与出处（事实查询，不调模型）
 *   mcp                                  以 MCP server（stdio）启动，供任意 Agent 调用
 *
 * check  选项：--json  --format md  --copper 1|2  --solder-mask green|white|black|blue|red
 * verify 选项：--claim f  --baseline f  --explain f  --allow-unverified  --with-dfm  --json  --format md
 * compare 选项：--json  --format md  --out f  --tolerance 1.0  --copper 1|2  --solder-mask
 * rule   选项：--id DFM-W01  --q 线宽  --list  --json  --copper 1|2  --solder-mask
 */
import { writeFileSync } from 'node:fs';
import { loadBoard } from '../reader/project.mjs';
import { summarize } from '../reader/model.mjs';
import { buildReport } from '../core/report.mjs';
import { compareReports } from '../core/compare.mjs';
import { renderMarkdown } from '../report/markdown.mjs';
import { renderCompareMarkdown } from '../report/compare-md.mjs';
import { makeProfile } from '../rules/index.mjs';
import { queryRules, renderRuleText } from '../rules/query.mjs';
import { startStdio } from '../mcp/server.mjs';
import { interpret } from '../ai/interpret.mjs';
import { verify, buildBaseline } from '../verify/gate.mjs';
import { renderVerifyMarkdown } from '../verify/report.mjs';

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

function run() {
  const NEED_TARGET = new Set(['dump', 'check', 'baseline', 'verify', 'compare']);
  if (!cmd || (NEED_TARGET.has(cmd) && !target)) {
    die(
      '用法：\n' +
        '  dfm-guard dump|check <工程目录或.eprj3文件> [--json] [--format md] [--copper 2] [--solder-mask white]\n' +
        '  dfm-guard baseline <工程> [--out 快照.json]\n' +
        '  dfm-guard verify <工程> --claim 声明.json [--baseline 快照.json] [--explain 解释.md] [--with-dfm]\n' +
        '  dfm-guard compare <改前工程> <改后工程> [--json] [--format md] [--out f] [--tolerance 1.0]\n' +
        '  dfm-guard rule [--id DFM-W01] [--q 线宽] [--list] [--json] [--copper 2] [--solder-mask white]\n' +
        '  dfm-guard mcp'
    );
  }

  const flags = parseFlags(argv.slice(2));

  // rule 不需要工程路径：它查的是规则表本身
  if (cmd === 'rule') {
    const rf = parseFlags(argv.slice(1));
    const profile = makeProfile({
      copperOz: rf.copper ? Number(rf.copper) : 1,
      solderMask: rf['solder-mask'] || 'green',
    });
    const res = queryRules({
      ruleId: rf.id,
      q: rf.q || rf._[0],
      profile,
    });
    if (rf.json) console.log(JSON.stringify(res, null, 2));
    else console.log(renderRuleText(res));
    process.exit(res.matched > 0 ? 0 : 3);
  }

  if (cmd === 'baseline') {
    let snap;
    try {
      snap = buildBaseline(target, {
        copperOz: flags.copper ? Number(flags.copper) : 1,
        solderMask: flags['solder-mask'] || 'green',
      });
    } catch (e) {
      die(e.message);
    }
    const text = JSON.stringify(snap, null, 2);
    if (flags.out) {
      writeFileSync(flags.out, `${text}\n`);
      console.log(`基线已写入 ${flags.out}（锁定项 ${Object.keys(snap.locked).length} 个）`);
    } else console.log(text);
    process.exit(0);
  }

  if (cmd === 'verify') {
    if (!flags.claim) die('verify 需要 --claim <声明文件.json>');
    let report;
    try {
      report = verify({
        project: target,
        claimsFile: flags.claim,
        baseline: flags.baseline || null,
        explain: flags.explain || null,
        copperOz: flags.copper ? Number(flags.copper) : 1,
        solderMask: flags['solder-mask'] || 'green',
        allowUnverified: Boolean(flags['allow-unverified']),
        withDfm: Boolean(flags['with-dfm']),
      });
    } catch (e) {
      die(`${e.code === 'CLAIM_FILE' ? '声明文件不可用：' : ''}${e.message}`);
    }

    if (flags.json) {
      console.log(JSON.stringify(report, null, 2));
    } else if (flags.format === 'md' || flags.md) {
      console.log(renderVerifyMarkdown(report));
    } else {
      const s = report.stats;
      console.log(`\n  外部验证钩子 · ${report.project?.name || ''} / ${report.project?.pcb || ''}`);
      console.log(`  声明来源 ${report.claimSource.model}${report.claimSource.task ? ` · ${report.claimSource.task}` : ''}`);
      console.log(`  声明 ${s.claims} 条：一致 ${s.matched} · 不一致 ${s.mismatched} · 不可核实 ${s.unverifiable}`);
      const badge = {
        SIGNED: '✅ SIGNED',
        SIGNED_WITH_GAPS: '🟡 SIGNED_WITH_GAPS',
        NOT_SIGNED: '⛔ NOT_SIGNED',
        REFUSED: '❌ REFUSED',
      }[report.decision];
      console.log(`  决策 ${badge}\n`);
      for (const k of report.claims) {
        const mark = { MATCH: '一致 ', MISMATCH: '不一致', UNVERIFIABLE: '不可核实' }[k.status] || k.status;
        console.log(`  [${mark}] ${k.id} ${k.label}：声明 ${k.declared ?? '—'} / 实测 ${k.external ?? '—'}`);
        if (k.reason) console.log(`           ${k.reason}`);
      }
      for (const l of report.lockChecks) {
        if (l.status === 'MISMATCH') console.log(`  [锁定项变动] ${l.key}：${l.before} → ${l.after}`);
      }
      if (report.dfm) {
        console.log(`\n  交叉参考 · 独立 DFM：P0=${report.dfm.P0} P1=${report.dfm.P1} P2=${report.dfm.P2} → ${report.dfm.verdict}`);
        console.log('  （签字≠可制造，两者分开看）');
      }
      console.log(`\n  ${report.nextAction}\n`);
    }
    const code = { SIGNED: 0, SIGNED_WITH_GAPS: 0, NOT_SIGNED: 3, REFUSED: 1 }[report.decision] ?? 2;
    process.exit(code);
  }

  if (cmd === 'compare') {
    const after_ = argv[2];
    if (!after_) die('compare 需要两个工程：compare <改前> <改后>');
    const f = parseFlags(argv.slice(3));
    const proc = {
      copperOz: f.copper ? Number(f.copper) : 1,
      solderMask: f['solder-mask'] || 'green',
    };
    // B 侧可单独给工艺档：用于回答"把绿油改成白油，会多出哪些风险"。
    // 不给则与 A 侧同档，这才是"改设计前后"的常规对比。
    const procB = {
      copperOz: f['copper-b'] ? Number(f['copper-b']) : proc.copperOz,
      solderMask: f['solder-mask-b'] || proc.solderMask,
    };
    let a;
    let b;
    try {
      a = buildReport({ project: target, ...proc });
      b = buildReport({ project: after_, ...procB });
    } catch (e) {
      die(e.message);
    }
    const cmp = compareReports(a, b, { tolerance: f.tolerance ? Number(f.tolerance) : 1 });
    const md = renderCompareMarkdown(cmp);
    if (f.out) writeFileSync(f.out, `${md}\n`);

    if (f.json) {
      console.log(JSON.stringify(cmp, null, 2));
    } else if (f.format === 'md' || f.md) {
      console.log(md);
    } else {
      console.log(`\n  版本对比 · ${a.project.name} → ${b.project.name}（容差 ${cmp.tolerance}mm）`);
      if (cmp.processChanged) {
        console.log(
          `  ⚠️ 工艺档不同：${a.process.copperOz}oz ${a.process.solderMask} → ${b.process.copperOz}oz ${b.process.solderMask}，新增项可能只是阈值收紧`
        );
      }
      console.log(
        `  结论 ${a.summary.verdict}(${a.summary.P0}) → ${b.summary.verdict}(${b.summary.P0})　判定 ${cmp.verdict}`
      );
      console.log(
        `  新增 ${cmp.counts.added}（P0 ${cmp.summary.addedP0}）· 消失 ${cmp.counts.removed}（P0 ${cmp.summary.removedP0}）· 变化 ${cmp.counts.changed} · 未变 ${cmp.counts.unchanged}`
      );
      if (f.out) console.log(`  明细已写入 ${f.out}`);
      if (cmp.added.length) {
        console.log('');
        for (const x of cmp.added.slice(0, 8)) {
          console.log(`  [+${x.severity}] ${x.ruleId} (${x.x}, ${x.y}) ${x.message}`);
        }
      }
      if (cmp.removed.length) {
        console.log('');
        for (const x of cmp.removed.slice(0, 8)) {
          console.log(`  [-${x.severity}] ${x.ruleId} (${x.x}, ${x.y}) ${x.message}`);
        }
      }
      console.log(
        `\n  ${cmp.regressed ? '⛔ 回归：引入新的 P0，应阻断合入' : '✅ 未引入新的 P0（消失项仍需人工确认是否真修好）'}\n`
      );
    }
    process.exit(cmp.regressed ? 1 : 0);
  }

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

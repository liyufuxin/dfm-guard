#!/usr/bin/env node
/**
 * 一条命令把全部证据跑出来（评委复现入口）
 *
 *   node tools/demo.mjs            # 生成案例 → 跑三场景 → 写 reports/ → 打印摘要
 *
 * 不安装依赖、不需要 EDA 客户端、不联网。仅需 Node 18+。
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'src', 'cli', 'index.mjs');
const OUT = join(ROOT, 'reports', 'demo');

const SCENARIOS = [
  {
    id: 'case1-clean',
    title: '干净板 · 期望 PASS',
    args: ['check', 'cases/case1-clean'],
  },
  {
    id: 'case2-violations',
    title: '三类违规 · 期望 FAIL 且精确命中',
    args: ['check', 'cases/case2-violations'],
  },
  {
    id: 'case3-2oz-white',
    title: '同一块板换 2oz + 白油 · 期望新增阻焊桥风险',
    args: ['check', 'cases/case2-violations', '--copper', '2', '--solder-mask', 'white'],
  },
];

const VERIFY_SCENARIOS = [
  {
    id: 'verify-overclaim',
    title: 'AI 声称全部达标 → 期望 REFUSED（拒绝签字）',
    args: ['verify', 'cases/case2-violations', '--claim', 'cases/claims/ai-overclaim.json', '--with-dfm'],
  },
  {
    id: 'verify-honest',
    title: '同一块板，据实声明（含不可核实的 drc_pass）→ 期望 NOT_SIGNED',
    args: ['verify', 'cases/case2-violations', '--claim', 'cases/claims/ai-honest.json'],
  },
  {
    id: 'verify-honest-allow',
    title: '显式接受带缺口签字 → 期望 SIGNED_WITH_GAPS（但 DFM 仍 FAIL）',
    args: [
      'verify',
      'cases/case2-violations',
      '--claim',
      'cases/claims/ai-honest.json',
      '--allow-unverified',
      '--with-dfm',
    ],
  },
];

const COMPARE_SCENARIOS = [
  {
    id: 'cmp-board-to-defects',
    title: '母本 → 埋入 5 处真实失误 · 期望 REGRESSED 且恰好 5 条新增',
    args: ['compare', 'examples/real-555-board', 'examples/real-555-defects'],
  },
  {
    id: 'cmp-defects-to-fixed',
    title: '缺陷版 → 按报告建议改完 · 期望 IMPROVED、新增 0',
    args: ['compare', 'examples/real-555-defects', 'examples/real-555-fixed'],
  },
  {
    id: 'cmp-1oz-to-2oz',
    title: '同一块板换档：1oz 绿油 → 2oz 白油 · 期望新增（阈值收紧，不是设计改了）',
    args: [
      'compare',
      'examples/real-555-defects',
      'examples/real-555-defects',
      '--solder-mask',
      'green',
      '--copper-b',
      '2',
      '--solder-mask-b',
      'white',
    ],
  },
];

const RULE_SCENARIOS = [
  {
    id: 'rule-r01-2oz-white',
    title: '查 DFM-R01 在 2oz 白油档下的阈值与出处',
    args: ['rule', '--id', 'DFM-R01', '--copper', '2', '--solder-mask', 'white', '--json'],
  },
];

function run(args) {  const r = execFileSync(process.execPath, [CLI, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return { code: 0, out: r };
}

function runAllowingFail(args) {
  // check 在存在 P0 时退出码为 1，属于预期行为，不当作脚本失败
  try {
    return run(args);
  } catch (e) {
    // 退出码 1 = 有 P0 / REFUSED；3 = NOT_SIGNED。都是预期结论，不算脚本失败
    if (e.status === 1 || e.status === 3) return { code: e.status, out: e.stdout || '' };
    throw e;
  }
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

console.log('▍重新生成案例（纯文本，不依赖 EDA 客户端）');
execFileSync(process.execPath, [join(ROOT, 'tools', 'gen-cases.mjs')], { cwd: ROOT, stdio: 'inherit' });

const rows = [];
for (const s of SCENARIOS) {
  const json = runAllowingFail([...s.args, '--json']).out;
  const md = runAllowingFail([...s.args, '--format', 'md']).out;
  const rep = JSON.parse(json);
  const exit = runAllowingFail(s.args).code;

  writeFileSync(join(OUT, `${s.id}.json`), json);
  writeFileSync(join(OUT, `${s.id}.md`), md);

  rows.push({
    id: s.id,
    title: s.title,
    verdict: rep.summary.verdict,
    P0: rep.summary.P0,
    rules: [...new Set(rep.findings.map((f) => f.ruleId))].sort(),
    exit,
  });
}

// —— 外部验证钩子：声明 vs 外部信号 ——
const vRows = [];
for (const v of VERIFY_SCENARIOS) {
  const json = runAllowingFail([...v.args, '--json']).out;
  const md = runAllowingFail([...v.args, '--format', 'md']).out;
  const rep = JSON.parse(json);
  const exit = runAllowingFail(v.args).code;
  writeFileSync(join(OUT, `${v.id}.json`), json);
  writeFileSync(join(OUT, `${v.id}.md`), md);
  vRows.push({
    id: v.id,
    decision: rep.decision,
    claims: rep.stats.claims,
    mismatched: rep.stats.mismatched,
    unverifiable: rep.stats.unverifiable,
    dfm: rep.dfm ? `P0=${rep.dfm.P0} ${rep.dfm.verdict}` : '—',
    exit,
  });
}

const esc = (v) => String(v).replace(/\|/g, '\\|');

// —— 版本对比 ——
const cRows = [];
for (const c of COMPARE_SCENARIOS) {
  const json = runAllowingFail([...c.args, '--json']).out;
  const md = runAllowingFail([...c.args, '--format', 'md']).out;
  const cmp = JSON.parse(json);
  const exit = runAllowingFail(c.args).code;
  writeFileSync(join(OUT, `${c.id}.json`), json);
  writeFileSync(join(OUT, `${c.id}.md`), md);
  cRows.push({
    id: c.id,
    verdict: cmp.verdict,
    added: cmp.counts.added,
    addedP0: cmp.summary.addedP0,
    removed: cmp.counts.removed,
    regressed: cmp.regressed,
    exit,
  });
}

// —— 规则溯源查询 ——
const qRows = [];
for (const q of RULE_SCENARIOS) {
  const json = runAllowingFail(q.args).out;
  const facts = JSON.parse(json);
  writeFileSync(join(OUT, `${q.id}.json`), json);
  const rule = facts.rules[0];
  qRows.push({
    id: q.id,
    target: rule ? rule.id : '—',
    values: rule ? rule.thresholds.map((t) => `${t.label}=${t.value}${t.unit}`).join(' · ') : '—',
    doc: rule && rule.doc ? rule.doc.title : '—',
    confidence: rule ? rule.confidence : '—',
    exit: runAllowingFail(q.args).code,
  });
}

const lines = [
  '# DFM Guard 演示结果',
  '',
  `生成时间：${new Date().toISOString()}`,
  '',
  '| 场景 | 结论 | P0 | 命中规则 | 退出码 |',
  '|---|---|---|---|---|',
  ...rows.map(
    (r) => `| ${esc(r.id)} | ${r.verdict} | ${r.P0} | ${r.rules.length ? r.rules.join(', ') : '—'} | ${r.exit} |`
  ),
  '',
  '## 外部验证钩子：声明 vs 外部信号',
  '',
  '| 场景 | 决策 | 声明 | 不一致 | 不可核实 | 独立 DFM | 退出码 |',
  '|---|---|---|---|---|---|---|',
  ...vRows.map(
    (r) =>
      `| ${esc(r.id)} | **${r.decision}** | ${r.claims} | ${r.mismatched} | ${r.unverifiable} | ${r.dfm} | ${r.exit} |`
  ),
  '',
  '## 版本对比：改完是修好了还是弄坏了',
  '',
  '| 场景 | 判定 | 新增 | 新增P0 | 消失 | 回归 | 退出码 |',
  '|---|---|---|---|---|---|---|',
  ...cRows.map(
    (r) =>
      `| ${esc(r.id)} | **${r.verdict}** | ${r.added} | ${r.addedP0} | ${r.removed} | ${r.regressed ? '是' : '否'} | ${r.exit} |`
  ),
  '',
  '## 规则溯源：阈值凭什么这么定',
  '',
  '| 查询 | 规则 | 阈值 | 出处 | 置信度 |',
  '|---|---|---|---|---|',
  ...qRows.map((r) => `| ${esc(r.id)} | \`${r.target}\` | ${esc(r.values)} | ${esc(r.doc)} | ${r.confidence} |`),
  '',
  '详细报告见同目录下的 `.md`（人读）与 `.json`（机读）。',
  '',
  '> 退出码约定：`0` 无 P0 / 无回归 · `1` 有 P0 或引入新 P0 · `2` 用法或读取错误 · `3` 规则查询未命中。',
  '',
  '## 场景说明',
  '',
  ...rows.flatMap((r) => [`### ${r.id}`, '', r.title, '']),
  ...cRows.flatMap((r) => []),
];
writeFileSync(join(OUT, 'SUMMARY.md'), lines.join('\n'));

console.log('\n▍结果');
for (const r of rows) {
  console.log(
    `  ${r.verdict === 'PASS' ? '✅' : '❌'} ${r.id.padEnd(20)} ${r.verdict.padEnd(5)} P0=${r.P0} exit=${r.exit} ${r.rules.length ? r.rules.join(',') : ''}`
  );
}
console.log('\n▍外部验证钩子（声明核验）');
for (const r of vRows) {
  const icon = r.decision === 'REFUSED' ? '❌' : r.decision === 'NOT_SIGNED' ? '⛔' : r.decision === 'SIGNED' ? '✅' : '🟡';
  console.log(
    `  ${icon} ${r.id.padEnd(20)} ${r.decision.padEnd(18)} 不一致=${r.mismatched} 不可核实=${r.unverifiable} DFM=${r.dfm} exit=${r.exit}`
  );
}
console.log('\n▍版本对比');
for (const r of cRows) {
  const icon = r.regressed ? '⛔' : r.verdict === 'IMPROVED' ? '✅' : '•';
  console.log(
    `  ${icon} ${r.id.padEnd(22)} ${r.verdict.padEnd(11)} 新增=${r.added}(P0 ${r.addedP0}) 消失=${r.removed} exit=${r.exit}`
  );
}
console.log('\n▍规则溯源');
for (const r of qRows) {
  console.log(`  • ${r.id.padEnd(22)} ${r.target} ${r.values} ← ${r.confidence}`);
}
console.log(`\n报告目录：${OUT}`);
console.log(
  `   SUMMARY.md · ${SCENARIOS.length + VERIFY_SCENARIOS.length + COMPARE_SCENARIOS.length} 份 .md 与 .json（另有 ${RULE_SCENARIOS.length} 份规则查询）`
);

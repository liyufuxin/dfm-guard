/**
 * 「声明—校验」比对报告（Markdown）。模板固定，便于跨模型横向对比。
 */
const ICON = { MATCH: '✅ 一致', MISMATCH: '❌ 不一致', UNVERIFIABLE: '⚠️ 不可核实' };
const DECISION = {
  SIGNED: '✅ 已签字（SIGNED）',
  SIGNED_WITH_GAPS: '🟡 带缺口签字（SIGNED_WITH_GAPS）',
  NOT_SIGNED: '⛔ 不予签字（NOT_SIGNED）',
  REFUSED: '❌ 拒绝签署（REFUSED）',
};

const cell = (v) => (v === null || v === undefined || v === '' ? '—' : String(v).replace(/\|/g, '\\|'));

export function renderVerifyMarkdown(report) {
  const L = [];
  const c = report.claimSource;

  L.push(`# 外部验证钩子 · 声明核验报告`);
  L.push('');
  L.push(`**决策：${DECISION[report.decision] || report.decision}**`);
  L.push('');
  L.push(`| 项 | 值 |`);
  L.push(`|---|---|`);
  L.push(`| 工程 | \`${cell(report.project?.pcbFile || report.project?.root || '—')}\` |`);
  L.push(`| 声明来源 | ${cell(c.model)}${c.task ? ` · ${cell(c.task)}` : ''} |`);
  L.push(`| 声明文件 | \`${cell(c.file)}\` |`);
  L.push(`| 工艺档位 | ${cell(report.process?.profile)} |`);
  L.push(`| 阶段 | ${report.stage === 'recheck' ? '复验' : '首次验证'} |`);
  L.push(`| 统计 | 声明 ${report.stats.claims} · 一致 ${report.stats.matched} · 不一致 ${report.stats.mismatched} · 不可核实 ${report.stats.unverifiable} |`);
  L.push('');

  L.push('## 声明对照');
  L.push('');
  L.push('| ID | 声明项 | AI 声明 | 外部信号（实测） | 结论 |');
  L.push('|---|---|---|---|---|');
  for (const k of report.claims) {
    L.push(`| ${k.id} | ${cell(k.label)} | ${cell(k.declared)} | ${cell(k.external)} | ${ICON[k.status] || k.status} |`);
  }
  L.push('');

  const bad = report.claims.filter((k) => k.status === 'MISMATCH');
  if (bad.length) {
    L.push(`## 差异明细（${bad.length}）`);
    L.push('');
    for (const k of bad) {
      L.push(`### ${k.id} · ${k.label}`);
      L.push('');
      L.push(`- AI 声明：${cell(k.declared)}`);
      L.push(`- 外部实测：${cell(k.external)}${k.at ? `，位置 (${k.at.x}, ${k.at.y}) mm` : ''}`);
      L.push(`- 偏差：${k.delta > 0 ? '+' : ''}${Number(k.delta).toFixed(4)}${k.unit || ''}`);
      L.push(`- 外部信号来源：${cell(k.source)}`);
      L.push(`- 置信度：${cell(k.confidence)}`);
      if (k.reason) L.push(`- 判定：${k.reason}`);
      if (k.suggestion) L.push(`- 建议：${k.suggestion}`);
      L.push('');
    }
  }

  const unv = report.claims.filter((k) => k.status === 'UNVERIFIABLE');
  if (unv.length) {
    L.push('## 无法外部核实的声明（钩子不签字）');
    L.push('');
    for (const k of unv) {
      L.push(`- **${k.id}** ${cell(k.label)}：${cell(k.reason)}`);
    }
    L.push('');
    L.push('> 这类声明不会被"当作通过"。要么补外部信号，要么显式接受带缺口签字。');
    L.push('');
  }

  if (report.lockChecks?.length) {
    L.push('## 锁定项比对（变更前快照 vs 当前工程）');
    L.push('');
    L.push('| 项 | 变更前 | 当前 | 结论 |');
    L.push('|---|---|---|---|');
    for (const l of report.lockChecks) {
      L.push(`| ${l.key} | ${cell(l.before)} | ${cell(l.after)} | ${ICON[l.status] || l.status}${l.reason ? ` — ${l.reason}` : ''} |`);
    }
    L.push('');
  }

  if (report.explanation) {
    L.push('## AI 给出的解释');
    L.push('');
    L.push('```');
    L.push(report.explanation);
    L.push('```');
    L.push('');
  }

  if (report.dfm) {
    L.push('## 交叉参考：独立 DFM 规则结论');
    L.push('');
    L.push(`P0 ${report.dfm.P0} / P1 ${report.dfm.P1} / P2 ${report.dfm.P2} → **${report.dfm.verdict}**`);
    L.push('');
    L.push('> 与签字结论分开看：签字说的是"声明没撒谎"，DFM 说的是"板子能不能造"。');
    L.push('');
  }

  L.push('## 下一步');
  L.push('');
  L.push(report.nextAction);
  L.push('');
  L.push('---');
  L.push('');
  L.push(`> ${report.note}`);
  L.push('');
  L.push(`> 复验命令：\`node src/cli/index.mjs verify <工程> --claim ${c.file}\``);
  L.push('');
  return L.join('\n');
}

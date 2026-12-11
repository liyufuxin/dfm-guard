/**
 * 版本对比的 Markdown 渲染。
 * 分三块：修好了 / 弄坏了 / 变了但没跨级；最后一行给 CI 用的结论。
 */
const SEV_LABEL = { P0: 'P0 做不出来 / 必被加价', P1: 'P1 大概率降级', P2: 'P2 提示' };
const row = (f) => {
  const where = `${f.x}, ${f.y}${f.layer ? ` · ${f.layer}` : ''}`;
  const val = f.measured == null ? '—' : `${f.measured}${f.unit || ''}`;
  return `| \`${f.ruleId}\` | ${f.severity} | ${where} | ${val} | ${f.message || ''} |`;
};

export function renderCompareMarkdown(cmp) {
  const { before, after, counts, summary, verdict, tolerance, processChanged } = cmp;
  const L = [];
  L.push(`# DFM 版本对比 · ${before.project.name} → ${after.project.name}`);
  L.push('');
  if (processChanged) {
    L.push(
      `> ⚠️ 两边工艺档不同：${before.process.copperOz}oz ${before.process.solderMask} → ${after.process.copperOz}oz ${after.process.solderMask}。`
    );
    L.push('> 下面的"新增"可能来自阈值收紧，**不是设计变差**；判断改动好坏请用同一工艺档对比。');
    L.push('');
  }
  L.push(`- 对比容差：同一规则内坐标距离 ≤ ${tolerance}mm 视为同一处问题`);
  L.push(
    `- 结论变化：**${before.summary.verdict}**（P0 ${before.summary.P0} / P1 ${before.summary.P1} / P2 ${before.summary.P2}） → **${after.summary.verdict}**（P0 ${after.summary.P0} / P1 ${after.summary.P1} / P2 ${after.summary.P2}）`
  );
  L.push(`- 总判定：**${verdict}** —— 未变 ${counts.unchanged} · 新增 ${counts.added} · 消失 ${counts.removed} · 变化 ${counts.changed}`);
  L.push(
    `- 变化明细：新增 P0 ${summary.addedP0} / P1 ${summary.addedP1} / P2 ${summary.addedP2}；消失 P0 ${summary.removedP0} / P1 ${summary.removedP1} / P2 ${summary.removedP2}`
  );
  L.push('');

  if (cmp.added.length) {
    L.push(`## 新增风险（${cmp.added.length}）`);
    L.push('');
    L.push('| 规则 | 级别 | 位置 (mm) | 实测 | 说明 |');
    L.push('|---|---|---|---|---|');
    for (const f of cmp.added) L.push(row(f));
    L.push('');
  }

  if (cmp.removed.length) {
    L.push(`## 已消除（${cmp.removed.length}）`);
    L.push('');
    L.push('| 规则 | 原级别 | 位置 (mm) | 原实测 | 说明 |');
    L.push('|---|---|---|---|---|');
    for (const f of cmp.removed) L.push(row(f));
    L.push('');
  }

  if (cmp.changed.length) {
    L.push(`## 同一处有变化（${cmp.changed.length}）`);
    L.push('');
    L.push('| 规则 | 位置 (mm) | 级别 | 实测 | 方向 |');
    L.push('|---|---|---|---|---|');
    for (const c of cmp.changed) {
      const sev = c.from.severity === c.to.severity ? c.to.severity : `${c.from.severity} → ${c.to.severity}`;
      const val = `${c.from.measured ?? '—'}${c.from.unit || ''} → ${c.to.measured ?? '—'}${c.to.unit || ''}`;
      L.push(`| \`${c.ruleId}\` | ${c.x}, ${c.y} | ${sev} | ${val} | ${c.direction} |`);
    }
    L.push('');
  }

  if (!cmp.added.length && !cmp.removed.length && !cmp.changed.length) {
    L.push('两块板在这一工艺档位下的 DFM 结论完全一致。');
    L.push('');
  }

  L.push('---');
  L.push('');
  L.push(
    cmp.regressed
      ? processChanged
        ? '> **新增了 P0**，但两边工艺档不同 —— 先确认是不是阈值收紧造成的，再判断设计是否变差。'
        : '> **回归**：出现了原版本没有的 P0。CI 应据此阻断合入。'
      : '> 未引入新的 P0。注意：这不等于"改对了"，消失项也需人工确认是不是真修好（可能只是挪了位置）。'
  );
  L.push('');
  L.push('> 级别含义：' + ['P0', 'P1', 'P2'].map((s) => `**${SEV_LABEL[s]}**`).join(' · '));
  return L.join('\n');
}

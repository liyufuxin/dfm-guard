/**
 * 规则事实查询：给 Agent / 人一个"这条规则凭什么"的确定答案。
 *
 * 设计约束（和 AI 层完全分开）：
 *   - 只返回 catalog + profile 里已有的数值，**不调模型、不做推测**
 *   - 查不到就说查不到（found: false），不许生成"大概是 0.1mm"这种话
 *   - 每一条答案都带 doc.url 与 fetched 日期，方便人去核对
 */
import { rules, DEFAULT_PROFILE, requiredWidthMm, maskBridgeMin } from './index.mjs';
import { RULE_DOCS } from './catalog.mjs';

/** 把 catalog 里的 thresholds 描述解析成带值的数组 */
function resolveThresholds(entry, profile) {
  return (entry.thresholds || []).map((t) => {
    let value;
    if (t.derive === 'maskBridge') value = maskBridgeMin(profile);
    else if (t.derive === 'requiredWidth') value = requiredWidthMm(profile.powerNetCurrent ?? 1, profile);
    else value = profile[t.key];
    return {
      key: t.key,
      label: t.label,
      value: typeof value === 'number' ? Number(value.toFixed(4)) : value,
      unit: t.unit,
      profile: profile.name,
    };
  });
}

/** 单条规则的完整事实 */
export function describeRule(rule, profile = DEFAULT_PROFILE) {
  const entry = RULE_DOCS[rule.id] || null;
  return {
    id: rule.id,
    title: rule.title,
    severity: rule.severity,
    evidence: rule.evidence,
    found: Boolean(entry),
    profile: profile.name,
    basis: entry?.basis || null,
    confidence: entry?.confidence || null,
    clause: entry?.clause || null,
    doc: entry?.doc || null,
    ref: rule.ref || null,
    thresholds: entry ? resolveThresholds(entry, profile) : [],
  };
}

/**
 * 查询入口。
 *   ruleId 精确命中；q 走中文关键词模糊命中（只看标题/依据/条款/规则 id）。
 * 返回 { profile, matched, rules:[...], missing:[...] }，findings 式的结构便于 Agent 直接用。
 */
export function queryRules({ ruleId, q, profile = DEFAULT_PROFILE, rules: all = rules } = {}) {
  const list = all.map((r) => describeRule(r, profile));
  if (ruleId) {
    const hit = list.filter((r) => r.id.toUpperCase() === String(ruleId).toUpperCase());
    return {
      profile: profile.name,
      mode: 'id',
      query: ruleId,
      matched: hit.length,
      rules: hit,
      missing: hit.length ? [] : [`未收录规则 ${ruleId}；现有：${all.map((r) => r.id).join(', ')}`],
    };
  }
  if (!q) {
    return { profile: profile.name, mode: 'list', matched: list.length, rules: list, missing: [] };
  }
  const key = String(q).trim();
  // 多关键词用空格/顿号分隔，要求全部命中（AND），不做单字散弹，避免"线宽"命中一堆无关规则
  const tokens = key.split(/[\s,，、/]+/).filter(Boolean);
  const hit = list.filter((r) => {
    const hay = [r.id, r.title, r.basis || '', r.clause || '', r.doc?.title || ''].join(' ');
    return tokens.every((t) => hay.includes(t));
  });
  return {
    profile: profile.name,
    mode: 'keyword',
    query: key,
    matched: hit.length,
    rules: hit,
    missing: hit.length ? [] : [`没有规则的标题/依据命中「${key}」；可先用 --list 看全部 ${all.length} 条`],
  };
}

/** 人读版：一条规则一段，阈值列表化 */
export function renderRuleText(result) {
  const lines = [];
  lines.push(`规则查询 · 工艺档 ${result.profile} · 命中 ${result.matched} 条`);
  lines.push('');
  for (const r of result.rules) {
    lines.push(`${r.id} ${r.title}  [${r.severity}]  ${r.evidence}`);
    if (r.basis) lines.push(`  依据：${r.basis}`);
    if (r.thresholds.length) {
      for (const t of r.thresholds) lines.push(`  ${t.label} = ${t.value} ${t.unit}（${r.profile} 档）`);
    }
    if (r.doc) {
      const fetched = r.doc.fetched ? `抓取 ${r.doc.fetched}` : '未抓取原文';
      lines.push(`  出处：${r.doc.title}${r.clause ? ` · ${r.clause}` : ''}（${fetched}，置信度 ${r.confidence}）`);
      if (r.doc.note) lines.push(`  说明：${r.doc.note}`);
      lines.push(`  链接：${r.doc.url}`);
    } else {
      lines.push('  出处：**缺失**（这条规则没有登记溯源，视为缺陷）');
    }
    lines.push('');
  }
  for (const m of result.missing) lines.push(`! ${m}`);
  return lines.join('\n');
}

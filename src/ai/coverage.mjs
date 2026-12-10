/**
 * P0 覆盖判定：模型输出有没有把这条问题讲清楚。
 *
 * 为什么不能只看 ruleId：`DFM-S01` 是工具内部编号，模型给人写整改清单时
 * 常常不复述它，而是直接写坐标 + 实测值 + 改法。只按编号算，会把「讲对了
 * 但没用编号」整片判成漏项——实测中智谱 GLM 与 SiliconFlow Qwen 都因此
 * 被判 0/4，人工核对后发现 4 条全对。
 *
 * 判定两条通道，任一命中即算覆盖：
 *   a) 直接引用 ruleId
 *   b) 坐标 (x, y) 命中，且该条的特征值（丝印文字 / 网络名 / 实测值）出现
 *
 * 通道 b 的两个条件必须同时满足：只出现坐标可能是在讲另一条问题，只出现
 * 特征值可能是在复述输入而不给结论。
 */

const escapeNum = (n) => String(n).replace(/\./g, '\\.');

/** 坐标在文本里是否成对出现（两数之间允许 1~8 个非数字字符） */
export function hasCoordinate(finding, text) {
  const x = escapeNum(finding.location.x);
  const y = escapeNum(finding.location.y);
  return new RegExp(`(?<![\\d.])${x}[^\\d]{1,8}${y}(?!\\d)`).test(text);
}

/** 该条的特征值：丝印文字、涉及网络、实测值（0 不作为特征值，太常见） */
export function anchorsOf(finding) {
  return [finding.meta?.text, ...(finding.meta?.nets || []), finding.measured?.value]
    .filter((v) => v !== undefined && v !== null && String(v) !== '0' && String(v) !== '')
    .map(String);
}

/** @returns {'ruleId'|'coord+value'|null} */
export function coveredBy(finding, text) {
  if (text.includes(finding.ruleId)) return 'ruleId';
  if (!hasCoordinate(finding, text)) return null;
  return anchorsOf(finding).some((a) => text.includes(a)) ? 'coord+value' : null;
}

/** @returns {{ruleId:string, how:string|null}[]} 每条 finding 的判定依据 */
export function scoreCoverage(findings, text) {
  return findings.map((f) => ({ ruleId: f.ruleId, how: coveredBy(f, text) }));
}

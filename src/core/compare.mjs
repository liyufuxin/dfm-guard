/**
 * 版本对比：两块板 / 同一块板两次迭代之间，DFM 风险到底变了什么。
 *
 * 为什么需要它：单次 check 只回答"现在能不能造"，回答不了"我这次改动
 * 是修好了还是顺手弄坏了"。迭代时人凭记忆比对两份报告，必然漏。
 *
 * 匹配规则（确定性，不含任何算法猜测）：
 *   同一 ruleId 下，按坐标距离做贪心最近配对，默认容差 1mm。
 *   超出容差 => 视为"旧问题消失 + 新问题出现"，而不是"移动了"——因为
 *   工具无法证明它是同一个问题，宁可分开报也不合并猜测。
 */
import { round } from '../reader/geometry.mjs';

const dist = (a, b) => Math.hypot((a.x || 0) - (b.x || 0), (a.y || 0) - (b.y || 0));

const brief = (f) => ({
  ruleId: f.ruleId,
  severity: f.severity,
  layer: f.layer || null,
  x: f.location?.x,
  y: f.location?.y,
  measured: f.measured?.value,
  unit: f.measured?.unit,
  threshold: f.threshold?.min,
  message: f.message,
});

function matchByRule(before, after, tolerance) {
  const buckets = new Map();
  for (const f of after) {
    if (!buckets.has(f.ruleId)) buckets.set(f.ruleId, []);
    buckets.get(f.ruleId).push(f);
  }
  const pairs = [];
  const usedAfter = new Set();
  const usedBefore = new Set();

  for (const b of before) {
    const pool = buckets.get(b.ruleId) || [];
    let best = null;
    let bestD = Infinity;
    for (const a of pool) {
      if (usedAfter.has(a)) continue;
      const d = dist(b.location || {}, a.location || {});
      if (d < bestD) {
        bestD = d;
        best = a;
      }
    }
    if (best && bestD <= tolerance) {
      usedAfter.add(best);
      usedBefore.add(b);
      pairs.push({ before: b, after: best, distance: round(bestD, 3) });
    }
  }
  return {
    pairs,
    removed: before.filter((f) => !usedBefore.has(f)),
    added: after.filter((f) => !usedAfter.has(f)),
  };
}

/** 严重度升/降：P0 最重，用来判"恶化/缓解"（数字越小越重） */
const RANK = { P0: 0, P1: 1, P2: 2 };
const worse = (from, to) => (RANK[to] ?? 9) < (RANK[from] ?? 9);

export function compareReports(before, after, { tolerance = 1 } = {}) {
  const { pairs, removed, added } = matchByRule(before.findings, after.findings, tolerance);

  // 两边工艺档不同时，"新增"可能只是阈值收紧，不是设计变差。必须标出来，
  // 否则会被读成"我改坏了"，这是最容易被误读的一种假回归。
  const procKey = (p) => `${p.copperOz}|${p.solderMask}|${p.minTrackWidth}|${p.maskBridgeMin}`;
  const processChanged = procKey(before.process) !== procKey(after.process);

  const changed = [];
  let unchanged = 0;
  for (const { before: b, after: a, distance } of pairs) {
    const sevChanged = b.severity !== a.severity;
    const valChanged =
      Math.abs((b.measured?.value ?? 0) - (a.measured?.value ?? 0)) > 1e-6;
    if (!sevChanged && !valChanged) {
      unchanged += 1;
      continue;
    }
    changed.push({
      ruleId: b.ruleId,
      layer: b.layer || a.layer || null,
      x: a.location?.x,
      y: a.location?.y,
      distance,
      from: { severity: b.severity, measured: b.measured?.value, unit: b.measured?.unit },
      to: { severity: a.severity, measured: a.measured?.value, unit: a.measured?.unit },
      direction: worse(b.severity, a.severity) ? '恶化' : sevChanged ? '缓解' : '数值变化',
      message: a.message,
    });
  }

  const count = (list, sev) => list.filter((f) => f.severity === sev).length;
  const addedP0 = count(added, 'P0');
  const removedP0 = count(removed, 'P0');
  const worsened = changed.filter((c) => c.direction === '恶化').length;
  const eased = changed.filter((c) => c.direction === '缓解').length;

  let verdict = 'UNCHANGED';
  if (addedP0 > 0 || worsened > 0) verdict = removedP0 > 0 || eased > 0 ? 'MIXED' : 'REGRESSED';
  else if (removedP0 > 0 || eased > 0) verdict = 'IMPROVED';
  else if (added.length || removed.length || changed.length) verdict = 'MIXED';

  return {
    before: { project: before.project, process: before.process, summary: before.summary },
    after: { project: after.project, process: after.process, summary: after.summary },
    tolerance,
    processChanged,
    verdict,
    counts: { unchanged, added: added.length, removed: removed.length, changed: changed.length },
    added: added.map(brief),
    removed: removed.map(brief),
    changed,
    summary: {
      addedP0,
      addedP1: count(added, 'P1'),
      addedP2: count(added, 'P2'),
      removedP0,
      removedP1: count(removed, 'P1'),
      removedP2: count(removed, 'P2'),
      worsened,
      eased,
    },
    // 回归判定：新增 P0 就是回归，不因为"别的地方修好了"而放宽
    regressed: addedP0 > 0,
  };
}

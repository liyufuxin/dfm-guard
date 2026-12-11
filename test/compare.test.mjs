/**
 * 版本对比的守门测试。
 * 全部用磁盘上的真实工程，不用合成模型——对比的价值就在于"对真实板子成立"。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReport } from '../src/core/report.mjs';
import { compareReports } from '../src/core/compare.mjs';

const rep = (project, opts = {}) => buildReport({ project, ...opts });

const base = rep('examples/real-555-board');
const defects = rep('examples/real-555-defects');
const fixed = rep('examples/real-555-fixed');

test('同一块板对比自己：零差异、不是回归', () => {
  const cmp = compareReports(base, base);
  assert.equal(cmp.counts.added, 0);
  assert.equal(cmp.counts.removed, 0);
  assert.equal(cmp.counts.changed, 0);
  assert.equal(cmp.verdict, 'UNCHANGED');
  assert.equal(cmp.regressed, false);
  assert.equal(cmp.counts.unchanged, base.findings.length);
});

test('母本 → 缺陷版：正好抓住埋的 5 处，判 REGRESSED', () => {
  const cmp = compareReports(base, defects);
  assert.equal(cmp.regressed, true);
  assert.equal(cmp.summary.addedP0, 3);
  assert.equal(cmp.counts.added, 5);
  assert.equal(cmp.counts.removed, 0);

  const ids = cmp.added.map((f) => f.ruleId).sort();
  assert.deepEqual(ids, ['DFM-C01', 'DFM-S01', 'DFM-S02', 'DFM-V02', 'DFM-W01']);
});

test('缺陷版 → 修复版：P0 全部消失，判 IMPROVED 且不是回归', () => {
  const cmp = compareReports(defects, fixed);
  assert.equal(cmp.regressed, false);
  assert.equal(cmp.summary.removedP0, 3);
  assert.equal(cmp.counts.added, 0);
  assert.equal(cmp.verdict, 'IMPROVED');
});

test('母本 → 修复版：结论不变，不许凭空造差异', () => {
  const cmp = compareReports(base, fixed);
  assert.equal(cmp.regressed, false);
  assert.equal(cmp.summary.addedP0, 0);
  assert.equal(cmp.counts.added, 0);
  assert.equal(cmp.counts.removed, 0);
});

test('换工艺档也要能对比：1oz → 2oz 白油必然更严，且必须标注"档位变了"', () => {
  const onz = rep('examples/real-555-defects', { copperOz: 1, solderMask: 'green' });
  const twoz = rep('examples/real-555-defects', { copperOz: 2, solderMask: 'white' });
  const cmp = compareReports(onz, twoz);
  assert.ok(cmp.counts.added > 0, '2oz 白油档应比 1oz 绿油更严');
  // 阈值收紧只会让问题变多，不会让已有 P0 消失
  assert.equal(cmp.summary.removedP0, 0);
  // 关键：档位不同必须标出来，否则新增会被误读成"改坏了"
  assert.equal(cmp.processChanged, true);
});

test('同档对比不应误标"档位变了"', () => {
  assert.equal(compareReports(base, defects).processChanged, false);
});

test('容差：同一处只挪了一点，位置变了就不许假装还是一条', () => {
  const moved = structuredClone(defects);
  const f = moved.findings.find((x) => x.ruleId === 'DFM-W01');
  f.location.x += 0.5; // 半毫米，小于默认容差 1mm
  const same = compareReports(defects, moved, { tolerance: 1 });
  assert.equal(same.counts.added, 0);
  assert.equal(same.counts.removed, 0);

  const strict = compareReports(defects, moved, { tolerance: 0.1 });
  assert.equal(strict.counts.added, 1);
  assert.equal(strict.counts.removed, 1);
});

test('严重度变化要报方向，不许静默（P2 抬成 P1 = 恶化）', () => {
  const eased = structuredClone(defects);
  const f = eased.findings.find((x) => x.ruleId === 'DFM-S02');
  f.severity = 'P1'; // P2 → P1 是变重，方向应为恶化
  const cmp = compareReports(defects, eased);
  assert.equal(cmp.changed.length, 1);
  assert.equal(cmp.changed[0].direction, '恶化');
});

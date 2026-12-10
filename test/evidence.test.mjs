/**
 * 实测证据判定口径的单元测试。
 *
 * 这一层的 bug 代价很高：判宽了会把没跑过的写成通过，判严了会把跑通的抹掉。
 * 两种都真实发生过，所以每条规则都要有反例守着。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { batches, isFullPass, judge } from '../src/ai/evidence.mjs';

const full = (batch, run, extra = {}) => ({
  provider: 'x',
  model: 'm',
  batch,
  run,
  p0Total: 4,
  p0Covered: ['DFM-S01', 'DFM-S02', 'DFM-W01', 'DFM-W02'],
  hallucinated: [],
  durationMs: 1000,
  ...extra,
});
const partial = (batch, run) => full(batch, run, { p0Covered: ['DFM-S01'] });
const broken = (batch, run, msg = '接口返回 402') => ({ provider: 'x', batch, run, error: msg });

test('连续 3 次全中判通过', () => {
  const v = judge([full('b1', 1), full('b1', 2), full('b1', 3)]);
  assert.equal(v.pass, true);
  assert.equal(v.worst, 4);
});

test('只有 2 次成功不算通过 —— 「连续 3 次」不是「总共 3 条记录」', () => {
  const v = judge([full('b1', 1), full('b1', 2)]);
  assert.equal(v.pass, false);
});

test('任一次漏项就不算通过', () => {
  const v = judge([full('b1', 1), partial('b1', 2), full('b1', 3)]);
  assert.equal(v.pass, false);
  assert.equal(v.worst, 1);
});

test('有虚构就不算通过，哪怕覆盖率满分', () => {
  const v = judge([full('b1', 1), full('b1', 2), full('b1', 3, { hallucinated: ['DFM-Z99'] })]);
  assert.equal(v.pass, false);
  assert.equal(v.halluc, true);
});

test('后一轮因欠费失败，不推翻前一轮的通过结论', () => {
  // 真实场景：上午充值跑通 3 次，晚上余额耗尽再跑，第 3 次 402
  const recs = [full('am', 1), full('am', 2), full('am', 3), full('pm', 1), full('pm', 2), broken('pm', 3)];
  const v = judge(recs);
  assert.equal(v.pass, true, '欠费是账户状态，不是模型能力');
  assert.equal(v.winning.batch, 'am');
  assert.equal(v.failed.length, 0, '判定用的是通过批次，它本身没有失败');
  assert.equal(v.latestFailed.length, 1, '最近一轮的失败仍要保留，供表里备注');
});

test('全天只有失败记录则判未通过', () => {
  const v = judge([broken('b1', 1, '余额不足'), broken('b1', 2, '余额不足'), broken('b1', 3, '余额不足')]);
  assert.equal(v.pass, false);
  assert.equal(v.total, 0);
  assert.equal(v.failed.length, 3);
});

test('缺 batch 字段的旧记录按 run 序号切批', () => {
  const legacy = [1, 2, 3].map((run) => ({ run, p0Total: 4, p0Covered: ['a', 'b', 'c', 'd'], hallucinated: [] }));
  const g = batches(legacy);
  assert.equal(g.length, 1);
  assert.equal(g[0].runs.length, 3);
  assert.equal(judge(legacy).pass, true);
});

test('isFullPass 不接受 0 条 P0 —— 空报告不该算满分', () => {
  assert.equal(isFullPass({ p0Covered: [], p0Total: 0, hallucinated: [] }, 0), false);
});

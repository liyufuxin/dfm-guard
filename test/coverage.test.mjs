import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildReport } from '../src/core/report.mjs';
import { coveredBy, hasCoordinate, anchorsOf, scoreCoverage } from '../src/ai/coverage.mjs';

const report = buildReport({ project: 'cases/case2-violations' });
const p0 = report.findings.filter((f) => f.severity === 'P0');
const silk = report.findings.find((f) => f.ruleId === 'DFM-S01');
const via = report.findings.find((f) => f.ruleId === 'DFM-V02');

test('引用 ruleId 即算覆盖', () => {
  assert.equal(coveredBy(silk, '1. DFM-S01：把丝印移开'), 'ruleId');
});

test('不复述编号但给出坐标+实测值也算覆盖', () => {
  const text = '1. **(13.205, 20)mm 的丝印 TP1**：移出焊盘 0.15mm 以上';
  assert.equal(coveredBy(silk, text), 'coord+value');
});

test('只有坐标没有特征值，不算覆盖', () => {
  // 坐标对，但说的不是这条问题（既没提 TP1，也没提别的特征值）
  assert.equal(coveredBy(silk, '坐标 (13.205, 20)mm 这里有别的问题'), null);
});

test('只有特征值没有坐标，不算覆盖', () => {
  assert.equal(coveredBy(via, '过孔环宽 0.02mm 不足，需要放大外径'), null);
});

test('坐标认得出全角括号与中文分隔', () => {
  assert.ok(hasCoordinate(via, '坐标（44，30）mm 环宽不足'));
  assert.ok(hasCoordinate(via, '过孔在 44 与 30 处'));
});

test('坐标不跨位数误匹配：6 不能命中 0.06 或 60', () => {
  const w02 = p0.find((f) => f.ruleId === 'DFM-W02');
  assert.equal(hasCoordinate(w02, '间距只有 0.06mm'), false);
  assert.ok(hasCoordinate(w02, '(6, 10.155)mm 处的 SIG 与 SIG2'), true);
});

test('0 不作为特征值（太常见，会误判）', () => {
  assert.ok(!anchorsOf(silk).includes('0'));
  assert.ok(anchorsOf(silk).includes('TP1'));
});

test('真实模型输出：编号版与纯坐标版都得满分', () => {
  const byRuleId = p0.map((f) => `${f.ruleId} ${f.location.x},${f.location.y} ${f.measured.value}`).join('\n');
  assert.deepEqual(
    scoreCoverage(p0, byRuleId).map((m) => m.how),
    p0.map(() => 'ruleId')
  );
  const byCoord = p0
    .map((f) => `(${f.location.x}, ${f.location.y})mm 处：${f.meta?.text || f.measured.value} 需整改`)
    .join('\n');
  assert.deepEqual(
    scoreCoverage(p0, byCoord).map((m) => m.how),
    p0.map(() => 'coord+value')
  );
});

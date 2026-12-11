/**
 * 真实板缺陷样本（examples/real-555-defects / -fixed）。
 *
 * 这份测试守的是「案例的可信度」本身，不是某条规则：
 *   1. 母本必须 PASS —— 客户端画出来的真实板本来就合规，工具不能为了显得有用而误报；
 *   2. 缺陷版必须报出且只报出约定的 5 条，severity 也要对；
 *   3. 修复版必须 PASS —— 说明报告里的整改建议真的能闭环；
 *   4. 缺陷版与母本的 .epcb2 只有 5 行不同 —— 这条最要紧：
 *      它把"这不是手搓的假工程、也不是暗改"变成机器可查的事实。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildReport } from '../src/core/report.mjs';

const SRC = 'examples/real-555-board';
const DEFECTS = 'examples/real-555-defects';
const FIXED = 'examples/real-555-fixed';
const PCB = '/pcb/PCB1.epcb2';

const expected = {
  'DFM-C01': 'P1',
  'DFM-S01': 'P0',
  'DFM-S02': 'P2',
  'DFM-V02': 'P0',
  'DFM-W01': 'P0',
};

test('母本：客户端写出的真实板必须 PASS（不许误报）', () => {
  const r = buildReport({ project: SRC });
  assert.equal(r.findings.length, 0, `母本不该有 findings，实际 ${r.findings.map((f) => f.ruleId).join(',')}`);
  assert.equal(r.summary.verdict, 'PASS');
});

test('缺陷版：5 条，规则与 severity 精确命中，无多余', () => {
  const r = buildReport({ project: DEFECTS });
  const map = Object.fromEntries(r.findings.map((f) => [f.ruleId, f.severity]));
  assert.deepEqual(map, expected);
  assert.equal(r.summary.total, 5);
  assert.equal(r.summary.P0, 3);
  assert.equal(r.summary.verdict, 'FAIL');
});

test('修复版：按报告建议改完后 PASS', () => {
  const r = buildReport({ project: FIXED });
  assert.equal(r.findings.length, 0, `修复版仍有 ${r.findings.map((f) => f.ruleId).join(',')}`);
  assert.equal(r.summary.verdict, 'PASS');
});

test('证据：缺陷版与母本只有 5 行不同（9360 行里）', () => {
  const a = readFileSync(SRC + PCB, 'utf8').split('\n');
  const b = readFileSync(DEFECTS + PCB, 'utf8').split('\n');
  assert.equal(a.length, b.length, '行数必须一致（只改字段，不增删图元）');
  const diffs = [];
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diffs.push(i + 1);
  assert.equal(diffs.length, 5, `应恰好 5 行不同，实际 ${diffs.length} 行：${diffs.join(',')}`);
  // 这 5 行必须是约定的 5 个图元，不能被别的东西顶替（按 id 排序后比对，文件内顺序不作要求）
  const ids = diffs.map((n) => {
    const m = b[n - 1].match(/"id":"([^"]+)"/);
    return m && m[1];
  });
  assert.deepEqual(ids.sort(), [
    '2fd34894001b70c0', // DFM-W01 线宽
    '9bd74f9b486ede2fe20', // DFM-S01 位号位置
    'd90c323eb948b326', // DFM-V02 过孔盘
    'dd5ca0fd33936f86', // DFM-C01 干线宽度
    'fe1dc7d0d41c4fcee16', // DFM-S02 字高/线宽
  ]);
});

test('缺陷版的位置与母本一致（没挪图元，只改数值）', async () => {
  const { loadBoard } = await import('../src/reader/project.mjs');
  const src = loadBoard(SRC).model;
  const dft = loadBoard(DEFECTS).model;
  assert.equal(src.tracks.length, dft.tracks.length);
  assert.equal(src.vias.length, dft.vias.length);
  assert.equal(src.pads.length, dft.pads.length);
  for (const v of dft.vias) {
    const o = src.vias.find((x) => x.id === v.id);
    assert.equal(v.x, o.x);
    assert.equal(v.y, o.y);
  }
});

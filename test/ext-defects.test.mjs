/**
 * 外部板缺陷样本（examples/ext-4layer-*）。
 *
 * 和 real-defects.test.mjs 的区别：
 *   那块 555 板是本项目自己用客户端画的，母本 PASS；
 *   这块 4 层板是**别人开源的工程**（MIT），母本本来就 FAIL —— 它带 7 条丝印压焊盘、
 *   3 条线距不足、1 条流程缺失，都是原作者的遗留，不是我们造的。
 *
 * 所以这份测试守的不是「干净」，而是**增量的精确性**：
 *   1. 植入 2 处后，告警数必须正好 +2，且新增的恰好是约定的两条规则；
 *   2. 修复后必须回到母本的条数与规则分布 —— 一条不多一条不少；
 *   3. compare 的判定必须是 REGRESSED / IMPROVED，不能是 UNCHANGED；
 *   4. 三个版本的 .epcb2 差异必须落在约定的 2 行里。
 *
 * 第 1 条最要紧：它证明工具在别人的板上也能定位到「你刚改的那一处」，
 * 而不是只会对着自己造的靶子报警。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildReport } from '../src/core/report.mjs';
import { compareReports } from '../src/core/compare.mjs';

const SRC = 'examples/ext-4layer-iot';
const DEFECTS = 'examples/ext-4layer-defects';
const FIXED = 'examples/ext-4layer-fixed';
const PCB = '/pcb/PCB1.epcb2';

/** 植入的两条，坐标来自规则输出（不是目测） */
const EXPECTED_ADDED = [
  { rule: 'DFM-W01', sev: 'P0', x: 24.384, y: 14.224 },
  { rule: 'DFM-V02', sev: 'P0', x: 32.004, y: 18.288 },
];

const countByRule = (r) => {
  const m = {};
  for (const f of r.findings) m[f.ruleId] = (m[f.ruleId] || 0) + 1;
  return m;
};

test('母本：别人的板有自己的遗留问题，但不含我们准备植入的两条', () => {
  const r = buildReport({ project: SRC });
  const by = countByRule(r);
  assert.equal(by['DFM-W01'], undefined, '母本不该有 W01（否则植入后无法区分）');
  assert.equal(by['DFM-V02'], undefined, '母本不该有 V02（否则植入后无法区分）');
  assert.equal(r.findings.length, 11, '母本条数变了，说明源工程被改动');
});

test('植入后：正好 +2 条，且是约定的两条规则与坐标', () => {
  const src = buildReport({ project: SRC });
  const d = buildReport({ project: DEFECTS });
  assert.equal(d.findings.length, src.findings.length + 2, '新增条数必须正好 2');

  const srcKeys = new Set(src.findings.map((f) => `${f.ruleId}@${f.location.x},${f.location.y}`));
  const added = d.findings.filter((f) => !srcKeys.has(`${f.ruleId}@${f.location.x},${f.location.y}`));

  assert.equal(added.length, 2, '新增的必须正好 2 条');
  for (const want of EXPECTED_ADDED) {
    const hit = added.find((f) => f.ruleId === want.rule);
    assert.ok(hit, `缺少新增告警 ${want.rule}`);
    assert.equal(hit.severity, want.sev, `${want.rule} 的等级不对`);
    assert.ok(
      Math.abs(hit.location.x - want.x) < 0.01 && Math.abs(hit.location.y - want.y) < 0.01,
      `${want.rule} 的位置偏离：得到 (${hit.location.x}, ${hit.location.y})`
    );
  }
});

test('修复后：回到母本的条数与规则分布', () => {
  const src = buildReport({ project: SRC });
  const fixed = buildReport({ project: FIXED });
  assert.equal(fixed.findings.length, src.findings.length, '修复后条数必须回到母本');
  assert.deepEqual(countByRule(fixed), countByRule(src), '修复后规则分布必须和母本一致');
});

test('compare：植入判 REGRESSED，修复判 IMPROVED', () => {
  const up = compareReports(buildReport({ project: SRC }), buildReport({ project: DEFECTS }));
  assert.equal(up.verdict, 'REGRESSED');
  assert.equal(up.added.length, 2);
  assert.equal(up.removed.length, 0);

  const down = compareReports(buildReport({ project: DEFECTS }), buildReport({ project: FIXED }));
  assert.equal(down.verdict, 'IMPROVED');
  assert.equal(down.added.length, 0);
  assert.equal(down.removed.length, 2);
});

test('三个版本逐行 diff：只动了约定的 2 行', () => {
  const src = readFileSync(SRC + PCB, 'utf8').split('\n');
  for (const dir of [DEFECTS, FIXED]) {
    const other = readFileSync(dir + PCB, 'utf8').split('\n');
    assert.equal(other.length, src.length, `${dir} 行数变了，不该增删行`);
    const diff = [];
    for (let i = 0; i < src.length; i++) if (src[i] !== other[i]) diff.push(i);
    assert.equal(diff.length, 2, `${dir} 应该只有 2 行不同，实际 ${diff.length} 行`);
    for (const i of diff) {
      assert.ok(/^\{"type":"(LINE|VIA)"/.test(src[i]), `第 ${i + 1} 行不是 LINE/VIA 记录`);
    }
  }
});

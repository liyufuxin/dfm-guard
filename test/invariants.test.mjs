/**
 * 报告不变量。
 *
 * 这些断言不针对某条规则，而是针对"任何一条规则都不许违反"的底线。
 * 起因是一次真实事故：网页版截图里出现 `位置 (NaN, NaN)mm`，而单测全绿——
 * 因为没有任何测试检查过坐标是不是数。
 *
 * 报告是给人下判断用的，坐标一栏是废的，等于让人凭感觉改板。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildReport } from '../src/core/report.mjs';

const PROJECTS = ['cases/case1-clean', 'cases/case2-violations', 'examples/real-555-board', 'examples/real-555-defects', 'examples/real-555-fixed'];
const PROFILES = [
  { copperOz: 1, solderMask: 'green' },
  { copperOz: 2, solderMask: 'white' },
  { copperOz: 2, solderMask: 'black' },
];

/** 把三块工程 × 三个工艺档全跑一遍，返回带来源标签的 findings */
function allFindings() {
  const out = [];
  for (const project of PROJECTS) {
    for (const p of PROFILES) {
      const r = buildReport({ project, ...p });
      for (const f of r.findings) out.push({ f, tag: `${project} @ ${p.copperOz}oz/${p.solderMask}` });
    }
  }
  return out;
}

test('每条 finding 的坐标都是有限数', () => {
  const all = allFindings();
  assert.ok(all.length > 0, '一条 finding 都没跑到，这条断言等于没测');
  for (const { f, tag } of all) {
    assert.ok(
      Number.isFinite(f.location.x) && Number.isFinite(f.location.y),
      `${tag} ${f.ruleId} 坐标非法：(${f.location.x}, ${f.location.y})`
    );
  }
});

test('消息里的实测值不会和阈值显示成同一个数', () => {
  // 「间距 0.2mm，低于下限 0.2mm」——判定正确，但读的人只会觉得工具算错了
  for (const { f, tag } of allFindings()) {
    const m = f.message.match(/间距\s*([\d.]+)\s*mm[^]*?下限\s*([\d.]+)\s*mm/);
    if (!m) continue;
    if (!(f.measured.value < f.threshold.min)) continue;
    assert.notEqual(
      m[1],
      m[2],
      `${tag} ${f.ruleId} 实测与阈值显示成同一个数：「${f.message}」`
    );
  }
});

test('每条 finding 都带齐可追溯字段', () => {
  const REQUIRED = ['ruleId', 'severity', 'evidence', 'layer', 'location', 'measured', 'threshold', 'message', 'suggestion', 'ref'];
  for (const { f, tag } of allFindings()) {
    for (const k of REQUIRED) {
      assert.ok(f[k] !== undefined && f[k] !== null, `${tag} ${f.ruleId} 缺字段 ${k}`);
    }
    assert.match(f.ruleId, /^DFM-[A-Z]\d\d$/, `${tag} 规则编号格式不对：${f.ruleId}`);
    assert.ok(['P0', 'P1', 'P2'].includes(f.severity), `${tag} ${f.ruleId} 严重度非法：${f.severity}`);
    assert.ok(f.ref.startsWith('http'), `${tag} ${f.ruleId} 依据不是链接：${f.ref}`);
    assert.ok(Number.isFinite(f.threshold.min), `${tag} ${f.ruleId} 阈值不是数`);
  }
});

test('焊盘标签不留空括号', () => {
  for (const { f, tag } of allFindings()) {
    assert.ok(!/\(\s*\)/.test(f.message), `${tag} ${f.ruleId} 消息里有空括号：「${f.message}」`);
  }
});

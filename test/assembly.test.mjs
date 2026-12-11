/**
 * 装配级三条规则（A01 Mark / A02 器件到板边 / A03 钢网面积比）。
 * 用合成模型，不依赖磁盘工程——这三条与数据层无关，只要几何对就能验。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { runRules, makeProfile } from '../src/rules/index.mjs';

const OUTLINE = { box: { x: 0, y: 0, w: 20, h: 10, cx: 10, cy: 5 } };

function board({ pads = [], components = [] } = {}) {
  return {
    tracks: [],
    vias: [],
    pads,
    components,
    texts: [],
    pours: [],
    outline: OUTLINE,
    schematic: null,
    warnings: [],
  };
}

const pad = (num, x, y, w, h, componentIndex = null) => ({
  num,
  net: '',
  layerId: 1,
  layer: 'TOP',
  through: false,
  x,
  y,
  box: { x, y, w, h, cx: x + w / 2, cy: y + h / 2 },
  shape: 'RECT',
  componentIndex,
});

const hit = (findings, id) => findings.filter((f) => f.ruleId === id);

test('A01：没有 Mark 点不报（单板贴装可省，不是缺陷）', () => {
  const r = runRules(board(), makeProfile({}));
  assert.equal(hit(r.findings, 'DFM-A01').length, 0);
  assert.equal(r.summary.total, 0);
  assert.equal(r.summary.verdict, 'PASS');
});

test('A01：Mark 直径不足判 P1，合规 Mark 不报', () => {
  const bad = board({
    components: [{ index: 0, designator: 'FID1' }],
    pads: [pad('1', 4, 4, 0.5, 0.5, 0)], // 直径 0.5 < 1mm*0.8
  });
  const r1 = runRules(bad, makeProfile({}));
  const a1 = hit(r1.findings, 'DFM-A01').filter((f) => f.severity === 'P1');
  assert.equal(a1.length, 1);
  assert.match(a1[0].message, /直径/);

  const good = board({
    components: [{ index: 0, designator: 'FID1' }, { index: 1, designator: 'FID2' }, { index: 2, designator: 'FID3' }],
    pads: [
      pad('1', 4, 4, 1, 1, 0),
      pad('1', 14, 4, 1, 1, 1),
      pad('1', 4, 4.6, 1, 1, 2),
    ],
  });
  const r2 = runRules(good, makeProfile({}));
  assert.equal(hit(r2.findings, 'DFM-A01').length, 0);
});

test('A02：器件焊盘贴近板边判 P1，超出板框判 P0', () => {
  const near = board({
    components: [{ index: 0, designator: 'U1' }],
    pads: [pad('1', 0.3, 4, 0.5, 0.5, 0)],
  });
  const r1 = runRules(near, makeProfile({}));
  const a1 = hit(r1.findings, 'DFM-A02');
  assert.equal(a1.length, 1);
  assert.equal(a1[0].severity, 'P1');
  assert.match(a1[0].message, /U1/);

  const outside = board({
    components: [{ index: 0, designator: 'U1' }],
    pads: [pad('1', -0.2, 4, 0.5, 0.5, 0)],
  });
  const r2 = runRules(outside, makeProfile({}));
  assert.equal(hit(r2.findings, 'DFM-A02')[0].severity, 'P0');
});

test('A02：远离板边的器件不报（真实板误报防线）', () => {
  const ok = board({
    components: [{ index: 0, designator: 'U1' }],
    pads: [pad('1', 4, 4, 0.5, 0.5, 0)],
  });
  const r = runRules(ok, makeProfile({}));
  assert.equal(hit(r.findings, 'DFM-A02').length, 0);
});

test('A03：面积比按 面积/(周长×钢网厚) 算，低于 0.66 才报', () => {
  // 0.2×0.2 焊盘：0.04 / (0.8 × 0.12) = 0.4167
  const small = board({ pads: [pad('1', 5, 4, 0.2, 0.2)] });
  const r1 = runRules(small, makeProfile({}));
  const a3 = hit(r1.findings, 'DFM-A03');
  assert.equal(a3.length, 1);
  assert.equal(a3[0].severity, 'P2');
  assert.ok(Math.abs(a3[0].measured.value - 0.417) < 0.01, `measured=${a3[0].measured.value}`);
  assert.equal(a3[0].measured.unit, 'ratio');

  // 0.5×0.5：0.25 / (2 × 0.12) = 1.04，合规
  const ok = board({ pads: [pad('1', 5, 4, 0.5, 0.5)] });
  assert.equal(hit(runRules(ok, makeProfile({})).findings, 'DFM-A03').length, 0);

  // 插件孔不走钢网
  const th = board({ pads: [{ ...pad('1', 5, 4, 0.2, 0.2), through: true }] });
  assert.equal(hit(runRules(th, makeProfile({})).findings, 'DFM-A03').length, 0);
});

test('A03：最多报 5 条，避免刷屏', () => {
  const pads = Array.from({ length: 9 }, (_, i) => pad(String(i + 1), 1 + i, 4, 0.2, 0.2));
  const r = runRules(board({ pads }), makeProfile({}));
  assert.equal(hit(r.findings, 'DFM-A03').length, 5);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readRecords } from '../src/reader/epcb2.mjs';
import { buildBoardModel } from '../src/reader/model.mjs';
import { loadBoard } from '../src/reader/project.mjs';
import { runRules, DEFAULT_PROFILE, makeProfile, maskBridgeMin, requiredWidthMm } from '../src/rules/index.mjs';

/** mm -> 源文件单位（mil），测试里直接用 mm 写期望值 */
const mil = (mm) => Math.round((mm / 0.0254) * 10000) / 10000;

const line = (type, payload) => `{"type":"${type}","ticket":1,"id":"${type}1"}||${JSON.stringify(payload)}|`;

const SRC = [
  // 0.076mm（3mil）细线
  line('LINE', { layerId: 1, netName: 'SIG', startX: mil(10), startY: mil(26), endX: mil(30), endY: mil(26), width: mil(0.076) }),
  // 0.254mm 合规线
  line('LINE', { layerId: 1, netName: 'VCC', startX: mil(10), startY: mil(10), endX: mil(30), endY: mil(10), width: mil(0.254) }),
  // 破环过孔：孔 0.3 / 外径 0.34
  line('VIA', { netName: 'SIG', centerX: mil(24), centerY: mil(34), holeDiameter: mil(0.3), viaDiameter: mil(0.34), viaType: 'NORMAL' }),
  // 正常过孔
  line('VIA', { netName: 'GND', centerX: mil(12), centerY: mil(34), holeDiameter: mil(0.3), viaDiameter: mil(0.6), viaType: 'NORMAL' }),
].join('\n');

test('解析行式记录：头部与负载分离，行尾多余竖线被剥离', () => {
  const recs = readRecords(SRC);
  assert.equal(recs.length, 4);
  assert.equal(recs[0].type, 'LINE');
  assert.equal(recs[0].payload.netName, 'SIG');
});

test('空行与坏行不致命', () => {
  const recs = readRecords('\n\nnot json\n{"type":"META","ticket":9}||{"title":"x"}|');
  assert.equal(recs.length, 1);
  assert.equal(recs[0].type, 'META');
});

test('单位换算：源文件 mil -> 模型 mm（格式文档 TPcbBase 明确 10 = 0.254mm）', () => {
  const model = buildBoardModel(readRecords(line('LINE', { layerId: 1, startX: 0, startY: 0, endX: 400, endY: 0, width: 10 })));
  assert.equal(model.tracks[0].width, 0.254);
  assert.equal(model.tracks[0].x2, 10.16); // 400mil = 10.16mm
});

test('模型收敛：走线/过孔/统计量正确（环宽按 mm 计算）', () => {
  const model = buildBoardModel(readRecords(SRC));
  assert.equal(model.tracks.length, 2);
  assert.equal(model.vias.length, 2);
  assert.equal(model.stats.minTrackWidth, 0.076);
  assert.equal(model.stats.minViaAnnulus, 0.02); // (0.34-0.3)/2，无浮点噪声
});

test('焊盘与板框可解析：坐标 mm、板框尺寸 mm', () => {
  const src = [
    line('PAD', {
      layerId: 12,
      netName: 'VCC',
      num: '1',
      centerX: mil(12),
      centerY: mil(20),
      padAngle: 0,
      hole: { holeType: 'ROUND', width: mil(0.8), height: mil(0.8) },
      defaultPad: { padType: 'ELLIPSE', width: mil(1.6), height: mil(1.6) },
      plated: true,
      padType: 'NORMAL',
    }),
    line('BOARD', { path: [[0, 0, 'L', mil(60), 0, mil(60), mil(40), 0, mil(40), 0, 0]] }),
  ].join('\n');
  const model = buildBoardModel(readRecords(src));
  assert.equal(model.pads.length, 1);
  assert.equal(model.pads[0].x, 12);
  assert.equal(model.pads[0].hole.dia, 0.8);
  assert.equal(model.pads[0].box.w, 1.6);
  assert.deepEqual(model.stats.boardSizeMm, { width: 60, height: 40 });
});

test('DFM-W01 命中细线，位置为起点坐标', () => {
  const model = buildBoardModel(readRecords(SRC));
  const w01 = runRules(model, DEFAULT_PROFILE).findings.filter((f) => f.ruleId === 'DFM-W01');
  assert.equal(w01.length, 1);
  assert.deepEqual([w01[0].location.x, w01[0].location.y], [10, 26]);
  assert.equal(w01[0].severity, 'P0');
});

test('DFM-V02 命中破环过孔，不误报正常过孔', () => {
  const model = buildBoardModel(readRecords(SRC));
  const v02 = runRules(model, DEFAULT_PROFILE).findings.filter((f) => f.ruleId === 'DFM-V02');
  assert.equal(v02.length, 1);
  assert.deepEqual([v02[0].location.x, v02[0].location.y], [24, 34]);
});

test('阻焊桥下限随铜厚与油色变化', () => {
  assert.equal(maskBridgeMin(makeProfile({ copperOz: 1, solderMask: 'green' })), 0.1);
  assert.equal(maskBridgeMin(makeProfile({ copperOz: 1, solderMask: 'white' })), 0.13);
  assert.equal(maskBridgeMin(makeProfile({ copperOz: 2, solderMask: 'green' })), 0.2);
});

test('案例：case1 全合规 PASS，case2 恰命中四处违规', () => {
  const clean = loadBoard('cases/case1-clean');
  const cleanRun = runRules(clean.model, DEFAULT_PROFILE);
  assert.equal(cleanRun.summary.P0, 0);
  assert.equal(cleanRun.summary.verdict, 'PASS');

  const bad = loadBoard('cases/case2-violations');
  const badRun = runRules(bad.model, DEFAULT_PROFILE);
  assert.deepEqual(
    badRun.findings.map((f) => f.ruleId).sort(),
    ['DFM-S01', 'DFM-V02', 'DFM-W01', 'DFM-W02']
  );
});

test('案例：工艺改版后新增阻焊桥违规，结论随参数变化', () => {
  const bad = loadBoard('cases/case2-violations');
  const standard = runRules(bad.model, DEFAULT_PROFILE);
  const upgraded = runRules(bad.model, makeProfile({ copperOz: 2, solderMask: 'white' }));
  assert.equal(upgraded.summary.P0, standard.summary.P0 + 1);
  assert.ok(upgraded.findings.some((f) => f.ruleId === 'DFM-R01' && f.measured.value === 0.18));
});

test('每条 finding 都带工艺依据链接与可核验数值', () => {
  const model = loadBoard('cases/case2-violations').model;
  for (const f of runRules(model, DEFAULT_PROFILE).findings) {
    assert.match(f.ref, /^https?:\/\//);
    assert.ok(Number.isFinite(f.measured.value));
    assert.ok(Number.isFinite(f.threshold.min));
  }
});

test('DFM-W02 线距：跨层不计、同网不计、相交判短路', () => {
  const mk = (tracks) => ({ tracks, pads: [], vias: [], texts: [], outline: { box: null } });
  const t = (net, layerId, y, x1 = 0, x2 = 10, width = 0.25) => ({
    net, layerId, x1, y1: y, x2, y2: y, width,
  });

  // 同层、异网、间距 0.06mm < 0.09mm → 命中
  const hit = runRules(mk([t('A', 1, 0), t('B', 1, 0.31)]), DEFAULT_PROFILE).findings;
  assert.equal(hit.length, 1);
  assert.equal(hit[0].ruleId, 'DFM-W02');
  assert.ok(Math.abs(hit[0].measured.value - 0.06) < 1e-6, `实测 ${hit[0].measured.value}`);
  assert.equal(hit[0].severity, 'P0');

  // 分层放置 → 不命中（各走各的层，是常规做法）
  assert.equal(runRules(mk([t('A', 1, 0), t('B', 2, 0.31)]), DEFAULT_PROFILE).findings.length, 0);

  // 同网络 → 不命中（同一块铜不存在"间距"问题）
  assert.equal(runRules(mk([t('A', 1, 0), t('A', 1, 0.31)]), DEFAULT_PROFILE).findings.length, 0);

  // 交叉必短路：实测为 0 且判 P0
  const cross = runRules(
    mk([
      t('A', 1, 0),
      { net: 'B', layerId: 1, x1: 5, y1: -3, x2: 5, y2: 3, width: 0.25 },
    ]),
    DEFAULT_PROFILE
  ).findings;
  assert.equal(cross.length, 1);
  assert.equal(cross[0].measured.value, 0);
  assert.match(cross[0].message, /短路/);

  // 2oz 档线距下限升到 0.127mm：同一对 0.11mm 的线由合规变违规
  const pair = mk([t('A', 1, 0), t('B', 1, 0.36)]);
  assert.equal(runRules(pair, DEFAULT_PROFILE).findings.length, 0);
  assert.equal(runRules(pair, makeProfile({ copperOz: 2 })).findings.length, 1);
});

test('焊盘落位：PAD 坐标为器件局部，须叠加 COMPONENT 的位置与角度', () => {
  const rec = (type, id, payload) =>
    `{"type":"${type}","ticket":1,"id":${JSON.stringify(id)}}||${JSON.stringify(payload)}|`;

  const padPayload = {
    groupId: 0,
    netName: 'VCC',
    layerId: 1,
    num: '1',
    centerX: mil(2),
    centerY: 0,
    padAngle: 0,
    hole: null,
    defaultPad: { padType: 'RECT', width: mil(1), height: mil(1) },
    specialPad: [],
    padType: 'NORMAL',
    plated: true,
  };

  const build = (angle) => {
    const src = [
      rec('COMPONENT', 'compA', { layerId: 1, x: mil(20), y: mil(10), angle }),
      rec('PAD', 'p1', padPayload),
      rec('PAD_NET', JSON.stringify(['PAD_NET', 'compA', '1', 'p1']), { padNet: 'VCC' }),
    ].join('\n');
    return buildBoardModel(readRecords(src));
  };

  // angle 0：局部 (+2, 0) → 板坐标 (22, 10)
  const m0 = build(0);
  assert.equal(m0.stats.componentCount, 1);
  assert.ok(Math.abs(m0.pads[0].x - 22) < 1e-6, `x=${m0.pads[0].x}`);
  assert.ok(Math.abs(m0.pads[0].y - 10) < 1e-6);
  assert.equal(m0.pads[0].componentId, 'compA');

  // angle 90：局部 (+2, 0) 绕器件原点逆时针 → 板坐标 (20, 12)
  const m90 = build(90);
  assert.ok(Math.abs(m90.pads[0].x - 20) < 1e-6, `x=${m90.pads[0].x}`);
  assert.ok(Math.abs(m90.pads[0].y - 12) < 1e-6, `y=${m90.pads[0].y}`);

  // 无 COMPONENT / PAD_NET 的手写样本：坐标按绝对处理，不能被平移
  const legacy = buildBoardModel(
    readRecords(rec('PAD', 'p9', { ...padPayload, centerX: mil(5), centerY: mil(3) })),
  );
  assert.ok(Math.abs(legacy.pads[0].x - 5) < 1e-6);
  assert.equal(legacy.pads[0].componentId, undefined);
  assert.equal(legacy.stats.componentCount, 0);
});

// ---------- DFM-N01 原理图先行 ----------

import { buildSchematicPage, buildSchematicModel } from '../src/reader/esch2.mjs';

const schRec = (type, id, payload) =>
  `{"type":"${type}","ticket":1,"id":${JSON.stringify(id)}}||${JSON.stringify(payload)}|`;

/** PCB 侧记录（模块级，供 DFM-N01 用例复用） */
const rec = (type, id, payload) =>
  `{"type":"${type}","ticket":1,"id":${JSON.stringify(id)}}||${JSON.stringify(payload)}|`;

test('原理图页解析：图框符号不算器件，位号来自 ATTR', () => {
  const src = [
    // 图框：DeviceName 以 Drawing-Symbol 开头
    schRec('COMPONENT', 'frame', {
      partId: 'pid1',
      x: 0,
      y: 0,
      attrs: { DeviceName: JSON.stringify({ name: 'Drawing-Symbol_A4', uuid: 'aaa' }) },
    }),
    schRec('ATTR', 'a1', { parentId: 'frame', key: 'Title Block', value: '' }),
    // 真实器件
    schRec('COMPONENT', 'u1', {
      partId: 'pid2',
      x: 100,
      y: 100,
      attrs: { DeviceName: JSON.stringify({ name: 'NE555', uuid: 'bbb' }) },
    }),
    schRec('ATTR', 'a2', { parentId: 'u1', key: 'Designator', value: 'U1' }),
    // 导线组 + 网络名
    schRec('WIRE', 'w1', { lineGroup: 'w1' }),
    schRec('ATTR', 'a3', { parentId: 'w1', key: 'NET', value: 'VCC' }),
  ].join('\n');

  const page = buildSchematicPage(readRecords(src));
  assert.equal(page.components.length, 2);
  assert.equal(page.realComponents.length, 1);
  assert.equal(page.realComponents[0].designator, 'U1');
  assert.deepEqual(page.nets, ['VCC']);
  assert.equal(page.wireCount, 1);

  const model = buildSchematicModel([page]);
  assert.deepEqual(model.designators, ['U1']);
  assert.equal(model.warnings.length, 0);
});

test('原理图只有图框时给出警告，不把它当器件', () => {
  const page = buildSchematicPage(
    readRecords(
      schRec('COMPONENT', 'frame', {
        partId: 'pid1',
        x: 0,
        y: 0,
        attrs: { DeviceName: JSON.stringify({ name: 'Drawing-Symbol_A4', uuid: 'aaa' }) },
      })
    )
  );
  assert.equal(page.realComponents.length, 0);
  assert.match(page.warnings[0], /只有图框/);
});

test('DFM-N01：PCB 有器件但无原理图页 → P1 process', () => {
  const model = buildBoardModel(
    readRecords(
      [
        rec('COMPONENT', 'compA', { layerId: 1, x: mil(20), y: mil(10), angle: 0 }),
        rec('ATTR', 'd1', { parentId: 'compA', key: 'Designator', value: 'U1' }),
      ].join('\n')
    )
  );
  model.schematic = { pageCount: 0, components: [], designators: [], nets: [], wireCount: 0, warnings: [] };
  const n01 = runRules(model, DEFAULT_PROFILE).findings.filter((f) => f.ruleId === 'DFM-N01');
  assert.equal(n01.length, 1);
  assert.equal(n01[0].severity, 'P1');
  assert.equal(n01[0].evidence, 'process');
  assert.match(n01[0].message, /没有任何原理图页/);
});

test('DFM-N01：PCB 位号在原理图里找不到 → 逐条报出', () => {
  const model = buildBoardModel(
    readRecords(
      [
        rec('COMPONENT', 'compA', { layerId: 1, x: mil(20), y: mil(10), angle: 0 }),
        rec('ATTR', 'd1', { parentId: 'compA', key: 'Designator', value: 'U1' }),
        rec('COMPONENT', 'compB', { layerId: 1, x: mil(30), y: mil(10), angle: 0 }),
        rec('ATTR', 'd2', { parentId: 'compB', key: 'Designator', value: 'R9' }),
      ].join('\n')
    )
  );
  model.schematic = {
    pageCount: 1,
    components: [{ id: 's1', designator: 'U1' }],
    designators: ['U1'],
    nets: [],
    wireCount: 0,
    warnings: [],
  };
  const n01 = runRules(model, DEFAULT_PROFILE).findings.filter((f) => f.ruleId === 'DFM-N01');
  assert.equal(n01.length, 1);
  assert.match(n01[0].message, /R9/);
});

test('DFM-N01：手写样本无 COMPONENT 时不适用，不产生噪音', () => {
  const model = buildBoardModel(readRecords(SRC));
  const n01 = runRules(model, DEFAULT_PROFILE).findings.filter((f) => f.ruleId === 'DFM-N01');
  assert.equal(n01.length, 0);
});

test('DFM-N01：原理图有网络但 PCB 铜图元全无网络 → 报网表未导入', () => {
  const model = buildBoardModel(readRecords(SRC));
  model.components = [{ id: 'c1', designator: 'U1', deviceName: 'NE555' }];
  model.schematic = {
    pageCount: 1,
    components: [{ id: 's1', designator: 'U1' }],
    designators: ['U1'],
    nets: ['SIG', 'VCC', 'GND'],
    wireCount: 3,
    warnings: [],
  };
  // 把所有铜图元网络清空，模拟「网表没导入」
  for (const t of model.tracks) t.net = '';
  for (const p of model.pads) p.net = '';
  const n01 = runRules(model, DEFAULT_PROFILE).findings.filter((f) => f.ruleId === 'DFM-N01');
  assert.equal(n01.length, 1);
  assert.match(n01[0].message, /网表未导入/);
});

test('DFM-V03：过孔落进贴片焊盘 → 盘中孔，落进通孔焊盘不报', () => {
  const model = buildBoardModel(readRecords(SRC));
  // 通孔焊盘（1.6×1.6）与贴片焊盘（0.9×0.8），坐标即包围盒中心
  model.pads = [
    { id: 'p1', num: '1', net: 'GND', layerId: 12, through: true, x: 12, y: 20, box: { x: 11.2, y: 19.2, w: 1.6, h: 1.6 } },
    { id: 'p2', num: '3', net: 'VCC', layerId: 1, through: false, x: 30, y: 20, box: { x: 29.55, y: 19.6, w: 0.9, h: 0.8 } },
  ];
  model.vias = [
    { id: 'v1', net: 'GND', x: 12, y: 20, hole: 0.3, dia: 0.6, annulus: 0.15 },
    { id: 'v2', net: 'VCC', x: 30, y: 20, hole: 0.3, dia: 0.6, annulus: 0.15 },
    { id: 'v3', net: 'GND', x: 5, y: 5, hole: 0.3, dia: 0.6, annulus: 0.15 },
  ];
  const v03 = runRules(model, DEFAULT_PROFILE).findings.filter((f) => f.ruleId === 'DFM-V03');
  // v1 落在通孔焊盘上（本就算孔，跳过）；v2 落在贴片焊盘上（命中）；v3 在空板区
  assert.equal(v03.length, 1);
  assert.equal(v03[0].pad, '3');
});

test('DFM-P01：铺铜保留孤岛才报，正常铺铜不报', () => {
  const model = buildBoardModel(readRecords(SRC));
  model.pours = [{ id: 'p1', net: 'GND', layerId: 2, layer: 'BOTTOM', keepIsland: false }];
  assert.equal(runRules(model, DEFAULT_PROFILE).findings.filter((f) => f.ruleId === 'DFM-P01').length, 0);
  model.pours[0].keepIsland = true;
  const hit = runRules(model, DEFAULT_PROFILE).findings.filter((f) => f.ruleId === 'DFM-P01');
  assert.equal(hit.length, 1);
  assert.match(hit[0].message, /孤岛/);
});

test('DFM-C01：电源网络按 IPC-2221 校载流，信号网络不参与', () => {
  const model = buildBoardModel(readRecords(SRC));
  // 1oz / 1A / 温升 10°C → 0.30mm
  assert.ok(Math.abs(requiredWidthMm(1, { copperOz: 1, tempRise: 10 }) - 0.3) < 0.005);
  // 2oz 铜厚翻倍，同样电流需要的线宽减半
  assert.ok(requiredWidthMm(1, { copperOz: 2, tempRise: 10 }) < 0.16);

  model.tracks = [
    { id: 't1', net: 'VCC', layerId: 1, layer: 'TOP', x1: 0, y1: 0, x2: 10, y2: 0, width: 0.2 },
    { id: 't2', net: 'VCC', layerId: 1, layer: 'TOP', x1: 0, y1: 1, x2: 10, y2: 1, width: 0.5 },
    { id: 't3', net: 'SIG', layerId: 1, layer: 'TOP', x1: 0, y1: 2, x2: 10, y2: 2, width: 0.1 },
  ];
  const c01 = runRules(model, DEFAULT_PROFILE).findings.filter((f) => f.ruleId === 'DFM-C01');
  // 只报 VCC 的最细一段 0.2mm；SIG 不是电源网络，0.1mm 也不报
  assert.equal(c01.length, 1);
  assert.equal(c01[0].net, 'VCC');
  assert.equal(c01[0].measured.value, 0.2);
  // 把电流降到 0.5A 就不再报——证明是参数驱动而非写死
  const relaxed = runRules(model, { ...DEFAULT_PROFILE, powerNetCurrent: 0.5 }).findings.filter((f) => f.ruleId === 'DFM-C01');
  assert.equal(relaxed.length, 0);
});

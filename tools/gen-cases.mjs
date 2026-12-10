#!/usr/bin/env node
/**
 * 生成测试案例工程（纯文本写入 .epcb2，不依赖 EDA 客户端）。
 *
 * 为什么要手写源文件而不是用 EDA 画：
 *   1. 案例必须可复现、可审查 —— 评审能直接读 diff 看到「埋了什么违规」；
 *   2. CI 里不该装 EDA；
 *   3. 格式文档（doc format 命名空间）明确支持直接生成工程文件。
 *
 * 单位：源文件用 mil，本脚本入参用 mm，写盘时统一换算。
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const MIL = 1 / 0.0254;
const toMil = (mm) => Math.round(mm * MIL * 10000) / 10000;

let ticket = 400;
const line = (type, id, payload) =>
  `{"type":"${type}","ticket":${(ticket += 1)},"id":${JSON.stringify(id)}}||${JSON.stringify(payload)}|\n`;

/**
 * 板框：左下角 (0,0)，宽 w、高 h（mm）
 *
 * ⚠️ 真实格式（2026-12-09 用 pcb_PrimitivePolyline 在 EDA 4.1.126 实测）：
 *   type 是 POLY（不是 BOARD），path 是**平铺数组**（不是嵌套一层），
 *   且除 path 外还有 10 个字段。旧实现写成 BOARD + 嵌套 path，是 EDA 打不开的原因之一。
 *   见 docs/13_EDA画板实测.md §2 坑 3。
 */
const boardRecord = (w, h) =>
  line('POLY', 'board', {
    partitionId: '',
    groupId: 0,
    netName: '',
    layerId: 11, // BOARD_OUTLINE
    width: 10,
    path: [0, 0, 'L', toMil(w), 0, toMil(w), toMil(h), 0, toMil(h), 0, 0],
    locked: false,
    zIndex: -1,
    specialColor: null,
    polyType: 'NORMAL',
  });

const padRecord = ({ num, net, x, y, w, h, hole, shape = 'ELLIPSE', layerId = 12, plated = true }) => {
  const payload = {
    partitionId: '',
    groupId: 0,
    layerId,
    netName: net,
    num,
    centerX: toMil(x),
    centerY: toMil(y),
    padAngle: 0,
    hole: hole
      ? {
          holeType: 'ROUND',
          width: toMil(hole),
          height: toMil(hole),
        }
      : null,
    defaultPad:
      shape === 'RECT'
        ? { padType: 'RECT', width: toMil(w), height: toMil(h), radius: 0 }
        : { padType: shape, width: toMil(w), height: toMil(h) },
    specialPad: [],
    padOffsetX: 0,
    padOffsetY: 0,
    relativeAngle: 0,
    plated,
    padType: 'NORMAL',
    unusedInnerLayers: [],
    attrsMap: {},
    refs: [],
    locked: false,
    zIndex: -1,
  };
  return line('PAD', `pad${num}`, payload);
};

const trackRecord = ({ net = '', layerId = 1, x1, y1, x2, y2, width }) =>
  line('LINE', `trk${(ticket += 1).toString(36)}`, {
    partitionId: '',
    groupId: 0,
    netName: net,
    layerId,
    startX: toMil(x1),
    startY: toMil(y1),
    endX: toMil(x2),
    endY: toMil(y2),
    width: toMil(width),
    locked: false,
    zIndex: -1,
  });

const viaRecord = ({ net = '', x, y, hole, dia, viaType = 'NORMAL' }) =>
  line('VIA', `via${(ticket += 1).toString(36)}`, {
    partitionId: '',
    groupId: 0,
    netName: net,
    ruleName: '',
    centerX: toMil(x),
    centerY: toMil(y),
    holeDiameter: toMil(hole),
    viaDiameter: toMil(dia),
    viaType,
    topSolderExpansion: null,
    bottomSolderExpansion: null,
    locked: false,
    unusedInnerLayers: [],
    propagationDelay: 0,
  });

const textRecord = ({ text, layerId = 3, x, y, fontMm = 1, strokeMm = 0.15, angle = 0, origin = 'CENTER_MIDDLE' }) =>
  line('STRING', `txt${(ticket += 1).toString(36)}`, {
    partitionId: '',
    groupId: 0,
    layerId,
    x: toMil(x),
    y: toMil(y),
    text,
    fontFamily: 'default',
    fontSize: toMil(fontMm),
    strokeWidth: toMil(strokeMm),
    bold: 0,
    italic: 0,
    origin,
    angle,
    reverse: false,
    expansion: 0,
    mirror: layerId === 4,
    specialColor: '',
    locked: false,
    zIndex: -1,
  });

const pourRecord = ({ net, layerId = 1, name, order = 1, w, h, keepIsland = false }) => {
  const inset = 0.5;
  const x1 = toMil(inset);
  const y1 = toMil(inset);
  const x2 = toMil(w - inset);
  const y2 = toMil(h - inset);
  return line('POUR', `pour${(ticket += 1).toString(36)}`, {
    partitionId: '',
    groupId: 0,
    layerId,
    netName: net,
    width: toMil(0.254),
    name,
    order,
    path: [[x1, y1, 'L', x2, y1, x2, y2, x1, y2, x1, y1]],
    pourType: { pourType: 'SOLID', fineness: toMil(0.2) },
    keepIsland,
    locked: false,
    zIndex: -1,
  });
};

const header = (title) =>
  [
    // 记录之间以「行尾 `|` + 换行」分隔，DOCHEAD 也必须独占一行：
    // 与下一条 META 粘连会让 EDA 客户端解析失败并丢弃整个 PCB 文档。
    '{"type":"DOCHEAD","ticket":4}||{"docType":"PCB","client":"19cc6d5271c538fd","uuid":"817148e039cc5848","updateTime":1796747173068,"version":"1796747173068","editVersion":"4.1.126","user":{}}|\n',
    line('META', 'META', { title, parent: '', source: '', board: '6e50d9171d58aa4c', zIndex: null }),
    line('PRIMITIVE', '["PRIMITIVE","ALL"]', { display: true, pick: false, transparency: null, viewMode: null }),
    line('CANVAS', 'CANVAS', {
      originX: 0,
      originY: 0,
      unit: 'mil',
      gridXSize: 5,
      gridYSize: 5,
      snapXSize: 5,
      snapYSize: 5,
      altSnapXSize: 1,
      altSnapYSize: 1,
      gridType: 'OUTLETS',
      multiGridType: 'NONE',
      multiGridRatio: 5,
      highlightValue: 0.5,
      layerBrightness: 'NORMAL',
    }),
    line('ACTIVE_LAYER', 'ACTIVE_LAYER', { layerId: 1 }),
    line('NET', '["NET",""]', { netType: null, specialColor: null, retLine: true, differentialName: null, isPositiveNet: false, equalLengthGroupName: null }),
    line('D3_ATTRIBUTE', 'D3_ATTRIBUTE', {
      materials: 'substrate_yellow',
      silkTechnology: 'standardSilk',
      backgroundColor: '#000000',
      boardColor: 'blue',
      sprayColor: 'gold',
      layerExpose: 0,
      substrateHeight: 0,
    }),
  ].join('');

/**
 * 60×40mm 双层板。
 * 埋点通过参数控制，保证 clean / violations 两块板几何完全同源。
 */
function buildBoard({ title, thinTrack = false, brokenVia = false, silkOnPad = false, tightSpacing = false }) {
  const W = 60;
  const H = 40;
  ticket = 400;
  const body = [];
  body.push(boardRecord(W, H));

  // 板边一个整板 GND 覆铜（不保留孤岛）
  body.push(pourRecord({ net: 'GND', name: 'GND', w: W, h: H, keepIsland: false }));

  // R1：直插件，1.6mm 盘 / 0.8mm 孔，两脚间距 6mm
  body.push(padRecord({ num: '1', net: 'VCC', x: 12, y: 20, w: 1.6, h: 1.6, hole: 0.8 }));
  body.push(padRecord({ num: '2', net: 'GND', x: 18, y: 20, w: 1.6, h: 1.6, hole: 0.8 }));

  // C1：0603 贴片，焊盘 0.9×0.8，间距 1mm（合规）
  body.push(padRecord({ num: '3', net: 'VCC', x: 30, y: 20, w: 0.9, h: 0.8, shape: 'RECT', layerId: 1 }));
  body.push(padRecord({ num: '4', net: 'GND', x: 32, y: 20, w: 0.9, h: 0.8, shape: 'RECT', layerId: 1 }));

  // J1：0.68mm 间距排针，焊盘 0.5mm 宽 → 间距 0.18mm（1oz 绿油合规，2oz/白油触发 R01）
  body.push(padRecord({ num: '5', net: 'SIG', x: 48, y: 20, w: 0.5, h: 1.2, shape: 'RECT', layerId: 1 }));
  body.push(padRecord({ num: '6', net: 'GND', x: 48.68, y: 20, w: 0.5, h: 1.2, shape: 'RECT', layerId: 1 }));

  // 走线：电源 0.4（1oz / 1A / 温升 10°C 需 ≥0.30），信号 0.15，都在常规档内
  body.push(trackRecord({ net: 'VCC', x1: 12, y1: 20, x2: 12, y2: 24, width: 0.4 }));
  body.push(trackRecord({ net: 'VCC', x1: 12, y1: 24, x2: 30, y2: 24, width: 0.4 }));
  body.push(trackRecord({ net: 'VCC', x1: 30, y1: 24, x2: 30, y2: 20.4, width: 0.4 }));
  body.push(trackRecord({ net: 'GND', layerId: 2, x1: 18, y1: 20, x2: 18, y2: 28, width: 0.4 }));
  body.push(trackRecord({ net: 'SIG', x1: 48, y1: 20, x2: 44, y2: 26, width: 0.15 }));

  // 违规埋点 1：细线 0.076mm
  if (thinTrack) body.push(trackRecord({ net: 'SIG', x1: 44, y1: 26, x2: 40, y2: 26, width: 0.076 }));

  // 合规过孔
  body.push(viaRecord({ net: 'GND', x: 40, y: 30, hole: 0.3, dia: 0.6 }));
  body.push(viaRecord({ net: 'VCC', x: 36, y: 30, hole: 0.3, dia: 0.6 }));
  // 违规埋点 2：破环过孔（0.3 / 0.34 环宽 0.02）
  if (brokenVia) body.push(viaRecord({ net: 'SIG', x: 44, y: 30, hole: 0.3, dia: 0.34 }));

  // 丝印：位号 R1、C1，字高 1mm、线宽 0.15mm，均离焊盘 >0.5mm
  body.push(textRecord({ text: 'R1', x: 15, y: 23, fontMm: 1, strokeMm: 0.15 }));
  body.push(textRecord({ text: 'C1', x: 31, y: 23, fontMm: 1, strokeMm: 0.15 }));

  // 违规埋点 4：同层线距 0.06mm（两条 0.25mm 平行走线，中心距 0.31mm）
  // 用 SIG/SIG2 而非电源网络：这两条只验间距，不该顺带触发载流规则
  if (tightSpacing) {
    body.push(trackRecord({ net: 'SIG', x1: 6, y1: 10, x2: 26, y2: 10, width: 0.25 }));
    body.push(trackRecord({ net: 'SIG2', x1: 6, y1: 10.31, x2: 26, y2: 10.31, width: 0.25 }));
  }

  // 违规埋点 3：丝印压焊盘（文字左边缘压进 R1 焊盘 1 内部 0.6mm）
  if (silkOnPad) body.push(textRecord({ text: 'TP1', x: 12.2, y: 20, fontMm: 1, strokeMm: 0.15, origin: 'LEFT_MIDDLE' }));

  // EDA 实测格式：最后一条记录没有行尾 `|`，也没有结尾换行
  return (header(title) + body.join('')).replace(/\|\n$/, '');
}

const PCB_UUID = '817148e039cc5848';
const BOARD_UUID = '6e50d9171d58aa4c';

/**
 * 工程索引：必须把 PCB 注册进 profile.pcbs，uuid 与 .epcb2 的 DOCHEAD.uuid 一致，
 * 否则客户端能打开工程但读不到任何 PCB（实测踩过）。
 */
const indexJson = (name) =>
  JSON.stringify(
    {
      name,
      owner_uuid: '00000000000000000000000000000000',
      creator_uuid: '00000000000000000000000000000000',
      created_at: '2026-12-09 10:00:00',
      updated_at: '2026-12-09 10:00:00',
      modifier_uuid: '00000000000000000000000000000000',
      content: 'DFM Guard 测试案例（纯文本生成，未依赖 EDA 客户端）',
      archive: false,
      cbb_project: 0,
      thumb: '',
      ticket: 1,
      g_ticket: 1,
      boards: [],
      block_symbol_attrs_groups: {},
      default_sheet: '',
      branch_uuid: '',
      pcb_count: 1,
      format: 'folder',
      profile: {
        boards: { [BOARD_UUID]: { uuid: BOARD_UUID, title: 'Board1', zIndex: 1 } },
        schematics: {},
        sheets: {},
        pcbs: {
          [PCB_UUID]: {
            uuid: PCB_UUID,
            title: 'PCB1',
            board: BOARD_UUID,
            parent_uuid: '',
            source: '',
            version: '1796747173068',
            updateTime: 1796747173068,
          },
        },
        panels: {},
        blockSymbols: {},
        owner: { uuid: '00000000000000000000000000000000' },
        simSchematics: {},
        simulations: {},
      },
      config: { defaultSheet: '', settings: {} },
    },
    null,
    2
  );

const root = fileURLToPath(new URL('..', import.meta.url));
const cases = [
  { dir: 'case1-clean', title: 'case1-clean', opts: {} },
  { dir: 'case2-violations', title: 'case2-violations', opts: { thinTrack: true, brokenVia: true, silkOnPad: true, tightSpacing: true } },
];

for (const c of cases) {
  const target = join(root, 'cases', c.dir);
  mkdirSync(join(target, 'pcb'), { recursive: true });
  writeFileSync(join(target, 'pcb', 'PCB1.epcb2'), buildBoard({ title: c.title, ...c.opts }), 'utf8');
  writeFileSync(join(target, `${c.dir}.eprj3`), indexJson(c.title), 'utf8');
  console.log('written', join('cases', c.dir));
}

/**
 * DFM 规则集（v1，几何类先行）。
 * 每条规则签名统一：check(model, profile) -> Finding[]
 * severity: P0 做不出来/必然加价 · P1 大概率降级 · P2 提示
 * evidence: 'spec' 来自嘉立创公开工艺文档 · 'heuristic' 工程经验/几何估算
 */
import { rectGap, segmentToBoxDistance, segmentToSegmentDistance, round } from '../reader/geometry.mjs';

/** 基础档：FR4、1oz、绿油、常规工艺 */
export const DEFAULT_PROFILE = {
  name: 'standard',
  copperOz: 1,
  solderMask: 'green',
  minTrackWidth: 0.09, // mm，3.5mil
  minTrackSpacing: 0.09,
  minViaHole: 0.15,
  minViaDia: 0.25,
  minViaAnnulus: 0.05,
  silkToPad: 0.15, // 丝印到露铜焊盘
  minSilkFontSize: 1.0,
  minSilkStroke: 0.15,
  copperToEdge: 0.2, // 锣边到铜
  powerNetCurrent: 1, // A，电源网络载流假设值（C01 用，可被 --current 覆盖）
  tempRise: 10, // °C，允许温升（C01 用）
  // ── 装配级（A 组）：画得出 ≠ 贴得出 ──
  componentToEdge: 0.5, // mm，贴片器件焊盘群到板边（拼板 V 割边按 3mm 收紧）
  stencilThickness: 0.12, // mm，钢网厚度（无特殊要求时的常规值）
  minAreaRatio: 0.66, // 钢网开窗面积比下限（IPC-7525 公开应用指南常用值）
  markDia: 1.0, // mm，Mark 点直径
  markToEdge: 3.5, // mm，Mark 点到板边
  minMarks: 3, // 个，拼板贴装建议的对角 Mark 数量
};

// 电源/回流网络：只对这些网络做载流校验，避免把信号节点当成电源
const POWER_NET = /^(V?BUS|V?BAT|VCC|VDD|VIN|VSYS|V_SYS|GND|AGND|PGND|PWR|\+?5V|\+?3V3|\+?3\.3V)$/i;

/**
 * IPC-2221 导体载流公式反解线宽（外层，k=0.048）。
 * A[mil²] = (I / (k · ΔT^0.44))^(1/0.725)，W = A / 铜厚。
 * 1oz ≈ 35µm ≈ 1.378mil。结果换算为 mm。
 */
export function requiredWidthMm(currentA, profile) {
  const dT = profile.tempRise ?? 10;
  const areaMil2 = (currentA / (0.048 * dT ** 0.44)) ** (1 / 0.725);
  const thicknessMil = (profile.copperOz || 1) * 1.378;
  return (areaMil2 / thicknessMil) * 0.0254;
}

const MASK_BRIDGE_BASE = 0.1; // 绿油 1oz
const MASK_BRIDGE_COLOR = { green: 0.1, blue: 0.1, red: 0.1, white: 0.13, black: 0.13 };
const MASK_BRIDGE_2OZ = 0.2;

/** 阻焊桥下限：随油色与铜厚变化，取最严的一条 */
export function maskBridgeMin(profile) {
  const color = MASK_BRIDGE_COLOR[profile.solderMask] ?? MASK_BRIDGE_BASE;
  const copper = profile.copperOz >= 2 ? MASK_BRIDGE_2OZ : MASK_BRIDGE_BASE;
  return Math.max(color, copper);
}

/** 工艺档位组合，供 CLI 的 --process / --copper / --solder-mask 拼装 */
export function makeProfile({ copperOz = 1, solderMask = 'green', name } = {}) {
  const p = { ...DEFAULT_PROFILE, copperOz: Number(copperOz), solderMask };
  if (copperOz >= 2) {
    // 2oz 对细线与过孔更严：官方加价档也不建议 <0.15mm 走线
    p.minTrackWidth = 0.127;
    p.minTrackSpacing = 0.127;
  }
  p.name = name || `${copperOz}oz-${solderMask}`;
  return p;
}

const refs = {
  capability: 'https://www.jlc.com/portal/appointCapability.html',
  tech: 'https://www.jlc.com/portal/vtechnology.html',
  via: 'http://jlc.com/portal/q6i48279.html',
  flow: 'https://prodocs.lceda.cn/',
  ipc: 'https://www.ipc.org/',
};

function finding(rule, profile, extra) {
  const unit = extra.unit || 'mm';
  return {
    ruleId: rule.id,
    severity: extra.severity || rule.severity,
    evidence: extra.evidence || rule.evidence,
    layer: extra.layer || null,
    location: { x: round(extra.x, 3), y: round(extra.y, 3), unit: 'mm' },
    measured: { value: round(extra.measured, 4), unit },
    threshold: { min: extra.min, unit, profile: profile.name },
    message: extra.message,
    suggestion: extra.suggestion,
    ref: rule.ref,
    ...(extra.meta || {}),
  };
}

/** 找出铜皮上距离最近的一对不同网络焊盘（用于阻焊桥与间距规则） */
export function closestPadPair(model) {
  const pads = model.pads.filter((p) => p.box);
  let best = null;
  for (let i = 0; i < pads.length; i += 1) {
    for (let j = i + 1; j < pads.length; j += 1) {
      const a = pads[i];
      const b = pads[j];
      // 层不相交则跳过：多层焊盘同时出现在正反面
      const shareLayer = a.through || b.through || a.layerId === b.layerId;
      if (!shareLayer) continue;
      if (a.net && b.net && a.net === b.net) continue;
      const gap = rectGap(a.box, b.box);
      if (!best || gap < best.gap) best = { a, b, gap };
    }
  }
  return best;
}

/** 同层铜图元收集：走线=线段+半宽，焊盘/过孔=外接框（焊盘↔焊盘交给 R01） */
function copperItems(model) {
  const items = [];
  for (const t of model.tracks) {
    if (!Number.isFinite(t.width)) continue;
    items.push({
      kind: 'track',
      net: t.net,
      layerId: t.layerId,
      seg: [{ x: t.x1, y: t.y1 }, { x: t.x2, y: t.y2 }],
      half: t.width / 2,
      width: t.width,
      at: { x: t.x1, y: t.y1 },
    });
  }
  for (const p of model.pads) {
    if (!p.box) continue;
    items.push({
      kind: 'pad',
      net: p.net,
      num: p.num,
      layerId: p.layerId,
      box: p.box,
      half: 0,
      at: { x: p.box.x + p.box.w / 2, y: p.box.y + p.box.h / 2 },
    });
  }
  for (const v of model.vias) {
    if (!Number.isFinite(v.dia)) continue;
    const half = v.dia / 2;
    items.push({
      kind: 'via',
      net: v.net,
      layerId: 12, // MULTI：贯穿所有层
      box: { x: v.x - half, y: v.y - half, w: v.dia, h: v.dia, cx: v.x, cy: v.y },
      half: 0,
      at: { x: v.x, y: v.y },
    });
  }
  return items;
}

function sameCopperLayer(a, b) {
  if (a.layerId === 12 || b.layerId === 12) return true; // 通孔类贯穿
  return a.layerId === b.layerId;
}

/** 铜到铜净间距：线段按半宽外扩，框按外接矩形 */
function copperGap(a, b) {
  if (a.kind === 'track' && b.kind === 'track') {
    return segmentToSegmentDistance(a.seg[0], a.seg[1], b.seg[0], b.seg[1]) - a.half - b.half;
  }
  if (a.kind === 'track') return segmentToBoxDistance(a.seg[0], a.seg[1], b.box) - a.half;
  if (b.kind === 'track') return segmentToBoxDistance(b.seg[0], b.seg[1], a.box) - b.half;
  return rectGap(a.box, b.box);
}

function layerLabel(item) {
  if (item.layerId === 1) return 'TOP';
  if (item.layerId === 2) return 'BOTTOM';
  if (item.layerId === 12) return 'MULTI';
  return `L${item.layerId}`;
}

function describe(item) {
  if (item.kind === 'track') return `走线(${item.net || '?'}, ${round(item.width, 3)}mm)`;
  if (item.kind === 'pad') return `焊盘${item.num}(${item.net || '?'})`;
  return `过孔(${item.net || '?'})`;
}

/** 焊盘标签：网络未分配时不留空括号，口径与 describe 一致 */
function padLabel(p) {
  return `${p.num}(${p.net || '?'})`;
}

/**
 * 长度格式化：默认 2 位小数。若四舍五入后与阈值相同，会写出
 * "间距 0.2mm，低于下限 0.2mm" 这种自相矛盾的句子——此时加精度直到能区分。
 */
function lenNear(v, ref) {
  for (let d = 2; d <= 4; d += 1) {
    const s = v.toFixed(d);
    if (Math.abs(Number(s) - ref) > 1e-9) return s;
  }
  return v.toFixed(4);
}

export const rules = [
  {
    id: 'DFM-W01',
    severity: 'P0',
    evidence: 'spec',
    title: '最小线宽',
    ref: refs.tech,
    check(model, profile) {
      const out = [];
      for (const t of model.tracks) {
        if (!Number.isFinite(t.width)) continue;
        if (t.width < profile.minTrackWidth) {
          out.push(
            finding(this, profile, {
              layer: t.layer,
              x: t.x1,
              y: t.y1,
              measured: t.width,
              min: profile.minTrackWidth,
              message: `走线宽度 ${round(t.width, 3)}mm 低于 ${profile.name} 档下限 ${profile.minTrackWidth}mm`,
              suggestion: `该段加宽至 ${profile.minTrackWidth}mm 以上（推荐 0.15mm），或改走内层`,
            })
          );
        }
      }
      return out;
    },
  },
  {
    id: 'DFM-W02',
    severity: 'P0',
    evidence: 'spec',
    title: '最小线距（同层铜）',
    ref: refs.tech,
    check(model, profile) {
      const min = profile.minTrackSpacing;
      const items = copperItems(model);
      const pairs = [];
      for (let i = 0; i < items.length; i += 1) {
        for (let j = i + 1; j < items.length; j += 1) {
          const a = items[i];
          const b = items[j];
          // 焊盘↔焊盘由 DFM-R01（阻焊桥）负责，这里不重复报
          if (a.kind === 'pad' && b.kind === 'pad') continue;
          if (!sameCopperLayer(a, b)) continue;
          // 网络未分配时无法判定短路是否成立：空网络既不能证明"不同网络"，
          // 也不能证明"同网络"。真实板子上大量走线/过孔是画完未分配网络的，
          // 若按 P0 报，会把合规板子误判成大面积短路。故降级为 P2 如实标注。
          const netKnown = Boolean(a.net && b.net);
          if (netKnown && a.net === b.net) continue;
          const gap = copperGap(a, b);
          if (!Number.isFinite(gap) || gap >= min) continue;
          pairs.push({ a, b, gap, netKnown });
        }
      }
      // 已知不同网络的排在前面，保证 P0 名额先给真缺陷
      pairs.sort((x, y) => (x.netKnown === y.netKnown ? x.gap - y.gap : x.netKnown ? -1 : 1));
      const confirmed = pairs.filter((p) => p.netKnown).slice(0, 8);
      const unknown = pairs.filter((p) => !p.netKnown).slice(0, 3);
      return [...confirmed, ...unknown].map(({ a, b, gap, netKnown }) =>
        finding(this, profile, {
          layer: layerLabel(a),
          x: (a.at.x + b.at.x) / 2,
          y: (a.at.y + b.at.y) / 2,
          measured: Math.max(gap, 0),
          min,
          severity: netKnown ? undefined : 'P2',
          message: netKnown
            ? gap < 0
              ? `${describe(a)} 与 ${describe(b)} 同层重叠 ${round(-gap, 3)}mm（不同网络），蚀刻会短路`
              : `${describe(a)} 与 ${describe(b)} 同层铜间距 ${round(gap, 3)}mm，低于 ${profile.name} 档下限 ${min}mm`
            : `${describe(a)} 与 ${describe(b)} 同层距离 ${round(Math.max(gap, 0), 3)}mm，但一方未分配网络，无法判定是否短路`,
          suggestion: netKnown
            ? `拉开到 ${min}mm 以上；密集区可改走内层、或把其中一段并到同网络`
            : `在 EDA 中为走线/过孔分配网络（或铺铜后重新生成网络表）再复检；本项不计入合格判定`,
          meta: { meta: { items: [describe(a), describe(b)], nets: [a.net, b.net], netKnown } },
        })
      );
    },
  },
  {
    id: 'DFM-V01',
    severity: 'P0',
    evidence: 'spec',
    title: '过孔内径下限',
    ref: refs.via,
    check(model, profile) {
      const out = [];
      for (const v of model.vias) {
        if (v.hole < profile.minViaHole) {
          out.push(
            finding(this, profile, {
              layer: 'VIA',
              x: v.x,
              y: v.y,
              measured: v.hole,
              min: profile.minViaHole,
              message: `过孔内径 ${round(v.hole, 3)}mm 小于工艺下限 ${profile.minViaHole}mm`,
              suggestion: '内径放大到 0.15mm 以上，或改用盘中孔工艺',
            })
          );
        }
      }
      return out;
    },
  },
  {
    id: 'DFM-V02',
    severity: 'P0',
    evidence: 'spec',
    title: '过孔环宽',
    ref: refs.via,
    check(model, profile) {
      const out = [];
      for (const v of model.vias) {
        if (!Number.isFinite(v.annulus)) continue;
        if (v.annulus < profile.minViaAnnulus) {
          out.push(
            finding(this, profile, {
              layer: 'VIA',
              x: v.x,
              y: v.y,
              measured: v.annulus,
              min: profile.minViaAnnulus,
              message: `过孔环宽仅 ${round(v.annulus, 3)}mm（外径 ${round(v.dia, 3)} / 内径 ${round(v.hole, 3)}），钻孔对位一偏就破环`,
              suggestion: `外径至少放大到 ${round(v.hole + 2 * profile.minViaAnnulus, 3)}mm`,
            })
          );
        }
      }
      return out;
    },
  },
  {
    id: 'DFM-V03',
    severity: 'P1',
    evidence: 'spec',
    title: '盘中孔（过孔落焊盘）',
    ref: refs.via,
    check(model, profile) {
      const out = [];
      for (const v of model.vias) {
        const half = v.dia / 2;
        const viaBox = { x: v.x - half, y: v.y - half, w: v.dia, h: v.dia };
        for (const p of model.pads) {
          if (!p.box) continue;
          // 通孔焊盘本身就是孔，不算盘中孔
          if (p.through) continue;
          if (rectGap(p.box, viaBox) > 0) continue;
          out.push(
            finding(this, profile, {
              layer: 'VIA',
              x: v.x,
              y: v.y,
              measured: v.dia,
              min: 0,
              message: `过孔（外径 ${round(v.dia, 3)}mm）与焊盘 ${p.num} 重叠，属盘中孔：常规工艺过孔会吸锡，导致虚焊`,
              suggestion: '过孔移出焊盘；必须盘中孔时选「树脂塞孔 + 电镀填平」工艺并在下单备注',
              meta: { pad: p.num, net: v.net },
            })
          );
          break;
        }
      }
      return out;
    },
  },
  {
    id: 'DFM-R01',
    severity: 'P0',
    evidence: 'spec',
    title: '焊盘间距（阻焊桥）',
    ref: refs.capability,
    check(model, profile) {
      const min = maskBridgeMin(profile);
      const pair = closestPadPair(model);
      if (!pair || pair.gap >= min) return [];
      const { a, b, gap } = pair;
      // 中心现算，不依赖 box.cx/cy 是否存在：历史上有一处落位直接写了 {x,y,w,h}，
      // 结果报告里出现 (NaN, NaN)，坐标一栏等于废掉。
      const cx = (box) => (Number.isFinite(box.cx) ? box.cx : box.x + box.w / 2);
      const cy = (box) => (Number.isFinite(box.cy) ? box.cy : box.y + box.h / 2);
      return [
        finding(this, profile, {
          layer: a.layer,
          x: (cx(a.box) + cx(b.box)) / 2,
          y: (cy(a.box) + cy(b.box)) / 2,
          measured: Math.max(gap, 0),
          min,
          message:
            gap < 0
              ? `焊盘 ${padLabel(a)} 与 ${padLabel(b)} 在 ${profile.name} 档重叠 ${lenNear(-gap, min)}mm，阻焊无法分开`
              : `焊盘 ${padLabel(a)} 与 ${padLabel(b)} 间距 ${lenNear(gap, min)}mm，低于 ${profile.solderMask} 油 / ${profile.copperOz}oz 的阻焊桥下限 ${min}mm`,
          suggestion:
            profile.copperOz >= 2 || profile.solderMask === 'white' || profile.solderMask === 'black'
              ? '拉开焊盘或缩小焊盘；也可改回 1oz + 绿油，或申请阻焊桥加严工艺'
              : '焊盘中心距加大 0.15mm 以上，或缩小焊盘宽度',
          meta: { meta: { pads: [a.num, b.num], nets: [a.net, b.net] } },
        }),
      ];
    },
  },
  {
    id: 'DFM-S01',
    severity: 'P0',
    evidence: 'spec',
    title: '丝印压焊盘 / 开窗',
    ref: refs.capability,
    check(model, profile) {
      const out = [];
      const silkLayers = new Set([3, 4]);
      for (const t of model.texts) {
        if (!silkLayers.has(t.layerId) || !t.box) continue;
        for (const p of model.pads) {
          if (!p.box) continue;
          const sameSide = p.through || (t.layerId === 3 ? p.layerId === 1 : p.layerId === 2);
          if (!sameSide) continue;
          const gap = rectGap(t.box, p.box);
          if (gap >= profile.silkToPad) continue;
          out.push(
            finding(this, profile, {
              severity: gap < 0 ? 'P0' : 'P1',
              evidence: 'heuristic',
              layer: t.layer,
              x: t.box.cx,
              y: t.box.cy,
              measured: Math.max(gap, 0),
              min: profile.silkToPad,
              message:
                gap < 0
                  ? `丝印「${t.text}」压住焊盘 ${p.num}，开窗处丝印会被擦除或残留成白斑`
                  : `丝印「${t.text}」距焊盘 ${p.num} 仅 ${round(gap, 3)}mm，低于 ${profile.silkToPad}mm`,
              suggestion: '把丝印移出焊盘 0.15mm 以上；位号优先放到器件外侧',
              meta: { meta: { pad: p.num, text: t.text } },
            })
          );
          break; // 同一个文字只报最严重的一处，避免刷屏
        }
      }
      return out;
    },
  },
  {
    id: 'DFM-S02',
    severity: 'P2',
    evidence: 'spec',
    title: '丝印可辨识度（字高 / 线宽）',
    ref: refs.capability,
    check(model, profile) {
      const out = [];
      for (const t of model.texts) {
        if (![3, 4].includes(t.layerId)) continue;
        const tooSmall = t.fontSize < profile.minSilkFontSize;
        const tooThin = t.strokeWidth < profile.minSilkStroke;
        if (!tooSmall && !tooThin) continue;
        out.push(
          finding(this, profile, {
            layer: t.layer,
            x: t.x,
            y: t.y,
            measured: tooSmall ? t.fontSize : t.strokeWidth,
            min: tooSmall ? profile.minSilkFontSize : profile.minSilkStroke,
            message: tooSmall
              ? `丝印「${t.text}」字高 ${round(t.fontSize, 3)}mm 小于 ${profile.minSilkFontSize}mm，印出来糊`
              : `丝印「${t.text}」线宽 ${round(t.strokeWidth, 3)}mm 小于 ${profile.minSilkStroke}mm，易断线`,
            suggestion: tooSmall ? '字高放大到 1mm 以上' : '线宽加到 0.15mm 以上',
            meta: { meta: { text: t.text } },
          })
        );
      }
      return out;
    },
  },
  {
    id: 'DFM-P01',
    severity: 'P1',
    evidence: 'heuristic',
    title: '孤铜（铺铜保留孤岛）',
    ref: refs.capability,
    check(model, profile) {
      const out = [];
      const box = model.outline && model.outline.box;
      for (const p of model.pours || []) {
        if (p.keepIsland !== true) continue;
        out.push(
          finding(this, profile, {
            layer: p.layer || 'POUR',
            x: box ? box.cx : 0,
            y: box ? box.cy : 0,
            measured: 1,
            min: 0,
            unit: 'count',
            message: `铺铜（${p.net || '无网络'}，${p.layer}）设置了保留孤岛，蚀刻后可能留下与任何网络都不连的孤立铜皮`,
            suggestion: '关闭「保留孤岛」让孤铜自动移除；确需保留时打过孔接地',
            meta: { pour: p.id, net: p.net },
          })
        );
      }
      return out;
    },
  },
  {
    id: 'DFM-C01',
    severity: 'P1',
    evidence: 'heuristic',
    title: '电源网络载流线宽',
    ref: refs.tech,
    check(model, profile) {
      const current = profile.powerNetCurrent ?? 1;
      const need = requiredWidthMm(current, profile);
      const worst = new Map();
      for (const t of model.tracks) {
        if (!t.net || !POWER_NET.test(t.net)) continue;
        const cur = worst.get(t.net);
        if (!cur || t.width < cur.width) worst.set(t.net, t);
      }
      const out = [];
      for (const [net, t] of worst) {
        if (t.width >= need) continue;
        out.push(
          finding(this, profile, {
            layer: t.layer,
            x: t.x1,
            y: t.y1,
            measured: t.width,
            min: round(need, 3),
            message: `电源网络 ${net} 最细一段只有 ${round(t.width, 3)}mm；按 ${current}A、温升 ${profile.tempRise ?? 10}°C 需 ≥${round(need, 3)}mm`,
            suggestion: '电源与回流路径整体加宽；空间不够时阻焊开窗补锡，或改为铺铜走电流',
            meta: { net, assumedCurrent: current, formula: 'IPC-2221 外层' },
          })
        );
      }
      return out;
    },
  },
  {
    id: 'DFM-N01',
    severity: 'P1',
    evidence: 'process',
    title: '原理图先行（设计来源）',
    ref: refs.flow,
    check(model, profile) {
      // 手写样本与单测里的裸模型没有 components，本规则不适用
      const pcbComps = model.components || [];
      if (!pcbComps.length) return [];
      const sch = model.schematic;
      const out = [];
      const at = model.outline?.box
        ? { x: model.outline.box.x + model.outline.box.w / 2, y: model.outline.box.y + model.outline.box.h / 2 }
        : { x: 0, y: 0 };
      const emit = (measured, message, suggestion, meta) =>
        out.push(
          finding(this, profile, {
            layer: 'DOC',
            x: at.x,
            y: at.y,
            measured,
            min: 0,
            unit: 'count',
            message,
            suggestion,
            meta: { meta },
          })
        );

      if (!sch || sch.pageCount === 0) {
        emit(
          pcbComps.length,
          `PCB 上有 ${pcbComps.length} 个器件，但工程里没有任何原理图页，这块板没有设计来源`,
          '先在原理图里放器件、连线，再「导入变更」到 PCB；PCB 上的器件不允许手摆',
          { pcbComponents: pcbComps.length, schematicPages: 0 }
        );
        return out;
      }

      if (!sch.components.length) {
        emit(
          pcbComps.length,
          `PCB 上有 ${pcbComps.length} 个器件，原理图页里却只有图框、没有任何真实器件`,
          '把器件放回原理图并连线，再「导入变更」到 PCB；只画 PCB 不画原理图无法核对网表',
          { pcbComponents: pcbComps.length, schematicPages: sch.pageCount }
        );
        return out;
      }

      // 两侧都有器件：PCB 位号必须在原理图里找得到
      const schSet = new Set(sch.designators);
      const orphans = pcbComps.filter((c) => c.designator && !schSet.has(c.designator));
      for (const c of orphans.slice(0, 8)) {
        emit(
          1,
          `PCB 器件 ${c.designator}（${c.deviceName || '未知器件'}）在原理图里找不到对应位号`,
          `把 ${c.designator} 补进原理图并重新导入变更；手摆在 PCB 上的器件不参与网表`,
          { designator: c.designator, device: c.deviceName }
        );
      }

      // 原理图有网络、PCB 铜图元却全无网络：网表没导进去
      const copper = [...model.tracks, ...model.pads];
      if (sch.nets.length && copper.length && copper.every((c) => !c.net)) {
        emit(
          copper.length,
          `原理图已定义 ${sch.nets.length} 个网络，但 PCB 上 ${copper.length} 个铜图元全未分配网络，网表未导入`,
          '在 PCB 编辑器执行「从原理图导入变更」，让网表落到走线与焊盘上',
          { schematicNets: sch.nets.length, copperPrimitives: copper.length }
        );
      }
      return out;
    },
  },
  {
    id: 'DFM-E01',
    severity: 'P1',
    evidence: 'spec',
    title: '铜到板边距离',
    ref: refs.capability,
    check(model, profile) {
      const outline = model.outline.box;
      if (!outline) return [];
      const out = [];
      const edgeBoxes = edgeBands(outline);
      for (const p of model.pads) {
        if (!p.box) continue;
        const d = minDistanceToEdges(p.box, edgeBoxes);
        if (d >= profile.copperToEdge) continue;
        out.push(
          finding(this, profile, {
            severity: d < 0 ? 'P0' : 'P1',
            layer: p.layer,
            x: p.box.cx,
            y: p.box.cy,
            measured: Math.max(d, 0),
            min: profile.copperToEdge,
            message:
              d < 0
                ? `焊盘 ${p.num} 超出板框 ${round(-d, 3)}mm，铣边会切到铜`
                : `焊盘 ${p.num} 距板边仅 ${round(d, 3)}mm，低于 ${profile.copperToEdge}mm`,
            suggestion: '焊盘整体内移，保证铜到铣边 ≥0.2mm；拼板 V 割处需 ≥0.4mm',
            meta: { meta: { pad: p.num } },
          })
        );
      }
      for (const t of model.tracks) {
        const a = { x: t.x1, y: t.y1 };
        const b = { x: t.x2, y: t.y2 };
        const d = minDistanceToEdges(
          { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) },
          edgeBoxes
        );
        const copperEdge = d - t.width / 2;
        if (copperEdge >= profile.copperToEdge) continue;
        out.push(
          finding(this, profile, {
            severity: copperEdge < 0 ? 'P0' : 'P1',
            layer: t.layer,
            x: t.x1,
            y: t.y1,
            measured: Math.max(copperEdge, 0),
            min: profile.copperToEdge,
            message: `走线铜皮距板边 ${round(Math.max(copperEdge, 0), 3)}mm，低于 ${profile.copperToEdge}mm`,
            suggestion: '走线内移或缩短，避免铣边露铜',
          })
        );
      }
      return out;
    },
  },
  {
    id: 'DFM-A01',
    severity: 'P2',
    evidence: 'heuristic',
    title: '贴装基准点（Mark）',
    ref: refs.capability,
    check(model, profile) {
      const outline = model.outline.box;
      if (!outline) return [];
      const MARK = /^(FID|FIDUCIAL|MARK|MK)\d*$/i;
      const marks = model.pads.filter((p) => {
        if (!p.box) return false;
        const des = p.componentIndex != null ? model.components[p.componentIndex]?.designator : '';
        return MARK.test(String(p.num || '')) || MARK.test(String(des || ''));
      });
      if (!marks.length) {
        // 单板贴装可以完全不做 Mark（厂家用自己的工具孔/板边定位）。
        // 所以"没有 Mark"不是缺陷，不报——否则每块板都会多一条无用提示。
        return [];
      }
      const out = [];
      for (const p of marks) {
        const d = Math.min(p.box.w, p.box.h);
        const toEdge = minDistanceToEdges(p.box, edgeBands(outline));
        const diaBad = d < profile.markDia * 0.8;
        if (!diaBad && toEdge >= profile.markToEdge) continue;
        out.push(
          finding(this, profile, {
            severity: 'P1',
            layer: p.layer,
            x: p.box.cx,
            y: p.box.cy,
            measured: round(diaBad ? d : toEdge, 3),
            min: diaBad ? profile.markDia : profile.markToEdge,
            message: `Mark 点 ${p.num} ${diaBad ? `直径 ${round(d, 3)}mm` : `距板边 ${round(toEdge, 3)}mm`}，不满足贴装机视觉识别要求`,
            suggestion: 'Mark 直径 1mm（±0.05），距板边 ≥3.5mm，周围 2mm 净空',
            meta: { meta: { dia: round(d, 3), toEdge: round(toEdge, 3) } },
          })
        );
      }
      if (marks.length < profile.minMarks) {
        out.push(
          finding(this, profile, {
            severity: 'P2',
            layer: 'TOP',
            x: outline.cx,
            y: outline.cy,
            measured: marks.length,
            min: profile.minMarks,
            unit: '个',
            message: `只有 ${marks.length} 个 Mark 点，拼板贴装通常要求 ≥${profile.minMarks} 个`,
            suggestion: '在对角补到 3 个，其中一个偏移 0.5mm 打破对称，防止贴装机镜像放反',
            meta: { meta: { marks: marks.length } },
          })
        );
      }
      return out;
    },
  },
  {
    id: 'DFM-A02',
    severity: 'P1',
    evidence: 'spec',
    title: '贴片器件到板边距离',
    ref: refs.capability,
    check(model, profile) {
      const outline = model.outline.box;
      if (!outline) return [];
      const bands = edgeBands(outline);
      const groups = new Map();
      for (const pad of model.pads) {
        if (!pad.box || pad.componentIndex == null) continue;
        const g = groups.get(pad.componentIndex) || {
          des: model.components[pad.componentIndex]?.designator || `#${pad.componentIndex}`,
          minx: Infinity,
          miny: Infinity,
          maxx: -Infinity,
          maxy: -Infinity,
        };
        g.minx = Math.min(g.minx, pad.box.x);
        g.miny = Math.min(g.miny, pad.box.y);
        g.maxx = Math.max(g.maxx, pad.box.x + pad.box.w);
        g.maxy = Math.max(g.maxy, pad.box.y + pad.box.h);
        groups.set(pad.componentIndex, g);
      }
      const out = [];
      for (const g of groups.values()) {
        const box = { x: g.minx, y: g.miny, w: g.maxx - g.minx, h: g.maxy - g.miny };
        const d = minDistanceToEdges(box, bands);
        if (d >= profile.componentToEdge) continue;
        out.push(
          finding(this, profile, {
            severity: d < 0 ? 'P0' : 'P1',
            layer: 'TOP',
            x: box.x + box.w / 2,
            y: box.y + box.h / 2,
            measured: Math.max(d, 0),
            min: profile.componentToEdge,
            message:
              d < 0
                ? `器件 ${g.des} 的焊盘超出板框 ${round(-d, 3)}mm`
                : `器件 ${g.des} 焊盘距板边 ${round(d, 3)}mm，低于贴装下限 ${profile.componentToEdge}mm`,
            suggestion: `内移到 ≥${profile.componentToEdge}mm；拼板 V 割边需 ≥3mm，否则回流后分板会崩边`,
            meta: { meta: { designator: g.des } },
          })
        );
      }
      return out.slice(0, 6);
    },
  },
  {
    id: 'DFM-A03',
    severity: 'P2',
    evidence: 'spec',
    title: '钢网开窗面积比',
    ref: refs.ipc,
    check(model, profile) {
      const t = profile.stencilThickness || 0.12;
      const min = profile.minAreaRatio || 0.66;
      const bad = [];
      for (const p of model.pads) {
        if (p.through || !p.box) continue; // 插件孔不走钢网
        const w = p.box.w;
        const h = p.box.h;
        if (!(w > 0) || !(h > 0)) continue;
        const ratio = (w * h) / (2 * (w + h) * t);
        if (ratio < min) bad.push({ p, ratio, w, h });
      }
      bad.sort((a, b) => a.ratio - b.ratio);
      return bad.slice(0, 5).map(({ p, ratio, w, h }) =>
        finding(this, profile, {
          layer: p.layer,
          x: p.box.cx,
          y: p.box.cy,
          measured: round(ratio, 3),
          min,
          unit: 'ratio',
          message: `焊盘 ${p.num}（${round(w, 2)}×${round(h, 2)}mm）开窗面积比 ${round(ratio, 2)}，低于 ${min}：锡膏转移不足，易少锡/虚焊`,
          suggestion: '钢网改 0.1mm，或开窗内缩 10%；面积比低于 0.5 时需改用阶梯钢网',
          meta: { meta: { pad: p.num, w: round(w, 3), h: round(h, 3) } },
        })
      );
    },
  },
];

/** 板框四条边附近的窄带矩形，用于「到板边距离」计算 */
function edgeBands(box) {
  const pad = 5;
  return [
    { x: box.x - pad, y: box.y - pad, w: box.w + pad * 2, h: pad }, // 下
    { x: box.x - pad, y: box.y + box.h, w: box.w + pad * 2, h: pad }, // 上
    { x: box.x - pad, y: box.y, w: pad, h: box.h }, // 左
    { x: box.x + box.w, y: box.y, w: pad, h: box.h }, // 右
  ];
}

function minDistanceToEdges(target, bands) {
  let best = Infinity;
  for (const band of bands) {
    const g = rectGap(target, band);
    if (g < best) best = g;
  }
  return best;
}

export function runRules(model, profile = DEFAULT_PROFILE) {
  const findings = [];
  for (const rule of rules) findings.push(...rule.check(model, profile));
  const count = { P0: 0, P1: 0, P2: 0 };
  for (const f of findings) count[f.severity] = (count[f.severity] || 0) + 1;
  return {
    profile,
    findings: findings.sort(
      (a, b) => a.severity.localeCompare(b.severity) || a.ruleId.localeCompare(b.ruleId)
    ),
    summary: { ...count, total: findings.length, verdict: count.P0 > 0 ? 'FAIL' : 'PASS' },
  };
}

export { segmentToBoxDistance };

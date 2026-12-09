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
};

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
};

function finding(rule, profile, extra) {
  return {
    ruleId: rule.id,
    severity: extra.severity || rule.severity,
    evidence: extra.evidence || rule.evidence,
    layer: extra.layer || null,
    location: { x: round(extra.x, 3), y: round(extra.y, 3), unit: 'mm' },
    measured: { value: round(extra.measured, 4), unit: 'mm' },
    threshold: { min: extra.min, unit: 'mm', profile: profile.name },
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
      return [
        finding(this, profile, {
          layer: a.layer,
          x: (a.box.cx + b.box.cx) / 2,
          y: (a.box.cy + b.box.cy) / 2,
          measured: Math.max(gap, 0),
          min,
          message:
            gap < 0
              ? `焊盘 ${a.num}(${a.net}) 与 ${b.num}(${b.net}) 在 ${profile.name} 档重叠 ${round(-gap, 3)}mm，阻焊无法分开`
              : `焊盘 ${a.num}(${a.net}) 与 ${b.num}(${b.net}) 间距 ${round(gap, 3)}mm，低于 ${profile.solderMask} 油 / ${profile.copperOz}oz 的阻焊桥下限 ${min}mm`,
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

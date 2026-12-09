/**
 * 外部信号层：只从工程源文件算事实，**不读规则引擎的任何结论**。
 *
 * 这是「外部验证钩子」的关键——如果校验器复用 AI 或规则引擎的中间结果，
 * 那它只是在给自己签字。这里所有数值都从 model（源文件解析产物）独立重算，
 * 与 rules/ 走的是两条不同的代码路径，才能形成交叉验证。
 */
import { rectGap, round } from '../reader/geometry.mjs';

const SILK_LAYERS = new Set([3, 4]);
const THICKNESS_MIL = { 1: 1.378, 2: 2.756 }; // oz -> mil（IPC-2221 用的铜厚）

/** 板框四条边附近窄带，用于算铜到板边距离 */
function edgeBands(box, pad = 5) {
  return [
    { x: box.x - pad, y: box.y - pad, w: box.w + pad * 2, h: pad },
    { x: box.x - pad, y: box.y + box.h, w: box.w + pad * 2, h: pad },
    { x: box.x - pad, y: box.y, w: pad, h: box.h },
    { x: box.x + box.w, y: box.y, w: pad, h: box.h },
  ];
}

function distToEdges(box, bands) {
  let best = Infinity;
  for (const b of bands) {
    const g = rectGap(box, b);
    if (g < best) best = g;
  }
  return best;
}

/**
 * 计算全部可外部化的板级事实。
 * 每个值都带 source（外部信号来源），便于报告里逐条说明"谁签的字"。
 */
export function externalFacts(model, { copperOz = 1 } = {}) {
  const facts = {};
  const put = (key, value, source, extra = {}) => {
    facts[key] = { value: typeof value === 'number' ? round(value, 4) : value, source, ...extra };
  };

  // —— 几何 ——
  const widths = model.tracks.map((t) => t.width).filter(Number.isFinite);
  if (widths.length) {
    const v = Math.min(...widths);
    const t = model.tracks.find((x) => x.width === v);
    put('min_track_width', v, 'epcb2 源文件 · LINE.width', { at: { x: t.x1, y: t.y1 }, layer: t.layer });
  }

  const holes = model.vias.map((v) => v.hole).filter(Number.isFinite);
  if (holes.length) {
    const v = Math.min(...holes);
    const t = model.vias.find((x) => x.hole === v);
    put('min_via_hole', v, 'epcb2 源文件 · VIA.holeDiameter', { at: { x: t.x, y: t.y } });
  }

  const annuli = model.vias.map((v) => v.annulus).filter(Number.isFinite);
  if (annuli.length) {
    const v = Math.min(...annuli);
    const t = model.vias.find((x) => x.annulus === v);
    put('min_via_annulus', v, 'epcb2 源文件 · (viaDiameter - holeDiameter) / 2', { at: { x: t.x, y: t.y } });
  }

  const boxed = model.pads.filter((p) => p.box);
  let bestGap = null;
  for (let i = 0; i < boxed.length; i += 1) {
    for (let j = i + 1; j < boxed.length; j += 1) {
      const a = boxed[i];
      const b = boxed[j];
      if (!(a.through || b.through || a.layerId === b.layerId)) continue;
      if (a.net && b.net && a.net === b.net) continue;
      const g = rectGap(a.box, b.box);
      if (!bestGap || g < bestGap.value) {
        bestGap = {
          value: g,
          at: { x: round((a.box.cx + b.box.cx) / 2, 3), y: round((a.box.cy + b.box.cy) / 2, 3) },
          pads: [a.num, b.num],
        };
      }
    }
  }
  if (bestGap) put('min_pad_gap', bestGap.value, 'epcb2 源文件 · PAD 外框两两最近距离', bestGap);

  let bestSilk = null;
  for (const t of model.texts) {
    if (!SILK_LAYERS.has(t.layerId) || !t.box) continue;
    for (const p of boxed) {
      const sameSide = p.through || (t.layerId === 3 ? p.layerId === 1 : p.layerId === 2);
      if (!sameSide) continue;
      const g = rectGap(t.box, p.box);
      if (!bestSilk || g < bestSilk.value) {
        bestSilk = {
          value: g,
          at: { x: round(t.box.cx, 3), y: round(t.box.cy, 3) },
          text: t.text,
          pad: p.num,
        };
      }
    }
  }
  if (bestSilk) put('min_silk_to_pad', bestSilk.value, 'epcb2 源文件 · STRING 外框与 PAD 外框距离', bestSilk);

  if (model.outline.box) {
    const bands = edgeBands(model.outline.box);
    let best = null;
    for (const p of boxed) {
      const d = distToEdges(p.box, bands);
      if (!best || d < best.value) best = { value: d, at: { x: round(p.box.cx, 3), y: round(p.box.cy, 3) }, pad: p.num };
    }
    for (const t of model.tracks) {
      const lineBox = {
        x: Math.min(t.x1, t.x2),
        y: Math.min(t.y1, t.y2),
        w: Math.abs(t.x2 - t.x1),
        h: Math.abs(t.y2 - t.y1),
      };
      const d = distToEdges(lineBox, bands) - t.width / 2;
      if (!best || d < best.value) best = { value: d, at: { x: t.x1, y: t.y1 }, track: true };
    }
    if (best) put('min_copper_to_edge', best.value, 'epcb2 源文件 · 铜外框到板框窄带距离', best);
  }

  // —— 电气（IPC-2221 载流估算，heuristic）——
  const nets = {};
  for (const t of model.tracks) {
    if (!t.net) continue;
    (nets[t.net] ||= []).push(t);
  }
  const netInfo = {};
  for (const [name, tracks] of Object.entries(nets)) {
    const w = Math.min(...tracks.map((t) => t.width).filter(Number.isFinite));
    netInfo[name] = { minWidth: Number.isFinite(w) ? w : null, segments: tracks.length };
  }
  if (Object.keys(netInfo).length) {
    put('nets', netInfo, 'epcb2 源文件 · LINE.netName 分组', { heuristic: true });
  }

  // 记录工艺铜厚，供载流公式使用
  put('copperOz', Number(copperOz), '命令行指定（非源文件）', { heuristic: false });
  return facts;
}

/**
 * IPC-2221 外层载流：I = k · ΔT^0.44 · A^0.725
 * A 为截面积（mil²），k=0.048（外层）。反解 ΔT = (I / (k·A^0.725))^(1/0.44)
 */
export function tempRiseC({ currentA, widthMm, copperOz = 1 }) {
  const widthMil = widthMm / 0.0254;
  const thickMil = THICKNESS_MIL[Math.min(Number(copperOz), 2)] || THICKNESS_MIL[1];
  const areaMil2 = widthMil * thickMil;
  const k = 0.048;
  const dt = Math.pow(currentA / (k * Math.pow(areaMil2, 0.725)), 1 / 0.44);
  return round(dt, 2);
}

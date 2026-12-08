/**
 * 把 .epcb2 原始记录收敛成与 EDA 版本无关的中间模型。
 * 规则引擎只依赖这里的数据结构，不直接碰源文件字段名。
 */
import { RECORD_TYPES, LAYER, layerName } from './epcb2.mjs';

const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);

/** 从记录数组构建板级模型 */
export function buildBoardModel(records) {
  const tracks = [];
  const vias = [];
  const pads = [];
  const outlinePoints = [];
  const warnings = [];

  for (const rec of records) {
    const p = rec.payload;
    if (!p) continue;
    switch (rec.type) {
      case RECORD_TYPES.LINE: {
        const width = Number(p.width);
        tracks.push({
          id: rec.id,
          net: p.netName || '',
          layerId: p.layerId,
          layer: layerName(p.layerId),
          width,
          x1: Number(p.startX),
          y1: Number(p.startY),
          x2: Number(p.endX),
          y2: Number(p.endY),
          length: dist(p.startX, p.startY, p.endX, p.endY),
        });
        break;
      }
      case RECORD_TYPES.VIA: {
        const hole = Number(p.holeDiameter);
        const dia = Number(p.viaDiameter);
        vias.push({
          id: rec.id,
          net: p.netName || '',
          x: Number(p.centerX),
          y: Number(p.centerY),
          hole,
          dia,
          annulus: (dia - hole) / 2,
          viaType: p.viaType || 'NORMAL',
        });
        break;
      }
      case RECORD_TYPES.PAD: {
        pads.push({
          id: rec.id,
          net: p.netName || '',
          layerId: p.layerId,
          x: Number(p.centerX ?? p.x),
          y: Number(p.centerY ?? p.y),
          raw: p,
        });
        break;
      }
      case RECORD_TYPES.POLYLINE: {
        if (p.layerId === LAYER.BOARD_OUTLINE) {
          const pts = p.points || p.polygon || [];
          if (Array.isArray(pts)) outlinePoints.push(...pts);
          else warnings.push('板框折线点集无法解析，已跳过');
        }
        break;
      }
      default:
        break;
    }
  }

  const model = {
    tracks,
    vias,
    pads,
    outline: { pointCount: outlinePoints.length, points: outlinePoints },
    stats: {},
    warnings,
  };
  model.stats = buildStats(model);
  return model;
}

function buildStats({ tracks, vias, pads, outline }) {
  const r3 = (n) => (Number.isFinite(n) ? Math.round(n * 1000) / 1000 : n);
  const minBy = (arr, key) => (arr.length ? r3(arr.reduce((a, b) => (b[key] < a[key] ? b : a))[key]) : null);
  const xs = [];
  const ys = [];
  for (const t of tracks) xs.push(t.x1, t.x2), ys.push(t.y1, t.y2);
  for (const v of vias) xs.push(v.x), ys.push(v.y);
  for (const p of outline.points) {
    if (typeof p === 'object' && p) {
      if (Number.isFinite(p.x)) xs.push(p.x), ys.push(p.y);
    }
  }
  const bbox = xs.length
    ? {
        minX: Math.min(...xs),
        maxX: Math.max(...xs),
        minY: Math.min(...ys),
        maxY: Math.max(...ys),
        width: Math.max(...xs) - Math.min(...xs),
        height: Math.max(...ys) - Math.min(...ys),
      }
    : null;

  return {
    trackCount: tracks.length,
    viaCount: vias.length,
    padCount: pads.length,
    outlinePointCount: outline.pointCount,
    minTrackWidth: minBy(tracks.filter((t) => Number.isFinite(t.width)), 'width'),
    minViaAnnulus: minBy(vias.filter((v) => Number.isFinite(v.annulus)), 'annulus'),
    minViaHole: minBy(vias.filter((v) => Number.isFinite(v.hole)), 'hole'),
    bbox,
    layers: [...new Set(tracks.map((t) => t.layer))].sort(),
  };
}

/** 人类可读摘要，用于 `dfm-guard dump` */
export function summarize(model) {
  const s = model.stats;
  return {
    tracks: s.trackCount,
    vias: s.viaCount,
    pads: s.padCount,
    outlinePoints: s.outlinePointCount,
    layers: s.layers,
    minTrackWidthMm: s.minTrackWidth,
    minViaAnnulusMm: s.minViaAnnulus,
    minViaHoleMm: s.minViaHole,
    bboxMm: s.bbox
      ? { width: round(s.bbox.width), height: round(s.bbox.height) }
      : null,
    warnings: model.warnings,
  };
}

const round = (n) => Math.round(n * 1000) / 1000;

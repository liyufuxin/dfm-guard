/**
 * 把 .epcb2 原始记录收敛成与 EDA 版本无关的中间模型。
 * 规则引擎只依赖这里的数据结构，不直接碰源文件字段名。
 *
 * ⚠️ 单位：源文件长度单位是 **mil**（见格式文档 TPcbBase）。
 * 本模块对外**全部换算成 mm**，规则与阈值统一用 mm，不再关心源单位。
 */
import { RECORD_TYPES, LAYER, layerName } from './epcb2.mjs';
import {
  mil2mm,
  round,
  parsePolygon,
  boxOfPoints,
  boxFromRect,
  textBox,
} from './geometry.mjs';

const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);

/** 平面旋转（度，逆时针）。0/90/180/270 走精确分支，避免浮点误差。 */
function rotatePoint(x, y, deg) {
  const a = (((Number(deg) || 0) % 360) + 360) % 360;
  if (a === 0) return [x, y];
  if (a === 90) return [-y, x];
  if (a === 180) return [-x, -y];
  if (a === 270) return [y, -x];
  const r = (a * Math.PI) / 180;
  return [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)];
}

/** 外框绕原点旋转后取轴对齐包围盒（非 90° 步进时略偏大，标 approx） */
function rotateBox(box, deg) {
  const a = (((Number(deg) || 0) % 360) + 360) % 360;
  if (a === 0) return { ...box, approx: false };
  if (a === 180) return { ...box, approx: false };
  const pts = [
    [box.x, box.y],
    [box.x + box.w, box.y],
    [box.x, box.y + box.h],
    [box.x + box.w, box.y + box.h],
  ].map(([x, y]) => rotatePoint(x, y, deg));
  const xs = pts.map((q) => q[0]);
  const ys = pts.map((q) => q[1]);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  return {
    x: round(x0, 6),
    y: round(y0, 6),
    w: round(Math.max(...xs) - x0, 6),
    h: round(Math.max(...ys) - y0, 6),
    approx: a % 90 !== 0,
  };
}

/** PAD_NET 的 id 形如 "[\"PAD_NET\",\"<器件id>\",\"<焊盘号>\",\"<焊盘局部id>\"]" */
function parsePadNetId(id) {
  if (typeof id !== 'string' || id[0] !== '[') return null;
  try {
    const arr = JSON.parse(id);
    if (!Array.isArray(arr) || arr.length < 4) return null;
    return { componentId: arr[1], padNumber: String(arr[2]), padId: arr[3] };
  } catch {
    return null;
  }
}

/** 焊盘外形 -> 轴对齐外框（mm）。旋转按 90° 步进近似，非 0/90 记为 heuristic。 */
function padBox(p) {
  const def = p.defaultPad || p.specialPad?.[0]?.pad || null;
  if (!def) return null;
  const cx = mil2mm(p.centerX);
  const cy = mil2mm(p.centerY);
  const angle = Number(p.padAngle) || 0;

  if (def.padType === 'POLYGON') {
    const poly = parsePolygon(def.path);
    if (!poly || !poly.box) return null;
    // 多边形焊盘的 path 为相对焊盘原点的偏移（格式未显式说明，按相对处理）
    return {
      box: boxFromRect(cx + poly.box.x, cy + poly.box.y, poly.box.w, poly.box.h),
      shape: 'polygon',
      approx: true,
    };
  }

  let w = mil2mm(def.width);
  let h = mil2mm(def.height);
  if (!Number.isFinite(w) || !Number.isFinite(h)) return null;
  if (Math.abs(Math.round(angle / 90) % 2) === 1) [w, h] = [h, w];
  return { box: boxFromRect(cx - w / 2, cy - h / 2, w, h), shape: def.padType, approx: false };
}

/** 焊盘孔径（mm）：THoleDef.height 是孔直径 */
function padHole(p) {
  const hole = p.hole;
  if (!hole || !Number.isFinite(hole.height)) return null;
  const d = mil2mm(hole.height);
  if (!(d > 0)) return null;
  return { dia: d, slotLength: mil2mm(hole.width), type: hole.holeType || 'ROUND' };
}

export function buildBoardModel(records) {
  const tracks = [];
  const vias = [];
  const padDrafts = [];
  const components = [];
  const componentAttrs = [];
  const padLinks = [];
  const texts = [];
  const pours = [];
  const outlinePaths = [];
  const warnings = [];

  for (const rec of records) {
    const p = rec.payload;
    if (!p) continue;
    switch (rec.type) {
      case RECORD_TYPES.LINE: {
        const width = mil2mm(p.width);
        tracks.push({
          id: rec.id,
          net: p.netName || '',
          layerId: p.layerId,
          layer: layerName(p.layerId),
          width,
          x1: mil2mm(p.startX),
          y1: mil2mm(p.startY),
          x2: mil2mm(p.endX),
          y2: mil2mm(p.endY),
          length: dist(mil2mm(p.startX), mil2mm(p.startY), mil2mm(p.endX), mil2mm(p.endY)),
        });
        break;
      }
      case RECORD_TYPES.VIA: {
        const hole = mil2mm(p.holeDiameter);
        const dia = mil2mm(p.viaDiameter);
        vias.push({
          id: rec.id,
          net: p.netName || '',
          x: mil2mm(p.centerX),
          y: mil2mm(p.centerY),
          hole,
          dia,
          annulus: round((dia - hole) / 2, 4),
          viaType: p.viaType || 'NORMAL',
        });
        break;
      }
      case RECORD_TYPES.PAD: {
        const geo = padBox(p);
        if (!geo) {
          warnings.push(`焊盘 ${p.num ?? rec.id} 缺少可解析外形，已跳过`);
          break;
        }
        // 坐标此时仍是「器件局部」：真实 EDA 板里 centerX/centerY 相对器件原点，
        // 必须由后面的 COMPONENT 变换搬到板坐标。见 model 末尾的对位逻辑。
        padDrafts.push({ rec, p, geo });
        break;
      }
      case RECORD_TYPES.COMPONENT: {
        // attrs.DeviceName 是 JSON 串 {name, source, uuid}；PCB 侧位号另走 ATTR
        let dev = null;
        try {
          dev = typeof p.attrs?.DeviceName === 'string' ? JSON.parse(p.attrs.DeviceName) : null;
        } catch {
          dev = null;
        }
        components.push({
          id: rec.id,
          index: components.length,
          layerId: p.layerId,
          x: mil2mm(p.x),
          y: mil2mm(p.y),
          angle: Number(p.angle) || 0,
          locked: p.locked === true,
          designator: null,
          deviceName: dev?.name ?? null,
          deviceUuid: dev?.uuid ?? null,
        });
        break;
      }
      case RECORD_TYPES.ATTR: {
        // PCB 侧位号不在 COMPONENT 载荷里，而是以 ATTR 挂在器件行 id 上。
        // parentId 为空的那批是封装内部属性（Pin Name / Pin Number 等），不参与。
        if (p.parentId) componentAttrs.push({ parentId: p.parentId, key: p.key, value: p.value });
        break;
      }
      case RECORD_TYPES.PAD_NET: {
        const link = parsePadNetId(rec.id);
        if (link) padLinks.push(link);
        break;
      }
      case RECORD_TYPES.STRING: {
        const fontSize = mil2mm(p.fontSize);
        const strokeWidth = mil2mm(p.strokeWidth);
        const geo = textBox({
          x: mil2mm(p.x),
          y: mil2mm(p.y),
          text: p.text ?? '',
          fontSize,
          strokeWidth,
          angle: Number(p.angle) || 0,
          origin: p.origin || 'CENTER_MIDDLE',
        });
        texts.push({
          id: rec.id,
          text: p.text ?? '',
          layerId: p.layerId,
          layer: layerName(p.layerId),
          x: mil2mm(p.x),
          y: mil2mm(p.y),
          fontSize,
          strokeWidth,
          angle: Number(p.angle) || 0,
          box: geo,
        });
        break;
      }
      case RECORD_TYPES.BOARD: {
        // 板框图元：path 是「复杂多边形」= 单多边形的数组；第一个子路径为外轮廓
        const subPaths = Array.isArray(p.path) && Array.isArray(p.path[0]) ? p.path : [p.path];
        for (const sp of subPaths) {
          const geo = parsePolygon(sp);
          if (geo && geo.points.length >= 3) {
            outlinePaths.push(geo.points.map((pt) => ({ x: mil2mm(pt.x), y: mil2mm(pt.y) })));
          }
        }
        break;
      }
      case RECORD_TYPES.POLYLINE: {
        if (p.polyType === 'BOARD_OUTLINE' || p.layerId === LAYER.OUTLINE) {
          const geo = parsePolygon(p.path);
          if (geo && geo.points.length >= 3) {
            outlinePaths.push(geo.points.map((pt) => ({ x: mil2mm(pt.x), y: mil2mm(pt.y) })));
          } else {
            warnings.push('板框折线点集无法解析，已跳过');
          }
        }
        break;
      }
      case RECORD_TYPES.POUR: {
        pours.push({
          id: rec.id,
          net: p.netName || '',
          layerId: p.layerId,
          layer: layerName(p.layerId),
          keepIsland: p.keepIsland !== false,
          order: Number(p.order) || 0,
        });
        break;
      }
      default:
        break;
    }
  }

  // ---- 器件属性回填：位号来自挂在器件行 id 上的 ATTR ----
  if (componentAttrs.length) {
    const byId = new Map(components.map((c) => [c.id, c]));
    for (const a of componentAttrs) {
      const comp = byId.get(a.parentId);
      if (!comp) continue; // parentId 指向焊盘/封装内部图元，不是器件
      if (a.key === 'Designator' && a.value) comp.designator = String(a.value);
    }
  }

  // ---- 焊盘落位：把「器件局部坐标」搬到板坐标 ----
  // 真实 EDA 板里 PAD.centerX/centerY 相对器件原点，必须叠加 COMPONENT 的 (x,y,angle)；
  // PAD_NET 记录给出「焊盘 → 器件」归属，且与 PAD 记录同序（逐器件逐焊盘写入）。
  // 手写样本既无 COMPONENT 也无 PAD_NET，走原路径，坐标按绝对处理。
  const componentById = new Map(components.map((c) => [c.id, c]));
  const usedLinks = new Set();
  const pads = [];

  for (let i = 0; i < padDrafts.length; i += 1) {
    const { rec, p, geo } = padDrafts[i];
    const num = String(p.num ?? '');
    let link = null;

    if (padLinks[i] && padLinks[i].padId === rec.id && padLinks[i].padNumber === num) {
      link = padLinks[i];
      usedLinks.add(i);
    } else if (padLinks.length) {
      const alt = padLinks.findIndex(
        (l, k) => !usedLinks.has(k) && l.padId === rec.id && l.padNumber === num,
      );
      if (alt !== -1) {
        link = padLinks[alt];
        usedLinks.add(alt);
      } else {
        warnings.push(`焊盘 ${num} 找不到所属器件，按绝对坐标处理`);
      }
    }

    const comp = link ? componentById.get(link.componentId) : null;
    const localX = mil2mm(p.centerX);
    const localY = mil2mm(p.centerY);
    let x = localX;
    let y = localY;
    let box = geo.box;
    let approx = geo.approx;

    if (comp) {
      const [rx, ry] = rotatePoint(localX, localY, comp.angle);
      x = round(comp.x + rx, 6);
      y = round(comp.y + ry, 6);
      const rb = rotateBox(geo.box, comp.angle);
      box = { x: round(comp.x + rb.x, 6), y: round(comp.y + rb.y, 6), w: rb.w, h: rb.h };
      approx = geo.approx || rb.approx;
    }

    const pad = {
      id: rec.id,
      num,
      net: p.netName || '',
      layerId: p.layerId,
      layer: layerName(p.layerId),
      through: p.layerId === LAYER.MULTI,
      plated: p.plated !== false,
      x,
      y,
      box,
      shape: geo.shape,
      approx,
      hole: padHole(p),
      func: p.padType || 'NORMAL',
    };
    if (comp) {
      pad.componentId = comp.id;
      pad.componentIndex = comp.index;
    }
    pads.push(pad);
  }

  if (padLinks.length && padLinks.length !== padDrafts.length) {
    warnings.push(
      `PAD 与 PAD_NET 记录数不一致（${padDrafts.length} / ${padLinks.length}），已按最大重叠部分对位`,
    );
  }

  const outlineBox = outlinePaths.length ? boxOfPoints(outlinePaths[0]) : null;
  if (!outlineBox) warnings.push('未读到板框（BOARD 记录），板边相关规则将跳过');

  const model = {
    tracks,
    vias,
    pads,
    components,
    texts,
    pours,
    outline: { paths: outlinePaths, box: outlineBox },
    stats: {},
    warnings,
  };
  model.stats = buildStats(model);
  return model;
}

function buildStats({ tracks, vias, pads, components, texts, pours, outline }) {
  const minBy = (arr, key) => (arr.length ? round(arr.reduce((a, b) => (b[key] < a[key] ? b : a))[key], 4) : null);
  const xs = [];
  const ys = [];
  for (const t of tracks) xs.push(t.x1, t.x2), ys.push(t.y1, t.y2);
  for (const v of vias) xs.push(v.x), ys.push(v.y);
  for (const p of pads) xs.push(p.box.x, p.box.x + p.box.w), ys.push(p.box.y, p.box.y + p.box.h);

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
    componentCount: components.length,
    textCount: texts.length,
    pourCount: pours.length,
    boardSizeMm: outline.box ? { width: round(outline.box.w, 2), height: round(outline.box.h, 2) } : null,
    minTrackWidth: minBy(tracks.filter((t) => Number.isFinite(t.width)), 'width'),
    minViaAnnulus: minBy(vias.filter((v) => Number.isFinite(v.annulus)), 'annulus'),
    minViaHole: minBy(vias.filter((v) => Number.isFinite(v.hole)), 'hole'),
    minPadGap: null, // 由规则计算，见 rules/DFM-R01
    bbox,
    layers: [...new Set([...tracks.map((t) => t.layer), ...pads.map((p) => p.layer)])].sort(),
  };
}

/** 人类可读摘要，用于 `dfm-guard dump` */
export function summarize(model) {
  const s = model.stats;
  return {
    tracks: s.trackCount,
    vias: s.viaCount,
    pads: s.padCount,
    components: s.componentCount,
    texts: s.textCount,
    pours: model.pours.length,
    boardSizeMm: s.boardSizeMm,
    layers: s.layers,
    minTrackWidthMm: s.minTrackWidth,
    minViaAnnulusMm: s.minViaAnnulus,
    minViaHoleMm: s.minViaHole,
    bboxMm: s.bbox ? { width: round(s.bbox.width), height: round(s.bbox.height) } : null,
    warnings: model.warnings,
  };
}

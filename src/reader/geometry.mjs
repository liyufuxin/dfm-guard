/**
 * 几何工具：路径解析、外框计算、点/矩形距离。
 *
 * 单位约定：本模块内部**一律使用 mm**。
 * .epcb2 源文件的长度单位是 **mil**（格式文档 TPcbBase 明确：`"width":10` = 10 mil = 0.254mm），
 * 进入本模块前必须已经由 model.mjs 换算。
 */

export const MIL_TO_MM = 0.0254;
export const MM_TO_MIL = 1 / MIL_TO_MM;

/** mil -> mm，保留 4 位（0.1µm 精度），消除 mil 换算的浮点尾数 */
export function mil2mm(v) {
  const n = Number(v);
  return Number.isFinite(n) ? round(n * MIL_TO_MM, 4) : NaN;
}

export function round(n, digits = 3) {
  if (!Number.isFinite(n)) return n;
  const k = 10 ** digits;
  return Math.round(n * k) / k;
}

/**
 * 解析 TPcbSinglePolygon（单多边形）。
 * 线格式：`x0 y0 L x1 y1 ... ` 或 `x0 y0 ARC angle x y ...`，也支持整写形态
 * `["R", x, y, w, h, rot, radius]` 与 `["CIRCLE", cx, cy, r]`。
 * 返回 { points:[{x,y}], shape:'polygon'|'rect'|'circle', box }
 */
export function parsePolygon(raw) {
  if (!Array.isArray(raw) || raw.length < 2) return null;

  // 整写形态
  if (raw[0] === 'R' && raw.length >= 7) {
    const [, x, y, w, h, rot, r] = raw;
    return {
      shape: 'rect',
      rotationDeg: Number(rot) || 0,
      cornerRadius: Number(r) || 0,
      points: rectPoints(x, y, w, h),
      box: { x, y, w, h, cx: x + w / 2, cy: y + h / 2 },
    };
  }
  if (raw[0] === 'CIRCLE') {
    const [, cx, cy, r] = raw;
    return {
      shape: 'circle',
      radius: r,
      points: [],
      box: { x: cx - r, y: cy - r, w: 2 * r, h: 2 * r, cx, cy },
    };
  }
  if (typeof raw[0] !== 'number' || typeof raw[1] !== 'number') return null;

  const pts = [{ x: raw[0], y: raw[1] }];
  let i = 2;
  while (i < raw.length) {
    const token = raw[i];
    if (typeof token === 'string') {
      if (token === 'ARC' || token === 'CARC') {
        // 参数：angle endX endY
        const x = Number(raw[i + 2]);
        const y = Number(raw[i + 3]);
        if (Number.isFinite(x) && Number.isFinite(y)) pts.push({ x, y });
        i += 4;
      } else if (token === 'C') {
        // 三阶贝塞尔：四组控制点，末点为终点
        for (let k = 0; k < 4; k += 1) {
          const x = Number(raw[i + 2 + k * 2]);
          const y = Number(raw[i + 3 + k * 2]);
          if (!Number.isFinite(x)) break;
          if (k === 3) pts.push({ x, y });
        }
        i += 10;
      } else {
        i += 1; // 未知指令：跳过，不猜
      }
      continue;
    }
    const x = Number(raw[i]);
    const y = Number(raw[i + 1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) break;
    pts.push({ x, y });
    i += 2;
  }

  return { shape: 'polygon', points: pts, box: boxOfPoints(pts) };
}

function rectPoints(x, y, w, h) {
  return [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ];
}

export function boxOfPoints(points) {
  if (!points.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}

/** 矩形（左下角 + 宽高）转 box */
export function boxFromRect(x, y, w, h) {
  return { x, y, w, h, cx: x + w / 2, cy: y + h / 2 };
}

/** 两个轴对齐矩形之间的最小间隙（负数表示重叠深度） */
export function rectGap(a, b) {
  const dx = Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w));
  const dy = Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h));
  if (dx > 0 && dy > 0) return Math.hypot(dx, dy); // 对角分离：真实最近距离
  return Math.max(dx, dy);
}

/** 点到轴对齐矩形边的距离，矩形内部为负 */
export function pointToBoxDistance(p, box) {
  const dx = Math.max(box.x - p.x, 0, p.x - (box.x + box.w));
  const dy = Math.max(box.y - p.y, 0, p.y - (box.y + box.h));
  if (dx === 0 && dy === 0) {
    const inside = Math.min(p.x - box.x, box.x + box.w - p.x, p.y - box.y, box.y + box.h - p.y);
    return -inside;
  }
  return Math.hypot(dx, dy);
}

/** 线段到轴对齐矩形的最小距离（粗略：采样 + 端点），用于走线到板边 */
export function segmentToBoxDistance(a, b, box) {
  const n = 16;
  let best = Infinity;
  for (let i = 0; i <= n; i += 1) {
    const t = i / n;
    const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    const d = pointToBoxDistance(p, box);
    if (d < best) best = d;
  }
  return best;
}

/**
 * 文字外框（用于丝印压焊盘判断）。
 * 不解析字体轮廓：按「字号 = 字高」「字宽 ≈ 0.62 × 字号」估算，旋转只处理 0/90/180/270。
 * evidence 记为 heuristic —— 这是估算，不是官方规格。
 */
export function textBox({ x, y, text, fontSize, strokeWidth, angle = 0, origin = 'CENTER_MIDDLE' }) {
  const chars = [...String(text)];
  const w = chars.length * fontSize * 0.62 + strokeWidth;
  const h = fontSize + strokeWidth;
  const rotated = Math.abs(Math.round(angle / 90) % 2) === 1;
  const bw = rotated ? h : w;
  const bh = rotated ? w : h;
  // 锚点按对齐模式换算到左下角
  const [hAlign, vAlign] = origin.split('_');
  let ox = 0;
  if (hAlign === 'CENTER') ox = bw / 2;
  else if (hAlign === 'RIGHT') ox = bw;
  let oy = 0;
  if (vAlign === 'MIDDLE') oy = bh / 2;
  else if (vAlign === 'TOP') oy = bh;
  return boxFromRect(x - ox, y - oy, bw, bh);
}

/** 线段到线段的精确最小距离（含相交判定），用于同层铜的线距规则 */
export function segmentToSegmentDistance(a1, b1, a2, b2) {
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const d1 = cross(a2, b2, a1);
  const d2 = cross(a2, b2, b1);
  const d3 = cross(a1, b1, a2);
  const d4 = cross(a1, b1, b2);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  return Math.min(
    segmentToPointDistance(a1, b1, a2),
    segmentToPointDistance(a1, b1, b2),
    segmentToPointDistance(a2, b2, a1),
    segmentToPointDistance(a2, b2, b1)
  );
}

/** 线段到点的距离 */
export function segmentToPointDistance(a, b, p) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

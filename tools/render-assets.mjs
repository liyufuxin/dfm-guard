#!/usr/bin/env node
/**
 * 生成视频用素材（全部来自真实板几何，零编造、零 AI 生图）
 *
 * 素材池 = 5 块真板，来自两个真实工程：
 *   自家板   examples/real-555-{board,defects,fixed}  （三态闭环，已验过 PASS → FAIL → PASS）
 *   外部板   linxi27667/agent-eda-flow (MIT) 的 4 层 MCU / 4 层工业 IoT / 工业 IO
 *
 * 为什么不用 EDA 客户端里其它工程：
 *   雪花灯 / 六灯管3D 的 pcb 目录放的是 SYMBOL 符号库（docType=SYMBOL），不是 PCB；
 *   BG Primitive Probe 是 25mm 探测残片（0 焊盘）；各 *_backup/*.epro2 解出来只有 .epru 封装库。
 *   唯一格式完整、几何可信的是 555 板，所以外部板改从开源仓库取（MIT 许可）。
 *
 * 一个必须处理的格式坑：
 *   部分外部工程的 `outline.box.y` 被误写成板高（应为 0），而图元坐标是对的。
 *   直接按 outline 取视口，整块板会被画到画布外，只剩一块绿色方块。
 *   所以视口一律取「图元实际 bbox 外扩 1.2mm」，板框只在和图元重叠时才用原值。
 *
 * 用法：
 *   node tools/render-assets.mjs                  # 全部
 *   node tools/render-assets.mjs --only zoom      # 按名字过滤
 *   node tools/render-assets.mjs --list           # 只列会产出什么
 */
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadBoard } from '../src/reader/project.mjs';
import { runRules } from '../src/rules/index.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(HERE);
const OUT_DIR = join(ROOT, 'video-remotion', 'public', 'assets');

/* ------------------------------ 配色档 ------------------------------ */
const MASK_COLORS = {
  green: { mask: '#0E3B2A', maskEdge: '#1B5C42' },
  white: { mask: '#2A2A28', maskEdge: '#3D3D3A' },
  black: { mask: '#12100E', maskEdge: '#241F1B' },
  blue: { mask: '#10233D', maskEdge: '#1D3A5C' },
};
const INK = {
  cuTop: '#E2543A',
  cuBottom: '#7C8FA6',
  pad: '#D8C8A8',
  via: '#8FA396',
  silk: '#CFC6B6',
  silkDim: '#8A8073',
  P0: '#E2543A',
  P1: '#D9A03C',
  P2: '#6F8FA8',
};

/* ------------------------------ 几何 ------------------------------ */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** 图元实际范围（板框不可信时以它为准） */
function geometryBox(m) {
  const xs = [], ys = [];
  for (const t of m.tracks) { xs.push(t.x1, t.x2); ys.push(t.y1, t.y2); }
  for (const v of m.vias) { xs.push(v.x); ys.push(v.y); }
  for (const q of m.pads) { const b = q.box; xs.push(b.cx - b.w / 2, b.cx + b.w / 2); ys.push(b.cy - b.h / 2, b.cy + b.h / 2); }
  for (const t of m.texts) { xs.push(t.x); ys.push(t.y); }
  for (const q of m.pours) for (const p of (q.points || q.path || [])) { xs.push(p.x); ys.push(p.y); }
  if (!xs.length) return null;
  const x = Math.min(...xs), x2 = Math.max(...xs), y = Math.min(...ys), y2 = Math.max(...ys);
  return { x, y, w: x2 - x, h: y2 - y };
}

/** 求可信视口与板框：outline 基准错位时改用图元 bbox */
function viewOf(m, padMm = 1.2) {
  const g = geometryBox(m);
  const ob = m.outline?.box;
  let box;
  const outlineOk = ob && g && ob.w > 0 && Math.abs(ob.x - g.x) < ob.w && ob.y < g.y + g.h * 0.9;
  if (outlineOk) box = ob;
  else if (ob && ob.w > 0 && g) box = { x: g.x, y: g.y, w: ob.w, h: ob.h };
  else box = g || ob;
  const view = { x: box.x - padMm, y: box.y - padMm, w: box.w + padMm * 2, h: box.h + padMm * 2 };
  return { box, view, geometry: g };
}

function renderBoard({ model, layers = [1, 2, 3, 4], mask = 'green', zoom = null, marks = [], pad = 28, px = null, chrome = false }) {
  const { box, view: baseView } = viewOf(model);
  const view = zoom
    ? { x: zoom.cx - zoom.mm / 2, y: zoom.cy - (zoom.mm * 0.68) / 2, w: zoom.mm, h: zoom.mm * 0.68 }
    : baseView;

  const SCALE = px ? px / view.w : 26;
  const W = Math.round(view.w * SCALE + pad * 2);
  const H = Math.round(view.h * SCALE + pad * 2);
  const X = (x) => +(pad + (x - view.x) * SCALE).toFixed(2);
  const Y = (y) => +(pad + (view.y + view.h - y) * SCALE).toFixed(2);
  const S = (v) => +(v * SCALE).toFixed(3);

  const C = MASK_COLORS[mask] || MASK_COLORS.green;
  const el = [];
  el.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="'HarmonyOS Sans SC','Microsoft YaHei',ui-sans-serif,sans-serif">`);

  // 板体
  el.push(`<rect x="${X(box.x)}" y="${Y(box.y + box.h)}" width="${S(box.w)}" height="${S(box.h)}" fill="${C.mask}" stroke="${C.maskEdge}" stroke-width="1.2" opacity="0.94"/>`);

  // 铺铜：真实多边形，很淡
  for (const p of model.pours || []) {
    const lid = p.layerId === 1 ? 1 : 2;
    if (!layers.includes(lid)) continue;
    const pts = (p.points || p.path || []).map((q) => `${X(q.x)},${Y(q.y)}`).join(' ');
    if (pts) el.push(`<polygon points="${pts}" fill="${p.layerId === 1 ? INK.cuTop : INK.cuBottom}" opacity="0.10"/>`);
  }

  // 铜层走线（先底后顶）
  const cuLayers = [];
  if (layers.includes(2)) cuLayers.push([2, INK.cuBottom, 0.82]);
  if (layers.includes(1)) cuLayers.push([1, INK.cuTop, 0.92]);
  for (const [lid, color, op] of cuLayers) {
    for (const t of model.tracks.filter((x) => x.layerId === lid)) {
      el.push(`<line x1="${X(t.x1)}" y1="${Y(t.y1)}" x2="${X(t.x2)}" y2="${Y(t.y2)}" stroke="${color}" stroke-width="${Math.max(S(t.width), 0.7).toFixed(2)}" stroke-linecap="round" opacity="${op}"/>`);
    }
  }
  // 丝印线（丝印外框记在 track 里）
  for (const lid of [3, 4]) {
    if (!layers.includes(lid)) continue;
    for (const t of model.tracks.filter((x) => x.layerId === lid)) {
      el.push(`<line x1="${X(t.x1)}" y1="${Y(t.y1)}" x2="${X(t.x2)}" y2="${Y(t.y2)}" stroke="${INK.silk}" stroke-width="${Math.max(S(t.width), 0.7).toFixed(2)}" stroke-linecap="round" opacity="0.72"/>`);
    }
  }

  // 焊盘 / 过孔
  if (layers.includes(1) || layers.includes(2)) {
    for (const p of model.pads || []) {
      const b = p.box;
      const cx = X(b.cx), cy = Y(b.cy);
      const w = Math.max(S(b.w), 1), h = Math.max(S(b.h), 1);
      el.push(`<g transform="rotate(${-(p.rot || 0)} ${cx} ${cy})"><rect x="${(cx - w / 2).toFixed(2)}" y="${(cy - h / 2).toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="${INK.pad}" opacity="0.9" rx="${(Math.min(w, h) / 3).toFixed(2)}"/></g>`);
    }
    for (const v of model.vias || []) {
      el.push(`<circle cx="${X(v.x)}" cy="${Y(v.y)}" r="${Math.max(S(v.dia) / 2, 1.4).toFixed(2)}" fill="${INK.via}" opacity="0.95"/>`);
      el.push(`<circle cx="${X(v.x)}" cy="${Y(v.y)}" r="${Math.max(S(v.hole) / 2, 0.7).toFixed(2)}" fill="#0B0A09"/>`);
    }
  }

  // 丝印文字
  if (layers.includes(3) || layers.includes(4)) {
    for (const t of model.texts || []) {
      if (t.layerId !== 3 && t.layerId !== 4) continue;
      const fs = Math.max(S(t.fontSize), 5);
      const x = X(t.x), y = Y(t.y);
      el.push(`<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" fill="${INK.silk}" font-size="${fs.toFixed(2)}" opacity="0.86" transform="rotate(${-(t.angle || 0)} ${x.toFixed(2)} ${y.toFixed(2)})" dominant-baseline="middle">${esc(t.text)}</text>`);
    }
  }

  // 问题标记：双圈 + 十字。
  // 单圈在深绿板底上几乎看不见（视频里缩到 1000px 宽时半径只剩 9px），所以放大到 0.9mm 等效，
  // 外面再套一圈淡的，保证任何底色下都能一眼找到。
  for (const f of marks) {
    const x = X(f.x), y = Y(f.y);
    const c = INK[f.sev] || INK.P1;
    const r1 = Math.max(SCALE * 0.9, 14);
    const r2 = r1 * 1.75;
    el.push(`<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${r2.toFixed(1)}" fill="none" stroke="${c}" stroke-width="2.6" opacity="0.4"/>`);
    el.push(`<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${r1.toFixed(1)}" fill="none" stroke="${c}" stroke-width="6" opacity="0.98"/>`);
    el.push(`<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="4" fill="${c}"/>`);
    const arm = r1 * 1.28;
    el.push(`<line x1="${(x - arm).toFixed(2)}" y1="${y.toFixed(2)}" x2="${(x - r1 * 0.72).toFixed(2)}" y2="${y.toFixed(2)}" stroke="${c}" stroke-width="5" opacity="0.92"/>`);
    el.push(`<line x1="${(x + r1 * 0.72).toFixed(2)}" y1="${y.toFixed(2)}" x2="${(x + arm).toFixed(2)}" y2="${y.toFixed(2)}" stroke="${c}" stroke-width="5" opacity="0.92"/>`);
    el.push(`<line x1="${x.toFixed(2)}" y1="${(y - arm).toFixed(2)}" x2="${x.toFixed(2)}" y2="${(y - r1 * 0.72).toFixed(2)}" stroke="${c}" stroke-width="5" opacity="0.92"/>`);
    el.push(`<line x1="${x.toFixed(2)}" y1="${(y + r1 * 0.72).toFixed(2)}" x2="${x.toFixed(2)}" y2="${(y + arm).toFixed(2)}" stroke="${c}" stroke-width="5" opacity="0.92"/>`);
  }

  if (chrome) el.push(`<text x="${pad}" y="18" fill="${INK.silkDim}" font-size="13">${esc(model.project?.pcb || 'PCB')} · ${box.w}×${box.h}mm</text>`);
  el.push('</svg>');
  return { svg: el.join('\n'), W, H, SCALE, view, box };
}

/* ------------------------------ 素材表 ------------------------------ */
const args = process.argv.slice(2);
const ONLY = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
const LIST = args.includes('--list');

const proj555 = join(ROOT, 'examples', 'real-555-board');
const projDefects = join(ROOT, 'examples', 'real-555-defects');

const cleanModel = (() => { const b = loadBoard(proj555); return b.model || b; })();
const defectsModel = loadBoard(projDefects).model;
const { findings } = runRules(defectsModel);

const jobs = [];
const add = (name, cfg, note) => jobs.push({ name, cfg, note });

add('board-full', { model: cleanModel, mask: 'green', px: 1400 }, '555 板 · 通过态');
add('board-defects', { model: defectsModel, mask: 'green', px: 1400, marks: findings.map((f) => ({ x: f.location.x, y: f.location.y, sev: f.severity })) }, '555 板 · 缺陷态');
add('board-cu-top', { model: cleanModel, mask: 'green', layers: [1], px: 1400 }, '只顶层铜');
add('board-cu-bottom', { model: cleanModel, mask: 'green', layers: [2], px: 1400 }, '只底层铜');
add('board-silk', { model: cleanModel, mask: 'green', layers: [3, 4], px: 1400 }, '只丝印');
add('board-golden', { model: cleanModel, mask: 'white', px: 1400 }, '白色阻焊');
add('board-blue', { model: cleanModel, mask: 'blue', px: 1400 }, '蓝色阻焊');

// 局部特写：以缺陷为中心、视野 7mm
for (const [name, rule] of [['zoom-silk', 'DFM-S01'], ['zoom-via', 'DFM-V02'], ['zoom-width', 'DFM-W01'], ['zoom-heat', 'DFM-C01']]) {
  const f = findings.find((x) => x.ruleId === rule);
  if (!f) continue;
  add(name, {
    model: defectsModel, mask: 'green', px: 900,
    marks: [{ x: f.location.x, y: f.location.y, sev: f.severity }],
    zoom: { cx: f.location.x, cy: f.location.y, mm: 7 },
  }, `特写 · ${rule}`);
}

// 别人的板（MIT · linxi27667/agent-eda-flow）+ 我们植入的 2 处缺陷 + 修复版
// 这是「同一套检查换一块板也一样能定位」的视觉证据，素材必须来自三个真实版本，不能画。
const EXT_STATES = [
  ['ext-iot', 'ext-4layer-iot', '4 层工业 IoT · 原作者版本'],
  ['ext-iot-defects', 'ext-4layer-defects', '4 层工业 IoT · 植入 2 处'],
  ['ext-iot-fixed', 'ext-4layer-fixed', '4 层工业 IoT · 按报告修完'],
];
for (const [name, dir, note] of EXT_STATES) {
  const p = join(ROOT, 'examples', dir);
  if (!existsSync(p)) { console.warn(`  跳过 ${name}：${p} 不存在`); continue; }
  try {
    const m = loadBoard(p).model;
    const r = runRules(m);
    add(name, {
      model: m, mask: 'green', px: 1400,
      // 只在植入版/修复版上打标记，原版的 11 条遗留问题不标，免得画面全是圈
      marks: name === 'ext-iot' ? [] : r.findings.filter((f) => f.ruleId === 'DFM-W01' || f.ruleId === 'DFM-V02').map((f) => ({ x: f.location.x, y: f.location.y, sev: f.severity })),
    }, note);
  } catch (e) {
    console.warn(`  跳过 ${name}：${e.message}`);
  }
}

// 两处植入缺陷的 7mm 特写 —— 用来证明「圈出来的位置就是改过的那一行」
const EXT_ZOOMS = [
  ['ext-zoom-w01', 'ext-4layer-defects', 'DFM-W01'],
  ['ext-zoom-v02', 'ext-4layer-defects', 'DFM-V02'],
];
for (const [name, dir, rule] of EXT_ZOOMS) {
  const p = join(ROOT, 'examples', dir);
  if (!existsSync(p)) continue;
  const m = loadBoard(p).model;
  const f = runRules(m).findings.find((x) => x.ruleId === rule);
  if (!f) continue;
  add(name, {
    model: m, mask: 'green', px: 900,
    marks: [{ x: f.location.x, y: f.location.y, sev: f.severity }],
    // 16mm 而非 7mm：这块板走线稀疏，7mm 视野里只剩两根孤线，看不出「在板上」
    zoom: { cx: f.location.x, cy: f.location.y, mm: 16 },
  }, `特写 · 别人板上的 ${rule}`);
}

if (LIST) {
  for (const j of jobs) console.log(`  ${j.name.padEnd(18)} ${j.note}`);
  process.exit(0);
}

mkdirSync(OUT_DIR, { recursive: true });
const written = [];
for (const { name, cfg, note } of jobs) {
  if (ONLY && !name.includes(ONLY)) continue;
  const { svg, W, H, box } = renderBoard(cfg);
  writeFileSync(join(OUT_DIR, name + '.svg'), svg);
  written.push({ name, W, H, kb: Math.round(svg.length / 1024), note, boardMm: { w: +box.w.toFixed(2), h: +box.h.toFixed(2) } });
}

const manifest = {
  generatedAt: new Date().toISOString(),
  sources: [
    { id: 'real-555', project: cleanModel.project?.name, pcb: cleanModel.project?.pcb, license: '本项目', boardMm: '40×25', tracks: cleanModel.tracks.length, pads: cleanModel.pads.length },
    { id: 'ext-eda-flow', project: 'linxi27667/agent-eda-flow', license: 'MIT', note: '4 层板，取自开源仓库' },
  ],
  assets: written,
};
writeFileSync(join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));

console.log(`已写出 ${written.length} 个素材 → ${OUT_DIR}`);
for (const w of written) console.log(`  ${w.name.padEnd(18)} ${String(w.W).padStart(5)}×${String(w.H).padEnd(5)} ${String(w.kb).padStart(4)}KB  ${w.boardMm.w}×${w.boardMm.h}mm  ${w.note}`);

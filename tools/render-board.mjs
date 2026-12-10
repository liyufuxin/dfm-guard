#!/usr/bin/env node
/**
 * 把工程渲染成 SVG（零依赖），并在图上标出 dfm-guard 报出的问题位置。
 *
 * 用途：让评审「看见」工具说的那一处 —— 报告里写 "丝印压住焊盘 2 @ (28.70, 5.99)",
 * 图上就有个红圈在同一个地方。这是文字报告做不到的部分。
 *
 * 用法：
 *   node tools/render-board.mjs examples/real-555-defects --out reports/img/real-555-defects.svg
 *   node tools/render-board.mjs examples/real-555-board  --out reports/img/real-555-board.svg
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { loadBoard } from '../src/reader/project.mjs';
import { runRules } from '../src/rules/index.mjs';

const args = process.argv.slice(2);
const project = args.find((a) => !a.startsWith('--'));
const outFlag = args.indexOf('--out');
const out = outFlag >= 0 ? args[outFlag + 1] : null;
const title = args.indexOf('--title') >= 0 ? args[args.indexOf('--title') + 1] : null;

if (!project) {
  console.error('用法：node tools/render-board.mjs <工程> [--out x.svg] [--title "标题"]');
  process.exit(2);
}

const board = loadBoard(project);
const model = board.model || board;
const { findings } = runRules(model);

const PAD = 34;
const SCALE = 26;
const box = model.outline.box;
const W = Math.round(box.w * SCALE + PAD * 2);
const H = Math.round(box.h * SCALE + PAD * 2 + 46);
const X = (x) => +(PAD + (x - box.x) * SCALE).toFixed(2);
const Y = (y) => +(46 + PAD + (box.h - (y - box.y)) * SCALE).toFixed(2);
const S = (v) => +(v * SCALE).toFixed(2);

const COL = {
  bg: '#0f172a',
  board: '#14532d',
  copperTop: '#f87171',
  copperBottom: '#60a5fa',
  pad: '#fbbf24',
  via: '#c084fc',
  silk: '#e2e8f0',
  outline: '#94a3b8',
  P0: '#ef4444',
  P1: '#f59e0b',
  P2: '#38bdf8',
};

const el = [];
el.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="ui-sans-serif, system-ui, 'Microsoft YaHei', sans-serif">`);
el.push(`<rect width="${W}" height="${H}" fill="${COL.bg}"/>`);
el.push(`<text x="${PAD}" y="30" fill="#f1f5f9" font-size="19" font-weight="600">${escapeHtml(title || `${model.project?.name || ''} / ${model.project?.pcb || 'PCB'}`)}</text>`);
const counts = findings.reduce((a, f) => (a[f.severity] = (a[f.severity] || 0) + 1, a), {});
const verdict = findings.length ? `FAIL · P0=${counts.P0 || 0} P1=${counts.P1 || 0} P2=${counts.P2 || 0}` : 'PASS · 无风险';
el.push(`<text x="${W - PAD}" y="30" text-anchor="end" fill="${findings.length ? COL.P0 : '#4ade80'}" font-size="16" font-weight="600">${verdict}</text>`);

// 板框
el.push(`<rect x="${X(box.x)}" y="${Y(box.y + box.h)}" width="${S(box.w)}" height="${S(box.h)}" fill="${COL.board}" stroke="${COL.outline}" stroke-width="1.5" rx="3"/>`);

// 覆铜（简化成半透明多边形）
for (const p of model.pours || []) {
  const pts = (p.points || p.path || []).map((q) => `${X(q.x)},${Y(q.y)}`).join(' ');
  if (pts) el.push(`<polygon points="${pts}" fill="${p.layerId === 1 ? COL.copperTop : COL.copperBottom}" opacity="0.12"/>`);
}

// 走线：先底层后顶层
const byLayer = (id) => model.tracks.filter((t) => t.layerId === id);
for (const [layerId, color] of [[2, COL.copperBottom], [1, COL.copperTop]]) {
  for (const t of byLayer(layerId)) {
    el.push(`<line x1="${X(t.x1)}" y1="${Y(t.y1)}" x2="${X(t.x2)}" y2="${Y(t.y2)}" stroke="${color}" stroke-width="${Math.max(S(t.width), 0.8)}" stroke-linecap="round" opacity="0.85"/>`);
  }
}

// 焊盘
for (const p of model.pads || []) {
  const b = p.box;
  const cx = X(b.cx); const cy = Y(b.cy);
  const w = S(b.w); const h = S(b.h);
  const rot = -(p.rot || 0);
  el.push(`<g transform="rotate(${rot} ${cx} ${cy})"><rect x="${(cx - w / 2).toFixed(2)}" y="${(cy - h / 2).toFixed(2)}" width="${w}" height="${h}" fill="${COL.pad}" opacity="0.92" rx="${Math.min(w, h) / 3}"/></g>`);
}

// 过孔
for (const v of model.vias || []) {
  el.push(`<circle cx="${X(v.x)}" cy="${Y(v.y)}" r="${Math.max(S(v.dia) / 2, 1.6)}" fill="${COL.via}" opacity="0.95"/>`);
  el.push(`<circle cx="${X(v.x)}" cy="${Y(v.y)}" r="${Math.max(S(v.hole) / 2, 0.8)}" fill="${COL.bg}"/>`);
}

// 丝印
for (const t of model.texts || []) {
  if (t.layerId !== 3 && t.layerId !== 4) continue;
  const fs = Math.max(S(t.fontSize), 6);
  const x = X(t.x); const y = Y(t.y);
  el.push(`<text x="${x}" y="${y}" fill="${COL.silk}" font-size="${fs.toFixed(1)}" opacity="0.9" transform="rotate(${-(t.angle || 0)} ${x} ${y})" dominant-baseline="middle">${escapeHtml(t.text)}</text>`);
}

// 问题标记
findings.forEach((f, i) => {
  const x = X(f.location.x); const y = Y(f.location.y);
  const c = COL[f.severity] || COL.P1;
  el.push(`<circle cx="${x}" cy="${y}" r="15" fill="none" stroke="${c}" stroke-width="2.2" opacity="0.95"/>`);
  el.push(`<circle cx="${x}" cy="${y}" r="2.4" fill="${c}"/>`);
  const anchor = x > W - 150 ? 'end' : 'start';
  const lx = anchor === 'end' ? x - 20 : x + 20;
  el.push(`<rect x="${anchor === 'end' ? lx - 96 : lx - 4}" y="${y - 11}" width="100" height="21" rx="4" fill="${COL.bg}" opacity="0.82"/>`);
  el.push(`<text x="${lx}" y="${y + 4}" text-anchor="${anchor}" fill="${c}" font-size="12.5" font-weight="600">${f.ruleId} ${f.severity}</text>`);
});

// 图例
const ly = H - 14;
el.push(`<text x="${PAD}" y="${ly}" fill="#94a3b8" font-size="12">顶层铜</text><line x1="${PAD + 56}" y1="${ly - 4}" x2="${PAD + 96}" y2="${ly - 4}" stroke="${COL.copperTop}" stroke-width="3"/>`);
el.push(`<text x="${PAD + 110}" y="${ly}" fill="#94a3b8" font-size="12">底层铜</text><line x1="${PAD + 166}" y1="${ly - 4}" x2="${PAD + 206}" y2="${ly - 4}" stroke="${COL.copperBottom}" stroke-width="3"/>`);
el.push(`<text x="${PAD + 220}" y="${ly}" fill="#94a3b8" font-size="12">焊盘</text><rect x="${PAD + 262}" y="${ly - 9}" width="14" height="10" fill="${COL.pad}" rx="2"/>`);
el.push(`<text x="${PAD + 286}" y="${ly}" fill="#94a3b8" font-size="12">过孔</text><circle cx="${PAD + 330}" cy="${ly - 4}" r="6" fill="${COL.via}"/>`);
el.push(`<text x="${PAD + 348}" y="${ly}" fill="#94a3b8" font-size="12">${model.stats?.trackCount ?? model.tracks.length} 段走线 · ${model.vias.length} 过孔 · ${model.pads.length} 焊盘 · 板框 ${box.w}×${box.h}mm</text>`);
el.push('</svg>');

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const svg = el.join('\n');
if (out) {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, svg);
  console.log(`已写出 ${out}（${findings.length} 处标记，P0=${counts.P0 || 0} P1=${counts.P1 || 0} P2=${counts.P2 || 0}）`);
} else {
  process.stdout.write(svg);
}

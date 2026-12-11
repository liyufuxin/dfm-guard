// 快速把任意工程渲染成 SVG，只为评估视觉质量
import { writeFileSync } from 'node:fs';
import { loadBoard } from '../src/reader/project.mjs';
const [proj, out, px='1200'] = process.argv.slice(2);
const b = loadBoard(proj); const m = b.model || b;
const box = m.outline.box;
const S = +px / box.w, PAD = 24;
const W = Math.round(box.w*S+PAD*2), H = Math.round(box.h*S+PAD*2);
const X = x => +(PAD + (x-box.x)*S).toFixed(2);
const Y = y => +(PAD + (box.y+box.h-y)*S).toFixed(2);
const SW = v => +(v*S).toFixed(2);
const e=[];
e.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="'Microsoft YaHei',sans-serif">`);
e.push(`<rect width="${W}" height="${H}" fill="#0B0A09"/>`);
e.push(`<rect x="${X(box.x)}" y="${Y(box.y+box.h)}" width="${SW(box.w)}" height="${SW(box.h)}" fill="#0E3B2A" stroke="#1B5C42"/>`);
for (const p of m.pours||[]) { const pts=(p.points||p.path||[]).map(q=>`${X(q.x)},${Y(q.y)}`).join(' '); if(pts) e.push(`<polygon points="${pts}" fill="#E2543A" opacity="0.12"/>`); }
for (const lid of [2,1]) for (const t of m.tracks.filter(x=>x.layerId===lid)) e.push(`<line x1="${X(t.x1)}" y1="${Y(t.y1)}" x2="${X(t.x2)}" y2="${Y(t.y2)}" stroke="${lid===1?'#E2543A':'#7C8FA6'}" stroke-width="${Math.max(SW(t.width),0.7)}" stroke-linecap="round" opacity="0.9"/>`);
for (const lid of [3,4]) for (const t of m.tracks.filter(x=>x.layerId===lid)) e.push(`<line x1="${X(t.x1)}" y1="${Y(t.y1)}" x2="${X(t.x2)}" y2="${Y(t.y2)}" stroke="#CFC6B6" stroke-width="${Math.max(SW(t.width),0.7)}" opacity="0.6"/>`);
for (const p of m.pads||[]) { const bb=p.box, cx=X(bb.cx), cy=Y(bb.cy), w=Math.max(SW(bb.w),1), h=Math.max(SW(bb.h),1); e.push(`<g transform="rotate(${-(p.rot||0)} ${cx} ${cy})"><rect x="${(cx-w/2).toFixed(2)}" y="${(cy-h/2).toFixed(2)}" width="${w}" height="${h}" fill="#D8C8A8" opacity="0.88" rx="${(Math.min(w,h)/3).toFixed(2)}"/></g>`); }
for (const v of m.vias||[]) { e.push(`<circle cx="${X(v.x)}" cy="${Y(v.y)}" r="${Math.max(SW(v.dia)/2,1.4)}" fill="#8FA396"/><circle cx="${X(v.x)}" cy="${Y(v.y)}" r="${Math.max(SW(v.hole)/2,0.7)}" fill="#0B0A09"/>`); }
for (const t of m.texts||[]) { if(t.layerId!==3&&t.layerId!==4) continue; e.push(`<text x="${X(t.x)}" y="${Y(t.y)}" fill="#CFC6B6" font-size="${Math.max(SW(t.fontSize),5).toFixed(1)}" opacity="0.85" dominant-baseline="middle">${String(t.text).replace(/[<&]/g,'')}</text>`); }
e.push('</svg>');
writeFileSync(out, e.join('\n'));
console.log(out, W+'x'+H);

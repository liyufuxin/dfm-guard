#!/usr/bin/env node
/**
 * 从真实工程派生「AI 首版布线」缺陷样本。
 *
 * 输入：examples/real-555-board（嘉立创 EDA 4.1.126 客户端写出的真实工程）
 * 输出：
 *   examples/real-555-defects   —— 同一块板，5 处按真实失误复刻的改动
 *   examples/real-555-fixed     —— 按 dfm-guard 报告的建议改完的版本
 *
 * 为什么这么做（而不是在 EDA 里手拖）：
 *   1. 每一处改动都在下面的 EDITS 表里，评审可以逐条对照，不存在"藏在 9359 行里的暗改"；
 *   2. 生成物与原工程逐字节 diff，只有这 5 处不同（`git diff --no-index` 可核）；
 *   3. 可进 CI：改坏了立刻红。
 *
 * 用法：node tools/gen-real-defects.mjs [--dry]
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const SRC = 'examples/real-555-board';
const PCB_REL = 'pcb/PCB1.epcb2';

/**
 * 每一条都写明：规则 / 目标图元 / 改什么 / 为什么真实设计会这样 / 在嘉立创的后果。
 * 改法用「源文件字段」表达（单位 mil，与 .epcb2 一致），便于核对。
 */
const EDITS = [
  {
    rule: 'DFM-W01',
    kind: 'LINE',
    id: '2fd34894001b70c0',
    at: '(11.17, 13.70)mm · USB-C CC1 扇出',
    patch: { width: 3 },
    restore: { width: 8 },
    fix: { width: 6 },
    title: 'USB-C 扇出把线压到 3mil',
    why: 'USB-C 焊盘 0.5mm 间距，相邻两脚之间只有 0.2mm 净空。8mil 线从中间挤过去会碰到焊盘，于是退到 3mil——这是画 0.5mm pitch 接口时最常见的妥协。',
    cost: '3mil = 0.076mm，低于嘉立创单双面板常规下限 0.09mm（3.5mil）。下单会被判"线宽超工艺能力"，或被要求改文件重下。',
    fixNote: '按报告建议加到 6mil（0.152mm）：扇出段挪到焊盘外侧再拐，不在缝里穿。',
  },
  {
    rule: 'DFM-V02',
    kind: 'VIA',
    id: 'd90c323eb948b326',
    at: '(24.19, 8.83)mm · VCC 换层过孔',
    patch: { viaDiameter: 13.4 },
    restore: { viaDiameter: 24 },
    fix: { viaDiameter: 18 },
    title: '过孔只放大孔径、没放大盘',
    why: '嘉立创能力页写"最小孔径 0.3mm"，照着填了 0.3mm 孔，盘仍是模板里的 0.34mm。很多人以为孔达标就行，没算环宽。',
    cost: '环宽只剩 0.0178mm。钻孔对位偏差常态 ±0.05mm，一偏就破环，孔铜与走线断开——这是"能过 DRC、做出来却断线"的典型。',
    fixNote: '外径放大到 18mil（0.457mm），环宽回到 0.076mm，远超 0.05mm 下限。',
  },
  {
    rule: 'DFM-C01',
    kind: 'LINE',
    id: 'dd5ca0fd33936f86',
    at: '(36.26, 22.29)→(36.26, 12.13)mm · VCC 干线 10.2mm',
    patch: { width: 8 },
    restore: { width: 16 },
    fix: { width: 12 },
    title: '全板统一 8mil，没按电流分档',
    why: '信号线一律 8mil 是最省心的做法，AI 尤其爱这么干——它没有"这条线过多少电流"的概念。这条是 VCC 干线，带整板负载。',
    cost: '1oz 铜、1A、允许温升 10℃ 时，按 IPC-2221 需要 0.286mm；8mil 只有 0.203mm，温升会超。板子做得出来，但会热。',
    fixNote: '干线加到 12mil（0.305mm），满足 1A / 10℃ 余量。',
  },
  {
    rule: 'DFM-S01',
    kind: 'ATTR',
    id: '9bd74f9b486ede2fe20',
    at: '(28.05, 5.72)mm · 位号 C2',
    patch: { y: 205 },
    restore: { y: 225 },
    fix: { y: 225 },
    title: '位号压在焊盘开窗上',
    why: '器件放下后位号是自动摆的，摆完没人逐个挪。0805 电容旁边空间只有 0.2mm，位号一挪就贴上去。',
    cost: '丝印印在露铜开窗上会被擦掉或残留成白斑，既看不清位号，也让焊盘上多一层油墨——影响焊接。',
    fixNote: '位号移回器件外侧，丝印到焊盘留 0.2mm。',
  },
  {
    rule: 'DFM-S02',
    kind: 'ATTR',
    id: 'fe1dc7d0d41c4fcee16',
    at: '(23.98, 1.88)mm · 位号 R6',
    patch: { fontSize: 30, strokeWidth: 5 },
    restore: { fontSize: 45, strokeWidth: 6 },
    fix: { fontSize: 45, strokeWidth: 6 },
    title: '把丝印字缩到 0.76mm 想腾空间',
    why: '板子挤的时候，第一反应是把字缩小。缩到 30mil 看起来还"能看"，实际印出来是糊的。',
    cost: '字高 0.76mm、线宽 0.127mm，均低于丝印可辨识下限（1.0 / 0.15mm）。厂家能印，但成品上认不出，返修时找不到位号。',
    fixNote: '字高回到 45mil（1.143mm）、线宽 6mil（0.152mm），改为挪位置腾空间而不是缩字。',
  },
];

const dry = process.argv.includes('--dry');

/** 把一行 "header||payload|" 拆开 */
function splitRecord(line) {
  const i = line.indexOf('||');
  if (i < 0) return null;
  const header = line.slice(0, i);
  let rest = line.slice(i + 2);
  const j = rest.lastIndexOf('|');
  if (j < 0) return null;
  return { header, payload: rest.slice(0, j), tail: rest.slice(j) };
}

function applyEdits(text, edits, field) {
  const lines = text.split('\n');
  const done = [];
  for (const e of edits) {
    const target = `"id":"${e.id}"`;
    let hit = -1;
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].includes(target)) continue;
      if (!lines[i].startsWith(`{"type":"${e.kind}"`)) continue;
      hit = i; break;
    }
    if (hit < 0) throw new Error(`找不到图元 ${e.kind} / ${e.id}（${e.rule}）`);
    const parts = splitRecord(lines[hit]);
    if (!parts) throw new Error(`记录格式异常：${e.id}`);
    const obj = JSON.parse(parts.payload);
    const want = e[field];
    const before = {};
    for (const [k, v] of Object.entries(want)) { before[k] = obj[k]; obj[k] = v; }
    lines[hit] = parts.header + '||' + JSON.stringify(obj) + parts.tail;
    done.push({ rule: e.rule, kind: e.kind, id: e.id, changed: before, to: want });
  }
  return { text: lines.join('\n'), done };
}

/** 逐文件复制（不依赖目录级拷贝，避免 Windows 上目录句柄导致的 EIO） */
function copyTree(srcDir, dstDir) {
  mkdirSync(dstDir, { recursive: true });
  for (const ent of readdirSync(srcDir, { withFileTypes: true })) {
    const s = join(srcDir, ent.name);
    const d = join(dstDir, ent.name);
    if (ent.isDirectory()) copyTree(s, d);
    else writeFileSync(d, readFileSync(s));
  }
}

function build(outDir, field) {
  copyTree(SRC, outDir);

  const pcbPath = join(outDir, PCB_REL);
  const src = readFileSync(join(SRC, PCB_REL), 'utf8');
  const { text, done } = applyEdits(src, EDITS, field);
  writeFileSync(pcbPath, text);
  return done;
}

if (dry) {
  for (const e of EDITS) {
    console.log(`${e.rule}  ${e.kind} ${e.id}  ${JSON.stringify(e.restore)} → ${JSON.stringify(e.patch)}  (${e.at})`);
  }
  process.exit(0);
}

const defects = build('examples/real-555-defects', 'patch');
const fixed = build('examples/real-555-fixed', 'fix');

const mm = (mil) => +(mil * 0.0254).toFixed(4);
const lines = [];
lines.push('# 真实板缺陷样本 · 改动清单');
lines.push('');
lines.push('> 本文件与工程由 `node tools/gen-real-defects.mjs` 生成，不要手改。');
lines.push('> 母本：`examples/real-555-board`（嘉立创 EDA 专业版 4.1.126 客户端写出，非手写文本）。');
lines.push('');
lines.push('## 除下面 5 处，其余图元与原工程逐字节一致');
lines.push('');
lines.push('| # | 规则 | 位置 | 改了什么（mil → mil） | 真实成因 | 在嘉立创的后果 |');
lines.push('|---|---|---|---|---|---|');
EDITS.forEach((e, i) => {
  const from = Object.entries(e.restore).map(([k, v]) => `${k} ${v}`).join(' / ');
  const to = Object.entries(e.patch).map(([k, v]) => `${k} ${v}`).join(' / ');
  const mmNote = Object.entries(e.patch).map(([k, v]) => (k === 'width' || k === 'viaDiameter' || k === 'fontSize' || k === 'strokeWidth') ? `（${mm(v)}mm）` : '').join('');
  lines.push(`| ${i + 1} | \`${e.rule}\` | ${e.at} | ${from} → ${to}${mmNote} | ${e.why} | ${e.cost} |`);
});
lines.push('');
lines.push('## 修复版怎么改的');
lines.push('');
lines.push('| # | 规则 | 修复动作 | 依据 |');
lines.push('|---|---|---|---|');
EDITS.forEach((e, i) => {
  lines.push(`| ${i + 1} | \`${e.rule}\` | ${e.fixNote} | 报告里的整改建议（与 \`dfm-guard check\` 输出同款） |`);
});
lines.push('');
lines.push('## 核对');
lines.push('');
lines.push('```bash');
lines.push('# 缺陷版：应 FAIL，5 条 P0');
lines.push('node src/cli/index.mjs check examples/real-555-defects');
lines.push('');
lines.push('# 修复版：应 PASS');
lines.push('node src/cli/index.mjs check examples/real-555-fixed');
lines.push('');
lines.push('# 只有这 5 处不同（逐行 diff）');
lines.push('git diff --no-index --stat examples/real-555-board/pcb/PCB1.epcb2 examples/real-555-defects/pcb/PCB1.epcb2');
lines.push('```');
lines.push('');

writeFileSync('examples/real-555-defects/DEFECTS.md', lines.join('\n'));

console.log(`缺陷版：5 处改动已写入 examples/real-555-defects（${defects.length} 条）`);
console.log(`修复版：按建议改完 -> examples/real-555-fixed（${fixed.length} 条）`);
for (const d of fmt(defects)) console.log(`  ${d}`);
function fmt(list) {
  return list.map((d) => `${d.rule.padEnd(8)} ${d.kind.padEnd(5)} ${Object.entries(d.changed).map(([k, v]) => `${k} ${v}→${d.to[k]}`).join(', ')}`);
}

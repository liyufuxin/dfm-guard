#!/usr/bin/env node
/**
 * 在**别人的板**上植入缺陷，再按报告改回来 —— 证明这套检查不只会认自己造的靶子。
 *
 * 输入：examples/ext-4layer-iot（4 层工业 IoT 板，61×38mm，MIT 许可，来自 linxi27667/agent-eda-flow）
 * 输出：
 *   examples/ext-4layer-defects  —— 2 处植入（线宽、过孔环）
 *   examples/ext-4layer-fixed    —— 按报告建议改完
 *
 * 为什么选这块板：
 *   它是这批外部板里最干净的（基线 11 条，且不含 E01/A02 那类板框越界），
 *   植入的两处都不碰丝印，所以「新增 / 消失」的告警能一一对上，不会被原有告警淹没。
 *
 * 为什么不选另外三块：
 *   c1/c2/c3 基线就带 9–11 条「丝印压焊盘」——那是生成器把位号放在器件中心留下的真问题，
 *   植入的 2 条会被埋在里面，看不出改动效果。
 *
 * 用法：node tools/gen-ext-defects.mjs [--dry]
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const SRC = 'examples/ext-4layer-iot';
const PCB_REL = 'pcb/PCB1.epcb2';

/**
 * 单位与 .epcb2 一致：mil。
 * 每条都写明：规则 / 目标图元 / 改什么 / 真实设计里为什么会这样犯 / 在嘉立创的后果 / 怎么改回来。
 */
const EDITS = [
  {
    rule: 'DFM-W01',
    kind: 'LINE',
    id: 'ec7226e01698e456',
    at: '(24.384, 14.224)→(36.068, 14.224)mm · 并行三线的第一根',
    patch: { width: 3 },
    restore: { width: 8 },
    fix: { width: 6 },
    title: '并行走线挤不下，第一根退到 3mil',
    why:
      '这里三根线平行间距只有 0.4mm。中间那根要留出两侧间距，最容易的做法就是把线宽一压再压——压到 3mil 时"看起来"就整齐了。这是并行总线扇出时最常见的妥协。',
    cost:
      '3mil = 0.076mm，低于 standard 档下限 0.09mm（3.5mil）。嘉立创下单会被判「线宽超工艺能力」，要求改文件重下；勉强做出来也会有断线风险。',
    fixNote: '按报告加到 6mil（0.152mm）：把三根线整体往外挪一档，不在原地硬压。',
  },
  {
    rule: 'DFM-V02',
    kind: 'VIA',
    id: 'ec37fecdc963648f',
    at: '(32.004, 18.288)mm · MCU_ETH_CLK 换层孔',
    patch: { holeDiameter: 14 },
    restore: { holeDiameter: 8 },
    fix: { viaDiameter: 18 },
    title: '换了大钻头，忘了放大焊盘',
    why:
      '这根是时钟线换层孔，原本 8mil 钻孔。后来为了降低阻抗把孔改成 14mil，但外径还是 16mil —— 改钻孔时只动了 holeDiameter 一个字段，忘了 viaDiameter 要跟着加。',
    cost:
      '环宽只剩 (16−14)/2 = 1mil = 0.025mm，低于 0.05mm 下限。钻孔对位偏 1mil 就破环，轻则换层开路，重则内层短路。',
    fixNote: '按报告把外径放大到 18mil（= 孔 14 + 两侧各 2mil 环），环宽回到 0.051mm。',
  },
];

function splitRecord(line) {
  const i = line.indexOf('||');
  if (i < 0) return null;
  const header = line.slice(0, i);
  const rest = line.slice(i + 2);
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
      hit = i;
      break;
    }
    if (hit < 0) throw new Error(`找不到图元 ${e.kind} / ${e.id}（${e.rule}）`);
    const parts = splitRecord(lines[hit]);
    if (!parts) throw new Error(`记录格式异常：${e.id}`);
    const obj = JSON.parse(parts.payload);
    const want = e[field];
    const before = {};
    for (const [k, v] of Object.entries(want)) {
      if (!(k in obj)) throw new Error(`字段 ${k} 不在 ${e.id} 的记录里`);
      before[k] = obj[k];
      obj[k] = v;
    }
    lines[hit] = parts.header + '||' + JSON.stringify(obj) + parts.tail;
    done.push({ rule: e.rule, kind: e.kind, id: e.id, changed: before, to: want });
  }
  return { text: lines.join('\n'), done };
}

function writeVariant(name, field) {
  const src = readFileSync(join(SRC, PCB_REL), 'utf8');
  const { text, done } = applyEdits(src, EDITS, field);
  const dir = `examples/${name}`;
  mkdirSync(join(dir, 'pcb'), { recursive: true });
  // 工程索引照抄，只改 name，避免报告标题写成别人的工程名
  const idx = readFileSync(join(SRC, 'open_4layer_iot.eprj3'), 'utf8');
  writeFileSync(join(dir, `${name}.eprj3`), idx.replace(/"name":\s*"[^"]*"/, `"name": "${name}"`));
  writeFileSync(join(dir, PCB_REL), text);
  return done;
}

const dry = process.argv.includes('--dry');
if (dry) {
  for (const e of EDITS) console.log(`  ${e.rule}  ${e.kind}/${e.id}  ${JSON.stringify(e.restore)} → ${JSON.stringify(e.patch)}  （${e.title}）`);
  process.exit(0);
}

if (!existsSync(join(SRC, PCB_REL))) {
  console.error(`缺少源工程：${join(SRC, PCB_REL)}`);
  process.exit(2);
}

const d1 = writeVariant('ext-4layer-defects', 'patch');
const d2 = writeVariant('ext-4layer-fixed', 'fix');

console.log(`已写出 examples/ext-4layer-defects（植入 ${d1.length} 处）`);
for (const d of d1) console.log(`  ${d.rule}  ${d.id}  ${JSON.stringify(d.changed)} → ${JSON.stringify(d.to)}`);
console.log(`已写出 examples/ext-4layer-fixed（修复 ${d2.length} 处）`);
for (const d of d2) console.log(`  ${d.rule}  ${d.id}  ${JSON.stringify(d.changed)} → ${JSON.stringify(d.to)}`);

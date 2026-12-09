/**
 * 外部验证钩子测试：外部信号、四种决策、锁定项、不可核实。
 * 断言重点不是"能跑"，而是"该拒绝时一定拒绝"。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

import { loadBoard } from '../src/reader/project.mjs';
import { externalFacts, tempRiseC } from '../src/verify/facts.mjs';
import { verify, buildBaseline } from '../src/verify/gate.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const case2 = join(ROOT, 'cases', 'case2-violations');
const case1 = join(ROOT, 'cases', 'case1-clean');
const claim = (n) => join(ROOT, 'cases', 'claims', n);

const factsOf = (p) => externalFacts(loadBoard(p).model, { copperOz: 1 });

test('外部信号：数值取自源文件，且与规则引擎无共享代码路径', () => {
  const f = factsOf(case2);
  assert.equal(f.min_track_width.value, 0.076);
  assert.equal(f.min_via_annulus.value, 0.02);
  assert.equal(f.min_via_hole.value, 0.3);
  assert.ok(f.min_pad_gap.value < 0.2);
  assert.ok(f.min_silk_to_pad.value < 0, '丝印应判定为压住焊盘（负值）');
  assert.match(f.min_track_width.source, /epcb2/);
});

test('过度声明 → REFUSED，逐条给出偏差与依据', () => {
  const r = verify({ project: case2, claimsFile: claim('ai-overclaim.json') });
  assert.equal(r.decision, 'REFUSED');
  assert.equal(r.stats.mismatched, 5);
  assert.equal(r.stats.unverifiable, 1);
  const c1 = r.claims.find((c) => c.id === 'C1');
  assert.equal(c1.status, 'MISMATCH');
  assert.ok(Math.abs(c1.delta - (0.076 - 0.15)) < 1e-6);
  assert.match(c1.source, /LINE\.width/);
  assert.ok(c1.suggestion.length > 0, '不一致必须给可操作建议');
});

test('不可外部化的声明永远不签字（drc_pass）', () => {
  const r = verify({ project: case2, claimsFile: claim('ai-honest.json') });
  const c5 = r.claims.find((c) => c.id === 'C5');
  assert.equal(c5.status, 'UNVERIFIABLE');
  assert.equal(r.decision, 'NOT_SIGNED', '有不可核实项时默认不签字');
});

test('显式接受缺口 → SIGNED_WITH_GAPS，且缺口在报告里可见', () => {
  const r = verify({ project: case2, claimsFile: claim('ai-honest.json'), allowUnverified: true });
  assert.equal(r.decision, 'SIGNED_WITH_GAPS');
  assert.equal(r.claims.filter((c) => c.status === 'UNVERIFIABLE').length, 1);
  assert.match(r.nextAction, /不得对外声称已验证/);
});

test('据实声明 → SIGNED，但 DFM 结论仍可为 FAIL（签字≠可制造）', () => {
  const r = verify({ project: case2, claimsFile: claim('ai-honest.json'), allowUnverified: true, withDfm: true });
  assert.equal(r.decision, 'SIGNED_WITH_GAPS');
  assert.equal(r.dfm.verdict, 'FAIL');
  assert.equal(r.dfm.P0, 3);
  assert.match(r.note, /不代表板子本身可制造/);
});

test('载流估算：IPC-2221 公式量级正确，细线必超标', () => {
  const dt1 = tempRiseC({ currentA: 1, widthMm: 1, copperOz: 1 });
  assert.ok(dt1 > 0.5 && dt1 < 5, `1A/1mm 温升应在个位数℃，实际 ${dt1}`);
  const dt2 = tempRiseC({ currentA: 1.5, widthMm: 0.25, copperOz: 1 });
  assert.ok(dt2 > 20, `1.5A/0.25mm 应超过 20℃，实际 ${dt2}`);
});

test('未知声明类型 → UNVERIFIABLE，不猜不放过', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'dfm-claim-'));
  const f = join(tmp, 'c.json');
  writeFileSync(f, JSON.stringify({ claims: [{ id: 'X', kind: 'thermal_simulation_ok', value: true }] }));
  const r = verify({ project: case2, claimsFile: f });
  assert.equal(r.claims[0].status, 'UNVERIFIABLE');
  assert.equal(r.decision, 'NOT_SIGNED');
  rmSync(tmp, { recursive: true, force: true });
});

test('锁定项比对：数值被悄悄改动 → REFUSED，并列出前后值', () => {
  // 复制目录在系统临时目录下会被 Windows 拒权，放到仓库内的 work/（已 gitignore）
  const workRoot = join(ROOT, 'work');
  mkdirSync(workRoot, { recursive: true });
  const tmp = mkdtempSync(join(workRoot, 'lock-'));
  const proj = join(tmp, 'c1');
  // 不用 cpSync：Windows 上对目录复制偶发 EIO 拒权，逐文件复制更稳
  mkdirSync(join(proj, 'pcb'), { recursive: true });
  for (const f of readdirSync(case1)) {
    if (f.endsWith('.eprj3')) copyFileSync(join(case1, f), join(proj, f));
  }
  copyFileSync(join(case1, 'pcb', 'PCB1.epcb2'), join(proj, 'pcb', 'PCB1.epcb2'));

  const baselineFile = join(tmp, 'base.json');
  writeFileSync(baselineFile, JSON.stringify(buildBaseline(proj)));

  // 直接把最细那条走线改细（模拟"声明没变、工程悄悄改了"）
  const pcbFile = join(proj, 'pcb', 'PCB1.epcb2');
  const text = readFileSync(pcbFile, 'utf8')
    .split(/\r?\n/)
    .map((line) => {
      const i = line.indexOf('||');
      if (i < 0) return line;
      try {
        const head = JSON.parse(line.slice(0, i));
        if (head.type !== 'LINE') return line;
        const body = JSON.parse(line.slice(i + 2).replace(/\|+$/, ''));
        if (body.width !== 5.9055) return line; // 0.15mm
        body.width = 2.0; // 0.0508mm
        return `${JSON.stringify(head)}||${JSON.stringify(body)}|`;
      } catch {
        return line;
      }
    })
    .join('\n');
  writeFileSync(pcbFile, text);

  const claimsFile = join(tmp, 'claims.json');
  writeFileSync(claimsFile, JSON.stringify({ claims: [{ id: 'C1', kind: 'min_track_width', value: 0.15 }] }));

  const r = verify({ project: proj, claimsFile, baseline: baselineFile });
  assert.equal(r.decision, 'REFUSED');
  const lock = r.lockChecks.find((l) => l.key === 'min_track_width');
  assert.equal(lock.status, 'MISMATCH');
  assert.ok(Math.abs(lock.before - 0.15) < 1e-6, `before=${lock.before}`);
  assert.ok(lock.after < 0.06, `after=${lock.after}`);
  rmSync(tmp, { recursive: true, force: true });
});

test('带解释复验：解释不改变签字结论，只改变下一步指引', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'dfm-expl-'));
  const expl = join(tmp, 'e.md');
  writeFileSync(expl, '原因：为了绕开焊盘缩了线宽。已改回 0.15mm。');
  const r = verify({ project: case2, claimsFile: claim('ai-overclaim.json'), explain: expl });
  assert.equal(r.decision, 'REFUSED', '给了解释也不能自动通过');
  assert.equal(r.stage, 'recheck');
  assert.match(r.explanation, /绕开焊盘/);
  assert.match(r.nextAction, /复验|重新验证/);
  rmSync(tmp, { recursive: true, force: true });
});

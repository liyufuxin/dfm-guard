/**
 * 横评表的防伪测试。
 *
 * docs/15_模型横评.md 是生成物，但生成物也可能被人手改（把「未实测」改成「通过」）。
 * 这组测试把表里的每一行拉回原始日志核对：标了 ✅ 的必须有 3 次满分记录，
 * 标了 ⬜ 的必须确实没有可用记录。
 *
 * 换句话说：**表可以少说，不许多说。**
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const mdPath = join(root, 'docs', '15_模型横评.md');
const compatDir = join(root, 'reports', 'compat');

/** 解析结果表：固定 9 列，跳过表头、分隔行、基线行 */
function parseRows() {
  const rows = [];
  for (const line of readFileSync(mdPath, 'utf8').split(/\r?\n/)) {
    if (!line.startsWith('|')) continue;
    const cols = line.split('|').slice(1, -1).map((s) => s.trim());
    if (cols.length !== 9) continue;
    if (cols[0].includes('被测对象') || cols[0].includes('规则引擎') || /^-+$/.test(cols[0])) continue;
    rows.push({
      label: cols[0],
      model: cols[2].replace(/`/g, ''),
      cover: cols[3],
      halluc: cols[4],
      tokens: cols[5],
      duration: cols[6],
      status: cols[7],
      detail: cols[8],
    });
  }
  return rows;
}

/** 按 model 名在所有 jsonl 里找该厂商的记录（model 是唯一的，不依赖文件名约定） */
function recordsFor(model) {
  if (!existsSync(compatDir)) return null;
  let best = null;
  for (const f of readdirSync(compatDir).filter((x) => x.endsWith('.jsonl'))) {
    const recs = readFileSync(join(compatDir, f), 'utf8')
      .split(/\r?\n/)
      .filter(Boolean)
      .map((l) => JSON.parse(l))
      .filter((r) => r.model === model);
    if (recs.length && (!best || recs.length > best.length)) best = recs;
  }
  return best;
}

test('横评表存在且能解析出全部厂商行', () => {
  assert.ok(existsSync(mdPath), 'docs/15 未生成，先跑 npm run matrix');
  const rows = parseRows();
  assert.ok(rows.length >= 8, `只解析到 ${rows.length} 行，表格结构可能被改坏`);
  const names = rows.map((r) => r.model);
  assert.equal(new Set(names).size, names.length, '存在重复的模型行');
});

test('标了 ✅ 的行必须有 3 次满分记录，且 0 虚构', () => {
  const passed = parseRows().filter((r) => r.status.includes('✅'));
  assert.ok(passed.length > 0, '一行通过都没有，先跑 npm run compat');
  for (const r of passed) {
    const recs = recordsFor(r.model);
    assert.ok(recs, `${r.label} 标了通过，但找不到任何调用记录`);
    const ok = recs.filter((x) => !x.error);
    assert.equal(ok.length, 3, `${r.label} 只有 ${ok.length} 次成功调用，判定要求连续 3 次`);
    const worst = Math.min(...ok.map((x) => x.p0Covered.length));
    assert.equal(worst, ok[0].p0Total, `${r.label} 最差一次只覆盖 ${worst}/${ok[0].p0Total}`);
    const halluc = ok.filter((x) => (x.hallucinated || []).length > 0);
    assert.equal(halluc.length, 0, `${r.label} 有 ${halluc.length} 次虚构，不该判通过`);
  }
});

test('标了 ⬜ 的行不能有可用的成功记录', () => {
  for (const r of parseRows().filter((x) => x.status.includes('⬜'))) {
    const recs = recordsFor(r.model);
    const ok = recs ? recs.filter((x) => !x.error) : [];
    assert.equal(ok.length, 0, `${r.label} 标了未实测，但日志里有 ${ok.length} 次成功调用 —— 表比证据悲观，需重跑 npm run matrix`);
  }
});

test('基线行的耗时与 P0 数自洽', () => {
  const text = readFileSync(mdPath, 'utf8');
  const line = text.split(/\r?\n/).find((l) => l.includes('规则引擎（基线）'));
  assert.ok(line, '缺少基线行');
  const cols = line.split('|').slice(1, -1).map((s) => s.trim());
  const p0 = cols[3].replace(/\*/g, '');
  const [covered, total] = p0.split('/').map(Number);
  assert.equal(covered, total, `基线覆盖率不是满的：${p0}`);
  assert.equal(cols[4].replace(/\*/g, ''), '0', '基线不该有虚构');
  assert.match(cols[6], /ms|s$/, '基线耗时应带单位');
});

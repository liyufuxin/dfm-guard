/**
 * 规则溯源的守门测试。
 *
 * 这一组的意义：把"每条阈值都有出处"从一句口号变成 CI 会红的事实。
 * 任何人加一条规则却忘了登记出处，或者把置信度写成模糊词，测试都会挂。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { rules, makeProfile } from '../src/rules/index.mjs';
import { RULE_DOCS, DOC_IDS } from '../src/rules/catalog.mjs';
import { queryRules, describeRule } from '../src/rules/query.mjs';

const CONFIDENCE = new Set(['doc', 'industry', 'assumption']);

test('catalog：每条规则都有溯源条目，且没有孤儿条目', () => {
  const codeIds = rules.map((r) => r.id).sort();
  const docIds = DOC_IDS.slice().sort();
  const missing = codeIds.filter((id) => !docIds.includes(id));
  const orphan = docIds.filter((id) => !codeIds.includes(id));
  assert.deepEqual(missing, [], `这些规则没有登记出处：${missing.join(', ')}`);
  assert.deepEqual(orphan, [], `这些出处对应的规则已不存在：${orphan.join(', ')}`);
});

test('catalog：每条都有依据、出处链接与置信度', () => {
  for (const rule of rules) {
    const e = RULE_DOCS[rule.id];
    assert.ok(e, `${rule.id} 缺条目`);
    assert.ok(e.basis && e.basis.length > 8, `${rule.id} 依据太短或为空`);
    assert.ok(CONFIDENCE.has(e.confidence), `${rule.id} 置信度非法：${e.confidence}`);
    assert.ok(e.doc && e.doc.title, `${rule.id} 缺出处标题`);
    assert.match(e.doc.url, /^https?:\/\//, `${rule.id} 出处链接不合法`);
  }
});

test('catalog：抓取日期要么是真实日期，要么明说未抓原文', () => {
  for (const rule of rules) {
    const d = RULE_DOCS[rule.id].doc;
    if (d.fetched === null) {
      assert.ok(d.note, `${rule.id} 未抓原文时必须写明原因`);
    } else {
      assert.match(d.fetched, /^\d{4}-\d{2}-\d{2}$/, `${rule.id} 抓取日期格式不对`);
    }
  }
});

test('catalog：假设值必须自报家门（assumption 不能伪装成 doc）', () => {
  const c = RULE_DOCS['DFM-C01'];
  assert.equal(c.confidence, 'assumption', 'C01 用假设电流/温升，不能标成 doc');
  assert.match(c.basis, /假设/);
});

test('query：按 id 精确命中，未知 id 如实说没有', () => {
  const p = makeProfile({});
  const ok = queryRules({ ruleId: 'dfm-w01', profile: p });
  assert.equal(ok.matched, 1);
  assert.equal(ok.rules[0].id, 'DFM-W01');

  const miss = queryRules({ ruleId: 'DFM-Z99', profile: p });
  assert.equal(miss.matched, 0);
  assert.ok(miss.missing[0].includes('DFM-Z99'));
});

test('query：阈值随工艺档联动（1oz 绿油 0.1 → 2oz 白油 0.2）', () => {
  const g = queryRules({ ruleId: 'DFM-R01', profile: makeProfile({ copperOz: 1, solderMask: 'green' }) });
  const w = queryRules({ ruleId: 'DFM-R01', profile: makeProfile({ copperOz: 2, solderMask: 'white' }) });
  const val = (r) => r.rules[0].thresholds.find((t) => t.key === 'maskBridgeMin').value;
  assert.equal(val(g), 0.1);
  assert.equal(val(w), 0.2);
});

test('query：关键词是 AND，不是一个字命中一大片', () => {
  const p = makeProfile({});
  const one = queryRules({ q: '阻焊桥', profile: p });
  assert.ok(one.matched >= 1);
  assert.ok(one.rules.some((r) => r.id === 'DFM-R01'));

  const none = queryRules({ q: '量子退火', profile: p });
  assert.equal(none.matched, 0);
  assert.equal(none.missing.length, 1);
});

test('query：输出里不许出现 undefined（曾经真的出现过）', () => {
  const p = makeProfile({});
  for (const rule of rules) {
    const d = describeRule(rule, p);
    assert.equal(d.profile, p.name);
    const text = JSON.stringify(d);
    assert.ok(!text.includes('undefined'), `${rule.id} 输出含 undefined`);
    for (const t of d.thresholds) {
      assert.ok(t.value !== undefined && t.value !== null, `${rule.id}.${t.key} 没有值`);
    }
  }
});

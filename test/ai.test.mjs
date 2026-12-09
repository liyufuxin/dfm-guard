import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRequestBody, providerInfo, interpret, SYSTEM_PROMPT, PROVIDERS } from '../src/ai/interpret.mjs';
import { buildReport } from '../src/core/report.mjs';

const report = buildReport({ project: 'cases/case2-violations' });

test('请求体只包含报告里已有的事实，且带 system 约束', () => {
  const body = buildRequestBody(report, { model: 'deepseek-chat' });
  assert.equal(body.model, 'deepseek-chat');
  assert.equal(body.messages.length, 2);
  assert.equal(body.messages[0].content, SYSTEM_PROMPT);
  const user = body.messages[1].content;
  for (const f of report.findings) assert.ok(user.includes(f.ruleId), `缺少 ${f.ruleId}`);
  // 不允许把模型未见的阈值塞进去
  assert.ok(!user.includes('DFM-C01'), '不应出现未实现的规则');
});

test('system prompt 明确禁止编造违规与空话', () => {
  assert.match(SYSTEM_PROMPT, /禁止新增/);
  assert.match(SYSTEM_PROMPT, /报告中未提供/);
  assert.match(SYSTEM_PROMPT, /P0 → P1 → P2/);
});

test('厂商注册表覆盖 6 家，且都给出 env 名', () => {
  assert.ok(Object.keys(PROVIDERS).length >= 6);
  for (const [name, p] of Object.entries(PROVIDERS)) {
    assert.ok(p.baseUrl.startsWith('http'), name);
    assert.ok(p.env.endsWith('_API_KEY'), name);
  }
  assert.throws(() => providerInfo('unknown-provider'), /未知厂商/);
});

test('无 key 时抛出可操作错误，不静默降级', async () => {
  const saved = process.env.DEEPSEEK_API_KEY;
  delete process.env.DEEPSEEK_API_KEY;
  await assert.rejects(
    () => interpret(report, { provider: 'deepseek' }),
    (e) => /DEEPSEEK_API_KEY/.test(e.message) && /不会伪造/.test(e.message)
  );
  if (saved !== undefined) process.env.DEEPSEEK_API_KEY = saved;
});

test('接口返回非 2xx 时报出厂商与状态码', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response('{"error":"bad key"}', { status: 401 });
  try {
    await assert.rejects(
      () => interpret(report, { provider: 'deepseek', apiKey: 'test' }),
      (e) => /deepseek/.test(e.message) && /401/.test(e.message)
    );
  } finally {
    globalThis.fetch = original;
  }
});

test('正常返回时取 choices[0].message.content', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ choices: [{ message: { content: '  整改清单  ' } }], usage: { total_tokens: 1 } }), {
      status: 200,
    });
  try {
    const out = await interpret(report, { provider: 'deepseek', apiKey: 'test' });
    assert.equal(out.text, '整改清单');
    assert.equal(out.provider, 'deepseek');
  } finally {
    globalThis.fetch = original;
  }
});

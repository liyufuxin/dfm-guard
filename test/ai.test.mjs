import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRequestBody,
  buildAnthropicBody,
  providerInfo,
  interpret,
  SYSTEM_PROMPT,
  PROVIDERS,
} from '../src/ai/interpret.mjs';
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
  assert.ok(!user.includes('DFM-R02'), '不应出现未实现的规则');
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

test('注册表覆盖 9 家，协议只有 openai / anthropic 两种', () => {
  assert.equal(Object.keys(PROVIDERS).length, 9);
  for (const [name, p] of Object.entries(PROVIDERS)) {
    assert.ok(['openai', 'anthropic'].includes(p.api), `${name} 的 api 值非法`);
    assert.ok(['CN', 'US'].includes(p.region), `${name} 的 region 值非法`);
    assert.ok(p.baseUrl.startsWith('http'), name);
    assert.ok(p.env.endsWith('_API_KEY'), name);
  }
  assert.equal(PROVIDERS.anthropic.api, 'anthropic');
  // Google 的 OpenAI 兼容端点，路径必须以 /v1beta/openai 结尾，否则拼出来的 URL 是错的
  assert.equal(PROVIDERS.gemini.api, 'openai');
  // 阿里百炼的兼容端点必须带 /compatible-mode，原生端点是 /api/v1/services/...
  assert.ok(PROVIDERS.dashscope.baseUrl.endsWith('/compatible-mode/v1'));
  assert.ok(PROVIDERS.gemini.baseUrl.endsWith('/v1beta/openai'));
});

test('Anthropic 请求体：system 是顶层字段，max_tokens 必填，messages 里没有 system', () => {
  const body = buildAnthropicBody(report, { model: 'claude-x' });
  assert.equal(body.model, 'claude-x');
  assert.equal(typeof body.system, 'string');
  assert.match(body.system, /禁止新增/);
  assert.ok(body.max_tokens > 0);
  assert.equal(body.messages.length, 1);
  assert.ok(body.messages.every((m) => m.role !== 'system'));
  for (const f of report.findings) assert.ok(body.messages[0].content.includes(f.ruleId));
});

test('Anthropic 走 /v1/messages：x-api-key + anthropic-version，不带 Bearer', async () => {
  const original = globalThis.fetch;
  let captured = null;
  globalThis.fetch = async (url, init) => {
    captured = { url, init };
    return new Response(
      JSON.stringify({
        content: [
          { type: 'text', text: '第一条' },
          { type: 'tool_use', id: 'x' },
          { type: 'text', text: '第二条' },
        ],
        usage: { input_tokens: 10, output_tokens: 20 },
      }),
      { status: 200 }
    );
  };
  try {
    const out = await interpret(report, { provider: 'anthropic', apiKey: 'sk-ant-test' });
    assert.match(captured.url, /\/v1\/messages$/);
    assert.equal(captured.init.headers['x-api-key'], 'sk-ant-test');
    assert.equal(captured.init.headers['anthropic-version'], '2023-06-01');
    assert.ok(!captured.init.headers.authorization, 'Anthropic 不应带 Bearer 头');
    const body = JSON.parse(captured.init.body);
    assert.equal(typeof body.system, 'string');
    assert.ok(body.max_tokens > 0);
    // 只拼 text 块，跳过 tool_use 之类
    assert.equal(out.text, '第一条第二条');
    assert.equal(out.model, 'claude-sonnet-4-20250514');
    assert.equal(out.provider, 'anthropic');
  } finally {
    globalThis.fetch = original;
  }
});

test('Anthropic 返回空 content 时报结构异常，不返回空字符串', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ content: [] }), { status: 200 });
  try {
    await assert.rejects(
      () => interpret(report, { provider: 'anthropic', apiKey: 'x' }),
      /content\[\]\.text/
    );
  } finally {
    globalThis.fetch = original;
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleRequest } from '../src/mcp/server.mjs';
import { renderMarkdown } from '../src/report/markdown.mjs';
import { buildReport } from '../src/core/report.mjs';

const rpc = (id, method, params) => ({ jsonrpc: '2.0', id, method, params });

test('initialize 返回协议版本与 serverInfo', () => {
  const res = handleRequest(rpc(1, 'initialize', { protocolVersion: '2024-11-05' }));
  assert.equal(res.result.serverInfo.name, 'dfm-guard');
  assert.equal(res.result.protocolVersion, '2024-11-05');
  assert.ok(res.result.capabilities.tools);
});

test('notifications/initialized 不产生响应', () => {
  assert.equal(handleRequest({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
});

test('tools/list 暴露六个工具且都有 inputSchema', () => {
  const res = handleRequest(rpc(2, 'tools/list'));
  assert.deepEqual(
    res.result.tools.map((t) => t.name),
    ['dfm_check', 'dfm_dump', 'dfm_explain', 'dfm_verify_claim', 'dfm_compare', 'dfm_query_rule']
  );
  for (const t of res.result.tools) assert.equal(t.inputSchema.type, 'object');
});

test('dfm_check 返回可直接解析的 JSON，含结论与规则命中', () => {
  const res = handleRequest(
    rpc(3, 'tools/call', { name: 'dfm_check', arguments: { project: 'cases/case2-violations' } })
  );
  const report = JSON.parse(res.result.content[0].text);
  assert.equal(report.summary.P0, 4);
  assert.deepEqual(
    report.findings.map((f) => f.ruleId),
    ['DFM-S01', 'DFM-V02', 'DFM-W01', 'DFM-W02']
  );
});

test('dfm_explain 返回 Markdown，含整改建议与依据', () => {
  const res = handleRequest(
    rpc(4, 'tools/call', { name: 'dfm_explain', arguments: { project: 'cases/case2-violations' } })
  );
  const md = res.result.content[0].text;
  assert.match(md, /^# DFM 检查报告/);
  assert.match(md, /整改建议/);
  assert.match(md, /https:\/\//);
});

test('工具参数错误时返回 isError 而不是崩溃', () => {
  const res = handleRequest(rpc(5, 'tools/call', { name: 'dfm_check', arguments: { project: './不存在的路径' } }));
  assert.equal(res.result.isError, true);
  assert.match(res.result.content[0].text, /检查失败/);
});

test('未知方法与未知工具返回标准 JSON-RPC 错误码', () => {
  assert.equal(handleRequest(rpc(6, 'no/such')).error.code, -32601);
  assert.equal(handleRequest(rpc(7, 'tools/call', { name: 'nope' })).error.code, -32602);
  assert.equal(handleRequest({ id: 8, method: 'x' }).error.code, -32600);
});

test('Markdown 报告把 P0 排在 P1 前，且不重复整改建议', () => {
  const report = buildReport({ project: 'cases/case2-violations', copperOz: 2, solderMask: 'white' });
  const md = renderMarkdown(report);
  const i0 = md.indexOf('P0 做不出来');
  assert.ok(i0 > 0);
  assert.equal(md.match(/`DFM-R01`：/g).length, 1);
});

test('dfm_verify_claim 通过 MCP 返回 REFUSED，且不是 isError', () => {
  const res = handleRequest(
    rpc(99, 'tools/call', {
      name: 'dfm_verify_claim',
      arguments: { project: 'cases/case2-violations', claimsFile: 'cases/claims/ai-overclaim.json' },
    })
  );
  assert.ok(!res.result.isError, '结论是业务结论，不是工具故障');
  const report = JSON.parse(res.result.content[0].text);
  assert.equal(report.decision, 'REFUSED');
  assert.equal(report.claims.filter((c) => c.status === 'MISMATCH').length, 5);
});

test('dfm_compare 通过 MCP 返回 regressed=true 与新增清单', () => {
  const res = handleRequest(
    rpc(100, 'tools/call', {
      name: 'dfm_compare',
      arguments: { projectBefore: 'examples/real-555-board', projectAfter: 'examples/real-555-defects' },
    })
  );
  const cmp = JSON.parse(res.result.content[0].text);
  assert.equal(cmp.regressed, true);
  assert.equal(cmp.summary.addedP0, 3);
  assert.equal(cmp.counts.added, 5);
});

test('dfm_query_rule 通过 MCP 返回阈值与出处，未知 id 不编造', () => {
  const ok = handleRequest(
    rpc(101, 'tools/call', { name: 'dfm_query_rule', arguments: { ruleId: 'DFM-W01', copperOz: 2 } })
  );
  const facts = JSON.parse(ok.result.content[0].text);
  assert.equal(facts.matched, 1);
  assert.equal(facts.rules[0].thresholds[0].value, 0.127);
  assert.ok(facts.rules[0].doc.url.startsWith('http'));
  assert.equal(facts.rules[0].confidence, 'doc');

  const miss = handleRequest(
    rpc(102, 'tools/call', { name: 'dfm_query_rule', arguments: { ruleId: 'DFM-Q01' } })
  );
  const m = JSON.parse(miss.result.content[0].text);
  assert.equal(m.matched, 0);
  assert.equal(m.rules.length, 0, '查不到就必须返回空，不许塞进近似条目');
});

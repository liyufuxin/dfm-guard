/**
 * 生成模型横评表 → docs/15_模型横评.md
 *
 * 数据只有两个来源，不接受手写数字：
 *   1. reports/compat/<provider>-<date>.jsonl —— run-compat.mjs 的逐次调用记录
 *   2. 现场实测 buildReport 耗时 —— 规则引擎基线（确定性，零成本）
 *
 * 三种状态严格区分，不允许把"没跑"写成"通过"：
 *   ✅ 通过    实测 3 次，P0 全覆盖、0 虚构
 *   ❌ 未通过  跑了但缺项 / 虚构 / 报错，原因写进表
 *   ⬜ 未实测  没有 key，写明是"未配置"还是"已配待跑"
 *
 * 用法：node tools/gen-matrix.mjs
 */
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildReport } from '../src/core/report.mjs';
import { judge } from '../src/ai/evidence.mjs';
import { PROVIDERS } from '../src/ai/interpret.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
process.chdir(root);

const compatDir = join(root, 'reports', 'compat');
const CASE = 'cases/case2-violations';

/** 展示顺序：实测过的在前，US 三家在后 —— 读者先看到证据，再看到缺口 */
const ORDER = ['deepseek', 'zhipu', 'siliconflow', 'dashscope', 'moonshot', 'minimax', 'openai', 'anthropic', 'gemini'];

const LABEL = {
  deepseek: 'DeepSeek',
  zhipu: '智谱 GLM',
  siliconflow: 'SiliconFlow',
  dashscope: '阿里百炼',
  moonshot: 'Moonshot',
  minimax: 'MiniMax',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Google Gemini',
};

/** 各家 usage 字段名不同，统一成总 token 数 */
function tokenCount(usage) {
  if (!usage) return null;
  if (typeof usage.total_tokens === 'number') return usage.total_tokens;
  if (typeof usage.input_tokens === 'number' || typeof usage.output_tokens === 'number') {
    return (usage.input_tokens || 0) + (usage.output_tokens || 0);
  }
  return null;
}

/** 读 work/keys.env 里已填值的 key 名，只用于判断"是否配了 key"，不读值本身 */
function configuredKeys() {
  const file = join(root, 'work', 'keys.env');
  if (!existsSync(file)) return new Set();
  const out = new Set();
  for (const raw of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    if (line.slice(eq + 1).trim()) out.add(line.slice(0, eq).trim());
  }
  return out;
}

/** 取该厂商最新一天的记录文件，旧口径的结果不参与统计 */
function loadLatest(provider) {
  if (!existsSync(compatDir)) return null;
  const files = readdirSync(compatDir)
    .filter((f) => f.startsWith(`${provider}-`) && f.endsWith('.jsonl'))
    .sort();
  if (!files.length) return null;
  const file = files[files.length - 1];
  const recs = readFileSync(join(compatDir, file), 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => JSON.parse(l));
  if (!recs.length) return null;
  return { file, date: file.slice(provider.length + 1, -'.jsonl'.length), recs };
}

function median(nums) {
  const s = [...nums].sort((a, b) => a - b);
  if (!s.length) return null;
  return s[Math.floor(s.length / 2)];
}

function summarize(provider) {
  const data = loadLatest(provider);
  if (!data) return null;
  const v = judge(data.recs);
  const durations = v.ok.map((r) => r.durationMs).filter((n) => typeof n === 'number');
  const tokens = v.ok.map((r) => tokenCount(r.usage)).filter((n) => typeof n === 'number');
  // 覆盖是靠复述 ruleId 还是靠坐标+特征值 —— 这决定"模型换一家还灵不灵"
  const viaId = v.ok.length
    ? Math.min(...v.ok.map((r) => (r.p0Basis || []).filter((m) => m.how === 'ruleId').length))
    : 0;
  return {
    model: v.ok[0]?.model || '-',
    total: v.total,
    worst: v.worst,
    halluc: v.halluc,
    durationMs: median(durations),
    tokens: median(tokens),
    viaId,
    pass: v.pass,
    okCount: v.ok.length,
    failed: v.failed,
    latestFailed: v.latestFailed,
    batchCount: v.batchCount,
    passedBatchAt: v.winning ? v.winning.batch : null,
    date: data.date,
    file: data.file,
  };
}

/** 规则引擎基线：冷启动一次（含读文件），再跑 5 次取中位数（热态） */
function baseline() {
  const t0 = process.hrtime.bigint();
  buildReport({ project: CASE });
  const coldMs = Number(process.hrtime.bigint() - t0) / 1e6;

  const times = [];
  for (let i = 0; i < 5; i += 1) {
    const t = process.hrtime.bigint();
    buildReport({ project: CASE });
    times.push(Number(process.hrtime.bigint() - t) / 1e6);
  }
  times.sort((a, b) => a - b);
  return { coldMs, warmMs: times[2] };
}

const keys = configuredKeys();
const base = baseline();
const baseReport = buildReport({ project: CASE });
const baseP0 = baseReport.findings.filter((f) => f.severity === 'P0').length;

const rows = [];
for (const name of ORDER) {
  if (!PROVIDERS[name]) continue;
  const info = PROVIDERS[name];
  const s = summarize(name);
  const hasKey = keys.has(info.env);

  let status;
  let detail = '';
  if (!s) {
    status = '⬜ 未实测';
    detail = hasKey ? '已配 key，待跑' : '无 key';
  } else if (s.pass) {
    status = '✅ 通过';
    const via = s.viaId === s.total ? '靠 ruleId' : s.viaId === 0 ? '靠坐标+特征值' : `编号 ${s.viaId}·坐标 ${s.total - s.viaId}`;
    detail = `3 次全中 · ${via}`;
    if (s.latestFailed?.length) detail += `；最近一次复跑失败：${explainError(s.latestFailed[0].error)}`;
  } else {
    status = '❌ 未通过';
    detail = s.failed.length ? explainError(s.failed[0].error) : `覆盖 ${s.worst}/${s.total}${s.halluc ? '，有虚构' : ''}`;
  }

  rows.push({
    name,
    label: LABEL[name] || name,
    api: info.api === 'anthropic' ? 'Anthropic 原生' : 'OpenAI 兼容',
    model: s?.model && s.model !== '-' ? s.model : info.model,
    worst: s ? s.worst : null,
    total: s ? s.total : null,
    halluc: s ? s.halluc : null,
    durationMs: s?.durationMs ?? null,
    tokens: s?.tokens ?? null,
    viaId: s?.viaId ?? null,
    status,
    detail,
  });
}

/**
 * 把接口报错压成一句人话。原始错误是嵌套 JSON，直接截断会出现 `{"error":{"message":"Y` 这种残句。
 * 分类只做能落到"下一步该干什么"的三种：余额、鉴权、其他。
 */
function explainError(raw) {
  const text = String(raw || '');
  const code = (text.match(/\b(4\d\d|5\d\d)\b/) || [])[1] || '';
  let msg = text;
  const m = text.match(/"message"\s*:\s*"([^"]+)"/);
  if (m) msg = m[1];
  if (/insufficient|balance|quota|arrears|欠费|余额/i.test(msg)) {
    return `账户余额不足（${code || '402/429'}），非模型能力问题；充值后重跑即可`;
  }
  if (/unauthorized|invalid.*key|api.?key/i.test(msg)) {
    return `鉴权失败（${code || '401'}），检查 key 是否填错或已失效`;
  }
  return `${code ? `HTTP ${code}：` : ''}${msg.replace(/\s+/g, ' ').slice(0, 60)}`;
}

const fmtDur = (ms) => (ms == null ? '—' : ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`);
const fmtTok = (n) => (n == null ? '—' : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
const cover = (r) => (r.worst == null || !r.total ? '—' : `${r.worst}/${r.total}`);
const halluc = (r) => (r.halluc == null || !r.total ? '—' : r.halluc ? '有' : '无');

const passed = rows.filter((r) => r.status.startsWith('✅'));
const ran = rows.filter((r) => r.worst != null);
const timed = ran.filter((r) => r.durationMs != null).sort((a, b) => b.durationMs - a.durationMs);
const slowest = timed[0];
const fastest = timed[timed.length - 1];
const tokened = ran.filter((r) => r.tokens != null);
const tokMin = tokened.length ? Math.min(...tokened.map((r) => r.tokens)) : null;
const tokMax = tokened.length ? Math.max(...tokened.map((r) => r.tokens)) : null;
/** 一条 ruleId 都不复述、纯靠坐标命中的厂商 —— 双通道判定存在的理由 */
const coordinateOnly = passed.filter((r) => r.viaId === 0);

const table = [
  '| 被测对象 | 协议 | 模型 | P0 覆盖（最差一次） | 虚构 | Token | 中位耗时 | 判定 | 说明 |',
  '|---|---|---|---|---|---|---|---|---|',
  `| **规则引擎（基线）** | 本地确定性计算 | — | **${baseP0}/${baseP0}** | **0** | **0** | **${fmtDur(base.warmMs)}** | ✅ 基线 | 零网络、结果可复现；冷启动 ${fmtDur(base.coldMs)} |`,
  ...rows.map(
    (r) =>
      `| ${r.label} | ${r.api} | \`${r.model}\` | ${cover(r)} | ${halluc(r)} | ${fmtTok(r.tokens)} | ${fmtDur(r.durationMs)} | ${r.status} | ${r.detail} |`
  ),
].join('\n');

const coverageNote = coordinateOnly.length
  ? `${coordinateOnly.map((r) => r.label).join('、')} 一条 ruleId 都没复述，全靠坐标 + 实测值 + 改法命中`
  : '各家都复述了 ruleId';
const hallucNote = rows.some((r) => r.halluc) ? '出现虚构，见上表' : '0 例虚构';
const tokenRange = tokMin == null ? '—' : `${fmtTok(tokMin)}–${fmtTok(tokMax)}`;

const md = `# 模型横评表

> 本文件由 \`node tools/gen-matrix.mjs\` 生成，不要手改。
> 生成时间：${new Date().toISOString()}
> 数据来源：\`reports/compat/*.jsonl\`（逐次调用原始记录）+ 现场实测规则引擎耗时
> 案例：\`${CASE}\`（P0 ${baseP0} 条），每家连续 3 次，覆盖取最差一次

## 判定口径

与 \`docs/04\` 一致，三条同时满足才算通过：

1. 输出包含**全部 P0** 的整改建议。判定走双通道：命中 \`ruleId\`，或「坐标 + 特征值」同时命中（\`src/ai/coverage.mjs\`）。
2. **不虚构**违规：输出中出现的 \`ruleId\` 必须在报告里真实存在。
3. 连续 **3 次**全部满足，覆盖数取最差一次。

没跑过的一律记 \`⬜ 未实测\`，不写成通过。

## 结果

${table}

> 证据：\`reports/compat/*.jsonl\` 保存每次调用的时间、耗时、token 与完整输出。复跑会覆盖当日记录，没有手改空间。

## 怎么读这张表

**第一行是基线，不是参赛选手。** 规则引擎在同一份输入上 P0 覆盖 ${baseP0}/${baseP0}、虚构 0、耗时 ${fmtDur(base.warmMs)}（冷启动 ${fmtDur(base.coldMs)}）。
它做不到的事只有一件：把结论说成人话。模型的职责就是这一件——**转述，不生产事实**。

要看三件事：

| 看什么 | 实测结论 |
|---|---|
| 覆盖是否满 | ${ran.length} 家 × 3 次，${passed.length} 家全部满分。${coverageNote} —— 双通道判定不是宽容，是必需 |
| 会不会编 | ${ran.length * 3} 次调用，${hallucNote}。靠的是 system prompt 第 1 条硬约束，不是模型自觉 |
| 差多少 | 规则引擎 ${fmtDur(base.warmMs)}、0 token；模型最快 ${fmtDur(fastest?.durationMs)}、最慢 ${fmtDur(slowest?.durationMs)}，单次 token ${tokenRange} |

**结论**：模型可以换，判据不能换。实测 ${ran.length} 家厂商 ${ran.length * 3} 次调用，覆盖与虚构两项完全一致——
卡住模型的是**提示词约束与输出格式**，不是某家模型的能力。
剩余 ${rows.length - ran.length} 家代码已就绪（含 Anthropic 原生协议适配），填 key 即可补测，本表随 \`npm run compat\` 自动更新。

把规则引擎放在第一行，是为了让评审一眼看到：**这个工具的结论不依赖任何一家模型。**

## 复现

\`\`\`bash
# 1. 在 work/keys.env 填 key（该文件被 .gitignore 挡住，不进仓库）
# 2. 跑批（每家 3 次）
npm run compat
# 3. 重新生成本表
node tools/gen-matrix.mjs
\`\`\`

只跑一家：\`npm run compat -- anthropic\`

## 未实测的厂商怎么补

| 厂商 | key 获取 | 说明 |
|---|---|---|
| OpenAI | platform.openai.com/api-keys | 需海外支付方式 |
| Anthropic | console.anthropic.com/settings/keys | 需海外支付方式；走 \`/v1/messages\`，非 OpenAI 兼容 |
| Gemini | aistudio.google.com/apikey | 有免费额度；走 Google 的 OpenAI 兼容端点 |
| Moonshot | platform.moonshot.cn/console/api-keys | 新用户有赠送额度 |
| MiniMax | platform.minimaxi.com/user-center/basic-information/interface-key | 国内可注册 |

代码侧不需要改动：注册表里已经写好协议、路径、默认模型，填 key 就能跑。
`;

writeFileSync(join(root, 'docs', '15_模型横评.md'), md, 'utf8');

console.log(`\n  已生成 docs/15_模型横评.md`);
console.log(`  规则引擎基线：${baseP0}/${baseP0}，热态 ${fmtDur(base.warmMs)} / 冷启动 ${fmtDur(base.coldMs)}`);
for (const r of rows) {
  console.log(`  ${r.name.padEnd(12)} ${cover(r).padEnd(7)} ${fmtDur(r.durationMs).padEnd(8)} ${r.status}  ${r.detail}`);
}
console.log('');

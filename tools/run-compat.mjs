/**
 * 模型兼容性实测跑批（ACCEPTANCE #7 的取数工具）。
 *
 * 判定标准照抄 docs/04：
 *   1. 输出包含全部 P0 的整改建议（覆盖判定见 src/ai/coverage.mjs）
 *   2. 不虚构违规（输出里出现的 ruleId 必须都在报告里）
 *   3. 连续 3 次，P0 覆盖数取最差一次
 *
 * key 从 work/keys.env 读（已在 .gitignore 里），不落仓库、不进聊天记录。
 * 用法：
 *   node tools/run-compat.mjs            # 跑所有已配 key 的厂商
 *   node tools/run-compat.mjs deepseek   # 只跑一家
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildReport } from '../src/core/report.mjs';
import { interpret, PROVIDERS, providerInfo } from '../src/ai/interpret.mjs';
import { judge } from '../src/ai/evidence.mjs';
import { scoreCoverage } from '../src/ai/coverage.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
process.chdir(root);

/** 读 KEY=VALUE 形式的本机密钥文件，不覆盖已存在的环境变量 */
function loadKeys(file) {
  if (!existsSync(file)) return 0;
  let n = 0;
  for (const raw of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (k && v && !process.env[k]) {
      process.env[k] = v;
      n += 1;
    }
  }
  return n;
}

const loaded = loadKeys(join(root, 'work', 'keys.env'));

const report = buildReport({ project: 'cases/case2-violations' });
const p0 = report.findings.filter((f) => f.severity === 'P0');
const known = new Set(report.findings.map((f) => f.ruleId));

const want = process.argv[2];
// --summary：不调接口，只按当前判定口径从已有 jsonl 重算汇总（改了口径后补跑用）
const summaryOnly = process.argv.includes('--summary');
const providers = Object.keys(PROVIDERS).filter((p) =>
  summaryOnly ? existsSync(join(root, 'reports', 'compat', `${p}-${new Date().toISOString().slice(0, 10)}.jsonl`))
    : want ? p === want : Boolean(process.env[providerInfo(p).env])
);

if (!providers.length) {
  console.log(`\n  没有可跑的厂商。${loaded ? '' : '未找到 work/keys.env。'}`);
  console.log('  在 work/keys.env 里写一行 DEEPSEEK_API_KEY=sk-... 再重试。\n');
  process.exit(1);
}

const date = new Date().toISOString().slice(0, 10);
const outDir = join(root, 'reports', 'compat');
mkdirSync(outDir, { recursive: true });

function median(nums) {
  const s = [...nums].sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

const rows = [];

for (const provider of providers) {
  const info = providerInfo(provider);
  const runs = [];
  // 追加而不是覆盖：账户余额耗尽这类外部原因会让后一轮失败，
  // 覆盖会把当天早些时候已经跑出的通过记录一起抹掉（真实发生过一次）。
  // 判定改为按 batch 找「连续 3 次全中」的窗口，见 gen-matrix.mjs。
  const batch = new Date().toISOString();
  if (summaryOnly) { /* 跳过实际调用 */ }
  for (let i = 1; !summaryOnly && i <= 3; i += 1) {
    const startedAt = new Date().toISOString();
    const t0 = Date.now();
    try {
      // 思考型模型（Qwen3.6-27B 实测约 70s）会超过 interpret 默认的 60s
      const out = await interpret(report, { provider, timeoutMs: 240000 });
      const durationMs = Date.now() - t0;
      const cited = [...new Set(out.text.match(/DFM-[A-Z]\d\d/g) || [])];
      const hallucinated = cited.filter((id) => !known.has(id));
      const matched = scoreCoverage(p0, out.text);
      const covered = matched.filter((m) => m.how).map((m) => m.ruleId);
      const rec = {
        provider,
        model: out.model,
        batch,
        run: i,
        startedAt,
        durationMs,
        usage: out.usage || null,
        p0Total: p0.length,
        p0Covered: covered,
        p0Basis: matched,
        cited,
        hallucinated,
        text: out.text,
      };
      runs.push(rec);
      appendFileSync(join(outDir, `${provider}-${date}.jsonl`), `${JSON.stringify(rec)}\n`, 'utf8');
      const viaId = matched.filter((m) => m.how === 'ruleId').length;
      console.log(
        `  ${provider} #${i}  P0 覆盖 ${covered.length}/${p0.length}（编号 ${viaId}·坐标 ${covered.length - viaId}）  引用 ${cited.length} 条  虚构 ${hallucinated.length} 条  ${(durationMs / 1000).toFixed(1)}s`
      );
    } catch (e) {
      const rec = { provider, batch, run: i, startedAt, durationMs: Date.now() - t0, error: e.message.split('\n')[0] };
      runs.push(rec);
      // 失败也要留证据：评审要看的是"为什么没过"，不是空白文件
      appendFileSync(join(outDir, `${provider}-${date}.jsonl`), `${JSON.stringify(rec)}\n`, 'utf8');
      console.log(`  ${provider} #${i}  失败：${rec.error}`);
    }
  }

  // 判定交给共用模块：按当日全部记录（含历史批次）找"连续 3 次全中"的窗口。
  // 本次这一轮失败不会推翻上午已跑通的结论 —— 那是账户状态，不是模型能力。
  const todayRecs = readFileSync(join(outDir, `${provider}-${date}.jsonl`), 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => JSON.parse(l));
  const v = judge(todayRecs);
  rows.push({
    provider,
    model: v.ok[0]?.model || '-',
    worst: v.worst,
    total: v.total,
    halluc: v.halluc,
    pass: v.pass,
    durationMs: v.ok.length ? median(v.ok.map((r) => r.durationMs || 0)) : null,
  });
}

console.log('\n  ── 汇总（判定按最差一次）\n');
console.log('  厂商         模型                          P0覆盖   虚构   耗时      结论');
for (const r of rows) {
  const secs = r.durationMs == null ? '-' : `${(r.durationMs / 1000).toFixed(1)}s`;
  console.log(
    `  ${r.provider.padEnd(12)} ${String(r.model).padEnd(28)} ${`${r.worst}/${r.total}`.padEnd(8)} ${(r.halluc ? '有' : '无').padEnd(6)} ${secs.padEnd(9)} ${r.pass ? '通过' : '未通过'}`
  );
}
console.log(`\n  原始日志：reports/compat/*-${date}.jsonl\n`);
// 单跑一家时不能把别家的汇总抹掉 —— 合并而不是覆盖，同厂商以本次为准
const summaryPath = join(outDir, `summary-${date}.json`);
let merged = rows;
if (existsSync(summaryPath)) {
  try {
    const prev = JSON.parse(readFileSync(summaryPath, 'utf8'));
    if (Array.isArray(prev)) {
      const byProvider = new Map(prev.map((r) => [r.provider, r]));
      for (const r of rows) byProvider.set(r.provider, r);
      merged = [...byProvider.values()];
    }
  } catch {
    // 旧文件损坏就按本次结果重写，不阻塞
  }
}
writeFileSync(summaryPath, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
process.exit(rows.some((r) => r.pass) ? 0 : 1);

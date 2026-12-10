/**
 * 生成 cases/expected/*.json 快照。
 *
 * 为什么必须由脚本生成：这三份快照是 CI 比对的「真值」。以前它们是手工
 * `dfm-guard check --json > expected/xxx.json` 落下的，改了案例夹具却忘了
 * 重跑，CI 就会在 `diff` 那一步挂掉，而本地单测全绿——2026-12-10 那次
 * `CI / test (22) Failed in 6 seconds` 就是这么来的。
 *
 * 现在它们和案例夹具一起由 `npm run gen:cases` 产出，CI 的
 * `git diff --exit-code cases/` 会把任何漂移当场抓住。
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildReport } from '../src/core/report.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = join(root, 'cases', 'expected');
mkdirSync(outDir, { recursive: true });

// 报告里会原样记录传入的工程路径，必须和 CI 一样用仓库内的相对路径，
// 否则快照会带上本机绝对路径，换台机器就 diff 不过。
process.chdir(root);

// 与 .github/workflows/ci.yml 的 Case snapshots 步骤逐条对应
const snapshots = [
  { file: 'case1-clean.json', project: 'case1-clean', opts: {} },
  { file: 'case2-violations.json', project: 'case2-violations', opts: {} },
  { file: 'case3-2oz-white.json', project: 'case2-violations', opts: { copperOz: 2, solderMask: 'white' } },
];

for (const s of snapshots) {
  const report = buildReport({ project: join('cases', s.project), ...s.opts });
  writeFileSync(join(outDir, s.file), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  const sum = report.summary;
  console.log('written', join('cases', 'expected', s.file), `P0=${sum.P0} P1=${sum.P1} P2=${sum.P2}`);
}

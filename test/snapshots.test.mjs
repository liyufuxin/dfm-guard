/**
 * 快照守门：cases/expected/*.json 必须等于 buildReport 的当前输出。
 *
 * 这层存在的理由：2026-12-10 的 CI 红是「改了案例夹具、忘了重跑快照」，
 * 本地单测全绿、CI 在 diff 步骤挂掉，一轮排查白花。把它放进单测，
 * 同一个错误在 `npm test` 里就会响，不必等推送。
 *
 * 修法永远是 `npm run gen:cases`（会重写夹具 + 快照），不是手改 expected。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildReport } from '../src/core/report.mjs';

const SNAPSHOTS = [
  { file: 'cases/expected/case1-clean.json', project: 'cases/case1-clean', opts: {} },
  { file: 'cases/expected/case2-violations.json', project: 'cases/case2-violations', opts: {} },
  {
    file: 'cases/expected/case3-2oz-white.json',
    project: 'cases/case2-violations',
    opts: { copperOz: 2, solderMask: 'white' },
  },
];

for (const s of SNAPSHOTS) {
  test(`快照与实时检查一致：${s.file}`, () => {
    const live = buildReport({ project: s.project, ...s.opts });
    const expected = JSON.parse(readFileSync(s.file, 'utf8'));
    assert.deepEqual(live, expected, `${s.file} 已过期，跑 npm run gen:cases 重生成`);
  });
}

test('快照不含本机绝对路径', () => {
  // 前面必须是起始、空白或引号——否则 https:// 里的 s:/ 会被误判成盘符
  const DRIVE = /(?:^|[\s"'(])[A-Za-z]:[\\/]/m;
  for (const s of SNAPSHOTS) {
    const text = readFileSync(s.file, 'utf8');
    assert.ok(!DRIVE.test(text), `${s.file} 混入了盘符路径`);
    assert.ok(!text.includes('/home/'), `${s.file} 混入了 CI 绝对路径`);
  }
});

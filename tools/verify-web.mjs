/**
 * 网页版与 CLI 的等价性验证。
 *
 * 做法：把 `src/core/report.mjs` 用浏览器 shim 打包成一份临时 ESM，在 Node 里
 * 用"假 File 数组"喂给网页版同款的 `__mount`，再和 CLI 的 JSON 逐字段比对。
 *
 * 这个脚本回答的是评审必问的一句：**"网页版是不是松一点？"**
 * 答案必须是"同一份代码、同一份输入、同一份结论"，而且能被命令验证。
 *
 * 用法：node tools/verify-web.mjs
 */
import { build } from 'esbuild';
import { readFileSync, readdirSync, mkdirSync, writeFileSync, rmSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { File } from 'node:buffer';
import { buildReport } from '../src/core/report.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const shim = (n) => join(root, 'src', 'web', n);
const CASE = 'examples/real-555-board';

/* 1. 打一份带浏览器 shim 的 ESM */

// 只清自己创建的目录，不碰 .tmp 下的其他东西
const tmpDir = join(root, '.tmp', 'web-probe');
mkdirSync(tmpDir, { recursive: true });
const probeFile = join(tmpDir, 'probe.mjs');

const bundled = await build({
  entryPoints: [join(root, 'src', 'web', 'probe.mjs')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'node18',
  write: false,
  plugins: [
    {
      name: 'node-shims',
      setup(b) {
        b.onResolve({ filter: /^node:fs$/ }, () => ({ path: shim('fs-shim.mjs') }));
        b.onResolve({ filter: /^node:path$/ }, () => ({ path: shim('path-shim.mjs') }));
      },
    },
  ],
});
writeFileSync(probeFile, bundled.outputFiles[0].text, 'utf8');

const web = await import(`${pathToFileURL(probeFile).href}?t=${Date.now()}`);

/* 2. 把真实工程目录读成"假 File 数组"，模拟 webkitdirectory 的结果 */

const projectDir = join(root, CASE);
const rootName = projectDir.split(/[\\/]/).pop();

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

const files = walk(projectDir).map((p) => {
  const rel = `${rootName}/${relative(projectDir, p).replaceAll('\\', '/')}`;
  const f = new File([readFileSync(p)], rel.split('/').pop(), { type: 'text/plain' });
  Object.defineProperty(f, 'webkitRelativePath', { value: rel, configurable: true });
  return f;
});

/* 3. 两边各跑一遍，逐字段比 */

const mountInfo = await web.__mount(files);
const webReport = web.buildReport({ project: rootName });
const cliReport = buildReport({ project: CASE });

// 路径形态天然不同（CLI 是相对/绝对路径，网页版是文件夹名），先归一化再比
const norm = (r) => ({
  ...r,
  project: { ...r.project, dir: '<root>', pcbFile: `<root>/${r.project.pcb}` },
});

const a = JSON.stringify(norm(webReport), null, 1);
const b = JSON.stringify(norm(cliReport), null, 1);

const stats = web.__stats();
console.log(`\n  工程：${CASE}`);
console.log(`  挂载：${mountInfo.fileCount} 个文件 / ${mountInfo.dirCount} 个目录 / ${(mountInfo.bytes / 1024).toFixed(1)} KB`);
console.log(`  内容：PCB ${stats.pcb} 块 · 原理图 ${stats.sch} 页`);
console.log(`  结论：${webReport.summary.verdict}  P0=${webReport.summary.P0} P1=${webReport.summary.P1} P2=${webReport.summary.P2}`);

let failed = false;
if (a === b) {
  console.log('  等价性：✅ 网页版与 CLI 输出完全一致\n');
} else {
  failed = true;
  console.error('  等价性：❌ 输出不一致\n');
  const la = a.split('\n');
  const lb = b.split('\n');
  for (let i = 0; i < Math.max(la.length, lb.length); i += 1) {
    if (la[i] !== lb[i]) {
      console.error(`  首个差异在第 ${i + 1} 行：`);
      console.error(`    web: ${la[i]}`);
      console.error(`    cli: ${lb[i]}`);
      break;
    }
  }
  console.error('');
}

/* 4. 再验一个反向用例：非默认工艺档必须真的改变结论 */

const strict = web.buildReport({ project: rootName, copperOz: 2, solderMask: 'white' });
const changed = JSON.stringify(strict.process) !== JSON.stringify(webReport.process);
console.log(`  工艺联动：${changed ? '✅' : '❌'} 2oz/白油 → ${strict.process.profile}（P0=${strict.summary.P0} P1=${strict.summary.P1}）`);
if (!changed) failed = true;

rmSync(tmpDir, { recursive: true, force: true });
process.exit(failed ? 1 : 0);

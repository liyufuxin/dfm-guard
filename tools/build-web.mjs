/**
 * 把 src/web/ 打成一个单文件 HTML：dist/dfm-guard.html
 *
 * 为什么单文件：用户要能双击打开、直接拖工程进去，不装 Node、不开终端。
 * 打包时用 esbuild 的 resolve 插件把 `node:fs` / `node:path` 换成浏览器实现，
 * 因此 `src/reader/project.mjs` 与 `src/rules/` 一行都不用改 —— 网页版和 CLI
 * 跑的是同一份代码，结论不可能不一致。
 *
 * 用法：npm run web
 */
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const shim = (name) => join(root, 'src', 'web', name);

const result = await build({
  entryPoints: [join(root, 'src', 'web', 'main.mjs')],
  bundle: true,
  format: 'iife',
  target: ['chrome100', 'safari15', 'firefox100'],
  minify: true,
  legalComments: 'none',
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

const js = result.outputFiles[0].text;

// 内联进 <script> 前要挡住字符串里出现的 </script，否则 HTML 解析器会提前闭合
const safeJs = js.replace(/<\/script/gi, '<\\/script');

const html = readFileSync(join(root, 'src', 'web', 'index.html'), 'utf8');
if (!html.includes('/*__BUNDLE__*/')) throw new Error('index.html 缺少 /*__BUNDLE__*/ 占位符');
const out = html.replace('/*__BUNDLE__*/', () => safeJs);

const distDir = join(root, 'dist');
mkdirSync(distDir, { recursive: true });
const outFile = join(distDir, 'dfm-guard.html');
writeFileSync(outFile, out, 'utf8');

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
console.log(`\n  已生成 dist/dfm-guard.html`);
console.log(`  脚本 ${kb(js.length)} · 单文件 ${kb(statSync(outFile).size)}`);
console.log(`  双击打开，把 .eprj3 工程文件夹拖进去即可。\n`);

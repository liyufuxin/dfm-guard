/**
 * 给 tools/verify-web.mjs 用的探针入口：只导出纯函数，不碰 DOM。
 * 打包时 `node:fs` / `node:path` 会被换成 src/web/ 下的浏览器实现，
 * 于是同一份 report.mjs 能在 Node 里以"浏览器的方式"跑一遍。
 */
export { buildReport } from '../core/report.mjs';
export { renderMarkdown } from '../report/markdown.mjs';
export { __mount, __reset, __stats } from './fs-shim.mjs';

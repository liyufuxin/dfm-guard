/**
 * 浏览器端虚拟文件系统。
 *
 * 存在理由：`src/reader/project.mjs` 里那 112 行 IO 是整套解析的唯一入口，
 * 只要在这里顶替 `node:fs`，1800 行规则与模型代码一行都不用改就能在浏览器里跑。
 *
 * 与 Node 的差异（都是刻意的）：
 *  - `readFileSync` 同步返回预读好的文本。File.text() 是异步的，所以 `__mount`
 *    时一次性读完；工程文件都是纯文本，几十 KB 到几 MB，可接受。
 *  - 路径统一按 POSIX 处理，`webkitRelativePath` 的第一段就是工程文件夹名。
 *  - 没有写操作。这个工具只读，不给它任何改文件的可能。
 */

/** @type {Map<string, string>} 归一化路径 → 文本内容 */
const contents = new Map();
/** @type {Set<string>} 所有目录（含各级父目录） */
const dirs = new Set();

const norm = (p) =>
  String(p)
    .replaceAll('\\', '/')
    .replace(/\/+$/, '')
    .replace(/^\.\//, '');

/**
 * 挂载一次目录选择的结果。
 * @param {FileList|File[]} fileList
 * @returns {Promise<{fileCount:number, dirCount:number, roots:string[], bytes:number}>}
 */
export async function __mount(fileList) {
  contents.clear();
  dirs.clear();
  let bytes = 0;

  const list = Array.from(fileList);
  for (const f of list) {
    const rel = norm(f.webkitRelativePath || f.name);
    if (!rel) continue;
    const text = await f.text();
    contents.set(rel, text);
    bytes += text.length;

    let d = rel;
    for (;;) {
      const i = d.lastIndexOf('/');
      if (i < 0) break;
      d = d.slice(0, i);
      if (dirs.has(d)) break;
      dirs.add(d);
    }
  }

  const roots = [...dirs].filter((d) => !d.includes('/'));
  return { fileCount: contents.size, dirCount: dirs.size, roots, bytes };
}

export function __reset() {
  contents.clear();
  dirs.clear();
}

/** 供 UI 显示：工程里有几块板、几页原理图 */
export function __stats() {
  const all = [...contents.keys()];
  return {
    pcb: all.filter((p) => p.endsWith('.epcb2')).length,
    sch: all.filter((p) => p.endsWith('.esch2')).length,
    files: all,
  };
}

export function existsSync(p) {
  const k = norm(p);
  return contents.has(k) || dirs.has(k);
}

export function statSync(p) {
  const k = norm(p);
  if (!contents.has(k) && !dirs.has(k)) throw new Error(`ENOENT: ${p}`);
  return {
    isDirectory: () => dirs.has(k),
    isFile: () => contents.has(k),
  };
}

export function readdirSync(p, opts) {
  const k = norm(p);
  if (!dirs.has(k)) throw new Error(`ENOENT: ${p}`);
  const prefix = k ? `${k}/` : '';
  const names = new Set();
  for (const f of contents.keys()) {
    if (!f.startsWith(prefix)) continue;
    const rest = f.slice(prefix.length);
    const slash = rest.indexOf('/');
    names.add(slash < 0 ? rest : rest.slice(0, slash));
  }
  const out = [...names].sort();
  if (opts && opts.withFileTypes) {
    return out.map((n) => ({ name: n, isDirectory: () => dirs.has(`${prefix}${n}`) }));
  }
  return out;
}

export function readFileSync(p) {
  const k = norm(p);
  const text = contents.get(k);
  if (text === undefined) throw new Error(`ENOENT: ${p}`);
  return text;
}

// project.mjs 用 Buffer.byteLength 统计源文件大小，浏览器没有 Buffer
if (typeof globalThis.Buffer === 'undefined') {
  globalThis.Buffer = {
    byteLength: (s) => new TextEncoder().encode(String(s)).length,
  };
}

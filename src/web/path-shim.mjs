/**
 * `node:path` 的 POSIX 子集，只实现 reader 实际用到的 4 个函数。
 * 浏览器里没有反斜杠，也不需要处理盘符，所以不做 Windows 分支。
 */

export const sep = '/';

export function join(...parts) {
  const s = parts
    .filter((p) => p !== undefined && p !== null && p !== '')
    .map((p) => String(p).replaceAll('\\', '/'))
    .join('/')
    .replace(/\/{2,}/g, '/');
  if (s.length > 1 && s.endsWith('/')) return s.slice(0, -1);
  return s || '.';
}

export function dirname(p) {
  const s = String(p).replaceAll('\\', '/').replace(/\/+$/, '');
  const i = s.lastIndexOf('/');
  if (i < 0) return '.';
  if (i === 0) return '/';
  return s.slice(0, i);
}

export function basename(p, ext) {
  const s = String(p).replaceAll('\\', '/').replace(/\/+$/, '');
  let b = s.slice(s.lastIndexOf('/') + 1);
  if (ext && b.endsWith(ext)) b = b.slice(0, -ext.length);
  return b;
}

export function extname(p) {
  const b = basename(p);
  const i = b.lastIndexOf('.');
  return i <= 0 ? '' : b.slice(i);
}

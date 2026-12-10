/**
 * 网页版入口：把工程文件夹拖进来，本地跑一遍规则，出报告。
 *
 * 关键约束：
 *  - 全程在浏览器内完成，不发任何网络请求，文件不出本机。
 *  - 复用 `src/core/report.mjs` 与 `src/rules/`，与 CLI 同一套判据，不存在"网页版松一点"。
 *  - 只读。VFS 没有写接口，这个页面没有任何能力修改用户的工程。
 */
import { buildReport } from '../core/report.mjs';
import { renderMarkdown } from '../report/markdown.mjs';
import { __mount, __reset, __stats } from './fs-shim.mjs';

const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

let state = { roots: [], report: null, ms: 0 };

/* ── 文件收集：input 选择 与 拖拽 两条路 ───────────────────────── */

/** 拖拽进来的目录要自己递归，`webkitRelativePath` 不会自动生成 */
async function walkEntry(entry, prefix, out) {
  if (entry.isFile) {
    const file = await new Promise((res, rej) => entry.file(res, rej));
    Object.defineProperty(file, 'webkitRelativePath', { value: `${prefix}${entry.name}`, configurable: true });
    out.push(file);
    return;
  }
  if (!entry.isDirectory) return;
  const reader = entry.createReader();
  // readEntries 单次最多返回 100 条，要读到空为止
  for (;;) {
    const batch = await new Promise((res, rej) => reader.readEntries(res, rej));
    if (!batch.length) break;
    for (const e of batch) await walkEntry(e, `${prefix}${entry.name}/`, out);
  }
}

async function filesFromDataTransfer(dt) {
  const items = Array.from(dt.items || []);
  const entries = items.map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (entries.length) {
    const out = [];
    for (const e of entries) await walkEntry(e, '', out);
    return out;
  }
  return Array.from(dt.files || []);
}

/* ── 主流程 ──────────────────────────────────────────────────── */

async function load(files) {
  if (!files.length) return;
  showStatus('正在读取工程…');

  const info = await __mount(files);
  if (!info.roots.length) {
    showError('拖进来的是散文件，不是工程文件夹。请拖整个 `.eprj3` 工程目录。');
    return;
  }
  // 选中的可能是工程根目录，也可能多包了一层（拖了上级目录）
  const root = pickRoot(info.roots);
  state.roots = info.roots;

  await new Promise((r) => setTimeout(r, 0)); // 让"读取中"先画出来
  run(root);
}

/** 有多个候选根时，挑真正含 .eprj3 的那个 */
function pickRoot(roots) {
  const stats = __stats();
  const hit = roots.find((r) => stats.files.some((f) => f.startsWith(`${r}/`) && f.endsWith('.eprj3')));
  if (hit) return hit;
  // 再退一步：找任意层级含 .eprj3 的目录
  const anyIndex = stats.files.find((f) => f.endsWith('.eprj3'));
  if (anyIndex) {
    const parts = anyIndex.split('/');
    return parts.length > 1 ? parts[0] : roots[0];
  }
  return roots[0];
}

function run(root) {
  const copperOz = Number($('copper').value);
  const solderMask = $('mask').value;
  const t0 = performance.now();
  try {
    const report = buildReport({ project: root, copperOz, solderMask });
    state.report = report;
    state.ms = Math.round(performance.now() - t0);
    $('drop').hidden = true;
    render(report);
    $('opts').hidden = false;
  } catch (e) {
    showError(e.message);
  }
}

/* ── 渲染 ────────────────────────────────────────────────────── */

const SEV = {
  P0: { label: 'P0 · 做不出来 / 必被加价', cls: 'p0' },
  P1: { label: 'P1 · 大概率降级', cls: 'p1' },
  P2: { label: 'P2 · 提示', cls: 'p2' },
};

function render(r) {
  const { project, process, summary, findings } = r;
  const pass = summary.P0 === 0 && summary.P1 === 0;
  const warn = summary.P0 === 0 && summary.P1 > 0;

  const banner = `
    <div class="banner ${pass ? 'ok' : warn ? 'warn' : 'bad'}">
      <div class="verdict">${esc(summary.verdict)}</div>
      <div class="counts">
        <span class="c p0c">P0 ${summary.P0}</span>
        <span class="c p1c">P1 ${summary.P1}</span>
        <span class="c p2c">P2 ${summary.P2}</span>
      </div>
    </div>`;

  const meta = `
    <dl class="meta">
      <div><dt>工程</dt><dd>${esc(project.name)}</dd></div>
      <div><dt>PCB</dt><dd>${esc(project.pcb)} · ${(project.byteLength / 1024).toFixed(1)} KB</dd></div>
      <div><dt>原理图</dt><dd>${project.schematicPages} 页 / ${project.schematicComponents} 器件</dd></div>
      <div><dt>工艺</dt><dd>${process.copperOz}oz · ${esc(process.solderMask)} · 桥宽 ≥${process.maskBridgeMin}mm · 线宽 ≥${process.minTrackWidth}mm</dd></div>
      <div><dt>耗时</dt><dd>${state.ms} ms（本地）</dd></div>
    </dl>`;

  let body = '';
  if (!findings.length) {
    body = `<div class="empty">未发现该工艺档位下的可制造性风险。换一个更严的档位（2oz 白油）再试一次，可以验证阈值是否真的在起作用。</div>`;
  } else {
    for (const sev of ['P0', 'P1', 'P2']) {
      const group = findings.filter((f) => f.severity === sev);
      if (!group.length) continue;
      body += `<h2 class="sec ${SEV[sev].cls}">${SEV[sev].label} <span class="n">${group.length}</span></h2>`;
      body += '<div class="cards">';
      for (const f of group) {
        body += `
          <article class="card ${SEV[sev].cls}">
            <header>
              <code>${esc(f.ruleId)}</code>
              <span class="loc">${f.location.x}, ${f.location.y}${f.layer ? ` · ${esc(f.layer)}` : ''}</span>
              ${f.evidence === 'heuristic' ? '<span class="tag">估算</span>' : ''}
            </header>
            <p class="msg">${esc(f.message)}</p>
            <p class="nums">实测 <b>${f.measured.value}${f.measured.unit}</b> · 阈值 <b>≥${f.threshold.min}${f.threshold.unit}</b></p>
            <p class="fix">→ ${esc(f.suggestion)}</p>
            <footer><a href="${esc(f.ref)}" target="_blank" rel="noreferrer">依据</a></footer>
          </article>`;
      }
      body += '</div>';
    }
  }

  $('result').innerHTML = `${banner}${meta}${body}
    <div class="actions">
      <button id="copyMd">复制 Markdown 报告</button>
      <button id="again">换一个工程</button>
    </div>`;

  $('copyMd').onclick = async () => {
    const ok = await copyText(renderMarkdown(r));
    $('copyMd').textContent = ok ? '已复制' : '复制失败，请手动选中报告';
    setTimeout(() => ($('copyMd').textContent = '复制 Markdown 报告'), 1800);
  };
  $('again').onclick = reset;
}

/**
 * file:// 打开时 navigator.clipboard 不可用（非安全上下文），
 * 必须回退到 execCommand。双击打开 HTML 是最常见的用法，这条回退不是可选项。
 */
async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* 落到下面的回退 */
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

function showStatus(text) {
  $('result').innerHTML = `<div class="loading">${esc(text)}</div>`;
}

function showError(msg) {
  $('result').innerHTML = `<div class="error"><b>读不了这个工程</b><p>${esc(msg)}</p>
    <p class="hint">常见原因：选的是上级目录而不是工程根目录；工程还没保存过；文件被其他程序占用。</p></div>`;
}

function reset() {
  __reset();
  state = { roots: [], report: null, ms: 0 };
  $('result').innerHTML = '';
  $('opts').hidden = true;
  $('drop').hidden = false;
}

/* ── 事件绑定 ────────────────────────────────────────────────── */

const drop = $('drop');
const picker = $('picker');

$('pickBtn').onclick = () => picker.click();
picker.onchange = () => load(Array.from(picker.files));

for (const ev of ['dragenter', 'dragover']) {
  window.addEventListener(ev, (e) => {
    e.preventDefault();
    document.body.classList.add('dragging');
  });
}
for (const ev of ['dragleave', 'drop']) {
  window.addEventListener(ev, (e) => {
    e.preventDefault();
    if (ev === 'dragleave' && e.relatedTarget) return;
    document.body.classList.remove('dragging');
  });
}
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  const files = await filesFromDataTransfer(e.dataTransfer);
  await load(files);
});

$('copper').onchange = () => state.roots.length && run(pickRoot(state.roots));
$('mask').onchange = () => state.roots.length && run(pickRoot(state.roots));

/**
 * 自动化验证用的注入点：让无头浏览器能塞一组 File 进来跑完整流程，
 * 而不必真的模拟拖拽。正常使用不会触发，也不改变任何判定逻辑。
 */
window.__dfmLoad = (files) => load(files);
window.__dfmState = () => state;

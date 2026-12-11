#!/usr/bin/env node
/**
 * 把 video/src/stage.html 逐帧渲染成 PNG，再编码成 mp4。
 *
 * 原理：不用录屏。页面暴露 window.seek(t)，每帧把时间「钉」在 t 上再截一张图，
 * 所以每一帧都是确定性的（同一 t 出同一张图），也不会掉帧、不会有鼠标光标。
 *
 * 依赖：本机 Edge（--headless）+ Node 22 自带 WebSocket + 带 libx264 的 ffmpeg。
 * 用法：
 *   node video/render.mjs                          # 全片 180s @60fps
 *   node video/render.mjs --fps 30 --to 24         # 只渲前 24 秒
 *   node video/render.mjs --stills 3,12,50         # 只出几张静帧看构图
 *   node video/render.mjs --chunks 4               # 切 4 段并行渲，再拼接
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');

/* ---------- 参数 ---------- */
const argv = process.argv.slice(2);
const arg = (k, d) => {
  const i = argv.indexOf('--' + k);
  return i >= 0 ? argv[i + 1] : d;
};
const FPS = Number(arg('fps', 60));
const FROM = Number(arg('from', 0));
const TO = Number(arg('to', 180));
const OUT = resolve(ROOT, arg('out', 'video/out/full.mp4'));
const KEEP = argv.includes('--keep');
const CHUNKS = Number(arg('chunks', 0));
const STILLS = (arg('stills', '') || '').split(',').filter((s) => s.trim() !== '').map(Number).filter((n) => !Number.isNaN(n));

const EDGE =
  process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

/* ---------- ffmpeg 探测 ---------- */
function findFfmpeg() {
  const cands = [
    process.env.FFMPEG_PATH,
    'C:/Users/子城遴赴/.workbuddy/binaries/python/versions/3.13.12/Lib/site-packages/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v9.0.2.exe',
    'C:/Users/子城遴赴/AppData/Local/Programs/链接解析下载器/ffmpeg/ffmpeg.exe',
    'ffmpeg',
  ].filter(Boolean);
  for (const c of cands) if (c === 'ffmpeg' || existsSync(c)) return c;
  throw new Error('找不到 ffmpeg，用 FFMPEG_PATH 指定');
}
const FFMPEG = findFfmpeg();

const FRAMES = join(HERE, 'out', 'frames');

/* ---------- CDP 最小客户端 ---------- */
class CDP {
  constructor(ws) { this.ws = ws; this.id = 0; this.wait = new Map(); }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = () => bad(new Error('ws 连接失败')); });
    const c = new CDP(ws);
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      const p = c.wait.get(d.id);
      if (!p) return;
      c.wait.delete(d.id);
      d.error ? p.rej(new Error(d.error.message)) : p.ok(d.result);
    };
    return c;
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((ok, rej) => this.wait.set(id, { ok, rej }));
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description || ''));
    return r.result.value;
  }
  close() { try { this.ws.close(); } catch {} }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitEndpoint(url, tries = 160) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
    } catch {}
    await sleep(250);
  }
  throw new Error('Edge 调试端口没起来：' + url);
}

/* ---------- 起一个无头 Edge，挂上页面与数据 ---------- */
async function openStage(port, profileDir) {
  const page = 'file:///' + join(HERE, 'src', 'stage.html').replace(/\\/g, '/');
  const edge = spawn(EDGE, [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--mute-audio',
    '--no-first-run',
    '--disable-extensions',
    '--disable-background-timer-throttling',
    '--force-device-scale-factor=1',
    '--window-size=1920,1080',
    `--remote-debugging-port=${port}`,
    '--user-data-dir=' + profileDir,
    page,
  ], { stdio: 'ignore' });

  await waitEndpoint(`http://127.0.0.1:${port}/json/version`);
  const list = await waitEndpoint(`http://127.0.0.1:${port}/json/list`);
  const target = list.find((t) => t.type === 'page' && t.url.startsWith('file:')) || list.find((t) => t.type === 'page');
  if (!target) throw new Error('找不到页面 target');
  const cdp = await CDP.connect(target.webSocketDebuggerUrl);

  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false,
  });

  for (let i = 0; i < 100; i++) {
    if (await cdp.eval('!!window.__ready && document.readyState==="complete"')) break;
    await sleep(100);
  }

  const clean = readFileSync(join(ROOT, 'reports', 'img', 'real-555-board.svg'), 'utf8');
  const bad = readFileSync(join(ROOT, 'reports', 'img', 'real-555-defects.svg'), 'utf8');
  await cdp.eval(`mountBoard('clean',${JSON.stringify(clean)}); mountBoard('defects',${JSON.stringify(bad)}); 1`);
  await sleep(250);

  return { cdp, edge };
}

/* ---------- 渲染一段 ----------
   帧号按全局时间轴算（base = a*FPS），多段并行时直接写进同一个目录，
   不再需要「渲完再重编号合并」——那一步在 Windows 上会因为上千次拷贝+删目录而卡住。 */
async function renderRange(port, profileDir, frameDir, a, b, label) {
  mkdirSync(frameDir, { recursive: true });
  const { cdp, edge } = await openStage(port, profileDir);
  const total = Math.round((b - a) * FPS);
  const base = Math.round(a * FPS);
  const t0 = Date.now();
  try {
    for (let i = 0; i < total; i++) {
      const t = a + i / FPS;
      await cdp.eval(`seek(${t.toFixed(5)}); 1`);
      const shot = await cdp.send('Page.captureScreenshot', {
        format: 'png', fromSurface: true, captureBeyondViewport: false, optimizeForSpeed: true,
      });
      writeFileSync(join(frameDir, String(base + i).padStart(5, '0') + '.png'), Buffer.from(shot.data, 'base64'));
      if (i % 60 === 0 || i === total - 1) {
        const el = (Date.now() - t0) / 1000;
        process.stdout.write(`\r  [${label}] 帧 ${i + 1}/${total} · ${(el / (i + 1) * 1000).toFixed(0)}ms/帧 · 剩 ${((total - i - 1) * el / (i + 1)).toFixed(0)}s   `);
      }
    }
    process.stdout.write('\n');
  } finally {
    cdp.close();
    edge.kill('SIGKILL');
  }
}

/* ---------- 编码 ---------- */
function encode(frameDir, out) {
  mkdirSync(dirname(out), { recursive: true });
  return new Promise((ok, bad) => {
    const ff = spawn(FFMPEG, [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-framerate', String(FPS),
      '-i', join(frameDir, '%05d.png'),
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '17',
      '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
      out,
    ], { stdio: ['ignore', 'inherit', 'inherit'] });
    ff.on('exit', (c) => (c === 0 ? ok() : bad(new Error('ffmpeg 退出码 ' + c))));
  });
}

/* ================================================================
   主流程
   ================================================================ */
if (STILLS.length) {
  const { cdp, edge } = await openStage(9401, join(HERE, 'out', 'edge-profile'));
  try {
    mkdirSync(join(HERE, 'out', 'stills'), { recursive: true });
    for (const t of STILLS) {
      await cdp.eval(`seek(${t}); 1`);
      const shot = await cdp.send('Page.captureScreenshot', {
        format: 'png', fromSurface: true, captureBeyondViewport: false, optimizeForSpeed: true,
      });
      const f = join(HERE, 'out', 'stills', `t${String(t).padStart(6, '0')}.png`);
      writeFileSync(f, Buffer.from(shot.data, 'base64'));
      console.log('  ' + f);
    }
  } finally {
    cdp.close();
    edge.kill('SIGKILL');
  }
  process.exit(0);
}

rmSync(FRAMES, { recursive: true, force: true });
mkdirSync(FRAMES, { recursive: true });

if (CHUNKS > 1) {
  const span = (TO - FROM) / CHUNKS;
  const jobs = [];
  for (let i = 0; i < CHUNKS; i++) {
    const a = FROM + i * span;
    const b = i === CHUNKS - 1 ? TO : FROM + (i + 1) * span;
    jobs.push({ i, a, b });
  }
  // 各段帧号已是全局连续，直接写同一个目录，无需合并
  await Promise.all(jobs.map((j) => renderRange(9401 + j.i, join(HERE, 'out', 'edge-profile-' + j.i), FRAMES, j.a, j.b, 'c' + j.i)));
  const n = readdirSync(FRAMES).filter((f) => f.endsWith('.png')).length;
  const want = Math.round((TO - FROM) * FPS);
  if (n !== want) throw new Error(`帧数不对：${n} / 应为 ${want}`);
  console.log(`  合帧 ${n} 张`);
} else {
  await renderRange(9401, join(HERE, 'out', 'edge-profile'), FRAMES, FROM, TO, 'all');
}

await encode(FRAMES, OUT);
if (!KEEP) {
  // 沙箱对 >50 个文件的批量删除要二次确认，删不掉不影响成片
  try { rmSync(FRAMES, { recursive: true, force: true }); }
  catch { console.log('  （帧目录未自动清理：' + FRAMES + '）'); }
}
console.log('  完成 → ' + OUT);

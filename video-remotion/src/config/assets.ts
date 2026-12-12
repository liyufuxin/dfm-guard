/**
 * 素材清单 —— 换素材只改这里。
 *
 * 全部素材由 `node ../tools/render-assets.mjs` 从真实工程几何生成，
 * 没有一张是画的示意图，也没有任何 AI 生成图。
 *
 * 素材来源限制（为什么只有一块板）：
 *   EDA 工程目录里只有 `Bridgeguard 555 Breath LED` 的 pcb 是可解析的真 PCB；
 *   雪花灯 / 六灯管3D 的 pcb 目录放的是 SYMBOL 符号库（docType=SYMBOL），不是板；
 *   BG Primitive Probe 是 25mm 探测残片（0 焊盘）；dfm-guard 沙盒是 0.5mm 残片。
 *   所以素材多样性靠「同一块真板的图层 / 取景 / 工艺档 / 缺陷状态」，而不是换板。
 */
import { staticFile } from 'remotion';

export type AssetKey =
  | 'board-full'
  | 'board-defects'
  | 'board-golden'
  | 'board-blue'
  | 'board-cu-top'
  | 'board-cu-bottom'
  | 'board-silk'
  | 'zoom-silk'
  | 'zoom-via'
  | 'zoom-width'
  | 'zoom-heat'
  | 'ext-iot'
  | 'ext-iot-defects'
  | 'ext-iot-fixed'
  | 'ext-zoom-w01'
  | 'ext-zoom-v02';

export type Asset = {
  /** public/assets 下的文件名 */
  file: string;
  /** 原始像素尺寸，用于算不变形的等比缩放 */
  w: number;
  h: number;
  /** 这块图里板框在图中的位置（归一化 0–1），用于推近时对齐锚点 */
  frame?: { x: number; y: number; w: number; h: number };
};

/**
 * 板框 40×25mm，渲染时 px=1400、留白 28px，即 35px/mm。
 * 全板图的实际画布是 1456×961（不是 931 —— 早先这里少写了 30px，
 * 导致 BoardShot 按 931 算框、图片被 contain 缩到 1410 宽，板图整体小了 3%，
 * 推近锚点也跟着偏了 1.6%。改回真实高度后板图正好铺满 1400 宽）。
 * 板框在 (28,28)–(1428,903)，归一化：
 *   x: 28/1456 = 0.01923   w: 1400/1456 = 0.96154
 *   y: 28/961  = 0.02914   h: 875/961  = 0.91051
 */
const FULL_FRAME = { x: 0.01923, y: 0.02914, w: 0.96154, h: 0.91051 };

export const ASSETS: Record<AssetKey, Asset> = {
  'board-full': { file: 'board-full.svg', w: 1456, h: 961, frame: FULL_FRAME },
  'board-defects': { file: 'board-defects.svg', w: 1456, h: 961, frame: FULL_FRAME },
  'board-golden': { file: 'board-golden.svg', w: 1456, h: 961, frame: FULL_FRAME },
  'board-blue': { file: 'board-blue.svg', w: 1456, h: 961, frame: FULL_FRAME },
  'board-cu-top': { file: 'board-cu-top.svg', w: 1456, h: 961, frame: FULL_FRAME },
  'board-cu-bottom': { file: 'board-cu-bottom.svg', w: 1456, h: 961, frame: FULL_FRAME },
  'board-silk': { file: 'board-silk.svg', w: 1456, h: 961, frame: FULL_FRAME },
  // 局部特写：以缺陷为中心、视野 7mm，px=900、留白 28 → 128.57px/mm
  'zoom-silk': { file: 'zoom-silk.svg', w: 956, h: 668 },
  'zoom-via': { file: 'zoom-via.svg', w: 956, h: 668 },
  'zoom-width': { file: 'zoom-width.svg', w: 956, h: 668 },
  'zoom-heat': { file: 'zoom-heat.svg', w: 956, h: 668 },

  // 别人的板（MIT 开源）：原作者版 / 植入 2 处 / 按报告修完 + 两处特写
  'ext-iot': { file: 'ext-iot.svg', w: 1456, h: 951 },
  'ext-iot-defects': { file: 'ext-iot-defects.svg', w: 1456, h: 951 },
  'ext-iot-fixed': { file: 'ext-iot-fixed.svg', w: 1456, h: 951 },
  'ext-zoom-w01': { file: 'ext-zoom-w01.svg', w: 956, h: 668 },
  'ext-zoom-v02': { file: 'ext-zoom-v02.svg', w: 956, h: 668 },
};

export const assetSrc = (k: AssetKey) => staticFile('assets/' + ASSETS[k].file);

/**
 * 五处真实缺陷 —— 坐标来自 `runRules()` 的真实输出，不是估的。
 * u/v 是在全板图（board-*.svg）上的归一化位置，用于打标记和做推近锚点。
 */
export type Defect = {
  rule: string;
  sev: 'P0' | 'P1' | 'P2';
  /** 板坐标 mm */
  x: number;
  y: number;
  /** 在全板图上的归一化位置 */
  u: number;
  v: number;
  /** 一句话结论（画面上的大字） */
  head: string;
  /** 数值（画面上的强调数字） */
  value: string;
  /** 依据行 */
  basis: string;
  /** 对应的特写素材 */
  zoom?: AssetKey;
};

const norm = (x: number, y: number) => ({
  u: +((28 + x * 35) / 1456).toFixed(4),
  v: +((28 + (25 - y) * 35) / 931).toFixed(4),
});

export const DEFECTS: Defect[] = [
  {
    rule: 'DFM-S01', sev: 'P0', x: 28.702, y: 5.992, ...norm(28.702, 5.992),
    head: '丝印压住焊盘', value: '0.31', basis: '位号 C2 压在焊盘 2 上 · 开窗处会被擦掉',
    zoom: 'zoom-silk',
  },
  {
    rule: 'DFM-V02', sev: 'P0', x: 24.194, y: 8.827, ...norm(24.194, 8.827),
    head: '过孔环太窄', value: '0.018', basis: '外径 0.34 / 内径 0.305 · 对位一偏就破环',
    zoom: 'zoom-via',
  },
  {
    rule: 'DFM-W01', sev: 'P0', x: 11.165, y: 13.68, ...norm(11.165, 13.68),
    head: '走线画不出来', value: '0.076', basis: '低于 standard 档下限 0.09mm',
    zoom: 'zoom-width',
  },
  {
    rule: 'DFM-C01', sev: 'P1', x: 36.259, y: 22.289, ...norm(36.259, 22.289),
    head: '做得出来但会烫', value: '0.203', basis: '按 1A、温升 10℃ 需 ≥0.3mm',
    zoom: 'zoom-heat',
  },
  {
    rule: 'DFM-S02', sev: 'P2', x: 23.98, y: 1.883, ...norm(23.98, 1.883),
    head: '丝印会糊', value: '0.762', basis: '字高小于 1mm',
  },
];

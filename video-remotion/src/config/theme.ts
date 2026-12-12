/**
 * 视觉基调 —— 全部集中在这里，换配色只改本文件。
 *
 * 参考片（《万链归一》）的规格拆解：
 *   底色    暖黑，不是纯黑（#0B0A09 这一档，带一点红褐）
 *   强调色  单一朱红，全片占比压到 5% 以下，只在「该看这里」时出现
 *   字体    超粗黑体做标题，字距略负；正文用常规字重，字号落差大
 *   图形    主体图形居中，细引线从图形拉到旁边的标签，标签右对齐成一列
 *   转场    硬切为主，不做花式过渡
 *   质感    一层很细的颗粒，防止大面积纯色在压缩后出现色带
 */

export const COLORS = {
  /** 背景：暖黑 */
  bg: '#0B0A09',
  /** 稍亮一档的暖黑，做卡片/终端底 */
  bgRaised: '#12100E',
  /** 卡片描边 */
  line: '#241F1B',
  /** 主文字：暖白，不是纯白 */
  ink: '#F2EDE4',
  /** 次级文字 */
  dim: '#9A8F80',
  /** 更弱：注释、单位 */
  dimmer: '#6F6659',
  /** 最弱：只做分隔和刻度 */
  faint: '#3A342C',
  /** 强调色：朱红。全片唯一的高饱和色 */
  accent: '#E2543A',
  /** 强调色的暗版，做底衬 */
  accentDeep: '#7A2A1C',
  /** 通过/正常 */
  ok: '#7FA88A',
  /** 警告 P1 */
  warn: '#D9A03C',
  /** 提示 P2 */
  info: '#6F8FA8',
} as const;

export const FONTS = {
  /** 标题：超粗黑体 */
  display: "'HarmonyOS Sans SC', 'Noto Sans SC', 'Microsoft YaHei', sans-serif",
  /** 正文 */
  body: "'HarmonyOS Sans SC', 'Noto Sans SC', 'Microsoft YaHei', sans-serif",
  /** 等宽：命令、数值、字段名 */
  // 试过把 Consolas 提到第一位想消掉 0 的斜杠，headless Chrome 下不生效，回到原顺序。
  // 斜杠零在工程语境里是常规字形，保留。
  mono: "'Cascadia Mono', 'Consolas', 'JetBrains Mono', 'Courier New', monospace",
} as const;

export const SIZE = {
  /** 开场巨字 */
  hero: 168,
  /** 幕标题 */
  title: 96,
  /** 次级标题 */
  subtitle: 54,
  /** 正文 */
  body: 34,
  /** 小字 / 标签 */
  label: 22,
  /** 微字：角标 */
  micro: 17,
} as const;

/** 舞台尺寸，改这里整个工程跟着变 */
export const STAGE = {
  width: 1920,
  height: 1080,
  fps: 60,
  /** 安全边：所有文字不越这条线 */
  padX: 150,
  padY: 96,
} as const;

/** 常用动效参数，统一节奏 */
export const MOTION = {
  /** 内容入场时长（秒） */
  enter: 0.55,
  /** 硬切之外唯一允许的收尾时长 */
  exit: 0.32,
  /** spring 配置：不用弹跳，参考片是「稳住」而不是「弹一下」 */
  spring: { damping: 200, mass: 0.6, stiffness: 110 },
  /** 需要一点回弹的强调元素 */
  springPop: { damping: 14, mass: 0.5, stiffness: 180 },
} as const;

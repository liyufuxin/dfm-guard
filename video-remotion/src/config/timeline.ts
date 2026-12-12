/**
 * 时间线 —— 全片唯一时间源。
 *
 * 改镜头时长只改这一张表，Scene 组件里不写任何绝对帧号。
 * 单位统一用「秒」，由 toFrames() 换成帧，避免手算出错。
 */
import { STAGE } from './theme';

export const toFrames = (sec: number) => Math.round(sec * STAGE.fps);

export type SceneSpec = {
  /** 镜头 id，与 scenes/ 下文件名对应 */
  id: string;
  /** 中文名，仅用于阅读这张表 */
  name: string;
  from: number;
  to: number;
  /** 一句话说清这幕要干什么（对照参考片的叙事功能） */
  intent: string;
  /** 这幕用到的素材 key，便于核对素材是否齐全 */
  assets: string[];
  /** 这幕用到的技术手段，便于核对「技术栈覆盖」要求 */
  tech: string[];
};

const s = (id: string, name: string, from: number, to: number, intent: string, assets: string[], tech: string[]): SceneSpec => ({
  id, name, from, to, intent, assets, tech,
});

/**
 * 样片：28 秒 5 幕。
 * 每一幕对应参考片里的一个「叙事功能」，而不是随便凑时长。
 */
export const PILOT_SCENES: SceneSpec[] = [
  s(
    'S01', '开场', 0, 4,
    '一句话把问题砸下来：板子画完了，造得出来吗',
    ['board-full'],
    ['DOM/CSS', '图片缓推', '逐字入场'],
  ),
  s(
    'S02', '层分解', 4, 10,
    '同一块板拆成铜/丝印/焊盘三层，说明工具看的是源文件不是截图',
    ['board-cu-top', 'board-cu-bottom', 'board-silk', 'board-full'],
    ['CSS 3D 透视', '三层视差分离', 'Canvas 标签流'],
  ),
  s(
    'S03', '局部推近', 10, 16,
    '从全板连续推到缺陷特写，把 0.31mm 这个数字钉在画面上',
    ['board-defects', 'zoom-silk'],
    ['锚点对齐的连续推近', '数值滚动', 'SVG 进度'],
  ),
  s(
    'S04', '判定', 16, 21,
    '三条规则各自给结论，P0/P1/P2 计数从 0 滚上去',
    [],
    ['SVG 进度条', '数值 spring', '表格逐行'],
  ),
  s(
    'S05', '代码转场', 21, 29,
    '命令逐字打出来，退出码 1，然后切到引线标注的复杂镜头',
    ['board-defects'],
    ['终端逐字', '代码转场(硬切)', 'SVG 引线描边', '编号徽标'],
  ),
  s(
    'S06', '换一块板', 29, 35,
    '同一套检查换到别人的开源板上，改 2 行照样指出来 —— 证明不是只认自己造的靶子',
    ['ext-iot', 'ext-iot-defects', 'ext-zoom-w01', 'ext-zoom-v02'],
    ['硬切对比', '植入/修复三态', '行入场', '数值对比'],
  ),
];

/** 样片总时长 */
export const PILOT_DURATION_SEC = PILOT_SCENES[PILOT_SCENES.length - 1].to;

/** 给 Sequence 用的帧区间 */
export const PILOT_SEQUENCES = PILOT_SCENES.map((sc) => ({
  ...sc,
  fromFrame: toFrames(sc.from),
  durationFrames: toFrames(sc.to) - toFrames(sc.from),
}));

/**
 * 完整片：12 幕 180 秒。样片验收通过后再按这张表逐幕补齐。
 * 这里先只登记幕名与时长，避免和样片的时间轴混在一起。
 */
export const FULL_SCENES = [
  { id: 'F01', name: '问题', from: 0, to: 11 },
  { id: 'F02', name: '这是什么', from: 11, to: 24 },
  { id: 'F03', name: '真实输入', from: 24, to: 42 },
  { id: 'F04', name: '到底哪里不行', from: 42, to: 64 },
  { id: 'F05', name: '只改了 5 行', from: 64, to: 82 },
  { id: 'F06', name: '闭环', from: 82, to: 98 },
  { id: 'F07', name: 'AI 说了谎', from: 98, to: 120 },
  { id: 'F08', name: '横评', from: 120, to: 133 },
  { id: 'F09', name: '阈值溯源', from: 133, to: 147 },
  { id: 'F10', name: '一键复现', from: 147, to: 160 },
  { id: 'F11', name: '边界', from: 160, to: 171 },
  { id: 'F12', name: '收束', from: 171, to: 180 },
];

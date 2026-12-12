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
  /**
   * 幕内时间缩放。同一组件从样片复用到整片时，幕变长了，内部节奏要整体拉慢，
   * 否则后段画面是死的。1 表示按组件原始节奏。
   */
  scale?: number;
};

const s = (
  id: string, name: string, from: number, to: number,
  intent: string, assets: string[], tech: string[], scale = 1
): SceneSpec => ({ id, name, from, to, intent, assets, tech, scale });

/**
 * 样片：28 秒 5 幕。
 * 每一幕对应参考片里的一个「叙事功能」，而不是随便凑时长。
 */
export const PILOT_SCENES: SceneSpec[] = [
  s(
    'S01', '问题', 0, 9,
    '一句话把问题砸下来：板子画完了，造得出来吗',
    ['board-full'],
    ['DOM/CSS', '图片缓推', '逐字入场'],
    2.25,
  ),
  s(
    'S02', '这是什么', 9, 21,
    '同一块板拆成铜/丝印/焊盘三层，说明工具看的是源文件不是截图',
    ['board-cu-top', 'board-cu-bottom', 'board-silk'],
    ['CSS 3D 透视', '三层视差分离', '标签依次亮'],
    2.0,
  ),
  s(
    'S03', '哪里不行（推近）', 21, 30,
    '从全板连续推到缺陷特写，把 0.31mm 这个数字钉在画面上',
    ['board-defects', 'zoom-silk'],
    ['锚点对齐的连续推近', '数值滚动', 'SVG 进度尺'],
    1.5,
  ),
  s(
    'S04', '哪里不行（判定）', 30, 38,
    '三条规则各自给结论，P0/P1/P2 计数从 0 滚上去',
    [],
    ['SVG 进度条', '数值 spring', '网格行入场'],
    1.6,
  ),
  s(
    'S05', '一条命令', 38, 49,
    '命令逐字打出来，退出码 1，然后切到引线标注的复杂镜头',
    ['board-defects'],
    ['终端逐字', '代码转场(硬切)', 'SVG 引线描边', '编号徽标'],
    1.375,
  ),
  s(
    'S06', '换一块板', 49, 60,
    '同一套检查换到别人的开源板上，改 2 行照样指出来',
    ['ext-iot', 'ext-iot-defects'],
    ['硬切对比', '植入/修复三态', '行入场', '数值对比'],
    1.83,
  ),
  s(
    'S07', '只改了五行', 60, 80,
    '把「改了 5 行」摊成一张可核对的表：规则 / 图元 id / 字段 / 母本 → 首版',
    [],
    ['DOM 表格', '行错峰入场', '总量对照数字'],
  ),
  s(
    'S08', '闭环', 80, 100,
    '同一块板三个版本各跑一遍：PASS → FAIL(5) → PASS，compare 判 IMPROVED',
    ['board-full', 'board-defects'],
    ['三态卡片', '进度条模拟运行', '数值对照'],
  ),
  s(
    'S09', 'AI 说了谎', 100, 122,
    '六条声明逐条比对：五条对不上、一条无法核实，最后 REFUSED',
    [],
    ['声明对照表', '红线批注', '大字结论'],
  ),
  s(
    'S10', '阈值溯源', 122, 140,
    '15 条规则按三档置信度分开摆：12 doc / 2 industry / 1 assumption',
    [],
    ['Counter 计数', '三档配色', '样例卡展开'],
  ),
  s(
    'S11', '换哪家模型都一样', 140, 156,
    '基线一行 + 四家实测一行行落下，P0 覆盖全 4/4',
    [],
    ['表格逐行', '基线高亮', '右对齐数值'],
  ),
  s(
    'S12', '复现与边界', 156, 180,
    '一条命令 + 四个数字 → 边界清单 → 片名收束',
    [],
    ['终端逐字', '计数', '清单', '收束卡'],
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
 * 上面这张表就是整片（3 分 00 秒 12 幕）—— 早期另有一张 FULL_SCENES 草表，
 * 逐幕补齐后两张已经合并，旧表删掉，避免"改了一处忘了另一处"。
 * 改时长只改 PILOT_SCENES 的 from/to，PILOT_DURATION_SEC 自动跟着走。
 */

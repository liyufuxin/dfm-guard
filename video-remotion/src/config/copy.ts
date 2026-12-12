/**
 * 全部文案 —— 改文案只改这里，Scene 组件里不出现中文硬编码。
 *
 * 所有数字都来自实跑输出（`node src/cli/index.mjs check examples/real-555-defects`），
 * 不是估的、也不是编的。改数字前先重跑命令。
 */

export const COPY = {
  /** 片名与角标 */
  brand: {
    name: 'dfm-guard',
    /** 报名名，和仓库名不是同一个，画面上要交代清楚 */
    campaign: 'BRIDGEGUARD · 嘉立创 EDA AI 生态热身赛',
  },

  s01: {
    kicker: '一 / 问题',
    /** 逐字入场的主标题，用「|」分段控制断行 */
    title: '板子画完了|造得出来吗',
    /** 标题下方的一行事实 */
    facts: [
      { k: '这块板', v: '40 × 25 mm' },
      { k: '图元记录', v: '9360 行' },
      { k: '问题', v: '5 处' },
    ],
    footnote: '不是猜的，是从 .epcb2 源文件里算出来的',
  },

  s02: {
    kicker: '二 / 源文件',
    title: '工具不看截图|看的是源文件',
    /** 三层分解：标签自下而上依次亮起 */
    layers: [
      { key: 'board-cu-top', label: '顶层铜', count: '425 段走线', tone: 'accent' },
      { key: 'board-cu-bottom', label: '底层铜', count: '16 个过孔', tone: 'info' },
      { key: 'board-silk', label: '丝印位号', count: '18 处文字', tone: 'dim' },
    ] as const,
    footnote: '同一块板，三层几何分别读出，各自独立判定',
  },

  s03: {
    kicker: '三 / 特写',
    title: '丝印压住了焊盘',
    /** 强调数值 */
    value: '0.31',
    unit: 'mm',
    /** 数值下面的依据 */
    basis: ['位号 C2', '压在焊盘 2 上'],
    /** 特写镜头的四角角标 */
    corner: '放大 6.4× · 视野 7mm',
    footnote: '开窗处丝印会被擦掉，或者留下一块白斑',
  },

  s04: {
    kicker: '四 / 判定',
    title: '三条规则|三个结论',
    rows: [
      { rule: 'DFM-S01', verdict: '丝印压焊盘', level: 'P0' },
      { rule: 'DFM-V02', verdict: '过孔环破环', level: 'P0' },
      { rule: 'DFM-W01', verdict: '走线过细', level: 'P0' },
    ],
    counts: [
      { k: 'P0', v: 3, note: '造不出来' },
      { k: 'P1', v: 1, note: '能做但会烫' },
      { k: 'P2', v: 1, note: '能做但难看' },
    ],
    footnote: '共 5 条，退出码 1',
  },

  s05: {
    kicker: '五 / 一条命令',
    /** 终端里逐字打出来的命令 */
    command: 'node src/cli/index.mjs check examples/real-555-defects',
    /** 终端输出行，null 表示空行，delay 是打字节奏用的相对权重 */
    output: [
      '  DFM 检查 · Bridgeguard 555 Breath LED',
      '  工艺 1oz · green 油 · 阻焊桥下限 0.1mm',
      '  结论 FAIL   P0=3 P1=1 P2=1   共 5 条',
    ],
    exitCode: '1',
    footnote: '不用装 EDA、不用联网，2.4 秒出结果',
    /** 复杂镜头：两条引线标注 */
    calls: [
      { n: '1', head: '做得出来但会破环', value: '0.018', unit: 'mm', basis: 'DFM-V02 · 过孔环宽' },
      { n: '2', head: '做得出来但难看', value: '0.31', unit: 'mm', basis: 'DFM-S01 · 丝印压焊盘' },
    ],
  },

  s06: {
    kicker: '六 / 换一块板',
    title: '不是我画的板|一样查得出来',
    /** 两块板的来源，必须点明，否则会被当成自己造的靶子 */
    prov: [
      { k: '板子来源', v: 'GitHub 开源工程 · MIT' },
      { k: '板子规格', v: '4 层 · 61 × 38 mm' },
      { k: '原作者遗留', v: '11 条' },
    ],
    /** 植入的两处 */
    edits: [
      { rule: 'DFM-W01', what: '走线 8mil → 3mil', at: '(24.38, 14.22)' },
      { rule: 'DFM-V02', what: '钻孔 8mil → 14mil', at: '(32.00, 18.29)' },
    ],
    /** compare 的真实输出 */
    compare: { from: 'FAIL(10)', to: 'FAIL(12)', verdict: 'REGRESSED', added: 2, removed: 0 },
    footnote: '改了 2 行，工具指出的就是这 2 行',
  },
} as const;

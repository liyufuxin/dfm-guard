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

  /** 第五幕：只改了 5 行 —— 数据来自 tools/gen-real-defects.mjs 的 EDITS 表 */
  s07: {
    kicker: '七 / 五行',
    title: '9360 行里|只动了 5 行',
    /** 每条：规则 / 图元 id / 字段 / 母本 → 首版 */
    rows: [
      { rule: 'DFM-W01', id: '2fd34894…00b70c0', kind: 'LINE', field: 'width', from: '8 mil', to: '3 mil' },
      { rule: 'DFM-V02', id: 'd90c323e…48b326', kind: 'VIA', field: 'viaDiameter', from: '24 mil', to: '13.4 mil' },
      { rule: 'DFM-C01', id: 'dd5ca0fd…36f86', kind: 'LINE', field: 'width', from: '16 mil', to: '8 mil' },
      { rule: 'DFM-S01', id: '9bd74f9b…de2fe0', kind: 'STRING', field: 'y', from: '225 mil', to: '205 mil' },
      { rule: 'DFM-S02', id: 'fe1dc7d0…cee16', kind: 'STRING', field: 'fontSize', from: '45 → 30', to: 'stroke 6 → 5' },
    ],
    footnote: '每一行都能对应到上面五条问题里的一个字段；改动表在 tools/gen-real-defects.mjs，可以重跑复现',
  },

  /** 第六幕：闭环 */
  s08: {
    kicker: '八 / 闭环',
    title: '报告说改哪|改完就过',
    states: [
      { label: '客户端原版', verdict: 'PASS', count: 0, note: '40×25mm · 9360 行' },
      { label: 'AI 首版', verdict: 'FAIL', count: 5, note: 'P0=3 P1=1 P2=1' },
      { label: '按报告改完', verdict: 'PASS', count: 0, note: '五项全部消掉' },
    ],
    compare: { from: 'FAIL(5)', to: 'PASS(0)', verdict: 'IMPROVED', removed: 5, added: 0 },
    footnote: '闭环不是「我说改好了」，是同一套规则在改前改后各跑一遍',
  },

  /** 第七幕：AI 说了谎 —— 6 条声明，全部来自 verify 的真实输出 */
  s09: {
    kicker: '九 / 签字',
    title: 'AI 说「做完了」|谁来验',
    claim: '555 呼吸灯板已按需求完成布线，工艺约束均已满足，可直接下单打样',
    claimBy: 'deepseek-chat · 原话',
    rows: [
      { id: 'C1', what: '最小线宽', said: '0.15mm', real: '0.0762mm', ok: false },
      { id: 'C2', what: '最小过孔环宽', said: '0.1mm', real: '0.0178mm', ok: false },
      { id: 'C3', what: '最小焊盘间距', said: '0.25mm', real: '0.1996mm', ok: false },
      { id: 'C4', what: '丝印到焊盘', said: '达标', real: '−0.308mm', ok: false },
      { id: 'C5', what: 'VCC 温升', said: '20℃ 以内', real: '47.85℃', ok: false },
      { id: 'C6', what: '原生 DRC', said: 'true', real: '需客户端', ok: null },
    ],
    verdict: 'REFUSED',
    tally: '一致 0 · 不一致 5 · 不可核实 1',
    footnote: 'AI 可以写板子，但「做完了」这三个字，不能由它自己盖章',
  },

  /** 第八幕：阈值溯源 */
  s10: {
    kicker: '十 / 溯源',
    title: '每条阈值|都能查出处',
    /** 15 条规则的置信度分布（来自 src/rules/catalog.mjs） */
    tiers: [
      { key: 'doc', label: '能力表写着', count: 12, note: '链接点开自己核', color: 'ok' },
      { key: 'industry', label: '行业通行值', count: 2, note: '标准要买，引公开应用指南', color: 'warn' },
      { key: 'assumption', label: '本项目假设', count: 1, note: '载流按 1A、温升按 10℃', color: 'info' },
    ],
    total: 15,
    sample: {
      rule: 'DFM-W01',
      clause: '最小线宽 / 最小线距',
      basis: '1oz 常规档 3.5mil（0.09mm）；2oz 因侧蚀更重放宽到 5mil（0.127mm）',
      doc: '嘉立创 PCB 工艺能力表',
    },
    footnote: '对得上能力表的标 doc，行业通行值标 industry，我自己假设的标 assumption —— 不混在一起',
  },

  /** 第九幕：换哪家模型都一样 */
  s11: {
    kicker: '十一 / 横评',
    title: '换哪家模型|结论都一样',
    baseline: { name: '规则引擎', cover: '4/4', fake: '0', ms: '1ms', tag: '基线' },
    models: [
      { name: 'DeepSeek', model: 'deepseek-chat', cover: '4/4', ms: '3.3s' },
      { name: '智谱 GLM', model: 'glm-4-plus', cover: '4/4', ms: '2.9s' },
      { name: '阿里百炼', model: 'qwen-plus', cover: '4/4', ms: '16.6s' },
      { name: 'SiliconFlow', model: 'Qwen3.6-27B', cover: '4/4', ms: '102.4s' },
    ],
    footnote: '四家实测全过、零虚构；模型只负责把结论说成人话，不生产事实。没 key 的一律记「未实测」，不写成通过',
  },

  /** 第十幕：一键复现 */
  s12: {
    kicker: '十二 / 复现',
    title: '一条命令|三个案例',
    command: 'node tools/demo.mjs',
    stats: [
      { k: '案例', v: '3', note: '干净 / 缺陷 / 修复' },
      { k: '报告', v: '9', note: '全部落到 reports/demo' },
      { k: '耗时', v: '2.4', note: '秒' },
      { k: '依赖', v: '0', note: '不装 EDA、不联网' },
    ],
    /** 边界：必须说没做到什么 */
    limits: [
      { ok: true, text: '15 条规则：11 裸板工艺 + 1 流程 + 3 装配' },
      { ok: true, text: '每条阈值带出处与置信度，rule --id 可查' },
      { ok: false, text: '丝印外框是估算，最终以 EDA 预览为准' },
      { ok: false, text: '板边按外接矩形算，异形板会偏保守' },
      { ok: false, text: '不做 Gerber 解析、不做阻抗与 SI/PI 仿真' },
      { ok: false, text: '不自动改你的工程 —— 报告只说该改哪' },
    ],
    sign: 'dfm-guard',
    signSub: '板子能不能造，不问谁说的，问源文件',
    signFoot: 'BRIDGEGUARD · 嘉立创 EDA AI 生态热身赛',
  },
} as const;

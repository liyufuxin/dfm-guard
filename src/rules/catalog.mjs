/**
 * 规则溯源目录（Rule Catalog）。
 *
 * 为什么单独一个文件：规则代码只负责"怎么算"，这个文件负责"凭什么这么算"。
 * 分开之后 CI 能强制检查一件事——**每条规则都必须有出处**，缺一条测试就红。
 * 这是本项目最不该让步的一条：阈值不能是"我觉得"。
 *
 * confidence 三档，不许模糊：
 *   doc      对得上公开文档的具体能力项（可点开链接核对）
 *   industry 行业通行值（标准文本需购买，只能引公开应用指南）
 *   assumption 本项目的假设值，不是工厂承诺（例如载流按多大电流算）
 */

const CFG = {
  jlcCapability: {
    title: '嘉立创 PCB 工艺能力表',
    url: 'https://www.jlc.com/portal/appointCapability.html',
    fetched: '2026-12-08',
  },
  jlcTech: {
    title: '嘉立创 PCB 生产工艺说明',
    url: 'https://www.jlc.com/portal/vtechnology.html',
    fetched: '2026-12-08',
  },
  jlcVia: {
    title: '嘉立创 过孔与孔金属化说明',
    url: 'http://jlc.com/portal/q6i48279.html',
    fetched: '2026-12-08',
  },
  lcedaFlow: {
    title: '嘉立创 EDA 专业版 设计流程（原理图→PCB 网表）',
    url: 'https://prodocs.lceda.cn/',
    fetched: '2026-12-08',
  },
  ipc2221: {
    title: 'IPC-2221 导体载流（公开公式形式，k=0.048 外层）',
    url: 'https://www.ipc.org/',
    fetched: null,
    note: '标准文本需购买；此处使用公开文献中反复出现的经验公式形式，不是逐条抄录',
  },
  ipc7525: {
    title: 'IPC-7525 钢网设计指南（面积比 ≥0.66）',
    url: 'https://www.ipc.org/',
    fetched: null,
    note: '标准文本需购买；0.66 为公开应用指南中被广泛引用的下限',
  },
  ipc7351: {
    title: 'IPC-7351 / 贴装基准点通行做法（Mark 1mm、距边 3.5mm）',
    url: 'https://www.ipc.org/',
    fetched: null,
    note: '贴装机视觉识别通行值，非某家工厂的强制规定',
  },
};

export const RULE_DOCS = {
  'DFM-W01': {
    basis: '线宽下限由铜厚与蚀刻能力共同决定：1oz 常规档 3.5mil(0.09mm)，2oz 因侧蚀更重放宽到 5mil(0.127mm)。',
    doc: CFG.jlcTech,
    clause: '最小线宽 / 最小线距',
    confidence: 'doc',
    thresholds: [{ key: 'minTrackWidth', label: '最小线宽', unit: 'mm' }],
  },
  'DFM-W02': {
    basis: '同层铜间距与线宽同源（同一套蚀刻能力），故取同一档位。焊盘↔焊盘另由 R01 阻焊桥规则负责，避免重复报。',
    doc: CFG.jlcTech,
    clause: '最小线宽 / 最小线距',
    confidence: 'doc',
    thresholds: [{ key: 'minTrackSpacing', label: '最小同层间距', unit: 'mm' }],
  },
  'DFM-V01': {
    basis: '过孔内径受钻头规格与孔金属化深镀能力限制，0.15mm 是常规工艺下限。',
    doc: CFG.jlcVia,
    clause: '最小过孔内径',
    confidence: 'doc',
    thresholds: [{ key: 'minViaHole', label: '最小过孔内径', unit: 'mm' }],
  },
  'DFM-V02': {
    basis: '环宽 = (外径 − 内径)/2。钻孔对位有公差，环宽不足会在对偏时破环，表现为"做出来是断线"。0.05mm 是常规下限。',
    doc: CFG.jlcVia,
    clause: '最小环宽',
    confidence: 'doc',
    thresholds: [{ key: 'minViaAnnulus', label: '最小环宽', unit: 'mm' }],
  },
  'DFM-V03': {
    basis: '过孔落在焊盘内（盘中孔）需要树脂塞孔 + 电镀填平，属加价工艺；不填平会吸锡、导致虚焊。',
    doc: CFG.jlcVia,
    clause: '盘中孔 / 树脂塞孔',
    confidence: 'doc',
    thresholds: [],
  },
  'DFM-R01': {
    basis: '阻焊桥是两焊盘之间那道油。桥太窄在显影时会被冲掉，露铜连锡。下限随油色（白/黑油更难做）与铜厚（2oz 侧蚀更重）取最严的一条。',
    doc: CFG.jlcCapability,
    clause: '阻焊桥最小宽度',
    confidence: 'doc',
    thresholds: [
      { key: 'maskBridgeMin', label: '阻焊桥下限（随油色/铜厚联动）', unit: 'mm', derive: 'maskBridge' },
      { key: 'minPadGap', label: '焊盘间距下限（同值）', unit: 'mm', derive: 'maskBridge' },
    ],
  },
  'DFM-S01': {
    basis: '丝印压到露铜焊盘上会被阻焊工序擦掉或留白斑，成品既不好看也查不了位号。0.15mm 为常规避让距离。',
    doc: CFG.jlcCapability,
    clause: '丝印到焊盘间距',
    confidence: 'doc',
    thresholds: [{ key: 'silkToPad', label: '丝印到焊盘', unit: 'mm' }],
  },
  'DFM-S02': {
    basis: '字高/线宽低于下限时，丝印糊成一团，成品认不出位号。1.0mm 字高 / 0.15mm 线宽是常规可辨识下限。',
    doc: CFG.jlcCapability,
    clause: '丝印最小字高 / 线宽',
    confidence: 'doc',
    thresholds: [
      { key: 'minSilkFontSize', label: '最小字高', unit: 'mm' },
      { key: 'minSilkStroke', label: '最小丝印线宽', unit: 'mm' },
    ],
  },
  'DFM-P01': {
    basis: '孤铜（没连到任何网络的铜岛）在蚀刻后可能脱落，或在装配时成为浮空天线。判定用连通性，不用面积阈值。',
    doc: CFG.jlcTech,
    clause: '铺铜孤岛',
    confidence: 'doc',
    thresholds: [],
  },
  'DFM-C01': {
    basis: '线宽按电流算：IPC-2221 外层公式反解。允许温升与假设电流是本项目的**假设值**，不是工厂承诺——所以报告里始终把它标成 assumption。',
    doc: CFG.ipc2221,
    clause: '导体载流 / 温升',
    confidence: 'assumption',
    thresholds: [
      { key: 'powerNetCurrent', label: '按多大电流校验', unit: 'A' },
      { key: 'tempRise', label: '允许温升', unit: '°C' },
      { key: 'requiredWidth', label: '按上述电流/温升/铜厚推导的最小线宽', unit: 'mm', derive: 'requiredWidth' },
    ],
  },
  'DFM-N01': {
    basis: 'PCB 与原理图必须对得上：位号找不到、网表没导入，都会导致"板子画得挺好看但连不通"。这条查的是流程，不是几何。',
    doc: CFG.lcedaFlow,
    clause: '从原理图导入变更 / 网表',
    confidence: 'doc',
    thresholds: [],
  },
  'DFM-E01': {
    basis: '铜到铣边留 0.2mm，避免铣边公差把铜切掉露基材。拼板 V 割处要 0.4mm。',
    doc: CFG.jlcCapability,
    clause: '铜到板边距离',
    confidence: 'doc',
    thresholds: [{ key: 'copperToEdge', label: '铜到板边', unit: 'mm' }],
  },
  'DFM-A01': {
    basis:
      '贴装机靠 Mark 点对位。单板贴装可以省（厂家用自己的工具孔/板边定位），所以「没有 Mark」不报，只校验已放 Mark 的直径与距边；拼板贴装则要求 ≥3 个、对角分布，其中一个偏移打破对称以防镜像放反。',
    doc: CFG.ipc7351,
    clause: '基准点（Fiducial）',
    confidence: 'industry',
    thresholds: [
      { key: 'markDia', label: 'Mark 直径', unit: 'mm' },
      { key: 'markToEdge', label: 'Mark 到板边', unit: 'mm' },
      { key: 'minMarks', label: '建议 Mark 数量', unit: '个' },
    ],
  },
  'DFM-A02': {
    basis: '器件焊盘群离板边太近，分板（V 割/邮票孔）时应力会崩边、拉裂焊点。单板 0.5mm，拼板 V 割边需 3mm。',
    doc: CFG.jlcCapability,
    clause: '拼板 / 器件到板边',
    confidence: 'doc',
    thresholds: [{ key: 'componentToEdge', label: '器件焊盘到板边', unit: 'mm' }],
  },
  'DFM-A03': {
    basis: '钢网开窗面积比 = 开窗面积 /（孔壁周长 × 钢网厚度）。低于 0.66 时锡膏脱模不干净，表现为少锡/虚焊——这是"画得出但贴不出"最典型的一条。',
    doc: CFG.ipc7525,
    clause: '面积比（Area Ratio）',
    confidence: 'industry',
    thresholds: [
      { key: 'stencilThickness', label: '钢网厚度', unit: 'mm' },
      { key: 'minAreaRatio', label: '面积比下限', unit: 'ratio' },
    ],
  },
};

/** 目录里出现、但代码里不存在的规则 id（CI 用来抓"文档漂移"） */
export const DOC_IDS = Object.keys(RULE_DOCS);

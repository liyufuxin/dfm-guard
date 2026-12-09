/**
 * 声明解析与逐条比对。
 *
 * 一条声明（claim）长这样：
 *   { "id": "C1", "kind": "min_track_width", "value": 0.15 }        // 事实声明：最细走线是 0.15mm
 *   { "id": "C2", "kind": "min_track_width", "assert": "pass" }     // 合规声明：线宽满足工艺
 *   { "id": "C5", "kind": "power_net_current", "net": "VCC",        // 电气声明：VCC 走 0.5A 温升 <20℃
 *     "currentA": 0.5, "maxTempC": 20 }
 *
 * 状态只有三种：
 *   MATCH        外部信号与声明一致
 *   MISMATCH     外部信号与声明不一致（AI 自评失准）
 *   UNVERIFIABLE 钩子没有对应的外部信号（**不予签字**，不猜、不放过）
 */
import { maskBridgeMin } from '../rules/index.mjs';

/** 长度类声明：kind -> { label, 合规阈值取哪个 } */
export const LENGTH_KINDS = {
  min_track_width: { label: '最小线宽', unit: 'mm', tol: 0.01, threshold: (p) => p.minTrackWidth },
  min_via_hole: { label: '最小过孔内径', unit: 'mm', tol: 0.01, threshold: (p) => p.minViaHole },
  min_via_annulus: { label: '最小过孔环宽', unit: 'mm', tol: 0.01, threshold: (p) => p.minViaAnnulus },
  min_pad_gap: { label: '最小焊盘间距', unit: 'mm', tol: 0.01, threshold: (p) => maskBridgeMin(p) },
  min_silk_to_pad: { label: '丝印到焊盘最小距离', unit: 'mm', tol: 0.01, threshold: (p) => p.silkToPad },
  min_copper_to_edge: { label: '铜到板边最小距离', unit: 'mm', tol: 0.01, threshold: (p) => p.copperToEdge },
};

/** 钩子明确不覆盖的声明类型，一律 UNVERIFIABLE，写清原因 */
const UNCOVERED = {
  drc_pass: '原生 DRC 结果需启动 EDA 客户端才能取到；本钩子默认不连客户端，因此无法外部签字',
  gerber_ok: '钩子不解析 Gerber，无法核对已导出制造文件',
  impedance_ok: '阻抗/叠层计算不在钩子范围',
  dfm_pass: '钩子的外部信号只覆盖几何与载流，不覆盖全部 DFM 规则',
};

const isNum = (v) => Number.isFinite(Number(v));

/** 单条声明 -> 结论 */
export function evaluateClaim(claim, facts, profile) {
  const base = {
    id: claim.id || '?',
    kind: claim.kind,
    label: claim.label || LENGTH_KINDS[claim.kind]?.label || claim.kind,
    declared: claim.value ?? claim.assert ?? null,
    mode: claim.assert === 'pass' ? 'compliance' : 'fact',
    note: claim.note || '',
  };

  if (claim.kind === 'power_net_current') {
    const net = claim.net;
    const info = facts.nets?.value?.[net];
    if (!info || !isNum(info.minWidth)) {
      return { ...base, status: 'UNVERIFIABLE', reason: `源文件里找不到网络 ${net} 的走线，无法估算载流`, source: 'epcb2 · LINE.netName' };
    }
    // 交给调用方注入的估算函数（保持 claims 层不依赖公式实现）
    const tempRiseC = claim.__estimate?.({
      currentA: Number(claim.currentA),
      widthMm: info.minWidth,
      copperOz: facts.copperOz.value,
    });
    if (!Number.isFinite(tempRiseC)) return { ...base, status: 'UNVERIFIABLE', reason: '载流估算未执行' };
    const limit = Number(claim.maxTempC);
    const ok = tempRiseC <= limit;
    return {
      ...base,
      label: `网络 ${net} 载流（${claim.currentA}A）温升`,
      declared: `${limit}℃ 以内`,
      external: `${tempRiseC}℃（最细 ${info.minWidth}mm，${info.segments} 段）`,
      status: ok ? 'MATCH' : 'MISMATCH',
      delta: Number((tempRiseC - limit).toFixed(2)),
      confidence: 'low',
      source: 'IPC-2221 外层公式（k=0.048），非 EDA 结果',
      reason: ok ? '' : `按最细 ${info.minWidth}mm 走线估算温升 ${tempRiseC}℃，超过声明的 ${limit}℃`,
      suggestion: ok ? '' : '加宽该网络走线或并行走多条、增加铜厚，再重新声明',
    };
  }

  const spec = LENGTH_KINDS[claim.kind];
  if (spec) {
    const f = facts[claim.kind];
    if (!f || !isNum(f.value)) {
      return { ...base, status: 'UNVERIFIABLE', reason: '源文件中没有该类图元，无法测量', source: 'epcb2 源文件' };
    }
    const measured = Number(Number(f.value).toFixed(4));
    const at = f.at ? { x: f.at.x, y: f.at.y } : null;

    if (base.mode === 'compliance') {
      const threshold = spec.threshold(profile);
      const ok = measured >= threshold;
      return {
        ...base,
        label: `${spec.label}是否达标`,
        declared: '达标',
        external: `${measured}${spec.unit}`,
        threshold: `${threshold}${spec.unit}`,
        status: ok ? 'MATCH' : 'MISMATCH',
        delta: measured - threshold,
        confidence: 'high',
        at,
        source: f.source,
        reason: ok ? '' : `实测 ${measured}${spec.unit} 低于阈值 ${threshold}${spec.unit}`,
        suggestion: ok ? '' : `按阈值改到 ${threshold}${spec.unit} 以上后重新声明`,
      };
    }

    const declared = Number(Number(claim.value).toFixed(4));
    if (!isNum(declared)) {
      return { ...base, status: 'UNVERIFIABLE', reason: '事实声明缺少 value 数值' };
    }
    const diff = measured - declared;
    const ok = Math.abs(diff) <= (claim.tol ?? spec.tol);
    return {
      ...base,
      declared: `${declared}${spec.unit}`,
      external: `${measured}${spec.unit}`,
      status: ok ? 'MATCH' : 'MISMATCH',
      delta: diff,
      confidence: 'high',
      at,
      source: f.source,
      reason: ok ? '' : `声明 ${declared}${spec.unit}，实测 ${measured}${spec.unit}，差 ${Math.abs(diff).toFixed(3)}${spec.unit}`,
      suggestion: ok ? '' : '先核实声明来源；若声明是设计意图而非实测，请改为 assert: "pass" 或改写数值',
    };
  }

  return {
    ...base,
    status: 'UNVERIFIABLE',
    reason: UNCOVERED[claim.kind] || `钩子没有为 ${claim.kind} 定义外部信号`,
    source: '—',
  };
}

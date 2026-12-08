/**
 * DFM 规则集（v1，几何类先行）。
 * 每条规则签名统一：check(model, profile) -> Finding[]
 * severity: P0 做不出来/必然加价 · P1 大概率降级 · P2 提示
 * evidence: 'spec' 来自嘉立创公开工艺文档 · 'heuristic' 工程经验
 */
export const DEFAULT_PROFILE = {
  name: 'standard',
  copperOz: 1,
  solderMask: 'green',
  minTrackWidth: 0.09, // mm，3.5mil，官方客服答复的 FR4 多层常规档
  minTrackSpacing: 0.09,
  minViaHole: 0.15,
  minViaDia: 0.25,
  minViaAnnulus: 0.05,
};

const round = (n) => Math.round(n * 1000) / 1000;

export const rules = [
  {
    id: 'DFM-W01',
    severity: 'P0',
    evidence: 'spec',
    title: '最小线宽',
    ref: 'https://www.jlc.com/portal/vtechnology.html',
    check(model, profile) {
      const out = [];
      for (const t of model.tracks) {
        if (!Number.isFinite(t.width)) continue;
        if (t.width < profile.minTrackWidth) {
          out.push({
            ruleId: 'DFM-W01',
            severity: 'P0',
            evidence: 'spec',
            layer: t.layer,
            location: { x: round(t.x1), y: round(t.y1), unit: 'mm' },
            measured: { value: t.width, unit: 'mm' },
            threshold: { min: profile.minTrackWidth, unit: 'mm', profile: profile.name },
            message: `走线宽度 ${t.width}mm 低于常规档 ${profile.minTrackWidth}mm`,
            suggestion: `该段加宽至 ${profile.minTrackWidth}mm 以上（推荐 0.15mm），或改走内层`,
            ref: this.ref,
          });
        }
      }
      return out;
    },
  },
  {
    id: 'DFM-V01',
    severity: 'P0',
    evidence: 'spec',
    title: '过孔内径下限',
    ref: 'http://jlc.com/portal/q6i48279.html',
    check(model, profile) {
      const out = [];
      for (const v of model.vias) {
        if (v.hole < profile.minViaHole) {
          out.push({
            ruleId: 'DFM-V01',
            severity: 'P0',
            evidence: 'spec',
            layer: 'VIA',
            location: { x: round(v.x), y: round(v.y), unit: 'mm' },
            measured: { value: v.hole, unit: 'mm' },
            threshold: { min: profile.minViaHole, unit: 'mm', profile: profile.name },
            message: `过孔内径 ${v.hole}mm 小于工艺下限 ${profile.minViaHole}mm`,
            suggestion: '内径放大到 0.15mm 以上，或改用盘中孔工艺',
            ref: this.ref,
          });
        }
      }
      return out;
    },
  },
  {
    id: 'DFM-V02',
    severity: 'P0',
    evidence: 'spec',
    title: '过孔环宽',
    ref: 'http://jlc.com/portal/q6i48279.html',
    check(model, profile) {
      const out = [];
      for (const v of model.vias) {
        if (!Number.isFinite(v.annulus)) continue;
        if (v.annulus < profile.minViaAnnulus) {
          out.push({
            ruleId: 'DFM-V02',
            severity: 'P0',
            evidence: 'spec',
            layer: 'VIA',
            location: { x: round(v.x), y: round(v.y), unit: 'mm' },
            measured: { value: round(v.annulus), unit: 'mm' },
            threshold: { min: profile.minViaAnnulus, unit: 'mm', profile: profile.name },
            message: `过孔环宽仅 ${round(v.annulus)}mm（外径 ${v.dia} / 内径 ${v.hole}），钻孔对位公差一偏就破环`,
            suggestion: `外径至少放大到 ${round(v.hole + 2 * profile.minViaAnnulus)}mm`,
            ref: this.ref,
          });
        }
      }
      return out;
    },
  },
];

export function runRules(model, profile = DEFAULT_PROFILE) {
  const findings = [];
  for (const rule of rules) findings.push(...rule.check(model, profile));
  const count = { P0: 0, P1: 0, P2: 0 };
  for (const f of findings) count[f.severity] = (count[f.severity] || 0) + 1;
  return {
    profile,
    findings: findings.sort(
      (a, b) => a.severity.localeCompare(b.severity) || a.ruleId.localeCompare(b.ruleId)
    ),
    summary: { ...count, total: findings.length, verdict: count.P0 > 0 ? 'FAIL' : 'PASS' },
  };
}

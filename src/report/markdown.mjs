/**
 * 把 JSON 报告渲染成人类可读的 Markdown。
 * 面向两类读者：一是直接贴给同事/论坛，二是喂给 AI 做二次解读（结构稳定，利于模型引用坐标与数值）。
 */
const SEV_LABEL = { P0: 'P0 做不出来 / 必被加价', P1: 'P1 大概率降级', P2: 'P2 提示' };

export function renderMarkdown(report) {
  const { project, process, summary, findings } = report;
  const lines = [];
  lines.push(`# DFM 检查报告 · ${project.name}`);
  lines.push('');
  lines.push(
    `- PCB：\`${project.pcb}\`（${project.pcbCount} 块板 / ${(project.byteLength / 1024).toFixed(1)} KB 源文件）`
  );
  lines.push(
    `- 工艺：${process.copperOz}oz 铜厚 · ${process.solderMask} 阻焊 · 阻焊桥下限 ${process.maskBridgeMin}mm · 线宽下限 ${process.minTrackWidth}mm`
  );
  lines.push(`- 结论：**${summary.verdict}** —— P0 ${summary.P0} / P1 ${summary.P1} / P2 ${summary.P2}`);
  lines.push('');

  if (!findings.length) {
    lines.push('未发现该工艺档位下的可制造性风险。');
    lines.push('');
    return lines.join('\n');
  }

  // 按级别分组，P0 在最前
  for (const sev of ['P0', 'P1', 'P2']) {
    const group = findings.filter((f) => f.severity === sev);
    if (!group.length) continue;
    lines.push(`## ${SEV_LABEL[sev]}（${group.length}）`);
    lines.push('');
    lines.push('| 规则 | 位置 (mm) | 实测 | 阈值 | 说明 |');
    lines.push('|---|---|---|---|---|');
    for (const f of group) {
      const where = `${f.location.x}, ${f.location.y}${f.layer ? ` · ${f.layer}` : ''}`;
      lines.push(
        `| \`${f.ruleId}\` | ${where} | ${f.measured.value}${f.measured.unit} | ≥ ${f.threshold.min}${f.threshold.unit} | ${f.message} |`
      );
    }
    lines.push('');
  }

  lines.push('## 整改建议');
  lines.push('');
  const seen = new Set();
  for (const f of findings) {
    const key = `${f.ruleId}:${f.suggestion}`;
    if (seen.has(key)) continue;
    seen.add(key);
    lines.push(`- \`${f.ruleId}\`：${f.suggestion}`);
  }
  lines.push('');

  if (findings.some((f) => f.evidence === 'heuristic')) {
    lines.push(
      '> 标注 `heuristic` 的条目为几何估算（如文字外框按 0.62×字号），用于提示，最终以 EDA 预览与厂家确认为准。'
    );
    lines.push('');
  }

  if (findings.some((f) => f.evidence === 'process')) {
    lines.push(
      '> 标注 `process` 的条目不是工艺能力问题，而是**设计流程**问题：板子没有原理图来源时，网表与封装一致性无从核对，改版必然返工。'
    );
    lines.push('');
  }

  lines.push('## 依据');
  lines.push('');
  const refs = [...new Set(findings.map((f) => f.ref))];
  for (const r of refs) lines.push(`- ${r}`);
  lines.push('');

  // 提单备注：把 P0 压成一段可以直接贴进打样备注/邮件的话。
  // 只搬报告里已有的坐标与数值，不额外加判断。
  const p0 = findings.filter((f) => f.severity === 'P0');
  if (p0.length) {
    lines.push('## 给板厂的备注（可复制）');
    lines.push('');
    lines.push('```text');
    lines.push(`工程：${project.name} / ${project.pcb}`);
    lines.push(`工艺：${process.copperOz}oz · ${process.solderMask} 阻焊`);
    lines.push(`自查结论：${summary.P0} 处已知超能力项，打样前请确认下列位置是否接受或需加价：`);
    for (const f of p0) {
      lines.push(
        `- ${f.ruleId} @ (${f.location.x}, ${f.location.y})mm${f.layer ? ` ${f.layer}` : ''}：${f.measured.value}${f.measured.unit}（下限 ${f.threshold.min}${f.threshold.unit}）`
      );
    }
    lines.push('');
    lines.push('以上由 dfm-guard 离线自查得出，非厂家报价依据，最终以工程审核为准。');
    lines.push('```');
    lines.push('');
  }

  return lines.join('\n');
}

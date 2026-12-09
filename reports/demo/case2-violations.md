# DFM 检查报告 · case2-violations

- PCB：`PCB1`（1 块板 / 7.4 KB 源文件）
- 工艺：1oz 铜厚 · green 阻焊 · 阻焊桥下限 0.1mm · 线宽下限 0.09mm
- 结论：**FAIL** —— P0 3 / P1 0 / P2 0

## P0 做不出来 / 必被加价（3）

| 规则 | 位置 (mm) | 实测 | 阈值 | 说明 |
|---|---|---|---|---|
| `DFM-S01` | 13.205, 20 · TOP_SILK | 0mm | ≥ 0.15mm | 丝印「TP1」压住焊盘 1，开窗处丝印会被擦除或残留成白斑 |
| `DFM-V02` | 44, 30 · VIA | 0.02mm | ≥ 0.05mm | 过孔环宽仅 0.02mm（外径 0.34 / 内径 0.3），钻孔对位一偏就破环 |
| `DFM-W01` | 44, 26 · TOP | 0.076mm | ≥ 0.09mm | 走线宽度 0.076mm 低于 standard 档下限 0.09mm |

## 整改建议

- `DFM-S01`：把丝印移出焊盘 0.15mm 以上；位号优先放到器件外侧
- `DFM-V02`：外径至少放大到 0.4mm
- `DFM-W01`：该段加宽至 0.09mm 以上（推荐 0.15mm），或改走内层

> 标注 `heuristic` 的条目为几何估算（如文字外框按 0.62×字号），用于提示，最终以 EDA 预览与厂家确认为准。

## 依据

- https://www.jlc.com/portal/appointCapability.html
- http://jlc.com/portal/q6i48279.html
- https://www.jlc.com/portal/vtechnology.html


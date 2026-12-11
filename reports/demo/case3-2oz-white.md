# DFM 检查报告 · case2-violations

- PCB：`PCB1`（1 块板 / 7.9 KB 源文件）
- 工艺：2oz 铜厚 · white 阻焊 · 阻焊桥下限 0.2mm · 线宽下限 0.127mm
- 结论：**FAIL** —— P0 5 / P1 0 / P2 0

## P0 做不出来 / 必被加价（5）

| 规则 | 位置 (mm) | 实测 | 阈值 | 说明 |
|---|---|---|---|---|
| `DFM-R01` | 48.34, 20 · TOP | 0.18mm | ≥ 0.2mm | 焊盘 5(SIG) 与 6(GND) 间距 0.18mm，低于 white 油 / 2oz 的阻焊桥下限 0.2mm |
| `DFM-S01` | 13.205, 20 · TOP_SILK | 0mm | ≥ 0.15mm | 丝印「TP1」压住焊盘 1，开窗处丝印会被擦除或残留成白斑 |
| `DFM-V02` | 44, 30 · VIA | 0.02mm | ≥ 0.05mm | 过孔环宽仅 0.02mm（外径 0.34 / 内径 0.3），钻孔对位一偏就破环 |
| `DFM-W01` | 44, 26 · TOP | 0.076mm | ≥ 0.127mm | 走线宽度 0.076mm 低于 2oz-white 档下限 0.127mm |
| `DFM-W02` | 6, 10.155 · TOP | 0.06mm | ≥ 0.127mm | 走线(SIG, 0.25mm) 与 走线(SIG2, 0.25mm) 同层铜间距 0.06mm，低于 2oz-white 档下限 0.127mm |

## 整改建议

- `DFM-R01`：拉开焊盘或缩小焊盘；也可改回 1oz + 绿油，或申请阻焊桥加严工艺
- `DFM-S01`：把丝印移出焊盘 0.15mm 以上；位号优先放到器件外侧
- `DFM-V02`：外径至少放大到 0.4mm
- `DFM-W01`：该段加宽至 0.127mm 以上（推荐 0.15mm），或改走内层
- `DFM-W02`：拉开到 0.127mm 以上；密集区可改走内层、或把其中一段并到同网络

> 标注 `heuristic` 的条目为几何估算（如文字外框按 0.62×字号），用于提示，最终以 EDA 预览与厂家确认为准。

## 依据

- https://www.jlc.com/portal/appointCapability.html
- http://jlc.com/portal/q6i48279.html
- https://www.jlc.com/portal/vtechnology.html

## 给板厂的备注（可复制）

```text
工程：case2-violations / PCB1
工艺：2oz · white 阻焊
自查结论：5 处已知超能力项，打样前请确认下列位置是否接受或需加价：
- DFM-R01 @ (48.34, 20)mm TOP：0.18mm（下限 0.2mm）
- DFM-S01 @ (13.205, 20)mm TOP_SILK：0mm（下限 0.15mm）
- DFM-V02 @ (44, 30)mm VIA：0.02mm（下限 0.05mm）
- DFM-W01 @ (44, 26)mm TOP：0.076mm（下限 0.127mm）
- DFM-W02 @ (6, 10.155)mm TOP：0.06mm（下限 0.127mm）

以上由 dfm-guard 离线自查得出，非厂家报价依据，最终以工程审核为准。
```


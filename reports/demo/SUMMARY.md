# DFM Guard 演示结果

生成时间：2026-12-11T05:20:13.686Z

| 场景 | 结论 | P0 | 命中规则 | 退出码 |
|---|---|---|---|---|
| case1-clean | PASS | 0 | — | 0 |
| case2-violations | FAIL | 4 | DFM-S01, DFM-V02, DFM-W01, DFM-W02 | 1 |
| case3-2oz-white | FAIL | 5 | DFM-R01, DFM-S01, DFM-V02, DFM-W01, DFM-W02 | 1 |

## 外部验证钩子：声明 vs 外部信号

| 场景 | 决策 | 声明 | 不一致 | 不可核实 | 独立 DFM | 退出码 |
|---|---|---|---|---|---|---|
| verify-overclaim | **REFUSED** | 6 | 5 | 1 | P0=4 FAIL | 1 |
| verify-honest | **NOT_SIGNED** | 5 | 0 | 1 | — | 3 |
| verify-honest-allow | **SIGNED_WITH_GAPS** | 5 | 0 | 1 | P0=4 FAIL | 0 |

## 版本对比：改完是修好了还是弄坏了

| 场景 | 判定 | 新增 | 新增P0 | 消失 | 回归 | 退出码 |
|---|---|---|---|---|---|---|
| cmp-board-to-defects | **REGRESSED** | 5 | 3 | 0 | 是 | 1 |
| cmp-defects-to-fixed | **IMPROVED** | 0 | 0 | 5 | 否 | 0 |
| cmp-1oz-to-2oz | **REGRESSED** | 4 | 4 | 1 | 是 | 1 |

## 规则溯源：阈值凭什么这么定

| 查询 | 规则 | 阈值 | 出处 | 置信度 |
|---|---|---|---|---|
| rule-r01-2oz-white | `DFM-R01` | 阻焊桥下限（随油色/铜厚联动）=0.2mm · 焊盘间距下限（同值）=0.2mm | 嘉立创 PCB 工艺能力表 | doc |

详细报告见同目录下的 `.md`（人读）与 `.json`（机读）。

> 退出码约定：`0` 无 P0 / 无回归 · `1` 有 P0 或引入新 P0 · `2` 用法或读取错误 · `3` 规则查询未命中。

## 场景说明

### case1-clean

干净板 · 期望 PASS

### case2-violations

三类违规 · 期望 FAIL 且精确命中

### case3-2oz-white

同一块板换 2oz + 白油 · 期望新增阻焊桥风险

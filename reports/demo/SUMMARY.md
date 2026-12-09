# DFM Guard 演示结果

生成时间：2026-12-09T14:57:36.449Z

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

详细报告见同目录下的 `.md`（人读）与 `.json`（机读）。

> 退出码约定：`0` 无 P0 / `1` 有 P0 / `2` 用法或读取错误。

## 场景说明

### case1-clean

干净板 · 期望 PASS

### case2-violations

三类违规 · 期望 FAIL 且精确命中

### case3-2oz-white

同一块板换 2oz + 白油 · 期望新增阻焊桥风险

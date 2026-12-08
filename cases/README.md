# 可运行测试案例

三个案例全部自建，不含第三方版权工程。评委 clone 后无需打板、无需硬件即可复现。

## case1 · 干净板（期望 PASS）

- **工程**：`case1-clean/board.eprj3` —— 60×40mm 双层板，全部参数在常规档内
- **命令**：
  ```bash
  npx dfm-guard check --project ./cases/case1-clean/board.eprj3
  ```
- **预期**：
  - `summary.verdict = "PASS"`，`summary.P0 = 0`
  - 允许存在 P1/P2（丝印字高、器件距板边等提示类），但不得有 P0
  - 退出码 `0`
- **验证点**：证明工具不会为了"显得有用"而误报。

## case2 · 三类违规（期望精确命中）

- **工程**：`case2-violations/board.eprj3` —— case1 基础上埋三类违规
  | 埋点 | 位置（mm） | 参数 | 期望命中规则 |
  |---|---|---|---|
  | 细线 | 约 (24.0, 18.0) | 走线宽 0.076mm | `DFM-W01` P0 |
  | 破环过孔 | 约 (33.5, 12.0) | 内径 0.3 / 外径 0.34 → 环宽 0.02mm | `DFM-V02` P0 |
  | 丝印压焊盘 | 约 (41.0, 27.5) | 字符到露铜焊盘 0.08mm | `DFM-S01` P0 |
- **命令**：
  ```bash
  npx dfm-guard check --project ./cases/case2-violations/board.eprj3
  ```
- **预期**：
  - `summary.P0 = 3`，且 `ruleId` 集合恰为 `{DFM-W01, DFM-V02, DFM-S01}`
  - 每条坐标与上表误差 < 0.1mm
  - 退出码 `1`
  - `findings[*].ref` 非空（每条都能追到工艺依据）
- **验证点**：不漏报、不误报、坐标准确——这是工具是否可信的分界线。

## case3 · 参数化改版（期望规则联动）

- **工程**：复用 case2 的工程
- **命令**：
  ```bash
  npx dfm-guard check --project ./cases/case2-violations/board.eprj3 \
    --copper 2oz --process economy --solder-mask white
  ```
- **预期**：
  - `summary.P0 = 5`：在 case2 的 3 条之上新增
    - `DFM-R01`：2oz 下焊盘间距 0.18mm < 0.20mm
    - `DFM-R01`：白油下焊盘间距 0.12mm < 0.13mm（or 合并说明）
  - `process` 字段回显 `copperOz: 2, solderMask: "white"`
  - 退出码 `1`
- **验证点**：证明风险结论随工艺约束变化，而不是写死的常量。

## 一键复现

```bash
npm install
npm run case:all     # 依次跑三个案例，比对 cases/expected/*.snapshot.json
```

CI 会在每次 push 时跑一遍（`.github/workflows/ci.yml`），快照不一致即失败。

## 新增案例的规矩

新增案例必须同时提供：工程文件、`expected/` 快照、一段说明"为什么这个案例值得存在"。只加工程不加预期的不算案例。

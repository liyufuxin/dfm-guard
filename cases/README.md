# 可运行测试案例

三个案例全部自建，不含第三方版权工程。评委 clone 后无需打板、无需硬件即可复现。

## case1 · 干净板（期望 PASS）

- **工程**：`case1-clean/` —— 由真实 EDA 输出生成，仅把两处埋点参数改为合规值
- **命令**：
  ```bash
  node src/cli/index.mjs check cases/case1-clean
  ```
- **实测结果**：`PASS`，`P0=0`，退出码 `0`
- **验证点**：证明工具不会为了"显得有用"而误报。

## case2 · 三类违规（期望精确命中）

- **工程**：`case2-violations/` —— 真实 EDA 输出，保留三处埋点
  | 埋点 | 位置（mm） | 参数 | 期望命中规则 | 实测 |
  |---|---|---|---|---|
  | 细线 | (10, 26) | 走线宽 0.076mm | `DFM-W01` P0 | ✅ 坐标一致 |
  | 破环过孔 | (24, 34) | 内径 0.3 / 外径 0.34 → 环宽 0.02mm | `DFM-V02` P0 | ✅ 坐标一致 |
  | 丝印压焊盘 | — | 未生成 | `DFM-S01` P0 | ⬜ 待 W3 实现 |
- **命令**：
  ```bash
  node src/cli/index.mjs check cases/case2-violations
  ```
- **实测结果**：`FAIL`，`P0=2`，退出码 `1`，命中规则恰为 `{DFM-W01, DFM-V02}`
- **验证点**：不漏报、不误报、坐标准确——这是工具是否可信的分界线。

## case3 · 参数化改版（期望规则联动）

- **工程**：复用 `case2-violations/`
- **目标**：`--copper 2oz --solder-mask white --process economy` 下 P0 由 2 条增至 4 条（新增 `DFM-R01` 阻焊桥两条）
- **状态**：⬜ **待实现**——CLI 的工艺档位参数尚未接上（W3 完成 `DFM-R01` 后一并做）

## 一键复现

```bash
npm install
npm run case:all     # 依次跑三个案例，比对 cases/expected/*.snapshot.json
```

CI 会在每次 push 时跑一遍（`.github/workflows/ci.yml`），快照不一致即失败。

## 新增案例的规矩

新增案例必须同时提供：工程文件、`expected/` 快照、一段说明"为什么这个案例值得存在"。只加工程不加预期的不算案例。

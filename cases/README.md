# 可运行测试案例

三个案例全部自建，不含第三方版权工程。**零依赖复现**：只需 Node 18+，不需要安装 EDA 客户端、不需要 `npm install`、不需要打板。

案例工程由 [`tools/gen-cases.mjs`](../tools/gen-cases.mjs) 纯文本生成（源文件单位 mil，脚本入参用 mm）。这样做的原因：
1. 违规点是**可读的 diff**，评审不必猜"哪里被改坏了"；
2. 可以在 CI 里重跑生成 + 断言，不依赖任何 GUI；
3. 两块板（clean / violations）几何完全同源，只有埋点开关不同。

> **如果要看"不是手搓的"案例，先看 [`examples/real-555-defects`](../examples/real-555-defects)。**
> 那块板由嘉立创 EDA 客户端自己画出（9359 行、18 器件、425 段走线），
> 只改 5 个数字就变成不合格板，改回去又 PASS——证据见 [`docs/16`](../docs/16_真实工程缺陷案例.md)。
> 本节的三块板是**刻意做小**的，用来在 CI 里锁死规则的精确命中，不承担"真实感"。

```bash
node tools/gen-cases.mjs          # 重新生成案例工程
node --test test/*.test.mjs       # 11 条单测 + 三案例断言
```

## case1 · 干净板（PASS）

- **工程**：`case1-clean/` —— 60×40mm 双层板，2 个直插焊盘、4 个贴片焊盘、5 段走线、2 个过孔、1 块 GND 覆铜、2 处丝印
- **命令**：
  ```bash
  node src/cli/index.mjs check cases/case1-clean
  ```
- **实测结果**：`PASS`，`P0=0 P1=0 P2=0`，退出码 `0`
- **验证点**：证明工具不会为了"显得有用"而误报。板上有 0.18mm 焊盘间距（1oz 绿油下合规），工具必须不报。

## case2 · 四类违规（精确命中）

- **工程**：`case2-violations/` —— 与 case1 同源，打开四处埋点

  | 埋点 | 位置（mm） | 参数 | 命中规则 | 实测 |
  |---|---|---|---|---|
  | 细线 | (44, 26) | 走线宽 0.076mm < 0.09mm | `DFM-W01` P0 | ✅ |
  | 破环过孔 | (44, 30) | 内径 0.3 / 外径 0.34 → 环宽 0.02mm | `DFM-V02` P0 | ✅ |
  | 丝印压焊盘 | (13.2, 20) | 文字「TP1」压进 R1 焊盘 0.6mm | `DFM-S01` P0 | ✅ |
  | 同层线距 | (6, 10.155) | 两条 0.25mm 平行走线，中心距 0.31 → 净距 0.06mm | `DFM-W02` P0 | ✅ |

- **命令**：
  ```bash
  node src/cli/index.mjs check cases/case2-violations
  ```
- **实测结果**：`FAIL`，`P0=4`，退出码 `1`，命中规则集合恰为 `{DFM-S01, DFM-V02, DFM-W01, DFM-W02}`（无多余、无遗漏）
- **验证点**：不漏报、不误报、坐标准确——这是工具是否可信的分界线。

## case3 · 参数化改版（规则随工艺联动）

- **工程**：复用 `case2-violations/`，只改工艺参数
- **命令**：
  ```bash
  node src/cli/index.mjs check cases/case2-violations --copper 2 --solder-mask white
  ```
- **实测结果**：`FAIL`，`P0=4`（在 case2 的 3 条之上新增 `DFM-R01`）
  - 新增：`DFM-R01` 焊盘 5(SIG) 与 6(GND) 间距 **0.18mm** < 白油/2oz 阻焊桥下限 **0.20mm**
  - 同一对焊盘在 1oz + 绿油（下限 0.10mm）下**不报** —— 这是本案例的核心证据
  - 报告 `process` 段回显 `copperOz: 2, solderMask: "white", maskBridgeMin: 0.2, minTrackWidth: 0.127`
- **验证点**：结论随工艺约束变化，而不是写死的常量。同一块板换个工艺档位，风险清单必须跟着变。

## 快照

三案例的完整 JSON 输出保存在 `expected/`（`node src/cli/index.mjs check <case> --json > expected/<case>.json` 生成）。
CI 重跑后 diff 为空即通过。

## 新增案例的规矩

新增案例必须同时提供：工程、`expected/` 快照、一段说明"为什么这个案例值得存在"。只加工程不加预期的不算案例。


## 声明核验案例（外部验证钩子）

同一块 `case2-violations`，配两份"AI 的完工声明"，用来演示钩子该拒绝时一定拒绝。

| 文件 | 声明内容 | 命令 | 期望 |
|---|---|---|---|
| `claims/ai-overclaim.json` | 自称线宽 0.15、环宽 0.10、间距 0.20、丝印已避让、VCC 1.5A 温升 <20℃、DRC 全过 | `node src/cli/index.mjs verify cases/case2-violations --claim cases/claims/ai-overclaim.json --with-dfm` | `REFUSED`，5 条不一致 + 1 条不可核实，退出码 1 |
| `claims/ai-honest.json` | 如实报 0.076 / 0.02 / 0.18 / -0.6，并保留无法自证的 `drc_pass` | 同上（换文件） | `NOT_SIGNED`，退出码 3 |
| 同上 | 显式接受带缺口签字 | 追加 `--allow-unverified` | `SIGNED_WITH_GAPS`，退出码 0，但 DFM 仍 `FAIL` |

**这三行是整个项目最想让人看到的东西**：AI 的自评可以被外部信号推翻；诚实声明也未必能签字；
签字通过也不代表板子能造。

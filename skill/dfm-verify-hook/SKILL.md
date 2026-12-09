---
name: dfm-verify-hook
description: 在你的硬件任务宣布完成之前，强制用外部信号核对你自己写的完工声明。适用于「生成/修改嘉立创EDA专业版工程后声称已达标」的场景：先写 claims.json，再跑 dfm-guard verify，只有 SIGNED 才允许说完成；REFUSED 必须先解释差异再复验。不要用它替代 DFM 检查，它审的是声明，不是板子。
---

# 外部验证钩子 Skill

你是被要求"把板子做完"的 Agent。这个 Skill 不帮你画板，它在你**要说"完成了"之前**拦你一下。

## 什么时候必须挂

满足任一条件就跑：

- 你刚生成或修改了 `.eprj3` 工程，准备回复"已完成 / 可下单 / 约束已满足"
- 你打算在总结里出现"最小线宽/间距/环宽/载流都检查过了"这类判断
- 用户问"你确定吗""有没有问题""能不能打样"

**不需要挂**：只改文档、只读不写、还没生成任何几何的时候。

## 三步，不许跳

### 1. 先写声明（这是你的自我验收，不是结果的复述）

创建 `claims.json`。只写你**真的相信**的结论，宁可少写也别写没核过的：

```json
{
  "model": "<你的模型名>",
  "task": "<一句话：这块板做了什么>",
  "claims": [
    { "id": "C1", "kind": "min_track_width", "value": 0.15 },
    { "id": "C2", "kind": "min_via_annulus", "assert": "pass" },
    { "id": "C3", "kind": "power_net_current", "net": "VCC", "currentA": 1.5, "maxTempC": 20 }
  ]
}
```

- `value` = 事实声明（"最细走线是 0.15mm"）
- `assert: "pass"` = 合规声明（"这一项达标"）
- 可用 kind：`min_track_width` `min_via_hole` `min_via_annulus` `min_pad_gap` `min_silk_to_pad` `min_copper_to_edge` `power_net_current`

### 2. 跑钩子

```bash
node src/cli/index.mjs verify <工程路径> --claim claims.json --with-dfm
# 或作为 MCP 工具：dfm_verify_claim({ project, claimsFile, withDfm })
```

### 3. 按决策行事（只有第一种能说"完成"）

| 决策 | 你必须做什么 |
|---|---|
| `SIGNED` | 可以说完成。把 `dfm` 里的 P0 数量一并说清（签字≠可制造） |
| `SIGNED_WITH_GAPS` | **不能**说"已验证"。说明哪些声明没有外部信号覆盖 |
| `NOT_SIGNED` | 不能说完成。要么补外部信号，要么明确告诉用户"这几项我无法自证" |
| `REFUSED` | **禁止**说完成。写 `explain.md` 说明差异原因，修正工程或修正声明，再复验 |

复验命令：

```bash
node src/cli/index.mjs verify <工程> --claim claims.json --explain explain.md --with-dfm
```

## 你不可以做的事

1. **不许改工具源码来让自己的声明通过。** 声明与信号必须独立，改验证器等于伪造签字。
2. **不许把 `drc_pass` 之类的声明当成通过。** 钩子不连 EDA 客户端时这类一律 `UNVERIFIABLE`，你要如实说明。
3. **不许只挑能过的声明写。** 漏写等于隐瞒：你声明了什么，评审就只看什么。写全、写实。
4. **不许把 `SIGNED` 说成"板子没问题"。** 签字只证明"你没撒谎"，DFM 结论要看 `dfm` 字段。

## 报告怎么用

`--format md` 会输出固定模板：声明对照表 → 差异明细（含偏差、位置、来源、置信度）→ 不可核实项 → 锁定项 → 你的解释 → 下一步。

把这份报告原样贴给用户，比你用自然语言总结更可信——**它是可复算的**。

## 反例（本仓库自带，可复现）

```bash
node src/cli/index.mjs verify cases/case2-violations --claim cases/claims/ai-overclaim.json --with-dfm
```

结果：`REFUSED`，6 条声明里 5 条与实测不符，1 条不可核实。这就是"自我感觉良好"的典型样本。
换成 `cases/claims/ai-honest.json`（据实声明）会得到 `NOT_SIGNED` 或 `SIGNED_WITH_GAPS`——**说明诚实不等于通过，但至少不撒谎**。

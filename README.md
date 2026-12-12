# Bridgeguard · 嘉立创EDA AI 可制造性检查助手

[![CI](https://github.com/liyufuxin/dfm-guard/actions/workflows/ci.yml/badge.svg)](https://github.com/liyufuxin/dfm-guard/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%E2%89%A518-brightgreen.svg)](package.json)

> 报名项目名 `Bridgeguard`（表单全称 `Bridgeguard（可制造性检查）`）；仓库名与命令名 `dfm-guard`（同一个东西，两个称呼）。
> 立项状态：**已通过立项审核**（2026-12-09，工具生态赛道）。
> 仓库：https://github.com/liyufuxin/dfm-guard

> 参赛作品 · 嘉立创EDA AI 驱动硬件开发工具生态热身赛
> 赛道：工具生态赛道（CLI + MCP server；附可挂载 Skill 包）
> 参赛话题：`#嘉立创EDA AI生态热身赛`

## 一句话说明

给一块已经画完的嘉立创EDA专业版工程，`dfm-guard check` 一条命令输出：**哪些地方做不出来、为什么、怎么改**。

## 名字的来历

Market Garden（1944，蒙哥马利）失败的原因不在兵力，而在**验证**：各空降师电报"桥已夺取"，
实际并未完全控制；计划假设每一步都成功，补给线于是断在阿纳姆——一座"遥远的桥"。

这让它成为一个关于"过早宣布胜利"的隐喻，而这正是 AI 做硬件的短板：它报告"DRC 全过""约束已守住"，
没有人独立核对。工具因此有两条独立通路：

| 通路 | 回答 | 依据 |
|---|---|---|
| `check` | 板子**能不能造** | 规则库 + 公开工艺阈值 |
| `verify` | AI **有没有说实话** | 只读源文件独立重算的信号 |

还有一层双关：**阻焊桥（solder mask bridge）**本身就是规则 `DFM-R01`。名字里的 bridge 不是装饰。

它不是 DRC 的替代品，而是补上 DRC 管不到的那一段——DRC 校验的是"电气规则是否成立"，DFM 校验的是"工厂能不能稳定做出来、贴片机能不能贴上去"。原生 DRC 说 OK 的板子，照样可能因为 4mil 线宽、0.15mm 过孔环宽、丝印压焊盘而在嘉立创产线被降级或加价。

## 目标用户与场景

| 用户 | 场景 | 现在怎么解决 | 痛点 |
|---|---|---|---|
| 嵌入式/软件工程师跨界画板 | 用 AI 生成一版 PCB 后要下单 | 靠肉眼 + 论坛帖子 | 不知道厂家工艺边界，第一次打样废板 |
| 学生 / 电子爱好者 | 课程设计、竞赛板 | 问学长、抄别人的参数 | 没人告诉他 6/6mil 是常规还是加价档 |
| 小团队硬件工程师 | 改版后快速自检 | 手动跑 DRC + 翻工艺文档 | 规则散落在多个文档，无法批量核对 |

## 工作方式

```
.eprj3 工程  ──►  reader（默认纯文件读取，不起客户端、不登录）
                      │  解析 pcb/*.epcb2：走线 / 焊盘 / 过孔 / 板框 / 丝印 / 覆铜
                      │  源单位 mil → 中间模型统一 mm
                      ▼
                 规则引擎（工艺档位可切换）
                      │  阈值：嘉立创 1oz/2oz · 绿油/白油 阻焊桥 · 线宽线距 · 环宽 · 丝印 · 板边
                      ▼
              dfm-report.json（结构化）
                      │  每条：规则ID · 层 · 坐标 · 实测值 · 阈值 · 依据链接 · 修复建议
                      ▼
              终端摘要 / AI 解读层（多厂商可切换）
```

为什么默认走文件而不是驱动客户端：`.eprj3` 是**文件夹化的行式 JSON**（实测见 `docs/06_CLI实测笔记.md`），
直接读磁盘就能拿到全部图元。好处是评委 `clone` 下来就能跑、CI 能跑、也不需要嘉立创账号。
`--data-source live`（走 EDA CLI / Source API）作为对照路径保留，用于验证文件解析结果。

## 已实现规则（v1）

| ID | 级别 | 规则 | 阈值来源 | 依据 |
|---|---|---|---|---|
| `DFM-W01` | P0 | 最小线宽 | 常规 0.09mm / 2oz 0.127mm | 官方工艺能力 |
| `DFM-W02` | P0 | 最小线距（同层异网铜） | 常规 0.09mm / 2oz 0.127mm | 官方工艺能力 |
| `DFM-V01` | P0 | 过孔内径下限 | 0.15mm | 官方工艺能力 |
| `DFM-V02` | P0 | 过孔环宽 | 0.05mm（单边） | 官方工艺能力 |
| `DFM-R01` | P0 | 焊盘间距 / 阻焊桥 | 绿油 1oz 0.10 · 白/黑油 0.13 · 2oz 0.20 | 官方工艺能力 |
| `DFM-S01` | P0/P1 | 丝印压焊盘 | 0.15mm（重叠即 P0） | 官方工艺能力（几何判定为估算） |
| `DFM-S02` | P2 | 丝印字高 / 线宽 | 1.0mm / 0.15mm | 官方工艺能力 |
| `DFM-E01` | P1/P0 | 铜到板边距离 | 0.20mm（越界即 P0） | 官方工艺能力 |
| `DFM-V03` | P1 | 盘中孔（过孔落焊盘） | 孔壁与焊盘铜重叠即报 | 官方工艺能力（需树脂塞孔） |
| `DFM-P01` | P1 | 孤铜（铺铜保留孤岛） | 设置 `keepIsland` 即报 | 工程经验 |
| `DFM-C01` | P1 | 电源网络载流线宽 | IPC-2221 外层，默认 1A / 温升 10°C → 0.30mm | IPC-2221 + 工程经验 |
| `DFM-N01` | P1 | 原理图先行（设计来源） | 四种情形，见 `docs/14` | 流程约束 |
| `DFM-A01` | P2/P1 | 贴装基准点（Mark） | 直径 1mm · 距板边 3.5mm · 建议 ≥3 个 | IPC-7351 通行做法 |
| `DFM-A02` | P1/P0 | 贴片器件到板边 | 0.5mm（超出板框即 P0） | 官方拼板能力 |
| `DFM-A03` | P2 | 钢网开窗面积比 | 0.66（按 0.12mm 钢网算） | IPC-7525 通行值 |

几何判定里的估算项（文字外框按 `0.62×字号` 估算、板框按外接矩形）在 finding 里标 `evidence: heuristic`，
不冒充官方规格。

## 安装

```bash
git clone https://github.com/<your-name>/eda-dfm-guard.git
cd eda-dfm-guard
# 无需 npm install —— 零运行时依赖，只要 Node 18+
node -v
```

## 网页版（零安装，单文件）

`dist/dfm-guard.html` 是构建好的单文件，**双击打开**，把 `.eprj3` 工程文件夹拖进去就出报告。
不用装 Node、不联网、文件不出本机。46 KB，一个文件。

```bash
npm install          # 只装构建用的 esbuild，运行时依然零依赖
npm run web          # 重新构建 → dist/dfm-guard.html
npm run web:verify   # 验证网页版与 CLI 输出逐字段一致
```

网页版与 CLI 跑的是**同一份** `src/core/report.mjs` 与 `src/rules/`：打包时用 esbuild 把
`node:fs` / `node:path` 换成 `src/web/` 下的浏览器实现，规则代码一行未改。
`npm run web:verify` 拿同一块板在两边各跑一遍、逐字段比对 JSON，CI 每次都跑这一步——
"网页版是不是松一点"这个问题不需要口头保证。

## 运行命令

```bash
# 数据层自检：只读工程文件，打印板级模型摘要
node src/cli/index.mjs dump  cases/case2-violations

# 检查一块板（默认 1oz + 绿油 + 常规档）
node src/cli/index.mjs check cases/case2-violations

# 指定工艺档位
node src/cli/index.mjs check cases/case2-violations --copper 2 --solder-mask white

# 结构化输出（CI / 快照 / 给 Agent 消费）
node src/cli/index.mjs check cases/case2-violations --json

# Markdown 整改清单（可直接贴给人看）
node src/cli/index.mjs check cases/case2-violations --format md --copper 2 --solder-mask white

# 版本对比：改完是修好了还是又弄坏了（新增 P0 → 退出码 1）
node src/cli/index.mjs compare examples/real-555-board examples/real-555-defects

# 换工艺档对比：同一块板，绿油 → 白油会多出哪些风险
node src/cli/index.mjs compare examples/real-555-defects examples/real-555-defects \
  --solder-mask green --copper-b 2 --solder-mask-b white

# 查规则阈值与出处（事实查询，不调模型）
node src/cli/index.mjs rule --id DFM-R01 --copper 2 --solder-mask white
node src/cli/index.mjs rule --q 阻焊桥 --json

# 作为 MCP server 启动，供任意 Agent 调用
node src/cli/index.mjs mcp

# 一键复现：重建案例 → 跑三场景 → 报告落到 reports/demo/
node tools/demo.mjs

# 重新生成案例工程 / 跑全部断言
node tools/gen-cases.mjs && node --test test/*.test.mjs
```

退出码：`0` 无 P0（对比时=无回归） / `1` 有 P0（对比时=引入新 P0） / `2` 用法或读取错误 / `3` 规则查询未命中。

`node tools/demo.mjs` 会写出 `reports/demo/SUMMARY.md` 与九份报告（3 个 DFM 场景 + 3 个声明核验 + 3 个版本对比，`.md` 人读 / `.json` 机读），外加 1 份规则溯源查询，
是给评审的最短复现路径：一条命令、零依赖、不联网。

## 作为 MCP 工具接入 Agent

零依赖 stdio 实现（JSON-RPC 2.0，按行分隔），任何支持 MCP 的客户端都能挂上去：

```json
{
  "mcpServers": {
    "dfm-guard": {
      "command": "node",
      "args": ["<你的路径>/eda-dfm-guard/src/cli/index.mjs", "mcp"]
    }
  }
}
```

暴露六个工具：

| 工具 | 入参 | 返回 |
|---|---|---|
| `dfm_check` | `project`, `copperOz?`, `solderMask?` | 结构化 JSON 报告（结论 + 逐条违规 + 阈值 + 依据） |
| `dfm_dump` | `project` | 板级统计（图元数量、最小线宽/环宽、板框尺寸、解析警告） |
| `dfm_explain` | `project`, `copperOz?`, `solderMask?` | Markdown 整改清单，按 P0→P2 分组 |
| `dfm_verify_claim` | `project`, `claimsFile`, `baseline?`, `explain?`, `allowUnverified?` | 声明核验报告：`decision` + 逐条「声明 vs 外部实测」 |
| `dfm_compare` | `projectBefore`, `projectAfter`, `tolerance?` | 新增 / 消失 / 变化的差异清单 + `regressed` 标志（新增 P0 = 回归） |
| `dfm_query_rule` | `ruleId?`, `query?`, `copperOz?`, `solderMask?` | 规则阈值 + 依据 + 出处链接 + 抓取日期 + 置信度；查不到就 `found:false`，不编造 |

工具错误以 `isError: true` 返回，不会让 Agent 侧崩溃；未知方法/工具返回标准 JSON-RPC 错误码。

## AI 解读层（多厂商）

规则引擎给出的是事实，AI 层负责把它变成"人话整改清单"。**模型不许碰数据**：报告由规则生成，
模型只做排序、解释、给改法，系统提示里明确禁止新增报告里没有的违规——否则幻觉会被当成工具结论。

```bash
# 默认 DeepSeek，也可换 zhipu / siliconflow / dashscope / moonshot / minimax / openai / anthropic / gemini
export DEEPSEEK_API_KEY=sk-...
node src/cli/index.mjs check cases/case2-violations --ai deepseek

# 指定模型
node src/cli/index.mjs check cases/case2-violations --ai siliconflow --ai-model Qwen/Qwen3.6-27B
```

- **两种协议覆盖 8 家**：OpenAI 兼容 `/chat/completions`（含 Google Gemini 的官方兼容端点）+ Anthropic 原生 `/v1/messages`。换厂商 = 换注册表一行，业务代码不感知
- **没有 key 时明确报错并给出设置方法，不会伪造 AI 输出**——报告本身已是完整结论
- **横评表由脚本生成**，不手写数字：[`docs/15_模型横评.md`](docs/15_模型横评.md)。首行是规则引擎基线（4/4、0 虚构、1ms、0 token），下面才是各家模型——用来回答"既然规则引擎更准，为什么还要模型"
- 厂商注册表见 `src/ai/interpret.mjs`，判定口径与返工记录见 [`docs/04_模型兼容性矩阵.md`](docs/04_模型兼容性矩阵.md)

## 外部验证钩子（External Verification Hook）

AI 说"我完成了"不算数，外部信号签字才算数。这是 `check` 之外的第二条独立通路：
`check` 判断板子能不能造，`verify` 判断 AI 有没有说谎。

```bash
# 1) 让 AI 自己写完工声明（claims.json），再由工具独立核对
node src/cli/index.mjs verify cases/case2-violations --claim cases/claims/ai-overclaim.json --with-dfm

# 2) 被拒绝后：给解释 + 修正工程或声明，然后复验
node src/cli/index.mjs verify cases/case2-violations --claim cases/claims/ai-honest.json --explain explain.md
```

四种决策，没有"大概通过"：

| 决策 | 含义 | 退出码 |
|---|---|---|
| `SIGNED` | 全部声明被外部信号确认 | 0 |
| `SIGNED_WITH_GAPS` | 有不可外部化的声明，但显式 `--allow-unverified` 接受带缺口签字 | 0 |
| `NOT_SIGNED` | 有不可核实的声明且未允许 —— 不确定就不签 | 3 |
| `REFUSED` | 声明与实测不一致，或锁定项被悄悄改动 | 1 |

外部信号来自 `src/verify/facts.mjs`，**只读源文件独立重算，不复用规则引擎的任何结论**。
覆盖三类：几何（6 项，<0.01mm）、电气（IPC-2221 载流估算，标 `confidence: low`）、变更快照（锁定项与图元数量）。

> **签字 ≠ 可制造**。`SIGNED` 只说明"它没撒谎"，板子本身仍可能是 `FAIL`。两者必须分开讲。

完整理念、接入点与边界见 [`docs/10_外部验证钩子.md`](docs/10_外部验证钩子.md)；
给 Agent 用的可挂载 Skill 包见 [`skill/dfm-verify-hook/SKILL.md`](skill/dfm-verify-hook/SKILL.md)。

## 可运行测试案例

三个案例都自带工程文件与预期快照，评委无需打板即可复现。详细说明见 [`cases/README.md`](cases/README.md)，快照见 `cases/expected/`。

| 案例 | 输入 | 运行命令 | 实测结果 |
|---|---|---|---|
| case1 干净板 | `cases/case1-clean` | `node src/cli/index.mjs check cases/case1-clean` | `PASS` P0=0，退出码 0 |
| case2 四类违规 | `cases/case2-violations` | `node src/cli/index.mjs check cases/case2-violations` | `FAIL` P0=4，恰命中 `{DFM-S01, DFM-V02, DFM-W01, DFM-W02}`，退出码 1 |
| case3 参数化改版 | 同 case2 | 加 `--copper 2 --solder-mask white` | `FAIL` P0=4，新增 `DFM-R01`（焊盘间距 0.18mm < 0.20mm） |
| case4 过度声明 | `cases/claims/ai-overclaim.json` | `verify cases/case2-violations --claim ...` | `REFUSED`：6 条声明 5 条与实测不符（线宽 0.15 vs 0.076、环宽 0.1 vs 0.02、VCC 温升 20℃ vs 34℃） |
| case5 据实声明 | `cases/claims/ai-honest.json` | 同上（可加 `--allow-unverified`） | 无 `--allow` → `NOT_SIGNED`；加 `--allow` → `SIGNED_WITH_GAPS`，而 DFM 仍 `FAIL` |
| case6 真实 EDA 工程 | `examples/real-555-board` | `node src/cli/index.mjs check examples/real-555-board` | `PASS` P0=0 P1=0 P2=0（六个工艺档全 PASS），板框 40×25mm，18 器件 / 69 焊盘 / 425 段走线 |
| case7 真实板 5 处缺陷 | `examples/real-555-defects` | `node src/cli/index.mjs check examples/real-555-defects` | `FAIL` P0=3 P1=1 P2=1，退出码 1；**9360 行里只改 5 行**，`git diff` 逐行可核 |
| case8 按建议修复后 | `examples/real-555-fixed` | `node src/cli/index.mjs check examples/real-555-fixed` | `PASS` —— 闭环：报告说改哪，改完就过 |

case6–8 是同一块板的三态：**客户端画出的真实工程 → 只改 5 个数字变成不合格 → 按报告建议改回合规**。
换掉"手搓测试板"的原因与全部证据见 [`docs/16_真实工程缺陷案例.md`](docs/16_真实工程缺陷案例.md)。

## 模型兼容性（实测记录）

评审对"实测通过的模型厂商数量"给兼容性加分。每次验证须记录模型名称与版本、测试样例、预期结果、运行命令，记录表见 [`docs/04_模型兼容性矩阵.md`](docs/04_模型兼容性矩阵.md)。

| 厂商 | 模型与版本 | 状态 | 备注 |
|---|---|---|---|
| DeepSeek | `deepseek-chat` | ✅ 通过 | 3 次全中 4/4 条 P0、0 虚构 |
| 智谱 | `glm-4-plus` | ✅ 通过 | 3 次全中，靠坐标+特征值命中 |
| SiliconFlow | `Qwen/Qwen3.6-27B` | ✅ 通过 | 3 次全中；单次约 100s，token 最多 |
| 阿里百炼 | `qwen-plus` | ✅ 通过 | 3 次全中；16s / 2.1k token，性价比最高 |
| Moonshot | `moonshot-v1-8k` | ❌ 未通过 | key 有效、账户余额 0（429），非模型能力问题 |
| MiniMax / OpenAI / Anthropic / Gemini | — | ⬜ 未实测 | 代码已注册，无 key |

完整横评（含规则引擎基线、耗时、token、虚构检测）见 [`docs/15_模型横评.md`](docs/15_模型横评.md)，由脚本从日志生成。

## 已实现的边界

- ✅ 读取 `.eprj3` 工程的 PCB 源数据（只读，不修改用户工程，不启动客户端）
- ✅ 源单位 mil → mm 统一换算（`.epcb2` 长度单位是 mil，见 `docs/07_源格式与单位.md`）
- ✅ 15 条规则（11 条裸板工艺 + 1 条流程 `DFM-N01` 原理图先行 + 3 条装配级 `DFM-A01/A02/A03`），
  支持 1oz/2oz、绿油/白油/黑油 工艺档位切换；载流规则 `DFM-C01` 的电流与允许温升可配
- ✅ 每条规则登记出处（`src/rules/catalog.mjs`）：文档标题 + 链接 + 抓取日期 + 置信度
  （`doc` 对得上能力表 / `industry` 行业通行值 / `assumption` 本项目假设），缺出处 CI 直接红
- ✅ 版本对比 `compare`：迭代后"修好了几处 / 又弄坏了几处"用确定性 diff 说清，新增 P0 退出码 1
- ✅ 结构化 JSON 报告 + 退出码，可直接进 CI
- ⚠️ 文字外框是估算（`0.62×字号`），丝印相关结论标 `heuristic`
- ⚠️ 板边距离按板框外接矩形计算；异形板与内腔会偏保守，未做精确轮廓
- ⚠️ 不做 Gerber 解析，不分析已导出的制造文件
- ⚠️ 叠层阻抗、SI/PI、载流温升不在 v1 范围

## 项目结构

```
eda-dfm-guard/
├── README.md              本文件
├── ACCEPTANCE.md          立项目标 → 验收项 → 证据 对照表
├── docs/
│   ├── 01_需求与设计规范.md
│   ├── 02_实现步骤.md
│   ├── 03_工具与接口.md
│   ├── 04_模型兼容性矩阵.md
│   ├── 05_工艺依据.md        阈值溯源表、档位定义、heuristic 说明
│   ├── 06_CLI实测笔记.md
│   ├── 07_源格式与单位.md    .epcb2 记录结构、字段、单位陷阱
│   ├── 08_视频脚本.md        逐镜头脚本（3:00 / 12 幕）+ 简介文案
│   ├── 09_社区帖与推广.md    主帖正文、回帖策略、发布节奏
│   ├── 10_外部验证钩子.md    声明核验：理念、四决策、三类外部信号、边界
│   ├── 11_GitHub建仓与推送.md  建仓流程、认证、四种网络受阻情形下的落地路径
│   ├── 12_真实工程样本.md    真实 .eprj3 的创建流程、记录格式校正
│   ├── 13_EDA画板实测.md     用 API 画真板：四个坑、板框真实格式、空网络降级
│   ├── 14_原理图先行规矩.md   DFM-N01 判据、字段来源、原理图→PCB 落地路径
│   ├── 15_模型横评.md        五家实测 + 基线，判定口径与证据链
│   ├── 16_真实工程缺陷案例.md  9360 行里改 5 行，三态闭环
│   ├── 17_版本对比与阈值溯源.md
│   └── 18_外部板闭环.md      在别人的开源板上植入 2 处缺陷再改回来
├── video-remotion/        演示片工程（Remotion + React + TS，全代码动画，无 AI 生成视频）
│   ├── src/config/        颜色 / 文案 / 幕表 / 素材路径，改内容只动这里
│   ├── src/components/    9 个通用组件（板图 / 逐字 / 数值 / 进度尺 / 终端 / 引线…）
│   ├── src/scenes/        12 个镜头，各一个组件，用 Sequence 串成 3 分 00 秒
│   └── README.md          分镜表、渲染命令、换素材与改时长的方法
├── src/
│   ├── core/report.mjs    报告组装（CLI / MCP 共用，输出结构唯一）
│   ├── core/compare.mjs   版本对比：同 ruleId 内贪心最近配对，超容差拆成消失+新增
│   ├── reader/            epcb2 / esch2 解析 · 单位换算 · 几何 · 中间模型 · 工程装载
│   ├── rules/             15 条规则（11 裸板 + N01 流程 + 3 装配）+ 工艺档位
│   ├── rules/catalog.mjs  规则溯源目录：每条规则的依据 / 出处 / 抓取日期 / 置信度
│   ├── rules/query.mjs    规则事实查询（只读 catalog + profile，不调模型）
│   ├── report/markdown.mjs  Markdown 渲染（含「给板厂的备注」可复制段）
│   ├── report/compare-md.mjs 版本对比的 Markdown 渲染
│   ├── mcp/server.mjs     MCP server（stdio，JSON-RPC，6 个工具）
│   ├── verify/            外部验证钩子：facts（独立重算）/ claims / gate / report
│   └── cli/               dump / check / baseline / verify / compare / rule / mcp
├── tools/gen-cases.mjs    纯文本生成案例工程（不依赖 EDA）
├── tools/gen-real-defects.mjs  从真实工程派生「5 处真实缺陷」与「修复版」
├── tools/render-board.mjs      把工程画成 SVG，并在图上标出问题位置
├── tools/demo.mjs         一键复现（生成案例 → 3 DFM + 3 声明核验 + 3 版本对比 + 1 溯源查询 → 报告）
├── skill/dfm-verify-hook/ 可挂载 Skill 包（Agent 用：何时挂、怎么跑、拒绝后怎么办）
├── cases/                 三个可运行案例 + expected 快照
├── examples/real-555-board/    EDA 4.1.126 写出的真实工程：18 器件 / 69 焊盘 / 425 段走线（非手写）
├── examples/real-555-defects/  同板 5 处真实失误（9360 行改 5 行）
├── examples/real-555-fixed/    按报告建议改完 → PASS
├── reports/demo/          演示输出（SUMMARY.md + 三份报告）
├── reports/img/           板图（SVG，问题位置带红圈）
└── test/                  107 条单测（数据层 / 规则 / 装配 / 溯源 / 对比 / 案例 / MCP / AI 层 / 验证钩子 / 真实缺陷）
```

## 已知限制（如实标注）

| 限制 | 影响 | 状态 |
|---|---|---|
| 案例 `cases/` 是纯文本生成的 `.epcb2` | 能喂给本工具，但**不能**保证 EDA 客户端打开 | 记录于 `docs/13`；`examples/real-555-board` 是 EDA 真实产物，可作为对照 |
| 真板已走原理图，18 器件 15 网络全布通 | EDA DRC 常驻 1 条 `Netlist Error`（CLI 下 `importChanges` 不落地，改用器件身份关联 + 焊盘网络直写） | 电气无误；GUI 里点一次「导入变更」即可消除。见 `docs/13` §5 |
| 读取层曾两次对真实板失效 | 焊盘几何错位 / 丝印盲区，曾给出假 PASS | 已修并用 EDA API 交叉验证（69/69 焊盘匹配）。见 `docs/13` 坑 6 / 坑 7 |
| EDA 4.1.126 的 `pcb_PrimitivePad.create` 抛 `primitiveId` 空指针 | **不影响**画板：焊盘由封装生成，走 `pcb_PrimitiveComponent.create` | 属官方 alpha 范围，见 `docs/13` §0 |
| 未分配网络（`netName === ''`）的铜 | 无法判定是否短路，W02 降级为 P2 并提示先分配网络 | 已修，见 `docs/13` §3 |
| 载流估算 | IPC-2221 经验公式，`confidence: low` | 只做方向性提示，不做判据 |

## 参赛声明

- 本项目为赛事期间新立项开发，仓库自立项日起保留连续提交记录。
- 嘉立创EDA 仅作为被驱动的客户端，本工具不修改其源码。
- 报告中的工艺参数依据嘉立创公开发布的工艺能力文档，并标注引用来源。

## 许可

MIT

# DFM Guard · 嘉立创EDA AI 可制造性检查助手

> 参赛作品 · 嘉立创EDA AI 驱动硬件开发工具生态热身赛
> 赛道：AI Agent 赛道（Agent Skill + MCP 工具）
> 参赛话题：`#嘉立创EDA AI生态热身赛`

## 一句话说明

给一块已经画完的嘉立创EDA专业版工程，`dfm-guard check` 一条命令输出：**哪些地方做不出来、为什么、怎么改**。

它不是 DRC 的替代品，而是补上 DRC 管不到的那一段——DRC 校验的是"电气规则是否成立"，DFM 校验的是"工厂能不能稳定做出来、贴片机能不能贴上去"。原生 DRC 说 OK 的板子，照样可能因为 4mil 线宽、0.15mm 过孔环宽、丝印压焊盘而在嘉立创产线被降级或加价。

## 目标用户与场景

| 用户 | 场景 | 现在怎么解决 | 痛点 |
|---|---|---|---|
| 嵌入式/软件工程师跨界画板 | 用 AI 生成一版 PCB 后要下单 | 靠肉眼 + 论坛帖子 | 不知道厂家工艺边界，第一次打样废板 |
| 学生 / 电子爱好者 | 课程设计、竞赛板 | 问学长、抄别人的参数 | 没人告诉他 6/6mil 是常规还是加价档 |
| 小团队硬件工程师 | 改版后快速自检 | 手动跑 DRC + 翻工艺文档 | 规则散落在多个文档，无法批量核对 |

## 工作方式

```
.eprj3 工程  ──►  EDA CLI（新会话，只读打开）
                      │  Source API 读 PCB 源数据：走线/焊盘/过孔/铜区/板框/层叠/器件
                      │  原生 DRC 结果
                      ▼
                 规则引擎（可配置 dfm.yaml）
                      │  工艺能力库：嘉立创 1-2oz 常规 / 加价 档位
                      │  规则：线宽线距 / 环宽 / 阻焊桥 / 丝印 / 板边 / 孤铜 / 器件间距
                      ▼
              dfm-report.json  +  dfm-report.md
                      │  每条：规则ID · 层 · 坐标 · 实测值 · 阈值 · 依据 · 修复建议
                      ▼
                 AI 解读层（多厂商可切换）
                      │  按 P0/P1/P2 排序 → 人话版整改清单 → 可选修复补丁
                      ▼
              终端摘要 / Markdown 报告 / EDA 内高亮标记
```

## 安装

```bash
# 1. 前置：嘉立创EDA专业版 >= 4.1.126，且已登录
# 2. 安装本工具
git clone https://github.com/<your-name>/eda-dfm-guard.git
cd eda-dfm-guard
npm install

# 3. 自检：确认能检测到 EDA 客户端
npx dfm-guard doctor
```

## 运行命令

```bash
# 数据层自检：只读工程文件，打印板级模型摘要（不需要装 EDA）
npx dfm-guard dump  "<工程目录或 .eprj3 文件>"

# 检查一块板（默认使用常规工艺档位）
npx dfm-guard check --project ./cases/case2-violations/board.eprj3

# 指定工艺档位与铜厚
npx dfm-guard check --project ./board.eprj3 --process standard --copper 2oz

# 输出 Markdown 报告并生成 AI 整改清单
npx dfm-guard check --project ./board.eprj3 --format md --ai minimax

# 作为 MCP 服务提供给任意 Agent
npx dfm-guard mcp --stdio
```

## 可运行测试案例

三个案例都自带工程文件与预期结果，评委无需打板即可复现。详细预期见 [`cases/README.md`](cases/README.md)。

| 案例 | 输入 | 运行命令 | 预期结果 |
|---|---|---|---|
| case1 干净板 | `cases/case1-clean/board.eprj3` | `npx dfm-guard check --project ./cases/case1-clean/board.eprj3` | P0 = 0，退出码 0，报告结论 `PASS` |
| case2 三类违规 | `cases/case2-violations/board.eprj3` | `npx dfm-guard check --project ./cases/case2-violations/board.eprj3` | 精确命中 3 条 P0：`DFM-W01` 线宽、`DFM-V01` 过孔环宽、`DFM-S01` 丝印压焊盘，坐标误差 < 0.1mm，退出码 1 |
| case3 参数化改版 | 同 case2 工程 | `npx dfm-guard check --project ./cases/case2-violations/board.eprj3 --copper 1oz --process economy` | P0 从 3 条变为 5 条（新增 `DFM-C01` 铜厚载流、`DFM-R01` 阻焊桥），证明规则随工艺档位联动 |

## 模型兼容性（实测记录）

评审对"实测通过的模型厂商数量"给兼容性加分。每次验证须记录模型名称与版本、测试样例、预期结果、运行命令，记录表见 [`docs/04_模型兼容性矩阵.md`](docs/04_模型兼容性矩阵.md)。

| 厂商 | 模型与版本 | 状态 | 备注 |
|---|---|---|---|
| MiniMax | MiniMax 4 | 待实测 | 官方称电路设计场景暂时领先 |
| DeepSeek | 待定 | 待实测 | |
| Anthropic | Claude | 待实测 | |
| OpenAI | 待定 | 待实测 | |

## 已实现的边界

- ✅ 读取 `.eprj3` 工程的 PCB 源数据（只读，不修改用户工程）
- ✅ 输出结构化 JSON + Markdown 双格式报告
- ✅ 规则阈值可配置，支持常规/加价工艺档位切换
- ⚠️ 不做 Gerber 解析，只读工程的源数据，不分析已导出的制造文件
- ⚠️ 叠层阻抗、SI/PI 不在范围
- ⚠️ 温升、载流能力按经验公式估算，标注为"待样机验证"

## 项目结构

```
eda-dfm-guard/
├── README.md              本文件
├── ACCEPTANCE.md          立项目标 → 验收项 → 证据 对照表
├── docs/
│   ├── 01_需求与设计规范.md
│   ├── 02_实现步骤.md
│   ├── 03_工具与接口.md
│   └── 04_模型兼容性矩阵.md
├── cases/                 三个可运行测试案例
├── src/                   工具源码
└── reports/               历史检查报告样本
```

## 参赛声明

- 本项目为赛事期间新立项开发，仓库自立项日起保留连续提交记录。
- 嘉立创EDA 仅作为被驱动的客户端，本工具不修改其源码。
- 报告中的工艺参数依据嘉立创公开发布的工艺能力文档，并标注引用来源。

## 许可

MIT

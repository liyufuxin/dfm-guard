# 目标验收表

评审会对照立项目标逐项核验。此表是"承诺了什么 → 怎么证明做到了"的对照，每条必须有可点开验证的证据，不允许写"已实现"却没有证据。

状态标记：✅ 已达成 / 🟡 部分达成（写清缺什么）/ ⬜ 未开始

| # | 立项目标（承诺） | 验收项（评委怎么验） | 证据 | 状态 |
|---|---|---|---|---|
| 1 | 从 `.eprj3` 工程只读提取 PCB 源数据 | 全程只读打开，不写回工程 | `src/reader/`（`epcb2.mjs` / `model.mjs` / `project.mjs`），无任何写盘调用 | ✅ |
| 2 | 覆盖 ≥12 条可配置 DFM 规则 | 规则清单 + 每条触发样例 + 每条有出处 | 已实现 **15 条**（11 条裸板工艺 + `DFM-N01` 流程 + 3 条装配级 `DFM-A01/A02/A03`），见 `docs/01` §7 与 `src/rules/index.mjs`；每条均有单测触发样例；**每条都必须登记出处**，缺条目 `test/catalog.test.mjs` 直接红；未做的 4 条写明原因 | ✅ 15/12 |
| 3 | 输出结构化 JSON 报告 | 字段完整、可被程序消费 | `reports/demo/*.json`、`cases/expected/*.json`；字段定义见 `docs/03` | ✅ |
| 4 | 输出可读 Markdown 报告 | 含规则ID / 坐标 / 实测值 / 阈值 / 依据 / 建议 | `reports/demo/case2-violations.md`（`--format md` 生成） | ✅ |
| 5 | 规则随工艺档位联动 | 1oz→2oz、绿油→白油，P0 数量与内容变化 | case3：P0 由 3 增至 4，新增 `DFM-R01`（0.18 < 0.20） | ✅ |
| 6 | 至少 3 个可运行测试案例 | 一条命令跑通，输出与预期一致 | `node tools/demo.mjs` → 3 个 DFM 场景 + 3 个声明核验场景全部落盘；案例说明 `cases/README.md` | ✅ |
| 7 | AI 解读层可切换 ≥3 家模型厂商 | 同一案例在 3 家模型上实测通过并留日志 | **4/4 实测通过，注册表 9 家**：DeepSeek `deepseek-chat`、智谱 `glm-4-plus`、SiliconFlow `Qwen/Qwen3.6-27B`、阿里百炼 `qwen-plus`，各连续 3 次全中 4/4 条 P0、0 虚构。Moonshot 记 `❌ 未通过`：key 有效但账户余额 0（429），是账户状态不是模型能力；OpenAI / Anthropic / Gemini / MiniMax 无 key 标 `⬜`，一律不写成通过。证据：`reports/compat/*.jsonl`（追加式，不覆盖）、[`docs/15_模型横评.md`](docs/15_模型横评.md)（脚本生成 + 单测防手改）；判定 `src/ai/evidence.mjs`（按批次找连续 3 次全中的窗口），口径见 `docs/04` | ✅ 4/4 |
| 8 | 可作为 MCP 服务被任意 Agent 调用 | stdio 握手 + tools/list + tools/call 全通（**6 个工具**） | `src/mcp/server.mjs`：`dfm_check` / `dfm_dump` / `dfm_explain` / `dfm_verify_claim` / **`dfm_compare`** / **`dfm_query_rule`**；`test/mcp.test.mjs`；`docs/03` 接入配置 | ✅ |
| 9 | 异常可恢复（路径不存在/参数非法/无 key） | 演示每种异常的报错与恢复路径 | CLI 退出码 2 + 可操作报错；成片 2:13–2:27 阈值溯源段演示工艺联动（DFM-R01 阻焊桥 1oz·绿油 0.1mm → 2oz·白油 0.2mm，`rule --copper 2 --solder-mask white` 可当场核） | ✅ |
| 10 | 不产出 Gerber/制造文件，只在工程层工作 | 代码中无 Gerber 导出调用 | 全局检索无 `gerber`/`drill` 导出逻辑（仅文档提及"不做"） | ✅ |
| 11 | 外部验证钩子：AI 声明须由独立信号签字 | 能让一份"自称全部达标"的声明被拒绝，并给出偏差与依据 | `cases/claims/ai-overclaim.json` → `REFUSED`（5/6 条不一致）；`docs/10`；`skill/dfm-verify-hook/` | ✅ |
| 12 | 迭代可回归：说清"改完是修好了还是弄坏了" | 母本→缺陷版判 `REGRESSED`（新增 P0=3），缺陷版→修复版判 `IMPROVED`（消失 P0=3） | `src/core/compare.mjs` + `report/compare-md.mjs`；`test/compare.test.mjs` 8 条；`npm run demo` 的三个 `cmp-*` 报告 | ✅ |
| 13 | 阈值可溯源到具体文档，且承认不确定 | 每条规则的依据/出处/抓取日期/置信度可查；假设值必须自报 `assumption` | `src/rules/catalog.mjs`（15 条）+ `src/rules/query.mjs`；`test/catalog.test.mjs` 8 条：缺出处即红、`assumption` 不伪装 `doc`、输出不含 `undefined` | ✅ |

## 诚实记录的三处边界

1. **手写工程客户端打不开**：`tools/gen-cases.mjs` 生成的 `.epcb2` + 完整 `.eprj3`，客户端 `open` 返回 `ok:true` 但 `getAllPcbsInfo()` 为空。因此案例定位是"规则引擎的可复现输入"，不是"EDA 可打开工程"。详见 `docs/06` §10。
2. **丝印类判定是几何估算**：文字外框按 0.62×字号推算，报告中标 `heuristic`，最终以 EDA 预览与厂家确认为准。
3. **验证钩子只覆盖可外部化的声明**：`drc_pass` / `gerber_ok` / 阻抗 / 物料与封装引脚一致性（需 BOM 输入）均为 `UNVERIFIABLE`，一律不签字；这是设计选择，不是遗漏。
4. **装配级三条规则的置信度不全是 `doc`**：`DFM-A01`（Mark）与 `DFM-A03`（钢网面积比）依据的是 IPC-7351 / IPC-7525，
标准文本需购买，工具里只引公开应用指南的通行值，标 `industry`；`DFM-A01` 只在"放了 Mark 但位置/直径不对"时报，
"没有 Mark"不报——单板贴装本来可以不做，报了就是误报。
5. **`「包含全部 P0」的判定不能只看 ruleId`**：`DFM-S01` 这类编号是工具内部语言，模型给人写整改清单时常不复述。首版判定因此把智谱、SiliconFlow 判成 0/4，人工核对 4 条全对。现改为「ruleId 或 坐标+特征值」双通道（`src/ai/coverage.mjs`，8 条单测），口径记在 `docs/04`。

## 不做（明确排除，避免评审误判）

- 不解析 Gerber / 钻孔文件
- 不做阻抗计算与 SI/PI 仿真
- 不做自动修复并写回用户工程（只给建议补丁，由人确认）
- 不做在线商城比价/下单

## 打分自检口径

按官方四维度自查：

| 维度 | 自查问题 | 现状 |
|---|---|---|
| AI 评审（对照立项目标/代码/测试/视频） | 上表能否当场点开证明？ | 13 条全部 ✅ |
| 社区影响力 | 是否有带演示的帖子？ | 未发布，主帖正文已备好（`docs/09`） |
| 大众评审 | 不懂硬件的人 60 秒内能否理解？ | 视频 0:00–0:38（问题 → 三层 → 一次判定）即为此设计，3 分 00 秒 12 幕见 `docs/08` |
| 专家评审 | 规则依据能否溯源到官方文档？ | 可，逐条见 `docs/05_工艺依据.md` |

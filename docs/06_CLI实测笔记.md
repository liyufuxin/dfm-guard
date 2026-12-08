# 06 · CLI 实测笔记（W1 交付物）

> 记录日期：2026-12-08 · 客户端：JLCEDA Pro **4.1.126.e878aa07** · 安装目录：`D:\新建文件夹\lceda-pro`
> 原则：本文只记录**本机实测**到的事实，不抄文档。命令名以 `--help` 输出为准。

## 1. 安装检测

```bash
cd "D:/新建文件夹/lceda-pro" && ./lceda-pro.exe --help
```

输出首行 `JLCEDA Pro 4.1.126.e878aa07` —— 版本基线满足要求（Source API ≥4.1.83、落盘等待 ≥4.1.106、画布一致性 ≥4.1.118）。

⚠️ 附带发现：本机安装路径含中文（`新建文件夹`），`detect-easyeda-cli.sh` 未能自动识别，需在工具里支持"用户显式指定 `--client-path`"。这是一条真实可用性问题，写进 README 的故障排查。

## 2. 命令树（实测存在）

| 命令 | 作用 | 对本项目的用途 |
|---|---|---|
| `doctor` | 探测服务端身份 | 启动自检，拿 `endpoint` 判断客户端是否在跑 |
| `open --path <proj>` | 打开工程并返回 session id，可选 `--headless` | 读取工程的主入口；headless 避免打扰桌面 |
| `session list/close/abort` | 会话管理，区分 `origin: cli/user` | **只关自己开的会话**，不碰用户已开的窗口 |
| `invoke` | 在编辑器命令空间执行已注册函数 | **读写 PCB 数据的实际通道** |
| `functions` | 列出会话可用扩展索引 | 启动时校验能力是否齐全 |
| `doc api --search/--class-name` | 静态编辑器 API 检索 | 渐进式查 API，避免 dump 爆上下文 |
| `doc format` | 设计文件格式参考 | 读 `.epcb2` 记录结构时用 |
| `format validate` | 校验 eprj3 源文本结构 | 生成工程前自检，避免写坏文件 |
| `mode query/switch` | offline / half_offline / online | 本机实测为 `HALF_OFFLINE`，CLI 全功能可用 |
| `--mcp stdio\|http` | 客户端自带 MCP server | 可作为兜底接入方式（与自研 MCP 并存） |

**结论：没有独立的 `source` 子命令。** Source API 是通过 `doc api` 暴露的 JavaScript 接口族，由 `invoke` 执行——这与"用 CLI 读写原理图/PCB 源数据"是同一件事，只是入口不同。

## 3. Source API 实际存在（实测 114 条匹配）

```bash
./lceda-pro.exe doc api --search source
```

返回 `total: 114`，前缀分三类：

- `ISCH_Source*` —— 原理图源数据（含 `ISCH_SourceDocumentWaitPersistOptions` 落盘等待、`ISCH_SourceNetConnectionsResult` 网络连接关系）
- `IDMT_Source*` —— 工程/板级管理（`IDMT_SourceProjectVirtualOpenOptions` 虚拟打开、`IDMT_SourceBoardGetAllOptions` 板子列表）
- `ESCH_Source*` —— 枚举与错误码（`ESCH_SourceErrorCode`、`ESCH_SourceElementType`）

其中两条对 DFM 项目直接关键：

- `ISCH_SourceDrcCheckResult` —— 业务层 DRC 检查结果
- `ISCH_SourceDrcViolation` —— 业务层 DRC 违规项

**设计影响**：原生 DRC 结果可作为交叉验证输入并入报告。若自研规则与原生 DRC 结论冲突，报告需显式说明冲突原因（通常是阈值口径不同），而不是静默取其一。

## 4. 两个必须记住的坑

1. **PowerShell 捕获不到 stdout**（官方提示，实测属实）：`$x = & lceda-pro --help` 返回空。在 PowerShell 里必须用管道 `| Out-String` 或 `Start-Process -Wait -RedirectStandardOutput`。**工具内部调用一律走 child_process 直接读 pipe，不经 PowerShell。**
2. **未启动客户端时 `doctor` 返回 `connected:false`**：
   ```json
   {"ok":true,"value":{"endpoint":"JLCEDAProf2d20dee","connected":false,"bridgeVersion":null}}
   ```
   注意 `ok:true` 但 `connected:false`——**不能把 `ok` 当作可用性判断**，必须同时校验 `connected`。这条直接对应 `docs/03` 的 `E_NO_CLIENT` 分支。

## 5. 对实现计划的影响

- W2 数据层的入口从"source 命令"改为"`invoke` + `doc api` 查到的函数签名"，工作量不变。
- 启动自检序列确定为：`doctor`（校验 `connected`）→ `mode query` → `functions` → `open --headless` → `session close`。
- 新增一条 README 故障排查：安装路径含中文时检测脚本可能失效，用 `--client-path` 显式指定。

## 6. 端到端实测：无窗口建工程成功（2026-12-09 00:20）

```bash
lceda-pro activate                     # {"status":"activated"}
lceda-pro doctor                       # connected:true, versionMatch:true
lceda-pro open --headless true         # 返回 sessionId（无窗口）
lceda-pro invoke --session <sid> --code-file create-project.js
```

结果：

```json
{"ok":true,"value":{"uuid":"f073368a...5843","info":{...},"state":"notLoaded"}}
```

创建参数要点：`projectName` 只允许 `a-zA-Z0-9-`，中文只能放在 `projectFriendlyName`。工程落到：

```
C:\Users\<user>\Documents\LCEDA-Pro\projects\<工程友好名>\<工程友好名>.eprj3
```

## 7. 关键发现：`.eprj3` 是**文件夹化、行式 JSON** 格式

打开工程并触发文档初始化后，磁盘结构变成：

```
<工程名>/
├── <工程名>.eprj3          工程索引 JSON（boards/pcb_count/format:"folder"）
├── eprj3-intro.md          官方格式说明（自动生成）
├── sch/Schematic1/
│   ├── P1.esch2            原理图页源（81K，行式 JSON）
│   ├── Schematic1.ecfg     设计规则配置
│   └── Schematic1.evar     装配变体
├── pcb/PCB1.epcb2          PCB 源（行式 JSON）
└── panel/Panel1.epan2      面板源
```

`.epcb2` 每行一条 JSON 记录，靠 `type` 区分：

```
{"type":"DOCHEAD","ticket":4}||{"docType":"PCB","uuid":"817148e0...","editVersion":"4.1.126"}|
{"type":"META","ticket":4,"id":"META"}||{"title":"PCB1","board":"6e50d9171d58aa4c"}|
```

### 这条发现推翻了原架构（ADR-001）

| | 原方案 | 新方案 |
|---|---|---|
| 读数据 | 必须启动客户端 + 登录 + `invoke` | **直接读磁盘 `.epcb2` / `.esch2` 文本** |
| 评委复现成本 | 要装 EDA、登录、版本对齐 | `npm i` 就能跑，无需 EDA |
| CI | 跑不了 | 可跑 |
| 只读承诺 | 靠代码自觉 | 天然成立（只做文件读取） |

**结论：采用双模读取器（dual-mode reader）。**
- `--data-source file`（默认）：直接解析磁盘源文件，无依赖。**评委和 CI 走这条。**
- `--data-source live`：通过 `invoke` 读运行中编辑器，用于"改版后即时复检"场景，也是作品演示的亮点。

这个改动同时消掉了原计划最大的风险（"PCB source 是 alpha，可能读不全"）——文件格式是稳定的文本，读不全可以自己补。

## 8. 其他实测坑

1. `session close` 的参数是 `--session <id>`，不是 `--id`（`--id` 报 `INVALID_ARGS: session is required`）。
2. **批量 `open` 必须带 `--destroy true`**，否则每开一次泄漏一个完整编辑器窗口并常驻一个 renderer。实测两次 open 后必须显式销毁，否则 `session list` 里长期挂着 `alive`。
3. 新建工程**不初始化任何文档**，但**打开**工程时会自动带出 `Board1` + `Schematic1`(含页 `P1`) + `PCB1`。此时 `createSchematic()` / `createPcb()` 返回 `undefined`（看起来像失败），实际文档已存在。**判空逻辑必须回读 `getAllSchematicsInfo()` 确认，不能凭返回值判定失败。**
4. 工程树是异步更新的，写完文档立刻读会拿到旧数据，需 `waitForReady()` + 延时回读。

## 9. 待补测

- [x] `open --headless` 打开工程后文档是否落盘 → 已确认落盘（见 §7）
- [x] `.epcb2` 中走线/过孔记录的确切字段 → 已确认（见 §10），规则可完全走文件读取
- [ ] `PAD` / `POUR` / `POLYLINE(板框)` 记录的确切字段（决定阻焊桥、板边距离、孤铜三条规则）
- [ ] `ISCH_SourceDrcCheckResult` 的字段能否直接映射到 `Finding.severity`
- [ ] 4 层板与 2 层板在源数据结构上的差异
- [ ] 会话关闭后工程目录哈希是否变化（证明"只读"承诺）

## 10. `.epcb2` 走线/过孔字段实测（已定型）

用 API 造出 6 条走线 + 4 个过孔后回读磁盘文件，记录如下（`头部||负载|`）：

```json
{"type":"LINE","ticket":426,"id":"b5ff8a3700761a87"}||{"partitionId":"","groupId":0,"netName":"","layerId":1,"startX":10,"startY":10,"endX":30,"endY":10,"width":0.25,"locked":false,"zIndex":-1}|
{"type":"VIA","ticket":432,"id":"9db7270c63c08347"}||{"partitionId":"","groupId":0,"netName":"","ruleName":"","centerX":12,"centerY":34,"holeDiameter":0.3,"viaDiameter":0.6,"viaType":"NORMAL","topSolderExpansion":null,"bottomSolderExpansion":null,"locked":false,"unusedInnerLayers":[],"propagationDelay":0}|
```

要点：
- 单位 **mm**，层用数字 ID（TOP=1 / BOTTOM=2 / BOARD_OUTLINE=11，取自 `EPCB_LayerId`）。
- 环宽要自己算：`(viaDiameter - holeDiameter) / 2`，文件里没有现成字段。
- 一个 159 行的板子共 24 种记录类型（`LAYER` 60 条、`PRIMITIVE` 53 条、`RULE` 16 条…），几何只关心 `LINE/VIA/PAD/POLYLINE/POUR`。

### 端到端验证（这就是 W2 的验收）

```bash
node src/cli/index.mjs dump  "$P"   # tracks=6 vias=4 minTrackWidth=0.076 minViaAnnulus=0.02
node src/cli/index.mjs check "$P"   # P0=2（DFM-W01 @(10,26) · DFM-V02 @(24,34)），exit=1
```

两条命中坐标与生成时埋点的坐标完全一致 → **文件读取路径可信**，不需要启动编辑器。

### 造数据的方法（可复用，W4 造 case 用这个）

`invoke` 调 `eda.pcb_PrimitiveLine.create(net, layer, x1, y1, x2, y2, width)` 与
`eda.pcb_PrimitiveVia.create(net, x, y, holeDiameter, viaDiameter)`，再 `eda.pcb_Document.save()`。
**前提：必须先用 `eda.dmt_EditorControl.openDocument(pcbUuid)` 激活 PCB 文档**，否则报
`Cannot read properties of null (reading 'primitiveId')`——这是最容易踩的坑。

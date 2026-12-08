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

## 6. 待补测

- [ ] `open --headless` 打开真实工程后，`invoke` 取走线坐标与宽度的实际返回结构
- [ ] `ISCH_SourceDrcCheckResult` 的字段能否直接映射到 `Finding.severity`
- [ ] 4 层板与 2 层板在源数据结构上的差异
- [ ] 会话关闭后工程目录哈希是否变化（证明"只读"承诺）

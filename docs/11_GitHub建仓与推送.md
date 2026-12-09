# GitHub 建仓与推送

> 状态：本地已就绪。分支 `main`，20 条提交，61 个跟踪文件，`.git` 840 KB，无敏感文件泄漏。
> 唯一卡点：本机到 `github.com` 的出网被阻断（诊断见 §1）。

---

## 1. 通道诊断（2026-12-09 实测）

| 目标 | 结果 | 判定 |
|---|---|---|
| `https://github.com` | `http=000`，0.23–0.37 s 速断 | TCP 443 被拦 |
| `https://api.github.com` | `http=000`，0.19 s 速断 | 同上 |
| `ssh.github.com:443` | TCP 握手成功，**收不到 SSH banner** | 握手后被干扰（非可用通道） |
| `github.com:22` | 无 banner | 阻断 |
| `https://gitee.com` | `http=200`，0.82 s | **可用** |
| `https://www.workbuddy.cn` | `http=200` | 网络本身正常 |

**关键判断：**

1. **不是 DNS 污染**。`nslookup github.com` 返回 `20.6.7.17`，是 GitHub 真实 Azure 地址。
   → 改 hosts、换 DNS（114 / 8.8.8.8）**无效**，别浪费时间。
2. **不是封号**。0.19 s 的 RST 发生在 TLS 之前，与账号无关。注册新号也一样。
3. **是 TCP 层阻断**，走 HTTPS 和 SSH 都被拦。
4. 我这里的 shell 带沙箱代理（`http_proxy=127.0.0.1:50438`），绕开代理直连同样 000。
   → 但这是**当前 shell 的出口**，不等于你本机浏览器也一样。

**你自己先验一下（30 秒）：**

```bash
curl -s -o /dev/null -w "%{http_code}\n" --max-time 8 https://github.com
```

- 返回 `200` / `301` → 走 **路径 A**，5 分钟搞定。
- 返回 `000` → 走 **路径 C**（Gitee 中转，今天就能落地，且保留全部 20 条提交历史）。

---

## 2. 路径 A：网络可用 → 标准推送

### A1. 网页建仓

打开 <https://github.com/new>，按下表填：

| 字段 | 值 |
|---|---|
| Repository name | `dfm-guard` |
| Description | `Bridgeguard — DFM check & AI claim verification for JLCEDA Pro projects` |
| Visibility | **Public**（赛事要求公开，且 CI 徽章、评委复核都需要） |
| Add a README file | **不勾** |
| Add .gitignore | **不勾** |
| Choose a license | **不勾** |

> 三个"不勾"很重要：勾任何一个都会在远端产生一条初始提交，push 时会非快进冲突（`rejected — fetch first`）。

### A2. 建 Token（HTTPS 密码已废弃）

`Settings` → `Developer settings` → `Personal access tokens` → `Tokens (classic)` → `Generate new token (classic)`

- Note: `dfm-guard-push`
- Expiration: 90 days
- Scopes: 只勾 **`repo`**

生成后**立刻复制**（只显示一次），形如 `ghp_xxxxxxxx`。

### A3. 推送

```bash
cd "C:/Users/子城遴赴/WorkBuddy/2026-12-08-23-23-08/eda-dfm-guard"
git remote add origin https://github.com/<你的用户名>/dfm-guard.git
git push -u origin main
```

提示 `Username` 填 GitHub 用户名，`Password` 填 **token**（不是登录密码）。

首次 push 会弹出 Windows 凭据管理器，选 `Git Credential Manager` 存储，之后免输。

### A4. 收尾三项

```bash
# 1. 把仓库地址写进 README（评委从帖子跳过来要先看到）
#    手工编辑 README 第 4 行下方，加：仓库：https://github.com/<用户名>/dfm-guard

# 2. 确认 CI 起来了（推完 1~2 分钟）
#    浏览器打开 https://github.com/<用户名>/dfm-guard/actions

# 3. 打 tag，赛事评审常看版本
git tag -a v0.3.0 -m "v0.3.0: 8 条 DFM 规则 + 外部验证钩子 + MCP server"
git push origin v0.3.0
```

### A5. 如果用 gh CLI（更省事）

```bash
winget install --id GitHub.cli        # 已装可跳过
gh auth login                          # 选 HTTPS → 浏览器授权
gh repo create dfm-guard --public --source=. --remote=origin --push
```

一步完成建仓 + 推送 + 设 upstream。

---

## 3. 路径 B：终端不通、但浏览器能开 GitHub

不需要终端联网，靠网页上传。**缺点：丢 commit 历史**（变成一条 initial commit），"连续提交记录"这条赛事加分点会失效。**仅在 A/C 都失败时用。**

```bash
cd "C:/Users/子城遴赴/WorkBuddy/2026-12-08-23-23-08/eda-dfm-guard"
# 生成一份干净归档（只含已跟踪文件，自动排除 node_modules / work / reports/local）
git archive --format=zip -o ../dfm-guard-src.zip HEAD
```

浏览器建仓（同 A1，三个"不勾"）→ 仓库页点 `uploading an existing file` →
**把 zip 解压后的文件夹整体拖进去**（GitHub 支持拖目录，保留层级）→ Commit changes。

> 61 个文件，体积 <1 MB，不会触发网页上传限制（单文件 25 MB / 单次 100 文件）。

---

## 4. 路径 C：Gitee 中转 → GitHub Import（推荐兜底）

`gitee.com` 实测 `200`，国内直连无需任何特殊手段。**保留全部 20 条提交历史和作者信息**，比路径 B 好一个量级。

### C1. Gitee 建仓并推送

打开 <https://gitee.com/projects/new>：

| 字段 | 值 |
|---|---|
| 仓库名称 | `dfm-guard` |
| 是否开源 | **公开** |
| 初始化仓库 | **不勾**（同 A1 理由） |
| 语言 / .gitignore / 许可证模板 | 全部不选 |

```bash
cd "C:/Users/子城遴赴/WorkBuddy/2026-12-08-23-23-08/eda-dfm-guard"
git remote add gitee https://gitee.com/<你的Gitee用户名>/dfm-guard.git
git push -u gitee main
```

> Gitee 推送公开仓库需**实名认证**（个人设置 → 实名认证，身份证 + 人脸，通常几分钟）。没认证会报 `403`。

### C2. 从 Gitee 导入到 GitHub（浏览器操作，GitHub 服务端拉取）

打开 <https://github.com/new/import>：

| 字段 | 值 |
|---|---|
| Your old repository's clone URL | `https://gitee.com/<你的Gitee用户名>/dfm-guard.git` |
| Repository name | `dfm-guard` |
| Privacy | **Public** |

点 `Begin import`。仓库 840 KB，通常 30 s 内完成。

> 这一步是 **GitHub 的服务器去拉 Gitee**，你的本机不参与，所以本机到 GitHub 不通**不影响**。
> 这是本路径成立的全部原因。

导入完成后：

```bash
cd "C:/Users/子城遴赴/WorkBuddy/2026-12-08-23-23-08/eda-dfm-guard"
git remote add origin https://github.com/<你的GitHub用户名>/dfm-guard.git
git fetch origin
git branch --set-upstream-to=origin/main main
```

后续网络恢复时，日常同步就是 `git push origin main`。

### C3. 长期维持双远端

```bash
# 平时两边都推，GitHub 不通时至少 Gitee 是活的
git remote set-url --add --push origin https://github.com/<用户名>/dfm-guard.git
git remote set-url --add --push origin https://gitee.com/<用户名>/dfm-guard.git
```

---

## 5. 常见错误对照

| 报错 | 原因 | 解法 |
|---|---|---|
| `http=000` / `Failed to connect ... port 443` | TCP 层阻断 | 换出口（手机热点最有效）或走路径 C |
| `remote: Support for password authentication was removed` | 用了账号密码 | 改用 token（A2） |
| `! [rejected] main -> main (fetch first)` | 建仓时勾了 README/license | `git pull --rebase origin main` 后重推；或删仓重建，三个"不勾" |
| `Permission denied (publickey)` | 配了 SSH remote 但没 key | 改 HTTPS：`git remote set-url origin https://...` |
| `Author identity unknown` | 未配 `user.name` / `user.email` | 本仓库已配好（`dfm-guard <dev@local>`），换机器后须重配 |
| Gitee `403` | 未实名 | 个人设置 → 实名认证 |
| GitHub Import 卡 `Importing` | 源仓库过大或私有 | 本项目 840 KB 不会；若卡住重试一次 |

---

## 6. 当前 Git 身份说明

历史 20 条提交的作者统一为 `dfm-guard <dev@local>`（仓库级配置，非全局）。

- 推上 GitHub 后，这些提交**不会**关联到你的 GitHub 头像 —— 只显示 `dfm-guard`。
- **不建议**批量 `--reset-author` 改写：会重算全部 commit hash，破坏"立项日至今连续提交"的可验证性。
- 若日后想关联账号，从下一条提交起把配置改为 `你的GitHub用户名` + `用户名@users.noreply.github.com` 即可，历史保持不变。

---

## 7. 推上去之后立刻做的三件事

1. **Actions 变绿** — `https://github.com/<用户名>/dfm-guard/actions`，Node 18/20/22 三档 + 案例快照 diff + MCP 冒烟应全过。红了说明 CI 有环境假设，先修。
2. **README 首屏可读** — GitHub 渲染的就是 `README.md`，评委第一眼看到的和本地一致；确认表格、Mermaid、代码块都没渲染错。
3. **仓库地址回填** — 报名表、社区帖（`docs/09`）、视频简介（`docs/08`）三处都要替换成真实 URL。

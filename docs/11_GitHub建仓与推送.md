# GitHub 建仓与推送

> 本地状态：分支 `main`，21 条提交，61 个跟踪文件，`.git` 840 KB，无敏感文件，单测 36/36 通过。
> 网络状态：**GitHub 直连可用**（实测见 §1）。唯一缺的是本机没装 `git.exe`。

---

## 1. 网络与工具链实测（2026-12-09）

### 1.1 网络：可用

| 测法 | 结果 | 说明 |
|---|---|---|
| `Invoke-WebRequest https://github.com` | **HTTP 200** | PowerShell 走 WinINet，`ProxyEnable=0` 即直连，通 |
| `git ls-remote https://github.com/octocat/Hello-World.git` | **成功返回 3 个 refs** | git 协议栈直连 GitHub 正常 |
| `curl.exe https://github.com` | `000` | **不代表网络**——见下 |

**`curl.exe` 返回 000 的三个原因，与 GitHub 无关：**

1. 我这个执行环境注入了 `HTTP_PROXY=http://127.0.0.1:5xxxx`（端口每次不同），那个本地代理连不上 GitHub。
2. 系统级 `ProxyEnable=0`，即 Windows 真实网络是直连。
3. 沙箱对 `curl.exe` 的出网有限制，`--noproxy '*'` 也照拦；同一时刻 `Invoke-WebRequest` 与 `git` 都通。

> 教训：**判断 GitHub 可达性用 `Invoke-WebRequest` 或 `git ls-remote`，不要用 `curl.exe`。**
> 之前"GitHub 被阻断"的结论是 curl 造成的假象，已作废。

### 1.2 工具链：缺 git.exe

```
/mingw64/bin/git        ← WorkBuddy 内置 MinGW，仅在我的执行环境可用
C:\Program Files\Git\  ← 不存在
PATH 中无任何 git 相关项
```

所以在你自己的 PowerShell / CMD 里敲 `git` 一定是：

```
git : 无法将"git"项识别为 cmdlet、函数、脚本文件或可运行程序的名称
```

**安装（一条命令，约 50 MB）：**

```powershell
winget install --id Git.Git -e --source winget
```

装完**关掉所有终端窗口重开**（PATH 在进程启动时读取，不重开不生效）。验证：

```powershell
git --version        # 期望 git version 2.x.x
```

### 1.3 你截图里那条命令为什么报错

```powershell
curl -s -o /dev/null -w "%{http_code}\n" --max-time 8 https://github.com
```

| 问题 | 原因 |
|---|---|
| `缺少参数"SessionVariable"` | PowerShell 里裸写 `curl` 命中的是 **`Invoke-WebRequest` 的别名**，不是 curl 程序。它没有 `-s -o -w` 这些参数 |
| `%{http_code}` 没被当成字符串 | PowerShell 会尝试解析 `{...}` |
| `/dev/null` 不存在 | Windows 的空设备是 `NUL` |

**PowerShell 里的正确写法：**

```powershell
# 显式带 .exe，绕开别名
curl.exe --noproxy "*" -s -o NUL -w "HTTP=%{http_code}`n" --max-time 10 https://github.com

# 或者干脆用原生命令（推荐，走直连）
try { (Invoke-WebRequest https://github.com -UseBasicParsing -TimeoutSec 10).StatusCode } catch { $_.Exception.Message }
```

（`curl.exe` 在本机可能仍受出网限制返回 000，此时以 `Invoke-WebRequest` 的结果为准。）

---

## 2. 路径 A：装 git 后自己推（推荐，最稳）

### A1. 网页建仓

打开 <https://github.com/new>：

| 字段 | 值 |
|---|---|
| Repository name | `dfm-guard` |
| Description | `Bridgeguard — DFM check & AI claim verification for JLCEDA Pro projects` |
| Visibility | **Public**（赛事要求公开，评委要能复核） |
| Add a README file | **不勾** |
| Add .gitignore | **不勾** |
| Choose a license | **不勾** |

> 三个"不勾"是硬要求。勾任何一个都会在远端生成一条初始提交，push 时直接
> `! [rejected] main -> main (fetch first)`，还得 `git pull --rebase` 一次。
> LICENSE 我们仓库里已经有了（MIT），不需要网页生成。

### A2. 建 Token

`Settings` → `Developer settings` → `Personal access tokens` → `Tokens (classic)` → `Generate new token (classic)`

- Note：`dfm-guard-push`
- Expiration：90 days
- Scopes：只勾 **`repo`**

生成后立刻复制，形如 `ghp_xxxxxxxxxxxx`（只显示一次，页面关掉就再也看不到）。

### A3. 推送

```powershell
cd "C:\Users\子城遴赴\WorkBuddy\2026-12-08-23-23-08\eda-dfm-guard"
git remote add origin https://github.com/<你的用户名>/dfm-guard.git
git push -u origin main
```

弹窗问凭据时：**Username 填 GitHub 用户名，Password 填 token**（不是登录密码）。
选 `Git Credential Manager` 存储，之后免输。

### A4. 收尾

```powershell
# 1. 版本 tag（评审常看）
git tag -a v0.3.0 -m "v0.3.0: 8 条 DFM 规则 + 外部验证钩子 + MCP server"
git push origin v0.3.0

# 2. CI 是否变绿
start https://github.com/<用户名>/dfm-guard/actions

# 3. 回填仓库地址到 README / 报名表 / docs/09 社区帖 / docs/08 视频简介
```

### A5. gh CLI 一条龙（装完 git 之后）

```powershell
winget install --id GitHub.cli -e
gh auth login                                   # HTTPS → 浏览器授权
gh repo create dfm-guard --public --source=. --remote=origin --push
```

建仓 + 推送 + 设 upstream 一步完成，不用手建 token。

---

## 3. 路径 B：不装 git，由我代推

我这边 `git` 与网络都可用（`git ls-remote` 已实测成功）。你若不想装 Git for Windows，可以：

1. 网页建空仓（同 A1，三个"不勾"）。
2. 建 token（同 A2，只勾 `repo`）。
3. 把 **仓库 URL + token** 给我，我执行推送。
4. 我推完**立即把 token 从 `.git/config` 中移除**（remote 改回不带凭据的 URL），并提示你到 GitHub 页面 Revoke 该 token。

> 这一条不主动做，因为 token 等同账号写权限。愿意走就说一声。

---

## 4. 路径 C：Gitee 中转（仅在 GitHub 真的不可达时）

`gitee.com` 实测 `200`，国内直连无需特殊手段。**能保住全部 21 条提交历史**，比网页上传 zip 强得多。

```powershell
git remote add gitee https://gitee.com/<你的Gitee用户名>/dfm-guard.git
git push -u gitee main
```

然后 <https://github.com/new/import> 填 Gitee 的 clone URL → `Begin import`。

> 这一步是 **GitHub 服务器去拉 Gitee**，你的本机不参与，所以本机不通也不影响。
> Gitee 推公开仓库需实名认证，否则 `403`。

**当前不需要走这条**，§1 已证明 GitHub 可直连。留着当备案。

---

## 5. 报错对照

| 报错 | 原因 | 解法 |
|---|---|---|
| `git : 无法将"git"项识别为...` | 未装 Git for Windows | `winget install --id Git.Git -e`，重开终端 |
| `curl : 缺少参数"SessionVariable"的某个参数` | `curl` 是 `Invoke-WebRequest` 别名 | 写 `curl.exe`，或用 `Invoke-WebRequest` |
| `remote: Support for password authentication was removed` | 用了账号密码 | 改用 token（A2） |
| `! [rejected] main -> main (fetch first)` | 建仓时勾了 README/license/gitignore | `git pull --rebase origin main` 后重推 |
| `Permission denied (publickey)` | remote 是 SSH 但没配 key | `git remote set-url origin https://...` 改回 HTTPS |
| `Author identity unknown` | 未配 `user.name`/`user.email` | 本仓库已配 `dfm-guard <dev@local>`；换机器须重配 |
| `Failed to connect ... port 443` | 真的连不上 | 先按 §1.3 正确测一遍，再换手机热点 |
| `src refspec main does not match any` | 分支还叫 `master` | `git branch -M main` 补齐 |

---

## 6. Git 身份说明

历史 21 条提交作者统一为 `dfm-guard <dev@local>`（仓库级配置）。

- 推上去后这些提交**不会**关联到你的 GitHub 头像，只显示 `dfm-guard`。
- **不建议**批量 `--reset-author`：会重算全部 commit hash，破坏"立项日至今连续提交"的可验证性。
- 想关联账号，从**下一条**提交起把配置改成 `你的用户名` + `用户名@users.noreply.github.com`，历史保持不动。

---

## 7. 推完立刻核对三件事

1. **Actions 变绿** — Node 18/20/22 三档矩阵 + 案例快照 diff + MCP 冒烟。红了先修，再发帖。
2. **README 首屏** — GitHub 渲染结果要和本地一致，表格 / 代码块 / 相对链接都不能坏。
3. **仓库地址回填** — 报名表、`docs/09` 社区帖、`docs/08` 视频简介三处。

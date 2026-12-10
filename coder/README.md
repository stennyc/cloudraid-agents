# Coder 接入

Coder 的**外部 MCP 服务器仅支持 HTTP 传输**（`streamable_http` 或 `sse`），不支持直接拉起 stdio 进程。
因此这里用桥的 **HTTP 反向代理模式**：桥在 `127.0.0.1:39322` 暴露一个稳定的 HTTP 端点，并在每次请求时注入 CloudRaids 的最新令牌。

```
Coder Agent ──HTTP──▶ 127.0.0.1:39322（桥 --http）──HTTP+Bearer──▶ CloudRaids 127.0.0.1:39321
```

## 前置：启动反向代理

在**运行 CloudRaids 的同一台机器**上常驻运行：

```bash
node /ABSOLUTE/PATH/TO/cloudraid-agents/scripts/mcp-bridge.js --http 39322
```

- 代理端点：`http://127.0.0.1:39322/`
- 仅接受回环来源的请求；上游令牌轮换对 Coder 透明。
- 部署到服务器上请用 systemd / Windows 服务 / nssm 保持常驻，或参考仓库根 README 的常驻说明。

## 在 Coder 中注册

**Admin settings → AI → Coder Agents → MCP servers**（`/ai/settings/mcp-servers`）→ **Add server**：

| 字段          | 填写值                                                      |
| ------------- | ----------------------------------------------------------- |
| display_name  | `CloudRaids`                                                |
| slug          | `cloudraids`（自动生成即可）                                |
| description   | 本机 CloudRaids 网盘（文件/相册/歌单/笔记/影视/分享/RAID）  |
| icon_url      | 可选                                                         |
| url           | `http://127.0.0.1:39322/`                                   |
| transport     | `streamable_http`                                            |
| enabled       | 开                                                           |
| availability  | `default_on` 或 `force_on`（按需）                          |

**鉴权**：选 **None（无鉴权）**。
令牌已由桥注入，Coder 侧无需再配置 API key / header / OAuth2。桥本身只放行回环地址。

如需限制工具范围，可用 `tool_allow_list` / `tool_deny_list`，例如只放行只读浏览：

```
cloud_list_accounts, cloud_list_files, files_list, album_list, playlist_list, note_list, note_search, video_search
```

## 关于网络可达性（重要）

CloudRaids 的 MCP 服务器**只监听 127.0.0.1**，桥也只允许回环访问。所以只有当 Coder Agent 与 CloudRaids
运行在**同一台机器**时才能直连 `127.0.0.1`。

- 若 Coder Agent 在远端 workspace 容器里执行，`127.0.0.1` 指向的是容器而非你的电脑，无法直接打通。
- 变通：在运行 CloudRaids 的机器上跑桥并做安全隧道（如 SSH 反向隧道）把 `39322` 映射到 workspace，
  再把 `url` 指向隧道地址；或改用支持 stdio 的本地 Agent（Claude Code / Hermes / OpenClaw）。

## 若 Agent 与 CloudRaids 同机（本地 coder CLI）

本机 `coder` CLI 在 workspace 内，若它所在的机器就是 CloudRaids 机器，可直接用 stdio 桥：

```bash
coder mcp add cloudraids --command node --arg /ABSOLUTE/PATH/TO/cloudraid-agents/scripts/mcp-bridge.js
```

（具体子命令以你所用 `coder` 版本为准，可用 `coder mcp --help` 查看。）

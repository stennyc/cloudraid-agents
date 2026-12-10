# cloudraid-agents

把**本机 CloudRaids 网盘**内置的 MCP 服务器接入各类 AI Agent —— 给 Agent 一个网盘。

一个零依赖的共享桥 + 各家 Agent 的现成配置。支持：

| Agent                                  | 传输   | 接入方式                                             |
| -------------------------------------- | ------ | ---------------------------------------------------- |
| [Claude Code](#claude-code)            | stdio  | 插件（`.claude-plugin` + `.mcp.json`）               |
| [Claude Desktop](#claude-desktop)      | stdio  | `claude_desktop_config.json`                         |
| [Hermes](#hermes)（Nous Research）     | stdio  | `~/.hermes/config.yaml` → `mcp_servers`              |
| [OpenClaw](#openclaw)                  | stdio  | `~/.openclaw/openclaw.json` → `mcpServers`           |
| [Coder](#coder)                        | HTTP   | 桥的 `--http` 反向代理 + Admin MCP servers 配置      |

> 已有一个 DSH 版本：<https://github.com/stennyc/dsh-cloudraid>。本仓库是它的**多 Agent 通用版**，
> 覆盖范围更广，且桥会**直接从 CloudRaids 发现文件读取端口与令牌**，App 重启后令牌轮换无需重配。

## 工作原理

CloudRaids 桌面/移动端在内置设置里开启「AI 接入（MCP）」后，会在本机 `127.0.0.1` 上起一个 MCP 服务器
（默认端口 `39321`，Bearer 令牌鉴权），并写出一个**发现文件**：

| 平台    | 发现文件路径                                          |
| ------- | ----------------------------------------------------- |
| Windows | `%LOCALAPPDATA%\CloudRaids\mcp_endpoint.json`         |
| 其它    | `~/.cloudraids/mcp_endpoint.json`                     |

```json
{ "name": "cloudraids-mcp", "protocol": "jsonrpc-http", "host": "127.0.0.1",
  "port": 39321, "path": "/", "token": "…", "pid": 1234, "updatedAt": "…" }
```

各家 Agent 大多只会拉起 stdio 进程，因此本仓库提供一个**零依赖桥**
[`scripts/mcp-bridge.js`](./scripts/mcp-bridge.js)，把 stdio ↔ HTTP 互转：

```
AI Agent ──stdio──▶ mcp-bridge.js ──HTTP+Bearer──▶ CloudRaids 127.0.0.1:39321
                        ▲
                        └─ 每次请求都重读发现文件 → 端口/令牌轮换自动生效
```

```
                        ┌── stdio 模式（默认）→ Claude Code / Claude Desktop / Hermes / OpenClaw
mcp-bridge.js ──────────┤
                        └── --http 模式（反向代理）→ Coder 等仅支持 HTTP 的客户端
```

## 前置条件

1. 已安装 **CloudRaids 客户端**，并在设置中开启 **AI 接入（MCP）**（保持 App 运行）。
2. **Node.js ≥ 18**（桥零依赖，无需 `npm install`）。
3. 把本仓库放到一个**固定目录**，例如 `C:\Users\<你>\cloudraid-agents`。

> 桥与 CloudRaids 必须**运行在同一台机器**：CloudRaids 只监听 `127.0.0.1`，不接受外部连接。

## 快速开始

### 一键打印配置

不想手写绝对路径：

```powershell
node scripts/print-config.mjs            # 打印全部 Agent 的片段
node scripts/print-config.mjs hermes     # 只打印某一个
```

### Claude Code

本仓库本身就是一个 Claude Code 插件（`plugin.json` + `.mcp.json` 已就绪）。

```bash
# 方式 A：作为插件市场安装
claude plugin marketplace add /ABSOLUTE/PATH/TO/cloudraid-agents
claude plugin install cloudraid@cloudraid-agents

# 方式 B：直接从本地目录加载（开发用）
claude --plugin-dir /ABSOLUTE/PATH/TO/cloudraid-agents
```

工具前缀为 `mcp__plugin_cloudraid_cloudraids__<tool>`。详见 [`.mcp.json`](./.mcp.json)。

### Claude Desktop

编辑 `%APPDATA%\Claude\claude_desktop_config.json`（macOS 为
`~/Library/Application Support/Claude/claude_desktop_config.json`），合并：

```json
{
  "mcpServers": {
    "cloudraids": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/cloudraid-agents/scripts/mcp-bridge.js"]
    }
  }
}
```

然后**完全退出并重启** Claude Desktop。详见 [claude-desktop/README.md](./claude-desktop/README.md)。

### Hermes

合并进 `~/.hermes/config.yaml`：

```yaml
mcp_servers:
  cloudraids:
    command: node
    args:
      - /ABSOLUTE/PATH/TO/cloudraid-agents/scripts/mcp-bridge.js
    prompts: false
```

或命令行：`hermes mcp add cloudraids --command node --arg /ABSOLUTE/PATH/TO/.../mcp-bridge.js`。
详见 [hermes/README.md](./hermes/README.md)。

### OpenClaw

合并进 `~/.openclaw/openclaw.json`：

```json
{
  "mcpServers": {
    "cloudraids": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/cloudraid-agents/scripts/mcp-bridge.js"],
      "transport": "stdio"
    }
  }
}
```

或命令行：`openclaw mcp add cloudraids --command node --arg .../mcp-bridge.js`，随后
`openclaw gateway restart`。详见 [openclaw/README.md](./openclaw/README.md)。

### Coder

Coder 的外部 MCP 服务器**仅支持 HTTP**，用桥的反向代理模式：

```bash
node /ABSOLUTE/PATH/TO/cloudraid-agents/scripts/mcp-bridge.js --http 39322
```

在 **Admin settings → AI → Coder Agents → MCP servers** 添加：

| 字段       | 值                        |
| ---------- | ------------------------- |
| url        | `http://127.0.0.1:39322/` |
| transport  | `streamable_http`         |
| auth       | `None`（令牌由桥注入）    |

注意网络可达性：Coder Agent 需与 CloudRaids **同机**；远端 workspace 场景需自行做安全隧道。
详见 [coder/README.md](./coder/README.md)。

## 工具清单（50 个）

| 分组 | 工具 |
| ---- | ---- |
| 云盘账户 | `cloud_list_accounts` `cloud_list_files` `cloud_delete_file` |
| 文件 | `files_upload_batch` `files_list` `files_mkdir` `files_delete` `files_move` `files_copy` `files_transfer` `files_rename` `files_download` |
| 相册 | `album_list` `album_create` `album_update` `album_delete` `album_files` `album_add_files` `album_remove_files` `album_upload_photos` `album_list_device_albums` `album_upload_device_album` |
| 歌单 | `playlist_list` `playlist_create` `playlist_update` `playlist_delete` `playlist_tracks` `playlist_add_tracks` `playlist_remove_tracks` `playlist_move_tracks` `playlist_upload_music` |
| 笔记 | `note_list` `note_get` `note_search` `note_upsert` `note_delete` `note_sync` |
| 影视 | `video_search` `video_categories` `video_sources` `video_cache_dir` `video_download` `video_library_search` |
| RAID | `raid_list_arrays` `raid_list_files` `raid_status` |
| 分享 | `share_create_link` `share_list` `share_update` `share_revoke` |

> 设备系统相册相关工具（`album_list_device_albums` / `album_upload_device_album`）仅在移动端与 macOS 可用；
> Windows 请直接用文件路径上传。

## 环境变量覆盖

| 变量                          | 作用                                       |
| ----------------------------- | ------------------------------------------ |
| `CLOUDRAIDS_ENDPOINT_FILE`    | 指定发现文件路径（发现文件不在默认位置时） |
| `CLOUDRAIDS_HOST`             | 覆盖主机（默认 `127.0.0.1`）               |
| `CLOUDRAIDS_PORT`             | 覆盖端口（默认取发现文件，兜底 `39321`）   |
| `CLOUDRAIDS_TOKEN`            | 覆盖令牌（跳过发现文件）                   |

## --http 反向代理模式

```bash
node scripts/mcp-bridge.js --http 39322
```

- 在 `127.0.0.1:39322` 暴露稳定 HTTP 端点，供只支持 HTTP 的客户端使用；
- 代理每请求重读发现文件并注入最新 `Authorization: Bearer`，对客户端**透明**；
- 仅放行回环来源请求；
- 生产部署建议用 systemd / Windows 服务（nssm）/ 计划任务保持常驻。

## 排错

| 现象                                     | 排查                                                                 |
| ---------------------------------------- | -------------------------------------------------------------------- |
| 工具调用报「无法连接 `127.0.0.1:39321`」  | CloudRaids 是否在运行、是否已在设置里开启 MCP 接入                   |
| 报 401 / 鉴权失败                        | 发现文件缺失或过期；确认路径（见上文表格），或重启 CloudRaids 后重试 |
| 桥启动即退出                             | `node -v` 是否 ≥ 18；配置里的脚本路径是否为**绝对路径**               |
| Coder 侧连不上                           | Agent 与 CloudRaids 是否同机；`--http` 代理是否在运行                 |
| 看不到工具                               | 重启对应 Agent；Claude Desktop 需完全退出再启动                       |

桥的日志走 **stderr**（前缀 `[cloudraid]`），不会污染 stdout 的 JSON-RPC 流。

## 安全说明

- CloudRaids 只监听 `127.0.0.1`，桥也只放行回环来源，**不对公网暴露任何端口**。
- 令牌随 App 重启轮换，且不落盘到本仓库；桥在内存中按请求读取。
- 请勿把发现文件（含明文令牌）复制或提交到版本库。

## 许可

[MIT](./LICENSE)

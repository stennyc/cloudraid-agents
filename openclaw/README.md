# OpenClaw 接入

OpenClaw 通过 `~/.openclaw/openclaw.json` 的 `mcpServers` 段加载 MCP 服务器。

## 步骤

1. 确认 Node.js ≥ 18：`node -v`
2. 把本仓库放到固定目录，例如 `C:\Users\<你>\cloudraid-agents`。
3. 编辑 `~/.openclaw/openclaw.json`，合并 [`openclaw.snippet.json`](./openclaw.snippet.json) 的 `mcpServers` 段。
   若已有 `mcpServers`，只追加 `cloudraids` 这一项。
4. 也可用命令行注册：

   ```bash
   openclaw mcp add cloudraids --command node --arg /ABSOLUTE/PATH/TO/cloudraid-agents/scripts/mcp-bridge.js
   ```

5. 重启网关并验证：

   ```bash
   openclaw gateway restart
   openclaw mcp list
   ```

## 说明

- `transport` 固定为 `stdio`：桥在本机把 stdio 与 CloudRaids 的回环 HTTP 端点互转。
- 令牌随 App 重启轮换，桥每请求都会重读发现文件，**无需**重配。

## 一键打印配置

```powershell
node scripts/print-config.mjs openclaw
```

输出已填好绝对路径的 JSON 片段。

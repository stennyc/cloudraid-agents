# Hermes 接入

Hermes（Nous Research 的 CLI + 消息网关）通过 `~/.hermes/config.yaml` 的 `mcp_servers` 段加载 MCP 服务器。

## 步骤

1. 确认 Node.js ≥ 18：`node -v`
2. 把本仓库放到固定目录，例如 `C:\Users\<你>\cloudraid-agents`。
3. 编辑 `~/.hermes/config.yaml`，合并 [`config.snippet.yaml`](./config.snippet.yaml) 中的 `mcp_servers` 段。
   若已有 `mcp_servers`，只追加 `cloudraids:` 这一项。
4. 也可用命令行注册：

   ```bash
   hermes mcp add cloudraids --command node --arg /ABSOLUTE/PATH/TO/cloudraid-agents/scripts/mcp-bridge.js
   ```

5. 验证：

   ```bash
   hermes mcp list
   ```

## 说明

- `tools.include` 可只放行常用工具，避免一次向模型暴露 50 个工具导致上下文膨胀。
- `prompts: false`：CloudRaids 未提供 MCP prompts，可显式关闭 prompts 探测。
- 令牌随 App 重启轮换，桥每请求都会重读发现文件，**无需**重配。

## 一键打印配置

```powershell
node scripts/print-config.mjs hermes
```

输出已填好绝对路径的 YAML 片段。

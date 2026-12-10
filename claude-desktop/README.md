# Claude Desktop 接入

Claude Desktop 通过本机配置文件直接拉起 stdio 桥，不使用插件机制。

## 步骤

1. 确认已安装 Node.js ≥ 18：`node -v`
2. 把本仓库放到一个固定目录，例如：

   ```
   C:\Users\<你>\cloudraid-agents
   ```

3. 打开（不存在则新建）Claude Desktop 配置：

   | 平台    | 路径                                                              |
   | ------- | ----------------------------------------------------------------- |
   | Windows | `%APPDATA%\Claude\claude_desktop_config.json`                     |
   | macOS   | `~/Library/Application Support/Claude/claude_desktop_config.json` |

4. 把 [`claude_desktop_config.json`](./claude_desktop_config.json) 的内容合并进去，注意：

   - `args` 里的路径必须是**绝对路径**，Windows 用正斜杠 `C:/...` 或双反斜杠 `C:\\...` 都可以；
   - 若已有 `mcpServers` 块，只需追加 `cloudraids` 这一项。

5. 完全退出并重启 Claude Desktop，在输入框的 MCP/工具菜单里应能看到 `cloudraids` 及其工具。

## 一键打印配置

不想手写路径，可运行：

```powershell
node scripts/print-config.mjs claude-desktop
```

它会输出填好绝对路径的 JSON，直接粘贴进配置文件即可。

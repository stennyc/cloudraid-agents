#!/usr/bin/env node
// 打印填好绝对路径的各 Agent 配置片段。
// 用法：node scripts/print-config.mjs [claude-code|claude-desktop|hermes|openclaw|coder|all]

import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const bridge = path.join(__dirname, "mcp-bridge.js");
const repoRoot = path.dirname(__dirname);

// Windows 路径在 JSON 里用正斜杠最省心，Node 也能识别。
const bridgeArg = bridge.split(path.sep).join("/");

const snippets = {
  "claude-code": () =>
    [
      "// 方式 A：作为插件安装（推荐）",
      "//   claude plugin marketplace add " + repoRoot + " && claude plugin install cloudraid@cloudraid-agents",
      "// 方式 B：直接从本地目录加载",
      "//   claude --plugin-dir " + repoRoot,
      "",
      "// .mcp.json 已随仓库提供，内容如下（${CLAUDE_PLUGIN_ROOT} 由 Claude Code 注入）：",
      JSON.stringify(
        { mcpServers: { cloudraids: { type: "stdio", command: "node", args: ["${CLAUDE_PLUGIN_ROOT}/scripts/mcp-bridge.js"] } } },
        null,
        2
      ),
    ].join("\n"),

  "claude-desktop": () =>
    JSON.stringify(
      { mcpServers: { cloudraids: { command: "node", args: [bridgeArg] } } },
      null,
      2
    ),

  hermes: () =>
    [
      "# 合并进 ~/.hermes/config.yaml",
      "mcp_servers:",
      "  cloudraids:",
      "    command: node",
      "    args:",
      "      - " + bridgeArg,
      "    prompts: false",
    ].join("\n"),

  openclaw: () =>
    JSON.stringify({ mcpServers: { cloudraids: { command: "node", args: [bridgeArg], transport: "stdio" } } }, null, 2),

  coder: () =>
    [
      "# 1) 先在本机常驻启动 HTTP 反向代理：",
      "node " + bridgeArg + " --http 39322",
      "",
      "# 2) Coder: Admin settings > AI > Coder Agents > MCP servers > Add server",
      "url:        http://127.0.0.1:39322/",
      "transport:  streamable_http",
      "auth:       None",
      "",
      "# 注意：CloudRaids 仅监听 127.0.0.1，需与 Coder Agent 同机（详见 coder/README.md）。",
    ].join("\n"),
};

const arg = (process.argv[2] || "all").toLowerCase();
const names = arg === "all" ? Object.keys(snippets) : [arg];

const unknown = names.filter((n) => !snippets[n]);
if (unknown.length) {
  process.stderr.write("未知的 Agent: " + unknown.join(", ") + "\n");
  process.stderr.write("可选: " + Object.keys(snippets).join(", ") + " | all\n");
  process.exit(1);
}

process.stderr.write("bridge: " + bridge + "\n\n");
for (const n of names) {
  process.stdout.write("===== " + n + " =====\n" + snippets[n]() + "\n\n");
}

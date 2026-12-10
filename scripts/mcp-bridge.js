#!/usr/bin/env node
// cloudraid-agents —— CloudRaids MCP 通用桥
//
// 零依赖（Node >= 18）。把本机 CloudRaids App 内置的 MCP 服务器
// （回环 127.0.0.1，默认端口 39321，Bearer 令牌鉴权）接进任意支持 MCP 的 AI Agent。
//
// 两种运行模式：
//   1) stdio（默认）：Agent 用 command/args 拉起本桥，桥把 MCP JSON-RPC 从
//      stdin/stdout 代理到 CloudRaids 的 streamable-http 端点。
//   2) HTTP 反向代理：`node mcp-bridge.js --http 39322`
//      在 127.0.0.1:39322 起一个透明反向代理，供只支持 HTTP 传输的客户端（如 Coder）使用，
//      代理每请求注入最新令牌，等价于把「会轮换的令牌」变成一个稳定端点。
//
// 端口与令牌每请求都从 CloudRaids 的发现文件重新读取，App 重启后令牌轮换无需重配：
//   Windows : %LOCALAPPDATA%\CloudRaids\mcp_endpoint.json
//   其它平台 : ~/.cloudraids/mcp_endpoint.json
// 发现文件结构：{ host, port, token, ... }。
//
// 可用环境变量覆盖：
//   CLOUDRAIDS_ENDPOINT_FILE  指定发现文件路径
//   CLOUDRAIDS_HOST / CLOUDRAIDS_PORT / CLOUDRAIDS_TOKEN  直接指定端点/令牌
//
// 转发的方法：initialize / ping / tools/* / resources/* / prompts/* / completion/*，
// 以及 initialized 与 notifications/* 通知。

import { readFileSync } from "node:fs";
import http from "node:http";
import { homedir } from "node:os";
import path from "node:path";

const FORWARD_METHODS = new Set([
  "initialize",
  "ping",
  "tools/list",
  "tools/call",
  "resources/list",
  "resources/read",
  "resources/templates/list",
  "prompts/list",
  "prompts/get",
  "completion/complete",
]);

function endpointFile() {
  if (process.env.CLOUDRAIDS_ENDPOINT_FILE) return process.env.CLOUDRAIDS_ENDPOINT_FILE;
  if (process.platform === "win32") {
    const base = process.env.LOCALAPPDATA || process.env.APPDATA || process.cwd();
    return path.join(base, "CloudRaids", "mcp_endpoint.json");
  }
  return path.join(homedir(), ".cloudraids", "mcp_endpoint.json");
}

function discover() {
  try {
    return JSON.parse(readFileSync(endpointFile(), "utf8"));
  } catch {
    return null;
  }
}

// 每请求解析一次端点：令牌/端口轮换自动生效。
function endpoint() {
  const d = discover() || {};
  return {
    host: process.env.CLOUDRAIDS_HOST || d.host || "127.0.0.1",
    port: Number(process.env.CLOUDRAIDS_PORT || d.port || 39321),
    token: process.env.CLOUDRAIDS_TOKEN || d.token || "",
  };
}

function log(...a) {
  process.stderr.write("[cloudraid] " + a.join(" ") + "\n");
}

// —— 一次 POST 转发 ——
function post(body, extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    const { host, port, token } = endpoint();
    const data = typeof body === "string" ? body : JSON.stringify(body);
    const headers = {
      "Content-Type": "application/json",
      "Content-Length": Buffer.byteLength(data),
      Accept: "application/json, text/event-stream",
      ...extraHeaders,
    };
    if (token) headers.Authorization = "Bearer " + token;
    const req = http.request({ host, port, path: "/", method: "POST", headers }, (res) => {
      let d = "";
      res.on("data", (c) => (d += c));
      res.on("end", () => resolve({ status: res.statusCode, session: res.headers["mcp-session-id"] || null, body: d }));
    });
    req.on("error", reject);
    req.write(data);
    req.end();
  });
}

// CloudRaids 返回体可能是 application/json，也可能是 SSE 帧（data: {...}），两种都解析。
function parseBody(raw) {
  const t = String(raw).trim();
  if (!t) return null;
  if (t.startsWith("{") || t.startsWith("[")) return JSON.parse(t);
  const ev = t.split("\n").find((l) => l.startsWith("data:"));
  if (ev) return JSON.parse(ev.slice(5).trim());
  return null;
}

// —— stdio 模式 ——
function runStdio() {
  let sessionId = null;
  let seq = 1;
  let buf = "";

  function write(obj) {
    process.stdout.write(JSON.stringify(obj) + "\n");
  }

  // 返回 'ok' | 'auth' | 'net'
  async function forward(body, isNotification, id) {
    let r;
    try {
      r = await post(body, sessionId ? { "Mcp-Session-Id": sessionId } : {});
    } catch {
      return "net";
    }
    if (r.session) sessionId = r.session;
    if (r.status === 202) {
      if (!isNotification) write({ jsonrpc: "2.0", id, result: {} });
      return "ok";
    }
    if (r.status === 401) return "auth";
    if (r.status !== 200) {
      let j = null;
      try { j = parseBody(r.body); } catch {}
      const message = "cloudraids HTTP " + r.status + ": " + (j ? JSON.stringify(j) : String(r.body).slice(0, 200));
      if (!isNotification) write({ jsonrpc: "2.0", id, error: { code: -32000, message } });
      else log(message);
      return "ok";
    }
    const j = parseBody(r.body);
    if (!isNotification) {
      write(j || { jsonrpc: "2.0", id, error: { code: -32000, message: "unparseable cloudraids response: " + String(r.body).slice(0, 200) } });
    } else if (j && j.error) {
      log("cloudraids error:", JSON.stringify(j.error));
    }
    return "ok";
  }

  function handle(msg) {
    const method = msg.method || "";
    const isNotification = msg.id === undefined;

    if (method === "initialized" || method.startsWith("notifications/")) {
      forward({ jsonrpc: "2.0", method: "notifications/initialized", params: msg.params || {} }, true, null);
      return;
    }
    if (!FORWARD_METHODS.has(method)) {
      if (!isNotification) {
        write({ jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: "method not forwarded: " + method } });
      }
      return;
    }
    const id = msg.id !== undefined ? msg.id : seq++;
    const body = { jsonrpc: "2.0", id, method, params: msg.params || {} };
    forward(body, false, id).then((res) => {
      if (res === "auth") {
        log("401 —— 令牌可能已轮换，重读发现文件后重试一次");
        setTimeout(() => {
          forward(body, false, id).then((r2) => {
            if (r2 === "auth") {
              const { token } = endpoint();
              write({
                jsonrpc: "2.0",
                id,
                error: {
                  code: -32001,
                  message: "cloudraids 鉴权失败：" + (token ? "发现文件中的令牌被拒绝（" + endpointFile() + "）" : "未找到发现文件，请确认 CloudRaids 已开启 AI 接入（" + endpointFile() + "）"),
                },
              });
            }
          });
        }, 300);
      } else if (res === "net") {
        const { host, port } = endpoint();
        write({
          jsonrpc: "2.0",
          id,
          error: { code: -32000, message: "无法连接 cloudraids " + host + ":" + port + "（CloudRaids 是否正在运行并已开启 MCP 接入？）" },
        });
      }
    });
  }

  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { log("跳过无法解析的 stdin 行"); continue; }
      handle(msg);
    }
  });
  process.stdin.on("end", () => process.exit(0));

  const { host, port, token } = endpoint();
  log("stdio 桥就绪 -> cloudraids " + host + ":" + port + " token=" + (token ? token.slice(0, 8) + "…" : "(缺失，" + endpointFile() + ")"));
}

// —— HTTP 反向代理模式（供 Coder 等仅支持 HTTP 的客户端）——
function runHttp(port) {
  const server = http.createServer((req, res) => {
    const remote = req.socket.remoteAddress || "";
    const isLoopback = remote === "127.0.0.1" || remote === "::1" || remote === "::ffff:127.0.0.1";
    if (!isLoopback) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "仅允许本机访问" }));
      return;
    }
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const { host, port: targetPort, token } = endpoint();
      const headers = { ...req.headers };
      delete headers.host;
      delete headers["content-length"];
      const body = Buffer.concat(chunks);
      if (body.length) headers["content-length"] = String(body.length);
      if (token) headers.authorization = "Bearer " + token;
      const up = http.request({ host, port: targetPort, path: req.url || "/", method: req.method, headers }, (upRes) => {
        res.writeHead(upRes.statusCode || 502, upRes.headers);
        upRes.pipe(res);
      });
      up.on("error", (e) => {
        res.writeHead(502, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "cloudraids unreachable: " + e.message }));
      });
      if (body.length) up.write(body);
      up.end();
    });
  });

  server.on("error", (e) => {
    log("HTTP 代理启动失败:", e.message);
    process.exit(1);
  });
  server.listen(port, "127.0.0.1", () => {
    log("HTTP 代理就绪 -> http://127.0.0.1:" + port + "/  (上游 cloudraids " + endpoint().host + ":" + endpoint().port + ")");
  });
}

const args = process.argv.slice(2);
const httpIdx = args.indexOf("--http");
if (httpIdx >= 0) {
  runHttp(Number(args[httpIdx + 1] || 39322));
} else {
  runStdio();
}

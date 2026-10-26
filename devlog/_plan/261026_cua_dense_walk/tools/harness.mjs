// usage: node harness.mjs <driverBinary> <pid> <windowId> [argsJson]
import { spawn } from "node:child_process";
const [bin, pid, wid, extra] = process.argv.slice(2);
const child = spawn(bin, ["mcp", "--direct"], { stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, CUA_DRIVER_RS_TELEMETRY_ENABLED: "false", CUA_TELEMETRY_ENABLED: "false", CUA_DRIVER_RS_UPDATE_CHECK: "false", DO_NOT_TRACK: "1" } });
let buf = ""; const waiters = new Map(); let stderr = "";
child.stderr.on("data", d => { stderr += d; });
child.stdout.on("data", d => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (!line.trim()) continue; try { const m = JSON.parse(line); if (m.id != null && waiters.has(m.id)) { waiters.get(m.id)(m); waiters.delete(m.id); } } catch {} } });
let id = 0; const rpc = (method, params) => new Promise(res => { const n = ++id; waiters.set(n, res); child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: n, method, params }) + "\n"); });
const timer = setTimeout(() => { console.log(JSON.stringify({ error: "timeout", stderr: stderr.slice(-2000) })); child.kill(); process.exit(2); }, 60000);
await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "dense-walk-harness", version: "0" } });
child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
const args = { pid: Number(pid), window_id: Number(wid), include_screenshot: false, tree_format: "markdown", ...(extra ? JSON.parse(extra) : {}) };
const t0 = Date.now();
const res = await rpc("tools/call", { name: "get_window_state", arguments: args });
const ms = Date.now() - t0;
const sc = res.result?.structuredContent ?? {};
const md = sc.tree_markdown ?? (res.result?.content ?? []).filter(c => c.type === "text").map(c => c.text).join("\n");
console.log(JSON.stringify({ ms, args, error: res.error ?? (res.result?.isError ? (res.result.content?.[0]?.text ?? "").slice(0, 500) : undefined), truncated: sc.truncated, truncation_reason: sc.truncation_reason, nodes_visited: sc.nodes_visited, nodes_pending: sc.nodes_pending, element_count: sc.element_count, input_found: /AXTextArea "?Enter a message|Enter a message/.test(md), md_lines: md.split("\n").length, md_tail: md.split("\n").slice(-6) }));
if (process.env.DUMP) (await import("node:fs")).writeFileSync(process.env.DUMP, JSON.stringify({ md, sc }, null, 1));
clearTimeout(timer); child.stdin.end(); child.kill(); process.exit(0);


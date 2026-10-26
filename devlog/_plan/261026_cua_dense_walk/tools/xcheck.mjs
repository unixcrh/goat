// usage: node xcheck.mjs <bin> <pid> <wid> [argsJson]  -> prints consistency of markdown [N] vs elements[]
import { spawn } from "node:child_process";
const [bin, pid, wid, extra] = process.argv.slice(2);
const child = spawn(bin, ["mcp", "--direct"], { stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, CUA_DRIVER_RS_TELEMETRY_ENABLED: "false", CUA_TELEMETRY_ENABLED: "false", CUA_DRIVER_RS_UPDATE_CHECK: "false", DO_NOT_TRACK: "1" } });
let buf = ""; const waiters = new Map();
child.stdout.on("data", d => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (!line.trim()) continue; try { const m = JSON.parse(line); if (m.id != null && waiters.has(m.id)) { waiters.get(m.id)(m); waiters.delete(m.id); } } catch {} } });
let id = 0; const rpc = (method, params) => new Promise(res => { const n = ++id; waiters.set(n, res); child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: n, method, params }) + "\n"); });
setTimeout(() => { console.log("timeout"); process.exit(2); }, 60000);
await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "xcheck", version: "0" } });
child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
const res = await rpc("tools/call", { name: "get_window_state", arguments: { pid: Number(pid), window_id: Number(wid), include_screenshot: false, tree_format: "both", ...(extra ? JSON.parse(extra) : {}) } });
const sc = res.result?.structuredContent ?? {}; const md = sc.tree_markdown ?? ""; const els = sc.elements ?? [];
const byIdx = new Map(els.map(e => [e.element_index, e]));
const stack = []; const problems = []; let rows = 0; const order = [];
for (const line of md.split("\n")) {
  const m = line.match(/^( *)- (?:\[(\d+)\] )?(\S+)/); if (!m) continue;
  const depth = m[1].length / 2; while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop();
  if (m[2] != null) { const n = Number(m[2]); rows++; order.push(n); const e = byIdx.get(n); const parent = [...stack].reverse().find(s => s.idx != null);
    if (!e) problems.push("no element " + n); else { if (e.role !== m[3]) problems.push(n + " role " + e.role + " vs " + m[3]); const pe = e.parent_index ?? null; const pl = parent ? parent.idx : null; if (pe !== pl) problems.push(n + " parent " + pe + " vs " + pl); }
    stack.push({ depth, idx: n }); } else stack.push({ depth, idx: null });
}
const ascending = order.every((v, i) => i === 0 || v > order[i - 1]);
console.log(JSON.stringify({ rows, elements: els.length, ascending, problems: problems.slice(0, 10), problemCount: problems.length, truncated: sc.truncated ?? false, summaries: md.split("\n").filter(l => l.includes("(offscreen rows")).map(l => l.trim()) }));
child.kill(); process.exit(0);


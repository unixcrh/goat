import { spawn } from "node:child_process";
const [a, b, pid, wid, extra] = process.argv.slice(2);
async function read(bin) {
  const child = spawn(bin, ["mcp", "--direct"], {
    stdio: ["pipe", "pipe", "pipe"],
    env: {
      ...process.env,
      CUA_DRIVER_RS_TELEMETRY_ENABLED: "false",
      CUA_TELEMETRY_ENABLED: "false",
      CUA_DRIVER_RS_UPDATE_CHECK: "false",
      DO_NOT_TRACK: "1",
    },
  });
  let buf = "";
  const w = new Map();
  child.stdout.on("data", (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const l = buf.slice(0, i);
      buf = buf.slice(i + 1);
      try {
        const m = JSON.parse(l);
        if (m.id != null && w.has(m.id)) {
          w.get(m.id)(m);
          w.delete(m.id);
        }
      } catch {}
    }
  });
  let id = 0;
  const rpc = (method, params) =>
    new Promise((r) => {
      const n = ++id;
      w.set(n, r);
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: n, method, params }) + "\n");
    });
  await rpc("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "cmp", version: "0" },
  });
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
  const t0 = Date.now();
  const res = await rpc("tools/call", {
    name: "get_window_state",
    arguments: {
      pid: Number(pid),
      window_id: Number(wid),
      include_screenshot: false,
      tree_format: "both",
      ...(extra ? JSON.parse(extra) : {}),
    },
  });
  const ms = Date.now() - t0;
  child.kill();
  const sc = res.result?.structuredContent ?? {};
  const els = (sc.elements ?? []).map(({ element_token, ...e }) => e);
  return { ms, md: sc.tree_markdown ?? "", els, truncated: sc.truncated ?? false };
}
const ra = await read(a),
  rb = await read(b);
const mdSame = ra.md === rb.md,
  elSame = JSON.stringify(ra.els) === JSON.stringify(rb.els);
let firstDiff = null;
if (!mdSame) {
  const la = ra.md.split("\n"),
    lb = rb.md.split("\n");
  const i = la.findIndex((x, k) => x !== lb[k]);
  firstDiff = { line: i, a: la[i]?.slice(0, 140), b: lb[i]?.slice(0, 140) };
}
if (mdSame && !elSame) {
  const i = ra.els.findIndex((x, k) => JSON.stringify(x) !== JSON.stringify(rb.els[k]));
  firstDiff = {
    el: i,
    a: JSON.stringify(ra.els[i]).slice(0, 200),
    b: JSON.stringify(rb.els[i]).slice(0, 200),
  };
}
console.log(
  JSON.stringify({
    mdSame,
    elSame,
    msA: ra.ms,
    msB: rb.ms,
    rowsA: ra.els.length,
    rowsB: rb.els.length,
    truncA: ra.truncated,
    truncB: rb.truncated,
    firstDiff,
  }),
);
process.exit(0);

// Round ctl1c: the supervisor serves the whole dashboard on the PC. Its page comes from the
// checkout's build only; the dashboard and the planner behind it are data, never a page or a script
// under its address; the key goes to the supervisor alone; its own routes take its own Origin only.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { newToken } from "./config";
import { PAGE_POLICY, startSupervisorServer, type RunningSupervisorServer, type SupervisorApi } from "./http";
import { Pairing } from "./pairing";
import { checkSettings } from "./settings";

const tempDir = (prefix: string): string => fs.mkdtempSync(path.join(os.tmpdir(), prefix));
const HTML = "<!doctype html><script>localStorage</script>";

const fake: SupervisorApi = {
  state: async () => ({ servers: [], docker: { memoryBytes: 0, fits: 0, serverBytes: 0, running: 0 }, mods: { base: [], replay: [] }, defaults: checkSettings({ type: "FABRIC", replay: true, seed: "s", difficulty: "easy" }), settingsFile: "f", problems: [], at: "t" }),
  saveSettings: (n, raw) => ({ n, wanted: checkSettings(raw) }),
  start: async (n) => ({ n, action: "start", message: "" }),
  stop: async (n) => ({ n, action: "stop", message: "" }),
  apply: async (n) => ({ n, action: "apply", message: "" }),
  logs: async (n) => ({ n, container: null, lines: [] })
};

interface Seen {
  method: string;
  url: string;
  headers: http.IncomingHttpHeaders;
}
const seen: Seen[] = [];

/** A dashboard or a planner behind the supervisor: not trusted, it answers whatever it likes. */
async function upstream(): Promise<http.Server> {
  const server = http.createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      seen.push({ method: req.method ?? "", url: req.url ?? "", headers: req.headers });
      const url = req.url ?? "";
      if (url.endsWith("/state") || url.endsWith("/health") || url.endsWith("/settings")) {
        res.writeHead(200, { "Content-Type": "application/json", "Set-Cookie": "planted=1", "Service-Worker-Allowed": "/" });
        res.end('{"ok":true}');
      } else if (url.endsWith("/events")) {
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        res.write("event: state\ndata: {}\n\n");
      } else {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(HTML);
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  return server;
}

let sup: RunningSupervisorServer;
let dash: http.Server;
let plan: http.Server;
let key = "";
const TOKEN = newToken();
const pairing = new Pairing({ dir: tempDir("mc-front-sup-") });
const ui = tempDir("mc-front-ui-");

before(async () => {
  fs.mkdirSync(path.join(ui, "assets"));
  fs.writeFileSync(path.join(ui, "index.html"), "<!doctype html><title>the build</title>");
  fs.writeFileSync(path.join(ui, "overlay.html"), "<!doctype html><title>overlay</title>");
  fs.writeFileSync(path.join(ui, "assets", "main.js"), "export {}");
  fs.writeFileSync(path.join(path.dirname(ui), `${path.basename(ui)}-secret.txt`), "outside the build");
  dash = await upstream();
  plan = await upstream();
  const at = (s: http.Server) => {
    const port = (s.address() as AddressInfo).port;
    return { hostname: "127.0.0.1", port, url: `http://127.0.0.1:${port}` };
  };
  sup = await startSupervisorServer({ supervisor: fake, pairing, token: TOKEN, port: 0, dashboard: at(dash), planner: at(plan), uiDir: ui });
  const outcome = pairing.pair(pairing.newCode().code);
  assert.ok(outcome.ok);
  key = outcome.key;
});

after(async () => {
  await sup.close();
  for (const s of [dash, plan]) {
    s.closeAllConnections();
    await new Promise<void>((resolve) => s.close(() => resolve()));
  }
});

function get(method: string, pathname: string, headers: Record<string, string> = {}, body?: string, port = sup.port): Promise<{ status: number; headers: http.IncomingHttpHeaders; text: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, method, path: pathname, agent: false, headers }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (c: string) => {
        text += c;
        // An event stream: its first event is enough.
        if (String(res.headers["content-type"]).startsWith("text/event-stream") && text.includes("\n\n")) {
          req.destroy();
          resolve({ status: res.statusCode ?? 0, headers: res.headers, text });
        }
      });
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, text }));
    });
    req.on("error", (error) => (String(error).includes("socket hang up") ? undefined : reject(error)));
    req.end(body);
  });
}

test("the supervisor serves the page and its files from the build, under its policy, and nothing outside the build", async () => {
  for (const [p, text] of [["/", "the build"], ["/index.html", "the build"], ["/overlay", "overlay"], ["/static/assets/main.js", "export {}"]] as const) {
    const r = await get("GET", p);
    assert.equal(r.status, 200, p);
    assert.ok(r.text.includes(text), p);
    assert.equal(r.headers["content-security-policy"], PAGE_POLICY, p);
    assert.equal(r.headers["x-content-type-options"], "nosniff", p);
  }
  for (const p of ["/static/../index.html/../../" + path.basename(ui) + "-secret.txt", "/static/%2e%2e/" + path.basename(ui) + "-secret.txt", "/static/..%5c" + path.basename(ui) + "-secret.txt", "/static/%", "/secret.txt", "/package.json"]) {
    const r = await get("GET", p);
    assert.ok(r.status === 404 || r.status === 400, `${p}: ${r.status}`);
    assert.ok(!r.text.includes("outside the build"), p);
  }
});

test("the page's policy: its own scripts and nothing inline, its own address, no worker, no frame", () => {
  for (const part of ["default-src 'self'", "script-src 'self'", "connect-src 'self'", "img-src 'self' data: blob:", "worker-src 'none'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'self'", "object-src 'none'"]) {
    assert.ok(PAGE_POLICY.split("; ").includes(part), part);
  }
  const script = PAGE_POLICY.split("; ").find((p) => p.startsWith("script-src"));
  assert.equal(script, "script-src 'self'", "no inline script, no eval");
});

test("the dashboard's answers come back as data: its page or script never as HTML, its JSON and stream filtered", async () => {
  for (const p of ["/control/anything", "/control/peers/p1-x/agents/Steve/trace", "/api/anything"]) {
    const r = await get("GET", p);
    assert.equal(r.status, 502, p);
    assert.match(String(r.headers["content-type"]), /^application\/json/, p);
    assert.ok(!r.text.includes("<script"), p);
  }
  const state = await get("GET", "/control/state");
  assert.equal(state.status, 200);
  assert.equal(state.headers["content-security-policy"], "sandbox");
  assert.equal(state.headers["x-content-type-options"], "nosniff");
  for (const h of ["set-cookie", "service-worker-allowed"]) assert.equal(state.headers[h], undefined, h);
  const stream = await get("GET", "/control/events");
  assert.match(String(stream.headers["content-type"]), /^text\/event-stream/);
  assert.match(stream.text, /event: state/);
});

test("the key, cookies and Authorization never go on to the dashboard or the planner", async () => {
  seen.length = 0;
  const secret = { "x-supervisor-key": key, cookie: "a=b", authorization: `Bearer ${TOKEN}` };
  await get("GET", "/control/state", secret);
  await get("GET", "/api/health", secret);
  assert.equal(seen.length, 2);
  for (const s of seen) for (const h of ["x-supervisor-key", "cookie", "authorization", "origin"]) assert.equal(s.headers[h], undefined, `${s.url}: ${h}`);
});

test("a write to the dashboard: a foreign Origin refused, its own goes on without an Origin, JSON only", async () => {
  seen.length = 0;
  const body = JSON.stringify({ x: 1 });
  assert.equal((await get("PUT", "/control/settings", { origin: "http://evil.example", "content-type": "application/json" }, body)).status, 403);
  assert.equal((await get("PUT", "/control/settings", { origin: "http://127.0.0.1:5173", "content-type": "application/json" }, body)).status, 403, "no development origin");
  assert.equal((await get("PUT", "/control/settings", { origin: `http://127.0.0.1:${sup.port}`, "content-type": "text/plain" }, body)).status, 415);
  assert.equal(seen.length, 0, "the dashboard got none of them");
  const ok = await get("PUT", "/control/settings", { origin: `http://127.0.0.1:${sup.port}`, "content-type": "application/json" }, body);
  assert.equal(ok.status, 200);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].method, "PUT");
  assert.equal(seen[0].headers.origin, undefined);
  assert.equal(seen[0].headers.host, `127.0.0.1:${(dash.address() as AddressInfo).port}`);
});

test("the supervisor's own routes: a foreign Origin 403, no key 401, a key 200; hello needs none", async () => {
  assert.equal((await get("GET", "/control/supervisor/state", { origin: "http://evil.example", "x-supervisor-key": key })).status, 403);
  assert.equal((await get("GET", "/control/supervisor/state")).status, 401);
  assert.equal((await get("GET", "/control/supervisor/state", { "x-supervisor-key": key })).status, 200);
  assert.equal((await get("GET", "/control/supervisor/state", { origin: `http://localhost:${sup.port}`, "x-supervisor-key": key })).status, 200);
  const hello = await get("GET", "/control/supervisor/hello");
  assert.equal(hello.status, 200);
  assert.equal(JSON.parse(hello.text).supervisor, true);
  assert.ok(!hello.text.includes(key));
  seen.length = 0;
  await get("GET", "/control/supervisor/state", { "x-supervisor-key": key });
  assert.equal(seen.length, 0, "the supervisor's own routes never reach the dashboard");
});

test("the pairing commands are not reached under /control/supervisor/, nor from a browser", async () => {
  const admin = { authorization: `Bearer ${TOKEN}` };
  for (const p of ["/control/supervisor/admin/paired", "/control/supervisor/admin/code"]) {
    assert.equal((await get("GET", p, admin)).status, 404, p);
    assert.equal((await get("POST", p, { ...admin, "content-type": "application/json" }, "{}")).status, 404, p);
  }
  assert.equal((await get("GET", "/admin/paired", { ...admin, origin: `http://127.0.0.1:${sup.port}` })).status, 403);
  assert.equal((await get("GET", "/admin/paired", admin)).status, 200);
});

test("no dashboard behind the supervisor: its data paths say so with a 502, the page and Control still answer", async () => {
  const alone = await startSupervisorServer({ supervisor: fake, pairing, token: TOKEN, port: 0, dashboard: { problem: "none in this test" }, planner: null, uiDir: ui });
  try {
    const r = await get("GET", "/control/state", {}, undefined, alone.port);
    assert.equal(r.status, 502);
    assert.match(JSON.parse(r.text).detail, /no dashboard/);
    assert.equal((await get("GET", "/", {}, undefined, alone.port)).status, 200);
    assert.equal((await get("GET", "/control/supervisor/hello", {}, undefined, alone.port)).status, 200);
  } finally {
    await alone.close();
  }
});

test("a page's inline <style> is allowed by its own hash only: no 'unsafe-inline', and a script stays out", async () => {
  const dir = tempDir("mc-front-styled-");
  const style = "html, body { margin: 0; overflow: hidden; }";
  fs.writeFileSync(path.join(dir, "index.html"), "<!doctype html><title>x</title>");
  fs.writeFileSync(path.join(dir, "overlay.html"), `<!doctype html><style>${style}</style>`);
  const styled = await startSupervisorServer({ supervisor: fake, pairing, token: TOKEN, port: 0, dashboard: { problem: "none" }, planner: null, uiDir: dir });
  try {
    const r = await get("GET", "/overlay", {}, undefined, styled.port);
    const policy = String(r.headers["content-security-policy"]);
    const hash = `'sha256-${crypto.createHash("sha256").update(style).digest("base64")}'`;
    assert.ok(policy.includes(`style-src 'self' ${hash}`), policy);
    assert.ok(!policy.includes("unsafe-inline") && !policy.includes("unsafe-eval"));
    assert.ok(policy.includes("script-src 'self';"));
    assert.equal((await get("GET", "/", {}, undefined, styled.port)).headers["content-security-policy"], PAGE_POLICY, "a page without a <style> gets the policy as it is");
  } finally {
    await styled.close();
  }
});

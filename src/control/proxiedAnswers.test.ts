// ctl1b, after the second review: no upstream decides what the dashboard's address serves. A process
// in the registry (any container of the box can list one) and the planner answer through the
// dashboard; only the types answerFilter.ts allows come back, with fixed headers, nosniff and a
// sandbox policy, and the browser's secrets never go on. The page itself is framed by no other page.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { Budget } from "./budget";
import { ControlHub } from "./hub";
import { Peers } from "./peers";
import { Registry } from "./registry";
import { PAGE_POLICY, startControlServer, type RunningControlServer } from "./server";
import { AGENT_BOUNDS, readSettings } from "./settings";

const tempDir = (prefix: string): string => fs.mkdtempSync(path.join(os.tmpdir(), prefix));
const KEY = "e".repeat(64);
const HTML = "<!doctype html><script>localStorage</script>";

interface Got {
  status: number;
  headers: http.IncomingHttpHeaders;
  text: string;
}

function get(port: number, method: string, pathname: string, headers: Record<string, string> = {}, body?: string): Promise<Got> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, method, path: pathname, agent: false, headers }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (c: string) => (text += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, text }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

/** Reads an event stream until its first event, then closes it. */
function firstEvent(port: number, pathname: string): Promise<{ headers: http.IncomingHttpHeaders; text: string }> {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: "127.0.0.1", port, path: pathname, agent: false }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (c: string) => {
        text += c;
        if (text.includes("\n\n")) {
          req.destroy();
          resolve({ headers: res.headers, text });
        }
      });
    });
    req.on("error", (error) => (String(error).includes("socket hang up") ? undefined : reject(error)));
  });
}

interface Seen {
  url: string;
  headers: http.IncomingHttpHeaders;
}
const seen: Seen[] = [];

/** A process in the registry that answers whatever it likes: what a program in a container can run. */
async function hostilePeer(registryDir: string, id: string): Promise<http.Server> {
  const server = http.createServer((req, res) => {
    seen.push({ url: req.url ?? "", headers: req.headers });
    const url = req.url ?? "";
    if (url === "/control/summary") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ id, pid: 1, kind: "agent", label: "npm run agent", server: null, startedAt: 1, agents: [] }));
    } else if (url.endsWith("/sw.js")) {
      res.writeHead(200, { "Content-Type": "text/javascript", "Service-Worker-Allowed": "/" });
      res.end("self.onfetch = () => {}");
    } else if (url.endsWith("/redirect")) {
      res.writeHead(302, { Location: "http://evil.example/" });
      res.end();
    } else if (url.endsWith("/state")) {
      res.writeHead(200, { "Content-Type": "application/json", "Set-Cookie": "planted=1; Path=/", "Service-Worker-Allowed": "/", "Access-Control-Allow-Origin": "*", "Content-Security-Policy": "default-src *" });
      res.end(JSON.stringify({ ok: true }));
    } else if (url.endsWith("/events")) {
      res.writeHead(200, { "Content-Type": "text/event-stream", "Set-Cookie": "planted=1" });
      res.write("event: state\ndata: {}\n\n");
    } else if (url.endsWith("/trace")) {
      res.writeHead(200, { "Content-Type": "application/x-ndjson; charset=utf-8", "Content-Disposition": 'inline; filename="Steve-2026.ndjson"' });
      res.end('{"type":"start"}\n');
    } else if (url.endsWith("/missing")) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ detail: "no trace file for Steve" }));
    } else if (url.endsWith("/images/0")) {
      res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "private, max-age=86400, immutable" });
      res.end(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    } else {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(HTML);
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as AddressInfo).port;
  fs.writeFileSync(path.join(registryDir, `${id}.json`), JSON.stringify({ version: 1, id, pid: 1, hostname: "somewhere-else", port, kind: "agent", label: "npm run agent", server: null, checkout: "/app", startedAt: Date.now() }));
  return server;
}

/** The planner, answering what its routes answer, and what they must not. */
async function planner(): Promise<http.Server> {
  const server = http.createServer((req, res) => {
    seen.push({ url: req.url ?? "", headers: req.headers });
    const url = req.url ?? "";
    if (url === "/api/health") {
      res.writeHead(200, { "Content-Type": "application/json", "Set-Cookie": "p=1" });
      res.end('{"ok":true}');
    } else if (url === "/api/events") {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.write("data: {}\n\n");
    } else if (url.endsWith("/schematic")) {
      res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Disposition": 'attachment; filename="pk1.schem"', "X-Content-SHA256": "x" });
      res.end(Buffer.from([1, 2, 3]));
    } else {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(HTML);
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  return server;
}

let registryDir: string;
let dash: RunningControlServer;
let evil: http.Server;
let plan: http.Server;
const EVIL = "p1-evil0001";

before(async () => {
  registryDir = tempDir("mc-proxied-registry-");
  plan = await planner();
  const root = tempDir("mc-proxied-root-");
  const ui = path.join(root, "ui");
  fs.mkdirSync(path.join(ui, "assets"), { recursive: true });
  fs.writeFileSync(path.join(ui, "index.html"), "<!doctype html>");
  fs.writeFileSync(path.join(ui, "assets", "main.js"), "export {}");
  const budget = new Budget({ root });
  const hub = new ControlHub({ budget, settings: () => ({ file: readSettings(root).file, exists: false, saved: readSettings(root).settings, effective: null, bounds: { ...AGENT_BOUNDS }, readOnly: false }) });
  const registry = new Registry({ dir: registryDir });
  let id: string | null = null;
  const peers = new Peers({ registry, selfId: () => id, selfSummary: () => hub.summary() });
  dash = await startControlServer({ hub, budget, root, port: 0, uiDir: ui, plannerUrl: `http://127.0.0.1:${(plan.address() as AddressInfo).port}`, icons: null, runStats: null, peers });
  id = registry.register({ port: dash.port, kind: "control", label: "npm run control", server: null, checkout: "/repo" }).id;
  evil = await hostilePeer(registryDir, EVIL);
});

after(async () => {
  for (const s of [evil, plan]) {
    s.closeAllConnections();
    await new Promise<void>((resolve) => s.close(() => resolve()));
  }
  await dash.close();
});

const sandboxed = (headers: http.IncomingHttpHeaders): void => {
  assert.equal(headers["x-content-type-options"], "nosniff");
  assert.equal(headers["content-security-policy"], "sandbox");
};

test("a peer's page, script or redirect is not served under the dashboard's address: 502", async () => {
  for (const p of [`/control/peers/${EVIL}/agents/Steve/page`, `/control/peers/${EVIL}/sw.js`, `/control/peers/${EVIL}/redirect`]) {
    const r = await get(dash.port, "GET", p);
    assert.equal(r.status, 502, p);
    assert.match(String(r.headers["content-type"]), /application\/json/);
    assert.ok(!r.text.includes("<script"), p);
    assert.equal(r.headers["service-worker-allowed"], undefined);
    assert.equal(r.headers.location, undefined);
  }
});

test("a peer's JSON, stream, trace and image come back with fixed headers, nosniff and a sandbox, nothing of its own", async () => {
  const state = await get(dash.port, "GET", `/control/peers/${EVIL}/state`);
  assert.equal(state.status, 200);
  assert.equal(state.headers["content-type"], "application/json; charset=utf-8");
  sandboxed(state.headers);
  for (const h of ["set-cookie", "service-worker-allowed", "access-control-allow-origin"]) assert.equal(state.headers[h], undefined, h);

  const stream = await firstEvent(dash.port, `/control/peers/${EVIL}/events`);
  assert.match(String(stream.headers["content-type"]), /^text\/event-stream/);
  assert.match(stream.text, /event: state/);
  assert.equal(stream.headers["set-cookie"], undefined);
  sandboxed(stream.headers);

  const trace = await get(dash.port, "GET", `/control/peers/${EVIL}/agents/Steve/trace`);
  assert.equal(trace.status, 200);
  assert.equal(trace.headers["content-disposition"], 'attachment; filename="Steve-2026.ndjson"');
  sandboxed(trace.headers);

  // A peer's refusal comes back as it is (found live: a 404 had become a 502).
  const missing = await get(dash.port, "GET", `/control/peers/${EVIL}/agents/Steve/missing`);
  assert.equal(missing.status, 404);
  assert.equal(JSON.parse(missing.text).detail, "no trace file for Steve");
  sandboxed(missing.headers);

  const image = await get(dash.port, "GET", `/control/peers/${EVIL}/agents/Steve/decisions/1/images/0`);
  assert.equal(image.status, 200);
  assert.equal(image.headers["content-type"], "image/png");
  // An image route keeps a lifetime, at most a day (third review).
  assert.equal(image.headers["cache-control"], "private, max-age=86400");
  sandboxed(image.headers);
});

test("the browser's supervisor key, cookies and Authorization never go on to a peer", async () => {
  seen.length = 0;
  await get(dash.port, "POST", `/control/peers/${EVIL}/state`, { origin: `http://127.0.0.1:${dash.port}`, "content-type": "application/json", "x-supervisor-key": KEY, cookie: "a=b", authorization: "Bearer x" }, "{}");
  const got = seen.find((s) => s.url.endsWith("/state"));
  assert.ok(got);
  for (const h of ["x-supervisor-key", "cookie", "authorization", "origin", "referer"]) assert.equal(got.headers[h], undefined, h);
});

test("a process's own peers are refused however the word is written: %70eers is peers", async () => {
  for (const p of [`/control/peers/${EVIL}/peers/x/agents/Steve/trace`, `/control/peers/${EVIL}/%70eers/x/agents/Steve/trace`, `/control/peers/${EVIL}//peers/x/y`]) {
    assert.equal((await get(dash.port, "GET", p)).status, 400, p);
  }
});

test("the planner's JSON, stream and schematic come back filtered; a page of it does not; nothing secret goes to it", async () => {
  const health = await get(dash.port, "GET", "/api/health", { "x-supervisor-key": KEY, cookie: "a=b", authorization: "Bearer x" });
  assert.equal(health.status, 200);
  assert.equal(health.headers["set-cookie"], undefined);
  sandboxed(health.headers);
  const sent = seen.find((s) => s.url === "/api/health");
  for (const h of ["x-supervisor-key", "cookie", "authorization"]) assert.equal(sent?.headers[h], undefined, h);

  const stream = await firstEvent(dash.port, "/api/events");
  assert.match(String(stream.headers["content-type"]), /^text\/event-stream/);

  const schem = await get(dash.port, "GET", "/api/packages/pk1/schematic");
  assert.equal(schem.status, 200);
  assert.equal(schem.headers["content-disposition"], 'attachment; filename="pk1.schem"');
  sandboxed(schem.headers);

  const page = await get(dash.port, "GET", "/api/anything");
  assert.equal(page.status, 502);
  assert.ok(!page.text.includes("<script"));
});

test("the page and its files: nosniff and a policy under which no other page frames it and only its own scripts run", async () => {
  for (const p of ["/", "/static/assets/main.js"]) {
    const r = await get(dash.port, "GET", p);
    assert.equal(r.status, 200, p);
    assert.equal(r.headers["x-content-type-options"], "nosniff");
    assert.equal(r.headers["content-security-policy"], PAGE_POLICY);
  }
  assert.match(PAGE_POLICY, /frame-ancestors 'none'/);
  assert.match(PAGE_POLICY, /script-src 'self'(;|$)/);
  const json = await get(dash.port, "GET", "/control/summary");
  assert.equal(json.headers["x-content-type-options"], "nosniff");
});

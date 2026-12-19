// Round ctl1c: a control service has nothing of the supervisor. The Control page lives on the
// supervisor's own page; here every /control/supervisor/... request, a pairing among them, is a 404
// that names where it lives, and no key or code goes anywhere.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { Budget } from "./budget";
import { ControlHub } from "./hub";
import { startControlServer, type RunningControlServer } from "./server";
import { AGENT_BOUNDS, readSettings } from "./settings";

const KEY = "d".repeat(64);
let svc: RunningControlServer;
let listener: http.Server;
const reached: string[] = [];

before(async () => {
  // Something on the supervisor's default port's stand-in: nothing may reach it from the control service.
  listener = http.createServer((req, res) => {
    reached.push(req.url ?? "");
    res.end("{}");
  });
  await new Promise<void>((resolve) => listener.listen(0, "127.0.0.1", () => resolve()));
  const port = (listener.address() as AddressInfo).port;
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-nosupervisor-"));
  const budget = new Budget({ root });
  const hub = new ControlHub({ budget, settings: () => ({ file: readSettings(root).file, exists: false, saved: readSettings(root).settings, effective: null, bounds: { ...AGENT_BOUNDS }, readOnly: false }) });
  svc = await startControlServer({ hub, budget, root, port: 0, uiDir: null, plannerUrl: `http://127.0.0.1:${port}`, icons: null, runStats: null, supervisorPage: `http://127.0.0.1:${port}/#/control` });
});

after(async () => {
  await svc.close();
  listener.closeAllConnections();
  await new Promise<void>((resolve) => listener.close(() => resolve()));
});

function call(method: string, pathname: string, headers: Record<string, string> = {}, body?: string): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port: svc.port, method, path: pathname, agent: false, headers }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (c: string) => (text += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

test("every /control/supervisor/... request is a 404 that names the supervisor's page; nothing goes on", async () => {
  reached.length = 0;
  const own = { origin: `http://127.0.0.1:${svc.port}`, "content-type": "application/json", "x-supervisor-key": KEY };
  const tries: Array<[string, string, string | undefined]> = [
    ["GET", "/control/supervisor/hello", undefined],
    ["GET", "/control/supervisor/state", undefined],
    ["POST", "/control/supervisor/pair", JSON.stringify({ code: "ABCD-EFGH" })],
    ["POST", "/control/supervisor/servers/9/stop", JSON.stringify({ force: true })],
    ["GET", "/control/supervisor/admin/paired", undefined]
  ];
  for (const [method, p, body] of tries) {
    const r = await call(method, p, own, body);
    assert.equal(r.status, 404, p);
    const answer = JSON.parse(r.text) as { detail: string; supervisor: string };
    assert.match(answer.supervisor, /^http:\/\/127\.0\.0\.1:\d+\/#\/control$/);
    assert.ok(!r.text.includes(KEY));
  }
  // A key on the planner's way never goes on either.
  await call("GET", "/api/health", { "x-supervisor-key": KEY });
  assert.deepEqual(reached, ["/api/health"], "only the planner's own request reached the listener");
});

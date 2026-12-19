// The control service's front door (ctl1 review): a request whose path it cannot read is answered
// 400, never thrown in the listener (which ended the process: an agent's, an eval run's), and the
// Host is checked before the path is read.
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { Budget } from "./budget";
import { ControlHub } from "./hub";
import { startControlServer, type RunningControlServer } from "./server";
import { AGENT_BOUNDS, readSettings } from "./settings";

let server: RunningControlServer;

before(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-control-hostile-"));
  const ui = path.join(root, "ui");
  fs.mkdirSync(ui);
  fs.writeFileSync(path.join(ui, "index.html"), "<!doctype html>");
  const budget = new Budget({ root });
  const hub = new ControlHub({ budget, settings: () => ({ file: readSettings(root).file, exists: false, saved: readSettings(root).settings, effective: null, bounds: { ...AGENT_BOUNDS }, readOnly: false }) });
  server = await startControlServer({ hub, budget, root, port: 0, uiDir: ui, plannerUrl: "http://127.0.0.1:9", icons: null, runStats: null });
});
after(() => server.close());

/** One request written by hand, as a client that does not tidy its path sends it. */
function raw(target: string, host = `127.0.0.1:${server.port}`): Promise<number> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(server.port, "127.0.0.1", () => socket.write(`GET ${target} HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n\r\n`));
    let text = "";
    socket.setEncoding("utf8");
    socket.on("data", (c: string) => (text += c));
    socket.on("end", () => resolve(Number(/^HTTP\/1\.1 (\d{3})/.exec(text)?.[1] ?? 0)));
    socket.on("error", reject);
  });
}

test("hostile paths are answered 400 and the service keeps answering", async () => {
  for (const target of ["//", "/static/%", "/static/%E0%A4%A", "/control/%", "/control/agents/%/trace", "/control/peers/%/x/y"]) {
    assert.equal(await raw(target), 400, target);
  }
  // Read as a URL with a host of its own: answered as its path says, whatever that is.
  for (const target of ["///x", "//evil.example/control/state"]) assert.ok((await raw(target)) >= 200, target);
  assert.equal(await raw("/"), 200, "still there");
});

test("the Host is checked before the path is read", async () => {
  assert.equal(await raw("//", "evil.example"), 421);
  assert.equal(await raw("/static/%", "evil.example"), 421);
});

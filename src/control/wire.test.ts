// How `npm run agent` and `npm run control` take a port and enter the registry (w7b).
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { loadSpawnSettings } from "../brain/spawn/settings";
import { Registry } from "./registry";
import { Control } from "./wire";

const tempDir = (prefix: string): string => fs.mkdtempSync(path.join(os.tmpdir(), prefix));

test("an agent process takes the next port when its own is busy, and is listed with its server and bots until it stops", async () => {
  const busy = http.createServer(() => undefined);
  await new Promise<void>((resolve) => busy.listen(0, "127.0.0.1", resolve));
  const taken = (busy.address() as AddressInfo).port;
  const registry = tempDir("mc-control-registry-");
  const env: NodeJS.ProcessEnv = { CONTROL_PORT: String(taken), CONTROL_REGISTRY_DIR: registry, BRAIN_MEMORY_DIR: tempDir("mc-control-memory-") };
  const lines: string[] = [];
  const control = Control.prepare(env);
  try {
    await control.start({ server: "server 9 (127.0.0.1:25573)", address: { host: "127.0.0.1", port: 25573, pool: 9 }, label: "npm run agent: Bot1, Bot2", world: "w", spawn: loadSpawnSettings(env), models: [], say: (l) => lines.push(l) });
    assert.ok(control.url);
    assert.notEqual(new URL(control.url).port, String(taken));
    const [entry] = new Registry({ dir: registry }).list();
    assert.deepEqual([entry.id, entry.kind, entry.label, entry.server?.pool, String(entry.port)], [control.id, "agent", "npm run agent: Bot1, Bot2", 9, new URL(control.url).port]);
    assert.match(lines.join("\n"), /Dashboard: http:\/\/127\.0\.0\.1:\d+\/ .*every agent process and eval run is listed there/);
  } finally {
    await control.stop();
    busy.close();
  }
  assert.deepEqual(new Registry({ dir: registry }).list(), []);
});

test("CONTROL_PORT=off: no service and no entry; npm run control is listed as the dashboard alone", async () => {
  const registry = tempDir("mc-control-registry-");
  const base: NodeJS.ProcessEnv = { CONTROL_REGISTRY_DIR: registry, BRAIN_MEMORY_DIR: tempDir("mc-control-memory-") };
  const off = Control.prepare({ ...base, CONTROL_PORT: "off" });
  await off.start({ server: null, world: null, spawn: loadSpawnSettings(base), models: [], say: () => undefined });
  assert.equal(off.url, null);
  assert.deepEqual(new Registry({ dir: registry }).list(), []);
  await off.stop();

  const alone = Control.prepare({ ...base, CONTROL_PORT: "0" }, {}, "control");
  await alone.start({ server: null, world: null, spawn: loadSpawnSettings(base), models: [], say: () => undefined });
  try {
    const [entry] = new Registry({ dir: registry }).list();
    assert.deepEqual([entry.kind, entry.label, entry.server], ["control", "npm run control", null]);
  } finally {
    await alone.stop();
  }
});

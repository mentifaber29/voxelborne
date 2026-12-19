// The registry of processes with a control service (w7b): an entry per process, removed when it
// stops, and dropped by the next listing once its process is gone.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Registry, registryDir, serverRef, type PidProbe } from "./registry";

const tempDir = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "mc-control-registry-"));

/** A probe that says which pids run; this machine's name. */
const probeOf = (alive: Set<number>, hostname = "here"): PidProbe => ({ alive: (pid) => alive.has(pid), hostname });

test("an entry is written once, listed and removed; removing twice is harmless", () => {
  const dir = tempDir();
  const registry = new Registry({ dir, probe: probeOf(new Set([4242])), now: () => 1_000 });
  const reg = registry.register({ port: 8770, kind: "agent", label: "npm run agent: Bot1", server: serverRef("127.0.0.1", 25573), checkout: "/repo" }, 4242);
  assert.match(reg.id, /^p4242-[0-9a-f]{8}$/);
  assert.equal(path.dirname(reg.file), dir);
  const [entry] = registry.list();
  assert.deepEqual(entry, { version: 1, id: reg.id, pid: 4242, hostname: "here", port: 8770, kind: "agent", label: "npm run agent: Bot1", server: { host: "127.0.0.1", port: 25573, pool: 9, label: "server 9 (127.0.0.1:25573)" }, checkout: "/repo", startedAt: 1_000 });
  assert.equal(registry.get(reg.id)?.label, "npm run agent: Bot1");
  reg.remove();
  reg.remove();
  assert.deepEqual(registry.list(), []);
  assert.equal(fs.existsSync(reg.file), false);
  // no temporary file left behind
  assert.deepEqual(fs.readdirSync(dir), []);
});

test("a process that is gone leaves the list and its file is removed; another machine's entry is never touched", () => {
  const dir = tempDir();
  const alive = new Set([1, 2]);
  const registry = new Registry({ dir, probe: probeOf(alive) });
  const first = registry.register({ port: 8770, kind: "agent", label: "one", server: null, checkout: "/repo" }, 1);
  const second = registry.register({ port: 8771, kind: "eval", label: "two", server: null, checkout: "/repo" }, 2);
  // the same directory seen from another machine (a shared home): its pids mean nothing here
  const elsewhere = new Registry({ dir, probe: probeOf(new Set(), "there") });
  assert.deepEqual(elsewhere.list().map((e) => e.label).sort(), ["one", "two"]);
  alive.delete(2);
  assert.deepEqual(registry.list().map((e) => e.id), [first.id]);
  assert.equal(fs.existsSync(second.file), false);
  // a pid whose state cannot be told stays listed
  const unknown = new Registry({ dir, probe: { alive: () => null, hostname: "here" } });
  assert.deepEqual(unknown.list().map((e) => e.id), [first.id]);
  first.remove();
});

test("ct44: a machine renamed by its network removes its own dead entries, by the machine's id", () => {
  const dir = tempDir();
  const before = new Registry({ dir, probe: { ...probeOf(new Set([5])), hostname: "MacBook-Air.local", machine: "0a1b2c3d" } });
  const reg = before.register({ port: 8770, kind: "agent", label: "npm run agent: MrBob", server: null, checkout: "/repo" }, 5);
  assert.equal(reg.entry().machine, "0a1b2c3d");
  // The process is gone and the Mac has another name: the entry is this machine's all the same.
  const another = new Registry({ dir, probe: { ...probeOf(new Set()), hostname: "5e6f7a8b.router.lan", machine: "another" } });
  assert.deepEqual(another.list().map((e) => e.id), [reg.id], "another machine never removes it");
  const after = new Registry({ dir, probe: { ...probeOf(new Set()), hostname: "5e6f7a8b.router.lan", machine: "0a1b2c3d" } });
  assert.deepEqual(after.list(), []);
  assert.equal(fs.existsSync(reg.file), false);
});

test("a broken file is skipped while it may be being written, and removed once it is old", () => {
  const dir = tempDir();
  let now = Date.now();
  const registry = new Registry({ dir, probe: probeOf(new Set([7])), now: () => now });
  const reg = registry.register({ port: 9000, kind: "control", label: "npm run control", server: null, checkout: "/repo" }, 7);
  const broken = path.join(dir, "p9-deadbeef.json");
  fs.writeFileSync(broken, "{ half a");
  // an entry whose id does not match its file name is not trusted either
  const renamed = path.join(dir, "p8-cafebabe.json");
  fs.writeFileSync(renamed, JSON.stringify({ ...reg.entry(), id: "p8-other" }));
  assert.deepEqual(registry.list().map((e) => e.id), [reg.id]);
  assert.equal(fs.existsSync(broken), true);
  now += 120_000;
  assert.deepEqual(registry.list().map((e) => e.id), [reg.id]);
  assert.equal(fs.existsSync(broken), false);
  assert.equal(fs.existsSync(renamed), false);
  reg.remove();
});

test("the directory is beside the server locks unless CONTROL_REGISTRY_DIR says otherwise; a pool server is named by its number", () => {
  assert.equal(registryDir({}), path.join(os.homedir(), ".cache", "voxelborne", "control"));
  assert.equal(registryDir({ CONTROL_REGISTRY_DIR: "  /tmp/reg  " }), "/tmp/reg");
  assert.deepEqual(serverRef("localhost", 25565), { host: "localhost", port: 25565, pool: 1, label: "server 1 (localhost:25565)" });
  assert.deepEqual(serverRef("10.0.0.5", 25565), { host: "10.0.0.5", port: 25565, pool: null, label: "10.0.0.5:25565" });
  assert.deepEqual(serverRef("127.0.0.1", 25600), { host: "127.0.0.1", port: 25600, pool: null, label: "127.0.0.1:25600" });
  // the number the process already knows wins
  assert.equal(serverRef("127.0.0.1", 25569, 5).pool, 5);
});

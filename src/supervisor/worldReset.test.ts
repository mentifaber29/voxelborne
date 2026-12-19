// The world's reset (stage 6, worldReset.ts and Supervisor.resetWorld): as the owner's coordinator does it,
// under the server's lock taken by the supervisor itself (the lock's own code in a directory of the
// test's own), with the test Docker and worlds in temporary directories. The refusals do nothing at all:
// no Docker call that changes something, no directory moved, no lock taken. ctl4's review: the request is
// tied to the world.prev its question named, the deletion comes last, a failed start after the move says
// that the world is world.prev already, and the reset's end is an activity line.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { COMPOSE_FILE, composeEnv } from "../server/dockerPool";
import { FakeDocker, composeMade, type FakeContainer } from "../server/fakeDocker";
import { inspectLock, tryAcquire, type ProcessProbe } from "../server/lock";
import { poolServer } from "../server/pool";
import type { ActivityInput } from "./activity";
import { secretValues } from "./config";
import { composeMods, defaultSettings, settingsEnv } from "./settings";
import { Refusal, Supervisor, type SupervisorOptions } from "./supervisor";
import { ASIDE_DIR, PREVIOUS_DIR, WORLD_DIR, levelNameOf, moveWorldAside, previousWorld, renameRetrying, worldProblem } from "./worldReset";

const COMPOSE = fs.readFileSync(COMPOSE_FILE, "utf8");
const BASE = { RCON_PASSWORD: "rcon-secret-4711", MC_EULA: "TRUE", MC_SEED: "mcagent-eval" };
const TOKEN = "c".repeat(64);
const alive: ProcessProbe = { hostname: "this-pc", startedAt: () => null, alive: () => true };
const target = (n: number) => ({ host: "127.0.0.1", port: poolServer(n).gamePort, server: n });

/** A data directory as a Fabric server leaves it: server.properties, mods, recordings, and the world with its dimensions. */
function dataDir(root: string, n: number, o: { previous?: boolean; level?: string; world?: boolean } = {}): string {
  const dir = path.join(root, poolServer(n).dataDir);
  fs.mkdirSync(path.join(dir, "mods"), { recursive: true });
  fs.mkdirSync(path.join(dir, "recordings", "chunks"), { recursive: true });
  fs.writeFileSync(path.join(dir, "server.properties"), `level-seed=mcagent-eval\nlevel-name=${o.level ?? "world"}\nlevel-type=minecraft\\:normal\n`);
  if (o.world !== false) {
    fs.mkdirSync(path.join(dir, WORLD_DIR, "DIM-1", "region"), { recursive: true });
    fs.mkdirSync(path.join(dir, WORLD_DIR, "region"), { recursive: true });
    fs.writeFileSync(path.join(dir, WORLD_DIR, "level.dat"), "the world of the last run");
  }
  if (o.previous) {
    fs.mkdirSync(path.join(dir, PREVIOUS_DIR), { recursive: true });
    fs.writeFileSync(path.join(dir, PREVIOUS_DIR, "level.dat"), "the world of the run before");
  }
  return dir;
}

function setup(make: (root: string) => FakeContainer[], o: Partial<SupervisorOptions> & { dataDirs?: (root: string) => void } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-reset-"));
  const locks = fs.mkdtempSync(path.join(os.tmpdir(), "mc-reset-locks-"));
  o.dataDirs?.(root);
  const docker = new FakeDocker(make(root));
  const sup = new Supervisor({
    docker: docker.run,
    env: BASE,
    root,
    dir: path.join(root, "supervisor"),
    composeText: COMPOSE,
    secrets: secretValues(BASE, TOKEN),
    lock: (n) => inspectLock(target(n), { dir: locks, probe: alive }),
    acquire: (t, job) => tryAcquire(t, job, { dir: locks, probe: alive }),
    stateCacheMs: 0,
    composeStamp: () => "same",
    ...o
  });
  const lines: ActivityInput[] = [];
  sup.recordTo((l) => void lines.push(l));
  /** The lock's holder at each Docker call that changes something. */
  const heldAt: Array<{ call: string; job: string | null }> = [];
  docker.beforeCall = (args) => {
    if (args[0] !== "compose" || args.includes("config")) return;
    const lock = inspectLock(target(9), { dir: locks, probe: alive });
    heldAt.push({ call: args.at(-1) === "down" ? "down" : "up", job: lock.state === "held" ? lock.holder.job : null });
  };
  return { sup, docker, root, locks, heldAt, lines };
}

const envOf = (root: string, n: number) => composeEnv(BASE, poolServer(n), path.join(root, poolServer(n).dataDir), settingsEnv(defaultSettings(BASE, COMPOSE).settings, composeMods(COMPOSE)));
const changes = (docker: FakeDocker): string[] => docker.changes().map((c) => c.args.slice(5).join(" "));
const prevOf = (root: string): string | null => previousWorld(path.join(root, "server-data-9"))?.modifiedAt ?? null;

test("a running server: stopped and removed, its world moved aside, the world.prev before deleted last, started again from the seed, all under the supervisor's own lock; the end is a line", async () => {
  const { sup, docker, root, locks, heldAt, lines } = setup((r) => [composeMade(9, envOf(r, 9), { running: true })], { dataDirs: (r) => void dataDir(r, 9, { previous: true }) });
  const dir = path.join(root, "server-data-9");
  let atUp: { world: boolean; previous: string; aside: boolean } | null = null;
  const before = docker.beforeCall;
  docker.beforeCall = (args) => {
    before?.(args);
    if (args.includes("up")) atUp = { world: fs.existsSync(path.join(dir, WORLD_DIR)), previous: fs.readFileSync(path.join(dir, PREVIOUS_DIR, "level.dat"), "utf8"), aside: fs.existsSync(path.join(dir, ASIDE_DIR)) };
  };
  const view = await sup.state();
  const asked = view.servers[8].previousWorld?.modifiedAt ?? null;
  assert.ok(asked, "the state says a world.prev is there (the question names it)");
  const accepted = await sup.resetWorldFor(9, { previous: asked }, "browser-3");
  assert.equal(accepted.action, "reset");
  await sup.idle(9);
  assert.deepEqual(changes(docker), ["down", "up -d --wait --wait-timeout 900"]);
  assert.deepEqual(docker.changes()[1].env.MC_DATA_DIR, dir, "started on the same directory");
  assert.deepEqual(atUp, { world: false, previous: "the world of the last run", aside: false }, "the server came up with no world (made from the seed); the last run's world is world.prev; the older one is gone");
  assert.deepEqual(heldAt, [{ call: "down", job: "supervisor: reset world of server 9" }, { call: "up", job: "supervisor: reset world of server 9" }]);
  assert.equal(inspectLock(target(9), { dir: locks, probe: alive }).state, "free", "the lock is given back");
  const last = (await sup.state()).servers[8].last;
  assert.equal(last?.ok, true, last?.message);
  assert.match(last?.message ?? "", /new world from its seed; the one before is world\.prev \(the older world\.prev was deleted\)/);
  for (const kept of ["server.properties", "mods", path.join("recordings", "chunks")]) assert.ok(fs.existsSync(path.join(dir, kept)), kept);
  assert.deepEqual(lines, [{ by: "browser-3", action: "server-reset-end", server: 9, outcome: "ok", status: 200, replaced: true }]);
});

test("a server with no container: nothing to stop; the world moved aside and the server started; no older world.prev, nothing deleted", async () => {
  const { sup, docker, root, lines } = setup(() => [], { dataDirs: (r) => void dataDir(r, 9) });
  await sup.resetWorld(9, { previous: null });
  await sup.idle(9);
  assert.deepEqual(changes(docker), ["up -d --wait --wait-timeout 900"]);
  const dir = path.join(root, "server-data-9");
  assert.equal(fs.readFileSync(path.join(dir, PREVIOUS_DIR, "level.dat"), "utf8"), "the world of the last run");
  assert.match((await sup.state()).servers[8].last?.message ?? "", /the one before is world\.prev$/);
  assert.equal(lines.at(-1)?.replaced, false);
});

test("tied to what the question named: a world.prev made meanwhile, or one gone, refuses; a body that is not {previous} too", async () => {
  // Asked with none, there is one now.
  const a = setup((r) => [composeMade(9, envOf(r, 9), { running: true })], { dataDirs: (r) => void dataDir(r, 9, { previous: true }) });
  await assert.rejects(a.sup.resetWorld(9, { previous: null }), (e: unknown) => e instanceof Refusal && e.status === 409 && /has a world\.prev of .* which the question did not name/.test(e.message));
  // Asked with one, there is another (a time that is not the one on the disk).
  await assert.rejects(a.sup.resetWorld(9, { previous: "2020-01-01T00:00:00.000Z" }), /which the question did not name/);
  // Asked with one, there is none now.
  const b = setup((r) => [composeMade(9, envOf(r, 9), { running: true })], { dataDirs: (r) => void dataDir(r, 9) });
  await assert.rejects(b.sup.resetWorld(9, { previous: "2020-01-01T00:00:00.000Z" }), /has no world\.prev now/);
  for (const bad of [{}, [], null, { previous: 7 }, { previous: null, force: true }, { previous: "yesterday" }]) {
    await assert.rejects(b.sup.resetWorld(9, bad), (e: unknown) => e instanceof Refusal && e.status === 422, JSON.stringify(bad));
  }
  for (const s of [a, b]) {
    assert.deepEqual(s.docker.changes(), []);
    assert.equal(inspectLock(target(9), { dir: s.locks, probe: alive }).state, "free");
  }
});

test("refused, with nothing done: another job's lock, a lock file that cannot be read, a run starting or playing, the supervisor's RCON in use, another checkout's world, no world, world or world.prev a link or a file, another level name, an unreadable server.properties, no room in Docker, an action under way", async () => {
  type Case = { what: string; make?: (root: string) => FakeContainer[]; dirs?: (root: string) => void; before?: (s: ReturnType<typeof setup>) => void; o?: Partial<SupervisorOptions>; message: RegExp };
  const cases: Case[] = [
    {
      what: "another job's lock",
      before: (s) => {
        const theirs = tryAcquire(target(9), "eval z1-dragon-from-nothing/brain, 1 run(s)", { dir: s.locks, probe: alive });
        assert.ok(!(theirs instanceof Error));
      },
      message: /^server 9: not reset, in use by eval z1-dragon-from-nothing\/brain, 1 run\(s\).*a reset is never forced\)$/
    },
    { what: "an unreadable lock", o: { lock: () => ({ state: "dead", holder: null, reason: "not a lock file" }) }, message: /lock file cannot be read/ },
    { what: "a run starting", before: (s) => s.sup.watchRuns((n) => n === 9), message: /a run is starting on it/ },
    { what: "a run playing", before: (s) => s.sup.watchRuns(() => false, async (n) => n === 9), message: /a run of the box plays on it/ },
    {
      what: "the supervisor's RCON in use",
      before: (s) => {
        void s.sup.recordingKeeper.serial(9, () => new Promise((r) => setTimeout(r, 50)));
      },
      message: /speaks to its RCON now/
    },
    { what: "another checkout's world", make: () => [composeMade(9, { ...envOf("C:/elsewhere", 9) }, { running: false })], message: /another checkout's/ },
    { what: "no world", dirs: (r) => void dataDir(r, 9, { world: false }), message: /has no world yet/ },
    { what: "world.prev a file", dirs: (r) => fs.writeFileSync(path.join(dataDir(r, 9), PREVIOUS_DIR), "a file"), message: /world\.prev is a file, not a directory/ },
    { what: "another level name", dirs: (r) => void dataDir(r, 9, { level: "survival" }), message: /names its world "survival"/ },
    { what: "an over-large server.properties", dirs: (r) => fs.writeFileSync(path.join(dataDir(r, 9), "server.properties"), `level-name=world\n${"#".repeat(300 * 1024)}\n`), message: /server\.properties is not a file of a few KiB/ },
    { what: "an older world.prev.deleting", dirs: (r) => fs.mkdirSync(path.join(dataDir(r, 9), ASIDE_DIR)), message: /has a world\.prev\.deleting/ },
    { what: "no room", before: (s) => void (s.docker.memTotal = 4 * 1024 ** 3), message: /servers need about/ }
  ];
  for (const c of cases) {
    const s = setup(c.make ?? ((r) => [composeMade(9, envOf(r, 9), { running: true })]), { dataDirs: c.dirs ?? ((r) => void dataDir(r, 9)), ...c.o });
    c.before?.(s);
    const dir = path.join(s.root, "server-data-9");
    const worldBefore = fs.existsSync(path.join(dir, WORLD_DIR));
    await assert.rejects(s.sup.resetWorld(9, { previous: prevOf(s.root) }), (e: unknown) => {
      assert.ok(e instanceof Refusal, `${c.what}: ${String(e)}`);
      assert.equal(e.status, 409, c.what);
      assert.match(e.message, c.message, c.what);
      return true;
    });
    assert.deepEqual(s.docker.changes(), [], `${c.what}: nothing changed in Docker`);
    assert.equal(fs.existsSync(path.join(dir, WORLD_DIR)), worldBefore, `${c.what}: the world stays where it was`);
    if (c.what !== "another job's lock") assert.equal(inspectLock(target(9), { dir: s.locks, probe: alive }).state, "free", `${c.what}: no lock left`);
  }

  // A world that is a link: refused, its target untouched.
  const s = setup((r) => [composeMade(9, envOf(r, 9), { running: true })], { dataDirs: (r) => void dataDir(r, 9, { world: false }) });
  const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), "mc-reset-world-elsewhere-"));
  let linked = true;
  try {
    fs.symlinkSync(elsewhere, path.join(s.root, "server-data-9", WORLD_DIR), "junction");
  } catch {
    linked = false;
  }
  if (linked) await assert.rejects(s.sup.resetWorld(9, { previous: null }), /world is not a directory but a link/);

  // A reset under way: a second one is refused while it runs.
  const u = setup((r) => [composeMade(9, envOf(r, 9), { running: true })], { dataDirs: (r) => void dataDir(r, 9) });
  let release!: () => void;
  u.docker.hold = new Promise((r) => (release = r));
  await u.sup.resetWorld(9, { previous: null });
  await assert.rejects(u.sup.resetWorld(9, { previous: null }), /server 9 is busy: reset since/);
  release();
  await u.sup.idle(9);
});

test("a failed stop: the world is not moved, the lock is given back, the card and the activity say so", async () => {
  const s = setup((r) => [composeMade(9, envOf(r, 9), { running: true })], { dataDirs: (r) => void dataDir(r, 9, { previous: true }) });
  s.docker.failures.push({ prefix: ["compose", "-f", COMPOSE_FILE, "-p", "voxelborne-server-9", "down"], message: "error during connect" });
  await s.sup.resetWorld(9, { previous: prevOf(s.root) });
  await s.sup.idle(9);
  const dir = path.join(s.root, "server-data-9");
  assert.equal(fs.readFileSync(path.join(dir, WORLD_DIR, "level.dat"), "utf8"), "the world of the last run");
  assert.equal(fs.readFileSync(path.join(dir, PREVIOUS_DIR, "level.dat"), "utf8"), "the world of the run before", "the older world.prev is not deleted");
  assert.equal(inspectLock(target(9), { dir: s.locks, probe: alive }).state, "free");
  const last = (await s.sup.state()).servers[8].last;
  assert.equal(last?.ok, false);
  assert.equal(last?.action, "reset");
  assert.ok(!last?.message.includes(BASE.RCON_PASSWORD));
  assert.deepEqual(s.lines, [{ by: "this PC", action: "server-reset-end", server: 9, outcome: "failed", status: 500, replaced: false }]);
});

test("a failed start after the move: the card says the world is world.prev already and that Start, not Reset, is next", async () => {
  const s = setup((r) => [composeMade(9, envOf(r, 9), { running: true })], { dataDirs: (r) => void dataDir(r, 9, { previous: true }) });
  s.docker.failures.push({ prefix: ["compose", "-f", COMPOSE_FILE, "-p", "voxelborne-server-9", "up"], message: "container is unhealthy" });
  await s.sup.resetWorld(9, { previous: prevOf(s.root) });
  await s.sup.idle(9);
  const last = (await s.sup.state()).servers[8].last;
  assert.equal(last?.ok, false);
  assert.match(last?.message ?? "", /server 9's world is world\.prev now, and the server did not come up .*The next step is Start, not Reset: a Reset now would delete that world\.prev/);
  assert.equal(fs.readFileSync(path.join(s.root, "server-data-9", PREVIOUS_DIR, "level.dat"), "utf8"), "the world of the last run");
  assert.equal(s.lines.at(-1)?.outcome, "failed");
  assert.equal(s.lines.at(-1)?.replaced, true, "the older world.prev was deleted before the start failed");
});

test("a lock not given back: the reset says so, and Running can clear it", async () => {
  const s = setup(() => [], { dataDirs: (r) => void dataDir(r, 9), releaseLock: async () => false });
  await s.sup.resetWorld(9, { previous: null });
  await s.sup.idle(9);
  const last = (await s.sup.state()).servers[8].last;
  assert.equal(last?.ok, false);
  assert.match(last?.message ?? "", /new world from its seed.*but its lock could not be given back .*Running can clear it/);
});

test("the move: the deletion comes last; a second move that fails puts the first back; a move is tried again while Windows holds a file; links are never followed", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-reset-paths-"));
  const dir = dataDir(root, 3, { previous: true });
  assert.deepEqual(levelNameOf(dir), { name: "world" });
  assert.ok(previousWorld(dir));
  assert.equal(worldProblem(3, dir), null);
  assert.deepEqual(await moveWorldAside(3, dir), { replaced: true, leftAside: false });
  assert.deepEqual(fs.readdirSync(dir).sort(), ["mods", "recordings", "server.properties", "world.prev"]);
  assert.equal(previousWorld(path.join(root, "nothing-here")), null);
  // The last level-name holds, as for Java.
  fs.writeFileSync(path.join(dir, "server.properties"), "level-name=other\nlevel-name=world\n");
  assert.deepEqual(levelNameOf(dir), { name: "world" });

  // The second move fails: the older world.prev is put back, both are where they were.
  const dir2 = dataDir(root, 4, { previous: true });
  let calls = 0;
  const failSecond = async (a: string, b: string): Promise<void> => {
    calls++;
    if (calls === 2) throw Object.assign(new Error("EINVAL"), { code: "EINVAL" });
    await fs.promises.rename(a, b);
  };
  await assert.rejects(moveWorldAside(4, dir2, { rename: failSecond }), /world could not be moved to world\.prev \(EINVAL\): both are where they were/);
  assert.equal(fs.readFileSync(path.join(dir2, WORLD_DIR, "level.dat"), "utf8"), "the world of the last run");
  assert.equal(fs.readFileSync(path.join(dir2, PREVIOUS_DIR, "level.dat"), "utf8"), "the world of the run before");
  assert.ok(!fs.existsSync(path.join(dir2, ASIDE_DIR)));

  // EBUSY twice, then the move goes through.
  let busy = 2;
  await renameRetrying(path.join(dir2, "mods"), path.join(dir2, "mods2"), async (a, b) => {
    if (busy-- > 0) throw Object.assign(new Error("EBUSY"), { code: "EBUSY" });
    await fs.promises.rename(a, b);
  });
  assert.ok(fs.existsSync(path.join(dir2, "mods2")));

  // A link as world.prev: refused, its target untouched. A link inside world.prev: the link goes, its target stays.
  const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), "mc-reset-elsewhere-"));
  fs.writeFileSync(path.join(elsewhere, "keep.txt"), "not the server's");
  const dir3 = dataDir(root, 5);
  let linked = true;
  try {
    fs.symlinkSync(elsewhere, path.join(dir3, PREVIOUS_DIR), "junction");
  } catch {
    linked = false; // a system that allows no link: nothing to test here
  }
  if (linked) {
    assert.match(worldProblem(5, dir3) ?? "", /world\.prev is a link/);
    await assert.rejects(moveWorldAside(5, dir3), Refusal);
    assert.ok(fs.existsSync(path.join(elsewhere, "keep.txt")));
    assert.ok(fs.existsSync(path.join(dir3, WORLD_DIR, "level.dat")));
    const dir4 = dataDir(root, 6, { previous: true });
    fs.symlinkSync(elsewhere, path.join(dir4, PREVIOUS_DIR, "linked"), "junction");
    assert.deepEqual(await moveWorldAside(6, dir4), { replaced: true, leftAside: false });
    assert.ok(fs.existsSync(path.join(elsewhere, "keep.txt")), "deleting world.prev removed the link, not what it points to");
  }
});

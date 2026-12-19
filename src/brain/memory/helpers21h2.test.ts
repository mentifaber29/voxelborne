// 21h2 (docs/phases/21h2.md), the owner's word of 2026-12-06: the saved helpers go with the agent into every world in normal use
// (one helpers.json in the memory root, helpersFile.ts); an eval run, a short one and a whole one alike, starts with none. The
// helpers of one world seen in another, the gathering of the worlds' own files (adopted, moved aside, a name clash, nothing
// deleted), two processes of two worlds writing at once, the eval's empty start and a resumed run's helpers.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, test } from "node:test";
import { hashedSeedOf, type WorldSeen } from "../../core/worldSeen";
import { runMemoryRoot, runStores } from "../../eval/agents/brainAgent";
import { seedRunMemory } from "../../eval/resume";
import { findScenario } from "../../eval/scenarios";
import { memoryDigest } from "./digest";
import { setLockWaitMs } from "./files";
import { HELPERS_ASIDE_FILE, HELPERS_FILE, MAX_HELPERS, describeGathered, gatherHelpers, isMemoryDirName, mergeHelpers, type HelperAside } from "./helpersFile";
import { MemoryStore, type Helper } from "./store";
import { LEGACY_TICKS_PER_SECOND, enterWorld, serverName } from "./worlds";

const SERVER = serverName("127.0.0.1", 25565);
const OTHER = serverName("127.0.0.1", 25566);
const TEST_HASH = hashedSeedOf("mcagent-eval")!;
const A = "1111111111111111";
const B = "2222222222222222";
const seen = (hashedSeed: string | null, age: number | null): WorldSeen => ({ hashedSeed, age });
const here = { position: { x: 0, y: 64, z: 0 }, dimension: "overworld" };

const CHOP = `async (n) => {
  await mc.collect("*_log", n);
  return mc.inventory();
}`;

afterEach(() => setLockWaitMs(5000));

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "helpers21h2-"));
}

const ticks = (): (() => Date) => {
  let t = Date.parse("2026-12-06T22:00:00Z");
  return () => new Date((t += 1000));
};

/** Every file under a directory, relative, sorted. */
function filesUnder(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string, rel: string): void => {
    for (const name of fs.readdirSync(d)) {
      const at = path.join(d, name);
      if (fs.statSync(at).isDirectory()) walk(at, `${rel}${name}/`);
      else out.push(`${rel}${name}`);
    }
  };
  walk(dir, "");
  return out.sort();
}

const h = (name: string, code: string, time: string, description = `${name} helps`): Helper => ({ name, description, code, time });
const names = (list: readonly { name: string }[]): string[] => list.map((x) => x.name);

test("21h2: a helper saved in world A is there in world B at once, for a team and a sub-agent too; places stay each world's", () => {
  const root = tempRoot();
  const now = ticks();
  const a = enterWorld(root, SERVER, seen(A, 5000), { now, seeds: [] });
  const inA = MemoryStore.forAgent(root, a.key, "Bob", false, now);
  inA.saveHelper("chopTree", "collects n logs", CHOP);
  inA.savePlace({ name: "home", kind: "base", position: { x: 1, y: 64, z: 1 }, dimension: "overworld" });
  // Another world on the same server: a new key, its own places, the same helpers.
  const b = enterWorld(root, SERVER, seen(B, 100), { now, seeds: [] });
  assert.notEqual(b.key, a.key);
  const inB = MemoryStore.forAgent(root, b.key, "Bob", false, now);
  assert.deepEqual(names(inB.helpers), ["chopTree"]);
  assert.deepEqual(inB.places, []);
  assert.ok(inB.programHelpers().some((x) => x.name === "chopTree" && x.code === CHOP), "programs in B can call it");
  assert.match(memoryDigest(inB, here, now(), { packs: false }), /Helpers, callable in programs:\n- helpers\.chopTree: collects n logs/);
  // A team's mate and a sub-agent in B (cliHive, workerMain: MemoryStore.open on the same root) see it as well.
  assert.deepEqual(names(MemoryStore.forAgent(root, b.key, "Sam", true, now).helpers), ["chopTree"]);
  assert.deepEqual(names(MemoryStore.open(root, b.key, now, "Bob_s1").helpers), ["chopTree"]);
  // A world on another server too.
  const c = enterWorld(root, OTHER, seen("3333333333333333", 100), { now, seeds: [] });
  assert.deepEqual(names(MemoryStore.forAgent(root, c.key, "Bob", false, now).helpers), ["chopTree"]);
  // Changed in B, A's store (open all along) reads the change; a new one in B is A's too.
  inB.saveHelper("chopTree", "collects n logs, the axe first", `async (n) => { await mc.equip("stone_axe"); await mc.collect("*_log", n); }`);
  inB.saveHelper("smeltAll", "smelts what is raw", "async () => 1");
  assert.deepEqual(inA.helpers.map((x) => [x.name, x.description]), [["chopTree", "collects n logs, the axe first"], ["smeltAll", "smelts what is raw"]]);
  assert.deepEqual(names(inA.places), ["home"]);
  // One file in the root; none in the worlds' directories.
  assert.ok(fs.existsSync(path.join(root, HELPERS_FILE)));
  assert.equal(inA.helpersFile, path.join(root, HELPERS_FILE));
  for (const key of [a.key, b.key, c.key]) assert.equal(fs.existsSync(path.join(root, key, HELPERS_FILE)), false, key);
});

test("21h2: the merge, pure: the newest of a name wins, another code set aside, a copy dropped, the root's order kept, the limit", () => {
  const at = "2026-12-06T22:00:00.000Z";
  const own = [h("b", "B1", "2026-12-01T00:00:00Z"), h("a", "A1", "2026-12-03T00:00:00Z")];
  const worlds = [
    { from: "world-1/helpers.json", helpers: [h("a", "A0", "2026-12-02T00:00:00Z"), h("c", "C1", "2026-12-05T00:00:00Z")] },
    { from: "world-2/helpers.json", helpers: [h("b", "B2", "2026-12-04T00:00:00Z"), h("d", "D1", "2026-12-01T12:00:00Z"), h("c", "C1", "2026-12-04T00:00:00Z")] }
  ];
  const { helpers, aside } = mergeHelpers(own, worlds, 10, at);
  // The root's b and a keep their places (b replaced in place by the newer one), the new names come oldest first.
  assert.deepEqual(helpers.map((x) => [x.name, x.code]), [["b", "B2"], ["a", "A1"], ["d", "D1"], ["c", "C1"]]);
  assert.equal(helpers.find((x) => x.name === "c")?.time, "2026-12-05T00:00:00Z", "of two copies, the newer's time");
  const why = (x: HelperAside): string => `${x.helper.name}:${x.helper.code}:${x.from}:${x.why}`;
  assert.deepEqual(aside.map(why), [
    "a:A0:world-1/helpers.json:a newer helper of this name was taken, from helpers.json (saved 2026-12-03T00:00:00Z)",
    "b:B1:helpers.json:a newer helper of this name was taken, from world-2/helpers.json (saved 2026-12-04T00:00:00Z)"
  ]);
  assert.ok(aside.every((x) => x.at === at));
  // The same time: the one met first (the root's) stays.
  const tie = mergeHelpers([h("a", "A1", "t")], [{ from: "w/helpers.json", helpers: [h("a", "A2", "t")] }], 10, at);
  assert.deepEqual(tie.helpers.map((x) => x.code), ["A1"]);
  assert.match(tie.aside[0]!.why, /^a helper saved at the same time of this name was taken, from helpers\.json/);
  // Past the limit: the oldest go aside, the order of the rest kept.
  const many = mergeHelpers([h("x", "X", "2026-12-03")], [{ from: "w/helpers.json", helpers: [h("y", "Y", "2026-12-01"), h("z", "Z", "2026-12-02")] }], 2, at);
  assert.deepEqual(names(many.helpers), ["x", "z"]);
  assert.deepEqual(many.aside.map((x) => [x.helper.name, x.why]), [["y", "past the limit of 2 helpers: the newest 2 were taken"]]);
  assert.equal(MAX_HELPERS, 60);
});

test("21h2: what is a world's directory to gather from, and what is not", () => {
  for (const name of [`world-${A}`, `world-${A}-2`, "world-unknown", "127.0.0.1-25565", "host.docker.internal-25565", "127.0.0.1-25565.aside-20261206T213000", "127.0.0.1-25565.aside-20261206T213000-2"]) {
    assert.equal(isMemoryDirName(name), true, name);
  }
  // An eval run's temporary root (mkdtemp: 6 characters), a test's, anything else.
  for (const name of ["mc-brain-memory-aB3xYz", "mc-brain-memory-123456", "eval", "agents", "worlds21h-Q1w2E3", "notes"]) assert.equal(isMemoryDirName(name), false, name);
});

/** A world's own helpers.json as code before 21h2 wrote it. */
function writeWorldHelpers(root: string, dir: string, helpers: Helper[]): void {
  fs.mkdirSync(path.join(root, dir), { recursive: true });
  fs.writeFileSync(path.join(root, dir, HELPERS_FILE), `${JSON.stringify(helpers, null, 2)}\n`);
}

test("21h2: the gathering from several worlds' directories (an adopted old one, one moved aside, a world's), a name clash, nothing deleted", () => {
  const root = tempRoot();
  // Before 21h: the server's old directory, written in the tests' world (it is adopted), with helpers.
  fs.mkdirSync(path.join(root, SERVER), { recursive: true });
  fs.writeFileSync(path.join(root, SERVER, "journal.Bob.json"), JSON.stringify([{ id: "t1", goal: "Mine.", workedSeconds: 100 }]));
  writeWorldHelpers(root, SERVER, [h("chopTree", CHOP, "2026-11-20T10:00:00.000Z", "collects logs"), h("mineIron", "async () => 'old'", "2026-11-21T10:00:00.000Z", "mines iron, old")]);
  // Another server's old directory, of another world: it is moved aside, its helpers are gathered all the same.
  fs.mkdirSync(path.join(root, OTHER), { recursive: true });
  fs.writeFileSync(path.join(root, OTHER, "places.json"), "[]\n");
  writeWorldHelpers(root, OTHER, [h("buildHut", "async () => 'hut'", "2026-11-22T10:00:00.000Z")]);
  const adopted = enterWorld(root, SERVER, seen(TEST_HASH, 100 * LEGACY_TICKS_PER_SECOND + 1), { seeds: ["mcagent-eval"] });
  const aside = enterWorld(root, OTHER, seen(B, 10_000_000), { now: () => new Date("2026-12-06T21:30:00Z"), seeds: ["mcagent-eval"] });
  assert.equal(adopted.adopted, SERVER);
  assert.equal(aside.movedAside?.to, `${OTHER}.aside-20261206T213000`);
  // A world of 21h with its own file: mineIron again, newer, other code (it wins); chopTree the same code (a copy).
  writeWorldHelpers(root, `world-${A}`, [h("mineIron", "async () => 'new'", "2026-12-02T10:00:00.000Z", "mines iron, new"), h("chopTree", CHOP, "2026-12-01T10:00:00.000Z", "collects logs")]);
  // Not a world's: an eval run's temporary root lying in this one. Left alone.
  writeWorldHelpers(root, "mc-brain-memory-aB3xYz", [h("evalOnly", "async () => 0", "2026-12-03T00:00:00.000Z")]);
  const before = filesUnder(root);
  const bytes = new Map(before.map((f) => [f, fs.readFileSync(path.join(root, f))]));

  const gathered = gatherHelpers(root, () => new Date("2026-12-06T22:00:00Z"));
  assert.ok(gathered);
  assert.deepEqual(gathered.from.map((f) => [f.dir, f.helpers, f.keptAs]), [
    [aside.movedAside!.to, 1, "helpers.json.migrated"],
    [`world-${A}`, 2, "helpers.json.migrated"],
    [adopted.key, 2, "helpers.json.migrated"]
  ]);
  assert.deepEqual([gathered.helpers, gathered.aside], [3, 1]);
  assert.match(describeGathered(gathered, root), /in .*helpers\.json now, which every world shares: 3 in all\. 1 set aside \(an older one of a name with other code, or past the limit of 60\), in .*helpers\.aside\.json\. Each world's old file is kept as helpers\.json\.migrated\.$/);
  const shared = JSON.parse(fs.readFileSync(path.join(root, HELPERS_FILE), "utf8")) as Helper[];
  // By the time each was saved, oldest first; a name met again keeps its place, the newer one in it.
  assert.deepEqual(shared.map((x) => [x.name, x.description]), [["chopTree", "collects logs"], ["mineIron", "mines iron, new"], ["buildHut", "buildHut helps"]]);
  assert.equal(shared.find((x) => x.name === "chopTree")?.time, "2026-12-01T10:00:00.000Z");
  // The older mineIron with other code: in the side file, with where it was and why.
  const set = JSON.parse(fs.readFileSync(path.join(root, HELPERS_ASIDE_FILE), "utf8")) as HelperAside[];
  assert.deepEqual(set.map((x) => [x.helper.name, x.helper.code, x.from, x.why]), [["mineIron", "async () => 'old'", `${adopted.key}/helpers.json`, `a newer helper of this name was taken, from world-${A}/helpers.json (saved 2026-12-02T10:00:00.000Z)`]]);
  // Nothing deleted: every file as it was, the worlds' helpers.json under their new name with the same bytes.
  const after = filesUnder(root);
  for (const f of before) {
    const now = f.endsWith(`/${HELPERS_FILE}`) && !f.startsWith("mc-brain-memory-") ? `${f}.migrated` : f;
    assert.ok(after.includes(now), `${f} is gone`);
    assert.deepEqual(fs.readFileSync(path.join(root, now)), bytes.get(f), `${f} changed`);
  }
  assert.deepEqual(after.filter((f) => !before.includes(f) && !f.endsWith(".migrated")), [HELPERS_ASIDE_FILE, HELPERS_FILE]);
  // Once: a second gathering finds nothing; a store of any world reads the three.
  assert.equal(gatherHelpers(root), null);
  assert.deepEqual(names(MemoryStore.forAgent(root, aside.key, "Bob", false).helpers), ["chopTree", "mineIron", "buildHut"]);
  // A world's file that turns up again (a copy of the code before 21h2 wrote one): gathered when a store opens, its file renamed beside the first.
  writeWorldHelpers(root, adopted.key, [h("mineIron", "async () => 'old'", "2026-11-21T10:00:00.000Z"), h("eatUp", "async () => 2", "2026-12-06T21:00:00.000Z")]);
  const store = MemoryStore.forAgent(root, adopted.key, "Bob", false);
  assert.deepEqual(names(store.helpers), ["chopTree", "mineIron", "buildHut", "eatUp"]);
  assert.equal(store.helpers.find((x) => x.name === "mineIron")?.code, "async () => 'new'");
  assert.ok(fs.readdirSync(path.join(root, adopted.key)).some((f) => /^helpers\.json\.migrated-\d+$/.test(f)));
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, HELPERS_ASIDE_FILE), "utf8")).length, 2, "the old mineIron again, beside the first");
});

test("21h2: a store opening while another process gathers (the lock held) does not fail; the next opening gathers", async () => {
  const root = tempRoot();
  writeWorldHelpers(root, `world-${A}`, [h("chopTree", CHOP, "2026-12-01T10:00:00.000Z")]);
  const holder = spawn(process.execPath, ["-e", "setTimeout(() => {}, 10000)"]);
  try {
    fs.writeFileSync(path.join(root, `${HELPERS_FILE}.lock`), String(holder.pid));
    setLockWaitMs(100);
    const store = MemoryStore.open(root, `world-${B}`, undefined, "Bob");
    assert.deepEqual(store.helpers, []);
    assert.ok(fs.existsSync(path.join(root, `world-${A}`, HELPERS_FILE)), "left where it was");
  } finally {
    holder.kill();
  }
  await new Promise((resolve) => holder.once("exit", resolve));
  const store = MemoryStore.open(root, `world-${B}`, undefined, "Bob");
  assert.deepEqual(names(store.helpers), ["chopTree"]);
});

/** A child process that opens the store of `world` under `root` as `bot` and, from `startAt` on, saves 25 helpers five times over. */
function writer(root: string, world: string, bot: string, startAt: number): Promise<{ first: number; last: number }> {
  const code = `
const { MemoryStore } = require(process.argv[1]);
const [root, world, bot, startAt] = process.argv.slice(2);
const memory = MemoryStore.open(root, world, undefined, bot);
while (Date.now() < Number(startAt)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2);
const first = Date.now();
for (let round = 0; round < 5; round++) for (let i = 0; i < 25; i++) memory.saveHelper(bot + "H" + i, "helper " + i + " of " + bot, "async () => " + (round * 100 + i));
process.stdout.write(JSON.stringify({ first, last: Date.now() }));
`;
  const child = spawn(process.execPath, ["--import", "tsx", "-e", code, path.join(__dirname, "store.ts"), root, world, bot, String(startAt)], { stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  let err = "";
  child.stdout.on("data", (d: Buffer) => (out += d.toString()));
  child.stderr.on("data", (d: Buffer) => (err += d.toString()));
  return new Promise((resolve, reject) => {
    child.once("exit", (status) => {
      if (status !== 0) reject(new Error(`${bot} ended with ${status}: ${err}`));
      else resolve(JSON.parse(out) as { first: number; last: number });
    });
  });
}

test("21h2: two processes in two worlds of one memory save helpers at once: nothing is lost", { timeout: 120_000 }, async () => {
  const root = tempRoot();
  const startAt = Date.now() + 8000;
  const [alex, sam] = await Promise.all([writer(root, `world-${A}`, "Alex", startAt), writer(root, `world-${B}`, "Sam", startAt)]);
  assert.ok(alex.first < sam.last && sam.first < alex.last, `the two wrote at the same time: ${JSON.stringify({ alex, sam })}`);
  const saved = JSON.parse(fs.readFileSync(path.join(root, HELPERS_FILE), "utf8")) as Helper[];
  assert.equal(saved.length, 50);
  for (const bot of ["Alex", "Sam"]) for (let i = 0; i < 25; i++) assert.equal(saved.find((x) => x.name === `${bot}H${i}`)?.code, `async () => ${400 + i}`, `${bot}H${i}`);
  assert.equal(fs.existsSync(path.join(root, `${HELPERS_FILE}.lock`)), false);
});

test("21h2: an eval run starts with no helper, a short run and a whole run alike, though the owner's memory has helpers and holds the run's own root", () => {
  // The owner's memory of normal use: a helper saved in a world, another still in a world's own file from before 21h2.
  const normal = tempRoot();
  const now = ticks();
  const a = enterWorld(normal, SERVER, seen(A, 5000), { now, seeds: [] });
  MemoryStore.forAgent(normal, a.key, "Bob", false, now).saveHelper("chopTree", "collects n logs", CHOP);
  writeWorldHelpers(normal, `world-${B}`, [h("mineIron", "async () => 1", "2026-12-01T10:00:00.000Z")]);
  const keep = { BRAIN_MEMORY_DIR: process.env.BRAIN_MEMORY_DIR, TEMP: process.env.TEMP, TMP: process.env.TMP, TMPDIR: process.env.TMPDIR };
  // BRAIN_MEMORY_DIR names it; the system's temporary directory is it too, so the run's temporary root lies inside it.
  process.env.BRAIN_MEMORY_DIR = normal;
  process.env.TEMP = process.env.TMP = process.env.TMPDIR = normal;
  const runRoots: string[] = [];
  try {
    // A short scenario and the whole run: the eval agents' memory does not depend on the scenario (brainAgent.ts setUp:
    // runMemoryRoot for every run; the stores of the root bot, a team's mates and the hive's sub-agents all on that root).
    for (const [id, whole] of [["t1-wooden-pickaxe", false], ["z1-dragon-from-nothing", true]] as const) {
      assert.equal(findScenario(id)?.freshWorld === true, whole, id);
      const root = runMemoryRoot();
      runRoots.push(root);
      assert.equal(path.dirname(root), normal, "the run's root lies in the owner's memory root here");
      const { memory } = runStores(root, "AgentBot_1");
      assert.deepEqual(memory.helpers, [], id);
      assert.equal(memory.helpersFile, path.join(root, HELPERS_FILE));
      assert.ok(!memory.programHelpers().some((x) => x.name === "chopTree" || x.name === "mineIron"), id);
      assert.match(memoryDigest(memory, here, now(), { packs: false }), /^Memory: empty so far/, id);
      assert.deepEqual(runStores(root, "AgentBot_2", true).memory.helpers, [], `${id}: a team's mate`);
      assert.deepEqual(MemoryStore.open(root, "eval", undefined, "AgentBot_1_s1").helpers, [], `${id}: a sub-agent of the hive`);
      // What the run saves is the run's: not in the owner's memory.
      memory.saveHelper(`runOnly${whole ? "Whole" : "Short"}`, "a run's own", "async () => 3");
    }
    // The owner's memory opened in normal use: its own helpers (the world file's gathered), none of the runs'.
    const store = MemoryStore.forAgent(normal, a.key, "Bob", false, now);
    assert.deepEqual(names(store.helpers).sort(), ["chopTree", "mineIron"]);
    for (const root of runRoots) assert.deepEqual(names(JSON.parse(fs.readFileSync(path.join(root, HELPERS_FILE), "utf8")) as Helper[]), [root === runRoots[0] ? "runOnlyShort" : "runOnlyWhole"], "a run's file untouched");
  } finally {
    for (const [k, v] of Object.entries(keep)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test("21h2: a resumed eval run keeps the helpers of the run it resumes, in its own root", () => {
  const root = runMemoryRoot();
  const helpers = [h("cageBlaze", "async () => 'cage'", "2026-11-27T01:00:00.000Z", "builds the cage")];
  const seeded = seedRunMemory(root, "eval", "EvalBot", { memory: { places: [], notes: [], helpers, containers: [], profile: "" }, tasks: null, summary: null, seconds: 3600, outcome: "timeout" });
  assert.equal(seeded.helpers, 1);
  assert.ok(fs.existsSync(path.join(root, HELPERS_FILE)));
  assert.equal(fs.existsSync(path.join(root, "eval", HELPERS_FILE)), false);
  const { memory } = runStores(root, "EvalBot");
  assert.deepEqual(memory.helpers, helpers);
  assert.deepEqual(MemoryStore.open(root, "eval", undefined, "EvalBot_s1").helpers, helpers, "its sub-agents too");
});

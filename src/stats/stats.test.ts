// stats1: the run statistics: the record a trace makes (from fixtures cut out of real z1 runs by keeping the
// records the extraction reads: z4a-s1 dead after 19 min, z5h-s8 dead at a fortress, z5d-s4 timed out in the
// Nether, z4b-s2 with its rods dead in lava), the store, the version a run came from, the runner's call and
// the tab's figures.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { lockWait, setLockWaitMs } from "../brain/memory/files";
import { byVersion, countBy, deathRows, defaultFilter, filterRuns, funnel, netherCorrelation, phaseRisk, summarize, trend, versionsOf } from "./aggregate";
import { RunCollector, addLine, hasFullGear, labelOf, looksLikeDeath, peekLine, phaseAt, readDeathMessage } from "./record";
import { checkRun, recordRunStats } from "./runHook";
import { readStore, removeRecords, saveRecord, statsFile } from "./store";
import { extractTraceFile, findTraceFiles } from "./traceFile";
import { MILESTONES, furthestMilestone, modeOf, type RunRecord } from "./types";
import { commitInPath, currentCodeVersion, parseArchived, versionOfTracePath } from "./version";

const FIXTURES = path.join(__dirname, "fixtures");
const fixture = (name: string): string => path.join(FIXTURES, name);
const NO_VERSION = { commit: null, source: null } as const;
const NOW = Date.parse("2026-11-24T00:00:00Z");
const tempDir = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "mc-stats-"));

const extract = async (name: string): Promise<RunRecord> => {
  const record = await extractTraceFile(fixture(name), NO_VERSION, NOW);
  assert.ok(record, `${name} has a run_start`);
  return record;
};

/** A run's trace written line by line, for the cases no real run had. */
function collect(lines: Array<Record<string, unknown>>, meta: Partial<{ tracePath: string; mtimeMs: number; now: number }> = {}): RunRecord {
  const c = new RunCollector();
  for (const line of lines) addLine(c, JSON.stringify(line));
  const record = c.finish({ tracePath: meta.tracePath ?? "runs/x1-s1/2026-11-23_10-00-00_z1-dragon-from-nothing_brain/run-01.jsonl", bytes: 1, mtimeMs: meta.mtimeMs ?? NOW - 3_600_000, version: NO_VERSION, now: meta.now ?? NOW });
  assert.ok(record);
  return record;
}

const START = { t: 1000, type: "run_start", scenario: "z1-dragon-from-nothing", agent: "brain", run: 1, clock: { t0EpochMs: 1_795_400_000_000 }, budget: { maxSeconds: 18000 }, perception: { profile: "open" }, success: { type: "advancement", id: "minecraft:end/kill_dragon" } };
const minute = (m: number): number => 1000 + m * 60_000;

test("an early death: no milestone, the death message read (doomed to fall by a zombie), what it carried, the run's context", async () => {
  const r = await extract("z4a-early-death.jsonl");
  assert.equal(r.id, "1795423529218-1");
  // Not in a run's stamp folder: no label.
  assert.equal(r.label, null);
  assert.equal(r.scenario, "z1-dragon-from-nothing");
  assert.equal(r.mode, "vanilla");
  assert.equal(r.server, 1);
  assert.equal(r.outcome, "died");
  assert.equal(r.minutes, 19.4);
  assert.equal(r.budgetMinutes, 300);
  assert.deepEqual(r.milestones, {});
  assert.equal(r.netherEntry, null);
  assert.equal(r.deaths.length, 1);
  const d = r.deaths[0];
  assert.equal(d.minute, 19.4);
  assert.equal(d.cause, "was doomed to fall by Zombie");
  assert.equal(d.killer, "Zombie");
  assert.equal(d.kind, "fall");
  assert.equal(d.label, "fall");
  assert.equal(d.dimension, "overworld");
  assert.deepEqual(d.at, { x: -10023, y: -24, z: 5536 });
  assert.equal(d.phase, "gear");
  assert.deepEqual(d.gear?.armour, [null, "iron_chestplate", null, "iron_boots"]);
  assert.equal(d.gear?.pieces, 2);
  assert.equal(d.gear?.shield, false);
  assert.equal(d.gear?.sword, "stone_sword");
  assert.equal(r.usage?.llmCalls, 35);
  assert.equal(r.startedAt, "2026-11-23T08:45:36.349Z");
});

test("a death at a fortress: the Nether and the fortress (findFortress's answer), the blaze's blow on the way to the rods", async () => {
  const r = await extract("z5h-nether-death.jsonl");
  assert.equal(r.outcome, "died");
  assert.deepEqual(r.milestones, { nether: 160.4, fortress: 185 });
  assert.equal(r.most.blazeRods, 6);
  assert.deepEqual(r.netherEntry, { minute: 160.4, health: 20, food: 16, gear: { armour: ["golden_helmet", "iron_chestplate", "iron_leggings", "iron_boots"], pieces: 4, shield: true, sword: "stone_sword", meals: 17 } });
  const d = r.deaths[0];
  assert.equal(d.cause, "was slain by Blaze");
  assert.equal(d.label, "blaze");
  assert.equal(d.kind, "melee");
  assert.equal(d.dimension, "the_nether");
  // Without the full gear (a stone sword) but at a fortress: on its way to the rods, not to the gear.
  assert.equal(d.phase, "rods");
  assert.equal(d.health, 8.2);
  assert.equal(d.gear?.meals, 0);
  assert.equal(r.dimensionMinutes.the_nether, 31.6);
});

test("a timeout in the Nether: full gear with the golden helmet, no death, the time in each dimension", async () => {
  const r = await extract("z5d-nether-timeout.jsonl");
  assert.equal(r.outcome, "timeout");
  assert.equal(r.minutes, 300);
  assert.deepEqual(r.deaths, []);
  assert.deepEqual(r.milestones, { gear: 70.7, nether: 128.1 });
  assert.equal(r.most.pearls, 6);
  assert.equal(r.netherEntry?.gear?.meals, 22);
  assert.equal(r.dimensionMinutes.overworld, 128.1);
  assert.ok((r.dimensionMinutes.the_nether ?? 0) > 165);
  assert.equal(r.firsts.iron_pickaxe, 28.7);
  assert.equal(r.firsts.ender_pearl, 121.3);
});

test("the rods and a death in lava on the way to the pearls", async () => {
  const r = await extract("z4b-rods-pearls-lava.jsonl");
  assert.deepEqual(r.milestones, { gear: 47.3, nether: 140, fortress: 162.4, rods: 168.4 });
  assert.equal(r.most.blazeRods, 8);
  assert.equal(r.most.pearls, 7);
  const d = r.deaths[0];
  assert.equal(d.kind, "lava");
  assert.equal(d.label, "lava");
  assert.equal(d.killer, null);
  assert.equal(d.phase, "pearls");
});

test("the End, the dragon by the run's success, eyes counted as rods and pearls, setup deaths left out", () => {
  const inv = (more: Record<string, number>) => ({ iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, shield: 1, iron_sword: 1, cooked_beef: 20, ...more });
  const r = collect([
    { t: 500, type: "death", x: 0, y: 60, z: 0 },
    START,
    { t: minute(10), type: "state", x: 0, y: 64, z: 0, dimension: "overworld", health: 20, food: 20, inventory: inv({}) },
    { t: minute(40), type: "state", x: 0, y: 64, z: 0, dimension: "the_nether", health: 20, food: 20, inventory: inv({}) },
    { t: minute(50), type: "state", x: 0, y: 64, z: 0, dimension: "the_nether", health: 20, food: 20, inventory: inv({ blaze_rod: 3, blaze_powder: 8 }) },
    { t: minute(80), type: "state", x: 0, y: 64, z: 0, dimension: "overworld", health: 20, food: 20, inventory: inv({ blaze_rod: 1, ender_eye: 12 }) },
    { t: minute(120), type: "state", x: 0, y: 64, z: 0, dimension: "the_end", health: 20, food: 20, inventory: inv({}) },
    { t: minute(130), type: "run_end", outcome: "success", seconds: 130 * 60, usage: { llmCalls: 9, inputTokens: 100, cachedInputTokens: 50, outputTokens: 10 }, server: 3 }
  ]);
  assert.deepEqual(r.milestones, { gear: 10, nether: 40, fortress: 50, rods: 50, pearls: 80, end: 120, dragon: 130 });
  assert.deepEqual(r.deaths, []);
  assert.equal(r.outcome, "success");
  assert.equal(r.mode, "open");
  assert.equal(r.server, 3);
  assert.equal(r.label, "x1-s1");
  assert.equal(r.most.eyes, 12);
  assert.equal(furthestMilestone(r), MILESTONES.indexOf("dragon"));
});

test("a trace with no end: running while its file still changes, stopped (aborted) when it has not for a while; usage from the last model call", () => {
  const lines = [START, { t: minute(5), type: "brain_llm", total: { llmCalls: 4, inputTokens: 40, cachedInputTokens: 0, outputTokens: 4 } }, { t: minute(7), type: "tick", avg: 3 }];
  const running = collect(lines, { mtimeMs: NOW - 60_000 });
  assert.equal(running.outcome, "running");
  assert.equal(running.minutes, 7);
  assert.equal(running.endedAt, null);
  assert.equal(running.usage?.llmCalls, 4);
  assert.equal(collect(lines, { mtimeMs: NOW - 3_600_000 }).outcome, "aborted");
});

test("a trace from before the clock (ov1) is told by its folders: two runs started in one second on two servers stay two", () => {
  const { clock: _clock, ...noClock } = START;
  const a = collect([noClock], { tracePath: String.raw`C:\x\runs\2026-11-19_19-54-15_settlement-run_s7\2026-11-19_19-54-15_bw6-cottage_brain\run-01.jsonl` });
  const b = collect([noClock], { tracePath: "/x/runs/2026-11-19_19-54-15_settlement-run_s6/2026-11-19_19-54-15_bw6-cottage-from-nothing_brain/run-01.jsonl" });
  assert.equal(a.id, "2026-11-19_19-54-15_settlement-run_s7/2026-11-19_19-54-15_bw6-cottage_brain/run-01");
  assert.notEqual(a.id, b.id);
  // The stamp folder's local time plus the run_start's t (1 s).
  assert.equal(a.startedAt, new Date(new Date(2026, 10, 19, 19, 54, 15).getTime() + 1000).toISOString());
});

test("a death with no message is named by its last hurt; two deaths take a message each; a mate's death is not the run's", () => {
  const r = collect([
    START,
    { t: minute(1), type: "state", x: 0, y: 64, z: 0, dimension: "overworld", health: 20, food: 20, inventory: {} },
    { t: minute(2) - 3000, type: "hurt", damage: "mob_attack", cause: { name: "zombie" } },
    { t: minute(2), type: "death", x: 1, y: 2, z: 3 },
    { t: minute(3), type: "death", x: 1, y: 2, z: 3, bot: "EvalBot2" },
    { t: minute(4) - 500, type: "chat", position: "system", message: "EvalBot drowned" },
    { t: minute(4) - 400, type: "chat", position: "system", message: "EvalBot has made the advancement [Stone Age]" },
    { t: minute(4), type: "death", x: 1, y: 2, z: 3 },
    { t: minute(5) - 900, type: "chat", position: "system", message: "EvalBot was shot by Skeleton" },
    { t: minute(5), type: "death", x: 1, y: 2, z: 3 }
  ]);
  assert.deepEqual(
    r.deaths.map((d) => [d.minute, d.label, d.kind, d.cause]),
    [
      [2, "zombie", "melee", null],
      [4, "drowning", "drowning", "drowned"],
      [5, "skeleton", "ranged", "was shot by Skeleton"]
    ]
  );
});

test("death messages: kinds and killers; lines that are no death", () => {
  const cases: Array<[string, string, string | null]> = [
    ["EvalBot was slain by Zombie Villager", "melee", "Zombie Villager"],
    ["EvalBot was killed by Witch using magic", "magic", "Witch"],
    ["EvalBot was burned to a crisp while fighting Ghast", "fire", "Ghast"],
    ["EvalBot tried to swim in lava to escape Zombie", "lava", "Zombie"],
    ["EvalBot was blown up by Creeper", "explosion", "Creeper"],
    ["EvalBot was impaled by Drowned", "ranged", "Drowned"],
    ["EvalBot suffocated in a wall", "suffocation", null],
    ["EvalBot fell from a high place", "fall", null],
    ["EvalBot starved to death", "starvation", null],
    ["EvalBot was pricked to death", "other", null]
  ];
  for (const [message, kind, killer] of cases) {
    const read = readDeathMessage(message);
    assert.equal(read.kind, kind, message);
    assert.equal(read.killer, killer, message);
  }
  assert.equal(looksLikeDeath("EvalBot has completed the challenge [Hot Tourist Destinations]"), false);
  assert.equal(looksLikeDeath("Sleeping through this night"), false);
  assert.equal(looksLikeDeath("EvalBot joined the game"), false);
  assert.equal(looksLikeDeath("EvalBot drowned"), true);
});

test("full gear: four pieces of iron or better (a golden helmet for the head), a shield and an iron sword", () => {
  const kit = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, diamond_boots: 1, shield: 1, iron_sword: 1 };
  assert.equal(hasFullGear(kit), true);
  assert.equal(hasFullGear({ ...kit, iron_helmet: 0, golden_helmet: 1 }), true);
  assert.equal(hasFullGear({ ...kit, shield: 0 }), false);
  assert.equal(hasFullGear({ ...kit, iron_sword: 0, stone_sword: 1 }), false);
  assert.equal(hasFullGear({ ...kit, iron_leggings: 0, golden_leggings: 1 }), false);
});

test("the phase of a minute is the milestone after the furthest reached by then", () => {
  assert.equal(phaseAt({}, 10), "gear");
  assert.equal(phaseAt({ gear: 20 }, 10), "gear");
  assert.equal(phaseAt({ gear: 20, nether: 40 }, 30), "nether");
  assert.equal(phaseAt({ nether: 40, fortress: 50 }, 60), "rods");
  assert.equal(phaseAt({ gear: 1, nether: 2, fortress: 3, rods: 4, pearls: 5, end: 6, dragon: 7 }, 8), "done");
});

test("trace lines: the type peeked without parsing, a broken line skipped, the label from the folder", () => {
  assert.deepEqual(peekLine('{"t":12.5,"type":"tick","avg":1}'), { t: 12.5, type: "tick" });
  assert.equal(peekLine("not json"), null);
  const c = new RunCollector();
  addLine(c, '{"t":1,"type":"run_start","scenario":"s1","run":2');
  assert.equal(c.finish({ tracePath: "a/run-01.jsonl", bytes: 0, mtimeMs: 0, version: NO_VERSION }), null);
  assert.equal(labelOf("C:\\x\\runs\\z5d-s4\\2026-11-23_16-26-37_z1-dragon-from-nothing_brain\\run-01.jsonl"), "z5d-s4");
  assert.equal(labelOf("/x/runs/2026-11-23_16-26-37_z1-dragon-from-nothing_brain/run-01.jsonl"), null);
  assert.equal(modeOf("open:radius=48,walls=off"), "open");
  assert.equal(modeOf(null), "unknown");
});

test("the store: appended once, unchanged when read again, a later reading of the run replaces it, its known version kept", async () => {
  const dir = tempDir();
  const file = path.join(dir, "nested", "run-stats.jsonl");
  const r = await extract("z4a-early-death.jsonl");
  const archived = { ...r, version: { commit: "055c1fa", source: "archive" as const, committedAt: "2026-11-23T22:00:00+01:00" } };
  assert.equal(saveRecord(file, archived).change, "added");
  // The backfill's reading: the same run, read later, from a folder with no commit in its name.
  assert.equal(saveRecord(file, { ...r, extractedAt: "2026-11-25T00:00:00.000Z" }).change, "same");
  const later = { ...r, outcome: "timeout", version: { commit: "055c1fa", source: "path" as const } };
  const saved = saveRecord(file, later);
  assert.equal(saved.change, "updated");
  assert.equal(saved.record.version.source, "archive");
  fs.appendFileSync(file, "{broken\n");
  const read = readStore(file);
  assert.equal(read.records.length, 1);
  assert.equal(read.records[0].outcome, "timeout");
  assert.deepEqual(read.problems, ["line 3: not JSON"]);
  assert.equal(fs.readFileSync(file, "utf8").trim().split("\n").length, 3);
  assert.deepEqual(readStore(path.join(dir, "none.jsonl")), { records: [], problems: [] });
});

test("the store: runs that end at the same moment each keep their record, and none is mixed with another", async () => {
  const dir = tempDir();
  const file = path.join(dir, "run-stats.jsonl");
  const workers = ["a", "b", "c", "d"];
  const each = 25;
  // Time for every worker to start under a busy machine; they all save from the same moment on.
  const startAt = Date.now() + 6000;
  const worker = path.join(__dirname, "testing", "saveWorker.ts");
  const ended = await Promise.all(
    workers.map(
      (who) =>
        new Promise<{ code: number | null; stderr: string }>((resolve) => {
          const child = spawn(process.execPath, ["--import", "tsx", worker, file, who, String(startAt), String(each)], { cwd: path.resolve(__dirname, "..", ".."), stdio: ["ignore", "ignore", "pipe"], env: { ...process.env, NODE_NO_WARNINGS: "1" } });
          let stderr = "";
          child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
          child.on("exit", (code) => resolve({ code, stderr }));
        })
    )
  );
  for (const e of ended) assert.equal(e.code, 0, e.stderr);
  const read = readStore(file);
  assert.deepEqual(read.problems, []);
  assert.equal(read.records.length, workers.length * each);
  assert.equal(fs.readFileSync(file, "utf8").trim().split("\n").length, workers.length * each);
  for (const who of workers) assert.equal(read.records.filter((r) => r.id.startsWith(`${who}-`)).length, each, who);
  assert.equal(fs.existsSync(`${file}.lock`), false, "no lock is left behind");
});

test("the store: a save waits for its lock however short the process's own wait is, takes a dead holder's at once, and leaves the wait as it was", async () => {
  const dir = tempDir();
  const file = path.join(dir, "run-stats.jsonl");
  const r = await extract("z4a-early-death.jsonl");
  const before = lockWait();
  try {
    // An agent's process: its event loop must not wait for a file (src/brain/memory/files.ts).
    setLockWaitMs(30);
    // A lock a killed process left: node itself, which every system has.
    fs.writeFileSync(`${file}.lock`, String(spawnSync(process.execPath, ["-e", ""]).pid));
    const started = Date.now();
    assert.equal(saveRecord(file, r).change, "added");
    assert.ok(Date.now() - started < 2000, `took ${Date.now() - started} ms`);
    assert.equal(lockWait(), 30);
    assert.equal(fs.existsSync(`${file}.lock`), false);
    // Another run holds the lock for a moment longer than this process would wait: the save still gets it.
    const holder = spawn(process.execPath, ["-e", "setTimeout(() => {}, 20000)"]);
    try {
      fs.writeFileSync(`${file}.lock`, String(holder.pid));
      const release = spawn(process.execPath, ["-e", `setTimeout(() => require("fs").rmSync(${JSON.stringify(`${file}.lock`)}, { force: true }), 400)`]);
      const second = saveRecord(file, { ...r, id: `${r.id}-2` });
      release.kill();
      assert.equal(second.change, "added");
      assert.equal(lockWait(), 30);
      assert.equal(readStore(file).records.length, 2);
    } finally {
      holder.kill();
    }
  } finally {
    setLockWaitMs(before);
  }
});

test("fw3: runs taken out of the store by id or label: every line of them, the others and lines that are no record untouched", () => {
  const dir = tempDir();
  const file = path.join(dir, "run-stats.jsonl");
  const a = run({ id: "a", label: "check-1" });
  const b = run({ id: "b", label: "zp1-s2" });
  const c = run({ id: "c", label: null });
  saveRecord(file, a);
  saveRecord(file, b);
  saveRecord(file, c);
  saveRecord(file, { ...a, label: "check-1", minutes: a.minutes + 1 }); // the run written again: a second line of its id
  fs.appendFileSync(file, "not a record\n");
  assert.deepEqual(removeRecords(file, ["nothing-of-that-name"]), []);
  const gone = removeRecords(file, ["check-1", "c"]);
  assert.deepEqual(gone.map((r) => r.id).sort(), ["a", "c"]);
  const after = readStore(file);
  assert.deepEqual(after.records.map((r) => r.id), ["b"]);
  assert.equal(after.problems.length, 1);
  assert.deepEqual(fs.readdirSync(dir).filter((n) => n.endsWith(".next")), []);
  assert.deepEqual(removeRecords(path.join(dir, "none.jsonl"), ["a"]), []);
});

test("the store's file: RUN_STATS_FILE, off, none under the test runner, else the cache beside the locks", () => {
  assert.equal(statsFile({ RUN_STATS_FILE: "off" }), null);
  assert.equal(statsFile({ NODE_TEST_CONTEXT: "child" }), null);
  assert.equal(statsFile({ RUN_STATS_FILE: "x/y.jsonl", NODE_TEST_CONTEXT: "child" }), path.resolve("x/y.jsonl"));
  assert.equal(statsFile({}), path.join(os.homedir(), ".cache", "voxelborne", "run-stats.jsonl"));
});

test("the code version: MC_CODE_VERSION, a snapshot's archived file, a snap-<commit> folder", () => {
  assert.equal(commitInPath("C:\\t\\scratchpad\\snap-055c1fa\\runs\\z7a-s4\\x\\run-01.jsonl"), "055c1fa");
  assert.equal(commitInPath("/a/snapshot/runs/run-01.jsonl"), null);
  assert.equal(parseArchived("$Format:%h|%cI|%s$\n"), null);
  assert.deepEqual(parseArchived("055c1fa|2026-11-23T21:10:00+01:00|README: 8z in the roadmap\n"), { commit: "055c1fa", source: "archive", committedAt: "2026-11-23T21:10:00+01:00", subject: "README: 8z in the roadmap" });
  assert.deepEqual(currentCodeVersion({ env: { MC_CODE_VERSION: "line-8z" } }), { commit: "line-8z", source: "env" });
  const dir = tempDir();
  const archived = path.join(dir, "archived-version.txt");
  fs.writeFileSync(archived, "abc1234|2026-11-23T21:10:00+01:00|a subject\n");
  assert.equal(currentCodeVersion({ env: {}, cwd: dir, archivedFile: archived }).commit, "abc1234");
  assert.deepEqual(versionOfTracePath(path.join(dir, "snap-abcdef0", "runs", "run-01.jsonl"), null), { commit: "abcdef0", source: "path" });
});

test("the runner's call: the finished trace's record in the store and a run_stats line; a failure only said", async () => {
  const dir = tempDir();
  const file = path.join(dir, "run-stats.jsonl");
  const trace = path.join(dir, "runs", "z9a-s2", "2026-11-23_10-00-00_z1-dragon-from-nothing_brain", "run-01.jsonl");
  fs.mkdirSync(path.dirname(trace), { recursive: true });
  fs.copyFileSync(fixture("z4a-early-death.jsonl"), trace);
  const written: Array<[string, Record<string, unknown>]> = [];
  await recordRunStats(trace, (type, data) => written.push([type, data]), { RUN_STATS_FILE: file, MC_CODE_VERSION: "test-line" });
  const stored = readStore(file).records;
  assert.equal(stored.length, 1);
  assert.equal(stored[0].label, "z9a-s2");
  assert.equal(stored[0].version.commit, "test-line");
  assert.equal(written[0][0], "run_stats");
  assert.equal(written[0][1].change, "added");
  // A trace that is not there: said in the trace and on stderr, not thrown.
  const errors: unknown[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => void errors.push(args);
  try {
    await recordRunStats(path.join(dir, "gone.jsonl"), (type, data) => written.push([type, data]), { RUN_STATS_FILE: file });
  } finally {
    console.error = original;
  }
  assert.equal(written[1][0], "run_stats_error");
  assert.equal(errors.length, 1);
  // Off: nothing read, nothing written.
  await recordRunStats(trace, (type, data) => written.push([type, data]), { RUN_STATS_FILE: "off" });
  assert.equal(written.length, 2);
});

test("fw3: a check run is no run of the statistics: --check or a self-test agent, said at run_start, so a trace read later gives no record", async () => {
  assert.equal(checkRun({}, { name: "brain" }), null);
  assert.equal(checkRun({ EVAL_CHECK: "0" }, { name: "brain" }), null);
  assert.equal(checkRun({ EVAL_CHECK: "off" }, { name: "brain" }), null);
  assert.match(checkRun({ EVAL_CHECK: "1" }, { name: "brain" }) ?? "", /--check/);
  assert.match(checkRun({}, { name: "smoke", selfTest: true }) ?? "", /smoke is a self-test/);
  // The collector: the same trace with and without the mark at its start; cut short or ended.
  const c = new RunCollector();
  for (const line of [{ ...START, check: "a check run (--check): not a run of the statistics" }, { t: minute(1), type: "run_end", outcome: "success", seconds: 60 }]) addLine(c, JSON.stringify(line));
  assert.equal(c.finish({ tracePath: "runs/x/run-01.jsonl", bytes: 1, mtimeMs: NOW, version: NO_VERSION, now: NOW }), null);
  const cut = new RunCollector();
  addLine(cut, JSON.stringify({ ...START, check: "the agent idle is a self-test of the harness: not a run of the statistics" }));
  assert.equal(cut.finish({ tracePath: "runs/x/run-01.jsonl", bytes: 1, mtimeMs: NOW, version: NO_VERSION, now: NOW }), null);
  assert.equal(collect([START, { t: minute(1), type: "run_end", outcome: "success", seconds: 60 }]).outcome, "success");
  // A backfill's reading of the file (cli.ts): null, which it counts as skipped.
  const dir = tempDir();
  const trace = path.join(dir, "run-01.jsonl");
  fs.writeFileSync(trace, `${JSON.stringify({ ...START, check: "a check run (--check): not a run of the statistics" })}\n`);
  assert.equal(await extractTraceFile(trace, NO_VERSION, NOW), null);
});

test("trace files found under folders, node_modules skipped", () => {
  const dir = tempDir();
  for (const p of ["runs/a/s/run-01.jsonl", "runs/b/s/run-02.jsonl", "runs/b/s/summary.json", "node_modules/x/run-01.jsonl"]) {
    fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true });
    fs.writeFileSync(path.join(dir, p), "");
  }
  assert.deepEqual(
    findTraceFiles([dir]).map((f) => path.relative(dir, f).replace(/\\/g, "/")),
    ["runs/a/s/run-01.jsonl", "runs/b/s/run-02.jsonl"]
  );
});

/** A stored run for the figures, with only what they read. */
function run(o: Partial<RunRecord> & { id: string }): RunRecord {
  return {
    schema: 1,
    extractor: 1,
    label: o.id,
    scenario: "z1-dragon-from-nothing",
    agent: "brain",
    run: 1,
    perception: "vanilla",
    mode: "vanilla",
    version: { commit: "aaaaaaa", source: "path" },
    server: 1,
    startedAt: "2026-11-23T10:00:00.000Z",
    endedAt: null,
    minutes: 300,
    budgetMinutes: 300,
    outcome: "timeout",
    detail: null,
    deaths: [],
    milestones: {},
    firsts: {},
    most: { blazeRods: 0, pearls: 0, eyes: 0, diamonds: 0, meals: 0 },
    netherEntry: null,
    dimensionMinutes: {},
    usage: null,
    trace: { path: "", bytes: 0, records: 0 },
    extractedAt: "",
    ...o
  };
}

const death = (minute: number, label: string, phase: RunRecord["deaths"][number]["phase"], dimension = "overworld"): RunRecord["deaths"][number] => ({
  minute,
  cause: null,
  killer: null,
  kind: "melee",
  label,
  dimension,
  at: null,
  phase,
  health: null,
  food: null,
  gear: null
});
const entry = (minute: number, meals: number): RunRecord["netherEntry"] => ({ minute, health: 20, food: 20, gear: { armour: [], pieces: 4, shield: true, sword: "iron_sword", meals } });

const RUNS: RunRecord[] = [
  run({ id: "a", startedAt: "2026-11-21T10:00:00.000Z", mode: "open", outcome: "died", minutes: 20, deaths: [death(20, "zombie", "gear")], version: { commit: "1111111", source: "path", committedAt: "2026-11-20T10:00:00Z" } }),
  run({ id: "b", startedAt: "2026-11-22T10:00:00.000Z", outcome: "died", minutes: 140, milestones: { gear: 40, nether: 100 }, netherEntry: entry(100, 20), deaths: [death(140, "lava", "fortress", "the_nether")] }),
  run({ id: "c", startedAt: "2026-11-23T10:00:00.000Z", milestones: { gear: 30, nether: 200, fortress: 220 }, netherEntry: entry(200, 10), deaths: [] }),
  run({ id: "d", startedAt: "2026-11-23T12:00:00.000Z", outcome: "running", minutes: 30, milestones: { gear: 25 } }),
  run({ id: "e", startedAt: "2026-11-23T13:00:00.000Z", scenario: "c2-meals-fresh", outcome: "success", minutes: 10 })
];

test("the tab's filter: mode, scenario (the whole run by default), version, days, finished only", () => {
  const f = defaultFilter(RUNS);
  assert.equal(f.scenario, "z1-dragon-from-nothing");
  assert.deepEqual(filterRuns(RUNS, f).map((r) => r.id), ["a", "b", "c", "d"]);
  assert.deepEqual(filterRuns(RUNS, { ...f, mode: "open" }).map((r) => r.id), ["a"]);
  assert.deepEqual(filterRuns(RUNS, { ...f, version: "1111111" }).map((r) => r.id), ["a"]);
  assert.deepEqual(filterRuns(RUNS, { ...f, finishedOnly: true }).map((r) => r.id), ["a", "b", "c"]);
  assert.deepEqual(filterRuns(RUNS, { ...f, scenario: "all", from: "2026-11-23", to: "2026-11-23" }).map((r) => r.id), ["c", "d", "e"]);
  assert.deepEqual(versionsOf(RUNS).map((v) => [v.commit, v.runs]), [["1111111", 1], ["aaaaaaa", 4]]);
});

test("the figures: the funnel, the summary, deaths by cause and phase against the runs that got there, the trend, per version", () => {
  const runs = filterRuns(RUNS, defaultFilter(RUNS));
  const f = funnel(runs);
  assert.deepEqual(f.map((row) => [row.milestone, row.reached]), [["gear", 3], ["nether", 2], ["fortress", 1], ["rods", 0], ["pearls", 0], ["end", 0], ["dragon", 0]]);
  assert.equal(f[0].share, 0.75);
  assert.equal(f[0].median, 30);
  assert.equal(f[1].median, 150);
  const s = summarize(runs);
  assert.equal(s.runs, 4);
  assert.equal(s.finished, 3);
  assert.equal(s.deaths, 2);
  assert.deepEqual(s.best, { id: "c", label: "c", milestone: "fortress", minute: 220 });
  assert.deepEqual(countBy(deathRows(runs), (d) => d.label), [{ key: "lava", count: 1 }, { key: "zombie", count: 1 }]);
  const risk = phaseRisk(runs);
  assert.deepEqual(risk.slice(0, 3).map((p) => [p.phase, p.entered, p.died]), [["gear", 4, 1], ["nether", 3, 0], ["fortress", 2, 1]]);
  assert.equal(risk[2].rate, 0.5);
  const t = trend(runs, 2);
  assert.deepEqual(t.map((p) => [p.id, p.furthest, p.rolling]), [["a", -1, -1], ["b", 1, 0], ["c", 2, 1.5], ["d", 0, 1]]);
  const v = byVersion(runs);
  assert.deepEqual(v.map((row) => [row.commit, row.runs, row.reached.nether, row.medianNether]), [["1111111", 1, 0, null], ["aaaaaaa", 3, 2 / 3, 150]]);
});

test("the Nether entry against a death there: each run's entry and meals, bucketed by entry time and by meals", () => {
  const n = netherCorrelation(RUNS);
  assert.deepEqual(n.points.map((p) => [p.id, p.entry, p.meals, p.diedInNether, p.minutesToDeath]), [["b", 100, 20, true, 40], ["c", 200, 10, false, null]]);
  assert.deepEqual(n.byEntry.map((b) => [b.label, b.runs, b.diedInNether]), [["under 90 min", 0, 0], ["90 to 150 min", 1, 1], ["150 to 210 min", 1, 0], ["210 min or more", 0, 0]]);
  assert.deepEqual(n.byMeals.map((b) => [b.label, b.runs, b.rate]), [["under 16 meals", 1, 0], ["16 to 24 meals", 1, 1], ["24 meals or more", 0, null]]);
});

// 11u: a whole run resumed (--resume) and a long run's stages (the owner's word, 2026-11-27). The setup that
// leaves the bot as it is (a mock RCON), the memory and tasks put back from z11c-s2's own end (its last
// memory_final and tasks_final, cut out of the real trace with its states' dimensions, its lava lakes and its
// last two compactions: fixtures/z11c-s2-end.jsonl), the summary picked, the option's checks, the stages met
// and not met, the clock of a resumed run, and the statistics' record.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Vec3 } from "vec3";
import type { Bot } from "mineflayer";
import type { WorldState } from "../core/worldState";
import type { RconClient } from "../server/rcon";
import { runStores } from "./agents/brainAgent";
import { pickSummary, readResume, resumeNote, resumeRefusal, seedRunMemory } from "./resume";
import { findScenario } from "./scenarios";
import { prepareBot } from "./setup";
import { stopHits } from "./hits";
import { deadlineOf, dueStages, runHistory, runSecondsOf, stageCutError, stageList, stageName } from "./stages";
import { RunCollector, addLine } from "../stats/record";
import { filterRuns, defaultFilter, freshRuns, summarize } from "../stats/aggregate";
import type { MemoryFinal, TasksFinal } from "./resume";

const FIXTURE = path.join(__dirname, "fixtures", "z11c-s2-end.jsonl");
const tempDir = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "mc-resume-"));
const fixtureRecord = <T>(type: string): T => {
  const line = fs
    .readFileSync(FIXTURE, "utf8")
    .split("\n")
    .filter((l) => l.includes(`"type":"${type}"`))
    .pop();
  assert.ok(line, `the fixture has ${type}`);
  return JSON.parse(line) as T;
};

/** A bot enough for prepareBot: alive, in the overworld, its forced moves sent by the mock RCON. */
function fakeBot(): Bot {
  const bot = new EventEmitter() as unknown as Bot & EventEmitter;
  Object.assign(bot, {
    username: "EvalBot",
    health: 20,
    food: 20,
    isAlive: true,
    entity: { id: 1, position: new Vec3(0.5, 64, 0.5) },
    entities: {},
    players: {},
    game: { dimension: "minecraft:overworld" },
    spawnPoint: new Vec3(0, 64, 0),
    registry: { entitiesByName: {} },
    _client: new EventEmitter(),
    blockAt: () => null,
    waitForChunksToLoad: async () => undefined,
    respawn: () => undefined
  });
  return bot;
}

function mockRcon(bot: Bot): { rcon: RconClient; sent: string[] } {
  const sent: string[] = [];
  const rcon = {
    send: async (command: string): Promise<string> => {
      sent.push(command);
      if (command.includes("spreadplayers")) {
        setImmediate(() => (bot as unknown as EventEmitter).emit("forcedMove"));
        return "Spread 1 player around 0, 0 with an average distance of 0 blocks apart";
      }
      if (/ run tp /.test(command)) {
        setImmediate(() => (bot as unknown as EventEmitter).emit("forcedMove"));
        return "Teleported EvalBot";
      }
      if (command.includes("spawnpoint")) return "Set spawn point to 0, 64, 0 [0.0, 0.0] in minecraft:overworld for EvalBot";
      return "";
    }
  } as unknown as RconClient;
  return { rcon, sent };
}

const FORBIDDEN_ON_RESUME = [/^clear /, /^effect /, /spreadplayers/, / tp /, /spawnpoint/, /^give /, /^time set/, /^weather/, /fill /];

test("11u: the resumed setup sends no clear, effect, teleport, spreadplayers, spawn point, give, time or weather; a normal one still does", async () => {
  const z1 = findScenario("z1-dragon-from-nothing")!;
  const resumedBot = fakeBot();
  const resumed = mockRcon(resumedBot);
  const traced: string[] = [];
  const at = await prepareBot(resumedBot, resumed.rcon, z1.setup, undefined, (type) => traced.push(type), { resume: true });
  stopHits(resumedBot);
  assert.deepEqual(resumed.sent, ["gamemode survival EvalBot"], "only survival, as for every run");
  for (const command of resumed.sent) for (const pattern of FORBIDDEN_ON_RESUME) assert.ok(!pattern.test(command), `${command} is not sent on a resume`);
  assert.deepEqual(at, { x: 0, y: 64, z: 0 }, "the bot's own place");
  assert.ok(traced.includes("setup_resumed"));

  const freshBot = fakeBot();
  const fresh = mockRcon(freshBot);
  await prepareBot(freshBot, fresh.rcon, z1.setup, { x: 0, z: 0 }, () => undefined);
  stopHits(freshBot);
  for (const want of [/^clear EvalBot$/, /^effect clear EvalBot$/, /spreadplayers 0 0 /, /run tp @s/, /run spawnpoint @s/, /^time set day$/]) {
    assert.ok(fresh.sent.some((c) => want.test(c)), `a normal setup sends ${want}`);
  }
});

test("11u: z11c-s2's end read back: its seconds, id, calls, memory, tasks, last summary, the dimensions it was in and its lava lakes", async () => {
  const r = await readResume(FIXTURE);
  assert.equal(r.seconds, 18000.223);
  assert.equal(r.id, "1795724318780-1", "the old run's id in the statistics (its t0 and number)");
  assert.equal(r.scenario, "z1-dragon-from-nothing");
  assert.equal(r.outcome, "timeout");
  assert.equal(r.usage.llmCalls, 587);
  assert.equal(r.memory?.places.length, 29);
  assert.equal(r.memory?.notes.length, 6);
  assert.equal(r.memory?.containers.length, 1);
  assert.equal(r.tasks?.queue.length, 1);
  assert.equal(r.tasks?.queue[0].state, "running");
  assert.equal(r.summary?.compaction, 10, "the last compaction's");
  assert.match(r.summary?.text ?? "", /^Done: Built a protected blaze cage/);
  assert.deepEqual([...r.visited].sort(), ["overworld", "the_nether"]);
  assert.equal(r.traced.lava_lake_seen, 3);
  assert.equal(r.traced.run_start, undefined, "records after run_start only");
});

test("11u: the memory and tasks put back into the run's fresh memory, as the stores read them, the summary on the task that goes on", async () => {
  const r = await readResume(FIXTURE);
  const memoryFinal = fixtureRecord<MemoryFinal & { t: number }>("memory_final");
  const tasksFinal = fixtureRecord<TasksFinal & { t: number }>("tasks_final");
  const root = tempDir();
  const now = new Date("2026-11-27T02:30:00Z");
  const seeded = seedRunMemory(root, "eval", "EvalBot", r, now);
  assert.deepEqual({ places: seeded.places, notes: seeded.notes, containers: seeded.containers, queue: seeded.queue, journal: seeded.journal }, { places: 29, notes: 6, containers: 1, queue: 1, journal: 1 });
  const { memory, tasks, queue } = runStores(root, "EvalBot");
  // The places (portals, the fortress, the cage, beds, the chest), the helpers and the chest's contents as they were.
  assert.deepEqual(memory.places, memoryFinal.places);
  assert.deepEqual(memory.helpers, memoryFinal.helpers);
  assert.deepEqual(memory.containers, memoryFinal.containers);
  assert.ok(memory.places.some((p) => p.kind === "portal"), "a portal among them");
  // The notes into EvalBot's knowledge.md, each with its topic, text and time.
  const pick = (n: { topic: string; text: string; time: string }): string => `${n.topic}|${n.text}|${n.time}`;
  assert.deepEqual(memory.notes.map(pick), memoryFinal.notes.map(pick));
  assert.equal(memory.profile(), memoryFinal.profile);
  // The queue's task as it was (running: it goes on first), its plan open with its steps, the journal.
  assert.deepEqual(queue.list(), tasksFinal.queue);
  assert.equal(queue.next()?.id, "20261126T201846-79b883");
  // The harness adds the scenario's goal as for every run (brainAgent.ts): the same open task, not a second one.
  assert.equal(queue.add({ goal: tasksFinal.queue[0].goal, by: "harness" }).added, false);
  assert.deepEqual(queue.list().map((t) => [t.id, t.state]), [["20261126T201846-79b883", "running"]]);
  assert.deepEqual(tasks.journal, tasksFinal.journal);
  const begun = tasks.beginTask("20261126T201846-79b883", tasksFinal.queue[0].goal);
  assert.equal(begun.resumed, true, "the loop's resumed first message, with the plan and the summary");
  assert.deepEqual(begun.task.steps, tasksFinal.plan!.steps);
  assert.equal(begun.task.steps[0].title, "Collect enough ender pearls for 12 eyes");
  assert.equal(begun.task.criterion, tasksFinal.plan!.criterion);
  assert.deepEqual(begun.task.packsRead, tasksFinal.plan!.packsRead);
  // The summary: the note that this run resumes the old one, then the last compaction's own words.
  const summary = begun.task.summary!;
  assert.equal(summary.compaction, 10);
  assert.ok(summary.text.startsWith(resumeNote(r)), summary.text.slice(0, 200));
  assert.match(summary.text, /resumes an earlier run that the harness ended on its time budget after 5 h 0 min: the same goal, the same world/);
  assert.ok(summary.text.endsWith(r.summary!.text));
  assert.deepEqual(seeded.summary, { task: "20261126T201846-79b883", compaction: 10 });
});

test("11u: the summary picked: the later compaction of the plan's own and the trace's last, the trace's on a tie; the last of a trace's", async () => {
  const traced = { text: "from the trace", compaction: 10, at: "2026-11-27T01:04:44.952Z" };
  assert.equal(pickSummary({ text: "the plan's", at: "x", compaction: 9 }, traced)?.text, "from the trace");
  assert.equal(pickSummary({ text: "the plan's", at: "x", compaction: 10 }, traced)?.text, "from the trace");
  assert.equal(pickSummary({ text: "the plan's", at: "x", compaction: 11 }, traced)?.text, "the plan's");
  assert.equal(pickSummary(undefined, traced)?.text, "from the trace");
  assert.equal(pickSummary({ text: "the plan's", at: "x", compaction: 3 }, null)?.text, "the plan's");
  assert.equal(pickSummary(undefined, null), null);
  // Of the fixture's two compactions (9 and 10) the last.
  const r = await readResume(FIXTURE);
  assert.equal(r.summary?.compaction, 10);
  assert.equal(r.summary?.text, fixtureRecord<{ summary: string }>("brain_compaction").summary);
  // A plan with no summary at all (no compaction in the old run): the note alone.
  const root = tempDir();
  const seeded = seedRunMemory(root, "eval", "EvalBot", { ...r, summary: null, tasks: { ...r.tasks!, plan: { ...r.tasks!.plan!, summary: undefined }, open: [] } });
  assert.deepEqual(seeded.summary, { task: "20261126T201846-79b883", compaction: null });
  const task = runStores(root, "EvalBot").tasks.beginTask("20261126T201846-79b883", "x").task;
  assert.match(task.summary?.text ?? "", /resumes an earlier run.*That run wrote no summary\.$/);
});

test("11u: --resume's checks: one run, no --parallel, no team, the same scenario, time left; a missing file and a trace with no run_start", async () => {
  const base = { runs: 1, parallel: null, team: false, scenario: "z1-dragon-from-nothing", budgetSeconds: 36000 };
  assert.equal(resumeRefusal(base), null);
  assert.match(resumeRefusal({ ...base, runs: 2 }) ?? "", /one run: give -n 1 \(got 2\)/);
  assert.match(resumeRefusal({ ...base, parallel: 2 }) ?? "", /leave out --parallel/);
  assert.match(resumeRefusal({ ...base, team: true }) ?? "", /one agent/);
  const r = await readResume(FIXTURE);
  assert.equal(resumeRefusal({ ...base, resume: r }), null);
  assert.match(resumeRefusal({ ...base, scenario: "z1-first-100", budgetSeconds: 6000, resume: r }) ?? "", /a run of z1-dragon-from-nothing, not of z1-first-100/);
  assert.match(resumeRefusal({ ...base, budgetSeconds: 18000, resume: r }) ?? "", /already reach .* budget of 18000 s/);
  await assert.rejects(readResume(path.join(tempDir(), "gone.jsonl")), /--resume: no trace at/);
  const empty = path.join(tempDir(), "run-01.jsonl");
  fs.writeFileSync(empty, '{"t":1,"type":"rcon","command":"list"}\n');
  await assert.rejects(readResume(empty), /has no run_start/);
});

test("11u: a resume of a resumed run: the clock, the calls, the dimensions and the records of both parts", async () => {
  const dir = tempDir();
  const second = path.join(dir, "run-01.jsonl");
  const lines = [
    { t: 10, type: "run_start", scenario: "z1-dragon-from-nothing", run: 1, clock: { t0EpochMs: 1_795_800_000_000 }, resumedFrom: { trace: FIXTURE, seconds: 18000.223, id: "1795724318780-1", usage: { llmCalls: 587, inputTokens: 1, outputTokens: 1 }, visited: ["overworld", "the_nether"], traced: { lava_lake_seen: 3 } } },
    { t: 5000, type: "state", dimension: "the_end" },
    { t: 6000, type: "lava_lake_seen", at: [0, 0, 0] },
    { t: 3_600_010, type: "run_end", outcome: "died", seconds: 3600, usage: { llmCalls: 100, inputTokens: 2, outputTokens: 2 } }
  ];
  fs.writeFileSync(second, lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
  const r = await readResume(second);
  assert.equal(r.seconds, 21600.223);
  assert.equal(r.usage.llmCalls, 687);
  assert.deepEqual([...r.visited].sort(), ["overworld", "the_end", "the_nether"]);
  assert.equal(r.traced.lava_lake_seen, 4);
  assert.equal(r.id, "1795800000000-1");
});

/** A state for the stages: where the bot is, what it carries, what the run kept. */
const stateOf = (p: { dimension?: string; inventory?: Record<string, number>; visited?: string[]; traced?: Record<string, number> }): WorldState => ({
  position: { x: 0, y: 64, z: 0 },
  dimension: p.dimension ?? "overworld",
  health: 20,
  food: 20,
  inventory: p.inventory ?? {},
  blockAt: () => null,
  game: { run: { visited: p.visited ?? [p.dimension ?? "overworld"], traced: p.traced ?? {} } }
});

test("11u: z1's budget is 8 h with its calls as before, in two stages at 3 h and 6 h", () => {
  const z1 = findScenario("z1-dragon-from-nothing")!;
  assert.equal(z1.budget.maxSeconds, 36000);
  assert.equal(z1.budget.maxLlmCalls, 3000);
  assert.equal(z1.stopOnDeath, true, "a death still ends it, except one the owner allows in the End (19h4)");
  assert.deepEqual(z1.stages?.map((s) => [s.atSeconds, stageName(s.atSeconds)]), [[14400, "4 h"], [28800, "8 h"]]);
  assert.equal(stageName(5400), "90 min");
  assert.equal(stageName(45), "45 s");
});

test("11u: the 3 h stage: met by a Nether visit (now or earlier) or a lava lake seen; else the run is cut with its own error", () => {
  const z1 = findScenario("z1-dragon-from-nothing")!;
  const at3 = (state: WorldState) => dueStages(stageList(z1.stages), 14400, state);
  assert.equal(at3(stateOf({ dimension: "the_nether" }))[0].ok, true, "in the Nether now");
  assert.equal(at3(stateOf({ visited: ["overworld", "the_nether"] }))[0].ok, true, "back from the Nether");
  assert.equal(at3(stateOf({ traced: { lava_lake_seen: 1 } }))[0].ok, true, "a lava lake seen, never in the Nether");
  const cut = at3(stateOf({ traced: { fortress_seen: 2 } }));
  assert.equal(cut.length, 1, "the 6 h stage waits");
  assert.equal(cut[0].ok, false);
  assert.equal(stageCutError(cut[0].stage), "stage 4 h: never in the Nether and no lava lake seen");
  assert.match(cut[0].detail, /never in the_nether .*traced lava_lake_seen 0\/1/);
  // Before its time nothing is due, and a stage is checked once.
  const list = stageList(z1.stages);
  assert.deepEqual(dueStages(list, 10799, stateOf({})), []);
  assert.equal(dueStages(list, 14400, stateOf({ dimension: "the_nether" })).length, 1);
  assert.deepEqual(dueStages(list, 10900, stateOf({})), [], "checked already");
});

test("11u: the 6 h stage: 7 rods and 12 pearls as the statistics count them (powder and eyes back), or the End reached; z11c-s2's 8 rods and 2 pearls are cut", () => {
  const z1 = findScenario("z1-dragon-from-nothing")!;
  const at6 = (state: WorldState) => dueStages(stageList(z1.stages), 28800, { ...state, dimension: state.dimension }).pop()!;
  const nether = { dimension: "the_nether", visited: ["overworld", "the_nether"] };
  assert.equal(at6(stateOf({ ...nether, inventory: { blaze_rod: 7, ender_pearl: 12 } })).ok, true);
  // 1 rod, 4 powder and 10 eyes: 1 + (4 + 10) / 2 = 8 rods; 2 pearls and 10 eyes: 12 pearls.
  assert.equal(at6(stateOf({ ...nether, inventory: { blaze_rod: 1, blaze_powder: 4, ender_eye: 10, ender_pearl: 2 } })).ok, true);
  assert.equal(at6(stateOf({ dimension: "the_end", visited: ["overworld", "the_nether", "the_end"], inventory: {} })).ok, true, "in the End with the eyes used up");
  assert.equal(at6(stateOf({ visited: ["overworld", "the_nether", "the_end"], inventory: {} })).ok, true, "back from the End");
  const z11c = at6(stateOf({ ...nether, inventory: { blaze_rod: 8, ender_pearl: 2 } }));
  assert.equal(z11c.ok, false);
  assert.equal(stageCutError(z11c.stage), "stage 8 h: not 7 blaze rods and 12 ender pearls, and never in the End");
  assert.match(z11c.detail, /blaze rods 8\/7.*ender pearls 2\/12/);
  // Both due at once (a resume past 6 h): the 3 h one passes, the 6 h one cuts.
  const both = dueStages(stageList(z1.stages), 28800, stateOf({ ...nether, inventory: { blaze_rod: 8, ender_pearl: 2 } }));
  assert.deepEqual(both.map((b) => [b.stage.atSeconds, b.ok]), [[14400, true], [28800, false]]);
});

test("11u: a resumed run's clock: the stages and the 8 h count from the old run's start, its Nether visit and lava lakes count", async () => {
  const r = await readResume(FIXTURE);
  const z1 = findScenario("z1-dragon-from-nothing")!;
  // At this run's first second it is already past 3 h: that stage is due at once and met by the old run's Nether visit,
  // with the bot in the overworld now and nothing traced yet in this run.
  const history = runHistory(new Set(["overworld"]), new Map(), r);
  const list = stageList(z1.stages);
  const first = dueStages(list, runSecondsOf(0, r.seconds), { ...stateOf({}), game: { run: history } });
  assert.deepEqual(first.map((s) => [s.stage.atSeconds, s.ok]), [[14400, true]]);
  // The 8 h stage (12q) comes after 10800 s of this run, not 28800.
  assert.deepEqual(dueStages(list, runSecondsOf(10799, r.seconds), stateOf({})), []);
  assert.equal(dueStages(list, runSecondsOf(10800, r.seconds), stateOf({ inventory: { blaze_rod: 8, ender_pearl: 2 } }))[0].ok, false);
  // The budget's end: 10 h (12q) less the old run's 5 h from this run's start.
  assert.equal(deadlineOf(1_000_000, 36000, r.seconds), 1_000_000 + (36000 - 18000.223) * 1000);
  // The run's records merged: the old lava lakes and this run's.
  assert.deepEqual(runHistory(new Set(["the_nether"]), new Map([["lava_lake_seen", 2]]), r).traced.lava_lake_seen, 5);
});

test("11u: the statistics: a stage cut is its own outcome with its error; a resumed run's record says what it resumed and is kept apart", () => {
  const collect = (lines: Array<Record<string, unknown>>) => {
    const c = new RunCollector();
    for (const line of lines) addLine(c, JSON.stringify(line));
    const record = c.finish({ tracePath: "runs/z11d-s2/2026-11-27_03-00-00_z1-dragon-from-nothing_brain/run-01.jsonl", bytes: 1, mtimeMs: 0, version: { commit: null, source: null }, now: 0 });
    assert.ok(record);
    return record;
  };
  const start = { t: 1000, type: "run_start", scenario: "z1-dragon-from-nothing", agent: "brain", run: 1, clock: { t0EpochMs: 1_795_900_000_000 }, budget: { maxSeconds: 36000 }, perception: { profile: "vanilla" } };
  const cut = collect([start, { t: 10_801_000, type: "run_end", outcome: "stage_cut", seconds: 14400, error: "stage 4 h: never in the Nether and no lava lake seen", detail: "advancement minecraft:end/kill_dragon not done" }]);
  assert.equal(cut.outcome, "stage_cut");
  assert.equal(cut.detail, "stage 4 h: never in the Nether and no lava lake seen");
  assert.equal(cut.deaths.length, 0);
  assert.equal(cut.resumedFrom, undefined);
  const timeout = collect([{ ...start, clock: { t0EpochMs: 1_795_000_000_000 } }, { t: 28_801_000, type: "run_end", outcome: "timeout", seconds: 36000 }]);
  const resumed = collect([
    { ...start, clock: { t0EpochMs: 1_795_950_000_000 }, resumedFrom: { trace: "runs/z11c-s2/x/run-01.jsonl", seconds: 18000.223, id: "1795724318780-1", outcome: "timeout" } },
    { t: 5000, type: "state", dimension: "the_nether", inventory: { blaze_rod: 8 } },
    { t: 3_600_000, type: "run_end", outcome: "stage_cut", seconds: 3599, error: "stage 8 h: not 7 blaze rods and 12 ender pearls, and never in the End" }
  ]);
  assert.deepEqual(resumed.resumedFrom, { id: "1795724318780-1", trace: "runs/z11c-s2/x/run-01.jsonl", seconds: 18000.223 });
  const all = [cut, timeout, resumed];
  assert.deepEqual(freshRuns(all).map((r) => r.id), [cut.id, timeout.id], "the resumed record is no run from zero");
  const shown = filterRuns(all, { ...defaultFilter(all), scenario: "all" });
  assert.deepEqual(shown.map((r) => r.outcome).sort(), ["stage_cut", "timeout"]);
  const sum = summarize(shown);
  assert.equal(sum.runs, 2);
  assert.equal(sum.stageCuts, 1, "apart from the timeout");
  assert.equal(sum.deaths, 0, "and from a death");
});

test("11u: the trace counts its records by type (the condition traced)", async () => {
  const { TraceWriter } = await import("./trace");
  const w = new TraceWriter(path.join(tempDir(), "run-01.jsonl"));
  w.write("lava_lake_seen", {});
  w.write("lava_lake_seen", {});
  w.write("state", {});
  assert.equal(w.counts.get("lava_lake_seen"), 2);
  assert.equal(w.counts.get("state"), 1);
});


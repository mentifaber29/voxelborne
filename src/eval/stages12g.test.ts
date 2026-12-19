// 12g, the owner's word (2026-11-27): a stage whose condition held at any time of the run before its check passes.
// z11f-s5r (server 5) had 7 rods and 14 pearls at 3 h 13 min, made 14 eyes, lost 4 in the stronghold search and was cut
// at 6 h over the stronghold with 10 eyes and 2 powder (6 rods, 10 pearls counted back). The marks as the runner takes
// them, the cut that stays, a resume's marks read back (its own stage_met, the earlier parts' through run_start, an old
// trace's states: fixtures/z11f-s5r-stages.jsonl, z11f-s5r's run_start, its stage and run_end records and every state at
// which its rods, pearls or dimension changed, the earlier trace's path made one that is never there), and the
// conditions rods and pearls, which still count what is carried now.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { evaluate, type Condition } from "../core/conditions";
import type { WorldState } from "../core/worldState";
import { readResume } from "./resume";
import { resolveRestart, resolveSuccess, resolveTasks, resolveTimed } from "./scenario";
import { findScenario, SCENARIOS } from "./scenarios";
import { dueStages, markMetStages, mergeMet, runSecondsOf, stageCutError, stageList, stateOfRecord } from "./stages";

const FIXTURE = path.join(__dirname, "fixtures", "z11f-s5r-stages.jsonl");
const z1 = (): NonNullable<ReturnType<typeof findScenario>> => findScenario("z1-dragon-from-nothing")!;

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
const nether = { dimension: "the_nether", visited: ["overworld", "the_nether"] };
/** z11f-s5r at 6 h: 10 eyes and 2 powder, 6 rods and 10 pearls counted back. */
const AT_6H = { blaze_powder: 2, ender_eye: 10, iron_sword: 1 };

test("12g: met at 3 h 13 min, eyes lost by 6 h: the 6 h stage passes, its detail says when and what now", () => {
  const list = stageList(z1().stages);
  // In the Nether at 2 h 7 min with 8 pearls: the 3 h stage met, not the 6 h one.
  assert.deepEqual(markMetStages(list, 7650, stateOf({ ...nether, inventory: { ender_pearl: 8 } })).map((m) => m.atSeconds), [14400]);
  assert.deepEqual(dueStages(list, 14400, stateOf({ ...nether, inventory: { ender_pearl: 14 } })).map((d) => [d.stage.atSeconds, d.ok]), [[14400, true]]);
  // 3 h 13 min: 7 rods and 14 pearls in the inventory.
  const met = markMetStages(list, 11592.674, stateOf({ ...nether, inventory: { blaze_rod: 7, ender_pearl: 14 } }));
  assert.equal(met.length, 1);
  assert.deepEqual({ atSeconds: met[0].atSeconds, runSeconds: met[0].runSeconds }, { atSeconds: 28800, runSeconds: 11592.7 });
  assert.match(met[0].detail, /blaze rods 7\/7 .*ender pearls 14\/12/);
  assert.deepEqual(markMetStages(list, 11613, stateOf({ ...nether, inventory: { blaze_rod: 8, ender_pearl: 14 } })), [], "marked once");
  // Eyes made, 4 lost: at 6 h it holds 6 rods and 10 pearls.
  assert.deepEqual(markMetStages(list, 28800, stateOf({ ...nether, inventory: AT_6H })), []);
  const at6 = dueStages(list, 28800, stateOf({ ...nether, inventory: AT_6H }));
  assert.equal(at6.length, 1);
  assert.equal(at6[0].ok, true);
  assert.equal(at6[0].met?.runSeconds, 11592.7);
  assert.match(at6[0].detail, /^met at 3 h 13 min \(blaze rods 7\/7 .*ender pearls 14\/12 .*\); now blaze rods 6\/7 .*ender pearls 10\/12/);
  // A stage that holds at its check passes as before, without a mark's words.
  const fresh = stageList(z1().stages);
  const plain = dueStages(fresh, 28800, stateOf({ ...nether, inventory: { blaze_rod: 7, ender_pearl: 12 } }));
  assert.deepEqual(plain.map((d) => [d.ok, d.met]), [[true, undefined], [true, undefined]]);
  assert.doesNotMatch(plain[1].detail, /met at/);
});

test("12g: never met: the 6 h stage cuts as before; a stage checked is not marked after", () => {
  const list = stageList(z1().stages);
  const samples: Array<[number, Record<string, number>]> = [
    [7650, { ender_pearl: 8 }],
    [11000, { blaze_rod: 6, ender_pearl: 14 }],
    [15000, { blaze_rod: 8, ender_pearl: 11 }],
    [20000, { blaze_powder: 2, ender_eye: 11 }]
  ];
  for (const [at, inventory] of samples) {
    markMetStages(list, at, stateOf({ ...nether, inventory }));
    dueStages(list, at, stateOf({ ...nether, inventory }));
  }
  assert.equal(list.find((s) => s.atSeconds === 28800)?.met, null, "7 rods and 12 pearls never at once");
  const cut = dueStages(list, 28800, stateOf({ ...nether, inventory: AT_6H }));
  assert.equal(cut.length, 1);
  assert.equal(cut[0].ok, false);
  assert.equal(cut[0].met, undefined);
  assert.equal(stageCutError(cut[0].stage), "stage 8 h: not 7 blaze rods and 12 ender pearls, and never in the End");
  assert.match(cut[0].detail, /^blaze rods 6\/7 .*ender pearls 10\/12/);
  // Checked: a later sample with enough is no mark (the run ends at the cut anyway).
  assert.deepEqual(markMetStages(list, 21700, stateOf({ ...nether, inventory: { blaze_rod: 7, ender_pearl: 12 } })), []);
  // The 3 h stage likewise: never in the Nether and no lava lake by its time, cut; the Nether after it marks nothing.
  const early = stageList(z1().stages);
  assert.deepEqual(markMetStages(early, 9000, stateOf({ traced: { fortress_seen: 1 } })), []);
  assert.equal(dueStages(early, 14400, stateOf({}))[0].ok, false);
  assert.deepEqual(markMetStages(early, 10900, stateOf(nether)), [], "the 3 h stage checked, the 6 h one not met by the Nether alone");
});

test("12g: z11f-s5r's trace read back (no stage_met in it): its states give both marks, and its resume passes both stages", async () => {
  const r = await readResume(FIXTURE);
  assert.equal(r.seconds, 21600.048, "7649.902 s before it, 13950.146 s its own");
  assert.equal(r.outcome, "stage_cut");
  // The 3 h stage at its first state (the Nether of its earlier part), the 6 h one at 7 rods and 14 pearls.
  // 12q: the marks keep the trace's own stage times (its 3 and 6 h) and their stages' words, so the 4 and 8 h stages take them.
  assert.deepEqual(r.stagesMet.map((m) => [m.atSeconds, m.runSeconds]), [[10800, 7650], [21600, 11592.7]]);
  assert.match(r.stagesMet[1].detail, /blaze rods 7\/7 .*ender pearls 14\/12/);
  // The resumed run is past both stages at its first second, with 6 rods and 10 pearls: both pass.
  const list = stageList(z1().stages, r.stagesMet);
  const first = dueStages(list, 28800, stateOf({ ...nether, inventory: AT_6H }));
  assert.deepEqual(first.map((d) => [d.stage.atSeconds, d.ok]), [[14400, true], [28800, true]]);
  assert.match(first[1].detail, /^met at 3 h 13 min/);
  // Without the marks it is the cut the run had.
  const asItWas = dueStages(stageList(z1().stages), 28800, stateOf({ ...nether, inventory: AT_6H }));
  assert.deepEqual(asItWas.map((d) => [d.stage.atSeconds, d.ok]), [[14400, true], [28800, false]]);
  // The trace's own 6 h check said so.
  const stageLine = fs.readFileSync(FIXTURE, "utf8").split("\n").filter((l) => l.includes('"type":"stage"')).pop()!;
  assert.match((JSON.parse(stageLine) as { detail: string }).detail, /blaze rods 6\/7/);
});

test("12g: a resume of a resume: its own stage_met and the earlier parts' (run_start.resumedFrom.stagesMet), each stage's earliest", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-stages-"));
  const trace = path.join(dir, "run-01.jsonl");
  const lines = [
    {
      t: 10,
      type: "run_start",
      scenario: "z1-dragon-from-nothing",
      run: 1,
      stages: z1().stages,
      resumedFrom: {
        trace: path.join(dir, "gone.jsonl"),
        seconds: 20000,
        visited: ["overworld"],
        traced: {},
        stagesMet: [{ atSeconds: 28800, runSeconds: 11592.7, detail: "blaze rods 7/7" }, { atSeconds: 14400, runSeconds: 9000, detail: "has been in the_nether" }, { atSeconds: "x" }]
      }
    },
    { t: 1000, type: "state", dimension: "overworld", inventory: AT_6H },
    { t: 1200, type: "stage_met", atSeconds: 14400, runSeconds: 20001.2, detail: "later than the earlier part's" },
    { t: 1300, type: "stage_met", atSeconds: 99, runSeconds: 20001.3, detail: "a stage the scenario has not" },
    { t: 3_000_000, type: "state", dimension: "the_nether", inventory: AT_6H },
    { t: 3_000_010, type: "run_end", outcome: "timeout", seconds: 3000 }
  ];
  fs.writeFileSync(trace, lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
  const r = await readResume(trace);
  assert.deepEqual(r.stagesMet.map((m) => [m.atSeconds, m.runSeconds]), [[99, 20001.3], [14400, 9000], [28800, 11592.7]]);
  const list = stageList(z1().stages, r.stagesMet);
  assert.deepEqual(list.map((s) => [s.atSeconds, s.met?.runSeconds]), [[14400, 9000], [28800, 11592.7]], "a mark of no stage of the scenario is left out");
  assert.deepEqual(dueStages(list, 28800, stateOf({ inventory: AT_6H })).map((d) => d.ok), [true, true]);
  // A trace with neither marks nor stages in its run_start (before 11u) has none.
  const old = path.join(dir, "old.jsonl");
  const oldLines = [{ t: 1, type: "run_start", scenario: "z1-dragon-from-nothing", run: 1 }, { t: 5, type: "state", dimension: "the_nether", inventory: { blaze_rod: 9, ender_pearl: 16 } }];
  fs.writeFileSync(old, oldLines.map((l) => JSON.stringify(l)).join("\n") + "\n");
  assert.deepEqual((await readResume(old)).stagesMet, []);
});

test("12g: mergeMet keeps each stage's earliest in time order; stateOfRecord reads a trace's state as the conditions do", () => {
  const a = { atSeconds: 28800, runSeconds: 12000, detail: "a" };
  const b = { atSeconds: 28800, runSeconds: 11000, detail: "b" };
  const c = { atSeconds: 14400, runSeconds: 7650, detail: "c" };
  assert.deepEqual(mergeMet([a], null, undefined, [b, c]), [c, b]);
  assert.deepEqual(mergeMet(), []);
  const state = stateOfRecord({ x: 5, y: 40, z: -3, dimension: "the_nether", health: 18, food: 15, inventory: { blaze_powder: 2, ender_eye: 14, junk: "x" } }, { visited: ["overworld", "the_nether"], traced: { lava_lake_seen: 3 } });
  assert.deepEqual({ position: state.position, dimension: state.dimension, inventory: state.inventory }, { position: { x: 5, y: 40, z: -3 }, dimension: "the_nether", inventory: { blaze_powder: 2, ender_eye: 14 } });
  assert.equal(evaluate({ type: "rods", min: 7 }, state).ok, true, "2 powder and 14 eyes: 8 rods");
  assert.equal(evaluate({ type: "traced", record: "lava_lake_seen", min: 1 }, state).ok, true);
  assert.equal(evaluate({ type: "blockNear", block: "end_portal_frame", range: 16 }, state).ok, false, "no blocks in a trace's state");
  assert.equal(stateOfRecord({}, { visited: [], traced: {} }).dimension, "unknown");
});

test("12g: the conditions rods and pearls still count what is carried now; a mark lives only in a run's stage list", () => {
  const now = stateOf({ ...nether, inventory: AT_6H });
  assert.deepEqual(evaluate({ type: "rods", min: 7 }, now), { ok: false, detail: "blaze rods 6/7 (powder and eyes counted back)" });
  assert.deepEqual(evaluate({ type: "pearls", min: 12 }, now), { ok: false, detail: "ender pearls 10/12 (eyes counted back)" });
  // A stage met before: its list passes it, its condition on the same state still does not hold.
  const list = stageList(z1().stages, [{ atSeconds: 28800, runSeconds: 11592.7, detail: "then" }]);
  assert.equal(evaluate(list[1].require, now).ok, false);
  assert.equal(dueStages(list, 28800, now)[1].ok, true);
  // Every use of rods and pearls in the scenarios is a stage's: no success, restart, timed command or task reads them
  // (each resolved for a run, those given as a function of it too).
  const uses = (c: unknown): boolean => {
    if (!c || typeof c !== "object") return false;
    const o = c as Condition & { of?: unknown };
    if (o.type === "rods" || o.type === "pearls") return true;
    return Array.isArray(o.of) ? o.of.some(uses) : uses(o.of);
  };
  const ctx = { botUsername: "EvalBot", origin: { x: 0, y: 70, z: 0 }, mates: ["Mate1", "Mate2"], marks: {} };
  for (const s of SCENARIOS) {
    assert.equal(uses(resolveSuccess(s, ctx)), false, `${s.id}'s success`);
    assert.equal(uses(resolveRestart(s, ctx)), false, `${s.id}'s restart`);
    for (const t of resolveTimed(s, ctx)) assert.equal(uses(t.when), false, `${s.id}'s timed`);
    for (const t of resolveTasks(s, ctx)) assert.equal(uses(t.when), false, `${s.id}'s task`);
  }
  assert.deepEqual(SCENARIOS.filter((s) => (s.stages ?? []).some((st) => uses(st.require))).map((s) => s.id), ["z1-dragon-from-nothing", "z1-complete-minecraft"], "cm1: z1 in a player's words has z1's stages");
});

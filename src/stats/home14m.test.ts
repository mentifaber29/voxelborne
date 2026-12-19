// Round 14m (docs/phases/14m.md): the run statistics with the dragon scenarios' new success (the kill and the way home
// through the exit portal, scenarios/index.ts DRAGON_KILLED_AND_HOME): the dragon stays its own milestone, the way home
// is the record's `home` minute (not a milestone: the dashboard's figures stay as they are).
import assert from "node:assert/strict";
import { test } from "node:test";
import { DRAGON_KILLED_AND_HOME } from "../eval/scenarios/index";
import { RunCollector, addLine, asksForTheDragon } from "./record";
import { MILESTONES, type RunRecord } from "./types";

const NOW = Date.parse("2026-11-29T20:00:00Z");
const minute = (m: number): number => 1000 + m * 60_000;

function collect(lines: Array<Record<string, unknown>>): RunRecord {
  const c = new RunCollector();
  for (const line of lines) addLine(c, JSON.stringify(line));
  const record = c.finish({ tracePath: "runs/z14m-s1/2026-11-29_10-00-00_z1-dragon-from-nothing_brain/run-01.jsonl", bytes: 1, mtimeMs: NOW - 3_600_000, version: { commit: null, source: null }, now: NOW });
  assert.ok(record);
  return record;
}

const start = (success: unknown): Record<string, unknown> => ({ t: 1000, type: "run_start", scenario: "z1-dragon-from-nothing", agent: "brain", run: 1, clock: { t0EpochMs: 1_795_400_000_000 }, budget: { maxSeconds: 36000 }, perception: { profile: "vanilla" }, success });

test("14m the success asks for the dragon alone (before 14m) or in an all with the way home", () => {
  assert.equal(asksForTheDragon({ type: "advancement", id: "minecraft:end/kill_dragon" }), true);
  assert.equal(asksForTheDragon(JSON.parse(JSON.stringify(DRAGON_KILLED_AND_HOME))), true);
  assert.equal(asksForTheDragon({ type: "dimension", name: "the_end" }), false);
  assert.equal(asksForTheDragon({ type: "endCrystals", max: 0 }), false);
  assert.equal(asksForTheDragon(null), false);
});

test("14m a whole run's success with the way home: the dragon at its advancement's line, home at the end_exit, no new milestone", () => {
  const r = collect([
    start(DRAGON_KILLED_AND_HOME),
    { t: minute(250), type: "state", x: 0, y: 64, z: 0, dimension: "the_end", health: 20, food: 20, inventory: {} },
    { t: minute(290), type: "chat", position: "system", message: "Bot14m has made the advancement [Free the End]" },
    { t: minute(291.5), type: "end_exit", from: "the_end", to: "overworld", x: 3, y: 70, z: -5 },
    { t: minute(291.6), type: "run_end", outcome: "success", seconds: 291.6 * 60 }
  ]);
  assert.equal(r.milestones.dragon, 290, "the kill, from the chat's advancement line");
  assert.equal(r.milestones.end, 250);
  assert.equal(r.home, 291.5);
  assert.deepEqual(Object.keys(r.milestones).filter((m) => !(MILESTONES as readonly string[]).includes(m)), []);
});

test("14m the dragon by the run's success alone when no advancement line came; no home without the dragon", () => {
  const byEnd = collect([start(DRAGON_KILLED_AND_HOME), { t: minute(100), type: "end_exit", from: "the_end", to: "overworld", x: 0, y: 70, z: 0 }, { t: minute(100.1), type: "run_end", outcome: "success", seconds: 100.1 * 60 }]);
  assert.equal(byEnd.milestones.dragon, 100.1);
  assert.equal(byEnd.home, 100);
  // A trace with an end_exit and no kill (a scenario that is not the dragon's): no home minute.
  const none = collect([start({ type: "dimension", name: "the_end" }), { t: minute(5), type: "end_exit", from: "the_end", to: "overworld", x: 0, y: 70, z: 0 }, { t: minute(6), type: "run_end", outcome: "timeout", seconds: 360 }]);
  assert.equal(none.milestones.dragon, undefined);
  assert.equal(none.home, undefined);
});

// Round 19h4 (docs/phases/19h4.md), the owner's word of 2026-12-05: a death the owner allows (in the End with
// none of the means against the crystals; the trace's death record says allowed and why) does not end a z1 run, and the
// statistics do not count it as a death: the run's record keeps it apart (allowedDeaths), every figure of the Runs tab
// counts the other deaths as before.
import assert from "node:assert/strict";
import { test } from "node:test";
import { deathRows, phaseRisk, summarize, trend } from "./aggregate";
import { RunCollector, addLine } from "./record";
import type { RunRecord } from "./types";

const NOW = Date.parse("2026-12-05T12:00:00Z");
const START = { t: 1000, type: "run_start", scenario: "z1-dragon-from-nothing", agent: "brain", run: 1, clock: { t0EpochMs: 1_796_000_000_000 }, budget: { maxSeconds: 36000 }, perception: { profile: "vanilla" }, success: { type: "advancement", id: "minecraft:end/kill_dragon" } };
const minute = (m: number): number => 1000 + m * 60_000;
const WHY = "in the End with 6 of 10 pillars open and none of the means against the crystals (no pickaxe and none to be made, 0 of the 16 blocks a tower takes, 18 arrows and no bow)";

function collect(lines: Array<Record<string, unknown>>): RunRecord {
  const c = new RunCollector();
  for (const line of lines) addLine(c, JSON.stringify(line));
  const record = c.finish({ tracePath: "runs/z21a-s5/2026-12-05_10-00-00_z1-dragon-from-nothing_brain/run-01.jsonl", bytes: 1, mtimeMs: NOW - 3_600_000, version: { commit: null, source: null }, now: NOW });
  assert.ok(record);
  return record;
}

/** In the End from minute 300, the allowed death in the void at 352, the respawn in the overworld. */
const IN_THE_END = [
  START,
  { t: minute(300), type: "state", dimension: "the_end", health: 20, food: 18, inventory: { arrow: 18, string: 6, stick: 34 } },
  { t: minute(351.9), type: "state", dimension: "the_end", health: 20, food: 18, inventory: { arrow: 18, string: 6, stick: 34 } },
  { t: minute(352) - 200, type: "chat", position: "system", message: "EvalBot fell out of the world" },
  { t: minute(352), type: "death", x: 9, y: -64, z: 0, allowed: true, why: WHY },
  { t: minute(353), type: "state", dimension: "overworld", health: 20, food: 20, inventory: {} }
];

test("19h4: a run that went on from an allowed death: the death kept apart with its why, no figure counts it", () => {
  const r = collect([...IN_THE_END, { t: minute(420), type: "run_end", outcome: "timeout", seconds: 420 * 60, usage: { llmCalls: 600, inputTokens: 1, outputTokens: 1 } }]);
  assert.equal(r.outcome, "timeout");
  assert.deepEqual(r.deaths, [], "no death of the run");
  assert.equal(r.allowedDeaths?.length, 1);
  const d = r.allowedDeaths![0];
  assert.deepEqual(d.allowed, { why: WHY });
  assert.equal(d.minute, 352);
  assert.equal(d.cause, "fell out of the world");
  assert.equal(d.dimension, "the_end");
  assert.equal(d.phase, "dragon");
  const s = summarize([r]);
  assert.equal(s.deaths, 0);
  assert.equal(s.runsWithDeath, 0);
  assert.deepEqual(deathRows([r]), []);
  assert.ok(phaseRisk([r]).every((p) => p.died === 0));
  assert.equal(trend([r])[0].died, false);
});

test("19h4: an allowed death and then one that ends the run: the second counts, with its own message", () => {
  const r = collect([
    ...IN_THE_END,
    { t: minute(400) - 300, type: "chat", position: "system", message: "EvalBot was slain by Zombie" },
    { t: minute(400), type: "death", x: 100, y: 64, z: 100 },
    { t: minute(400) + 50, type: "run_end", outcome: "died", seconds: 400 * 60, error: "died at (100, 64, 100) after 24000 s" }
  ]);
  assert.equal(r.outcome, "died");
  assert.equal(r.deaths.length, 1);
  assert.equal(r.deaths[0].cause, "was slain by Zombie");
  assert.equal(r.deaths[0].allowed, undefined);
  assert.equal(r.deaths[0].dimension, "overworld");
  assert.equal(r.allowedDeaths?.length, 1);
  assert.equal(r.allowedDeaths![0].cause, "fell out of the world", "each death its own message");
  assert.equal(summarize([r]).deaths, 1);
});

test("19h4: a run with no allowed death has no allowedDeaths (the record as before)", () => {
  const r = collect([START, { t: minute(10), type: "death", x: 1, y: 2, z: 3 }, { t: minute(10) + 50, type: "run_end", outcome: "died", seconds: 600 }]);
  assert.equal(r.deaths.length, 1);
  assert.equal("allowedDeaths" in r, false);
  assert.equal("allowed" in r.deaths[0], false);
});

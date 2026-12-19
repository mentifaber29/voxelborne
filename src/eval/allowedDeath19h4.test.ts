// Round 19h4 (docs/phases/19h4.md), the owner's word of 2026-12-05 (on 19h3's question 2: "Should z1 keep
// running after an allowed death in the End?" yes): the runner's decision. A death the owner allows (the body's read at the
// death, voidDeath.ts watchAllowedDeath) is written into the trace's death record with allowed and why, and does not end a
// stopOnDeath run; every other death ends it as before. The knob off is the line.
import assert from "node:assert/strict";
import { test } from "node:test";
import { endMeansOf } from "../body/crystalBook";
import type { AllowedDeath } from "../body/voidDeath";
import { NO_USAGE } from "./agents/agent";
import { allowedAtDeath, allowedDeathKnobs, deathRecordOf, diedOut, endingDeaths } from "./allowedDeath";
import { findScenario } from "./scenarios";
import { formatSummary, summarize, type RunResult } from "./summary";

const ALLOWED: AllowedDeath = {
  why: "in the End with 6 of 10 pillars open and none of the means against the crystals (no pickaxe and none to be made, 0 of the 16 blocks a tower takes, 18 arrows and no bow)",
  open: 6,
  means: endMeansOf({ arrow: 18, string: 6, stick: 34 })
};

test("19h4: the knob is on (the owner's word) and z1 still ends at a death (stopOnDeath)", () => {
  assert.equal(allowedDeathKnobs.on, true);
  assert.equal(findScenario("z1-dragon-from-nothing")?.stopOnDeath, true);
});

test("19h4 allowedAtDeath: the body's read with the knob on; none, and the body not asked, with it off (the line)", () => {
  let asked = 0;
  const read = (): AllowedDeath | null => {
    asked += 1;
    return ALLOWED;
  };
  assert.equal(allowedAtDeath(read), ALLOWED);
  assert.equal(asked, 1);
  allowedDeathKnobs.on = false;
  try {
    assert.equal(allowedAtDeath(read), null);
    assert.equal(asked, 1, "not asked");
  } finally {
    allowedDeathKnobs.on = true;
  }
  assert.equal(allowedAtDeath(() => null), null, "a death that is not allowed");
});

test("19h4 deathRecordOf: the trace's death record as before, and allowed with why for an allowed death", () => {
  assert.deepEqual(deathRecordOf({ x: 509.6, y: -64.2, z: 470.5 }, null), { x: 510, y: -64, z: 471 });
  assert.deepEqual(deathRecordOf({ x: 509.6, y: -64.2, z: 470.5 }, ALLOWED), { x: 510, y: -64, z: 471, allowed: true, why: ALLOWED.why });
});

test("19h4 diedOut: an allowed death in a stopOnDeath run goes on; any other death ends it; other scenarios never end at a death", () => {
  assert.equal(diedOut(true, { deaths: 0 }), false, "no death");
  assert.equal(diedOut(true, { deaths: 1, allowedDeaths: 1 }), false, "the allowed death in the End: the run goes on");
  assert.equal(diedOut(true, { deaths: 2, allowedDeaths: 2 }), false, "two allowed deaths");
  assert.equal(diedOut(true, { deaths: 2, allowedDeaths: 1 }), true, "an allowed one, then another: ends");
  assert.equal(diedOut(true, { deaths: 1 }), true, "a death in the overworld, or in the End with a means: ends");
  assert.equal(diedOut(undefined, { deaths: 3 }), false, "no stopOnDeath");
  assert.equal(diedOut(false, { deaths: 1 }), false);
  assert.equal(endingDeaths({ deaths: 3, allowedDeaths: 1 }), 2);
});

test("19h4 the eval's summary line says the allowed deaths", () => {
  const run = (allowedDeaths?: number): RunResult => ({ scenario: "z1-dragon-from-nothing", agent: "brain", run: 1, outcome: "timeout", seconds: 600, deaths: 1, ...(allowedDeaths ? { allowedDeaths } : {}), usage: NO_USAGE, detail: "", origin: null, tracePath: "x" });
  const one = run(1);
  assert.match(formatSummary(summarize([one]), [one]), /deaths 1 \(1 allowed\)  llm/);
  const plain = run();
  assert.match(formatSummary(summarize([plain]), [plain]), /deaths 1  llm/);
});

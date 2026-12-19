// Round 8v3 (docs/phases/8v3.md), the owner's word (2026-12-05, on 19e3's question 5): 8v's cycle was started by the
// tick with a blaze hovering in sight out of the sword's reach not among the others (reflexes.ts `hittable`) and ended by its own
// stop at its first look, which counts every hostile within OTHERS_NEAR in reach or in sight ("the other rules now"; 19e3's
// p1c-1: 42 starts, 33 cuts of the walk). The start now reads the others as the stop does (reflexes.ts othersNear on the stop's
// list), and holds the cycle back while one is counted (cycleHeld, pure; cycleStartKnobs.agree). No server.
import assert from "node:assert/strict";
import { test } from "node:test";
import { OTHERS_NEAR, cycleHeld, cycleStartKnobs, shooterAnswer } from "./shooterFight";

const on = { agree: true };
const off = { agree: false };

test("8v3: the knob is on by default (CYCLESTART8V3=off gives the line)", () => {
  assert.equal(cycleStartKnobs.agree, (process.env.CYCLESTART8V3 ?? "on").trim().toLowerCase() !== "off");
});

test("8v3: a blaze the stop counts (5 off, in sight, out of reach) holds the cycle back; the words name it", () => {
  const words = cycleHeld([{ name: "blaze", distance: 5.04 }], "skeleton", on);
  assert.ok(words, "held");
  assert.match(words ?? "", /^8v's cycle not started at the skeleton: blaze 5 off, within 10 in reach or in sight, would end it at once/);
});

test("8v3: none counted by the stop: the cycle starts as before; the knob off: as before whatever the stop counts", () => {
  assert.equal(cycleHeld([], "skeleton", on), null);
  assert.equal(cycleHeld([{ name: "blaze", distance: 5 }], "skeleton", off), null);
});

test("8v3: several counted: the nearest named and the rest counted", () => {
  const words = cycleHeld([{ name: "magma_cube", distance: 8.6 }, { name: "blaze", distance: 4.2 }, { name: "zombified_piglin", distance: 9.9 }], "stray", on) ?? "";
  assert.match(words, /at the stray: blaze 4\.2 off \(and 2 more\)/);
});

test("8v3: the agreement does not change the answer itself: with the stop's others the answer is the line's rules, with none the cycle", () => {
  // The stop ends the cycle on shooterAnswer's null for others > 0 ("the other rules now"); the start now holds it on the same count.
  const base = { shooters: 1, health: 20, armour: "full" as const, armed: true, shield: true, walls: false, engaged: true };
  assert.equal(shooterAnswer({ ...base, others: 1 }), null, "the stop's reading with the blaze: the line's rules");
  assert.equal(shooterAnswer({ ...base, others: 0 })?.answer, "fight", "the tick's reading without it: the cycle (the line started it)");
  assert.equal(OTHERS_NEAR, 10, "the stop's reach for the others, unchanged");
});

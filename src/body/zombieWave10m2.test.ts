// Round 10m2 (docs/phases/10m2.md), the owner's word on bows1's question 4 (2026-12-05: a round of its own for 10m's wave
// flight) and his standing rule (feedback-flee-first: running through the mobs is a way out). Here the retreat's pick in a
// wave's flight (reflexes.ts wayBack with `passable`, zombieWave.ts passedInWave) on the server test's scene at the wave's
// read (zombieWave10m.itest.ts "wave", the line's rep 4 on server 11: the bot 6 blocks into the open cave after the defend's
// chase, zombie A at hand in the cave, B come out where the cave meets the stair's pit, by the trail's way back).
import assert from "node:assert/strict";
import { test } from "node:test";
import { wayBack } from "./reflexes";
import { RETREAT_GAIN, WAVE_KINDS, WAVE_RETREAT_GAIN, passedInWave, retreatGain, waveFlightKnobs } from "./zombieWave";

/** The trail's last 14 points at the read (the line's rep 4: down the second stair, the spot in the cave, the defend's chase). */
const trail = [
  { x: -562.5, y: 25.5, z: -12803.3 },
  { x: -562.5, y: 24, z: -12802.3 },
  { x: -562.5, y: 23.5, z: -12801.3 },
  { x: -562.5, y: 21.3, z: -12801.7 },
  { x: -562.5, y: 20.9, z: -12802.7 },
  { x: -562.5, y: 19.5, z: -12803.7 },
  { x: -562.5, y: 16, z: -12806.6 },
  { x: -563.7, y: 15.5, z: -12806.4 },
  { x: -563.6, y: 15, z: -12805.5 },
  { x: -563.8, y: 15, z: -12804 },
  { x: -564.7, y: 14.5, z: -12803.4 },
  { x: -565.2, y: 14, z: -12801.7 },
  { x: -565.4, y: 13.2, z: -12801 },
  { x: -566.2, y: 12, z: -12800.6 }
];
const here = { x: -566.2, y: 12, z: -12800.6 };
/** A at hand in the cave (2.3 off), B come out by the pit (5.8 off), the run's skeleton in the cave's south part. */
const A = { name: "zombie", position: { x: -567.6, y: 12, z: -12798.8 } };
const B = { name: "zombie", position: { x: -565.8, y: 15, z: -12805.5 } };
const SKELETON = { name: "skeleton", position: { x: -558.5, y: 8, z: -12822.5 } };
const RETREAT_ACROSS = 22;
const RETREAT_LEG = 10;

test("10m2: the knob on unless WAVE10M2_THROUGH=off (the line), the wave's kinds passed with it on, nothing else", () => {
  assert.equal(waveFlightKnobs.through, process.env.WAVE10M2_THROUGH !== "off");
  for (const kind of WAVE_KINDS) assert.equal(passedInWave(kind, true), true, kind);
  for (const kind of ["skeleton", "spider", "creeper", "wither_skeleton", "drowned", "piglin"]) assert.equal(passedInWave(kind, true), false, kind);
  assert.equal(passedInWave(undefined, true), false);
  assert.equal(passedInWave("zombie", false), false, "the knob off: the line's stop short");
});

test("10m2: the wave's read in the cave: the line's retreat finds no point (B by the way back), the fix's a point up the second stair", () => {
  const line = wayBack(trail, here, [A, B, SKELETON], RETREAT_ACROSS, RETREAT_LEG);
  const now = Math.min(...[A, B, SKELETON].map((e) => Math.hypot(e.position.x - here.x, e.position.y - here.y, e.position.z - here.z)));
  assert.ok(!line || line.d < now + 3, `the line: no point that gains (${JSON.stringify(line)})`);
  const fix = wayBack(trail, here, [A, B, SKELETON], RETREAT_ACROSS, RETREAT_LEG, (e) => passedInWave(e.name, true));
  assert.ok(fix, "a point");
  assert.ok(fix.p.y >= 19.5, `up the second stair (${JSON.stringify(fix.p)})`);
  assert.ok(fix.d >= now + 3, "farther from them all by the retreat's margin");
});

test("10m2: a skeleton on the way back still stops the wave's retreat short (only the wave's own kinds are run past)", () => {
  const onTheWay = { name: "skeleton", position: { x: -563.6, y: 15, z: -12805.5 } };
  const fix = wayBack(trail, here, [A, onTheWay], RETREAT_ACROSS, RETREAT_LEG, (e) => passedInWave(e.name, true));
  assert.ok(!fix || fix.i > 8, `no point beyond the skeleton (${JSON.stringify(fix)})`);
});

test("10m2: the retreat's margin: the line's 3 everywhere, WAVE_RETREAT_GAIN in a wave's flight with the knob on", () => {
  assert.equal(RETREAT_GAIN, 3);
  assert.equal(WAVE_RETREAT_GAIN, 1);
  assert.equal(retreatGain(false, true), RETREAT_GAIN, "no wave: the line's");
  assert.equal(retreatGain(true, false), RETREAT_GAIN, "the knob off: the line's");
  assert.equal(retreatGain(true, true), WAVE_RETREAT_GAIN);
});

test("10m2: the wave read with A 4.7 off down in the cave and B 5.7 off in the pit (the fix's first probe, rep 1): the stair's point a leg by the wave's margin, none by the line's", () => {
  // The probe's scene at 3.6 s: the bot in the cave at (-566.6, 12, -12800.6), A 4.7 off down in the cave, B 5.7 off in the pit.
  const at = { x: -566.6, y: 12, z: -12800.6 };
  const a = { name: "zombie", position: { x: -569.5, y: 9, z: -12798.5 } };
  const b = { name: "zombie", position: { x: -564.5, y: 15, z: -12805 } };
  const way = [...trail.slice(0, -1), at];
  const now = Math.min(...[a, b].map((e) => Math.hypot(e.position.x - at.x, e.position.y - at.y, e.position.z - at.z)));
  const best = wayBack(way, at, [a, b], RETREAT_ACROSS, RETREAT_LEG, (e) => passedInWave(e.name, true));
  assert.ok(best && best.p.y >= 19.5, `a point up the second stair (${JSON.stringify(best)})`);
  assert.ok(best.d >= now + retreatGain(true, true), "a leg in the wave's flight");
  assert.ok(best.d < now + retreatGain(false, true), "no leg by the line's margin: its leg back off");
});

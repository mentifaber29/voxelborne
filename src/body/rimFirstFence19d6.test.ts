// Round 19d6 (docs/phases/19d6.md): where no stand off the rim is within reach and the hoglins coming were seen 7.3 or more off,
// off_the_rim's fence before their first blow (rimFence.ts rimNoStandKnobs.before, firstFenceSeen, firstBlowWindow; rimCharge.ts
// offTheRim). Offline: the gate, the clicks' deadline, the window read from the bot, and z11a's corner (the fixture 11p-z11a-rim)
// with the drill's far hoglins: no stand within 3, the corner cell's fence of 2.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { pushClearStandRead, rimStepFast } from "./fightEdge";
import { rimChargeOf } from "./rimCharge";
import { FENCE_CLICK_MS, FIRST_FENCE_FROM, FIRST_STRIKE_FROM, HOGLIN_CLOSE_SPEED, SHIELD_RAISE_MS, fenceFrom, firstBlowWindow, firstBlowWindowNow, firstFenceSeen, otherHoglinsOff, rimNoStandKnobs } from "./rimFence";
import { readSite, siteLookup } from "./testing/siteFixture";

type Cell = { name: string; boundingBox: string };
const Z11A = siteLookup(readSite("11p-z11a-rim")) as unknown as (p: Vec3) => Cell | null;

test("19d6 the knob: the fence before the first blow on (the owner's word), 19d4's and 19d5's on beside it", () => {
  assert.equal(rimNoStandKnobs.before, true);
  assert.equal(rimNoStandKnobs.fence, true);
  assert.equal(rimNoStandKnobs.keep, true);
});

test("19d6 firstFenceSeen: the coming one seen 7.3 or more off and every other hoglin about too; nearer, or not read, 19d4's fence after the first blow", () => {
  assert.equal(FIRST_FENCE_FROM, 7.3);
  assert.equal(firstFenceSeen(7.3, []), true);
  assert.equal(firstFenceSeen(7.9, [9.5]), true, "a second further off");
  assert.equal(firstFenceSeen(7.2, []), false, "seen within 7.3: no time for the clicks before its blow");
  assert.equal(firstFenceSeen(4.9, []), false, "the drills' corner (4.2 to 5.2): 11p's word, the shield toward it first");
  assert.equal(firstFenceSeen(7.8, [5.5]), false, "another hoglin about nearer");
  assert.equal(firstFenceSeen(undefined, []), false, "a charge with no distance read (a drill's own call)");
});

test("19d6 firstBlowWindow: the nearest one's first blow from FIRST_STRIKE_FROM at HOGLIN_CLOSE_SPEED, the shield up SHIELD_RAISE_MS before it; a click only while it ends by then; one struck shuts it", () => {
  const now = 100_000;
  const at73 = firstBlowWindow([7.3], false, now);
  assert.equal(at73.toBlow, ((7.3 - FIRST_STRIKE_FROM) / HOGLIN_CLOSE_SPEED) * 1000);
  assert.equal(at73.toBlow, 1200, "19d4's reckoning: 4.8 at 4 a second");
  assert.equal(at73.raiseBy, now + 1200 - SHIELD_RAISE_MS);
  assert.equal(at73.open, true);
  // Seen at 7.3: a step into the cell of 0.25 s and two clicks end as the shield must be up (the owner's 7.3); seen at 7.0 the
  // second click is cut, the rest after the first blow (19d4's).
  assert.ok(250 + 2 * FENCE_CLICK_MS <= at73.raiseBy - now, "from 7.3 the step and two clicks fit");
  const at70 = firstBlowWindow([7.0], false, now);
  assert.ok(250 + 2 * FENCE_CLICK_MS > at70.raiseBy - now, "from 7.0 the second click does not");
  const two = firstBlowWindow([9.6, 7.5], false, now);
  assert.equal(two.toBlow, ((7.5 - FIRST_STRIKE_FROM) / HOGLIN_CLOSE_SPEED) * 1000, "by the nearer one");
  // The last click that fits: the hoglin 4.9 off (0.6 s to its blow, the shield up 0.35 s from now).
  const edge = firstBlowWindow([FIRST_STRIKE_FROM + (HOGLIN_CLOSE_SPEED * (FENCE_CLICK_MS + SHIELD_RAISE_MS)) / 1000], false, now);
  assert.equal(edge.open, true);
  assert.equal(firstBlowWindow([FIRST_STRIKE_FROM + (HOGLIN_CLOSE_SPEED * (FENCE_CLICK_MS + SHIELD_RAISE_MS)) / 1000 - 0.01], false, now).open, false);
  assert.equal(firstBlowWindow([3.0], false, now).open, false, "at hand: its blow any moment");
  assert.equal(firstBlowWindow([8], true, now).open, false, "one of them struck: the first blow came, the rest after it");
  assert.equal(firstBlowWindow([], false, now).open, true, "none about: nothing to wait for");
});

test("19d6 firstBlowWindowNow and otherHoglinsOff: the hoglins within 10 and the coming ones, alive; a swing since the fence began shuts it", () => {
  const entity = { id: 1, position: new Vec3(0, 64, 0), onGround: true };
  const bot = Object.assign(new EventEmitter(), { entity, entities: {} as Record<number, unknown> }) as unknown as Bot;
  const near = { id: 7, name: "hoglin", position: new Vec3(7.6, 64, 0) };
  const far = { id: 8, name: "hoglin", position: new Vec3(0, 64, 11) };
  const zombie = { id: 9, name: "zombie", position: new Vec3(0, 64, -6) };
  Object.assign(bot.entities, { 1: entity, 7: near, 8: far, 9: zombie });
  const since = Date.now();
  const w = firstBlowWindowNow(bot, [7], since);
  assert.equal(w.open, true);
  assert.ok(Math.abs(w.toBlow - ((7.6 - FIRST_STRIKE_FROM) / HOGLIN_CLOSE_SPEED) * 1000) < 1, "the hoglin at 7.6; the one 11 off and the zombie not read");
  assert.ok(Math.abs(firstBlowWindowNow(bot, [7, 9], since).toBlow - ((6 - FIRST_STRIKE_FROM) / HOGLIN_CLOSE_SPEED) * 1000) < 1, "a coming one of another kind is read");
  near.position = new Vec3(4.0, 64, 0);
  assert.equal(firstBlowWindowNow(bot, [7], since).open, false, "come to 4: its blow before a click and the raise");
  near.position = new Vec3(7.6, 64, 0);
  (bot as unknown as EventEmitter).emit("entitySwingArm", near);
  assert.equal(firstBlowWindowNow(bot, [7], since).open, false, "it swung since the fence began");
  assert.deepEqual(otherHoglinsOff(bot, [7]), [], "the one 11 off is beyond WINDOW_LOOK, the zombie no hoglin");
  far.position = new Vec3(0, 64, 6.5);
  assert.deepEqual(otherHoglinsOff(bot, [7]), [6.5]);
  assert.equal(firstFenceSeen(7.6, otherHoglinsOff(bot, [7])), false, "a second hoglin about at 6.5");
});

test("19d6 rimChargeOf: the charge carries the distance the reflex saw the nearest at", () => {
  const corner = { x: 2069.1, y: 97, z: 93.05 };
  const c = rimChargeOf(Z11A, corner, [{ id: 3, name: "hoglin", position: { x: 2074.9, y: 98, z: 97.7 }, distance: 7.5 }], 20);
  assert.ok(c);
  assert.equal(c.distance, 7.5);
  assert.equal(firstFenceSeen(c.distance, []), true);
});

test("19d6 z11a's corner (rimFence11p far, farpair): from the far hoglins' places on their way in, no stand within 3 clear of the push, the corner cell's fence of 2, its step at the full pace", () => {
  const corner = { x: 2069.1, y: 97, z: 93.05 };
  const se = { x: 2075.5, y: 98, z: 98.5 };
  const s = { x: 2073.5, y: 98, z: 101.5 };
  const toward = (m: { x: number; y: number; z: number }, d: number): { x: number; y: number; z: number; name: string; width: number } => {
    const dx = corner.x - m.x;
    const dz = corner.z - m.z;
    const len = Math.hypot(dx, dz);
    return { x: m.x + (dx / len) * d, y: m.y, z: m.z + (dz / len) * d, name: "hoglin", width: 1.4 };
  };
  for (const go of [0, 0.5, 1, 1.5, 2]) {
    const a = toward(se, go);
    const b = toward(s, go);
    const d = Math.hypot(a.x - corner.x, a.y - corner.y, a.z - corner.z);
    assert.equal(pushClearStandRead(Z11A, corner, [a], 20, 3, true), null, `no stand with the first ${d.toFixed(1)} off`);
    assert.equal(pushClearStandRead(Z11A, corner, [a, b], 20, 3, true), null, `no stand with the pair, the first ${d.toFixed(1)} off`);
    assert.equal(rimStepFast(Z11A, corner, [a], 20, true), true, "the step into the cell at the full pace");
    const from = fenceFrom(Z11A, corner, [a, b], 20, true);
    assert.ok(from && "cells" in from.plan, `a fence with the first ${d.toFixed(1)} off`);
    assert.ok(from.own.equals(new Vec3(2069, 97, 93)), `the corner's cell, not ${from.own}`);
    if ("cells" in from.plan) assert.deepEqual(from.plan.cells.map((c) => `${c.x},${c.y},${c.z}`).sort(), ["2068,97,93", "2069,97,92"]);
  }
});

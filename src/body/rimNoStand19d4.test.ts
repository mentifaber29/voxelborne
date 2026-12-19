// Round 19d4 (docs/phases/19d4.md): where no stand off the rim is within reach, off_the_rim's fence in the window after the swings
// of the hoglins at hand (a second one counted once at hand), each click only while it ends before the shield must be up again,
// and the way back in that window where no fence can be set (rimFence.ts rimNoStandKnobs). Offline: the window and the clicks,
// the way back's time, the words the shield fight reads after the guard, and the fence at z11a's corner fitting the window.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { FAST_STEP_MS, FAST_WINDOW_MS, PUSH_MOBS_WITHIN, blowCarriesOver } from "./fightEdge";
import { BACK_WINDOW_MIN_MS, FENCE_CLICK_MS, PAIR_WITHIN, PUSH_AFTER_SWING_MS, SETTLED_SPEED, backWalkMs, blowLandedNow, clickFits, clickInWindow, fenceFrom, fenceWindow, fenceWindowNow, twoAtHand } from "./rimFence";
import { rimGuardKeptUp, rimGuardOnlyRead } from "./shield";
import { readSite, siteLookup } from "./testing/siteFixture";

type Cell = { name: string; boundingBox: string };
const Z11A = siteLookup(readSite("11p-z11a-rim")) as unknown as (p: Vec3) => Cell | null;

test("19d4 fenceWindow: open only after a swing of every hoglin at hand within FAST_WINDOW_MS; raiseBy the earliest swing's next blow less the raise; none at hand or one not seen to swing: shut", () => {
  const now = 50_000;
  const one = fenceWindow([now - 400], now);
  assert.equal(one.open, true, "its swing 0.4 s ago: its next blow some 1.65 s off");
  assert.equal(one.raiseBy, now - 400 + FAST_WINDOW_MS + FAST_STEP_MS);
  assert.equal(one.since, now - 400);
  assert.equal(fenceWindow([], now).open, false, "no hoglin at hand: none has swung (the first coming at the bot: the shield toward it first, 11p)");
  assert.equal(fenceWindow([0], now).open, false, "one at hand not seen to swing: its blow any moment");
  assert.equal(fenceWindow([now - FAST_WINDOW_MS - 1], now).open, false, "past the window: its next blow near");
  const two = fenceWindow([now - 300, now - 900], now);
  assert.equal(two.open, true, "two at hand, both swung within the window");
  assert.equal(two.since, now - 900);
  assert.equal(two.raiseBy, now - 900 + FAST_WINDOW_MS + FAST_STEP_MS, "by the earlier one's next blow");
  assert.equal(fenceWindow([now - 300, 0], now).open, false, "two at hand, the second not swung: no clicks (13s's case)");
});

test("19d4 clickInWindow: a click only when it ends before raiseBy and every hoglin at hand now swung in the window or since; one come to hand unswung stops the clicks", () => {
  const swing = 10_000;
  const w = fenceWindow([swing], swing + 500);
  assert.equal(clickInWindow(swing + 500, w, [swing]), true);
  assert.equal(clickInWindow(w.raiseBy - FENCE_CLICK_MS, w, [swing]), true, "the last click that ends in time");
  assert.equal(clickInWindow(w.raiseBy - FENCE_CLICK_MS + 1, w, [swing]), false, "a click that would end after the shield must be up");
  assert.equal(clickInWindow(swing + 600, w, [swing, 0]), false, "a second hoglin come to hand during the fence, not swung");
  assert.equal(clickInWindow(swing + 600, w, [swing, swing - 1500]), false, "a second at hand whose last swing is older: its next blow near");
  assert.equal(clickInWindow(swing + 600, w, [swing, swing + 100]), true, "a second that swung since the window opened: its next blow later still");
  assert.equal(clickFits(0, FENCE_CLICK_MS), true);
  assert.equal(clickFits(1, FENCE_CLICK_MS), false);
  // Begun when the push has landed (some 0.5 s after the swing), a step into the cell at the full pace (0.3 s) and two clicks end
  // before the shield must be up again; a fourth click does not.
  assert.ok(500 + 300 + 2 * FENCE_CLICK_MS <= FAST_WINDOW_MS + FAST_STEP_MS, "a fence of two fits the window");
  assert.ok(500 + 300 + 4 * FENCE_CLICK_MS > FAST_WINDOW_MS + FAST_STEP_MS, "a fence of four is cut, the rest after the next blow");
});

test("19d4 backWalkMs: the way back walked until the shield must be up again, 3 s at most; none with less than BACK_WINDOW_MIN_MS left", () => {
  assert.equal(backWalkMs(1000, 2700), 1700);
  assert.equal(backWalkMs(1000, 1000 + BACK_WINDOW_MIN_MS), BACK_WINDOW_MIN_MS);
  assert.equal(backWalkMs(1000, 1000 + BACK_WINDOW_MIN_MS - 1), null);
  assert.equal(backWalkMs(0, Number.POSITIVE_INFINITY), 3000);
});

test("19d4 fenceWindowNow: the hoglins at hand only (PUSH_MOBS_WITHIN): a second one coming from 6 off does not shut it before it is at hand (the owner's 'before two are at hand'); at hand unswung, it does", () => {
  const bot = Object.assign(new EventEmitter(), { entity: { id: 1, position: new Vec3(0, 64, 0) }, entities: {} as Record<number, unknown> }) as unknown as Bot;
  const first = { id: 7, name: "hoglin", position: new Vec3(2.2, 64, 0) };
  const second = { id: 8, name: "hoglin", position: new Vec3(0, 64, 6) };
  Object.assign(bot.entities, { 1: bot.entity, 7: first, 8: second });
  assert.equal(fenceWindowNow(bot).open, false, "the first at hand, not seen to swing");
  (bot as unknown as EventEmitter).emit("entitySwingArm", first);
  assert.ok(second.position.distanceTo(bot.entity.position) > PUSH_MOBS_WITHIN && second.position.distanceTo(bot.entity.position) <= PAIR_WITHIN);
  assert.equal(twoAtHand(bot.entity.position, [first.position, second.position]), true, "13s's rule (PAIR_WITHIN) refuses the fence here");
  assert.equal(fenceWindowNow(bot).open, true, "the first swung, the second still coming: the fence before two are at hand");
  second.position = new Vec3(0, 64, 3.5);
  assert.equal(fenceWindowNow(bot).open, false, "the second at hand, not seen to swing");
  (bot as unknown as EventEmitter).emit("entitySwingArm", second);
  assert.equal(fenceWindowNow(bot).open, true, "both swung");
});

test("19d4 blowLandedNow: 13d's step before the brace stops only once a swing's push has come and the feet are on the ground again, the window open", async () => {
  const entity = { id: 1, position: new Vec3(0, 64, 0), onGround: true };
  const bot = Object.assign(new EventEmitter(), { entity, entities: {} as Record<number, unknown> }) as unknown as Bot;
  const hoglin = { id: 7, name: "hoglin", position: new Vec3(2.2, 64, 0) };
  Object.assign(bot.entities, { 1: entity, 7: hoglin });
  assert.equal(blowLandedNow(bot), false, "no swing yet: the step goes on");
  (bot as unknown as EventEmitter).emit("entitySwingArm", hoglin);
  assert.equal(blowLandedNow(bot), false, "its push not come yet: the keys stay toward the middle");
  await new Promise((r) => setTimeout(r, PUSH_AFTER_SWING_MS + 30));
  entity.onGround = false;
  assert.equal(blowLandedNow(bot), false, "in the air from the push");
  entity.onGround = true;
  Object.assign(entity, { velocity: new Vec3(-0.2, 0, -0.1) });
  assert.equal(blowLandedNow(bot), false, "on the ground but still carried across (the rim's very edge): the keys stay on");
  Object.assign(entity, { velocity: new Vec3(-0.03, 0, 0.01) });
  assert.ok(Math.hypot(-0.03, 0.01) < SETTLED_SPEED);
  assert.equal(blowLandedNow(bot), true, "landed and settled in the window: the fence's turn");
});

test("19d4 the words the shield fight reads after the guard: the fence's window refusal and the way back's reads are reads only (the shield as the fight had it); a way back walked or cut short is not", () => {
  const what = "hoglin's blocked blow pushes it over a deadly edge";
  assert.equal(rimGuardOnlyRead(`${what}: no fence (a blow near: no time for its clicks with the shield down)`), true);
  assert.equal(rimGuardOnlyRead(`${what}: no fence (no 4 blocks beside it stop the push); hoglin at hand, its blow's push over a deadly edge: no stand within 2 where it is not; no point of the way back clear of its push`), true);
  assert.equal(rimGuardOnlyRead(`${what}: no fence (no 4 blocks beside it stop the push); hoglin at hand, its blow's push over a deadly edge: no stand within 2 where it is not; no walk back (a blow near)`), true);
  assert.equal(rimGuardOnlyRead(`${what}: no fence (no 4 blocks beside it stop the push); hoglin at hand, its blow's push over a deadly edge: no stand within 2 where it is not; back the way it came to (2072, 98, 90), where its push is clear`), false, "the shield down for the walk: the fight raises it again");
  assert.equal(rimGuardOnlyRead(`${what}: no fence (no 4 blocks beside it stop the push); hoglin at hand, its blow's push over a deadly edge: no stand within 2 where it is not; the way back to (2072, 98, 90) did not get there`), false);
  assert.equal(rimGuardOnlyRead(`${what}: fenced it with 1 cobblestone at (2068, 97, 93) (the next blow near: the rest after it)`), false, "a fence cut short: its clicks took the shield down");
  assert.equal(rimGuardOnlyRead(`${what}: no block of the fence went in (a hoglin come to hand: the rest after it)`), false);
  assert.equal(rimGuardKeptUp(`${what}: no fence (no 4 blocks beside it stop the push); x: no stand within 2 where it is not; back the way it came to (1, 2, 3), where its push is clear`, true, true), false);
});

test("19d4 z11a's corner (rimFence11p): after the first blocked blow the fence is the corner cell's, two blocks north and west of it (11p's), so it fits the window; the line's nearest cell takes four", () => {
  // The corner (2069.1, 97, 93.05); the first blocked blow from the south-east carries it some 0.3 to 0.9 west and north
  // (rimFence11p's pair on the first fix: (2068.36, 93.56) and (2068.65, 93.54), the line's fence of four cut after one or two).
  const hoglin = { x: 2070.8, y: 98, z: 94.6, name: "hoglin", width: 1.4 };
  const corner = new Vec3(2069, 97, 93);
  for (const feet of [{ x: 2069.1, y: 97, z: 93.05 }, { x: 2068.7, y: 97, z: 93.2 }, { x: 2069.4, y: 97, z: 93.5 }, { x: 2068.36, y: 97, z: 93.56 }, { x: 2068.65, y: 97, z: 93.54 }]) {
    assert.equal(blowCarriesOver(Z11A, feet, hoglin, 20, true), true, `the blocked blow carries the bot over from (${feet.x}, ${feet.z})`);
    const from = fenceFrom(Z11A, feet, [hoglin], 20, true);
    const line = fenceFrom(Z11A, feet, [hoglin], 20);
    assert.ok(line && "cells" in line.plan, "the line has a fence there too");
    assert.ok(from && "cells" in from.plan, `a fence from (${feet.x}, ${feet.z})`);
    assert.ok(from.own.equals(corner), `the corner's cell from (${feet.x}, ${feet.z}), not ${from.own}`);
    if ("cells" in from.plan) assert.equal(from.plan.cells.length, 2, `two blocks from (${feet.x}, ${feet.z}): ${from.plan.cells.map((c) => `${c.x},${c.y},${c.z}`).join(" ")}`);
    if (feet.x < 2069 && "cells" in line.plan) assert.equal(line.plan.cells.length, 4, `the line from (${feet.x}, ${feet.z}): its own cell's fence of four`);
  }
  const clicks = 2 * FENCE_CLICK_MS;
  assert.ok(500 + 300 + clicks <= FAST_WINDOW_MS + FAST_STEP_MS, "a swing's push, a fast step of 0.3 s and two clicks fit before the shield must be up again");
});

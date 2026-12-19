// 12e: the stronghold seen on any walk (strongholdSight.ts) and the dive's words (use.ts diveOf), on z11f-s5r's case:
// its goTo dug up through the stronghold at 359.8 min (the server's Eye Spy) and went on; the resume's first findBlocks
// from (3679.5, -14, 11376.4) saw mossy_stone_bricks at (3682, -15, 11376).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import {
  addStrongholdSighting,
  eyeSpyIn,
  forgetStrongholdSightings,
  noteStronghold,
  strongholdLineText,
  strongholdSeen,
  strongholdSign,
  type StrongholdSighting
} from "./strongholdSight";
import { diveOf } from "./use";

test("a stronghold's sure signs: a frame anywhere, infested bricks below its top, plain stone bricks low and dry", () => {
  assert.equal(strongholdSign("end_portal_frame", 70, false), true);
  assert.equal(strongholdSign("infested_stone_bricks", 30, true), true);
  assert.equal(strongholdSign("infested_stone_bricks", 60, false), false, "above any stronghold's top");
  // z11f-s5r2's: mossy at y -15.
  assert.equal(strongholdSign("mossy_stone_bricks", -15, false), true);
  assert.equal(strongholdSign("cracked_stone_bricks", -15, false), true);
  // A village's, an igloo's, a ruin's: higher up; an ocean ruin's: under water.
  assert.equal(strongholdSign("stone_bricks", 64, false), false);
  assert.equal(strongholdSign("stone_bricks", 45, false), false);
  assert.equal(strongholdSign("mossy_stone_bricks", 35, true), false);
  // Not its own: plain stone, deepslate bricks (an ancient city), the bars and doors of villages.
  for (const name of ["stone", "deepslate_bricks", "iron_bars", "oak_door", "bookshelf"]) assert.equal(strongholdSign(name, 0, false), false, name);
});

test("Eye Spy: got now in an advancements packet, not the list sent at the login", () => {
  const got = { reset: false, progressMapping: [{ key: "minecraft:story/follow_ender_eye", value: [{ criterionIdentifier: "in_stronghold", criterionProgress: 1795800000000n }] }] };
  assert.equal(eyeSpyIn(got), true);
  assert.equal(eyeSpyIn({ ...got, reset: true }), false, "the login's whole list");
  assert.equal(eyeSpyIn({ reset: false, progressMapping: [{ key: "minecraft:story/follow_ender_eye", value: [{ criterionIdentifier: "in_stronghold" }] }] }), false, "not got yet");
  assert.equal(eyeSpyIn({ reset: false, progressMapping: [{ key: "minecraft:story/mine_stone", value: [{ criterionIdentifier: "get_stone", criterionProgress: 1n }] }] }), false);
});

test("the sightings kept: one per stronghold (64 across), inside over seen, the nearer block the better way in", () => {
  const list: StrongholdSighting[] = [];
  const a = addStrongholdSighting(list, { x: 3682, y: -15, z: 11376 }, "mossy_stone_bricks", "seen", { x: 3679.5, y: -14, z: 11376.4 }, 1000);
  assert.equal(a.fresh, true);
  const b = addStrongholdSighting(list, { x: 3700, y: -20, z: 11400 }, "stone_bricks", "seen", { x: 3650, y: -14, z: 11376 }, 2000);
  assert.equal(b.fresh, false);
  assert.equal(list.length, 1);
  assert.deepEqual(list[0].at, { x: 3682, y: -15, z: 11376 }, "the nearer block seen kept");
  addStrongholdSighting(list, { x: 3679.7, y: -20.0, z: 11377.2 }, "the bot's feet (Eye Spy)", "inside", { x: 3679.7, y: -20, z: 11377.2 }, 3000);
  assert.equal(list[0].how, "inside");
  assert.deepEqual(list[0].at, { x: 3679, y: -20, z: 11377 });
  assert.equal(list[0].seenAt, 3000);
  assert.equal(list[0].firstSeen, 1000);
  // Another stronghold 1,500 off: its own sighting.
  assert.equal(addStrongholdSighting(list, { x: 2200, y: 10, z: 11380 }, "stone_bricks", "seen", { x: 2200, y: 12, z: 11380 }).fresh, true);
  assert.equal(list.length, 2);
});

/** A bot as noteStronghold reads it: the dimension, its position, events. */
function fakeBot(at: Vec3, dimension = "overworld"): Bot {
  const bot = new EventEmitter() as unknown as Bot & EventEmitter;
  Object.assign(bot, { username: "Bot", game: { dimension }, entity: { position: at }, registry: { blocksByName: {}, blocksByStateId: {} } });
  return bot;
}

test("a sighting noted: told once as new (the search's walks stop for that), kept, nearest first; none in the Nether", () => {
  const bot = fakeBot(new Vec3(3679.5, -14, 11376.4));
  const told: Array<{ fresh: boolean; how: string }> = [];
  (bot as unknown as EventEmitter).on("stronghold_seen", (d: { fresh: boolean; how: string }) => told.push(d));
  forgetStrongholdSightings(bot);
  assert.ok(noteStronghold(bot, { x: 3682, y: -15, z: 11376 }, "mossy_stone_bricks"));
  noteStronghold(bot, { x: 3685, y: -15, z: 11376 }, "cracked_stone_bricks");
  assert.deepEqual(told.map((t) => t.fresh), [true]);
  assert.deepEqual(strongholdSeen(bot)?.at, { x: 3682, y: -15, z: 11376 });
  assert.equal(strongholdSeen(bot, { x: 0, z: 0 }), null, "too far to be the one meant");
  noteStronghold(bot, { x: 3679, y: -20, z: 11377 }, "the bot's feet (Eye Spy)", "inside");
  assert.equal(told.length, 2, "inside is told again: the search's walk stops for it too");
  const nether = fakeBot(new Vec3(0, 64, 0), "the_nether");
  assert.equal(noteStronghold(nether, { x: 1, y: 30, z: 1 }, "stone_bricks"), null);
});

test("the STRONGHOLD line: where, which way, and the call that goes in; its bricks in view or not; not in the portal room (a frame in view), not after the End", () => {
  const sighting = { at: { x: 3682, y: -15, z: 11376 }, block: "mossy_stone_bricks", how: "seen" as const, distance: 23.4, direction: "east", agoMs: 90_000 };
  assert.equal(
    strongholdLineText({ dimension: "overworld", endEntered: false, framesInView: false, sighting }),
    "STRONGHOLD seen 2 min ago: mossy_stone_bricks at (3682, -15, 11376), 23 blocks east of here. mc.findStronghold() goes in there and on to the portal room, no eye thrown."
  );
  assert.match(strongholdLineText({ dimension: "overworld", endEntered: false, framesInView: false, sighting: { ...sighting, how: "inside", agoMs: 1000 } }) ?? "", /^STRONGHOLD seen under a minute ago: the bot was inside it \(Eye Spy\) at \(3682, -15, 11376\)/);
  assert.match(strongholdLineText({ dimension: "overworld", endEntered: false, framesInView: false, sighting: { ...sighting, direction: "below", distance: 15 } }) ?? "", /, 15 blocks below\. mc\.findStronghold/);
  assert.equal(strongholdLineText({ dimension: "overworld", endEntered: false, framesInView: true, sighting }), null);
  assert.equal(strongholdLineText({ dimension: "overworld", endEntered: true, framesInView: false, sighting }), null);
  assert.equal(strongholdLineText({ dimension: "the_nether", endEntered: false, framesInView: false, sighting }), null);
  assert.equal(strongholdLineText({ dimension: "overworld", endEntered: false, framesInView: false, sighting: null }), null);
});

test("the dive named: z11f-s5r's eye at 5 h 29 min, from y 26.9 down to 14.8 onto (3680, 11376)", () => {
  const d = diveOf({ x: 3680, z: 11376 }, { from: { x: 3675.5, y: 26.9, z: 11373.7 }, to: { x: 3680, y: 14.8, z: 11376 } });
  assert.deepEqual(d.start, { x: 3684, z: 11380 });
  assert.match(d.text, /^the eye dove \(y 26\.9 to 14\.8\) to \(3680, 11376\): the stronghold's own point/);
  assert.match(d.text, /dig a staircase down at \(3684, 11380\)/);
  assert.match(d.text, /between y -62 and 52/);
  assert.match(diveOf({ x: 3680, z: 11376 }, { from: { x: 3683, y: -30, z: 11381 }, to: { x: 3680, y: -22, z: 11376 } }).text, /^the eye went to/);
});

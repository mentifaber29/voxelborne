// Round 14l: the fortress zone's pure rules (bastion.ts, the fortress kind), with what z13v-s6's eyes saw of the fortress before
// its pearl hunt (testing/z13vSeen.ts, read offline from the world copy), and the bot's book: active only with all the rods
// carried, never in the fortress's own calls, goTo's {fortress: true} (docs/phases/14l.md).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEEPER_BY,
  GoalOutOfZones,
  STEP_COST,
  FORTRESS_CELL,
  FORTRESS_MARGIN,
  FORTRESS_ZONE_BLOCKS,
  FORTRESS_ZONE_RODS,
  cellsOutside,
  depthIn,
  fortressZonesOf,
  headingsIntoZones,
  inZone,
  insideStepCost,
  keepOut,
  walkInto,
  zoneAt,
  zoneRefusal,
  zoneText,
  type BastionZone,
  type FortressCell
} from "./bastion";
import { FORTRESS_BLOCKS } from "./fortressSearch";
import { Z13V_SEEN_CELLS } from "./testing/z13vSeen";
import { RODS_WANTED } from "./warpedForest";

const NAMES = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
const free = (blocked: Set<number>): string[] => NAMES.filter((_, i) => !blocked.has(i));
const seen = (): FortressCell[] => Z13V_SEEN_CELLS.map((c) => ({ ...c, at: 1000 }));
// The run's places: the cage at the spawner where the hunt began, the bridges' crossing where it met the three, the dead end
// of the east arm the flight ran into, the death on the north-south bridge, the netherrack outcrop by the throne, the land west.
const THRONE = { x: 333.5, z: -211.5 };
const CROSSING = { x: 344, z: -230 };
const DEAD_END = { x: 376, z: -232 };
const DEATH = { x: 348, z: -265 };
const OUTCROP = { x: 305, z: -205 };
const WEST = { x: 266, z: -214 };

test("14l: the fortress zone's blocks and rods are fortressSearch.ts's and warpedForest.ts's", () => {
  assert.deepEqual([...FORTRESS_ZONE_BLOCKS].sort(), [...FORTRESS_BLOCKS].sort());
  assert.equal(FORTRESS_ZONE_RODS, RODS_WANTED);
});

test("14l z13v-s6: what the run saw of the fortress makes one zone; the run's places in it, the land west out of it", () => {
  const zones = fortressZonesOf(seen(), 2000);
  assert.equal(zones.length, 1);
  const z = zones[0];
  assert.equal(z.kind, "fortress");
  assert.equal(z.blocks, 5588);
  for (const p of [THRONE, CROSSING, DEAD_END, DEATH, OUTCROP]) assert.ok(inZone(z, p), `${p.x},${p.z}`);
  assert.ok(!inZone(z, WEST));
  // On its blocks the depth is the margin; the outcrop 15 and more off the throne's bricks is shallower.
  assert.equal(depthIn(z, THRONE), FORTRESS_MARGIN);
  assert.equal(depthIn(z, CROSSING), FORTRESS_MARGIN);
  assert.ok(depthIn(z, OUTCROP) < FORTRESS_MARGIN - DEEPER_BY);
  assert.ok(depthIn(z, WEST) < 0);
  // A cell's middle within the margin of a brick cell's square is in it, one beyond is not.
  const one = fortressZonesOf([{ cx: 0, cz: 0, n: 1, at: 0 }], 0)[0];
  assert.ok(inZone(one, { x: FORTRESS_CELL + FORTRESS_MARGIN - 1, z: 1 }));
  assert.ok(!inZone(one, { x: FORTRESS_CELL + FORTRESS_MARGIN + FORTRESS_CELL, z: 1 }));
  // Two fortresses far apart are two zones.
  assert.equal(fortressZonesOf([{ cx: 0, cz: 0, n: 1, at: 0 }, { cx: 100, cz: 0, n: 1, at: 0 }], 0).length, 2);
});

test("14l z13v-s6: from the spawner the run's straight run north does not lead out (over the bridges' crossing); west over the lava sea does", () => {
  const zones = fortressZonesOf(seen(), 2000);
  const blocked = headingsIntoZones(zones, THRONE, 48);
  assert.ok(blocked.has(0), "north: onto the crossing where the three stood");
  assert.deepEqual(free(blocked), ["west"]);
  // From the crossing every way runs along its bricks: those with the least of them on the way stay open (never all shut);
  // from the death place on the north-south bridge, off it to either side.
  assert.deepEqual(free(headingsIntoZones(zones, CROSSING, 48)), ["north-east", "north-west"]);
  const offBridge = free(headingsIntoZones(zones, DEATH, 48));
  assert.ok(offBridge.includes("east") && offBridge.includes("west") && !offBridge.includes("south"), offBridge.join(" "));
  // From outside, no heading into it: from the land west, east (toward the fortress) is blocked.
  assert.ok(headingsIntoZones(zones, WEST, 48).has(2));
});

test("14l z13v-s6: the places to walk to from the spawner: out of it or away from its blocks; goTo along it or into it refused", () => {
  const zones = fortressZonesOf(seen(), 2000);
  const [z] = zones;
  const places = [WEST, OUTCROP, CROSSING, DEAD_END, { x: 334, z: -219 }];
  assert.deepEqual(keepOut(zones, places, THRONE), [WEST, OUTCROP]);
  // The flights' cells the same; all of them when none is out (a flight is never stopped for a zone).
  assert.deepEqual(cellsOutside(zones, [{ ...CROSSING, y: 64 }, { ...DEAD_END, y: 64 }], THRONE), [{ ...CROSSING, y: 64 }, { ...DEAD_END, y: 64 }]);
  // goTo from the spawner: on along the fortress (the crossing, the dead end) refused as deeper; out (the land west, the outcrop) not.
  assert.deepEqual(walkInto(zones, THRONE, CROSSING)?.deeper, true);
  assert.deepEqual(walkInto(zones, THRONE, DEAD_END)?.deeper, true);
  assert.equal(walkInto(zones, THRONE, WEST), null);
  assert.equal(walkInto(zones, THRONE, OUTCROP), null);
  // A step on the throne's own bricks is no walk along it.
  assert.equal(walkInto(zones, THRONE, { x: 331.5, z: -213.5 }), null);
  // From outside into it refused; round it not.
  assert.equal(walkInto(zones, WEST, OUTCROP)?.deeper, false);
  assert.equal(walkInto(zones, WEST, { x: 262, z: -150 }), null);
  assert.equal(zoneAt(zones, THRONE), z);
});

test("14l: the model's words name the fortress, the rods and the override", () => {
  const z = fortressZonesOf(seen(), 2000)[0] as BastionZone;
  assert.match(zoneText(z), /^the nether fortress about \(\d+, -?\d+\) \(5588 of its blocks seen\): with all 7 blaze rods carried .*\{fortress: true\}.*Hunt elsewhere$/);
  assert.match(zoneRefusal(z, "goTo (344, -230)", true), /^goTo \(344, -230\): deeper into the nether fortress .*Out of it first \(away from its blocks\).*\{fortress: true\}/);
  assert.match(zoneRefusal(z, "goTo (305, -205)"), /: into the nether fortress .*Go elsewhere/);
});

test("14l: the bot's book: noted bricks make no zone before all the rods; with them a zone, goTo refused unless {fortress: true}; none in the fortress's own calls; the knob off none", async () => {
  const { bastionKnobs, bastionZones, forgetBastions, noteFortressBlocks, noteFortressBlock, refuseIntoBastion, withFortressAllowed, withBastionAllowed, outsideBastions } = await import("./bastion");
  // The inventory window's slots (the hotbar from 36).
  const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
  slots[36] = { name: "blaze_rod", count: 6 };
  const bot = { game: { dimension: "the_nether" }, entity: { position: { x: 200, y: 70, z: 0 } }, inventory: { slots } } as unknown as import("mineflayer").Bot;
  forgetBastions(bot);
  assert.equal(noteFortressBlocks(bot, [{ x: 0, y: 64, z: 0, name: "nether_bricks" }, { x: 1, y: 64, z: 0, name: "nether_bricks" }, { x: 0, y: 64, z: 1, name: "polished_blackstone_bricks" }]), 1);
  assert.equal(noteFortressBlock(bot, { x: 0, y: 64, z: 0 }, "nether_bricks"), false);
  // Six rods: nothing, the fortress is the rods' place.
  assert.equal(bastionZones(bot).length, 0);
  assert.doesNotThrow(() => refuseIntoBastion(bot, { x: 2, z: 2 }, "goTo (2, 2)", false));
  // Seven (two of them as powder count one): the zone.
  slots[37] = { name: "blaze_powder", count: 2 };
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(bastionZones(bot).length, 1);
  assert.equal(bastionZones(bot)[0].kind, "fortress");
  assert.throws(() => refuseIntoBastion(bot, { x: 2, z: 2 }, "goTo (2, 2)", false), /into the nether fortress about \(2, 2\).*\{fortress: true\}/);
  assert.throws(() => refuseIntoBastion(bot, { x: 2, z: 2 }, "goTo (2, 2)", { bastion: true }), /nether fortress/);
  assert.doesNotThrow(() => refuseIntoBastion(bot, { x: 2, z: 2 }, "goTo (2, 2)", { fortress: true }));
  assert.doesNotThrow(() => refuseIntoBastion(bot, { x: 100, z: 0 }, "goTo (100, 0)", false));
  await withFortressAllowed(bot, async () => assert.equal(bastionZones(bot).length, 0));
  // A walk meant into a bastion leaves the fortress's zone on.
  await withBastionAllowed(bot, async () => assert.equal(bastionZones(bot).length, 1));
  assert.equal(bastionZones(bot).length, 1);
  assert.deepEqual(outsideBastions(bot, [{ x: 10, y: 64, z: 0 }, { x: 150, y: 64, z: 0 }]), [{ x: 150, y: 64, z: 0 }]);
  bastionKnobs.fortress = false;
  try {
    assert.equal(bastionZones(bot).length, 0);
  } finally {
    bastionKnobs.fortress = true;
  }
  // A brick the bot placed is no fortress's; not in the overworld.
  const { placedBlocks } = await import("./placed");
  forgetBastions(bot);
  placedBlocks(bot).push({ x: 50, y: 64, z: 50, name: "nether_bricks", dimension: "the_nether", at: 0, by: null, scaffold: false });
  assert.equal(noteFortressBlock(bot, { x: 50, y: 64, z: 50 }, "nether_bricks"), false);
  const over = { game: { dimension: "overworld" }, entity: { position: { x: 0, y: 70, z: 0 } }, inventory: { slots } } as unknown as import("mineflayer").Bot;
  assert.equal(noteFortressBlock(over, { x: 0, y: 64, z: 0 }, "nether_bricks"), false);
});

test("14l z13v-s6: from the spawner the paths' steps on along the fortress's blocks cost, off them not; the goal out of it is any place outside, the nearest one its point", () => {
  const zones = fortressZonesOf(seen(), 2000);
  const [z] = zones;
  const d = depthIn(z, THRONE);
  // The throne's own bricks by the bot: no cost; the deck east to the north-south bridge, the crossing: on along them.
  assert.equal(insideStepCost(z, d, THRONE, { x: 334.5, z: -213.5 }, true), 0);
  assert.equal(insideStepCost(z, d, THRONE, { x: 346, z: -212 }, true), STEP_COST);
  assert.equal(insideStepCost(z, d, THRONE, CROSSING, true), STEP_COST);
  // The netherrack east of the north-south bridge at z -205 (off the bricks), the outcrop west: no cost.
  assert.equal(insideStepCost(z, d, THRONE, { x: 362, z: -205 }, true), 0);
  assert.equal(insideStepCost(z, d, THRONE, OUTCROP, true), 0);
  // A bastion's rule as 14e's: from inside, a step deeper than the bot by DEEPER_BY.
  const b = { x: 0, z: 0, radius: 48, brutes: 1, blocks: 0, gilded: false, since: 0 };
  assert.equal(insideStepCost(b, 48 - 30, { x: 30, z: 0 }, { x: 20, z: 0 }), STEP_COST);
  assert.equal(insideStepCost(b, 48 - 30, { x: 30, z: 0 }, { x: 28, z: 0 }), 0);
  const goal = new GoalOutOfZones(zones);
  assert.equal(goal.isEnd({ x: 265, y: 58, z: -214 }), true);
  assert.equal(goal.isEnd({ x: 333, y: 67, z: -212 }), false);
  assert.ok(goal.heuristic({ x: 333, y: 67, z: -212 }) > goal.heuristic({ x: 305, y: 66, z: -205 }));
  assert.equal(goal.heuristic({ x: 265, y: 58, z: -214 }), 0);
  // Without where the walk begins, no point (the plugin's own goto); from the throne, the nearest cell outside: west of the
  // outcrop, the throne's edge way off (a point for the staged walk: nav.ts stagedGoto plans the whole way standing).
  assert.equal(goal.x, undefined);
  const from = new GoalOutOfZones(zones, THRONE);
  assert.ok(typeof from.x === "number" && typeof from.z === "number");
  assert.equal(zoneAt(zones, { x: from.x!, z: from.z! }), null);
  assert.ok(from.x! < 300, `${from.x},${from.z}`);
  assert.ok(Math.abs(Math.hypot(from.x! - THRONE.x, from.z! - THRONE.z) - goal.heuristic({ x: 333, y: 67, z: -212 })) <= FORTRESS_CELL * 1.5);
  // Outside every zone, none.
  assert.equal(new GoalOutOfZones(zones, WEST).x, undefined);
  // A bastion's: straight away from its middle, past its edge.
  const out = new GoalOutOfZones([b], { x: 30, z: 0 });
  assert.equal(out.x, 49);
  assert.equal(out.z, 0);
});

test("14l, the owner's cooloff: with all the rods the fortress's zone acts once the bot is out of it or the cooloff is over; meanwhile it is the hunt's to leave", async () => {
  const { bastionZones, forgetBastions, fortressCooling, fortressFootprint, fortressZoneKnobs, noteFortressBlocks, withFortressAllowed } = await import("./bastion");
  const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
  slots[36] = { name: "blaze_rod", count: 7 };
  const position = { x: 2, y: 70, z: 2 };
  const bot = { game: { dimension: "the_nether" }, entity: { position }, inventory: { slots } } as unknown as import("mineflayer").Bot;
  forgetBastions(bot);
  noteFortressBlocks(bot, [{ x: 0, y: 64, z: 0, name: "nether_bricks" }, { x: 1, y: 64, z: 0, name: "nether_bricks" }]);
  assert.equal(fortressZoneKnobs.cooloffMs, 300_000);
  assert.equal(fortressFootprint(bot).length, 1);
  // The rods done in the fortress's own call: nothing then, the cooloff counted from the first look after it.
  await withFortressAllowed(bot, async () => assert.equal(bastionZones(bot, 1000).length, 0));
  const t0 = 10_000;
  assert.equal(bastionZones(bot, t0).length, 0);
  assert.equal(fortressCooling(bot, t0 + 300).length, 1);
  assert.equal(bastionZones(bot, t0 + 299_000).length, 0);
  // The cooloff over: the zone acts, the bot in it or not (14e's rules from inside), and nothing is left to leave.
  assert.equal(bastionZones(bot, t0 + 300_500).length, 1);
  assert.equal(fortressCooling(bot, t0 + 301_000).length, 0);
  // Out of the fortress before the cooloff ends: the zone acts from then on, back in too.
  forgetBastions(bot);
  noteFortressBlocks(bot, [{ x: 0, y: 64, z: 0, name: "nether_bricks" }]);
  assert.equal(bastionZones(bot, t0).length, 0);
  position.x = 80;
  assert.equal(bastionZones(bot, t0 + 1000).length, 1);
  position.x = 2;
  assert.equal(bastionZones(bot, t0 + 2000).length, 1);
  assert.equal(fortressCooling(bot, t0 + 3000).length, 0);
  // Fewer than all the rods: none, and the count starts anew with all of them again.
  slots[36] = { name: "blaze_rod", count: 6 };
  assert.equal(bastionZones(bot, t0 + 4000).length, 0);
  slots[36] = { name: "blaze_rod", count: 7 };
  assert.equal(bastionZones(bot, t0 + 5000).length, 0);
  assert.equal(fortressCooling(bot, t0 + 5300).length, 1);
  // 0: the round's first version, at once.
  fortressZoneKnobs.cooloffMs = 0;
  try {
    forgetBastions(bot);
    noteFortressBlocks(bot, [{ x: 0, y: 64, z: 0, name: "nether_bricks" }]);
    assert.equal(bastionZones(bot, t0).length, 1);
  } finally {
    fortressZoneKnobs.cooloffMs = 300_000;
  }
});

test("14l: the bricks' step cost from inside is the first version's only (fortressZoneKnobs.insideCost)", async () => {
  const { fortressZoneKnobs } = await import("./bastion");
  const zones = fortressZonesOf(seen(), 2000);
  const [z] = zones;
  const d = depthIn(z, THRONE);
  assert.equal(fortressZoneKnobs.insideCost, false);
  assert.equal(insideStepCost(z, d, THRONE, CROSSING), 0);
  assert.equal(insideStepCost(z, d, THRONE, CROSSING, true), STEP_COST);
});

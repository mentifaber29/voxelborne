// Round 7p (docs/phases/7p.md): z1v-s8's death, without a server. The cave walk's lava rule (caveLava.ts), the
// plugin's stop kept out of lava (nav.ts's keepTheRecentringOnTheFloor, supportingCell), the readable stop when the
// only way into a cave passes lava (caves.ts's nextWords), and the water bucket as early kit (earlyGear.ts).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { CAVE_DROP_LOOK, lavaBesideStep, lavaWayWords } from "./caveLava";
import { nextWords } from "./caves";
import { bucketPlan, earlyGearPlan, type GearView } from "./earlyGear";
import { kitNeeds } from "./betterSword";
import { keepTheRecentringOnTheFloor, supportingCell } from "./nav";
import { swordKnobs } from "./swordBreak";

// 16i: pinned on the line's order (swordKnobs.first off: the iron pickaxe before a missing sword), the order this round's cases
// were measured with; the sword first with no usable sword is swordBreak16i.test.ts's.
swordKnobs.first = false;

type Cell = { name: string; boundingBox: string; getProperties: () => Record<string, unknown> };
/** A world of names ("x,y,z" -> name, lava as "lava" or "lava6" for its level), the rest air above y 63 and stone at it and below. */
function world(cells: Record<string, string>): (p: Vec3) => Cell {
  return (p) => {
    const named = cells[`${p.x},${p.y},${p.z}`] ?? (p.y <= 63 ? "stone" : "air");
    const lava = /^lava(\d)?$/.exec(named);
    const name = lava ? "lava" : named;
    const level = lava?.[1] ? Number(lava[1]) : 0;
    return { name, boundingBox: name === "air" || name === "lava" ? "empty" : "block", getProperties: () => (name === "lava" ? { level } : {}) };
  };
}

// z1v-s8's spot by its cells (relative to the ledge's cell, the floor's top at 64 = the run's -40 on its -41 blocks):
// the ledge (0, 64, 0) on stone; D = (1, 63, 0), the cell one down beside it, open over a floor at 62; the pool's tip
// (1, 63, -1) flowing lava of level 6 and its neighbour (0, 63, -1) of level 4, on the floor at 62.
const SPOT: Record<string, string> = { "1,63,0": "air", "2,63,0": "air", "1,63,-1": "lava6", "0,63,-1": "lava4", "1,63,1": "stone", "2,63,1": "air" };

test("7p: the cave walk's lava rule keeps out of z1v-s8's landing beside the pool's tip, and of the ledge over it", () => {
  const at = world(SPOT);
  // D: the tip straight north at its own level (the plugin's diagonal step down landed here unasked).
  assert.equal(lavaBesideStep(at, new Vec3(1, 63, 0)), true, "D, the tip beside");
  // The ledge's cells: lava one below beside them (in the floor beside the stand).
  assert.equal(lavaBesideStep(at, new Vec3(0, 64, 0)), true, "the ledge, the pool one down beside it");
  assert.equal(lavaBesideStep(at, new Vec3(1, 64, 0)), true, "over D: its column open to D, the tip beside D");
  // The cell over the diagonal landing (what the plugin asks of a diagonal step down): D's lava read down its column.
  assert.equal(lavaBesideStep(at, new Vec3(2, 64, 1)), false, "the ledge's east end over the placed block's cell: the tip is 2 off at 63");
  // Two cells off the lava, on a floor: walked.
  assert.equal(lavaBesideStep(world({ "3,64,0": "lava" }), new Vec3(1, 64, 0)), false, "two off at the same level");
  assert.equal(lavaBesideStep(world({ "3,63,0": "lava" }), new Vec3(1, 64, 0)), false, "two off one down");
  // Still lava counts as much as flowing; one up does not (the head's cell is asked by itself).
  assert.equal(lavaBesideStep(world({ "2,64,1": "lava" }), new Vec3(1, 64, 0)), true, "still lava, diagonal");
  assert.equal(lavaBesideStep(world({ "2,65,0": "lava" }), new Vec3(1, 64, 0)), false, "lava at the head's level is the head cell's to say");
  assert.equal(lavaBesideStep(world({ "2,65,0": "lava" }), new Vec3(1, 65, 0)), true, "the head cell asked");
  // Lava under the cell (the pool's top).
  assert.equal(lavaBesideStep(world({ "1,63,0": "lava" }), new Vec3(1, 64, 0)), true, "over lava");
});

test("7p: a drop's way is read down its open column: lava beside where it lands keeps the cells over it out", () => {
  // A shaft at (0, z 0) from 64 down to 60 (floor 59), lava beside its foot at (1, 60, 0).
  const shaft: Record<string, string> = { "1,60,0": "lava" };
  for (let y = 60; y <= 63; y++) shaft[`0,${y},0`] = "air";
  const at = world(shaft);
  assert.equal(lavaBesideStep(at, new Vec3(0, 64, 0)), true, "the shaft's top: its landing beside lava");
  assert.equal(lavaBesideStep(at, new Vec3(0, 62, 0)), true);
  // Deeper than the look: not read (the plugin drops 4 at most; its landing is asked of the cells over it).
  const deep: Record<string, string> = {};
  for (let y = 64 - CAVE_DROP_LOOK - 3; y <= 63; y++) deep[`0,${y},0`] = "air";
  deep[`1,${64 - CAVE_DROP_LOOK - 3},0`] = "lava";
  assert.equal(lavaBesideStep(world(deep), new Vec3(0, 64, 0)), false);
});

test("7p: the plugin's stop does not set the body into lava (z1v-s8: onto the pool's tip, a floor under it), and supportingCell skips lava", () => {
  const at = world(SPOT);
  const entity = { position: new Vec3(1.3, 63, 0.25), velocity: new Vec3(0, 0, 0), onGround: true };
  const bot = Object.assign(new EventEmitter(), { entity, blockAt: (p: Vec3) => ({ ...at(p), shapes: at(p).boundingBox === "block" ? [[0, 0, 0, 1, 1, 1]] : [] }) });
  const check = keepTheRecentringOnTheFloor(bot as never);
  const kept: string[] = [];
  bot.on("recentre_kept", (what: string) => kept.push(what));
  const stop = (at: { x: number; z: number }): Vec3 => {
    entity.position = new Vec3(at.x, 63, at.z);
    entity.velocity = new Vec3(0.1, 0, -0.1);
    bot.emit("physicsTick");
    // The plugin's fullStop: no speed, the middle of the cell its position floors to (each axis 0.2 off or more).
    entity.velocity.x = 0;
    entity.velocity.z = 0;
    const cx = Math.floor(entity.position.x) + 0.5;
    const cz = Math.floor(entity.position.z) + 0.5;
    if (Math.abs(entity.position.x - cx) > 0.2) entity.position.x = cx;
    if (Math.abs(entity.position.z - cz) > 0.2) entity.position.z = cz;
    check();
    return entity.position.clone();
  };
  // In D near its south side: the stop's middle is D's own, out of the lava: the plugin's.
  let p = stop({ x: 1.3, z: 0.75 });
  assert.equal(p.z, 0.5);
  assert.equal(kept.length, 0, kept.join(" | "));
  // Past D's north side (the run: -6688.7, -10979.5 at the burn, the plugin's stop before its dig there): its middle
  // would be the tip's: kept where it was.
  p = stop({ x: 1.3, z: -0.05 });
  assert.equal(p.z, -0.05);
  assert.equal(kept.length, 1);
  assert.match(kept[0], /in lava: kept at 1\.30,-0\.05/);
  // A body over the tip's edge stands on D's floor block, not on the lava's.
  const cell = supportingCell(at, { x: 1.5, y: 63, z: -0.2 });
  assert.deepEqual(cell ? [cell.x, cell.y, cell.z] : null, [1, 63, 0]);
  assert.equal(supportingCell(at, { x: 1.5, y: 63, z: -0.5 }), null, "its middle over the tip: nothing to stand on but lava");
});

test("7p: the only way into a cave passes lava: said, and what to do next", () => {
  const next = nextWords({ stoppedBecause: "no way into the cave: the way down to its mouth at -6688,-46,-10988 passes beside lava, and a cave's walk takes no step beside lava (a touch burns 15 s)", short: ["iron 8 of 12", "gold 3 of 5"], lavaWanted: false, wayBack: 0, entry: null, noIronPickaxe: false, goldOrDiamondSeen: false });
  assert.match(next, /^get iron 8 of 12, gold 3 of 5 as before, away from that lava/);
  assert.match(lavaWayWords(1), /^1 cell beside lava kept out of the way/);
  assert.match(lavaWayWords(12), /^12 cells beside lava/);
});

const BARE = { head: null, torso: null, legs: null, feet: null };
const view = (carried: Record<string, number>, more: Partial<GearView> = {}): GearView => ({ worn: { ...BARE }, offHand: null, carried, tableNear: false, free: 10, ...more });
const WATER = { x: 3, y: 63, z: 0 };

test("7p: the water bucket as early kit: after the iron pickaxe and the shield, the next 3 ingots; filled at water near", () => {
  // z1v-s8 at its death: a shield, an iron pickaxe, raw iron only: nothing to make (the ingots are the model's smelting).
  const run = { iron_pickaxe: 1, stone_sword: 1, raw_iron: 8, jungle_planks: 11, cobblestone: 69 };
  assert.equal(bucketPlan(view(run, { offHand: "shield" })).plan, null);
  // Three ingots smelted: a bucket made (a table from the planks), filled when water is near, else carried empty.
  const smelted = { ...run, iron_ingot: 3 };
  assert.deepEqual(bucketPlan(view(smelted, { offHand: "shield" })).plan, { make: true, fill: null });
  assert.deepEqual(bucketPlan(view(smelted, { offHand: "shield", waterNear: WATER })).plan, { make: true, fill: WATER });
  // The order: the iron pickaxe's 3 first, the shield's 1, then the bucket's 3.
  assert.match(bucketPlan(view({ stone_pickaxe: 1, iron_ingot: 6, oak_planks: 10 }, { offHand: "shield" })).why, /no iron pickaxe yet/);
  assert.match(bucketPlan(view({ iron_pickaxe: 1, iron_ingot: 3, oak_planks: 10 })).why, /no shield yet/);
  // 4 ingots and no shield: the shield first (7f's tier), the bucket of the 3 left in the next moment.
  const both = earlyGearPlan(view({ iron_pickaxe: 1, iron_ingot: 4, oak_planks: 12 }, { waterNear: WATER }));
  assert.ok(both.plan, both.why);
  assert.equal(both.plan.shield?.iron, 4);
  assert.equal(both.plan.bucket ?? null, null);
  const next = earlyGearPlan(view({ iron_pickaxe: 1, iron_ingot: 3, oak_planks: 6, crafting_table: 1 }, { offHand: "shield", waterNear: WATER }));
  assert.deepEqual(next.plan?.bucket, { make: true, fill: WATER });
  assert.match(next.why, /no water bucket, an iron pickaxe and a shield, 3 iron ingots, water at 3,63,0 near: a bucket made of 3 iron ingots and filled there/);
  // Three ingots and no shield: the shield takes one, two left: no bucket yet.
  const three = earlyGearPlan(view({ iron_pickaxe: 1, iron_ingot: 3, oak_planks: 12 }));
  assert.ok(three.plan?.shield);
  assert.equal(three.plan?.bucket ?? null, null);
  assert.match(three.why, /bucket|shield/);
  // A bucket of any kind carried: none made; an empty one filled at water near, or left as it is.
  assert.deepEqual(bucketPlan(view({ iron_pickaxe: 1, iron_ingot: 5, bucket: 1 }, { offHand: "shield", waterNear: WATER })).plan, { make: false, fill: WATER });
  assert.equal(bucketPlan(view({ iron_pickaxe: 1, iron_ingot: 5, bucket: 1 }, { offHand: "shield" })).plan, null);
  assert.equal(bucketPlan(view({ iron_pickaxe: 1, iron_ingot: 5, water_bucket: 1, bucket: 1 }, { offHand: "shield", waterNear: WATER })).plan, null, "the cast's second bucket stays empty");
  assert.equal(bucketPlan(view({ iron_pickaxe: 1, iron_ingot: 5, lava_bucket: 1 }, { offHand: "shield" })).plan, null);
  // No table near, none carried, no wood: not made.
  assert.match(bucketPlan(view({ iron_pickaxe: 1, iron_ingot: 3 }, { offHand: "shield" })).why, /no crafting table/);
  assert.deepEqual(bucketPlan(view({ iron_pickaxe: 1, iron_ingot: 3 }, { offHand: "shield", tableNear: true })).plan, { make: true, fill: null });
  // Room: the last 3 ingots free their slot; with more and no free slot, none.
  assert.ok(bucketPlan(view({ iron_pickaxe: 1, iron_ingot: 3, crafting_table: 1 }, { offHand: "shield", free: 0 })).plan);
  assert.match(bucketPlan(view({ iron_pickaxe: 1, iron_ingot: 5, crafting_table: 1 }, { offHand: "shield", free: 0 })).why, /no room/);
});

test("7p: the kept water bucket is the cast portal's water bucket: 12a, it is the whole cast's bucket, no iron kept for another", () => {
  const kit = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, shield: 3, flint_and_steel: 1, iron_pickaxe: 1 };
  assert.match(kitNeeds(kit).words.join(", "), /1 bucket \(3\)/);
  assert.doesNotMatch(kitNeeds({ ...kit, water_bucket: 1 }).words.join(", "), /bucket/);
  assert.doesNotMatch(kitNeeds({ ...kit, water_bucket: 1, bucket: 1 }).words.join(", "), /bucket/);
});

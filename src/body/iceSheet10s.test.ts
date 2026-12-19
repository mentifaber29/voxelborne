// Round 10s (docs/phases/10s.md): z10l-s6's drowning under the ice sheet of a frozen sea. The decisions, without a
// server: the steer into a door's cell over a bank's edge (intoCellKeys), the opening over a door and over the head under
// the ice (openingOverDoor, openingOverHead, the "opening" way of pocketWays), the rest's rule (restHeals) and the hold on
// the air reaction's limit (doorRestHold), on the run's own place (the fixture 10s-z10l-ice) and in plain worlds.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { airWays, openingAbove, openingOverHead, pocketWays } from "./airPocket";
import { waterFlow } from "./lavaFlow";
import { readSite, siteLookup } from "./testing/siteFixture";
import { boxInWaterBeside, doorAtHand, doorFreeMiddle, doorRestHold, intoCellKeys, noteLeftDoor, openingOverDoor, releaseDoorHold, restHeals } from "./underwater";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromProperties(name: string, props: Record<string, unknown>, biome: number): Block };
const data = require("minecraft-data")("1.21.11") as { itemsByName: Record<string, { id: number }> };
/* eslint-enable @typescript-eslint/no-require-imports */

const site = siteLookup(readSite("10s-z10l-ice")) as unknown as (p: Vec3) => Block | null;
/** The run's door (its lower cell), on the sand bank at y 58, the ice at 62, flowing water on the ice at 63. */
const RUN_DOOR = new Vec3(118, 59, -20908);

const cache = new Map<string, Block>();
function make(name: string): Block {
  let b = cache.get(name);
  if (!b) {
    b = BlockFor.fromProperties(name, name === "water" ? { level: 0 } : {}, 0);
    cache.set(name, b);
  }
  return b;
}

/** A basin: stone at y 0 and below, water from 1 to `top - 1`, `roof` at `top` (and `thick` more rows of it), air above. */
function sheet(top: number, roof = "ice", thick = 1): (p: Vec3) => Block | null {
  return (p: Vec3) => {
    const at = (name: string): Block => Object.assign(Object.create(Object.getPrototypeOf(make(name))), make(name), { position: p.clone() }) as Block;
    if (p.y <= 0) return at("stone");
    if (p.y < top) return at("water");
    if (p.y < top + thick) return at(roof);
    return at("air");
  };
}

function floating(world: (p: Vec3) => Block | null, at: Vec3, tools: string[], oxygen = 10): Bot {
  const items = tools.map((name) => ({ name, type: data.itemsByName[name].id, count: 1 }));
  return { oxygenLevel: oxygen, entity: { position: at, velocity: new Vec3(0, 0, 0), onGround: false, effects: {} }, inventory: { items: () => items }, blockAt: world } as unknown as Bot;
}

test("the steer into the run's door cell from where its hurts came: floating 0.1 under the sand bank's top, up over the edge (the old rule held no jump there)", () => {
  // z10l-s6 at 85.47 min: (117.7, 58.9, -20907.5), 3 s in one place, the door spot (118, 59, -20908) over the bank beside.
  const keys = intoCellKeys({ x: 117.7, y: 58.9, z: -20907.5 }, RUN_DOOR, false);
  assert.deepEqual(keys, { forward: true, jump: true, sneak: false });
  // The old rule: jump only 0.1 or more under the floor (58.9 < 58.9 false): the box hovered against the bank's side.
  assert.equal(58.9 < RUN_DOOR.y - 0.1, false);
  // Just over the edge's top, still outside: on up to 0.2 over it; then over the cell, no jump.
  assert.equal(intoCellKeys({ x: 117.7, y: 59.1, z: -20907.5 }, RUN_DOOR, false).jump, true);
  assert.equal(intoCellKeys({ x: 117.7, y: 59.25, z: -20907.5 }, RUN_DOOR, false).jump, false);
  assert.deepEqual(intoCellKeys({ x: 118.3, y: 59.25, z: -20907.5 }, RUN_DOOR, false), { forward: true, jump: false, sneak: false });
});

test("the steer into a cell keeps its old keys elsewhere: a step across on the floor, deep under the cell, high over it, at its middle", () => {
  const cell = new Vec3(10, 5, 10);
  // Standing level with the cell's floor beside it: a step across, no jump.
  assert.deepEqual(intoCellKeys({ x: 9.2, y: 5, z: 10.5 }, cell, true), { forward: true, jump: false, sneak: false });
  // A block or more under its floor: jump (as before).
  assert.equal(intoCellKeys({ x: 9.2, y: 3.7, z: 10.5 }, cell, false).jump, true);
  assert.equal(intoCellKeys({ x: 10.5, y: 4.7, z: 10.5 }, cell, false).jump, true);
  // Floating high over it: down by sneaking, no jump.
  assert.deepEqual(intoCellKeys({ x: 9.2, y: 6.5, z: 10.5 }, cell, false), { forward: true, jump: false, sneak: true });
  // At its middle on its floor: nothing.
  assert.deepEqual(intoCellKeys({ x: 10.5, y: 5, z: 10.45 }, cell, true), { forward: false, jump: false, sneak: false });
  // On its floor's edge (the 6w ledge): forward on, no sneak.
  assert.deepEqual(intoCellKeys({ x: 10.5, y: 5.5, z: 9.75 }, cell, true), { forward: true, jump: false, sneak: false });
});

test("over the run's door: the ice at (118, 62, -20908) is the opening (the water over the door open to the air through the flowing water on the ice)", () => {
  const at = openingOverDoor(site, RUN_DOOR);
  assert.ok(at, "an opening");
  assert.deepEqual([at.x, at.y, at.z], [118, 62, -20908]);
  assert.equal(site(at)?.name, "ice");
  // In the iceberg beside the channel, its packed ice over water over more packed ice: none there.
  assert.equal(openingOverDoor(site, new Vec3(115, 57, -20908)), null);
});

test("an opening over a door only through one block to the air: a roof two thick, a falling block, water to the top give none", () => {
  const door = new Vec3(0, 1, 0);
  // Water in 1 to 5 over the door's cells (1, 2): the ice at 6, air over it.
  assert.deepEqual(openingOverDoor(sheet(6), door)?.toArray(), [0, 6, 0]);
  // Out of reach: the roof more than 5 over the door's lower cell.
  assert.equal(openingOverDoor(sheet(8), door), null);
  assert.equal(openingOverDoor(sheet(6, "stone", 2), door), null);
  assert.equal(openingOverDoor(sheet(6, "sand"), door), null);
  assert.equal(openingOverDoor(sheet(6, "bedrock"), door), null);
  assert.deepEqual(openingOverDoor(sheet(6, "packed_ice"), door)?.toArray(), [0, 6, 0]);
});

test("under a sheet of ice over deep water, floating with no floor near: the opening over the head is a way, with an iron pickaxe about 3.5 s; by hand none within the air", () => {
  const world = sheet(9);
  const at = new Vec3(0.5, 6.2, 0.5);
  assert.deepEqual(openingOverHead(world, at)?.toArray(), [0, 9, 0]);
  const iron = pocketWays(floating(world, at, ["iron_pickaxe"]));
  const opening = iron.find((w) => w.kind === "opening");
  assert.ok(opening && opening.kind === "opening", JSON.stringify(iron));
  assert.equal(opening.tool, "iron_pickaxe");
  assert.ok(opening.seconds > 3 && opening.seconds < 4.5, `${opening.seconds}`);
  assert.ok(airWays(floating(world, at, ["iron_pickaxe"])).some((w) => w.kind === "opening"));
  // By hand: 18.75 s of dig floating with the eyes in water, past the full air: not offered.
  const hand = pocketWays(floating(world, at, [])).find((w) => w.kind === "opening");
  assert.ok(hand && hand.seconds > 15, JSON.stringify(hand));
  assert.ok(!airWays(floating(world, at, [])).some((w) => w.kind === "opening"));
  // A roof two thick, or the water open over the head: none.
  assert.equal(openingOverHead(sheet(9, "stone", 2), at), null);
  assert.equal(pocketWays(floating(sheet(9, "air"), at, ["iron_pickaxe"])).some((w) => w.kind === "opening"), false);
});

test("the opening way only floating with no floor near: standing on the floor the ceiling pocket's ways are as before", () => {
  const world = sheet(4);
  const bot = { oxygenLevel: 10, entity: { position: new Vec3(0.5, 1, 0.5), velocity: new Vec3(0, 0, 0), onGround: true, effects: {} }, inventory: { items: () => [{ name: "iron_pickaxe", type: data.itemsByName.iron_pickaxe.id, count: 1 }] }, blockAt: world } as unknown as Bot;
  assert.ok(!pocketWays(bot).some((w) => w.kind === "opening"));
});

test("the rest in a door heals only with the bar at 18 or food carried, and only below full health", () => {
  assert.equal(restHeals(7.3, 17, true), true);
  assert.equal(restHeals(7.3, 19, false), true);
  assert.equal(restHeals(7.3, 17, false), false);
  assert.equal(restHeals(20, 20, true), false);
});

test("the hold on the air reaction's limit is none until a door's rest sets it, and ends when released", () => {
  const bot = {} as Bot;
  assert.equal(doorRestHold(bot), 0);
  releaseDoorHold(bot);
  assert.equal(doorRestHold(bot), 0);
});

/** The site with the run's door standing at RUN_DOOR (facing west, the panel on its cell's east edge), as the fixture has it. */
function botAtSite(at: Vec3, oxygen: number, doors: number): Bot {
  const items = doors > 0 ? [{ name: "spruce_door", type: data.itemsByName.spruce_door.id, count: doors }] : [];
  return { oxygenLevel: oxygen, entity: { position: at, velocity: new Vec3(0, 0, 0), onGround: false, effects: {} }, inventory: { items: () => items }, blockAt: site } as unknown as Bot;
}

test("in the run's door: its free middle is clear of the panel and of the channel's water; where the line's drill stood (x 118.29) the box reached the water and drifted out", () => {
  const door = site(RUN_DOOR) as unknown as { name: string; getProperties: () => Record<string, unknown> };
  assert.equal(door.name, "spruce_door");
  assert.equal(door.getProperties().facing, "west");
  const middle = doorFreeMiddle(RUN_DOOR, "west");
  assert.deepEqual([middle.x, middle.z], [118 + 13 / 32, -20908 + 0.5]);
  // The box 0.6 wide at the free middle: x 118.106 to 118.706, inside the cell west of the panel (from 118.8125).
  assert.ok(middle.x + 0.3 < 118 + 13 / 16 && middle.x - 0.3 > 118);
  assert.equal(boxInWaterBeside(site, { x: middle.x, y: 59, z: middle.z }), false);
  // The line's entry drill: swimInto's stop at x 118.29 (across under 0.25), the box at x 117.99: in the channel's water.
  assert.equal(boxInWaterBeside(site, { x: 118.29, y: 59, z: -20907.5 }), true);
  assert.deepEqual(doorFreeMiddle({ x: 4, y: 0, z: 7 }, "north"), { x: 4.5, z: 7 + 13 / 32 });
  assert.deepEqual(doorFreeMiddle({ x: 4, y: 0, z: 7 }, "east"), { x: 4 + 19 / 32, z: 7.5 });
  assert.deepEqual(doorFreeMiddle({ x: 4, y: 0, z: 7 }, "south"), { x: 4.5, z: 7 + 19 / 32 });
});

test("a door at hand with the air low: one carried with its spot beside (the run's second reaction's place, air 0), or one left standing beside; not with air left, nor with none", () => {
  const where = new Vec3(117.7, 58.3, -20907.5);
  assert.equal(doorAtHand(botAtSite(where, 0, 2)), true);
  assert.equal(doorAtHand(botAtSite(where, 6, 2)), true);
  // Over the reflex's usual start (with doors under a ceiling it starts at 8): the quick swims first, as before.
  assert.equal(doorAtHand(botAtSite(where, 7, 2)), false);
  assert.equal(doorAtHand(botAtSite(where, 0, 0)), false);
  const left = botAtSite(where, 0, 0);
  noteLeftDoor(left, RUN_DOOR);
  assert.equal(doorAtHand(left), true);
  // Out in the channel far under the spot (no floor within 1.5): none carried counts.
  assert.equal(doorAtHand(botAtSite(new Vec3(117.5, 54.2, -20907.5), 0, 2)), false);
});

test("from a door on the floor 8 under the ice (the plain drill): the ice over the column is the opening from below, read from just under it", () => {
  const world = sheet(9);
  assert.deepEqual(openingAbove(world, new Vec3(0.5, 1, 0.5))?.toArray(), [0, 9, 0]);
  assert.equal(openingAbove(sheet(9, "stone", 2), new Vec3(0.5, 1, 0.5)), null);
  assert.equal(openingAbove(sheet(9, "air"), new Vec3(0.5, 1, 0.5)), null);
  // Further up than it looks (10 cells over the eyes): none.
  assert.equal(openingAbove(sheet(14), new Vec3(0.5, 1, 0.5)), null);
});

test("the client's push of the water in the channel beside the door: west, toward the iceberg's block with water under it (the cause of the drift out of the door)", () => {
  // prismarine-physics' getFlow (lavaFlow.ts waterFlow mirrors it): a solid block beside a water cell with water under it
  // counts as a drop; the channel's cell (117, 60, -20908) beside the packed ice at (116, 60, -20908), over the water at
  // (116, 59, -20908).
  const flow = waterFlow(site as never, new Vec3(117, 60, -20908));
  assert.deepEqual([flow.x, flow.y, flow.z], [-1, 0, 0]);
  // Inside the door's cell the water is gone: no push on a box that stays in it.
  assert.deepEqual(waterFlow(site as never, RUN_DOOR).toArray(), [0, 0, 0]);
});

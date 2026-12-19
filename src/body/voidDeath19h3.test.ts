// Round 19h3 (docs/phases/19h3.md), the owner's word (2026-12-04, on 19h2's open point 1): in the End with none
// of the means against the crystals (crystalBook.ts deathAllowed: a pillar open, no pickaxe nor one to be made, fewer than a
// tower's blocks, no arrows with a bow) the void is let through, and nowhere else: the decision (voidDeath.ts), the lava
// guard's ways (lavaGuard.ts FallRule.voidAllowed, a push's too), the dig of the block over the void (floorDig.ts voidOk),
// and the walk's step hold (nav.ts keepStepsOnTheirLanding, stepEndsInVoid). On synthetic places without a server, the body's
// own physics (testing/jumpLab.ts).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { crystalsLineKnobs, endMeansOf, noteEndReset } from "./crystalBook";
import { floorDigRefusal, floorFallRefused, underFeet, type FloorRead } from "./floorDig";
import { installLavaGuard, kindsOf, pushBrake, stateLookup, type FallRule } from "./lavaGuard";
import { holdTheDriftAtEdges, keepStepsOnTheirLanding, stepEndsInVoid } from "./nav";
import { labBot, labWorld, type PhysicsBot } from "./testing/jumpLab";
import { voidAllowed, voidAllowedEvery, voidAllowedIn, voidDeathKnobs, voidUnder } from "./voidDeath";

const V = (x: number, y: number, z: number): Vec3 => new Vec3(x, y, z);

/** z19a-s1's inventory at 424.1 min (19h2's kit): no pickaxe and none to make, no pillar block, 18 arrows and no bow. */
const Z19A: Record<string, number> = { stick: 34, iron_door: 24, torch: 23, arrow: 18, gravel: 12, warped_roots: 10, feather: 9, string: 6, warped_nylium: 5, oak_door: 4, jungle_door: 3, leather: 2, nether_brick_fence: 2, ender_eye: 1, flint_and_steel: 1, furnace: 1, golden_helmet: 1, iron_bars: 1, iron_boots: 1, iron_chestplate: 1, iron_helmet: 1, iron_ingot: 1, iron_leggings: 1, jungle_boat: 1, shield: 1, stone_sword: 1, warped_fungus: 1, water_bucket: 1, white_dye: 1 };

function withKnobs<T>(set: () => void, f: () => T): T {
  const before = { ...voidDeathKnobs };
  const death = crystalsLineKnobs.noMeansDeath;
  set();
  try {
    return f();
  } finally {
    Object.assign(voidDeathKnobs, before);
    crystalsLineKnobs.noMeansDeath = death;
  }
}

const items = (kit: Record<string, number>): Array<{ name: string; count: number }> => Object.entries(kit).map(([name, count]) => ({ name, count }));

test("19h3 voidAllowedIn: z19a-s1's kit in the End with a pillar open lets the void through; each means alone, out of the End, every pillar cleared or a knob off holds it", () => {
  const none = endMeansOf(Z19A);
  assert.equal(voidAllowedIn("minecraft:the_end", 6, none), true);
  assert.equal(voidAllowedIn("the_end", 1, none), true);
  assert.equal(voidAllowedIn("minecraft:overworld", 6, none), false, "the overworld");
  assert.equal(voidAllowedIn("minecraft:the_nether", 6, none), false, "the Nether");
  assert.equal(voidAllowedIn(undefined, 6, none), false, "no world known");
  assert.equal(voidAllowedIn("minecraft:the_end", 0, none), false, "every pillar cleared: the dragon fight is open");
  const means: Array<[string, Record<string, number>]> = [
    ["a bow", { bow: 1 }],
    ["a crossbow", { crossbow: 1 }],
    ["a stone pickaxe", { stone_pickaxe: 1 }],
    ["a pickaxe to make of 3 cobblestone", { cobblestone: 3, crafting_table: 1 }],
    ["a pickaxe to make of 2 more iron at a table", { iron_ingot: 2, crafting_table: 1 }],
    ["16 end stone", { end_stone: 16 }],
    ["a bow to make with a table", { crafting_table: 1 }]
  ];
  for (const [what, extra] of means) {
    const kit = { ...Z19A };
    for (const [k, n] of Object.entries(extra)) kit[k] = (kit[k] ?? 0) + n;
    assert.equal(voidAllowedIn("minecraft:the_end", 6, endMeansOf(kit)), false, what);
  }
  assert.equal(voidAllowedIn("minecraft:the_end", 6, endMeansOf({ ...Z19A, end_stone: 15 })), true, "15 blocks are no tower");
  withKnobs(() => (voidDeathKnobs.on = false), () => assert.equal(voidAllowedIn("minecraft:the_end", 6, none), false, "19h3's knob off"));
  withKnobs(() => (crystalsLineKnobs.noMeansDeath = false), () => assert.equal(voidAllowedIn("minecraft:the_end", 6, none), false, "19h2's knob off: no death allowed, no void"));
});

test("19h3 voidAllowed(bot): the world now, the crystal book's open pillars as they stand, the inventory now", () => {
  let kit = Z19A;
  const bot = Object.assign(new EventEmitter(), { game: { dimension: "minecraft:the_end", minY: 0 }, inventory: { items: () => items(kit), slots: [] }, entity: { position: V(9.5, 14, 0.5) }, entities: {} });
  const b = bot as never;
  noteEndReset(b, true);
  assert.equal(voidAllowed(b), true, "every pillar open, none of the means");
  kit = { ...Z19A, bow: 1 };
  assert.equal(voidAllowed(b), false, "a bow picked up: held again");
  kit = Z19A;
  noteEndReset(b, false);
  assert.equal(voidAllowed(b), false, "every crystal gone: the dragon fight is open");
  noteEndReset(b, true);
  bot.game.dimension = "minecraft:overworld";
  assert.equal(voidAllowed(b), false, "the overworld");
  bot.game.dimension = "minecraft:the_end";
  withKnobs(() => (voidDeathKnobs.on = false), () => assert.equal(voidAllowed(b), false, "the knob off"));
  assert.equal(voidAllowed(b), true);
});

/** A column at x 0, z 0: `cells` by y (else air); null (unloaded) below `unloadedBelow`. */
function column(cells: Record<number, string>, unloadedBelow = -Infinity): FloorRead {
  return (p) => {
    if (p.x !== 0 || p.z !== 0) return { name: "air", full: false };
    if (p.y < unloadedBelow) return null;
    const name = cells[p.y] ?? "air";
    return { name, full: !["air", "water", "lava"].includes(name) };
  };
}

test("19h3 voidUnder: open to the world's floor; a block, lava, water or an unloaded cell on the way: no", () => {
  assert.equal(voidUnder(column({ 13: "end_stone" }), { x: 0, y: 13, z: 0 }, 0), true);
  assert.equal(voidUnder(column({ 13: "end_stone", 2: "end_stone" }), { x: 0, y: 13, z: 0 }, 0), false, "a block 11 down");
  assert.equal(voidUnder(column({ 13: "end_stone", 5: "lava" }), { x: 0, y: 13, z: 0 }, 0), false, "lava");
  assert.equal(voidUnder(column({ 13: "end_stone", 5: "water" }), { x: 0, y: 13, z: 0 }, 0), false, "water");
  assert.equal(voidUnder(column({ 13: "end_stone" }, 6), { x: 0, y: 13, z: 0 }, 0), false, "unloaded");
});

test("19h3 floorDig: the block over the void dug with voidOk (z19a-s1's end stone at (9, 13, 0) under its feet); lava, ground, water and unloaded under it refused as before", () => {
  const feet = { x: 0.5, y: 14, z: 0.5 };
  const block = { x: 0, y: 13, z: 0 };
  const read = column({ 13: "end_stone" });
  assert.match(floorDigRefusal(feet, block, "end_stone", read, 0) ?? "", /^end_stone at \(0, 13, 0\) holds the bot up, with the void under it: not dug from on top of it$/);
  assert.equal(floorDigRefusal(feet, block, "end_stone", read, 0, true), null, "the void let through");
  assert.match(floorDigRefusal(feet, block, "end_stone", column({ 13: "end_stone", 5: "lava" }), 0, true) ?? "", /lava 7 under it/);
  assert.match(floorDigRefusal(feet, block, "end_stone", column({ 13: "end_stone", 3: "end_stone" }), 0, true) ?? "", /a fall of 10/);
  assert.match(floorDigRefusal(feet, block, "end_stone", column({ 13: "end_stone", 3: "water" }), 0, true) ?? "", /water at their bottom/);
  assert.match(floorDigRefusal(feet, block, "end_stone", column({ 13: "end_stone" }, 6), 0, true) ?? "", /no ground known under it/);
  const u = underFeet(feet, block, read, 0);
  assert.equal(u?.into, "void");
  assert.equal(floorFallRefused(u!), true);
  assert.equal(floorFallRefused(u!, true, true), false);
});

/** An island of end stone at y 50, 7 by 7, the End's floor at 0; `under`: what lies under its east rim. */
function island(under: "void" | "ledge" | "lava") {
  const { world, fill } = labWorld();
  fill(V(-3, 50, -3), V(3, 50, 3), "end_stone");
  if (under === "ledge") fill(V(4, 20, -3), V(12, 20, 3), "end_stone");
  if (under === "lava") fill(V(4, 20, -3), V(12, 20, 3), "lava");
  return world;
}

/**
 * A walk east off the island's rim (a program's keys, a reaction's walk) with `kit` carried and every pillar open, the guard
 * as nav.ts installs it (voidAllowedEvery) and (with `stepHold`) the walk's step hold on; `on` 19h3's knob (off: the line).
 */
function walkOff(under: "void" | "ledge" | "lava", on: boolean, kit: Record<string, number>, stepHold: boolean): { end: Vec3; low: number; said: string[] } {
  const bot = labBot(island(under) as never, V(0.5, 51, 0.5), -Math.PI / 2, { game: { dimension: "minecraft:the_end", minY: 0 }, inventory: { slots: [], items: () => items(kit) } });
  noteEndReset(bot, true);
  const knob = voidDeathKnobs.on;
  voidDeathKnobs.on = on;
  try {
    return walkOn(bot, stepHold);
  } finally {
    voidDeathKnobs.on = knob;
  }
}

function walkOn(bot: PhysicsBot, stepHold: boolean): { end: Vec3; low: number; said: string[] } {
  const g = installLavaGuard(bot, { hookEmit: false, voidAllowed: voidAllowedEvery(bot) });
  const drift = holdTheDriftAtEdges(bot);
  const hold = keepStepsOnTheirLanding(bot, () => 4, () => drift.holding());
  const said: string[] = [];
  bot.on("lava_guard" as never, ((w: string) => said.push(`guard: ${w}`)) as never);
  bot.on("step_held" as never, ((w: string) => said.push(`step: ${w}`)) as never);
  let low = Infinity;
  for (let i = 0; i < 100; i++) {
    bot.tick();
    bot.entity.yaw = -Math.PI / 2;
    bot.setControlState("forward", true);
    bot.setControlState("sprint", true);
    if (stepHold) {
      hold();
      drift();
    }
    g.settle();
    low = Math.min(low, bot.entity.position.y);
  }
  return { end: bot.entity.position.clone(), low, said };
}

test("19h3 the guard: a walk off the island's rim in the End held as before (11j); let through into the void where it is allowed; a means carried, a fall onto ground that kills and lava stay held", () => {
  const line = walkOff("void", false, Z19A, false);
  assert.equal(line.end.y, 51, "held at the rim");
  assert.match(line.said[0] ?? "", /would fall into the void at/);
  const fix = walkOff("void", true, Z19A, false);
  assert.ok(fix.low < 0, `into the void: ${fix.low}`);
  assert.deepEqual(fix.said, [], "no word of a stop");
  const bow = walkOff("void", true, { ...Z19A, bow: 1 }, false);
  assert.equal(bow.end.y, 51, "a bow carried: held");
  assert.match(bow.said[0] ?? "", /would fall into the void at/);
  const ledge = walkOff("ledge", true, Z19A, false);
  assert.equal(ledge.end.y, 51, "a fall of 30 onto end stone kills at 20: held");
  assert.match(ledge.said[0] ?? "", /would fall 30[.]\d to its death at/);
  const lava = walkOff("lava", true, Z19A, false);
  assert.equal(lava.end.y, 51, "lava under it: held");
  assert.match(lava.said[0] ?? "", /would touch the lava at/);
});

test("19h3 the walk's step hold (6b): a step off the rim into the void held as before; let go where the void is allowed (stepEndsInVoid), never with a means carried or its knob off; a ledge under the rim held as before", () => {
  const pick = { ...Z19A, stone_pickaxe: 1 };
  const line = walkOff("void", false, Z19A, true);
  assert.equal(line.end.y, 51);
  assert.match(line.said[0] ?? "", /^step: .*the step would miss its landing; keys let go$/);
  const fix = walkOff("void", true, Z19A, true);
  assert.ok(fix.low < 0, `into the void: ${fix.low}`);
  assert.deepEqual(fix.said, []);
  const withPick = walkOff("void", true, pick, true);
  assert.equal(withPick.end.y, 51, "a pickaxe carried: held");
  assert.match(withPick.said[0] ?? "", /^step: .*the step would miss its landing; keys let go$/);
  withKnobs(() => (voidDeathKnobs.stepHold = false), () => {
    const off = walkOff("void", true, Z19A, true);
    assert.equal(off.end.y, 51, "the step hold's knob off: held there");
  });
  const ledge = walkOff("ledge", true, Z19A, true);
  assert.equal(ledge.end.y, 51, "a ledge 30 down: held");
  // stepEndsInVoid on its own: off the rim, the void; onto a ledge 6 down, not.
  const bot = labBot(island("void") as never, V(3.2, 51, 0.5), -Math.PI / 2, { game: { dimension: "minecraft:the_end", minY: 0 } });
  assert.equal(stepEndsInVoid(bot, { forward: true, sprint: true }), true);
  const { world, fill } = labWorld();
  fill(V(-3, 50, -3), V(3, 50, 3), "end_stone");
  fill(V(4, 44, -3), V(12, 44, 3), "end_stone");
  const onLedge = labBot(world as never, V(3.2, 51, 0.5), -Math.PI / 2, { game: { dimension: "minecraft:the_end", minY: 0 } });
  assert.equal(stepEndsInVoid(onLedge, { forward: true, sprint: true }), false);
});

test("19h3 a push toward the void (the dragon's wings, a blow): braked as before (12i); not where the void is allowed", () => {
  const rule: FallRule = { health: 20, reduction: 0, minY: 0, fallen: 0 };
  const push = (r: FallRule): ReturnType<typeof pushBrake> => {
    // Lifted 0.1 and carried east at 0.3 a tick 1.2 from the rim: the keys against it (back) keep it on the island.
    const bot: PhysicsBot = labBot(island("void") as never, V(2.8, 51.1, 0.5), -Math.PI / 2, { game: { dimension: "minecraft:the_end", minY: 0 } });
    bot.entity.velocity = V(0.3, 0.2, 0);
    bot.entity.onGround = false;
    const none = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };
    return pushBrake(bot, bot.physics as never, stateLookup(bot), kindsOf(bot.registry), none, r);
  };
  const line = push(rule);
  assert.ok(line, "the line brakes the push");
  assert.equal(line!.touch.harm, "void");
  assert.equal(push({ ...rule, voidAllowed: true }), null, "allowed: no brake, the push carries it off");
});

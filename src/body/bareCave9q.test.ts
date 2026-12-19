// Round 9q: the bot in a cave as the walk guard reads it (bareCave.ts inCaveAt), on the place of z9n-s1's trap (the fixture
// 9q-z9n-cave: a lake in a flooded dripstone cave under a mountain's overhang, its east part under the open sky) and on
// built worlds; the guard's judge of the stages of a walk out (nav.ts STAGE_PLAN) and of the pick-up of a near drop in the
// cave (DROP_NEAR). The line read the feet's cell alone: the corner, the hole and the cave's water were outside a cave,
// so every way out of them was "an entry".
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { DROP_NEAR, caveCellTest, caveWalkVeto, inCaveAt } from "./bareCave";
import { PICK_UP_DROP } from "./blocks";
import { Mutex } from "./context";
import { STAGE_PLAN, walkVetoOf, withWalkVeto } from "./nav";
import { whileSafe } from "./tidy";
import { cavernLookup, LEDGE, POCKET } from "./testing/cavern8u";
import { readSite, siteLookup } from "./testing/siteFixture";
import { siteBot, siteWorld } from "./testing/siteWorld";

const fixture = readSite("9q-z9n-cave");
const look = siteLookup(fixture);
const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => look(new Vec3(x, y, z));
const isCave = caveCellTest(lookup);
const at = (p: { x: number; y: number; z: number }): boolean => inCaveAt(isCave, lookup, p.x, p.y, p.z);
/** 8u's reading: the feet's cell alone. */
const feetOnly = (p: { x: number; y: number; z: number }): boolean => isCave(Math.floor(p.x), Math.floor(p.y + 0.05), Math.floor(p.z));

/** The run's spots (minutes of z9n-s1). */
const CORNER = { x: 6268.4, y: 63, z: 1539.5 }; // 9.03 to 10: on dripstone among pointed dripstone, water on three sides
const HOLE = { x: 6267.3, y: 58.6, z: 1531.3 }; // 7.47: afloat in the hole it dug in the cave's floor
const SWIM = { x: 6270.3, y: 61.4, z: 1538.3 }; // 8.99: in the cave's water by the corner
const SHORE = { x: 6267.5, y: 61, z: 1532.5 }; // 5.46: on the cave's floor
const LAKE = { x: 6273.2, y: 61.9, z: 1518.4 }; // 4.35: in the lake's open-sky part
const SURFACE = { x: 6278.5, y: 69, z: 1519.5 }; // the run's goTo target of 7.53, on the grass
const BANK = { x: 6272.5, y: 64, z: 1517.5 }; // the open-sky bank north of the lake

test("inCaveAt on z9n-s1's place: the corner, the hole and the cave's water are in the cave; the open-sky lake, the bank and the surface are not", () => {
  // The line's reading: outside a cave in the corner (8 of the 26 round it open), afloat and in the water.
  assert.equal(feetOnly(CORNER), false);
  assert.equal(feetOnly(HOLE), false);
  assert.equal(feetOnly(SWIM), false);
  assert.equal(feetOnly(SHORE), true, "on the cave's floor the line read it in");
  for (const [name, p] of Object.entries({ CORNER, HOLE, SWIM, SHORE })) assert.equal(at(p), true, `${name} in the cave`);
  // Sunk in the hole (its head in the hole's cramped top, under the cave's floor): the cells over the water are the cave's.
  assert.equal(at({ ...HOLE, y: 57.4 }), true, "sunk in its hole");
  assert.equal(feetOnly({ ...HOLE, y: 57.4 }), false);
  for (const [name, p] of Object.entries({ LAKE, SURFACE, BANK })) assert.equal(at(p), false, `${name} outside`);
  // The corner's own cell is no cave cell, its head's is: what the run's refusals named as the cave was beside it.
  assert.equal(isCave(6268, 63, 1539), false);
  assert.equal(isCave(6268, 64, 1539), true);
  assert.equal(isCave(6268, 63, 1538), true, "9.27's and 9.34's 'goes into an open cave at (6268, 63, 1538)'");
  assert.equal(isCave(6269, 64, 1538), true, "9.03's 'goes into an open cave at (6269, 64, 1538)'");
});

test("inCaveAt on 8u's cavern: the pocket of its own by the cavern stays outside, the ledge over it is in", () => {
  const cavern = caveCellTest(cavernLookup());
  const lk = cavernLookup();
  assert.equal(inCaveAt(cavern, lk, POCKET.x, POCKET.y, POCKET.z), false);
  assert.equal(inCaveAt(cavern, lk, LEDGE.x, LEDGE.y, LEDGE.z), true);
});

/** A built world: stone, and the open cells `air` says, water where `water` says. */
function built(air: (x: number, y: number, z: number) => boolean, water: (x: number, y: number, z: number) => boolean = () => false) {
  const AIR = { name: "air", boundingBox: "empty" };
  const WATER = { name: "water", boundingBox: "empty" };
  const STONE = { name: "stone", boundingBox: "block" };
  return (x: number, y: number, z: number) => (water(x, y, z) ? WATER : air(x, y, z) ? AIR : STONE);
}

test("inCaveAt on built worlds: deep in a cave's lake in; a pond under the open sky, a flooded shaft of its own and a tunnel by a cave out", () => {
  // A cavern (radius 9 round y 30) flooded below y 30: the bot on the lake's bed at y 23, all its body in water.
  const flooded = built((x, y, z) => Math.hypot(x, y - 30, z) <= 9 && y > 30, (x, y, z) => Math.hypot(x, y - 30, z) <= 9 && y <= 30);
  const fCave = caveCellTest(flooded);
  assert.equal(inCaveAt(fCave, flooded, 0.5, 26, 0.5), true, "under 4 of water, the cave's air over it");
  assert.equal(inCaveAt(fCave, flooded, 0.5, 30.4, 0.5), true, "afloat at the top");
  // Too deep: more than CAVE_SPAN of water over the head.
  assert.equal(inCaveAt(fCave, flooded, 0.5, 21, 0.5), false, "10 of water over the head: not read up to the cave");
  // A pond under the open sky at y 62 (a hill's world, the air from y 63 up).
  const pond = built((x, y) => y >= 63, (x, y, z) => y >= 58 && y <= 62 && Math.abs(x) <= 4 && Math.abs(z) <= 4);
  const pCave = caveCellTest(pond);
  assert.equal(inCaveAt(pCave, pond, 0.5, 60, 0.5), false);
  assert.equal(inCaveAt(pCave, pond, 0.5, 61.6, 0.5), false);
  // Its own flooded shaft (1 wide, water from y 20 to 29, open above to y 35) beside a corridor (5 wide, 4 high) at y 30.
  const shaft = built(
    (x, y, z) => (x === 0 && z === 0 && y >= 30 && y <= 35) || (z >= 3 && z <= 7 && y >= 30 && y <= 33 && Math.abs(x) <= 30),
    (x, y, z) => x === 0 && z === 0 && y >= 20 && y <= 29
  );
  const sCave = caveCellTest(shaft);
  assert.equal(sCave(0, 31, 5), true, "the corridor is a cave");
  assert.equal(inCaveAt(sCave, shaft, 0.5, 22, 0.5), false, "in its own shaft's water");
  assert.equal(inCaveAt(sCave, shaft, 0.5, 30, 0.5), false, "on its shaft's top, the corridor 3 off");
  // A 1x2 tunnel of its own ending one block short of the corridor (a wall between).
  const tunnel = built((x, y, z) => (z >= 3 && z <= 7 && y >= 30 && y <= 33 && Math.abs(x) <= 30) || (x === 0 && y >= 30 && y <= 31 && z >= -10 && z <= 1));
  const tCave = caveCellTest(tunnel);
  assert.equal(inCaveAt(tCave, tunnel, 0.5, 30, 1.5), false);
});

/** The fixture as the client's world; outside its box stone (air over y 180). */
const world = siteWorld(fixture, (_x, y) => (y > 180 ? "minecraft:air" : "minecraft:stone"));

/** A bot at `p` with z9n-s1's kit at 9.0: no armour, no shield, no food, a stone sword and two pickaxes. */
function trapBot(p: { x: number; y: number; z: number }): Bot {
  const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
  slots[36] = { name: "stone_pickaxe", count: 1 };
  slots[37] = { name: "stone_sword", count: 1 };
  slots[38] = { name: "wooden_pickaxe", count: 1 };
  slots[39] = { name: "birch_planks", count: 8 };
  slots[40] = { name: "oak_log", count: 7 };
  const bot = siteBot(world, new Vec3(p.x, p.y, p.z)) as unknown as Record<string, unknown>;
  Object.assign(bot, {
    health: 16,
    food: 17,
    emit: () => true,
    inventory: { slots, items: () => slots.slice(9).filter((s): s is { name: string; count: number } => !!s), inventoryStart: 9, inventoryEnd: 45 }
  });
  return bot as unknown as Bot;
}

const cells = (...c: Array<[number, number, number]>): Array<{ x: number; y: number; z: number }> => c.map(([x, y, z]) => ({ x, y, z }));

test("the guard from the corner: a way out to the surface across the cave passes; a walk that ends in the cave is refused", () => {
  const veto = caveWalkVeto(trapBot(CORNER));
  // The run's 9.03 way began through (6269, 64, 1538): east over the water to the open sky and up the bank.
  const out = cells([6268, 63, 1539], [6269, 64, 1538], [6270, 63, 1538], [6272, 62, 1537], [6274, 62, 1534], [6276, 62, 1528], [6278, 63, 1522], [6278, 69, 1519]);
  assert.equal(isCave(6278, 69, 1519), false);
  assert.equal(veto(out, "success", "goTo (6278, 69, 1519)"), null);
  // 9.34's goTo to a place in the cave 4 off: refused, now as an end in the cave it is in.
  const within = veto(cells([6268, 63, 1539], [6268, 63, 1538], [6268, 62, 1537], [6268, 61, 1536]), "success", "goTo (6268.4, 61, 1535.8)");
  assert.ok(within);
  assert.equal(within.code, "missing_kit");
  assert.match(within.message, /ends in the open cave you are in, at \(6268, 61, 1536\)/);
});

test("the guard: its own dig's drop by where it stands is picked up in the cave it is in, at its feet's level or one below; deeper, far, another item or from outside not", () => {
  // At the feet's level, 2.3 off (a stone at (6269, 63, 1537) dug from the corner), and one below.
  const level = cells([6268, 63, 1539], [6268, 63, 1538], [6269, 63, 1537]);
  assert.equal(isCave(6269, 63, 1537), true);
  assert.equal(caveWalkVeto(trapBot(CORNER))(level, "success", PICK_UP_DROP), null, "at its feet's level");
  assert.equal(caveWalkVeto(trapBot(CORNER))(cells([6268, 63, 1539], [6268, 63, 1538], [6268, 62, 1537]), "success", PICK_UP_DROP), null, "one below");
  // 9.27's drop 3.4 off, two below the feet (DROP_DOWN): refused since the coordinator's review.
  const twoDown = caveWalkVeto(trapBot(CORNER))(cells([6268, 63, 1539], [6268, 63, 1538], [6268, 62, 1537], [6268, 61, 1536]), "success", PICK_UP_DROP);
  assert.ok(Math.hypot(6268.5 - CORNER.x, 61 - CORNER.y, 1536.5 - CORNER.z) <= DROP_NEAR);
  assert.ok(twoDown, "two below its feet");
  assert.match(twoDown.message, /^pick up drop: refused, its way ends in the open cave you are in, at \(6268, 61, 1536\)/);
  // A drop 9 off along the shore (as far as no dig of its own throws one): refused.
  const far = cells([6268, 63, 1539], [6268, 63, 1538], [6268, 62, 1534], [6267, 61, 1532], [6267, 61, 1531]);
  const refusedFar = caveWalkVeto(trapBot(CORNER))(far, "success", PICK_UP_DROP);
  assert.ok(refusedFar);
  assert.match(refusedFar.message, /^pick up drop: refused, its way ends in the open cave you are in/);
  // The gather reflex's walks (loot.ts: "pick up <item>"): an arrow 4 down and 8 off (the trial merge's "drop 1"), and one
  // at the feet's level as near as the own drop: refused, only the dig's own pick-up is let go.
  const deeper = caveWalkVeto(trapBot(CORNER))(cells([6268, 63, 1539], [6267, 62, 1538], [6264, 60, 1538], [6261, 59, 1538], [6260, 59, 1538]), "success", "pick up arrow");
  assert.ok(deeper);
  assert.match(deeper.message, /^pick up arrow: refused, its way ends in the open cave you are in, at \(6260, 59, 1538\)/);
  assert.ok(caveWalkVeto(trapBot(CORNER))(level, "success", "pick up arrow"), "another item at its feet's level");
  // From the open-sky bank: a drop that fell into the cave 4 off is an entry, as before.
  const fromBank = caveWalkVeto(trapBot(BANK))(cells([6272, 64, 1517], [6271, 64, 1518], [6270, 64, 1520]), "success", PICK_UP_DROP);
  assert.ok(fromBank);
  assert.match(fromBank.message, /its way goes into an open cave at \(6270, 64, 1520\)/);
});

test("the guard: a stage of a walk out (STAGE_PLAN) is no end in the cave; the same plan as the walk's own end is", () => {
  // 5.46: goTo (6270, 1480) from the cave's floor, its first stage's plan ending by the shore in the cave.
  const stage = cells([6267, 61, 1532], [6268, 62, 1530], [6269, 63, 1528], [6270, 63, 1527]);
  assert.equal(isCave(6270, 63, 1527), true);
  assert.equal(caveWalkVeto(trapBot(SHORE))(stage, STAGE_PLAN, "goTo (6270, 1480)"), null);
  const whole = caveWalkVeto(trapBot(SHORE))(stage, "success", "goTo (6270, 63, 1527)");
  assert.ok(whole);
  assert.match(whole.message, /ends in the open cave you are in, at \(6270, 63, 1527\)/);
  // From outside a cave a stage is read cell by cell as every plan is: from the open-sky bank into the overhang's floor.
  const fromBank = caveWalkVeto(trapBot(BANK))(cells([6272, 64, 1517], [6271, 64, 1518], [6270, 64, 1520]), STAGE_PLAN, "goTo (6267, 61, 1532)");
  assert.ok(fromBank);
  assert.match(fromBank.message, /goes into an open cave at \(6270, 64, 1520\)/);
});

test("the guard: a walk that began in the cave is judged as from in it for all its plans; one that began on the open-sky ledge is not", () => {
  // 4.80 to 4.85: goTo (6272, 69, 1508) from under the roof after the skeleton's fight; a plan made again on the ledge
  // under the overhang's hole (open sky over it), the shore ahead under the roof's fringe.
  const DEFEND = { x: 6267.6, y: 60, z: 1529.5 };
  const LEDGE9Q = { x: 6270.5, y: 63, z: 1526.7 };
  assert.equal(at(DEFEND), true);
  assert.equal(at(LEDGE9Q), false, "the ledge lies under the open sky");
  const ahead = cells([6270, 63, 1526], [6270, 63, 1525], [6270, 63, 1524], [6271, 64, 1521], [6272, 65, 1517], [6272, 69, 1508]);
  const fromLedge = caveWalkVeto(trapBot(LEDGE9Q))(ahead, "success", "goTo (6272, 69, 1508)");
  assert.ok(fromLedge, "begun on the ledge: an entry, as 4.85's");
  assert.match(fromLedge.message, /goes into an open cave at \(6270, 63, 1524\)/);
  assert.equal(caveWalkVeto(trapBot(LEDGE9Q))(ahead, "success", "goTo (6272, 69, 1508)", DEFEND), null, "begun under the roof: a way out");
  // Begun in the cave, a way that ends in it is still refused, wherever the plan is made.
  const back = caveWalkVeto(trapBot(LEDGE9Q))(cells([6270, 63, 1526], [6270, 63, 1527], [6269, 63, 1530]), "success", "goTo (6269, 63, 1530)", DEFEND);
  assert.ok(back);
  assert.match(back.message, /ends in the open cave you are in/);
});

test("whileSafe keeps the walk judge of the context it is given (the gather reflex's walks under the cave guard)", async () => {
  const bot = trapBot(CORNER);
  const veto = caveWalkVeto(bot);
  const ctx = withWalkVeto({ bot, signal: new AbortController().signal, hand: new Mutex(), activity: { fighting: false }, report: () => undefined }, veto);
  const kept = await whileSafe(ctx, async (safe) => walkVetoOf(safe), () => null);
  assert.equal(kept.value, veto);
  const plain = await whileSafe({ bot, signal: new AbortController().signal, hand: new Mutex(), activity: { fighting: false }, report: () => undefined }, async (safe) => walkVetoOf(safe), () => null);
  assert.equal(plain.value, undefined);
});

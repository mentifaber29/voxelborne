// Round 5r: one mob that strikes at hand against a group (readMelee), and the next shield on at once
// when the one in the off hand breaks (shieldBroke, watchShieldBreak).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { EntityInfo } from "./observe";
import { DANGER_NEAR, FLIGHT_MIN_AWAY, FLIGHT_POCKET, GROUP_NEAR, MELEE_AT_HAND, pickRefuge, reachableCells, readDanger, readMelee } from "./reflexes";
import { OFF_HAND_BREAK_EVENT, shieldBroke, shieldKind, watchShieldBreak } from "./shield";

let nextId = 1;
const info = (name: string, distance: number): EntityInfo => ({ id: nextId++, name, kind: "hostile", position: { x: distance, y: 64, z: 0 }, distance });
const kindOf = (e: EntityInfo) => shieldKind({ name: e.name });
const all = (): boolean => true;

test("one mob that strikes alone at hand: at hand, no group (5r)", () => {
  assert.equal(MELEE_AT_HAND, 3);
  assert.equal(GROUP_NEAR, 5);
  const skeleton = info("wither_skeleton", 1.6);
  const far = info("blaze", 12);
  const read = readMelee([skeleton, far], kindOf, all, null);
  assert.equal(read.atHand?.id, skeleton.id);
  assert.deepEqual(read.near.map((e) => e.id), [skeleton.id], "a blaze 12 off is not near");
  // Any kind that strikes: an angry piglin, a hoglin.
  assert.equal(readMelee([info("zombified_piglin", 0.8)], kindOf, all, null).atHand?.name, "zombified_piglin");
  assert.equal(readMelee([info("hoglin", 2.2)], kindOf, all, null).atHand?.name, "hoglin");
  // A zombie is just hit (the owner's rule): not "at hand" for the shield fight.
  assert.equal(readMelee([info("zombie", 1)], kindOf, all, null).atHand, null);
  // Beyond 3: not at hand yet.
  assert.equal(readMelee([info("wither_skeleton", 3.4)], kindOf, all, null).atHand, null);
});

test("the one that hit the bot is the one at hand; what cannot hurt it soon is no part of it (5r)", () => {
  const a = info("wither_skeleton", 1.0);
  const b = info("wither_skeleton", 2.4);
  assert.equal(readMelee([a, b], kindOf, all, { id: b.id }).atHand?.id, b.id, "the one that hit last");
  assert.equal(readMelee([a, b], kindOf, all, { id: 999 }).atHand?.id, a.id, "else the nearest");
  // Behind a wall (canHurt false): neither at hand nor near.
  const walled = readMelee([a, b], kindOf, (e) => e.id !== a.id, null);
  assert.equal(walled.atHand?.id, b.id);
  assert.deepEqual(walled.near.map((e) => e.id), [b.id]);
  // A ghast is not near, however near it floats.
  assert.deepEqual(readMelee([info("ghast", 4), info("wither_skeleton", 1)], kindOf, all, null).near.map((e) => e.name), ["wither_skeleton"]);
});

const fine = { health: 20, burning: false, withering: false };
const danger = (names: Array<[string, number]>, state = fine, canHurt: (e: EntityInfo) => boolean = all) => readDanger(names.map(([n, d]) => info(n, d)), kindOf, canHurt, all, state);

test("too many dangerous mobs near, by kind, health and fire: run from; one alone, or shooters alone, not (5r)", () => {
  assert.equal(DANGER_NEAR, 10);
  // One wither skeleton alone: fought with the shield, at any health.
  assert.equal(danger([["wither_skeleton", 1]]).flee, false);
  assert.equal(danger([["wither_skeleton", 1]], { health: 4, burning: true, withering: true }).flee, false);
  // Five coming down a corridor: run from at full health. Three too.
  assert.equal(danger([0.8, 1.5, 2.5, 4, 6].map((d) => ["wither_skeleton", d] as [string, number])).flee, true);
  assert.equal(danger([["wither_skeleton", 2], ["wither_skeleton", 4], ["wither_skeleton", 7]]).flee, true);
  // Two: at full health fought one at a time; hurt (13), alight (16 less 4), or withering: run from.
  const two: Array<[string, number]> = [["wither_skeleton", 1.5], ["wither_skeleton", 3]];
  assert.equal(danger(two).flee, false);
  assert.equal(danger(two, { health: 13, burning: false, withering: false }).flee, true);
  assert.equal(danger(two, { health: 16, burning: true, withering: false }).flee, true);
  assert.equal(danger(two, { health: 17, burning: false, withering: true }).flee, true);
  // One that strikes with blazes in sight (their weight 0.5 each, 1 at most): run from once hurt.
  const mixed: Array<[string, number]> = [["wither_skeleton", 2], ["blaze", 6], ["blaze", 9], ["blaze", 12]];
  assert.equal(danger(mixed).score, 2);
  assert.equal(danger(mixed).flee, false);
  assert.equal(danger(mixed, { health: 12, burning: false, withering: false }).flee, true);
  // Below 8 even one blaze with it.
  assert.equal(danger([["wither_skeleton", 2], ["blaze", 6]], { health: 7, burning: false, withering: false }).flee, true);
  // Blazes alone are the shooter rules' (cover, the bow, the walls), however many.
  assert.equal(danger([["blaze", 3], ["blaze", 5], ["blaze", 6], ["blaze", 8], ["blaze", 9]], { health: 5, burning: true, withering: false }).flee, false);
  // Magma cubes weigh as mobs that strike (5u's easy level: four of them at a flight that did not move).
  assert.equal(danger([["magma_cube", 1], ["magma_cube", 2], ["magma_cube", 2.5], ["magma_cube", 3]], { health: 10, burning: false, withering: false }).flee, true);
  assert.equal(danger([["magma_cube", 1]], { health: 4, burning: false, withering: false }).flee, false, "one alone");
  // 5x, the owner's word: medium and small cubes are no dangerous group (fought, cubeFight.ts); a big
  // one weighs as a mob that strikes, a medium half beside it, a small one nothing.
  const sized = (cubes: Array<[number, number]>, state = fine) => readDanger(cubes.map(([size, d], i) => ({ ...info("magma_cube", d), id: 900 + i, size })), kindOf, all, all, state, (e) => (e as unknown as { size: number }).size);
  assert.equal(sized([[2, 1], [2, 2], [2, 2.5], [1, 3], [1, 3.5], [1, 4]], { health: 5, burning: false, withering: false }).flee, false, "mediums and smalls");
  assert.equal(sized([[4, 2], [2, 3], [2, 4]]).score, 2, "a big one with two mediums");
  assert.equal(sized([[4, 2], [2, 3], [2, 4]]).flee, false, "at full health fought");
  assert.equal(sized([[4, 2], [2, 3], [2, 4]], { health: 12, burning: false, withering: false }).flee, true, "hurt: run from");
  assert.equal(sized([[4, 2], [1, 3], [1, 4], [1, 4]], { health: 12, burning: false, withering: false }).score, 1, "smalls weigh nothing");
  // Zombies alone weigh nothing (5r); beside a wither skeleton they weigh half. 7z (plainCrowd.ts): at hand they count
  // by their number, whatever is worn: four of these six within 3 are a crowd run from; two at hand and the rest beyond 3 none.
  assert.equal(danger([["zombie", 1], ["zombie", 2], ["zombie", 3], ["zombie", 3], ["zombie", 4], ["zombie", 4]], { health: 5, burning: false, withering: false }).flee, true);
  assert.equal(danger([["zombie", 1], ["zombie", 2], ["zombie", 3], ["zombie", 3], ["zombie", 4], ["zombie", 4]], { health: 5, burning: false, withering: false }).score, 0);
  assert.equal(danger([["zombie", 1], ["zombie", 2], ["zombie", 4], ["zombie", 4], ["zombie", 5], ["zombie", 6]], { health: 5, burning: false, withering: false }).flee, false);
  assert.equal(danger([["wither_skeleton", 2], ["zombie", 3]], { health: 9, burning: false, withering: false }).flee, false, "1.5 of 2");
  // An axe (a piglin brute) weighs 1.5; beyond 10, or out of sight and reach, nothing.
  assert.equal(danger([["piglin_brute", 3], ["zombified_piglin", 4], ["zombified_piglin", 5]]).flee, true);
  assert.equal(danger([["wither_skeleton", 2], ["wither_skeleton", 11], ["wither_skeleton", 12]]).flee, false);
  assert.equal(danger([["wither_skeleton", 2], ["wither_skeleton", 3], ["wither_skeleton", 4]], fine, (e) => e.distance < 2.5).flee, false, "two behind a wall");
});

/**
 * A corridor 3 wide (x -1 to 1), 3 high, along z from 10 (the bot's end) to -4, opening north onto open
 * ground (z -5 to -20, x -20 to 20); all else solid. `behindOpen`: it goes on south to more open ground
 * (z 12 to 20); `sealed`: its north end shut.
 */
function corridorWorld(opts: { behindOpen?: boolean; sealed?: boolean } = {}) {
  const air = (x: number, y: number, z: number): boolean => {
    if (y < 64 || y > 66) return false;
    if (x >= -1 && x <= 1 && z >= -4 && z <= 10) return !(opts.sealed && z === -4);
    if (z <= -5 && z >= -20 && x >= -20 && x <= 20) return !opts.sealed;
    if (opts.behindOpen && x >= -1 && x <= 1 && z > 10 && z < 12) return true;
    if (opts.behindOpen && z >= 12 && z <= 20 && x >= -20 && x <= 20) return true;
    return false;
  };
  return (x: number, y: number, z: number) => (air(x, y, z) ? { name: "air", boundingBox: "empty" } : { name: "netherrack", boundingBox: "block" });
}
const at = (x: number, z: number) => ({ position: { x: x + 0.5, z: z + 0.5 } });

test("a flight's way out: the cells it can walk to, mobs no obstacle; the safest soonest, through them when that is the way (5r)", () => {
  assert.equal(FLIGHT_MIN_AWAY, 8);
  const feet = { x: 0, y: 64, z: 10 };
  // Five wither skeletons between the bot and the open ground north, the corridor behind it closed.
  const five = [at(-1, 7), at(1, 7), at(0, 6), at(-1, 5), at(1, 5)];
  const cells = reachableCells(corridorWorld(), feet);
  assert.ok(cells.some((c) => c.z <= -10), "the open ground is reachable through the corridor");
  const through = pickRefuge(cells, { x: 0.5, z: 10.5 }, five)!;
  assert.ok(through.z <= -5, `through them to the open ground: ${JSON.stringify(through)}`);
  // The corridor behind open: away from them, south.
  const open = reachableCells(corridorWorld({ behindOpen: true }), feet);
  const away = pickRefuge(open, { x: 0.5, z: 10.5 }, five)!;
  assert.ok(away.z >= 12, `away from them: ${JSON.stringify(away)}`);
  // Sealed: a pocket of 42 cells shut in all round (5u's withers-closed: a corridor 14 long is no way
  // out, however far its other end); the open ones are not enclosed or are large.
  const sealed = reachableCells(corridorWorld({ sealed: true }), feet);
  assert.ok(sealed.length > 0 && sealed.every((c) => c.z >= -3));
  assert.equal(FLIGHT_POCKET, 300);
  assert.ok(sealed.enclosed && sealed.length < FLIGHT_POCKET, `${sealed.length} cells, enclosed ${sealed.enclosed}`);
  assert.ok(!(cells.enclosed && cells.length < FLIGHT_POCKET), `${cells.length} cells, enclosed ${cells.enclosed}`);
  // 5u's withers-closed: a corridor 3 wide shut at both ends, 33 long, the bot at one end: a pocket.
  const long = (x: number, y: number, z: number) => (y >= 64 && y <= 66 && x >= 0 && x <= 32 && z >= 0 && z <= 2 ? { name: "air", boundingBox: "empty" } : { name: "nether_bricks", boundingBox: "block" });
  const shut = reachableCells(long, { x: 0, y: 64, z: 1 });
  assert.ok(shut.enclosed && shut.length === 99 && shut.length < FLIGHT_POCKET, `${shut.length} cells, enclosed ${shut.enclosed}`);
  // After the first leg the next goes on, away from where the flight began, not back past them.
  const out = { x: 0.5, z: -10.5 };
  const onward = pickRefuge(cells, out, [at(0, -7), at(1, -8)], new Set(), { x: 0.5, z: 10.5 });
  assert.ok(!onward || Math.hypot(onward.x + 0.5 - 0.5, onward.z + 0.5 - 10.5) >= 21 + 4, `back towards the start: ${JSON.stringify(onward)}`);
  // A step up of 1, a drop of 3 walked; a wall of 2, a drop of 4, lava, magma not.
  const step = (block: (x: number, y: number, z: number) => string) => reachableCells((x, y, z) => ({ name: block(x, y, z), boundingBox: block(x, y, z) === "air" || block(x, y, z) === "lava" ? "empty" : "block" }), { x: 0, y: 64, z: 0 }, 50, 3);
  const floorAt = (fx: number): number => (fx <= 0 ? 63 : fx === 1 ? 64 : fx === 2 ? 61 : 56);
  const terraced = step((x, y) => (y <= floorAt(x) ? "netherrack" : "air"));
  assert.ok(terraced.some((c) => c.x === 1 && c.y === 65), "up 1");
  assert.ok(terraced.some((c) => c.x === 2 && c.y === 62), "down 3");
  assert.ok(!terraced.some((c) => c.x === 3), "not down 6");
  const lava = step((x, y) => (y <= 63 ? "netherrack" : x === 1 && y === 64 ? "lava" : "air"));
  assert.ok(!lava.some((c) => c.x === 1), "not into lava");
  // Magma is walked over (it burns, it holds the bot), never a refuge.
  const magma = step((x, y) => (y < 63 ? "netherrack" : y === 63 ? (x === 1 ? "magma_block" : "netherrack") : "air"));
  assert.ok(magma.some((c) => c.x === 1 && c.y === 64 && c.hot), "over magma");
  assert.ok(magma.some((c) => c.x === 2), "and on beyond it");
  const field = reachableCells((x, y) => ({ name: y < 63 ? "netherrack" : y === 63 ? (Math.abs(x) <= 9 ? "magma_block" : "netherrack") : "air", boundingBox: y <= 63 ? "block" : "empty" }), { x: 0, y: 64, z: 0 }, 2500, 14);
  const off = pickRefuge(field, { x: 0.5, z: 0.5 }, [at(1, 1)])!;
  assert.ok(Math.abs(off.x) > 9, `off the magma field: ${JSON.stringify(off)}`);
});

test("a shield gone from the off hand broke there: the break event just before, or its durability spent (5r)", () => {
  assert.equal(OFF_HAND_BREAK_EVENT, 48);
  assert.equal(shieldBroke({ name: "shield", durabilityUsed: 120 }, null, 30), true, "the event 30 ms before");
  assert.equal(shieldBroke({ name: "shield", durabilityUsed: 330 }, null, 60_000), true, "worn out, no event seen");
  assert.equal(shieldBroke({ name: "shield", durabilityUsed: 40 }, null, 60_000), false, "a fresh one taken off by the bot itself");
  assert.equal(shieldBroke({ name: "shield", durabilityUsed: 40 }, { name: "totem_of_undying" }, 60_000), false, "something else put in the off hand");
  assert.equal(shieldBroke({ name: "shield", durabilityUsed: 330 }, { name: "shield" }, 10), false, "a shield there still");
  assert.equal(shieldBroke({ name: "torch" }, null, 10), false, "not a shield");
});

/** A bot with an inventory that emits updateSlot, a client that emits entity_status, and equip/activate recorded. */
function fakeBot(shields: number, raised: boolean) {
  const slots: Array<{ name: string; count: number; slot: number } | null> = new Array(46).fill(null);
  slots[45] = { name: "shield", count: 1, slot: 45 };
  for (let i = 0; i < shields; i++) slots[10 + i] = { name: "shield", count: 1, slot: 10 + i };
  slots[36] = { name: "iron_sword", count: 1, slot: 36 };
  const inventory = Object.assign(new EventEmitter(), { slots, items: () => slots.slice(9, 45).filter((s): s is NonNullable<typeof s> => s !== null) });
  const calls: string[] = [];
  const bot = {
    entity: { id: 7 },
    health: 20,
    heldItem: { name: "iron_sword" },
    usingHeldItem: raised,
    registry: { foodsByName: { cooked_beef: {} } },
    _client: new EventEmitter(),
    inventory,
    async equip(item: { slot: number }, where: string) {
      calls.push(`equip ${item.slot} ${where}`);
      slots[45] = { name: "shield", count: 1, slot: 45 };
      slots[item.slot] = null;
    },
    activateItem(off: boolean) {
      calls.push(`activate ${off}`);
    },
    deactivateItem() {
      calls.push("deactivate");
      bot.usingHeldItem = false;
    }
  };
  return { bot, calls, inventory, slots };
}

const breakShield = (f: ReturnType<typeof fakeBot>): void => {
  f.bot._client.emit("entity_status", { entityId: 7, entityStatus: OFF_HAND_BREAK_EVENT });
  const old = f.slots[45];
  f.slots[45] = null;
  f.inventory.emit("updateSlot", 45, old, null);
};

test("the shield breaks while raised: the next one put on and raised again at once; the last one: lowered, said so (5r)", async () => {
  const f = fakeBot(2, true);
  const said: string[] = [];
  const stop = watchShieldBreak(f.bot as unknown as Bot, (text) => said.push(text));
  breakShield(f);
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(f.calls, ["equip 10 off-hand", "activate true"]);
  assert.match(said[0], /the next one put on in \d+ ms and raised \(1 more carried\)/);
  // Not raised: put on, not raised.
  f.calls.length = 0;
  f.bot.usingHeldItem = false;
  breakShield(f);
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(f.calls, ["equip 11 off-hand"]);
  assert.match(said[1], /\(0 more carried\)/);
  // The last one breaks while raised: down (the client's flag was the broken one's), and said so.
  f.calls.length = 0;
  f.bot.usingHeldItem = true;
  breakShield(f);
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(f.calls, ["deactivate"]);
  assert.match(said[2], /no other shield carried/);
  // Stopped: nothing more.
  stop();
  f.slots[45] = { name: "shield", count: 1, slot: 45 };
  f.slots[12] = { name: "shield", count: 1, slot: 12 };
  f.calls.length = 0;
  breakShield(f);
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(f.calls, []);
});

test("a shield the bot takes off itself, or a death emptying the inventory, is no break (5r)", async () => {
  const f = fakeBot(1, false);
  const said: string[] = [];
  const stop = watchShieldBreak(f.bot as unknown as Bot, (text) => said.push(text));
  const old = f.slots[45];
  f.slots[45] = null;
  f.inventory.emit("updateSlot", 45, old, null);
  f.bot.health = 0;
  f.bot._client.emit("entity_status", { entityId: 7, entityStatus: OFF_HAND_BREAK_EVENT });
  f.inventory.emit("updateSlot", 45, { name: "shield", count: 1, slot: 45 }, null);
  await new Promise((r) => setTimeout(r, 10));
  stop();
  assert.deepEqual(f.calls, []);
  assert.deepEqual(said, []);
});

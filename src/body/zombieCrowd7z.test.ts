// Round 7z, the death of z1y-s4 (a crowd of zombies at hand in a cave, 10 armour points, by day): plain mobs at hand count
// by their number in the group read, one more with armour (plainCrowd.ts, reflexes.ts readDanger), and the rules beside it.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { cautionFor, type Gear } from "./caution";
import { StallWatch } from "./flightStall";
import type { EntityInfo } from "./observe";
import { CROWD_AT_HAND, CROWD_ARMOURED_MORE, CROWD_PLAIN, CROWD_WITH_SHOOTER, crowdFightCost, inCrowd, plainCrowd } from "./plainCrowd";
import { MELEE_AT_HAND, readDanger } from "./reflexes";
import { shieldKind } from "./shield";
import { readSpiderPair } from "./spiderPair";

let nextId = 1;
const info = (name: string, distance: number, held?: string): EntityInfo & { heldItem?: { name: string } } => ({ id: nextId++, name, kind: "hostile", position: { x: distance, y: 64, z: 0 }, distance, ...(held ? { heldItem: { name: held } } : {}) });
const kindOf = (e: EntityInfo) => shieldKind(e as never);
const all = (): boolean => true;
const none = (): boolean => false;
const full = { health: 20, burning: false, withering: false };

test("7z: the crowd's thresholds: three at hand, or two with a shooter in sight; one more of each with armour; one or two alone none", () => {
  assert.equal(CROWD_AT_HAND, MELEE_AT_HAND);
  assert.deepEqual([CROWD_PLAIN, CROWD_WITH_SHOOTER, CROWD_ARMOURED_MORE], [3, 2, 1]);
  assert.equal(plainCrowd(1, 0), false);
  assert.equal(plainCrowd(2, 0), false);
  assert.equal(plainCrowd(3, 0), true);
  assert.equal(plainCrowd(5, 0), true);
  assert.equal(plainCrowd(1, 2), false, "one with shooters: the shooter rules'");
  assert.equal(plainCrowd(2, 1), true);
  assert.equal(plainCrowd(0, 3), false);
  // With armour: four, or three with a shooter.
  assert.equal(plainCrowd(3, 0, true), false);
  assert.equal(plainCrowd(4, 0, true), true);
  assert.equal(plainCrowd(2, 1, true), false);
  assert.equal(plainCrowd(3, 1, true), true);
});

test("7z: who is of a crowd: the plain mobs that walk up and strike, at hand; no creeper, cube, shooter or one beyond 3", () => {
  const at = (name: string, d: number, held?: string): boolean => {
    const e = info(name, d, held);
    return inCrowd(e, kindOf(e));
  };
  for (const name of ["zombie", "husk", "zombie_villager", "drowned", "spider", "cave_spider", "endermite"]) assert.equal(at(name, 2), true, name);
  // 8o (z4f-s6): no silverfish (silverfish.ts).
  assert.equal(at("silverfish", 2), false, "silverfish");
  assert.equal(at("zombie", 3), true, "at 3");
  assert.equal(at("zombie", 3.1), false, "beyond 3");
  for (const name of ["creeper", "slime", "magma_cube", "skeleton", "blaze", "wither_skeleton", "zombified_piglin", "piglin_brute", "enderman"]) assert.equal(at(name, 1), false, name);
  assert.equal(at("drowned", 2, "trident"), false, "a drowned with a trident is a shooter");
});

test("7z: z1y-s4's flight start (four zombies 0.6 to 1.1 off, a skeleton 4.4 in sight), by day in its gear: a group run from, at full health too", () => {
  const care = cautionFor({ night: false, gear: { weapon: "stone_sword", armour: 10, shield: true } });
  assert.equal(care.plainStrikes, false, "by day the plain mobs weigh nothing as before");
  assert.equal(care.armour, "part");
  const crowd = (): EntityInfo[] => [info("zombie", 0.6), info("zombie", 0.7), info("zombie", 0.9), info("zombie", 1.1), info("skeleton", 4.4)];
  for (const health of [20, 11]) {
    const read = readDanger(crowd(), kindOf, all, all, { ...full, health, bare: care.bareShooters, armoured: true });
    assert.equal(read.flee, true, `health ${health}`);
    assert.equal(read.crowd, 4);
    assert.equal(read.score, 0.5, "the weights as before: only the skeleton's");
  }
  // The line (no crowd): none, as the death had it.
  assert.equal(readDanger(crowd(), kindOf, all, all, { ...full, health: 11, crowdOff: true, armoured: true }).flee, false);
  // At the defend's start: two in sight (1.3, 4.4), the rest heard: no crowd yet. Three at hand and the skeleton: one.
  assert.equal(readDanger([info("zombie", 1.3), info("zombie", 4.4)], kindOf, all, all, { ...full, armoured: true }).flee, false);
  assert.equal(readDanger([info("zombie", 0.8), info("zombie", 1), info("zombie", 1.4), info("skeleton", 4.4)], kindOf, all, all, { ...full, armoured: true }).crowd, 3);
});

test("7z: fought, not fled, with no armour: one zombie; two zombies; two with a shooter that does not see the bot or is beyond 16", () => {
  assert.equal(readDanger([info("zombie", 1)], kindOf, all, all, { ...full, health: 4 }).flee, false, "one alone is never a group");
  const two = (): EntityInfo[] => [info("zombie", 1), info("zombie", 2)];
  assert.equal(readDanger(two(), kindOf, all, all, full).flee, false);
  assert.equal(readDanger(two(), kindOf, all, all, { ...full, health: 9 }).flee, false, "two hurt: the low-health flight's (fleeAt), not the group's");
  assert.equal(readDanger([...two(), info("skeleton", 8)], kindOf, all, (e) => e.name !== "skeleton", full).flee, false, "the skeleton out of sight");
  assert.equal(readDanger([...two(), info("skeleton", 17)], kindOf, all, all, full).flee, false, "beyond 16");
  // With one in sight: two and a shooter, with no armour; with armour fought (the server test: 0 to 2 lost at 10 points).
  const shot = readDanger([...two(), info("skeleton", 8)], kindOf, all, all, full);
  assert.equal(shot.flee, true);
  assert.equal(shot.crowd, 2);
  assert.equal(readDanger([...two(), info("skeleton", 8)], kindOf, all, all, { ...full, armoured: true }).flee, false);
  // Out of sight and reach (behind a wall) counts nothing, as every member.
  assert.equal(readDanger([info("zombie", 1), info("zombie", 2), info("zombie", 2.5)], kindOf, none, all, full).flee, false);
});

test("7z: a crowd forms at hand: three zombies at 2, 3 and 4 (6x's) none yet; at 2, 2.5 and 3 one with no armour, none with armour", () => {
  assert.equal(readDanger([info("zombie", 2), info("zombie", 3), info("zombie", 4)], kindOf, all, all, { ...full, bare: true }).flee, false);
  const three = (): EntityInfo[] => [info("zombie", 2), info("zombie", 2.5), info("zombie", 3)];
  const bare = readDanger(three(), kindOf, all, all, { ...full, bare: true });
  assert.equal(bare.flee, true);
  assert.equal(bare.crowd, 3);
  assert.equal(readDanger(three(), kindOf, all, all, { ...full, armoured: true }).flee, false);
  assert.equal(readDanger([...three(), info("zombie", 2.8)], kindOf, all, all, { ...full, armoured: true }).crowd, 4);
});

test("7z: the rules beside it: 6p's night weights as before; creepers and cubes no crowd; a wither skeleton's group as before", () => {
  // 6p, part armour at night: three zombies are 2.25 of 3 at full health wherever they are (at 3, 4 and 5, or all three at
  // hand: armoured, three are no crowd): no flight, as 6p; a fourth at hand makes the crowd; hurt, 6p's own need of 2.
  const part = { strikes: true, weight: 0.75 };
  const z = (ds: number[]): EntityInfo[] => ds.map((d) => info("zombie", d));
  const night = { ...full, plain: part, armoured: true };
  assert.equal(readDanger(z([3, 4, 5]), kindOf, all, all, night).flee, false);
  const close = readDanger(z([1, 2, 3]), kindOf, all, all, night);
  assert.equal(close.flee, false);
  assert.equal(close.score, 2.25, "the night's weights unchanged");
  const four = readDanger(z([1, 2, 2.5, 3]), kindOf, all, all, night);
  assert.equal(four.flee, true);
  assert.equal(four.crowd, 4);
  assert.equal(readDanger(z([1, 2, 3]), kindOf, all, all, { ...night, health: 12 }).flee, true, "6p's: 2.25 of 2");
  assert.equal(readDanger(z([1, 2, 3]), kindOf, all, all, { ...night, health: 12 }).crowd, undefined);
  // A creeper is no part of a crowd (its own flight); nor are cubes (5x's fight).
  assert.equal(readDanger([info("zombie", 1), info("zombie", 2), info("creeper", 2)], kindOf, all, all, full).flee, false);
  assert.equal(readDanger([info("slime", 1), info("slime", 2), info("slime", 2.5)], kindOf, all, all, full).flee, false);
  // A wither skeleton and two zombies: the 5r weights (2 of 3 at full health) as before, the crowd only adds at hand.
  assert.equal(readDanger([info("wither_skeleton", 2), info("zombie", 4), info("zombie", 5)], kindOf, all, all, full).flee, false);
});

test("7z: armour one more: three zombies at hand in part or full armour fought (the server test: 1.1 to 3.2 lost), four a crowd; 6p's three by day with no armour a crowd", () => {
  for (const armour of [10, 15]) assert.notEqual(cautionFor({ night: false, gear: { weapon: "stone_sword", armour, shield: true } }).armour, "none");
  const z = (ds: number[]): EntityInfo[] => ds.map((d) => info("zombie", d));
  assert.equal(readDanger(z([1.2, 1.5, 1.5]), kindOf, all, all, { ...full, armoured: true }).flee, false);
  assert.equal(readDanger(z([1.2, 1.5, 1.5, 1.8]), kindOf, all, all, { ...full, armoured: true }).crowd, 4);
  assert.equal(readDanger([...z([1.2, 1.5]), info("skeleton", 8)], kindOf, all, all, { ...full, armoured: true }).flee, false, "two and a skeleton with armour");
  assert.equal(readDanger([...z([1.2, 1.5, 1.5]), info("skeleton", 8)], kindOf, all, all, { ...full, armoured: true }).flee, true, "three and a skeleton");
  // 6p's three by day with a stone sword and no armour: none, so three.
  assert.equal(cautionFor({ night: false, gear: { weapon: "stone_sword", armour: 0, shield: false } }).armour, "none");
  assert.equal(readDanger(z([1.2, 1.5, 1.5]), kindOf, all, all, { ...full, bare: true }).flee, true);
});

test("7z: 7r's pair of spiders (two spiders and a zombie beside them, well geared) is never a crowd: well geared is armoured, and three are one short", () => {
  const gear: Gear = { weapon: "iron_sword", armour: 15, shield: true };
  const pair = (): EntityInfo[] => [info("spider", 1.5), info("spider", 2.2), info("zombie", 2.8)];
  const read = readSpiderPair(pair(), { gear, health: 20, difficulty: "easy" }, () => false, all, () => false);
  assert.notEqual(typeof read, "string", String(read));
  assert.equal(cautionFor({ night: false, gear }).armour, "full");
  assert.equal(readDanger(pair(), kindOf, all, all, { ...full, armoured: true }).flee, false);
  // Three spiders and a zombie: no pair (7r's flight), and a crowd with armour too.
  const four = (): EntityInfo[] => [info("spider", 1), info("spider", 2), info("spider", 2.5), info("zombie", 2.8)];
  assert.equal(typeof readSpiderPair(four(), { gear, health: 20, difficulty: "easy" }, () => false, all, () => false), "string");
  assert.equal(readDanger(four(), kindOf, all, all, { ...full, armoured: true }).flee, true);
  // Not well geared (a stone sword, 10 points): no pair; the three fought as before with armour, a crowd with none.
  assert.equal(typeof readSpiderPair(pair(), { gear: { weapon: "stone_sword", armour: 10, shield: true }, health: 20, difficulty: "easy" }, () => false, all, () => false), "string");
  assert.equal(readDanger(pair(), kindOf, all, all, { ...full, armoured: true }).flee, false);
  assert.equal(readDanger(pair(), kindOf, all, all, full).flee, true);
  // crowdOff (dangerNow: 6a's passage, 7h's closed place) takes the crowd out.
  assert.equal(readDanger(pair(), kindOf, all, all, { ...full, crowdOff: true }).flee, false);
});

test("7z: vanilla's numbers behind it: a fight one at a time with n zombies at hand (easy, a stone sword)", () => {
  const at = (n: number, armour: number, shooters = 0, weapon = "stone_sword") => crowdFightCost(n, { weapon, armour, difficulty: "easy", shooters });
  // z1y-s4's 10 points: two half a bar, three more than a bar.
  assert.deepEqual([1, 2, 3, 4].map((n) => at(n, 10)), [4.1, 12.2, 24.4, 40.6]);
  // Full iron (15): three still most of a bar.
  assert.deepEqual([1, 2, 3].map((n) => at(n, 15)), [2.8, 8.4, 16.9]);
  // Two with a skeleton shooting at 10 points: most of a bar too.
  assert.equal(at(2, 10, 1), 17.1);
  // No armour: two a full bar (by day below ground still fought one by one: 6x).
  assert.equal(at(2, 0), 18.8);
  // Only diamond with a diamond sword brings three under half a bar.
  assert.equal(at(3, 20, 0, "diamond_sword"), 7);
});

test("7z: StallWatch.cut: a leg of the way back that ended where it began with a zombie at hand is a stall (the open flight's turn); with none at hand none", () => {
  const bot = new EventEmitter() as unknown as Bot;
  Object.assign(bot, { health: 11, entity: { position: new Vec3(0.5, 64, 0.5) } });
  const emitted: unknown[] = [];
  bot.on("flight_stall" as never, ((why: unknown) => emitted.push(why)) as never);
  let atHand = [{ id: 1, name: "zombie", kind: "hostile", distance: 0.7, position: { x: 1, y: 64, z: 0.5 } }];
  const watch = new StallWatch(bot, () => atHand as never);
  assert.equal(watch.cut("the way back"), "the way back: no way on foot, zombie 0.7 off");
  assert.equal(watch.count, 1);
  assert.deepEqual(emitted, ["the way back: no way on foot, zombie 0.7 off"]);
  assert.match(watch.text(), /stood still 1 time with a mob at hand, another way each time \(the way back: no way on foot, zombie 0\.7 off\)/);
  atHand = [];
  assert.equal(watch.cut("the way back"), null);
  assert.equal(watch.count, 1);
});

// Round 7l (docs/phases/7l.md): the run from a creeper with others about (z1s-s6), the lone fast striker stood
// against at low health (z1s-s1), the meal of last resort.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { PAST_CLEAR, SAFE_AT, bestRun, coverYaw, type CellAt } from "./creeper";
import { LAST_RESORT_FOODS, lastResortFood } from "./food";
import { fastStriker, loneFastStriker } from "./loneFast";
import type { EntityInfo } from "./observe";

/** Open flat ground: a floor at y 63, air above. */
const flat: CellAt = (_x, y) => (y <= 63 ? { name: "stone", boundingBox: "block" } : { name: "air", boundingBox: "empty" });

/** A corridor along x, 3 wide (z -1 to 1), stone round it. */
const corridor: CellAt = (_x, y, z) => (y <= 63 || y >= 67 || Math.abs(z) > 1 ? { name: "stone", boundingBox: "block" } : { name: "air", boundingBox: "empty" });

test("7l: a run from a creeper goes nowhere nearer another creeper about", () => {
  const from = { x: 0.5, y: 64, z: 0.5 };
  const creeper = { x: 2.5, y: 64, z: 0.5 };
  // Alone, in the open: straight west.
  const alone = bestRun(flat, from, creeper);
  assert.ok(alone?.out);
  assert.ok(Math.abs(alone!.yaw - Math.PI / 2) < 1e-9, String(alone?.yaw));
  // Another creeper 6 west, not fusing: not west, nor any way nearer it.
  const west = { x: -5.5, y: 64, z: 0.5, fusing: false };
  const round = bestRun(flat, from, creeper, SAFE_AT, [west]);
  assert.ok(round?.out, "a way out to the side");
  const dx = -Math.sin(round!.yaw);
  assert.ok(dx >= -1e-9, `not toward the west one (yaw ${round!.yaw}, dx ${dx})`);
  // In a corridor along x with one at each end: no run gets out (the shield then).
  const both = bestRun(corridor, from, creeper, SAFE_AT, [west]);
  assert.equal(both?.out ?? false, false, JSON.stringify(both));
  // The one west fusing 9 off: a run east is ruled out by the met one; a run must get out of both reaches.
  const far = { x: -8.5, y: 64, z: 0.5, fusing: true };
  const open = bestRun(flat, from, creeper, SAFE_AT, [far]);
  if (open?.out) {
    const end = { x: from.x - Math.sin(open.yaw) * open.blocks, z: from.z - Math.cos(open.yaw) * open.blocks };
    assert.ok(Math.hypot(end.x - far.x, end.z - far.z) >= SAFE_AT - 0.01, `out of the fusing one's reach: ${JSON.stringify(open)}`);
    assert.ok(Math.hypot(end.x - creeper.x, end.z - creeper.z) >= SAFE_AT - 0.01, `out of the met one's reach: ${JSON.stringify(open)}`);
  }
});

const info = (id: number, name: string, distance: number): EntityInfo => ({ id, name, kind: "hostile", position: { x: distance, y: 64, z: 0 }, distance });

test("7l: the lone fast striker at low health: a spider alone with an iron sword or better, not with a stone one nor with others near", () => {
  const spider = info(1, "spider", 3);
  const fast = (e: EntityInfo): boolean => fastStriker({ name: e.name });
  const sees = (): boolean => true;
  const noShooter = (): boolean => false;
  assert.equal(loneFastStriker([spider], "diamond_sword", fast, sees, noShooter)?.id, 1);
  assert.equal(loneFastStriker([spider], "iron_sword", fast, sees, noShooter)?.id, 1);
  assert.equal(loneFastStriker([spider], "stone_sword", fast, sees, noShooter), null, "badly armed: the flight");
  assert.equal(loneFastStriker([spider], null, fast, sees, noShooter), null);
  assert.equal(loneFastStriker([spider], "diamond_axe", fast, sees, noShooter), null, "a sword's");
  // A zombie 7 off too: no lone one (a group's rules, or the flight).
  assert.equal(loneFastStriker([spider, info(2, "zombie", 7)], "diamond_sword", fast, sees, noShooter), null);
  // A zombie 12 off: still alone.
  assert.equal(loneFastStriker([spider, info(2, "zombie", 12)], "diamond_sword", fast, sees, noShooter)?.id, 1);
  // A skeleton 14 off in sight: no.
  const skeleton = info(3, "skeleton", 14);
  assert.equal(loneFastStriker([spider, skeleton], "diamond_sword", fast, sees, (e) => e.name === "skeleton"), null);
  // A creeper 8 off is its own rules' (the flight within 6, the meeting when it fuses).
  assert.equal(loneFastStriker([spider, info(4, "creeper", 8)], "diamond_sword", fast, sees, noShooter)?.id, 1);
  // A zombie alone (slow: a flight shakes it): no.
  assert.equal(loneFastStriker([info(5, "zombie", 2)], "diamond_sword", fast, sees, noShooter), null);
  // The spider 9 off: not yet.
  assert.equal(loneFastStriker([info(6, "spider", 9)], "diamond_sword", fast, sees, noShooter), null);
  // One that cannot hurt the bot (behind a wall) is no part of it.
  assert.equal(loneFastStriker([spider, info(7, "zombie", 5)], "diamond_sword", fast, (e) => e.id !== 7, noShooter)?.id, 1);
});

test("7l: the fast ones by kind: spiders, wolves, silverfish, endermites, and the baby zombies", () => {
  for (const name of ["spider", "cave_spider", "wolf", "silverfish", "endermite"]) assert.equal(fastStriker({ name }), true, name);
  for (const name of ["zombie", "husk", "skeleton", "creeper", "enderman", "wither_skeleton"]) assert.equal(fastStriker({ name }), false, name);
  const baby: unknown[] = [];
  baby[16] = true;
  assert.equal(fastStriker({ name: "zombie", metadata: baby }), true, "a baby zombie");
  assert.equal(fastStriker({ name: "husk", metadata: baby }), true, "a baby husk");
  assert.equal(fastStriker({ name: "skeleton", metadata: baby }), false);
});

test("7l: the meal of last resort: rotten flesh, then raw chicken; never the poisons", () => {
  const bot = (items: Record<string, number>): Bot => {
    // The inventory window's slots: the owned ones from 9 (the hotbar 36 to 44).
    const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
    Object.entries(items).forEach(([name, count], i) => (slots[9 + i] = { name, count }));
    return { inventory: { slots } } as unknown as Bot;
  };
  assert.equal(lastResortFood(bot({ rotten_flesh: 7, cobblestone: 64 })), "rotten_flesh");
  assert.equal(lastResortFood(bot({ chicken: 2, rotten_flesh: 1 })), "rotten_flesh");
  assert.equal(lastResortFood(bot({ chicken: 2 })), "chicken");
  assert.equal(lastResortFood(bot({ spider_eye: 3, pufferfish: 1, poisonous_potato: 2 })), null);
  assert.deepEqual([...LAST_RESORT_FOODS], ["rotten_flesh", "chicken"]);
});

test("7l: the shield's facing for blasts due together: the one that covers them all within 90 degrees, when one does", () => {
  const deg = (d: number): number => (d * Math.PI) / 180;
  const off = (yaw: number, at: number): number => Math.abs(Math.atan2(Math.sin(at - yaw), Math.cos(at - yaw)));
  // One: straight at it.
  assert.ok(off(coverYaw([deg(30)]), deg(30)) < 1e-9);
  // Two a quarter turn apart: between them, 45 each.
  const two = coverYaw([deg(0), deg(90)]);
  assert.ok(Math.abs(off(two, deg(0)) - deg(45)) < deg(3) && Math.abs(off(two, deg(90)) - deg(45)) < deg(3), String(two));
  // Three over 176 degrees (east, a little past north, a little short of south): all within 90.
  const yaws = [deg(-90), deg(-2), deg(178)];
  const three = coverYaw(yaws);
  for (const y of yaws) assert.ok(off(three, y) <= deg(90) + 1e-9, `${(three * 180) / Math.PI} misses ${(y * 180) / Math.PI}`);
  // Two straight opposite: no facing covers both better than 90; the soonest (the first) is faced.
  const opposite = coverYaw([deg(10), deg(190)]);
  assert.ok(off(opposite, deg(10)) <= deg(90) + 1e-9);
});

test("7l: no straight way out on a shore strip (z1t-s5): a run by the creeper where a lane clear of its body goes on, else none", () => {
  // A strip `wide` across (x 1 - wide .. 0) between a wall and water (x 1 on), closed 1.5 south of the bot; the creeper north.
  const strip = (wide: number): CellAt => (x, y, z) => {
    if (y <= 63) return x >= 1 ? { name: "water", boundingBox: "empty" } : { name: "stone", boundingBox: "block" };
    if (y >= 66) return { name: "air", boundingBox: "empty" };
    if (x <= -wide || (z >= 2 && x <= 0)) return { name: "stone", boundingBox: "block" };
    return x >= 1 ? { name: "water", boundingBox: "empty" } : { name: "air", boundingBox: "empty" };
  };
  const from = { x: 0.5, y: 64, z: 0.5 };
  const creeper = { x: 0.5, y: 64, z: -1.5 };
  assert.equal(bestRun(strip(2), from, creeper)?.out ?? false, false, "no straight run away gets out");
  // Two wide: no lane by it gets out before the wall (the hit and the dash then).
  assert.equal(bestRun(strip(2), from, creeper, SAFE_AT, [], { past: true })?.out ?? false, false);
  // Five wide: a lane by it, north-west, clear of its body all the way.
  const past = bestRun(strip(5), from, creeper, SAFE_AT, [], { past: true });
  assert.ok(past?.out, JSON.stringify(past));
  for (let s = 0; s <= past!.blocks; s += 0.25) {
    const x = from.x - Math.sin(past!.yaw) * s;
    const z = from.z - Math.cos(past!.yaw) * s;
    assert.ok(Math.hypot(x - creeper.x, z - creeper.z) >= PAST_CLEAR - 1e-9, `within ${Math.hypot(x - creeper.x, z - creeper.z).toFixed(2)} at ${s}`);
    assert.ok(x > -4 && x < 1, `on the strip (${x.toFixed(2)})`);
  }
  assert.ok(Math.cos(past!.yaw) > 0.5, `north (yaw ${past!.yaw})`);
});

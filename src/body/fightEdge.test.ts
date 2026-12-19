// Round 7b: the edges of a fight (fightEdge.ts): the drop by the health left, a column's depth, a shooter's way
// across a ravine, the fight's marker; the rim guard's health rule (rimGuard.ts) and the queued jump let go (nav.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { DROP_LOOK, FIGHT_FALL_MARGIN, columnDrop, dropOnTheWay, enterFight, inFight, unsafeDrop } from "./fightEdge";
import { letGoOfTheJump } from "./nav";
import { setReacting } from "./reacting";
import { deadlyAhead, tooDeepColumn } from "./rimGuard";

type Cell = { name: string; boundingBox: string };
const STONE: Cell = { name: "stone", boundingBox: "block" };
const AIR: Cell = { name: "air", boundingBox: "empty" };

/**
 * The site of the server test (edgeFight7b.itest.ts) at feet level 0 = y 100: the ledge x <= 0 (feet 0), a stair
 * x 1 to 4 (feet -1 to -4), the ravine x 5 and 6 down to feet `bottom`, the ledge across x >= 7 (feet -5).
 */
function ravine(bottom = -20, extra: Record<string, Cell> = {}) {
  const feetAt = (x: number): number => (x <= 0 ? 0 : x <= 4 ? -x : x <= 6 ? bottom : -5);
  return (p: Vec3): Cell => {
    const key = `${p.x},${p.y},${p.z}`;
    if (extra[key]) return extra[key];
    return p.y <= 100 + feetAt(p.x) - 1 ? STONE : AIR;
  };
}

test("the drop a fight may not go over, by the health left: 3 hearts kept, never under 4 nor over 21", () => {
  assert.equal(unsafeDrop(20), 18, "full health: 18 hurts 15 and leaves 5");
  assert.equal(unsafeDrop(14.8), 12, "z1m-s2c's 14.8: 12 hurts 9 and leaves 5.8; the ravine's 18 is far past it");
  assert.equal(unsafeDrop(15), 13);
  assert.equal(unsafeDrop(10), 8);
  assert.equal(unsafeDrop(6), 4, "at 6 and less every drop that hurts");
  assert.equal(unsafeDrop(1), 4);
  for (let h = 1; h <= 20; h += 0.5) {
    const n = unsafeDrop(h);
    // The one before it leaves the margin, it does not (unless it is the floor of 4).
    if (n > 4) assert.ok(h - (n - 1 - 3) >= FIGHT_FALL_MARGIN, `at ${h} a drop of ${n - 1} leaves the margin`);
    assert.ok(h - (n - 3) < FIGHT_FALL_MARGIN || n === 4, `at ${h} a drop of ${n} does not`);
  }
});

test("a column's depth: to its first block; lava under it is as deep as any; water and unloaded blocks are no drop", () => {
  const world = ravine();
  // From the stair's last step (feet -4, its floor's level -5) into the ravine (feet -20): 15 open, then the bottom.
  assert.equal(columnDrop(world, 5, 95, 0), 16);
  assert.equal(columnDrop(world, 4, 95, 0), 0, "the step itself");
  assert.equal(columnDrop(world, 3, 98, 0), 2, "from the ledge's level onto the third step");
  assert.equal(columnDrop(ravine(-40), 5, 95, 0), DROP_LOOK, "deeper than the look");
  assert.equal(columnDrop(ravine(-20, { "5,85,0": { name: "lava", boundingBox: "empty" } }), 5, 95, 0), DROP_LOOK, "lava under the open part");
  assert.equal(columnDrop(ravine(-20, { "5,85,0": { name: "water", boundingBox: "empty" } }), 5, 95, 0), 0, "water breaks the fall");
  assert.equal(columnDrop((p) => (p.y < 90 ? null : AIR), 5, 95, 0), 0, "unloaded below");
});

test("a shooter across the ravine: the drop on the way; one on the same ground, behind a wall or a short step down: none", () => {
  const world = ravine();
  const bot = new Vec3(-1.5, 100, 0.5);
  // z1m-s2c: across the ravine on the ledge 5 below.
  assert.equal(dropOnTheWay(world, bot, new Vec3(9.5, 95, 0.5), unsafeDrop(14.8)), 16, "down the stair, from its last step the ravine is 16 deep");
  // On the same ledge, 5 off: nothing between.
  assert.equal(dropOnTheWay(world, bot, new Vec3(-5.5, 100, 0.5), unsafeDrop(14.8)), null);
  // Down the stair only (on its last step): the steps are no drop.
  assert.equal(dropOnTheWay(world, bot, new Vec3(4.5, 96, 0.5), unsafeDrop(14.8)), null);
  // A wall two high between: behind it, not across a drop.
  const walled = ravine(-20, { "1,99,0": STONE, "1,100,0": STONE, "1,101,0": STONE });
  assert.equal(dropOnTheWay(walled, bot, new Vec3(9.5, 95, 0.5), unsafeDrop(14.8)), null);
  // A ravine 6 deep below the stair's last step: the health takes it with the margin at 15 (unsafe from 13), not at
  // 8 (from 6).
  const shallow = ravine(-10);
  assert.equal(dropOnTheWay(shallow, bot, new Vec3(9.5, 95, 0.5), unsafeDrop(15)), null);
  assert.equal(dropOnTheWay(shallow, bot, new Vec3(9.5, 95, 0.5), unsafeDrop(8)), 6);
  // Too far to look.
  assert.equal(dropOnTheWay(world, bot, new Vec3(40, 95, 0.5), unsafeDrop(14.8)), null);
});

test("the rim guard in a fight: the ravine 16 below the stair is a rim at 14.8, not by the deadly rule alone (21)", () => {
  const world = ravine();
  // On the stair's last step, its east rim 0.5 ahead, moving east.
  const atRim = new Vec3(4.5, 96, 0.5);
  const depth = (b: Parameters<typeof columnDrop>[0], x: number, top: number, z: number): number => columnDrop(b, x, top, z);
  assert.equal(deadlyAhead(world, atRim, { x: 1, z: 0 }), false, "by the deadly rule: no rim (16 below the step's floor)");
  assert.equal(deadlyAhead(world, atRim, { x: 1, z: 0 }, tooDeepColumn(depth, 14.8)), true, "by the health: a rim");
  assert.equal(deadlyAhead(world, atRim, { x: -1, z: 0 }, tooDeepColumn(depth, 14.8)), false, "back up the stair");
  assert.equal(deadlyAhead(world, atRim, { x: 0, z: 1 }, tooDeepColumn(depth, 14.8)), false, "along the rim");
  // A ravine 6 deep at full health: no rim; at health 8 a rim.
  assert.equal(deadlyAhead(ravine(-10), atRim, { x: 1, z: 0 }, tooDeepColumn(depth, 20)), false);
  assert.equal(deadlyAhead(ravine(-10), atRim, { x: 1, z: 0 }, tooDeepColumn(depth, 8)), true);
});

test("the fight's marker: mc.attack's chase while it lasts, and the melee reactions", () => {
  const bot = {} as Bot;
  assert.equal(inFight(bot), false);
  const leave = enterFight(bot);
  const inner = enterFight(bot);
  assert.equal(inFight(bot), true);
  inner();
  inner();
  assert.equal(inFight(bot), true, "one leave each");
  leave();
  assert.equal(inFight(bot), false);
  setReacting(bot, "defend");
  assert.equal(inFight(bot), true);
  setReacting(bot, "take_cover");
  assert.equal(inFight(bot), false);
  setReacting(bot, null);
});

test("the jump let go with the one it queued (mineflayer jumps on a queued jump with the key up)", () => {
  const state: Record<string, boolean> = { jump: true };
  const bot = { jumpQueued: true, setControlState: (k: string, v: boolean) => (state[k] = v) } as unknown as Bot & { jumpQueued: boolean };
  letGoOfTheJump(bot);
  assert.equal(state.jump, false);
  assert.equal(bot.jumpQueued, false);
});

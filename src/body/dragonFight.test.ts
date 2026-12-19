// The portal fight (4p): its waiting spot out of the clouds round the portal, and its stand at the sitting dragon out of its breath.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import type { Entity } from "prismarine-entity";
import { GoalOutOfBreath, GoalWaitStand, OUT_OF_REACH_RADIUS, WAIT_RADIUS, comingBreath, headStandCells, sittingDragonGoal, waitingSpot } from "./dragonFight";
import { islandKnobs } from "./dragon";
import { outOfLandingReach } from "./dragonReach";

const block = (name: string): Block => ({ name, boundingBox: name === "air" ? "empty" : "block" }) as unknown as Block;

/** End stone up to y `floor` everywhere (60: the feet at 61). The dragon's phase is its entity data's 16th. */
function botAt(feet: Vec3, floor = 60): Bot {
  const registry = { entitiesByName: { ender_dragon: { metadataKeys: [...Array.from({ length: 16 }, (_, i) => `k${i}`), "phase"] } } };
  return { entity: { position: feet }, entities: {}, registry, blockAt: (p: Vec3) => block(p.y <= floor ? "end_stone" : "air"), on: () => undefined } as unknown as Bot;
}
const PHASE_AT = 16;

test("the waiting spot: on the bot's side of the portal; round the portal out of a fireball's cloud there, the nearest way", () => {
  const bot = botAt(new Vec3(9.5, 61, 0.5));
  const open = waitingSpot(bot, []);
  assert.ok(Math.abs(open.x - WAIT_RADIUS) < 0.1 && Math.abs(open.z - 0.06 * WAIT_RADIUS) < 0.6, JSON.stringify(open));
  // A fireball's cloud of radius 3.5 growing 0.13 a second at the spot: out of the radius it has in
  // 15 s and a block, 6.45 from its middle, the least turn round the portal that gets there.
  const cloud = { id: 7, position: new Vec3(9, 61, 0), radius: 3.5, growth: 0.13 };
  const spot = waitingSpot(bot, [cloud]);
  const fromCloud = Math.hypot(Math.floor(spot.x) + 0.5 - 9, Math.floor(spot.z) + 0.5 - 0);
  assert.ok(Math.abs(Math.hypot(spot.x, spot.z) - WAIT_RADIUS) < 0.01, "still WAIT_RADIUS out");
  assert.ok(fromCloud > 6.45, `${fromCloud} from the cloud's middle: ${JSON.stringify(spot)}`);
  const turned = Math.abs(Math.atan2(spot.z, spot.x) - Math.atan2(0.5, 9.5));
  assert.ok(turned < (60 * Math.PI) / 180, `turned ${((turned * 180) / Math.PI).toFixed(0)} degrees`);
  // A cloud elsewhere round the portal changes nothing.
  const far = waitingSpot(bot, [{ ...cloud, position: new Vec3(-9, 61, 0) }]);
  assert.deepEqual(far, open);
});

test("11b: the waiting spot on ground out of the landing reach: the nearest round the portal 9 out, else 14.5 out on the bot's bearing", () => {
  // The island as it is: its western half at 65 to 67 by the portal (feet 66 here), the eastern at 61 to 64 (61 here).
  const island = (feet: Vec3, westFloor = 65): Bot => {
    const bot = botAt(feet);
    (bot as unknown as { blockAt: (p: Vec3) => Block }).blockAt = (p: Vec3) => block(p.y <= (p.x < 0 ? westFloor : 60) ? "end_stone" : "air");
    return bot;
  };
  // g3lean1-s1's stand: (-7.5, 66, -7.5), 10.6 out at feet 66, in the reach of the landing dragon.
  assert.equal(outOfLandingReach({ x: -7.5, y: 66, z: -7.5 }), false);
  // From the west (225 degrees), round to the nearest bearing whose ground 9 out is low: here 270 (the cell at x 0), 45
  // degrees on, the first low one of the steps a 24th of a turn apart either way. 21g (islandKnobs, docs/phases/21g.md): the
  // cells beside the spot's low too (lowGroundAt: no hole), so 285, the first whose cells beside it are all east of x 0.
  const west = waitingSpot(island(new Vec3(-20.5, 66, -20.5)), []);
  assert.ok(Math.abs(Math.hypot(west.x, west.z) - WAIT_RADIUS) < 0.01, JSON.stringify(west));
  const bearing = islandKnobs.on ? 75 : 90;
  assert.ok(Math.abs((Math.atan2(west.z, west.x) * 180) / Math.PI + bearing) < 0.01, `bearing ${(Math.atan2(west.z, west.x) * 180) / Math.PI}`);
  assert.ok(west.x >= 0, "on the low side");
  // East, the ground at 61: as before.
  const east = waitingSpot(island(new Vec3(20.5, 61, 0.5)), []);
  assert.ok(Math.abs(east.x - WAIT_RADIUS) < 0.1 && Math.abs(east.z) < 0.6, JSON.stringify(east));
  // No low ground 9 out anywhere (the floor at 65 all round): 14.5 out on the bot's bearing.
  const high = island(new Vec3(-20.5, 66, -20.5), 65);
  (high as unknown as { blockAt: (p: Vec3) => Block }).blockAt = (p: Vec3) => block(p.y <= 65 ? "end_stone" : "air");
  const out = waitingSpot(high, []);
  assert.ok(Math.abs(Math.hypot(out.x, out.z) - OUT_OF_REACH_RADIUS) < 0.01, JSON.stringify(out));
  assert.ok(Math.abs(Math.atan2(out.z, out.x) - Math.atan2(-20.5, -20.5)) < 0.01, "on the bot's bearing");
  // The reach as the reflex reckons it: more than 12.5 out, or the feet at 64 or lower.
  assert.equal(outOfLandingReach({ x: 9.5, y: 64, z: 0.5 }), true);
  assert.equal(outOfLandingReach({ x: 9.5, y: 65, z: 0.5 }), false);
  assert.equal(outOfLandingReach({ x: -12.6, y: 67, z: 0.5 }), true);
  assert.equal(outOfLandingReach({ x: -12.3, y: 67, z: 0.5 }), false);
  // Its stand: within 1.5 of the spot on its ground, and out of the reach (12.5 and half a block to spare across).
  const stand = new GoalWaitStand(out.x, 66, out.z);
  const cell = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x: Math.floor(x), y, z: Math.floor(z) });
  assert.equal(stand.isEnd(cell(out.x, 66, out.z)), true, "the spot's own cell");
  const inward = { x: (out.x * 12.4) / OUT_OF_REACH_RADIUS, z: (out.z * 12.4) / OUT_OF_REACH_RADIUS };
  assert.equal(stand.isEnd(cell(inward.x, 66, inward.z)), false, "12.4 out: in the reach");
  assert.equal(stand.isEnd(cell(out.x, 69, out.z)), false, "3 above the spot's ground");
  const low = new GoalWaitStand(9, 61, 0.5);
  assert.equal(low.isEnd({ x: 9, y: 61, z: 0 }), true);
  const step = new GoalWaitStand(9, 64, 0.5);
  assert.equal(step.isEnd({ x: 9, y: 64, z: 0 }), true);
  assert.equal(step.isEnd({ x: 9, y: 65, z: 0 }), false, "a block higher: in the reach");
});

test("at the sitting dragon: its breath over the stand under the head means waiting out of it; a stand above the breath is one; none, the head", () => {
  // Sitting at 69 on the portal, its head east (the client's head 6.5 out at 68, the stand a block back).
  const dragon = { id: 3, name: "ender_dragon", position: new Vec3(0.5, 69, 0.5), yaw: Math.PI / 2 } as unknown as Entity;
  const cells = headStandCells(dragon);
  assert.ok(cells.length > 0 && cells.every((c) => c.y === 65 && c.x >= 4 && c.x <= 7), JSON.stringify(cells));
  const bot = botAt(new Vec3(6.5, 65, 0.5));
  assert.equal(sittingDragonGoal(bot, dragon, []).kind, "head");
  // Its breath: radius 5, 2.5 out in front of the head, on the ground there. The ground at 64 (the
  // cloud at the feet's height of a stand at 65): every stand is in it.
  const puff = { id: 9, position: new Vec3(9.5, 65, 0.5), radius: 5, growth: 0 };
  const covered = sittingDragonGoal(bot, dragon, [puff]);
  assert.equal(covered.kind, "breath");
  const out = covered.goal as GoalOutOfBreath;
  assert.equal(out.isEnd({ x: 6, y: 65, z: 0 } as never), false, "the stand is in it");
  assert.equal(out.isEnd({ x: 2, y: 65, z: 0 } as never), true, "7.5 from its middle, low enough for the reach");
  assert.equal(out.isEnd({ x: 2, y: 67, z: 0 } as never), false, "out of it but in the dragon's reach");
  assert.ok(out.heuristic({ x: 6, y: 65, z: 0 } as never) > 0 && out.heuristic({ x: 2, y: 65, z: 0 } as never) === 0);
  // The ground in front of the head at 61 (a pit): the cloud at 62, the stand at 65 above its box.
  assert.equal(sittingDragonGoal(bot, dragon, [{ ...puff, position: new Vec3(9.5, 62, 0.5) }]).kind, "head");
});

test("its breath begun, before the cloud comes: where the game will put it, and the stand left for it at once", () => {
  const metadata: unknown[] = [];
  const dragon = { id: 3, name: "ender_dragon", position: new Vec3(0.5, 69, 0.5), yaw: Math.PI / 2, metadata } as unknown as Entity;
  // The floor at 64: the stand under the head at 65 is at the cloud's height.
  const bot = botAt(new Vec3(6.5, 65, 0.5), 64);
  metadata[PHASE_AT] = 6;
  assert.equal(comingBreath(bot, dragon), null, "looking about: no breath");
  assert.equal(sittingDragonGoal(bot, dragon, []).kind, "head");
  metadata[PHASE_AT] = 5;
  const coming = comingBreath(bot, dragon)!;
  // The client's head at (7, 68, 0.5); 2.5 out in front of it, on the floor at 64.
  // Radius 5, taken 1.5 wider: its place foreseen from the client's head is off by a block or so.
  assert.deepEqual([coming.position.x, coming.position.y, coming.position.z, coming.radius].map((v) => Math.round(v * 100) / 100), [9.5, 65, 0.5, 6.5]);
  assert.equal(sittingDragonGoal(bot, dragon, []).kind, "breath", "left before the cloud comes");
  // Its cloud there: the same, not counted twice.
  const there = sittingDragonGoal(bot, dragon, [{ id: 9, position: new Vec3(9.4, 65, 0.6), radius: 5, growth: 0 }]);
  assert.equal(there.clouds.length, 1);
});

// Round 19d (docs/phases/19d.md): mc.attack's edge rule at a kind that pushes (attackRim.ts): the kinds, 11d's reading of a
// hoglin's open blow on z19e-s6's shelf (fixtures/sites/19d-z19e-s6-rim, read offline from the death world), the steps ahead
// of the chase, the chase's key hold and its switch, and the words of a give-up.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { ATTACK_RIM_LOOK, attackRimKnobs, holdOutOfThePush, pushAhead, pushKind, rimHeldWords, rimPushAt, standAhead } from "./attackRim";
import { readSite, siteLookup } from "./testing/siteFixture";

type Cell = { name: string; boundingBox: string };
const STONE: Cell = { name: "stone", boundingBox: "block" };
const AIR: Cell = { name: "air", boundingBox: "empty" };

const shelf = siteLookup(readSite("19d-z19e-s6-rim")) as unknown as (p: Vec3) => Cell | null;
/** The run's hoglin (its blows' records at 173.24 and 173.41 min) and where the model's program began. */
const HOGLIN = { x: 1029.3, y: 58, z: 2114, name: "hoglin" };
const START = { x: 1024.4, y: 59, z: 2113.8 };

test("19d: the kinds that push are KIND_PUSH_KEEP's (a hoglin, a zoglin); no other", () => {
  assert.ok(pushKind("hoglin"));
  assert.ok(pushKind("zoglin"));
  for (const name of ["zombie", "piglin", "wither_skeleton", "ravager", "enderman", "toString", "", undefined]) assert.ok(!pushKind(name), String(name));
});

test("19d: on z19e-s6's shelf the hoglin's open blow carries the bot over from where its blow came, and on the ledge's rim, not from the start", () => {
  assert.ok(!rimPushAt(shelf, START, HOGLIN, 20), "where the program began: the shelf behind the bot");
  assert.ok(!rimPushAt(shelf, { x: 1026.5, y: 59, z: 2113.6 }, HOGLIN, 20), "two blocks on along the run's way");
  assert.ok(rimPushAt(shelf, { x: 1027.5, y: 59, z: 2114.5 }, HOGLIN, 20), "where the blow came (173.41 min)");
  assert.ok(rimPushAt(shelf, { x: 1027.9, y: 57, z: 2118.1 }, HOGLIN, 20), "the ledge's rim the blow threw it onto");
  assert.ok(!rimPushAt(shelf, { x: 1027.9, y: 57, z: 2118.1 }, { ...HOGLIN, x: 1027.9 + ATTACK_RIM_LOOK + 0.5, z: 2118.1 }, 20), "a hoglin further than the look");
  assert.ok(!rimPushAt(shelf, { x: 1027.9, y: 57, z: 2118.1 }, { ...HOGLIN, y: 61 }, 20), "a hoglin 4 above");
});

test("19d: the chase's steps along the run's way: clear until the step before the blow's stand", () => {
  const way = [[1024.4, 2113.8], [1025.0, 2113.7], [1025.5, 2113.5], [1026.0, 2113.5], [1026.5, 2113.6], [1027.0, 2113.9], [1027.2, 2114.0], [1027.4, 2114.3]];
  const ahead = way.slice(1).map(([x, z], i) => pushAhead(shelf, { x: way[i][0], y: 59, z: way[i][1] }, { x: x - way[i][0], z: z - way[i][1] }, HOGLIN, 20));
  assert.deepEqual(ahead, [false, false, false, false, false, true, true], "held from (1027.0, 2113.9) on, 2.3 off the hoglin");
  assert.ok(!pushAhead(shelf, START, { x: 0, z: 0 }, HOGLIN, 20), "no way: no step");
});

test("19d: a step ahead stands a step up with room, a step down to 2, else at the feet's level", () => {
  const world = (p: Vec3): Cell => {
    // feet at 0 for x < 2; a step up (feet 1) for 2 <= x < 4; a drop of 2 (feet -1) for 4 <= x < 6; a deep hole beyond.
    const floor = p.x < 2 ? -1 : p.x < 4 ? 0 : p.x < 6 ? -2 : -40;
    return p.y <= floor ? STONE : AIR;
  };
  assert.deepEqual(standAhead(world, { x: 1.5, y: 0, z: 0.5 }, { x: 1, z: 0 }, 0.6), { x: 2.1, y: 1, z: 0.5 });
  const down = standAhead(world, { x: 3.5, y: 1, z: 0.5 }, { x: 1, z: 0 }, 0.6);
  assert.equal(down.y, -1, "a drop of 2: its floor");
  const deep = standAhead(world, { x: 5.5, y: -1, z: 0.5 }, { x: 1, z: 0 }, 0.6);
  assert.equal(deep.y, -1, "deeper than 2: the feet's level, the rim guard's");
  const wall = (p: Vec3): Cell => (p.y <= -1 || p.x >= 2 ? STONE : AIR);
  assert.equal(standAhead(wall, { x: 1.5, y: 0, z: 0.5 }, { x: 1, z: 0 }, 0.6).y, 0, "a wall: no step up");
});

/** A bot for the hold: on `shelf`, walking with the pathfinder along `way`, forward held. */
function walker(pos: { x: number; y: number; z: number }, way: { x: number; z: number }, moving = true) {
  const controls: Record<string, boolean> = { forward: true, sprint: true, jump: false };
  const events: unknown[] = [];
  const bot = {
    entity: { onGround: true, position: new Vec3(pos.x, pos.y, pos.z), velocity: new Vec3(way.x, 0, way.z), yaw: 0 },
    health: 20,
    pathfinder: { isMoving: () => moving },
    getControlState: (k: string) => !!controls[k],
    setControlState: (k: string, v: boolean) => void (controls[k] = v),
    blockAt: (p: Vec3) => shelf(p),
    emit: (_e: string, what: unknown) => void events.push(what)
  } as unknown as Bot;
  return { bot, controls, events };
}

test("19d: the chase's keys let go before the step into the hoglin's push; walking clear, standing, the knob off: not", () => {
  const at = new Vec3(HOGLIN.x, HOGLIN.y, HOGLIN.z);
  const hoglin = { name: "hoglin", position: at } as never;
  const held = walker({ x: 1027.0, y: 59, z: 2113.9 }, { x: 0.14, z: 0.07 });
  assert.ok(holdOutOfThePush(held.bot, hoglin));
  assert.deepEqual([held.controls.forward, held.controls.sprint], [false, false]);
  assert.equal(held.events.length, 1);
  const clear = walker({ x: 1025.0, y: 59, z: 2113.7 }, { x: 0.2, z: -0.05 });
  assert.ok(!holdOutOfThePush(clear.bot, hoglin));
  assert.ok(clear.controls.forward);
  assert.ok(!holdOutOfThePush(walker({ x: 1027.0, y: 59, z: 2113.9 }, { x: 0.14, z: 0.07 }, false).bot, hoglin), "the pathfinder not walking (the step out's own keys)");
  assert.ok(!holdOutOfThePush(walker({ x: 1027.0, y: 59, z: 2113.9 }, { x: 0.14, z: 0.07 }).bot, { name: "zombie", position: at } as never), "a zombie's push is 10v's");
  attackRimKnobs.on = false;
  try {
    assert.ok(!holdOutOfThePush(walker({ x: 1027.0, y: 59, z: 2113.9 }, { x: 0.14, z: 0.07 }).bot, hoglin), "the line");
  } finally {
    attackRimKnobs.on = true;
  }
});

test("19d: the give-up's words say the edge, the push and what to do", () => {
  const words = rimHeldWords("hoglin", 8);
  assert.match(words, /^hoglin not attacked at a deadly edge: for 8 s/);
  assert.match(words, /throws up to 6 blocks/);
  assert.match(words, /let it come to the bot back from the edge, or leave it$/);
});

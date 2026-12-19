// 6b, item 1: the fall off the basalt delta's corner (deltaFall.itest.ts has the server's side).
import { EventEmitter } from "node:events";
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { fellShortOf } from "./fortressSearch";
import { DRIFT_DONE, driftOverEdge, fellError, holdTheDriftAtEdges, hurtingColumn, hurtingDropAhead, watchWalkFall, WALK_FALL } from "./nav";

type Cell = { name: string; boundingBox: string };
const AIR: Cell = { name: "air", boundingBox: "empty" };
const BASALT: Cell = { name: "basalt", boundingBox: "block" };
const LAVA: Cell = { name: "lava", boundingBox: "empty" };

/**
 * The run's corner as server 2 reads it (`6b/site-fall.json`), the bot's digs made: the slope's floor at
 * y 64 for x <= 2143 and z <= 1165 (and further west), open south and east down to the lava sea (y 31 and
 * below) with nothing between.
 */
function delta(p: Vec3): Cell {
  if (p.y <= 31) return LAVA;
  if (p.y === 64 && p.x <= 2143 && p.z <= 1165) return BASALT;
  if (p.y === 64 && p.x <= 2139 && p.z <= 1166) return BASALT;
  return AIR;
}

test("hurtingColumn (6b): the corner's south and east cells drop to the lava sea, the corner and a step of 2 do not hurt", () => {
  assert.equal(hurtingColumn(delta, 2143, 64, 1166), true, "south of the corner: 33 down to lava");
  assert.equal(hurtingColumn(delta, 2144, 64, 1165), true, "east of the corner");
  assert.equal(hurtingColumn(delta, 2143, 64, 1165), false, "the corner itself");
  const step = (p: Vec3): Cell => (p.y === 62 ? BASALT : AIR);
  assert.equal(hurtingColumn(step, 0, 64, 0), false, "a drop of 2 onto a floor");
  const four = (p: Vec3): Cell => (p.y === 60 ? BASALT : AIR);
  assert.equal(hurtingColumn(four, 0, 64, 0), true, "a drop of 4 hurts");
  const water = (p: Vec3): Cell => (p.y === 50 ? { name: "water", boundingBox: "empty" } : AIR);
  assert.equal(hurtingColumn(water, 0, 64, 0), false, "into water");
});

test("driftOverEdge (6b): the run's landing at z 1166.18 with 0.117 a tick south slides off the corner; slow, or along it, it does not", () => {
  // The drift test's first ground tick (deltaFall.itest): the speed left would carry the box past z 1166.3.
  const off = driftOverEdge(delta, { x: 2143.5, y: 65, z: 1166.18 }, { x: 0, z: 0.117 });
  assert.deepEqual(off && { x: off.x, y: off.y, z: off.z }, { x: 2143, y: 64, z: 1166 });
  assert.equal(driftOverEdge(delta, { x: 2143.5, y: 65, z: 1165.5 }, { x: 0, z: 0.05 }), null, "a little drift from the middle stays on it");
  assert.equal(driftOverEdge(delta, { x: 2143.5, y: 65, z: 1166.18 }, { x: 0, z: DRIFT_DONE / 2 }), null, "a drift that is done");
  assert.equal(driftOverEdge(delta, { x: 2143.5, y: 65, z: 1165.5 }, { x: -0.2, z: 0 }), null, "west, along the floor");
  // A drop that does not hurt is no reason: a ledge 2 high.
  const ledge = (p: Vec3): Cell => (p.y === 64 && p.z <= 0 ? BASALT : p.y === 62 ? BASALT : AIR);
  assert.equal(driftOverEdge(ledge, { x: 0.5, y: 65, z: 0.2 }, { x: 0, z: 0.15 }), null);
});

test("hurtingDropAhead (6b): from the step above the corner, facing south, the lava sea's drop lies ahead; facing west the slope does not", () => {
  // The bot on (2143, 65, 1164) at y 66 (the slope's floor there: a block more under it).
  const above = (p: Vec3): Cell => (p.y === 65 && p.x === 2143 && p.z === 1164 ? BASALT : p.y === 65 && p.x <= 2142 ? BASALT : delta(p));
  // mineflayer's yaw: south (+z) is pi, west (-x) is pi / 2.
  assert.equal(hurtingDropAhead(above, { x: 2143.5, y: 66, z: 1164.5 }, Math.PI), true);
  assert.equal(hurtingDropAhead(above, { x: 2143.5, y: 66, z: 1164.5 }, Math.PI / 2), false);
});

test("fellShortOf (6b): a walk that ends 36 below its start and its vantage is not ok; one down to its vantage is", () => {
  assert.match(fellShortOf(65, 28, { x: 2132, y: 65, z: 1184 }) ?? "", /^ended 37 below its start/);
  assert.equal(fellShortOf(73, 65, { x: 2157, y: 65, z: 1177 }), undefined, "down to a vantage 8 below");
  assert.equal(fellShortOf(65, 62, { x: 2132, y: 65, z: 1184 }), undefined, "a step or two down");
});

test("fellError (6b): says the fall, from where to where, into what, and what the walk said after it", () => {
  const e = fellError("goTo (2132, 65, 1184)", { from: { x: 2143.7, y: 65, z: 1166.3 }, to: { x: 2143.7, y: 29.1, z: 1166.5 }, blocks: 35.9, landedIn: "lava", ticks: [] }, "no path from (2143.7, 28, 1166.5)");
  assert.equal(e.code, "failed");
  assert.equal(e.message, "goTo (2132, 65, 1184): fell 36 blocks into lava, from (2143.7, 65, 1166.3) to (2143.7, 29.1, 1166.5); then no path from (2143.7, 28, 1166.5)");
  assert.equal((e.data.fell as { blocks: number }).blocks, 35.9);
});

/** A bot as far as the guards read it: an entity, keys, blocks, physics ticks. */
function fakeBot(blockAt: (p: Vec3) => Cell) {
  const bot = new EventEmitter() as EventEmitter & Record<string, unknown>;
  const controlState: Record<string, boolean> = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };
  const writes: string[] = [];
  bot.controlState = controlState;
  bot.setControlState = (control: string, state: boolean) => {
    writes.push(`${control}=${state}`);
    controlState[control] = state;
  };
  bot.entity = { position: new Vec3(2143.5, 65, 1166.18), velocity: new Vec3(0, 0, 0.117), onGround: true, isInWater: false, isInLava: false };
  bot.blockAt = blockAt;
  return { bot, controlState, writes, entity: bot.entity as { position: Vec3; velocity: Vec3; onGround: boolean; isInLava: boolean; isInWater: boolean } };
}

test("holdTheDriftAtEdges (6b): no key, on the ground, drifting off the corner: sneak held, let go once the drift is done", () => {
  const { bot, controlState, entity } = fakeBot(delta);
  const holds: string[] = [];
  bot.on("edge_hold", (w: string) => holds.push(w));
  const tick = holdTheDriftAtEdges(bot as never);
  tick();
  assert.equal(controlState.sneak, true, "held");
  assert.equal(holds.length, 1);
  // The edge holds the body; the speed dies away.
  entity.velocity = new Vec3(0, 0, 0.01);
  tick();
  assert.equal(controlState.sneak, true, "still drifting");
  entity.velocity = new Vec3(0, 0, 0.001);
  tick();
  assert.equal(controlState.sneak, false, "the drift done: let go");
});

test("holdTheDriftAtEdges (6b): never with a key held, nor in the air; a sneak of someone else's never let go", () => {
  const { bot, controlState, entity } = fakeBot(delta);
  const tick = holdTheDriftAtEdges(bot as never);
  controlState.forward = true;
  tick();
  assert.equal(controlState.sneak, false, "the walk's own keys: not this guard's");
  controlState.forward = false;
  entity.onGround = false;
  tick();
  assert.equal(controlState.sneak, false, "in the air: nothing to hold on");
  entity.onGround = true;
  tick();
  assert.equal(controlState.sneak, true);
  // Another writer takes sneak over (a lava bridge's routine): the guard lets it be.
  (bot.setControlState as (c: string, s: boolean) => void)("sneak", true);
  controlState.back = true;
  tick();
  assert.equal(controlState.sneak, true, "theirs now");
});

test("watchWalkFall (6b): a drop of 36 into lava is kept; the walk's own steps are not; paused, a boat's ride is not", () => {
  const { bot, entity } = fakeBot(delta);
  entity.velocity = new Vec3(0, 0, 0);
  const watch = watchWalkFall(bot as never);
  const step = (y: number, ground: boolean, lava = false): void => {
    entity.position = new Vec3(2143.5, y, 1166.3);
    entity.onGround = ground;
    entity.isInLava = lava;
    bot.emit("physicsTick");
  };
  step(65, true);
  step(64.5, false);
  step(64, true);
  assert.equal(watch.fell(), null, "a step down of 1");
  watch.pause(true);
  for (let y = 64; y >= 40; y -= 2) step(y, false);
  step(40, true);
  watch.pause(false);
  assert.equal(watch.fell(), null, "a boat's ride is no fall");
  step(40, true);
  for (let y = 40; y >= 4; y -= 3) step(y, false);
  step(4, false, true);
  const fell = watch.fell();
  assert.ok(fell && fell.blocks >= WALK_FALL && fell.landedIn === "lava", JSON.stringify(fell));
  watch.stop();
  assert.equal(bot.listenerCount("physicsTick"), 0);
});

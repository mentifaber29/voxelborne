// 16m (docs/phases/16m.md, lavaCellStep.ts): z15i-s11's portal room as 15j's fixture has it, with the lava 16e's cave rep met
// beside the stairs (the corner pool let out by its rim's infested brick): the bot where that rep stood 20 minutes,
// (-13937.2, -16.5, -2497.3), on the low step of the first stair, its middle over the lava's cell beside it. Offline: the
// two readings of "in lava", the pure decision, mineflayer-pathfinder's planner and its walk's simulation from there, and
// the step itself with the body's physics (prismarine-physics, as mineflayer moves the bot).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { boxInLava } from "./lavaFlow";
import { STEP_TICKS, lavaCellStepKnobs, lavaReadBeside, readInLava } from "./lavaCellStep";
import { intoTheMiddle, setupNavigation } from "./nav";
import { readSite } from "./testing/siteFixture";
import { siteBot, siteWorld, type SiteWorld } from "./testing/siteWorld";

/* eslint-disable @typescript-eslint/no-require-imports */
const mcData = require("minecraft-data")("1.21.11");
const BlockFor = require("prismarine-block")(require("prismarine-registry")("1.21.11"));
const physicsModule = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] })) as {
  Physics: (data: unknown, world: unknown) => { simulatePlayer: (s: unknown, w: unknown) => void };
  PlayerState: new (bot: unknown, control: Record<string, boolean>) => { apply: (bot: unknown) => void; isInLava: boolean };
};
/* eslint-enable @typescript-eslint/no-require-imports */

const HUNG = new Vec3(-13937.2, -16.5, -2497.3);
/** The frame the search walked to from there ("to the frames at (-13932, -15, -2499)"). */
const FRAME = { x: -13932, y: -15, z: -2499 };

/** z15i-s11's stronghold; with `lava`, the corner pool's run as 16e's rep had it (its rim's brick gone). */
function room(lava: boolean): SiteWorld {
  const w = siteWorld(readSite("15j-z15i-s11-stronghold"), () => "minecraft:deepslate");
  if (lava) {
    const set = (x: number, z: number, level: number): void => w.setBlockStateId(new Vec3(x, -17, z), BlockFor.fromString(`minecraft:lava[level=${level}]`, 0).stateId);
    set(-13938, -2500, 2);
    set(-13938, -2499, 4);
    set(-13938, -2498, 6);
    set(-13937, -2499, 6);
    set(-13939, -2499, 6);
  }
  return w;
}
const lookupOf = (w: SiteWorld) => (p: Vec3) => w.getBlock(p) as never;

/** A bot in the room with the body's walk (setupNavigation: the pathfinder, its moves and the body's rules). */
function plannerBot(w: SiteWorld, at: Vec3): Bot {
  const bot = siteBot(w, at) as unknown as Record<string, unknown> & { registry: Bot["registry"]; entity: Record<string, unknown> };
  Object.assign(bot.entity, { onGround: true, velocity: new Vec3(0, 0, 0), height: 1.8, width: 0.6 });
  const items = [["cobblestone", 64], ["iron_pickaxe", 1]].map(([n, c]) => ({ name: n, count: c, type: bot.registry.itemsByName[n as string].id }));
  const quiet = (): undefined => undefined;
  Object.assign(bot, {
    entities: {}, health: 20, food: 20, heldItem: null, controlState: {}, setControlState: quiet, clearControlStates: quiet, getMaxListeners: () => 20, setMaxListeners: quiet,
    removeListener: quiet, once: quiet, prependListener: quiet, addListener: quiet, emit: quiet, inventory: { slots: [], items: () => items }, _client: { on: quiet, write: quiet }
  });
  (bot.world as unknown as { raycast: () => null }).raycast = () => null;
  bot.loadPlugin = (plugin: (b: unknown) => void) => plugin(bot);
  setupNavigation(bot as unknown as Bot);
  return bot as unknown as Bot;
}

function plan(bot: Bot, goal: goals.Goal): { status: string; visited: number } {
  const pf = bot.pathfinder as unknown as { movements: unknown; getPathFromTo: (m: unknown, p: Vec3, g: unknown, o: { timeout: number }) => Generator<{ result: { status: string; visitedNodes: number } }> };
  const gen = pf.getPathFromTo(pf.movements, bot.entity.position, goal, { timeout: 5000 });
  let r = gen.next().value.result;
  while (r.status === "partial") r = gen.next().value.result;
  return { status: r.status, visited: r.visitedNodes };
}

/** The body's physics in `w` from `at`, the look's yaw and forward held each tick until `until` or `ticks`: where it went. */
function walkBody(w: SiteWorld, at: Vec3, yaw: number, ticks: number, until: (p: Vec3) => boolean): { ticks: number; end: Vec3; serverInLava: number; clientInLava: number; track: Vec3[] } {
  const physics = physicsModule.Physics(mcData, w);
  const control = { forward: true, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };
  const bot = {
    version: "1.21.11", registry: mcData, jumpTicks: 0, jumpQueued: false, fireworkRocketDuration: 0, inventory: { slots: [] }, controlState: control,
    entity: { position: at.clone(), velocity: new Vec3(0, -0.0784000015258789, 0), onGround: true, isInWater: false, isInLava: false, isInWeb: false, isCollidedHorizontally: false, isCollidedVertically: true, elytraFlying: false, yaw, pitch: 0, attributes: {}, effects: {}, height: 1.8 }
  };
  const track: Vec3[] = [];
  let serverInLava = 0;
  let clientInLava = 0;
  let t = 0;
  for (; t < ticks && !until(bot.entity.position); t++) {
    const state = new physicsModule.PlayerState(bot, { ...control });
    physics.simulatePlayer(state, { getBlock: (p: Vec3) => w.getBlock(p) });
    state.apply(bot);
    track.push(bot.entity.position.clone());
    if (boxInLava(lookupOf(w), bot.entity.position)) serverInLava++;
    if (bot.entity.isInLava) clientInLava++;
  }
  return { ticks: t, end: bot.entity.position.clone(), serverInLava, clientInLava, track };
}

test("16m the two readings: on the step the client's physics reads the body in the lava beside (its cells), the server does not (its top under the feet)", () => {
  const w = room(true);
  const at = lookupOf(w);
  assert.equal(w.getBlock(new Vec3(-13937, -17, -2498))?.name, "stone_brick_stairs", "the first stair");
  assert.equal(w.getBlock(new Vec3(-13938, -17, -2498))?.name, "lava", "the run of lava beside it, its middle's cell");
  assert.equal(readInLava(at, HUNG), true, "the client's reading");
  assert.equal(boxInLava(at, HUNG), false, "the server's test");
  // prismarine-physics itself, one tick standing: in lava (the reading the plugin's walk gives up on).
  const one = walkBody(w, HUNG, 0, 1, () => false);
  assert.equal(one.clientInLava, 1, "prismarine-physics: in lava");
  assert.equal(one.serverInLava, 0);
  // The room as generated: neither.
  const dry = room(false);
  assert.equal(readInLava(lookupOf(dry), HUNG), false);
});

test("16m lavaReadBeside: the stair it stands on there; none in the dry room, off the ground, in lava, or up on the stair's high half", () => {
  const w = room(true);
  const step = lavaReadBeside(w, HUNG, true);
  assert.ok(step, "a step");
  assert.equal(step!.x, -13937);
  assert.equal(step!.y, -17);
  assert.ok([-2498, -2497].includes(step!.z), String(step));
  assert.equal(lavaReadBeside(room(false), HUNG, true), null, "no lava beside");
  assert.equal(lavaReadBeside(w, HUNG, false), null, "in the air");
  assert.equal(lavaReadBeside(w, { x: -13936.79, y: -16, z: -2497.36 }, true), null, "on the high half (where the step ends)");
  // A source beside instead of the thin run: its top over the feet, the server's test reads it too (the escape's, not a step).
  const pool = room(true);
  pool.setBlockStateId(new Vec3(-13938, -17, -2498), BlockFor.fromString("minecraft:lava[level=0]", 0).stateId);
  assert.equal(boxInLava(lookupOf(pool), HUNG), true);
  assert.equal(lavaReadBeside(pool, HUNG, true), null, "in lava");
});

test("16m the cause: from where 16e's rep stood the planner finds no move (one node, the lava's cell its start); the room dry, a way", () => {
  const goal = new goals.GoalNear(FRAME.x, FRAME.y, FRAME.z, 3.5);
  const line = plan(plannerBot(room(true), HUNG), goal);
  assert.equal(line.status, "noPath");
  assert.equal(line.visited, 1, "the start's cell only");
  assert.equal(plan(plannerBot(room(false), HUNG), goal).status, "success");
});

test("16m the step: forward toward the stair's middle, out of the client's reading in under STEP_TICKS, up on its high half, never in lava; from there a way to the frames", () => {
  const w = room(true);
  const to = lavaReadBeside(w, HUNG, true)!.offset(0.5, 0, 0.5);
  const yaw = Math.atan2(-(to.x - HUNG.x), -(to.z - HUNG.z));
  const step = walkBody(w, HUNG, yaw, STEP_TICKS, (p) => !readInLava(lookupOf(w), p));
  assert.ok(step.ticks < STEP_TICKS, `out of the reading in ${step.ticks} ticks at ${step.end}`);
  assert.equal(step.serverInLava, 0, "never in lava by the server's test");
  assert.equal(step.end.y, -16, "on the stair's high half");
  assert.ok(step.track.every((p) => p.x >= HUNG.x - 1e-9), "east only, toward the stair");
  const after = plan(plannerBot(w, step.end), new goals.GoalNear(FRAME.x, FRAME.y, FRAME.z, 3.5));
  assert.equal(after.status, "success", "the walk to the frames planned from there");
});

test("16m intoTheMiddle (the wedged walk's set onto its cell's middle): not into the lava's cell from the step (16m's first version came down there)", () => {
  const w = room(true);
  const fake = (): Bot => ({ entity: { position: HUNG.clone(), velocity: new Vec3(0.01, 0, 0) }, blockAt: (p: Vec3) => w.getBlock(p) }) as unknown as Bot;
  const kept = fake();
  assert.match(intoTheMiddle(kept), /^left at .*in lava/);
  assert.deepEqual([kept.entity.position.x, kept.entity.position.z], [HUNG.x, HUNG.z], "where it was, on the step");
  try {
    lavaCellStepKnobs.on = false;
    const line = fake();
    assert.match(intoTheMiddle(line), /^from .* to the middle$/);
    assert.deepEqual([line.entity.position.x, line.entity.position.z], [-13937.5, -2497.5], "off: over the lava's cell, off the step");
  } finally {
    lavaCellStepKnobs.on = true;
  }
});

// Round swim1 (docs/phases/swim1.md): the stroke's pure rules (swimFast.ts) and the body's swim at the surface offline, on
// mineflayer's own physics over a sea built in memory (the jump lab's world): the line floats at 2.2 b/s, the stroke with the
// game's pose rule (swimFastKnobs.pose) lies at the surface with its eyes out at 3.6 b/s and more.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { eyeWater } from "./breathing";
import { airPushOver, BAND_HIGH, BAND_LOW, boxOverGround, deepEnough, DIVE_DEPTH, DROWNED_AHEAD, drownedAhead, headingPush, SPRINT_FLAG, sprintEnded, passedNode, PITCH_DOWN, PITCH_UP, poseInWater, SINK_AHEAD, strokeKeys, surfaceOver, swimCellReached, swimCellsStretch, swimFastKnobs, waterStretch, waterTickVelocity } from "./swimFast";
import { letGoStroke, strokeOf, strokeTick } from "./swimStroke";
import { enableSwimming, isSwimming } from "./underwater";
import { labBot, labWorld, type PhysicsBot } from "./testing/jumpLab";

/** A sea from y 55 to 63 (the top cell 63, its water's top 63 8/9) over stone, x -3..3, z -45..44. */
function sea(): ReturnType<typeof labWorld> & { blockAt: (p: Vec3) => Block | null } {
  const w = labWorld();
  w.fill(new Vec3(-3, 54, -45), new Vec3(3, 54, 44), "stone");
  w.fill(new Vec3(-3, 55, -45), new Vec3(3, 63, 44), "water");
  return { ...w, blockAt: (p: Vec3) => w.world.getBlock(p) as Block | null };
}
const T = 63;
const TOP = T + 8 / 9;

test("swim1: the pose's box in water as the game counts it: to the feet 0.89 over a source's floor, where the physics' box is out at 0.6", () => {
  const { blockAt } = sea();
  for (const y of [T - 2, T, T + 0.6, T + 0.75, T + 0.887]) assert.equal(poseInWater(blockAt, { x: 0.5, y, z: 0.5 }), true, `feet ${y}`);
  for (const y of [T + 0.889, T + 0.95, T + 1.2]) assert.equal(poseInWater(blockAt, { x: 0.5, y, z: 0.5 }), false, `feet ${y}`);
  // The box reaches into the next column: in water there even when its own column is dry.
  const { blockAt: edge, set } = sea();
  set(new Vec3(0, 63, 0), "stone");
  assert.equal(poseInWater(edge, { x: 0.8, y: T + 0.5, z: 0.5 }), true);
  assert.equal(poseInWater(edge, { x: 0.5, y: T + 1, z: 0.5 }), false);
});

test("swim1: the open surface: still water open to the sky within 3 over the feet; none under a roof, in running water or a bubble column", () => {
  const { blockAt } = sea();
  assert.deepEqual(surfaceOver(blockAt, { x: 0.5, y: T + 0.3, z: 0.5 }), { cell: T, top: TOP });
  assert.deepEqual(surfaceOver(blockAt, { x: 0.5, y: T - 2.5, z: 0.5 }), { cell: T, top: TOP });
  assert.equal(surfaceOver(blockAt, { x: 0.5, y: T - 4, z: 0.5 }), null, "deeper than 3 under the top cell");
  assert.equal(surfaceOver(blockAt, { x: 0.5, y: T + 1.2, z: 0.5 }), null, "the feet out of the water");
  // A roof right over the water, or one cell over it: no room to lie at the surface (4o's swim under a ceiling stays the line's).
  for (const roof of [T + 1, T + 2]) {
    const { blockAt: b, set } = sea();
    set(new Vec3(0, roof, 0), "stone");
    assert.equal(surfaceOver(b, { x: 0.5, y: T, z: 0.5 }), null, `a roof at ${roof}`);
  }
  // Running water at the top, a bubble column in the column.
  const { blockAt: flowing, set: setFlowing } = sea();
  setFlowing(new Vec3(0, T, 0), "water[level=2]");
  assert.equal(surfaceOver(flowing, { x: 0.5, y: T - 1, z: 0.5 }), null);
  const { blockAt: bubbles, set: setBubbles } = sea();
  setBubbles(new Vec3(0, T - 1, 0), "bubble_column[drag=true]");
  assert.equal(surfaceOver(bubbles, { x: 0.5, y: T - 1, z: 0.5 }), null);
  // Seagrass and kelp are the sea's water (still).
  const { blockAt: grass, set: setGrass } = sea();
  setGrass(new Vec3(0, T - 1, 0), "seagrass");
  assert.deepEqual(surfaceOver(grass, { x: 0.5, y: T - 1, z: 0.5 }), { cell: T, top: TOP });
});

test("swim1: the dive needs two cells of water: a pool one deep has no room", () => {
  const { blockAt, fill } = sea();
  const s = surfaceOver(blockAt, { x: 0.5, y: T, z: 0.5 });
  assert.ok(s);
  assert.equal(deepEnough(blockAt, { x: 0.5, y: T, z: 0.5 }, s), true);
  fill(new Vec3(-3, 55, -45), new Vec3(3, 62, 44), "stone");
  assert.equal(deepEnough(blockAt, { x: 0.5, y: T, z: 0.5 }, s), false);
});

test("swim1: the stroke's keys: shift down until the momentum carries the feet DIVE_DEPTH under the top, the sprint with the eyes under; in the pose up to the band, level in it", () => {
  // At the surface, at rest: shift, no sprint.
  assert.deepEqual(strokeKeys({ swimming: false, feetY: T + 0.3, vy: 0, top: TOP, eyesUnder: false }), { sprint: false, sneak: true, pitch: 0 });
  // Sinking fast enough to get there: shift let go, the momentum on (an entry off a bank at 0.29 a tick: no shift at all).
  assert.deepEqual(strokeKeys({ swimming: false, feetY: T - 0.3, vy: -0.15, top: TOP, eyesUnder: false }), { sprint: false, sneak: false, pitch: 0 });
  assert.equal(strokeKeys({ swimming: false, feetY: T + 0.2, vy: -0.29, top: TOP, eyesUnder: false }).sneak, false);
  assert.equal(strokeKeys({ swimming: false, feetY: TOP - DIVE_DEPTH + 0.1 - SINK_AHEAD * -0.01, vy: -0.01, top: TOP, eyesUnder: false }).sneak, true);
  // Rising (a bob's top): shift.
  assert.equal(strokeKeys({ swimming: false, feetY: T + 0.7, vy: 0.05, top: TOP, eyesUnder: false }).sneak, true);
  // The eyes under: the sprint (the pose begins).
  assert.deepEqual(strokeKeys({ swimming: false, feetY: T - 0.7, vy: -0.1, top: TOP, eyesUnder: true }), { sprint: true, sneak: false, pitch: 0 });
  // In the pose: up from deep, level in the band, a little down over it.
  assert.equal(strokeKeys({ swimming: true, feetY: T - 0.8, vy: 0, top: TOP, eyesUnder: true }).pitch, PITCH_UP);
  assert.equal(strokeKeys({ swimming: true, feetY: TOP - (BAND_LOW + BAND_HIGH) / 2, vy: 0, top: TOP, eyesUnder: false }).pitch, 0);
  assert.equal(strokeKeys({ swimming: true, feetY: TOP - BAND_HIGH / 2, vy: 0, top: TOP, eyesUnder: false }).pitch, PITCH_DOWN);
  for (const feetY of [T - 0.8, T + 0.7]) assert.equal(strokeKeys({ swimming: true, feetY, vy: 0, top: TOP, eyesUnder: false }).sprint, true);
  // The band has the eyes (0.4 over the feet in the pose) out of the water as the game counts them.
  const { blockAt } = sea();
  for (const y of [TOP - BAND_LOW, TOP - BAND_HIGH]) assert.equal(eyeWater(blockAt, { x: 0.5, y, z: 0.5 }, 0.4).inWater, false, `feet ${y}`);
});

test("swim1: a node gone past: beyond it on the way to the next, near the line, under or over it as a swimmer is", () => {
  const node = { x: 0.5, y: T, z: 0.5 };
  const next = { x: 0.5, y: T, z: 1.5 };
  // collect's case: 0.47 past the node, 0.91 under it (the plugin's 1 not reached across, its in-between rule failed in 3D).
  assert.equal(passedNode({ x: 0.5, y: T - 0.91, z: 0.97 }, node, next), true);
  // In the pose's band (the feet 0.78 over the node's floor), just past it.
  assert.equal(passedNode({ x: 0.5, y: T + 0.78, z: 0.6 }, node, next), true);
  assert.equal(passedNode({ x: 0.5, y: T + 0.78, z: 0.4 }, node, next), false, "short of it");
  assert.equal(passedNode({ x: 1.3, y: T + 0.78, z: 0.9 }, node, next), false, "off the line");
  assert.equal(passedNode({ x: 0.5, y: T + 0.78, z: 2.2 }, node, next), false, "past the next too");
  assert.equal(passedNode({ x: 0.5, y: T - 2, z: 0.9 }, node, next), false, "deep under it");
  // A diagonal step.
  assert.equal(passedNode({ x: 0.9, y: T + 0.7, z: 0.9 }, node, { x: 1.5, y: T, z: 1.5 }), true);
});

test("swim1: the way's stretch through open water: the plugin's float nodes from the next, ended by the bank or a node under water", () => {
  const { blockAt, fill } = sea();
  // A bank from z -10 on, its top at y 63 (the feet at 64).
  fill(new Vec3(-3, 55, -45), new Vec3(3, 63, -10), "stone");
  const node = (z: number, y = T): { x: number; y: number; z: number } => ({ x: 0.5, y, z: z + 0.5 });
  const path = [node(9), node(8), node(7), node(6), node(5), node(-10, T + 1), node(-11, T + 1)];
  const s = waterStretch(blockAt, { x: 0.5, y: T + 0.2, z: 10.5 }, path);
  assert.deepEqual(s, { left: 5, nodes: 5, toEnd: false });
  // From the bank, or with the next node under the surface: none.
  assert.equal(waterStretch(blockAt, { x: 0.5, y: T + 1, z: -10.5 }, path.slice(5)), null);
  assert.equal(waterStretch(blockAt, { x: 0.5, y: T + 0.2, z: 10.5 }, [node(9, T - 2)]), null);
  // A path that ends in the water: the stretch runs to its end.
  assert.deepEqual(waterStretch(blockAt, { x: 0.5, y: T + 0.2, z: 10.5 }, path.slice(0, 3)), { left: 3, nodes: 3, toEnd: true });
});

test("swim1: the swim's own plan at the surface: its cells the top cell, the one under it or the air over it (the eyes out), reached within the stroke's band and dive", () => {
  const { blockAt, fill } = sea();
  fill(new Vec3(-3, 55, -45), new Vec3(3, 63, -10), "stone");
  // planSwim's cells afloat: the feet's cell the top cell T, T - 1 (the head's the top) or, begun on land, T + 1 over the
  // water; then the bank's cells (the feet at T + 1 over stone).
  const cell = (z: number, y = T - 1): { x: number; y: number; z: number } => ({ x: 0, y, z });
  const cells = [cell(10), cell(9), cell(8, T), cell(7, T), cell(6), cell(5), cell(-10, T + 1)];
  assert.deepEqual(swimCellsStretch(blockAt, { x: 0.5, y: T + 0.2, z: 10.5 }, cells, 1), { left: 5, nodes: 5, toEnd: false });
  const fromLand = [cell(10, T + 1), cell(9, T + 1), cell(8, T + 1), cell(7, T + 1), cell(6, T + 1), cell(-10, T + 1)];
  assert.deepEqual(swimCellsStretch(blockAt, { x: 0.5, y: T + 0.2, z: 10.5 }, fromLand, 1), { left: 4, nodes: 4, toEnd: false });
  // Under water (the head's cell under the top): none.
  assert.equal(swimCellsStretch(blockAt, { x: 0.5, y: T + 0.2, z: 10.5 }, [cell(9, T - 3)], 0), null);
  // Reached: the line within 0.7 of the cell's height; the stroke's pose (the feet 0.6 to 0.89 over the top cell's floor) and its dive only with the stroke.
  assert.ok(swimCellReached(cell(9), { x: 0.5, y: T - 0.5, z: 9.5 }, false));
  assert.ok(!swimCellReached(cell(9), { x: 0.5, y: T + 0.8, z: 9.5 }, false));
  assert.ok(swimCellReached(cell(9), { x: 0.5, y: T + 0.8, z: 9.5 }, true));
  assert.ok(swimCellReached(cell(9, T), { x: 0.5, y: T + 0.8, z: 9.5 }, true));
  assert.ok(swimCellReached(cell(9, T), { x: 0.5, y: T - 0.9, z: 9.5 }, true));
  assert.ok(!swimCellReached(cell(9), { x: 0.5, y: T + 0.8, z: 10.2 }, true));
});

test("swim1: no stroke toward a drowned close ahead (drw1's open1night): within 5 and within 60 degrees of the yaw; behind or beside it, or further, the stroke holds", () => {
  const feet = { x: 0.5, y: 62.8, z: 0.5 };
  // mineflayer's yaw: forward is (-sin yaw, -cos yaw); yaw PI/2 swims toward -x (the drill's near shore).
  const west = Math.PI / 2;
  assert.equal(DROWNED_AHEAD, 5);
  assert.equal(drownedAhead(feet, west, []), false);
  // The drill's drowned between the bot and the shore it swims to: 2.2 ahead and a little under; pushed on to 4.9.
  assert.equal(drownedAhead(feet, west, [{ x: -1.7, y: 62.3, z: 0.5 }]), true);
  assert.equal(drownedAhead(feet, west, [{ x: -4.4, y: 62.0, z: 0.5 }]), true);
  // Further than 5, behind (the flight from it), beside the way: the stroke holds.
  assert.equal(drownedAhead(feet, west, [{ x: -5.6, y: 62.8, z: 0.5 }]), false);
  assert.equal(drownedAhead(feet, west, [{ x: 3.5, y: 62.8, z: 0.5 }]), false);
  assert.equal(drownedAhead(feet, west, [{ x: 0.5, y: 62.8, z: 3.5 }]), false);
  // 50 degrees off the way ahead: ahead; 70: beside.
  const at = (deg: number, d: number): { x: number; y: number; z: number } => ({ x: 0.5 - d * Math.cos((deg * Math.PI) / 180), y: 62.8, z: 0.5 + d * Math.sin((deg * Math.PI) / 180) });
  assert.equal(drownedAhead(feet, west, [at(50, 3)]), true);
  assert.equal(drownedAhead(feet, west, [at(70, 3)]), false);
  // Straight under or over the feet: in the way whatever the yaw.
  assert.equal(drownedAhead(feet, west, [{ x: 0.6, y: 60.8, z: 0.5 }]), true);
  // 4 across and 4 down: 5.7 off, out of it.
  assert.equal(drownedAhead(feet, west, [{ x: -3.5, y: 58.8, z: 0.5 }]), false);
});

test("swim1: the server's end of the sprint: the sprinting bit off after a packet with it on; not a stale one after one with it off", () => {
  assert.equal(SPRINT_FLAG, 0x08);
  // Sprinting and swimming (0x08 | 0x10), then the sprint stroke: the flags without either.
  assert.equal(sprintEnded(true, 0x00), true);
  assert.equal(sprintEnded(true, 0x02), true);
  assert.equal(sprintEnded(true, 0x18), false);
  assert.equal(sprintEnded(true, 0x08), false);
  // Never seen on, or off before: no end.
  assert.equal(sprintEnded(undefined, 0x00), false);
  assert.equal(sprintEnded(false, 0x00), false);
  assert.equal(sprintEnded(false, 0x18), false);
});

test("swim1: a tick in water as the game's for a sprinting swimmer: the physics' frame, its push on the start's velocity, the drag 0.9 and 0.8", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] })) as {
    Physics: (data: unknown, world: unknown) => { simulatePlayer: (s: unknown, w: unknown) => void };
    PlayerState: new (bot: unknown, control: Record<string, boolean>) => { vel: Vec3 };
  };
  const { world } = sea();
  for (const [yaw, keys] of [[0, { forward: true }], [1.1, { forward: true, left: true }], [-2.5, { back: true, sneak: true }]] as const) {
    const bot = labBot(world, new Vec3(0.5, T - 4, 0.5), yaw);
    bot.entity.velocity = new Vec3(0.05, 0.02, -0.07);
    bot.entity.onGround = false;
    const control: Record<string, boolean> = { forward: false, back: false, left: false, right: false, jump: false, sprint: true, sneak: false };
    Object.assign(control, keys);
    const state = new mod.PlayerState(bot, control);
    mod.Physics(require("minecraft-data")("1.21.11"), world).simulatePlayer(state, { getBlock: (p: Vec3) => world.getBlock(p) });
    const ours = waterTickVelocity({ vel: { x: 0.05, y: 0.02, z: -0.07 }, yaw, forward: !!control.forward, back: !!control.back, left: !!control.left, right: !!control.right, sneak: !!control.sneak, jump: false, sprint: true });
    // The physics' water tick: the same push, the drag 0.8 across, the pull 0.005 down.
    assert.ok(Math.abs((ours.x / 0.9) * 0.8 - state.vel.x) < 1e-9, `x ${ours.x} ${state.vel.x}`);
    assert.ok(Math.abs((ours.z / 0.9) * 0.8 - state.vel.z) < 1e-9, `z ${ours.z} ${state.vel.z}`);
    assert.ok(Math.abs(ours.y - 0.005 - state.vel.y) < 1e-9, `y ${ours.y} ${state.vel.y}`);
  }
});

test("swim1: the air's push over the water's taken back where the move was free, not where a block clipped it", () => {
  const start = { pos: { x: 0.5, y: T + 0.7, z: 0.5 }, vel: { x: 0, y: 0, z: -0.17 }, yaw: 0, forward: true, back: false, left: false, right: false, sneak: false, jump: false, sprint: true };
  const air = headingPush(start, 0.026);
  const water = headingPush(start, 0.02);
  assert.ok(Math.abs(air.z - -0.02548) < 1e-9 && Math.abs(water.z - -0.0196) < 1e-9 && Math.abs(air.x) < 1e-12, JSON.stringify({ air, water }));
  // Free: the physics moved the start velocity and the air's push.
  const free = airPushOver(start, { x: 0.5, y: T + 0.7, z: 0.5 - 0.17 + air.z });
  assert.ok(Math.abs(free.z - (air.z - water.z)) < 1e-12 && Math.abs(free.x) < 1e-12, JSON.stringify(free));
  // Clipped by a wall ahead: nothing taken back.
  const clipped = airPushOver(start, { x: 0.5, y: T + 0.7, z: 0.4 });
  assert.ok(clipped.z === 0 && Math.abs(clipped.x) < 1e-12, JSON.stringify(clipped));
});

interface Swum {
  /** Blocks a second over the last five seconds, and over all ten. */
  late: number;
  all: number;
  /** The share of the last five seconds with the eyes out (the pose's eyes in it, else standing). */
  eyesOut: number;
  lowest: number;
  pose: number;
}

/** Ten seconds heading north (-z) from floating at the surface: the line's keys (forward and jump), or the stroke. */
function swim(how: "line" | "stroke"): Swum {
  const { world, blockAt } = sea();
  const bot = labBot(world, new Vec3(0.5, T + 0.3, 40.5), 0, {
    look(this: PhysicsBot, yaw: number, pitch: number) {
      this.entity.yaw = yaw;
      this.entity.pitch = pitch;
      return Promise.resolve();
    }
  }) as PhysicsBot;
  bot.entity.onGround = false;
  bot.entity.velocity = new Vec3(0, 0, 0);
  enableSwimming(bot as Bot);
  let lowest = Infinity;
  let out = 0;
  let pose = 0;
  let z5 = 0;
  for (let i = 0; i < 200; i++) {
    bot.setControlState("forward", true);
    if (how === "line" || !strokeTick(bot as Bot, 99, "own")) {
      bot.setControlState("jump", true);
      bot.setControlState("sprint", false);
    }
    bot.tick();
    bot.emit("physicsTick");
    const p = bot.entity.position;
    if (i === 99) z5 = p.z;
    if (i >= 100) {
      lowest = Math.min(lowest, p.y);
      if (!eyeWater(blockAt, p, isSwimming(bot as Bot) ? 0.4 : 1.62).inWater) out++;
      if (isSwimming(bot as Bot)) pose++;
    }
  }
  letGoStroke(bot as Bot, "own");
  assert.equal(strokeOf(bot as Bot), null);
  const z = bot.entity.position.z;
  return { late: (z5 - z) / 5, all: (40.5 - z) / 10, eyesOut: out / 100, lowest, pose: pose / 100 };
}

test("swim1: offline, the line floats at about 2.2 b/s; the stroke lies at the surface, the eyes out, at 3.6 b/s and more", () => {
  const was = { ...swimFastKnobs };
  try {
    const line = swim("line");
    if (process.env.SWIM1_SHOW) console.log("line", JSON.stringify(line));
    assert.ok(line.all > 1.9 && line.all < 2.6, `the line ${JSON.stringify(line)}`);
    const fast = swim("stroke");
    if (process.env.SWIM1_SHOW) console.log("stroke", JSON.stringify(fast));
    assert.ok(fast.late >= 3.6, `the stroke ${JSON.stringify(fast)}`);
    assert.ok(fast.all >= 3.3, `the stroke ${JSON.stringify(fast)}`);
    assert.ok(fast.eyesOut >= 0.95, `the eyes out ${JSON.stringify(fast)}`);
    assert.ok(fast.pose >= 0.99, `the pose ${JSON.stringify(fast)}`);
    assert.ok(fast.lowest > T - 1, `never deeper than a block under the top cell ${JSON.stringify(fast)}`);
    // The knob off (the line's pose: over when the physics' box leaves the water): the stroke falls out of the pose at the
    // surface and dives again and again, slower.
    swimFastKnobs.pose = false;
    const lost = swim("stroke");
    if (process.env.SWIM1_SHOW) console.log("pose off", JSON.stringify(lost));
    assert.ok(lost.late < fast.late - 0.4 && lost.pose < 0.9, `the pose lost ${JSON.stringify(lost)}`);
  } finally {
    Object.assign(swimFastKnobs, was);
  }
});

test("swim1: no dive's shift while the server may hold the body on the bank: on the ground, or its box within the step height over a block", () => {
  // The bank: stone up to the top cell for z 0 and under (its top T + 1); the water from z 1 on.
  const { blockAt, fill } = sea();
  fill(new Vec3(-3, 55, -45), new Vec3(3, T, 0), "stone");
  const bank = T + 1;
  assert.equal(boxOverGround(blockAt, { x: 0.5, y: bank, z: 0.5 }, true), true, "on the bank");
  assert.equal(boxOverGround(blockAt, { x: 0.5, y: bank, z: 1.25 }, true), true, "on the ground by the game's word, the box at the edge");
  assert.equal(boxOverGround(blockAt, { x: 0.5, y: bank + 0.3, z: 1.2 }, false), true, "a hop off the bank, the box still over it, 0.3 up");
  assert.equal(boxOverGround(blockAt, { x: 0.5, y: bank + 0.7, z: 1.2 }, false), false, "more than the step height over it");
  assert.equal(boxOverGround(blockAt, { x: 0.5, y: bank - 0.08, z: 1.35 }, false), false, "off the bank, the box clear of it");
  assert.equal(boxOverGround(blockAt, { x: 0.5, y: T + 0.5, z: 5.5 }, false), false, "afloat in open water");
});

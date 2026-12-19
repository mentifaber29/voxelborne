// Round walk1 (docs/phases/walk1.md): the pure decisions of walkFlow.ts and the gap's rule, without a server.
//  - The gap: a straight run over a gap of one with no jump, phase by phase, in prismarine-physics (the bot's physics) and in
//    testing/vanillaStep.ts (the game's collision and its walk, as 1.21.11 behaves): the same outcome in every
//    phase, and at a sprint both run over in some phases and fall in in others. The run over is the game's own move.
//  - The stage's hand-on (stageHandsOn, walkStage, the kept keys of installWalkFlow), the preview's sprint at low food and the
//    plugin's search at a walk (its own A* over a trench: no jump over two or three planned for a walk, the one over one kept).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { goals, Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { labBot, labWorld } from "./testing/jumpLab";
import { siteRegistry } from "./testing/siteWorld";
import { boxAt, STEP, vanillaCollide, vanillaTick, type VanillaState } from "./testing/vanillaStep";
import { sprintPacketKnobs } from "./sprintPacket";
import { installWalkFlow, keepsHandOn, keptToLetGo, planAtAWalk, previewSprint, stageHandsOn, walkingCopy, walkKnobs, walkStage, type StageRead } from "./walkFlow";

/* eslint-disable @typescript-eslint/no-require-imports */
const AStar = require("mineflayer-pathfinder/lib/astar") as new (start: unknown, movements: Movements, goal: goals.Goal, timeout: number, tickTimeout: number) => { compute(): { status: string; path: Array<Vec3 & { parkour?: boolean }> } };
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => unknown;
/* eslint-enable @typescript-eslint/no-require-imports */

// ---- the gap: the game's step and the bot's physics ----------------------------------------------------------------------

/** The gap's cells at z = 10 across the way, the floor's top at y 64; `depth` deep, the far side `far` up or down. */
function gapWorld(depth: number, far: number): { world: ReturnType<typeof labWorld>["world"]; solid: (x: number, y: number, z: number) => boolean } {
  const { world, fill } = labWorld();
  fill(new Vec3(-3, 58, -5), new Vec3(3, 63, 9), "stone");
  fill(new Vec3(-3, 58, 11), new Vec3(3, 63 + far, 22), "stone");
  fill(new Vec3(-3, 58, 10), new Vec3(3, 63 - depth, 10), "stone");
  const solid = (x: number, y: number, z: number): boolean => world.getBlock(new Vec3(x, y, z))?.boundingBox === "block";
  return { world, solid };
}

interface Crossing {
  /** prismarine's lowest feet stayed above the far floor. */
  bot: boolean;
  game: boolean;
  /** The largest difference of the two positions over the run. */
  diff: number;
}

function runOver(depth: number, far: number, z0: number, sprint: boolean): Crossing {
  const { world, solid } = gapWorld(depth, far);
  const bot = labBot(world, new Vec3(0.5, 64, z0), Math.PI);
  bot.setControlState("forward", true);
  bot.setControlState("sprint", sprint);
  bot.entity.yaw = Math.PI;
  let v: VanillaState = { pos: { x: 0.5, y: 64, z: z0 }, vel: { x: 0, y: -0.0784000015258789, z: 0 }, onGround: true };
  let diff = 0;
  let botMin = 64;
  let gameMin = 64;
  for (let t = 0; t < 50; t++) {
    bot.tick();
    v = vanillaTick(solid, v, { forward: true, sprint, yaw: 0 }).state;
    const p = bot.entity.position;
    diff = Math.max(diff, Math.abs(p.x - v.pos.x), Math.abs(p.y - v.pos.y), Math.abs(p.z - v.pos.z));
    botMin = Math.min(botMin, p.y);
    gameMin = Math.min(gameMin, v.pos.y);
  }
  const floor = 64 + Math.min(far, 0) - 0.01;
  return { bot: botMin > floor, game: gameMin > floor, diff };
}

function sweep(depth: number, far: number, sprint: boolean): { over: number; n: number; worst: number } {
  let over = 0;
  let worst = 0;
  const n = 50;
  for (let i = 0; i < n; i++) {
    const c = runOver(depth, far, 2.5 + i * 0.02, sprint);
    assert.equal(c.bot, c.game, `depth ${depth} far ${far} phase ${i} sprint ${sprint}: prismarine ${c.bot ? "over" : "in"}, the game ${c.game ? "over" : "in"}`);
    worst = Math.max(worst, c.diff);
    if (c.game) over++;
  }
  return { over, n, worst };
}

test("walk1: the game's step needs the ground at the end of the last move (its collision)", () => {
  // A box 0.08 under the far block's top, its front at the block's side, moving on: it steps up only if it stood on the ground.
  const solid = (x: number, y: number, z: number): boolean => y === 63 && z === 11;
  const b = boxAt({ x: 0.5, y: 63.92, z: 10.69 });
  const m = { x: 0, y: -0.155, z: 0.2 };
  const grounded = vanillaCollide(solid, b, m, true);
  assert.equal(grounded.stepped, true);
  assert.ok(grounded.move.z > 0.19, "carried on across");
  const falling = vanillaCollide(solid, b, m, false);
  assert.equal(falling.stepped, false);
  assert.ok(falling.move.z < 0.02, "stopped at the block's side");
  assert.ok(Math.abs(STEP - 0.6) < 1e-6);
});

test("walk1: a sprint over a gap of one with no jump: prismarine and the game alike, over in some phases, in in others", () => {
  const level = sweep(3, 0, true);
  assert.ok(level.over > level.n * 0.3 && level.over < level.n * 0.75, `a sprint at the same level runs over in ${level.over} of ${level.n}`);
  assert.ok(level.worst < 1e-4, `the positions agree (worst ${level.worst})`);
  const shallow = sweep(1, 0, true);
  assert.equal(shallow.over, level.over, "one deep as three deep: the step decides, not the depth");
  const down = sweep(3, -1, true);
  assert.equal(down.over, down.n, "the far side one down: always over");
});

test("walk1: a walk over a gap of one with no jump: prismarine and the game alike, over in fewer phases", () => {
  const level = sweep(3, 0, false);
  const sprint = sweep(3, 0, true);
  assert.ok(level.over > 0 && level.over < sprint.over, `a walk runs over in ${level.over} of ${level.n}, a sprint in ${sprint.over}`);
});

// ---- the stage's hand-on -------------------------------------------------------------------------------------------------

const ready: StageRead = { complete: true, left: [{ toBreak: [], toPlace: [], parkour: false }], onGround: true, inWater: false, inLava: false, forward: true, working: false, guardHolds: false };

test("walk1: stageHandsOn: at the stage's last two plain moves, running on the ground", () => {
  assert.equal(stageHandsOn(ready), true);
  assert.equal(stageHandsOn({ ...ready, left: [{}, {}] }), true);
});

test("walk1: stageHandsOn: not before the last two moves, not at the plugin's own end, not on a slice of a search", () => {
  assert.equal(stageHandsOn({ ...ready, left: [{}, {}, {}] }), false);
  assert.equal(stageHandsOn({ ...ready, left: [] }), false);
  assert.equal(stageHandsOn({ ...ready, complete: false }), false);
});

test("walk1: stageHandsOn: never where the walk must stop or a jump begins", () => {
  assert.equal(stageHandsOn({ ...ready, left: [{ toBreak: [{}] }] }), false, "a block to dig");
  assert.equal(stageHandsOn({ ...ready, left: [{ toPlace: [{}] }] }), false, "a block to place");
  assert.equal(stageHandsOn({ ...ready, left: [{ parkour: true }] }), false, "a jump over a gap");
  assert.equal(stageHandsOn({ ...ready, left: [{}, { toBreak: [{}] }] }), false, "a block to dig at the end");
  assert.equal(stageHandsOn({ ...ready, left: [{ parkour: true }, {}] }), false, "a jump over a gap first");
  assert.equal(stageHandsOn({ ...ready, working: true }), false, "a dig or a placement under way");
  assert.equal(stageHandsOn({ ...ready, guardHolds: true }), false, "the lava guard holds the keys");
});

test("walk1: stageHandsOn: only on the ground, out of water and lava, the bot running", () => {
  assert.equal(stageHandsOn({ ...ready, onGround: false }), false);
  assert.equal(stageHandsOn({ ...ready, inWater: true }), false, "the water is swim1's");
  assert.equal(stageHandsOn({ ...ready, inLava: true }), false);
  assert.equal(stageHandsOn({ ...ready, forward: false }), false);
});

type Keys = { forward: boolean; sprint: boolean; jump: boolean };

/** A bot with the plugin's goal, goto and key clear as mineflayer-pathfinder has them (setGoal: goal_updated, path_reset, keys let go). */
class FakeBot extends EventEmitter {
  keys: Keys = { forward: false, sprint: false, jump: false };
  entity = { position: new Vec3(0.5, 64, 0.5), onGround: true, isInWater: false, isInLava: false };
  food = 20;
  game = { gameMode: "survival" };
  physics = { simulatePlayer: (state: { control: { sprint?: boolean } }): unknown => (this.simulated.push(Boolean(state.control.sprint)), state) };
  simulated: boolean[] = [];
  /** The movements each search was given (getPathFromTo). */
  searched: unknown[] = [];
  pathfinder = {
    goal: null as unknown,
    getPathFromTo: (movements: unknown): unknown => (this.searched.push(movements), "search"),
    setGoal: (goal: unknown): void => {
      this.pathfinder.goal = goal;
      this.emit("goal_updated", goal);
      this.emit("path_reset", "goal_updated");
      for (const k of Object.keys(this.keys) as Array<keyof Keys>) this.setControlState(k, false);
    },
    goto: (goal: unknown): Promise<void> =>
      new Promise((resolve, reject) => {
        const reached = (): void => {
          done();
          resolve();
        };
        const changed = (g: unknown): void => {
          if (g === goal) return;
          done();
          reject(Object.assign(new Error("The goal was changed"), { name: "GoalChanged" }));
        };
        const done = (): void => {
          this.removeListener("goal_reached", reached);
          this.removeListener("goal_updated", changed);
        };
        this.on("goal_reached", reached);
        this.on("goal_updated", changed);
        this.pathfinder.setGoal(goal);
      }),
    isMining: (): boolean => false,
    isBuilding: (): boolean => false,
    isMoving: (): boolean => this.moving
  };
  /** The plugin has a plan it walks. */
  moving = true;
  getControlState(c: keyof Keys): boolean {
    return this.keys[c];
  }
  setControlState(c: keyof Keys, s: boolean): void {
    this.keys[c] = s;
  }
  /** The plugin's tick: its keys for a sprint on its way. */
  run(): void {
    this.keys.forward = true;
    this.keys.sprint = true;
  }
}

function withKnobs<T>(stages: boolean, f: () => T): T {
  const was = { ...walkKnobs };
  walkKnobs.stages = stages;
  try {
    return f();
  } finally {
    Object.assign(walkKnobs, was);
  }
}

test("walk1: walkStage hands on at the stage's last move, and the next goal keeps the keys into its plan", async () => {
  await withKnobs(true, async () => {
    const bot = new FakeBot();
    installWalkFlow(bot as never);
    const handed: string[] = [];
    bot.on("stage_handed_on", (w: string) => handed.push(w));
    const first = { name: "stage 1" };
    let ended = false;
    const stage = walkStage(bot as never, first as never).then(() => (ended = true));
    bot.run();
    const path = [{}, {}, {}];
    bot.emit("path_update", { status: "success", path });
    bot.emit("physicsTick");
    await Promise.resolve();
    assert.equal(ended, false, "three moves left: walked on");
    path.shift();
    bot.emit("physicsTick");
    await stage;
    assert.equal(handed.length, 1);
    // The next stage, set before the next tick: the keys stand, a jump up a step too.
    bot.keys.jump = true;
    const next = walkStage(bot as never, { name: "stage 2" } as never);
    next.catch(() => undefined);
    assert.deepEqual(bot.keys, { forward: true, sprint: true, jump: true });
    // A goal set later keeps nothing: the hand-on is used.
    bot.run();
    bot.pathfinder.setGoal({ name: "elsewhere" });
    assert.deepEqual(bot.keys, { forward: false, sprint: false, jump: false });
    await next.catch(() => undefined);
  });
});

test("walk1: keepsHandOn: a goal set within a tick or two of the hand-on, not later, not with none", () => {
  assert.equal(keepsHandOn(10, 10, true), true);
  assert.equal(keepsHandOn(10, 12, true), true, "two ticks of catching up");
  assert.equal(keepsHandOn(10, 13, true), false);
  assert.equal(keepsHandOn(10, 10, false), false, "no goal: the walk stops");
  assert.equal(keepsHandOn(-1, 10, true), false, "no hand-on, or the plugin stopped since");
});

test("walk1: a hand-on whose old stage walked to its end before the next goal keeps nothing", async () => {
  await withKnobs(true, async () => {
    const bot = new FakeBot();
    installWalkFlow(bot as never);
    const goal = { name: "stage" };
    const stage = walkStage(bot as never, goal as never);
    bot.run();
    bot.emit("path_update", { status: "success", path: [{}] });
    bot.emit("physicsTick");
    await stage;
    // A tick of catching up: the plugin reached the old stage's end and stopped.
    bot.emit("physicsTick");
    bot.emit("goal_reached", goal);
    bot.keys = { forward: false, sprint: false, jump: false };
    bot.run();
    const next = walkStage(bot as never, { name: "next" } as never);
    next.catch(() => undefined);
    assert.deepEqual(bot.keys, { forward: false, sprint: false, jump: false });
  });
});

test("walk1: keptToLetGo: the kept keys stand once the plugin walks a plan, and are let go when it has none yet", () => {
  assert.deepEqual(keptToLetGo(["forward", "sprint"], true), []);
  assert.deepEqual(keptToLetGo(["forward", "sprint", "jump"], false), ["forward", "sprint", "jump"]);
});

for (const moving of [true, false]) {
  test(`walk1: after a hand-on's next goal, the plugin's next tick ${moving ? "with a plan: the keys stand" : "with no plan yet: the kept keys let go"}`, async () => {
    await withKnobs(true, async () => {
      const bot = new FakeBot();
      installWalkFlow(bot as never);
      const stage = walkStage(bot as never, { name: "stage" } as never);
      bot.run();
      bot.emit("path_update", { status: "success", path: [{}] });
      bot.emit("physicsTick");
      await stage;
      const next = walkStage(bot as never, { name: "next" } as never);
      next.catch(() => undefined);
      assert.deepEqual(bot.keys, { forward: true, sprint: true, jump: false });
      bot.moving = moving;
      bot.emit("physicsTick");
      assert.deepEqual(bot.keys, moving ? { forward: true, sprint: true, jump: false } : { forward: false, sprint: false, jump: false });
      // Once only: a later tick lets go of nothing.
      bot.run();
      bot.emit("physicsTick");
      assert.deepEqual(bot.keys, { forward: true, sprint: true, jump: false });
    });
  });
}

test("walk1: walkStage with the knob off: the plugin's goto, to its own end", async () => {
  await withKnobs(false, async () => {
    const bot = new FakeBot();
    installWalkFlow(bot as never);
    const goal = { name: "stage" };
    let ended = false;
    const stage = walkStage(bot as never, goal as never).then(() => (ended = true));
    bot.run();
    bot.emit("path_update", { status: "success", path: [{}] });
    bot.emit("physicsTick");
    await Promise.resolve();
    assert.equal(ended, false, "no hand-on");
    bot.emit("goal_reached", goal);
    await stage;
    assert.equal(ended, true);
  });
});

test("walk1: walkStage keeps the plugin's stop where the walk must stop, and its errors", async () => {
  await withKnobs(true, async () => {
    const bot = new FakeBot();
    installWalkFlow(bot as never);
    const goal = { name: "stage" };
    let ended = false;
    const stage = walkStage(bot as never, goal as never).then(() => (ended = true));
    bot.run();
    bot.emit("path_update", { status: "success", path: [{ toBreak: [{ x: 1, y: 64, z: 1 }] }] });
    bot.emit("physicsTick");
    await Promise.resolve();
    assert.equal(ended, false, "a block to dig at the last move: the plugin's own stop");
    // Its reset (a block changed): the old plan no longer read.
    bot.emit("path_reset", "block_updated");
    bot.emit("physicsTick");
    await Promise.resolve();
    assert.equal(ended, false);
    bot.pathfinder.setGoal({ name: "another" });
    await assert.rejects(stage, (e: Error) => e.name === "GoalChanged");
  });
});

// ---- the preview's sprint at low food ------------------------------------------------------------------------------------

test("walk1: previewSprint: none at food 6 or less, as the body (16c)", () => {
  assert.equal(previewSprint(true, 6, false, true), false);
  assert.equal(previewSprint(true, 7, false, true), true);
  assert.equal(previewSprint(true, 3, true, true), true, "creative");
  assert.equal(previewSprint(true, 3, false, false), true, "the knob off: the line");
  assert.equal(previewSprint(false, 20, false, true), false);
  const was = sprintPacketKnobs.food;
  sprintPacketKnobs.food = false;
  try {
    assert.equal(previewSprint(true, 3, false, true), true, "16c's food rule off: the body sprints, so may the preview");
  } finally {
    sprintPacketKnobs.food = was;
  }
});

test("walk1: installWalkFlow: every simulation on the bot's physics walks at food 6, its keys left as they were", () => {
  const bot = new FakeBot();
  installWalkFlow(bot as never);
  const control = { forward: true, sprint: true };
  const physics = bot.physics as unknown as { simulatePlayer: (s: { control: typeof control }, w: unknown) => unknown };
  bot.food = 6;
  physics.simulatePlayer({ control }, null);
  bot.food = 7;
  physics.simulatePlayer({ control }, null);
  const was = walkKnobs.foodPreview;
  walkKnobs.foodPreview = false;
  bot.food = 6;
  try {
    physics.simulatePlayer({ control }, null);
  } finally {
    walkKnobs.foodPreview = was;
  }
  assert.deepEqual(bot.simulated, [false, true, true]);
  assert.equal(control.sprint, true, "the caller's keys as they were");
});

// ---- the plugin's search at a walk ---------------------------------------------------------------------------------------

test("walk1: planAtAWalk: a sprinting search plans for a walk at food 6 or less, with the knob", () => {
  assert.equal(planAtAWalk(true, 6, false, true), true);
  assert.equal(planAtAWalk(true, 7, false, true), false);
  assert.equal(planAtAWalk(true, 3, true, true), false, "creative");
  assert.equal(planAtAWalk(false, 3, false, true), false, "a search at a walk already (a dig's walk, a deep dark's)");
  assert.equal(planAtAWalk(true, 3, false, false), false, "the knob off: the line");
});

test("walk1: installWalkFlow: every search at food 6 plans on a copy with the sprint off, the plugin's own movements untouched", () => {
  const bot = new FakeBot();
  installWalkFlow(bot as never);
  class M {
    allowSprinting = true;
    allowParkour = true;
    maxDropDown = 4;
    cost(): number {
      return 1;
    }
  }
  const m = new M();
  const search = (bot.pathfinder as unknown as { getPathFromTo: (m: unknown, s: unknown, g: unknown, o: unknown) => unknown }).getPathFromTo;
  bot.food = 6;
  assert.equal(search(m, null, null, {}), "search", "the plugin's search's own answer");
  bot.food = 7;
  search(m, null, null, {});
  bot.game.gameMode = "creative";
  bot.food = 3;
  search(m, null, null, {});
  bot.game.gameMode = "survival";
  const was = walkKnobs.foodPreview;
  walkKnobs.foodPreview = false;
  try {
    search(m, null, null, {});
  } finally {
    walkKnobs.foodPreview = was;
  }
  const [walking, ...rest] = bot.searched as M[];
  assert.notEqual(walking, m);
  assert.ok(walking instanceof M, "the copy keeps the movements' prototype (its methods)");
  assert.equal(walking.allowSprinting, false);
  assert.equal(walking.allowParkour, true);
  assert.equal(walking.maxDropDown, 4);
  assert.equal(m.allowSprinting, true, "the plugin's own movements as they were");
  assert.deepEqual(rest, [m, m, m], "food 7, creative, the knob off: the movements themselves");
});

/** A floor at y 63 (stone 60 to 63) over x -12..12, z -10..12; a trench `width` wide from z 0, 3 deep, across x -4..4. */
function trenchBot(width: number): Bot {
  const { world, fill } = labWorld();
  fill(new Vec3(-12, 60, -10), new Vec3(12, 63, 12), "stone");
  fill(new Vec3(-4, 61, 0), new Vec3(4, 63, width - 1), "air");
  return {
    world,
    registry: siteRegistry,
    version: "1.21.11",
    entity: { id: 1, position: new Vec3(0.5, 64, -5.5), effects: {}, onGround: true },
    entities: {},
    game: { minY: -64, height: 384, dimension: "minecraft:overworld" },
    inventory: { items: () => [], slots: [] },
    blockAt: (p: Vec3) => world.getBlock(p),
    on: () => undefined,
    once: () => undefined,
    pathfinder: { bestHarvestTool: () => null, isMoving: () => false }
  } as unknown as Bot;
}

/** The plugin's own A* from (0, 64, -5) to (0, 64, 6) over the trench; the plan's jumps "from z -> to z" and its length. */
function trenchPlan(width: number, atAWalk: boolean): { jumps: string[]; moves: number } {
  const bot = trenchBot(width);
  const m = new Movements(bot);
  m.canDig = false;
  m.allowSprinting = true;
  m.allowParkour = true;
  m.allow1by1towers = false;
  m.maxDropDown = 4;
  (m as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks = [];
  const r = new AStar(new Move(0, 64, -5, 0, 0), atAWalk ? walkingCopy(m) : m, new goals.GoalBlock(0, 64, 6), 8000, 8000).compute();
  assert.equal(r.status, "success", `a plan over the trench (${r.status})`);
  const path: Array<Vec3 & { parkour?: boolean }> = [new Vec3(0, 64, -5), ...r.path];
  const jumps: string[] = [];
  for (let i = 1; i < path.length; i++) if (path[i].parkour) jumps.push(`${path[i - 1].z} -> ${path[i].z}`);
  return { jumps, moves: r.path.length };
}

for (const width of [2, 3]) {
  test(`walk1: the plugin's search over a trench ${width} wide: a sprint's jump; at a walk the way round it`, () => {
    const sprint = trenchPlan(width, false);
    assert.deepEqual(sprint.jumps, [`-1 -> ${width}`], "the plugin at a sprint jumps it");
    const walk = trenchPlan(width, true);
    assert.deepEqual(walk.jumps, [], "at a walk no jump over it");
    assert.ok(walk.moves > sprint.moves, `the way round (${walk.moves} moves against ${sprint.moves})`);
  });
}

test("walk1: the plugin's search over a trench one wide: the jump over it at a walk too (10c's simple jump)", () => {
  assert.deepEqual(trenchPlan(1, false).jumps, ["-1 -> 1"]);
  assert.deepEqual(trenchPlan(1, true).jumps, ["-1 -> 1"]);
});

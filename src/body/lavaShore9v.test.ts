// Round 9v (docs/phases/9v.md): walks at the Nether's lava sea. Offline, on the two runs' places as captured.
//
// z9o-s2 (282.5 min, the line a9ee15c): the search's walk, its plan still being made (the plugin walks the best way so
// far, "partial", replaced every tick), took a diagonal jump up from a walkway at feet 35 onto a step at a pit's corner
// (-272, 36, -1423); its plan turned to a way 13 back east in the jump's first tick in the air, the plugin let go of
// every key, and the jump's way south carried the body over the pit, 5.7 into the lava sea. The body's physics
// (prismarine-physics, as mineflayer moves the bot), mineflayer-pathfinder's walk emulated (as lavaLedge8q.test's), and
// the step guard and the drift's hold after it each tick.
//
// z9s-s6 (141.7 min, the line 92b98ab): a soul sand valley's floor at the lava sea's level (y 31), lava sources in it at
// the same level, their top (8/9) over the feet on soul sand (7/8): the plan's diagonal past a source's corner, calm, in
// lava; after escape_lava the next walk's first steps in again. The planner offline (mineflayer-pathfinder's A* with the
// walk's movements and the lava step rules).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { goals, Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { boxInLava, floorTop, lavaOverTheFeetBeside, lavaStreamBeside } from "./lavaFlow";
import { holdTheDriftAtEdges, keepOffLavaAndFire, keepStepsOnTheirLanding, lavaNeverCost, stepEndsInLava, FORBIDDEN } from "./nav";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite } from "./testing/siteFixture";
import { siteWorld, type SiteWorld } from "./testing/siteWorld";

/* eslint-disable @typescript-eslint/no-require-imports */
const mcData = require("minecraft-data")("1.21.11");
const physicsModule = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] })) as {
  Physics: (data: unknown, world: unknown) => { simulatePlayer: (s: unknown, w: unknown) => void };
  PlayerState: new (bot: unknown, control: Record<string, boolean>) => { apply: (bot: unknown) => void };
};
const PluginPhysics = require("mineflayer-pathfinder/lib/physics.js") as new (bot: unknown) => {
  canStraightLine(path: Vec3[], sprint?: boolean): boolean;
  canSprintJump(path: Vec3[], jumpAfter?: number): boolean;
  canWalkJump(path: Vec3[], jumpAfter?: number): boolean;
};
const AStar = require("mineflayer-pathfinder/lib/astar") as new (start: unknown, movements: Movements, goal: goals.Goal, timeout: number, tickTimeout: number) => { compute(): Planned };
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => unknown;
/* eslint-enable @typescript-eslint/no-require-imports */
type Planned = { status: string; path: Array<Vec3 & { toBreak: unknown[]; toPlace: unknown[] }> };

type Keys = { forward: boolean; back: boolean; left: boolean; right: boolean; jump: boolean; sprint: boolean; sneak: boolean };
const NONE: Keys = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };
type PhysicsBot = Bot & { tick: () => void };
/** A body standing on the ground falls this fast each tick as the physics leaves it (gravity, met by the floor). */
const ON_GROUND_VY = -0.0784000015258789;

/** A bot in `world` with mineflayer's physics, its keys as mineflayer keeps them (a jump queued when pressed), calm, the plugin's walk under way (lavaLedge8q.test's, with that). */
function physicsBot(world: SiteWorld, at: Vec3, yaw: number, velocity = new Vec3(0, ON_GROUND_VY, 0)): PhysicsBot {
  const physics = physicsModule.Physics(mcData, world);
  const controlState: Keys = { ...NONE };
  const bot = Object.assign(new EventEmitter(), {
    version: "1.21.11",
    registry: mcData,
    entity: { position: at.clone(), velocity: velocity.clone(), onGround: true, isInWater: false, isInLava: false, isInWeb: false, isCollidedHorizontally: false, isCollidedVertically: true, elytraFlying: false, yaw, pitch: 0, attributes: {}, effects: {}, height: 1.8 },
    jumpTicks: 0,
    jumpQueued: false,
    fireworkRocketDuration: 0,
    inventory: { slots: [] },
    physics,
    controlState,
    food: 20,
    // The plugin's walk under way (the emulated one: every bot here walks a path).
    pathfinder: { isMoving: () => true },
    blockAt: (p: Vec3) => world.getBlock(p),
    setControlState(control: keyof Keys, state: boolean): void {
      if (controlState[control] === state) return;
      controlState[control] = state;
      if (control === "jump" && state) (bot as unknown as { jumpQueued: boolean }).jumpQueued = true;
    },
    clearControlStates(): void {
      for (const k of Object.keys(controlState) as Array<keyof Keys>) controlState[k] = false;
    },
    tick(): void {
      const state = new physicsModule.PlayerState(bot, { ...controlState });
      physics.simulatePlayer(state, { getBlock: (p: Vec3) => world.getBlock(p) });
      state.apply(bot);
    }
  });
  return bot as unknown as PhysicsBot;
}

const keysOf = (bot: Bot): string => (Object.keys(bot.controlState) as Array<keyof Keys>).filter((k) => bot.controlState[k]).map((k) => (k === "sneak" ? "c" : k[0])).join("") || "-";

/**
 * mineflayer-pathfinder's walk along `nodes` (as lavaLedge8q.test's emulateWalk), `ticks` ticks: each tick the body's
 * physics, the plugin's listener (`turn` replaces its path the first tick the body rises off the ground in a jump, as the
 * plan still being made turned in the run), then, with `guard`, the body's (the step guard and the drift's hold).
 */
function emulateWalk(bot: PhysicsBot, nodes: Vec3[], ticks: number, options: { guard: boolean; turn?: Vec3[] }): { inLava: number; lowest: number; track: string[]; held: string[] } {
  const helper = new PluginPhysics(bot);
  const drift = holdTheDriftAtEdges(bot);
  const stepHold = keepStepsOnTheirLanding(bot, () => 4, () => drift.holding());
  const held: string[] = [];
  bot.on("step_held" as never, ((w: string) => held.push(w)) as never);
  let path = nodes.map((n) => n.clone());
  let turned = false;
  let inLava = 0;
  let lowest = bot.entity.position.y;
  const track: string[] = [];
  for (let i = 0; i < ticks; i++) {
    bot.tick();
    if (options.turn && !turned && !bot.entity.onGround && bot.entity.velocity.y > 0) {
      path = options.turn.map((n) => n.clone());
      turned = true;
    }
    if (path.length > 0) {
      const p = bot.entity.position;
      let dx = path[0].x - p.x;
      let dz = path[0].z - p.z;
      if (Math.abs(dx) <= 0.35 && Math.abs(dz) <= 0.35 && Math.abs(path[0].y - p.y) < 1) {
        path.shift();
        if (path.length > 0) {
          dx = path[0].x - p.x;
          dz = path[0].z - p.z;
        } else bot.clearControlStates();
      }
      if (path.length > 0) {
        bot.entity.yaw = Math.atan2(-dx, -dz);
        bot.setControlState("forward", true);
        bot.setControlState("jump", false);
        if (helper.canStraightLine(path, true)) bot.setControlState("sprint", true);
        else if (helper.canSprintJump(path)) {
          bot.setControlState("jump", true);
          bot.setControlState("sprint", true);
        } else if (helper.canStraightLine(path)) bot.setControlState("sprint", false);
        else if (helper.canWalkJump(path)) {
          bot.setControlState("jump", true);
          bot.setControlState("sprint", false);
        } else {
          bot.setControlState("forward", false);
          bot.setControlState("sprint", false);
        }
      }
    }
    if (options.guard) {
      stepHold();
      drift();
    }
    const p = bot.entity.position;
    lowest = Math.min(lowest, p.y);
    if ((bot.entity as { isInLava?: boolean }).isInLava) inLava++;
    track.push(`${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} ${(bot.entity as { isInLava?: boolean }).isInLava ? "l" : bot.entity.onGround ? "g" : "a"} ${keysOf(bot)}`);
  }
  return { inLava, lowest, track, held };
}

// ---- z9o-s2: the jump at the pit's corner ---------------------------------------------------------------------------

const SEA = readSite("9v-z9o-sea");
/** The captured place; outside its box the lava sea (y 31 and under), netherrack to 33, air over it. */
const seaWorld = (): SiteWorld => siteWorld(SEA, (_x, y) => (y <= 31 ? "minecraft:lava[level=0]" : y <= 33 ? "minecraft:netherrack" : "minecraft:air"));
/** The run's walk from its landing on the walkway (-269.1, 35, -1423.9) (its fall record, tick 76): the plan's nodes as the plugin aims at them (the server test's line gave the same: -269.5,35,-1423.5 > -270.5,35,-1423.5 > -271.5,36,-1422.5 > ...). */
const RUN_NODES = [new Vec3(-270.5, 35, -1423.5), new Vec3(-271.5, 36, -1422.5), new Vec3(-272.5, 36, -1422.5), new Vec3(-273.5, 36, -1422.5), new Vec3(-274.5, 36, -1422.5), new Vec3(-275.5, 36, -1422.5)];
/** The way the plan turned to in the air (the fall record's path: 13 back east). */
const TURNED = [new Vec3(-257.5, 34, -1426.5), new Vec3(-257.5, 34, -1427.5), new Vec3(-257.5, 34, -1428.5)];
/** The run's own ticks 76 to 81 (its fall record, to the tenth): landed at (-269.1, 35, -1423.9), on west-south-west, the jump from (-270.3, 35, -1423.5). */
const RUN_START = new Vec3(-269.05, 35, -1423.9);
const RUN_VELOCITY = new Vec3(-0.18, ON_GROUND_VY, 0.1);
const runBot = (world: SiteWorld = seaWorld()): PhysicsBot => physicsBot(world, RUN_START, Math.atan2(-(RUN_NODES[0].x - RUN_START.x), -(RUN_NODES[0].z - RUN_START.z)), RUN_VELOCITY);

test("9v z9o-s2: the captured place: the walkway at feet 35, the step at the pit's corner, the pit open from the walkway's level down to the lava sea", () => {
  const world = seaWorld();
  const box = (x: number, y: number, z: number): string => world.getBlock(new Vec3(x, y, z))?.boundingBox ?? "?";
  const name = (x: number, y: number, z: number): string => world.getBlock(new Vec3(x, y, z))?.name ?? "?";
  // The walkway (z -1424) the run stood on at feet 35, west of x -265.
  for (let x = -275; x <= -265; x++) assert.equal(box(x, 34, -1424), "block", `the walkway's floor at ${x}`);
  // The step up at the pit's corner (feet 36), over an open column.
  assert.equal(box(-272, 35, -1423), "block", "the step's block");
  assert.equal(box(-272, 34, -1423), "empty", "under the step");
  // The pit south of the walkway: (-271, z -1423) and on south open from 35 to the lava sea at 31.
  for (const z of [-1423, -1422]) {
    for (let y = 35; y >= 32; y--) assert.equal(box(-271, y, z), "empty", `-271,${y},${z}`);
    assert.equal(name(-271, 31, z), "lava", `-271,31,${z}`);
  }
});

test("9v z9o-s2: the run's take-off: the jump lands on the step with the keys held, and comes down in the lava with every key let go after its first tick", () => {
  // Walked with the plugin's keys alone (the run's) to the tick it presses the jump, on the ground, the look on the step's node.
  const bot = runBot();
  const plain = emulateWalk(bot, RUN_NODES, 5, { guard: false });
  assert.ok(plain.track.slice(0, -1).every((l) => l.endsWith(" g fs")) && plain.track[plain.track.length - 1].endsWith(" g fjs"), plain.track.join("\n"));
  const keys = { forward: true, sprint: true, jump: true };
  assert.ok(Math.abs(bot.entity.position.x - -270.3) < 0.1 && Math.abs(bot.entity.position.z - -1423.5) < 0.1, `the run's take-off (-270.3, 35, -1423.5): ${bot.entity.position}`);
  assert.equal(stepEndsInLava(bot, keys), false, "the keys held: onto the step");
  assert.equal(stepEndsInLava(bot, keys, 1), true, "every key let go after the jump's first tick: into the lava");
});

test("9v z9o-s2: the run's walk, its plan turned in the jump's air: the plugin alone goes the run's way into the lava; with the step guard it walks the jump, lands on the step, never in", () => {
  const line = emulateWalk(runBot(), RUN_NODES, 60, { guard: false, turn: TURNED });
  assert.ok(line.inLava > 0, `the plugin alone: ${line.track.join("\n")}`);
  // The run's: x pinned at -270.7 by the step's side, z on south over the pit, into the lava sea at y 31.
  const [x, , z] = line.track[line.track.length - 1].split(" ").map(Number);
  assert.ok(Math.abs(x - -270.7) < 0.05 && Math.abs(z - -1422.2) < 0.15, `the run's spot in the lava (-270.7, 30.6, -1422.2): ${line.track[line.track.length - 1]}`);
  const fix = emulateWalk(runBot(), RUN_NODES, 60, { guard: true, turn: TURNED });
  assert.equal(fix.inLava, 0, fix.track.join("\n"));
  assert.ok(fix.lowest > 34.99, `never off the walkway or the step: lowest ${fix.lowest}`);
  assert.ok(fix.held.some((w) => /the jump would come down in lava with the keys let go in the air; walked/.test(w)), `the guard's words: ${fix.held.join(" | ")}`);
  // Up on the step all the same (the walk's jump, no sprint).
  assert.ok(fix.track.some((l) => l.split(" ")[1] === "36.00" && l.split(" ")[3] === "g"), `onto the step at feet 36: ${fix.track.join("\n")}`);
});

test("9v z9o-s2: the same walk with no turn: on along the step's ledge with the guard as without it (the jump not held up)", () => {
  for (const guard of [false, true]) {
    const walk = emulateWalk(runBot(), RUN_NODES, 60, { guard });
    assert.equal(walk.inLava, 0, `guard ${guard}: ${walk.track.join("\n")}`);
    const [x, y] = walk.track[walk.track.length - 1].split(" ").map(Number);
    assert.ok(x < -275 && Math.abs(y - 36) < 0.01, `guard ${guard}: at the ledge's end: ${walk.track[walk.track.length - 1]}`);
  }
});

test("9v z9o-s2: the run's take-off with no plugin walk under way (a walk pressing its own keys, walkToCell's): the guard leaves the jump as the line did", () => {
  const bot = runBot();
  emulateWalk(bot, RUN_NODES, 5, { guard: false });
  (bot as unknown as { pathfinder: { isMoving: () => boolean } }).pathfinder.isMoving = () => false;
  const drift = holdTheDriftAtEdges(bot);
  const stepHold = keepStepsOnTheirLanding(bot, () => 4, () => drift.holding());
  assert.equal(keysOf(bot), "fjs");
  stepHold();
  assert.equal(keysOf(bot), "fjs");
});

test("9v z9o-s2: the pit's bottom stone, not lava: the guard leaves the jump as it was (a dry miss with the keys let go is not weighed in a calm walk)", () => {
  const world = seaWorld();
  const netherrack = mcData.blocksByName.netherrack.defaultState as number;
  // The pit's floor raised to y 33 (a drop of 2 under the walkway: no hurt), no lava under the jump's way.
  for (let x = -276; x <= -265; x++) for (let z = -1423; z <= -1420; z++) for (let y = 28; y <= 33; y++) if (world.getBlock(new Vec3(x, y, z))?.boundingBox !== "block") world.setBlockStateId(new Vec3(x, y, z), netherrack);
  const bot = runBot(world);
  const walk = emulateWalk(bot, RUN_NODES, 5, { guard: true, turn: TURNED });
  assert.ok(walk.track.some((l) => l.endsWith(" fjs")), `the sprint-jump taken: ${walk.track.join("\n")}`);
  assert.equal(walk.held.length, 0, walk.held.join(" | "));
});

// ---- z9s-s6: the soul sand floor at the lava sea's level -------------------------------------------------------------

const SHORE = readSite("9v-z9s-shore");
const shoreWorld = (): SiteWorld => siteWorld(SHORE, (_x, y) => (y <= 31 ? "minecraft:lava[level=0]" : y <= 33 ? "minecraft:netherrack" : "minecraft:air"));
const lookupIn = (world: SiteWorld) => (p: Vec3): ReturnType<SiteWorld["getBlock"]> => world.getBlock(p);

test("9v z9s-s6: the captured floor: soul sand at the lava sea's level, a tongue of lava sources in it along x 2220; their top over the feet on the soul sand", () => {
  const world = shoreWorld();
  const look = lookupIn(world);
  for (let z = 836; z <= 841; z++) assert.equal(look(new Vec3(2220, 31, z))?.name, "lava", `2220,31,${z}`);
  for (const [x, z] of [[2219, 840], [2219, 841], [2220, 842], [2221, 841]]) assert.equal(look(new Vec3(x, 31, z))?.name, "soul_sand", `${x},31,${z}`);
  assert.equal(floorTop(look(new Vec3(2219, 31, 840))), 0.875);
  // The run's first hurt (2219.7, 31.9, 841.6) and the server test's line (2219.74, 31.875, 841.77): standing on the soul
  // sand, the box 0.04 over the lava's cell: in lava by the server's rule.
  assert.equal(boxInLava(look, new Vec3(2219.74, 31.875, 841.77)), true);
  assert.equal(boxInLava(look, new Vec3(2219.5, 31.875, 841.5)), false, "the cell's middle: 0.2 off");
});

test("9v z9s-s6: lavaOverTheFeetBeside: a soul sand cell with a source at its floor's level round it; not a full block's, not a lower lava's", () => {
  const look = lookupIn(shoreWorld());
  // The run's cells (node y 32: the feet over the soul sand at 31).
  for (const [x, z] of [[2219, 840], [2219, 841], [2219, 842], [2220, 842], [2221, 842], [2221, 840]]) assert.equal(lavaOverTheFeetBeside(look, new Vec3(x, 32, z)), true, `${x},32,${z}`);
  // Two off the tongue: none.
  for (const [x, z] of [[2218, 840], [2218, 841], [2219, 843], [2220, 843]]) assert.equal(lavaOverTheFeetBeside(look, new Vec3(x, 32, z)), false, `${x},32,${z}`);
  // A full block's floor beside a source at its level: the feet stand over the lava's top (6d's "a source beside is not this").
  const built = (floor: string, lava: string): SiteWorld => {
    const palette = ["minecraft:air", `minecraft:${floor}`, `minecraft:${lava}`];
    const kept = { x0: -2, x1: 2, y0: 60, y1: 66, z0: -2, z1: 2 };
    const rows: SiteFixture["rows"] = [];
    for (let y = kept.y0; y <= kept.y1; y++) for (let z = kept.z0; z <= kept.z1; z++) rows.push([y, z, y < 63 ? [[0, 5, 1]] : y === 63 ? [[0, 1, 1], [1, 1, 2], [2, 3, 1]] : [[0, 5, 0]]]);
    return siteWorld({ name: "built", dim: "the_nether", kept, from: "built", palette, rows } as SiteFixture, (_x, y) => (y < 64 ? `minecraft:${floor}` : "minecraft:air"));
  };
  // The lava at x -1 in the floor's row (y 63), the cell at x 0 (its floor at 63).
  assert.equal(lavaOverTheFeetBeside(lookupIn(built("soul_sand", "lava[level=0]")), new Vec3(0, 64, 0)), true, "soul sand by a source");
  assert.equal(lavaOverTheFeetBeside(lookupIn(built("netherrack", "lava[level=0]")), new Vec3(0, 64, 0)), false, "netherrack by a source");
  assert.equal(lavaOverTheFeetBeside(lookupIn(built("soul_sand", "lava[level=2]")), new Vec3(0, 64, 0)), false, "soul sand by running lava of 6/9 (its top under the feet)");
  assert.equal(lavaStreamBeside(lookupIn(built("soul_sand", "lava[level=0]")), new Vec3(0, 64, 0)), false, "6d's rule does not see it");
});

/** A bot over `world` with what mineflayer-pathfinder's Movements and A* read (as lavaLedge8q.test's). */
function plannerBot(world: SiteWorld): Bot {
  return {
    registry: mcData,
    version: "1.21.11",
    entity: { id: 1, position: new Vec3(0, 0, 0), effects: {}, onGround: true },
    entities: {},
    game: { minY: -64, height: 384, dimension: "minecraft:the_nether" },
    inventory: { items: () => [], slots: [] },
    blockAt: (p: Vec3) => world.getBlock(p),
    on: () => undefined,
    once: () => undefined,
    pathfinder: { bestHarvestTool: () => null, isMoving: () => false }
  } as unknown as Bot;
}

/** The walk's planner over the place (setupNavigation's moves and lava rules: lavaNeverCost, 6d's stream rule; with `rule`, 9v's). */
function planOver(world: SiteWorld, from: Vec3, goal: goals.Goal, rule: boolean): Planned {
  const bot = plannerBot(world);
  const m = new Movements(bot);
  m.canDig = true;
  m.allowSprinting = true;
  m.allowParkour = false;
  m.allow1by1towers = false;
  m.maxDropDown = 4;
  m.infiniteLiquidDropdownDistance = false;
  (m as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks = [];
  keepOffLavaAndFire(bot, m);
  const look = lookupIn(world);
  m.exclusionAreasStep.push((block: { position?: Vec3 }) => (block.position ? lavaNeverCost(look, block.position) : 0));
  m.exclusionAreasStep.push((block: { position?: Vec3 }) => (block.position && lavaStreamBeside(look, block.position) ? FORBIDDEN : 0));
  if (rule) m.exclusionAreasStep.push((block: { position?: Vec3 }) => (block.position && lavaOverTheFeetBeside(look, block.position) ? FORBIDDEN : 0));
  return new AStar(new Move(from.x, from.y, from.z, 0, 0), m, goal, 8000, 8000).compute();
}

const nodes = (r: Planned): string => r.path.map((n) => `${n.x},${n.y},${n.z}`).join(" ");
const beside = (world: SiteWorld, r: Planned): Planned["path"] => r.path.filter((n) => lavaOverTheFeetBeside(lookupIn(world), new Vec3(n.x, n.y, n.z)));

test("9v z9s-s6: the plan past the tongue's end: the line's way stands beside the lava and goes diagonally past a source's corner; with the rule it keeps off", () => {
  const world = shoreWorld();
  // The run's walk (the server test's "near" line plan): from (2218, 32, 839) round the tongue's south end, east.
  const from = new Vec3(2218, 32, 839);
  const goal = new goals.GoalBlock(2223, 32, 841);
  const line = planOver(world, from, goal, false);
  assert.equal(line.status, "success", nodes(line));
  assert.ok(beside(world, line).length > 0, `the line's plan beside the lava: ${nodes(line)}`);
  const fix = planOver(world, from, goal, true);
  assert.equal(fix.status, "success", nodes(fix));
  assert.deepEqual(beside(world, fix).map((n) => `${n.x},${n.y},${n.z}`), [], nodes(fix));
});

test("9v z9s-s6: the walk after escape_lava, from (2219, 32, 840) beside the lava: its first move is off the lava's side, and no cell after the start stands beside it", () => {
  const world = shoreWorld();
  const from = new Vec3(2219, 32, 840);
  const goal = new goals.GoalNear(2228, 34, 835, 3);
  const line = planOver(world, from, goal, false);
  assert.ok(beside(world, line).length > 0, `the line's plan beside the lava: ${nodes(line)}`);
  const fix = planOver(world, from, goal, true);
  assert.equal(fix.status, "success", nodes(fix));
  assert.deepEqual(beside(world, fix).map((n) => `${n.x},${n.y},${n.z}`), [], nodes(fix));
});

// Round 8q (docs/phases/8q.md): z4h-s8's walk off a ledge into the lava sea (131.04 min, the line 05dbfd9). Offline:
// the captured place (fixtures/sites/8q-z4h-ledge), the body's own physics (prismarine-physics, as mineflayer moves the
// bot), mineflayer-pathfinder's movement emulated (its monitorMovement: a node reached within 0.35 across and under 1 up
// or down, in the air too; the look at the next node; its own physics checks for sprint and jump; a node with a block to
// break, and every node after it, aimed at its raw block corner, as its postProcessPath leaves them) and the body's tick
// listener after it (the step guard, then the drift's hold), from where the run's walk stood once the drop's dig was done.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { goals, Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { holdTheDriftAtEdges, keepOffLavaAndFire, keepStepsOnTheirLanding, lavaNeverCost, stepEndsInLava } from "./nav";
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
/* eslint-enable @typescript-eslint/no-require-imports */

type Keys = { forward: boolean; back: boolean; left: boolean; right: boolean; jump: boolean; sprint: boolean; sneak: boolean };
const NONE: Keys = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };
type PhysicsBot = Bot & { tick: () => void };

/** A body standing on the ground falls this fast each tick as the physics leaves it (gravity, met by the floor). */
const ON_GROUND_VY = -0.0784000015258789;

/** A bot in `world` with mineflayer's physics, its keys as mineflayer keeps them (a jump queued when pressed), calm. */
function physicsBot(world: SiteWorld, at: Vec3, yaw: number): PhysicsBot {
  const physics = physicsModule.Physics(mcData, world);
  const controlState: Keys = { ...NONE };
  const bot = Object.assign(new EventEmitter(), {
    version: "1.21.11",
    registry: mcData,
    entity: { position: at.clone(), velocity: new Vec3(0, ON_GROUND_VY, 0), onGround: true, isInWater: false, isInLava: false, isInWeb: false, isCollidedHorizontally: false, isCollidedVertically: true, elytraFlying: false, yaw, pitch: 0, attributes: {}, effects: {}, height: 1.8 },
    jumpTicks: 0,
    jumpQueued: false,
    fireworkRocketDuration: 0,
    inventory: { slots: [] },
    physics,
    controlState,
    food: 20,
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
 * mineflayer-pathfinder's walk along `nodes` (feet positions as it aims at them), `ticks` ticks: each tick the body's
 * physics, the plugin's listener, then the body's (the step guard and the drift's hold, as setupNavigation's).
 */
function emulateWalk(bot: PhysicsBot, nodes: Vec3[], ticks: number): { lowest: number; track: string[]; held: string[] } {
  const helper = new PluginPhysics(bot);
  const drift = holdTheDriftAtEdges(bot);
  const stepHold = keepStepsOnTheirLanding(bot, () => 4, () => drift.holding());
  const held: string[] = [];
  bot.on("step_held" as never, ((w: string) => held.push(w)) as never);
  const path = nodes.map((n) => n.clone());
  const monitor = (): void => {
    if (path.length === 0) return;
    const p = bot.entity.position;
    let dx = path[0].x - p.x;
    let dz = path[0].z - p.z;
    if (Math.abs(dx) <= 0.35 && Math.abs(dz) <= 0.35 && Math.abs(path[0].y - p.y) < 1) {
      path.shift();
      if (path.length === 0) {
        bot.clearControlStates();
        bot.entity.velocity.x = 0;
        bot.entity.velocity.z = 0;
        return;
      }
      dx = path[0].x - p.x;
      dz = path[0].z - p.z;
    }
    bot.entity.yaw = Math.atan2(-dx, -dz);
    bot.setControlState("forward", true);
    bot.setControlState("jump", false);
    if (helper.canStraightLine(path, true)) {
      bot.setControlState("sprint", true);
    } else if (helper.canSprintJump(path)) {
      bot.setControlState("jump", true);
      bot.setControlState("sprint", true);
    } else if (helper.canStraightLine(path)) {
      bot.setControlState("sprint", false);
    } else if (helper.canWalkJump(path)) {
      bot.setControlState("jump", true);
      bot.setControlState("sprint", false);
    } else {
      bot.setControlState("forward", false);
      bot.setControlState("sprint", false);
    }
  };
  let lowest = bot.entity.position.y;
  const track: string[] = [];
  for (let i = 0; i < ticks; i++) {
    bot.tick();
    monitor();
    stepHold();
    drift();
    const p = bot.entity.position;
    lowest = Math.min(lowest, p.y);
    track.push(`${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} ${(bot.entity as { isInLava?: boolean }).isInLava ? "l" : bot.entity.onGround ? "g" : "a"} ${keysOf(bot)}`);
  }
  return { lowest, track, held };
}

const SITE = readSite("8q-z4h-ledge");
/** The captured place; outside its box netherrack over the lava sea (y 31 and below). */
const ledgeWorld = (): SiteWorld => siteWorld(SITE, (_x, y) => (y <= 31 ? "minecraft:lava[level=0]" : "minecraft:netherrack"));
/**
 * Where the run's walk stood when the drop's dig was done (its fall record: 8 ticks there with no key), and where the
 * server test's line stood (its stop came a tick later in the air).
 */
const AFTER_DIG = [new Vec3(1743.5, 45, 478.5), new Vec3(1743.42, 45, 478.5)];
/**
 * The rest of the run's path (its fall record: 1743 45 478, 1742 42 478, 1741 42 479, 1740 42 479, 1739 43 479): the
 * drop, its block broken, and the nodes after it, at the raw block corners the plugin aims at.
 */
const RUN_NODES = [new Vec3(1742, 42, 478), new Vec3(1741, 42, 479), new Vec3(1740, 42, 479), new Vec3(1739, 43, 479)];
/** The run's own ticks (its fall record): the landing on the corner and the first tick off the ledge. */
const RUN_LANDING = { x: 1742.0, y: 42, z: 477.9 };
const RUN_OFF = { x: 1741.5, y: 41.9, z: 478.3 };

const near = (line: string, at: { x: number; y: number; z: number }, within = 0.1): boolean => {
  const [x, y, z] = line.split(" ").map(Number);
  return Math.abs(x - at.x) <= within && Math.abs(y - at.y) <= within && Math.abs(z - at.z) <= within;
};

test("8q: the captured ledge: a corner block at y 41 with the shaft to the lava sea west and north of it, the ledge on along z 479", () => {
  const world = ledgeWorld();
  const name = (x: number, y: number, z: number): string => world.getBlock(new Vec3(x, y, z))?.name ?? "?";
  assert.equal(name(1742, 41, 478), "blackstone", "the corner's block (the drop's landing)");
  for (const x of [1740, 1741, 1742, 1743]) assert.notEqual(world.getBlock(new Vec3(x, 41, 479))?.boundingBox, "empty", `the ledge at ${x}`);
  // West of the corner (1741, 478) and north of it (1742, 477): open from the ledge's level down to the lava sea at y 31.
  for (const [x, z] of [[1741, 478], [1742, 477]]) {
    for (let y = 42; y >= 32; y--) assert.equal(world.getBlock(new Vec3(x, y, z))?.boundingBox, "empty", `${x},${y},${z}`);
    assert.equal(name(x, 31, z), "lava", `${x},31,${z}`);
  }
});

test("8q: the run's walk on from its drop's dig (the plugin's raw corners): its track is the run's to the landing on the corner, and the step guard holds it there", () => {
  for (const at of AFTER_DIG) {
    const walk = emulateWalk(physicsBot(ledgeWorld(), at, Math.PI / 2), RUN_NODES, 100);
    const landed = walk.track.findIndex((l) => near(l, RUN_LANDING) && l.split(" ")[3] === "g");
    assert.ok(landed > 0, `from ${at}: the run's landing on the corner (${JSON.stringify(RUN_LANDING)}):\n${walk.track.join("\n")}`);
    assert.ok(walk.held.some((w) => /sprinting it would miss its landing; walked/.test(w)), `from ${at}: the run's "walked" at 45: ${walk.held.join(" | ")}`);
    // Held there: never off the ledge (the line went on along the run's ticks: off at (1741.5, 41.9, 478.3), 10.8 into the lava).
    assert.ok(walk.lowest > 41.9, `from ${at}: off the ledge: lowest ${walk.lowest.toFixed(2)}\n${walk.track.join("\n")}`);
    assert.ok(!walk.track.some((l) => near(l, RUN_OFF)), `from ${at}: the run's tick off the ledge`);
    assert.ok(walk.held.some((w) => /the step would miss its landing; keys let go/.test(w)), `from ${at}: the guard's words: ${walk.held.join(" | ")}`);
  }
});

test("8q: the same walk with every node centred (the place as captured, nothing to dig): on along the ledge, as the line", () => {
  const nodes = [new Vec3(1743.5, 45, 478.5), new Vec3(1742.5, 42, 478.5), new Vec3(1741.5, 42, 479.5), new Vec3(1740.5, 42, 479.5), new Vec3(1739.5, 43, 479.5)];
  const walk = emulateWalk(physicsBot(ledgeWorld(), new Vec3(1744.5, 46, 478.5), Math.PI / 2), nodes, 80);
  assert.ok(walk.lowest > 41.9, walk.track.join("\n"));
  const [x, y, z] = walk.track[walk.track.length - 1].split(" ").map(Number);
  assert.ok(Math.hypot(x - 1739.5, z - 479.5) < 0.5 && Math.abs(y - 43) < 0.01, `at the last node: ${walk.track[walk.track.length - 1]}`);
});

test("8q: stepEndsInLava: the run's step from the corner toward the ledge's raw corner comes down in the lava sea; the drop onto the corner and the way along the ledge do not", () => {
  const world = ledgeWorld();
  // The run's landing tick: on the corner's north-west edge, the plugin's keys toward (1741, 479).
  const off = physicsBot(world, new Vec3(1741.99, 42, 477.87), Math.atan2(-(1741 - 1741.99), -(479 - 477.87)));
  assert.equal(stepEndsInLava(off, { forward: true, sprint: true }), true);
  // From the corner's middle along the ledge (west, toward (1740.5, 479.5)): no.
  const along = physicsBot(world, new Vec3(1741.5, 42, 479.5), Math.PI / 2);
  assert.equal(stepEndsInLava(along, { forward: true, sprint: true }), false);
  // The drop of 3 from the step at 45 onto the corner, walked (the guard's own "walked"): it lands on the corner (its
  // take-off over the corner's own column and the shaft's north one: not all down to lava).
  const drop = physicsBot(world, new Vec3(1743.0, 45, 478.3), Math.atan2(-(1742 - 1743.0), -(478 - 478.3)));
  assert.equal(stepEndsInLava(drop, { forward: true }), false);
  // The server test's place before its gravel was hung again: the gravel under the ledge fallen to (1740, 33..35, 479),
  // on the line of the fall the keys held would take (south-west under the ledge); the body's own fall (the plugin lets
  // go in the air) went straight down into the lava. The take-off's column decides: into lava.
  const fallen = ledgeWorld();
  for (let y = 37; y <= 40; y++) fallen.setBlockStateId(new Vec3(1740, y, 479), mcData.blocksByName.air.defaultState);
  for (let y = 33; y <= 35; y++) fallen.setBlockStateId(new Vec3(1740, y, 479), mcData.blocksByName.gravel.defaultState);
  const server = physicsBot(fallen, new Vec3(1741.99, 42, 477.88), ((180 - 41) * Math.PI) / 180);
  server.entity.velocity.x = -0.083;
  server.entity.velocity.z = 0.003;
  assert.equal(stepEndsInLava(server, { forward: true, sprint: true }), true);
});

// ---- built places: a gap a sprint's jump clears, its bottom stone or lava ----------------------------------------------

const BOX = { x0: -4, x1: 16, y0: 40, y1: 70, z0: -4, z1: 4 };
/** Stone to y 63 (the feet at 64) but a gap 2 wide at x 4 and 5, `deep` deep; its bottom cell `bottom` (stone, lava or water). */
function gapPlace(deep: number, bottom: "stone" | "lava" | "water"): SiteWorld {
  const palette = ["minecraft:air", "minecraft:stone", "minecraft:lava[level=0]", "minecraft:water[level=0]"];
  const rows: SiteFixture["rows"] = [];
  for (let y = BOX.y0; y <= BOX.y1; y++) {
    for (let z = BOX.z0; z <= BOX.z1; z++) {
      const runs: Array<[number, number, number]> = [];
      for (let x = BOX.x0; x <= BOX.x1; x++) {
        const inGap = x >= 4 && x <= 5;
        let i = y <= 63 ? 1 : 0;
        if (inGap && y > 63 - deep && y <= 63) i = y === 64 - deep ? (bottom === "lava" ? 2 : bottom === "water" ? 3 : 1) : 0;
        const last = runs[runs.length - 1];
        if (last && last[2] === i) last[1]++;
        else runs.push([x - BOX.x0, 1, i]);
      }
      rows.push([y, z, runs]);
    }
  }
  const fixture = { name: "gap", dim: "overworld", kept: BOX, from: "built", palette, rows } as SiteFixture;
  return siteWorld(fixture, (_x, y) => (y <= 63 ? "minecraft:stone" : "minecraft:air"));
}

/** The guard's one look at the rim (3.5, 64), sprinting east toward the gap; the keys after it. */
function lookAtTheRim(world: SiteWorld): string {
  const bot = physicsBot(world, new Vec3(3.5, 64, 0.5), -Math.PI / 2);
  const drift = holdTheDriftAtEdges(bot);
  const stepHold = keepStepsOnTheirLanding(bot, () => 4, () => drift.holding());
  bot.setControlState("forward", true);
  bot.setControlState("sprint", true);
  stepHold();
  return keysOf(bot);
}

test("8q: the jump the plugin may make still counts over a gap whose bottom is no lava; over lava it does not (sprint off at the rim, never in)", () => {
  // A gap 2 wide and 10 deep: the plain sprint falls in, a sprint's jump from the rim clears it.
  for (const bottom of ["stone", "water"] as const) assert.equal(lookAtTheRim(gapPlace(10, bottom)), "fs", `bottom ${bottom}: the keys as they were (6b's rule)`);
  assert.equal(stepEndsInLava(physicsBot(gapPlace(10, "lava"), new Vec3(3.5, 64, 0.5), -Math.PI / 2), { forward: true, sprint: true }), true);
  const held = lookAtTheRim(gapPlace(10, "lava"));
  assert.ok(!held.includes("s") && !held.includes("j"), `bottom lava: no sprint, no jump: ${held}`);
  // The plugin's keys pressed again every tick for 2 s: the guard edges the body to the rim and holds it there.
  const bot = physicsBot(gapPlace(10, "lava"), new Vec3(1.5, 64, 0.5), -Math.PI / 2);
  const drift = holdTheDriftAtEdges(bot);
  const stepHold = keepStepsOnTheirLanding(bot, () => 4, () => drift.holding());
  let lowest = 64;
  for (let i = 0; i < 40; i++) {
    bot.setControlState("forward", true);
    bot.setControlState("sprint", true);
    stepHold();
    drift();
    bot.tick();
    lowest = Math.min(lowest, bot.entity.position.y);
  }
  assert.ok(lowest >= 64 - 1e-6, `into the gap: lowest ${lowest.toFixed(2)}`);
  assert.ok(bot.entity.position.x > 3.3 && bot.entity.position.x - 0.3 < 4, `at the rim: ${bot.entity.position.x.toFixed(2)}`);
});

// ---- the owner's word (2026-11-23): "lava should never count as a safe landing for a jump" -----------------------------
// In every mode: a jump, a parkour jump, a drop or a step whose landing, or a cell the body falls through to it, is lava
// is never taken, by the planner (mineflayer-pathfinder's moves with nav.ts's rules on them) nor the step guard; lava is
// never the landing water is.

/* eslint-disable @typescript-eslint/no-require-imports */
const AStar = require("mineflayer-pathfinder/lib/astar") as new (start: unknown, movements: Movements, goal: goals.Goal, timeout: number, tickTimeout: number) => { compute(): Planned };
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => unknown;
/* eslint-enable @typescript-eslint/no-require-imports */
type Planned = { status: string; path: Array<Vec3 & { toBreak: unknown[]; toPlace: unknown[]; parkour?: boolean }> };

/** A bot over `world` with what mineflayer-pathfinder's Movements and A* read (as surfaceWalk.test's). */
function plannerBot(world: SiteWorld): Bot {
  return {
    registry: mcData,
    version: "1.21.11",
    entity: { id: 1, position: new Vec3(0, 0, 0), effects: {}, onGround: true },
    entities: {},
    game: { minY: -64, height: 384, dimension: "minecraft:overworld" },
    inventory: { items: () => [], slots: [] },
    blockAt: (p: Vec3) => world.getBlock(p),
    on: () => undefined,
    once: () => undefined,
    pathfinder: { bestHarvestTool: () => null, isMoving: () => false }
  } as unknown as Bot;
}

/** The walk's movements as setupNavigation sets them for this (no digging, parkour on: the overworld), keepOffLavaAndFire's moves and its step rule for lava (lavaNeverCost). */
function planOver(world: SiteWorld, from: Vec3, goal: goals.Goal): Planned {
  const bot = plannerBot(world);
  const m = new Movements(bot);
  m.canDig = false;
  m.allowSprinting = true;
  m.allowParkour = true;
  m.allow1by1towers = false;
  m.maxDropDown = 4;
  m.infiniteLiquidDropdownDistance = false;
  (m as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks = [];
  keepOffLavaAndFire(bot, m);
  const lookup = (p: Vec3): ReturnType<SiteWorld["getBlock"]> => world.getBlock(p);
  m.exclusionAreasStep.push((block: { position?: Vec3 }) => (block.position ? lavaNeverCost(lookup, block.position) : 0));
  return new AStar(new Move(from.x, from.y, from.z, 0, 0), m, goal, 8000, 8000).compute();
}

const nodes = (r: Planned): string => r.path.map((n) => `${n.x},${n.y},${n.z}${n.parkour ? "j" : ""}`).join(" ");

/** Stone to y 63 (the feet at 64); `cells` sets others (x, y, z) to a state ("air" empties). */
function builtPlace(cells: (x: number, y: number, z: number) => string | null): SiteWorld {
  const palette = ["minecraft:air", "minecraft:stone", "minecraft:lava[level=0]", "minecraft:water[level=0]"];
  const rows: SiteFixture["rows"] = [];
  for (let y = BOX.y0; y <= BOX.y1; y++) {
    for (let z = BOX.z0; z <= BOX.z1; z++) {
      const runs: Array<[number, number, number]> = [];
      for (let x = BOX.x0; x <= BOX.x1; x++) {
        const set = cells(x, y, z);
        const i = set === null ? (y <= 63 ? 1 : 0) : palette.indexOf(set === "lava" ? "minecraft:lava[level=0]" : set === "water" ? "minecraft:water[level=0]" : `minecraft:${set}`);
        const last = runs[runs.length - 1];
        if (last && last[2] === i) last[1]++;
        else runs.push([x - BOX.x0, 1, i]);
      }
      rows.push([y, z, runs]);
    }
  }
  return siteWorld({ name: "built", dim: "overworld", kept: BOX, from: "built", palette, rows } as SiteFixture, (_x, y) => (y <= 63 ? "minecraft:stone" : "minecraft:air"));
}

/** A gap 2 wide (x 4 and 5) across the box, 10 deep, its bottom cell `bottom`. */
const gap10 = (bottom: "stone" | "lava" | "water"): SiteWorld => builtPlace((x, y) => (x >= 4 && x <= 5 && y > 53 && y <= 63 ? (y === 54 && bottom !== "stone" ? bottom : "air") : null));

test("8q, the owner's word: the planner jumps a gap whose bottom is stone or water, never one whose bottom is lava", () => {
  const across = (r: Planned): boolean => r.path.some((n, i) => i > 0 && n.parkour === true && Math.min(n.x, r.path[i - 1].x) < 4 && Math.max(n.x, r.path[i - 1].x) > 5);
  for (const bottom of ["stone", "water"] as const) {
    const r = planOver(gap10(bottom), new Vec3(1, 64, 0), new goals.GoalBlock(9, 64, 0));
    assert.equal(r.status, "success", `${bottom}: ${nodes(r)}`);
    assert.ok(across(r), `${bottom}: a jump across: ${nodes(r)}`);
  }
  const r = planOver(gap10("lava"), new Vec3(1, 64, 0), new goals.GoalBlock(9, 64, 0));
  assert.ok(!across(r), `over lava: ${nodes(r)}`);
  assert.ok(!r.path.some((n) => n.x >= 4 && n.x <= 5 && Math.abs(n.z) <= 4), `no node over the lava's gap: ${nodes(r)}`);
});

test("8q, the owner's word: a jump whose landing is lava is never planned; one into water is", () => {
  // A gap 2 wide and 10 deep (stone at its bottom), the far side's first cell holding lava or water at the feet (on stone).
  const place = (landing: "lava" | "water"): SiteWorld => builtPlace((x, y) => (x >= 4 && x <= 5 && y > 53 && y <= 63 ? "air" : x === 6 && y === 64 ? landing : null));
  const wet = planOver(place("water"), new Vec3(3, 64, 0), new goals.GoalBlock(6, 64, 0));
  assert.equal(wet.status, "success", nodes(wet));
  assert.ok(wet.path.some((n) => n.parkour && n.x === 6), `the jump into the water: ${nodes(wet)}`);
  const hot = planOver(place("lava"), new Vec3(3, 64, 0), new goals.GoalBlock(9, 64, 0));
  assert.ok(!hot.path.some((n) => n.x === 6 && n.y === 64 && Math.abs(n.z) <= 4), `no landing in the lava (x 6 inside the box; the way round it outside is stone): ${nodes(hot)}`);
  assert.ok(!hot.path.some((n, i) => i > 0 && n.parkour && hot.path[i - 1].x <= 3 && n.x >= 6), `no jump from the near side: ${nodes(hot)}`);
});

test("8q, the owner's word: a drop whose landing is lava, or through lava to a floor, is never planned; into water and onto stone it is", () => {
  // The floor from x 4 on 3 lower (its top at 60, the feet at 61); the landing cell (4, 61, z) holding `landing`.
  const lower = (landing: "lava" | "water" | null, through = false): SiteWorld =>
    builtPlace((x, y) => {
      if (x < 4) return null;
      if (y > 60 && y <= 63) return through && x === 4 && y === 62 ? "lava" : landing && y === 61 && x === 4 ? landing : "air";
      return null;
    });
  for (const [label, world] of [["stone", lower(null)], ["water", lower("water")]] as const) {
    const r = planOver(world, new Vec3(2, 64, 0), new goals.GoalBlock(8, 61, 0));
    assert.equal(r.status, "success", `${label}: ${nodes(r)}`);
    assert.ok(r.path.some((n) => n.x === 4 && n.y === 61 && n.z === 0), `${label}: the drop at (4, 0): ${nodes(r)}`);
  }
  for (const [label, world] of [["into lava", lower("lava")], ["through lava", lower(null, true)]] as const) {
    const r = planOver(world, new Vec3(2, 64, 0), new goals.GoalBlock(8, 61, 0));
    assert.ok(!r.path.some((n) => n.x === 4 && n.z === 0), `${label}: no drop at (4, 0): ${nodes(r)}`);
  }
});

test("8q, the owner's word: a jump pressed outside a fight whose landing is lava is weighed and not taken; into water it is", () => {
  // A pool 3 wide at x 4 to 6, its surface at the floor's level (y 63, on stone), beyond the guard's look for a drop
  // from x 0.5 (2.5 ahead: x 3); the plugin's sprint-jump east from there, at the sprint's speed, lands in it.
  const pool = (liquid: "lava" | "water"): SiteWorld => builtPlace((x, y) => (x >= 4 && x <= 6 && y === 63 ? liquid : null));
  const jumpFrom = (world: SiteWorld): PhysicsBot => {
    const bot = physicsBot(world, new Vec3(0.5, 64, 0.5), -Math.PI / 2);
    bot.entity.velocity.x = 0.28;
    return bot;
  };
  const keysAfterOneLook = (world: SiteWorld): string => {
    const bot = jumpFrom(world);
    const drift = holdTheDriftAtEdges(bot);
    const stepHold = keepStepsOnTheirLanding(bot, () => 4, () => drift.holding());
    for (const k of ["forward", "sprint", "jump"] as const) bot.setControlState(k, true);
    stepHold();
    return keysOf(bot);
  };
  assert.equal(stepEndsInLava(jumpFrom(pool("lava")), { forward: true, sprint: true, jump: true }), true, "the sprint-jump comes down in the lava");
  assert.equal(keysAfterOneLook(pool("water")), "fjs", "into water: the keys as they were");
  const held = keysAfterOneLook(pool("lava"));
  assert.notEqual(held, "fjs", `into lava: weighed (${held})`);
  // The plugin's keys pressed again every tick for 2 s: never in the lava.
  const bot = jumpFrom(pool("lava"));
  const drift = holdTheDriftAtEdges(bot);
  const stepHold = keepStepsOnTheirLanding(bot, () => 4, () => drift.holding());
  let burnt = 0;
  for (let i = 0; i < 40; i++) {
    for (const k of ["forward", "sprint", "jump"] as const) bot.setControlState(k, true);
    stepHold();
    drift();
    bot.tick();
    if ((bot.entity as { isInLava?: boolean }).isInLava) burnt++;
  }
  assert.equal(burnt, 0, `ticks in the lava: ${burnt}, at ${bot.entity.position}`);
});

// ---- the second death of the class: z4b-s2 (238.16 min, server 2, the line 05dbfd9) ------------------------------------
// mc.goTo({x: 1006, z: -740}) in the Nether, 8 blaze rods and 7 pearls carried: its stage's path (its fall record:
// 1002 39 -696, 1003 38 -697, 1004 38 -698, 1005 39 -699, 1005 40 -700) dug at (1002.5, 39, -695.5) for 15 ticks, walked
// to the next node's raw corner, stepped down 1 onto the corner of a block at y 37 with a hole beside it down to the lava
// sea at y 31, and the diagonal to the next raw corner over that hole: 6.6 into the lava.

const SITE2 = readSite("8q-z4b-ledge");
const ledge2World = (): SiteWorld => siteWorld(SITE2, (_x, y) => (y <= 31 ? "minecraft:lava[level=0]" : "minecraft:netherrack"));
/** Where the run's walk stood while it dug (the fall record's 15 ticks with no key). */
const AFTER_DIG2 = new Vec3(1002.5, 39, -695.5);
/** The rest of its path at the raw block corners the plugin aims at after the node with the dig. */
const RUN2_NODES = [new Vec3(1003, 38, -697), new Vec3(1004, 38, -698), new Vec3(1005, 39, -699), new Vec3(1005, 40, -700)];
/** Its fall record's landing on the corner and its first tick off it. */
const RUN2_LANDING = { x: 1003.0, y: 38, z: -697.1 };
const RUN2_OFF = { x: 1003.3, y: 37.9, z: -697.5 };

test("8q: z4b-s2's place as captured: the block (1003, 37, -697) under the corner, the hole (1003, -698) beside it open down to the lava sea", () => {
  const world = ledge2World();
  assert.equal(world.getBlock(new Vec3(1003, 37, -697))?.boundingBox, "block");
  assert.equal(world.getBlock(new Vec3(1004, 37, -698))?.boundingBox, "block", "the next node's floor");
  for (let y = 38; y >= 32; y--) assert.equal(world.getBlock(new Vec3(1003, y, -698))?.boundingBox, "empty", `1003,${y},-698`);
  assert.equal(world.getBlock(new Vec3(1003, 31, -698))?.name, "lava");
});

test("8q: z4b-s2's walk on from its dig (the plugin's raw corners): its track is the run's to the step down onto the corner, and the step guard holds it there", () => {
  const walk = emulateWalk(physicsBot(ledge2World(), AFTER_DIG2, 0), RUN2_NODES, 100);
  // A tick behind the run's to its rounding (its walk began a tick sooner after the dig): within 0.15.
  const landed = walk.track.findIndex((l) => near(l, RUN2_LANDING, 0.15) && l.split(" ")[3] === "g");
  assert.ok(landed > 0, `the run's step down onto the corner (${JSON.stringify(RUN2_LANDING)}):\n${walk.track.join("\n")}`);
  assert.ok(walk.lowest > 37.9, `off the corner: lowest ${walk.lowest.toFixed(2)}\n${walk.track.join("\n")}`);
  assert.ok(!walk.track.some((l) => near(l, RUN2_OFF)), "not the run's tick off the corner");
  assert.ok(walk.held.some((w) => /the step would miss its landing; keys let go/.test(w)), `the guard's words: ${walk.held.join(" | ")}`);
});

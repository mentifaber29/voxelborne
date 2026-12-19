// Round 10c (docs/phases/10c.md): the bot's jumps. The owner's word (2026-11-25): jumps it surely makes everywhere, a gap
// one wide above all; no long jumps while something can hit it in flight; no jump onto a landing with dangerous mobs; no
// jump where the box can catch sideways on a block. Offline: the body's physics (prismarine-physics as mineflayer moves the
// bot, mineflayer-pathfinder's walk emulated: testing/jumpLab.ts) and the plugin's own A* over the moves as
// setupNavigation sets them with keepOffLavaAndFire's.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import zlib from "node:zlib";
import type { Bot } from "mineflayer";
import { goals, Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { fightingMovements } from "./combat";
import { burningInTheGap, deadlyUnderTheFlight, forgetJumpWatch, hostileAtLanding, jumpLength, jumpRefusal, plannedSimpleGap, simpleJump, tapPlan, threatNow, updateJumpWatch } from "./jumps";
import { lavaOverTheFeetBeside, lavaStreamBeside } from "./lavaFlow";
import { bridgingMovements, diagonalUpPastHole, keepOffLavaAndFire, lavaNeverCost, setupNavigation, FORBIDDEN } from "./nav";
import { firstBridge } from "./lavaBridge";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { enterFight } from "./fightEdge";
import { rimAhead } from "./rimGuard";
import { emulateWalk, labBot, labWorld, ON_GROUND_VY, type LabWorld, type PhysicsBot } from "./testing/jumpLab";
import { readSite } from "./testing/siteFixture";
import { siteWorld, type SiteWorld } from "./testing/siteWorld";

/* eslint-disable @typescript-eslint/no-require-imports */
const mcData = require("minecraft-data")("1.21.11");
const AStar = require("mineflayer-pathfinder/lib/astar") as new (start: unknown, movements: Movements, goal: goals.Goal, timeout: number, tickTimeout: number) => { compute(): Planned };
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => unknown;
/* eslint-enable @typescript-eslint/no-require-imports */
type Planned = { status: string; path: Array<Vec3 & { parkour?: boolean; toPlace?: unknown[] }> };

// ---- the physics: what a simple and a long jump survive ------------------------------------------------------------------

type Approach = "run" | "stand" | "turn";

/** A trench `gap` wide (z 2 ..), 23 deep, the far side `dy` up or down; the plugin's walk over it from `approach`. */
function jumpOver(gap: number, dy: number, approach: Approach, options: { letGo?: boolean; hit?: { tick: number; push: { x: number; z: number } } } = {}): { landed: boolean; fell: boolean } {
  const { world, fill } = labWorld();
  fill(new Vec3(-6, 40, -12), new Vec3(6, 40, 20), "stone");
  fill(new Vec3(-6, 63, -12), new Vec3(6, 63, 1), "stone");
  const landZ = 2 + gap;
  const top = 63 + dy;
  fill(new Vec3(-6, 41, landZ), new Vec3(6, top, 20), "stone");
  const feet = top + 1;
  const after = [new Vec3(0.5, feet, landZ + 0.5), new Vec3(0.5, feet, landZ + 1.5), new Vec3(0.5, feet, landZ + 2.5)];
  const [start, nodes] =
    approach === "run"
      ? [new Vec3(0.5, 64, -3.5), [-2.5, -1.5, -0.5, 0.5, 1.5].map((z) => new Vec3(0.5, 64, z)).concat(after)]
      : approach === "stand"
        ? [new Vec3(0.5, 64, 1.5), after]
        : [new Vec3(-3.5, 64, 1.5), [-2.5, -1.5, -0.5, 0.5].map((x) => new Vec3(x, 64, 1.5)).concat(after)];
  const bot = labBot(world, start, Math.atan2(-(nodes[0].x - start.x), -(nodes[0].z - start.z)));
  const r = emulateWalk(bot, nodes, 80, { letGoInAir: options.letGo, hit: options.hit });
  const fell = r.lowest < Math.min(64, feet) - 0.5;
  return { landed: !fell && r.end.y >= feet - 0.01 && r.end.z >= landZ, fell };
}

const PUSH = { front: { x: 0, z: -0.4 }, side: { x: 0.4, z: 0 }, behind: { x: 0, z: 0.4 } };
const fallsUnderHits = (gap: number, dy: number, approach: Approach, push: { x: number; z: number }): number[] => {
  const at: number[] = [];
  for (let tick = 1; tick <= 10; tick++) if (!jumpOver(gap, dy, approach, { hit: { tick, push } }).landed) at.push(tick);
  return at;
};

test("10c, the physics of a simple jump (a gap of 1, up, level or down): it lands from a run, a stand and a turn with the plugin's keys; with every key let go in the air from a stand or a turn; under a hit's push from the side or behind at any of 10 ticks, from the front at 1 tick of 10 at most", () => {
  for (const dy of [1, 0, -1]) {
    for (const approach of ["run", "stand", "turn"] as Approach[]) {
      assert.ok(jumpOver(1, dy, approach).landed, `gap 1 dy ${dy} ${approach}: the plugin's keys`);
      if (approach !== "run") assert.ok(jumpOver(1, dy, approach, { letGo: true }).landed, `gap 1 dy ${dy} ${approach}: the keys let go in the air`);
      assert.deepEqual(fallsUnderHits(1, dy, approach, PUSH.side), [], `gap 1 dy ${dy} ${approach}: a push from the side`);
      assert.deepEqual(fallsUnderHits(1, dy, approach, PUSH.behind), [], `gap 1 dy ${dy} ${approach}: a push from behind`);
      assert.ok(fallsUnderHits(1, dy, approach, PUSH.front).length <= 1, `gap 1 dy ${dy} ${approach}: a push from the front`);
    }
  }
});

test("10c, the physics of a long jump (a gap of 2 or 3): it lands with the plugin's keys held to the end, falls short with every key let go in the air from every take-off, and a hit's push from the side early in the flight puts it into the gap", () => {
  for (const [gap, dy] of [[2, 1], [2, 0], [3, 0]]) {
    for (const approach of ["run", "stand", "turn"] as Approach[]) {
      assert.ok(jumpOver(gap, dy, approach).landed, `gap ${gap} dy ${dy} ${approach}: the plugin's keys`);
      assert.ok(jumpOver(gap, dy, approach, { letGo: true }).fell, `gap ${gap} dy ${dy} ${approach}: the keys let go`);
    }
    const side = fallsUnderHits(gap, dy, "stand", PUSH.side).length + fallsUnderHits(gap, dy, "stand", PUSH.front).length;
    assert.ok(side >= 3, `gap ${gap} dy ${dy}: ${side} of 20 hits put it into the gap`);
  }
});

test("10c: the kinds: a landing 2 along the axis within 1 up or down is a simple jump; 3 and 4 are long", () => {
  assert.equal(jumpLength({ x: 0, y: 64, z: 0 }, { x: 0, y: 64, z: 2 }), 2);
  assert.ok(simpleJump({ x: 0, y: 64, z: 0 }, { x: 0, y: 65, z: 2 }));
  assert.ok(simpleJump({ x: 0, y: 64, z: 0 }, { x: -2, y: 63, z: 0 }));
  assert.ok(!simpleJump({ x: 0, y: 64, z: 0 }, { x: 0, y: 64, z: 3 }));
  assert.ok(!simpleJump({ x: 0, y: 64, z: 0 }, { x: 4, y: 64, z: 0 }));
});

// ---- the planner ----------------------------------------------------------------------------------------------------------

/** A bot over `world` with what the pathfinder's Movements and A* read; `entities` the mobs about. */
function plannerBot(world: LabWorld | SiteWorld, at: Vec3, dimension = "minecraft:overworld", entities: Record<number, unknown> = {}, health = 20): Bot {
  return {
    registry: mcData,
    version: "1.21.11",
    health,
    entity: { id: 1, position: at.clone(), velocity: new Vec3(0, 0, 0), effects: {}, onGround: true, height: 1.8, width: 0.6, eyeHeight: 1.62 },
    entities,
    game: { minY: -64, height: 384, dimension },
    inventory: { items: () => [], slots: [] },
    world,
    blockAt: (p: Vec3) => world.getBlock(p),
    on: () => undefined,
    once: () => undefined,
    pathfinder: { bestHarvestTool: () => null, isMoving: () => false }
  } as unknown as Bot;
}

/** The usual moves as setupNavigation sets them (digging, towers off here, parkour, drops of 4), keepOffLavaAndFire's and the step rules a landing is weighed by. */
function usualMoves(bot: Bot): Movements {
  const m = new Movements(bot);
  m.canDig = false;
  m.allowSprinting = true;
  m.allowParkour = true;
  m.allow1by1towers = false;
  m.maxDropDown = 4;
  m.infiniteLiquidDropdownDistance = false;
  (m as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks = [];
  keepOffLavaAndFire(bot, m);
  const look = (p: Vec3) => bot.blockAt(p);
  m.exclusionAreasStep.push((block: { position?: Vec3 }) => (block.position ? lavaNeverCost(look, block.position) : 0));
  m.exclusionAreasStep.push((block: { position?: Vec3 }) => (block.position && lavaStreamBeside(look, block.position) ? FORBIDDEN : 0));
  m.exclusionAreasStep.push((block: { position?: Vec3 }) => (block.position && lavaOverTheFeetBeside(look, block.position) ? FORBIDDEN : 0));
  return m;
}

const plan = (m: Movements, from: Vec3, to: Vec3): Planned => new AStar(new Move(from.x, from.y, from.z, 0, 0), m, new goals.GoalBlock(to.x, to.y, to.z), 4000, 4000).compute();
const jumps = (r: Planned): string[] => r.path.filter((n) => n.parkour).map((n) => `${n.x},${n.y},${n.z}`);
const show = (r: Planned): string => `${r.status}: ${r.path.map((n) => `${n.x},${n.y},${n.z}${n.parkour ? "j" : ""}`).join(" ")}`;

/** A field (x -8..8, z -10..10, floor top 64) with a trench z 0 .. width-1 wall to wall, `depth` deep, its bottom `bottom`; barriers round it. */
function trenchWorld(width: number, depth: number, bottom: string, floor = "stone"): { world: LabWorld; fill: (a: Vec3, b: Vec3, name: string) => void; set: (p: Vec3, name: string) => void } {
  const lab = labWorld();
  lab.fill(new Vec3(-9, 64 - depth - 3, -11), new Vec3(9, 66, 11), "barrier");
  lab.fill(new Vec3(-8, 64 - depth - 2, -10), new Vec3(8, 66, 10), "air");
  lab.fill(new Vec3(-8, 64 - depth - 2, -10), new Vec3(8, 63, 10), floor);
  lab.fill(new Vec3(-8, 64 - depth, 0), new Vec3(8, 63, width - 1), "air");
  lab.fill(new Vec3(-8, 64 - depth - 1, 0), new Vec3(8, 64 - depth - 1, width - 1), bottom);
  return lab;
}

const FROM = new Vec3(0, 64, -4);
const TO = (width: number): Vec3 => new Vec3(0, 64, width + 3);

test("10c, the Nether (3b had no parkour there): a gap one wide over a column down to lava 18 below is jumped; one 2 wide over it is not (a long jump over lava, as before)", () => {
  for (const [width, jumped] of [[1, true], [2, false]] as const) {
    const { world } = trenchWorld(width, 18, "lava", "netherrack");
    const bot = plannerBot(world, FROM, "minecraft:the_nether");
    const m = usualMoves(bot);
    assert.equal(m.allowParkour, true, "parkour in the Nether");
    const r = plan(m, FROM, TO(width));
    if (jumped) {
      assert.equal(r.status, "success", show(r));
      assert.equal(jumps(r).length, 1, show(r));
    } else assert.equal(jumps(r).length, 0, show(r));
  }
});

test("10c, the Nether: the simple jumps only (no long one there, jumpKnobs.netherLong): a dry gap 2 wide, 18 deep, is jumped in the overworld, not in the Nether; one 1 wide in both", () => {
  for (const [width, dimension, jumped] of [[2, "minecraft:overworld", true], [2, "minecraft:the_nether", false], [1, "minecraft:the_nether", true]] as const) {
    const { world } = trenchWorld(width, 18, "netherrack", "netherrack");
    const bot = plannerBot(world, FROM, dimension);
    const r = plan(usualMoves(bot), FROM, TO(width));
    assert.equal(jumps(r).length, jumped ? 1 : 0, `${dimension} ${width}: ${show(r)}`);
  }
});

test("10c, the overworld: over lava 2 below the floor (a channel) a gap one wide is jumped (the line's rule refused every jump over a column down to lava)", () => {
  const { world } = trenchWorld(1, 2, "lava");
  const bot = plannerBot(world, FROM);
  const r = plan(usualMoves(bot), FROM, TO(1));
  assert.equal(r.status, "success", show(r));
  assert.equal(jumps(r).length, 1, show(r));
});

test("10c: the fight's own moves (combat.ts fightingMovements) take the simple jump over a gap 18 deep, no long one; the calm walk takes the long one", () => {
  for (const width of [1, 2, 3]) {
    const { world } = trenchWorld(width, 18, "stone");
    const bot = plannerBot(world, FROM);
    const usual = usualMoves(bot);
    const calm = plan(usual, FROM, TO(width));
    assert.equal(calm.status, "success", `calm ${width}: ${show(calm)}`);
    assert.equal(jumps(calm).length, 1, `calm ${width}: ${show(calm)}`);
    const fight = plan(fightingMovements(usual), FROM, TO(width));
    if (width === 1) assert.equal(jumps(fight).length, 1, `fight 1: ${show(fight)}`);
    else assert.notEqual(fight.status, "success", `fight ${width}: ${show(fight)}`);
  }
});

test("10c: under fire (an arrow coming at the bot, a bow drawn at it in sight) the plan takes no long jump, the simple one still; calm the long one", () => {
  const { world } = trenchWorld(2, 18, "stone");
  // The trench one wide at x 6: a way round with a simple jump.
  labFill(world, new Vec3(6, 46, 1), new Vec3(6, 63, 1), "stone");
  const arrow = { id: 50, name: "arrow", type: "projectile", position: new Vec3(0.5, 66, -12), velocity: new Vec3(0, 0, 1.5), height: 0.5, width: 0.5 };
  const drawing = { id: 51, name: "skeleton", type: "hostile", position: new Vec3(-6.5, 64, -6.5), velocity: new Vec3(0, 0, 0), height: 1.99, width: 0.6, metadata: { 8: 1 } };
  for (const [what, entities] of [["calm", {}], ["an arrow coming", { 50: arrow }], ["a skeleton drawing", { 51: drawing }]] as const) {
    const bot = plannerBot(world, FROM, "minecraft:overworld", entities as Record<number, unknown>);
    forgetJumpWatch(bot);
    if (what !== "calm") assert.ok(threatNow(bot), `${what}: seen`);
    const r = plan(usualMoves(bot), FROM, TO(2));
    assert.equal(r.status, "success", `${what}: ${show(r)}`);
    const landings = r.path.filter((n) => n.parkour);
    assert.equal(landings.length, 1, `${what}: ${show(r)}`);
    if (what === "calm") assert.equal(landings[0].x, 0, `calm: the long jump straight on: ${show(r)}`);
    else assert.equal(landings[0].x, 6, `${what}: the simple jump at x 6: ${show(r)}`);
  }
});

function labFill(world: LabWorld, a: Vec3, b: Vec3, name: string): void {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const id = require("prismarine-block")(mcData).fromString(`minecraft:${name}`, 0).stateId as number;
  for (let x = a.x; x <= b.x; x++) for (let y = a.y; y <= b.y; y++) for (let z = a.z; z <= b.z; z++) world.setBlockStateId(new Vec3(x, y, z), id);
}

test("10c: no jump onto a landing with a hostile at or next to it (a zombie one beside it): the plan jumps where the landing is clear of it", () => {
  const { world } = trenchWorld(1, 18, "stone");
  const zombie = { id: 60, name: "zombie", type: "hostile", position: new Vec3(1.5, 64, 1.5), velocity: new Vec3(0, 0, 0), height: 1.95, width: 0.6, health: 20 };
  const clear = plan(usualMoves(plannerBot(world, FROM)), FROM, TO(1));
  assert.deepEqual(jumps(clear), ["0,64,1"], show(clear));
  const bot = plannerBot(world, FROM, "minecraft:overworld", { 60: zombie });
  forgetJumpWatch(bot);
  const r = plan(usualMoves(bot), FROM, TO(1));
  assert.equal(r.status, "success", show(r));
  for (const n of r.path.filter((p) => p.parkour)) assert.ok(Math.hypot(n.x + 0.5 - 1.5, n.z + 0.5 - 1.5) > 2.5, `the landing ${n.x},${n.z} clear of the zombie: ${show(r)}`);
  assert.equal(hostileAtLanding([{ name: "zombie", x: 1.5, y: 64, z: 1.5 }], { x: 0, y: 64, z: 1 }), "zombie");
  assert.equal(hostileAtLanding([{ name: "zombie", x: 1.5, y: 64, z: 1.5 }], { x: -2, y: 64, z: 1 }), null);
});

test("10c, lava is never a landing: no jump onto soul sand by a lava source at its level (9v's rule, the plugin weighs a forward jump's head cell only); no jump down beside lava at its landing's level in the gap", () => {
  const { world, set } = trenchWorld(1, 18, "stone");
  // The landing row z 1: soul sand at its floor with lava beside it at the floor's level (x 1).
  set(new Vec3(0, 63, 1), "soul_sand");
  set(new Vec3(1, 63, 1), "lava");
  const bot = plannerBot(world, FROM);
  const lookup = (p: Vec3) => bot.blockAt(p);
  assert.ok(lavaOverTheFeetBeside(lookup, new Vec3(0, 64, 1)), "9v's rule at the landing");
  const r = plan(usualMoves(bot), FROM, new Vec3(0, 64, 4));
  assert.ok(!jumps(r).includes("0,64,1"), show(r));
  // A jump down (the far side one lower) beside a lava pool at the landing's feet level in the gap: refused.
  const lab = labWorld();
  lab.fill(new Vec3(-3, 50, -3), new Vec3(3, 63, 0), "stone");
  lab.fill(new Vec3(-3, 50, 2), new Vec3(3, 62, 5), "stone");
  lab.set(new Vec3(0, 63, 1), "lava");
  const blockAt = (p: Vec3) => lab.world.getBlock(p);
  assert.ok(burningInTheGap(blockAt, { x: 0, y: 64, z: 0 }, { x: 0, y: 63, z: 2 }), "down beside the lava's top");
  assert.ok(!burningInTheGap(blockAt, { x: 0, y: 65, z: 0 }, { x: 0, y: 65, z: 2 }), "level, two over it");
});

// ---- the catch: z9o-s2's pit corner, dry ------------------------------------------------------------------------------

const SEA = readSite("9v-z9o-sea");
/** The place dry: its lava air (the pit open to a floor at 24), outside it netherrack to 33, air over it. */
function dryPit(): SiteWorld {
  const site = { ...SEA, palette: SEA.palette.map((s) => (/^minecraft:lava/.test(s) ? "minecraft:air" : s)) };
  const world = siteWorld(site, (_x, y) => (y <= 24 ? "minecraft:netherrack" : y <= 31 ? "minecraft:air" : y <= 33 ? "minecraft:netherrack" : "minecraft:air"));
  return world;
}
/** The run's walk from its landing on the walkway (9v's lavaShore9v.test: RUN_NODES, RUN_START, the turn 13 back east). */
const RUN_NODES = [new Vec3(-270.5, 35, -1423.5), new Vec3(-271.5, 36, -1422.5), new Vec3(-272.5, 36, -1422.5), new Vec3(-273.5, 36, -1422.5), new Vec3(-274.5, 36, -1422.5)];
const RUN_START = new Vec3(-269.05, 35, -1423.9);
const RUN_VELOCITY = new Vec3(-0.18, ON_GROUND_VY, 0.1);

test("10c, the catch: at z9o-s2's pit corner, dry, the line's diagonal jump up meets the step's face, is held there and, its keys let go in the air (the plan turned), falls into the pit", () => {
  const world = dryPit();
  const bot = labBot(world as unknown as LabWorld, RUN_START, Math.atan2(-(RUN_NODES[0].x - RUN_START.x), -(RUN_NODES[0].z - RUN_START.z)));
  bot.entity.velocity = RUN_VELOCITY.clone();
  const r = emulateWalk(bot, RUN_NODES, 60, { letGoInAir: true });
  assert.ok(r.caught > 0, "caught on the step's face in the air");
  assert.ok(r.lowest < 34, `fell into the pit: lowest ${r.lowest.toFixed(2)}\n${r.track.slice(0, 30).join("\n")}`);
});

test("10c: the plan takes no diagonal jump up past a hole's corner (diagonalUpPastHole): from the walkway up onto the step at z9o-s2's pit corner it walks along and jumps straight up", () => {
  const world = dryPit();
  const bot = plannerBot(world, new Vec3(-270, 35, -1424), "minecraft:the_nether");
  const lookup = (p: Vec3) => bot.blockAt(p);
  assert.ok(diagonalUpPastHole(lookup, { x: -271, y: 35, z: -1424 }, { x: -1, z: 1 }), "the run's take-off: the pit beside");
  const r = plan(usualMoves(bot), new Vec3(-266, 35, -1424), new Vec3(-275, 36, -1423));
  assert.equal(r.status, "success", show(r));
  for (let i = 1; i < r.path.length; i++) {
    const a = r.path[i - 1];
    const b = r.path[i];
    const diagonalUp = b.y > a.y && Math.abs(b.x - a.x) === 1 && Math.abs(b.z - a.z) === 1;
    assert.ok(!(diagonalUp && diagonalUpPastHole(lookup, a, { x: b.x - a.x, z: b.z - a.z })), `no diagonal up past the hole: ${show(r)}`);
  }
});

test("10c: the straight way up the same step (along the walkway, then up south) lands with its keys let go in the air too", () => {
  const world = dryPit();
  const start = new Vec3(-269.5, 35, -1423.5);
  const nodes = [new Vec3(-270.5, 35, -1423.5), new Vec3(-271.5, 35, -1423.5), new Vec3(-271.5, 36, -1422.5), new Vec3(-272.5, 36, -1422.5), new Vec3(-273.5, 36, -1422.5)];
  const bot = labBot(world as unknown as LabWorld, start, Math.PI / 2);
  const r = emulateWalk(bot, nodes, 60, { letGoInAir: true });
  assert.ok(r.lowest >= 34.9, `stayed up: lowest ${r.lowest.toFixed(2)}`);
});

// ---- the take-off --------------------------------------------------------------------------------------------------------

/** A trench `width` wide, `depth` deep (z 2 ..): the plugin's walk from a stand over it, the take-off guard on; `each` sets the scene each tick. */
function takeOff(width: number, depth: number, each: (bot: PhysicsBot, tick: number) => void, extra: Record<string, unknown> = {}): { landed: boolean; fell: boolean; held: string[]; tookOff: number } {
  const { world, fill } = labWorld();
  fill(new Vec3(-6, 63 - depth, -12), new Vec3(6, 63 - depth, 20), "stone");
  fill(new Vec3(-6, 63 - depth, -12), new Vec3(6, 63, 1), "stone");
  fill(new Vec3(-6, 63 - depth, 2 + width), new Vec3(6, 63, 20), "stone");
  const landing = Object.assign(new Vec3(0.5, 64, 2 + width + 0.5), { parkour: true });
  const nodes = [landing, new Vec3(0.5, 64, 3 + width + 0.5), new Vec3(0.5, 64, 4 + width + 0.5)];
  const bot = labBot(world, new Vec3(0.5, 64, 1.5), Math.PI, extra);
  tapPlan(bot);
  const r = emulateWalk(bot, nodes, 100, { guard: true, jumpHold: true, each });
  const fell = r.lowest < 63.5;
  return { landed: !fell && r.end.z >= 2 + width, fell, held: r.held, tookOff: r.tookOff };
}

test("10c, the take-off: a simple jump over a drop 25 deep waits on the rim while an arrow comes at the bot (a hit in its flight would put it into a drop the health does not outlive), and jumps once it has passed; over a drop of 3 it does not wait", () => {
  for (const [depth, waits] of [[25, true], [3, false]] as const) {
    const scene = (bot: PhysicsBot, tick: number): void => {
      // An arrow from ahead for the first 20 ticks, 1.5 a tick at the bot's body.
      const entities = bot.entities as Record<number, unknown>;
      if (tick < 20) {
        const p = bot.entity.position;
        entities[70] = { id: 70, name: "arrow", type: "projectile", position: new Vec3(p.x, p.y + 1, p.z + 6), velocity: new Vec3(0, 0, -1.5), height: 0.5, width: 0.5 };
      } else delete entities[70];
      updateJumpWatch(bot);
    };
    const r = takeOff(1, depth, scene);
    assert.ok(r.landed, `over ${depth}: across (${r.held.join(" | ")})`);
    if (waits) {
      assert.ok(r.held.some((h) => /arrow coming at it.*waits for the shot/.test(h)), `over ${depth}: waited (${r.held.join(" | ")})`);
      assert.ok(r.tookOff >= 20, `over ${depth}: the take-off after the arrow (tick ${r.tookOff})`);
    } else {
      assert.ok(!r.held.some((h) => /jump:/.test(h)), `over ${depth}: no wait (${r.held.join(" | ")})`);
      assert.ok(r.tookOff < 20, `over ${depth}: the take-off at once (tick ${r.tookOff})`);
    }
  }
});

test("10c, the take-off: a long jump planned before the fire is held under fire and a new plan asked for; a hostile at the landing holds a simple one", () => {
  let replans = 0;
  const pathfinder = { isMoving: () => true, movements: {}, setMovements: () => void (replans += 1) };
  const fire = (bot: PhysicsBot): void => {
    (bot.entities as Record<number, unknown>)[71] = { id: 71, name: "skeleton", type: "hostile", position: new Vec3(-6.5, 64, -6.5), velocity: new Vec3(0, 0, 0), height: 1.99, width: 0.6, metadata: { 8: 1 } };
    updateJumpWatch(bot);
  };
  const long = takeOff(2, 18, fire, { pathfinder });
  assert.ok(!long.landed && !long.fell, "held on the rim");
  assert.ok(long.held.some((h) => /a long jump under fire/.test(h)), long.held.join(" | "));
  assert.ok(replans >= 1, "a new plan asked for");
  const mob = (bot: PhysicsBot): void => {
    (bot.entities as Record<number, unknown>)[72] = { id: 72, name: "zombie", type: "hostile", position: new Vec3(1.5, 64, 4.5), velocity: new Vec3(0, 0, 0), height: 1.95, width: 0.6, health: 20 };
    updateJumpWatch(bot);
  };
  const simple = takeOff(1, 18, mob);
  assert.ok(!simple.landed && !simple.fell, "held on the rim");
  assert.ok(simple.held.some((h) => /a zombie at the landing/.test(h)), simple.held.join(" | "));
});

test("10c, the take-off: over a gap of one the plugin's walk runs over at a sprint (no jump pressed); a zombie at the landing holds that too", () => {
  const run = (zombie: boolean): { crossed: boolean; jumped: boolean; held: string[] } => {
    const { world, fill } = labWorld();
    fill(new Vec3(-6, 40, -12), new Vec3(6, 63, 20), "netherrack");
    fill(new Vec3(-6, 41, 2), new Vec3(6, 63, 2), "air");
    fill(new Vec3(-6, 40, 2), new Vec3(6, 40, 2), "lava");
    const nodes = [-2.5, -1.5, -0.5, 0.5, 1.5].map((z) => new Vec3(0.5, 64, z)).concat([Object.assign(new Vec3(0.5, 64, 3.5), { parkour: true }), new Vec3(0.5, 64, 4.5), new Vec3(0.5, 64, 5.5)]);
    const bot = labBot(world, new Vec3(0.5, 64, -3.5), Math.PI);
    tapPlan(bot);
    const r = emulateWalk(bot, nodes, 60, {
      guard: true,
      jumpHold: true,
      each: (b) => {
        if (zombie) (b.entities as Record<number, unknown>)[73] = { id: 73, name: "zombie", type: "hostile", position: new Vec3(1.5, 64, 3.5), velocity: new Vec3(0, 0, 0), height: 1.95, width: 0.6, health: 20 };
        updateJumpWatch(b);
      }
    });
    return { crossed: r.end.z > 3, jumped: r.tookOff >= 0, held: r.held };
  };
  const free = run(false);
  assert.ok(free.crossed && !free.jumped, `ran over with no jump: ${JSON.stringify(free)}`);
  const held = run(true);
  assert.ok(!held.crossed, `held: ${JSON.stringify(held)}`);
  assert.ok(held.held.some((h) => /a zombie at the landing/.test(h)), held.held.join(" | "));
});

// ---- the rim guard and the watch ------------------------------------------------------------------------------------------

test("10c: in a fight the rim guard holds at a column the health does not outlive (7b), not at the gap of the simple jump the plugin's path makes next", () => {
  const { world, fill } = labWorld();
  fill(new Vec3(-6, 40, -12), new Vec3(6, 63, 1), "stone");
  fill(new Vec3(-6, 40, 3), new Vec3(6, 63, 20), "stone");
  const bot = labBot(world, new Vec3(0.5, 64, 1.2), Math.PI, { health: 10 });
  bot.entity.velocity = new Vec3(0, ON_GROUND_VY, 0.2);
  bot.setControlState("forward", true);
  const leave = enterFight(bot);
  try {
    tapPlan(bot);
    bot.emit("path_update" as never, { status: "success", path: [new Vec3(0.5, 64, 2.5), new Vec3(0.5, 64, 4.5)] } as never);
    assert.equal(rimAhead(bot), true, "no plan over it: a rim");
    bot.emit("path_update" as never, { status: "success", path: [Object.assign(new Vec3(0.5, 64, 3.5), { parkour: true }), new Vec3(0.5, 64, 4.5)] } as never);
    assert.deepEqual([...plannedSimpleGap(bot)], ["0,2"]);
    assert.equal(rimAhead(bot), false, "the planned simple jump's gap: no rim");
  } finally {
    leave();
  }
});

test("10c, the watch: an arrow coming, a bow drawn in sight, a hostile within 4, a ghast charging, a blaze's charge old enough: each can hit the bot in flight; a skeleton not drawing 10 off is none", () => {
  const { world, fill } = labWorld();
  fill(new Vec3(-20, 60, -20), new Vec3(20, 63, 20), "stone");
  const bot = plannerBot(world as unknown as LabWorld, new Vec3(0.5, 64, 0.5));
  const at = (x: number, z: number, y = 64): Vec3 => new Vec3(x, y, z);
  const cases: Array<[string, Record<number, unknown>, RegExp | null]> = [
    ["an arrow", { 1: { id: 80, name: "arrow", position: at(0.5, 8, 65), velocity: new Vec3(0, 0, -1.5) } }, /arrow coming/],
    ["a draw", { 2: { id: 81, name: "skeleton", type: "hostile", position: at(8.5, 0.5), velocity: new Vec3(0, 0, 0), height: 1.99, metadata: { 8: 1 } } }, /skeleton drawing/],
    ["a zombie at 3", { 3: { id: 82, name: "zombie", type: "hostile", position: at(3.5, 0.5), velocity: new Vec3(0, 0, 0), height: 1.95, health: 20 } }, /zombie 3\.0 off/],
    ["a ghast charging", { 4: { id: 83, name: "ghast", type: "hostile", position: at(0.5, 30, 70), velocity: new Vec3(0, 0, 0), height: 4, width: 4, metadata: { 16: true } } }, /ghast charging/],
    ["a skeleton 10 off, not drawing", { 5: { id: 84, name: "skeleton", type: "hostile", position: at(10.5, 0.5), velocity: new Vec3(0, 0, 0), height: 1.99, metadata: { 8: 0 } } }, null]
  ];
  for (const [what, entities, want] of cases) {
    (bot as unknown as { entities: Record<number, unknown> }).entities = Object.fromEntries(Object.values(entities).map((e) => [(e as { id: number }).id, e]));
    const seen = threatNow(bot);
    if (want) assert.match(seen ?? "", want, what);
    else assert.equal(seen, null, what);
  }
});

test("10c: what a hit in a simple jump's flight could put the bot into: a drop the health does not outlive with 7b's margin, or lava, under the gap or beside it", () => {
  const { world, fill } = labWorld();
  fill(new Vec3(-4, 30, -4), new Vec3(4, 63, 0), "stone");
  fill(new Vec3(-4, 30, 2), new Vec3(4, 63, 6), "stone");
  const blockAt = (p: Vec3) => world.getBlock(p);
  // The gap z 1 open down to 30 (33 deep): deadly at any health.
  assert.ok(deadlyUnderTheFlight(blockAt, { x: 0, y: 64, z: 0 }, { x: 0, y: 64, z: 2 }, 20));
  // Filled to 55 (a drop of 8): not at 20 (18 limit), yes at 10 (8).
  fill(new Vec3(-4, 30, 1), new Vec3(4, 55, 1), "stone");
  assert.equal(deadlyUnderTheFlight(blockAt, { x: 0, y: 64, z: 0 }, { x: 0, y: 64, z: 2 }, 20), null);
  assert.ok(deadlyUnderTheFlight(blockAt, { x: 0, y: 64, z: 0 }, { x: 0, y: 64, z: 2 }, 10));
});

test("10c: the planner's refusals by themselves (jumpRefusal): a long jump in a fight's moves or under fire; a hostile at the landing; a simple jump calm or under fire is none", () => {
  const node = { x: 0, y: 64, z: 0 };
  assert.match(jumpRefusal({ node, landing: { x: 0, y: 64, z: 3 }, limit: "simple", fire: null, hostiles: [] }) ?? "", /fight/);
  assert.match(jumpRefusal({ node, landing: { x: 0, y: 64, z: 4 }, fire: "an arrow coming at it", hostiles: [] }) ?? "", /under fire/);
  assert.equal(jumpRefusal({ node, landing: { x: 0, y: 64, z: 2 }, fire: "an arrow coming at it", hostiles: [] }), null);
  assert.equal(jumpRefusal({ node, landing: { x: 0, y: 64, z: 3 }, fire: null, hostiles: [] }), null);
  assert.match(jumpRefusal({ node, landing: { x: 0, y: 64, z: 2 }, fire: null, hostiles: [{ name: "wither_skeleton", x: 1.2, y: 64, z: 2.5 }] }) ?? "", /wither_skeleton at the landing/);
});

// ---- 10c's follow-up: the plan with lava bridges at z10a-s5's place (10l's fixture) -------------------------------------

test("10c follow-up, z10a-s5's place (10l's fixture, the bot's own bridge taken out): the plan with lava bridges bridges 26 from (207, 33, 592) to the shore, no jump over the lava's last cell (10c's simple jump took it, and no bridge was found)", () => {
  const fixture = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, "testing", "fixtures", "sites", "10l-z10a-bridge.json.gz"))).toString()) as SiteFixture;
  const world = siteWorld(fixture, (_x, y) => (y <= 31 ? "minecraft:lava[level=0]" : "minecraft:air"));
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const air = require("prismarine-block")(mcData).fromString("minecraft:air", 0).stateId as number;
  for (let x = 182; x <= 206; x++) world.setBlockStateId(new Vec3(x, 32, 592), air);
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Item = require("prismarine-item")(mcData);
  const items = [new Item(mcData.itemsByName.netherrack.id, 64)];
  const bot = Object.assign(new EventEmitter(), {
    registry: mcData,
    version: "1.21.11",
    health: 20,
    food: 20,
    entity: { id: 1, position: new Vec3(207.5, 33, 592.5), velocity: new Vec3(0, 0, 0), effects: {}, onGround: true, height: 1.8, width: 0.6, yaw: 0, pitch: 0, eyeHeight: 1.62 },
    entities: {},
    players: {},
    username: "Probe",
    game: { minY: -64, height: 384, dimension: "minecraft:the_nether" },
    inventory: { items: () => items, slots: [] },
    heldItem: null,
    controlState: {},
    settings: {},
    world,
    blockAt: (p: Vec3) => world.getBlock(p),
    setControlState: () => undefined,
    clearControlStates: () => undefined,
    getControlState: () => false,
    physics: {},
    time: { timeOfDay: 6000 }
  }) as unknown as Bot & { loadPlugin: (p: (b: Bot, o: object) => void) => void };
  bot.loadPlugin = (p) => p(bot, {} as never);
  setupNavigation(bot);
  const m = bridgingMovements(bot);
  assert.ok(m);
  const goal = new goals.GoalXZ(170, 600);
  const onGround = Object.create(goal) as goals.Goal;
  type GoalNode = Parameters<goals.Goal["isEnd"]>[0];
  onGround.isEnd = (n: GoalNode) => goal.isEnd(n) && world.getBlock(new Vec3(n.x, n.y - 1, n.z))?.boundingBox === "block";
  type Planning = { getPathFromTo(m: unknown, s: Vec3, g: goals.Goal, o: { timeout: number; optimizePath: boolean }): Generator<{ result: Planned }> };
  const gen = (bot.pathfinder as unknown as Planning).getPathFromTo(m, bot.entity.position, onGround, { timeout: 12000, optimizePath: false });
  let r = gen.next().value!.result;
  while (r.status === "partial") r = gen.next().value!.result;
  const path0 = r.path as unknown as Parameters<typeof firstBridge>[1];
  assert.ok(!r.path.some((n: { parkour?: boolean }) => n.parkour), `no jump in the plan: ${show(r)}`);
  const gap = firstBridge((p) => world.getBlock(p), path0, new Vec3(207, 33, 592), r.status === "timeout");
  assert.ok(gap, `a bridge in the plan: ${show(r)}`);
  assert.deepEqual([gap.length, gap.shore.x, gap.shore.y, gap.shore.z, gap.dir.x, gap.dir.z], [26, 207, 33, 592, -1, 0]);
});

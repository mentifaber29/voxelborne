// Round 15h (docs/phases/15h.md): z15b-s2 (20e3637f, server 2, 221.5 min, "burned to a crisp while fighting Blaze") called
// mc.blazeCage at its standing cage from the throne's stair, the bot on the stair's top step (973, 66, -1886) with its head in
// the wall's opening; the only way in is the jump onto the room's floor at (973, 67, -1887). A fireball's fire there and the
// cage's walks (no digging since 5w) had no move at all: every stand's walk "partial 0" from the step, 76 s, "could not get
// in", no cage. The pathfinder's own A* over the place (the fixture 15h-z15b-s2-spawner, server 2's region files at the
// death), offline, with nav.ts's rules: the cage's walk punches the fire out and digs nothing else.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { goals, Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { PLACE_CENTRED, cageBreakCost, cageMovements, cageWalkKnobs } from "./blazeCage";
import { keepOffLavaAndFire } from "./nav";
import { faceSight } from "./vanilla";
import { readSite } from "./testing/siteFixture";
import { siteRegistry, siteWorld } from "./testing/siteWorld";

/* eslint-disable @typescript-eslint/no-require-imports */
const AStar = require("mineflayer-pathfinder/lib/astar") as new (start: unknown, movements: Movements, goal: goals.Goal, timeout: number, tickTimeout: number) => { compute(): { status: string; path: Array<Vec3 & { toBreak: Vec3[] }> } };
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => unknown;
const BlockFor = require("prismarine-block")(siteRegistry);
/* eslint-enable @typescript-eslint/no-require-imports */

const STEP = new Vec3(973, 66, -1886);
const DOOR = new Vec3(973, 67, -1887);
/** The room's stand beyond the door cell (the run's blackstone of its last 7 s there, air at the call). */
const STAND = new Vec3(974, 67, -1888);

/** The place at turn 249's call: the death's three blackstone air again; `fire`: a fire in the door cell. */
function place(fire: boolean): Bot {
  const world = siteWorld(readSite("15h-z15b-s2-spawner"), (_x, y) => (y < 31 ? "minecraft:lava[level=0]" : y < 56 ? "minecraft:netherrack" : "minecraft:air"));
  const air = BlockFor.fromString("minecraft:air", 0).stateId as number;
  for (const p of [new Vec3(973, 67, -1888), new Vec3(973, 68, -1888), new Vec3(972, 69, -1888)]) world.setBlockStateId(p, air);
  if (fire) world.setBlockStateId(DOOR, BlockFor.fromString("minecraft:fire[age=1,east=false,north=false,south=false,up=false,west=false]", 0).stateId as number);
  return {
    world,
    registry: siteRegistry,
    version: "1.21.11",
    health: 20,
    entity: { id: 1, position: STEP.offset(0.5, 0, 0.5), effects: {}, onGround: true },
    entities: {},
    game: { minY: -64, height: 256, dimension: "the_nether" },
    inventory: { items: () => [], slots: [] },
    blockAt: (p: Vec3) => world.getBlock(p),
    on: () => undefined,
    once: () => undefined,
    pathfinder: { bestHarvestTool: () => null, isMoving: () => false }
  } as unknown as Bot;
}

/** The body's usual walk (nav.ts's rules), then the cage's walk from it as blazeCage.ts walkTo takes it; its plan from the step. */
function plan(bot: Bot, goal: goals.Goal): { status: string; path: Array<Vec3 & { toBreak: Vec3[] }> } {
  const usual = new Movements(bot);
  usual.canDig = true;
  usual.allowSprinting = true;
  usual.allowParkour = true;
  usual.allow1by1towers = true;
  usual.maxDropDown = 4;
  usual.dontCreateFlow = true;
  (usual as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks = [];
  keepOffLavaAndFire(bot, usual);
  return new AStar(new Move(STEP.x, STEP.y, STEP.z, 0, 0), cageMovements(usual), goal, 4000, 4000).compute();
}

test("15h: the cage's walks break a fire only (the punch out), every other block FORBIDDEN", () => {
  assert.equal(cageBreakCost("fire"), 0);
  assert.equal(cageBreakCost("soul_fire"), 0);
  for (const name of ["nether_bricks", "netherrack", "spawner", "nether_brick_fence", "crafting_table", "air", undefined]) assert.equal(cageBreakCost(name), 100, String(name));
});

test("15h: the fixture: the stair's top step, the door cell and the wall's top over the step as at z15b-s2's call", () => {
  const bot = place(false);
  assert.equal(bot.blockAt(STEP.offset(0, -1, 0))?.name, "nether_bricks", "the step's block");
  assert.equal(bot.blockAt(STEP)?.name, "air");
  assert.equal(bot.blockAt(DOOR.offset(0, -1, 0))?.name, "nether_bricks", "the room's floor");
  assert.equal(bot.blockAt(DOOR)?.name, "air");
  assert.equal(bot.blockAt(new Vec3(973, 69, -1886))?.name, "netherrack", "the cage's south wall over the opening");
  assert.equal(bot.blockAt(new Vec3(975, 67, -1887))?.name, "crafting_table", "the other door cell, the arm_up's table");
});

test("15h: with no fire the cage's walk jumps from the step onto the room's floor, knob on or off", () => {
  for (const on of [true, false]) {
    cageWalkKnobs.punchFire = on;
    try {
      const r = plan(place(false), new goals.GoalBlock(STAND.x, STAND.y, STAND.z));
      assert.equal(r.status, "success", `knob ${on}`);
      assert.deepEqual(r.path.flatMap((n) => n.toBreak ?? []), [], "nothing broken");
    } finally {
      cageWalkKnobs.punchFire = true;
    }
  }
});

test("15h: a fire in the door cell: the line (no digging) has no move from the step, the fix punches it out on the way in", () => {
  cageWalkKnobs.punchFire = false;
  try {
    const line = plan(place(true), new goals.GoalBlock(STAND.x, STAND.y, STAND.z));
    assert.notEqual(line.status, "success", "20e3637f's walk: no way in past the fire");
    assert.ok(!line.path.some((n) => n.y >= 67 && n.z <= -1887), "no step of the line's partial plan in the room");
  } finally {
    cageWalkKnobs.punchFire = true;
  }
  const fix = plan(place(true), new goals.GoalBlock(STAND.x, STAND.y, STAND.z));
  assert.equal(fix.status, "success");
  const broken = fix.path.flatMap((n) => n.toBreak ?? []).map((p) => `${p.x},${p.y},${p.z}`);
  assert.deepEqual(broken, ["973,67,-1887"], "the fire only");
});

test("15h: the entrance over the step is seen from the middle wall's opening only near the stand's middle: within PLACE_CENTRED, not 0.2 off", () => {
  // The room as the drill's fix arm built it 2 high: the south wall's other cells placed, the entrance (973, 67, -1886) left last.
  const bot = place(false);
  const world = bot.world as unknown as { setBlockStateId(p: Vec3, id: number): void };
  const netherrack = BlockFor.fromString("minecraft:netherrack", 0).stateId as number;
  for (const p of [new Vec3(973, 68, -1886), new Vec3(975, 67, -1886), new Vec3(975, 68, -1886)]) world.setBlockStateId(p, netherrack);
  const supports: Array<[Vec3, Vec3]> = [
    [new Vec3(972, 67, -1886), new Vec3(1, 0, 0)],
    [new Vec3(974, 67, -1886), new Vec3(-1, 0, 0)],
    [new Vec3(973, 68, -1886), new Vec3(0, -1, 0)]
  ];
  const seen = (dx: number, dz: number): boolean => supports.some(([s, f]) => "sight" in faceSight(bot.world, new Vec3(975.5 + dx, 67 + 1.62, -1888.5 + dz), s, f));
  assert.equal(PLACE_CENTRED, 0.1);
  for (const [dx, dz] of [[0, 0], [PLACE_CENTRED, 0], [-PLACE_CENTRED, 0], [0, PLACE_CENTRED], [0, -PLACE_CENTRED]]) assert.ok(seen(dx, dz), `seen from (${dx}, ${dz}) off the middle`);
  // The line's walk ended 0.2 off (z -1888.7, "centred" within 0.25): no face in sight, the cell given up on, the cage not closed.
  assert.ok(!seen(0, -0.2), "not from 0.2 off toward the north");
  assert.ok(!seen(-0.2, 0), "not from 0.2 off toward the west");
});

// The way through a caged crystal's cage (phase 4l, part E), and archery's path check against the
// blocks' real shapes: in a world built in memory with the game's own block states.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { ARROW_SPEED, aimAt, blocksOnPath, clearShot, pathClear } from "./archery";
import { aimThroughCage, crystalCage, crystalHitBox, flyArrow, generatedCage, hitChance, planCageShot, segmentEntersBox } from "./crystalShot";
import { lookVector } from "./gaze";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
/* eslint-enable @typescript-eslint/no-require-imports */

type SyncWorld = Bot["world"] & { setColumn: (x: number, z: number, c: unknown) => void; setBlockStateId: (p: Vec3, id: number) => void };

function emptyWorld(chunks: number): SyncWorld {
  const world = new WorldFor(null).sync as SyncWorld;
  for (let cx = -chunks; cx < chunks; cx++) for (let cz = -chunks; cz < chunks; cz++) world.setColumn(cx, cz, new ChunkFor({ minY: -64, worldHeight: 384 }));
  return world;
}

function put(world: SyncWorld, p: Vec3, name: string, properties: Record<string, unknown> = {}): void {
  world.setBlockStateId(p, BlockFor.fromProperties(name, properties, 0).stateId);
}

/** A caged pillar as the game builds it: the bedrock at y 80 on an obsidian disc of radius 2 from the ground (end stone, top at 61). */
function cagedPillar(): { world: SyncWorld; crystal: Entity; bot: Bot } {
  const world = emptyWorld(3);
  for (let x = -40; x < 40; x++) for (let z = -40; z < 40; z++) put(world, new Vec3(x, 61, z), "end_stone");
  for (let y = 62; y < 80; y++) for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) if (x * x + z * z <= 5) put(world, new Vec3(x, y, z), "obsidian");
  put(world, new Vec3(0, 80, 0), "bedrock");
  for (const bar of generatedCage(0, 80, 0)) put(world, bar.position, "iron_bars", { north: bar.north, south: bar.south, east: bar.east, west: bar.west, waterlogged: false });
  const crystal = { id: 7, name: "end_crystal", position: new Vec3(0.5, 81, 0.5), width: 2, height: 2 } as unknown as Entity;
  const bot = { world, blockAt: (p: Vec3) => world.getBlock(p) } as unknown as Bot;
  return { world, crystal, bot };
}

test("the generated cage: walls in lines, corners L-shaped to the inside, the roof a lattice connected inwards", () => {
  const bars = generatedCage(0, 80, 0);
  assert.equal(bars.length, 16 * 3 + 25);
  const at = (x: number, y: number, z: number) => bars.find((b) => b.position.equals(new Vec3(x, y, z)))!;
  // The north-west corner, low: arms south and east only.
  assert.deepEqual({ ...at(-2, 80, -2), position: undefined }, { position: undefined, north: false, south: true, west: false, east: true });
  // A west wall bar: a north-south line.
  assert.deepEqual({ ...at(-2, 81, 0), position: undefined }, { position: undefined, north: true, south: true, west: false, east: false });
  // A roof bar in the middle: all four arms; one on the roof's west edge: no arm out of the cage.
  assert.deepEqual({ ...at(0, 83, 0), position: undefined }, { position: undefined, north: true, south: true, west: true, east: true });
  assert.deepEqual({ ...at(-2, 83, 0), position: undefined }, { position: undefined, north: true, south: true, west: false, east: true });
});

test("a step crosses the box where it enters it, not before, and a step beside it does not", () => {
  const box = { min: new Vec3(0, 0, 0), max: new Vec3(1, 1, 1) };
  assert.equal(segmentEntersBox(new Vec3(-1, 0.5, 0.5), new Vec3(1, 0.5, 0.5), box), 0.5);
  assert.equal(segmentEntersBox(new Vec3(-1, 1.5, 0.5), new Vec3(1, 1.5, 0.5), box), null);
  assert.equal(segmentEntersBox(new Vec3(-2, 0.5, 0.5), new Vec3(-1, 0.5, 0.5), box), null);
});

test("archery's checks meet a bar's post and a fence's post as the server does, not their whole cubes", () => {
  const world = emptyWorld(1);
  // A lone bar post in the cell at x 5, a fence post at x 9; the line passes those cells at z 0.15.
  for (let y = 0; y < 3; y++) put(world, new Vec3(5, 64 + y, 0), "iron_bars", { north: false, south: false, east: false, west: false, waterlogged: false });
  put(world, new Vec3(9, 64, 0), "oak_fence", { north: false, south: false, east: false, west: false, waterlogged: false });
  // The line at about y 64.4, through the posts' own cells (a ray meets only the blocks of the cells
  // it passes, as the server's clip does: a fence's collision reaching 0.5 into the cell above is not met there).
  const shooter = (z: number) => ({ world, entity: { position: new Vec3(0.5, 62.9, z) } }) as unknown as Bot;
  const target = (z: number) => ({ id: 1, name: "zombie", position: new Vec3(13.5, 63.5, z), width: 0.6, height: 1.8 }) as unknown as Entity;
  // Before 4l the ray took any block with a box for a full cube: the posts' cells blocked it.
  assert.equal(clearShot(shooter(0.15), target(0.15)), true, "past the posts, through the open part of their cells");
  assert.equal(clearShot(shooter(0.5), target(0.5)), false, "into the bar's post");
  const from = new Vec3(0.5, 64.42, 0.15);
  const aim = aimAt(from, new Vec3(13.5, 64.4, 0.15), { x: 0, y: 0, z: 0 }, ARROW_SPEED, 0, "low")!;
  assert.deepEqual(blocksOnPath(shooter(0.15), from, aim, target(0.15)).blocks, []);
  const from2 = new Vec3(0.5, 64.42, 0.5);
  const aim2 = aimAt(from2, new Vec3(13.5, 64.4, 0.5), { x: 0, y: 0, z: 0 }, ARROW_SPEED, 0, "low")!;
  assert.deepEqual(blocksOnPath(shooter(0.5), from2, aim2, target(0.5)).blocks.map((b) => b.name), ["iron_bars", "oak_fence"]);
});

test("an arrow from below and outside a corner rises through the quarter inside the L and hits the crystal; archery's check agrees", () => {
  const { world, crystal, bot } = cagedPillar();
  const cage = crystalCage(bot, crystal);
  assert.ok(cage && cage.bars === 73, `the cage found: ${JSON.stringify(cage)}`);
  const box = crystalHitBox(crystal);
  // From 10 out along the north-west diagonal, on the ground: through the middle of the inner quarter of the corner cell.
  const from = new Vec3(-2 - 7 + 0.5, 62 + 1.52, -2 - 7 + 0.5);
  const through = new Vec3(-2 + 0.78, 80, -2 + 0.78);
  const aim = aimAt(from, through, { x: 0, y: 0, z: 0 }, ARROW_SPEED, 0, "low")!;
  const flight = flyArrow(world, from, lookVector(aim.yaw, aim.pitch).scaled(ARROW_SPEED), box);
  assert.ok(flight.hit, `the arrow hits: ${JSON.stringify(flight)}`);
  assert.equal(pathClear(bot, from, aim, crystal), true, "archery's path check finds it clear");
  // Through the outer quarter (outside the L) it meets the corner bar's arms.
  const outer = aimAt(from, new Vec3(-2 + 0.2, 80, -2 + 0.2), { x: 0, y: 0, z: 0 }, ARROW_SPEED, 0, "low")!;
  assert.equal(flyArrow(world, from, lookVector(outer.yaw, outer.pitch).scaled(ARROW_SPEED), box).hit, false);
  // Straight at the crystal's middle from there: the pillar's top.
  const middle = aimAt(from, new Vec3(0.5, 82, 0.5), { x: 0, y: 0, z: 0 }, ARROW_SPEED, 0, "low")!;
  assert.equal(flyArrow(world, from, lookVector(middle.yaw, middle.pitch).scaled(ARROW_SPEED), box).hit, false);
});

test("the search finds the way from where the bot stands, and a stand near it, with a good chance under the bow's scatter", async () => {
  const { world, crystal, bot } = cagedPillar();
  const cage = crystalCage(bot, crystal)!;
  const from = new Vec3(-2 - 7 + 0.5, 62 + 1.52, -2 - 7 + 0.5);
  const aim = aimThroughCage(world, cage, crystal, from);
  assert.ok(aim, "a way through from there");
  assert.ok(aim.chance >= 0.55, `its chance ${aim.chance}`);
  assert.equal(aim.arc, "low");
  assert.ok(hitChance(world, from, aim.yaw, aim.pitch, crystalHitBox(crystal), 200, 3) >= 0.5);
  // From the south-east, 20 out: a stand found, below and outside a corner. The search bounded by
  // count, not by the clock (4p: under the machine's load the bot's 4 s got through fewer stands, the
  // best of them of chance 0.5). Of the first 120 the 80th is the best, of chance 0.58.
  const stats = { tried: 0, timedOut: false };
  const plan = await planCageShot(world, cage, crystal, { x: 20, y: 62, z: 20 }, { budgetMs: Infinity, maxStands: 120, stats });
  assert.ok(plan, "a stand");
  assert.ok(plan.aim.chance >= 0.55, `its chance ${plan.aim.chance}`);
  assert.ok(plan.stand.feet.x > 0 && plan.stand.feet.z > 0, `on the south-east side: ${plan.stand.feet}`);
  assert.ok(stats.tried <= 120 && !stats.timedOut, JSON.stringify(stats));
});

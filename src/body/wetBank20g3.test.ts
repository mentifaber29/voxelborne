// Round 20g3 (docs/phases/20g3.md): the pure half of the owner's word on 20g2's question 2, without a server. mc.gatherFood's
// stone and coal fetch skips a block water touches only where it would have to swim for it: bankStands (gatherFood.ts) names
// the dry stands (swim.ts dryStand) whose eyes are within REACH of the block's middle and see a face of it (vanilla.ts
// blockSight, through the water as a player's crosshair goes); none means a swim or a stand in the water. Read here on a
// world in memory: a bank of dirt with stone at its edge over a pool 3 deep, the pool's floor, an isle, a covered stone.
// And the walk's rules (blocks.ts withNoWaterSteps) with the pathfinder's own A* over that world, as cobweb8y.test.ts plans:
// to the bank's stands a plan, to the isle's none (the plugin alone swims or bridges there), no node of a plan in the water.
// And the drop (a block is fetched for it): where it comes to rest once the water runs into the dug cell (gatherFood.ts
// dropRest: afloat under the top of its column, or held on the bottom by falling water), whether a dry stand has it in the
// pickup's reach (dropFromLand), where the dry pickup's walk is planned to (blocks.ts floatsAt).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { goals, Movements } from "mineflayer-pathfinder";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { bankStands, dropFromLand, dropRest, wetBankKnobs } from "./gatherFood";
import { blockSight } from "./vanilla";
import { floatsAt, underWater, withNoWaterSteps } from "./blocks";
import { holdsWater } from "./breathing";
import { siteRegistry } from "./testing/siteWorld";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
const AStar = require("mineflayer-pathfinder/lib/astar") as new (start: unknown, movements: Movements, goal: goals.Goal, timeout: number, tickTimeout: number) => { compute(): { status: string; path: Vec3[] } };
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => unknown;
/* eslint-enable @typescript-eslint/no-require-imports */

type SyncWorld = Bot["world"] & { setColumn: (x: number, z: number, c: unknown) => void; setBlockStateId: (p: Vec3, id: number) => void; getBlock: (p: Vec3) => Block | null };

const state = (name: string): number => BlockFor.fromProperties(name, name === "water" ? { level: 0 } : name === "grass_block" ? { snowy: false } : {}, 0).stateId;

/**
 * The bank: dirt at x -8..0 from y 60 to 63 (grass on top, the stands at y 64), the pool x 1..8, z -8..8, water at y 61..63
 * over a dirt floor at y 60; the bank's edge (x 0) stone at y 63 and 62 for z 0..3; `set` over that.
 */
function bank(set: Array<[number, number, number, string]> = []): SyncWorld {
  const w = new WorldFor(null).sync as SyncWorld;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) w.setColumn(i, j, new ChunkFor({ minY: -64, worldHeight: 384 }));
  for (let x = -8; x <= 8; x++) {
    for (let z = -8; z <= 8; z++) {
      w.setBlockStateId(new Vec3(x, 60, z), state("dirt"));
      for (let y = 61; y <= 63; y++) w.setBlockStateId(new Vec3(x, y, z), state(x <= 0 ? (y === 63 ? "grass_block" : "dirt") : "water"));
    }
  }
  for (let z = 0; z <= 3; z++) for (const y of [62, 63]) w.setBlockStateId(new Vec3(0, y, z), state("stone"));
  for (const [x, y, z, name] of set) w.setBlockStateId(new Vec3(x, y, z), state(name));
  return w;
}

const at = (w: SyncWorld) => (p: Vec3): Block | null => w.getBlock(p);
const sees = (w: SyncWorld) => (eye: Vec3, cell: Vec3): boolean => "sight" in blockSight(w, eye, cell);
const fakeBot = (w: SyncWorld): Bot => ({ blockAt: (p: Vec3) => w.getBlock(p) }) as unknown as Bot;
const FROM = { x: -3.5, y: 64, z: 1.5 };
const keys = (stands: Vec3[]): string[] => stands.map((s) => `${s.x},${s.y},${s.z}`);

test("20g3: the knob is on by default (GATHER_WET_BANK=off: 20g2's skip of every cell water touches)", () => {
  assert.equal(wetBankKnobs.on, process.env.GATHER_WET_BANK?.trim().toLowerCase() !== "off");
});

test("20g3: the bank's top stone, water beside it: dry stands on the bank have it in reach and in sight, the nearest first", () => {
  const w = bank();
  const cell = new Vec3(0, 63, 1);
  assert.ok(underWater(fakeBot(w), cell), "water touches it (20g2 skipped it)");
  const stands = bankStands(at(w), sees(w), cell, FROM);
  assert.ok(stands.length > 0);
  assert.ok(keys(stands).includes("-1,64,1"), "the grass beside it");
  assert.ok(!keys(stands).includes("0,64,1"), "not on the cell itself");
  for (const s of stands) assert.ok(s.x <= 0 && s.y === 64, `on the bank: ${s}`);
  // Nearest to `from` first.
  const d = (s: Vec3): number => Math.hypot(s.x + 0.5 - FROM.x, s.y - FROM.y, s.z + 0.5 - FROM.z);
  for (let i = 1; i < stands.length; i++) assert.ok(d(stands[i - 1]) <= d(stands[i]) + 1e-9);
});

test("20g3: the stone under it is seen from no stand while the top one covers it; once that is water, from the bank through it", () => {
  const w = bank();
  const under = new Vec3(0, 62, 1);
  assert.deepEqual(bankStands(at(w), sees(w), under, FROM), [], "its top under stone, its west face under dirt");
  w.setBlockStateId(new Vec3(0, 63, 1), state("water"));
  const stands = bankStands(at(w), sees(w), under, FROM);
  assert.ok(keys(stands).includes("-1,64,1"), `through the water over it: ${keys(stands).join(" ")}`);
  for (const s of stands) assert.ok(s.x <= 0 && s.y === 64, `on the bank: ${s}`);
});

test("20g3: the pool's floor 4 out and 3 deep: no dry stand within reach (a swim or a dive)", () => {
  const w = bank([[4, 60, 1, "stone"], [3, 60, 1, "coal_ore"]]);
  assert.deepEqual(bankStands(at(w), sees(w), new Vec3(4, 60, 1), FROM), []);
  assert.deepEqual(bankStands(at(w), sees(w), new Vec3(3, 60, 1), FROM), []);
  // Even right at the bank's foot, 1 out: 5.1 under the eyes of the edge's stand (0, 64, 1), beyond its 4.
  const foot = bank([[1, 60, 1, "stone"]]);
  assert.deepEqual(bankStands(at(foot), sees(foot), new Vec3(1, 60, 1), FROM), []);
});

test("20g3: a stone in the pool with water over it and 3 out: only stands in the water reach it", () => {
  const w = bank([[3, 62, 1, "stone"]]);
  assert.deepEqual(bankStands(at(w), sees(w), new Vec3(3, 62, 1), FROM), []);
});

test("20g3: an isle's stone: dry stands on the isle itself (the walk there, with no step into the water, is the server test's)", () => {
  const isle: Array<[number, number, number, string]> = [];
  for (const x of [6, 7]) for (let z = 0; z <= 2; z++) for (let y = 61; y <= 63; y++) isle.push([x, y, z, "stone"]);
  const w = bank(isle);
  const stands = bankStands(at(w), sees(w), new Vec3(6, 63, 1), FROM);
  assert.ok(stands.length > 0);
  for (const s of stands) assert.ok(s.x >= 6 && s.y === 64, `on the isle: ${s}`);
});

test("20g3: a bank stone covered on every face the bank's eyes could see: no stand", () => {
  // The edge's top stone under a block of dirt, its north and south neighbours stone, its west the bank's dirt.
  const w = bank([[0, 64, 1, "dirt"]]);
  assert.deepEqual(bankStands(at(w), sees(w), new Vec3(0, 63, 1), FROM), []);
});

test("20g3: a stand whose floor or feet hold water is no stand", () => {
  // The bank's grass beside the stone turned to water at the floor: (-1, 64, 1)'s floor wet; at the feet: water in (-1, 64, 2).
  const w = bank([[-1, 63, 1, "water"], [-1, 64, 2, "water"]]);
  const stands = keys(bankStands(at(w), sees(w), new Vec3(0, 63, 1), FROM));
  assert.ok(!stands.includes("-1,64,1"), "its floor holds water");
  assert.ok(!stands.includes("-1,64,2"), "its feet hold water");
  assert.ok(stands.length > 0, "the rest of the bank");
});

/** A bot over the world with what the plugin's Movements and A* read, its movements as nav.ts sets them up (dirt to place). */
function plannerBot(w: SyncWorld): Bot & { pathfinder: { movements: Movements } } {
  const bot = {
    world: w,
    registry: siteRegistry,
    version: "1.21.11",
    entity: { id: 1, position: new Vec3(0, 0, 0), effects: {}, onGround: true },
    entities: {},
    game: { minY: -64, height: 384, dimension: "minecraft:overworld" },
    inventory: { items: () => [{ type: siteRegistry.itemsByName.dirt.id, count: 64, name: "dirt" }], slots: [] },
    blockAt: (p: Vec3) => w.getBlock(p),
    on: () => undefined,
    once: () => undefined,
    pathfinder: { bestHarvestTool: () => null, isMoving: () => false } as unknown as { movements: Movements }
  } as unknown as Bot & { pathfinder: { movements: Movements } };
  const m = new Movements(bot);
  m.canDig = true;
  m.allowSprinting = true;
  m.allowParkour = true;
  m.allow1by1towers = true;
  m.maxDropDown = 4;
  m.dontCreateFlow = true;
  bot.pathfinder.movements = m;
  return bot;
}

/** The plan from `from` to any of `stands`, the blocks to place counted as the plugin counts them at a plan's start (64 dirt carried). */
function planTo(bot: Bot & { pathfinder: { movements: Movements } }, from: Vec3, stands: Vec3[]): { status: string; path: Vec3[] } {
  const goal = new goals.GoalCompositeAny(stands.map((s) => new goals.GoalBlock(s.x, s.y, s.z)));
  const blocks = (bot.pathfinder.movements as unknown as { countScaffoldingItems(): number }).countScaffoldingItems();
  return new AStar(new Move(from.x, from.y, from.z, blocks, 0), bot.pathfinder.movements, goal, 4000, 4000).compute();
}

/** Steps of a plan longer than one cell sideways (the plugin's parkour jumps). */
const jumps = (from: Vec3, path: Vec3[]): string[] =>
  [from, ...path].slice(1).flatMap((n, i, rest) => {
    const prev = i === 0 ? from : rest[i - 1];
    return Math.abs(n.x - prev.x) > 1 || Math.abs(n.z - prev.z) > 1 ? [`${prev.x},${prev.z}->${n.x},${n.z}`] : [];
  });
const placed = (path: Vec3[]): number => path.reduce((k, n) => k + ((n as unknown as { toPlace?: unknown[] }).toPlace?.length ?? 0), 0);

const wetNodes = (w: SyncWorld, path: Vec3[]): string[] =>
  path.filter((n) => [n, n.offset(0, 1, 0), n.offset(0, -1, 0)].some((c) => holdsWater(w.getBlock(c)))).map((n) => `${n.x},${n.y},${n.z}`);

test("20g3: the walk to the bank's stands with no step into the water: a plan on the bank, no node of it in the water", async () => {
  const w = bank();
  const bot = plannerBot(w);
  const stands = bankStands(at(w), sees(w), new Vec3(0, 63, 1), FROM).slice(0, 8);
  const r = await withNoWaterSteps(bot, async () => planTo(bot, new Vec3(-6, 64, 1), stands));
  assert.equal(r.status, "success");
  assert.deepEqual(wetNodes(w, r.path), []);
  for (const n of r.path) assert.ok(n.x <= 0 && n.y === 64, `on the bank: ${n.x},${n.y},${n.z}`);
});

test("20g3: the isle's stands: the plugin alone plans a way there through or over the water, the rules none", async () => {
  const isle: Array<[number, number, number, string]> = [];
  for (const x of [6, 7]) for (let z = 0; z <= 2; z++) for (let y = 61; y <= 63; y++) isle.push([x, y, z, "stone"]);
  const w = bank(isle);
  const bot = plannerBot(w);
  const stands = bankStands(at(w), sees(w), new Vec3(6, 63, 1), FROM).slice(0, 8);
  assert.ok(stands.length > 0);
  const plain = planTo(bot, new Vec3(-2, 64, 1), stands);
  assert.equal(plain.status, "success", "the plugin's own rules: a swim or a bridge");
  assert.ok(wetNodes(w, plain.path).length > 0 || placed(plain.path) > 0, "through or over the water");
  const m = bot.pathfinder.movements as unknown as { allowSprinting: boolean; allowParkour: boolean; allow1by1towers: boolean; canDig: boolean; scafoldingBlocks: number[]; blocksToAvoid: Set<number>; exclusionAreasStep: unknown[] };
  const before = { sprint: m.allowSprinting, parkour: m.allowParkour, towers: m.allow1by1towers, dig: m.canDig, scaffold: [...m.scafoldingBlocks], avoid: [...m.blocksToAvoid], steps: m.exclusionAreasStep.length };
  const ruled = await withNoWaterSteps(bot, async () => planTo(bot, new Vec3(-2, 64, 1), stands), undefined, false);
  assert.notEqual(ruled.status, "success", `no way with no step into the water: ${ruled.path.map((n) => `${n.x},${n.y},${n.z}`).join(" ")}`);
  assert.deepEqual(wetNodes(w, ruled.path), []);
  // The movements as they were after the walk.
  assert.deepEqual({ sprint: m.allowSprinting, parkour: m.allowParkour, towers: m.allow1by1towers, dig: m.canDig, scaffold: [...m.scafoldingBlocks], avoid: [...m.blocksToAvoid], steps: m.exclusionAreasStep.length }, before);
});

test("20g3: a bank stone mined and its cell flooded: the walk along the bank goes round it, no jump over it, no step into it", async () => {
  // The edge's top stone at z 1 dug, the water in (the lower one under it stays): the walk from z -2 to z 4 along x 0.
  const w = bank([[0, 63, 1, "water"]]);
  const bot = plannerBot(w);
  const from = new Vec3(0, 64, -2);
  const plain = planTo(bot, from, [new Vec3(0, 64, 4)]);
  assert.equal(plain.status, "success");
  assert.ok(jumps(from, plain.path).length > 0, "the plugin alone jumps over the flooded cell");
  const r = await withNoWaterSteps(bot, async () => planTo(bot, from, [new Vec3(0, 64, 4)]));
  assert.equal(r.status, "success");
  const words = r.path.map((n) => `${n.x},${n.y},${n.z}`).join(" ");
  assert.deepEqual(wetNodes(w, r.path), [], `no node in or over the water: ${words}`);
  assert.deepEqual(jumps(from, r.path), [], `no jump: ${words}`);
  assert.equal(placed(r.path), 0);
});

test("20g3: where a drop in the water comes to float (the dry pickup's walk is planned to there): under the top of its column", () => {
  const w = bank();
  // On the pool's floor 3 deep: just under the surface (the top water cell at 63).
  const bottom = floatsAt(at(w), new Vec3(3.5, 61.0, 1.5));
  assert.deepEqual([bottom.x, bottom.z], [3.5, 1.5]);
  assert.ok(Math.abs(bottom.y - 63.6) < 1e-9, `${bottom.y}`);
  // Afloat already: where it is.
  assert.equal(floatsAt(at(w), new Vec3(3.5, 63.75, 1.5)).y, 63.75);
  // Out of the water (on the bank): where it is.
  assert.equal(floatsAt(at(w), new Vec3(-2.5, 64.0, 1.5)).y, 64.0);
  // Under a ceiling of stone over the water at 63: the top of the water under it.
  const roofed = bank([[3, 63, 1, "stone"]]);
  assert.ok(Math.abs(floatsAt(at(roofed), new Vec3(3.5, 61.0, 1.5)).y - 62.6) < 1e-9);
});

test("20g3: the bank's top stone's drop floats under the water's top beside the bank, in the pickup's reach from its stands", () => {
  const w = bank();
  const rest = dropRest(at(w), new Vec3(0, 63, 1));
  assert.deepEqual([rest.x, rest.z], [0.5, 1.5]);
  assert.ok(Math.abs(rest.y - 63.6) < 1e-9, `${rest.y}`);
  assert.ok(dropFromLand(at(w), new Vec3(0, 63, 1)));
});

test("20g3: the stone under a dug one fills with falling water and its drop is held on the bottom: not from land (a dive)", () => {
  // The top one dug, the water in over the lower one (one source beside it, the pool's).
  const w = bank([[0, 63, 1, "water"]]);
  const cell = new Vec3(0, 62, 1);
  assert.equal(dropRest(at(w), cell).y, 62);
  assert.equal(dropFromLand(at(w), cell), false);
  assert.ok(bankStands(at(w), sees(w), cell, FROM).length > 0, "mined from the bank it would be (in reach and in sight through the water)");
});

test("20g3: a bank one higher than the water: the stone at the water's top is in reach from it, its drop floats out of the pickup's", () => {
  // The bank's top at 64 all round the stone (its stands at 65), the stone at 63 beside the pool with air over it.
  const raised: Array<[number, number, number, string]> = [];
  for (let x = -8; x <= 0; x++) for (let z = -8; z <= 8; z++) if (!(x === 0 && z === 1)) raised.push([x, 63, z, x === 0 ? "stone" : "dirt"], [x, 64, z, "grass_block"]);
  const w = bank(raised);
  const cell = new Vec3(0, 63, 1);
  assert.ok(bankStands(at(w), sees(w), cell, FROM).length > 0, "in reach and in sight from the raised bank");
  assert.equal(dropFromLand(at(w), cell), false);
});

test("20g3: a stone on the pool's floor: in the floor, its hole fills with falling water (held); on it, a source (afloat 2 up)", () => {
  // In the floor (dirt beside it, water over it): the drop held on the bottom.
  const inFloor = bank([[4, 60, 1, "stone"]]);
  assert.equal(dropRest(at(inFloor), new Vec3(4, 60, 1)).y, 60);
  // On the floor (water sources on all four sides, the dirt under it): the cell a source, the drop under the top.
  const onFloor = bank([[4, 61, 1, "stone"]]);
  const rest = dropRest(at(onFloor), new Vec3(4, 61, 1));
  assert.ok(Math.abs(rest.y - 63.6) < 1e-9, `${rest.y}`);
  // Either way 4 out in the pool: not from land.
  assert.equal(dropFromLand(at(inFloor), new Vec3(4, 60, 1)), false);
  assert.equal(dropFromLand(at(onFloor), new Vec3(4, 61, 1)), false);
  // 1 out, on the floor at the bank's foot: afloat beside the bank, from its stands.
  const atFoot = bank([[1, 61, 1, "stone"]]);
  assert.ok(Math.abs(dropRest(at(atFoot), new Vec3(1, 61, 1)).y - 63.6) < 1e-9);
  assert.ok(dropFromLand(at(atFoot), new Vec3(1, 61, 1)));
});

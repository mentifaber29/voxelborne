// Round 10j (docs/phases/10j.md): "the pathfinder found no move from here". Offline: the plugin's goto as the walk needs
// it (walkOn.ts gotoOnItsPlan), the plain blocks to build with and the cells a block replaces (walkOn.ts), the 4-high drop
// with a block placed in the fall (clutchDrop.ts), and z10a-s5's portal ledge (119 to 122 min) planned on the place as the
// coordinator's region copy has it (the fixture 10j-z10a-portal).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { goals, Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { CLUTCH_FLOOR_DEPTH, planClutchDrops, type PlanNode } from "./clutchDrop";
import { lavaStreamBeside } from "./lavaFlow";
import { keepOffLavaAndFire, lavaNeverCost, FORBIDDEN } from "./nav";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite } from "./testing/siteFixture";
import { siteWorld, type SiteWorld } from "./testing/siteWorld";
import { gotoOnItsPlan, plainScaffolding, replaceLikeAPlayer, stillSearching, walkScaffolding } from "./walkOn";

/* eslint-disable @typescript-eslint/no-require-imports */
const mcData = require("minecraft-data")("1.21.11");
const AStar = require("mineflayer-pathfinder/lib/astar") as new (start: unknown, movements: Movements, goal: goals.Goal, timeout: number, tickTimeout: number) => { compute(): Planned };
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => PlanNode;
/* eslint-enable @typescript-eslint/no-require-imports */
type Planned = { status: string; path: PlanNode[]; visitedNodes: number };

// ---- 1. The plugin's goto as the walk needs it.

type Plan = { status: string; path: unknown[] };

/** A bot whose pathfinder answers setGoal with `plans`, one a tick (50 ms), as the plugin emits them. */
function plannerStub(plans: Plan[], entity = { onGround: true, isInWater: false }): Bot & { goals: unknown[] } {
  const bot = Object.assign(new EventEmitter(), { entity, goals: [] as unknown[] }) as unknown as Bot & { goals: unknown[] };
  (bot as unknown as { pathfinder: unknown }).pathfinder = {
    setGoal(goal: unknown): void {
      bot.goals.push(goal);
      bot.emit("goal_updated" as never, goal as never);
      plans.forEach((p, i) => setTimeout(() => bot.emit("path_update" as never, p as never), 50 * (i + 1)));
    }
  };
  return bot;
}

const settle = async (p: Promise<void>, ms = 600): Promise<string> =>
  Promise.race([p.then(() => "resolved", (e: Error) => `rejected ${e.name}`), new Promise<string>((r) => setTimeout(() => r("pending"), ms))]);

test("10j goto: an empty plan of a search still under way (partial) is waited past, the plugin's goto ended there; the walk counts the search as planning", async () => {
  const goal = {};
  const node = { x: 1, y: 64, z: 0 };
  // The plugin's own: lib/goto.js resolves on the first empty path, whatever its status.
  const plugin = require("mineflayer-pathfinder/lib/goto") as (bot: Bot, goal: unknown) => Promise<void>;
  const before = plannerStub([{ status: "partial", path: [] }, { status: "success", path: [node] }]);
  const t0 = Date.now();
  assert.equal(await settle(plugin(before, goal)), "resolved", "the plugin's goto ends on the empty partial plan");
  assert.ok(Date.now() - t0 < 200, "at its first slice");
  // The walk's: on to the way found, done at goal_reached.
  const bot = plannerStub([{ status: "partial", path: [] }, { status: "partial", path: [] }, { status: "success", path: [node] }]);
  const walking = gotoOnItsPlan(bot, goal as never);
  await new Promise((r) => setTimeout(r, 75));
  assert.equal(stillSearching(bot), true, "searching after the first empty slice");
  assert.equal(await settle(walking, 250), "pending", "not ended by the empty slices nor by the way found");
  assert.equal(stillSearching(bot), false, "a way found: no longer searching");
  bot.emit("goal_reached" as never, goal as never);
  assert.equal(await settle(walking), "resolved");
});

test("10j goto: an empty plan with the bot at rest where the walk counts as there (the goal at the feet's cell or the one over it) ends the walk, as runGoal judged it after the plugin's", async () => {
  const goal = { isEnd: (p: { x: number; y: number; z: number }) => p.x === 0 && p.y === 66 && p.z === 0 };
  const bot = plannerStub([{ status: "partial", path: [] }], { onGround: true, isInWater: false });
  (bot.entity as unknown as { position: Vec3 }).position = new Vec3(0.5, 65, 0.5);
  assert.equal(await settle(gotoOnItsPlan(bot, goal as never)), "resolved", "the goal over the feet's cell");
  const away = plannerStub([{ status: "partial", path: [] }], { onGround: true, isInWater: false });
  (away.entity as unknown as { position: Vec3 }).position = new Vec3(0.5, 63, 0.5);
  assert.equal(await settle(gotoOnItsPlan(away, goal as never), 300), "pending", "2 under it: the search goes on");
});

test("10j goto: an exhausted search with nothing nearer (noPath, empty) ends as before (runGoal says no move from here); an empty timeout on the ground is a Timeout, in the air as before; a way with noPath or timeout as the plugin's", async () => {
  assert.equal(await settle(gotoOnItsPlan(plannerStub([{ status: "partial", path: [] }, { status: "noPath", path: [] }]), {} as never)), "resolved");
  assert.equal(await settle(gotoOnItsPlan(plannerStub([{ status: "timeout", path: [] }]), {} as never)), "rejected Timeout");
  assert.equal(await settle(gotoOnItsPlan(plannerStub([{ status: "timeout", path: [] }], { onGround: false, isInWater: true }), {} as never)), "rejected Timeout", "afloat");
  assert.equal(await settle(gotoOnItsPlan(plannerStub([{ status: "timeout", path: [] }], { onGround: false, isInWater: false }), {} as never)), "resolved", "in the air: the landing is runGoal's (6b)");
  assert.equal(await settle(gotoOnItsPlan(plannerStub([{ status: "noPath", path: [{}] }]), {} as never)), "rejected NoPath");
  assert.equal(await settle(gotoOnItsPlan(plannerStub([{ status: "timeout", path: [{}] }]), {} as never)), "rejected Timeout");
  // Another goal set meanwhile, and the walk stopped.
  const bot = plannerStub([{ status: "partial", path: [] }]);
  const walking = gotoOnItsPlan(bot, {} as never);
  setTimeout(() => bot.emit("goal_updated" as never, {} as never), 80);
  assert.equal(await settle(walking), "rejected GoalChanged");
  const stopped = plannerStub([{ status: "partial", path: [] }]);
  const w2 = gotoOnItsPlan(stopped, {} as never);
  setTimeout(() => stopped.emit("path_stop" as never), 80);
  assert.equal(await settle(w2), "rejected PathStopped");
  assert.equal(stillSearching(stopped), false, "the search's mark cleared when the walk ends");
});

test("10j goto: a search the plugin keeps starting anew from its own 'stuck' (its plans still partial) is out of time at the third, back where it was stuck before; a walk stuck at new places each time, a 'stuck' on a whole way, a reset for a block are the plugin's as before", async () => {
  const node = { x: 1, y: 64, z: 0 };
  const at = (bot: Bot, x: number, z: number): void => {
    (bot.entity as unknown as { position: Vec3 }).position = new Vec3(x, 64, z);
  };
  const stuck = (bot: Bot): void => {
    bot.emit("path_reset" as never, "stuck" as never);
    bot.emit("path_update" as never, { status: "partial", path: [node] } as never);
  };
  // To and fro (z10a-s5's bridge end: its dead end, the shore, the dead end again).
  const bot = plannerStub([{ status: "partial", path: [node] }]);
  const walking = gotoOnItsPlan(bot, {} as never);
  await new Promise((r) => setTimeout(r, 80));
  at(bot, 277.5, 844.3);
  stuck(bot);
  at(bot, 283.7, 851.6);
  stuck(bot);
  bot.emit("path_reset" as never, "block_updated" as never);
  assert.equal(await settle(walking, 100), "pending", "two, and a block's reset");
  at(bot, 277.6, 844.5);
  bot.emit("path_reset" as never, "stuck" as never);
  assert.equal(await settle(walking), "rejected Timeout", "the third, back at the first");
  // Getting on: stuck at a new place each time.
  const on = plannerStub([{ status: "partial", path: [node] }]);
  const w1 = gotoOnItsPlan(on, {} as never);
  await new Promise((r) => setTimeout(r, 80));
  for (let i = 0; i < 5; i++) {
    at(on, 10 * i, 0);
    stuck(on);
  }
  assert.equal(await settle(w1, 150), "pending", "five, each somewhere new");
  on.emit("goal_reached" as never, {} as never);
  assert.equal(await settle(w1), "resolved");
  // On a whole way the plugin's "stuck" is its own (it plans again), as before.
  const whole = plannerStub([{ status: "success", path: [node] }]);
  const w2 = gotoOnItsPlan(whole, {} as never);
  await new Promise((r) => setTimeout(r, 80));
  at(whole, 0, 0);
  for (let i = 0; i < 4; i++) whole.emit("path_reset" as never, "stuck" as never);
  assert.equal(await settle(w2, 150), "pending");
  whole.emit("goal_reached" as never, {} as never);
  assert.equal(await settle(w2), "resolved");
});

// ---- 2. The plain blocks to build with, and the cells a block replaces.

type Item = { name: string; type: number; count: number };
const items = (kit: Array<[string, number]>): Item[] => kit.map(([name, count]) => ({ name, type: mcData.itemsByName[name].id, count }));

/** A bot over `world` with what mineflayer-pathfinder's Movements and A* read (lavaShore9v.test's), carrying `kit`. */
function plannerBot(world: SiteWorld, kit: Array<[string, number]> = [], dimension = "minecraft:the_nether"): Bot {
  const carried = items(kit);
  return {
    registry: mcData,
    version: "1.21.11",
    health: 20,
    entity: { id: 1, position: new Vec3(0, 0, 0), effects: {}, onGround: true },
    entities: {},
    game: { minY: -64, height: 384, dimension },
    inventory: { items: () => carried, slots: [] },
    blockAt: (p: Vec3) => world.getBlock(p),
    on: () => undefined,
    once: () => undefined,
    pathfinder: { bestHarvestTool: () => null, isMoving: () => false }
  } as unknown as Bot;
}

test("10j scaffolding: the walk builds of the plain blocks the body carries (netherrack, cobbled deepslate, ...), after the plugin's own; not of soul sand nor nether bricks", () => {
  const world = boxWorld(() => null);
  const kit: Array<[string, number]> = [["netherrack", 128], ["nether_bricks", 38], ["soul_sand", 7], ["basalt", 10], ["cobbled_deepslate", 3], ["coal", 14]];
  const bot = plannerBot(world, kit);
  const m = new Movements(bot);
  assert.equal(m.countScaffoldingItems(), 0, "the plugin's own list: dirt and cobblestone, none carried (z10a-s5 at its portal)");
  plainScaffolding(bot, m);
  assert.equal(m.countScaffoldingItems(), 128 + 10 + 3, "netherrack, basalt and cobbled deepslate count");
  const list = (m as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks.map((id) => mcData.items[id].name);
  assert.deepEqual(list.slice(0, 2), ["dirt", "cobblestone"], "the plugin's own first");
  assert.ok(!list.includes("soul_sand") && !list.includes("nether_bricks"), list.join(" "));
  assert.deepEqual(walkScaffolding().filter((n) => !list.includes(n)), [], "every plain block in the list");
  plainScaffolding(bot, m);
  assert.equal(new Set(list).size, list.length, "added once");
});

/** A world of air over stone at y 63 and under (feet at 64), with the cells `at` gives (state strings) in x, z -8..8, y 50..80. */
function boxWorld(at: (x: number, y: number, z: number) => string | null, dim = "the_nether"): SiteWorld {
  const kept = { x0: -8, x1: 8, y0: 50, y1: 80, z0: -8, z1: 8 };
  const palette: string[] = [];
  const index = (s: string): number => {
    let i = palette.indexOf(s);
    if (i < 0) {
      palette.push(s);
      i = palette.length - 1;
    }
    return i;
  };
  const rows: SiteFixture["rows"] = [];
  for (let y = kept.y0; y <= kept.y1; y++) {
    for (let z = kept.z0; z <= kept.z1; z++) {
      const runs: Array<[number, number, number]> = [];
      for (let x = kept.x0; x <= kept.x1; x++) runs.push([x - kept.x0, 1, index(at(x, y, z) ?? (y <= 63 ? "minecraft:stone" : "minecraft:air"))]);
      rows.push([y, z, runs]);
    }
  }
  return siteWorld({ name: "built", dim, kept, from: "built", palette, rows } as SiteFixture, (_x, y) => (y <= 63 ? "minecraft:stone" : "minecraft:air"));
}

test("10j replaceables: a block goes into a snow layer of 1's cell and a plant's without a dig; 2 layers are dug first, as before", () => {
  // A tower step at (0, 64, 0): the block goes into the feet's cell (block1 of the plugin's getMoveUp).
  const towerOn = (cell: string): { toBreak: number; toPlace: number } | null => {
    const world = boxWorld((x, y, z) => (x === 0 && y === 64 && z === 0 ? cell : null));
    const bot = plannerBot(world, [["netherrack", 10]], "minecraft:overworld");
    const m = new Movements(bot);
    plainScaffolding(bot, m);
    replaceLikeAPlayer(bot, m);
    const up: PlanNode[] = [];
    (m as unknown as { getMoveUp(n: unknown, out: PlanNode[]): void }).getMoveUp(new Move(0, 64, 0, 10, 0), up);
    return up[0] ? { toBreak: up[0].toBreak.length, toPlace: up[0].toPlace.length } : null;
  };
  assert.deepEqual(towerOn("minecraft:snow[layers=1]"), { toBreak: 0, toPlace: 1 }, "one layer: replaced");
  assert.deepEqual(towerOn("minecraft:snow[layers=2]"), { toBreak: 1, toPlace: 1 }, "two layers: dug first (vanilla: not replaceable)");
  assert.deepEqual(towerOn("minecraft:snow[layers=7]"), { toBreak: 1, toPlace: 1 }, "seven layers: dug first");
  assert.deepEqual(towerOn("minecraft:short_grass"), { toBreak: 0, toPlace: 1 }, "short grass: replaced");
  assert.deepEqual(towerOn("minecraft:fern"), { toBreak: 0, toPlace: 1 }, "a fern: replaced");
  assert.deepEqual(towerOn("minecraft:air"), { toBreak: 0, toPlace: 1 }, "air");
  // The line's: every one of them dug first.
  const world = boxWorld((x, y, z) => (x === 0 && y === 64 && z === 0 ? "minecraft:snow[layers=1]" : null));
  const bot = plannerBot(world, [["dirt", 10]], "minecraft:overworld");
  const line: PlanNode[] = [];
  (new Movements(bot) as unknown as { getMoveUp(n: unknown, out: PlanNode[]): void }).getMoveUp(new Move(0, 64, 0, 10, 0), line);
  assert.equal(line[0]?.toBreak.length, 1, "the line digs the snow layer first");
});

// ---- 3. The 4-high drop with a block.

/** The walk's movements over `world` (the lava rules of lavaShore9v.test's planOver, the plugin's drop of 4, the clutch). */
function walkMovements(bot: Bot, world: SiteWorld, options: { fix: boolean }): Movements {
  const m = new Movements(bot);
  m.canDig = true;
  m.allowSprinting = true;
  m.allowParkour = false;
  m.allow1by1towers = true;
  m.maxDropDown = 4;
  m.infiniteLiquidDropdownDistance = false;
  keepOffLavaAndFire(bot, m);
  const look = (p: Vec3) => world.getBlock(p);
  m.exclusionAreasStep.push((block: { position?: Vec3 }) => (block.position ? lavaNeverCost(look, block.position) : 0));
  m.exclusionAreasStep.push((block: { position?: Vec3 }) => (block.position && lavaStreamBeside(look, block.position) ? FORBIDDEN : 0));
  if (options.fix) {
    plainScaffolding(bot, m);
    replaceLikeAPlayer(bot, m);
    planClutchDrops(bot, m);
  }
  return m;
}

/** A ledge: the bot's floor at (0, 63 + h - 1 .. , 0) a column of stone up to feet y 64 + h - 1... simply: stone under x <= 0 up to `top`, the ground at 63 east of it. */
function ledge(height: number, east: (x: number, y: number, z: number) => string | null = () => null): { world: SiteWorld; feet: Vec3 } {
  const top = 63 + height;
  const world = boxWorld((x, y, z) => {
    const own = east(x, y, z);
    if (own) return own;
    if (x <= 0 && y > 63 && y <= top) return "minecraft:stone";
    return null;
  });
  return { world, feet: new Vec3(0, top + 1, 0) };
}

const dropsEast = (world: SiteWorld, feet: Vec3, kit: Array<[string, number]>, fix: boolean): PlanNode[] => {
  const bot = plannerBot(world, kit);
  const m = walkMovements(bot, world, { fix });
  const out: PlanNode[] = [];
  (m as unknown as { getMoveDropDown(n: unknown, d: unknown, o: PlanNode[]): void }).getMoveDropDown(new Move(feet.x, feet.y, feet.z, m.countScaffoldingItems(), 0), { x: 1, z: 0 }, out);
  return out;
};

test("10j clutch: off a 4-high edge with a block carried, a drop onto a block placed on the floor (a fall of 3); none without a block, none off 5 or 6, the plugin's own off 3", () => {
  const kit: Array<[string, number]> = [["netherrack", 20]];
  const four = ledge(4);
  const fix4 = dropsEast(four.world, four.feet, kit, true);
  assert.equal(fix4.length, 1);
  assert.deepEqual({ x: fix4[0].x, y: fix4[0].y, z: fix4[0].z }, { x: 1, y: four.feet.y - 3, z: 0 }, "lands a fall of 3 down, on its block");
  assert.deepEqual(fix4[0].clutch, { x: 1, y: four.feet.y - 4, z: 0 }, "the block on the floor's top");
  assert.equal(fix4[0].remainingBlocks, 19, "one block counted");
  assert.equal(fix4[0].toPlace.length, 0, "placed by the body in the fall, not by the plugin's own placing");
  assert.equal(dropsEast(four.world, four.feet, kit, false).length, 0, "the line: no move off a 4-high edge");
  assert.equal(dropsEast(four.world, four.feet, [], true).length, 0, "no block carried: none");
  assert.equal(dropsEast(four.world, four.feet, [["soul_sand", 20], ["nether_bricks", 5]], true).length, 0, "only soul sand and bricks: none");
  for (const h of [5, 6]) {
    const l = ledge(h);
    assert.equal(dropsEast(l.world, l.feet, kit, true).length, 0, `${h} high: a fall of ${h - 1} with one block hurts: none`);
  }
  // At health 2 or under none (a missed block is a fall of 4: 1 damage).
  const low = plannerBot(four.world, kit);
  (low as unknown as { health: number }).health = 2;
  const lowOut: PlanNode[] = [];
  const lm = walkMovements(low, four.world, { fix: true });
  (lm as unknown as { getMoveDropDown(n: unknown, d: unknown, o: PlanNode[]): void }).getMoveDropDown(new Move(four.feet.x, four.feet.y, four.feet.z, lm.countScaffoldingItems(), 0), { x: 1, z: 0 }, lowOut);
  assert.equal(lowOut.length, 0, "health 2: none");
  const three = ledge(3);
  const own = dropsEast(three.world, three.feet, kit, true);
  assert.equal(own.length, 1);
  assert.equal(own[0].clutch, undefined, "3 high: the plugin's own drop");
  assert.equal(CLUTCH_FLOOR_DEPTH, 5);
});

test("10j clutch: never over lava, never into lava or water, never with lava beside the landing, never where the floor's top takes no block, nor through a cell to dig", () => {
  const kit: Array<[string, number]> = [["netherrack", 20]];
  const at = (x: number, y: number, z: number, cell: [number, number, number], state: string): string | null => (x === cell[0] && y === cell[1] && z === cell[2] ? state : null);
  // The floor is lava (the lava sea's top as the floor): the column ends in lava.
  const lavaFloor = ledge(4, (x, y, z) => at(x, y, z, [1, 63, 0], "minecraft:lava[level=0]"));
  assert.equal(dropsEast(lavaFloor.world, lavaFloor.feet, kit, true).length, 0, "lava for a floor");
  // Lava in the cell the block goes into (a source on the floor).
  const lavaCell = ledge(4, (x, y, z) => at(x, y, z, [1, 64, 0], "minecraft:lava[level=0]"));
  assert.equal(dropsEast(lavaCell.world, lavaCell.feet, kit, true).length, 0, "lava where the block goes");
  // Water there: the plugin's own way (a drop into water) or none, never the clutch.
  const water = ledge(4, (x, y, z) => at(x, y, z, [1, 64, 0], "minecraft:water[level=0]"));
  assert.ok(dropsEast(water.world, water.feet, kit, true).every((n) => !n.clutch), "water where the block goes");
  // Lava beside the landing's feet (a source east of it at the feet's height): the stream rule forbids the cell.
  const beside = ledge(4, (x, y, z) => (x === 2 && y === 65 && z === 0 ? "minecraft:lava[level=1]" : x === 2 && y === 64 && z === 0 ? "minecraft:stone" : null));
  assert.equal(dropsEast(beside.world, beside.feet, kit, true).length, 0, "running lava beside the landing");
  // The floor's cell a fence (no top a block is placed on in the plugin's sense).
  const fence = ledge(4, (x, y, z) => at(x, y, z, [1, 63, 0], "minecraft:oak_fence"));
  assert.ok(dropsEast(fence.world, fence.feet, kit, true).every((n) => !n.clutch), "a fence for a floor");
  // A block in the way down (it would be dug): none (the clutch digs nothing).
  const inWay = ledge(4, (x, y, z) => at(x, y, z, [1, 66, 0], "minecraft:stone"));
  assert.ok(dropsEast(inWay.world, inWay.feet, kit, true).every((n) => !n.clutch), "a block in the way down");
  // Short grass and a snow layer on the floor: the block replaces them.
  const grass = ledge(4, (x, y, z) => at(x, y, z, [1, 64, 0], "minecraft:short_grass"));
  assert.equal(dropsEast(grass.world, grass.feet, kit, true)[0]?.clutch?.y, 64, "short grass on the floor");
  const snow = ledge(4, (x, y, z) => at(x, y, z, [1, 64, 0], "minecraft:snow[layers=1]"));
  assert.equal(dropsEast(snow.world, snow.feet, kit, true)[0]?.clutch?.y, 64, "a snow layer of 1");
});

test("10j clutch: a plan off a 4-high pillar top to the ground: the line finds no way (no move from here), the fix drops with its block", () => {
  // A pillar of stone 4 high, 1 wide, at (0, 64..67, 0): the feet at 68; the ground at 63 all round.
  const world = boxWorld((x, y, z) => (x === 0 && z === 0 && y > 63 && y <= 67 ? "minecraft:stone" : null));
  const from = new Vec3(0, 68, 0);
  const goal = new goals.GoalBlock(4, 64, 0);
  const plan = (fix: boolean): Planned => {
    const bot = plannerBot(world, [["netherrack", 20]]);
    const m = walkMovements(bot, world, { fix });
    // The pillar's stone is not to be dug down here (a stone pillar the bot could dig: an obsidian beam it cannot, as at z10a's portal).
    m.blocksCantBreak.add(mcData.blocksByName.stone.id);
    return new AStar(new Move(from.x, from.y, from.z, m.countScaffoldingItems(), 0), m, goal, 4000, 4000).compute();
  };
  const line = plan(false);
  assert.equal(line.status, "noPath");
  assert.equal(line.path.length, 0, "the line's plan is empty: the walk's 'no move from here'");
  const fix = plan(true);
  assert.equal(fix.status, "success", fix.path.map((n) => `${n.x},${n.y},${n.z}`).join(" "));
  assert.ok(fix.path.some((n) => n.clutch), "a clutch drop on the way");
});

// ---- 4. z10a-s5's portal ledge (119 to 122 min), on the place as the region copy has it.

/** z10a-s5's inventory at 119.03 min (its state then): the blocks that matter here. */
const LEDGE_KIT: Array<[string, number]> = [["netherrack", 128], ["nether_bricks", 38], ["coal", 14], ["basalt", 10], ["blaze_rod", 8], ["soul_sand", 7], ["cobbled_deepslate", 3]];

test("10j z10a-s5's portal ledge: from the portal's top beam (feet 42) the line plans nothing to the portal's foot; the fix plans a way down", () => {
  const site = readSite("10j-z10a-portal");
  const world = siteWorld(site, () => "minecraft:air");
  // The run's walks: to the portal's foot (its enterPortal, its goTo (423, 38, 1005)) from the beam's middle, and east
  // off the beam's end ((430, 1005), (432, 1003): "no move from here" at 119.81 min).
  const cases: Array<{ from: Vec3; goal: goals.Goal; what: string; empty: boolean }> = [
    { from: new Vec3(423, 42, 1005), goal: new goals.GoalNear(423, 38, 1004, 1), what: "the portal's foot from the beam's middle", empty: true },
    { from: new Vec3(425, 42, 1005), goal: new goals.GoalNear(423, 38, 1004, 1), what: "the portal's foot from the beam's end", empty: false },
    { from: new Vec3(425, 42, 1005), goal: new goals.GoalNearXZ(430, 1005, 1), what: "(430, 1005) from the beam's end", empty: true },
    { from: new Vec3(425, 42, 1005), goal: new goals.GoalNearXZ(432, 1003, 1), what: "(432, 1003) from the beam's end", empty: true }
  ];
  for (const c of cases) {
    const plan = (fix: boolean): Planned => {
      const bot = plannerBot(world, LEDGE_KIT);
      const m = walkMovements(bot, world, { fix });
      return new AStar(new Move(c.from.x, c.from.y, c.from.z, m.countScaffoldingItems(), 0), m, c.goal, 8000, 8000).compute();
    };
    const line = plan(false);
    assert.equal(line.status, "noPath", `the line, ${c.what}: ${line.status}`);
    if (c.empty) assert.equal(line.path.length, 0, `the line, ${c.what}: nothing to walk (its 'no move from here')`);
    const fix = plan(true);
    assert.equal(fix.status, "success", `the fix, ${c.what}: ${fix.path.map((n) => `${n.x},${n.y},${n.z}${n.clutch ? "*" : ""}`).join(" ")}`);
  }
});

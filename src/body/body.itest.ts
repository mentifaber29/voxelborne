// Integration tests: every body action against the real test server, no LLM.
// Needs the server from compose.yaml (npm run server:up). Run with: npm run test:body
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { collect, mine, place } from "./blocks";
import { sleep as sleepInBed } from "./bed";
import { attack } from "./combat";
import { craft, smelt } from "./crafting";
import { digDown } from "./descend";
import { pillar } from "./pillar";
import { ActionError } from "./errors";
import { eat } from "./food";
import { equip, inventoryCount } from "./items";
import { recipesFor, toolsForBlock } from "./knowledge";
import { goTo } from "./nav";
import { blockAt, findBlocks, nearbyEntities, observe } from "./observe";
import { setEndRun } from "./bowLock";
import { chestContents, deposit, withdraw } from "./storage";
import { openArena, type Arena } from "./testing/arena";

let arena: Arena;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Polls until the check passes; server-side changes take a few ticks to reach the client. */
async function eventually(check: () => boolean, what: string, timeoutMs = 4000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() >= deadline) assert.fail(`timed out waiting for: ${what}`);
    await sleep(50);
  }
}

async function expectActionError(promise: Promise<unknown>, code: string, messagePattern?: RegExp): Promise<ActionError> {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof ActionError, `expected ActionError, got ${String(error)}`);
    assert.equal(error.code, code, error.message);
    if (messagePattern) assert.match(error.message, messagePattern);
    return error;
  }
  assert.fail(`expected ActionError "${code}", but the action succeeded`);
}

/** Hands the bot items and waits until the client has them. */
async function give(item: string, count = 1): Promise<void> {
  const had = inventoryCount(arena.bot, item);
  await arena.cmd(`give {bot} minecraft:${item} ${count}`);
  await eventually(() => inventoryCount(arena.bot, item) === had + count, `${count} ${item} in inventory`);
}

/** Sets a block and waits until the client sees it. */
async function setBlock(pos: Vec3Like, block: string): Promise<void> {
  await arena.cmd(`setblock ${pos.x} ${pos.y} ${pos.z} minecraft:${block}`);
  await eventually(() => blockAt(arena.bot, pos)?.name === block.replace(/\[.*$/, ""), `${block} at ${pos.x},${pos.y},${pos.z}`);
}

const nameAt = (pos: Vec3Like): string | undefined => blockAt(arena.bot, pos)?.name;

before(async () => {
  arena = await openArena();
});

after(async () => {
  // Leave the platform clean, so the last test's blocks do not greet the next run.
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  // A reaction still running from the last test would steer the bot and report into the next one.
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

describe("perception", () => {
  test("observe reports position, vitals, inventory, blocks and entities", async () => {
    await arena.cmd("give {bot} minecraft:oak_log 3");
    const pig = arena.at(4, 0, 0);
    await arena.cmd(`summon minecraft:pig ${pig.x} ${pig.y} ${pig.z} {NoAI:1b}`);
    await eventually(() => observe(arena.bot).inventory.oak_log === 3, "oak_log in inventory");
    await eventually(() => observe(arena.bot).entities.some((e) => e.name === "pig"), "pig visible");

    const o = observe(arena.bot);
    assert.equal(o.dimension, "overworld");
    assert.equal(o.health, 20);
    assert.equal(o.food, 20);
    assert.equal(o.time.phase, "day");
    assert.equal(o.onGround, true);
    assert.equal(o.freeSlots, 35);
    assert.ok(Math.abs(o.position.x - (arena.origin.x + 0.5)) < 0.5);

    const stone = o.blocks.find((b) => b.name === "stone");
    assert.ok(stone, "stone floor is listed");
    assert.equal(stone.distance, 1);
    assert.ok(stone.count >= 25 * 25);
    assert.ok(!o.blocks.some((b) => b.name === "air"));

    const seenPig = o.entities.find((e) => e.name === "pig");
    assert.ok(seenPig);
    assert.equal(seenPig.kind, "animal");
    assert.ok(seenPig.distance > 3 && seenPig.distance < 5);
  });

  test("findBlocks returns matches nearest first and rejects unknown names", async () => {
    const near = arena.at(3, 0, 0);
    const far = arena.at(-7, 0, 2);
    await arena.cmd(`setblock ${near.x} ${near.y} ${near.z} minecraft:gold_block`);
    await arena.cmd(`setblock ${far.x} ${far.y} ${far.z} minecraft:gold_block`);
    await eventually(() => findBlocks(arena.bot, "gold_block").length === 2, "both gold blocks visible");

    const found = findBlocks(arena.bot, "gold_*");
    assert.deepEqual(found.map((b) => b.position), [near, far]);
    assert.equal(found[0].name, "gold_block");
    assert.deepEqual(blockAt(arena.bot, near), { name: "gold_block", position: near, solid: true });
    assert.equal(blockAt(arena.bot, arena.at(0, 1, 0))?.solid, false);
    assert.deepEqual(findBlocks(arena.bot, "diamond_block"), []);

    assert.throws(
      () => findBlocks(arena.bot, "gold_blok"),
      (error: unknown) => error instanceof ActionError && error.code === "invalid_argument" && /similar: .*gold_block/.test(error.message)
    );
  });

  test("nearbyEntities filters by name and describes dropped items", async () => {
    const spot = arena.at(0, 0, 5);
    await arena.cmd(`summon minecraft:item ${spot.x} ${spot.y} ${spot.z} {Item:{id:"minecraft:diamond",count:2},PickupDelay:32767}`);
    await arena.cmd(`summon minecraft:zombie ${arena.at(6, 0, 6).x} ${spot.y} ${arena.at(6, 0, 6).z} {NoAI:1b,Silent:1b}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "item" }).length === 1, "item entity visible");
    await eventually(() => nearbyEntities(arena.bot, { kind: "hostile" }).length === 1, "zombie visible");

    const [item] = nearbyEntities(arena.bot, { name: "item" });
    await eventually(() => nearbyEntities(arena.bot, { name: "item" })[0]?.item !== undefined, "item metadata");
    assert.deepEqual(nearbyEntities(arena.bot, { name: "item" })[0].item, { name: "diamond", count: 2 });
    assert.equal(item.kind, "item");
    assert.equal(nearbyEntities(arena.bot, { kind: "hostile" })[0].name, "zombie");
    assert.deepEqual(nearbyEntities(arena.bot, { name: "creeper" }), []);
  });

  test("knowledge: recipes and required tools come from game data", () => {
    const pickaxe = recipesFor(arena.bot, "wooden_pickaxe");
    assert.ok(pickaxe.length >= 1);
    assert.ok(pickaxe.every((r) => r.needsTable && r.yields === 1 && r.ingredients.stick === 2));
    assert.ok(pickaxe.some((r) => r.ingredients.oak_planks === 3));

    const planks = recipesFor(arena.bot, "oak_planks");
    assert.ok(planks.some((r) => !r.needsTable && r.yields === 4 && r.ingredients.oak_log === 1));

    assert.deepEqual(toolsForBlock(arena.bot, "oak_log"), { needsTool: false, tools: [] });
    const iron = toolsForBlock(arena.bot, "iron_ore");
    assert.equal(iron.needsTool, true);
    assert.equal(iron.tools[0], "stone_pickaxe");
    assert.ok(!iron.tools.includes("wooden_pickaxe"));
    assert.equal(toolsForBlock(arena.bot, "stone").tools[0], "wooden_pickaxe");

    assert.throws(() => recipesFor(arena.bot, "wooden_pikaxe"), /unknown item "wooden_pikaxe"; similar: .*pickaxe/);
  });
});

describe("goTo", () => {
  test("walks to a position and reports where it ended up", async () => {
    const target = arena.at(8, 0, 8);
    const result = await goTo(arena.body.context(), target, { range: 1 });
    assert.ok(result.distance <= 1.5, `distance ${result.distance}`);
    assert.ok(Math.abs(result.position.x - target.x) <= 1.5);
  });

  test("without a y it walks to the column, up onto whatever ground is there", async () => {
    // A step one block high: the column's ground is one above the floor.
    const lo = arena.at(5, 0, 5);
    const hi = arena.at(7, 0, 7);
    await arena.cmd(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:stone`);
    await eventually(() => blockAt(arena.bot, arena.at(6, 0, 6))?.name === "stone", "the step");
    const column = arena.at(6, 0, 6);
    const result = await goTo(arena.body.context(), { x: column.x + 0.5, z: column.z + 0.5 }, { range: 0.5 });
    assert.ok(result.distance <= 1, `distance ${result.distance}`);
    assert.ok(Math.abs(arena.bot.entity.position.y - (arena.origin.y + 1)) < 0.2, `on top of the step: y ${arena.bot.entity.position.y}`);
  });

  test("finds a way around a wall", async () => {
    // A wall three high across the platform with a gap at one end.
    const a = arena.at(-10, 0, 4);
    const b = arena.at(8, 2, 4);
    await arena.cmd(`fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} minecraft:bedrock`);
    await sleep(500);
    const target = arena.at(0, 0, 8);
    const result = await goTo(arena.body.context(), target, { range: 0 });
    assert.equal(result.distance < 1, true, `distance ${result.distance}`);
    assert.ok(arena.bot.entity.position.z > arena.origin.z + 5);
  });

  test("reports an enclosed target as unreachable", async () => {
    const a = arena.at(5, 0, 5);
    const b = arena.at(9, 4, 9);
    await arena.cmd(`fill ${a.x} ${a.y - 1} ${a.z} ${b.x} ${b.y} ${b.z} minecraft:bedrock hollow`);
    await sleep(500);
    const inside = arena.at(7, 1, 7);
    const error = await expectActionError(goTo(arena.body.context(), inside, { range: 0 }), "unreachable");
    assert.match(error.message, /no path/);
  });

  test("stops when aborted, and later actions fail the same way", async () => {
    const controller = new AbortController();
    const ctx = arena.body.context(controller.signal);
    const walking = goTo(ctx, arena.at(9, 0, 9), { range: 0 });
    await sleep(600);
    controller.abort("test abort");
    const error = await expectActionError(walking, "aborted", /test abort/);
    assert.equal(error.code, "aborted");

    const stoppedAt = arena.bot.entity.position.clone();
    await sleep(700);
    assert.ok(arena.bot.entity.position.distanceTo(stoppedAt) < 0.5, "bot keeps standing after abort");
    await expectActionError(goTo(ctx, arena.at(-9, 0, -9)), "aborted");
  });

  test("rejects malformed positions", async () => {
    await expectActionError(goTo(arena.body.context(), { x: 1, y: Number.NaN, z: 3 }), "invalid_argument");
  });

  test("from a tower top to a column beside it, it goes down the tower and walks, not across a bridge high up", async () => {
    await give("cobblestone", 32);
    await give("stone_pickaxe");
    // g1 4e: a goTo from 19 up on a tower beside a cage bridged twelve blocks across at 81, and
    // the dragon knocked the bot off there. Here a tower six high and a column nine out.
    const lo = arena.at(0, 0, 0);
    const hi = arena.at(0, 5, 0);
    await arena.cmd(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:cobblestone`);
    const top = arena.at(0, 6, 0);
    await arena.cmd(`tp {bot} ${top.x + 0.5} ${top.y} ${top.z + 0.5}`);
    await eventually(() => arena.bot.entity.onGround && arena.bot.entity.position.y > top.y - 0.1, "the bot on the tower");
    const goal = arena.at(9, 0, 0);
    const result = await goTo(arena.body.context(), { x: goal.x + 0.5, z: goal.z + 0.5 }, { range: 0.5 });
    assert.ok(result.distance <= 1, `distance ${result.distance}`);
    assert.ok(Math.abs(arena.bot.entity.position.y - arena.origin.y) < 0.2, `on the floor: y ${(arena.bot.entity.position.y - arena.origin.y).toFixed(1)}`);
    const bridge: string[] = [];
    for (let x = 1; x <= 9; x++) for (let y = 1; y <= 6; y++) for (let z = -1; z <= 1; z++) if (nameAt(arena.at(x, y, z)) === "cobblestone") bridge.push(`(${x}, ${y}, ${z})`);
    assert.deepEqual(bridge, [], "no block placed in the air between the tower and the column");
  });
});

describe("equip", () => {
  test("holds and wears items, and names what is missing", async () => {
    await give("wooden_sword");
    await give("iron_helmet");
    const ctx = arena.body.context();

    assert.deepEqual(await equip(ctx, "wooden_sword"), { equipped: "wooden_sword", slot: "hand" });
    assert.equal(observe(arena.bot).heldItem, "wooden_sword");

    await equip(ctx, "iron_helmet", "head");
    assert.equal(observe(arena.bot).armor.head, "iron_helmet");

    await expectActionError(equip(ctx, "diamond_sword"), "missing_item", /no diamond_sword/);
    await expectActionError(equip(ctx, "wooden_swrd"), "invalid_argument", /unknown item/);
  });
});

describe("a block face at a coordinate that rounds badly", () => {
  test("flush against a one-block step at x 8192.3 the bot still steps over it (2.3 - 0.3 is not 2 in floating point)", async () => {
    // The step's east face is at x 8192: the bot's box edge, 8192.3 - 0.3, comes out just below it.
    const step = arena.at(-9, 0, 0);
    assert.equal(step.x, 8191);
    await setBlock(step, "stone");
    await arena.cmd(`execute in minecraft:overworld run tp {bot} 8192.3 ${arena.origin.y} ${arena.origin.z + 0.5} 90 0`);
    await eventually(() => Math.abs(arena.bot.entity.position.x - 8192.3) < 1e-9 && arena.bot.entity.onGround, "the bot flush against the step");
    const result = await goTo(arena.body.context(), arena.at(-11, 0, 0), { range: 0, timeoutMs: 15000 });
    assert.ok(arena.bot.entity.position.x < 8190.5, `over the step: ${JSON.stringify(result)}`);
  });
});

describe("pillar", () => {
  test("pillar(3) builds three blocks under the bot by jump and place, pillar(-3) digs back down to the floor", async () => {
    await give("cobblestone", 3);
    await give("stone_pickaxe");
    const ctx = arena.body.context();
    const startY = arena.bot.entity.position.y;
    const up = await pillar(ctx, 3);
    assert.equal(up.placed, 3, JSON.stringify(up));
    assert.ok(arena.bot.entity.position.y > startY + 2.9, `three up: ${arena.bot.entity.position.y - startY}`);
    for (let dy = 0; dy < 3; dy++) assert.equal(nameAt(arena.at(0, dy, 0)), "cobblestone", `block ${dy}`);
    assert.equal(inventoryCount(arena.bot, "cobblestone"), 0);
    await expectActionError(pillar(ctx, 1), "missing_item", /no blocks left/);
    const down = await pillar(ctx, -3);
    assert.equal(down.dug, 3, JSON.stringify(down));
    assert.ok(Math.abs(arena.bot.entity.position.y - startY) < 0.1, `back on the floor: ${arena.bot.entity.position.y - startY}`);
    // On a block hanging in the air the way down would be a long drop: refused.
    const ledge = arena.at(0, 4, 3);
    await setBlock(ledge, "cobblestone");
    await arena.cmd(`execute in minecraft:overworld run tp {bot} ${ledge.x + 0.5} ${ledge.y + 1} ${ledge.z + 0.5}`);
    await eventually(() => arena.bot.entity.onGround && arena.bot.entity.position.y > ledge.y + 0.9, "the bot on the ledge");
    await expectActionError(pillar(ctx, -1), "failed", /no solid column to dig down/);
    assert.equal(nameAt(ledge), "cobblestone", "not dug");
  });

  test("with end stone and cobblestone carried, pillar and the pathfinder's tower build with end stone, which the dragon cannot break", async () => {
    await give("cobblestone", 8);
    await give("end_stone", 3);
    const ctx = arena.body.context();
    const up = await pillar(ctx, 2);
    assert.equal(up.placed, 2, JSON.stringify(up));
    for (let dy = 0; dy < 2; dy++) assert.equal(nameAt(arena.at(0, dy, 0)), "end_stone", `block ${dy}`);
    assert.equal(inventoryCount(arena.bot, "cobblestone"), 8, "no cobblestone used");
    // The pathfinder's own tower, two up beside it: the last end stone first, then cobblestone.
    await goTo(ctx, arena.at(0, 4, 0), { range: 0 });
    assert.equal(inventoryCount(arena.bot, "end_stone"), 0, "the end stone went first");
    assert.equal(nameAt(arena.at(0, 2, 0)), "end_stone", "the pathfinder's first block");
  });

  test("in the Nether's blocks: soul sand, soul soil and basalt build a pillar as cobblestone does (4m)", async () => {
    // 5e's n3: the bot dug 22 soul sand by hand to climb back to its things, and the pillar found "no blocks left to build on".
    await give("soul_sand", 2);
    await give("soul_soil", 1);
    await give("basalt", 1);
    const ctx = arena.body.context();
    const startY = arena.bot.entity.position.y;
    const up = await pillar(ctx, 4);
    assert.equal(up.placed, 4, JSON.stringify(up));
    assert.ok(arena.bot.entity.position.y > startY + 3.5, `four up: ${arena.bot.entity.position.y - startY}`);
    const built = [0, 1, 2, 3].map((dy) => nameAt(arena.at(0, dy, 0)));
    assert.deepEqual([...built].sort(), ["basalt", "soul_sand", "soul_sand", "soul_soil"], JSON.stringify(built));
  });

  test("out on a bridge, pillar(-2) walks back to the tower and digs down there", async () => {
    await give("stone_pickaxe");
    // A one-wide tower four high and a bridge of two blocks from its top, air under the bridge.
    const lo = arena.at(0, 0, 0);
    const hi = arena.at(0, 3, 0);
    await arena.cmd(`execute in minecraft:overworld run fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:cobblestone`);
    await setBlock(arena.at(1, 3, 0), "cobblestone");
    await setBlock(arena.at(2, 3, 0), "cobblestone");
    const end = arena.at(2, 4, 0);
    await arena.cmd(`execute in minecraft:overworld run tp {bot} ${end.x + 0.5} ${end.y} ${end.z + 0.5}`);
    await eventually(() => arena.bot.entity.onGround && Math.abs(arena.bot.entity.position.y - end.y) < 0.1, "the bot at the bridge's end");
    const down = await pillar(arena.body.context(), -2);
    assert.equal(down.dug, 2, JSON.stringify(down));
    const p = arena.bot.entity.position;
    assert.ok(Math.floor(p.x) === lo.x && Math.abs(p.y - (lo.y + 2)) < 0.1, `two down the tower: ${p}`);
    assert.equal(nameAt(arena.at(2, 3, 0)), "cobblestone", "the bridge left as it was");
  });
});

describe("mine", () => {
  test("digs a block by hand and picks up the drop", async () => {
    const pos = arena.at(3, 0, 0);
    await setBlock(pos, "oak_log");
    const result = await mine(arena.body.context(), pos);
    assert.deepEqual(result, { mined: { name: "oak_log", position: pos }, collected: { oak_log: 1 } });
    assert.equal(nameAt(pos), "air");
    assert.equal(inventoryCount(arena.bot, "oak_log"), 1);
  });

  test("refuses stone without a pickaxe, then uses the best one it carries", async () => {
    const pos = arena.at(3, 0, 0);
    await setBlock(pos, "stone");
    const ctx = arena.body.context();

    const error = await expectActionError(mine(ctx, pos), "missing_tool", /needs one of: wooden_pickaxe/);
    assert.equal(nameAt(pos), "stone", "nothing was dug");
    assert.ok(Array.isArray(error.data.tools));

    await give("wooden_pickaxe");
    await give("stone_pickaxe");
    await give("oak_planks", 4);
    const result = await mine(ctx, pos);
    assert.deepEqual(result.collected, { cobblestone: 1 });
    assert.equal(observe(arena.bot).heldItem, "stone_pickaxe");
  });

  test("spares the iron pickaxe for blocks a cheaper one cannot harvest, and reports wear", async () => {
    const stone = arena.at(3, 0, 0);
    const iron = arena.at(3, 0, 1);
    const diamond = arena.at(3, 0, -1);
    await setBlock(stone, "stone");
    await setBlock(iron, "iron_ore");
    await setBlock(diamond, "diamond_ore");
    await give("iron_pickaxe");
    await give("stone_pickaxe");
    const ctx = arena.body.context();

    await mine(ctx, stone);
    assert.equal(observe(arena.bot).heldItem, "stone_pickaxe", "stone needs no iron");
    assert.deepEqual((await mine(ctx, iron)).collected, { raw_iron: 1 });
    assert.equal(observe(arena.bot).heldItem, "stone_pickaxe", "a stone pickaxe harvests iron ore");
    assert.deepEqual((await mine(ctx, diamond)).collected, { diamond: 1 });
    assert.equal(observe(arena.bot).heldItem, "iron_pickaxe", "diamond ore needs iron");

    await eventually(() => observe(arena.bot).tools.find((t) => t.name === "stone_pickaxe")?.usesLeft === 129, "stone pickaxe wear");
    assert.deepEqual(observe(arena.bot).tools, [
      { name: "iron_pickaxe", usesLeft: 249, maxUses: 250 },
      { name: "stone_pickaxe", usesLeft: 129, maxUses: 131 }
    ]);
  });

  test("allowNoDrop digs anyway and reports that nothing was collected", async () => {
    const pos = arena.at(2, 0, 0);
    await setBlock(pos, "stone");
    const result = await mine(arena.body.context(), pos, { allowNoDrop: true });
    assert.deepEqual(result.collected, {});
    assert.equal(nameAt(pos), "air");
  });

  test("refuses the block the bot stands on when a fall that hurts lies under it, and digs it with a floor one under it", async () => {
    await give("stone_pickaxe");
    // g1 4e and 4c: the model mined the block it stood on 21 up, out on its own structure, and
    // the bot "fell from a high place". Here a block hanging five up, the floor under it.
    const ledge = arena.at(0, 4, 3);
    await setBlock(ledge, "cobblestone");
    await arena.cmd(`tp {bot} ${ledge.x + 0.5} ${ledge.y + 1} ${ledge.z + 0.5}`);
    await eventually(() => arena.bot.entity.onGround && arena.bot.entity.position.y > ledge.y + 0.9, "the bot on the ledge");
    await expectActionError(mine(arena.body.context(), ledge), "cannot_dig", /holds the bot up.*fall of 5 blocks/);
    assert.equal(nameAt(ledge), "cobblestone", "not dug");
    // One up from the floor the same dig is a step down.
    const step = arena.at(0, 0, -3);
    await setBlock(step, "cobblestone");
    await arena.cmd(`tp {bot} ${step.x + 0.5} ${step.y + 1} ${step.z + 0.5}`);
    await eventually(() => arena.bot.entity.onGround && arena.bot.entity.position.y > step.y + 0.9, "the bot on the step");
    await mine(arena.body.context(), step);
    assert.equal(nameAt(step), "air");
  });

  test("names air and unbreakable blocks instead of trying", async () => {
    const ctx = arena.body.context();
    await expectActionError(mine(ctx, arena.at(2, 1, 0)), "not_found", /nothing to mine/);
    const pos = arena.at(2, 0, 0);
    await setBlock(pos, "bedrock");
    await expectActionError(mine(ctx, pos), "cannot_dig");
  });
});

describe("collect", () => {
  test("a block within reach of a tower top is mined from where the bot stands, without a walk", async () => {
    await give("stone_pickaxe");
    // Blocks carried, as in g1: the pathfinder then has a way to try, up a tower of its own.
    await give("cobblestone", 16);
    // Four up on a one-block tower, a block hanging in the air 4.3 from the eyes to its middle:
    // within the 4.5 a player reaches to its nearest point, and there is no way to walk closer.
    const lo = arena.at(0, 0, 0);
    const hi = arena.at(0, 3, 0);
    await arena.cmd(`execute in minecraft:overworld run fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:stone`);
    const top = arena.at(0, 4, 0);
    await arena.cmd(`execute in minecraft:overworld run tp {bot} ${top.x + 0.5} ${top.y} ${top.z + 0.5}`);
    await eventually(() => arena.bot.entity.onGround && arena.bot.entity.position.y > top.y - 0.1, "the bot on the tower");
    // Glass drops nothing: this is about the way there (a drop that falls is left, the test below).
    const bar = arena.at(3, 8, 1);
    await setBlock(bar, "glass");
    const before = arena.bot.entity.position.clone();
    const result = await mine(arena.body.context(), bar, { allowNoDrop: true });
    assert.equal(result.mined.name, "glass");
    assert.ok(arena.bot.entity.position.distanceTo(before) < 0.5, `did not move: ${arena.bot.entity.position}`);
    assert.equal(inventoryCount(arena.bot, "cobblestone"), 16, "built nothing to get there");
  });

  test("on a one-wide tower, a mined block's drop away from it is left there, and the bot stays on its tower", async () => {
    await give("stone_pickaxe");
    // Blocks carried, as in g1: the pathfinder could build its way up to the drop.
    await give("cobblestone", 16);
    const lo = arena.at(0, 0, 0);
    const hi = arena.at(0, 3, 0);
    await arena.cmd(`execute in minecraft:overworld run fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:stone`);
    // A ledge two blocks above the tower top and two away, as a cage's floor beside a tower in
    // g1: a bar mined there dropped onto the pillar top, and the walk to it went into the cage.
    await arena.cmd(`execute in minecraft:overworld run fill ${arena.at(3, 0, -1).x} ${arena.at(3, 0, -1).y} ${arena.at(3, 0, -1).z} ${arena.at(5, 5, 1).x} ${arena.at(5, 5, 1).y} ${arena.at(5, 5, 1).z} minecraft:stone`);
    const top = arena.at(0, 4, 0);
    await arena.cmd(`execute in minecraft:overworld run tp {bot} ${top.x + 0.5} ${top.y} ${top.z + 0.5}`);
    await eventually(() => arena.bot.entity.onGround && arena.bot.entity.position.y > top.y - 0.1, "the bot on the tower");
    // Three out, so that the drop, however it pops out, lies beyond the reach of a pickup from the tower.
    const block = arena.at(3, 6, 0);
    await setBlock(block, "stone");
    await eventually(() => nameAt(block) === "stone", "the block at the client");
    const before = arena.bot.entity.position.clone();
    const result = await mine(arena.body.context(), block);
    assert.equal(result.mined.name, "stone");
    assert.equal(result.missedDrops, 1, JSON.stringify(result));
    assert.ok(arena.bot.entity.position.distanceTo(before) < 0.5, `stayed on the tower: ${arena.bot.entity.position}`);
    assert.equal(inventoryCount(arena.bot, "cobblestone"), 16, "built nothing to get to the drop");
  });

  test("on a tower beside a pillar, a mined block's drop on the pillar top is left there, and the bot stays on its tower", async () => {
    await give("stone_pickaxe");
    await give("cobblestone", 16);
    // g1 4e: from a tower in the corner beside a caged pillar (the pillar on two of its sides, so
    // that only two sides were a fall and it did not count as narrow) the walk to a bar's drop on
    // the pillar's top went into the pillar, under the cage, where a fireball's cloud killed the bot.
    // The tower four high, the pillar west and south of it, its top two above the tower's.
    await arena.cmd(`fill ${arena.at(0, 0, 0).x} ${arena.at(0, 0, 0).y} ${arena.at(0, 0, 0).z} ${arena.at(0, 3, 0).x} ${arena.at(0, 3, 0).y} ${arena.at(0, 3, 0).z} minecraft:cobblestone`);
    await arena.cmd(`fill ${arena.at(-3, 0, -2).x} ${arena.at(-3, 0, -2).y} ${arena.at(-3, 0, -2).z} ${arena.at(-1, 5, 3).x} ${arena.at(-1, 5, 3).y} ${arena.at(-1, 5, 3).z} minecraft:obsidian`);
    await arena.cmd(`fill ${arena.at(0, 0, 1).x} ${arena.at(0, 0, 1).y} ${arena.at(0, 0, 1).z} ${arena.at(1, 5, 3).x} ${arena.at(1, 5, 3).y} ${arena.at(1, 5, 3).z} minecraft:obsidian`);
    const top = arena.at(0, 4, 0);
    await arena.cmd(`tp {bot} ${top.x + 0.5} ${top.y} ${top.z + 0.5}`);
    await eventually(() => arena.bot.entity.onGround && arena.bot.entity.position.y > top.y - 0.1, "the bot on the tower");
    // A block on the pillar's top two out from the tower, as a cage's bottom row: its drop stays
    // there, beyond the reach of a pickup from the tower.
    const block = arena.at(-2, 6, 0);
    await setBlock(block, "stone");
    const before = arena.bot.entity.position.clone();
    const result = await mine(arena.body.context(), block);
    assert.equal(result.mined.name, "stone");
    assert.ok(arena.bot.entity.position.distanceTo(before) < 0.5, `stayed on the tower: ${arena.bot.entity.position.minus(new Vec3(arena.origin.x, arena.origin.y, arena.origin.z))}`);
    // Left there, or (when it pops towards the tower) picked up from where the bot stands.
    assert.ok(result.missedDrops === 1 || result.collected.cobblestone === 1, JSON.stringify(result));
    assert.equal(inventoryCount(arena.bot, "cobblestone"), 16 + (result.collected.cobblestone ?? 0), "built nothing to get to the drop");
  });

  test("out on a one-wide bridge, a mined block's drop on a ledge across a gap is left there, and the bot stays on its bridge", async () => {
    await give("stone_pickaxe");
    await give("cobblestone", 16);
    // g1 4e: from its bridge at a cage's height the bot mined a bar, and the walk to its drop went
    // onto the pillar's top. A bridge four up (x -4 to -2), a gap, a ledge (x 0 to 2) as the pillar's top.
    await arena.cmd(`fill ${arena.at(-4, 4, 0).x} ${arena.at(-4, 4, 0).y} ${arena.at(-4, 4, 0).z} ${arena.at(-2, 4, 0).x} ${arena.at(-2, 4, 0).y} ${arena.at(-2, 4, 0).z} minecraft:cobblestone`);
    await arena.cmd(`fill ${arena.at(0, 4, -2).x} ${arena.at(0, 4, -2).y} ${arena.at(0, 4, -2).z} ${arena.at(2, 4, 2).x} ${arena.at(2, 4, 2).y} ${arena.at(2, 4, 2).z} minecraft:obsidian`);
    const on = arena.at(-3, 5, 0);
    await arena.cmd(`tp {bot} ${on.x + 0.5} ${on.y} ${on.z + 0.5}`);
    await eventually(() => arena.bot.entity.onGround && Math.abs(arena.bot.entity.position.y - on.y) < 0.1, "the bot on the bridge");
    const block = arena.at(0, 5, 0);
    await setBlock(block, "stone");
    const before = arena.bot.entity.position.clone();
    const result = await mine(arena.body.context(), block);
    assert.equal(result.mined.name, "stone");
    assert.equal(result.missedDrops, 1, JSON.stringify(result));
    assert.ok(arena.bot.entity.position.distanceTo(before) < 0.5, `stayed on the bridge: ${arena.bot.entity.position.minus(new Vec3(arena.origin.x, arena.origin.y, arena.origin.z))}`);
  });

  test("collecting a block the ground is made of takes it off the top, and leaves a way out on foot", async () => {
    await give("diamond_pickaxe");
    // g1 review: `collect("end_stone", 64)` dug the bot into a pit (and a pocket at the arrival
    // platform), where a fireball's cloud killed it. The trunk rule counted the end stone under a
    // block as height, so the deepest went first: 49 on a flat floor left the bot 3 down in a pit.
    await arena.cmd(`fill ${arena.at(-12, 0, -12).x} ${arena.at(-12, 0, -12).y} ${arena.at(-12, 0, -12).z} ${arena.at(12, 5, 12).x} ${arena.at(12, 5, 12).y} ${arena.at(12, 5, 12).z} minecraft:end_stone`);
    const top = arena.at(0, 6, 0);
    await arena.cmd(`tp {bot} ${top.x + 0.5} ${top.y} ${top.z + 0.5}`);
    await eventually(() => arena.bot.entity.onGround && Math.abs(arena.bot.entity.position.y - top.y) < 0.1, "the bot on the end stone");
    const result = await collect(arena.body.context(), "end_stone", 32, { maxDistance: 32 });
    assert.equal(result.mined, 32);
    let deep = 0;
    for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) for (let y = 0; y <= 3; y++) if (nameAt(arena.at(x, y, z)) === "air") deep += 1;
    assert.equal(deep, 0, "nothing dug more than two below the top");
    // On foot, a block up or down at a time, from where it ended to the ground it started on.
    const standable = (c: Vec3): boolean => nameAt(c) === "air" && nameAt(c.offset(0, 1, 0)) === "air" && nameAt(c.offset(0, -1, 0)) === "end_stone";
    const start = arena.bot.entity.position.floored();
    const seen = new Set([start.toString()]);
    let frontier = [start];
    let out = false;
    for (let step = 0; step < 40 && !out && frontier.length > 0; step++) {
      const next: Vec3[] = [];
      for (const c of frontier) {
        if (c.y === top.y) out = true;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const dy of [0, 1, -1]) {
          const n = c.offset(dx, dy, dz);
          if (!seen.has(n.toString()) && standable(n)) {
            seen.add(n.toString());
            next.push(n);
          }
        }
      }
      frontier = next;
    }
    assert.ok(out, `a walk out from ${arena.bot.entity.position.minus(new Vec3(arena.origin.x, arena.origin.y, arena.origin.z))}`);
  });

  test("mines several matching blocks, nearest first", async () => {
    // Natural trees stand just outside the platform, so the pattern is limited to what the test placed.
    const spots = [arena.at(3, 0, 0), arena.at(-4, 0, 3), arena.at(6, 0, -6)];
    await setBlock(spots[0], "oak_log");
    await setBlock(spots[1], "birch_log");
    await setBlock(spots[2], "oak_log");
    const result = await collect(arena.body.context(), "*_log", 3, { maxDistance: 9 });
    assert.equal(result.mined, 3);
    assert.deepEqual(result.collected, { oak_log: 2, birch_log: 1 });
    assert.deepEqual(spots.map(nameAt), ["air", "air", "air"]);
  });

  test("mines a log that leaves hide from every side, from where it stands", async () => {
    // Within arm's reach of the bot's eyes, but wrapped in leaves: no spot has a line of sight to it.
    const log = arena.at(2, 2, 0);
    await setBlock(log, "oak_log");
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      await setBlock({ x: log.x + dx, y: log.y + dy, z: log.z + dz }, "oak_leaves[persistent=true]");
    }
    const startedAt = Date.now();
    const result = await mine(arena.body.context(), log);
    assert.equal(result.mined.name, "oak_log");
    assert.ok(Date.now() - startedAt < 8000, `took ${Date.now() - startedAt} ms`);
  });

  test("takes logs it can reach before ones that hang high above the ground", async () => {
    // What is left of a trunk whose base is gone, six and seven blocks up (beyond reach from the
    // floor, five would not be), nearer than a whole tree.
    const high = [arena.at(2, 6, 0), arena.at(2, 7, 0)];
    for (const p of high) await setBlock(p, "oak_log");
    for (let dy = 0; dy < 3; dy++) await setBlock(arena.at(-7, dy, 0), "oak_log");
    const startedAt = Date.now();
    const result = await collect(arena.body.context(), "oak_log", 3, { maxDistance: 16 });
    const seconds = (Date.now() - startedAt) / 1000;
    const trunkLeft = [0, 1, 2].map((dy) => nameAt(arena.at(-7, dy, 0)));
    assert.equal(result.mined, 3);
    assert.ok(seconds < 20, `took ${seconds.toFixed(1)} s`);
    assert.ok(high.every((p) => nameAt(p) === "oak_log"), `the logs out of reach were left alone; high now ${high.map((p) => nameAt(p))}, trunk now ${trunkLeft}, ${JSON.stringify(result)}`);
    // Asked for more than it can reach, it says so instead of burning the time.
    const error = await expectActionError(mine(arena.body.context(), high[0]), "unreachable", /out of reach above the ground/);
    assert.ok(error);
  });

  test("counts a falling column right: blocks mined match the blocks gone", async () => {
    // Sand falls when the block under it is dug; the top of the column is then air for good.
    const column = [0, 1, 2, 3, 4].map((dy) => arena.at(3, dy, 0));
    for (const p of column) await setBlock(p, "sand");
    const result = await collect(arena.body.context(), "sand", 3, { maxDistance: 16 });
    await sleep(1500);
    const left = column.filter((p) => nameAt(p) === "sand").length;
    assert.equal(result.mined, 3, JSON.stringify(result));
    assert.equal(column.length - left, 3, `${left} sand left in the column; ${JSON.stringify(result)}`);
  });

  test("says how far it got when the blocks run out", async () => {
    await setBlock(arena.at(3, 0, 0), "oak_log");
    const error = await expectActionError(collect(arena.body.context(), "oak_log", 3, { maxDistance: 12 }), "not_found", /mined 1 of 3/);
    assert.equal(error.data.mined, 1);
    assert.deepEqual(error.data.collected, { oak_log: 1 });
  });
});

describe("place", () => {
  test("places a block at the exact position", async () => {
    await give("cobblestone", 4);
    const pos = arena.at(2, 0, 2);
    const result = await place(arena.body.context(), "cobblestone", pos);
    assert.deepEqual(result, { placed: { name: "cobblestone", position: pos } });
    assert.equal(nameAt(pos), "cobblestone");
    assert.equal(inventoryCount(arena.bot, "cobblestone"), 3);
  });

  test("reaches a floating position by building a pillar under it", async () => {
    await give("cobblestone", 8);
    const ctx = arena.body.context();
    const top = arena.at(3, 2, 0);
    await expectActionError(place(ctx, "cobblestone", top), "cannot_place", /nothing to place against/);

    await place(ctx, "cobblestone", arena.at(3, 0, 0));
    await place(ctx, "cobblestone", arena.at(3, 1, 0));
    await place(ctx, "cobblestone", top);
    assert.equal(nameAt(top), "cobblestone");
  });

  for (const [label, dy] of [["beside the block it stands on", 5], ["beside the block under that one", 4]] as const) {
    test(`on a tower's top, a block ${label} is placed leaning over the edge, and the tower stays whole`, async () => {
      await give("cobblestone", 32);
      await give("diamond_pickaxe");
      // g1 4e round 2 run 8: \`place\` at the side of the top block of a 19-high tower: its walk into
      // position dug the tower down under the bot, and the bot fell. Six high here.
      await arena.cmd(`fill ${arena.at(0, 0, 0).x} ${arena.at(0, 0, 0).y} ${arena.at(0, 0, 0).z} ${arena.at(0, 5, 0).x} ${arena.at(0, 5, 0).y} ${arena.at(0, 5, 0).z} minecraft:cobblestone`);
      const top = arena.at(0, 6, 0);
      await arena.cmd(`tp {bot} ${top.x + 0.6} ${top.y} ${top.z + 0.3}`);
      await eventually(() => arena.bot.entity.onGround && Math.abs(arena.bot.entity.position.y - top.y) < 0.1, "the bot on the tower");
      let lowest = arena.bot.entity.position.y;
      const timer = setInterval(() => {
        lowest = Math.min(lowest, arena.bot.entity.position.y);
      }, 25);
      try {
        const target = arena.at(-1, dy, 0);
        const result = await place(arena.body.context(), "cobblestone", target);
        assert.deepEqual(result.placed.position, target);
      } finally {
        clearInterval(timer);
      }
      for (let y = 0; y <= 5; y++) assert.equal(nameAt(arena.at(0, y, 0)), "cobblestone", `tower block ${y}`);
      assert.ok(lowest > top.y - 0.5, `stayed on top: lowest ${(lowest - arena.origin.y).toFixed(1)}`);
      assert.ok(Math.floor(arena.bot.entity.position.x) === top.x && Math.floor(arena.bot.entity.position.z) === top.z, `back on the middle: ${arena.bot.entity.position}`);
    });
  }

  test("steps aside when asked to place where it stands", async () => {
    await give("cobblestone", 2);
    const here = arena.at(0, 0, 0);
    await place(arena.body.context(), "cobblestone", here);
    assert.equal(nameAt(here), "cobblestone");
    const feet = arena.bot.entity.position.floored();
    assert.ok(feet.x !== here.x || feet.z !== here.z || feet.y > here.y, "bot is not inside the block");
  });

  test("places against a crafting table without opening it", async () => {
    await give("cobblestone", 1);
    const table = arena.at(2, 0, 0);
    await setBlock(table, "crafting_table");
    // The only block touching the position above the table is the table itself.
    const onTop = arena.at(2, 1, 0);
    await place(arena.body.context(), "cobblestone", onTop);
    assert.equal(nameAt(onTop), "cobblestone");
    assert.equal(arena.bot.currentWindow, null, "no crafting window was opened");
    assert.equal(arena.bot.getControlState("sneak"), false);
  });

  test("names an occupied position and a missing item", async () => {
    const ctx = arena.body.context();
    await expectActionError(place(ctx, "cobblestone", arena.at(2, 0, 2)), "missing_item");
    await give("cobblestone", 1);
    const error = await expectActionError(place(ctx, "cobblestone", arena.at(2, -1, 2)), "cannot_place", /occupied by stone/);
    assert.equal(error.data.occupiedBy, "stone");
  });
});

describe("craft", () => {
  test("crafts the chain from a log to a wooden pickaxe", async () => {
    await give("oak_log", 3);
    const ctx = arena.body.context();

    assert.deepEqual(await craft(ctx, "oak_planks", 12), { crafted: { name: "oak_planks", count: 12 }, usedTable: false });
    assert.equal(inventoryCount(arena.bot, "oak_log"), 0);
    assert.deepEqual((await craft(ctx, "stick", 4)).crafted, { name: "stick", count: 4 });

    // A 3x3 recipe. 6s: with no table near, the body makes one of 4 planks it does not need for the
    // pickaxe, sets it down, crafts at it and takes it back; then with that one set down next to the bot.
    const own = await craft(ctx, "wooden_pickaxe");
    assert.deepEqual(own.crafted, { name: "wooden_pickaxe", count: 1 });
    assert.equal(own.usedTable, true);
    assert.match(own.table ?? "", /^no crafting table near: made one of 4 oak_planks and set it down at \(-?\d+, -?\d+, -?\d+\), crafted 1 wooden_pickaxe at it, and took it back$/);
    assert.deepEqual(observe(arena.bot).inventory, { oak_planks: 3, stick: 2, wooden_pickaxe: 1, crafting_table: 1 });
    assert.equal(arena.bot.findBlock({ matching: arena.bot.registry.blocksByName.crafting_table.id, maxDistance: 8 }), null, "none left standing");
    await place(ctx, "crafting_table", arena.at(2, 0, 0));

    assert.deepEqual(await craft(ctx, "wooden_pickaxe"), { crafted: { name: "wooden_pickaxe", count: 1 }, usedTable: true });
    assert.deepEqual(observe(arena.bot).inventory, { wooden_pickaxe: 2 });
  });

  test("recovers ingredients that were left in the crafting grid", async () => {
    await give("oak_log", 2);
    // Strand the logs in the 2x2 grid, as a craft whose clicks were rejected would.
    const logSlot = arena.bot.inventory.slots.findIndex((s) => s?.name === "oak_log");
    await arena.bot.clickWindow(logSlot, 0, 0);
    await arena.bot.clickWindow(1, 0, 0);
    assert.equal(inventoryCount(arena.bot, "oak_log"), 0, "the logs sit in the grid, not in the inventory");

    const result = await craft(arena.body.context(), "oak_planks", 8);
    assert.equal(result.crafted.count, 8);
    assert.deepEqual(observe(arena.bot).inventory, { oak_planks: 8 });
  });

  test("adds up different wood types when one recipe cannot cover the count", async () => {
    // old2 (docs/phases/old2.md): the kit's crafting table, carried always since 19g (tableKit.ts, the owner's word of 2026-12-03);
    // with none carried the last 4 planks' worth stays for one, and these 4 planks would not become sticks.
    await give("crafting_table");
    await give("oak_planks", 2);
    await give("birch_planks", 2);
    const ctx = arena.body.context();
    const result = await craft(ctx, "stick", 8);
    assert.equal(result.crafted.count, 8);
    // Sticks are made from planks, not logs; the error names what one craft needs and that other woods work.
    await give("oak_log", 1);
    await expectActionError(craft(ctx, "stick", 4), "missing_ingredients", /2 \w+_planks \(have 0\); \d+ other variants work too/);
  });

  test("walks to a crafting table that stands further away", async () => {
    await setBlock(arena.at(-8, 0, -8), "crafting_table");
    await give("cobblestone", 3);
    await give("stick", 2);
    const result = await craft(arena.body.context(), "stone_pickaxe");
    assert.equal(result.usedTable, true);
    assert.equal(inventoryCount(arena.bot, "stone_pickaxe"), 1);
  });

  test("says what is missing, and what cannot be crafted at all", async () => {
    const ctx = arena.body.context();
    await give("stick", 1);
    const error = await expectActionError(craft(ctx, "stone_pickaxe"), "missing_ingredients", /2 stick \(have 1\)/);
    assert.match(error.message, /also needs a crafting table/);
    await expectActionError(craft(ctx, "cobblestone"), "no_recipe", /cannot be crafted/);
    await expectActionError(craft(ctx, "stone_pikaxe"), "invalid_argument");
  });
});

describe("smelt", () => {
  test("smelts ore in a nearby furnace and takes the result", async () => {
    await setBlock(arena.at(3, 0, 0), "furnace");
    // old2 (docs/phases/old2.md): the kit's crafting table (19g); with none carried 19g4 keeps the 4 planks from mc.smelt's fuel.
    await give("crafting_table");
    await give("raw_iron", 2);
    await give("oak_planks", 4);
    const result = await smelt(arena.body.context(), "raw_iron", 2);
    assert.deepEqual(result, { smelted: { iron_ingot: 2 }, fuelUsed: { name: "oak_planks", count: 2 } });
    assert.equal(inventoryCount(arena.bot, "raw_iron"), 0);
    assert.equal(inventoryCount(arena.bot, "oak_planks"), 2);
  });

  test("smelts again in a furnace that has cooked before", async () => {
    await setBlock(arena.at(3, 0, 0), "furnace");
    await give("raw_iron", 4);
    await give("oak_planks", 8);
    const ctx = arena.body.context();
    assert.deepEqual((await smelt(ctx, "raw_iron", 2)).smelted, { iron_ingot: 2 });
    // The second time the furnace's total cook time is unchanged, so the server does not send it again.
    assert.deepEqual((await smelt(ctx, "raw_iron", 2)).smelted, { iron_ingot: 2 });
    assert.equal(inventoryCount(arena.bot, "iron_ingot"), 4);
  });

  test("names a missing furnace, missing fuel and things that do not smelt", async () => {
    const ctx = arena.body.context();
    await give("raw_iron", 1);
    await expectActionError(smelt(ctx, "raw_iron"), "missing_item", /no fuel/);
    await give("coal", 1);
    await expectActionError(smelt(ctx, "raw_iron"), "needs_furnace");
    await expectActionError(smelt(ctx, "raw_gold"), "missing_item", /need 1 raw_gold/);

    await setBlock(arena.at(3, 0, 0), "furnace");
    await give("dirt", 1);
    await expectActionError(smelt(ctx, "dirt"), "failed", /cannot be smelted/);
    assert.equal(inventoryCount(arena.bot, "dirt"), 1, "the input is taken back");
    assert.equal(inventoryCount(arena.bot, "coal"), 1, "the fuel is taken back");
  });
});

describe("eat", () => {
  /** There is no command that sets the hunger bar, so drain it with the hunger effect. */
  async function makeHungry(atMost: number): Promise<void> {
    await arena.cmd("effect give {bot} minecraft:hunger 60 255 true");
    await eventually(() => arena.bot.food <= atMost, `food <= ${atMost}`, 20000);
    await arena.cmd("effect clear {bot}");
    await sleep(300);
  }

  test("eats the chosen food and reports the hunger bar", async () => {
    await give("bread", 2);
    const ctx = arena.body.context();
    await expectActionError(eat(ctx, "bread"), "failed", /not hungry/);

    await makeHungry(12);
    const before = arena.bot.food;
    const result = await eat(ctx, "bread");
    assert.equal(result.ate, "bread");
    assert.ok(result.food > before, `food ${before} -> ${result.food}`);
    assert.equal(inventoryCount(arena.bot, "bread"), 1);
  });

  test("picks safe food on its own and refuses when there is none", async () => {
    await makeHungry(14);
    const ctx = arena.body.context();
    await give("rotten_flesh", 1);
    await expectActionError(eat(ctx), "missing_item", /no safe food/);
    await give("cooked_beef", 1);
    assert.equal((await eat(ctx)).ate, "cooked_beef");
    await expectActionError(eat(ctx, "cobblestone"), "invalid_argument", /not food/);
  });
});

describe("attack", () => {
  test("kills an animal with the best weapon and collects the drop", async () => {
    await give("wooden_sword");
    await give("stone_sword");
    const spot = arena.at(5, 0, 2);
    await arena.cmd(`summon minecraft:pig ${spot.x} ${spot.y} ${spot.z} {NoAI:1b}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "pig" }).length === 1, "pig visible");

    const result = await attack(arena.body.context(), { name: "pig" });
    assert.equal(result.killed, "pig");
    assert.ok((result.collected.porkchop ?? 0) >= 1, JSON.stringify(result.collected));
    assert.equal(observe(arena.bot).heldItem, "stone_sword");
    assert.deepEqual(nearbyEntities(arena.bot, { name: "pig" }), []);
  });

  test("defeats a hostile mob that fights back", async () => {
    await give("iron_sword");
    await give("iron_chestplate");
    await equip(arena.body.context(), "iron_chestplate", "torso");
    const spot = arena.at(6, 0, 0);
    // Fire resistance keeps the zombie from burning up in daylight before the fight.
    await arena.cmd(`summon minecraft:zombie ${spot.x} ${spot.y} ${spot.z} {active_effects:[{id:"minecraft:fire_resistance",duration:2000,amplifier:0}]}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "zombie" }).length === 1, "zombie visible");

    const result = await attack(arena.body.context(), { name: "zombie" });
    assert.equal(result.killed, "zombie");
    assert.deepEqual(nearbyEntities(arena.bot, { name: "zombie" }), []);
    assert.ok(arena.bot.health > 0);
  });

  test("names a target that is not there", async () => {
    await expectActionError(attack(arena.body.context(), { name: "cow" }), "not_found", /no cow within 16/);
  });
});

describe("runProgram", () => {
  test("chains actions and reports value, logs and the situation afterwards", async () => {
    const log = arena.at(3, 0, 0);
    await setBlock(log, "oak_log");
    const result = await arena.body.runProgram(`
      const [found] = mc.findBlocks("oak_log", { maxDistance: 8 });
      log("log at", found.position);
      const mined = await mc.mine(found.position);
      const made = await mc.craft("oak_planks", 4);
      return { collected: mined.collected, planks: made.crafted.count };
    `);
    assert.equal(result.status, "ok", JSON.stringify(result.error));
    assert.deepEqual(result.value, { collected: { oak_log: 1 }, planks: 4 });
    assert.deepEqual(result.logs, [`log at {"x":${log.x},"y":${log.y},"z":${log.z}}`]);
    assert.deepEqual(result.observation.inventory, { oak_planks: 4 });
    assert.ok(result.durationMs > 0);
    assert.equal(arena.body.busy, false);
  });

  test("reports what happened to the bot while the program ran", async () => {
    setTimeout(() => void arena.cmd("damage {bot} 4"), 400);
    const result = await arena.body.runProgram(`await mc.wait(1500);`);
    assert.equal(result.status, "ok");
    const damage = result.events.filter((e) => e.type === "damage");
    assert.equal(damage.length, 1, JSON.stringify(result.events));
    assert.deepEqual(damage[0].type === "damage" && { amount: damage[0].amount, health: damage[0].health }, { amount: 4, health: 16 });
    // Natural regeneration may already have healed a little by the time the program ends.
    assert.ok(result.observation.health >= 16 && result.observation.health < 20, `health ${result.observation.health}`);
  });

  test("marks server messages as system lines", async () => {
    setTimeout(() => void arena.cmd(`tellraw {bot} "arena notice"`), 300);
    const result = await arena.body.runProgram(`await mc.wait(1200);`);
    const notice = result.events.find((e) => e.type === "chat" && e.message === "arena notice");
    assert.ok(notice && notice.type === "chat", JSON.stringify(result.events));
    assert.equal(notice.source, "system");
  });

  test("a failing action ends the program with its error and line", async () => {
    const air = arena.at(2, 3, 2);
    const result = await arena.body.runProgram(`log("start");\nawait mc.mine({ x: ${air.x}, y: ${air.y}, z: ${air.z} });\nlog("unreachable");`);
    assert.equal(result.status, "error");
    assert.equal(result.error?.code, "not_found");
    assert.equal(result.error?.line, 2);
    assert.deepEqual(result.logs, ["start"]);
    assert.equal(result.observation.dimension, "overworld");
  });

  test("interrupting stops the bot and names the reason; only one program runs at a time", async () => {
    const far = arena.at(9, 0, 9);
    const running = arena.body.runProgram(`await mc.goTo({ x: ${far.x}, y: ${far.y}, z: ${far.z} }, { range: 0 });`);
    await sleep(500);
    assert.equal(arena.body.busy, true);
    await assert.rejects(arena.body.runProgram(`return 1;`), /already running/);

    assert.equal(arena.body.interrupt("test interrupt"), true);
    const result = await running;
    assert.equal(result.status, "interrupted");
    assert.match(result.error?.message ?? "", /test interrupt/);
    const stoppedAt = arena.bot.entity.position.clone();
    await sleep(600);
    assert.ok(arena.bot.entity.position.distanceTo(stoppedAt) < 0.5, "bot stands still after the interrupt");
    assert.equal(arena.body.interrupt("nothing running"), false);
  });

  test("placeNearby puts a block on free ground within reach", async () => {
    await give("crafting_table");
    // old2 (docs/phases/old2.md): a crafting table the program places is taken back after its use since 19g (tableKit.ts placed,
    // crafting.ts placeKept; the owner's word of 2026-12-03: every placed table picked up again, the model's too), at the
    // program's end at the latest. So the block is read inside the program (a look leaves the table standing), and afterwards
    // it is carried again.
    const result = await arena.body.runProgram(`const r = await mc.placeNearby("crafting_table"); return { placed: r.placed, there: mc.blockAt(r.placed.position)?.name ?? null };`);
    assert.equal(result.status, "ok", JSON.stringify(result.error));
    const { placed, there } = result.value as { placed: { name: string; position: Vec3Like }; there: string | null };
    assert.equal(placed.name, "crafting_table");
    assert.equal(there, "crafting_table");
    assert.equal(placed.position.y, arena.origin.y);
    const station = result.events.flatMap((e) => (e.type === "reflex" && e.name === "station" ? [e.detail] : []));
    assert.ok(station.some((d) => /mc\.placeNearby put at .*took it back after its use/.test(d)), JSON.stringify(station));
    await eventually(() => nameAt(placed.position) === "air" && inventoryCount(arena.bot, "crafting_table") === 1, "the table taken back");
  });
});

describe("reflexes", () => {
  const reflexEvents = (cursor: number): Array<{ name: string; detail: string }> =>
    arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [{ name: e.name, detail: e.detail }] : []));
  const fireproofZombie = (pos: Vec3Like): Promise<string> =>
    arena.cmd(`summon minecraft:zombie ${pos.x} ${pos.y} ${pos.z} {active_effects:[{id:"minecraft:fire_resistance",duration:2000,amplifier:0}]}`);

  beforeEach(() => {
    arena.body.reflexes.start();
  });

  // The file's beforeEach rebuilds the arena before the next test; stop here so nothing reacts during that.
  const stop = (): void => arena.body.reflexes.stop();

  test("eats on its own when hungry", async () => {
    try {
      await give("bread", 3);
      const cursor = arena.body.events.cursor();
      await arena.cmd("effect give {bot} minecraft:hunger 60 255 true");
      await eventually(() => arena.bot.food <= 13, "hungry", 20000);
      await arena.cmd("effect clear {bot}");
      await eventually(() => reflexEvents(cursor).some((e) => e.name === "eat"), "eat reflex", 8000);
      assert.ok(inventoryCount(arena.bot, "bread") < 3);
      assert.match(reflexEvents(cursor)[0].detail, /ate bread/);
    } finally {
      stop();
    }
  });

  test("fights back while idle", async () => {
    try {
      await give("iron_sword");
      await give("iron_chestplate");
      await equip(arena.body.context(), "iron_chestplate", "torso");
      const cursor = arena.body.events.cursor();
      await fireproofZombie(arena.at(6, 0, 0));
      await eventually(() => reflexEvents(cursor).some((e) => e.name === "defend"), "defend reflex finished", 40000);
      assert.deepEqual(nearbyEntities(arena.bot, { name: "zombie" }), []);
      assert.ok(arena.bot.health > 0);
    } finally {
      stop();
    }
  });

  test("interrupts a running program when the bot is attacked", async () => {
    try {
      await give("iron_sword");
      await give("iron_chestplate");
      await equip(arena.body.context(), "iron_chestplate", "torso");
      await fireproofZombie(arena.at(5, 0, 0));
      const result = await arena.body.runProgram(`await mc.wait(60000);`);
      assert.equal(result.status, "interrupted");
      assert.match(result.error?.message ?? "", /reflex defend: .*zombie/);
      // A program started now must not fight the reflex for the controls: it waits until the fight is over.
      const next = await arena.body.runProgram(`return mc.nearbyEntities({ name: "zombie" }).length;`);
      assert.equal(next.value, 0, "the next program started only after the reflex had finished the zombie");
      await eventually(() => nearbyEntities(arena.bot, { name: "zombie" }).length === 0, "zombie defeated", 30000);
    } finally {
      stop();
    }
  });

  test("runs away from a hostile when health is low", async () => {
    try {
      await arena.cmd("damage {bot} 13");
      await eventually(() => arena.bot.health <= 8, "low health");
      const cursor = arena.body.events.cursor();
      // The zombie stands still (NoAI), so the distance the bot gains is the reflex's doing alone.
      const start = arena.at(-8, 0, 0);
      await arena.cmd(`summon minecraft:zombie ${start.x} ${start.y} ${start.z} {NoAI:1b,Silent:1b,active_effects:[{id:"minecraft:fire_resistance",duration:2000,amplifier:0}]}`);
      await arena.cmd(`tp {bot} ${start.x + 3.5} ${start.y} ${start.z + 0.5}`);
      await eventually(() => reflexEvents(cursor).some((e) => e.name === "flee"), "flee reflex finished", 20000);
      const detail = reflexEvents(cursor).find((e) => e.name === "flee")?.detail ?? "";
      assert.match(detail, /health \d+\/20 with zombie/);
      const zombie = nearbyEntities(arena.bot, { name: "zombie", maxDistance: 64 })[0];
      assert.ok(zombie && zombie.distance >= 12, `${detail}; zombie now ${zombie?.distance} blocks away`);
      assert.ok(arena.bot.health > 0, "survived");
    } finally {
      stop();
    }
  });

  test("without a weapon, runs from a zombie instead of fighting it with its fists", async () => {
    // Running away needs room: open the arena's walls and lay a wide floor around it for this test.
    const lo = arena.at(-30, -1, -30);
    const hi = arena.at(30, -1, 30);
    const zombies = `@e[type=minecraft:zombie,x=${lo.x},y=${lo.y - 5},z=${lo.z},dx=60,dy=20,dz=60]`;
    try {
      await arena.cmd(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:stone`);
      const wallLo = arena.at(-13, 0, -13);
      const wallHi = arena.at(13, 9, 13);
      await arena.cmd(`fill ${wallLo.x} ${wallLo.y} ${wallLo.z} ${wallHi.x} ${wallHi.y} ${wallHi.z} minecraft:air replace minecraft:barrier`);
      const cursor = arena.body.events.cursor();
      const z = arena.at(4, 0, 0);
      await arena.cmd(`summon minecraft:zombie ${z.x} ${z.y} ${z.z} {active_effects:[{id:"minecraft:fire_resistance",duration:2000,amplifier:0}]}`);
      await eventually(() => reflexEvents(cursor).length > 0, "a reflex acted", 25000);
      const first = reflexEvents(cursor)[0];
      assert.equal(first.name, "flee", JSON.stringify(reflexEvents(cursor)));
      assert.match(first.detail, /^no weapon and .*zombie/);
      assert.match(first.detail, /no hostile within 14 blocks any more/);
      assert.ok(arena.bot.health >= 16, `health ${arena.bot.health}; ${first.detail}`);
    } finally {
      stop();
      await arena.cmd(`kill ${zombies}`);
      await arena.cmd(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:air`);
    }
  });

  test("underground, an unarmed bot retreats the way it came instead of into passages it has not seen", async () => {
    // Solid stone with a roof: a passage from the open north part of the arena to a junction, an
    // unexplored corridor to the west, and zombies coming along a corridor from the east.
    const fill = (a: Vec3Like, b: Vec3Like, block: string) => arena.cmd(`fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} minecraft:${block}`);
    await fill(arena.at(-12, 0, -6), arena.at(12, 4, 12), "stone");
    await fill(arena.at(0, 0, -6), arena.at(0, 1, 2), "air");
    await fill(arena.at(-12, 0, 2), arena.at(-1, 1, 2), "air");
    await fill(arena.at(1, 0, 2), arena.at(8, 1, 2), "air");
    await eventually(() => nameAt(arena.at(-5, 0, 2)) === "air" && nameAt(arena.at(0, 0, -3)) === "air", "tunnels carved");
    const ctx = arena.body.context();
    // Walk in from the north: this is the way back.
    await goTo(ctx, arena.at(0, 0, -9), { range: 0 });
    await goTo(ctx, arena.at(0, 0, 2), { range: 0 });
    let minX = arena.bot.entity.position.x;
    const track = setInterval(() => {
      minX = Math.min(minX, arena.bot.entity.position.x);
    }, 100);
    try {
      const cursor = arena.body.events.cursor();
      for (const dx of [5, 7]) {
        const z = arena.at(dx, 0, 2);
        await arena.cmd(`summon minecraft:zombie ${z.x} ${z.y} ${z.z} {active_effects:[{id:"minecraft:fire_resistance",duration:2000,amplifier:0},{id:"minecraft:slowness",duration:2000,amplifier:1}]}`);
      }
      await eventually(() => reflexEvents(cursor).some((e) => e.name === "flee"), "flee reflex finished", 25000);
      const flights = JSON.stringify(reflexEvents(cursor));
      assert.ok(minX > arena.origin.x - 2.5, `it went into the unexplored corridor (x down to ${(minX - arena.origin.x).toFixed(1)}); ${flights}`);
      assert.ok(arena.bot.entity.position.z < arena.origin.z - 3, `it went back north (z now ${(arena.bot.entity.position.z - arena.origin.z).toFixed(1)}); ${flights}`);
      const flight = reflexEvents(cursor).find((e) => e.name === "flee");
      assert.match(flight?.detail ?? "", /back the way it came/, flights);
    } finally {
      clearInterval(track);
      stop();
    }
  });

  test("running out of air beats a fight: it surfaces before it drowns", async () => {
    try {
      await give("iron_sword");
      // Water five deep over the whole floor, air above; an invulnerable zombie keeps the defend reflex busy.
      const lo = arena.at(-12, 0, -12);
      const hi = arena.at(12, 4, 12);
      await arena.cmd(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:water`);
      const cursor = arena.body.events.cursor();
      const z = arena.at(2, 0, 0);
      await arena.cmd(`summon minecraft:zombie ${z.x} ${z.y} ${z.z} {NoAI:1b,Invulnerable:1b,Silent:1b}`);
      await eventually(() => arena.body.events.since(cursor).some((e) => e.type === "reflex" && e.name === "surface"), "surface reflex", 30000);
      const events = arena.body.events.since(cursor);
      assert.ok(!events.some((e) => e.type === "damage"), `no drowning damage: ${JSON.stringify(events.filter((e) => e.type !== "chat"))}`);
      const defend = events.find((e) => e.type === "reflex" && e.name === "defend");
      assert.ok(defend && defend.type === "reflex" && /running out of air/.test(defend.detail), JSON.stringify(defend));
    } finally {
      stop();
      await arena.cmd(`kill @e[type=minecraft:zombie,x=${arena.origin.x - 20},y=${arena.origin.y - 5},z=${arena.origin.z - 20},dx=40,dy=20,dz=40]`);
    }
  });

  test("under a ceiling, out of air, it swims back the way it came to where it last breathed", async () => {
    try {
      // A corridor two high, full of water, under stone, open to the air at its west end only.
      await arena.cmd(`fill ${arena.at(1, 0, -1).x} ${arena.origin.y} ${arena.at(1, 0, -1).z} ${arena.at(11, 0, 1).x} ${arena.origin.y + 2} ${arena.at(11, 0, 1).z} minecraft:stone`);
      await arena.cmd(`fill ${arena.at(1, 0, 0).x} ${arena.origin.y} ${arena.origin.z} ${arena.at(10, 0, 0).x} ${arena.origin.y + 1} ${arena.origin.z} minecraft:water`);
      await eventually(() => nameAt(arena.at(9, 1, 0)) === "water", "the flooded corridor");
      const cursor = arena.body.events.cursor();
      // In from the air, so the trail knows where the bot last breathed.
      await goTo(arena.body.context(), arena.at(9, 0, 0), { range: 1, timeoutMs: 30000 });
      const airs: string[] = [];
      const sampling = setInterval(() => airs.push(`${arena.bot.oxygenLevel}@${arena.bot.entity.position.x.toFixed(1)},${arena.bot.entity.position.y.toFixed(1)}`), 1000);
      try {
        await eventually(() => reflexEvents(cursor).some((e) => e.name === "surface"), `the surface reflex (air ${airs.join(" ")})`, 40000);
      } finally {
        clearInterval(sampling);
      }
      const surfaced = reflexEvents(cursor).find((e) => e.name === "surface");
      // 6i: the swim's plan to the nearest air comes first when it is quick; here that air is the corridor's open
      // west end, where it last breathed: the same way out as the way back, by either name. Out of the corridor,
      // in air, the air rising.
      assert.match(surfaced?.detail ?? "", /swam \d+ blocks (back the way it came|to the nearest air at)/, JSON.stringify(reflexEvents(cursor)));
      assert.ok(arena.bot.entity.position.x < arena.at(1, 0, 0).x + 0.5, `out at the corridor's open end: ${arena.bot.entity.position}`);
      assert.notEqual(nameAt(arena.bot.entity.position.offset(0, 1.62, 0)), "water", "the head is out of the water");
      await eventually(() => (arena.bot.oxygenLevel ?? 0) >= 15, "the air rising to 15", 5000);
      assert.ok(arena.bot.health > 0, "alive");
    } finally {
      stop();
    }
  });

  test("gets out of lava", async () => {
    try {
      const cursor = arena.body.events.cursor();
      const here = arena.at(0, 0, 0);
      await arena.cmd(`setblock ${here.x} ${here.y} ${here.z} minecraft:lava`);
      await eventually(() => reflexEvents(cursor).some((e) => e.name === "escape_lava"), "lava reflex finished", 15000);
      assert.notEqual(nameAt(arena.bot.entity.position), "lava");
      assert.ok(arena.bot.health > 0, "survived");
    } finally {
      stop();
      // Put the fire out before the next test starts.
      const p = arena.bot.entity.position.floored();
      await arena.cmd(`setblock ${p.x} ${p.y} ${p.z} minecraft:water`);
      await sleep(500);
    }
  });
});

describe("chests", () => {
  test("looks into a chest, deposits and withdraws, and says what is missing", async () => {
    const chest = arena.at(2, 0, 0);
    await setBlock(chest, "chest");
    await give("cobblestone", 20);
    await give("dirt", 7);
    const ctx = arena.body.context();

    const empty = await chestContents(ctx);
    assert.deepEqual(empty, { position: chest, block: "chest", items: {}, freeSlots: 27 });

    const stored = await deposit(ctx, { cobblestone: 12, dirt: "all" });
    assert.deepEqual(stored.deposited, { cobblestone: 12, dirt: 7 });
    assert.deepEqual(stored.chest.items, { cobblestone: 12, dirt: 7 });
    assert.deepEqual(observe(arena.bot).inventory, { cobblestone: 8 });

    const taken = await withdraw(ctx, { dirt: 3 }, { position: chest });
    assert.deepEqual(taken.withdrew, { dirt: 3 });
    assert.deepEqual(taken.chest.items, { cobblestone: 12, dirt: 4 });
    // The server agrees: a fresh look shows the same.
    assert.deepEqual((await chestContents(ctx, chest)).items, { cobblestone: 12, dirt: 4 });
    assert.deepEqual(observe(arena.bot).inventory, { cobblestone: 8, dirt: 3 });

    await expectActionError(deposit(ctx, { iron_ingot: 1 }), "missing_item", /carrying 0/);
    await expectActionError(withdraw(ctx, { cobblestone: 50 }), "missing_item", /has 12 cobblestone, wanted 50/);
    await expectActionError(deposit(ctx, { cobblestone: -1 }), "invalid_argument");
    await expectActionError(chestContents(ctx, arena.at(-3, 0, 0)), "not_found", /no chest at/);
  });

  test("names a missing chest", async () => {
    await expectActionError(chestContents(arena.body.context()), "not_found", /no chest within 16 blocks/);
  });

  // 25f2 (docs/phases/25f2.md, roomFood.ts depositFoodRefused, the owner's word): food never goes into a chest in the End run.
  test("25f2: in the End run a deposit that names food is refused before anything is moved; without the food, and outside the End run, it goes in", async () => {
    const chest = arena.at(2, 0, 0);
    await setBlock(chest, "chest");
    await give("cobblestone", 20);
    await give("cooked_beef", 10);
    await give("beef", 3);
    const ctx = arena.body.context();
    setEndRun(arena.bot, true);
    try {
      await expectActionError(deposit(ctx, { cobblestone: 12, cooked_beef: 5, beef: "all" }), "invalid_argument", /^cannot deposit cooked_beef, beef: food never goes into a chest in the End run \(the owner's rule\): keep it carried; nothing was moved$/);
      assert.deepEqual((await chestContents(ctx, chest)).items, {}, "nothing moved");
      assert.deepEqual(observe(arena.bot).inventory, { cobblestone: 20, cooked_beef: 10, beef: 3 });
      const stone = await deposit(ctx, { cobblestone: 12 });
      assert.deepEqual(stone.deposited, { cobblestone: 12 });
    } finally {
      setEndRun(arena.bot, false);
    }
    const food = await deposit(ctx, { cooked_beef: 5 }, { position: chest });
    assert.deepEqual(food.deposited, { cooked_beef: 5 });
    assert.deepEqual(food.chest.items, { cobblestone: 12, cooked_beef: 5 });
    assert.deepEqual(observe(arena.bot).inventory, { cobblestone: 8, cooked_beef: 5, beef: 3 });
  });
});

describe("sleep", () => {
  const bed = (): Promise<void> =>
    arena
      .cmd(`setblock ${arena.at(2, 0, 0).x} ${arena.origin.y} ${arena.origin.z} minecraft:red_bed[facing=east,part=foot]`)
      .then(() => arena.cmd(`setblock ${arena.at(3, 0, 0).x} ${arena.origin.y} ${arena.origin.z} minecraft:red_bed[facing=east,part=head]`))
      // Both halves at the client: mineflayer refuses "only half bed" when the head comes late.
      .then(() => eventually(() => nameAt(arena.at(2, 0, 0)) === "red_bed" && nameAt(arena.at(3, 0, 0)) === "red_bed", "bed placed"));

  test("sleeps through the night and wakes in the morning", async () => {
    await bed();
    await arena.cmd("time set 14000");
    await eventually(() => arena.bot.time.timeOfDay >= 13000, "night");
    const result = await sleepInBed(arena.body.context());
    assert.deepEqual(result.bed, arena.at(2, 0, 0));
    assert.equal(result.spawnSet, true);
    assert.equal(result.nightSkipped, true, JSON.stringify(result));
    assert.ok(result.time < 12542, `time ${result.time}`);
    assert.equal(arena.bot.isSleeping, false);
  });

  test("refuses in the day, with monsters near, and without a bed", async () => {
    const ctx = arena.body.context();
    await expectActionError(sleepInBed(ctx), "not_found", /no bed within 16 blocks/);
    await bed();
    await expectActionError(sleepInBed(ctx), "cannot_sleep", /only works at night/);
    await arena.cmd("time set 14000");
    await eventually(() => arena.bot.time.timeOfDay >= 13000, "night");
    const z = arena.at(-3, 0, 0);
    await arena.cmd(`summon minecraft:zombie ${z.x} ${z.y} ${z.z} {NoAI:1b,Silent:1b}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "zombie" }).length === 1, "zombie there");
    await expectActionError(sleepInBed(ctx), "cannot_sleep", /monsters are near the bed: zombie/);
  });
});

describe("digDown", () => {
  /** A solid block of stone to dig into; the bot stands on top of it. */
  async function mound(): Promise<void> {
    const lo = arena.at(-6, 0, -6);
    const hi = arena.at(6, 6, 6);
    await arena.cmd(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:stone`);
    const top = arena.at(0, 7, 0);
    await arena.cmd(`tp {bot} ${top.x + 0.5} ${top.y} ${top.z + 0.5}`);
    await eventually(() => Math.abs(arena.bot.entity.position.y - top.y) < 0.1 && arena.bot.entity.onGround, "on top of the mound");
    await give("iron_pickaxe");
  }

  test("digs a staircase down to the target level", async () => {
    await mound();
    const result = await digDown(arena.body.context(), arena.origin.y + 2, { direction: "east" });
    assert.equal(result.reached, true, JSON.stringify(result));
    assert.equal(result.steps, 5);
    assert.equal(result.direction, "east");
    assert.equal(Math.floor(arena.bot.entity.position.y), arena.origin.y + 2);
    assert.equal(Math.floor(arena.bot.entity.position.x), arena.origin.x + 5);
    assert.ok((result.dug.stone ?? 0) >= 10, JSON.stringify(result.dug));
    // Every step is open above, so the way back up is a walkable staircase.
    for (let k = 1; k <= 5; k++) {
      assert.equal(nameAt(arena.at(k, 7 - k, 0)), "air", `step ${k}`);
      assert.equal(nameAt(arena.at(k, 8 - k, 0)), "air", `head room at step ${k}`);
    }
    assert.ok(inventoryCount(arena.bot, "cobblestone") > 0, "drops were picked up on the way");
  });

  test("from the top of a tower it digs nothing: a staircase is dug into the ground, and from up there every step is over the air", async () => {
    await give("diamond_pickaxe");
    await give("cobblestone", 16);
    // g1 review `R373` run 2: `digDown(60)` on a tower's top at 83, and the bot "fell from a
    // high place" 4 s later. Here a tower twelve high on the arena's roof (barrier at 9); it is
    // taken down after the test. Before 4f digDown went on from there, laying floors in the air
    // and dropping three at a time.
    await arena.cmd(`fill ${arena.at(0, 10, 0).x} ${arena.at(0, 10, 0).y} ${arena.at(0, 10, 0).z} ${arena.at(0, 21, 0).x} ${arena.at(0, 21, 0).y} ${arena.at(0, 21, 0).z} minecraft:cobblestone`);
    const top = arena.at(0, 22, 0);
    await arena.cmd(`tp {bot} ${top.x + 0.5} ${top.y} ${top.z + 0.5}`);
    await eventually(() => arena.bot.entity.onGround && Math.abs(arena.bot.entity.position.y - top.y) < 0.1, "the bot on the tower");
    let lowest = arena.bot.entity.position.y;
    const timer = setInterval(() => {
      lowest = Math.min(lowest, arena.bot.entity.position.y);
    }, 25);
    try {
      await expectActionError(digDown(arena.body.context(), arena.origin.y + 10, { maxSteps: 10 }), "cannot_dig", /stands on a perch.*come down first/);
      await sleep(300);
      assert.ok(lowest > top.y - 0.5, `stayed on the tower: lowest ${(lowest - arena.origin.y).toFixed(1)}`);
      assert.equal(nameAt(arena.at(0, 21, 0)), "cobblestone", "the tower's top is still there");
    } finally {
      clearInterval(timer);
      const lo = arena.at(-6, 10, -6);
      const hi = arena.at(6, 30, 6);
      await arena.cmd(`execute in minecraft:overworld run tp {bot} ${arena.origin.x + 0.5} ${arena.origin.y} ${arena.origin.z + 0.5}`);
      await arena.cmd(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:air`);
    }
  });

  test("turns away from lava and never digs next to it", async () => {
    await mound();
    // Enclosed in stone, next to the third step's lowest cell eastwards.
    const lava = arena.at(3, 4, 1);
    await setBlock(lava, "lava");
    const result = await digDown(arena.body.context(), arena.origin.y, { direction: "east" });
    assert.equal(result.reached, true, JSON.stringify(result));
    assert.notEqual(result.direction, "east", "it turned");
    assert.equal(nameAt(lava), "lava");
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      assert.notEqual(nameAt({ x: lava.x + dx, y: lava.y + dy, z: lava.z + dz }), "air", "nothing next to the lava was dug");
    }
  });

  test("seals a single water face with a carried block", async () => {
    await mound();
    await give("cobblestone", 8);
    // Water beside the second step. Sealing it from the staircase was a click through the step's
    // own blocks; a player stands where a face beside the water is in sight (4d), and the
    // staircase goes on from there.
    const water = arena.at(2, 5, 1);
    await setBlock(water, "water");
    const result = await digDown(arena.body.context(), arena.origin.y + 1, { direction: "east" });
    assert.equal(result.reached, true, JSON.stringify(result));
    assert.ok((result.fixes?.sealedWater ?? 0) >= 1, JSON.stringify(result.fixes));
    assert.equal(nameAt(water), "cobblestone");
  });

  test("lays a floor over a deep hole with a carried block", async () => {
    await mound();
    await give("cobblestone", 8);
    // A hole under the fourth step that reaches the arena's barrier floor. The floor is laid on a
    // face in sight: from the staircase, before the step is dug, none is (4d), so place walks to one.
    for (const dy of [2, 1, 0, -1]) await setBlock(arena.at(4, dy, 0), "air");
    const result = await digDown(arena.body.context(), arena.origin.y + 1, { direction: "east" });
    assert.equal(result.reached, true, JSON.stringify(result));
    assert.equal(result.direction, "east", "no need to turn");
    assert.ok((result.fixes?.floorsLaid ?? 0) >= 1, JSON.stringify(result.fixes));
    assert.equal(nameAt(arena.at(4, 2, 0)), "cobblestone", "a floor was laid over the hole");
  });

  test("stops when every direction is blocked and says what each one showed", async () => {
    await mound();
    for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) await setBlock(arena.at(dx, 6, dz), "lava");
    const result = await digDown(arena.body.context(), arena.origin.y + 2);
    assert.equal(result.reached, false);
    assert.equal(result.steps, 0);
    assert.deepEqual(result.tried?.map((t) => t.direction).sort(), ["east", "north", "south", "west"]);
    assert.ok(result.tried?.every((t) => /^lava at/.test(t.problem)), JSON.stringify(result.tried));
    assert.match(result.stoppedBecause ?? "", /^every direction is blocked here: /);
  });

  test("checks its arguments and needs a pickaxe", async () => {
    const ctx = arena.body.context();
    await expectActionError(digDown(ctx, arena.origin.y + 3), "invalid_argument", /not below the bot's feet/);
    await expectActionError(digDown(ctx, -70), "invalid_argument", /bedrock/);
    // A fractional target is rounded down; only a value that is no number at all is refused.
    await expectActionError(digDown(ctx, "deep" as unknown as number), "invalid_argument");
    // The first step goes through the stone floor, which drops nothing by hand.
    await expectActionError(digDown(ctx, arena.origin.y - 1, { direction: "east" }), "missing_tool");
  });
});

describe("lava and water", () => {
  test("mine refuses a block that lava touches unless allowed", async () => {
    const target = arena.at(2, 0, 0);
    await setBlock(target, "granite");
    // Lava in the floor under the block, enclosed by floor stone on every side.
    await setBlock(arena.at(2, -1, 0), "lava");
    await give("stone_pickaxe");
    const ctx = arena.body.context();
    const error = await expectActionError(mine(ctx, target), "lava_nearby", /touches lava at/);
    assert.deepEqual(error.data.lava, [arena.at(2, -1, 0)]);
    assert.equal(nameAt(target), "granite");
    const dug = await mine(ctx, target, { allowLava: true });
    assert.equal(dug.mined.name, "granite");
  });

  test("collect takes dry blocks before wet ones and skips blocks next to lava", async () => {
    await give("stone_pickaxe");
    const wet = arena.at(2, 0, 0);
    const lavaSide = arena.at(0, 0, 2);
    const dry = arena.at(-5, 0, 0);
    for (const p of [wet, lavaSide, dry]) await setBlock(p, "granite");
    // Water held in place by glass on top of the near block.
    const water = arena.at(2, 1, 0);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) await setBlock({ x: water.x + dx, y: water.y, z: water.z + dz }, "glass");
    await setBlock(water, "water");
    await setBlock(arena.at(0, -1, 2), "lava");

    const ctx = arena.body.context();
    const first = await collect(ctx, "granite", 1, { maxDistance: 16 });
    assert.equal(first.mined, 1);
    assert.equal(nameAt(dry), "air", "the dry block went first although it is the furthest");
    assert.equal(nameAt(wet), "granite");
    const second = await collect(ctx, "granite", 1, { maxDistance: 16 });
    assert.equal(second.mined, 1);
    // The water above flows into the hole, so the spot is water or air now, granite no more.
    assert.notEqual(nameAt(wet), "granite");
    assert.equal(nameAt(lavaSide), "granite", "the block next to lava is left alone");
    await expectActionError(collect(ctx, "granite", 1, { maxDistance: 16 }), "not_found", /1 skipped because lava touches them/);
  });
});

describe("helpers, placed blocks and death", () => {
  test("a program calls helpers, and placing a work block is reported", async () => {
    // old2 (docs/phases/old2.md): a furnace. A crafting table the program places is taken back after its use since 19g
    // (tableKit.ts placed, crafting.ts placeKept: "Memory hears of it only then", when one is left standing), so memory hears
    // of none; a furnace stays where the program put it and is reported as before.
    await give("furnace");
    const result = await arena.body.runProgram(`return await helpers.placeFurnace();`, {
      helpers: [{ name: "placeFurnace", code: `async () => (await mc.placeNearby("furnace")).placed` }]
    });
    assert.equal(result.status, "ok", JSON.stringify(result.error));
    const placed = result.events.find((e) => e.type === "placed");
    assert.ok(placed && placed.type === "placed", JSON.stringify(result.events));
    assert.equal(placed.block, "furnace");
    assert.deepEqual(placed.position, (result.value as { position: Vec3Like }).position);
    assert.equal(placed.dimension, "overworld");
  });

  test("a death interrupts the program, says what happened, and the next program sees the respawned bot", async () => {
    await give("cobblestone", 10);
    await give("iron_pickaxe");
    setTimeout(() => void arena.cmd("kill {bot}"), 1500);
    const result = await arena.body.runProgram(`await mc.wait(30000);`);
    assert.equal(result.status, "interrupted");
    assert.ok(result.death, JSON.stringify(result));
    assert.deepEqual(result.death.carried, { cobblestone: 10, iron_pickaxe: 1 });
    assert.equal(result.death.dimension, "overworld");
    assert.ok(result.death.respawnedAt, "the respawn is known when the result comes back");
    assert.match(result.error?.message ?? "", /the bot died at \(.*\) in overworld \(\w+ was killed\) and respawned at \(.*\)\. What it carried \(cobblestone 10, iron_pickaxe 1\) lies at/);
    assert.deepEqual(result.observation.inventory, {}, "the observation is taken after the respawn");
    const next = await arena.body.runProgram(`return mc.inventory();`);
    assert.deepEqual(next.value, {});
    const death = result.events.find((e) => e.type === "death");
    assert.ok(death && death.type === "death" && death.carried.iron_pickaxe === 1);
  });

  test("what the bot picked up the moment before a death is in what it carried (4m)", async () => {
    // 5e's d2 and d3: killed the moment the harness saw the second raw iron, the death said raw_iron 1.
    await give("cobblestone", 4);
    await sleep(1500);
    const cursor = arena.body.events.cursor();
    await arena.cmd("give {bot} minecraft:raw_iron 2");
    await eventually(() => inventoryCount(arena.bot, "raw_iron") === 2, "the raw iron");
    await arena.cmd("kill {bot}");
    await eventually(() => arena.body.events.since(cursor).some((e) => e.type === "respawn"), "the respawn", 15000);
    const death = arena.body.events.since(cursor).find((e) => e.type === "death");
    assert.ok(death && death.type === "death", "a death");
    assert.deepEqual(death.carried, { cobblestone: 4, raw_iron: 2 });
  });

  test("after a death in lava the program's error says what it carried burned, not that it lies there (4m)", async () => {
    await give("cobblestone", 3);
    // In lava itself (5i's rule, one rule since 5j: things burn in the lava, a death by its hurt
    // outside it leaves them lying): a /damage of the lava type alone, the bot on dry ground, now
    // says they lie there, as the game leaves them.
    setTimeout(() => {
      const feet = arena.at(0, 0, 0);
      void arena.cmd(`setblock ${feet.x} ${feet.y} ${feet.z} minecraft:lava`).then(() => new Promise((r) => setTimeout(r, 600))).then(() => arena.cmd("damage {bot} 1000 minecraft:lava"));
    }, 1500);
    const result = await arena.body.runProgram(`await mc.wait(30000);`);
    assert.equal(result.status, "interrupted");
    assert.match(result.error?.message ?? "", /the bot died at \(.*\) in overworld \(\w+ tried to swim in lava\) and respawned at \(.*\)\. What it carried \(cobblestone 3\) burned in the lava at \(.*\): gone\./);
    assert.equal(result.death?.message?.endsWith("tried to swim in lava"), true, JSON.stringify(result.death));
  });
});

describe("what a player can reach", () => {
  /** Bedrock all round the bot's feet and head and over it: it can neither walk off nor dig out. */
  const shutIn = async (feet: Vec3Like): Promise<void> => {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      await arena.cmd(`execute in minecraft:overworld run fill ${feet.x + dx} ${feet.y} ${feet.z + dz} ${feet.x + dx} ${feet.y + 1} ${feet.z + dz} minecraft:bedrock`);
    }
    await arena.cmd(`execute in minecraft:overworld run setblock ${feet.x} ${feet.y + 2} ${feet.z} minecraft:bedrock`);
  };
  const standAt = async (feet: Vec3Like): Promise<void> => {
    await arena.cmd(`execute in minecraft:overworld run tp {bot} ${feet.x + 0.5} ${feet.y} ${feet.z + 0.5}`);
    await eventually(() => arena.bot.entity.onGround && Math.abs(arena.bot.entity.position.y - feet.y) < 0.1, "the bot in place");
  };

  test("placing against the underside of the block the bot stands on is refused, at the lowest level and by place", async () => {
    await give("cobblestone", 4);
    // A block with air under it (the bot's bridge), more below that: from above, the cell under
    // the bridge block can only be clicked on the underside of the block under the feet. Bedrock,
    // so that no way round (digging down to a face it could see) exists either.
    await arena.cmd(`execute in minecraft:overworld run fill ${arena.at(0, 0, 0).x} ${arena.at(0, 0, 0).y} ${arena.at(0, 0, 0).z} ${arena.at(0, 3, 0).x} ${arena.at(0, 3, 0).y} ${arena.at(0, 3, 0).z} minecraft:bedrock`);
    await setBlock(arena.at(0, 2, 0), "air");
    const feet = arena.at(0, 4, 0);
    await shutIn(feet);
    await standAt(feet);
    const under = arena.bot.blockAt(new Vec3(feet.x, feet.y - 1, feet.z));
    assert.ok(under, "the block under the feet");
    const item = arena.bot.inventory.items().find((i) => i.name === "cobblestone");
    if (item) await arena.bot.equip(item, "hand");
    await expectActionError(arena.bot.placeBlock(under, new Vec3(0, -1, 0)), "cannot_place", /underside faces away from the eyes/);
    await expectActionError(place(arena.body.context(), "cobblestone", arena.at(0, 2, 0)), "cannot_place", /no face to place cobblestone .* is in sight/);
    await sleep(500);
    assert.equal(nameAt(arena.at(0, 2, 0)), "air", "nothing placed under the bridge block");
  });

  test("digging a block behind another one is refused, and mine does not reach through", async () => {
    await give("diamond_pickaxe");
    const feet = arena.at(0, 0, 0);
    await shutIn(feet);
    // Stone two east, behind the bedrock wall: within reach, out of sight.
    const behind = arena.at(2, 0, 0);
    await setBlock(behind, "stone");
    await standAt(feet);
    const block = arena.bot.blockAt(new Vec3(behind.x, behind.y, behind.z));
    assert.ok(block, "the stone");
    await expectActionError(arena.bot.dig(block, true), "cannot_dig", /bedrock at .* is in the way/);
    await assert.rejects(mine(arena.body.context(), behind), (e: unknown) => e instanceof ActionError);
    assert.equal(nameAt(behind), "stone", "still there");
  });

  test("mine digs its way to a block it cannot see, as a player tunnels to an ore", async () => {
    await give("diamond_pickaxe");
    const feet = arena.at(0, 0, 0);
    await shutIn(feet);
    // East of the bot dirt instead of bedrock, and stone behind it: in reach, out of sight.
    await arena.cmd(`execute in minecraft:overworld run fill ${arena.at(1, 0, 0).x} ${arena.at(1, 0, 0).y} ${arena.at(1, 0, 0).z} ${arena.at(1, 1, 0).x} ${arena.at(1, 1, 0).y} ${arena.at(1, 1, 0).z} minecraft:dirt`);
    const ore = arena.at(2, 0, 0);
    await setBlock(ore, "stone");
    await standAt(feet);
    const result = await mine(arena.body.context(), ore);
    assert.equal(result.mined.name, "stone", JSON.stringify(result));
    assert.equal(nameAt(ore), "air");
    assert.ok(nameAt(arena.at(1, 0, 0)) === "air" || nameAt(arena.at(1, 1, 0)) === "air", "a block of the dirt in the way was dug");
  });

  test("a block at the edge of reach, 4.49 from the eyes to its nearest corner, is dug from where the bot stands", async () => {
    await give("diamond_pickaxe");
    const feet = arena.at(0, 0, 0);
    await standAt(feet);
    // Eyes at (0.5, 1.62, 0.5): the corner (4, 4, 2) of this block is 4.49 away, its faces' inner points more than 4.5.
    const far = arena.at(4, 4, 2);
    await setBlock(far, "stone");
    const before = arena.bot.entity.position.clone();
    // The drop is left where it falls: this is about where the dig happens from.
    const result = await mine(arena.body.context(), far, { pickUp: false });
    assert.equal(result.mined.name, "stone", JSON.stringify(result));
    assert.ok(arena.bot.entity.position.distanceTo(before) < 0.5, `dug from where it stood: ${arena.bot.entity.position}`);
  });

  test("opening a chest through a wall is refused", async () => {
    const feet = arena.at(0, 0, 0);
    await shutIn(feet);
    const chest = arena.at(2, 0, 0);
    await setBlock(chest, "chest");
    await standAt(feet);
    const block = arena.bot.blockAt(new Vec3(chest.x, chest.y, chest.z));
    assert.ok(block, "the chest");
    await expectActionError(arena.bot.openContainer(block), "cannot_use", /bedrock at .* is in the way/);
    await assert.rejects(chestContents(arena.body.context(), chest), (e: unknown) => e instanceof ActionError);
  });

  test("goTo across a gap bridges it from the edge, a block against the side of the one it stands on", async () => {
    await give("cobblestone", 16);
    // Two ledges three high with a two-wide gap between them.
    const fillStone = (a: Vec3Like, b: Vec3Like): Promise<string> => arena.cmd(`execute in minecraft:overworld run fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} minecraft:stone`);
    await fillStone(arena.at(-6, 0, -1), arena.at(-1, 2, 1));
    await fillStone(arena.at(2, 0, -1), arena.at(7, 2, 1));
    await standAt(arena.at(-3, 3, 0));
    const placed: string[] = [];
    const onPlaced = (_old: unknown, block: { name: string; position: Vec3Like }): void => {
      placed.push(`${block.name}@${block.position.x - arena.at(0, 0, 0).x},${block.position.y - arena.at(0, 0, 0).y}`);
    };
    (arena.bot as unknown as NodeJS.EventEmitter).on("blockPlaced", onPlaced);
    try {
      await goTo(arena.body.context(), arena.at(4, 3, 0), { range: 0 });
    } finally {
      (arena.bot as unknown as NodeJS.EventEmitter).removeListener("blockPlaced", onPlaced);
    }
    const p = arena.bot.entity.position;
    assert.ok(Math.abs(p.x - (arena.at(4, 3, 0).x + 0.5)) < 1 && Math.abs(p.y - arena.at(4, 3, 0).y) < 0.5, `arrived: ${p}; placed ${placed.join(" ")}`);
  });
});

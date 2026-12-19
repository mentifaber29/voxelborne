// w15: a trunk begun is felled whole (fellTree.ts), on a server: a birch of 13 logs as the village run's forest
// grew them, its lower seven in reach from the ground. mc.collect asked for 4 logs takes the whole trunk, steps up
// on blocks under the top and takes them back; with the knob off it leaves the trunk's rest hanging, as before.
// Needs a running server (npm run server:up); servers in the pool by MC_SERVER.
//   npx tsx tools/coordinator/lockrun.ts <server> fell -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/fellTree.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { fellKnobs } from "./fellTree";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const TRUNK = 13;

before(async () => {
  arena = await openArena("FellBot");
});
after(async () => {
  fellKnobs.on = true;
  fellKnobs.ground = true;
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});
beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

/**
 * A birch three blocks from the bot: its trunk through the arena's roof, a crown round its top. With `grown` a crown as
 * the game grows it (two layers five wide round the trunk under the top, two narrow ones over them).
 */
async function birch(trunk = TRUNK, grown = false): Promise<{ x: number; z: number; base: number; trunk: number }> {
  const foot = arena.at(3, 0, 0);
  // Over the roof nothing is rebuilt by the arena: what an earlier test left there goes first.
  await h.run(`fill ${foot.x - 2} ${foot.y + 10} ${foot.z - 2} ${foot.x + 2} ${foot.y + 16} ${foot.z + 2} minecraft:air`);
  for (let dy = 0; dy < trunk; dy++) await h.run(`setblock ${foot.x} ${foot.y + dy} ${foot.z} minecraft:birch_log`);
  const top = foot.y + trunk - 1;
  if (grown) await h.run(`fill ${foot.x - 2} ${top - 2} ${foot.z - 2} ${foot.x + 2} ${top - 1} ${foot.z + 2} minecraft:birch_leaves[persistent=true] replace minecraft:air`);
  await h.run(`fill ${foot.x - 1} ${grown ? top : top - 1} ${foot.z - 1} ${foot.x + 1} ${top + 1} ${foot.z + 1} minecraft:birch_leaves[persistent=true] replace minecraft:air`);
  await h.setBlock({ x: foot.x, y: top, z: foot.z }, "birch_log");
  await h.setBlock({ x: foot.x, y: foot.y, z: foot.z }, "birch_log");
  return { x: foot.x, z: foot.z, base: foot.y, trunk };
}

const logsLeft = (tree: { x: number; z: number; base: number; trunk: number }): number[] => Array.from({ length: tree.trunk }, (_, dy) => tree.base + dy).filter((y) => h.nameAt({ x: tree.x, y, z: tree.z }) === "birch_log");

test("collect of 4 birch logs fells the whole trunk of 13: up on blocks under the top, and down again with them", async (t) => {
  const tree = await birch();
  await h.give("stone_axe", 1);
  await h.give("dirt", 16);
  const cursor = arena.body.events.cursor();
  const out = await arena.body.runProgram(`return await mc.collect("birch_log", 4);`, { timeoutMs: 170_000 });
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  t.diagnostic(`${JSON.stringify(out).slice(0, 400)}; ${lines.join(" | ")}; logs left at ${JSON.stringify(logsLeft(tree))}; at y ${arena.bot.entity.position.y.toFixed(1)}`);
  assert.deepEqual(logsLeft(tree), [], "no log of the trunk is left hanging");
  assert.ok(inventoryCount(arena.bot, "birch_log") >= TRUNK - 5, `logs carried: ${inventoryCount(arena.bot, "birch_log")}`);
  // Dug out from under itself; one may lie beside the foot as an item still.
  assert.ok(inventoryCount(arena.bot, "dirt") >= 15, `the blocks it stepped up on are taken back: ${inventoryCount(arena.bot, "dirt")} of 16`);
  assert.ok(Math.abs(arena.bot.entity.position.y - tree.base) < 1.1, "back on the ground");
  assert.ok(lines.some((l) => /^tree: felled the trunk/.test(l)), "said to the program");
  for (let dy = 0; dy < TRUNK; dy++) assert.notEqual(h.nameAt({ x: tree.x, y: tree.base + dy, z: tree.z }), "dirt", "nothing of its own stays in the trunk's place");
});

test("with no block to climb on it steps up on the trunk's own logs and takes them back", async (t) => {
  const tree = await birch();
  await h.give("stone_axe", 1);
  const out = await arena.body.runProgram(`return await mc.collect("birch_log", 4);`, { timeoutMs: 170_000 });
  t.diagnostic(`${JSON.stringify(out).slice(0, 300)}; logs left at ${JSON.stringify(logsLeft(tree))}; carried ${inventoryCount(arena.bot, "birch_log")}`);
  assert.deepEqual(logsLeft(tree), []);
  // Some of the top logs' drops land on the crown's leaves, out of the pickup's way (9 to 11 of 13 arrived in four runs).
  assert.ok(inventoryCount(arena.bot, "birch_log") >= TRUNK - 5, `logs carried: ${inventoryCount(arena.bot, "birch_log")}`);
  assert.ok(Math.abs(arena.bot.entity.position.y - tree.base) < 1.1, "back on the ground");
});

test("the knob off: what the hand reaches from the ground, and the rest of the trunk left hanging (the line before w15)", async (t) => {
  fellKnobs.on = false;
  try {
    const tree = await birch();
    await h.give("stone_axe", 1);
    const out = await arena.body.runProgram(`try { return await mc.collect("birch_log", 12); } catch (e) { return String(e.message); }`, { timeoutMs: 170_000 });
    t.diagnostic(`${JSON.stringify(out).slice(0, 300)}; logs left at ${JSON.stringify(logsLeft(tree))}`);
    assert.ok(logsLeft(tree).length >= 4, `the trunk's top stays: ${JSON.stringify(logsLeft(tree))}`);
  } finally {
    fellKnobs.on = true;
  }
});

test("mc.mine of one log of the trunk takes the whole trunk too (the agents cut log by log as often as with collect)", async (t) => {
  const tree = await birch();
  await h.give("stone_axe", 1);
  await h.give("dirt", 16);
  // The third log from the ground: what stands under it goes as well.
  const out = await arena.body.runProgram(`return await mc.mine({ x: ${tree.x}, y: ${tree.base + 2}, z: ${tree.z} });`, { timeoutMs: 170_000 });
  t.diagnostic(`${JSON.stringify(out).slice(0, 300)}; logs left at ${JSON.stringify(logsLeft(tree))}; carried ${inventoryCount(arena.bot, "birch_log")}`);
  assert.deepEqual(logsLeft(tree), []);
  assert.ok(Math.abs(arena.bot.entity.position.y - tree.base) < 1.1, "back on the ground");
  for (let dy = 0; dy < TRUNK; dy++) assert.notEqual(h.nameAt({ x: tree.x, y: tree.base + dy, z: tree.z }), "dirt", "nothing of its own stays in the trunk's place");
});

test("trunk: false digs the one log and leaves the tree", async () => {
  const tree = await birch();
  await h.give("stone_axe", 1);
  await arena.body.runProgram(`return await mc.mine({ x: ${tree.x}, y: ${tree.base}, z: ${tree.z} }, { trunk: false });`, { timeoutMs: 60_000 });
  // The walk to the drop may dig a log beside the one asked for (head room); the trunk stays.
  assert.ok(logsLeft(tree).length >= TRUNK - 3, `logs left: ${logsLeft(tree).length}`);
});

test("what an earlier cut left hanging (the trunk's upper six, seven cells of air under them) is taken from under it", async (t) => {
  const tree = await birch();
  // Until the bot's own world shows them gone: collect counts a log it saw vanish as mined.
  for (let dy = 0; dy < 7; dy++) await h.setBlock({ x: tree.x, y: tree.base + dy, z: tree.z }, "air");
  await h.give("stone_axe", 1);
  await h.give("dirt", 16);
  const cursor = arena.body.events.cursor();
  const out = await arena.body.runProgram(`return await mc.collect("birch_log", 2);`, { timeoutMs: 170_000 });
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  t.diagnostic(`${JSON.stringify(out).slice(0, 300)}; ${lines.join(" | ")}; logs left at ${JSON.stringify(logsLeft(tree))}; dirt ${inventoryCount(arena.bot, "dirt")}`);
  assert.deepEqual(logsLeft(tree), [], "the floating rest of the tree is gone");
  assert.ok(Math.abs(arena.bot.entity.position.y - tree.base) < 1.1, "back on the ground");
  for (let dy = 0; dy < TRUNK; dy++) assert.notEqual(h.nameAt({ x: tree.x, y: tree.base + dy, z: tree.z }), "dirt", "nothing of its own stays");
});

/**
 * fell1: what the bot sets inside the arena while it fells `tree`: each block with how many of the trunk's lower seven logs
 * (what a player cuts from the ground) still stood then.
 */
function watchSets(tree: { x: number; z: number; base: number }): { early: string[]; all: string[]; stop(): void } {
  const o = arena.at(0, 0, 0);
  const early: string[] = [];
  const all: string[] = [];
  /** The trunk's lower seven that were dug (a step of its own logs set into one of their cells later is no log of the tree). */
  const dug = new Set<number>();
  const onUpdate = (old: { name: string } | null, now: { name: string; position: { x: number; y: number; z: number } } | null): void => {
    if (!now || Math.abs(now.position.x - o.x) > 12 || Math.abs(now.position.z - o.z) > 12 || now.position.y < tree.base) return;
    const dy = now.position.y - tree.base;
    if (old?.name === "birch_log" && now.name !== "birch_log" && now.position.x === tree.x && now.position.z === tree.z && dy < 7) dug.add(dy);
    if (old?.name === now.name || (now.name !== "dirt" && now.name !== "birch_log")) return;
    const lower = 7 - dug.size;
    const line = `${now.name} at (${now.position.x - tree.x}, ${now.position.y - tree.base}, ${now.position.z - tree.z}) from the trunk's foot, ${lower} of its lower seven logs standing`;
    all.push(line);
    if (lower > 0) early.push(line);
  };
  arena.bot.on("blockUpdate", onUpdate as never);
  return { early, all, stop: () => void arena.bot.removeListener("blockUpdate", onUpdate as never) };
}

test("fell1: by hand and with two dirt carried, a birch of twelve logs: its lower seven from the ground with no block set, the rest on the dirt and then on its own logs", async (t) => {
  // The run of 2026-12-07: two dirt, no axe. The walk to a log's drop built a tower of the dirt in the trunk's place
  // while every log was in reach from the ground, and with the dirt set the tall trunks' tops stayed ("no blocks to step up on").
  const tree = await birch(12, true);
  await h.give("dirt", 2);
  const sets = watchSets(tree);
  const cursor = arena.body.events.cursor();
  try {
    const out = await arena.body.runProgram(`return await mc.collect("birch_log", 4);`, { timeoutMs: 170_000 });
    const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
    t.diagnostic(`${JSON.stringify(out).slice(0, 200)}; ${lines.join(" | ")}; logs left at ${JSON.stringify(logsLeft(tree).map((y) => y - tree.base))}; set early: ${sets.early.join(", ") || "nothing"}; set in all: ${sets.all.length}; dirt ${inventoryCount(arena.bot, "dirt")}, logs ${inventoryCount(arena.bot, "birch_log")}`);
    assert.deepEqual(logsLeft(tree), [], "no log of the trunk is left hanging");
    assert.deepEqual(sets.early, [], "no block is set while a log a player reaches from the ground still stands");
    assert.ok(Math.abs(arena.bot.entity.position.y - tree.base) < 1.1, "back on the ground");
    for (let dy = 0; dy < 12; dy++) assert.equal(h.nameAt({ x: tree.x, y: tree.base + dy, z: tree.z }), "air", "nothing of its own stays in the trunk's place");
  } finally {
    sets.stop();
  }
});

test("fell1, the knob off (the line before): the same birch with two dirt: a block set for a log's drop early, or the trunk's top left", async (t) => {
  fellKnobs.ground = false;
  try {
    const tree = await birch(12, true);
    await h.give("dirt", 2);
    const sets = watchSets(tree);
    try {
      const out = await arena.body.runProgram(`return await mc.collect("birch_log", 4);`, { timeoutMs: 170_000 });
      t.diagnostic(`${JSON.stringify(out).slice(0, 200)}; logs left at ${JSON.stringify(logsLeft(tree).map((y) => y - tree.base))}; set early: ${sets.early.join(", ") || "nothing"}`);
      assert.ok(sets.early.length > 0 || logsLeft(tree).length > 0, "the line before fell1 sets its dirt early or leaves the top");
    } finally {
      sets.stop();
    }
  } finally {
    fellKnobs.ground = true;
  }
});

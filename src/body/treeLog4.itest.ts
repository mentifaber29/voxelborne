// site4 (treeLog.ts, docs/phases/site4.md), on a server: mc.collect takes a tree's logs and leaves a house's, says so when
// only a house's are left; a Nether fungus is a tree; a walk goes round a wall of planks instead of digging through it. Each
// with the knob off as the line before site4. Needs a test server (npm run test:file -- src/body/treeLog4.itest.ts).
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers } from "./testing/helpers";
import { treeLogKnobs } from "./treeLog";

let arena: Arena;
const h = arenaHelpers(() => arena);

before(async () => {
  arena = await openArena("TreeLogBot");
});
after(async () => {
  treeLogKnobs.collect = true;
  treeLogKnobs.walk = true;
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});
beforeEach(async () => {
  treeLogKnobs.collect = true;
  treeLogKnobs.walk = true;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

/** A trunk of `height` at (dx, dz) with a crown as the world grows one (leaves no hand set) round and over its top. */
async function tree(dx: number, dz: number, height: number, kind = "oak_log", crown = "oak_leaves[distance=1,persistent=false]"): Promise<{ x: number; z: number; y: number }> {
  const foot = arena.at(dx, 0, dz);
  for (let dy = 0; dy < height; dy++) await h.setBlock({ x: foot.x, y: foot.y + dy, z: foot.z }, kind);
  const top = foot.y + height - 1;
  await h.run(`fill ${foot.x - 1} ${top - 1} ${foot.z - 1} ${foot.x + 1} ${top + 1} ${foot.z + 1} minecraft:${crown} replace minecraft:air`);
  return { x: foot.x, z: foot.z, y: foot.y };
}

/** A little house: two posts of oak three high at (dx, dz -/+ 1), a wall of planks between them, a roof of planks over all. */
async function house(dx: number, dz: number): Promise<Array<{ x: number; y: number; z: number }>> {
  const o = arena.at(dx, 0, dz);
  const posts: Array<{ x: number; y: number; z: number }> = [];
  for (const side of [-1, 1]) for (let dy = 0; dy < 3; dy++) posts.push({ x: o.x, y: o.y + dy, z: o.z + side });
  for (const p of posts) await h.setBlock(p, "oak_log");
  await h.fill({ x: o.x, y: o.y, z: o.z }, { x: o.x, y: o.y + 2, z: o.z }, "oak_planks");
  await h.fill({ x: o.x - 1, y: o.y + 3, z: o.z - 2 }, { x: o.x + 1, y: o.y + 3, z: o.z + 2 }, "oak_planks");
  return posts;
}

const standing = (cells: Array<{ x: number; y: number; z: number }>, name: string): number => cells.filter((p) => h.nameAt(p) === name).length;

test("site4: mc.collect takes the tree's logs and leaves the house's; with only the house's left it says so", async (t) => {
  const posts = await house(5, 0);
  const oak = await tree(-5, 0, 5);
  await h.give("stone_axe", 1);
  const first = await arena.body.runProgram(`return await mc.collect("oak_log", 3);`, { timeoutMs: 120_000 });
  t.diagnostic(`first: ${JSON.stringify(first).slice(0, 300)}`);
  assert.equal(first.status, "ok");
  assert.equal(standing(posts, "oak_log"), posts.length, "every post of the house stands");
  assert.equal(standing(Array.from({ length: 5 }, (_, dy) => ({ x: oak.x, y: oak.y + dy, z: oak.z })), "oak_log"), 0, "the tree is felled");
  const second = await arena.body.runProgram(`return await mc.collect("oak_log", 4);`, { timeoutMs: 120_000 });
  t.diagnostic(`second: ${JSON.stringify(second).slice(0, 600)}`);
  assert.equal(second.status, "error");
  assert.match(JSON.stringify(second), /6 logs left out as a building's/);
  assert.equal(standing(posts, "oak_log"), posts.length, "and still every post stands");
});

test("site4: the knob off, mc.collect takes the house's posts (the line before site4)", async (t) => {
  treeLogKnobs.collect = false;
  const posts = await house(5, 0);
  await h.give("stone_axe", 1);
  const out = await arena.body.runProgram(`return await mc.collect("oak_log", 2);`, { timeoutMs: 120_000 });
  t.diagnostic(`${JSON.stringify(out).slice(0, 300)}; posts standing ${standing(posts, "oak_log")} of ${posts.length}`);
  assert.ok(standing(posts, "oak_log") < posts.length, "a post taken");
});

test("site4: a crimson and a warped fungus are trees: mc.collect takes their stems", async (t) => {
  const crimson = await tree(-5, -4, 5, "crimson_stem", "nether_wart_block");
  const warped = await tree(-5, 4, 5, "warped_stem", "warped_wart_block");
  await h.give("stone_axe", 1);
  const out = await arena.body.runProgram(`const a = await mc.collect("crimson_stem", 2); const b = await mc.collect("warped_stem", 2); return [a.mined, b.mined];`, { timeoutMs: 170_000 });
  t.diagnostic(`${JSON.stringify(out).slice(0, 400)}`);
  assert.equal(out.status, "ok");
  assert.ok(inventoryCount(arena.bot, "crimson_stem") >= 2, `crimson stems: ${inventoryCount(arena.bot, "crimson_stem")}`);
  assert.ok(inventoryCount(arena.bot, "warped_stem") >= 2, `warped stems: ${inventoryCount(arena.bot, "warped_stem")}`);
  assert.ok(crimson && warped);
});

/** A wall of planks three high across z = 3 from x -half to half; the arena's floor is -12..12, so 12 leaves no way round. */
async function plankWall(half: number): Promise<Array<{ x: number; y: number; z: number }>> {
  const lo = arena.at(-half, 0, 3);
  const hi = arena.at(half, 2, 3);
  await h.fill(lo, hi, "oak_planks");
  const cells: Array<{ x: number; y: number; z: number }> = [];
  for (let x = lo.x; x <= hi.x; x++) for (let y = lo.y; y <= hi.y; y++) cells.push({ x, y, z: lo.z });
  return cells;
}

async function walkBehind(half: number): Promise<{ status: string; left: number; of: number; text: string }> {
  const wall = await plankWall(half);
  await h.give("iron_axe", 1);
  const goal = arena.at(0, 0, 6);
  const out = await arena.body.runProgram(`await mc.equip("iron_axe"); return await mc.goTo({ x: ${goal.x}, y: ${goal.y}, z: ${goal.z} }, { range: 1 });`, { timeoutMs: 90_000 });
  return { status: out.status, left: standing(wall, "oak_planks"), of: wall.length, text: JSON.stringify(out).slice(0, 300) };
}

for (const on of [true, false]) {
  for (const half of [6, 11]) {
    test(`site4: a walk behind a wall of planks ${half * 2 + 1} wide, ${on ? "the knob on" : "the knob off (the line before site4)"}`, async (t) => {
      treeLogKnobs.walk = on;
      const r = await walkBehind(half);
      t.diagnostic(`${r.text}; planks left ${r.left} of ${r.of}`);
      assert.equal(r.status, "ok");
      if (on) assert.equal(r.left, r.of, "no plank of the wall dug: it goes round");
      // The line before site4 dug through the long wall (2 planks, both runs of 2026-12-10); the short one it went round too.
      if (!on && half === 11) assert.ok(r.left < r.of, "dug through");
    });
  }
}

test("site4: a wall of planks with no way round is dug through all the same: a cost, not a ban", async (t) => {
  const r = await walkBehind(12);
  t.diagnostic(`${r.text}; planks left ${r.left} of ${r.of}`);
  assert.equal(r.status, "ok");
  assert.ok(r.left < r.of, "dug through");
});

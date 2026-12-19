// Round 12n (z11k-s1, the line 60a725e, server 1, 17 min, "shot by Skeleton"): in the first night's flight, with 21 oak
// planks and 57 terracotta carried, the flight's walls said "no blocks to wall in with" (the walls counted the pillar's
// blocks only: 2 coarse dirt). The decisions: the walls' own list (wallBlocks.ts), the walk's and the pillar's lists as
// they were, the place (the fixture 12n-z11k-s1-badlands: where the flight found no way out the walls could not go up
// either, open water 7 deep), and the words when the health cannot come back (render.ts lowHealthLine, reflexes.ts
// noHealingWords).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { lowHealthLine } from "../brain/render";
import { PILLAR_BLOCKS } from "./pillar";
import { noHealingWords, reachableCells, wallPlanOf } from "./reflexes";
import { readSite } from "./testing/siteFixture";
import { siteBot, siteWorld } from "./testing/siteWorld";
import { walkScaffolding } from "./walkOn";
import { PLANK_WALLS, TERRACOTTA_WALLS, WALL_BLOCKS, carriedWallBlocks, wallBlockOf, wallBlocksIn } from "./wallBlocks";

/** z11k-s1's inventory in its last 90 s (the state lines of 1033 s to the death). */
const RUN_KIT: Array<{ name: string; count: number }> = [
  { name: "oak_planks", count: 21 },
  { name: "oak_door", count: 3 },
  { name: "red_terracotta", count: 9 },
  { name: "stick", count: 7 },
  { name: "orange_terracotta", count: 3 },
  { name: "sand", count: 1 },
  { name: "oak_log", count: 2 },
  { name: "wooden_sword", count: 1 },
  { name: "coarse_dirt", count: 2 },
  { name: "leaf_litter", count: 10 },
  { name: "leather", count: 1 },
  { name: "brown_terracotta", count: 1 },
  { name: "terracotta", count: 26 },
  { name: "light_gray_terracotta", count: 12 },
  { name: "white_terracotta", count: 6 }
];
const TERRACOTTA_CARRIED = 26 + 12 + 9 + 6 + 3 + 1;
/** The walls' least (reflexes.ts BUNKER_BLOCKS): four sides at the feet and the head, two of them a base short. */
const BUNKER_BLOCKS = 6;

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("prismarine-registry")("1.21.11") as {
  blocksByName: Record<string, { boundingBox: string } | undefined>;
  itemsByName: Record<string, unknown>;
  blockCollisionShapes: { blocks: Record<string, number | number[]>; shapes: Record<string, number[][]> };
};
/* eslint-enable @typescript-eslint/no-require-imports */

/** What falls in the game (the sands, gravel, concrete powder, anvils, the dragon egg, scaffolding, dripstone). */
const FALLING = /^(sand|red_sand|gravel|suspicious_sand|suspicious_gravel|anvil|chipped_anvil|damaged_anvil|dragon_egg|scaffolding|pointed_dripstone|[a-z_]+_concrete_powder)$/;

test("12n the walls' blocks: every one a whole cube in the game's collision that does not fall (the pillar's soul sand as before)", () => {
  for (const name of WALL_BLOCKS) {
    const block = registry.blocksByName[name];
    assert.ok(block, `${name} is a block`);
    assert.ok(registry.itemsByName[name], `${name} is an item`);
    assert.doesNotMatch(name, FALLING, `${name} falls`);
    if (name === "soul_sand") continue; // the pillar's list had it in the walls before 12n (7/8 high, still a wall two high)
    const ids = registry.blockCollisionShapes.blocks[name];
    const shapes = [...new Set(Array.isArray(ids) ? ids : [ids])].map((id) => JSON.stringify(registry.blockCollisionShapes.shapes[String(id)]));
    assert.deepEqual(shapes, [JSON.stringify([[0, 0, 0, 1, 1, 1]])], `${name}: a whole cube in every state`);
  }
  assert.equal(new Set(WALL_BLOCKS).size, WALL_BLOCKS.length, "each once");
  for (const name of ["mud", "sand", "red_sand", "gravel", "white_concrete_powder", "oak_log", "oak_slab", "cobblestone_wall", "glass", "obsidian", "crafting_table", "white_wool", "magma_block"]) {
    assert.ok(!WALL_BLOCKS.includes(name), `${name} is no wall block`);
  }
  assert.equal(TERRACOTTA_WALLS.length, 33, "terracotta, its 16 colours and the 16 glazed");
  assert.equal(PLANK_WALLS.length, 12, "the planks of every wood");
});

test("12n the walls' order: the pillar's blocks first as before, then terracotta, the other full blocks, the planks last", () => {
  assert.deepEqual(WALL_BLOCKS.slice(0, PILLAR_BLOCKS.length), PILLAR_BLOCKS, "a kit the walls served is walled in as before");
  const first = (pred: (n: string) => boolean): number => WALL_BLOCKS.findIndex(pred);
  const last = (pred: (n: string) => boolean): number => WALL_BLOCKS.length - 1 - [...WALL_BLOCKS].reverse().findIndex(pred);
  assert.ok(last((n) => n.endsWith("terracotta")) < first((n) => n === "sandstone"), "terracotta before the sandstones");
  assert.ok(last((n) => !n.endsWith("_planks")) < first((n) => n.endsWith("_planks")), "every plank after every other block");
  assert.deepEqual(WALL_BLOCKS.slice(-PLANK_WALLS.length), PLANK_WALLS);
});

test("12n a kit of the pillar's blocks only: the walls' count and block as on the line (walls7d's pool: 64 cobblestone)", () => {
  // The line: carriedBlocks counted PILLAR_BLOCKS, bunker took PILLAR_BLOCKS.find.
  const lineCount = (items: Array<{ name: string; count: number }>): number => items.filter((i) => PILLAR_BLOCKS.includes(i.name)).reduce((n, i) => n + i.count, 0);
  const lineBlock = (items: Array<{ name: string; count: number }>): string | null => PILLAR_BLOCKS.find((n) => items.some((i) => i.name === n)) ?? null;
  const kits: Array<Array<{ name: string; count: number }>> = [
    [{ name: "stone_sword", count: 1 }, { name: "cobblestone", count: 64 }, { name: "cooked_beef", count: 8 }],
    [{ name: "netherrack", count: 128 }, { name: "stone_sword", count: 1 }, { name: "cooked_porkchop", count: 6 }],
    [{ name: "dirt", count: 3 }, { name: "cobblestone", count: 2 }, { name: "gravel", count: 9 }, { name: "sand", count: 4 }],
    ...PILLAR_BLOCKS.map((name, i) => [{ name, count: 1 + (i % 7) }, { name: PILLAR_BLOCKS[(i + 5) % PILLAR_BLOCKS.length], count: 2 }])
  ];
  for (const kit of kits) {
    assert.equal(wallBlocksIn(kit), lineCount(kit), JSON.stringify(kit));
    assert.equal(wallBlockOf(kit), lineBlock(kit), JSON.stringify(kit));
  }
});

test("12n the walk's and the pillar's lists as they were: no planks, no terracotta", () => {
  for (const list of [PILLAR_BLOCKS, walkScaffolding()]) {
    assert.ok(!list.some((n) => n.endsWith("_planks")), "no planks: the bot makes its tools of them");
    assert.ok(!list.some((n) => n.includes("terracotta")), "no terracotta");
  }
  assert.deepEqual(walkScaffolding(), PILLAR_BLOCKS.filter((n) => n !== "soul_sand" && n !== "nether_bricks"));
});

test("12n z11k-s1's kit: 80 blocks for the walls (2 before), the coarse dirt, then every terracotta, the planks last", () => {
  assert.equal(RUN_KIT.filter((i) => PILLAR_BLOCKS.includes(i.name)).reduce((n, i) => n + i.count, 0), 2, "the line's count: 2 coarse dirt, under the walls' 6");
  assert.equal(wallBlocksIn(RUN_KIT), 2 + TERRACOTTA_CARRIED + 21);
  assert.ok(wallBlocksIn(RUN_KIT) >= BUNKER_BLOCKS);
  // The walls take a block at a time, the first of the list carried: used up in this order.
  const kit = RUN_KIT.map((i) => ({ ...i }));
  const used: string[] = [];
  for (let n = 0; n < 200; n++) {
    const name = wallBlockOf(kit);
    if (!name) break;
    used.push(name);
    const item = kit.find((i) => i.name === name)!;
    item.count -= 1;
  }
  assert.equal(used.length, 80, "every wall block, nothing else (no sand, door, log, stick, leaf litter)");
  assert.deepEqual(used.slice(0, 2), ["coarse_dirt", "coarse_dirt"]);
  assert.ok(used.slice(2, 2 + TERRACOTTA_CARRIED).every((n) => n.endsWith("terracotta")), "then the 57 terracotta");
  assert.ok(used.slice(2 + TERRACOTTA_CARRIED).every((n) => n === "oak_planks"), "the 21 planks last");
  assert.ok(!used.includes("sand"));
  const fake = { inventory: { items: () => RUN_KIT } } as unknown as Bot;
  assert.equal(carriedWallBlocks(fake), 80);
  // 19g4 (tableKit.ts spend): the line's planks (the knob off); with it on and no table carried, the 4 are the table's (tableKit19g4.test.ts).
  assert.equal(wallBlockOf([{ name: "oak_planks", count: 4 }, { name: "sand", count: 30 }, { name: "gravel", count: 9 }], false), "oak_planks", "planks before nothing; sand and gravel never");
  assert.equal(wallBlockOf([{ name: "sand", count: 30 }, { name: "oak_log", count: 9 }]), null);
});

test("12n the place: where the flight found no way out (-16.3 s) open water 7 deep, nothing to place against; on the beaches the walls close", () => {
  const fixture = readSite("12n-z11k-s1-badlands");
  const world = siteWorld(fixture, (_x, y) => (y < 50 ? "minecraft:stone" : "minecraft:air"));
  const at = (x: number, y: number, z: number): { plan: ReturnType<typeof wallPlanOf>; cells: number; enclosed: boolean } => {
    const bot = siteBot(world, new Vec3(x, y, z)) as unknown as Bot & { entities: Record<number, unknown> };
    bot.entities = {};
    const lookup = (a: number, b: number, c: number): { name: string; boundingBox: string } | null => {
      const id = world.getBlockStateId(new Vec3(a, b, c));
      return id === undefined || id === null ? null : (bot.registry.blocksByStateId[id] as { name: string; boundingBox: string });
    };
    const feet = bot.entity.position.floored();
    const cells = reachableCells(lookup, { x: feet.x, y: feet.y, z: feet.z });
    return { plan: wallPlanOf(bot), cells: cells.length, enclosed: cells.enclosed };
  };
  // The flee_group of 1048.5 s: "no way out through the terrain (a pocket of 1 cells shut in all round)".
  const lake = at(11961.5, 62.1, -20465.5);
  assert.equal(lake.cells, 1);
  assert.ok(lake.enclosed, "a pocket of 1 cell, as the run's flight said");
  assert.equal(lake.plan.toFill, 0, "no cell round it to fill");
  assert.ok(!lake.plan.canClose);
  assert.ok(lake.plan.sides.every((s) => s.state === "open"));
  assert.match(lake.plan.why, /nothing to place against \(water\)/);
  for (let y = 56; y <= 62; y++) assert.equal(world.getBlock(new Vec3(11961, y, -20466))?.name, "water", `water at y ${y}`);
  // Where the zombie met it (1062.8 s), the lake's edge: a way out along the beach, the water side nothing to place against.
  const edge = at(11942.6, 62, -20480.3);
  assert.ok(!edge.enclosed);
  assert.ok(!edge.plan.canClose);
  // The beach beside it and the east shore it left from: the walls close (7 to place).
  for (const [x, y, z] of [[11940.5, 63, -20480.5], [11975.5, 64, -20474.5]]) {
    const shore = at(x, y, z);
    assert.ok(!shore.enclosed, "a way out");
    assert.ok(shore.plan.canClose, `the walls close at (${x}, ${y}, ${z})`);
    assert.ok(shore.plan.toFill >= BUNKER_BLOCKS && shore.plan.toFill <= 8);
  }
});

test("12n the words: no 'mc.wait until health is above 14' when nothing heals (the bar under 18, nothing to eat)", () => {
  const zombie = { id: 1, name: "zombie", kind: "hostile", distance: 5.2, position: { x: 0, y: 0, z: 0 } } as never;
  const inventory = Object.fromEntries(RUN_KIT.map((i) => [i.name, i.count]));
  const starving = lowHealthLine({ health: 7, food: 17, entities: [zombie], inventory });
  assert.match(starving, /^LOW HEALTH 7\/20 with zombie 5\.2m away: do not start a fight now/);
  assert.match(starving, /a wait heals nothing now \(NO FOOD below\)/);
  assert.doesNotMatch(starving, /mc\.wait until health is above 14/);
  assert.match(lowHealthLine({ health: 7, food: 18, entities: [zombie], inventory }), /eat, and mc\.wait until health is above 14/, "at 18 the body heals by itself");
  assert.match(lowHealthLine({ health: 7, food: 17, entities: [zombie], inventory: { ...inventory, bread: 2 } }), /eat, and mc\.wait until health is above 14/, "food carried");
  assert.match(lowHealthLine({ health: 7, food: 17, entities: [zombie] }), /eat, and mc\.wait until health is above 14/, "no inventory given: as before");
  assert.equal(noHealingWords({ food: 17, health: 7 }, null), "; no healing: the hunger bar 17/20 is under 18 and nothing is carried to eat");
  assert.equal(noHealingWords({ food: 18, health: 7 }, null), "");
  assert.equal(noHealingWords({ food: 17, health: 7 }, "bread"), "");
  assert.equal(noHealingWords({ food: 10, health: 20 }, null), "", "nothing to heal");
});

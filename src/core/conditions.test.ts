import assert from "node:assert/strict";
import { test } from "node:test";
import { advancementsIn, evaluate, matchesName } from "./conditions";
import { countInventory, normalizeDimension, type WorldState } from "./worldState";

function state(overrides: Partial<WorldState> = {}): WorldState {
  return {
    position: { x: 0, y: 64, z: 0 },
    dimension: "overworld",
    health: 20,
    food: 20,
    inventory: {},
    blockAt: () => null,
    ...overrides
  };
}

test("matchesName: exact names do not match as substrings", () => {
  assert.equal(matchesName("oak_log", "oak_log"), true);
  assert.equal(matchesName("log", "oak_log"), false);
});

test("matchesName: wildcard", () => {
  assert.equal(matchesName("*_log", "oak_log"), true);
  assert.equal(matchesName("*_log", "oak_planks"), false);
  assert.equal(matchesName("*pickaxe", "stone_pickaxe"), true);
  // A dot in the pattern is literal, not "any character".
  assert.equal(matchesName("a.c*", "abcd"), false);
});

test("inventory sums every matching item", () => {
  const s = state({ inventory: { oak_log: 2, birch_log: 1, dirt: 30 } });
  assert.deepEqual(evaluate({ type: "inventory", item: "*_log", min: 3 }, s), { ok: true, detail: "inventory *_log 3/3" });
  assert.equal(evaluate({ type: "inventory", item: "*_log", min: 4 }, s).ok, false);
  assert.equal(evaluate({ type: "inventory", item: "wooden_pickaxe", min: 1 }, s).ok, false);
});

test("blockAt: unloaded chunk is a failure, not a match", () => {
  const cond = { type: "blockAt", pos: { x: 1, y: 2, z: 3 }, block: "cobblestone" } as const;
  assert.equal(evaluate(cond, state()).ok, false);
  assert.equal(evaluate(cond, state({ blockAt: () => "cobblestone" })).ok, true);
  assert.equal(evaluate(cond, state({ blockAt: () => "air" })).ok, false);
});

test("near uses 3D distance", () => {
  const s = state({ position: { x: 3, y: 64, z: 4 } });
  assert.equal(evaluate({ type: "near", pos: { x: 0, y: 64, z: 0 }, range: 5 }, s).ok, true);
  assert.equal(evaluate({ type: "near", pos: { x: 0, y: 64, z: 0 }, range: 4.9 }, s).ok, false);
});

test("mount2: nearColumn is the distance on the map, at any height", () => {
  const s = state({ position: { x: 3, y: 90, z: 4 } });
  assert.deepEqual(evaluate({ type: "nearColumn", x: 0, z: 0, range: 5 }, s), { ok: true, detail: "5.0 from the column, want <= 5" });
  assert.equal(evaluate({ type: "nearColumn", x: 0, z: 0, range: 4.9 }, s).ok, false);
});

test("all / any combine results and keep every detail", () => {
  const s = state({ inventory: { stick: 2 }, dimension: "the_nether" });
  const hasSticks = { type: "inventory", item: "stick", min: 2 } as const;
  const inEnd = { type: "dimension", name: "the_end" } as const;
  assert.equal(evaluate({ type: "all", of: [hasSticks, inEnd] }, s).ok, false);
  const any = evaluate({ type: "any", of: [hasSticks, inEnd] }, s);
  assert.equal(any.ok, true);
  assert.match(any.detail, /stick 2\/2/);
  assert.match(any.detail, /the_nether/);
});

test("countInventory skips the crafting slots", () => {
  const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
  slots[0] = { name: "oak_planks", count: 4 }; // crafting output preview: not owned yet
  slots[1] = { name: "oak_log", count: 1 }; // crafting grid
  slots[36] = { name: "oak_log", count: 2 }; // hotbar
  slots[45] = { name: "shield", count: 1 }; // off-hand
  assert.deepEqual(countInventory(slots), { oak_log: 2, shield: 1 });
});

test("normalizeDimension strips the namespace", () => {
  assert.equal(normalizeDimension("minecraft:the_nether"), "the_nether");
  assert.equal(normalizeDimension("overworld"), "overworld");
});

test("blockNear: a matching block within the range, and nothing to check where the state cannot search", () => {
  const cond = { type: "blockNear" as const, block: "end_portal_frame", range: 16 };
  const near = state({ nearestBlock: (pattern, max) => (pattern === "end_portal_frame" && max >= 12 ? { name: "end_portal_frame", position: { x: 3, y: 30, z: 7 }, distance: 12 } : null) });
  const result = evaluate(cond, near);
  assert.equal(result.ok, true);
  assert.match(result.detail, /end_portal_frame at \(3,30,7\), 12 away/);
  assert.equal(evaluate({ ...cond, range: 8 }, near).ok, false);
  assert.equal(evaluate(cond, state()).ok, false, "a state without a block search never holds");
});

test("conditions read from the game: unknown is never met, a count and an advancement are", () => {
  const base = { position: { x: 0, y: 0, z: 0 }, dimension: "the_end", health: 20, food: 20, inventory: {}, blockAt: () => null };
  const crystals = { type: "endCrystals" as const, max: 0 };
  assert.equal(evaluate(crystals, base).ok, false);
  assert.match(evaluate(crystals, base).detail, /not known/);
  assert.equal(evaluate(crystals, { ...base, game: { endCrystals: null } }).ok, false);
  assert.equal(evaluate(crystals, { ...base, game: { endCrystals: 3 } }).ok, false);
  assert.equal(evaluate(crystals, { ...base, game: { endCrystals: 0 } }).ok, true);
  const dragon = { type: "advancement" as const, id: "minecraft:end/kill_dragon" };
  assert.equal(evaluate(dragon, { ...base, dimension: "overworld" }).ok, false);
  assert.equal(evaluate(dragon, { ...base, game: { advancements: { "minecraft:end/kill_dragon": false } } }).ok, false);
  assert.equal(evaluate(dragon, { ...base, game: { advancements: { "minecraft:end/kill_dragon": true } } }).ok, true);
});

test("chest: what the bot saw at its last look, with its age; never looked into fails", () => {
  const cond = { type: "chest", pos: { x: 5, y: 64, z: 2 }, item: "*_ingot", min: 8 } as const;
  assert.deepEqual(evaluate(cond, state()), { ok: false, detail: "chest at (5,64,2) not looked into yet (mc.chestContents shows it), want *_ingot 8" });
  const seen = (items: Record<string, number>, secondsAgo: number): Partial<WorldState> => ({
    containerSeen: (p) => (p.x === 5 && p.y === 64 && p.z === 2 ? { block: "chest", items, secondsAgo } : null)
  });
  assert.deepEqual(evaluate(cond, state(seen({ iron_ingot: 5, gold_ingot: 3 }, 400))), { ok: true, detail: "chest at (5,64,2) held *_ingot 8/8 when last looked into, 7 min ago" });
  assert.equal(evaluate(cond, state(seen({ iron_ingot: 5 }, 10))).detail, "chest at (5,64,2) held *_ingot 5/8 when last looked into, just now");
});

test("chestItems and lit are read from the server; unknown is not met", async () => {
  const { chestKey, litKey } = await import("./conditions");
  const pos = { x: 5, y: 64, z: 2 };
  const chest = { type: "chestItems", pos, item: "iron_ingot", min: 8 } as const;
  assert.equal(evaluate(chest, state()).ok, false);
  assert.match(evaluate(chest, state({ game: { chestItems: { [chestKey(pos, "iron_ingot")]: null } } })).detail, /not known/);
  assert.deepEqual(evaluate(chest, state({ game: { chestItems: { [chestKey(pos, "iron_ingot")]: 8 } } })), { ok: true, detail: "chest at (5,64,2) holds iron_ingot 8/8 (the server's count)" });
  // The bot's own look does not count for the harness's condition.
  assert.equal(evaluate(chest, state({ containerSeen: () => ({ block: "chest", items: { iron_ingot: 64 }, secondsAgo: 0 }) })).ok, false);

  const cells = [pos, { x: 6, y: 64, z: 2 }];
  const lit = { type: "lit", cells, min: 1 } as const;
  assert.match(evaluate(lit, state()).detail, /light at the 2 cells not known/);
  assert.deepEqual(evaluate(lit, state({ game: { lit: { [litKey(cells, 1)]: { lit: 1, total: 2 } } } })), { ok: false, detail: "light 1 or more at 1 of 2 cells (the server's light)" });
  assert.equal(evaluate(lit, state({ game: { lit: { [litKey(cells, 1)]: { lit: 2, total: 2 } } } })).ok, true);
});

test("advancementsIn: each advancement a condition asks for, once, through not, all and any", () => {
  const dragon = { type: "advancement", id: "minecraft:end/kill_dragon" } as const;
  assert.deepEqual(advancementsIn(dragon), ["minecraft:end/kill_dragon"]);
  assert.deepEqual(
    advancementsIn({ type: "all", of: [dragon, { type: "any", of: [dragon, { type: "not", of: { type: "advancement", id: "minecraft:story/mine_stone" } }] }, { type: "dimension", name: "overworld" }] }),
    ["minecraft:end/kill_dragon", "minecraft:story/mine_stone"]
  );
  assert.deepEqual(advancementsIn({ type: "inventory", item: "blaze_rod", min: 7 }), []);
});

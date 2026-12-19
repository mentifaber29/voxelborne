import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { AVOIDED_BIOMES, SPAWN_RULES, chunksMissing, spawnCheckOn, spawnRulesOf, spawnVerdict, surveyColumns, surveyGround, surveyShares, surveySpawn, waitForSurveyGround } from "./spawnBiomes";

// biome2 (docs/phases/biome2.md): a whole run's spawn judged by the biomes round it.

test("biome2, biome3: the avoided biomes are the owner's five groups (biome3 added the badlands); snowy plains and the grove are not among them", () => {
  assert.deepEqual([...new Set(AVOIDED_BIOMES.values())].sort(), ["badlands", "desert", "ice", "jungle", "snowy_mountains"]);
  for (const name of ["frozen_ocean", "deep_frozen_ocean", "ice_spikes", "frozen_river", "snowy_slopes", "frozen_peaks", "jagged_peaks", "desert", "jungle", "sparse_jungle", "bamboo_jungle", "badlands", "eroded_badlands", "wooded_badlands"]) assert.ok(AVOIDED_BIOMES.has(name), name);
  for (const name of ["snowy_plains", "grove", "plains", "frozen_ocean_x"]) assert.ok(!AVOIDED_BIOMES.has(name), name);
});

test("biome2: surveyShares counts the known columns only, the avoided ones by group", () => {
  const s = surveyShares([...Array(6).fill("desert"), ...Array(2).fill("plains"), "river", "jungle", "", ""]);
  assert.equal(s.columns, 12);
  assert.equal(s.unknown, 2);
  assert.deepEqual(s.shares, { desert: 0.6, plains: 0.2, jungle: 0.1, river: 0.1 });
  assert.equal(s.avoided, 0.7);
  assert.deepEqual(s.groups, { desert: 0.6, jungle: 0.1 });
  assert.deepEqual(surveyShares([]), { columns: 0, unknown: 0, shares: {}, avoided: 0, groups: {} });
});

test("biome2: spawnVerdict: more than two in three avoided is a new world, but for the last try; the edge of a desert is played", () => {
  const known = (avoided: number) => ({ columns: 800, unknown: 0, avoided });
  assert.equal(spawnVerdict(known(0.9), 1, 5), "new_world");
  assert.equal(spawnVerdict(known(0.9), 4, 5), "new_world");
  assert.equal(spawnVerdict(known(0.9), 5, 5), "play_last");
  // A straight edge through the spawn, a forest on the other side: half.
  assert.equal(spawnVerdict(known(0.5), 1, 5), "play");
  assert.equal(spawnVerdict(known(2 / 3), 1, 5), "play");
  assert.equal(spawnVerdict(known(0.67), 1, 5), "new_world");
  // Too little known (chunks not loaded): nothing is judged.
  assert.equal(spawnVerdict({ columns: 800, unknown: 500, avoided: 1 }, 1, 5), "play");
  assert.equal(spawnVerdict({ columns: 0, unknown: 0, avoided: 0 }, 1, 5), "play");
});

test("biome2: surveyColumns: one column a cell of 4 by 4 (its middle) within the radius", () => {
  const cols = surveyColumns({ x: 0.5, y: 70, z: 0.5 }, SPAWN_RULES.radius);
  assert.ok(cols.length > 780 && cols.length < 830, `${cols.length}`);
  for (const c of cols) {
    assert.equal(((c.x % 4) + 4) % 4, 2);
    assert.equal(((c.z % 4) + 4) % 4, 2);
    assert.ok(Math.hypot(c.x - 0.5, c.z - 0.5) <= SPAWN_RULES.radius);
  }
  assert.equal(new Set(cols.map((c) => `${c.x},${c.z}`)).size, cols.length);
});

test("biome2: spawnCheckOn reads on and off; anything else is refused", () => {
  assert.equal(spawnCheckOn({}), false);
  assert.equal(spawnCheckOn({ EVAL_SPAWN_CHECK: "off" }), false);
  assert.equal(spawnCheckOn({ EVAL_SPAWN_CHECK: " ON " }), true);
  assert.throws(() => spawnCheckOn({ EVAL_SPAWN_CHECK: "yes" }), /must be "on" or "off"/);
});

/** A world of ground at y 70 whose cells west of x 16 are desert and the rest forest; the chunks east of x 60 not loaded. */
function fakeBot(): Bot {
  const states: Record<number, { name: string }> = {};
  return {
    registry: { blocksByName: { air: { id: 0, minStateId: 0, maxStateId: 0 }, cave_air: { id: 1, minStateId: 1, maxStateId: 1 } }, blocksByStateId: states, biomes: { 5: { name: "desert" }, 9: { name: "forest" } } },
    game: { minY: -64, height: 384 },
    world: {
      getColumnAt: (p: { x: number }) => (p.x < 60 ? {} : null),
      getBlockStateId: (p: { y: number }) => (p.y <= 70 ? 7 : 0),
      getBiome: (p: { x: number; y: number }) => (p.x < 16 ? 5 : 9)
    }
  } as unknown as Bot;
}

test("biome2: surveySpawn reads each column's top block's cell, by the client's data; a column not loaded is unknown", () => {
  const s = surveySpawn(fakeBot(), { x: 16, y: 71, z: 0 }, 64);
  assert.equal(s.radius, 64);
  assert.deepEqual(s.spawn, { x: 16, y: 71, z: 0 });
  assert.ok(s.unknown > 0 && s.unknown < s.columns * 0.2, `${s.unknown} of ${s.columns}`);
  // Half west of x 16, desert; half east, forest (the unloaded columns east of x 60 not counted).
  assert.ok(Math.abs((s.shares.desert ?? 0) - 0.55) < 0.06, JSON.stringify(s.shares));
  assert.equal(s.groups.desert, s.avoided);
  assert.equal(spawnVerdict(s, 1, 5), "play");
  const deep = surveySpawn(fakeBot(), { x: -60, y: 71, z: 0 }, 64);
  assert.ok(deep.avoided > 0.9, JSON.stringify(deep.shares));
  assert.equal(spawnVerdict(deep, 1, 5), "new_world");
});

test("biome2: the survey waits for its whole ground: the chunks of its columns not loaded are named, and the wait ends at its limit", async () => {
  const bot = fakeBot();
  const missing = chunksMissing(bot, { x: 16, y: 71, z: 0 }, 64);
  assert.deepEqual([...new Set(missing.map((c) => c.x))].sort((a, b) => a - b), [64], "the chunks whose corner lies at x 60 or more (the columns reach x 78)");
  assert.equal(await waitForSurveyGround(bot, { x: 16, y: 71, z: 0 }, 64, 0), missing.length);
  assert.equal(await waitForSurveyGround(bot, { x: -60, y: 71, z: 0 }, 64, 0), 0);
  const ground = surveyGround(bot, { x: -60, y: 71, z: 0 }, 64);
  assert.ok(ground.every((c) => c.y === 70 && c.biome === "desert"));
});

test("biome2: the measurement's knobs: BIOME2_AVOIDED_MOST and BIOME2_TRIES; anything else leaves the rules", () => {
  assert.deepEqual(spawnRulesOf({}), SPAWN_RULES);
  assert.deepEqual(spawnRulesOf({ BIOME2_AVOIDED_MOST: "-1", BIOME2_TRIES: "3" }), { ...SPAWN_RULES, avoidedMost: -1, tries: 3 });
  assert.deepEqual(spawnRulesOf({ BIOME2_AVOIDED_MOST: "many", BIOME2_TRIES: "0" }), SPAWN_RULES);
  // -1: every world is thrown away but the last, a plain one too.
  assert.equal(spawnVerdict({ columns: 800, unknown: 0, avoided: 0 }, 1, 3, spawnRulesOf({ BIOME2_AVOIDED_MOST: "-1" })), "new_world");
  assert.equal(spawnVerdict({ columns: 800, unknown: 0, avoided: 0 }, 3, 3, spawnRulesOf({ BIOME2_AVOIDED_MOST: "-1" })), "play_last");
});

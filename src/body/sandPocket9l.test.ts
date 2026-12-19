// Round 9l: the desert's bare night (sandPocket.ts pocketPlan, pocketLead; respawnNight.ts judgeEarlyPocket). z9c-s1 and
// z9f-s6 (e181d7a): a desert start with nothing; sand roofs no hole, the pillar was shot at, the flights were shot at. The
// ground there (9l's probe): sand 3 to 5 over sandstone; the badlands one red sand over terracotta. Server side:
// desertNight9l.itest.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NIGHT_SHELTERS, judgeEarlyPocket, type EarlyPocketState } from "./respawnNight";
import { FALLING, PLUG_BLOCKS, POCKET_DIG_MAX_MS, followRange, handMs, pocketLead, pocketPlan, shaftWalker, walkerWithin, type PocketBlock, type PocketLookup } from "./sandPocket";

type Vec = { x: number; y: number; z: number };

/** The game's blocks as the lookup has them: hardness, and whether the hand needs a tool for it (sandstone, terracotta, stone). */
const KINDS: Record<string, { hardness: number; tool: boolean }> = {
  sand: { hardness: 0.5, tool: false },
  red_sand: { hardness: 0.5, tool: false },
  gravel: { hardness: 0.6, tool: false },
  dirt: { hardness: 0.5, tool: false },
  grass_block: { hardness: 0.6, tool: false },
  sandstone: { hardness: 0.8, tool: true },
  terracotta: { hardness: 1.25, tool: true },
  orange_terracotta: { hardness: 1.25, tool: true },
  stone: { hardness: 1.5, tool: true },
  bedrock: { hardness: -1, tool: false }
};

function block(name: string): PocketBlock {
  if (name === "air" || name === "dead_bush") return { name, boundingBox: "empty" };
  if (name === "water") return { name, boundingBox: "empty", hardness: 100 };
  const k = KINDS[name];
  return { name, boundingBox: "block", hardness: k.hardness, harvestTools: k.tool ? { 1: true } : undefined };
}

/**
 * A world of columns: `layers` from the ground's top (y = 63) down, the same everywhere, with cells set by hand over it.
 * The bot stands at (0, 64, 0).
 */
function world(layers: string[], set: Record<string, string> = {}): PocketLookup {
  return (p: Vec) => {
    const key = `${p.x},${p.y},${p.z}`;
    if (key in set) return block(set[key]);
    if (p.y >= 64) return block("air");
    const depth = 63 - p.y;
    return block(depth < layers.length ? layers[depth] : "stone");
  };
}

const DESERT = ["sand", "sand", "sand", "sand", ...Array(8).fill("sandstone")];
const FEET = { x: 0, y: 64, z: 0 };

test("9l: the hand's dig times are the game's (sand 0.75 s, sandstone 4 s, terracotta 6.25 s, stone 7.5 s)", () => {
  assert.equal(handMs(block("sand")), 750);
  assert.equal(handMs(block("sandstone")), 4000);
  assert.equal(handMs(block("terracotta")), 6250);
  assert.equal(handMs(block("stone")), 7500);
  assert.equal(handMs(block("bedrock")), null);
  assert.ok(handMs(block("stone"))! > POCKET_DIG_MAX_MS, "stone is no layer the hand digs in time");
  assert.ok(FALLING.has("sand") && FALLING.has("red_sand") && FALLING.has("gravel"));
});

test("9l: the desert (z9c-s1's death place: sand 4 over sandstone), nothing carried: a pocket under the sandstone, blocks dug for the plug and the climb", () => {
  const plan = pocketPlan(world(DESERT), FEET, { carried: 0 });
  assert.ok(plan, "a pocket");
  assert.equal(plan.falling, 4);
  assert.equal(plan.layer, "sandstone");
  assert.equal(plan.layerTop, 59);
  // The shaft: 4 sand, 3 sandstone; the bot ends on its floor at 56 with its feet at 57 (the pocket's feet level).
  assert.deepEqual(plan.shaftDigs.map((d) => `${d.name}@${d.y}`), ["sand@63", "sand@62", "sand@61", "sand@60", "sandstone@59", "sandstone@58", "sandstone@57"]);
  assert.equal(plan.pocket.y, 57);
  assert.deepEqual(plan.pocketDigs.map((d) => d.y), [58, 57], "the pocket's head, then its feet");
  assert.equal(Math.abs(plan.pocket.x - plan.shaft.x) + Math.abs(plan.pocket.z - plan.shaft.z), 1, "beside the shaft");
  assert.deepEqual(plan.plug.map((c) => c.y), [57, 58], "the plug: the lower on the shaft's floor, the upper on it");
  assert.ok(plan.plug.every((c) => c.x === plan.shaft.x && c.z === plan.shaft.z));
  // 4 sand x 0.75 + 5 sandstone x 4; nothing dug beside the shaft's top (no dip a mob sees in by).
  assert.equal(plan.totalMs, 4 * 750 + 5 * 4000);
  assert.equal(plan.climb, 63 - 57, "from the shaft's floor up to one under the ground (a jump out from there)");
  assert.equal(plan.blocks, 4, "the shaft's 4 sand: the plug's 2, the climb's first 2, the rest from its sand walls");
  assert.ok(plan.blocks >= PLUG_BLOCKS);
  // In sight while it starts and digs the first two sand (the eyes under the ground after them): about 3.5 s.
  assert.equal(plan.seenMs, 1000 + 2 * (750 + 500));
});

test("9l: blocks carried (z9c-s1's 4 sand and red sand): no harvest; the shallow desert (sand 3) and the deep one (5)", () => {
  const carried = pocketPlan(world(DESERT), FEET, { carried: 4 });
  assert.ok(carried);
  assert.equal(carried.blocks, 8);
  assert.equal(carried.climb, 63 - 57);
  assert.equal(carried.totalMs, 4 * 750 + 5 * 4000);
  const three = pocketPlan(world(["sand", "sand", "sand", ...Array(8).fill("sandstone")]), FEET, { carried: 0 });
  assert.equal(three?.falling, 3);
  const five = pocketPlan(world(["sand", "sand", "sand", "sand", "sand", ...Array(8).fill("sandstone")]), FEET, { carried: 0 });
  assert.equal(five?.falling, 5);
  assert.equal(pocketPlan(world([...Array(7).fill("sand"), ...Array(8).fill("sandstone")]), FEET, { carried: 4 }), null, "the layer too deep under the sand");
});

test("9l: the badlands (z9c-s1 at nightfall: one red sand over terracotta): a pocket under the terracotta, only with blocks for the climb", () => {
  const badlands = ["red_sand", ...Array(10).fill("terracotta")];
  const plan = pocketPlan(world(badlands), FEET, { carried: 4 });
  assert.ok(plan);
  assert.equal(plan.layer, "terracotta");
  assert.equal(plan.totalMs, 750 + 5 * 6250);
  // Nothing carried: the shaft's one red sand is no plug of two.
  assert.equal(pocketPlan(world(badlands), FEET, { carried: 0 }), null, "one red sand: no plug of two");
  const one = pocketPlan(world(badlands), FEET, { carried: 1 });
  assert.ok(one, "one carried and the shaft's red sand: the plug and the climb's first two; the red sand beside the head gives the rest");
  assert.equal(one.blocks, 2);
  assert.equal(one.climb, 63 - 60);
  // No falling block in the shaft's walls over the layer (terracotta round it): no climb out, no pocket.
  const ring: Record<string, string> = {};
  for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) if (x !== 0 || z !== 0) ring[`${x},63,${z}`] = "terracotta";
  assert.equal(pocketPlan(world(badlands, ring), FEET, { carried: 1, near: 0 }), null, "no red sand in the shaft's walls");
});

test("9l: no pocket where the layer is no hand's (stone), on grass, on bare terracotta with nothing carried, or with water by the shaft", () => {
  assert.equal(pocketPlan(world(["sand", "sand", "sand", ...Array(8).fill("stone")]), FEET, { carried: 4 }), null, "stone: 7.5 s a block");
  assert.equal(pocketPlan(world(["grass_block", "dirt", "dirt", ...Array(8).fill("stone")]), FEET, { carried: 4 }), null, "grass on dirt: 7y's roofed hole (its own dirt over the head)");
  assert.ok(pocketPlan(world(["gravel", ...Array(8).fill("dirt")]), FEET, { carried: 4 }), "gravel over dirt: a pocket under the dirt");
  assert.equal(pocketPlan(world(Array(12).fill("terracotta")), FEET, { carried: 0 }), null, "terracotta at the top, nothing to plug with");
  assert.equal(pocketPlan(world(["sand", ...Array(10).fill("sandstone")]), FEET, { carried: 0 }), null, "one sand, nothing carried: no plug of two");
  assert.equal(pocketPlan(world(Array(12).fill("terracotta")), FEET, { carried: 3 }), null, "terracotta at the top: 7y's pillar, not a pocket (no falling layer)");
  // Water in the sand beside every column within reach: none.
  const wet: Record<string, string> = {};
  for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) if ((x + z) % 2 === 0) wet[`${x},62,${z}`] = "water";
  assert.equal(pocketPlan(world(DESERT, wet), FEET, { carried: 4 }), null, "water beside every shaft");
});

test("9l: the pocket keeps off a cave or a falling block beside it, and the spawn point's floor", () => {
  // A cave cell beside every pocket cell of the bot's own column: the plan takes another column.
  const cave: Record<string, string> = { "1,58,0": "air", "-1,58,0": "air", "0,58,1": "air", "0,58,-1": "air" };
  const plan = pocketPlan(world(DESERT, cave), FEET, { carried: 4 });
  assert.ok(plan);
  assert.ok(!(plan.shaft.x === 0 && plan.shaft.z === 0), "not the column the cave is beside");
  // Every cell refused: none.
  assert.equal(pocketPlan(world(DESERT), FEET, { carried: 4, refused: () => true }), null);
  // Sand in the pocket's wall over a cell the digs open: never the pocket beside it.
  const loose: Record<string, string> = {};
  for (const [x, z] of [[2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [1, -1], [-1, 1], [-1, -1]]) loose[`${x},58,${z}`] = "sand";
  const near = pocketPlan(world(DESERT, loose), FEET, { carried: 4, near: 0 });
  assert.equal(near, null, "the only column's pockets all have sand in a wall");
});

test("9l: the lead (pocketLead): the way a walker covers while the bot is seen and the 3 s after", () => {
  const plan = pocketPlan(world(DESERT), FEET, { carried: 4 })!;
  // (3.5 s + 3 s) x 2.5 + 2 = 18.25: 19.
  assert.equal(pocketLead(plan.seenMs), 19);
  const badlands = pocketPlan(world(["red_sand", ...Array(10).fill("terracotta")]), FEET, { carried: 4 })!;
  assert.equal(pocketLead(badlands.seenMs), 32, "the badlands' first terracotta in sight: (9 s + 3 s) x 2.5 + 2");
  // Past its follow range a mob does not come after the bot: a husk 35, a parched or a skeleton 16.
  assert.deepEqual(walkerWithin([{ name: "husk", distance: 34 }], 40), { name: "husk", distance: 34 });
  assert.equal(walkerWithin([{ name: "husk", distance: 36 }], 40), null);
  assert.equal(walkerWithin([{ name: "parched", distance: 17 }], 19), null, "a parched 17 off takes no target");
  assert.ok(walkerWithin([{ name: "parched", distance: 15 }], 19));
  assert.equal(walkerWithin([{ name: "spider", distance: 8 }], 19), null, "a spider is too wide for a one-wide shaft");
  assert.deepEqual(walkerWithin([{ name: "spider", distance: 8 }, { name: "husk", distance: 18 }], 19), { name: "husk", distance: 18 });
  assert.equal(walkerWithin([{ name: "husk", distance: 19.5 }], 19), null);
  for (const name of ["zombie", "husk", "skeleton", "parched", "creeper", "zombie_villager"]) assert.ok(shaftWalker(name), name);
  assert.equal(followRange("husk"), 35);
  assert.equal(followRange("parched"), 16);
  for (const name of ["spider", "drowned", "phantom", "bat"]) assert.ok(!shaftWalker(name), name);
});

test("9l: the early dig-in: bare at night on ground that roofs no hole, a pocket here, no walker within its lead", () => {
  const s: EarlyPocketState = { night: true, armour: "none", armed: false, makings: false, sealed: false, sinceRespawnMs: null, tonight: 0, health: 20, roofedNear: false, pocket: { lead: 19, layer: "sandstone", ground: "sand" }, mobs: [] };
  assert.match(judgeEarlyPocket(s) ?? "", /^at night at the surface with nothing \(no weapon, no armour, nothing for a sword\), sand under the feet that roofs no hole, no mob that could follow the bot down within 19: a pocket under the sandstone now, before they come, sealed until the day$/);
  assert.ok(judgeEarlyPocket({ ...s, mobs: [{ name: "spider", distance: 17 }, { name: "husk", distance: 20 }, { name: "parched", distance: 17 }] }), "a spider, a husk beyond the lead, a parched beyond its range");
  assert.equal(judgeEarlyPocket({ ...s, mobs: [{ name: "husk", distance: 18 }] }), null, "a husk within the lead");
  assert.equal(judgeEarlyPocket({ ...s, night: false }), null, "never by day");
  assert.equal(judgeEarlyPocket({ ...s, armed: true }), null);
  assert.equal(judgeEarlyPocket({ ...s, armour: "part" }), null);
  assert.equal(judgeEarlyPocket({ ...s, makings: true }), null, "a sword's makings: the sword first");
  assert.equal(judgeEarlyPocket({ ...s, sealed: true }), null);
  assert.equal(judgeEarlyPocket({ ...s, roofedNear: true }), null, "a roofed hole near (grass): 7y's, when a mob comes");
  assert.equal(judgeEarlyPocket({ ...s, pocket: null }), null, "no pocket here");
  assert.equal(judgeEarlyPocket({ ...s, sinceRespawnMs: 30_000 }), null, "a fresh respawn: 6t's");
  assert.ok(judgeEarlyPocket({ ...s, sinceRespawnMs: 300_000 }), "a respawn long ago");
  assert.equal(judgeEarlyPocket({ ...s, tonight: NIGHT_SHELTERS }), null);
  assert.equal(judgeEarlyPocket({ ...s, health: 9 }), null, "below DIG_IN_MIN_HEALTH");
});

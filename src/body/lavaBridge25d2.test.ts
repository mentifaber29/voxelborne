// Round 25d2 (docs/phases/25d2.md; 25d's open points 1 and 2), z25f (snap-dfcd9f95) at 423.6 to 428.4 min: on z25f's lava sea
// (fixture 25d-z25f-sea, testing/sea25d.ts), the leg's plan with bridges, out of its time, built the last run of its partial way,
// 21 north from the end of the straight leg's bridge of 32 at (-244, 66, -1458), toward the top of a basalt pillar 34 down (a fall
// no one outlives), and the bridge was netherrack with 91 cobblestone carried; a ghast's burst broke it, a fall of 41.7 into the
// lava. Without a server:
//   - firstBridge marks a partial plan's last run `dangling`; danglingWhy begins it only with its far side known within the
//     blocks (walkLegs.ts farSideAhead: 20b's and 25d's cells), else 20b's words (partialRunKnobs.farSide off: begun, the line);
//   - deepUnder and deepGap: a fall of 20 or more through the bridge's floor, on lava or on ground; lava nearer is not deep;
//   - bridgeKindOf: over a deep drop the blast-proof kind with the most free blocks of those that carry the bridge and its
//     reserve, the pickaxes' stone only beyond the towers' 11 (STONE_KEPT), the Nether's 32 not kept (the owner's word of
//     2026-12-11: safety over the deep lava first; NETHER_STONE_KEPT is the room's throw rule); else the kind as before.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { Vec3 } from "vec3";
import { BRIDGE_BLOCKS, DEEP_UNDER, LAVA_BRIDGE_RESERVE, bridgeBlocksOf, bridgeKindOf, danglingWhy, deepBridgeKnobs, deepFree, deepGap, deepUnder, firstBridge, partialRunKnobs, type LavaGap } from "./lavaBridge";
import { BLAST_PROOF } from "./blastFloor";
import { DEADLY_DROP } from "./nav";
import { STONE_KEPT } from "./pickaxePlan";
import { KIT25D, sea25dSite } from "./testing/sea25d";
import { siteLookup } from "./testing/siteFixture";
import { crossingKnobs, farSideAhead, farSideWords, type Lookup } from "./walkLegs";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const data = require("minecraft-data")("1.21.11") as { blocksByName: Record<string, { resistance?: number }> };
/** The game's blast resistance by name (blastFloor.ts resistanceOf's, from the registry). */
const resistance = (name: string): number => data.blocksByName[name]?.resistance ?? 0;

afterEach(() => {
  partialRunKnobs.farSide = true;
  deepBridgeKnobs.blastProof = true;
  crossingKnobs.deadly = true;
});

const N = new Vec3(0, 0, -1);
const E = new Vec3(1, 0, 0);
const cellOf = (name: string): { name: string; boundingBox: string } => ({ name, boundingBox: ["air", "lava", "water", "fire"].includes(name) ? "empty" : "block" });

/** z25f's place at 423.6 min with the straight leg's bridge of 32 north laid again (netherrack at y 65, z -1427 to -1458). */
function seaWithBridge(): Lookup {
  const look = siteLookup(sea25dSite("walk"));
  return (p) => {
    if (p.x === -244 && p.y === 65 && p.z <= -1427 && p.z >= -1458) return cellOf("netherrack");
    const b = look(p);
    return b ? { name: b.name, boundingBox: b.boundingBox } : null;
  };
}

/** The plan's partial run of the run: "the way with a lava bridge of 21 from (-244, 66, -1458) along (0, -1) (timeout, 28 moves)". */
const RUN21: LavaGap = { shore: new Vec3(-244, 66, -1458), dir: N, length: 21, span: 21, far: new Vec3(-244, 66, -1479), dangling: true };

test("25d2 firstBridge: a plan out of time's last run, 3 or more out over the lava, is marked dangling; a run with its far shore on the plan is not", () => {
  // Stone floor at y 4 (feet 5) from x -5 to 20; lava at y 3 under x 3..14 (lavaBridge.test.ts's channel, 12 to either side: no
  // land beside within CROSSING_SIDE).
  const blocks: Record<string, string> = {};
  for (let x = -5; x <= 20; x++) for (let z = -12; z <= 12; z++) blocks[`${x},4,${z}`] = x >= 3 && x <= 14 ? "air" : "stone";
  for (let x = 3; x <= 14; x++) for (let z = -12; z <= 12; z++) blocks[`${x},3,${z}`] = "lava";
  const lookup = (p: Vec3) => cellOf(blocks[`${p.x},${p.y},${p.z}`] ?? (p.y <= 0 ? "stone" : "air"));
  const step = (x: number, place: boolean) => ({ x, y: 5, z: 0, toBreak: [], toPlace: place ? [{ x: x - 1, y: 4, z: 0, dx: 1, dy: 0, dz: 0 }] : [] });
  const path = [step(1, false), step(2, false), ...Array.from({ length: 12 }, (_, i) => step(3 + i, true)), step(15, false), step(16, false)];
  const whole = firstBridge(lookup, path, new Vec3(0, 5, 0), true)!;
  assert.equal(whole.dangling, undefined, "the far shore on the plan");
  const dangling = firstBridge(lookup, path.slice(0, 10), new Vec3(0, 5, 0), true)!;
  assert.deepEqual([dangling.shore.x, dangling.length, dangling.far.x, dangling.dangling], [2, 8, 10, true]);
  // The run's far shore 4 past its end, 8 blocks: within the blocks (8 placed, 4 more) the far side is known.
  assert.equal(danglingWhy(lookup, dangling, 12 + LAVA_BRIDGE_RESERVE), null, "12 placed to the far shore at x 15, 12 free");
  assert.match(danglingWhy(lookup, dangling, 11 + LAVA_BRIDGE_RESERVE) ?? "", /^the lava goes on past it, its far side not within the 11 blocks carried/);
  assert.equal(danglingWhy(lookup, whole, 0), null, "not dangling: as before");
  // The drill on z25f's sea (seaEnd25d2.itest.ts, the fix's first rep): the plan out of time turned on the bridge (21 north, then
  // 3 west, 2 north) and never stood on ground again: its first run, a turn on the bridge, is dangling as its last run is.
  const turn = (x: number, z: number, dx: number, dz: number) => ({ x, y: 5, z, toBreak: [], toPlace: [{ x: x - dx, y: 4, z: z - dz, dx, dy: 0, dz }] });
  const turning = [step(1, false), step(2, false), ...Array.from({ length: 6 }, (_, i) => step(3 + i, true)), ...Array.from({ length: 3 }, (_, i) => turn(8, 1 + i, 0, 1))];
  const turned = firstBridge(lookup, turning, new Vec3(0, 5, 0), true)!;
  assert.deepEqual([turned.shore.x, turned.length, turned.far.x, turned.dangling], [2, 6, 8, true], "a turn on the bridge, no ground after it");
  assert.equal(firstBridge(lookup, turning, new Vec3(0, 5, 0), false)!.dangling, undefined, "not a plan out of time: as before");
  // The same turn with ground after it on the plan (a step onto the stone at x 15 from the turn's end): not dangling.
  const landing = [...turning.slice(0, 8), turn(8, 1, 0, 1), ...Array.from({ length: 6 }, (_, i) => turn(9 + i, 1, 1, 0)), { ...step(15, false), z: 1 }];
  assert.equal(firstBridge(lookup, landing, new Vec3(0, 5, 0), true)!.dangling, undefined, "ground the world has on the plan after the turn");
});

test("25d2 the place: the plan's partial run of 21 north from the bridge's end (-244, 66, -1458) goes toward the pillar's top 34 down: no far side, refused in 20b's words; the line begins it", () => {
  const sea = seaWithBridge();
  assert.equal(sea(new Vec3(-244, 65, -1458))?.name, "netherrack", "on the bridge's end");
  for (let z = -1459; z >= -1478; z--) assert.equal(sea(new Vec3(-244, 31, z))?.name, "lava", `the sea under (-244, ${z})`);
  assert.equal(sea(new Vec3(-244, 31, -1479))?.name, "basalt", "the pillar's top");
  const carried = KIT25D.netherrack - 32;
  for (const blocks of [carried, carried + 64, 300]) {
    const why = danglingWhy(sea, RUN21, blocks);
    assert.equal(why, farSideWords(blocks), `refused with ${blocks}`);
  }
  assert.equal(farSideAhead(sea, RUN21.shore, N, 300, RUN21.length), null, "no far side straight on: the pillar's top first");
  assert.match(farSideWords(51), /^the lava goes on past it, its far side not within the 43 blocks carried \(8 kept in reserve\): a bridge begun would end out over the lava with the blocks out; mine more netherrack or cobblestone/);
  partialRunKnobs.farSide = false;
  assert.equal(danglingWhy(sea, RUN21, carried), null, "the line: begun");
  partialRunKnobs.farSide = true;
  // 25d's knob off: the pillar's top is a far end again (a dry drop), 20 placed to it.
  crossingKnobs.deadly = false;
  assert.deepEqual(farSideAhead(sea, RUN21.shore, N, carried - LAVA_BRIDGE_RESERVE, RUN21.length), { blocks: 20, cells: 20 });
});

/** A floor at y 63 (feet 64) for x <= 0 and for x >= `far`, a lava sea whose top is y `lavaTop` between; unloaded past x 200. */
function sea(far: number, lavaTop = 40, extra: (x: number, y: number, z: number) => string | null = () => null): Lookup {
  return (p) => {
    const [x, y, z] = [Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)];
    if (x < -20 || x > 200 || y < 0 || y > 120 || Math.abs(z) > 30) return null;
    const own = extra(x, y, z);
    if (own) return cellOf(own);
    const land = x <= 0 || x >= far;
    if (y < lavaTop) return cellOf("netherrack");
    if (y === lavaTop) return cellOf(land ? "netherrack" : "lava");
    if (y <= 63 && land) return cellOf("netherrack");
    return cellOf("air");
  };
}

test("25d2 farSideAhead: a far shore straight on within the blocks, land beside past the run, a drop the walk goes down; none past the blocks, at a deadly drop or the unknown", () => {
  const from = new Vec3(0, 64, 0);
  // The run's 20 from the shore, the far shore at x 50: 49 placed.
  assert.deepEqual(farSideAhead(sea(50), from, E, 49, 20), { blocks: 49, cells: 49 });
  assert.equal(farSideAhead(sea(50), from, E, 48, 20), null, "one short");
  // Past the loaded world: the unknown.
  assert.equal(farSideAhead(sea(260), from, E, 300, 20), null);
  // Land 3 aside of x 30, past the run's 20: 30 placed along and 2 aside.
  const island = sea(260, 40, (x, y, z) => (x === 30 && z === 3 && y >= 41 && y <= 63 ? "netherrack" : null));
  assert.deepEqual(farSideAhead(island, from, E, 40, 20), { blocks: 32, cells: 32 });
  // The same land beside the run's own cells (x 10): no far side (20b: the run's own side is no crossing's end).
  const besideRun = sea(260, 40, (x, y, z) => (x === 10 && z === 3 && y >= 41 && y <= 63 ? "netherrack" : null));
  assert.equal(farSideAhead(besideRun, from, E, 40, 20), null);
  // A pillar's top straight on at x 30, 4 under the walk's level (a drop the walk goes down): the far side; 22 under it: none.
  const pillar = (top: number) => sea(260, 40, (x, y, z) => (x === 30 && z === 0 && y >= 41 && y <= top ? "basalt" : null));
  assert.deepEqual(farSideAhead(pillar(59), from, E, 40, 20), { blocks: 29, cells: 29 });
  assert.equal(farSideAhead(pillar(41), from, E, 40, 20), null);
});

test(`25d2 deepUnder: a fall of ${DEEP_UNDER} or more through the bridge's floor (lava's top or ground that far down) is deep; lava or ground nearer, water, the unknown are not`, () => {
  assert.equal(DEEP_UNDER, DEADLY_DROP, "nav.ts's 20");
  const feet = { x: 5, y: 64, z: 0 };
  // The lava's top at y `top` (its block at top - 1... the block at y L has its top at L + 1): the fall from 64 is 64 - (L + 1).
  const lavaAt = (y: number): Lookup => (p) => (p.y > 100 || p.y < 0 ? null : cellOf(p.y === y ? "lava" : p.y < y ? "netherrack" : "air"));
  assert.equal(deepUnder(lavaAt(62), feet), false, "a fall of 1 onto the lava");
  assert.equal(deepUnder(lavaAt(44), feet), false, "19");
  assert.equal(deepUnder(lavaAt(43), feet), true, "20");
  assert.equal(deepUnder(lavaAt(30), feet), true, "z25f's 34");
  const groundAt = (y: number, name = "netherrack"): Lookup => (p) => (p.y > 100 || p.y < 0 ? null : cellOf(p.y <= y ? name : "air"));
  assert.equal(deepUnder(groundAt(53), feet), false, "a dry drop of 10");
  assert.equal(deepUnder(groundAt(43), feet), true, "a dry drop of 20 (deadlyColumn's)");
  assert.equal(deepUnder(groundAt(43, "water"), feet), false, "water 20 down: a fall into it is outlived (deadlyColumn's)");
  assert.equal(deepUnder(groundAt(42, "water"), feet), true, "water 21 down: deadlyColumn's 21 open cells, deadly whatever lies under them");
  assert.equal(deepUnder((p) => (p.y < 50 ? null : cellOf("air")), feet), false, "not loaded");
  // deepGap: a cell of the bridge over it; a floor there (an island) is passed.
  const gap = { shore: new Vec3(0, 64, 0), dir: E, span: 3 };
  assert.equal(deepGap(lavaAt(62), gap), false);
  assert.equal(deepGap((p) => (p.x === 2 ? lavaAt(30)(p) : lavaAt(62)(p)), gap), true, "one cell of it deep");
  assert.equal(deepGap((p) => (p.x === 2 ? (p.y === 63 ? cellOf("netherrack") : lavaAt(30)(p)) : lavaAt(62)(p)), gap), false, "that cell has a floor");
});

test("25d2 the blast-proof kinds are the bridge's blocks of resistance BLAST_PROOF or more: netherrack and dirt are not", () => {
  const proof = BRIDGE_BLOCKS.filter((n) => resistance(n) >= BLAST_PROOF);
  assert.deepEqual(proof, ["cobblestone", "cobbled_deepslate", "blackstone", "stone", "andesite", "diorite", "granite", "deepslate", "end_stone", "basalt"]);
  assert.ok(resistance("netherrack") < BLAST_PROOF && resistance("dirt") < BLAST_PROOF);
});

const NETHER = { dimension: "the_nether", pickaxeUses: 100 };

test("25d2 bridgeKindOf: z25f's kit (83 netherrack, 91 cobblestone) over the deep sea, a bridge of 32: cobblestone, 80 free beyond 20d3's 11 (the Nether's 32 not kept, the owner's word of 2026-12-11); not deep, or the knob off: netherrack as before", () => {
  const z25f = { ...KIT25D, iron_ingot: 4, blackstone: 1 };
  assert.equal(STONE_KEPT, 11);
  assert.deepEqual(bridgeBlocksOf(z25f, NETHER), { name: "netherrack", count: 83 }, "the line's: 83 netherrack against 80 cobblestone beyond 20d3's 11");
  assert.deepEqual(bridgeKindOf(z25f, NETHER, true, 32, resistance), { name: "cobblestone", count: 80, blastProof: true });
  assert.deepEqual(bridgeKindOf(z25f, NETHER, false, 32, resistance), { name: "netherrack", count: 83, blastProof: false }, "not deep");
  deepBridgeKnobs.blastProof = false;
  assert.deepEqual(bridgeKindOf(z25f, NETHER, true, 32, resistance), { name: "netherrack", count: 83, blastProof: false }, "the knob off");
  deepBridgeKnobs.blastProof = true;
  // With the iron reserve in full 20d3 lets the overworld's stone go; the towers' 11 of the pickaxes' stone stay (92 less 11).
  assert.equal(deepFree("cobblestone", { ...z25f, iron_ingot: 10 }, NETHER), 81);
  // The bridge and its reserve must be free.
  assert.equal(bridgeKindOf(z25f, NETHER, true, 72, resistance).name, "cobblestone", "80 for 72 + 8");
  assert.equal(bridgeKindOf(z25f, NETHER, true, 73, resistance).name, "netherrack", "80 short of 73 + 8: as before");
});

test("25d2 bridgeKindOf by what is carried: the pickaxes' stone beyond the towers' 11 anywhere, the Nether's 32 not kept; the other blast-proof kinds all", () => {
  // 60 cobblestone in the Nether: 49 beyond 20d3's and the towers' 11, below the room's 32 too: cobblestone (the owner's word of
  // 2026-12-11; before it, 28 beyond 32, netherrack).
  assert.deepEqual(bridgeKindOf({ netherrack: 83, cobblestone: 60 }, NETHER, true, 32, resistance), { name: "cobblestone", count: 49, blastProof: true });
  assert.equal(bridgeKindOf({ netherrack: 83, cobblestone: 50 }, NETHER, true, 32, resistance).name, "netherrack", "39 short of 40: as before");
  // Cobblestone and cobbled deepslate count together against the 11.
  assert.equal(deepFree("cobblestone", { cobblestone: 30 }, NETHER), 19);
  assert.equal(deepFree("cobblestone", { cobblestone: 30, cobbled_deepslate: 10 }, NETHER), 29);
  assert.equal(deepFree("cobbled_deepslate", { cobblestone: 50, cobbled_deepslate: 30 }, NETHER), 30);
  assert.equal(bridgeKindOf({ netherrack: 83, cobblestone: 50, cobbled_deepslate: 30 }, NETHER, true, 32, resistance).name, "cobblestone", "50 free of it, 30 of the other");
  // Blackstone beyond the towers' 11 of the pickaxes' stone (cobblestone, cobbled deepslate, blackstone together); the most free
  // of those with enough.
  assert.deepEqual(bridgeKindOf({ netherrack: 83, cobblestone: 20, blackstone: 45 }, NETHER, true, 32, resistance), { name: "blackstone", count: 45, blastProof: true });
  assert.deepEqual(bridgeKindOf({ netherrack: 83, cobblestone: 60, blackstone: 45 }, NETHER, true, 32, resistance), { name: "cobblestone", count: 49, blastProof: true }, "49 free against 45");
  assert.equal(deepFree("blackstone", { netherrack: 83, blackstone: 45 }, NETHER), 34, "45 less the towers' 11");
  assert.equal(bridgeKindOf({ netherrack: 83, blackstone: 45 }, NETHER, true, 26, resistance).name, "blackstone", "34 for 26 + 8");
  assert.equal(bridgeKindOf({ netherrack: 83, blackstone: 45 }, NETHER, true, 27, resistance).name, "netherrack", "34 short of 27 + 8");
  assert.equal(deepFree("stone", { stone: 45 }, NETHER), 45, "stone: no reserve of it");
  assert.equal(bridgeKindOf({ netherrack: 83, cobblestone: 120, blackstone: 45 }, NETHER, true, 32, resistance).name, "cobblestone", "109 free beyond 20d3's 11");
  assert.equal(bridgeKindOf({ netherrack: 200, basalt: 41 }, NETHER, true, 32, resistance).name, "basalt", "basalt holds too (4.2)");
  assert.equal(bridgeKindOf({ netherrack: 200, dirt: 64 }, NETHER, true, 32, resistance).name, "netherrack", "no blast-proof kind: as before");
  // Out of the Nether (20d3 keeps none there): the cobblestone beyond the towers' 11, over a deep ravine.
  assert.deepEqual(bridgeKindOf({ cobblestone: 30, dirt: 64 }, { dimension: "overworld" }, true, 11, resistance), { name: "cobblestone", count: 19, blastProof: true });
  assert.equal(bridgeKindOf({ cobblestone: 30, dirt: 64 }, { dimension: "overworld" }, true, 12, resistance).name, "dirt", "19 short of 20: as before");
  // In the Nether with too little free stone (32 cobblestone: 21 beyond the 11, short of 20 + 8): netherrack.
  assert.equal(bridgeKindOf({ netherrack: 64, cobblestone: 32 }, NETHER, true, 20, resistance).name, "netherrack");
  assert.equal(bridgeKindOf({ netherrack: 64, cobblestone: 32 }, NETHER, true, 13, resistance).name, "cobblestone", "21 for 13 + 8");
});

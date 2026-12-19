// The cave skill's planning parts (6q): the want, the bands, the map of what the eyes saw, the frontier, the
// choice of the next stand, the lakes, the danger to leave, the way back and the words after a call.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ActionError } from "./errors";
import * as caves from "./caves";
import {
  BANDS,
  CaveMap,
  DEFAULT_WANT,
  FREE,
  LAVA,
  SOLID,
  STAND_DOWN,
  TAKE_WANTED,
  bandOf,
  carriedOf,
  caveSeconds,
  compassVector,
  dangerToLeave,
  frontierGroups,
  lakeFit,
  lakesOf,
  nextWords,
  parseWant,
  pickStand,
  retreatPoint,
  stillShort,
  takeRange,
  wayBackBlocks,
  waterEdges,
  mouthStands,
  caveCueText,
  unfitCueText,
  caveGear,
  caveKitShort,
  caveKitRefusal,
  gearRefusal,
  kitMissingWords,
  caveLies,
  caveSoundLead,
  stairWays,
  type CellAt,
  type CellLook,
  type LookResult
} from "./caves";

const STONE: CellLook = { name: "stone", full: true, boxes: null };
const AIR: CellLook = { name: "air", full: false, boxes: null };
const LAVA_CELL: CellLook = { name: "lava", full: true, boxes: null };

/** A world of stone inside a box (null outside it), with the cells `open` names carved out (air, or a named block). */
function world(open: (x: number, y: number, z: number) => string | undefined, box = { x0: -40, x1: 80, y0: -10, y1: 40, z0: -40, z1: 80 }): CellAt {
  return (x, y, z) => {
    if (x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1 || z < box.z0 || z > box.z1) return null;
    const name = open(x, y, z);
    if (name === undefined) return STONE;
    if (name === "air") return AIR;
    if (name === "lava") return LAVA_CELL;
    return { name, full: true, boxes: null };
  };
}

const emptyLook = (): LookResult => ({ added: 0, open16: 0, rays: 0, ores: [], stands: [] });

/** An L-shaped tunnel, 3 wide (z 0 to 2) and 3 high (y 1 to 3) along x 0 to 30, then turning along +z (x 28 to 30) to z 30. The floor at y 0. */
const L = (x: number, y: number, z: number): string | undefined => {
  if (y < 1 || y > 3) return undefined;
  if (x >= 0 && x <= 30 && z >= 0 && z <= 2) return "air";
  if (x >= 28 && x <= 30 && z >= 0 && z <= 30) return "air";
  return undefined;
};

test("the want: the default, counts and lava checked, nonsense refused", () => {
  assert.deepEqual(parseWant(undefined), { ...DEFAULT_WANT });
  assert.deepEqual(parseWant({ iron: 24, coal: 8, lava: true }), { iron: 24, coal: 8, lava: true });
  for (const bad of [{ iron: -1 }, { iron: 2.5 }, { gold: "5" }, { lava: "yes" }, { emerald: 3 }, {}, { iron: 0 }, [1], "iron"]) {
    assert.throws(() => parseWant(bad), (e: unknown) => e instanceof ActionError && e.code === "invalid_argument", JSON.stringify(bad));
  }
  assert.equal(caveSeconds(undefined), 300);
  assert.equal(caveSeconds(5), 20);
  assert.equal(caveSeconds(9999), 570);
  assert.throws(() => caveSeconds(-3), ActionError);
});

test("what is carried and short: raw ore and the ore itself count; lava until a fit lake is found", () => {
  const inv = { raw_iron: 12, iron_ore: 2, coal: 3, raw_gold: 1 };
  assert.equal(carriedOf(inv, "iron"), 14);
  assert.deepEqual(stillShort({ iron: 20 }, inv, false), ["iron 14 of 20"]);
  assert.deepEqual(stillShort({ iron: 10, lava: true }, inv, false), ["a lava lake for the cast"]);
  assert.deepEqual(stillShort({ iron: 10, lava: true }, inv, true), []);
  assert.deepEqual(stillShort({ gold: 5, coal: 3 }, inv, false), ["gold 1 of 5"]);
});

test("what is taken on the way and from how far: the wanted, the valuable, coal while short, nothing else", () => {
  const want = { iron: 20 };
  assert.equal(takeRange("iron", want, { raw_iron: 3 }), TAKE_WANTED);
  assert.equal(takeRange("iron", want, { raw_iron: 20 }), 16, "met: still taken, from nearer (valuable)");
  assert.equal(takeRange("gold", want, {}), 16);
  assert.equal(takeRange("diamond", want, {}), 16);
  assert.equal(takeRange("coal", want, { coal: 4 }), 10, "coal along while short");
  assert.equal(takeRange("coal", want, { coal: 16 }), 0);
  assert.equal(takeRange("coal", { coal: 32 }, { coal: 20 }), TAKE_WANTED);
  for (const k of ["copper", "redstone", "lapis", "emerald"] as const) assert.equal(takeRange(k, want, {}), 0, k);
});

test("the band of what is still wanted, and the depth a stair goes to", () => {
  assert.deepEqual(bandOf({ iron: 20 }, ["iron 0 of 20"]), BANDS.iron);
  const both = bandOf({ iron: 20, lava: true }, ["iron 0 of 20", "a lava lake for the cast"]);
  assert.equal(both.low, BANDS.lava.low);
  assert.equal(both.high, BANDS.iron.high);
  assert.equal(both.descend, BANDS.iron.descend, "down to the shallowest first: iron's caves on the way to the lakes");
  assert.deepEqual(bandOf({ iron: 20, lava: true }, ["a lava lake for the cast"]), BANDS.lava, "iron carried: the lakes' band alone");
});

test("a look round: the cells passed and stopped at, the floors seen from above, the ore on the wall", () => {
  const ore = { x: 10, y: 2, z: -1 };
  const at = world((x, y, z) => (x === ore.x && y === ore.y && z === ore.z ? "iron_ore" : L(x, y, z)));
  const map = new CaveMap({ x: 1, y: 1, z: 1 });
  const out = emptyLook();
  map.look({ x: 1.5, y: 2.62, z: 1.5 }, at, 6000, 64, out);
  assert.ok(out.added > 200, `cells seen: ${out.added}`);
  assert.equal(map.stateAt(5, 2, 1), FREE);
  assert.equal(map.stateAt(5, 0, 1), SOLID, "the floor");
  assert.equal(map.stateAt(5, 2, 3), SOLID, "the wall");
  assert.equal(map.stateAt(5, 2, 4), 0, "behind the wall: never seen");
  assert.equal(map.stateAt(29, 2, 20), 0, "round the corner: not seen");
  assert.ok(out.ores.some((o) => o.name === "iron_ore" && o.at.x === 10), "the ore on the wall");
  assert.ok(map.stands.has(map.key(6, 1, 1)), "a floor's stand");
  assert.ok(![...map.stands.values()].some((s) => s.y !== 1), "only the floor's top, the ceiling is no stand");
});

test("outside: under the open sky up high is the surface, not a cave; under rock or low down (a ravine) it is cave", () => {
  // Ground at y 60 (stone below), a cave under it at y 40 to 45, a ravine cut open from the top down to y 30 at x 20.
  const at: CellAt = (x, y, z) => {
    if (y < -64 || y > 319) return null;
    if (x >= 20 && x <= 22 && y >= 30) return AIR;
    if (y > 60) return AIR;
    if (y >= 40 && y <= 45 && x >= 0 && x <= 10) return AIR;
    return STONE;
  };
  const map = new CaveMap({ x: 0, y: 60, z: 0 });
  assert.equal(map.outside(5, 61, 5, at), true, "on the surface");
  assert.equal(map.outside(5, 70, 5, at), true, "in the air over it");
  assert.equal(map.outside(5, 42, 5, at), false, "the cave under the ground");
  assert.equal(map.outside(21, 40, 5, at), false, "a ravine's floor under the sky, low down");
  assert.equal(map.outside(21, 58, 5, at), true, "the ravine's mouth up by the surface");
  // Under a tree: still outside (leaves and logs are no cave's roof).
  const treed: CellAt = (x, y, z) => (x === 30 && y >= 61 && y <= 66 ? { name: y >= 64 ? "spruce_leaves" : "spruce_log", full: true, boxes: null } : at(x, y, z));
  assert.equal(new CaveMap({ x: 0, y: 60, z: 0 }).outside(30, 61, 0, treed), true, "under a spruce");
  // A look from the surface counts no far cave cells in the sky (the stand-in for "a cave opened").
  const out = { ...emptyLook(), far: new Set<number>() };
  map.look({ x: 5.5, y: 62.62, z: 5.5 }, at, 6000, 64, out);
  assert.ok(out.far.size < 100, `far free cells from the surface: ${out.far.size}`);
});

test("a cave's mouth from the surface: the floors seen well below the feet, not out under the sky up high", () => {
  const map = new CaveMap({ x: 0, y: 70, z: 0 });
  for (const s of [{ x: 3, y: 70, z: 0 }, { x: 10, y: 60, z: 0 }, { x: 20, y: 40, z: 5 }, { x: 70, y: 40, z: 0 }, { x: 5, y: 58, z: 5 }]) map.stands.set(map.key(s.x, s.y, s.z), { ...s, floor: "stone" });
  const outside = (_x: number, y: number): boolean => y >= 56 && y !== 58;
  const mouths = mouthStands(map, { x: 0.5, y: 70, z: 0.5 }, outside);
  assert.deepEqual(mouths.map((s) => [s.x, s.y]), [[5, 58], [20, 40]], "the covered one near, the ravine's floor; not the surface, not one 70 off");
});

test("lava stops the rays and its still top is kept; flowing lava is a hazard", () => {
  const at = world((x, y, z) => {
    if (y >= 1 && y <= 4 && x >= -3 && x <= 3 && z >= -3 && z <= 12) return "air";
    if (y === 0 && x >= -3 && x <= 3 && z >= 5 && z <= 12) return "lava";
    return undefined;
  });
  const map = new CaveMap({ x: 0, y: 1, z: 0 });
  const out = emptyLook();
  map.look({ x: 0.5, y: 2.62, z: 0.5 }, at, 6000, 64, out, 0, 6000, (_x, _y, z) => z < 10);
  assert.equal(map.stateAt(0, 0, 6), LAVA);
  assert.equal(map.stateAt(0, -1, 6), 0, "under the lava: unseen");
  assert.ok(map.lavaTops.size >= 20, `still tops: ${map.lavaTops.size}`);
  assert.ok(![...map.lavaTops.values()].some((t) => t.z >= 10), "the flowing part is no top");
  assert.ok(map.hazards.some((h) => h.what === "flowing_lava"));
});

test("the frontier: round the corner of an L tunnel, nothing at a dead end seen whole", async () => {
  const at = world(L);
  const map = new CaveMap({ x: 1, y: 1, z: 1 });
  map.look({ x: 1.5, y: 2.62, z: 1.5 }, at, 20000, 64, emptyLook());
  const groups = await frontierGroups(map, { x: 1.5, y: 1, z: 1.5 });
  assert.ok(groups.length >= 1, "a frontier");
  const big = groups[0];
  assert.ok(big.nearest.x >= 26 && big.nearest.z >= 2, `the biggest group at the corner: ${JSON.stringify(big.nearest)} (${big.size})`);
  // The tunnel's own walls and floor make no frontier: the cells the rays missed at a slant are seen by their faces.
  const nearStart = groups.filter((g) => Math.hypot(g.nearest.x - 1, g.nearest.z - 1) < 15);
  assert.equal(nearStart.reduce((n, g) => n + g.size, 0), 0, `nothing near the start: ${JSON.stringify(nearStart.map((g) => [g.nearest, g.size]))}`);
  // From the corner, the second leg is seen: the frontier moves to its end, beyond the reach of nothing (a dead end).
  map.look({ x: 29.5, y: 2.62, z: 1.5 }, at, 20000, 64, emptyLook());
  const after = await frontierGroups(map, { x: 29.5, y: 1, z: 1.5 });
  assert.equal(after.reduce((n, g) => n + g.size, 0), 0, `the L seen whole: ${JSON.stringify(after.map((g) => [g.nearest, g.size]))}`);
});

test("a face the rays missed is seen as it is when the eyes see it; what stays unseen beside the open space is the frontier, nothing read of it", async () => {
  // A tunnel 3 wide along x (z 0 to 2, y 1 to 3); a shaft up through its roof at x 10 (z 1); a stone pillar at x 5, z 2;
  // a side passage going +z from x 6 (its mouth at z 3), hidden from the start by the pillar.
  const at: CellAt = (x, y, z) => {
    if (x < -40 || x > 80 || y < -10 || y > 40 || z < -40 || z > 80) return null;
    if (x === 5 && z === 2 && y >= 1 && y <= 3) return STONE;
    if (y >= 1 && y <= 3 && z >= 0 && z <= 2 && x >= 0 && x <= 30) return AIR;
    if (x === 10 && z === 1 && y >= 4 && y <= 12) return AIR;
    if (x === 6 && y >= 1 && y <= 3 && z >= 3 && z <= 20) return AIR;
    return STONE;
  };
  const map = new CaveMap({ x: 1, y: 1, z: 1 });
  const out = emptyLook();
  map.look({ x: 1.5, y: 2.62, z: 1.5 }, at, 20000, 64, out);
  assert.ok((out.byFace ?? 0) > 0, "cells seen by their faces");
  // The walls far down the tunnel, at a slant: seen solid, by their faces where the rays missed them.
  for (let x = 18; x <= 28; x++) for (const [y, z] of [[2, 3], [2, -1], [0, 1], [4, 0]] as Array<[number, number]>) if (!(x === 10 && y === 4)) assert.equal(map.stateAt(x, y, z), SOLID, `(${x}, ${y}, ${z})`);
  assert.equal(map.stateAt(10, 4, 1), FREE, "the shaft's mouth in the roof, its face toward the eyes");
  assert.equal(map.stateAt(6, 2, 3), 0, "the side passage's mouth behind the pillar: not seen, nothing read of it");
  const groups = await frontierGroups(map, { x: 1.5, y: 1, z: 1.5 });
  const near = (x: number, y: number, z: number): boolean => groups.some((g) => g.keys.includes(map.key(x, y, z)));
  assert.ok(near(10, 5, 1) || near(10, 6, 1), "the frontier up the shaft");
  assert.ok(near(6, 2, 3), "the frontier behind the pillar (unknown)");
  // From beside the pillar the side passage comes into view.
  map.look({ x: 7.5, y: 2.62, z: 1.5 }, at, 20000, 64, emptyLook());
  assert.equal(map.stateAt(6, 2, 3), FREE, "seen from x 7");
});

test("a tunnel flooded on: no frontier beyond the water (the rays go a few blocks into it), and the water's edge said", async () => {
  const at: CellAt = (x, y, z) => {
    if (x < -40 || x > 80 || y < -10 || y > 40 || z < -40 || z > 80) return null;
    if (y >= 1 && y <= 3 && z >= 0 && z <= 2 && x >= 0 && x <= 40) return x >= 12 ? { name: "water", full: false, boxes: null } : AIR;
    return STONE;
  };
  const map = new CaveMap({ x: 1, y: 1, z: 1 });
  map.look({ x: 1.5, y: 2.62, z: 1.5 }, at, 20000, 64, emptyLook());
  const groups = await frontierGroups(map, { x: 1.5, y: 1, z: 1.5 });
  assert.equal(groups.reduce((n, g) => n + g.size, 0), 0, "nothing dry leads on");
  assert.ok(waterEdges(map, { x: 1.5, y: 1, z: 1.5 }) > 0, "the way on is under water");
});

test("the next stand: the one by the biggest frontier, not one reached or failed; not far down; a lead counts", async () => {
  const at = world(L);
  const map = new CaveMap({ x: 1, y: 1, z: 1 });
  map.look({ x: 1.5, y: 2.62, z: 1.5 }, at, 20000, 64, emptyLook());
  const here = { x: 1.5, y: 1, z: 1.5 };
  const groups = await frontierGroups(map, here);
  const ctx = { here, band: { low: -24, high: 56 }, hostiles: [] };
  const picks = pickStand(groups, map.stands.values(), map, ctx);
  assert.ok(picks.length > 0);
  assert.ok(picks[0].stand.x >= 24, `toward the corner: ${JSON.stringify(picks[0].stand)}`);
  // That stand reached before (and those near it): another one, or none.
  const reached = { visited: [{ ...picks[0].stand }], failed: [] };
  const again = pickStand(groups, map.stands.values(), reached, ctx);
  assert.ok(again.every((p) => Math.hypot(p.stand.x - picks[0].stand.x, p.stand.y - picks[0].stand.y, p.stand.z - picks[0].stand.z) > 3));
  // A mob by it weighs against it.
  const mob = pickStand(groups, map.stands.values(), map, { ...ctx, hostiles: [{ x: picks[0].stand.x, y: 1, z: picks[0].stand.z }] });
  assert.ok(mob.length === 0 || mob[0].score < picks[0].score);
  // Not further down than STAND_DOWN in one walk.
  const deep = pickStand([{ size: 100, centre: { x: 5, y: -20, z: 5 }, nearest: { x: 5, y: -20, z: 5 }, minY: -20, maxY: -18, keys: [] }], [{ x: 5, y: -19, z: 5, floor: "stone" }], map, ctx);
  assert.equal(deep.length, 0, `a stand ${STAND_DOWN}+ below is not walked to at once`);
  // A lead (lava heard) adds for its way.
  const two = [
    { size: 50, centre: { x: 20, y: 1, z: 1 }, nearest: { x: 20, y: 1, z: 1 }, minY: 1, maxY: 3, keys: [] },
    { size: 50, centre: { x: -18, y: 1, z: 1 }, nearest: { x: -18, y: 1, z: 1 }, minY: 1, maxY: 3, keys: [] }
  ];
  const standsBoth = [{ x: 18, y: 1, z: 1, floor: "stone" }, { x: -16, y: 1, z: 1, floor: "stone" }];
  const blank = { visited: [], failed: [] };
  assert.equal(pickStand(two, standsBoth, blank, { ...ctx, here: { x: 0.5, y: 1, z: 1.5 }, lead: { x: -1, z: 0, weight: 20 } })[0].stand.x, -16);
  assert.equal(pickStand(two, standsBoth, blank, { ...ctx, here: { x: 0.5, y: 1, z: 1.5 }, lead: { x: 1, z: 0, weight: 20 } })[0].stand.x, 18);
  // Outside the band: the one in it first.
  const band = pickStand(
    [{ ...two[0], centre: { x: 20, y: 40, z: 1 }, nearest: { x: 20, y: 40, z: 1 }, minY: 40, maxY: 42 }, { ...two[1], centre: { x: -18, y: 56, z: 1 }, nearest: { x: -18, y: 56, z: 1 }, minY: 56, maxY: 58 }],
    [{ x: 18, y: 40, z: 1, floor: "stone" }, { x: -16, y: 56, z: 1, floor: "stone" }],
    blank,
    { ...ctx, here: { x: 0.5, y: 48, z: 1.5 }, band: { low: -24, high: 40 } }
  );
  assert.equal(band[0].stand.x, 18);
});

test("lakes among the still lava seen; fit for the cast by its size when no edge fits", () => {
  const tops = [];
  for (let x = 0; x < 4; x++) for (let z = 0; z < 4; z++) tops.push({ x, y: -55, z });
  tops.push({ x: 20, y: -55, z: 0 }, { x: 21, y: -55, z: 0 });
  const lakes = lakesOf(tops, { x: 0, y: -54, z: -5 });
  assert.equal(lakes.length, 2);
  assert.equal(lakes[0].still, 16);
  assert.deepEqual(lakes[0].nearest, { x: 0, y: -55, z: 0 });
  // No edge fits in a world of nothing (every lookup null): the room needs ROOM_LAVA still lava.
  assert.equal(lakeFit(lakes[0], () => null), "room");
  assert.equal(lakeFit(lakes[1], () => null), null);
  // A puddle or a channel's end seen (fewer than EDGE_LAKE_SEEN) is no lake to weigh, whatever lies beyond the eyes.
  assert.equal(lakeFit({ ...lakes[0], still: 3, cells: lakes[0].cells.slice(0, 3) }, () => ({ name: "lava", boundingBox: "empty", getProperties: () => ({ level: 0 }) })), null);
});

test("danger to leave: a group in sight, two shooters; one mob is the reflexes' business", () => {
  const z = (d: number) => ({ name: "zombie", distance: d, at: { x: d, y: 0, z: 0 } });
  const sk = (d: number) => ({ name: "skeleton", distance: d, at: { x: d, y: 0, z: 0 } });
  assert.equal(dangerToLeave([z(5)]), null);
  assert.equal(dangerToLeave([z(5), z(8)]), null);
  assert.match(dangerToLeave([z(5), z(8), z(15)]) ?? "", /^3 hostiles/);
  assert.equal(dangerToLeave([z(5), z(8), z(25)]), null, "the third beyond 20");
  assert.match(dangerToLeave([sk(10), sk(22)]) ?? "", /2 skeletons/);
  assert.equal(dangerToLeave([sk(10)]), null);
});

test("the way back: a trail point clear of the danger, and the length to the entry", () => {
  const trail = [{ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, { x: 20, y: 0, z: 0 }, { x: 30, y: 0, z: 0 }];
  assert.deepEqual(retreatPoint(trail, { x: 32, y: 0, z: 0 }, { x: 40, y: 0, z: 0 }), { x: 20, y: 0, z: 0 });
  assert.deepEqual(retreatPoint(trail, { x: 32, y: 0, z: 0 }, { x: 40, y: 0, z: 0 }, 35), { x: 0, y: 0, z: 0 });
  assert.equal(retreatPoint([], { x: 0, y: 0, z: 0 }, { x: 5, y: 0, z: 0 }), null);
  assert.equal(wayBackBlocks(trail, { x: 32, y: 0, z: 0 }), 32);
});

test("the words after a call", () => {
  const base = { short: ["iron 4 of 20"], lava: null, lavaWanted: false, wayBack: 40, entry: { x: 1, y: 60, z: 2 }, noIronPickaxe: true, goldOrDiamondSeen: false };
  assert.match(nextWords({ ...base, stoppedBecause: "time" }), /^call it again to go on .*still short iron 4 of 20; the way back .* 40 blocks/);
  assert.match(nextWords({ ...base, stoppedBecause: "low health (9)" }), /^eat and rest first/);
  assert.match(nextWords({ ...base, stoppedBecause: "danger: it had to leave 3 times" }), /^mobs keep coming/);
  assert.doesNotMatch(nextWords({ ...base, stoppedBecause: "danger: it had to leave 3 times" }), /alone|elsewhere/, "8s: no part left alone");
  assert.match(nextWords({ ...base, short: [], stoppedBecause: "found: all of it is carried" }), /^all of it is carried/);
  assert.match(nextWords({ ...base, stoppedBecause: "found", lava: { at: { x: 0, y: -55, z: 0 }, site: "room" }, lavaWanted: true }), /^a lava lake fit for the cast .* mc\.castPortal\(\) here/);
  assert.match(nextWords({ ...base, stoppedBecause: "explored: nothing seen leads on", goldOrDiamondSeen: true }), /need an iron pickaxe/);
  assert.match(nextWords({ ...base, stoppedBecause: "explored: nothing seen leads on" }), /^this cave is seen through, still short iron 4 of 20: on as before/);
  assert.match(nextWords({ ...base, stoppedBecause: "no cave in sight: no cave's open space or mouth is in sight from here (y 64)" }), /^get iron 4 of 20 as before: ore in sight .*call it again when a cave or a cave's mouth comes into sight/);
  // 8j: the body asked the model what can go; nothing more went out.
  assert.match(nextWords({ ...base, stoppedBecause: "the inventory is full" }), /^the body asked what can go and nothing more went out .*mc\.deposit/);
  assert.match(nextWords({ ...base, stoppedBecause: "no pickaxe to spare: 12 uses left on the pickaxes carried: make another (3 cobblestone and 2 sticks at a crafting table) before going on" }), /^make another/);
});

test("a cave heard through the rock: the nearest of its sounds with a way, and the stair's ways toward it", () => {
  assert.equal(caveSoundLead([]), null);
  assert.equal(caveSoundLead([{ what: "stone", direction: "east", distance: 5 }, { what: "zombie", direction: "here", distance: 1 }]), null, "its own digging, a mob on it");
  assert.deepEqual(caveSoundLead([{ what: "bat", direction: "north", distance: 15 }, { what: "zombie", direction: "south-west", distance: 10, height: "below" }]), { direction: "south-west", what: "zombie", distance: 10, height: "below" });
  assert.deepEqual(stairWays("south-west"), ["south", "west"]);
  assert.deepEqual(stairWays("east"), ["east"]);
  assert.deepEqual(stairWays("here"), []);
});

/** Worn pieces by slot (gearDanger.ts Worn). */
const wear = (w: Partial<Record<"head" | "chest" | "legs" | "feet", string>>): { head: string | null; chest: string | null; legs: string | null; feet: string | null } => ({ head: w.head ?? null, chest: w.chest ?? null, legs: w.legs ?? null, feet: w.feet ?? null });
const IRON_CB = wear({ chest: "iron_chestplate", feet: "iron_boots" });
const IRON_CLB = wear({ chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" });
const IRON_ALL = wear({ head: "iron_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" });

test("9d: the gear for the caves: full gear (18 with the shield's 5) vs an iron chestplate and boots vs bare; what makes it full for the fewest iron", () => {
  // Full: an iron chestplate, leggings and boots and a shield (18); all iron and a shield (20); z7d-s3 from 28.8 min.
  assert.deepEqual(caveGear(IRON_CLB, true), { points: 18, full: true, make: [] });
  assert.deepEqual(caveGear(IRON_ALL, true), { points: 20, full: true, make: [] });
  assert.equal(caveGear(wear({ head: "golden_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" }), true).full, true, "the Nether kit's golden helmet over iron, a shield: 20");
  assert.equal(caveGear(wear({ head: "diamond_helmet", chest: "diamond_chestplate", legs: "diamond_leggings", feet: "diamond_boots" }), false).full, true, "diamond all over: 20 without a shield");
  // Not full.
  const cbShield = caveGear(IRON_CB, true);
  assert.equal(cbShield.points, 13);
  assert.equal(cbShield.full, false, "7p's 8 points and a shield: 13, not full gear");
  assert.deepEqual(cbShield.make.map((p) => p.item), ["iron_leggings"]);
  assert.deepEqual(caveGear(IRON_CB, false).make.map((p) => p.item), ["shield", "iron_leggings"], "8 points, no shield: the shield and the leggings (8 iron)");
  assert.deepEqual(caveGear(IRON_ALL, false).make.map((p) => p.item), ["shield"], "all iron, no shield: 15");
  assert.deepEqual(
    caveGear(wear({}), false),
    {
      points: 0,
      full: false,
      make: [
        { item: "shield", iron: 1, points: 5, carried: false },
        { item: "iron_chestplate", iron: 8, points: 6, carried: false },
        { item: "iron_boots", iron: 4, points: 2, carried: false },
        { item: "iron_leggings", iron: 7, points: 5, carried: false }
      ]
    },
    "bare: the body's order, 20 iron"
  );
  assert.deepEqual(caveGear(wear({}), true).make.map((p) => p.item), ["iron_chestplate", "iron_boots", "iron_leggings"], "a shield alone: 5");
  // Leather is replaced; a piece carried and not worn costs no iron.
  assert.deepEqual(caveGear(wear({ chest: "iron_chestplate", legs: "leather_leggings", feet: "iron_boots" }), true).make, [{ item: "iron_leggings", iron: 7, points: 3, carried: false }]);
  assert.deepEqual(caveGear(IRON_CB, true, { iron_leggings: 1 }).make, [{ item: "iron_leggings", iron: 7, points: 5, carried: true }]);
});

test("9d: no gear refused before is let in now (7k, 7p: under 8 points worn is bare, a shield or not)", () => {
  const kinds = [null, "leather", "golden", "chainmail", "iron", "diamond"];
  const piece = (k: string | null, slot: string): string | null => (k ? `${k}_${slot}` : null);
  let cases = 0;
  let raised = 0;
  for (const h of kinds) for (const c of kinds) for (const l of kinds) for (const f of kinds) for (const shield of [false, true]) {
    const worn = { head: piece(h, "helmet"), chest: piece(c, "chestplate"), legs: piece(l, "leggings"), feet: piece(f, "boots") };
    const g = caveGear(worn, shield);
    const armour = g.points - (shield ? 5 : 0);
    const bareBefore = armour < 8;
    cases++;
    if (bareBefore) assert.equal(g.full, false, `${JSON.stringify(worn)} shield ${shield}: bare before, full now`);
    if (!bareBefore && !g.full) raised++;
  }
  assert.equal(cases, 2592);
  assert.ok(raised > 0, "part gear (8 to 17 with the shield) refused now");
});

test("9d: the gate wants full gear, a sword or an axe and food; the refusal says what is missing and what to make first", () => {
  const full = caveGear(IRON_CLB, true);
  const part = caveGear(IRON_CB, true);
  const bare = caveGear(wear({}), false);
  assert.deepEqual(caveKitShort({ gear: full, weapon: true, food: true }), []);
  assert.deepEqual(caveKitShort({ gear: full, weapon: false, food: true }), ["a sword or an axe"]);
  assert.deepEqual(caveKitShort({ gear: full, weapon: true, food: false }), ["food"]);
  assert.deepEqual(caveKitShort({ gear: part, weapon: true, food: true }), ["full gear"]);
  assert.deepEqual(caveKitShort({ gear: part, weapon: false, food: false }), ["full gear", "a sword or an axe", "food"]);
  assert.deepEqual(caveKitShort({ gear: bare, weapon: true, food: false }), ["full gear", "food"]);
  // z1w-s4 from 19.6 min: 18 raw iron, a shield, no armour.
  const z1w = caveKitRefusal({ gear: caveGear(wear({}), true), weapon: true, food: true }, { raw_iron: 18, shield: 1, oak_log: 5 });
  assert.match(z1w, /^not into a cave without full gear \(only in full gear, the owner's rule\): its mobs come in groups and shoot from the dark\. out of full gear: 5 of 18 points \(the armour worn and 5 for a shield\); an iron chestplate \(8 iron\), iron boots \(4 iron\) and iron leggings \(7 iron\) make it 18/);
  assert.match(z1w, /get 1 iron more first \(18 of 19 carried\)/);
  assert.match(z1w, /Until then mine on as before, away from the cave$/);
  assert.match(caveKitRefusal({ gear: part, weapon: true, food: true }, { raw_iron: 9 }), /13 of 18 points .*; iron leggings \(7 iron\) make it 18 .*smelt first: 9 raw iron carried \(mc\.smelt\("raw_iron", 7\), then mc\.craft\("iron_leggings"\)/);
  assert.match(caveKitRefusal({ gear: part, weapon: true, food: true }, { iron_ingot: 7 }), /you carry 7 iron ingots: the body makes and puts on the pieces/);
  assert.match(caveKitRefusal({ gear: caveGear(IRON_CB, true, { iron_leggings: 1 }), weapon: true, food: true }, { iron_leggings: 1 }), /the iron_leggings you carry, put on make it 18 .*; put on the iron_leggings you carry \(mc\.wearArmor\(\)\)/);
  const all = caveKitRefusal({ gear: bare, weapon: false, food: false }, {});
  assert.match(all, /^not into a cave without full gear, a sword or an axe and food /);
  assert.match(all, /no sword or axe carried: make a stone sword first/);
  assert.match(all, /no food carried: .*mc\.gatherFood\(\)/);
  assert.match(caveKitRefusal({ gear: full, weapon: true, food: false }, {}), /^not into a cave without food \(only in full gear, the owner's rule\).*no food carried/);
  assert.doesNotMatch(caveKitRefusal({ gear: full, weapon: true, food: false }, {}), /out of full gear/);
  assert.match(gearRefusal(caveGear(IRON_ALL, false), { iron_ingot: 1 }), /^out of full gear: 15 of 18 points .*; a shield \(1 iron, 6 planks\) make it 18/);
});

test("9d: the cue's words: in full gear the cave first for what is looked for (what is in sight named first); out of it left alone", () => {
  const plain = caveCueText(340, {}, 0);
  assert.equal(
    plain,
    "a cave opened here (in sight: 340 free cells). In full gear a cave is the better way to ore and lava than digging on (far more in sight than from a stair): looking for either, explore this one first: mc.exploreCave({ want: { lava: true } }) for a lava lake for the cast portal, mc.exploreCave({ want: { iron: 20 } }) for iron (coal and diamond alike); it takes what is named with its veins. Not looking for any: mining as before"
  );
  // z7d-s3 at 51.4 min: iron ore 2 in sight (the model was digging down for lava): the iron first, the lava next. 11s: no
  // call for gold unless gold ore is in sight (the golden helmet is the Nether's, no gold searched for in the overworld).
  assert.match(caveCueText(4110, { iron: 2 }, 0), /^a cave opened here \(in sight: 4110 free cells; iron ore 2\)\. .*explore this one first: mc\.exploreCave\(\{ want: \{ iron: 20 \} \}\) for iron, mc\.exploreCave\(\{ want: \{ lava: true \} \}\) for a lava lake for the cast portal \(coal and diamond alike\)/);
  assert.doesNotMatch(caveCueText(4110, { iron: 2 }, 0), /gold/);
  assert.match(caveCueText(512, { iron: 3, coal: 5, gold: 1 }, 14), /^a cave opened here \(in sight: 512 free cells; iron ore 3, coal ore 5, gold ore 1; lava 14\)\. .*first: mc\.exploreCave\(\{ want: \{ lava: true \} \}\) for a lava lake for the cast portal, mc\.exploreCave\(\{ want: \{ gold: 5 \} \}\) for gold, mc\.exploreCave\(\{ want: \{ iron: 20 \} \}\) for iron/);
  // Out of full gear (7k's bare cue raised): what is missing, no call offered.
  const part = kitMissingWords({ gear: caveGear(IRON_CB, true), weapon: true, food: true });
  assert.equal(part, "full gear (13 of 18 points (the armour worn and 5 for a shield); iron leggings (7 iron))");
  const left = unfitCueText(949, { iron: 1 }, 0, { mobs: {}, sealed: null, lies: "north", missing: part });
  assert.equal(
    left,
    'a cave opened here (in sight: 949 free cells; iron ore 1). Caves only in full gear: the cave is left alone until you have full gear (13 of 18 points (the armour worn and 5 for a shield); iron leggings (7 iron)), and mc.exploreCave and walks into it are refused until then; mining as before goes on; it lies north: on away from it (mc.digDown(y, { direction: "south" }))'
  );
  assert.doesNotMatch(left, /mc\.exploreCave\(\{ want/);
  assert.equal(kitMissingWords({ gear: caveGear(IRON_CLB, true), weapon: true, food: false }), "food");
  assert.match(kitMissingWords({ gear: caveGear(wear({}), false), weapon: false, food: true }), /^full gear \(0 of 18 points .*\) and a sword or an axe$/);
  assert.match(unfitCueText(365, {}, 0, { mobs: { skeleton: 2, zombie: 1 }, sealed: 4, lies: "east", missing: part }), /^a cave opened here \(in sight: 365 free cells\); 2 skeletons, 1 zombie in sight: the body sealed the opening \(4 blocks\)\. Caves only in full gear: the cave is left alone/);
  assert.match(unfitCueText(365, {}, 0, { mobs: { skeleton: 1 }, sealed: 2, open: "1 of the opening's cells left open", lies: null, missing: part }), /; 1 skeleton in sight: the body sealed part of the opening \(2 blocks; 1 of the opening's cells left open\)\. Caves only in full gear/);
  assert.match(unfitCueText(365, {}, 0, { mobs: { skeleton: 1 }, sealed: 0, open: "no plain blocks carried", lies: null, missing: part }), /; 1 skeleton in sight, and the opening could not be sealed \(no plain blocks carried\): back up your way, away from them\. Caves only in full gear.*mining as before goes on$/);
});

test("7k: where the cave lies by its far cells; none said when they lie all round", () => {
  assert.equal(caveLies([{ x: 20, y: 18, z: 20 }, { x: 22, y: 18, z: 21 }], { x: 20.5, y: 18, z: 32.5 }), "north");
  assert.equal(caveLies([{ x: 30, y: 18, z: 33 }], { x: 20.5, y: 18, z: 32.5 }), "east");
  assert.equal(caveLies([{ x: 10, y: 18, z: 32 }, { x: 30, y: 18, z: 32 }], { x: 20, y: 18, z: 32 }), null);
  assert.equal(caveLies([], { x: 0, y: 0, z: 0 }), null);
});

test("8s: no part left for danger: the map keeps none, no call is refused near one, the stand by the mobs is picked again once they are gone", async () => {
  // The owner (2026-11-23): danger spots in caves are not avoided specially; mobs move, the bot handles them and flees again.
  for (const gone of ["dangerRecent", "AVOID_REFUSE_NEAR", "AVOID_RADIUS"]) assert.equal(gone in caves, false, `${gone} is gone`);
  const at = world(L);
  const map = new CaveMap({ x: 1, y: 1, z: 1 });
  assert.equal("avoid" in map, false, "no list of parts left");
  assert.equal((map as unknown as { avoided?: unknown }).avoided, undefined, "no avoided()");
  map.look({ x: 1.5, y: 2.62, z: 1.5 }, at, 20000, 64, emptyLook());
  const here = { x: 1.5, y: 1, z: 1.5 };
  const groups = await frontierGroups(map, here);
  const ctx = { here, band: { low: -24, high: 56 }, hostiles: [] as Array<{ x: number; y: number; z: number }> };
  const first = pickStand(groups, map.stands.values(), map, ctx)[0];
  assert.ok(first);
  // A group at that stand, in sight now: it weighs against the stand (the mobs as they are, not a lock).
  const mobs = [0, 1, 2].map((i) => ({ x: first.stand.x + i, y: first.stand.y, z: first.stand.z }));
  const withMobs = pickStand(groups, map.stands.values(), map, { ...ctx, hostiles: mobs });
  const sameWithMobs = withMobs.find((p) => Math.hypot(p.stand.x - first.stand.x, p.stand.y - first.stand.y, p.stand.z - first.stand.z) === 0);
  assert.ok(!sameWithMobs || sameWithMobs.score < first.score, "mobs in sight by it weigh against it");
  // The mobs moved on (none in sight): the same stand first again, as before the danger.
  const again = pickStand(groups, map.stands.values(), map, ctx)[0];
  assert.deepEqual(again.stand, first.stand, "picked again: nothing remembers the danger");
  assert.equal(again.score, first.score);
});

test("compass leads", () => {
  assert.deepEqual(compassVector("north"), { x: 0, z: -1 });
  assert.deepEqual(compassVector("east"), { x: 1, z: 0 });
  assert.equal(compassVector("here"), null);
});

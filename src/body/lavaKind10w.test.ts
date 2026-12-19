// 10w: a lava lake is still lava; a lava fall is none (lavaKind.ts has the owner's word and z10n-s1). The decisions:
// still against flowing, the single source a fall runs out of (a spring), a fall beside a small pool and over a lake,
// the observation's words, the lake memory, mc.stripMine's answers with lava looked for, mc.exploreCave's stop, and
// mc.castPortal's refusal with only a fall in sight.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { renderObservation } from "../brain/render";
import { fakeObservation } from "../brain/testing/fakeBody";
import { EDGE_LAKE_SEEN, lakeFit, lakesOf } from "./caves";
import { fallOnlyWords, isLakeLava, isSpring, LAKE_TOPS, lavaAtOf, lavaNote, lavaWord, onlyFall, sortLava, topGroups, type LavaAt } from "./lavaKind";
import { forgetLavaLakes, lakeBook, lavaLakeLine, lookForLakes } from "./lavaLakes";
import { answerTo, openingOf, type Neighbour } from "./stripPlan";

/** A world of cells "x,y,z" -> "still" | "flowing" (else no lava). */
type Cells = Map<string, "still" | "flowing">;
const at = (cells: Cells): LavaAt => (x, y, z) => cells.get(`${x},${y},${z}`) ?? null;
const put = (cells: Cells, x: number, y: number, z: number, s: "still" | "flowing"): void => void cells.set(`${x},${y},${z}`, s);

/** A lake w by d at level y from (x0, z0), still, two deep. */
function lake(cells: Cells, x0: number, y: number, z0: number, w: number, d: number): void {
  for (let x = x0; x < x0 + w; x++) for (let z = z0; z < z0 + d; z++) {
    put(cells, x, y, z, "still");
    put(cells, x, y - 1, z, "still");
  }
}

/** A spring in a wall at (x, y, z) facing +x: its fall a column of flowing lava from (x+1, y) down to `floor`, spread there. */
function fall(cells: Cells, x: number, y: number, z: number, floor: number): void {
  put(cells, x, y, z, "still");
  for (let fy = y; fy >= floor; fy--) put(cells, x + 1, fy, z, "flowing");
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [0, 2]]) put(cells, x + 1 + dx, floor, z + dz, "flowing");
}

const lavaCells = (cells: Cells): Vec3Like[] => [...cells.keys()].map((k) => {
  const [x, y, z] = k.split(",").map(Number);
  return { x, y, z };
});

test("isSpring: a source a fall or a stream runs out of, alone in the rock, is a spring; a lake's cell that spills is not; a source walled in is a lake's", () => {
  const cells: Cells = new Map();
  fall(cells, 0, 10, 0, 2);
  assert.equal(isSpring({ x: 0, y: 10, z: 0 }, at(cells)), true, "the fall's source in the wall");
  assert.equal(isLakeLava({ x: 0, y: 10, z: 0 }, at(cells)), false);
  // A source in a ceiling, its fall straight under it.
  const ceiling: Cells = new Map();
  put(ceiling, 0, 10, 0, "still");
  for (let y = 9; y >= 2; y--) put(ceiling, 0, y, 0, "flowing");
  assert.equal(isSpring({ x: 0, y: 10, z: 0 }, at(ceiling)), true, "falling lava under it");
  // A lake's edge that spills into a channel: its lake beside it.
  const edge: Cells = new Map();
  lake(edge, 0, 5, 0, 4, 4);
  put(edge, -1, 5, 0, "flowing");
  assert.equal(isSpring({ x: 0, y: 5, z: 0 }, at(edge)), false, "the lake's still lava beside it");
  assert.equal(isLakeLava({ x: 0, y: 5, z: 0 }, at(edge)), true);
  // One block of a lake under the rock (9c's fourth word): nothing runs out of it.
  const walled: Cells = new Map();
  put(walled, 0, 5, 0, "still");
  assert.equal(isSpring({ x: 0, y: 5, z: 0 }, at(walled)), false);
  assert.equal(isLakeLava({ x: 0, y: 5, z: 0 }, at(walled)), true);
  // Still lava under it: a lake's top over its depth, whatever runs beside it.
  const deep: Cells = new Map();
  put(deep, 0, 5, 0, "still");
  put(deep, 0, 4, 0, "still");
  put(deep, 1, 5, 0, "flowing");
  assert.equal(isSpring({ x: 0, y: 5, z: 0 }, at(deep)), false);
  // Flowing lava is never a lake's.
  assert.equal(isLakeLava({ x: 1, y: 9, z: 0 }, at(cells)), false);
  assert.equal(isSpring({ x: 1, y: 9, z: 0 }, at(cells)), false);
});

test("sortLava and lavaWord: flowing only is a fall or a stream; a spring and its fall a fall; a fall beside a small pool a few still; a lake of 8 or more still together a lake; a fall over a lake the lake", () => {
  // Flowing only (z10n-s1: 0 still, 162 flowing): a stream over a floor, its source out of the box.
  const stream: Cells = new Map();
  for (let x = 0; x < 12; x++) put(stream, x, 0, 0, "flowing");
  const s1 = sortLava(lavaCells(stream), at(stream));
  assert.deepEqual([s1.tops.length, s1.springs, s1.flowing], [0, 0, 12]);
  assert.equal(lavaWord(s1), "flowing only: a lava fall or stream, no lake for the cast");
  // A spring and its fall.
  const f: Cells = new Map();
  fall(f, 0, 10, 0, 2);
  const s2 = sortLava(lavaCells(f), at(f));
  assert.deepEqual([s2.tops.length, s2.springs], [0, 1]);
  assert.match(lavaWord(s2), /^a lava fall: flowing from a single source in the rock, no lake for the cast$/);
  // A fall beside a small pool of 3 (a lake's, the rest out of sight): a few still, not a lake yet.
  const pool: Cells = new Map(f);
  for (const z of [4, 5, 6]) put(pool, 3, 2, z, "still");
  const s3 = sortLava(lavaCells(pool), at(pool));
  assert.equal(s3.tops.length, 3);
  assert.equal(s3.springs, 1);
  assert.match(lavaWord(s3), /^3 still at the top: a lake's, the rest of it out of sight$/);
  // A fall over a lake of 4 by 4: the lake counts (the cell under the fall has lava over it: no top).
  const over: Cells = new Map();
  lake(over, 0, 2, 0, 4, 4);
  put(over, -1, 10, 1, "still");
  for (let y = 10; y >= 3; y--) put(over, 0, y, 1, "flowing");
  const s4 = sortLava(lavaCells(over), at(over));
  assert.equal(s4.springs, 1);
  assert.equal(s4.tops.length, 15, "16 tops less the one under the fall");
  assert.equal(lavaWord(s4), "a lava lake: 15 still at its top");
  // Exactly LAKE_TOPS together is a lake; two groups of 4 apart are not.
  assert.equal(LAKE_TOPS, EDGE_LAKE_SEEN, "the size the cast's lakeFit judges from");
  const eight: Cells = new Map();
  for (let x = 0; x < 8; x++) put(eight, x, 0, 0, "still");
  assert.match(lavaWord(sortLava(lavaCells(eight), at(eight))), /^a lava lake: 8 still/);
  const apart: Cells = new Map();
  for (let x = 0; x < 4; x++) {
    put(apart, x, 0, 0, "still");
    put(apart, x + 10, 0, 0, "still");
  }
  assert.match(lavaWord(sortLava(lavaCells(apart), at(apart))), /^8 still at the top/);
  assert.deepEqual(topGroups(sortLava(lavaCells(apart), at(apart)).tops), [4, 4]);
  assert.equal(lavaWord({ tops: [], springs: 0, flowing: 0 }), "");
});

test("the observation's block line: lava with its note (a fall, a lake)", () => {
  const blocks = [
    { name: "deepslate", count: 548, nearest: { x: 0, y: -1, z: 0 }, distance: 1 },
    { name: "lava", count: 11, nearest: { x: 9, y: -1, z: 2 }, distance: 10.2, note: "flowing only: a lava fall or stream, no lake for the cast" }
  ];
  const text = renderObservation(fakeObservation({ blocks }));
  assert.match(text, /lava 11 @9,-1,2 10\.2 \(flowing only: a lava fall or stream, no lake for the cast\)/);
  assert.match(text, /deepslate 548 @0,-1,0 1;/);
});

// ---- with a stand-in bot (the lava block's states 102 to 117, 102 a source) ----

const LAVA = { id: 36, minStateId: 102, maxStateId: 117 };
const STONE = 1;
const AIR = 0;

function standIn(states: Map<string, number>, pos = new Vec3(0, 3, -6)): Bot {
  const k = (p: Vec3): string => `${p.x},${p.y},${p.z}`;
  return {
    entity: { position: pos, height: 1.8 },
    game: { dimension: "overworld" },
    registry: {
      blocksByName: { lava: LAVA },
      blocksByStateId: Object.fromEntries([[AIR, { boundingBox: "empty" }], [STONE, { boundingBox: "block" }], ...Array.from({ length: 16 }, (_, i) => [LAVA.minStateId + i, { boundingBox: "empty" }])])
    },
    // 11z: items() too (castPortal's castMissing, read by the LAVA line).
    inventory: (() => {
      const slots = Array.from({ length: 46 }, (_, i) => (i === 9 ? { name: "water_bucket", count: 1 } : i === 10 ? { name: "bucket", count: 1 } : null));
      return { slots, items: () => slots.filter((s) => s !== null) };
    })(),
    world: { getBlockStateId: (p: Vec3) => states.get(k(p)) ?? AIR },
    blockAt: () => null,
    findBlocks: ({ maxDistance }: { maxDistance: number }) =>
      [...states.entries()]
        .filter(([, id]) => id >= LAVA.minStateId && id <= LAVA.maxStateId)
        .map(([key]) => new Vec3(...(key.split(",").map(Number) as [number, number, number])))
        .filter((p) => p.distanceTo(pos) <= maxDistance),
    on: () => undefined,
    once: () => undefined,
    emit: () => true
  } as unknown as Bot;
}

/** The cells as the world's state ids: a source 102, flowing 103 on; stone where `rock` says. */
function statesOf(cells: Cells, rock: Vec3Like[] = []): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of rock) out.set(`${r.x},${r.y},${r.z}`, STONE);
  for (const [k, s] of cells) out.set(k, s === "still" ? LAVA.minStateId : LAVA.minStateId + 3);
  return out;
}

test("lavaAtOf and lavaNote read the world's states: the fall's note, the lake's", () => {
  const f: Cells = new Map();
  fall(f, 0, 10, 0, 2);
  const bot = standIn(statesOf(f, [{ x: 0, y: 11, z: 0 }]));
  assert.equal(lavaAtOf(bot)(0, 10, 0), "still");
  assert.equal(lavaAtOf(bot)(1, 5, 0), "flowing");
  assert.equal(lavaAtOf(bot)(0, 11, 0), null);
  assert.match(lavaNote(bot, lavaCells(f)), /^a lava fall: flowing from a single source/);
  const l: Cells = new Map();
  lake(l, 0, 2, 0, 4, 4);
  assert.equal(lavaNote(standIn(statesOf(l)), lavaCells(l)), "a lava lake: 16 still at its top");
});

test("the lake memory keeps no spring: a fall's source seen is no lake, nor offered as lava seen; a lake beside a fall is kept", () => {
  // The spring's top has air over it here (a source in a floor's lip): kept before 10w as a lake of one, offered "partly".
  const f: Cells = new Map();
  fall(f, 0, 3, 0, 0);
  const bot = standIn(statesOf(f));
  forgetLavaLakes(bot);
  assert.equal(lookForLakes(bot, { mode: "open" }), 0);
  assert.equal(lakeBook(bot).lakes.length, 0);
  assert.equal(lavaLakeLine(bot), "", "no LAVA line for a fall");
  // A lake of 4 by 4 beside the fall: kept, offered.
  const both: Cells = new Map(f);
  lake(both, 6, 0, 4, 4, 4);
  const bot2 = standIn(statesOf(both));
  forgetLavaLakes(bot2);
  assert.equal(lookForLakes(bot2, { mode: "open" }), 16);
  assert.equal(lakeBook(bot2).lakes.length, 1);
  assert.match(lavaLakeLine(bot2), /^LAVA seen: \(\d+, 0, \d+\), 16 still lava seen/);
});

/** The opened cell `c`'s neighbours: the named ones, rock elsewhere; lava with its lake flag. */
function around(c: Vec3Like, named: Record<string, { name: string; lake?: boolean }>): Neighbour[] {
  const out: Neighbour[] = [];
  for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
    const p = { x: c.x + dx, y: c.y + dy, z: c.z + dz };
    const n = named[`${p.x},${p.y},${p.z}`];
    out.push({ at: p, name: n?.name ?? "deepslate", ...(n?.lake !== undefined ? { lake: n.lake } : {}) });
  }
  return out;
}

test("mc.stripMine with lava looked for: a lake's lava under the way is found and over it climbed to; a fall or a stream (flowing, a spring) is sealed as any lava, its words saying so", () => {
  const none = (): boolean => false;
  const feet = { x: 0, y: -54, z: 0 };
  // Under the way: the deep lake's still top, found; a stream's flowing lava, sealed.
  const lakeUnder = openingOf(feet, around(feet, { "0,-55,0": { name: "lava", lake: true } }), none);
  assert.equal(answerTo(lakeUnder, "feet", true).act, "lake");
  const streamUnder = openingOf(feet, around(feet, { "0,-55,0": { name: "lava", lake: false } }), none);
  const s = answerTo(streamUnder, "feet", true);
  assert.equal(s.act, "seal");
  assert.match(s.why, /^lava in the floor ahead at \(0, -55, 0\) \(flowing: a lava fall or stream, no lake\)$/);
  // Lava not looked for: sealed as before, no words of a fall.
  assert.equal(answerTo(streamUnder, "feet", false).why, "lava in the floor ahead at (0, -55, 0)");
  // Beside the way at the feet: a fall's flowing lava sealed; a lake's still lava climbed to.
  const fallBeside = openingOf(feet, around(feet, { "1,-54,0": { name: "lava", lake: false } }), none);
  const f = answerTo(fallBeside, "feet", true);
  assert.equal(f.act, "seal");
  assert.match(f.why, /flowing: a lava fall or stream, no lake/);
  const lakeBeside = openingOf(feet, around(feet, { "1,-54,0": { name: "lava", lake: true } }), none);
  assert.equal(answerTo(lakeBeside, "feet", true).act, "climb");
  // Both: climbed to, toward the lake's lava only.
  const both = openingOf(feet, around(feet, { "1,-54,0": { name: "lava", lake: false }, "0,-53,0": { name: "lava", lake: true } }), none);
  assert.deepEqual(both.lakeLava, [{ x: 0, y: -53, z: 0 }]);
  const b = answerTo(both, "feet", true);
  assert.equal(b.act, "climb");
  assert.match(b.why, /^lava at \(0, -53, 0\), at or over/);
  // Lava with no flag (the tests and callers before 10w): a lake's, as before.
  assert.equal(answerTo(openingOf(feet, around(feet, { "0,-55,0": { name: "lava" } }), none), "feet", true).act, "lake");
});

test("mc.exploreCave stops only at a lake: a spring's top and a pool beside a fall make no lake fit for the cast; 12 still together do (room)", () => {
  // CaveMap keeps still tops only (caves.test: flowing lava is a hazard); a fall's source with air over it is one top.
  const tops = [{ x: 0, y: 3, z: 0 }, { x: 3, y: 0, z: 4 }, { x: 3, y: 0, z: 5 }, { x: 3, y: 0, z: 6 }];
  const lakes = lakesOf(tops, { x: 0, y: 1, z: -4 });
  assert.deepEqual(lakes.map((l) => l.still), [3, 1]);
  for (const l of lakes) assert.equal(lakeFit(l, () => null), null);
  const big: Vec3Like[] = [];
  for (let x = 0; x < 4; x++) for (let z = 0; z < 3; z++) big.push({ x, y: 0, z });
  assert.equal(lakeFit(lakesOf(big, { x: 0, y: 1, z: -4 })[0], () => null), "room");
});

test("mc.castPortal's search with only a fall in sight: no lake, said at once with the next step (a lake seen before, else the strip mine)", () => {
  assert.equal(onlyFall({ lakeTops: 0, flowing: 162, springs: 0 }), true, "z10n-s1");
  assert.equal(onlyFall({ lakeTops: 0, flowing: 30, springs: 1 }), true);
  assert.equal(onlyFall({ lakeTops: 0, flowing: 0, springs: 1 }), true);
  assert.equal(onlyFall({ lakeTops: 3, flowing: 162, springs: 1 }), false, "a lake's still lava seen: the search as before");
  assert.equal(onlyFall({ lakeTops: 0, flowing: 0, springs: 0 }), false, "nothing seen: the search as before (down to the lakes, the lava heard)");
  const words = fallOnlyWords({ flowing: 162, springs: 0, done: [], far: "" });
  assert.match(words, /^no lava lake for the cast in sight: only flowing lava \(162 blocks in sight\), a lava fall or stream, no lake; the cast needs a lake's still lava, several blocks together at their top\./);
  assert.match(words, /Next: mc\.stripMine\(\{ want: \{ lava: true \} \}\) .*then mc\.castPortal\(\) there\.$/);
  const far = fallOnlyWords({ flowing: 40, springs: 1, done: ["to the lava lake seen before at (1, 2, 3): no way there in 20 s (not reached)"], far: " Next: a lava lake fit for the cast was seen at (5, -55, 9): mc.goTo there, then mc.castPortal() there." });
  assert.match(far, /\(40 blocks in sight, from a single source in the rock\)/);
  assert.match(far, /\(to the lava lake seen before at \(1, 2, 3\): no way there in 20 s \(not reached\)\)\. Next: a lava lake fit for the cast was seen at/);
  assert.doesNotMatch(far, /stripMine/);
});

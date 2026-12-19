// 22c (docs/phases/22c.md): the pure reads of portalPocket.ts and escape_lava's wall in a pocket, on z22c's portal: the frame
// obsidian at x 47 and 50 (y 36 to 40) and at y 36 and 40 (x 47 to 50), the portal's cells x 48 to 49, y 37 to 39, z -91
// (axis x), netherrack under y 37, air elsewhere.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import type { CellInfo, Lookup } from "./lavaFlow";
import { lavaExitKnobs, planWays, type WayOptions } from "./lavaEscape";
import { lavaBesideCells, lavaComesInto, lavaSpreadsTo, lavaThroughPortal, pocketKnobs, pocketOut, pocketStand, pocketWay, portalCollapse, underALavaFall } from "./portalPocket";

const EMPTY = new Set(["air", "cave_air", "lava", "fire", "nether_portal"]);
const at = (x: number, y: number, z: number): string => `${x},${y},${z}`;
const V = (x: number, y: number, z: number): Vec3 => new Vec3(x, y, z);

/** z22c's portal and its floor; `extra` over it ("lava" a source, "lava:N" flowing at level N, "portal:z" a portal of axis z). */
function place(extra: Record<string, string> = {}, drop = false): Lookup {
  const c: Record<string, string> = {};
  // The drop west of the portal (z22c: the floor at y 36 ends at x 47, one lower beyond, where the lava runs off).
  if (drop) for (let x = 40; x <= 46; x++) for (let z = -97; z <= -85; z++) c[at(x, 36, z)] = "air";
  for (let x = 47; x <= 50; x++) for (let y = 36; y <= 40; y++) c[at(x, y, -91)] = "obsidian";
  for (let x = 48; x <= 49; x++) for (let y = 37; y <= 39; y++) c[at(x, y, -91)] = "nether_portal";
  Object.assign(c, extra);
  return (p: Vec3): CellInfo => {
    const raw = c[at(p.x, p.y, p.z)] ?? (p.y < 37 ? "netherrack" : "air");
    const [name, arg] = raw.split(":");
    const level = name === "lava" && arg ? Number(arg) : 0;
    const axis = name === "nether_portal" ? (arg ?? "x") : undefined;
    return {
      name,
      boundingBox: EMPTY.has(name) ? "empty" : "block",
      metadata: level,
      getProperties: () => (name === "lava" ? { level } : axis ? { axis } : {})
    };
  };
}

test("22c cover: lava with lava over it is a fall's landing (or the fall), lava with none over it is not", () => {
  const w = place({ [at(48, 37, -92)]: "lava:8", [at(48, 38, -92)]: "lava:8", [at(47, 37, -92)]: "lava:1" });
  assert.equal(underALavaFall(w, V(48, 37, -92)), true);
  assert.equal(underALavaFall(w, V(47, 37, -92)), false);
  assert.equal(underALavaFall(w, V(49, 37, -92)), false);
});

test("22c frame: a frame block beside the portal along its axis, over or under it brings all six cells down; one in front of it or a corner does not", () => {
  const w = place();
  for (const dug of [V(50, 37, -91), V(47, 39, -91), V(49, 36, -91), V(48, 40, -91)]) assert.equal(portalCollapse(w, dug).length, 6, String(dug));
  // In front of the portal (along z, across its axis), and the frame's corner (no portal block beside it).
  assert.deepEqual(portalCollapse(w, V(49, 37, -92)), []);
  assert.deepEqual(portalCollapse(w, V(50, 36, -91)), []);
  assert.deepEqual(portalCollapse(w, V(52, 37, -91)), []);
  // A portal of axis z: its frame lies along z.
  const z = place({ [at(48, 37, -91)]: "nether_portal:z", [at(49, 37, -91)]: "nether_portal:z", [at(48, 38, -91)]: "nether_portal:z", [at(49, 38, -91)]: "nether_portal:z", [at(48, 39, -91)]: "nether_portal:z", [at(49, 39, -91)]: "nether_portal:z" });
  assert.deepEqual(portalCollapse(z, V(50, 37, -91)), []);
  assert.ok(portalCollapse(z, V(49, 37, -92)).length > 0);
});

test("22c frame: z22c's death, the frame block east of the bot dug with the lava in front of the cells at the head's height: onto the bot", () => {
  // The lava as the covers left it: the falls at x 48 landed at the head's height and ran into the cells in front of the east column.
  const lava = { [at(48, 38, -92)]: "lava:8", [at(49, 38, -92)]: "lava:1", [at(49, 37, -92)]: "lava:8", [at(48, 38, -90)]: "lava:8", [at(49, 38, -90)]: "lava:1", [at(49, 37, -90)]: "lava:8", [at(48, 37, -92)]: "cobblestone", [at(48, 37, -90)]: "cobblestone" };
  const w = place(lava);
  const bot = { x: 49.5, y: 37, z: -90.5 };
  const read = lavaThroughPortal(w, V(50, 37, -91), bot, "the_nether");
  assert.equal(read.opened.length, 6);
  assert.ok(read.lava.length >= 4, JSON.stringify(read.lava));
  assert.match(read.onto ?? "", /frame block of the lit portal at .*its 6 cells open.*runs in and on into the cell of the (feet|head)/);
  // The same block with no lava beside the portal's cells: nothing comes in.
  const dry = lavaThroughPortal(place(), V(50, 37, -91), bot, "the_nether");
  assert.equal(dry.onto, null);
  assert.deepEqual(dry.lava, []);
  // A block that is no frame (in front of the portal): no portal read at all.
  assert.deepEqual(lavaThroughPortal(w, V(50, 37, -92), bot, "the_nether").opened, []);
  // Lava beside the cells counted once each, never a portal cell itself.
  assert.deepEqual(lavaBesideCells(w, portalCollapse(w, V(50, 37, -91))).map(String).sort(), ["(48, 38, -90)", "(48, 38, -92)", "(49, 37, -90)", "(49, 37, -92)", "(49, 38, -90)", "(49, 38, -92)"]);
});

test("22c wall: in the opened portal's cell under the frame's top, no pillar and no step: the lava beside the feet walled off too, the line's wall the head's alone", () => {
  // After the frame block (50, 37, -91) went: the portal's cells lava, the hole east of the feet lava, the bot in the east column.
  const after = place({
    [at(48, 37, -91)]: "lava:2", [at(48, 38, -91)]: "lava:8", [at(48, 39, -91)]: "lava:8", [at(49, 37, -91)]: "lava:2", [at(49, 38, -91)]: "lava:8", [at(49, 39, -91)]: "lava:8",
    [at(50, 37, -91)]: "lava:3", [at(49, 37, -92)]: "lava:8", [at(49, 38, -92)]: "lava:1", [at(49, 39, -92)]: "lava:8", [at(48, 38, -92)]: "lava:8",
    [at(49, 37, -90)]: "cobblestone", [at(49, 38, -90)]: "cobblestone", [at(48, 37, -90)]: "cobblestone", [at(48, 38, -90)]: "cobblestone", [at(50, 37, -90)]: "cobblestone", [at(50, 38, -90)]: "cobblestone",
    [at(51, 38, -91)]: "air", [at(51, 39, -91)]: "air", [at(51, 37, -91)]: "netherrack"
  });
  const opts: WayOptions = { blocks: true, maxPillar: 3, digMs: () => 42000, dimension: "the_nether", here: { x: 49.5, y: 37, z: -90.5 } };
  const feet = V(49, 37, -91);
  const saved = { ...pocketKnobs };
  const savedExit = { ...lavaExitKnobs };
  try {
    pocketKnobs.wall = false;
    const line = planWays(after, feet, opts).find((w) => w.kind === "wall");
    assert.ok(line && line.kind === "wall");
    assert.ok(line.cells.every((c) => c.y >= 38), `the line's wall at the head and over it only: ${line.cells.map(String).join(" ")}`);
    pocketKnobs.wall = true;
    const fix = planWays(after, feet, opts).find((w) => w.kind === "wall");
    assert.ok(fix && fix.kind === "wall");
    const cells = fix.cells.map(String);
    // Every cell the lava comes in by, from the bottom up: each with a block beside it to place against, or one walled before
    // it ((49, 38, -92), lava round it, over (49, 37, -92)).
    assert.deepEqual(cells.sort(), ["(48, 37, -91)", "(48, 38, -91)", "(49, 37, -92)", "(49, 38, -92)", "(49, 39, -91)", "(50, 37, -91)"]);
    assert.ok(fix.pocket);
    const ys = fix.cells.map((c) => c.y);
    assert.deepEqual(ys, [...ys].sort((a, b) => a - b), "the wall from the bottom up");
    // The same at the escape's start, the lava not yet in the dug cell east of the feet (it runs in from the feet's): a pocket.
    const start = place({
      [at(48, 37, -91)]: "lava:2", [at(48, 38, -91)]: "lava:8", [at(48, 39, -91)]: "lava:8", [at(49, 37, -91)]: "lava:2", [at(49, 38, -91)]: "lava:8", [at(49, 39, -91)]: "lava:8",
      [at(50, 37, -91)]: "air", [at(49, 37, -92)]: "lava:8", [at(49, 38, -92)]: "lava:1", [at(49, 39, -92)]: "lava:8", [at(48, 38, -92)]: "lava:8",
      [at(49, 37, -90)]: "cobblestone", [at(49, 38, -90)]: "cobblestone", [at(48, 37, -90)]: "cobblestone", [at(48, 38, -90)]: "cobblestone", [at(50, 37, -90)]: "cobblestone", [at(50, 38, -90)]: "cobblestone",
      [at(51, 38, -91)]: "air", [at(51, 39, -91)]: "air", [at(51, 37, -91)]: "netherrack"
    });
    const early = planWays(start, feet, opts).find((w) => w.kind === "wall");
    assert.ok(early && early.kind === "wall" && early.pocket && early.cells.some((c) => c.y === 37), `the start: the pocket's wall: ${early && early.kind === "wall" ? early.cells.map(String).join(" ") : "none"}`);
    // No roof two or three over the feet (the frame's top gone): no pocket, the line's wall.
    const roofless = (p: Vec3): ReturnType<Lookup> => (p.x === 49 && p.z === -91 && p.y === 40 ? { name: "air", boundingBox: "empty" } : start(p));
    const side = planWays(roofless, feet, opts).find((w) => w.kind === "wall");
    assert.ok(!side || (side.kind === "wall" && !side.pocket), `no roof: the line's wall: ${side && side.kind === "wall" ? side.cells.map(String).join(" ") : "none"}`);
  } finally {
    Object.assign(pocketKnobs, saved);
    Object.assign(lavaExitKnobs, savedExit);
  }
});

/** z22c on its arrival: a fall down each face of the portal's west column (x 48), landed on the floor and run off west to the drop. */
function arrival(extra: Record<string, string> = {}): Lookup {
  const c: Record<string, string> = {};
  for (const z of [-92, -90]) {
    for (let y = 37; y <= 40; y++) c[at(48, y, z)] = "lava:8";
    c[at(48, 41, z)] = "lava:1";
    c[at(47, 37, z)] = "lava:1";
    c[at(46, 37, z)] = "lava:2";
    c[at(46, 36, z)] = "lava:8";
  }
  c[at(48, 41, -91)] = "lava:8";
  return place({ ...c, ...extra }, true);
}

test("22c way: the lava runs where the game runs it: a landing only to its nearest drop, a fall and running lava over lava to no side, a source to the sides", () => {
  const w = arrival();
  // The landing in front of the west column runs west only (its drop two off); the cell in front of the east column takes none.
  assert.deepEqual(lavaSpreadsTo(w, V(48, 37, -92), "the_nether").map(String), []);
  assert.deepEqual(lavaSpreadsTo(arrival({ [at(47, 37, -92)]: "air" }), V(48, 37, -92), "the_nether").map(String), ["(47, 37, -92)"]);
  // The fall over its landing: no side.
  assert.deepEqual(lavaSpreadsTo(w, V(48, 38, -92), "the_nether"), []);
  // With no drop anywhere near, a landing runs every open way (the portal's cell takes none).
  const flat = place({ [at(48, 37, -92)]: "lava:8", [at(48, 38, -92)]: "lava:8" });
  assert.deepEqual(lavaSpreadsTo(flat, V(48, 37, -92), "the_nether").map(String).sort(), ["(47, 37, -92)", "(48, 37, -93)", "(49, 37, -92)"]);
  // A source over lava runs to the sides; flowing lava at the end of its run (level 7 in the Nether) to none.
  const src = place({ [at(52, 37, -95)]: "lava", [at(52, 36, -95)]: "lava" });
  assert.equal(lavaSpreadsTo(src, V(52, 37, -95), "the_nether").length, 4);
  assert.deepEqual(lavaSpreadsTo(place({ [at(52, 37, -95)]: "lava:7" }), V(52, 37, -95), "the_nether"), []);
  assert.equal(lavaComesInto(w, V(49, 37, -92), "the_nether"), false);
  assert.equal(lavaComesInto(flat, V(49, 37, -92), "the_nether"), true);
});

test("22c way: z22c's arrival: out of the portal past the falls, through the east column and its face, to the first cell with no running lava round it", () => {
  const w = arrival();
  // In front of the east column: a stand (the falls beside it run to no side), not yet out (running lava round it).
  assert.equal(pocketStand(w, V(49, 37, -92), "the_nether"), true);
  assert.equal(pocketOut(w, V(49, 37, -92)), false);
  assert.equal(pocketOut(w, V(50, 37, -92)), true);
  // From the west column (the test's arrival) and from the east one (the run's).
  // (The two faces are alike: the way out by the south face, the first side looked at.)
  assert.deepEqual(pocketWay(w, V(48, 37, -91), "the_nether")?.map(String), ["(49, 37, -91)", "(49, 37, -90)", "(50, 37, -90)"]);
  assert.deepEqual(pocketWay(w, V(49, 37, -91), "the_nether")?.map(String), ["(49, 37, -90)", "(50, 37, -90)"]);
  // The south face shut (a block in front of the east column): by the north face.
  assert.deepEqual(pocketWay(arrival({ [at(49, 37, -90)]: "netherrack", [at(49, 38, -90)]: "netherrack" }), V(49, 37, -91), "the_nether")?.map(String), ["(49, 37, -92)", "(50, 37, -92)"]);
  // The line's covers on the landings: the falls land a block higher and run into the cells in front of the bot: no way on foot.
  const covered = arrival({ [at(48, 37, -92)]: "cobblestone", [at(48, 37, -90)]: "cobblestone", [at(49, 38, -92)]: "lava:1", [at(49, 37, -92)]: "lava:8", [at(49, 38, -90)]: "lava:1", [at(49, 37, -90)]: "lava:8" });
  assert.equal(pocketWay(covered, V(49, 37, -91), "the_nether"), null);
  // A landing with no drop near runs into the cell in front of the east column: no stand there.
  const flat = place({ [at(48, 37, -92)]: "lava:8", [at(48, 38, -92)]: "lava:8", [at(48, 37, -90)]: "lava:8", [at(48, 38, -90)]: "lava:8" });
  assert.equal(pocketStand(flat, V(49, 37, -92), "the_nether"), false);
  assert.equal(pocketWay(flat, V(49, 37, -91), "the_nether"), null);
});

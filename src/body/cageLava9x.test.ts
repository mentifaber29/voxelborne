// Round 9x (docs/phases/9x.md): the blaze cage's lava fill planned (cageLava.ts). On z9d's throne as the server holds it
// after the 9n fixture is cloned in place and its lava has settled (the fixture 9x-throne-live, read by the bot on server 8),
// in memory with the body's own sight (vanilla.ts faceSight over prismarine-world, as the skill reads it), and in small
// built worlds with the cell sight (cagePlan.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { cellSight, interiorOf, key, kindOf, planFor, type CellKind, type V3 } from "./cagePlan";
import { SOURCES_MAX, drained, feedBox, lavaFeeds, lavaIn, lavaWatched, nextLavaFill, onRim, standSafe, standable, type LavaCellInfo, type LavaLookup } from "./cageLava";
import { readSite } from "./testing/siteFixture";
import { siteWorld } from "./testing/siteWorld";
import { faceSight } from "./vanilla";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")(require("prismarine-registry")("1.21.11"));
/* eslint-enable @typescript-eslint/no-require-imports */

const SPAWNER: V3 = { x: -1448, y: 63, z: -1155 };
const ROOM = interiorOf(SPAWNER, 3);

function fullCube(b: { boundingBox?: string; shapes?: number[][] } | null): boolean {
  return !!b && b.boundingBox === "block" && Array.isArray(b.shapes) && b.shapes.length === 1 && b.shapes[0].join() === "0,0,0,1,1,1";
}

function liveThrone(): { world: ReturnType<typeof siteWorld>; lookup: LavaLookup; sight: (eye: V3, support: V3, face: V3) => boolean; set: (p: V3, state: string) => void } {
  const world = siteWorld(readSite("9x-throne-live"), () => "minecraft:air");
  const lookup: LavaLookup = (p) => {
    const b = world.getBlock(new Vec3(p.x, p.y, p.z)) as unknown as { name: string; getProperties(): Record<string, unknown>; boundingBox: string; shapes: number[][] } | null;
    if (!b) return null;
    return { name: b.name, level: b.name === "lava" ? Number(b.getProperties().level) : null, full: fullCube(b) };
  };
  const sight = (eye: V3, support: V3, face: V3): boolean => "sight" in faceSight(world as never, new Vec3(eye.x, eye.y, eye.z), new Vec3(support.x, support.y, support.z), new Vec3(face.x, face.y, face.z));
  const set = (p: V3, state: string): void => world.setBlockStateId(new Vec3(p.x, p.y, p.z), BlockFor.fromString(state, 0).stateId as number);
  return { world, lookup, sight, set };
}

test("z9d's throne as the server holds it: lava in the room, its walls and roof; the line's plan names it (lavaInside)", () => {
  const { lookup } = liveThrone();
  const inAir = lavaIn(lookup, ROOM);
  const watched = lavaWatched(lookup, ROOM);
  assert.ok(inAir.length >= 30, `lava in the room's air: ${inAir.length}`);
  assert.ok(watched.length > inAir.length, "more in its walls and roof");
  const plan = planFor((x, y, z) => {
    const i = lookup({ x, y, z });
    return i ? { name: i.name, full: i.full } : null;
  }, SPAWNER, 3);
  assert.ok(plan.lavaInside.length >= 30, "the cage's plan sees it");
});

test("the throne's lava traced to its sources: the delta's pool at y 66 over the room, none from beyond the box", () => {
  const { lookup } = liveThrone();
  const feeds = lavaFeeds(lookup, ROOM);
  assert.equal(feeds.beyond, null);
  assert.ok(feeds.sources.length >= 14 && feeds.sources.length <= SOURCES_MAX, `sources ${feeds.sources.length}`);
  for (const s of feeds.sources) {
    assert.equal(s.y, 66, `a source at ${key(s)}`);
    assert.equal(lookup(s)?.level, 0);
  }
  // The roof's over the room's air among them (the room's x -1450..-1446, z -1157..-1153).
  const roof = feeds.sources.filter((s) => s.x >= ROOM.x0 && s.x <= ROOM.x1 && s.z >= ROOM.z0 && s.z <= ROOM.z1);
  assert.ok(roof.length >= 12, `roof sources ${roof.length}`);
});

test("the throne sealed in memory: each source filled from a stand not beside lava, the rest drained, dry within 24 blocks", () => {
  const { lookup, sight, set } = liveThrone();
  let from: V3 = { x: -1444, y: 67, z: -1149 };
  let fills = 0;
  const stands: string[] = [];
  for (let round = 0; round < 60 && lavaWatched(lookup, ROOM).length; round++) {
    const feeds = lavaFeeds(lookup, ROOM);
    assert.equal(feeds.beyond, null);
    if (feeds.sources.length) {
      const fill = nextLavaFill(lookup, sight, feeds.sources, from);
      assert.ok(fill, `a fill for ${feeds.sources.map(key).join(" ")}`);
      // The stand: a full floor that does not burn, the body's cells open, no lava at the body's height round it nor over it.
      assert.ok(standable(lookup, fill.stand) && standSafe(lookup, fill.stand), `the stand ${key(fill.stand)}`);
      assert.ok(lookup(fill.support)?.full && lookup(fill.support)?.name !== "lava");
      assert.equal(lookup(fill.cell)?.level, 0, "a source");
      set(fill.cell, "minecraft:cobblestone");
      stands.push(key(fill.stand));
      from = fill.stand;
      fills++;
    }
    for (const k of drained(lookup, ROOM)) {
      const [x, y, z] = k.split(",").map(Number);
      set({ x, y, z }, "minecraft:air");
    }
  }
  assert.deepEqual(lavaWatched(lookup, ROOM), [], "dry");
  assert.ok(fills >= 14 && fills <= 24, `${fills} blocks`);
  // From the pool's rims and the blocks it placed, all above the room (none in its air: the lava's).
  assert.ok(stands.every((s) => Number(s.split(",")[1]) === 67), stands.join(" "));
});

// --- small built worlds ---

/** A world of cells: stone at y <= 59, air above, what is set. */
function built(cells: Record<string, string>): { lookup: LavaLookup; kindAt: (p: V3) => CellKind } {
  const info = (p: V3): LavaCellInfo => {
    const s = cells[key(p)] ?? (p.y <= 59 ? "stone" : "air");
    const m = /^lava(\d+)$/.exec(s);
    if (m) return { name: "lava", level: Number(m[1]), full: false };
    return { name: s, level: null, full: s !== "air" && s !== "fence" };
  };
  return { lookup: (p) => info(p), kindAt: (p) => (cells[key(p)] === "fence" ? "fence" : kindOf(info(p))) };
}

const fill3 = (cells: Record<string, string>, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, what: string): void => {
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) cells[key({ x, y, z })] = what;
};

test("a stand beside lava at the body's height is not one; a pool's rim one lower is, placed sneaking; lava over the head is not", () => {
  const cells: Record<string, string> = {};
  fill3(cells, -3, 3, 60, 60, -3, 3, "stone");
  cells[key({ x: 1, y: 61, z: 0 })] = "lava0";
  const { lookup } = built(cells);
  assert.equal(standSafe(lookup, { x: 0, y: 61, z: 0 }), false, "lava beside the feet");
  assert.equal(standSafe(lookup, { x: 0, y: 61, z: 1 }), false, "lava beside the feet, a corner");
  assert.equal(standSafe(lookup, { x: -1, y: 61, z: 0 }), true, "two off");
  // The rim: the lava one below beside the floor block.
  const rim: Record<string, string> = {};
  fill3(rim, -3, 3, 60, 60, -3, 3, "stone");
  rim[key({ x: 1, y: 60, z: 0 })] = "lava0";
  const r = built(rim);
  assert.equal(standSafe(r.lookup, { x: 0, y: 61, z: 0 }), true);
  assert.equal(onRim(r.lookup, { x: 0, y: 61, z: 0 }), true);
  assert.equal(onRim(r.lookup, { x: -2, y: 61, z: 0 }), false);
  // Over the head within 3.
  const over: Record<string, string> = {};
  fill3(over, -3, 3, 60, 60, -3, 3, "stone");
  over[key({ x: 0, y: 64, z: 0 })] = "lava0";
  assert.equal(standSafe(built(over).lookup, { x: 0, y: 61, z: 0 }), false);
  // Magma is no floor to stand on for it.
  const magma: Record<string, string> = {};
  fill3(magma, -3, 3, 60, 60, -3, 3, "stone");
  magma[key({ x: 0, y: 60, z: 0 })] = "magma_block";
  assert.equal(standable(built(magma).lookup, { x: 0, y: 61, z: 0 }), false);
});

/** A spawner's throne: the floor at y 60 round (0, 61, 0), the room x/z -2..2, y 61..63, a brick ring at the walls' feet (x/z ±3, y 61), its tops a stand. */
function throne(): Record<string, string> {
  const cells: Record<string, string> = {};
  fill3(cells, -6, 6, 60, 60, -6, 6, "nether_bricks");
  for (let x = -3; x <= 3; x++) for (const z of [-3, 3]) cells[key({ x, y: 61, z })] = "nether_bricks";
  for (let z = -3; z <= 3; z++) for (const x of [-3, 3]) cells[key({ x, y: 61, z })] = "nether_bricks";
  cells[key({ x: 0, y: 61, z: 0 })] = "spawner";
  return cells;
}
const THRONE_ROOM = interiorOf({ x: 0, y: 61, z: 0 }, 3);

test("lava falling into the room from a source over its roof: the source traced and filled from the shelf it lies on", () => {
  const cells = throne();
  // A shelf over the room's east part at y 64 (the roof's level), a source on it over the room's air, falling to the floor.
  fill3(cells, 1, 5, 64, 64, -2, 2, "basalt");
  cells[key({ x: 2, y: 64, z: 0 })] = "lava0";
  for (const y of [61, 62, 63]) cells[key({ x: 2, y, z: 0 })] = "lava8";
  cells[key({ x: 1, y: 61, z: 0 })] = "lava1";
  cells[key({ x: 2, y: 61, z: 1 })] = "lava1";
  cells[key({ x: 2, y: 61, z: -1 })] = "lava1";
  const { lookup, kindAt } = built(cells);
  const feeds = lavaFeeds(lookup, THRONE_ROOM);
  assert.deepEqual(feeds.sources, [{ x: 2, y: 64, z: 0 }]);
  const fill = nextLavaFill(lookup, cellSight(kindAt), feeds.sources, { x: 6, y: 61, z: 0 });
  assert.ok(fill, "a fill");
  assert.ok(standSafe(lookup, fill.stand), key(fill.stand));
  assert.equal(fill.stand.y, 65, "on the shelf");
  assert.deepEqual(fill.cell, { x: 2, y: 64, z: 0 });
});

test("a source beside the spawner: filled from outside the throne's ring over the flow on its floor, not from in the room", () => {
  const cells = throne();
  cells[key({ x: 1, y: 61, z: 0 })] = "lava0";
  // Its flow over the room's floor (the Nether's: a level a block).
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) if (!(x === 0 && z === 0) && !(x === 1 && z === 0)) cells[key({ x, y: 61, z })] = `lava${Math.min(7, Math.abs(x - 1) + Math.abs(z))}`;
  const { lookup, kindAt } = built(cells);
  const feeds = lavaFeeds(lookup, THRONE_ROOM);
  assert.deepEqual(feeds.sources, [{ x: 1, y: 61, z: 0 }]);
  const fill = nextLavaFill(lookup, cellSight(kindAt), feeds.sources, { x: 5, y: 61, z: 0 });
  assert.ok(fill, "a fill");
  assert.ok(standSafe(lookup, fill.stand));
  assert.ok(Math.max(Math.abs(fill.stand.x), Math.abs(fill.stand.z)) >= 3, `outside the room's air: ${key(fill.stand)}`);
  // Without the spawner's side to place against (a block of the floor's alone), from the ring's top: the floor's top under it in sight over the ring.
  cells[key({ x: 0, y: 61, z: 0 })] = "air";
  cells[key({ x: 0, y: 61, z: 0 })] = "lava1";
  const b = built(cells);
  const top = nextLavaFill(b.lookup, cellSight(b.kindAt), [{ x: 1, y: 61, z: 0 }], { x: 5, y: 61, z: 0 });
  assert.ok(top, "a fill");
  assert.ok(standSafe(b.lookup, top.stand));
  assert.equal(top.stand.y, 62, `on the ring's top: ${key(top.stand)}`);
  assert.equal(top.rim, true, "the room's lava one lower beside it: sneaking");
});

test("lava it cannot stop: a lake two deep over the room (its sources over the room have lava all round), lava from beyond the box; a flow with its source gone drains", () => {
  const lake = throne();
  // The lake over the room: sources at y 64 and 65 over x/z -5..5, its rim walls 3 high at ±6.
  fill3(lake, -5, 5, 64, 65, -5, 5, "lava0");
  fill3(lake, -6, 6, 63, 63, -6, 6, "basalt");
  fill3(lake, -2, 2, 63, 63, -2, 2, "lava8");
  for (const y of [61, 62]) fill3(lake, -2, 2, y, y, -2, 2, "lava8");
  lake[key({ x: 0, y: 61, z: 0 })] = "spawner";
  for (let x = -6; x <= 6; x++) for (const z of [-6, 6]) for (const y of [64, 65, 66]) lake[key({ x, y, z })] = "basalt";
  for (let z = -6; z <= 6; z++) for (const x of [-6, 6]) for (const y of [64, 65, 66]) lake[key({ x, y, z })] = "basalt";
  const a = built(lake);
  const feeds = lavaFeeds(a.lookup, THRONE_ROOM);
  assert.ok(feeds.sources.length > 0);
  assert.ok(feeds.sources.every((p) => p.y === 64), "the lake's bottom layer over the room");
  assert.equal(nextLavaFill(a.lookup, cellSight(a.kindAt), feeds.sources, { x: 0, y: 67, z: 8 }), null, "no face: lava under, over and beside each");
  // A fall from a source further up than the box round the room (a lava fall from the roof's rock).
  const far = throne();
  const box = feedBox(THRONE_ROOM);
  for (let y = 61; y <= box.y1 + 2; y++) far[key({ x: 2, y, z: 0 })] = y === box.y1 + 2 ? "lava0" : "lava8";
  const f = built(far);
  const ff = lavaFeeds(f.lookup, THRONE_ROOM);
  assert.deepEqual(ff.beyond, { x: 2, y: box.y1 + 1, z: 0 }, "traced beyond the box");
  assert.deepEqual(ff.sources, []);
  // A flow whose source is gone: draining, no source.
  const dry = throne();
  dry[key({ x: 1, y: 61, z: 0 })] = "lava3";
  dry[key({ x: 2, y: 61, z: 0 })] = "lava4";
  const d = built(dry);
  assert.deepEqual(lavaFeeds(d.lookup, THRONE_ROOM).sources, []);
  assert.equal(drained(d.lookup, THRONE_ROOM).size, 2);
});

test("a source whose only face is the side of the block under the stand: placed leaning out over the edge, sneaking (a player bridging)", () => {
  // A pool one deep east of a basalt shelf: the source at (1, 60, 0) over lava, lava beside it; the shelf's block (0, 60, 0) under the stand.
  const cells: Record<string, string> = {};
  fill3(cells, -4, 0, 60, 60, -3, 3, "basalt");
  fill3(cells, 1, 4, 59, 60, -3, 3, "lava0");
  const { lookup, kindAt } = built(cells);
  const fill = nextLavaFill(lookup, cellSight(kindAt), [{ x: 1, y: 60, z: 0 }], { x: -3, y: 61, z: 0 });
  assert.ok(fill, "a fill");
  assert.deepEqual(fill.stand, { x: 0, y: 61, z: 0 });
  assert.deepEqual(fill.support, { x: 0, y: 60, z: 0 });
  assert.equal(fill.lean, true, "the face toward the source is seen only from over the edge");
  assert.equal(fill.rim, true);
  assert.ok(standSafe(lookup, fill.stand));
});

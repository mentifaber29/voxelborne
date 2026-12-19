// Open space as the eyes see it (5v, openSpace.ts), the sketch (sketch.ts) and the search's choice
// helpers (searchChoice.ts), in a world built in memory with the game's own block states.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { SeenSpace, compassOf, eyeOpenness, openAreas, opennessClass } from "./openSpace";
import { bearingGap, defaultArea, readChoice, searchMode, type SearchOption } from "./searchChoice";
import { floorColour, renderSketch, sketchSpan } from "./sketch";
import { visibleSurface } from "./sight";
import { renderView } from "./view";
import { drawLabel, textWidth } from "./glyphs";
import { hopToward, pickVantages, headingVector, OPEN_BONUS, type FloorCell } from "./fortressSearch";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
const registry = require("minecraft-data")("1.21.11");
/* eslint-enable @typescript-eslint/no-require-imports */

type SyncWorld = Bot["world"] & { setColumn: (x: number, z: number, c: unknown) => void; setBlockStateId: (p: Vec3, id: number) => void };

function world(): SyncWorld {
  const w = new WorldFor(null).sync as SyncWorld;
  for (let cx = -4; cx < 4; cx++) for (let cz = -4; cz < 4; cz++) w.setColumn(cx, cz, new ChunkFor({ minY: -64, worldHeight: 384 }));
  return w;
}

const ids = new Map<string, number>();
function put(w: SyncWorld, x: number, y: number, z: number, name: string): void {
  let id = ids.get(name);
  if (id === undefined) {
    id = BlockFor.fromProperties(name, {}, 0).stateId as number;
    ids.set(name, id);
  }
  w.setBlockStateId(new Vec3(x, y, z), id);
}
function fill(w: SyncWorld, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, name: string): void {
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) put(w, x, y, z, name);
}

function botAt(w: SyncWorld, x: number, y: number, z: number): Bot {
  return {
    world: w,
    registry,
    version: "1.21.11",
    entity: { position: new Vec3(x, y, z), eyeHeight: 1.62, yaw: 0, pitch: 0 },
    entities: {},
    time: { isDay: true },
    game: { dimension: "minecraft:the_nether", serverViewDistance: 10 },
    settings: { viewDistance: "far" },
    blockAt: (p: Vec3) => w.getBlock(p)
  } as unknown as Bot;
}

test("5p's classes: tunnel under 10 % of the rays to 16, open 20 % or more to 32", () => {
  assert.equal(opennessClass(0.05, 0), "tunnel");
  assert.equal(opennessClass(0.3, 0.1), "between");
  assert.equal(opennessClass(0.5, 0.25), "open");
});

test("the eyes' openness: a plain is open, a one-wide tunnel in the rock is a tunnel", () => {
  const w = world();
  fill(w, -50, 55, -50, 50, 55, 50, "netherrack");
  const plain = eyeOpenness(botAt(w, 0.5, 56, -30.5));
  assert.equal(plain.cls, "open", JSON.stringify(plain));
  // A tunnel 20 long, the rock 1 thick round it (beyond it air: the rays stop at the rock).
  fill(w, 29, 55, 0, 31, 59, 21, "netherrack");
  fill(w, 30, 56, 1, 30, 57, 20, "air");
  const tunnel = eyeOpenness(botAt(w, 30.5, 56, 10.5));
  assert.equal(tunnel.cls, "tunnel", JSON.stringify(tunnel));
  assert.ok(tunnel.median < 3, `the median ray in the tunnel: ${tunnel.median}`);
});

test("the seen space: floors, lava and walls by column, the lava between two places, open over a seen floor and none where nothing was seen", () => {
  const w = world();
  fill(w, -40, 55, -40, 40, 55, 40, "netherrack");
  fill(w, 10, 55, -5, 20, 55, 5, "lava");
  // A body of rock away to the north-west with a small room inside it, its floor never seen.
  fill(w, -38, 56, -38, -14, 70, -14, "netherrack");
  fill(w, -28, 57, -28, -24, 59, -24, "air");
  // A pillar to stand on, so the eyes look down on the plain.
  fill(w, 0, 56, 0, 0, 58, 0, "netherrack");
  const bot = botAt(w, 0.5, 59, 0.5);
  const space = new SeenSpace();
  const eye = { x: 0.5, y: 60.62, z: 0.5 };
  space.add(bot, eye, visibleSurface(bot, 48, 20000).values());
  // The rays lie a few blocks apart far off along the ground: look in a patch round each place.
  const near = (x: number, z: number, r: number, f: (c: ReturnType<SeenSpace["column"]>) => boolean): boolean => {
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) if (f(space.column(x + dx, z + dz))) return true;
    return false;
  };
  assert.ok(near(30, 0, 3, (c) => c?.floor === 56), "the plain's floor east");
  assert.ok(near(15, 0, 2, (c) => c?.lava === 55), "the lava pool");
  assert.ok(!near(15, 0, 2, (c) => c?.floor !== undefined), "no floor over the lava");
  assert.ok(near(-14, -20, 1, (c) => (c?.wall ?? -1) >= 56) || near(-20, -14, 1, (c) => (c?.wall ?? -1) >= 56), "the rock's side seen from the plain: a wall");
  const across = space.lavaBetween({ x: 0.5, y: 56, z: 0.5 }, { x: 30.5, y: 56, z: 0.5 });
  assert.ok(across >= 9 && across <= 12, `lava on the way east: ${across}`);
  assert.equal(space.lavaBetween({ x: 0.5, y: 56, z: 0.5 }, { x: 0.5, y: 56, z: 30.5 }), 0, "none south");
  const open = space.openness({ x: 0, y: 56, z: 25 });
  const hidden = space.openness({ x: -26, y: 57, z: -26 });
  assert.ok(open > 0.5, `over the plain: ${open}`);
  assert.ok(hidden < 0.3, `in the room inside the rock: ${hidden}`);
});

test("open areas: seen floors that hang together, with their size, way and lava", () => {
  const patch = (x0: number, z0: number, y: number, n: number): FloorCell[] => {
    const out: FloorCell[] = [];
    for (let x = x0; x < x0 + n; x++) for (let z = z0; z < z0 + n; z++) out.push({ x, y, z, floor: "netherrack" });
    return out;
  };
  const floors = [...patch(30, -4, 60, 8), ...patch(-4, -60, 64, 8), ...patch(20, 20, 60, 2)];
  const areas = openAreas(floors, { x: 0.5, y: 60, z: 0.5 }, null);
  assert.equal(areas.length, 2, "two areas; the small patch near by is none");
  const east = areas.find((a) => compassOf(a.bearing) === 2)!;
  const north = areas.find((a) => compassOf(a.bearing) === 0)!;
  assert.equal(east.cells, 96, "the ground it covers: the 6 columns of 4 by 4 it reaches into");
  // The rays crowd the ground near the eyes: the middle by the columns, not by the floors seen.
  const crowded = [...patch(14, -4, 60, 4), ...patch(14, -4, 60, 4), ...patch(14, -4, 60, 4), ...patch(18, -4, 60, 24)];
  const one = openAreas(crowded, { x: 0.5, y: 60, z: 0.5 }, null);
  assert.equal(one.length, 1);
  assert.ok(one[0].middle.x > 25, `the middle of the ground, not of the floors seen: ${one[0].middle.x}`);
  assert.ok(Math.abs(east.distance - 33) < 3, `east ${east.distance}`);
  assert.ok(Math.abs(north.distance - 57) < 3, `north ${north.distance}`);
  // A step of 4 or less joins two patches; a cliff of 8 parts them.
  const stepped = openAreas([...patch(30, -4, 60, 8), ...patch(38, -4, 63, 8)], { x: 0.5, y: 60, z: 0.5 }, null);
  assert.equal(stepped.length, 1);
  const cliff = openAreas([...patch(30, -4, 60, 8), ...patch(38, -4, 72, 8)], { x: 0.5, y: 60, z: 0.5 }, null);
  assert.equal(cliff.length, 2);
});

test("the choice's helpers: the default area, the model's choice read, the mode", () => {
  const area = (label: string, bearing: number, openness: number, lava = 0): SearchOption => ({ label, kind: "area", text: label, heading: compassOf(bearing), bearing, target: { x: 0, y: 60, z: 0 }, distance: 50, openness, cells: 100, lava });
  const options = [area("A", 90, 0.3), area("B", 100, 0.8), area("C", 270, 0.9), area("D", 80, 0.8, 25)];
  assert.equal(defaultArea(options, 90)?.label, "B", "the open one that way, not the one across 25 of lava");
  assert.equal(defaultArea(options, 90, 180)?.label, "B", "far round, still nearer the way wanted first");
  assert.equal(defaultArea(options, 0, 30), null, "none that way");
  assert.equal(bearingGap(350, 10), 20);
  assert.equal(bearingGap(90, 270), 180);
  assert.deepEqual(readChoice({ choice: "c", how: "walk", reason: "" }, options), { option: options[2] });
  assert.deepEqual(readChoice({ choice: "South West", how: "tunnel", reason: "" }, options), { heading: 5 });
  assert.equal(readChoice({ choice: "up", how: "walk", reason: "" }, options), null);
  assert.equal(searchMode(undefined, {}), "open");
  assert.equal(searchMode(undefined, { MC_FORTRESS_SEARCH: "line" }), "line");
  assert.equal(searchMode("line", {}), "line");
});

test("the open-space search: an open vantage gains, an open hop beats one a little nearer in a passage", () => {
  const here = { x: 0.5, y: 64, z: 0.5 };
  const s = { here, heading: headingVector(2), visited: [], failed: [], avoid: [] };
  const passage: FloorCell = { x: 50, y: 64, z: 0, floor: "netherrack" };
  const ledge: FloorCell = { x: 46, y: 64, z: 8, floor: "netherrack" };
  const openness = (c: { x: number; z: number }): number => (c.x === ledge.x && c.z === ledge.z ? 1 : 0);
  assert.equal(pickVantages([passage, ledge], s)[0].x, 50, "without it the one furthest along");
  const withOpen = pickVantages([passage, ledge], { ...s, openness });
  assert.equal(withOpen[0].x, 46, "with it the ledge");
  assert.ok(withOpen[0].score - pickVantages([ledge], s)[0].score === OPEN_BONUS);
  const vantage = { x: 60, y: 64, z: 0 };
  const near: FloorCell = { x: 20, y: 64, z: 0, floor: "netherrack" };
  const openHop: FloorCell = { x: 16, y: 64, z: 4, floor: "netherrack" };
  const hopOpen = (c: { x: number; z: number }): number => (c.x === 16 ? 1 : 0);
  assert.equal(hopToward([near, openHop], here, vantage, { visited: [], failed: [] })?.x, 20, "the line's: the nearest the vantage");
  assert.equal(hopToward([near, openHop], here, vantage, { visited: [], failed: [] }, hopOpen)?.x, 16, "the open one");
});

test("the sketch: its span holds the way and the options, a PNG of 512; floors coloured by height", () => {
  const space = new SeenSpace();
  assert.equal(sketchSpan({ here: { x: 0, y: 60, z: 0 }, trail: [], marks: [] }), 160);
  assert.equal(sketchSpan({ here: { x: 0, y: 60, z: 0 }, trail: [{ x: 120, y: 60, z: 0 }], marks: [] }), 320);
  const sketch = renderSketch(space, { here: { x: 0, y: 60, z: 0 }, heading: 90, trail: [{ x: -40, y: 60, z: 0 }, { x: 0, y: 60, z: 0 }], marks: [{ x: 30, z: 10, label: "A" }], leads: [{ bearing: 180, label: "PIE" }] });
  assert.equal(sketch.width, 512);
  assert.deepEqual([...sketch.png.subarray(1, 4)].map((c) => String.fromCharCode(c)).join(""), "PNG");
  assert.ok(floorColour(64)[1] > floorColour(64)[2], "green at a fortress's height");
  assert.ok(floorColour(31)[2] > floorColour(31)[1], "blue by the lava sea");
});

test("labels: drawn inside the image; a view with marks renders", () => {
  const rgb = new Uint8Array(40 * 20 * 3);
  const box = drawLabel(rgb, 40, 20, 39, 0, "AB", 1, [255, 255, 255], [0, 0, 128]);
  assert.ok(box.x + box.w <= 40 && box.y >= 0, JSON.stringify(box));
  assert.equal(box.w, textWidth("AB", 1) + 4);
  const w = world();
  fill(w, -30, 55, -30, 30, 55, 30, "netherrack");
  const view = renderView(botAt(w, 0.5, 56, 0.5), { width: 128, height: 72, yaw: 0, pitch: -0.2, marks: [{ x: 0.5, y: 57, z: -20.5, label: "A" }], caption: "north" });
  assert.equal(view.width, 128);
  assert.deepEqual([...view.png.subarray(1, 4)].map((c) => String.fromCharCode(c)).join(""), "PNG");
});

// ruin1 (docs/phases/ruin1.md): a monument from its counted blocks, on the client's own chunk columns (prismarine-chunk).
// tobycm7-18's ocean ruin (6 prismarine and 2 sea lanterns in chunk (86, -13), read from the run's recording) made a zone of
// x 1326 to 1442, z -258 to -142, and every way toward it ended at that zone's edge (x 1325.5, x 1443.5, z -258.5 in the
// run's boat lines). Now no monument; a monument's chunks as before, a thin one at its edge with them.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { MONUMENT_LEAST, monumentKnobs, monumentNear, monumentZone, zoneNear } from "./monument";

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("prismarine-registry")("1.21.11");
const Chunk = require("prismarine-chunk")("1.21.11");
/* eslint-enable @typescript-eslint/no-require-imports */
const id = (name: string): number => registry.blocksByName[name].defaultState;

type Placed = Array<[number, number, number, string]>;

/** A client whose world holds the sea (water y 40 to 62 over stone) in every chunk asked for, with `placed` set in it. */
function client(placed: Placed, entities: Array<{ name: string; x: number; y: number; z: number }> = [], at = new Vec3(1340, 61, -171)): Bot {
  const columns = new Map<string, unknown>();
  const columnAt = (cx: number, cz: number): { setBlockStateId(p: object, s: number): void } => {
    const k = `${cx},${cz}`;
    let c = columns.get(k) as { setBlockStateId(p: object, s: number): void } | undefined;
    if (!c) {
      c = new Chunk({ minY: -64, worldHeight: 384 }) as { setBlockStateId(p: object, s: number): void };
      for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) for (let y = 30; y <= 62; y++) c.setBlockStateId({ x, y, z }, id(y < 40 ? "stone" : "water"));
      columns.set(k, c);
    }
    return c;
  };
  for (const [x, y, z, name] of placed) columnAt(Math.floor(x / 16), Math.floor(z / 16)).setBlockStateId({ x: ((x % 16) + 16) % 16, y, z: ((z % 16) + 16) % 16 }, id(name));
  const world = { getColumn: (cx: number, cz: number) => columnAt(cx, cz) };
  return {
    entity: { position: at },
    world,
    registry,
    entities: Object.fromEntries(entities.map((e, i) => [i, { name: e.name, position: new Vec3(e.x, e.y, e.z) }])),
    game: { minY: -64, height: 384 }
  } as unknown as Bot;
}

/** tobycm7-18's ruin's monument blocks, all in chunk (86, -13) (the recording at 1700 s into its piece). */
const RUIN: Placed = [
  [1378, 26, -199, "prismarine"],
  [1379, 26, -198, "prismarine"],
  [1380, 26, -193, "prismarine"],
  [1382, 26, -204, "prismarine"],
  [1384, 26, -196, "prismarine"],
  [1385, 26, -205, "prismarine"],
  [1382, 33, -200, "sea_lantern"],
  [1385, 30, -199, "sea_lantern"]
];
const RUIN_AT = { x: 1381, y: 61, z: -202 };

/** A monument's stand-in: 3 by 3 chunks (0..47, 0..47) with a floor of prismarine bricks at y 40 and dark prismarine at y 41
 * on every 4th cell, and a chunk at its corner with 3 of its blocks only (the edge of its wall). */
function monument(): Placed {
  const out: Placed = [];
  for (let x = 0; x < 48; x++) {
    for (let z = 0; z < 48; z++) {
      out.push([x, 40, z, "prismarine_bricks"]);
      if ((x + z) % 4 === 0) out.push([x, 41, z, "dark_prismarine"]);
    }
  }
  out.push([48, 42, 48, "prismarine"], [49, 42, 48, "prismarine"], [48, 43, 48, "sea_lantern"]);
  return out;
}

const withKnob = <T>(count: boolean, f: () => T): T => {
  const was = monumentKnobs.count;
  monumentKnobs.count = count;
  try {
    return f();
  } finally {
    monumentKnobs.count = was;
  }
};

test("tobycm7-18's ruin: the line read a monument and the zone the run's boats stopped at; the count reads none", () => {
  const bot = client(RUIN);
  const line = withKnob(false, () => monumentNear(bot, RUIN_AT));
  assert.deepEqual(line?.blocks, { minX: 1376, maxX: 1392, minZ: -208, maxZ: -192, minY: 16, maxY: 48 });
  assert.deepEqual(withKnob(false, () => monumentZone(line)), { minX: 1326, maxX: 1442, minZ: -258, maxZ: -142 });
  assert.equal(withKnob(true, () => monumentNear(bot, RUIN_AT)), null);
  assert.equal(withKnob(true, () => zoneNear(bot, RUIN_AT)), null);
});

test("a cluster's most (one big ruin's 9 and eight small ones' sea lanterns, 17 over three chunks that touch) is no monument", () => {
  const cluster: Placed = [
    ...RUIN,
    [1386, 27, -206, "prismarine"],
    // The small ruins round it, one sea lantern each, in the chunks east and south-east.
    ...[0, 1, 2, 3].map((i): [number, number, number, string] => [1394 + i * 3, 29, -200, "sea_lantern"]),
    ...[0, 1, 2, 3].map((i): [number, number, number, string] => [1395 + i * 3, 29, -190, "sea_lantern"])
  ];
  assert.equal(cluster.length, 17);
  assert.ok(17 < MONUMENT_LEAST);
  assert.ok(withKnob(false, () => monumentNear(client(cluster), RUIN_AT))?.blocks);
  assert.equal(withKnob(true, () => monumentNear(client(cluster), RUIN_AT)), null);
});

test("a monument: its box as before, the thin chunk at its corner with it; a ruin apart from it left out", () => {
  const center = { x: 24, y: 62, z: 24 };
  const line = withKnob(false, () => monumentNear(client(monument()), center));
  const fix = withKnob(true, () => monumentNear(client(monument()), center));
  assert.deepEqual(line?.blocks, { minX: 0, maxX: 64, minZ: 0, maxZ: 64, minY: 32, maxY: 48 });
  assert.deepEqual(fix?.blocks, line?.blocks, "the chunk (3, 3) with 3 of its blocks is part of it");
  // The run's ruin's eight blocks moved 64 east of the monument (chunks apart): the line takes it in, the count leaves it out.
  const ruin = RUIN.map(([x, y, z, n]): [number, number, number, string] => [x - 1376 + 112, y, z + 208 + 16, n]);
  const both = client([...monument(), ...ruin]);
  assert.deepEqual(withKnob(false, () => monumentNear(both, center))?.blocks, { minX: 0, maxX: 128, minZ: 0, maxZ: 64, minY: 16, maxY: 48 });
  assert.deepEqual(withKnob(true, () => monumentNear(both, center))?.blocks, line?.blocks);
});

test("guardians count as before; a palette that keeps a block no cell holds any more is no find", () => {
  const guarded = client(RUIN, [{ name: "guardian", x: 1381, y: 40, z: -202 }]);
  const seen = withKnob(true, () => monumentNear(guarded, RUIN_AT));
  assert.equal(seen?.blocks, null);
  assert.equal(seen?.guardians.length, 1);
  // A whole monument dug away cell by cell leaves its palette: the line still reads it.
  const dug = client([...monument(), ...monument().map(([x, y, z]): [number, number, number, string] => [x, y, z, "water"])]);
  assert.ok(withKnob(false, () => monumentNear(dug, { x: 24, y: 62, z: 24 }))?.blocks);
  assert.equal(withKnob(true, () => monumentNear(dug, { x: 24, y: 62, z: 24 })), null);
});

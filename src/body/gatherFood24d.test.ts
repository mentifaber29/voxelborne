// 24d (docs/phases/24d.md; z24a, a cold world's peninsula among the sea): the pure decisions of the round's mends of
// gatherFood: a leg's end a dry stand, the sea's chunks in sight looked over, the far band's fresh ground when the near band
// is spent, and the call's stop when the ground in reach on foot is hunted out.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import type { Block } from "prismarine-block";
import {
  FRESH_FAR,
  LOOKED_LEGS,
  OPEN_FULL,
  SEA_CELLS,
  areaKey,
  areasAround,
  chooseHeading,
  farWay,
  huntedOut,
  huntedOutKnobs,
  nearThin,
  nextWords,
  onLandKnobs,
  outwardOf,
  seaAreas,
  type HeadingView,
  type SeenKind
} from "./gatherFood";
import { PLACE_MIN } from "./cook";
import { dryStand } from "./swim";

const none: HeadingView = { ground: 0, water: 0, woods: 0, preyFar: 0 };
const views = (over: Record<number, Partial<HeadingView>>): HeadingView[] => Array.from({ length: 8 }, (_, i) => ({ ...none, ...(over[i] ?? {}) }));

/** The chunks with a middle within `to` of a point and at least `from` off. */
function ring(here: { x: number; z: number }, from: number, to: number): string[] {
  const out: string[] = [];
  for (let cx = Math.floor((here.x - to) / 16); cx <= Math.floor((here.x + to) / 16); cx++) {
    for (let cz = Math.floor((here.z - to) / 16); cz <= Math.floor((here.z + to) / 16); cz++) {
      const d = Math.hypot(cx * 16 + 8 - here.x, cz * 16 + 8 - here.z);
      if (d >= from && d <= to) out.push(`${cx},${cz}`);
    }
  }
  return out;
}

test("24d, the dry end: the floor of the sea seen through its water is no stand; grass under the open sky (a snow layer on it too) is", () => {
  const cells = new Map<string, Partial<Block>>();
  const put = (x: number, y: number, z: number, name: string, box: "block" | "empty"): void => {
    cells.set(`${x},${y},${z}`, { name, boundingBox: box, getProperties: () => ({}) } as unknown as Block);
  };
  const blockAt = (p: Vec3): Block | null => (cells.get(`${p.x},${p.y},${p.z}`) as Block) ?? ({ name: "air", boundingBox: "empty", getProperties: () => ({}) } as unknown as Block);
  // z24a's (676, 56, 680): dirt at 55 under seven of water.
  put(676, 55, 680, "dirt", "block");
  for (let y = 56; y <= 62; y++) put(676, y, 680, "water", "empty");
  assert.equal(dryStand(blockAt, new Vec3(676, 56, 680)), false);
  // Under a frozen lake's ice: the ice over the head.
  put(10, 55, 10, "sand", "block");
  put(10, 56, 10, "water", "empty");
  put(10, 57, 10, "ice", "block");
  assert.equal(dryStand(blockAt, new Vec3(10, 56, 10)), false);
  // Grass on land, and a snow layer on it.
  put(20, 63, 20, "grass_block", "block");
  assert.equal(dryStand(blockAt, new Vec3(20, 64, 20)), true);
  put(21, 63, 20, "grass_block", "block");
  put(21, 64, 20, "snow", "empty");
  assert.equal(dryStand(blockAt, new Vec3(21, 64, 20)), true);
});

test("24d, the sea's chunks in sight: water or ice only (SEA_CELLS or more) are the sea's; a chunk with dry ground in sight, or a few cells of water, is not", () => {
  const cells: Array<{ x: number; z: number; kind: SeenKind }> = [];
  // Chunk 0,0: open water and ice only.
  for (let i = 0; i < 12; i++) cells.push({ x: i, z: 3, kind: "water" });
  // Chunk 1,0: a beach and the sea beside it.
  for (let i = 0; i < 20; i++) cells.push({ x: 16 + i % 16, z: 4, kind: "water" });
  cells.push({ x: 20, z: 9, kind: "dry" });
  // Chunk 2,0: a pond's few cells, the rest out of sight.
  for (let i = 0; i < SEA_CELLS - 1; i++) cells.push({ x: 32 + i, z: 1, kind: "water" });
  // Chunk 3,0: the sea's floor in sight under the water (neither) and water.
  for (let i = 0; i < 10; i++) cells.push({ x: 48 + i, z: 2, kind: "other" }, { x: 48 + i, z: 3, kind: "water" });
  assert.deepEqual(seaAreas(cells).sort(), ["0,0", "3,0"]);
  assert.equal(areaKey(-1, 3), "-1,0");
});

test("24d, z24a 85.8 min: the coast's legs drawn by the sea's fresh chunks; with the sea's chunks looked over the fresh land wins", () => {
  // The bot on a coast running east and west, the sea south of it (z > 16), the land north looked over but for the north-west.
  const here = { x: 0, z: 0 };
  const looked = new Set(areasAround(here, 32));
  for (const key of ring(here, 0, 72)) {
    const [cx, cz] = key.split(",").map(Number);
    if (cz * 16 + 8 < 16 && !(cx < -1 && cz < -1)) looked.add(key);
  }
  const v = views({ 3: { water: 600, ground: 40 }, 4: { water: 800, ground: 30 }, 5: { water: 600, ground: 40 }, 7: { ground: 60, woods: 40 } });
  // The line: the sea south is fresh, the way out from the middle points into it as well: south-east, south or south-west.
  assert.ok([3, 4, 5].includes(chooseHeading(here, v, looked, null) ?? -1));
  // The sea's chunks in sight set down as looked over (seaLooked): the fresh north-west.
  const sea = new Set(looked);
  for (const key of ring(here, 0, 72)) {
    const [, cz] = key.split(",").map(Number);
    if (cz * 16 + 8 > 16) sea.add(key);
  }
  assert.equal(chooseHeading(here, v, sea, null), 7);
});

test("24d, z24a 222.4 min: the ground near thin, the way out into the sea; the far band's fresh land the eyes see wins (farFresh)", () => {
  const here = { x: 0, z: 0 };
  // Out to 72 looked over but one chunk west (z24a: west 1 of 8, the hill at (680, 504)); out to FRESH_FAR the south-east sea and
  // the north-west land fresh, the rest looked over.
  const looked = new Set(ring(here, 0, 72));
  looked.delete("-4,0");
  for (const key of ring(here, 72, FRESH_FAR)) {
    const [cx, cz] = key.split(",").map(Number);
    const mid = { x: cx * 16 + 8, z: cz * 16 + 8 };
    const se = mid.x > 0 && mid.z > 0;
    const nw = mid.x < 0 && mid.z < 0;
    if (!se && !nw) looked.add(key);
  }
  // The ground looked over lies mostly north-west of here, beyond the far band (the way out from its middle points south-east,
  // into the sea).
  const middle = new Set([...looked, ...ring({ x: -260, z: -260 }, 0, 64)]);
  assert.ok(nearThin(here, middle));
  const out = outwardOf(here, middle);
  assert.ok(out && out.x > 0 && out.z > 0, JSON.stringify(out));
  // The sea east, south-east and south in sight (z24a at 222.4), land the other ways.
  const v = views({ 2: { water: 900, ground: 50 }, 3: { water: 900, ground: 50 }, 4: { water: 900, ground: 50 }, 7: { ground: OPEN_FULL / 2, woods: 30 }, 0: { ground: 80 }, 6: { ground: 80 } });
  assert.ok(farWay(v[7]) && !farWay(v[3]));
  const was = huntedOutKnobs.farFresh;
  try {
    huntedOutKnobs.farFresh = false;
    assert.equal(chooseHeading(here, v, middle, null), 3, "the line: south-east, the way out into the sea");
    huntedOutKnobs.farFresh = true;
    assert.equal(chooseHeading(here, v, middle, null), 7, "the far band's fresh land: north-west");
  } finally {
    huntedOutKnobs.farFresh = was;
  }
  // Fresh ground near (half a heading's chunks or more) in a heading not blocked: the near band as before.
  assert.equal(nearThin(here, new Set()), false);
  // Fresh near only in blocked headings: thin.
  const east = new Set(ring(here, 0, 72).filter((k) => Number(k.split(",")[0]) * 16 + 8 <= 24));
  assert.equal(nearThin(here, east), false);
  assert.equal(nearThin(here, east, new Set([1, 2, 3])), true);
});

test("24d, hunted out: LOOKED_LEGS legs in a row with nothing new end the call, and the words say a call here again finds nothing new", () => {
  assert.equal(huntedOut(LOOKED_LEGS - 1), null);
  const why = huntedOut(LOOKED_LEGS);
  assert.ok(why && why.startsWith("hunted out"));
  // Raw carried that waits for stone or fuel (the legs look for them too): no stop, as the line.
  assert.equal(huntedOut(LOOKED_LEGS + 20, PLACE_MIN), null);
  assert.ok(huntedOut(LOOKED_LEGS, PLACE_MIN - 1)?.startsWith("hunted out"));
  const was = huntedOutKnobs.lookedStop;
  try {
    huntedOutKnobs.lookedStop = false;
    assert.equal(huntedOut(70), null, "the line walks on");
  } finally {
    huntedOutKnobs.lookedStop = was;
  }
  // 24d2 (onLandKnobs.stay): the words of 24d's own line (on over land with the knob on: gatherFood24d2.test.ts).
  const stay = onLandKnobs.stay;
  onLandKnobs.stay = false;
  const words = nextWords(why!, 29, 0, 40);
  onLandKnobs.stay = stay;
  assert.equal(
    words,
    `29 of 40 meals: the ground in reach on foot from here is looked over (the call keeps where it looked, the sea's water included), and a call here again finds nothing new. Go to land it has not looked over, more than ${FRESH_FAR} blocks off (by boat where water lies between), then call mc.gatherFood() again there`
  );
  assert.doesNotMatch(words, /goes on outward from here/);
  // The time's words as before.
  assert.match(nextWords("time", 29, 0, 40), /call mc\.gatherFood\(\) again, it goes on outward from here$/);
});

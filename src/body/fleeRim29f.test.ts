// Round 29f (docs/phases/29f.md): the group's flight's refuge off the rim (fleeRim.ts), on z29f's bridge (fixtures/sites/
// 29f-z29f-bridge, read offline from a copy of the death world's Nether region) and on made-up ground.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { awayBar } from "./fleeAway";
import { FLEE_RIM_NEAR, FLEE_RIM_TRIES, offTheRimPick, rimCell, rimPursuer } from "./fleeRim";
import { pickRefuge, reachableCells } from "./reflexes";
import { readSite, siteLookup } from "./testing/siteFixture";

type Block = { name: string; boundingBox: string };
const bridge = siteLookup(readSite("29f-z29f-bridge")) as unknown as (p: Vec3) => Block | null;
const cellAt = (x: number, y: number, z: number): Block | null => bridge(new Vec3(x, y, z));

/** The run's flight start (its observation at 327.4 min): the bot, the wither skeleton 1 off, the blazes. */
const FROM = { x: 320.6, y: 59, z: -907.4 };
const FEET = { x: 320, y: 59, z: -908 };
const WITHER = { name: "wither_skeleton", x: 321, y: 59, z: -906.5 };
const BLAZES = [
  { name: "blaze", x: 315.7, y: 60, z: -903 },
  { name: "blaze", x: 316.1, y: 59, z: -918.1 },
  { name: "blaze", x: 303.3, y: 59.5, z: -906.1 },
  { name: "blaze", x: 339.3, y: 60, z: -918.2 }
];
const HEALTH = 11.7;

test("29f: on z29f's bridge the east railing's top is a rim cell, the walkway beside it is not", () => {
  for (const z of [-910, -913, -914, -915, -916]) assert.ok(rimCell(bridge, { x: 324, y: 60, z }, HEALTH), `the railing's top at z ${z}`);
  for (const x of [321, 322, 323]) for (const z of [-910, -913, -915, -917]) assert.ok(!rimCell(bridge, { x, y: 59, z }, HEALTH), `the walkway at ${x}, ${z}`);
  assert.equal(cellAt(324, 59, -915)?.name, "nether_bricks", "the railing one high");
  assert.equal(cellAt(325, 59, -915)?.boundingBox, "empty", "the open air beyond it");
});

test("29f: the run's pick (the away search's, pickRefuge) is the railing's top; off the rim it is the walkway", () => {
  const bar = awayBar(FROM, [WITHER, ...BLAZES]);
  const lookup = (x: number, y: number, z: number): Block | null => cellAt(x, y, z);
  const away = reachableCells(lookup as never, FEET, undefined, undefined, { pass: (x, y, z) => !bar(x, y, z) });
  // The group the flight weighs (within its 14: the wither skeleton and the two nearer blazes).
  const group = [WITHER, BLAZES[0], BLAZES[1]].map((m) => ({ position: { x: m.x, z: m.z } }));
  const first = pickRefuge(away, { x: FROM.x, z: FROM.z }, group);
  assert.deepEqual(first && { x: first.x, y: first.y, z: first.z }, { x: 324, y: 60, z: -915 }, "the run's refuge (its path's end, 324 60 -914)");
  const rim = (c: { x: number; y: number; z: number }): boolean => rimCell(bridge, c, HEALTH);
  const off = offTheRimPick(first, (passed) => pickRefuge(away, { x: FROM.x, z: FROM.z }, group, passed), rim);
  assert.ok(off.refuge, "a refuge off the rim");
  assert.ok(!rim(off.refuge!), "not on the rim");
  assert.equal(off.refuge!.y, 59, "on the walkway's floor");
  assert.ok(off.refuge!.x >= 321 && off.refuge!.x <= 323, `on the walkway (${off.refuge!.x})`);
  assert.ok(off.passed.length >= 1 && off.passed.every((c) => c.x === 324 && c.y === 60), "only the railing's top passed over");
});

test("29f: offTheRimPick keeps the pick as before where none is off the rim", () => {
  const rimAll = (): boolean => true;
  const none = (): boolean => false;
  const a = { x: 1, y: 64, z: 1 };
  const b = { x: 2, y: 64, z: 1 };
  assert.deepEqual(offTheRimPick(null, () => a, rimAll), { refuge: null, passed: [] }, "no pick: none");
  assert.deepEqual(offTheRimPick(a, () => b, none), { refuge: a, passed: [] }, "the first off the rim: kept");
  assert.deepEqual(offTheRimPick(a, () => null, rimAll), { refuge: a, passed: [] }, "nothing else to pick: the first");
  let n = 0;
  const endless = offTheRimPick(a, () => ({ x: 10 + n++, y: 64, z: 1 }), rimAll);
  assert.deepEqual(endless, { refuge: a, passed: [] }, "all on the rim: the first");
  assert.equal(n, FLEE_RIM_TRIES, "tried FLEE_RIM_TRIES times");
  const seen: string[][] = [];
  const third = offTheRimPick(a, (passed) => {
    seen.push([...passed]);
    return seen.length === 1 ? b : { x: 3, y: 64, z: 1 };
  }, (c) => c.x < 3);
  assert.deepEqual(third, { refuge: { x: 3, y: 64, z: 1 }, passed: [a, b] });
  assert.deepEqual(seen, [["1,64,1"], ["1,64,1", "2,64,1"]], "each pick told the cells passed over");
});

test("29f: rimPursuer: one that strikes at hand within FLEE_RIM_NEAR, not a shooter", () => {
  assert.ok(rimPursuer([{ distance: 1, kind: "melee" }]));
  assert.ok(rimPursuer([{ distance: FLEE_RIM_NEAR, kind: "plain" }]));
  assert.ok(rimPursuer([{ distance: 3, kind: "axe" }]));
  assert.ok(!rimPursuer([{ distance: FLEE_RIM_NEAR + 0.5, kind: "melee" }]), "farther");
  assert.ok(!rimPursuer([{ distance: 2, kind: "projectile" }]), "a shooter");
  assert.ok(!rimPursuer([]));
});

test("29f: rimCell on made-up ground: open floor no rim; a deep drop or lava within the push's reach is", () => {
  const STONE: Block = { name: "stone", boundingBox: "block" };
  const AIR: Block = { name: "air", boundingBox: "empty" };
  const LAVA: Block = { name: "lava", boundingBox: "empty" };
  // A floor at y 63 for x <= edge, open beyond to the bottom (y 0 and below stone).
  const ground = (edge: number, under: Block) => (p: Vec3): Block => (p.y <= 0 ? under : p.y === 63 && p.x <= edge ? STONE : p.y < 63 && p.x <= edge ? STONE : AIR);
  assert.ok(!rimCell(ground(100, STONE), { x: 0, y: 64, z: 0 }, 20), "open floor all round");
  assert.ok(rimCell(ground(2, STONE), { x: 0, y: 64, z: 0 }, 20), "a 63 drop 3 across");
  assert.ok(!rimCell(ground(3, STONE), { x: 0, y: 64, z: 0 }, 20), "the drop 4 across: past the push");
  const shallow = (p: Vec3): Block => (p.y <= 61 ? STONE : p.y === 62 && p.x <= 1 ? STONE : p.y === 63 && p.x <= 1 ? STONE : AIR);
  assert.ok(!rimCell(shallow, { x: 0, y: 64, z: 0 }, 20), "a drop of 2 the health outlives");
  const lavaBeside = (p: Vec3): Block => (p.y === 63 ? (p.x === 2 ? LAVA : STONE) : p.y < 63 ? STONE : AIR);
  assert.ok(rimCell(lavaBeside, { x: 0, y: 64, z: 0 }, 20), "lava in the floor 2 across");
  // The same drop 3 across behind a railing one high at x 1 (the bridge's): the railing stops every push toward it.
  const railed = (p: Vec3): Block => (p.y === 64 && p.x === 1 ? STONE : ground(2, STONE)(p));
  assert.ok(!rimCell(railed, { x: 0, y: 64, z: 0 }, 20), "a railing one high between the cell and the drop");
});

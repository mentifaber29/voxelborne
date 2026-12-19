// 16g (docs/phases/16g.md): the carried boat used where goTo's walk meets long water mid-way (boatEdge.ts). The pure
// decisions: the stretch that begins at the walk's first node in the water, read on the line to the target as 15e's seaRun
// reads its columns (a short swim stays a swim, a longer stretch further on does not count); when a walk stops at the edge
// for the boat (dry, a boat carried, the node near, the stretch long, not riding, no reflex, the tries, the edges that
// rowed nothing). And on z15d-s4's own sea (15e's fixtures, read offline): the leg's start sees no water at the feet's
// height (goTo's crossing at the start is not asked), the stretch at the shore it walked into is long.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { boatEdgeKnobs, EDGE_AGAIN_OFF, EDGE_NEAR, EDGE_TRIES, judgeEdge, stretchAhead, type EdgeLook } from "./boatEdge";
import { BOAT_ACROSS_FROM } from "./boatWater";
import { seaRun, wetColumn } from "./boatCraft";
import { readSite, siteLookup } from "./testing/siteFixture";

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("prismarine-registry")("1.21.11");
const BlockFor = require("prismarine-block")(registry);
/* eslint-enable @typescript-eslint/no-require-imports */

/** A world by columns along x: land (its ground's top at 62, level with the sea's top cell) but where `water` says, the water's top cell at 62. */
function world(water: (x: number) => boolean): (p: Vec3) => { name: string; boundingBox: string } | null {
  return (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const name = water(x) ? (y <= 62 ? "water" : "air") : y <= 62 ? "grass_block" : "air";
    return BlockFor.fromString(`minecraft:${name}`, 0);
  };
}

test("stretchAhead: the stretch that begins at the walk's first node in the water, on the line to the target", () => {
  const sea = world((x) => x >= 10 && x < 40);
  assert.deepEqual(stretchAhead(sea, { x: 10, y: 62, z: 0 }, { x: 60.5, z: 0.5 }), { run: 30, open: false });
  const open = stretchAhead(world((x) => x >= 10), { x: 10, y: 62, z: 0 }, { x: 600.5, z: 0.5 });
  assert.ok(open.run > 150 && open.open, `a sea beyond the read: open (${JSON.stringify(open)})`);
  assert.deepEqual(stretchAhead(world((x) => x >= 10 && x < 40), { x: 10, y: 62, z: 0 }, { x: 25.5, z: 0.5 }), { run: 16, open: false }, "the target in the water: the stretch to it");
});

test("stretchAhead: a creek of 5 first, the lake of 40 beyond it: the creek's 5 (a short swim stays a swim), where seaRun reads the lake's 40", () => {
  const at = world((x) => (x >= 10 && x < 15) || (x >= 20 && x < 60));
  assert.deepEqual(stretchAhead(at, { x: 10, y: 62, z: 0 }, { x: 80.5, z: 0.5 }), { run: 5, open: false });
  assert.equal(seaRun(at, { x: 8.5, y: 63, z: 0.5 }, { x: 80.5, z: 0.5 }).run, 40);
  assert.deepEqual(stretchAhead(at, { x: 20, y: 62, z: 0 }, { x: 80.5, z: 0.5 }), { run: 40, open: false });
});

function look(over: Partial<EdgeLook> = {}): EdgeLook {
  return {
    on: true,
    boatCarried: true,
    reacting: false,
    riding: false,
    dry: true,
    feet: { x: 8.5, y: 63, z: 0.5 },
    path: [
      { x: 9, y: 63, z: 0 },
      { x: 10, y: 62, z: 0 },
      { x: 11, y: 62, z: 0 }
    ],
    wet: (p) => p.x >= 10,
    tries: 0,
    failedAt: [],
    stretch: () => ({ run: 60, open: false }),
    ...over
  };
}

test("judgeEdge: the walk stopped at the water's edge for the boat: dry, a boat carried, the first node in the water within EDGE_NEAR, the stretch from it BOAT_ACROSS_FROM or more", () => {
  assert.deepEqual(judgeEdge(look()), { node: { x: 10, y: 62, z: 0 }, run: 60, open: false });
  assert.deepEqual(judgeEdge(look({ stretch: () => ({ run: BOAT_ACROSS_FROM, open: false }) }))?.run, BOAT_ACROSS_FROM);
  assert.equal(judgeEdge(look({ stretch: () => ({ run: BOAT_ACROSS_FROM - 1, open: false }) })), null, "a short stretch: swum, as before");
  assert.equal(boatEdgeKnobs.edge, true, "on by default");
  assert.equal(judgeEdge(look({ on: false })), null, "the knob off: the line");
});

test("judgeEdge: not with no boat, in a reflex's walk, riding, from the water (afloat or wading), with the water further than EDGE_NEAR or not among the next nodes", () => {
  assert.equal(judgeEdge(look({ boatCarried: false })), null);
  assert.equal(judgeEdge(look({ reacting: true })), null, "the flight from drowned takes its own boat");
  assert.equal(judgeEdge(look({ riding: true })), null);
  assert.equal(judgeEdge(look({ dry: false })), null, "in the water already: goTo's own crossing and the swim, as before");
  assert.equal(judgeEdge(look({ feet: { x: 10 - EDGE_NEAR - 0.6, y: 63, z: 0.5 } })), null, `the water's first node ${EDGE_NEAR + 1.1} off`);
  assert.ok(judgeEdge(look({ feet: { x: 10.5 - EDGE_NEAR, y: 63, z: 0.5 } })), `${EDGE_NEAR} off`);
  const far = [0, 1, 2, 3].map((k) => ({ x: 4 + k, y: 63, z: 0 }));
  assert.equal(judgeEdge(look({ path: [...far, { x: 8, y: 62, z: 0 }], wet: (p) => p.x >= 8, feet: { x: 7.5, y: 63, z: 0.5 } })), null, "the water's node fifth on the way: not looked at");
  assert.equal(judgeEdge(look({ path: [] })), null);
});

test("judgeEdge: at most EDGE_TRIES a goTo, never again within EDGE_AGAIN_OFF of an edge that rowed nothing", () => {
  assert.equal(judgeEdge(look({ tries: EDGE_TRIES })), null);
  assert.ok(judgeEdge(look({ tries: EDGE_TRIES - 1 })));
  assert.equal(judgeEdge(look({ failedAt: [{ x: 8.5 - EDGE_AGAIN_OFF + 0.5, y: 63, z: 0.5 }] })), null);
  assert.ok(judgeEdge(look({ failedAt: [{ x: 8.5 - EDGE_AGAIN_OFF - 1, y: 63, z: 0.5 }] })));
});

/** z15d-s4's sea after the run (15e's fixtures, server 4's world read offline): the bands along the stronghold line as one lookup. */
function realSea(bands: number[]): (p: Vec3) => { name: string; boundingBox: string } | null {
  const looks = bands.map((k) => ({ kept: readSite(`15e-z15d-s4-sea${k}`).kept, at: siteLookup(readSite(`15e-z15d-s4-sea${k}`)) }));
  return (p) => {
    for (const b of looks) {
      const K = b.kept;
      if (p.x >= K.x0 && p.x < K.x1 + 1 && p.z >= K.z0 && p.z < K.z1 + 1) return b.at(p);
    }
    return null;
  };
}

/** The leg z15d-s4 swam (181.3 min) and 15e's drills swam in every arm: from the land 5 over the sea to 160 along the stronghold line. */
const LEG = { start: { x: 13346.5, y: 67, z: -11870.5 }, target: { x: 13285.8, z: -11722.8 } };

test("z15d-s4's own sea: the leg's start sees no water at the feet's height (goTo's crossing at the start not asked); on the line a pool of 2 at 9 (no stop: swum or walked round), the sea from the beach at 52 long (the stop)", () => {
  const at = realSea([0, 1, 2, 3, 4]);
  const { start, target } = LEG;
  const len = Math.hypot(target.x - start.x, target.z - start.z);
  // swim.ts waterRun's reading at the start: the cells at the feet's height and the one under them, along the line.
  let feetWet = 0;
  for (let k = 0; k <= Math.ceil(len); k++) {
    const q = new Vec3(start.x + ((target.x - start.x) * k) / len, start.y, start.z + ((target.z - start.z) * k) / len);
    const w = (p: Vec3): boolean => /water|seagrass|kelp/.test(at(p.floored())?.name ?? "");
    if (w(q) || w(q.offset(0, -1, 0))) feetWet++;
  }
  assert.equal(feetWet, 0, "no water on the line at the feet's height or under them");
  assert.ok(seaRun(at, start, target).run >= BOAT_ACROSS_FROM, "15e's seaRun reads the sea from the start (the boat crafted there)");
  // The first column of each stretch of open water on the line (read as seaRun reads it from the start's height), the node at its top.
  const firsts: Array<{ k: number; node: { x: number; y: number; z: number } }> = [];
  let wasWet = false;
  for (let k = 1; k <= Math.floor(len); k++) {
    const x = Math.floor(start.x + ((target.x - start.x) * k) / len);
    const z = Math.floor(start.z + ((target.z - start.z) * k) / len);
    const wet = wetColumn(at, x, z, start.y);
    let y = start.y;
    while (wet && !/water|seagrass|kelp/.test(at(new Vec3(x, y, z))?.name ?? "")) y--;
    if (wet && !wasWet) firsts.push({ k, node: { x, y, z } });
    wasWet = wet;
  }
  assert.deepEqual(firsts.map((f) => f.k), [9, 52], "the pool at 9, the sea from 52");
  const judged = firsts.map((f) => ({ k: f.k, sea: stretchAhead(at, f.node, target), stop: judgeEdge(look({ feet: { x: f.node.x + 0.5, y: 63, z: f.node.z - 1.5 }, path: [f.node], wet: () => true, stretch: (n) => stretchAhead(at, n, target) })) }));
  assert.ok(judged[0].sea.run < BOAT_ACROSS_FROM && judged[0].stop === null, `the pool: ${JSON.stringify(judged[0].sea)}`);
  assert.ok(judged[1].sea.run >= 90 && judged[1].stop !== null, `the sea: ${JSON.stringify(judged[1].sea)}`);
});

// 15e (z15d-s4, 180.1 min): the boat crafted first for a long stretch of open water with none carried (boatCraft.ts) and
// the boat back after a landing (boatWater.ts boatBackKnobs). The pure decisions: the wood counted by kind (5 planks of
// one overworld kind, logs split, no crimson or warped, bamboo a raft), the table (carried, made of what is left, near),
// the logs a trunk must give, the stretch read on the line (at the feet's height or the water's top under it), when a walk
// asks for a boat at all; and the cause of the lost drop: a dynamic import of mineflayer-pathfinder has no named `goals`.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { BOAT_ACROSS_FROM, boatSpot, edgeStand, waterTopNear } from "./boatWater";
import { boatCraftKnobs, boatItemOf, boatPlan, judgeBoatFirst, logsForBoat, seaRun, SEA_BELOW, type BoatFirstWatch } from "./boatCraft";

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("prismarine-registry")("1.21.11");
const BlockFor = require("prismarine-block")(registry);
/* eslint-enable @typescript-eslint/no-require-imports */

test("boatPlan: z15d-s4's wood after the landing (3 oak planks, an oak log, a birch log, a birch plank, a table): an oak boat, one log split first", () => {
  const plan = boatPlan({ oak_planks: 3, oak_log: 1, birch_log: 1, birch_planks: 1, crafting_table: 1, ender_eye: 14 });
  assert.deepEqual(plan, { kind: "oak", boat: "oak_boat", planks: "oak_planks", split: 4, log: "oak_log", table: "carried" });
});

test("boatPlan: the planks of one kind count, not all wood: 3 oak and 3 birch planks make no boat; nor crimson or warped", () => {
  assert.equal(boatPlan({ oak_planks: 3, birch_planks: 3, crafting_table: 1 }), null);
  assert.equal(boatPlan({ crimson_planks: 12, crafting_table: 1 }), null);
  assert.equal(boatPlan({ warped_stem: 3, crafting_table: 1 }), null);
  assert.equal(boatPlan({ oak_planks: 4, crimson_stem: 4, crafting_table: 1 }), null);
});

test("boatPlan: a kind with planks enough first (nothing split), else the kind with the most wood; a stripped log or a wood block splits too", () => {
  assert.equal(boatPlan({ spruce_planks: 5, birch_log: 3, crafting_table: 1 })?.kind, "spruce");
  assert.equal(boatPlan({ spruce_planks: 5, birch_log: 3, crafting_table: 1 })?.split, 0);
  assert.equal(boatPlan({ spruce_log: 1, birch_log: 2, crafting_table: 1 })?.kind, "birch");
  assert.deepEqual(boatPlan({ stripped_acacia_log: 2, crafting_table: 1 }), { kind: "acacia", boat: "acacia_boat", planks: "acacia_planks", split: 8, log: "stripped_acacia_log", table: "carried" });
  assert.equal(boatPlan({ dark_oak_wood: 2, crafting_table: 1 })?.boat, "dark_oak_boat");
});

test("boatPlan: no table carried: one made of what is left (4 planks of another kind, any log), else one near, else none", () => {
  assert.equal(boatPlan({ oak_planks: 5, crimson_planks: 4 })?.table, "planks");
  assert.equal(boatPlan({ oak_planks: 5 }), null);
  assert.equal(boatPlan({ oak_planks: 5 }, true)?.table, "near");
  assert.equal(boatPlan({ oak_log: 2 }), null, "8 oak planks: the boat's 5 and a table's 4 are 9");
  assert.deepEqual(boatPlan({ oak_log: 3 }), { kind: "oak", boat: "oak_boat", planks: "oak_planks", split: 8, log: "oak_log", table: "log" });
  assert.equal(boatPlan({ oak_planks: 9 })?.table, "planks");
});

test("boatPlan: bamboo makes a raft (a bamboo block 2 planks)", () => {
  assert.equal(boatItemOf("bamboo"), "bamboo_raft");
  assert.equal(boatPlan({ bamboo_planks: 5, crafting_table: 1 })?.boat, "bamboo_raft");
  assert.deepEqual(boatPlan({ bamboo_block: 3, crafting_table: 1 }), { kind: "bamboo", boat: "bamboo_raft", planks: "bamboo_planks", split: 6, log: "bamboo_block", table: "carried" });
});

test("logsForBoat: the logs a trunk must give for the boat (and its table): 1 with the run's 3 oak planks and a table, 2 with a table alone, 3 with nothing; never of crimson", () => {
  assert.equal(logsForBoat({ oak_planks: 3, crafting_table: 1 }, "oak_log"), 1);
  assert.equal(logsForBoat({ oak_planks: 3, crafting_table: 1 }, "birch_log"), 2);
  assert.equal(logsForBoat({ crafting_table: 1 }, "birch_log"), 2);
  assert.equal(logsForBoat({}, "spruce_log"), 3);
  assert.equal(logsForBoat({ crafting_table: 1 }, "crimson_stem"), null);
  assert.equal(logsForBoat({ oak_planks: 3, oak_log: 1, crafting_table: 1 }, "oak_log"), 1, "asked only when none can be made: one more still says 1");
});

/** A world by columns: land with its ground's top at `ground` (x < 10 and x >= 10 + sea), the sea's top cell at 62 between; `wall` a solid column at 67 and over. */
function world(o: { ground?: number; sea?: number; wallAt?: number } = {}): (p: Vec3) => { name: string; boundingBox: string } | null {
  const ground = o.ground ?? 66;
  const sea = o.sea ?? 30;
  return (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const name = o.wallAt !== undefined && x === o.wallAt && y >= 60 ? "stone" : x >= 10 && x < 10 + sea ? (y <= 62 ? "water" : "air") : y <= ground ? "grass_block" : "air";
    return BlockFor.fromString(`minecraft:${name}`, 0);
  };
}

test("seaRun: the line read at the feet's height and the water's top under it: 5 over the sea (z15d-s4's leg) the sea counts; under SEA_BELOW only", () => {
  assert.deepEqual(seaRun(world(), { x: 0.5, y: 67, z: 0.5 }, { x: 60.5, z: 0.5 }), { run: 30, open: false });
  assert.deepEqual(seaRun(world(), { x: 0.5, y: 63, z: 0.5 }, { x: 60.5, z: 0.5 }), { run: 30, open: false });
  assert.equal(seaRun(world({ ground: 75 }), { x: 0.5, y: 76, z: 0.5 }, { x: 60.5, z: 0.5 }).run, 0, `the sea ${76 - 62} under the feet: more than ${SEA_BELOW}`);
  assert.equal(seaRun(world(), { x: 0.5, y: 67, z: 0.5 }, { x: 60.5, z: 0.5 }, 4).run, 0);
  assert.equal(seaRun(world({ wallAt: 25 }), { x: 0.5, y: 67, z: 0.5 }, { x: 60.5, z: 0.5 }).run, 15, "a wall in the sea splits the stretch (15 before it, 14 after)");
});

test("seaRun: a stretch still going where the read stops is open", () => {
  const r = seaRun(world({ sea: 500 }), { x: 0.5, y: 63, z: 0.5 }, { x: 600.5, z: 0.5 }, SEA_BELOW, 160);
  assert.equal(r.run, 151);
  assert.equal(r.open, true);
});

function watch(over: Partial<BoatFirstWatch> = {}): BoatFirstWatch {
  return { on: true, dimension: "overworld", boatCarried: false, reacting: false, riding: false, wet: null, now: 1000, quietUntil: 0, sea: () => ({ run: 60, open: false }), ...over };
}

test("judgeBoatFirst: a boat wanted before a walk across a long stretch, on dry ground in the overworld with none carried; not in the water, the Nether, a reflex's walk, a ride, nor again too soon", () => {
  assert.deepEqual(judgeBoatFirst(watch()), { run: 60, open: false });
  assert.equal(judgeBoatFirst(watch({ boatCarried: true })), null);
  assert.equal(judgeBoatFirst(watch({ dimension: "the_nether" })), null);
  assert.equal(judgeBoatFirst(watch({ reacting: true })), null);
  assert.equal(judgeBoatFirst(watch({ riding: true })), null);
  assert.equal(judgeBoatFirst(watch({ wet: "the bot is in the water" })), null);
  assert.equal(judgeBoatFirst(watch({ quietUntil: 2000 })), null);
  assert.equal(judgeBoatFirst(watch({ sea: () => ({ run: BOAT_ACROSS_FROM - 1, open: false }) })), null);
  assert.deepEqual(judgeBoatFirst(watch({ sea: () => ({ run: BOAT_ACROSS_FROM, open: false }) })), { run: BOAT_ACROSS_FROM, open: false });
  assert.equal(judgeBoatFirst(watch({ on: false })), null, "the knob off: the line");
  assert.equal(boatCraftKnobs.craft && boatCraftKnobs.wood, true, "on by default");
});

test("15e's cause: a dynamic import of mineflayer-pathfinder has no named goals here (the bank walk's TypeError); the static import has", async () => {
  const dynamic = (await import("mineflayer-pathfinder")) as unknown as { goals?: unknown };
  assert.equal(typeof goals.GoalBlock, "function");
  assert.equal(dynamic.goals, undefined);
});

test("15e: no body module takes goals (or another named export) from a dynamic import of mineflayer-pathfinder", () => {
  const dir = __dirname;
  const bad: string[] = [];
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith(".ts") || f.endsWith(".test.ts")) continue;
    const text = fs.readFileSync(path.join(dir, f), "utf8");
    if (/const\s*\{[^}]*\}\s*=\s*await import\("mineflayer-pathfinder"\)/.test(text)) bad.push(f);
  }
  assert.deepEqual(bad, []);
});

/** The drills' arena sea: grass with its top at 201 for z under 9616, water to y 200 from z 9616 on. */
function shore(p: Vec3): unknown {
  const x = Math.floor(p.x);
  const y = Math.floor(p.y);
  const z = Math.floor(p.z);
  const name = y < 198 ? "stone" : z >= 9616 ? (y <= 200 ? "water" : "air") : y <= 200 ? "grass_block" : "air";
  const b = BlockFor.fromString(`minecraft:${name}`, 0);
  b.position = new Vec3(x, y, z);
  return b;
}

test("edgeStand (rowKnobs.toTheEdge): 2.5 off the water no point to set the boat is in reach (its box fits from the second row on); the stand a step nearer has one", () => {
  const at = shore as never;
  const feet = new Vec3(9630.5, 201, 9613.5);
  const top = waterTopNear(at, feet);
  assert.equal(top, 200);
  const toward = { x: 9630.5, z: 9690.5 };
  assert.equal(boatSpot(at, feet.offset(0, 1.62, 0), feet, 200, toward, () => true), null, "none from 2.5 off");
  const edge = edgeStand(at, feet, 200, toward, () => true);
  assert.deepEqual(edge && { x: edge.x, y: edge.y, z: edge.z }, { x: 9630, y: 201, z: 9614 });
  const from = new Vec3(9630.5, 201, 9614.5);
  assert.ok(boatSpot(at, from.offset(0, 1.62, 0), from, 200, toward, () => true), "one from the step nearer");
});

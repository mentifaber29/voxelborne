// Round burn1 (docs/phases/burn1.md): the fire's answer once out of the lava (lavaEscape.ts afterLavaOrder, directWater), pure.
// Toby on 2026-12-11 in the owner's own world: out of the lava at 5 health and burning, no water bucket, 64 cooked meals; the
// nearest water the thin end of the portal cast's run at the lava's lip. escape_lava walked "to water" for the rest of its 8 s,
// the meal began at 0.1 health. The owner's order: the bucket, else water the body steps into directly, else the meal at once.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { afterLavaOrder, directWater, DIRECT_WATER, FIRE_FIRST_AT } from "./lavaEscape";
import { waterPullsIntoLava, type CellInfo, type Lookup } from "./lavaFlow";

const EMPTY = new Set(["air", "cave_air", "lava", "water", "fire"]);
const at = (x: number, y: number, z: number): string => `${x},${y},${z}`;
const V = (x: number, y: number, z: number): Vec3 => new Vec3(x, y, z);

function world(cells: Record<string, string>, fill = "air"): Lookup {
  return (p: Vec3): CellInfo => {
    const raw = cells[at(p.x, p.y, p.z)] ?? fill;
    const [name, level] = raw.split(":");
    return { name, boundingBox: EMPTY.has(name) ? "empty" : "block", metadata: level ? Number(level) : 0 };
  };
}

/** A stone floor (its top at y 1) from x -8 to 8, z -8 to 8, `extra` over it. */
function floor(extra: Record<string, string> = {}): Lookup {
  const c: Record<string, string> = {};
  for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) for (let y = -2; y <= 0; y++) c[at(x, y, z)] = "stone";
  return world({ ...c, ...extra });
}

/**
 * Toby's place at the lava lake of (223..232, 23, -9..-3), as the model's looks of that run read it (the trace's block probes at
 * 45:15 to 47:48): the lake's lava at y 23, obsidian under the cast's water, the water's levels at y 24 (7 the thinnest, at the
 * lip), rock west and south of the lake, and the escape's cobblestone in the lava at (223, 23, -6).
 */
function tobySite(): Lookup {
  const c: Record<string, string> = {};
  const fill = (a: [number, number, number], b: [number, number, number], name: string): void => {
    for (let x = a[0]; x <= b[0]; x++) for (let y = a[1]; y <= b[1]; y++) for (let z = a[2]; z <= b[2]; z++) c[at(x, y, z)] = name;
  };
  fill([214, 22, -16], [236, 22, 0], "stone");
  fill([223, 23, -9], [232, 23, -3], "lava");
  fill([224, 23, -12], [232, 23, -8], "obsidian");
  fill([225, 23, -7], [232, 23, -7], "obsidian");
  fill([226, 23, -6], [232, 23, -6], "obsidian");
  fill([227, 23, -5], [232, 23, -5], "obsidian");
  fill([214, 23, -16], [222, 23, 0], "stone");
  fill([214, 24, -16], [222, 24, -7], "stone");
  fill([214, 24, -4], [224, 24, 0], "stone");
  fill([214, 23, -4], [232, 23, 0], "stone");
  fill([223, 23, -16], [223, 23, -9], "stone");
  fill([223, 24, -16], [223, 24, -10], "stone");
  c[at(222, 24, -6)] = "air";
  c[at(222, 24, -5)] = "air";
  c[at(223, 23, -6)] = "cobblestone";
  const water: Array<[number, number, number]> = [
    [223, -9, 7], [224, -8, 7], [224, -9, 6], [224, -10, 5], [225, -7, 7], [225, -8, 6], [225, -9, 5], [225, -10, 4], [226, -6, 7], [226, -7, 6], [226, -8, 5], [226, -9, 4],
    [226, -10, 3], [227, -5, 7], [227, -6, 6], [227, -7, 5], [227, -8, 4], [227, -9, 3], [227, -10, 2], [228, -5, 6], [228, -6, 5], [228, -7, 4], [228, -8, 3], [228, -9, 2],
    [228, -10, 1], [229, -9, 1], [229, -8, 2], [229, -7, 3], [229, -6, 4], [229, -5, 5]
  ];
  for (const [x, z, level] of water) c[at(x, 24, z)] = `water:${level}`;
  c[at(229, 24, -10)] = "water";
  return world(c);
}

test("burn1: the order of the fire's answers out of the lava: the bucket, the water stepped into, the meal; none when it does not burn", () => {
  const s = { burning: true, bucket: false, water: false, health: 5, food: 16, hasFood: true };
  // Toby: no bucket, no water to step into, cooked meals carried: the meal, and nothing before it.
  assert.deepEqual(afterLavaOrder(s), ["meal"]);
  assert.deepEqual(afterLavaOrder({ ...s, bucket: true }), ["pour", "meal"]);
  assert.deepEqual(afterLavaOrder({ ...s, water: true }), ["water", "meal"]);
  assert.deepEqual(afterLavaOrder({ ...s, bucket: true, water: true }), ["pour", "water", "meal"]);
  // A full bar takes no meal (the game lets none be eaten), nor a body that is not hurt, nor one with nothing to eat.
  assert.deepEqual(afterLavaOrder({ ...s, food: 20 }), []);
  assert.deepEqual(afterLavaOrder({ ...s, health: 20 }), []);
  assert.deepEqual(afterLavaOrder({ ...s, hasFood: false }), []);
  assert.deepEqual(afterLavaOrder({ ...s, bucket: true, hasFood: false }), ["pour"]);
  assert.deepEqual(afterLavaOrder({ ...s, burning: false, bucket: true, water: true }), []);
  // The health at which the answer comes before the walk clear of the edge: Toby's 5 is under it.
  assert.ok(5.1 <= FIRE_FIRST_AT);
});

test("burn1: Toby's place: the cast's run at the lava's lip is no water to step into, from the pillar's block and from the edge it walked clear to", () => {
  const w = tobySite();
  // Out of the lava on the cobblestone the escape set at (223, 23, -6): the run's thin end at (224, 24, -8) is 2.2 off, the
  // nearest water by far (what the line walked to), and the run carries a body standing in it over the lip.
  const pillar = { x: 223.5, y: 24, z: -5.5 };
  assert.equal(w(V(224, 24, -8))?.name, "water");
  assert.ok(Math.hypot(224.5 - pillar.x, -7.5 - pillar.z) < DIRECT_WATER);
  assert.ok(waterPullsIntoLava(w, { x: 224.5, y: 24, z: -7.5 }), "the run's thin end carries a body into the lava");
  assert.equal(directWater(w, pillar), null);
  // Nor from where the escape walked clear of the pool's edge, (222, 24, -5).
  assert.equal(directWater(w, { x: 222.5, y: 24, z: -4.5 }), null);
  // So the order there is the meal alone (no bucket: its water lay in the world).
  assert.deepEqual(afterLavaOrder({ burning: true, bucket: false, water: directWater(w, pillar) !== null, health: 5.1, food: 16, hasFood: true }), ["meal"]);
});

test("burn1: a still pool beside the body is stepped into: at the feet's level, and one lower", () => {
  // Two cells east at the feet's level, in a basin (stone round it): no run.
  const level = floor({ [at(2, 1, 0)]: "water", [at(3, 1, 0)]: "stone", [at(2, 1, 1)]: "stone", [at(2, 1, -1)]: "stone" });
  assert.deepEqual(directWater(level, { x: 0.5, y: 1, z: 0.5 })?.toArray(), [2, 1, 0]);
  // A pool one lower (the floor's cell is the water).
  const lower = floor({ [at(2, 0, 0)]: "water" });
  assert.deepEqual(directWater(lower, { x: 0.5, y: 1, z: 0.5 })?.toArray(), [2, 0, 0]);
  // The nearest of two.
  const two = floor({ [at(2, 0, 0)]: "water", [at(0, 0, -1)]: "water" });
  assert.deepEqual(directWater(two, { x: 0.5, y: 1, z: 0.5 })?.toArray(), [0, 0, -1]);
});

test("burn1: not directly: too far, lava on the way or beside it, a wall on the line, a roof over it", () => {
  const pool = { [at(2, 0, 0)]: "water" };
  const body = { x: 0.5, y: 1, z: 0.5 };
  assert.ok(directWater(floor(pool), body));
  // Further than DIRECT_WATER across.
  assert.equal(directWater(floor({ [at(5, 0, 0)]: "water" }), body), null);
  // Lava in the floor on the line to it.
  assert.equal(directWater(floor({ ...pool, [at(1, 0, 0)]: "lava" }), body), null);
  // Lava beside the water (its diagonal too).
  assert.equal(directWater(floor({ ...pool, [at(3, 0, 1)]: "lava" }), body), null);
  // A wall between (the body's cells).
  assert.equal(directWater(floor({ ...pool, [at(1, 1, 0)]: "stone", [at(1, 2, 0)]: "stone" }), body), null);
  // A block over the water: nowhere to stand in it.
  assert.equal(directWater(floor({ ...pool, [at(2, 1, 0)]: "stone" }), body), null);
  // No water at all.
  assert.equal(directWater(floor(), body), null);
});

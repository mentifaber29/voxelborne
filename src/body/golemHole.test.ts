// Round golem1 (docs/phases/golem1.md): where the hole can be dug that a golem which strikes back is fought from.
import assert from "node:assert/strict";
import { test } from "node:test";
import { HOLE_FROM_GOLEM, holeAt, planHole } from "./golemHole";
import type { GolemCell, GolemCellKind } from "./golemPlan";

const key = (c: GolemCell): string => `${c.x},${c.y},${c.z}`;
const ground = (cells: Record<string, GolemCellKind> = {}) => (c: GolemCell): GolemCellKind => cells[key(c)] ?? (c.y <= 63 ? "full" : "air");
const TOP = { x: 0, y: 64, z: 0 };

test("golem1: the hole is one wide and two deep, dug from beside it", () => {
  const hole = holeAt(ground(), TOP);
  assert.ok(hole);
  assert.deepEqual(hole.dig.map(key), ["0,63,0", "0,62,0"]);
  assert.equal(key(hole.bottom), "0,62,0");
  assert.equal(key(hole.beside), "1,64,0");
  assert.ok(holeAt(ground({ "0,63,0": "air", "0,62,0": "air" }), TOP), "one that is dug already is as good");
});

test("golem1: no hole where a wall of it is open, the floor under it is missing, the ground round it is not level, or water is in it", () => {
  assert.equal(holeAt(ground({ "1,62,0": "air" }), TOP), null, "a cave beside it");
  assert.equal(holeAt(ground({ "0,61,0": "air" }), TOP), null, "a cave under it");
  assert.equal(holeAt(ground({ "1,63,1": "air" }), TOP), null, "a step down beside it: the golem's box would reach lower");
  assert.equal(holeAt(ground({ "0,62,0": "other" }), TOP), null, "water");
  assert.ok(holeAt(ground({ "1,64,1": "clear" }), TOP), "grass is nothing");
});

test("golem1: a column one higher beside the hole does no harm, while five of the eight are level and one side is to dig from", () => {
  const up = (...cells: string[]): Record<string, GolemCellKind> => Object.fromEntries(cells.map((c) => [c, "full"]));
  assert.ok(holeAt(ground(up("1,64,1")), TOP));
  const slope = holeAt(ground(up("1,64,-1", "1,64,0", "1,64,1")), TOP);
  assert.ok(slope, "a slope: one side of three higher");
  assert.equal(key(slope.beside), "-1,64,0", "dug from a level side");
  assert.equal(holeAt(ground(up("1,64,-1", "1,64,0", "1,64,1", "0,64,1")), TOP), null, "too much of it higher");
  assert.equal(holeAt(ground({ "1,64,1": "other" }), TOP), null, "water or a slab beside it");
});

test("golem1: the best hole is about 7 from the golem, and never at its feet", () => {
  const golem = { x: 10.5, y: 64, z: 0.5 };
  const plans = planHole(ground(), { from: TOP, golem });
  assert.ok(plans.length > 0);
  const off = (p: (typeof plans)[number]): number => Math.hypot(p.bottom.x + 0.5 - golem.x, p.bottom.z + 0.5 - golem.z);
  assert.ok(Math.abs(off(plans[0]) - HOLE_FROM_GOLEM.best) <= 1, String(off(plans[0])));
  for (const p of plans) assert.ok(off(p) >= HOLE_FROM_GOLEM.min && off(p) <= HOLE_FROM_GOLEM.max);
  assert.deepEqual(planHole(ground(), { from: TOP, golem: { x: 40, y: 64, z: 0 } }), [], "too far off");
});

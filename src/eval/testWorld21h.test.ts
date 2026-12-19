// 21h (docs/phases/21h.md): a short scenario on places of the tests' seed is refused in another world (a named pool server's
// world is random now), in words; every other scenario runs in any world.
import assert from "node:assert/strict";
import { test } from "node:test";
import { hashedSeedOf } from "../core/worldSeen";
import { SCENARIOS } from "./scenarios/index";
import { testWorldNeed, testWorldRefusal } from "./testWorld";

const TESTS = { hashedSeed: hashedSeedOf("mcagent-eval"), age: 1000 };
const RANDOM = { hashedSeed: "0123456789abcdef", age: 1000 };

test("21h: which scenarios need the tests' world: the Nether ledge's spot and the arena's natural fortress, no other", () => {
  const env = {};
  const needing = SCENARIOS.filter((s) => testWorldNeed(s, env) !== null).map((s) => s.id).sort();
  assert.deepEqual(needing, ["f1-arena-natural", "n5-boat-down"]);
  for (const s of SCENARIOS.filter((x) => x.freshWorld)) assert.equal(testWorldNeed(s, env), null, s.id);
});

test("21h: refused in another world, run in the tests' world, in words that say how to run it", () => {
  const ledge = SCENARIOS.find((s) => s.setup?.nether?.at)!;
  assert.equal(testWorldRefusal(ledge, TESTS, {}), null);
  const no = testWorldRefusal(ledge, RANDOM, {});
  assert.match(no ?? "", /needs the tests' world \(seed mcagent-eval\)/);
  assert.match(no ?? "", /0123456789abcdef/);
  assert.match(no ?? "", /without naming a server \(no MC_SERVER\)/);
  assert.match(testWorldRefusal(ledge, { hashedSeed: null, age: null }, {}) ?? "", /not sent/);
  const plain = SCENARIOS.find((s) => s.id === "t1-wooden-pickaxe")!;
  assert.equal(testWorldRefusal(plain, RANDOM, {}), null);
});

test("21h: the switches that put a scenario on the seed's places: NETHER_START_AT for a Nether start, ARENA_GROUND=natural", () => {
  const nether = SCENARIOS.find((s) => s.setup?.nether && !s.setup.nether.at && !s.setup.arena)!;
  assert.equal(testWorldNeed(nether, {}), null);
  assert.match(testWorldNeed(nether, { NETHER_START_AT: "10700,70,14500" }) ?? "", /NETHER_START_AT/);
  const copy = SCENARIOS.find((s) => s.setup?.arena && testWorldNeed(s, {}) === null)!;
  assert.match(testWorldNeed(copy, { ARENA_GROUND: "natural" }) ?? "", /natural ground/);
  assert.equal(testWorldNeed(copy, { ARENA_GROUND: "copy" }), null);
});

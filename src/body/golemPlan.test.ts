// Round golem1 (docs/phases/golem1.md): where an iron golem can be built, in what order, and what is missing for it.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { standsIn } from "./golemBuild";
import { golemCracks, golemNeeds, planAt, planGolem, type GolemCell, type GolemCellKind, type GolemPlan } from "./golemPlan";

const key = (c: GolemCell): string => `${c.x},${c.y},${c.z}`;
/** Level ground at y 63 (its top the floor of y 64), with cells of its own. */
function ground(cells: Record<string, GolemCellKind> = {}) {
  return (c: GolemCell): GolemCellKind => cells[key(c)] ?? (c.y <= 63 ? "full" : "air");
}
const FOOT = { x: 0, y: 64, z: 0 };
const EAST = { x: 1, z: 0 };
const planned = (p: GolemPlan | { why: string }): GolemPlan => {
  assert.ok(!("why" in p), JSON.stringify(p));
  return p as GolemPlan;
};

test("golem1: the T lies flat, the foot first, the head last and nearest to the bot's stand", () => {
  const p = planned(planAt(ground(), FOOT, EAST));
  assert.deepEqual(p.iron.map(key), ["0,64,0", "1,64,-1", "1,64,1", "1,64,0"]);
  assert.equal(key(p.head), "2,64,0");
  assert.equal(key(p.stand), "3,64,0");
  assert.deepEqual(p.clear, []);
});

test("golem1: the four cells beside the head and the foot are air: a plant there is dug away, a block refuses the place", () => {
  const grass = planned(planAt(ground({ "0,64,1": "clear", "2,64,-1": "clear", "1,64,0": "clear" }), FOOT, EAST));
  assert.deepEqual(grass.clear.map(key).sort(), ["0,64,1", "1,64,0", "2,64,-1"]);
  for (const beside of ["0,64,1", "0,64,-1", "2,64,1", "2,64,-1"]) {
    assert.ok("why" in planAt(ground({ [beside]: "full" }), FOOT, EAST), beside);
    assert.ok("why" in planAt(ground({ [beside]: "other" }), FOOT, EAST), `${beside}: water, a slab`);
  }
});

test("golem1: no place without a full floor, room for the golem, or a stand", () => {
  assert.match(JSON.stringify(planAt(ground({ "1,63,1": "air" }), FOOT, EAST)), /no full block under \(1, 64, 1\)/);
  assert.match(JSON.stringify(planAt(ground({ "-1,64,0": "full" }), FOOT, EAST)), /no room for the golem/);
  assert.match(JSON.stringify(planAt(ground({ "0,66,0": "full" }), FOOT, EAST)), /no room for the golem/);
  assert.match(JSON.stringify(planAt(ground({ "3,64,0": "full", "3,64,1": "full", "3,64,-1": "full" }), FOOT, EAST)), /nowhere to stand/);
  assert.match(JSON.stringify(planAt(ground({ "2,65,0": "other" }), FOOT, EAST)), /no sight of the ground/, "leaves over the head (golem1b)");
  assert.equal(key(planned(planAt(ground({ "3,64,0": "full" }), FOOT, EAST)).stand), "3,64,-1", "a stand beside it");
});

test("golem1: a build that was cut is gone on with: iron and a pumpkin that stand count", () => {
  const kindAt = ground({ "5,64,5": "iron", "6,64,5": "iron", "7,64,5": "pumpkin" });
  const { plans } = planGolem(kindAt, { from: { x: 0, y: 64, z: 0 } });
  assert.equal(key(plans[0].foot), "5,64,5");
  assert.equal(plans[0].iron.length, 2);
  assert.equal(plans[0].pumpkinSet, true);
  assert.ok("why" in planAt(ground({ "2,64,0": "pumpkin" }), FOOT, EAST), "a pumpkin that grew there is in the way");
});

test("golem1: the place the caller names is the only one looked at; none has a reason", () => {
  const named = planGolem(ground(), { from: { x: 9, y: 64, z: 0 }, foot: FOOT });
  assert.equal(named.plans.length, 4);
  assert.ok(named.plans.every((p) => key(p.foot) === "0,64,0"));
  assert.equal(key(named.plans[0].stand), "3,64,0", "the side the bot is on first");
  const none = planGolem(() => "other", { from: FOOT, foot: FOOT });
  assert.equal(none.plans.length, 0);
  assert.match(none.why, /no full block/);
});

test("golem1: what is missing, by item", () => {
  assert.deepEqual(golemNeeds({ iron_block: 4, carved_pumpkin: 1 }), { craft: 0, head: "carved_pumpkin", missing: {} });
  assert.deepEqual(golemNeeds({ iron_ingot: 36, jack_o_lantern: 1 }), { craft: 4, head: "jack_o_lantern", missing: {} });
  assert.deepEqual(golemNeeds({ iron_block: 3, iron_ingot: 9, pumpkin: 1, shears: 1 }), { craft: 1, head: "shears", missing: {} });
  assert.deepEqual(golemNeeds({ iron_block: 1, iron_ingot: 20, pumpkin: 1 }).missing, { iron_ingot: 7, shears: 1 });
  assert.deepEqual(golemNeeds({}).missing, { iron_ingot: 36, pumpkin: 1, shears: 1 });
  assert.deepEqual(golemNeeds({ iron_block: 2, shears: 1 }, 2, true), { craft: 0, head: "shears", missing: {} }, "a pumpkin that stands is carved");
});

test("golem1: a golem's cracks by its health", () => {
  assert.deepEqual([100, 75, 74, 50, 49, 25, 24].map(golemCracks), [0, 0, 1, 1, 2, 2, 3]);
});

test("golem1c: what lies on the ground is nobody standing in a cell, a boat or a mob is (types as minecraft-data 1.21.11 has them)", () => {
  const at = (name: string, type: string, width: number, height: number): Bot => {
    const bot = { entity: { id: 1 }, entities: { 2: { id: 2, name, type, width, height, isValid: true, position: new Vec3(0.5, 64, 0.5) } } };
    return bot as unknown as Bot;
  };
  const cell = { x: 0, y: 64, z: 0 };
  assert.equal(standsIn(at("item", "other", 0.25, 0.25), cell), false);
  assert.equal(standsIn(at("experience_orb", "other", 0.5, 0.5), cell), false);
  assert.equal(standsIn(at("arrow", "projectile", 0.5, 0.5), cell), false);
  assert.equal(standsIn(at("oak_boat", "other", 1.375, 0.5625), cell), true);
  assert.equal(standsIn(at("minecart", "other", 0.98, 0.7), cell), true);
  assert.equal(standsIn(at("cow", "animal", 0.9, 1.4), cell), true);
});

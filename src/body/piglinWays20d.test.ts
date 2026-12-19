// Round 20d without a server (docs/phases/20d.md): with no golden helmet in the Nether the walks go round piglins
// (piglinWays.ts), z20g-s8's last walk through a crimson forest of 5 crossbow piglins after its helmet broke.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { Vec3 } from "vec3";
import { PIGLIN_CLEAR, PIGLIN_STEP_COST, piglinStepCost, piglinStepCostOf, piglinWaysKnobs, piglinWaysOf, piglinsWeighed } from "./piglinWays";

const knobWas = piglinWaysKnobs.round;
afterEach(() => void (piglinWaysKnobs.round = knobWas));

/** z20g-s8 at 203.9: the bot in the crimson forest at about (1137, 38, -1698), piglins round it. */
const PIGLINS = [
  { x: 1150.5, y: 38, z: -1700.5 },
  { x: 1144.5, y: 39, z: -1689.5 }
];
const NETHER = { dimension: "the_nether", goldWorn: false, piglins: PIGLINS };

test("20d: in the Nether with no gold worn a step within 16 of a piglin costs as a bear family's, further out nothing", () => {
  assert.equal(piglinsWeighed(NETHER), true);
  assert.equal(piglinStepCostOf(NETHER, { x: 1137, y: 38, z: -1698 }), PIGLIN_STEP_COST);
  assert.equal(piglinStepCostOf(NETHER, { x: 1150 - PIGLIN_CLEAR - 2, y: 38, z: -1720 }), 0);
  // Over 8 above or below it: not weighed (another floor of the Nether).
  assert.equal(piglinStepCostOf(NETHER, { x: 1150, y: 50, z: -1700 }), 0);
});

test("20d: gold worn, another dimension, no piglin about, or the knob off: no cost", () => {
  const p = { x: 1150, y: 38, z: -1700 };
  assert.equal(piglinStepCostOf({ ...NETHER, goldWorn: true }, p), 0);
  assert.equal(piglinStepCostOf({ ...NETHER, dimension: "overworld" }, p), 0);
  assert.equal(piglinStepCostOf({ ...NETHER, piglins: [] }, p), 0);
  piglinWaysKnobs.round = false;
  assert.equal(piglinStepCostOf(NETHER, p), 0);
});

/** A bot as piglinWaysOf reads it: the Nether, the armour worn (slots 5 to 8), the entities about. */
function fakeBot(worn: string[], entities: Array<{ name: string; at: { x: number; y: number; z: number }; health?: number }>, dimension = "the_nether"): never {
  const slots: unknown[] = new Array(46).fill(null);
  worn.forEach((name, i) => (slots[5 + i] = name ? { name, count: 1 } : null));
  const self = { id: 0, name: "player", position: new Vec3(1137.5, 38, -1697.5) };
  const all: Record<number, unknown> = { 0: self };
  entities.forEach((e, i) => (all[i + 1] = { id: i + 1, name: e.name, position: new Vec3(e.at.x, e.at.y, e.at.z), ...(e.health !== undefined ? { health: e.health } : {}) }));
  return { entity: self, entities: all, inventory: { slots }, game: { dimension } } as never;
}

test("20d: the bot's own reading: piglins only (not zombified ones, not hoglins), and none while a golden piece is worn", () => {
  const mobs = [
    { name: "piglin", at: PIGLINS[0] },
    { name: "zombified_piglin", at: { x: 1140.5, y: 38, z: -1690.5 } },
    { name: "hoglin", at: { x: 1130.5, y: 38, z: -1700.5 } },
    { name: "piglin", at: { x: 1300.5, y: 38, z: -1700.5 } }
  ];
  const iron = fakeBot(["iron_helmet", "iron_chestplate", "iron_leggings", "iron_boots"], mobs);
  const s = piglinWaysOf(iron);
  assert.equal(s.goldWorn, false);
  assert.deepEqual(s.piglins, [PIGLINS[0]]);
  const cost = piglinStepCost(iron);
  assert.equal(cost({ position: { x: 1145, y: 38, z: -1700 } }), PIGLIN_STEP_COST);
  assert.equal(cost({}), 0);
  const gold = fakeBot(["golden_helmet", "iron_chestplate", "iron_leggings", "iron_boots"], mobs);
  assert.equal(piglinStepCost(gold)({ position: { x: 1145, y: 38, z: -1700 } }), 0);
  const overworld = fakeBot(["iron_helmet", "iron_chestplate", "iron_leggings", "iron_boots"], mobs, "overworld");
  assert.equal(piglinStepCost(overworld)({ position: { x: 1145, y: 38, z: -1700 } }), 0);
});

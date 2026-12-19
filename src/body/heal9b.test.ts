// Round 9b (docs/phases/9b.md): mc.gatherFood waited to heal when it could not heal. z7c-s1 (line 055c1fa, 32.7 min,
// slain by a zombie): hurt to 13.3 at 17.2 min before its first food, no food carried, the hunger bar 17 down to 14
// (vanilla regenerates only from 18): at 28.5 min mc.gatherFood({ meals: 16 }) waited its 40 s for health 16, walked 0,
// stopped "low health (13/20)" and said "heal first (eat, stay out of fights)"; the model waited for health, the night
// came, and it died. So while the body cannot heal, the call hunts down to HUNT_FLOOR; with food or a bar of 18 as before.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { HUNT_FLOOR, REGEN_FOOD, canHealBy, canHealNow, huntFloor, judgeGather, lowHuntKnobs, nextWords, type GatherState } from "./gatherFood";
import { gatherDanger } from "./gearDanger";
import { SAFE_HEALTH, type Safety } from "./tidy";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const mcData = require("minecraft-data")("1.21.11") as unknown;

const fakeBot = (food: number, items: Array<[string, number]>, dimension = "overworld"): Bot =>
  ({ food, game: { dimension }, inventory: { slots: [...new Array(9).fill(null), ...items.map(([name, count]) => ({ name, count }))] }, registry: mcData }) as unknown as Bot;

const calm = (over: Partial<Safety> = {}): Safety => ({ health: 20, burning: false, msSinceHurt: Infinity, hostiles: [], projectile: null, ...over });

/** The call's next step as the loop weighs it: the gathering's rule with the floor by the healing, then the judge. */
function step(o: { health: number; food: number; foodCarried: boolean; armoured?: boolean; safety?: Partial<Safety>; overworld?: boolean }): ReturnType<typeof judgeGather> {
  const overworld = o.overworld ?? true;
  const floor = huntFloor({ overworld, food: o.food, foodCarried: o.foodCarried });
  const unsafe = gatherDanger(calm({ health: o.health, ...o.safety }), o.armoured ?? false, floor);
  const s: GatherState = { dimension: overworld ? "overworld" : "the_nether", timeOfDay: 2000, now: 0, deadline: 540_000, meals: 0, cookable: 0, raw: 0, target: 16, cookMs: 0, underground: false, unsafe, health: o.health, canHeal: canHealBy({ food: o.food, foodCarried: o.foodCarried }) };
  return judgeGather(s);
}

test("9b: the body heals by itself with a food it eats carried (raw beef too) or a bar of 18 or more; not with nothing, nor with rotten flesh or raw chicken only", () => {
  assert.equal(REGEN_FOOD, 18);
  assert.equal(canHealBy({ food: 15, foodCarried: false }), false, "z7c-s1 at 28.5 min");
  assert.equal(canHealBy({ food: 17, foodCarried: false }), false);
  assert.equal(canHealBy({ food: 18, foodCarried: false }), true);
  assert.equal(canHealBy({ food: 15, foodCarried: true }), true);
  assert.equal(canHealNow(fakeBot(15, [])), false, "nothing carried");
  assert.equal(canHealNow(fakeBot(15, [["oak_log", 5], ["wooden_pickaxe", 1]])), false, "z7c-s1's inventory");
  assert.equal(canHealNow(fakeBot(15, [["beef", 1]])), true, "the body eats raw beef when hurt (food.ts chooseFood)");
  assert.equal(canHealNow(fakeBot(15, [["cooked_beef", 2]])), true);
  assert.equal(canHealNow(fakeBot(15, [["sweet_berries", 1]])), true);
  // Eaten by the body only under 14 (reflexes.ts lastResortFood), and no way to 16: no healing that a wait could await.
  assert.equal(canHealNow(fakeBot(15, [["rotten_flesh", 6]])), false);
  assert.equal(canHealNow(fakeBot(15, [["chicken", 2]])), false);
  assert.equal(canHealNow(fakeBot(18, [])), true, "the bar regenerates");
});

/** 17d: the line's floor and its stop (lowHuntKnobs.day off), for the 9b tests that pin them (heal17d.test.ts has the fix's). */
function onTheLine(check: () => void): void {
  const was = lowHuntKnobs.day;
  lowHuntKnobs.day = false;
  try {
    check();
  } finally {
    lowHuntKnobs.day = was;
  }
}

test("9b: the floor: HUNT_FLOOR in the overworld while the body cannot heal; SAFE_HEALTH with food, with a bar of 18, and in the Nether", () => onTheLine(() => {
  assert.ok(HUNT_FLOOR < SAFE_HEALTH && HUNT_FLOOR > 0);
  assert.equal(huntFloor({ overworld: true, food: 15, foodCarried: false }), HUNT_FLOOR);
  assert.equal(huntFloor({ overworld: true, food: 15, foodCarried: true }), SAFE_HEALTH);
  assert.equal(huntFloor({ overworld: true, food: 18, foodCarried: false }), SAFE_HEALTH);
  assert.equal(huntFloor({ overworld: false, food: 15, foodCarried: false }), SAFE_HEALTH, "the hoglin hunt as before");
  // The rule's default is the line's: the body's cooking, the chicken watcher, the chores (gearDanger.ts) are unchanged.
  assert.equal(gatherDanger(calm({ health: 15 }), false), "health 15/20");
  assert.equal(gatherDanger(calm({ health: 15 }), true), "health 15/20");
  assert.equal(gatherDanger(calm({ health: 15 }), false, HUNT_FLOOR), null);
  assert.equal(gatherDanger(calm({ health: HUNT_FLOOR - 1 }), false, HUNT_FLOOR), `health ${HUNT_FLOOR - 1}/20`);
}));

test("9b: no food, the bar under 18, health under 16: it hunts, not waits (z7c-s1: 13.3 and 15); with food or a bar of 18 the heal wait as before", () => {
  assert.deepEqual(step({ health: 13.3, food: 15, foodCarried: false }), { what: "food" }, "z7c-s1 at 28.5 min");
  assert.deepEqual(step({ health: 13.3, food: 17, foodCarried: false }), { what: "food" });
  assert.deepEqual(step({ health: HUNT_FLOOR, food: 15, foodCarried: false }), { what: "food" }, "at the floor");
  assert.deepEqual(step({ health: 13.3, food: 15, foodCarried: false, armoured: true }), { what: "food" }, "armoured the same");
  // As on the line.
  assert.deepEqual(step({ health: 13.3, food: 15, foodCarried: true }), { what: "heal", why: "health 13/20" });
  assert.deepEqual(step({ health: 13.3, food: 18, foodCarried: false }), { what: "heal", why: "health 13/20" });
  assert.deepEqual(step({ health: 13.3, food: 15, foodCarried: true, armoured: true }), { what: "heal", why: "health 13/20" });
  assert.deepEqual(step({ health: 17, food: 15, foodCarried: false }), { what: "food" });
  assert.deepEqual(step({ health: 13.3, food: 15, foodCarried: false, overworld: false }), { what: "stop", why: "not in the overworld" });
});

test("9b: the hostiles held as before while it hunts hurt: a zombie within 10, a skeleton within 24, an arrow, a hurt in the last 10 s", () => {
  const hurt = { health: 13.3, food: 15, foodCarried: false };
  assert.deepEqual(step({ ...hurt, safety: { hostiles: [{ name: "zombie", distance: 7, seesBot: false }] } }), { what: "avoid", why: "zombie 7 blocks away" });
  assert.deepEqual(step({ ...hurt, safety: { hostiles: [{ name: "skeleton", distance: 20, seesBot: false }] } }), { what: "avoid", why: "skeleton 20 blocks away" });
  assert.deepEqual(step({ ...hurt, safety: { projectile: "arrow" } }), { what: "avoid", why: "a arrow coming" });
  assert.deepEqual(step({ ...hurt, safety: { msSinceHurt: 3000 } }), { what: "avoid", why: "hurt 3 s ago" });
  assert.deepEqual(step({ ...hurt, safety: { burning: true } }), { what: "avoid", why: "burning" });
  assert.deepEqual(step({ ...hurt, armoured: true, safety: { hostiles: [{ name: "creeper", distance: 9, seesBot: false }] } }), { what: "avoid", why: "creeper 9 blocks away" });
});

test("9b: under the floor with nothing to heal with: a stop at once that says waiting heals nothing (no 'heal first'); 'low health' keeps its words", () => onTheLine(() => {
  const low = step({ health: HUNT_FLOOR - 2, food: 15, foodCarried: false });
  assert.equal(low.what, "stop");
  const why = (low as { why: string }).why;
  assert.equal(why, `too hurt to hunt (health ${HUNT_FLOOR - 2}/20, under ${HUNT_FLOOR}) and nothing to heal with`);
  const words = nextWords(why, 0, 0, 16);
  assert.doesNotMatch(words, /heal first/);
  assert.match(words, /^only food heals you now .*waiting heals nothing/);
  assert.match(words, /Keep clear of every hostile/);
  // With food under the floor the heal wait as on the line.
  assert.deepEqual(step({ health: HUNT_FLOOR - 2, food: 15, foodCarried: true }), { what: "heal", why: `health ${HUNT_FLOOR - 2}/20` });
  assert.equal(nextWords("low health (13/20)", 0, 0, 16), "heal first (eat, stay out of fights), then call mc.gatherFood() again");
}));

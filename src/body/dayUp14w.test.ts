// 14w (dayUp.ts): up to the surface by day; at night below after the way below only the gear made again (z14d-s4, 220 to 253 min).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { dayUpKnobs, gearMissing, judgeUp, restockWords, secondsToDay, stayWords, UP_FOOD, type GearHave, type UpState } from "./dayUp";

const whole: GearHave = {
  worn: { head: { name: "iron_helmet", wornOut: false }, chest: { name: "iron_chestplate", wornOut: false }, legs: { name: "iron_leggings", wornOut: false }, feet: { name: "iron_boots", wornOut: false } },
  pickaxe: true,
  weapon: true,
  shield: true
};

test("14w: what the gear lacks: an empty armour slot or a worn-out piece, a pickaxe, a sword, a shield", () => {
  assert.deepEqual(gearMissing(whole), []);
  // z14d-s4 at 219.0 min: no helmet since 135.7 (the golden one broke in the Nether), the boots broke at 216.6, the
  // leggings at 11 %, a stone sword, two stone pickaxes, a shield.
  const z14d: GearHave = { ...whole, worn: { head: null, chest: { name: "iron_chestplate", wornOut: false }, legs: { name: "iron_leggings", wornOut: true }, feet: null } };
  assert.deepEqual(gearMissing(z14d), ["helmet", "leggings (the iron_leggings worn out)", "boots"]);
  assert.deepEqual(gearMissing({ ...whole, pickaxe: false, weapon: false, shield: false }), ["a pickaxe", "a sword", "a shield"]);
});

test("14w: the words to make it again: the iron it takes and what is carried, mc.stripMine for the rest; the body makes the pieces", () => {
  const w = restockWords(["helmet", "leggings (the iron_leggings worn out)", "boots"], { iron_ingot: 1 });
  assert.match(w, /iron for the helmet, leggings, boots \(16 ingots, 1 iron carried\): mc\.stripMine\(\{ want: \{ iron: 15 \} \}\)/);
  assert.match(w, /makes and wears the pieces itself/);
  assert.equal(restockWords(["boots"], { iron_ingot: 3, raw_iron: 1 }), "the boots of the iron carried (4 ingots, 4 carried): the body smelts the raw iron and makes and wears the pieces itself between programs", "enough carried: no mining for it");
  assert.match(restockWords(["a pickaxe", "a sword"], {}), /a pickaxe: the body makes one itself.*a sword: mc\.craft\("stone_sword", 1\)/);
  assert.equal(restockWords([], {}), "");
});

test("14w: the time to the day for the way up (the monsters' night ends at 500)", () => {
  assert.equal(secondsToDay(23772), 36);
  assert.equal(secondsToDay(18000), 325);
  assert.equal(secondsToDay(500), 0);
  assert.equal(secondsToDay(0), 25);
});

const up = (over: Partial<UpState> = {}): UpState => ({ below: true, night: false, went: null, missing: [], meals: 32, health: 20, ...over });
/** The rule as 14w had it, rise1's off (rise1.test.ts has the rule with it). */
function as14w(check: () => void): void {
  dayUpKnobs.deep = false;
  try {
    check();
  } finally {
    dayUpKnobs.deep = true;
  }
}

test("14w: by day a leg from below ground climbs first, whatever brought the bot below (z14d-s4: 33 minutes of legs below)", () => {
  assert.deepEqual(judgeUp(up()), { what: "up", why: "day, the bot below ground" });
  assert.equal(judgeUp(up({ below: false })), null, "at the surface: the leg as on the line");
  assert.equal(judgeUp(up({ went: { whole: true } }))?.what, "up", "by day also after a night below whole");
  dayUpKnobs.legs = false;
  try {
    assert.equal(judgeUp(up()), null, "the knob off: the line");
  } finally {
    dayUpKnobs.legs = true;
  }
});

test("14w: at night after the way below: below only the gear made again; up once it is whole with the food; whole when it went: until day", () => as14w(() => {
  const night = (over: Partial<UpState>): UpState => up({ night: true, ...over });
  assert.equal(judgeUp(night({ went: null })), null, "below at night by its own choice (no way below tonight): the line");
  const stay = judgeUp(night({ went: { whole: false }, missing: ["helmet", "boots"] }));
  assert.equal(stay?.what, "stay");
  assert.match(stay?.why ?? "", /the gear lacks helmet, boots/);
  assert.equal(judgeUp(night({ went: { whole: false }, missing: [], meals: UP_FOOD - 1 }))?.what, "stay", "whole, but short of food");
  assert.deepEqual(judgeUp(night({ went: { whole: false }, missing: [], meals: UP_FOOD })), { what: "up", why: `the gear whole again and ${UP_FOOD} meals carried` });
  assert.equal(judgeUp(night({ went: { whole: true }, missing: [] }))?.what, "stay", "it went below whole: the surface not workable even so, below until day");
  dayUpKnobs.night = false;
  try {
    assert.equal(judgeUp(night({ went: { whole: false }, missing: ["boots"] })), null, "the knob off: the line");
  } finally {
    dayUpKnobs.night = true;
  }
}));

test("14w: the night's words below (goBelow's and a leg's stop): what the gear lacks, how it is made, up by day or once whole with the food", () => as14w(() => {
  // The run at 219.0: time 22600, one iron ingot carried.
  const bot = { time: { timeOfDay: 22600 }, inventory: { slots: [...Array(9).fill(null), { name: "iron_ingot", count: 1 }, { name: "cooked_beef", count: 14 }] } } as unknown as Bot;
  const missing = ["helmet", "leggings (the iron_leggings worn out)", "boots"];
  const w = stayWords(bot, `below at night only the gear is made again (it lacks ${missing.join(", ")})`, missing);
  assert.equal(
    w,
    "below at night only the gear is made again (it lacks helmet, leggings (the iron_leggings worn out), boots): iron for the helmet, leggings, boots (16 ingots, 1 iron carried): mc.stripMine({ want: { iron: 15 } }) from here; the body smelts the raw iron and makes and wears the pieces itself. Nothing else below at night (no long walk or tunnel); up to the surface by day (the time from 500, in about 95 s) or as soon as the gear is whole with 16 meals: mc.findStronghold's legs climb up first themselves then"
  );
  assert.equal(stayWords(bot, "the night at the surface did not let the bot work even with its gear whole: below until day", []), "the night at the surface did not let the bot work even with its gear whole: below until day. Nothing else below at night (no long walk or tunnel); up to the surface by day (the time from 500, in about 95 s): mc.findStronghold's legs climb up first themselves then");
}));

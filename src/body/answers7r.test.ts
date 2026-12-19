// Round 7r (docs/phases/7r.md): the owner's answers. The low dig-in on by default and held until healed, else till the
// day (respawnNight.ts); two spiders fought when well geared (caution.ts wellGeared, spiderPair.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { wellGeared, type Gear } from "./caution";
import type { EntityInfo } from "./observe";
import { HEAL_STALL_MS, HEALED_AT, LOW_HOLD_MS, digInKnobs, judgeLowDigIn, lowHoldStep, type LowHoldState } from "./respawnNight";
import { afterArmour, caveSpiderPoison, pairFightNeed, readSpiderPair, scaledHit, type PairRead } from "./spiderPair";

test("7r: the low dig-in is on unless DIGIN_LOW_NIGHT=off; its hold covers a night", () => {
  const env = (process.env.DIGIN_LOW_NIGHT ?? "").trim().toLowerCase();
  assert.equal(digInKnobs.lowNight, env !== "off", `DIGIN_LOW_NIGHT=${env || "(unset)"}`);
  const full = (process.env.DIGIN_LOW_FULL ?? "").trim().toLowerCase();
  assert.equal(digInKnobs.lowFull, full !== "off", `DIGIN_LOW_FULL=${full || "(unset)"}`);
  // The night by caution.ts's hours, 12,500 to 500: 12,000 ticks at 20 a second.
  assert.ok(LOW_HOLD_MS >= (12_000 / 20) * 1000, String(LOW_HOLD_MS));
});

test("7r: full gear at low health digs in too, unless DIGIN_LOW_FULL=off", () => {
  const state = { night: true, armour: "full" as const, health: 4, sealed: false, hostiles: [{ name: "skeleton", distance: 12.8, inSight: true }] };
  const was = digInKnobs.lowFull;
  try {
    digInKnobs.lowFull = false;
    assert.equal(judgeLowDigIn(state), null);
    digInKnobs.lowFull = true;
    assert.match(String(judgeLowDigIn(state)), /into a hole until healed/);
    assert.equal(judgeLowDigIn({ ...state, health: 7 }), null, "above 6");
  } finally {
    digInKnobs.lowFull = was;
  }
});

const hold = (over: Partial<LowHoldState>): LowHoldState => ({ health: 4, food: 16, poison: 0, edible: true, day: false, stalledMs: 0, breach: null, ...over });

test("7r: the low hold eats under 18, ends healed at 16, and waits for the day when it cannot heal", () => {
  // Hurt, the bar under 18, food carried: a meal.
  assert.deepEqual(lowHoldStep(hold({})), { do: "eat" });
  // At the bar's 18 and healing: wait.
  assert.deepEqual(lowHoldStep(hold({ food: 18 })), { do: "wait", cannot: null });
  // Healed: by night too (at good health the night is no reason to wait), the poison's still to come counted as lost.
  assert.equal(lowHoldStep(hold({ health: HEALED_AT, food: 18 })).do, "end");
  assert.equal((lowHoldStep(hold({ health: 16, food: 18 })) as { kind: string }).kind, "healed");
  assert.equal(lowHoldStep(hold({ health: 17, food: 18, poison: 2 })).do, "wait", "17 with 2 to come is 15");
  // Nothing to eat and the bar under 18: it cannot heal; held at night, over by day.
  const night = lowHoldStep(hold({ food: 10, edible: false }));
  assert.equal(night.do, "wait");
  assert.match((night as { cannot: string }).cannot, /the bar 10\/20 with nothing to eat/);
  const day = lowHoldStep(hold({ food: 10, edible: false, day: true }));
  assert.equal(day.do, "end");
  assert.equal((day as { kind: string }).kind, "day");
  // The health not risen 20 s at the bar's 18 (no poison on): it cannot heal; with poison on, the poison is waited out.
  assert.match((lowHoldStep(hold({ food: 19, stalledMs: HEAL_STALL_MS })) as { cannot: string }).cannot, /not risen/);
  assert.equal((lowHoldStep(hold({ food: 19, stalledMs: HEAL_STALL_MS, poison: 3 })) as { cannot: string | null }).cannot, null);
  assert.equal((lowHoldStep(hold({ food: 19, stalledMs: HEAL_STALL_MS, day: true })) as { kind: string }).kind, "day");
  // By day while it heals: on until healed.
  assert.deepEqual(lowHoldStep(hold({ food: 18, day: true })), { do: "wait", cannot: null });
  // A breach ends it at once, healed or not.
  assert.deepEqual(lowHoldStep(hold({ breach: "a zombie came into the hole" })), { do: "end", kind: "breach", why: "a zombie came into the hole" });
});

const ironSword: Gear = { weapon: "iron_sword", armour: 15, shield: true };

test("7r: well geared is an iron sword or better, a shield and the armour read as full", () => {
  assert.ok(wellGeared(ironSword), "z1u-open-s7: a golden helmet, the three iron pieces (15), a shield, an iron sword");
  assert.ok(wellGeared({ weapon: "diamond_sword", armour: 13, shield: true }), "iron chestplate, leggings and boots: 13");
  assert.ok(!wellGeared({ weapon: "iron_sword", armour: 10, shield: true }), "iron helmet, chestplate, boots: 10");
  assert.ok(!wellGeared({ weapon: "iron_sword", armour: 20, shield: false }), "no shield");
  assert.ok(!wellGeared({ weapon: "stone_sword", armour: 15, shield: true }), "a stone sword");
  assert.ok(!wellGeared({ weapon: "iron_axe", armour: 15, shield: true }), "an axe");
  assert.ok(!wellGeared({ weapon: null, armour: 20, shield: true }), "no weapon");
});

test("7r: the numbers of a spider fight", () => {
  assert.equal(scaledHit(2, "easy"), 2);
  assert.equal(scaledHit(3, "easy"), 2.5);
  assert.equal(scaledHit(2, "hard"), 3);
  // 15 armour points take 56 % of a spider's 2 (max(3, 15 - 1) / 25): the trace's 0.9 a bite.
  assert.ok(Math.abs(afterArmour(2, 15) - 0.88) < 1e-9, String(afterArmour(2, 15)));
  assert.equal(caveSpiderPoison("easy"), 0);
  assert.equal(caveSpiderPoison("normal"), 5);
  // z1u-open-s7 on easy: two spiders 7.3 (2 + 6 strikes of 0.88), a zombie beside them 11.8 (4 strikes of 1.125).
  assert.equal(pairFightNeed([{ name: "spider" }, { name: "spider" }], "iron_sword", 15, "easy"), 7.3);
  assert.equal(pairFightNeed([{ name: "spider" }, { name: "spider" }, { name: "zombie" }], "iron_sword", 15, "easy"), 11.8);
  // One hurt already: fewer strikes.
  assert.equal(pairFightNeed([{ name: "spider", health: 5 }, { name: "spider" }], "iron_sword", 15, "easy"), 5.5, "4 strikes of 0.88 and 2");
  // Cave spiders on normal: two strikes each and the poison once.
  assert.equal(pairFightNeed([{ name: "cave_spider" }, { name: "cave_spider" }], "iron_sword", 15, "normal"), Math.round((2 + 4 * 0.88 + 5) * 10) / 10);
});

let nextId = 1;
const mob = (name: string, distance: number, over: Partial<EntityInfo> = {}): EntityInfo => ({ id: nextId++, name, kind: "hostile", position: { x: distance, y: 0, z: 0 }, distance, ...over });
const yes = (): boolean => true;
const no = (): boolean => false;
const shooterKinds = (e: EntityInfo): boolean => ["skeleton", "stray", "bogged"].includes(e.name);
const read = (hostiles: EntityInfo[], over: { gear?: Gear; health?: number; difficulty?: string; fighting?: boolean } = {}, isFast: (e: EntityInfo) => boolean = no, shooter: (e: EntityInfo) => boolean = shooterKinds): PairRead | string =>
  readSpiderPair(hostiles, { gear: ironSword, health: 12, difficulty: "easy", ...over }, isFast, yes, shooter);

test("7r: two spiders read as a pair to fight; three, a shooter, a creeper or two more are not", () => {
  // z1u-open-s7 at 41.0 min less 14 s: health 11.5, two spiders 1.6 and 2.6 off.
  const pair = read([mob("spider", 1.6), mob("spider", 2.6)], { health: 11.5 });
  assert.equal(typeof pair, "object", String(pair));
  assert.equal((pair as PairRead).spiders.length, 2);
  assert.equal((pair as PairRead).need, 7.3);
  // With a zombie beside them at 12 (need 11.8): fought; at 11 not.
  assert.equal(typeof read([mob("spider", 2), mob("zombie", 3), mob("spider", 4)]), "object");
  assert.match(String(read([mob("spider", 2), mob("zombie", 3), mob("spider", 4)], { health: 11 })), /under the 11.8/);
  // A cave spider and a spider.
  assert.equal(typeof read([mob("cave_spider", 2), mob("spider", 5)]), "object");
  // Three spiders: the flight.
  assert.match(String(read([mob("spider", 2), mob("spider", 3), mob("cave_spider", 9)])), /3 spiders/);
  // A skeleton in sight within 16, or one within 10 at all.
  assert.match(String(read([mob("spider", 2), mob("spider", 3), mob("skeleton", 14)])), /skeleton/);
  assert.match(String(read([mob("spider", 2), mob("spider", 3), mob("skeleton", 9)], {}, no, no)), /skeleton/);
  assert.equal(typeof read([mob("spider", 2), mob("spider", 3), mob("skeleton", 14)], {}, no, no), "object", "a skeleton 14 off unseen is none of it");
  // A creeper within 10.
  assert.match(String(read([mob("spider", 2), mob("creeper", 7)])), /creeper/);
  // Two zombies beside them, or a baby zombie (fast), or a witch.
  assert.match(String(read([mob("spider", 2), mob("zombie", 3), mob("zombie", 4)])), /2 more hostiles/);
  assert.match(String(read([mob("spider", 2), mob("zombie", 3)], {}, (e) => e.name === "zombie")), /zombie/);
  assert.match(String(read([mob("spider", 2), mob("witch", 6)])), /witch/);
  // Not well geared.
  assert.equal(read([mob("spider", 2), mob("spider", 3)], { gear: { ...ironSword, shield: false } }), "not well geared");
  assert.equal(read([mob("spider", 2), mob("spider", 3)], { gear: { ...ironSword, armour: 7 } }), "not well geared");
  // A lone spider is 7l's (or the defend's); the stand's own look fights it on.
  assert.equal(read([mob("spider", 2)]), "a lone spider");
  assert.equal(typeof read([mob("spider", 2)], { fighting: true }), "object");
  // Fighting, the need without the margin: 12.6 with two spiders and a zombie (11.8) goes on, 9.7 stops.
  assert.equal(typeof read([mob("spider", 2), mob("zombie", 3), mob("spider", 4)], { health: 11, fighting: true }), "object");
  assert.match(String(read([mob("spider", 2), mob("zombie", 3), mob("spider", 4)], { health: 9.7, fighting: true })), /under the 9.8/);
  // None coming within 8.
  assert.match(String(read([mob("spider", 9), mob("spider", 9.5)])), /no spider coming/);
  // Health under the need: the flight.
  assert.match(String(read([mob("spider", 2), mob("spider", 3)], { health: 7 })), /under the 7.3/);
});

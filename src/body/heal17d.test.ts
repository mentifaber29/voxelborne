// Round 17d (docs/phases/17d.md): z17d-s5 (the line f6d87da5, server 5, 52.9 min, "slain by Zombie"), a desert shore, no
// armour, almost no food all run. By day at health 3 and the bar 6 with nothing to eat mc.gatherFood stopped at once "too hurt to
// hunt (health 3/20, under 8) and nothing to heal with" (9b's floor); at night it stopped "night" ("below ground by
// preference"), the model dug a stair at 3 and a zombie in the cave it opened killed it. The owner (2026-12-02): the stop makes
// no sense, food is gathered as usual (no fight sought with hostiles), at such low health by day only; at night walled in at
// once. lowHuntKnobs.day: the floor 0 by day while nothing heals, no night hunt too hurt for it; lowHuntKnobs.night: the walls
// (judgeLowNight, reflexes.ts) and the night's words.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { HUNT_FLOOR, canHealBy, huntFloor, judgeGather, judgeLowNight, lowHuntKnobs, nextWords, nightOkNow, tooHurtBy, tooHurtNow, type GatherState, type LowNightState } from "./gatherFood";
import { gatherDanger } from "./gearDanger";
import { HURT_RECENT_MS, hurtingBlockCut, hurtingBlockKnobs, type HurtRead } from "./hurtingBlock";
import { SAFE_HEALTH, type Safety } from "./tidy";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const mcData = require("minecraft-data")("1.21.11") as unknown;

const calm = (over: Partial<Safety> = {}): Safety => ({ health: 20, burning: false, msSinceHurt: Infinity, hostiles: [], projectile: null, ...over });

/** Both knobs as given for one check, then back. */
function arm(day: boolean, night: boolean, check: () => void): void {
  const was = { ...lowHuntKnobs };
  lowHuntKnobs.day = day;
  lowHuntKnobs.night = night;
  try {
    check();
  } finally {
    Object.assign(lowHuntKnobs, was);
  }
}
const fix = (check: () => void): void => arm(true, true, check);
const line = (check: () => void): void => arm(false, false, check);

/** The call's next step as its loop weighs it (heal9b.test.ts's step), at a time of day, nightOk as the loop gives it. */
function step(o: { health: number; food: number; foodCarried: boolean; time?: number; nightOk?: boolean; armoured?: boolean; safety?: Partial<Safety> }): ReturnType<typeof judgeGather> {
  const floor = huntFloor({ overworld: true, food: o.food, foodCarried: o.foodCarried });
  const unsafe = gatherDanger(calm({ health: o.health, ...o.safety }), o.armoured ?? false, floor);
  const s: GatherState = { dimension: "overworld", timeOfDay: o.time ?? 1400, now: 0, deadline: 540_000, meals: 0, cookable: 0, raw: 0, target: 64, cookMs: 0, underground: false, unsafe, health: o.health, nightOk: o.nightOk ?? false, canHeal: canHealBy({ food: o.food, foodCarried: o.foodCarried }) };
  return judgeGather(s);
}

/** z17d-s5 at 40.38 min: health 3, the bar 6, no food, by day (time of day about 1,400), no hostile about. */
const Z17D_DAY = { health: 3, food: 6, foodCarried: false, time: 1400 };

test("17d: by day too hurt with nothing that heals: the call gathers (fix); the line's stop 'too hurt to hunt' (z17d-s5 at 40.38 min)", () => {
  fix(() => {
    assert.equal(huntFloor({ overworld: true, food: 6, foodCarried: false }), 0);
    assert.deepEqual(step(Z17D_DAY), { what: "food" });
    assert.deepEqual(step({ ...Z17D_DAY, health: 0.5 }), { what: "food" }, "at any health");
    // With food or a bar of 18 the heal wait as ever (the body heals, the call waits for it).
    assert.equal(huntFloor({ overworld: true, food: 6, foodCarried: true }), SAFE_HEALTH);
    assert.deepEqual(step({ ...Z17D_DAY, foodCarried: true }), { what: "heal", why: "health 3/20" });
    assert.deepEqual(step({ ...Z17D_DAY, food: 18 }), { what: "heal", why: "health 3/20" });
    assert.equal(huntFloor({ overworld: false, food: 6, foodCarried: false }), SAFE_HEALTH, "the Nether's hoglin hunt as before");
  });
  line(() => {
    assert.equal(huntFloor({ overworld: true, food: 6, foodCarried: false }), HUNT_FLOOR);
    assert.deepEqual(step(Z17D_DAY), { what: "stop", why: `too hurt to hunt (health 3/20, under ${HUNT_FLOOR}) and nothing to heal with` });
  });
});

test("17d: no fight sought: the hostiles hold the call at health 3 as at any health (a zombie or a husk within 10, a skeleton within 24, an arrow, a hurt, fire, a creeper near in iron)", () => fix(() => {
  const hurt = { health: 3, food: 6, foodCarried: false };
  assert.deepEqual(step({ ...hurt, safety: { hostiles: [{ name: "zombie", distance: 7, seesBot: false }] } }), { what: "avoid", why: "zombie 7 blocks away" });
  assert.deepEqual(step({ ...hurt, safety: { hostiles: [{ name: "husk", distance: 9, seesBot: true }] } }), { what: "avoid", why: "husk 9 blocks away" });
  assert.deepEqual(step({ ...hurt, safety: { hostiles: [{ name: "skeleton", distance: 20, seesBot: false }] } }), { what: "avoid", why: "skeleton 20 blocks away" });
  assert.deepEqual(step({ ...hurt, safety: { projectile: "arrow" } }), { what: "avoid", why: "a arrow coming" });
  assert.deepEqual(step({ ...hurt, safety: { msSinceHurt: 3000 } }), { what: "avoid", why: "hurt 3 s ago" });
  assert.deepEqual(step({ ...hurt, safety: { burning: true } }), { what: "avoid", why: "burning" });
  assert.deepEqual(step({ ...hurt, armoured: true, safety: { hostiles: [{ name: "creeper", distance: 9, seesBot: false }] } }), { what: "avoid", why: "creeper 9 blocks away" });
  assert.deepEqual(step({ ...hurt, armoured: true, safety: { hostiles: [{ name: "zombie", distance: 5, seesBot: false }] } }), { what: "avoid", why: "zombie 5 blocks away" });
}));

test("17d: too hurt for the night: under HUNT_FLOOR in the overworld with nothing that heals; not at the floor, with food, with a bar of 18, nor in the Nether", () => {
  assert.equal(tooHurtBy({ overworld: true, health: 3, food: 5, foodCarried: false }), true, "z17d-s5 at 50.02 min");
  assert.equal(tooHurtBy({ overworld: true, health: HUNT_FLOOR - 0.1, food: 17, foodCarried: false }), true);
  assert.equal(tooHurtBy({ overworld: true, health: HUNT_FLOOR, food: 5, foodCarried: false }), false);
  assert.equal(tooHurtBy({ overworld: true, health: 3, food: 5, foodCarried: true }), false);
  assert.equal(tooHurtBy({ overworld: true, health: 3, food: 18, foodCarried: false }), false);
  assert.equal(tooHurtBy({ overworld: false, health: 3, food: 5, foodCarried: false }), false);
});

type Slot = { name: string; count: number } | null;
/** A bot of the call's reads: its slots (5 to 8 the armour), the bar, the health, the world. */
function fakeBot(o: { health: number; food: number; armour?: [string, string, string, string]; items?: Array<[string, number]>; dimension?: string }): Bot {
  const slots: Slot[] = new Array(9).fill(null);
  if (o.armour) o.armour.forEach((name, i) => (slots[5 + i] = { name, count: 1 }));
  for (const [name, count] of o.items ?? []) slots.push({ name, count });
  return { health: o.health, food: o.food, game: { dimension: o.dimension ?? "overworld" }, inventory: { slots }, registry: mcData } as unknown as Bot;
}
const IRON: [string, string, string, string] = ["iron_helmet", "iron_chestplate", "iron_leggings", "iron_boots"];

test("17d: at night no hunt too hurt for it, in full gear neither (the owner: 'really only by day'); full gear at good health hunts on at night as 6o's", () => {
  fix(() => {
    const low = fakeBot({ health: 3, food: 5, armour: IRON, items: [["shield", 1], ["iron_sword", 1]] });
    assert.equal(tooHurtNow(low), true);
    assert.equal(nightOkNow(low), false);
    assert.deepEqual(step({ health: 3, food: 5, foodCarried: false, time: 12_850, nightOk: nightOkNow(low), armoured: true }), { what: "stop", why: "night" });
    const well = fakeBot({ health: 20, food: 20, armour: IRON, items: [["shield", 1]] });
    assert.equal(nightOkNow(well), true);
    assert.equal(nightOkNow(fakeBot({ health: 3, food: 5, armour: IRON, items: [["shield", 1], ["cooked_beef", 2]] })), true, "with food it can heal: 6o's night");
    assert.equal(nightOkNow(fakeBot({ health: 3, food: 5 })), false, "bare: the night stops it as ever");
    // z17d-s5 at 50.02 min: bare, 3, the bar 5, at 12,850: "night".
    assert.deepEqual(step({ health: 3, food: 5, foodCarried: false, time: 12_850 }), { what: "stop", why: "night" });
  });
  line(() => assert.equal(nightOkNow(fakeBot({ health: 3, food: 5, armour: IRON, items: [["shield", 1]] })), true, "the line: full gear hunts at night"));
});

test("17d: the night's words too hurt for it: walled in where it is, no walk, no stair, no mining; the line's words otherwise", () => {
  const low = nextWords("night", 0, 0, 1, { health: 3 });
  assert.match(low, /^night: no hunt until day, and at health 3\/20 with nothing that heals you/);
  assert.match(low, /no walk, no stair and no mining tonight/);
  assert.match(low, /the body walls you in as the night falls and holds you there until the day/);
  assert.match(low, /at daybreak call mc\.gatherFood\(\) again: by day it gathers at any health/);
  assert.doesNotMatch(low, /below ground by preference/);
  const plain = nextWords("night", 0, 0, 1);
  assert.match(plain, /below ground by preference/, "the line's night (good health) as before");
  assert.equal(nextWords("target", 64, 0, 64, { health: 3 }), nextWords("target", 64, 0, 64), "only the night's words change");
});

/** z17d-s5 at 49.78 min: the night begun (12,509), on the shore's dry ground at 3, the bar 5, no food, 121 cobblestone, no mob near. */
const Z17D_NIGHT: LowNightState = { night: true, health: 3, food: 5, foodCarried: false, sealed: false, mobNear: false, walls: true, bed: false };

test("17d: the walls for a night too hurt for it: at once at night at the surface (z17d-s5 at 49.78 min); not by day, nor sealed, nor with a mob within the leads, nor where the walls do not close, nor with a bed to be had", () => {
  fix(() => {
    const why = judgeLowNight(Z17D_NIGHT);
    assert.equal(why, "health 3/20 at night at the surface with nothing that heals it (the bar 5/20, no food the body eats): walled in at once until the day, not a walk or a stair in the dark");
    assert.ok(judgeLowNight({ ...Z17D_NIGHT, health: HUNT_FLOOR - 0.5 }));
    assert.equal(judgeLowNight({ ...Z17D_NIGHT, health: HUNT_FLOOR }), null, "at the floor: the line's night");
    assert.equal(judgeLowNight({ ...Z17D_NIGHT, foodCarried: true }), null, "food: the body heals (the eat reflex), 7j's and 8v's rules as before");
    assert.equal(judgeLowNight({ ...Z17D_NIGHT, food: 18 }), null, "the bar heals");
    assert.equal(judgeLowNight({ ...Z17D_NIGHT, night: false }), null, "by day (or below ground): the gathering's");
    assert.equal(judgeLowNight({ ...Z17D_NIGHT, sealed: true }), null);
    assert.equal(judgeLowNight({ ...Z17D_NIGHT, mobNear: true }), null, "a mob within the leads: the flight first, as before");
    assert.equal(judgeLowNight({ ...Z17D_NIGHT, walls: false }), null, "walls that do not close: the line");
    assert.equal(judgeLowNight({ ...Z17D_NIGHT, bed: true }), null, "a bed to be had: the night slept away (14w)");
  });
  arm(true, false, () => assert.equal(judgeLowNight(Z17D_NIGHT), null, "the night knob off: the line's night"));
});


test("17d, the owner's word: the cactus reflex at the first prick, walking too (hurtingBlockKnobs.cactusFirst); the bush and the rose keep 16n's walk rule", () => {
  const base = (o: Partial<HurtRead>): HurtRead => ({ now: 10_000, cells: [], tipUnder: false, immune: false, ticksFrozen: null, insideMs: 0, walking: false, moved: 0, hurts: [], ...o });
  const hurt = (type: string, ago: number) => ({ t: 10_000 - ago, type });
  const was = hurtingBlockKnobs.cactusFirst;
  try {
    hurtingBlockKnobs.cactusFirst = true;
    // z17d's desert drill: a leg pressed against a cactus, one prick, the walk going on (16n waited for a second one).
    const cut = hurtingBlockCut(base({ cells: [{ name: "cactus" }], hurts: [hurt("cactus", 200)], walking: true, moved: 3 }));
    assert.equal(cut?.block, "cactus");
    assert.match(cut?.why ?? "", /^hurt by the cactus it is in \(1 in 2 s, walking: out at the first prick\)$/);
    assert.equal(hurtingBlockCut(base({ cells: [{ name: "cactus" }], hurts: [hurt("cactus", HURT_RECENT_MS + 100)], walking: true })), null, "an old prick");
    assert.equal(hurtingBlockCut(base({ cells: [], hurts: [hurt("cactus", 200)], walking: true })), null, "brushed past and out of its cell already");
    assert.equal(hurtingBlockCut(base({ cells: [{ name: "cactus" }], walking: true })), null, "against it, no prick yet");
    assert.equal(hurtingBlockCut(base({ cells: [{ name: "sweet_berry_bush" }], hurts: [hurt("sweet_berry_bush", 200)], walking: true, moved: 3 })), null, "a bush: 16n's rule");
    assert.equal(hurtingBlockCut(base({ cells: [{ name: "cactus" }], hurts: [hurt("cactus", 200)] }))?.block, "cactus", "standing as before");
    hurtingBlockKnobs.cactusFirst = false;
    assert.equal(hurtingBlockCut(base({ cells: [{ name: "cactus" }], hurts: [hurt("cactus", 200)], walking: true, moved: 3 })), null, "the knob off: 16n's two pricks with the walk stuck");
  } finally {
    hurtingBlockKnobs.cactusFirst = was;
  }
});

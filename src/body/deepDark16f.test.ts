// Round 16f: the deep dark's pure rules (deepDark.ts), with z15i-s11's place (its world copy read offline: docs/phases/15k.md)
// and what the client got on server 5 (docs/phases/16f.md section 2).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { cityZones, forgetCities, noteCityBlock, withCityAllowed } from "./ancientCity";
import { bastionZones, inZone, keepOut, outOfCities, refuseIntoBastion, walkInto, zoneRefusal } from "./bastion";
import {
  BOOM_ACROSS,
  BOOM_CLEAR,
  MAX_LEVEL,
  POSE,
  QUIET_CLEAR,
  SHRIEKER_REACH,
  SNEAK_WITHIN,
  WARDEN_ANGRY,
  WARN_COOLDOWN_TICKS,
  WARN_DECAY_TICKS,
  afterShriek,
  answerWarning,
  deepDarkKnobs,
  forgetWarnings,
  freshWarning,
  inWarnedReach,
  leaveGoal,
  levelAt,
  minutesLeft,
  noteReply,
  noteShriek,
  quietGoal,
  quietPace,
  replyLevel,
  shriekerZonesOf,
  wardenAttacking,
  wardenDeaf,
  warnedZones,
  warningLevel,
  warningText,
  type Warnings
} from "./deepDark";
import { LAST_WARNING, carefulFrom, setTaskModes, taskModeKnobs } from "./taskMode";

// z15i-s11's world: the five sculk shriekers within 64 of the death at (-13944, -41, -2541), every one can_summon.
const SHRIEKERS: Array<[number, number, number]> = [[-13932, -46, -2575], [-13951, -41, -2539], [-13926, -44, -2520], [-13959, -45, -2504], [-13924, -41, -2511]];
const FIRST = { x: -13951, y: -41, z: -2539 };
const fakeBot = (at: { x: number; y: number; z: number }): Bot => ({ game: { dimension: "overworld" }, entity: { position: { ...at, distanceTo: () => 0 } } }) as unknown as Bot;

test("16f the game's rules: a level a warning, none within its 10 s, 4 at the most; down one each 10 min after the last", () => {
  const none: Warnings = { level: 0, lastTick: null, lastMs: 0 };
  const one = afterShriek(none, 1000, 0);
  assert.deepEqual(one, { level: 1, lastTick: 1000, lastMs: 0 });
  assert.equal(afterShriek(one, 1000 + WARN_COOLDOWN_TICKS - 1, 0), one, "within the cooldown: the same");
  const two = afterShriek(one, 1000 + WARN_COOLDOWN_TICKS, 0);
  assert.equal(two.level, 2);
  let w = two;
  for (let k = 0; k < 5; k++) w = afterShriek(w, (w.lastTick ?? 0) + WARN_COOLDOWN_TICKS, 0);
  assert.equal(w.level, MAX_LEVEL);
  // The decay: 2 at the warning, 1 after 10 min, 0 after 20.
  assert.equal(levelAt(two, two.lastTick! + WARN_DECAY_TICKS - 1, 0), 2);
  assert.equal(levelAt(two, two.lastTick! + WARN_DECAY_TICKS, 0), 1);
  assert.equal(levelAt(two, two.lastTick! + 2 * WARN_DECAY_TICKS, 0), 0);
  assert.equal(minutesLeft(two, two.lastTick!, 0), 20);
  assert.equal(minutesLeft(two, two.lastTick! + WARN_DECAY_TICKS, 0), 10);
  // Without the world's age, by the clock (50 ms a tick).
  const byClock: Warnings = { level: 1, lastTick: null, lastMs: 0 };
  assert.equal(levelAt(byClock, null, 599_000), 1);
  assert.equal(levelAt(byClock, null, 600_000), 0);
  // A shriek after the decay starts again from what is left.
  assert.equal(afterShriek(two, two.lastTick! + WARN_DECAY_TICKS, 0).level, 2);
});

test("16f the reply's level by its sound (server 5: close, closer, closest after warnings 1, 2, 3); no other sound", () => {
  assert.equal(replyLevel("entity.warden.nearby_close"), 1);
  assert.equal(replyLevel("minecraft:entity.warden.nearby_closer"), 2);
  assert.equal(replyLevel("entity.warden.nearby_closest"), 3);
  for (const s of ["entity.warden.listening", "entity.warden.heartbeat", "block.sculk_shrieker.shriek", "entity.warden.agitated"]) assert.equal(replyLevel(s), null, s);
});

test("16f the book: a shriek within its reach of the bot is a warning (once in its 10 s), a far one or a catalyst's none; the reply sets the level; the leave answers it", () => {
  // The bot where it stood at 256.92 min, 1.4 from the first shrieker.
  const bot = fakeBot({ x: -13949.5, y: -41, z: -2539.5 });
  forgetWarnings(bot);
  forgetCities(bot);
  assert.equal(noteShriek(bot, { x: -13900, y: -41, z: -2539 }, 1000), false, "50 off: another's");
  assert.equal(noteShriek(bot, FIRST, 1000, false), false, "can_summon false: a catalyst's");
  assert.equal(warningLevel(bot, 1000), 0);
  assert.equal(noteShriek(bot, FIRST, 1000), true);
  assert.equal(warningLevel(bot, 1000), 1);
  assert.equal(freshWarning(bot), 1000);
  assert.equal(noteShriek(bot, FIRST, 5000), false, "within its 10 s");
  assert.equal(noteReply(bot, "entity.warden.nearby_closer", 5500), true, "the reply's level");
  assert.equal(warningLevel(bot, 5500), 2);
  assert.equal(noteReply(bot, "entity.warden.nearby_close", 30_000), false, "no shriek heard lately");
  answerWarning(bot);
  assert.equal(freshWarning(bot), 0);
  // Not in the Nether, nor on peaceful (no shrieker warns there).
  const nether = { game: { dimension: "the_nether" }, entity: { position: { x: 0, y: 40, z: 0 } } } as unknown as Bot;
  assert.equal(noteShriek(nether, { x: 0, y: 40, z: 1 }, 1), false);
  const peaceful = { game: { dimension: "overworld", difficulty: "peaceful" }, entity: { position: { x: -13949.5, y: -41, z: -2539.5 } } } as unknown as Bot;
  assert.equal(noteShriek(peaceful, FIRST, 1), false);
});

test("16f z15i-s11: after the first warning the reach of the shriekers known is kept out of: the run's stand and death in it, its spawner, its fights' place and the portal room not", () => {
  const bot = fakeBot({ x: -13949.5, y: -41, z: -2539.5 });
  forgetWarnings(bot);
  forgetCities(bot);
  // Seen on the way (ancientCity.ts's book: in sight, can_summon as the client holds it).
  for (const [x, y, z] of SHRIEKERS) noteCityBlock(bot, { x, y, z }, "sculk_shrieker", 1, true);
  assert.equal(warnedZones(bot).length, 0, "no warning: no zone");
  assert.equal(cityZones(bot).length, 0);
  const now = Date.now();
  assert.equal(noteShriek(bot, FIRST, now), true);
  const zones = warnedZones(bot, now);
  assert.equal(zones.length, 5, "a ball round each");
  assert.ok(zones.every((z) => z.kind === "city" && z.deep && z.radius === SHRIEKER_REACH && z.warned?.level === 1));
  assert.equal(bastionZones(bot).length, 5);
  const inAny = (p: { x: number; y: number; z: number }): boolean => zones.some((z) => inZone(z, p));
  assert.ok(inAny({ x: -13950, y: -41, z: -2540 }), "its stand at 256.92");
  assert.ok(inAny({ x: -13944, y: -41, z: -2541 }), "its death");
  assert.ok(inAny({ x: -13918, y: -43, z: -2516 }), "its meals at 257.3, 9 from two shriekers");
  assert.ok(!inAny({ x: -13914, y: -40, z: -2542 }), "the spider spawner it broke");
  assert.ok(!inAny({ x: -13916, y: -40, z: -2539 }), "where it fought the spiders");
  assert.ok(!inAny({ x: -13931, y: -15, z: -2497 }), "the portal room, 26 over the nearest");
  // The reach is a ball: 15 across and 10 up from the first is out (18 through the air), 12 straight under it in.
  const first = zones.find((z) => z.x === FIRST.x + 0.5 && z.z === FIRST.z + 0.5);
  assert.ok(first);
  assert.ok(!inZone(first, { x: FIRST.x + 15.5, y: FIRST.y + 10.5, z: FIRST.z + 0.5 }));
  assert.ok(inZone(first, { x: FIRST.x + 0.5, y: FIRST.y + 0.5 - 12, z: FIRST.z + 0.5 }));
  assert.ok(inWarnedReach(bot, { x: -13944, y: -41, z: -2541 }, now));
  // The model's goTo to the death's place refused (from inside: any goal in a zone), named; {city: true} lets it go.
  assert.throws(() => refuseIntoBastion(bot, { x: -13944, y: -41, z: -2541 }, "goTo (-13944, -2541)", false), /into the reach of the sculk shrieker at \(-13951, -41, -2539\) \(16 blocks round it; warning 1 of 4, about 10 min.*\{city: true\} to mc.goTo if your target lies there/);
  assert.doesNotThrow(() => refuseIntoBastion(bot, { x: -13944, y: -41, z: -2541 }, "goTo", { city: true }));
  // Out of it is let go: the spawner's place.
  assert.doesNotThrow(() => refuseIntoBastion(bot, { x: -13914, y: -40, z: -2542 }, "goTo", false));
  assert.equal(walkInto(zones, { x: -13914, y: -40, z: -2542 }, { x: -13950, y: -41, z: -2540 })?.deeper, false);
  // The searches' stands kept out of it.
  assert.deepEqual(outOfCities(bot, [{ x: -13950, y: -41, z: -2540 }, { x: -13914, y: -40, z: -2542 }]), [{ x: -13914, y: -40, z: -2542 }]);
  assert.equal(keepOut(zones, [{ x: -13931, y: -15, z: -2497 }], { x: -13914, y: -40, z: -2542 }).length, 1);
  // The words.
  assert.match(zoneRefusal(zones[0], "goTo (1, 2)"), /^goTo \(1, 2\): into the reach of the sculk shrieker/);
  assert.match(warningText(1, FIRST, 1.4, 10, 5), /^a sculk shrieker shrieked at \(-13951, -41, -2539\), 1 off: warning 1 of 4 .*no stand, fight, cooking or meal in it.*\{city: true\}/);
  assert.match(warningText(4, FIRST, 8, 40, 5), /the fourth: a warden comes out of the ground by it now/);
});

test("16f: the reach lifted by a walk the model means into it, by the decay, and with the knob off (the line)", async () => {
  const bot = fakeBot({ x: -13949.5, y: -41, z: -2539.5 });
  forgetWarnings(bot);
  forgetCities(bot);
  const t = Date.now() - 600_000 + 5000;
  noteShriek(bot, FIRST, t);
  assert.equal(warnedZones(bot, t + 1000).length, 1, "heard: its own");
  await withCityAllowed(bot, async () => assert.equal(cityZones(bot).length, 0));
  assert.equal(warnedZones(bot, t + 600_000).length, 0, "10 min after warning 1: down to 0");
  deepDarkKnobs.warned = false;
  try {
    assert.equal(warnedZones(bot, t + 1000).length, 0);
    assert.equal(cityZones(bot).length, 0);
  } finally {
    deepDarkKnobs.warned = true;
  }
});

test("16f the warden as the client reads it (server 5's drill): roaring, anger 80 or a blow is an attack; out of the ground or into it it hears nothing; the pace by its hearing", () => {
  // The drill's readings: sniffing with anger 34 and 67, roaring at 148, standing at 112 after its roar, a blow 1 s ago.
  assert.equal(wardenAttacking({ pose: POSE.SNIFFING, anger: 34 }), false);
  assert.equal(wardenAttacking({ pose: 0, anger: 67 }), false);
  assert.equal(wardenAttacking({ pose: POSE.ROARING, anger: 148 }), true);
  assert.equal(wardenAttacking({ pose: 0, anger: 112 }), true);
  assert.equal(wardenAttacking({ pose: 0, anger: WARDEN_ANGRY }), true);
  assert.equal(wardenAttacking({ pose: 0, hitMs: 1000 }), true);
  assert.equal(wardenAttacking({ pose: POSE.EMERGING }), false);
  assert.equal(wardenDeaf({ pose: POSE.EMERGING }), true);
  assert.equal(wardenDeaf({ pose: POSE.DIGGING }), true);
  assert.equal(wardenDeaf({ pose: POSE.SNIFFING }), false);
  assert.equal(quietPace(SNEAK_WITHIN, { pose: POSE.SNIFFING }), "sneak");
  assert.equal(quietPace(SNEAK_WITHIN + 0.5, { pose: POSE.SNIFFING }), "walk");
  assert.equal(quietPace(5, { pose: POSE.EMERGING }), "walk", "it hears nothing while it comes out");
  // The flight from it ends out of its sonic boom's reach (15 across), not at 15i's 14 (the attack drill's deaths at 14 off).
  assert.ok(BOOM_CLEAR > BOOM_ACROSS && BOOM_ACROSS === 15);
});

test("16f the walks' goals: the leave's nearest out of the reach by the way; the quiet way's nearest clear of the warden's smell, else the farthest further off", () => {
  const cells = [
    { x: 2, y: 0, z: 0, steps: 2 },
    { x: 10, y: 0, z: 0, steps: 10 },
    { x: 20, y: 0, z: 0, steps: 22 },
    { x: -20, y: 0, z: 0, steps: 20 },
    { x: 0, y: 0, z: 30, steps: 35 }
  ];
  const [ball] = shriekerZonesOf([{ x: 0, y: 0, z: 0 }], 1, 10, 0);
  const out = (c: { x: number; y: number; z: number }): boolean => !inZone({ ...ball, radius: ball.radius + 1.5 }, { x: c.x + 0.5, y: c.y, z: c.z + 0.5 });
  assert.deepEqual(leaveGoal(cells, out), { x: -20, y: 0, z: 0, steps: 20 });
  assert.equal(leaveGoal(cells.slice(0, 2), out), null);
  // The warden at (0, 0, 0), the bot at (2, 0, 0).
  const w = { x: 0, y: 0, z: 0 };
  assert.ok(QUIET_CLEAR > 24);
  assert.deepEqual(quietGoal(cells, w, { x: 2, y: 0, z: 0 }), { x: 0, y: 0, z: 30, steps: 35 });
  // None clear of it: the farthest of those further off than the bot by 4.
  assert.deepEqual(quietGoal(cells.slice(0, 4), w, { x: 2, y: 0, z: 0 }), { x: 20, y: 0, z: 0, steps: 22 });
  // Kept out of the reach: the clear one inside a ball left out.
  const [far] = shriekerZonesOf([{ x: 0, y: 0, z: 30 }], 1, 10, 0);
  assert.deepEqual(quietGoal(cells, w, { x: 2, y: 0, z: 0 }, (c) => !inZone(far, { x: c.x + 0.5, y: c.y, z: c.z + 0.5 })), { x: 20, y: 0, z: 0, steps: 22 });
});

test("mode11: in the deep dark's mode the first two warnings keep the body out of nothing, the third as every one does in any other task", () => {
  const bot = fakeBot({ x: -13949.5, y: -41, z: -2539.5 });
  forgetWarnings(bot);
  forgetCities(bot);
  for (const [x, y, z] of SHRIEKERS) noteCityBlock(bot, { x, y, z }, "sculk_shrieker", 1, true);
  const stand = { x: -13944, y: -41, z: -2541 };
  const t = Date.now();
  assert.equal(carefulFrom(bot), 1, "no mode: from the first");
  setTaskModes(bot, ["deep_dark"]);
  assert.equal(carefulFrom(bot), LAST_WARNING);
  for (const [i, level] of [1, 2].entries()) {
    assert.equal(noteShriek(bot, FIRST, t + i * 20_000), true);
    assert.equal(warnedZones(bot, t + i * 20_000).length, 0, `warning ${level}: no zone`);
    assert.equal(inWarnedReach(bot, stand, t + i * 20_000), false);
  }
  // The same count in a task without the mode, and with the knob off: 16f's five balls.
  setTaskModes(bot, []);
  assert.equal(warnedZones(bot, t + 21_000).length, 5);
  setTaskModes(bot, ["deep_dark"]);
  taskModeKnobs.warnings = false;
  try {
    assert.equal(warnedZones(bot, t + 21_500).length, 5);
  } finally {
    taskModeKnobs.warnings = true;
  }
  assert.equal(noteShriek(bot, FIRST, t + 40_000), true);
  assert.equal(warnedZones(bot, t + 40_000).length, 5, "the third: out of the shriekers' reach");
  assert.ok(inWarnedReach(bot, stand, t + 40_000));
  setTaskModes(bot, []);
});

test("mode11: the words at a warning in the mode; every other task's are as they were", () => {
  assert.match(warningText(1, FIRST, 1.4, 10, 5, LAST_WARNING), /warning 1 of 4\. No warden comes at this one: go on with your work.*from warning 3 on the body keeps out/);
  assert.match(warningText(2, FIRST, 1.4, 20, 5, LAST_WARNING), /warning 2 of 4\. No warden comes at this one.*The next one is the last before a warden's/);
  for (const level of [3, 4]) assert.equal(warningText(level, FIRST, 1.4, 30, 5, LAST_WARNING), warningText(level, FIRST, 1.4, 30, 5));
  assert.match(warningText(1, FIRST, 1.4, 10, 5), /no stand, fight, cooking or meal in it/);
});

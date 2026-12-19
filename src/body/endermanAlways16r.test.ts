// 16r, the owner's word (2026-12-02): the enderman watcher always while it is safe by its own conditions, not only in a walk
// or a wait (docs/phases/16r.md). The pure decision: which calls a cut goes into (every call but NEVER_CUT's, mc.pearlHunt
// while its own judge does not take the endermen), the line by the knob, and every condition of the judge kept for a cut into
// a long call.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { CUTTABLE_CALLS } from "./chickens";
import { ENDERMAN_CUT_DY, ENDERMAN_CUT_RANGE, NEVER_CUT, cutHeldBy, endermanCutKnobs, judgeEndermen, judgeEndermenWhy, ownEndermanJudge, ownJudgeNow, type EndermanWatchState } from "./endermen";
import { MC_NAMES } from "./program";
import { nearKnobs, nearKnobsOf } from "./nearEnderman";
// near1 (nearEnderman.ts): this file pins the rules before near1 (6k's group, the look at a near one, tidy.ts's hurt at full
// health, no step off); near1.test.ts measures the round against them.
Object.assign(nearKnobs, nearKnobsOf("off"));

/** z16c-s3 at t 6921.9: mc.pearlHunt's search in the Nether, full gear, health 20, a calm enderman alone 30.2 off in sight. */
function searching(over: Partial<EndermanWatchState> = {}): EndermanWatchState {
  return {
    mode: "on",
    dimension: "the_nether",
    busy: true,
    calls: ["pearlHunt"],
    ownHunt: false,
    ownJudge: false,
    free: true,
    fighting: false,
    caged: false,
    wet: false,
    riding: false,
    raining: false,
    unarmed: null,
    now: 100_000,
    quietUntil: 0,
    cutQuietUntil: 0,
    endermen: [{ id: 17312, distance: 30.2, dy: 0, calm: true, crowd: 0 }],
    unsafe: () => null,
    lavaNear: () => false,
    narrow: () => null,
    angryOther: () => null,
    ...over
  };
}

function withKnob<T>(every: boolean, run: () => T): T {
  const saved = endermanCutKnobs.every;
  endermanCutKnobs.every = every;
  try {
    return run();
  } finally {
    endermanCutKnobs.every = saved;
  }
}

/** The calls a program can have in flight (the async ones: the sync looks return at once and are never counted). */
const ASYNC = MC_NAMES.filter((n) => !["observe", "inventory", "findBlocks", "blockAt", "nearbyEntities", "recipes", "toolsFor", "nearestLand"].includes(n));

test("16r: the knob on by default; NEVER_CUT names mc calls only: building or digging under the bot, a boat, water, a portal, lava work, the cage, a fight, a bed", () => {
  assert.equal(endermanCutKnobs.every, true);
  assert.deepEqual([...NEVER_CUT].sort(), ["attack", "blazeCage", "boatDown", "breathe", "bridge", "castPortal", "digDown", "enterPortal", "keepSpawner", "obsidian", "pillar", "shoot", "sleep", "smashCrystal"]);
  for (const name of NEVER_CUT) assert.ok(ASYNC.includes(name as (typeof ASYNC)[number]), `${name} is an mc call`);
  for (const name of CUTTABLE_CALLS) assert.ok(!NEVER_CUT.has(name), `the line's ${name} stays cut`);
});

test("16r: z16c-s3's moment: mc.pearlHunt's search cut for the calm enderman 30 off (the line held it: \"a program runs: pearlHunt\")", () => {
  assert.deepEqual(judgeEndermen(searching()), { why: "an enderman in sight 30 blocks away, alone, cutting into the program's pearlHunt", cut: true, target: 17312, distance: 30.2 });
  withKnob(false, () => assert.equal(judgeEndermenWhy(searching()), "a program runs: pearlHunt"));
  // In a forest reached (pearlHunt.ts's own judge): left to the hunt, as the line did all through the call.
  assert.equal(judgeEndermenWhy(searching({ ownJudge: true })), "a program runs: pearlHunt, its own judge on the endermen");
});

test("16r: every call a program can have in flight is cut, the bot free, but NEVER_CUT's; one of those beside a cuttable call holds it; between two calls held as before", () => {
  for (const name of ASYNC) {
    const r = judgeEndermenWhy(searching({ calls: [name] }));
    if (NEVER_CUT.has(name)) assert.equal(r, `a program runs: ${name}`, name);
    else assert.ok(typeof r !== "string" && r.cut, `${name}: ${JSON.stringify(r)}`);
  }
  for (const calls of [["goTo", "castPortal"], ["pearlHunt", "pillar"], ["stripMine", "digDown"], ["findFortress", "bridge"]]) {
    assert.equal(judgeEndermenWhy(searching({ calls })), `a program runs: ${calls[1]}`, calls.join(","));
  }
  assert.equal(judgeEndermenWhy(searching({ calls: [] })), "a program runs: between its calls");
  // The long calls of a run named: the searches, the strip mine, the cave, the food, a craft and a smelt beside a walk.
  for (const calls of [["findFortress"], ["findSpawner"], ["findStronghold"], ["stripMine"], ["exploreCave"], ["gatherFood"], ["mine"], ["smelt"], ["goTo", "craft"]]) {
    assert.ok(judgeEndermen(searching({ calls }))?.cut, calls.join(","));
  }
});

test("16r: the line by the knob: a walk or a wait only (6k)", () => {
  withKnob(false, () => {
    for (const name of ASYNC) {
      const r = judgeEndermenWhy(searching({ calls: [name] }));
      if (CUTTABLE_CALLS.has(name)) assert.ok(typeof r !== "string" && r.cut, name);
      else assert.equal(r, `a program runs: ${name}`, name);
    }
  });
  assert.equal(cutHeldBy(["pearlHunt"], false, false), "pearlHunt");
  assert.equal(cutHeldBy(["goTo", "wait"], false, false), null);
  assert.equal(cutHeldBy(["goTo"], true, false), null, "the line knows no own judge (pearlHunt was never cut)");
  assert.equal(cutHeldBy(["pearlHunt"], false, true), null);
  assert.equal(cutHeldBy(["goTo", "pillar"], false, true), "pillar");
  assert.equal(cutHeldBy([], false, true), "between its calls");
});

test("16r: every safety condition holds a cut into a long call as it held one into a walk", () => {
  const no: Array<[string, Partial<EndermanWatchState>, string | RegExp]> = [
    ["the bot not free (digging, building, sneaking, the hand in use, off the ground)", { free: false }, "a program runs, the bot not free"],
    ["a fight", { fighting: true }, "a fight under way"],
    ["the blaze cage", { caged: true }, "the blaze cage"],
    ["in water", { wet: true }, "in water"],
    ["in a boat", { riding: true }, "riding"],
    ["no armour", { unarmed: "armour worth 0 points worn (10 wanted)" }, "armour worth 0 points worn (10 wanted)"],
    ["no sword", { unarmed: "no stone or better sword" }, "no stone or better sword"],
    ["another hostile near", { unsafe: () => "zombie 8 blocks away" }, "zombie 8 blocks away"],
    ["another in sight", { unsafe: () => "blaze in sight 20 blocks away" }, "blaze in sight 20 blocks away"],
    ["low health", { unsafe: () => "health 10" }, "health 10"],
    ["hurt lately", { unsafe: () => "hurt 4 s ago" }, "hurt 4 s ago"],
    ["lava within 4", { lavaNear: () => true }, "lava near"],
    ["a deadly rim", { narrow: () => "a drop of 20 or more (or onto lava) beside the feet at (0, 64, 1)" }, /^a narrow place: a drop/],
    ["another angry one", { angryOther: () => "another enderman angry 12 blocks away" }, "another enderman angry 12 blocks away"],
    ["an angry one in sight", { endermen: [{ id: 5, distance: 20, dy: 0, calm: false, crowd: 0 }, { id: 17312, distance: 30.2, dy: 0, calm: true, crowd: 0 }] }, "an angry enderman 20 blocks away"],
    ["a group", { endermen: [{ id: 17312, distance: 20, dy: 0, calm: true, crowd: 1 }] }, "a group: another enderman by each"],
    ["beyond the cut's range", { endermen: [{ id: 17312, distance: ENDERMAN_CUT_RANGE + 1, dy: 0, calm: true, crowd: 0 }] }, "none within the cut's range and height"],
    ["too far up", { endermen: [{ id: 17312, distance: 20, dy: ENDERMAN_CUT_DY + 1, calm: true, crowd: 0 }] }, "none within the cut's range and height"],
    ["a cut again too soon", { cutQuietUntil: 100_001 }, "a program runs, cut again too soon"],
    ["the between mode", { mode: "between" }, "a program runs (the between mode)"],
    ["the model's own hunt", { ownHunt: true }, "the program's own hunt"],
    ["the End", { dimension: "the_end" }, "in the_end"],
    ["rain in the overworld", { dimension: "overworld", raining: true }, "rain"],
    ["off (outside an End run: 11l)", { mode: "off" }, "off"]
  ];
  for (const calls of [["pearlHunt"], ["findFortress"], ["stripMine"]]) {
    for (const [what, over, why] of no) {
      const r = judgeEndermenWhy(searching({ calls, ...over }));
      assert.equal(typeof r, "string", `${calls[0]}, ${what}: ${JSON.stringify(r)}`);
      if (typeof why === "string") assert.equal(r, why, `${calls[0]}, ${what}`);
      else assert.match(r as string, why, `${calls[0]}, ${what}`);
    }
  }
});

test("16r: a call's own judge registered while it runs (mc.pearlHunt), forgotten at its end; a later call's not forgotten by an earlier end; one that throws counts as none", () => {
  const bot = new EventEmitter() as unknown as Bot;
  assert.equal(ownJudgeNow(bot), false);
  let reached = false;
  const end = ownEndermanJudge(bot, () => reached);
  assert.equal(ownJudgeNow(bot), false, "before a forest is reached");
  reached = true;
  assert.equal(ownJudgeNow(bot), true, "in a forest reached");
  end();
  assert.equal(ownJudgeNow(bot), false, "the call over: the watcher's again");
  const first = ownEndermanJudge(bot, () => true);
  const second = ownEndermanJudge(bot, () => true);
  first();
  assert.equal(ownJudgeNow(bot), true, "the second call's judge stays");
  second();
  assert.equal(ownJudgeNow(bot), false);
  const broken = ownEndermanJudge(bot, () => {
    throw new Error("no entity");
  });
  assert.equal(ownJudgeNow(bot), false);
  broken();
});

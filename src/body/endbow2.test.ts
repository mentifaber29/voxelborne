// Round endbow2 (docs/phases/endbow2.md): the pure halves of the owner's five decisions of 2026-12-14 about the bow, the
// arrows, the flint and the string on the way into the End, each with its knob off (the line 4879e996) and on.
// 1. No craft of arrows is refused (the owner's second word); only the flint's making at the portal asks for a bow carried
//    or one to make (endBow.ts gravelFlintPlan, endBowKnobs.bowToMake).
// 2. That flint up to the gate's 32 arrows with no limit of time (endBowKnobs.flintToGate).
// 3. The spider watcher (spiders.ts).
// 4. The gravel of the way, up to 8 flint and gravel together (gravelKit.ts, legGravel.ts).
// 5. mc.deposit keeps the End run's last bow (bowKit.ts depositBowRefused).
import assert from "node:assert/strict";
import { test } from "node:test";
import { bowKitKnobs, depositBowRefused } from "./bowKit";
import { bowPlan, type GearView } from "./earlyGear";
import { END_ARROWS_STACK, END_FLINT_ARROWS, END_FLINT_MS, bowMakeable, endBowKnobs, endFlintSaid, flintArrowsCap, flintLimitMs, gravelFlintPlan } from "./endBow";
import { END_GATE_ARROWS } from "./endKit";
import { GRAVEL_COLUMN, GRAVEL_KEPT_WHY, GRAVEL_SIGHT, GRAVEL_TOGETHER, gravelCellRefusal, gravelKeptByRoom, gravelShort, legGravelKnobs, legGravelOff } from "./gravelKit";
import { DELIBERATE_REACTIONS } from "./hurtStanding";
import { judgeLegGravel, judgeLegGravelWhy, type LegGravelWatch } from "./legGravel";
import { LOG_SIGHT } from "./legLogs";
import { leastNeeded, throwOrder } from "./roomChoice";
import { CHICKEN_CUT_DY, CHICKEN_CUT_RANGE, CHICKEN_RANGE } from "./chickens";
import { SPIDER_CUT_DY, SPIDER_CUT_RANGE, SPIDER_RANGE, SPIDER_STRING, judgeSpiders, judgeSpidersWhy, spiderKnobs, spiderWatchOff, type SpiderWatchState } from "./spiders";
import { WARDEN_CHORES } from "./wardenFlight";
import { reflexKind } from "../overlay/state";

const BARE = { head: null, torso: null, legs: null, feet: null };
const view = (carried: Record<string, number>, more: Partial<GearView> = {}): GearView => ({ worn: { ...BARE }, offHand: null, carried, tableNear: false, free: 10, dimension: "overworld", endRun: true, ...more });

/** endbow1's line of the flint's plan: its two knobs on, endbow2's two off. */
const LINE = { everyFlint: true, gravelFlint: true, flintToGate: false, bowToMake: false };
const FIX = { everyFlint: true, gravelFlint: true, flintToGate: true, bowToMake: true };
/** z29c at its step into the End: a bow, 2 arrows, 19 feathers, 16 gravel. */
const Z29C = { bow: 1, arrow: 2, feather: 19, gravel: 16, stick: 2, oak_planks: 3, oak_log: 2, string: 1, crafting_table: 1 };
/** z25c: 26 feathers, 5 flint, 9 arrows, 16 gravel, no bow, no string. */
const Z25C = { arrow: 9, feather: 26, flint: 5, gravel: 16, stick: 1, oak_log: 19, crafting_table: 1 };

test("endbow2 the knobs are on by default", () => {
  assert.deepEqual([endBowKnobs.flintToGate, endBowKnobs.bowToMake, spiderKnobs.on, legGravelKnobs.on, legGravelKnobs.room, bowKitKnobs.deposit], [true, true, true, true, true, true]);
});

// ---- 1. the flint only with a bow carried or one to make -------------------------------------------------------------

test("endbow2 decision 1 (narrowed by the owner's second word): no flint is made of gravel at the portal with no bow and no bow to make; no string, 2 string, or 3 string and no wood are none", () => {
  for (const knobs of [LINE, FIX]) {
    assert.equal(gravelFlintPlan({ carried: Z25C, free: 5 }, knobs).want, 0, "z25c: no bow, no string");
    assert.equal(gravelFlintPlan({ carried: { ...Z25C, string: 2 }, free: 5 }, knobs).want, 0, "2 string are no bow");
  }
  assert.deepEqual(gravelFlintPlan({ carried: Z25C, free: 5 }, LINE), { want: 0, why: "no bow carried" });
  assert.deepEqual(gravelFlintPlan({ carried: Z25C, free: 5 }, FIX), { want: 0, why: "no bow carried and none to make (0 of 3 string)" });
  assert.deepEqual(gravelFlintPlan({ carried: Z25C, free: 5 }), { want: 0, why: "no bow carried and none to make (0 of 3 string)" }, "the default is the fix");
  // 3 string and nothing to make the bow's sticks of: no bow to make.
  const noWood = { arrow: 9, feather: 26, gravel: 16, string: 3, stick: 2 };
  assert.equal(bowMakeable(noWood), false);
  assert.equal(gravelFlintPlan({ carried: noWood, free: 5 }, FIX).want, 0);
});

test("endbow2 decision 1: 3 string and wood mean the bow, then the flint: the plan counts on the bow to make and leaves it its 3 sticks; with the knob off (the line) a bow carried only", () => {
  const kit = { ...Z25C, flint: 0, string: 3 };
  assert.equal(bowMakeable(kit), true);
  const fix = gravelFlintPlan({ carried: kit, free: 5 }, FIX);
  // 9 arrows: 6 crafts to the gate's 32; 26 feathers; sticks 1 + 19 logs' 152, less the bow's 3.
  assert.equal(fix.want, 6);
  assert.equal(fix.bowToMake, true);
  assert.match(fix.why, /^3 string for a bow, 9 arrows, 26 feathers, 0 flint and 16 gravel carried$/);
  assert.deepEqual(gravelFlintPlan({ carried: kit, free: 5 }, LINE), { want: 0, why: "no bow carried" }, "END_FLINT_BOW_TO_MAKE=off: the line");
  // The bow's 3 sticks are not the arrows': 3 string, 5 sticks and no wood leave 2 crafts.
  assert.equal(gravelFlintPlan({ carried: { feather: 10, gravel: 16, string: 3, stick: 5 }, free: 5 }, FIX).want, 2);
  assert.match(gravelFlintPlan({ carried: { feather: 10, gravel: 16, string: 3, stick: 3 }, free: 5 }, FIX).why, /beyond the bow's 3/);
  // A bow carried: no bow to make is marked.
  assert.equal(gravelFlintPlan({ carried: Z29C, free: 5 }, FIX).bowToMake, undefined);
  // The gear's plan makes that bow at the portal (step 1 of the kit, earlyGear.ts bowPlan: unchanged).
  const made = bowPlan(view(kit, { atEndPortal: true }));
  assert.equal(made.plan?.bow, true, made.why);
});

test("endbow2 decision 1: the other arrow crafts are as they were: the body's own plan makes no arrows with no bow and no 3 string, and all the flint carried makes with a bow", () => {
  assert.equal(bowPlan(view(Z25C, { atEndPortal: true })).plan, null);
  assert.match(bowPlan(view(Z25C, { atEndPortal: true })).why, /0 of 3 string/);
  assert.equal(bowPlan(view({ ...Z25C, bow: 1 }, { atEndPortal: true })).plan?.arrows, 5, "a bow: the 5 flint carried into arrows");
});

// ---- 2. the flint up to the gate's 32, with no limit of time ----------------------------------------------------------

test("endbow2 decision 2: the flint is made up to the gate's 32 arrows, not a stack; the stops are the feathers, the sticks' wood, the gravel and the 32; off: endbow1's stack", () => {
  assert.equal(END_FLINT_ARROWS, END_GATE_ARROWS, "the flint's 32 is the gate's");
  assert.deepEqual([flintArrowsCap({ flintToGate: true }), flintArrowsCap({ flintToGate: false })], [32, END_ARROWS_STACK]);
  const want = (carried: Record<string, number>, knobs = FIX): number => gravelFlintPlan({ carried, free: 5 }, knobs).want;
  assert.equal(want(Z29C), 8, "z29c: 2 arrows, 8 crafts reach 34");
  assert.equal(want(Z29C, LINE), 16, "END_FLINT_TO_GATE=off: all 16 gravel, to a stack");
  assert.equal(want({ ...Z29C, arrow: 20 }), 3, "20 arrows: 3 crafts reach 32");
  assert.equal(want({ ...Z29C, arrow: 31 }), 1);
  assert.equal(want({ ...Z29C, arrow: 32 }), 0, "32 carried: none");
  assert.match(gravelFlintPlan({ carried: { ...Z29C, arrow: 32 }, free: 5 }, FIX).why, /^32 arrows carried, the gate's 32$/);
  assert.equal(want({ ...Z29C, arrow: 40 }, LINE), 6, "the line went on to 64");
  assert.match(gravelFlintPlan({ carried: { ...Z29C, arrow: 64 }, free: 5 }, LINE).why, /a stack/);
  // No more arrows can be made: the feathers, the sticks or wood, the gravel.
  assert.equal(want({ ...Z29C, feather: 3 }), 3, "3 feathers");
  assert.equal(want({ bow: 1, feather: 19, gravel: 16, stick: 2 }), 2, "2 sticks and no wood");
  assert.equal(want({ ...Z29C, gravel: 3 }), 3, "3 gravel");
  assert.equal(want({ ...Z29C, feather: 0 }), 0);
  assert.equal(want({ bow: 1, feather: 19, gravel: 16 }), 0, "no stick and no wood");
  // The flint carried counts: 8 crafts, 5 flint carried, 3 to make.
  assert.equal(want({ ...Z29C, flint: 5 }), 3);
  assert.match(gravelFlintPlan({ carried: { ...Z29C, flint: 8 }, free: 5 }, FIX).why, /the flint carried \(8\) covers the 8 arrow crafts left/);
});

test("endbow2 decision 2: no limit of time, and the step's words name no minutes (model-facing); off: endbow1's 5 minutes a call", () => {
  assert.equal(flintLimitMs({ flintToGate: true }), null);
  assert.equal(flintLimitMs({ flintToGate: false }), END_FLINT_MS);
  assert.equal(flintLimitMs(), null, "the default is the fix");
  const said = endFlintSaid.start("a bow, 2 arrows, 19 feathers, 0 flint and 16 gravel carried", 8, null);
  assert.equal(
    said,
    "a bow, 2 arrows, 19 feathers, 0 flint and 16 gravel carried: making 8 flint of the gravel carried for 32 more arrows before the step in (a gravel block set down and mined again, flint 1 time in 10; until they are made or the gravel is used up, about 20 s a flint); a call cut meanwhile goes on with the rest at the next mc.enterPortal"
  );
  assert.doesNotMatch(said, /min a call/);
  assert.match(endFlintSaid.start("a bow", 16, END_FLINT_MS), /at most 5 min a call/, "the line's words");
  assert.doesNotMatch(endFlintSaid.step(8, 3) + endFlintSaid.ends + endFlintSaid.cut(3, 8), /min\b/);
});

// ---- 3. the spider watcher ------------------------------------------------------------------------------------------

const watchOn = { on: true, endRun: true, dimension: "overworld", strongholdOn: true, carried: { iron_sword: 1 } as Record<string, number> };

test("endbow2 decision 3: the spider watcher is on from the stronghold's place reckoned until the End, and off with a bow or 3 string; the knob off: never", () => {
  assert.equal(spiderWatchOff(watchOn), null);
  assert.equal(spiderWatchOff({ ...watchOn, on: false }), "off");
  assert.equal(spiderWatchOff({ ...watchOn, endRun: false }), "no End run");
  assert.equal(spiderWatchOff({ ...watchOn, strongholdOn: false }), "the stronghold's place not reckoned yet");
  assert.equal(spiderWatchOff({ ...watchOn, dimension: "the_end" }), "in the_end");
  assert.equal(spiderWatchOff({ ...watchOn, dimension: "the_nether" }), "in the_nether");
  assert.equal(spiderWatchOff({ ...watchOn, carried: { bow: 1 } }), "a bow carried");
  assert.equal(spiderWatchOff({ ...watchOn, carried: { string: 3 } }), "3 string carried: a bow can be made");
  assert.equal(spiderWatchOff({ ...watchOn, carried: { string: 2 } }), null, "2 string: still on");
  assert.equal(SPIDER_STRING, 3);
  assert.deepEqual([SPIDER_RANGE, SPIDER_CUT_RANGE, SPIDER_CUT_DY], [CHICKEN_RANGE, CHICKEN_CUT_RANGE, CHICKEN_CUT_DY], "the chicken watcher's ranges");
});

const spiderState = (more: Partial<SpiderWatchState> = {}): SpiderWatchState => ({
  ...watchOn,
  busy: false,
  calls: [],
  ownHunt: false,
  free: true,
  fighting: false,
  caged: false,
  wet: false,
  riding: false,
  room: true,
  unarmed: null,
  now: 1000,
  quietUntil: 0,
  cutQuietUntil: 0,
  spiders: [{ id: 7, distance: 12, dy: 0 }],
  unsafe: () => null,
  lavaNear: () => false,
  narrow: () => null,
  ...more
});

test("endbow2 decision 3: a spider in sight is gone for under the chicken and the enderman watchers' conditions: armed, well, alone, never in a fight, a cage, water or at lava", () => {
  const call = judgeSpiders(spiderState());
  assert.deepEqual(call && { cut: call.cut, target: call.target }, { cut: false, target: 7 });
  assert.equal(call?.why, "a spider in sight 12 blocks away, alone; no bow and 0 of the 3 string for one carried");
  const no = (more: Partial<SpiderWatchState>): string => {
    const r = judgeSpidersWhy(spiderState(more));
    assert.equal(typeof r, "string", JSON.stringify(r));
    return r as string;
  };
  assert.equal(no({ on: false }), "off");
  assert.equal(no({ strongholdOn: false }), "the stronghold's place not reckoned yet");
  assert.equal(no({ carried: { bow: 1 } }), "a bow carried");
  assert.equal(no({ carried: { string: 3 } }), "3 string carried: a bow can be made");
  assert.equal(no({ dimension: "the_end" }), "in the_end");
  assert.equal(no({ fighting: true }), "a fight under way");
  assert.equal(no({ caged: true }), "the blaze cage");
  assert.equal(no({ wet: true }), "in water");
  assert.equal(no({ riding: true }), "riding");
  assert.equal(no({ room: false }), "no room for string");
  assert.equal(no({ quietUntil: 2000 }), "quiet after a hunt");
  assert.equal(no({ spiders: [] }), "no spider in sight");
  assert.equal(no({ unarmed: "no sword of stone or better" }), "no sword of stone or better");
  assert.equal(no({ unsafe: () => "skeleton 9 blocks away" }), "skeleton 9 blocks away");
  assert.equal(no({ lavaNear: () => true }), "lava near");
  assert.match(no({ narrow: () => "a drop of 9 beside" }), /a narrow place/);
  assert.equal(no({ spiders: [{ id: 7, distance: 31, dy: 0 }] }), "none within range");
  // The safety is asked with the spider left out.
  let asked = -1;
  judgeSpiders(spiderState({ unsafe: (id) => ((asked = id), null) }));
  assert.equal(asked, 7);
});

test("endbow2 decision 3: into a program only while it walks or waits, the bot free, for a spider within the chicken watcher's cut range; the stronghold's leg stops for one in that range too", () => {
  const cut = judgeSpiders(spiderState({ busy: true, calls: ["goTo"] }));
  assert.equal(cut?.cut, true);
  assert.match(cut?.why ?? "", /cutting into the program's goTo$/);
  const no = (more: Partial<SpiderWatchState>): string => judgeSpidersWhy(spiderState({ busy: true, calls: ["goTo"], ...more })) as string;
  assert.equal(no({ calls: ["findStronghold"] }), "a program runs: findStronghold");
  assert.equal(no({ calls: [] }), "a program runs: between its calls");
  assert.equal(no({ free: false }), "a program runs, the bot not free");
  assert.equal(no({ ownHunt: true }), "the program's own hunt");
  assert.equal(no({ cutQuietUntil: 5000 }), "a program runs, cut again too soon");
  assert.equal(no({ spiders: [{ id: 7, distance: 20, dy: 0 }] }), "none within the cut's range and height");
  assert.equal(no({ spiders: [{ id: 7, distance: 10, dy: 5 }] }), "none within the cut's range and height");
  // The leg (the search's own walk): no call weighed, the cut's range.
  const leg = judgeSpiders(spiderState({ busy: true, calls: [], leg: true }));
  assert.deepEqual(leg && { cut: leg.cut, target: leg.target }, { cut: false, target: 7 });
  assert.equal(judgeSpidersWhy(spiderState({ busy: true, leg: true, spiders: [{ id: 7, distance: 20, dy: 0 }] })), "none within the cut's range and height");
  assert.equal(judgeSpidersWhy(spiderState({ busy: true, leg: true, free: false })), "the bot not free");
});

test("endbow2 decision 3: the spider watcher's reaction is a fight in the reflexes' lists, as the endermen's", () => {
  assert.equal(DELIBERATE_REACTIONS.has("spiders"), true);
  assert.equal(reflexKind("spiders"), "chore");
});

// ---- 4. the gravel of the way ---------------------------------------------------------------------------------------

const gravelOn = { on: true, endRun: true, dimension: "overworld", strongholdOn: true, underground: false, carried: {} as Record<string, number> };

test("endbow2 decision 4: gravel is wanted on the way while flint and gravel together are fewer than 8, from the stronghold's place reckoned, above ground, with no bow asked; off: never", () => {
  assert.equal(GRAVEL_TOGETHER, 8);
  assert.deepEqual([gravelShort({}), gravelShort({ gravel: 3 }), gravelShort({ flint: 2, gravel: 3 }), gravelShort({ flint: 8 }), gravelShort({ gravel: 8 }), gravelShort({ flint: 5, gravel: 16 })], [8, 5, 3, 0, 0, 0]);
  assert.equal(legGravelOff(gravelOn), null, "none carried, no bow: wanted");
  assert.equal(legGravelOff({ ...gravelOn, carried: { bow: 1, flint: 3, gravel: 4 } }), null, "7 together");
  assert.equal(legGravelOff({ ...gravelOn, carried: { flint: 3, gravel: 5 } }), "8 flint and gravel carried, the way's 8");
  assert.equal(legGravelOff({ ...gravelOn, carried: { gravel: 16 } }), "16 flint and gravel carried, the way's 8");
  assert.equal(legGravelOff({ ...gravelOn, on: false }), "off");
  assert.equal(legGravelOff({ ...gravelOn, endRun: false }), "no End run");
  assert.equal(legGravelOff({ ...gravelOn, strongholdOn: false }), "the stronghold's place not reckoned yet");
  assert.equal(legGravelOff({ ...gravelOn, underground: true }), "below ground");
  assert.equal(legGravelOff({ ...gravelOn, dimension: "the_end" }), "in the_end");
  assert.equal(GRAVEL_SIGHT, LOG_SIGHT, "the leg's wood's sight");
});

const gravelWatch = (more: Partial<LegGravelWatch> = {}): LegGravelWatch => ({
  ...gravelOn,
  carried: { flint: 1, gravel: 2 },
  busy: false,
  calls: [],
  own: false,
  free: true,
  fighting: false,
  room: true,
  now: 1000,
  cutQuietUntil: 0,
  unsafe: () => null,
  gravel: () => ({ at: { x: 4, y: 63, z: -2 }, distance: 6.4 }),
  ...more
});

test("endbow2 decision 4: the take's moment is the leg's wood's: between programs or into a walk or a wait, free, safe, with room, gravel in sight; it wants what is short of the 8", () => {
  const call = judgeLegGravel(gravelWatch());
  assert.deepEqual(call && { cut: call.cut, at: call.at, want: call.want }, { cut: false, at: { x: 4, y: 63, z: -2 }, want: 5 });
  assert.equal(call?.why, "gravel in sight 6 blocks away at (4, 63, -2); 3 flint and gravel carried of the 8 for the End's arrows");
  const no = (more: Partial<LegGravelWatch>): string => {
    const r = judgeLegGravelWhy(gravelWatch(more));
    assert.equal(typeof r, "string", JSON.stringify(r));
    return r as string;
  };
  assert.equal(no({ on: false }), "off");
  assert.equal(no({ carried: { flint: 4, gravel: 4 } }), "8 flint and gravel carried, the way's 8");
  assert.equal(no({ strongholdOn: false }), "the stronghold's place not reckoned yet");
  assert.equal(no({ underground: true }), "below ground");
  assert.equal(no({ fighting: true }), "a fight under way");
  assert.equal(no({ free: false }), "the bot not free");
  assert.equal(no({ room: false }), "no room for gravel");
  assert.equal(no({ unsafe: () => "zombie 5 blocks away" }), "zombie 5 blocks away");
  assert.equal(no({ gravel: () => null }), "no gravel in sight");
  assert.equal(judgeLegGravel(gravelWatch({ busy: true, calls: ["goTo"] }))?.cut, true);
  assert.equal(judgeLegGravel(gravelWatch({ busy: true, calls: ["wait"] }))?.cut, true);
  assert.equal(no({ busy: true, calls: ["collect"] }), "a program runs: collect");
  assert.equal(no({ busy: true, calls: ["goTo"], own: true }), "the program's own gravel");
  assert.equal(no({ busy: true, calls: ["goTo"], cutQuietUntil: 5000 }), "a program runs, cut again too soon");
});

test("endbow2 decision 4: only gravel on safe ground: at the feet's height, not the floor stood on, open over it, a whole block that does not fall under it, no lava or water round it", () => {
  // A flat floor of stone at y 63 with a gravel patch; the bot's feet at (0.5, 64, 0.5).
  const blocks = new Map<string, string>();
  const set = (x: number, y: number, z: number, name: string): void => void blocks.set(`${x},${y},${z}`, name);
  const nameAt = (x: number, y: number, z: number): string | undefined => blocks.get(`${x},${y},${z}`) ?? (y <= 63 ? "stone" : "air");
  const whole = (x: number, y: number, z: number): boolean => !["air", "water", "lava", "short_grass"].includes(nameAt(x, y, z) ?? "air");
  const feet = { x: 0.5, y: 64, z: 0.5 };
  const refusal = (cell: { x: number; y: number; z: number }): string | null => gravelCellRefusal(nameAt, whole, cell, feet);
  set(4, 63, 0, "gravel");
  assert.equal(refusal({ x: 4, y: 63, z: 0 }), null, "gravel in the floor 4 off");
  set(4, 64, 0, "short_grass");
  assert.equal(refusal({ x: 4, y: 63, z: 0 }), null, "grass over it");
  set(0, 63, 0, "gravel");
  set(1, 63, 1, "gravel");
  assert.equal(refusal({ x: 0, y: 63, z: 0 }), "the floor the bot stands on");
  assert.equal(refusal({ x: 1, y: 63, z: 1 }), "the floor the bot stands on", "the cell beside under the body's box");
  assert.equal(refusal({ x: 4, y: 61, z: 0 }), "not at the feet's height");
  assert.equal(refusal({ x: 4, y: 66, z: 0 }), "not at the feet's height");
  // A column of gravel that rests on stone (a bank some blocks deep): the top is taken, not the one under it.
  set(6, 63, 0, "gravel");
  set(6, 64, 0, "gravel");
  assert.equal(refusal({ x: 6, y: 64, z: 0 }), null, "the top of a column that rests on stone");
  assert.equal(refusal({ x: 6, y: 63, z: 0 }), "gravel over it");
  // A column that floats (a cave under it): a dig at its top would let it fall. One deeper than is followed: left.
  set(16, 63, 0, "gravel");
  set(16, 62, 0, "gravel");
  set(16, 61, 0, "air");
  assert.equal(refusal({ x: 16, y: 63, z: 0 }), "air under the falling blocks under it: the column floats");
  for (let y = 63; y >= 63 - GRAVEL_COLUMN - 1; y--) set(18, y, 0, "gravel");
  assert.equal(refusal({ x: 18, y: 63, z: 0 }), `gravel under it deeper than ${GRAVEL_COLUMN} blocks: what it rests on is not known`);
  // Floating gravel: nothing under it.
  set(8, 63, 0, "gravel");
  set(8, 62, 0, "air");
  assert.equal(refusal({ x: 8, y: 63, z: 0 }), "air under it: no whole block");
  // Water or lava beside or under.
  set(10, 63, 0, "gravel");
  set(11, 63, 0, "water");
  assert.equal(refusal({ x: 10, y: 63, z: 0 }), "water beside it");
  set(13, 63, 0, "gravel");
  set(14, 62, 1, "lava");
  assert.equal(refusal({ x: 13, y: 63, z: 0 }), "lava beside it");
  // Unknown chunk.
  assert.equal(gravelCellRefusal(() => undefined, () => false, { x: 4, y: 63, z: 0 }, feet), "unknown over it");
});

test("endbow2 decision 4: nothing throws the way's gravel away: the room keeps up to the junk rule's 16 in the End run from the stronghold on; off, or before the stronghold: as before", () => {
  const s = { room: true, endRun: true, strongholdOn: true, gravel: 8 };
  assert.equal(gravelKeptByRoom(s), true);
  assert.equal(gravelKeptByRoom({ ...s, gravel: 16 }), true);
  assert.equal(gravelKeptByRoom({ ...s, gravel: 17 }), false, "more than the junk rule keeps: the room's as before");
  assert.equal(gravelKeptByRoom({ ...s, gravel: 0 }), false);
  assert.equal(gravelKeptByRoom({ ...s, room: false }), false);
  assert.equal(gravelKeptByRoom({ ...s, endRun: false }), false);
  assert.equal(gravelKeptByRoom({ ...s, strongholdOn: false }), false);
  // The model's word for it is refused with the reason (makeRoom.ts roomKeeps, KEEP_WHY), and the body's own throw looks past it.
  const stacks = [{ slot: 9, name: "gravel", count: 8 }, { slot: 10, name: "rotten_flesh", count: 3 }];
  const kept = throwOrder({ items: [{ item: "gravel", count: 8 }, { item: "rotten_flesh", count: 3 }], reason: "spoil" }, stacks, new Set(["gravel"]), { gravel: GRAVEL_KEPT_WHY });
  assert.deepEqual(kept.kept, ["gravel (the gravel for the End's arrows' flint: kept from the stronghold on)"]);
  assert.deepEqual(kept.tosses.map((t) => t.item), ["rotten_flesh"]);
  assert.equal(leastNeeded([{ slot: 9, name: "gravel", count: 8 }])?.name, "gravel", "the line: gravel is spoil to the body's own throw");
  assert.equal(leastNeeded([{ slot: 9, name: "gravel", count: 8 }].filter((x) => x.name !== "gravel")), null, "kept: nothing to throw");
  assert.equal(WARDEN_CHORES.has("leg_gravel"), true);
  assert.equal(reflexKind("leg_gravel"), "chore");
});

// ---- 5. the last bow is not deposited ---------------------------------------------------------------------------------

test("endbow2 decision 5: mc.deposit keeps the End run's last bow where the room keeps one; a second bow may go; off, or outside the End run: as any item", () => {
  const on = { bow: true, deposit: true };
  assert.deepEqual(depositBowRefused("all", 1, true, on), { why: "one bow is the End run's basic kit and stays carried", may: 0 });
  assert.deepEqual(depositBowRefused(1, 1, true, on), { why: "one bow is the End run's basic kit and stays carried", may: 0 });
  assert.equal(depositBowRefused(1, 2, true, on), null, "one of two may go");
  assert.deepEqual(depositBowRefused("all", 2, true, on), { why: "one bow is the End run's basic kit and stays carried (1 of the 2 carried may go: { bow: 1 })", may: 1 });
  assert.deepEqual(depositBowRefused(2, 2, true, on)?.may, 1);
  assert.equal(depositBowRefused(2, 3, true, on), null);
  assert.equal(depositBowRefused("all", 0, true, on), null, "none carried: the deposit's own missing_item");
  assert.equal(depositBowRefused("all", 1, false, on), null, "no End run");
  assert.equal(depositBowRefused("all", 1, true, { bow: true, deposit: false }), null, "DEPOSIT_END_BOW=off: the line");
  assert.equal(depositBowRefused("all", 1, true, { bow: false, deposit: true }), null, "ROOM_END_BOW=off: the room keeps none, the deposit neither");
  assert.deepEqual(depositBowRefused("all", 1, true), { why: "one bow is the End run's basic kit and stays carried", may: 0 }, "the default is the fix");
});

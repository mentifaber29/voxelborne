// Round endbow1 (docs/phases/endbow1.md): the pure halves. The bow in the End is free whatever the count of arrows (pinned: no
// change); at the End's portal and in the End no flint is kept from the arrows (earlyGear.ts bowPlan, endBowKnobs.everyFlint);
// the flint for the feathers left is made of the gravel carried there (endBow.ts gravelFlintPlan, endBowKnobs.gravelFlint). The
// kits are those of the runs' traces at the End's entry (read with tools/endbow1/endbow.py, a scratch tool not published).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { carriesBow } from "./archery";
import { bowLockReason, setEndRun } from "./bowLock";
import { canShoot } from "./crystalHand";
import { bowPlan, type GearView } from "./earlyGear";
import { END_ARROWS_STACK, endBowKnobs, flintCellRefusal, gravelFlintPlan, sticksWorth } from "./endBow";
import { END_GATE_ARROWS, endGateCheck } from "./endKit";

const BARE = { head: null, torso: null, legs: null, feet: null };
/**
 * endbow2 (docs/phases/endbow2.md) changed the flint's plan by default (to the gate's 32 arrows, a bow to make counted): this
 * round's cases are pinned on its own line, endbow2's two knobs off (endbow2.test.ts has them on).
 */
const ENDBOW1 = { everyFlint: true, gravelFlint: true, flintToGate: false, bowToMake: false };
const view = (carried: Record<string, number>, more: Partial<GearView> = {}): GearView => ({ worn: { ...BARE }, offHand: null, carried, tableNear: false, free: 10, dimension: "overworld", endRun: true, ...more });

function fakeBot(arrows: number, dimension: string, bow = true): Bot {
  const slots: Array<{ name: string; count: number } | null> = Array(46).fill(null);
  if (bow) slots[36] = { name: "bow", count: 1 };
  if (arrows > 0) slots[37] = { name: "arrow", count: arrows };
  return { inventory: { slots }, game: { dimension } } as unknown as Bot;
}

/** The kits the runs carried into the End with a bow (the trace's first state there). */
const Z18C = { bow: 1, arrow: 34, feather: 7, flint: 1, gravel: 16, stick: 1, birch_log: 3, crafting_table: 1, ender_eye: 2 };
const Z25A = { bow: 1, arrow: 35, feather: 2, flint: 1, stick: 3, oak_planks: 3, oak_log: 25, crafting_table: 1 };
const CM4GA = { bow: 1, arrow: 4, feather: 5, flint: 1, gravel: 16, stick: 1, oak_planks: 4, oak_log: 9, string: 4, crafting_table: 1, ender_eye: 4 };
const Z29C = { bow: 1, arrow: 2, feather: 19, gravel: 16, stick: 2, oak_planks: 3, oak_log: 2, string: 1, crafting_table: 1 };
const Z30A = { bow: 1, arrow: 12, feather: 18, gravel: 3, spruce_log: 9, crafting_table: 1 };
const Z27E = { bow: 1, arrow: 39, feather: 6, gravel: 12, crafting_table: 1 };
const Z13E = { bow: 1, arrow: 23, feather: 4, gravel: 16, stick: 2, flint_and_steel: 1, crafting_table: 1 };

test("endbow1 the bow in the End: free with any count of arrows in a run for the dragon (1, 2, 8, 31), locked outside it under 64; with no arrow or no bow the crystals go by hand", () => {
  for (const arrows of [1, 2, 8, 31, 63]) {
    const inEnd = fakeBot(arrows, "minecraft:the_end");
    setEndRun(inEnd, true);
    assert.equal(bowLockReason(inEnd), null, `${arrows} arrows in the End`);
    assert.equal(bowLockReason(inEnd, "end_crystal"), null);
    assert.equal(bowLockReason(inEnd, "ender_dragon"), null);
    assert.equal(carriesBow(inEnd), true);
    assert.equal(canShoot(inEnd), true);
    const outside = fakeBot(arrows, "minecraft:overworld");
    setEndRun(outside, true);
    assert.match(bowLockReason(outside) ?? "", /kept for the End/, `${arrows} arrows outside the End`);
    assert.equal(bowLockReason(outside, "ghast"), null, "13o: a ghast is free");
  }
  const none = fakeBot(0, "minecraft:the_end");
  setEndRun(none, true);
  assert.equal(canShoot(none), false, "no arrow: mc.shoot on a crystal breaks it by hand (shootOrSmash)");
  assert.equal(canShoot(fakeBot(18, "minecraft:the_end", false)), false, "z19a-s1's 18 arrows and no bow");
});

test("endbow1 the gate's thresholds are the owner's, unchanged: 32 arrows with a bow make the arrows' way, fewer do not, and fewer still let the bot in by the blocks", () => {
  assert.equal(END_GATE_ARROWS, 32);
  const kit = { iron_sword: 1, water_bucket: 1, cooked_beef: 12, bow: 1 };
  const pick = [{ name: "stone_pickaxe", left: 1, uses: 131 }];
  assert.equal(endGateCheck({ pickaxes: pick, carried: { ...kit, arrow: 32 }, arrows: 32, food: 20 }).ways.arrows, true);
  const few = endGateCheck({ pickaxes: pick, carried: { ...kit, arrow: 12, cobblestone: 192 }, arrows: 12, food: 20 });
  assert.deepEqual([few.ways.arrows, few.ways.blocks, few.missing], [false, true, []], "12 arrows and 192 blocks: in by the blocks, the 12 arrows shot there");
});

test("endbow1 everyFlint: at the End's portal and in the End no flint is kept from the arrows (z18c-s3, z25a, cm4ga-03: 4 arrows each); before, 13o's flint stays; off: the line", () => {
  // On the stronghold's leg (the overworld, the eyes carried): 13o's flint kept, as on the line.
  assert.equal(bowPlan(view(CM4GA)).plan, null, "cm4ga-03 on the leg: its one flint kept");
  assert.match(bowPlan(view(CM4GA)).why, /no feather and flint/);
  assert.equal(bowPlan(view({ ...CM4GA, flint: 2 })).plan?.arrows, 1, "of 2 flint one is kept");
  assert.equal(bowPlan(view({ ...CM4GA, flint: 2 }, { dimension: "the_nether" })).plan?.arrows, 1, "in the Nether too (a portal put out is lit with it)");
  // At the portal and in the End: every flint.
  for (const [name, kit, crafts] of [["z18c-s3", Z18C, 1], ["z25a", Z25A, 1], ["cm4ga-03", CM4GA, 1], ["cm4ga-03 with 2", { ...CM4GA, flint: 2 }, 2]] as const) {
    const at = bowPlan(view(kit, { atEndPortal: true }));
    assert.equal(at.plan?.arrows, crafts, `${name} at the portal: ${at.why}`);
    assert.equal(at.plan?.bow, false);
    assert.equal(bowPlan(view(kit, { dimension: "the_end" })).plan?.arrows, crafts, `${name} in the End`);
  }
  // A flint and steel carried: no flint was kept before either.
  assert.equal(bowPlan(view({ ...Z13E, flint: 2 })).plan?.arrows, 2);
  endBowKnobs.everyFlint = false;
  try {
    assert.equal(bowPlan(view(CM4GA, { atEndPortal: true })).plan, null, "END_EVERY_FLINT=off: kept at the portal");
    assert.equal(bowPlan(view(CM4GA, { dimension: "the_end" })).plan, null, "and in the End");
    assert.equal(bowPlan(view({ ...CM4GA, flint: 3 }, { atEndPortal: true })).plan?.arrows, 2);
  } finally {
    endBowKnobs.everyFlint = true;
  }
});

test("endbow1 no arrows without a bow to shoot them (18n), and no bow without its 3 string: the flint changes nothing there", () => {
  // z25c: 26 feathers, 5 flint, 9 arrows, no bow, no string.
  const z25c = { arrow: 9, feather: 26, flint: 5, gravel: 16, stick: 1, oak_log: 19, crafting_table: 1 };
  assert.equal(bowPlan(view(z25c, { atEndPortal: true })).plan, null);
  assert.match(bowPlan(view(z25c, { atEndPortal: true })).why, /0 of 3 string/);
  assert.deepEqual(gravelFlintPlan({ carried: z25c, free: 5 }, ENDBOW1), { want: 0, why: "no bow carried" });
  // z19a-s1 today (room1): 6 string and no bow at the portal: the bow and, with every flint, the arrows.
  const z19a = { arrow: 18, feather: 9, flint: 1, gravel: 16, stick: 34, string: 6, crafting_table: 1 };
  assert.deepEqual(bowPlan(view(z19a, { atEndPortal: true })).plan, { bow: true, arrows: 1, sticks: 0 });
});

test("endbow1 gravelFlint: the flint to make of the gravel carried at the portal, on the runs' kits: the feathers left, the gravel, the sticks' wood, a stack of arrows in all", () => {
  const plan = (carried: Record<string, number>, free = 5): number => gravelFlintPlan({ carried, free }, ENDBOW1).want;
  assert.equal(plan(Z29C), 16, "z29c: 19 feathers, 16 gravel, 2 arrows: all 16 gravel (a stack is 16 crafts)");
  assert.match(gravelFlintPlan({ carried: Z29C, free: 5 }, ENDBOW1).why, /^a bow, 2 arrows, 19 feathers, 0 flint and 16 gravel carried$/);
  assert.equal(plan(Z30A), 3, "z30a: 18 feathers, 3 gravel");
  assert.equal(plan(Z18C), 6, "z18c-s3: 7 feathers, its flint used: 6 more");
  assert.equal(plan(Z27E), 0, "z27e: 6 feathers and 12 gravel, but no stick and no wood (its logs were used up): none");
  assert.equal(plan({ ...Z27E, oak_log: 1 }), 6, "with a log: 6 feathers; 39 arrows are 7 crafts short of the stack");
  assert.equal(plan(CM4GA), 4, "cm4ga-03: 5 feathers, its flint used: 4 more");
  assert.equal(plan(Z13E), 2, "z13e-s5: 4 feathers, 2 sticks and no wood: 2");
  // Nothing to make.
  assert.equal(plan(Z25A), 0, "z25a: no gravel");
  assert.equal(plan({ ...Z29C, feather: 0 }), 0);
  assert.equal(plan({ ...Z29C, bow: 0 }), 0);
  assert.equal(plan({ ...Z29C, bow: 0, crossbow: 1 }), 0, "a crossbow: mc.shoot shoots the bow only");
  assert.match(gravelFlintPlan({ carried: { ...Z29C, arrow: 64 }, free: 5 }, ENDBOW1).why, /a stack/);
  assert.match(gravelFlintPlan({ carried: { bow: 1, feather: 5, gravel: 16 }, free: 5 }, ENDBOW1).why, /no stick and no wood/);
  assert.match(gravelFlintPlan({ carried: { ...Z29C, flint: 19 }, free: 5 }, ENDBOW1).why, /the flint carried \(19\) covers the 16 arrow crafts left/);
  assert.match(gravelFlintPlan({ carried: Z29C, free: 0 }, ENDBOW1).why, /no free slot/);
  assert.equal(plan({ ...Z29C, flint: 1 }, 0), 15, "a flint carried: its stack takes the new ones");
  // The caps: the stack of arrows, the sticks' wood.
  assert.equal(plan({ ...Z29C, arrow: 50 }), 4, "50 arrows: 4 crafts to the stack");
  assert.equal(END_ARROWS_STACK, 64);
  assert.equal(plan({ bow: 1, feather: 19, gravel: 16, stick: 3 }), 3, "3 sticks: 3 crafts");
  assert.equal(sticksWorth({ stick: 2, oak_planks: 3, oak_log: 2, stripped_oak_log: 4, crimson_stem: 1 }), 2 + 6 + 16 + 8);
  // The flint kept by 13o's rule counts as carried only with everyFlint on.
  assert.equal(gravelFlintPlan({ carried: CM4GA, free: 5 }, { everyFlint: false, gravelFlint: true }).want, 5, "END_EVERY_FLINT=off: its flint is not the arrows': 5 to make");
  assert.deepEqual(gravelFlintPlan({ carried: Z29C, free: 5 }, { everyFlint: true, gravelFlint: false }), { want: 0, why: "off" });
});

test("endbow1 the arrows of the flint made: the sticks' logs counted (16 crafts take 16 sticks: 2 logs, where one log's 8 sticks failed the craft)", () => {
  // z29c after the flint: 16 flint, 19 feathers, 2 sticks, 3 planks, 2 logs.
  const after = { ...Z29C, flint: 16, gravel: 0 };
  const made = bowPlan(view(after, { atEndPortal: true }));
  assert.deepEqual(made.plan, { bow: false, arrows: 16, sticks: 4, planksFrom: { log: "oak_log", planks: "oak_planks", logs: 2 } }, made.why);
  // One log is enough: the plan as it was.
  assert.deepEqual(bowPlan(view({ bow: 1, feather: 5, flint: 5, oak_log: 3, crafting_table: 1, flint_and_steel: 1 })).plan, { bow: false, arrows: 5, sticks: 2, planksFrom: { log: "oak_log", planks: "oak_planks" } });
  endBowKnobs.gravelFlint = false;
  try {
    assert.deepEqual(bowPlan(view(after, { atEndPortal: true })).plan?.planksFrom, { log: "oak_log", planks: "oak_planks" }, "END_GRAVEL_FLINT=off: one log, the line");
  } finally {
    endBowKnobs.gravelFlint = true;
  }
});

test("endbow1 where the gravel is set down: never beside lava, water, fire or a portal (the end portal's room), on any side or under them", () => {
  const world = new Map<string, string>();
  const nameAt = (x: number, y: number, z: number): string | undefined => world.get(`${x},${y},${z}`) ?? "stone_bricks";
  assert.equal(flintCellRefusal(nameAt, { x: 0, y: 64, z: 0 }), null);
  world.set("1,63,1", "lava");
  assert.match(flintCellRefusal(nameAt, { x: 0, y: 64, z: 0 }) ?? "", /^lava beside it/);
  assert.equal(flintCellRefusal(nameAt, { x: -1, y: 64, z: -1 }), null, "two off: fine");
  world.clear();
  world.set("0,64,1", "end_portal");
  assert.match(flintCellRefusal(nameAt, { x: 0, y: 64, z: 0 }) ?? "", /^end_portal beside it/);
  world.clear();
  world.set("0,63,0", "water");
  assert.match(flintCellRefusal(nameAt, { x: 0, y: 64, z: 0 }) ?? "", /^water beside it/);
  world.clear();
  world.set("0,65,0", "lava");
  assert.equal(flintCellRefusal(nameAt, { x: 0, y: 64, z: 0 }), null, "over it: placeNearby wants the cell above free anyway");
  // Near where the making began: 3 across, so the bot does not wander off drop by drop.
  const home = { x: 10.5, z: -3.5 };
  assert.equal(flintCellRefusal(nameAt, { x: 13, y: 64, z: -7 }, home), null);
  assert.match(flintCellRefusal(nameAt, { x: 14, y: 64, z: -4 }, home) ?? "", /^more than 3 from where the making began$/);
  assert.match(flintCellRefusal(nameAt, { x: 10, y: 65, z: -8 }, home) ?? "", /^more than 3/);
});

// Round iron1 (docs/phases/iron1.md), the owner's word of 2026-12-16 (ironReserve.ts has it verbatim): the first mining 4 more
// (ironBudget.ts firstMiningMore), the reserve topped up once before the lava search (ironTopUp.ts), no iron at the Nether's
// gate (ironReserve.ts ironGateOf). Each against the line (iron1Knobs off), on pc4-04's and pc4-06's inventories (2026-12-16,
// z1-complete-minecraft on 122b51a4; the trace's state records, worn counted).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { setEndRun } from "./bowLock";
import { noteProgram } from "./calls";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";
import { IRON1_MORE, IRON_RESERVE, armourToMake, firstMiningMore, iron1Knobs, ironReserveKnobs, ironWantFloor } from "./ironBudget";
import { TOP_UP_LEAST, TOP_UP_SECONDS, TOP_UP_TRIES, descentPastIron, fitSeconds, ironCarried, topUpBeforeLava, topUpPlan, topUpStateOf, type TopUpView } from "./ironTopUp";
import { kitRefusal, netherKitCheck, type KitView } from "./netherKit";
import { floorWords, withIronFloor, type StripMineResult } from "./stripMine";

function knobs<T>(on: boolean, run: () => T): T {
  const was = { ...iron1Knobs };
  Object.assign(iron1Knobs, { more: on, topUp: on, noGate: on });
  try {
    return run();
  } finally {
    Object.assign(iron1Knobs, was);
  }
}
const line = <T>(run: () => T): T => knobs(false, run);
const fix = <T>(run: () => T): T => knobs(true, run);

/** pc4-06 at 13.1 min, its first mc.stripMine ("iron: 26 asked; on till 46 raw iron are carried"): no iron of any kind. */
const FIRST_06: Record<string, number> = { stone_pickaxe: 3, wooden_pickaxe: 1, stone_sword: 1 };
/** pc4-04 at 23.6 min, its first mc.stripMine (want 46 on the line), 3 raw iron carried. */
const FIRST_04: Record<string, number> = { stone_sword: 1, raw_iron: 3, stone_pickaxe: 1, wooden_pickaxe: 1 };
const SET = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1 };
/** pc4-06 at 58.9 min, its lava search's first call (mc.digDown(-54)): the kit made, 3 ingots. */
const LAVA_06: Record<string, number> = { ...SET, flint_and_steel: 1, shield: 3, oak_boat: 1, iron_ingot: 3, iron_pickaxe: 1, water_bucket: 1, iron_sword: 1 };
/** pc4-04 at 55.8 min, its lava search's first call (mc.digDown(-54)): the kit made but 2 shields, 7 ingots. */
const LAVA_04: Record<string, number> = { ...SET, iron_ingot: 7, water_bucket: 1, stone_sword: 1, bucket: 1, iron_pickaxe: 1, flint_and_steel: 1, stone_pickaxe: 1, iron_sword: 1, shield: 1 };

const WORN: KitView["worn"] = { head: "iron_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" };
/** pc4-06 at 88.8 min, its cast portal lit at 86.6 (y -54): 0 ingots, 2 raw iron; held at the gate on the line. */
const WAY_IN_06: KitView = {
  worn: WORN,
  items: {
    ...SET, cooked_mutton: 10, birch_log: 21, stick: 2, coal: 11, white_wool: 1, light_gray_wool: 1, feather: 18, iron_sword: 1, cooked_beef: 18, shield: 3, cooked_porkchop: 5,
    gravel: 16, cobbled_deepslate: 114, oak_boat: 1, tuff: 26, oak_door: 3, black_wool: 1, raw_iron: 2, furnace: 1, stone_pickaxe: 2, cobblestone: 173, water_bucket: 1,
    flint_and_steel: 1, crafting_table: 1, flint: 1, cooked_chicken: 14
  }
};
/** pc4-04 at 85.3 min, its cast portal lit at 85.2 (y -55): 0 ingots; held at the gate on the line. */
const WAY_IN_04: KitView = {
  worn: WORN,
  items: {
    ...SET, feather: 9, birch_planks: 20, shield: 5, coal: 19, cobbled_deepslate: 9, gray_wool: 1, birch_door: 3, leather: 4, iron_sword: 1, brown_wool: 1, flint: 2, leather_helmet: 1,
    stone_pickaxe: 1, cooked_beef: 20, birch_boat: 3, cooked_porkchop: 11, white_wool: 2, flint_and_steel: 1, rotten_flesh: 3, smoker: 1, arrow: 2, cobblestone: 180, water_bucket: 1,
    iron_pickaxe: 1, cooked_chicken: 6, cooked_mutton: 9
  }
};

test("iron1 the knobs' defaults: all three on, 4 more, the reserve 10 as before", () => {
  assert.deepEqual(iron1Knobs, { more: true, topUp: true, noGate: true });
  assert.equal(IRON1_MORE, 4);
  assert.equal(IRON_RESERVE, 10);
  assert.equal(ironReserveKnobs.sword, true);
});

test("iron1 the first mining: pc4-06's and pc4-04's 46 raw iron on the line (kit 34, sword 2, reserve 10), 50 with the fix", () => {
  for (const first of [FIRST_06, FIRST_04]) {
    assert.equal(line(() => ironWantFloor(first)), 46);
    assert.equal(fix(() => ironWantFloor(first)), 50);
    assert.deepEqual(line(() => withIronFloor({ iron: 26 }, first)), { iron: 46 });
    assert.deepEqual(fix(() => withIronFloor({ iron: 26 }, first)), { iron: 50 });
  }
  // The words of the strip mine's note add up to the number.
  assert.equal(fix(() => floorWords(FIRST_06)), "the kit's iron still to make, 4 more at this first mining and the 10 ingots kept for new pickaxes and a sword, less the ingots carried");
  assert.equal(line(() => floorWords(FIRST_06)), "the kit's iron still to make and the 10 ingots kept for new pickaxes and a sword, less the ingots carried");
});

test("iron1 'first' is the set's armour still to make: the later minings as before; a death that took it makes the next one first again", () => {
  assert.equal(armourToMake(FIRST_06), true);
  assert.equal(armourToMake(LAVA_06), false);
  assert.equal(armourToMake({ ...SET, iron_boots: 0 }), true, "one piece short");
  assert.equal(armourToMake({ ...SET, iron_helmet: 0, diamond_helmet: 1 }), false, "diamond counts as iron does (kitNeeds)");
  assert.equal(armourToMake({ ...SET, iron_helmet: 0, golden_helmet: 1 }), true, "a golden helmet is not the set's");
  // After the kit (pc4-06 at 58.9: 3 ingots; pc4-04 at 55.8: 7 ingots and one shield of 3) the floor is the line's.
  assert.equal(fix(() => firstMiningMore(LAVA_06)), 0);
  assert.equal(fix(() => ironWantFloor(LAVA_06)), 7);
  assert.equal(line(() => ironWantFloor(LAVA_06)), 7);
  assert.equal(fix(() => ironWantFloor(LAVA_04)), 5, "the 2 shields' iron to make and the reserve's 3 short");
  assert.equal(fix(() => floorWords(LAVA_06)), "the kit's iron still to make and the 10 ingots kept for new pickaxes and a sword, less the ingots carried");
  // The armour made and ingots carried: the floor counts them off, the 4 too (a part of the kit made, 20 ingots carried).
  assert.equal(fix(() => ironWantFloor({ ...FIRST_06, iron_helmet: 1, iron_chestplate: 1, iron_ingot: 20 })), 50 - 13 - 20);
  assert.equal(fix(() => ironWantFloor({ ...FIRST_06, iron_ingot: 60 })), 0);
});

const view = (inventory: Record<string, number>, over: Partial<TopUpView> = {}): TopUpView => ({
  dimension: "overworld",
  inventory,
  netherEntered: false,
  endRun: true,
  programLeftMs: 360_000,
  state: { done: false, starts: 0 },
  ...over
});

test("iron1 the top-up's plan: pc4-06's 3 ingots and pc4-04's 7 at their lava search: the rest of the 10 mined first; the line none", () => {
  assert.deepEqual(fix(() => topUpPlan(view(LAVA_06))), { want: 7, seconds: 300, carried: 3, reserve: 10, last: false });
  assert.deepEqual(fix(() => topUpPlan(view(LAVA_04, { programLeftMs: 600_000 }))), { want: 3, seconds: 300, carried: 7, reserve: 10, last: false });
  assert.deepEqual(line(() => topUpPlan(view(LAVA_06))), { skip: "off", mark: false });
  // Raw iron counts toward the 10 (the body smelts it); the want asks only the ingots' shortfall: the strip mine counts the raw.
  assert.deepEqual(fix(() => topUpPlan(view({ ...LAVA_06, raw_iron: 4 }))), { want: 7, seconds: 300, carried: 7, reserve: 10, last: false });
  assert.equal(ironCarried({ iron_ingot: 2, raw_iron: 3, iron_ore: 1, deepslate_iron_ore: 1 }), 7);
});

test("iron1 the top-up's plan: once ('straight through'), only before the first way into the Nether, only after the first mining", () => {
  fix(() => {
    assert.deepEqual(topUpPlan(view({ ...LAVA_06, iron_ingot: 10 })), { skip: "10 iron carried, the reserve's 10 in hand", mark: true });
    assert.deepEqual(topUpPlan(view({ ...LAVA_06, iron_ingot: 6, raw_iron: 4 })), { skip: "10 iron carried, the reserve's 10 in hand", mark: true });
    assert.deepEqual(topUpPlan(view(LAVA_06, { state: { done: true, starts: 1 } })), { skip: "checked before in this run", mark: false });
    assert.deepEqual(topUpPlan(view(LAVA_06, { netherEntered: true })), { skip: "after the first way into the Nether", mark: true });
    assert.deepEqual(topUpPlan(view(LAVA_06, { dimension: "the_nether" })), { skip: "in the_nether", mark: false });
    assert.equal((topUpPlan(view(FIRST_06)) as { mark: boolean }).mark, false, "the set to make: the first mining's floor mines the reserve, no mark");
    assert.equal((topUpPlan(view(LAVA_06, { state: { done: false, starts: TOP_UP_TRIES - 1 } })) as { last: boolean }).last, true, "the last start");
  });
});

test("iron1 the top-up's time: what the program left less the call's minute, at most 300 s; under 120 s to give it waits for the next call", () => {
  fix(() => {
    assert.equal((topUpPlan(view(LAVA_06, { programLeftMs: null })) as { seconds: number }).seconds, TOP_UP_SECONDS);
    assert.equal((topUpPlan(view(LAVA_06, { programLeftMs: 240_000 })) as { seconds: number }).seconds, 180);
    assert.deepEqual(topUpPlan(view(LAVA_06, { programLeftMs: 120_000 })), { skip: `60 s of the program's time to give it, ${TOP_UP_LEAST} wanted`, mark: false });
  });
  // The call after it: its seconds within the program's time left less 15.
  assert.equal(fitSeconds(undefined, 480, 300_000), 285, "mc.castPortal's 480 by default");
  assert.equal(fitSeconds(200, 480, 300_000), 200, "fits: as asked");
  assert.equal(fitSeconds(undefined, 300, null), undefined, "no time noted: as asked");
  assert.equal(fitSeconds(undefined, 300, 10_000), 20, "at least 20");
});

test("iron1 the entries: a stair down past the iron's band in the overworld (the packs' mc.digDown(-54)); none above it, none in the Nether", () => {
  assert.equal(descentPastIron("overworld", -54), true);
  assert.equal(descentPastIron("overworld", -25), true);
  assert.equal(descentPastIron("overworld", -24), false);
  assert.equal(descentPastIron("overworld", 16), false);
  assert.equal(descentPastIron("the_nether", -54), false);
  assert.equal(descentPastIron("overworld", "-54"), false);
});

test("iron1 no iron at the Nether's gate: pc4-06 (2 raw, 0 ingots) and pc4-04 (0 ingots) held on the line, in with the fix; the rest of the gate stays", () => {
  for (const way of [WAY_IN_06, WAY_IN_04]) {
    const held = line(() => netherKitCheck(way));
    assert.deepEqual(held.missing, ["no iron ingots for new pickaxes and a sword"]);
    assert.equal(held.iron.short, 10);
    assert.match(line(() => kitRefusal(held)), /no iron ingots for new pickaxes and a sword/);
    const check = fix(() => netherKitCheck(way));
    assert.deepEqual(check.missing, [], "in with what is left");
    assert.deepEqual(check.iron, { carried: 0, short: 0 });
    assert.equal(check.make.some((m) => /iron ingots/.test(m)), false, "no words of iron");
  }
  // The rest of the gate as before: no shield, no boat, no food.
  const bare = fix(() => netherKitCheck({ worn: WORN, items: { ...WAY_IN_06.items, shield: 0, oak_boat: 0 } }));
  assert.equal(bare.missing.length, 2, bare.missing.join("; "));
  assert.equal(bare.missing.some((m) => /iron/.test(m)), false);
});

/** A bot enough for topUpBeforeLava: its inventory's slots, its dimension, events; iron1b: in an End run unless said. */
function fakeBot(items: Record<string, number>, dimension = "overworld", endRun = true): Bot & EventEmitter {
  const bot = new EventEmitter() as unknown as Bot & EventEmitter & { inventory: { slots: unknown[] }; game: { dimension: string } };
  const slots: unknown[] = new Array(9).fill(null);
  for (const [name, count] of Object.entries(items)) if (count > 0) slots.push({ name, count });
  bot.inventory = { slots } as never;
  bot.game = { dimension } as never;
  setEndRun(bot, endRun);
  return bot;
}
const strip = (stoppedBecause: string): StripMineResult => ({ stoppedBecause } as StripMineResult);

test("iron1 the top-up acts once: it mines the shortfall, says so as the reflex event iron_reserve, and is not asked again", async () => {
  await knobs(true, async () => {
    const bot = fakeBot(LAVA_06);
    const events: Array<{ type: string; name?: string; detail?: string }> = [];
    const trail: string[] = [];
    bot.on("strip_mine", (l: string) => trail.push(l));
    const ctx = { bot, signal: new AbortController().signal, report: (e: never) => events.push(e) } as unknown as ActionContext;
    const asked: unknown[] = [];
    const mine = async (o: unknown): Promise<StripMineResult> => {
      asked.push(o);
      (bot.inventory.slots as unknown[]).push({ name: "raw_iron", count: 8 });
      return strip("wanted: 8 raw iron carried");
    };
    // 400 s left: the top-up gets its 300 whatever the ms the test takes (360 s would give 299 under load).
    noteProgram(bot, "await mc.digDown(-54)", Date.now() + 400_000);
    const done = await topUpBeforeLava(ctx, "mc.digDown", mine);
    assert.ok(done);
    assert.deepEqual(asked, [{ want: { iron: 7 }, maxSeconds: 300 }]);
    assert.equal(done.before, 3);
    assert.equal(done.after, 11);
    assert.equal(events.length, 1);
    assert.equal(events[0].type, "reflex");
    assert.equal(events[0].name, "iron_reserve");
    assert.match(events[0].detail ?? "", /^before the lava search \(mc\.digDown\), once in the run: 3 iron carried .* 11 carried now .* not asked for again in this run\.$/);
    assert.equal(topUpStateOf(bot).done, true);
    // A second lava call: nothing mined, nothing said.
    assert.equal(await topUpBeforeLava(ctx, "mc.castPortal", mine), null);
    assert.equal(asked.length, 1);
    assert.equal(events.length, 1);
    assert.ok(trail.some((l) => /^iron1: before the lava search \(mc\.digDown\): 3 of the reserve's 10/.test(l)));
    noteProgram(bot, null);
  });
});

test("iron1 the top-up cut from outside is no try: the next lava call goes on with it; a failed strip mine is the answer", async () => {
  await knobs(true, async () => {
    const bot = fakeBot(LAVA_06);
    const abort = new AbortController();
    const ctx = { bot, signal: abort.signal } as unknown as ActionContext;
    const cut = async (): Promise<StripMineResult> => {
      abort.abort();
      throw new ActionError("aborted", "the program was interrupted: reflex defend");
    };
    await assert.rejects(topUpBeforeLava(ctx, "mc.stripMine", cut), /interrupted/);
    assert.deepEqual(topUpStateOf(bot), { done: false, starts: 1 });
    const ctx2 = { bot, signal: new AbortController().signal } as unknown as ActionContext;
    const fails = async (): Promise<StripMineResult> => {
      throw new ActionError("unreachable", "no way down");
    };
    const done = await topUpBeforeLava(ctx2, "mc.stripMine", fails);
    assert.ok(done);
    assert.match(done.stopped, /^the strip mine failed: no way down/);
    assert.equal(topUpStateOf(bot).done, true, "straight through: tried, never again");
    // The line: nothing at all.
    const lineBot = fakeBot(LAVA_06);
    assert.equal(await knobs(false, () => topUpBeforeLava({ bot: lineBot, signal: new AbortController().signal } as unknown as ActionContext, "mc.castPortal", fails)), null);
    assert.equal(topUpStateOf(lineBot).done, false);
  });
});

test("iron1 the top-up after the first way into the Nether: none, marked (the bot seen in the Nether)", async () => {
  await knobs(true, async () => {
    const bot = fakeBot(LAVA_06, "the_nether");
    const ctx = { bot, signal: new AbortController().signal } as unknown as ActionContext;
    const never = async (): Promise<StripMineResult> => assert.fail("not mined");
    assert.equal(await topUpBeforeLava(ctx, "mc.castPortal", never), null, "in the Nether: not asked");
    (bot as unknown as { game: { dimension: string } }).game.dimension = "overworld";
    assert.equal(await topUpBeforeLava(ctx, "mc.castPortal", never), null, "back in the overworld after the Nether");
    assert.equal(topUpStateOf(bot).done, true);
  });
});

// iron1b, the owner's word of 2026-12-16 (translated): "the top-up before the lava search applies only in End runs; there it
// stays exactly as built; in ordinary tasks (npm run agent) there is never a top-up".
test("iron1b no End run: no top-up with 3 ingots at any of the four entries, nothing marked; an End run set later still gets its one", async () => {
  await knobs(true, async () => {
    assert.deepEqual(topUpPlan(view(LAVA_06, { endRun: false })), { skip: "not an End run", mark: false });
    assert.deepEqual(topUpPlan(view(LAVA_04, { endRun: false, programLeftMs: 600_000 })), { skip: "not an End run", mark: false });
    const bot = fakeBot(LAVA_06, "overworld", false);
    const trail: string[] = [];
    bot.on("strip_mine", (l: string) => trail.push(l));
    const events: unknown[] = [];
    const ctx = { bot, signal: new AbortController().signal, report: (e: unknown) => events.push(e) } as unknown as ActionContext;
    let mined = 0;
    const mine = async (): Promise<StripMineResult> => {
      mined++;
      (bot.inventory.slots as unknown[]).push({ name: "raw_iron", count: 7 });
      return strip("wanted: 7 raw iron carried");
    };
    noteProgram(bot, "await mc.castPortal()", Date.now() + 600_000);
    // The four entries as api.ts names them (mc.stripMine and mc.exploreCave with lava wanted, mc.digDown below y -24).
    for (const entry of ["mc.castPortal", "mc.stripMine", "mc.exploreCave", "mc.digDown"]) assert.equal(await topUpBeforeLava(ctx, entry, mine), null, entry);
    assert.equal(mined, 0);
    assert.equal(events.length, 0);
    assert.deepEqual(topUpStateOf(bot), { done: false, starts: 0 });
    assert.deepEqual(trail, [], "nothing in the trace either");
    // The End run set later (the brain at a task's start): the one top-up, as built.
    setEndRun(bot, true);
    const done = await topUpBeforeLava(ctx, "mc.digDown", mine);
    assert.ok(done);
    assert.equal(mined, 1);
    assert.equal(done.after, 10);
    assert.equal(topUpStateOf(bot).done, true);
    noteProgram(bot, null);
  });
});

test("iron1b in an End run the plan is as built: pc4-06's 3 ingots mine 7 first", () => {
  assert.deepEqual(fix(() => topUpPlan(view(LAVA_06, { endRun: true }))), { want: 7, seconds: 300, carried: 3, reserve: 10, last: false });
});

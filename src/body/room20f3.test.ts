// Round 20f3 (docs/phases/20f3.md): the owner's word of 2026-12-04 on 20f2's questions 52 to 55 ("Yes, adopt all the
// recommendations as they are"), the pure decisions and makeRoom on a stand-in bot:
// - 52 (legLogs.ts legLogsKnobs.everywhere): some wood (4 logs' worth) in the overworld in every task once the stone pickaxe
//   stands (stonePickaxeStood: a pickaxe of stone or better carried once, kept), not only in the End run;
// - 53 (makeRoom.ts makeRoomKnobs.endEyes, roomChoice.ts END_RUN_EYE_KEEPS): in the End run no eye of ender or ender pearl thrown
//   for room, whatever the model names, as the rods and the powder;
// - 54 (makeRoom.ts makeRoomKnobs.endBlocks, plainKeptOf): the body's own throw keeps the End's 192 plain blocks from the
//   stronghold on (junk.ts endBlocksKept, 20g2's mark: the junk reflex's own test) with no way of arrows, 32 before;
// - 55 (legLogs.ts legLogsKnobs.stems, judgeEndStems): crimson and warped stems are the End run's wood: counted wherever the End run
//   counts wood (they were), and taken in the End run's Nether for the 4 logs' worth; boats still of overworld wood only.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { forgetStrongholdOn, noteStrongholdOn, setEndRun } from "./bowLock";
import { Mutex, type ActionContext } from "./context";
import { descentKitCheck } from "./descentKit";
import { junkEndKnobs, junkKeepKnobs, keepBlocksOf } from "./junk";
import { LEG_LOGS, forgetStonePickaxeStood, judgeEndStems, judgeLegLogs, legLogsKnobs, logsWorth, noteStonePickaxeStood, stonePickaxeIn, stonePickaxeStood, type LegLogsWatch } from "./legLogs";
import { forgetRoom, makeRoom, makeRoomKnobs, plainKeptOf, roomKeeps } from "./makeRoom";
import { END_RUN_EYE_KEEPS, END_RUN_KEEPS, PLAIN_KEPT, PLAIN_KEPT_END, leastNeeded, roomKitKnobs, setRoomAdvisor, throwOrder, type RoomAdvisor, type RoomRequest } from "./roomChoice";
import { tableWood } from "./tableKit";
import { pickaxeWood, woodReserve } from "./woodReserve";

// room1 (roomChoice.ts roomKitKnobs, bowKit.ts bowKitKnobs; room1b: junk.ts junkKeepKnobs): this file pins 20f3's rules (the End's 192 against the kit's 32) on its own inventories (real ones among them, with
// bones, spider eyes and leaf litter in them), so room1's 192, its junk first are at their line here; room1.test.ts measures them on
// the same inventories.
roomKitKnobs.plain = false;
roomKitKnobs.junkFirst = false;
junkKeepKnobs.room1b = false;

interface FakeItem {
  name: string;
  count: number;
  slot: number;
  type: number;
  stackSize: number;
}

function fakeBot(items: Array<[string, number]>, dimension = "minecraft:overworld"): { bot: Bot; tossed: string[] } {
  const slots: Array<FakeItem | null> = new Array(46).fill(null);
  items.forEach(([name, count], i) => (slots[9 + i] = { name, count, slot: 9 + i, type: 1000 + i, stackSize: /shield|pickaxe|sword|bow|bucket|boat|helmet/.test(name) ? 1 : 64 }));
  const tossed: string[] = [];
  const bot = Object.assign(new EventEmitter(), {
    entity: { position: new Vec3(0.5, 64, 0.5), onGround: true, metadata: [], yaw: 0 },
    entities: {},
    players: {},
    health: 20,
    food: 20,
    game: { dimension },
    usingHeldItem: false,
    inventory: { inventoryStart: 9, inventoryEnd: 45, slots, items: () => slots.slice(9, 45).filter((s): s is FakeItem => !!s) },
    blockAt: (p: Vec3) => ({ name: p.y < 64 ? "sand" : "air", boundingBox: p.y < 64 ? "block" : "empty", position: p }),
    look: async () => undefined,
    deactivateItem: () => undefined,
    tossStack: async (item: FakeItem) => {
      tossed.push(`${item.name} ${item.count}`);
      slots[item.slot] = null;
    },
    toss: async (type: number, _meta: unknown, count: number) => {
      const item = slots.find((s) => s?.type === type);
      if (!item) return;
      tossed.push(`${item.name} ${count} of ${item.count}`);
      item.count -= count;
      if (item.count <= 0) slots[item.slot] = null;
    },
    world: { raycast: () => null }
  });
  return { bot: bot as unknown as Bot, tossed };
}

function ctxOf(bot: Bot, events: string[] = []): ActionContext {
  return { bot, signal: new AbortController().signal, hand: new Mutex(), activity: { fighting: false }, report: (e) => events.push(e.type === "reflex" ? `${e.name}: ${e.detail}` : e.type) };
}

function stub(answer: { items: Array<{ item: string; count: number }>; reason: string } | null, seen: RoomRequest[] = []): RoomAdvisor {
  return {
    advise: async (request) => {
      seen.push(request);
      return { answer, ms: 900, inputTokens: 2000, outputTokens: 80, ...(answer ? {} : { error: "503 from the provider" }) };
    }
  };
}

test("20f3 the knobs: all on (the fix); the line is each off", () => {
  assert.deepEqual([legLogsKnobs.everywhere, legLogsKnobs.stems, makeRoomKnobs.endEyes, makeRoomKnobs.endBlocks], [true, true, true, true]);
  assert.deepEqual([PLAIN_KEPT, PLAIN_KEPT_END], [32, 192]);
});

// ---- 52: some wood everywhere in the overworld once the stone pickaxe stands -------------------------------------------------

/** A fresh start after the early gear's two stone pickaxes (7p): the first log cut for their sticks, 2 planks left, no log. */
const FRESH: Record<string, number> = { crafting_table: 1, wooden_pickaxe: 1, stone_pickaxe: 2, stone_sword: 1, oak_planks: 2, cobblestone: 8, cooked_beef: 6 };

const watch = (over: Partial<LegLogsWatch> = {}): LegLogsWatch => ({
  endRun: false,
  dimension: "overworld",
  carried: FRESH,
  busy: false,
  calls: [],
  ownWood: false,
  free: true,
  fighting: false,
  now: 0,
  cutQuietUntil: 0,
  unsafe: () => null,
  trunk: () => ({ at: { x: 13422, y: 68, z: 17938 }, name: "acacia_log", distance: 8.6 }),
  ...over
});

test("20f3 (52) outside the End run: some wood once the stone pickaxe stands; before it, with the knob off, or with 4 logs' worth carried, none; the End run as 20f2 had it", () => {
  const call = judgeLegLogs(watch({ everywhere: true, stoneStood: true }));
  assert.equal(call?.want, LEG_LOGS);
  assert.equal(call?.cut, false);
  assert.equal(call?.why, "in the overworld with 0 logs' worth of wood (4 wanted always once a stone pickaxe was made: a table, sticks, a pickaxe): acacia_log in sight at (13422, 68, 17938), 9 blocks away");
  assert.equal(call?.forWhat, "some wood always carried (a table, sticks, a pickaxe)");
  assert.equal(judgeLegLogs(watch({ everywhere: true, stoneStood: false })), null, "before the stone pickaxe: the early wood gathering's");
  assert.equal(judgeLegLogs(watch({ everywhere: false, stoneStood: true })), null, "the line (LEG_LOGS_EVERYWHERE=off): the End run only");
  assert.equal(judgeLegLogs(watch({ everywhere: true, stoneStood: true, carried: { ...FRESH, oak_log: 3, oak_planks: 6 } })), null, "4 logs' worth carried (3 logs and 6 planks)");
  assert.equal(judgeLegLogs(watch({ everywhere: true, stoneStood: true, carried: { ...FRESH, oak_log: 3 } }))?.want, 1);
  assert.equal(judgeLegLogs(watch({ everywhere: true, stoneStood: true, dimension: "the_nether" })), null, "the overworld's trees only");
  assert.equal(judgeLegLogs(watch({ everywhere: true, stoneStood: true, busy: true, calls: ["goTo"] }))?.cut, true, "a walk cut as 14d's");
  assert.equal(judgeLegLogs(watch({ everywhere: true, stoneStood: true, busy: true, calls: ["collect"] })), null, "never the model's collect");
  // The End run: 20f2's any stage (anyStage), unchanged by the stone pickaxe's stage.
  const end = judgeLegLogs(watch({ endRun: true, anyStage: true, everywhere: true, stoneStood: false, carried: { stick: 1 } }));
  assert.match(end?.why ?? "", /^in the End run with 0 logs' worth of wood \(4 wanted always: a table, sticks, a pickaxe, arrows\)/);
  assert.equal(judgeLegLogs(watch({ endRun: true, anyStage: false, everywhere: true, stoneStood: true, carried: { stick: 1 } })), null, "the End run's own knob (20f2's line) is not overridden");
});

test("20f3 (52) the stone pickaxe's stage: a pickaxe of stone or better carried once, kept after it breaks; wooden and golden ones do not count", () => {
  assert.deepEqual(["wooden_pickaxe", "golden_pickaxe", "stone_pickaxe", "copper_pickaxe", "iron_pickaxe", "diamond_pickaxe", "netherite_pickaxe", "stone_sword"].map((n) => stonePickaxeIn({ [n]: 1 })), [false, false, true, true, true, true, true, false]);
  const { bot } = fakeBot([["wooden_pickaxe", 1], ["oak_log", 1], ["cobblestone", 14]]);
  assert.equal(stonePickaxeStood(bot), false, "a fresh start: the wooden pickaxe only");
  const slots = bot.inventory.slots as unknown as Array<FakeItem | null>;
  slots[20] = { name: "stone_pickaxe", count: 1, slot: 20, type: 2000, stackSize: 1 };
  assert.equal(stonePickaxeStood(bot), true, "the first stone pickaxe marks it");
  slots[20] = null;
  assert.equal(stonePickaxeStood(bot), true, "broken or thrown: the stage stays");
  forgetStonePickaxeStood(bot);
  assert.equal(stonePickaxeStood(bot), false);
  noteStonePickaxeStood(bot);
  assert.equal(stonePickaxeStood(bot), true, "the drills' preset");
});

// ---- 53: the End run's eyes and pearls never thrown for room ------------------------------------------------------------------

/** z20d-s5 at 383.85 min (craftRoom20f2.itest.ts Z20D_384's carried stacks, the worn apart): 14 eyes, 3 pearls, 1 rod, 3 powder. */
const Z20D_384: Array<[string, number]> = [
  ["coal", 14], ["blaze_powder", 3], ["nether_bricks", 2], ["acacia_planks", 14], ["shield", 1], ["feather", 25], ["brown_wool", 2], ["furnace", 1], ["arrow", 19],
  ["string", 5], ["blaze_rod", 1], ["iron_ingot", 1], ["bone", 5], ["blackstone", 5], ["oak_log", 2], ["rotten_flesh", 4], ["flint", 1], ["stick", 1], ["wheat_seeds", 2],
  ["cooked_beef", 1], ["soul_sand", 9], ["gold_ingot", 1], ["water_bucket", 1], ["ender_eye", 14], ["gold_nugget", 8], ["cooked_porkchop", 16], ["iron_helmet", 1],
  ["warped_roots", 3], ["stone_pickaxe", 1], ["ender_pearl", 3], ["netherrack", 64], ["netherrack", 64], ["cooked_chicken", 1], ["cooked_mutton", 7], ["oak_boat", 1], ["stone_sword", 1]
];
const EYES_ANSWER = { items: [{ item: "ender_eye", count: 2 }, { item: "ender_pearl", count: 3 }, { item: "rotten_flesh", count: 4 }], reason: "12 eyes are enough for the portal; the pearls are spare" };

test("20f3 (53) the End run: the room's throw never takes an eye of ender or an ender pearl, whatever the model names; outside it, or with the knob off, the line's", async () => {
  assert.deepEqual([...END_RUN_EYE_KEEPS], ["ender_eye", "ender_pearl"]);
  const order = throwOrder(EYES_ANSWER, Z20D_384.map(([name, count], i) => ({ slot: 9 + i, name, count })), new Set([...END_RUN_KEEPS, ...END_RUN_EYE_KEEPS]));
  assert.deepEqual(order.tosses.map((t) => `${t.item} ${t.count}`), ["rotten_flesh 4"]);
  assert.deepEqual(order.kept, ["ender_eye (never thrown in the End run)", "ender_pearl (never thrown in the End run)"]);
  for (const [endRun, eyes, thrown] of [
    [true, true, ["rotten_flesh 4"]],
    [false, true, ["ender_eye 2 of 14", "ender_pearl 3", "rotten_flesh 4"]],
    [true, false, ["ender_eye 2 of 14", "ender_pearl 3", "rotten_flesh 4"]]
  ] as const) {
    makeRoomKnobs.endEyes = eyes;
    try {
      const { bot, tossed } = fakeBot(Z20D_384);
      forgetRoom(bot);
      setEndRun(bot, endRun);
      const events: string[] = [];
      setRoomAdvisor(bot, stub(EYES_ANSWER));
      await makeRoom(ctxOf(bot, events), { asking: "between programs" });
      assert.deepEqual(tossed, [...thrown], `End run ${endRun}, knob ${eyes}`);
      if (endRun && eyes) assert.match(events.join("\n"), /kept by the body: ender_eye \(never thrown in the End run\), ender_pearl \(never thrown in the End run\)/);
      // The rods and the powder stay 20f2's whatever this knob.
      if (endRun) assert.ok(roomKeeps(bot).has("blaze_rod") && roomKeeps(bot).has("blaze_powder"));
      setRoomAdvisor(bot, null);
      setEndRun(bot, false);
    } finally {
      makeRoomKnobs.endEyes = true;
    }
  }
  // Eyes and pearls named alone for a craft's room (net): nothing thrown by the model's word, then the body's own throw (spoil first).
  const { bot, tossed } = fakeBot(Z20D_384);
  forgetRoom(bot);
  setEndRun(bot, true);
  setRoomAdvisor(bot, stub({ items: [{ item: "ender_pearl", count: 3 }], reason: "pearls are spare" }));
  await makeRoom(ctxOf(bot), { wanted: ["ender_eye"], net: true });
  assert.deepEqual(tossed, ["warped_roots 3"]);
  setRoomAdvisor(bot, null);
  setEndRun(bot, false);
});

// ---- 54: the body's own throw keeps 192 from the stronghold on --------------------------------------------------------------

/** 36 stacks: the End's 192 cobblestone in 3, three stone pickaxes (one beyond the kit's two), no spoil, 20 arrows and no bow. */
const BLOCKS_FULL: Array<[string, number]> = [
  ["cobblestone", 64], ["cobblestone", 64], ["cobblestone", 64], ["stone_pickaxe", 1], ["stone_pickaxe", 1], ["stone_pickaxe", 1], ["iron_sword", 1], ["shield", 1],
  ["water_bucket", 1], ["arrow", 20], ["ender_eye", 12], ["ender_pearl", 3], ["cooked_beef", 16], ["cooked_porkchop", 12], ["bread", 8], ["oak_log", 8], ["oak_planks", 8],
  ["crafting_table", 1], ["furnace", 1], ["coal", 16], ["iron_ingot", 6], ["gold_ingot", 2], ["golden_helmet", 1], ["torch", 12], ["feather", 10], ["string", 2],
  ["flint", 3], ["oak_door", 3], ["white_wool", 3], ["flint_and_steel", 1], ["bone", 4], ["leather", 2], ["oak_boat", 1], ["raw_iron", 4], ["cooked_chicken", 3], ["apple", 2]
];

test("20f3 (54) leastNeeded with the End's 192: plain blocks within them kept after a tool beyond the kit; with 32, a stack of them first", () => {
  const stacks = BLOCKS_FULL.map(([name, count], i) => ({ slot: 9 + i, name, count }));
  assert.equal(stacks.length, 36);
  assert.deepEqual(leastNeeded(stacks), { slot: 9, name: "cobblestone", count: 64, why: "plain blocks beyond the kit's 32 (192 carried)" });
  assert.deepEqual(leastNeeded(stacks, PLAIN_KEPT_END), { slot: 14, name: "stone_pickaxe", count: 1, why: "a pickaxe beyond the kit's 2" });
  assert.deepEqual(leastNeeded([...stacks, { slot: 45, name: "netherrack", count: 30 }], PLAIN_KEPT_END)?.why, "plain blocks beyond the End's 192 (222 carried)");
  assert.deepEqual(leastNeeded([{ slot: 9, name: "cobblestone", count: 64 }, { slot: 10, name: "cooked_beef", count: 3 }], PLAIN_KEPT_END)?.why, "plain blocks (64 carried, under the End's 192)", "nothing else: the last resort as 10l's");
});

test("20f3 (54) the body's throw after the model's failure: 32 kept before the stronghold, 192 from it on (the junk's own test); with the way of arrows, out of the End run, or the knob off, 32", async () => {
  const run = async (o: { endRun: boolean; mark: boolean; items?: Array<[string, number]> }): Promise<{ tossed: string[]; kept: number; reason: string }> => {
    const { bot, tossed } = fakeBot(o.items ?? BLOCKS_FULL);
    forgetRoom(bot);
    setEndRun(bot, o.endRun);
    if (o.mark) noteStrongholdOn(bot);
    const seen: RoomRequest[] = [];
    setRoomAdvisor(bot, stub(null, seen));
    const kept = plainKeptOf(bot);
    const made = await makeRoom(ctxOf(bot), { wanted: ["stick"], asking: "craft 4 stick: no room for its result", net: true });
    assert.equal(seen.length, 1, "the model asked first");
    setRoomAdvisor(bot, null);
    forgetStrongholdOn(bot);
    setEndRun(bot, false);
    return { tossed, kept, reason: made.reason };
  };
  const before = await run({ endRun: true, mark: false });
  assert.deepEqual([before.kept, before.tossed], [32, ["cobblestone 64"]]);
  assert.match(before.reason, /plain blocks beyond the kit's 32 \(192 carried\)$/);
  const after = await run({ endRun: true, mark: true });
  assert.deepEqual([after.kept, after.tossed], [192, ["stone_pickaxe 1"]]);
  assert.match(after.reason, /^the body's own throw \(the model gave no answer \(503 from the provider\)\): a pickaxe beyond the kit's 2$/);
  // The way of arrows (32 with a bow, 19k2): the End's kit wants no blocks, the kit's 32.
  const arrows = await run({ endRun: true, mark: true, items: BLOCKS_FULL.map(([n, c]): [string, number] => (n === "arrow" ? ["arrow", 40] : n === "apple" ? ["bow", 1] : [n, c])) });
  assert.deepEqual([arrows.kept, arrows.tossed], [32, ["cobblestone 64"]]);
  assert.deepEqual((await run({ endRun: false, mark: true })).tossed, ["cobblestone 64"], "not the End run");
  makeRoomKnobs.endBlocks = false;
  try {
    assert.deepEqual((await run({ endRun: true, mark: true })).tossed, ["cobblestone 64"], "the line (ROOM_END_BLOCKS=off)");
  } finally {
    makeRoomKnobs.endBlocks = true;
  }
  // The junk reflex's own test: with 20g2's knob off (192 from the End run's start), the body's throw keeps them from the start too.
  junkEndKnobs.stronghold = false;
  try {
    const fromStart = await run({ endRun: true, mark: false });
    assert.deepEqual([fromStart.kept, fromStart.tossed], [192, ["stone_pickaxe 1"]]);
  } finally {
    junkEndKnobs.stronghold = true;
  }
  // The same mark for both: the junk keeps 128 before it and 192 from it on.
  const { bot } = fakeBot(BLOCKS_FULL);
  setEndRun(bot, true);
  assert.deepEqual([keepBlocksOf(bot), plainKeptOf(bot)], [128, 32]);
  noteStrongholdOn(bot);
  assert.deepEqual([keepBlocksOf(bot), plainKeptOf(bot)], [192, 192]);
  forgetStrongholdOn(bot);
  setEndRun(bot, false);
});

// ---- 55: Nether stems are the End run's wood ------------------------------------------------------------------------------

test("20f3 (55) crimson and warped stems counted as the End run's wood wherever it counts wood; the boat's wood stays overworld only", () => {
  // The 4 logs' worth (legLogs.ts), the program's reserve of two pickaxes' wood (woodReserve.ts), the table's 4 planks (tableKit.ts).
  assert.equal(logsWorth({ crimson_stem: 2, warped_planks: 8 }), 4);
  assert.equal(logsWorth({ crimson_hyphae: 1, warped_stem: 1, mushroom_stem: 3 }), 2);
  assert.equal(pickaxeWood({ crimson_planks: 4, stick: 2 }), 5);
  assert.equal(tableWood({ warped_stem: 1 }), 4);
  // 20g's descent check: a crimson stem makes the pickaxes' uses an oak log makes.
  const view = (log: string) => ({ pickaxes: [], carried: { crafting_table: 1, cobblestone: 30, [log]: 2 }, arrows: 0, food: 20 });
  assert.equal(descentKitCheck(view("crimson_stem")).wood.makeable, descentKitCheck(view("oak_log")).wood.makeable);
  assert.ok(descentKitCheck(view("crimson_stem")).wood.makeable > 0);
  // Boats: overworld wood only (woodReserve.ts boatKinds).
  assert.deepEqual(woodReserve({ crimson_planks: 20, warped_stem: 4 }).boatKinds, []);
  assert.deepEqual(woodReserve({ crimson_planks: 20, oak_planks: 5 }).boatKinds, ["oak"]);
  // The overworld's some wood: 4 stems' worth carried is enough.
  assert.equal(judgeLegLogs(watch({ endRun: true, anyStage: true, carried: { crimson_stem: 4 } })), null);
});

test("20f3 (55) the End run's Nether: under 4 logs' worth and a crimson or warped trunk in sight, its stems taken for the wood; not outside the End run nor in the overworld", () => {
  const base: LegLogsWatch = { endRun: true, dimension: "the_nether", carried: { warped_planks: 2, stick: 1, ender_pearl: 6 }, busy: false, calls: [], ownWood: false, free: true, fighting: false, now: 0, cutQuietUntil: 0, unsafe: () => null, trunk: () => ({ at: { x: 295, y: 43, z: 585 }, name: "warped_stem", distance: 3.2 }) };
  const call = judgeEndStems(base);
  assert.equal(call?.want, LEG_LOGS);
  assert.equal(call?.stems, true);
  assert.equal(call?.why, "in the End run's Nether with 0 logs' worth of wood (4 wanted always, crimson and warped stems as good as logs: a table, sticks, a pickaxe): warped_stem in sight at (295, 43, 585), 3 blocks away, 4 of it");
  assert.equal(call?.forWhat, "some wood always carried in the End run (a table, sticks, a pickaxe; boats only of overworld wood)");
  assert.equal(judgeEndStems({ ...base, carried: { crimson_stem: 3 } })?.want, 1);
  assert.equal(judgeEndStems({ ...base, carried: { crimson_stem: 3, oak_planks: 4 } }), null, "4 logs' worth of any wood");
  assert.equal(judgeEndStems({ ...base, endRun: false }), null, "the End run's wood only");
  assert.equal(judgeEndStems({ ...base, dimension: "overworld" }), null, "the overworld's take is judgeLegLogs's");
  assert.equal(judgeEndStems({ ...base, busy: true, calls: ["goTo"] })?.cut, true);
  assert.equal(judgeEndStems({ ...base, busy: true, calls: ["pearlHunt"] }), null, "the Nether's long calls are not cut");
  assert.equal(judgeEndStems({ ...base, busy: true, calls: ["goTo"], ownWood: true }), null);
  assert.equal(judgeEndStems({ ...base, fighting: true }), null);
  assert.equal(judgeEndStems({ ...base, unsafe: () => "a hoglin 5 blocks away" }), null);
  assert.equal(judgeEndStems({ ...base, trunk: () => null }), null);
});

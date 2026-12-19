// Round room1 (docs/phases/room1.md), the owner's word of 2026-12-12 after cmp1-haiku's death in the Nether: the room keeps 192
// plain blocks in every world (the 32 "were only ever meant as a reserve and not as a maximum"), real junk (spider eyes, bones)
// goes first, and a bow belongs to the End run's base kit: made of 3 string carried in every world, the string never thrown.
// Measured on real inventories against the line (each knob off):
// - cmp1-haiku at 90.2 min (the Nether, 2 free, 4 wanted): the model threw leaf litter, the smoker and 61 cobblestone ("the
//   64 left still covers the pillars"; 125 carried); at 91.1 the golden sword, the iron pickaxe of 2/250 and 50 netherrack ("60
//   cobblestone still cover the 32"). The spider eye and the bone it carried were never named.
// - tobyclara1-02 at 180.3 (the End, 1 free, 4 wanted), the dragon's winner: the model threw 4 warped planks and 8 string.
// The slots of the main inventory are laid in the state record's order (the trace has the hotbar's only); the counts, the worn
// pieces and the hotbar are the trace's. The tools' uses in the main inventory are not in the trace: whole, but for the iron
// pickaxe the model called 2/250 and the golden sword it called 4/32.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { forgetStrongholdOn, noteStrongholdOn, setEndRun } from "./bowLock";
import { STRING_KEPT_WHY, bowKitKnobs } from "./bowKit";
import { Mutex, type ActionContext } from "./context";
import { BOW_STRING, bowPlan, type GearView } from "./earlyGear";
import { END_RUN_KEEP_BLOCKS, KEEP_BLOCKS, KEEP_BLOCKS_ROOM1B, junkKeepKnobs, junkSurplus, keepBlocksNow, keepBlocksOf } from "./junk";
import { forgetRoom, junkStacksOf, makeRoom, plainKeptOf, roomAhead, roomKeeps, roomRequests, roomWords, type RoomMade } from "./makeRoom";
import { JUNK_FIRST, JUNK_FIRST_WHY, PLAIN_KEPT, PLAIN_KEPT_ROOM1, bedBones, junkFirst, kitLines, leastNeeded, namesItem, plainKeptNow, roomKitKnobs, setRoomAdvisor, type RoomAdvisor, type RoomAnswer, type RoomRequest } from "./roomChoice";
import { reserveCheck, reservesOf, type ReserveView } from "./roomReserves";
import { fakeRoomBot, type Piece } from "./testing/z22aRoom";

const IRON_WORN = ["iron_helmet", "iron_chestplate", "iron_leggings", "iron_boots", "shield"];

/** cmp1-haiku at 90.2 min (5405712 ms, the Nether), 34 stacks, 2 free: iron worn, a shield in the off hand, the End run. */
const H90: Piece[] = [
  [9, "feather", 2], [10, "rotten_flesh", 8], [11, "spruce_door", 3], [12, "iron_pickaxe", 1, "250/250"], [13, "iron_pickaxe", 1, "2/250"], [14, "coal", 13],
  [15, "spruce_log", 14], [16, "shield", 1, "336/336"], [17, "shield", 1, "336/336"], [18, "cooked_beef", 13], [19, "water_bucket", 1], [20, "flint_and_steel", 1, "64/64"],
  [21, "white_wool", 2], [22, "spider_eye", 1], [23, "cooked_porkchop", 2], [24, "spruce_planks", 8], [25, "smoker", 1], [26, "cooked_mutton", 14], [27, "spruce_boat", 1],
  [28, "string", 5], [29, "bone", 1], [30, "cooked_chicken", 10], [31, "arrow", 27], [32, "bow", 1, "384/384"], [33, "iron_ingot", 20],
  [36, "crafting_table", 2], [37, "stone_pickaxe", 1, "127/131"], [38, "furnace", 1], [39, "cooked_salmon", 1], [40, "gold_nugget", 7], [41, "iron_sword", 1, "165/250"],
  [42, "leaf_litter", 1], [43, "cobblestone", 61], [44, "cobblestone", 64]
];
/** Its answer at 90.2 (asked ahead at 3 free, thrown at 2): "the 61-cobblestone stack is beyond the 32 wanted". */
const A90: RoomAnswer = {
  items: [{ item: "leaf_litter", count: 1 }, { item: "smoker", count: 1 }, { item: "cobblestone", count: 61 }],
  reason: "Leaf litter is unused junk, the smoker is the beyond-reserve spare (the furnace is kept), and the 61-cobblestone stack is beyond the 32 wanted while the 64 left still covers the pillars."
};

/** cmp1-haiku at 91.1 min (5460997 ms, the Nether), 34 stacks, 2 free: the golden helmet on, the iron one carried. */
const H91: Piece[] = [
  [9, "feather", 2], [10, "rotten_flesh", 8], [11, "spruce_door", 3], [12, "iron_pickaxe", 1, "250/250"], [13, "iron_pickaxe", 1, "2/250"], [14, "coal", 13],
  [15, "spruce_log", 14], [16, "shield", 1, "336/336"], [17, "shield", 1, "336/336"], [18, "cooked_beef", 13], [19, "water_bucket", 1], [20, "flint_and_steel", 1, "64/64"],
  [21, "white_wool", 2], [22, "spider_eye", 1], [23, "iron_helmet", 1, "165/165"], [24, "cooked_porkchop", 2], [25, "spruce_planks", 8], [26, "iron_sword", 1, "165/250"],
  [27, "spruce_boat", 1], [28, "string", 5], [29, "bone", 1], [30, "cooked_chicken", 10], [31, "arrow", 27], [32, "bow", 1, "384/384"], [33, "iron_ingot", 20],
  [34, "netherrack", 50], [35, "golden_sword", 1, "4/32"],
  [36, "crafting_table", 2], [37, "stone_pickaxe", 1, "60/131"], [38, "furnace", 1], [39, "cooked_salmon", 1], [40, "gold_nugget", 42], [41, "cooked_mutton", 13],
  [44, "cobblestone", 60]
];
const H91_WORN = ["golden_helmet", "iron_chestplate", "iron_leggings", "iron_boots", "shield"];
/** Its answer at 91.1: "46 netherrack (60 cobblestone still cover the 32 plain blocks wanted)", 50 named. */
const A91: RoomAnswer = {
  items: [{ item: "golden_sword", count: 1 }, { item: "iron_pickaxe", count: 1 }, { item: "netherrack", count: 50 }],
  reason: "Free 3 slots by dropping only the reserve beyond what is wanted: the most worn golden sword (4/32), the most worn iron pickaxe (2/250, two others kept), and 46 netherrack (60 cobblestone still cover the 32 plain blocks wanted)."
};

/** tobyclara1-02 at 180.3 min (the End), 35 stacks, 1 free: the state record after the throw with the 4 warped planks and 8 string it threw. */
const T180: Piece[] = [
  [9, "oak_log", 5], [10, "feather", 13], [11, "white_wool", 1], [12, "gravel", 16], [13, "coal", 25], [14, "golden_helmet", 1, "77/77"], [15, "bone", 1], [16, "flint", 2],
  [17, "furnace", 1], [18, "arrow", 3], [19, "mossy_stone_bricks", 1], [20, "oak_boat", 1], [21, "stick", 3], [22, "iron_ingot", 7], [23, "water_bucket", 1],
  [24, "oak_planks", 8], [25, "ender_eye", 2], [26, "stone_bricks", 1], [27, "oak_door", 15], [28, "gray_wool", 1], [29, "cracked_stone_bricks", 1],
  [30, "iron_pickaxe", 1, "250/250"], [31, "iron_pickaxe", 1, "250/250"], [32, "birch_log", 1], [33, "rotten_flesh", 5], [34, "crafting_table", 1],
  [35, "cobblestone", 64], [36, "cobblestone", 64], [37, "cobblestone", 53], [38, "cooked_beef", 10], [39, "cooked_porkchop", 11], [40, "iron_sword", 1, "250/250"],
  [41, "stone_pickaxe", 1, "131/131"], [42, "warped_planks", 4], [43, "string", 8]
];
/** Its answer at 180.3: "These are not needed for the End fight" (the eyes kept by 20f3). */
const A180: RoomAnswer = {
  items: [{ item: "warped_planks", count: 4 }, { item: "string", count: 8 }, { item: "ender_eye", count: 2 }],
  reason: "These are not needed for the End fight; the remaining wood still meets the carried reserve, and the other stacks do not support the current or pending steps."
};

function ctxOf(bot: Bot, events: string[] = []): ActionContext {
  return { bot, signal: new AbortController().signal, hand: new Mutex(), activity: { fighting: false }, report: (e) => events.push(e.type === "reflex" ? `${e.name}: ${e.detail}` : e.type) };
}

function stub(answer: RoomAnswer, seen: RoomRequest[] = [], stamp = "Kill the ender dragon. Step: the golden helmet's gold"): RoomAdvisor {
  return {
    stamp: () => stamp,
    advise: async (request) => {
      seen.push(request);
      return { answer, ms: 900, inputTokens: 2000, outputTokens: 80 };
    }
  };
}

/** The knobs set for one arm, put back after. */
async function arm<T>(knobs: { plain?: boolean; junkFirst?: boolean; anywhere?: boolean; string?: boolean; bow?: boolean }, work: () => Promise<T> | T): Promise<T> {
  const was = { plain: roomKitKnobs.plain, junkFirst: roomKitKnobs.junkFirst, anywhere: bowKitKnobs.anywhere, string: bowKitKnobs.string, bow: bowKitKnobs.bow };
  Object.assign(roomKitKnobs, { plain: knobs.plain ?? was.plain, junkFirst: knobs.junkFirst ?? was.junkFirst });
  Object.assign(bowKitKnobs, { anywhere: knobs.anywhere ?? was.anywhere, string: knobs.string ?? was.string, bow: knobs.bow ?? was.bow });
  try {
    return await work();
  } finally {
    Object.assign(roomKitKnobs, { plain: was.plain, junkFirst: was.junkFirst });
    Object.assign(bowKitKnobs, { anywhere: was.anywhere, string: was.string, bow: was.bow });
  }
}
const LINE = { plain: false, junkFirst: false, anywhere: false, string: false, bow: false };

async function room(pieces: Piece[], worn: string[], dimension: string, answer: RoomAnswer, endRun = true): Promise<{ made: RoomMade; tossed: string[]; seen: RoomRequest[]; events: string[]; bot: Bot }> {
  const { bot, tossed } = fakeRoomBot(pieces, worn, dimension);
  forgetRoom(bot);
  setEndRun(bot, endRun);
  const seen: RoomRequest[] = [];
  setRoomAdvisor(bot, stub(answer, seen));
  const events: string[] = [];
  const made = await makeRoom(ctxOf(bot, events), { asking: "between programs" });
  setRoomAdvisor(bot, null);
  return { made, tossed, seen, events, bot };
}

test("room1 the knobs: all on by default (the fix); 192 plain blocks kept, the line's 32", () => {
  assert.deepEqual([roomKitKnobs.plain, roomKitKnobs.junkFirst, bowKitKnobs.anywhere, bowKitKnobs.string, bowKitKnobs.bow], [true, true, true, true, true]);
  assert.deepEqual([PLAIN_KEPT, PLAIN_KEPT_ROOM1, plainKeptNow()], [32, 192, 192]);
  assert.equal(BOW_STRING, 3);
  for (const n of ["spider_eye", "bone"]) assert.ok(JUNK_FIRST.has(n), n);
  for (const n of ["rotten_flesh", "string", "feather", "gravel", "flint", "sand", "dirt", "cobblestone"]) assert.ok(!JUNK_FIRST.has(n), `${n} is no junk first`);
});

// ---- 192 plain blocks and the junk first, on cmp1-haiku's two throws -----------------------------------------------------

test("room1 cmp1-haiku at 90.2: the fix throws the spider eye, the bone and the leaf litter first and asks no model (125 cobblestone kept); the line threw 61 of them", async () => {
  const fix = await room(H90, IRON_WORN, "the_nether", A90);
  assert.deepEqual(fix.tossed, ["spider_eye 1", "bone 1", "leaf_litter 1"]);
  assert.equal(fix.seen.length, 0, "no model asked: the junk made the room");
  assert.deepEqual([fix.made.freeBefore, fix.made.freeAfter, fix.made.final], [2, 5, true]);
  assert.deepEqual(fix.made.junk, [{ item: "spider_eye", count: 1 }, { item: "bone", count: 1 }, { item: "leaf_litter", count: 1 }]);
  assert.equal(fix.made.reason, JUNK_FIRST_WHY);
  assert.ok(fix.events.some((e) => e === `room: between programs: threw out 1 spider_eye, 1 bone, 1 leaf_litter first, free slots 2 to 5 (${JUNK_FIRST_WHY})`), fix.events.join("\n"));
  assert.equal(plainKeptOf(fix.bot), 192);

  const line = await arm(LINE, () => room(H90, IRON_WORN, "the_nether", A90));
  assert.deepEqual(line.tossed, ["leaf_litter 1", "smoker 1", "cobblestone 61"], "the trace's throw");
  assert.equal(line.made.freeAfter, 5);
  assert.ok(line.seen[0].reserves?.lines.includes("plain blocks: 32 wanted, 125 carried, 93 beyond"), line.seen[0].reserves?.lines.join("\n"));

  // 192 alone (the junk first off): the model asked, its 61 cobblestone kept for the 192, the rest of its answer thrown.
  const plain = await arm({ junkFirst: false }, () => room(H90, IRON_WORN, "the_nether", A90));
  assert.ok(plain.seen[0].reserves?.lines.includes("plain blocks: 192 wanted, 125 carried"), plain.seen[0].reserves?.lines.join("\n"));
  assert.deepEqual(plain.tossed, ["leaf_litter 1", "smoker 1"]);
  assert.ok(!plain.tossed.some((t) => t.startsWith("cobblestone")));
  assert.equal(plain.made.freeAfter, 4);
});

test("room1 cmp1-haiku at 91.1: the fix throws the spider eye and the bone first, no model asked, the netherrack and the pickaxe kept; the line threw 50 netherrack", async () => {
  const fix = await room(H91, H91_WORN, "the_nether", A91);
  assert.deepEqual(fix.tossed, ["spider_eye 1", "bone 1"]);
  assert.equal(fix.seen.length, 0);
  assert.deepEqual([fix.made.freeBefore, fix.made.freeAfter], [2, 4]);

  const line = await arm(LINE, () => room(H91, H91_WORN, "the_nether", A91));
  assert.ok(line.tossed.includes("netherrack 50"), line.tossed.join("; "));
  assert.equal(line.made.freeAfter, 5);

  // 192 alone: 110 plain blocks carried, under the 192: the netherrack kept, the sword and the worn pickaxe thrown.
  const plain = await arm({ junkFirst: false }, () => room(H91, H91_WORN, "the_nether", A91));
  assert.ok(!plain.tossed.some((t) => t.startsWith("netherrack")), plain.tossed.join("; "));
  assert.ok(plain.tossed.includes("iron_pickaxe 1 (2/250)"), plain.tossed.join("; "));
  assert.ok(plain.seen[0].reserves?.lines.includes("plain blocks: 192 wanted, 110 carried"), plain.seen[0].reserves?.lines.join("\n"));
});

test("room1 the junk short of the room: thrown first, the model asked for the rest with the junk left out of its slots; the words say both", async () => {
  // cmp1-haiku at 90.2 with the leaf litter gone (one slot more free there) and 6 wanted: the junk frees 2, the model the rest.
  const pieces = H90.filter(([slot]) => slot !== 42);
  const { bot, tossed } = fakeRoomBot(pieces, IRON_WORN, "the_nether");
  forgetRoom(bot);
  setEndRun(bot, true);
  const seen: RoomRequest[] = [];
  setRoomAdvisor(bot, stub({ items: [{ item: "smoker", count: 1 }], reason: "the smoker is a spare beside the furnace" }, seen));
  const made = await makeRoom(ctxOf(bot), { asking: "between programs", want: 6 });
  setRoomAdvisor(bot, null);
  assert.deepEqual(tossed, ["spider_eye 1", "bone 1", "smoker 1"]);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].free, 5, "asked with the junk's slots free");
  assert.ok(!seen[0].slots.some((s) => s.name === "spider_eye" || s.name === "bone"), "the junk is no longer carried when the model is asked");
  assert.deepEqual([made.freeBefore, made.freeAfter], [3, 6]);
  assert.deepEqual(made.thrown, [{ item: "spider_eye", count: 1 }, { item: "bone", count: 1 }, { item: "smoker", count: 1 }]);
  assert.equal(made.reason, "the smoker is a spare beside the furnace");
  assert.equal(roomWords(made), `threw out 1 spider_eye, 1 bone first (${JUNK_FIRST_WHY}), then 1 smoker, free slots 3 to 6 (the model: the smoker is a spare beside the furnace)`);
});

test("room1 the junk first: never without a model, never what the call gathers, the goal or the step names, nor the bed's bone", async () => {
  const { bot } = fakeRoomBot(H90, IRON_WORN, "the_nether");
  forgetRoom(bot);
  setEndRun(bot, true);
  assert.deepEqual(junkStacksOf(bot), [], "no model: nothing thrown by guessing (8j)");
  setRoomAdvisor(bot, stub(A90));
  assert.deepEqual(junkStacksOf(bot).map((s) => s.name), ["spider_eye", "bone", "leaf_litter"]);
  assert.deepEqual(junkStacksOf(bot, ["spider_eye"]).map((s) => s.name), ["bone", "leaf_litter"], "the call gathers it");
  setRoomAdvisor(bot, stub(A90, [], "Brew a potion of weakness. Step: get a fermented spider eye's makings (spider eyes, sugar, a brown mushroom)"));
  assert.deepEqual(junkStacksOf(bot).map((s) => s.name), ["bone", "leaf_litter"], "the step names spider eyes");
  setRoomAdvisor(bot, stub(A90, [], "Tame a wolf. Step: carry bones"));
  assert.deepEqual(junkStacksOf(bot).map((s) => s.name), ["spider_eye", "leaf_litter"], "the step names bones");
  await arm({ junkFirst: false }, () => assert.deepEqual(junkStacksOf(bot), [], "the line: none"));
  setRoomAdvisor(bot, null);

  // The bed's bone (woolDye.ts): 2 white and 1 gray wool want one white dye of bone meal: the bone is kept; with a bed, none is.
  assert.equal(bedBones({ white_wool: 2, gray_wool: 1, bone: 1 }), 1);
  assert.equal(bedBones({ white_wool: 2, gray_wool: 1, bone: 1, red_bed: 1 }), 0);
  assert.equal(bedBones({ white_wool: 2, bone: 1 }), 0, "two wool make no bed: no dye");
  assert.equal(bedBones({ white_wool: 3, bone: 1 }), 0);
  const stacks = [{ slot: 9, name: "bone", count: 1 }, { slot: 10, name: "white_wool", count: 2 }, { slot: 11, name: "gray_wool", count: 1 }, { slot: 12, name: "spider_eye", count: 2 }];
  assert.deepEqual(junkFirst(stacks).map((s) => s.name), ["spider_eye"]);
  assert.deepEqual(junkFirst(stacks.filter((s) => s.name !== "gray_wool")).map((s) => s.name), ["bone", "spider_eye"]);
});

test("room1 namesItem: an item named in the goal's words, with its plural and spaces", () => {
  assert.ok(namesItem("collect 4 spider eyes", "spider_eye"));
  assert.ok(namesItem("a spider_eye for the potion", "spider_eye"));
  assert.ok(namesItem("Bones for the dogs", "bone"));
  assert.ok(namesItem("bone meal for the wheat", "bone"), "bone meal: the bones kept (it is made of them)");
  assert.ok(!namesItem("kill the ender dragon", "bone"));
  assert.ok(!namesItem("a boneless task", "bone"));
  assert.ok(!namesItem("the spider's eye", "spider_eye"));
});

test("room1 the request ahead: the junk counts as free, none goes out while it covers the need; one that goes out leaves the junk out", async () => {
  // cmp1-haiku at 90.2 (2 free, 3 junk stacks): 5 counted free, over ROOM_AHEAD_AT: nothing asked ahead.
  const { bot } = fakeRoomBot(H90, IRON_WORN, "the_nether");
  forgetRoom(bot);
  setEndRun(bot, true);
  const seen: RoomRequest[] = [];
  setRoomAdvisor(bot, stub(A90, seen));
  assert.equal(roomAhead(bot), false);
  assert.equal(roomRequests(bot).calls, 0);
  // The line asks ahead with the junk among the slots.
  await arm({ junkFirst: false }, () => assert.equal(roomAhead(bot), true));
  assert.ok(seen[0].slots.some((s) => s.name === "spider_eye"));
  forgetRoom(bot);
  setRoomAdvisor(bot, null);

  // 90.2 with two stacks more (1 free, the leaf litter only junk): 2 counted free, asked ahead without the leaf litter.
  const more: Piece[] = [...H90.filter(([slot]) => slot !== 22 && slot !== 29), [22, "gravel", 12], [29, "dirt", 3], [34, "flint", 4]];
  const ahead = fakeRoomBot(more, IRON_WORN, "the_nether");
  forgetRoom(ahead.bot);
  setEndRun(ahead.bot, true);
  const seen2: RoomRequest[] = [];
  setRoomAdvisor(ahead.bot, stub(A90, seen2));
  assert.equal(roomAhead(ahead.bot), true);
  assert.equal(seen2[0].free, 2);
  assert.ok(!seen2[0].slots.some((s) => s.name === "leaf_litter"), seen2[0].slots.map((s) => s.name).join(", "));
  forgetRoom(ahead.bot);
  setRoomAdvisor(ahead.bot, null);
});

// ---- the bow of the End run: its string kept, one bow kept, made in every world ----------------------------------------

test("room1 tobyclara1-02 at 180.3 in the End: the fix keeps the 8 string (said), throws the bone first; the line threw the string", async () => {
  const fix = await room(T180, IRON_WORN, "the_end", A180);
  assert.equal(fix.tossed[0], "bone 1", "two wool of two colours make no bed: the bone is junk");
  assert.ok(!fix.tossed.some((t) => t.startsWith("string")), fix.tossed.join("; "));
  assert.ok(fix.tossed.includes("warped_planks 4"), fix.tossed.join("; "));
  assert.ok(fix.events.some((e) => e.includes(`kept by the body: string (${STRING_KEPT_WHY})`)), fix.events.join("\n"));
  assert.ok(roomKeeps(fix.bot).has("string"));
  assert.ok(fix.seen[0].kit.some((l) => l.includes("string is never thrown out")), "the request's kit says it");

  const line = await arm(LINE, () => room(T180, IRON_WORN, "the_end", A180));
  assert.ok(line.tossed.includes("string 8"), line.tossed.join("; "));
  assert.ok(line.tossed.includes("warped_planks 4"));
  await arm(LINE, () => assert.ok(!roomKeeps(line.bot).has("string")));
});

test("room1 the string is kept in the End run only, with the knob on", async () => {
  const answer: RoomAnswer = { items: [{ item: "string", count: 5 }, { item: "smoker", count: 1 }], reason: "the bow is already made" };
  const outside = await arm({ junkFirst: false }, () => room(H90, IRON_WORN, "the_nether", answer, false));
  assert.ok(outside.tossed.includes("string 5"), "no End run: the model's word as before");
  assert.ok(!roomKeeps(outside.bot).has("string"));
  const end = await arm({ junkFirst: false }, () => room(H90, IRON_WORN, "the_nether", answer, true));
  assert.deepEqual(end.tossed, ["smoker 1"]);
  const off = await arm({ junkFirst: false, string: false }, () => room(H90, IRON_WORN, "the_nether", answer, true));
  assert.ok(off.tossed.includes("string 5"));
});

function reserveView(stacks: ReserveView["stacks"], endRun: boolean): ReserveView {
  return { stacks, worn: [...IRON_WORN], dimension: "the_nether", endRun, endKit: false, plainKept: plainKeptNow() };
}

test("room1 the bow a reserve of the End run: one kept, the best; a second one beyond may go; none outside the End run or with the knob off", () => {
  const two = [{ slot: 9, name: "bow", count: 1, uses: "30/384" }, { slot: 10, name: "bow", count: 1, uses: "380/384" }, { slot: 11, name: "smoker", count: 1 }, { slot: 12, name: "furnace", count: 1 }];
  const bow = reservesOf(reserveView(two, true)).find((r) => r.what === "bow");
  assert.deepEqual([bow?.want, bow?.carried, bow?.kept, bow?.beyond], [1, 2, [10], [9]]);
  const one = reservesOf(reserveView(two.slice(1), true));
  const check = reserveCheck({ items: [{ item: "bow", count: 1 }, { item: "smoker", count: 1 }], reason: "the bow is not needed now" }, reserveView(two.slice(1), true), one);
  assert.deepEqual(check.answer.items, [{ item: "smoker", count: 1 }], "the only bow is kept");
  assert.ok(check.kept.some((k) => k.startsWith("bow 1 (bow: 1 wanted, 1 carried)")), check.kept.join("; "));
  assert.equal(reservesOf(reserveView(two, false)).find((r) => r.what === "bow"), undefined, "no End run");
  bowKitKnobs.bow = false;
  try {
    assert.equal(reservesOf(reserveView(two, true)).find((r) => r.what === "bow"), undefined, "the line");
  } finally {
    bowKitKnobs.bow = true;
  }
});

const BARE = { head: null, torso: null, legs: null, feet: null };
const gear = (carried: Record<string, number>, more: Partial<GearView> = {}): GearView => ({ worn: { ...BARE }, offHand: null, carried, tableNear: false, free: 10, dimension: "the_nether", endRun: true, ...more });

test("room1 the bow made of 3 string carried in every world of the End run (tobyclara1-04: 3 or more string, no bow, 40 minutes after the Nether); the line made none", async () => {
  const kit = { string: 3, spruce_planks: 8, crafting_table: 1, blaze_rod: 7 };
  for (const dimension of ["the_nether", "the_end", "overworld"]) {
    const { plan, why } = bowPlan(gear(kit, { dimension }));
    assert.deepEqual(plan, { bow: true, arrows: 0, sticks: 1 }, `${dimension}: ${why}`);
    assert.equal(why, "the End run's bow, 3 string, no bow");
  }
  // Before the Nether: 13o's words.
  assert.match(bowPlan(gear({ string: 3, stick: 3, crafting_table: 1 }, { dimension: "overworld" })).why, /^before the Nether, 3 string, no bow/);
  // With the arrows' makings: both.
  assert.deepEqual(bowPlan(gear({ ...kit, feather: 2, flint: 3, flint_and_steel: 1 })).plan, { bow: true, arrows: 2, sticks: 2 });
  // Never searched for: 2 string make nothing; no End run makes nothing; a bow carried makes none.
  assert.equal(bowPlan(gear({ ...kit, string: BOW_STRING - 1 })).plan, null);
  assert.match(bowPlan(gear({ ...kit, string: 2 })).why, /^2 of 3 string$/);
  assert.equal(bowPlan(gear(kit, { endRun: false })).why, "no End run");
  assert.equal(bowPlan(gear({ ...kit, bow: 1 })).plan, null);
  // A table to hand and wood for the sticks, as every craft of the gear moment.
  assert.match(bowPlan(gear({ string: 3, blaze_rod: 7 })).why, /no sticks, planks or logs/);
  await arm({ anywhere: false }, () => {
    assert.equal(bowPlan(gear(kit)).why, "not in the overworld");
    assert.equal(bowPlan(gear(kit, { dimension: "overworld" })).why, "after the Nether (rods or eyes carried)");
  });
});

// ---- what the request reads -------------------------------------------------------------------------------------------------

test("room1 the kit's words: a line of 192 plain blocks in every world, the End's bow of string; the line's words with the knobs off", async () => {
  const fix = kitLines();
  assert.ok(fix.includes("Plain blocks (cobblestone, cobbled deepslate, netherrack and the like) for pillars, bridges over lava and walls: 192 of those carried are kept when room is made, in every world (a reserve kept, not a number to gather)."));
  const end = fix.find((l) => l.startsWith("For the End: "));
  assert.equal(end, "For the End: the bow (the body makes it of 3 string carried when none is carried; string is never thrown out), the arrows and the feathers carried (no count of arrows is needed; the feathers become arrows with flint from gravel once the eyes are thrown), ender pearls, blaze rods.");
  assert.ok(!fix.some((l) => /32 or more/.test(l)));
  const line = await arm(LINE, () => kitLines());
  assert.ok(!line.some((l) => l.startsWith("Plain blocks")));
  assert.equal(line.find((l) => l.startsWith("For the End: ")), "For the End: the bow, the arrows and the feathers carried (no count of arrows is needed; the feathers become arrows with flint from gravel once the eyes are thrown), ender pearls, blaze rods; 32 or more cobblestone or other plain blocks for pillars, bridges and walls.");
  assert.equal(line.length, fix.length - 1);
});

test("room1 the body's own throw (leastNeeded) keeps 192 plain blocks: a pickaxe beyond the kit's two goes before them; the line threw plain blocks beyond 32", async () => {
  const stacks = [
    { slot: 9, name: "cobblestone", count: 64 }, { slot: 10, name: "cobblestone", count: 64 }, { slot: 11, name: "cobblestone", count: 60 },
    { slot: 12, name: "iron_pickaxe", count: 1, uses: "250/250" }, { slot: 13, name: "iron_pickaxe", count: 1, uses: "2/250" }, { slot: 14, name: "stone_pickaxe", count: 1, uses: "60/131" }
  ];
  assert.deepEqual(leastNeeded(stacks), { slot: 14, name: "stone_pickaxe", count: 1, why: "a pickaxe beyond the kit's 2" }, "188 plain blocks: none beyond the 192");
  const more = [...stacks, { slot: 15, name: "cobblestone", count: 64 }, { slot: 16, name: "netherrack", count: 50 }];
  const beyond = leastNeeded(more);
  assert.match(beyond?.why ?? "", /^plain blocks beyond the kit's 192 \(302 carried\)$/);
  assert.ok(302 - (beyond?.count ?? 0) >= 192);
  const few = leastNeeded(stacks.slice(0, 3));
  assert.deepEqual(few, { slot: 11, name: "cobblestone", count: 60, why: "plain blocks (188 carried, under the kit's 192)" }, "the last resort, as before");
  await arm({ plain: false }, () => assert.deepEqual(leastNeeded(stacks), { slot: 11, name: "cobblestone", count: 60, why: "plain blocks beyond the kit's 32 (188 carried)" }, "the line"));
});

test("room1 the made room's words: the junk alone, and the junk with nothing more made", () => {
  const junk = [{ item: "spider_eye", count: 1 }];
  assert.equal(roomWords({ thrown: junk, junk, reason: JUNK_FIRST_WHY, freeBefore: 2, freeAfter: 3, final: false, thrownIds: [] }), `threw out 1 spider_eye first (${JUNK_FIRST_WHY}), free slots 2 to 3`);
  assert.equal(
    roomWords({ thrown: junk, junk, reason: JUNK_FIRST_WHY, freeBefore: 2, freeAfter: 3, final: false, thrownIds: [], skipped: "the model kept everything" }),
    `threw out 1 spider_eye first (${JUNK_FIRST_WHY}), free slots 2 to 3; then no more room made: the model kept everything`
  );
});

// ---- room1b: the junk reflex's 192 (the owner's word of 2026-12-12 on room1's question) -----------------------------------

test("room1b the junk reflex keeps 192 plain blocks in every world (cmp1-haiku threw down to 128 eight times from 33.8 to 87.1 min); JUNK_KEEP_192=off: 128", () => {
  assert.equal(junkKeepKnobs.room1b, true);
  assert.deepEqual([KEEP_BLOCKS, KEEP_BLOCKS_ROOM1B, END_RUN_KEEP_BLOCKS, keepBlocksNow()], [128, 192, 192, 192]);
  // At 87.05 (the last throw before the Nether at 89.7): 195 cobblestone and a granite; the line threw 67 cobblestone (128 kept).
  const at87 = { cobblestone: 195, granite: 1 };
  assert.deepEqual(junkSurplus(at87), [{ name: "granite", count: 1 }, { name: "cobblestone", count: 3 }], "the fix: 192 kept");
  // At 68.34: 185 cobblestone, 16 dirt, 16 leaf litter; the line threw 57 cobblestone, the dirt and the leaf litter.
  const at68 = { cobblestone: 185, dirt: 16, leaf_litter: 16 };
  assert.deepEqual(junkSurplus(at68), [{ name: "leaf_litter", count: 16 }, { name: "dirt", count: 9 }], "the fix: 185 cobblestone and 7 dirt kept");
  const bot = {};
  setEndRun(bot, false);
  assert.equal(keepBlocksOf(bot as never), 192, "no End run: 192");
  setEndRun(bot, true);
  assert.equal(keepBlocksOf(bot as never), 192, "the End run before the stronghold: 192 (20g2's 128 before it is the line's)");
  noteStrongholdOn(bot);
  assert.equal(keepBlocksOf(bot as never), END_RUN_KEEP_BLOCKS, "from the stronghold on: the End's 192");
  junkKeepKnobs.room1b = false;
  try {
    assert.equal(keepBlocksNow(), 128);
    assert.deepEqual(junkSurplus(at87), [{ name: "granite", count: 1 }, { name: "cobblestone", count: 67 }], "the line at 87.05");
    assert.deepEqual(junkSurplus(at68), [{ name: "leaf_litter", count: 16 }, { name: "dirt", count: 16 }, { name: "cobblestone", count: 57 }], "the line at 68.34");
    assert.equal(keepBlocksOf(bot as never), END_RUN_KEEP_BLOCKS, "the line from the stronghold on: 192");
    forgetStrongholdOn(bot);
    assert.equal(keepBlocksOf(bot as never), 128, "the line before the stronghold: 128");
  } finally {
    junkKeepKnobs.room1b = true;
    setEndRun(bot, false);
  }
});

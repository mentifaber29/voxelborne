// Round dia1, part two (docs/phases/dia1.md, roomReserves.ts): the reserves the body keeps, told to the model in the room's
// request and kept by the throw whatever the answer names; the pickaxes most worn and worst first. The cases are z22a's
// (snap-69573e66) at 102.7 min (overworld, a spare iron pickaxe just made beside one of 7 %) and at 133.2 min (the Nether, the
// iron pickaxe of 51 % thrown, the one of 4 % kept, a new spare made at 134.4). The server test is roomReservesDia1.itest.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { roomText } from "../brain/roomAdvisor";
import { setEndRun } from "./bowLock";
import { Mutex, type ActionContext } from "./context";
import { sparePickaxePlan, type GearView } from "./earlyGear";
import { forgetRoom, makeRoom, roomRequests } from "./makeRoom";
import { leastNeeded, setRoomAdvisor, slotsFreed, throwOrder, type RoomAdvisor, type RoomAnswer, type RoomRequest } from "./roomChoice";
import { fakeRoomBot, type Piece, A102, A133, Z102, Z102_WORN, Z133, Z133_WORN } from "./testing/z22aRoom";
import { reserveCheck, reserveCheckOn, reserveWords, reservesOf, roomReserveKnobs, spareOf, type ReserveStack, type ReserveView } from "./roomReserves";

const stacksOf = (pieces: readonly Piece[]): ReserveStack[] => pieces.map(([slot, name, count, uses]) => ({ slot, name, count, ...(uses ? { uses } : {}) }));
const viewOf = (pieces: readonly Piece[], worn: readonly string[], dimension: string, more: Partial<ReserveView> = {}): ReserveView => ({
  stacks: stacksOf(pieces),
  worn,
  dimension,
  endRun: false,
  endKit: false,
  plainKept: 32,
  ...more
});
const without = (pieces: readonly Piece[], slots: readonly number[]): Piece[] => pieces.filter(([slot]) => !slots.includes(slot));

/** The spare rule (earlyGear.ts 7p) on what is left after a throw: what it would make again. */
function spareAfter(pieces: readonly Piece[], worn: readonly string[], dimension: string): string | null {
  const carried: Record<string, number> = {};
  for (const [, name, count] of pieces) carried[name] = (carried[name] ?? 0) + count;
  const all: Record<string, number> = { ...carried };
  for (const n of worn) all[n] = (all[n] ?? 0) + 1;
  const share = (uses?: string): number => (uses ? Number(uses.split("/")[0]) / Number(uses.split("/")[1]) : 1);
  const view: GearView = {
    worn: { head: worn[0], torso: worn[1], legs: worn[2], feet: worn[3] },
    offHand: worn[4] ?? null,
    carried,
    tableNear: false,
    free: 36 - pieces.length,
    pickaxes: pieces.filter(([, n]) => n.endsWith("_pickaxe")).map(([, name, , uses]) => ({ name, left: share(uses) })),
    dimension
  };
  return sparePickaxePlan(view, all).plan?.item ?? null;
}

const tossedSlots = (order: ReturnType<typeof throwOrder>): number[] => order.tosses.map((t) => t.slot);

test("dia1 reserves: on by default (the words and the check everywhere); ROOM_RESERVE_CHECK=end checks in the End run only, =off never", () => {
  assert.equal(roomReserveKnobs.words, true);
  assert.equal(roomReserveKnobs.check, "on");
  assert.equal(reserveCheckOn({ endRun: false }, "on"), true);
  assert.equal(reserveCheckOn({ endRun: false }, "end"), false);
  assert.equal(reserveCheckOn({ endRun: true }, "end"), true);
  assert.equal(reserveCheckOn({ endRun: true }, "off"), false);
});

test("dia1 reserves: z22a at 133.2: the line throws the iron pickaxe of 51 % (the name's first slot) and the spare rule makes one again; the fix throws the one of 4 %, nothing to remake", () => {
  const stacks = stacksOf(Z133);
  const line = throwOrder(A133, stacks);
  assert.ok(tossedSlots(line).includes(39), "the line: the iron pickaxe of 51 %");
  assert.ok(!tossedSlots(line).includes(44), "the line: the one of 4 % kept");
  assert.equal(spareAfter(without(Z133, tossedSlots(line)), Z133_WORN, "the_nether"), "stone_pickaxe", "the line: a spare made again (z22a at 134.4)");

  const check = reserveCheck(A133, viewOf(Z133, Z133_WORN, "the_nether"));
  assert.deepEqual(check.kept, [], "nothing named cuts a reserve: one pickaxe lies beyond the two kept");
  assert.deepEqual(check.answer.items, A133.items);
  const fix = throwOrder(check.answer, stacks, new Set(), {}, { reserved: check.reserved, rank: check.rank });
  assert.deepEqual(tossedSlots(fix).sort((a, b) => a - b), [12, 23, 43, 44], "allium, the smoker, the fungus and the iron pickaxe of 4 %");
  assert.equal(slotsFreed(fix.tosses), 4, "the 4 slots wanted");
  assert.ok(check.reserved.has(39) && check.reserved.has(38), "the iron of 51 % and the stone one kept");
  assert.equal(spareAfter(without(Z133, tossedSlots(fix)), Z133_WORN, "the_nether"), null, "two pickaxes left: nothing to remake");
});

test("dia1 reserves: z22a at 102.7: the spare iron pickaxe just made is not thrown; named again with no worn one beyond, the answer's pickaxe is cut and said", () => {
  const stacks = stacksOf(Z102);
  const line = throwOrder(A102, stacks);
  assert.ok(tossedSlots(line).includes(34), "the line: the spare iron pickaxe just made");
  assert.equal(spareAfter(without(Z102, tossedSlots(line)), Z102_WORN, "overworld"), "stone_pickaxe", "the line: made again (the loop)");

  const check = reserveCheck(A102, viewOf(Z102, Z102_WORN, "overworld"));
  const fix = throwOrder(check.answer, stacks, new Set(), {}, { reserved: check.reserved, rank: check.rank });
  assert.deepEqual(tossedSlots(fix).sort((a, b) => a - b), [13, 38, 43], "rotten flesh, the smoker (a furnace kept) and the iron pickaxe of 7 %");
  const after = without(Z102, tossedSlots(fix));
  assert.equal(spareAfter(after, Z102_WORN, "overworld"), null, "early_gear has nothing to remake");

  // The next answer names an iron pickaxe again: none lies beyond the two kept, so it is taken out of the answer and said.
  const again = reserveCheck({ items: [{ item: "iron_pickaxe", count: 1 }, { item: "black_wool", count: 1 }], reason: "two other pickaxes satisfy the kit" }, viewOf(after, Z102_WORN, "overworld"));
  assert.deepEqual(again.answer.items, [{ item: "black_wool", count: 1 }]);
  assert.deepEqual(again.kept, ["iron_pickaxe 1 (pickaxes: 2 wanted, 2 carried)"]);
  const thrown = throwOrder(again.answer, stacksOf(after), new Set(), {}, { reserved: again.reserved, rank: again.rank });
  assert.deepEqual(thrown.tosses.map((t) => t.item), ["black_wool"]);
});

test("dia1 reserves: counts kept by the whole at 102.7: blocks, iron, doors, coal, wood, shields, boats, bucket, table; of the furnace and the smoker one goes", () => {
  const named: RoomAnswer = {
    items: ["cobblestone 28", "andesite 3", "iron_ingot 9", "oak_door 3", "coal 13", "oak_log 6", "shield 1", "oak_boat 1", "water_bucket 1", "smoker 1", "furnace 1", "crafting_table 1", "rotten_flesh 1"].map((w) => ({ item: w.split(" ")[0], count: Number(w.split(" ")[1]) })),
    reason: "all of it"
  };
  const check = reserveCheck(named, viewOf(Z102, Z102_WORN, "overworld"));
  assert.deepEqual(check.answer.items, [{ item: "smoker", count: 1 }, { item: "rotten_flesh", count: 1 }]);
  assert.deepEqual(check.kept, [
    "shield 1 (shields: 3 wanted, 3 carried)",
    "oak_boat 1 (boats: 2 wanted, 2 carried)",
    "water_bucket 1 (bucket: 1 wanted, 1 carried)",
    "oak_door 3 (doors: 3 wanted, 3 carried)",
    "iron_ingot 9 (iron ingots and raw iron: 10 wanted, 9 carried)",
    "cobblestone 28 (plain blocks: 32 wanted, 31 carried)",
    "andesite 3 (plain blocks: 32 wanted, 31 carried)",
    "oak_log 6 (wood in planks' worth (a log 4): 32 wanted, 33 carried)",
    "coal 13 (coal: 16 wanted, 13 carried)",
    "furnace 1 (furnace or smoker: 1 wanted, 2 carried)",
    "crafting_table 1 (crafting table: 1 wanted, 1 carried)"
  ]);
  // Beyond the want a count goes as named, down to the want: of 95 plain blocks 63 may go.
  const more = viewOf([...Z102, [41, "cobblestone", 64]], Z102_WORN, "overworld");
  const some = reserveCheck({ items: [{ item: "cobblestone", count: 92 }], reason: "" }, more);
  assert.deepEqual(some.answer.items, [{ item: "cobblestone", count: 63 }], "95 plain carried, 32 kept");
  assert.deepEqual(some.kept, ["cobblestone 29 (plain blocks: 32 wanted, 95 carried)"]);
});

test("dia1 reserves: the request's words at 133.2: each reserve carried, wanted and carried, the pickaxes beyond named with their uses", () => {
  const view = viewOf(Z133, Z133_WORN, "the_nether");
  const words = reserveWords(reservesOf(view), view.stacks, true)!;
  assert.match(words.head, /^Reserves the body keeps by its rules \(wanted and carried\): it skips them in an answer, as what is thrown of them it only makes again/);
  assert.deepEqual(words.lines, [
    "pickaxes: 2 wanted, 3 carried, 1 beyond: iron_pickaxe (uses 10/250)",
    "sword: 1 wanted, 1 carried",
    "shields: 3 wanted, 3 carried",
    "golden helmet: 1 wanted, 1 carried",
    "boats: 2 wanted, 2 carried",
    "bucket: 1 wanted, 1 carried",
    "doors: 3 wanted, 3 carried",
    "iron ingots and raw iron: 10 wanted, 10 carried",
    "plain blocks: 32 wanted, 126 carried, 94 beyond",
    // 25b, 25b2 (roomReserves.ts roomReserveKnobs.netherStone): in the Nether NETHER_STONE_KEPT of the stone kept from the throw
    // whatever iron or pickaxes are carried.
    ...(roomReserveKnobs.netherStone ? ["stone for spare pickaxes (cobblestone, cobbled_deepslate): 32 wanted, 85 carried, 53 beyond"] : []),
    "wood in planks' worth (a log 4): 32 wanted, 31 carried",
    "coal: 16 wanted, 13 carried",
    "furnace or smoker: 1 wanted, 2 carried, 1 beyond",
    "crafting table: 1 wanted, 2 carried, 1 beyond, but in a kept stack: naming it frees no slot"
  ]);
  assert.match(reserveWords(reservesOf(view), view.stacks, false)!.head, /never throw them out below what is wanted/, "where the throw does not check, the model is asked");
  // 20d2 (the line, roomReserveKnobs.netherStone off): in the Nether with fewer than the iron reserve's ingots, the overworld's
  // stone for spare pickaxes is a reserve too.
  const short = viewOf(Z133.map((p): Piece => (p[1] === "iron_ingot" ? [p[0], p[1], 9] : p)), Z133_WORN, "the_nether");
  const knob = roomReserveKnobs.netherStone;
  roomReserveKnobs.netherStone = false;
  try {
    assert.ok(reserveWords(reservesOf(short), short.stacks, true)!.lines.includes("stone for spare pickaxes (cobblestone, cobbled_deepslate): 11 wanted, 85 carried, 74 beyond"));
  } finally {
    roomReserveKnobs.netherStone = knob;
  }
  // The request as the model reads it: the lines under the base kit.
  const request: RoomRequest = { asking: "collect 49 netherrack", wanted: ["netherrack"], free: 0, slotsWanted: 4, slots: [], worn: { head: null, chest: null, legs: null, feet: null, offhand: null }, kit: ["A bucket."], dimension: "the_nether", reserves: words };
  const text = roomText(request, { goal: "Kill the ender dragon.", plan: "", step: null, packs: [] }, () => undefined);
  assert.match(text, /- A bucket\.\nReserves the body keeps by its rules[^\n]*\n- pickaxes: 2 wanted, 3 carried, 1 beyond: iron_pickaxe \(uses 10\/250\)\n- sword/);
});

test("dia1 reserves: the End run from the stronghold on keeps the End's pickaxes (END_PICKAXES with END_PICKAXE_USES together)", () => {
  const stone = (slot: number, uses: string): Piece => [slot, "stone_pickaxe", 1, uses];
  const pick = (pieces: Piece[]): string | undefined => reserveWords(reservesOf(viewOf(pieces, [], "overworld", { endRun: true, endKit: true })), stacksOf(pieces), true)?.lines[0];
  assert.equal(pick([stone(9, "131/131"), stone(10, "131/131"), stone(11, "131/131")]), "pickaxes: 2 wanted, 3 carried, 1 beyond: stone_pickaxe (uses 131/131)", "262 uses in two");
  assert.equal(pick([stone(9, "100/131"), stone(10, "100/131"), stone(11, "100/131")]), "pickaxes: 3 wanted, 3 carried", "200 in two: the third kept");
  assert.equal(pick([stone(9, "131/131"), stone(10, "131/131"), stone(11, "131/131")].slice(0, 2)), "pickaxes: 2 wanted, 2 carried");
});

test("dia1 reserves: the body's own throw (leastNeeded) takes the pickaxe beyond the reserve, the most worn first; the line threw a good stone one", () => {
  const pieces: Piece[] = [[9, "iron_pickaxe", 1, "250/250"], [10, "iron_pickaxe", 1, "10/250"], [11, "stone_pickaxe", 1, "97/131"], [12, "cooked_beef", 8]];
  const stacks = stacksOf(pieces);
  assert.equal(leastNeeded(stacks)?.slot, 11, "the line: by tier, the stone one of 74 %");
  const spare = spareOf(reservesOf(viewOf(pieces, [], "overworld")));
  assert.deepEqual(spare, { pickaxe: [10], sword: [] });
  assert.deepEqual(leastNeeded(stacks, 32, spare), { slot: 10, name: "iron_pickaxe", count: 1, why: "a pickaxe beyond the kit's 2" });
  assert.equal(leastNeeded(stacksOf(pieces.filter(([s]) => s !== 10)), 32, spareOf(reservesOf(viewOf(pieces.filter(([s]) => s !== 10), [], "overworld")))), null, "two left: none beyond");
});

// ---- makeRoom on a stand-in bot ---------------------------------------------------------------------------------------------

function ctxOf(bot: Bot, events: string[] = []): ActionContext {
  return { bot, signal: new AbortController().signal, hand: new Mutex(), activity: { fighting: false }, report: (e) => events.push(e.type === "reflex" ? `${e.name}: ${e.detail}` : e.type) };
}

/** A model that names what `names` lists of what it is shown, all of it, a pickaxe one (z22a's iron pickaxe among them). */
function model(names: string[]): { advisor: RoomAdvisor; seen: RoomRequest[] } {
  const seen: RoomRequest[] = [];
  return {
    seen,
    advisor: {
      advise: async (request) => {
        seen.push(request);
        const shown = (name: string): number => request.slots.filter((s) => s.name === name).reduce((n, s) => n + s.count, 0);
        const items = names.filter((n) => shown(n) > 0).map((item) => ({ item, count: item.endsWith("_pickaxe") ? 1 : shown(item) }));
        return { answer: { items, reason: "keep two pickaxes for the required kit" }, ms: 5, inputTokens: 2000, outputTokens: 60 };
      }
    }
  };
}

test("dia1 reserves: makeRoom at 133.2: the fix throws the pickaxe of 4 % and says the reserves in the request; the line (ROOM_RESERVE_CHECK=off, no words) the one of 51 %", async () => {
  for (const arm of ["fix", "line"] as const) {
    roomReserveKnobs.words = arm === "fix";
    roomReserveKnobs.check = arm === "fix" ? "on" : "off";
    try {
      const { bot, tossed } = fakeRoomBot(Z133, Z133_WORN, "the_nether");
      forgetRoom(bot);
      const m = model(["allium", "crimson_fungus", "smoker", "iron_pickaxe"]);
      setRoomAdvisor(bot, m.advisor);
      const events: string[] = [];
      const made = await makeRoom(ctxOf(bot, events), { asking: "collect 49 netherrack", wanted: ["netherrack"] });
      setRoomAdvisor(bot, null);
      assert.equal(made.freeAfter, 4, `${tossed.join("; ")}: ${made.skipped ?? ""}`);
      if (arm === "fix") {
        assert.ok(tossed.includes("iron_pickaxe 1 (10/250)"), tossed.join("; "));
        assert.ok(!tossed.some((t) => t.startsWith("iron_pickaxe 1 (128")));
        assert.ok(m.seen[0].reserves?.lines.includes("pickaxes: 2 wanted, 3 carried, 1 beyond: iron_pickaxe (uses 10/250)"));
      } else {
        assert.ok(tossed.includes("iron_pickaxe 1 (128/250)"), tossed.join("; "));
        assert.equal(m.seen[0].reserves, undefined);
      }
    } finally {
      roomReserveKnobs.words = true;
      roomReserveKnobs.check = "on";
    }
  }
});

test("dia1 reserves: an answer of reserves only throws nothing, is no 'kept everything', is said, and the same need waits 20f2's guard; a craft's net throws after it", async () => {
  // z22a at 102.7 after the fix's throw: two good pickaxes, the model naming an iron one again.
  const after = without(Z102, [13, 38, 43]);
  const { bot, tossed } = fakeRoomBot(after, Z102_WORN, "overworld");
  forgetRoom(bot);
  const m = model(["iron_pickaxe"]);
  setRoomAdvisor(bot, m.advisor);
  const events: string[] = [];
  const made = await makeRoom(ctxOf(bot, events), { asking: "mine a block", want: 8 });
  assert.equal(tossed.length, 0, "nothing thrown");
  assert.equal(made.final, false);
  assert.match(made.skipped ?? "", /^the model named only reserves the body keeps \(iron_pickaxe 1 \(pickaxes: 2 wanted, 2 carried\)\): nothing thrown out$/);
  assert.ok(events.some((e) => e.startsWith("room: mine a block: 6 free slots; the model named only reserves the body keeps (iron_pickaxe 1")), events.join("\n"));
  const again = await makeRoom(ctxOf(bot), { asking: "mine a block", want: 8 });
  assert.equal(roomRequests(bot).calls, 1, "not asked again at once");
  assert.match(again.skipped ?? "", /the model named only reserves the body keeps .*: not asked again yet$/);
  // A craft's result (20f2's net): the body throws the least needed after it, never a reserve's pickaxe.
  forgetRoom(bot);
  const net = await makeRoom(ctxOf(bot), { asking: "craft 4 stick", wanted: ["stick"], net: true, want: 8 });
  setRoomAdvisor(bot, null);
  assert.deepEqual(net.thrown, [{ item: "andesite", count: 3 }], "plain blocks under the kit's 32 as the last resort, as 10l's (no spoil, no tool beyond)");
  assert.ok(!tossed.some((t) => t.startsWith("iron_pickaxe") || t.startsWith("stone_pickaxe")));
  setEndRun(bot, false);
});

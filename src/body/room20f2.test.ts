// Round 20f2 (docs/phases/20f2.md): the owner's word of 2026-12-04 on 20f's five questions, the pure halves and
// makeRoom on a stand-in bot with z20d-s5's inventory (snap-58b554ce, server 5) at 420.9 min: 36 of 36 slots, between programs,
// the room's request refused by the task's cap of 40 (used up at 270.8; 113 needs refused from 286.5 to 499.8).
// - the cap gone (roomAdvisor.ts roomAdvisorKnobs.uncapped): the 41st request goes out;
// - the guard in its place (makeRoomKnobs.again): a request with no answer is not asked again for the same items within a minute;
// - the net (makeRoomKnobs.net): for a craft's result or a take's logs, the body's own throw after the model's word fails or
//   names nothing (spoil first, 10l's leastNeeded); never with no model;
// - the End run's rods and powder never thrown (makeRoomKnobs.endKeeps, roomChoice.ts END_RUN_KEEPS);
// - some wood always in the End run's overworld (legLogs.ts legLogsKnobs.always), not only on the leg with an eye.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { ModelRoomAdvisor, ROOM_CALLS_PER_TASK, roomAdvisorKnobs } from "../brain/roomAdvisor";
import { FakeLlmClient, callTool } from "../brain/llm/fakeClient";
import { setEndRun } from "./bowLock";
import { Mutex, type ActionContext } from "./context";
import { LEG_LOGS, judgeLegLogs, legLogsKnobs, type LegLogsWatch } from "./legLogs";
import { ROOM_SAME_AGAIN_MS, forgetRoom, makeRoom, makeRoomKnobs, roomNeedKey } from "./makeRoom";
import { END_RUN_KEEPS, leastNeeded, roomKitKnobs, setRoomAdvisor, throwOrder, type RoomAdvisor, type RoomRequest } from "./roomChoice";
import { woodReserveKnobs } from "./woodReserve";
import { craftRoomKnobs } from "./craftRoom";
import { sparePickaxeKnobs } from "./earlyGear";

// room1 (roomChoice.ts roomKitKnobs, bowKit.ts bowKitKnobs): this file pins 20f2's rules on its own inventories (real ones among them, with
// bones, spider eyes and leaf litter in them), so room1's 192, its junk first are at their line here; room1.test.ts measures them on
// the same inventories.
roomKitKnobs.plain = false;
roomKitKnobs.junkFirst = false;

/** z20d-s5 at 420.89 min (the state record), the worn iron set, a golden helmet carried, one shield in the off hand: 36 stacks. */
export const Z20D_421: Array<[string, number]> = [
  ["coal", 14], ["terracotta", 13], ["nether_bricks", 2], ["granite", 20], ["shield", 1], ["feather", 28], ["brown_wool", 3], ["furnace", 1], ["arrow", 24],
  ["string", 8], ["blaze_rod", 1], ["iron_ingot", 1], ["bone", 10], ["warped_roots", 3], ["stick", 1], ["rotten_flesh", 9], ["flint", 1], ["blackstone", 2],
  ["wheat_seeds", 2], ["cooked_beef", 1], ["soul_sand", 9], ["gold_ingot", 1], ["orange_terracotta", 1], ["crafting_table", 1], ["gold_nugget", 8],
  ["cooked_porkchop", 16], ["golden_helmet", 1], ["cobbled_deepslate", 9], ["stone_sword", 1], ["water_bucket", 1], ["bow", 1], ["chicken", 2], ["sandstone", 3],
  ["rabbit", 5], ["netherrack", 46], ["ender_eye", 16]
];

interface FakeItem {
  name: string;
  count: number;
  slot: number;
  type: number;
  stackSize: number;
}

function fakeBot(items: Array<[string, number]>): { bot: Bot; tossed: string[] } {
  const slots: Array<FakeItem | null> = new Array(46).fill(null);
  items.forEach(([name, count], i) => (slots[9 + i] = { name, count, slot: 9 + i, type: 1000 + i, stackSize: /shield|pickaxe|sword|bow|bucket|boat|helmet/.test(name) ? 1 : 64 }));
  const tossed: string[] = [];
  const bot = Object.assign(new EventEmitter(), {
    entity: { position: new Vec3(0.5, 64, 0.5), onGround: true, metadata: [], yaw: 0 },
    entities: {},
    players: {},
    health: 20,
    game: { dimension: "minecraft:overworld" },
    usingHeldItem: false,
    inventory: { inventoryStart: 9, inventoryEnd: 45, slots },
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
      return { answer, ms: 900, inputTokens: 2000, outputTokens: 80, ...(answer ? {} : { error: "the model timed out" }) };
    }
  };
}

const context = { goal: "Kill the ender dragon.", plan: "", step: "6. Find the stronghold", packs: [] };

test("20f2 the knobs: all on (the fix); the line is each off", () => {
  assert.deepEqual([roomAdvisorKnobs.uncapped, makeRoomKnobs.net, makeRoomKnobs.again, makeRoomKnobs.endKeeps, craftRoomKnobs.make, woodReserveKnobs.endRun, legLogsKnobs.always, legLogsKnobs.room, sparePickaxeKnobs.room], [true, true, true, true, true, true, true, true, true]);
  assert.equal(ROOM_SAME_AGAIN_MS, 60_000);
});

test("20f2 z20d-s5 at 420.9 min, between programs, the task's 40 requests used: the line got no answer and threw nothing; the fix asks and throws", async () => {
  for (const uncapped of [false, true]) {
    roomAdvisorKnobs.uncapped = uncapped;
    try {
      const { bot, tossed } = fakeBot(Z20D_421);
      forgetRoom(bot);
      const llm = new FakeLlmClient([callTool("throw_out", { items: [{ item: "rotten_flesh", count: 9 }, { item: "warped_roots", count: 3 }, { item: "bone", count: 10 }, { item: "soul_sand", count: 9 }], reason: "none of these serve the stronghold or the End" })]);
      const advisor = new ModelRoomAdvisor({ llm, signal: new AbortController().signal, context: () => context, count: () => undefined, trace: () => undefined });
      (advisor as unknown as { calls: number }).calls = ROOM_CALLS_PER_TASK;
      setRoomAdvisor(bot, advisor);
      const made = await makeRoom(ctxOf(bot), { asking: "between programs", quiet: true });
      if (!uncapped) {
        assert.deepEqual(tossed, [], "the line: nothing thrown");
        assert.match(made.skipped ?? "", /the task's 40 requests for room are used up/);
        assert.equal(llm.requests.length, 0);
      } else {
        assert.equal(llm.requests.length, 1, "the 41st request went out");
        assert.deepEqual(tossed, ["rotten_flesh 9", "warped_roots 3", "bone 10", "soul_sand 9"]);
        assert.equal(made.freeAfter, 4);
      }
      setRoomAdvisor(bot, null);
    } finally {
      roomAdvisorKnobs.uncapped = true;
    }
  }
});

test("20f2 the guard: a request with no answer is not asked again for the same items within a minute; other items are, a pearl's is, and after the minute again", async () => {
  const { bot, tossed } = fakeBot(Z20D_421);
  forgetRoom(bot);
  const seen: RoomRequest[] = [];
  setRoomAdvisor(bot, stub(null, seen));
  const first = await makeRoom(ctxOf(bot), { wanted: ["rabbit"], asking: "a rabbit lying with no slot for it" });
  assert.match(first.skipped ?? "", /no answer \(the model timed out\)/);
  const again = await makeRoom(ctxOf(bot), { wanted: ["rabbit"], asking: "a rabbit lying with no slot for it" });
  assert.equal(seen.length, 1, "the same rabbit not asked twice");
  assert.match(again.skipped ?? "", /^asked 0 s ago for the same \(rabbit\): the model gave no answer \(the model timed out\): not asked again yet$/);
  await makeRoom(ctxOf(bot), { wanted: ["rabbit_hide"], asking: "a rabbit_hide lying with no slot for it" });
  assert.equal(seen.length, 2, "another item is asked");
  // 10l's must (a pearl): asked whatever came before, the body's own throw after no answer.
  await makeRoom(ctxOf(bot), { wanted: ["rabbit"], asking: "a rabbit", must: true, want: 1 });
  assert.equal(seen.length, 3, "a must is asked all the same");
  assert.deepEqual(tossed, ["warped_roots 3"], "the must's own throw: spoil first");
  // The minute over: asked again.
  const realNow = Date.now;
  Date.now = () => realNow() + ROOM_SAME_AGAIN_MS + 1000;
  try {
    await makeRoom(ctxOf(bot), { wanted: ["rabbit"], asking: "a rabbit lying with no slot for it" });
  } finally {
    Date.now = realNow;
  }
  assert.equal(seen.length, 4, "after the minute, asked again");
  // The line (ROOM_SAME_AGAIN=off): asked again at once.
  makeRoomKnobs.again = false;
  try {
    const { bot: b2 } = fakeBot(Z20D_421);
    forgetRoom(b2);
    const seen2: RoomRequest[] = [];
    setRoomAdvisor(b2, stub(null, seen2));
    await makeRoom(ctxOf(b2), { wanted: ["rabbit"] });
    await makeRoom(ctxOf(b2), { wanted: ["rabbit"] });
    assert.equal(seen2.length, 2);
    setRoomAdvisor(b2, null);
  } finally {
    makeRoomKnobs.again = true;
  }
  assert.equal(roomNeedKey(["rabbit_hide", "rabbit", "rabbit"], "x"), "rabbit,rabbit_hide");
  assert.equal(roomNeedKey([], "between programs"), "between programs");
  setRoomAdvisor(bot, null);
});

test("20f2 the net: for a craft's result, the model asked first; its answer failing or naming nothing, the body throws the least needed (spoil first); never with no model; the line throws nothing", async () => {
  // The model fails.
  {
    const { bot, tossed } = fakeBot(Z20D_421);
    forgetRoom(bot);
    const seen: RoomRequest[] = [];
    setRoomAdvisor(bot, stub(null, seen));
    const events: string[] = [];
    const made = await makeRoom(ctxOf(bot, events), { wanted: ["stone_pickaxe"], asking: "craft 1 stone_pickaxe: no room for its result", net: true });
    assert.equal(seen.length, 1, "the model asked first");
    assert.deepEqual(tossed, ["warped_roots 3"]);
    assert.equal(made.freeAfter, 1);
    assert.match(made.reason, /^the body's own throw \(the model gave no answer \(the model timed out\)\): spoil no kit line names$/);
    assert.match(events.join("\n"), /room: craft 1 stone_pickaxe: no room for its result: threw out 3 warped_roots, free slots 0 to 1/);
    // Asked again for the same within the minute: not asked, the body's throw at once.
    const again = await makeRoom(ctxOf(bot), { wanted: ["stone_pickaxe"], asking: "craft 1 stone_pickaxe: no room for its result", net: true, want: 2 });
    assert.equal(seen.length, 1);
    assert.deepEqual(tossed, ["warped_roots 3", "rotten_flesh 9"]);
    assert.equal(again.freeAfter, 2);
    setRoomAdvisor(bot, null);
  }
  // The model names nothing (keeps everything): the craft gets the body's throw; a gathering keeps the model's word (no net).
  {
    const { bot, tossed } = fakeBot(Z20D_421);
    forgetRoom(bot);
    const seen: RoomRequest[] = [];
    setRoomAdvisor(bot, stub({ items: [], reason: "everything is End kit" }, seen));
    const made = await makeRoom(ctxOf(bot), { wanted: ["blaze_powder"], net: true });
    assert.deepEqual(tossed, ["warped_roots 3"]);
    assert.match(made.reason, /the model named nothing to throw \(everything is End kit\)/);
    const gathering = await makeRoom(ctxOf(bot), { wanted: ["rabbit"] });
    assert.equal(seen.length, 2, "the throw changed the things carried: asked again (8j's pause holds for the same things)");
    assert.match(gathering.skipped ?? "", /the model kept everything/);
    assert.deepEqual(tossed, ["warped_roots 3"], "a gathering's room: the model's word, no body throw");
    setRoomAdvisor(bot, null);
  }
  // No model at all: no room by guessing (8j), net or not.
  {
    const { bot, tossed } = fakeBot(Z20D_421);
    forgetRoom(bot);
    const made = await makeRoom(ctxOf(bot), { wanted: ["stick"], net: true });
    assert.deepEqual(tossed, []);
    assert.match(made.skipped ?? "", /no model to ask/);
  }
  // The line (ROOM_NET=off): nothing thrown when the model fails.
  makeRoomKnobs.net = false;
  try {
    const { bot, tossed } = fakeBot(Z20D_421);
    forgetRoom(bot);
    setRoomAdvisor(bot, stub(null));
    const made = await makeRoom(ctxOf(bot), { wanted: ["stick"], net: true });
    assert.deepEqual(tossed, []);
    assert.match(made.skipped ?? "", /the model gave no answer/);
    setRoomAdvisor(bot, null);
  } finally {
    makeRoomKnobs.net = true;
  }
  // 10l's least needed on the case's inventory: spoil first, the smallest stack (3 warped roots), never a rod, an eye or the powder.
  const stacks = Z20D_421.map(([name, count], i) => ({ slot: 9 + i, name, count }));
  assert.deepEqual(leastNeeded(stacks), { slot: 22, name: "warped_roots", count: 3, why: "spoil no kit line names" });
  assert.equal(leastNeeded(stacks.filter((s) => !["warped_roots", "rotten_flesh", "soul_sand"].includes(s.name)))?.name, "nether_bricks", "then plain blocks beyond the kit's 32 (the least wanted kind first)");
});

test("20f2 the End run: the room's throw never takes a blaze rod or blaze powder, whatever the model names; outside it, or with the knob off, the line's", async () => {
  assert.deepEqual([...END_RUN_KEEPS], ["blaze_rod", "blaze_powder"]);
  const inv: Array<[string, number]> = [...Z20D_421.filter(([n]) => n !== "stick"), ["blaze_powder", 6]];
  const answer = { items: [{ item: "blaze_rod", count: 1 }, { item: "blaze_powder", count: 6 }, { item: "rotten_flesh", count: 9 }], reason: "the eyes are made" };
  const order = throwOrder(answer, inv.map(([name, count], i) => ({ slot: 9 + i, name, count })), END_RUN_KEEPS);
  assert.deepEqual(order.tosses.map((t) => t.item), ["rotten_flesh"]);
  assert.deepEqual(order.kept, ["blaze_rod (never thrown in the End run)", "blaze_powder (never thrown in the End run)"]);
  for (const [endRun, keeps, thrown] of [[true, true, ["rotten_flesh 9"]], [false, true, ["blaze_rod 1", "blaze_powder 6", "rotten_flesh 9"]], [true, false, ["blaze_rod 1", "blaze_powder 6", "rotten_flesh 9"]]] as const) {
    makeRoomKnobs.endKeeps = keeps;
    try {
      const { bot, tossed } = fakeBot(inv);
      forgetRoom(bot);
      setEndRun(bot, endRun);
      setRoomAdvisor(bot, stub(answer));
      await makeRoom(ctxOf(bot), { asking: "between programs" });
      assert.deepEqual(tossed, [...thrown], `End run ${endRun}, knob ${keeps}`);
      setRoomAdvisor(bot, null);
      setEndRun(bot, false);
    } finally {
      makeRoomKnobs.endKeeps = true;
    }
  }
  // Rods and powder named alone in the End run: nothing thrown by the model's word; a craft's room gets the body's throw after it.
  const { bot, tossed } = fakeBot(inv);
  forgetRoom(bot);
  setEndRun(bot, true);
  setRoomAdvisor(bot, stub({ items: [{ item: "blaze_powder", count: 6 }], reason: "powder is spare" }));
  await makeRoom(ctxOf(bot), { wanted: ["ender_eye"], net: true });
  assert.deepEqual(tossed, ["warped_roots 3"]);
  setRoomAdvisor(bot, null);
  setEndRun(bot, false);
});

test("20f2 some wood always in the End run's overworld: under 4 logs' worth and a trunk in sight, taken with no eye too; the line only on the leg", () => {
  const base: LegLogsWatch = { endRun: true, dimension: "overworld", carried: { stick: 1, blaze_rod: 7 }, busy: false, calls: [], ownWood: false, free: true, fighting: false, now: 0, cutQuietUntil: 0, unsafe: () => null, trunk: () => ({ at: { x: 13422, y: 68, z: 17938 }, name: "acacia_log", distance: 8.6 }) };
  const call = judgeLegLogs({ ...base, anyStage: true });
  assert.equal(call?.want, LEG_LOGS);
  assert.match(call?.why ?? "", /^in the End run with 0 logs' worth of wood \(4 wanted always: a table, sticks, a pickaxe, arrows\): acacia_log in sight/);
  assert.match(call?.forWhat ?? "", /some wood always carried in the End run/);
  assert.equal(judgeLegLogs(base), null, "the line (LEG_LOGS_ALWAYS=off): no eye, no take");
  assert.equal(judgeLegLogs({ ...base, anyStage: true, carried: { oak_log: 3, oak_planks: 4 } }), null, "4 logs' worth carried: enough");
  assert.equal(judgeLegLogs({ ...base, anyStage: true, endRun: false }), null, "not the End run");
  assert.equal(judgeLegLogs({ ...base, anyStage: true, dimension: "the_nether" }), null, "the overworld's trees only");
  const leg = judgeLegLogs({ ...base, carried: { ender_eye: 13, stick: 1 } });
  assert.match(leg?.why ?? "", /^on the way to the stronghold with 0 logs' worth/);
  assert.equal(leg?.forWhat, undefined, "the leg's words as before");
});

// 8t: the request for room asked ahead (makeRoom.ts roomAhead): started when the free slots come down to ROOM_AHEAD_AT,
// kept with what it was asked about, thrown by at the need without a wait while it holds, asked again the old way when
// the step changed or what it names is gone or used; never a second request while one is out, never past the cap.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { FakeLlmClient, callTool } from "../brain/llm/fakeClient";
import { ModelRoomAdvisor, ROOM_CALLS_PER_TASK, roomAdvisorKnobs } from "../brain/roomAdvisor";
import { Mutex, type ActionContext } from "./context";
import { ROOM_AHEAD_AT, aheadAnswer, aheadStale, aheadWant, forgetRoom, freeSlotsOf, makeRoom, roomAhead, roomRequests, roomWantedBetween, watchRoomAhead, withRoomPurpose } from "./makeRoom";
import { ROOM_RESERVE, ROOM_WANT, roomKitKnobs, setRoomAdvisor, type RoomAdvisor, type RoomAnswer, type RoomRequest } from "./roomChoice";

// room1 (roomChoice.ts roomKitKnobs): this file pins 8t's request ahead on its own inventory (2 bones in it), so room1's junk
// first, which counts the junk as free and leaves it out of the request, and its 192 are at their line here; room1.test.ts
// measures the request ahead with them.
roomKitKnobs.plain = false;
roomKitKnobs.junkFirst = false;

/** 31 stacks: 5 free slots. */
const BASE: Array<[string, number]> = [
  ["cobblestone", 64], ["cobblestone", 14], ["oak_planks", 27], ["coal", 24], ["furnace", 16], ["raw_copper", 12], ["cooked_porkchop", 10], ["cobbled_deepslate", 9],
  ["dripstone_block", 7], ["arrow", 6], ["gravel", 6], ["oak_log", 5], ["diorite", 4], ["raw_gold", 4], ["cherry_door", 3], ["cooked_chicken", 3], ["feather", 3],
  ["shield", 1], ["shield", 1], ["bone", 2], ["oak_sapling", 2], ["raw_iron", 2], ["rotten_flesh", 2], ["birch_log", 1], ["black_wool", 1], ["bow", 1], ["bucket", 1],
  ["crafting_table", 1], ["iron_pickaxe", 1], ["stone_pickaxe", 1], ["wooden_pickaxe", 1]
];

const JUNK: RoomAnswer = { items: [{ item: "raw_copper", count: 12 }, { item: "dripstone_block", count: 7 }, { item: "diorite", count: 4 }], reason: "copper, dripstone and diorite serve no step" };

interface FakeItem {
  name: string;
  count: number;
  slot: number;
  type: number;
  stackSize: number;
}

let types = 2000;

/** A stand-in bot on open grass whose inventory can be filled and emptied, and whose changes are told as mineflayer's. */
function fakeBot(items: Array<[string, number]> = BASE): { bot: Bot; tossed: string[]; give: (name: string, count?: number) => void; take: (name: string, count: number) => void; onToss: Array<() => void> } {
  const slots: Array<FakeItem | null> = new Array(46).fill(null);
  const inventory = Object.assign(new EventEmitter(), { inventoryStart: 9, inventoryEnd: 45, slots });
  const tossed: string[] = [];
  const onToss: Array<() => void> = [];
  const put = (name: string, count: number): void => {
    const i = slots.findIndex((s, k) => k >= 9 && k < 45 && !s);
    if (i < 0) throw new Error("full");
    slots[i] = { name, count, slot: i, type: types++, stackSize: /shield|pickaxe|sword|bow|bucket|boat/.test(name) ? 1 : 64 };
    inventory.emit("updateSlot", i, null, slots[i]);
  };
  for (const [name, count] of items) put(name, count);
  const emitter = new EventEmitter();
  const bot = Object.assign(emitter, {
    entity: { position: new Vec3(0.5, 64, 0.5), onGround: true, metadata: [], yaw: 0 },
    entities: {},
    players: {},
    health: 20,
    game: { dimension: "minecraft:overworld" },
    usingHeldItem: false,
    inventory,
    blockAt: (p: Vec3) => ({ name: p.y < 64 ? "grass_block" : "air", boundingBox: p.y < 64 ? "block" : "empty", position: p }),
    look: async () => undefined,
    deactivateItem: () => undefined,
    tossStack: async (item: FakeItem) => {
      tossed.push(`${item.name} ${item.count}`);
      slots[item.slot] = null;
      for (const f of onToss) f();
    },
    toss: async (type: number, _meta: unknown, count: number) => {
      const item = slots.find((s) => s?.type === type);
      if (!item) return;
      tossed.push(`${item.name} ${count} of ${item.count}`);
      item.count -= count;
      if (item.count <= 0) slots[item.slot] = null;
      for (const f of onToss) f();
    },
    world: { raycast: () => null }
  });
  const take = (name: string, count: number): void => {
    let left = count;
    for (const s of slots) {
      if (!s || s.name !== name || left <= 0) continue;
      const n = Math.min(left, s.count);
      s.count -= n;
      left -= n;
      if (s.count === 0) slots[s.slot] = null;
    }
  };
  return { bot: bot as unknown as Bot, tossed, give: (name, count = 1) => put(name, count), take, onToss };
}

function ctxOf(bot: Bot, events: string[] = []): ActionContext {
  return { bot, signal: new AbortController().signal, hand: new Mutex(), activity: { fighting: false }, report: (e) => events.push(e.type === "reflex" ? `${e.name}: ${e.detail}` : e.type) };
}

/** A stub advisor: its answer by the request, after `delayMs`; the stamp, when given, read each time. */
function stub(answer: (request: RoomRequest, n: number) => RoomAnswer | null, delayMs = 20, stamp?: () => string): { advisor: RoomAdvisor; seen: RoomRequest[] } {
  const seen: RoomRequest[] = [];
  const advisor: RoomAdvisor = {
    advise: async (request) => {
      seen.push(request);
      await new Promise((r) => setTimeout(r, delayMs));
      const a = answer(request, seen.length);
      return { answer: a, ms: delayMs, inputTokens: 1500, outputTokens: 60, ...(a ? {} : { error: "the model is down" }) };
    },
    ...(stamp ? { stamp } : {})
  };
  return { advisor, seen };
}

const until = async (what: () => boolean, ms = 2000): Promise<void> => {
  const t0 = Date.now();
  while (!what()) {
    if (Date.now() - t0 > ms) throw new Error("waited too long");
    await new Promise((r) => setTimeout(r, 5));
  }
};

const events = (bot: Bot): Array<Record<string, unknown>> => {
  const out: Array<Record<string, unknown>> = [];
  bot.on("room_made" as never, ((d: Record<string, unknown>) => out.push(d)) as never);
  return out;
};

test("the margin: asked ahead at ROOM_AHEAD_AT free slots, two more than a gathering's need, and asked to free as many as the need would", () => {
  assert.equal(ROOM_AHEAD_AT, ROOM_RESERVE + 1);
  // A gathering asks at the need with ROOM_RESERVE - 1 free for ROOM_WANT free: the request ahead frees as many.
  assert.equal(aheadWant(3) - 3, ROOM_WANT - (ROOM_RESERVE - 1));
  assert.equal(aheadWant(1), ROOM_WANT);
  assert.equal(aheadWant(0), ROOM_WANT, "never fewer than the need's");
});

test("ahead: not with room, started at the margin with the inventory as it is, the call's purpose and what it gathers; no second while out; kept once answered", async () => {
  const { bot, give, tossed } = fakeBot();
  forgetRoom(bot);
  const s = stub(() => JUNK, 30);
  setRoomAdvisor(bot, s.advisor);
  await withRoomPurpose(bot, { asking: "mc.gatherFood (to 16 meals)", wanted: ["mutton", "beef"] }, async () => {
    assert.equal(freeSlotsOf(bot), 5);
    assert.equal(roomAhead(bot), false, "5 free: not yet");
    give("mutton");
    assert.equal(roomAhead(bot), false, "4 free: not yet");
    give("white_wool");
    assert.equal(freeSlotsOf(bot), ROOM_AHEAD_AT);
    assert.equal(roomAhead(bot), true, "3 free: asked ahead");
    assert.equal(roomAhead(bot), false, "no second request while one is out");
    give("beef");
    assert.equal(roomAhead(bot), false, "nor at 2 free");
    assert.equal(s.seen.length, 1);
    const r = s.seen[0];
    assert.equal(r.asking, "mc.gatherFood (to 16 meals)");
    assert.deepEqual(r.wanted, ["mutton", "beef"]);
    assert.equal(r.free, 3);
    assert.equal(r.slotsWanted, aheadWant(3));
    assert.equal(r.slots.length, 33, "the inventory as it was when asked");
    assert.deepEqual(roomRequests(bot), { calls: 1, pending: true, ahead: "out" });
    await until(() => roomRequests(bot).ahead === "kept");
    assert.equal(roomAhead(bot), false, "kept: not asked again");
    assert.equal(s.seen.length, 1);
    assert.deepEqual(tossed, [], "nothing thrown ahead");
  });
  setRoomAdvisor(bot, null);
});

test("ahead, used at the need: thrown by at once with no wait and no second request; the trace says it was asked ahead; nothing asked while it throws", async () => {
  const { bot, give, tossed, onToss } = fakeBot();
  forgetRoom(bot);
  const s = stub(() => JUNK, 30);
  setRoomAdvisor(bot, s.advisor);
  const seen = events(bot);
  const during: boolean[] = [];
  onToss.push(() => during.push(roomAhead(bot)));
  const made = await withRoomPurpose(bot, { asking: "mc.gatherFood (to 16 meals)", wanted: ["mutton", "beef"] }, async () => {
    give("mutton");
    give("white_wool");
    assert.ok(roomAhead(bot));
    await until(() => roomRequests(bot).ahead === "kept");
    give("beef");
    give("leather");
    assert.equal(freeSlotsOf(bot), 1);
    return makeRoom(ctxOf(bot), { away: [{ x: 10, y: 64, z: 0 }] });
  });
  assert.equal(s.seen.length, 1, "no request at the need");
  assert.deepEqual(tossed.slice().sort(), ["diorite 4", "dripstone_block 7", "raw_copper 12"]);
  assert.deepEqual(made.thrown.map((t) => t.item).sort(), ["diorite", "dripstone_block", "raw_copper"]);
  assert.equal(made.freeAfter, 4, "as 8j's at the need: ROOM_WANT free");
  assert.equal(made.waitedMs ?? 0, 0);
  assert.ok(during.length === 3 && during.every((x) => !x), "nothing asked ahead while it throws");
  assert.equal(seen.length, 1);
  assert.equal(seen[0].waitedMs, 0);
  assert.deepEqual((seen[0].ahead as Record<string, unknown>).free, 3);
  assert.equal((seen[0].ahead as Record<string, unknown>).dropped, undefined);
  assert.deepEqual(roomRequests(bot), { calls: 1, pending: false, ahead: "none" });
  setRoomAdvisor(bot, null);
});

test("ahead, still out at the need: waited for (the rest of its time only), then thrown by; no second request", async () => {
  const { bot, give, tossed } = fakeBot();
  forgetRoom(bot);
  const s = stub(() => JUNK, 300);
  setRoomAdvisor(bot, s.advisor);
  give("mutton");
  give("white_wool");
  assert.ok(roomAhead(bot));
  await new Promise((r) => setTimeout(r, 150));
  give("beef");
  give("leather");
  const made = await makeRoom(ctxOf(bot));
  assert.equal(s.seen.length, 1);
  assert.equal(tossed.length, 3);
  assert.ok((made.waitedMs ?? 0) > 50 && (made.waitedMs ?? 0) < 290, `waited ${made.waitedMs} ms of the request's 300`);
  setRoomAdvisor(bot, null);
});

test("ahead, the step changed: dropped; the need asks again the old way and throws by the new answer", async () => {
  const { bot, give, tossed } = fakeBot();
  forgetRoom(bot);
  let step = "1. Finish the Nether kit";
  const s = stub((_r, n) => (n === 1 ? JUNK : { items: [{ item: "rotten_flesh", count: 2 }, { item: "oak_sapling", count: 2 }, { item: "gravel", count: 6 }], reason: "of no use to the new step" }), 20, () => step);
  setRoomAdvisor(bot, s.advisor);
  const seen = events(bot);
  give("mutton");
  give("white_wool");
  assert.ok(roomAhead(bot));
  await until(() => roomRequests(bot).ahead === "kept");
  step = "2. Build the portal";
  give("beef");
  give("leather");
  const made = await makeRoom(ctxOf(bot));
  assert.equal(s.seen.length, 2, "asked again at the need");
  assert.equal(s.seen[1].free, 1);
  assert.equal(s.seen[1].slotsWanted, ROOM_WANT, "the old way's request");
  assert.deepEqual(tossed.slice().sort(), ["gravel 6", "oak_sapling 2", "rotten_flesh 2"]);
  assert.ok((made.waitedMs ?? 0) >= 15);
  assert.equal((seen[0].ahead as Record<string, unknown>).dropped, "the step changed since");
  setRoomAdvisor(bot, null);
});

test("ahead, the step changed before the need: dropped and asked anew ahead at the next change of the inventory", async () => {
  const { bot, give } = fakeBot();
  forgetRoom(bot);
  let step = "1. Finish the Nether kit";
  const s = stub(() => JUNK, 10, () => step);
  setRoomAdvisor(bot, s.advisor);
  give("mutton");
  give("white_wool");
  assert.ok(roomAhead(bot));
  await until(() => roomRequests(bot).ahead === "kept");
  assert.equal(roomAhead(bot), false, "the same step: kept");
  step = "2. Build the portal";
  assert.equal(roomAhead(bot), true, "a new step: asked anew");
  assert.equal(s.seen.length, 2);
  setRoomAdvisor(bot, null);
});

test("ahead, an item named gone or used since: dropped, asked again at the need; one named with all that was carried is all of it now", async () => {
  {
    const { bot, give, take, tossed } = fakeBot();
    forgetRoom(bot);
    const s = stub((_r, n) => (n === 1 ? JUNK : { items: [{ item: "rotten_flesh", count: 2 }], reason: "r" }), 10);
    setRoomAdvisor(bot, s.advisor);
    const seen = events(bot);
    give("mutton");
    give("white_wool");
    assert.ok(roomAhead(bot));
    await until(() => roomRequests(bot).ahead === "kept");
    take("diorite", 2);
    give("beef");
    give("leather");
    await makeRoom(ctxOf(bot));
    assert.equal(s.seen.length, 2, "asked again");
    assert.deepEqual(tossed, ["rotten_flesh 2"]);
    assert.equal((seen[0].ahead as Record<string, unknown>).dropped, "diorite: 4 named, 2 carried now");
    setRoomAdvisor(bot, null);
  }
  {
    const { bot, give, tossed } = fakeBot();
    forgetRoom(bot);
    const s = stub(() => JUNK, 10);
    setRoomAdvisor(bot, s.advisor);
    give("mutton");
    give("white_wool");
    assert.ok(roomAhead(bot));
    await until(() => roomRequests(bot).ahead === "kept");
    give("raw_copper", 3);
    give("beef");
    await makeRoom(ctxOf(bot));
    assert.equal(s.seen.length, 1, "more of a named item is no reason to ask again");
    assert.deepEqual(tossed.filter((t) => t.startsWith("raw_copper")).sort(), ["raw_copper 12", "raw_copper 3"], "all of the copper, as named");
    setRoomAdvisor(bot, null);
  }
});

test("aheadStale and aheadAnswer: another advisor, no answer, an item now gathered that was not then; the counts carried over", () => {
  const a = stub(() => JUNK).advisor;
  const b = stub(() => JUNK).advisor;
  const request = { wanted: ["mutton"] } as unknown as RoomRequest;
  const carried = { raw_copper: 12, dripstone_block: 7, diorite: 4, cobblestone: 78 };
  const stacks = [{ name: "raw_copper", count: 12 }, { name: "dripstone_block", count: 7 }, { name: "diorite", count: 4 }, { name: "cobblestone", count: 78 }];
  const outcome = { answer: JUNK, tokens: { in: 0, out: 0 }, ms: 10 };
  const ahead = { advisor: a, stamp: null, carried, outcome, request };
  assert.equal(aheadStale(ahead, a, stacks, ["mutton"]), null);
  assert.equal(aheadStale(ahead, b, stacks, []), "asked of another task's model");
  assert.match(aheadStale({ ...ahead, outcome: { ...outcome, answer: null, error: "timeout" } }, a, stacks, []) ?? "", /^no answer \(timeout\)/);
  assert.equal(aheadStale(ahead, a, stacks, ["diorite"]), "diorite is what the bot gathers now");
  const partial = { ...ahead, outcome: { ...outcome, answer: { items: [{ item: "cobblestone", count: 64 }], reason: "" } } };
  assert.equal(aheadStale(partial, a, [{ name: "cobblestone", count: 70 }], []), null, "64 of 70: still there");
  assert.equal(aheadStale(partial, a, [{ name: "cobblestone", count: 60 }], []), "cobblestone: 64 named, 60 carried now");
  assert.deepEqual(aheadAnswer(partial, [{ name: "cobblestone", count: 90 }]).items, [{ item: "cobblestone", count: 64 }], "part of it stays a part");
  assert.deepEqual(aheadAnswer(ahead, [{ name: "raw_copper", count: 15 }, { name: "dripstone_block", count: 7 }, { name: "diorite", count: 4 }]).items, [{ item: "raw_copper", count: 15 }, { item: "dripstone_block", count: 7 }, { item: "diorite", count: 4 }]);
});

test("ahead, the model kept everything: nothing thrown at the need, not asked again about the same things carried, nor ahead", async () => {
  const { bot, give, tossed } = fakeBot();
  forgetRoom(bot);
  const s = stub(() => ({ items: [], reason: "everything serves the task" }), 10);
  setRoomAdvisor(bot, s.advisor);
  give("mutton");
  give("white_wool");
  assert.ok(roomAhead(bot));
  await until(() => roomRequests(bot).ahead === "kept");
  give("beef");
  give("leather");
  const made = await makeRoom(ctxOf(bot));
  assert.deepEqual(tossed, []);
  assert.equal(made.final, true);
  assert.match(made.skipped ?? "", /kept everything \(everything serves the task\)/);
  assert.equal(roomAhead(bot), false, "the same things carried: the 8j pause");
  assert.match((await makeRoom(ctxOf(bot))).skipped ?? "", /nothing to spare/);
  assert.equal(s.seen.length, 1);
  setRoomAdvisor(bot, null);
});

test("ahead, no model or another task's: nothing asked; an answer of an old advisor is not used", async () => {
  const { bot, give, tossed } = fakeBot();
  forgetRoom(bot);
  give("mutton");
  give("white_wool");
  assert.equal(roomAhead(bot), false, "no model");
  const old = stub(() => JUNK, 10);
  setRoomAdvisor(bot, old.advisor);
  assert.ok(roomAhead(bot));
  await until(() => roomRequests(bot).ahead === "kept");
  const fresh = stub(() => ({ items: [{ item: "gravel", count: 6 }], reason: "r" }), 10);
  setRoomAdvisor(bot, fresh.advisor);
  give("beef");
  give("leather");
  await makeRoom(ctxOf(bot));
  assert.equal(fresh.seen.length, 1);
  assert.deepEqual(tossed, ["gravel 6"]);
  setRoomAdvisor(bot, null);
});

test("between programs: the chore waits while a request ahead is out, and throws by its answer once it is in", async () => {
  const { bot, give, tossed } = fakeBot();
  forgetRoom(bot);
  const s = stub(() => JUNK, 40);
  setRoomAdvisor(bot, s.advisor);
  give("mutton");
  give("white_wool");
  assert.ok(roomAhead(bot));
  give("beef");
  assert.equal(roomWantedBetween(bot), null, "a request is out");
  await until(() => roomRequests(bot).ahead === "kept");
  assert.match(roomWantedBetween(bot) ?? "", /^2 free slots/);
  const made = await makeRoom(ctxOf(bot), { asking: "between programs", quiet: true });
  assert.equal(made.thrown.length, 3);
  assert.equal(s.seen.length, 1);
  assert.equal(tossed.length, 3);
  setRoomAdvisor(bot, null);
});

test("the watcher: a burst of inventory changes looks once; the request goes out at the margin", async () => {
  const { bot, give } = fakeBot();
  forgetRoom(bot);
  const s = stub(() => JUNK, 10);
  setRoomAdvisor(bot, s.advisor);
  watchRoomAhead(bot);
  give("mutton");
  await new Promise((r) => setImmediate(r));
  assert.equal(s.seen.length, 0, "4 free");
  give("white_wool");
  give("beef");
  give("leather");
  await new Promise((r) => setImmediate(r));
  assert.equal(s.seen.length, 1, "one request for the burst");
  assert.equal(s.seen[0].free, 1, "the inventory as it was when looked at");
  setRoomAdvisor(bot, null);
});

test("the cap: requests ahead and at the need together never reach the model more than ROOM_CALLS_PER_TASK times a task", async (t) => {
  // 20f2 (roomAdvisor.ts roomAdvisorKnobs.uncapped): the cap is gone; this pins the line's (ROOM_UNCAPPED=off).
  roomAdvisorKnobs.uncapped = false;
  t.after(() => {
    roomAdvisorKnobs.uncapped = true;
  });
  const answers = Array.from({ length: ROOM_CALLS_PER_TASK + 20 }, () => callTool("throw_out", { items: [{ item: "gravel", count: 6 }], reason: "r" }));
  const llm = new FakeLlmClient(answers);
  let step = 0;
  const advisor = new ModelRoomAdvisor({ llm, signal: new AbortController().signal, context: () => ({ goal: "g", plan: "", step: `${step}. s`, packs: [] }), count: () => undefined, trace: () => undefined });
  const { bot, give, take, tossed } = fakeBot();
  forgetRoom(bot);
  setRoomAdvisor(bot, advisor);
  const toTheNeed = async (stale: boolean): Promise<void> => {
    give("beef");
    give("leather");
    if (stale) step += 1;
    await makeRoom(ctxOf(bot));
    for (const k of ["beef", "leather"]) take(k, 1);
    if (!bot.inventory.slots.some((s) => s?.name === "gravel")) give("gravel", 6);
  };
  give("mutton");
  give("white_wool");
  // Two rounds the whole way: asked ahead, thrown by at the need; then asked ahead, the step changed, asked at the need.
  for (const stale of [false, true]) {
    assert.ok(roomAhead(bot));
    await until(() => !roomRequests(bot).pending);
    await toTheNeed(stale);
  }
  assert.equal(llm.requests.length, 3);
  // Then the step moving on again and again at the margin: each time asked anew ahead, up to the cap.
  for (let round = 0; round < ROOM_CALLS_PER_TASK + 10; round++) {
    step += 1;
    roomAhead(bot);
    await until(() => !roomRequests(bot).pending);
  }
  assert.equal(llm.requests.length, ROOM_CALLS_PER_TASK);
  // At the need past the cap: no answer ahead, none asked: nothing thrown, no call.
  const before = tossed.length;
  await toTheNeed(false);
  assert.equal(tossed.length, before);
  assert.equal(llm.requests.length, ROOM_CALLS_PER_TASK);
  assert.equal(advisor.used(), ROOM_CALLS_PER_TASK);
  setRoomAdvisor(bot, null);
});

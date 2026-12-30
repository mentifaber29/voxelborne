// 8j: room in a full inventory, the model's word on what goes (roomChoice.ts, makeRoom.ts). The body only checks that
// what it is told to throw is carried, in that count; it throws nothing by guessing (no model, no answer, an empty one).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { Mutex, type ActionContext } from "./context";
import { forgetRoom, makeRoom, makeRoomKnobs, roomForItem, roomLine, roomThrownSince, roomWantedBetween, roomYaw, withRoomPurpose } from "./makeRoom";
import { ROOM_RESERVE, ROOM_WANT, kitLines, roomKitKnobs, setRoomAdvisor, slotsFreed, throwOrder, type RoomAdvisor, type RoomRequest } from "./roomChoice";
import { bowKitKnobs } from "./bowKit";

// room1 (roomChoice.ts roomKitKnobs, bowKit.ts bowKitKnobs): this file pins 8j's request and throw and the kit lines on its own inventories (real ones among them, with
// bones, spider eyes and leaf litter in them), so room1's 192, its junk first and the End line's bow words are at their line here; room1.test.ts measures them on
// the same inventories.
roomKitKnobs.plain = false;
roomKitKnobs.junkFirst = false;
bowKitKnobs.anywhere = false;
bowKitKnobs.string = false;

/** z2g-s3's inventory at 49.2 min (36 of 36 slots), slot by slot from 9. */
export const Z2G_S3: Array<[string, number]> = [
  ["cobblestone", 64], ["cobblestone", 14], ["oak_planks", 27], ["coal", 24], ["furnace", 16], ["raw_copper", 12], ["cooked_porkchop", 10], ["cobbled_deepslate", 9],
  ["dripstone_block", 7], ["arrow", 6], ["gravel", 6], ["oak_log", 5], ["diorite", 4], ["raw_gold", 4], ["cherry_door", 3], ["cooked_chicken", 3], ["feather", 3],
  ["shield", 1], ["shield", 1], ["bone", 2], ["oak_sapling", 2], ["raw_iron", 2], ["rotten_flesh", 2], ["birch_log", 1], ["black_wool", 1], ["bow", 1], ["bucket", 1],
  ["cherry_log", 1], ["crafting_table", 1], ["iron_pickaxe", 1], ["leaf_litter", 1], ["oak_boat", 1], ["stone_pickaxe", 1], ["stone_sword", 1], ["torch", 1], ["wooden_pickaxe", 1]
];

const stacks = Z2G_S3.map(([name, count], i) => ({ slot: 9 + i, name, count }));

test("throwOrder: only what is carried, at most its count, the smallest stacks whole first so that each frees its slot", () => {
  const order = throwOrder({ items: [{ item: "raw_copper", count: 12 }, { item: "minecraft:oak_sapling", count: 2 }, { item: "cocoa_beans", count: 5 }, { item: "cobblestone", count: 30 }, { item: "leaf_litter", count: 9 }], reason: "r" }, stacks);
  assert.deepEqual(order.refused, ["cocoa_beans: not carried"]);
  assert.deepEqual(order.clipped, ["leaf_litter: 9 asked, 1 carried"]);
  assert.deepEqual(
    order.tosses.map((t) => `${t.slot} ${t.item} ${t.count} ${t.whole ? "whole" : "part"}`),
    ["14 raw_copper 12 whole", "29 oak_sapling 2 whole", "10 cobblestone 14 whole", "9 cobblestone 16 part", "39 leaf_litter 1 whole"]
  );
  assert.equal(slotsFreed(order.tosses), 4, "the 16 of the 64 cobblestone free no slot");
  assert.deepEqual(throwOrder({ items: [], reason: "all needed" }, stacks).tosses, [], "an empty answer throws nothing");
  assert.deepEqual(throwOrder({ items: [{ item: "furnace", count: 0 }, { item: "", count: 3 }], reason: "" }, stacks).tosses, [], "no count, no name: nothing");
});

test("the kit lines the request carries: the Nether set and kit, the wood reserve, doors, pickaxes, the bed, food, the End's things", () => {
  const kit = kitLines().join("\n");
  // 18j (woodReserve.ts WOOD_START): the first gathering and a restock 26 logs (104; wood1, 24 before it), 16 (64) on the line.
  for (const words of [/golden helmet/, /3 shields, 2 boats/, /104 planks' worth \(26 logs/, /never under 32/, /[Dd]oors/, /two of stone or better/, /never the last pickaxes thrown/, /[Ii]ron ingots and raw iron already carried/, /Gold: the golden helmet and the raw gold, gold ingots and gold nuggets already carried, kept/, /bed/, /meals/, /no count of arrows is needed/]) assert.match(kit, words);
  // 11k, the owner's word (2026-11-26): the End needs no count of arrows; the feathers carried are kept for them.
  assert.doesNotMatch(kit, /\d+ arrows/);
  assert.match(kit, /the bow, the arrows and the feathers carried/);
  assert.equal(ROOM_RESERVE, 2);
  assert.ok(ROOM_WANT > ROOM_RESERVE);
});

// ---- makeRoom on a stand-in bot --------------------------------------------------------------------

interface FakeItem {
  name: string;
  count: number;
  slot: number;
  type: number;
  stackSize: number;
}

function fakeBot(items: Array<[string, number]>, open = true): { bot: Bot; tossed: string[] } {
  const slots: Array<FakeItem | null> = new Array(46).fill(null);
  items.forEach(([name, count], i) => (slots[9 + i] = { name, count, slot: 9 + i, type: 1000 + i, stackSize: name === "shield" || /pickaxe|sword|bow|bucket|boat/.test(name) ? 1 : 64 }));
  const tossed: string[] = [];
  const emitter = new EventEmitter();
  const bot = Object.assign(emitter, {
    entity: { position: new Vec3(0.5, 64, 0.5), onGround: true, metadata: [], yaw: 0 },
    entities: {},
    players: {},
    health: 20,
    game: { dimension: "minecraft:overworld" },
    usingHeldItem: false,
    inventory: { inventoryStart: 9, inventoryEnd: 45, slots },
    blockAt: (p: Vec3) => ({ name: p.y < 64 ? "grass_block" : "air", boundingBox: p.y < 64 || !open ? "block" : "empty", position: p }),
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
      return { answer, ms: 1200, inputTokens: 1500, outputTokens: 60, ...(answer ? {} : { error: "the model is down" }) };
    }
  };
}

test("makeRoom: no model, nothing thrown (no guessing), and it says so", async () => {
  const { bot, tossed } = fakeBot(Z2G_S3);
  const made = await makeRoom(ctxOf(bot));
  assert.deepEqual(tossed, []);
  assert.equal(made.final, true);
  assert.match(made.skipped ?? "", /no model to ask what can go/);
  assert.match(roomLine(bot, 0) ?? "", /^ROOM \(0 free slots\): no model to ask what can go/);
});

test("makeRoom: the request names the purpose and what is gathered, the slots and the kit; the answer's items thrown, in that count, once each", async () => {
  const { bot, tossed } = fakeBot(Z2G_S3);
  forgetRoom(bot);
  const seen: RoomRequest[] = [];
  setRoomAdvisor(bot, stub({ items: [{ item: "raw_copper", count: 12 }, { item: "oak_sapling", count: 2 }, { item: "leaf_litter", count: 1 }, { item: "wooden_pickaxe", count: 1 }, { item: "cocoa_beans", count: 3 }], reason: "copper, saplings, leaf litter and a wooden pickaxe serve no step of the dragon run" }, seen));
  const events: string[] = [];
  const t0 = Date.now();
  const made = await withRoomPurpose(bot, { asking: "mc.gatherFood (to 16 meals)", wanted: ["mutton", "beef"] }, () => makeRoom(ctxOf(bot, events), { wanted: ["mutton"], away: [{ x: 10, y: 64, z: 0 }] }));
  assert.equal(seen.length, 1);
  const r = seen[0];
  assert.equal(r.asking, "mc.gatherFood (to 16 meals)");
  assert.deepEqual(r.wanted, ["mutton", "beef"]);
  assert.equal(r.free, 0);
  assert.equal(r.slotsWanted, ROOM_WANT);
  assert.equal(r.slots.length, 36);
  assert.ok(r.kit.length >= 5);
  assert.deepEqual(tossed, ["raw_copper 12", "oak_sapling 2", "leaf_litter 1", "wooden_pickaxe 1"]);
  assert.deepEqual(made.thrown, [{ item: "raw_copper", count: 12 }, { item: "oak_sapling", count: 2 }, { item: "leaf_litter", count: 1 }, { item: "wooden_pickaxe", count: 1 }]);
  assert.equal(made.freeAfter, 4);
  assert.match(events[0], /^room: mc\.gatherFood \(to 16 meals\): threw out 12 raw_copper, 2 oak_sapling, 1 leaf_litter, 1 wooden_pickaxe, free slots 0 to 4 \(the model: copper.*\); named but not carried: cocoa_beans: not carried$/);
  assert.match(roomThrownSince(bot, t0) ?? "", /^threw out 12 raw_copper.*\(the model: copper/);
  assert.ok(roomForItem(bot, "mutton"));
  assert.match(roomLine(bot, 4) ?? "", /^ROOM: \d+ s ago it threw out 12 raw_copper/);
  setRoomAdvisor(bot, null);
});

test("makeRoom: the model keeps everything: nothing thrown, not asked again about the same things carried", async () => {
  const { bot, tossed } = fakeBot(Z2G_S3);
  forgetRoom(bot);
  const seen: RoomRequest[] = [];
  setRoomAdvisor(bot, stub({ items: [], reason: "everything carried serves the task" }, seen));
  const first = await makeRoom(ctxOf(bot));
  const again = await makeRoom(ctxOf(bot));
  assert.deepEqual(tossed, []);
  assert.equal(seen.length, 1, "the second time not asked");
  assert.equal(first.final, true);
  assert.match(first.skipped ?? "", /kept everything \(everything carried serves the task\)/);
  assert.match(again.skipped ?? "", /nothing to spare/);
  setRoomAdvisor(bot, null);
});

test("makeRoom: no answer (the call failed): nothing thrown, asked again later", async () => {
  const { bot, tossed } = fakeBot(Z2G_S3);
  forgetRoom(bot);
  const seen: RoomRequest[] = [];
  setRoomAdvisor(bot, stub(null, seen));
  // 20f2 (makeRoomKnobs.again): the line asked again at once; with the guard the same need waits ROOM_SAME_AGAIN_MS (room20f2.test.ts).
  makeRoomKnobs.again = false;
  try {
    const made = await makeRoom(ctxOf(bot));
    await makeRoom(ctxOf(bot));
    assert.deepEqual(tossed, []);
    assert.equal(made.final, false);
    assert.match(made.skipped ?? "", /no answer \(the model is down\)/);
    assert.equal(seen.length, 2);
  } finally {
    makeRoomKnobs.again = true;
    setRoomAdvisor(bot, null);
  }
});

test("makeRoom: nowhere to throw (walled in): the model is not asked, nothing thrown", async () => {
  const { bot, tossed } = fakeBot(Z2G_S3, false);
  forgetRoom(bot);
  const seen: RoomRequest[] = [];
  setRoomAdvisor(bot, stub({ items: [{ item: "raw_copper", count: 12 }], reason: "r" }, seen));
  const made = await makeRoom(ctxOf(bot));
  assert.deepEqual(tossed, []);
  assert.equal(seen.length, 0);
  assert.match(made.skipped ?? "", /no room round the bot to throw into/);
  setRoomAdvisor(bot, null);
});

test("roomYaw: away from what the bot goes for next, never into water", () => {
  // Open all round on grass, water to the west (x < 0).
  const world = (water: boolean) => ({
    entity: { position: new Vec3(0.5, 64, 0.5) },
    blockAt: (p: Vec3) => (p.y < 64 ? { name: water && p.x < 0 ? "water" : "grass_block", boundingBox: water && p.x < 0 ? "empty" : "block" } : { name: "air", boundingBox: "empty" })
  }) as never;
  const yaw = roomYaw(world(false), [{ x: 10.5, y: 64, z: 0.5 }]);
  assert.ok(yaw !== null);
  // The prey to the east (+x): thrown west (-x is yaw +pi/2).
  assert.ok(-Math.sin(yaw!) < -0.99, `thrown west, yaw ${yaw}`);
  const dry = roomYaw(world(true), [{ x: 10.5, y: 64, z: 0.5 }]);
  assert.ok(dry !== null && -Math.sin(dry) >= -1e-9, `not into the water to the west, yaw ${dry}`);
});

test("between programs: asked at the reserve with a model to ask, not with room, not without a model, not again after nothing to spare", async () => {
  const { bot } = fakeBot(Z2G_S3);
  forgetRoom(bot);
  assert.equal(roomWantedBetween(bot), null, "no model");
  const seen: RoomRequest[] = [];
  setRoomAdvisor(bot, stub({ items: [], reason: "all needed" }, seen));
  assert.match(roomWantedBetween(bot) ?? "", /^0 free slots: the model asked what can go$/);
  await makeRoom(ctxOf(bot), { asking: "between programs" });
  assert.equal(roomWantedBetween(bot), null, "the same things carried, nothing to spare a moment ago");
  const roomy = fakeBot(Z2G_S3.slice(0, 30)).bot;
  setRoomAdvisor(roomy, stub({ items: [], reason: "" }));
  assert.equal(roomWantedBetween(roomy), null, "6 free");
  setRoomAdvisor(bot, null);
  setRoomAdvisor(roomy, null);
});

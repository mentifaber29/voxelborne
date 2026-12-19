// throw1 (makeRoom.ts makeRoomKnobs.back; docs/phases/throw1.md): what the model named to throw and the bot picked up again is thrown
// again by the body at the next need, without the model, in the same step; and away from where it came back. Toby's coal vein of
// 2026-12-15: four needs in 100 s, the model asked each time and naming the same 192 dirt, each throw picked up again.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { Mutex, type ActionContext } from "./context";
import { BACK_WHY, ROOM_BACK_MS, backAwayOf, backStacks, forgetRoom, makeRoom, makeRoomKnobs, namedMemory, roomLine } from "./makeRoom";
import { setRoomAdvisor, type RoomAdvisor, type RoomRequest } from "./roomChoice";

interface FakeItem {
  name: string;
  count: number;
  slot: number;
  type: number;
  stackSize: number;
}

/** A stand-in bot whose throws spawn item entities (ids from 100) and whose pickups put a stack back (`pickUp`). */
function fakeBot(items: Array<[string, number]>): { bot: Bot; tossed: string[]; pickUp: (id: number) => void } {
  const slots: Array<FakeItem | null> = new Array(46).fill(null);
  items.forEach(([name, count], i) => (slots[9 + i] = { name, count, slot: 9 + i, type: 1000 + i, stackSize: /pickaxe|sword/.test(name) ? 1 : 64 }));
  const tossed: string[] = [];
  const lying = new Map<number, { name: string; count: number }>();
  let nextId = 100;
  const emitter = new EventEmitter();
  const entity = { id: 7, position: new Vec3(0.5, 64, 0.5), onGround: true, metadata: [], yaw: 0 };
  const bot = Object.assign(emitter, {
    entity,
    entities: {},
    players: {},
    health: 20,
    game: { dimension: "minecraft:overworld" },
    usingHeldItem: false,
    inventory: { inventoryStart: 9, inventoryEnd: 45, slots },
    blockAt: (p: Vec3) => ({ name: p.y < 64 ? "grass_block" : "air", boundingBox: p.y < 64 ? "block" : "empty", position: p }),
    look: async () => undefined,
    deactivateItem: () => undefined,
    tossStack: async (item: FakeItem) => {
      tossed.push(`${item.name} ${item.count}`);
      slots[item.slot] = null;
      const id = nextId++;
      lying.set(id, { name: item.name, count: item.count });
      emitter.emit("entitySpawn", { id, name: "item", position: new Vec3(1.5, 65, 0.5) });
    },
    world: { raycast: () => null }
  });
  const pickUp = (id: number): void => {
    const stack = lying.get(id);
    if (!stack) return;
    lying.delete(id);
    const free = slots.findIndex((s, i) => i >= 9 && i < 45 && !s);
    slots[free] = { name: stack.name, count: stack.count, slot: free, type: 2000 + id, stackSize: 64 };
    emitter.emit("playerCollect", entity, { id, getDroppedItem: () => stack });
  };
  return { bot: bot as unknown as Bot, tossed, pickUp };
}

// throw2 (makeRoomKnobs.atOnce, throw2.test.ts): what came back goes out again at the call's next step; these pin throw1's own line,
// the throw again at the next need.
before(() => {
  makeRoomKnobs.atOnce = false;
});
after(() => {
  makeRoomKnobs.atOnce = true;
});

function ctxOf(bot: Bot, events: string[] = []): ActionContext {
  return { bot, signal: new AbortController().signal, hand: new Mutex(), activity: { fighting: false }, report: (e) => events.push(e.type === "reflex" ? `${e.name}: ${e.detail}` : e.type) };
}

/** The model names 192 dirt each time, in the step `step()` says. */
function dirtModel(seen: RoomRequest[], step: () => string): RoomAdvisor {
  return {
    advise: async (request) => {
      seen.push(request);
      return { answer: { items: [{ item: "dirt", count: 192 }], reason: "far more dirt than the helper columns need" }, ms: 15000, inputTokens: 1877, outputTokens: 1500 };
    },
    stamp: step
  };
}

/** Toby's full inventory in the vein, in short: 12 stacks of dirt, 7 of sand, cobblestone, tools, food; 36 slots. */
const FULL: Array<[string, number]> = [
  ...Array.from({ length: 12 }, () => ["dirt", 64] as [string, number]),
  ...Array.from({ length: 7 }, () => ["sand", 64] as [string, number]),
  ...Array.from({ length: 12 }, () => ["cobblestone", 64] as [string, number]),
  ["stone_pickaxe", 1], ["stone_sword", 1], ["coal", 6], ["birch_log", 10], ["crafting_table", 1]
];

test("throw1 pure: the whole stacks of what came back in the step, up to its count, the largest first; another step, a kept kind, an old one: none", () => {
  const stacks = [
    { slot: 9, name: "dirt", count: 64 },
    { slot: 10, name: "dirt", count: 41 },
    { slot: 11, name: "dirt", count: 64 },
    { slot: 12, name: "dirt", count: 64 },
    { slot: 13, name: "dirt", count: 64 },
    { slot: 14, name: "sand", count: 64 }
  ];
  const now = 1_000_000;
  const back = [
    { name: "dirt", count: 128, t: now - 5000, stamp: "step 2" },
    { name: "dirt", count: 64, t: now - 4000, stamp: "step 2" }
  ];
  assert.deepEqual(backStacks(stacks, back, "step 2", () => false, now).map((s) => s.slot), [9, 11, 12], "192 back: three of 64, never the 41 beyond");
  assert.deepEqual(backStacks(stacks, back, "step 3", () => false, now), [], "another step: the model's word was for its own");
  assert.deepEqual(backStacks(stacks, back, "step 2", (n) => n === "dirt", now), [], "a kind the call gathers or keeps");
  assert.deepEqual(backStacks(stacks, back, "step 2", () => false, now + ROOM_BACK_MS), [], "too long ago");
  assert.deepEqual(backStacks(stacks, [{ name: "dirt", count: 40, t: now, stamp: null }], null, () => false, now), [], "less than a stack back: no whole stack");
});

test("throw1 pure: a throw from within 3 blocks that came back is gone away from (3 blocks out along its way); one that did not, or further off, not", () => {
  const here = { x: 0.5, y: 64, z: 0.5 };
  // mineflayer's yaw 0 faces -z.
  const away = backAwayOf([{ at: { x: 0.5, y: 64, z: 0.5 }, yaw: 0, back: true }, { at: { x: 1, y: 64, z: 0 }, yaw: Math.PI / 2, back: false }, { at: { x: 20, y: 64, z: 0 }, yaw: 0, back: true }], here);
  assert.equal(away.length, 1);
  assert.ok(Math.abs(away[0].x - 0.5) < 1e-9 && Math.abs(away[0].z - -2.5) < 1e-9, JSON.stringify(away));
});

test("throw1: the 192 dirt the model named and the bot picked up again are thrown again by the body, the model not asked again; then said so", async () => {
  const { bot, tossed, pickUp } = fakeBot(FULL);
  forgetRoom(bot);
  const seen: RoomRequest[] = [];
  setRoomAdvisor(bot, dirtModel(seen, () => "step 2"));
  try {
    const events: string[] = [];
    const first = await makeRoom(ctxOf(bot, events));
    assert.equal(seen.length, 1);
    assert.deepEqual(tossed, ["dirt 64", "dirt 64", "dirt 64"]);
    assert.equal(first.freeAfter, 3);
    // The vein's next steps go over them: all three picked up again.
    for (const id of first.thrownIds) pickUp(id);
    assert.deepEqual(namedMemory(bot).back(), [{ name: "dirt", count: 64 }, { name: "dirt", count: 64 }, { name: "dirt", count: 64 }]);
    const second = await makeRoom(ctxOf(bot, events));
    assert.equal(seen.length, 1, "no second model call");
    assert.deepEqual(tossed.slice(3), ["dirt 64", "dirt 64", "dirt 64"]);
    assert.deepEqual(second.again, [{ item: "dirt", count: 192 }]);
    assert.equal(second.freeAfter, 3);
    assert.equal(events[1], `room: a gathering: threw out 192 dirt again, free slots 0 to 3 (${BACK_WHY})`);
    assert.match(roomLine(bot, 3) ?? "", /threw out 192 dirt for a gathering \(picked up again after the model named it to go/);
    assert.deepEqual(namedMemory(bot).back(), [], "what was thrown again is no longer back");
    // Back again: thrown again again, still no model.
    for (const id of second.thrownIds) pickUp(id);
    const third = await makeRoom(ctxOf(bot, events));
    assert.equal(seen.length, 1);
    assert.deepEqual(third.again, [{ item: "dirt", count: 192 }]);
  } finally {
    setRoomAdvisor(bot, null);
  }
});

test("throw1: in another step the model is asked again; the knob off (the line): asked at every need", async () => {
  let step = "step 2";
  {
    const { bot, pickUp } = fakeBot(FULL);
    forgetRoom(bot);
    const seen: RoomRequest[] = [];
    setRoomAdvisor(bot, dirtModel(seen, () => step));
    try {
      const first = await makeRoom(ctxOf(bot));
      for (const id of first.thrownIds) pickUp(id);
      step = "step 3";
      const second = await makeRoom(ctxOf(bot));
      assert.equal(seen.length, 2, "the step changed: the model's word of the last step does not hold");
      assert.equal(second.again, undefined);
    } finally {
      setRoomAdvisor(bot, null);
    }
  }
  makeRoomKnobs.back = false;
  try {
    step = "step 2";
    const { bot, pickUp } = fakeBot(FULL);
    forgetRoom(bot);
    const seen: RoomRequest[] = [];
    setRoomAdvisor(bot, dirtModel(seen, () => step));
    try {
      const first = await makeRoom(ctxOf(bot));
      for (const id of first.thrownIds) pickUp(id);
      const second = await makeRoom(ctxOf(bot));
      assert.equal(seen.length, 2);
      assert.equal(second.again, undefined);
    } finally {
      setRoomAdvisor(bot, null);
    }
  } finally {
    makeRoomKnobs.back = true;
  }
});

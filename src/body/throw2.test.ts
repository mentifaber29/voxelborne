// throw2 (makeRoom.ts throwBack, makeRoomKnobs.atOnce; docs/phases/throw2.md): what came back of the body's throws (the room's: the
// model's, the body's again, the junk first; the junk reflex's) is thrown out again at once, at the call's next step, at a need before
// anything else, between programs, whatever the free slots, no model asked. The cloud batch tobycm10 of 2026-12-16: 128 stacks picked up
// again within 8 blocks of their throw, 92 of them the junk reflex's, which throw1 did not know (the model was asked about them at the
// next need); throw1 threw the model's again only at the next need.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { Mutex, type ActionContext } from "./context";
import { forgetJunk, junkMemory } from "./junk";
import { BACK_AT_ONCE_WHY, BACK_LOOK_MS, ROOM_BACK_MS, backAnswer, backPending, forgetRoom, makeRoom, makeRoomKnobs, namedMemory, roomLine, roomWantedBetween, roomWords, throwBack, withRoomPurpose } from "./makeRoom";
import { setRoomAdvisor, type RoomAdvisor, type RoomRequest } from "./roomChoice";

interface FakeItem {
  name: string;
  count: number;
  slot: number;
  type: number;
  stackSize: number;
}

/**
 * A stand-in bot whose throws spawn item entities (ids from 100) and whose pickups put a stack back (`pickUp`); an item's type is its
 * kind's, and a part thrown (`toss`) leaves the rest in the slot's own item, as mineflayer's click does.
 */
function fakeBot(items: Array<[string, number]>): { bot: Bot; tossed: string[]; pickUp: (id: number) => void; lieAndPickUp: (id: number, name: string, count: number) => void; carried: (name: string) => number; free: () => number } {
  const slots: Array<FakeItem | null> = new Array(46).fill(null);
  const types = new Map<string, number>();
  const typeOf = (name: string): number => {
    if (!types.has(name)) types.set(name, 1000 + types.size);
    return types.get(name)!;
  };
  items.forEach(([name, count], i) => (slots[9 + i] = { name, count, slot: 9 + i, type: typeOf(name), stackSize: /pickaxe|sword/.test(name) ? 1 : 64 }));
  const tossed: string[] = [];
  const lying = new Map<number, { name: string; count: number }>();
  let nextId = 100;
  const emitter = new EventEmitter();
  const entity = { id: 7, position: new Vec3(0.5, 64, 0.5), onGround: true, metadata: [], yaw: 0 };
  const spawn = (name: string, count: number): void => {
    const id = nextId++;
    lying.set(id, { name, count });
    emitter.emit("entitySpawn", { id, name: "item", position: new Vec3(1.5, 65, 0.5) });
  };
  const inventory = {
    inventoryStart: 9,
    inventoryEnd: 45,
    slots,
    items: () => slots.filter((s, i): s is FakeItem => !!s && i >= 9 && i < 45)
  };
  const bot = Object.assign(emitter, {
    entity,
    entities: {},
    players: {},
    health: 20,
    game: { dimension: "minecraft:overworld" },
    usingHeldItem: false,
    registry: { foodsByName: { cooked_beef: {} } },
    inventory,
    blockAt: (p: Vec3) => ({ name: p.y < 64 ? "grass_block" : "air", boundingBox: p.y < 64 ? "block" : "empty", position: p }),
    look: async () => undefined,
    deactivateItem: () => undefined,
    tossStack: async (item: FakeItem) => {
      tossed.push(`${item.name} ${item.count}`);
      slots[item.slot] = null;
      spawn(item.name, item.count);
    },
    toss: async (type: number, _meta: unknown, count: number) => {
      let left = count;
      let name = "";
      for (let i = 9; i < 45 && left > 0; i++) {
        const s = slots[i];
        if (!s || s.type !== type) continue;
        name = s.name;
        const n = Math.min(left, s.count);
        s.count -= n;
        left -= n;
        if (s.count === 0) slots[i] = null;
      }
      tossed.push(`${name} ${count - left}`);
      spawn(name, count - left);
    },
    world: { raycast: () => null }
  });
  const put = (name: string, count: number): void => {
    let left = count;
    for (let i = 9; i < 45 && left > 0; i++) {
      const s = slots[i];
      if (s && s.name === name && s.count < s.stackSize) {
        const n = Math.min(left, s.stackSize - s.count);
        s.count += n;
        left -= n;
      }
    }
    while (left > 0) {
      const free = slots.findIndex((s, i) => i >= 9 && i < 45 && !s);
      const n = Math.min(left, 64);
      slots[free] = { name, count: n, slot: free, type: typeOf(name), stackSize: 64 };
      left -= n;
    }
  };
  const pickUp = (id: number): void => {
    const stack = lying.get(id);
    if (!stack) return;
    lying.delete(id);
    put(stack.name, stack.count);
    emitter.emit("playerCollect", entity, { id, getDroppedItem: () => stack });
  };
  const lieAndPickUp = (id: number, name: string, count: number): void => {
    lying.set(id, { name, count });
    pickUp(id);
  };
  const carried = (name: string): number => inventory.items().filter((s) => s.name === name).reduce((n, s) => n + s.count, 0);
  const free = (): number => slots.filter((s, i) => i >= 9 && i < 45 && !s).length;
  return { bot: bot as unknown as Bot, tossed, pickUp, lieAndPickUp, carried, free };
}

function ctxOf(bot: Bot, events: string[] = []): ActionContext {
  return { bot, signal: new AbortController().signal, hand: new Mutex(), activity: { fighting: false }, report: (e) => events.push(e.type === "reflex" ? `${e.name}: ${e.detail}` : e.type) };
}

/** The model names `items` each time, in the step `step()` says. */
function model(seen: RoomRequest[], step: () => string, items: Array<{ item: string; count: number }> = [{ item: "dirt", count: 192 }]): RoomAdvisor {
  return {
    advise: async (request) => {
      seen.push(request);
      return { answer: { items, reason: "far more than the helper columns need" }, ms: 15000, inputTokens: 1877, outputTokens: 1500 };
    },
    stamp: step
  };
}

/** Toby's full inventory in the vein of throw1, in short: 12 stacks of dirt, 7 of sand, 12 of cobblestone, tools, food; 36 slots. */
const FULL: Array<[string, number]> = [
  ...Array.from({ length: 12 }, () => ["dirt", 64] as [string, number]),
  ...Array.from({ length: 7 }, () => ["sand", 64] as [string, number]),
  ...Array.from({ length: 12 }, () => ["cobblestone", 64] as [string, number]),
  ["stone_pickaxe", 1], ["stone_sword", 1], ["coal", 6], ["birch_log", 10], ["crafting_table", 1]
];

/** Each case with fresh memories; the knobs back on after it. */
async function fresh<T>(items: Array<[string, number]>, run: (f: ReturnType<typeof fakeBot>) => Promise<T>): Promise<T> {
  const f = fakeBot(items);
  forgetRoom(f.bot);
  forgetJunk(f.bot);
  try {
    return await run(f);
  } finally {
    setRoomAdvisor(f.bot, null);
    Object.assign(makeRoomKnobs, { back: true, atOnce: true, stripAway: true });
  }
}

test("throw2 pure: what came back in the step by its count, the junk reflex's spoil by its, never a kept kind; another step or too old: none", () => {
  const now = 1_000_000;
  const back = [
    { name: "dirt", count: 128, t: now - 5000, stamp: "step 2" },
    { name: "dirt", count: 40, t: now - 4000, stamp: "step 2" },
    { name: "tuff", count: 20, t: now - 3000, stamp: "step 1" },
    { name: "cooked_beef", count: 5, t: now - 3000, stamp: "step 2" }
  ];
  const junk = [{ name: "cobbled_deepslate", count: 36 }];
  const keep = (n: string): boolean => n === "cooked_beef";
  assert.deepEqual(backAnswer(back, "step 2", junk, keep, now).items, [{ item: "dirt", count: 168 }, { item: "cobbled_deepslate", count: 36 }], "the step's dirt by count, not whole stacks; the junk's; never the food");
  assert.deepEqual(backAnswer(back, "step 3", [], keep, now).items, [], "another step: the model's word was for its own");
  assert.deepEqual(backAnswer(back, "step 2", [], keep, now + ROOM_BACK_MS).items, [], "too long ago");
  assert.deepEqual(backAnswer([], null, junk, (n) => n === "cobbled_deepslate", now).items, [], "a kind the call gathers");
});

test("throw2: the 192 dirt the model named and the bot picked up again go out again at the call's next step, not at the next need; the model asked once", async () => {
  await fresh(FULL, async ({ bot, tossed, pickUp, free }) => {
    const seen: RoomRequest[] = [];
    setRoomAdvisor(bot, model(seen, () => "step 2"));
    const events: string[] = [];
    const first = await makeRoom(ctxOf(bot, events));
    assert.equal(seen.length, 1);
    assert.equal(first.freeAfter, 3);
    assert.equal(backPending(bot), false, "nothing came back yet");
    for (const id of first.thrownIds) pickUp(id);
    assert.equal(free(), 0);
    assert.equal(backPending(bot), true, "a pickup of a remembered throw");
    // The call's next step (a strip mine's checks): 0 free slots before, thrown again whatever the need.
    const again = await throwBack(ctxOf(bot, events));
    assert.ok(again);
    assert.equal(seen.length, 1, "no model call");
    assert.deepEqual(tossed.slice(3), ["dirt 64", "dirt 64", "dirt 64"]);
    assert.deepEqual(again.atOnce, [{ item: "dirt", count: 192 }]);
    assert.equal(free(), 3);
    assert.equal(events[1], `room: a gathering: threw out 192 dirt again at once, free slots 0 to 3 (${BACK_AT_ONCE_WHY})`);
    assert.match(roomLine(bot, 3) ?? "", /threw out 192 dirt for a gathering \(picked up again after the body threw it out: thrown out again at once/);
    assert.equal(roomWords(again), `threw out 192 dirt again at once (${BACK_AT_ONCE_WHY}), free slots 0 to 3`);
    assert.deepEqual(namedMemory(bot).back(), [], "what was thrown again is no longer back");
    assert.equal(backPending(bot), false);
    assert.equal(await throwBack(ctxOf(bot)), null, "nothing came back: nothing thrown");
    // Picked up again: out again again.
    for (const id of again.thrownIds) pickUp(id);
    const third = await throwBack(ctxOf(bot));
    assert.deepEqual(third?.atOnce, [{ item: "dirt", count: 192 }]);
    assert.equal(seen.length, 1);
  });
});

test("throw2: at a need what came back goes first, and above the reserve after it the model is not asked; the knob off: throw1's line", async () => {
  await fresh(FULL, async ({ bot, pickUp }) => {
    const seen: RoomRequest[] = [];
    setRoomAdvisor(bot, model(seen, () => "step 2"));
    const first = await makeRoom(ctxOf(bot));
    for (const id of first.thrownIds) pickUp(id);
    const need = await makeRoom(ctxOf(bot));
    assert.equal(seen.length, 1);
    assert.deepEqual(need.atOnce, [{ item: "dirt", count: 192 }]);
    assert.equal(need.again, undefined, "throw1's throw found nothing left");
    assert.equal(need.final, true);
  });
  await fresh(FULL, async ({ bot, pickUp }) => {
    makeRoomKnobs.atOnce = false;
    const seen: RoomRequest[] = [];
    setRoomAdvisor(bot, model(seen, () => "step 2"));
    const first = await makeRoom(ctxOf(bot));
    for (const id of first.thrownIds) pickUp(id);
    assert.equal(backPending(bot), false);
    assert.equal(await throwBack(ctxOf(bot)), null, "the line: nothing at the call's step");
    const need = await makeRoom(ctxOf(bot));
    assert.equal(seen.length, 1);
    assert.deepEqual(need.again, [{ item: "dirt", count: 192 }], "throw1 at the next need");
    assert.equal(need.atOnce, undefined);
  });
});

test("throw2: the junk reflex's throw that came back goes out again in the call, up to what came back; the junk reflex's memory forgets it", async () => {
  // 320 cobblestone (192 kept: 128 spoil), planks, one slot free.
  const items: Array<[string, number]> = [...Array.from({ length: 5 }, () => ["cobblestone", 64] as [string, number]), ...Array.from({ length: 30 }, () => ["oak_planks", 64] as [string, number])];
  await fresh(items, async ({ bot, tossed, lieAndPickUp, carried }) => {
    const seen: RoomRequest[] = [];
    setRoomAdvisor(bot, model(seen, () => "step 2"));
    const memory = junkMemory(bot);
    memory.remember({ x: 0.5, y: 64, z: 0.5 }, Math.PI, [900]);
    // Its 64 cobblestone picked up again (into the stacks carried and none free: 384 carried, 192 of them spoil now).
    lieAndPickUp(900, "cobblestone", 64);
    assert.deepEqual(memory.back(), [{ name: "cobblestone", count: 64 }]);
    assert.equal(carried("cobblestone"), 384);
    assert.equal(backPending(bot), true);
    const made = await throwBack(ctxOf(bot));
    assert.ok(made);
    assert.equal(seen.length, 0, "no model call");
    assert.deepEqual(made.atOnce, [{ item: "cobblestone", count: 64 }], "what came back, not all the spoil");
    assert.equal(carried("cobblestone"), 320);
    assert.deepEqual(tossed, ["cobblestone 64"]);
    assert.deepEqual(memory.back(), [], "the junk reflex does not throw it again between programs");
    // Remembered as the room's: back again, out again.
    for (const id of made.thrownIds) lieAndPickUp(id, "cobblestone", 64);
    assert.deepEqual((await throwBack(ctxOf(bot)))?.atOnce, [{ item: "cobblestone", count: 64 }]);
  });
});

test("throw2: never what the call gathers, food, another step's, nor below the plain blocks kept; looked at again only after a pickup or a while", async () => {
  const items: Array<[string, number]> = [["cobblestone", 64], ["cobblestone", 64], ["cooked_beef", 10], ...Array.from({ length: 30 }, () => ["oak_planks", 64] as [string, number])];
  await fresh(items, async ({ bot, lieAndPickUp, carried }) => {
    let step = "step 2";
    setRoomAdvisor(bot, model([], () => step));
    const named = namedMemory(bot);
    named.remember(0, [901, 902, 903], "step 2");
    lieAndPickUp(901, "cooked_beef", 5);
    lieAndPickUp(902, "oak_planks", 20);
    lieAndPickUp(903, "cobblestone", 40);
    // The call gathers the planks; the cooked beef is food; the 168 cobblestone are under the 192 plain blocks kept.
    const made = await withRoomPurpose(bot, { asking: "mc.collect(oak_planks)", wanted: ["oak_planks"] }, () => throwBack(ctxOf(bot)));
    assert.equal(made, null);
    assert.equal(carried("cooked_beef"), 15);
    assert.equal(carried("cobblestone"), 168);
    assert.equal(backPending(bot), false, "looked at: not again at each step");
    assert.equal(backPending(bot, Date.now() + BACK_LOOK_MS), true, "a while later it looks again (the call may be over)");
    // Out of the call the planks go; in another step not.
    step = "step 3";
    assert.equal(await throwBack(ctxOf(bot), {}, true), null, "another step: the model's word was for its own");
    step = "step 2";
    assert.deepEqual((await throwBack(ctxOf(bot), {}, true))?.atOnce, [{ item: "oak_planks", count: 20 }]);
  });
});

test("throw2: between programs what came back is asked for whatever the free slots; nothing back and free slots above the reserve: nothing", async () => {
  await fresh(FULL, async ({ bot, pickUp }) => {
    setRoomAdvisor(bot, model([], () => "step 2"));
    const first = await makeRoom(ctxOf(bot));
    assert.equal(roomWantedBetween(bot), null, "3 free slots, nothing back");
    // One stack of the three back: 2 free, the reserve; a stack of what came back is what the chore throws.
    pickUp(first.thrownIds[0]);
    assert.match(roomWantedBetween(bot) ?? "", /2 free slots: the model asked what can go/);
    const made = await makeRoom(ctxOf(bot), { asking: "between programs", quiet: true });
    assert.deepEqual(made.atOnce, [{ item: "dirt", count: 64 }]);
    assert.equal(made.freeAfter, 3);
  });
  await fresh(FULL.slice(0, 32), async ({ bot, pickUp, free }) => {
    const seen: RoomRequest[] = [];
    setRoomAdvisor(bot, model(seen, () => "step 2", [{ item: "dirt", count: 64 }]));
    // 4 free; the model's 64 dirt thrown at a need asked for 6 (5 free after), picked up again: 4 free, above the reserve.
    const first = await makeRoom(ctxOf(bot), { want: 6 });
    assert.equal(free(), 5);
    pickUp(first.thrownIds[0]);
    assert.equal(free(), 4);
    assert.match(roomWantedBetween(bot) ?? "", /^64 dirt picked up again after the body threw it out: out again$/);
    const made = await makeRoom(ctxOf(bot), { asking: "between programs", quiet: true });
    assert.deepEqual(made.atOnce, [{ item: "dirt", count: 64 }]);
    assert.equal(seen.length, 1, "between programs above the reserve the model is not asked");
    assert.equal(roomWantedBetween(bot), null);
  });
});

test("throw2: the model's part of a stack is said as thrown (64 of 258), not what was left in the slot after the toss", async () => {
  const items: Array<[string, number]> = [["cobbled_deepslate", 64], ["cobbled_deepslate", 64], ["cobbled_deepslate", 64], ["cobbled_deepslate", 64], ["cobbled_deepslate", 2], ...Array.from({ length: 31 }, () => ["oak_planks", 64] as [string, number])];
  await fresh(items, async ({ bot, carried }) => {
    setRoomAdvisor(bot, model([], () => "step 2", [{ item: "cobbled_deepslate", count: 64 }]));
    const made = await makeRoom(ctxOf(bot));
    assert.equal(carried("cobbled_deepslate"), 194);
    assert.deepEqual(made.thrown, [{ item: "cobbled_deepslate", count: 64 }], "the trace's run 23 said 4 for 64");
  });
});

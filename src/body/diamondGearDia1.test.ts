// Round dia1 (docs/phases/dia1.md, diamondPlan.ts, diamondGear.ts, makeRoom.ts): the owner's word of 2026-12-07, the diamonds
// the body carries become gear before any of them is thrown out. The pure parts: the open pieces (what the kit still needs of
// diamond), which pieces N diamonds make in the order with iron gear worn, in the Nether and out, the plan's wood, table and
// room, and the room's request and throw while an upgrade is open (the diamonds left out and kept; the rest the model's).
// The server test is diamondGearDia1.itest.ts.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { Mutex, type ActionContext } from "./context";
import { DIAMONDS_KEPT_WHY, DIAMOND_ORDER, diamondGearKnobs, diamondGearPlan, diamondsCover, diamondsKept, openPieces, replacedBy, type DiamondView } from "./diamondPlan";
import { aheadStale, forgetRoom, makeRoom, roomHeldBack } from "./makeRoom";
import { setRoomAdvisor, throwOrder, type RoomAdvisor, type RoomAnswer, type RoomRequest } from "./roomChoice";

/** z22a at 80.6 min (state record): full iron worn, an iron pickaxe, an iron sword, a stone pickaxe, the table carried. */
const WORN_IRON = { head: "iron_helmet", torso: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" } as const;
const Z22A: Record<string, number> = {
  oak_log: 10, oak_planks: 19, iron_ingot: 13, black_wool: 1, stick: 3, cobbled_deepslate: 209, feather: 3, cobblestone: 128, coal: 15, cooked_porkchop: 20,
  shield: 2, oak_door: 3, gray_wool: 1, cooked_beef: 5, oak_boat: 2, flint: 5, tuff: 1, cooked_chicken: 5, crafting_table: 1, iron_sword: 1, cooked_mutton: 8,
  stone_pickaxe: 1, iron_pickaxe: 1, water_bucket: 1, raw_gold: 14, white_wool: 1
};

function view(diamonds: number, more: Partial<DiamondView> & { carried?: Record<string, number> } = {}): DiamondView {
  const carried: Record<string, number> = { ...Z22A, ...(diamonds > 0 ? { diamond: diamonds } : {}), ...(more.carried ?? {}) };
  for (const [k, v] of Object.entries(carried)) if (v === 0) delete carried[k];
  const worn = more.worn ?? { ...WORN_IRON };
  const all: Record<string, number> = { ...carried, shield: (carried.shield ?? 0) + 1 };
  for (const w of Object.values(worn)) if (w) all[w] = (all[w] ?? 0) + 1;
  return { all, carried, worn, free: more.free ?? 3, tableNear: more.tableNear ?? false, ...(more.dimension ? { dimension: more.dimension } : { dimension: "overworld" }), ...(more.inPortal ? { inPortal: true } : {}) };
}

const items = (v: DiamondView): string[] => diamondGearPlan(v).plan?.pieces.map((p) => p.item) ?? [];

test("dia1: on by default; the order: boots, sword, chestplate, leggings, helmet, pickaxe, each its cost", () => {
  assert.equal(diamondGearKnobs.make, true);
  assert.equal(diamondGearKnobs.room, true);
  assert.deepEqual(DIAMOND_ORDER.map((p) => `${p.item} ${p.cost}`), ["diamond_boots 4", "diamond_sword 2", "diamond_chestplate 8", "diamond_leggings 7", "diamond_helmet 5", "diamond_pickaxe 3"]);
});

test("dia1: what the kit still needs of diamond: a kind is open while nothing of it of diamond or netherite is held, worn or carried", () => {
  assert.deepEqual(openPieces({ iron_boots: 1, iron_sword: 1, iron_pickaxe: 1 }).map((p) => p.kind), ["boots", "sword", "chestplate", "leggings", "helmet", "pickaxe"]);
  assert.deepEqual(openPieces({ diamond_boots: 1, netherite_sword: 1, diamond_pickaxe: 1, diamond_helmet: 1 }).map((p) => p.kind), ["chestplate", "leggings"], "worn or carried, diamond or netherite");
  assert.deepEqual(openPieces({ diamond_boots: 1, diamond_sword: 1, diamond_chestplate: 1, diamond_leggings: 1, diamond_helmet: 1, diamond_pickaxe: 1 }), []);
});

test("dia1: which pieces N diamonds make in the order, with full iron worn, an iron pickaxe and an iron sword (out of the Nether)", () => {
  const cases: Array<[number, string[], number]> = [
    [1, [], 1],
    [2, ["diamond_sword"], 0],
    [3, ["diamond_sword"], 1],
    [4, ["diamond_boots"], 0],
    [5, ["diamond_boots"], 1],
    [6, ["diamond_boots", "diamond_sword"], 0],
    // z22a's first vein (thrown at 83.05 min): the boots and the sword, 1 left.
    [7, ["diamond_boots", "diamond_sword"], 1],
    [9, ["diamond_boots", "diamond_sword", "diamond_pickaxe"], 0],
    // z22a's second (thrown at 86.23): 11.
    [11, ["diamond_boots", "diamond_sword", "diamond_helmet"], 0],
    [14, ["diamond_boots", "diamond_sword", "diamond_chestplate"], 0],
    // Both of z22a's together.
    [18, ["diamond_boots", "diamond_sword", "diamond_chestplate", "diamond_pickaxe"], 1],
    [29, ["diamond_boots", "diamond_sword", "diamond_chestplate", "diamond_leggings", "diamond_helmet", "diamond_pickaxe"], 0],
    [40, ["diamond_boots", "diamond_sword", "diamond_chestplate", "diamond_leggings", "diamond_helmet", "diamond_pickaxe"], 11]
  ];
  for (const [n, want, left] of cases) {
    const cover = diamondsCover(view(n).all);
    assert.deepEqual(cover.pieces.map((p) => p.item), want, `${n} diamonds`);
    assert.equal(cover.left, left, `${n} diamonds: left`);
    assert.deepEqual(items(view(n, { free: 10 })), want, `${n} diamonds: the plan with room`);
  }
  const plan = diamondGearPlan(view(18)).plan!;
  assert.deepEqual(plan.pieces.map((p) => [p.item, p.over, p.wear]), [
    ["diamond_boots", "iron_boots", true],
    ["diamond_sword", "iron_sword", false],
    ["diamond_chestplate", "iron_chestplate", true],
    ["diamond_pickaxe", "iron_pickaxe", false]
  ]);
  assert.equal(plan.left, 1);
  assert.equal(plan.sticks, false, "3 sticks carried cover the sword's 1 and the pickaxe's 2");
});

test("dia1: in the Nether the golden helmet stays on: a diamond helmet is made and carried, over the iron one carried; out of it worn", () => {
  const netherWorn = { ...WORN_IRON, head: "golden_helmet" };
  const nether = diamondGearPlan(view(11, { worn: netherWorn, carried: { iron_helmet: 1 }, dimension: "the_nether", free: 10 })).plan!;
  assert.deepEqual(nether.pieces.map((p) => p.item), ["diamond_boots", "diamond_sword", "diamond_helmet"]);
  const helmet = nether.pieces.find((p) => p.item === "diamond_helmet")!;
  assert.deepEqual([helmet.wear, helmet.over], [false, "iron_helmet"], "carried in the Nether, the golden one the head's");
  assert.equal(nether.pieces.find((p) => p.item === "diamond_boots")!.wear, true, "the boots go on in the Nether too");
  const portal = diamondGearPlan(view(11, { worn: netherWorn, carried: { iron_helmet: 1 }, inPortal: true, free: 10 })).plan!;
  assert.equal(portal.pieces.find((p) => p.item === "diamond_helmet")!.wear, false, "in a nether portal as in the Nether");
  const out = diamondGearPlan(view(11, { free: 10 })).plan!;
  assert.deepEqual(out.pieces.find((p) => p.item === "diamond_helmet")!.wear, true, "worn outside the Nether, over the iron one");
  // A golden piece worn (the Nether's gold, 15a's boots) is never replaced nor thrown: the diamond boots carried.
  const goldFeet = diamondGearPlan(view(4, { worn: { ...WORN_IRON, head: "golden_helmet", feet: "golden_boots" }, carried: { iron_boots: 1 }, dimension: "the_nether", free: 10 })).plan!;
  assert.deepEqual(goldFeet.pieces.map((p) => [p.item, p.wear, p.over]), [["diamond_boots", false, "iron_boots"]]);
  assert.deepEqual(replacedBy("boots", ["golden_boots", "iron_boots", "diamond_boots"]), ["iron_boots"]);
  assert.deepEqual(replacedBy("helmet", ["golden_helmet", "iron_helmet", "turtle_helmet"]), ["iron_helmet", "turtle_helmet"]);
  assert.deepEqual(replacedBy("sword", ["iron_sword", "stone_sword", "golden_sword"]), ["iron_sword", "stone_sword", "golden_sword"]);
  assert.deepEqual(replacedBy("pickaxe", ["iron_pickaxe", "stone_pickaxe"]), [], "the pickaxes stay: the spare");
});

test("dia1: room as it goes: a piece takes a slot unless it uses the last diamonds, what it replaces thrown at the reserve", () => {
  assert.equal(diamondGearPlan(view(18, { free: 0 })).plan, null, "no free slot and diamonds left after the first piece");
  assert.match(diamondGearPlan(view(18, { free: 0 })).why, /^no room \(0 free slots\)/);
  assert.deepEqual(items(view(4, { free: 0 })), ["diamond_boots"], "the last diamonds' slot is the boots'");
  // One free slot: each piece takes it, the iron one it replaces thrown gives it back (the pickaxe's spare is kept, last).
  assert.deepEqual(items(view(18, { free: 1 })), ["diamond_boots", "diamond_sword", "diamond_chestplate", "diamond_pickaxe"]);
  // No sticks and no wood: the armour only; sticks made of planks, planks of a log.
  const bare = { stick: 0, oak_planks: 0, oak_log: 0 };
  assert.deepEqual(items(view(18, { carried: bare })), ["diamond_boots", "diamond_chestplate", "diamond_helmet"], "no wood for the sticks: the armour only");
  assert.equal(diamondGearPlan(view(3, { carried: bare })).plan, null);
  const fromPlanks = diamondGearPlan(view(7, { carried: { stick: 0 } })).plan!;
  assert.deepEqual([fromPlanks.sticks, fromPlanks.planksFrom], [true, undefined]);
  const fromLog = diamondGearPlan(view(7, { carried: { stick: 0, oak_planks: 0 } })).plan!;
  assert.deepEqual([fromLog.sticks, fromLog.planksFrom], [true, { log: "oak_log", planks: "oak_planks" }]);
  // No table carried, none near and no wood for one: nothing.
  assert.match(diamondGearPlan(view(7, { carried: { crafting_table: 0, oak_planks: 0, oak_log: 0, stick: 1 } })).why, /no crafting table near, none carried, and no wood for one/);
  assert.deepEqual(items(view(7, { carried: { crafting_table: 0, oak_planks: 0, oak_log: 0, stick: 1 }, tableNear: true })), ["diamond_boots", "diamond_sword"], "a table near");
  // Diamond gear held of every kind, or no knob: nothing.
  assert.equal(diamondGearPlan(view(9, { worn: { head: "diamond_helmet", torso: "diamond_chestplate", legs: "diamond_leggings", feet: "diamond_boots" }, carried: { diamond_sword: 1, diamond_pickaxe: 1 } })).why, "diamond gear held of every kind");
  diamondGearKnobs.make = false;
  try {
    assert.equal(diamondGearPlan(view(18)).plan, null, "DIAMOND_GEAR=off: the line");
  } finally {
    diamondGearKnobs.make = true;
  }
});

test("dia1: the room holds the diamonds back while they cover an open piece; the rest is the model's; either knob off, the line", () => {
  assert.deepEqual([...diamondsKept(view(7).all)], ["diamond"]);
  assert.deepEqual([...diamondsKept(view(1).all)], [], "1 diamond covers no piece: the rest");
  // Boots, sword, chestplate and pickaxe made: 4 left cover neither the leggings (7) nor the helmet (5).
  const after = view(4, { worn: { ...WORN_IRON, torso: "diamond_chestplate", feet: "diamond_boots" }, carried: { iron_sword: 0, diamond_sword: 1, diamond_pickaxe: 1 } });
  assert.deepEqual([...diamondsKept(after.all)], []);
  assert.deepEqual([...diamondsKept(view(5, { worn: after.worn, carried: { iron_sword: 0, diamond_sword: 1, diamond_pickaxe: 1 } }).all)], ["diamond"], "5 cover the helmet");
  for (const k of ["make", "room"] as const) {
    diamondGearKnobs[k] = false;
    try {
      assert.deepEqual([...diamondsKept(view(18).all)], [], `${k} off`);
    } finally {
      diamondGearKnobs[k] = true;
    }
  }
});

test("dia1: a throw-out list loses its diamonds while an upgrade is open (throwOrder's keep, the words why); the rest of it goes", () => {
  // z22a at 83.05: the model named 7 diamonds, 1 tuff and 64 cobbled deepslate.
  const stacks = [
    { slot: 20, name: "diamond", count: 7 },
    { slot: 21, name: "tuff", count: 22 },
    { slot: 22, name: "cobbled_deepslate", count: 64 },
    { slot: 23, name: "cobbled_deepslate", count: 7 }
  ];
  const answer: RoomAnswer = { items: [{ item: "diamond", count: 7 }, { item: "tuff", count: 22 }, { item: "cobbled_deepslate", count: 64 }], reason: "not used by the goal, plan, base kit, or pack kit lines" };
  const fix = throwOrder(answer, stacks, new Set(["diamond"]), { diamond: DIAMONDS_KEPT_WHY });
  assert.ok(!fix.tosses.some((t) => t.item === "diamond"));
  assert.deepEqual(fix.tosses.map((t) => t.item), ["tuff", "cobbled_deepslate", "cobbled_deepslate"]);
  assert.deepEqual(fix.kept, [`diamond (${DIAMONDS_KEPT_WHY})`]);
  const line = throwOrder(answer, stacks);
  assert.ok(line.tosses.some((t) => t.item === "diamond" && t.count === 7), "the line throws them");
  assert.deepEqual(throwOrder(answer, stacks, new Set(["diamond"])).kept, ["diamond (never thrown in the End run)"], "the End run's words stay the default");
});

// ---- makeRoom on a stand-in bot (roomAhead.test.ts's) ------------------------------------------------------------------

interface FakeItem {
  name: string;
  count: number;
  slot: number;
  type: number;
  stackSize: number;
}
let types = 3000;

/** A stand-in bot on open grass, full iron worn, its inventory as given; what it throws listed. */
function fakeBot(items: Array<[string, number]>): { bot: Bot; tossed: string[] } {
  const slots: Array<FakeItem | null> = new Array(46).fill(null);
  ["iron_helmet", "iron_chestplate", "iron_leggings", "iron_boots"].forEach((name, k) => (slots[5 + k] = { name, count: 1, slot: 5 + k, type: types++, stackSize: 1 }));
  const inventory = Object.assign(new EventEmitter(), { inventoryStart: 9, inventoryEnd: 45, slots });
  const tossed: string[] = [];
  for (const [name, count] of items) {
    const i = slots.findIndex((s, k) => k >= 9 && k < 45 && !s);
    slots[i] = { name, count, slot: i, type: types++, stackSize: /shield|pickaxe|sword|bow|bucket|boat/.test(name) ? 1 : 64 };
  }
  const bot = Object.assign(new EventEmitter(), {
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

/** 34 stacks (2 free): z22a's kind of load with 18 diamonds, an iron sword and two pickaxes. */
const FULL: Array<[string, number]> = [
  ["diamond", 18], ["tuff", 22], ["gravel", 4], ["cobbled_deepslate", 64], ["cobbled_deepslate", 64], ["cobbled_deepslate", 64], ["cobblestone", 64], ["cobblestone", 64],
  ["oak_log", 10], ["oak_planks", 19], ["iron_ingot", 13], ["stick", 3], ["coal", 15], ["cooked_porkchop", 20], ["shield", 1], ["shield", 1], ["oak_door", 3],
  ["cooked_beef", 5], ["oak_boat", 1], ["oak_boat", 1], ["flint", 5], ["cooked_chicken", 5], ["crafting_table", 1], ["iron_sword", 1], ["cooked_mutton", 8],
  ["stone_pickaxe", 1], ["iron_pickaxe", 1], ["water_bucket", 1], ["raw_gold", 14], ["white_wool", 1], ["black_wool", 1], ["gray_wool", 1], ["feather", 3], ["raw_copper", 7]
];

/** z22a's model: every diamond it is shown, the tuff and the copper ("not used by the goal, plan, base kit, or pack kit lines"). */
function z22aModel(): { advisor: RoomAdvisor; seen: RoomRequest[] } {
  const seen: RoomRequest[] = [];
  return {
    seen,
    advisor: {
      advise: async (request) => {
        seen.push(request);
        const shown = (name: string): number => request.slots.filter((s) => s.name === name).reduce((n, s) => n + s.count, 0);
        const items = ["diamond", "tuff", "raw_copper"].filter((n) => shown(n) > 0).map((item) => ({ item, count: shown(item) }));
        return { answer: { items, reason: "not used by the goal, plan, base kit, or pack kit lines" }, ms: 5, inputTokens: 2000, outputTokens: 60 };
      }
    }
  };
}

function ctxOf(bot: Bot, events: string[] = []): ActionContext {
  return { bot, signal: new AbortController().signal, hand: new Mutex(), activity: { fighting: false }, report: (e) => events.push(e.type === "reflex" ? `${e.name}: ${e.detail}` : e.type) };
}

test("dia1 room: the request leaves the diamonds out while they make gear; the model names the rest; the line shows and throws them", async () => {
  for (const arm of ["fix", "line"] as const) {
    diamondGearKnobs.room = arm === "fix";
    try {
      const { bot, tossed } = fakeBot(FULL);
      forgetRoom(bot);
      const model = z22aModel();
      setRoomAdvisor(bot, model.advisor);
      const made = await makeRoom(ctxOf(bot), { asking: "mc.stripMine (lava for the cast)" });
      setRoomAdvisor(bot, null);
      const shown = model.seen[0].slots.map((s) => s.name);
      if (arm === "fix") {
        assert.deepEqual([...roomHeldBack(bot)], ["diamond"]);
        assert.ok(!shown.includes("diamond"), "not shown");
        assert.equal(model.seen[0].slots.length, 33, "the other 33 stacks shown");
        assert.deepEqual(tossed.sort(), ["raw_copper 7", "tuff 22"]);
        assert.equal(made.freeAfter, 4);
      } else {
        assert.ok(shown.includes("diamond"));
        assert.deepEqual(tossed.sort(), ["diamond 18", "raw_copper 7", "tuff 22"], "the line: z22a's throw");
      }
    } finally {
      diamondGearKnobs.room = true;
    }
  }
});

test("dia1 room: with the rest only (1 diamond after the gear) the model is shown it and it goes", async () => {
  const rest: Array<[string, number]> = FULL.map(([n, c]) => (n === "diamond" ? ["diamond", 1] : n === "iron_sword" ? ["diamond_sword", 1] : n === "stone_pickaxe" ? ["diamond_pickaxe", 1] : [n, c]));
  const { bot, tossed } = fakeBot(rest);
  // The boots and the chestplate worn of diamond, the iron ones gone.
  bot.inventory.slots[6]!.name = "diamond_chestplate";
  bot.inventory.slots[8]!.name = "diamond_boots";
  forgetRoom(bot);
  const model = z22aModel();
  setRoomAdvisor(bot, model.advisor);
  await makeRoom(ctxOf(bot), { asking: "mc.stripMine (lava for the cast)" });
  setRoomAdvisor(bot, null);
  assert.deepEqual([...roomHeldBack(bot)], []);
  assert.ok(model.seen[0].slots.some((s) => s.name === "diamond"));
  assert.deepEqual(tossed.sort(), ["diamond 1", "raw_copper 7", "tuff 22"]);
});

test("dia1 room: an answer asked ahead that names the diamonds is dropped while they make gear (asked anew)", () => {
  const advisor: RoomAdvisor = { advise: async () => ({ answer: null, ms: 0, inputTokens: 0, outputTokens: 0 }) };
  // Asked when the 7 diamonds covered no open piece yet (shown), held back at the need.
  const request = { asking: "mc.stripMine", wanted: [], free: 3, slotsWanted: 6, slots: [{ name: "diamond", count: 7 }, { name: "tuff", count: 1 }], worn: { head: null, chest: null, legs: null, feet: null, offhand: null }, kit: [], dimension: "overworld" } as RoomRequest;
  const ahead = { advisor, stamp: null, carried: { diamond: 7, tuff: 1 }, request, outcome: { answer: { items: [{ item: "diamond", count: 7 }, { item: "tuff", count: 1 }], reason: "" }, tokens: { in: 0, out: 0 }, ms: 1 } };
  const stacks = [{ name: "diamond", count: 7 }, { name: "tuff", count: 1 }];
  assert.equal(aheadStale(ahead, advisor, stacks, [], new Set(["diamond"])), "diamond: kept for diamond gear now");
  assert.equal(aheadStale(ahead, advisor, stacks, []), null, "the line holds it");
});

test("dia1 room: an answer asked ahead while the diamonds were held back is dropped once they are not (the rest shown anew)", () => {
  const advisor: RoomAdvisor = { advise: async () => ({ answer: null, ms: 0, inputTokens: 0, outputTokens: 0 }) };
  // Asked during the gear (the table set down: 3 free): 4 diamonds held back, the model named the tuff.
  const request = { asking: "a gathering", wanted: [], free: 3, slotsWanted: 6, slots: [{ name: "tuff", count: 22 }], worn: { head: null, chest: null, legs: null, feet: null, offhand: null }, kit: [], dimension: "overworld" } as RoomRequest;
  const ahead = { advisor, stamp: null, carried: { diamond: 4, tuff: 22 }, request, outcome: { answer: { items: [{ item: "tuff", count: 22 }], reason: "" }, tokens: { in: 0, out: 0 }, ms: 1 } };
  // After the gear: the pickaxe of 3, the last diamond left, held back no more.
  const rest = [{ name: "diamond", count: 1 }, { name: "tuff", count: 22 }];
  assert.equal(aheadStale(ahead, advisor, rest, []), "diamond: held back when asked, the rest the model's now");
  assert.equal(aheadStale(ahead, advisor, rest, [], new Set(["diamond"])), null, "still held back: the answer holds");
  assert.equal(aheadStale(ahead, advisor, [{ name: "tuff", count: 22 }], []), null, "none left: it holds");
  diamondGearKnobs.room = false;
  try {
    assert.equal(aheadStale(ahead, advisor, rest, []), null, "the line");
  } finally {
    diamondGearKnobs.room = true;
  }
});

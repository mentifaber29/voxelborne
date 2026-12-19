// Round 7v, the head by the world (the owner's word, 2026-11-22: an iron helmet as part of the gear by default, worn
// outside the Nether; only in the Nether the golden one), without a server: the iron budget's helmet (ironBudget.ts),
// the head's rule (earlyGear.ts headStep, wearPlan, ironMakePlan), the gate (netherKit.ts) and the watcher beside the
// reflexes (headGear.ts watchHead) on a fake bot.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { Mutex, type ActionContext } from "./context";
import { earlyGearPlan, goldHead, headStep, renewPlan, wearPlan, type GearView } from "./earlyGear";
import { HEAD_AFTER_CHANGE_MS, HEAD_SETTLE_MS, watchHead } from "./headGear";
import { ironBudget, ironOrder, ironToSmelt } from "./ironBudget";
import { FULL_NETHER_SET, kitRefusal, netherKitCheck, type KitView } from "./netherKit";
import { ironReserveKnobs } from "./ironBudget";

// 14s: these pin the line's smelting (the budget's things only); the reserve's ingots (ironBudget.ts IRON_RESERVE) on top are ironReserve14s.test.ts's.
ironReserveKnobs.reserve = false;

/** The other iron pieces worn, the golden helmet on the head (the 7p line's kit after the Nether's helmet was made). */
const GOLD_ON = { head: "golden_helmet", torso: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" };
/** What the budget wants besides armour, there: an iron pickaxe, a shield in the off hand, a water bucket. */
const KIT = { iron_pickaxe: 1, water_bucket: 1, stone_sword: 1, crafting_table: 1, cooked_beef: 16 };

function view(carried: Record<string, number>, more: Partial<GearView> = {}): GearView {
  return { worn: GOLD_ON, offHand: "shield", carried, tableNear: false, free: 20, wornLeft: {}, pickaxes: [{ name: "iron_pickaxe", left: 1 }], ...more };
}

test("7v: the iron budget makes the iron helmet last, also with a golden helmet worn or carried; the golden one is no iron and stays out of it", () => {
  const all = { ...KIT, shield: 1, golden_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1 };
  assert.deepEqual(ironOrder(all).map((u) => [u.item, u.cost, u.slot]), [["iron_helmet", 5, "head"]]);
  // Last in the whole order (after the leggings), golden helmet or not.
  assert.deepEqual(ironOrder({ golden_helmet: 1 }).map((u) => u.item).slice(-2), ["iron_leggings", "iron_helmet"]);
  // 5 ingots: made now; 4: passed over (nothing else wanted); raw iron for it smelted.
  assert.deepEqual(ironBudget({ ...all, iron_ingot: 5 }).now.map((u) => u.item), ["iron_helmet"]);
  assert.equal(ironBudget({ ...all, iron_ingot: 5 }).spent, 5);
  assert.deepEqual(ironBudget({ ...all, iron_ingot: 4 }).covered, []);
  assert.equal(ironToSmelt({ ...all, raw_iron: 7 }), 5);
  // An iron (or better) helmet there already: none; the golden helmet is never counted as iron nor spent. 12x: then the
  // iron sword alone (the kit's sword is stone), none with one.
  assert.deepEqual(ironOrder({ ...all, iron_helmet: 1 }).map((u) => u.item), ["iron_sword"]);
  assert.deepEqual(ironOrder({ ...all, golden_helmet: 0, diamond_helmet: 1 }).map((u) => u.item), ["iron_sword"]);
  assert.deepEqual(ironOrder({ ...all, iron_helmet: 1, iron_sword: 1 }), []);
  assert.ok(!ironOrder(all).some((u) => u.item === "golden_helmet"));
});

test("7v: the quiet moment, 5 ingots, the golden helmet and the other iron pieces worn: in the overworld the iron helmet made and put on; in the Nether made and carried", () => {
  const over = earlyGearPlan(view({ ...KIT, iron_ingot: 5 }, { dimension: "overworld" }));
  assert.ok(over.plan, over.why);
  assert.deepEqual(over.plan.wear, [], "the first tier has nothing: the golden helmet stays on until there is an iron one");
  assert.deepEqual(over.plan.iron, [{ item: "iron_helmet", cost: 5, slot: "head" }]);
  assert.match(over.why, /the iron budget \(5 iron ingots\): an iron_helmet \(5\) made and put on/);
  // The End as the overworld; no dimension read as outside the Nether.
  assert.deepEqual(earlyGearPlan(view({ ...KIT, iron_ingot: 5 }, { dimension: "the_end" })).plan?.iron, [{ item: "iron_helmet", cost: 5, slot: "head" }]);
  assert.deepEqual(earlyGearPlan(view({ ...KIT, iron_ingot: 5 })).plan?.iron, [{ item: "iron_helmet", cost: 5, slot: "head" }]);
  const nether = earlyGearPlan(view({ ...KIT, iron_ingot: 5 }, { dimension: "the_nether" }));
  assert.deepEqual(nether.plan?.iron, [{ item: "iron_helmet", cost: 5 }], "in the Nether the head stays golden");
  assert.match(nether.why, /an iron_helmet \(5\) made$/);
  // Afterwards (the iron helmet on, the golden one carried) in the overworld: nothing more.
  const after = earlyGearPlan(view({ ...KIT, golden_helmet: 1 }, { worn: { ...GOLD_ON, head: "iron_helmet" }, dimension: "overworld" }));
  assert.equal(after.plan, null, after.why);
});

test("7v: the head by the world (headStep): gold in the Nether and in a nether portal, the best other helmet (as good as gold) elsewhere", () => {
  const head = (worn: string | null, carried: Record<string, number>, where: Partial<GearView> = {}): string | null => {
    const step = headStep({ worn: { head: worn, torso: null, legs: null, feet: null }, carried, ...where });
    return step ? `${step.item} over ${step.over ?? "nothing"}` : null;
  };
  const OVER = { dimension: "overworld" };
  const NETHER = { dimension: "the_nether" };
  const END = { dimension: "the_end" };
  // The overworld (and the End, and no dimension): the iron helmet over the golden one; the golden one not back over it.
  assert.equal(head("golden_helmet", { iron_helmet: 1 }, OVER), "iron_helmet over golden_helmet");
  assert.equal(head("golden_helmet", { iron_helmet: 1 }, END), "iron_helmet over golden_helmet");
  assert.equal(head("golden_helmet", { iron_helmet: 1 }), "iron_helmet over golden_helmet");
  assert.equal(head("golden_helmet", { iron_helmet: 1 }, { dimension: "minecraft:overworld" }), "iron_helmet over golden_helmet");
  assert.equal(head("iron_helmet", { golden_helmet: 1 }, OVER), null);
  assert.equal(head("iron_helmet", { golden_helmet: 1 }, END), null);
  // Diamond, chainmail, turtle and copper as good as gold or better: over it; leather is not.
  assert.equal(head("golden_helmet", { diamond_helmet: 1 }, OVER), "diamond_helmet over golden_helmet");
  assert.equal(head("golden_helmet", { chainmail_helmet: 1 }, OVER), "chainmail_helmet over golden_helmet");
  assert.equal(head("golden_helmet", { turtle_helmet: 1 }, OVER), "turtle_helmet over golden_helmet");
  assert.equal(head("golden_helmet", { leather_helmet: 1 }, OVER), null);
  // Nothing worn: iron before gold; only gold: gold (better than nothing); over leather, gold.
  assert.equal(head(null, { golden_helmet: 1, iron_helmet: 1 }, OVER), "iron_helmet over nothing");
  assert.equal(head(null, { golden_helmet: 1 }, OVER), "golden_helmet over nothing");
  assert.equal(head("leather_helmet", { golden_helmet: 1 }, OVER), "golden_helmet over leather_helmet");
  // The Nether: the golden helmet over any other (diamond too: piglins); worn already, nothing; none carried, as 7f.
  assert.equal(head("iron_helmet", { golden_helmet: 1 }, NETHER), "golden_helmet over iron_helmet");
  assert.equal(head("diamond_helmet", { golden_helmet: 1 }, NETHER), "golden_helmet over diamond_helmet");
  assert.equal(head(null, { golden_helmet: 1, iron_helmet: 1 }, NETHER), "golden_helmet over nothing");
  assert.equal(head("golden_helmet", { iron_helmet: 1 }, NETHER), null);
  assert.equal(head("iron_helmet", {}, NETHER), null);
  assert.equal(head(null, { iron_helmet: 1 }, NETHER), "iron_helmet over nothing");
  // In a nether portal in the overworld (the way in, the arrival home): gold.
  assert.equal(head("iron_helmet", { golden_helmet: 1 }, { ...OVER, inPortal: true }), "golden_helmet over iron_helmet");
  assert.equal(head("golden_helmet", { iron_helmet: 1 }, { ...OVER, inPortal: true }), null);
  // Never over what is no helmet.
  assert.equal(head("carved_pumpkin", { golden_helmet: 1 }, NETHER), null);
  assert.equal(head("carved_pumpkin", { iron_helmet: 1 }, OVER), null);
  assert.equal(goldHead(NETHER), true);
  assert.equal(goldHead(END), false);
  assert.equal(goldHead({}), false);
});

test("7v: wearPlan's head step and the words; the other slots keep 7f's rule (never over a golden piece)", () => {
  const steps = (v: GearView): string[] => wearPlan(v).map((w) => `${w.slot}:${w.item}`);
  assert.deepEqual(steps(view({ iron_helmet: 1 }, { dimension: "overworld" })), ["head:iron_helmet"]);
  assert.deepEqual(steps(view({ iron_helmet: 1 }, { dimension: "the_nether" })), []);
  assert.deepEqual(steps(view({ golden_helmet: 1 }, { worn: { ...GOLD_ON, head: "iron_helmet" }, dimension: "the_nether" })), ["head:golden_helmet"]);
  assert.deepEqual(steps(view({ iron_boots: 1 }, { worn: { ...GOLD_ON, feet: "golden_boots" }, dimension: "overworld" })), [], "golden boots stay the model's");
  assert.match(earlyGearPlan(view({ iron_helmet: 1 }, { dimension: "overworld" })).why, /^an iron_helmet carried put on over the golden_helmet \(outside the Nether; the golden one carried for it\)$/);
  assert.match(earlyGearPlan(view({ golden_helmet: 1 }, { worn: { ...GOLD_ON, head: "iron_helmet" }, dimension: "the_nether" })).why, /^a golden_helmet carried put on over the iron_helmet \(the Nether's head\)$/);
});

test("7v: worn armour made again: a worn iron helmet of iron (the golden one carried), the golden one of gold as before", () => {
  const iron = renewPlan(view({ ...KIT, iron_ingot: 9, golden_helmet: 1 }, { worn: { ...GOLD_ON, head: "iron_helmet" }, tableNear: true, wornLeft: { head: 0.1 }, dimension: "overworld" }));
  assert.deepEqual(iron.pieces.map((p) => [p.item, p.material]), [["iron_helmet", "iron_ingot"]]);
  const gold = renewPlan(view({ ...KIT, iron_ingot: 9, gold_ingot: 5, iron_helmet: 1 }, { tableNear: true, wornLeft: { head: 0.1 }, dimension: "the_nether" }));
  assert.deepEqual(gold.pieces.map((p) => [p.item, p.material]), [["golden_helmet", "gold_ingot"]]);
});

test("7v: the gate counts a golden helmet carried (the body puts it on at the portal); 11s: none at all is no longer refused", () => {
  const items = { golden_helmet: 1, iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, stone_sword: 1, iron_pickaxe: 1, shield: 3, cooked_beef: 32, oak_boat: 2, cobblestone: 16, coal: 4 };
  const ironHead: KitView = { worn: { head: "iron_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" }, items };
  const check = netherKitCheck(ironHead);
  assert.deepEqual(check.missing, []);
  assert.equal(check.goldCarried, true);
  assert.equal(netherKitCheck({ ...ironHead, worn: { ...ironHead.worn, head: "golden_helmet" } }).goldCarried, false, "worn: not carried");
  // 11s, the owner's word (2026-11-27): out of the gate; the golden helmet is made in the Nether of its gold.
  const none = netherKitCheck({ ...ironHead, items: { ...items, golden_helmet: 0 } });
  assert.deepEqual(none.missing, []);
  assert.equal(none.goldCarried, false);
  const noChest = netherKitCheck({ ...ironHead, worn: { ...ironHead.worn, chest: null }, items: { ...items, golden_helmet: 0, iron_chestplate: 0 } });
  assert.match(kitRefusal(noChest), /^not into the Nether without the full set \(an iron \(or better\) chestplate, leggings and boots worn, .*No golden helmet is needed for the way in/);
  assert.match(FULL_NETHER_SET, /^an iron \(or better\) chestplate, leggings and boots worn/);
});

// ---- the watcher beside the reflexes (headGear.ts), on a fake bot ----

interface FakeItem {
  name: string;
  count: number;
}

function fakeBot(dimension: string, head: string | null, carried: string[], portalAt: Vec3[] = []) {
  const slots: Array<FakeItem | null> = new Array(46).fill(null);
  slots[5] = head ? { name: head, count: 1 } : null;
  carried.forEach((name, i) => {
    slots[9 + i] = { name, count: 1 };
  });
  const bot = {
    entity: { position: new Vec3(0.5, 64, 0.5) },
    game: { dimension },
    inventory: {
      slots,
      inventoryStart: 9,
      inventoryEnd: 45,
      items: () => slots.slice(9, 45).filter((s): s is FakeItem => s !== null)
    },
    blockAt: (p: Vec3) => ({ name: portalAt.some((q) => q.equals(p)) ? "nether_portal" : "air" }),
    equips: [] as string[],
    equip: async (item: FakeItem, slot: string): Promise<void> => {
      const from = slots.indexOf(item);
      const to = slot === "head" ? 5 : -1;
      if (from < 0 || to < 0) throw new Error("fake equip: unknown");
      slots[from] = slots[to];
      slots[to] = item;
      bot.equips.push(item.name);
    }
  };
  return bot;
}

function hostFor(bot: ReturnType<typeof fakeBot>, more: { locked?: boolean; towardNether?: boolean } = {}) {
  const hand = new Mutex();
  const reports: string[] = [];
  const ctx = (): ActionContext => ({ bot: bot as never, signal: new AbortController().signal, hand, activity: { fighting: false } });
  return { reports, host: { context: ctx, hand: { locked: more.locked ?? false }, towardNether: more.towardNether ?? true, report: (text: string) => reports.push(text) } };
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 150));

test("7v: watchHead: a change of world swaps the head once out of the arrival portal and settled; not before, not long after the step out, not with the hand held", async () => {
  const bot = fakeBot("the_nether", "golden_helmet", ["iron_helmet"]);
  const { reports, host } = hostFor(bot);
  const t0 = 1_000_000;
  // The first look only notes the world: no change, nothing done (in the Nether the golden helmet is right anyway).
  assert.equal(watchHead(bot as never, host, t0), false);
  bot.game.dimension = "overworld";
  assert.equal(watchHead(bot as never, host, t0 + 100), false, "the change noted, the inventory not settled yet");
  // Held hand: wait.
  assert.equal(watchHead(bot as never, { ...host, hand: { locked: true } }, t0 + 100 + HEAD_SETTLE_MS), false);
  assert.equal(watchHead(bot as never, host, t0 + 100 + HEAD_SETTLE_MS), true);
  await settle();
  assert.equal(bot.inventory.slots[5]?.name, "iron_helmet");
  assert.ok(bot.inventory.items().some((i) => i.name === "golden_helmet"), "the golden one carried");
  assert.deepEqual(reports, ["arrived in the overworld: the iron_helmet put on over the golden_helmet (carried)"]);
  // Right now: nothing more to do.
  assert.equal(watchHead(bot as never, host, t0 + 200 + HEAD_SETTLE_MS), false);
  // Into the End, the golden helmet on (a model's equip): iron at once; too long after the change: left to the quiet moments.
  bot.inventory.slots[5] = { name: "golden_helmet", count: 1 };
  bot.inventory.slots[9] = { name: "iron_helmet", count: 1 };
  bot.game.dimension = "the_end";
  const t1 = t0 + 60_000;
  assert.equal(watchHead(bot as never, host, t1), false);
  // Out at once (no portal), the window from then: looked at too late, left to the quiet moments.
  assert.equal(watchHead(bot as never, { ...host, hand: { locked: true } }, t1 + HEAD_SETTLE_MS), false);
  assert.equal(watchHead(bot as never, host, t1 + HEAD_SETTLE_MS + HEAD_AFTER_CHANGE_MS + 1), false, "too long after the step out");
  bot.game.dimension = "overworld";
  watchHead(bot as never, host, t1 + 100_000);
  bot.game.dimension = "the_end";
  watchHead(bot as never, host, t1 + 200_000);
  assert.equal(watchHead(bot as never, host, t1 + 200_000 + HEAD_SETTLE_MS), true);
  await settle();
  assert.equal(bot.inventory.slots[5]?.name, "iron_helmet");
  assert.equal(reports[reports.length - 1], "arrived in the End: the iron_helmet put on over the golden_helmet (carried)");
  // Into the Nether with the iron helmet on (no portal of the body's own): gold at once.
  bot.game.dimension = "the_nether";
  watchHead(bot as never, host, t1 + 300_000);
  assert.equal(watchHead(bot as never, host, t1 + 300_000 + HEAD_SETTLE_MS), true);
  await settle();
  assert.equal(bot.inventory.slots[5]?.name, "golden_helmet");
});

test("7v: watchHead: standing in a nether portal in the overworld on the way in, the golden helmet goes on; not in an arrival portal; the arrival waits until out of it", async () => {
  const feet = new Vec3(0, 64, 0);
  const bot = fakeBot("overworld", "iron_helmet", ["golden_helmet"], [feet, feet.offset(0, 1, 0)]);
  const { reports, host } = hostFor(bot, { towardNether: false });
  const t0 = 2_000_000;
  assert.equal(watchHead(bot as never, host, t0), false, "an arrival portal: no gold");
  assert.equal(watchHead(bot as never, { ...host, towardNether: true }, t0 + 50), true);
  await settle();
  assert.equal(bot.inventory.slots[5]?.name, "golden_helmet");
  assert.deepEqual(reports, ["in a nether portal on the way into the Nether: the golden_helmet put on over the iron_helmet (carried)"]);
  // Back from the Nether, in the arrival portal in the overworld: the golden helmet kept until out of it.
  bot.game.dimension = "the_nether";
  watchHead(bot as never, host, t0 + 10_000);
  bot.game.dimension = "overworld";
  watchHead(bot as never, host, t0 + 20_000);
  assert.equal(watchHead(bot as never, host, t0 + 20_000 + HEAD_SETTLE_MS), false, "still in the arrival portal");
  // A slow arrival: out of the portal long after the change (the ground loading), the head still swapped at once.
  bot.entity.position = new Vec3(3.5, 64, 0.5);
  assert.equal(watchHead(bot as never, host, t0 + 20_000 + HEAD_AFTER_CHANGE_MS + 5_000), true);
  await settle();
  assert.equal(bot.inventory.slots[5]?.name, "iron_helmet");
});

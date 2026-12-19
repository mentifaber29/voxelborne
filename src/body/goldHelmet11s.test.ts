// Round 11s, the owner's word (2026-11-27, translated): "For the Nether kit, change the golden helmet so that it is no longer
// in the gate and no longer has to be crafted in the overworld. The bot should simply take along the gold it has already
// found in the overworld (it should still keep an eye out for gold: when it sees some, it takes it for the helmet, or
// crafts it when it can). Otherwise it must make up the rest, worst case all of it, in the Nether with nuggets [...] adjust
// the docs too, so that it does not still want to strip mine for gold for the helmet in the overworld to get into the
// Nether." Without a server: the gold's rules (goldHelmet.ts), the first helmet made of the gold carried (earlyGear.ts
// goldHelmetPlan), the raw gold smelted and the gold ore taken along the way (cook.ts), and a scan that no pack, prompt,
// kit line or refusal says the golden helmet is needed or made before the Nether.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { HELMET_INGOTS, NUGGETS_PER_INGOT, goldToSmelt, goldWanted, goldWorth, goldenHelmetHeld } from "./goldHelmet";
import { earlyGearPlan, goldHelmetPlan, type GearView } from "./earlyGear";
import { callIsCoal, callIsGold, judgeGold, rawCarried, type GoldWatchState } from "./cook";
import { FULL_NETHER_SET, GOLD_AT_PORTAL, GOLD_WAY, KIT_EXTRAS, GATHER_CALL, kitRefusal, netherKitCheck, type KitView } from "./netherKit";
import { kitLines } from "./roomChoice";
import { caveCueText } from "./caves";
import { SYSTEM_PROMPT, TEAM_SYSTEM_PROMPT } from "../brain/prompt";
import { SCENARIOS } from "../eval/scenarios";
import { ironReserveKnobs } from "./ironReserve";

// 14s3: these pin the line's gate (the set, the food, the boat); the reserve's iron at the gate is netherGate14s3.test.ts's.
ironReserveKnobs.gate = false;

const IRON_ON = { head: "iron_helmet", torso: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" };
/** The Nether kit after the overworld (11s: an iron helmet, no golden one), wood for a table, room. */
function view(carried: Record<string, number>, more: Partial<GearView> = {}): GearView {
  return {
    worn: { ...IRON_ON },
    offHand: "shield",
    carried: { stone_sword: 1, iron_pickaxe: 1, stone_pickaxe: 1, oak_log: 8, cooked_beef: 30, oak_door: 3, iron_ingot: 2, ...carried },
    tableNear: false,
    free: 6,
    wornLeft: { head: 0.9, torso: 0.9, legs: 0.9, feet: 0.9 },
    pickaxes: [{ name: "iron_pickaxe", left: 0.8 }, { name: "stone_pickaxe", left: 1 }],
    dimension: "overworld",
    ...more
  };
}

test("11s: the gold's rules: ingots, raw gold and whole ingots of nuggets count; a helmet worn or carried wants none", () => {
  assert.equal(HELMET_INGOTS, 5);
  assert.equal(NUGGETS_PER_INGOT, 9);
  assert.equal(goldWorth({}), 0);
  assert.equal(goldWorth({ gold_ingot: 2, raw_gold: 1, gold_nugget: 17 }), 4, "17 nuggets: one whole ingot");
  assert.equal(goldWanted({ gold_ingot: 2, raw_gold: 1, gold_nugget: 17 }), true);
  assert.equal(goldWanted({ gold_ingot: 2, raw_gold: 1, gold_nugget: 18 }), false, "5 ingots' worth");
  assert.equal(goldWanted({ golden_helmet: 1 }), false, "a helmet worn or carried");
  assert.equal(goldenHelmetHeld({ golden_helmet: 1 }), true);
  // The raw gold the furnace takes: what the helmet still wants beyond ingots and nuggets, at most what is carried.
  assert.equal(goldToSmelt({ raw_gold: 6 }), 5);
  assert.equal(goldToSmelt({ raw_gold: 6, gold_ingot: 3 }), 2);
  assert.equal(goldToSmelt({ raw_gold: 6, gold_ingot: 1, gold_nugget: 27 }), 1);
  assert.equal(goldToSmelt({ raw_gold: 2 }), 2);
  assert.equal(goldToSmelt({ raw_gold: 6, gold_ingot: 5 }), 0);
  assert.equal(goldToSmelt({ raw_gold: 6, golden_helmet: 1 }), 0, "the helmet there: no gold smelted for it");
});

test("11s: the cook watcher's ore loads: the iron budget's raw iron first, then the helmet's raw gold, then food; a furnace makes it", () => {
  assert.deepEqual(rawCarried({ raw_gold: 7, beef: 4 }), [{ name: "raw_gold", count: 5 }, { name: "beef", count: 4 }]);
  assert.deepEqual(rawCarried({ raw_gold: 7, beef: 4 }, { ores: false }), [{ name: "beef", count: 4 }], "beside the model's smelt: food only");
  assert.deepEqual(rawCarried({ raw_gold: 7, gold_ingot: 4, beef: 4 }), [{ name: "raw_gold", count: 1 }, { name: "beef", count: 4 }]);
  assert.deepEqual(rawCarried({ raw_gold: 7, golden_helmet: 1, beef: 4 }), [{ name: "beef", count: 4 }]);
});

test("11s: the first golden helmet of the gold carried: 5 ingots, or the nuggets made into them first; a table and room; carried outside the Nether, on in it", () => {
  // No gold, or too little: nothing made.
  assert.equal(goldHelmetPlan(view({})).plan, null);
  assert.match(goldHelmetPlan(view({ gold_ingot: 2, gold_nugget: 26 })).why, /^4 of 5 gold ingots' worth$/);
  assert.equal(goldHelmetPlan(view({ raw_gold: 5 })).plan, null, "raw gold is the furnace's first");
  // 5 ingots: the helmet, carried for the Nether (the iron one worn outside it).
  assert.deepEqual(goldHelmetPlan(view({ gold_ingot: 5 })).plan, { ingots: 0, wear: false });
  // Nuggets: the ingots made of them first (9 each).
  assert.deepEqual(goldHelmetPlan(view({ gold_nugget: 45 })).plan, { ingots: 5, wear: false });
  assert.deepEqual(goldHelmetPlan(view({ gold_ingot: 2, gold_nugget: 27 })).plan, { ingots: 3, wear: false });
  assert.deepEqual(goldHelmetPlan(view({ gold_ingot: 7, gold_nugget: 40 })).plan, { ingots: 0, wear: false });
  // In the Nether (n6gold-2 at 623 s: 47 nuggets, the iron helmet worn): made and put on.
  assert.deepEqual(goldHelmetPlan(view({ gold_nugget: 47 }, { dimension: "the_nether" })).plan, { ingots: 5, wear: true });
  // One worn or carried: none (8r renews a worn one).
  assert.equal(goldHelmetPlan(view({ gold_ingot: 5, golden_helmet: 1 })).plan, null);
  assert.equal(goldHelmetPlan(view({ gold_ingot: 5 }, { worn: { ...IRON_ON, head: "golden_helmet" } })).plan, null);
  // No table and no wood for one, or no room: none.
  assert.equal(goldHelmetPlan(view({ gold_ingot: 5, oak_log: 0 })).plan, null);
  assert.deepEqual(goldHelmetPlan(view({ gold_ingot: 5, oak_log: 0 }, { tableNear: true })).plan, { ingots: 0, wear: false });
  assert.equal(goldHelmetPlan(view({ gold_ingot: 5 }, { free: 1 })).plan, null, "the table made takes the one free slot");
  assert.deepEqual(goldHelmetPlan(view({ gold_ingot: 5, crafting_table: 1 }, { free: 1 })).plan, { ingots: 0, wear: false });
});

test("11s: the quiet moment's second tier makes it (after the first tier's wear), the words say how", () => {
  // 19g: the kit's crafting table carried (without it, it is the moment's one thing: tableKit.ts).
  const plan = earlyGearPlan(view({ gold_ingot: 1, gold_nugget: 40, crafting_table: 1 }));
  assert.deepEqual(plan.plan?.gold, { ingots: 4, wear: false });
  assert.match(plan.why, /no golden helmet, 1 gold ingot and 40 gold nuggets carried: 4 gold ingots made of 36 nuggets, a golden_helmet made \(carried for the Nether\)/);
  const nether = earlyGearPlan(view({ gold_ingot: 5, crafting_table: 1 }, { dimension: "the_nether" }));
  assert.match(nether.why, /no golden helmet, 5 gold ingots carried: a golden_helmet made and put on \(the Nether's head\)/);
  // The first tier first: a carried piece to put on holds the helmet back to the next moment.
  const first = earlyGearPlan(view({ gold_ingot: 5, iron_boots: 1, crafting_table: 1 }, { worn: { ...IRON_ON, feet: null } }));
  assert.equal(first.plan?.gold ?? null, null);
  // Nothing to do: the reason names the helmet's gold.
  assert.match(earlyGearPlan(view({ gold_nugget: 20, crafting_table: 1 })).why, /golden helmet 2 of 5 gold ingots' worth$/);
});

test("11s: gold ore met in the overworld is taken while the first helmet wants gold, with an iron pickaxe, by coal's safety rule", () => {
  const s = (o: Partial<GoldWatchState> = {}): GoldWatchState => ({ mode: "on", dimension: "overworld", wanted: true, ironPickaxe: true, fighting: false, caged: false, wet: false, riding: false, ore: true, ...o });
  assert.equal(judgeGold(s()), true);
  assert.equal(judgeGold(s({ mode: "between" })), true);
  for (const not of [{ mode: "off" as const }, { dimension: "the_nether" }, { dimension: "the_end" }, { wanted: false }, { ironPickaxe: false }, { ore: false }, { fighting: true }, { caged: true }, { wet: true }, { riding: true }]) {
    assert.equal(judgeGold(s(not)), false, JSON.stringify(not));
  }
  // A call about gold itself takes it its own way: nothing taken before it; coal's calls stay coal's.
  const at = (name: string) => () => name;
  assert.equal(callIsGold("collect", ["gold_ore", 4]), true);
  assert.equal(callIsGold("collect", ["*gold_ore"]), true);
  assert.equal(callIsGold("mine", [{ x: 1, y: 2, z: 3 }], at("deepslate_gold_ore")), true);
  assert.equal(callIsGold("mine", [{ x: 1, y: 2, z: 3 }], at("coal_ore")), false);
  assert.equal(callIsGold("goTo", [{ x: 1, y: 2, z: 3 }], at("gold_ore")), false);
  assert.equal(callIsCoal("mine", [{ x: 1, y: 2, z: 3 }], at("gold_ore")), false);
  assert.equal(callIsCoal("collect", ["coal_ore", 8]), true);
});

test("11s: the gate refuses no bot for want of a golden helmet; a kit of iron armour, an iron helmet and nothing golden goes in", () => {
  const items = { iron_helmet: 1, iron_chestplate: 1, iron_leggings: 1, iron_boots: 1, stone_sword: 1, iron_pickaxe: 1, shield: 3, cooked_beef: 64, oak_boat: 2, cobblestone: 32, coal: 16 };
  const kit: KitView = { worn: { head: "iron_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" }, items };
  const check = netherKitCheck(kit);
  assert.deepEqual({ missing: check.missing, short: check.short, make: check.make }, { missing: [], short: [], make: [] });
  // Bare-headed too: the head is none of the gate.
  assert.deepEqual(netherKitCheck({ worn: { ...kit.worn, head: null }, items: { ...items, iron_helmet: 0 } }).missing, []);
  // Every refusal, from nothing to all but one part: no golden helmet among what is missing or to make.
  const partial: KitView[] = [
    { worn: { head: null, chest: null, legs: null, feet: null }, items: {} },
    { worn: { ...kit.worn, chest: null }, items: { ...items, iron_chestplate: 0 } },
    { worn: kit.worn, items: { ...items, cooked_beef: 4 } },
    { worn: kit.worn, items: { ...items, oak_boat: 0 } }
  ];
  for (const p of partial) {
    const c = netherKitCheck(p);
    assert.ok(c.missing.length > 0);
    for (const words of [...c.missing, ...c.make]) assert.doesNotMatch(words, /gold/, words);
    assert.match(kitRefusal(c), / No golden helmet is needed for the way in: /);
  }
});

/** Sentences (a period before a space ends one: mc.enterPortal() does not) that say the golden helmet (or its gold) is wanted or made before the Nether, as the line said up to 11s. */
const BEFORE_NETHER: readonly RegExp[] = [
  /before the nether(?:[^.]|\.(?=\S))*golden helmet/i,
  /golden helmet(?:[^.]|\.(?=\S))*before the nether/i,
  /make (a|the) golden helmet(?:[^.]|\.(?=\S))*(and carry it|first)/i,
  /no golden helmet(?:[^.]|\.(?=\S))*refus/i,
  /golden helmet from 5 gold ingots/i,
  /gold for the helmet/i,
  /without (a|the) golden helmet(?:[^.]|\.(?=\S))*(throws|refus|missing_kit)/i,
  /a golden piece to wear/i,
  /want: \{ gold: \d/,
  /gold -16/
];

function saysBeforeNether(text: string): string | null {
  for (const re of BEFORE_NETHER) {
    const m = re.exec(text);
    if (m) return `${re}: ...${text.slice(Math.max(0, m.index - 60), m.index + m[0].length + 60)}...`;
  }
  return null;
}

test("11s, the scan: no pack, prompt, kit line, refusal or scenario goal says the golden helmet is needed or made before the Nether", () => {
  // The scan's own patterns catch the line's old words (so that they would catch them again).
  for (const old of [
    "- Before the Nether, make a golden helmet (5 gold ingots; gold ore comes with the iron and diamond mining) and carry it.",
    "Make first: a golden helmet from 5 gold ingots (raw gold smelted), carried.",
    "iron for the shield and the armour (20 ingots), gold for the helmet (5 ingots), a boat",
    "without a golden helmet (worn, or carried: it goes on at the portal) and an iron chestplate, mc.enterPortal() throws missing_kit",
    "Missing: a golden piece to wear (piglins)",
    "it is explored first with the want of what you look for ({ want: { gold: 5 } })"
  ]) assert.ok(saysBeforeNether(old), old);
  const packs = path.join(__dirname, "..", "..", "packs");
  for (const file of fs.readdirSync(packs).filter((f) => f.endsWith(".md"))) {
    const text = fs.readFileSync(path.join(packs, file), "utf8");
    assert.equal(saysBeforeNether(text), null, file);
  }
  assert.equal(saysBeforeNether(SYSTEM_PROMPT), null, "the system prompt");
  assert.equal(saysBeforeNether(TEAM_SYSTEM_PROMPT), null, "the team prompt");
  assert.equal(saysBeforeNether(kitLines().join("\n")), null, "the room's kit lines");
  for (const words of [FULL_NETHER_SET, GOLD_WAY, GOLD_AT_PORTAL, KIT_EXTRAS, GATHER_CALL]) assert.equal(saysBeforeNether(words), null, words);
  assert.equal(saysBeforeNether(kitRefusal(netherKitCheck({ worn: { head: null, chest: null, legs: null, feet: null }, items: {} }))), null, "the bare refusal");
  assert.equal(saysBeforeNether(caveCueText(400, {}, 0)), null, "the cave cue");
  const ctx = { botUsername: "Bot", origin: { x: 0, y: 64, z: 0 }, mates: ["Mate"] };
  for (const s of SCENARIOS) {
    const goal = typeof s.goal === "string" ? s.goal : (s.goal as (c: typeof ctx) => string)(ctx);
    assert.equal(saysBeforeNether(goal), null, s.id);
  }
  // The room keeps the gold carried for it; the nether pack says where the rest comes from.
  assert.match(kitLines().join("\n"), /Gold: the golden helmet and the raw gold, gold ingots and gold nuggets already carried, kept/);
  const nether = fs.readFileSync(path.join(packs, "nether.md"), "utf8");
  assert.match(nether, /no gold is mined or searched for it in the overworld/);
  assert.match(nether, /In the Nether without one it is the first job/);
});

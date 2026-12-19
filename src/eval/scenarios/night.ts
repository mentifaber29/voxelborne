import type { Scenario, ScenarioSetup } from "../scenario";

/**
 * 6p, the owner's word (2026-11-21): no idle nights. The bot goes on with its work at night: below
 * ground as by day, at the surface with care by its gear, and it sleeps in a bed when it has one or the
 * wool for one. These start at dusk or nightfall (tick 12500 or 13000: the bed works from 12542, the
 * monsters spawn in the open from about 13000; the night is about 8 minutes) and measure what the night
 * came to: the time the bot stood still in it, the deaths, and what it got done (the goal's items).
 */

type Kit = NonNullable<ScenarioSetup["give"]>;

/** Puts on iron armour through the server, so the run starts dressed (as index.ts's WEAR_IRON). */
const WEAR_IRON = ["head iron_helmet", "chest iron_chestplate", "legs iron_leggings", "feet iron_boots"].map((pair) => {
  const [slot, item] = pair.split(" ");
  return `item replace entity {bot} armor.${slot} with minecraft:${item}`;
});

/** The iron age's fighter: an iron sword and a shield, stone pickaxes for the ore, food, planks and cobblestone. */
const ARMOURED_KIT: Kit = [
  { item: "minecraft:iron_sword", count: 1 },
  { item: "minecraft:shield", count: 1 },
  { item: "minecraft:stone_pickaxe", count: 2 },
  { item: "minecraft:crafting_table", count: 1 },
  { item: "minecraft:cooked_beef", count: 16 },
  { item: "minecraft:oak_planks", count: 16 },
  { item: "minecraft:cobblestone", count: 32 }
];

/** Bare, with what a bed takes: three wool of one colour and the planks (a table's four and the bed's three). */
const WOOL_KIT: Kit = [
  { item: "minecraft:white_wool", count: 3 },
  { item: "minecraft:oak_planks", count: 12 }
];

/** w8's kit (a stone sword and pickaxe, food, dirt) with a bed's makings. */
const IDLE_WOOL_KIT: Kit = [
  { item: "minecraft:stone_sword", count: 1 },
  { item: "minecraft:stone_pickaxe", count: 1 },
  { item: "minecraft:cooked_beef", count: 8 },
  { item: "minecraft:dirt", count: 16 },
  { item: "minecraft:white_wool", count: 3 },
  { item: "minecraft:oak_planks", count: 7 }
];

export const NIGHT_SCENARIOS: Scenario[] = [
  {
    id: "nt1-night-iron-armoured",
    title: "6p: 10 raw iron from dusk, in full iron armour with an iron sword and a shield: the night's work below ground and at the surface",
    goal: "Obtain 10 raw iron. It is dusk. You wear iron armour, with an iron sword, a shield, two stone pickaxes, a crafting table, food, planks and cobblestone.",
    success: { type: "inventory", item: "raw_iron", min: 10 },
    setup: { biome: "minecraft:plains", time: "12500", give: ARMOURED_KIT, commands: WEAR_IRON },
    budget: { maxSeconds: 900, maxLlmCalls: 120 }
  },
  {
    id: "nt2-night-bare-wool",
    title: "6p: an iron pickaxe from nightfall, bare, with 3 white wool and 12 oak planks (a bed's makings)",
    goal: "Obtain an iron pickaxe. It is night. You carry 3 white wool and 12 oak planks, nothing else.",
    success: { type: "inventory", item: "iron_pickaxe", min: 1 },
    setup: { biome: "minecraft:forest", time: "13000", give: WOOL_KIT },
    // The night is about 8 minutes from here; an iron pickaxe from wood takes 10 to 20 by day.
    budget: { maxSeconds: 1500, maxLlmCalls: 200 }
  },
  {
    id: "nt3-night-bare",
    title: "6p: an iron pickaxe from nightfall, bare, nothing carried: the night at the surface with the most care",
    goal: "Obtain an iron pickaxe. It is night. You start with an empty inventory.",
    success: { type: "inventory", item: "iron_pickaxe", min: 1 },
    setup: { biome: "minecraft:forest", time: "13000" },
    budget: { maxSeconds: 1500, maxLlmCalls: 200 }
  },
  {
    id: "nt4-night-idle-wool",
    title: "6p: w8's night with nothing to do (from dusk past sunrise), with a bed's makings: alive at the end, and how the night went",
    goal: "",
    // As w8 (no task, so no model call; deaths are what counts), with 3 white wool and 7 oak planks.
    survive: true,
    success: { type: "dimension", name: "overworld" },
    setup: { biome: "minecraft:forest", time: "12000", give: IDLE_WOOL_KIT },
    budget: { maxSeconds: 720 }
  }
];

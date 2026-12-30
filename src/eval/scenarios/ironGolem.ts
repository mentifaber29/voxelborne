// Round golem1 (docs/phases/golem1.md): the iron golem's scenarios, the second task mode's (src/core/taskModes.ts IRON_GOLEM).
// The owner, 2026-12-28: the bot is to build the golem itself and then beat it, losing as little health as can be.
//  - ig1-golem-built: the ingots, a pumpkin, shears and a crafting table are carried; built, beaten, its iron picked up. In
//    full iron armour, which the owner calls the usual case.
//  - ig2-golem-met: a golem nobody built stands 12 blocks off: that one strikes back. No armour, so that a stand its blows
//    reach shows.
// The kill as the world shows it: a golem drops 3 to 5 iron ingots, and neither kit leaves any ingot or iron block beside
// them (ig1's 36 ingots are the golem's four blocks: carried still, or crafted back, they are 9 and more).
// Any world: plains near the run's origin.
import type { Condition } from "../../core/conditions";
import { IRON_GOLEM } from "../../core/taskModes";
import type { Scenario } from "../scenario";

const IRON_WORN = [
  ["head", "helmet"],
  ["chest", "chestplate"],
  ["legs", "leggings"],
  ["feet", "boots"]
].map(([slot, piece]) => `item replace entity {bot} armor.${slot} with minecraft:iron_${piece}`);

export const GOLEM_KIT: Array<{ item: string; count: number }> = [
  { item: "minecraft:iron_ingot", count: 36 },
  { item: "minecraft:pumpkin", count: 1 },
  { item: "minecraft:shears", count: 1 },
  { item: "minecraft:crafting_table", count: 1 },
  { item: "minecraft:iron_sword", count: 1 },
  { item: "minecraft:iron_pickaxe", count: 1 },
  { item: "minecraft:cobblestone", count: 64 },
  { item: "minecraft:cooked_beef", count: 16 }
];

export const GOLEM_MET_KIT: Array<{ item: string; count: number }> = [
  { item: "minecraft:iron_sword", count: 1 },
  { item: "minecraft:iron_pickaxe", count: 1 },
  { item: "minecraft:iron_shovel", count: 1 },
  { item: "minecraft:cobblestone", count: 64 },
  { item: "minecraft:cooked_beef", count: 16 }
];

/** A dead golem's ingots carried, and no golem's worth of iron that was never built with. */
export const GOLEM_KILLED: Condition = {
  type: "all",
  of: [
    { type: "inventory", item: "iron_ingot", min: 3 },
    { type: "not", of: { type: "inventory", item: "iron_ingot", min: 9 } },
    { type: "not", of: { type: "inventory", item: "iron_block", min: 1 } }
  ]
};

export const IRON_GOLEM_SCENARIOS: Scenario[] = [
  {
    id: "ig1-golem-built",
    title: "an iron golem built of carried ingots and a pumpkin, then killed and its iron picked up (golem1)",
    goal: "Build an iron golem, then fight it and kill it, losing as little health as you can, and pick up the iron it drops. You wear iron armour and carry 36 iron ingots, a pumpkin, shears, a crafting table, an iron sword, an iron pickaxe, 64 cobblestone and 16 cooked beef.",
    success: GOLEM_KILLED,
    setup: { biome: "minecraft:plains", give: GOLEM_KIT, commands: IRON_WORN },
    modes: [IRON_GOLEM],
    stopOnDeath: true,
    budget: { maxSeconds: 600, maxLlmCalls: 30 }
  },
  {
    id: "ig2-golem-met",
    title: "an iron golem no player built, killed without armour and its iron picked up (golem1)",
    goal: "Kill the iron golem that stands about 12 blocks east of you, losing as little health as you can, and pick up the iron it drops. No player built it, so it strikes back. You wear no armour and carry an iron sword, an iron pickaxe, an iron shovel, 64 cobblestone and 16 cooked beef.",
    success: GOLEM_KILLED,
    setup: {
      biome: "minecraft:plains",
      give: GOLEM_MET_KIT,
      commands: ["execute at {bot} positioned ~12 ~ ~1 positioned over motion_blocking_no_leaves run summon minecraft:iron_golem ~ ~ ~ {PlayerCreated:0b}"]
    },
    modes: [IRON_GOLEM],
    stopOnDeath: true,
    budget: { maxSeconds: 600, maxLlmCalls: 30 }
  }
];

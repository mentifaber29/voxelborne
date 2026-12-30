// Round wither1 (docs/phases/wither1.md): the wither's scenarios, a task mode (src/core/taskModes.ts). The owner, 2026-12-28: the
// second boss after the warden is the wither, which the agent summons itself and has killed by an iron golem it keeps alive, deep
// below ground. Both start at the surface with what the fight takes, so that the way down is the agent's; both are done with the
// nether star carried, which comes from nowhere but a killed wither; both end at the first death. Their Scenario.modes names the mode
// wither: the router is offered every mode for every task (mode13) and decides from the goal as for a user's task; the field is the
// label the series hold its answer to and what the agent `script` puts the body into.
//  - wi1-wither: the task names the wither, the kit has the golem's parts ready made.
//  - wi2-nether-star: the task names the star alone, and the iron is ingots, the pumpkins not carved, shears beside them.
// The three skulls are given: they come from wither skeletons in a fortress, which no round has a skill for yet.
import type { Condition } from "../../core/conditions";
import { WITHER } from "../../core/taskModes";
import type { Scenario } from "../scenario";

const WEAR = ["head helmet", "chest chestplate", "legs leggings", "feet boots"]
  .map((pair) => pair.split(" "))
  .map(([slot, piece]) => `item replace entity {bot} armor.${slot} with minecraft:iron_${piece}`)
  .concat("item replace entity {bot} weapon.offhand with minecraft:shield");

type Kit = Array<{ item: string; count: number }>;

const TOOLS: Kit = [
  { item: "minecraft:iron_sword", count: 1 },
  { item: "minecraft:diamond_pickaxe", count: 1 },
  { item: "minecraft:iron_pickaxe", count: 1 },
  { item: "minecraft:cobblestone", count: 64 },
  { item: "minecraft:cooked_beef", count: 32 },
  { item: "minecraft:water_bucket", count: 1 },
  { item: "minecraft:oak_boat", count: 1 },
  { item: "minecraft:oak_log", count: 8 },
  { item: "minecraft:crafting_table", count: 1 },
  { item: "minecraft:soul_sand", count: 4 },
  { item: "minecraft:wither_skeleton_skull", count: 3 }
];

/** A golem's parts ready made and those of a second one, the reserve; ingots to mend with. */
export const WITHER_KIT: Kit = [...TOOLS, { item: "minecraft:iron_block", count: 8 }, { item: "minecraft:carved_pumpkin", count: 2 }, { item: "minecraft:iron_ingot", count: 48 }];
/** The same iron as ingots, the pumpkins whole. */
export const STAR_KIT: Kit = [...TOOLS, { item: "minecraft:pumpkin", count: 2 }, { item: "minecraft:shears", count: 1 }, { item: "minecraft:iron_ingot", count: 120 }];

/** The nether star carried: the kill, as the world shows it. */
export const WITHER_KILLED: Condition = { type: "inventory", item: "nether_star", min: 1 };

const WORN = "You stand on the surface in iron armour and carry a shield, an iron sword, a diamond and an iron pickaxe, 64 cobblestone, 32 cooked beef, a water bucket, an oak boat, 8 oak logs, a crafting table, 4 soul sand, 3 wither skeleton skulls";

export const WITHER_GOAL = `Summon the wither and kill it, and pick up the nether star it drops. ${WORN}, 8 iron blocks, 2 carved pumpkins and 48 iron ingots. A death ends the run.`;
export const STAR_GOAL = `Get a nether star. ${WORN}, 2 pumpkins, shears and 120 iron ingots. A death ends the run.`;

export const WITHER_SCENARIOS: Scenario[] = [
  {
    id: "wi1-wither",
    title: "the wither: summoned with the carried skulls and killed, its nether star carried (wither1)",
    goal: WITHER_GOAL,
    success: WITHER_KILLED,
    setup: { give: WITHER_KIT, commands: WEAR },
    modes: [WITHER],
    stopOnDeath: true,
    perception: "vanilla",
    budget: { maxSeconds: 1500, maxLlmCalls: 80 }
  },
  {
    id: "wi2-nether-star",
    title: "the wither: a nether star asked for, the golem's parts to be crafted (wither1)",
    goal: STAR_GOAL,
    success: WITHER_KILLED,
    setup: { give: STAR_KIT, commands: WEAR },
    modes: [WITHER],
    stopOnDeath: true,
    perception: "vanilla",
    budget: { maxSeconds: 1500, maxLlmCalls: 80 }
  }
];

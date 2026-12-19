import { settlementBuiltKey } from "../../build/packageTools";
import type { Condition } from "../../core/conditions";
import type { Vec3Like } from "../../core/worldState";
import type { Scenario } from "../scenario";

/**
 * Round w5b: an agent describes a small settlement, the build planner plans and designs it, and
 * the agent builds every work package itself (src/build/packageTools.ts: plan_settlement,
 * work_packages, take_package). The way it is meant to be used: the model writes the description
 * in its own words, nothing is released by the harness. It needs the planner in agents mode at
 * PIPELINE_PLANNER_URL (with the real /v1 drafter behind it) and AGENT_WORLD_API_PORT, so that the
 * agent's process serves the planner's world API from its own bot: `npx tsx
 * src/build/settlementRun.ts` starts all of it and runs this scenario. Materials: building only,
 * no gathering. The kit is given; the blocks are in chests west of the start, and the agent takes
 * what each package lacks. Success: the planner has every plot built, and the world shows every
 * built package's cells (registered by the package tools once the plan is finished).
 */

/** Building blocks a drafter likes, scaled for three small houses and a road; at most 20 stacks a chest (an RCON line). */
const STOCK: Array<Array<[string, number]>> = [
  [["cobblestone", 64], ["cobblestone", 64], ["cobblestone", 64], ["cobblestone", 64], ["cobblestone", 64], ["cobblestone", 64], ["stone_bricks", 64], ["stone_bricks", 64], ["stone_bricks", 64], ["stone", 64], ["stone", 64], ["mossy_cobblestone", 64], ["andesite", 64], ["polished_andesite", 64], ["smooth_stone", 64], ["bricks", 64], ["bricks", 64]],
  [["oak_planks", 64], ["oak_planks", 64], ["oak_planks", 64], ["oak_planks", 64], ["oak_planks", 64], ["spruce_planks", 64], ["spruce_planks", 64], ["spruce_planks", 64], ["dark_oak_planks", 64], ["dark_oak_planks", 64], ["birch_planks", 64], ["oak_log", 64], ["oak_log", 64], ["spruce_log", 64], ["spruce_log", 64], ["dark_oak_log", 64], ["stripped_oak_log", 64], ["birch_log", 64]],
  [["oak_stairs", 64], ["oak_stairs", 64], ["spruce_stairs", 64], ["spruce_stairs", 64], ["dark_oak_stairs", 64], ["cobblestone_stairs", 64], ["stone_brick_stairs", 64], ["brick_stairs", 64], ["oak_slab", 64], ["spruce_slab", 64], ["dark_oak_slab", 64], ["cobblestone_slab", 64], ["stone_brick_slab", 64], ["smooth_stone_slab", 64], ["brick_slab", 64]],
  [["glass_pane", 64], ["glass_pane", 64], ["glass", 64], ["oak_door", 8], ["spruce_door", 8], ["dark_oak_door", 8], ["torch", 64], ["lantern", 16], ["oak_fence", 64], ["spruce_fence", 64], ["cobblestone_wall", 64], ["oak_trapdoor", 32], ["spruce_trapdoor", 32], ["ladder", 32], ["white_terracotta", 64], ["white_wool", 64], ["flower_pot", 16]],
  [["gravel", 64], ["gravel", 64], ["gravel", 64], ["gravel", 64], ["dirt", 64], ["dirt", 64], ["dirt", 64], ["dirt", 64], ["sand", 64], ["oak_fence_gate", 8], ["spruce_fence_gate", 8], ["hay_block", 32]]
];

/**
 * The chests, three west of the start, in a row southwards, facing east; filled by command (the
 * harness's). Their row and the strip in front of them cleared to the sky first, on a floor: on a
 * slope the chests stood buried in the hill (w2c, settlement run 7: 34 of 74 model calls went on
 * digging them free before the first package).
 */
function chests(): string[] {
  const ground = [
    "execute at {bot} run fill ~-4 ~ ~-5 ~-1 ~6 ~5 minecraft:air",
    "execute at {bot} run fill ~-4 ~-1 ~-5 ~-1 ~-1 ~5 minecraft:grass_block"
  ];
  return [
    ...ground,
    ...STOCK.map((stock, i) => {
      const items = stock.map(([item, count], slot) => `{Slot:${slot}b,id:"minecraft:${item}",count:${count}}`).join(",");
      return `execute at {bot} run setblock ~-3 ~ ~${2 * i - 4} minecraft:chest[facing=east]{Items:[${items}]}`;
    })
  ];
}

const BLOCKS = [...new Set(STOCK.flat().map(([item]) => item))];

/** Tools, the water bucket, dirt for helper columns, food: what a builder carries (src/build/testing/buildTest.ts's kit). */
const KIT = [
  { item: "minecraft:water_bucket", count: 1 },
  { item: "minecraft:diamond_pickaxe", count: 1 },
  { item: "minecraft:diamond_shovel", count: 1 },
  { item: "minecraft:diamond_axe", count: 1 },
  { item: "minecraft:dirt", count: 64 },
  { item: "minecraft:bread", count: 16 }
];

/** The settlement's ground: east of the start, 40 by 40, its west edge 6 blocks east of the chests. */
export function settlementArea(origin: { x: number; z: number }): { x: number; z: number; width: number; depth: number } {
  return { x: origin.x + 4, z: origin.z - 20, width: 40, depth: 40 };
}

/** The settlement's goal; with `agents` above 1, the owner's "use N agents" and how the work is split (w6). */
function settlementGoal(origin: { x: number; z: number }, agents: number): string {
  const a = settlementArea(origin);
  const ground = `The open ground east of you is yours: the area with its north-west corner at x=${a.x}, z=${a.z}, ${a.width} blocks east and ${a.depth} south. `;
  const ask =
    `Describe a few small houses (${agents > 1 ? "three or four" : "two or three"}) and a road between them, in a style you choose and of blocks the chests hold, and ask the planner for it with plan_settlement, giving the chests' blocks you want as its blocks. `;
  const blocks = `You carry tools, a water bucket, dirt and food, but no building blocks: those are in the five chests just west of where you start (${BLOCKS.join(", ")}); each build takes what it lacks from them by itself.`;
  if (agents <= 1) return `Plan a small settlement with the build planner and build it yourself. ${ground}${ask}Then build every work package the planner hands out, in its order, until it has none left. ${blocks}`;
  return (
    `Plan a small settlement with the build planner and build it with sub-agents: use ${agents} agents. ${ground}${ask}` +
    `Then split the building: ask the planning step (plan_split), and give each sub-agent the goal of building work packages of this settlement (work_packages, take_package, wait_build) until the planner has none left; build packages yourself too. ` +
    `A package one agent has taken is not open to the others; the planner hands them out in its order as the ground they need is built. ${blocks} Sub-agents join beside you with nothing: each build takes its blocks by itself, so they need nothing from you. ` +
    `Finish when the planner has no package left and every sub-agent has ended.`
  );
}

const settlement = (id: string, title: string, agents: number, maxSeconds: number, maxLlmCalls: number): Scenario => ({
  id,
  title,
  goal: (ctx) => settlementGoal(ctx.origin, agents),
  success: (ctx) => ({ type: "dynamic", key: settlementBuiltKey(ctx.botUsername), description: "the settlement planned by the planner, built package by package" }),
  setup: { biome: "minecraft:plains", time: "day", give: KIT, commands: chests() },
  // The harness keeps it day for the long build, as the build tests' site does (keepQuiet).
  timed: Array.from({ length: Math.ceil(maxSeconds / 300) }, (_, i) => ({ afterSeconds: 300 * (i + 1), command: "time set day" })),
  budget: { maxSeconds, maxLlmCalls }
});

/**
 * w6: the same settlement with "use 2 agents" and "use 4 agents": the planner's packages split
 * among separate LLM agents in a parent-child hive (src/brain/spawn/), each with the build and
 * package tools on its own bot. Meant for BRAIN_MULTIAGENT=on, BRAIN_JOIN=parent (the site is far
 * from the world spawn) and BUILD_SUPPLY=given (the building is tested, not the fetching):
 * `npx tsx src/build/settlementRun.ts --scenario bw6-settlement-2` sets them.
 */
/** The homestead's chest for what the agents bring: 7 west of the start, on a stone floor, west of the depot's row. */
function storeAt(origin: Vec3Like): Vec3Like {
  return { x: origin.x - 7, y: origin.y, z: origin.z };
}

function storeCommands(): string[] {
  return [
    "execute at {bot} run fill ~-8 ~-1 ~-1 ~-6 ~-1 ~1 minecraft:stone",
    "execute at {bot} run fill ~-8 ~ ~-1 ~-6 ~3 ~1 minecraft:air",
    "execute at {bot} run setblock ~-7 ~ ~ minecraft:chest[facing=east]"
  ];
}

/**
 * What the food and the wood come from, the same in every run (a server used for many runs has few
 * animals left, and a plains site few trees): ten cows 16 to 30 blocks west and south-west of the
 * start, and eight oaks 20 to 34 blocks west and north-west, all away from the settlement's ground east.
 */
function homesteadCommands(): string[] {
  const cows = [[-16, 6], [-20, -4], [-24, 10], [-18, 16], [-26, 2], [-22, 20], [-28, -8], [-30, 12], [-17, -12], [-25, 24]];
  const oaks = [[-22, -14], [-26, -20], [-30, -12], [-34, -18], [-20, -24], [-28, -28], [-24, -32], [-32, -26]];
  return [
    ...cows.map(([dx, dz]) => `execute at {bot} positioned ~${dx} ~8 ~${dz} positioned over motion_blocking_no_leaves run summon minecraft:cow ~ ~ ~`),
    ...oaks.map(([dx, dz]) => `execute at {bot} positioned ~${dx} ~8 ~${dz} positioned over motion_blocking_no_leaves run place feature minecraft:oak ~ ~ ~`)
  ];
}

/**
 * w6, the owner's example ("one gets gear, one gets food, one wood"): a larger plan of
 * unlike parts, split among separate LLM agents by the planning step. The settlement is built from
 * the planner's packages with every block at hand (the depot, and BUILD_SUPPLY=given), so the
 * building is tested and not the fetching; food, wood and gear are gathered for real by agents
 * that join with nothing.
 */
function homestead(): Scenario {
  return {
    id: "bw6-homestead",
    title: "A homestead with \"use 4 agents\": the settlement built from the planner's packages, and food, wood and iron gear brought into a chest, split among the agents (w6)",
    goal: (ctx) => {
      const a = settlementArea(ctx.origin);
      const c = storeAt(ctx.origin);
      return (
        `Set up a homestead here, and use 4 agents: a small settlement planned by the build planner and built, and a chest of supplies for its settlers. The two parts need nothing of each other. ` +
        `First, a small settlement: plan it with the build planner (plan_settlement) on the open ground east of you, the area with its north-west corner at x=${a.x}, z=${a.z}, ${a.width} blocks east and ${a.depth} south: two small houses and a road between them, of blocks the depot chests hold; then build every work package the planner hands out until it has none left. ` +
        `The building blocks are in the five depot chests just west of where you start (${BLOCKS.join(", ")}); each build takes what it lacks from them by itself. ` +
        `Second, supplies for the settlers, into the chest at x=${c.x}, y=${c.y}, z=${c.z}: 16 cooked beef (cows graze west of the start), 64 logs cut from trees (oaks stand to the north-west; the depot's logs are for the builds), and gear: 2 iron pickaxes and an iron sword. ` +
        `Ask the planning step (plan_split) how to split the work; sub-agents join beside you with nothing. Finish when the planner has no package left, the chest holds all of it, and every sub-agent has ended.`
      );
    },
    success: (ctx): Condition => {
      const pos = storeAt(ctx.origin);
      return {
        type: "all",
        of: [
          { type: "dynamic", key: settlementBuiltKey(ctx.botUsername), description: "the settlement planned by the planner, built package by package" },
          { type: "chestItems", pos, item: "cooked_beef", min: 16 },
          { type: "any", of: ["oak_log", "birch_log", "spruce_log"].map((item) => ({ type: "chestItems" as const, pos, item, min: 64 })) },
          { type: "chestItems", pos, item: "iron_pickaxe", min: 2 },
          { type: "chestItems", pos, item: "iron_sword", min: 1 }
        ]
      };
    },
    setup: { biome: "minecraft:plains", time: "day", give: KIT, commands: [...chests(), ...storeCommands(), ...homesteadCommands()] },
    timed: Array.from({ length: 12 }, (_, i) => ({ afterSeconds: 300 * (i + 1), command: "time set day" })),
    budget: { maxSeconds: 3600, maxLlmCalls: 1500 }
  };
}

export const SETTLEMENT_SCENARIOS: Scenario[] = [
  settlement("bw5-settlement", "Describe a small settlement, have the build planner plan and design it, and build all of it yourself", 1, 7200, 300),
  settlement("bw6-settlement-2", "The settlement with \"use 2 agents\": its work packages split between the parent and a sub-agent (w6)", 2, 7200, 500),
  settlement("bw6-settlement-4", "The settlement with \"use 4 agents\": its work packages split among the parent and three sub-agents (w6)", 4, 7200, 800),
  homestead()
];

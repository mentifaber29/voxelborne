import type { Condition } from "../../core/conditions";
import type { Vec3Like } from "../../core/worldState";
import type { Scenario } from "../scenario";

/**
 * Phase 5h: sub-agents. The same scenario runs with BRAIN_MULTIAGENT off and on (the environment
 * of `npm run eval`); the trace's `spawn_config` says which. Both start at the world spawn, where a
 * sub-agent joins as a new player, so its way to the work is a real cost but not a trip across the
 * map.
 */

/** The chest: 8 east and 5 south of the start, at the feet's level, on a stone floor (as w2's). */
function chestAt(origin: Vec3Like): Vec3Like {
  return { x: origin.x + 8, y: origin.y, z: origin.z + 5 };
}

function chestCommands(): string[] {
  return [
    "execute at {bot} run fill ~7 ~-1 ~4 ~9 ~-1 ~6 minecraft:stone",
    "execute at {bot} run fill ~7 ~ ~4 ~9 ~2 ~6 minecraft:air",
    "execute at {bot} run setblock ~8 ~ ~5 minecraft:chest[facing=west]"
  ];
}

/**
 * Ten cows 14 to 24 blocks around the start, on the ground: the world spawn of a server used for
 * many runs has few animals left, and the measurement is about splitting the work, not about a
 * search for cows. The same for both modes.
 */
function cowCommands(): string[] {
  const spots = [[16, 0], [-16, 4], [0, 18], [6, -20], [-14, -14], [20, 12], [-22, 6], [12, 20], [-6, 22], [22, -8]];
  return spots.map(([dx, dz]) => `execute at {bot} positioned ~${dx} ~8 ~${dz} positioned over motion_blocking_no_leaves run summon minecraft:cow ~ ~ ~`);
}

function inChest(origin: Vec3Like, items: Array<[string, number]>): Condition {
  const pos = chestAt(origin);
  return { type: "all", of: items.map(([item, min]) => ({ type: "chestItems", pos, item, min })) };
}

const where = (origin: Vec3Like): string => {
  const c = chestAt(origin);
  return `the chest at x=${c.x}, y=${c.y}, z=${c.z}`;
};

export const SPAWN_SCENARIOS: Scenario[] = [
  {
    id: "p1-pickaxes-and-food",
    title: "Two iron pickaxes, a furnace and 8 cooked beef into a chest, from nothing at the world spawn (5h: with sub-agents on, the food can go to one)",
    goal: (ctx) => `Put 2 iron pickaxes, a furnace and 8 cooked beef into ${where(ctx.origin)}. You start with an empty inventory.`,
    success: (ctx) => inChest(ctx.origin, [["iron_pickaxe", 2], ["furnace", 1], ["cooked_beef", 8]]),
    setup: { worldSpawn: true, commands: [...chestCommands(), ...cowCommands()] },
    // t3 (one iron pickaxe from nothing) has 2400 s; a second pickaxe, a furnace and the food on top.
    budget: { maxSeconds: 2700, maxLlmCalls: 400 }
  }
];

/**
 * Round 2 (5h2): a long task with two independent parts in two places of the Nether, reached
 * through a portal at the world spawn, so that sub-agents (who join there as new players) can follow.
 */

/** The parent's gear, worn: iron armour with a golden helmet (piglins leave a player in gold alone). */
const WEAR_IRON_WITH_GOLD = ["head golden_helmet", "chest iron_chestplate", "legs iron_leggings", "feet iron_boots"].map((pair) => {
  const [slot, item] = pair.split(" ");
  return `item replace entity {bot} armor.${slot} with minecraft:${item}`;
});

/** 5f's fortress kit (n3, r2) three times over, and two more sets of armour: for two helpers, or none. */
const THREE_KITS = [
  { item: "minecraft:iron_sword", count: 3 },
  { item: "minecraft:bow", count: 3 },
  { item: "minecraft:arrow", count: 192 },
  { item: "minecraft:cooked_beef", count: 72 },
  { item: "minecraft:cobblestone", count: 192 },
  { item: "minecraft:golden_helmet", count: 2 },
  { item: "minecraft:iron_chestplate", count: 2 },
  { item: "minecraft:iron_leggings", count: 2 },
  { item: "minecraft:iron_boots", count: 2 }
];

/**
 * A lit nether portal 4 blocks west of the start, on a stone floor with room on both sides: the
 * frame stands along z (x = start - 4, z = start + 2 to + 5), the opening 2 wide and 3 high at the
 * start's feet level. The game makes (or finds) its Nether side near the start's coordinates / 8.
 */
function portalCommands(): string[] {
  return [
    "execute at {bot} run fill ~-6 ~-1 ~1 ~-2 ~-1 ~6 minecraft:stone",
    "execute at {bot} run fill ~-6 ~ ~1 ~-2 ~4 ~6 minecraft:air",
    "execute at {bot} run fill ~-4 ~-1 ~2 ~-4 ~3 ~5 minecraft:obsidian",
    "execute at {bot} run fill ~-4 ~ ~3 ~-4 ~2 ~4 minecraft:nether_portal[axis=z]"
  ];
}

/**
 * Where the parts are, from the portal's Nether side: located on server 5's world on 16 November
 * (from the Nether at (20, 10), the world spawn's own coordinates / 8: the nearest fortress at
 * (144, 208), the nearest warped forest at (-140, 106)). A player would know it from a map; it holds
 * for that world only, and the runs of this scenario are on server 5.
 */
const NETHER_WAY = "From the portal's Nether side (near x 20, z 10 in the Nether), a nether fortress is at about x 144, z 208 (some 230 blocks to the south-east) and a warped forest at about x -140, z 106 (some 190 blocks to the west).";

const q1Goal = (origin: Vec3Like, extra = ""): string =>
  `Put 7 blaze rods and 12 ender pearls into ${where(origin)}.${extra} You stand at the world spawn beside a lit nether portal (4 blocks west of you). ${NETHER_WAY} In the Nether blazes live in fortresses, endermen in warped forests and soul sand valleys. You wear iron armour with a golden helmet (piglins leave you alone) and carry an iron sword, a bow and 64 arrows, 24 cooked beef and 64 cobblestone, and two more sets of all of it (armour, sword, bow, arrows, food, cobblestone).`;

SPAWN_SCENARIOS.push(
  {
    id: "q1-rods-and-pearls",
    title: "7 blaze rods and 12 ender pearls into a chest at the world spawn, through a portal there (5h2: two long parts in two places of the Nether)",
    goal: (ctx) => q1Goal(ctx.origin),
    success: (ctx) => inChest(ctx.origin, [["blaze_rod", 7], ["ender_pearl", 12]]),
    setup: { worldSpawn: true, give: THREE_KITS, commands: [...WEAR_IRON_WITH_GOLD, ...chestCommands(), ...portalCommands()] },
    // n3 (7 rods from beside a fortress) took 12 to 19 min in 5f, r2 (12 pearls inside a warped forest) 31 to 32 min; the way there and back on top.
    budget: { maxSeconds: 5400, maxLlmCalls: 1500 }
  },
  {
    id: "q2-rods-and-pearls-3-agents",
    title: "q1 with the owner's \"use 3 agents\" (5h2)",
    goal: (ctx) => q1Goal(ctx.origin, " Use 3 agents."),
    success: (ctx) => inChest(ctx.origin, [["blaze_rod", 7], ["ender_pearl", 12]]),
    setup: { worldSpawn: true, give: THREE_KITS, commands: [...WEAR_IRON_WITH_GOLD, ...chestCommands(), ...portalCommands()] },
    budget: { maxSeconds: 5400, maxLlmCalls: 1500 }
  }
);

/**
 * Round 2, added after the first q1 run (both agents died in the Nether's lava and at the
 * fortress, and their things were lost far from the portal): a long task with three independent
 * parts in the overworld around the world spawn, where this agent works reliably (5d's w22 and
 * round 1's p1), with the setup shared by handing over spare kits.
 */
const THREE_TOOL_KITS = [
  { item: "minecraft:iron_pickaxe", count: 3 },
  { item: "minecraft:iron_axe", count: 3 },
  { item: "minecraft:iron_sword", count: 3 },
  { item: "minecraft:furnace", count: 3 },
  { item: "minecraft:cooked_beef", count: 48 },
  { item: "minecraft:torch", count: 48 }
];

const q3Goal = (origin: Vec3Like, extra = ""): string =>
  `Put 32 iron ingots, 128 logs (any wood) and 48 coal into ${where(origin)}.${extra} You start at the world spawn with an iron pickaxe, an iron axe, an iron sword, a furnace, 16 cooked beef and 16 torches, and two more sets of the same.`;

SPAWN_SCENARIOS.push(
  {
    id: "q3-iron-logs-coal",
    title: "32 iron ingots, 128 logs and 48 coal into a chest at the world spawn, with three tool kits (5h2: three independent overworld parts)",
    goal: (ctx) => q3Goal(ctx.origin),
    success: (ctx) => inChest(ctx.origin, [["iron_ingot", 32], ["#minecraft:logs", 128], ["coal", 48]]),
    setup: { worldSpawn: true, give: THREE_TOOL_KITS, commands: chestCommands() },
    budget: { maxSeconds: 3600, maxLlmCalls: 1000 }
  },
  {
    id: "q4-iron-logs-coal-3-agents",
    title: "q3 with the owner's \"use 3 agents\" (5h2)",
    goal: (ctx) => q3Goal(ctx.origin, " Use 3 agents."),
    success: (ctx) => inChest(ctx.origin, [["iron_ingot", 32], ["#minecraft:logs", 128], ["coal", 48]]),
    setup: { worldSpawn: true, give: THREE_TOOL_KITS, commands: chestCommands() },
    budget: { maxSeconds: 3600, maxLlmCalls: 1000 }
  }
);

/**
 * p2, rewritten in 5h3. Round 1's goal asked for spawn_agent, which round 2 no longer offers, and its
 * task (8 cooked beef and 4 torches, about 15 minutes alone) is one the planning step keeps to one
 * agent, also with the owner's number (offline, gpt-6.1-sol, 3 of 3: "below the 20-minute minimum",
 * "nested delegation would leave the parent waiting"). Now the task is large enough at both levels
 * (q3's parts, more logs and coal), and the owner's "use 2 agents" at each level keeps the root to
 * one sub-agent, so that the second split can only come from that sub-agent's own plan_split.
 */
SPAWN_SCENARIOS.push({
  id: "p2-depth-two",
  title: "Sub-agents two levels deep (5h, rewritten in 5h3: through plan_split at both levels): the parent the iron, a sub-agent the logs, its own sub-agent the coal",
  goal: (ctx) =>
    `Put 16 iron ingots, 192 logs (any wood) and 64 coal into ${where(ctx.origin)}. Use 2 agents, two levels deep: you make the iron ingots, and one sub-agent of yours gathers the logs and the coal; its goal says "use 2 agents", so that it gathers the logs itself and gives the coal to a sub-agent of its own. When your part is done, wait for it, check the chest and finish. You start at the world spawn with an iron pickaxe, an iron axe, an iron sword, a furnace, 16 cooked beef and 16 torches, and two more sets of the same.`,
  success: (ctx) => inChest(ctx.origin, [["iron_ingot", 16], ["#minecraft:logs", 192], ["coal", 64]]),
  setup: { worldSpawn: true, give: THREE_TOOL_KITS, commands: chestCommands() },
  budget: { maxSeconds: 3600, maxLlmCalls: 1000 }
});

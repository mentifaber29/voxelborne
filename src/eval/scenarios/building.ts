import type { Condition } from "../../core/conditions";
import type { Vec3Like } from "../../core/worldState";
import { blockDataFor } from "../../build/blockData";
import { isAir } from "../../build/blockState";
import { designBuiltKey } from "../../build/agentTools";
import { StructureLibrary } from "../../build/library";
import { materialBill } from "../../build/materials";
import { eachCell, type Structure } from "../../build/schematic";
import type { Scenario } from "../scenario";
import { SETTLEMENT_SCENARIOS } from "./settlement";

/**
 * Round w3: the agent builds a structure of the build library with the build tools
 * (src/build/agentTools.ts) and the pack "building". The ground is made flat by the setup, the
 * materials are given (getting them is a task of its own, not this round's); success is every cell
 * of the structure in place, read from the bot's world view. Ids start with "bw" (building,
 * Windows), apart from the Mac's.
 */

const data = blockDataFor();
const library = StructureLibrary.standard(data);

/** The structure's north-west corner: 3 east and 3 south of the start, on the floor the setup lays. */
export function buildSite(origin: Vec3Like): Vec3Like {
  return { x: origin.x + 3, y: origin.y, z: origin.z + 3 };
}

/** Flat grass 18 by 18 from 3 west and 3 north of the start, cleared 12 high above it. */
const FLAT = [
  "execute at {bot} run fill ~-3 ~-2 ~-3 ~14 ~-2 ~14 minecraft:dirt",
  "execute at {bot} run fill ~-3 ~-1 ~-3 ~14 ~-1 ~14 minecraft:grass_block",
  "execute at {bot} run fill ~-3 ~ ~-3 ~14 ~12 ~14 minecraft:air"
];

/** What every builder carries (src/build/testing/buildTest.ts's kit), dirt for helper columns, and food. */
const KIT = [
  { item: "minecraft:water_bucket", count: 1 },
  { item: "minecraft:diamond_pickaxe", count: 1 },
  { item: "minecraft:diamond_shovel", count: 1 },
  { item: "minecraft:dirt", count: 32 },
  { item: "minecraft:bread", count: 8 }
];

function structure(name: string): Structure {
  const s = library.get(name)?.structure;
  if (!s) throw new Error(`no structure ${name} in the build library`);
  return s;
}

/** The structure's bill, item by item, with `less` of one item kept back. */
function billOf(s: Structure, less: Record<string, number> = {}): Array<{ item: string; count: number }> {
  const bill = materialBill([...eachCell(s)].map((c) => c.state), data);
  return Object.entries(bill.items).map(([item, n]) => ({ item: `minecraft:${item}`, count: n - (less[item] ?? 0) }));
}

/** Every cell of the structure that holds a block, at its place. */
function built(s: Structure, at: Vec3Like): Condition {
  return { type: "all", of: [...eachCell(s)].filter((c) => !isAir(c.state)).map((c) => ({ type: "blockAt", pos: { x: at.x + c.x, y: at.y + c.y, z: at.z + c.z }, block: c.state.name })) };
}

const where = (p: Vec3Like): string => `x=${p.x}, y=${p.y}, z=${p.z}`;

/**
 * Round w4: chests of building blocks beside the start, the blocks a drafter likes for a small
 * house; each a row of stacks. One chest holds 27 stacks.
 */
const CHEST_STOCK: Array<Array<[string, number]>> = [
  [["cobblestone", 64], ["cobblestone", 64], ["cobblestone", 64], ["stone_bricks", 64], ["stone_bricks", 64], ["stone", 64], ["oak_planks", 64], ["oak_planks", 64], ["oak_planks", 64], ["spruce_planks", 64], ["spruce_planks", 64], ["oak_log", 64], ["spruce_log", 64], ["glass_pane", 64], ["glass", 32], ["bricks", 64]],
  [["oak_stairs", 64], ["spruce_stairs", 64], ["cobblestone_stairs", 64], ["stone_brick_stairs", 64], ["oak_slab", 64], ["spruce_slab", 64], ["cobblestone_slab", 64], ["oak_door", 4], ["spruce_door", 4], ["torch", 32], ["lantern", 8], ["oak_fence", 32], ["oak_trapdoor", 16], ["white_terracotta", 64], ["dark_oak_log", 32], ["dark_oak_planks", 64]]
];

/** The chests, west of the start, facing east, filled by command (the harness's, never the agent's). */
function chestCommands(): string[] {
  return CHEST_STOCK.map((stock, i) => {
    const items = stock.map(([item, count], slot) => `{Slot:${slot}b,id:"minecraft:${item}",count:${count}}`).join(",");
    return `execute at {bot} run setblock ~-2 ~ ~${2 * i} minecraft:chest[facing=east]{Items:[${items}]}`;
  });
}

const CHEST_BLOCKS = [...new Set(CHEST_STOCK.flat().map(([item]) => item))];

const hut = structure("hut");
const tower = structure("tower");
const cottage = structure("cottage");
/** The cottage's bill in words, for a goal: "40 oak_planks, 25 cobblestone, ...". */
const COTTAGE_BILL = billOf(cottage).map(({ item, count }) => `${count} ${item.replace(/^minecraft:/, "")}`).join(", ");

export const BUILD_SCENARIOS: Scenario[] = ([
  {
    id: "bw3-hut",
    title: "Build the hut of the build library at a given place, the materials carried",
    goal: (ctx) => `Build the structure "hut" from the build library with its north-west bottom corner at ${where(buildSite(ctx.origin))}, on the flat ground there. You carry what it needs.`,
    success: (ctx) => built(hut, buildSite(ctx.origin)),
    setup: { biome: "minecraft:plains", time: "day", give: [...KIT, ...billOf(hut)], commands: FLAT },
    budget: { maxSeconds: 900, maxLlmCalls: 40 }
  },
  {
    id: "bw3-tower-materials",
    title: "Build the tower with too few stone bricks: the rest is in a chest beside the start",
    goal: (ctx) => `Build the structure "tower" from the build library with its north-west bottom corner at ${where(buildSite(ctx.origin))}, on the flat ground there.`,
    success: (ctx) => built(tower, buildSite(ctx.origin)),
    setup: {
      biome: "minecraft:plains",
      time: "day",
      give: [...KIT, ...billOf(tower, { stone_bricks: 30 })],
      commands: [...FLAT, "execute at {bot} run setblock ~-2 ~ ~ minecraft:chest[facing=east]", "execute at {bot} run item replace block ~-2 ~ ~ container.0 with minecraft:stone_bricks 32"]
    },
    budget: { maxSeconds: 1500, maxLlmCalls: 60 }
  },
  {
    id: "bw4-design-chest",
    title: "A small house designed by the build pipeline for a place, its blocks fetched from chests, then built",
    goal: (ctx) =>
      `Have the build pipeline design a small cottage for the flat ground with its north-west corner at ${where(buildSite(ctx.origin))}: 7 wide, 7 deep and 6 high. Then build it there. You carry tools, a water bucket and dirt, but no building blocks: those are in the two chests just west of where you start (${CHEST_BLOCKS.join(", ")}). Ask for a design made of what the chests hold, take from them what the design needs, and build it.`,
    // The design is drawn during the run: its cells, registered by the build tools once it is ready.
    success: (ctx) => ({ type: "dynamic", key: designBuiltKey(ctx.botUsername), description: "the design built cell for cell" }),
    setup: { biome: "minecraft:plains", time: "day", give: KIT, commands: [...FLAT, ...chestCommands()] },
    budget: { maxSeconds: 2400, maxLlmCalls: 80 }
  },
  // Round w2d: the owner's vanilla test house (BUILD_PLACE=vanilla), once with its blocks carried
  // and once from nothing: every block got and crafted by the agent itself.
  {
    id: "bw6-cottage",
    title: "Build the cottage of the build library (stairs, door, fence and gate, glass, logs), the materials carried",
    goal: (ctx) => `Build the structure "cottage" from the build library with its north-west bottom corner at ${where(buildSite(ctx.origin))}, on the flat ground there. You carry what it needs.`,
    success: (ctx) => built(cottage, buildSite(ctx.origin)),
    setup: { biome: "minecraft:plains", time: "day", give: [...KIT, ...billOf(cottage)], commands: FLAT },
    budget: { maxSeconds: 1200, maxLlmCalls: 50 }
  },
  {
    id: "bw6-cottage-from-nothing",
    title: "Build the cottage of the build library from nothing: every block and tool got and crafted by the agent",
    goal: (ctx) =>
      `Build the structure "cottage" from the build library with its north-west bottom corner at ${where(buildSite(ctx.origin))}, on the flat ground there. ` +
      `You start with nothing at all: get and make everything yourself. It needs ${COTTAGE_BILL}. ` +
      "Bring dirt for the helper columns the build stands on, and the tools to dig.",
    success: (ctx) => built(cottage, buildSite(ctx.origin)),
    // A forest for the oak; the time kept day for the watcher, as in the settlement run.
    setup: { biome: "minecraft:forest", time: "day", give: [], commands: FLAT },
    timed: Array.from({ length: 24 }, (_, i) => ({ afterSeconds: 300 * (i + 1), command: "time set day" })),
    budget: { maxSeconds: 7200, maxLlmCalls: 300 }
  },
  // Round w5b: a settlement the agent describes, the planner plans, the agent builds.
  ...SETTLEMENT_SCENARIOS
  // Building scenarios, all: the only runs whose builds may use MC_VANILLA=build-assist's aids (src/core/vanilla.ts).
] satisfies Scenario[]).map((s): Scenario => ({ ...s, building: true }));

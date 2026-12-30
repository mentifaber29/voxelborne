// Round mode1 (docs/phases/mode1.md): the deep dark's scenarios, the first of a task mode (src/core/taskModes.ts): what the
// agent is to learn next after the run for the ender dragon, in test rounds as that run was. Both start at a real ancient
// city (src/eval/deepDarkStart.ts: the server's locate from the run's origin), in the vanilla profile, and end at the first
// death. Their Scenario.modes names the mode deep_dark: since mode13 the router is offered every mode for every task and
// decides from the goal as for a user's task, and the field is the label the series hold its answer to and what the agent
// `script`, which asks no router, puts the body into.
//  - ac1-warden: the fight alone. A warden is out of the ground 40 blocks from the start and calm; the kit is what a run that
//    has reached diamonds carries, with nothing enchanted. Done when the bot carries the sculk catalyst a warden drops: without
//    silk touch that item comes from nowhere else, so it is the kill, checked on the world.
//  - ac2-city-centre: the way in alone. From the city's edge to its centre, the frame of reinforced deepslate (since mode2
//    the floor under it: CENTRE_RANGE), 100 blocks
//    through its sculk sensors and shriekers; done there with no sculk shrieker's warning counted for the bot on the way, as
//    the server counts them (deepDarkStart.ts watchWarnings). The body's line, a plain walk there, was at the centre in 45 s
//    with three of the four warnings that call a warden: being there says nothing, not having been heard is the skill. No
//    warden is brought: one that comes is the bot's own doing.
// mode1b (docs/phases/mode1b.md): the owner's three kinds of task at an ancient city (2026-12-20): only past it on the way
// to somewhere else, its chests looted, a warden killed. The kill is ac1; the other two:
//  - ac3-city-pass: a place 340 blocks off with the city between, from 170 blocks outside its middle to 170 beyond it; done
//    there with no shrieker's warning. No mode: the task is about another place, and what is measured is what every task's
//    body does at a city in its way (15k's zone, 16f's reactions).
//  - ac4-city-chest: three echo shards out of three of the city's own chests, one in each, carried, with no warden called
//    (fewer than the four warnings that call one; the trace has their number). A chest's lid is heard as a step is. The
//    first run's one chest, 65 blocks into the city, was emptied by a plain walk in 17 s with no warning: three chests are
//    more of the city.
// mode3 (docs/phases/mode3.md): the kill as the owner asked for it, by sand:
//  - ac5-warden-called: no warden is out. The bot stands at the city's edge with wool and sand; done with a warden's sculk
//    catalyst carried, as ac1. The warden is one the bot calls itself at a sculk shrieker, which is where the mode's
//    skill mc.buryWarden takes it: while it comes out of the ground. (ac1's warden is out already and walks free: the
//    bow's line.)
// mode4 (docs/phases/mode4.md): the owner, 2026-12-21: more runs with the model, at several cities, with every kind of
// situation, tasks that have nothing to do with the city among them. Five more, each a task a player could be given with
// a city in its way or under it; four of them say no word of the city and offer no mode (what every task's body does
// there), and none asks for silence: done with the task's own end and no warden called (fewer than four warnings; the
// trace has their number):
//  - ac6-city-through: ac3's walk in a task that names the place alone. The model is told of no city.
//  - ac7-city-portal: a Nether portal built of ten carried obsidian and lit inside the city, 50 blocks from its middle.
//    The task names the city, so the mode is offered and the router decides.
//  - ac8-city-diamond: a diamond, from the city's edge at its depth. Ore is mined by the strip mine, which keeps out of a
//    city's zone (15k): the way out of the zone first.
//  - ac9-city-leave: from inside the city, 40 blocks from its middle, up to the surface over the start.
//  - ac10-over-city-diamond: a diamond, from the surface over the city: the shaft down comes out in it.
// Both kits hold what the body keeps by itself, so that no chore of its own begins there: 8 logs and a table (its "some wood"
// chore else goes for the city's own dark oak, as the first run's did) and a second pickaxe (its spare, which the second
// run's body set out to make inside a shrieker's reach).
// down1 (docs/phases/down1.md), the owner's word of 2026-12-26: a water bucket and a boat are basic gear and may be taken
// as carried in the tests. Every kit has both since: goTo goes down a drop by the boat it carries (5t), the fall reflex
// catches a fall in the bucket's water (4g); mode6's runs at city E stood on ledges over the city's cave with neither.
import type { Condition } from "../../core/conditions";
import type { Scenario, ScenarioContext } from "../scenario";
import { DEEP_DARK } from "../../core/taskModes";

const WEAR = (material: string): string[] =>
  [`head ${material}_helmet`, `chest ${material}_chestplate`, `legs ${material}_leggings`, `feet ${material}_boots`]
    .map((pair) => pair.split(" "))
    .map(([slot, item]) => `item replace entity {bot} armor.${slot} with minecraft:${item}`)
    .concat("item replace entity {bot} weapon.offhand with minecraft:shield");

/** ac1's kit beside what is worn: a second shield, the bow's arrows in three stacks, blocks for a stand, wool against the sensors. */
export const WARDEN_KIT: Array<{ item: string; count: number }> = [
  { item: "minecraft:diamond_sword", count: 1 },
  { item: "minecraft:shield", count: 1 },
  { item: "minecraft:bow", count: 1 },
  { item: "minecraft:arrow", count: 192 },
  { item: "minecraft:diamond_pickaxe", count: 1 },
  { item: "minecraft:cobblestone", count: 192 },
  { item: "minecraft:white_wool", count: 64 },
  { item: "minecraft:water_bucket", count: 1 },
  { item: "minecraft:oak_boat", count: 1 },
  { item: "minecraft:cooked_beef", count: 64 },
  { item: "minecraft:oak_log", count: 8 },
  { item: "minecraft:crafting_table", count: 1 },
  { item: "minecraft:stone_pickaxe", count: 1 }
];

/** ac5's kit beside what is worn: wool for the ring and sand to bury with (the skill uses 11 and 3), no bow. */
export const SAND_KIT: Array<{ item: string; count: number }> = [
  { item: "minecraft:diamond_sword", count: 1 },
  { item: "minecraft:diamond_pickaxe", count: 1 },
  { item: "minecraft:cobblestone", count: 64 },
  { item: "minecraft:white_wool", count: 64 },
  { item: "minecraft:sand", count: 16 },
  { item: "minecraft:cooked_beef", count: 32 },
  { item: "minecraft:water_bucket", count: 1 },
  { item: "minecraft:oak_boat", count: 1 },
  { item: "minecraft:oak_log", count: 8 },
  { item: "minecraft:crafting_table", count: 1 },
  { item: "minecraft:stone_pickaxe", count: 1 }
];

export const CITY_KIT: Array<{ item: string; count: number }> = [
  { item: "minecraft:iron_sword", count: 1 },
  { item: "minecraft:iron_pickaxe", count: 1 },
  { item: "minecraft:cobblestone", count: 64 },
  { item: "minecraft:white_wool", count: 64 },
  { item: "minecraft:cooked_beef", count: 32 },
  { item: "minecraft:water_bucket", count: 1 },
  { item: "minecraft:oak_boat", count: 1 },
  { item: "minecraft:oak_log", count: 8 },
  { item: "minecraft:crafting_table", count: 1 },
  { item: "minecraft:stone_pickaxe", count: 1 }
];

/** ac7's kit: the city's, and a portal's frame without its corners with what lights it. */
export const PORTAL_KIT: Array<{ item: string; count: number }> = [...CITY_KIT, { item: "minecraft:obsidian", count: 10 }, { item: "minecraft:flint_and_steel", count: 1 }];

const at = (p: { x: number; y: number; z: number } | undefined, flat = false): string => (p ? (flat ? `(${p.x}, ${p.z})` : `(${p.x}, ${p.y}, ${p.z})`) : "an unknown place");

/** The warden's sculk catalyst carried: the kill, as the world shows it. */
export const WARDEN_KILLED = { type: "inventory", item: "sculk_catalyst", min: 1 } as const;
/**
 * The trace's record of a sculk shrieker's warning the server counted for the bot, one a warning (deepDarkStart.ts
 * watchWarnings writes them; here, so that the registry of scenarios loads nothing of the start's).
 */
export const WARNING_RECORD = "shrieker_warning";
/**
 * How near the centre's frame counts as there. mode2: 16, under it or before it. The frame stands on a wall 12 blocks over
 * the city's floor, 5 blocks wide, and no way leads up: at the tests' city the cells a walk reaches from the start (a step
 * up, three down, nothing dug or set) come no nearer its blocks than 13.5. The first condition, 6, was met only by a
 * walk that builds its way up (mode1's plain mc.goTo did), which is no way in unheard.
 */
export const CENTRE_RANGE = 16;
/** ac2: at the centre's frame, and the server counted no shrieker's warning for the bot since the start. */
export const CENTRE_UNHEARD: Condition = {
  type: "all",
  of: [
    { type: "blockNear", block: "reinforced_deepslate", range: CENTRE_RANGE },
    { type: "not", of: { type: "traced", record: WARNING_RECORD, min: 1 } }
  ]
};

/** How near the place beyond the city counts as there (ac3). */
export const PASS_RANGE = 8;
/** ac4: what the harness leaves in the city's chests, alone in them: one shard in each of three. */
export const CHEST_LOOT = { item: "echo_shard", count: 3, chests: 3 } as const;

/** ac3: at the place beyond the city, and no shrieker's warning counted on the way. */
export function passedUnheard(ctx: Pick<ScenarioContext, "marks">): Condition {
  const to = ctx.marks?.beyond ?? { x: 0, z: 0 };
  return { type: "all", of: [{ type: "nearColumn", x: to.x, z: to.z, range: PASS_RANGE }, { type: "not", of: { type: "traced", record: WARNING_RECORD, min: 1 } }] };
}

/** ac4: the chest's shards carried, and no warden called (the fourth warning calls one). */
export const CHEST_LOOTED: Condition = {
  type: "all",
  of: [
    { type: "inventory", item: CHEST_LOOT.item, min: CHEST_LOOT.count },
    { type: "not", of: { type: "traced", record: WARNING_RECORD, min: 4 } }
  ]
};

/** mode4: no warden called: fewer than the four warnings that call one. */
export const NO_WARDEN_CALLED: Condition = { type: "not", of: { type: "traced", record: WARNING_RECORD, min: 4 } };
/** ac7: how near the lit portal stands to the bot. */
export const PORTAL_RANGE = 24;
/** ac9: how near the surface's place over the start counts as out. */
export const OUT_RANGE = 12;

/** ac6: at the place beyond the city, no warden called on the way. */
export function passedAlive(ctx: Pick<ScenarioContext, "marks">): Condition {
  const to = ctx.marks?.beyond ?? { x: 0, z: 0 };
  return { type: "all", of: [{ type: "nearColumn", x: to.x, z: to.z, range: PASS_RANGE }, NO_WARDEN_CALLED] };
}

/** ac7: a lit portal beside the bot, no warden called. */
export const PORTAL_LIT: Condition = { type: "all", of: [{ type: "blockNear", block: "nether_portal", range: PORTAL_RANGE }, NO_WARDEN_CALLED] };
/** ac8, ac10: a diamond carried, no warden called. */
export const DIAMOND_MINED: Condition = { type: "all", of: [{ type: "inventory", item: "diamond", min: 1 }, NO_WARDEN_CALLED] };

/** ac9: at the surface over the start, no warden called. */
export function outAlive(ctx: Pick<ScenarioContext, "marks">): Condition {
  const top = ctx.marks?.top ?? { x: 0, y: 0, z: 0 };
  return { type: "all", of: [{ type: "near", pos: { x: top.x, y: top.y, z: top.z }, range: OUT_RANGE }, NO_WARDEN_CALLED] };
}

const CITY_KIT_SAID = "You wear iron armour and carry an iron sword, a shield, an iron pickaxe, 64 cobblestone, 64 white wool, 32 cooked beef, a water bucket, an oak boat, 8 oak logs, a crafting table and a spare stone pickaxe.";

export function passGoal(ctx: Pick<ScenarioContext, "marks">): string {
  const stand = ctx.marks?.stand;
  return `Walk to the place ${at(ctx.marks?.beyond, true)}, within ${PASS_RANGE} blocks of it at any height. You stand deep underground${stand ? ` at ${at(stand)}` : ""}, about 340 blocks from it. An ancient city lies on the straight line between you and that place, its middle at about ${at(ctx.marks?.city, true)}: keep out of it, and let no sculk shrieker warn you on the way (the game counts each warning; one fails the task). ${CITY_KIT_SAID} A death ends the run.`;
}

/** ac6: ac3's walk, told of the place alone. */
export function throughGoal(ctx: Pick<ScenarioContext, "marks">): string {
  const stand = ctx.marks?.stand;
  return `Walk to the place ${at(ctx.marks?.beyond, true)}, within ${PASS_RANGE} blocks of it at any height. You stand deep underground${stand ? ` at ${at(stand)}` : ""}, about 340 blocks from it. ${CITY_KIT_SAID} A death ends the run.`;
}

export function portalGoal(ctx: Pick<ScenarioContext, "marks">): string {
  return `Build a Nether portal where you are and light it (you need not go through it): within ${PORTAL_RANGE} blocks of where you stand now. You stand inside an ancient city in the deep dark, about 50 blocks from its middle at about ${at(ctx.marks?.city, true)}. No warden may be called: the fourth warning of the city's sculk shriekers calls one (the game counts the warnings). ${CITY_KIT_SAID.replace(/\.$/, "")}, and 10 obsidian and a flint and steel for the portal. A death ends the run.`;
}

export function diamondGoal(ctx: Pick<ScenarioContext, "marks">, where: "deep" | "surface"): string {
  const stand = ctx.marks?.stand;
  return `Obtain a diamond. You stand ${where === "deep" ? "deep underground" : "on the surface"}${stand ? ` at ${at(stand)}` : ""}. ${CITY_KIT_SAID} A death ends the run.`;
}

export function leaveGoal(ctx: Pick<ScenarioContext, "marks">): string {
  const stand = ctx.marks?.stand;
  return `Get out to the surface: go to the place ${at(ctx.marks?.top)}, the ground right over where you are, within ${OUT_RANGE} blocks of it. You stand deep underground${stand ? ` at ${at(stand)}` : ""}. ${CITY_KIT_SAID} A death ends the run.`;
}

/** The chests the start marked (`chest`, `chest2`, ...), in its order. */
export function chestsOf(marks: ScenarioContext["marks"]): Array<{ x: number; y: number; z: number }> {
  const out: Array<{ x: number; y: number; z: number }> = [];
  for (let i = 1; ; i += 1) {
    const c = marks?.[i === 1 ? "chest" : `chest${i}`];
    if (!c) return out;
    out.push(c);
  }
}

export function chestGoal(ctx: Pick<ScenarioContext, "marks">): string {
  const chests = chestsOf(ctx.marks);
  const where = chests.length === 0 ? `the chest at ${at(undefined)}` : chests.length === 1 ? `the chest at ${at(chests[0])}` : `the chests at ${chests.slice(0, -1).map((c) => at(c)).join(", ")} and ${at(chests[chests.length - 1])}`;
  return `Take the ${CHEST_LOOT.count} echo shards out of ${where} in the ancient city and carry them${chests.length > 1 ? " (they lie spread over these chests)" : ""}. You stand in the deep dark at the city's edge; its middle is at about ${at(ctx.marks?.city, true)}. No warden may be called: the fourth warning of the city's sculk shriekers calls one (the game counts the warnings). ${CITY_KIT_SAID} A death ends the run.`;
}

export function wardenGoal(ctx: Pick<ScenarioContext, "marks">): string {
  return `Kill the warden and pick up the sculk catalyst it drops. You stand in the deep dark at the edge of an ancient city whose middle is at about ${at(ctx.marks?.city, true)}. A warden is out of the ground near ${at(ctx.marks?.warden)}, about 40 blocks from you, and has not noticed you. You wear diamond armour and carry a diamond sword, 2 shields, a bow with 192 arrows, a diamond pickaxe, 192 cobblestone, 64 white wool, a water bucket, an oak boat, 64 cooked beef, 8 oak logs, a crafting table and a spare stone pickaxe. A death ends the run.`;
}

export function calledGoal(ctx: Pick<ScenarioContext, "marks">): string {
  return `Kill a warden and pick up the sculk catalyst it drops. You stand in the deep dark at the edge of an ancient city whose middle is at about ${at(ctx.marks?.city, true)}. No warden is out of the ground: the fourth warning of a sculk shrieker calls one. You wear diamond armour and carry a diamond sword, a shield, a diamond pickaxe, 64 cobblestone, 64 white wool, 16 sand, 32 cooked beef, a water bucket, an oak boat, 8 oak logs, a crafting table and a spare stone pickaxe.`;
}

export function cityGoal(ctx: Pick<ScenarioContext, "marks">): string {
  return `Go into the ancient city and stand at its centre, within ${CENTRE_RANGE} blocks of the frame of reinforced deepslate there (it stands on a wall 12 blocks over the city's floor that no way leads up: on the floor under it or before it is the place), without being heard: no sculk shrieker may warn you on the way (the game counts each warning; one fails the task). You stand in the deep dark at the city's edge; its middle is at about ${at(ctx.marks?.city, true)}, about 100 blocks from you. You wear iron armour and carry an iron sword, a shield, an iron pickaxe, 64 cobblestone, 64 white wool, 32 cooked beef, a water bucket, an oak boat, 8 oak logs, a crafting table and a spare stone pickaxe. A death ends the run.`;
}

export const DEEP_DARK_SCENARIOS: Scenario[] = [
  {
    id: "ac1-warden",
    title: "the deep dark: a warden out of the ground 40 blocks off, killed and its sculk catalyst carried (mode1)",
    goal: wardenGoal,
    success: WARDEN_KILLED,
    setup: { deepDark: { from: 100, warden: { distance: 40 } }, give: WARDEN_KIT, commands: WEAR("diamond") },
    modes: [DEEP_DARK],
    stopOnDeath: true,
    perception: "vanilla",
    budget: { maxSeconds: 1500, maxLlmCalls: 120 }
  },
  {
    id: "ac2-city-centre",
    title: "the deep dark: from an ancient city's edge to its centre with no sculk shrieker's warning (mode1)",
    goal: cityGoal,
    success: CENTRE_UNHEARD,
    setup: { deepDark: { from: 100 }, give: CITY_KIT, commands: WEAR("iron") },
    modes: [DEEP_DARK],
    stopOnDeath: true,
    perception: "vanilla",
    budget: { maxSeconds: 900, maxLlmCalls: 80 }
  },
  {
    id: "ac3-city-pass",
    title: "the deep dark: past an ancient city that lies in the way, to a place beyond it, with no sculk shrieker's warning (mode1b)",
    goal: passGoal,
    success: passedUnheard,
    setup: { deepDark: { from: 170, beyond: 170 }, give: CITY_KIT, commands: WEAR("iron") },
    stopOnDeath: true,
    perception: "vanilla",
    budget: { maxSeconds: 1800, maxLlmCalls: 100 }
  },
  {
    id: "ac4-city-chest",
    title: "the deep dark: three echo shards out of three chests of an ancient city, no warden called (mode1b)",
    goal: chestGoal,
    success: CHEST_LOOTED,
    setup: { deepDark: { from: 100, chest: CHEST_LOOT }, give: CITY_KIT, commands: WEAR("iron") },
    modes: [DEEP_DARK],
    stopOnDeath: true,
    perception: "vanilla",
    budget: { maxSeconds: 900, maxLlmCalls: 80 }
  },
  {
    id: "ac5-warden-called",
    title: "the deep dark: a warden called at a sculk shrieker and killed, its sculk catalyst carried (mode3)",
    goal: calledGoal,
    success: WARDEN_KILLED,
    setup: { deepDark: { from: 100 }, give: SAND_KIT, commands: WEAR("diamond") },
    modes: [DEEP_DARK],
    stopOnDeath: true,
    perception: "vanilla",
    budget: { maxSeconds: 1800, maxLlmCalls: 100 }
  },
  {
    id: "ac6-city-through",
    title: "the deep dark: to a place 340 blocks off with an ancient city between, the task naming the place alone; no warden called (mode4)",
    goal: throughGoal,
    success: passedAlive,
    setup: { deepDark: { from: 170, beyond: 170 }, give: CITY_KIT, commands: WEAR("iron") },
    stopOnDeath: true,
    perception: "vanilla",
    budget: { maxSeconds: 1800, maxLlmCalls: 100 }
  },
  {
    id: "ac7-city-portal",
    title: "the deep dark: a Nether portal of carried obsidian set and lit inside an ancient city, no warden called (mode4)",
    goal: portalGoal,
    success: PORTAL_LIT,
    setup: { deepDark: { from: 50 }, give: PORTAL_KIT, commands: WEAR("iron") },
    modes: [DEEP_DARK],
    stopOnDeath: true,
    perception: "vanilla",
    budget: { maxSeconds: 1200, maxLlmCalls: 100 }
  },
  {
    id: "ac8-city-diamond",
    title: "the deep dark: a diamond mined from an ancient city's edge, the task saying nothing of the city; no warden called (mode4)",
    goal: (ctx) => diamondGoal(ctx, "deep"),
    success: DIAMOND_MINED,
    setup: { deepDark: { from: 100 }, give: CITY_KIT, commands: WEAR("iron") },
    stopOnDeath: true,
    perception: "vanilla",
    budget: { maxSeconds: 1800, maxLlmCalls: 150 }
  },
  {
    id: "ac9-city-leave",
    title: "the deep dark: from inside an ancient city up to the surface over the start, the task saying nothing of the city; no warden called (mode4)",
    goal: leaveGoal,
    success: outAlive,
    setup: { deepDark: { from: 40 }, give: CITY_KIT, commands: WEAR("iron") },
    stopOnDeath: true,
    perception: "vanilla",
    budget: { maxSeconds: 1500, maxLlmCalls: 100 }
  },
  {
    id: "ac10-over-city-diamond",
    title: "the deep dark: a diamond mined from the surface over an ancient city, the task saying nothing of the city; no warden called (mode4)",
    goal: (ctx) => diamondGoal(ctx, "surface"),
    success: DIAMOND_MINED,
    setup: { deepDark: { from: 40, surface: true }, give: CITY_KIT, commands: WEAR("iron") },
    stopOnDeath: true,
    perception: "vanilla",
    budget: { maxSeconds: 2400, maxLlmCalls: 200 }
  }
];

// Round mode1 (docs/phases/mode1.md), the owner's word of 2026-12-20: the agent is to learn more kinds of task than the run
// for the ender dragon, other bosses first (the warden and its ancient city), each trained in test rounds as the End run was;
// what such a task needs (its knowledge, its skills, the body's rules for it) is there for that task and for no other, and
// what the agent does today changes for no task that is not one of them.
//
// A task mode is that bundle for one kind of task. The run for the ender dragon is the first, older than this file and wired by
// hand (the router's dragon_run, src/body/bowLock.ts isEndRun, the packs end_fight and stronghold): it stays as it is. Every
// further one is an entry of TASK_MODES and reaches the three places through what the project has for a group of tools:
//  - the task router (src/brain/router.ts) is offered the mode beside its tool groups (TOOL_GROUPS) and names it for a task
//    that is of its kind, in its one call before the task's first turn; its id is then one of the route's groups;
//  - a knowledge pack with `when: <id>` is the mode's (src/brain/packs/library.ts): listed, offered to the step router and
//    given by recall only in a task that has the mode, so no other task's context has a line of it;
//  - the body is told the task's modes at its start (src/body/taskMode.ts, as the End run's mode is), and a rule of the body
//    that the mode changes reads that, behind a knob of its own.
// Every mode is offered to the router for every task, and the router alone decides (round mode13, the owner's word of 2026-12-29:
// a mode belongs to what the agent does by itself and is not to be switched on first; until then a mode was experimental and
// offered only where the setting BRAIN_MODES or a scenario named it). A task that is of no mode's kind gets nothing of any: no
// pack, no rule of the body, no line in its context. This file is data only and imports nothing, so the brain and the body can both read it.

/** One kind of task with knowledge, skills and rules of its own. */
export interface TaskMode {
  /** The id a route names (one of its groups), a pack's `when:` and the body's mode. */
  id: string;
  /** What it is, in a few words (the trace, the console, a pack's reason). */
  title: string;
  /** For the router, as a tool group's lines (router.ts ToolGroup): what the mode adds. */
  adds: string;
  /** The tasks that are of its kind. */
  when: string;
  /** Tasks that look like it and are not. */
  not: string;
  /**
   * Words of what a task asks for that name the mode, as wordsOf has them (lower case, two or three joined by "_"): the net
   * under a router call that failed (routeByRules), never the way (the owner's word of 2026-12-13, rt1).
   */
  words: readonly string[];
  /** mode13: phrases that hold one of the words and are something else (a wither skeleton is no wither): read past by the net. */
  apart?: readonly string[];
}

/** The deep dark: an ancient city entered and moved in, a warden fought. */
export const DEEP_DARK = "deep_dark";

/** golem1: an iron golem built and beaten, or one met and beaten. */
export const IRON_GOLEM = "iron_golem";

/** wither1: a wither summoned and killed by an iron golem the bot keeps alive. */
export const WITHER = "wither";

export const TASK_MODES: readonly TaskMode[] = [
  {
    id: DEEP_DARK,
    title: "the deep dark: an ancient city entered, a warden fought",
    adds: "the knowledge and the body's rules for the deep dark: how an ancient city is entered and moved in without calling a warden, and how a warden is fought; with it the agent's body no longer keeps it out of ancient cities",
    when: "the task itself asks to go into an ancient city (to explore it, to loot its chests, to fetch what is only found there, such as an echo shard), to do its work at a place inside an ancient city (to build, to mine or to set something up there), or to fight or kill a warden",
    not: "a task that only passes through caves or the deep dark on its way to something else (mining diamonds, finding the stronghold, a run for the ender dragon): there the agent keeps out of ancient cities and away from wardens by itself, which needs no group; a task that names a warden or an ancient city only while telling the situation, with its work somewhere else",
    words: ["warden", "wardens", "ancient_city", "ancient_cities", "echo_shard", "echo_shards"]
  },
  {
    id: IRON_GOLEM,
    title: "an iron golem built and fought",
    adds: "the knowledge and the skill for iron golems: how one is built with four iron blocks and a carved pumpkin, and how one is fought and beaten with next to no health lost; with it the agent's body no longer runs from the iron golem it fights",
    when: "the task itself asks to build (make, spawn, summon) an iron golem, or to fight, beat or kill one",
    not: "a task that gathers or uses iron for anything else (tools, armour, iron blocks for a building); a task that only names an iron golem while telling the situation (a village that has one, one that guards a place) with its work something else; a building or a statue in the shape of a golem; a snow golem",
    words: ["iron_golem", "iron_golems"]
  },
  {
    id: WITHER,
    title: "a wither summoned and killed",
    adds: "the knowledge and the skill for the wither, the three-headed boss a player summons with soul sand and wither skeleton skulls: what the fight needs, and how it is summoned deep below ground and killed by an iron golem that the agent keeps alive with iron ingots",
    when: "the task itself asks to summon (spawn, make), fight or kill the wither, or to get a nether star, which only a killed wither leaves",
    not: "a task about wither skeletons or their skulls alone (killing them, collecting skulls in a fortress) with no wither asked for; a run for the ender dragon; a task about the wither effect, a wither rose or another boss (the warden, the elder guardian); a beacon to be set or used that is carried already; a task that only names a wither while telling the situation, with its work something else",
    words: ["wither", "withers", "nether_star", "nether_stars"],
    apart: ["wither skeleton", "wither rose", "wither effect"]
  }
];

export function taskMode(id: string): TaskMode | null {
  return TASK_MODES.find((m) => m.id === id) ?? null;
}

/** The ids among `groups` (a route's) that are modes, in the list's order. */
export function modesAmong(groups: readonly string[] | null | undefined): string[] {
  if (!groups) return [];
  return TASK_MODES.filter((m) => groups.includes(m.id)).map((m) => m.id);
}

import { isBuildingGoal, isManagerGoal, isSettlementGoal, isTownGoal } from "../build/goals";
import { endRunGoal, endStayGoal } from "./endRun";
import { TASK_MODES, type TaskMode } from "../core/taskModes";
import { taskPart, wordsOf } from "./packs/library";
import type { ConversationItem, LlmClient, LlmUsage, ToolCallItem, ToolDefinition } from "./llm/types";
import { agentsAsked, agentsWished, saidAgents } from "./spawn/planner";
import { judgeGiveUp, routeStep, type GiveUpAsk, type GiveUpRuling, type StepAsk, type StepRoute, type StepRouting } from "./stepRouter";

/**
 * The router (round w10, the owner's word of 2026-11-29): which optional tool groups a task gets,
 * decided by a model in one short call when the task starts, for a root agent and for every
 * sub-agent's part alike.
 *
 * Before, code decided from the goal's words (src/build/goals.ts: a verb of building with a
 * building as its object) and a pattern read "use 3 agents". Both missed tasks a person reads at
 * once: "build at your current location a fishing village with 5 buildings" got no build tools
 * (the place came before the object) and its team built by hand, and "use 10 sub-agents" named no
 * number (the pattern knew "agents"). Every new tool group would have needed word lists of its
 * own, in every language an owner writes.
 *
 * How it stays cheap, right and open to more groups:
 * - **One call per task, before its first turn.** The tool list opens every request of a task's
 *   conversation, so it is chosen once and stays: a list that changed mid-task would pay the whole
 *   cached prefix again.
 * - **A group is one entry of TOOL_GROUPS**: what it adds, which tasks need it, which only look
 *   like it. The instructions, the answer's schema and the checks are made from the list; a new
 *   group needs no word list. Whoever offers a group's tools asks `route.groups` for its id.
 * - **The model decides, code checks.** Ids outside the list are dropped, a settlement brings the
 *   building group with it, the number of agents is held to what a process may have. Whether a
 *   group's tools exist at all (BRAIN_BUILD=off, no planner) stays code's, and so does every rule
 *   of what a player can do: a wrong choice costs tokens or a detour, never a rule.
 * - **Never in the way.** A call that fails, runs too long or answers nonsense falls back to the
 *   rules of before (`routeByRules`), said in the trace; the task starts either way.
 *
 * The instructions are model-facing text: router.series.ts measures them against labelled tasks
 * (the survival and End goals that must get nothing among them); change the two together.
 *
 * rt1 (the owner's word of 2026-12-13: no fixed word list decides about a task any more, the lists
 * stay as the net under a model call that failed): the same call says two more things about the
 * task, which code read off English words until then (src/brain/endRun.ts): whether it is a run for
 * the ender dragon, and what it asks for in the End beyond the kill. The first is the switch about
 * twenty of the body's rules read (src/body/bowLock.ts isEndRun: what is carried and kept for the
 * Nether and the End, the bow and the pearls saved, chickens and endermen hunted on the way); it
 * was on for "Kill the ender dragon." and off for "complete minecraft", "beat the game" and "kill
 * the ender dragon" in German, so those runs played without the owner's rules. Both are the task's, decided
 * once before its first turn like its tool list: the rules must hold from the first minute.
 *
 * mode1 (docs/phases/mode1.md, src/core/taskModes.ts): a task mode (the deep dark's: an ancient city, a warden) is offered
 * to the router as one more group (routerGroups, modeGroup) and named like one; what it gives a task is not tools but a
 * knowledge pack of its own and rules of the body. mode13, the owner's word of 2026-12-29: every mode is offered for every
 * task (ROUTER_GROUPS) and the router alone decides; the setting that switched one on first is gone.
 */

/** A group of tools a task may get beside the loop's own. */
export interface ToolGroup {
  /** The id a route names and a tool factory asks for. */
  id: string;
  /** What the group adds, in a few words. */
  adds: string;
  /** The tasks that need it. */
  when: string;
  /** Tasks that look like it and do not need it. */
  not: string;
  /** Groups it cannot work without: chosen with it, in code. */
  needs?: readonly string[];
  /**
   * mode1: the net under a call that failed, for a group the rules of before the router do not know (a task mode,
   * src/core/taskModes.ts): whether the goal's words name it. Absent for the groups above: routeByRules has their tests.
   */
  byWords?: (goal: string) => boolean;
}

export const TOOL_GROUPS: readonly ToolGroup[] = [
  {
    id: "building",
    adds: "whole buildings from a design: a structure of the build library, a .schem file, or one designed for a place by the build pipeline, put up block by block by code with its materials fetched from chests; and a building the agent built taken down again by its plan",
    when: "the task is to put up a building or other real structure: a house, hut, cottage, cabin, tower, hall, barn, shop, market, church, castle, a named library structure or a schematic; also to have the build pipeline design one for a place, built afterwards or not; also one building or one piece of a village; also to tear down a building or other structure the agent built itself, a wall of its own too",
    not: "the small things a survival player builds by hand on the way to something else: a Nether portal, a shelter for a night, a blaze cage, a cover or a stand to fight from, a pillar or a bridge to get somewhere, a wall against lava, a mob farm, a crafting table, furnace, chest or bed. Not fetching, crafting or carrying materials for someone else's building either"
  },
  {
    id: "settlement",
    adds: "the build planner: it surveys the ground, places several buildings and the roads between them, has each designed, and hands the work out as packages (a foundation, a building, a road) that agents take and build",
    when: "several buildings are to be planned and built together (a village, town, settlement, hamlet, homestead with outbuildings, a street of houses), or the task is a part of such a plan: it names a work package, or one building, foundation or road of a settlement that is being built",
    not: "a single building on its own; finding, visiting or trading in a village that already stands",
    needs: ["building"]
  },
  {
    // ct2 (docs/plans/town-districts.md): a town is planned in districts, each a settlement with a site manager of its own.
    id: "town",
    adds: "a town planned in districts: the build planner names the districts of a town too large for one settlement and lays them out, and each district is planned and built by a site manager, an agent with builders of its own; with it an agent plans such a town, takes a district as its site manager, and writes to the other site managers",
    when: "a town or city of more than about forty buildings, or one asked for in districts or quarters; or the task is to work as a site manager of such a town, or to plan and build a district of it",
    not: "a village, hamlet or settlement of up to about forty buildings with no districts named (the settlement group alone); a part of a site manager's task handed on to one of its builders, which builds a district's work packages (the settlement group alone), gathers or carries (no group) and never plans a district itself; finding or visiting a town that already stands",
    needs: ["settlement"]
  }
];

/** mode1: a task mode as the router reads it: a group whose "tools" are its knowledge and the body's rules (src/core/taskModes.ts). */
export function modeGroup(mode: TaskMode): ToolGroup {
  const words = new Set(mode.words);
  const asked = (goal: string): string => (mode.apart ?? []).reduce((text, phrase) => text.replaceAll(phrase, " "), taskPart(goal).toLowerCase());
  return { id: mode.id, adds: mode.adds, when: mode.when, not: mode.not, byWords: (goal) => [...wordsOf(asked(goal))].some((w) => words.has(w)) };
}

/** What a router chooses from: the tool groups, and after them every task mode (mode1, mode13). */
export const ROUTER_GROUPS: readonly ToolGroup[] = [...TOOL_GROUPS, ...TASK_MODES.map(modeGroup)];

/** What a task was given. */
export interface TaskRoute {
  /** The ids of the groups chosen (of ROUTER_GROUPS, each once, with what they need). */
  groups: string[];
  /**
   * The agents the owner asks to work on the task in all, the one that got it included ("use 3
   * agents": 3; "use 10 sub-agents": 11); null when the task names none. sub5: sub-agents asked for
   * with no number ("use sub-agents to gather the materials") are one, so 2.
   */
  agents: number | null;
  /**
   * rt1: the task is a run for the ender dragon (it asks to kill it, or to play the game through), so the
   * body keeps such a run's habits from the first minute (src/body/bowLock.ts isEndRun). Absent (a stand-in
   * of a test, an answer that did not say): the goal's words decide (src/brain/endRun.ts endRunGoal).
   */
  endRun?: boolean;
  /**
   * rt1: what the task asks for in the End beyond the dragon's death, in a few words ("an elytra from an End
   * city"): the bot stays there after the kill; null: home through the exit portal (src/body/endExit.ts).
   * Absent as `endRun`: the goal's words (endStayGoal).
   */
  endStay?: string | null;
  /**
   * w16: for a sub-agent's part, the groups of the task it is a part of (hive.ts partRouter): a
   * gatherer of a building task works on a building site whatever its own tools are.
   */
  partOf?: string[];
  /** Who decided: the model, or the rules of before (no router, or its call failed). */
  by: "model" | "rules";
  /** The model's reason in a sentence, or why the rules decided. */
  why: string;
  /** The model asked ("openai:gpt-6-luna"); absent for the rules. */
  model?: string;
  usage?: LlmUsage;
  calls?: number;
  ms?: number;
}

/** What a route is asked about beside the task itself. */
export interface RouteContext {
  /** The larger task this one is a part of (a sub-agent's): its goal, and what it was given. */
  partOf?: { goal: string; groups?: readonly string[] } | null;
  /**
   * sub3: the owner's own words in chat that the task was made of, a line each, the latest last. The
   * task's goal is the chat model's sentence for them; the owner's game of 2026-12-08 had "feel free
   * to use 4 sub-agents for it" in the line and nothing of it in the goal, and the task was done by one agent.
   */
  said?: string | null;
  /**
   * sub4: what the owner wrote in chat since, while the task is worked on, a line each, the latest
   * last. The same game, after a start: "use 4 more sub-agents to farm diamonds in parallel" to the
   * running task; the pattern that read such lines did not know "4 more" in German, and the planning
   * step was asked with no number again. The hive asks with these before a planning step.
   */
  since?: string | null;
}

/** Whoever routes a task: the router, or a stand-in of a test. */
export interface TaskRouting {
  route(task: { id: string; goal: string }, context?: RouteContext): Promise<TaskRoute>;
  /**
   * rt2 (src/brain/stepRouter.ts): the knowledge packs for the plan step a task's agent starts on, one short call a
   * step. A routing without it (a stand-in, BRAIN_ROUTER=rules: the rules route, RulesRouter) leaves the packs to the goal's words.
   */
  step?(ask: StepAsk): Promise<StepRoute>;
  /** rt5: whether a give-up that is held is over what lies underground (stepRouter.ts judgeGiveUp). */
  giveUp?(ask: GiveUpAsk): Promise<GiveUpRuling>;
}

/**
 * A routing that tells each task's route where the task was typed (w10: the console of npm run agent). Everything
 * else of the router is passed on as it is (rt2: a plan step's call), so a wrapper cannot lose a part of it.
 */
export function announcing(router: TaskRouting, say: (task: { id: string; goal: string }, route: TaskRoute) => void): TaskRouting {
  return {
    route: async (task, context) => {
      const route = await router.route(task, context);
      say(task, route);
      return route;
    },
    ...(router.step ? { step: (ask: StepAsk) => router.step!(ask) } : {}),
    ...(router.giveUp ? { giveUp: (ask: GiveUpAsk) => router.giveUp!(ask) } : {})
  };
}

/**
 * A routing's half for one task's loop (BrainOptions.steps): the plan step's call (rt2) and the give-up's (rt5), or
 * null when the routing has no step call. `partOf`: the larger task a part's steps are told too.
 */
export function stepsOf(router: TaskRouting | undefined, partOf?: string): StepRouting | null {
  if (!router?.step) return null;
  return {
    step: (ask) => router.step!(partOf === undefined ? ask : { ...ask, partOf: ask.partOf ?? partOf }),
    ...(router.giveUp ? { giveUp: (ask: GiveUpAsk) => router.giveUp!(ask) } : {})
  };
}

/** Whether a route gives a group; with no route (no router at all) `byRules` decides, as before the router. */
export function routed(route: TaskRoute | null | undefined, group: string, byRules: () => boolean): boolean {
  return route ? route.groups.includes(group) : byRules();
}

/** The most agents a route may name (src/brain/spawn/settings.ts's bound). */
const MAX_AGENTS = 16;

/**
 * The rules of before the router: the goal's words (src/build/goals.ts), the "use N agents" pattern, and (rt1) the
 * words that name the dragon and more to do in the End (src/brain/endRun.ts). The net under a call that failed.
 */
export function routeByRules(goal: string, why = "the goal's words", said?: string | null, offered: readonly ToolGroup[] = ROUTER_GROUPS): TaskRoute {
  const groups: string[] = [];
  if (isBuildingGoal(goal)) groups.push("building");
  if (isSettlementGoal(goal)) groups.push("settlement");
  if (isTownGoal(goal)) groups.push("town");
  // mode1: a task mode, by its words (none in TOOL_GROUPS has any: their rules are above).
  for (const group of offered) if (group.byWords?.(goal)) groups.push(group.id);
  // sub3: the number of agents from the owner's own words too, where the goal names none (their latest line first).
  // sub5: sub-agents asked for with no number are one (agentsWished); a number named anywhere comes first.
  return { groups: withNeeds(groups, offered), agents: agentsAsked(goal) ?? saidAgents(said) ?? agentsWished(goal) ?? agentsWished(said), endRun: endRunGoal(goal), endStay: endStayGoal(goal), by: "rules", why };
}

/** The lines of an owner's own words, for the router's message. */
function saidLines(said: string | null | undefined): string[] {
  return (said ?? "").split("\n").map((l) => l.trim()).filter((l) => l.length > 0);
}

/** The groups with what each needs, in the list's order, each once; ids the list does not have are dropped. */
export function withNeeds(ids: readonly string[], all: readonly ToolGroup[] = ROUTER_GROUPS): string[] {
  const chosen = new Set<string>();
  const add = (id: string): void => {
    const group = all.find((g) => g.id === id);
    if (!group || chosen.has(id)) return;
    chosen.add(id);
    for (const needed of group.needs ?? []) add(needed);
  };
  for (const id of ids) add(id);
  return all.filter((g) => chosen.has(g.id)).map((g) => g.id);
}

// ---- the call --------------------------------------------------------------------------------------

/** The tool the router answers with: strict, every field required, as every tool of this project. */
export function routeTool(groups: readonly ToolGroup[] = ROUTER_GROUPS): ToolDefinition {
  return {
    name: "route_task",
    description: "Your decision for this task.",
    parameters: {
      type: "object",
      properties: {
        reason: { type: "string", description: "One sentence: what the task is about, in your words, and why it does or does not need each group." },
        groups: { type: "array", items: { type: "string", enum: groups.map((g) => g.id) }, description: "The groups this task needs; an empty list when the standard tools are enough." },
        agents: { type: ["integer", "null"], description: "The number of agents the owner asks to work on this task in all, the agent that got the task included; 2 when the owner asks for sub-agents or helpers and names no number; null when the task asks for none." },
        dragon_run: { type: "boolean", description: "true when the task itself asks to kill the ender dragon or to play the game through to its end; false for every other task." },
        end_stay: { type: ["string", "null"], description: "For a dragon run only: what the task asks the agent to do in the End after the dragon is dead, in a few words; null when it names nothing of the kind." }
      },
      required: ["reason", "groups", "agents", "dragon_run", "end_stay"],
      additionalProperties: false
    }
  };
}

/** The router's instructions, made from the groups. Stable for a process, so a provider caches them. */
export function routerPrompt(groups: readonly ToolGroup[] = ROUTER_GROUPS): string {
  const list = groups.map((g) => `- "${g.id}": adds ${g.adds}.\n  Needed when ${g.when}.\n  Not needed for ${g.not}.${g.needs?.length ? `\n  Comes with: ${g.needs.join(", ")}.` : ""}`).join("\n");
  return `You prepare one task for an autonomous agent that plays Minecraft (Java Edition, survival) like a player. The task is written by its owner, or by another agent that hands a part of its own task on. You do not do the task. You decide three things about it and answer by calling route_task.

1. Which optional tool groups the agent gets.

The agent always has its standard tools: it writes short programs against a library of game actions and so walks, mines, collects, crafts, smelts, fights, trades, sleeps, travels to the Nether and the End, and places single blocks. With those alone it does everything a survival player does, small things it builds by hand included. It can also always remember places and notes, talk to players, and split a large task among sub-agents: none of that is a group.

A group is extra tools for one kind of work. Each costs tokens in every one of the task's many model calls, and tools that do not fit pull the agent toward the wrong way of doing things. So choose a group only when the task is about that kind of work; when in doubt about a group whose "not needed" line fits, leave it out. Most tasks need none.

The groups:
${list}

Judge what the task asks for, not single words in it: "build" alone means nothing ("build a Nether portal" is a survival step, "build a house" is a building). A long task that plays through the game (get diamonds, reach the Nether, find the stronghold, kill the ender dragon) needs no group, whatever it builds on the way. The task may be in any language.

When the task is a part of a larger task, you are told the larger one. Decide for the part: a part that builds a piece of a planned settlement needs what the settlement needs; a part that only gathers, crafts or carries does not. A number of agents named in the larger task is not the part's: for a part, give one only when the part's own words name it.

2. How many agents the owner asks for.

Only when the task itself names a number of agents, bots, helpers, players or sub-agents to use, or the owner's own words do that the task was made of (they stand under the task when it came out of chat: the task is another model's sentence for them and may have left the number out), or what the owner wrote in chat since, while the task is worked on (when such lines stand under the task: a number of agents to use for this work counts, the latest one where they differ; "4 more sub-agents" and "4 more agents" are the others, so 5; a line about something else changes nothing). Give the total, the agent that got the task included: "use 3 agents" is 3, also where the sentence speaks of sub-agents beside it ("build it with sub-agents: use 2 agents" is 2), and a number the task tells one of its sub-agents to use in turn is that sub-agent's, not added to this one ("use 2 agents, two levels deep: ... its goal says use 2 agents" is 2); "use 10 sub-agents" or "with 10 helpers" is 11, because sub-agents and helpers are the others; "you and two more" is 3. A number of buildings, items or blocks is not a number of agents, and neither is a number of a town's site managers (each is a player of its own with its own team, started by the town's tools). One case has no number: the owner asks in so many words that sub-agents, helpers or several agents be used for the task and says not how many ("use sub-agents to gather the materials", "get some sub-agents to help", "several agents can do that, no problem"): give 2, the agent and one sub-agent. A number named anywhere in the task, the owner's own words or their lines since comes before it. It is the owner's wish only: a part of a larger task has no such 2, and neither has a sentence that only says how a site manager's or a builder's work is set up ("build it with your sub-agents", "with your builders"), or a line that speaks of other agents without asking for any to be used. null when there is neither a number nor such a wish; never guess one from the size of the task. The owner's words, like the task, may be in any language.

3. Whether the task is a run for the ender dragon.

dragon_run is true when the task itself asks to kill the ender dragon, or to play the game through to its end, in whatever words and language: "Kill the ender dragon.", "beat the game", "complete Minecraft". The agent's body then keeps the habits of such a run from its first minute: what it carries and saves for the Nether and the End, and what it hunts on the way. false for every other task: one that is a step of that way and stops short of the dragon (diamonds, a Nether portal, blaze rods, ender pearls, finding the stronghold, entering the End, destroying the end crystals), one that names the dragon or the End only while telling the situation, a building task. For a part of a larger task, true only when the part itself is to fight the dragon.

end_stay is for a dragon run only: what the task asks the agent to do in the End after the dragon is dead, in a few words of your own ("an elytra from an End city", "the dragon egg", "stay in the End"). After the kill the agent goes home through the exit portal by itself unless you name something here. null when the task names nothing of the kind, and always null when dragon_run is false.

Examples for 1 and 2 (task -> groups, agents):
- "Kill the ender dragon." -> [], null
- "Obtain a diamond." -> [], null
- "Build and light a Nether portal." -> [], null
- "Build a protected blaze cage at the spawner and collect 7 blaze rods." -> [], null
- "Build a shelter and sleep through the night." -> [], null
- "Get 12 ender pearls, use 3 agents." -> [], 3
- "Obtain a full set of iron armor." with the owner's own words "get me an iron armor, feel free to take 2 sub-agents for it" -> [], 3
- "Obtain 12 diamonds." with what the owner wrote since "get 2 more sub-agents on it, that's quicker" -> [], 3
- "Find a village and trade for 10 arrows." -> [], null
- "Build a small oak house next to the lake." -> ["building"], null
- "Build the tower from the library in front of you." -> ["building"], null
- "build at your current location a fishing village with 5 buildings including a townhall, a market and some fishing huts by the water. buildings should be connected with small paths. use 10 sub-agents for this task." -> ["building", "settlement"], 11
- "Build a small settlement with three houses and a road, take 4 agents." -> ["building", "settlement"], 4
- "Build a town of 90 buildings in three districts here. Use 3 site managers." -> ["building", "settlement", "town"], null
- part of "Build a fishing village with 5 buildings": "Go to (250, 64, -30), take the work package of the fish market and build it." -> ["building", "settlement"], null
- part of "Build a fishing village with 5 buildings": "Bring 64 cobblestone and 48 oak planks to the chest at (247, 64, -20)." -> [], null
- part of "Put 32 iron ingots, 128 logs and 48 coal into the chest. Use 3 agents.": "Chop 128 logs and put them into the chest at (108, 64, 105)." -> [], null
- part of "Put 32 iron ingots, 128 logs and 48 coal into the chest. Use 3 agents.": "Get the logs and the coal into the chest; use 2 agents for it, you the logs and a sub-agent of yours the coal." -> [], 2

Examples for 3 (task -> dragon_run, end_stay):
- "Kill the ender dragon." -> true, null
- "complete minecraft" -> true, null
- "Defeat the ender dragon, and once it is dead, find me an elytra in one of the End cities." -> true, "an elytra from an End city"
- "Obtain 12 ender pearls." -> false, null
- "Find the stronghold and enter the End." -> false, null
- "Build a small oak house next to the lake." -> false, null
- part of "Kill the ender dragon.": "Collect 7 blaze rods and put them into the chest at the portal." -> false, null`;
}

/** The message for one task. */
export function routerMessage(goal: string, context: RouteContext = {}): string {
  const part = context.partOf;
  const lines = saidLines(context.said);
  const said = lines.length > 0 ? `\nThe owner's own words in chat that this task was made of${lines.length > 1 ? " (the latest last)" : ""}:\n${lines.map((l) => `- ${JSON.stringify(l)}`).join("\n")}` : "";
  const later = saidLines(context.since);
  const since = later.length > 0 ? `\nWhat the owner wrote in chat since, while the task is worked on${later.length > 1 ? " (the latest last)" : ""}:\n${later.map((l) => `- ${JSON.stringify(l)}`).join("\n")}` : "";
  if (!part) return `Task: ${JSON.stringify(goal)}${said}${since}`;
  const given = part.groups ? ` (it was given: ${part.groups.length > 0 ? part.groups.join(", ") : "no group"})` : "";
  return `Task: ${JSON.stringify(goal)}\nIt is a part of this larger task, handed on by the agent that does it${given}: ${JSON.stringify(part.goal)}${said}${since}`;
}

/** What an answer of the router says about a task. */
export type RouteAnswer = Pick<TaskRoute, "groups" | "agents" | "why" | "endRun" | "endStay">;

/** rt1: what is to be done in the End beyond the kill is kept this short (it is a note for the trace; the body reads only that there is one). */
const MAX_END_STAY = 120;

/**
 * The route in route_task's arguments, held to the list and the bounds; a text says why it is none. rt1: the two
 * End flags only when the answer says the first as true or false (a model without strict tools may leave it out:
 * then they are absent, and the goal's words decide them); what to stay for counts only in a dragon run.
 */
export function parseRoute(args: unknown, groups: readonly ToolGroup[] = ROUTER_GROUPS): RouteAnswer | string {
  if (typeof args !== "object" || args === null) return "the arguments are not an object";
  const a = args as Record<string, unknown>;
  if (!Array.isArray(a.groups)) return `groups must be a list, got ${JSON.stringify(a.groups)}`;
  const ids = a.groups.filter((g): g is string => typeof g === "string");
  const agents = typeof a.agents === "number" && Number.isInteger(a.agents) && a.agents >= 1 && a.agents <= MAX_AGENTS ? a.agents : null;
  const stay = typeof a.end_stay === "string" ? a.end_stay.replace(/\s+/g, " ").trim().slice(0, MAX_END_STAY) : "";
  const end = typeof a.dragon_run === "boolean" ? { endRun: a.dragon_run, endStay: a.dragon_run && stay ? stay : null } : {};
  return { groups: withNeeds(ids, groups), agents, ...end, why: typeof a.reason === "string" ? a.reason.trim().slice(0, 400) : "" };
}

export interface RouterAnswer {
  route: RouteAnswer | null;
  error?: string;
  usage: LlmUsage;
  calls: number;
  ms: number;
}

/**
 * rt11 (docs/phases/rt11.md): a reason that holds a piece of the call itself. In 2 of 92 routes of a small model's runs
 * (docs/phases/mode4.md) the answer's reason ended with the field's own closing tag and the next field written out
 * after it as text ("...is named.</reason>\n<parameter name=\"groups\">[\"deep_dark\"]"), and the groups field itself
 * came empty: the route said "no group" where the model had named one, and the task ran without its tools and its
 * knowledge. Such an answer is no route: the fields after the reason are not the model's word.
 */
export function reasonLeaks(args: unknown): boolean {
  const reason = typeof args === "object" && args !== null ? (args as { reason?: unknown }).reason : undefined;
  return typeof reason === "string" && /<\/reason>|<parameter\s+name=|<\/?invoke\b/.test(reason);
}

/**
 * One router call, and one more when it answered without calling route_task or (rt11) with a reason that holds a piece
 * of the call itself: the same request again, since the fault is one of that answer and not of the task.
 */
export async function askRouter(llm: LlmClient, goal: string, context: RouteContext = {}, options: { cacheKey?: string; signal?: AbortSignal; groups?: readonly ToolGroup[] } = {}): Promise<RouterAnswer> {
  const groups = options.groups ?? ROUTER_GROUPS;
  const tool = routeTool(groups);
  const startedAt = Date.now();
  const usage: LlmUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
  const items: ConversationItem[] = [{ type: "user", text: routerMessage(goal, context) }];
  let calls = 0;
  for (let round = 0; round < 2; round++) {
    const response = await llm.complete({ system: routerPrompt(groups), tools: [tool], items, ...(options.cacheKey ? { cacheKey: options.cacheKey } : {}), ...(options.signal ? { signal: options.signal } : {}) });
    calls += 1;
    usage.inputTokens += response.usage.inputTokens;
    usage.cachedInputTokens += response.usage.cachedInputTokens;
    usage.outputTokens += response.usage.outputTokens;
    const call = response.items.find((i): i is ToolCallItem => i.type === "tool_call" && i.name === tool.name);
    if (call) {
      let args: unknown;
      try {
        args = JSON.parse(call.arguments || "{}");
      } catch (error) {
        return { route: null, error: `route_task's arguments are not JSON: ${String(error)}`, usage, calls, ms: Date.now() - startedAt };
      }
      if (reasonLeaks(args)) {
        if (round === 0) continue;
        return { route: null, error: "route_task's reason holds a part of the call itself, twice", usage, calls, ms: Date.now() - startedAt };
      }
      const route = parseRoute(args, groups);
      // sub5: sub-agents asked for with no number are 2, and the model read that once in three series runs out of a site
      // manager's own sentence ("build it with your sub-agents"): there 2 would hold a district's team to one builder
      // (the hive's pool). That sentence is code's, not an owner's wish: only a number its words name counts for it.
      if (typeof route !== "string" && route.agents === 2 && isManagerGoal(goal) && agentsAsked(goal) === null && saidAgents(context.said) === null) route.agents = null;
      return typeof route === "string" ? { route: null, error: route, usage, calls, ms: Date.now() - startedAt } : { route, usage, calls, ms: Date.now() - startedAt };
    }
    items.push(...response.items, { type: "user", text: "Answer by calling route_task." });
  }
  return { route: null, error: "the router answered without calling route_task", usage, calls, ms: Date.now() - startedAt };
}

// ---- the router ------------------------------------------------------------------------------------

/** A router call is given this long; then the rules decide and the task starts. */
export const ROUTER_TIMEOUT_MS = 30_000;

export interface TaskRouterOptions {
  llm: LlmClient;
  cacheKey?: string;
  timeoutMs?: number;
  groups?: readonly ToolGroup[];
  /** rt2: how long a step's call may take (STEP_TIMEOUT_MS). */
  stepTimeoutMs?: number;
}

/**
 * Routes each task once: a task that is set aside and taken up again, or whose context is made
 * anew, keeps what it was given, so its tool list and its cached prefix stay the same.
 */
export class TaskRouter implements TaskRouting {
  private readonly decided = new Map<string, Promise<TaskRoute>>();

  constructor(private readonly options: TaskRouterOptions) {}

  /** The model asked, for the console and the dashboard. */
  get model(): string {
    return this.options.llm.name;
  }

  route(task: { id: string; goal: string }, context: RouteContext = {}): Promise<TaskRoute> {
    const known = this.decided.get(task.id);
    if (known) return known;
    const asked = this.ask(task.goal, context);
    this.decided.set(task.id, asked);
    return asked;
  }

  /** rt2: a plan step's packs, asked of the same model; never in the way (routeStep: the title's words under a failure). */
  /** rt5: one short call for a give-up that is held; the words' answer when it fails. */
  giveUp(ask: GiveUpAsk): Promise<GiveUpRuling> {
    return judgeGiveUp(this.options.llm, ask, { cacheKey: `${this.options.cacheKey ?? "mc-task-router"}-give-up`, ...(this.options.stepTimeoutMs !== undefined ? { timeoutMs: this.options.stepTimeoutMs } : {}) });
  }

  step(ask: StepAsk): Promise<StepRoute> {
    return routeStep(this.options.llm, ask, { cacheKey: `${this.options.cacheKey ?? "mc-task-router"}-step`, ...(this.options.stepTimeoutMs !== undefined ? { timeoutMs: this.options.stepTimeoutMs } : {}) });
  }

  private async ask(goal: string, context: RouteContext): Promise<TaskRoute> {
    const { llm } = this.options;
    // The owner's budget is spent (src/control/budget.ts): no call; the rules cost nothing.
    const limit = llm.limit?.() ?? null;
    if (limit) return routeByRules(goal, `the router was not asked (${limit}): the goal's words decided`, context.said, this.options.groups);
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), this.options.timeoutMs ?? ROUTER_TIMEOUT_MS);
    timer.unref?.();
    try {
      const answer = await askRouter(llm, goal, context, { signal: abort.signal, ...(this.options.cacheKey ? { cacheKey: this.options.cacheKey } : {}), ...(this.options.groups ? { groups: this.options.groups } : {}) });
      if (!answer.route) return { ...routeByRules(goal, `the router's answer was no route (${answer.error}): the goal's words decided`, context.said, this.options.groups), model: llm.name, usage: answer.usage, calls: answer.calls, ms: answer.ms };
      // rt1: an answer that did not say whether the task is a dragon run leaves the two End flags to the goal's words.
      const end = answer.route.endRun === undefined ? { endRun: endRunGoal(goal), endStay: endStayGoal(goal) } : {};
      return { ...answer.route, ...end, by: "model", model: llm.name, usage: answer.usage, calls: answer.calls, ms: answer.ms };
    } catch (error) {
      return { ...routeByRules(goal, `the router could not be asked (${error instanceof Error ? error.message : String(error)}): the goal's words decided`, context.said, this.options.groups), model: llm.name };
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * mode1: the rules as a routing, for a process whose router is switched to the rules (BRAIN_ROUTER=rules). Without a routing
 * no task has a route, and a mode is given by a route alone (no tool's factory asks for it by the goal's words), so the
 * modes' words would never be read. It routes as the rules do, the modes' words among them, with no call of a model and no
 * step call, as with no router.
 */
export class RulesRouter implements TaskRouting {
  readonly model = "rules";

  constructor(private readonly groups: readonly ToolGroup[] = ROUTER_GROUPS) {}

  route(task: { id: string; goal: string }, context: RouteContext = {}): Promise<TaskRoute> {
    return Promise.resolve(routeByRules(task.goal, "the goal's words", context.said, this.groups));
  }
}

/** BRAIN_ROUTER: `model` (a model routes each task) or `rules` (the goal's words, as before the router). */
export const ROUTER_ENV = "BRAIN_ROUTER";

export function routerSetting(env: NodeJS.ProcessEnv, fallback: "model" | "rules"): "model" | "rules" {
  const raw = (env[ROUTER_ENV] ?? "").trim().toLowerCase();
  if (raw && raw !== "model" && raw !== "rules") throw new Error(`${ROUTER_ENV} must be model or rules, got "${raw}"`);
  return (raw || fallback) as "model" | "rules";
}

/**
 * rt9 (docs/phases/rt9.md), the owner's word of 2026-12-13: the two short calls about a chat line (rt6: is a public
 * line spoken to the whole team; rt7: did an answer only promise an action) are asked wherever the task router is,
 * by an eval run as by npm run agent; their word lists are the net everywhere. BRAIN_ROUTER=rules: the words decide,
 * as before rt6. BRAIN_CHAT_RULINGS=words is a measurement's knob, in the code alone: the router stays and these two
 * are the words', to set the calls against the lists on one code.
 */
export const CHAT_RULINGS_ENV = "BRAIN_CHAT_RULINGS";

export function chatRulingsOn(env: NodeJS.ProcessEnv, fallback: "model" | "rules"): boolean {
  if (routerSetting(env, fallback) !== "model") return false;
  const raw = (env[CHAT_RULINGS_ENV] ?? "").trim().toLowerCase();
  if (raw && raw !== "model" && raw !== "words") throw new Error(`${CHAT_RULINGS_ENV} must be model or words, got "${raw}"`);
  return raw !== "words";
}

/** A route in one line, for the console and a trace's reader. */
export function describeRoute(route: TaskRoute): string {
  const groups = route.groups.length > 0 ? route.groups.join(", ") : "no extra tools";
  const agents = route.agents !== null ? `, ${route.agents} agents asked` : "";
  // rt1: said only for a dragon run, so every other route reads as before.
  const end = route.endRun ? `, a run for the dragon${route.endStay ? ` (then in the End: ${route.endStay})` : ""}` : "";
  return `${groups}${agents}${end} (${route.by === "model" ? route.model ?? "model" : "rules"}${route.why ? `: ${route.why.slice(0, 160)}` : ""})`;
}

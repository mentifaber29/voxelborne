import type { ConversationItem, LlmClient, LlmUsage, ToolCallItem, ToolDefinition } from "../llm/types";

/**
 * Phase 5h round 2: the planning step that decides whether a task is split among sub-agents, and
 * how. The working agent asks for it (plan_split) only for a task it judges large; the planner (a
 * model of its own, BRAIN_PLANNER_MODEL) returns the parts with their expected time and what each
 * needs from the others, and either "one agent" or a split; code then holds it to the measured
 * thresholds and to the pool (free agents, depth, spawns per task, the owner's "use N agents").
 */

/** A split pays only for a task this long alone (minutes), measured: 5h's p1 (9 min alone) gained nothing from one. */
export const MIN_TASK_MINUTES = 20;
/** Each sub-agent's part at least this long (minutes), its own setup and way included. */
export const MIN_PART_MINUTES = 8;
/** With an owner's "use N agents" the owner decided the task deserves them: parts may be this short. */
export const MIN_PART_MINUTES_ASKED = 4;

export type PartWho = "parent" | "sub_agent";

export interface PlanPart {
  goal: string;
  who: PartWho;
  expectedMinutes: number;
  /** What it needs from the others: items handed over, a setup it uses. */
  needs: string | null;
  /** What it hands over to whom. */
  handsOver: string | null;
  /** Steps in words, for the agent that does it. */
  steps: string | null;
}

export interface SplitPlan {
  decision: "one_agent" | "split";
  reason: string;
  expectedMinutesAlone: number;
  partsCount: number;
  independent: boolean;
  parts: PlanPart[];
  expectedMinutesSplit: number | null;
  /** Why fewer agents than the pool allows (or than the owner asked for). */
  fewerBecause: string | null;
}

/** What the planner is told about the pool. */
export interface PlanPool {
  /** Sub-agents this task may start now: the free agents, the spawns left, the owner's number. */
  subAgents: number;
  /** The owner's "use N agents" for this task (the parent included), when there is one. */
  asked: number | null;
  agentsInGame: number;
  maxAgents: number;
  depth: number;
  maxDepth: number;
  spawnsLeft: number;
}

export interface PlannerInput {
  goal: string;
  givenBy: string;
  /** Why the working agent asks, and its own estimate. */
  reason: string;
  estimateMinutes: number | null;
  /** Where the parent is, what it carries, what is near, what it knows (plain lines). */
  situation: string;
  /** Where a new sub-agent joins (the world spawn) and how far that is from the parent. */
  joinAt: string;
  pool: PlanPool;
  /** For a re-plan: the plan so far, the parts at work and their reports. */
  replan?: string;
  /** What the agents' own tools mean for a split, every sub-agent having them too (w6: building a settlement's packages). */
  tools?: string;
}

export const SUBMIT_PLAN: ToolDefinition = {
  name: "submit_plan",
  description: "Returns the plan: one agent, or the parts and who does each.",
  parameters: {
    type: "object",
    properties: {
      decision: { type: "string", enum: ["one_agent", "split"] },
      reason: { type: "string", description: "Why, with the numbers: the time alone, the parts, their independence, the setup each helper pays." },
      expected_minutes_alone: { type: "integer", description: "Minutes one agent needs for the whole task." },
      parts_count: { type: "integer", description: "How many parts the task has that could be done at the same time." },
      independent: { type: "boolean", description: "Whether those parts need nothing of each other until the result is handed over." },
      parts: {
        type: "array",
        description: "For a split: every part, the parent's own first (it may also only hand over and collect). Empty for one agent.",
        items: {
          type: "object",
          properties: {
            goal: { type: "string", description: "The part as a task in one sentence: what it delivers, how many, where or to whom." },
            who: { type: "string", enum: ["parent", "sub_agent"] },
            expected_minutes: { type: "integer", description: "Minutes for this part, a sub-agent's own setup and way to the work included." },
            needs_from_others: { type: ["string", "null"], description: "Items or setup it gets from another (e.g. \"its gear from the parent at the portal\"), or null." },
            hands_over: { type: ["string", "null"], description: "What it hands to whom when done, or null." },
            steps: { type: ["string", "null"], description: "A few short steps in words, or null." }
          },
          required: ["goal", "who", "expected_minutes", "needs_from_others", "hands_over", "steps"],
          additionalProperties: false
        }
      },
      expected_minutes_split: { type: ["integer", "null"], description: "Minutes until the whole task is done with the split; null for one agent." },
      fewer_agents_because: { type: ["string", "null"], description: "When you use fewer sub-agents than the pool allows (or the owner asked for): why. null otherwise." }
    },
    required: ["decision", "reason", "expected_minutes_alone", "parts_count", "independent", "parts", "expected_minutes_split", "fewer_agents_because"],
    additionalProperties: false
  }
};

/**
 * The planner's instructions: what a sub-agent is and costs, the thresholds, and what was measured
 * in the game (5d, 5h); `carries`: what becomes of what a sub-agent carries when it leaves (12d).
 *
 * w11 (the owner's word, 2026-11-30, after the village run with ten sub-agents): a large team's
 * split is not the task's own work alone. Its parts were builders and gatherers of building
 * blocks; nobody got food, tools for all, beds or light, and each agent paid for its own. The rule
 * "A team that works for long" gives such a team support parts, as a group of players would
 * share the work in survival. It holds for a team of four or more on a task of 20 minutes or more
 * alone, so the small splits measured before (two and three agents) read as they did. (At "30
 * minutes of work" it never held: the planning model put the village at 21 to 25 minutes.)
 */
const plannerPromptWith = (carries: string): string => `You plan how agents that play vanilla Minecraft survival split a task. An agent (the parent) asks you before it starts a task it judges large. You decide: one agent does it all, or the task is split into parts done at the same time by the parent and sub-agents it starts. You answer only by calling submit_plan once.

What a sub-agent is and what it costs:
- A new bot that joins the game as a new player does: at the world spawn in the overworld, with nothing (where it joins in this game is said below). It walks to where its part is; it pays its own setup (wood, a crafting table, tools: about 2 to 3 minutes to a stone pickaxe from nothing, 5 to 8 minutes to iron tools, measured). For a part in the Nether it can get there only through a portal near the world spawn; without one, a sub-agent cannot reach the Nether in reasonable time.
- It works on its own with its own plan and leaves the game when its part ends; ${carries}, so its part must deliver (into a chest, or handed to an agent with mc.give, which walks to within 2 blocks of an agent within 64 blocks).
- Items the parent carries and does not need (spare gear, a second kit) can be handed over at the start: the sub-agent comes to the parent, the parent hands them over (about a minute; items are thrown, so the sub-agent must check they arrived and walk over them). Say so in the parts' needs_from_others and the parent's hands_over, item by item, and keep what the parent's own part needs (its pickaxe).
- Every agent's model calls cost: a split costs 2 to 4 times the tokens of one agent (measured).

What was measured in this game:
- 2 stone pickaxes into a chest (about 1.5 minutes alone): a split was slower (104 s against 78 s): each agent paid the whole way from nothing.
- 16 iron ingots, 8 and 8 (about 9 minutes alone): the split was not faster (556 s against 517 s), at 4 to 6 times the tokens: each paid the whole setup.
- 2 iron pickaxes, a furnace and 8 cooked beef (about 9 minutes alone): the food given to a sub-agent was done early, but the whole was not faster (505 and 589 s against 501 to 599 s alone), at 2.3 to 4.4 times the tokens: the parent's own part decided the time, and its variance (5 to 10 minutes) was larger than what the split took off it.
- Long parts that share no setup and lie in different places (blaze rods at a fortress, ender pearls in a warped forest) take 12 to 35 minutes each alone.
- 32 iron ingots, 128 logs and 48 coal into a chest, from three tool kits at the world spawn (30 to 40 minutes alone; 1815 and 2452 s measured): split in two (the parent the iron, a sub-agent the rest), 1295 s once, and twice no faster (2010 s; a give-up), because the sub-agent's part was lost: once it died carrying 130 logs and 40 coal, once the kit thrown to it was never picked up; split in three on the owner's word, 1526 s. A split cost 1.3 to 13 times the tokens of one agent.
- In the Nether, with the parts 190 and 230 blocks from the portal: four deaths in 34 minutes, the sub-agent's kit burned in lava and the parent lost its 8 rods to a blaze; a death there costs the gear and the way back from the world spawn.

The rules:
- Split only a task that takes one agent ${MIN_TASK_MINUTES} minutes or more (a shorter one too when the owner asked for N agents: see below), into parts that each take ${MIN_PART_MINUTES} minutes or more for the agent that does it (a sub-agent's own setup and way included), that are independent (no part waits for another's result; handing over spare items at the start or the results at the end is fine), and where the split is clearly faster than one agent: the time with the split is the longest part (with its setup and way), not the sum.
- Do not split one part into pieces that each pay the setup (the same resource gathered by two agents), unless each piece still takes ${MIN_PART_MINUTES} minutes or more and the owner asked for more agents.
- Use as few sub-agents as there are such parts, and never more than the pool allows. When the owner asked for N agents (the parent included), use them where the parts allow (then the task may take under ${MIN_TASK_MINUTES} minutes, a part ${MIN_PART_MINUTES_ASKED} minutes or more, and gathering a large amount may be shared; the split must still be clearly faster), and say in fewer_agents_because why when you use fewer.
- A part for the parent first: what it does itself (often the part that needs its gear or its place), and what it hands over.
- Give every part's goal as precisely as an owner gives a task: what, how many, where it goes (a chest's position, or "hand it to <parent>"), and where to start (the portal, the parent's position). A part that gathers a large amount delivers it in batches (a death loses only what is carried).
- A part where deaths are likely (the Nether, a fortress) splits only when there is spare gear for a second try, and the time with the split counts that risk.
- A team that works for long lives as survival players do, and the plan provides for it rather than leaving each agent to its own. When the split has four or more agents and the task takes one agent 20 minutes or more, give support parts beside the task's own work (a night falls within 20 minutes, and an agent that mines, chops and sprints is hungry within ten), about one for every three agents that do the work itself, counted before the task's own parts are shared out, the most needed first; a shared chest at the place of the work (its position, or "craft and place one at ...") is where they deliver:
  - food for all: hunt or farm, cook it, about 16 pieces for each agent of the team into the chest, and refill it while the work goes on;
  - tools and gear for all: the pickaxes, axes, shovels and swords the work needs, shields, and armour as far as the iron found goes, into the chest; one agent, or two for a team of eight or more;
  - a camp just outside the place of the work, never on ground the work will use: a bed for every agent (wool from sheep, planks), a crafting table, a furnace and a chest, and torches on the ground of the camp and of the work's area (about one every 8 blocks) so that no mob spawns there at night.
  Leave a support part out when what it brings is already there (the situation says what the chests hold and what stands) and in a part where it cannot be done. A support part counts like any other: its goal names amounts and the chest, and when it ends before the work does, its goal says what the agent goes on with ("then build the settlement's work packages until none is left"). Tell the working parts in their steps where the food, the tools and the beds are.
- When in doubt, one agent: a split that is not clearly faster only costs.`;

/** The planner's instructions with the hand-over chest (12d, `npm run agent`). One stable text, so the provider caches it. */
export const PLANNER_PROMPT = plannerPromptWith("the rest it carries then goes into a chest beside it (its own, for its next join)");
/** 12d: the planner's instructions without the hand-over chest (an eval run, and by default): as before 12d. */
export const PLANNER_PROMPT_NO_HAND_OVER = plannerPromptWith("what it carries leaves with it");

/** 12d: the planner's instructions for a hive with or without the hand-over chest (HiveOptions.handOver). */
export function plannerPrompt(handOver: boolean): string {
  return handOver ? PLANNER_PROMPT : PLANNER_PROMPT_NO_HAND_OVER;
}

/** The planner's message for one task: the task, why it is asked, the situation, the pool. */
export function plannerMessage(input: PlannerInput): string {
  const p = input.pool;
  const asked = p.asked !== null ? ` The owner asked for ${p.asked} agents for this task (the parent included).` : "";
  return [
    `Task: ${input.goal}`,
    `Given by: ${input.givenBy}`,
    `The parent asks because: ${input.reason}${input.estimateMinutes !== null ? ` (its own estimate: ${input.estimateMinutes} minutes alone)` : ""}`,
    "",
    "The parent now:",
    input.situation,
    "",
    `A sub-agent joins ${input.joinAt}.`,
    ...(input.tools ? ["", "The agents' own tools (every sub-agent has them too):", input.tools] : []),
    `The pool: ${p.agentsInGame} of at most ${p.maxAgents} agents are in the game; this task may start up to ${p.subAgents} sub-agent${p.subAgents === 1 ? "" : "s"} now (spawns left for it: ${p.spawnsLeft}; depth ${p.depth} of ${p.maxDepth}).${asked}`,
    ...(input.replan ? ["", input.replan] : []),
    "",
    "Call submit_plan."
  ].join("\n");
}

export interface PlannerAnswer {
  plan: SplitPlan | null;
  /** Why there is no plan (no tool call, arguments that do not parse). */
  error?: string;
  usage: LlmUsage;
  ms: number;
  calls: number;
}

const int = (v: unknown, fallback = 0): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : fallback);
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** The plan in submit_plan's arguments, or why it is not one. */
export function parsePlan(args: unknown): SplitPlan | string {
  if (typeof args !== "object" || args === null) return "the arguments are not an object";
  const a = args as Record<string, unknown>;
  const decision = a.decision === "split" ? "split" : a.decision === "one_agent" ? "one_agent" : null;
  if (!decision) return `decision must be one_agent or split, got ${JSON.stringify(a.decision)}`;
  const parts = Array.isArray(a.parts)
    ? a.parts
        .filter((p): p is Record<string, unknown> => typeof p === "object" && p !== null)
        .map((p): PlanPart => ({ goal: text(p.goal) ?? "", who: p.who === "sub_agent" ? "sub_agent" : "parent", expectedMinutes: int(p.expected_minutes), needs: text(p.needs_from_others), handsOver: text(p.hands_over), steps: text(p.steps) }))
        .filter((p) => p.goal.length >= 3)
    : [];
  return {
    decision,
    reason: text(a.reason) ?? "",
    expectedMinutesAlone: int(a.expected_minutes_alone),
    partsCount: int(a.parts_count),
    independent: a.independent === true,
    parts,
    expectedMinutesSplit: a.expected_minutes_split === null ? null : int(a.expected_minutes_split, 0),
    fewerBecause: text(a.fewer_agents_because)
  };
}

/** One planner call (and one more when it answered without calling submit_plan); `system`: its instructions (12d: plannerPrompt). */
export async function askPlanner(llm: LlmClient, input: PlannerInput, cacheKey?: string, signal?: AbortSignal, system = PLANNER_PROMPT): Promise<PlannerAnswer> {
  const startedAt = Date.now();
  const usage: LlmUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
  const items: ConversationItem[] = [{ type: "user", text: plannerMessage(input) }];
  let calls = 0;
  for (let round = 0; round < 2; round++) {
    const response = await llm.complete({ system, tools: [SUBMIT_PLAN], items, ...(cacheKey ? { cacheKey } : {}), ...(signal ? { signal } : {}) });
    calls += 1;
    usage.inputTokens += response.usage.inputTokens;
    usage.cachedInputTokens += response.usage.cachedInputTokens;
    usage.outputTokens += response.usage.outputTokens;
    const call = response.items.find((i): i is ToolCallItem => i.type === "tool_call" && i.name === SUBMIT_PLAN.name);
    if (call) {
      let args: unknown;
      try {
        args = JSON.parse(call.arguments || "{}");
      } catch (error) {
        return { plan: null, error: `submit_plan's arguments are not JSON: ${String(error)}`, usage, ms: Date.now() - startedAt, calls };
      }
      const plan = parsePlan(args);
      return typeof plan === "string" ? { plan: null, error: plan, usage, ms: Date.now() - startedAt, calls } : { plan, usage, ms: Date.now() - startedAt, calls };
    }
    items.push(...response.items, { type: "user", text: "Answer by calling submit_plan." });
  }
  return { plan: null, error: "the planner answered without calling submit_plan", usage, ms: Date.now() - startedAt, calls };
}

/**
 * Holds a plan to the rules and the pool, in code: a split whose own numbers fall short of the
 * thresholds, or that is not faster, becomes one agent; sub-agent parts beyond the pool go to the
 * parent. Returns the plan to carry out and what was changed, for the parent and the trace.
 * `ownersWord` (sub2): the plan answers the ask on the owner's number (fewerThanAsked); the speed
 * check is off for it, the parts' minutes and the pool hold as ever.
 */
export function checkPlan(plan: SplitPlan, pool: PlanPool, options: { replan?: boolean; ownersWord?: boolean } = {}): { plan: SplitPlan; changed: string[] } {
  const changed: string[] = [];
  if (plan.decision === "one_agent") return { plan: { ...plan, parts: options.replan ? plan.parts.filter((p) => p.who === "parent") : [] }, changed };
  // A re-plan is about one failed part of a task already judged large: the task's own thresholds were met.
  const asked = (pool.asked !== null && pool.asked > 1) || options.replan === true;
  const minPart = asked ? MIN_PART_MINUTES_ASKED : MIN_PART_MINUTES;
  const subs = plan.parts.filter((p) => p.who === "sub_agent");
  const alone = (why: string): { plan: SplitPlan; changed: string[] } => {
    changed.push(why);
    return { plan: { ...plan, decision: "one_agent", parts: [], expectedMinutesSplit: null, reason: `${plan.reason} [code: ${why}]` }, changed };
  };
  if (subs.length === 0) return alone("the split gave no part to a sub-agent");
  if (pool.subAgents === 0) return alone("the pool has no sub-agent to give (agents in the game, spawns or depth)");
  if (!asked && plan.expectedMinutesAlone < MIN_TASK_MINUTES) return alone(`the task takes ${plan.expectedMinutesAlone} min alone by the plan's own estimate, under the ${MIN_TASK_MINUTES} a split needs`);
  const short = subs.filter((p) => p.expectedMinutes < minPart);
  if (short.length === subs.length) return alone(`every sub-agent part is under ${minPart} min (${subs.map((p) => p.expectedMinutes).join(", ")})`);
  // Also with an owner's number: agents that win no time only cost (the working model as planner split a 15-minute task "use 3 agents" into 15 minutes).
  // Not for the plan asked for on the owner's word (sub2, `ownersWord`): there the planning step was told that
  // whether the agents pay is the owner's, and its estimate of the split (25 minutes against 20 for a stack of
  // food shared by four) is no reason to give the owner one agent after all.
  if (!options.replan && !options.ownersWord && plan.expectedMinutesSplit !== null && plan.expectedMinutesSplit >= plan.expectedMinutesAlone) return alone(`the split (${plan.expectedMinutesSplit} min) is not faster than one agent (${plan.expectedMinutesAlone} min)`);
  let parts = plan.parts.map((p) => (p.who === "sub_agent" && p.expectedMinutes < minPart ? (changed.push(`"${p.goal}" is under ${minPart} min: the parent does it`), { ...p, who: "parent" as PartWho }) : p));
  let given = 0;
  parts = parts.map((p) => {
    if (p.who !== "sub_agent") return p;
    given += 1;
    if (given <= pool.subAgents) return p;
    changed.push(`"${p.goal}": the pool allows ${pool.subAgents} sub-agent${pool.subAgents === 1 ? "" : "s"} now: the parent does it`);
    return { ...p, who: "parent" as PartWho };
  });
  return { plan: { ...plan, parts }, changed };
}

/**
 * ct32: what the planning step is told when its split starts fewer sub-agents than the owner asked
 * for and the pool allows (PlannerInput.replan). The owner's number is not the planner's to weigh
 * against the tokens: it gives the parts, the owner gave the team.
 */
export function fewerThanAsked(asked: number, want: number, planned: number, because: string | null): string {
  // sub2: no sub-agent at all. The planning step weighed the split against one agent, which the
  // rules ask of it; with the owner's number that weighing is the owner's and was done.
  if (planned === 0) {
    return [
      `Plan again: the owner asked for ${asked} agents for this task (the parent included) and the pool allows ${want} sub-agent${want === 1 ? "" : "s"} now; your plan is one agent alone${because ? ` ("${because}")` : ""}.`,
      `How many agents work on a task is its owner's to say, and whether that many pay is the owner's too: do not weigh the split against one agent again. Split the same task's work among the parent and ${want} sub-agent${want === 1 ? "" : "s"} (an amount to gather may be shared: each agent its share, its own direction from where it starts, and where it delivers; parts of the same kind may share one stock of work), each part still ${MIN_PART_MINUTES_ASKED} minutes or more.`,
      "Keep one agent only where a rule above forbids every part a sub-agent could do, and then say in fewer_agents_because which rule."
    ].join(" ");
  }
  return [
    `Plan again: the owner asked for ${asked} agents for this task (the parent included) and the pool allows ${want} sub-agent${want === 1 ? "" : "s"} now; your plan starts ${planned}${because ? ` ("${because}")` : ""}.`,
    `How many agents work on a task is its owner's to say. Give the same task's work to ${want} sub-agents (parts of the same kind may share one stock of work, such as a settlement's work packages), each part still ${MIN_PART_MINUTES_ASKED} minutes or more.`,
    "Keep fewer only where a rule above forbids a part, and then say in fewer_agents_because which rule."
  ].join(" ");
}

const NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

/**
 * "use 3 agents", "with ten bots": the number of agents an owner asked for, the agent that got the
 * task included, or null. The words are English alone (en1, docs/phases/en1.md): a line in another
 * language is the router's model's to read.
 *
 * "use 10 sub-agents" (also "subagents", "sub agents") counts the others: ten sub-agents are eleven
 * agents. Before 2026-11-29 the word was not read at all, and an owner who wrote it got no split
 * unless he wrote "agents" instead.
 */
export function agentsAsked(line: string): number | null {
  const m = /\b(?:use|using|with|spawn|start)(?:\s+[a-z]+){0,2}?\s+(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)(\s+(?:more|further|additional|extra|other))?\s+(sub[- ]?agents?|sub[- ]?bots?|agents?|bots?|helpers?)\b/i.exec(line);
  if (!m) return null;
  const raw = m[1].toLowerCase();
  const n = /^\d+$/.test(raw) ? Number(raw) : NUMBERS[raw];
  if (!n || n < 1) return null;
  // sub4: "4 more agents", "2 more bots" count the others too, as sub-agents do.
  return /^sub/i.test(m[3]) || m[2] ? n + 1 : n;
}

/**
 * sub5 (the owner's word of 2026-12-14, in a game: "use sub-agents to gather the materials" for a lookout
 * tower; the router read no number, the planning step weighed the split freely and said one agent, and the agent
 * told its owner that no sub-agent was free. The owner: with no number named, one sub-agent is set instead of
 * none, since they asked for some): sub-agents or helpers asked for with no number are one, two agents in all.
 * The router's model reads it (router.ts); this is the net where no model reads: a word of using right before the
 * word for them ("use sub-agents", "using subagents", "feel free to use sub-agents for it", "take helpers along"; English
 * alone since en1). "with your sub-agents" is none: a site manager's task says so of its own team, and 2 would hold that
 * team to one.
 */
export function agentsWished(text: string | null | undefined): number | null {
  return /\b(?:use|using|spawn|start|take)(?:\s+(?:some|a few|a|an|more))*\s+(?:sub[- ]?agents?|sub[- ]?bots?|helpers?)\b/i.test(text ?? "") ? 2 : null;
}

/** sub3: "use N agents" in an owner's own words that a task was made of (a line each): the latest line that names a number. */
export function saidAgents(said: string | null | undefined): number | null {
  for (const line of (said ?? "").split("\n").reverse()) {
    const n = agentsAsked(line);
    if (n !== null) return n;
  }
  return null;
}

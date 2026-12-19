import type { ConversationItem, LlmClient, LlmUsage, ToolCallItem, ToolDefinition } from "./llm/types";

/**
 * The step router (rt2, docs/phases/rt2.md): which knowledge packs fit the plan step an agent starts
 * on, said by a model in one short call when the step becomes the one worked on.
 *
 * Before rt2 the packs that "fit this task" were marked once, at a context's start, by the goal's
 * words against each pack's `goals:` list (PackLibrary.fitting), with a `before:` rule for the packs
 * of an earlier part. The owner's word of 2026-12-13: no fixed word list decides any more, and a
 * pack belongs to the step that needs it. What the lists did in the 25 whole runs of tobyclara2
 * ("Kill the ender dragon."): `end_fight` and `stronghold` were marked from minute 0, hours before
 * either was due, and 9 runs read 5 or 6 packs at once in their first minute; `obsidian` was never
 * marked for the dragon goal (the word "nether" is not in it), and only 8 of 25 read it before
 * mc.castPortal. A goal in German, or "complete minecraft", marked nothing at all.
 *
 * Now the loop asks here when the step it works on changes (src/brain/loop.ts stepNote): the task,
 * the plan with that step marked, where the bot is, and the packs there are. The answer's packs
 * that are not in the conversation yet are named in one line at the end of the tool result that
 * changed the step (update_plan's, or a program's whose check finished a step), so the cached
 * prefix holds; after a compaction the digest marks the step's packs instead of the goal's words'.
 * The word lists are the net: a call that failed, or a process without a router (BRAIN_ROUTER=rules),
 * gets the marks by words. Where the bot is stays code's mark ("you are in the_end").
 *
 * rt5 (docs/phases/rt5.md): the same call says two more things of the step, which the body read off
 * the step's title with English word lists until then: whether its work is after what lies in the
 * ground (src/body/oreSearch.ts UNDERGROUND_WORDS: the ore search kept to mc.stripMine), and whether
 * it is after magma cubes (src/body/smallCubes.ts CUBES_WANTED: small cubes fought, not let be). A
 * plan in German ("mine iron") had neither. And one more short call, judgeGiveUp, says whether a
 * give-up that is held is over what lies underground (src/brain/loop.ts miningGiveUp read the
 * finish's summary with the same words). The words are the net at all three.
 *
 * The instructions are model-facing text: stepRouter.series.ts measures them against labelled steps
 * (vague titles and French and Spanish ones among them); change the two together.
 */

/** A pack as the step router is told of it: what it is for, not its text. */
export interface StepPack {
  id: string;
  title: string;
  for: string;
}

export interface StepAsk {
  /** The task the plan is for. */
  goal: string;
  /** The larger task the task is a part of (a sub-agent's part, a director's milestone). */
  partOf?: string;
  steps: ReadonlyArray<{ title: string; status: "pending" | "in_progress" | "done" }>;
  /** The index of the step the agent starts on now. */
  at: number;
  dimension?: string | null;
  /** The packs the agent can read for this task. */
  packs: readonly StepPack[];
  /** What the words of the step's title give (PackLibrary.fitting): the answer when no model can be asked. */
  fallback: readonly string[];
}

export interface StepRoute {
  /** Ids of the packs the step's work needs, in the library's order. */
  packs: string[];
  /**
   * rt5: whether the step's work is after what lies in the ground (ore, coal, diamonds, a lava lake), and whether it
   * is after magma cream or magma cubes. Only a model's answer has them; without them the body reads the title's words.
   */
  underground?: boolean;
  cubes?: boolean;
  /** Who decided: the model, or the title's words (no model, or its call failed). */
  by: "model" | "rules";
  why: string;
  model?: string;
  usage?: LlmUsage;
  calls?: number;
  ms?: number;
}

/** rt5: a give-up that is held (src/brain/loop.ts holdWholeRunGiveUp): what the agent said, and the step it is on. */
export interface GiveUpAsk {
  goal: string;
  /** The plan's current step, or null. */
  step: string | null;
  /** The finish's summary, or what the loop says of an agent that stopped calling tools. */
  summary: string;
  /** What the words give (miningGiveUp): the answer when no model can be asked. */
  fallback: boolean;
}

export interface GiveUpRuling {
  /** Whether the give-up is over what lies in the ground and is found by mining. */
  underground: boolean;
  by: "model" | "rules";
  why: string;
  model?: string;
  usage?: LlmUsage;
  ms?: number;
}

/** What marks a plan step's packs. */
export interface StepRouting {
  step(ask: StepAsk): Promise<StepRoute>;
  /** rt5: whether a held give-up is over what lies underground; absent: the words decide. */
  giveUp?(ask: GiveUpAsk): Promise<GiveUpRuling>;
}

/** The answer when no model said it: the packs the title's words name. */
export function stepByRules(ask: Pick<StepAsk, "fallback">, why = "the step's words"): StepRoute {
  return { packs: [...ask.fallback], by: "rules", why };
}

export function stepTool(packs: readonly StepPack[]): ToolDefinition {
  return {
    name: "mark_step",
    description: "Names the knowledge packs the agent needs for the plan step it starts on now, and says two things about the step's work.",
    parameters: {
      type: "object",
      properties: {
        reason: { type: "string", description: "One short sentence about the packs only: what the work of this step is, and why it needs these packs or none." },
        packs: { type: "array", items: { type: "string", enum: packs.map((p) => p.id) }, description: "The packs the work of this step needs; empty when it needs none." },
        underground: { type: "boolean", description: "Whether the work of this step includes finding or mining what lies in the ground of the overworld (an ore, coal, diamonds, a lava lake)." },
        magma_cubes: { type: "boolean", description: "Whether the work of this step is to get magma cream or to kill magma cubes." }
      },
      required: ["reason", "packs", "underground", "magma_cubes"],
      additionalProperties: false
    }
  };
}

/** The step router's instructions, made from the packs there are. */
export function stepPrompt(packs: readonly StepPack[]): string {
  const list = packs.map((p) => `- "${p.id}": ${p.title}. For ${p.for}.`).join("\n");
  return `An autonomous agent plays Minecraft (Java Edition, survival) like a player. It works on one task along a plan of steps, and it has just started on one of them. You do not do the task. You name the knowledge packs the agent needs for the step it starts on now, say two things about the step's work, and answer by calling mark_step.

A knowledge pack holds the facts for one kind of work: what to bring, how to do it, what kills. The agent reads a pack whole before it does that work. A pack read too early costs it time and room and is forgotten by the time it is needed, so a pack is named when the step that needs it starts, and not before.

The packs:
${list}

How to decide:
- Name a pack when the work of this step itself is what the pack is for. The task tells where the plan leads; it is not a reason to name a pack now. The first steps of a run for the ender dragon (wood, tools, iron) need none of the End's and the stronghold's packs, though the task ends there.
- A step that gets the agent ready for a place or a fight (the kit and the food for the Nether, the eyes of ender for the stronghold) needs the pack of what it gets ready for: the pack says what to bring.
- When more than one pack is for the work of the step, name each of them: a Nether portal cast at a lava lake is in "nether" and in "obsidian".
- A pack covers its work from the first move: the way in and the search belong to it. Following the eyes of ender is "stronghold", the way from the End's arrival platform up onto the island is "end_fight", getting the first food is "food".
- A title that says little by itself ("Preparations", "Next stage") is read with the task and the steps round it: its work is what lies between the step before it and the step after it.
- Tasks and titles come in any language.
- Many steps need no pack, most others one or two. An empty list is a good answer.

Then the two things about the step's work, each true or false. They change nothing about the packs: decide the packs first, as above.
- underground: true when the work of this step includes finding or mining what lies in the ground of the overworld: iron or another ore, coal, gold, diamonds, redstone, a lava lake, obsidian. Also when that is one thing among others in the step ("Find iron, make gear, and cast a Nether portal"), and when the step is gear or a kit that the agent has yet to mine the ore for ("Prepare iron gear and the portal kit"). The agent's body then keeps it to tunnels at the ore's depth and off digging out rooms of plain rock. False for wood, food, stone tools, crafting from what is carried, travel, fights, building, finding the stronghold, and for every step in the Nether and the End.
- magma_cubes: true only when the work of this step itself is to get magma cream or to kill magma cubes; a later step that carries the cream somewhere or brews with it is false. The body then fights the small cubes that it lets be at any other time.

Examples (task; the step that starts -> packs, underground, magma_cubes):
- "Kill the ender dragon."; step 1 "Get wood, a crafting table and stone tools" -> [], false, false
- "Kill the ender dragon."; "Cast a Nether portal at a lava lake" -> ["nether", "obsidian"], true, false
- "Kill the ender dragon."; "Find the stronghold and enter the End" -> ["stronghold"], false, false
- "Kill the ender dragon."; "Preparation" between "Get ender pearls and blaze rods" and "Fight the dragon" -> ["stronghold", "end_fight"], false, false
- "Kill the ender dragon."; "Mine iron and forge armor" -> [], true, false
- "Obtain a diamond."; "Dig down to diamond level and mine" -> ["diamonds"], true, false
- "Obtain 12 ender pearls."; "Hunt endermen at night" -> ["endermen"], false, false
- "Brew a potion of fire resistance."; "Kill magma cubes for magma cream" -> ["nether"], false, true`;
}

const STATUS = { pending: "pending", in_progress: "in progress", done: "done" } as const;

/** The message for one step. */
export function stepMessage(ask: StepAsk): string {
  const part = ask.partOf ? `\nIt is a part of this larger task: ${JSON.stringify(ask.partOf)}` : "";
  const plan = ask.steps.map((s, i) => `${i + 1}. [${STATUS[s.status]}] ${s.title}${i === ask.at ? "   <- the step that starts now" : ""}`).join("\n");
  const where = ask.dimension ? `\nThe agent is in ${ask.dimension}.` : "";
  return `The task: ${JSON.stringify(ask.goal)}${part}\n\nThe plan:\n${plan}${where}\n\nThe step that starts now: ${ask.at + 1}. ${ask.steps[ask.at]?.title ?? ""}`;
}

/** What a model's answer says of a step. */
export type StepSaid = Pick<StepRoute, "packs" | "why" | "underground" | "cubes">;

/**
 * The packs in mark_step's arguments, held to the packs there are, in their order; a text says why it is none.
 * rt5: the two marks only when the answer says both as true or false (a model without strict tools may leave them
 * out: then they are absent and the title's words decide them).
 */
export function parseStep(args: unknown, packs: readonly StepPack[]): StepSaid | string {
  if (typeof args !== "object" || args === null) return "the arguments are not an object";
  const a = args as Record<string, unknown>;
  if (!Array.isArray(a.packs)) return `packs must be a list, got ${JSON.stringify(a.packs)}`;
  const named = new Set(a.packs.filter((p): p is string => typeof p === "string"));
  const marks = typeof a.underground === "boolean" && typeof a.magma_cubes === "boolean" ? { underground: a.underground, cubes: a.magma_cubes } : {};
  return { packs: packs.map((p) => p.id).filter((id) => named.has(id)), why: typeof a.reason === "string" ? a.reason.trim().slice(0, 400) : "", ...marks };
}

export interface StepAnswer {
  route: StepSaid | null;
  error?: string;
  usage: LlmUsage;
  calls: number;
  ms: number;
}

/** One step call (and one more when it answered without calling mark_step). */
export async function askStep(llm: LlmClient, ask: StepAsk, options: { cacheKey?: string; signal?: AbortSignal } = {}): Promise<StepAnswer> {
  const tool = stepTool(ask.packs);
  const startedAt = Date.now();
  const usage: LlmUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
  const items: ConversationItem[] = [{ type: "user", text: stepMessage(ask) }];
  let calls = 0;
  for (let round = 0; round < 2; round++) {
    const response = await llm.complete({ system: stepPrompt(ask.packs), tools: [tool], items, ...(options.cacheKey ? { cacheKey: options.cacheKey } : {}), ...(options.signal ? { signal: options.signal } : {}) });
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
        return { route: null, error: `mark_step's arguments are not JSON: ${String(error)}`, usage, calls, ms: Date.now() - startedAt };
      }
      const route = parseStep(args, ask.packs);
      return typeof route === "string" ? { route: null, error: route, usage, calls, ms: Date.now() - startedAt } : { route, usage, calls, ms: Date.now() - startedAt };
    }
    items.push(...response.items, { type: "user", text: "Answer by calling mark_step." });
  }
  return { route: null, error: "the step router answered without calling mark_step", usage, calls, ms: Date.now() - startedAt };
}

/**
 * A step call is given this long; then the title's words decide and the tool result goes out. Short: the
 * working model waits for this result (a call takes about a second).
 */
export const STEP_TIMEOUT_MS = 8_000;

/** One step asked of a model, never in the way: no budget left, no answer, a failure or the time limit is the words' answer, and says so. */
export async function routeStep(llm: LlmClient, ask: StepAsk, options: { cacheKey?: string; timeoutMs?: number } = {}): Promise<StepRoute> {
  const limit = llm.limit?.() ?? null;
  if (limit) return stepByRules(ask, `the step router was not asked (${limit}): the step's words decided`);
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), options.timeoutMs ?? STEP_TIMEOUT_MS);
  timer.unref?.();
  try {
    const answer = await askStep(llm, ask, { signal: abort.signal, ...(options.cacheKey ? { cacheKey: options.cacheKey } : {}) });
    if (!answer.route) return { ...stepByRules(ask, `the step router's answer was none (${answer.error}): the step's words decided`), model: llm.name, usage: answer.usage, calls: answer.calls, ms: answer.ms };
    return { ...answer.route, by: "model", model: llm.name, usage: answer.usage, calls: answer.calls, ms: answer.ms };
  } catch (error) {
    return { ...stepByRules(ask, `the step router could not be asked (${error instanceof Error ? error.message : String(error)}): the step's words decided`), model: llm.name };
  } finally {
    clearTimeout(timer);
  }
}

// ---- rt5: a held give-up ----

export const GIVE_UP_TOOL: ToolDefinition = {
  name: "judge_give_up",
  description: "Says whether the agent gives up over something that lies in the ground and is found by mining.",
  parameters: {
    type: "object",
    properties: {
      reason: { type: "string", description: "One short sentence: what the agent gives up over." },
      underground: { type: "boolean", description: "Whether what it lacks or could not find lies in the ground of the overworld and is found by mining." }
    },
    required: ["reason", "underground"],
    additionalProperties: false
  }
};

/** The instructions for a held give-up. Model-facing text; stepRouter.series.ts measures them. */
export const GIVE_UP_PROMPT = `An autonomous agent plays Minecraft (Java Edition, survival) like a player. It wants to end its task as given up, and it says why. You do not do the task and you do not decide whether it may give up. You say one thing about its reason, and answer by calling judge_give_up.

underground is true when what the agent gives up over lies in the ground of the overworld and is found by mining there: it found no iron or too little, no other ore, coal, gold, redstone or diamonds, no lava lake or obsidian; or it lacks tools, armour, buckets or a kit for want of them. Mining on at the right depth finds these, so the agent is then told to mine on.

underground is false for every other reason: a death or the danger of one, hunger, no wood, animals, sand or village near, a place or a structure not found on the surface, in the Nether or in the End, a fight it cannot win, time, tools of the game that keep failing, or a reason that names nothing it lacks. When the agent gives no reason of its own ("stopped calling tools"), decide by the plan step it is on: true when that step's work is to find or mine such things.

The agent's words and its plan step come in any language.

Examples (the step; what the agent says -> underground):
- "Prepare the Nether kit"; "Only found one iron ore and could not assemble the required Nether kit." -> true
- "Dig for iron"; "I can't find any iron here, just stone and coal." -> true
- "Cast a Nether portal"; "No lava lake within reach after 20 minutes of searching." -> true
- "Get food"; "No animals anywhere near and my food is at 2." -> false
- "Find a fortress"; "I searched 600 blocks of the Nether and found no fortress." -> false
- "Mine iron"; "stopped calling tools" -> true
- "Hunt endermen"; "stopped calling tools" -> false`;

/** The message for one give-up. */
export function giveUpMessage(ask: GiveUpAsk): string {
  return `The task: ${JSON.stringify(ask.goal)}
The plan step the agent is on: ${ask.step ? JSON.stringify(ask.step) : "none (it has no plan)"}
What the agent says as it gives up: ${JSON.stringify(ask.summary.replace(/\s+/g, " ").trim().slice(0, 600))}`;
}

/** A held give-up asked of a model, never in the way: no budget, no answer, a failure or the time limit is the words' answer, and says so. */
export async function judgeGiveUp(llm: LlmClient, ask: GiveUpAsk, options: { cacheKey?: string; timeoutMs?: number } = {}): Promise<GiveUpRuling> {
  const byWords = (why: string): GiveUpRuling => ({ underground: ask.fallback, by: "rules", why });
  const limit = llm.limit?.() ?? null;
  if (limit) return byWords(`the model was not asked (${limit}): the words decided`);
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), options.timeoutMs ?? STEP_TIMEOUT_MS);
  timer.unref?.();
  const startedAt = Date.now();
  try {
    const response = await llm.complete({ system: GIVE_UP_PROMPT, tools: [GIVE_UP_TOOL], items: [{ type: "user", text: giveUpMessage(ask) }], signal: abort.signal, ...(options.cacheKey ? { cacheKey: options.cacheKey } : {}) });
    const call = response.items.find((i): i is ToolCallItem => i.type === "tool_call" && i.name === GIVE_UP_TOOL.name);
    let args: unknown = null;
    try {
      args = call ? JSON.parse(call.arguments || "{}") : null;
    } catch {
      args = null;
    }
    const said = typeof args === "object" && args !== null ? (args as Record<string, unknown>) : null;
    if (!said || typeof said.underground !== "boolean") return { ...byWords("the model's answer was none: the words decided"), model: llm.name, usage: response.usage, ms: Date.now() - startedAt };
    return { underground: said.underground, by: "model", why: typeof said.reason === "string" ? said.reason.trim().slice(0, 300) : "", model: llm.name, usage: response.usage, ms: Date.now() - startedAt };
  } catch (error) {
    return { ...byWords(`the model could not be asked (${error instanceof Error ? error.message : String(error)}): the words decided`), model: llm.name };
  } finally {
    clearTimeout(timer);
  }
}

/** A step's title as a tool result and the digest quote it. */
export function stepTitle(title: string): string {
  const flat = title.replace(/\s+/g, " ").trim();
  return flat.length > 80 ? `${flat.slice(0, 79)}…` : flat;
}

/**
 * The line that ends the tool result which changed the step: the step's packs that are not in the
 * conversation yet, and how to read them. Null when there is none to read (nothing is said then:
 * most steps' results are as before, byte for byte). Model-facing text.
 */
export function stepLine(title: string, unread: readonly string[]): string | null {
  if (unread.length === 0) return null;
  const packs = unread.length === 1 ? `the knowledge pack "${unread[0]}" has` : `the knowledge packs ${unread.map((id) => `"${id}"`).join(", ")} have`;
  return `For the step you are on now ("${stepTitle(title)}") ${packs} the facts: read ${unread.length === 1 ? "it" : "each"} with recall and its name (recall("${unread[0]}")) before you work on the step.`;
}

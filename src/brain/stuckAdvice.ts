import { ACTING, LOOKING } from "./apiReference";
import type { LlmClient, LlmUsage, ToolDefinition } from "./llm/types";
import type { StuckFinding, StuckRound } from "./stuck";

/**
 * Stuck check, the second look (rounds stuck1 and stuck2; src/core/stuck.ts, src/brain/stuck.ts).
 *
 * When `askAt` calls of the last `window` failed the same way with nothing changed, one short call of the task's model is made beside the task: it gets the goal, the step, the last calls with what each
 * came to and the bot's situation, and nothing of the long conversation, which is where the working model is caught.
 * It answers with one of four verdicts and a piece of advice. Code does nothing with the verdict but pass it on: the
 * advice goes into the result of the working model's call, and the working model decides. "go_on" is said to nobody
 * (the check is then quiet about this kind of failure for two windows).
 *
 * The instructions and the note are model-facing text: a change is measured with a model
 * (`npx tsx src/brain/stuck.series.ts`; stuck2's run of it: 12 of 12 answers "other_way", none naming an mc function
 * that does not exist, about 2,500 input tokens and 2 to 9 s a call).
 *
 * stuck3: the instructions name every function of `mc` (the names of apiReference.ts, which the compiler holds to the
 * library) and say that the agent can do nothing else. Before, they named seven "and so on", and the second look
 * advised what no program can do: to drop items, at two of seven places, and once the working model wrote
 * `mc.drop(...)` after it (docs/phases/stuck2.md, the note's part).
 */
export type StuckVerdict = "go_on" | "other_way" | "ask_owner" | "leave_step";

export interface StuckAdvice {
  verdict: StuckVerdict;
  why: string;
  advice: string;
}

/** The second look has this long; no answer by then is no answer, and nothing is said. */
export const STUCK_ADVICE_MS = 45_000;

const names = (of: Record<string, string>): string => Object.keys(of).map((name) => `mc.${name}`).join(", ");

export const STUCK_SYSTEM = [
  "You take a second look at an autonomous agent that plays Minecraft (Java Edition, survival, no commands) for its owner.",
  "The agent works by calling tools; run_program runs a short JavaScript program against a library `mc` of game actions, and each call's result tells it what happened.",
  `The library's functions, all of them. Looking: ${names(LOOKING)}. Acting: ${names(ACTING)}.`,
  "Code noticed that several of its last calls failed in the same way while nothing changed: the bot stayed where it was and its inventory stayed the same. You get the goal, the plan's step, the last calls with their results, and the bot's situation now.",
  "Decide what the agent should do next and answer with exactly one call of `advise`:",
  '- "go_on": the repeats are part of work that is getting somewhere or will with more of the same (a long dig that needs a longer time limit, a wait for something that is on its way). Say so only when the results show it.',
  '- "other_way": the same action will keep failing; name another way to the same end, concrete enough to act on (what to change first, which action instead, where to go), from what the results and the situation say. This is the usual answer.',
  '- "ask_owner": only the owner can settle it (the task is unclear or cannot be done as asked, something is missing that the agent cannot get). Only when you are told the agent has an owner it can ask.',
  '- "leave_step": this step cannot be done now and the goal has other work that does not need it; the agent should note that in its plan and go on with the rest.',
  "Never advise anything a survival player could not do (no commands, no creative mode), and nothing that none of the library's functions does: the agent has no other hands (it cannot drop an item on the ground, for one). Do not tell the agent to give the whole task up: it decides that itself. Keep the advice to three sentences at most."
].join("\n");

export function adviseTool(canAsk: boolean): ToolDefinition {
  const verdicts: StuckVerdict[] = canAsk ? ["go_on", "other_way", "ask_owner", "leave_step"] : ["go_on", "other_way", "leave_step"];
  return {
    name: "advise",
    description: "Your verdict on the agent's repeated failures and what it should do next.",
    parameters: {
      type: "object",
      properties: {
        verdict: { type: "string", enum: verdicts, description: "What the agent should do next." },
        why: { type: "string", description: "One sentence: what in the results shows it." },
        advice: { type: "string", description: 'What the agent should do, said to the agent, three sentences at most. For "ask_owner" the question to put to the owner. Empty for "go_on".' }
      },
      required: ["verdict", "why", "advice"],
      additionalProperties: false
    }
  };
}

export interface StuckAsk {
  goal: string;
  /** The plan's current step in words, or null when the plan has none. */
  step: string | null;
  finding: StuckFinding;
  /** The observation now, as the working model reads it. */
  situation: string;
  /** Whether the agent has an owner it can ask in chat. */
  canAsk: boolean;
}

function roundLine(round: StuckRound, index: number, same: boolean): string {
  return `${index + 1}. ${round.action}\n   -> ${round.words}${same ? "   [this kind of failure, nothing changed]" : ""}`;
}

/** The second look's one message. */
export function stuckMessage(ask: StuckAsk): string {
  const { finding } = ask;
  return [
    `Goal: ${ask.goal}`,
    `Step: ${ask.step ?? "none named"}`,
    ask.canAsk ? "The agent has an owner in the game it can ask in chat." : "The agent has nobody it can ask.",
    "",
    `Its last ${finding.rounds.length} calls, oldest first (${finding.count} of them failed the same way with nothing changed):`,
    ...finding.rounds.map((r, i) => roundLine(r, i, finding.same.includes(r))),
    "",
    "The bot now:",
    ask.situation
  ].join("\n");
}

export function parseAdvice(args: string, canAsk: boolean): StuckAdvice | null {
  try {
    const v = JSON.parse(args) as Record<string, unknown>;
    const verdict = typeof v.verdict === "string" ? v.verdict : "";
    if (verdict !== "go_on" && verdict !== "other_way" && verdict !== "ask_owner" && verdict !== "leave_step") return null;
    const why = typeof v.why === "string" ? v.why.trim() : "";
    const advice = typeof v.advice === "string" ? v.advice.trim() : "";
    // Nobody to ask: the advice stands as another way.
    if (verdict === "ask_owner" && !canAsk) return { verdict: "other_way", why, advice };
    if (verdict !== "go_on" && !advice) return null;
    return { verdict, why, advice };
  } catch {
    return null;
  }
}

/**
 * What the working model reads of the second look, at the end of its call's result; null for "go on". It names where
 * the words come from: a second call of the model that code asked for, no player and no owner.
 */
export function adviceNote(finding: StuckFinding, advice: StuckAdvice): string | null {
  if (advice.verdict === "go_on") return null;
  const head = `A second look, asked for by code (one separate call of the model, shown only your last ${finding.rounds.length} calls; not your owner): ${finding.count} of them ended the same way (${finding.same[finding.same.length - 1].words}) with nothing changed.`;
  if (advice.verdict === "other_way") return `${head} Its advice, another way: ${advice.advice}`;
  if (advice.verdict === "ask_owner") return `${head} Its advice, ask your owner before you go on (say): ${advice.advice}`;
  return `${head} Its advice, leave this step for now: ${advice.advice} Write into the plan (update_plan) why the step waits, and go on with what the goal needs besides it.`;
}

export interface StuckAdviceOutcome {
  advice: StuckAdvice | null;
  ms: number;
  usage?: LlmUsage;
  error?: string;
}

/** The second look: one call, with a time limit. Never throws: a call that fails is an outcome with no advice. */
export async function askStuckAdvice(llm: LlmClient, ask: StuckAsk, signal: AbortSignal, now: () => number = Date.now): Promise<StuckAdviceOutcome> {
  const started = now();
  try {
    const response = await llm.complete({
      system: STUCK_SYSTEM,
      tools: [adviseTool(ask.canAsk)],
      items: [{ type: "user", text: stuckMessage(ask) }],
      signal: AbortSignal.any([signal, AbortSignal.timeout(STUCK_ADVICE_MS)])
    });
    const call = response.items.find((i) => i.type === "tool_call" && i.name === "advise");
    const advice = call && call.type === "tool_call" ? parseAdvice(call.arguments, ask.canAsk) : null;
    return { advice, ms: now() - started, usage: response.usage, ...(advice ? {} : { error: "no advise call that can be read" }) };
  } catch (error) {
    return { advice: null, ms: now() - started, error: (error instanceof Error ? error.message : String(error)).slice(0, 300) };
  }
}

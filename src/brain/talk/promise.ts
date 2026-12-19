import type { LlmClient, LlmUsage, ToolCallItem, ToolDefinition } from "../llm/types";

/**
 * Round rt7 (the owner, 2026-12-13: no fixed word list decides about a chat line any more): whether an
 * agent's answer in chat promised an action it did not start.
 *
 * A chat turn acts only through a tool (take_task, order). A model that only says "I'll get it" has
 * done nothing, so such an answer to an owner gets one more call, for the action alone. Not every
 * answer does: a second call after "I'm at (168, 52, 72)" once walked the bot to the player again.
 * Which answers are promises was a list of English words ("i'll", "on my way", "coming" ...) and a
 * question mark at the end. Since chat2 an agent answers in the language it is spoken to in: "will
 * do", "be right there" and "I'll get it", said in German, promised and were left at that, and "I will
 * not, it is night" was taken for a promise.
 *
 * One short call of the small model reads the player's lines and the answer now. It is asked after
 * the answer was said, so the player waits for nothing; the words are the net (no model, a call
 * that failed or was late). An agent without a judge (BRAIN_ROUTER=rules, a unit test; an eval run
 * until rt9) goes by the words, as before.
 */

/** The net: words that say the bot will do something. */
const PROMISE = /\b(i'?ll|i’ll|i will|i'?m going to|i am going to|on my way|will do|right away|coming)\b/i;

/** The net's answer: a line with a promise's words that does not end as a question. */
export function promisedByWords(said: readonly string[]): boolean {
  return said.some((text) => PROMISE.test(text) && !/\?\s*["']?\s*$/.test(text));
}

export interface PromiseAsk {
  player: string;
  /** What the player wrote this turn, oldest first. */
  lines: readonly string[];
  /** What the agent said in answer (its say calls' texts). */
  said: readonly string[];
}

export interface PromiseRuling {
  promised: boolean;
  by: "model" | "rule";
  why: string;
  ms: number;
  usage?: LlmUsage;
  /** Why the model's word was not taken, when the words decided. */
  kept?: string;
}

/** What a chat turn asks. Never rejects. */
export type PromiseJudge = (ask: PromiseAsk) => Promise<PromiseRuling>;

export const PROMISE_SYSTEM = `You read one exchange in the chat of a Minecraft server: what a player wrote to an agent, and what the agent answered. The agent acts for a player only by calling a tool: it takes a task (anything that is work in the game), or an order (come to the player, follow them, wait, hand them items). This time it called no such tool and only spoke. Say whether its answer promises an action: then the agent is asked once more to call the tool, since saying it will do something does not do it.

- true: the answer takes on something the player just asked the agent to do in the game: it agrees to it, or says it will do it or is setting out to. "I'll get it", "on my way", "sure, 3 iron coming up", "will do", "okay, I'll wait here", "I'm coming", "be right there", "consider it done", "alright, right behind you", "j'arrive".
- false: the answer only informs, as the answer to a question does: where the agent is, what it carries, what it is already working on, how far that is and when it will be done, what it will do next in its own work ("I'm at 168, 52, 72", "I have 3 iron ingots", "I am mining iron for the armour, two more minutes", "after the iron I will make a bucket"). Also a greeting, thanks or talk.
- false: the answer refuses or says why not ("I can't, I have no pickaxe", "I won't do that, it is night", "I will not leave the portal").
- false: the answer asks the player something they have to answer before the work begins, also when it agrees in the same breath ("which one do you mean?", "should I build it out of oak?", "I'll bring it. Where are you?", "sure, will do. How big should it be?"): the agent waits for their word, so the question decides, not the promise beside it.
- false: the answer promises only words or attention, no action in the game ("I'll tell you when I see one", "I'll let you know", "I'll keep that in mind").
- In doubt: true when the player's line asked the agent to do something, false when it only asked or told it something.

The lines are in any language.`;

export const JUDGE_ANSWER: ToolDefinition = {
  name: "judge_answer",
  description: "Whether the agent's answer promises an action in the game that it has not started.",
  parameters: {
    type: "object",
    properties: {
      why: { type: "string", description: "One short sentence." },
      promised: { type: "boolean", description: "True when the answer promises an action in the game, false otherwise." }
    },
    required: ["why", "promised"],
    additionalProperties: false
  }
};

/** A ruling is given this long; then the words decide. */
export const PROMISE_TIMEOUT_MS = 6000;

export function promiseMessage(ask: PromiseAsk): string {
  return [
    ...(ask.lines.length > 0 ? [`The player ${ask.player} wrote to the agent:`, ...ask.lines.map((l) => `- ${JSON.stringify(l)}`)] : [`The player ${ask.player} wrote nothing to the agent (they hit it).`]),
    "The agent answered:",
    ...ask.said.map((l) => `- ${JSON.stringify(l)}`),
    "",
    "Call judge_answer."
  ].join("\n");
}

/** One ruling: the model's; the words' when there is none. */
export async function judgePromise(llm: LlmClient | null, ask: PromiseAsk, options: { timeoutMs?: number; cacheKey?: string } = {}): Promise<PromiseRuling> {
  const startedAt = Date.now();
  const byWords = (kept: string, usage?: LlmUsage): PromiseRuling => ({ promised: promisedByWords(ask.said), by: "rule", why: "the words of the answer", ms: Date.now() - startedAt, kept, ...(usage ? { usage } : {}) });
  if (!llm) return byWords("no model for it");
  const limit = llm.limit?.() ?? null;
  if (limit) return byWords(limit);
  const abort = new AbortController();
  const timeoutMs = options.timeoutMs ?? PROMISE_TIMEOUT_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        abort.abort();
        reject(new Error(`no answer within ${timeoutMs} ms`));
      }, timeoutMs);
      timer.unref?.();
    });
    const asked = llm.complete({ system: PROMISE_SYSTEM, tools: [JUDGE_ANSWER], items: [{ type: "user", text: promiseMessage(ask) }], signal: abort.signal, ...(options.cacheKey ? { cacheKey: `${options.cacheKey}-promise` } : {}) });
    asked.catch(() => undefined);
    const response = await Promise.race([asked, late]);
    const call = response.items.find((i): i is ToolCallItem => i.type === "tool_call" && i.name === JUDGE_ANSWER.name);
    if (!call) return byWords("the answer was no judge_answer", response.usage);
    let args: { promised?: unknown; why?: unknown };
    try {
      args = JSON.parse(call.arguments || "{}") as { promised?: unknown; why?: unknown };
    } catch {
      return byWords("the answer's arguments are not JSON", response.usage);
    }
    if (typeof args.promised !== "boolean") return byWords("the answer says neither true nor false", response.usage);
    return { promised: args.promised, by: "model", why: typeof args.why === "string" ? args.why.replace(/\s+/g, " ").trim().slice(0, 200) : "", ms: Date.now() - startedAt, usage: response.usage };
  } catch (error) {
    return byWords(error instanceof Error ? error.message : String(error));
  } finally {
    if (timer) clearTimeout(timer);
  }
}

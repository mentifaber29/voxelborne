import type { LlmClient, LlmUsage, ToolCallItem, ToolDefinition } from "../llm/types";

/**
 * Round rt6 (the owner, 2026-12-13: no fixed word list decides about a chat line any more): whether a
 * public line that names no agent is spoken to the agents of a team.
 *
 * A team (several agents with one board: `--bot` twice, or agent processes beside each other, ag2)
 * answers such a line once, through its leader. Which lines those are was a list of English words
 * (TEAM_WORDS: "team", "everyone", "one of you" ...): "everyone come here", "you two, stop" and
 * "which of you has iron?", said in German, were nobody's, and "everyone on this server is asleep" was the team's.
 * One short call of the small model says it now, once for a line and for every agent of the
 * process that asks about it; the words are the net (no model, a call that failed or was late).
 *
 * The ear asks only where the answer changes something (ChatDesk.take): the team's leader for a
 * line it would not hear anyway (while one person plays with the agents every line of theirs is
 * heard, 12c: there the working model reads the line and decides), and a member that is in a talk
 * with the line's writer (the line is the team's, or a reply to that member). The question has no
 * talk in it, so its answer is the same for whoever asks. An agent without a ruler (BRAIN_ROUTER=rules,
 * a unit test; an eval run until rt9) goes by the words, as before.
 */

/** The net: words that speak to the whole team rather than to one of its agents. */
export const TEAM_WORDS = /\b(team|everyone|everybody|all of you|both of you|you two|you all|y'all|one of you|any of you|whoever)\b/i;

export function teamByWords(text: string): boolean {
  return TEAM_WORDS.test(text);
}

export interface TeamAsk {
  from: string;
  text: string;
  /** The agents of the team, the one that asks among them. */
  agents: readonly string[];
  /** The other players on the server now: neither the writer nor an agent. */
  players: readonly string[];
}

export interface TeamRuling {
  team: boolean;
  by: "model" | "rule";
  why: string;
  ms: number;
  usage?: LlmUsage;
  /** Why the model's word was not taken, when the words decided. */
  kept?: string;
  /** Another agent of the process asked first: this is its answer (the call and its usage are in that agent's record). */
  shared?: boolean;
}

/** What an agent's ear asks. Never rejects: a ruling that cannot be had is the words'. */
export interface TeamRuler {
  rule(ask: TeamAsk): Promise<TeamRuling>;
}

export const TEAM_SYSTEM = `You decide whether a line in the chat of a Minecraft server is spoken to a team of agents. A player wrote it in public chat. On the server play several agents as one team, and the line has none of their names in it. A line that is spoken to the team is answered by one of them for all; any other line is left alone. Say which this one is.

- true: the line speaks to the agents as a group, to whichever of them can help, or to everyone on the server and so to them too: it asks them something, tells them to do something, greets them. "everyone come to me", "team, stop", "all of you, come here", "you two, stop digging", "which of you has iron?", "can one of you bring me a pickaxe?", "hi all", "guys, what are you doing?", "whoever is free: I need 20 logs".
- false: the line speaks to a player who is not one of the agents ("Bob, come here"), or it is a remark to nobody ("nice sunset", "lol", "brb", "I hate creepers", "so much iron down here").
- false: the line speaks to one single hearer without saying who ("come here", "what are you doing?", "ok, then bring it", "get over here", "thanks, buddy"). Such a line goes on with a talk the player has with one agent, and that agent knows it is meant.
- A group spoken to with no name ("you two", "both of you", "you all", "guys") is the agents when they are the group there is: count them and the other players you are told. Two agents and one other player: "both of you" is the two agents.
- A word like "everyone", "all" or "team" that is about something else does not make the line the team's: "everyone on this server is asleep", "I lost all of my iron", "my old team played on another server".
- In doubt, false.

The line is in any language.`;

export const SAY_TEAM: ToolDefinition = {
  name: "say_team",
  description: "Whether the line is spoken to the team of agents.",
  parameters: {
    type: "object",
    properties: {
      why: { type: "string", description: "One short sentence." },
      team: { type: "boolean", description: "True when the line is spoken to the agents as a group or to everyone, false otherwise." }
    },
    required: ["why", "team"],
    additionalProperties: false
  }
};

/** A ruling is given this long; then the words decide. */
export const TEAM_TIMEOUT_MS = 6000;
/** The agents of a process hear the same line within moments: one ruling for them all. */
const SAME_LINE_MS = 15_000;

export function teamMessage(ask: TeamAsk): string {
  return [
    `The line, written by the player ${ask.from}: ${JSON.stringify(ask.text)}`,
    `The agents of the team: ${ask.agents.join(", ")}.`,
    ask.players.length > 0 ? `Other players on the server now: ${ask.players.join(", ")}.` : "No other player is on the server now.",
    "",
    "Call say_team."
  ].join("\n");
}

/** One ruling: the model's; the words' when there is none. */
export async function askTeam(llm: LlmClient | null, ask: TeamAsk, options: { timeoutMs?: number; cacheKey?: string } = {}): Promise<TeamRuling> {
  const startedAt = Date.now();
  const byWords = (kept: string, usage?: LlmUsage): TeamRuling => ({ team: teamByWords(ask.text), by: "rule", why: "the words of the line", ms: Date.now() - startedAt, kept, ...(usage ? { usage } : {}) });
  if (!llm) return byWords("no model for it");
  const limit = llm.limit?.() ?? null;
  if (limit) return byWords(limit);
  const abort = new AbortController();
  const timeoutMs = options.timeoutMs ?? TEAM_TIMEOUT_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // Raced as well as aborted: a client that does not hear the signal must not hold the line back (as the addressee's call).
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        abort.abort();
        reject(new Error(`no answer within ${timeoutMs} ms`));
      }, timeoutMs);
      timer.unref?.();
    });
    const asked = llm.complete({ system: TEAM_SYSTEM, tools: [SAY_TEAM], items: [{ type: "user", text: teamMessage(ask) }], signal: abort.signal, ...(options.cacheKey ? { cacheKey: `${options.cacheKey}-team-line` } : {}) });
    asked.catch(() => undefined);
    const response = await Promise.race([asked, late]);
    const call = response.items.find((i): i is ToolCallItem => i.type === "tool_call" && i.name === SAY_TEAM.name);
    if (!call) return byWords("the answer was no say_team", response.usage);
    let args: { team?: unknown; why?: unknown };
    try {
      args = JSON.parse(call.arguments || "{}") as { team?: unknown; why?: unknown };
    } catch {
      return byWords("the answer's arguments are not JSON", response.usage);
    }
    if (typeof args.team !== "boolean") return byWords("the answer says neither true nor false", response.usage);
    return { team: args.team, by: "model", why: typeof args.why === "string" ? args.why.replace(/\s+/g, " ").trim().slice(0, 200) : "", ms: Date.now() - startedAt, usage: response.usage };
  } catch (error) {
    return byWords(error instanceof Error ? error.message : String(error));
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** The rulings of this process, by writer and line: every agent that asks within moments gets the first one's. */
const asked = new Map<string, { at: number; ruling: Promise<TeamRuling> }>();

/**
 * The ruling on a line, asked once for the agents of this process: a leader and a member that both ask must not get
 * two answers (two calls can differ, and then both or neither would take the line).
 */
export function ruleTeam(llm: LlmClient | null, ask: TeamAsk, options: { timeoutMs?: number; cacheKey?: string; now?: number } = {}): Promise<TeamRuling> {
  const now = options.now ?? Date.now();
  for (const [k, entry] of asked) if (now - entry.at > SAME_LINE_MS) asked.delete(k);
  const key = `${ask.from.toLowerCase()}\n${ask.text}`;
  const known = asked.get(key);
  if (known) return known.ruling.then(({ usage: _u, ...r }) => ({ ...r, shared: true }));
  const ruling = askTeam(llm, ask, options);
  asked.set(key, { at: now, ruling });
  return ruling;
}

/** Tests: no ruling of a line before. */
export function forgetTeamRulings(): void {
  asked.clear();
}

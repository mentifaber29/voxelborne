import type { LlmClient, LlmUsage, ToolCallItem, ToolDefinition } from "../llm/types";
import type { TraceFn } from "../loop";

/**
 * Round chat4 (the owner, 2026-12-08): for whom an owner's line is that names a sub-agent.
 *
 * With every player an owner (own1) a sub-agent answers a line with its name in it, and its root
 * hears every line of the owner besides: "what is leo still doing" was answered by Leo and by Dieter,
 * and the line cut Leo's running program whatever it was about. Two lines with the same name mean
 * two things: "give leo your pickaxe" is for the root, "leo bring me a pickaxe" for Leo.
 * No word list tells them apart ("where is leo" and "bring me a pickaxe, leo" end alike), so
 * one short call of the small model does, once for a line, and only the agents it names get the
 * line: the others never see it, and no program of theirs is cut.
 *
 * One ruling per line for the whole team: the hive of the main process asks (Addressees), its own
 * agents read the answer there, and an agent in a worker process asks over the channel. A line that
 * names no sub-agent is not ruled on: everything is as before for it.
 *
 * But for the line after: a line with no agent's name in it, from a player whose line before was
 * ruled a sub-agent's, within two minutes. To that sub-agent it is a reply in its conversation and
 * to the root a line it hears anyway ("leo where are you", then "ok come here": both came). It is ruled
 * on too, with the line before told: the same agent's when it goes on with that talk, else the
 * leader's.
 */

/** An agent a line can be for, as the model is told. */
export interface AddresseeAgent {
  name: string;
  /** Who started it; null for a root (the one the owner's tasks go to). */
  parent: string | null;
  /** The task it works on, in its goal's words; null when it waits. */
  doing: string | null;
}

export interface Ruling {
  /** The agents the line is for, of the ones it could be for. */
  for: string[];
  by: "model" | "rule";
  why: string;
}

/** What an agent's ear asks: whether a line is ruled on at all, and for whom it is. */
export interface AddresseeRuler {
  /**
   * Whether the line waits for `rule`: it names a sub-agent that is in the game, or it names no agent
   * and its writer's line before was ruled a sub-agent's a moment ago.
   */
  concerns(line: { from: string; text: string }): boolean;
  /**
   * Whether that agent is a sub-agent of the team. An owner's line with no name in it is a sub-agent's
   * only by a ruling, never as a reply in its own talk: without one it is its leader's, who hears it anyway.
   */
  subAgent(name: string): boolean;
  /** The agents the line is for. Never rejects: a ruling that cannot be had is the rule's (ruleByWords). */
  rule(line: { from: string; text: string }): Promise<readonly string[]>;
}

export const ADDRESSEE_SYSTEM = `You decide for whom a line in the chat of a Minecraft server is meant. A player wrote it. On the server play agents: a leader, to whom the player gives tasks, and the leader's sub-agents, each doing a part of the leader's task. Every agent reads the chat, and the line has an agent's name in it. Only the agents you name get the line; the others never see it. Call say_addressee once.

- A line that speaks TO an agent is for that agent: it asks it something, tells it to do something, greets it. "leo bring me a pickaxe", "leo, are you still in the cave?", "fetch me some torches, leo", "what are you up to, sara".
- A line that tells someone to do something WITH or FOR a named agent is not for that agent but for the one who is to do it. When the line names nobody else, that is the leader: "hand leo your sword", "tell sara to wait at the portal", "send leo to the farm", "go and fetch emma".
- A question about a named agent's own state with nobody else spoken to (where it is, what it does, how far it is: "where did emma go", "what is leo busy with", "how is sara doing") is for that agent: it knows best and answers itself.
- A line that speaks to several agents is for each of them: "emma and leo, wait for me".
- A line about what the whole work needs, with a name only in passing, is for the leader, also when it asks the group how far it is and then after one of them: "are you all almost done, or does sara still need a while?".
- A line with no name in it, when you are told the player's line before and for whom that was: when it goes on with that talk (an answer to what the agent said, a further question to it, "ok, then come here", "and how many do you have") it is for the same agent; when it begins something else (a new task, a question about the whole work) it is for the leader.
- In doubt, the leader alone.

The line is in any language; the names are written as players write them, in any case, sometimes with a typo.`;

export const SAY_ADDRESSEE: ToolDefinition = {
  name: "say_addressee",
  description: "For whom the line is.",
  parameters: {
    type: "object",
    properties: {
      for: { type: "array", items: { type: "string" }, description: "The names of the agents the line is for, as written in the list you were given. At least one." },
      why: { type: "string", description: "One short sentence." }
    },
    required: ["for", "why"],
    additionalProperties: false
  }
};

/** A ruling is given this long; then the rule decides (ruleByWords). */
export const ADDRESSEE_TIMEOUT_MS = 6000;
/** A line with no name in it goes on with the talk before for this long (the desk's own time for a reply). */
export const FOLLOW_UP_MS = 120_000;

/** The line before, when the one asked about names nobody: for whom it was. */
export interface LineBefore {
  for: string[];
  text: string;
}
/** Every agent of the team hears the same line within moments: one ruling for them all. */
const SAME_LINE_MS = 15_000;

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

function namePattern(name: string): RegExp {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\w])${escaped}([^\\w]|$)`, "i");
}

/** The names of `names` that the line has in it. */
export function namedIn(text: string, names: readonly string[]): string[] {
  return names.filter((name) => namePattern(name).test(text));
}

/** The root an agent belongs to: its parent's parent, up to the one that has none. */
export function leaderOf(name: string, agents: readonly AddresseeAgent[]): string {
  let at = name;
  for (let i = 0; i < 8; i += 1) {
    const parent = agents.find((a) => same(a.name, at))?.parent;
    if (!parent) return agents.find((a) => same(a.name, at))?.name ?? at;
    at = parent;
  }
  return at;
}

/**
 * The agents a line can be for: the ones it names and the leaders of the sub-agents among them. A
 * line that names nobody after one that was a sub-agent's (`before`): that line's agents and their leaders.
 */
export function candidates(text: string, agents: readonly AddresseeAgent[], before?: LineBefore): AddresseeAgent[] {
  const inLine = namedIn(text, agents.map((a) => a.name));
  const named = inLine.length > 0 || !before ? inLine : agents.filter((a) => before.for.some((n) => same(n, a.name))).map((a) => a.name);
  const names = new Set<string>(named.map((n) => n.toLowerCase()));
  for (const n of named) names.add(leaderOf(n, agents).toLowerCase());
  return agents.filter((a) => names.has(a.name.toLowerCase()));
}

/**
 * Without the model (it failed, was late, or gave no name of the list): a name the line begins or
 * ends with speaks to that agent ("leo bring ...", "..., leo"); a name inside it is spoken about,
 * and the line is the leader's. Not right for every line; it is the net, not the way.
 */
export function ruleByWords(text: string, agents: readonly AddresseeAgent[], before?: LineBefore): Ruling {
  if (before && namedIn(text, agents.map((a) => a.name)).length === 0) {
    // As the ear had it before chat4: a line after a talk is a reply in it.
    const still = agents.filter((a) => before.for.some((n) => same(n, a.name))).map((a) => a.name);
    return { for: still, by: "rule", why: "no name in the line: it goes on with the talk before" };
  }
  const could = candidates(text, agents);
  const words = text
    .toLowerCase()
    .split(/[^\p{L}\p{N}_]+/u)
    .filter(Boolean);
  const greeting = new Set(["hey", "hi", "hello", "yo", "ok", "okay"]);
  while (words.length > 1 && greeting.has(words[0])) words.shift();
  const spokenTo = could.filter((a) => words[0] === a.name.toLowerCase() || words[words.length - 1] === a.name.toLowerCase());
  if (spokenTo.length > 0) return { for: spokenTo.map((a) => a.name), by: "rule", why: "the line begins or ends with the name" };
  const named = namedIn(text, could.map((a) => a.name));
  const leaders = [...new Set(named.map((n) => leaderOf(n, agents)))];
  return { for: leaders, by: "rule", why: "the name stands inside the line: the leader's" };
}

/** The message of one ruling: the line and the agents it can be for. */
export function addresseeMessage(from: string, text: string, could: readonly AddresseeAgent[], before?: LineBefore): string {
  const earlier = before ? [`The line names no agent. ${from}'s line before it, a moment ago, was for ${before.for.join(" and ")}: ${JSON.stringify(before.text)}`] : [];
  const lines = could.map((a) => `- ${a.name}: ${a.parent ? `a sub-agent of ${a.parent}` : "the leader"}; ${a.doing ? `working on: ${JSON.stringify(a.doing.slice(0, 200))}` : "waiting for a task"}`);
  return [`The line, written by the player ${from}: ${JSON.stringify(text)}`, ...earlier, "The agents it can be for:", ...lines, "", "Call say_addressee."].join("\n");
}

export interface AskedRuling extends Ruling {
  usage?: LlmUsage;
  ms: number;
  /** Why the model's word was not taken, when the rule decided. */
  kept?: string;
}

/** One ruling: the model's, held to the agents the line can be for; the rule's when there is none. */
export async function askAddressee(llm: LlmClient | null, from: string, text: string, agents: readonly AddresseeAgent[], options: { timeoutMs?: number; cacheKey?: string; before?: LineBefore } = {}): Promise<AskedRuling> {
  const startedAt = Date.now();
  const could = candidates(text, agents, options.before);
  const byRule = (kept: string, usage?: LlmUsage): AskedRuling => ({ ...ruleByWords(text, agents, options.before), ms: Date.now() - startedAt, kept, ...(usage ? { usage } : {}) });
  if (!llm) return byRule("no model for it");
  const limit = llm.limit?.() ?? null;
  if (limit) return byRule(limit);
  const abort = new AbortController();
  const timeoutMs = options.timeoutMs ?? ADDRESSEE_TIMEOUT_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // Raced as well as aborted: a client that does not hear the signal must not hold the line back (as the voice's call).
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        abort.abort();
        reject(new Error(`no answer within ${timeoutMs} ms`));
      }, timeoutMs);
      timer.unref?.();
    });
    const asked = llm.complete({ system: ADDRESSEE_SYSTEM, tools: [SAY_ADDRESSEE], items: [{ type: "user", text: addresseeMessage(from, text, could, options.before) }], signal: abort.signal, ...(options.cacheKey ? { cacheKey: `${options.cacheKey}-addressee` } : {}) });
    asked.catch(() => undefined);
    const response = await Promise.race([asked, late]);
    const call = response.items.find((i): i is ToolCallItem => i.type === "tool_call" && i.name === SAY_ADDRESSEE.name);
    if (!call) return byRule("the answer was no say_addressee", response.usage);
    let args: { for?: unknown; why?: unknown };
    try {
      args = JSON.parse(call.arguments || "{}") as { for?: unknown; why?: unknown };
    } catch {
      return byRule("the answer's arguments are not JSON", response.usage);
    }
    const said = Array.isArray(args.for) ? args.for.filter((n): n is string => typeof n === "string") : [];
    const named = could.filter((a) => said.some((n) => same(n.trim(), a.name))).map((a) => a.name);
    if (named.length === 0) return byRule(`none of its names is an agent the line can be for (${said.join(", ") || "none given"})`, response.usage);
    return { for: named, by: "model", why: typeof args.why === "string" ? args.why.slice(0, 200) : "", usage: response.usage, ms: Date.now() - startedAt };
  } catch (error) {
    return byRule(error instanceof Error ? error.message : String(error));
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface AddresseesOptions {
  /** The small model that rules; null: the rule alone. */
  llm: () => LlmClient | null;
  /** The team's agents in the game now, roots and sub-agents. */
  agents: () => AddresseeAgent[];
  trace: TraceFn;
  timeoutMs?: number;
  cacheKey?: string;
}

/** The team's one place for rulings: every agent that heard a line gets the same answer, asked for once. */
export class Addressees implements AddresseeRuler {
  private readonly asked = new Map<string, { at: number; ruling: Promise<AskedRuling> }>();
  /** By player: their latest line that was ruled a sub-agent's, for the line after it. */
  private readonly talks = new Map<string, LineBefore & { at: number }>();

  constructor(private readonly options: AddresseesOptions) {}

  concerns(line: { from: string; text: string }, now = Date.now()): boolean {
    const agents = this.options.agents();
    if (namedIn(line.text, agents.filter((a) => a.parent !== null).map((a) => a.name)).length > 0) return true;
    return namedIn(line.text, agents.map((a) => a.name)).length === 0 && this.before(line.from, agents, now) !== undefined;
  }

  subAgent(name: string): boolean {
    return this.options.agents().some((a) => same(a.name, name) && a.parent !== null);
  }

  /** The players whose line before was a sub-agent's, a moment ago (a worker process is told them: its agents' ears ask then). */
  talking(now = Date.now()): string[] {
    const agents = this.options.agents();
    return [...this.talks.keys()].filter((player) => this.before(player, agents, now) !== undefined);
  }

  async rule(line: { from: string; text: string }): Promise<readonly string[]> {
    return (await this.ruling(line)).for;
  }

  /** The ruling with how it came about (the trace's record; tests). */
  ruling(line: { from: string; text: string }, now = Date.now()): Promise<AskedRuling> {
    const key = `${line.from.toLowerCase()}\n${line.text}`;
    for (const [k, entry] of this.asked) if (now - entry.at > SAME_LINE_MS) this.asked.delete(k);
    const known = this.asked.get(key);
    if (known) return known.ruling;
    const agents = this.options.agents();
    const names = namedIn(line.text, agents.map((a) => a.name)).length > 0;
    const before = names ? undefined : this.before(line.from, agents, now);
    const ruling = askAddressee(this.options.llm(), line.from, line.text, agents, {
      ...(this.options.timeoutMs !== undefined ? { timeoutMs: this.options.timeoutMs } : {}),
      ...(this.options.cacheKey ? { cacheKey: this.options.cacheKey } : {}),
      ...(before ? { before } : {})
    }).then((r) => {
      // The talk goes on while the lines are a sub-agent's; one for the leader ends it (its lines are as before again).
      const subs = r.for.filter((n) => agents.some((a) => same(a.name, n) && a.parent !== null));
      if (subs.length > 0) this.talks.set(line.from.toLowerCase(), { for: [...r.for], text: line.text, at: Date.now() });
      else this.talks.delete(line.from.toLowerCase());
      this.options.trace("talk_addressee", {
        from: line.from,
        text: line.text,
        could: candidates(line.text, agents, before).map((a) => a.name),
        for: r.for,
        by: r.by,
        why: r.why,
        ms: r.ms,
        ...(before ? { before: before.text } : {}),
        ...(r.kept ? { kept: r.kept } : {}),
        ...(r.usage ? { usage: r.usage } : {})
      });
      return r;
    });
    this.asked.set(key, { at: now, ruling });
    return ruling;
  }

  /** The player's line before, when it was a sub-agent's that is still in the game, a moment ago. */
  private before(player: string, agents: readonly AddresseeAgent[], now: number): LineBefore | undefined {
    const talk = this.talks.get(player.toLowerCase());
    if (!talk || now - talk.at > FOLLOW_UP_MS) return undefined;
    const still = talk.for.filter((n) => agents.some((a) => same(a.name, n)));
    if (!still.some((n) => agents.some((a) => same(a.name, n) && a.parent !== null))) return undefined;
    return { for: still, text: talk.text };
  }
}

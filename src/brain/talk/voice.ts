import type { LlmClient, ToolCallItem, ToolDefinition } from "../llm/types";
import type { BrainUsage, TraceFn } from "../loop";
import { PROFILE_HEAD } from "../memory/digest";
import { cleanLine } from "./chatLine";

/**
 * The agent's voice in chat (chat2, the owner's word of 2026-12-07): every line the agent says is
 * said as the person its profile makes it, in the language it was spoken to in. Three kinds of
 * line go out, and each gets the voice where it is written:
 *
 * - an answer of a chat turn (talker.ts): the profile and the language rule go into the turn's
 *   message (talkVoice), since a chat turn has no memory digest of its own;
 * - a status line (chatLine.ts): the field's description asks for the profile's way of writing;
 * - a line the agent's code writes (an ack, a report, a failure; talker.ts, agent.ts): no model
 *   wrote it, so one short model call of its own puts it into the voice (Voice.phrase), with the
 *   code's line as what it tells and the player's own words for the language.
 *
 * All of it only for an agent with a profile: without one (an eval run, where the process's
 * personality is off) every text is as before chat2, word for word, and no call is made.
 *
 * A code line for another agent (a teammate, a sub-agent's parent) is never put into the voice:
 * agents read each other's code lines by their fixed words (CODE_LINE in desk.ts), in every
 * process of a team, and a person never reads those whispers.
 */

/** A chat turn's part about who the agent is and how it writes to `player`; "" without a profile. */
export function talkVoice(profile: string, player: string): string {
  if (!profile) return "";
  return `${PROFILE_HEAD}\n${profile}\nWhat you say to ${player} is in this voice (its tone and style) and in the language ${player} wrote to you in, whatever language your profile and these instructions are written in. The voice changes how you say a thing, never what is true or what you may do and for whom.`;
}

/** The same rule for a task's context, where the profile stands already (the memory digest); "" without a profile. */
export function taskVoice(profile: string): string {
  return profile ? "Answer each of them in your profile's voice and in the language they wrote to you in; the rest of what you write stays as it is." : "";
}

export const VOICE_SYSTEM = `You put one chat line of a player in Minecraft into that player's own voice. You are given who the player is (the profile), a line the player's program wrote to tell another player something, and what that other player last wrote. Call say_line with the line as this player would type it to them in the game's chat:
- in the profile's tone and style, as a person writes to someone on the same server;
- in the language the other player wrote in (the line's own language when nothing of theirs is given), whatever language the profile and the line are in;
- telling what the line tells and nothing else: every number, name, item, place and reason stays and stays true; nothing is added, promised or asked.
One line, at most 200 characters, no quotes around it, no command.`;

export const SAY_LINE: ToolDefinition = {
  name: "say_line",
  description: "The line as the player says it.",
  parameters: {
    type: "object",
    properties: { line: { type: "string", description: "The one line, at most 200 characters." } },
    required: ["line"],
    additionalProperties: false
  }
};

/** A voice call is given this long; then the code's own line is said. */
export const VOICE_TIMEOUT_MS = 6000;
/** As the Talker's own lines: inside the chat box's 256 with room to spare. */
const MAX_VOICE_LINE = 240;

export interface VoiceOptions {
  llm: LlmClient;
  /** The agent's profile now ("" when it has none: then no line is changed). */
  profile(): string;
  trace: TraceFn;
  cacheKey?: string;
  timeoutMs?: number;
}

const NO_USAGE: BrainUsage = { llmCalls: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };

/** Puts the lines the agent's code writes into the agent's voice, one short model call each. */
export class Voice {
  private readonly used: BrainUsage = { ...NO_USAGE };

  constructor(private readonly options: VoiceOptions) {}

  usage(): BrainUsage {
    return { ...this.used };
  }

  /** Whether lines are put into a voice at all: the agent has a profile. */
  get on(): boolean {
    return this.options.profile() !== "";
  }

  /**
   * `line` as the agent says it to `player`, whose latest words (oldest first) tell the language.
   * The code's own line comes back when there is no profile, the budget is spent, the call fails
   * or takes too long, or the answer is no line: something is always said.
   */
  async phrase(line: string, player: string, theirWords: readonly string[] = []): Promise<string> {
    const { llm, trace } = this.options;
    const profile = this.options.profile();
    if (!profile) return line;
    const limit = llm.limit?.() ?? null;
    if (limit) {
      trace("talk_voice", { to: player, line, kept: limit });
      return line;
    }
    const text = [
      `${PROFILE_HEAD}\n${profile}`,
      `The line for ${player}, as the program wrote it: ${JSON.stringify(line)}`,
      theirWords.length > 0 ? `What ${player} last wrote to the player, oldest first:\n${theirWords.slice(-3).map((w) => `- ${JSON.stringify(w)}`).join("\n")}` : `${player} wrote nothing lately.`
    ].join("\n\n");
    const abort = new AbortController();
    const timeoutMs = this.options.timeoutMs ?? VOICE_TIMEOUT_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startedAt = Date.now();
    try {
      // The call is raced as well as aborted: a client that does not hear the signal must not hold the line back.
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          abort.abort();
          reject(new Error(`no answer within ${timeoutMs} ms`));
        }, timeoutMs);
        timer.unref?.();
      });
      const asked = llm.complete({ system: VOICE_SYSTEM, tools: [SAY_LINE], items: [{ type: "user", text }], signal: abort.signal, ...(this.options.cacheKey ? { cacheKey: `${this.options.cacheKey}-voice` } : {}) });
      asked.catch(() => undefined);
      const response = await Promise.race([asked, late]);
      this.used.llmCalls += 1;
      this.used.inputTokens += response.usage.inputTokens;
      this.used.cachedInputTokens += response.usage.cachedInputTokens;
      this.used.outputTokens += response.usage.outputTokens;
      const said = voiceLine(response.items);
      trace("talk_voice", { to: player, line, ...(said ? { said } : { kept: "the answer was no line" }), ms: Date.now() - startedAt, usage: response.usage });
      return said ?? line;
    } catch (error) {
      trace("talk_voice", { to: player, line, kept: error instanceof Error ? error.message : String(error), ms: Date.now() - startedAt });
      return line;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}

/** The line of a voice call's answer: say_line's, else the text the model wrote instead; null when neither is a line. */
function voiceLine(items: readonly { type: string }[]): string | null {
  const call = items.find((i): i is ToolCallItem => i.type === "tool_call" && (i as ToolCallItem).name === SAY_LINE.name);
  let raw: unknown = null;
  if (call) {
    try {
      raw = (JSON.parse(call.arguments || "{}") as { line?: unknown }).line;
    } catch {
      raw = null;
    }
  } else {
    raw = items.filter((i): i is { type: "assistant_text"; text: string } => i.type === "assistant_text").map((i) => i.text).join(" ");
  }
  const line = cleanLine(raw);
  if (!line) return null;
  return line.length <= MAX_VOICE_LINE ? line : `${line.slice(0, MAX_VOICE_LINE - 3)}...`;
}

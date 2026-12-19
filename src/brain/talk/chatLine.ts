import type { ToolDefinition } from "../llm/types";

/**
 * Chat lines (chat1, the owner's word of 2026-11-23): the agent says in public chat, in its own name
 * and in a few words, what it does, for the other players on the server: its plan when it makes one,
 * and what each program is for ("I'm looking around", "I'm looking for 5 gold"), in the
 * language its owner speaks to it (the owner's second word: like a chatbot, no setting for it).
 *
 * The words are the model's own, written in the answer it gives anyway: one field, `chat`, on the two
 * tools it calls to plan and to act (update_plan, run_program). No model call of its own; the rest of
 * the requests and answers stays as it was, and with the setting off the tools are exactly as before.
 * A line goes out at most every few seconds (one still waiting is replaced by a newer one), the same
 * line again within two minutes not at all; the server's own limit is kept by the body (src/body/talk.ts).
 */

/** The switch: on or off. The language is not set: it follows the owner (ChatLanguage). */
export const CHAT_ENV = "BRAIN_CHAT";

/**
 * The language of the lines, as a chatbot has it: the owners' latest words to the agents of this
 * process (a chat line of theirs, or a task they typed at the command line). One for the process:
 * its agents, teammates and sub-agents all speak the owners' language. Until any words come, the
 * lines are in the language of the task's goal.
 *
 * chat6 (the owner, 2026-12-14, after a sub-agent's first lines were Turkish under the German line
 * "use 2 sub-agents to gather the material"): one short line is little to tell a language by, so the
 * lines before it go along, oldest first, until there are LANGUAGE_WORDS words. The line was the
 * only thing that told the sub-agent the language; asked again with its recorded start, the model
 * wrote Turkish or Japanese in some starts of a hundred with that line alone and German in every
 * one with the two lines before it (docs/phases/chat6.md).
 */
export class ChatLanguage {
  /** The owners' lines that tell a language, oldest first; the last KEPT_LINES of them. */
  private kept: string[] = [];

  /** An owner's words: kept when they say something (three words or more; "ok" tells no language). */
  note(words: string): void {
    const line = cleanWords(words);
    if (countWords(line) < 3) return;
    // Every agent of the process that heard the line notes it: once, where it was said last.
    this.kept = this.kept.filter((l) => l !== line);
    this.kept.push(line);
    if (this.kept.length > KEPT_LINES) this.kept.shift();
  }

  /** chat6: the owners' latest line and as many before it as it takes to have LANGUAGE_WORDS words, oldest first; none before any. */
  lines(): string[] {
    const out: string[] = [];
    let count = 0;
    for (let i = this.kept.length - 1; i >= 0 && count < LANGUAGE_WORDS; i--) {
      out.unshift(this.kept[i]);
      count += countWords(this.kept[i]);
    }
    return out;
  }

  /** Those lines as one text for a quote (" / " between two), or null before any. */
  words(): string | null {
    const lines = this.lines();
    return lines.length > 0 ? lines.join(LINE_BREAK) : null;
  }

  /** mp1: a worker process's copy, told the main process's lines as they are. */
  put(lines: readonly string[]): void {
    this.kept = lines.map(cleanWords).filter((l) => l !== "").slice(-KEPT_LINES);
  }
}

/** One line of an owner's words: no control characters, one space between words, cut at MAX_WORDS. */
function cleanWords(words: string): string {
  const line = words.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return line.length <= MAX_WORDS ? line : `${line.slice(0, MAX_WORDS - 3)}...`;
}

const countWords = (line: string): number => line.split(" ").filter((w) => /\p{L}/u.test(w)).length;

/** Each of the owner's lines is quoted this far. */
const MAX_WORDS = 100;
/** chat6: lines before the latest go along until there are this many words. */
export const LANGUAGE_WORDS = 20;
/** chat6: and never more lines than this (three words make a line). */
const KEPT_LINES = 6;
/** Between two lines where they are quoted as one text. */
const LINE_BREAK = " / ";

export interface ChatLineSetting {
  /** Whose language the lines are in: shared by every agent of the process, sub-agents included. */
  language: ChatLanguage;
  /** At least this long between two lines; default DEFAULT_MIN_GAP_MS (tests set less). */
  gapMs?: number;
}

/** BRAIN_CHAT read: `on` or `off`; unset, the caller's fallback (on for `npm run agent`, off for an eval run). */
export function chatLineSetting(env: NodeJS.ProcessEnv, fallback: "on" | "off"): ChatLineSetting | null {
  const raw = (env[CHAT_ENV] ?? "").trim().toLowerCase();
  if (raw && raw !== "on" && raw !== "off") throw new Error(`${CHAT_ENV} must be on or off, got "${raw}"`);
  return (raw || fallback) === "on" ? { language: new ChatLanguage() } : null;
}

export function describeChatLineSetting(setting: ChatLineSetting | null): string {
  return setting ? "on, in the owner's language" : "off";
}

/**
 * chat3 (the owner, 2026-12-08: the sub-agents' lines were English under an owner who wrote German):
 * the language of the chat lines, said in the task's first message directly under the profile, as
 * well as in the field's description. The description alone ("the language of your owner's latest
 * words to you") was kept by a root whose profile calls it a German and by no sub-agent: its goal
 * is its parent's and English, its profile and the profile's example lines are English. Measured
 * with the three sub-agents' recorded starts: the description alone 0 of 2 lines in the owner's
 * language, the description made longer 2 of 9, this line 9 of 9. "" before any words of an owner.
 *
 * chat7 (2026-12-15, after two agents with an English task typed at the command line wrote their
 * lines in German and Spanish): chat3's words ended "in that language, in your own tone, whatever
 * language this profile, your goal and these instructions are written in". Made for an owner who
 * writes another language than everything else, they told the model that the language is another
 * one. With some English lines quoted it then took one: that task's start replayed gave English in
 * 1 of 15 lines (German 11, French 3), an English chat line there 0 of 6, the same start with no
 * rule 8 of 8; "Obtain a diamond." stayed English. And of one short German line it made a third
 * language in 5 of 48 (chat6's case). Now the rule says where the language is read off, has the
 * model name it first, says that it may be the instructions' own and rules out a language the
 * line is not in: an owner's English 84 of 84 at two recorded starts, German 168 of 168, chat6's
 * one short line 96 of 96. The owner had asked whether an English line should be put in where no
 * owner has spoken: nothing was missing there (no rule then, the lines follow the goal), the
 * task's own words were the line that was quoted (docs/phases/chat7.md).
 */
export function chatLanguageRule(said: string | readonly string[] | null, profile: boolean): string {
  const lines = typeof said === "string" ? [said] : said ?? [];
  if (lines.length === 0) return "";
  const where = "Your lines in public chat (the chat field of update_plan and run_program) are in the language";
  const own = `${profile ? "this profile, " : ""}your goal and these instructions`;
  // chat6: several lines, and the last one's language where the owner changed it.
  return lines.length === 1
    ? `The players on this server write in the language of this line, the latest an owner wrote to the agents here: ${JSON.stringify(lines[0])}. ${where} that line is written in, in your own tone. Read the language off the line's own words and off nothing else, and name it to yourself before you write: it can be the language ${own} are written in, or another one, and you write in no language the line is not in. Everything else you write stays as it is.`
    : `The players on this server write in the language of these lines, the latest an owner wrote to the agents here (oldest first): ${lines.map((l) => JSON.stringify(l)).join(", ")}. ${where} those lines are written in (the last line's, should they differ), in your own tone. Read the language off the lines' own words and off nothing else, and name it to yourself before you write: it can be the language ${own} are written in, or another one, and you write in no language the lines are not in. Everything else you write stays as it is.`;
}

// ---- the field the model writes ----------------------------------------------------------------

/** What a line is about: the plan (update_plan) or the step a program is for (run_program). */
export type ChatLineKind = "plan" | "step";

/** The tools that carry the field, and what their line is about. */
export const CHAT_LINE_TOOLS: Readonly<Record<string, ChatLineKind>> = { update_plan: "plan", run_program: "step" };

/**
 * The field's description. `words`: the owner's latest words, whose language the line takes; null,
 * the goal's. The examples are English, as the rest of the prompt; the line is in that language.
 * `voice` (chat2): the agent has a profile, and the line is asked for in its way of writing; the
 * examples of a plain line are left out then, since the model wrote them again whatever its
 * profile said ("I am looking for 5 gold."). Without it the text is as it was, word for word.
 */
export function fieldDescription(kind: ChatLineKind, words: string | null, voice = false): string {
  const language = words ? `the language of your owner's latest words to you (${JSON.stringify(words)})` : "the language of your task's goal";
  const head = `One short line in ${language}, said in public chat in your name for the other players on the server:`;
  // The live check of chat1: after a few German lines the model wrote finish's summary and its
  // whispers to a teammate in German too.
  const only = " This line alone follows that language: it does not change the language of anything else you write.";
  if (voice) {
    const how = "written the way your profile has you write in chat, as a player tells friends on the server what they are up to, not as a report";
    return kind === "plan"
      ? `${head} what you plan to do, in a few words, ${how}. At most 150 characters. null when the steps stay the same (only a status changed).${only}`
      : `${head} what you are up to with this program, in a few words, ${how} of what the program does. No code, arguments or times; at most 120 characters. null when it would repeat your last line.${only}`;
  }
  return kind === "plan"
    ? `${head} the plan's steps in a few words, e.g. "My plan: gather wood, build a crafting table, make a wooden pickaxe." At most 150 characters, plain words. null when the steps stay the same (only a status changed).${only}`
    : `${head} what this program does, in plain words, e.g. "I am looking around." or "I am looking for 5 gold." No code, arguments or times; at most 120 characters. null when it would repeat your last line.${only}`;
}

/**
 * The tools with the `chat` field added to update_plan and run_program (a copy; the others as they
 * are). The field is required with null allowed, as strict function calling wants every field.
 */
export function withChatLine(tools: readonly ToolDefinition[], words: string | null, voice = false): ToolDefinition[] {
  return tools.map((tool) => {
    const kind = CHAT_LINE_TOOLS[tool.name];
    if (!kind) return tool;
    const parameters = tool.parameters as { properties?: Record<string, unknown>; required?: string[] };
    return {
      ...tool,
      parameters: {
        ...tool.parameters,
        properties: { ...parameters.properties, chat: { type: ["string", "null"], description: fieldDescription(kind, words, voice) } },
        required: [...(parameters.required ?? []), "chat"]
      }
    };
  });
}

// ---- the line ----------------------------------------------------------------------------------

/** A line is cut here: the chat box takes 256, a status line is short. */
export const MAX_LINE = 200;

/**
 * The model's text as a line for the chat box, or null when there is none: one line, no characters
 * the server refuses (it kicks a player for a section sign or a control character), never a command,
 * no quotes around it, at most MAX_LINE characters (cut at a word, with "...").
 */
export function cleanLine(text: unknown): string | null {
  if (typeof text !== "string") return null;
  let line = text
    .replace(/[\u0000-\u001f\u007f-\u009f\u00a7]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^["'\u201c\u201e\u00bb]+|["'\u201c\u201d\u00ab]+$/g, "")
    .replace(/^\/+/, "")
    .trim();
  if (!line) return null;
  if (line.length > MAX_LINE) {
    const cut = line.slice(0, MAX_LINE - 3);
    const space = cut.lastIndexOf(" ");
    line = `${(space > MAX_LINE / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.\-]+$/, "")}...`;
  }
  return line;
}

/** A line's words without case and punctuation: two lines that say the same thing are the same. */
function sameWords(line: string): string {
  return line.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

// ---- other agents' lines -----------------------------------------------------------------------

/** How long a status line is known as one, for the agents of this process that hear it. */
const KNOWN_MS = 60_000;
const known = new Map<string, number>();
const keyOf = (from: string, text: string): string => `${from.toLowerCase()}\n${sameWords(text)}`;

/** ag2: told of each status line noted here, before it is said (the process's seat on the server is written then). */
let noted: (() => void) | null = null;
/** ag2: when another agent process on the server said this status line (its seat says so), by its words; null: it did not. */
let elsewhere: ((from: string, words: string, now: number) => number | null) | null = null;
/** ag2: each status line counts once for each agent that hears it, by hearer, line and when it was said. */
const heardOnce = new Map<string, number>();

/** A status line an agent of this process says: the others hear it as that, not as words to them. */
export function noteChatLine(from: string, text: string, t = Date.now()): void {
  if (known.size > 200) for (const [key, at] of known) if (Math.abs(t - at) > KNOWN_MS) known.delete(key);
  known.set(keyOf(from, text), t);
  try {
    noted?.();
  } catch {
    // the seat is written again within seconds
  }
}

/**
 * Whether a public line is an agent's status line (said by one of this process's agents within the
 * last minute): it tells what that agent does and is said to nobody, so it never costs a model call,
 * even when it names another agent ("I'm bringing Sam 3 iron"). ag2: or by an agent of another agent
 * process on the same server, whose seat tells its status lines (src/server/agentSeats.ts). With a
 * hearer a status line is one only once for it: the same words again are words of their own (in
 * ag2's game Emma's status line was her question to Leo, and her program asked it in the same words
 * two seconds later; Leo took both for the status line and never answered).
 */
export function isChatLine(from: string, text: string, now = Date.now(), hearer?: string): boolean {
  const key = keyOf(from, text);
  let at: number | null = known.get(key) ?? null;
  if (at !== null && Math.abs(now - at) > KNOWN_MS) at = null;
  if (at === null) {
    try {
      at = elsewhere?.(from, sameWords(text), now) ?? null;
    } catch {
      at = null;
    }
  }
  if (at === null) return false;
  if (hearer === undefined) return true;
  const once = `${hearer.toLowerCase()}\n${key}\n${at}`;
  if (heardOnce.has(once)) return false;
  if (heardOnce.size > 200) for (const [k, t] of heardOnce) if (Math.abs(now - t) > KNOWN_MS) heardOnce.delete(k);
  heardOnce.set(once, now);
  return true;
}

/** ag2: the status lines this process's agents said within the last minute, by their words, for its seat on the server. */
export function recentChatLines(now = Date.now()): Array<{ from: string; words: string; at: number }> {
  const lines: Array<{ from: string; words: string; at: number }> = [];
  for (const [key, at] of known) {
    if (Math.abs(now - at) > KNOWN_MS) continue;
    const cut = key.indexOf("\n");
    lines.push({ from: key.slice(0, cut), words: key.slice(cut + 1), at });
  }
  return lines;
}

/**
 * ag2: the status lines of the other agent processes on the server (`npm run agent`'s seat). `said` is told of each
 * line noted here before it goes out; `heard` answers when another process said a line, by its speaker and words.
 * Null takes both away (a test).
 */
export function chatLinesElsewhere(link: { said: () => void; heard: (from: string, words: string, now: number) => number | null } | null): void {
  noted = link?.said ?? null;
  elsewhere = link?.heard ?? null;
}

/** ag2: a line's words as status lines are compared (case and punctuation away). */
export function chatLineWords(text: string): string {
  return sameWords(text);
}

// ---- saying them -------------------------------------------------------------------------------

/** What the loop needs: the setting (for its tools) and where the model's lines go. */
export interface ChatLineSink {
  readonly setting: ChatLineSetting;
  say(kind: ChatLineKind, text: unknown): void;
  /** chat2: whether the agent has a profile now: its lines are asked for in that voice (fieldDescription). */
  voice?(): boolean;
}

export type ChatTrace = (type: string, data: Record<string, unknown>) => void;

export interface ChatLinesOptions {
  /** The bot's name: its lines are known to the other agents of this process as status lines. */
  name: string;
  setting: ChatLineSetting;
  /** Says a line in public chat (BrainBody.speak with no player). */
  speak(text: string): Promise<void>;
  trace?: ChatTrace;
  /** chat2: whether the agent has a profile now (the lines are asked for in its voice). Default: none. */
  voice?: () => boolean;
  /** At least this long between two lines. Default 5 s. */
  minGapMs?: number;
  /** The same line again within this is not said. Default 2 min. */
  repeatMs?: number;
  now?: () => number;
}

export const DEFAULT_MIN_GAP_MS = 5000;
export const DEFAULT_REPEAT_MS = 120_000;

/**
 * One agent's status lines in public chat. A line is said at once, or when the gap since the last one
 * has passed; meanwhile a newer step line replaces the one waiting, and a new plan line every line
 * waiting (they were about the plan before). Never blocks the caller: the loop goes on at once.
 */
export class ChatLines implements ChatLineSink {
  readonly setting: ChatLineSetting;
  private readonly minGapMs: number;
  private readonly repeatMs: number;
  private readonly now: () => number;
  private readonly trace: ChatTrace;
  private waiting: Array<{ kind: ChatLineKind; text: string }> = [];
  private said: Array<{ words: string; t: number }> = [];
  private lastAt = -Infinity;
  private sending = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;

  constructor(private readonly options: ChatLinesOptions) {
    this.setting = options.setting;
    this.minGapMs = options.minGapMs ?? options.setting.gapMs ?? DEFAULT_MIN_GAP_MS;
    this.repeatMs = options.repeatMs ?? DEFAULT_REPEAT_MS;
    this.now = options.now ?? Date.now;
    this.trace = options.trace ?? (() => undefined);
  }

  /** chat2: whether the lines are asked for in the agent's voice: it has a profile. */
  voice(): boolean {
    return this.options.voice?.() ?? false;
  }

  /** The model's field: null or empty says nothing. */
  say(kind: ChatLineKind, text: unknown): void {
    if (this.closed) return;
    const line = cleanLine(text);
    if (!line) return;
    if (this.repeated(line)) {
      this.trace("chat_line_dropped", { kind, text: line, why: "repeat" });
      return;
    }
    const dropped = kind === "plan" ? this.waiting : this.waiting.filter((w) => w.kind === "step");
    for (const d of dropped) this.trace("chat_line_dropped", { kind: d.kind, text: d.text, why: "newer" });
    this.waiting = kind === "plan" ? [] : this.waiting.filter((w) => w.kind !== "step");
    this.waiting.push({ kind, text: line });
    this.pump();
  }

  /** Lines still waiting, oldest first (tests). */
  pending(): string[] {
    return this.waiting.map((w) => w.text);
  }

  /** Nothing more is said: the agent ends. */
  close(): void {
    this.closed = true;
    this.waiting = [];
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private repeated(line: string): boolean {
    const words = sameWords(line);
    const now = this.now();
    return this.said.some((s) => s.words === words && now - s.t < this.repeatMs);
  }

  private pump(): void {
    if (this.closed || this.sending || this.timer || this.waiting.length === 0) return;
    const wait = this.lastAt + this.minGapMs - this.now();
    if (wait > 0) {
      this.timer = setTimeout(() => {
        this.timer = null;
        this.pump();
      }, wait);
      // A line still waiting does not keep the process alive.
      this.timer.unref?.();
      return;
    }
    const next = this.waiting.shift();
    if (!next) return;
    if (this.repeated(next.text)) {
      this.trace("chat_line_dropped", { kind: next.kind, text: next.text, why: "repeat" });
      this.pump();
      return;
    }
    const now = this.now();
    this.sending = true;
    this.said = [...this.said.filter((s) => now - s.t < this.repeatMs), { words: sameWords(next.text), t: now }];
    // Known before it is heard: the other agents here take it as a status line.
    noteChatLine(this.options.name, next.text, now);
    this.options
      .speak(next.text)
      .then(
        () => this.trace("chat_line", { kind: next.kind, text: next.text }),
        (error: unknown) => this.trace("chat_line_error", { kind: next.kind, text: next.text, error: error instanceof Error ? error.message : String(error) })
      )
      .finally(() => {
        this.sending = false;
        this.lastAt = this.now();
        this.pump();
      });
  }
}

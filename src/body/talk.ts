import type { Bot } from "mineflayer";
import { sleep, throwIfAborted, type ActionContext } from "./context";
import { ActionError } from "./errors";
import type { EventLog } from "./events";

/**
 * Speaking and hearing, as a player does it: lines typed into the chat box, public or as a
 * whisper (`/msg`), within the server's limits, and the lines other players type, as events.
 */

/** The chat box takes at most 256 characters; for a whisper that includes "/msg <name> ". */
export const MAX_CHAT_LENGTH = 256;
/**
 * The vanilla server counts 20 for each line and takes 1 off every tick, and kicks a player over
 * 200: about ten lines in a burst, then one a second. The bot keeps well inside that: a burst of 5,
 * then one line every 1.2 s, waiting (as a player would) rather than being kicked.
 */
const BURST = 5;
const REFILL_MS = 1200;

const buckets = new WeakMap<Bot, { tokens: number; at: number }>();

/** Waits until the bot may send a line without coming near the server's spam limit. */
async function takeTurn(ctx: ActionContext): Promise<number> {
  const bucket = buckets.get(ctx.bot) ?? { tokens: BURST, at: Date.now() };
  buckets.set(ctx.bot, bucket);
  let waited = 0;
  for (;;) {
    const now = Date.now();
    bucket.tokens = Math.min(BURST, bucket.tokens + (now - bucket.at) / REFILL_MS);
    bucket.at = now;
    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      return waited;
    }
    const ms = Math.ceil((1 - bucket.tokens) * REFILL_MS);
    await sleep(ctx, ms);
    waited += ms;
  }
}

function checkText(text: unknown, room: number): string {
  if (typeof text !== "string") throw new ActionError("invalid_argument", `the line must be a string, got ${JSON.stringify(text)}`);
  // One line: the chat box has no line breaks.
  const line = text.replace(/\s+/g, " ").trim();
  if (!line) throw new ActionError("invalid_argument", "the line is empty");
  if (line.startsWith("/")) throw new ActionError("invalid_argument", "a line starting with / is a command, not chat; the bot runs no commands");
  if (line.length > room) throw new ActionError("invalid_argument", `the line has ${line.length} characters; the chat box takes ${room}: say it shorter or in two lines`);
  return line;
}

export interface ChatResult {
  said: string;
  /** The player whispered to, or null for a public line. */
  to: string | null;
  /** How long the bot waited for the server's rate limit before it could send. */
  waitedMs: number;
}

/** A public line, seen by every player on the server. */
export async function chat(ctx: ActionContext, text: unknown): Promise<ChatResult> {
  throwIfAborted(ctx);
  const line = checkText(text, MAX_CHAT_LENGTH);
  const waitedMs = await takeTurn(ctx);
  ctx.bot.chat(line);
  ctx.report?.({ type: "said", text: line, to: null });
  return { said: line, to: null, waitedMs };
}

/** A whisper (`/msg`) to one player who is online; only they see it. */
export async function whisper(ctx: ActionContext, player: unknown, text: unknown): Promise<ChatResult> {
  throwIfAborted(ctx);
  if (typeof player !== "string" || !/^\w{1,16}$/.test(player)) throw new ActionError("invalid_argument", `a player name has 1 to 16 letters, digits or _, got ${JSON.stringify(player)}`);
  const name = onlineName(ctx.bot, player);
  if (!name) throw new ActionError("not_found", `${player} is not online`);
  if (name === ctx.bot.username) throw new ActionError("invalid_argument", "the bot cannot whisper to itself");
  const line = checkText(text, MAX_CHAT_LENGTH - `/msg ${name} `.length);
  const waitedMs = await takeTurn(ctx);
  ctx.bot.whisper(name, line);
  ctx.report?.({ type: "said", text: line, to: name });
  return { said: line, to: name, waitedMs };
}

/** The name as the server has it (case aside), or null when no such player is online. */
export function onlineName(bot: Bot, player: string): string | null {
  const wanted = player.toLowerCase();
  return Object.keys(bot.players ?? {}).find((name) => name.toLowerCase() === wanted) ?? null;
}

/**
 * Puts what other players type into the event log as "heard" events: public lines and whispers to
 * the bot. The sender is read from the line as the server formats it ("<name> text", "name whispers
 * to you: text"), which a player cannot change, and must be a player online; a player's id is not
 * used, since an offline-mode server sends unsigned players' lines without it. The bot's own lines
 * are not heard.
 */
export function listenToChat(bot: Bot, events: EventLog): void {
  bot.on("messagestr", (text: string, position: string) => {
    if (position !== "chat") return;
    const heard = parseChat(String(text));
    if (!heard || heard.from === bot.username || !bot.players?.[heard.from]) return;
    events.add({ type: "heard", from: heard.from, text: heard.text.slice(0, 300), whisper: heard.whisper });
  });
}

/** Who said what in a line of player chat, as the server formats it; null for anything else. */
export function parseChat(text: string): { from: string; text: string; whisper: boolean } | null {
  const whisper = /^(\w{1,16}) whispers to you: (.*)$/s.exec(text);
  if (whisper) return { from: whisper[1], text: whisper[2], whisper: true };
  const open = /^<(\w{1,16})> (.*)$/s.exec(text);
  if (open) return { from: open[1], text: open[2], whisper: false };
  return null;
}

/** What a line from `from` says: "<from> text" in public, "from whispers to you: text" as a whisper. */
export function parseLine(text: string, from: string): { text: string; whisper: boolean } | null {
  const line = parseChat(text);
  return line && line.from === from ? { text: line.text, whisper: line.whisper } : null;
}

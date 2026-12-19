import type { BodyEvent } from "../body/events";
import type { Vec3Like } from "../core/worldState";

/** A death of the bot, with the server's death message when one was found. */
export interface DeathSeen {
  position: Vec3Like;
  dimension: string;
  /** e.g. "EvalBot was slain by Zombie". */
  message?: string;
}

/** The server's line and the death event come within this long of each other, in either order. */
export const DEATH_MESSAGE_MS = 5000;

/**
 * Server lines that start with a player's name and are no death message, as the vanilla game
 * words them (after the name): advancements, goals and challenges, joining and leaving.
 */
const NOT_A_DEATH = [/^has made the advancement /, /^has reached the goal /, /^has completed the challenge /, /^joined the game$/, /^left the game$/, /^\(formerly known as .*\) joined the game$/];

type ChatEvent = Extract<BodyEvent, { type: "chat" }>;

/** True for a server line about the bot that can be its death message: its name first, then not one of the other kinds. */
export function isOwnDeathLine(event: BodyEvent, name: string): event is ChatEvent {
  if (event.type !== "chat" || event.source !== "system" || !event.message.startsWith(`${name} `)) return false;
  const rest = event.message.slice(name.length + 1);
  return !NOT_A_DEATH.some((pattern) => pattern.test(rest));
}

/**
 * Pairs each death event with the bot's own death line from the server. In the game the line comes
 * a moment before the death event (measured: 1 ms before, or in the same millisecond), but either
 * order is taken; each line goes to one death only, the nearest in time within DEATH_MESSAGE_MS.
 * `earlier` are lines from before `events` that may belong to a death in them.
 */
export function matchDeaths(events: readonly BodyEvent[], name: string | undefined, earlier: readonly ChatEvent[] = []): { deaths: DeathSeen[]; unused: ChatEvent[] } {
  const lines = name ? [...earlier, ...events.filter((e): e is ChatEvent => isOwnDeathLine(e, name))] : [];
  const used = new Set<ChatEvent>();
  const deaths: DeathSeen[] = [];
  for (const event of events) {
    if (event.type !== "death") continue;
    let best: ChatEvent | null = null;
    for (const line of lines) {
      if (used.has(line) || Math.abs(line.t - event.t) > DEATH_MESSAGE_MS) continue;
      if (!best || Math.abs(line.t - event.t) < Math.abs(best.t - event.t)) best = line;
    }
    if (best) used.add(best);
    deaths.push({ position: event.position, dimension: event.dimension, ...(best ? { message: best.message } : {}) });
  }
  return { deaths, unused: lines.filter((line) => !used.has(line)) };
}

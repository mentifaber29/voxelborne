// Round 9g: the pearls collected are kept in a run for the dragon, until the End is entered. The owner, 2026-11-24
// (translated): "and as said, pearls may not be used afterwards, or rather at least 12 to 14 must always be in the
// inventory", and the same day: "yes, the pearl floor should of course only hold for the End run in general, and lapse
// once the End has been entered." 8e took the throw's refusal out (a pearl is thrown wherever the program aims, as a
// player's) and told the model in words only; this puts a floor under it: in an End run (bowLock.ts's flag, set by the
// brain when the goal is the dragon) a throw that would leave fewer than PEARLS_KEPT is refused, with the words why.
// 14, the top of the owner's 12 to 14: the run's target (the pack "stronghold": 12 eyes fall short about 1 run in 9, 14
// never), so the floor never eats into the eyes the run needs. Eyes of ender count (an eye was a pearl). Pearls beyond
// 14 stay a player's to throw; so do all of them outside an End run, and for good once the bot has been in the End
// (the eyes are in the portal's frames then), back in the overworld too.
import type { Bot } from "mineflayer";
import { normalizeDimension } from "../core/worldState";
import { isEndRun } from "./bowLock";

/** Ender pearls (eyes of ender counted) kept in an End run before the End. */
export const PEARLS_KEPT = 14;

/** The bots that have been in the End: the floor lapsed for them for good. */
const enteredEnd = new WeakSet<object>();

/** The bot is in `dimension`: the End noted for good. */
export function noteEndEntry(bot: object, dimension: unknown): void {
  if (normalizeDimension(dimension) === "the_end") enteredEnd.add(bot);
}

/** Whether the bot has been in the End. */
export function endEntered(bot: object): boolean {
  return enteredEnd.has(bot);
}

/** Each arrival (a portal's, a respawn's) looked at for the End. Install once (Body). */
export function watchEndEntry(bot: Bot): void {
  const look = (): void => noteEndEntry(bot, bot.game?.dimension);
  bot.on("spawn", look);
  bot.on("game", look);
}

export interface PearlFloorState {
  /** The task is an End run (the dragon). */
  endRun: boolean;
  /** The bot has been in the End (on this task or before). */
  endEntered: boolean;
  dimension: string;
  pearls: number;
  eyes: number;
}

/** Why a pearl throw is refused now (the words for the model), or null when it may go. Pure. */
export function pearlThrowRefusal(s: PearlFloorState): string | null {
  if (!s.endRun || s.endEntered || normalizeDimension(s.dimension) === "the_end") return null;
  const carried = s.pearls + s.eyes;
  if (carried - 1 >= PEARLS_KEPT) return null;
  const eyes = s.eyes > 0 ? ` and ${s.eyes} eye${s.eyes === 1 ? "" : "s"} of ender` : "";
  return `not thrown: you carry ${s.pearls} ender pearl${s.pearls === 1 ? "" : "s"}${eyes}, and in this run for the dragon ${PEARLS_KEPT} (eyes counted) are kept for the eyes of ender until the End is entered (the owner's word: pearls collected are not used); this throw would leave ${carried - 1}. Only pearls beyond ${PEARLS_KEPT} can be thrown; to get somewhere, walk, bridge or dig.`;
}

/** The refusal for this bot now, or null (the End noted first when it is in it). */
export function pearlThrowRefusalOf(bot: Bot, pearls: number, eyes: number): string | null {
  noteEndEntry(bot, bot.game?.dimension);
  return pearlThrowRefusal({ endRun: isEndRun(bot), endEntered: endEntered(bot), dimension: normalizeDimension(bot.game?.dimension), pearls, eyes });
}

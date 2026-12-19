// mon1 (docs/phases/mon1.md, part 3; the owner's word of 2026-12-08): the elder guardians' Mining Fatigue known. An elder gives
// every survival player within 50 Mining Fatigue III for 6000 ticks (5 minutes), again each minute while the player stays within
// 50, in a boat too (monumentFactsMon1.itest.ts on the server). Under it a block takes the game's dig time times 1 / 0.0027: stone
// with an iron pickaxe 139 s dry and 694 s under water (0.4 s and 1.9 s without), so a dig under water ends after the air does.
// Nothing knew of it before: the dives and the air pockets dug on with the air running out. Now (monumentKnobs.fatigue):
// - the observation says it with its level and the time left, what it means, and where it comes from (fatigueLine);
// - no dig under water is started under it, a dive, its shaft and tunnel, an air pocket, the search's stair: refused with the
//   words and the time left (fatigueRefusal), not begun and left to the air reflex.
// Its time left: mineflayer keeps the packet's duration; the time it came is kept here (watchFatigue, from the first look on).
import type { Bot } from "mineflayer";
import { monumentKnobs } from "./monument";

/** Under this level the digs are slowed a little (II: 0.09); from it they are near impossible (III: 0.0027). */
export const FATIGUE_REFUSED_FROM = 3;

export interface Fatigue {
  /** 1 for Mining Fatigue I. */
  level: number;
  /** Seconds left, as near as is known (the packet's duration less the time since it came). */
  secondsLeft: number;
}

type EffectBot = Pick<Bot, "registry" | "entity"> & { on?: Bot["on"] };

const cameAt = new WeakMap<object, Map<number, number>>();
const diedAt = new WeakMap<object, number>();
const watched = new WeakSet<object>();

function fatigueId(bot: Pick<Bot, "registry">): number | undefined {
  return (bot.registry as unknown as { effectsByName?: Record<string, { id: number } | undefined> } | undefined)?.effectsByName?.MiningFatigue?.id;
}

/** Keeps when each Mining Fatigue packet for the bot came (once per bot; the observation and the reflex tick call it). */
export function watchFatigue(bot: EffectBot): void {
  if (watched.has(bot) || typeof bot.on !== "function") return;
  watched.add(bot);
  const id = fatigueId(bot);
  (bot.on as (event: string, listener: (entity: { id?: number }, effect: { id?: number; duration?: number }) => void) => void)("entityEffect", (entity, effect) => {
    if (!bot.entity || entity?.id !== bot.entity.id || effect?.id !== id) return;
    const map = cameAt.get(bot) ?? new Map<number, number>();
    map.set(effect.duration ?? 0, Date.now());
    cameAt.set(bot, map);
  });
  // A death ends every effect (the game makes the player anew); mineflayer keeps the old one in bot.entity.effects (drill 4:
  // the dive refused at the respawn's start, 3 min 23 s of a fatigue left from before the death).
  (bot.on as (event: string, listener: () => void) => void)("death", () => diedAt.set(bot, Date.now()));
}

/** The bot's Mining Fatigue now (null: none). Pure but for the clock and the watch's times. */
export function fatigueOf(bot: EffectBot, now = Date.now()): Fatigue | null {
  const id = fatigueId(bot);
  if (id === undefined) return null;
  const effects = bot.entity?.effects as unknown as Record<number, { amplifier?: number; duration?: number } | undefined> | undefined;
  const e = effects?.[id];
  if (!e) return null;
  const ticks = e.duration ?? 0;
  const at = cameAt.get(bot)?.get(ticks);
  const died = diedAt.get(bot);
  if (died !== undefined && (at === undefined || at <= died)) return null;
  const left = Math.max(0, ticks / 20 - (at !== undefined ? (now - at) / 1000 : 0));
  return { level: (e.amplifier ?? 0) + 1, secondsLeft: Math.round(left) };
}

const ROMAN = ["", "I", "II", "III", "IV", "V"];
const roman = (n: number): string => ROMAN[n] ?? String(n);

/** "4 min 50 s" or "35 s". Pure. */
export function timeWords(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return s >= 60 ? `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ""}` : `${s} s`;
}

/** The observation's line (model-facing, the owner's order): the effect, its level and time left, what it means, whence. Pure. */
export function fatigueLine(f: Fatigue | null): string {
  if (!f) return "";
  const hard = f.level >= FATIGUE_REFUSED_FROM;
  return `MINING FATIGUE ${roman(f.level)}, ${timeWords(f.secondsLeft)} left: ${hard ? "digging is near impossible (a block takes hundreds of times as long; under water the air runs out long before it breaks)" : "digging is slow"}. Elder guardians give it to every player within 50 blocks (an ocean monument), again each minute while you stay within 50: get out of their 50 and let it run out before you dig.`;
}

/**
 * The refusal of a dig under water (`what`: the action, its own words first) under Mining Fatigue III or worse: the error's
 * words with the time left; null when it may go on (no such effect, or the knob off). Pure but for the effect's reading.
 */
export function fatigueRefusal(bot: EffectBot, what: string, on = monumentKnobs.fatigue): string | null {
  if (!on) return null;
  watchFatigue(bot);
  const f = fatigueOf(bot);
  if (!f || f.level < FATIGUE_REFUSED_FROM) return null;
  return `${what}: not begun under Mining Fatigue ${roman(f.level)} (${timeWords(f.secondsLeft)} left), with which a block takes hundreds of times as long to dig and the air runs out first. It comes from elder guardians within 50 blocks: get out of their 50 and let it run out first`;
}

// Round 7j (the death of z1r-s8, 2026-11-22): a bogged's arrows poison. Each arrow that hit the bot (bare, at the foot
// of its own stair) put Poison on it for 4 s, three "magic" hurts of 1 each, 1.25 s apart: five of the 11 health the
// creeper's flight lost up the stair (14 to 3) were the poison's. No reflex read the effect: the flight thresholds
// (reflexes.ts fleeAt) and the group's need (readDanger) took the bot's health as it was, not what the poison would
// still take of it. A player counts a poisoned heart bar as the lower one it is about to be. So the health the poison
// will still take counts as lost already in those reads. Poison never kills (it stops at half a heart): never more
// than the health down to 1.
//
// Round 8i (z2g-s3: a witch's poison, 45 s of it, at health 20 and a full bar): what the poison takes in its time, the
// natural regeneration gives partly back meanwhile (the game's food rule): with a full bar (20) and saturation, 1
// every 10 ticks for 1.5 saturation; at 18 or more, 1 every 80 ticks for 1.5 of the bar (3 from 20, none under 18).
// Against Poison I (1 every 25 ticks) a full bar with saturation heals faster than it takes. The poison's net (what it
// takes less what the regeneration gives back over its time, no meal counted) is read by the witch's rules only
// (`regen`, witch.ts witchPoisonToCome); the flight thresholds and the group's need keep 7j's count as it was.
import type { Bot } from "mineflayer";

/** Poison I hurts 1 every 25 ticks; each amplifier level halves the wait (Poison II every 12 ticks). */
export const POISON_TICKS = 25;
/** 8i: the regeneration with a full bar and saturation: 1 every 10 ticks, for 1.5 saturation each (6 exhaustion). */
export const FAST_REGEN_TICKS = 10;
export const SATURATION_A_HEALTH = 1.5;
/** 8i: the regeneration at 18 or more on the bar without saturation: 1 every 80 ticks, for 1.5 of the bar each. */
export const SLOW_REGEN_TICKS = 80;
export const SLOW_REGEN_FROM = 18;
/** An effect whose time is not known (the game's "infinite", -1): this many ticks of it counted. */
export const UNKNOWN_POISON_TICKS = 100;
const TICK_MS = 50;

/**
 * The health the poison will still take (pure, for the tests): `remainingTicks` of it at `amplifier`, one a hurt,
 * none once the health is 1 or less (the game hurts a poisoned entity only above 1).
 */
export function poisonLoss(health: number, remainingTicks: number, amplifier = 0): number {
  if (!(remainingTicks > 0) || health <= 1) return 0;
  const every = Math.max(1, POISON_TICKS >> Math.max(0, amplifier));
  return Math.min(Math.floor(remainingTicks / every), Math.max(0, Math.ceil(health - 1)));
}

/**
 * 8i: the health the natural regeneration gives back in `ticks` (pure): with the bar at 20, the saturation's at 1 a
 * 10 ticks (1.5 saturation each), then at 18 or more 1 a 80 ticks while the bar lasts (each costs 1.5 of it: 3 from
 * 20, 2 from 19, 1 from 18). No meal counted.
 */
export function regenOver(ticks: number, food: number, saturation: number): number {
  if (!(ticks > 0) || !(food >= SLOW_REGEN_FROM)) return 0;
  const fast = food >= 20 && saturation > 0 ? Math.min(Math.floor(ticks / FAST_REGEN_TICKS), saturation / SATURATION_A_HEALTH) : 0;
  const rest = ticks - Math.ceil(fast) * FAST_REGEN_TICKS;
  const slow = Math.max(0, Math.min(Math.floor(rest / SLOW_REGEN_TICKS), Math.floor(food) - (SLOW_REGEN_FROM - 1)));
  return fast + slow;
}

/** 8i: the poison's net (pure): what it takes (poisonLoss) less what the regeneration gives back over its time, to 0.1. */
export function poisonNet(health: number, remainingTicks: number, amplifier: number, food: number, saturation: number): number {
  const loss = poisonLoss(health, remainingTicks, amplifier);
  if (loss === 0) return 0;
  return Math.max(0, Math.round((loss - regenOver(remainingTicks, food, saturation)) * 10) / 10);
}

interface Noted {
  at: number;
  duration: number;
  amplifier: number;
}
const noted = new WeakMap<object, Noted>();
const watched = new WeakSet<object>();

function poisonId(bot: Bot): number | undefined {
  return bot.registry?.effectsByName?.Poison?.id;
}

/** When each poison the bot got was sent (its duration counts from then): the effect packets, watched from the first read on. */
function watch(bot: Bot): void {
  if (watched.has(bot)) return;
  watched.add(bot);
  bot.on("entityEffect", (entity, effect) => {
    if (entity !== bot.entity || effect.id !== poisonId(bot)) return;
    noted.set(bot, { at: Date.now(), duration: effect.duration, amplifier: effect.amplifier });
  });
  bot.on("entityEffectEnd", (entity, effect) => {
    if (entity === bot.entity && effect.id === poisonId(bot)) noted.delete(bot);
  });
}

/**
 * 7j: the health the poison on the bot will still take (0 when it is not poisoned), by the time left of it. 8i, for the
 * witch's rules: `withinMs` only what comes that soon (the witch fight's few seconds); `regen` its net, less the
 * regeneration the bar and its saturation give meanwhile (poisonNet).
 */
export function poisonToCome(bot: Bot, now = Date.now(), withinMs = Infinity, regen = false): number {
  const id = poisonId(bot);
  const effects = bot.entity?.effects as unknown as Record<number, { amplifier?: number; duration?: number } | undefined> | undefined;
  const effect = id === undefined ? undefined : effects?.[id];
  if (!effect) return 0;
  watch(bot);
  let n = noted.get(bot);
  // Not seen arriving (the first read, before the watch): counted from now.
  if (!n || n.duration !== (effect.duration ?? -1) || n.amplifier !== (effect.amplifier ?? 0)) {
    n = { at: now, duration: effect.duration ?? -1, amplifier: effect.amplifier ?? 0 };
    noted.set(bot, n);
  }
  const left = Math.min(n.duration < 0 ? UNKNOWN_POISON_TICKS : n.duration - (now - n.at) / TICK_MS, withinMs / TICK_MS);
  return regen ? poisonNet(bot.health, left, n.amplifier, bot.food ?? 0, bot.foodSaturation ?? 0) : poisonLoss(bot.health, left, n.amplifier);
}

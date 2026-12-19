// 6p: the night for the trace (src/eval/runner.ts writes "night_watch"): the time of day every half
// minute, and the care by gear (caution.ts) as it changes, so that a run's night (when it fell, when a
// sleep skipped it, how the bot was dressed for it) can be read back with the bot's moves. Nothing in
// the body reads it.
import type { Bot } from "mineflayer";
import type { Caution } from "./caution";

/** The time of day is noted at least this often. */
const SAMPLE_MS = 30000;

const last = new WeakMap<Bot, { at: number; key: string; time: number }>();

/** A line for the trace's listener; a listener's trouble is not the body's. */
export function tellNight(bot: Bot, data: Record<string, unknown>): void {
  try {
    (bot.emit as (event: string, data: unknown) => boolean)("night_watch", data);
  } catch {
    // the trace's trouble only
  }
}

/** Called every reflex tick: a line when the care changed, when the time jumped (a sleep, a /time), or half a minute passed. */
export function noteNight(bot: Bot, care: Caution, now = Date.now()): void {
  const time = bot.time?.timeOfDay ?? -1;
  const key = `${care.night}|${care.armour}`;
  const before = last.get(bot);
  // 20 ticks a second (less on a slow server): a time more than 400 ticks off the one expected is a jump.
  const expected = before ? before.time + ((now - before.at) / 1000) * 20 : time;
  const off = ((((time - expected) % 24000) + 36000) % 24000) - 12000;
  const jumped = before !== undefined && before.time >= 0 && time >= 0 && Math.abs(off) > 400;
  if (before && before.key === key && !jumped && now - before.at < SAMPLE_MS) return;
  last.set(bot, { at: now, key, time });
  tellNight(bot, { time, night: care.night, armour: care.armour, ...(before?.key !== key ? { care: care.words } : {}), ...(jumped ? { jumped: true } : {}) });
}

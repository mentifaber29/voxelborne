import type { Bot } from "mineflayer";

/**
 * What keeps the idle routines off the body: 6g's wander and the night shelter (src/brain/idle.ts)
 * walk and dig on their own while the agent has no task, and a build of the Windows rounds goes on
 * in the background after the task that started it (BuildTools, src/build/agentTools.ts). While a
 * build runs neither moves the bot (the merge of the Windows rounds into the line, 2026-11-21).
 */
const HOLDS = new WeakMap<Bot, Set<string>>();

/** Holds the idle routines off (`on`) or lets them go again, for one reason. */
export function holdIdle(bot: Bot, why: string, on: boolean): void {
  const set = HOLDS.get(bot) ?? new Set<string>();
  if (on) set.add(why);
  else set.delete(why);
  if (set.size > 0) HOLDS.set(bot, set);
  else HOLDS.delete(bot);
}

/** Why the idle routines must leave the body alone now, or null. */
export function idleHeld(bot: Bot): string | null {
  const set = HOLDS.get(bot);
  return set && set.size > 0 ? [...set].join(", ") : null;
}

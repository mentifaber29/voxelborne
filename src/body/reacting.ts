// The reflex reaction steering a bot now, for the eval's hurt record (5l: the 5j review runs could not
// say what the bot was doing at each fireball's hit). Set by the reflexes, read by src/eval/hits.ts.
// And the ground the reaction started from (5l): no reaction builds the bot higher than three above
// it (climbRule.ts), the pathfinder's towers in a flight included (nav.ts).
// sync1 (docs/phases/sync1.md): and why it began, when, and its limit, for the model's line of what the body does now
// (bodyNow.ts). The readers of before (reactingOf, reactionGround) get what they got: the name and the ground.
import type { Bot } from "mineflayer";

interface Reacting {
  name: string;
  /** The y of the feet on the ground under the bot when the reaction began (the reactions' own blocks not counted: an earlier climb's pillar). */
  ground: number | null;
  /** sync1: why it began (the reflex's reason), when, and its time limit; absent where the setter named none (a test). */
  why?: string;
  since?: number;
  limitMs?: number;
}

/** sync1: what a reaction's setter may say of it beside its name and ground. */
export interface ReactingSaid {
  why: string;
  limitMs: number;
}

const reactions = new WeakMap<Bot, Reacting>();

export function setReacting(bot: Bot, name: string | null, ground: number | null = null, said?: ReactingSaid): void {
  if (name) reactions.set(bot, { name, ground, ...(said ? { why: said.why, since: Date.now(), limitMs: said.limitMs } : {}) });
  else reactions.delete(bot);
}

export function reactingOf(bot: Bot): string | null {
  return reactions.get(bot)?.name ?? null;
}

/** sync1: the reaction steering the bot now with why, since when and its limit (bodyNow.ts); null when none does. */
export function reactionOf(bot: Bot): { name: string; why: string | null; since: number | null; limitMs: number | null } | null {
  const r = reactions.get(bot);
  return r ? { name: r.name, why: r.why ?? null, since: r.since ?? null, limitMs: r.limitMs ?? null } : null;
}

/** The ground the reaction steering the bot started from; null when none steers it (or none was known). */
export function reactionGround(bot: Bot): number | null {
  return reactions.get(bot)?.ground ?? null;
}

/**
 * 10m: a retreat's leg back along the bot's own trail (reflexes.ts retreat's `along`), while it runs: the feet's y of the
 * trail's point it walks back to. The climb rule (climbRule.ts, nav.ts) lets the plugin's tower on that leg come up to
 * that point (a step of the own trail climbed again: z10b-s2's stair cut under its lowest step, a drop of 3), its own
 * way, not a pillar into the open; null when no such leg runs.
 */
const trailClimbs = new WeakMap<Bot, number>();

export function setTrailClimb(bot: Bot, y: number | null): void {
  if (y === null) trailClimbs.delete(bot);
  else trailClimbs.set(bot, y);
}

export function trailClimbOf(bot: Bot): number | null {
  return trailClimbs.get(bot) ?? null;
}

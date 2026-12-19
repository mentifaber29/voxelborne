import type { Vec3Like } from "../core/worldState";

/**
 * Stuck check, stage 3: a chore of the body that circles (round stuck1; the switch and the whole of it:
 * src/core/stuck.ts, the model's part: src/brain/stuck.ts).
 *
 * The case: Dieter in his hole, 2026-12-08 (runs/2026-12-08_agent_Dieter.jsonl from 6166 s). With no task,
 * no pickaxe and the building site's clean-up still on, the idle routine dug him in for the night, `dig_out` climbed
 * him out, `clean_up` dug the climb's blocks back, and so on: 118 `dig_out` and 108 `clean_up` in 45 minutes, down to
 * y 52, with no model anywhere in the circle to notice. hole1 mended that pair; this is the net under the next one.
 * The owner's caution holds here as for the model's part: nothing is ended, a chore only waits.
 *
 * What counts, read off the same traces as the model's part (104 whole runs, the beach village's agents): a chore
 * that **begins `starts` times within `withinMs` for the same reason at the same place**. The reason is the chore's
 * own first words with the numbers taken out, so "2 of its helper blocks ... (the nearest 5 off)" and "1 of its helper
 * blocks ... (the nearest 2 off)" are one reason and a pickaxe, a shield and a bucket made one after the other are
 * three. Six in five minutes: Dieter's two chores are found three and a half minutes into the circle; the three runs
 * that killed the dragon have none (their most is four `early_gear` in five minutes, each for another piece); the
 * other runs have three, each a chore that began again and again and came to nothing (a crafting table "not
 * fetched" six times in three minutes, a spawner walked at through cobwebs, a clean-up cut nine times).
 *
 * Only the chores that already have a gate in the tick are looked at (wardenFlight.ts WARDEN_CHORES: what cooks, digs,
 * builds, crafts, gathers, picks up or cleans up): never a fight, a flight, a shelter or anything that saves the bot.
 * A chore found circling is held: it does not begin again for `holdMs`, or until the bot is `leave` blocks from where
 * it circled, whichever comes first. The body says so once as an event ("loop_hold"), which the model reads in its
 * next result and a chat turn among what happened lately.
 */
export const LOOP_RULES = {
  /** A chore that began this often ... */
  starts: 6,
  /** ... within this long ... */
  withinMs: 5 * 60_000,
  /** ... each time within this many blocks of the latest: it circles. */
  near: 16,
  /** It waits this long ... */
  holdMs: 10 * 60_000,
  /** ... or until the bot is this far from where it circled. */
  leave: 32
};

export interface LoopFinding {
  name: string;
  /** The reason as the chore last gave it. */
  why: string;
  starts: number;
  seconds: number;
  at: Vec3Like;
}

interface Start {
  name: string;
  reason: string;
  at: number;
  position: Vec3Like;
}

interface Hold {
  until: number;
  position: Vec3Like;
  words: string;
}

const NUMBER = /-?\d+(\.\d+)?/g;

/** A chore's reason as the key of "the same reason": its first words with the numbers taken out. */
export function reasonKey(why: string): string {
  return why.replace(NUMBER, "#").slice(0, 60);
}

function apart(a: Vec3Like, b: Vec3Like): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.z - b.z));
}

function place(p: Vec3Like): string {
  return `(${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)})`;
}

/** What the body says once when it holds a chore: an event's detail, read by the model. */
export function loopWords(found: LoopFinding, rules: typeof LOOP_RULES = LOOP_RULES): string {
  return `${found.name} began ${found.starts} times in ${Math.round(found.seconds / 60) || 1} min round ${place(found.at)} for the same reason (${found.why.slice(0, 140)}) and it is still so: it circles, so it waits now, for ${Math.round(rules.holdMs / 60_000)} min or until the bot is ${rules.leave} blocks from here. What it wanted is not done; do it in a program if the task needs it`;
}

/** The watch of one bot's chores. Pure: it is told each start and asked before the next. */
export class ReactionLoops {
  private starts: Start[] = [];
  private readonly holds = new Map<string, Hold>();

  constructor(private readonly rules: typeof LOOP_RULES = LOOP_RULES) {}

  /**
   * A chore began. A finding when this is the `starts`th time in `withinMs`, for the same reason, at one place; the
   * count begins anew then. Nothing waits for a finding alone: `hold` it (BRAIN_STUCK=watch only looks).
   */
  started(name: string, why: string, at: number, position: Vec3Like): LoopFinding | null {
    const { starts, withinMs, near } = this.rules;
    const reason = reasonKey(why);
    this.starts = this.starts.filter((s) => at - s.at <= withinMs);
    this.starts.push({ name, reason, at, position: { x: position.x, y: position.y, z: position.z } });
    const same = this.starts.filter((s) => s.name === name && s.reason === reason && apart(s.position, position) <= near);
    if (same.length < starts) return null;
    const found: LoopFinding = { name, why, starts: same.length, seconds: (at - same[0].at) / 1000, at: { x: position.x, y: position.y, z: position.z } };
    this.starts = this.starts.filter((s) => !same.includes(s));
    return found;
  }

  /** The chore found circling at `at` waits from now on. */
  hold(found: LoopFinding, at: number): void {
    this.holds.set(found.name, { until: at + this.rules.holdMs, position: found.at, words: `${found.name} waits: it began ${found.starts} times in ${Math.round(found.seconds)} s round ${place(found.at)} for the same reason` });
  }

  /** Why the chore waits now, or null: its hold is over when its time is, or the bot has left the place. */
  held(name: string, at: number, position: Vec3Like): string | null {
    const hold = this.holds.get(name);
    if (!hold) return null;
    if (at >= hold.until || apart(hold.position, position) > this.rules.leave) {
      this.holds.delete(name);
      return null;
    }
    return hold.words;
  }
}

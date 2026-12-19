// Round 7s (the deaths of z1w-s1 and z1o-open-s7, 2026-11-22): a flight never stands still while it is being hit.
//
// z1w-s1 (52.4 min, the line d6432ed): at night in full gear, the low-health flight under the rock of a hill's foot
// went back along the trail (reflexes.ts retreat): its leg to the trail's far end, 27 across on the hilltop, which only
// the shaft the bot had climbed and dug again led to, was planned whole before the first step (nav.ts stagedGoto, up to
// the plugin's 10 s) with the body's own rules (digging, towers) through the rock; the bot stood with no goal and no
// key for that leg's 6 s and the next one's while a zombie hit it from 0.5 off, 8 hits, dead. The server test
// (stuckFlee7s.itest.ts "z1w") stood 9 s in both reps on the line and died. z1o-open-s7 (294.4 min, an older line):
// the same flight stood 9 s with a zombie at 0.5, 9 hits.
//
// So every flight's leg (sealBehind.ts legWithSeal, the group flight's lookout) is watched: no progress (under
// STALL_MOVE in STALL_MS) with a mob that strikes at hand cuts the leg, and the flight takes
// another way (reflexes.ts flee: from the trail's retreat to the open flight, the next refuge, the next direction; a hit
// alone, with nothing at hand, cuts nothing);
// stood still STALLS_OUT times, out of their reach (a pillar, else the walls). A hit taken standing still in a flight is
// counted and said in its outcome. Pure parts (movedWithin, stalledIn) for the tests.

import type { Bot } from "mineflayer";
import { nearbyEntities, type EntityInfo } from "./observe";
import { shieldKind } from "./shield";

/** A leg that got the bot less than STALL_MOVE in the last STALL_MS stands still. */
export const STALL_MS = 1000;
export const STALL_MOVE = 0.75;
/** A mob that strikes this near (centre to centre) is at hand. */
export const STALL_REACH = 3;
/** A hit taken with the bot moved less than this in the second before is a hit standing still. */
export const STILL_MOVE = 0.5;
/** Stood still this many times in one flight with a mob at hand: out of their reach (a pillar, else the walls). */
export const STALLS_OUT = 2;
/** The positions are noted this often. */
const SAMPLE_MS = 100;

export interface Sample {
  t: number;
  x: number;
  y: number;
  z: number;
}

/** How far the bot got from where it is now (the last sample) in the samples of the last `ms` (pure). */
export function movedWithin(samples: ReadonlyArray<Sample>, now: number, ms: number): number {
  const last = samples[samples.length - 1];
  if (!last) return 0;
  let most = 0;
  for (const s of samples) {
    if (now - s.t > ms) continue;
    most = Math.max(most, Math.hypot(s.x - last.x, s.y - last.y, s.z - last.z));
  }
  return most;
}

/**
 * Whether a leg begun at `legFrom` stands still (pure): it has run STALL_MS at least, and in the last STALL_MS the bot
 * got less than STALL_MOVE from where it is (its samples since the leg began only).
 */
export function stalledIn(samples: ReadonlyArray<Sample>, now: number, legFrom: number, ms = STALL_MS, move = STALL_MOVE): boolean {
  if (now - legFrom < ms) return false;
  const leg = samples.filter((s) => s.t >= legFrom - SAMPLE_MS);
  if (leg.length === 0) return false;
  return movedWithin(leg, now, ms) < move;
}

/**
 * Mobs that strike at hand within STALL_REACH: not the shooters (their kind "projectile": a skeleton, a blaze, a ghast),
 * nor a creeper, which strikes nothing (its fuse is the creeper reflex's, creeper.ts): a flight up a stair from one (7j's
 * "stair", sealAll7j.itest) climbs about a block a second, near STALL_MOVE, and is no flight standing still.
 */
export function mobsAtHand(bot: Bot, within = STALL_REACH): EntityInfo[] {
  return nearbyEntities(bot, { kind: "hostile", maxDistance: within }).filter((e) => !NOT_AT_HAND.has(e.name) && shieldKind((bot.entities[e.id] ?? e) as never) !== "projectile");
}
const NOT_AT_HAND = new Set(["ender_dragon", "creeper"]);

/**
 * One flight's watch (7s): the bot's positions, the hits it takes; `leg()` as each leg begins, `check()` from the leg's
 * lookout. A leg stands still when stalledIn holds and a mob strikes at hand.
 */
export class StallWatch {
  /** Each leg cut for standing still: what it was and how. */
  readonly cuts: string[] = [];
  hits = 0;
  stillHits = 0;
  private samples: Sample[] = [];
  private legFrom = Date.now();
  private legWhat = "the flight";
  private timer: NodeJS.Timeout | null = null;
  private health: number;

  constructor(
    private readonly bot: Bot,
    private readonly atHand: () => EntityInfo[] = () => mobsAtHand(bot)
  ) {
    this.health = bot.health;
  }

  private readonly sample = (): void => {
    const p = this.bot.entity?.position;
    if (!p) return;
    const now = Date.now();
    this.samples.push({ t: now, x: p.x, y: p.y, z: p.z });
    while (this.samples.length > 0 && now - this.samples[0].t > 3000) this.samples.shift();
  };

  private readonly onHealth = (): void => {
    if (this.bot.health < this.health - 0.01 && this.bot.health > 0) {
      this.sample();
      this.hits += 1;
      if (movedWithin(this.samples, Date.now(), 1000) < STILL_MOVE) this.stillHits += 1;
    }
    this.health = this.bot.health;
  };

  start(): this {
    if (this.timer) return this;
    this.health = this.bot.health;
    this.sample();
    this.timer = setInterval(this.sample, SAMPLE_MS);
    this.bot.on("health", this.onHealth);
    return this;
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.bot.removeListener("health", this.onHealth);
  }

  /** A leg begins (its window from now). */
  leg(what: string): void {
    this.sample();
    this.legFrom = Date.now();
    this.legWhat = what;
  }

  /**
   * The words of the stall when the leg stands still with a mob that strikes at hand, noted as a cut; else null. A hit
   * alone (an arrow on a slow climb up a stair, 7j's) is no cut: only counted (stillHits).
   */
  check(): string | null {
    const now = Date.now();
    this.sample();
    if (!stalledIn(this.samples, now, this.legFrom)) return null;
    const mob = this.atHand()[0];
    if (!mob) return null;
    const moved = movedWithin(this.samples, now, STALL_MS);
    const why = `${this.legWhat}: ${moved.toFixed(1)} in ${((now - this.legFrom) / 1000).toFixed(1)} s, ${mob.name} ${mob.distance} off`;
    this.cuts.push(why);
    (this.bot as unknown as { emit(event: string, data: unknown): void }).emit("flight_stall", why);
    // The next leg's window from now.
    this.legFrom = now;
    return why;
  }

  /**
   * 7z: a leg that ended with the bot where it began (no way there on foot, the plan given up at once) while a mob that
   * strikes is at hand: a stall as check()'s, noted and emitted; its words, or null with none at hand.
   */
  cut(what: string): string | null {
    const mob = this.atHand()[0];
    if (!mob) return null;
    const why = `${what}: no way on foot, ${mob.name} ${mob.distance} off`;
    this.cuts.push(why);
    (this.bot as unknown as { emit(event: string, data: unknown): void }).emit("flight_stall", why);
    this.legFrom = Date.now();
    return why;
  }

  get count(): number {
    return this.cuts.length;
  }

  /** What the flight says of it: "" when it never stood still and took no hit standing. */
  text(): string {
    const parts: string[] = [];
    if (this.cuts.length > 0) parts.push(`stood still ${this.cuts.length} time${this.cuts.length === 1 ? "" : "s"} with a mob at hand, another way each time (${this.cuts.slice(0, 3).join("; ")})`);
    if (this.stillHits > 0) parts.push(`hit ${this.stillHits} time${this.stillHits === 1 ? "" : "s"} standing still (of ${this.hits} hits in the flight)`);
    return parts.join("; ");
  }
}

// The bow kept for the End (6h, the owner's word of 2026-11-20): in a run whose goal is the dragon the
// bot must not waste arrows before the End, at least while it has not enough: under a stack (64) the
// bow is locked outside the End (the Nether is done without one anyway). mc.shoot, mc.attack's shots,
// the reflexes that shoot and the blaze cage's thinning from range all leave the bow then, with a
// short reason; in the End it is always free, and outside a dragon run nothing changes. 11k (the owner's word of
// 2026-11-26): the End needs no count of arrows any more (the crystals they do not reach go by hand); the lock stays as
// it is, so that every arrow the run brings is kept for the crystals, and its words ask for no gathering.
// 13o, the owner's word (2026-11-28, after z12g-s7's ghast death: "against ghasts (and only against ghasts) it can be loosened,
// as long as a bow and arrows are carried"): a ghast is no mob the lock keeps the arrows from. A shot at one goes through
// (bowLockReason with the target); the reflexes shoot one only in range with the hit all but sure, from a stand its burst
// does not throw the bot off (ghastBow.ts). Every other mob keeps the lock as before.
import type { Bot } from "mineflayer";
import { countInventory, normalizeDimension } from "../core/worldState";

/** Arrows carried below this, the bow is locked outside the End in a dragon run: a stack, the End's 10 crystals and the dragon with a margin (4l: 13 to 21 arrows took 9 to 10 crystals). */
export const BOW_LOCK_ARROWS = 64;
/** The kinds a bow shoots. */
const ARROWS = ["arrow", "spectral_arrow", "tipped_arrow"];
/** A held-back shot is said at most this often (one event, not one a tick). */
const SAID_AGAIN_MS = 180_000;

interface LockState {
  endRun: boolean;
  saidAt: number;
  report?: (detail: string) => void;
  /** 20g2: when the End run's stronghold was first known (noteStrongholdOn), for the stretch "from the stronghold on". */
  strongholdAt?: number;
}

const states = new WeakMap<object, LockState>();

function stateOf(bot: object): LockState {
  let s = states.get(bot);
  if (!s) {
    s = { endRun: false, saidAt: 0 };
    states.set(bot, s);
  }
  return s;
}

/**
 * The End run's mode: set by the brain at a task's start (the goal names the dragon, brain/endRun.ts) and by tests; off by
 * default. Its habits: this bow lock, the pearl lock (pearlsKept.ts), and since 11l the chicken watcher (chickens.ts) and
 * the hunt of calm endermen (endermen.ts), the owner's word of 2026-11-26.
 */
export function setEndRun(bot: object, on: boolean): void {
  stateOf(bot).endRun = on;
}

export function isEndRun(bot: object): boolean {
  return stateOf(bot).endRun;
}

/**
 * 20g2 (docs/phases/20g2.md), the owner's word of 2026-12-04 (Q10: the 192 blocks "only from the stronghold on"):
 * the stronghold known, marked once and kept (strongholdSearch.ts findStronghold: its point located by the eyes' lines, by an
 * eye that went to it or as a guess with no eye to spare, or its blocks seen on a walk). Not undone by a point put right later
 * (the confirming eye), nor by a death: the stronghold stays known. strongholdOnFor: marked, or in the End (past it).
 */
export function noteStrongholdOn(bot: object): void {
  const s = stateOf(bot);
  if (s.strongholdAt === undefined) s.strongholdAt = Date.now();
}

/** 20g2: the mark dropped (a drill's next search from scratch: strongholdSearch.ts forgetStronghold). */
export function forgetStrongholdOn(bot: object): void {
  stateOf(bot).strongholdAt = undefined;
}

/** 20g2: the End run's stretch from the stronghold on: its point known (noteStrongholdOn), or the bot in the End. */
export function strongholdOnFor(bot: object): boolean {
  if (stateOf(bot).strongholdAt !== undefined) return true;
  return normalizeDimension((bot as Partial<Pick<Bot, "game">>).game?.dimension) === "the_end";
}

/** Where a held-back shot is told (the body's events, as a reflex line). */
export function reportBowLockTo(bot: object, report: (detail: string) => void): void {
  stateOf(bot).report = report;
}

export function arrowsCarried(bot: Pick<Bot, "inventory">): number {
  const inv = countInventory(bot.inventory.slots);
  return ARROWS.reduce((n, a) => n + (inv[a] ?? 0), 0);
}

/** 13o: the mobs the lock leaves the bow free for (the owner's word: ghasts, and only ghasts). */
const LOCK_FREE = new Set(["ghast"]);

/** 13o: whether the lock leaves the bow free against this target whatever the arrows carried (a ghast). */
export function lockFreeFor(target: { name?: string } | string | null | undefined): boolean {
  const name = typeof target === "string" ? target : target?.name;
  return !!name && LOCK_FREE.has(name);
}

/**
 * Why the bow may not shoot now, or null when it may: a dragon run, outside the End, under 64 arrows. 13o: null too at a
 * target the lock leaves free (lockFreeFor: a ghast).
 */
export function bowLockReason(bot: Pick<Bot, "inventory" | "game">, target?: { name?: string } | string | null): string | null {
  if (!stateOf(bot).endRun) return null;
  if (lockFreeFor(target)) return null;
  if (normalizeDimension(bot.game?.dimension) === "the_end") return null;
  const arrows = arrowsCarried(bot);
  if (arrows >= BOW_LOCK_ARROWS) return null;
  return `the bow is kept for the End: in a run for the dragon no arrow is shot outside the End while fewer than ${BOW_LOCK_ARROWS} are carried (${arrows} now): fight with the sword; the arrows are kept for the End's crystals`;
}

/**
 * A use of the bow the lock held back (a reflex's shot, the cage's thinning, an attack's shot at one out
 * of reach): told once in SAID_AGAIN_MS as an event, so the model reads why. Returns the reason, or null
 * when the bow is free.
 */
export function bowHeldBack(bot: Pick<Bot, "inventory" | "game">, use: string, target?: { name?: string } | string | null): string | null {
  const reason = bowLockReason(bot, target);
  if (!reason) return null;
  const s = stateOf(bot);
  if (Date.now() - s.saidAt >= SAID_AGAIN_MS) {
    s.saidAt = Date.now();
    try {
      s.report?.(`${use}: not shot; ${reason}`);
    } catch {
      // a listener's trouble is not the fight's
    }
  }
  return reason;
}

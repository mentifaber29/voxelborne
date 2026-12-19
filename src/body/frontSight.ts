// Round 11v: endermen seen in front, turned to like a player, a look round in the search (docs/phases/11v.md). The owner,
// 2026-11-27, watching z11c-s2r's pearl hunt in a warped forest (translated): "wasn't the fix put in that the
// bot cannot lock its aim onto endermen through walls? It still does that, in the vanilla mode that must not be possible.
// Nor should it lock onto an enderman the instant the server says it can see it, say when it stands behind it. It should
// just turn round to it naturally, not lock on like an aimbot (in the vanilla mode). It should only see endermen in its
// field of view in front, not ones behind it." And: "then it has to look round a lot while searching."
//
// What is here, for the vanilla perception profile only (the other profiles as before):
// - calmSeenInFront: a calm enderman counts as seen (the hunt, the watcher, the walk toward a lone one) only with a part
//   of its body in the view's frustum (sight.ts entityInView: FOV 70 at 16:9) with an open line to it;
// - turnToward: a turn to a point at a hand's speed, eased in and out, at most CALM_TURN_DEG_PER_TICK a tick (aim.ts), for
//   the looks at a calm enderman (the stare, its tracking): no snap of a forced lookAt;
// - sweepHorizon: a slow look round the horizon (SWEEP_DEG at SWEEP_DEG_PER_TICK), stopped as soon as the caller's rule
//   says (an enderman to look at in view): the hunt's walks and waits in a forest look round with it. Every look stays
//   under the gaze guard (gaze.ts), so a look round never meets a calm enderman's eyes.
// Round 20c5 (docs/phases/20c5.md; shotSight.ts shotSightKnobs.lookPause, the owner's answer to 20c4's question 5): the look round
// is no longer cut at a ghast's shot heard out of the view (20c4 cut the program for the turn toward it); it holds while the turn
// toward the shot is made inside the program and the shot is answered (shotSight.ts lookRoundHeld), then goes on, the step the
// turn took made again.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import type { Vec3 } from "vec3";
import { aim, aimAt } from "./aim";
import { sleep, throwIfAborted, type ActionContext } from "./context";
import { angryForBody } from "./gaze";
import { perceptionOf } from "./perception";
import { lookRoundHeld } from "./shotSight";
import { entityInView } from "./sight";

const DEG = Math.PI / 180;

/**
 * The turn to a calm enderman: at most this many degrees a tick at its fastest, eased in and out (a turn of 180 in about
 * 1.2 s, of 60 in 0.45 s, of 20 in 0.15 s); a forced lookAt turns any amount in one tick.
 */
export const CALM_TURN_DEG_PER_TICK = 12;
/** The look round: its turn (90 a second: a slow turn of the head), and how far round (the view's 102 wide covers the rest). */
export const SWEEP_DEG_PER_TICK = 4.5;
export const SWEEP_DEG = 270;
/** Its steps (the caller's rule is asked between them: about every 0.5 s, within the 1.1 s a point stays in view). */
const SWEEP_STEP_DEG = 45;
/** Its pitch: level, a little down (mineflayer's pitch, positive up): the forest's floor from 30 up to 40 down in view. */
export const SWEEP_PITCH = -5 * DEG;

/** Whether the bot's perception is the vanilla profile (11v's rules apply to it only). */
export function vanillaSight(bot: Bot): boolean {
  return perceptionOf(bot).mode === "vanilla";
}

/** A calm enderman: no target (the game's creepy flag), not provoked by the bot. 28a2 (gaze.ts angryForBody): not angry at the bot. */
export function calmEnderman(bot: Bot, entity: Entity): boolean {
  return !angryForBody(bot, entity);
}

/**
 * 11v: whether the profile lets this enderman count as seen by its place in the view: in the vanilla profile a calm one
 * only in front (entityInView); an angry one, and every one in the other profiles, as before (true here).
 */
export function seenInFront(bot: Bot, entity: Entity): boolean {
  if (!vanillaSight(bot) || !calmEnderman(bot, entity)) return true;
  return entityInView(bot, entity);
}

/**
 * The look turned to `point` as a player turns it (aim.ts: forced looks a tick, from the look the server has), eased, at
 * most CALM_TURN_DEG_PER_TICK a tick; resolves once it is there (the number of ticks), or when the signal ends it.
 */
export function turnToward(bot: Bot, point: Vec3, signal?: AbortSignal): Promise<number> {
  return aimAt(bot, point, { perTick: CALM_TURN_DEG_PER_TICK, settle: 0, ease: true, signal });
}

export interface SweepResult {
  /** Degrees turned round. */
  turned: number;
  /** What stopped it early (the caller's rule), or null when it went round. */
  stoppedFor: string | null;
  ms: number;
}

const sweepWay = new WeakMap<Bot, number>();

/** 20c5: how often a look round held for a turn toward a shot heard asks again (ms). */
const HELD_POLL_MS = 50;

/**
 * 20c5 (shotSight.ts lookRoundHeld): the look round held while the turn toward a ghast's or the dragon's shot heard is made inside
 * the program and its shot is answered; true when it was held. Said once a hold as the bot's "sound_turn" (the trace's; nothing in
 * the body listens, no model reads it). Throws only when the context is aborted.
 */
async function heldForShot(ctx: ActionContext): Promise<boolean> {
  const { bot } = ctx;
  if (!lookRoundHeld(bot)) return false;
  const t0 = Date.now();
  while (lookRoundHeld(bot)) await sleep(ctx, HELD_POLL_MS);
  try {
    (bot as unknown as { emit(event: string, data: unknown): void }).emit("sound_turn", `the look round held ${Date.now() - t0} ms for the turn toward a shot heard, then on`);
  } catch {
    // the trace's trouble only
  }
  return true;
}

/**
 * A look round the horizon: from the yaw the body has, SWEEP_DEG round (one way, the other the next time), level a little
 * down, at SWEEP_DEG_PER_TICK, in steps of SWEEP_STEP_DEG; `stop` asked before each step: what it names ends the look
 * round there. Throws only when the context is aborted.
 * 20c5 (shotSight.ts shotSightKnobs.lookPause): held before a step while a turn toward a shot heard is made inside the program
 * (lookRoundHeld), `stop` asked again after it; a step that turn took (a newer aim ends this one's) made again.
 */
export async function sweepHorizon(ctx: ActionContext, stop: (bot: Bot) => string | null, degrees = SWEEP_DEG): Promise<SweepResult> {
  const { bot } = ctx;
  const t0 = Date.now();
  const way = (sweepWay.get(bot) ?? 1) > 0 ? 1 : -1;
  sweepWay.set(bot, -way);
  const yaw0 = bot.entity.yaw;
  let turned = 0;
  while (turned < degrees) {
    throwIfAborted(ctx);
    const why = stop(bot);
    if (why) return { turned, stoppedFor: why, ms: Date.now() - t0 };
    if (await heldForShot(ctx)) continue;
    const step = Math.min(SWEEP_STEP_DEG, degrees - turned);
    await aim(bot, yaw0 + way * (turned + step) * DEG, SWEEP_PITCH, { perTick: SWEEP_DEG_PER_TICK, settle: 0, signal: ctx.signal });
    if (lookRoundHeld(bot)) continue;
    turned += step;
  }
  throwIfAborted(ctx);
  const why = stop(bot);
  return { turned, stoppedFor: why, ms: Date.now() - t0 };
}

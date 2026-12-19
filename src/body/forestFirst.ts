// Round 9g: mc.findFortress stops for a warped forest met in the search while the pearls are short. The owner,
// 2026-11-24 (translated): "in the Nether part he should farm the pearls directly when he finds a warped forest ... it
// makes no sense to walk away from there to find rods first", made clear the same day: "not pearls first, but what is
// found first: if it is a fortress, the fortress with the blaze rods; if in the search for a fortress (which is still
// the task on entering the Nether) he finds a warped forest, he should collect the pearls first." In z7b-s6 (line
// 055c1fa) the bot was in the Nether from 124 min with no rod and no pearl; forests came into sight at 174.1 min (11
// blocks off), 175.2 and 177.7, each inside a findFortress call of 560 s that walked on past them (842 blocks in the
// first). z5d-s4 and z5f-s6 saw forests 11 times each in the search before the model turned to the pearls, 50 to 60
// minutes later.
//
// The search itself (fortressSearch.ts) is not changed: this runs it under a signal of its own and stops it, as a
// reflex's cut does, when warpedForest.ts's forestToStopFor names a forest (the nearest one still to hunt within
// FOREST_AT_HAND, not stopped for before on this visit, the pearls under 14, no fortress found first on this visit, the
// bot not bound out) and no fortress block is in sight (the fortress first when both are). The search's memory keeps
// where it stood (a cut call goes on there, as after a reflex), so after the pearls mc.findFortress() searches on. The
// call then returns at once with stoppedBecause "warped forest" and the hunt's call in `next`. Once a visit for a
// forest: the model may still choose otherwise (the WARPED FOREST line says it again while the forest is at hand).
// The eyes while the search runs: the warped watcher's look in the vanilla profile reads only a look round kept for the
// same cell, and the search's walks look with fewer rays, so in the first server runs the forest was noted only 4 to 5
// blocks off, the bot through it (24 and 30 s, 94 and 110 blocks). Here the profile's own findBlocks for the forest's
// blocks (in sight only; its look goes only into sections that hold them, so nothing to pay with no forest near), at
// most every FOREST_LOOK_MS and longer when it costs more.
import type { Bot } from "mineflayer";
import type { Vec3Like } from "../core/worldState";
import { sleep, throwIfAborted, type ActionContext } from "./context";
import { findFortress, type FindFortressOptions, type FindFortressResult } from "./fortressSearch";
import { stopNavigation } from "./nav";
import { perceivedFindBlocks } from "./perception";
import { afterPearls, forestToStopFor, forestTold, fortressFound, lookForWarped, FOREST_AT_HAND, PEARLS_WANTED, RODS_WANTED, type ForestState } from "./warpedForest";

/** How often the running search asks whether a forest is met (the bot walks some 4 blocks a second). */
export const FOREST_ASK_MS = 1000;
/** Its own look for the forest's blocks at most this often; a look that costs more waits 50 times its cost. */
export const FOREST_LOOK_MS = 2000;
/** A call stopped at its start waits this long first (a program calling it in a loop must not spin the event loop). */
const STOPPED_AT_ONCE_MS = 1000;

/** mc.findFortress's answer when it stopped for a warped forest (9g). */
export interface ForestStopResult {
  found: false;
  stoppedBecause: "warped forest";
  /** The forest met: where it was seen, how far across and which way from here. */
  forest: { at: Vec3Like; distance: number; direction: string };
  /** Ender pearls (eyes counted) and blaze rods carried. */
  pearls: number;
  rods: number;
  seconds: number;
  /** Blocks walked in this call before it stopped (along the ground, sampled twice a second). */
  walked: number;
  position: Vec3Like;
  next: string;
}

export type FortressOrForest = FindFortressResult | ForestStopResult;

const round1 = (n: number): number => Math.round(n * 10) / 10;
const posOf = (bot: Bot): Vec3Like => ({ x: round1(bot.entity.position.x), y: round1(bot.entity.position.y), z: round1(bot.entity.position.z) });

/** The words of the stop (its `next`). Pure. */
export function forestStopNext(s: Pick<ForestState, "pearls" | "rods">): string {
  return `a warped forest met in the fortress search: what is found first comes first (the owner's word), so its pearls now (${s.pearls} of ${PEARLS_WANTED}; rods ${s.rods} of ${RODS_WANTED}): return await mc.pearlHunt() in a program of timeout_seconds 600, again while its stoppedBecause is "time"; ${afterPearls(s.rods)}`;
}

/** A fortress block in sight within the forest's reach: the fortress is met as well, and comes first. */
function fortressInSight(bot: Bot): boolean {
  return perceivedFindBlocks(bot, "nether_brick*", { maxDistance: FOREST_AT_HAND, count: 1 }).length > 0;
}

/** The stop's answer from the forest call. */
function stopResult(bot: Bot, state: ForestState, t0: number, walked: number): ForestStopResult {
  const f = state.forest!;
  return {
    found: false,
    stoppedBecause: "warped forest",
    forest: { at: f.at, distance: Math.round(f.distance), direction: f.direction },
    pearls: state.pearls,
    rods: state.rods,
    seconds: Math.round((Date.now() - t0) / 100) / 10,
    walked: Math.round(walked),
    position: posOf(bot),
    next: forestStopNext(state)
  };
}

/** The forest to stop for now, unless a fortress block is in sight too. */
function stopFor(bot: Bot): ReturnType<typeof forestToStopFor> {
  const call = forestToStopFor(bot);
  return call && !fortressInSight(bot) ? call : null;
}

/**
 * mc.findFortress for the model (9g): the fortress search, stopped for a warped forest met in it (at its start too)
 * while the pearls are short. Every other end is the search's own (a fortress found marks the visit: no stop after it);
 * the program's stop (a reflex, its time) is thrown as ever.
 */
export async function findFortressOrForest(ctx: ActionContext, options: FindFortressOptions = {}): Promise<FortressOrForest> {
  const { bot } = ctx;
  throwIfAborted(ctx);
  const t0 = Date.now();
  const atOnce = (() => {
    try {
      lookForWarped(bot);
      return stopFor(bot);
    } catch {
      return null; // a look that failed: the search begins, and looks again as it goes
    }
  })();
  if (atOnce) {
    forestTold(bot, bot.entity.position);
    bot.emit("forest_first" as never, `findFortress not begun: a warped forest at (${atOnce.sighting.at.x}, ${atOnce.sighting.at.y}, ${atOnce.sighting.at.z}), ${Math.round(atOnce.state.forest!.distance)} off; pearls ${atOnce.state.pearls}, rods ${atOnce.state.rods}` as never);
    await sleep(ctx, STOPPED_AT_ONCE_MS);
    return stopResult(bot, atOnce.state, t0, 0);
  }
  const stop = new AbortController();
  const follow = (): void => stop.abort(ctx.signal.reason);
  ctx.signal.addEventListener("abort", follow, { once: true });
  let call: ReturnType<typeof forestToStopFor> = null;
  // The way walked in this call, as the search measures its own (twice a second, a jump of 12 or more left out).
  let walked = 0;
  let last = bot.entity.position.clone();
  let asked = Date.now();
  let lookAfter = 0;
  const watch = setInterval(() => {
    try {
      const p = bot.entity.position;
      const step = Math.hypot(p.x - last.x, p.z - last.z);
      if (step < 12) walked += step;
      last = p.clone();
      if (call || Date.now() - asked < FOREST_ASK_MS) return;
      asked = Date.now();
      if (Date.now() >= lookAfter) {
        const l0 = Date.now();
        lookForWarped(bot);
        lookAfter = Date.now() + Math.max(FOREST_LOOK_MS, (Date.now() - l0) * 50);
      }
      call = stopFor(bot);
      if (call) stop.abort(`a warped forest met at (${call.sighting.at.x}, ${call.sighting.at.y}, ${call.sighting.at.z}): its pearls first`);
    } catch {
      // the bot gone: the search ends by itself
    }
  }, 500);
  const stopped = (): ForestStopResult => {
    const c = call as NonNullable<typeof call>;
    stopNavigation(bot);
    bot.clearControlStates();
    forestTold(bot, bot.entity.position);
    bot.emit("forest_first" as never, `findFortress stopped after ${Math.round((Date.now() - t0) / 1000)} s and ${Math.round(walked)} blocks: a warped forest at (${c.sighting.at.x}, ${c.sighting.at.y}, ${c.sighting.at.z}), ${Math.round(c.state.forest!.distance)} off; pearls ${c.state.pearls}, rods ${c.state.rods}` as never);
    return stopResult(bot, c.state, t0, walked);
  };
  try {
    const r = await findFortress({ ...ctx, signal: stop.signal }, options);
    if (r.found) fortressFound(bot);
    // A fortress found stands; a search that ended its own way after the stop (a walk failed by it) is the stop.
    return call && !r.found ? stopped() : r;
  } catch (error) {
    if (!call || ctx.signal.aborted) throw error;
    return stopped();
  } finally {
    clearInterval(watch);
    ctx.signal.removeEventListener("abort", follow);
  }
}

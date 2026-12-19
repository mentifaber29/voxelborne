// Round 17b2 (docs/phases/17b2.md), the owner's word of 2026-12-02 on 17b's knock replan ("on ice walking is a little different
// from normal, since one keeps sliding longer even without a movement input; a new planning of the pathfinding will probably be
// the most sensible, since the position changes through sliding even after a stop, or is there a better general solution for
// walking on ice"). Round 17b (iceKnock.ts) answered one case: z17e-s6's low-health flight on a frozen sea, where a zombie's
// blows threw the bot past the plugin's next node and the plugin (mineflayer-pathfinder: a node is reached within 0.35 of it,
// nothing else) walked back to it, toward the zombie; planned again after a knock, in the open flight's legs only.
//
// What is general in it: on ice (friction 0.98: the speed keeps 0.89 a tick, against 0.55 on other ground; a quarter of the
// ground's grip to start, to stop and to turn) a slide carries the bot off the plan, for whatever reason: a blow, a turn of the
// plan taken at a sprint, the plugin's own stop at the end of the walk. Then the plugin's next node can lie behind the bot, and
// it turns round to it. So every walk (nav.ts runGoal: goTo, the flights' legs, the retreat, the body's own walks) is watched over
// ice: the bot on the ground, the plugin following a plan, the next node 0.5 or more off, the bot moving away from it (the slide
// carries it past or off): `mode` "replan" sets the walk's goal again (as runGoal's own replans: planned from where the bot is,
// the plugin's start at its cell, nothing behind it); "skip" takes the nodes the bot has passed off the plan in place (the
// plugin's own pathFromPlayer rule, kept on: no stop), only nodes with nothing to dig or place, at the bot's level. Measured on
// the death's ice and round a corner in the arena (ice17b2.itest.ts): "replan" chosen (section 3 of the record). Only over ice
// (the four slippery blocks under the feet); `mode` "off": the line (17b's knock replan in the open flight then).
// The walk's end needs nothing: the plugin's own stop (fullStop) sets the horizontal speed to 0 and the bot stands where it
// stopped (the drill's walk to a block on the ice ended in its middle in every arm); a brake at the end (the back key against the
// slide) was tried and never acted.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { overIce } from "./iceKnock";

export type DriftMode = "replan" | "skip" | "off";

export const iceDriftKnobs: { mode: DriftMode } = {
  /** A walk whose plan's next node a slide on ice carried the bot past or off: planned again ("replan"), passed nodes dropped ("skip"). */
  mode: ((process.env.ICE_DRIFT ?? "replan").trim().toLowerCase() as DriftMode) || "replan"
};

/** The plugin's own reach of a node (index.js monitorMovement: within 0.35 on x and on z). */
export const NODE_REACH = 0.35;
/** A node this far or farther (across) that the bot moves away from is drift. */
export const DRIFT_NODE = 0.5;
/** The bot's speed (blocks a tick, across) from which it moves at all. */
export const DRIFT_SPEED = 0.05;
/** The cosine between the bot's motion and the way to the node under which it moves away from it (about 100 degrees). */
export const DRIFT_COS = -0.2;
/** Ticks in a row of drift before it is answered (a tick's noise is none). */
export const DRIFT_TICKS = 2;
/** At least this long between two replans of one walk, and at most DRIFT_REPLANS of them. */
export const DRIFT_GAP_MS = 500;
export const DRIFT_REPLANS = 12;

type XZ = { x: number; z: number };

/** Whether the bot at `p` moving at `v` (a tick) drifts from the plan's next node `node` (pure): away from it, and off it. */
export function driftFrom(p: XZ, v: XZ, node: XZ): boolean {
  const dx = node.x - p.x;
  const dz = node.z - p.z;
  const dist = Math.hypot(dx, dz);
  const speed = Math.hypot(v.x, v.z);
  if (dist < DRIFT_NODE || speed < DRIFT_SPEED) return false;
  return (v.x * dx + v.z * dz) / (speed * dist) < DRIFT_COS;
}

/** A node of the plugin's plan as the body reads it. */
export type PlanNode = { x: number; y: number; z: number; toBreak?: unknown[]; toPlace?: unknown[] };

/**
 * How many of the plan's first nodes the bot has passed (pure, "skip"): each one it drifts from, with a node after it, with
 * nothing to dig or place at it or the next, at the bot's level; never the last.
 */
export function nodesPassed(p: { x: number; y: number; z: number }, v: XZ, path: ReadonlyArray<PlanNode>): number {
  let n = 0;
  while (n < path.length - 1) {
    const a = path[n];
    const b = path[n + 1];
    const plain = (q: PlanNode): boolean => (q.toBreak?.length ?? 0) === 0 && (q.toPlace?.length ?? 0) === 0 && Math.abs(q.y - p.y) < 0.6;
    if (!plain(a) || !plain(b) || !driftFrom(p, v, a)) break;
    n += 1;
  }
  return n;
}

/**
 * Watches one walk (runGoal's) over ice: the plugin's plan as it is emitted (its own array: the plugin follows this one), each
 * tick the drift answered by the mode. `stop()` says how often.
 */
export function watchIceDrift(bot: Bot, what: string): { stop: () => { replans: number; skipped: number } } {
  const mode = iceDriftKnobs.mode;
  if (mode === "off") return { stop: () => ({ replans: 0, skipped: 0 }) };
  let path: PlanNode[] | null = null;
  let ticks = 0;
  let last = 0;
  let replans = 0;
  let skipped = 0;
  const lookup = (x: number, y: number, z: number): string | null => bot.blockAt(new Vec3(x, y, z))?.name ?? null;
  const onPlan = (results: { path?: PlanNode[] } | undefined): void => {
    path = Array.isArray(results?.path) ? results.path : null;
  };
  const onTick = (): void => {
    try {
      const e = bot.entity;
      const pf = bot.pathfinder;
      if (!e?.onGround || !path || path.length === 0 || !pf?.goal || pf.isMining() || pf.isBuilding() || !overIce(lookup, e.position)) {
        ticks = 0;
        return;
      }
      const p = e.position;
      const v = { x: e.velocity.x, z: e.velocity.z };
      if (mode === "skip") {
        const n = nodesPassed(p, v, path);
        if (n > 0) {
          path.splice(0, n);
          skipped += n;
          bot.emit("ice_drift" as never, `${what}: slid past ${n} node${n === 1 ? "" : "s"} on ice at ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}: taken off the plan` as never);
        }
        return;
      }
      if (!driftFrom(p, v, path[0])) {
        ticks = 0;
        return;
      }
      ticks += 1;
      if (ticks < DRIFT_TICKS || Date.now() - last < DRIFT_GAP_MS || replans >= DRIFT_REPLANS) return;
      ticks = 0;
      last = Date.now();
      replans += 1;
      bot.emit("ice_drift" as never, `${what}: slid off the plan on ice at ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)} (its next node ${path[0].x.toFixed(1)},${path[0].z.toFixed(1)} behind): planned again from there` as never);
      pf.setGoal(pf.goal);
    } catch {
      // the watch's trouble only
    }
  };
  bot.on("path_update" as never, onPlan as never);
  bot.on("physicsTick", onTick);
  return {
    stop: () => {
      bot.removeListener("path_update" as never, onPlan as never);
      bot.removeListener("physicsTick", onTick);
      return { replans, skipped };
    }
  };
}

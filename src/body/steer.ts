// mount2 (docs/phases/mount2.md), the owner's go of 2026-12-11 after mount1 ("Yes, build the steering"): from the first seat the
// bot moves what it sits in. mount1 left it there: a boat's first seat and a saddled horse stayed where they were, because
// the game leaves their moving to the rider's client and the bot's client moved nothing; mc.goTo got off and walked.
// What the model calls stays mc.goTo: seated in a boat's first seat on the water it rows the boat to the place
// (boatWater.ts rowSeated: the crossing's own ride), on a saddled horse it rides it there (horseRide.ts). One rule for
// both: the vehicle goes as far as it can go toward the place, and the bot stays on it. Where that is short of the place,
// the call fails as a walk does that finds no way, with how far it got and what stops it, and the model says whether it
// gets off and walks: a horse left behind by the body's own choice is lost to it.
// Everywhere else the seat is mount1's: a second seat, a cart, a boat on land and a bare animal are not steered, and a call
// that walks gets off first (mount.ts steerOf, mountKnobs.steer).
import type { Entity } from "prismarine-entity";
import { rowSeated } from "./boatWater";
import { throwIfAborted, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { rideHorseTo } from "./horseRide";
import { steerOf, vehicleOf } from "./mount";
import { roundPos, type GoToOptions, type GoToResult } from "./nav";

const fmt = (p: { x: number; y: number; z: number }): string => `(${Math.floor(p.x)}, ${Math.floor(p.y)}, ${Math.floor(p.z)})`;

/** What a ride that ended short of its place says (pure; model-facing text). */
export function shortOfIt(kind: "row" | "ride", what: string, end: { rode: number; left: number; outcome: string; landing?: { x: number; y: number; z: number } | null; stoppedBy?: string | null; jumpRise?: number }): { code: "unreachable" | "failed" | "timeout"; message: string } {
  const got = `${kind === "row" ? "rowed" : "rode"} the ${what} ${end.rode} blocks`;
  if (end.outcome === "out") return { code: "failed", message: `${got}, then the game took you off it (thrown off, pushed out, or it went under), ${end.left} blocks short of the place` };
  if (end.outcome === "time") return { code: "timeout", message: `${got} in the time given, ${end.left} blocks short of the place; you are still ${kind === "row" ? "in" : "on"} it` };
  if (kind === "row") {
    if (end.landing) return { code: "unreachable", message: `${got} to the bank at ${fmt(end.landing)}, ${end.left} blocks short of the place, which is not on this water. You are still in the boat and look at the land: mc.dismount() sets you onto it, then mc.goTo walks on` };
    return { code: "unreachable", message: `${got}; ${end.left} blocks short of the place the water ends for a boat (it is 1.4 wide), with no bank to land at. You are still in it: mc.dismount() to go on on foot` };
  }
  return {
    code: "unreachable",
    message: `${got}; its way ends ${end.left} blocks short of the place: ${end.stoppedBy ?? "no way on was found"}. A ridden horse takes dry ground and steps of one block, ${(end.jumpRise ?? 0) >= 2 ? `this one jumps up a rise of ${end.jumpRise} at most (straight at it over level ground, onto a top that holds it)` : "this one jumps no higher"}, and it needs room over its rider. You are still on it: mc.dismount() to go on on foot, or ride to another place`
  };
}

/**
 * mc.goTo from a seat the bot steers from: the vehicle rowed or ridden toward the place, the bot still on it at the end.
 * Short of the place: the walk's errors (unreachable, timeout, failed) with what shortOfIt says.
 */
export async function steerTo(ctx: ActionContext, target: { x: number; z: number }, options: GoToOptions = {}): Promise<GoToResult> {
  const { bot } = ctx;
  throwIfAborted(ctx);
  const kind = steerOf(bot);
  const vehicle: Entity | null = vehicleOf(bot);
  if (!kind || !vehicle) throw new ActionError("failed", "nothing to steer: not in a boat's first seat on the water, nor on a saddled horse");
  const what = vehicle.name ?? "vehicle";
  // A boat and a horse stop within a block or so: no nearer than that is asked of them.
  const range = Math.max(1.5, options.range ?? 1);
  const limits = { range, ...(options.timeoutMs ? { timeoutMs: options.timeoutMs } : {}) };
  const end = kind === "row" ? await rowSeated(ctx, vehicle, target, limits) : await rideHorseTo(ctx, vehicle, target, limits);
  throwIfAborted(ctx);
  const rode = { vehicle: what, blocks: end.rode, seconds: end.seconds };
  if (end.left <= range + 0.5 && end.outcome !== "out") return { position: roundPos(bot.entity.position), distance: end.left, rode };
  const said = shortOfIt(kind, what, { rode: end.rode, left: end.left, outcome: end.outcome, landing: "landing" in end ? end.landing : null, stoppedBy: "stoppedBy" in end ? end.stoppedBy : null, jumpRise: "jumpRise" in end ? end.jumpRise : 0 });
  throw new ActionError(said.code, said.message, { rode, left: end.left });
}

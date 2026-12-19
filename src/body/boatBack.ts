// Round 13f, the owner's word (2026-11-28, translated: "after boat rides the boat should be picked up out of
// the water again"): after every ride (goTo's crossing and the flight's, boatWater.ts rowTo; the descent's landing,
// boatDrop.ts descend; the hold on a boat's top, offBoatTop) the boat comes back: hit until it drops, its item taken from
// the water or the shore. The ride's own take-back does that as before; what it leaves (the take-back cut by a reflex,
// as z12c-s7's at 62.1 min: go_below cut it, boat_top's 12 hits did not break the boat, the boat stayed in the water;
// a drop that drifted off; no swim for it with drowned near) is noted (boatDrop.ts leaveBoatBehind) and fetched here
// between programs, once it is safe: the bot's own safety as the clean-up's (tidy.ts notSafeToTidy), no drowned within
// DROWNED_AT_BOAT of the boat, no lava by it. Why it waits is said once a reason; a boat out of the bot's way for good
// (BOAT_FORGET_RANGE, BOAT_FORGET_MS) or gone (broken by another, its drop gone) is given up with its words.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { pickUpNewDrops } from "./blocks";
import { holdsWater } from "./breathing";
import { boatCount, boatsLeftBehind, breakAndPickUp, isBoatDrop, isBoatEntity, noteBoatBack, type LeftBoat } from "./boatDrop";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";
import { runGoal } from "./nav";
import { notSafeToTidy } from "./tidy";

/** A boat (or its drop) left this near is fetched. */
export const BOAT_FETCH_RANGE = 32;
/** Beyond this, or after BOAT_FORGET_MS, it is given up (the bot has gone on). */
export const BOAT_FORGET_RANGE = 96;
export const BOAT_FORGET_MS = 10 * 60_000;
/**
 * A drowned this near the boat (in the water or not): not now (the owner's rule: always away from drowned). 24: the flight's
 * reach in the water (any drowned in sight within it, waterThreats.ts); with 12 waterExit7m's "boatonly" went back into the
 * water at night for the boat its flight had left, a drowned 24 off, and ended in the water.
 */
export const DROWNED_AT_BOAT = 24;
/** Lava this near the boat or its drop: not now (a drop burns in it). */
export const LAVA_AT_BOAT = 2;
/** Fetches that did not bring it back before it is given up. */
export const BOAT_FETCH_TRIES = 3;
/** Gone from where it was, looked at from this near: forgotten. */
const GONE_WITHIN = 12;

type Found = { entity: Entity; kind: "boat" | "drop" };

/** Where the thing left is now: the boat entity, or a boat's drop within 8 of where it was (the boat broken since). */
export function leftNow(bot: Bot, left: LeftBoat): Found | null {
  if (left.kind === "boat" && left.id !== null) {
    const boat = bot.entities[left.id];
    if (boat && isBoatEntity(boat)) return { entity: boat, kind: "boat" };
  }
  const drop = Object.values(bot.entities)
    .filter((e) => isBoatDrop(e) && e.position.distanceTo(left.at) <= 8)
    .sort((a, b) => a.position.distanceTo(left.at) - b.position.distanceTo(left.at))[0];
  return drop ? { entity: drop, kind: "drop" } : null;
}

/** Why the fetch of what lies at `at` waits now, or null. */
export function boatFetchHeld(bot: Bot, at: Vec3): string | null {
  if ((bot as unknown as { vehicle?: unknown }).vehicle) return "riding";
  const unsafe = notSafeToTidy(bot);
  if (unsafe) return unsafe;
  for (const e of Object.values(bot.entities)) {
    if (e?.name !== "drowned" || !e.position) continue;
    const d = e.position.distanceTo(at);
    if (d <= DROWNED_AT_BOAT) return `a drowned ${Math.round(d)} off the boat`;
  }
  const c = at.floored();
  for (let dx = -LAVA_AT_BOAT; dx <= LAVA_AT_BOAT; dx++) {
    for (let dy = -LAVA_AT_BOAT; dy <= 1; dy++) {
      for (let dz = -LAVA_AT_BOAT; dz <= LAVA_AT_BOAT; dz++) if (bot.blockAt(c.offset(dx, dy, dz))?.name === "lava") return "lava by the boat";
    }
  }
  return null;
}

const fmt = (p: { x: number; y: number; z: number }): string => `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`;

/**
 * The fetch wanted now: the nearest boat or drop left within BOAT_FETCH_RANGE that is safe to fetch, or null. The gone and
 * the given up are forgotten with their words; a reason to wait is said once a reason.
 */
export function boatBackWanted(bot: Bot, now = Date.now()): { why: string; left: LeftBoat } | null {
  const list = boatsLeftBehind(bot);
  if (list.length === 0 || !bot.entity) return null;
  const here = bot.entity.position;
  for (let i = list.length - 1; i >= 0; i--) {
    const left = list[i];
    const found = leftNow(bot, left);
    if (found) left.at = found.entity.position.clone();
    const d = left.at.distanceTo(here);
    if (!found && d <= GONE_WITHIN) {
      list.splice(i, 1);
      noteBoatBack(bot, `the boat left at ${fmt(left.at)} is gone from there (taken, or broken and its drop gone): ${boatCount(bot)} carried`);
    } else if (d > BOAT_FORGET_RANGE || now - left.since > BOAT_FORGET_MS) {
      list.splice(i, 1);
      noteBoatBack(bot, `the boat left at ${fmt(left.at)} given up: ${d > BOAT_FORGET_RANGE ? `${Math.round(d)} blocks off` : "not fetched in 10 min"}`);
    }
  }
  const near = list.filter((l) => l.at.distanceTo(here) <= BOAT_FETCH_RANGE).sort((a, b) => a.at.distanceTo(here) - b.at.distanceTo(here))[0];
  if (!near) return null;
  const held = boatFetchHeld(bot, near.at);
  if (held) {
    if (near.held !== held) {
      near.held = held;
      noteBoatBack(bot, `the boat left at ${fmt(near.at)} not fetched yet: ${held}`);
    }
    return null;
  }
  return { why: `the ${near.kind === "boat" ? "boat" : "boat's drop"} a ride left at ${fmt(near.at)} (${near.why}), ${Math.round(near.at.distanceTo(here))} blocks away`, left: near };
}

/** Fetches what a ride left: to it, the boat broken and its drop taken, or the drop taken. What it did, for the reflex's line. */
export async function fetchBoatBack(ctx: ActionContext, left: LeftBoat): Promise<string> {
  const { bot } = ctx;
  const list = boatsLeftBehind(bot);
  const forget = (): void => {
    const k = list.indexOf(left);
    if (k >= 0) list.splice(k, 1);
  };
  const before = boatCount(bot);
  const found = leftNow(bot, left);
  if (!found) {
    forget();
    return `the boat left at ${fmt(left.at)} is gone`;
  }
  const where = found.entity.position.clone();
  // Where the fetch began (on land, as a rule): back out of the water toward it after (waterExit7m's "boatonly").
  const start = bot.entity.position.clone();
  // To it first (in the water the walk swims): the boat's break walks to it within 6 s only.
  await runGoal(ctx, new goals.GoalNear(where.x, where.y, where.z, 2), 20000, "to the boat a ride left").catch((error: unknown) => {
    if (error instanceof ActionError && error.code === "aborted") throw error;
  });
  if (found.kind === "boat" && bot.entities[found.entity.id]) {
    await breakAndPickUp(ctx, found.entity, before + 1).catch((error: unknown) => {
      if (error instanceof ActionError && error.code === "aborted") throw error;
    });
  } else {
    const drop = bot.entities[found.entity.id] ?? found.entity;
    const others = new Set(Object.values(bot.entities).filter((e) => e.name === "item" && e.id !== drop.id).map((e) => e.id));
    await pickUpNewDrops(ctx, drop.position, others).catch((error: unknown) => {
      if (error instanceof ActionError && error.code === "aborted") throw error;
    });
  }
  // Out of the water again where the fetch took the bot into it (swim.ts outOfWater, toward where it began).
  if (holdsWater(bot.blockAt(bot.entity.position.floored())) || holdsWater(bot.blockAt(bot.entity.position.offset(0, 1, 0).floored()))) {
    const { outOfWater } = await import("./swim");
    const out = await outOfWater(ctx, { x: start.x, y: start.y, z: start.z }).catch((error: unknown) => {
      if (error instanceof ActionError && error.code === "aborted") throw error;
      return null;
    });
    if (out) noteBoatBack(bot, `after the boat: ${out}`);
  }
  const back = boatCount(bot) > before;
  left.tries = (left.tries ?? 0) + (back ? 0 : 1);
  if (back || left.tries >= BOAT_FETCH_TRIES) forget();
  const words = back
    ? `the boat a ride left at ${fmt(where)} fetched back (${boatCount(bot)} carried)`
    : `the boat a ride left at ${fmt(where)} not fetched (try ${left.tries} of ${BOAT_FETCH_TRIES}${left.tries >= BOAT_FETCH_TRIES ? ": given up" : ""}; ${boatCount(bot)} carried)`;
  noteBoatBack(bot, words);
  return words;
}

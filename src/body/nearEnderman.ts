// near1, the owner's words (2026-12-16, translated), after meal1's look at tobycm9's run 13, where the pearl hunt took one
// calm enderman in 17 of those it had in view: "Why is there a rule against groups at all? I want many endermen, so that the
// pearls come as fast as possible. ... An enderman in a tight group can be struck on its own with a jump blow, so that only it
// is hit. Hidden eyes are no reason to leave one either: with a straight way to it, walk there and strike it; that is what the
// warped forest is for. Hurt in the last 10 seconds should not count when the health is full. The narrow place and the lava
// near are right for not looking at one there, but seeing one there it can walk to it and strike it, or step away from the
// edge or the lava and then look at one further off. ... For far ones the look is fine, for near ones it is not needed."
//
// What held the hunt back in run 13 (4615 to 6492 s, outside fights; docs/phases/meal1.md, section 2.7): with a calm one within
// 64 in view it took one in 17 of 258 samples; the rest: a group 41 %, a narrow place 24 %, its eyes hidden 12 %, hurt within
// 10 s 8 %, lava near 6 %. In 60 of the 149 group refusals every neighbour of the target was hidden from the bot.
//
// Each rule, why it was there and why it may go (as the 1.21.11 game behaves, docs/phases/near1.md):
// - The group (6k, after 5f's r2 death: an enderman fought with a stone sword with a second one 1.2 blocks off). A hurt
//   enderman calls no other (it alerts none of its kind when hurt, unlike a zombified piglin); no sword's sweep is
//   made with an enderman beside the target (neutralSwing.ts, nm1: the blow off the ground, which the game never sweeps from:
//   it sweeps only from a full blow on the ground that is no critical and no sprint's); and a look in one's eyes is held off
//   every other's eyes (gaze.ts). `group`: one in a group is taken as one alone.
// - Its eyes (11v: the stare needs them). `near`: one within NEAR_WITHIN that the bot sees some of in front is walked to on
//   foot and struck (approachCalm, no look in its eyes); one further off is looked at as before, its eyes needed.
// - Hurt lately (tidy.ts's rule of the cleanup among blazes, 5l). `hurtFull`: at full health a hurt of the last 10 s holds
//   no hunt; under it, as before. Another mob that hit the bot still holds it (endermen.ts othersHostile, 30 s).
// - A narrow place and lava near (10l): never a look in its eyes there, as before. `near`: a near one is walked to when its
//   own place is clear (strikePlaceAt at its feet), and the first blow is struck only where the bot's own footing is wide with
//   no lava about; `stepOff`: for a far one the hunt first steps off the edge or away from the lava (stepOffStand,
//   pearlHunt.ts), then looks.
// nearKnobs: NEAR1=off (or line) every one off, the line before the round; a comma list ("group,near") only those on.
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { onFootMovements } from "./blastFloor";
import { sleep, type ActionContext } from "./context";
import { ComingWatch, endermanKnown, narrowFootingAt, LOST_MS } from "./endermanFight";
import { ActionError } from "./errors";
import { angryForBody } from "./gaze";
import { isDead } from "./threats";
import { safetyOf, unsafeReason } from "./tidy";
import { entityInReach } from "./vanilla";

export interface NearKnobs {
  /** One in a group taken as one alone (false: 6k's group rule). */
  group: boolean;
  /** One within NEAR_WITHIN walked to and struck, its eyes not needed (false: the stare, the eyes needed). */
  near: boolean;
  /** At full health a hurt of the last 10 s holds no hunt (false: tidy.ts's rule as it is). */
  hurtFull: boolean;
  /** The hunt steps off a narrow place or away from lava before it looks at a far one (false: it walks on after its wait). */
  stepOff: boolean;
}

const ALL: ReadonlyArray<keyof NearKnobs> = ["group", "near", "hurtFull", "stepOff"];

/** NEAR1: unset or "on" every part on; "off" or "line" none; a comma list those named. */
export function nearKnobsOf(value: string | undefined): NearKnobs {
  const v = (value ?? "on").trim().toLowerCase();
  if (v === "" || v === "on") return { group: true, near: true, hurtFull: true, stepOff: true };
  if (v === "off" || v === "line") return { group: false, near: false, hurtFull: false, stepOff: false };
  const named = new Set(v.split(",").map((s) => s.trim()));
  return Object.fromEntries(ALL.map((k) => [k, named.has(k.toLowerCase()) || named.has(k)])) as unknown as NearKnobs;
}

export const nearKnobs: NearKnobs = nearKnobsOf(process.env.NEAR1);

/**
 * A calm enderman this near is walked to and struck, not looked in the eyes. 16 at first (13i's walk to an angry one reaches
 * as far); 24 since near1c, the owner's word after near1b: in run 13's real forest the pair up the slope, 16 off and more once
 * the bot had moved, was looked at from afar and was the slow part in both arms.
 */
export const NEAR_WITHIN = 24;
/** Full health: a hurt of the last 10 s holds no hunt at this or more (`hurtFull`). */
export const FULL_HEALTH = 20;
/** The walk to it: its distance not this much shorter within NEAR_STALL_MS, it is not got to. */
export const NEAR_STALL_BY = 1;
export const NEAR_STALL_MS = 3000;
/** The walk to it ends after this, plus NEAR_WALK_PER_BLOCK_MS for each block it was off at the start. */
export const NEAR_WALK_MS = 4000;
export const NEAR_WALK_PER_BLOCK_MS = 600;
/** The step off a narrow place or away from lava: a stand this far at most across (and 2 at least), 2 up or down. */
export const STEP_OFF_MAX = 6;
export const STEP_OFF_MIN = 2;
export const STEP_OFF_DY = 2;

type BlockLookup = (p: Vec3) => { name: string; boundingBox: string } | null;

/** Whether a hurt of the last 10 s still counts at this health (`hurtFull`: not at full health). Pure. */
export function hurtCounts(health: number, knobs: Pick<NearKnobs, "hurtFull"> = nearKnobs): boolean {
  return !(knobs.hurtFull && health >= FULL_HEALTH);
}

/**
 * The hunt's safety (tidy.ts's rule, the cleanup's and the gathering's): why it is not safe to take an enderman on now, or
 * null; with `hurtFull` a hurt of the last 10 s left out at full health.
 */
export function notSafeToHunt(bot: Bot, knobs: Pick<NearKnobs, "hurtFull"> = nearKnobs): string | null {
  if (!bot.entity) return "not in the world";
  const s = safetyOf(bot);
  return unsafeReason(hurtCounts(s.health, knobs) ? s : { ...s, msSinceHurt: Number.POSITIVE_INFINITY });
}

/** Lava within `radius` across of a place (floored), from 2 below to 1 above (endermen.ts lavaNear's reading). Pure but for the lookup. */
export function lavaWithin(lookup: (p: Vec3) => { name: string } | null, at: Vec3Like, radius: number): boolean {
  const x = Math.floor(at.x);
  const y = Math.floor(at.y);
  const z = Math.floor(at.z);
  for (let dy = -2; dy <= 1; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        if (lookup(new Vec3(x + dx, y + dy, z + dz))?.name === "lava") return true;
      }
    }
  }
  return false;
}

/**
 * Why a fight at `at` (feet) is not to be had there, or null: lava within `lavaRadius` (the judge's LAVA_CLEAR), or a narrow
 * footing (10l's narrowFootingAt: lava or a drop the health does not outlive beside the feet, an edge). Read at the bot's
 * feet before its first blow, and at a near one's feet before it is walked to. Pure but for the lookup.
 */
export function strikePlaceAt(lookup: BlockLookup, at: Vec3Like, health: number, lavaRadius: number): string | null {
  if (lavaWithin(lookup, at, lavaRadius)) return "lava near";
  const narrow = narrowFootingAt(lookup, at, health);
  return narrow ? `a narrow place: ${narrow}` : null;
}

function passable(block: { name: string; boundingBox: string } | null): boolean {
  return !!block && block.boundingBox === "empty" && !/lava|fire|water|portal|cobweb|powder_snow/.test(block.name);
}

/**
 * `stepOff`: the nearest stand STEP_OFF_MIN to `max` across from `feet` (STEP_OFF_DY up or down) where a fight is to be had
 * (a full floor, room for the body, strikePlaceAt clear), the cost its distance and half its height; null when none. Pure but
 * for the lookup.
 */
export function stepOffStand(lookup: BlockLookup, feet: Vec3Like, health: number, lavaRadius: number, max = STEP_OFF_MAX): Vec3Like | null {
  const fx = Math.floor(feet.x);
  const fy = Math.floor(feet.y + 0.2);
  const fz = Math.floor(feet.z);
  let best: { at: Vec3Like; cost: number } | null = null;
  for (let dx = -max; dx <= max; dx++) {
    for (let dz = -max; dz <= max; dz++) {
      const d = Math.hypot(dx, dz);
      if (d < STEP_OFF_MIN || d > max) continue;
      for (let dy = -STEP_OFF_DY; dy <= STEP_OFF_DY; dy++) {
        const cost = d + 0.5 * Math.abs(dy);
        if (best && cost >= best.cost) continue;
        const cell = new Vec3(fx + dx, fy + dy, fz + dz);
        if (lookup(cell.offset(0, -1, 0))?.boundingBox !== "block") continue;
        if (!passable(lookup(cell)) || !passable(lookup(cell.offset(0, 1, 0)))) continue;
        if (strikePlaceAt(lookup, { x: cell.x + 0.5, y: cell.y, z: cell.z + 0.5 }, health, lavaRadius)) continue;
        best = { at: { x: cell.x, y: cell.y, z: cell.z }, cost };
      }
    }
  }
  return best?.at ?? null;
}

/** Whether a calm enderman at `distance` is walked to and struck rather than looked at (`near`). Pure. */
export function walkedTo(distance: number, calm: boolean, knobs: Pick<NearKnobs, "near"> = nearKnobs): boolean {
  return knobs.near && calm && distance <= NEAR_WITHIN;
}

/**
 * `near`: walks on foot (no block placed: blastFloor.ts onFootMovements) to a calm enderman until it is in the sword's reach,
 * following it as it moves (GoalFollow), its eyes never looked into (the walk's looks are the walk's, gaze.ts keeps them off
 * every calm one's eyes). Null when it is in reach or turned angry (the fight next); else why it was not got to: gone, out of
 * the profile's knowledge LOST_MS (vanilla: in sight, heard, its hit), its distance not NEAR_STALL_BY shorter within
 * NEAR_STALL_MS, or the walk's time over.
 */
export async function approachCalm(ctx: ActionContext, entity: Entity): Promise<string | null> {
  const { bot } = ctx;
  const start = entity.position.distanceTo(bot.entity.position);
  const until = Date.now() + NEAR_WALK_MS + NEAR_WALK_PER_BLOCK_MS * start;
  const coming = new ComingWatch(NEAR_STALL_BY, NEAR_STALL_MS);
  const usual = bot.pathfinder?.movements;
  let walking = false;
  let lastKnown = Date.now();
  const t0 = Date.now();
  const took = (): string => `${Math.round((Date.now() - t0) / 100) / 10} s`;
  try {
    while (true) {
      if (ctx.signal.aborted) throw new ActionError("aborted", String(ctx.signal.reason ?? "aborted"));
      if (!bot.entities[entity.id] || isDead(bot, entity)) return `gone while walked to (${took()})`;
      if (entityInReach(bot, entity).ok || angryForBody(bot, entity)) return null;
      const now = Date.now();
      if (endermanKnown(bot, entity, now)) lastKnown = now;
      else if (now - lastKnown > LOST_MS) return `out of sight ${Math.round(LOST_MS / 1000)} s while walked to: not followed through the rock`;
      const d = entity.position.distanceTo(bot.entity.position);
      if (coming.stalled(d, now)) return `walked toward it ${took()}, it ${Math.round(d)} off and no nearer`;
      if (now > until) return `walked toward it ${took()}, not got to (${Math.round(d)} off)`;
      if (!walking && usual) {
        walking = true;
        bot.pathfinder.setMovements(onFootMovements(usual));
        bot.pathfinder.setGoal(new goals.GoalFollow(entity, 2), true);
      }
      await sleep(ctx, 100);
    }
  } finally {
    if (walking) {
      bot.pathfinder.setGoal(null);
      if (usual) bot.pathfinder.setMovements(usual);
    }
  }
}

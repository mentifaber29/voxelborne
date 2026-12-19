// Round 13o, the owner's word (2026-11-28, translated): "that a ghast may also be shot with bow and arrows when
// it is in range and one would all but surely hit it? So far there is a bow lock for the End run to save arrows; against
// ghasts (and only against ghasts) it can be loosened as long as a bow and arrows are carried. This would cut the ghast deaths
// a lot, and is the best fix for ghast deaths."
//
// z12g-s7 (snap-09d23ace, 104.0 min, "tried to swim in lava"): the fortress search's walk towered the bot 4 up over the lava
// sea's rim and bridged south from there one block wide, 10 over the sea; a ghast 50 off to the north-north-east, heard there
// for 100 s, fired; its fireball struck the bot on the bridge's end (the shield down beside the walk, no reaction: 8w's
// rule), the burst threw it 4.2 south off the end into the sea, dead 4.4 s on. Its own fix is the edge step's (edgeStep.ts);
// this is the owner's: a ghast the bot can hit is shot down, the stand chosen as a player chooses it.
//
// The rule (the reflex shoot_ghast, reflexes.ts; bowLock.ts leaves the bow free against a ghast in every run):
// - a bow and arrows carried; a ghast the bot knows of (mobKnown.ts), alive, its middle within GHAST_BOW_REACH (40, the owner's
//   choice; GHAST_SURE_REACH 24 is the range the series measured all but sure) of the bow;
// - the shot's line (sureShotWhy): the low arc clear of blocks to the ghast's middle and to SURE_SIDE round it across and
//   up and down (an arrow off by that still enters its box, 4 wide and grown 0.3; the bow's spread at 40 is under 0.7), no
//   neutral in the line (archery.ts neutralInLine): what the measured hits per arrow by range say (docs/phases/13o.md);
// - the stand (ghastStandWhy): on the ground, out of fire and lava, on a floor a burst does not take over a deadly drop
//   (blastFloor.ts floorGivesWay), where an open hit's push from the ghast (the bow drawn holds the hand: no shield) carries the
//   bot over no deadly edge within OPEN_HIT_KEEP (11n's reading, fightEdge.ts pushCarriesOver): not at the rim over the lava
//   where z12g-s7 and z10z-s1 (11n) were thrown off. A stand that fails it: a step to one within GHAST_STAND_REACH that passes
//   it and has the sure line (archery.ts shootingSpots, a walk only), else no shot (the program walks on: 8w);
// - no fireball of its due at the bot within GHAST_DRAW_S (the draw would take the hit: the dodge's first, 8w, 10v);
// - the rest as before: one that cannot be hit is ignored and the bot keeps moving (8w); a ball hit back only with no way
//   out (10h, 12b); every other mob keeps the lock.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { ARROW_SPEED, aimAt, holdsBowAndArrows, neutralInLine, pathClear, shootOnce, shootingSpots, stepMovements } from "./archery";
import { floorGivesWay, ghastShots, resistanceOf, type Resistance } from "./blastFloor";
import { throwIfAborted, type ActionContext } from "./context";
import { pushCarriesOver } from "./fightEdge";

type BlockLookup = (p: Vec3) => { name: string; boundingBox: string } | null;
import { OPEN_HIT_KEEP } from "./ghastDodge";
import { runGoal } from "./nav";
import { bigShotHeard } from "./shotSight";
import { watchDeath } from "./threats";

/**
 * 13o: the range within which the hit was "all but sure" as measured (95 % or more of the arrows). 13o's range series (ghastBow13o.itest
 * "range": a fresh live ghast at each arrow, its own drift under way, 0.16 to 0.26 blocks a tick, not shooting, the reflexes
 * off; docs/phases/13o.md 5.3), by the range at the release: within 24, 34 hits of 35 arrows; 25 to 32, 24 of 34; 33 to 40,
 * 21 of 23; 41 to 64, 32 of 43 (a ghast that turns in the arrow's flight is missed). At z12g-s7's place, with the reach at 40,
 * 9 of 9 arrows hit from 29 to 42 off. The measured figure, not the reach the bot shoots from (GHAST_BOW_REACH).
 */
export const GHAST_SURE_REACH = 24;
/**
 * 13o: the furthest a ghast's middle is shot at from the bow, the owner's choice (2026-11-29, "40 blocks"), given
 * the range series: from 25 to 40 about 4 arrows in 5 hit (45 of 57), within 24 all but every one (GHAST_SURE_REACH).
 */
export const GHAST_BOW_REACH = 40;
/**
 * 13o: the knobs: the reach a ghast is shot from (GHAST_BOW_REACH in the environment, default GHAST_BOW_REACH).
 * 9t2 (docs/phases/9t2.md; ghastDeadEnd9t's turns): `heardDue` (GHAST_BOW_HEARD_DUE, default on): a ghast's shot heard whose
 * fireball is not seen yet (shotSight.ts bigShotHeard, 20c4) counts as a fireball due (ballDueWhy): no draw begins under it. Off:
 * the line, 13o's rule as written when every fireball was read from its spawn (before 20c4's vanilla sight).
 */
export const ghastBowKnobs = {
  reach: Number(process.env.GHAST_BOW_REACH ?? GHAST_BOW_REACH),
  heardDue: (process.env.GHAST_BOW_HEARD_DUE ?? "on").trim().toLowerCase() !== "off"
};
/** Across and up and down round the ghast's middle that the arrow's arc must find clear too (its box 4 wide, grown 0.3). */
export const SURE_SIDE = 1.2;
/** Arrows in one answer at most: a ghast has 10 health, a full draw's arrow does 6 to 11. */
export const GHAST_ARROWS = 3;
/** A fireball due at the bot sooner than this: no draw begins (a draw is 1.15 s, the release a tick after). */
export const GHAST_DRAW_S = 1.4;
/** How far a stand that passes is looked for when the bot's own does not (a walk only, no dig, no block placed). */
export const GHAST_STAND_REACH = 3;
/** The reaction's limit: a step to a stand and three arrows, each a draw and its flight. */
export const SHOOT_GHAST_MS = 14000;
const STAND_STEP_MS = 5000;
const EYE_HEIGHT = 1.62;
const LAUNCH_BELOW_EYES = 0.1;
/** A ghast's eyes over its feet (10z's drill; blastFloor.ts and ghastAway.ts read them the same). */
const GHAST_EYE = 2.6;
const BURNING = new Set(["fire", "soul_fire", "lava", "campfire", "soul_campfire", "magma_block"]);

/** The ghast's middle. */
function middleOf(ghast: Pick<Entity, "position" | "height">): Vec3 {
  return ghast.position.offset(0, (ghast.height ?? 4) / 2, 0);
}

/** The bow's launch point for a body whose feet are at `feet`. */
export function launchAt(feet: Vec3Like): Vec3 {
  return new Vec3(feet.x, feet.y + EYE_HEIGHT - LAUNCH_BELOW_EYES, feet.z);
}

/**
 * 13o: why a stand at `feet` is no place to shoot a ghast from (null: it is one), pure but for the lookups: in the air, in or
 * on fire or lava (the body's cells and the floor), one weak layer a burst takes over a deadly drop or lava (floorGivesWay),
 * or an open hit's push from the ghast's `eyes` through the stand carries the bot over a deadly edge within OPEN_HIT_KEEP.
 */
export function ghastStandWhy(lookup: BlockLookup, resistance: Resistance, feet: Vec3Like, eyes: Vec3Like, health: number, onGround = true): string | null {
  if (!onGround) return "not on the ground";
  const x = Math.floor(feet.x);
  const y = Math.floor(feet.y + 0.01);
  const z = Math.floor(feet.z);
  for (const dy of [-1, 0, 1]) {
    const name = lookup(new Vec3(x, y + dy, z))?.name ?? "";
    if (BURNING.has(name)) return `${name} ${dy < 0 ? "under the feet" : "at the body"}`;
  }
  const weak = floorGivesWay(lookup, resistance, feet, health);
  if (weak) return `a burst takes the floor (one weak layer over ${weak.lava ? "lava" : `a drop of ${weak.fall}`})`;
  if (pushCarriesOver(lookup, feet, { x: feet.x - eyes.x, z: feet.z - eyes.z }, health, OPEN_HIT_KEEP)) return `an open hit's push from the ghast carries the bot over a deadly edge within ${OPEN_HIT_KEEP}`;
  return null;
}

/** The ghast's eyes. */
export function ghastEyes(ghast: Pick<Entity, "position">): Vec3 {
  return ghast.position.offset(0, GHAST_EYE, 0);
}

/**
 * 13o: why no shot is taken from the launch point `from` (null: it is taken): the ghast's middle beyond the reach
 * (ghastBowKnobs.reach, GHAST_BOW_REACH 40), the low arc blocked to its middle or to SURE_SIDE round it (across both ways, up, down), or a neutral
 * in the line.
 */
export function sureShotWhy(bot: Bot, ghast: Entity, from: Vec3): string | null {
  const middle = middleOf(ghast);
  const distance = from.distanceTo(middle);
  if (distance > ghastBowKnobs.reach) return `${Math.round(distance)} off, beyond the ${ghastBowKnobs.reach} a ghast is shot from`;
  const across = new Vec3(-(middle.z - from.z), 0, middle.x - from.x);
  const len = across.norm();
  const side = len > 1e-6 ? across.scaled(SURE_SIDE / len) : new Vec3(SURE_SIDE, 0, 0);
  const points = [middle, middle.plus(side), middle.minus(side), middle.offset(0, SURE_SIDE, 0), middle.offset(0, -SURE_SIDE, 0)];
  for (const p of points) {
    const aim = aimAt(from, p, { x: 0, y: 0, z: 0 }, ARROW_SPEED, 0, "low");
    if (!aim || !pathClear(bot, from, aim, ghast)) return p === middle ? "no clear arc to its middle" : `the arc ${SURE_SIDE} round its middle not clear`;
  }
  const neutral = neutralInLine(bot, ghast, middle);
  if (neutral) return `a ${neutral.name} in the line`;
  return null;
}

/**
 * 13o: a fireball due at the bot sooner than GHAST_DRAW_S, as its words, or null.
 * 9t2 (docs/phases/9t2.md; ghastBowKnobs.heardDue): or a ghast's shot heard whose fireball is not seen yet. In the vanilla
 * profile (20c4) a fireball counts only once seen; at ghastDeadEnd9t's dead end the chore's give-way to the shot heard left the
 * head free, and shoot_ghast's draw began 0.25 s later, before the turn brought the fireball into the view: it burst at the bot
 * standing with the bow drawn, where the turn would have brought ghast_away's walk out of its sight.
 */
export function ballDueWhy(bot: Bot, now = Date.now()): string | null {
  const due = ghastShots(bot, now).find((s) => s.fireball !== null && s.eta < GHAST_DRAW_S);
  if (due) return `a fireball due in ${due.eta.toFixed(1)} s`;
  const heard = ghastBowKnobs.heardDue ? bigShotHeard(bot, now) : null;
  return heard && heard.family === "ghast" ? `a ghast's shot heard ${Math.round(heard.distance)} off, its fireball unseen` : null;
}

export interface GhastToShoot {
  id: number;
  distance: number;
  /** The stand to step to first (none: from where the bot stands). */
  stand: Vec3 | null;
  why: string;
}

/**
 * 13o: the ghast to shoot now and from where, or null (the reflex's decision; reflexes.ts gives the rest of the gate: no
 * fight, no mob at hand, the health over the flight's, not sealed, the hand free, not in the cage). A bow and arrows carried;
 * among the ghasts the bot knows of (`known`), the nearest whose hit is sure from the bot's stand when that stand passes,
 * else from a stand within GHAST_STAND_REACH that passes; no fireball due within GHAST_DRAW_S.
 */
export function ghastToShoot(bot: Bot, known: (e: Entity) => boolean, now = Date.now()): GhastToShoot | null {
  if (!bot.entity?.position || !holdsBowAndArrows(bot)) return null;
  const feet = bot.entity.position;
  const from = launchAt(feet);
  const ghasts = Object.values(bot.entities)
    .filter((e): e is Entity => !!e?.position && e.name === "ghast" && e.id !== bot.entity.id && known(e) && ((e as { health?: number }).health ?? 1) > 0)
    .map((e) => ({ e, d: from.distanceTo(middleOf(e)) }))
    .filter((g) => g.d <= ghastBowKnobs.reach + GHAST_STAND_REACH)
    .sort((a, b) => a.d - b.d);
  if (ghasts.length === 0) return null;
  if (ballDueWhy(bot, now)) return null;
  const lookup: BlockLookup = (p) => bot.blockAt(p);
  const resistance = resistanceOf(bot);
  const inLiquid = (bot.entity as { isInWater?: boolean; isInLava?: boolean }).isInWater || (bot.entity as { isInLava?: boolean }).isInLava || !!(bot as unknown as { vehicle?: unknown }).vehicle;
  if (inLiquid) return null;
  for (const { e, d } of ghasts) {
    const eyes = ghastEyes(e);
    const standHere = ghastStandWhy(lookup, resistance, feet, eyes, bot.health, bot.entity.onGround);
    if (!standHere && !sureShotWhy(bot, e, from)) return { id: e.id, distance: Math.round(d), stand: null, why: `a ghast ${Math.round(d)} off, in the bow's reach with its arc clear, the stand clear of its burst's push` };
    if (!bot.entity.onGround) continue;
    // The stand chosen as a player chooses it: a step to one that passes and has the sure line.
    const spot = shootingSpots(bot, e, GHAST_STAND_REACH).find((s) => {
      const at = new Vec3(s.cell.x + 0.5, s.cell.y, s.cell.z + 0.5);
      return !ghastStandWhy(lookup, resistance, at, eyes, bot.health) && !sureShotWhy(bot, e, launchAt(at));
    });
    if (spot) return { id: e.id, distance: Math.round(d), stand: spot.cell, why: `a ghast ${Math.round(d)} off, in the bow's reach with its arc clear from (${spot.cell.x}, ${spot.cell.y}, ${spot.cell.z}); here ${standHere ?? sureShotWhy(bot, e, from)}` };
  }
  return null;
}

/**
 * 13o: the reflex's answer: the step to the stand chosen (a walk only: no dig, no block placed, a drop of 2 at most), then up to
 * GHAST_ARROWS full draws at the ghast while it lives and before each the hit sure, the stand passing and no fireball due
 * (archery.ts shootOnce: the lead from its drift over the draw). Its words.
 */
export async function shootGhast(ctx: ActionContext, plan: GhastToShoot): Promise<string> {
  const { bot } = ctx;
  const first = bot.entities[plan.id];
  if (!first) return "the ghast is gone";
  const said: string[] = [];
  if (plan.stand) {
    const usual = bot.pathfinder.movements;
    bot.pathfinder.setMovements(stepMovements(usual));
    try {
      await runGoal(ctx, new goals.GoalBlock(plan.stand.x, plan.stand.y, plan.stand.z), STAND_STEP_MS, `a step to (${plan.stand.x}, ${plan.stand.y}, ${plan.stand.z}) to shoot the ghast from`);
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      return `no step to (${plan.stand.x}, ${plan.stand.y}, ${plan.stand.z}): ${error instanceof Error ? error.message.slice(0, 100) : String(error)}`;
    } finally {
      bot.pathfinder.setMovements(usual);
    }
    said.push(`stepped to (${plan.stand.x}, ${plan.stand.y}, ${plan.stand.z})`);
  }
  const death = watchDeath(bot, first);
  let shots = 0;
  let hits = 0;
  try {
    while (shots < GHAST_ARROWS) {
      throwIfAborted(ctx);
      const ghast = bot.entities[plan.id];
      if (death.dead()) break;
      if (!ghast || death.gone()) return `${said.length > 0 ? `${said.join("; ")}; ` : ""}the ghast went out of sight after ${shots} arrows, ${hits} hits`;
      if (!holdsBowAndArrows(bot)) return `${said.length > 0 ? `${said.join("; ")}; ` : ""}no arrows left after ${shots}, ${hits} hits`;
      const feet = bot.entity.position;
      const why = ghastStandWhy((p) => bot.blockAt(p), resistanceOf(bot), feet, ghastEyes(ghast), bot.health, bot.entity.onGround) ?? sureShotWhy(bot, ghast, launchAt(feet)) ?? ballDueWhy(bot);
      if (why) return `${said.length > 0 ? `${said.join("; ")}; ` : ""}${shots} arrows, ${hits} hits, then no shot: ${why}`;
      const out = await ctx.hand.run(() => shootOnce(ctx, ghast, "low", 0.5));
      if (out.held) return `${said.length > 0 ? `${said.join("; ")}; ` : ""}${shots} arrows, ${hits} hits, then the draw held (a neutral in the line)`;
      shots += 1;
      if (out.hit) hits += 1;
      if (out.killed) break;
    }
  } finally {
    death.dispose();
  }
  const killed = death.dead();
  return `${said.length > 0 ? `${said.join("; ")}; ` : ""}${killed ? "killed the ghast" : "the ghast still alive"} with ${hits} hits of ${shots} arrows`;
}

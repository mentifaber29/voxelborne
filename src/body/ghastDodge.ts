// Round 8w, the owner's word (2026-11-23, translated): "Of course: once he is out of the fire he must not go back in.
// Ghasts he should ignore as far as possible and run on: either to his goal as fast as possible, or at least keep
// moving. The ghast's fireballs are very slow and sluggish; if you simply keep walking they are usually no problem."
//
// z5b-s2 (172.98 min) in a ghast's fire: findFortress cut by firm_ground, take_cover ("shot at by ghast", 2 blocks of
// cover built) and the guard (the shield up where it stood, twice): the bot stood in the bursts' fire round it. Here the
// ghast's part: a ghast's fireball (the large one; a blaze's is the small one, and blazes keep their rules) is not stood
// against. Beside a walk (a program's, a reaction's) the shield stays down for it and the walk goes on at its speed
// (reflexes.ts shieldBeside); with no program, the bot steps aside out of its line instead of the guard where it stands
// (stepAsideFromGhast), onto ground clear of fire, beside no lava and no deadly drop, on a floor its burst does not take.
//
// Round 24b2 (docs/phases/24b2.md; z24e, snap-0fa94fb2, 135.5 min, burned to death at a soul sand valley's lava lake): a ghast in
// the lake fired every 3 s with its eyes under the lava; its fireballs flew in the lava, hidden, and came into sight 6 to 9 from
// the bot, 0.2 to 0.3 s before each burst: four hits with no answer, the fifth pushed the bot into the lava. Its shots were heard
// (20c4's rule: a heard shot only turns the bot). The owner's principle (20c3, 20c4: "whoever shoots at him, he sees"): a ghast's
// shot heard whose line to the bot runs through the lava (shotSight.ts ghastShotThroughLava) counts as a fireball coming from the
// sound's place, its burst due by 20c4's reckoning (farBlaze.ts ageAtWay), for the answers that move the bot only: the step aside
// and ghast_away (lavaShotKnobs), beside a program that stands too (as between programs: 16q's hit back there needs the ball). Never
// the hit back (it needs the ball seen), so not 12b's pinned hit back either. With nowhere out of its sight, ghast_away's step off
// its line to a stand whose burst's push carries the bot over no deadly edge (ghastAway.ts stepOffTheRim with the line) is its
// answer, not the hit back; with no answer that moves the bot nothing is cut (the fireball is answered once seen, as before).
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { describeFloor, floorGivesWay, ghastShots, OFF_LINE, resistanceOf, type GhastShot, type Resistance } from "./blastFloor";
import type { ActionContext } from "./context";
import { PUSH_KEEP, pushCarriesOver, unsafeDrop } from "./fightEdge";
import { nearestOnLine, stepAsideCells } from "./fireball";
import { cellClearOfFire, walkToCell, wayThroughFire, type FireLookup } from "./fireWayOut";
import { backAlongTrail, ghastEyesFor, outOfSightCell, pushClearCell, trailClearOfFire, walkOutOfGhastSight } from "./ghastAway";
import { ghastShieldKnobs } from "./ghastShield";
import { ballStillOnTheBot, columnDepth, columnInTime, downTheColumn } from "./ghastColumn";
import { burstTakesTheStand, hitBackFireball } from "./ghastHitBack";
import { noteGhastDodge } from "./ghastPin";
import { deepestDropBeside, roundPos } from "./nav";
import { standingCell } from "./pillar";
import { guardWithShield } from "./shield";
import { ghastShotThroughLava } from "./shotSight";
import type { Vec3Like } from "../core/worldState";

/** Out of the burst's way by this much across (its reach for harm 2 and its fires about 1.5, the body's half width, a margin). */
const ASIDE = 3;
/**
 * 12b (z11e-s1's drill): a cell aside whose body's middle the fireball's line still passes within this is on its way (a hit
 * needs its box 0.5 and the body's half width 0.3; a burst further along it, its reach for harm 2). ASIDE is reckoned from the
 * point of its line nearest the bot's middle, so a cell 3 along the line towards the ghast was "3 across": from the stand after
 * the model's goTo the step to (-817.5, 37, -298.5) went 2.95 towards the ghast and 0.7 across, its line 1 off the body, and the
 * ball hit the bot there in 4 of 4 (two of them set it alight); of the field's other steps aside, those whose line passed 1.6
 * and more off the body had the burst 3.0 to 7.2 off.
 */
export const ON_ITS_WAY = 2;
/** A fireball whose burst is nearer than this in time is met with the shield (no time to step). */
const NO_TIME_S = 0.3;
/**
 * No lava within this across of the cell stepped to (its floor and the level under it): a burst there takes the floor up
 * to 1.8 across (blastFloor.ts BURST_ACROSS) and the lava runs into its crater (8w's trial merge: stepped aside twice onto
 * the gravel 2 from the lava sea, then in it after a burst).
 */
const LAVA_CLEAR = 3;
/** The deepest drop beside a cell stepped to: a step down. */
const ASIDE_DROP = 2;
/** A shot stepped aside from is not again within this (its flight). */
const ANSWERED_MS = 4000;
export const STEP_ASIDE_MS = 4000;
/**
 * 9t (z9p-s4): a dodge from a ghast begun within this across of one begun before within REPEAT_MS is a dodge in place: the
 * bot is not getting out of the ghast's line, it aims afresh at each (every 3 s), and each burst's fire is left in the few
 * cells the dodges share (the run: five steps aside in 13 s between z 1465 and 1475 of one shore, then no cell clear).
 */
const REPEAT_ACROSS = 6;
const REPEAT_MS = 15000;
/** The walk out of the ghast's sight: up to AWAY_REACH by the walk (ghastAway.ts), the step aside before it. */
export const GHAST_AWAY_MS = 16000;

/** A ghast's fireball (the large one; a blaze's and a dispenser's are small_fireball). */
export function isGhastFireball(e: { name?: string } | null | undefined): boolean {
  return e?.name === "fireball";
}

/** A walk under way: the pathfinder moving or a movement key held. */
export function walkingNow(bot: Bot): boolean {
  const c = bot.controlState;
  return !!bot.pathfinder?.isMoving() || c.forward || c.back || c.left || c.right;
}

const answered = new WeakMap<Bot, Map<string, number>>();
/** 9t: where and when each dodge from a ghast began (a step aside, a walk out of its sight). */
const dodges = new WeakMap<Bot, Array<{ t: number; at: Vec3 }>>();

function noteDodge(bot: Bot, now = Date.now()): void {
  let list = dodges.get(bot);
  if (!list) dodges.set(bot, (list = []));
  list.push({ t: now, at: bot.entity.position.clone() });
  while (list.length > 0 && now - list[0].t > REPEAT_MS) list.shift();
  // 12b: counted for "no way out" too (ghastPin.ts pinnedByGhast).
  noteGhastDodge(bot, now);
}

/**
 * 9t: why this shot is answered by the walk out of the ghast's sight, not the step aside; null for the step aside. A dodge
 * begun within REPEAT_ACROSS of here within REPEAT_MS (the step aside again in the same few cells in its line), or no cell
 * aside clear of fire, lava and drops (8w's answer then was the shield where the bot stands).
 */
export function ghastAwayWanted(bot: Bot, shot: GhastShot, now = Date.now()): string | null {
  const here = bot.entity.position;
  const earlier = (dodges.get(bot) ?? []).filter((d) => now - d.t <= REPEAT_MS && Math.hypot(d.at.x - here.x, d.at.z - here.z) <= REPEAT_ACROSS);
  if (earlier.length > 0) return `dodged within ${REPEAT_ACROSS} of here ${Math.round((now - earlier[earlier.length - 1].t) / 100) / 10} s ago: out of its sight`;
  if (asideCells(bot, shot).length === 0) return "no cell aside clear of fire, lava and drops: out of its sight";
  return null;
}

/**
 * 10v (the 7n drill since 10n's knockback: a program standing in mc.wait on a cliff top over the lava sea, each burst by
 * the bot carried it about 1.4 blocks along the shot's way, 3 of 14 reps off the cliff's far edge; on the line, with no
 * push from the blow, 0 of 14): why a shot at the bot is stepped aside from beside a program that stands (8w's step aside
 * waits for no program, the guard's shield takes no burst's push): its burst's push, along the shot's way across, carries
 * the bot into a deadly place within PUSH_KEEP (fightEdge.ts pushCarriesOver: a drop the health does not outlive, lava);
 * null otherwise (on the ground only; a shot from straight above pushes no way across).
 */
export function shotPushesOffEdge(bot: Bot, shot: Pick<GhastShot, "dir">, keep = PUSH_KEEP): string | null {
  const e = bot.entity;
  if (!e?.position || !e.onGround) return null;
  const way = { x: shot.dir.x, z: shot.dir.z };
  if (Math.hypot(way.x, way.z) < 0.2) return null;
  if (!pushCarriesOver((p) => bot.blockAt(p), e.position, way, bot.health, keep)) return null;
  return `a program standing where its burst's push carries the bot over a deadly edge within ${keep}`;
}

/**
 * 11n: the floor an open hit of a ghast's fireball may need along its way (the shield down, as beside a meal: the meal
 * holds the hand): the hit's own knockback (0.4 across and up on the ground, the bot's velocity packet) on top of the
 * burst's push. Measured on z10z's ridge (ghastRim11n.itest): 2.2 across with both in one server tick; 3.2 to 4.6 (21 hits
 * in the A/B) with the run's lag, the hit's knockback 4 ticks after the burst's push (the run's own throw about 4.4); a hit
 * the shield blocks (up a quarter second) 1.2, the burst's push alone (10v's PUSH_KEEP). The longest and a margin.
 */
export const OPEN_HIT_KEEP = 5;

/**
 * 11n (z10z-s1, 181.7 min: a meal began at a ridge's tip 45 over a lava lake, in a ghast's sight, and held the reflexes 2.6 s
 * while its next fireball came; the hit and its burst threw the bot over the ridge's side into the lava): why a meal under
 * way gives way to a ghast's shot: a fireball on its way to the bot not yet stepped aside from, with time to step, whose
 * open hit's push (the meal holds the hand: no shield) carries the bot over a deadly edge from where it stands, within
 * OPEN_HIT_KEEP (shotPushesOffEdge, 10v's reading along the shot's way). Null otherwise: a meal goes on under any other shot
 * (the guard's shield after it).
 */
export function shotCutsMeal(bot: Bot, now = Date.now()): string | null {
  const shot = ghastShotToStepFrom(bot, now);
  if (!shot || !shotPushesOffEdge(bot, shot, OPEN_HIT_KEEP)) return null;
  return `${shot.why}; a meal under way where its hit's push carries the bot over a deadly edge within ${OPEN_HIT_KEEP}`;
}

/** The soonest ghast's fireball on its way to the bot not yet stepped aside from, with time to step; null with none. */
export function ghastShotToStepFrom(bot: Bot, now = Date.now()): GhastShot | null {
  let done = answered.get(bot);
  if (!done) answered.set(bot, (done = new Map()));
  for (const [k, t] of done) if (now - t > ANSWERED_MS) done.delete(k);
  return ghastShots(bot, now).find((s) => s.fireball !== null && !done.has(s.key) && s.eta >= NO_TIME_S) ?? null;
}

/**
 * 24b2 (docs/phases/24b2.md; z24e): `count`, a ghast's shot heard whose line to the bot runs through the lava counts as a fireball
 * coming from the sound's place for the step aside and ghast_away (reflexes.ts; off: the line, 20c4's turn only); `lee`, ghast_away
 * for such a shot, with nothing out of its sight in reach, steps off its line to a stand whose burst's push carries the bot over
 * no deadly edge (ghastAway.ts stepOffTheRim with the line; off: 24b's recommendation alone, whose answers on z24e's shelf were
 * none).
 */
export const lavaShotKnobs = { count: true, lee: true };

/**
 * 24b2 (lavaShotKnobs.count): a ghast's shot heard through the lava (shotSight.ts ghastShotThroughLava) as a shot on its way to the
 * bot: from the sound's place straight at the bot's middle, its burst due when 20c4's reckoning of its flight says (farBlaze.ts
 * ageAtWay, from the sound), with time to step (NO_TIME_S); each shot once (its key "h" and the sound's time). Null with none.
 * Taken up only with the bot on the ground, the shot left for the next tick otherwise (the neighbours' run, 16q's `duel`: twice
 * the model's walk west was cut in a jump for a lee that the reaction, which steps only from a stand (stepOffTheRim), did not
 * take; nothing moved, and the burst hit the bot where the walk had stopped).
 */
export function ghastShotHeardToStepFrom(bot: Bot, now = Date.now()): GhastShot | null {
  if (!lavaShotKnobs.count || !bot.entity?.position || !bot.entity.onGround) return null;
  const heard = ghastShotThroughLava(bot, now);
  if (!heard) return null;
  const key = `h${heard.t}`;
  let done = answered.get(bot);
  if (!done) answered.set(bot, (done = new Map()));
  for (const [k, t] of done) if (now - t > ANSWERED_MS) done.delete(k);
  if (done.has(key)) return null;
  const eta = (heard.flightMs - (now - heard.t)) / 1000;
  if (eta < NO_TIME_S) return null;
  const middle = bot.entity.position.offset(0, 0.9, 0);
  const off = middle.minus(heard.point);
  if (off.norm() < 1) return null;
  const dir = off.normalize();
  return { key, ghast: heard.shooter, fireball: null, from: heard.point.clone(), dir, eta, heard: true, why: `a ghast's shot heard ${Math.round(heard.distance)} blocks away, the lava between hiding its fireball (its burst in about ${eta.toFixed(1)} s)` };
}

/** 24b2: a shot answered now (its reaction began, or found nothing that moves the bot): not answered again within its flight. */
export function noteShotAnswered(bot: Bot, key: string, now = Date.now()): void {
  let done = answered.get(bot);
  if (!done) answered.set(bot, (done = new Map()));
  done.set(key, now);
}

/**
 * 24b2: the answer that moves the bot from a shot heard through the lava (ghastShotHeardToStepFrom), as the reaction would find it:
 * "aside" (the step aside: a cell aside, no dodge of late here), "away" (ghast_away: ground out of its sight in reach, with `lee`
 * a stand off its line whose push is clear, back along the trail, a cell aside); null with none (nothing is cut for it: no hit back).
 * `trail` as ghast_away gets it. Pure but for the bot's reads.
 */
export function heardShotAnswer(bot: Bot, shot: GhastShot, trail: readonly Vec3Like[], options: AsideOptions = {}, now = Date.now()): { kind: "aside" | "away"; why: string } | null {
  const away = ghastAwayWanted(bot, shot, now);
  if (!away) return { kind: "aside", why: "" };
  const lookup = (p: Vec3) => bot.blockAt(p);
  const resistance = resistanceOf(bot);
  const here = bot.entity.position;
  const eyes = ghastEyesFor(bot, shot);
  const holds = (c: Vec3): boolean => floorGivesWay(lookup, resistance, c.offset(0.5, 0, 0.5), bot.health) === null;
  if (outOfSightCell(lookup, here, eyes, { health: bot.health, holds })) return { kind: "away", why: away };
  if (lavaShotKnobs.lee && pushClearCell(lookup, here, eyes, { health: bot.health, holds, line: shot })) return { kind: "away", why: away };
  if (trail.length > 0 && backAlongTrail(lookup, here, trailClearOfFire(lookup, trail, here), bot.health, undefined, backStandClear(lookup, resistance, eyes, bot.health))) return { kind: "away", why: away };
  if (asideCells(bot, shot, options).length > 0) return { kind: "away", why: away };
  return null;
}

/**
 * The step aside (step_aside, reflexes.ts, between programs): out of the fireball's line by ASIDE across from the point
 * of its line nearest the bot's middle (12b: and not on its way, onItsWay), at a walk (no sprint) to the nearest cell off the line (fireball.ts
 * stepAsideCells: a straight walk over standing places), clear of fire (its way too), 3 off lava (its way 2), beside no drop the health does not
 * outlive, on a floor the burst does not take (blastFloor.ts). With no such cell, the shield where it stands (the guard);
 * 10h: where the burst takes that stand, the fireball hit back instead (shieldOrHitBack).
 */
export async function stepAsideFromGhast(ctx: ActionContext, shot: GhastShot, options: AsideOptions = {}): Promise<string> {
  const { bot } = ctx;
  const began = Date.now();
  answered.get(bot)?.set(shot.key, Date.now());
  noteDodge(bot);
  // 26d (asideRimKnobs): the cells whose push, and the walk's, carry the bot over no deadly edge, off the other fireballs' lines.
  const rim = asideCellsAtRim(bot, shot, options);
  const cells = rim.cells;
  // 24b2: no hit back for a shot heard only (its fireball unseen in the lava): answered once seen.
  if (cells.length === 0 && shot.heard) return `no cell aside clear of fire, lava and drops${rim.why}: its fireball, unseen in the lava, answered once seen`;
  if (cells.length === 0) return `no cell aside clear of fire, lava and drops${rim.why}: ${await shieldOrHitBack(ctx, shot, began)}`;
  return stepTo(ctx, shot, cells[0]);
}

/**
 * 10h, the owner's word (2026-11-25: "yes, he may hit ghast fireballs back, but only when there is no other way, e.g. he
 * finds no way out"): with no cell to step to, where the burst takes the stand (the floor one layer it takes, or lava or a
 * deadly drop beside: z9w-s3, the end of a bridge one block wide over the lava sea, the shield raised four times there,
 * the bursts took the steps under the bot and pushed it off), the fireball hit back (ghastHitBack.ts); elsewhere the
 * shield where the bot stands, as before.
 */
async function shieldOrHitBack(ctx: ActionContext, shot: GhastShot, began = Date.now()): Promise<string> {
  const { bot } = ctx;
  const ms = hitBackMs(shot);
  const weak = floorGivesWay((p) => bot.blockAt(p), resistanceOf(bot), bot.entity.position, bot.health);
  const why = burstTakesTheStand(bot, weak ? describeFloor(weak) : null);
  // 16q (docs/phases/16q.md, ghastShield.ts, the owner's word): no shield against a ghast's fireball; the hit back where it was.
  if (!why) return ghastShieldKnobs.hitBack ? `no shield for a ghast's fireball: ${await hitBackFireball(ctx, shot, ms + 800)}` : guardWithShield(ctx, ms);
  // 12w (z11u-s1): on a column's top over a deadly drop, down the column first (ghastColumn.ts): the other way the owner's
  // hit back waits for. The ball still coming at the body where it stands then (ballStillOnTheBot): the hit back after it.
  // 16v (ghastColumn.ts columnInTime, docs/phases/16v.md): the column first only with the time for it before the ball.
  const left = shot.eta * 1000 - (Date.now() - began);
  const cell = standingCell(bot);
  const depth = cell && bot.entity.onGround ? columnDepth((p) => bot.blockAt(p), cell, bot.health, resistanceOf(bot)) : 0;
  const inTime = columnInTime(left, depth);
  const late = !inTime && depth > 0 ? `the burst due in ${(Math.max(0, left) / 1000).toFixed(1)} s: no time for the way down the column (${depth} block) first; ` : "";
  const down = inTime ? await downTheColumn(ctx) : null;
  if (down && !ballStillOnTheBot(bot, shot)) return `${why}: ${down.words}`;
  return `${why}: ${late}${down ? `${down.words}; then ` : ""}${await hitBackFireball(ctx, shot, ms + 800)}`;
}

/** The time a shot is waited for: its burst's and a margin (10h's shieldOrHitBack). */
function hitBackMs(shot: Pick<GhastShot, "eta">): number {
  return Math.max(1500, shot.eta * 1000 + 700);
}
/** 12b: the hit back's reaction limit (reflexes.ts): the wait for the shot, the swing's, a margin. */
export const HIT_BACK_LIMIT_MS = 6000;

/**
 * 12b (z11e-s1): the ghast's next fireball hit back where the dodges did not get the bot out of its sight (ghastPin.ts
 * pinnedByGhast: two or more bursts at the bot and two or more dodges within 20 s), 10h's own swing (ghastHitBack.ts); the
 * shot answered (not stepped from again). Its words.
 */
export async function hitBackWhenPinned(ctx: ActionContext, shot: GhastShot): Promise<string> {
  answered.get(ctx.bot)?.set(shot.key, Date.now());
  return hitBackFireball(ctx, shot, hitBackMs(shot) + 800);
}

/**
 * 9t: out of the ghast's sight on foot (ghastAway.ts walkOutOfGhastSight), or back along the way the bot came with no
 * such ground in reach; the step aside first when the way there does not leave the fireball's line before its burst.
 * Nowhere to go: the step aside as before (with no cell aside, the shield where it stands; 10h: the hit back where the burst
 * takes the stand, shieldOrHitBack).
 */
export async function awayFromGhast(ctx: ActionContext, shot: GhastShot, trail: readonly Vec3Like[], options: AsideOptions = {}): Promise<string> {
  const { bot } = ctx;
  const began = Date.now();
  answered.get(bot)?.set(shot.key, Date.now());
  noteDodge(bot);
  const eyes = ghastEyesFor(bot, shot);
  const fireball = shot.fireball as Entity | null;
  let first = "";
  // 10v: beside a program standing at a deadly edge, back along the way it came only onto a floor a burst does not take and
  // where its push is clear (the fix's 7n drill: twice walked back onto the ledge one layer thick). 11n: between programs
  // too, and the push of the next shot there (backStandClear).
  const backAccept = backStandClear((p) => bot.blockAt(p), resistanceOf(bot), eyes, bot.health);
  // 11n (the coordinator's review, ghastFire8w's walk: ghast_away's walk back stepped by a fire twice in 4 runs, none on the
  // line): the way back only as far as the trail is clear of fire, walked by rules that keep the body off the cells by a fire
  // (ghastAway.ts trailClearOfFire, fireClearMovements). The owner's rule: once out of the fire, never back into it.
  const away = await walkOutOfGhastSight(ctx, eyes, {
    trail,
    shot,
    backAccept,
    fireClear: true,
    // 24b2 (lavaShotKnobs.lee): a shot heard through the lava, off its line to a stand whose burst's push is clear first.
    ...(shot.heard && lavaShotKnobs.lee ? { lee: { from: shot.from, dir: shot.dir } } : {}),
    first: async () => {
      const cells = asideCellsAtRim(bot, shot, options).cells;
      // 24b2: a shot heard through the lava (no fireball seen) while its burst is still to come.
      if (cells.length > 0 && (fireball ? !!bot.entities[fireball.id] : !!shot.heard)) first = `${await stepTo(ctx, shot, cells[0])}; then `;
    }
  });
  if (away) return `${first}${away}`;
  const rim = asideCellsAtRim(bot, shot, options);
  const cells = rim.cells;
  // 24b2: no hit back for a shot heard only (its fireball unseen in the lava): answered once seen.
  if (cells.length === 0 && shot.heard) return `nowhere out of its sight: no cell aside clear of fire, lava and drops${rim.why}: its fireball, unseen in the lava, answered once seen`;
  if (cells.length === 0) return `nowhere out of its sight: no cell aside clear of fire, lava and drops${rim.why}: ${await shieldOrHitBack(ctx, shot, began)}`;
  return `nowhere out of its sight: ${await stepTo(ctx, shot, cells[0])}`;
}

/**
 * 10v, 11n: the stands the way back (awayFromGhast) may end on: a floor a burst does not take (floorGivesWay) where the push
 * of a shot at the bot standing there, from the ghast's `eyes` through it, carries it over no deadly edge (pushCarriesOver).
 * 11n (z10z-s1, 181.7 min): between programs too, where 10v had it only beside a program standing at a deadly edge: the way
 * back ends in the ghast's sight, where the bot stands for what comes next (the model's turn, a meal, a program that thinks),
 * and the run's walked back 8 to a ridge's tip whose push carried the bot over its side; the next shot's burst there threw it
 * 47.7 down into the lava. The push from the ghast through the stand, not along the shot that is coming (10v's): that one is
 * aimed where the bot stands now, 8 off, and along it the tip read clear (the drill's first fix). Pure but for the lookups.
 */
export function backStandClear(lookup: (p: Vec3) => { name: string; boundingBox: string } | null, resistance: Resistance, eyes: Vec3Like, health: number): (c: Vec3) => boolean {
  return (c) => {
    const feet = c.offset(0.5, 0, 0.5);
    return floorGivesWay(lookup, resistance, feet, health) === null && !pushCarriesOver(lookup, feet, { x: feet.x - eyes.x, z: feet.z - eyes.z }, health);
  };
}

/** 10v: whether the step aside has a cell to go to from this shot (beside a program it takes over only then). */
export function cellAsideFrom(bot: Bot, shot: GhastShot, options: AsideOptions = {}): boolean {
  return asideCells(bot, shot, options).length > 0;
}

/** 10v: the step aside beside a program standing at a deadly edge (shotPushesOffEdge). */
export interface AsideOptions {
  /** The cells whose own push along the shot's way stays clear of a deadly edge first (fightEdge.ts pushCarriesOver). */
  edge?: boolean;
}

/**
 * The cells to step aside to from the shot (stepAsideFromGhast's rules), the nearest first; 10v, with `edge`, those whose
 * push along the shot's way carries the bot over no deadly edge first (the next shot's burst lands by the bot there).
 */
export function asideCells(bot: Bot, shot: Pick<GhastShot, "from" | "dir">, options: AsideOptions = {}): Vec3[] {
  const cells = asideCellsByRule(bot, shot);
  if (!options.edge) return cells;
  const lookup = (p: Vec3) => bot.blockAt(p);
  const way = { x: shot.dir.x, z: shot.dir.z };
  const clear = cells.filter((c) => !pushCarriesOver(lookup, c.offset(0.5, 0, 0.5), way, bot.health));
  return clear.length > 0 ? clear : cells;
}

function asideCellsByRule(bot: Bot, shot: Pick<GhastShot, "from" | "dir">): Vec3[] {
  const middle = bot.entity.position.offset(0, 0.9, 0);
  const burst = nearestOnLine(shot.from, shot.dir, middle).point;
  const across = new Vec3(shot.dir.x, 0, shot.dir.z);
  const line = across.norm() > 0.05 ? across.normalize() : null;
  const lookup: FireLookup = (p) => bot.blockAt(p);
  const resistance = resistanceOf(bot);
  return stepAsideCells(bot, burst, ASIDE, line, []).filter(
    (c) =>
      // 12b: across the ball's line, not along it (onItsWay).
      !onItsWay(shot, c) &&
      cellClearOfFire(lookup, c) &&
      // 8w (the trial merge's ghast 3): its straight way through no fire either.
      !wayThroughFire(lookup, bot.entity.position, c) &&
      !lavaWithin(lookup, c, LAVA_CLEAR) &&
      !wayByLava(lookup, bot.entity.position, c) &&
      // On a level stand, no edge beside deeper than a step down (the final round on 055c1fa, walk 2: a cell on a block by
      // the lava sea's beach, the walk past its edge, 4 down onto the beach 1 off the lava).
      deepestDropBeside((p) => bot.blockAt(p), c) <= ASIDE_DROP &&
      deepestDropBeside((p) => bot.blockAt(p), c) < unsafeDrop(bot.health) &&
      floorGivesWay((p) => bot.blockAt(p), resistance, c.offset(0.5, 0, 0.5), bot.health) === null
  );
}

/** 12b: whether the shot's line, ahead of where it is, passes within ON_ITS_WAY of the middle of a body standing in `cell`. */
export function onItsWay(shot: Pick<GhastShot, "from" | "dir">, cell: Vec3): boolean {
  const near = nearestOnLine(shot.from, shot.dir, cell.offset(0.5, 0.9, 0.5));
  return near.along > 0 && near.distance < ON_ITS_WAY;
}

// ---- 26d: the step aside at a rim ----------------------------------------------------------------------------------------
// z26a (snap-94a8e02d, 123.1 min, the Nether, "doomed to fall by Ghast"; docs/phases/26d.md). Two ghasts. ghast_away had walked
// the bot into a notch on a cliff's rim, 0.7 to 1.4 from a drop of 25; the program's look round held for one ghast's shot
// (20c5's heldWalk: answered as between programs, so no 10v `edge`: the stand's push along that shot read clear) and the step
// aside chose the one cell its rules left, up a step along the rim, 1.7 from the line of the other ghast's fireball, which was
// in sight 29 off. The walk (key "f", no sprint) jumped the step up and took that fireball's direct hit in the air: thrown 4.4
// east over the rim, a fall of 25.8 (the keys did not carry it: the push did; lavaGuard stands aside for a push under way and
// its 12i brake holds no move key). The rules of the step aside read neither the cell's push (10v reads it only with the stand's
// push deadly, and then keeps every cell when none is clear) nor the walk's, nor the other fireballs coming at the bot.
// The owner's rule for a creeper's blast (stand 2 off a deep drop along the line from it) is the creeper reaction's; here only
// as far as this case needs: the step aside's own cell and walk, for the ghasts' fireballs coming at the bot now.

/**
 * 26d (docs/phases/26d.md): `cells`, the step aside's cells (stepAsideFromGhast, ghast_away's step parts) are read for the push of
 * every fireball coming at the bot along its way (fightEdge.ts pushCarriesOver), whatever the stand reads: with the stand's own
 * push clear a cell whose push carries the bot over a deadly edge is never taken (no cell then: the answer where it stands, as
 * with no cell before); with the stand's push deadly (10v's `edge`) the clear ones first and the rest after, as 10v; `way`, the
 * straight walk's points read so too (the keys while it walks: a jump up a step on a rim is in the air); `others`, the other
 * fireballs coming at the bot, seen (blastFloor.ts ghastShots): no cell on their way (onItsWay) and no walk that goes nearer their
 * line than the bot stands now, within ON_ITS_WAY. ASIDE_RIM=off: all off, the line (the cells by the rules of before).
 */
export const asideRimKnobs = { cells: process.env.ASIDE_RIM !== "off", way: process.env.ASIDE_RIM !== "off", others: process.env.ASIDE_RIM !== "off" };

/** 26d: what asideRimRead reads. `edge`: the stand's own push deadly (10v), so a cell whose push is deadly may still be taken last. */
export interface RimRead {
  start: Vec3;
  health: number;
  edge: boolean;
  shot: Pick<GhastShot, "from" | "dir">;
  others: ReadonlyArray<Pick<GhastShot, "from" | "dir">>;
}

type PushLookup = Parameters<typeof pushCarriesOver>[0];

/** 26d: the feet's height of a body standing at (x, z) within a step of `ys` (a solid floor, room for the feet); null with none. */
function standY(lookup: PushLookup, x: number, z: number, ys: number[]): number | null {
  for (const y of ys) {
    const floor = lookup(new Vec3(x, y - 1, z));
    const feet = lookup(new Vec3(x, y, z));
    if (floor?.boundingBox === "block" && feet?.boundingBox !== "block") return y;
  }
  return null;
}

/** 26d: the straight walk's points from `start` to the cell's middle, every half block past the start's own cell, at their feet. */
export function wayPoints(lookup: PushLookup, start: Vec3, cell: Vec3): Vec3[] {
  const to = cell.offset(0.5, 0, 0.5);
  const dx = to.x - start.x;
  const dz = to.z - start.z;
  const len = Math.hypot(dx, dz);
  const own = start.floored();
  const top = Math.max(own.y, cell.y);
  const ys = [top, top - 1, top + 1, top - 2, top - 3].filter((y, i, a) => a.indexOf(y) === i);
  const out: Vec3[] = [];
  for (let d = 0.5; d < len; d += 0.5) {
    const x = Math.floor(start.x + (dx / len) * d);
    const z = Math.floor(start.z + (dz / len) * d);
    if (x === own.x && z === own.z) continue;
    const y = standY(lookup, x, z, ys);
    if (y !== null) out.push(new Vec3(start.x + (dx / len) * d, y, start.z + (dz / len) * d));
  }
  return out;
}

/** 26d: whether the walk from `start` to the cell goes nearer the shot's line ahead of the ball than the bot stands, within ON_ITS_WAY. */
export function wayToTheLine(shot: Pick<GhastShot, "from" | "dir">, start: Vec3, cell: Vec3): boolean {
  const at = (p: Vec3): number => {
    const near = nearestOnLine(shot.from, shot.dir, p.offset(0, 0.9, 0));
    return near.along > 0 ? near.distance : Infinity;
  };
  const now = at(start);
  const to = cell.offset(0.5, 0, 0.5);
  const steps = Math.max(1, Math.ceil(start.distanceTo(to) / 0.25));
  for (let i = 1; i <= steps; i++) {
    const p = start.plus(to.minus(start).scaled(i / steps));
    const d = at(p);
    if (d < ON_ITS_WAY && d < now - 0.05) return true;
  }
  return false;
}

/**
 * 26d: the step aside's cells (asideCells by the rules, nearest first) read at the rim (asideRimKnobs): those off the other
 * fireballs' lines and their walks; of them, those whose push and the walk's carry the bot over no deadly edge, with the stand's
 * push deadly (`edge`) the rest after. `dropped`: the words of why cells were left out. Pure but for the lookup.
 */
export function asideRimRead(lookup: PushLookup, cells: Vec3[], read: RimRead, knobs = asideRimKnobs): { cells: Vec3[]; dropped: string[] } {
  const dropped: string[] = [];
  let out = cells;
  if (knobs.others && read.others.length > 0) {
    const kept = out.filter((c) => !read.others.some((o) => onItsWay(o, c) || wayToTheLine(o, read.start, c)));
    if (kept.length < out.length) dropped.push(`${out.length - kept.length} on another fireball's way`);
    out = kept;
  }
  if (!knobs.cells && !knobs.way) return { cells: out, dropped };
  const ways = [read.shot, ...(knobs.others ? read.others : [])].map((s) => ({ x: s.dir.x, z: s.dir.z })).filter((w) => Math.hypot(w.x, w.z) >= 0.2);
  const pushed = (feet: Vec3): boolean => ways.some((w) => pushCarriesOver(lookup, feet, w, read.health));
  const clear = out.filter((c) => !(knobs.cells && pushed(c.offset(0.5, 0, 0.5))) && !(knobs.way && wayPoints(lookup, read.start, c).some(pushed)));
  if (clear.length < out.length) dropped.push(`${out.length - clear.length} where a burst's push carries the bot over a deadly edge${read.edge ? " (taken last: the stand's own is deadly)" : ""}`);
  return { cells: read.edge ? [...clear, ...out.filter((c) => !clear.includes(c))] : clear, dropped };
}

/** 26d: the other fireballs coming at the bot, seen (ghastShots), not the shot answered. */
function otherFireballs(bot: Bot, shot: GhastShot): GhastShot[] {
  const id = (shot.fireball as Entity | null)?.id;
  return ghastShots(bot).filter((s) => s.fireball !== null && s.key !== shot.key && (s.fireball as Entity).id !== id);
}

/** 26d: the step aside's cells as stepAsideFromGhast and ghast_away's step parts take them; `why`, the words of what was left out. */
export function asideCellsAtRim(bot: Bot, shot: GhastShot, options: AsideOptions = {}): { cells: Vec3[]; why: string } {
  if (!asideRimKnobs.cells && !asideRimKnobs.way && !asideRimKnobs.others) return { cells: asideCells(bot, shot, options), why: "" };
  const lookup: PushLookup = (p) => bot.blockAt(p);
  const start = bot.entity.position.clone();
  const way = { x: shot.dir.x, z: shot.dir.z };
  const edge = !!options.edge || (Math.hypot(way.x, way.z) >= 0.2 && pushCarriesOver(lookup, start, way, bot.health));
  const read = asideRimRead(lookup, asideCellsByRule(bot, shot), { start, health: bot.health, edge, shot, others: asideRimKnobs.others ? otherFireballs(bot, shot) : [] });
  return { cells: read.cells, why: read.dropped.length > 0 ? ` (26d: ${read.dropped.join("; ")})` : "" };
}

/** The step aside's walk to `cell`, out of the shot's line. */
async function stepTo(ctx: ActionContext, shot: GhastShot, cell: Vec3): Promise<string> {
  const { bot } = ctx;
  const fireball = shot.fireball as Entity | null;
  const middle = bot.entity.position.offset(0, 0.9, 0);
  const burst = nearestOnLine(shot.from, shot.dir, middle).point;
  const from = bot.entity.position.clone();
  const off = (): number => Math.hypot(bot.entity.position.x - burst.x, bot.entity.position.z - burst.z);
  const gone = (): boolean => !!fireball && !bot.entities[fireball.id];
  // To the cell and at rest there (8w's re-check, ghast 1: ended mid-sprint "3 across", the run carried the bot down the
  // slope onto the soul sand by the lava sea, 1 off it, and the next burst took that floor): the cell is what was looked
  // at for lava, fire and drops, not the way past it.
  const atRest = (): boolean => bot.entity.onGround && Math.hypot(bot.entity.velocity.x, bot.entity.velocity.z) < 0.05;
  // At a walk (the re-check's third round, ghast 2: a sprint down the slope past its cell, onto the soul sand by the lava sea).
  // The last of it at a sneak, let go at the cell's middle (walkToCell's precise stand): it stops on the cell, not past it.
  await walkToCell(ctx, cell, { ms: Math.max(1500, shot.eta * 1000 + 1000), sprint: false, precise: true, done: (atCell) => atCell || (gone() && atRest()) });
  const at = roundPos(bot.entity.position);
  const moved = Math.round(bot.entity.position.distanceTo(from) * 10) / 10;
  return `stepped ${moved} aside to (${at.x}, ${at.y}, ${at.z}), ${Math.round(off() * 10) / 10} across from its line${off() >= OFF_LINE ? "" : ": not off it in time"}`;
}

/** Lava within `across` of the cell (Chebyshev), at its feet and down to 4 under its floor (a fall off a ledge lands there). */
function lavaWithin(lookup: FireLookup, cell: Vec3, across: number): boolean {
  for (let dx = -across; dx <= across; dx++) {
    for (let dz = -across; dz <= across; dz++) {
      for (const dy of [0, -1, -2, -3, -4, -5]) if (lookup(cell.offset(dx, dy, dz))?.name === "lava") return true;
    }
  }
  return false;
}

/** Whether the straight way from `from` to the middle of `cell` passes within 2 of lava (a stumble or a burst on the way). */
function wayByLava(lookup: FireLookup, from: Vec3, cell: Vec3): boolean {
  const to = { x: cell.x + 0.5, z: cell.z + 0.5 };
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.5));
  for (let i = 0; i <= steps; i++) {
    const x = Math.floor(from.x + ((to.x - from.x) * i) / steps);
    const z = Math.floor(from.z + ((to.z - from.z) * i) / steps);
    if (lavaWithin(lookup, new Vec3(x, Math.min(Math.floor(from.y + 0.2), cell.y), z), 2)) return true;
  }
  return false;
}

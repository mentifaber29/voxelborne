// =====================================================================================================================
// MINECRAFT VERSION WORKAROUND (round 11h, docs/phases/11h.md). Written for Minecraft 1.21.11. REMOVE IT when a version
// no longer needs it.
//
// The bug: the ender dragon caches its first line-of-sight answer for a player and never clears it. A mob keeps its
// answers of line of sight as sets of the entity ids it has seen and not seen, which its ordinary AI step clears each
// tick; the dragon's own step leaves that out, so the dragon's sets are never cleared: the first answer for the bot's
// entity id holds for the dragon's whole life (as the 1.21.11 server behaves).
// The only sight-checked targeting the dragon does is its sitting scan (phase 6): every
// tick it looks for a player within 20 of it (and 10 up or down; 16 for a sneaking one) in sight, and after 5 s of none,
// for one within 150 in sight to charge (no sight beyond 128). So the dragon's first look at the bot comes at its first
// sitting with the bot within 150: hidden then (in a pit, behind a pillar, walled in), the bot is never seen again by
// that dragon: every later sitting is 5 s, phase 6 then 4, no roar, no breath, no turn of the head, no charge
// (11b: g3lean1-s1, 38 such sittings, 2220 s instead of about 500).
//
// The workaround: at the dragon's landings (phases 2 and 3, and its scan while the look is still to come) before its
// first look at the bot, the reflex `show_to_dragon` cuts the program and takes the bot to (or keeps it on) a stand in
// the open within the scan's reach of the perch, on ground below the landing dragon's reach and out of the breath, until
// the dragon has looked (`noteDragonSight`); the next program waits for it. The portal fight is not cut: it waits on
// such a stand by itself.
//
// After a version update, check whether it is still needed: run the server test
//   npx tsx --test --test-name-pattern "measured.11h" src/body/dragonSight11h.itest.ts
// ("measured 11h: the dragon's first look ..."). If the dragon that could not see the bot at its first sitting turns
// to it (phases 7 and 5) at a later sitting in the open, the cache is cleared in that version: delete this file and its
// test files, the marked lines in reflexes.ts (`noteDragonSight`, the `show_to_dragon` reflex, its entries in
// `HOLDS_IN_PLACE` and `holdingWalls`), `activity.portalFight` (dragonFight.ts, body.ts, context.ts) and the pack's
// sentence (packs/end.md). That test runs no reflexes; DRAGON_SIGHT_WORKAROUND=off (or dragonSightKnobs.workaround =
// false) turns the reflex off elsewhere (the line-against-fix test with it off is the line).
// =====================================================================================================================
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { breathClouds, clearOf, type BreathCloud } from "./breath";
import { sleep, throwIfAborted, type ActionContext } from "./context";
import { dragonPhase, highestSafeFeetLanding, isDragon, islandKnobs, perchY } from "./dragon";
import { GoalWaitStand, OUT_OF_REACH_RADIUS, WAIT_RADIUS, groundAt, holeAt, lowGroundAt, portalFightKnobs, waitingSpot } from "./dragonFight";

import { roundPos, runGoal, stopNavigation } from "./nav";

/** The knob: the workaround on (the default) or off (DRAGON_SIGHT_WORKAROUND=off, for the version check). */
export const dragonSightKnobs = {
  workaround: (process.env.DRAGON_SIGHT_WORKAROUND ?? "on").trim().toLowerCase() !== "off"
};

/** The sitting scan's reach (the game's): within 20 of the dragon, 10 up or down; a sneaking player's 20 is 16. */
export const SCAN_RANGE = 20;
export const SCAN_DY = 10;
const SNEAK_VISIBILITY = 0.8;
/** After 5 s of scanning with no one found: a player within 150 in sight is charged. */
export const CHARGE_RANGE = 150;
/** No line of sight beyond this (eye to eye). */
export const SIGHT_RANGE = 128;
/** The dragon's eyes above its position (16 by 8, the eyes at 0.85 of its height). */
export const DRAGON_EYE = 6.8;
const PLAYER_EYE = 1.62;
const SNEAK_EYE = 1.27;
/** Where it sits on the exit portal (68.9 to 69.8 measured, over the middle), on mcagent-eval's island; 21g: `y` there only, the island's own from perchY (dragon.ts). */
export const PERCH = { x: 0.5, y: 68.9, z: 0.5 };
/** The stand's own margin inside the scan's reach: it sits up to a block off the middle and up to 0.9 higher. */
const STAND_MARGIN = 1.5;
/** Landing (2: flying in, 3: coming down) and its scan (6). */
const LANDING_PHASES: ReadonlySet<number> = new Set([2, 3]);
const SCANNING = 6;
/** The scan ended with the bot found: roaring (7) then breathing (5), or charging it (8). */
const FOUND_IN_SCAN: ReadonlySet<number> = new Set([5, 7]);
const CHARGING = 8;
const TAKING_OFF = 4;

export type FirstLook = "pending" | "seen" | "blind";

export interface DragonSight {
  /** The dragon this is about: a new dragon (or the same reloaded, a new entity) has a fresh cache. */
  dragonId: number;
  /** Whether its first look at the bot has come, and what it found (as read from its phases). */
  look: FirstLook;
  /** How the look was read: when, its phases, where the bot was. */
  settled: { at: number; how: string; where: Vec3Like; from: number } | null;
  /** The phase at the last note. */
  phase: number | null;
  /** The scan under way: when it began, the bot within its 20 at some note, the bot within 150 at the last note. */
  scan: { since: number; inRange: boolean; inCharge: boolean; where: Vec3Like; from: number } | null;
  /** Sittings seen begin (a 6 after anything but 5 or 7). */
  sittings: number;
}

const sights = new WeakMap<Bot, DragonSight>();

function dragonIn(bot: Bot): Entity | null {
  if (normalizeDimension(bot.game?.dimension) !== "the_end") return null;
  return Object.values(bot.entities).find((e) => isDragon(e) && !!e.position) ?? null;
}

function sneaking(bot: Bot): boolean {
  return !!bot.getControlState?.("sneak");
}

/** Where the scan reaches a player's feet from a dragon at `dragon`: within its 20 (10 up or down), within 150. Pure. */
export function lookReach(feet: Vec3Like, dragon: Vec3Like, sneak = false): { scan: boolean; charge: boolean; distance: number } {
  const distance = Math.hypot(feet.x - dragon.x, feet.y - dragon.y, feet.z - dragon.z);
  return { scan: distance <= SCAN_RANGE * (sneak ? SNEAK_VISIBILITY : 1) && Math.abs(feet.y - dragon.y) <= SCAN_DY, charge: distance <= CHARGE_RANGE, distance };
}

/** The bot's state of the dragon's first look, as last noted (null before any dragon was seen). */
export function dragonSight(bot: Bot): DragonSight | null {
  return sights.get(bot) ?? null;
}

/** For the tests: forget what was noted. */
export function resetDragonSight(bot: Bot): void {
  sights.delete(bot);
}

/**
 * Notes the dragon's phase and the bot's place (the reflexes' tick, every quarter second, whatever runs): its scans, and
 * the first one that reached the bot (within its 20, or within 150 at its end) settles the look: found (7 or 5 next, or a
 * charge, 8) is "seen", a take-off (4) is "blind". A scan that did not reach the bot leaves it "pending" (no look came).
 * One player assumed: with others about, a 7 may be another's (the look is left pending unless the bot was in reach).
 */
export function noteDragonSight(bot: Bot, now = Date.now()): DragonSight | null {
  const dragon = dragonIn(bot);
  let s = sights.get(bot) ?? null;
  if (!dragon) return s;
  if (!s || s.dragonId !== dragon.id) {
    s = { dragonId: dragon.id, look: "pending", settled: null, phase: null, scan: null, sittings: 0 };
    sights.set(bot, s);
  }
  const phase = dragonPhase(bot, dragon);
  const feet = bot.entity?.position;
  const alive = !!feet && bot.health > 0;
  if (phase === SCANNING) {
    if (s.phase !== SCANNING || !s.scan) {
      if (s.phase === null || !FOUND_IN_SCAN.has(s.phase)) s.sittings += 1;
      s.scan = { since: now, inRange: false, inCharge: false, where: alive ? roundPos(feet) : { x: 0, y: 0, z: 0 }, from: 0 };
    }
    if (alive) {
      const reach = lookReach(feet, dragon.position, sneaking(bot));
      if (!s.scan.inRange) s.scan.where = roundPos(feet);
      s.scan.from = Math.round(reach.distance * 10) / 10;
      s.scan.inRange ||= reach.scan;
      s.scan.inCharge = reach.charge;
    } else s.scan.inCharge = false;
  } else if (s.phase === SCANNING && s.scan && s.look === "pending" && phase !== null) {
    const scan = s.scan;
    const settle = (look: FirstLook, how: string): void => {
      s!.look = look;
      s!.settled = { at: now, how, where: scan.where, from: scan.from };
    };
    if (FOUND_IN_SCAN.has(phase) && scan.inRange) settle("seen", `it found the bot within its ${SCAN_RANGE} (phase 6 then ${phase})`);
    else if (phase === CHARGING && (scan.inRange || scan.inCharge)) settle("seen", "it charged the bot (phase 6 then 8)");
    else if (phase === TAKING_OFF && (scan.inRange || scan.inCharge)) settle("blind", "it took off without finding the bot (phase 6 then 4)");
  }
  if (phase !== SCANNING) s.scan = null;
  s.phase = phase;
  return s;
}

/** The dragon's eyes: where it is while it sits, the perch's while it lands (21g: `perchHeight`, the island's, dragonReach.ts perchY). */
export function dragonEyes(dragon: Entity | null, phase: number | null, perchHeight: number = PERCH.y): Vec3 {
  const at = dragon && phase !== null && (phase === SCANNING || FOUND_IN_SCAN.has(phase)) ? dragon.position : new Vec3(PERCH.x, perchHeight, PERCH.z);
  return new Vec3(at.x, at.y + DRAGON_EYE, at.z);
}

/** True when nothing with a collision shape lies between the dragon's eyes and the eyes of a player standing at `feet` (and they are within 128). */
export function inDragonSight(bot: Bot, feet: Vec3Like, eyes: Vec3, sneak = false): boolean {
  const to = new Vec3(feet.x, feet.y + (sneak ? SNEAK_EYE : PLAYER_EYE), feet.z);
  const distance = eyes.distanceTo(to);
  if (distance > SIGHT_RANGE) return false;
  if (distance < 0.01) return true;
  return !bot.world.raycast(eyes, to.minus(eyes).normalize(), distance);
}

/**
 * A stand that shows the bot to the sitting dragon: within the scan's reach of the perch (a margin inside it), on ground
 * below the landing dragon's reach (the feet at 64 or lower, as the portal fight's waiting stand, 11b: on this island
 * the low east side), out of the breath clouds, and in the dragon's sight from the perch. `feet` is the feet's place (the
 * cell's middle for a cell). Not the high west ground beyond the reach's 12.5 across (out of the landing reach, but the
 * dragon's take-off and low flight after a seeing sitting reach it: 11b's probes out to 15; the server test's rep 6 on
 * `8de75ee`, the bot left 18 across at feet 67, was thrown 45 west and fell 27.6 as the dragon took off).
 * 21g: the perch is the island's (dragonReach.ts perchY), as the landing reach the reflexes keep the bot out of.
 */
export function showsAt(bot: Bot, feet: Vec3Like, clouds: BreathCloud[], eyes: Vec3 = dragonEyes(null, null, perchY(bot))): boolean {
  const perch = new Vec3(eyes.x, eyes.y - DRAGON_EYE, eyes.z);
  const d = Math.hypot(feet.x - perch.x, feet.y - perch.y, feet.z - perch.z);
  if (d > SCAN_RANGE - STAND_MARGIN || Math.abs(feet.y - perch.y) > SCAN_DY - STAND_MARGIN) return false;
  if (Math.floor(feet.y + 0.05) > highestSafeFeetLanding(perchY(bot))) return false;
  const cell = { x: Math.floor(feet.x), y: Math.floor(feet.y + 0.05), z: Math.floor(feet.z) };
  if (!clouds.every((c) => clearOf(c, cell))) return false;
  return inDragonSight(bot, feet, eyes);
}

/** The bot stands now where it shows itself. */
export function showsNow(bot: Bot, clouds: BreathCloud[] = breathClouds(bot), eyes?: Vec3): boolean {
  if (!bot.entity?.onGround) return false;
  return showsAt(bot, bot.entity.position, clouds, eyes);
}

/** Bearings tried round the portal (a 24th of a turn apart, either way from the bot's), and the rings. */
const SPOT_STEPS = 12;
const RINGS = [WAIT_RADIUS, OUT_OF_REACH_RADIUS];

/**
 * The stand to go to: the portal fight's own waiting spot when it shows the bot (on the island it does: 9 out on the low
 * east ground), else the nearest spot round the portal from the bot's bearing, 9 out then 14.5, whose ground shows it.
 * Spots in `tried` (within 2) are passed over. Null when none is known to (ground not loaded, or none in sight).
 * 21g: low ground, not a hole in it (dragonFight.ts lowGroundAt, as the waiting spot).
 */
export function showStand(bot: Bot, clouds: BreathCloud[] = breathClouds(bot), tried: Vec3Like[] = []): { x: number; y: number; z: number } | null {
  const fresh = (x: number, z: number): boolean => tried.every((t) => Math.hypot(t.x - x, t.z - z) > 2);
  const fits = (x: number, z: number): { x: number; y: number; z: number } | null => {
    const ground = groundAt(bot, x, z);
    if (ground === null || !fresh(x, z)) return null;
    const perch = perchY(bot);
    if (islandKnobs.on && !lowGroundAt(bot, { x, z }, perch)) return null;
    // 21g (portalFightKnobs.noHole): no hole a cloud can fill, as the waiting spot.
    if (portalFightKnobs.noHole && holeAt(bot, x, z)) return null;
    const feet = { x: Math.floor(x) + 0.5, y: ground, z: Math.floor(z) + 0.5 };
    return showsAt(bot, feet, clouds) ? { x, y: ground, z } : null;
  };
  const spot = waitingSpot(bot, clouds);
  const own = fits(spot.x, spot.z);
  if (own) return own;
  const p = bot.entity.position;
  const bearing = Math.atan2(p.z, p.x);
  for (const radius of RINGS) {
    for (let i = 0; i <= SPOT_STEPS; i++) {
      for (const side of i === 0 ? [0] : [1, -1]) {
        const b = bearing + (side * i * Math.PI) / SPOT_STEPS;
        const found = fits(Math.cos(b) * radius, Math.sin(b) * radius);
        if (found) return found;
      }
    }
  }
  return null;
}

/**
 * The reflex's call: the dragon landing (2, 3) or scanning without having reached the bot yet (6), its first look at the
 * bot still to come, the bot within reach of that look (150 from the perch, and a margin), and not in the portal fight
 * (which waits on a stand in the open by itself). Null when the workaround is off or nothing is wanted.
 */
export function showWanted(bot: Bot, host: { portalFight?: boolean }): { why: string } | null {
  if (!dragonSightKnobs.workaround || host.portalFight) return null;
  const dragon = dragonIn(bot);
  const s = sights.get(bot);
  if (!dragon || !s || s.dragonId !== dragon.id || s.look !== "pending" || !bot.entity) return null;
  const phase = dragonPhase(bot, dragon);
  const landing = phase !== null && LANDING_PHASES.has(phase);
  const scanning = phase === SCANNING && !!s.scan && !s.scan.inRange;
  if (!landing && !scanning) return null;
  // Beyond 150 of the perch no look reaches the bot: nothing to show (the next landing is the first look then).
  const p = bot.entity.position;
  if (Math.hypot(p.x - PERCH.x, p.y - perchY(bot), p.z - PERCH.z) > CHARGE_RANGE + 10) return null;
  const what = landing ? (phase === 2 ? "flying in to land" : "landing") : "sitting and looking about";
  return {
    why: `the dragon is ${what} on the exit portal before its first look at the bot: shown to it in the open within ${SCAN_RANGE} of the portal until it has seen the bot (Minecraft 1.21.11 keeps a dragon's first sight check of a player for good: a bot it cannot see then is never targeted again, every later sitting 5 s with no turn of its head)`
  };
}

/**
 * The hook for round 11f's mc.smashCrystal (crystalHand.ts, merged with the line at the end of this round): the cut
 * program may leave the bot on its tower beside a crystal's pillar, 30 and more up. `downFirst`, when set, is called
 * first when the bot stands on a tower (a drop of more than TOWER_UP on all four sides) and says what it did (null:
 * nothing); 11f's `comeDown` (a drop the water clutch catches, else the tower dug down) is meant for it. Not set: no
 * server test of this round had the bot on a tower at a landing; without it the walk's pathfinder digs the tower down.
 */
export const showHooks: { downFirst: ((ctx: ActionContext) => Promise<string | null>) | null } = { downFirst: null };
const TOWER_UP = 3;

/** On a tower: beside the block under the feet, a drop of more than TOWER_UP on all four sides. */
export function onTower(bot: Bot): boolean {
  const p = bot.entity.position;
  const x = Math.floor(p.x);
  const y = Math.floor(p.y + 0.05);
  const z = Math.floor(p.z);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    for (let dy = 0; dy <= TOWER_UP + 1; dy++) {
      const b = bot.blockAt(new Vec3(x + dx, y - dy, z + dz));
      if (!b || b.boundingBox === "block") return false;
    }
  }
  return true;
}

/** A walk to a stand gets this long; then the next stand. */
const STAND_WALK_MS = 25000;
/** The reaction's own end: a landing and a scan take at most about 50 s (phase 2 10 to 30, 3 13 to 17, the scan 5). */
export const SHOW_MS = 75000;

function sightWords(s: DragonSight): string {
  if (!s.settled) return "";
  const w = s.settled.where;
  return `${s.settled.how}, the bot at (${w.x}, ${w.y}, ${w.z}), ${s.settled.from} from it`;
}

/**
 * Where the reaction holds the bot still (one rule for its loop, its walk's stop and the stand's check after a walk):
 * - the dragon scanning (6), the scan having reached the bot within its 20: its look has come at that tick, cached; only
 *   its answer (the next phase) is still to show: nothing a move changes;
 * - scanning, the bot beyond its 20: in the dragon's sight from its own eyes (its look at the scan's end reaches 150);
 * - else (landing, or another player's find): on a stand that shows the bot (`showsNow`, from the perch).
 * Box run g3s-fix-3: the dragon sat a block higher than the perch, the bot 18.6 from it on a stand 18.3 from the perch;
 * the loop judged by the dragon's own place (beyond the stand's 18.5) and the walk by the perch's, and the reaction spun
 * through its walks in a second and ended "no stand reached" while the look had come.
 */
export function showHold(bot: Bot, s: DragonSight, dragon: Entity, phase: number | null, clouds: BreathCloud[] = breathClouds(bot)): boolean {
  if (!bot.entity) return false;
  if (phase === SCANNING && s.scan) {
    if (s.scan.inRange) return true;
    return bot.entity.onGround && inDragonSight(bot, bot.entity.position, dragonEyes(dragon, phase, perchY(bot)), sneaking(bot));
  }
  return showsNow(bot, clouds);
}

/**
 * The reaction: to a stand that shows the bot (or held where it stands when it shows there), until the dragon's first
 * look has come (showHold says where it holds). Ends when the look has come, when the dragon is away again without one,
 * or at its time.
 */
export async function showToDragon(ctx: ActionContext, timeoutMs = SHOW_MS - 2000): Promise<string> {
  const { bot } = ctx;
  const from = bot.entity.position.clone();
  const down = showHooks.downFirst && bot.entity.onGround && onTower(bot) ? await showHooks.downFirst(ctx) : null;
  const outcome = await showLoop(ctx, Date.now() + timeoutMs, timeoutMs);
  const moved = Math.round(bot.entity.position.distanceTo(from) * 10) / 10;
  return `${down ? `${down}; ` : ""}${outcome} (the bot moved ${moved} from where it was cut)`;
}

async function showLoop(ctx: ActionContext, deadline: number, timeoutMs: number): Promise<string> {
  const { bot } = ctx;
  const tried: Vec3Like[] = [];
  let held = false;
  let walks = 0;
  let stood: Vec3Like | null = null;
  try {
    for (;;) {
      throwIfAborted(ctx);
      const s = noteDragonSight(bot);
      const dragon = dragonIn(bot);
      if (!s || !dragon || s.dragonId !== dragon.id) return "the dragon is out of sight";
      if (s.look === "seen") return `seen: ${sightWords(s)}; the dragon will target the bot at its sittings from now on`;
      if (s.look === "blind") return `not seen: ${sightWords(s)}; this dragon will not target the bot again (the version bug)`;
      const phase = dragonPhase(bot, dragon);
      if (phase === null || (!LANDING_PHASES.has(phase) && phase !== SCANNING && !FOUND_IN_SCAN.has(phase))) {
        return `the dragon is off the portal again (phase ${phase}) with no look at the bot${stood ? `; the bot stood at (${stood.x}, ${stood.y}, ${stood.z})` : ""}`;
      }
      if (Date.now() > deadline) return `no look yet after ${Math.round(timeoutMs / 1000)} s (phase ${phase})`;
      const clouds = breathClouds(bot);
      if (showHold(bot, s, dragon, phase, clouds)) {
        if (!held) {
          stopNavigation(bot);
          held = true;
          stood = roundPos(bot.entity.position);
        }
        await sleep(ctx, 100);
        continue;
      }
      held = false;
      const stand = showStand(bot, clouds, tried);
      if (!stand) {
        // No stand known to show the bot: the fight's own spot, as near as the walk gets.
        const spot = waitingSpot(bot, clouds);
        tried.length = 0;
        await walkTo(ctx, { x: spot.x, y: groundAt(bot, spot.x, spot.z) ?? Math.floor(bot.entity.position.y), z: spot.z }, Math.min(STAND_WALK_MS, deadline - Date.now()));
        walks += 1;
        if (walks > 8) return "no stand reached that shows the bot";
        continue;
      }
      await walkTo(ctx, stand, Math.min(STAND_WALK_MS, deadline - Date.now()));
      walks += 1;
      // Not held at its end (the ground there differs, or the walk fell short): the next stand.
      if (!holdNow(bot)) tried.push(stand);
      if (walks > 8) return `no stand reached that shows the bot (${tried.length} tried)`;
    }
  } finally {
    stopNavigation(bot);
  }
}

/** showHold now, from what is noted (false with no dragon or no note). */
function holdNow(bot: Bot): boolean {
  const s = sights.get(bot);
  const dragon = dragonIn(bot);
  if (!s || !dragon || s.dragonId !== dragon.id) return false;
  return showHold(bot, s, dragon, dragonPhase(bot, dragon));
}

/** A walk to the stand that ends early once the bot is held on the way (showHold), or the look has come. */
async function walkTo(ctx: ActionContext, stand: { x: number; y: number; z: number }, timeoutMs: number): Promise<void> {
  const { bot } = ctx;
  if (timeoutMs <= 0) return;
  const inner = new AbortController();
  const onAbort = (): void => inner.abort(ctx.signal.reason);
  if (ctx.signal.aborted) inner.abort(ctx.signal.reason);
  else ctx.signal.addEventListener("abort", onAbort);
  const watch = setInterval(() => {
    const s = noteDragonSight(bot);
    if (s && s.look !== "pending") inner.abort("the dragon has looked");
    else if (holdNow(bot)) inner.abort("shown on the way");
  }, 100);
  try {
    await runGoal({ ...ctx, signal: inner.signal }, new GoalWaitStand(stand.x, stand.y, stand.z, perchY(bot)), timeoutMs, "to a stand in the dragon's sight");
  } catch (error) {
    if (ctx.signal.aborted) throw error;
  } finally {
    clearInterval(watch);
    ctx.signal.removeEventListener("abort", onAbort);
  }
}

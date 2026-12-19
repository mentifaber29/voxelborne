// Round 7n: a ghast's burst through the floor (z1t-s4, 2026-11-22, 80.3 min; docs/phases/7n.md).
//
// In the Nether in full kit (a golden helmet, iron, 3 shields, an iron sword, 13 cooked beef) mc.findSpawner had
// walked the bot to (2519.5, 65, 844.4) and stood it still there for 1.8 s, on a floor one block thick with the open
// air under it down to the lava sea. A ghast 51 off fired; its fireball hit the bot (the shield up, 1.9 lost) and its
// burst took the block under the feet: the same tick the bot was in the air, at rest, and it fell straight down 35.9
// blocks into the lava (escape_lava: no face to wall off, the shore 12 off; dead 5 s later). take_cover began 12
// ticks after the hit, the bot a block down already. No walk went off an edge.
//
// A ghast's fireball bursts with power 1 where it hits. By the game's blast rays (the intensity 1.3 at most,
// run over a floor of netherrack in the round's sketch) a burst at the bot takes the top layer of a floor whose block
// a burst breaks (blast resistance under BLAST_PROOF: netherrack, soul sand and soil, nylium, magma, glowstone,
// gravel, wart and bone blocks, the nether ores), up to BURST_ACROSS from it, and never the layer under that one;
// nether bricks, blackstone, basalt and cobblestone hold. A player under a ghast's fire does not stand on one such
// layer over a drop: he steps onto ground that holds, off the fireball's line, and keeps the shield up there.
//
// Here: whether the floor under the feet gives way to a burst (one weak layer over a drop the health does not outlive
// with 7b's margin, or over lava); a ghast's shot on its way (its fireball coming at the bot, or a ghast in sight
// charging: its flag is up 10 ticks before the shot); the stands that hold within a short walk; and the reaction
// (firm_ground, reflexes.ts) that walks there under a fight's edge rules (fightEdge.ts edgeStrict).
//
// 13z (z13j-s1, 177.8 min; docs/phases/13z.md): what gives way to it. mc.findFortress had stood the bot 75 s on the end of
// its own given-up lava bridge, one block of netherrack wide 21 over the lava sea in a basalt delta (no floor that holds
// within FIRM_LOOK: the bridge, its pillar and the bridge under it all one layer, the delta's basalt 3 to 4 down across a gap
// of 4). A ghast 35 off charged: firm_ground stepped the bot 3.8 along the bridge off the burst by the keys, and the shot
// missed. Then early_gear (the stone pickaxe had broken) set a table down there and crafted, 3 s standing; the ghast's next
// shot came 3 s on, and nothing answered it: a quiet chore gave way only to a hurt or a mob at hand. The hit's burst took
// three blocks of the bridge and the table and threw the bot 3.4 off its side, 26 down into the lava. A quiet chore now
// gives way to this file's threat and to 11n's open-hit shot as a meal does (reflexes.ts choreUnderGhast; the knob below).
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import type { ActionContext } from "./context";
import { DROP_LOOK, unsafeDrop } from "./fightEdge";
import { nearestOnLine, secondsToGo } from "./fireball";
import { burstTakesTheStand, hitBackFireball, OFF_BURST, sentBackLately, stepOffTheBurst, watchFireballs } from "./ghastHitBack";
import { deepestDropBeside, lavaBeside, roundPos, runGoal, stopNavigation } from "./nav";
import { bigShotHeard, drawSeen, projectilePerceived } from "./shotSight";

type BlockInfo = { name: string; boundingBox: string };
type BlockLookup = (p: Vec3) => BlockInfo | null;
/** A block's blast resistance by its name. */
export type Resistance = (name: string) => number;

/** A block of this blast resistance or more is not broken by a ghast's burst (power 1: at most 1.3 left after a step in the air). */
export const BLAST_PROOF = 3.3;
/** How far across from a burst one layer of netherrack goes (vanilla's rays, the worst case). */
export const BURST_ACROSS = 1.8;
/** Off the fireball's line by this much a stand keeps its floor (the burst's reach across and the body's half width, a margin). */
export const OFF_LINE = 2.5;
/** A fireball whose line passes this near the bot's middle is coming at it (its box 1, the bot's half width 0.3, a margin). */
export const COMING_WITHIN = 2.5;
/** Fireballs and charging ghasts are looked at this near (the game tracks a fireball to 64, a ghast shoots from 64). */
const WATCH_WITHIN = 64;
/** Firm ground is looked for this far across (a walk of about 2 s), and 2 up or down. */
export const FIRM_LOOK = 7;
/** Off the line is looked for this far across when no firm ground is in reach. */
const ASIDE_LOOK = 4;
/** A ghast's charge flag is up for the 10 ticks before its shot. */
const CHARGE_LEAD_S = 0.5;
/** A ghast's eyes over its feet (1.21: 4 high, the eyes at 2.6). */
const GHAST_EYES = 2.6;
/** The fireball starts 4 blocks out from the ghast along its look. */
const MUZZLE = 4;
/** The reaction's limit: the walk, the wait for the burst, a second try. */
export const FIRM_GROUND_MS = 9000;
/**
 * 13z (z13j-s1): a quiet chore under way (early_gear, better_sword, junk_out, room, fill_bucket) gives way to a ghast's shot
 * at a floor its burst takes (blastThreat) and to one whose open hit's push carries the bot over a deadly edge (ghastDodge.ts
 * shotCutsMeal's reading), as a meal does (reflexes.ts choreUnderGhast). BLAST_CHORE=off: the line's (the chore runs on).
 */
export const blastChoreKnobs = {
  giveWay: (process.env.BLAST_CHORE ?? "on").trim().toLowerCase() !== "off",
  /**
   * 10h2 (docs/phases/10h2.md; ghastSand10h.itest's bridge, z9w-s3's end of a bridge one block wide over the lava sea): the
   * give-way reads the stand 10h's hit back reads too (ghastHitBack.ts burstTakesTheStand: lava or a deadly drop beside the
   * feet), for a ghast's shot coming or heard. 14d's arrows made in the Nether held the bot there under the first shot
   * (early_gear, 3 s of crafts; its table on the step ended 13z's push reading), and its burst took the floor.
   * BLAST_CHORE_STAND=off: the line's (only 13z's two readings).
   */
  stand: (process.env.BLAST_CHORE_STAND ?? "on").trim().toLowerCase() !== "off",
  /**
   * 10h2 (docs/phases/10h2.md; the bridge's second leg): 19g2's fetch of a table a cut left (crafting.ts fetchLeftTableWhy)
   * waits while a ghast fires at the bot where its burst takes the stand (fetchUnderGhastWhy). The table early_gear left on the
   * step was dug by hand before the program's next call (about 4 s, the hand held, the head on the table): the turn to the next
   * shot heard waited for the dig, and that shot burst at the bot. BLAST_CHORE_FETCH=off: the line's (fetched under the fire).
   */
  fetch: (process.env.BLAST_CHORE_FETCH ?? "on").trim().toLowerCase() !== "off",
  /**
   * 9t2 (docs/phases/9t2.md; ghastDeadEnd9t.itest's turns, z9p-s4's dead end on the lava sea's shore, the ghast 33 off firing
   * every 3 s): the give-way reads 9t's dead end too (ghastDodge.ts asideCells: no cell aside from the shot clear of fire, lava
   * and drops, where ghast_away's walk out of its sight is the answer), for a ghast's shot coming or heard. 14d's arrows made of
   * the carried makings in the Nether started early_gear at 0.3 s there, before the ghast's first shot, its hand held and its
   * window open; neither 13z's readings nor 10h2's stand hold at the dead end (a wide floor, the lava stream 2 off), so the chore
   * ran on to the first hit and the ghast's bursts let the lava in. BLAST_CHORE_DEAD_END=off: the line's.
   */
  deadEnd: (process.env.BLAST_CHORE_DEAD_END ?? "on").trim().toLowerCase() !== "off",
};
/** 10h: the hit back waits this long at least for the fireball (the shot's, or the ghast's next: it fires every 3 s). */
const HIT_BACK_MS = 3500;
/** A fireball answered once is not answered again within this (its whole flight). */
const ANSWERED_MS = 4000;
/** A ghast's charge answered once is not answered again within this: its flag is up 0.5 s, and its next shot comes 3 s on. */
const CHARGE_ANSWERED_MS = 1500;
/** The ghast's charging flag (metadata 16, a boolean). */
const GHAST_CHARGING = 16;
const BURNING = new Set(["lava", "fire", "soul_fire"]);
const EYE = 1.62;

// ---- the floor under the feet -----------------------------------------------------------------------------

/** What a weak layer gives way to: the fall after the burst (the layer and the air under it), and whether lava ends it. */
export interface LayerFall {
  fall: number;
  lava: boolean;
}

/**
 * Whether the floor block at (x, top, z) is one layer a burst breaks over a drop: the block a weak one (blast
 * resistance under BLAST_PROOF), the cell under it open, and the fall through both `deep` or more, or down to lava or
 * fire (looked at DROP_LOOK down). Null when it holds: a proof block, a second layer under it, a shallow drop, water,
 * or an unloaded block (not known to be a drop). Pure, for the tests.
 */
export function weakLayer(blockAt: BlockLookup, resistance: Resistance, x: number, top: number, z: number, deep: number): LayerFall | null {
  const floor = blockAt(new Vec3(x, top, z));
  if (!floor || floor.boundingBox !== "block" || resistance(floor.name) >= BLAST_PROOF) return null;
  for (let k = 0; k < DROP_LOOK; k++) {
    const b = blockAt(new Vec3(x, top - 1 - k, z));
    if (!b || b.name === "water") return null;
    if (BURNING.has(b.name)) return { fall: k + 1, lava: true };
    if (b.boundingBox === "block") return k > 0 && k + 1 >= deep ? { fall: k + 1, lava: false } : null;
  }
  return { fall: DROP_LOOK + 1, lava: false };
}

/** The floor cells under the box of a body whose feet are at `pos` (its half width 0.3) that hold it now. */
export function supportCells(blockAt: BlockLookup, pos: Vec3Like): Vec3[] {
  // The block the feet stand on (a soul sand's top is 0.875 up, a slab's 0.5).
  const top = Math.floor(pos.y - 0.01);
  const out: Vec3[] = [];
  const seen = new Set<string>();
  for (const dx of [-0.3, 0.3]) {
    for (const dz of [-0.3, 0.3]) {
      const x = Math.floor(pos.x + dx);
      const z = Math.floor(pos.z + dz);
      const key = `${x},${z}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (blockAt(new Vec3(x, top, z))?.boundingBox === "block") out.push(new Vec3(x, top, z));
    }
  }
  return out;
}

export interface WeakFloor {
  /** The cells that hold the body now, every one a weak layer over a drop. */
  cells: Vec3[];
  /** The shortest fall among them after a burst. */
  fall: number;
  lava: boolean;
  names: string[];
}

/**
 * Whether a burst at the bot takes the floor from under a body at `pos`: every cell that holds it one weak layer over
 * a drop the health does not outlive with 7b's margin (fightEdge.ts unsafeDrop), or over lava. Null when one of them
 * holds (the body drops a block into its crater at worst), or none holds it now (in the air). Pure, for the tests.
 */
export function floorGivesWay(blockAt: BlockLookup, resistance: Resistance, pos: Vec3Like, health: number): WeakFloor | null {
  const cells = supportCells(blockAt, pos);
  if (cells.length === 0) return null;
  const deep = unsafeDrop(health);
  let fall = Infinity;
  let lava = false;
  const names = new Set<string>();
  for (const c of cells) {
    const layer = weakLayer(blockAt, resistance, c.x, c.y, c.z, deep);
    if (!layer) return null;
    fall = Math.min(fall, layer.fall);
    lava ||= layer.lava;
    names.add(blockAt(c)?.name ?? "a block");
  }
  return { cells, fall, lava, names: [...names] };
}

/** Says what lies under the floor, for the reaction's text. */
export function describeFloor(floor: WeakFloor): string {
  const under = floor.lava ? `lava ${floor.fall} below` : floor.fall > DROP_LOOK ? `a drop of ${DROP_LOOK} or more` : `a drop of ${floor.fall}`;
  return `one layer of ${floor.names.join(" and ")} over ${under}`;
}

/** The blast resistance of a block by name, from the bot's registry (an unknown one as weak). */
export function resistanceOf(bot: Bot): Resistance {
  return (name) => (bot.registry.blocksByName[name] as { resistance?: number } | undefined)?.resistance ?? 0;
}

// ---- a ghast's shot on its way ----------------------------------------------------------------------------

export interface GhastShot {
  /** "f<id>" for a fireball, "g<id>" for a ghast's charge: each is answered once. */
  key: string;
  ghast: Entity | null;
  fireball: Entity | null;
  /** Where it comes from: the fireball now, else the ghast's middle. */
  from: Vec3;
  /** Its way (unit). */
  dir: Vec3;
  /** 9t: a fireball's place when first seen (nearer the ghast than `from`): where its way back to the ghast starts. */
  origin?: Vec3;
  /** Seconds to its burst by the bot, by the game's speeds (fireball.ts). */
  eta: number;
  why: string;
  /**
   * 24b2 (ghastDodge.ts lavaShotKnobs, docs/phases/24b2.md): a ghast's shot heard whose fireball flies in the lava, not seen
   * (shotSight.ts ghastShotThroughLava): `from` the sound's place, `ghast` the shooter. Answered only by the answers that move the
   * bot, never the hit back.
   */
  heard?: boolean;
}

const firstSeen = new WeakMap<Bot, Map<number, { t: number; at: Vec3 }>>();
/** 9t: the last shot ghastShots found on its way to the bot, and when (the search and the reflexes ask whether a ghast is firing at it). */
const lastShots = new WeakMap<Bot, { t: number; shot: GhastShot; eyes: Vec3 | null }>();

/** 9t: the last ghast's shot found on its way to the bot (a fireball coming at it, or a ghast in sight charging), and when; null with none yet. */
export function lastGhastShot(bot: Bot): { t: number; shot: GhastShot; eyes: Vec3 | null } | null {
  return lastShots.get(bot) ?? null;
}

/** 10h2: a ghast's shot at the bot seen this recent holds the fetch of a table a cut left (12b's 5 s: a ghast in sight fires every 3 s). */
export const FETCH_FIRING_MS = 5000;

/**
 * 10h2 (docs/phases/10h2.md; blastChoreKnobs.fetch), pure: why the fetch of a table a cut left waits now: the knob on, a ghast's
 * shot at the bot seen `seenAgo` ms ago (null: none) within FETCH_FIRING_MS or one heard and still answered (`heard`), and the
 * stand one its burst takes (`stand`: ghastHitBack.ts burstTakesTheStand, null: not). Null: the fetch by the rest of its rules.
 */
export function fetchUnderFire(seenAgo: number | null, heard: boolean, stand: string | null, knob = blastChoreKnobs.fetch): string | null {
  if (!knob || stand === null) return null;
  const seen = seenAgo !== null && seenAgo <= FETCH_FIRING_MS;
  if (!seen && !heard) return null;
  return `a ghast firing at the bot (its shot ${seen ? `seen ${(Math.max(0, seenAgo as number) / 1000).toFixed(1)} s ago` : "heard"}) where its burst takes the stand: ${stand}`;
}

/**
 * 10h2: fetchUnderFire on the bot now (crafting.ts fetchLeftTableWhy asks it): its last shot at the bot seen (lastGhastShot,
 * a fireball perceived or a charge seen), a ghast's shot heard (shotSight.ts bigShotHeard), the stand as 10h's hit back reads it.
 */
export function fetchUnderGhastWhy(bot: Bot, now = Date.now()): string | null {
  if (!blastChoreKnobs.fetch || !bot.entity?.position) return null;
  const last = lastGhastShot(bot);
  const seenAgo = last ? now - last.t : null;
  const heard = bigShotHeard(bot, now)?.family === "ghast";
  if (!heard && (seenAgo === null || seenAgo > FETCH_FIRING_MS)) return null;
  return fetchUnderFire(seenAgo, heard, burstTakesTheStand(bot, null));
}

/** Whether a ghast's charge flag is up: it shoots within 10 ticks. */
export function ghastCharging(entity: { metadata?: unknown[] }): boolean {
  const flag = entity.metadata?.[GHAST_CHARGING];
  return flag === true || flag === 1;
}

function ghastMiddle(ghast: Entity): Vec3 {
  return ghast.position.offset(0, (ghast.height ?? 4) / 2, 0);
}

/** Nothing solid between the two points (the game's sight is the same ray). */
function clearBetween(bot: Bot, a: Vec3, b: Vec3): boolean {
  const d = a.distanceTo(b);
  if (d < 0.5) return true;
  return !bot.world.raycast(a, b.minus(a).normalize(), d);
}

/**
 * The ghasts' shots on their way to the bot, the soonest first: a fireball within 64 whose line passes within
 * COMING_WITHIN of the bot's middle (its velocity, else the way it moved since first seen, else straight at the bot),
 * and a ghast in sight within 64 with its charge flag up (aimed at the bot: a ghast charges only at a target in its
 * sight).
 */
export function ghastShots(bot: Bot, now = Date.now()): GhastShot[] {
  if (!bot.entity?.position) return [];
  // 10h: each fireball's last sync kept from the first look (ghastHitBack.ts: the client's picture of it is 10 ticks late).
  watchFireballs(bot);
  let seen = firstSeen.get(bot);
  if (!seen) firstSeen.set(bot, (seen = new Map()));
  const middle = bot.entity.position.offset(0, 0.9, 0);
  const eyes = bot.entity.position.offset(0, EYE, 0);
  const present = new Set<number>();
  const shots: GhastShot[] = [];
  for (const e of Object.values(bot.entities) as Entity[]) {
    if (!e.position || e === bot.entity) continue;
    if (e.name === "ghast") {
      if (!ghastCharging(e as never)) continue;
      const head = ghastMiddle(e);
      const distance = head.distanceTo(middle);
      if (distance > WATCH_WITHIN || !clearBetween(bot, head, eyes)) continue;
      // 20c4 (shotSight.ts shotSightKnobs.draws): in the vanilla profile its charge only from a ghast in the view.
      if (!drawSeen(bot, e, now)) continue;
      const eta = CHARGE_LEAD_S + secondsToGo(0, Math.max(0, distance - MUZZLE));
      shots.push({ key: `g${e.id}`, ghast: e, fireball: null, from: head, dir: middle.minus(head).normalize(), eta, why: `a ghast ${Math.round(distance)} blocks away charging at the bot (its fireball's burst in about ${eta.toFixed(1)} s)` });
      continue;
    }
    if (e.name !== "fireball") continue;
    present.add(e.id);
    // 20c4 (shotSight.ts shotSightKnobs.ghasts): in the vanilla profile a fireball only once seen (its shot heard: the reflexes' turn).
    if (!projectilePerceived(bot, e, now)) continue;
    // 10h: one the bot sent back is no shot at it (its way as the client reckons it, from where it was first seen, may still read so).
    if (sentBackLately(bot, e.id)) continue;
    let first = seen.get(e.id);
    if (!first) {
      first = { t: now, at: e.position.clone() };
      seen.set(e.id, first);
    }
    const distance = e.position.distanceTo(middle);
    if (distance > WATCH_WITHIN) continue;
    const v = e.velocity ?? new Vec3(0, 0, 0);
    const moved = e.position.minus(first.at);
    // (Copies: vec3's normalize changes the vector itself, and the velocity is the entity's.)
    const dir = v.norm() > 0.01 ? v.clone().normalize() : moved.norm() > 0.5 ? moved.normalize() : middle.minus(e.position).normalize();
    const near = nearestOnLine(e.position, dir, middle);
    if (near.distance > COMING_WITHIN || near.along <= 0) continue;
    const eta = secondsToGo((now - first.t) / 1000, near.along);
    shots.push({ key: `f${e.id}`, ghast: null, fireball: e, from: e.position.clone(), dir, origin: first.at.clone(), eta, why: `a ghast's fireball ${Math.round(distance)} blocks away coming at the bot (its burst in about ${eta.toFixed(1)} s, its line ${near.distance.toFixed(1)} from the bot)` });
  }
  for (const id of seen.keys()) if (!present.has(id)) seen.delete(id);
  shots.sort((a, b) => a.eta - b.eta);
  // 9t: noted for "a ghast is firing at the bot" (ghastAway.ts ghastFiringLately); a charging ghast's eyes as it is now.
  if (shots.length > 0) lastShots.set(bot, { t: now, shot: shots[0], eyes: shots[0].ghast?.position ? shots[0].ghast.position.offset(0, GHAST_EYES, 0) : null });
  return shots;
}

const answered = new WeakMap<Bot, Map<string, number>>();

/** A shot answered (its reaction began): not answered again within ANSWERED_MS (a charge: CHARGE_ANSWERED_MS; 9y, a ghast in sight: SIGHT_ANSWERED_MS). */
export function noteAnswered(bot: Bot, key: string, now = Date.now()): void {
  let done = answered.get(bot);
  if (!done) answered.set(bot, (done = new Map()));
  done.set(key, now);
}

export interface BlastThreat {
  shot: GhastShot;
  floor: WeakFloor;
  why: string;
}

/** How long an answer of each kind of key stands (a fireball "f", a charge "g", a ghast in sight "w"). */
function answeredFor(key: string): number {
  return key.startsWith("g") ? CHARGE_ANSWERED_MS : key.startsWith("w") ? SIGHT_ANSWERED_MS : ANSWERED_MS;
}

function forgetOldAnswers(bot: Bot, now: number): Map<string, number> | undefined {
  const done = answered.get(bot);
  if (done) for (const [k, t] of done) if (now - t > answeredFor(k)) done.delete(k);
  return done;
}

/**
 * A ghast's shot not yet answered on its way to the bot standing on a floor a burst takes from under it
 * (floorGivesWay): the reason to get onto ground that holds first. Null on the ground that holds, in the air, in water
 * or lava, in a boat.
 */
export function blastThreat(bot: Bot, now = Date.now()): BlastThreat | null {
  const e = bot.entity as (Bot["entity"] & { isInWater?: boolean; isInLava?: boolean }) | undefined;
  if (!e?.position || !e.onGround || e.isInWater || e.isInLava || (bot as unknown as { vehicle?: unknown }).vehicle) return null;
  const shots = ghastShots(bot, now);
  if (shots.length === 0) return null;
  const done = forgetOldAnswers(bot, now);
  const shot = shots.find((s) => !done?.has(s.key));
  if (!shot) return null;
  const floor = floorGivesWay((p) => bot.blockAt(p), resistanceOf(bot), e.position, bot.health);
  if (!floor) return null;
  return { shot, floor, why: `${shot.why}; the floor under the feet ${describeFloor(floor)}` };
}

/** 9y: a ghast fires after 20 ticks of its target in sight; its charge flag shows the last 10. */
const FULL_CHARGE_S = 1;
/** 9y: a ghast in sight answered (firm ground walked to, or none in reach) is not answered again within this. */
const SIGHT_ANSWERED_MS = 10000;
/** 9y: the bot stands still this long first (a step of a bridge being built, a pause in a walk, are no stand). */
export const STILL_MS = 2000;
/** 9y: moved this far across, the bot is no longer standing still. */
const STILL_ACROSS = 0.3;
const stillSince = new WeakMap<Bot, { at: Vec3; t: number }>();

/** 9y: how long the bot has stood still where it is (within STILL_ACROSS, no walk under way), as noted by the calls; 0 when it walks. */
export function standingStillMs(bot: Bot, now = Date.now()): number {
  const p = bot.entity?.position;
  if (!p) return 0;
  // (A bot of the reflexes' unit tests has no control state.)
  const c: Partial<Bot["controlState"]> = bot.controlState ?? {};
  const walking = !!bot.pathfinder?.isMoving() || !!(c.forward || c.back || c.left || c.right || c.jump);
  const noted = stillSince.get(bot);
  if (walking || !noted || Math.hypot(noted.at.x - p.x, noted.at.z - p.z) > STILL_ACROSS || Math.abs(noted.at.y - p.y) > 0.5) {
    stillSince.set(bot, { at: p.clone(), t: now });
    return 0;
  }
  return now - noted.t;
}

/**
 * 9y (z9u-s5, 119.8 min): a ghast in sight within 64 while the bot stands still (no walk under way: 8w, a walk goes on)
 * on a floor a burst takes from under it, with ground that holds within reach: the reason to get onto it before the ghast
 * fires, not when its charge shows (7n's trigger: the flag 0.5 s before the shot, the burst some 1.4 s after it). The
 * run stood 64 s at the end of its own bridge one block wide over a drop of 19 (a goTo's dead end, the boat's refusal, an
 * attack on an enderman out of reach); a ghast came within 28 in sight and charged; the ground that held, 5 blocks back
 * the way the bot came and out of the ghast's sight, was 1.4 s away on foot. Only after STILL_MS standing still there
 * (standingStillMs: the reflexes' tick notes it), each ghast once within SIGHT_ANSWERED_MS (also when no ground that holds
 * is in reach). Null as blastThreat's, and while the bot walks.
 */
export function ghastSightThreat(bot: Bot, now = Date.now()): BlastThreat | null {
  const e = bot.entity as (Bot["entity"] & { isInWater?: boolean; isInLava?: boolean }) | undefined;
  if (!e?.position) return null;
  const still = standingStillMs(bot, now);
  if (!e.onGround || e.isInWater || e.isInLava || (bot as unknown as { vehicle?: unknown }).vehicle || still < STILL_MS) return null;
  const lookup: BlockLookup = (p) => bot.blockAt(p);
  const resistance = resistanceOf(bot);
  const floor = floorGivesWay(lookup, resistance, e.position, bot.health);
  if (!floor) return null;
  const done = forgetOldAnswers(bot, now);
  const middle = e.position.offset(0, 0.9, 0);
  const eyes = e.position.offset(0, EYE, 0);
  let best: { ghast: Entity; head: Vec3; distance: number } | null = null;
  for (const g of Object.values(bot.entities) as Entity[]) {
    if (g.name !== "ghast" || !g.position || done?.has(`w${g.id}`)) continue;
    const head = ghastMiddle(g);
    const distance = head.distanceTo(middle);
    if (distance > WATCH_WITHIN || (best && distance >= best.distance) || !clearBetween(bot, head, eyes)) continue;
    best = { ghast: g, head, distance };
  }
  if (!best) return null;
  const { ghast, head, distance } = best;
  const eta = FULL_CHARGE_S + secondsToGo(0, Math.max(0, distance - MUZZLE));
  const shot: GhastShot = { key: `w${ghast.id}`, ghast, fireball: null, from: head, dir: middle.minus(head).normalize(), eta, why: `a ghast ${Math.round(distance)} blocks away in sight (it fires at what it sees)` };
  // Only with ground that holds in reach: with none the reaction would only stand (toFirmGround's last answer).
  const seen = (cell: Vec3): boolean => clearBetween(bot, ghastMiddle(ghast), cell.offset(0.5, EYE, 0.5));
  if (standsNear(lookup, resistance, e.position, bot.health, { from: shot.from, dir: shot.dir }, seen).length === 0) {
    noteAnswered(bot, shot.key, now);
    return null;
  }
  return { shot, floor, why: `${shot.why}, the bot standing on ${describeFloor(floor)}` };
}

// ---- the stands that hold ---------------------------------------------------------------------------------

/** A cell a body stands in: room for it (no lava, fire or water at the feet or the head) over a floor that is a block, not magma. */
export function standable(blockAt: BlockLookup, c: Vec3): boolean {
  const feet = blockAt(c);
  const head = blockAt(c.offset(0, 1, 0));
  const floor = blockAt(c.offset(0, -1, 0));
  if (!feet || !head || !floor) return false;
  const free = (b: BlockInfo): boolean => b.boundingBox === "empty" && !BURNING.has(b.name) && b.name !== "water";
  return free(feet) && free(head) && floor.boundingBox === "block" && floor.name !== "magma_block";
}

export interface Stand {
  cell: Vec3;
  cost: number;
  /** In the shooter's sight. */
  seen: boolean;
  /** On the shot's line (within OFF_LINE of it). */
  onLine: boolean;
}

/** Whether a body at the cell's middle is within OFF_LINE of the line (ahead of its start). */
function onTheLine(line: { from: Vec3; dir: Vec3 } | null, cell: Vec3): boolean {
  if (!line) return false;
  const near = nearestOnLine(line.from, line.dir, cell.offset(0.5, 0.9, 0.5));
  return near.along > 0 && near.distance < OFF_LINE;
}

/**
 * The stands within `look` across and 2 up or down whose floor holds a burst (floorGivesWay null for a body at the
 * cell's middle), with no drop beside them the health does not outlive with 7b's margin (deepestDropBeside against
 * unsafeDrop) and no lava beside; cheapest first by the way across, a level up or down, the shooter's sight and the
 * shot's line. With `firm` false the floor's hold is not asked (the way off the line when no firm ground is near).
 * Ring by ring outward, done a ring after the sixth found. Pure but for the lookups, for the tests.
 */
export function standsNear(
  blockAt: BlockLookup,
  resistance: Resistance,
  here: Vec3Like,
  health: number,
  line: { from: Vec3; dir: Vec3 } | null,
  seen: (cell: Vec3) => boolean,
  options: { look?: number; firm?: boolean; offLine?: boolean } = {}
): Stand[] {
  const look = options.look ?? FIRM_LOOK;
  const firm = options.firm ?? true;
  const feet = new Vec3(Math.floor(here.x), Math.floor(here.y + 0.2), Math.floor(here.z));
  const deep = unsafeDrop(health);
  const out: Stand[] = [];
  let doneAt: number | null = null;
  for (let r = 0; r <= look; r++) {
    if (doneAt !== null && r > doneAt + 1) break;
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        for (const dy of [0, -1, 1, -2, 2]) {
          const cell = feet.offset(dx, dy, dz);
          if (!standable(blockAt, cell)) continue;
          if (firm && floorGivesWay(blockAt, resistance, cell.offset(0.5, 0, 0.5), health)) continue;
          if (deepestDropBeside(blockAt, cell) >= deep || lavaBeside(blockAt, cell)) continue;
          const onLine = onTheLine(line, cell);
          if (options.offLine && onLine) continue;
          const sighted = seen(cell);
          out.push({ cell, cost: Math.hypot(dx, dz) + Math.abs(dy) * 1.5 + (sighted ? 3 : 0) + (onLine ? 2 : 0), seen: sighted, onLine });
        }
      }
    }
    if (doneAt === null && out.length >= 6) doneAt = r;
  }
  return out.sort((a, b) => a.cost - b.cost);
}

// ---- the reaction -----------------------------------------------------------------------------------------

/**
 * 9y (z9u-s5): the walk's rules: no block placed (no bridge, no tower), all else the usual's. A copy. In a reaction's walk
 * the plugin prices a cell beside a deadly drop dearly (nav.ts, the danger mode's edge rule); from the end of a bridge one
 * block wide over a drop of 19 its plan to the one stand that held (the shaft the bot had come down) set a block beside
 * the bridge's root and went round through it, and the plugin's placing (back to the edge, sneaking) held the bot 1.2 s
 * of the shot's 1.9 on the bridge: the burst took it. On foot over what is there the way is the bridge itself, 5 blocks.
 */
export function onFootMovements<M extends object>(usual: M): M {
  const m = Object.assign(Object.create(Object.getPrototypeOf(usual)) as M, usual);
  const rules = m as unknown as { scafoldingBlocks: number[]; allow1by1towers: boolean };
  rules.scafoldingBlocks = [];
  rules.allow1by1towers = false;
  return m;
}

/** Walks to the first of the stands it reaches within the time, on foot (onFootMovements); the stand reached, or null. */
async function walkToOne(ctx: ActionContext, stands: Stand[], deadline: number, done: () => boolean, watch?: StepOffWatch): Promise<Stand | null> {
  const usual = ctx.bot.pathfinder.movements;
  ctx.bot.pathfinder.setMovements(onFootMovements(usual));
  // 10h: the walk left (stopped where it is) once `watch` says the burst is due with the bot still in its reach.
  const timer = watch
    ? setInterval(() => {
        if (watch.gaveUp === null && watch.giveUp()) {
          watch.gaveUp = Date.now();
          stopNavigation(ctx.bot);
        }
      }, 100)
    : null;
  try {
    for (const stand of stands.slice(0, 3)) {
      if (watch && watch.gaveUp !== null) break;
      const left = deadline - Date.now();
      if (left < 400) break;
      try {
        await runGoal(ctx, new goals.GoalBlock(stand.cell.x, stand.cell.y, stand.cell.z), left, "to firm ground");
      } catch (error) {
        if (ctx.signal.aborted) throw error;
      }
      if (ctx.bot.entity.onGround && done()) return stand;
    }
    return null;
  } finally {
    if (timer) clearInterval(timer);
    ctx.bot.pathfinder.setMovements(usual);
  }
}

/** 10h: when a walk to a stand is left for the keys' step off the burst (toFirmGround). */
interface StepOffWatch {
  giveUp: () => boolean;
  /** When it was left, or null. */
  gaveUp: number | null;
}

/** 10h: a walk to a stand that has not taken the bot out of the burst's reach this long before the burst is due is left for the keys' step off. */
const STEP_OFF_MS = 1000;
/** 10h: and this long before it when the walk has not moved the bot half a block yet (a step off with a step up in it takes 1 to 1.3 s). */
const STALLED_MS = 1600;
/** 10h: the watch's time ends this long after the burst is due (the eta's error: the burst came up to 0.2 s off it in the drills). */
const PAST_BURST_MS = 300;
/** 10h: a fireball whose burst is due sooner than this (s) is too near for a walk off it: hit back (where the burst takes the stand). */
const TOO_NEAR_S = 0.9;

/**
 * The reaction (firm_ground): onto the nearest stand that holds a burst, out of the ghast's sight and off the shot's
 * line where one is as near; with none in reach, off the line onto a stand by no deadly drop or lava (10h: first off the
 * burst by the keys, ghastHitBack.ts; a walk to a stand that leaves the bot in the burst's reach STEP_OFF_MS before it is
 * left for that; with no way off, or the fireball too near for one, the fireball hit back where the burst takes the
 * stand: the owner's last answer, not the shield where the bot stands). Walked under a
 * fight's edge rules (the step guard, fightEdge.ts edgeStrict), the shield the guard's beside it (reflexes.ts
 * shieldBeside; 8w: down while it walks from a ghast's fireball). 8w, the owner's word (keep moving): ended there, not
 * held until the shot has burst (7n held it, so that the program would not walk back onto the weak floor before it).
 */
export async function toFirmGround(ctx: ActionContext, threat: BlastThreat): Promise<string> {
  const { bot } = ctx;
  const start = Date.now();
  noteAnswered(bot, threat.shot.key);
  stopNavigation(bot);
  const from = bot.entity.position.clone();
  const lookup: BlockLookup = (p) => bot.blockAt(p);
  const resistance = resistanceOf(bot);
  const shooter = (): Vec3 => (threat.shot.ghast?.position ? ghastMiddle(threat.shot.ghast) : threat.shot.fireball?.position ?? threat.shot.from);
  const seen = (cell: Vec3): boolean => clearBetween(bot, shooter(), cell.offset(0.5, EYE, 0.5));
  const line = { from: threat.shot.from, dir: threat.shot.dir };
  const stands = standsNear(lookup, resistance, from, bot.health, line, seen);
  const lookMs = Date.now() - start;
  // 10h (the owner's word, 2026-11-25: hit back only when there is no other way): a fireball too near for any walk off its
  // burst (TOO_NEAR_S by its eta: a step off takes about that), where the burst takes the stand: hit back at once.
  if (threat.shot.fireball && threat.shot.eta < TOO_NEAR_S) {
    const weak = floorGivesWay(lookup, resistance, from, bot.health);
    const why = burstTakesTheStand(bot, weak ? describeFloor(weak) : null);
    if (why) {
      const back = await hitBackFireball(ctx, threat.shot, Math.max(1500, threat.shot.eta * 1000 + 1000));
      const at = roundPos(bot.entity.position);
      return `too near to walk off its burst (${threat.shot.eta.toFixed(1)} s), ${why}: ${back}; at (${at.x}, ${at.y}, ${at.z}) after ${((Date.now() - start) / 1000).toFixed(1)} s`;
    }
  }
  const deadline = start + Math.max(2500, threat.shot.eta * 1000 + 1500);
  const holds = (): boolean => floorGivesWay(lookup, resistance, bot.entity.position, bot.health) === null;
  // 10h (z10c-s2: the walk by the plan began, the agent's loop was held 1.4 s, then the plan found no path; the walks to
  // the next stands and off the line moved nothing in the 4.5 s, and the next burst found the bot where it was): a walk
  // that has the bot still in the burst's reach (OFF_BURST across from where the shot's line passes its middle), on a
  // floor that gives way, is left for the keys' step off below STALLED_MS before the burst is due by the shot's eta when
  // it has not moved the bot half a block yet, STEP_OFF_MS before it in any case; the walk off the line by the plan below
  // likewise, for the hit back (not after the burst: a walk then goes on).
  const burstAt = start + threat.shot.eta * 1000;
  const burstPoint = nearestOnLine(threat.shot.from, threat.shot.dir, from.offset(0, 0.9, 0)).point;
  const watch: StepOffWatch = {
    gaveUp: null,
    giveUp: () => {
      const now = Date.now();
      if (now < burstAt - STALLED_MS || now > burstAt + PAST_BURST_MS) return false;
      const p = bot.entity.position;
      if (Math.hypot(p.x - burstPoint.x, p.z - burstPoint.z) >= OFF_BURST - 0.5 || holds()) return false;
      return now >= burstAt - STEP_OFF_MS || Math.hypot(p.x - from.x, p.z - from.z) < 0.5;
    }
  };
  let reached = await walkToOne(ctx, stands, deadline, holds, watch);
  let how = "";
  if (reached) {
    how = `to firm ground ${Math.round(bot.entity.position.distanceTo(from) * 10) / 10} blocks off${reached.seen ? "" : ", out of its sight"}${reached.onLine ? "" : ", off its line"}`;
  } else {
    // No ground that holds within reach: off the shot's line at least, its burst then opens the floor elsewhere.
    // 10h (z10c-s2: the walks to 15 stands spent the 3 s, the agent's loop held, the plan "no path" after it; nothing moved
    // and the next burst took the floor): first by the keys along the floor off the burst (ghastHitBack.ts, a straight
    // walk, no plan to wait for), then the walk off the line by the plan as before.
    const keys = await stepOffTheBurst(ctx, threat.shot);
    const firmLeft = watch.gaveUp;
    const left = firmLeft !== null ? `the walk to firm ground (${stands.length} stands) left ${((firmLeft - start) / 1000).toFixed(1)} s in, the bot still in the burst's reach` : `no firm ground within ${FIRM_LOOK} (${stands.length} stands looked at)`;
    if (keys) {
      how = `${left}: ${keys}, the floor there ${holds() ? "holding" : "one weak layer"}`;
    } else {
      const aside = standsNear(lookup, resistance, bot.entity.position, bot.health, line, seen, { look: ASIDE_LOOK, firm: false, offLine: true });
      const before = bot.entity.position.clone();
      watch.gaveUp = null;
      reached = watch.giveUp() ? null : await walkToOne(ctx, aside, Math.max(deadline, Date.now() + 1500), () => !onTheLine(line, bot.entity.position.floored()), watch);
      if (reached) {
        how = `no firm ground within ${FIRM_LOOK} (${stands.length} stands looked at): off its line ${Math.round(bot.entity.position.distanceTo(before) * 10) / 10} blocks aside, the floor there still ${holds() ? "holding" : "one weak layer"}`;
      } else {
        // 10h, the owner's word (2026-11-25): with no way out, the fireball hit back, not the shield where the bot stands on
        // a floor the burst takes (z9w-s3: the end of a bridge one block wide along the ghast's line).
        const weak = floorGivesWay(lookup, resistance, bot.entity.position, bot.health);
        const why = burstTakesTheStand(bot, weak ? describeFloor(weak) : null);
        const back = why ? await hitBackFireball(ctx, threat.shot, Math.max(HIT_BACK_MS, threat.shot.eta * 1000 + 1500)) : null;
        how = back
          ? `no firm ground within ${FIRM_LOOK} and no way off its line (${stands.length} and ${aside.length} stands), ${why}: ${back}`
          : `no firm ground within ${FIRM_LOOK} and no way off its line (${stands.length} and ${aside.length} stands): the shield where it stands`;
      }
    }
  }
  // 8w, the owner's word (ghastDodge.ts: keep moving, a ghast's fireball is no reason to stand): a step, not a stop; no
  // hold there until the shot has burst (the step aside or the program's walk next).
  const at = roundPos(bot.entity.position);
  return `${how}; at (${at.x}, ${at.y}, ${at.z}) after ${((Date.now() - start) / 1000).toFixed(1)} s (looked ${lookMs} ms)`;
}

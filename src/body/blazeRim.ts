// Round 11y (docs/phases/11y.md): z11c-s2r2 (the line 2f602f6, server 2, 2026-11-27, "tried to swim in lava to escape
// Blaze"). The pearl hunt's walks had towered the bot 7 up out of a soul sand islet in the Nether's lava sea and put out two
// blocks; it stood on the second through the model's turn, its west edge 0.5 off, the lava 13 under the open column beside
// it. A blaze on the fortress's wall 21 east and 11 up fired. The guard looks for a projectile only within 12 (shield.ts
// incomingProjectile) and for a blaze's burst only within 10 (burstDue): it saw the small fireball 8.4 off, raised the shield
// 0.25 s before the hit (a raised shield blocks after a quarter second), and the open hit's knockback carried the bot 0.9 west,
// over the edge. A blocked fireball pushes nothing (no hurt, no velocity packet: 10v's arrow, the server's rule for a
// blocked projectile). In the same run at the fortress the guard saw them 2.3 to 4.1 off as well, the bot at the netherrack
// rim over the lava ("only millimetres from the edge", the owner).
//
// So, as a player does at such a rim with a blaze about: the shield up toward it in time. Where a blaze in sight within
// RIM_BLAZE_RANGE has the bot on a stand whose open hit's push carries it over a deadly edge (fightEdge.ts pushCarriesOver
// along the blaze's way through the bot and BLAZE_HIT_WAYS off it, within BLAZE_HIT_KEEP), the guard watches farther for a
// while (shield.ts watchRim: small fireballs within RIM_SHOT_RANGE, a blaze's burst within RIM_BLAZE_RANGE), between programs
// and beside one alike (the reflexes' guard and shieldBeside). Everywhere else the guard's ranges are as before.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { blazeShotAtBot } from "./farBlaze";
import { PUSH_KEEP, pushCarriesOver } from "./fightEdge";
import { RIM_BLAZE_RANGE } from "./shield";
import { recentHits } from "./threats";

type BlockLookup = (p: Vec3) => { name: string; boundingBox: string } | null;

/**
 * 11y: the floor an open hit of a blaze's small fireball may need along its way: z11c's carried the bot 0.9 (the fall's
 * ticks: 0.2 the first tick, then 0.1 a tick for six), its box over the edge 0.8 from where it stood; the drill's open hits
 * (blazeRim11y.itest) 0.6 to 1.0. Twice that.
 */
export const BLAZE_HIT_KEEP = 2;
/**
 * 11y: how far off the bot's middle (across) a fireball that hits it may pass: the body's half width and the small fireball's
 * (0.3 and 0.16). The push goes along the fireball's own way (vanilla's knockback of a projectile by its motion); a fireball
 * that hits came along the line from the blaze within this at the bot (vanilla's spread puts the misses wide: a triangle of
 * 2.297 * sqrt(sqrt(d squared)) / 2 across, about 5 at 21 off), so its way is the blaze's within atan(HIT_HALF_WIDTH / d):
 * a degree at 24 off, 6 at 5.
 */
export const HIT_HALF_WIDTH = 0.46;
const BLAZE_EYES = 1.53;
const EYES = 1.62;

/**
 * 11y: whether an open hit of a fireball from `blaze` (its feet) at a body standing at `feet` carries it over a deadly edge:
 * pushCarriesOver along the way from the blaze through the feet across and the ways a hit takes off it (HIT_HALF_WIDTH),
 * within BLAZE_HIT_KEEP. Pure.
 */
export function blazeHitCarriesOver(blockAt: BlockLookup, feet: Vec3Like, blaze: Vec3Like, health: number): boolean {
  const way = { x: feet.x - blaze.x, z: feet.z - blaze.z };
  const flat = Math.hypot(way.x, way.z);
  if (flat < 0.3) return false;
  const off = Math.atan2(HIT_HALF_WIDTH, flat);
  for (const a of [0, off, -off]) {
    const turned = { x: way.x * Math.cos(a) - way.z * Math.sin(a), z: way.x * Math.sin(a) + way.z * Math.cos(a) };
    if (pushCarriesOver(blockAt, feet, turned, health, BLAZE_HIT_KEEP)) return true;
  }
  return false;
}

/** Whether the blaze's eyes see the bot's eyes (nothing solid between): it fires only so. */
function blazeSees(bot: Bot, blaze: Entity): boolean {
  const from = blaze.position.offset(0, BLAZE_EYES, 0);
  const to = bot.entity.position.offset(0, EYES, 0);
  const d = from.distanceTo(to);
  if (d < 0.5) return true;
  return !bot.world.raycast(from, to.minus(from).normalize(), d);
}

/**
 * 11y: the health whose unsafe drop (fightEdge.ts unsafeDrop) is FALL_FREE + 1, 4: read with it, pushCarriesOver takes every
 * drop that hurts for the edge (and lava as ever).
 */
const HURT_HEALTH = 6;

/**
 * 11y: whether an open hit of a fireball from `blaze` carries the body at `feet` over a drop that hurts (4 or more) or into lava
 * (blazeHitCarriesOver read at HURT_HEALTH). The rim watch holds there: the step off a deadly rim (edge.ts stepOffBlazeRim)
 * may end on such a stand (z11c's: the tower's top, the islet 8 under it), and the guard's farther ranges go on there (the
 * drill's first runs with the step: the watch off on the tower's top, the next fireball seen 9 off, its hit threw the bot 8
 * down onto the islet). Pure.
 */
export function blazeHitDrops(blockAt: BlockLookup, feet: Vec3Like, blaze: Vec3Like): boolean {
  return blazeHitCarriesOver(blockAt, feet, blaze, HURT_HEALTH);
}

/** 11y: the rim watch's reading: its blaze, how far, whether the hit's push there is deadly (else a drop that hurts), why. */
export interface RimBlaze {
  blaze: Entity;
  distance: number;
  deadly: boolean;
  why: string;
  /** 29a: beyond RIM_BLAZE_RANGE (read because it shot at the bot, farRimKnobs.far). */
  far: boolean;
}

// ---- 29a: a blaze beyond 32 that shot at the bot (farRimKnobs) --------------------------------------------------------------
// Round 29a (docs/phases/29a.md): z29a's death (snap-6eb85cfd, 112.1 min, "tried to swim in lava"). mc.pearlHunt's walk had
// come down a spine of single soul soil blocks over the Nether's lava sea, towered the bot 6 up from it and dug the top back: it
// stood on the tower's top, one wide, open on every side, the spine 5 under, the lava 22 under, looking straight down (the dig). A blaze by the fortress 43 off,
// an open line between, fired at it for 45 s: its first hit (the shield down) pushed the bot 0.7 to the edge; the rim watch read
// nothing (blazes within 32 only), the shots 43 off are not heard (farBlaze.ts SHOT_HEARD_RANGE 32), and with the head down no
// charge and no fireball was seen (20c3, vanilla); a salvo's hit 44 s later started take_cover, whose walk to the edge met the
// salvo's next hit: off the top, 26 down into the lava. A blaze fires at what it follows within 48 (vanilla's follow range) with
// an open line; 11y's 32 was z11c's 24 with a margin. The owner's rule (11y, 2026-11-27: a blaze's fireballs push too; with a
// blaze firing, off a stand whose open hit's push carries the bot over a deadly edge, or the shield up in time; the stand safe
// against the open push, 16d) holds for a blaze 43 off as for one 21 off. So, narrowly (each off is the line, 6eb85cfd):
// - `far`: the rim watch reads a blaze beyond RIM_BLAZE_RANGE up to RIM_FAR_RANGE that shot at the bot (its hit, or a fireball of
//   its seen coming at the bot: 20c's `known`) within RIM_FAR_KEPT_MS, as one within 32: the step off its rim where a stand
//   within 2 is clear (11y), else the guard's shield, its burst read within RIM_FAR_RANGE while the watch holds (shield.ts
//   watchRim's range). A blaze 32 to 48 off that has not shot at the bot is not read (none sees what it does not know of).
// - `face` (vanilla: perception.ts, farBlaze.ts perceivedOnly): the watch's far blaze out of the view is turned to as a player
//   turns toward what hit him (aim.ts, eased; 20c3's turn toward a shot heard), the head free (between programs or in mc.wait,
//   no reaction, no walk, the hand free; reflexes.ts headFree), so its charge and its fireballs are seen and the guard's reads
//   (burstDue, incomingProjectile) answer them: beyond 32 its shots are not heard, and the guard reads only what is seen.
// RIM29A_FAR=off, RIM29A_FACE=off: the line.
const off29a = (name: string): boolean => (process.env[name] ?? "on").trim().toLowerCase() === "off";
export const farRimKnobs = { far: !off29a("RIM29A_FAR"), face: !off29a("RIM29A_FACE") };
/** 29a: a blaze this far that shot at the bot is read for the rim watch (vanilla's follow range: it fires within it). */
export const RIM_FAR_RANGE = 48;
/** 29a: a blaze's hit, or a fireball of its seen coming at the bot, this recent makes it one that shoots at the bot (its salvos come 8.6 s apart). */
export const RIM_FAR_KEPT_MS = 60_000;

/**
 * 29a: whether the blaze `id` shot at the bot within RIM_FAR_KEPT_MS: it hit the bot (threats.ts recentHits; a hit is kept until
 * the next hit of anything drops those older than its HIT_MEMORY_MS, 30 s), or a fireball of its was seen coming at it (farBlaze.ts
 * blazeShotAtBot).
 */
export function shotAtBot(bot: Bot, id: number, now = Date.now()): boolean {
  return recentHits(bot, RIM_FAR_KEPT_MS, now).some((h) => h.id === id) || blazeShotAtBot(bot, id, now, RIM_FAR_KEPT_MS);
}

/**
 * 11y: the nearest blaze in sight within RIM_BLAZE_RANGE whose fireball's open hit carries the bot over a drop that hurts or
 * into lava from where it stands (blazeHitDrops), the nearest whose hit's push is deadly (blazeHitCarriesOver) first; null
 * otherwise, and in the air or with none about. 29a (farRimKnobs.far): one beyond it up to RIM_FAR_RANGE that shot at the bot
 * (shotAtBot) too.
 */
export function blazeAtRim(bot: Bot, now = Date.now()): RimBlaze | null {
  const e = bot.entity;
  if (!e?.position || !e.onGround) return null;
  const me = e.position;
  const lookup = (p: Vec3) => bot.blockAt(p);
  let best: { blaze: Entity; distance: number; deadly: boolean } | null = null;
  for (const b of Object.values(bot.entities)) {
    if (b.name !== "blaze" || !b.position || (b as { isValid?: boolean }).isValid === false) continue;
    const distance = b.position.distanceTo(me);
    if (best?.deadly && distance >= best.distance) continue;
    if (distance > RIM_BLAZE_RANGE && !(farRimKnobs.far && distance <= RIM_FAR_RANGE && shotAtBot(bot, b.id, now))) continue;
    if (!blazeSees(bot, b) || !blazeHitDrops(lookup, me, b.position)) continue;
    const deadly = blazeHitCarriesOver(lookup, me, b.position, bot.health);
    if (!best || (deadly && !best.deadly) || (deadly === best.deadly && distance < best.distance)) best = { blaze: b, distance, deadly };
  }
  if (!best) return null;
  const over = best.deadly ? "a deadly edge" : "a drop that hurts";
  return { ...best, far: best.distance > RIM_BLAZE_RANGE, why: `a blaze ${Math.round(best.distance * 10) / 10} blocks away in sight, the bot where its fireball's open hit carries it over ${over} within ${BLAZE_HIT_KEEP}` };
}

// ---- 11y: no tower top a shooter's push carries over a deadly edge (nav.ts holdReactionsToTheClimbRule) -----------------
// z11c-s2r2's stand was its walk's own: the pearl hunt's goTo towered 7 up out of a soul sand islet in the lava sea and built a
// step up and a block on from the tower's top, the last of them the stand the blaze's hit carried it off. The climb rule
// (climbRule.ts, 5l) holds a reaction's building up while a shooter sees the bot; a program's walk is not held. Now a
// program's walk builds no step up onto a stand where a blaze or a ghast seeing the bot pushes it over a deadly edge: a
// blaze's open hit (blazeHitCarriesOver), a ghast's burst along its way (pushCarriesOver within PUSH_KEEP, 10v's reading).
// mc.pillar, the search's vantage pillar, refuses to go up at all while a shooter sees the bot (5l), and goes down after.

/** 11y: a ghast this far in sight is read for the walk's tower rule (it fires within 64). */
export const RIM_GHAST_RANGE = 64;
const GHAST_EYES = 2.6;

/** A shooter whose push a tower's top is read for: a blaze or a ghast, its feet. */
export interface RimShooter {
  name: "blaze" | "ghast";
  x: number;
  y: number;
  z: number;
}

/** 11y: the blazes within RIM_BLAZE_RANGE and the ghasts within RIM_GHAST_RANGE whose eyes see the bot's (the climb rule's sight). */
export function rimShootersSeeing(bot: Bot): RimShooter[] {
  const e = bot.entity;
  if (!e?.position) return [];
  const eyes = e.position.offset(0, EYES, 0);
  const out: RimShooter[] = [];
  for (const s of Object.values(bot.entities)) {
    if ((s.name !== "blaze" && s.name !== "ghast") || !s.position || s === e || (s as { isValid?: boolean }).isValid === false) continue;
    const from = s.position.offset(0, s.name === "ghast" ? GHAST_EYES : BLAZE_EYES, 0);
    const d = from.distanceTo(eyes);
    if (d > (s.name === "ghast" ? RIM_GHAST_RANGE : RIM_BLAZE_RANGE)) continue;
    if (d >= 0.5 && bot.world.raycast(from, eyes.minus(from).normalize(), d)) continue;
    out.push({ name: s.name, x: s.position.x, y: s.position.y, z: s.position.z });
  }
  return out;
}

/** 11y: rimShootersSeeing at most every 500 ms (the pathfinder asks per move it weighs). */
export function cachedRimShooters(bot: Bot): () => RimShooter[] {
  let at = 0;
  let seen: RimShooter[] = [];
  return () => {
    const now = Date.now();
    if (now - at > 500) {
      seen = rimShootersSeeing(bot);
      at = now;
    }
    return seen;
  };
}

/**
 * 11y: whether a step up the walk builds (a tower's, a built stair's: `next` over `node`, a block placed) ends on a stand where
 * a shooter's push carries the body over a deadly edge: a blaze's open hit (blazeHitCarriesOver), a ghast's burst along its
 * way (pushCarriesOver within PUSH_KEEP). The stand's own column from the node's floor up (the blocks the plan places) is
 * read as solid. Pure but for the lookup.
 */
export function builtOntoRim(blockAt: BlockLookup, node: Vec3Like, next: Vec3Like, shooters: readonly RimShooter[], health: number): boolean {
  if (shooters.length === 0 || next.y <= node.y) return false;
  const solid = { name: "netherrack", boundingBox: "block" };
  const lookup: BlockLookup = (p) => (Math.floor(p.x) === next.x && Math.floor(p.z) === next.z && p.y < next.y && p.y >= node.y - 1 ? solid : blockAt(p));
  const feet = { x: next.x + 0.5, y: next.y, z: next.z + 0.5 };
  return shooters.some((s) => (s.name === "blaze" ? blazeHitCarriesOver(lookup, feet, s, health) : pushCarriesOver(lookup, feet, { x: feet.x - s.x, z: feet.z - s.z }, health, PUSH_KEEP)));
}

// ---- 11y: the step off a blaze's rim (edge.ts stepOffBlazeRim) ------------------------------------------------------------
// The shield in time blocks a fireball that comes at the bot's front; one that grazes it (its course 1.1 to 1.3 off the body's
// middle, within the projectile's margin round the body) is hit where it enters that margin, over the head or beside it, and
// the shield's angle is read from there (vanilla's blocks_attacks, the horizontal way from the feet to the hit): the drill's
// stand had such hits with the shield up 1.5 s, facing the blaze (section 6). So, where a stand within reach is clear of the
// hit's push, the bot steps to it, as 10v's step aside from a ghast's burst and 10z's from a blow at a rim.

const BURNING_CELLS = new Set(["lava", "fire", "soul_fire"]);

/** A body's room in `cell`: a floor that holds (no magma), nothing solid, no lava, fire or water at the feet or the head. */
function roomFor(blockAt: BlockLookup, cell: Vec3): boolean {
  const floor = blockAt(cell.offset(0, -1, 0));
  const feet = blockAt(cell);
  const head = blockAt(cell.offset(0, 1, 0));
  if (!floor || !feet || !head) return false;
  const bad = (b: { name: string }): boolean => BURNING_CELLS.has(b.name) || b.name === "water";
  return floor.boundingBox === "block" && floor.name !== "magma_block" && feet.boundingBox === "empty" && head.boundingBox === "empty" && !bad(feet) && !bad(head);
}

/** 11y: the stands looked at for the step off a blaze's rim this far across (cells), one up or down (10z's reach). */
export const RIM_STAND_REACH = 2;

/**
 * 11y: the nearest stand (a cell, its feet's level) within RIM_STAND_REACH across and one up or down of `feet`, by a short
 * straight step (a neighbour, or two off straight or diagonal through a neighbour with room; a step up with room over the
 * head), where the open hit of a fireball from `blaze` carries the body over no deadly edge (blazeHitCarriesOver, from the
 * cell's middle), those clear of a drop that hurts too (blazeHitDrops) first; null with none. 10z's pushClearStand by the
 * blaze's push. Pure.
 */
export function blazeClearStand(blockAt: BlockLookup, feet: Vec3Like, blaze: Vec3Like, health: number, reach = RIM_STAND_REACH): Vec3 | null {
  const here = new Vec3(Math.floor(feet.x), Math.floor(feet.y + 0.2), Math.floor(feet.z));
  let best: { cell: Vec3; d: number } | null = null;
  for (let dx = -reach; dx <= reach; dx++) {
    for (let dz = -reach; dz <= reach; dz++) {
      if (dx === 0 && dz === 0) continue;
      for (const dy of [0, 1, -1]) {
        const cell = here.offset(dx, dy, dz);
        if (!roomFor(blockAt, cell)) continue;
        if (Math.max(Math.abs(dx), Math.abs(dz)) === 2) {
          if (Math.min(Math.abs(dx), Math.abs(dz)) === 1) continue;
          const via = here.offset(Math.sign(dx), 0, Math.sign(dz));
          if (!roomFor(blockAt, via) && !roomFor(blockAt, via.offset(0, dy, 0))) continue;
        }
        if (dy === 1 && blockAt(here.offset(0, 2, 0))?.boundingBox === "block") continue;
        const middle = { x: cell.x + 0.5, y: cell.y, z: cell.z + 0.5 };
        if (blazeHitCarriesOver(blockAt, middle, blaze, health)) continue;
        // One clear of a drop that hurts too first (a stand one off it by a cell counts as two off).
        const d = Math.hypot(middle.x - feet.x, middle.z - feet.z) + Math.abs(dy) * 0.5 + (blazeHitDrops(blockAt, middle, blaze) ? 2 * reach : 0);
        if (!best || d < best.d) best = { cell, d };
      }
    }
  }
  return best?.cell ?? null;
}

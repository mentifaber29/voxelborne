// Round 10h (docs/phases/10h.md): the last answers to a ghast's shot where the floor under the bot is one its burst takes,
// or a drop into lava is beside it, and no stand that holds was reached.
//
// The owner's rule stays (8w): ghasts are not stood against; the bot keeps moving, toward its goal or at least out of the
// fireball's line, never back into fire. Two deaths ended where nothing moved the bot: z10c-s2 (firm_ground's walks to 15
// stands spent its 3 s while the agent's loop was held and the planner found no path after it: "the shield where it
// stands" on one layer of soul sand over the lava sea, the next burst took it), and z9w-s3 (the end of a bridge one block
// wide over the lava sea along the ghast's line: no cell aside, "the shield raised" four times, the bursts took the steps
// under the bot and pushed it off).
//
// Here, in the order they are tried:
// - stepOffTheBurst: off the shot's line along the floor by the keys (no plan to wait for: a straight walk over standing
//   places, as 8w's step aside), to a cell OFF_BURST across from where the fireball bursts by the bot and off its line, on
//   any floor (the burst lands elsewhere), clear of fire, its way through none, no lava beside it;
// - hitBackFireball, the owner's word (2026-11-25): "yes, he may hit ghast balls back, but only when there is
//   no other way and he e.g. finds no way out". A player's swing at the fireball as it comes within reach sends it
//   off along the player's look (the game deflects such a projectile along the look); the look on the
//   fireball's box, as near the way back up to the ghast as the box allows, never down into the floor.
// The client's picture of a fireball is late: the server sends a fireball's place and motion every 10 ticks
// (a fireball's update interval), and mineflayer does not move it between them as the game's client does. The
// swing is timed by the fireball moved on from the server's last update by the game's law (flownSince, by its age).
// Round 20c5 (docs/phases/20c5.md, its follow-up; ghastShield.ts answerWay): the server answers a swing that struck the ball at
// once, its place where it was struck and its motion off along the look; that answer ends the hit back (goesOffAway), no second
// swing at a place reckoned along the old way (rim16q's walk on the review tree: the ball sent back at the bot, thrown 7.3 down).
// Round span1 (docs/phases/span1.md, ghastBridge.ts): two options for the hit back on a lava bridge one block wide alone, where
// face_ghast already stands sneaking with the weapon in hand and the look on the ghast: `atOnce`, the first look for the ball
// before the first tick's wait and no MIN_SWING on the first swing (a ghast near makes its ball 2 from the eyes, and it bursts
// 3 ticks later: cmp1-haiku); `downClear`, the look on the ball straight toward the ghast below too, and further down than
// MAX_DOWN, where the ball's way along the look meets no block within SENT_CLEAR (the bridge's floor not in it). Without them
// every hit back is as before.
// Round below1 (docs/phases/below1.md, tobyclara2 run 04): ghast_away's hit back (no cell aside, no shield: 10h's last answer, no
// option of span1's: the bridge's end was no span, the fall beside it 15 and outlived) at the north edge of a bridge's end,
// sneaking, its ghast 29 below and 33 off: the ball came up from below the edge at 42 degrees and never got a swing ("nearest 1.8
// from the eyes"). At the tick it came within reach (2.6 from the eyes) the look on it was 37.5 degrees down, past MAX_DOWN, and at
// the next one its box was 1 from the eyes (MIN_SWING) and still 30 down; it burst at the bot's head, and its push threw it off the
// bridge (15 down, 17.9 to 1.9; the next ball killed it). MAX_DOWN keeps a ball from being sent into the floor by the feet; a ball
// whose way rises comes up past the floor's edge, not over it. So (belowKnobs.rising) a swing at a ball whose way rises, with the
// raised look further down than MAX_DOWN, takes span1's choice (swingLook): the look straight toward its ghast, else the raised
// one, where the ball's way along it meets no block within SENT_CLEAR. When the hit back is used is not changed.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { sleep, throwIfAborted, type ActionContext } from "./context";
import { unsafeDrop } from "./fightEdge";
import { burstBesideClear } from "./ghastBurstBeside";
import { ghastShieldKnobs, secondSwingAfterMs } from "./ghastShield";
import { nearestOnLine, stepAsideCells } from "./fireball";
import { cellClearOfFire, walkToCell, wayThroughFire, type FireLookup } from "./fireWayOut";
import { equipUnlocked } from "./items";
import { deepestDropBeside, lavaBeside, roundPos, stopNavigation } from "./nav";
import { entityInReach } from "./vanilla";
import { projectilePerceived } from "./shotSight";

/** A large fireball's flight (the game's: acceleration 0.1, inertia 0.95). */
const ACCELERATION = 0.1;
const KEEP = 0.95;
/** Off the shot's burst by this much across (its reach for the floor 1.8, the body's half width, a margin: 8w's step aside). */
export const OFF_BURST = 3;
/** Off the shot's line by this much at the body's middle (blastFloor.ts OFF_LINE). */
const OFF_LINE = 2.5;
/** The look sent back up at least this much over the level (radians): the ball flies off up, not into the floor by the bot. */
const MIN_PITCH = (8 * Math.PI) / 180;
/** A fireball coming at the bot: its line within this of the bot's middle (blastFloor.ts COMING_WITHIN). */
const COMING_WITHIN = 2.5;
const WATCH_WITHIN = 64;
/** A fireball still flying this long after a swing at it in reach was sent back (it bursts within a few ticks of reach, a swing on a place reckoned early too). */
const SENT_BACK_MS = 700;
/**
 * No swing at a place reckoned nearer the eyes than this: the fireball meets the body about 1.3 from them, so such a place
 * is the reckoning's ghost (the ball sent back, or a tick off); a swing there turned the look steeply down at it.
 */
const MIN_SWING = 1;
/**
 * Nor with the look further down than this (radians): a ball sent along it bursts on the floor by the bot's feet. The bot
 * sneaks while it waits for the ball (its eyes 0.35 lower: a ball aimed at its middle comes in about level with them, the
 * look on its top sends it off level or up; and no step off the edge).
 */
const MAX_DOWN = (20 * Math.PI) / 180;
const SNEAK_EYE = 1.27;
const EYE = 1.62;
const TIERS = ["netherite", "diamond", "iron", "stone", "copper", "golden", "wooden"];

type Lookup = (p: Vec3) => { name: string; boundingBox: string; shapes?: number[][] } | null;

// ---- the fireball as the game moves it -------------------------------------------------------------------

/** One tick of a large fireball: moved by its motion; the motion then grows by 0.1 along itself and keeps 0.95. Pure. */
export function fireballStep(p: Vec3, v: Vec3): { p: Vec3; v: Vec3 } {
  const n = v.norm();
  const grown = n > 1e-9 ? v.plus(v.scaled(ACCELERATION / n)) : v.clone();
  return { p: p.plus(v), v: grown.scaled(KEEP) };
}

/** Where a fireball synced at `p` with motion `v` (blocks a tick) is `ticks` later. Pure. */
export function fireballAfter(p: Vec3, v: Vec3, ticks: number): Vec3 {
  let s = { p: p.clone(), v: v.clone() };
  for (let i = 0; i < ticks; i++) s = fireballStep(s.p, s.v);
  return s.p;
}

/**
 * How far a large fireball has flown `age` ticks after it was made (its motion 0.1 then, along its way): the motion before
 * the k-th move is 1.9 - 1.8 * 0.95^k, so the sum is 1.9 age - 36 (1 - 0.95^age). For a fractional age too. Pure.
 */
export function flownSince(age: number): number {
  return age <= 0 ? 0 : 1.9 * age - 36 * (1 - KEEP ** age);
}

/** The age (ticks) at which a large fireball moves `speed` a tick (the inverse of the speed law; 0 at 0.1 and under). Pure. */
export function ageAtSpeed(speed: number): number {
  if (speed <= 0.1) return 0;
  if (speed >= 1.89) return 120;
  return Math.log((1.9 - speed) / 1.8) / Math.log(KEEP);
}

interface Track {
  /** Its place as the server last sent it, when (ms, the client's clock) and its age then (ticks since it was made). */
  at: Vec3;
  /** The place the server sent before that one (null before its second). */
  prev: Vec3 | null;
  t: number;
  age: number;
  /** Its way (unit): its motion's (mineflayer scales the 1.21.9+ packets' motion by 1/8000: the length is lost, the way kept), else from its places. */
  dir: Vec3 | null;
  /** Its spawn seen (its age known from it), else the age from the speed between two places. */
  born: boolean;
}

const tracks = new WeakMap<Bot, Map<number, Track>>();
/** The fireballs sent back, and when: no shot at the bot any more (its way as the client reckons it may still read so). */
const sentBackIds = new WeakMap<Bot, Map<number, number>>();
/** A fireball sent back is no shot at the bot for this long (it flies off at 1 a tick and more). */
const SENT_BACK_FORGET_MS = 6000;

/** Whether this fireball was sent back by the bot lately (blastFloor.ts ghastShots leaves it out). */
export function sentBackLately(bot: Bot, id: number, now = Date.now()): boolean {
  const t = sentBackIds.get(bot)?.get(id);
  return t !== undefined && now - t <= SENT_BACK_FORGET_MS;
}

function noteSentBack(bot: Bot, id: number, now = Date.now()): void {
  let m = sentBackIds.get(bot);
  if (!m) sentBackIds.set(bot, (m = new Map()));
  for (const [k, t] of m) if (now - t > SENT_BACK_FORGET_MS) m.delete(k);
  m.set(id, now);
}

/**
 * The fireballs' flights kept from now on (once a bot): its place at each of the server's updates (every 10 ticks for a
 * fireball, its update interval; mineflayer does not move it between them), its age by the clock from
 * its spawn, its way. Its motion as the client has it is not used for the length: mineflayer reads 1.21.9+'s motion of a
 * spawn or a velocity packet 8000 times too short (conv.fromNotchVelocity on a value already in blocks a tick).
 */
export function watchFireballs(bot: Bot): void {
  // (A bot of the unit tests has no events.)
  if (tracks.has(bot) || typeof bot.on !== "function") return;
  const map = new Map<number, Track>();
  tracks.set(bot, map);
  const way = (v: Vec3 | undefined): Vec3 | null => (v && v.norm() > 1e-9 ? v.clone().normalize() : null);
  bot.on("entitySpawn", (e: Entity) => {
    if (e.name !== "fireball" || !e.position) return;
    map.set(e.id, { at: e.position.clone(), prev: null, t: Date.now(), age: 0, dir: way(e.velocity), born: true });
  });
  bot.on("entityMoved", (e: Entity) => {
    if (e.name !== "fireball" || !e.position) return;
    const now = Date.now();
    const t = map.get(e.id);
    if (!t) {
      map.set(e.id, { at: e.position.clone(), prev: null, t: now, age: 0, dir: way(e.velocity), born: false });
      return;
    }
    const moved = e.position.minus(t.at);
    const ticks = (now - t.t) / 50;
    // The way from its places when its motion gave none (a fireball flies straight).
    if (moved.norm() > 0.5) t.dir = moved.clone().normalize();
    if (!t.born && ticks >= 2) t.age = ageAtSpeed(moved.norm() / ticks) + ticks / 2;
    else t.age += ticks;
    t.prev = t.at;
    t.at = e.position.clone();
    t.t = now;
  });
  bot.on("entityGone", (e: Entity) => {
    map.delete(e.id);
  });
}

/** Where the fireball is `ahead` ticks from now (-1: a tick before) by its flight since the server's last update (its client place when not watched). */
export function fireballNow(bot: Bot, fireball: Entity, ahead = 0): Vec3 {
  const t = tracks.get(bot)?.get(fireball.id);
  if (!t || !t.dir) return fireball.position.clone();
  const m = Math.max(0, (Date.now() - t.t) / 50 + ahead);
  return t.at.plus(t.dir.scaled(flownSince(t.age + m) - flownSince(t.age)));
}

/**
 * 20c5 (`answerWay`, ghastShield.ts; docs/phases/20c5.md): whether the ball's motion as the server sent it (`motion`, its way:
 * mineflayer's length is off, the way kept) goes off away from the eyes at its place `at` (its feet): the server's answer to a
 * swing that struck it (the game's deflection: off along the look), not a ball still coming. Pure.
 */
export function goesOffAway(motion: Vec3 | null | undefined, at: Vec3, eyes: Vec3): boolean {
  if (!motion || (motion.x === 0 && motion.y === 0 && motion.z === 0)) return false;
  return motion.dot(at.offset(0, 0.5, 0).minus(eyes)) > 0;
}

// ---- when ----------------------------------------------------------------------------------------------

/**
 * Why the shield where the bot stands does not answer a ghast's burst here, or null: the floor under it one layer the
 * burst takes (`weakFloor`, blastFloor.ts floorGivesWay), or beside its cell lava or a drop the health does not outlive
 * (7b's margin): the burst at the bot pushes it about a block, the shield or not.
 */
export function burstTakesTheStand(bot: Bot, weakFloor: string | null): string | null {
  const e = bot.entity as (Bot["entity"] & { isInWater?: boolean; isInLava?: boolean }) | undefined;
  if (!e?.position || !e.onGround || e.isInWater || e.isInLava) return null;
  if (weakFloor) return `the floor under the feet ${weakFloor}`;
  const lookup = (p: Vec3) => bot.blockAt(p);
  const cell = new Vec3(Math.floor(e.position.x), Math.floor(e.position.y + 0.2), Math.floor(e.position.z));
  if (lavaBeside(lookup, cell)) return "lava beside the feet";
  const drop = deepestDropBeside(lookup, cell);
  if (drop >= unsafeDrop(bot.health)) return `a drop of ${drop > 20 ? "20 or more (or onto lava)" : drop} beside the feet`;
  return null;
}

// ---- off the burst by the keys ---------------------------------------------------------------------------

/** Whether a body in `cell` is within OFF_LINE of the shot's line (ahead of its start). */
function onLine(shot: { from: Vec3; dir: Vec3 }, cell: Vec3): boolean {
  const near = nearestOnLine(shot.from, shot.dir, cell.offset(0.5, 0.9, 0.5));
  return near.along > 0 && near.distance < OFF_LINE;
}

/**
 * 13z (docs/phases/13z.md; the drill ghastPier13z.itest on z13j-s1's place): on the end of a bridge one block wide that
 * runs across the ghast's line (x 163 to 167, the ghast to the north-west), the straight walk along the bridge stops at
 * its first cell OFF_BURST from the burst, and that cell lies 2.4 to 2.5 off the shot's line, just under OFF_LINE: no cell,
 * firm_ground's hit back next, and in 2 of 5 reps of the drill its swing came late and the ball hit the bot there, the
 * burst's push off the bridge into the lava. One block further along (OFF_BURST + 1) the cell lies 3.2 to 3.4 off. With no
 * cell OFF_BURST across, the walks go one block further. OFF_BURST_FURTHER=off: the line's (OFF_BURST only).
 */
export const offBurstKnobs = { further: (process.env.OFF_BURST_FURTHER ?? "on").trim().toLowerCase() !== "off" };

/**
 * The cells off the shot's burst by a straight walk over standing places (fireball.ts stepAsideCells), OFF_BURST across
 * from the point of its line nearest the bot's middle and off its line, clear of fire, the way through none, no lava
 * beside them; their floor may be one weak layer (the burst lands elsewhere). Nearest first. 13z: with none, the same one
 * block further (OFF_BURST + 1; offBurstKnobs).
 */
export function offBurstCells(bot: Bot, shot: { from: Vec3; dir: Vec3 }): Vec3[] {
  const middle = bot.entity.position.offset(0, 0.9, 0);
  const burst = nearestOnLine(shot.from, shot.dir, middle).point;
  const across = new Vec3(shot.dir.x, 0, shot.dir.z);
  const line = across.norm() > 0.05 ? across.normalize() : null;
  const lookup: FireLookup = (p) => bot.blockAt(p);
  const fit = (c: Vec3): boolean => cellClearOfFire(lookup, c) && !wayThroughFire(lookup, bot.entity.position, c) && !lavaBeside(lookup as never, c) && !onLine(shot, c);
  const cells = stepAsideCells(bot, burst, OFF_BURST, line, []).filter(fit);
  if (cells.length > 0 || !offBurstKnobs.further) return cells;
  return stepAsideCells(bot, burst, OFF_BURST + 1, line, []).filter(fit);
}

/** The walk there by the keys (8w's step: at a walk, the last of it at a sneak, stopped at the cell's middle); its words, or null with no cell. */
export async function stepOffTheBurst(ctx: ActionContext, shot: { from: Vec3; dir: Vec3; eta: number }): Promise<string | null> {
  const { bot } = ctx;
  const cells = offBurstCells(bot, shot);
  if (cells.length === 0) return null;
  const from = bot.entity.position.clone();
  const burst = nearestOnLine(shot.from, shot.dir, from.offset(0, 0.9, 0)).point;
  const cell = cells[0];
  const off = (): number => Math.hypot(bot.entity.position.x - burst.x, bot.entity.position.z - burst.z);
  await walkToCell(ctx, cell, { ms: Math.max(1500, shot.eta * 1000 + 1000), sprint: false, precise: true, done: (atCell) => atCell });
  const at = roundPos(bot.entity.position);
  const moved = Math.round(bot.entity.position.distanceTo(from) * 10) / 10;
  const clear = off() >= OFF_BURST - 0.5 && !onLine(shot, bot.entity.position.floored());
  return `off its burst by the keys: ${moved} to (${at.x}, ${at.y}, ${at.z}), ${Math.round(off() * 10) / 10} across from where it bursts${clear ? "" : ": not off it in time"}`;
}

// ---- the hit back ----------------------------------------------------------------------------------------

/** The best carried melee weapon (combat.ts chooseWeapon's order), or null: the fist sends a fireball back too. */
/** The best sword or axe carried (the fist sends a ball back too), or null. */
export function meleeWeapon(bot: Bot): string | null {
  const carried = new Set(bot.inventory.items().map((i) => i.name));
  for (const kind of ["sword", "axe"]) for (const tier of TIERS) if (carried.has(`${tier}_${kind}`)) return `${tier}_${kind}`;
  return null;
}

/** The soonest ghast's fireball within 64 whose line passes within COMING_WITHIN of the bot's middle (by its motion), or null. */
export function fireballComingAt(bot: Bot): Entity | null {
  const middle = bot.entity.position.offset(0, 0.9, 0);
  let best: { e: Entity; along: number } | null = null;
  for (const e of Object.values(bot.entities) as Entity[]) {
    if (e.name !== "fireball" || !e.position || sentBackLately(bot, e.id)) continue;
    // 20c4 (shotSight.ts shotSightKnobs.ghasts): in the vanilla profile only a fireball seen.
    if (!projectilePerceived(bot, e)) continue;
    const p = fireballNow(bot, e);
    if (p.distanceTo(middle) > WATCH_WITHIN) continue;
    const dir = tracks.get(bot)?.get(e.id)?.dir ?? middle.minus(p).normalize();
    const near = nearestOnLine(p, dir, middle);
    if (near.along <= 0 || near.distance > COMING_WITHIN) continue;
    if (!best || near.along < best.along) best = { e, along: near.along };
  }
  return best?.e ?? null;
}

/**
 * The point of the fireball's box (1 wide, at `centre`) the look goes to: the box's point nearest the ray from the eyes
 * toward `up` (the ghast's middle, else back along the fireball's way), that ray raised to MIN_PITCH over the level at
 * least. The look is on the fireball (what a player clicks is under the crosshair) and the ball goes off along it. Pure.
 */
export function aimPoint(eyes: Vec3, centre: Vec3, up: Vec3, minPitch = MIN_PITCH): Vec3 {
  const d = up.minus(eyes);
  const flat = Math.hypot(d.x, d.z);
  let dir = d.norm() > 1e-6 ? d.scaled(1 / d.norm()) : new Vec3(0, 1, 0);
  if (flat > 1e-6 && Math.atan2(d.y, flat) < minPitch) {
    const h = new Vec3(d.x / flat, 0, d.z / flat);
    dir = h.scaled(Math.cos(minPitch)).plus(new Vec3(0, Math.sin(minPitch), 0));
  }
  const t = Math.max(0, centre.minus(eyes).dot(dir));
  const q = eyes.plus(dir.scaled(t));
  const clamp = (v: number, c: number): number => Math.max(c - 0.45, Math.min(c + 0.45, v));
  return new Vec3(clamp(q.x, centre.x), clamp(q.y, centre.y), clamp(q.z, centre.z));
}

/** span1 (`downClear`): how far along the look a ball sent back must meet no block (the bridge's floor, a tower's side). */
export const SENT_CLEAR = 6;

/**
 * span1: whether a fireball at `p` (its feet: the game's ray for a hurting projectile starts there) sent off along `dir` meets no
 * solid block within SENT_CLEAR, by its feet's way and its middle's. Pure.
 */
export function sentOffClear(lookup: Lookup, p: Vec3, dir: Vec3, length = SENT_CLEAR): boolean {
  const d = dir.norm() > 1e-6 ? dir.scaled(1 / dir.norm()) : null;
  if (!d) return false;
  for (const start of [p, p.offset(0, 0.5, 0)]) {
    for (let t = 0; t <= length; t += 0.2) {
      const q = start.plus(d.scaled(t));
      if (lookup(new Vec3(Math.floor(q.x), Math.floor(q.y), Math.floor(q.z)))?.boundingBox === "block") return false;
    }
  }
  return true;
}

/** below1 (docs/phases/below1.md): a ball rising from below gets span1's look in every hit back (swingLook); off: the line. */
export const belowKnobs = { rising: (process.env.BELOW1_RISING ?? "on").trim().toLowerCase() !== "off" };

/**
 * The look of a swing at the ball whose feet are at `p`, from `eyes`, toward `up` (its ghast's middle, else back along its way), or
 * null (no swing). 10h's raised look (aimPoint), none where it goes further down than MAX_DOWN (into the floor by the feet); span1
 * (`downClear`), and below1 for a ball whose way rises (`rising`: up from below the stand's edge) where the raised look goes further
 * down than MAX_DOWN (the knob on): the look straight toward the ghast, else the raised one, the first along which the ball's way
 * meets no block within SENT_CLEAR (sentOffClear). Pure.
 */
export function swingLook(lookup: Lookup, eyes: Vec3, p: Vec3, up: Vec3, options: { downClear?: boolean; rising?: boolean } = {}): Vec3 | null {
  const centre = p.offset(0, 0.5, 0);
  const aim = aimPoint(eyes, centre, up);
  const down = Math.atan2(aim.y - eyes.y, Math.hypot(aim.x - eyes.x, aim.z - eyes.z)) < -MAX_DOWN;
  if (options.downClear || (down && options.rising && belowKnobs.rising)) {
    // span1: the look straight toward the ghast (below too), else the raised one, where the ball's way along it is clear.
    for (const look of [aimPoint(eyes, centre, up, -Math.PI / 2), aim]) if (sentOffClear(lookup, p, look.minus(eyes))) return look;
  }
  return down ? null : aim;
}

/** The fireball's box (its feet at `p`, 1 wide and 1 high) within a player's reach of the eyes and in sight (vanilla.ts), with the client's entity moved there for the look. */
function withEntityAt<T>(entity: Entity, p: Vec3, fn: () => T): T {
  const real = entity.position;
  (entity as { position: Vec3 }).position = p;
  try {
    return fn();
  } finally {
    (entity as { position: Vec3 }).position = real;
  }
}

/**
 * The hit back (the owner's last answer, nothing else left): the shield down, the best sword or axe in hand, the look on
 * the fireball coming at the bot (the shot's, or the next one of its ghast within the time), and a swing each tick its
 * box, moved on from its last sync, is within a player's reach and in sight, until it goes off away from the bot, bursts
 * or the time is up. The bot stands (there is no move left: the caller's). Its words.
 */
export async function hitBackFireball(
  ctx: ActionContext,
  shot: { fireball: Entity | null; ghast: Entity | null; eta: number },
  maxMs: number,
  options: { atOnce?: boolean; downClear?: boolean } = {}
): Promise<string> {
  const { bot } = ctx;
  watchFireballs(bot);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.usingHeldItem) bot.deactivateItem();
  bot.setControlState("sneak", true);
  const weapon = meleeWeapon(bot);
  if (weapon) {
    try {
      await equipUnlocked(ctx, weapon);
    } catch (error) {
      if (ctx.signal.aborted) throw error;
    }
  }
  const hand = weapon ?? "the hand";
  const deadline = Date.now() + maxMs;
  // 16q: whether a burst by the bot here throws it over a deadly edge (ghastBurstBeside.ts, the ball from its ghast): its second swing's wait.
  const from = shot.ghast?.position ?? shot.fireball?.position ?? null;
  const answerAfter = secondSwingAfterMs(!!from && !!bot.entity?.onGround && !burstBesideClear((p) => bot.blockAt(p), bot.entity.position, bot.health, from));
  let target: Entity | null = shot.fireball && bot.entities[shot.fireball.id] && !sentBackLately(bot, shot.fireball.id) ? (bot.entities[shot.fireball.id] as Entity) : null;
  let swings = 0;
  let refused = "";
  let sentBack: { d: number } | null = null;
  let lastNear = Infinity;
  /** Each swing: which tick's place was in reach (-1, 0, 1 from now), its box's distance from the eyes, the ticks since the server's update. */
  const at: string[] = [];
  let firstSwing: { t: number; d: number } | null = null;
  let lastSwingAt = 0;
  // 20c5 (`answerWay`, docs/phases/20c5.md): a place from the server after the first swing with the ball's motion off away from
  // the eyes is the server's answer to it: sent back (the place is where it was struck, nearer than the last: read as still
  // coming, it gave the second swing at a place reckoned along the old way, by or past the bot, and the ball back at the bot).
  const answered = (eyes: Vec3): boolean => {
    const track = target ? tracks.get(bot)?.get(target.id) : undefined;
    return ghastShieldKnobs.answerWay && !!firstSwing && !!target && !!track && track.t > firstSwing.t && goesOffAway(target.velocity, track.at, eyes);
  };
  const ghastMiddle = (): Vec3 | null => {
    const g = shot.ghast && bot.entities[shot.ghast.id] ? (bot.entities[shot.ghast.id] as Entity) : null;
    return g?.position ? g.position.offset(0, (g.height ?? 4) / 2, 0) : null;
  };
  // span1: the first look for the ball before the first tick's wait.
  let waitFirst = !options.atOnce;
  while (Date.now() < deadline) {
    throwIfAborted(ctx);
    if (waitFirst) await Promise.race([new Promise<void>((resolve) => bot.once("physicsTick", () => resolve())), sleep(ctx, 100)]);
    waitFirst = true;
    if (!target || !bot.entities[target.id]) {
      if (target && swings > 0) break;
      if (target) {
        // Burst (or gone out of the client's range) with no swing: the next one of the time.
        target = null;
        if (lastNear < 6) break;
      }
      target = fireballComingAt(bot);
      if (!target) continue;
    }
    const eyes = bot.entity.position.offset(0, bot.controlState.sneak ? SNEAK_EYE : EYE, 0);
    const now = fireballNow(bot, target);
    const next = fireballNow(bot, target, 1);
    const centreNext = next.offset(0, 0.5, 0);
    lastNear = Math.min(lastNear, now.offset(0, 0.5, 0).distanceTo(eyes));
    const track = tracks.get(bot)?.get(target.id);
    // Sent back: a place from the server after the first swing at it in reach farther from the eyes than the one before, or
    // still flying SENT_BACK_MS after it (it would have burst by then).
    if (firstSwing) {
      const synced = track ? track.at.offset(0, 0.5, 0).distanceTo(eyes) : Infinity;
      const away = !!track?.prev && track.t > firstSwing.t && synced > track.prev.offset(0, 0.5, 0).distanceTo(eyes) + 0.3;
      if (away || answered(eyes) || Date.now() - firstSwing.t > SENT_BACK_MS) {
        sentBack = { d: Number.isFinite(synced) ? synced : now.offset(0, 0.5, 0).distanceTo(eyes) };
        noteSentBack(bot, target.id);
        break;
      }
    }
    const up = ghastMiddle() ?? (track?.dir ? centreNext.minus(track.dir.scaled(20)) : centreNext.offset(0, 2, 0));
    await bot.lookAt(aimPoint(eyes, centreNext, up), true);
    // One swing on each approach: again only after a place from the server since the last swing shows the ball still coming
    // nearer (that swing missed). A swing at a ball already sent back sends it off again along a look at its reckoned place
    // by the bot, down into the floor (the drills: bursts at the bot just after a ball was sent back).
    // 16q (docs/phases/16q.md, ghastShield.ts oneSwing, z16c-s3): where a burst by the bot throws it over a deadly edge, the place
    // that shows it still coming is one come SECOND_SWING_AFTER_MS or more after the swing (the server's answer to it): the run's
    // ball and the drills' that burst by the bot (5 of 5) had a second swing on a place from just after the first.
    const comingStill = !!track?.prev && track.t > lastSwingAt + answerAfter && track.at.offset(0, 0.5, 0).distanceTo(eyes) < track.prev.offset(0, 0.5, 0).distanceTo(eyes) - 0.3;
    // (20c5: the answer come during the look's wait: read at the next tick, above.)
    if (swings > 0 && (!comingStill || answered(eyes))) continue;
    // The tick before, now and the next by the client's count (the server's may be a tick off it): a swing when one of
    // them is in reach, the look on it.
    for (const [k, p] of [[0, now], [1, next], [-1, fireballNow(bot, target, -1)]] as Array<[number, Vec3]>) {
      const reach = withEntityAt(target, p, () => entityInReach(bot, target!));
      // span1 (`atOnce`): the first swing at a ball near the eyes too (a ghast near makes it 2 off, its place the server's).
      if (!reach.ok || reach.point.distanceTo(eyes) < (options.atOnce && swings === 0 ? 0 : MIN_SWING)) continue;
      // span1 (`downClear`), below1 (a ball whose way rises: up from below the stand's edge): swingLook.
      const aim = swingLook((q) => bot.blockAt(q), eyes, p, up, { downClear: options.downClear, rising: (track?.dir?.y ?? target.velocity?.y ?? 0) > 0 });
      if (!aim) continue;
      bot.lookAt(aim, true).catch(() => undefined);
      try {
        withEntityAt(target, p, () => bot.attack(target!));
        swings += 1;
        lastSwingAt = Date.now();
        firstSwing ??= { t: Date.now(), d: p.offset(0, 0.5, 0).distanceTo(eyes) };
        if (at.length < 4) at.push(`${k}:${reach.point.distanceTo(eyes).toFixed(1)}@${track ? ((Date.now() - track.t) / 50).toFixed(1) : "?"}`);
      } catch (error) {
        refused = error instanceof Error ? error.message : String(error);
      }
      break;
    }
  }
  bot.clearControlStates();
  const swung = `${swings} swing${swings === 1 ? "" : "s"} [${at.join(" ")}]`;
  if (sentBack) return `hit back with ${hand} (${swung}): it went off away from the bot ${sentBack.d.toFixed(1)} from the eyes`;
  if (swings > 0) return `swung at it with ${hand} (${swung}): not sent back (it burst)`;
  if (!target && lastNear === Infinity) return "no fireball came at the bot in the time";
  return `no swing: it never came within reach${refused ? ` (${refused.slice(0, 120)})` : ""}${lastNear < Infinity ? `, nearest ${lastNear.toFixed(1)} from the eyes` : ""}`;
}

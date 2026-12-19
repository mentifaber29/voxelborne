// Round span1 (docs/phases/span1.md): on a lava bridge one block wide, a ghast near is faced and its fireballs are hit back.
//
// The owner's word of 2026-12-12, after two whole runs of batch cmp1 (one seed, the models compared) died the same way in the
// Nether: "why does he not hit the ghast balls back? at least when a ghast is right about him, 16 blocks or so, where he hears it,
// so he need not be looking at it, he should hit the ghast balls back, because there is no time left to walk away from an edge.
// For that he would have to look at it already as it comes nearer. And this rule should hold only very narrowly, when he is
// building a lava bridge one block wide, as here twice, not elsewhere, where he can simply walk on." It sharpens two rules of
// his: 8w ("ghasts are not stood against, keep moving") and 10h ("he may hit ghast balls back, but only when there is no other
// way"): on such a bridge there is no other way.
//
// The two deaths:
// - cmp1-haiku run 1 (t 5805 to 5852 s): mc.findFortress had built a tower 1x1 and 6 high on its own bridge of cobblestone one
//   block wide, some 30 over a lava lake, and stood 20 s on its top (19, 66, -29) planning the next bridge. A ghast came up over
//   the lake from 33 to 5 blocks in 15 s, its cries heard (the last from about 15 off), nothing of it in the trace. It charged 4.7
//   off and 2.7 under the bot's feet and fired: its fireball was made 2 from the bot's eyes and burst on it 3 ticks later.
//   ghast_away ("no cell aside clear of fire, lava and drops: out of its sight") began with the burst 0.3 s off; its push (0.7 up,
//   0.2 across) threw the bot off the tower, 44 down into the lava.
// - cmp1-sonnet run 1 (t 9545 to 9557 s): a lava bridge of 1 begun at a notch in a cliff 38 over a lava lake; a ghast 34 off fired
//   0.8 s into it, its shot heard; the bridge was given up ("a ghast's shot heard, 33 off; back to the shore"), the walk went on by
//   its plan, out onto the new block again and into a jump east over the open lava to the ledge it had come from; the ball (1.55 s
//   in flight) burst on the bot in that jump, and the jump came down beside the ledge, 37.8 into the lava. Its ghast was 34 off,
//   beyond this round's 16 (the owner's question, docs/phases/span1.md).
//
// Here:
// - spanStand (pure): the floor the body stands on is one block wide over lava: of its four sides, two across from each other are
//   open (no floor at the floor's level, nothing at the feet's) over lava within LAVA_UNDER or a drop a fall does not outlive (the
//   gaps the lava bridge itself crosses, lavaBridge.ts gapUnder). A bridge's cells, its end, a tower's top on it; not a shore.
// - spanOf: on such a stand, or the lava bridge's own routine under way (lavaBridge.ts bridgeAcross marks it: its shore stand too).
// - spanGhastNow: there, with the knob on, a ghast known (mobKnown.ts: seen, heard with an open line, its hit) within SPAN_NEAR,
//   a ghast's shot heard from within SPAN_SHOT_WITHIN, or a ghast's fireball seen coming at the bot from a ghast within
//   SPAN_SHOT_WITHIN. Else null: every ghast answer as before (8w's walk on, the step aside, ghast_away, 7n's and 9y's firm
//   ground, the bridge's walk back to its shore, 12b's and 16q's hit back).
// - faceGhastOnSpan, the reflexes' face_ghast: the program cut, the keys let go, sneak held (the edge), the best sword or axe in
//   hand, the look on the ghast (or on its shot's sound) as it comes, and each fireball that comes at the bot hit back by 10h's
//   swing (ghastHitBack.ts) at once, sent down at the ghast where nothing lies within DOWN_CLEAR along the look (the bridge's own
//   floor not in the way). No step aside, no walk out of its sight, no walk back along the bridge. Until the ghast is away
//   (beyond SPAN_LEAVE or not known for SPAN_GONE_MS) or dead, or the reaction's limit.
// - lavaBridge.ts: the bridge's routine does not sprint back to its shore for a danger spanGhastNow answers: it stands where it
//   is, sneak held, for the reflex to take the body (spanHold).
// - The owner's second word of 2026-12-12, for a ghast farther off than SPAN_SHOT_WITHIN with the bot on such a bridge: "only hit
//   the fireball back when he cannot get away and the ball would otherwise strike right at him; blocking is no use, it throws him
//   all the same; there, hitting back defuses it. Where he can, still simply walk on, or get away when he wants to flee."
//   spanShotNoWay: a ghast's fireball seen coming at the bot (blastFloor.ts ghastShots: its line within 2.5 of the bot's middle)
//   with no stand off its line (OFF_LINE) along the floor that a walk reaches before it (wayOffTheBurst: straight along the four
//   sides, by its burst's time less SPAN_START_S at a walk), or for a body on its way, no going on off the line over standing
//   ground by its own way and pace (walkOffTheLine: a jump over a gap is none); then 10h's swing (hitBackOnSpan, reflexes.ts
//   hit_back), the program's walk or a dodge under way cut for it. With such a stand every answer is as before (the walk on, the step aside, ghast_away,
//   the lava bridge's walk back to its shore), whether or not it goes there. No turn to a ghast that far before its shot.
// spanKnobs.on (SPAN_GHAST=off: the line): off, nothing of this round acts.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { TURN_DEG_PER_TICK, aimAt } from "./aim";
import { sleep, throwIfAborted, type ActionContext } from "./context";
import { OFF_LINE, ghastShots, type GhastShot } from "./blastFloor";
import { nearestOnLine } from "./fireball";
import { noteShotAnswered } from "./ghastDodge";
import { fireballComingAt, hitBackFireball, meleeWeapon, watchFireballs } from "./ghastHitBack";
import { equipUnlocked } from "./items";
import { howKnown } from "./mobKnown";
import { deadlyColumn, stopNavigation } from "./nav";
import { nearbyEntities } from "./observe";
import { bigShotHeard } from "./shotSight";
import { isDead } from "./threats";

/** span1's switch (SPAN_GHAST=off: the line, every ghast answer as before). */
export const spanKnobs = { on: (process.env.SPAN_GHAST ?? "on").trim().toLowerCase() !== "off" };

/** A ghast known this near (its middle from the bot's) is faced on the span: the owner's "16 blocks or so, where he hears it". */
export const SPAN_NEAR = 16;
/** A ghast's shot (its sound's place, its fireball's ghast) from this near is answered on the span (the owner's 16; see span1.md). */
export const SPAN_SHOT_WITHIN = 16;
/** A ghast faced is faced until it is beyond this (it drifts about 16 as it hovers). */
export const SPAN_LEAVE = 20;
/** ... or not known (seen, heard) for this long. */
export const SPAN_GONE_MS = 2000;
/** face_ghast's own limit (it ends earlier when the ghast is away); the reflexes start it again while one is near. */
export const SPAN_GHAST_MS = 30000;
/** A fireball's hit back inside face_ghast: its wait for the ball, the swing's, a margin (ghastDodge.ts HIT_BACK_LIMIT_MS). */
const SPAN_HIT_MS = 4000;
/** The lava bridge's stand for the reflex to take the body (lavaBridge.ts spanHold): a tick of the reflexes and the cut's let go. */
export const SPAN_HOLD_MS = 1500;
/** span1's second word: a stand off the shot's line is reached only by a walk that begins this long after the tick sees the ball (the tick, the program's let go). */
export const SPAN_START_S = 0.35;
/** ... and this long for a body already on its way (the next tick of the reflexes), */
export const SPAN_MOVING_START_S = 0.1;
/** ... on its way: its pace this or more (blocks a second; a walk is 4.3). */
export const SPAN_MOVING_BPS = 1.5;
/** ... at a walk (blocks a second; no sprint on a bridge one block wide). */
export const SPAN_WALK_BPS = 4.3;
/** Lava under an open side within this (lavaBridge.ts LAVA_UNDER). */
const LAVA_UNDER = 6;
/** A ghast's fireball's shooter: the ghast whose middle lies within this of the ball's way back. */
const SHOOTER_OFF_LINE = 4;

type Lookup = (p: Vec3) => { name: string; boundingBox: string } | null;

export interface SpanStand {
  /** The floor block the body stands on. */
  floor: Vec3;
  /** Its open sides (north, south, east, west). */
  open: string[];
}

const SIDES: Array<{ name: string; dx: number; dz: number }> = [
  { name: "north", dx: 0, dz: -1 },
  { name: "south", dx: 0, dz: 1 },
  { name: "east", dx: 1, dz: 0 },
  { name: "west", dx: -1, dz: 0 }
];

function solid(lookup: Lookup, p: Vec3): boolean {
  return lookup(p)?.boundingBox === "block";
}

/** lavaBridge.ts overLava: lava under the floorless cell (`feet`: its cell at the feet's level) within LAVA_UNDER, nothing solid between. */
function lavaUnder(lookup: Lookup, feet: Vec3): boolean {
  for (let dy = 1; dy <= LAVA_UNDER; dy++) {
    const b = lookup(feet.offset(0, -dy, 0));
    if (!b) return false;
    if (b.name === "lava") return true;
    if (b.boundingBox === "block") return false;
  }
  return false;
}

/**
 * Whether the side cell beside the floor (`feet`: its cell at the feet's level) is open: nothing solid at the feet's level nor at
 * the floor's, and under it lava within LAVA_UNDER or a drop a fall does not outlive (nav.ts deadlyColumn: the lava bridge's gaps).
 */
export function openSide(lookup: Lookup, feet: Vec3): boolean {
  if (solid(lookup, feet) || solid(lookup, feet.offset(0, -1, 0))) return false;
  return lavaUnder(lookup, feet) || deadlyColumn(lookup as never, feet.x, feet.y - 1, feet.z);
}

/**
 * The floor the body stands on (its cell under the feet, else the solid one under a corner of its box nearest the middle: on the
 * bridge's edge the middle hangs over the gap, sneak holding it), and whether it is one block wide over lava: two of its sides
 * across from each other open (openSide). Null when it is not (a shore, wide ground) or there is no floor under the body. Pure.
 */
export function spanStand(lookup: Lookup, position: Vec3Like): SpanStand | null {
  const y = Math.floor(position.y + 0.2) - 1;
  const under = (x: number, z: number): Vec3 => new Vec3(Math.floor(x), y, Math.floor(z));
  let floor: Vec3 | null = solid(lookup, under(position.x, position.z)) ? under(position.x, position.z) : null;
  if (!floor) {
    let best = Infinity;
    for (const [dx, dz] of [[0.3, 0.3], [0.3, -0.3], [-0.3, 0.3], [-0.3, -0.3], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]]) {
      const c = under(position.x + dx, position.z + dz);
      if (!solid(lookup, c)) continue;
      const d = Math.hypot(c.x + 0.5 - position.x, c.z + 0.5 - position.z);
      if (d < best) {
        best = d;
        floor = c;
      }
    }
  }
  if (!floor) return null;
  const open = SIDES.filter((s) => openSide(lookup, floor!.offset(s.dx, 1, s.dz))).map((s) => s.name);
  const has = (n: string): boolean => open.includes(n);
  if (!((has("north") && has("south")) || (has("east") && has("west")))) return null;
  return { floor, open };
}

// ---- the lava bridge's routine under way --------------------------------------------------------------------------------

const bridging = new WeakMap<Bot, { shore: Vec3Like; since: number }>();

/** lavaBridge.ts bridgeAcross: its routine under way from `shore` (null: ended). */
export function markBridging(bot: Bot, shore: Vec3Like | null): void {
  if (shore) bridging.set(bot, { shore: { x: shore.x, y: shore.y, z: shore.z }, since: Date.now() });
  else bridging.delete(bot);
}

/** Where the body is on a span now (its words), or null: the lava bridge's routine under way, or a stand one block wide over lava. */
export function spanOf(bot: Bot): string | null {
  if (!bot.entity?.position) return null;
  const b = bridging.get(bot);
  if (b) return `building a lava bridge one block wide from (${b.shore.x}, ${b.shore.y}, ${b.shore.z})`;
  const stand = spanStand((p) => bot.blockAt(p), bot.entity.position);
  if (!stand) return null;
  const f = stand.floor;
  return `on a stand one block wide over lava at (${f.x}, ${f.y + 1}, ${f.z}), open ${stand.open.join(", ")}`;
}

// ---- what is faced there ------------------------------------------------------------------------------------------------

export interface SpanGhast {
  /** The ghast faced, or null (a shot heard whose ghast the client has not). */
  id: number | null;
  /** Where the look goes first: the ghast's middle, or its shot's sound. */
  point: Vec3;
  distance: number;
  why: string;
}

function middleOf(e: Entity): Vec3 {
  return e.position.offset(0, (e.height ?? 4) / 2, 0);
}

/**
 * The ghast a fireball came from: of the ghasts the client has, the one whose middle lies behind the ball within SHOOTER_OFF_LINE
 * of its way back (a ghast's fireball is made 4 out of its middle along its look and flies straight), the nearest to the ball.
 */
export function shooterOf(bot: Bot, ball: Entity): Entity | null {
  const way = ball.velocity && ball.velocity.norm() > 1e-6 ? ball.velocity.clone().normalize() : bot.entity.position.offset(0, 0.9, 0).minus(ball.position).normalize();
  let best: { e: Entity; d: number } | null = null;
  for (const e of Object.values(bot.entities) as Entity[]) {
    if (e.name !== "ghast" || !e.position || isDead(bot, e)) continue;
    const back = middleOf(e).minus(ball.position);
    const along = -back.dot(way);
    if (along < -1) continue;
    const off = back.plus(way.scaled(along)).norm();
    if (off > SHOOTER_OFF_LINE) continue;
    const d = back.norm();
    if (!best || d < best.d) best = { e, d };
  }
  return best?.e ?? null;
}

/**
 * span1: what the body faces on the span now, or null (the knob off, not on a span, nothing near): a ghast's fireball seen coming
 * at the bot whose ghast is within SPAN_SHOT_WITHIN, a ghast's shot heard from within SPAN_SHOT_WITHIN, a ghast known within
 * SPAN_NEAR (the nearest).
 */
export function spanGhastNow(bot: Bot, now = Date.now()): SpanGhast | null {
  if (!spanKnobs.on || !bot.entity?.position || !ghastAbout(bot)) return null;
  const span = spanOf(bot);
  if (!span) return null;
  const middle = bot.entity.position.offset(0, 0.9, 0);
  const r = (n: number): number => Math.round(n);
  watchFireballs(bot);
  const ball = fireballComingAt(bot);
  if (ball) {
    const g = shooterOf(bot, ball);
    const d = g ? middleOf(g).distanceTo(middle) : Infinity;
    if (g && d <= SPAN_SHOT_WITHIN) return { id: g.id, point: middleOf(g), distance: d, why: `a ghast's fireball coming at the bot from a ghast ${r(d)} blocks away, ${span}: hit back, no walk off it` };
  }
  const heard = bigShotHeard(bot, now);
  if (heard && heard.family === "ghast" && heard.distance <= SPAN_SHOT_WITHIN) {
    return { id: heard.shooter.id, point: heard.point.clone(), distance: heard.distance, why: `a ghast's shot heard ${r(heard.distance)} blocks away, ${span}: turned to, its fireball hit back, no walk off it` };
  }
  let best: { e: Entity; d: number; how: string } | null = null;
  for (const e of Object.values(bot.entities) as Entity[]) {
    if (e.name !== "ghast" || !e.position || isDead(bot, e)) continue;
    const d = middleOf(e).distanceTo(middle);
    if (d > SPAN_NEAR || (best && d >= best.d)) continue;
    const how = howKnown(bot, e, now);
    if (!how) continue;
    best = { e, d, how };
  }
  if (!best) return null;
  return { id: best.e.id, point: middleOf(best.e), distance: best.d, why: `a ghast ${r(best.d)} blocks away (${best.how}), ${span}: faced, its fireballs hit back, no walk off it` };
}

/** The reactions face_ghast and the span's hit back replace there (reflexes.ts cuts them, and the quiet chores): the ghast's dodges that walk or hold, the guard's shield. */
export const SPAN_CUTS: ReadonlySet<string> = new Set(["firm_ground", "ghast_away", "step_aside", "guard"]);

// ---- a ghast farther off: hit back only with no way off its line ---------------------------------------------------------

function standing(lookup: Lookup, feet: Vec3): boolean {
  const at = lookup(feet);
  if (!solid(lookup, feet.offset(0, -1, 0)) || solid(lookup, feet) || solid(lookup, feet.offset(0, 1, 0))) return false;
  return !at || (at.name !== "lava" && at.name !== "fire" && at.name !== "soul_fire");
}

/**
 * span1's second word: a stand along the floor whose middle is OFF_LINE or more off the shot's line ahead of the ball (`from`,
 * `dir`), reached by a straight walk over standing cells (a step of one up or down) of `reach` blocks at most from `position`;
 * the nearest, or null. The four sides only: on a bridge one block wide the walk goes along it. Pure.
 */
export function wayOffTheBurst(lookup: Lookup, position: Vec3Like, shot: Pick<GhastShot, "from" | "dir">, reach: number): Vec3 | null {
  if (reach <= 0) return null;
  const start = new Vec3(Math.floor(position.x), Math.floor(position.y + 0.2), Math.floor(position.z));
  const offLine = (c: Vec3): boolean => {
    const m = c.offset(0.5, 0.9, 0.5);
    const near = nearestOnLine(shot.from, shot.dir, m);
    return near.along <= 0 ? m.distanceTo(shot.from) >= OFF_LINE : near.distance >= OFF_LINE;
  };
  let best: { c: Vec3; d: number } | null = null;
  for (const s of SIDES) {
    let cell = start;
    for (let k = 1; k <= Math.ceil(reach) + 1; k++) {
      const flat = cell.offset(s.dx, 0, s.dz);
      const next = [flat, flat.offset(0, 1, 0), flat.offset(0, -1, 0)].find((c) => standing(lookup, c));
      if (!next) break;
      cell = next;
      const d = Math.hypot(cell.x + 0.5 - position.x, cell.z + 0.5 - position.z);
      if (d > reach) break;
      if (offLine(cell)) {
        if (!best || d < best.d) best = { c: cell, d };
        break;
      }
    }
  }
  return best?.c ?? null;
}

/**
 * span1's second word, for a body on its way (the program's walk, a dodge's, the bridge's walk back): its own walk goes on off the
 * shot's line, OFF_LINE or more, over standing cells (a step of one up or down) within `reach` along `way` (its walk's direction);
 * a gap on the way (a jump over it: cmp1-sonnet's) or a stand still on the line at `reach` is no way. Pure.
 */
export function walkOffTheLine(lookup: Lookup, position: Vec3Like, way: Vec3Like, shot: Pick<GhastShot, "from" | "dir">, reach: number): boolean {
  const n = Math.hypot(way.x, way.z);
  if (n < 1e-6 || reach <= 0) return false;
  const d = { x: way.x / n, z: way.z / n };
  let y = Math.floor(position.y + 0.2);
  for (let t = 0.25; t <= reach + 1e-9; t += 0.25) {
    const q = { x: position.x + d.x * t, z: position.z + d.z * t };
    const flat = new Vec3(Math.floor(q.x), y, Math.floor(q.z));
    const cell = [flat, flat.offset(0, 1, 0), flat.offset(0, -1, 0)].find((c) => standing(lookup, c));
    if (!cell) return false;
    y = cell.y;
    const near = nearestOnLine(shot.from, shot.dir, new Vec3(q.x, y + 0.9, q.z));
    if (near.along <= 0 || near.distance >= OFF_LINE) return true;
  }
  return false;
}

export interface SpanShot {
  shot: GhastShot;
  ghast: Entity | null;
  why: string;
}

/**
 * span1's second word: on the span (spanOf), a ghast's fireball seen coming at the bot (the soonest) with no stand off its line
 * that a walk reaches before its burst (wayOffTheBurst); null otherwise (the knob off, no span, no ball, a way off: every
 * answer as before). Its ghast at any distance: one within SPAN_SHOT_WITHIN is face_ghast's first (reflexes.ts).
 */
export function spanShotNoWay(bot: Bot, now = Date.now()): SpanShot | null {
  if (!spanKnobs.on || !bot.entity?.position || !ghastAbout(bot)) return null;
  const span = spanOf(bot);
  if (!span) return null;
  const shot = ghastShots(bot, now).find((s) => s.fireball !== null);
  if (!shot?.fireball) return null;
  // A body on its way (the program's walk, a dodge's, the bridge's walk back): "walk on where it can", by its own way and pace;
  // one standing: any straight walk along the floor (the dodges' and the walk back's), after the time to set off.
  const lookup: Lookup = (p) => bot.blockAt(p);
  const v = bot.entity.velocity;
  const pace = v ? Math.hypot(v.x, v.z) * 20 : 0;
  const moving = pace >= SPAN_MOVING_BPS;
  const reach = moving ? Math.max(0, shot.eta - SPAN_MOVING_START_S) * pace : Math.max(0, shot.eta - SPAN_START_S) * SPAN_WALK_BPS;
  if (moving ? walkOffTheLine(lookup, bot.entity.position, v, shot, reach) : wayOffTheBurst(lookup, bot.entity.position, shot, reach)) return null;
  const ghast = shooterOf(bot, shot.fireball as Entity);
  const off = ghast ? ` from a ghast ${Math.round(middleOf(ghast).distanceTo(bot.entity.position.offset(0, 0.9, 0)))} blocks away` : "";
  const said = moving ? `its walk not off its line over standing ground within ${reach.toFixed(1)} before it` : `no stand off its line within ${reach.toFixed(1)} along the floor before it`;
  return { shot, ghast, why: `${shot.why}${off}; ${span}; ${said}: hit back (no shield, no walk)` };
}

/** span1's second word: the ball hit back (10h's swing at once, sent down at its ghast where its way is clear); the shot answered. Its words. */
export async function hitBackOnSpan(ctx: ActionContext, s: SpanShot): Promise<string> {
  noteShotAnswered(ctx.bot, s.shot.key);
  return hitBackFireball(ctx, { fireball: s.shot.fireball as Entity | null, ghast: s.ghast, eta: s.shot.eta }, Math.max(1500, s.shot.eta * 1000 + 1500), { atOnce: true, downClear: true });
}

/** Whether the client has a ghast or a fireball at all (the span's lookups only then). */
function ghastAbout(bot: Bot): boolean {
  for (const e of Object.values(bot.entities) as Entity[]) if (e.name === "ghast" || e.name === "fireball") return true;
  return false;
}

// ---- face_ghast ---------------------------------------------------------------------------------------------------------

/**
 * face_ghast (reflexes.ts): on the span, the ghast faced and its fireballs hit back, nothing else moved. Sneak held, the keys let
 * go, the best sword or axe in hand (the fist sends a ball back too), the look on the ghast as it moves (on the shot's sound first
 * for a shot heard), and each fireball coming at the bot hit back at once (ghastHitBack.ts hitBackFireball, `atOnce`, and sent
 * down at the ghast where the way along the look is clear, `downClear`). Ends when no ghast is known within SPAN_LEAVE for
 * SPAN_GONE_MS with no fireball coming, the one faced dead, or `maxMs` up. Its words.
 */
export async function faceGhastOnSpan(ctx: ActionContext, first: SpanGhast, maxMs = SPAN_GHAST_MS): Promise<string> {
  const { bot } = ctx;
  watchFireballs(bot);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.usingHeldItem) bot.deactivateItem();
  bot.setControlState("sneak", true);
  const weapon = meleeWeapon(bot);
  if (weapon && bot.heldItem?.name !== weapon) {
    try {
      await equipUnlocked(ctx, weapon);
    } catch (error) {
      if (ctx.signal.aborted) throw error;
    }
  }
  const began = Date.now();
  const deadline = began + maxMs;
  let faced: number | null = first.id;
  let point: Vec3 | null = first.point.clone();
  let lastKnown = Date.now();
  const hits: string[] = [];
  let turned = false;
  const where = (): string => {
    const p = bot.entity.position;
    return `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`;
  };
  try {
    while (Date.now() < deadline) {
      throwIfAborted(ctx);
      if (!bot.controlState.sneak) bot.setControlState("sneak", true);
      const ball = fireballComingAt(bot);
      if (ball) {
        const g = shooterOf(bot, ball);
        const words = await hitBackFireball(ctx, { fireball: ball, ghast: g, eta: 1 }, SPAN_HIT_MS, { atOnce: true, downClear: true });
        hits.push(words);
        lastKnown = Date.now();
        continue;
      }
      // The ghast to face: the one faced while it is known within SPAN_LEAVE, else the nearest known there.
      const middle = bot.entity.position.offset(0, 0.9, 0);
      const known = (e: Entity | undefined): e is Entity => !!e?.position && e.name === "ghast" && !isDead(bot, e) && middleOf(e).distanceTo(middle) <= SPAN_LEAVE && howKnown(bot, e) !== null;
      let g = faced !== null ? (bot.entities[faced] as Entity | undefined) : undefined;
      if (faced !== null && g && isDead(bot, g)) return `the ghast faced is dead; ${hits.length} fireball${hits.length === 1 ? "" : "s"} met${hits.length ? `: ${hits.join("; ")}` : ""}; at ${where()}`;
      if (!known(g)) {
        g = (Object.values(bot.entities) as Entity[]).filter(known).sort((a, b) => middleOf(a).distanceTo(middle) - middleOf(b).distanceTo(middle))[0];
        if (g) faced = g.id;
      }
      if (g) {
        lastKnown = Date.now();
        point = middleOf(g);
      } else if (Date.now() - lastKnown >= SPAN_GONE_MS) {
        return `no ghast known within ${SPAN_LEAVE} for ${SPAN_GONE_MS / 1000} s; ${hits.length} fireball${hits.length === 1 ? "" : "s"} met${hits.length ? `: ${hits.join("; ")}` : ""}; faced ${((Date.now() - began) / 1000).toFixed(1)} s at ${where()}`;
      }
      if (point) {
        // The first turn as a player turns (aim.ts, at most TURN_DEG_PER_TICK a tick); then the look kept on it each tick.
        if (!turned) {
          await aimAt(bot, point, { perTick: TURN_DEG_PER_TICK, settle: 0, ease: true, signal: ctx.signal }).catch(() => 0);
          turned = true;
        } else {
          await bot.lookAt(point, true).catch(() => undefined);
        }
      }
      await Promise.race([new Promise<void>((resolve) => bot.once("physicsTick", () => resolve())), sleep(ctx, 100)]);
    }
    return `faced ${maxMs / 1000} s (its limit); ${hits.length} fireball${hits.length === 1 ? "" : "s"} met${hits.length ? `: ${hits.join("; ")}` : ""}; at ${where()}`;
  } finally {
    bot.clearControlStates();
  }
}

// ---- the lava bridge's stand ----------------------------------------------------------------------------------------------

/**
 * lavaBridge.ts bridgeAcross: for a danger that spanGhastNow answers (a ghast near, its shot), or a ghast within SPAN_NEAR the
 * bridge's own look sees (lavaBridgeThreat's: the drill's F once saw it 0.2 s before mobKnown knew it, and sprinted back), the
 * bridge does not sprint back along itself to its shore: it stands where it is, sneak held and the other keys let go, until the
 * reflex takes the body (the program's abort: thrown) or SPAN_HOLD_MS (true: the walk back as before then). False at once
 * without such a danger.
 */
export async function spanHold(ctx: ActionContext): Promise<boolean> {
  const { bot } = ctx;
  const seen = (): boolean => !!spanOf(bot) && nearbyEntities(bot, { maxDistance: SPAN_NEAR }).some((e) => e.name === "ghast");
  if (!spanGhastNow(bot) && !(spanKnobs.on && seen())) return false;
  for (const k of ["forward", "back", "left", "right", "sprint", "jump"] as const) bot.setControlState(k, false);
  bot.setControlState("sneak", true);
  const until = Date.now() + SPAN_HOLD_MS;
  while (Date.now() < until) {
    throwIfAborted(ctx);
    await sleep(ctx, 50);
  }
  return true;
}

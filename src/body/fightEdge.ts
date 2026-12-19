// Round 7b: the edges of a fight (z1m-s2c, 104.7 min, "doomed to fall by Skeleton"; docs/phases/7b.md).
//
// At y -19 by a ravine, in full iron with a shield and a diamond sword at health 14.8, the defend reflex chased a
// skeleton across the ravine down a stair of one-block steps. At a step's corner the pathfinder pressed a
// sprint-jump (its check counts a node as reached in the air) and let go of every key the tick after; the step
// guard (6b) had judged the jump with the keys held all the way, a landing on the ledge beyond within 4. Without
// them the bot came down short, 18 into the ravine, 15 hurt. The rim guard (5k) took a drop for an edge only at 21
// and more, and the step back before a fight (5i) only at 20. A player walks after a shooter only along ground
// that holds, and not off a drop that hurts more than its health allows.
//
// Here: the drop a fight may not go over, by the health left; whether the bot is in a fight (mc.attack's chase,
// the defend and fight_close reactions); a column's depth; and whether a shooter stands across such a drop (the
// defend reflex then takes cover from it instead of the chase). 7n: the same edge rules for the reflexes' movements
// out of a danger (edgeStrict).
// 23a3: in a fight, no step onto a floating floor over lava or a deadly drop, and no chase at a mob on or beside one: the
// fight meets it from the floor that holds (fightFloorKnobs; docs/phases/23a3.md).
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { FALLING_BLOCK, floatingAt, floatingFloorAt } from "./floatingFloor";
import { reactingOf } from "./reacting";
import { shieldKind } from "./shield";
import { withParched } from "./parched";
import { entityInReach } from "./vanilla";

type BlockLookup = (p: Vec3) => { name: string; boundingBox: string } | null;

/** A fall of n blocks hurts n - 3; armour takes none of it. */
export const FALL_FREE = 3;
/** The deepest landing a fight's step or jump may have when the fight did not plan it: a drop that does not hurt. */
export const FIGHT_LANDING = 3;
/** The health a drop met in a fight must leave: 3 hearts, an arrow and a blow after the landing. */
export const FIGHT_FALL_MARGIN = 6;
/** A column is looked at this deep: past it a drop is as deadly as any (nav.ts's DEADLY_DROP + 1). */
export const DROP_LOOK = 21;

/**
 * The shallowest drop, in blocks below the floor's level, whose hurt (n - 3) would leave less than
 * FIGHT_FALL_MARGIN of `health`: never under FALL_FREE + 1 (a drop of 3 hurts nothing), never over DROP_LOOK.
 * At 20 it is 18, at 14.8 (z1m-s2c) 12, at 10 8, at 6 and less 4.
 */
export function unsafeDrop(health: number): number {
  return Math.min(DROP_LOOK, Math.max(FALL_FREE + 1, Math.floor(health - FIGHT_FALL_MARGIN + FALL_FREE) + 1));
}

const BURNING = new Set(["lava", "fire", "soul_fire"]);

/**
 * How far the column from (x, top, z) down is open: 0 when (x, top, z) holds a block, else the blocks down to the
 * first one that holds; DROP_LOOK when none does within it, or when lava or fire lies under the open part. Water
 * breaks a fall (0); an unloaded block ends the look (0: not known to be a drop). `top` is a floor's level (the
 * feet's y - 1), as for nav.ts's deadlyColumn.
 */
export function columnDrop(blockAt: BlockLookup, x: number, top: number, z: number): number {
  for (let dy = 0; dy < DROP_LOOK; dy++) {
    const b = blockAt(new Vec3(x, top - dy, z));
    if (!b || b.name === "water") return 0;
    if (BURNING.has(b.name)) return dy > 0 ? DROP_LOOK : 0;
    if (b.boundingBox === "block") return dy;
  }
  return DROP_LOOK;
}

// ---- 10v: a push at a deadly edge ------------------------------------------------------------------------
// Since 10n the bot takes its own knockback as the server sends it (motionFix.ts): a mob's blow or an arrow carries it
// about 2 blocks on the ground (10n's probe: 1.99), a ghast's burst by it about 1.4 (10v's 7n drill) and a direct hit's
// blow with its burst up to 2.8 (10n's probe). The owner's rule for a creeper's blast (8m: at least 2 blocks from a deep
// edge along the push, creeper.ts blastPushesOver) generalised to every push: PUSH_KEEP of floor along the push's way.

/** 10v: the floor a push may need along its way: the longest push measured (a fireball's direct hit, 2.8) and a margin. */
export const PUSH_KEEP = 3;

/**
 * 10v: whether a push along `way` (its direction across; its length does not matter) carries a body standing at `feet`
 * into a deadly place within `keep` across: along the level line from the feet, every half block, a block at the feet's
 * level stops the push (false); lava or fire at the feet's or the floor's level is deadly (true); a block at the floor's
 * level is floor, on; an open column the health does not outlive with 7b's margin (columnDrop against unsafeDrop: lava
 * under it at any depth, water breaks the fall) is the drop (true). 8m's blastPushesOver with the way given and lava at
 * the level counted. Pure.
 */
export function pushCarriesOver(blockAt: BlockLookup, feet: Vec3Like, way: { x: number; z: number }, health: number, keep = PUSH_KEEP): boolean {
  return pushRead(blockAt, feet, way, health, keep).line;
}

// ---- 19d9: a diagonal closed by two blocks, in 10z's and 16d's readings of a blow's push --------------------------------------
// The owner (2026-12-05, his Q148: 19d5's question 1; docs/phases/19d9.md): 10z's and 16d's readings of a blow's push take a
// diagonal cell with a block on both its sides toward the body's cell as closed, as 11p's fence does (rimFence.ts fencedLookup:
// a body in its cell passes no corner between two blocks). pushCarriesOver's line, read every half block, goes from the feet's
// cell straight into such a diagonal where it runs near the corner's point: in z11a's corner cell with off_the_rim's fence of 2
// (rimFence11p's fenced, 19d5's cause 2) the line toward the north-west passed between the two fence blocks into the open drop,
// and 10z's step walked the bot out of the fenced cell onto a stand one up, where the next blocked push carried it over (19d4's
// pair). The rule is 11p's: only the diagonals of the feet's own cell, at the feet's level. Only in 10z's reading (blowsCarryOver:
// whether a blow carries the bot over, the reflexes' and off_the_rim's start, 10z's step) and 16d's (pushClearStandRead: the
// stand of that step); every other reading of a push (blowCarriesOver's callers: 13d's step into the middle and hold for the
// blow, 11p's fence plan, 19d2's pace, the way back; pushCarriesOver's: ghasts, blazes, small cubes, 10v's shooters) reads the
// plain world as before.

/** 19d9 (docs/phases/19d9.md): `closed` on (the fix): 10z's and 16d's readings take such a diagonal as closed; off (the line): the plain world. */
export const pushCornerKnobs = { closed: true };

/** 19d9: a reading of 10z (`blows`) or 16d (`stand`) that met such a diagonal: what the line reads and what the fix reads. */
export interface PushCornerRead {
  reading: "blows" | "stand";
  feet: Vec3Like;
  mobs: Array<{ x: number; y: number; z: number; name?: string }>;
  /** The stand for a fight with the shield up (pushClearStandRead's `blocked`); false for `blows` (their open blows). */
  blocked: boolean;
  /** `blows`: "over (n)" or "clear"; `stand`: the stand "x,y,z open|blocked" or "none". */
  line: string;
  fix: string;
  /** The diagonals met, "x,y,z" (at most 8). */
  corners: string[];
}

/**
 * 19d9: the drills' look at every reading of 10z and 16d that met such a diagonal, in both arms (`seen` null: none). The body
 * never sets it; no model reads it.
 */
export const pushCornerReads: { seen: ((read: PushCornerRead) => void) | null } = { seen: null };

function cornerSeen(read: PushCornerRead): void {
  if (!pushCornerReads.seen) return;
  try {
    pushCornerReads.seen({ ...read, feet: { x: read.feet.x, y: read.feet.y, z: read.feet.z }, mobs: read.mobs.map((m) => ({ x: m.x, y: m.y, z: m.z, name: m.name })), corners: read.corners.slice(0, 8) });
  } catch {
    // the drill's trouble only
  }
}

/**
 * 19d9: whether the cell (x, y, z) is a diagonal neighbour of `own` (its x and z) with a block at the level `y` in both cells
 * beside it toward `own` (rimFence.ts fencedLookup's rule): a body in `own` passes no corner between two blocks. Pure.
 */
export function cornerClosed(blockAt: BlockLookup, own: { x: number; z: number }, x: number, y: number, z: number): boolean {
  if (Math.abs(x - own.x) !== 1 || Math.abs(z - own.z) !== 1) return false;
  return blockAt(new Vec3(x, y, own.z))?.boundingBox === "block" && blockAt(new Vec3(own.x, y, z))?.boundingBox === "block";
}

/**
 * 19d9: pushCarriesOver's reading (`line`, the plain world) and the same with a diagonal of the feet's cell closed by two blocks
 * taken as closed (`fix`: the push stops there, cornerClosed); `corner` the first such diagonal the line went into (the two
 * differ only past one), null with none. Pure.
 */
export function pushRead(blockAt: BlockLookup, feet: Vec3Like, way: { x: number; z: number }, health: number, keep = PUSH_KEEP): { line: boolean; fix: boolean; corner: Vec3 | null } {
  let corner: Vec3 | null = null;
  const read = (line: boolean): { line: boolean; fix: boolean; corner: Vec3 | null } => ({ line, fix: corner ? false : line, corner });
  const len = Math.hypot(way.x, way.z);
  if (len < 1e-6) return read(false);
  const top = Math.floor(feet.y - 0.01);
  const deep = unsafeDrop(health);
  const own = { x: Math.floor(feet.x), z: Math.floor(feet.z) };
  for (let d = 0.5; d <= keep + 1e-9; d += 0.5) {
    const x = Math.floor(feet.x + (way.x / len) * d);
    const z = Math.floor(feet.z + (way.z / len) * d);
    const atFeet = blockAt(new Vec3(x, top + 1, z));
    if (atFeet?.boundingBox === "block") return read(false);
    if (!corner && cornerClosed(blockAt, own, x, top + 1, z)) corner = new Vec3(x, top + 1, z);
    if (atFeet && BURNING.has(atFeet.name)) return read(true);
    const floor = blockAt(new Vec3(x, top, z));
    if (floor && BURNING.has(floor.name)) return read(true);
    if (floor?.boundingBox === "block") continue;
    if (columnDrop(blockAt, x, top, z) >= deep) return read(true);
  }
  return read(false);
}

/** 10v: the trail's points looked at back from its end for a stand clear of the push (offTheEdgeFirst, reflexes.ts). */
const BACK_LOOK = 24;

// ---- 11i: a way back that went up through water ---------------------------------------------------------------
// z10x-s2 (124.9 min): the bot swam up a waterfall that hangs free in a huge cave (one block wide, open air round it); a
// skeleton's arrow carried it out of the column at y -16.4 and it fell 25.8. take_cover's way back (offTheEdgeFirst) had
// picked a point 12 down inside the column: the climb's points have no floor of their own (deepestDropBeside reads 0 there)
// and the push from the lower ones is clear. No walk goes down a water climb (the plugin plans no move down inside water:
// the walk ended in a tick, "no path"), and a step off its top is the drop beside it. So the way back along the trail ends
// where the bot climbed in water: the points before that climb are no way back on foot. (Down inside the water is the
// water's own way: with no key held the body sinks in it; no walk is planned there.)

/** 11i: the cells a body swims in (the plants in water count as water, 8k). */
const SWIM_CELLS = new Set(["water", "bubble_column", "kelp", "kelp_plant", "seagrass", "tall_seagrass"]);
/** 11i: a leg of the trail that rose this much or more between two points with the feet in water was swum up. */
export const WATER_CLIMB_RISE = 0.5;

function feetInWater(blockAt: BlockLookup, p: Vec3Like): boolean {
  const b = blockAt(new Vec3(Math.floor(p.x), Math.floor(p.y + 0.01), Math.floor(p.z)));
  return !!b && SWIM_CELLS.has(b.name);
}

/**
 * 11i: where the walkable way back along `trail` (oldest first) begins: the index of the first point after the last leg
 * the bot climbed in water (a rise of WATER_CLIMB_RISE or more with the feet in water at both ends); 0 when the trail has
 * no such leg. The points before it are no way back on foot. Pure.
 */
export function walkableBackFrom(blockAt: BlockLookup, trail: readonly Vec3Like[]): number {
  for (let i = trail.length - 1; i > 0; i--) {
    const later = trail[i];
    const earlier = trail[i - 1];
    if (later.y - earlier.y >= WATER_CLIMB_RISE && feetInWater(blockAt, later) && feetInWater(blockAt, earlier)) return i;
  }
  return 0;
}

/**
 * 10v: the nearest point of the way the bot came (`trail`, oldest first), back from its end, at least 1.5 from `here` and
 * within BACK_LOOK, where a push from `source` (its way from the source through the point) carries the bot over no deadly
 * edge (pushCarriesOver) and `deadly` (a deadly drop or lava beside) does not hold; null with none. Pure.
 * 11d: `kind`, a mob's name: its blow's push by its kind (blowCarriesOver: a hoglin's longer push and its throw's ways);
 * `notToward`, a mob that strikes: no point nearer to it than `here` is by more than half a block (5i's tolerance: a walk at
 * the mob gives it the first blow); `blocked`, its blocked blow's push (the shield up toward it).
 * 11i: not back past a climb made in water (walkableBackFrom).
 */
export function pushClearPointBack(blockAt: BlockLookup, trail: readonly Vec3Like[], here: Vec3Like, source: Vec3Like, health: number, deadly: (p: Vec3Like) => boolean, options: { kind?: string; notToward?: Vec3Like; blocked?: boolean } = {}): Vec3Like | null {
  const away = (p: Vec3Like): number => Math.hypot(p.x - here.x, p.y - here.y, p.z - here.z);
  const mob = options.notToward;
  const toward = (p: Vec3Like): boolean => !!mob && Math.hypot(mob.x - p.x, mob.z - p.z) < Math.hypot(mob.x - here.x, mob.z - here.z) - 0.5;
  const first = walkableBackFrom(blockAt, trail);
  for (let i = trail.length - 1; i >= first; i--) {
    const p = trail[i];
    const d = away(p);
    if (d < 1.5 || d > BACK_LOOK || deadly(p) || toward(p)) continue;
    const carried = options.kind === undefined ? pushCarriesOver(blockAt, p, { x: p.x - source.x, z: p.z - source.z }, health) : blowCarriesOver(blockAt, p, { x: source.x, y: source.y, z: source.z, name: options.kind }, health, options.blocked);
    if (!carried) return p;
  }
  return null;
}

// ---- 11d: a blow's push by the mob's kind ------------------------------------------------------------------------
// z10s-s5 (192.2 min): a hoglin's first blow on a ledge over the lava lake threw the bot about 7 across while it fell 26 into
// the lava. A hoglin's (a zoglin's) blow is the plain one (a zombie's: 0.99 across on flat ground, the packet 0.22 across and
// 0.28 up) and the game's throw on top (0.2 to 0.7 across, 0 to 0.5 up, turned by a whole number of
// radians from -10 to 10, so any way, the longer ones about away); a ravager's carries its attack's knockback. Measured on
// the server (hoglinRim11d.itest push-*, the bot standing still, shield down or up toward it, or jumping in place as up a
// slope of single steps; six of each):
//   zombie: 0.99 every time, its way straight away; a blocked one pushes nothing.
//   hoglin: standing 0.19 to 2.85 (eight), jumping 1.49 to 5.44, its way 0 to 155 degrees off away (the ones of 2 and more 0 to
//     43, one of 3.17 at 115); a blocked one still 0.6 to 2.15 (the shield takes the hurt and the throw, not the push), 7 to 20
//     degrees off away.
//   ravager: 2.46 every time (11 degrees off); a blocked one 1.05, once 3.56.
// So two pushes: the open blow's (the shield down, or not yet up: a raised shield blocks after a quarter second), and the
// blocked blow's (the shield up toward the mob, as the fights with the shield hold it between their own strikes).

/** 11d: the open blow's keep (the floor it may need along its way) of the kinds that carry further than PUSH_KEEP: the longest measured and a margin. */
export const KIND_PUSH_KEEP: Readonly<Record<string, number>> = { hoglin: 6, zoglin: 6 };
/** 11d: the blocked blow's keep of the kinds whose blocked blow carries further than PUSH_KEEP (a ravager's once 3.56). */
export const KIND_BLOCKED_KEEP: Readonly<Record<string, number>> = { ravager: 4 };
/** 11d: the ways off its own (degrees) a hoglin's (a zoglin's) open push is looked at along: its long ones measured within 43 of away. */
export const THROW_WAYS: Readonly<Record<string, readonly number[]>> = { hoglin: [0, 20, -20, 40, -40], zoglin: [0, 20, -20, 40, -40] };
/** 11d: its blocked push's ways (measured 7 to 20 off away). */
export const BLOCKED_WAYS: Readonly<Record<string, readonly number[]>> = { hoglin: [0, 20, -20], zoglin: [0, 20, -20] };

/** 11d: the keep of a blow's push by the mob's kind, open or blocked (PUSH_KEEP for the rest). */
export function pushKeepOf(name: string | undefined, blocked = false): number {
  return (blocked ? KIND_BLOCKED_KEEP : KIND_PUSH_KEEP)[name ?? ""] ?? PUSH_KEEP;
}

/**
 * 11d: whether the blow of `mob` (its feet; `name` its kind), from where it stands through `feet`, carries the body over a
 * deadly edge (pushCarriesOver) within its kind's keep, along its way and, for a hoglin (a zoglin), the ways its push takes
 * off it (THROW_WAYS; `blocked`, the shield up toward it: KIND_BLOCKED_KEEP, BLOCKED_WAYS). Without a name, 10z's: PUSH_KEEP
 * along the way. Pure.
 */
export function blowCarriesOver(blockAt: BlockLookup, feet: Vec3Like, mob: { x: number; y: number; z: number; name?: string }, health: number, blocked = false): boolean {
  return blowRead(blockAt, feet, mob, health, blocked).line;
}

/**
 * 19d9 (docs/phases/19d9.md): blowCarriesOver's reading (`line`) and the same with a diagonal of the feet's cell closed by two
 * blocks taken as closed (`fix`, pushRead's), along the same ways; `corners`, such diagonals met ("x,y,z"). The ways are read
 * until both carry over: with no such diagonal on them, as far as blowCarriesOver did. Pure.
 */
export function blowRead(blockAt: BlockLookup, feet: Vec3Like, mob: { x: number; y: number; z: number; name?: string }, health: number, blocked = false): { line: boolean; fix: boolean; corners: string[] } {
  const way = { x: feet.x - mob.x, z: feet.z - mob.z };
  const keep = pushKeepOf(mob.name, blocked);
  let line = false;
  let fix = false;
  const corners: string[] = [];
  for (const deg of (blocked ? BLOCKED_WAYS : THROW_WAYS)[mob.name ?? ""] ?? [0]) {
    const a = (deg * Math.PI) / 180;
    const turned = { x: way.x * Math.cos(a) - way.z * Math.sin(a), z: way.x * Math.sin(a) + way.z * Math.cos(a) };
    const read = pushRead(blockAt, feet, turned, health, keep);
    const at = read.corner ? `${read.corner.x},${read.corner.y},${read.corner.z}` : null;
    if (at && !corners.includes(at)) corners.push(at);
    line ||= read.line;
    fix ||= read.fix;
    if (line && fix) break;
  }
  return { line, fix, corners };
}

// ---- 10z: a blow's push at a deadly edge, the mob at hand --------------------------------------------------------
// z10q-s8 (115.2 min): out of the portal onto a ledge 37 over the lava sea, a zombie that came through after the bot struck
// it from the west at hand; each blow carried the bot east (a blow's push goes from where the mob stands through the bot),
// the second over the frame's rim. The step back before a fight (5i, edge.ts) took no step with the mob within 4 ("a step
// first only gives it free hits"): with the knockback real (10n) a free hit at such a rim is the fall. So with a mob at hand
// whose blow's push carries the bot over a deadly edge, the first thing is a stand where no such push does.

/** 10z: the mobs that strike at hand are looked at this far (a zombie's step and its reach). */
export const PUSH_MOBS_WITHIN = 4.5;
/** 10z: a mob this far above or below the feet strikes the bot still (a zombie on a step one up). */
export const PUSH_MOBS_DY = 1.6;
/** 10z: the stands looked at this far across (cells), one up or down. */
export const PUSH_STAND_REACH = 2;
/** 10z: a stand with a mob's feet this near across is taken (the mob in it). */
const MOB_IN_CELL = 0.8;

/** 10z: a mob's feet; 11d: its kind (`name`) for its push (blowCarriesOver). */
type Point = { x: number; y: number; z: number; name?: string };

/**
 * 10z: the mobs (their feet) whose blow's push, from where each stands through `feet`, carries the body over a deadly edge
 * (11d: blowCarriesOver, by the mob's kind when named). `dy`: how far above or below the feet a mob strikes the bot still. Pure.
 * 19d9 (docs/phases/19d9.md): `corner` (pushCornerKnobs.closed): a diagonal of the feet's cell with a block on both its sides
 * toward it closed (blowRead's `fix`); a reading that met one is shown to the drills with both answers (pushCornerReads).
 */
export function blowsCarryOver<M extends Point>(blockAt: BlockLookup, feet: Point, mobs: readonly M[], health: number, dy = PUSH_MOBS_DY, corner = pushCornerKnobs.closed): M[] {
  const line: M[] = [];
  const fix: M[] = [];
  const met: string[] = [];
  for (const m of mobs) {
    if (Math.abs(m.y - feet.y) > dy) continue;
    const read = blowRead(blockAt, feet, m, health);
    if (read.line) line.push(m);
    if (read.fix) fix.push(m);
    for (const c of read.corners) if (!met.includes(c)) met.push(c);
  }
  const say = (over: readonly M[]): string => (over.length > 0 ? `over (${over.length})` : "clear");
  if (met.length > 0) cornerSeen({ reading: "blows", feet, mobs: [...mobs], blocked: false, line: say(line), fix: say(fix), corners: met });
  return corner ? fix : line;
}

/** A body's room in `cell`: a floor that holds under it (no magma), nothing solid, no lava, fire or water at the feet or the head. */
function roomFor(blockAt: BlockLookup, cell: Vec3): boolean {
  const floor = blockAt(cell.offset(0, -1, 0));
  const feet = blockAt(cell);
  const head = blockAt(cell.offset(0, 1, 0));
  if (!floor || !feet || !head) return false;
  const bad = (b: { name: string }): boolean => BURNING.has(b.name) || b.name === "water";
  return floor.boundingBox === "block" && floor.name !== "magma_block" && feet.boundingBox === "empty" && head.boundingBox === "empty" && !bad(feet) && !bad(head);
}

/**
 * 10z: the nearest stand (a cell's middle, its feet's level) within PUSH_STAND_REACH across and one up or down of `feet`,
 * reached by a short straight step (a neighbour, or two off through a neighbour with room), where no mob at hand's blow
 * (its way from where it stands through the stand's middle) carries the body over a deadly edge (pushCarriesOver; 11d:
 * blowCarriesOver, by the mob's kind when named), no mob in it; null with none. Pure.
 * 11d: `reach` more than PUSH_STAND_REACH for a mob still coming (reflexes.ts rimCharge): the cells beyond two are a short
 * walk's (the pathfinder's, edge.ts stepOutOfThePush), not looked at for a straight way. `blocked`: the stand for a fight with
 * the shield up toward them (their blocked blows' push, blowCarriesOver).
 * 16d (docs/phases/16d.md, the owner's word): with `blocked`, a stand clear of their open blows' push too first (pushClearStandRead).
 */
export function pushClearStand(blockAt: BlockLookup, feet: Point, mobs: readonly Point[], health: number, reach = PUSH_STAND_REACH, blocked = false): Vec3 | null {
  return pushClearStandRead(blockAt, feet, mobs, health, reach, blocked)?.cell ?? null;
}

/**
 * 16d (docs/phases/16d.md): the switch for measuring. `open` on (the fix): a fight's stand with the shield up (pushClearStand's
 * `blocked`) is looked for clear of the mobs' open blows' push as well first, and clear of their blocked blows' push alone only
 * where no such stand is within the step's reach (11d's stand; pushClearStandRead); off (the line): 11d's stand, by the blocked
 * push alone.
 */
export const pushStandKnobs = { open: true };

/**
 * 16d (the owner, 2026-12-01: "Yes, the open push too"): pushClearStand with the reading that gave the stand. With `blocked` (the
 * shield up toward them) and pushStandKnobs.open: 11d's stand (the nearest within `reach` clear of their blocked blows' push) where
 * their open blows' push (the shield down, or not up yet: a raised shield blocks after a quarter second) is clear there too
 * ("open"); else the nearest stand clear of both within the step's reach (PUSH_STAND_REACH, the step by the keys, and one it climbs
 * to: nearestStand's `climb`), or within `reach` where 11d's is a walk beyond it ("open"); else 11d's ("blocked": none clear of
 * both within the step's reach). The two readings
 * differ only for the kinds measured to (11d: a hoglin's and a zoglin's open blow 6 and its throw's ways, a ravager's blocked blow
 * 4, which covers its open one); for every other kind they are one, and the stand is 11d's. Without `blocked`, the open push (as
 * before). Null with none. Pure.
 * 19d9 (docs/phases/19d9.md): `corner` (pushCornerKnobs.closed): each stand's push read with a diagonal of its cell closed by two
 * blocks closed (blowRead's `fix`); a choice whose readings met one is shown to the drills with the other arm's (pushCornerReads).
 */
export function pushClearStandRead(blockAt: BlockLookup, feet: Point, mobs: readonly Point[], health: number, reach = PUSH_STAND_REACH, blocked = false, open = pushStandKnobs.open, corner = pushCornerKnobs.closed): { cell: Vec3; push: "open" | "blocked" } | null {
  const met: string[] = [];
  const read = standRead(blockAt, feet, mobs, health, reach, blocked, open, corner, met);
  if (met.length > 0 && pushCornerReads.seen) {
    const other = standRead(blockAt, feet, mobs, health, reach, blocked, open, !corner, []);
    const say = (r: { cell: Vec3; push: string } | null): string => (r ? `${r.cell.x},${r.cell.y},${r.cell.z} ${r.push}` : "none");
    cornerSeen({ reading: "stand", feet, mobs: [...mobs], blocked, line: say(corner ? other : read), fix: say(corner ? read : other), corners: met });
  }
  return read;
}

/** pushClearStandRead's choice; 19d9: each push read by blowRead, `corner` its fix's, the diagonals met noted in `met`. */
function standRead(blockAt: BlockLookup, feet: Point, mobs: readonly Point[], health: number, reach: number, blocked: boolean, open: boolean, corner: boolean, met: string[]): { cell: Vec3; push: "open" | "blocked" } | null {
  const blow = (middle: Vec3Like, m: Point, shield = false): boolean => {
    const read = blowRead(blockAt, middle, m, health, shield);
    for (const c of read.corners) if (!met.includes(c)) met.push(c);
    return corner ? read.fix : read.line;
  };
  if (!blocked) {
    const cell = nearestStand(blockAt, feet, mobs, reach, (middle, m) => blow(middle, m));
    return cell ? { cell, push: "open" } : null;
  }
  const blockedPush = (middle: Vec3Like, m: Point): boolean => blow(middle, m, true);
  // 11d's stand: the nearest clear of their blocked blows' push.
  const cell = nearestStand(blockAt, feet, mobs, reach, blockedPush);
  if (!cell) return null;
  if (!open) return { cell, push: "blocked" };
  const both = (middle: Vec3Like, m: Point): boolean => blow(middle, m) || blockedPush(middle, m);
  const near = mobs.filter((m) => Math.abs(m.y - feet.y) <= PUSH_MOBS_DY + 1);
  if (!near.some((m) => both({ x: cell.x + 0.5, y: cell.y, z: cell.z + 0.5 }, m))) return { cell, push: "open" };
  // Else the nearest clear of both within the step's reach (PUSH_STAND_REACH: by the keys, the shield up toward them); where 11d's
  // is a walk beyond it (a mob still coming, rimCharge's reach), within that reach. Never a walk where 11d's is a step: the walk's
  // shield is down, and a walk that does not get there leaves the bot at the rim.
  // Only a stand the step gets to (`climb` false): one the step does not reach leaves the bot where it stands, worse than 11d's.
  const walk = Math.max(Math.abs(cell.x - Math.floor(feet.x)), Math.abs(cell.z - Math.floor(feet.z))) > PUSH_STAND_REACH;
  const clear = nearestStand(blockAt, feet, mobs, walk ? reach : Math.min(reach, PUSH_STAND_REACH), both, false);
  return clear ? { cell: clear, push: "open" } : { cell, push: "blocked" };
}

// ---- 19d2: the step off a rim where the shield saves nothing of the fall -----------------------------------------------
// z19e-s6 (173.6 min; docs/phases/19d.md, docs/phases/19d2.md): a hoglin's blow threw the bot onto the rim of a ledge 29 over
// the lava sea, its box 0.2 over the floor. 10z's step out of the push (edge.ts stepOutOfThePush, the reflexes' and since 19d
// mc.attack's) goes by the keys with the shield up toward the mob, at a fifth of the pace since 15l (0.86 blocks a second): on
// the run's place (hoglinChase19d.itest.ts, rim) it crawled 0.5 to 1.0 of its 2.9 in 1.3 s, and the hoglin's next blow came
// on the rim, open or blocked, in 3 of 4 reps (19d's own 5 of 8): over, 29 into the lava. There 11d's reading of its BLOCKED
// blow (blowCarriesOver `blocked`) carries the bot over too: the shield up saves the hurt, not the fall, and costs four fifths
// of the step's pace. So where that holds for a mob whose blocked blow pushes (11d: a hoglin's 0.6 to 2.2; a zombie's
// nothing), the step goes at the full pace, the shield down, and the shield comes up as soon as the feet are out of that
// reading (the stand itself is chosen clear of it): the rest at the pace, the shield toward the mob.

/** 19d2 (docs/phases/19d2.md): `fast` on (the fix): rimStepFast decides the step's pace; off (the line): the shield up the whole step. */
export const rimStepKnobs = { fast: true };

/**
 * 19d2: whether 10z's step out of the push goes at the full pace with the shield down from `feet`: a mob of a kind whose
 * blocked blow pushes (KIND_PUSH_KEEP's: a hoglin, a zoglin) whose blocked blow, from where it stands through the feet,
 * carries the bot over a deadly edge by 11d's reading (blowCarriesOver `blocked`), within PUSH_MOBS_DY + 1 above or below
 * (nearestStand's look). Pure.
 */
export function rimStepFast(blockAt: BlockLookup, feet: Vec3Like, mobs: readonly Point[], health: number, on = rimStepKnobs.fast): boolean {
  if (!on) return false;
  return mobs.some((m) => Object.prototype.hasOwnProperty.call(KIND_PUSH_KEEP, m.name ?? "") && Math.abs(m.y - feet.y) <= PUSH_MOBS_DY + 1 && blowCarriesOver(blockAt, feet, m, health, true));
}

// ---- 19d3: the same for 13d's step back into the cell and for the shield fight's own step off such a rim ----------------------
// The owner (2026-12-04, on 19d2's second question; docs/phases/19d3.md): where a hoglin's (a zoglin's) push, blocked or not,
// carries the bot over a rim into lava or a deadly drop (rimStepFast), 13d's step back into the cell (rimFence.ts toTheMiddle)
// goes at the full pace with the shield down too, and so does the shield fight's own step to a stand off such a rim (its rim
// guard's 10z step, rimFence.ts guardTheRim, the shield up for the fight and lowered for it): the bot does not stand and block
// there at a fifth of the pace (rimFence11p's corner and pair, rimBack12t's back: dead on 19d2's line). His shield rule stays (in
// melee the shield up until the blow, then the strike): such a step lowers the shield in the window after the swings of the
// hoglins at hand, as the sword's strike does (`window`, inBlowWindow); one at hand that has not swung, or whose next blow is
// near, meets the line's step, the shield up.

/**
 * 19d3 (docs/phases/19d3.md): `middle` on (the fix): 13d's step back into the cell at the full pace with the shield down where
 * rimStepFast holds at the feet; `stand` on: the shield fight's rim guard's step to a stand off such a rim so too, its raised
 * shield lowered for it; `window`: both only in the window after the hoglins' swings (inBlowWindow); `coming`: the window takes
 * every hoglin within WINDOW_LOOK and the coming ones the caller names (false: those at hand only, PUSH_MOBS_WITHIN: the first
 * commit's). Off: 19d2's line (both with the shield up at a fifth of the pace; a step begun with the shield down at the full
 * pace, 19d2's).
 */
export const rimFightKnobs = { middle: true, stand: true, window: true, coming: true };

/**
 * 19d3: a hoglin strikes every 40 ticks (its swings 2.05 s apart in the drills); a step that begins within this of its swing
 * ends at the full pace (0.6 s at most, CENTRE_MS) and its shield's raise (a quarter second before it blocks) before the next.
 */
export const FAST_WINDOW_MS = 1100;

/** 19d3: the time a step with the shield down is given after the window (CENTRE_MS's 0.6 s, 13d's step at the full pace). */
export const FAST_STEP_MS = 600;

/**
 * 19d3 (docs/phases/19d3.md): by when a shield lowered for the shield fight's own step (its rim guard's 10z step,
 * rimStepBegins' `lowerRaised`) is up again, wherever the feet are: FAST_WINDOW_MS and FAST_STEP_MS after the earliest of the
 * hoglins' last swings `swung` (its next blow 2.05 s after it; the raise's quarter second before). A step up to a stand one up
 * at the full pace took 1.5 to 2.6 s and did not get there (rimFence11p pair on the second commit), and the next blow met it
 * with the shield down. Infinity when none was seen to swing. Pure.
 */
export function raiseShieldBy(swung: readonly number[]): number {
  const seen = swung.filter((t) => t > 0);
  return seen.length > 0 ? Math.min(...seen) + FAST_WINDOW_MS + FAST_STEP_MS : Number.POSITIVE_INFINITY;
}

/**
 * 19d3: the hoglins (zoglins) whose swings the window takes: this far from the bot (rimCharge.ts RIM_CHARGE_LOOK's 8), and the
 * coming ones the caller names. One coming closes some 4 blocks a second and strikes from about 2.9, so one beyond
 * PUSH_MOBS_WITHIN that has not swung yet strikes within the step and the raise (rimFence11p corner on the first commit: the
 * fast step began with the hoglin 4.7 off, coming, and its first blow came 0.04 to 0.1 s after the shield came up at the step's
 * end, open, in 3 of 4 reps).
 */
export const WINDOW_LOOK = 8;

/**
 * 19d3: whether a step with the shield down begins in the window after the swings of the hoglins (zoglins) about (WINDOW_LOOK,
 * and the coming ones): each of `swung` (its last swing, ms; 0 when none was seen: one that comes at the bot strikes any moment
 * once there) within `windowMs` of `now`. None about: yes. `on` false (rimFightKnobs.window off): always. Pure.
 */
export function inBlowWindow(swung: readonly number[], now: number, on = rimFightKnobs.window, windowMs = FAST_WINDOW_MS): boolean {
  if (!on) return true;
  return swung.every((t) => t > 0 && now - t >= 0 && now - t <= windowMs);
}

/**
 * 19d2/19d3: whether 10z's step by the keys off such a rim begins at the full pace with the shield down: a shield carried, the
 * reading at the feet (`rim`: rimStepFast), and the shield not up (19d2's), or up and the caller's step the shield fight's own
 * (`lowerRaised`: its rim guard's, rimFightKnobs.stand, in the window after the hoglins' swings). Pure.
 */
export function rimStepBegins(shield: boolean, up: boolean, rim: boolean, lowerRaised = false): boolean {
  return shield && rim && (!up || lowerRaised);
}

/**
 * 10z: pushClearStand's look, `carried` the push read at a stand's middle from a mob (16d: the open one, the blocked one, or both).
 * 16d: `climb` false: no stand two off and one up whose cell on the way has room only at the stand's level (the step up first):
 * the step by the keys (edge.ts stepOutOfThePush) jumps only within 1.3 of the stand's middle and stands against that step's face
 * 1.8 off ("did not get there": 11d's drill, the plateau from the slope's top, every rep of both arms).
 */
function nearestStand(blockAt: BlockLookup, feet: Point, mobs: readonly Point[], reach: number, carried: (middle: Vec3Like, m: Point) => boolean, climb = true): Vec3 | null {
  const here = new Vec3(Math.floor(feet.x), Math.floor(feet.y + 0.2), Math.floor(feet.z));
  const near = mobs.filter((m) => Math.abs(m.y - feet.y) <= PUSH_MOBS_DY + 1);
  let best: { cell: Vec3; d: number } | null = null;
  for (let dx = -reach; dx <= reach; dx++) {
    for (let dz = -reach; dz <= reach; dz++) {
      if (dx === 0 && dz === 0) continue;
      for (const dy of [0, 1, -1]) {
        const cell = here.offset(dx, dy, dz);
        if (!roomFor(blockAt, cell)) continue;
        // Two off: straight or diagonal only (a knight's step's straight way crosses a cell not looked at), through the
        // neighbour on the way (its level or the stand's), with room for the body.
        if (Math.max(Math.abs(dx), Math.abs(dz)) === 2) {
          if (Math.min(Math.abs(dx), Math.abs(dz)) === 1) continue;
          const via = here.offset(Math.sign(dx) * Math.min(1, Math.abs(dx)), 0, Math.sign(dz) * Math.min(1, Math.abs(dz)));
          if (!roomFor(blockAt, via) && ((!climb && dy === 1) || !roomFor(blockAt, via.offset(0, dy, 0)))) continue;
        }
        // A step up needs room over the head where it stands.
        if (dy === 1 && blockAt(here.offset(0, 2, 0))?.boundingBox === "block") continue;
        const middle = { x: cell.x + 0.5, y: cell.y, z: cell.z + 0.5 };
        if (near.some((m) => Math.hypot(m.x - middle.x, m.z - middle.z) < MOB_IN_CELL && Math.abs(m.y - middle.y) < 1.5)) continue;
        // Not toward them (5i's tolerance): a step at the mob gives it the first blow, and on the way the push is the old one
        // (the knock drill's bridge end: two back along the bridge at the zombie, a blow landed in 5 of 6 reps).
        if (near.some((m) => Math.hypot(m.x - middle.x, m.z - middle.z) < Math.hypot(m.x - feet.x, m.z - feet.z) - 0.5)) continue;
        if (near.some((m) => carried(middle, m))) continue;
        const d = Math.hypot(middle.x - feet.x, middle.z - feet.z) + Math.abs(dy) * 0.5;
        if (!best || d < best.d) best = { cell, d };
      }
    }
  }
  return best?.cell ?? null;
}

// ---- 10z2: 10z's step round a corner at the pace -------------------------------------------------------------------
// rimPush10z's zombies-wake on z10q's ledge (docs/phases/10z2.md), dead on main in the box 6 of 24 (this knob off): 10z's stand
// (1172, 67, 367) is the frame cell's diagonal neighbour one up, and its straight way passes the corner of the frame's obsidian
// side (1173, 67, 367). The step by the keys (edge.ts stepOutOfThePush) aims straight at the stand's middle; since 15l with the
// shield up at a fifth of the pace: up onto the step west, then pressed into that corner with the body up to 0.06 short of
// clearing it, the keys (eight ways, facing the zombie on the step) pushing north and a little east, until its time ran out:
// "did not get there" in 21 of 24 reps in the box, against 6 of 6 there before 15l (the full pace ran the body past the corner).
// Left at the frame's rim, the fight after it met the step's zombie's open blow there: 37 down into the lava. A player at that
// pace goes round the corner: through the neighbour on the way that has room (as a stand two off is stepped to, nearestStand),
// its middle first until the body is clear of the closed neighbour's column, then the stand; the step's time by that way.

/** 10z2 (docs/phases/10z2.md): `corner` on (the fix): the step at the pace round a corner (stepVia); off: the line (straight at the stand). */
export const pushViaKnobs = { corner: true };

/** 10z2: a body's half width. */
const BODY_HALF = 0.3;
/** 10z2: the margin by which the body clears the closed neighbour's column before it turns to the stand. */
const VIA_CLEAR = 0.05;

/**
 * 10z2: the cell a step from `feet` to the diagonal neighbour `cell` goes through where its straight way passes a block's corner:
 * of the two cells beside both (at the higher of their two levels), one closed (a block at the body's feet or head) and the other
 * with room for the body (roomFor): that one. Null with no such corner (both open, both closed: 19d9's), for a stand that is no
 * diagonal neighbour, or with `on` false. Pure.
 */
export function stepVia(blockAt: BlockLookup, feet: Vec3Like, cell: Vec3Like, on = pushViaKnobs.corner): Vec3 | null {
  if (!on) return null;
  const here = new Vec3(Math.floor(feet.x), Math.floor(feet.y + 0.2), Math.floor(feet.z));
  const dx = cell.x - here.x;
  const dz = cell.z - here.z;
  if (Math.abs(dx) !== 1 || Math.abs(dz) !== 1 || Math.abs(cell.y - here.y) > 1) return null;
  const level = Math.max(here.y, cell.y);
  const closed = (c: Vec3): boolean => blockAt(c)?.boundingBox === "block" || blockAt(c.offset(0, 1, 0))?.boundingBox === "block";
  const alongX = new Vec3(here.x + dx, level, here.z);
  const alongZ = new Vec3(here.x, level, here.z + dz);
  const xClosed = closed(alongX);
  if (xClosed === closed(alongZ)) return null;
  const via = xClosed ? alongZ : alongX;
  return roomFor(blockAt, via) ? via : null;
}

/**
 * 10z2: whether a body at `p` is clear of the closed neighbour's column on a step from the cell `here` through `via` (stepVia):
 * on the axis the via lies along from `here`, the body's side toward the feet's cell (the closed neighbour's column) out of it
 * by VIA_CLEAR. Pure.
 */
export function viaCleared(p: Vec3Like, here: Vec3Like, via: Vec3Like): boolean {
  const alongX = via.x !== Math.floor(here.x);
  const at = alongX ? p.x : p.z;
  const own = Math.floor(alongX ? here.x : here.z);
  const toward = (alongX ? via.x : via.z) - own;
  const clear = BODY_HALF + VIA_CLEAR - 1e-9;
  return toward < 0 ? at + clear <= own : at - clear >= own + 1;
}

// ---- whether the bot is in a fight ------------------------------------------------------------------------

const fights = new WeakMap<Bot, number>();
/** The reactions that fight in melee (reflexes.ts): their chase is mc.attack's, and its rules hold from their start. */
const FIGHT_REACTIONS = new Set(["defend", "fight_close", "answer_hit"]);

/** A fight's movement begins (mc.attack's chase): the fight's edge rules hold until the returned function is called. */
export function enterFight(bot: Bot): () => void {
  fights.set(bot, (fights.get(bot) ?? 0) + 1);
  let left = false;
  return () => {
    if (left) return;
    left = true;
    const n = (fights.get(bot) ?? 1) - 1;
    if (n <= 0) fights.delete(bot);
    else fights.set(bot, n);
  };
}

/** Whether a fight moves the bot now: mc.attack's chase (enterFight), or a melee reaction of the reflexes. */
export function inFight(bot: Bot): boolean {
  return (fights.get(bot) ?? 0) > 0 || FIGHT_REACTIONS.has(reactingOf(bot) ?? "");
}

/**
 * 7n: the reflexes' movements out of a danger (reflexes.ts): the cover from a shooter, the shield's guard, the flights
 * (flee, flee_group, flee_drowned), the swim away, the climb away, the run from a creeper's blast, the break-off's
 * moves and firm_ground (blastFloor.ts). Not the dragon's (out_of_dragon_reach, dodge_fireball, out_of_breath: their
 * own rules by the End's void), nor the ways out of lava, fire, magma, water or a wall (their own).
 */
// 11d: off_the_rim's walk off a rim before a blow (rimCharge.ts).
// 21b: pillar_up (healFirst.ts).
const STRICT_MOVES = new Set(["take_cover", "guard", "flee", "flee_group", "flee_drowned", "swim_away", "climb_away", "creeper_blast", "break_off", "firm_ground", "off_the_rim", "pillar_up"]);

/**
 * 7n: whether the bot's steps keep a fight's edge rules now (nav.ts keepStepsOnTheirLanding): in a fight (inFight), or
 * moved by one of the reflexes' movements out of a danger. A player running from a danger does not run off a drop that
 * hurts more than its health allows either, nor toward lava.
 */
export function edgeStrict(bot: Bot): boolean {
  return inFight(bot) || STRICT_MOVES.has(reactingOf(bot) ?? "");
}

// ---- a shooter across a drop ------------------------------------------------------------------------------

/** The shooters that walk (a blaze and a ghast hover: the reflexes hide from them anyway). 17c (parched.ts): the parched too. */
const WALKING_SHOOTERS = withParched(["skeleton", "stray", "bogged", "pillager"]);
/** The way to a shooter is looked at in steps of this (blocks across). */
const WAY_STEP = 0.5;
/** Further than this the way is not looked at (the defend reflex takes no shooter further off). */
const WAY_MAX = 24;

/**
 * The first drop of `deep` blocks or more on the straight way across from `from` to `to`, walked as the ground goes:
 * a block at the feet with room above is a step up, an open column a step down to its floor (shallower than `deep`);
 * a wall ends the look (null: not across a drop, behind something). Null when there is none. Pure, for the tests.
 */
export function dropOnTheWay(blockAt: BlockLookup, from: Vec3Like, to: Vec3Like, deep: number): number | null {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const length = Math.hypot(dx, dz);
  if (length < 1e-6 || length > WAY_MAX) return null;
  const solid = (x: number, y: number, z: number): boolean => blockAt(new Vec3(x, y, z))?.boundingBox === "block";
  let feet = Math.floor(from.y + 0.01);
  let cx = Math.floor(from.x);
  let cz = Math.floor(from.z);
  const endX = Math.floor(to.x);
  const endZ = Math.floor(to.z);
  for (let d = WAY_STEP; d <= length + 1e-6; d += WAY_STEP) {
    const x = Math.floor(from.x + (dx / length) * d);
    const z = Math.floor(from.z + (dz / length) * d);
    if (x === cx && z === cz) continue;
    cx = x;
    cz = z;
    if (solid(x, feet, z)) {
      // A step up with room for the body, else a wall.
      if (solid(x, feet + 1, z) || solid(x, feet + 2, z)) return null;
      feet += 1;
    } else {
      const drop = columnDrop(blockAt, x, feet - 1, z);
      if (drop >= deep) return drop;
      feet -= drop;
    }
    if (x === endX && z === endZ) break;
  }
  return null;
}

/**
 * A shooter (a skeleton, a stray, a bogged, a pillager, a piglin with a crossbow) out of the sword's reach with a
 * drop on the way to it that the health does not outlive with the margin (unsafeDrop): that drop's depth, else
 * null. Such a shooter is answered with the shield, cover or blocks, not by a chase over the edge (z1m-s2c).
 */
export function shooterAcrossDrop(bot: Bot, shooter: Entity | undefined): number | null {
  if (!shooter?.position || !bot.entity?.position) return null;
  const name = shooter.name ?? "";
  if (!WALKING_SHOOTERS.has(name) && !(name === "piglin" && shieldKind(shooter as never) === "projectile")) return null;
  if (entityInReach(bot, shooter).ok) return null;
  return dropOnTheWay((p) => bot.blockAt(p), bot.entity.position, shooter.position, unsafeDrop(bot.health));
}

// ---- 23a3: a fight's floor that can fall ---------------------------------------------------------------------------
// The coordinator's review of 23a2 (docs/phases/23a3.md; 23a2's open point 1), on z23c's place (enderGravel23a.itest.ts `hand`:
// two zombies at hand on z23c's band of gravel over the Nether's lava sea, 20 health, the defend). 23a2's step took the bot off
// the band onto the ridge that holds, (2, 34, 174), in 1.2 s; the defend's chase (mc.attack's GoalFollow at its target on the
// band) took it back across two band cells to the cobblestone at (2, 34, 177) that lies between band cells, and two blows there
// carried it west over the band's edge at (0, 33, 177), 3 down into the lava; the kill's pick-up walk after the first went
// for the drop on the band with the second zombie at hand. In the chase nothing read the band: the plan priced its rims as any
// edge in danger (5q: three times 12 a step, never barred), and a floating floor is a floor to the plan, to the rim guard
// (5k) and to the push readings (10v, 10z: at the defend's start only; 11p and 19d: hoglins); a follow whose goal lies on the
// band walks its partial way to the cell nearest the target, whatever its cost. The owner's rules: in a fight keep off lava and
// the edges over it (5q, lava rules by danger); a floating floor is a floor that can fall (23a). So, while the bot fights
// (inFight: mc.attack's chase, the defend, fight_close, answer_hit):
// - plan: no step onto a cell whose floor is a floating falling block over lava or fire, or over a drop the health does not
//   outlive (23a's first reading, endermanFight.ts fallingFloorUnder with `wide` false; floatingFallUnder, fightFloorBarred,
//   nav.ts);
// - wait: standing on a floor that holds, the chase sets no goal at a mob that walks to the bot (no shooter) while it stands
//   on or beside such a floor (fightWaitFor, combat.ts attack): the zombies come to the bot, the blows meet it where it
//   stands; the sword strikes as they come into reach, and the attack's out-of-reach end holds as before;
// - drops: in a fight a drop that lies on such a floor is left (blocks.ts pickUpNewDrops): the plan steps on no such cell, and
//   the kill's pick-up walk went for the cell nearest it, a rim (the smoke rep of 2026-12-08: 8 s of search by the band after
//   the last kill).
// On the place (enderGravel23a.itest.ts `hand`, 8 reps an arm): the zombies' blows within 2 of an edge over the lava 20 of 24
// on the line (every rep), 1 of 9 with the fix (one rep whose fight began on the band, 23a2's step finding no way away).

/** 23a3 (docs/phases/23a3.md): the fight's floor rules; all false is the line (23a2's code). */
export const fightFloorKnobs = { plan: true, wait: true, drops: true };

/** 23a3: floatingFallUnder's reading of a floating floor over lava or fire, at any depth. */
export const FALL_ONTO_LAVA = 1000;
/** 23a3: the cells under a cell its floor is looked for in (floatingFloor.ts FLOOR_LOOK: a drop of 2 included). */
const FIGHT_FLOOR_LOOK = 3;

/**
 * 23a3: what lies under the floor of `cell`, the first block under it within FIGHT_FLOOR_LOOK, where that floor is a floating
 * falling block (floatingFloor.ts floatingAt): FALL_ONTO_LAVA over lava or fire, else the fall in blocks down to what holds
 * (DROP_LOOK + 1 past the look). 0 for a floor that holds, a falling block on another (a stack), water under it, an unloaded
 * block, lava or water met before a floor, or none within the look: blastFloor.ts weakLayer's reading with only falling
 * blocks weak (endermanFight.ts fallingFloorUnder's first, `wide` false), the health left out so that nav.ts caches it per
 * cell (it reads the cell's own column below it only, stepCostCache.ts). Pure but for the lookup.
 */
export function floatingFallUnder(blockAt: BlockLookup, cell: Vec3Like): number {
  const x = Math.floor(cell.x);
  const z = Math.floor(cell.z);
  for (let d = 1; d <= FIGHT_FLOOR_LOOK; d++) {
    const y = Math.floor(cell.y) - d;
    const floor = blockAt(new Vec3(x, y, z));
    if (!floor || floor.name === "water" || BURNING.has(floor.name)) return 0;
    if (floor.boundingBox !== "block") continue;
    if (!FALLING_BLOCK.test(floor.name) || !floatingAt(blockAt, { x, y, z })) return 0;
    for (let k = 0; k < DROP_LOOK; k++) {
      const b = blockAt(new Vec3(x, y - 1 - k, z));
      if (!b || b.name === "water") return 0;
      if (BURNING.has(b.name)) return FALL_ONTO_LAVA;
      if (b.boundingBox === "block") return k > 0 ? k + 1 : 0;
    }
    return DROP_LOOK + 1;
  }
  return 0;
}

/** 23a3: whether floatingFallUnder's `fall` bars a fight's step at `health`: over lava or fire, or a drop of unsafeDrop or more. Pure. */
export function fightFloorBarred(fall: number, health: number): boolean {
  return fall >= FALL_ONTO_LAVA || (fall > 0 && fall >= unsafeDrop(health));
}

/**
 * 23a3: whether a body with its feet at `feet` stands on or beside a floor that bars a fight's step (fightFloorBarred): in its
 * own column and the 8 round it, the first block down from the feet's level within FIGHT_FLOOR_LOOK (a step up, level, one
 * or two down); words for the first met (its own column first), or null. Pure but for the lookup.
 */
export function fightFloorNear(blockAt: BlockLookup, feet: Vec3Like, health: number): string | null {
  const x0 = Math.floor(feet.x);
  const z0 = Math.floor(feet.z);
  const y = Math.floor(feet.y + 0.2);
  const ring: Array<[number, number]> = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  for (const [dx, dz] of ring) {
    const x = x0 + dx;
    const z = z0 + dz;
    const fall = floatingFallUnder(blockAt, { x, y: y + 1, z });
    if (!fightFloorBarred(fall, health)) continue;
    let fy = y;
    while (fy > y - FIGHT_FLOOR_LOOK && blockAt(new Vec3(x, fy, z))?.boundingBox !== "block") fy--;
    const name = blockAt(new Vec3(x, fy, z))?.name ?? "a block";
    const below = fall >= FALL_ONTO_LAVA ? "lava" : `a drop of ${fall > DROP_LOOK ? `${DROP_LOOK} or more` : fall}`;
    return `a floor of ${name} over ${below} ${dx === 0 && dz === 0 ? "under" : "beside"} it at (${x}, ${fy}, ${z})`;
  }
  return null;
}

/**
 * 23a3 (fightFloorKnobs.wait): why a fight's chase waits where the bot stands for `target` to come instead of following it, or
 * null: the floor of the bot's own cell (the plan's node: its feet's column, not the box's) no floating block (floatingFloor.ts
 * floatingFloorAt at the cell's middle: on the band itself the chase goes on, 23a's step off first), the target no shooter
 * (shield.ts shieldKind "projectile": it does not come), and on or beside a floor that bars a fight's step at `health`
 * (fightFloorNear). Pure but for the lookup.
 */
export function fightWaitFor(blockAt: BlockLookup, feet: Vec3Like, target: { position: Vec3Like; name?: string; heldItem?: { name?: string } | null }, health: number): string | null {
  if (floatingFloorAt(blockAt, { x: Math.floor(feet.x) + 0.5, y: feet.y, z: Math.floor(feet.z) + 0.5 })) return null;
  if (shieldKind(target as never) === "projectile") return null;
  const near = fightFloorNear(blockAt, target.position, health);
  return near ? `${target.name ?? "the mob"}: ${near}` : null;
}

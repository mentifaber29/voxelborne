// Round wedge1 (docs/phases/wedge1.md): the walk's wedges where the plugin's path and the body disagree. The owner's word of
// 2026-12-05 on 19e3's question 5: a round of their own, "where the plugin's path and the body disagree, and a
// pit's way up". 19e3's drill (fortressFood19e.itest.ts, z19g-s8's fortress by spawner B (-805, 58, 560)) met them in both
// arms (its record's section 7): the plugin follows a path and gives no key, nav.ts's watchdog plans again "to the middle"
// three times (wedged_replan), the plan is the same, and the walk ends "no progress for 12 s"; the model calls again, and
// again. On the place (wedge1.itest.ts, the line arm), four causes:
// - (a) the rim (p2a walk-2 at 21.4 s): the plugin bridging east from its pillar backs the bot to the pillar's rim, its
//   middle over the gap's air cell, and the walk is planned again there (nav.ts's mode_replan, a place_error): the plugin
//   plans from the cell the position floors to, the air cell, a simple jump over the gap; the body stands on the pillar a
//   cell back, so 10c's hold (jumps.ts plannedJump: the take-off from the block stood on) reads a long one and holds it under
//   fire each second, and the plugin's simulation from the body finds no keys for the air cell's moves. The watchdog's
//   intoTheMiddle leaves the bot (no floor under the middle), so its three plans are the same plan. 5q's ontoItsBlock puts
//   the bot onto the block it stands on before a walk is planned, at the walk's start only.
// - (a2) the knock (p1a rods-2 at 20.2 s): the fireball's push off the pillar onto the bridge's brick wall, the body pressed
//   against the west face of the nether brick fence on it, in the fence's own cell (-802, 59, 560) at (-801.925, 59, 560.37):
//   the plugin plans from that cell (it never weighs the block of its start's cell), its parkour east over the lava gap
//   through the fence's post, and finds no keys for it; intoTheMiddle leaves the bot (its cell not free), a new walk's
//   ontoItsBlock does nothing (a block under the cell), and every plan is the same: "stuck" call after call (the line on the
//   place: 60 s, 4 calls, 13 wedged plans).
// - (b, c1) the pit (atB stand-1) and the place east (p1b stand-3): the guard's shield, raised to a shot, forgotten up when
//   the plugin's dig or block took the hand (reflexes.ts shieldBeside: forgetGuard; 19e3's shieldDown lowers it only for a
//   dig by a blaze spawner on the walk out); nobody lowers it after, the walk goes at a fifth of its pace (useSlow.ts, the
//   plugin's simulations too), and a jump up out of the pit cannot be made at that pace within the plugin's 20 ticks: no
//   keys, the same plan from the middle three times, "stuck", for the rest of the rep.
// - (c2) the corridor east (p2b walk-2, (-756.5, 62, 578.5)): the walk's shaft down through the bridge's deck into a
//   corridor two high, a diagonal step down past a corner between two nether brick fences (their tops half a block over
//   the floor, the ceiling two over it): the plugin's getMoveDiagonal weighs a side's floor only when it stands more than
//   1.2 over the start's, so it plans the step; the box can neither pass between the fences' arms nor step onto them (the
//   step's 0.5 under the ceiling leaves 1.5 for a body of 1.8): its simulation (and a player's keys) stop at the corner,
//   (-756.70, 578.70) offline on the site's blocks, and with the ceiling taken away the same step is walked in 7 ticks.
// So, each behind its knob (WEDGEWALK1=off: the line, all off), nothing else changed:
// - `onto`: at the watchdog's wedge (nav.ts runGoal, after WEDGED_MS with no key) the bot whose middle is over no floor while
//   it stands on a block beside (nav.ts supportingCell) is put onto that block's middle (5q's ontoItsBlock, as at a walk's
//   start) before the plan again, instead of being left where it is;
// - `shield`: at the same wedge a shield left up by nobody (raised in the off hand, not the guard's, the walk no reaction's
//   and no fight's) is lowered before the plan again (a player lowers it to walk on); the guard raises it again to the next
//   shot as before;
// - `post`: at the same wedge, the body standing beside a fence or a wall in its own cell (its box clear of it, on the block
//   under the cell): the plan again digs that block first (every move from the start cell digs it, the plugin's own dig
//   of its path, with the walk's tools and the player's reach, where the plugin's rules for a dig let it: safeToBreak), as
//   a player clears the post it is pressed against;
// - `corner`: the plugin plans no level or downward diagonal step past a corner whose two sides are both closed for the box,
//   at least one of them by a raised floor (a fence's or a wall's top over the start's floor) the box cannot step onto for
//   want of head room or step height (diagonalPastRaisedCorner). The other diagonals as before.
// Round wedge2 (docs/phases/wedge2.md), the owner's word of 2026-12-05 on wedge1's question 1 (his 156: "yes, a
// round"): `shield` lowered a shield left up by nobody at the wedge only, after 1.5 s with no key; up to then the walk went at a
// fifth of its pace (useSlow.ts) wherever the plugin's simulation still found keys (19e3's p2b walk-1: some 38 trace lines with
// the shield in use on the walk). So, behind `shieldOnWalk` (WEDGEWALK2=off: the line, wedge1 as merged):
// - as a program's walk goes on (nav.ts runGoal, each physics tick), a shield left up by nobody (shieldLeftUp: not the guard's,
//   no reaction's, no fight's) is lowered at once, as a player lowers it to walk on (lowerLeftUpOnWalk), unless the guard beside
//   the program raises for a shot now (guardWouldHold: shield.ts shotComing as reflexes.ts shieldBeside asks it, with 20c2's rule
//   beside a walk and 20c4's shot heard in it; never in the blaze cage's farm);
// - then the guard takes it as its own (reflexes.ts shieldBeside, shield.ts guardStep's `adopt`): faced to the shot and lowered
//   after its quiet time as its own raise is, not lowered and raised again (a raise begins the shield's 5 ticks anew).
// The usual such shield is the guard's own, forgotten where the plugin's dig took the hand (shieldBeside's forgetGuard).
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { cagePhase } from "./cagePhase";
import { tourShotsOnly } from "./fortressTour";
import { mobKnown } from "./mobKnown";
import { guardUp, heardTurnOnly, shieldInOffHand, shotComing } from "./shield";
import { usedHand, usingItem } from "./useSlow";

/** wedge1: the round's switches (WEDGEWALK1=off: the line, all off). */
export const wedgeKnobs = {
  /** (a) The wedge's plan again from the block the body stands on (nav.ts ontoItsBlock) when its middle is over no floor. */
  onto: process.env.WEDGEWALK1 !== "off",
  /** (b, c1) A shield left up by nobody lowered at the wedge. */
  shield: process.env.WEDGEWALK1 !== "off",
  /** (a2) The fence or wall beside the body in its own cell dug first by the plan again at the wedge. */
  post: process.env.WEDGEWALK1 !== "off",
  /** (c2) No level or downward diagonal step past a corner closed by raised floors (nav.ts's getMoveDiagonal wrapper). */
  corner: process.env.WEDGEWALK1 !== "off",
  /**
   * wedge2 (WEDGEWALK2=off: the line): as a program's walk goes on, a shield left up by nobody lowered at once (nav.ts runGoal),
   * or taken by the guard where it raises for a shot now (reflexes.ts shieldBeside); off: lowered at the wedge only (`shield`).
   */
  shieldOnWalk: process.env.WEDGEWALK2 !== "off"
};

/** wedge1 (pure): what the wedge's answer reads. */
export interface WedgeRead {
  /** The block under the middle of the bot's cell is a block (nav.ts intoTheMiddle can set it there). */
  floorUnderMiddle: boolean;
  /** The body stands on a block beside its cell (nav.ts supportingCell). */
  standsBeside: boolean;
  /** A shield raised in the off hand that nobody holds up (shieldLeftUp). */
  shieldLeftUp: boolean;
}

/** wedge1 (pure): the wedge's steps before its plan again: onto the block stood on, the shield lowered. */
export function wedgeSteps(r: WedgeRead, knobs: { onto: boolean; shield: boolean } = wedgeKnobs): { onto: boolean; lower: boolean } {
  return { onto: knobs.onto && !r.floorUnderMiddle && r.standsBeside, lower: knobs.shield && r.shieldLeftUp };
}

/**
 * wedge1: a shield up in the off hand that nobody holds up: the use under way is the off hand's shield, not the guard's
 * (shield.ts guardUp: raised to a shot and held while it comes), and the walk is no reaction's nor a fight's (`busy`: those
 * keep their own shield). A meal or a bow is the main hand's and never this.
 */
export function shieldLeftUp(bot: Bot, busy: boolean): boolean {
  return !busy && usingItem(bot) && usedHand(bot) === "off" && shieldInOffHand(bot) && !guardUp(bot);
}

/** wedge2 (pure): what a program's walk reads of a shield up. */
export interface LeftUpRead {
  /** A shield raised in the off hand that nobody holds up (shieldLeftUp). */
  leftUp: boolean;
  /** The guard beside the program raises the shield for a shot now (guardWouldHold). */
  guardWants: boolean;
}

/**
 * wedge2 (pure): as a program's walk goes on, a shield left up by nobody is lowered ("lower": a player lowers it to walk on), or,
 * where the guard raises for a shot now, the guard's ("guard": it takes it as its own, up already); null when none is left up or
 * the knob is off.
 */
export function leftUpOnWalk(r: LeftUpRead, knob = wedgeKnobs.shieldOnWalk): "lower" | "guard" | null {
  if (!knob || !r.leftUp) return null;
  return r.guardWants ? "guard" : "lower";
}

/**
 * wedge2: whether the guard beside a program raises the shield for a shot now, as reflexes.ts shieldBeside asks guardStep: its
 * threat (shield.ts shotComing, with the reflexes' `known` of mobKnown.ts and no burst due beside the fortress tour, 14f; 20c2's
 * rule beside a walk inside it), not a shot heard it only turns to (20c4's heardTurnOnly); never in the blaze cage's farm (5w).
 */
export function guardWouldHold(bot: Bot): boolean {
  if (!shieldInOffHand(bot) || cagePhase(bot)?.phase === "farm") return false;
  const coming = shotComing(bot, !tourShotsOnly(bot), (e) => mobKnown(bot, e));
  return coming !== null && !heardTurnOnly(bot, coming);
}

/**
 * wedge2 (nav.ts runGoal, each physics tick of a walk): a shield left up by nobody lowered (`bot.deactivateItem()`) unless the
 * guard raises for a shot now (then the guard takes it: reflexes.ts shieldBeside). `busy`: a reaction or a fight steers the walk
 * (they keep their own shield). The trace's words, or null when nothing was done.
 */
export function lowerLeftUpOnWalk(bot: Bot, busy: boolean, knob = wedgeKnobs.shieldOnWalk): string | null {
  if (!knob || !shieldLeftUp(bot, busy)) return null;
  if (leftUpOnWalk({ leftUp: true, guardWants: guardWouldHold(bot) }, knob) !== "lower") return null;
  bot.deactivateItem();
  return "the shield left up lowered as the walk goes on";
}

/** wedge1 (pure): what the post's reading takes. */
export interface PostRead {
  /** The block in the cell the position floors to (the plugin's start cell): its name, or null. */
  name: string | null;
  /** The body's box at its position clear of every block's shape (nav.ts boxFree): beside the block, not in it. */
  boxFree: boolean;
  /** The block under that cell is a block (the body stands on it). */
  floorUnder: boolean;
}

/** wedge1 (pure): a fence or a wall (not a gate: it opens) in the start cell, the body beside it on the block under it. */
export function postInTheCell(r: PostRead, knob = wedgeKnobs.post): boolean {
  return knob && r.name !== null && /(^|_)(fence|wall)$/.test(r.name) && r.boxFree && r.floorUnder;
}

const POST = /(^|_)(fence|wall)$/;
/** Per bot: the post the next plans dig first (the wedge's mark), until it is gone or the walk ends. */
const posts = new WeakMap<Bot, Vec3>();

/** wedge1: the post in the start cell the plans again dig first (nav.ts runGoal's wedge). */
export function markPost(bot: Bot, cell: { x: number; y: number; z: number }): void {
  posts.set(bot, new Vec3(cell.x, cell.y, cell.z));
}

/** wedge1: no post marked (the walk's end). */
export function forgetPost(bot: Bot): void {
  posts.delete(bot);
}

type Move = { x: number; y: number; z: number; cost: number; toBreak: Vec3[] };

/** wedge1 (pure): the moves from `node` dig `post` first when the node is the post's cell (the start's): its cell put at the head of each move's digs, its cost one dig more. */
export function digPostFirst(node: { x: number; y: number; z: number }, moves: Move[], post: Vec3 | null): Move[] {
  if (!post || node.x !== post.x || node.y !== post.y || node.z !== post.z) return moves;
  for (const m of moves) {
    if (m.toBreak.some((b) => b.x === post.x && b.y === post.y && b.z === post.z)) continue;
    m.toBreak.unshift(post.clone());
    m.cost += 1;
  }
  return moves;
}

/**
 * wedge1: over the movements' getNeighbors as it is (an own property: the copies of the movements take it along, as
 * bamboo.ts's and the others'; setupNavigation calls it last): the moves from the start cell a wedge marked dig its post
 * first (digPostFirst); the mark dropped once the block there is no fence or wall. A post the plugin's own rules keep from a
 * dig (its safeToBreak: canDig, no liquid set flowing, nothing falling, blocksCantBreak, the break rules of
 * setupNavigation) is left as it is, and the moves as the plugin made them.
 */
export function digThePostFirst(bot: Bot, movements: object): void {
  type Self = { getNeighbors(node: Move): Move[]; getBlock?(pos: Vec3, dx: number, dy: number, dz: number): unknown; safeToBreak?(block: unknown): boolean };
  const before = (movements as unknown as Self).getNeighbors;
  (movements as unknown as Self).getNeighbors = function (this: Self, node: Move): Move[] {
    const moves = before.call(this, node);
    const post = posts.get(bot) ?? null;
    if (!post || !wedgeKnobs.post) return moves;
    if (!POST.test(bot.blockAt(post)?.name ?? "")) {
      posts.delete(bot);
      return moves;
    }
    if (typeof this.getBlock === "function" && typeof this.safeToBreak === "function" && !this.safeToBreak(this.getBlock(post, 0, 0, 0))) return moves;
    return digPostFirst(node, moves, post);
  };
}

/** A block's boxes as the plugin's getBlock gives them (prismarine-block), or null for none or not loaded. */
export type CellBox = { boundingBox?: string; shapes?: number[][] } | null | undefined;
/** The block at (dx, dy, dz) from the plan's node. */
export type CellAt = (dx: number, dy: number, dz: number) => CellBox;

type BoxClass = { fromStateId(id: number, biome: number): { boundingBox: string; shapes: number[][] } };
const boxClasses = new WeakMap<object, { make: BoxClass; byState: Map<number, CellBox> }>();

/**
 * wedge1: the corner rule's cells by their state ids, a box per state made once (no block object per call, as nav.ts's
 * stateLookup and findBlocks.ts: the rule is asked for every diagonal the plugin weighs), null for a cell not loaded; null
 * when the bot has no world of its own to read (a test's stand-in: the plugin's getBlock then).
 */
export function stateBoxes(bot: Bot): ((x: number, y: number, z: number) => CellBox) | null {
  const world = bot.world as unknown as { getColumnAt?(p: Vec3): unknown; getBlockStateId?(p: Vec3): number } | undefined;
  const registry = (bot as unknown as { registry?: object }).registry;
  if (!world || typeof world.getColumnAt !== "function" || typeof world.getBlockStateId !== "function" || !registry) return null;
  let of = boxClasses.get(registry);
  if (!of) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      of = { make: require("prismarine-block")(registry) as BoxClass, byState: new Map() };
    } catch {
      return null;
    }
    boxClasses.set(registry, of);
  }
  const { make, byState } = of;
  const at = new Vec3(0, 0, 0);
  return (x, y, z) => {
    at.set(x, y, z);
    if (!world.getColumnAt!(at)) return null;
    const id = world.getBlockStateId!(at);
    let box = byState.get(id);
    if (box === undefined) {
      const b = make.fromStateId(id, 0);
      box = { boundingBox: b.boundingBox, shapes: b.shapes };
      byState.set(id, box);
    }
    return box;
  };
}

/** A body's step up without a jump (prismarine-physics stepHeight). */
export const STEP_HEIGHT = 0.6;
/** A standing body's height. */
export const BODY_HEIGHT = 1.8;
const EPS = 1e-6;

const hasBox = (b: CellBox): boolean => b?.boundingBox === "block";
const shapesOf = (b: CellBox): number[][] => (b?.shapes && b.shapes.length > 0 ? b.shapes : [[0, 0, 0, 1, 1, 1]]);
/** The top of the block at relative height `y` (from the node's feet), or -Infinity for no box. */
function topOf(b: CellBox, y: number): number {
  if (!hasBox(b)) return -Infinity;
  return y + Math.max(...shapesOf(b).map((s) => s[4]));
}
/** The bottom of the block at relative height `y`, or +Infinity for no box. */
function bottomOf(b: CellBox, y: number): number {
  if (!hasBox(b)) return Infinity;
  return y + Math.min(...shapesOf(b).map((s) => s[1]));
}

/**
 * wedge1 (pure): whether the plugin's level or downward diagonal step from a node (dir across, `dy` its change of height,
 * 0 or -1) passes a corner the box cannot: both sides closed, at least one of them by a raised floor. A side (the cell
 * beside on x, the cell beside on z) is closed when its feet or head cell has a box the step does not dig (`dug`), or when
 * its floor's top stands over the start's floor's top by more than the step height, or by less with no head room for the
 * step: the bottom of the block over the start's or the side's head cell (two over the feet) under the step's top plus a
 * body. A side's floor no higher than the start's is open; a step up (dy 1) is not this rule's.
 */
export function diagonalPastRaisedCorner(at: CellAt, dir: { x: number; z: number }, dy: number, dug: (dx: number, dy: number, dz: number) => boolean = () => false): boolean {
  if (dy > 0 || dir.x === 0 || dir.z === 0) return false;
  const floor = topOf(at(0, -1, 0), -1);
  if (!Number.isFinite(floor)) return false;
  const side = (sx: number, sz: number): "open" | "wall" | "raised" => {
    for (const y of [0, 1]) if (hasBox(at(sx, y, sz)) && !dug(sx, y, sz)) return "wall";
    const top = topOf(at(sx, -1, sz), -1);
    if (top <= floor + EPS) return "open";
    if (top - floor > STEP_HEIGHT + EPS) return "raised";
    const roof = Math.min(bottomOf(at(0, 2, 0), 2), bottomOf(at(sx, 2, sz), 2));
    return top + BODY_HEIGHT > roof + EPS ? "raised" : "open";
  };
  const a = side(dir.x, 0);
  if (a === "open") return false;
  const b = side(0, dir.z);
  if (b === "open") return false;
  return a === "raised" || b === "raised";
}

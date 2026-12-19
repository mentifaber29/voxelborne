// Round crouch1 (docs/phases/crouch1.md; the owner's word of 2026-12-15 after Toby's marketplace on pool server 2): "he is
// standing on a half slab in a hole ... there would actually be a gap for him if he sneaked, since that way you can get under
// 1.5 blocks ... build that in so that he ... can generally get through gaps that you could get through by crouching, so above
// all with slabs". Toby stood on a bottom oak slab at (271, 67, -34) under the one cell left open in the
// marketplace's floor above (271, 69, -34). Every cell beside him had planks at y 69: the standing body (1.8) on the slab's top
// (67.5) reaches 69.3, the crouching one (1.5) 69.0, which fits under them. West of the slab the stone at 65 is a floor with
// three blocks of room. A player crouches, walks to the slab's edge and lets go of shift there, and drops to 66. The walk had
// "no move from here" for 17 programs and 25 minutes. Nothing else was open: no dig and no block in a building's box
// (keepClear.ts, w17), and no tower from a slab (pillar.ts).
//
// The game's rules (1.21.11: the player's dimensions, its pose and the edge hold):
//  - standing 0.6 by 1.8, eyes 1.62; crouching 0.6 by 1.5, eyes 1.27.
//  - the pose: crouching while shift is held and the crouching box fits; with shift let go, still crouching where the standing
//    box does not fit and the crouching one does (the pose is forced). The client moves at the crouch's pace in either.
//  - the edge hold (shift held, on the ground) stops a walk off a ledge deeper than a step. It is on the server's move of the
//    player too, so a body that walks off an edge with shift held is set back. Off a ledge a player lets go of shift first.
//  - the pose is changed at the end of a tick: the server's comes a tick after the shift it was told.
//
// Here, all behind crouchKnobs.on:
//  1. installCrouch: the body's physics (prismarine-physics, 1.8 high in every pose) gets the crouching box while shift has been
//     held for CROUCH_AFTER_TICKS ticks, or where the standing box does not fit and the crouching one does (then at the
//     crouch's pace, with no edge hold). The tick and every preview alike, as blockSpeed.ts's factor.
//  2. crouchPose: the bot's entity height and eyes as that pose has them, each tick (mineflayer sets them by the shift flag
//     alone, and back to standing when shift is let go in a forced crouch): free_head (suffocation.ts) and the reach read them.
//  3. planCrouchMoves: the pathfinder's moves through a gap only a crouching body fits (crouchStep: the real heights of the
//     blocks, slabs under the feet and over the head, a step of 0.6 at most, a drop of maxDropDown at most), marked `crouch`
//     and priced CROUCH_COST: never dearer than a dig through the ceiling, dearer than a walk round.
//  4. crouchKeys and crouchTick: the walk of such a move with shift held, sprint and jump off; off a ledge shift is let go once
//     the standing box no longer fits there or the body's middle is over the landing's column (the forced pose carries it on).
//
// Not built: a crouch on a diagonal, a jump while crouching, the crawl (0.6 high), a dig or a block set from a crouch (the eyes
// are said, the moves dig and place nothing).
import type { Bot } from "mineflayer";
import type { Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";

/* eslint-disable @typescript-eslint/no-require-imports */
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number, toBreak?: unknown[], toPlace?: unknown[]) => CrouchMove;
/* eslint-enable @typescript-eslint/no-require-imports */

/** The player's box standing and crouching, and its eyes (1.21.11). */
export const STAND_HEIGHT = 1.8;
export const CROUCH_HEIGHT = 1.5;
export const STAND_EYES = 1.62;
export const CROUCH_EYES = 1.27;
const HALF_WIDTH = 0.3;
/** The game's step height: what a walk steps up without a jump, and what a crouch's edge hold lets it step down. */
const STEP = 0.6;
const EPS = 1e-7;
/** A thin block in the feet's own cell (a carpet): the feet stand on it. */
const THIN = 0.25;
/**
 * A crouching move's price: two of a walk (the crouch is 0.3 of the pace; the plugin weighs time loosely). A dig of the ceiling's
 * block is the walk's 1 and at least 2 for the dig (the plugin's labour 1 + 3 * seconds), so a crouch is never dearer than it.
 */
export const CROUCH_COST = 2;
/** Ticks shift is held before the crouching box is the body's: the server's pose follows the shift it was told a tick later. */
export const CROUCH_AFTER_TICKS = 2;

/** crouch1: off, the body stands 1.8 high in every pose and the walk plans no crouch, as before the round. */
export const crouchKnobs = { on: true };

/** A block as the crouch reads it: its collision boxes in the cell (null: not known), and whether a walk keeps out of it. */
export interface CrouchCell {
  shapes: ReadonlyArray<ReadonlyArray<number>> | null;
  liquid: boolean;
  avoid: boolean;
}
export type CrouchCells = (x: number, y: number, z: number) => CrouchCell | null;

/** Whether no block's box in the column's cells meets the open band (from, to) between heights; a box that only touches it does not. */
export function columnClear(cells: CrouchCells, x: number, z: number, from: number, to: number): boolean {
  for (let y = Math.floor(from + EPS); y <= Math.floor(to - EPS); y++) {
    const c = cells(x, y, z);
    if (!c || !c.shapes || c.liquid || c.avoid) return false;
    for (const s of c.shapes) if (y + s[1] < to - EPS && y + s[4] > from + EPS) return false;
  }
  return true;
}

/**
 * The feet's height standing at the plugin's node (x, y, z): on a thin block in the node's own cell (a carpet), else on the top
 * of the block under it (a slab's 0.5); null with nothing under the feet or something taller than a block (a fence, a wall).
 */
export function feetAt(cells: CrouchCells, x: number, y: number, z: number): number | null {
  const here = cells(x, y, z);
  if (!here?.shapes || here.liquid) return null;
  if (here.shapes.length > 0) {
    const top = Math.max(...here.shapes.map((s) => s[4]));
    const bottom = Math.min(...here.shapes.map((s) => s[1]));
    return top <= THIN + EPS && bottom <= EPS ? y + top : null;
  }
  const below = cells(x, y - 1, z);
  if (!below?.shapes || below.liquid || below.shapes.length === 0) return null;
  const top = Math.max(...below.shapes.map((s) => s[4]));
  return top > 1 + EPS ? null : y - 1 + top;
}

/** One crouching move: the plugin's node it ends at (y), the feet's height there and at the start. */
export interface CrouchStep {
  y: number;
  feet: number;
  from: number;
}

/**
 * The move from the plugin's node to the column beside it in `dir` that only a crouching body makes: a floor there whose top
 * is at most a step over the feet and at most `maxDrop` under them, the crouching box (1.5) free over both columns from their
 * floors to the higher feet's height plus 1.5, and the standing one (1.8) not. Null where there is no such move: a standing
 * body's (the plugin's own moves), a jump's, water, a block a walk keeps out of, a column not known.
 */
export function crouchStep(cells: CrouchCells, node: { x: number; y: number; z: number }, dir: { x: number; z: number }, maxDrop: number): CrouchStep | null {
  const f0 = feetAt(cells, node.x, node.y, node.z);
  if (f0 === null) return null;
  const bx = node.x + dir.x;
  const bz = node.z + dir.z;
  // A crouch is wanted only where a block's box comes down into the band the standing body needs over the crouching one (its
  // feet up to a step higher): in the open two cells a column decide it.
  const band = [f0 + CROUCH_HEIGHT, f0 + STEP + STAND_HEIGHT] as const;
  if (columnClear(cells, node.x, node.z, ...band) && columnClear(cells, bx, bz, ...band)) return null;
  // The floor beside: the highest block's top in the column at most a step over the feet, down to maxDrop under them.
  let f1: number | null = null;
  let floorCell = 0;
  for (let c = Math.floor(f0 + STEP + EPS); c >= Math.floor(f0 - maxDrop) - 1; c--) {
    const cell = cells(bx, c, bz);
    if (!cell?.shapes || cell.liquid) return null;
    let top = -Infinity;
    for (const s of cell.shapes) if (c + s[4] <= f0 + STEP + EPS) top = Math.max(top, s[4]);
    if (top > -Infinity) {
      f1 = c + top;
      floorCell = c;
      break;
    }
  }
  if (f1 === null || f1 - floorCell > 1 + EPS || f0 - f1 > maxDrop + EPS) return null;
  const hi = Math.max(f0, f1);
  if (!columnClear(cells, node.x, node.z, f0, hi + CROUCH_HEIGHT) || !columnClear(cells, bx, bz, f1, hi + CROUCH_HEIGHT)) return null;
  if (columnClear(cells, node.x, node.z, f0, hi + STAND_HEIGHT) && columnClear(cells, bx, bz, f1, hi + STAND_HEIGHT)) return null;
  // The plugin's node over the floor: in the floor's own cell for a thin block (a carpet: the plugin stands in it), else the cell over it.
  const y = f1 - floorCell <= THIN + EPS ? floorCell : floorCell + 1;
  return { y, feet: f1, from: f0 };
}

/** What a box of the body's width `height` high at `pos` meets of the blocks' boxes (vanilla's test of a pose, shrunk by 1e-7). */
export function boxMeets(getBlock: (p: Vec3) => { shapes?: number[][] } | null | undefined, pos: { x: number; y: number; z: number }, from: number, to: number): boolean {
  const x0 = pos.x - HALF_WIDTH + EPS;
  const x1 = pos.x + HALF_WIDTH - EPS;
  const z0 = pos.z - HALF_WIDTH + EPS;
  const z1 = pos.z + HALF_WIDTH - EPS;
  const y0 = pos.y + from + EPS;
  const y1 = pos.y + to - EPS;
  const cursor = new Vec3(0, 0, 0);
  for (let y = Math.floor(y0); y <= Math.floor(y1); y++) {
    for (let x = Math.floor(x0); x <= Math.floor(x1); x++) {
      for (let z = Math.floor(z0); z <= Math.floor(z1); z++) {
        const shapes = getBlock(cursor.set(x, y, z))?.shapes;
        if (!shapes) continue;
        for (const s of shapes) {
          if (x + s[0] < x1 && x + s[3] > x0 && y + s[1] < y1 && y + s[4] > y0 && z + s[2] < z1 && z + s[5] > z0) return true;
        }
      }
    }
  }
  return false;
}

/**
 * The pose at `pos` as the game picks it: crouching when `sneaking` (shift held long enough) and the crouching box fits;
 * else standing where the standing box fits, crouching where only the crouching one does (forced), standing where neither does
 * (the crawl is not built: as before the round).
 */
export function poseAt(getBlock: (p: Vec3) => { shapes?: number[][] } | null | undefined, pos: { x: number; y: number; z: number }, sneaking: boolean): "stand" | "crouch" {
  if (!sneaking) {
    // The open first: nothing in the band between the two heights, the standing box fits wherever the crouching one does.
    if (!boxMeets(getBlock, pos, CROUCH_HEIGHT, STAND_HEIGHT)) return "stand";
    if (!boxMeets(getBlock, pos, 0, STAND_HEIGHT)) return "stand";
  }
  return boxMeets(getBlock, pos, 0, CROUCH_HEIGHT) ? "stand" : "crouch";
}

/** Per bot: ticks shift has been held (counted at each physics tick's end), and whether the crouch walk pressed it. */
interface Held {
  ticks: number;
  ours: boolean;
}
const helds = new WeakMap<Bot, Held>();

function heldOf(bot: Bot): Held {
  let h = helds.get(bot);
  if (!h) {
    h = { ticks: 0, ours: false };
    helds.set(bot, h);
  }
  return h;
}

/** Whether shift has been held long enough for the crouching box (CROUCH_AFTER_TICKS). */
export function sneakHeldLong(bot: Bot): boolean {
  return (helds.get(bot)?.ticks ?? 0) >= CROUCH_AFTER_TICKS;
}

type SimState = { pos: Vec3; control: Record<string, unknown> & { sneak?: boolean }; isInWater?: boolean; isInLava?: boolean };
type SimWorld = { getBlock(p: Vec3): { shapes?: number[][] } | null | undefined };
type Sim = { simulatePlayer?: (state: SimState, world: SimWorld) => unknown; playerHeight: number; sneakSpeed?: number };
const installed = new WeakSet<Bot>();

/**
 * crouch1: the body's physics with the pose's box (once a bot): wraps bot.physics.simulatePlayer, so the tick and every preview
 * on it have it. Riding, in water or lava, or with the knob off, as before.
 */
export function installCrouch(bot: Bot): void {
  if (installed.has(bot)) return;
  installed.add(bot);
  const b = bot as unknown as { physics?: Sim; vehicle?: unknown };
  const physics = b.physics;
  const simulate = physics?.simulatePlayer;
  if (!physics || typeof simulate !== "function") return;
  physics.simulatePlayer = (state, world) => {
    if (!crouchKnobs.on || b.vehicle != null || !state?.pos || !state.control || state.isInWater || state.isInLava) return simulate.call(physics, state, world);
    const sneak = state.control.sneak === true;
    if (poseAt((p) => world.getBlock(p), state.pos, sneak && sneakHeldLong(bot)) === "stand") return simulate.call(physics, state, world);
    const height = physics.playerHeight;
    const control = state.control;
    physics.playerHeight = CROUCH_HEIGHT;
    // Forced, shift let go: the crouch's pace (the physics scales the keys only for shift, and holds at edges then), no sprint.
    if (!sneak) state.control = slowed(control, physics.sneakSpeed ?? 0.3);
    try {
      return simulate.call(physics, state, world);
    } finally {
      physics.playerHeight = height;
      state.control = control;
    }
  };
}

/** The keys as the physics reads them (each a number in its sum) at the crouch's pace, no sprint. */
function slowed(control: Record<string, unknown>, pace: number): Record<string, unknown> {
  const key = (k: string): number => (control[k] ? pace : 0);
  return { ...control, forward: key("forward"), back: key("back"), left: key("left"), right: key("right"), sprint: false };
}

/** A path node of the plugin's (its target on top of its block) with the crouch's mark. */
export type CrouchMove = { x: number; y: number; z: number; remainingBlocks: number; cost: number; toBreak: unknown[]; toPlace: unknown[]; crouch?: { from: number; feet: number } };

/**
 * The shift key on a crouching move: held, but off a ledge (the next node's feet more than a step under the body's) let go once
 * the standing box no longer fits where the body is (the forced pose holds it crouched and the edge hold is off) or the body's
 * middle is over the landing's column.
 */
export function crouchKeys(i: { drop: boolean; standingFits: boolean; overTarget: boolean }): { sneak: boolean } {
  return { sneak: !(i.drop && (!i.standingFits || i.overTarget)) };
}

type KeyBot = Bot & { setControlState(control: string, state: boolean): void; controlState: Record<string, boolean> };

/**
 * crouch1: the physics tick's part (nav.ts's listener, after the plugin's own keys): the crouching move's keys over the plugin's
 * while it walks one (`next`: its next node), shift let go again after one when the walk pressed it, the ticks shift is held
 * counted, and the entity's height and eyes set to the pose (crouchPose).
 */
export function crouchTick(bot: Bot, next: CrouchMove | undefined): void {
  const h = heldOf(bot);
  const k = bot as KeyBot;
  const e = bot.entity;
  if (crouchKnobs.on && next?.crouch && e?.position) {
    const p = e.position;
    const drop = next.y < p.y - STEP;
    const overTarget = Math.floor(p.x) === Math.floor(next.x) && Math.floor(p.z) === Math.floor(next.z);
    const standingFits = !boxMeets((q) => bot.blockAt(q, false) as never, p, 0, STAND_HEIGHT);
    const keys = crouchKeys({ drop, standingFits, overTarget });
    k.setControlState("sneak", keys.sneak);
    k.setControlState("sprint", false);
    k.setControlState("jump", false);
    k.setControlState("forward", true);
    h.ours = keys.sneak || h.ours;
  } else if (h.ours) {
    h.ours = false;
    k.setControlState("sneak", false);
  }
  h.ticks = k.controlState?.sneak ? h.ticks + 1 : 0;
  crouchPose(bot);
}

/** The entity's height and eyes as the body's pose has them (mineflayer's own go by the shift flag alone). */
export function crouchPose(bot: Bot): void {
  const e = bot.entity as (Bot["entity"] & { eyeHeight?: number }) | undefined;
  const v = (bot as unknown as { vehicle?: unknown }).vehicle;
  if (!crouchKnobs.on || !e?.position || v != null) return;
  const k = bot as KeyBot;
  const pose = poseAt((q) => bot.blockAt(q, false) as never, e.position, k.controlState?.sneak === true && sneakHeldLong(bot));
  const [height, eyes] = pose === "crouch" ? [CROUCH_HEIGHT, CROUCH_EYES] : [STAND_HEIGHT, STAND_EYES];
  if (e.height !== height) e.height = height;
  if (e.eyeHeight !== eyes) e.eyeHeight = eyes;
}

type PBlock = { type?: number; shapes?: number[][]; liquid?: boolean; position?: Vec3 };
type Self = {
  getNeighbors(node: CrouchMove): CrouchMove[];
  getBlock(pos: { x: number; y: number; z: number } | null, dx: number, dy: number, dz: number): PBlock;
  exclusionStep(block: PBlock): number;
  blocksToAvoid: Set<number>;
  maxDropDown: number;
};
const CARDINALS = [
  { x: 1, z: 0 },
  { x: -1, z: 0 },
  { x: 0, z: 1 },
  { x: 0, z: -1 }
] as const;
const ORIGIN = { x: 0, y: 0, z: 0 };

/**
 * crouch1: the crouching moves among the movements' moves (crouchStep in the four directions), over the movements' own
 * getNeighbors as it is (an own property: the copies of the movements take it along, as bamboo.ts's and webWalks.ts's).
 * Installed before the wrappers that keep moves off stalks, webs and climb traps, so that theirs hold for these too.
 */
export function planCrouchMoves(movements: Movements): void {
  const before = (movements as unknown as Self).getNeighbors;
  (movements as unknown as Self).getNeighbors = function (this: Self, node: CrouchMove): CrouchMove[] {
    const all = before.call(this, node);
    if (!crouchKnobs.on) return all;
    // Each cell read once for the node's four directions (the node's own column is in each; the search asks this for every node).
    const memo = new Map<string, CrouchCell | null>();
    const cells: CrouchCells = (x, y, z) => {
      const key = `${x},${y},${z}`;
      const known = memo.get(key);
      if (known !== undefined) return known;
      const b = this.getBlock(ORIGIN, x, y, z);
      const cell = b.type === undefined || !b.shapes ? null : { shapes: b.shapes, liquid: b.liquid === true, avoid: this.blocksToAvoid.has(b.type) };
      memo.set(key, cell);
      return cell;
    };
    for (const dir of CARDINALS) {
      const step = crouchStep(cells, node, dir, this.maxDropDown);
      if (!step) continue;
      const target = this.getBlock(node, dir.x, step.y - node.y, dir.z);
      const cost = CROUCH_COST + this.exclusionStep(target);
      if (cost >= 100) continue;
      const move = new Move(node.x + dir.x, step.y, node.z + dir.z, node.remainingBlocks, cost, [], []);
      move.crouch = { from: step.from, feet: step.feet };
      all.push(move);
    }
    return all;
  };
}

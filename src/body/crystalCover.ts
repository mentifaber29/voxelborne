// Round 11f: an end crystal broken by hand from cover (the owner's word, 2026-11-26; docs/phases/11f.md). The geometry,
// without the bot: the explosion as the 1.21.11 server hurts a player with it, the crystal's pillar, and the stands the
// strike is made from.
//
// The explosion, as the 1.21.11 server does it: an end crystal goes off with power 6 at its own position, its feet on
// the bedrock's top. Entities are hurt before any block is broken. A player's share of it is the share of its body the
// blast reaches: 45 points on its box (3 across, 5 up, 3 deep, the x and z rows a little off centre), each counted when
// the segment from it to the centre meets no block's collision shape (bars as their thin posts and arms, fire and water
// nothing). The damage is ((1 - d/12)·seen)² + the same, halved, times 84, plus 1 (d from the feet to the centre), then
// the difficulty's scaling (easy: half and 1) and the armour's.
//
// What follows for a crystal on its pillar: the centre lies on the bedrock's top face, so a segment to it from any point
// lower than that passes through the bedrock just before it ends, and is stopped. A player whose highest point (1.565
// over the feet) is under the centre sees none of it: feet a block or more under the pillar's top surface. And one block
// of cover between a player on the top and the crystal keeps the higher points out of it too.
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { bodyExposure } from "./blastExposure";
export { CRYSTAL_POWER, PLAYER_HEIGHT, PLAYER_WIDTH, blastDamage, bodyExposure } from "./blastExposure";
export type { Difficulty, Exposure } from "./blastExposure";

/** The collision boxes of the block at a cell, block-local ([x0, y0, z0, x1, y1, z1]); null or empty for none. */
export type ShapesAt = (x: number, y: number, z: number) => number[][] | null;

const EYE = 1.62;
/** The end crystal's box: 2 wide, 2 high, from its feet. */
export const CRYSTAL_HALF = 1;
export const CRYSTAL_HEIGHT = 2;
/** A player hits an entity within 3 of the eyes; planned stands keep a margin under it (the bot's feet are seldom on the cell's middle). */
export const STRIKE_REACH = 3;
export const PLAN_REACH = 2.85;
/** The feet over the jump's start on its rising ticks (mineflayer's physics: 0.42, then ×0.98 less 0.08). */
export const JUMP_RISE = [0.42, 0.7532, 1.0013, 1.1661, 1.2491];

/** Whether the segment from `a` to `b` meets a block's collision shape, as the game's ray does (a hit strictly before `b`). */
export function segmentBlocked(shapesAt: ShapesAt, a: Vec3Like, b: Vec3Like): boolean {
  return firstBlockOn(shapesAt, a, b) !== null;
}

/** The first cell whose shape the segment from `a` to `b` meets (strictly before `b`), with where along it (0..1). */
export function firstBlockOn(shapesAt: ShapesAt, a: Vec3Like, b: Vec3Like): { x: number; y: number; z: number; t: number } | null {
  const d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  if (d.x * d.x + d.y * d.y + d.z * d.z < 1e-7) return null;
  const lo = { x: Math.floor(Math.min(a.x, b.x)), y: Math.floor(Math.min(a.y, b.y)), z: Math.floor(Math.min(a.z, b.z)) };
  const hi = { x: Math.floor(Math.max(a.x, b.x)), y: Math.floor(Math.max(a.y, b.y)), z: Math.floor(Math.max(a.z, b.z)) };
  let best: { x: number; y: number; z: number; t: number } | null = null;
  for (let x = lo.x; x <= hi.x; x++) {
    for (let y = lo.y; y <= hi.y; y++) {
      for (let z = lo.z; z <= hi.z; z++) {
        const shapes = shapesAt(x, y, z);
        if (!shapes || shapes.length === 0) continue;
        const t = clipCell(shapes, x, y, z, a, d);
        if (t !== null && (!best || t < best.t)) best = { x, y, z, t };
      }
    }
  }
  return best;
}

/** A ray against a cell's boxes: the start (nudged 0.001 along) inside a box is a hit at once; else the nearest entry face strictly inside (0, 1). */
function clipCell(shapes: number[][], x: number, y: number, z: number, a: Vec3Like, d: Vec3Like): number | null {
  const px = a.x + d.x * 0.001 - x;
  const py = a.y + d.y * 0.001 - y;
  const pz = a.z + d.z * 0.001 - z;
  for (const s of shapes) if (px >= s[0] && px < s[3] && py >= s[1] && py < s[4] && pz >= s[2] && pz < s[5]) return 0;
  let tmin = 1;
  let hit = false;
  for (const s of shapes) {
    const box = { min: { x: s[0] + x, y: s[1] + y, z: s[2] + z }, max: { x: s[3] + x, y: s[4] + y, z: s[5] + z } };
    for (const axis of ["x", "y", "z"] as const) {
      const delta = d[axis];
      if (Math.abs(delta) <= 1e-7) continue;
      const plane = delta > 0 ? box.min[axis] : box.max[axis];
      const t = (plane - a[axis]) / delta;
      if (!(t > 0 && t < tmin)) continue;
      const [o1, o2] = axis === "x" ? (["y", "z"] as const) : axis === "y" ? (["x", "z"] as const) : (["x", "y"] as const);
      const v1 = a[o1] + t * d[o1];
      const v2 = a[o2] + t * d[o2];
      if (box.min[o1] - 1e-7 < v1 && v1 < box.max[o1] + 1e-7 && box.min[o2] - 1e-7 < v2 && v2 < box.max[o2] + 1e-7) {
        tmin = t;
        hit = true;
      }
    }
  }
  return hit ? tmin : null;
}

// ---- The pillar.

export interface PlanBlock {
  name: string;
  boundingBox: string;
  shapes?: number[][];
}
export type PlanBlockAt = (p: Vec3) => PlanBlock | null;

/** A crystal on its pillar: its centre (the explosion's), the bedrock under it, the pillar's top surface and radius, its cage. */
export interface CrystalSite {
  center: Vec3;
  bedrock: Vec3;
  /** The pillar's top surface: the bedrock's own level; its top obsidian is a block lower. */
  top: number;
  /** The obsidian disc's radius (the game's 2 to 5): its extent along the axes from the bedrock's column. */
  radius: number;
  /** Iron bars round it (the two caged ones): how many. */
  bars: number;
}

const AXES = [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)];

/** The pillar under a crystal, or null when it does not stand on a pillar's bedrock. */
export function crystalSite(blockAt: PlanBlockAt, crystal: Vec3Like): CrystalSite | null {
  const bedrock = new Vec3(Math.floor(crystal.x), Math.floor(crystal.y + 1e-6) - 1, Math.floor(crystal.z));
  if (blockAt(bedrock)?.name !== "bedrock") return null;
  if (blockAt(bedrock.offset(0, -1, 0))?.name !== "obsidian") return null;
  let radius = Infinity;
  for (const a of AXES) {
    let r = 0;
    while (r < 8 && blockAt(bedrock.offset(a.x * (r + 1), -1, a.z * (r + 1)))?.name === "obsidian") r++;
    radius = Math.min(radius, r);
  }
  let bars = 0;
  for (let l = -2; l <= 2; l++) for (let n = -2; n <= 2; n++) for (let o = 0; o <= 3; o++) if (blockAt(bedrock.offset(l, o, n))?.name === "iron_bars") bars++;
  return { center: new Vec3(crystal.x, crystal.y, crystal.z), bedrock, top: bedrock.y, radius, bars };
}

/** The crystal's box. */
export function crystalBox(center: Vec3Like): { min: Vec3; max: Vec3 } {
  return { min: new Vec3(center.x - CRYSTAL_HALF, center.y, center.z - CRYSTAL_HALF), max: new Vec3(center.x + CRYSTAL_HALF, center.y + CRYSTAL_HEIGHT, center.z + CRYSTAL_HALF) };
}

/** From the eyes to the nearest point of the box. */
export function reachTo(eye: Vec3Like, box: { min: Vec3Like; max: Vec3Like }): number {
  const c = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
  return Math.hypot(c(eye.x, box.min.x, box.max.x) - eye.x, c(eye.y, box.min.y, box.max.y) - eye.y, c(eye.z, box.min.z, box.max.z) - eye.z);
}

/** Points of the box to aim at from the eyes: the nearest, the middle, high and low, and the faces turned to the eyes. */
export function boxAimPoints(eye: Vec3Like, box: { min: Vec3; max: Vec3 }): Vec3[] {
  const c = (v: number, lo: number, hi: number): number => Math.max(lo + 0.05, Math.min(hi - 0.05, v));
  const centre = box.min.plus(box.max).scaled(0.5);
  const points = [new Vec3(c(eye.x, box.min.x, box.max.x), c(eye.y, box.min.y, box.max.y), c(eye.z, box.min.z, box.max.z)), centre, new Vec3(centre.x, box.max.y - 0.2, centre.z)];
  for (const axis of ["x", "z"] as const) {
    const v = eye[axis] < box.min[axis] ? box.min[axis] : eye[axis] > box.max[axis] ? box.max[axis] : null;
    if (v === null) continue;
    for (const h of [0.75, 0.5, 0.25]) {
      const p = centre.clone();
      p[axis] = v;
      p.y = box.min.y + h * (box.max.y - box.min.y);
      points.push(p);
    }
  }
  return points;
}

/** The shapes of the plan's world, with cells taken as gone (bars to be mined) or as full blocks (a cover to be placed). */
export function shapesOf(blockAt: PlanBlockAt, gone: readonly Vec3[] = [], full: readonly Vec3[] = []): ShapesAt {
  return (x, y, z) => {
    if (full.some((p) => p.x === x && p.y === y && p.z === z)) return [[0, 0, 0, 1, 1, 1]];
    if (gone.some((p) => p.x === x && p.y === y && p.z === z)) return null;
    const b = blockAt(new Vec3(x, y, z));
    return b?.shapes ?? null;
  };
}

/** The first aim point the eyes see the box at within reach, and the blocks (bars only, `minable`) a line to it needs gone. */
export function strikeLine(blockAt: PlanBlockAt, eye: Vec3, box: { min: Vec3; max: Vec3 }, opts: { gone?: Vec3[]; full?: Vec3[]; minable?: (name: string) => boolean } = {}): { point: Vec3; mine: Vec3[] } | null {
  const minable = opts.minable ?? ((name: string) => name === "iron_bars");
  let best: { point: Vec3; mine: Vec3[] } | null = null;
  for (const point of boxAimPoints(eye, box)) {
    if (eye.distanceTo(point) > STRIKE_REACH) continue;
    const gone = [...(opts.gone ?? [])];
    let ok = false;
    for (let i = 0; i < 6; i++) {
      const hit = firstBlockOn(shapesOf(blockAt, gone, opts.full ?? []), eye, point);
      if (!hit) {
        ok = true;
        break;
      }
      const cell = new Vec3(hit.x, hit.y, hit.z);
      const name = blockAt(cell)?.name ?? "";
      if (!minable(name) || eye.distanceTo(cell.offset(0.5, 0.5, 0.5)) > 4.5) break;
      gone.push(cell);
    }
    if (!ok) continue;
    const mine = gone.slice((opts.gone ?? []).length);
    if (!best || mine.length < best.mine.length) best = { point, mine };
    if (best.mine.length === 0) break;
  }
  return best;
}

// ---- The stands.

/** The owner's first way: from below, beside the pillar, the eyes just over its top edge; the bedrock covers the whole body. */
export interface BesideStand {
  kind: "beside";
  /** The feet's cell: a block under the pillar's top surface, outside the pillar. */
  feet: Vec3;
  /** Where the tower stands on the ground (its first block's cell), or the feet's cell when no tower is needed. */
  foot: Vec3;
  reach: number;
  point: Vec3;
  /** Bars in the line (a caged crystal), mined from the stand. */
  bars: Vec3[];
}

/** The owner's second way: on the pillar's top, 3 from the crystal, two blocks of cover between, the strike in a jump over them. */
export interface CoverStand {
  kind: "cover";
  feet: Vec3;
  cover: [Vec3, Vec3];
  /** The jump's rise at which the strike is made: the box in sight over the cover and nothing of the body seen by the centre. */
  rise: number;
  /** The tower beside the pillar to get onto its top (its feet level with the top), and its first block's cell. */
  tower: Vec3;
  foot: Vec3;
}

const solidAt = (blockAt: PlanBlockAt, p: Vec3): boolean => blockAt(p)?.boundingBox === "block";
const emptyAt = (blockAt: PlanBlockAt, p: Vec3): boolean => {
  const b = blockAt(p);
  return !!b && b.boundingBox === "empty" && b.name !== "lava" && b.name !== "water";
};

/**
 * The cell a tower in this column starts from: over the first solid block under `from`, within `depth`; null over the
 * void, and null over a block with air right under it: what is left of an earlier tower the dragon cut below (11f's
 * g3-few-arrows run: "goTo (28.5, 69, -24.5): no path" to the top of such a remnant, the bot under it on the ground).
 */
export function towerFoot(blockAt: PlanBlockAt, from: Vec3, depth = 80): Vec3 | null {
  for (let y = from.y; y >= from.y - depth; y--) {
    const p = new Vec3(from.x, y, from.z);
    const b = blockAt(p);
    if (!b) return null;
    if (b.name === "lava" || b.name === "water") return null;
    if (b.boundingBox === "block") return blockAt(p.offset(0, -1, 0))?.boundingBox === "block" ? p.offset(0, 1, 0) : null;
  }
  return null;
}

/**
 * The stands of the first way, best first: outside the pillar, the feet a block under its top surface (the body all
 * under the crystal's centre, Exposure 0 by the bedrock), the box within PLAN_REACH of the eyes and in sight, or in
 * sight once the cage's bars in the line are mined. Those with fewer bars first, then the nearer the crystal.
 */
export function besideStands(blockAt: PlanBlockAt, site: CrystalSite): BesideStand[] {
  const out: BesideStand[] = [];
  const box = crystalBox(site.center);
  const span = site.radius + 3;
  for (let dx = -span; dx <= span; dx++) {
    for (let dz = -span; dz <= span; dz++) {
      const feet = new Vec3(site.bedrock.x + dx, site.top - 1, site.bedrock.z + dz);
      if (!emptyAt(blockAt, feet) || !emptyAt(blockAt, feet.offset(0, 1, 0))) continue;
      const eye = feet.offset(0.5, EYE, 0.5);
      const reach = reachTo(eye, box);
      if (reach > PLAN_REACH) continue;
      const line = strikeLine(blockAt, eye, box);
      if (!line) continue;
      const shapes = shapesOf(blockAt, line.mine);
      if (bodyExposure(shapes, site.center, feet.offset(0.5, 0, 0.5)).seen > 0) continue;
      const foot = solidAt(blockAt, feet.offset(0, -1, 0)) ? feet : towerFoot(blockAt, feet.offset(0, -1, 0));
      if (!foot) continue;
      out.push({ kind: "beside", feet, foot, reach, point: line.point, bars: line.mine });
    }
  }
  return out.sort((a, b) => a.bars.length - b.bars.length || a.reach - b.reach);
}

/**
 * The stands of the second way: on the top 3 from the crystal along an axis, the cover the two cells between at the
 * top's level and one over it, a rise of the jump at which the box is in sight over the cover within reach and the
 * centre sees nothing of the body; and the tower beside the pillar on that side to get up there.
 */
export function coverStands(blockAt: PlanBlockAt, site: CrystalSite): CoverStand[] {
  const out: CoverStand[] = [];
  const box = crystalBox(site.center);
  for (const a of AXES) {
    const feet = site.bedrock.offset(a.x * 3, 0, a.z * 3);
    if (!solidAt(blockAt, feet.offset(0, -1, 0)) || !emptyAt(blockAt, feet) || !emptyAt(blockAt, feet.offset(0, 1, 0)) || !emptyAt(blockAt, feet.offset(0, 2, 0))) continue;
    const cover: [Vec3, Vec3] = [site.bedrock.offset(a.x * 2, 0, a.z * 2), site.bedrock.offset(a.x * 2, 1, a.z * 2)];
    if (cover.some((c) => !emptyAt(blockAt, c) && !(solidAt(blockAt, c) && blockAt(c)?.name !== "iron_bars"))) continue;
    const shapes = shapesOf(blockAt, [], cover);
    let rise: number | null = null;
    for (const r of JUMP_RISE) {
      const at = feet.offset(0.5, r, 0.5);
      const eye = at.offset(0, EYE, 0);
      if (reachTo(eye, box) > PLAN_REACH) continue;
      const line = strikeLine(blockAt, eye, box, { full: cover, minable: () => false });
      if (!line) continue;
      if (bodyExposure(shapes, site.center, at).seen > 0) continue;
      rise = r;
      break;
    }
    if (rise === null) continue;
    const tower = site.bedrock.offset(a.x * (site.radius + 1), 0, a.z * (site.radius + 1));
    if (!emptyAt(blockAt, tower) || !emptyAt(blockAt, tower.offset(0, 1, 0)) || !emptyAt(blockAt, tower.offset(0, 2, 0))) continue;
    const foot = solidAt(blockAt, tower.offset(0, -1, 0)) ? tower : towerFoot(blockAt, tower.offset(0, -1, 0));
    if (!foot) continue;
    out.push({ kind: "cover", feet, cover, rise, tower, foot });
  }
  return out;
}

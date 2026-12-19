// Round 13m, the owner's word (2026-11-28, translated): "for the casting he really only has to stand on the front obsidian block
// that the first water placement made too and that is not part of the portal, and from that block one always gets to the lava
// fields easily with the empty bucket after the water is placed at the top of the column, and from there one casts the portal
// easily without walking any ways". And: "a lava lake with less than the 12 lava or so I need there practically never is; at
// least when casting he should use the open lava fields he sees, more come free under them that he can take".
//
// The front stand (pure), in castPortal.ts's scheme (x from the shore into the lake, z along the edge, y the height): the lake's
// lava beside the edge that the water turns to obsidian beyond the frame's plane, (2,1,1) at step 2 (the owner's block) and
// (2,2,1) at step 3. Where it differs from the owner's word: from (2,1,2) on step 2's block the frame's top cell (1,2,4) shows no
// face (at an open lake its one support is (1,1,4)'s side towards +z, which faces away from z 1.5; castFront.test.ts, every real
// place); from (2,2,2) on step 3's block a face of every cell is in sight, upright and crouched, the click's landing as aimed
// (pourAim's pourAstray): step 9's (0,1,4) within 2.6, step 10's six within 2.6, the lake's top beyond it (x 3 and more) within
// the bucket's reach. So the stand is (2,2,2), got onto over (2,1,2) (the way from the frame's opening, castPortal's toFront).
// The water of step 9 falls through the opening and spreads at its foot, walled there by (2,1,1) (2,2,1) (1,0,1) (1,3,1): both
// cells stay dry.
// In the z1 traces (scratchpad castscan, 24 runs) step 10's stands behind the shore and its walks to the lava failed or stood
// still again and again: "no firm ground behind the shore at (-1,0,2)" (z11m-s8, z11y-s7 twice), "no face" (z11y-s7), the
// standstill watch cutting mc.castPortal (z12c-s7 and z12d-s8 twice each, z11r-s2, z11y-s7).
//
// The lava a bucket takes: the server's ray of an empty bucket takes sources only: it passes flowing lava (and
// water) to the first source behind it. A top cell taken fills with flowing lava from its neighbours, and the source under it is
// the next bucket's (fillable). castPortal's fetches took only sources with the air open over them (lavaCellsOff), and the site
// finder counted only those 8 to 16 off the shore (castSite's lavaOff): z11r-s2 left its lake twice, "14 / 22 still lava seen;
// too little lava past the water's run" (20 minutes). frontLava counts what the front stand's eyes reach, layer by layer.
import { Vec3 } from "vec3";
import type { EdgeFrame } from "./castPortal";
import type { Cell, SiteBlock, SiteLookup } from "./castSite";

/** 13m: the front stand's feet cell, on (2,2,1), step 3's obsidian. */
export const FRONT: Cell = [2, 2, 2];
/** 13m: the way onto it from the frame's opening, on (2,1,1), step 2's obsidian. */
export const FRONT_WAY: Cell = [2, 1, 2];
/** 13m: the eyes over the feet (upright; crouched they are lower and nearer the lava). */
export const FRONT_EYE = 1.62;
/** 13m: the bucket's reach from the eyes to a point of the lava's top (castPortal's AIM_REACH). */
export const FRONT_REACH = 4.4;
// castSite's own (castSite takes frontLava from here: no import back).
const cellAt = (f: EdgeFrame, x: number, z: number, y: number): Vec3 => f.origin.plus(f.lake.scaled(x)).plus(f.along.scaled(z)).offset(0, y, 0);
const isLava = (b: SiteBlock | null | undefined): boolean => b?.name === "lava";
const isWater = (b: SiteBlock | null | undefined): boolean => b?.name === "water" || b?.name === "bubble_column";
const isStillLava = (b: SiteBlock | null | undefined): boolean => isLava(b) && Number(b?.getProperties?.()?.level ?? 0) === 0;
const isSolid = (b: SiteBlock | null | undefined): boolean => b?.boundingBox === "block";
const isOpen = (b: SiteBlock | null | undefined): boolean => !!b && b.boundingBox === "empty" && !isLava(b) && !isWater(b) && b.name !== "fire";
const isLiquid = (b: SiteBlock | null | undefined): boolean => b?.name === "lava" || b?.name === "water" || b?.name === "bubble_column";
const level = (b: SiteBlock | null | undefined): number => Number(b?.getProperties?.()?.level ?? 0);

/**
 * 13m: a still lava source a bucket takes from above: the cell over it open, or a liquid that is no source (flowing lava where a
 * top cell was taken, running water), which the bucket's ray (sources only) passes.
 */
export function fillable(blockAt: SiteLookup, p: Vec3): boolean {
  if (!isStillLava(blockAt(p))) return false;
  const over = blockAt(p.offset(0, 1, 0));
  return isOpen(over) || (isLiquid(over) && level(over) > 0);
}

/**
 * 13m: why the front stand cannot serve, or "" when it can: for it and the way onto it, firm ground under them (the lake's lava
 * before the water turns it, or rock), their feet and head cells open and dry, no lava beside them.
 */
export function frontWhy(blockAt: SiteLookup, f: EdgeFrame): string {
  const at = (x: number, z: number, y: number): SiteBlock | null | undefined => blockAt(cellAt(f, x, z, y));
  const name = (x: number, z: number, y: number): string => at(x, z, y)?.name ?? "unloaded";
  for (const [x, z, y] of [FRONT_WAY, FRONT]) {
    const floor = at(x, z, y - 1);
    if (!isSolid(floor) && !isStillLava(floor)) return `(${x},${z},${y - 1}) under it is ${name(x, z, y - 1)}`;
    for (const dy of [0, 1]) if (!isOpen(at(x, z, y + dy))) return `(${x},${z},${y + dy}) is ${name(x, z, y + dy)}, no room to stand`;
    for (const [dx, dz] of [[1, 0], [0, 1], [0, -1]]) {
      for (const dy of [0, 1]) if (isLava(at(x + dx, z + dz, y + dy))) return `lava at (${x + dx},${z + dz},${y + dy}) beside it`;
    }
  }
  return "";
}

/**
 * 13m: whether the segment from `from` to `to` passes no full block (liquids pass, as the bucket's ray passes flowing ones),
 * `target`'s cell not counted, nor the cells `open` says are to be dug.
 */
export function clearLine(blockAt: SiteLookup, from: Vec3, to: Vec3, target: Vec3, open: (p: Vec3) => boolean = () => false): boolean {
  const d = to.minus(from);
  const steps = Math.ceil(d.norm() / 0.1);
  let last = "";
  for (let i = 1; i < steps; i++) {
    const p = from.plus(d.scaled(i / steps)).floored();
    const k = `${p.x},${p.y},${p.z}`;
    if (k === last) continue;
    last = k;
    if (p.equals(target)) return true;
    if (isSolid(blockAt(p)) && !open(p)) return false;
  }
  return true;
}

/**
 * 13m: the still lava a bucket takes from the front stand: off the frame (x 3 and more, z -1 to 4 beside it: the water of step 9
 * runs out round the edge's ends at most 2 into the lake, castSite's lavaOff counts beyond), its top within FRONT_REACH of the
 * eyes on a clear line, each column down through its layers (a cell taken, the one under it is the next bucket's). The front
 * stand's own two cells count as dug (castSite's frontDigs digs them where they are rock).
 */
export function frontLava(blockAt: SiteLookup, f: EdgeFrame): number {
  const feet = cellAt(f, ...FRONT);
  const way = cellAt(f, ...FRONT_WAY);
  const eye = feet.offset(0.5, FRONT_EYE, 0.5);
  const own = (p: Vec3): boolean => [feet, way].some((c) => p.equals(c) || p.equals(c.offset(0, 1, 0)));
  let n = 0;
  for (let x = 3; x <= 7; x++) {
    for (let z = -1; z <= 4; z++) {
      for (let y = 1; y >= -6; y--) {
        const p = cellAt(f, x, z, y);
        if (!isStillLava(blockAt(p))) break;
        const top = p.offset(0.5, 0.8, 0.5);
        if (eye.distanceTo(top) > FRONT_REACH) break;
        if (y === 1 && !isOpen(blockAt(p.offset(0, 1, 0)))) break;
        if (!clearLine(blockAt, eye, top, p, own)) break;
        n++;
      }
    }
  }
  return n;
}

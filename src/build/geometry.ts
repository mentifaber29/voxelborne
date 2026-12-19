import type { Vec3Like } from "../core/worldState";
import { UNSEEN, type BlockState } from "./blockState";
import { structureFrom, type Structure } from "./schematic";

/**
 * The boxes of one request to the build pipeline, in world coordinates. The draft region is where
 * the LLM designs; the target (the pipeline's apply box) is the draft region with a ring around it in
 * which the result blends into the ground, and is what the result replaces; the context is the
 * target with a margin of the world around it, which is captured and sent so that the design meets
 * the ground, the hill and the road beside it. In the manifest the target sits at the context's
 * west, down and north margins and the draft region inside the target (pipeline/AGENTS.md, rule 7).
 */
export interface Region {
  /** The lowest corner (smallest x, y and z). */
  origin: Vec3Like;
  /** Blocks along x, y and z. */
  size: Vec3Like;
}

export interface Margins {
  west: number;
  east: number;
  down: number;
  up: number;
  north: number;
  south: number;
}

export interface RequestGeometry {
  draft: Region;
  target: Region;
  context: Region;
  /** The context around the target. */
  margins: Margins;
}

export interface GeometryOptions {
  /** The ring around the draft region, sideways, for blending (default 2). */
  blend?: number;
  /** The world captured around the target on every side, at most the pipeline's max_context_margin (default 8, the mod's halo). */
  halo?: number;
  /** The world's height range, which the context is cut to (the overworld's: -64 to 320). */
  minY?: number;
  maxY?: number;
}

export class GeometryError extends Error {}

function check(r: Region, what: string): void {
  for (const axis of ["x", "y", "z"] as const) {
    if (!Number.isInteger(r.origin[axis]) || !Number.isInteger(r.size[axis]) || r.size[axis] < 1) throw new GeometryError(`${what}: ${axis} needs a whole origin and a size of 1 or more`);
  }
}

export function requestGeometry(draft: Region, options: GeometryOptions = {}): RequestGeometry {
  check(draft, "the draft region");
  const blend = options.blend ?? 2;
  const halo = options.halo ?? 8;
  const minY = options.minY ?? -64;
  const maxY = options.maxY ?? 320;
  if (!Number.isInteger(blend) || blend < 0 || !Number.isInteger(halo) || halo < 0) throw new GeometryError("blend and halo are whole numbers of 0 or more");
  if (draft.origin.y < minY || draft.origin.y + draft.size.y > maxY) throw new GeometryError(`the draft region reaches out of the world's height (${minY} to ${maxY})`);
  const target: Region = {
    origin: { x: draft.origin.x - blend, y: draft.origin.y, z: draft.origin.z - blend },
    size: { x: draft.size.x + 2 * blend, y: draft.size.y, z: draft.size.z + 2 * blend }
  };
  const down = Math.min(halo, target.origin.y - minY);
  const up = Math.min(halo, maxY - (target.origin.y + target.size.y));
  const margins: Margins = { west: halo, east: halo, down, up, north: halo, south: halo };
  const context: Region = {
    origin: { x: target.origin.x - halo, y: target.origin.y - down, z: target.origin.z - halo },
    size: { x: target.size.x + 2 * halo, y: target.size.y + down + up, z: target.size.z + 2 * halo }
  };
  return { draft, target, context, margins };
}

/** Where `inner` sits in `outer`, as an offset from its corner; throws when it does not fit. */
export function offsetIn(outer: Region, inner: Region): Vec3Like {
  const offset = { x: inner.origin.x - outer.origin.x, y: inner.origin.y - outer.origin.y, z: inner.origin.z - outer.origin.z };
  for (const axis of ["x", "y", "z"] as const) {
    if (offset[axis] < 0 || offset[axis] + inner.size[axis] > outer.size[axis]) throw new GeometryError(`a box does not fit in the one around it along ${axis}`);
  }
  return offset;
}

/**
 * The world in a region as a structure, through a lookup: the bot's view in a game (in the vanilla
 * profile only what it has seen; the rest comes back null and is sent as unseen), a map in a test.
 */
export function captureRegion(region: Region, lookup: (pos: Vec3Like) => BlockState | null, dataVersion: number): Structure {
  check(region, "the captured region");
  const { origin } = region;
  return structureFrom(region.size, dataVersion, (x, y, z) => lookup({ x: origin.x + x, y: origin.y + y, z: origin.z + z }) ?? UNSEEN);
}

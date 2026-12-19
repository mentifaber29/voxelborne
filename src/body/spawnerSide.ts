// Round 20e4 (docs/phases/20e4.md), the owner's word on 20e3's question 3 (2026-12-05, the coordinator's 92): a spawner in
// cobwebs with neither shears nor a sword carried is not left standing. "Dig to a side of it free of webs (through the stone round
// it, never a web by hand) and break it from there; else set torches so that the room's block light is over 11" (his rule of
// 2026-11-23, 8g: without gear the spawner is broken, or its room lit with torches).
//
// The case: 20e3's drill on z20a-s1's place (webSpawner20e.itest.ts, the kit "nowood": the iron and stone pickaxes, no sword, no
// shears, nothing to make a sword of). break_spawner walked to (3751.5, -6, 16287.4) and refused, "spawner at (3752, -7, 16285) is
// behind a cobweb at (3751, -6, 16286): a cobweb is mined only with a sword or shears, and neither is carried" (20e3's
// clearLineTo, 6 of 8 fix reps): mine's walk (nav.ts GoalReach) takes any stand within its reach and reads a web as open (the
// game's ray passes it), and the line-of-sight dig then meets the first web on the line from there. A player steps round: to a
// stand from which the crosshair meets a face of the spawner with no web before it, through the rock if need be.
//
// sideStands (pure): the stands (feet cells) round a block from which a line from the eyes meets one of its faces facing them,
// within a player's reach (4.5), with no cobweb, no fluid and nothing that cannot be dug on it; the stand's own two cells may be
// rock (the walk digs them), and a few more on the line (the line-of-sight dig digs them, blocks.ts clearLineTo with webFree);
// the floor under the stand solid and not on the line. The cheapest first: the way there (straight, from the bot's feet) and
// every block to dig. The walk there is the pathfinder's, whose digs never take a web with no sword or shears carried (20e's
// cobwebKnobs.swordOnly): it goes round them, through the rock.
import { Vec3 } from "vec3";
import { lineCells } from "./cobweb";
export interface Point {
  x: number;
  y: number;
  z: number;
}

/** A cell as the plan reads it: the block's name and whether it has a box to walk into (boundingBox "block"). */
export interface CellRead {
  name: string;
  solid: boolean;
}

export type CellAt = (x: number, y: number, z: number) => CellRead | null | undefined;

/** The plan's read of a world (a bot's): the block's name and whether its box is a block's; null where not loaded. */
export function cellReadOf(world: { blockAt(p: Vec3): { name: string; boundingBox: string } | null }): CellAt {
  return (x, y, z) => {
    const b = world.blockAt(new Vec3(x, y, z));
    return b ? { name: b.name, solid: b.boundingBox === "block" } : null;
  };
}

/** A stand the block is clicked from with no cobweb on the line. */
export interface SideStand {
  /** The feet's cell. */
  feet: Point;
  /** The point of the face the line meets, and that face (a unit vector out of the block). */
  point: Point;
  face: Point;
  /** Rock in the stand's own two cells, dug by the walk there. */
  own: Point[];
  /** Rock on the line (not the stand's own), dug from the stand before the block. */
  digs: Point[];
  /** The plan's cost: the straight way there and every block dug. */
  cost: number;
}

export const SIDE_REACH = 4.5;
const EYE_HEIGHT = 1.62;
/** Stands looked for this far across from the block, and from this far below to this far above it. */
export const SIDE_ACROSS = 5;
const SIDE_BELOW = -4;
const SIDE_ABOVE = 3;
/** At most this many blocks dug on the line from the stand (blocks.ts clearLineTo digs up to 6). */
export const SIDE_LINE_DIGS = 3;
/** A block dug costs as much as this many blocks of the way. */
const DIG_COST = 2;

const FLUIDS = new Set(["water", "lava", "bubble_column"]);
/** Blocks a survival player cannot dig. */
const UNBREAKABLE = new Set(["bedrock", "barrier", "end_portal_frame", "end_portal", "nether_portal", "end_gateway", "reinforced_deepslate", "command_block", "structure_block", "jigsaw", "light"]);

/** The six faces of a cube (20e6: exported for webWalks.ts's dig past the webs). */
export const FACES: Point[] = [
  { x: 0, y: -1, z: 0 },
  { x: 0, y: 1, z: 0 },
  { x: 0, y: 0, z: -1 },
  { x: 0, y: 0, z: 1 },
  { x: -1, y: 0, z: 0 },
  { x: 1, y: 0, z: 0 }
];

const key = (p: Point): string => `${p.x},${p.y},${p.z}`;

/** The eyes outside the plane of this face of the cube at `pos` (vanilla.ts facesTheEyes). */
export function facesTheEyes(eye: Point, pos: Point, face: Point): boolean {
  if (face.x !== 0) return (eye.x - (pos.x + (face.x > 0 ? 1 : 0))) * face.x > 1e-6;
  if (face.y !== 0) return (eye.y - (pos.y + (face.y > 0 ? 1 : 0))) * face.y > 1e-6;
  return (eye.z - (pos.z + (face.z > 0 ? 1 : 0))) * face.z > 1e-6;
}

/** The points of a face a player aims at (vanilla.ts facePoints): its middle, eight towards its edges, the one nearest the eyes. */
export function sidePoints(pos: Point, face: Point, eye: Point): Point[] {
  const out: Point[] = [];
  const steps = [0.5, 0.12, 0.88];
  const side = (c: number): number => (c > 0 ? 1 : 0);
  for (const a of steps) {
    for (const b of steps) {
      if (face.x !== 0) out.push({ x: pos.x + side(face.x), y: pos.y + a, z: pos.z + b });
      else if (face.y !== 0) out.push({ x: pos.x + a, y: pos.y + side(face.y), z: pos.z + b });
      else out.push({ x: pos.x + a, y: pos.y + b, z: pos.z + side(face.z) });
    }
  }
  const near = (v: number, lo: number): number => Math.max(lo + 0.005, Math.min(lo + 0.995, v));
  const p = { x: near(eye.x, pos.x), y: near(eye.y, pos.y), z: near(eye.z, pos.z) };
  if (face.x !== 0) p.x = pos.x + side(face.x);
  else if (face.y !== 0) p.y = pos.y + side(face.y);
  else p.z = pos.z + side(face.z);
  out.push(p);
  return out;
}

/**
 * The line from `eye` to `point` on the block at `target` (pure): the rock on it to dig (not `own`, the stand's cells; the
 * target's own cell not counted), or null when a cobweb, a fluid, a block that cannot be dug, an unknown cell or `floor` lies on
 * it, or more than `maxDigs` to dig.
 */
export function sideLine(at: CellAt, eye: Point, point: Point, target: Point, own: ReadonlySet<string>, floor: Point | null, maxDigs = SIDE_LINE_DIGS): Point[] | null {
  const digs: Point[] = [];
  for (const c of lineCells(eye, point)) {
    if (c.x === target.x && c.y === target.y && c.z === target.z) continue;
    if (own.has(key(c))) continue;
    if (floor && c.x === floor.x && c.y === floor.y && c.z === floor.z) return null;
    const b = at(c.x, c.y, c.z);
    if (!b || b.name === "cobweb" || FLUIDS.has(b.name)) return null;
    if (!b.solid) continue;
    if (UNBREAKABLE.has(b.name)) return null;
    digs.push(c);
    if (digs.length > maxDigs) return null;
  }
  return digs;
}

/** A line from the eyes to a point of a face of the block, past every web: the point, its face, the rock on it to dig. */
export interface WebFreeLine {
  point: Point;
  face: Point;
  digs: Point[];
}

/**
 * The line from `eye` to a face of the block at `target` that passes no cobweb (pure), the one with the fewest blocks to dig: of
 * the faces facing the eyes, the points a player aims at (sidePoints) within `reach`, each line read by sideLine (`own` cells
 * read as open, `floor` never on it, at most `maxDigs` to dig); null when none.
 */
export function webFreeLine(at: CellAt, eye: Point, target: Point, opts: { own?: ReadonlySet<string>; floor?: Point | null; maxDigs?: number; reach?: number } = {}): WebFreeLine | null {
  const reach = opts.reach ?? SIDE_REACH;
  const own = opts.own ?? new Set<string>();
  let best: WebFreeLine | null = null;
  for (const face of FACES) {
    if (!facesTheEyes(eye, target, face)) continue;
    for (const point of sidePoints(target, face, eye)) {
      if (Math.hypot(point.x - eye.x, point.y - eye.y, point.z - eye.z) > reach) continue;
      const digs = sideLine(at, eye, point, target, own, opts.floor ?? null, opts.maxDigs ?? SIDE_LINE_DIGS);
      if (digs && (!best || digs.length < best.digs.length)) best = { point, face, digs };
      if (best && best.digs.length === 0) return best;
    }
  }
  return best;
}

/**
 * The stands round the block at `target` from which a face of it is clicked with no cobweb on the line (pure), cheapest first:
 * feet cells within SIDE_ACROSS across, SIDE_BELOW to SIDE_ABOVE up, with a solid floor that is not the target, the feet and
 * the head cells neither a web, a fluid, the target nor a block that cannot be dug, and a line from the eyes (the cell's middle)
 * past every web (webFreeLine, the stand's own cells read as dug). `from`: the bot's feet (the way's cost). At most `count`.
 */
export function sideStands(at: CellAt, target: Point, from: Point, opts: { reach?: number; count?: number; maxDigs?: number } = {}): SideStand[] {
  const out: SideStand[] = [];
  for (let dy = SIDE_BELOW; dy <= SIDE_ABOVE; dy++) {
    for (let dx = -SIDE_ACROSS; dx <= SIDE_ACROSS; dx++) {
      for (let dz = -SIDE_ACROSS; dz <= SIDE_ACROSS; dz++) {
        const feet = { x: target.x + dx, y: target.y + dy, z: target.z + dz };
        const head = { x: feet.x, y: feet.y + 1, z: feet.z };
        const floor = { x: feet.x, y: feet.y - 1, z: feet.z };
        const cells = [feet, head];
        if (cells.some((c) => c.x === target.x && c.y === target.y && c.z === target.z)) continue;
        if (floor.x === target.x && floor.y === target.y && floor.z === target.z) continue;
        const under = at(floor.x, floor.y, floor.z);
        if (!under || !under.solid || FLUIDS.has(under.name)) continue;
        const reads = cells.map((c) => at(c.x, c.y, c.z));
        if (reads.some((b) => !b || b.name === "cobweb" || FLUIDS.has(b.name) || (b.solid && UNBREAKABLE.has(b.name)))) continue;
        const own = cells.filter((_, i) => reads[i]!.solid);
        const eye = { x: feet.x + 0.5, y: feet.y + EYE_HEIGHT, z: feet.z + 0.5 };
        const line = webFreeLine(at, eye, target, { own: new Set(cells.map(key)), floor, maxDigs: opts.maxDigs, reach: opts.reach });
        if (!line) continue;
        const way = Math.hypot(feet.x + 0.5 - from.x, feet.y - from.y, feet.z + 0.5 - from.z);
        out.push({ feet, point: line.point, face: line.face, own, digs: line.digs, cost: way + DIG_COST * (own.length + line.digs.length) });
      }
    }
  }
  out.sort((a, b) => a.cost - b.cost);
  return out.slice(0, opts.count ?? 16);
}

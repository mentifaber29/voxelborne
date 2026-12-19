// Where the bucket-cast portal can stand at a real lava lake (5m2), from the blocks alone (pure).
// 5m's frameFits took an edge only with every cell the scheme needs already open: 3 cells of air over
// each edge block, the shore open to stand on, firm ground behind it. In the r1 runs the lakes deep
// down are caves flooded to y -55 (the lava's top), with rock over and beside their edges: of 21 calls
// none fitted ("over the edge is deepslate, not open", "no room to stand at", "no firm ground behind
// the shore"). Those are rock a player digs out. What the scheme cannot do without a block of its own
// (the owner's rule: no block at or round the construct but the scheme's own) are its real limits:
// the edge (4 still lava blocks in a row, or 3 made 4), a solid shore beside it, no open cell behind the
// edge where the water would run on, no bedrock in the floor, firm ground to stand on behind the shore,
// and no dig that lets lava (or water) in. The scheme's coordinates are castPortal's: (x, z, y), x from
// the shore into the lake, z along the edge, y the height; the edge (1,0..3,1), the shore (0,0..3,1).
import { Vec3 } from "vec3";
import type { EdgeFrame } from "./castPortal";
import { frontLava } from "./castFront";

export type Cell = [number, number, number];
export interface SiteBlock {
  name: string;
  boundingBox: string;
  getProperties?: () => Record<string, unknown>;
}
export type SiteLookup = (p: Vec3) => SiteBlock | null | undefined;

export const SIDES = [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)];
const FALLING = new Set(["gravel", "sand", "red_sand", "suspicious_gravel", "suspicious_sand", "pointed_dripstone"]);
const UNDIGGABLE = new Set(["bedrock", "barrier", "end_portal_frame", "reinforced_deepslate", "obsidian", "crying_obsidian"]);

export const cellAt = (f: EdgeFrame, x: number, z: number, y: number): Vec3 => f.origin.plus(f.lake.scaled(x)).plus(f.along.scaled(z)).offset(0, y, 0);

const isLava = (b: SiteBlock | null | undefined): boolean => b?.name === "lava";
const isWater = (b: SiteBlock | null | undefined): boolean => b?.name === "water" || b?.name === "bubble_column";
export const isStillLava = (b: SiteBlock | null | undefined): boolean => isLava(b) && Number(b?.getProperties?.()?.level ?? 0) === 0;
export const isSolid = (b: SiteBlock | null | undefined): boolean => b?.boundingBox === "block";
/** Open: nothing a body bumps into and no liquid (air, cave air, a torch, grass). */
export const isOpen = (b: SiteBlock | null | undefined): boolean => !!b && b.boundingBox === "empty" && !isLava(b) && !isWater(b) && b.name !== "fire";

/**
 * The cells the scheme needs open, beyond the edge itself: the frame's plane over the edge (y 2 to 4),
 * the shore's two cells over each shore block (the tower's foot, the helpers' cells, the water's way
 * down), the tower's top and the water's cells at y 4, the room for the bot on the tower and for its
 * lean over the edge (step 6). In 5m's open-air test all of them were air; at a cave lake each is air
 * or rock to dig.
 */
export const ROOM: Cell[] = [
  ...[0, 1, 2, 3].flatMap((z) => [2, 3, 4].map((y): Cell => [1, z, y])),
  ...[0, 1, 2, 3].flatMap((z) => [2, 3].map((y): Cell => [0, z, y])),
  [0, 0, 4],
  [0, 1, 4],
  [0, 2, 4],
  // The water's cell's other side, open as in the open air: its source is seen from behind the shore
  // (step 11 takes it back), and the water runs off there as the open-air test had it.
  [-1, 1, 3],
  [-1, 1, 4],
  [0, 0, 5],
  [0, 0, 6],
  [1, 0, 5],
  [1, 0, 6]
];

/**
 * Where the bot stands for the steps (castPortal's standAt and its pour and dig stands): the main
 * stands behind the shore, (-1,1,2) and (-1,2,2) (step 8 wants (-1,1,2) open anyway, the water's way
 * off the shore); for the frame's near column (z 0) one of (0,-1,2) (-1,0,2) (-1,-1,2) where there is
 * ground; for its far column (z 3) one of (0,4,2) (-1,4,2) (-1,3,2). Feet cells; the head is one up.
 */
export const MAIN_STANDS: Cell[] = [[-1, 1, 2], [-1, 2, 2]];
export const NEAR_STANDS: Cell[] = [[0, -1, 2], [-1, 0, 2], [-1, -1, 2]];
export const FAR_STANDS: Cell[] = [[0, 4, 2], [-1, 4, 2], [-1, 3, 2]];

export interface SitePlan {
  frame: EdgeFrame;
  three: boolean;
  /**
   * A room dug beside the lake (5m3, the owner's word): the edge's row (1,0..3,1) is rock dug out and
   * filled with 4 still lava by bucket before the scheme; `door` is the way in (RoomDoor) from `entry`,
   * the bot's feet cell outside it; `lava` the still lava with open air over it within ROOM_LAVA_WITHIN
   * of the entry, the buckets' supply.
   */
  room?: { door: RoomDoor; entry: Cell; lava: number; gaps?: number };
  /** Cells to dig before the cast (scheme coordinates), the frame's room first, then the stands. */
  digs: Cell[];
  /** Still lava with open air over it 8 to 16 from the shore, past the water's run: what the buckets after step 9 come from. */
  lavaOff: number;
  /**
   * 13m: the still lava the front stand's bucket takes (castFront.ts frontLava: beside the frame, its layers down), set by the
   * site's finder (castFind, caves); 0 where the front stand cannot serve.
   */
  lavaFront?: number;
  /**
   * The stands on the shore's line beyond the edge's ends, (0,-1,2) and (0,4,2), that have ground (0 to
   * 2): where the shore ends at the edge, the end column's cells are in sight only from the middle of
   * the shore cell beside it, past the tower's corner (5m2: 5z's lake failed there at step 10 twice).
   */
  endStands: number;
}

/** 13m: the front stand's feet and head cells and the way's onto it (castFront.ts FRONT and FRONT_WAY, on (2,2,1) and (2,1,1)). */
export const FRONT_CELLS: Cell[] = [[2, 1, 2], [2, 1, 3], [2, 2, 2], [2, 2, 3]];

/**
 * 13m: the front stand's cells to dig at an edge where they are rock (a cave lake's rock over its top), or null when they cannot be
 * made: a liquid in them, beside them or over the head, a block that falls over it, one that cannot be dug. The frame's plane (x 1)
 * beside them is the site's own. z12c-s7's 3-long edge: (2,1,3) deepslate over the way. Not in a room dug beside the lake: there the
 * lava of every pour comes in by the door with the one bucket, and the way back onto the stand lies under step 9's falling water
 * (z12d-s8's room on the fix: "not got onto (2,1,2) (at (1,1,1))"); a room keeps its stands.
 */
export function frontDigs(blockAt: SiteLookup, f: EdgeFrame): Cell[] | null {
  const at = (c: Cell): SiteBlock | null | undefined => blockAt(cellAt(f, ...c));
  const out: Cell[] = [];
  for (const c of FRONT_CELLS) {
    const b = at(c);
    if (isOpen(b)) continue;
    if (!b || isLava(b) || isWater(b) || UNDIGGABLE.has(b.name) || FALLING.has(b.name)) return null;
    out.push(c);
  }
  const own = new Set(FRONT_CELLS.map((c) => c.join(",")));
  for (const c of FRONT_CELLS) {
    for (const [dx, dz, dy] of [[1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1]]) {
      const n: Cell = [c[0] + dx, c[1] + dz, c[2] + dy];
      if (own.has(n.join(","))) continue;
      const b = at(n);
      if (!b || isLava(b) || isWater(b)) return null;
      if (dy === 1 && FALLING.has(b.name)) return null;
    }
  }
  return out;
}

/**
 * The site at frame `f` as it can be made: the digs it needs, or why it cannot be (a real limit of the
 * scheme, or a dig that would let lava or water in). `three`: the edge's fourth cell may be a block
 * (dug and filled first, as castPortal does).
 */
export function planSite(blockAt: SiteLookup, f: EdgeFrame, three = false): { plan: SitePlan } | { why: string } {
  const at = (x: number, z: number, y: number): SiteBlock | null | undefined => blockAt(cellAt(f, x, z, y));
  const nameAt = (x: number, z: number, y: number): string => at(x, z, y)?.name ?? "unloaded";
  for (let z = 0; z <= 3; z++) {
    const e = at(1, z, 1);
    if (!isStillLava(e) && !(three && z === 3 && isSolid(e) && !UNDIGGABLE.has(e?.name ?? ""))) return { why: `the edge at (1,${z},1) is ${nameAt(1, z, 1)}, not still lava` };
    if (!isSolid(at(0, z, 1))) return { why: `the shore at (0,${z},1) is ${nameAt(0, z, 1)}` };
  }
  for (const z of [1, 2]) {
    if (isOpen(at(2, z, 1))) return { why: `(2,${z},1) behind the edge is open: the water would run on` };
    if (nameAt(1, z, 0) === "bedrock") return { why: `(1,${z},0) under the edge is bedrock` };
  }
  const digs: Cell[] = [];
  const key = (c: Cell): string => c.join(",");
  const planned = new Set<string>();
  /** Why the cell cannot be made open, or "" (and the dig noted when it is not open now). */
  const makeOpen = (c: Cell): string => {
    const b = at(...c);
    if (isOpen(b)) return "";
    if (!b) return `(${c.join(",")}) is not loaded`;
    if (isLava(b) || isWater(b)) return `(${c.join(",")}) is ${b.name}`;
    if (UNDIGGABLE.has(b.name)) return `(${c.join(",")}) is ${b.name}`;
    if (FALLING.has(b.name)) return `(${c.join(",")}) is ${b.name}, which falls`;
    if (!planned.has(key(c))) {
      planned.add(key(c));
      digs.push(c);
    }
    return "";
  };
  for (const c of ROOM) {
    const why = makeOpen(c);
    if (why) return { why: `${why}, where the frame's room is` };
  }
  /** A stand: firm ground under the feet's cell, the feet and the head open or diggable. */
  const standWhy = (c: Cell): string => {
    if (!isSolid(at(c[0], c[1], c[2] - 1))) return `no firm ground under (${c.join(",")})`;
    for (const cell of [c, [c[0], c[1], c[2] + 1] as Cell]) {
      const b = at(...cell);
      if (isOpen(b)) continue;
      if (!b || isLava(b) || isWater(b) || UNDIGGABLE.has(b.name) || FALLING.has(b.name)) return `(${cell.join(",")}) is ${b?.name ?? "unloaded"}`;
    }
    return "";
  };
  const takeStand = (c: Cell): void => {
    makeOpen(c);
    makeOpen([c[0], c[1], c[2] + 1]);
  };
  const mainOk = MAIN_STANDS.filter((c) => standWhy(c) === "");
  if (mainOk.length === 0) return { why: `no firm ground behind the shore to stand on (${standWhy(MAIN_STANDS[1])})` };
  for (const c of mainOk) takeStand(c);
  // Step 8 wants (-1,1,2) open even where it is no stand (no ground under it: the water falls on).
  const water = makeOpen([-1, 1, 2]);
  if (water) return { why: `${water}, the water's way off the shore` };
  // The stands beyond the edge's ends, where there is ground for them: the scheme's first choice for
  // pouring the near and far columns. Without them those columns are poured from the shore cells
  // next to them (castPortal's step 10), which the room has anyway.
  let endStands = 0;
  for (const list of [NEAR_STANDS, FAR_STANDS]) {
    // The one on the shore's line beyond the end is the scheme's own stand for that column.
    if (standWhy(list[0]) === "") endStands++;
    const ok = list.find((c) => standWhy(c) === "");
    if (ok) takeStand(ok);
  }
  // 13m: the front stand's cells dug where they are rock (frontDigs) and its bucket reaches lava from there; where they cannot be
  // made, or reach none (a lake under the rock: castCave9c's 9 and 10, its fetches slower by the stand), the stands behind the shore.
  const front = frontDigs(blockAt, f);
  if (front && front.length > 0 && frontLava(blockAt, f) > 0) for (const c of front) makeOpen(c);
  // No dig lets lava or water in: a cell dug with lava or water beside it at its level or over it
  // fills (lava under it does not rise). The frame's own lava (the edge) lies under the room.
  const dug = new Set(digs.map(key));
  for (const c of digs) {
    const p = cellAt(f, ...c);
    for (const d of [...SIDES, new Vec3(0, 1, 0)]) {
      const n = blockAt(p.plus(d));
      if (isLava(n) || isWater(n)) return { why: `digging (${c.join(",")}) would let the ${n!.name} beside it in` };
    }
    const over = blockAt(p.offset(0, 1, 0));
    if (over && FALLING.has(over.name) && !dug.has(key([c[0], c[1], c[2] + 1]))) return { why: `(${c.join(",")}) has ${over.name} over it, which would fall in` };
  }
  // The lava for the buckets after the water runs (step 9): it turns the lake's top within about 7 of
  // the frame (p1: three casts at cave lakes ran out of lava at step 10), so still lava with open air
  // over it 8 to 16 from the shore's middle, at the lake's level.
  const mid = cellAt(f, 0, 1.5, 1);
  let lavaOff = 0;
  for (let dx = -16; dx <= 16; dx++) {
    for (let dz = -16; dz <= 16; dz++) {
      const d = Math.hypot(dx, dz);
      if (d < 8 || d > 16) continue;
      const p = new Vec3(Math.floor(mid.x) + dx, mid.y, Math.floor(mid.z) + dz);
      // A bucket fills from the top of a source with the air over it open.
      if (!isStillLava(blockAt(p)) || !isOpen(blockAt(p.offset(0, 1, 0)))) continue;
      lavaOff++;
    }
  }
  return { plan: { frame: f, three, digs, lavaOff, endStands } };
}

// The dug room beside the lake (5m3; the owner, 2026-11-19: "most lakes probably have no
// straight edge of 3 or 4 that fits my scheme ... dig a small room beside the lake and put the portal
// there with lava: at the start the row of 4 lava has to be placed once by bucket, but after that the
// principle stays exactly the same. The room needs the exact measurements so that the setup fits and no
// lava runs over into the lake"). In the scheme's coordinates (x, z, y):
//
//   y 0: (1,1,0) (1,2,0), dug by step 4 itself (the frame's floor).
//   y 1: the row (1,0..3,1), dug; everything else rock (the shore). 12a: its ends (1,0,1) and (1,3,1) filled with
//        lava by bucket as the scheme turns them (the middle two are the helper's and the water's: 5m3's row of 4 lava
//        took a bucket beside the water's, and the lava there was replaced).
//   y 2, 3: the frame's plane (1,0..3); the shore's row (0,-1..4); behind it (-1,-1..4): the stands,
//           the tower's foot, the helpers' cells, a corridor round the tower and the helpers.
//   y 4: (1,0..3,4) the frame's top, (0,0..2,4) the tower's top and the water's cells, (-1,1,4) the
//        water's way off the shore (step 8); the door's head room.
//   y 5, 6: (0,0) and (1,0), the room for the bot on the tower and its lean (step 6); (0,1), its way
//           down off the tower again.
//
// The water of step 9 runs over the room's floor (y 2); it must not run out of the door to the lake.
// Two kinds of door keep it in: "down", the floor one below the entry outside (feet at y 3), a step down
// into the room; "sill", the entry level with the floor (feet at y 2) and the door's own floor cell left
// as rock, a step up onto it and down again. Either way the water would have to climb a block. Every
// cell beside the room is rock (no air, no liquid; nothing that falls over it), but the entry's cells by
// the door: one block of rock at least between the room and the lake on every side.

/** The room's cells open for the scheme (y 2 up), scheme coordinates, before its door. */
export const ROOM_OPEN: Cell[] = [
  ...[0, 1, 2, 3].flatMap((z) => [2, 3, 4].map((y): Cell => [1, z, y])),
  [1, 0, 5],
  [1, 0, 6],
  ...[-1, 0, 1, 2, 3, 4].flatMap((z) => [2, 3].map((y): Cell => [0, z, y])),
  [0, 0, 4],
  [0, 1, 4],
  [0, 2, 4],
  [0, 0, 5],
  [0, 0, 6],
  // The way down from the tower's top after step 6: over (0,1,4), down the water's cells to the shore
  // (the first room test: shut in on the tower, no move).
  [0, 1, 5],
  [0, 1, 6],
  ...[-1, 0, 1, 2, 3, 4].flatMap((z) => [2, 3].map((y): Cell => [-1, z, y])),
  [-1, 1, 4]
];
/** The edge's row, dug; its ends filled with lava by bucket at steps 2 and 3 (12a; 5m3 filled all 4 before step 1). */
export const ROOM_ROW: Cell[] = [[1, 0, 1], [1, 1, 1], [1, 2, 1], [1, 3, 1]];
/** The frame's floor, rock in a room: dug and filled by step 4 as at a shallow lake. */
export const ROOM_FLOOR: Cell[] = [[1, 1, 0], [1, 2, 0]];
export interface RoomDoor {
  /** The room's column (x, z) of the door. */
  door: [number, number];
  /** From the door to the entry outside. */
  out: [number, number];
  kind: "down" | "sill";
  /** A sill's step: the room's column beside the door whose head room (y 4) is dug for the step up. */
  step?: [number, number];
}
/**
 * The doors, away from the water's cells at y 4 (the door's head cell is dug): at the corridor's ends
 * behind the shore, or at the shore row's ends (those cells are the end columns' stands, so no sill).
 */
export const ROOM_DOORS: RoomDoor[] = [
  { door: [-1, -1], out: [-1, 0], kind: "sill", step: [0, -1] },
  { door: [-1, -1], out: [0, -1], kind: "sill", step: [0, -1] },
  { door: [-1, 4], out: [-1, 0], kind: "sill", step: [0, 4] },
  { door: [-1, 4], out: [0, 1], kind: "sill", step: [0, 4] },
  { door: [-1, -1], out: [-1, 0], kind: "down" },
  { door: [-1, -1], out: [0, -1], kind: "down" },
  { door: [-1, 4], out: [-1, 0], kind: "down" },
  { door: [-1, 4], out: [0, 1], kind: "down" },
  { door: [0, -1], out: [0, -1], kind: "down" },
  { door: [0, 4], out: [0, 1], kind: "down" },
  { door: [-1, 3], out: [-1, 0], kind: "down" }
];
/** Still lava the room's buckets need: its row's two ends, the floor 2, step 10's 6 (10, 12a), and 2 to spare (5m3's row of 4). */
export const ROOM_LAVA = 12;
/** How far from the entry the room's lava is counted. */
export const ROOM_LAVA_WITHIN = 12;

/** The scheme's blocks at step 9, when the water is moved to (0,1,4): the tower, (1,0,4), the two helpers, the frame's obsidian so far. */
/** Step 10's cells, lava poured into each to turn by the water. */
const STEP_10: Cell[] = [[1, 0, 2], [1, 0, 3], [1, 1, 4], [1, 2, 4], [1, 3, 2], [1, 3, 3]];
const SCHEME_BLOCKS_AT_9: Cell[] = [[0, 0, 2], [0, 0, 3], [0, 0, 4], [1, 0, 4], [0, 2, 2], [0, 3, 2], [1, 0, 1], [1, 3, 1], [1, 1, 0], [1, 2, 0]];

const ck = (c: Cell): string => c.join(",");

/**
 * Where the water placed at `source` runs (5m3), as the game spreads it, through the cells `isOpen`
 * says (scheme coordinates): water with an open cell under it falls; a source, or water on something
 * solid, spreads to the four sides, 7 cells from a source or from where it lands, one less each cell.
 * The game's preference for the way to the nearest drop is left out: it only narrows the run, so the
 * run here is the most it can cover. The keys of the cells reached.
 */
export function waterRun(isOpen: (c: Cell) => boolean, source: Cell, limit = 4000): Set<string> {
  const best = new Map<string, number>();
  const queue: Array<{ c: Cell; amount: number; falling: boolean; source: boolean }> = [{ c: source, amount: 8, falling: false, source: true }];
  best.set(ck(source), 9);
  while (queue.length > 0 && best.size < limit) {
    const { c, amount, falling, source: isSource } = queue.shift()!;
    const below: Cell = [c[0], c[1], c[2] - 1];
    const down = isOpen(below);
    if (down && (best.get(ck(below)) ?? 0) < 8) {
      best.set(ck(below), 8);
      queue.push({ c: below, amount: 8, falling: true, source: false });
    }
    if (!isSource && down) continue;
    const side = falling || isSource ? 7 : amount - 1;
    if (side <= 0) continue;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n: Cell = [c[0] + dx, c[1] + dz, c[2]];
      if (!isOpen(n) || (best.get(ck(n)) ?? 0) >= side) continue;
      best.set(ck(n), side);
      queue.push({ c: n, amount: side, falling: false, source: false });
    }
  }
  return new Set(best.keys());
}

/**
 * The room's cells for a door (scheme coordinates): `open` to dig (ROOM_OPEN with the door's head room;
 * a sill's own floor cell left as rock), the row, the frame's floor; the entry's cells outside the door
 * (feet first; a sill's entry has its head room at y 4 too).
 */
export function roomCells(d: RoomDoor): { open: Cell[]; row: Cell[]; floor: Cell[]; entry: Cell[] } {
  const sill: Cell = [d.door[0], d.door[1], 2];
  const open = ROOM_OPEN.filter((c) => d.kind !== "sill" || ck(c) !== ck(sill));
  const add = (c: Cell): void => {
    if (!open.some((o) => ck(o) === ck(c))) open.push(c);
  };
  add([d.door[0], d.door[1], 4]);
  if (d.step) add([d.step[0], d.step[1], 4]);
  // 9c: a sill's step up from inside the room, from the room's cell beside it (its head room, y 4). The step column
  // (d.step) joins the room through (0,0,2) or (0,3,2), where step 5's tower and step 7's helper come to stand; after
  // them the room had no way out but a jump onto the sill with rock over the head (stripMine9k.itest's wall and
  // lakefloor: shut in from step 5 on, step 9's lava out of reach, "the N nearest not to be walked to"). Above the
  // water's level: the water at y 4 is the source's spread into (-1,1,4), which falls at once.
  if (d.kind === "sill") add([d.door[0], d.door[1] === -1 ? 0 : 3, 4]);
  const [ex, ez] = [d.door[0] + d.out[0], d.door[1] + d.out[1]];
  const entry: Cell[] = d.kind === "down" ? [[ex, ez, 3], [ex, ez, 4]] : [[ex, ez, 2], [ex, ez, 3], [ex, ez, 4]];
  return { open, row: ROOM_ROW, floor: ROOM_FLOOR, entry };
}

/**
 * Whether lava or water can come to `p` through the open cells round it: a walk through open cells from
 * `p`, sideways and up only (a liquid below does not climb), up to 8 steps and 120 cells, meets lava or
 * water beside or over one of them (lava runs 3 cells on the level, water 7, both down any drop: v1a's
 * cave had a lava stream over the room). The lake below a room's gap does not count.
 */
export function liquidNear(blockAt: SiteLookup, p: Vec3): boolean {
  const key = (v: Vec3): string => `${v.x},${v.y},${v.z}`;
  const seen = new Set<string>([key(p)]);
  let frontier = [p];
  const look = [...SIDES, new Vec3(0, 1, 0)];
  for (let step = 0; step <= 8 && frontier.length > 0 && seen.size < 120; step++) {
    const next: Vec3[] = [];
    for (const c of frontier) {
      for (const d of look) {
        const n = c.plus(d);
        const b = blockAt(n);
        if (isLava(b) || isWater(b)) return true;
        if (!b || isSolid(b) || seen.has(key(n))) continue;
        seen.add(key(n));
        next.push(n);
      }
    }
    frontier = next;
  }
  return false;
}

/**
 * The room at frame `f` with door `d` (5m3): the digs, or why it cannot be. Every cell of the room rock
 * to dig or open already (no liquid, nothing undiggable, nothing that falls); every cell beside it rock
 * (no air, no liquid, loaded; nothing that falls over the room) but the entry's cells by the door; the
 * entry a cell to stand in (feet and head open, firm ground; a sill's head room over it open or rock to
 * dig); the water of step 9, run through the room as built by then, not out of the door; the still lava
 * with open air over it among `lava` (the lake as seen) within ROOM_LAVA_WITHIN of the entry, at least
 * ROOM_LAVA.
 */
export function planRoom(blockAt: SiteLookup, f: EdgeFrame, d: RoomDoor, lava: Iterable<Vec3>): { plan: SitePlan } | { why: string } {
  const at = (c: Cell): SiteBlock | null | undefined => blockAt(cellAt(f, ...c));
  const nameAt = (c: Cell): string => at(c)?.name ?? "unloaded";
  const { open, row, floor, entry } = roomCells(d);
  const feet = entry[0];
  // The entry: where the bot stands outside the door.
  for (const c of entry.slice(0, 2)) if (!isOpen(at(c))) return { why: `the entry's (${c.join(",")}) is ${nameAt(c)}, not open` };
  if (!isSolid(at([feet[0], feet[1], feet[2] - 1]))) return { why: `no firm ground under the entry (${feet.join(",")})` };
  const digs: Cell[] = [];
  if (entry.length > 2 && !isOpen(at(entry[2]))) {
    const c = entry[2];
    const b = at(c);
    if (!b || isLava(b) || isWater(b) || UNDIGGABLE.has(b.name) || FALLING.has(b.name)) return { why: `the entry's head room (${c.join(",")}) is ${nameAt(c)}` };
    for (const [dx, dz, dy] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1]]) {
      const n = at([c[0] + dx, c[1] + dz, c[2] + dy]);
      if (isLava(n) || isWater(n) || (dy === 1 && FALLING.has(n?.name ?? ""))) return { why: `the entry's head room (${c.join(",")}) has ${n!.name} beside or over it` };
    }
    digs.push(c);
  }
  const inside = new Set([...open, ...row, ...floor].map(ck));
  const passage = new Set(entry.map(ck));
  for (const c of [...open, ...row]) {
    const b = at(c);
    if (isOpen(b)) continue;
    if (!b) return { why: `(${c.join(",")}) is not loaded` };
    if (isLava(b) || isWater(b) || UNDIGGABLE.has(b.name) || FALLING.has(b.name)) return { why: `(${c.join(",")}) in the room is ${b.name}` };
    digs.push(c);
  }
  for (const c of floor) {
    const b = at(c);
    if (!b || isLava(b) || isWater(b) || UNDIGGABLE.has(b.name) || FALLING.has(b.name) || isOpen(b)) return { why: `(${c.join(",")}) under the frame is ${b?.name ?? "unloaded"}, not rock to dig` };
  }
  // The water of step 9, through the room as it is then: not out by the door.
  const blocks = new Set(SCHEME_BLOCKS_AT_9.map(ck));
  const run = waterRun((c) => (inside.has(ck(c)) && !blocks.has(ck(c))) || passage.has(ck(c)), [0, 1, 4]);
  if (entry.some((c) => run.has(ck(c)))) return { why: "the water of step 9 would run out of the door" };
  // The rock round it: one block at least on every side of every cell the water or the lava can reach
  // (the run, the row, the frame's floor, step 10's cells; a sill is rock too). The cells no water
  // reaches (the tower's top room) only keep liquids out: no lava or water beside them.
  const wet = new Set([...run, ...row.map(ck), ...floor.map(ck), ...STEP_10.map(ck)]);
  const checked = new Set<string>();
  const gaps = new Set<string>();
  for (const c of [...open, ...row, ...floor]) {
    const strict = wet.has(ck(c));
    for (const [dx, dz, dy] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const n: Cell = [c[0] + dx, c[1] + dz, c[2] + dy];
      const k = ck(n);
      if (inside.has(k) || passage.has(k)) continue;
      if (checked.has(k) && !strict) continue;
      checked.add(k);
      const b = at(n);
      if (!b) return { why: `(${n.join(",")}) beside the room is not loaded` };
      if (isLava(b) || isWater(b) || (strict && !isSolid(b))) return { why: `(${n.join(",")}) beside the room is ${b.name}, not rock` };
      if (dy === 1 && FALLING.has(b.name)) return { why: `(${n.join(",")}) over the room is ${b.name}, which falls` };
      // Open beside a dry cell: no lava or water may come in through it (v1a: a lava stream in the cave
      // over the room ran into its top cell once that was dug).
      if (!isSolid(b) && !gaps.has(k)) {
        if (liquidNear(blockAt, cellAt(f, ...n))) return { why: `(${n.join(",")}) beside the room opens to lava or water near it` };
        gaps.add(k);
      }
    }
  }
  // Nor lava or water that can come to the entry: v1a's lava stream in the cave over the lake fell onto
  // the entry and ran into the door once that was dug.
  for (const c of entry) if (isOpen(at(c)) && liquidNear(blockAt, cellAt(f, ...c))) return { why: `the entry's (${c.join(",")}) opens to lava or water near it` };
  // The buckets' lava: still, open air over it, near the entry.
  const e = cellAt(f, ...feet);
  let supply = 0;
  for (const p of lava) {
    if (p.distanceTo(e) > ROOM_LAVA_WITHIN) continue;
    if (!isStillLava(blockAt(p)) || !isOpen(blockAt(p.offset(0, 1, 0)))) continue;
    supply++;
  }
  if (supply < ROOM_LAVA) return { why: `too little still lava with open air over it near the entry (${supply} of ${ROOM_LAVA})` };
  return { plan: { frame: f, three: false, digs, lavaOff: supply, endStands: 2, room: { door: d, entry: feet, lava: supply, gaps: gaps.size } } };
}

/**
 * The room for an entry cell `e` (feet, world): every orientation and door with the entry's feet at
 * `e`; of those that fit the one with the fewest open cells beside it (the first such: sills first, the
 * room one higher, further over the lake's lava), or the commonest reason none does.
 */
export function roomAt(blockAt: SiteLookup, e: Vec3, lava: Vec3[]): { plan: SitePlan } | { why: string } {
  const whys = new Map<string, number>();
  let best: { plan: SitePlan } | null = null;
  for (const d of ROOM_DOORS) {
    const feet = roomCells(d).entry[0];
    for (const lake of SIDES) {
      for (const along of SIDES) {
        if (along.x === lake.x && along.z === lake.z) continue;
        if (along.x === -lake.x && along.z === -lake.z) continue;
        const f: EdgeFrame = { origin: e.minus(lake.scaled(feet[0])).minus(along.scaled(feet[1])).offset(0, -feet[2], 0), lake, along };
        const r = planRoom(blockAt, f, d, lava);
        if ("plan" in r) {
          if (!best || (r.plan.room!.gaps ?? 0) < (best.plan.room!.gaps ?? 0)) best = r;
          if ((r.plan.room!.gaps ?? 0) === 0) return r;
          continue;
        }
        const why = r.why.replace(/\(-?\d+,-?\d+,-?\d+\)/g, "(..)").replace(/ \(\d+ of \d+\)/, "");
        whys.set(why, (whys.get(why) ?? 0) + 1);
      }
    }
  }
  if (best) return best;
  const top = [...whys.entries()].sort((a, b) => b[1] - a[1])[0];
  return { why: top ? top[0] : "no room" };
}

/** The frames round a still lava cell `s` as the edge's first block (1,0,1): every lake side and along. */
export function framesAt(s: Vec3): EdgeFrame[] {
  const out: EdgeFrame[] = [];
  for (const lake of SIDES) {
    for (const along of SIDES) {
      if (along.x === lake.x && along.z === lake.z) continue;
      if (along.x === -lake.x && along.z === -lake.z) continue;
      out.push({ origin: s.minus(lake).offset(0, -1, 0), lake, along });
    }
  }
  return out;
}

/** 13m: the buckets of lava a cast at an edge of 4 takes: the floor's 2 (step 4) and the frame's 6 (step 10); a 3-long edge one more. */
export function castLavaNeed(three: boolean): number {
  return 8 + (three ? 1 : 0);
}

/**
 * The fewest digs first (a missing end stand counted as 8), then edges of 4 before 3, then the nearest; sites with too little lava
 * past the water's run last, 13m: unless the front stand's bucket takes the cast's lava (lavaFront).
 */
export function rankSites(plans: SitePlan[], from: Vec3, minLava = 6): SitePlan[] {
  const d = (p: SitePlan): number => cellAt(p.frame, 0, 1, 2).distanceTo(from);
  // A missing end stand weighs as 8 blocks to dig.
  const cost = (p: SitePlan): number => p.digs.length + 8 * (2 - (p.endStands ?? 2));
  const short = (p: SitePlan): number => Number(p.lavaOff < minLava && (p.lavaFront ?? 0) < castLavaNeed(p.three));
  return [...plans].sort((a, b) => short(a) - short(b) || cost(a) - cost(b) || Number(a.three) - Number(b.three) || d(a) - d(b));
}

/**
 * Whether the pathfinder digs the rock at `c` on its way (7u): mineflayer-pathfinder's safeToBreak
 * refuses a block with a liquid over it or beside it (dontCreateFlow: water as well as lava, still or
 * running) or a block that falls over it (dontMineUnderFallingBlock), and a caller's no-dig rules (the
 * cast's own: castPathRules, roomPathRule, carvePathRules). In z1v-s5 the site's shore was judged
 * reachable through such rock twice, and carveSite found "no path" (136.8 min, the lake flooded round
 * the bot by the model's own pours; 183.8 min, a desert lake under sand and terracotta); at 132.6 min
 * the stands for the lava of step 9 lay behind the room's no-dig box, two walks of 30 s each failed.
 */
export function rockToDig(blockAt: SiteLookup, c: Vec3, noDig?: (c: Vec3) => boolean): boolean {
  const b = blockAt(c);
  if (!b || isOpen(b) || isLava(b) || isWater(b) || UNDIGGABLE.has(b.name)) return false;
  const over = blockAt(c.offset(0, 1, 0));
  if (isLava(over) || isWater(over) || FALLING.has(over?.name ?? "")) return false;
  if (SIDES.some((s) => isLava(blockAt(c.plus(s))) || isWater(blockAt(c.plus(s))))) return false;
  return !noDig?.(c);
}

/**
 * The cells a line from `from` to `to` passes through, in order (a voxel walk: Amanatides and Woo), the
 * cells of both ends included: what the aim of a bucket from the eyes to a lava's top goes through.
 */
export function cellsOnLine(from: Vec3, to: Vec3): Vec3[] {
  const out: Vec3[] = [];
  let x = Math.floor(from.x);
  let y = Math.floor(from.y);
  let z = Math.floor(from.z);
  const end = to.floored();
  const d = to.minus(from);
  const step = (v: number): number => (v > 0 ? 1 : -1);
  const [sx, sy, sz] = [step(d.x), step(d.y), step(d.z)];
  const delta = (v: number): number => (v !== 0 ? 1 / Math.abs(v) : Number.POSITIVE_INFINITY);
  const [tdx, tdy, tdz] = [delta(d.x), delta(d.y), delta(d.z)];
  const first = (p: number, v: number, cell: number): number => (v > 0 ? (cell + 1 - p) / v : v < 0 ? (cell - p) / v : Number.POSITIVE_INFINITY);
  let tx = first(from.x, d.x, x);
  let ty = first(from.y, d.y, y);
  let tz = first(from.z, d.z, z);
  out.push(new Vec3(x, y, z));
  for (let i = 0; i < 64 && !(x === end.x && y === end.y && z === end.z); i++) {
    if (tx <= ty && tx <= tz) {
      x += sx;
      tx += tdx;
    } else if (ty <= tz) {
      y += sy;
      ty += tdy;
    } else {
      z += sz;
      tz += tdz;
    }
    out.push(new Vec3(x, y, z));
  }
  return out;
}

/**
 * Whether the bot can get on foot from the feet cell `from` to the feet cell `to`, digging through
 * rock where it must but never over lava or water (5m2: at revcast's lake the site's best plan had its
 * shore on the far side of a lava channel two wide from the bot's doorway; the bot dug the site out
 * from across the channel and found no way round to stand behind the shore). A feet cell is walkable
 * when the cell under it is solid (not lava) and the feet and the head are open, or rock the pathfinder
 * digs (rockToDig: no liquid over or beside it, nothing that falls over it, none of `noDig`'s; a tunnel
 * under the lake is no way); steps to the four sides on the level and one up or down. At most `limit`
 * cells looked at.
 */
export function reachableOnFoot(blockAt: SiteLookup, from: Vec3, to: Vec3, limit = 6000, noDig?: (c: Vec3) => boolean): boolean {
  // Running water (not a source) is walked through, as the cast's own stands are after its step 9.
  const running = (b: SiteBlock | null | undefined): boolean => b?.name === "water" && Number(b.getProperties?.()?.level ?? 0) > 0;
  const bad = (b: SiteBlock | null | undefined): boolean => !b || isLava(b) || (isWater(b) && !running(b)) || UNDIGGABLE.has(b.name);
  const passable = (c: Vec3): boolean => {
    const b = blockAt(c);
    if (bad(b)) return false;
    return isOpen(b) || running(b) || rockToDig(blockAt, c, noDig);
  };
  // The head may pass through still water too (7u: in castSite.itest's rooms, with one bucket, a fetch began on the
  // helper's top (0,2,3), and the only way down was through the water's column, its source (0,1,4) at the head's
  // height: "the 11 nearest not to be walked to", though the pathfinder walks there); the feet wade in running
  // water only.
  const headRoom = (c: Vec3): boolean => passable(c) || isWater(blockAt(c));
  const walkable = (c: Vec3): boolean => isSolid(blockAt(c.offset(0, -1, 0))) && passable(c) && headRoom(c.offset(0, 1, 0));
  const k = (c: Vec3): string => `${c.x},${c.y},${c.z}`;
  if (!walkable(to)) return false;
  const seen = new Set<string>([k(from)]);
  const queue: Vec3[] = [from];
  const span = Math.max(12, Math.ceil(from.distanceTo(to)) + 8);
  while (queue.length > 0 && seen.size < limit) {
    const c = queue.shift()!;
    if (c.equals(to)) return true;
    for (const s of SIDES) {
      for (const dy of [0, 1, -1]) {
        const n = c.plus(s).offset(0, dy, 0);
        if (seen.has(k(n))) continue;
        if (n.distanceTo(from) > span && n.distanceTo(to) > span) continue;
        // One up needs the head room over the cell it leaves; one down the room over the cell it enters.
        if (dy === 1 && !headRoom(c.offset(0, 2, 0))) continue;
        if (dy === -1 && !headRoom(n.offset(0, 2, 0))) continue;
        if (!walkable(n)) continue;
        seen.add(k(n));
        queue.push(n);
      }
    }
  }
  return false;
}

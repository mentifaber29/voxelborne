// The blaze cage's plan (5w, the owner's request): a closed room round a blaze spawner, its roof first,
// then its walls and gaps, the entrance last, every block placed from inside as a player can: against
// a full block's face the eyes see within 4.5. Pure: what the bot knows of the cells round the
// spawner comes in through a lookup; the sight test is passed in (the body's own on the server, a
// small ray march over the cells in the unit tests).
//
// What it stands on (measured on the server, spawnerFacts.itest.ts, 1.21.11): a blaze spawner puts
// its blazes within 4 of its middle across (3.7 at most in 122 spawns) at its own level, one below or
// one above; a blaze needs 1.8 of room (a roof 2 above the spawner: spawns at its level only; 1 above:
// none inside); it spawns while a player is within 16 (15.4 yes, 16.6 no); at most 6 blazes within 4
// of it (counted through walls: 6 held outside the cage's wall stopped it); with no room inside it
// tries again every tick and now and then puts one beyond the wall (3.8 or more off); in the dark and
// at block light 11 it spawns, at 12 and 15 not (a fire inside the cage stops it).
//
// The room: 5 by 5 round the spawner (2 each way, the fortress's own spawner platform), its floor the
// platform's, 3 high (the roof 3 above the spawner: spawns at its level and one above) where the
// fortress or the rock gives a roof to build against, else 2 high with the roof at the fences' top
// (the platform's fence ring at the spawner's level + 1: "over the fences"), set on one block put on
// the spawner (from inside, a roof 3 up has nothing to start from: a top face 3 up needs the eyes
// above it). In a room 2 high a blaze cannot rise over the bot's head: every blaze inside is at the
// sword's height. Walls 3 out from the spawner (the platform's ring of nether bricks and fences).
// Fences count as closed in their own cell (their 1.5 high collision is a wall a blaze or a walking
// mob does not pass); what lies over a fence inside the room's height is built on. Not closed: the
// 0.375 slit beside a fence's middle, open above the fence (a fireball, not a blaze, fits through).

export interface V3 {
  x: number;
  y: number;
  z: number;
}

/** What is known of a cell: its block's name and whether it is a full cube (to stand on and place against). Null: not known. */
export interface CellInfo {
  name: string;
  full: boolean;
}
export type CellLookup = (x: number, y: number, z: number) => CellInfo | null;

export type CellKind = "open" | "full" | "fence" | "partial" | "liquid" | "unknown";

const OPEN = new Set(["air", "cave_air", "void_air", "fire", "soul_fire", "light", "unseen"]);
const LIQUID = new Set(["lava", "water"]);
/** Plants and the like a placed block replaces. */
const REPLACED = /^(short_grass|tall_grass|grass|fern|large_fern|dead_bush|crimson_roots|warped_roots|nether_sprouts|vine|weeping_vines|weeping_vines_plant|twisting_vines|twisting_vines_plant|snow|crimson_fungus|warped_fungus|brown_mushroom|red_mushroom)$/;
/** In-cell walls 1.5 high: fences (not gates), stone walls, bars, panes. */
const FENCE_LIKE = /(_fence|_wall|iron_bars|_pane)$/;

/**
 * 24c2 (docs/phases/24c2.md; 24c's open point 3, z24d, snap-0fa94fb2, 160.0 min): the blocks a little under full height whose
 * top a player stands on and clicks (soul sand and mud 14/16, farmland and dirt path 15/16; their outline is a whole cell or
 * 15/16 of one, and the body's `place` clicks their top as a player does). The plan read them "partial" (not a full cube): no
 * support for a block and no floor for a stand in its simulation (simulate: `world.full`). So on z24d's soul sand slope beside
 * the spawner room's south wall the emergency's walls where the bot stood were never closable (blazeCage.ts wallInStand: the
 * three cells where its rule was due on the way in, 24c's unit test), the stand a step aside on the same soul sand neither, and
 * the emergency walled in where it stood with what went in: 2 to 6 of 10 walls at first, "not enclosed" (24c's drill).
 * `lowTops`: these count as "full" in the plan (a support and a floor), as a player uses them. CAGE24C2=off: the line 543992e5.
 */
export const cagePlanKnobs = { lowTops: process.env.CAGE24C2 !== "off" };
/** 24c2 (cagePlanKnobs.lowTops): soul sand, mud, farmland, dirt path. */
export const LOW_TOP = /^(soul_sand|mud|farmland|dirt_path)$/;

export function kindOf(info: CellInfo | null): CellKind {
  if (!info) return "unknown";
  const name = info.name.replace(/^minecraft:/, "");
  if (OPEN.has(name) || REPLACED.test(name)) return "open";
  if (LIQUID.has(name)) return "liquid";
  if (FENCE_LIKE.test(name) && !name.endsWith("_gate")) return "fence";
  if (info.full) return "full";
  // 24c2 (cagePlanKnobs.lowTops): a top a player stands on and clicks, a little under full height.
  if (cagePlanKnobs.lowTops && LOW_TOP.test(name)) return "full";
  return "partial";
}

/** A cell a placed block can go into: open, a liquid, a plant, or not known (tried; the world decides). */
export function fillable(kind: CellKind): boolean {
  return kind === "open" || kind === "liquid" || kind === "unknown";
}

/** Closed for the cage: a full block, a fence or a wall, or a partial block (a slab, stairs: no mob passes its gap). */
export function closedKind(kind: CellKind): boolean {
  return kind === "full" || kind === "fence" || kind === "partial";
}

export const CAGE_HALF = 2;
/** Blocks of clear room inside, from the floor to the roof. */
export type CageHeight = 2 | 3 | 4 | 5;
/**
 * 5y, the owner's choice from 5w's numbers: 3 blocks of clear room by default (3, 4 and 5 spawn the
 * same, part 5b of 5w; 3 takes 19 fewer blocks at an open platform and no climb onto the spawner), 2
 * the fallback where 3 cannot be closed from inside or the blocks do not reach; 4 or 5 only when asked.
 */
export const DEFAULT_HEIGHT: CageHeight = 3;
/**
 * seed: the block on the spawner a room 2 high starts its roof on; rim: a block over a wall's top at
 * the roof's level, where a higher roof starts (only while it has nothing else); lift: the block on the
 * spawner the bot stands on to reach a high roof (placed under its feet by a jump, not by nextStep);
 * step: a block on the floor beside the spawner, the stair back up onto the lift; cap: a block on a
 * fence of the walls' top row (the slit beside its middle open above it otherwise: a fireball fits);
 * swap (5y): such a fence itself, dug and a full block put in its cell where no stand places its cap; middle (9r): a
 * cell of the wall through the room's middle (splitOf), placed once the room is closed (after the entrance and the slits).
 */
export type CellRole = "roof" | "wall" | "floor" | "seed" | "rim" | "lift" | "step" | "cap" | "swap" | "entrance" | "middle";

export interface CageCell {
  pos: V3;
  role: CellRole;
}

export interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
}

export interface CagePlan {
  spawner: V3;
  height: CageHeight;
  /** The room's air, inclusive. */
  interior: Box;
  /** The cells to fill, in no order (the build order is nextStep's). */
  cells: CageCell[];
  /** Shell cells closed already: full blocks, fences, partial blocks. */
  closed: { full: number; fence: number; partial: number };
  /** Where the bot can stand inside (feet cells): a full floor, its feet and head cells open. */
  stands: V3[];
  /** Lava inside the room: no cage there. */
  lavaInside: V3[];
  /** Fire inside the room (to punch out: its light stops the spawner). */
  fireInside: V3[];
  /** 9r: the wall through the room's middle, when planned (splitOf). */
  split?: CageSplit;
}

/**
 * 9r, the owner (2026-11-24): "one more wall through the middle of the cage during the build: that splits the blazes, so
 * that at most about 3 are in a room with the bot at a time ... a 2-block-high opening stays in that wall, where the agent
 * can pass". The wall runs through the spawner's column (the spawner a block of it): a plane x = at (axis "x") or z = at
 * (axis "z") across the room's air, so that each half is 2 wide and takes as many of the spawner's tries as the other
 * (a try lands within 4 of its middle each way, triangular: across the wall's plane a blaze's 0.6 fits in each half for
 * about 22 % of the tries, in the room unsplit for 80 %; with the wall beside the spawner the halves would be 3 and 1 wide,
 * 45 % and 5 %). The opening, 2 high on the room's floor, beside the spawner where it can be (the walk between the halves
 * the shortest), else at an end.
 */
export interface CageSplit {
  axis: "x" | "z";
  at: number;
  /** The wall's cells in the room's air, closed already or not: every cell of the plane but the spawner's own and the opening's two. */
  wall: V3[];
  /** The opening's feet cell (its head cell over it), on the room's floor. */
  opening: V3;
}

export const key = (p: V3): string => `${p.x},${p.y},${p.z}`;

export function interiorOf(spawner: V3, height: CageHeight, half = CAGE_HALF): Box {
  return { x0: spawner.x - half, x1: spawner.x + half, y0: spawner.y, y1: spawner.y + height - 1, z0: spawner.z - half, z1: spawner.z + half };
}

export function inBox(p: V3, b: Box): boolean {
  return p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1 && p.z >= b.z0 && p.z <= b.z1;
}

const SIX: V3[] = [
  { x: 1, y: 0, z: 0 },
  { x: -1, y: 0, z: 0 },
  { x: 0, y: 1, z: 0 },
  { x: 0, y: -1, z: 0 },
  { x: 0, y: 0, z: 1 },
  { x: 0, y: 0, z: -1 }
];

const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });

/** The room's shell: every cell next to the room's air (a face shared) outside it, with its role. */
export function shellOf(interior: Box): CageCell[] {
  const out = new Map<string, CageCell>();
  for (let x = interior.x0; x <= interior.x1; x++) {
    for (let y = interior.y0; y <= interior.y1; y++) {
      for (let z = interior.z0; z <= interior.z1; z++) {
        for (const d of SIX) {
          const p = { x: x + d.x, y: y + d.y, z: z + d.z };
          if (inBox(p, interior)) continue;
          const role: CellRole = p.y > interior.y1 ? "roof" : p.y < interior.y0 ? "floor" : "wall";
          out.set(key(p), { pos: p, role });
        }
      }
    }
  }
  return [...out.values()];
}

/** 9r: the side of the middle wall a point (an entity's position, or a cell) is on: -1 or 1, 0 in the wall's plane (its opening). */
export function sideOf(split: Pick<CageSplit, "axis" | "at">, p: { x: number; z: number }): -1 | 0 | 1 {
  const v = split.axis === "x" ? p.x : p.z;
  return v < split.at ? -1 : v >= split.at + 1 ? 1 : 0;
}

/** 9r: the wall's cell at `d` along its line from the spawner's column, at height y. */
function lineCell(axis: "x" | "z", spawner: V3, d: number, y: number): V3 {
  return axis === "x" ? { x: spawner.x, y, z: spawner.z + d } : { x: spawner.x + d, y, z: spawner.z };
}

/** 9r: the cell beside a cell of the wall's plane on side `s`. */
function across(axis: "x" | "z", p: V3, s: number): V3 {
  return axis === "x" ? { ...p, x: p.x + s } : { ...p, z: p.z + s };
}

/**
 * 9r: the wall through the room's middle (CageSplit): through the spawner's column, in the plane parallel to the face the
 * bot came in by (the entrance then lies in one half), or in the plane already mostly closed (a cage split before: the wall
 * found again); the opening on the floor beside the spawner (1 off it along the wall, else 2), its two cells open with a
 * full block under them and a stand on each side of it. Null when no opening can be had (the room as it is). Pure.
 */
export function splitOf(lookup: CellLookup, spawner: V3, interior: Box, approach?: V3): CageSplit | null {
  const kind = (p: V3): CellKind => kindOf(lookup(p.x, p.y, p.z));
  const stand = (p: V3): boolean => kind({ ...p, y: p.y - 1 }) === "full" && kind(p) === "open" && kind({ ...p, y: p.y + 1 }) === "open";
  const half = interior.x1 - spawner.x;
  const lineOf = (axis: "x" | "z"): V3[] => {
    const out: V3[] = [];
    for (let d = -half; d <= half; d++) for (let y = interior.y0; y <= interior.y1; y++) if (d !== 0 || y !== spawner.y) out.push(lineCell(axis, spawner, d, y));
    return out;
  };
  const closedOn = (axis: "x" | "z"): number => lineOf(axis).filter((p) => closedKind(kind(p))).length;
  const xs = closedOn("x");
  const zs = closedOn("z");
  const byApproach: "x" | "z" = approach && Math.abs(approach.z - (spawner.z + 0.5)) > Math.abs(approach.x - (spawner.x + 0.5)) ? "z" : "x";
  const axes: Array<"x" | "z"> = xs > zs ? ["x", "z"] : zs > xs ? ["z", "x"] : [byApproach, byApproach === "x" ? "z" : "x"];
  for (const axis of axes) {
    for (const d of [1, -1, 2, -2]) {
      if (Math.abs(d) > half) continue;
      const feet = lineCell(axis, spawner, d, interior.y0);
      const head = { ...feet, y: feet.y + 1 };
      if (kind(feet) !== "open" || kind(head) !== "open" || kind({ ...feet, y: feet.y - 1 }) !== "full") continue;
      if (!stand(across(axis, feet, -1)) || !stand(across(axis, feet, 1))) continue;
      const wall = lineOf(axis).filter((p) => !(p.x === feet.x && p.z === feet.z && (p.y === feet.y || p.y === head.y)));
      return { axis, at: axis === "x" ? spawner.x : spawner.z, wall, opening: feet };
    }
  }
  return null;
}

/**
 * 13l: a middle wall standing in the room now, whatever a plan says: the plane through the spawner's column (splitOf's) with
 * most of its cells in the room's air closed (WALL_STANDING of them; the more closed of the two), or null. A call planned without
 * its wall (from inside an emergency's walls, or from one half of the split room with the other's shell unseen) had dug a
 * whole wall of its own out as blocks in the room's air (blazeCage13l.itest.ts, its third call). Pure.
 */
export function standingWall(closedAt: (p: V3) => boolean, spawner: V3, interior: Box): { axis: "x" | "z"; at: number; cells: V3[] } | null {
  const half = interior.x1 - spawner.x;
  let found: { axis: "x" | "z"; at: number; cells: V3[]; closed: number } | null = null;
  for (const axis of ["x", "z"] as const) {
    const cells: V3[] = [];
    for (let d = -half; d <= half; d++) for (let y = interior.y0; y <= interior.y1; y++) if (d !== 0 || y !== spawner.y) cells.push(lineCell(axis, spawner, d, y));
    const closed = cells.filter(closedAt).length;
    if (closed >= cells.length * WALL_STANDING && (!found || closed > found.closed)) found = { axis, at: axis === "x" ? spawner.x : spawner.z, cells, closed };
  }
  return found ? { axis: found.axis, at: found.at, cells: found.cells } : null;
}

/** Blocks that fall when the block under them goes (a dent under one would let it into the room). */
const FALLING = /^(minecraft:)?(sand|red_sand|gravel|suspicious_sand|suspicious_gravel|.*_concrete_powder|anvil|chipped_anvil|damaged_anvil|pointed_dripstone)$/;

/**
 * 13l (z11z-s3's cage: the middle wall left out for the blocks alone, "55 blocks with it, 28 to spare", under a roof of the
 * netherrack the fortress is buried in): the cells of the room's own rock roof a block can be dug out of from inside without
 * opening the closed room, so that the wall's blocks come from there. A roof cell (the room's ceiling) of a full block that
 * `diggable` takes (its drop a cage block), with every neighbour but the room's air closed (full, a fence or a partial block:
 * no liquid, nothing open or unknown) and none falling over it; never two beside each other (each a pocket of one cell, its
 * neighbours whole: the room stays closed and no blaze fits in it), never in the middle wall's plane (its top cells go against
 * the roof). Netherrack first (quick to dig), then nearest the room's middle. Pure.
 */
export function rockRoofCells(kindAt: (p: V3) => CellKind, nameAt: (p: V3) => string, interior: Box, diggable: (name: string) => boolean, split?: Pick<CageSplit, "axis" | "at">): V3[] {
  const y = interior.y1 + 1;
  const mx = (interior.x0 + interior.x1) / 2;
  const mz = (interior.z0 + interior.z1) / 2;
  const candidates: V3[] = [];
  for (let x = interior.x0; x <= interior.x1; x++) {
    for (let z = interior.z0; z <= interior.z1; z++) {
      const c = { x, y, z };
      if (split && (split.axis === "x" ? x === split.at : z === split.at)) continue;
      if (kindAt(c) !== "full" || !diggable(nameAt(c))) continue;
      if (FALLING.test(nameAt({ x, y: y + 1, z }))) continue;
      if (!SIX.every((d) => inBox(add(c, d), interior) || closedKind(kindAt(add(c, d))))) continue;
      candidates.push(c);
    }
  }
  const rank = (c: V3): number => (/netherrack$/.test(nameAt(c)) ? 0 : 100) + Math.hypot(c.x - mx, c.z - mz);
  candidates.sort((a, b) => rank(a) - rank(b));
  const chosen: V3[] = [];
  for (const c of candidates) if (!chosen.some((o) => Math.abs(o.x - c.x) + Math.abs(o.z - c.z) === 1)) chosen.push(c);
  return chosen;
}

/** 13l: the share of a plane's cells closed that makes it a middle wall standing (a whole wall closes all but its opening's 2: 12 of 14 in a room 3 high, 7 of 9 in one 2 high). */
export const WALL_STANDING = 0.6;

/**
 * The plan for one height: the shell's open cells to fill (the entrance among them: the open wall
 * cells at the feet's and the head's level on the side the bot came from), for a room 2 high the
 * block on the spawner (the roof's start), the stands inside; with `split` (9r) the middle wall's
 * open cells too, when an opening can be had (splitOf).
 */
export function planFor(lookup: CellLookup, spawner: V3, height: CageHeight, approach?: V3, options: { split?: boolean } = {}): CagePlan {
  const interior = interiorOf(spawner, height);
  const split = options.split ? splitOf(lookup, spawner, interior, approach) : null;
  const closed = { full: 0, fence: 0, partial: 0 };
  const cells: CageCell[] = [];
  for (const c of shellOf(interior)) {
    const kind = kindOf(lookup(c.pos.x, c.pos.y, c.pos.z));
    if (kind === "full") closed.full++;
    else if (kind === "fence") closed.fence++;
    else if (kind === "partial") closed.partial++;
    // 13l: a pocket of one cell in the room's rock (rockRoofCells' dent: dug for the middle wall's blocks) closes nothing open:
    // every neighbour but the room's air closed.
    else if (kind === "open" && SIX.every((d) => inBox(add(c.pos, d), interior) || closedKind(kindOf(lookup(c.pos.x + d.x, c.pos.y + d.y, c.pos.z + d.z))))) closed.full++;
    else cells.push(c);
  }
  // The entrance: open wall cells at the feet's and head's level whose side faces where the bot came from.
  if (approach) {
    const cx = spawner.x + 0.5;
    const cz = spawner.z + 0.5;
    for (const c of cells) {
      if (c.role !== "wall" || c.pos.y > spawner.y + 1) continue;
      const nx = c.pos.x > interior.x1 ? 1 : c.pos.x < interior.x0 ? -1 : 0;
      const nz = c.pos.z > interior.z1 ? 1 : c.pos.z < interior.z0 ? -1 : 0;
      if (nx * (approach.x - cx) + nz * (approach.z - cz) > 2) c.role = "entrance";
    }
  }
  // On every fence of the walls' top row (the owner's "over the fences"): the slit beside its post closed above.
  for (const c of shellOf(interior)) {
    if (c.role !== "wall" || c.pos.y !== interior.y1 || kindOf(lookup(c.pos.x, c.pos.y, c.pos.z)) !== "fence") continue;
    const over = { x: c.pos.x, y: c.pos.y + 1, z: c.pos.z };
    if (fillable(kindOf(lookup(over.x, over.y, over.z)))) cells.push({ pos: over, role: "cap" });
  }
  const stands: V3[] = [];
  const lavaInside: V3[] = [];
  const fireInside: V3[] = [];
  for (let x = interior.x0; x <= interior.x1; x++) {
    for (let z = interior.z0; z <= interior.z1; z++) {
      for (let y = interior.y0; y <= interior.y1; y++) {
        const info = lookup(x, y, z);
        const name = info?.name.replace(/^minecraft:/, "") ?? "";
        if (name === "lava") lavaInside.push({ x, y, z });
        if (name === "fire" || name === "soul_fire") fireInside.push({ x, y, z });
      }
      const y = interior.y0;
      if (kindOf(lookup(x, y - 1, z)) === "full" && kindOf(lookup(x, y, z)) === "open" && kindOf(lookup(x, y + 1, z)) === "open") stands.push({ x, y, z });
    }
  }
  const lift = { x: spawner.x, y: spawner.y + 1, z: spawner.z };
  const liftOpen = fillable(kindOf(lookup(lift.x, lift.y, lift.z)));
  // 5y: a stand needs its head's cell open: on the spawner the cell 2 over it, on a block put on it the
  // two over that (the head there, and the jump that puts the block under the feet). Under a low roof
  // (the near spawner's basalt 3 above the floor) neither is a stand (n3-cage on fa52622: "up onto the
  // spawner and a block on it: basalt above the head" tried again without end, the bot kicked).
  const airOver = (dy: number): boolean => kindOf(lookup(spawner.x, spawner.y + dy, spawner.z)) === "open";
  const onTop = liftOpen && airOver(2);
  const onLift = onTop && airOver(3);
  if (height === 2) {
    if (liftOpen) cells.push({ pos: lift, role: "seed" });
  } else {
    // On the spawner (its top 1 up) and on a block put on it (2 up): the eyes for a high roof.
    if (onTop) stands.push(lift);
    if (onLift) {
      stands.push({ x: spawner.x, y: spawner.y + 2, z: spawner.z });
      cells.push({ pos: lift, role: "lift" });
      // The stair back up onto the lift: a floor stand beside the spawner (the one nearest the way in last); not the middle
      // wall's opening (9r).
      const besides = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => ({ x: spawner.x + dx, y: spawner.y, z: spawner.z + dz })).filter((p) => stands.some((q) => key(q) === key(p)) && !(split && key(p) === key(split.opening)));
      if (approach) besides.sort((a, b) => Math.hypot(b.x - approach.x, b.z - approach.z) - Math.hypot(a.x - approach.x, a.z - approach.z));
      if (besides.length) cells.push({ pos: besides[0], role: "step" });
    }
    // Over the walls' top row at the roof's level: where the roof can start against a wall.
    for (const c of shellOf(interior)) {
      if (c.role !== "wall" || c.pos.y !== interior.y1) continue;
      const over = { x: c.pos.x, y: c.pos.y + 1, z: c.pos.z };
      if (fillable(kindOf(lookup(over.x, over.y, over.z)))) cells.push({ pos: over, role: "rim" });
    }
  }
  // 9r: the middle wall's open cells (the block on the spawner of a room 2 high, the seed, is one of them; the lift of a
  // higher one too: kept as the wall's once placed).
  if (split) for (const p of split.wall) if (fillable(kindOf(lookup(p.x, p.y, p.z)))) cells.push({ pos: p, role: "middle" });
  return { spawner, height, interior, cells, closed, stands, lavaInside, fireInside, ...(split ? { split } : {}) };
}

// --- the build order ---

/** Whether the eyes at `eye` see the face of the full block at `support` that faces `face` (a unit step from it towards the cell to fill), within reach. */
export type SightTest = (eye: V3, support: V3, face: V3) => boolean;

export const EYE = 1.62;
/** The eyes at the top of a jump, less a margin: the jump rises 1.25, above 1.1 for about 4 ticks. */
export const JUMP_EYE = EYE + 1.1;

export interface Step {
  cell: CageCell;
  support: V3;
  /** From the support to the cell. */
  face: V3;
  /** The feet cell to stand in. */
  stand: V3;
  jump: boolean;
}

export interface WorldNow {
  /** A full block there now (placed ones included). */
  full(p: V3): boolean;
  /** Nothing there now that a placed block cannot replace. */
  open(p: V3): boolean;
  /** A fence's (or a wall's) post there: its top a face to place on. */
  post?(p: V3): boolean;
}

/** The cells that close the room (the rest are helpers: the rim, the lift; and the middle wall, 9r: inside the room). */
export function closing(c: CageCell): boolean {
  return c.role !== "rim" && c.role !== "lift" && c.role !== "seed" && c.role !== "step" && c.role !== "cap" && c.role !== "swap" && c.role !== "middle";
}

/**
 * The next block to place: the roof first (its start on the spawner in a room 2 high, a block over a
 * wall's top in a higher one, only while the roof has nothing else to start from), then the walls, the
 * gaps and the floor (up a column first while the roof is not done: a wall's top is a higher roof's
 * start; bottom up after), the entrance last; of a rank the one from the cheapest stand (the floor
 * before the spawner's top before the block on it, no jump before a jump, the nearest first). The
 * entrance only once nothing else can be placed; the middle wall (9r) only once nothing that closes the
 * room is open (given up on or not: its cells take the stands in its plane, the spawner's top among them). Null when nothing left can be placed now (the lift,
 * the block on the spawner to stand on, is the caller's: `liftWanted`). `skip`: cells given up on.
 */
export function nextStep(plan: CagePlan, world: WorldNow, sight: SightTest, from: V3 | null, skip: ReadonlySet<string> = new Set()): Step | null {
  const closingOpen = plan.cells.some((c) => closing(c) && world.open(c.pos) && !world.full(c.pos));
  const left = plan.cells.filter((c) => c.role !== "lift" && c.role !== "step" && !(c.role === "middle" && closingOpen) && !skip.has(key(c.pos)) && world.open(c.pos) && !world.full(c.pos));
  const roofLeft = left.some((c) => c.role === "roof");
  const steps = (pool: CageCell[], upFirst = false): Step | null => {
    const found = pool.map((c) => placement(plan, c, world, sight, from, upFirst)).filter((x): x is Step => !!x);
    return found.length ? best(found) : null;
  };
  // Up on the block on the spawner: all it can place from there first (there is no way back up).
  if (from && from.y - plan.interior.y0 >= 2) {
    const fromHere: CagePlan = { ...plan, stands: [from] };
    const here = (pool: CageCell[]): Step | null => {
      const found = pool.map((c) => placement(fromHere, c, world, sight, from, false)).filter((x): x is Step => !!x);
      return found.length ? best(found) : null;
    };
    // In the ranks' order: the roof, its start, the walls, the entrance only once nothing else can go in.
    const up =
      here(left.filter((c) => c.role === "roof")) ??
      (roofLeft ? here(left.filter((c) => c.role === "seed" || c.role === "rim")) : null) ??
      here(left.filter((c) => c.role === "wall" || c.role === "floor" || c.role === "cap")) ??
      (left.every((c) => c.role === "entrance" || c.role === "middle" || !placement(plan, c, world, sight, from, false)) ? here(left.filter((c) => c.role === "entrance")) : null) ??
      here(left.filter((c) => c.role === "middle"));
    if (up) return up;
  }
  return (
    steps(left.filter((c) => c.role === "roof")) ??
    (roofLeft ? steps(left.filter((c) => c.role === "seed" || c.role === "rim")) : null) ??
    steps(left.filter((c) => c.role === "wall" || c.role === "floor" || c.role === "cap"), roofLeft) ??
    steps(left.filter((c) => c.role === "entrance")) ??
    steps(left.filter((c) => c.role === "middle"))
  );
}

/**
 * Whether the block on the spawner to stand on is wanted now (a room 3 high or more): the roof not
 * done and none of it placeable, with a block over a wall's top that only eyes above the roof's
 * level reach (a wall's top below it, full); or nothing else left that can be placed.
 */
export function liftWanted(plan: CagePlan, world: WorldNow, sight?: SightTest): boolean {
  const lift = plan.cells.find((c) => c.role === "lift");
  if (!lift || world.full(lift.pos) || !world.open(lift.pos)) return false;
  // 5y: no stand on it without the head's room over it (and over the jump that puts it there), as it is now.
  if (!world.open({ ...lift.pos, y: lift.pos.y + 1 }) || !world.open({ ...lift.pos, y: lift.pos.y + 2 })) return false;
  const open = (c: CageCell): boolean => world.open(c.pos) && !world.full(c.pos);
  if (!plan.cells.some((c) => closing(c) && open(c))) return false;
  if (!sight) return true;
  const roofLeft = plan.cells.filter((c) => c.role === "roof" && open(c));
  if (!roofLeft.length) return false;
  if (roofLeft.some((c) => placement(plan, c, world, sight, null, false))) return false;
  return plan.cells.some((c) => c.role === "rim" && open(c) && world.full({ ...c.pos, y: c.pos.y - 1 }) && !placement(plan, c, world, sight, null, false));
}

function best(steps: Step[]): Step {
  return steps.reduce((a, b) => (cost(b) < cost(a) ? b : a));
}

const costs = new WeakMap<Step, number>();
function cost(s: Step): number {
  return costs.get(s) ?? 0;
}

/** Whether the bot can stand at `stand` now: the floor stands on a full floor, the spawner's top and the block on it as they are. */
function standable(plan: CagePlan, world: WorldNow, stand: V3): boolean {
  return world.full({ ...stand, y: stand.y - 1 }) && world.open(stand) && world.open({ ...stand, y: stand.y + 1 });
}

/** The cheapest way to place one cell now: a stand whose eyes (standing, or at a jump's top) see a face it can go against. */
function placement(plan: CagePlan, cell: CageCell, world: WorldNow, sight: SightTest, from: V3 | null, upFirst: boolean): Step | null {
  let found: Step | null = null;
  let foundCost = Infinity;
  for (const d of SIX) {
    const support = add(cell.pos, d);
    const face = { x: -d.x, y: -d.y, z: -d.z };
    // A full block, or a fence's post from above (its top is a face a player clicks).
    if (!world.full(support) && !(face.y === 1 && world.post?.(support))) continue;
    for (const stand of plan.stands) {
      if (!standable(plan, world, stand)) continue;
      // Not into the bot's own cells.
      if (cell.pos.x === stand.x && cell.pos.z === stand.z && cell.pos.y >= stand.y - 1 && cell.pos.y <= stand.y + 1) continue;
      const level = stand.y - plan.interior.y0;
      const here = !!from && from.x === stand.x && from.y === stand.y && from.z === stand.z;
      // On the block on the spawner while it stands there, or up the step beside it.
      const step = plan.cells.find((c) => c.role === "step");
      if (level >= 2 && !here && !(step && world.full(step.pos))) continue;
      const walk = here ? 0 : from ? Math.abs(stand.x - from.x) + Math.abs(stand.z - from.z) + Math.abs(stand.y - from.y) + level * 2 : level * 2;
      for (const jump of [false, true]) {
        if (jump) {
          // The head rises 1.25: the two cells over it open; not under the cell being filled.
          const over = { ...stand, y: stand.y + 2 };
          const over2 = { ...stand, y: stand.y + 3 };
          if (!world.open(over) || !world.open(over2) || (cell.pos.x === stand.x && cell.pos.z === stand.z && cell.pos.y >= stand.y + 2)) continue;
        }
        // Up a column first while the roof waits for a wall's top to start on.
        const c = walk + (jump ? 3 : 0) + (upFirst ? -(cell.pos.y - plan.interior.y0) * 3 : (cell.pos.y - plan.interior.y0) * 0.01);
        if (c >= foundCost) continue;
        const eye = { x: stand.x + 0.5, y: stand.y + (jump ? JUMP_EYE : EYE), z: stand.z + 0.5 };
        if (!sight(eye, support, face)) continue;
        found = { cell, support, face, stand, jump };
        foundCost = c;
        costs.set(found, c);
      }
    }
  }
  return found;
}

// --- 5y: the slits beside the fence posts of the walls' top row ---

/** The fence of the walls' top row under a cap's cell. */
export function capFence(cap: CageCell): V3 {
  return { ...cap.pos, y: cap.pos.y - 1 };
}

/** The world with one cell taken as dug (open, no post there): to weigh a fence's swap before it is dug. */
export function withDug(world: WorldNow, dug: V3): WorldNow {
  const k = key(dug);
  return {
    full: (p) => key(p) !== k && world.full(p),
    open: (p) => key(p) === k || world.open(p),
    post: (p) => key(p) !== k && !!world.post?.(p)
  };
}

export interface SlitFix {
  /** The cap's cell over the fence. */
  cap: CageCell;
  /** The fence to dig first (its cell then filled: `step`), or none (the cap itself: `step`). */
  dig?: V3;
  step: Step;
}

/**
 * The next slit to close (5y; 5w's open item 3: the caps on the fences of the walls' top row went in
 * only where a stand reached them, and at the far spawner's back a fireball from a blaze right over a
 * fence could still come through the 0.375 slit beside its post): a cap still open over a fence of the
 * walls' top row, where a stand reaches it; else that fence dug and a full block put in its own cell,
 * where one can go in from inside once it is dug (`sightDug`: the sight with that cell open). The fence
 * gone (swapped for a full block) its cap is no longer wanted. Null when nothing more can be closed so.
 */
export function nextSlitFix(plan: CagePlan, world: WorldNow, sight: SightTest, sightDug: (dug: V3) => SightTest, from: V3 | null, skip: ReadonlySet<string> = new Set()): SlitFix | null {
  const caps = plan.cells.filter((c) => c.role === "cap" && !skip.has(key(c.pos)) && world.open(c.pos) && !world.full(c.pos) && !!world.post?.(capFence(c)));
  for (const cap of caps) {
    const step = nextStep({ ...plan, cells: [{ pos: cap.pos, role: "wall" }] }, world, sight, from);
    if (step) return { cap, step: { ...step, cell: cap } };
  }
  for (const cap of caps) {
    const fence = capFence(cap);
    const step = nextStep({ ...plan, cells: [{ pos: fence, role: "wall" }] }, withDug(world, fence), sightDug(fence), from);
    if (step) return { cap, dig: fence, step: { ...step, cell: { pos: fence, role: "swap" } } };
  }
  return null;
}

// --- a sight test over the cells (the unit tests' and the planner's own; the skill uses the body's) ---

export const REACH = 4.5;

/**
 * A ray march from the eyes to points on the face (its middle and four towards its corners): the eyes
 * on the face's outer side, a point within reach, and nothing closed on the way but the cell being
 * filled (open) and the support itself; a fence's collision reaches half a block into the cell over it.
 */
export function cellSight(kindAt: (p: V3) => CellKind | "placed"): SightTest {
  /** Within a fence's collision across (its post, and an arm towards each fence or full block beside it): 1.5 high. */
  const inFence = (fx: number, fy: number, fz: number, lx: number, lz: number): boolean => {
    const post = (v: number): boolean => v >= 0.375 && v <= 0.625;
    if (post(lx) && post(lz)) return true;
    const joins = (dx: number, dz: number): boolean => {
      const k = kindAt({ x: fx + dx, y: fy, z: fz + dz });
      return k === "fence" || k === "full" || k === "placed";
    };
    if (post(lz) && ((lx < 0.375 && joins(-1, 0)) || (lx > 0.625 && joins(1, 0)))) return true;
    if (post(lx) && ((lz < 0.375 && joins(0, -1)) || (lz > 0.625 && joins(0, 1)))) return true;
    return false;
  };
  const blocks = (x: number, y: number, z: number, skip: string[]): boolean => {
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    const cz = Math.floor(z);
    if (skip.length > 0 && skip.includes(`${cx},${cy},${cz}`)) return false;
    const k = kindAt({ x: cx, y: cy, z: cz });
    if (k === "fence") return inFence(cx, cy, cz, x - cx, z - cz);
    if (k === "placed" || closedKind(k as CellKind)) return true;
    if (y - cy < 0.5 && kindAt({ x: cx, y: cy - 1, z: cz }) === "fence") return inFence(cx, cy - 1, cz, x - cx, z - cz);
    return false;
  };
  const clear = (eye: V3, p: V3, skip: string[]): boolean => {
    const dx = p.x - eye.x;
    const dy = p.y - eye.y;
    const dz = p.z - eye.z;
    const length = Math.hypot(dx, dy, dz);
    if (length > REACH) return false;
    const steps = Math.ceil(length / 0.04);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (blocks(eye.x + dx * t, eye.y + dy * t, eye.z + dz * t, skip)) return false;
    }
    return true;
  };
  return (eye, support, face) => {
    // A fence's post from above: its top 1 up, seen from eyes above it (the support's and the target's cells not in the way).
    if (face.y === 1 && kindAt(support) === "fence") {
      if (eye.y <= support.y + 1 + 1e-6) return false;
      return clear(eye, { x: support.x + 0.5, y: support.y + 1, z: support.z + 0.5 }, [key(support), key(add(support, face))]);
    }
    const plane = { x: support.x + (face.x > 0 ? 1 : 0), y: support.y + (face.y > 0 ? 1 : 0), z: support.z + (face.z > 0 ? 1 : 0) };
    if (face.x !== 0 && (eye.x - plane.x) * face.x <= 1e-6) return false;
    if (face.y !== 0 && (eye.y - plane.y) * face.y <= 1e-6) return false;
    if (face.z !== 0 && (eye.z - plane.z) * face.z <= 1e-6) return false;
    for (const [a, b] of [[0.5, 0.5], [0.15, 0.15], [0.85, 0.15], [0.15, 0.85], [0.85, 0.85]]) {
      const p = face.x !== 0 ? { x: plane.x, y: support.y + a, z: support.z + b } : face.y !== 0 ? { x: support.x + a, y: plane.y, z: support.z + b } : { x: support.x + a, y: support.y + b, z: plane.z };
      if (clear(eye, p, [])) return true;
    }
    return false;
  };
}

/**
 * The lookup asked once per cell (6g): the plan asks the same few hundred cells up to a million times
 * (every ray of every sight test), and the vanilla profile's lookup (`perceivedBlockAt`, a line of sight
 * from the eyes) costs some 20 µs a time: 19 to 27 s with the event loop held at a fortress spawner 48
 * off (the counted n3-cage of 6g, the bot timed out by the server). Within one synchronous plan the
 * world does not change, so the answers are the same.
 */
export function memoLookup(lookup: CellLookup): CellLookup {
  const seen = new Map<string, CellInfo | null>();
  return (x, y, z) => {
    const k = `${x},${y},${z}`;
    let v = seen.get(k);
    if (v === undefined && !seen.has(k)) {
      v = lookup(x, y, z);
      seen.set(k, v);
    }
    return v ?? null;
  };
}

/** The build simulated with the cell sight: the order it takes and what it cannot place (the closing cells; the middle wall's, 9r, apart). */
export function simulate(plan: CagePlan, lookup: CellLookup, approachFeet?: V3): Simulated {
  return drain(simulateSteps(plan, lookup, approachFeet));
}

interface Simulated {
  order: Step[];
  stuck: CageCell[];
  lift: boolean;
  /** 9r: the middle wall's cells it could not place. */
  middleStuck: CageCell[];
}

/** A plan's work in steps (6g): a generator that yields after each step of the build it simulates. */
type Steps<T> = Generator<void, T, void>;

function drain<T>(steps: Steps<T>): T {
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}

function* simulateSteps(plan: CagePlan, lookup: CellLookup, approachFeet?: V3): Steps<Simulated> {
  const placed = new Set<string>();
  // Each cell's kind worked out once (6g; the rays ask it some 100 times a block).
  const kinds = new Map<string, CellKind>();
  const kindAt = (p: V3): CellKind | "placed" => {
    const k = key(p);
    if (placed.has(k)) return "placed";
    let kind = kinds.get(k);
    if (kind === undefined) {
      kind = kindOf(lookup(p.x, p.y, p.z));
      kinds.set(k, kind);
    }
    return kind;
  };
  const world: WorldNow = {
    full: (p) => placed.has(key(p)) || kindAt(p) === "full",
    open: (p) => !placed.has(key(p)) && fillable(kindAt(p) as CellKind),
    post: (p) => kindAt(p) === "fence"
  };
  const sight = cellSight(kindAt);
  const order: Step[] = [];
  let lift = false;
  let from: V3 | null = approachFeet ?? plan.stands[0] ?? null;
  // 9r: the middle wall last, after the room is closed and its slits (the skill's order: blazeCage.ts).
  const closingPlan: CagePlan = plan.split ? { ...plan, cells: plan.cells.filter((c) => c.role !== "middle") } : plan;
  const liftNow = (): void => {
    const cell = plan.cells.find((c) => c.role === "lift")!;
    const step = plan.cells.find((c) => c.role === "step");
    if (step) placed.add(key(step.pos));
    placed.add(key(cell.pos));
    lift = true;
    from = { ...cell.pos, y: cell.pos.y + 1 };
  };
  for (let guard = 0; guard < 400; guard++) {
    if (!lift && liftWanted(plan, world, sight)) {
      liftNow();
      continue;
    }
    const step = nextStep(closingPlan, world, sight, from);
    if (!step) {
      if (!lift && liftWanted(plan, world)) {
        liftNow();
        continue;
      }
      break;
    }
    placed.add(key(step.cell.pos));
    order.push(step);
    from = step.stand;
    yield;
  }
  // 5y: then the slits the caps left open (a fence dug and its cell filled where its cap cannot go in).
  const dug = new Set<string>();
  const sightDug = (cell: V3): SightTest => cellSight((p) => (key(p) === key(cell) ? "open" : kindAt(p)));
  for (let guard = 0; guard < 40; guard++) {
    const fix = nextSlitFix(plan, world, sight, sightDug, from, dug);
    if (!fix) break;
    if (fix.dig) dug.add(key(fix.cap.pos));
    placed.add(key(fix.step.cell.pos));
    order.push(fix.step);
    from = fix.step.stand;
    yield;
  }
  // 9r: then the middle wall, from inside the closed room.
  if (plan.split) {
    const middlePlan: CagePlan = { ...plan, cells: plan.cells.filter((c) => c.role === "middle") };
    for (let guard = 0; guard < 60; guard++) {
      const step = nextStep(middlePlan, world, sight, from);
      if (!step) break;
      placed.add(key(step.cell.pos));
      order.push(step);
      from = step.stand;
      yield;
    }
  }
  const stuck = plan.cells.filter((c) => closing(c) && !placed.has(key(c.pos)));
  const middleStuck = plan.cells.filter((c) => c.role === "middle" && !placed.has(key(c.pos)));
  return { order, stuck, lift, middleStuck };
}

/** The caps over the walls' top row's fences still open with their fence there (5y: a slit a fireball fits through). */
export function openSlits(plan: CagePlan, world: WorldNow): CageCell[] {
  return plan.cells.filter((c) => c.role === "cap" && world.open(c.pos) && !world.full(c.pos) && !!world.post?.(capFence(c)));
}

export interface CageChoice {
  plan: CagePlan;
  /** Every height weighed: the blocks it takes (the closing ones, its helpers) and the cells it could not close. */
  heights: Array<{ height: CageHeight; blocks: number; helpers: number; stuck: number }>;
  stuck: CageCell[];
  order: Step[];
  /**
   * 9r (asked with `split`): the middle wall's blocks in the plan, or why it has none. 13l: `wanted`, when only the blocks
   * keep it out: the blocks the room with its wall takes (the wall's then dug out of the room's rock roof once it is closed).
   */
  split?: { blocks: number; why?: string; wanted?: number };
}

/** The blocks a plan places when built as simulated: the closing cells, the rim and lift blocks it used. */
function blocksOf(plan: CagePlan, sim: { order: Step[]; lift: boolean }): { blocks: number; helpers: number } {
  const lifted = sim.lift ? 1 + (plan.cells.some((c) => c.role === "step") ? 1 : 0) : 0;
  const helpers = sim.order.filter((s) => !closing(s.cell)).length + lifted;
  return { blocks: sim.order.length + lifted, helpers };
}

/**
 * The room to build: the highest of `height` (the owner's 4 by default) and the lower ones down to 2
 * that the bot can close from inside (its build simulated) with at most `blocks` blocks; with none, the
 * one with the fewest cells left open. Each height's cost is in `heights`.
 */
export function chooseCage(lookup: CellLookup, spawner: V3, approach?: V3, options: ChooseOptions = {}): CageChoice {
  return drain(chooseSteps(lookup, spawner, approach, options));
}

/** The longest stretch `chooseCageAsync` holds the event loop for, by default (ms). */
export const PLAN_SLICE_MS = 40;

/**
 * chooseCage without holding the event loop (6g): the same steps, the loop given back (`pause`, a
 * macrotask by default) whenever a slice has run `sliceMs`, so the client keeps answering the server
 * (keepalives, physics) while the cage is planned. On a world that does not change meanwhile it is
 * chooseCage's own answer; the cells are each read once, when first asked.
 */
export async function chooseCageAsync(
  lookup: CellLookup,
  spawner: V3,
  approach?: V3,
  options: ChooseOptions & { sliceMs?: number; pause?: () => Promise<void>; onSlice?: (ms: number) => void } = {}
): Promise<CageChoice> {
  const sliceMs = options.sliceMs ?? PLAN_SLICE_MS;
  const pause = options.pause ?? ((): Promise<void> => new Promise((resolve) => setImmediate(resolve)));
  const steps = chooseSteps(lookup, spawner, approach, options);
  let sliceStart = Date.now();
  for (;;) {
    const r = steps.next();
    if (r.done) {
      options.onSlice?.(Date.now() - sliceStart);
      return r.value;
    }
    if (Date.now() - sliceStart >= sliceMs) {
      options.onSlice?.(Date.now() - sliceStart);
      await pause();
      sliceStart = Date.now();
    }
  }
}

/**
 * What chooseCage weighs: the height to aim at, the blocks there are (the emergency's kept back); `split` (9r): the middle
 * wall added to the room chosen (its height chosen without it: the wall is not what closes the room), when it can be placed
 * from inside with the rest and the blocks reach.
 */
export interface ChooseOptions {
  height?: CageHeight;
  blocks?: number;
  split?: boolean;
}

function* chooseSteps(lookupRaw: CellLookup, spawner: V3, approach?: V3, options: ChooseOptions = {}): Steps<CageChoice> {
  const lookup = memoLookup(lookupRaw);
  const top = options.height ?? DEFAULT_HEIGHT;
  const tries: Array<{ plan: CagePlan; order: Step[]; stuck: CageCell[]; lift: boolean; blocks: number; helpers: number }> = [];
  for (const h of ([5, 4, 3, 2] as CageHeight[]).filter((x) => x <= top)) {
    const plan = planFor(lookup, spawner, h, approach);
    yield;
    const sim = yield* simulateSteps(plan, lookup);
    tries.push({ plan, ...sim, ...blocksOf(plan, sim) });
  }
  const heights = tries.map((t) => ({ height: t.plan.height, blocks: t.blocks, helpers: t.helpers, stuck: t.stuck.length }));
  const fits = tries.find((t) => t.stuck.length === 0 && (options.blocks === undefined || t.blocks <= options.blocks));
  const chosen = fits ?? [...tries].sort((a, b) => a.stuck.length - b.stuck.length || a.blocks - b.blocks)[0];
  const plain: CageChoice = { plan: chosen.plan, stuck: chosen.stuck, order: chosen.order, heights };
  if (!options.split) return plain;
  // 9r: the same room with its middle wall, built as simulated: kept when every cell of it goes in, nothing that closes the
  // room is left open by it, and the blocks reach (the room's and the wall's).
  const plan = planFor(lookup, spawner, chosen.plan.height, approach, { split: true });
  if (!plan.split) return { ...plain, split: { blocks: 0, why: "no opening on the floor beside the spawner with a stand on each side" } };
  yield;
  const sim = yield* simulateSteps(plan, lookup);
  const { blocks } = blocksOf(plan, sim);
  const middle = sim.order.filter((s) => s.cell.role === "middle").length;
  if (sim.middleStuck.length) return { ...plain, split: { blocks: 0, why: `${sim.middleStuck.length} of its cells not placeable from inside` } };
  if (sim.stuck.length > chosen.stuck.length) return { ...plain, split: { blocks: 0, why: `it would leave ${sim.stuck.length - chosen.stuck.length} cells of the room open` } };
  // 13l: a wall standing whole (none of its cells left to place) is never left out for the blocks: the room alone was over
  // them (a call into its own split cage planned from one half: the other half's shell unseen), and the cage then dug its whole
  // wall out as blocks of its own in the room's air (clearRoom; the drill's third call).
  if (options.blocks !== undefined && blocks > options.blocks && middle > 0) return { ...plain, split: { blocks: 0, why: `${blocks} blocks with it, ${options.blocks} to spare`, wanted: blocks } };
  return { plan, stuck: sim.stuck, order: sim.order, heights, split: { blocks: middle } };
}

/** Whether the room is closed: no way of open cells (faces shared) from its air out of the box 3 beyond it. */
export function roomClosed(interior: Box, closedAt: (p: V3) => boolean): { closed: boolean; leak?: V3 } {
  const lim: Box = { x0: interior.x0 - 3, x1: interior.x1 + 3, y0: interior.y0 - 3, y1: interior.y1 + 3, z0: interior.z0 - 3, z1: interior.z1 + 3 };
  const seen = new Set<string>();
  const queue: V3[] = [];
  for (let x = interior.x0; x <= interior.x1; x++) for (let y = interior.y0; y <= interior.y1; y++) for (let z = interior.z0; z <= interior.z1; z++) {
    const p = { x, y, z };
    if (!closedAt(p)) {
      queue.push(p);
      seen.add(key(p));
    }
  }
  while (queue.length) {
    const p = queue.shift()!;
    if (!inBox(p, lim)) return { closed: false, leak: p };
    for (const d of SIX) {
      const q = add(p, d);
      if (seen.has(key(q)) || closedAt(q)) continue;
      seen.add(key(q));
      queue.push(q);
    }
  }
  return { closed: true };
}

/**
 * The emergency walls in the room (the owner's: wall in and heal only when it gets really critical):
 * the open cells round a stand at the feet's and the head's level (and over the head in a room 3
 * high), for the stand inside with the fewest; the spawner's side last in the tie. Each is placed
 * from the stand itself (the floor's or the block below's top, the room's roof underside). `only` (9r): the stands it
 * may take (the bot's own half of a split room).
 */
export function emergencyWalls(plan: CagePlan, world: WorldNow, at?: V3, only?: (stand: V3) => boolean): { stand: V3; cells: V3[] } | null {
  const candidates = at ? [at] : plan.stands.filter((s) => s.y === plan.interior.y0 && (!only || only(s)));
  let bestStand: { stand: V3; cells: V3[] } | null = null;
  for (const stand of candidates) {
    if (!world.open(stand) || !world.open({ ...stand, y: stand.y + 1 })) continue;
    const cells: V3[] = [];
    for (const dy of [0, 1]) {
      for (const d of [SIX[0], SIX[1], SIX[4], SIX[5]]) {
        const p = { x: stand.x + d.x, y: stand.y + dy, z: stand.z + d.z };
        if (!world.full(p) && world.open(p)) cells.push(p);
      }
    }
    if (plan.height >= 3) {
      const over = { ...stand, y: stand.y + 2 };
      if (!world.full(over) && world.open(over)) cells.push(over);
    }
    // Any solid but not full (a fence beside, the spawner is full) counts as a wall.
    if (!bestStand || cells.length < bestStand.cells.length) bestStand = { stand, cells };
  }
  return bestStand;
}

/** 9r: how far a walk in the room is: straight, or through the middle wall's opening when the two are on its two sides. */
export function walkInRoom(from: { x: number; z: number }, to: { x: number; z: number }, split?: CageSplit): number {
  const a = split ? sideOf(split, from) : 0;
  const b = split ? sideOf(split, to) : 0;
  if (!split || a === 0 || b === 0 || a === b) return Math.hypot(to.x - from.x, to.z - from.z);
  const o = { x: split.opening.x + 0.5, z: split.opening.z + 0.5 };
  return Math.hypot(o.x - from.x, o.z - from.z) + Math.hypot(to.x - o.x, to.z - o.z);
}

/** 8x: a way out of the cage on foot: the stand inside a wall, the wall's cells at the feet's and the head's level, the cell outside. */
export interface CageExit {
  inner: V3;
  feet: V3;
  head: V3;
  out: V3;
  /** The wall's cells to dig (0 to 2). */
  digs: number;
}

/** 8x: the most the way out of the cage drops past its wall (a raised spawner platform; a fall of 3 does not hurt). */
export const EXIT_DROP = 3;

/**
 * 8x, the owner's word (2026-11-23): at the stop for food the bot leaves the cage, gets food and comes back. The way
 * out: a wall's column on the floor's level between a stand inside (a full or partial floor under it, its feet and head
 * open) and a cell outside it with the same, on the floor's level or down to EXIT_DROP below it with open air above it
 * up to the floor's level (a raised spawner platform: the arena's far spawner has no floor outside at its own level); no
 * liquid, no fire (`kindAt` gives fire as partial), its two wall cells nothing worse than blocks to dig (no liquid,
 * nothing not known); the fewest to dig, then a column with a block under it (the way back in closes it again from
 * inside, bottom up: the server test's column over the platform's edge could not be), then the least drop, then the
 * stand nearest `from`; `only`: from that stand
 * alone (walled in there at an emergency's end). Null when none. Pure.
 */
export function cageExit(interior: Box, kindAt: (p: V3) => CellKind, from: V3, only?: V3, split?: CageSplit): CageExit | null {
  return cageExits(interior, kindAt, from, only, split)[0] ?? null;
}

/**
 * 8x: every way out (cageExit's), the best first: the next when a stand is walled off (blocks of its own in the room). With
 * the middle wall (9r) a stand in the other half is as far as the walk through the opening (the bot's own half first among
 * the columns as good). Pure.
 */
export function cageExits(interior: Box, kindAt: (p: V3) => CellKind, from: V3, only?: V3, split?: CageSplit): CageExit[] {
  const y = interior.y0;
  const sides: Array<{ inner: V3; feet: V3; out: V3 }> = [];
  for (let z = interior.z0; z <= interior.z1; z++) {
    sides.push({ inner: { x: interior.x1, y, z }, feet: { x: interior.x1 + 1, y, z }, out: { x: interior.x1 + 2, y, z } });
    sides.push({ inner: { x: interior.x0, y, z }, feet: { x: interior.x0 - 1, y, z }, out: { x: interior.x0 - 2, y, z } });
  }
  for (let x = interior.x0; x <= interior.x1; x++) {
    sides.push({ inner: { x, y, z: interior.z1 }, feet: { x, y, z: interior.z1 + 1 }, out: { x, y, z: interior.z1 + 2 } });
    sides.push({ inner: { x, y, z: interior.z0 }, feet: { x, y, z: interior.z0 - 1 }, out: { x, y, z: interior.z0 - 2 } });
  }
  const up = (p: V3): V3 => ({ x: p.x, y: p.y + 1, z: p.z });
  const down = (p: V3): V3 => ({ x: p.x, y: p.y - 1, z: p.z });
  const open = (p: V3): boolean => kindAt(p) === "open";
  const floor = (p: V3): boolean => kindAt(down(p)) === "full" || kindAt(down(p)) === "partial";
  const found: Array<{ exit: CageExit; score: number }> = [];
  for (const s of sides) {
    if (only && (s.inner.x !== only.x || s.inner.y !== only.y || s.inner.z !== only.z)) continue;
    if (!open(s.inner) || !open(up(s.inner)) || !floor(s.inner)) continue;
    // The cell outside: on the floor's level, else the first floor below within EXIT_DROP, the air above it open.
    let out: V3 | null = null;
    let drop = 0;
    for (let d = 0; d <= EXIT_DROP; d++) {
      const c = { x: s.out.x, y: s.out.y - d, z: s.out.z };
      if (!open(c)) break;
      if (d === 0 && !open(up(c))) break;
      if (floor(c)) {
        out = c;
        drop = d;
        break;
      }
    }
    if (!out) continue;
    const wall = [s.feet, up(s.feet)];
    if (wall.some((w) => kindAt(w) === "liquid" || kindAt(w) === "unknown")) continue;
    const digs = wall.filter((w) => !open(w)).length;
    const score = digs * 100 + (floor(s.feet) ? 0 : 50) + drop * 10 + walkInRoom(from, s.inner, split);
    found.push({ exit: { inner: s.inner, feet: s.feet, head: up(s.feet), out, digs }, score });
  }
  return found.sort((a, b) => a.score - b.score).map((f) => f.exit);
}

// Round mode3 (docs/phases/mode3.md), the pure half of the deep dark's sand trap (sandTrap.ts acts): where the body stands
// and which blocks it sets, in which order, round a warden that comes out of the ground, and what it does once the warden
// is buried. The owner, 2026-12-20 (translated): the kill of a warden "by sand".
//
// What the round measured in the arena (sandTrapMode3.itest.ts; a warden of the game's own, called by a shrieker's fourth
// warning, easy), and what the plan is made of:
//  - It comes out in the middle of a cell and stands in it for 11.1 s (6.8 s coming out, 4.3 s its first sniff); then it
//    walks. While it comes out it hears nothing (two landings 5 blocks off, two sand set over its head: anger 0); from then
//    on a landing or a sand set by a player's hand is +34 anger each, and so is each of its sniffs (one every 9.5 s) with
//    the player within about 5 blocks; at 12 blocks a sniff gave none. Its anger falls by 1 a second; at 80 it roars and
//    attacks, and where it cannot get at the player it booms, first 16 s after its roar began and then every 5 s.
//  - A ring of wool 2 high on the four sides of its cell keeps it in (wool set makes no sound). Sand alone does not: with
//    three sand in its cells and no ring it walked out when its sniff was over.
//  - Three sand set over its head fall into its three cells; from then it loses 2 health a second and is dead 250 s
//    later, its sculk catalyst lying 4 blocks from the cell. With nobody about (the bot in creative mode) it went back
//    into the ground 67 s after the sand; with the bot in survival mode, still, 12 blocks off and 20.5 blocks off, it
//    stayed until it was dead and its anger stayed 0.
// So the order is the ring first (its deadline is the hard one: 8 blocks from three stands, the sides the body walked
// through closed behind it), then the sand from the top of one side with a second side raised to 4 as the face to set it
// against (no jump-and-place tower, no leaning out). The sand is heard (it comes after the 6.8 s), so the warden roars:
// the body goes out of its boom's reach at once and stands still there, where the warden still knows of a player and
// stays, until it is dead.
//
// Round mode5 (docs/phases/mode5.md): the shrieker as a side of the ring. The round's case, the second wave's run at the
// second city: the warden came out in the cell beside the shrieker it was called with, the ring's fourth cell was the
// shrieker's own, and the plan refused it as "something that is no full block" (the bot dead 110 s later). A sculk
// shrieker is half a block high: with one block of wool over it the side is shut (measured in the arena, the server test's
// `ringShrieker`: the warden stayed in). So a side whose lower cell holds a shrieker is closed by the wool over it alone,
// set on the shrieker's top; it is no side the body walks through. Knob trapPlanKnobs.shriekerSide (off: the line).
//
// Round mode6 (docs/phases/mode6.md): where a called warden comes out, and the ground readied for the trap. The owner,
// after mode5's second wave (at one city three wardens in a row came out where the trap had no room, at another the one
// shrieker reached had none): the ground round the shrieker is made such that the trap works, with helper blocks where
// they are needed. What the round measured in the arena (sandTrapMode6.itest.ts), the rule as the 1.21.11 game has it:
//  - A shrieker that calls tries 20 columns at random within 5 blocks of it along x and z (the shrieker's own among
//    them); in each the place is the highest cell from 6 above the shrieker to 6 below it that nothing a body collides
//    with fills and that has a block with a full top face under it, and the warden comes out there when its body (0.9
//    wide, 2.9 high) has room and no water. Where it has none, that column gives no warden, the lower cells of it no
//    more than the others. A call that finds no place calls none, and the next shriek (10 s on, the warnings staying at
//    4) tries again.
//  - A carpet is no such place and makes the cell over it none: with a carpet on every cell of the floor within 5 but
//    one, three wardens came out in that one, and with a carpet on all of it and a pillar 4 high, three on the pillar's
//    top. With one place left a call brought a warden 6 times in 30 (each try 1 column in 121).
// So the count is one place a column (trapRoom; before, every cell with room on any level counted, two in a column under a
// ledge, and the game takes the ledge's), and the ground is readied: a carpet on every place where the trap does not fit
// that the body reaches (sandTrap.ts readyGround). A carpet is a cell of its own kind for the plan: a body stands on it,
// as the lower cell of a ring's side it is shut by the wool set on it, as the shrieker is (measured: `ringCarpet`), and
// higher in a side, on a block, it is taken up and the wool set in its cell.
// Knobs trapPlanKnobs.byColumn and trapPlanKnobs.carpets (MODE6=off: the line).
import { BOOM_CLEAR } from "./deepDark";

export type Cell = { x: number; y: number; z: number };
/**
 * A cell as the plan reads it: nothing in the way of a block or a body, a full block, a sculk shrieker (mode5: half a block
 * high, a side of the ring with wool over it), a carpet (mode6: stood on, and a side of the ring with wool over it), or
 * anything else (a low block, a liquid, not loaded).
 */
export type CellKind = "free" | "full" | "other" | "shrieker" | "carpet";
const MODE6 = (process.env.MODE6 ?? "on").trim().toLowerCase() !== "off";
/**
 * mode5's knob: a sculk shrieker in the ring's lower cell is a side with the wool over it. Off: the line (no trap there).
 * mode6's: `byColumn`, the places a warden comes out counted as the game takes them, one a column (off: every cell with
 * room on any level); `carpets`, a carpet stood on and a side of the ring with the wool over it (off: no trap where one
 * lies).
 */
export const trapPlanKnobs = { shriekerSide: (process.env.MODE5 ?? "on").trim().toLowerCase() !== "off", byColumn: MODE6, carpets: MODE6 };
export type KindAt = (c: Cell) => CellKind;
/** Whether a cell is a low one the ring's side is shut over with one wool (the shrieker, mode5; a carpet, mode6). */
const lowSide = (kind: CellKind): boolean => (kind === "shrieker" && trapPlanKnobs.shriekerSide) || (kind === "carpet" && trapPlanKnobs.carpets);

/** The ring's height, the raised side's, and what the trap takes. */
export const RING_HIGH = 2;
export const RAISED_HIGH = 4;
export const SAND_COUNT = 3;
/** Wool for the whole trap: the ring's 8, the step under the feet, the raised side's 2. Asked for with a spare. */
export const WOOL_USED = 4 * RING_HIGH + 1 + (RAISED_HIGH - RING_HIGH);
export const WOOL_ASKED = WOOL_USED + 1;
export const SAND_ASKED = SAND_COUNT + 1;
/** The falling blocks a trap is filled with. */
export const SAND_ITEMS: readonly string[] = ["sand", "red_sand", "gravel"];
/** From the warden's appearance: it stands in its cell this long (measured 11.1 s), and the ring must be closed sooner. */
export const STANDS_MS = 11_100;
export const RING_BY_MS = 10_300;
/** How far from its cell it may be read while it still counts as in it (it stands in the cell's middle). */
export const IN_CELL = 0.75;
/**
 * Where the body holds it, across from the cell: out of its boom's reach with a little more, and no further than a still
 * player kept it there in the measure (20.5).
 */
export const HOLD_FROM = BOOM_CLEAR + 1.5;
export const HOLD_TO = 20.5;
/** Buried, it is dead after 250 s; the hold gives up after this. */
export const HOLD_MS = 330_000;
/** How far from the shrieker a warden comes out at the most that the body still goes to. */
export const REACH_OF_TRAP = 8;

export interface TrapStep {
  /** Where the body stands (its feet's cell). */
  stand: Cell;
  /** The cells it sets from there, in order (bottom first). */
  set: Cell[];
}

export interface TrapPlan {
  /** The warden's cell (its feet). */
  cell: Cell;
  /** The ring: three stands, the first reached by a walk, each next one through the side cell between them. */
  steps: TrapStep[];
  /** After the ring: a block under the feet at the last stand, then onto the top of a side beside it. */
  perch: Cell;
  /** The other side beside the last stand, raised to RAISED_HIGH from the perch. */
  raise: Cell[];
  /** Where the sand is set (over the warden's head), and the block whose side it is set against. */
  sandAt: Cell;
  against: Cell;
  /** Blocks of wool the plan sets (cells already full are left out). */
  wool: number;
  /** mode6: a carpet at the last stand, taken up before the block under the feet is set there (its cell has to be free). */
  uncarpet: Cell | null;
}

const at = (c: Cell, dx: number, dy: number, dz: number): Cell => ({ x: c.x + dx, y: c.y + dy, z: c.z + dz });

/** The eight ways to lay the plan round a cell: four turns, each mirrored. `[dx, dz]` of the base to the world's. */
function turn(k: number, mirrored: boolean): (dx: number, dz: number) => [number, number] {
  return (dx, dz) => {
    let [x, z] = [dx, mirrored ? -dz : dz];
    for (let i = 0; i < k; i++) [x, z] = [-z, x];
    return [x, z];
  };
}

/**
 * The plan for one way round, or why it does not fit. Base (before the turn): the body comes to the corner (-1,-1) and
 * sets the side (0,-1); walks through the side (-1,0) to the corner (-1,1) and sets the side it came through; walks
 * through the side (0,1) to the corner (1,1) and sets that side and the last, (1,0). There it sets a block under its feet,
 * steps onto the top of the side (0,1), raises the side (1,0) to 4 and sets the sand over the cell against it.
 */
function planOne(cell: Cell, kindAt: KindAt, t: (dx: number, dz: number) => [number, number]): TrapPlan | { why: string } {
  const c = (dx: number, dy: number, dz: number): Cell => {
    const [x, z] = t(dx, dz);
    return at(cell, x, dy, z);
  };
  const name = (p: Cell): string => `(${p.x}, ${p.y}, ${p.z})`;
  // A place to stand: a full block under it, room for the body (mode6: a carpet is stood on).
  const stands = (p: Cell): string | null => {
    if (kindAt(at(p, 0, -1, 0)) !== "full") return `no full block to stand on under ${name(p)}`;
    const feet = kindAt(p);
    if ((feet !== "free" && !(feet === "carpet" && trapPlanKnobs.carpets)) || kindAt(at(p, 0, 1, 0)) !== "free") return `no room to stand at ${name(p)}`;
    return null;
  };
  // A side of the ring: its cells to set, bottom first; a cell already full is left as it is.
  const side = (dx: number, dz: number, high: number): Cell[] | { why: string } => {
    const cells: Cell[] = [];
    for (let dy = 0; dy < high; dy++) {
      const p = c(dx, dy, dz);
      const kind = kindAt(p);
      // mode5: a shrieker in the side's lower cell stays; the wool over it shuts the side. mode6: a carpet the same.
      if (dy === 0 && lowSide(kind)) continue;
      // mode6: a carpet higher in a side, on a block (the top of a step the readying laid it on): taken up, the wool set
      // in its cell (sandTrap.ts buildTrap).
      if (kind === "carpet" && trapPlanKnobs.carpets && dy >= 1 && kindAt(at(p, 0, -1, 0)) === "full") {
        cells.push(p);
        continue;
      }
      if (kind === "other" || kind === "shrieker" || kind === "carpet") return { why: `something that is no full block stands in the ring's cell ${name(p)}` };
      if (kind === "full") continue;
      // mode5: over a shrieker the wool is set on the shrieker's top (mode6: on a carpet's).
      if (dy === 1 && lowSide(kindAt(at(p, 0, -1, 0)))) {
        cells.push(p);
        continue;
      }
      // What it is set on: the floor or the block below, full (set by the plan or there).
      if (dy === 0 && kindAt(at(p, 0, -1, 0)) !== "full") return { why: `no full block under the ring's cell ${name(p)}` };
      cells.push(p);
    }
    return cells;
  };
  for (const corner of [c(-1, 0, -1), c(-1, 0, 1), c(1, 0, 1)]) {
    const why = stands(corner);
    if (why) return { why };
  }
  // The two sides the body walks through are open and have a floor.
  for (const through of [c(-1, 0, 0), c(0, 0, 1)]) {
    const why = stands(through);
    if (why) return { why: `${why} (a side the walk goes through)` };
  }
  const first = side(0, -1, RING_HIGH);
  const second = side(-1, 0, RING_HIGH);
  const third = side(0, 1, RING_HIGH);
  const fourth = side(1, 0, RING_HIGH);
  const raised = side(1, 0, RAISED_HIGH);
  for (const s of [first, second, third, fourth, raised]) if ("why" in s) return s;
  // Room over the last corner (the step under the feet, the jump onto the side), over the perch, and for the sand.
  const last = c(1, 0, 1);
  const perch = c(0, RING_HIGH, 1);
  for (const p of [at(last, 0, 2, 0), at(last, 0, 3, 0), perch, at(perch, 0, 1, 0)]) {
    if (kindAt(p) !== "free") return { why: `no room over the trap at ${name(p)}` };
  }
  const sandAt = c(0, RAISED_HIGH - 1, 0);
  if (kindAt(sandAt) !== "free") return { why: `no room for the sand over the cell at ${name(sandAt)}` };
  const ringOf = (cells: Cell[] | { why: string }): Cell[] => cells as Cell[];
  const raise = ringOf(raised).filter((p) => p.y >= cell.y + RING_HIGH);
  const steps: TrapStep[] = [
    { stand: c(-1, 0, -1), set: ringOf(first) },
    { stand: c(-1, 0, 1), set: ringOf(second) },
    { stand: last, set: [...ringOf(third), ...ringOf(fourth)] }
  ];
  return {
    cell,
    steps,
    perch,
    raise,
    sandAt,
    against: c(1, RAISED_HIGH - 1, 0),
    wool: steps.reduce((n, s) => n + s.set.length, 0) + 1 + raise.length,
    uncarpet: kindAt(last) === "carpet" ? last : null
  };
}

/**
 * The trap round the warden's `cell` for a body at `from`: of the eight ways round that fit, the one whose first stand is
 * nearest. Why none fits otherwise (the first way's reason).
 */
export function planTrap(cell: Cell, from: { x: number; z: number }, kindAt: KindAt): TrapPlan | { why: string } {
  let best: { plan: TrapPlan; off: number } | null = null;
  let why = "";
  for (const mirrored of [false, true]) {
    for (let k = 0; k < 4; k++) {
      const plan = planOne(cell, kindAt, turn(k, mirrored));
      if ("why" in plan) {
        why ||= plan.why;
        continue;
      }
      const stand = plan.steps[0].stand;
      const off = Math.hypot(stand.x + 0.5 - from.x, stand.z + 0.5 - from.z);
      if (!best || off < best.off - 1e-6) best = { plan, off };
    }
  }
  return best ? best.plan : { why: why || "no way round the cell fits" };
}

/** A called warden came out this far from its shrieker at the most, along x and z (the arena's measures: 4.5). */
export const COMES_OUT_WITHIN = 5;
/**
 * And this far above or below it. The arena's floor was level and said nothing of it; in the tests' city the first warden
 * the skill called came out 5 blocks beside its shrieker and 6 above it, on a ledge (docs/phases/mode3.md).
 */
export const COMES_OUT_HIGH = 6;
/** The trap is built from the shrieker's own floor: a place more than this far above or below it is out of the body's reach in the time there is. */
export const TRAP_LEVELS = 1;
/** A warden is 2.9 high: where it comes out three cells are free over a full block. */
export const WARDEN_CELLS_HIGH = 3;
/**
 * The trap is tried only at a shrieker where it has room at this share of the places a warden can come out, unless the
 * caller says otherwise (mc.buryWarden's `anyRoom`). A city's floor is carpets, slabs, walls and sensors, and its
 * walls and ledges are places of their own: counted on the shrieker's level and one off it alone, the six shriekers the
 * round's first run in the tests' city came to gave 58, 31, 25, 17, 11 and 8 in a hundred.
 */
export const ROOM_SHARE = 0.5;

/** mode6: what the game reads of a cell for a called warden's place. */
export interface SpawnCell {
  /** Nothing in it that a body collides with (air, a sculk vein, a plant, water). */
  open: boolean;
  /** Its top is a full face to stand on (a full block, a top slab). */
  topFull: boolean;
  /** Water or lava in it, a waterlogged block too. */
  wet: boolean;
  /** The lowest point of what a body collides with in it, 0 to 1 (1: nothing). */
  low: number;
}
export type SpawnAt = (c: Cell) => SpawnCell;
/** A called warden's height: the third cell of its place must be free to this height. */
export const WARDEN_HIGH = 2.9;
/** The columns a call tries (11 by 11) and how many it tries; each try one column at random (mode6, measured). */
export const SPAWN_COLUMNS = (2 * 5 + 1) ** 2;
export const SPAWN_TRIES = 20;

/** The spawn reading of a plan's kind, for a ground known by kinds alone (the unit tests; pure). */
export function spawnOfKind(kind: CellKind): SpawnCell {
  if (kind === "free") return { open: true, topFull: false, wet: false, low: 1 };
  return { open: false, topFull: kind === "full", wet: false, low: 0 };
}

/**
 * The place a warden called by `shrieker` comes out at in the column `dx`, `dz` from it, or null when that column gives
 * none (pure; mode6, the game's rule in the header): the highest cell from COMES_OUT_HIGH above the shrieker to as far
 * below it that is open over a full top, and that only where the warden's body has room there and no water.
 */
export function spawnCellOf(shrieker: Cell, dx: number, dz: number, read: SpawnAt): Cell | null {
  for (let dy = COMES_OUT_HIGH; dy >= -COMES_OUT_HIGH; dy--) {
    const c = at(shrieker, dx, dy, dz);
    const here = read(c);
    if (!here.open || !read(at(c, 0, -1, 0)).topFull) continue;
    const second = read(at(c, 0, 1, 0));
    const third = read(at(c, 0, 2, 0));
    return !here.wet && second.open && !second.wet && !third.wet && third.low >= WARDEN_HIGH - 2 ? c : null;
  }
  return null;
}

/** A place a called warden comes out at, and whether the trap fits there (why not, in the planner's words). */
export interface SpawnPlace {
  cell: Cell;
  fits: boolean;
  why: string | null;
}

/** Whether the trap fits at a place a warden comes out at (pure): its level, then the planner. */
function fitAt(shrieker: Cell, cell: Cell, kindAt: KindAt): string | null {
  const dy = cell.y - shrieker.y;
  if (Math.abs(dy) > TRAP_LEVELS) return dy > 0 ? "a floor or ledge above the shrieker's" : "a floor below the shrieker's";
  const plan = planTrap(cell, { x: shrieker.x + 0.5, z: shrieker.z + 0.5 }, kindAt);
  return "why" in plan ? plan.why : null;
}

/** mode6: the places a warden called by `shrieker` comes out at, one a column that gives one (pure). */
export function spawnPlaces(shrieker: Cell, kindAt: KindAt, read: SpawnAt = (c) => spawnOfKind(kindAt(c))): SpawnPlace[] {
  const places: SpawnPlace[] = [];
  for (let dx = -COMES_OUT_WITHIN; dx <= COMES_OUT_WITHIN; dx++) {
    for (let dz = -COMES_OUT_WITHIN; dz <= COMES_OUT_WITHIN; dz++) {
      const cell = spawnCellOf(shrieker, dx, dz, read);
      if (!cell) continue;
      const why = fitAt(shrieker, cell, kindAt);
      places.push({ cell, fits: why === null, why });
    }
  }
  return places;
}

/** mode6: the chance that one call (one shriek at warning 4) brings a warden, with `places` columns that give one (pure). */
export function perShriek(places: number): number {
  return 1 - (1 - Math.min(places, SPAWN_COLUMNS) / SPAWN_COLUMNS) ** SPAWN_TRIES;
}

/** mode6: the shrieks after the fourth warning a call waits for, for a warden to have come in 9 of 10 calls (pure). */
export function shrieksAsked(places: number, most = 12): number {
  const p = perShriek(places);
  if (p <= 0) return most;
  if (p >= 1) return 1;
  return Math.min(most, Math.max(1, Math.ceil(Math.log(0.1) / Math.log(1 - p))));
}

/**
 * The room the ground round a shrieker gives the trap (pure): of the places a warden can come out at, how many the trap
 * fits round: those on the shrieker's level or TRAP_LEVELS off it with room for the ring. mode6 (trapPlanKnobs.byColumn):
 * the places as the game takes them, one a column (spawnPlaces). The line: every cell within COMES_OUT_WITHIN of the
 * shrieker along x and z and COMES_OUT_HIGH above and below it with a full block under three free cells, the shrieker's
 * own column none.
 */
export function trapRoom(shrieker: Cell, kindAt: KindAt, read?: SpawnAt): { fits: number; of: number; whys: Record<string, number> } {
  let fits = 0;
  let of = 0;
  // Why the trap fits at a place not: the planner's words without their cell, counted.
  const whys: Record<string, number> = {};
  const count = (why: string): void => {
    const key = why.replace(/ ?\(-?\d+, -?\d+, -?\d+\)/g, "").trim();
    whys[key] = (whys[key] ?? 0) + 1;
  };
  if (trapPlanKnobs.byColumn) {
    for (const place of spawnPlaces(shrieker, kindAt, read)) {
      of++;
      if (place.fits) fits++;
      else count(place.why ?? "");
    }
    return { fits, of, whys };
  }
  for (let dy = -COMES_OUT_HIGH; dy <= COMES_OUT_HIGH; dy++) {
    for (let dx = -COMES_OUT_WITHIN; dx <= COMES_OUT_WITHIN; dx++) {
      for (let dz = -COMES_OUT_WITHIN; dz <= COMES_OUT_WITHIN; dz++) {
        if (dx === 0 && dz === 0) continue;
        const cell = { x: shrieker.x + dx, y: shrieker.y + dy, z: shrieker.z + dz };
        if (kindAt({ x: cell.x, y: cell.y - 1, z: cell.z }) !== "full") continue;
        let free = true;
        for (let h = 0; h < WARDEN_CELLS_HIGH && free; h++) free = kindAt({ x: cell.x, y: cell.y + h, z: cell.z }) === "free";
        if (!free) continue;
        of++;
        if (Math.abs(dy) > TRAP_LEVELS) {
          count(dy > 0 ? "a floor or ledge above the shrieker's" : "a floor below the shrieker's");
          continue;
        }
        const plan = planTrap(cell, { x: shrieker.x + 0.5, z: shrieker.z + 0.5 }, kindAt);
        if ("why" in plan) count(plan.why);
        else fits++;
      }
    }
  }
  return { fits, of, whys };
}

/**
 * mode6: the places the body readies from the shrieker's floor: those this far above it at the most (the body's eyes,
 * crouched, see the top of the block under such a place) and as far below as a pit the body looks into.
 */
export const READY_ABOVE = TRAP_LEVELS;
export const READY_BELOW = TRAP_LEVELS + 1;

/** Whether a place a warden comes out at is one the body readies (pure): no fit, and on the levels it reaches. */
export function readies(shrieker: Cell, place: SpawnPlace): boolean {
  const dy = place.cell.y - shrieker.y;
  return !place.fits && dy <= READY_ABOVE && dy >= -READY_BELOW;
}

/**
 * mode6: the ground readied, as far as the plan sees it (pure): a carpet on each place where the trap does not fit that
 * the body readies, then the places counted again (a carpet's column can give a place further down), until none is
 * left to carpet. The carpets in the order they were found, and the room after them.
 */
export function readyPlan(
  shrieker: Cell,
  kindAt: KindAt,
  read?: SpawnAt,
  /** Which places the body readies (the acting half: those a stand it reaches sees); by default the levels it reaches. */
  can: (place: SpawnPlace) => boolean = (p) => readies(shrieker, p),
  rounds = 6
): { carpets: Cell[]; room: { fits: number; of: number; whys: Record<string, number> } } {
  const laid = new Map<string, Cell>();
  const key = (c: Cell): string => `${c.x},${c.y},${c.z}`;
  const kinds: KindAt = (c) => (laid.has(key(c)) ? "carpet" : kindAt(c));
  const carpet: SpawnCell = { open: false, topFull: false, wet: false, low: 0 };
  const reads: SpawnAt = (c) => (laid.has(key(c)) ? carpet : read ? read(c) : spawnOfKind(kindAt(c)));
  for (let i = 0; i < rounds; i++) {
    const more = spawnPlaces(shrieker, kinds, reads).filter((p) => !p.fits && !laid.has(key(p.cell)) && can(p));
    if (more.length === 0) break;
    for (const p of more) laid.set(key(p.cell), p.cell);
  }
  return { carpets: [...laid.values()], room: trapRoom(shrieker, kinds, reads) };
}

/** What the trap needs of what is carried: null when it is there, else the words for the model. */
export function trapNeeds(carried: Readonly<Record<string, number>>): string | null {
  const wool = Object.entries(carried).reduce((n, [name, count]) => n + (name.endsWith("_wool") ? count : 0), 0);
  const sand = SAND_ITEMS.reduce((n, name) => n + (carried[name] ?? 0), 0);
  const short: string[] = [];
  if (wool < WOOL_ASKED) short.push(`${WOOL_ASKED} wool of any colour (${wool} carried)`);
  if (sand < SAND_ASKED) short.push(`${SAND_ASKED} sand, red sand or gravel (${sand} carried)`);
  return short.length ? `the sand trap needs ${short.join(" and ")}: wool is set without a sound and holds the warden in its cell, the sand buries it` : null;
}

/** The wool to set: the colour most of is carried. */
export function woolOf(carried: Readonly<Record<string, number>>): string | null {
  let best: string | null = null;
  for (const [name, count] of Object.entries(carried)) if (name.endsWith("_wool") && count > 0 && (!best || count > (carried[best] ?? 0))) best = name;
  return best;
}

/** The sand to set: the first of SAND_ITEMS carried. */
export function sandOf(carried: Readonly<Record<string, number>>): string | null {
  return SAND_ITEMS.find((name) => (carried[name] ?? 0) > 0) ?? null;
}

/**
 * What the body does while the warden is buried (pure), by its distance across from the cell: "retreat" while it is in
 * the boom's reach (nearer than HOLD_FROM), "nearer" when it is further than a still player held the warden (HOLD_TO and
 * a little), else "hold": still, until the warden is dead. "gone" when its entity is.
 */
export function buriedMove(wardenThere: boolean, across: number): "gone" | "retreat" | "nearer" | "hold" {
  if (!wardenThere) return "gone";
  if (across < HOLD_FROM) return "retreat";
  if (across > HOLD_TO + 1.5) return "nearer";
  return "hold";
}

/**
 * The cell to hold from, of the cells the body can walk to (`steps` from its feet; pure): the nearest by the way whose
 * distance across from the trap is within HOLD_FROM and HOLD_TO; none such: the nearest at HOLD_FROM or more; none such:
 * the farthest. Null with no cell.
 */
/**
 * The reach of a player's pickup: its box (0.6 wide, 1.8 high) grown by 1 to the sides and 0.5 up and down, met by the
 * item's own (0.25 wide): from the body's middle 1.3 and 0.125 to the item's middle.
 */
export const PICKUP_SIDE = 1.425;
export const PICKUP_BELOW = 0.5;
export const PICKUP_ABOVE = 2.3;

/**
 * mode6: the cell to stand in to pick up an item lying at `item`: its own cell where the body can stand there, else the
 * one with the fewest steps whose middle is within a pickup of it (the catalyst of a warden under sand is pushed out
 * into a carpet's cell under a wool of the ring, where no body stands: measured in the arena, the fetch walked at that
 * cell three times and left it). The middle is taken 0.35 off every way, as a walk ends.
 */
export function pickupCell<T extends Cell & { steps: number }>(cells: readonly T[], item: { x: number; y: number; z: number }): T | null {
  const own = cells.find((c) => c.x === Math.floor(item.x) && c.z === Math.floor(item.z) && c.y === Math.floor(item.y + 0.2));
  if (own) return own;
  const side = PICKUP_SIDE - 0.35;
  let best: T | null = null;
  for (const c of cells) {
    if (Math.abs(c.x + 0.5 - item.x) > side || Math.abs(c.z + 0.5 - item.z) > side) continue;
    if (item.y < c.y - PICKUP_BELOW || item.y > c.y + PICKUP_ABOVE) continue;
    if (!best || c.steps < best.steps) best = c;
  }
  return best;
}

export function holdCell<T extends Cell & { steps: number }>(cells: readonly T[], trap: Cell): T | null {
  const across = (c: Cell): number => Math.hypot(c.x - trap.x, c.z - trap.z);
  let band: T | null = null;
  let out: T | null = null;
  let far: T | null = null;
  for (const c of cells) {
    const d = across(c);
    if (d >= HOLD_FROM && d <= HOLD_TO && (!band || c.steps < band.steps)) band = c;
    if (d >= HOLD_FROM && (!out || c.steps < out.steps)) out = c;
    if (!far || d > across(far)) far = c;
  }
  return band ?? out ?? far;
}

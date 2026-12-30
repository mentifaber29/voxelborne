// Round wither1 (docs/phases/wither1.md), the pure half of witherFight.ts: the room a wither is fought in by an iron golem, the
// kit, and what the bot does next while they fight.
//
// What the 1.21.11 game does (read in its code; the numbers of the fights are measured in witherLabWither1.itest.ts):
//  - A T of four soul sand or soul soil with three wither skeleton skulls (on it or on the wall behind it) becomes a wither when
//    a skull is the last block set; the two cells beside the foot have to be air. It comes out in the foot's cell.
//  - For 220 ticks nothing hurts it and it hurts nobody; its health grows from 100 to 300; then a blast of power 7 at its eyes.
//  - Over half its health it rises until its feet are 5 over its target's, out of an iron golem's reach (2.7 high): only a
//    ceiling keeps it down. Under half its health it stays at its target's height, and no arrow hurts it.
//  - Hurt, it breaks after a second every block in the 3 x 3 columns round its middle, from its feet to 3 over them, but for
//    bedrock and its like. Its box is 3.5 high: pressed against a ceiling whose underside is a whole number its feet are half a
//    block over a cell's floor, so the topmost cell it breaks is the one under that ceiling. It does not dig itself up.
//  - Its skulls (8 health; no wither effect on easy) are weaker than stone and deepslate: they take no block of either.
//  - Its middle head shoots at its target, the two others at any living thing within 20 that their eyes see: from eye to eye.
//    So the bot is no target of theirs while no line leads from the wither's eyes to its own.
//
// The room, seen from above, the way in at the left; a is counted from the bot's cell into the room (drawn 4 deep, 5 wide):
//
//      a  0 1 2 3 4 5 6
//           # # # # # #        # rock, left as it is
//           # . . . . #        . the room, 4 high
//         n # . . . T #        T the wither's T across the far wall (its skulls hang on that wall)
//      . B w . . . T #        B the bot's stand, w the doorway: shut in its lower half it is a window at the bot's eyes
//           # . . . T #        n a niche beside the stand, round the corner from the birth blast
//           # . . . . #
//           # # # # # #
//
// Two ways to stand (witherFight.ts): in the window, through which the golem is clicked and which no line from the wither's eyes
// passes while it is near (hiddenBehind); or in the room behind the golem with the shield up, as the owner described it.
export interface Cell {
  x: number;
  y: number;
  z: number;
}

export interface RoomSize {
  /** Cells from the doorway to the far wall, and to each side of the doorway's line, and high. */
  deep: number;
  half: number;
  high: number;
}
export const ROOM: Readonly<RoomSize> = { deep: 4, half: 2, high: 4 };
/**
 * For two golems: their two T side by side, a row free between them and the wither's, a row for the bot in front. 4 high: under a
 * ceiling of 3 a golem (2.7 high) cannot jump up into the wither's tunnel (it stood still in 6 of 18 fights, 2 of 12 at 4 high).
 */
export const ROOM_FOR_TWO: Readonly<RoomSize> = { deep: 6, half: 3, high: 4 };
/** The room begins two cells before the bot's stand: the wall with its window is the cell between. */
const FIRST = 2;

/** Deep enough: the bot's feet at this height or lower (deepslate begins between 8 and 0). */
export const DEEP_BELOW = 0;
/** Never this near the bottom: bedrock lies from -60 down, and the room wants a floor that is dug and set like any rock. */
export const LOWEST = -56;

const DIRECTIONS = [
  { x: 1, z: 0 },
  { x: -1, z: 0 },
  { x: 0, z: 1 },
  { x: 0, z: -1 }
] as const;
export type Direction = { x: number; z: number };

/** A place in the room's own frame: `along` into the room, `side` across, `up` over the bot's floor. */
export function cellAt(stand: Cell, d: Direction, along: number, side: number, up: number): Cell {
  return { x: stand.x + d.x * along - d.z * side, y: stand.y + up, z: stand.z + d.z * along + d.x * side };
}

export interface WitherRoom {
  /** The bot's cell (its feet) while they fight. */
  stand: Cell;
  into: Direction;
  /** The wall's two cells between the stand and the room: the lower one is shut again, the upper one is the window. */
  sill: Cell;
  window: Cell;
  /** The niche beside the stand, its lower and upper cell: no line leads there from the room. */
  niche: [Cell, Cell];
  /** The room's cells, the nearest and the lowest first, so that the bot walks in after its own digging. */
  room: Cell[];
  /** The wither's T: the four soul sand in their order (the foot first), and the cells of the three skulls (the middle one last). */
  soul: [Cell, Cell, Cell, Cell];
  skulls: [Cell, Cell, Cell];
  /** Where the bot stands to set the T and the last skull. */
  summonFrom: Cell;
  /** Where iron golems come out (golemBuild.ts), so that their own T fit beside the wither's: one, or two in a room wide enough. */
  golems: Cell[];
}

export function roomAt(stand: Cell, into: Direction, size: RoomSize = ROOM): WitherRoom {
  const last = FIRST + size.deep - 1;
  const at = (along: number, side: number, up: number): Cell => cellAt(stand, into, along, side, up);
  const room: Cell[] = [];
  for (let along = FIRST; along <= last; along++) {
    const ups = [1, 0, ...Array.from({ length: Math.max(0, size.high - 2) }, (_, i) => i + 2)];
    const sides = [0, ...Array.from({ length: size.half }, (_, i) => [-(i + 1), i + 1]).flat()];
    for (const up of ups) for (const side of sides) room.push(at(along, side, up));
  }
  return {
    stand,
    into,
    sill: at(1, 0, 0),
    window: at(1, 0, 1),
    niche: [at(0, 1, 0), at(0, 1, 1)],
    room,
    soul: [at(last, 0, 0), at(last, 0, 1), at(last, -1, 1), at(last, 1, 1)],
    skulls: [at(last, -1, 2), at(last, 1, 2), at(last, 0, 2)],
    summonFrom: at(last - 2, 0, 0),
    golems: size.half >= 3 && size.deep >= 6 ? [at(last - 2, -2, 0), at(last - 2, 2, 0)] : [size.half >= 2 ? at(FIRST + 1, -1, 0) : at(FIRST + 2, 0, 0)]
  };
}

/**
 * A cell as the site's search reads it: rock that stays (a full block no fluid's or falling block's); air; anything the room
 * must not touch (water, lava, sand, gravel, a chest, a cell that is not loaded).
 */
export type RockKind = "rock" | "air" | "bad";
export type RockAt = (c: Cell) => RockKind;

/** How far from the bot a place for the room is looked for, across and up or down. */
export const SITE_WITHIN = 16;
const SITE_LEVELS = 6;
/** Cells of air the room and its shell may have at the most: a cave's corner is shut again, a cave is no room. */
export const AIR_IN_SHELL = 0;

/**
 * Rock over the room. With 3 of it the birth blast opened the roof into a geode: the wither hung 4 over the golem at full health,
 * was never struck and shot at the bot (way1 241 of the round's record).
 */
export const ROCK_OVER = 6;
/** And under its floor: with 2 the golem fell three deep through the blast's hole and never got up again (one2 280). */
export const ROCK_UNDER = 4;

/** Why no room can be dug with the stand at `stand`, or null (pure). */
export function siteRefusal(rockAt: RockAt, stand: Cell, into: Direction, size: RoomSize = ROOM): string | null {
  const last = FIRST + size.deep - 1;
  // The room with a shell of two blocks round it: what the birth blast takes of deepslate is one to two blocks.
  // More of it overhead and under the floor.
  let air = 0;
  for (let along = 1; along <= last + 2; along++) {
    for (let side = -size.half - 2; side <= size.half + 2; side++) {
      for (let up = -ROCK_UNDER; up < size.high + ROCK_OVER; up++) {
        const inside = along >= FIRST && along <= last && Math.abs(side) <= size.half && up >= 0 && up < size.high;
        const door = along === 1 && side === 0 && (up === 0 || up === 1);
        const k = rockAt(cellAt(stand, into, along, side, up));
        const c = cellAt(stand, into, along, side, up);
        if (k === "bad") return `water, lava, loose ground or something built at (${c.x}, ${c.y}, ${c.z})`;
        if (k === "air" && !inside && !door && ++air > AIR_IN_SHELL) return `a cave beside it at (${c.x}, ${c.y}, ${c.z})`;
      }
    }
  }
  if (rockAt(cellAt(stand, into, 0, 0, -1)) !== "rock") return "no floor under the bot's stand";
  for (const up of [0, 1]) if (rockAt(cellAt(stand, into, 0, 0, up)) === "bad") return "the bot's stand is not dry rock or air";
  for (const up of [-1, 0, 1, 2]) if (rockAt(cellAt(stand, into, 0, 1, up)) === "bad") return "water, lava or loose ground beside the bot's stand";
  return null;
}

/** How far lava had better lie from the stand: the wither's tunnel led 10 blocks on into some, which ran down it over the bot. */
export const LAVA_OFF = 24;
/** The box round a stand in which caves count: blocks across, down and up. */
const CAVES = { across: 12, down: 6, up: 8 } as const;

/**
 * How many cells round a stand are open, read off every second cell each way (pure): the golems fell into a cave 4 under the
 * wither's tunnel and never got up to it (two5 322).
 */
function cavesRound(at: RockAt, from: Cell, within: number): (c: Cell) => number {
  const lo = { x: from.x - within - CAVES.across, y: from.y - SITE_LEVELS - CAVES.down, z: from.z - within - CAVES.across };
  const n = { x: within + CAVES.across + 1, y: Math.ceil((2 * SITE_LEVELS + CAVES.down + CAVES.up) / 2) + 1, z: within + CAVES.across + 1 };
  // Sums over the box from the low corner: any box's count is eight reads.
  const sums = new Int32Array((n.x + 1) * (n.y + 1) * (n.z + 1));
  const k = (x: number, y: number, z: number): number => (x * (n.y + 1) + y) * (n.z + 1) + z;
  for (let x = 1; x <= n.x; x++) {
    for (let y = 1; y <= n.y; y++) {
      for (let z = 1; z <= n.z; z++) {
        const open = at({ x: lo.x + 2 * (x - 1), y: lo.y + 2 * (y - 1), z: lo.z + 2 * (z - 1) }) === "rock" ? 0 : 1;
        sums[k(x, y, z)] = open + sums[k(x - 1, y, z)] + sums[k(x, y - 1, z)] + sums[k(x, y, z - 1)] - sums[k(x - 1, y - 1, z)] - sums[k(x - 1, y, z - 1)] - sums[k(x, y - 1, z - 1)] + sums[k(x - 1, y - 1, z - 1)];
      }
    }
  }
  const index = (v: number, base: number, most: number): number => Math.max(0, Math.min(most, Math.floor((v - base) / 2)));
  return (c) => {
    const [x0, x1] = [index(c.x - CAVES.across, lo.x, n.x), index(c.x + CAVES.across, lo.x, n.x)];
    const [y0, y1] = [index(c.y - CAVES.down, lo.y, n.y), index(c.y + CAVES.up, lo.y, n.y)];
    const [z0, z1] = [index(c.z - CAVES.across, lo.z, n.z), index(c.z + CAVES.across, lo.z, n.z)];
    const box = sums[k(x1, y1, z1)] - sums[k(x0, y1, z1)] - sums[k(x1, y0, z1)] - sums[k(x1, y1, z0)] + sums[k(x0, y0, z1)] + sums[k(x0, y1, z0)] + sums[k(x1, y0, z0)] - sums[k(x0, y0, z0)];
    return 8 * box;
  };
}

/**
 * The place for the room in rock with nothing open beside it, or why there is none: near, and with few caves round it and the lava
 * known about (`lava`) far off, which weigh more than the way there. None within 4 blocks of a stand no walk led to (`not`).
 */
export function planRoom(rockAt: RockAt, from: Cell, size: RoomSize = ROOM, within = SITE_WITHIN, lava: readonly Cell[] = [], not: readonly Cell[] = []): WitherRoom | { why: string } {
  // Each cell read once: the search looks at the same ones from many stands.
  const read = new Map<number, RockKind>();
  const at: RockAt = (c) => {
    const k = (c.x - from.x + 64) * 65536 + (c.z - from.z + 64) * 256 + (c.y - from.y + 64);
    let kind = read.get(k);
    if (!kind) read.set(k, (kind = rockAt(c)));
    return kind;
  };
  const lavaOff = (c: Cell): number => lava.reduce((least, l) => Math.min(least, (l.x - c.x) ** 2 + (l.y - c.y) ** 2 + (l.z - c.z) ** 2), Infinity) ** 0.5;
  const caves = cavesRound(at, from, within);
  const stands: Array<{ c: Cell; cost: number }> = [];
  for (let dx = -within; dx <= within; dx++) {
    for (let dz = -within; dz <= within; dz++) {
      for (let dy = -SITE_LEVELS; dy <= SITE_LEVELS; dy++) {
        const c = { x: from.x + dx, y: from.y + dy, z: from.z + dz };
        if (c.y > DEEP_BELOW || c.y < LOWEST) continue;
        if (not.some((n) => Math.max(Math.abs(n.x - c.x), Math.abs(n.y - c.y), Math.abs(n.z - c.z)) <= 4)) continue;
        // A block of the way for ten open cells round the place (the bot's own shaft is some 40), and four for each that lava is nearer.
        stands.push({ c, cost: Math.abs(dx) + Math.abs(dz) + 2 * Math.abs(dy) + caves(c) / 10 + 4 * Math.max(0, LAVA_OFF - lavaOff(c)) });
      }
    }
  }
  stands.sort((a, b) => a.cost - b.cost);
  let why = "";
  for (const { c } of stands) {
    for (const d of DIRECTIONS) {
      const refused = siteRefusal(at, c, d, size);
      if (refused === null) return roomAt(c, d, size);
      why ||= refused;
    }
  }
  return { why: why || "no rock around" };
}

/** Whether a line from the wither's eyes to the bot's is stopped by the wall over the window (pure; the frame's own distances). */
export function hiddenBehind(witherEyeUp: number, across: number, botEyeUp = 1.62, toWindowsFarEdge = 1.5): boolean {
  if (across <= toWindowsFarEdge) return true;
  return botEyeUp + ((witherEyeUp - botEyeUp) / across) * toWindowsFarEdge > 2;
}

export const SOUL_BLOCKS = ["soul_sand", "soul_soil"] as const;
export const SKULL = "wither_skeleton_skull";
export const SOUL_NEEDED = 4;
export const SKULLS_NEEDED = 3;

/** The first kind of soul block of which four are carried, or null. */
export function soulOf(carried: Record<string, number>): string | null {
  return SOUL_BLOCKS.find((n) => (carried[n] ?? 0) >= SOUL_NEEDED) ?? null;
}

/** How far on from the golem the way to the wither is opened. */
export const WAY_ON = 3;

/**
 * The cells that have to be open for a golem that does not get to the wither: from the golem's own columns WAY_ON blocks on toward
 * the wither, 3 wide and 4 high, from the old floor's height (`floor`, the feet's cell) when the golem stands in the blast's hole
 * under it, else from its own. The nearest first, the lower before the higher.
 */
export function wayCells(golem: Cell, wither: Cell, floor: number): Cell[] {
  const flat = Math.hypot(wither.x - golem.x, wither.z - golem.z) || 1;
  const d = { x: (wither.x - golem.x) / flat, z: (wither.z - golem.z) / flat };
  const feet = Math.floor(golem.y + 0.1);
  const base = feet === floor - 1 ? floor : feet;
  const cells: Array<{ c: Cell; key: number }> = [];
  const r = WAY_ON + 2;
  for (let dx = -r; dx <= r; dx++) {
    for (let dz = -r; dz <= r; dz++) {
      const c = { x: Math.floor(golem.x) + dx, z: Math.floor(golem.z) + dz };
      const off = { x: c.x + 0.5 - golem.x, z: c.z + 0.5 - golem.z };
      const along = off.x * d.x + off.z * d.z;
      const side = Math.abs(off.x * d.z - off.z * d.x);
      if (along < -1.2 || along > WAY_ON + 0.5 || side > 1.6) continue;
      for (let up = 0; up < 4; up++) cells.push({ c: { x: c.x, y: base + up, z: c.z }, key: Math.max(0, along) + up / 10 });
    }
  }
  return cells.sort((a, b) => a.key - b.key).map((x) => x.c);
}

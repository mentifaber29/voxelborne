// Round 19f2 (docs/phases/19f2.md): z19d-s5's jungle place where the walk stood in vines, as the run had it at 366 min, for the
// server test (vines19f2.itest.ts, laid in place) and the unit test (vines19f2.test.ts, a world in memory): the fixture
// 19f2-z19d-s5-vines (read offline from server-data-5/world.z19d-s5-cut, the stage cut at 480 min), the vines the model cut put
// back (CUT_VINES), the bot's wool of 367.4 min out (a vine's cell then), the leaves laid persistent (round the box in server 5's
// world stand other trees: its own leaves must not decay). And the round's generic places in the sky arena (GENERIC_PLACES).
import type { SiteFixture } from "./fixtures/dumpSite";
import { readSite } from "./siteFixture";

export type Face = "north" | "south" | "east" | "west";

export const vineState = (face: Face): string => `minecraft:vine[east=${face === "east"},north=${face === "north"},south=${face === "south"},up=false,west=${face === "west"}]`;

/**
 * The vines the model cut (366.3 to 367.8 min), put back. The trace names six: its mc.mine at 366.31 (-6031, 73, 10192) and the
 * five of its program at 367.72 (-6040, 74, 10172), (-6043, 75, 10173), (-6039, 73, 10172), (-6040, 75, 10172), (-6042, 76,
 * 10173). Its collect("vine", 12) at 366.89 counted 12 gone round the bot, unnamed (a collect counts every vine it saw that is
 * gone: one cut takes the vines that hang from it); the stop's diagnostics at 366.85 have a vine at the feet (-6042, 73, 10173)
 * and at the head (-6042, 74, 10173). Each column put back as the jungle's leaf vines hang (the game's leaf vine decoration: from
 * the cell beside a leaf down while air, five cells at most), from the vine the cut world still has at its top and on its face.
 * The collect's twelve are then the twelve nearest the bot but the one named later (all within 2.35 of its feet).
 */
export const CUT_VINES: ReadonlyArray<readonly [number, number, number, Face]> = [
  // From (-6042, 77, 10173) on the canopy's west side (east face): the feet's and the head's vines, down to the bush's leaves.
  [-6042, 73, 10173, "east"], [-6042, 74, 10173, "east"], [-6042, 75, 10173, "east"], [-6042, 76, 10173, "east"],
  // From (-6043, 76, 10173) on the leaves west of it (west face), down to the ground (the cell the bot's wool took later).
  [-6043, 72, 10173, "west"], [-6043, 73, 10173, "west"], [-6043, 74, 10173, "west"], [-6043, 75, 10173, "west"],
  // From (-6043, 75, 10174) and (-6043, 75, 10175) (west faces), down to the ground and to the leaves.
  [-6043, 72, 10174, "west"], [-6043, 73, 10174, "west"], [-6043, 74, 10174, "west"],
  [-6043, 73, 10175, "west"], [-6043, 74, 10175, "west"],
  // From (-6040, 76, 10172) and (-6039, 75, 10172) on the canopy's north side (south faces), down to the bush's leaves.
  [-6040, 73, 10172, "south"], [-6040, 74, 10172, "south"], [-6040, 75, 10172, "south"],
  [-6039, 73, 10172, "south"], [-6039, 74, 10172, "south"],
  // The first stand's: from (-6031, 75, 10192) (north face) down to the ground.
  [-6031, 73, 10192, "north"]
];

/** The place as the run had it at 366 min (see the header). */
export function vinePlace(): SiteFixture {
  const f = readSite("19f2-z19d-s5-vines");
  const palette = f.palette.map((s) => s.replace("persistent=false", "persistent=true"));
  const index = (state: string): number => {
    let i = palette.indexOf(state);
    if (i < 0) {
      i = palette.length;
      palette.push(state);
    }
    return i;
  };
  const K = f.kept;
  const W = K.x1 - K.x0 + 1;
  const cells = new Map<string, number[]>();
  for (const [y, z, runs] of f.rows) {
    const row: number[] = new Array(W);
    for (const [dx, length, i] of runs) for (let k = 0; k < length; k++) row[dx + k] = i;
    cells.set(`${y},${z}`, row);
  }
  // The wool at (-6043, 72, 10173) is one of them: a vine's cell again.
  for (const [x, y, z, face] of CUT_VINES) cells.get(`${y},${z}`)![x - K.x0] = index(vineState(face));
  const rows: SiteFixture["rows"] = f.rows.map(([y, z]) => {
    const row = cells.get(`${y},${z}`)!;
    const runs: Array<[number, number, number]> = [];
    for (let dx = 0; dx < W; dx++) {
      const last = runs[runs.length - 1];
      if (last && last[2] === row[dx] && last[0] + last[1] === dx) last[1]++;
      else runs.push([dx, 1, row[dx]]);
    }
    return [y, z, runs];
  });
  return { ...f, palette, rows };
}

/** A box of cells relative to the sky arena's centre (testing/arena.ts origin; its floor is y -1), one block state in all. */
export type Box = readonly [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, state: string];

/** A generic place in the sky arena: its boxes laid in order (a later one over an earlier), the walk's start, goal and range. */
export interface GenericPlace {
  boxes: readonly Box[];
  start: readonly [number, number, number];
  goal: readonly [number, number, number];
  range: number;
}

const GRASS = "minecraft:grass_block[snowy=false]";
const LEAVES = "minecraft:oak_leaves[distance=7,persistent=true,waterlogged=false]";
const vineFaces = (faces: readonly Face[]): string =>
  `minecraft:vine[east=${faces.includes("east")},north=${faces.includes("north")},south=${faces.includes("south")},up=false,west=${faces.includes("west")}]`;

function grove(): GenericPlace {
  const boxes: Box[] = [[-12, -1, -12, 12, -1, 12, GRASS], [2, -1, -12, 2, -1, 12, "minecraft:air"]];
  const trunks: Array<[number, number]> = [];
  for (const z of [-9, -5, -1, 3, 7, 11]) trunks.push([-6, z]);
  for (const z of [-11, -7, -3, 1, 5, 9]) trunks.push([-3, z]);
  for (const z of [-10, -6, -2, 2, 6, 10]) trunks.push([1, z]);
  for (const z of [-8, -4, 0, 4, 8]) trunks.push([3, z]);
  for (const z of [-11, -7, -3, 1, 5, 9]) trunks.push([7, z]);
  for (const [x, z] of trunks) boxes.push([x, 0, z, x, 5, z, "minecraft:jungle_log[axis=y]"]);
  const skirt: Array<[number, number, Face]> = [[-1, 0, "east"], [1, 0, "west"], [0, -1, "south"], [0, 1, "north"]];
  for (const [x, z] of trunks) {
    for (const [dx, dz, face] of skirt) {
      const vx = x + dx;
      const vz = z + dz;
      if (Math.abs(vx) > 12 || Math.abs(vz) > 12 || trunks.some(([tx, tz]) => tx === vx && tz === vz)) continue;
      boxes.push([vx, vx === 2 ? -1 : 0, vz, vx, 4, vz, vineFaces([face])]);
    }
  }
  return { boxes, start: [-11, 0, 0], goal: [11, 0, 1], range: 1 };
}

/** The overhang's boxes (GENERIC_PLACES overhang and corner). */
const OVERHANG: Box[] = [
  [-12, -1, -12, 12, -1, 12, GRASS],
  [-12, 1, -3, 12, 2, -1, LEAVES],
  [0, 1, -3, 0, 1, -1, "minecraft:air"],
  [0, 0, 0, 0, 2, 0, vineFaces(["north"])]
];

/**
 * The generic places of the round (vines19f2.itest.ts in the sky arena, vines19f2.test.ts in memory):
 *   grove     a jungle floor wall to wall: jungle logs 6 high with vines on their four sides down to the floor, a trench 1 wide and
 *             1 deep across it at x 2 with trunks on both its rims (their vines hang into it); the walk from the west wall to the
 *             east wall. The line's plan jumps the trench from a vine's cell into one: it goes.
 *   passage   a wall of leaves across the arena, 3 thick and 3 high, one opening 1 wide and 2 high at z 0 hung with vines on both
 *             its sides; the walk from the south-west to the north-east through it, out of it diagonally from the vine: it goes.
 *   canopy    a ditch 3 wide and 2 deep across the arena (x 0 to 2), a tree's leaves over its west rim at y 3 from z -4 to 4, vines
 *             hanging from them through the ditch's first column to its floor; the walk east across it. The line's plan jumps the
 *             ditch through the vines (the bush's jump).
 *   overhang  a low canopy across the arena, leaves at the head's height and over it from z -1 to -3, a tunnel 1 wide through it
 *             at x 0 (its ceiling the leaves at y 2), vines hanging from that ceiling at its mouth; the walk from the south-east
 *             through the tunnel to the north. The line's plan steps into the tunnel diagonally past the canopy's corner, the vine
 *             column on its other side (the edge's step). In memory the line stands still there; on the server the bot comes with
 *             the walk's speed, its feet already in the vine column, and goes past: there both arms walk it.
 *   corner    the overhang, the bot at rest on the step's first cell (1, 0, 0), as the edge's bot stood at its stand: from rest
 *             the line's plan stands still there with no key, in memory and on the server.
 */
export const GENERIC_PLACES = {
  grove: grove(),
  passage: {
    boxes: [[-12, -1, -12, 12, -1, 12, GRASS], [-1, 0, -12, 1, 2, 12, LEAVES], [-1, 0, 0, 1, 1, 0, vineFaces(["north", "south"])]],
    start: [-8, 0, -6],
    goal: [8, 0, 6],
    range: 1
  },
  canopy: {
    boxes: [
      [-12, -1, -12, 12, -1, 12, GRASS],
      [0, -2, -12, 2, -1, 12, "minecraft:air"],
      [0, -3, -12, 2, -3, 12, "minecraft:stone"],
      [-1, 3, -4, -1, 3, 4, LEAVES],
      [0, -2, -4, 0, 3, 4, vineFaces(["west"])]
    ],
    start: [-8, 0, 0],
    goal: [8, 0, 0],
    range: 1
  },
  overhang: { boxes: OVERHANG, start: [6, 0, 3], goal: [0, 0, -8], range: 1 },
  corner: { boxes: OVERHANG, start: [1, 0, 0], goal: [0, 0, -8], range: 1 }
} satisfies Record<string, GenericPlace>;

export type GenericName = keyof typeof GENERIC_PLACES;

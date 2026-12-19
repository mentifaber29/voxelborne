// 5z: the places lavaEscape.itest builds by command and takes down again: r1's shaft in the overworld
// (a one-wide shaft 6 deep over a cobblestone floor, a lava lake behind its east wall at the feet's and
// the head's level, as at (9467, -56, 10723) on the seed); n4's pool in a basalt delta (the cells
// round (-7645, 60, 2563), read from server 2 after the run of 2026-11-19 by a spectator);
// and the cage run's trench (rev5y R102, n3-cage, two deaths): a lava trench one wide and one
// deep at the foot of a drop of 5, walls two high beside it, round (19344, 66, -8355), read from
// server 2 the same way (the run was on server 4; the blocks the trace names match).
import type { Vec3Like } from "../../core/worldState";
import { sleep } from "./helpers";

export type Cmd = (command: string) => Promise<string>;

export interface LavaSite {
  dim: "overworld" | "the_nether";
  /** The cell the bot's feet start in. */
  x: number;
  y: number;
  z: number;
}

export const SHAFT: LavaSite = { dim: "overworld", x: 8600, y: 150, z: 8600 };
export const DELTA: LavaSite = { dim: "the_nether", x: 1400, y: 70, z: 1400 };
export const PIT: LavaSite = { dim: "the_nether", x: 1450, y: 70, z: 1400 };
export const EDGE: LavaSite = { dim: "the_nether", x: 1500, y: 70, z: 1400 };

const at = (s: LavaSite, dx: number, dy: number, dz: number): Vec3Like => ({ x: s.x + dx, y: s.y + dy, z: s.z + dz });

async function fill(cmd: Cmd, s: LavaSite, lo: [number, number, number], hi: [number, number, number], block: string): Promise<void> {
  const a = at(s, ...lo);
  const b = at(s, ...hi);
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await cmd(`execute in minecraft:${s.dim} run fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill in ${s.dim} answered "${reply}"`);
}

export async function setAt(cmd: Cmd, s: LavaSite, d: [number, number, number], block: string): Promise<void> {
  await fill(cmd, s, d, d, block);
}

/** The shaft's box, x -4..5, y -3..10, z -4..4 round the feet's cell. */
const SHAFT_LO: [number, number, number] = [-4, -3, -4];
const SHAFT_HI: [number, number, number] = [5, 10, 4];

/**
 * r1's shaft: deepslate, the shaft (0, 0..5, 0) open over a cobblestone floor, a room over it at
 * y 6..8 (the tunnel it was dug down from), a lava lake x 2..4, z -2..2 at y -2..1 with cave air over
 * it at 2..3, behind the shaft's east wall (x 1). Barriers round it all.
 */
export async function buildShaft(cmd: Cmd, s: LavaSite = SHAFT): Promise<void> {
  await cmd(`execute in minecraft:${s.dim} run forceload add ${s.x - 6} ${s.z - 6} ${s.x + 6} ${s.z + 6}`);
  await fill(cmd, s, SHAFT_LO, SHAFT_HI, "minecraft:barrier outline");
  await fill(cmd, s, [-3, -2, -3], [4, 9, 3], "minecraft:deepslate");
  await fill(cmd, s, [-3, 6, -3], [4, 8, 3], "minecraft:air");
  await fill(cmd, s, [0, 0, 0], [0, 5, 0], "minecraft:air");
  await setAt(cmd, s, [0, -1, 0], "minecraft:cobblestone");
  await fill(cmd, s, [2, -2, -2], [4, 1, 2], "minecraft:lava");
  await fill(cmd, s, [2, 2, -2], [4, 3, 2], "minecraft:cave_air");
}

export async function clearShaft(cmd: Cmd, s: LavaSite = SHAFT): Promise<void> {
  await fill(cmd, s, SHAFT_LO, SHAFT_HI, "minecraft:air").catch(() => undefined);
  await cmd(`execute in minecraft:${s.dim} run forceload remove ${s.x - 6} ${s.z - 6} ${s.x + 6} ${s.z + 6}`).catch(() => undefined);
}

/** n4's cells, dy -2..4 (y 58..64), each row z from -8 to 8, x from -8 to 8 along it. */
const PALETTE: Record<string, string> = { ".": "air", B: "basalt", K: "blackstone", L: "lava", M: "magma_block", N: "netherrack", Q: "nether_quartz_ore" };
const DELTA_ROWS: string[][] = [
  // dy -2 (y 58)
  [
    "KKKKBBBBBBBBKKKKK",
    "KKKBBBBBBBBBBKKKK",
    "KKKBBBBBBBBBBKKKK",
    "KKKBBBBBBBBBBKKKK",
    "KKKBBBBBBBBBBKKKK",
    "KKKBBBBBBBBBBKKKB",
    "KKBBBBBBBBBBBBBBB",
    "KKBBBBBBBBBBBBBBB",
    "KKBBBBBBBBBBBBBBQ",
    "KKBBBBBBBBBBBBBNB",
    "KKBBBBBKKKKBBBNNN",
    "KKKKKKKKKKBNBNNNB",
    "KKKKKKKKKBNBNNNNB",
    "KBKKKKKKBBBBBNNNB",
    "BBBKKKKBBBBBBBNBN",
    "BBBBKKBBBBBBBBBBB",
    "BBBBBBBBBBBBBBBBB",
  ],
  // dy -1 (y 59)
  [
    "KKKKBBBBBBBBKKKKK",
    "KKKBBBBBBBBBBKKKK",
    "KKKBBBBBBBBBBKKKK",
    "KKKBBBBBBBBBBKKKK",
    "KKKBBBBBBBBBBKKKK",
    "KKKBBBBBBBBBBKKKK",
    "KKBBBBBBBBBBBBBBB",
    "KKBBBBBBBBBBBBBBN",
    "KKBBBBBBBBBBBBBQB",
    "KKBBBBBBBBBBBBNBB",
    "KKBBBBBKKKBBBNNNB",
    "KKKKKKKKKBBBNNNNN",
    "KKKKKKKKBBBQNNNNB",
    "KKKKKKKBBBBBNNNBN",
    "KBKKKKBBBBBBBNBBB",
    "BBBKKBBBBBBBBBBBB",
    "BBBBBBBBBBBBBBBBB",
  ],
  // dy 0 (y 60)
  [
    "BBBBBBBLLLLMLLLLL",
    "BBBBBBBLLMLLLLLLL",
    "BBBBBBBLLLMLLLLLL",
    "BBBBBBBBLLLLLLKKK",
    "BBBBB...BLLLLKKKK",
    "BBBBB..BBBLLLLLKK",
    ".......BLLLBBBKKN",
    "K.....BLLBBBBBBNB",
    "K.....BLLBBBBBNBB",
    "K.....BLBBBBBNBBB",
    "KKBBBBBBKBBBBNNBB",
    "KKKKKKKKBBBBBNNNB",
    "KKKKKKKBBBBBNNNBN",
    "KKKKKKBBBBBNBNBBB",
    "KKKKKKBBBBBBBBBBB",
    "KBKKKBBBBBBBBBBBB",
    "BBBKBBBBBBBBBBBBB",
  ],
  // dy 1 (y 61)
  [
    "BBBBBBB..........",
    "BBBBBBB..........",
    "BBBBBBB..........",
    "BBBBBBB.......BBK",
    "BBBBB...B....BBKL",
    "BBBBB..BBB.....KK",
    "...........BBBKKB",
    ".........BBBNNNBB",
    ".........BBBBNBBB",
    "K.......BBBBBNBBB",
    "KKBBBBBBBBBBBNBBB",
    "KKKKKKKBBBBBBNNBB",
    "KKKKKKBBBBBBBNNNB",
    "KKKKKKBBBBBBBBNBN",
    "KKKKKBBBBBBBBBBBB",
    "KKKKBBBBBBBBBBBBB",
    "KBKNNBBBBBBBBBBBB",
  ],
  // dy 2 (y 62)
  [
    "BBBBBBB..........",
    "BBBBBBB..........",
    "BBBBBBB..........",
    "BBBBBBB.......BBB",
    "BBBBB...B....BBB.",
    "BBBBB....B.....BK",
    "...........BBBKKK",
    "..........BBBKKKB",
    "..........BBBKKBB",
    "..........BBBNBBB",
    "K......BBBBBBNNBB",
    "KKKKKKBBBBBBBNNNB",
    "KKKKKKKBBBBBBBNNN",
    "BKKKKKBBBBBBBBBNN",
    "KKKKKBBBBBBBBBBBN",
    "KKKKNBBBBBBBBBBBB",
    "KKNNNNBNBBBBBBBBB",
  ],
  // dy 3 (y 63)
  [
    "BBBBBBB..........",
    "BBBBBBB..........",
    "BBBBBBB..........",
    "BBBBBBB.......BBB",
    "BBBBB...B....BBB.",
    "B.BB.....B.....BB",
    "...........BBBKKK",
    "..........BBBKKKK",
    "..........BBBKKKB",
    "..........BBBKKBB",
    "K........BBBBNKKB",
    "KKKKKKKBBBBBBBNKN",
    "KKKKKKKKBBBBBBBNN",
    "KKKKKKKBBBBBBBBBN",
    "KKKKKKBBBBBBBBBBB",
    "KKKKKNBNBBBBBBBBB",
    "KNBNNNNNBBBBBBBBB",
  ],
  // dy 4 (y 64)
  [
    "BBBBBBB..........",
    "BBBBBBB..........",
    "BBBBBBB..........",
    "BBBBBBB.......BBB",
    "B.BBB...B....BBB.",
    "...B.....B.....BB",
    "...........BBBBBK",
    "...........BBKKKK",
    "..........BBKKKKK",
    "..........BBBKKKB",
    "K........BBBBKKKK",
    "KKKKKKKKBBBBBBKKK",
    "KKKKKKKKKBBBBBBKN",
    "KKKKKKKKBBBBBBBNN",
    "KKKKKKKNNBBBBBBBN",
    "KKBKKKNNBBBBBBBBB",
    "NBBBNNNNBBBBBBBBB",
  ],
];

/** Rows of a fixture placed round the site: layer i at dy = dyFrom + i, row j at dz = j - half, column k at dx = k - half, in a barrier box. */
async function buildFixture(cmd: Cmd, s: LavaSite, layers: string[][], dyFrom: number, half: number): Promise<void> {
  const top = dyFrom + layers.length;
  await cmd(`execute in minecraft:${s.dim} run forceload add ${s.x - half - 2} ${s.z - half - 2} ${s.x + half + 2} ${s.z + half + 2}`);
  await fill(cmd, s, [-half - 1, dyFrom - 2, -half - 1], [half + 1, top + 1, half + 1], "minecraft:barrier outline");
  await fill(cmd, s, [-half, dyFrom - 1, -half], [half, dyFrom - 1, half], "minecraft:basalt");
  await fill(cmd, s, [-half, top, -half], [half, top, half], "minecraft:air");
  for (const [i, layer] of layers.entries()) {
    const dy = dyFrom + i;
    for (const [j, row] of layer.entries()) {
      const dz = j - half;
      // Runs of one block along x in one fill.
      let start = 0;
      for (let k = 1; k <= row.length; k++) {
        if (k < row.length && row[k] === row[start]) continue;
        await fill(cmd, s, [start - half, dy, dz], [k - 1 - half, dy, dz], `minecraft:${PALETTE[row[start]]}`);
        start = k;
      }
    }
  }
}

async function clearFixture(cmd: Cmd, s: LavaSite, layers: number, dyFrom: number, half: number): Promise<void> {
  await fill(cmd, s, [-half - 1, dyFrom - 2, -half - 1], [half + 1, dyFrom + layers + 1, half + 1], "minecraft:air").catch(() => undefined);
  await cmd(`execute in minecraft:${s.dim} run forceload remove ${s.x - half - 2} ${s.z - half - 2} ${s.x + half + 2} ${s.z + half + 2}`).catch(() => undefined);
}

/** n4's pool: the death's cell at the site, 8 round it, y 58..64 (dy -2..4). */
export const buildDelta = (cmd: Cmd, s: LavaSite = DELTA): Promise<void> => buildFixture(cmd, s, DELTA_ROWS, -2, 8);
export const clearDelta = (cmd: Cmd, s: LavaSite = DELTA): Promise<void> => clearFixture(cmd, s, DELTA_ROWS.length, -2, 8);

/** The cage run's trench: its lava cell (19344, 66, -8355) at the site, 7 round it, y 64..71 (dy -2..5). */
const PIT_ROWS: string[][] = [
  // dy -2 (y 64)
  [
    "...BB..B.BBB...",
    "BBBBBBBBBBBBB..",
    "B.BBBBBBBBBBBB.",
    ".BBBBBBBBBBBBB.",
    "KKKKKKKKKBBBBBB",
    "KKKKKKKKKKBBBBB",
    "KKKKKKKKKKBBBBB",
    "KKKKKKKKKKBBBBB",
    "BBBBBBKKKKBBBBB",
    "BBBBBBBBBBBBBBB",
    "BBBBBBBBBBBBBBB",
    "BBBBBBBBBBBBBBB",
    "BBBBBBBBBBBBBBB",
    "BBBBBBBBBBBBBBB",
    "BBBKBBBBBBBBBBB",
  ],
  // dy -1 (y 65)
  [
    "...BB..B.BBB...",
    "BBBBBBBBBBBBB..",
    "B.BBBBBBBBBB.B.",
    ".BBBBBBBBBBBBB.",
    "BBBBBBBBBBBBBBB",
    "KKKKKKKKKKBBBBB",
    "KKLLLMKKKKMBBBB",
    "KKKKKKKKKKBBBBB",
    "NBKKKKKKKKBBBBB",
    "BBBBBBKKKKKBBBB",
    "BBBBBBBKKKBBBBB",
    "BBBBBBBBBBBBBBB",
    "BBBBBBBBBBBBBBB",
    "BBBBBBBBBBBBBBB",
    "BBBBKBBBBBBBBBB",
  ],
  // dy 0 (y 66)
  [
    "...BB..B.BBB...",
    "BBBBBBBBBBBBB..",
    "B.BBBBBBBBBB.B.",
    ".BBBBBBBBBBBBB.",
    "BBBBBBBBBBBBBBB",
    "BBBBBBBBBBBBBBB",
    "KK....KKKK.BBBB",
    "KKKKKKLLLLBBBBB",
    "KKKKKKKKKKBBBBB",
    "BBBBBKKKKKKBBBB",
    "BBBBBBKKKKBBBBB",
    "BBBBBBBBBBBBBBB",
    "BBBBBBBBBBBBBBB",
    "BBBBBBBBBBBBBBB",
    "BBBBBBBBBBBBBBB",
  ],
  // dy 1 (y 67)
  [
    "....B..B.BBB...",
    "BBBBBBBBBBBBB..",
    "B..BBBBBBBBB.B.",
    ".BBBBBBBBBBBBB.",
    "BBBBB.BBBBB.BBB",
    "BBB.BBBBB.BBBBB",
    "BB....BBBB.B.BB",
    "KMKKKB....BBBBB",
    "KKKKKKKKKKBBMMM",
    "BKKKKKKKKKKBBBB",
    "BBBBBKKKKKBBBBB",
    "BBBBBBBKKKBBBBB",
    "BBBBBBBBBBBBBBB",
    "BBBBBBBBBBBBBBB",
    "BBBBBBBBBBBBBBB",
  ],
  // dy 2 (y 68)
  [
    "....B..B..BB...",
    "BB..B.BBBBB....",
    "B...BBBBBBBB.B.",
    ".B....BBBB..BB.",
    "BBB...BBMB..BBB",
    "B.B.BBMBB.B.B.B",
    "BB....B.BB.B.BB",
    "B....B.....B...",
    "KKKKKK.B.BBB...",
    "KKKKKKKMKMMMBBB",
    "BBBBKKKMLLLLLLL",
    "BBBBBBKKKKBBBBB",
    "BBBBBBBBBBBBBBB",
    "BBBBBBBBBBBBBBB",
    "BBBBBBBKKBBBBBB",
  ],
  // dy 3 (y 69)
  [
    "....B..........",
    "....B...B.B....",
    "B.......B......",
    ".......BBB..BB.",
    "BB....BB....B..",
    "..B.BB..B.B.B.B",
    "BB......BB.B.BB",
    "B....B.........",
    "KK.....B..BB...",
    "KKKKKK.........",
    "BBBBKKK........",
    "BBBBBBKKKKBBBBB",
    "BBBBBBBBBBBBBBB",
    "BBBBBBBKKBBBBBB",
    "BBBBBBKKKKBBBBB",
  ],
  // dy 4 (y 70)
  [
    "....B..........",
    "....B...B......",
    "...............",
    ".......BB...BB.",
    "B...........B..",
    "....BB..B.....B",
    "........BB....B",
    "B....B.........",
    ".......B...B...",
    "KKKKK..........",
    "BBBBKK.........",
    "BBBBBBKKKKBBBBB",
    "BBBBBBBBKBBBBBB",
    "BBBBBBBKKKBBBBB",
    "BBBBBBKKKKKBBBB",
  ],
  // dy 5 (y 71)
  [
    "....B..........",
    "....B...B......",
    "...............",
    "...............",
    "...............",
    "...............",
    ".........B.....",
    "...............",
    "...............",
    "K.B............",
    "KKBBK..........",
    "KBBBBKK........",
    "BBBBBBBBBKBBBBB",
    "BBBBBBBBKKKBBBB",
    "BBBBBBBKKKKKBBB",
  ],
];
export const buildPit = (cmd: Cmd, s: LavaSite = PIT): Promise<void> => buildFixture(cmd, s, PIT_ROWS, -2, 7);
export const clearPit = (cmd: Cmd, s: LavaSite = PIT): Promise<void> => clearFixture(cmd, s, PIT_ROWS.length, -2, 7);

/**
 * A pool's edge in the open (the coordinator's r1 on the line, R106, 3604 to 3622 s: out at a
 * pool's edge each time, and back in by a ghast's fireballs): a netherrack floor (its top at the site's
 * y), a pool one deep x 0..3, z -2..2 in it, open sky over all; the shore west of x 0.
 */
export async function buildEdge(cmd: Cmd, s: LavaSite = EDGE): Promise<void> {
  await cmd(`execute in minecraft:${s.dim} run forceload add ${s.x - 9} ${s.z - 7} ${s.x + 9} ${s.z + 7}`);
  await fill(cmd, s, [-8, -3, -6], [8, 6, 6], "minecraft:barrier outline");
  await fill(cmd, s, [-7, -2, -5], [7, -1, 5], "minecraft:netherrack");
  await fill(cmd, s, [-7, 0, -5], [7, 5, 5], "minecraft:air");
  await fill(cmd, s, [0, -1, -2], [3, -1, 2], "minecraft:lava");
}

export async function clearEdge(cmd: Cmd, s: LavaSite = EDGE): Promise<void> {
  await fill(cmd, s, [-8, -3, -6], [8, 6, 6], "minecraft:air").catch(() => undefined);
  await cmd(`execute in minecraft:${s.dim} run forceload remove ${s.x - 9} ${s.z - 7} ${s.x + 9} ${s.z + 7}`).catch(() => undefined);
}

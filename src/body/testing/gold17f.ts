// Round 17f (docs/phases/17f.md): z17f-s7's place in the Nether as it was before the bot came, for the unit test and the server
// test. The fixture 17f-z17f-s7-gold (x -2095..-2025, y 55..100, z 2325..2395) was read offline with regionSite.ts from a copy
// of world.z17f-s7-death/DIM-1 (server 7, saved after the death). It holds what the run did there; the cells below are put
// back as they were, read from the same box of a fresh generation of the seed on server 8 (dumpSite.ts, 2026-12-02; the
// two differ elsewhere only where the generation differs: blackstone and basalt at the box's south-west corner, two lava falls
// running). The arrival portal stays (the bot came through it).
import type { SiteFixture } from "./fixtures/dumpSite";
import { readSite } from "./siteFixture";

type Cell = readonly [number, number, number];

/** The arrival pillar of cobblestone the gold mining built (air before it). */
export const PILLAR_17F: ReadonlyArray<Cell> = [
  [-2035, 70, 2352], [-2035, 71, 2352], [-2035, 72, 2352], [-2035, 73, 2352], [-2035, 74, 2352], [-2035, 75, 2352],
  [-2035, 76, 2351], [-2035, 76, 2352], [-2035, 77, 2352], [-2033, 78, 2352], [-2033, 78, 2353]
];
/** The roof ores over the portal the arrival mined, and the roof vein the model climbed to. */
export const ARRIVAL_ORES_17F: ReadonlyArray<Cell> = [
  [-2033, 79, 2352], [-2032, 79, 2352], [-2033, 79, 2353], [-2033, 80, 2352], [-2032, 80, 2352], [-2033, 80, 2353]
];
export const VEIN_17F: ReadonlyArray<Cell> = [
  [-2078, 88, 2336], [-2077, 88, 2336], [-2076, 88, 2336], [-2077, 88, 2337], [-2077, 89, 2336]
];
/** Netherrack the climb dug. */
export const CLIMB_DUG_17F: ReadonlyArray<Cell> = [
  [-2039, 71, 2347], [-2059, 72, 2355], [-2084, 78, 2348], [-2085, 79, 2348], [-2085, 80, 2347], [-2085, 80, 2348],
  [-2082, 85, 2333], [-2081, 85, 2333], [-2082, 85, 2334], [-2082, 86, 2333], [-2081, 86, 2333], [-2082, 86, 2334],
  [-2081, 86, 2334], [-2077, 87, 2337], [-2086, 87, 2340], [-2086, 88, 2339], [-2084, 89, 2336], [-2083, 89, 2336],
  [-2076, 89, 2336], [-2086, 89, 2337], [-2085, 89, 2337], [-2084, 89, 2337], [-2086, 89, 2338], [-2086, 89, 2339],
  [-2084, 90, 2336], [-2083, 90, 2336], [-2082, 90, 2336], [-2081, 90, 2336], [-2080, 90, 2336], [-2079, 90, 2336],
  [-2078, 90, 2336], [-2077, 90, 2336], [-2076, 90, 2336], [-2086, 90, 2337], [-2085, 90, 2337], [-2084, 90, 2337],
  [-2086, 90, 2338], [-2086, 90, 2339], [-2083, 91, 2336], [-2082, 91, 2336], [-2081, 91, 2336], [-2080, 91, 2336],
  [-2079, 91, 2336], [-2078, 91, 2336], [-2077, 91, 2336]
];
/** Netherrack the first ball (step_aside) took, and the killing ball on the ledge. */
export const FIRST_BURST_17F: ReadonlyArray<Cell> = [
  [-2073, 82, 2337], [-2073, 82, 2338], [-2073, 83, 2336], [-2074, 83, 2337], [-2075, 84, 2337]
];
export const LEDGE_BURST_17F: ReadonlyArray<Cell> = [
  [-2069, 80, 2341], [-2068, 80, 2341], [-2067, 80, 2341], [-2070, 80, 2342], [-2069, 80, 2342], [-2068, 80, 2342],
  [-2070, 81, 2341], [-2069, 81, 2341], [-2068, 81, 2341], [-2067, 81, 2341]
];

/** The site with the run's changes put back (`ledgeBurst`: the ledge's killing burst too, default) and every fire out. */
export function placeBefore17f(f: SiteFixture = readSite("17f-z17f-s7-gold"), opts: { ledgeBurst?: boolean } = {}): SiteFixture {
  const K = f.kept;
  const W = K.x1 - K.x0 + 1;
  const D = K.z1 - K.z0 + 1;
  const palette = f.palette.slice();
  const index = (state: string): number => {
    let i = palette.indexOf(state);
    if (i < 0) {
      i = palette.length;
      palette.push(state);
    }
    return i;
  };
  const cells = new Int32Array(W * (K.y1 - K.y0 + 1) * D);
  const at = (x: number, y: number, z: number): number => ((y - K.y0) * D + (z - K.z0)) * W + (x - K.x0);
  for (const [y, z, runs] of f.rows) for (const [dx, length, i] of runs) for (let k = 0; k < length; k++) cells[at(K.x0 + dx + k, y, z)] = i;
  const air = index("minecraft:air");
  for (let n = 0; n < cells.length; n++) if (/minecraft:(soul_)?fire\b/.test(palette[cells[n]])) cells[n] = air;
  const put = (list: ReadonlyArray<Cell>, state: string): void => {
    const i = index(state);
    for (const [x, y, z] of list) cells[at(x, y, z)] = i;
  };
  put(PILLAR_17F, "minecraft:air");
  put([...ARRIVAL_ORES_17F, ...VEIN_17F], "minecraft:nether_gold_ore");
  put([...CLIMB_DUG_17F, ...FIRST_BURST_17F, ...(opts.ledgeBurst === false ? [] : LEDGE_BURST_17F)], "minecraft:netherrack");
  const rows: SiteFixture["rows"] = [];
  for (let y = K.y0; y <= K.y1; y++) {
    for (let z = K.z0; z <= K.z1; z++) {
      const runs: Array<[number, number, number]> = [];
      for (let x = K.x0; x <= K.x1; x++) {
        const i = cells[at(x, y, z)];
        const last = runs[runs.length - 1];
        if (last && last[2] === i) last[1]++;
        else runs.push([x - K.x0, 1, i]);
      }
      rows.push([y, z, runs]);
    }
  }
  return { ...f, palette, rows, from: `${f.from}; the run's changes put back (gold17f.ts)` };
}

/** Where the run stood: the arrival out of the portal, the cavern's floor where the model's climb began, the shelf after the ball. */
export const PORTAL_17F = { x: -2040.5, y: 68, z: 2353.5 };
export const FLOOR_17F = { x: -2064.5, y: 75, z: 2353.5 };
export const SHELF_17F = { x: -2072.5, y: 83, z: 2338.5 };
/** The roof vein's ore the model went for, the floor's ore it went for after, the ghast that shot the bot off the ledge. */
export const ROOF_ORE_17F = { x: -2076, y: 88, z: 2336 };
export const FLOOR_ORE_17F = { x: -2065, y: 77, z: 2385 };
export const GHAST_17F = { x: -2059.1, y: 81.2, z: 2347.6 };

// 14t: the place of z14h-s5's drowning (line a1f6ae18, server 5, 102.2 min). Two fixtures of one box (x -16840..-16800,
// y 20..60, z 7436..7466), both read with regionSite.ts: 14t-z14h-s5-cave from a copy of server 5's world after the run
// (the place at the death), 14t-z14h-s5-pristine from server 10, where the seed generated the same chunks fresh (never
// visited there before; the two differ in 280 cells, every one a cell the run dug, filled or flooded). An aquifer, a
// flooded cave from y 35 to 48 under a ceiling of rock at y 49 (a pocket of it to y 56 over the ceiling at x -16822..-16816),
// no air over any of its water within 8000 cells; a dry cave under it (y 22 to 35); five bubble columns over magma (y 39
// and 40) at x -16827..-16825, z 7444..7445, from y 41 to the ceiling.
// floodedCave14t.itest.ts lays them, floodedCave14t.test.ts reads them.
import type { SiteFixture } from "./fixtures/dumpSite";
import { siteCells } from "./siteFixture";

/** Where gatherFood's climb stopped (74.8 min): the feet at (-16819, 38, 7452) on rock, dry. */
export const POCKET_SPOT = { x: -16818.5, y: 38, z: 7452.5 };
/** The model's goTo target of 75.0 min, a cell of the flooded cave beside the pocket (the two cells between dug by the opening). */
export const OPEN_TARGET = { x: -16821, y: 38, z: 7452 };
/** The last air reaction's start (-18.1 s): under the ceiling at the flooded cave's top, 8 over the pocket's last cell of air. */
export const LAST_SPOT = { x: -16822.9, y: 47.2, z: 7452.5 };
/**
 * 14y: where the run's last reaction looked for its door (-8.9 s, the `recentre_kept` of airFromDoor's stop): drifted east
 * under the ceiling over the rock at (-16820, 40, 7452), 6.2 under the feet, the air at 0 and the health 17.8.
 */
export const ABOVE_SPOT = { x: -16819.8, y: 47.2, z: 7452.5 };
/** The pocket's last cell of air the air reactions swam to (the run's "nearest air at (-16819, 39, 7451)"). */
export const LAST_AIR = { x: -16818.5, y: 38.2, z: 7451.5 };
/** The door's floor in the cave's upper pocket where the reaction of -244.5 s had its door refused, the bot on it. */
export const DOOR_SPOT = { x: -16817.9, y: 50.2, z: 7452.5 };
/** The top cell of the bubble column over magma nearest the run's way (the observation's "bubble_column ... @-16825,47,7445"). */
export const COLUMN_SPOT = { x: -16825.5, y: 47, z: 7445.5 };
/** At the surface over the place by the run's bed (its respawn point): the bot waits there while the place is laid. */
export const DRY_SPOT = { x: -16816.5, y: 64, z: 7449.5 };

/** The cells at y 36 and over that the run dug before the opening (state records at -2334 to -2283 s, and the climb's). */
const DUG_BEFORE: Array<[number, number, number]> = [
  // A passage north of the pocket up from the dry cave (-2334 to -2283 s before the death).
  [-16817, 36, 7447], [-16816, 36, 7447], [-16820, 36, 7448], [-16819, 36, 7448], [-16818, 36, 7448], [-16817, 36, 7448], [-16820, 36, 7449],
  [-16817, 37, 7447], [-16816, 37, 7447], [-16820, 37, 7448], [-16819, 37, 7448], [-16818, 37, 7448], [-16817, 37, 7448], [-16819, 37, 7449],
  // gatherFood's climb (74.8 min): over its pillar at z 7450 to the feet at 37, a step to z 7451, up to the feet at 38 at z 7452.
  [-16819, 37, 7450], [-16819, 38, 7450], [-16819, 37, 7451], [-16819, 38, 7451], [-16819, 38, 7452], [-16819, 39, 7452]
];

/**
 * The place before the opening (75.0 min, the model's goTo): under y 36 as the run left it (nothing there changed after,
 * the bot never went lower again), from y 36 up as the seed made it but for the cells the run had dug by then (the
 * passage north of the pocket, the climb's pocket and its pillar's top at (-16819, 36, 7450)) and the stair down from the
 * surface it came by at the start (x -16815..-16806, y 50 to 60). The doors, cobblestone and flooded cells of the 27
 * minutes after are not in it.
 */
export function beforeTheOpening(death: SiteFixture, pristine: SiteFixture): SiteFixture {
  const was = new Map<string, string>();
  for (const { p, state } of siteCells(pristine)) was.set(`${p.x},${p.y},${p.z}`, state);
  const state = new Map<string, string>();
  for (const { p, state: s } of siteCells(death)) {
    const key = `${p.x},${p.y},${p.z}`;
    const stair = p.y >= 50 && p.z >= 7444 && p.z <= 7445 && p.x >= -16817 && p.x <= -16806;
    state.set(key, p.y < 36 || stair ? s : (was.get(key) ?? s));
  }
  for (const [x, y, z] of DUG_BEFORE) state.set(`${x},${y},${z}`, "minecraft:air");
  state.set("-16819,36,7450", "minecraft:cobblestone");
  return rebuild(death, state, "before the opening (14t)");
}

/** A block that falls when nothing holds it up. */
const FALLS = /^minecraft:(gravel|sand|red_sand|suspicious_gravel|suspicious_sand)\b/;
/** What holds no falling block up. */
const HOLDS_NOTHING = /^minecraft:(water|air|cave_air|bubble_column|lava)\b/;

/**
 * The place for laying with commands: the gravel (and sand) with water or air under it as stone. The world generated a
 * ceiling of gravel over the flooded cave's top (y 49 at x -16819..-16814, z 7443..7451) and the run left it so (the
 * observations to the end: "gravel 40 @-16819,49,7450"); laid by commands, the water set under it updates it and it falls
 * through the water, and the cave's top gets cells of air there that the run's had not (14t's first drill: goTo's look at
 * the water found its surface there, and the column's swim its air). Both are solid ceilings to the body.
 */
export function forLaying(site: SiteFixture): SiteFixture {
  const state = new Map<string, string>();
  for (const { p, state: s } of siteCells(site)) state.set(`${p.x},${p.y},${p.z}`, s);
  for (const [key, s] of state) {
    if (!FALLS.test(s)) continue;
    const [x, y, z] = key.split(",").map(Number);
    const under = state.get(`${x},${y - 1},${z}`);
    if (under && HOLDS_NOTHING.test(under)) state.set(key, "minecraft:stone");
  }
  return rebuild(site, state, "the gravel over water or air as stone, for laying (14t)");
}

function rebuild(site: SiteFixture, state: Map<string, string>, note: string): SiteFixture {
  const K = site.kept;
  const palette: string[] = [];
  const index = new Map<string, number>();
  const rows: SiteFixture["rows"] = [];
  for (let y = K.y0; y <= K.y1; y++) {
    for (let z = K.z0; z <= K.z1; z++) {
      const runs: Array<[number, number, number]> = [];
      let last = -1;
      for (let x = K.x0; x <= K.x1; x++) {
        const s = state.get(`${x},${y},${z}`) ?? "minecraft:air";
        let i = index.get(s);
        if (i === undefined) {
          i = palette.length;
          palette.push(s);
          index.set(s, i);
        }
        if (i === last) runs[runs.length - 1][1]++;
        else runs.push([x - K.x0, 1, i]);
        last = i;
      }
      rows.push([y, z, runs]);
    }
  }
  return { ...site, from: `${site.from}; ${note}`, palette, rows };
}

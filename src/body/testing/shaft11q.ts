// 11q: the place of z11a-s7's flooded shaft (fixture 11q-z11a-s7-shaft, regionSite.ts on a copy of server 7's region file
// after the run, its death world) as it was at 49.1 min, before the model's mc.goTo({x:16442, y:50, z:774}): the iron
// level's strip-mine tunnel at y 17 to 18 along x 16442, solid rock over it, and the aquifer's pocket of still water whose
// foot is at (16442, 48, 774) in the column over the bot (a thin sheet of sources sloping from y 46 at x 16427 to y 55 at
// x 16445, closed in rock, no air over it). The 74 minutes after it dug and filled the rock round the column
// (x 16439..16446, z 770..777): those cells go back to rock, the pocket's sources stay as the region file has them.
// floodShaft11q.itest.ts lays it, floodShaft11q.test.ts reads it.
import type { SiteFixture } from "./fixtures/dumpSite";
import { siteCells } from "./siteFixture";

/** The column the goTo's tower climbed, and the tunnel's floor cell the bot stood on (its feet at y 17). */
export const SHAFT = { x: 16442, z: 774 };
export const TUNNEL_Y = 17;
/** Where the tower stopped (the feet) when the goTo's leg ran out of time, and the pocket's foot over it in that column. */
export const TOWER_TOP_Y = 41;
export const POCKET_FOOT_Y = 48;

/** The box round the column the run dug in and filled again after 49.1 min. */
const DUG = { x0: 16439, x1: 16446, z0: 770, z1: 777, y0: 12, y1: 60 };

const inDug = (x: number, y: number, z: number): boolean => x >= DUG.x0 && x <= DUG.x1 && z >= DUG.z0 && z <= DUG.z1 && y >= DUG.y0 && y <= DUG.y1;

/** A cell the run made: air it dug, water that ran in, cobblestone and doors it set (a pocket's source is the world's). */
function made(state: string): boolean {
  if (/^minecraft:(air|cave_air|cobblestone|spruce_door|crafting_table)\b/.test(state)) return true;
  return /^minecraft:water\[level=([1-9]|1[0-5])\]$/.test(state);
}

/** The place before the tower: the dug box back to stone but for the pocket's sources and the tunnel's two cells high along x 16442. */
export function beforeTheTower(site: SiteFixture): SiteFixture {
  const state = new Map<string, string>();
  for (const { p, state: s } of siteCells(site)) {
    let v = s;
    if (inDug(p.x, p.y, p.z)) {
      const tunnel = p.x === SHAFT.x && (p.y === TUNNEL_Y || p.y === TUNNEL_Y + 1);
      if (tunnel) v = "minecraft:air";
      else if (p.y === TUNNEL_Y || p.y === TUNNEL_Y + 1) v = /^minecraft:cobblestone/.test(s) ? "minecraft:stone" : s;
      else if (made(s)) v = "minecraft:stone";
    }
    state.set(`${p.x},${p.y},${p.z}`, v);
  }
  return rebuild(site, state, "before the tower (11q)");
}

/**
 * The moment the goTo's tower stopped: its pillar of cobblestone from the tunnel's floor up to the feet at TOWER_TOP_Y, the
 * column open over it to the cell over the head (the tower's last dig), solid rock between that and the pocket's foot.
 */
export function atTheTowerTop(site: SiteFixture): SiteFixture {
  const before = beforeTheTower(site);
  const state = new Map<string, string>();
  for (const { p, state: s } of siteCells(before)) state.set(`${p.x},${p.y},${p.z}`, s);
  for (let y = TUNNEL_Y; y < TOWER_TOP_Y; y++) state.set(`${SHAFT.x},${y},${SHAFT.z}`, "minecraft:cobblestone");
  for (let y = TOWER_TOP_Y; y <= TOWER_TOP_Y + 2; y++) state.set(`${SHAFT.x},${y},${SHAFT.z}`, "minecraft:air");
  return rebuild(before, state, "at the tower's top (11q)");
}

/**
 * The moment after the goTo's opening (50.2 min): the four cells from over the tower's head up to the pocket's foot dug
 * (the line's openingToward from the feet at y 41.1), the pocket's water falling down the column onto the bot at the top
 * of its pillar: water of level 8 from the pocket's foot down to the feet's cell, as the model read it at 50.9 min.
 */
export function theFloodedShaft(site: SiteFixture): SiteFixture {
  const top = atTheTowerTop(site);
  const state = new Map<string, string>();
  for (const { p, state: s } of siteCells(top)) state.set(`${p.x},${p.y},${p.z}`, s);
  for (let y = TOWER_TOP_Y; y < POCKET_FOOT_Y; y++) state.set(`${SHAFT.x},${y},${SHAFT.z}`, "minecraft:water[level=8]");
  return rebuild(top, state, "the shaft flooded (11q)");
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

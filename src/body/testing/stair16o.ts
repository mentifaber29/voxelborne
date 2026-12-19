// Round 16o (docs/phases/16o.md): z16f-s7's death place (line ad423e5a, server 7, 53.1 min, "slain by Zombie" at (-13687, 69,
// -1881)) as the fixture 16o-z16f-s7-stair, read offline from server 7's world saved after the death (world.z16f-s7-death's
// region files; the overworld x -13710 to -13665, y 55 to 90, z -1905 to -1860): the model's own mc.digDown stair at x -13688,
// one wide in dirt and stone, from the snow at the surface at z -1888 (feet 75) down along +z a step a block to its foot at
// z -1882 (feet 69), the step ahead (z -1881) not dug, rock over the foot's head. Nothing in it is the break-off's: its pillar
// dug none of its "3 of the ceiling" and placed no block (the death's cobblestone 395, as before it); the place is as the bot
// met it at the hand-over. Outside the box to the north the hill falls away.
//
// beforeTheStair: the place as the bot met it when the model's mc.digDown(60, { maxSteps: 30 }) began (3167.2 s, the bot at
// (-13687.5, 75, -1887.5) on the snow): the stair's 18 cells (three a step: the head room ahead, the cell ahead, the cell under
// it) filled again. Which were dirt and which stone is read from the run's inventory (dirt 0 to 10, the grass block's drop
// among them; cobblestone 387 to 395) and from the cells beside each one (x -13689 and x -13687): the five with dirt on both
// sides dirt, the four with stone on both sides stone; of the nine at the top, the grass block over the first step (its snow
// layer gone with it) and the dirt under the grass of the first three steps dirt, the rest stone, as the rock rises to the west.
import type { SiteFixture } from "./fixtures/dumpSite";
import { readSite } from "./siteFixture";

export const STAIR16O = "16o-z16f-s7-stair";
/** The stair's foot, the cell the bot died in (its feet at (-13687.5, 69, -1881.4)). */
export const STAIR_FOOT = { x: -13688, y: 69, z: -1882 };
/** Where the model's mc.digDown began (go_below's flight ended there): its feet on the snow at the surface. */
export const STAIR_TOP = { x: -13688, y: 75, z: -1888 };

const X = -13688;
/** The stair's cells as they were before it was dug (and the snow layer that fell with the grass under it). */
export const STAIR_CELLS: ReadonlyArray<{ x: number; y: number; z: number; state: string }> = [
  { x: X, y: 77, z: -1887, state: "minecraft:snow[layers=1]" },
  { x: X, y: 76, z: -1887, state: "minecraft:grass_block[snowy=true]" },
  { x: X, y: 75, z: -1887, state: "minecraft:dirt" },
  { x: X, y: 74, z: -1887, state: "minecraft:stone" },
  { x: X, y: 75, z: -1886, state: "minecraft:dirt" },
  { x: X, y: 74, z: -1886, state: "minecraft:stone" },
  { x: X, y: 73, z: -1886, state: "minecraft:stone" },
  { x: X, y: 74, z: -1885, state: "minecraft:dirt" },
  { x: X, y: 73, z: -1885, state: "minecraft:stone" },
  { x: X, y: 72, z: -1885, state: "minecraft:stone" },
  { x: X, y: 73, z: -1884, state: "minecraft:stone" },
  { x: X, y: 72, z: -1884, state: "minecraft:stone" },
  { x: X, y: 71, z: -1884, state: "minecraft:dirt" },
  { x: X, y: 72, z: -1883, state: "minecraft:stone" },
  { x: X, y: 71, z: -1883, state: "minecraft:dirt" },
  { x: X, y: 70, z: -1883, state: "minecraft:dirt" },
  { x: X, y: 71, z: -1882, state: "minecraft:dirt" },
  { x: X, y: 70, z: -1882, state: "minecraft:dirt" },
  { x: X, y: 69, z: -1882, state: "minecraft:dirt" }
];

/** A copy of `fixture` with `cells` set to their states. */
export function withCells(fixture: SiteFixture, cells: ReadonlyArray<{ x: number; y: number; z: number; state: string }>): SiteFixture {
  const want = new Map(cells.map((c) => [`${c.x},${c.y},${c.z}`, c.state]));
  const K = fixture.kept;
  const palette = [...fixture.palette];
  const index = (state: string): number => {
    const i = palette.indexOf(state);
    return i >= 0 ? i : palette.push(state) - 1;
  };
  const rows: SiteFixture["rows"] = fixture.rows.map(([y, z, runs]) => {
    const flat: number[] = [];
    for (const [, length, i] of runs) for (let k = 0; k < length; k++) flat.push(i);
    for (let x = K.x0; x <= K.x1; x++) {
      const state = want.get(`${x},${y},${z}`);
      if (state) flat[x - K.x0] = index(state);
    }
    const out: Array<[number, number, number]> = [];
    flat.forEach((i, dx) => {
      const last = out[out.length - 1];
      if (last && last[2] === i) last[1]++;
      else out.push([dx, 1, i]);
    });
    return [y, z, out];
  });
  return { ...fixture, palette, rows };
}

/** The place when the model's digDown began: the fixture with the stair's cells filled again (a copy). */
export function beforeTheStair(fixture: SiteFixture = readSite(STAIR16O)): SiteFixture {
  return withCells(fixture, STAIR_CELLS);
}

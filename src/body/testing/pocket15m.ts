// Round 15m (docs/phases/15m.md): z15h-s10's death place (line 20e3637f, server 10, 268.4 min, "slain by Zombie" at (14532,
// 40, 15315)) as the fixture 15m-z15h-s10-pocket, read from server 10's world saved with save-all flush after the death
// (world.z15h-s10-death's region files; the overworld x 14510 to 14550, y 28 to 72, z 15295 to 15335): the bot's one-wide
// shaft down from the surface at (14528, 15317), y 63 to 44, into a closed cave; its pocket at y 40 (feet), 50 cells the bot
// could walk to, the floor beside it a block higher to the north-west (y 41) and a cave rising north to y 45. The crafting
// table at (14528, 40, 15316) is the arm_up's of 268.04, there when the break-off began. Three blocks are the break-off's own
// and not there when it began (beforeTheBreakOff takes them out): the pillar's first block at (14529, 40, 15314) (268.237, "up
// to 1") and the walls' east side at (14532, 40, 15314) and (14532, 41, 15314) (bunker after the pillar, "east 2 to place",
// the cobblestone 37 to 35 between the last state and the death).
import type { SiteFixture } from "./fixtures/dumpSite";
import { readSite } from "./siteFixture";

export const POCKET15M = "15m-z15h-s10-pocket";
/** The break-off's own blocks (the pillar's first, the walls' east side), air when it began. */
export const BREAK_OFF_BLOCKS: ReadonlyArray<{ x: number; y: number; z: number }> = [
  { x: 14529, y: 40, z: 15314 },
  { x: 14532, y: 40, z: 15314 },
  { x: 14532, y: 41, z: 15314 }
];

/** The place as the bot met it at the break-off (268.226): the fixture with the break-off's own blocks air again (a copy). */
export function beforeTheBreakOff(fixture: SiteFixture = readSite(POCKET15M)): SiteFixture {
  const gone = new Set(BREAK_OFF_BLOCKS.map((c) => `${c.x},${c.y},${c.z}`));
  const K = fixture.kept;
  const palette = [...fixture.palette];
  let air = palette.indexOf("minecraft:air");
  if (air < 0) air = palette.push("minecraft:air") - 1;
  const rows: SiteFixture["rows"] = fixture.rows.map(([y, z, runs]) => {
    const flat: number[] = [];
    for (const [, length, i] of runs) for (let k = 0; k < length; k++) flat.push(i);
    for (let x = K.x0; x <= K.x1; x++) if (gone.has(`${x},${y},${z}`)) flat[x - K.x0] = air;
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

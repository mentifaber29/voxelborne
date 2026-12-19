// Round 12r (docs/phases/12r.md): z11j-s4's death place (2026-11-27, 263 min, server 4, "slain by Zombie") as the fixture
// 12r-z11j-s4-cave, read after the run from server 4's region files (the overworld x 1320 to 1385, y 20 to 72, z -8810 to
// -8730): the cave the flight from a creeper went into at y 56, the one-wide ledge at y 50 along the pit's north-east wall,
// the pit 13 deep under it (its floor at y 36), and the cave below where the zombies, a zombie villager and the creepers
// met the bot. The place as the run left it but for the run's own water: the fall reflex's bucket, poured 3 ticks before
// the landing against a block beside it (its source at (1344, 38, -8744)), ran down the pit's floor to the west; it was not
// there when the bot slid off the ledge (beforeTheFall takes it out). Not put back: two creeper blasts' craters in the cave
// at about (1348, 40, -8743) and (1349, 41, -8749), and a block the bot dug there.
import type { SiteFixture } from "./fixtures/dumpSite";
import { readSite } from "./siteFixture";

export const CAVE12R = "12r-z11j-s4-cave";
/** The bucket's source the run left (the fall reflex's pour at the landing). */
export const BUCKET_SOURCE = { x: 1344, y: 38, z: -8744 };

/** The cells of the bucket's water (pure): the source and the water joined to it (6 ways), as "x,y,z". */
export function bucketWater(fixture: SiteFixture): Set<string> {
  const K = fixture.kept;
  const W = K.x1 - K.x0 + 1;
  const D = K.z1 - K.z0 + 1;
  const cells = new Int32Array(W * (K.y1 - K.y0 + 1) * D).fill(-1);
  for (const [y, z, runs] of fixture.rows) for (const [dx, length, i] of runs) for (let k = 0; k < length; k++) cells[((y - K.y0) * D + (z - K.z0)) * W + dx + k] = i;
  const water = (x: number, y: number, z: number): boolean => {
    if (x < K.x0 || x > K.x1 || y < K.y0 || y > K.y1 || z < K.z0 || z > K.z1) return false;
    const i = cells[((y - K.y0) * D + (z - K.z0)) * W + (x - K.x0)];
    return i >= 0 && fixture.palette[i].startsWith("minecraft:water");
  };
  const out = new Set<string>();
  const s = BUCKET_SOURCE;
  if (!water(s.x, s.y, s.z)) return out;
  const queue = [[s.x, s.y, s.z]];
  out.add(`${s.x},${s.y},${s.z}`);
  while (queue.length > 0) {
    const [x, y, z] = queue.shift()!;
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const key = `${x + dx},${y + dy},${z + dz}`;
      if (out.has(key) || !water(x + dx, y + dy, z + dz)) continue;
      out.add(key);
      queue.push([x + dx, y + dy, z + dz]);
    }
  }
  return out;
}

/** The place as the bot met it: the fixture with the bucket's water air again (a copy). */
export function beforeTheFall(fixture: SiteFixture = readSite(CAVE12R)): SiteFixture {
  const gone = bucketWater(fixture);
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

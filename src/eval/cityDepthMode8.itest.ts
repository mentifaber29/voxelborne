// Round mode8 (docs/phases/mode8.md): at what height an ancient city's floor lies, at mode4's five cities of the tests' seed.
// The bot a spectator over each city's middle; the blocks within 64 across read from -64 to -16: the city's frame of
// reinforced deepslate (lowest and highest cell), its sculk shriekers (heights), and the cells to stand on whose floor is
// a block the city is built of (deepslate tiles and bricks, polished deepslate, their slabs, stairs and cracked kinds;
// sculk over them counted as the city's too where a city block lies under it), by height. It holds the heights the deep
// dark's pack tells the model (packs/deep_dark.md): the streets at -50, the frame from -35 to -28, the shriekers mostly
// from -51 to -45.
//
//   npm run test:file -- src/eval/cityDepthMode8.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { openArena, type Arena } from "../body/testing/arena";
import { sleep } from "../body/testing/helpers";

let arena: Arena;
before(async () => {
  arena = await openArena("Mode8DepthBot");
});
after(async () => {
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.close();
});

const world = (command: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${command}`);

/** mode4's five cities of the tests' seed, A to E (their middles; docs/phases/mode4.md, section 2). */
const CITIES: Array<{ name: string; x: number; z: number }> = [
  { name: "A", x: -13616, z: -2560 },
  { name: "B", x: -13248, z: -320 },
  { name: "C", x: -12160, z: -4208 },
  { name: "D", x: -16480, z: -3456 },
  { name: "E", x: -15648, z: -4032 }
];

const CITY_BLOCK = /^(cracked_)?(deepslate_(tiles?|bricks?)|polished_deepslate)(_slab|_stairs|_wall)?$|^(cracked_)?deepslate_(tile|brick)s?$|^chiseled_deepslate$/;
const OPEN = new Set(["air", "cave_air", "sculk_vein", "light", "candle", "soul_lantern", "lantern"]);

test("mode8 depth: the floor, the frame and the shriekers of five ancient cities by height", async () => {
  await arena.cmd("gamemode spectator {bot}");
  const bot = arena.bot;
  const out: Record<string, unknown> = {};
  for (const city of CITIES) {
    await world(`tp {bot} ${city.x} -40 ${city.z}`);
    await sleep(9000);
    const name = (x: number, y: number, z: number): string => bot.blockAt(new Vec3(x, y, z), false)?.name ?? "unloaded";
    let frameLo = Infinity;
    let frameHi = -Infinity;
    const shriekers: number[] = [];
    const floors = new Map<number, number>();
    let unloaded = 0;
    for (let x = city.x - 64; x <= city.x + 64; x++) {
      for (let z = city.z - 64; z <= city.z + 64; z++) {
        let below = name(x, -65, z);
        let here = name(x, -64, z);
        for (let y = -64; y <= -16; y++) {
          const over = name(x, y + 1, z);
          if (here === "unloaded") unloaded++;
          if (here === "reinforced_deepslate") [frameLo, frameHi] = [Math.min(frameLo, y), Math.max(frameHi, y)];
          if (here === "sculk_shrieker") shriekers.push(y);
          // A cell to stand on: open at the feet and the head, the floor a city block (or sculk over one).
          if (OPEN.has(here) && OPEN.has(over) && (CITY_BLOCK.test(below) || (below === "sculk" && CITY_BLOCK.test(name(x, y - 2, z))))) floors.set(y, (floors.get(y) ?? 0) + 1);
          below = here;
          here = over;
        }
      }
    }
    const byHeight = [...floors.entries()].sort((a, b) => b[1] - a[1]);
    const total = byHeight.reduce((a, [, n]) => a + n, 0);
    const sorted = [...floors.entries()].sort((a, b) => a[0] - b[0]);
    shriekers.sort((a, b) => a - b);
    const low = shriekers.filter((y) => y >= -51 && y <= -45).length;
    out[city.name] = {
      shriekersLow: low,
      frame: Number.isFinite(frameLo) ? [frameLo, frameHi] : null,
      shriekers: shriekers.length ? { n: shriekers.length, lo: shriekers[0], hi: shriekers[shriekers.length - 1], median: shriekers[Math.floor(shriekers.length / 2)] } : null,
      floorCells: total,
      floorTop: byHeight.slice(0, 5),
      floorRange: sorted.length ? [sorted[0][0], sorted[sorted.length - 1][0]] : null,
      unloaded
    };
    console.log(`MEASURE mode8 depth ${city.name} ${JSON.stringify(out[city.name])}`);
    assert.equal(unloaded, 0, `${city.name}: every block read`);
    assert.equal(byHeight[0]?.[0], -50, `${city.name}: the streets at -50, the most of the city's floor`);
    assert.deepEqual([frameLo, frameHi], [-35, -28], `${city.name}: the centre's frame`);
    assert.ok(low * 2 > shriekers.length, `${city.name}: most shriekers from -51 to -45 (${low} of ${shriekers.length})`);
  }
  await world(`tp {bot} ${arena.origin.x} ${arena.origin.y} ${arena.origin.z}`);
});

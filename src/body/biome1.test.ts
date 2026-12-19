import assert from "node:assert/strict";
import { test } from "node:test";
import { biomeAt, biomeName, cellBiome, hashStep, zoomedCell } from "./biome";

// biome1 (docs/phases/biome1.md): the biome at a block as the 1.21.11 client names it.

/**
 * Blocks and the cell the 1.21.11 game picks for them with these hashed seeds (x, y, z, then the cell in quarters), checked
 * against the game (no file of the game is here). A: the
 * hashed seed of the world of tobycm7-18, whose world seed is -4335884263419397911; B: the tests' world, mcagent-eval.
 */
const GAME_A: Array<[number, number, number, number, number, number]> = [[0,64,0,0,15,0],[-1,63,-1,-1,15,-1],[-3536,89,3800,-885,22,950],[2147,-60,-9999,536,-15,-2500],[12000,200,-12000,2999,49,-3000],[-30000000,319,29999999,-7500000,79,7499999],[79742,57,-6477,19935,14,-1620],[42177,-1,4980,10544,-1,1244],[65022,-17,-66103,16255,-4,-16526],[-41582,60,-58726,-10396,15,-14682],[94145,175,13375,23535,43,3343],[-54230,-56,-74311,-13557,-15,-18578],[69146,34,39846,17286,8,9961],[-4753,308,-82537,-1189,77,-20635]];
const GAME_B: Array<[number, number, number, number, number, number]> = [[0,64,0,0,16,0],[-1,63,-1,-1,15,-1],[-3536,89,3800,-885,22,950],[2147,-60,-9999,536,-15,-2501],[12000,200,-12000,3000,50,-3000],[-30000000,319,29999999,-7500001,79,7499999],[79742,57,-6477,19935,14,-1620],[42177,-1,4980,10544,0,1245],[65022,-17,-66103,16255,-5,-16526],[-41582,60,-58726,-10396,14,-14682],[94145,175,13375,23536,43,3343],[-54230,-56,-74311,-13558,-14,-18578],[69146,34,39846,17286,8,9961],[-4753,308,-82537,-1188,77,-20635]];
const SEED_A = BigInt.asIntN(64, 0xd1455e7e2b7eafadn);
const SEED_B = BigInt.asIntN(64, 0xb5b04c3088a82c4bn);

test("biome1: zoomedCell picks the cell the game picks, for two worlds' hashed seeds", () => {
  for (const [seed, rows] of [[SEED_A, GAME_A], [SEED_B, GAME_B]] as const) {
    for (const [x, y, z, qx, qy, qz] of rows) assert.deepEqual(zoomedCell(seed, { x, y, z }), { x: qx, y: qy, z: qz }, `${x} ${y} ${z}`);
  }
});

test("biome1: hashStep is Java's long arithmetic (wraps at 64 bits, signed)", () => {
  // state * (state * A + C) + value, wrapped to 64 bits: 1 * (1 * A + C) + 0.
  assert.equal(hashStep(1n, 0n), BigInt.asIntN(64, 6364136223846793005n + 1442695040888963407n));
  assert.ok(hashStep(-123456789n, 42n) >= -(2n ** 63n) && hashStep(-123456789n, 42n) < 2n ** 63n);
});

test("biome1: biomeName reads the registry by id, without the namespace; an unknown id is empty", () => {
  const registry = { biomes: { 0: { name: "badlands" }, 7: { name: "minecraft:desert" } } };
  assert.equal(biomeName(registry, 0), "badlands");
  assert.equal(biomeName(registry, 7), "desert");
  assert.equal(biomeName(registry, 8), "");
  assert.equal(biomeName(registry, -1), "");
  assert.equal(biomeName(undefined, 0), "");
});

/** A world of one loaded column (chunk 0, 0) whose cells are desert below y 64 and plains from there. */
function fakeBot(loaded = true) {
  const asked: Array<{ x: number; y: number; z: number }> = [];
  const bot = {
    registry: { biomes: { 3: { name: "desert" }, 40: { name: "plains" } } },
    game: { minY: -64, height: 384 },
    world: {
      getColumnAt: (p: { x: number; z: number }) => (loaded && p.x >= 0 && p.x < 16 && p.z >= 0 && p.z < 16 ? {} : null),
      getBiome: (p: { x: number; y: number; z: number }) => {
        asked.push({ x: p.x, y: p.y, z: p.z });
        return p.y < 64 ? 3 : 40;
      }
    }
  };
  return { bot: bot as unknown as Parameters<typeof cellBiome>[0], asked };
}

test("biome1: cellBiome reads the cell's biome from the loaded column, its height kept within the world's; none where nothing is loaded", () => {
  const { bot, asked } = fakeBot();
  assert.equal(cellBiome(bot, { x: 1, y: 10, z: 1 }), "desert");
  assert.equal(cellBiome(bot, { x: 1, y: 16, z: 1 }), "plains");
  // Above the world's top (quarter 79 is y 316) the top cell is read, as the game's chunk does.
  assert.equal(cellBiome(bot, { x: 1, y: 500, z: 1 }), "plains");
  assert.equal(asked[asked.length - 1].y, 316);
  // A cell outside the loaded column: nothing (the world's lookup would answer 0, a real biome's id).
  assert.equal(cellBiome(bot, { x: 9, y: 10, z: 1 }), "");
  assert.equal(cellBiome(fakeBot(false).bot, { x: 1, y: 10, z: 1 }), "");
});

test("biome1: biomeAt without a watched login reads the block's own cell", () => {
  const { bot } = fakeBot();
  assert.equal(biomeAt(bot, { x: 5.5, y: 40, z: 5.5 }), "desert");
  assert.equal(biomeAt(bot, { x: 5.5, y: 70, z: 5.5 }), "plains");
  assert.equal(biomeAt(bot, { x: 50, y: 70, z: 5 }), "");
});

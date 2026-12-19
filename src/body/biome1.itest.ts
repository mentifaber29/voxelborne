// Round biome1 (docs/phases/biome1.md): the client knows the biome at a block, as a player's F3 screen does. Every whole
// run of the cloud read "biome ," in its F3 line (137 of 137 lines in tobycm1-01, 345 of 345 in tobycm7-18): a block's
// `biome` is the empty biome on 1.21.11 (prismarine-block hands prismarine-biome the version object, not the registry).
// biome.ts reads the name from the chunk's biome id and the registry the server sent, the cell picked as the game
// picks it, with the login's hashed seed (what F3 shows and `execute if biome` tests; the arena watches the
// login for it as connectBot does).
//
// Three cases on a test server, no command for the bot's own knowledge (the commands only put it there and ask the
// server for the truth):
//  - "agrees": places of the tests' seed found by `locate biome` (a desert, a jungle, snowy slopes, a frozen ocean, a
//    warped forest and a soul sand valley in the Nether); at each, cells round the bot whose biome the client names are
//    asked of the server (`execute if biome <cell> <name>`): every one must pass, and the located biome must be among
//    them. The block's own `biome.name` is said beside it (the cause: "" before biome1).
//  - "desert": a box in the sky of grass with the biome desert set before the bot comes (the client takes no biome
//    change of a chunk it holds): gatherFood's biomeHere says "desert" and 24d2's desertNow holds with no barren ground
//    in sight.
//  - "warped": the same in the Nether's sky over the roof, netherrack with the biome warped forest: the F3 line names
//    it, and the warped forest's look (lookForWarped) notes a forest at the feet from the biome alone (no warped block
//    within the look's range in sight there).
// Run: npm run test:file -- src/body/biome1.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { biomeAt, biomeAtFeet } from "./biome";
import { biomeHere, desertNow } from "./gatherFood";
import { f3Info, OPEN, setPerception, VANILLA } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena, type Dim } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import { lookForWarped, resetWarpedForest, warpedSightings } from "./warpedForest";

let arena: Arena;

before(async () => {
  arena = await openArena("BiomeBot");
  useArena(arena);
  await arena.cmd("gamerule doMobSpawning false").catch(() => undefined);
  await arena.cmd("difficulty peaceful").catch(() => undefined);
});

after(async () => {
  await arena?.cmd("difficulty easy").catch(() => undefined);
  await arena?.cmd("gamerule doMobSpawning true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Where `locate biome` is asked from, far from the arena (8200, 8200) and from each other's answers. */
const PLACES: ReadonlyArray<{ dim: Dim; biome: string; from: { x: number; z: number } }> = [
  { dim: "overworld", biome: "desert", from: { x: -4000, z: 4000 } },
  { dim: "overworld", biome: "jungle", from: { x: 4000, z: -4000 } },
  { dim: "overworld", biome: "snowy_slopes", from: { x: -4000, z: -4000 } },
  { dim: "overworld", biome: "frozen_ocean", from: { x: 0, z: -9000 } },
  { dim: "the_nether", biome: "warped_forest", from: { x: -2000, z: 2000 } },
  { dim: "the_nether", biome: "soul_sand_valley", from: { x: 2000, z: -2000 } }
];

async function locate(dim: Dim, biome: string, from: { x: number; z: number }): Promise<{ x: number; y: number; z: number }> {
  const out = await arena.cmd(`execute in minecraft:${dim} positioned ${from.x} 64 ${from.z} run locate biome minecraft:${biome}`);
  const m = /\[(-?\d+), (~|-?\d+), (-?\d+)\]/.exec(out);
  if (!m) throw new Error(`locate biome ${biome} in ${dim}: ${out}`);
  return { x: Number(m[1]), y: m[2] === "~" ? 64 : Number(m[2]), z: Number(m[3]) };
}

/** The bot set down at a column (the surface, or under the Nether's roof), its chunks loaded on the client. */
async function setDown(dim: Dim, at: { x: number; z: number }): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 600 0 true");
  await arena.cmd("effect give {bot} minecraft:water_breathing 600 0 true");
  const spread = await inDim(dim, `spreadplayers ${at.x} ${at.z} 0 1 ${dim === "the_nether" ? "under 120 " : ""}false {bot}`);
  // No safe ground there (an ocean): dropped in from above, the water takes the fall.
  if (!/^Spread/i.test(spread)) await inDim(dim, `tp {bot} ${at.x + 0.5} ${dim === "the_nether" ? 100 : 120} ${at.z + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes(dim.replace("the_", "")) && Math.hypot(bot.entity.position.x - at.x, bot.entity.position.z - at.z) < 4, `in ${dim} at ${at.x}, ${at.z}`, 30000);
  await eventually(() => biomeAtFeet(bot) !== "", "the chunk loaded", 20000);
  await sleep(1500);
}

test("agrees: the client's biome is the server's at places of the tests' seed, in the overworld and the Nether", async (t) => {
  const bot = arena.bot;
  const lines: string[] = [];
  for (const place of PLACES) {
    const found = await locate(place.dim, place.biome, place.from);
    await setDown(place.dim, found);
    const feet = bot.entity.position.floored();
    const block = (bot.blockAt(feet) as unknown as { biome?: { name?: string } } | null)?.biome?.name;
    const names = new Map<string, number>();
    const disagree: string[] = [];
    let asked = 0;
    for (let dx = -16; dx <= 16; dx += 8) {
      for (let dz = -16; dz <= 16; dz += 8) {
        for (const dy of [-4, 0, 4]) {
          const c = feet.offset(dx, dy, dz);
          const name = biomeAt(bot, c);
          if (!name) continue;
          asked++;
          names.set(name, (names.get(name) ?? 0) + 1);
          const out = await inDim(place.dim, `execute if biome ${c.x} ${c.y} ${c.z} minecraft:${name}`);
          if (!/passed/i.test(out)) disagree.push(`${c.toString()} client ${name}, server: ${out}`);
        }
      }
    }
    lines.push(`${place.dim} ${place.biome} at ${found.x},${found.z}: feet ${biomeAtFeet(bot)}, block's own "${block ?? "?"}", ${asked} cells ${JSON.stringify(Object.fromEntries(names))}, ${disagree.length} disagree`);
    assert.ok(asked >= 40, `${place.biome}: only ${asked} cells with a known biome`);
    assert.deepEqual(disagree, [], `${place.biome}: the client and the server disagree`);
    assert.ok(names.has(place.biome), `${place.biome} not among the client's names here: ${JSON.stringify(Object.fromEntries(names))}`);
  }
  for (const line of lines) t.diagnostic(line);
});

/** A box in the sky of `floor`, its biome set while the bot is far, then the bot in its middle. */
async function skyBox(dim: Dim, centre: { x: number; y: number; z: number }, floor: string, biome: string): Promise<Vec3> {
  const bot = arena.bot;
  // The bot far off first: the client takes no biome change of a chunk it holds (mineflayer reads no chunks_biomes).
  await arena.reset();
  const { x, y, z } = centre;
  await inDim(dim, `forceload add ${x - 8} ${z - 8} ${x + 8} ${z + 8}`);
  await fillIn(dim, { x: x - 6, y: y - 2, z: z - 6 }, { x: x + 6, y: y + 4, z: z + 6 }, "minecraft:barrier");
  await fillIn(dim, { x: x - 5, y: y - 1, z: z - 5 }, { x: x + 5, y: y - 1, z: z + 5 }, `minecraft:${floor}`);
  await fillIn(dim, { x: x - 5, y, z: z - 5 }, { x: x + 5, y: y + 3, z: z + 5 }, "minecraft:air");
  const out = await inDim(dim, `fillbiome ${x - 8} ${y - 8} ${z - 8} ${x + 8} ${y + 8} ${z + 8} minecraft:${biome}`);
  if (!/biome/i.test(out)) throw new Error(`fillbiome: ${out}`);
  await inDim(dim, `forceload remove ${x - 8} ${z - 8} ${x + 8} ${z + 8}`);
  const start = new Vec3(x + 0.5, y, z + 0.5);
  await inDim(dim, `tp {bot} ${start.x} ${start.y} ${start.z}`);
  await eventually(() => String(bot.game.dimension).includes(dim.replace("the_", "")) && bot.entity.position.distanceTo(start) < 0.6 && bot.entity.onGround, "the bot in the box", 20000);
  await eventually(() => biomeAtFeet(bot) !== "", "the box's chunk loaded", 20000);
  return start;
}

test("desert: a box of grass in the sky with the biome desert: biomeHere says desert and 24d2's desertNow holds", async (t) => {
  const bot = arena.bot;
  await skyBox("overworld", { x: -12000, y: 250, z: 12000 }, "grass_block", "desert");
  const here = biomeHere(bot);
  t.diagnostic(`biomeHere ${here}, F3 ${f3Info(bot).biome}, the block's own "${(bot.blockAt(bot.entity.position.floored()) as unknown as { biome?: { name?: string } }).biome?.name}"`);
  assert.equal(here, "desert");
  assert.equal(f3Info(bot).biome, "desert");
  // No barren ground in sight (a grass floor): the biome alone makes the desert.
  assert.equal(desertNow([], here), true);
  assert.equal(desertNow([], ""), false);
});

test("warped: netherrack over the Nether's roof with the biome warped forest: the F3 line names it and lookForWarped notes the forest at the feet", async (t) => {
  const bot = arena.bot;
  setPerception(bot, VANILLA);
  try {
    const start = await skyBox("the_nether", { x: 12000, y: 200, z: -12000 }, "netherrack", "warped_forest");
    resetWarpedForest(bot);
    assert.equal(warpedSightings(bot).length, 0);
    const f3 = f3Info(bot).biome;
    const seen = lookForWarped(bot);
    t.diagnostic(`F3 ${f3}; sighting ${JSON.stringify(seen)}`);
    assert.equal(f3, "warped_forest");
    assert.ok(seen, "no forest noted");
    // Noted at the block under the feet: from the biome (no warped block is in sight up here).
    assert.equal(seen.block, "netherrack");
    assert.ok(Math.hypot(seen.at.x - start.x, seen.at.z - start.z) < 2, `noted at ${JSON.stringify(seen.at)}`);
  } finally {
    setPerception(bot, OPEN);
    resetWarpedForest(bot);
    await arena.reset();
  }
});

// Round biome2 (docs/phases/biome2.md): a whole run's spawn judged by the biomes round it, before the agent starts.
//
// The survey of spawnBiomes.ts on a real client, at places of the tests' seed that `locate biome` finds: snowy slopes
// (the place biome1 found all snowy slopes), a jungle and a plain. At each the bot is set down as a whole run's player
// is there (mineflayer's wait for its 5 by 5 chunks), the chunks of the survey's circle still missing then are counted
// (why the run waits for them, waitForSurveyGround), and after the wait:
//  - every column's biome the client names is asked of the server at the column's top block (`execute if biome`), a
//    sample of 120 of them: all must pass;
//  - the verdict: the snowy slopes are a new world, the plain is played; the jungle's shares are said (a jungle's edge
//    can go either way).
// The commands only put the bot there and ask the server for the truth: nothing of the survey is a command.
// Run: npm run test:file -- src/eval/biome2.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { openArena, type Arena } from "../body/testing/arena";
import { inDim, useArena } from "../body/testing/falls";
import { eventually, sleep } from "../body/testing/helpers";
import { biomeAtFeet } from "../body/biome";
import { SPAWN_RULES, chunksMissing, spawnVerdict, surveyGround, surveySpawn, waitForSurveyGround } from "./spawnBiomes";

let arena: Arena;

before(async () => {
  arena = await openArena("SpawnBot");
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

async function locate(biome: string, from: { x: number; z: number }): Promise<{ x: number; z: number }> {
  const out = await arena.cmd(`execute positioned ${from.x} 64 ${from.z} run locate biome minecraft:${biome}`);
  const m = /\[(-?\d+), (~|-?\d+), (-?\d+)\]/.exec(out);
  if (!m) throw new Error(`locate biome ${biome}: ${out}`);
  return { x: Number(m[1]), z: Number(m[3]) };
}

/** The bot set down on the surface of a column as a player who has just joined: mineflayer's chunks loaded, no more. */
async function setDown(at: { x: number; z: number }): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await arena.cmd("effect give {bot} minecraft:water_breathing 600 0 true");
  const spread = await inDim("overworld", `spreadplayers ${at.x} ${at.z} 0 1 false {bot}`);
  if (!/^Spread/i.test(spread)) await inDim("overworld", `tp {bot} ${at.x + 0.5} 120 ${at.z + 0.5}`);
  await eventually(() => Math.hypot(bot.entity.position.x - at.x, bot.entity.position.z - at.z) < 4, `at ${at.x}, ${at.z}`, 30000);
  await bot.waitForChunksToLoad();
  await eventually(() => biomeAtFeet(bot) !== "", "the chunk at the feet loaded", 20000);
}

const PLACES: ReadonlyArray<{ biome: string; from: { x: number; z: number }; verdict: "new_world" | "play" | null }> = [
  { biome: "snowy_slopes", from: { x: -4000, z: -4000 }, verdict: "new_world" },
  { biome: "jungle", from: { x: 4000, z: -4000 }, verdict: null },
  { biome: "plains", from: { x: 2000, z: 2000 }, verdict: "play" }
];

test("survey: the client's biomes round a spawn are the server's, the whole circle waited for, the verdict by the shares", async (t) => {
  const bot = arena.bot;
  for (const place of PLACES) {
    const found = await locate(place.biome, place.from);
    await setDown(found);
    const spawn = bot.entity.position.floored();
    const before = chunksMissing(bot, spawn).length;
    const started = Date.now();
    const missing = await waitForSurveyGround(bot, spawn);
    const waited = (Date.now() - started) / 1000;
    await sleep(500);
    const ground = surveyGround(bot, spawn);
    const survey = surveySpawn(bot, spawn);
    const verdict = spawnVerdict(survey, 1, SPAWN_RULES.tries);
    const known = ground.filter((c) => c.y !== null && c.biome !== "");
    const sample = known.filter((_, i) => i % Math.max(1, Math.floor(known.length / 120)) === 0).slice(0, 120);
    const disagree: string[] = [];
    for (const c of sample) {
      const out = await inDim("overworld", `execute if biome ${c.x} ${c.y} ${c.z} minecraft:${c.biome}`);
      if (!/passed/i.test(out)) disagree.push(`${c.x} ${c.y} ${c.z}: client ${c.biome}, server ${out}`);
    }
    t.diagnostic(`${place.biome} at ${found.x},${found.z} (spawn ${spawn.x},${spawn.y},${spawn.z}): ${before} chunks missing after mineflayer's wait, ${missing} after ${waited.toFixed(1)} s; ${survey.columns} columns, ${survey.unknown} unknown, avoided ${survey.avoided}, ${JSON.stringify(survey.shares)} -> ${verdict}; ${sample.length} asked, ${disagree.length} disagree`);
    assert.equal(missing, 0, `${place.biome}: chunks still missing`);
    assert.equal(survey.unknown, 0, `${place.biome}: columns not known`);
    assert.ok(sample.length >= 100, `${place.biome}: only ${sample.length} columns asked`);
    assert.deepEqual(disagree, [], `${place.biome}: the client and the server disagree`);
    assert.ok((survey.shares[place.biome] ?? 0) > 0, `${place.biome} not among the shares`);
    if (place.verdict) assert.equal(verdict, place.verdict, `${place.biome}: ${JSON.stringify(survey.groups)}`);
  }
});

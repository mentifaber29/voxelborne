// Round 7v on the server, the owner's word (2026-11-22): a bed of any 3 wool, not 3 of one colour
// (z1y-s7 on server 7 carried 2 white_wool and 1 black_wool and made no bed when night came). Vanilla wants 3 of
// one colour, so the body dyes the odd wool first (woolDye.ts, crafting.ts dyeWool): a bone made bone meal, the bone
// meal white dye, the dye and the odd wool one white wool; then the bed as before (nightBed.ts). The 4 strings'
// white wool is never the one made (the strings are the bow's). On the line (d29cd2a) no bed is made.
// Run with: npx tsx tools/coordinator/lockrun.ts <n> 7v -- npx tsx --test --test-concurrency=1 src/body/woolBed7v.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test, type TestContext } from "node:test";
import { forgetCaution } from "./caution";
import { inventoryCount } from "./items";
import { forgetBeds } from "./nightBed";
import { setSpawnPoint } from "./spawnCell";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);

before(async () => {
  arena = await openArena("WoolBedBot");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  delete process.env.BED_CARRY;
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  process.env.BED_CARRY = "always";
  await arena.cmd("weather clear");
  await arena.reset();
  forgetCaution(arena.bot);
  forgetBeds(arena.bot);
  setSpawnPoint(arena.bot, null);
});

const reflexLines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
const timeOfDay = (): number => arena.bot.time.timeOfDay;

async function night(ticks = 14000): Promise<void> {
  await arena.cmd(`time set ${ticks}`);
  await eventually(() => Math.abs(timeOfDay() - ticks) < 200, `time ${ticks} at the client`, 5000);
  forgetCaution(arena.bot);
}

/** The reflexes on until a sleep reaction ended in the morning (or `ms`), then off. */
async function sleepWatch(ms: number, cursor: number): Promise<string[]> {
  arena.body.reflexes.start();
  try {
    const until = Date.now() + ms;
    const slept = (): boolean => timeOfDay() < 12000 && arena.body.reflexes.reacting === null && reflexLines(cursor).some((l) => l.startsWith("sleep: "));
    while (Date.now() < until && !slept()) await sleep(250);
    await eventually(() => arena.body.reflexes.reacting === null, "the reaction over", 80000).catch(() => undefined);
  } finally {
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  return reflexLines(cursor);
}

describe("a bed of mixed wool (7v)", () => {
  test("z1y-s7's 2 white and 1 black wool, a bone, 4 string and 7 birch planks at night: the black dyed white (bone meal, white dye), the bed made, set down and slept in; the string kept", async (t: TestContext) => {
    await h.give("white_wool", 2);
    await h.give("black_wool", 1);
    await h.give("bone", 1);
    await h.give("string", 4);
    await h.give("birch_planks", 7);
    await h.give("stone_sword");
    await night();
    const cursor = arena.body.events.cursor();
    const lines = await sleepWatch(75000, cursor);
    const sleepLine = lines.find((l) => l.startsWith("sleep: ")) ?? "";
    t.diagnostic(`time ${timeOfDay()}; ${sleepLine.slice(0, 600)}; string ${inventoryCount(arena.bot, "string")}, bone_meal ${inventoryCount(arena.bot, "bone_meal")}, white_bed ${inventoryCount(arena.bot, "white_bed")}`);
    assert.match(sleepLine, /makings of a bed/);
    assert.match(sleepLine, /made 3 bone_meal, 1 white_dye, 1 black_wool dyed white with white_dye, a crafting table, a white_bed/);
    assert.match(sleepLine, /the night skipped/);
    assert.ok(timeOfDay() < 12000, `morning: ${timeOfDay()}`);
    assert.equal(inventoryCount(arena.bot, "string"), 4, "the dye recipe, not the 4 strings'");
    assert.equal(inventoryCount(arena.bot, "black_wool"), 0);
    assert.equal(inventoryCount(arena.bot, "bone_meal"), 2, "two of the bone's three left");
    assert.equal(inventoryCount(arena.bot, "white_bed"), 1, "the bed carried on (BED_CARRY=always)");
  });

  test("2 white and 1 red wool with a white dye (the data lists black wool for the dye's recipe; the game takes any colour): the red dyed white, the bed made", async (t: TestContext) => {
    await h.give("white_wool", 2);
    await h.give("red_wool", 1);
    await h.give("white_dye", 1);
    await h.give("oak_planks", 7);
    await h.give("stone_sword");
    await night();
    const cursor = arena.body.events.cursor();
    const lines = await sleepWatch(75000, cursor);
    const sleepLine = lines.find((l) => l.startsWith("sleep: ")) ?? "";
    t.diagnostic(`time ${timeOfDay()}; ${sleepLine.slice(0, 600)}`);
    assert.match(sleepLine, /made 1 red_wool dyed white with white_dye, a crafting table, a white_bed/);
    assert.match(sleepLine, /the night skipped/);
    assert.equal(inventoryCount(arena.bot, "red_wool"), 0);
    assert.equal(inventoryCount(arena.bot, "white_dye"), 0);
  });

  test("2 white and 1 black wool and nothing to dye with: no bed; the observation's Bed line says what would do it", async () => {
    await h.give("white_wool", 2);
    await h.give("black_wool", 1);
    await h.give("birch_planks", 7);
    await h.give("stone_sword");
    await night();
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    try {
      await sleep(8000);
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    assert.ok(!reflexLines(cursor).some((l) => l.startsWith("sleep: ")), reflexLines(cursor).join(" | "));
    const observation = await arena.body.runProgram("return mc.observe().bed ?? null;", { timeoutMs: 10000 });
    assert.equal(observation.value, "Bed: 2 white_wool and 1 black_wool: a bed wants 3 wool of one colour: one more white sheep, or a bone (bone meal, white dye) to dye the black_wool white; the body then makes the bed and sleeps itself.");
  });
});

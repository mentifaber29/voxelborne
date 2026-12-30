// Round wither1 (docs/phases/wither1.md): mc.fightWither whole, in survival mode with the reflexes on, in the natural rock of the
// tests' world at y -30. Commands hand out the kit, open the two cells the bot starts in and clear away what is left of the
// repetition before; everything else (the room dug, the T, the golem, the ingots, the star) is the bot's own. Each repetition
// has a place of its own, 96 blocks from the next. One MEASURE line a fight, with the wither's, the golem's and the bot's places
// (a: blocks from the bot's stand into the room, s: across, u: up).
// Env: WITHER1_REPS (default 3), WITHER1_KNOBS (JSON laid over witherFightKnobs), WITHER1_GOLEMS (the call's option), WITHER1_AT
// (the first repetition's number, for new ground), WITHER1_NAME (in the line), WITHER1_LIVE (a file the lines go to as they come).
// WITHER1_PLACE="x,z": there instead. WITHER1_STAR=second: the first call ends without the star, the second fetches it.
// WITHER1_DIFFICULTY (easy). WITHER1_WHOLE=1: the pumpkins not carved, shears beside them. WITHER1_FULL=1: every slot that is
// left holds what a run with a model carried when its star lay there (no free slot).
// Run: npm run test:file -- src/body/witherFightWither1.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import type { ActionError } from "./errors";
import { golemsNear } from "./golemBuild";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { fightWither, witherFightKnobs, witherWatch, type FightWitherResult } from "./witherFight";

const REPS = Number(process.env.WITHER1_REPS ?? 3);
const FIRST_AT = Number(process.env.WITHER1_AT ?? 0);
const NAME = process.env.WITHER1_NAME ?? "default";
const GOLEMS = process.env.WITHER1_GOLEMS ? Number(process.env.WITHER1_GOLEMS) : undefined;
const Y = -30;
Object.assign(witherFightKnobs, JSON.parse(process.env.WITHER1_KNOBS ?? "{}"));

let arena: Arena;
const { run, give } = arenaHelpers(() => arena);
before(async () => {
  arena = await openArena("Wither1Fight");
});
after(async () => {
  arena?.body.reflexes.stop();
  await clear().catch(() => undefined);
  await arena?.cmd("difficulty easy").catch(() => undefined);
  await arena?.close();
});

async function clear(): Promise<void> {
  for (const kind of ["wither", "iron_golem", "wither_skull", "item"]) await run(`kill @e[type=minecraft:${kind}]`);
}

const WHOLE = process.env.WITHER1_WHOLE === "1";
/** WITHER1_PLACE="x,z": the fight there instead (one repetition a server: its blasts stay). */
const PLACE = process.env.WITHER1_PLACE?.split(",").map(Number);
const DIFFICULTY = process.env.WITHER1_DIFFICULTY ?? "easy";
/** The ground of the last fight, kept loaded. */
let heldPlace = "";
async function start(rep: number): Promise<void> {
  const { bot } = arena;
  await clear();
  await arena.reset();
  const x = PLACE?.[0] ?? 12000 + 96 * (rep + FIRST_AT);
  const z = PLACE?.[1] ?? 12000;
  await arena.cmd(`difficulty ${DIFFICULTY}`);
  // The last place let go (not the arena's): after four dozen of them the server waited a minute for a new chunk and its watchdog ended it.
  if (heldPlace) await run(`forceload remove ${heldPlace}`);
  heldPlace = `${x - 32} ${z - 32} ${x + 32} ${z + 32}`;
  await run(`forceload add ${heldPlace}`);
  await sleep(1500);
  // The stand in rock of its own: one place lay in lava, and the bot burned before the call.
  await run(`fill ${x - 2} ${Y - 2} ${z - 2} ${x + 2} ${Y + 3} ${z + 2} minecraft:deepslate`);
  await run(`fill ${x} ${Y} ${z} ${x} ${Y + 1} ${z} minecraft:air`);
  await run(`setblock ${x} ${Y - 1} ${z} minecraft:deepslate`);
  await run(`tp {bot} ${x + 0.5} ${Y} ${z + 0.5}`);
  await run(`spawnpoint {bot} ${x} ${Y} ${z}`);
  await eventually(() => Math.abs(bot.entity.position.x - x) < 2 && bot.blockAt(bot.entity.position.offset(6, 0, 0)) !== null, "the start", 15_000);
  await arenaHelpers(() => arena).wearIron();
  await run("item replace entity {bot} weapon.offhand with minecraft:shield");
  for (const [item, n] of [["diamond_pickaxe", 1], ["iron_sword", 1], ["soul_sand", 4], ["wither_skeleton_skull", 3], ["iron_block", 12], [WHOLE ? "pumpkin" : "carved_pumpkin", 3], ["iron_ingot", 48], ["cooked_beef", 16], ["cobbled_deepslate", 32]] as const) await give(item, n);
  if (WHOLE) await give("shears", 1);
  if (process.env.WITHER1_FULL === "1") {
    const spoil = [["cobblestone", 162], ["sandstone", 65], ["sand", 12], ["granite", 5], ["andesite", 23], ["diorite", 2], ["dirt", 9], ["tuff", 23], ["gravel", 5], ["coal", 4], ["flint", 2], ["stick", 2], ["oak_log", 7], ["oak_planks", 2], ["water_bucket", 1], ["oak_boat", 1], ["crafting_table", 1], ["iron_pickaxe", 1], ["raw_gold", 2], ["mossy_cobblestone", 3], ["cobbled_deepslate", 250]] as const;
    for (const [item, n] of spoil) await give(item, n);
  }
  if (DIFFICULTY === "hard") for (let i = 0; i < 2; i++) await give("milk_bucket", 1);
  await sleep(1000);
}

test("wither1: refused in words above y 0 and short of what it takes, with nothing dug or set", { skip: PLACE !== undefined }, async () => {
  await start(-1);
  const { bot, body } = arena;
  await run("clear {bot} minecraft:iron_ingot");
  await eventually(() => inventoryCount(bot, "iron_ingot") === 0, "no ingots", 5000);
  await assert.rejects(fightWither(body.context()), (e: ActionError) => e.code === "missing_item" && /iron_ingot/.test(e.message));
  const x = 12000 + 96 * (FIRST_AT - 1);
  await run(`fill ${x - 1} 199 11999 ${x + 1} 199 12001 minecraft:stone`);
  await run(`tp {bot} ${x + 0.5} 200 12000.5`);
  await eventually(() => bot.entity.position.y > 190, "up there", 5000);
  await assert.rejects(fightWither(body.context()), (e: ActionError) => e.code === "cannot_place" && /deep below ground/.test(e.message));
  assert.equal(inventoryCount(bot, "soul_sand"), 4);
});

for (let rep = 0; rep < REPS; rep++) {
  test(`wither1 fight ${NAME} ${rep + 1}`, async () => {
    const { bot, body } = arena;
    await start(rep);
    assert.equal(bot.game.gameMode, "survival");
    body.reflexes.start();
    // The body's own chores with a new kit (armour, a meal) first, as Body.runProgram waits for them.
    await sleep(4000);
    const lines: string[] = [];
    if (process.env.WITHER1_STAR === "second") witherFightKnobs.starTries = 0;
    let deaths = 0;
    const onDeath = (): void => void deaths++;
    bot.on("death", onDeath);
    let starCut = false;
    witherWatch.on = (line) => {
      lines.push(line);
      // WITHER1_CUT=star: cut when the wither is dead and its star lies there; the next call goes for it.
      if (process.env.WITHER1_CUT === "star" && line.includes(" the star ") && !starCut) {
        starCut = true;
        body.interrupt("the test cuts it before the star");
      }
      // WITHER1_WITHERED: what a skull that gets through does on hard, once in every fight, by command.
      if (process.env.WITHER1_WITHERED && line.includes("goes in")) setTimeout(() => void run("effect give {bot} minecraft:wither 40 1").then((r) => witherWatch.on?.(`withered by command: ${r}`)), 3000);
      if (process.env.WITHER1_LIVE) fs.appendFileSync(process.env.WITHER1_LIVE, `${NAME} ${rep + FIRST_AT} ${line}\n`);
    };
    // What the body does by itself meanwhile: named among the lines.
    const onReaction = (data: { name?: string; why?: string }): void => witherWatch.on?.(`REACTION ${data.name}: ${String(data.why).slice(0, 100)}`);
    bot.on("reaction_start" as never, onReaction as never);
    const t0 = Date.now();
    let result: FightWitherResult | null = null;
    let error = "";
    try {
      // As the model calls it: a program in the sandbox, with what may interrupt one.
      // Cut (a mob met in the dig), it is called again, as the pack says; WITHER1_CUT cuts the first call after that many seconds.
      const cut = Number(process.env.WITHER1_CUT) ? setTimeout(() => body.interrupt("the test cuts it"), Number(process.env.WITHER1_CUT) * 1000) : undefined;
      const call = () => body.runProgram(`return await mc.fightWither(${GOLEMS ? `{ golems: ${GOLEMS} }` : ""});`, { timeoutMs: 600_000 });
      let r = await call();
      for (let again = 0; again < 3 && r.status === "interrupted" && deaths === 0; again++) {
        witherWatch.on?.(`CUT: ${r.error?.message.slice(0, 120)}`);
        r = await call();
      }
      clearTimeout(cut);
      if (process.env.WITHER1_STAR === "second" && r.status === "ok") {
        // star1: a call that ended without the star; the next goes for it alone, and summons nothing.
        const first = r.value as FightWitherResult;
        assert.equal(first.star, 0);
        assert.match(first.said, /lies at .*mc\.fightWither\(\) again goes for it alone/);
        witherFightKnobs.starTries = 5;
        r = await call();
      }
      if (r.status === "ok") result = r.value as FightWitherResult;
      else error = `${r.status} ${r.error?.code ?? ""}: ${r.error?.message ?? ""}`;
      // Left with the wither alive: is the bot safe where it went, for 20 s, its reflexes on?
      if (Object.values(bot.entities).some((w) => w.name === "wither" && w.isValid)) {
        await sleep(20_000);
        witherWatch.on?.(`20 s after the call: health ${bot.health.toFixed(1)}, deaths ${deaths}, at ${bot.entity.position.floored()}`);
      }
    } finally {
      witherWatch.on = null;
      bot.off("death", onDeath);
      bot.off("reaction_start" as never, onReaction as never);
      body.reflexes.stop();
    }
    console.log(`MEASURE wither1 fight ${NAME} ${JSON.stringify({ rep: rep + FIRST_AT, mode: bot.game.gameMode, difficulty: bot.game.difficulty, seconds: Math.round((Date.now() - t0) / 1000), deaths, health: bot.health, ingotsUsed: 48 - inventoryCount(bot, "iron_ingot"), star: inventoryCount(bot, "nether_star"), golemsLeft: golemsNear(bot).length, result, error, lines })}`);
    assert.equal(deaths, 0, "the bot lives");
    assert.ok(result?.killed, error);
    assert.equal(result.star, 1, "the nether star picked up");
  });
}

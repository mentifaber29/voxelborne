// Round 19h2 (docs/phases/19h2.md), a server test in the End as z1 meets it (the reset's island, its crystals standing, the
// vanilla perception): the observation's CRYSTALS line on a live bot follows what is carried, read from its real inventory
// (crystalBook.ts endMeansOf): z19a-s1's kit from 351 min (no pickaxe, no pillar block, 18 arrows and no bow) allows a death
// as the way back; the knob off (crystalsLineKnobs.noMeansDeath), and any one of the means (a bow, a tower's blocks, a
// pickaxe), 19h's words. Then the result as the model reads it (render.ts) at health 8 with no food: the End's NO FOOD words.
// Every line the record reads is printed as CRYSTALS19H2 {...}.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import { RconClient } from "../server/rcon";
import { loadEvalConfig } from "../eval/config";
import { connectBot, disconnect } from "../eval/runner";
import { prepareBot } from "../eval/setup";
import { renderProgramResult } from "../brain/render";
import { Body } from "./body";
import { NO_WAY_BACK_19H, crystalsLineKnobs } from "./crystalBook";
import { VANILLA, setPerception } from "./perception";

let bot: Bot;
let rcon: RconClient;
const trace = (): void => undefined;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);
const say = (what: string, data: Record<string, unknown>): void => console.log(`CRYSTALS19H2 ${JSON.stringify({ what, ...data })}`);

before(async () => {
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  bot = await connectBot({ ...config, botUsername: "EndWordsBot" });
  bot.on("error", () => undefined);
});

after(async () => {
  await prepareBot(bot, rcon, undefined, { x: 512, z: 512 }, trace).catch(() => undefined);
  await disconnect(bot);
  rcon?.close();
});

/** z19a-s1's kit at 424 min, as far as the means go: no pickaxe, no pillar block, 18 arrows and no bow, 6 string, 34 sticks, gravel and nylium. */
const Z19A_KIT = [
  { item: "minecraft:stone_sword", count: 1 },
  { item: "minecraft:water_bucket", count: 1 },
  { item: "minecraft:arrow", count: 18 },
  { item: "minecraft:string", count: 6 },
  { item: "minecraft:stick", count: 34 },
  { item: "minecraft:gravel", count: 12 },
  { item: "minecraft:warped_nylium", count: 5 },
  { item: "minecraft:iron_ingot", count: 1 }
];
const WEAR_IRON = ["head iron_helmet", "chest iron_chestplate", "legs iron_leggings", "feet iron_boots"].map((pair) => {
  const [slot, item] = pair.split(" ");
  return `item replace entity {bot} armor.${slot} with minecraft:${item}`;
});

/** On the ground at (x, z) of the island, standing. */
async function standAt(x: number, z: number): Promise<void> {
  await inEnd(`spreadplayers ${x} ${z} 0 1 false ${bot.username}`);
  for (let i = 0; i < 100 && !(bot.entity.onGround && Math.hypot(bot.entity.position.x - x, bot.entity.position.z - z) < 3); i++) await sleep(100);
  await sleep(1500);
}

/** A program's result's observation, as the model's call gets it. */
async function look(body: Body): Promise<{ line: string; rendered: string }> {
  const r = await body.runProgram("return 1", { timeoutMs: 10000 });
  return { line: (r.observation as { crystals?: string }).crystals ?? "", rendered: renderProgramResult(r, { events: [] }) };
}

const DEATH_ALLOWED = /Nothing you carry clears a crystal \(no pickaxe and none to be made, 0 of the 16 blocks a tower takes, 18 arrows and no bow\), and nothing in the End makes one: the dragon cannot be beaten from here, so a death is allowed now as the way back: you respawn in the overworld with nothing \(all you carry is lost\), restock there and come back through the end portal\.$/;

test("19h2: the live CRYSTALS line: z19a-s1's kit allows a death as the way back; the knob off and each means alone, 19h's words; the End's NO FOOD words", async () => {
  await prepareBot(bot, rcon, { end: {}, give: Z19A_KIT, commands: WEAR_IRON }, undefined, trace);
  setPerception(bot, VANILLA);
  for (const e of ["resistance 900 4", "fire_resistance 900 0"]) await rcon.send(`effect give ${bot.username} minecraft:${e} true`);
  await standAt(25, 0);
  const body = new Body(bot, { reflexes: false });
  try {
    const none = await look(body);
    say("z19a kit", { line: none.line });
    assert.match(none.line, /^CRYSTALS: \d+ of 10 pillars cleared/);
    assert.match(none.line, DEATH_ALLOWED);
    assert.ok(!none.line.includes(NO_WAY_BACK_19H));

    crystalsLineKnobs.noMeansDeath = false;
    const off = await look(body).finally(() => {
      crystalsLineKnobs.noMeansDeath = true;
    });
    say("knob off", { line: off.line });
    assert.ok(off.line.endsWith(NO_WAY_BACK_19H), off.line);

    for (const [item, count] of [["bow", 1], ["cobblestone", 16], ["stone_pickaxe", 1]] as const) {
      await rcon.send(`give ${bot.username} minecraft:${item} ${count}`);
      await sleep(800);
      const means = await look(body);
      say(`with ${item} ${count}`, { line: means.line.slice(-200) });
      assert.ok(means.line.endsWith(NO_WAY_BACK_19H), `${item}: ${means.line}`);
      await rcon.send(`clear ${bot.username} minecraft:${item}`);
      await sleep(800);
    }
    assert.match((await look(body)).line, DEATH_ALLOWED, "taken away again: the death allowed again");

    // Health 8, the bar at 6, nothing to eat: the End's NO FOOD words in the result the model reads.
    await rcon.send(`effect clear ${bot.username} minecraft:resistance`);
    await rcon.send(`damage ${bot.username} 12 minecraft:starve`);
    await rcon.send(`effect give ${bot.username} minecraft:hunger 60 255 true`);
    for (let i = 0; i < 100 && (bot.food ?? 20) > 6; i++) await sleep(200);
    await rcon.send(`effect clear ${bot.username} minecraft:hunger`);
    await rcon.send(`effect give ${bot.username} minecraft:resistance 900 4 true`);
    await sleep(500);
    const hungry = await look(body);
    const food = hungry.rendered.split("\n").find((l) => l.startsWith("NO FOOD")) ?? "";
    say("no food", { health: bot.health, food: bot.food, line: food });
    assert.match(food, /^NO FOOD, health [\d.]+\/20: health comes back only while the hunger bar is 18 or more \(it is \d+\), and the End has no food at all \(no animals, nothing grows on the island\): do not look for any here\. Keep the health you have: out of the dragon's path and its breath, away from endermen \(do not look at one\) and back from the island's edges\.$/);
    assert.doesNotMatch(hungry.rendered, /animals on the surface by day|in the Nether hoglins/);
  } finally {
    crystalsLineKnobs.noMeansDeath = true;
    body.reflexes.stop();
  }
});

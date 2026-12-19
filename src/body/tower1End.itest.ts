// Round tower1, part two (docs/phases/tower1.md, endStoneHold.ts) on the real island, the knob off (the line) and on: the
// End reset as g3 has it (10 crystals standing, the dragon flying), the bot west of the platform at (25, 0) in iron with an
// iron pickaxe and resistance, its reflexes off, the End run on; the model's program mc.collect("end_stone", 4) as
// g3-few-arrows' turn 13 of 2026-12-16 called it before its first tower, with 122 cobblestone carried. END_STONE_HOLD=off:
// it digs; on: refused with the words, nothing dug. With 20 cobblestone (fewer than the tallest tower and 32) it digs either
// way. Every line the record reads is printed as TOWER1END {...}. Run: npm run test:file -- src/body/tower1End.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import { RconClient } from "../server/rcon";
import { loadEvalConfig } from "../eval/config";
import { connectBot, disconnect } from "../eval/runner";
import { prepareBot } from "../eval/setup";
import { Body } from "./body";
import { setEndRun } from "./bowLock";
import { endStoneHoldKnobs } from "./endStoneHold";

let bot: Bot;
let rcon: RconClient;
const trace = (): void => undefined;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);
const say = (data: Record<string, unknown>): void => console.log(`TOWER1END ${JSON.stringify(data)}`);

before(async () => {
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  bot = await connectBot({ ...config, botUsername: "EndStoneBot" });
  bot.on("error", () => undefined);
});

after(async () => {
  endStoneHoldKnobs.hold = true;
  if (bot) setEndRun(bot, false);
  await prepareBot(bot, rcon, undefined, { x: 512, z: 512 }, trace).catch(() => undefined);
  await disconnect(bot);
  rcon?.close();
});

const WEAR_IRON = ["head iron_helmet", "chest iron_chestplate", "legs iron_leggings", "feet iron_boots"].map((pair) => {
  const [slot, item] = pair.split(" ");
  return `item replace entity {bot} armor.${slot} with minecraft:${item}`;
});

const endStone = (): number => bot.inventory.items().filter((i) => i.name === "end_stone").reduce((n, i) => n + i.count, 0);

/** The kit with `cobblestone` of it, the bot on the island's ground at (25, 0), standing. */
async function kitAt(cobblestone: number): Promise<void> {
  await rcon.send(`clear ${bot.username}`);
  for (const give of [`minecraft:iron_pickaxe 1`, `minecraft:cobblestone ${cobblestone}`, `minecraft:water_bucket 1`, `minecraft:cooked_beef 16`]) await rcon.send(`give ${bot.username} ${give}`);
  await inEnd(`spreadplayers 25 0 0 1 false ${bot.username}`);
  for (let i = 0; i < 100 && !(bot.entity.onGround && Math.hypot(bot.entity.position.x - 25, bot.entity.position.z) < 3); i++) await sleep(100);
  await sleep(1500);
}

async function dig(body: Body, label: string, cobblestone: number, hold: boolean): Promise<{ status: string; code?: string; message?: string; dug: number }> {
  endStoneHoldKnobs.hold = hold;
  await kitAt(cobblestone);
  const before = endStone();
  const r = await body.runProgram('await mc.collect("end_stone", 4, { maxDistance: 8 }); return mc.inventory().end_stone ?? 0;', { timeoutMs: 60000 });
  await sleep(500);
  const out = { status: r.status, code: r.error?.code, message: r.error?.message, dug: endStone() - before };
  say({ label, cobblestone, hold, ...out });
  return out;
}

test("tower1, part two: the model's mc.collect of end stone on the island with 122 cobblestone carried and 10 crystals standing: off digs, on waits; with 20 it digs", async () => {
  await prepareBot(bot, rcon, { end: {}, give: [], commands: WEAR_IRON }, undefined, trace);
  for (const e of ["resistance 900 4", "fire_resistance 900 0", "saturation 900 0"]) await rcon.send(`effect give ${bot.username} minecraft:${e} true`);
  setEndRun(bot, true);
  const body = new Body(bot, { reflexes: false });
  try {
    const off = await dig(body, "g3's turn 13, line", 122, false);
    assert.equal(off.status, "ok", JSON.stringify(off));
    assert.ok(off.dug >= 1, "the line digs");

    const on = await dig(body, "g3's turn 13, fix", 122, true);
    assert.equal(on.status, "error", JSON.stringify(on));
    assert.equal(on.code, "cannot_dig");
    assert.equal(on.dug, 0);
    assert.match(on.message ?? "", /no end stone dug now: 122 blocks for the towers carried, any kind of them builds a tower \(mc\.smashCrystal takes end stone first where carried\), and that is more than the tallest tower left takes from the island's ground \(44\) and 32 kept; use them first, dig end stone when fewer than 76 are left/);

    const few = await dig(body, "20 carried, fix", 20, true);
    assert.equal(few.status, "ok", JSON.stringify(few));
    assert.ok(few.dug >= 1, "too few carried: it digs");
  } finally {
    endStoneHoldKnobs.hold = true;
  }
});

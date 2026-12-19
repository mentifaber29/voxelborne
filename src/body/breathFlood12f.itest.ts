// Round 12f (docs/phases/12f.md): the flood round server 3's exit portal, and g3d-fix-3's death in it ("killed by Ender
// Dragon using magic"). Server 3's island carried 898 cells of water round the exit portal, from one stray source at
// (-3, 67, 0) beside it (an earlier test's or run's: the End's reset removed the kit's blocks and put the end stone back,
// never water; and a cell holding water is no cell of air to the reset's island read, so the holes the water stood in
// stayed dug too). In every g3 run of 11r's the bot met it; in g3d-fix-3 it stood in it at (4.3, 62, 5.7), at the foot of
// the dug steps down from the portal with the water running down them, when the sitting dragon's breath came: its walk out
// stopped in the water twice, the dig down was refused, the pathfinder ended in the cloud: 12 hits in 17 s.
//
// 1. The reset: the flood set again (its source, the water let run), the End reset run: no water left on the island.
// 2. The death's place: the flood set again after the reset, the dragon frozen (NoAI) high over the island, the bot in
//    the death's kit at the death's place, the breath's cloud at the death's (radius 5); resistance V (the hits are
//    counted as the seconds in the cloud's reach). The flood taken away at the end.
// The file imports nothing of round 12f: it runs on the line's tree as well. FLOOD12F_REPS (3).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { RconClient } from "../server/rcon";
import { loadEvalConfig } from "../eval/config";
import { connectBot, disconnect } from "../eval/runner";
import { prepareBot } from "../eval/setup";
import { Body } from "./body";

let bot: Bot;
let rcon: RconClient;
const trace = (): void => undefined;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);
const REPS = Number(process.env.FLOOD12F_REPS ?? 3);
const SOURCE = { x: -3, y: 67, z: 0 };
const STAND = { x: 4.3, y: 62, z: 5.7 };
const CLOUD = { x: 8.5, y: 63, z: 4.9, radius: 5 };
const LIMIT_MS = 25000;
const KIT = {
  end: { crystals: false },
  give: [
    { item: "minecraft:iron_sword", count: 1 },
    { item: "minecraft:diamond_pickaxe", count: 1 },
    { item: "minecraft:cooked_beef", count: 10 },
    { item: "minecraft:water_bucket", count: 1 }
  ]
};

before(async () => {
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  bot = await connectBot({ ...config, botUsername: "FloodTestBot" });
  bot.on("error", () => undefined);
});

after(async () => {
  await inEnd("kill @e[type=minecraft:area_effect_cloud,x=0,y=64,z=0,distance=..60]").catch(() => undefined);
  // The flood taken away again (in two fills: a fill changes at most 32768 blocks).
  await inEnd("fill -30 55 -30 30 75 0 minecraft:air replace minecraft:water").catch(() => undefined);
  await inEnd("fill -30 55 1 30 75 30 minecraft:air replace minecraft:water").catch(() => undefined);
  await inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {NoAI:0b}").catch(() => undefined);
  await prepareBot(bot, rcon, undefined, { x: 512, z: 512 }, trace).catch(() => undefined);
  await disconnect(bot);
  rcon?.close();
});

/** The flood again: its source beside the portal, the water let run down the island. */
async function flood(): Promise<void> {
  await inEnd(`setblock ${SOURCE.x} ${SOURCE.y} ${SOURCE.z} minecraft:water`);
  await sleep(20000);
}

/** The water round the portal, read from over the island's middle (the reset leaves the bot on the arrival platform). */
async function waterOverIsland(): Promise<number> {
  await rcon.send(`effect give ${bot.username} minecraft:slow_falling 30 0 true`);
  await inEnd(`tp ${bot.username} 0.5 100 20.5`);
  await sleep(5000);
  return waterRound();
}

/** The water cells round the portal as the client has them (30 out, 55 to 75 high). */
function waterRound(): number {
  let n = 0;
  for (let x = -30; x <= 30; x++) for (let z = -30; z <= 30; z++) for (let y = 55; y <= 75; y++) if (bot.blockAt(new Vec3(x, y, z), false)?.name === "water") n++;
  return n;
}

test("12f: the End reset takes away a flood left on the island (one source beside the portal, its water down the island)", async (t) => {
  await prepareBot(bot, rcon, KIT, undefined, trace);
  await flood();
  const before = await waterOverIsland();
  await prepareBot(bot, rcon, KIT, undefined, trace);
  const afterReset = await waterOverIsland();
  const said = `water round the portal: ${before} before the reset, ${afterReset} after it`;
  console.log(`FLOOD12F_RESET ${said}`);
  t.diagnostic(said);
  assert.ok(before >= 20, said);
  assert.equal(afterReset, 0, said);
});

function inReach(p: Vec3): boolean {
  const dy = p.y - CLOUD.y;
  if (dy <= -1.85 || dy >= 0.55) return false;
  return Math.hypot(p.x - CLOUD.x, p.z - CLOUD.z) <= CLOUD.radius + 0.3;
}

interface FloodRun {
  label: string;
  water: string;
  outAfter: number | null;
  inReach: number;
  end: { x: number; y: number; z: number };
  reactions: string[];
}

async function oneBreath(label: string): Promise<FloodRun> {
  await inEnd("kill @e[type=minecraft:area_effect_cloud,x=0,y=64,z=0,distance=..60]");
  await rcon.send(`effect clear ${bot.username} minecraft:slow_falling`);
  await rcon.send(`effect give ${bot.username} minecraft:resistance 120 4 true`);
  await rcon.send(`effect give ${bot.username} minecraft:instant_health 1 10 true`);
  await inEnd(`tp ${bot.username} ${STAND.x} ${STAND.y} ${STAND.z}`);
  const until = Date.now() + 8000;
  while (Date.now() < until && !(Math.abs(bot.entity.position.x - STAND.x) < 0.5 && Math.abs(bot.entity.position.z - STAND.z) < 0.5)) await sleep(100);
  await sleep(300);
  const cell = bot.entity.position.floored();
  const water = [0, 1].map((dy) => bot.blockAt(cell.offset(0, dy, 0))?.name).join("/") + ` at (${cell.x}, ${cell.y}, ${cell.z})`;
  const body = new Body(bot);
  body.reflexes.start();
  const cursor = body.events.cursor();
  await inEnd(`summon minecraft:area_effect_cloud ${CLOUD.x} ${CLOUD.y} ${CLOUD.z} {Radius:${CLOUD.radius}.0f,Duration:600,RadiusPerTick:0.0f,WaitTime:0,potion_contents:{potion:"minecraft:harming"},custom_particle:{type:"dragon_breath"}}`);
  const t0 = Date.now();
  let outAfter: number | null = null;
  let inMs = 0;
  let last = t0;
  try {
    while (Date.now() - t0 < LIMIT_MS) {
      await sleep(100);
      const now = Date.now();
      const p = bot.entity.position;
      if (inReach(p)) inMs += now - last;
      else if (outAfter === null) outAfter = (now - t0) / 1000;
      last = now;
      if (outAfter !== null && !inReach(p) && now - t0 > outAfter * 1000 + 3000) break;
    }
  } finally {
    body.interrupt("the test: the rep is over");
    body.reflexes.stop();
    await body.reflexes.settled();
    await inEnd("kill @e[type=minecraft:area_effect_cloud,x=0,y=64,z=0,distance=..60]");
  }
  const reactions = body.events
    .since(cursor)
    .filter((e) => e.type === "reflex")
    .map((e) => `${(e as { name: string }).name}: ${(e as { detail: string }).detail}`.slice(0, 700));
  const p = bot.entity.position;
  const run: FloodRun = { label, water, outAfter, inReach: Math.round(inMs / 100) / 10, end: { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, z: Math.round(p.z * 10) / 10 }, reactions };
  console.log(`FLOOD12F ${JSON.stringify(run)}`);
  return run;
}

test(`12f: g3d-fix-3's breath at the death's place, the flood set again after the reset: out of the cloud (${REPS} reps)`, async (t) => {
  await prepareBot(bot, rcon, KIT, undefined, trace);
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await rcon.send(`item replace entity ${bot.username} armor.${slot} with minecraft:${item}`);
  // The dragon out of it: frozen, high over the island's north (in loaded chunks: its AI is given back at the end).
  await inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {NoAI:1b}");
  await inEnd("tp @e[type=minecraft:ender_dragon] 0 130 -60");
  await flood();
  const runs: FloodRun[] = [];
  for (let i = 0; i < REPS; i++) runs.push(await oneBreath(`flood #${i + 1}`));
  const summary = { n: runs.length, out: runs.filter((r) => r.outAfter !== null).length, outAfter: runs.map((r) => r.outAfter), inReach: runs.map((r) => r.inReach) };
  console.log(`FLOOD12F_SUMMARY ${JSON.stringify(summary)}`);
  t.diagnostic(JSON.stringify(summary));
  assert.equal(summary.out, runs.length, JSON.stringify(runs.map((r) => ({ label: r.label, reactions: r.reactions }))));
  for (const r of runs) assert.ok(r.inReach <= 6, `${r.label}: ${r.inReach} s in the cloud's reach`);
});

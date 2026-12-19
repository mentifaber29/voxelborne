// Phase 4n, part A: where the sitting dragon's head and neck hurt, by phase, measured. Zombies with
// NoAI stand in a grid of cells beside the exit portal (undead: the breath's harming heals them, so
// what they lose is contact, 10 a hit), the bot further out on the same side for the dragon to turn
// to. The dragon lands of itself, then is held in each sitting phase in turn (6 scanning, 7 roaring,
// 5 breathing); each window's losses per cell, with the dragon's position and turn as the server
// has them. Nothing is asserted beyond the probes standing: this is the measurement A asks for.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { RconClient } from "../server/rcon";
import { loadEvalConfig } from "../eval/config";
import { connectBot, disconnect } from "../eval/runner";
import { prepareBot } from "../eval/setup";

let bot: Bot;
let rcon: RconClient;
const trace = (): void => undefined;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);
const numbers = (reply: string): number[] => [...reply.replace(/^.*entity data: /, "").matchAll(/-?\d+(\.\d+)?(E-?\d+)?/g)].map((m) => Number(m[0]));
const dragonData = async (path: string): Promise<number[]> => numbers(await inEnd(`data get entity @e[type=minecraft:ender_dragon,limit=1] ${path}`));
const SITTING = new Set([5, 6, 7]);

before(async () => {
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  bot = await connectBot({ ...config, botUsername: "ReachTestBot" });
  bot.on("error", () => undefined);
});

after(async () => {
  await inEnd("kill @e[tag=reachprobe]").catch(() => undefined);
  await prepareBot(bot, rcon, undefined, { x: 512, z: 512 }, trace).catch(() => undefined);
  await disconnect(bot);
  rcon?.close();
});

interface Probe {
  tag: string;
  cell: Vec3;
}

test("the sitting dragon's head and neck: where they hurt, landing and in each sitting phase", async (t) => {
  await prepareBot(bot, rcon, { end: { crystals: false } }, undefined, trace);
  for (const e of ["resistance 600 4", "fire_resistance 600 0"]) await rcon.send(`effect give ${bot.username} minecraft:${e} true`);
  // The bot out east on the island's ground: the dragon sitting turns to it.
  await inEnd(`tp ${bot.username} 14.5 70 0.5`);
  await sleep(3000);
  // Probes in every free cell of the grid east of the portal's middle (none inside a block: that hurts too).
  const probes: Probe[] = [];
  let n = 0;
  for (let x = 1; x <= 9; x++) {
    for (const z of [-2, 0, 2]) {
      for (let y = 61; y <= 69; y++) {
        const cell = new Vec3(x, y, z);
        const free = (p: Vec3): boolean => (bot.blockAt(p)?.boundingBox ?? "block") === "empty";
        if (!free(cell) || !free(cell.offset(0, 1, 0))) continue;
        const tag = `rp${n++}`;
        await inEnd(`summon minecraft:zombie ${x + 0.5} ${y} ${z + 0.5} {NoAI:1b,Silent:1b,PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["reachprobe","${tag}"],attributes:[{id:"minecraft:max_health",base:1024}],Health:1024f}`);
        probes.push({ tag, cell });
      }
    }
  }
  t.diagnostic(`${probes.length} probes`);
  assert.ok(probes.length > 40, `probes placed: ${probes.length}`);
  const health = async (): Promise<Map<string, number>> => {
    const m = new Map<string, number>();
    for (const p of probes) {
      const v = numbers(await inEnd(`data get entity @e[tag=${p.tag},limit=1] Health`))[0];
      m.set(p.tag, Number.isFinite(v) ? v : Number.NaN);
    }
    return m;
  };
  const report = (label: string, before: Map<string, number>, afterward: Map<string, number>, dragon: string): void => {
    const hurt = probes
      .map((p) => ({ p, loss: Math.round(((before.get(p.tag) ?? 0) - (afterward.get(p.tag) ?? 0)) * 10) / 10 }))
      .filter((x) => x.loss > 0.5)
      .map((x) => `(${x.p.cell.x},${x.p.cell.y},${x.p.cell.z}) ${x.loss}`);
    const lowest = Math.min(...probes.filter((p) => (before.get(p.tag) ?? 0) - (afterward.get(p.tag) ?? 0) > 0.5).map((p) => p.cell.y));
    t.diagnostic(`${label}: dragon ${dragon}; hurt ${hurt.length}${hurt.length ? `, lowest feet ${lowest}` : ""}: ${hurt.join(" ")}`);
  };
  const dragonNow = async (): Promise<string> => {
    const pos = await dragonData("Pos");
    const rot = await dragonData("Rotation");
    const phase = (await dragonData("DragonPhase"))[0];
    return `phase ${phase} at ${pos.map((v) => v.toFixed(2)).join(",")} yaw ${rot[0]?.toFixed(0)}`;
  };

  // Landing of itself.
  let h0 = await health();
  await inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:2}");
  const deadline = Date.now() + 90000;
  let landingSeen = "";
  while (Date.now() < deadline && !SITTING.has((await dragonData("DragonPhase"))[0])) {
    if ((await dragonData("DragonPhase"))[0] === 3) landingSeen = await dragonNow();
    await sleep(400);
  }
  assert.ok(SITTING.has((await dragonData("DragonPhase"))[0]), "it sat down");
  let h1 = await health();
  report("landing", h0, h1, `${landingSeen} -> ${await dragonNow()}`);
  // Each sitting phase, held 15 s.
  for (const phase of [6, 7, 5, 6]) {
    h0 = await health();
    const hold = setInterval(() => void inEnd(`data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:${phase}}`).catch(() => undefined), 1000);
    await inEnd(`data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:${phase}}`);
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      await sleep(5000);
      seen.push(await dragonNow());
    }
    clearInterval(hold);
    h1 = await health();
    report(`held in phase ${phase}`, h0, h1, seen.join(" | "));
  }
});

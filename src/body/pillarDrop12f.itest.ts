// Round 12f (docs/phases/12f.md), the owner's word of 2026-11-27 on g3f-fix-1 ("why does server 3 dig itself down the
// obsidian pillar? It has a water bucket and is to use it to come down, as it normally does, however high the obsidian
// tower"): on the tallest pillar's top after the last crystal, leave_height found "no open edge at hand with a landing
// inside the island" again and again, and the model dug the pillar down (mc.pillar(-30), mc.digDown(60)) into a shaft at 88,
// struck there through the blocks (20 to 13).
//
// The real island (the End reset, no crystals; the dragon frozen high over the island's north): on the tallest pillar and
// on the widest other, the bot with the g3 kit (a water bucket) 2 in from the top's middle; the ways down it was given:
// mc.pillar(-30) (the model's), mc.goTo to the portal fight's ground, leave_height (struck up there), and from a shaft dug
// into the pillar to 88 mc.pillar(-30) again. Counted: down below 72 or not, how (the fall reflex's account of a drop, or
// blocks dug), the obsidian dug, the seconds, the health. The file imports nothing of round 12f (leaveHeight is 11r's):
// it runs on the line's tree as well.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { RconClient } from "../server/rcon";
import { loadEvalConfig } from "../eval/config";
import { connectBot, disconnect } from "../eval/runner";
import { prepareBot } from "../eval/setup";
import { Body } from "./body";
import { leaveHeight } from "./dragonCharge";
import { isDragon } from "./dragon";

let bot: Bot;
let rcon: RconClient;
const trace = (): void => undefined;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);
const LIMIT_MS = Number(process.env.PILLAR12F_LIMIT_MS ?? 90000);

interface Pillar {
  x: number;
  z: number;
  top: number;
  radius: number;
}

before(async () => {
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  bot = await connectBot({ ...config, botUsername: "PillarTestBot" });
  bot.on("error", () => undefined);
  await prepareBot(
    bot,
    rcon,
    {
      end: { crystals: false },
      give: [
        { item: "minecraft:iron_sword", count: 1 },
        { item: "minecraft:diamond_pickaxe", count: 1 },
        { item: "minecraft:end_stone", count: 32 },
        { item: "minecraft:cooked_beef", count: 12 },
        { item: "minecraft:water_bucket", count: 1 }
      ]
    },
    undefined,
    trace
  );
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await rcon.send(`item replace entity ${bot.username} armor.${slot} with minecraft:${item}`);
  await inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {NoAI:1b}");
  await inEnd("tp @e[type=minecraft:ender_dragon] 0 140 -70");
  await rcon.send(`effect give ${bot.username} minecraft:resistance 900 4 true`);
  // Over the island's middle, where the client has all of it.
  await rcon.send(`effect give ${bot.username} minecraft:slow_falling 20 0 true`);
  await inEnd(`tp ${bot.username} 0.5 120 0.5`);
  await sleep(5000);
  // No slow falling into the cases: with it no drop lands within the fall reflex's look ahead.
  await rcon.send(`effect clear ${bot.username} minecraft:slow_falling`);
});

after(async () => {
  await inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {NoAI:0b}").catch(() => undefined);
  await prepareBot(bot, rcon, undefined, { x: 512, z: 512 }, trace).catch(() => undefined);
  await disconnect(bot);
  rcon?.close();
});

/** The ten pillars on their ring of 42 (as the game places them), their tops and their radius at the top, from the client. */
function pillars(): Pillar[] {
  const out: Pillar[] = [];
  for (let i = 0; i < 10; i++) {
    const a = 2 * (-Math.PI + (Math.PI / 10) * i);
    const x = Math.floor(42 * Math.cos(a));
    const z = Math.floor(42 * Math.sin(a));
    let top = 0;
    for (let y = 120; y > 60 && !top; y--) if (bot.blockAt(new Vec3(x, y, z))?.name === "obsidian") top = y + 1;
    let radius = 0;
    while (radius < 8 && bot.blockAt(new Vec3(x + radius + 1, top - 1, z))?.name === "obsidian") radius++;
    out.push({ x, z, top, radius });
  }
  return out;
}

interface Way {
  label: string;
  down: boolean;
  how: string;
  obsidianDug: number;
  seconds: number;
  health: string;
  at: string;
}

function obsidianCarried(): number {
  return bot.inventory.items().filter((i) => i.name === "obsidian").reduce((n, i) => n + i.count, 0);
}

/** The bot on the pillar's top, `inset` west of its middle (or at the bottom of a shaft there down to `shaftTo`), then `way`. */
async function wayDown(label: string, p: Pillar, way: "pillar" | "goTo" | "leaveHeight", shaftTo: number | null): Promise<Way> {
  const sx = p.x - 2;
  const sz = p.z;
  // The pillar whole again under the stand (an earlier case's dig), the water a clutch left at its foot gone.
  await inEnd(`fill ${sx} ${shaftTo ?? p.top - 12} ${sz} ${sx} ${p.top - 1} ${sz} minecraft:obsidian`);
  await inEnd(`fill ${p.x - 8} 55 ${p.z - 8} ${p.x + 8} 75 ${p.z + 8} minecraft:air replace minecraft:water`);
  if (shaftTo !== null) await inEnd(`fill ${sx} ${shaftTo} ${sz} ${sx} ${p.top - 1} ${sz} minecraft:air`);
  const feet = shaftTo ?? p.top;
  await inEnd(`tp ${bot.username} ${sx + 0.5} ${feet} ${sz + 0.5}`);
  const until = Date.now() + 8000;
  while (Date.now() < until && !(bot.entity.onGround && Math.abs(bot.entity.position.y - feet) < 0.6 && Math.abs(bot.entity.position.x - (sx + 0.5)) < 0.4)) await sleep(100);
  await rcon.send(`effect give ${bot.username} minecraft:instant_health 1 10 true`);
  await sleep(500);
  const body = new Body(bot);
  body.reflexes.start();
  const cursor = body.events.cursor();
  const obsidian0 = obsidianCarried();
  const health0 = bot.health;
  let least = bot.health;
  const t0 = Date.now();
  let downAt: number | null = null;
  const watch = setInterval(() => {
    least = Math.min(least, bot.health);
    if (downAt === null && bot.entity.position.y < 72) downAt = Date.now();
  }, 100);
  let result = "";
  try {
    if (way === "leaveHeight") {
      const dragon = Object.values(bot.entities).find((e) => isDragon(e));
      const threat = { kind: "struck_high" as const, high: true, why: "the test", dragonId: dragon?.id ?? -1, key: `test:${Date.now()}` };
      result = await Promise.race([leaveHeight(body.context(), threat), sleep(LIMIT_MS).then(() => "the limit")]);
    } else {
      const code = way === "pillar" ? "return await mc.pillar(-30);" : "return await mc.goTo({ x: 9, y: 61, z: 0 }, { range: 2, timeoutMs: 85000 });";
      const r = await body.runProgram(code, { timeoutMs: LIMIT_MS });
      result = r.status === "ok" ? JSON.stringify(r.value).slice(0, 400) : `${r.status}: ${(r.error?.message ?? "").slice(0, 300)}`;
    }
    // The landing and the water back.
    await sleep(1500);
    await body.reflexes.settled();
  } finally {
    clearInterval(watch);
    body.interrupt("the test: the case is over");
    body.reflexes.stop();
  }
  const falls = body.events
    .since(cursor)
    .filter((e) => e.type === "reflex" && (e as { name: string }).name === "break_fall")
    .map((e) => (e as { detail: string }).detail.slice(0, 200));
  const q = bot.entity.position;
  const run: Way = {
    label,
    down: downAt !== null,
    how: `${falls.length > 0 ? `drop: ${falls.join(" | ")}` : "no drop"}; ${result.slice(0, 400)}`,
    obsidianDug: obsidianCarried() - obsidian0,
    seconds: Math.round(((downAt ?? Date.now()) - t0) / 100) / 10,
    health: `${Math.round(health0 * 10) / 10} to ${Math.round(least * 10) / 10}`,
    at: `(${q.x.toFixed(1)}, ${q.y.toFixed(1)}, ${q.z.toFixed(1)})`
  };
  console.log(`PILLAR12F ${JSON.stringify(run)}`);
  return run;
}

test("12f: down off the tallest pillar and the widest other with a water bucket: the drop off the edge, no dig", async (t) => {
  const all = pillars();
  const tallest = [...all].sort((a, b) => b.top - a.top)[0];
  const widest = [...all].filter((p) => p !== tallest).sort((a, b) => b.radius - a.radius || b.top - a.top)[0];
  t.diagnostic(`pillars: ${all.map((p) => `(${p.x}, ${p.z}) top ${p.top} r ${p.radius}`).join("; ")}`);
  const runs: Way[] = [];
  for (const [name, p] of [["tallest", tallest], ["widest", widest]] as Array<[string, Pillar]>) {
    runs.push(await wayDown(`${name} (${p.x}, ${p.top}, ${p.z}) r ${p.radius}: mc.pillar(-30)`, p, "pillar", null));
    runs.push(await wayDown(`${name}: mc.goTo the portal's ground`, p, "goTo", null));
    runs.push(await wayDown(`${name}: leave_height`, p, "leaveHeight", null));
    if (name === "tallest") runs.push(await wayDown(`${name}: in a shaft at 88, mc.pillar(-30)`, p, "pillar", 88));
  }
  const summary = { n: runs.length, down: runs.filter((r) => r.down).length, byDrop: runs.filter((r) => r.down && r.how.startsWith("drop")).length, obsidianDug: runs.map((r) => r.obsidianDug), seconds: runs.map((r) => r.seconds) };
  console.log(`PILLAR12F_SUMMARY ${JSON.stringify(summary)}`);
  t.diagnostic(JSON.stringify(summary));
  assert.equal(summary.byDrop, runs.length, JSON.stringify(runs.map((r) => ({ label: r.label, down: r.down, how: r.how.slice(0, 200), obsidianDug: r.obsidianDug }))));
});

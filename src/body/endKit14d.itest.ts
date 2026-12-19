// Round 14d (docs/phases/14d.md), the owner's question (2026-11-29): into the End with one spare pickaxe or two? The End
// reset as the g3 runs have it (10 crystals on their pillars, two caged, the dragon flying), the bot in iron armour with a
// sword, a shield, food, a water bucket and STONE pickaxes (the run's kind: 131 uses each), its reflexes on; every crystal
// by the program the model calls, the end stone dug as the model digs it when a tower is short (mc.collect("end_stone",
// n) as the error says). What it all takes of the pickaxes: the uses (a block dug, a bar mined, a charge hole) and the
// pickaxes broken, of the blocks: the ones carried in and the end stone dug.
//   ENDKIT14D_WAY: "hand" (no bow, ENDKIT14D_BLOCKS cobblestone carried, default 192: the owner's 3 stacks) or "arrows"
//   (a bow and ENDKIT14D_ARROWS arrows, default 12: z13i-s3's 4 and the 8 its makings made; no blocks, the owner's rule).
//   ENDKIT14D_PICKAXES (default 4) stone pickaxes carried, ENDKIT14D_MINUTES (default 40) the drill's time.
// Every line the record reads is printed as ENDKIT14D {...}. Nothing here imports the round's own files: it runs on the line.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { RconClient } from "../server/rcon";
import { loadEvalConfig } from "../eval/config";
import { connectBot, disconnect } from "../eval/runner";
import { prepareBot } from "../eval/setup";
import { Body } from "./body";
import { PILLAR_BLOCKS } from "./pillar";

let bot: Bot;
let rcon: RconClient;
const trace = (): void => undefined;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);
const say = (what: string, data: Record<string, unknown>): void => console.log(`ENDKIT14D ${JSON.stringify({ what, ...data })}`);

const WAY = (process.env.ENDKIT14D_WAY ?? "hand").trim();
const BLOCKS = Number(process.env.ENDKIT14D_BLOCKS ?? (WAY === "hand" ? 192 : 0));
const ARROWS = Number(process.env.ENDKIT14D_ARROWS ?? 12);
const PICKAXES = Number(process.env.ENDKIT14D_PICKAXES ?? 4);
const MINUTES = Number(process.env.ENDKIT14D_MINUTES ?? 40);

before(async () => {
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  bot = await connectBot({ ...config, botUsername: "EndKitBot" });
  bot.on("error", () => undefined);
});

after(async () => {
  await prepareBot(bot, rcon, undefined, { x: 512, z: 512 }, trace).catch(() => undefined);
  await disconnect(bot);
  rcon?.close();
});

const WEAR = ["head iron_helmet", "chest iron_chestplate", "legs iron_leggings", "feet iron_boots", "offhand shield"].map((pair) => {
  const [slot, item] = pair.split(" ");
  return `item replace entity {bot} ${slot === "offhand" ? "weapon.offhand" : `armor.${slot}`} with minecraft:${item}`;
});

const crystals = (): Entity[] => Object.values(bot.entities).filter((e) => e.name === "end_crystal" && e.position && Math.hypot(e.position.x, e.position.z) > 30);
type Tool = { maxDurability?: number; durabilityUsed?: number; name: string; count: number };
const usesLeft = (): number => (bot.inventory.items() as Tool[]).filter((i) => i.name.endsWith("_pickaxe")).reduce((n, i) => n + Math.max(0, (i.maxDurability ?? 0) - (i.durabilityUsed ?? 0)), 0);
const pickaxes = (): number => bot.inventory.items().filter((i) => i.name.endsWith("_pickaxe")).length;
const blocks = (): number => bot.inventory.items().filter((i) => PILLAR_BLOCKS.includes(i.name)).reduce((n, i) => n + i.count, 0);
const count = (name: string): number => bot.inventory.items().filter((i) => i.name === name).reduce((n, i) => n + i.count, 0);

test(`the End fight's crystals on stone pickaxes (${WAY}): the uses, the pickaxes broken, the blocks carried in and dug`, async (t) => {
  const give = [
    { item: "minecraft:iron_sword", count: 1 },
    { item: "minecraft:stone_pickaxe", count: PICKAXES },
    { item: "minecraft:cooked_beef", count: 24 },
    { item: "minecraft:water_bucket", count: 1 },
    ...(BLOCKS > 0 ? [{ item: "minecraft:cobblestone", count: BLOCKS }] : []),
    ...(WAY === "arrows" ? [{ item: "minecraft:bow", count: 1 }, { item: "minecraft:arrow", count: ARROWS }] : [])
  ];
  await prepareBot(bot, rcon, { end: {}, give, commands: WEAR }, undefined, trace);
  await rcon.send(`effect clear ${bot.username}`);
  await inEnd(`spreadplayers 25 0 0 1 false ${bot.username}`);
  for (let i = 0; i < 100 && !(bot.entity.onGround && Math.hypot(bot.entity.position.x - 25, bot.entity.position.z) < 3); i++) await sleep(100);
  await sleep(2000);
  const body = new Body(bot);
  const t0 = Date.now();
  const start = { usesLeft: usesLeft(), pickaxes: pickaxes(), blocks: blocks(), arrows: count("arrow"), crystals: crystals().length };
  say("start", { way: WAY, ...start, difficulty: (await rcon.send("difficulty")).replace(/^.*difficulty is /i, "").trim() });
  let endStoneDug = 0;
  let died = false;
  const failed = new Map<number, number>();
  const tries = new Map<number, number>();
  const rows: Array<Record<string, unknown>> = [];
  try {
    while (Date.now() - t0 < MINUTES * 60000) {
      const left = crystals().filter((c) => (failed.get(c.id) ?? 0) < 3 && (tries.get(c.id) ?? 0) < 16).sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position));
      if (left.length === 0) break;
      if (pickaxes() === 0 && blocks() < 10) {
        say("stuck", { why: "no pickaxe and no blocks", left: left.length });
        break;
      }
      const target = left[0];
      tries.set(target.id, (tries.get(target.id) ?? 0) + 1);
      const before = { usesLeft: usesLeft(), blocks: blocks(), pickaxes: pickaxes(), arrows: count("arrow") };
      // As the model goes: to the pillar first when the crystal is beyond a shot's 64 (its walk's digs and charge holes count).
      const far = Math.hypot(target.position.x - bot.entity.position.x, target.position.z - bot.entity.position.z) > 40;
      const walk = far ? `await mc.goTo({ x: ${Math.round(target.position.x * 0.6)}, z: ${Math.round(target.position.z * 0.6)} }, { range: 3, timeoutMs: 120000 }); ` : "";
      const call = WAY === "arrows" ? `${walk}return await mc.shoot(${target.id}, { timeoutMs: 180000 });` : `return await mc.smashCrystal(${target.id});`;
      const r = await body.runProgram(call, { timeoutMs: 300000 });
      const err = r.error as { code?: string; message?: string; data?: { needed?: number } } | undefined;
      const row: Record<string, unknown> = {
        crystal: `(${Math.floor(target.position.x)}, ${Math.floor(target.position.y)}, ${Math.floor(target.position.z)})`,
        status: r.status,
        killed: (r.value as { killed?: boolean } | undefined)?.killed ?? null,
        way: (r.value as { way?: string } | undefined)?.way ?? null,
        towerBlocks: (r.value as { towerBlocks?: number } | undefined)?.towerBlocks ?? null,
        error: err ? `${err.code ?? ""}: ${String(err.message ?? "").slice(0, 160)}` : null,
        reflexes: r.events.filter((e) => e.type === "reflex").map((e) => (e as { name: string }).name),
        uses: before.usesLeft - usesLeft(),
        broke: Math.max(0, before.pickaxes - pickaxes()),
        blocksSpent: before.blocks - blocks(),
        arrowsSpent: before.arrows - count("arrow"),
        s: Math.round((Date.now() - t0) / 1000)
      };
      rows.push(row);
      say("call", row);
      if (r.death) {
        died = true;
        say("died", { at: bot.entity.position, message: String(r.death).slice(0, 200) });
        break;
      }
      // Short of blocks for the tower: the end stone dug as the model digs it (the error names the count).
      const needed = err?.code === "missing_item" ? Number(/mc\.collect\("end_stone", (\d+)\)/.exec(String(err.message ?? ""))?.[1] ?? err.data?.needed ?? 0) : 0;
      if (needed > 0) {
        for (let tries = 0; tries < 4 && blocks() < (err?.data?.needed ?? needed) && pickaxes() > 0; tries++) {
          const had = count("end_stone");
          const u0 = usesLeft();
          const c = await body.runProgram(`return await mc.collect("end_stone", ${needed}, { maxDistance: 48 });`, { timeoutMs: 300000 });
          endStoneDug += Math.max(0, count("end_stone") - had);
          say("collect", { asked: needed, got: count("end_stone") - had, status: c.status, uses: u0 - usesLeft(), error: c.error?.message?.slice(0, 120) ?? null, reflexes: c.events.filter((e) => e.type === "reflex").map((e) => (e as { name: string }).name) });
          if (c.death) {
            died = true;
            break;
          }
        }
        if (died) break;
        continue;
      }
      // An interrupted call (a reflex) is called again as the model does; an error counts against the crystal.
      if (r.status === "error" || (r.status === "ok" && (r.value as { killed?: boolean } | undefined)?.killed !== true)) failed.set(target.id, (failed.get(target.id) ?? 0) + 1);
    }
  } finally {
    body.reflexes.stop();
  }
  const end = { usesLeft: usesLeft(), pickaxes: pickaxes(), blocks: blocks(), arrows: count("arrow"), crystals: crystals().length };
  const summary = {
    way: WAY,
    crystalsDestroyed: start.crystals - end.crystals,
    crystalsLeft: end.crystals,
    usesSpent: start.usesLeft - end.usesLeft,
    stonePickaxesWorth: Math.round(((start.usesLeft - end.usesLeft) / 131) * 100) / 100,
    pickaxesBroken: start.pickaxes - end.pickaxes,
    blocksIn: start.blocks,
    blocksLeft: end.blocks,
    endStoneDug,
    arrowsSpent: start.arrows - end.arrows,
    died,
    minutes: Math.round((Date.now() - t0) / 6000) / 10
  };
  say("summary", summary);
  t.diagnostic(JSON.stringify(summary));
  assert.ok(rows.length > 0, "at least one crystal tried");
});

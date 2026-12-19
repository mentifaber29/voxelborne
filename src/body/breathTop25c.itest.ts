// Round 25c on the server (docs/phases/25c.md): z25c's death (snap-dfcd9f95, 2026-12-10, 502.8 min, "killed by Ender Dragon
// using magic" at (15, 100, 41) in the End, nine of ten crystals gone) set up on the tests' own island. The run: mc.smashCrystal
// on pillar 2 (x 12, z 39; radius 4, its bedrock at 100) over a cover on its top, from the stand (15.5, 100, 39.5) beside its
// own tower (17, 39) up to 99 and its cover block at (14, 100, 39); the crystal gone at 30162.1 s, a dragon's fireball burst by
// the bot (its cloud at (15.5, 101.2, 39.5), radius 3 growing, over the whole stand); out_of_breath took the bot out of the
// program, and the cloud's first hit (30163.7 s, cause the dragon, direct the cloud, indirect magic: 19.6 to 15.7) set off
// leave_height ("struck by the dragon up here"), which cut out_of_breath's walk of 7 away and walked the bot, sneaking,
// across the top past the cloud's middle to an edge: four more hits in 4 s, dead with a full water bucket.
//
// The place: the pillar with its bedrock at 100 on the tests' island (the game gives that height radius 4 in every world, so
// the top is pillar 2's to the block), the bot's tower 5 east of its middle from the island's ground up to 99 (andesite,
// diorite on top), its cover block 2 east of the middle at 100, the bot at the stand 3 east facing the bedrock in the run's kit
// (full iron, the shield in the off hand, the water bucket, stone pickaxes, cobbled deepslate and diorite). The dragon frozen
// (NoAI) far over the island's north: no blow of its, no flight at the bot. The cloud summoned over the stand as the run's:
// the dragon's fireball's (radius 3 growing to 7 over its 600 ticks, instant damage II, 20 ticks before its first hurt and
// between hurts), its owner the dragon, so that its hurt reaches the client as the run's did (cause the dragon, direct the
// cloud). Resistance V keeps the bot alive across the reps: the hurts are counted (the run's were 3.9 to 4 each through iron:
// the fifth killed it from 19.6), and each still pushes the bot from the cloud's middle as the run's did.
//
// Arms (P25C_ARMS, default "line,fix,across", alternating which comes first): `line` the round's knobs off
// (dragonCharge.ts chargeKnobs.blowsOnly, drops.ts dropKnobs.acrossNoDeeper), `fix` both on, `across` only the second (the
// walk across the top that leave_height takes after a blow of its own while the bot stands in a cloud), `blows` only the first.
// Each case 30 s (P25C_MS), the cloud's whole life of 600 ticks. One MEASURE line a rep: the cloud's hurts and when, the
// seconds in its reach, the reactions with their start and outcome, down off the top or not, where it ended.
//   P25C_REPS=6 npm run test:file -- --keep src/body/breathTop25c.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { RconClient } from "../server/rcon";
import { loadEvalConfig } from "../eval/config";
import { connectBot, disconnect } from "../eval/runner";
import { prepareBot } from "../eval/setup";
import { Body } from "./body";
import { chargeKnobs } from "./dragonCharge";
import { dropKnobs } from "./drops";
import { OPEN, VANILLA, setPerception } from "./perception";

let bot: Bot;
let rcon: RconClient;
const trace = (): void => undefined;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);
const ARMS = (process.env.P25C_ARMS ?? "line,fix,across").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.P25C_REPS ?? 3);
const CASE_MS = Number(process.env.P25C_MS ?? 30000);
/** The run's hurts were 3.9 to 4 through iron; the fifth killed the bot from 19.6. */
const HITS_TO_DIE = 5;

interface Pillar {
  x: number;
  z: number;
  top: number;
}
let pillar: Pillar;
let dragonUuid = "";

before(async () => {
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  bot = await connectBot({ ...config, botUsername: "BreathTopBot" });
  bot.on("error", () => undefined);
  await prepareBot(
    bot,
    rcon,
    {
      end: { crystals: false },
      give: [
        { item: "minecraft:iron_sword", count: 1 },
        { item: "minecraft:stone_pickaxe", count: 2 },
        { item: "minecraft:water_bucket", count: 1 },
        { item: "minecraft:cooked_beef", count: 22 },
        { item: "minecraft:cooked_chicken", count: 2 },
        { item: "minecraft:cobbled_deepslate", count: 7 },
        { item: "minecraft:diorite", count: 4 }
      ]
    },
    undefined,
    trace
  );
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await rcon.send(`item replace entity ${bot.username} armor.${slot} with minecraft:${item}`);
  await rcon.send(`item replace entity ${bot.username} weapon.offhand with minecraft:shield`);
  await inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {NoAI:1b}");
  await inEnd("tp @e[type=minecraft:ender_dragon] 0 140 -70");
  const uuid = await inEnd("data get entity @e[type=minecraft:ender_dragon,limit=1] UUID");
  const ints = uuid.match(/\[I;\s*(-?\d+),\s*(-?\d+),\s*(-?\d+),\s*(-?\d+)\]/);
  assert.ok(ints, `the dragon's UUID: ${uuid}`);
  dragonUuid = `[I;${ints[1]},${ints[2]},${ints[3]},${ints[4]}]`;
  await rcon.send(`effect give ${bot.username} minecraft:resistance 1200 4 true`);
  // Over the island's middle, where the client has all of it.
  await rcon.send(`effect give ${bot.username} minecraft:slow_falling 20 0 true`);
  await inEnd(`tp ${bot.username} 0.5 120 0.5`);
  await sleep(5000);
  await rcon.send(`effect clear ${bot.username} minecraft:slow_falling`);
  setPerception(bot, VANILLA);
  pillar = pillars().find((p) => p.top === 100) as Pillar;
  assert.ok(pillar, `the pillar with its top at 100: ${JSON.stringify(pillars())}`);
});

after(async () => {
  if (bot) setPerception(bot, OPEN);
  await inEnd("kill @e[type=minecraft:area_effect_cloud,x=0,y=80,z=0,distance=..120]").catch(() => undefined);
  if (pillar) await restorePlace(true).catch(() => undefined);
  await inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {NoAI:0b}").catch(() => undefined);
  await prepareBot(bot, rcon, undefined, { x: 512, z: 512 }, trace).catch(() => undefined);
  await disconnect(bot);
  rcon?.close();
});

/** The ten pillars on their ring of 42 (as the game places them) and their tops (the feet on the obsidian), from the client. */
function pillars(): Pillar[] {
  const out: Pillar[] = [];
  for (let i = 0; i < 10; i++) {
    const a = 2 * (-Math.PI + (Math.PI / 10) * i);
    const x = Math.floor(42 * Math.cos(a));
    const z = Math.floor(42 * Math.sin(a));
    let top = 0;
    for (let y = 120; y > 60 && !top; y--) if (bot.blockAt(new Vec3(x, y, z))?.name === "obsidian") top = y + 1;
    out.push({ x, z, top });
  }
  return out;
}

/** The island's ground under (x, z): the highest end stone from 75 down. */
function groundAt(x: number, z: number): number {
  for (let y = 75; y > 30; y--) if (bot.blockAt(new Vec3(x, y, z))?.name === "end_stone") return y;
  return 55;
}

/**
 * The place as the run had it: the top clear but for the bedrock and the cover block, the tower whole, no water on the island
 * round the pillar (a clutch's), no cloud. `gone`: the tower and the cover taken away again (the end).
 */
async function restorePlace(gone = false): Promise<void> {
  const { x, z } = pillar;
  await inEnd(`kill @e[type=minecraft:area_effect_cloud,x=${x},y=100,z=${z},distance=..80]`);
  await inEnd(`fill ${x - 6} 100 ${z - 6} ${x + 6} 106 ${z + 6} minecraft:air`);
  await inEnd(`setblock ${x} 100 ${z} minecraft:bedrock`);
  await inEnd(`fill ${x - 12} 50 ${z - 12} ${x + 12} 99 ${z + 12} minecraft:air replace minecraft:water`);
  const ground = groundAt(x + 5, z);
  if (gone) {
    await inEnd(`fill ${x + 5} ${ground + 1} ${z} ${x + 5} 99 ${z} minecraft:air`);
    return;
  }
  await inEnd(`fill ${x + 5} ${ground + 1} ${z} ${x + 5} 98 ${z} minecraft:andesite`);
  await inEnd(`setblock ${x + 5} 99 ${z} minecraft:diorite`);
  await inEnd(`setblock ${x + 2} 100 ${z} minecraft:cobbled_deepslate`);
}

function setArm(arm: string): void {
  chargeKnobs.blowsOnly = arm === "fix" || arm === "blows";
  dropKnobs.acrossNoDeeper = arm === "fix" || arm === "across";
}

interface Measure {
  arm: string;
  rep: number;
  hits: number;
  /** When each of the cloud's hurts came, s from the summon. */
  hitAt: number[];
  wouldDie: boolean;
  inReachS: number;
  reactions: string[];
  down: boolean;
  end: string;
}

/** The cloud's reach as the game counts it: the body's box meets its flat box, its middle within the radius across. */
function inReach(p: Vec3, cloud: { position: Vec3; radius: number }): boolean {
  const dy = p.y - cloud.position.y;
  if (dy <= -1.8 || dy >= 0.5) return false;
  return Math.hypot(p.x - cloud.position.x, p.z - cloud.position.z) <= cloud.radius;
}

async function oneCase(arm: string, rep: number): Promise<Measure> {
  setArm(arm);
  await restorePlace();
  const stand = { x: pillar.x + 3.5, y: 100, z: pillar.z + 0.5 };
  // The water bucket full again (a drop's clutch takes it back, a case cut short may not).
  const buckets = bot.inventory.items().filter((i) => i.name === "bucket").length;
  if (buckets > 0) await rcon.send(`clear ${bot.username} minecraft:bucket`);
  if (!bot.inventory.items().some((i) => i.name === "water_bucket")) await rcon.send(`give ${bot.username} minecraft:water_bucket 1`);
  await rcon.send(`effect give ${bot.username} minecraft:instant_health 1 10 true`);
  // Facing west, at the bedrock (the strike's look).
  await inEnd(`tp ${bot.username} ${stand.x} ${stand.y} ${stand.z} 90 0`);
  const until = Date.now() + 8000;
  while (Date.now() < until && !(bot.entity.onGround && Math.abs(bot.entity.position.y - stand.y) < 0.2 && Math.abs(bot.entity.position.x - stand.x) < 0.3)) await sleep(100);
  await sleep(600);
  const body = new Body(bot);
  body.reflexes.start();
  const cursor = body.events.cursor();
  const starts: string[] = [];
  const t0 = Date.now();
  const onStart = (d: { name: string; why: string }): void => {
    starts.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${d.name}: ${d.why.slice(0, 90)}`);
  };
  (bot as unknown as { on(e: string, f: (d: { name: string; why: string }) => void): void }).on("reaction_start", onStart);
  const hits: number[] = [];
  let cloudId: number | null = null;
  const onDamage = (p: { entityId: number; sourceCauseId: number; sourceDirectId: number }): void => {
    if (p.entityId !== bot.entity.id) return;
    const direct = bot.entities[p.sourceDirectId - 1];
    if (direct?.name === "area_effect_cloud") hits.push(Math.round((Date.now() - t0) / 100) / 10);
  };
  bot._client.on("damage_event", onDamage);
  await sleep(300);
  // Over the stand at the run's height (the bot was in the strike's jump as it burst): its box over the feet at 100.
  const cloudNbt = (particle: string): string =>
    `{Radius:3.0f,Duration:600,RadiusPerTick:0.0066666668f,WaitTime:20,ReapplicationDelay:20,potion_contents:{custom_effects:[{id:"minecraft:instant_damage",amplifier:1b,duration:1}]},custom_particle:${particle},Owner:${dragonUuid}}`;
  let summoned = await inEnd(`summon minecraft:area_effect_cloud ${stand.x} 101.2 ${stand.z} ${cloudNbt('{type:"minecraft:dragon_breath"}')}`);
  // The particle's form differs between versions (a power of its own since 1.21.9).
  if (!/Summoned/.test(summoned)) summoned = await inEnd(`summon minecraft:area_effect_cloud ${stand.x} 101.2 ${stand.z} ${cloudNbt('{type:"minecraft:dragon_breath",power:1.0f}')}`);
  assert.match(summoned, /Summoned/, summoned);
  let inMs = 0;
  let last = Date.now();
  let down = false;
  try {
    while (Date.now() - t0 < CASE_MS) {
      await sleep(100);
      const now = Date.now();
      const cloud = Object.values(bot.entities).find((e) => e.name === "area_effect_cloud" && e.position && Math.hypot(e.position.x - stand.x, e.position.z - stand.z) < 1);
      if (cloud) cloudId = cloud.id;
      const radius = cloud ? Number((cloud.metadata as unknown[] | undefined)?.[8] ?? 3) : 3;
      if (cloud && inReach(bot.entity.position, { position: cloud.position, radius })) inMs += now - last;
      last = now;
      if (bot.entity.position.y < 90) down = true;
    }
  } finally {
    body.interrupt("the test: the case is over");
    body.reflexes.stop();
    await body.reflexes.settled();
    bot.removeListener("reaction_start" as never, onStart as never);
    bot._client.removeListener("damage_event", onDamage);
    await inEnd(`kill @e[type=minecraft:area_effect_cloud,x=${pillar.x},y=100,z=${pillar.z},distance=..80]`);
  }
  const outcomes = body.events
    .since(cursor)
    .filter((e) => e.type === "reflex")
    .map((e) => `${(e as { name: string }).name} -> ${(e as { detail: string }).detail.slice(0, 420)}`);
  const q = bot.entity.position;
  const m: Measure = {
    arm,
    rep,
    hits: hits.length,
    hitAt: hits,
    wouldDie: hits.length >= HITS_TO_DIE,
    inReachS: Math.round(inMs / 100) / 10,
    reactions: [...starts, ...outcomes],
    down,
    end: `(${q.x.toFixed(1)}, ${q.y.toFixed(1)}, ${q.z.toFixed(1)})`
  };
  console.log(`MEASURE25C ${JSON.stringify({ ...m, cloudId })}`);
  // The landing and the water back before the next case.
  await sleep(down ? 2000 : 300);
  return m;
}

test(`25c: a fireball's cloud of the dragon's over the bot on a pillar's top after its crystal (z25c), arms ${ARMS.join("/")}, ${REPS} reps`, { timeout: 60 * 60 * 1000 }, async (t) => {
  const keep = { ...chargeKnobs, ...dropKnobs };
  t.diagnostic(`the pillar with its bedrock at 100: (${pillar.x}, ${pillar.z})`);
  const runs: Measure[] = [];
  try {
    for (let rep = 1; rep <= REPS; rep++) {
      for (const arm of rep % 2 === 1 ? ARMS : [...ARMS].reverse()) runs.push(await oneCase(arm, rep));
    }
  } finally {
    chargeKnobs.blowsOnly = keep.blowsOnly;
    dropKnobs.acrossNoDeeper = keep.acrossNoDeeper;
  }
  const summary = ARMS.map((arm) => {
    const r = runs.filter((m) => m.arm === arm);
    return {
      arm,
      n: r.length,
      hits: r.map((m) => m.hits),
      wouldDie: r.filter((m) => m.wouldDie).length,
      inReachS: r.map((m) => m.inReachS),
      leaveHeight: r.filter((m) => m.reactions.some((x) => /leave_height/.test(x))).length,
      down: r.filter((m) => m.down).length
    };
  });
  console.log(`SUMMARY25C ${JSON.stringify(summary)}`);
  t.diagnostic(JSON.stringify(summary));
  const fix = runs.filter((m) => m.arm === "fix");
  for (const m of fix) {
    assert.equal(m.wouldDie, false, `fix rep ${m.rep}: ${m.hits} hurts of the cloud: ${JSON.stringify(m)}`);
    assert.ok(!m.reactions.some((x) => /^[\d.]+s leave_height/.test(x)), `fix rep ${m.rep}: the breath's hurt set off leave_height: ${JSON.stringify(m)}`);
  }
});

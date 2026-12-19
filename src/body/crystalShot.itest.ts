// Server tests of phase 4l, part E: real arrows through the L-shaped corner of a caged crystal's cage.
// First on a copy of a caged pillar top in the End's void (the bars set with the generator's own
// connections, `strict` so that the server keeps them): a sweep of aim points over the corner cell's
// bottom from two stands, each arrow against what the search's flight model and archery's path
// check said of it. Then on the real island: its cages as generated, and shootThroughCage on one.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { RconClient } from "../server/rcon";
import { loadEvalConfig } from "../eval/config";
import { connectBot, disconnect } from "../eval/runner";
import { prepareBot } from "../eval/setup";
import { ARROW_SPEED, aimAt } from "./archery";
import { Body } from "./body";
import { aimThroughCage, bestTurn, crystalCage, crystalHitBox, generatedCage, hitChance, shootThroughCage } from "./crystalShot";

let bot: Bot;
let rcon: RconClient;
const trace = (): void => undefined;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);

// The copy: in the End's void, far from the island and its dragon.
const X = -480;
const Z = 480;
const GROUND = 62;
const TOP = 80;

before(async () => {
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  bot = await connectBot({ ...config, botUsername: "CageTestBot" });
  bot.on("error", () => undefined);
});

after(async () => {
  await inEnd(`forceload remove ${X - 24} ${Z - 24} ${X + 24} ${Z + 24}`).catch(() => undefined);
  await prepareBot(bot, rcon, undefined, { x: 512, z: 512 }, trace).catch(() => undefined);
  await disconnect(bot);
  rcon?.close();
});

async function fill(a: string, b: string, block: string): Promise<void> {
  for (let i = 0; i < 100; i++) {
    const out = await inEnd(`fill ${a} ${b} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(out)) return;
    await sleep(100);
  }
  throw new Error(`fill ${a} ${b} ${block} did not take`);
}

async function buildCage(): Promise<void> {
  for (const bar of generatedCage(X, TOP, Z)) {
    const p = bar.position;
    await inEnd(`setblock ${p.x} ${p.y} ${p.z} minecraft:iron_bars[north=${bar.north},south=${bar.south},east=${bar.east},west=${bar.west}] strict`);
  }
}

async function crystalBack(): Promise<Entity> {
  await inEnd(`kill @e[type=minecraft:end_crystal,x=${X},y=${TOP},z=${Z},distance=..6]`);
  await inEnd(`kill @e[type=minecraft:arrow,x=${X},y=${TOP},z=${Z},distance=..40]`);
  await inEnd(`kill @e[type=minecraft:item,x=${X},y=${TOP},z=${Z},distance=..40]`);
  await buildCage();
  await inEnd(`summon minecraft:end_crystal ${X + 0.5} ${TOP + 1} ${Z + 0.5} {ShowBottom:1b}`);
  const deadline = Date.now() + 5000;
  let c: Entity | undefined;
  while (Date.now() < deadline && !c) {
    c = Object.values(bot.entities).find((e) => e.name === "end_crystal" && e.position && e.position.distanceTo(new Vec3(X + 0.5, TOP + 1, Z + 0.5)) < 0.5);
    if (!c) await sleep(100);
  }
  assert.ok(c, "the crystal in its cage");
  // The bars as the server has them, back on the client.
  const bars = (): number => generatedCage(X, TOP, Z).filter((b) => bot.blockAt(b.position)?.name === "iron_bars").length;
  for (let i = 0; i < 40 && bars() < 73; i++) await sleep(100);
  return c;
}

async function standAt(feet: Vec3): Promise<void> {
  await inEnd(`tp ${bot.username} ${feet.x + 0.5} ${feet.y} ${feet.z + 0.5}`);
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline && !(bot.entity.position.distanceTo(feet.offset(0.5, 0, 0.5)) < 0.05 && bot.entity.onGround)) await sleep(100);
  await sleep(500);
}

/** One arrow at exactly this rotation (as mineflayer can turn); true when the crystal went. */
async function arrow(crystal: Entity, yaw: number, pitch: number): Promise<boolean> {
  const bow = bot.inventory.items().find((i) => i.name === "bow");
  assert.ok(bow, "a bow");
  if (bot.heldItem?.name !== "bow") await bot.equip(bow, "hand");
  await bot.look(yaw, pitch, true);
  bot.activateItem();
  await sleep(1150);
  await bot.look(yaw, pitch, true);
  await sleep(100);
  bot.deactivateItem();
  const until = Date.now() + 2500;
  while (Date.now() < until && bot.entities[crystal.id] === crystal) await sleep(50);
  return bot.entities[crystal.id] !== crystal;
}

test("real arrows through the L corner of a generated cage from below: most of those aimed by the search hit, those aimed outside the L do not", async (t) => {
  // Statistical (4n): each arrow is scattered by the game at random, so single aims hit or miss by
  // chance (the sweep of 4l: 13 of 50, 7 to 12 of the 18 in the window, the model's 0.3 to 0.7).
  // 30 arrows at the search's best rotation from one stand, and 10 at a point outside the L.
  await inEnd(`forceload add ${X - 24} ${Z - 24} ${X + 24} ${Z + 24}`);
  await fill(`${X - 20} ${GROUND - 1} ${Z - 20}`, `${X + 20} ${GROUND - 1} ${Z + 20}`, "minecraft:barrier");
  // In slices: a fill takes at most 32768 blocks.
  for (let y = GROUND; y <= TOP + 6; y += 10) await fill(`${X - 20} ${y} ${Z - 20}`, `${X + 20} ${Math.min(y + 9, TOP + 6)} ${Z + 20}`, "minecraft:air");
  for (let y = GROUND; y < TOP; y++) {
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (dx * dx + dz * dz <= 5) await inEnd(`setblock ${X + dx} ${y} ${Z + dz} minecraft:obsidian`);
  }
  await inEnd(`setblock ${X} ${TOP} ${Z} minecraft:bedrock`);
  await rcon.send(`gamemode survival ${bot.username}`);
  await rcon.send(`clear ${bot.username}`);
  await rcon.send(`give ${bot.username} minecraft:bow 1`);
  await rcon.send(`give ${bot.username} minecraft:arrow 64`);
  await rcon.send(`effect give ${bot.username} minecraft:resistance 600 4 true`);
  const feet = new Vec3(X - 2 - 7, GROUND, Z - 2 - 7);
  await standAt(feet);
  for (let i = 0; i < 50 && !bot.inventory.items().some((x) => x.name === "arrow"); i++) await sleep(100);
  let crystal = await crystalBack();
  const cage = crystalCage(bot, crystal)!;
  const from = bot.entity.position.offset(0, 1.52, 0);
  const found = aimThroughCage(bot.world, cage, crystal, from, 48);
  assert.ok(found, "the search finds a way from the stand");
  const best = bestTurn(bot.world, from, found, crystalHitBox(crystal), { yaw: bot.entity.yaw, pitch: bot.entity.pitch });
  const outside = aimAt(from, new Vec3(X - 2 + 0.3, TOP, Z - 2 + 0.3), { x: 0, y: 0, z: 0 }, ARROW_SPEED, 0, "low")!;
  const outsideChance = hitChance(bot.world, from, outside.yaw, outside.pitch, crystalHitBox(crystal), 200, 5);
  let hits = 0;
  let outsideHits = 0;
  for (let i = 0; i < 40; i++) {
    if (bot.entities[crystal.id] !== crystal) crystal = await crystalBack();
    const aim = i < 30 ? best : outside;
    const hit = await arrow(crystal, aim.yaw, aim.pitch);
    if (hit) {
      if (i < 30) hits++;
      else outsideHits++;
      crystal = await crystalBack();
    }
  }
  t.diagnostic(`at the best rotation (model ${best.chance.toFixed(2)}): ${hits} of 30 hit; outside the L (model ${outsideChance.toFixed(2)}): ${outsideHits} of 10`);
  // Binomial: at the 0.39 the review's sweep saw in the window, fewer than 6 of 30 come 1 time in 130.
  assert.ok(hits >= 6, `${hits} of 30 at the best rotation`);
  assert.ok(outsideChance <= 0.02, `the point outside the L is one the model says misses: ${outsideChance}`);
  assert.ok(outsideHits <= 1, `${outsideHits} of 10 outside the L`);
});

test("on the real island: its cages are as generated, and shootThroughCage takes a caged crystal from the ground without a bar", async (t) => {
  await prepareBot(bot, rcon, { end: { crystals: true }, give: [{ item: "minecraft:bow", count: 1 }, { item: "minecraft:arrow", count: 32 }, { item: "minecraft:cobblestone", count: 32 }] }, undefined, trace);
  for (const e of ["resistance 600 4", "fire_resistance 600 0"]) await rcon.send(`effect give ${bot.username} minecraft:${e} true`);
  const body = new Body(bot, { reflexes: false });
  // Out on the island, near the pillars.
  await inEnd(`tp ${bot.username} 30.5 70 0.5`);
  await sleep(4000);
  const caged = Object.values(bot.entities).filter((e) => e.name === "end_crystal" && crystalCage(bot, e));
  assert.ok(caged.length >= 1, `caged crystals in sight: ${caged.length}`);
  for (const c of caged) {
    const cage = crystalCage(bot, c)!;
    const differ = generatedCage(cage.x, cage.y, cage.z).filter((b) => {
      const block = bot.blockAt(b.position);
      const p = block?.getProperties() as Record<string, unknown> | undefined;
      return block?.name !== "iron_bars" || p?.north !== b.north || p?.south !== b.south || p?.east !== b.east || p?.west !== b.west;
    });
    t.diagnostic(`cage at (${cage.x}, ${cage.y}, ${cage.z}): ${cage.bars} bars, ${differ.length} unlike the generator's`);
    assert.equal(differ.length, 0, `the cage at (${cage.x}, ${cage.y}, ${cage.z}) as generated`);
  }
  const target = caged.sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position))[0];
  const cage = crystalCage(bot, target)!;
  const before = cage.bars;
  let dug = 0;
  const onDig = (): void => {
    dug++;
  };
  bot.on("diggingCompleted", onDig);
  try {
    const started = Date.now();
    const result = await shootThroughCage(body.context(), target, { shots: 8, timeoutMs: 240000 });
    t.diagnostic(`${JSON.stringify(result)} in ${Math.round((Date.now() - started) / 1000)} s, from ${bot.entity.position.floored()}`);
    assert.ok(result.killed, "the caged crystal went");
    assert.ok(bot.entities[target.id] !== target);
    // The bars the explosion leaves are the game's; the bot dug none.
    assert.equal(dug, 0, "no block dug");
    t.diagnostic(`bars before ${before}, after ${crystalCage(bot, { ...target, name: "end_crystal" } as Entity)?.bars ?? 0}`);
  } finally {
    bot.removeListener("diggingCompleted", onDig);
  }
});

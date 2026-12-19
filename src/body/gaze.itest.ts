// Server tests of phase 4l, part B: endermen about while the bot walks, digs, places, shoots and
// pillars, each standing where that action's look would meet its eyes, and none of them so much as
// notices (the game's "stared_at" flag) or gets angry. Each fails without the guard: run the file
// with GAZE_GUARD=off to see the endermen turn on the bot. In the End's void (no daylight, which
// sends endermen off; nothing spawns on barrier), each enderman held in a cell of barrier blocks
// two high, its eyes above them.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { RconClient } from "../server/rcon";
import { loadEvalConfig } from "../eval/config";
import { connectBot, disconnect } from "../eval/runner";
import { prepareBot } from "../eval/setup";
import { ARROW_SPEED, aimAt, shoot } from "./archery";
import { mine, place } from "./blocks";
import { Body } from "./body";
import { ActionError } from "./errors";
import { ENDERMAN_EYE_HEIGHT, gazeReport, lookVector } from "./gaze";
import { goTo } from "./nav";
import { pillar } from "./pillar";

let bot: Bot;
let rcon: RconClient;
let body: Body;
const trace = (): void => undefined;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);
const TAG = "gazeguard";

const X = 480;
const Z = 480;
const FEET = 100;
const guardOn = (process.env.GAZE_GUARD ?? "").trim().toLowerCase() !== "off";

async function fill(a: Vec3, b: Vec3, block: string): Promise<void> {
  for (let i = 0; i < 100; i++) {
    const out = await inEnd(`fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(out)) return;
    await sleep(100);
  }
  throw new Error(`fill did not take at ${a}`);
}
const set = (p: Vec3, block: string): Promise<void> => fill(p, p, block);

/** The site cleared, a pad of barrier under the bot, the bot on it with its kit. */
async function site(pad: { lo: Vec3; hi: Vec3 }): Promise<void> {
  await inEnd(`kill @e[tag=${TAG}]`);
  // In slices: a fill takes at most 32768 blocks.
  for (let y = FEET - 6; y <= FEET + 40; y += 12) await fill(new Vec3(X - 20, y, Z - 20), new Vec3(X + 40, Math.min(y + 11, FEET + 40), Z + 20), "minecraft:air");
  await fill(pad.lo, pad.hi, "minecraft:barrier");
  await rcon.send(`clear ${bot.username}`);
  for (const [item, n] of [["bow", 1], ["arrow", 16], ["stone", 32], ["iron_pickaxe", 1]] as const) await rcon.send(`give ${bot.username} minecraft:${item} ${n}`);
  // Looking down: no enderman sees its eyes met before the action.
  await inEnd(`tp ${bot.username} ${X + 0.5} ${FEET} ${Z + 0.5} -90 90`);
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline && !(bot.entity.position.distanceTo(new Vec3(X + 0.5, FEET, Z + 0.5)) < 0.1 && bot.entity.onGround && bot.inventory.items().length >= 4)) await sleep(100);
  await sleep(500);
}

/** An enderman with its feet at `feet`, on a barrier block, in a cell of barrier two high. */
async function enderman(feet: Vec3): Promise<Entity> {
  const f = feet.floored();
  await set(f.offset(0, -1, 0), "minecraft:barrier");
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) await fill(f.offset(dx, 0, dz), f.offset(dx, 1, dz), "minecraft:barrier");
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "enderman").map((e) => e.id));
  await inEnd(`summon minecraft:enderman ${f.x + 0.5} ${f.y} ${f.z + 0.5} {PersistenceRequired:1b,Tags:["${TAG}"]}`);
  const deadline = Date.now() + 8000;
  let e: Entity | undefined;
  while (Date.now() < deadline && !e) {
    e = Object.values(bot.entities).find((x) => x.name === "enderman" && !before.has(x.id) && x.position && x.position.distanceTo(f.offset(0.5, 0, 0.5)) < 0.8);
    if (!e) await sleep(100);
  }
  assert.ok(e, `the enderman at ${f}`);
  return e;
}

/** Every flag the endermen raise from now on: noticed (stared_at) and angry (creepy). */
function watchEndermen(): { noticed: Set<number>; angry: Set<number>; stop: () => void } {
  const keys = (bot.registry.entitiesByName as Record<string, { metadataKeys?: string[] }>).enderman.metadataKeys!;
  const staredAt = keys.indexOf("stared_at");
  const creepy = keys.indexOf("creepy");
  const noticed = new Set<number>();
  const angry = new Set<number>();
  const on = (e: Entity): void => {
    if (e.name !== "enderman") return;
    const m = e.metadata as unknown[];
    if (m[staredAt] === true) noticed.add(e.id);
    if (m[creepy] === true) angry.add(e.id);
  };
  bot.on("entityUpdate", on);
  return { noticed, angry, stop: () => bot.removeListener("entityUpdate", on) };
}

async function calm(what: string, action: () => Promise<unknown>): Promise<unknown> {
  await sleep(1500);
  const watch = watchEndermen();
  const turnedBefore = Object.values(gazeReport(bot).turned).reduce((a, b) => a + b, 0);
  let result: unknown;
  try {
    result = await action();
    await sleep(2000);
  } finally {
    watch.stop();
  }
  const turned = Object.values(gazeReport(bot).turned).reduce((a, b) => a + b, 0) - turnedBefore;
  const note = `${what}: ${watch.noticed.size} endermen noticed the bot, ${watch.angry.size} angry; ${turned} looks turned (guard ${guardOn ? "on" : "off"}); by caller ${JSON.stringify(gazeReport(bot).turned)}`;
  console.log(`# ${note}`);
  assert.equal(watch.noticed.size, 0, note);
  assert.equal(watch.angry.size, 0, note);
  return result;
}

before(async () => {
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  bot = await connectBot({ ...config, botUsername: "GazeTestBot" });
  bot.on("error", () => undefined);
  await rcon.send(`gamemode survival ${bot.username}`);
  await inEnd(`forceload add ${X - 20} ${Z - 20} ${X + 40} ${Z + 20}`);
  await inEnd(`tp ${bot.username} ${X + 0.5} ${FEET + 5} ${Z + 0.5}`);
  await set(new Vec3(X, FEET - 1, Z), "minecraft:barrier");
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline && !String(bot.game.dimension).endsWith("the_end")) await sleep(200);
  await rcon.send(`effect give ${bot.username} minecraft:resistance 1000 4 true`);
  await rcon.send(`effect give ${bot.username} minecraft:saturation 1000 1 true`);
  body = new Body(bot, { reflexes: false });
});

after(async () => {
  await inEnd(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await inEnd(`forceload remove ${X - 20} ${Z - 20} ${X + 40} ${Z + 20}`).catch(() => undefined);
  await rcon.send(`effect clear ${bot.username}`).catch(() => undefined);
  await prepareBot(bot, rcon, undefined, { x: 512, z: 512 }, trace).catch(() => undefined);
  await disconnect(bot);
  rcon?.close();
});

test("walking towards an enderman whose eyes are at the bot's eye height: the walk's looks keep off them", async () => {
  await site({ lo: new Vec3(X - 1, FEET - 1, Z - 1), hi: new Vec3(X + 11, FEET - 1, Z + 1) });
  // Its feet a block lower than the bot's, 14 out along the walk: its eyes 0.07 below the bot's.
  await enderman(new Vec3(X + 14, FEET - 1, Z));
  await calm("walk", () => goTo(body.context(), { x: X + 10, y: FEET, z: Z }, { range: 0, timeoutMs: 20000 }));
});

test("digging a block at head height with an enderman behind it: when it breaks, the look that stays on the hole is turned off its eyes", async () => {
  await site({ lo: new Vec3(X - 1, FEET - 1, Z - 1), hi: new Vec3(X + 3, FEET - 1, Z + 1) });
  await set(new Vec3(X + 2, FEET + 1, Z), "minecraft:stone");
  // 6 out, its eyes 0.07 below the bot's: the look at the stone's face (4.6° down) is 3.9° off them, the game's cone 5.2° there.
  await enderman(new Vec3(X + 6, FEET - 1, Z));
  await calm("dig", () => mine(body.context(), { x: X + 2, y: FEET + 1, z: Z }));
  assert.notEqual(bot.blockAt(new Vec3(X + 2, FEET + 1, Z))?.name, "stone");
});

test("placing on a block whose top's middle lies in an enderman's cone: the place clicks another point of the top", async () => {
  await site({ lo: new Vec3(X - 1, FEET - 1, Z - 1), hi: new Vec3(X + 5, FEET - 1, Z + 1) });
  await set(new Vec3(X + 4, FEET, Z), "minecraft:stone");
  // Its eyes 17 out, 2.07 below the bot's (6.9° down): seen just over the far edge of the stone's
  // top, 1.9° from the top's middle (8.8° down), well inside the game's cone of 3.1° there.
  await enderman(new Vec3(X + 17, FEET - 3, Z));
  await calm("place", () => place(body.context(), "stone", { x: X + 4, y: FEET + 1, z: Z }));
  assert.equal(bot.blockAt(new Vec3(X + 4, FEET + 1, Z))?.name, "stone");
});

test("a shot at a crystal with an enderman's eyes on the aim's line far behind it: the shot waits and is given up, the enderman calm", async () => {
  await site({ lo: new Vec3(X - 1, FEET - 1, Z - 1), hi: new Vec3(X + 1, FEET - 1, Z + 1) });
  await set(new Vec3(X + 12, FEET, Z), "minecraft:barrier");
  await inEnd(`summon minecraft:end_crystal ${X + 12.5} ${FEET + 1} ${Z + 0.5} {ShowBottom:0b,Tags:["${TAG}"]}`);
  await sleep(1000);
  const crystal = Object.values(bot.entities).find((e) => e.name === "end_crystal" && e.position.distanceTo(new Vec3(X + 12.5, FEET + 1, Z + 0.5)) < 0.5);
  assert.ok(crystal, "the crystal");
  const from = bot.entity.position.offset(0, 1.52, 0);
  const aim = aimAt(from, crystal.position.offset(0, 1, 0), { x: 0, y: 0, z: 0 }, ARROW_SPEED, 0, "low")!;
  // 30 out along the aim from the eyes.
  const eyes = bot.entity.position.offset(0, 1.62, 0).plus(lookVector(aim.yaw, aim.pitch).scaled(30));
  await enderman(eyes.offset(0, -ENDERMAN_EYE_HEIGHT, 0));
  const outcome = await calm("shoot", () => shoot(body.context(), crystal, { shots: 2, waitForLineMs: 3000, timeoutMs: 20000 }).catch((e: unknown) => e));
  if (guardOn) {
    assert.ok(outcome instanceof ActionError && /line of fire/.test(outcome.message), `the shot given up: ${String(outcome)}`);
    assert.ok(bot.entities[crystal.id], "the crystal still there");
  }
});

test("pillaring up beside an enderman: the looks straight down at the block below keep off its eyes", async () => {
  await site({ lo: new Vec3(X - 1, FEET - 1, Z - 1), hi: new Vec3(X + 1, FEET - 1, Z + 1) });
  await rcon.send(`give ${bot.username} minecraft:stone 32`);
  await sleep(500);
  // In the cell beside the bot's column: from 22 up the straight-down look is in the game's cone
  // (1.8° off its eyes at 33 up, the cone 2.3° there).
  await fill(new Vec3(X + 1, FEET - 1, Z), new Vec3(X + 1, FEET - 1, Z), "minecraft:air");
  await enderman(new Vec3(X + 1, FEET, Z));
  await rcon.send(`give ${bot.username} minecraft:stone 16`);
  // 30 is the most one call climbs.
  await calm("pillar", async () => {
    await pillar(body.context(), 30);
    return pillar(body.context(), 4);
  });
  assert.ok(bot.entity.position.y >= FEET + 33, `up the pillar: ${bot.entity.position.y}`);
});

test("the game's other way: endermen that a crystal's explosion hurts turn on the bot that shot it, its look nowhere near them", async (t) => {
  await site({ lo: new Vec3(X - 1, FEET - 1, Z - 1), hi: new Vec3(X + 1, FEET - 1, Z + 1) });
  await set(new Vec3(X + 16, FEET, Z), "minecraft:barrier");
  await inEnd(`summon minecraft:end_crystal ${X + 16.5} ${FEET + 1} ${Z + 0.5} {ShowBottom:0b,Tags:["${TAG}"]}`);
  // Two endermen 3 blocks to the sides of the crystal, out of every look at it.
  await enderman(new Vec3(X + 16, FEET, Z + 3));
  await enderman(new Vec3(X + 16, FEET, Z - 3));
  await sleep(1000);
  const crystal = Object.values(bot.entities).find((e) => e.name === "end_crystal" && e.position.distanceTo(new Vec3(X + 16.5, FEET + 1, Z + 0.5)) < 0.5);
  assert.ok(crystal, "the crystal");
  await sleep(1500);
  const watch = watchEndermen();
  try {
    const result = await shoot(body.context(), crystal, { shots: 3 });
    assert.ok(result.killed, "the crystal destroyed");
    await sleep(3000);
  } finally {
    watch.stop();
  }
  t.diagnostic(`after the explosion: ${watch.angry.size} of 2 endermen angry, ${watch.noticed.size} noticed`);
  assert.ok(watch.angry.size >= 1, `an enderman the explosion hurt turned angry: ${watch.angry.size}`);
});

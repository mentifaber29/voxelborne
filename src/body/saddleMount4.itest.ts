// Round mount4 (mount.ts saddleFirst, putSaddleOn; docs/phases/mount4.md): mc.mount puts a saddle the bot carries on a tame
// horse first, as a player does with the saddle in the hand (a click), and gets on then. The owner's game of 2026-12-14:
// the horse was tamed, a saddle given to the bot was never put on, and a bare horse is not steered (mount2). Cases on a
// test server, each on the line (mountKnobs.saddle off: the round before, the click with the empty hand only) and with
// the fix:
// - a tame bare horse, a saddle carried: the saddle is on it for the client and for the server, the bot sits on it, mc.goTo
//   rides it, and the bot carries one saddle fewer;
// - a horse that is not tame, a saddle carried: no click with the saddle (the game would only make it rear), the saddle
//   still carried, the mount as before;
// - the bot already on a bare tame horse, a saddle carried then: off, the saddle on, on again;
// - a horse that carries a saddle already: the carried one stays carried;
// - a tame donkey: the saddle goes on by the same click.
//
//   npm run test:file -- src/body/saddleMount4.itest.ts
//
// Env: MOUNT4_ARMS ("line,fix").
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { mountKnobs, saddled, seatedNow, steerOf, tameOf, vehicleOf } from "./mount";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

type Arm = "line" | "fix";
const ARMS = (process.env.MOUNT4_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter((s): s is Arm => s === "line" || s === "fix");

let arena: Arena;
const BOT = "SaddleTestBot";
const TAME = `{Tame:1b,attributes:[{id:"minecraft:movement_speed",base:0.225}]}`;
const WILD = "{Tame:0b,Temper:0,Age:0}";
const SADDLED = `{Tame:1b,equipment:{saddle:{id:"minecraft:saddle",count:1}},attributes:[{id:"minecraft:movement_speed",base:0.225}]}`;

before(async () => {
  arena = await openArena(BOT);
});

after(async () => {
  mountKnobs.saddle = true;
  arena?.body.reflexes.stop();
  await arena?.body.reflexes.settled().catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const run = (command: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${command}`);
const KIN = new Set(["horse", "donkey"]);
const animal = (bot: Bot): Entity | null => Object.values(bot.entities).find((e) => e !== bot.entity && KIN.has(e.name ?? "")) ?? null;
const flat = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);
const carried = (): number => arena.bot.inventory.items().filter((i) => i.name === "saddle").reduce((n, i) => n + i.count, 0);

/** The saddle the server has on the animal of `type`, as its data says. */
async function serverSaddle(type: string): Promise<boolean> {
  const out = await arena.cmd(`data get entity @e[type=minecraft:${type},limit=1] equipment`);
  return /minecraft:saddle/.test(out);
}

async function fresh(): Promise<void> {
  if (vehicleOf(arena.bot)) await arena.body.api().dismount().catch(() => undefined);
  await arena.reset();
  await eventually(() => animal(arena.bot) === null, "the last case's animal gone", 10000);
}

async function botTo(x: number, z: number): Promise<void> {
  const p = arena.at(x, 0, z);
  await arena.cmd(`tp {bot} ${p.x + 0.5} ${p.y} ${p.z + 0.5} 0 0`);
  await eventually(() => flat(arena.bot.entity.position, new Vec3(p.x + 0.5, p.y, p.z + 0.5)) < 0.3 && arena.bot.entity.onGround, "the bot at its start");
}

async function animalAt(type: "horse" | "donkey", x: number, z: number, nbt: string): Promise<Entity> {
  const p = arena.at(x, 0, z);
  // Each kind written out: the guard of the summons (testing/spawnHandGuard.test.ts) reads the kind off the command.
  if (type === "horse") await run(`summon minecraft:horse ${p.x + 0.5} ${p.y} ${p.z + 0.5} ${nbt}`);
  else await run(`summon minecraft:donkey ${p.x + 0.5} ${p.y} ${p.z + 0.5} ${nbt}`);
  await eventually(() => animal(arena.bot) !== null, `the ${type} in view`);
  // Its flags and its equipment come with the packets after the spawn's.
  await sleep(500);
  return animal(arena.bot)!;
}

async function giveSaddle(count = 1): Promise<void> {
  const before = carried();
  await arena.cmd(`give {bot} minecraft:saddle ${count}`);
  await eventually(() => carried() === before + count, "the saddle in the inventory");
}

test("mount4: a tame bare horse and a saddle carried: the saddle on it, the bot on it, mc.goTo rides it", { timeout: 240_000 }, async () => {
  for (const arm of ARMS) {
    mountKnobs.saddle = arm === "fix";
    await fresh();
    await botTo(-6, -3);
    const horse = await animalAt("horse", -6, 1, TAME);
    await giveSaddle();
    assert.equal(tameOf(arena.bot, horse), true, "the client is told it is tame");
    assert.equal(saddled(horse), false);
    try {
      const t0 = Date.now();
      const got = await arena.body.api().mount("horse");
      const seconds = (Date.now() - t0) / 1000;
      await sleep(300);
      const server = await serverSaddle("horse");
      console.log(`MEASURE mount4 tame ${arm}: "${got.text}" in ${seconds.toFixed(1)} s; saddled for the client ${saddled(horse)}, for the server ${server}; carried ${carried()}; steer ${steerOf(arena.bot)}; held ${arena.bot.heldItem?.name ?? "nothing"}`);
      assert.ok(seatedNow(arena.bot), "seated");
      assert.equal(vehicleOf(arena.bot)?.id, horse.id);
      if (arm === "fix") {
        assert.equal(saddled(horse), true, "the saddle is on it for the client");
        assert.equal(server, true, "and for the server");
        assert.equal(carried(), 0, "one saddle fewer");
        assert.equal(steerOf(arena.bot), "ride");
        assert.match(got.text, /put your saddle on it/);
        assert.match(got.text, /it is saddled: mc\.goTo rides it/);
        const goal = arena.at(4, 0, 1);
        const rode = await arena.body.api().goTo(goal, { range: 1.5, timeoutMs: 30000 });
        console.log(`MEASURE mount4 tame fix ride: ${JSON.stringify((rode as unknown as { rode?: unknown }).rode ?? null)}; still on it ${seatedNow(arena.bot)}`);
        assert.ok(seatedNow(arena.bot), "still on it after the ride");
        assert.ok(flat(horse.position, { x: goal.x + 0.5, z: goal.z + 0.5 }) < 3, "the horse at the place");
      } else {
        assert.equal(saddled(horse), false, "the line: no saddle on it");
        assert.equal(server, false);
        assert.equal(carried(), 1);
        assert.equal(steerOf(arena.bot), null);
        assert.match(got.text, /you cannot steer/);
      }
    } finally {
      mountKnobs.saddle = true;
    }
  }
});

test("mount4: a horse that is not tame gets no click with the saddle; one that carries a saddle keeps the carried one", { timeout: 240_000 }, async () => {
  await fresh();
  await botTo(-6, -3);
  const wild = await animalAt("horse", -6, 1, WILD);
  await giveSaddle();
  assert.equal(tameOf(arena.bot, wild), false, "the client is told nothing of a tame horse");
  const got = await arena.body.api().mount("horse");
  await sleep(300);
  console.log(`MEASURE mount4 wild: "${got.text}"; saddled ${saddled(wild)}, the server ${await serverSaddle("horse")}; carried ${carried()}`);
  assert.equal(saddled(wild), false);
  assert.equal(await serverSaddle("horse"), false);
  assert.equal(carried(), 1, "the saddle is still carried");
  assert.doesNotMatch(got.text, /saddle on it/);
  if (vehicleOf(arena.bot)) await arena.body.api().dismount().catch(() => undefined);

  await fresh();
  await botTo(-6, -3);
  const has = await animalAt("horse", -6, 1, SADDLED);
  await giveSaddle();
  assert.equal(saddled(has), true);
  const on = await arena.body.api().mount("horse");
  console.log(`MEASURE mount4 saddled already: "${on.text}"; carried ${carried()}`);
  assert.equal(carried(), 1, "nothing put on a saddled horse");
  assert.doesNotMatch(on.text, /put your saddle/);
  assert.equal(steerOf(arena.bot), "ride");
});

test("mount4: already on a bare tame horse, a saddle carried then: off, the saddle on, on again", { timeout: 240_000 }, async () => {
  for (const arm of ARMS) {
    mountKnobs.saddle = arm === "fix";
    await fresh();
    await botTo(-6, -3);
    const horse = await animalAt("horse", -6, 1, TAME);
    try {
      const first = await arena.body.api().mount(horse.id);
      assert.match(first.text, /you cannot steer/);
      assert.ok(seatedNow(arena.bot));
      await giveSaddle();
      const again = await arena.body.api().mount(horse.id);
      await sleep(300);
      console.log(`MEASURE mount4 seated ${arm}: "${again.text}"; saddled ${saddled(horse)}; carried ${carried()}; seated ${seatedNow(arena.bot)}; steer ${steerOf(arena.bot)}`);
      assert.ok(seatedNow(arena.bot), "on it at the end");
      assert.equal(vehicleOf(arena.bot)?.id, horse.id);
      if (arm === "fix") {
        assert.equal(saddled(horse), true);
        assert.equal(carried(), 0);
        assert.equal(steerOf(arena.bot), "ride");
        assert.match(again.text, /put your saddle on it/);
      } else {
        assert.equal(saddled(horse), false);
        assert.equal(carried(), 1);
        assert.match(again.text, /already on the horse/);
      }
    } finally {
      mountKnobs.saddle = true;
    }
  }
});

test("mount4: a tame donkey takes the saddle by the same click", { timeout: 120_000 }, async () => {
  await fresh();
  await botTo(-6, -3);
  const donkey = await animalAt("donkey", -6, 1, "{Tame:1b}");
  await giveSaddle();
  assert.equal(tameOf(arena.bot, donkey), true);
  const got = await arena.body.api().mount("donkey");
  await sleep(300);
  console.log(`MEASURE mount4 donkey: "${got.text}"; saddled ${saddled(donkey)}, the server ${await serverSaddle("donkey")}; carried ${carried()}; steer ${steerOf(arena.bot)}`);
  assert.equal(saddled(donkey), true);
  assert.equal(await serverSaddle("donkey"), true);
  assert.equal(carried(), 0);
  assert.equal(steerOf(arena.bot), "ride");
});

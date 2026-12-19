// Round follow1c (orders.ts followKnobs.ashore; docs/phases/follow1.md section 7): a follow from a boat's first seat whose
// player stands on the land. The order's own program on a test server, on the line (the knob off: the row ends against the
// bank, "unreachable", and the program rows against it again for as long as the player is in view) and with the fix (out
// of the boat at the bank and on foot to the player).
// - a pond 17 by 9, the bot in the first seat of a boat on it, the player on the land 9 blocks south of the pond;
// - with the fix, the player then steps onto the far side of the land: the bot follows on foot (no boat any more).
// Round follow1d (followKnobs.take, mount.ts dismount `take`; section 8): out of the boat, the bot breaks it and picks its
// item up. The arm "left" is follow1c's (ashore on, take off: the boat stays at the bank); "fix" has both on.
//
//   npm run test:file -- src/brain/talk/followAshore1c.itest.ts
//
// Env: FOLLOW1C_ARMS ("line,left,fix").
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import mineflayer, { type Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { holdsWater } from "../../body/breathing";
import { seatedNow, vehicleOf } from "../../body/mount";
import { openArena, type Arena } from "../../body/testing/arena";
import { eventually, sleep } from "../../body/testing/helpers";
import { loadEvalConfig } from "../../eval/config";
import { followKnobs, orderProgram } from "./orders";

type Arm = "line" | "left" | "fix";
const ARMS = (process.env.FOLLOW1C_ARMS ?? "line,left,fix").split(",").map((s) => s.trim()).filter((s): s is Arm => s === "line" || s === "left" || s === "fix");

let arena: Arena;
let peer: Bot;
const BOT = "FollowTestBot";
const PEER = "FollowPeer";

before(async () => {
  arena = await openArena(BOT);
  const config = loadEvalConfig();
  peer = await new Promise<Bot>((resolve, reject) => {
    const bot = mineflayer.createBot({ host: config.mcHost, port: config.mcPort, username: PEER, auth: "offline", ...(config.mcVersion !== "auto" ? { version: config.mcVersion } : {}) });
    const timer = setTimeout(() => reject(new Error("the second player did not spawn within 30 s")), 30000);
    bot.once("spawn", () => {
      clearTimeout(timer);
      resolve(bot);
    });
    bot.once("error", reject);
  });
  peer.on("error", () => undefined);
  await arena.cmd(`gamemode survival ${PEER}`);
});

after(async () => {
  Object.assign(followKnobs, { ashore: true, take: true });
  arena?.body.reflexes.stop();
  await arena?.body.reflexes.settled().catch(() => undefined);
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 3000);
    peer?.once("end", () => {
      clearTimeout(timer);
      resolve();
    });
    peer?.quit();
  });
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const run = (command: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${command}`);
const fmt = (p: { x: number; y: number; z: number }): string => `(${(p.x - arena.origin.x).toFixed(1)}, ${(p.y - arena.origin.y).toFixed(1)}, ${(p.z - arena.origin.z).toFixed(1)})`;
const boatOf = (bot: Bot): Entity | null => Object.values(bot.entities).find((e) => e !== bot.entity && (e.name ?? "").endsWith("_boat")) ?? null;
const flat = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);
const middle = (p: { x: number; y: number; z: number }): Vec3 => new Vec3(p.x + 0.5, p.y, p.z + 0.5);

async function peerTo(x: number, z: number): Promise<Vec3> {
  const p = arena.at(x, 0, z);
  await arena.cmd(`tp ${PEER} ${p.x + 0.5} ${p.y} ${p.z + 0.5} 180 0`);
  await eventually(() => flat(peer.entity.position, middle(p)) < 0.5, "the player at its place");
  const seen = (): Entity | undefined => Object.values(arena.bot.entities).find((e) => e.username === PEER);
  await eventually(() => {
    const e = seen();
    return e !== undefined && flat(e.position, middle(p)) < 0.5;
  }, "the bot sees the player there");
  return middle(p);
}

/** True once `test` holds, false when `ms` are over. */
async function within(ms: number, test: () => boolean): Promise<boolean> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (test()) return true;
    await sleep(100);
  }
  return test();
}

const carriedBoats = (): number => arena.bot.inventory.items().filter((i) => i.name === "oak_boat").reduce((n, i) => n + i.count, 0);

test("follow1c, follow1d: a follow from a boat, its player on the land: the line stays in the boat at the bank; out of it and on foot, the boat left or taken along", { timeout: 300_000 }, async () => {
  for (const arm of ARMS) {
    Object.assign(followKnobs, { ashore: arm !== "line", take: arm === "fix" });
    if (vehicleOf(arena.bot)) await arena.body.api().dismount().catch(() => undefined);
    await arena.reset();
    await eventually(() => boatOf(arena.bot) === null, "the last case's boat gone", 10000);
    // A pond 17 by 9, one deep, as mount2's.
    const filled = await run(`fill ${arena.at(-8, -1, -11).x} ${arena.at(-8, -1, -11).y} ${arena.at(-8, -1, -11).z} ${arena.at(8, -1, -3).x} ${arena.at(8, -1, -3).y} ${arena.at(8, -1, -3).z} minecraft:water`);
    assert.match(filled, /Successfully filled/, filled);
    const start = arena.at(-10, 0, -7);
    await arena.cmd(`tp {bot} ${start.x + 0.5} ${start.y} ${start.z + 0.5} -90 0`);
    await eventually(() => flat(arena.bot.entity.position, middle(start)) < 0.3 && arena.bot.entity.onGround, "the bot at its start");
    const boatAt = arena.at(-7, 0, -7);
    await run(`summon minecraft:oak_boat ${boatAt.x + 0.5} ${boatAt.y} ${boatAt.z + 0.5} {Rotation:[-90f,0f]}`);
    await eventually(() => boatOf(arena.bot) !== null, "the boat in view");
    await sleep(800);
    const got = await arena.body.api().mount("boat");
    assert.equal(got.first, true);
    assert.equal(arena.body.api().observe().riding?.steer, "row");
    const player = await peerTo(6, 6);
    const from = flat(arena.bot.entity.position, player);

    const began = Date.now();
    const program = arena.body.runProgram(orderProgram({ player: PEER, kind: "follow" }), { timeoutMs: 120_000 });
    try {
      const near = (): boolean => !seatedNow(arena.bot) && flat(arena.bot.entity.position, player) <= 3.5;
      const arrived = await within(arm === "line" ? 30_000 : 60_000, near);
      const seconds = (Date.now() - began) / 1000;
      const feet = arena.bot.entity.position;
      console.log(
        `MEASURE follow1c ${arm}: the player on the land ${from.toFixed(1)} blocks off; after ${seconds.toFixed(1)} s the bot is ${seatedNow(arena.bot) ? "in the boat" : "on foot"} at ${fmt(feet)}, ` +
          `${flat(feet, player).toFixed(1)} blocks from the player${arrived ? "" : " (not with them)"}; the boat ${boatOf(arena.bot) ? "lies there" : "is gone"}, ${carriedBoats()} carried`
      );
      if (arm === "line") {
        assert.equal(arrived, false, "line: never with the player");
        assert.equal(seatedNow(arena.bot), true, "line: still in the boat");
        assert.ok(feet.z < arena.origin.z - 2, `line: on the pond, at its south bank (${fmt(feet)})`);
        continue;
      }
      assert.equal(arrived, true, `${arm}: with the player, on foot`);
      assert.equal(holdsWater(arena.bot.blockAt(feet.floored())), false, "on the land");
      if (arm === "fix") {
        assert.equal(boatOf(arena.bot), null, "fix: the boat broken");
        assert.equal(carriedBoats(), 1, "fix: and its item carried");
      } else {
        assert.notEqual(boatOf(arena.bot), null, "left: the boat stays at the bank");
        assert.equal(carriedBoats(), 0);
      }
      // The player walks on (set 14 blocks west): followed on foot.
      const next = await peerTo(-8, 8);
      const again = await within(30_000, () => !seatedNow(arena.bot) && flat(arena.bot.entity.position, next) <= 3.5);
      console.log(`MEASURE follow1c ${arm}, the player 14 blocks on: ${again ? "followed" : "not followed"} after ${((Date.now() - began) / 1000).toFixed(1)} s in all, the bot at ${fmt(arena.bot.entity.position)}`);
      assert.equal(again, true, "and the follow goes on on foot");
    } finally {
      arena.body.interrupt("the test ends the follow");
      const result = await program;
      const logs = result.logs.join(" | ");
      console.log(`MEASURE follow1c ${arm} program: ${result.status}; logs: ${logs.slice(0, 700)}`);
      if (arm !== "line") {
        assert.match(logs, /follow unreachable rowed the oak_boat [\d.]+ blocks to the bank/);
        assert.match(logs, arm === "fix" ? /follow out of the oak_boat, on foot from here; took the oak_boat along/ : /follow out of the oak_boat, on foot from here(?! *;)/);
        assert.equal((logs.match(/out of the oak_boat/g) ?? []).length, 1, "out of the boat once");
      } else {
        assert.ok((logs.match(/follow unreachable rowed the oak_boat/g) ?? []).length >= 2, "line: against the bank again and again");
        assert.doesNotMatch(logs, /on foot from here/);
      }
    }
  }
});

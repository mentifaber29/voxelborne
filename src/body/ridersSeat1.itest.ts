// Round seat1 (riders.ts, docs/phases/seat1.md): a second, real player gets into a boat, out of it again and walks off, as
// the owner did in their own world on 2026-12-11. Where the bot's client has that player afterwards, and where mc.give
// throws: on the line (ridersKnobs.leave off) the player is put back on the empty boat with the boat's packets and the
// items are thrown there; with the fix it is where it walks and gets them.
//
//   npm run test:file -- src/body/ridersSeat1.itest.ts
//
// Env: SEAT1_ARMS ("line,fix"), SEAT1_REPS (1).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import mineflayer, { type Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { countInventory } from "../core/worldState";
import { loadEvalConfig } from "../eval/config";
import type { GiveResult } from "./give";
import { inventoryCount } from "./items";
import { riderPosition, ridersKnobs } from "./riders";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

type Arm = "line" | "fix";
const ARMS = (process.env.SEAT1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter((s): s is Arm => s === "line" || s === "fix");
const REPS = Number(process.env.SEAT1_REPS ?? 1);

let arena: Arena;
let peer: Bot;
const PEER = "SeatPeer";
/** The lane the boat lies in, 5 south of the bot's; the second player walks off 3 beside it, on the side it got out on (a player that walks into a boat on land pushes it along). */
const LANE = 5;

before(async () => {
  arena = await openArena("SeatTestBot");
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
  ridersKnobs.leave = true;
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

/** The second player as the bot's client has it. */
const seen = (): Entity | null => arena.bot.players[PEER]?.entity ?? null;
/** How far the bot's client has the second player from where that player is (its own client's place). */
const off = (): number => seen()?.position.distanceTo(peer.entity.position) ?? Infinity;
const isBoat = (e: Entity): boolean => (e.name ?? "").endsWith("_boat");
const boatOf = (bot: Bot): Entity | null => Object.values(bot.entities).find(isBoat) ?? null;
const ridersOf = (e: Entity | null): Entity[] => (e as unknown as { passengers?: Entity[] } | null)?.passengers ?? [];
const fmt = (p: { x: number; y: number; z: number } | undefined | null): string => (p ? `(${(p.x - arena.origin.x).toFixed(1)}, ${(p.y - arena.origin.y).toFixed(1)}, ${(p.z - arena.origin.z).toFixed(1)})` : "nowhere");

interface Outcome {
  /** While it rode: how far the bot's client had the rider from its seat on the boat, at the worst after the boat's first packet. */
  ridingOff: number;
  /** Packets of the empty boat in the watch after the walk (the bot's client's entityMoved). */
  boatPackets: number;
  /** After the walk, over the watch: the worst and the last distance between where the bot's client has the player and where it is. */
  worst: number;
  last: number;
  /** The share of the watch's samples more than 2 blocks off. */
  shareOff: number;
  give: GiveResult | string;
  /** Where the bot stood when the give was over, from the player. */
  botFromPeer: number;
  got: number;
  walked: "walked" | "teleported";
}

async function ride(arm: Arm): Promise<Outcome> {
  ridersKnobs.leave = arm === "fix";
  await arena.reset();
  const start = arena.at(-8, 0, LANE);
  const boatAt = arena.at(-10, 0, LANE);
  const goal = arena.at(8, 0, LANE);
  await arena.cmd(`clear ${PEER}`);
  await arena.cmd(`tp ${PEER} ${start.x + 0.5} ${start.y} ${start.z + 0.5} 90 0`);
  await eventually(() => Math.abs(peer.entity.position.x - (start.x + 0.5)) < 0.5 && Math.abs((seen()?.position.x ?? Infinity) - (start.x + 0.5)) < 0.5, "the second player in its lane, in the bot's view");
  await arena.cmd(`execute in minecraft:overworld run summon minecraft:oak_boat ${boatAt.x + 0.5} ${boatAt.y} ${boatAt.z + 0.5}`);
  await eventually(() => boatOf(peer) !== null && boatOf(arena.bot) !== null, "the boat in both views");
  const boat = boatOf(arena.bot)!;
  let packets = 0;
  const onMoved = (e: Entity): void => {
    if (e === boat) packets += 1;
  };
  arena.bot.on("entityMoved", onMoved);
  try {
    // In, as a player gets in: the click on the boat (the packets a client sends for it).
    const theirs = boatOf(peer)!;
    peer._client.write("use_entity", { target: theirs.id, mouse: 2, x: 0, y: 0.3, z: 0, hand: 0, sneaking: false });
    peer._client.write("use_entity", { target: theirs.id, mouse: 0, hand: 0, sneaking: false });
    await eventually(() => ridersOf(boat).some((r) => r === seen()), "the second player a rider of the boat in the bot's view");
    // Riding: with the boat's next packet the rider sits on the boat for the bot's client (6a), on both arms.
    const before = packets;
    await eventually(() => packets > before, "a packet of the boat with its rider", 8000);
    let ridingOff = 0;
    for (let i = 0; i < 10; i++) {
      ridingOff = Math.max(ridingOff, seen()?.position.distanceTo(riderPosition(boat)) ?? Infinity);
      await sleep(100);
    }
    // Out, as a player gets out: the sneak key, let go once the server has taken it out of the boat.
    const out = new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => resolve(false), 4000);
      const onPassengers = (packet: { entityId: number; passengers: number[] }): void => {
        if (packet.entityId !== theirs.id || packet.passengers.includes(peer.entity.id)) return;
        clearTimeout(timer);
        peer._client.removeListener("set_passengers", onPassengers);
        resolve(true);
      };
      peer._client.on("set_passengers", onPassengers);
    });
    const input = (shift: boolean): void => peer._client.write("player_input", { inputs: { forward: false, backward: false, left: false, right: false, jump: false, shift, sprint: false } });
    input(true);
    assert.ok(await out, "the server took the second player out of the boat");
    input(false);
    (peer as unknown as { vehicle: Entity | null }).vehicle = null;
    await sleep(300);
    // Off on foot: 3 to the side it got out on, clear of the boat, then 18 blocks east; teleported there only if its client
    // does not walk.
    let walked: Outcome["walked"] = "walked";
    const side = boatAt.z + 0.5 + (peer.entity.position.z >= boatAt.z + 0.5 ? 3 : -3);
    const leg = async (x: number, z: number, there: () => boolean): Promise<void> => {
      await peer.lookAt(new Vec3(x, peer.entity.position.y + 1.62, z), true);
      peer.setControlState("forward", true);
      try {
        await eventually(there, "the second player at the end of its leg", 9000);
      } finally {
        peer.setControlState("forward", false);
      }
    };
    try {
      await leg(peer.entity.position.x, side, () => Math.abs(peer.entity.position.z - side) < 0.4);
      await leg(goal.x + 2, side, () => peer.entity.position.x >= goal.x);
    } catch {
      walked = "teleported";
      await arena.cmd(`tp ${PEER} ${goal.x + 0.5} ${goal.y} ${side} 90 0`);
      await eventually(() => Math.abs(peer.entity.position.x - (goal.x + 0.5)) < 0.5, "the second player teleported to the other end");
    }
    await sleep(500);
    // The watch: where the bot's client has it while it stands there and the empty boat lies where it was left.
    packets = 0;
    let worst = 0;
    let offs = 0;
    const samples = 80;
    for (let i = 0; i < samples; i++) {
      const d = off();
      worst = Math.max(worst, d);
      if (d > 2) offs += 1;
      await sleep(100);
    }
    const last = off();
    const boatPackets = packets;
    // The hand-over: 4 cooked_porkchop, as the owner asked.
    await arena.cmd("give {bot} minecraft:cooked_porkchop 4");
    await eventually(() => inventoryCount(arena.bot, "cooked_porkchop") === 4, "the porkchops arrived");
    const give = await arena.body.api().give(PEER, "cooked_porkchop", 4).catch((e: Error & { code?: string }) => `${e.code ?? "error"}: ${e.message}`);
    const botFromPeer = arena.bot.entity.position.distanceTo(peer.entity.position);
    await eventually(() => (countInventory(peer.inventory.slots).cooked_porkchop ?? 0) === 4, "picked up", 5000).catch(() => undefined);
    const got = countInventory(peer.inventory.slots).cooked_porkchop ?? 0;
    const outcome: Outcome = { ridingOff, boatPackets, worst, last, shareOff: offs / samples, give, botFromPeer, got, walked };
    console.log(
      `MEASURE seat1 ${arm}: riding, the rider ${ridingOff.toFixed(2)} from its seat at the worst; out and ${walked} to ${fmt(peer.entity.position)}, the boat at ${fmt(boat.position)}: ` +
        `in 8 s ${boatPackets} packets of the empty boat, the bot's client has the player ${worst.toFixed(1)} off at the worst, ${last.toFixed(1)} at the end, more than 2 off in ${Math.round(outcome.shareOff * 100)} % of the samples; ` +
        `give: ${typeof give === "string" ? give : JSON.stringify(give)}; the bot then ${botFromPeer.toFixed(1)} from the player, who got ${got} of 4`
    );
    return outcome;
  } finally {
    arena.bot.removeListener("entityMoved", onMoved);
    peer.setControlState("forward", false);
  }
}

test("seat1: a player out of a boat is where it walks for the bot, not on the boat; what is given to it is thrown to it", { timeout: 600_000 }, async () => {
  for (let rep = 0; rep < REPS; rep++) {
    for (const arm of ARMS) {
      const o = await ride(arm);
      assert.ok(o.ridingOff < 0.5, `${arm}: riding, the rider is on the boat for the bot (6a): ${o.ridingOff.toFixed(2)} from its seat`);
      if (arm === "line") {
        // The line shows the case: the player put back on the boat it left, 18 blocks from where it stands.
        assert.ok(o.worst > 10, `line: the bot's client has the player back on the boat (${o.worst.toFixed(1)} off at the worst)`);
      } else {
        assert.ok(o.worst < 1.5, `fix: the bot's client has the player where it is (${o.worst.toFixed(1)} off at the worst)`);
        assert.equal(o.walked, "walked", "fix: the player walked off as a player does");
        assert.ok(typeof o.give !== "string", `fix: the give ended well (${String(o.give)})`);
        assert.equal((o.give as GiveResult).notPickedUp, undefined, "fix: nothing left lying");
        assert.ok(o.botFromPeer < 6, `fix: the bot went to the player (${o.botFromPeer.toFixed(1)} from it)`);
        assert.equal(o.got, 4, "fix: the player got the 4 porkchops");
      }
    }
  }
});

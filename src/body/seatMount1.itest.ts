// Round mount1 (mount.ts, docs/phases/mount1.md): the bot gets into and onto what stands there, as a player does, and
// rides along. Five cases on a test server, with a second, real player (a plain client) where one is needed:
// - the owner's case: a player sits in a boat, the bot gets into it (mc.mount(<player>)), the player rows 6 blocks, the
//   bot gets out again. Where the server has the bot against where the bot's own client has it: on the line
//   (mountKnobs.follow off) the client stays where it clicked; with the fix it rides along.
// - a call that walks while seated: on the line (mountKnobs.offFirst off) the walk stands in the seat until it gives up;
//   with the fix the bot gets out first and arrives.
// - a minecart on powered rails: the bot gets in, the rails are powered, the cart carries it.
// - a horse: a tame one keeps it (clicked with the empty hand); a wild one throws it off, and the body knows.
// - a mob's hit while seated: quiet until the hit, then the reflexes as on foot, the first of them out of the boat.
//
//   npm run test:file -- src/body/seatMount1.itest.ts
//
// Env: MOUNT1_ARMS ("line,fix").
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import mineflayer, { type Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { loadEvalConfig } from "../eval/config";
import { mountKnobs, seatedNow, vehicleOf, type MountResult } from "./mount";
import { boatWallKnobs } from "./nav";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

type Arm = "line" | "fix";
const ARMS = (process.env.MOUNT1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter((s): s is Arm => s === "line" || s === "fix");

let arena: Arena;
let peer: Bot;
/** The server's last word on each vehicle's passengers (entity ids), from its packets to the second player. */
const seats = new Map<number, number[]>();
const BOT = "MountTestBot";
const PEER = "MountPeer";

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
  // What the server says of each vehicle's riders, as the second player's client is sent it.
  peer._client.on("set_passengers", (packet: { entityId: number; passengers: number[] }) => {
    seats.set(packet.entityId, packet.passengers ?? []);
  });
  await arena.cmd(`gamemode survival ${PEER}`);
});

after(async () => {
  mountKnobs.follow = true;
  mountKnobs.offFirst = true;
  mountKnobs.quiet = true;
  boatWallKnobs.round = true;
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
const fmt = (p: { x: number; y: number; z: number } | undefined | null): string => (p ? `(${(p.x - arena.origin.x).toFixed(1)}, ${(p.y - arena.origin.y).toFixed(1)}, ${(p.z - arena.origin.z).toFixed(1)})` : "nowhere");
const named = (bot: Bot, test: (name: string) => boolean): Entity | null => Object.values(bot.entities).find((e) => e !== bot.entity && test(e.name ?? "")) ?? null;
const isBoat = (name: string): boolean => name.endsWith("_boat");
const rideLines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" && e.name === "ride" ? [e.detail] : []));
const reflexNames = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" && e.name !== "ride" ? [e.name] : []));

/** Where the server has a player (a passenger: in its seat). */
async function serverPos(name: string): Promise<Vec3> {
  const out = await arena.cmd(`data get entity ${name} Pos`);
  const m = out.match(/\[(-?[\d.]+)d, (-?[\d.]+)d, (-?[\d.]+)d\]/);
  assert.ok(m, `the server's place of ${name}: ${out}`);
  return new Vec3(Number(m[1]), Number(m[2]), Number(m[3]));
}

/** Whether the server has a player in or on a vehicle (a player's data names its vehicle only while it is the one player on it). */
async function serverRides(name: string): Promise<boolean> {
  return !/no elements|Found no/i.test(await arena.cmd(`data get entity ${name} RootVehicle`));
}

const RIDDEN = (n: string): boolean => isBoat(n) || n === "minecart" || n === "horse" || n === "husk";

/** A fresh box with nothing of the last case left in either view. */
async function fresh(): Promise<void> {
  await arena.reset();
  await eventually(() => named(arena.bot, RIDDEN) === null && named(peer, RIDDEN) === null, "the last case's vehicles and mobs gone from both views", 10000);
}

/** How far the bot's own client has itself from where the server has it. */
async function selfOff(): Promise<number> {
  const server = await serverPos(BOT);
  return arena.bot.entity.position.distanceTo(server);
}

/** A walk back to the middle of the box; how far from it the bot ends. */
async function walkBack(): Promise<number> {
  const back = arena.at(0, 0, 0);
  await arena.body.api().goTo(back, { range: 1, timeoutMs: 20000 });
  // At rest before anything is compared with the server's word: its last steps reach the server a tick or two late.
  await sleep(700);
  return arena.bot.entity.position.distanceTo(new Vec3(back.x + 0.5, back.y, back.z + 0.5));
}

async function parkPeer(): Promise<void> {
  (peer as unknown as { vehicle: Entity | null }).vehicle = null;
  const corner = arena.at(-10, 0, 10);
  await arena.cmd(`tp ${PEER} ${corner.x + 0.5} ${corner.y} ${corner.z + 0.5} 0 0`);
}

/** Leaves the seat whatever the knobs are, for a case's end. */
async function offAnything(): Promise<void> {
  const knobs = { ...mountKnobs };
  Object.assign(mountKnobs, { follow: true, offFirst: true, quiet: true });
  try {
    if (vehicleOf(arena.bot)) await arena.body.api().dismount().catch(() => undefined);
  } finally {
    Object.assign(mountKnobs, knobs);
  }
}

test("mount1: into a player's boat, rowed along, out again; the bot's own place rides along", { timeout: 300_000 }, async () => {
  for (const arm of ARMS) {
    mountKnobs.follow = arm === "fix";
    await fresh();
    const cursor = arena.body.events.cursor();
    const start = arena.at(-6, 0, 4);
    const boatAt = arena.at(-8, 0, 4);
    await arena.cmd(`tp ${PEER} ${start.x + 0.5} ${start.y} ${start.z + 0.5} 90 0`);
    (peer as unknown as { vehicle: Entity | null }).vehicle = null;
    await eventually(() => Math.abs(peer.entity.position.x - (start.x + 0.5)) < 0.5 && arena.bot.players[PEER]?.entity !== undefined, "the second player in its place, in the bot's view");
    await run(`summon minecraft:oak_boat ${boatAt.x + 0.5} ${boatAt.y} ${boatAt.z + 0.5}`);
    await eventually(() => named(peer, isBoat) !== null && named(arena.bot, isBoat) !== null, "the boat in both views");
    const theirs = named(peer, isBoat)!;
    const boat = named(arena.bot, isBoat)!;
    peer._client.write("use_entity", { target: theirs.id, mouse: 2, x: 0, y: 0.3, z: 0, hand: 0, sneaking: false });
    peer._client.write("use_entity", { target: theirs.id, mouse: 0, hand: 0, sneaking: false });
    await eventually(() => ((boat as unknown as { passengers?: Entity[] }).passengers ?? []).some((r) => r === arena.bot.players[PEER]?.entity), "the second player in the boat, in the bot's view");
    // An empty boat nearer to the bot than the player's.
    const spare = arena.at(2, 0, -3);
    await run(`summon minecraft:oak_boat ${spare.x + 0.5} ${spare.y} ${spare.z + 0.5}`);
    await eventually(() => Object.values(arena.bot.entities).filter((e) => isBoat(e.name ?? "")).length === 2, "the spare boat in view");
    try {
      // The owner's "get in" (said in German), as the order's program has it (orders.ts): the chat model says "boat"
      // for it, and with the player named it is the boat that player sits in, not the nearer one.
      const t0 = Date.now();
      const got = await arena.body.api().mount("boat", { with: PEER });
      const seconds = (Date.now() - t0) / 1000;
      assert.equal(got.riding, "oak_boat");
      assert.deepEqual(got.with, [PEER]);
      assert.equal(got.first, false, "the player has the first seat");
      const me = arena.bot.entity.id;
      await eventually(() => (seats.get(theirs.id) ?? []).includes(me), "the server tells the second player of the bot in its boat");
      assert.deepEqual(seats.get(theirs.id), [peer.entity.id, me], "the server has the player in the boat's first seat and the bot in its second");
      const seated = await selfOff();
      // Rowed: the player's client moves its boat, as the game's does (6 blocks east at 3 blocks a second).
      let x = theirs.position.x;
      const { y, z } = theirs.position;
      for (let i = 0; i < 40; i++) {
        x += 0.15;
        peer._client.write("vehicle_move", { x, y, z, yaw: -90, pitch: 0, onGround: true });
        await sleep(50);
      }
      await sleep(600);
      const server = await serverPos(BOT);
      const rode = server.x - (boatAt.x + 0.5);
      const off = arena.bot.entity.position.distanceTo(server);
      const riding = arena.body.api().observe().riding;
      console.log(
        `MEASURE mount1 boat ${arm}: in after ${seconds.toFixed(1)} s (${got.text}); seated, the bot's client ${seated.toFixed(2)} from where the server has it; rowed ${rode.toFixed(1)} blocks: ` +
          `the client ${off.toFixed(2)} off (client ${fmt(arena.bot.entity.position)}, server ${fmt(server)}); observation: ${JSON.stringify(riding ?? null)}`
      );
      assert.ok(rode > 4, `the boat was rowed with the bot in it (${rode.toFixed(1)} blocks)`);
      if (arm === "line") {
        assert.ok(off > 3, `line: the bot's client stays where it got in (${off.toFixed(1)} from where the server has it)`);
      } else {
        assert.ok(seated < 0.7, `fix: seated, the client is where the server has it (${seated.toFixed(2)} off)`);
        assert.ok(off < 0.7, `fix: rowed along, the client is where the server has it (${off.toFixed(2)} off)`);
        assert.deepEqual(riding, { vehicle: "oak_boat", id: boat.id, with: [PEER], first: false });
        assert.equal(seatedNow(arena.bot), true);
        // Out again, and on its feet: a walk works.
        const left = await arena.body.api().dismount();
        assert.equal(left.left, "oak_boat");
        await eventually(() => !(seats.get(theirs.id) ?? []).includes(me), "the server has the bot out of the boat");
        assert.deepEqual(seats.get(theirs.id), [peer.entity.id], "and the player still in it");
        assert.equal(arena.body.api().observe().riding, undefined);
        const from = await walkBack();
        assert.ok(from <= 2, `on its feet again: walked back (${from.toFixed(1)} from the goal)`);
        assert.ok((await selfOff()) < 0.5, "and the client is where the server has it");
        assert.deepEqual(rideLines(cursor), [], "its own way out is no event");
      }
    } finally {
      await offAnything();
      mountKnobs.follow = true;
      await parkPeer();
    }
  }
});

test("mount1: a call that walks while seated gets out first; the wait stays in the seat", { timeout: 300_000 }, async () => {
  for (const arm of ARMS) {
    mountKnobs.offFirst = arm === "fix";
    await fresh();
    await parkPeer();
    const cursor = arena.body.events.cursor();
    const boatAt = arena.at(-6, 0, -4);
    await run(`summon minecraft:oak_boat ${boatAt.x + 0.5} ${boatAt.y} ${boatAt.z + 0.5}`);
    await eventually(() => named(arena.bot, isBoat) !== null, "the boat in view");
    try {
      const got = await arena.body.api().mount("boat");
      assert.equal(got.first, true, "alone in it: the first seat");
      assert.deepEqual(got.with, []);
      await arena.body.api().wait(400);
      assert.equal(seatedNow(arena.bot), true, "a wait is answered in the seat");
      const goal = arena.at(6, 0, -4);
      const t0 = Date.now();
      const walk = await arena.body
        .api()
        .goTo(goal, { range: 1, timeoutMs: 9000 })
        .then(
          (r) => `arrived ${r.distance} from the goal`,
          (e: Error & { code?: string }) => `${e.code ?? "error"}: ${e.message.slice(0, 120)}`
        );
      const seconds = (Date.now() - t0) / 1000;
      const from = arena.bot.entity.position.distanceTo(new Vec3(goal.x + 0.5, goal.y, goal.z + 0.5));
      const still = await serverRides(BOT);
      console.log(`MEASURE mount1 walk ${arm}: mc.goTo 12 blocks off, seated: ${walk} after ${seconds.toFixed(1)} s; the bot ${from.toFixed(1)} from the goal, ${still ? "still in the boat" : "out of the boat"}; said: ${JSON.stringify(rideLines(cursor))}`);
      if (arm === "line") {
        assert.ok(still, "line: the walk begins seated and the bot stays in the boat");
        assert.ok(from > 8, `line: it gets nowhere (${from.toFixed(1)} from the goal)`);
      } else {
        assert.match(walk, /^arrived/, "fix: the walk arrived");
        assert.equal(still, false, "fix: out of the boat");
        assert.ok(from <= 2, `fix: at the goal (${from.toFixed(1)} off)`);
        assert.deepEqual(rideLines(cursor), ["off the oak_boat first, for mc.goTo (seated, the body cannot walk)"]);
      }
    } finally {
      await offAnything();
      mountKnobs.offFirst = true;
    }
  }
});

test("mount1: beside a boat someone sits in, a walk whose way leads through it goes round (the server lets no player into its box)", { timeout: 300_000 }, async () => {
  const boatAt = arena.at(0, 0, -6);
  const centre = new Vec3(boatAt.x + 0.5, boatAt.y, boatAt.z + 0.5);
  /** The boat set, the second player in it. */
  const boatWithRider = async (): Promise<Entity> => {
    await arena.cmd(`tp ${PEER} ${centre.x} ${centre.y} ${centre.z + 2} 180 0`);
    (peer as unknown as { vehicle: Entity | null }).vehicle = null;
    await eventually(() => Math.abs(peer.entity.position.z - (centre.z + 2)) < 0.5, "the second player beside the boat's place");
    await run(`summon minecraft:oak_boat ${centre.x} ${centre.y} ${centre.z} {Rotation:[0f,0f]}`);
    await eventually(() => named(peer, isBoat) !== null && named(arena.bot, isBoat) !== null, "the boat in both views");
    const theirs = named(peer, isBoat)!;
    const boat = named(arena.bot, isBoat)!;
    peer._client.write("use_entity", { target: theirs.id, mouse: 2, x: 0, y: 0.3, z: 0, hand: 0, sneaking: false });
    peer._client.write("use_entity", { target: theirs.id, mouse: 0, hand: 0, sneaking: false });
    await eventually(() => ((boat as unknown as { passengers?: Entity[] }).passengers ?? []).some((r) => r === arena.bot.players[PEER]?.entity), "the second player in the boat, in the bot's view");
    await sleep(400);
    return boat;
  };
  const standAt = async (x: number, z: number, yaw: number): Promise<void> => {
    await arena.cmd(`tp {bot} ${x} ${centre.y} ${z} ${yaw} 0`);
    await eventually(() => Math.abs(arena.bot.entity.position.x - x) < 0.2 && Math.abs(arena.bot.entity.position.z - z) < 0.2 && arena.bot.entity.onGround, "the bot at its start");
    await sleep(300);
  };
  // The game's rule first, with the keys alone: 3 blocks west of the boat, forward held for 3 s toward it.
  await fresh();
  await boatWithRider();
  await standAt(centre.x - 3, centre.z, -90);
  await arena.bot.look(-Math.PI / 2, 0, true);
  arena.bot.setControlState("forward", true);
  await sleep(3000);
  arena.bot.setControlState("forward", false);
  await sleep(600);
  const pushed = (await serverPos(BOT)).x - centre.x;
  const boatWest = -(1.375 / 2 + 0.3);
  console.log(`MEASURE mount1 boat as a wall: forward held 3 s toward a boat with a player in it from 3 blocks west: the server has the bot ${pushed.toFixed(2)} from the boat's middle (its box and the bot's meet at ${boatWest.toFixed(2)}); the client ${(arena.bot.entity.position.x - centre.x).toFixed(2)}`);
  assert.ok(pushed < 0, `the server lets no player through a boat someone sits in (the bot at ${pushed.toFixed(2)} of its middle)`);
  await parkPeer();
  // The place a rider is set down at: beside the boat, the goal beyond its far corner.
  for (const arm of ARMS) {
    boatWallKnobs.round = arm === "fix";
    await fresh();
    await boatWithRider();
    await standAt(centre.x - 1.0, centre.z - 0.4, -90);
    const goal = { x: boatAt.x + 2, y: boatAt.y, z: boatAt.z + 4 };
    try {
      const t0 = Date.now();
      const walk = await arena.body
        .api()
        .goTo(goal, { range: 1, timeoutMs: 40000 })
        .then(
          (r) => `arrived ${r.distance} from the goal`,
          (e: Error & { code?: string }) => `${e.code ?? "error"}: ${e.message.slice(0, 100)}`
        );
      const seconds = (Date.now() - t0) / 1000;
      const left = arena.bot.entity.position.distanceTo(new Vec3(goal.x + 0.5, goal.y, goal.z + 0.5));
      console.log(`MEASURE mount1 boat in the way ${arm}: beside a boat with a player in it, mc.goTo past its far corner (5 blocks): ${walk} after ${seconds.toFixed(1)} s; the bot ${left.toFixed(1)} from the goal at ${fmt(arena.bot.entity.position)}`);
      if (arm === "fix") {
        assert.match(walk, /^arrived/, "fix: round the boat and there");
        assert.ok(left <= 2, `fix: at the goal (${left.toFixed(1)} off)`);
        assert.ok(seconds < 10, `fix: no wait at the boat (${seconds.toFixed(1)} s)`);
      }
    } finally {
      boatWallKnobs.round = true;
      await parkPeer();
    }
  }
});

test("mount1: a minecart on powered rails carries the bot", { timeout: 180_000 }, async () => {
  await fresh();
  await parkPeer();
  const z = -8;
  const stop = arena.at(-9, 0, z);
  const first = arena.at(-8, 0, z);
  const last = arena.at(6, 0, z);
  await run(`setblock ${stop.x} ${stop.y} ${stop.z} minecraft:stone`);
  await run(`fill ${first.x} ${first.y} ${first.z} ${last.x} ${last.y} ${last.z} minecraft:powered_rail[shape=east_west]`);
  await run(`summon minecraft:minecart ${first.x + 0.5} ${first.y} ${first.z + 0.5}`);
  await eventually(() => named(arena.bot, (n) => n === "minecart") !== null, "the minecart in view");
  try {
    const got = await arena.body.api().mount("minecart");
    assert.equal(got.riding, "minecart");
    assert.equal(got.first, true);
    assert.equal(await serverRides(BOT), true, "the server has the bot in the cart");
    const before = await serverPos(BOT);
    // The rails powered (their ground made redstone): the cart, at rest against the block behind it, sets off.
    await run(`fill ${first.x} ${first.y - 1} ${first.z} ${last.x} ${last.y - 1} ${last.z} minecraft:redstone_block`);
    let server = before;
    let worst = 0;
    const until = Date.now() + 20000;
    while (Date.now() < until) {
      await sleep(500);
      const now = await serverPos(BOT);
      worst = Math.max(worst, arena.bot.entity.position.distanceTo(now));
      const rested = now.distanceTo(server) < 0.02 && now.x - before.x > 6;
      server = now;
      if (rested) break;
    }
    await sleep(400);
    const end = await serverPos(BOT);
    const off = arena.bot.entity.position.distanceTo(end);
    console.log(`MEASURE mount1 minecart: carried ${(end.x - before.x).toFixed(1)} blocks along the rails; the bot's client ${off.toFixed(2)} from where the server has it at the end, ${worst.toFixed(2)} at the worst under way`);
    assert.ok(end.x - before.x > 6, `the cart carried the bot (${(end.x - before.x).toFixed(1)} blocks)`);
    assert.ok(off < 0.7, `at rest again the client is where the server has it (${off.toFixed(2)} off)`);
    assert.equal(seatedNow(arena.bot), true);
    const left = await arena.body.api().dismount();
    assert.equal(left.left, "minecart");
    assert.equal(await serverRides(BOT), false);
  } finally {
    await offAnything();
  }
});

test("mount1: a tame horse keeps the bot, clicked with the empty hand; a wild one throws it off, and the body knows", { timeout: 240_000 }, async () => {
  await fresh();
  await parkPeer();
  await arena.cmd("item replace entity {bot} weapon.mainhand with minecraft:stone_sword");
  await eventually(() => arena.bot.heldItem?.name === "stone_sword", "the sword in the hand");
  const at = arena.at(5, 0, 5);
  await run(`summon minecraft:horse ${at.x + 0.5} ${at.y} ${at.z + 0.5} {Tame:1b,NoAI:1b,Age:0}`);
  await eventually(() => named(arena.bot, (n) => n === "horse") !== null, "the horse in view");
  try {
    const got = await arena.body.api().mount("horse");
    assert.equal(got.riding, "horse");
    assert.equal(arena.bot.heldItem, null, "the hand was emptied for the click");
    await sleep(3000);
    assert.equal(seatedNow(arena.bot), true, "a tame horse keeps its rider");
    assert.equal(await serverRides(BOT), true);
    const off = await selfOff();
    assert.ok(off < 0.9, `on its back the client is where the server has it (${off.toFixed(2)} off)`);
    const left = await arena.body.api().dismount();
    assert.equal(left.left, "horse");
    console.log(`MEASURE mount1 horse tame: on it (${got.text}), the client ${off.toFixed(2)} from where the server has it; off again at ${fmt(left.position)}`);
  } finally {
    await offAnything();
  }
  // A wild one: the game throws its rider off after a while (until it is tamed); the library alone would never know.
  await fresh();
  const cursor = arena.body.events.cursor();
  await run(`summon minecraft:horse ${at.x + 0.5} ${at.y} ${at.z + 0.5} {Tame:0b,Temper:0,Age:0}`);
  await eventually(() => named(arena.bot, (n) => n === "horse") !== null, "the wild horse in view");
  try {
    const got: MountResult = await arena.body.api().mount("horse");
    assert.equal(got.riding, "horse");
    const t0 = Date.now();
    await eventually(() => !seatedNow(arena.bot) && vehicleOf(arena.bot) === null, "thrown off by the wild horse", 60000);
    const seconds = (Date.now() - t0) / 1000;
    assert.equal(await serverRides(BOT), false);
    assert.deepEqual(rideLines(cursor), ["off the horse: the game took you off it (thrown off, pushed out, or it went under)"]);
    await sleep(400);
    const thrownAt = arena.bot.entity.position.clone();
    const from = await walkBack();
    console.log(`MEASURE mount1 horse wild: thrown off after ${seconds.toFixed(1)} s at ${fmt(thrownAt)}, said: ${JSON.stringify(rideLines(cursor))}; walked back to ${from.toFixed(1)} from the middle, the client ${(await selfOff()).toFixed(2)} from where the server has it`);
    assert.ok(from <= 2, `on its feet again after the throw (${from.toFixed(1)} from the goal)`);
  } finally {
    await offAnything();
  }
});

test("mount1: seated, the reflexes are quiet until a mob hits the bot; then the first of them gets out of the boat", { timeout: 180_000 }, async () => {
  await fresh();
  await parkPeer();
  await arena.cmd("item replace entity {bot} weapon.mainhand with minecraft:iron_sword");
  const boatAt = arena.at(3, 0, 3);
  await run(`summon minecraft:oak_boat ${boatAt.x + 0.5} ${boatAt.y} ${boatAt.z + 0.5}`);
  await eventually(() => named(arena.bot, isBoat) !== null, "the boat in view");
  try {
    await arena.body.api().mount("boat");
    const cursor = arena.body.events.cursor();
    const health = arena.bot.health;
    arena.body.reflexes.start();
    const husk = arena.at(9, 0, 3);
    await run(`summon minecraft:husk ${husk.x + 0.5} ${husk.y} ${husk.z + 0.5}`);
    await eventually(() => arena.bot.health < health, "the husk's first hit", 40000);
    const before = reflexNames(cursor);
    const hitAt = Date.now();
    await eventually(() => !seatedNow(arena.bot) && vehicleOf(arena.bot) === null, "out of the boat after the hit", 15000);
    const outAfter = (Date.now() - hitAt) / 1000;
    await sleep(3000);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const said = rideLines(cursor);
    console.log(`MEASURE mount1 hit: reflexes before the first hit: ${JSON.stringify(before)}; out of the boat ${outAfter.toFixed(1)} s after it; said: ${JSON.stringify(said)}; reflexes in all: ${JSON.stringify(reflexNames(cursor))}; health ${arena.bot.health.toFixed(1)}`);
    assert.deepEqual(before, [], "seated and not yet hit: no reaction begins");
    assert.equal(said.length >= 1 && /^off the oak_boat first, for the reflex /.test(said[0]), true, `the first reaction got out first: ${JSON.stringify(said)}`);
    assert.equal(await serverRides(BOT), false);
    assert.ok(arena.bot.health > 0, "alive");
  } finally {
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled().catch(() => undefined);
    await offAnything();
  }
});

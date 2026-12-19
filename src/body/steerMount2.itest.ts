// Round mount2 (steer.ts, horseRide.ts, horseRoute.ts, boatWater.ts rowSeated; docs/phases/mount2.md): from the first seat
// the bot rows a boat and rides a saddled horse where mc.goTo sends it. Cases on a test server, each on the line
// (mountKnobs.steer off: mount1, where mc.goTo gets off and walks) and with the fix:
// - what the game says: a horse's step_height attribute, and whose vehicle_move the server takes (a saddled horse's first
//   rider's, not a bare one's);
// - a saddled horse ridden round a wall and up a step of one block to a place 17 blocks off: the bot still on it, the
//   server's horse where the client has it, no place set back by the server, the speed the game gives that horse;
// - water across the way: the ride ends before it, the bot still on the horse, the error says water; off and on foot then;
// - the game takes the bot off mid-ride (by command, and the horse gone): the ride ends, said, and no ride is left for
//   the library (seat1). A saddled horse that is not tame was tried first for this: it threw its steering rider not once
//   in 11 rides over 43 s, so it is no case;
// - a boat on a pond, the bot in its first seat and a second player in its second: rowed across; then to a place on the
//   land beyond the pond: against the bank, the error says to dismount, and the dismount sets the bot onto the land.
//
//   npm run test:file -- src/body/steerMount2.itest.ts
//
// Env: MOUNT2_ARMS ("line,fix").
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import mineflayer, { type Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { loadEvalConfig } from "../eval/config";
import { holdsWater } from "./breathing";
import { ActionError } from "./errors";
import { mountKnobs, seatedNow, steerOf, vehicleOf } from "./mount";
import type { GoToResult } from "./nav";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

type Arm = "line" | "fix";
const ARMS = (process.env.MOUNT2_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter((s): s is Arm => s === "line" || s === "fix");

let arena: Arena;
let peer: Bot;
/** The server's last word on each vehicle's passengers (entity ids), from its packets to the second player. */
const seats = new Map<number, number[]>();
/** Places the server set a vehicle of the bot's back to. */
let corrections = 0;
const rides: string[] = [];
const BOT = "SteerTestBot";
const PEER = "SteerPeer";
const SADDLED = `{Tame:1b,equipment:{saddle:{id:"minecraft:saddle",count:1}},attributes:[{id:"minecraft:movement_speed",base:0.225}]}`;
const BARE = `{Tame:1b,attributes:[{id:"minecraft:movement_speed",base:0.225}]}`;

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
  peer._client.on("set_passengers", (packet: { entityId: number; passengers: number[] }) => {
    seats.set(packet.entityId, packet.passengers ?? []);
  });
  arena.bot._client.on("vehicle_move", () => {
    corrections++;
  });
  (arena.bot as unknown as { on(event: string, listener: (what: string) => void): void }).on("horse_ride", (what) => rides.push(what));
  await arena.cmd(`gamemode survival ${PEER}`);
  await parkPeer();
  await eventually(() => flat(peer.entity.position, arena.origin) < 20, "the second player in the box");
});

after(async () => {
  mountKnobs.steer = true;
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
const isHorse = (name: string): boolean => name === "horse";
const rideLines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" && e.name === "ride" ? [e.detail] : []));
const flat = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);
const middle = (p: { x: number; y: number; z: number }): Vec3 => new Vec3(p.x + 0.5, p.y, p.z + 0.5);

async function serverPos(selector: string): Promise<Vec3> {
  const out = await arena.cmd(`data get entity ${selector} Pos`);
  const m = out.match(/\[(-?[\d.]+)d, (-?[\d.]+)d, (-?[\d.]+)d\]/);
  assert.ok(m, `the server's place of ${selector}: ${out}`);
  return new Vec3(Number(m[1]), Number(m[2]), Number(m[3]));
}
const HORSE = "@e[type=minecraft:horse,limit=1]";
const BOAT = "@e[type=minecraft:oak_boat,limit=1]";

async function fill(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, block: string): Promise<void> {
  const out = await run(`fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} ${block}`);
  assert.match(out, /Successfully filled|No blocks were filled/, out);
}

/** A fresh box with nothing of the last case left in either view. */
async function fresh(): Promise<void> {
  if (vehicleOf(arena.bot)) await arena.body.api().dismount().catch(() => undefined);
  await arena.reset();
  await eventually(() => named(arena.bot, (n) => isBoat(n) || isHorse(n)) === null && named(peer, (n) => isBoat(n) || isHorse(n)) === null, "the last case's vehicles gone from both views", 10000);
  corrections = 0;
  rides.length = 0;
}

async function parkPeer(): Promise<void> {
  (peer as unknown as { vehicle: Entity | null }).vehicle = null;
  const corner = arena.at(-11, 0, 11);
  await arena.cmd(`tp ${PEER} ${corner.x + 0.5} ${corner.y} ${corner.z + 0.5} 0 0`);
}

async function botTo(x: number, z: number, yaw = 0): Promise<void> {
  const p = arena.at(x, 0, z);
  await arena.cmd(`tp {bot} ${p.x + 0.5} ${p.y} ${p.z + 0.5} ${yaw} 0`);
  await eventually(() => flat(arena.bot.entity.position, middle(p)) < 0.3 && arena.bot.entity.onGround, "the bot at its start");
}

async function horseAt(x: number, z: number, nbt: string): Promise<Entity> {
  const p = arena.at(x, 0, z);
  await run(`summon minecraft:horse ${p.x + 0.5} ${p.y} ${p.z + 0.5} ${nbt}`);
  await eventually(() => named(arena.bot, isHorse) !== null, "the horse in view");
  // Its saddle and its speed come with the packets after the spawn's.
  await sleep(500);
  return named(arena.bot, isHorse)!;
}

/** A call's end as a line: what it returned, or its error. */
async function ended(call: Promise<GoToResult>): Promise<{ ok: GoToResult | null; error: ActionError | null; seconds: number }> {
  const t0 = Date.now();
  try {
    const ok = await call;
    return { ok, error: null, seconds: (Date.now() - t0) / 1000 };
  } catch (error) {
    assert.ok(error instanceof ActionError, `an action's error: ${String(error)}`);
    return { ok: null, error, seconds: (Date.now() - t0) / 1000 };
  }
}

test("mount2: what the game says: a horse steps up a whole block; the server takes the moves of a saddled horse's rider only", { timeout: 120_000 }, async () => {
  await fresh();
  await botTo(-8, -3);
  for (const [label, nbt] of [
    ["saddled", SADDLED],
    ["bare", BARE]
  ] as const) {
    await run(`kill ${HORSE}`);
    await eventually(() => named(arena.bot, isHorse) === null, "no horse left");
    const horse = await horseAt(-8, 0, nbt);
    if (label === "saddled") {
      const step = await arena.cmd(`attribute ${HORSE} minecraft:step_height base get`);
      const speed = await arena.cmd(`attribute ${HORSE} minecraft:movement_speed get`);
      console.log(`MEASURE mount2 game: ${step.trim()} | ${speed.trim()}`);
      assert.match(step, /is 1\.0\b/, "a horse's step is one block (HORSE_STEP)");
      assert.match(speed, /is 0\.225/);
    }
    const got = await arena.body.api().mount(horse.id);
    const riding = arena.body.api().observe().riding;
    const before = await serverPos(HORSE);
    corrections = 0;
    let x = horse.position.x;
    const { y, z } = horse.position;
    // The seat's own ticker rests while these go out (the test's hand on the wire).
    for (let i = 0; i < 20; i++) {
      x += 0.2;
      arena.bot._client.write("vehicle_move", { x, y, z, yaw: -90, pitch: 0, onGround: true });
      await sleep(50);
    }
    await sleep(400);
    const moved = (await serverPos(HORSE)).x - before.x;
    console.log(`MEASURE mount2 game ${label}: "${got.text}"; riding ${JSON.stringify(riding)}; 20 moves of 0.2 east sent: the server has the horse ${moved.toFixed(2)} east, ${corrections} set back`);
    if (label === "saddled") {
      assert.ok(Math.abs(moved - 4) < 0.05, `the server took the moves (${moved.toFixed(2)})`);
      assert.equal(steerOf(arena.bot), "ride");
      assert.equal(riding?.steer, "ride");
      assert.match(got.text, /it is saddled: mc\.goTo rides it/);
    } else {
      assert.ok(Math.abs(moved) < 0.5, `the server took none (${moved.toFixed(2)})`);
      assert.equal(steerOf(arena.bot), null);
      assert.equal(riding?.steer, undefined);
      assert.match(got.text, /you cannot steer/);
    }
    await arena.body.api().dismount();
  }
});

test("mount2: a saddled horse ridden round a wall and up a step to a place; the bot stays on it", { timeout: 300_000 }, async () => {
  for (const arm of ARMS) {
    mountKnobs.steer = arm === "fix";
    await fresh();
    const cursor = arena.body.events.cursor();
    // A wall two high across the straight way, its end at z 2; beyond it a terrace one block up.
    await fill(arena.at(-2, 0, -12), arena.at(-2, 1, 2), "minecraft:stone");
    await fill(arena.at(3, 0, -12), arena.at(12, 0, 12), "minecraft:stone");
    await botTo(-9, -5);
    const horse = await horseAt(-9, -8, SADDLED);
    const goal = arena.at(8, 1, -8);
    try {
      await arena.body.api().mount(horse.id);
      const from = await serverPos(HORSE);
      const walk = await ended(arena.body.api().goTo(goal, { range: 1.5, timeoutMs: 60000 }));
      await sleep(500);
      const server = await serverPos(HORSE);
      const me = await serverPos(BOT);
      const off = flat(arena.bot.entity.position, me);
      const left = flat(arena.bot.entity.position, middle(goal));
      console.log(
        `MEASURE mount2 horse ${arm}: mc.goTo to a place ${flat(from, middle(goal)).toFixed(1)} blocks off behind a wall, on a terrace: ${walk.ok ? `ok after ${walk.seconds.toFixed(1)} s, ${JSON.stringify(walk.ok.rode ?? null)}` : `${walk.error?.code}: ${walk.error?.message}`}; ` +
          `the bot ${left.toFixed(1)} from the place, ${seatedNow(arena.bot) ? "on the horse" : "on foot"}; the server's horse at ${fmt(server)} (${flat(server, from).toFixed(1)} from where it stood), set back ${corrections} times; the client ${off.toFixed(2)} from the server's place of it; said ${JSON.stringify(rideLines(cursor))}; ${JSON.stringify(rides)}`
      );
      assert.ok(walk.ok, "arrived");
      assert.ok(left <= 2.5, `at the place (${left.toFixed(1)} off)`);
      if (arm === "line") {
        assert.equal(walk.ok.rode, undefined);
        assert.equal(seatedNow(arena.bot), false, "line: off the horse and walked");
        // Left alone the horse wanders (5.3 blocks in one run): it is not at the place, that is all.
        assert.ok(flat(server, middle(goal)) > 6, `line: the horse did not carry it there (${flat(server, middle(goal)).toFixed(1)} from the place)`);
      } else {
        assert.equal(walk.ok.rode?.vehicle, "horse");
        assert.ok((walk.ok.rode?.blocks ?? 0) >= 20, `ridden round the wall (${walk.ok.rode?.blocks} blocks)`);
        assert.equal(seatedNow(arena.bot), true, "fix: still on the horse");
        assert.ok(flat(server, middle(goal)) <= 2.5, `fix: the server has the horse at the place (${flat(server, middle(goal)).toFixed(1)} off)`);
        assert.ok(Math.abs(server.y - (arena.origin.y + 1)) < 0.01, "fix: on the terrace");
        assert.equal(corrections, 0, "fix: the server set the horse back nowhere");
        assert.ok(off < 0.5, `fix: the client is where the server has it (${off.toFixed(2)} off)`);
        assert.deepEqual(rideLines(cursor), [], "fix: nothing got off");
        // The speed the game gives a horse of 0.225: 9.71 blocks a second, no more.
        const top = Number(rides.join(" ").match(/top (\d+(\.\d+)?)/)?.[1] ?? NaN);
        assert.ok(top > 8 && top <= 9.75, `fix: the horse's own speed (top ${top} blocks a second)`);
        assert.deepEqual(arena.body.api().observe().riding, { vehicle: "horse", id: horse.id, with: [], first: true, steer: "ride" });
        const out = await arena.body.api().dismount();
        assert.equal(out.left, "horse");
        await eventually(() => arena.bot.entity.onGround, "on its feet beside the horse");
      }
    } finally {
      mountKnobs.steer = true;
    }
  }
});

test("mount2: water across the way ends the ride before it, the bot still on the horse; off and on foot then", { timeout: 300_000 }, async () => {
  if (!ARMS.includes("fix")) return;
  await fresh();
  const cursor = arena.body.events.cursor();
  await fill(arena.at(-1, -1, -12), arena.at(2, -1, 12), "minecraft:water");
  await botTo(-9, 3);
  const horse = await horseAt(-9, 0, SADDLED);
  const goal = arena.at(8, 0, 0);
  await arena.body.api().mount(horse.id);
  const walk = await ended(arena.body.api().goTo(goal, { range: 1.5, timeoutMs: 60000 }));
  await sleep(500);
  const server = await serverPos(HORSE);
  console.log(`MEASURE mount2 water: ${walk.ok ? "ok" : `${walk.error?.code}: ${walk.error?.message}`} after ${walk.seconds.toFixed(1)} s; the server's horse at ${fmt(server)}, set back ${corrections} times; ${seatedNow(arena.bot) ? "on the horse" : "on foot"}; ${JSON.stringify(rides)}`);
  assert.equal(walk.error?.code, "unreachable");
  assert.match(walk.error?.message ?? "", /rode the horse [\d.]+ blocks; its way ends [\d.]+ blocks short of the place: water/);
  assert.match(walk.error?.message ?? "", /You are still on it: mc\.dismount\(\)/);
  assert.equal(seatedNow(arena.bot), true);
  assert.ok(server.x < arena.origin.x - 1.5 && server.x > arena.origin.x - 5, `the horse before the water (${fmt(server)})`);
  assert.ok(Math.abs(server.y - arena.origin.y) < 0.01, "on dry ground");
  assert.equal(corrections, 0);
  // The model's next step: off, and the walk is a walk again.
  await arena.body.api().dismount();
  const onFoot = await ended(arena.body.api().goTo(goal, { range: 1.5, timeoutMs: 60000 }));
  assert.ok(onFoot.ok, `on foot through the water: ${onFoot.error?.message}`);
  assert.equal(onFoot.ok.rode, undefined);
  assert.deepEqual(rideLines(cursor), []);
});

test("mount2: the game takes the bot off mid-ride (taken off by command; the horse gone): the ride ends, said, and no ride is left", { timeout: 300_000 }, async () => {
  if (!ARMS.includes("fix")) return;
  // A horse of the slowest kind, so that the ride across the box lasts 3.8 s.
  const SLOW = `{Tame:1b,equipment:{saddle:{id:"minecraft:saddle",count:1}},attributes:[{id:"minecraft:movement_speed",base:0.1125}]}`;
  for (const [label, command] of [
    ["taken off", `ride ${BOT} dismount`],
    ["the horse gone", `kill ${HORSE}`]
  ] as const) {
    await fresh();
    await botTo(-9, 3);
    const horse = await horseAt(-9, 0, SLOW);
    await arena.body.api().mount(horse.id);
    const ride = ended(arena.body.api().goTo(arena.at(9, 0, 0), { range: 1.5, timeoutMs: 20000 }));
    await sleep(1500);
    const answer = await run(command);
    const end = await ride;
    await sleep(800);
    const me = await serverPos(BOT);
    const off = flat(arena.bot.entity.position, me);
    console.log(`MEASURE mount2 off mid-ride (${label}): "${answer.trim().slice(0, 60)}" 1.5 s into the ride: ${end.ok ? "ok" : `${end.error?.code}: ${end.error?.message}`} after ${end.seconds.toFixed(1)} s; the bot's vehicle ${vehicleOf(arena.bot) ? "still set" : "cleared"}, the client ${off.toFixed(2)} from the server's place of it; ${JSON.stringify(rides)}`);
    assert.equal(end.error?.code, "failed");
    assert.match(end.error?.message ?? "", /rode the horse [\d.]+ blocks, then the game took you off it \(thrown off, pushed out, or it went under\), [\d.]+ blocks short of the place/);
    assert.ok(end.seconds < 3, `the ride ended when the bot was off (${end.seconds.toFixed(1)} s)`);
    assert.equal(vehicleOf(arena.bot), null, "no ride left for the library");
    assert.equal(seatedNow(arena.bot), false);
    assert.equal(arena.body.api().observe().riding, undefined);
    await eventually(() => arena.bot.entity.onGround, "on its feet", 8000);
    assert.ok(flat(arena.bot.entity.position, await serverPos(BOT)) < 0.5, "the client where the server has the bot");
    const walk = await ended(arena.body.api().goTo(arena.at(0, 0, 6), { range: 1.5, timeoutMs: 30000 }));
    assert.ok(walk.ok, `a walk afterwards: ${walk.error?.message}`);
    assert.equal(walk.ok.rode, undefined);
  }
});

test("mount2: a boat rowed from the first seat with a second player in it, across a pond; to a place on land: against the bank, then the dismount onto it", { timeout: 300_000 }, async () => {
  for (const arm of ARMS) {
    mountKnobs.steer = arm === "fix";
    await fresh();
    const cursor = arena.body.events.cursor();
    // A pond 17 by 9, one deep.
    await fill(arena.at(-8, -1, -11), arena.at(8, -1, -3), "minecraft:water");
    await botTo(-10, -7, -90);
    const boatAt = arena.at(-7, 0, -7);
    await run(`summon minecraft:oak_boat ${boatAt.x + 0.5} ${boatAt.y} ${boatAt.z + 0.5} {Rotation:[-90f,0f]}`);
    await eventually(() => named(arena.bot, isBoat) !== null && named(peer, isBoat) !== null, "the boat in both views");
    await sleep(800);
    const boat = named(arena.bot, isBoat)!;
    const theirs = named(peer, isBoat)!;
    try {
      const got = await arena.body.api().mount("boat");
      assert.equal(got.first, true);
      // The second player gets into the second seat.
      const bank = arena.at(-9, 0, -6);
      await arena.cmd(`tp ${PEER} ${bank.x + 0.5} ${bank.y} ${bank.z + 0.5} -90 0`);
      await eventually(() => flat(peer.entity.position, middle(bank)) < 0.5, "the second player at the bank");
      peer._client.write("use_entity", { target: theirs.id, mouse: 2, x: 0, y: 0.3, z: 0, hand: 0, sneaking: false });
      peer._client.write("use_entity", { target: theirs.id, mouse: 0, hand: 0, sneaking: false });
      await eventually(() => (seats.get(theirs.id) ?? []).length === 2, "the server has both in the boat");
      assert.deepEqual(seats.get(theirs.id), [arena.bot.entity.id, peer.entity.id], "the bot in the first seat, the player in the second");
      const riding = arena.body.api().observe().riding;
      const from = await serverPos(BOAT);
      const across = arena.at(6, 0, -7);
      const row = await ended(arena.body.api().goTo(across, { range: 1.5, timeoutMs: 60000 }));
      await sleep(500);
      const server = await serverPos(BOAT);
      const mate = await serverPos(PEER);
      console.log(
        `MEASURE mount2 boat ${arm}: "${got.text}"; riding ${JSON.stringify(riding)}; mc.goTo across the pond (${flat(from, middle(across)).toFixed(1)} blocks): ${row.ok ? `ok after ${row.seconds.toFixed(1)} s, ${JSON.stringify(row.ok.rode ?? null)}` : `${row.error?.code}: ${row.error?.message}`}; ` +
          `the server's boat at ${fmt(server)} (${flat(server, from).toFixed(1)} from where it lay), the second player at ${fmt(mate)}, set back ${corrections} times; the bot ${seatedNow(arena.bot) ? "in the boat" : "out of it"}; said ${JSON.stringify(rideLines(cursor))}`
      );
      if (arm === "line") {
        assert.equal(steerOf(arena.bot), null);
        assert.match(got.text, /you cannot steer/);
        assert.equal(seatedNow(arena.bot), false, "line: out of the boat");
        assert.ok(flat(server, from) < 2, "line: the boat stayed where it lay");
        assert.match(rideLines(cursor).join(" "), /off the oak_boat first, for mc\.goTo/);
        continue;
      }
      assert.match(got.text, /in its first seat: mc\.goTo rows it over the water/);
      assert.equal(riding?.steer, "row");
      assert.ok(row.ok, "arrived");
      assert.equal(row.ok.rode?.vehicle, "oak_boat");
      assert.ok(flat(server, middle(across)) <= 2.5, `the server has the boat at the place (${flat(server, middle(across)).toFixed(1)} off)`);
      assert.ok(flat(mate, server) < 1.5, "and the second player in it");
      assert.equal(seatedNow(arena.bot), true, "still in the boat");
      assert.deepEqual(seats.get(theirs.id), [arena.bot.entity.id, peer.entity.id]);
      // To a place on the land south of the pond: against the bank nearest it, and the bot is told to dismount.
      const ashore = arena.at(6, 0, 6);
      const landed = await ended(arena.body.api().goTo(ashore, { range: 1.5, timeoutMs: 60000 }));
      await sleep(400);
      const atBank = await serverPos(BOAT);
      console.log(`MEASURE mount2 boat to land: ${landed.ok ? "ok" : `${landed.error?.code}: ${landed.error?.message}`} after ${landed.seconds.toFixed(1)} s; the server's boat at ${fmt(atBank)}; ${seatedNow(arena.bot) ? "in the boat" : "out of it"}`);
      assert.equal(landed.error?.code, "unreachable");
      assert.match(landed.error?.message ?? "", /rowed the oak_boat [\d.]+ blocks to the bank at \(-?\d+, -?\d+, -?\d+\), [\d.]+ blocks short of the place, which is not on this water/);
      assert.match(landed.error?.message ?? "", /mc\.dismount\(\) sets you onto it, then mc\.goTo walks on/);
      assert.equal(seatedNow(arena.bot), true);
      assert.ok(atBank.z > arena.origin.z - 5.5, `the boat at the pond's south bank (${fmt(atBank)})`);
      const out = await arena.body.api().dismount();
      await sleep(400);
      const feet = arena.bot.entity.position;
      const wet = holdsWater(arena.bot.blockAt(feet.floored()));
      console.log(`MEASURE mount2 boat dismount: set at ${fmt(feet)}, ${wet ? "in the water" : "on the land"}; the second player still in the boat: ${JSON.stringify(seats.get(theirs.id))}`);
      assert.equal(out.left, "oak_boat");
      assert.equal(wet, false, "the dismount set the bot onto the land it looked at");
      assert.ok(feet.z > arena.origin.z - 3, `south of the pond (${fmt(feet)})`);
      assert.deepEqual(seats.get(theirs.id), [peer.entity.id], "the second player still in the boat");
      const walk = await ended(arena.body.api().goTo(ashore, { range: 1.5, timeoutMs: 30000 }));
      assert.ok(walk.ok, `and the walk goes on: ${walk.error?.message}`);
      assert.equal(walk.ok.rode, undefined);
    } finally {
      mountKnobs.steer = true;
      await parkPeer();
    }
  }
});

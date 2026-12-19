// Round mount3 (horseRoute.ts horseJump, horseRide.ts; docs/phases/mount3.md): a ridden horse jumps up a rise. Cases on a
// test server, the line (horseKnobs.jump off: mount2, where a rise of two blocks ends the way) against the fix:
// - what the game says: the client is told a horse's jump strength;
// - a terrace two blocks high across the box, a horse of jump strength 0.7: ridden against it, the jump, on to a place
//   on the terrace; the server's horse where the client has it, no place set back;
// - a terrace three high: a horse of 0.7 ends before it and the error says what it jumps; one of 1.0 jumps it with less
//   than its whole strength.
//
//   npm run test:file -- src/body/jumpMount3.itest.ts
//
// Env: MOUNT3_ARMS ("line,fix").
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { ActionError } from "./errors";
import { horseJumpStrength, horseKnobs } from "./horseRide";
import { seatedNow, vehicleOf } from "./mount";
import type { GoToResult } from "./nav";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

type Arm = "line" | "fix";
const ARMS = (process.env.MOUNT3_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter((s): s is Arm => s === "line" || s === "fix");

let arena: Arena;
let corrections = 0;
const rides: string[] = [];
const BOT = "JumpTestBot";
const HORSE = "@e[type=minecraft:horse,limit=1]";
const horseNbt = (jump: number): string => `{Tame:1b,equipment:{saddle:{id:"minecraft:saddle",count:1}},attributes:[{id:"minecraft:movement_speed",base:0.225},{id:"minecraft:jump_strength",base:${jump}}]}`;

before(async () => {
  arena = await openArena(BOT);
  arena.bot._client.on("vehicle_move", () => {
    corrections++;
  });
  (arena.bot as unknown as { on(event: string, listener: (what: string) => void): void }).on("horse_ride", (what) => rides.push(what));
});

after(async () => {
  horseKnobs.jump = true;
  arena?.body.reflexes.stop();
  await arena?.body.reflexes.settled().catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const run = (command: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${command}`);
const fmt = (p: { x: number; y: number; z: number }): string => `(${(p.x - arena.origin.x).toFixed(1)}, ${(p.y - arena.origin.y).toFixed(1)}, ${(p.z - arena.origin.z).toFixed(1)})`;
const horseOf = (bot: Bot): Entity | null => Object.values(bot.entities).find((e) => e.name === "horse") ?? null;
const flat = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);
const middle = (p: { x: number; y: number; z: number }): Vec3 => new Vec3(p.x + 0.5, p.y, p.z + 0.5);

async function serverPos(selector: string): Promise<Vec3> {
  const out = await arena.cmd(`data get entity ${selector} Pos`);
  const m = out.match(/\[(-?[\d.]+)d, (-?[\d.]+)d, (-?[\d.]+)d\]/);
  assert.ok(m, `the server's place of ${selector}: ${out}`);
  return new Vec3(Number(m[1]), Number(m[2]), Number(m[3]));
}

async function fresh(): Promise<void> {
  if (vehicleOf(arena.bot)) await arena.body.api().dismount().catch(() => undefined);
  await arena.reset();
  await eventually(() => horseOf(arena.bot) === null, "the last case's horse gone", 10000);
  corrections = 0;
  rides.length = 0;
}

/** A terrace `rise` high over the box's east half (x 3 to 12), the bot and a horse of the jump strength in the west. */
async function site(rise: number, jump: number): Promise<Entity> {
  await fresh();
  const a = arena.at(3, 0, -12);
  const b = arena.at(12, rise - 1, 12);
  assert.match(await run(`fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} minecraft:stone`), /Successfully filled/);
  const p = arena.at(-9, 0, 3);
  await arena.cmd(`tp {bot} ${p.x + 0.5} ${p.y} ${p.z + 0.5} 0 0`);
  await eventually(() => flat(arena.bot.entity.position, middle(p)) < 0.3 && arena.bot.entity.onGround, "the bot at its start");
  const h = arena.at(-9, 0, 0);
  await run(`summon minecraft:horse ${h.x + 0.5} ${h.y} ${h.z + 0.5} ${horseNbt(jump)}`);
  await eventually(() => horseOf(arena.bot) !== null, "the horse in view");
  await sleep(500);
  return horseOf(arena.bot)!;
}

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

/** The ride to a place on the terrace, measured. */
async function rideUp(label: string, rise: number, horse: Entity): Promise<{ end: Awaited<ReturnType<typeof ended>>; server: Vec3; off: number }> {
  const goal = arena.at(9, rise, 0);
  await arena.body.api().mount(horse.id);
  const end = await ended(arena.body.api().goTo(goal, { range: 1.5, timeoutMs: 60000 }));
  await sleep(600);
  const server = await serverPos(HORSE);
  const off = flat(arena.bot.entity.position, await serverPos(BOT));
  console.log(
    `MEASURE mount3 ${label}: the horse's jump strength as told ${horseJumpStrength(horse)}; mc.goTo onto a terrace ${rise} high: ${end.ok ? `ok after ${end.seconds.toFixed(1)} s, ${JSON.stringify(end.ok.rode ?? null)}` : `${end.error?.code}: ${end.error?.message}`}; ` +
      `the server's horse at ${fmt(server)}, set back ${corrections} times; the client ${off.toFixed(2)} from the server's place of the bot; ${seatedNow(arena.bot) ? "on the horse" : "off it"}; ${JSON.stringify(rides)}`
  );
  return { end, server, off };
}

test("mount3: a terrace two high: the line ends before it, the fix jumps it and rides on; the server has the horse there", { timeout: 300_000 }, async () => {
  for (const arm of ARMS) {
    horseKnobs.jump = arm === "fix";
    try {
      const horse = await site(2, 0.7);
      assert.ok(Math.abs(horseJumpStrength(horse) - 0.7) < 1e-6, "the client is told the horse's jump strength");
      const { end, server, off } = await rideUp(arm, 2, horse);
      assert.equal(seatedNow(arena.bot), true, "still on the horse");
      assert.equal(corrections, 0, "the server set the horse back nowhere");
      assert.ok(off < 0.5, `the client where the server has the bot (${off.toFixed(2)})`);
      if (arm === "line") {
        assert.equal(end.error?.code, "unreachable");
        assert.match(end.error?.message ?? "", /a rise of more than 1 block \(stone\).*this one jumps no higher/);
        assert.ok(Math.abs(server.y - arena.origin.y) < 0.01, "line: on the ground before the terrace");
      } else {
        assert.ok(end.ok, `arrived: ${end.error?.message}`);
        assert.ok(Math.abs(server.y - (arena.origin.y + 2)) < 0.01, `fix: the server has the horse on the terrace (${fmt(server)})`);
        assert.ok(flat(server, middle(arena.at(9, 2, 0))) <= 2.5, "fix: at the place");
        assert.match(rides.join(" "), /, 1 jumps\)/);
        await arena.body.api().dismount();
        await eventually(() => arena.bot.entity.onGround, "on its feet beside the horse");
      }
    } finally {
      horseKnobs.jump = true;
    }
  }
});

test("mount3: a terrace three high: a horse of 0.7 ends before it and is told what it jumps; one of 1.0 jumps it", { timeout: 300_000 }, async () => {
  if (!ARMS.includes("fix")) return;
  const weak = await site(3, 0.7);
  const short = await rideUp("three high, 0.7", 3, weak);
  assert.equal(short.end.error?.code, "unreachable");
  assert.match(short.end.error?.message ?? "", /this one jumps up a rise of 2 at most/);
  assert.equal(seatedNow(arena.bot), true);
  assert.equal(corrections, 0);
  const strong = await site(3, 1.0);
  const up = await rideUp("three high, 1.0", 3, strong);
  assert.ok(up.end.ok, `arrived: ${up.end.error?.message}`);
  assert.ok(Math.abs(up.server.y - (arena.origin.y + 3)) < 0.01, `the server has the horse on the terrace (${fmt(up.server)})`);
  assert.equal(corrections, 0, "the server set the horse back nowhere");
  assert.ok(up.off < 0.5);
  assert.equal(seatedNow(arena.bot), true);
});

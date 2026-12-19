// Server test of phase 4l, part A: what makes an enderman angry at a player who looks at it, as the
// 1.21.11 server does it, measured with a bare bot (no body, so nothing turns its looks). The rule is
// in gaze.ts; this test holds the server to it: endermen at 4, 16, 32
// and 60 blocks, the look exactly at the eyes, just inside and just outside the cone the code gives,
// through a block of glass, beyond the range, with NoAI, and for how many ticks a look must last.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import mineflayer, { type Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { loadEvalConfig } from "../eval/config";
import { RconClient } from "../server/rcon";
import { ENDERMAN_EYE_HEIGHT, stareHalfAngle } from "./gaze";

let bot: Bot;
let rcon: RconClient;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);

// In the End's void, far from the island: no daylight (endermen teleport off in daylight under the
// sky), nothing spawns on barrier blocks, and nobody else is about.
const X0 = -480;
const Z0 = -480;
const FEET = 100;
const TAG = "gazerule";

interface Pit {
  name: string;
  x: number;
  z: number;
  glass?: Vec3;
}
const PITS: Pit[] = [
  { name: "4 east", x: X0 + 4, z: Z0 },
  { name: "16 south", x: X0, z: Z0 + 16 },
  { name: "32 west", x: X0 - 32, z: Z0 },
  { name: "60 north", x: X0, z: Z0 - 60 },
  { name: "70.7 north-east", x: X0 + 50, z: Z0 - 50 },
  // Glass on the line from the eyes to its eyes, half way.
  { name: "17 south-east behind glass", x: X0 + 12, z: Z0 + 12, glass: new Vec3(X0 + 6, FEET + 1, Z0 + 6) }
];
const pit = (name: string): Pit => PITS.find((p) => p.name.startsWith(name))!;

function metaIndex(key: string): number {
  return (bot.registry.entitiesByName as Record<string, { metadataKeys?: string[] }>).enderman.metadataKeys!.indexOf(key);
}

const eyesOfBot = (): Vec3 => bot.entity.position.offset(0, 1.62, 0);

/** A look along `dir` turned by `offset` radians to the side (about the vertical). */
function lookOff(dir: Vec3, offset: number): { yaw: number; pitch: number } {
  const yaw = Math.atan2(-dir.x, -dir.z) + offset;
  const pitch = Math.asin(dir.y / dir.norm());
  return { yaw, pitch };
}

/** The angle between where the bot looks now (as it sent it) and the line to the eyes. */
function angleToEyes(eyes: Vec3): number {
  const v = new Vec3(-Math.sin(bot.entity.yaw) * Math.cos(bot.entity.pitch), Math.sin(bot.entity.pitch), -Math.cos(bot.entity.yaw) * Math.cos(bot.entity.pitch));
  const u = eyes.minus(eyesOfBot()).normalize();
  return Math.acos(Math.max(-1, Math.min(1, v.dot(u))));
}

const ticks = (n: number): Promise<void> =>
  new Promise((resolve) => {
    let left = n;
    const on = (): void => {
      if (--left <= 0) {
        bot.removeListener("physicsTick", on);
        resolve();
      }
    };
    bot.on("physicsTick", on);
  });

interface Outcome {
  case: string;
  distance: number;
  coneDeg: number;
  offDeg: number;
  holdTicks: number;
  stared: boolean;
  angry: boolean;
}
const outcomes: Outcome[] = [];

const endermenIds = (): Set<number> => new Set(Object.values(bot.entities).filter((x) => x.name === "enderman").map((x) => x.id));

async function summonIn(p: Pit, noAI = false): Promise<Entity> {
  await inEnd(`kill @e[tag=${TAG}]`);
  await bot.look(0, -Math.PI / 2, true);
  // A killed mob stays a second for its death; the one of the case before must not be taken for the new one.
  const gone = Date.now() + 4000;
  while (Date.now() < gone && endermenIds().size > 0) await sleep(100);
  const before = endermenIds();
  await inEnd(`summon minecraft:enderman ${p.x + 0.5} ${FEET - 2} ${p.z + 0.5} {PersistenceRequired:1b,Tags:["${TAG}"]${noAI ? ",NoAI:1b" : ""}}`);
  const deadline = Date.now() + 8000;
  let e: Entity | undefined;
  while (Date.now() < deadline && !e) {
    e = Object.values(bot.entities).find((x) => x.name === "enderman" && !before.has(x.id) && x.position && Math.hypot(x.position.x - (p.x + 0.5), x.position.z - (p.z + 0.5)) < 0.8);
    if (!e) await sleep(100);
  }
  assert.ok(e, `the enderman in its pit ${p.name}`);
  await sleep(1500);
  return e;
}

/** Looks at the enderman's eyes, turned `offFraction` of the game's cone aside, for `hold` ticks; then down. */
async function stare(label: string, p: Pit, offFraction: number, hold: number, noAI = false, yawFirst = true): Promise<Outcome> {
  const e = await summonIn(p, noAI);
  const staredAt = metaIndex("stared_at");
  const creepy = metaIndex("creepy");
  let stared = false;
  let angry = false;
  const onUpdate = (u: Entity): void => {
    if (u.id !== e.id) return;
    const m = u.metadata as unknown[];
    if (m[staredAt] === true) stared = true;
    if (m[creepy] === true) angry = true;
  };
  bot.on("entityUpdate", onUpdate);
  try {
    const eyes = e.position.offset(0, ENDERMAN_EYE_HEIGHT, 0);
    const dir = eyes.minus(eyesOfBot());
    const distance = dir.norm();
    const cone = stareHalfAngle(distance);
    const look = lookOff(dir, offFraction * cone);
    // A forced look sets the bot's yaw and pitch at once and goes out on the next tick; the look
    // down after `hold` ticks goes out on the tick after: the look at the eyes is the server's for
    // `hold` ticks (packets of consecutive ticks).
    // The yaw first, still looking down, then the pitch: the server's view takes the head's yaw,
    // which follows the sent one a tick late (4n), so a turn of both at once is seen for a tick with
    // the old yaw and the new pitch.
    if (yawFirst) {
      await bot.look(look.yaw, -Math.PI / 2, true);
      await ticks(4);
    }
    await bot.look(look.yaw, look.pitch, true);
    const off = angleToEyes(eyes);
    await ticks(hold);
    await bot.look(0, -Math.PI / 2, true);
    await sleep(1500);
    const outcome: Outcome = { case: label, distance: Math.round(distance * 100) / 100, coneDeg: Math.round(((cone * 180) / Math.PI) * 100) / 100, offDeg: Math.round(((off * 180) / Math.PI) * 100) / 100, holdTicks: hold, stared, angry };
    outcomes.push(outcome);
    return outcome;
  } finally {
    bot.removeListener("entityUpdate", onUpdate);
    await inEnd(`kill @e[tag=${TAG}]`);
    await sleep(300);
  }
}

before(async () => {
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  bot = mineflayer.createBot({ host: config.mcHost, port: config.mcPort, username: "GazeRuleBot", auth: "offline", ...(config.mcVersion !== "auto" ? { version: config.mcVersion } : {}) });
  bot.on("error", () => undefined);
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("the bot did not spawn in 30 s")), 30000);
    bot.once("spawn", () => {
      clearTimeout(timer);
      resolve();
    });
  });
  const name = bot.username;
  await rcon.send(`gamemode survival ${name}`);
  await rcon.send(`clear ${name}`);
  await inEnd(`forceload add ${X0 - 40} ${Z0 - 70} ${X0 + 60} ${Z0 + 20}`);
  const fill = async (a: string, b: string, block: string): Promise<void> => {
    for (let i = 0; i < 100; i++) {
      const out = await inEnd(`fill ${a} ${b} ${block}`);
      if (/^Successfully filled|^No blocks were filled/.test(out)) return;
      await sleep(100);
    }
    throw new Error(`fill ${a} ${b} did not take`);
  };
  await fill(`${X0 - 1} ${FEET - 1} ${Z0 - 1}`, `${X0 + 1} ${FEET - 1} ${Z0 + 1}`, "minecraft:barrier");
  for (const p of PITS) {
    await fill(`${p.x - 1} ${FEET - 3} ${p.z - 1}`, `${p.x + 1} ${FEET - 1} ${p.z + 1}`, "minecraft:barrier");
    await fill(`${p.x} ${FEET - 2} ${p.z}`, `${p.x} ${FEET - 1} ${p.z}`, "minecraft:air");
    if (p.glass) await fill(`${p.glass.x} ${p.glass.y} ${p.glass.z}`, `${p.glass.x} ${p.glass.y} ${p.glass.z}`, "minecraft:glass");
  }
  await inEnd(`tp ${name} ${X0 + 0.5} ${FEET} ${Z0 + 0.5} 0 90`);
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline && !(String(bot.game.dimension).endsWith("the_end") && bot.entity.position.distanceTo(new Vec3(X0 + 0.5, FEET, Z0 + 0.5)) < 0.5 && bot.entity.onGround)) await sleep(100);
  await rcon.send(`effect give ${name} minecraft:resistance 1000 4 true`);
  await rcon.send(`effect give ${name} minecraft:saturation 1000 1 true`);
  await sleep(2000);
});

after(async () => {
  await inEnd(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await rcon?.send(`effect clear ${bot.username}`).catch(() => undefined);
  await inEnd(`forceload remove ${X0 - 40} ${Z0 - 70} ${X0 + 60} ${Z0 + 20}`).catch(() => undefined);
  bot?.end();
  rcon?.close();
});

test("an enderman is stared at (and angered) by a look within 1 - 0.025/d of its eyes, at 4, 16, 32 and 60 blocks, and not by one just outside", async (t) => {
  for (const name of ["4", "16", "32", "60"]) {
    const p = pit(name);
    const exact = await stare(`${name} exact`, p, 0, 40);
    const inside = await stare(`${name} at 0.75 of the cone`, p, 0.75, 40);
    const outside = await stare(`${name} at 1.3 of the cone`, p, 1.3, 40);
    for (const o of [exact, inside, outside]) t.diagnostic(JSON.stringify(o));
    assert.ok(exact.stared && exact.angry, `${name}: a look at the eyes angers it: ${JSON.stringify(exact)}`);
    assert.ok(inside.stared && inside.angry, `${name}: a look inside the cone angers it: ${JSON.stringify(inside)}`);
    assert.ok(!outside.stared && !outside.angry, `${name}: a look just outside the cone does nothing: ${JSON.stringify(outside)}`);
  }
});

test("a block of glass between, beyond 64 blocks, or NoAI: a look at the eyes does nothing", async (t) => {
  const glass = await stare("17 behind glass", pit("17"), 0, 40);
  const far = await stare("70.7 exact", pit("70.7"), 0, 40);
  const noAI = await stare("16 exact, NoAI", pit("16"), 0, 40, true);
  for (const o of [glass, far, noAI]) t.diagnostic(JSON.stringify(o));
  assert.ok(!glass.stared && !glass.angry, `glass between: ${JSON.stringify(glass)}`);
  assert.ok(!far.stared && !far.angry, `beyond the range: ${JSON.stringify(far)}`);
  assert.ok(!noAI.stared && !noAI.angry, `NoAI: ${JSON.stringify(noAI)}`);
});

test("how long a look at the eyes must last: one tick turns the enderman, a few more anger it", async (t) => {
  const rows: Outcome[] = [];
  for (const hold of [1, 2, 3, 4, 6, 8]) {
    for (let i = 0; i < 3; i++) rows.push(await stare(`16 exact, ${hold} ticks`, pit("16"), 0, hold));
  }
  for (const o of rows) t.diagnostic(JSON.stringify(o));
  const by = (hold: number): Outcome[] => rows.filter((o) => o.holdTicks === hold);
  assert.ok(by(1).every((o) => !o.angry), `one tick does not anger: ${JSON.stringify(by(1))}`);
  assert.ok(by(8).every((o) => o.angry), `eight ticks anger: ${JSON.stringify(by(8))}`);
});

const numbers = (reply: string): number[] => [...reply.replace(/^.*entity data: /, "").matchAll(/-?\d+(\.\d+)?(E-?\d+)?/g)].map((m) => Number(m[0]));

/** The look against the enderman's eyes as the server has both (positions and rotation over RCON), in degrees. */
async function serverAngle(): Promise<{ angle: number; enderman: number[]; player: number[]; rotation: number[] }> {
  const enderman = numbers(await inEnd(`data get entity @e[tag=${TAG},limit=1] Pos`));
  const player = numbers(await rcon.send(`data get entity ${bot.username} Pos`));
  const rotation = numbers(await rcon.send(`data get entity ${bot.username} Rotation`));
  const yaw = (rotation[0] * Math.PI) / 180;
  const pitch = (rotation[1] * Math.PI) / 180;
  const view = new Vec3(-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  const to = new Vec3(enderman[0] - player[0], enderman[1] + ENDERMAN_EYE_HEIGHT - (player[1] + 1.62), enderman[2] - player[2]).normalize();
  return { angle: (Math.acos(Math.max(-1, Math.min(1, view.dot(to)))) * 180) / Math.PI, enderman, player, rotation };
}

test("at 60 blocks, where the cone ends: looks from 1.0 to 1.6 of the game's cone, four each, the geometry as the server has it", async (t) => {
  const p = pit("60");
  const rows: string[] = [];
  const noticedAt: number[] = [];
  for (const fraction of [1.0, 1.1, 1.2, 1.3, 1.4, 1.6]) {
    for (let i = 0; i < 4; i++) {
      const e = await summonIn(p);
      const staredAt = metaIndex("stared_at");
      let stared = false;
      const onUpdate = (u: Entity): void => {
        if (u.id === e.id && (u.metadata as unknown[])[staredAt] === true) stared = true;
      };
      bot.on("entityUpdate", onUpdate);
      try {
        const eyes = e.position.offset(0, ENDERMAN_EYE_HEIGHT, 0);
        const dir = eyes.minus(eyesOfBot());
        const cone = stareHalfAngle(dir.norm());
        const look = lookOff(dir, fraction * cone);
        await bot.look(look.yaw, -Math.PI / 2, true);
        await ticks(4);
        await bot.look(look.yaw, look.pitch, true);
        const client = (angleToEyes(eyes) * 180) / Math.PI;
        await ticks(10);
        const server = await serverAngle();
        await ticks(30);
        await bot.look(0, -Math.PI / 2, true);
        await sleep(1000);
        if (stared) noticedAt.push(server.angle / ((cone * 180) / Math.PI));
        rows.push(`${fraction}: client ${client.toFixed(2)}° server ${server.angle.toFixed(2)}° cone ${((cone * 180) / Math.PI).toFixed(2)}° noticed ${stared} | enderman ${server.enderman.map((v) => v.toFixed(2)).join(",")} player ${server.player.map((v) => v.toFixed(2)).join(",")}`);
      } finally {
        bot.removeListener("entityUpdate", onUpdate);
        await inEnd(`kill @e[tag=${TAG}]`);
        await sleep(300);
      }
    }
  }
  for (const r of rows) t.diagnostic(r);
  t.diagnostic(`noticed at ${noticedAt.map((x) => x.toFixed(2)).join(", ") || "none"} of the cone (server's angle)`);
});

test("at 60 blocks, the look before matters: from a look down the same way, a look 1.3 cones aside is noticed; from one the other way, not", async (t) => {
  // The server's view is the player's pitch with its head's yaw (the head's yaw, not the body's),
  // and the head's yaw may follow the sent yaw late: a turn from a look down along the enderman's
  // bearing passes its eyes for a tick with the new pitch.
  const p = pit("60");
  const rows: Record<string, boolean[]> = { "down, same bearing": [], "down, other way": [] };
  for (const before of Object.keys(rows)) {
    for (let i = 0; i < 4; i++) {
      const e = await summonIn(p);
      const eyes0 = e.position.offset(0, ENDERMAN_EYE_HEIGHT, 0);
      const dir0 = eyes0.minus(eyesOfBot());
      const bearing = Math.atan2(-dir0.x, -dir0.z);
      await bot.look(before === "down, same bearing" ? bearing : bearing + Math.PI, -Math.PI / 2, true);
      await ticks(10);
      const staredAt = metaIndex("stared_at");
      let stared = false;
      const onUpdate = (u: Entity): void => {
        if (u.id === e.id && (u.metadata as unknown[])[staredAt] === true) stared = true;
      };
      bot.on("entityUpdate", onUpdate);
      try {
        const look = lookOff(dir0, 1.3 * stareHalfAngle(dir0.norm()));
        await bot.look(look.yaw, look.pitch, true);
        await ticks(40);
        await bot.look(bearing + Math.PI, -Math.PI / 2, true);
        await sleep(1000);
        rows[before].push(stared);
      } finally {
        bot.removeListener("entityUpdate", onUpdate);
        await inEnd(`kill @e[tag=${TAG}]`);
        await sleep(300);
      }
    }
  }
  for (const [k, v] of Object.entries(rows)) t.diagnostic(`${k}: noticed ${v.filter(Boolean).length} of ${v.length}`);
});

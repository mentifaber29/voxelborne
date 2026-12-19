// 10n: the motion of other entities and of the bot itself as the client reads it, against the motion seen on the server
// (successive positions, the server's own Motion by `data get entity`) and the packets' own values. mineflayer 4.39
// reads 1.21.9+'s spawn_entity and entity_velocity motion (an lpVec3 in blocks a tick) through conv.fromNotchVelocity
// (divided by 8000): the fix (motionFix.ts, applied in Body) sets the packet's value. Each case prints its numbers
// (`MOTION` lines) and asserts the client's reading agrees with the packet's and with the motion seen.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;

interface Packet {
  t: number;
  kind: "spawn" | "velocity" | "sync";
  id: number;
  /** The packet's motion as node-minecraft-protocol decodes it. */
  v: Vec3;
  /** The client's entity velocity right after the packet's handlers. */
  read: Vec3 | null;
  pos?: Vec3;
}

const packets: Packet[] = [];

before(async () => {
  arena = await openArena("MotionBot");
  const bot = arena.bot;
  const c = bot._client as unknown as { on(event: string, fn: (packet: never) => void): unknown };
  const v3 = (v: { x: number; y: number; z: number }): Vec3 => new Vec3(v.x, v.y, v.z);
  const readOf = (id: number): Vec3 | null => bot.entities[id]?.velocity?.clone() ?? null;
  // Registered after mineflayer's handlers and the fix's (Body): `read` is what the body's readers see.
  c.on("spawn_entity", (p: { entityId: number; velocity: { x: number; y: number; z: number }; x: number; y: number; z: number }) => packets.push({ t: Date.now(), kind: "spawn", id: p.entityId, v: v3(p.velocity), read: readOf(p.entityId), pos: new Vec3(p.x, p.y, p.z) }));
  c.on("entity_velocity", (p: { entityId: number; velocity: { x: number; y: number; z: number } }) => packets.push({ t: Date.now(), kind: "velocity", id: p.entityId, v: v3(p.velocity), read: readOf(p.entityId) }));
  c.on("sync_entity_position", (p: { entityId: number; x: number; y: number; z: number; dx: number; dy: number; dz: number }) =>
    packets.push({ t: Date.now(), kind: "sync", id: p.entityId, v: new Vec3(p.dx, p.dy, p.dz), read: readOf(p.entityId), pos: new Vec3(p.x, p.y, p.z) })
  );
});

after(async () => {
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  // Only this case's projectile in the world: one of an earlier run lying beyond the box would be taken for it.
  for (const kind of ["arrow", "fireball", "falling_block"]) await run(`kill @e[type=minecraft:${kind}]`);
  await sleep(300);
  packets.length = 0;
});

const f = (v: Vec3 | null | undefined, d = 4): string => (v ? `(${v.x.toFixed(d)}, ${v.y.toFixed(d)}, ${v.z.toFixed(d)})` : "none");
const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

/** The server's Motion of the one entity a selector finds, or null. */
async function serverMotion(selector: string): Promise<Vec3 | null> {
  const reply = await run(`data get entity ${selector} Motion`);
  const m = /\[(-?[\d.E-]+)d, (-?[\d.E-]+)d, (-?[\d.E-]+)d\]/.exec(reply);
  return m ? new Vec3(Number(m[1]), Number(m[2]), Number(m[3])) : null;
}

/** The entity's places as the client gets them (each move event), with the client's velocity at each. */
function watchPlaces(bot: Arena["bot"], pick: (e: Entity) => boolean): { places: Array<{ t: number; p: Vec3; read: Vec3 }>; stop: () => void } {
  const places: Array<{ t: number; p: Vec3; read: Vec3 }> = [];
  const note = (e: Entity): void => {
    if (!pick(e) || !e.position) return;
    const last = places[places.length - 1];
    if (last && last.p.equals(e.position)) return;
    places.push({ t: Date.now(), p: e.position.clone(), read: e.velocity.clone() });
  };
  bot.on("entitySpawn", note);
  bot.on("entityMoved", note);
  return { places, stop: () => { bot.removeListener("entitySpawn", note); bot.removeListener("entityMoved", note); } };
}

/** The motion seen between successive places (blocks a tick, by the client's clock), with the client's reading at the later one. */
function seenMotions(places: Array<{ t: number; p: Vec3; read: Vec3 }>): Array<{ ticks: number; seen: Vec3; read: Vec3 }> {
  const out: Array<{ ticks: number; seen: Vec3; read: Vec3 }> = [];
  for (let i = 1; i < places.length; i++) {
    const ticks = (places[i].t - places[i - 1].t) / 50;
    if (ticks < 0.5) continue;
    out.push({ ticks, seen: places[i].p.minus(places[i - 1].p).scaled(1 / ticks), read: places[i].read });
  }
  return out;
}

function cos(a: Vec3, b: Vec3): number {
  const n = a.norm() * b.norm();
  return n > 0 ? a.dot(b) / n : 0;
}

function report(name: string, lines: string[]): void {
  for (const l of lines) console.log(`MOTION ${name}: ${l}`);
}

/** The case's packets for one entity, printed; the spawn packet's motion and the client's reading of it. */
function packetLines(id: number): { lines: string[]; spawn: Packet | undefined; velocity: Packet[] } {
  const mine = packets.filter((p) => p.id === id);
  const t0 = mine[0]?.t ?? Date.now();
  const lines = mine.map((p) => `${p.kind} +${p.t - t0} ms: packet ${f(p.v)} read ${f(p.read)}${p.pos ? ` at ${f(p.pos, 2)}` : ""}`);
  return { lines, spawn: mine.find((p) => p.kind === "spawn"), velocity: mine.filter((p) => p.kind === "velocity") };
}

describe("10n: the client's motion of entities against the motion seen", () => {
  test("an arrow in flight: its spawn's motion, the server's Motion, its places", async () => {
    const bot = arena.bot;
    const from = arena.at(-40, 40, 6);
    const w = watchPlaces(bot, (e) => e.name === "arrow");
    await run(`summon minecraft:arrow ${from.x + 0.5} ${from.y} ${from.z + 0.5} {Motion:[1.5d,0.5d,0.2d],pickup:0b}`);
    await eventually(() => Object.values(bot.entities).some((e) => e.name === "arrow"), "the arrow seen", 4000);
    const id = Object.values(bot.entities).find((e) => e.name === "arrow")!.id;
    const server = await serverMotion(`@e[type=minecraft:arrow,limit=1,sort=nearest,x=${from.x},y=${from.y},z=${from.z}]`);
    await sleep(2200);
    w.stop();
    const { lines, spawn } = packetLines(id);
    const seen = seenMotions(w.places);
    report("arrow", [...lines, `server Motion (RCON, a few ticks in) ${f(server)}`, ...seen.map((s) => `seen over ${s.ticks.toFixed(1)} ticks ${f(s.seen)}, read then ${f(s.read)}`)]);
    assert.ok(spawn, "the arrow's spawn packet");
    assert.ok(spawn.read && spawn.read.distanceTo(spawn.v) < 1e-6, `the client reads the spawn's motion as sent: packet ${f(spawn.v)}, read ${f(spawn.read)}`);
    assert.ok(server && Math.abs(spawn.read.norm() - server.norm()) / server.norm() < 0.2, `the reading near the server's Motion: ${f(spawn.read)} against ${f(server)}`);
    assert.ok(seen.length > 0 && cos(seen[0].seen, spawn.read) > 0.95, "the reading's way the way it moved");
    assert.ok(seen.length > 0 && seen[0].seen.norm() / spawn.read.norm() > 0.5 && seen[0].seen.norm() / spawn.read.norm() < 1.5, `the reading's speed near the speed seen: ${f(seen[0]?.seen)} against ${f(spawn.read)}`);
  });

  test("a ghast's fireball in flight: its spawn's motion and the velocity updates against its places", async () => {
    const bot = arena.bot;
    const from = arena.at(-40, 30, 6);
    const w = watchPlaces(bot, (e) => e.name === "fireball");
    await run(`summon minecraft:fireball ${from.x + 0.5} ${from.y} ${from.z + 0.5} {Motion:[0.1d,0.0d,0.0d],acceleration_power:0.1d,ExplosionPower:0b}`);
    await eventually(() => Object.values(bot.entities).some((e) => e.name === "fireball"), "the fireball seen", 4000);
    const id = Object.values(bot.entities).find((e) => e.name === "fireball")!.id;
    const server = await serverMotion(`@e[type=minecraft:fireball,limit=1,sort=nearest,x=${from.x},y=${from.y},z=${from.z}]`);
    await sleep(2000);
    w.stop();
    const { lines, spawn, velocity } = packetLines(id);
    const seen = seenMotions(w.places);
    report("fireball", [...lines, `server Motion (RCON) ${f(server)}`, ...seen.map((s) => `seen over ${s.ticks.toFixed(1)} ticks ${f(s.seen)}, read then ${f(s.read)}`)]);
    await run("kill @e[type=minecraft:fireball]");
    assert.ok(spawn?.read && spawn.read.distanceTo(spawn.v) < 1e-6, `the spawn's motion read as sent: ${f(spawn?.v)}, read ${f(spawn?.read)}`);
    assert.ok(velocity.length > 0, "velocity updates for the fireball");
    for (const p of velocity) assert.ok(p.read && p.read.distanceTo(p.v) < 1e-6, `a velocity packet read as sent: ${f(p.v)}, read ${f(p.read)}`);
    const last = seen[seen.length - 1];
    assert.ok(last && cos(last.seen, last.read) > 0.95 && last.seen.norm() / last.read.norm() > 0.5 && last.seen.norm() / last.read.norm() < 2, `the last reading near the motion seen: ${f(last?.seen)} against ${f(last?.read)}`);
  });

  test("a falling block: its velocity updates against its places", async () => {
    const bot = arena.bot;
    // From high over the box: it falls long enough for the server's updates (every 20 ticks) before it lands on the roof.
    const from = arena.at(4, 60, 4);
    const w = watchPlaces(bot, (e) => e.name === "falling_block");
    await run(`summon minecraft:falling_block ${from.x + 0.5} ${from.y} ${from.z + 0.5} {BlockState:{Name:"minecraft:sand"},Time:1}`);
    await eventually(() => Object.values(bot.entities).some((e) => e.name === "falling_block"), "the block seen", 4000);
    const id = Object.values(bot.entities).find((e) => e.name === "falling_block")!.id;
    await sleep(3500);
    w.stop();
    await run(`fill ${from.x - 1} ${arena.at(0, 9, 0).y + 1} ${from.z - 1} ${from.x + 1} ${arena.at(0, 9, 0).y + 3} ${from.z + 1} minecraft:air`);
    const { lines, velocity } = packetLines(id);
    const seen = seenMotions(w.places);
    report("falling_block", [...lines, ...seen.map((s) => `seen over ${s.ticks.toFixed(1)} ticks ${f(s.seen)}, read then ${f(s.read)}`)]);
    for (const p of velocity) assert.ok(p.read && p.read.distanceTo(p.v) < 1e-6, `a velocity packet read as sent: ${f(p.v)}, read ${f(p.read)}`);
    const falling = velocity.filter((p) => p.v.y < -0.1);
    assert.ok(falling.length > 0, "a velocity update while it fell");
    assert.ok(falling.every((p) => (p.read?.y ?? 0) < -0.1), "the client reads it falling");
  });

  test("a zombie the bot strikes: its knockback's motion against its places", async () => {
    const bot = arena.bot;
    const at = arena.at(2, 0, 0);
    await run(`summon minecraft:zombie ${at.x + 0.5} ${at.y} ${at.z + 0.5} {NoAI:1b,Silent:1b,PersistenceRequired:1b}`);
    const near = (): Entity | undefined => Object.values(bot.entities).find((e) => e.name === "zombie" && e.position.distanceTo(new Vec3(at.x + 0.5, at.y, at.z + 0.5)) < 1);
    await eventually(() => near() !== undefined, "the zombie seen", 4000);
    const zombie = near()!;
    await sleep(600);
    packets.length = 0;
    const w = watchPlaces(bot, (e) => e.id === zombie.id);
    await bot.lookAt(zombie.position.offset(0, 1.6, 0), true);
    bot.attack(zombie);
    await sleep(1500);
    w.stop();
    const { lines, velocity } = packetLines(zombie.id);
    const seen = seenMotions(w.places);
    report("zombie_struck", [...lines, ...seen.map((s) => `seen over ${s.ticks.toFixed(1)} ticks ${f(s.seen)}, read then ${f(s.read)}`)]);
    const push = velocity.find((p) => p.v.x > 0.2);
    assert.ok(push, "the knockback's velocity packet (away from the bot, east)");
    assert.ok(push.read && push.read.distanceTo(push.v) < 1e-6, `the knockback read as sent: ${f(push.v)}, read ${f(push.read)}`);
  });

  test("the bot's own knockback: a blow from a zombie moves the bot as the packet says", async () => {
    const bot = arena.bot;
    const at = arena.at(2, 0, 0);
    await run(`summon minecraft:zombie ${at.x + 0.5} ${at.y} ${at.z + 0.5} {NoAI:1b,Silent:1b,PersistenceRequired:1b}`);
    await eventually(() => Object.values(bot.entities).some((e) => e.name === "zombie" && e.position.distanceTo(new Vec3(at.x + 0.5, at.y, at.z + 0.5)) < 1), "the zombie seen", 4000);
    await sleep(600);
    packets.length = 0;
    const start = bot.entity.position.clone();
    const places: Array<{ t: number; p: Vec3; v: Vec3 }> = [];
    const onTick = (): void => {
      places.push({ t: Date.now(), p: bot.entity.position.clone(), v: bot.entity.velocity.clone() });
    };
    bot.on("physicsTick", onTick);
    const t0 = Date.now();
    await run(`damage ${bot.username} 1 minecraft:mob_attack by @e[type=minecraft:zombie,limit=1,sort=nearest,x=${at.x + 0.5},y=${at.y},z=${at.z + 0.5}]`);
    await sleep(1500);
    bot.removeListener("physicsTick", onTick);
    const serverPos = await run(`data get entity ${bot.username} Pos`);
    const own = packets.filter((p) => p.id === bot.entity.id && p.kind === "velocity");
    const moved = bot.entity.position.minus(start);
    const firstTicks = places.filter((s) => s.t >= (own[0]?.t ?? t0)).slice(0, 8);
    report("own_knockback", [
      ...own.map((p) => `velocity +${p.t - t0} ms: packet ${f(p.v)} read ${f(p.read)}`),
      ...firstTicks.map((s) => `tick +${s.t - t0} ms: at ${f(s.p, 3)} velocity ${f(s.v)}`),
      `moved ${f(moved, 3)} (horizontal ${Math.hypot(moved.x, moved.z).toFixed(3)}), the server's Pos ${serverPos.replace(/^.*?\[/, "[")}`
    ]);
    assert.ok(own.length > 0, "a velocity packet for the bot itself");
    assert.ok(own[0].read && own[0].read.distanceTo(own[0].v) < 1e-6, `the bot's own knockback read as sent: ${f(own[0].v)}, read ${f(own[0].read)}`);
    assert.ok(moved.x < -0.5, `the blow from the east moved the bot west: ${f(moved, 3)}`);
  });
});

// What moves the bot when a ghast's fireball strikes it: the blow's knockback (a velocity packet for the bot, read only with
// the fix) and the burst's push (the explosion packet's playerKnockback, read right on both trees). Measured on both trees;
// asserted only that the fireball struck.
describe("10n: a ghast's fireball striking the bot, the blow's push and the burst's (measured)", () => {
  for (const shield of [false, true]) {
    test(`a fireball at the bot from the west, the shield ${shield ? "up toward it" : "down"}`, async () => {
      const bot = arena.bot;
      const c = bot._client as unknown as { on(event: string, fn: (packet: never) => void): unknown; removeListener(event: string, fn: (packet: never) => void): unknown };
      if (shield) {
        await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
        await eventually(() => bot.inventory.slots[45]?.name === "shield", "the shield in the off hand", 4000);
      }
      const from = arena.at(-8, 1, 0);
      const bursts: Array<{ t: number; at: Vec3; push: Vec3 | null }> = [];
      const onExplosion = (p: { center?: { x: number; y: number; z: number }; playerKnockback?: { x: number; y: number; z: number } | null }): void => {
        bursts.push({ t: Date.now(), at: p.center ? new Vec3(p.center.x, p.center.y, p.center.z) : new Vec3(0, 0, 0), push: p.playerKnockback ? new Vec3(p.playerKnockback.x, p.playerKnockback.y, p.playerKnockback.z) : null });
      };
      c.on("explosion", onExplosion as never);
      const hurts: string[] = [];
      let t0 = Date.now();
      let health = bot.health;
      const onHealth = (): void => {
        if (bot.health < health) hurts.push(`+${Date.now() - t0} ms ${health.toFixed(1)}->${bot.health.toFixed(1)}`);
        health = bot.health;
      };
      bot.on("health", onHealth);
      await bot.lookAt(new Vec3(from.x + 0.5, from.y + 0.4, from.z + 0.5), true);
      if (shield) bot.activateItem(true);
      await sleep(400);
      const start = bot.entity.position.clone();
      const ticks: string[] = [];
      const onTick = (): void => {
        if (bursts.length > 0 || packets.some((p) => p.id === bot.entity.id && p.kind === "velocity")) ticks.push(`${f(bot.entity.position.minus(start), 2)}`);
      };
      bot.on("physicsTick", onTick);
      t0 = Date.now();
      hurts.length = 0;
      packets.length = 0;
      await run(`summon minecraft:fireball ${from.x + 0.5} ${from.y + 0.4} ${from.z + 0.5} {Motion:[0.6d,0.0d,0.0d],acceleration_power:0.1d,ExplosionPower:1b}`);
      await sleep(2500);
      bot.removeListener("physicsTick", onTick);
      bot.removeListener("health", onHealth);
      c.removeListener("explosion", onExplosion as never);
      if (shield) bot.deactivateItem();
      const own = packets.filter((p) => p.id === bot.entity.id && p.kind === "velocity");
      const moved = bot.entity.position.minus(start);
      report(`fireball_hit_shield_${shield ? "up" : "down"}`, [
        ...own.map((p) => `the bot's velocity packet +${p.t - t0} ms: ${f(p.v)}, read ${f(p.read)}`),
        ...bursts.map((b) => `burst +${b.t - t0} ms at ${f(b.at, 2)} (${b.at.distanceTo(start.offset(0, 0.9, 0)).toFixed(2)} from the bot's middle), push ${f(b.push)}`),
        `hurts ${hurts.join(", ") || "none"}`,
        `moved ${f(moved, 2)} (across ${Math.hypot(moved.x, moved.z).toFixed(2)}), the first ticks after: ${ticks.slice(0, 10).join(" ")}`
      ]);
      assert.ok(bursts.length > 0 || own.length > 0, "the fireball struck");
    });
  }
});

// The dragon's fireball, measured on the server (phase 4p, part 1). A `dragon_fireball` summoned as
// the dragon's strafing fires one (its motion a tenth of the way to the target, the game's
// acceleration 0.1 a tick): its speed in flight, where and when it bursts, the cloud it leaves (its
// radius over time, how long it lasts), and when and how hard the cloud first hurts, by the bot's
// distance from the burst. The reflexes are off: the raw harm. The asserts only say the measurement ran.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { openArena, type Arena } from "./testing/arena";
import { goTo } from "./nav";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;

before(async () => {
  arena = await openArena("FireballBot");
});

after(async () => {
  await arena?.close();
});

/** An open platform in the sky (the arena's box would stop a fireball at its walls): stone at y 119 from x 9240 to 9340, z 9280 to 9320. */
const P = { x: 9300, y: 120, z: 9300 };

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
  await run(`forceload add ${P.x - 64} ${P.z - 24} ${P.x + 48} ${P.z + 24}`);
  await run(`fill ${P.x - 60} ${P.y - 1} ${P.z - 20} ${P.x + 40} ${P.y - 1} ${P.z + 20} minecraft:stone`);
  await run(`fill ${P.x - 60} ${P.y} ${P.z - 20} ${P.x + 40} ${P.y + 25} ${P.z + 20} minecraft:air`);
  await arena.cmd("kill @e[type=minecraft:area_effect_cloud]");
  await arena.cmd("kill @e[type=minecraft:dragon_fireball]");
  await run(`tp {bot} ${P.x + 0.5} ${P.y} ${P.z + 0.5}`);
  await eventually(() => Math.abs(arena.bot.entity.position.x - (P.x + 0.5)) < 0.4 && arena.bot.entity.onGround, "on the platform", 10000);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 5 true");
  await sleep(500);
});

const r1 = (n: number): number => Math.round(n * 10) / 10;

/** The cloud's radius from its metadata (index 8 in 1.21), as the breath module reads it. */
function radiusOf(e: Entity): number | null {
  const raw = (e.metadata as unknown[] | undefined)?.[8];
  return typeof raw === "number" ? raw : null;
}

interface Watch {
  fireball: Array<{ t: number; x: number; y: number; z: number }>;
  burstAt: number | null;
  cloudSeenAt: number | null;
  cloudAt: Vec3 | null;
  radii: Array<{ t: number; r: number | null }>;
  cloudGoneAt: number | null;
  hurts: Array<{ t: number; health: number }>;
}

/** Summons a fireball at `from` flying at `to` as the dragon fires one, and watches for `ms`. */
async function fire(from: Vec3, to: Vec3, ms: number): Promise<Watch> {
  const bot = arena.bot;
  const d = to.minus(from).normalize();
  const w: Watch = { fireball: [], burstAt: null, cloudSeenAt: null, cloudAt: null, radii: [], cloudGoneAt: null, hurts: [] };
  let health = bot.health;
  const onHealth = (): void => {
    if (bot.health < health) w.hurts.push({ t: Date.now() - t0, health: bot.health });
    health = bot.health;
  };
  bot.on("health", onHealth);
  const t0 = Date.now();
  await arena.cmd(
    `execute in minecraft:overworld run summon minecraft:dragon_fireball ${from.x} ${from.y} ${from.z} {Motion:[${(d.x * 0.1).toFixed(4)},${(d.y * 0.1).toFixed(4)},${(d.z * 0.1).toFixed(4)}],acceleration_power:0.1d,power:[${(d.x * 0.1).toFixed(4)},${(d.y * 0.1).toFixed(4)},${(d.z * 0.1).toFixed(4)}]}`
  );
  let seenFireball = false;
  try {
    while (Date.now() - t0 < ms) {
      const now = Date.now() - t0;
      const ball = Object.values(bot.entities).find((e) => e.name === "dragon_fireball");
      if (ball) {
        seenFireball = true;
        w.fireball.push({ t: now, x: r1(ball.position.x), y: r1(ball.position.y), z: r1(ball.position.z) });
      } else if (seenFireball && w.burstAt === null) w.burstAt = now;
      const cloud = Object.values(bot.entities).find((e) => e.name === "area_effect_cloud");
      if (cloud) {
        if (w.cloudSeenAt === null) {
          w.cloudSeenAt = now;
          w.cloudAt = cloud.position.clone();
        }
        const last = w.radii[w.radii.length - 1];
        if (!last || now - last.t >= 1000) w.radii.push({ t: now, r: radiusOf(cloud) });
      } else if (w.cloudSeenAt !== null && w.cloudGoneAt === null) w.cloudGoneAt = now;
      await sleep(50);
    }
  } finally {
    bot.removeListener("health", onHealth);
  }
  return w;
}

function line(w: Watch): string {
  const f = w.fireball;
  const speeds: number[] = [];
  for (let i = 1; i < f.length; i++) {
    const dt = (f[i].t - f[i - 1].t) / 1000;
    if (dt > 0) speeds.push(r1(Math.hypot(f[i].x - f[i - 1].x, f[i].y - f[i - 1].y, f[i].z - f[i - 1].z) / dt));
  }
  const firstSeen = f[0]?.t ?? null;
  return [
    `fireball seen from ${firstSeen} ms for ${f.length > 0 ? f[f.length - 1].t - f[0].t : 0} ms, speeds (b/s) ${speeds.filter((_, i) => i % 3 === 0).join(",")}`,
    `burst at ${w.burstAt} ms; cloud seen at ${w.cloudSeenAt} ms at ${w.cloudAt ? `(${r1(w.cloudAt.x)}, ${r1(w.cloudAt.y)}, ${r1(w.cloudAt.z)})` : "none"}`,
    `radius over time ${w.radii.map((x) => `${(x.t / 1000).toFixed(0)}s:${x.r === null ? "?" : r1(x.r)}`).join(" ")}`,
    `cloud gone at ${w.cloudGoneAt}`,
    `hurts ${w.hurts.map((h) => `${h.t}ms->${r1(h.health)}`).join(" ")}`
  ].join("; ");
}

describe("the dragon's fireball, measured", () => {
  test("flying at the bot from 55 west and 15 up: its speed, the burst at the bot, the cloud's life and its first harm", async (t) => {
    const bot = arena.bot;
    const feet = bot.entity.position.clone();
    const w = await fire(feet.offset(-55, 15, 0), feet.offset(0, 0.9, 0), 34000);
    t.diagnostic(`FIREBALL at the bot: ${line(w)}`);
    assert.ok(w.fireball.length > 0 || w.cloudSeenAt !== null);
  });

  for (const off of [0, 2, 3, 3.5, 4, 5]) {
    test(`a fireball straight down onto the floor ${off} from the bot: hurt or not, and when`, async (t) => {
      const bot = arena.bot;
      await arena.cmd("effect give {bot} minecraft:instant_health 1 5 true");
      await eventually(() => bot.health >= 20, "full health", 5000);
      const feet = bot.entity.position.clone();
      const at = feet.offset(off, 0, 0);
      const w = await fire(at.offset(0, 14, 0), at, 6000);
      t.diagnostic(`FIREBALL ${off} off: ${line(w)}`);
      assert.ok(true);
    });
  }
});

function reflexLines(cursor: number): Array<{ name: string; detail: string }> {
  return arena.body.events
    .since(cursor)
    .filter((e) => e.type === "reflex")
    .map((e) => ({ name: (e as { name?: string }).name ?? "", detail: e.detail }));
}

describe("the reflexes with a dragon fireball coming, and a fresh cloud", () => {
  for (const [out, up] of [[55, 15], [30, 10]] as const) {
    test(`a fireball fired at the bot from ${out} out and ${up} up: dodged before it bursts, no harm`, async (t) => {
      const bot = arena.bot;
      const feet = bot.entity.position.clone();
      const before = bot.health;
      const cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      const w = await fire(feet.offset(-out, up, 0), feet.offset(0, 0.9, 0), 6000);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      const lines = reflexLines(cursor).map((l) => `${l.name}: ${l.detail}`);
      const across = w.cloudAt ? Math.round(Math.hypot(w.cloudAt.x - bot.entity.position.x, w.cloudAt.z - bot.entity.position.z) * 10) / 10 : null;
      t.diagnostic(`${line(w)}; the burst ${across} across from the bot after; health ${before} to ${bot.health}; ${lines.join(" | ")}`);
      assert.ok(lines.some((l) => l.startsWith("dodge_fireball")), lines.join(" | "));
      assert.equal(w.hurts.length, 0, "no harm");
    });
  }

  test("a fresh cloud at the feet (a burst a moment ago): out of it within its first second, no harm", async (t) => {
    const bot = arena.bot;
    const p = bot.entity.position;
    const before = bot.health;
    let hurt = 0;
    const onHealth = (): void => {
      if (bot.health < before) hurt++;
    };
    bot.on("health", onHealth);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const t0 = Date.now();
    await arena.cmd(`execute in minecraft:overworld run summon minecraft:area_effect_cloud ${p.x} ${p.y} ${p.z} {Radius:3.0f,Duration:600,RadiusPerTick:0.00667f,WaitTime:20,potion_contents:{potion:"minecraft:harming"},custom_particle:{type:"dragon_breath"}}`);
    let outAt: number | null = null;
    let seenAt: number | null = null;
    while (Date.now() - t0 < 4000) {
      const cloud = Object.values(bot.entities).find((e) => e.name === "area_effect_cloud");
      if (cloud && seenAt === null) seenAt = Date.now() - t0;
      if (cloud && outAt === null && Math.hypot(bot.entity.position.x - cloud.position.x, bot.entity.position.z - cloud.position.z) > 3.3) outAt = Date.now() - t0;
      await sleep(50);
    }
    bot.removeListener("health", onHealth);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const lines = reflexLines(cursor).map((l) => `${l.name}: ${l.detail}`);
    t.diagnostic(`summoned at 0, at the client after ${seenAt} ms, out of its 3.3 after ${outAt} ms; hurts ${hurt}; health ${before} to ${bot.health}; ${lines.join(" | ")}`);
    assert.ok(outAt !== null && outAt < 1000, `out after ${outAt} ms`);
    assert.equal(hurt, 0, "no harm");
  });

  test("dodging with an enderman standing where it steps: no look into its eyes, it stays calm", async (t) => {
    const bot = arena.bot;
    const feet = bot.entity.position.clone();
    // The fireball along x: the dodge goes across, along z; an enderman 7 along +z and 7 along -z, eyes level.
    for (const dz of [7, -7]) await arena.cmd(`execute in minecraft:overworld run summon minecraft:enderman ${feet.x} ${feet.y} ${feet.z + dz} {NoAI:1b,PersistenceRequired:1b}`);
    await eventually(() => Object.values(bot.entities).filter((e) => e.name === "enderman").length >= 2, "the endermen at the client", 5000);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const w = await fire(feet.offset(-55, 15, 0), feet.offset(0, 0.9, 0), 6000);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const { endermanAngry } = await import("./gaze");
    const angry = Object.values(bot.entities).filter((e) => e.name === "enderman" && endermanAngry(bot, e)).length;
    const lines = reflexLines(cursor).map((l) => `${l.name}: ${l.detail}`);
    t.diagnostic(`${line(w)}; angry endermen ${angry}; ${lines.join(" | ")}`);
    await arena.cmd("kill @e[type=minecraft:enderman]");
    assert.ok(lines.some((l) => l.startsWith("dodge_fireball")), lines.join(" | "));
    assert.equal(angry, 0, "no enderman angered");
    assert.equal(w.hurts.length, 0, "no harm");
  });
});

describe("a goTo and a cloud on its way (4p: as fire, never stepped into)", () => {
  /** Watches the bot against the clouds: ms in one (across within its radius then and the body's half width, its height), hurts. */
  function watchClouds(): { stop: () => { inMs: number; hurts: number } } {
    const bot = arena.bot;
    let inMs = 0;
    let hurts = 0;
    let last = bot.health;
    const onHealth = (): void => {
      if (bot.health < last - 0.1) hurts++;
      last = bot.health;
    };
    bot.on("health", onHealth);
    const timer = setInterval(() => {
      const p = bot.entity.position;
      for (const e of Object.values(bot.entities)) {
        if (e.name !== "area_effect_cloud") continue;
        const r = radiusOf(e) ?? 3;
        if (Math.hypot(e.position.x - p.x, e.position.z - p.z) <= r + 0.3 && p.y - e.position.y > -1.85 && p.y - e.position.y < 0.55) inMs += 50;
      }
    }, 50);
    return {
      stop: () => {
        clearInterval(timer);
        bot.removeListener("health", onHealth);
        return { inMs, hurts };
      }
    };
  }
  const cloud = (x: number, z: number, radius: number, ticks: number): Promise<string> =>
    arena.cmd(`execute in minecraft:overworld run summon minecraft:area_effect_cloud ${x} ${P.y} ${z} {Radius:${radius}f,Duration:${ticks},RadiusPerTick:0f,WaitTime:0,potion_contents:{potion:"minecraft:harming"},custom_particle:{type:"dragon_breath"}}`);

  test("a cloud on the straight way: the goTo goes round it, never in it", async (t) => {
    await cloud(P.x + 8.5, P.z + 0.5, 3, 600);
    await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "area_effect_cloud"), "the cloud at the client", 5000);
    const watch = watchClouds();
    const r = await goTo(arena.body.context(), { x: P.x + 16.5, y: P.y, z: P.z + 0.5 }, { range: 1 });
    const w = watch.stop();
    t.diagnostic(`${JSON.stringify(r)}; in a cloud ${w.inMs} ms, hurts ${w.hurts}`);
    assert.ok(r.distance <= 1.5, JSON.stringify(r));
    assert.equal(w.inMs, 0, "never in it");
    assert.equal(w.hurts, 0);
  });

  test("the only way through a cloud (a bridge a block wide): the goTo waits it out, then goes", async (t) => {
    const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
    // The platform cut in two but for a bridge a block wide at z P.z, x P.x+4 to P.x+12.
    await run(`fill ${P.x + 4} ${P.y - 1} ${P.z - 20} ${P.x + 12} ${P.y - 1} ${P.z - 1} minecraft:air`);
    await run(`fill ${P.x + 4} ${P.y - 1} ${P.z + 1} ${P.x + 12} ${P.y - 1} ${P.z + 20} minecraft:air`);
    await arena.cmd("clear {bot}");
    // A cloud on the bridge for 6 s.
    await cloud(P.x + 8.5, P.z + 0.5, 2.5, 120);
    await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "area_effect_cloud"), "the cloud at the client", 5000);
    const watch = watchClouds();
    const started = Date.now();
    const r = await goTo(arena.body.context(), { x: P.x + 16.5, y: P.y, z: P.z + 0.5 }, { range: 1 });
    const w = watch.stop();
    t.diagnostic(`${JSON.stringify(r)} after ${Date.now() - started} ms; in a cloud ${w.inMs} ms, hurts ${w.hurts}`);
    assert.ok(r.distance <= 1.5, JSON.stringify(r));
    assert.ok((r.waitedForCloud ?? 0) >= 3, `waited ${r.waitedForCloud} s`);
    assert.equal(w.inMs, 0, "never in it");
    assert.equal(w.hurts, 0);
  });
});

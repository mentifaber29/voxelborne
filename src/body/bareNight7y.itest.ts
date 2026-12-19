// Round 7y on the server: the bare first night (respawnNight.ts judgeDigIn, bareNightIn; pillarUp.ts). z1y-s1 (4e533de,
// 15.7 min, "slain by Husk"): the run's start in the badlands with nothing; at night on the desert's coast 25 flights from
// spiders, husks and zombies (the unarmed flight from 10 at night), the model walking on between them, until a zombie and
// three husks caught it. 6t's hole held only within two minutes of a respawn.
//
// A field 81 wide in the sky, open to it (barriers round it, no roof), lit to block light 2 or more everywhere so that
// nothing spawns on it (a spider stays hostile under light 12), at night; the bot bare in its middle; mobs summoned in
// waves round it, 12 to 14 off: two zombies, then two husks, then (sand only) a spider, then two zombies more. 80 s, then
// the day (time set), 15 s more.
//  1. "sand": z1y-s1's night: sand four deep, z1y's 3 red sand and 2 sand carried. Sand roofs no hole (it falls), so
//     the build goes up a pillar of the sand out of the zombies' and husks' reach (pillarUp.ts); the spider is no kind a
//     pillar keeps off: the flight then, as on the line.
//  2. "grass": grass on dirt, nothing carried: the hole, its own dirt over the head, held until the day.
//  3. "terracotta": the badlands' ground, which the hand does not dig, z1y's sand carried, zombies and husks only: the
//     pillar; with nothing carried (4.) the flight, as on the line.
// On the line every one of them is the unarmed flight from 10, again and again.
//
// Run with: npx tsx tools/coordinator/lockrun.ts 1 7y -- npx tsx --test --test-concurrency=1 src/body/bareNight7y.itest.ts
// BARE7Y=sand,grass,terracotta,z1y,bareterra picks the cases (all by default; z1y always with the walking stand-in). The same file runs on the line (its imports are
// the line's too; the 7y knobs are looked up, not imported).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { forgetCaution } from "./caution";
import * as respawnNight from "./respawnNight";
import { sealedIn } from "./reflexes";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);

const NAMED = (process.env.BARE7Y ?? "sand,grass,terracotta,z1y,bareterra").split(",").filter(Boolean);
const wanted = (name: string): boolean => NAMED.includes(name);
/** The watch at night before the day is set, and after. */
const NIGHT_MS = Number(process.env.BARE7Y_NIGHT_MS ?? 80000);
const DAY_MS = 15000;
/**
 * BARE7Y_MODEL=on: a stand-in for z1y-s1's model, which walked on after every flight (a goTo to a far point, a new one
 * each time): a program walking the field's corners in turn, 30 off each way, started again whenever one ends.
 */
const MODEL = (process.env.BARE7Y_MODEL ?? "off").trim().toLowerCase() === "on";

/** The field's origin (the ground's top at N.y - 1): x and z -FIELD..FIELD. */
const N = { x: 7400, y: 160, z: 8400 };
const FIELD = 40;
const nat = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x: N.x + x, y: N.y + y, z: N.z + z });
const r1 = (v: number): number => Math.round(v * 10) / 10;

async function fillSite(lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await h.run(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

type Ground = "sand" | "grass" | "terracotta";

/** The field: `ground` four deep over stone, barriers round it (no roof), light blocks of 8 every 5 at 2 over the ground. */
async function field(ground: Ground): Promise<void> {
  const F = FIELD + 1;
  const a = nat(-F, -6, -F);
  const b = nat(F, 8, F);
  await h.run(`forceload add ${a.x} ${a.z} ${b.x} ${b.z}`);
  await h.run(`kill @e[type=!minecraft:player,x=${a.x},y=${a.y},z=${a.z},dx=${b.x - a.x},dy=${b.y - a.y},dz=${b.z - a.z}]`).catch(() => undefined);
  for (let z0 = -F; z0 <= F; z0 += 24) await fillSite(nat(-F, -6, z0), nat(F, 8, Math.min(F, z0 + 23)), "minecraft:air");
  await fillSite(nat(-F, -6, -F), nat(F, -6, F), "minecraft:stone");
  const [top, under] = ground === "sand" ? ["sand", "sand"] : ground === "grass" ? ["grass_block", "dirt"] : ["terracotta", "terracotta"];
  await fillSite(nat(-FIELD, -5, -FIELD), nat(FIELD, -2, FIELD), `minecraft:${under}`);
  await fillSite(nat(-FIELD, -1, -FIELD), nat(FIELD, -1, FIELD), `minecraft:${top}`);
  for (const [lo, hi] of [
    [nat(-F, -5, -F), nat(-F, 6, F)],
    [nat(F, -5, -F), nat(F, 6, F)],
    [nat(-F, -5, -F), nat(F, 6, -F)],
    [nat(-F, -5, F), nat(F, 6, F)]
  ]) await fillSite(lo, hi, "minecraft:barrier");
  // Block light 2 or more on every ground cell (spawns need 0), under 12 (a spider is hostile in it).
  for (let x = -FIELD; x <= FIELD; x += 5) for (let z = -FIELD; z <= FIELD; z += 5) {
    const p = nat(x, 2, z);
    await h.run(`setblock ${p.x} ${p.y} ${p.z} minecraft:light[level=8]`);
  }
}

/** The field's ground as the client has it, once the bot is on it (the client loads no chunks 800 blocks off). */
async function fieldSeen(ground: Ground): Promise<void> {
  const [top, under] = ground === "sand" ? ["sand", "sand"] : ground === "grass" ? ["grass_block", "dirt"] : ["terracotta", "terracotta"];
  await eventually(() => h.nameAt(nat(0, -1, 0)) === top && h.nameAt(nat(30, -1, -30)) === top && h.nameAt(nat(0, -3, 0)) === under, "the field at the client", 15000);
}

async function clearField(): Promise<void> {
  const F = FIELD + 1;
  const a = nat(-F, -6, -F);
  const b = nat(F, 8, F);
  await h.run(`kill @e[type=!minecraft:player,x=${a.x},y=${a.y},z=${a.z},dx=${b.x - a.x},dy=${b.y - a.y},dz=${b.z - a.z}]`).catch(() => undefined);
  for (let z0 = -F; z0 <= F; z0 += 24) await fillSite(nat(-F, -6, z0), nat(F, 8, Math.min(F, z0 + 23)), "minecraft:air").catch(() => undefined);
  await h.run(`forceload remove ${a.x} ${a.z} ${b.x} ${b.z}`).catch(() => undefined);
}

/**
 * Summoned as the game has them, never a baby or a jockey (the data skips the spawn's dice), kept. A skeleton (and the
 * desert's parched) with no data: with data it gets no bow (respawnNight.itest); within 32 of the bot none despawns.
 */
async function summon(name: string, x: number, z: number): Promise<void> {
  const p = nat(x, 0, z);
  const data = name === "spider" ? " {PersistenceRequired:1b}" : name === "skeleton" || name === "parched" ? "" : " {IsBaby:0b,PersistenceRequired:1b}";
  await summonArmed(h.run, `summon minecraft:${name} ${p.x + 0.5} ${p.y} ${p.z + 0.5}${data}`);
}

interface Outcome {
  deaths: number;
  lowest: number;
  endHealth: number;
  hurts: string[];
  started: string[];
  lines: string[];
  sealedAt: number | null;
  /** The feet over the ground at the end (a pillar's top: 2 or 3; a hole: -3). */
  height: number;
  end: string;
  /** The block and sky light the client had at five ground cells (no spawn needs block light 0). */
  lit: string;
  /** The stand-in model's programs (BARE7Y_MODEL): start+length in s, its corner, how it ended. */
  programs: string[];
}


/** A wave: when (ms from the start), what, where. */
type Wave = { at: number; name: string; x: number; z: number };
const ZOMBIES: Wave[] = [
  { at: 0, name: "zombie", x: 12, z: 0 },
  { at: 0, name: "zombie", x: -12, z: 2 },
  { at: 15000, name: "husk", x: 0, z: 13 },
  { at: 15000, name: "husk", x: 2, z: -13 },
  { at: 45000, name: "zombie", x: 13, z: 5 },
  { at: 45000, name: "zombie", x: -13, z: -5 }
];
const WITH_SPIDER: Wave[] = [...ZOMBIES, { at: 30000, name: "spider", x: 10, z: 10 }];
/** z1y-s1's night in short: a mob every 12 s from all round, zombies, husks, spiders, two skeletons and a parched, kept. */
const Z1Y_NIGHT_MS = 160000;
const Z1Y_WAVES: Wave[] = (["zombie", "husk", "spider", "skeleton", "husk", "zombie", "parched", "spider", "husk", "zombie", "skeleton", "husk", "zombie", "spider"] as const).map((name, i) => {
  const a = (i * 137 * Math.PI) / 180;
  return { at: i === 1 ? 0 : i * 12000, name, x: Math.round(Math.cos(a) * 13), z: Math.round(Math.sin(a) * 13) };
});

async function night(ground: Ground, carried: Array<[string, number]>, waves: Wave[], nightMs = NIGHT_MS, walking = MODEL): Promise<Outcome> {
  const bot = arena.bot;
  await field(ground);
  for (const [item, n] of carried) await h.give(item, n);
  await arena.cmd("weather clear");
  const start = nat(0, 0, 0);
  await h.run(`tp ${bot.username} ${start.x + 0.5} ${start.y} ${start.z + 0.5} 0 0`);
  await eventually(() => Math.abs(bot.entity.position.x - (start.x + 0.5)) < 0.3 && Math.abs(bot.entity.position.y - start.y) < 0.1 && bot.entity.onGround, "the bot on the field", 10000);
  await fieldSeen(ground);
  // The light the client has at a few ground cells (block, sky): no spawn needs block light 0.
  const world = bot.world as unknown as { getBlockLight(p: unknown): number; getSkyLight(p: unknown): number };
  const { Vec3 } = await import("vec3");
  const lit = [[0, 0], [2, 2], [3, 3], [7, 8], [-38, 22]].map(([x, z]) => {
    const c = nat(x, 0, z);
    const v = new Vec3(c.x, c.y, c.z);
    return `(${x},${z}) ${world.getBlockLight(v)}/${world.getSkyLight(v)}`;
  }).join(" ");
  await arena.cmd("time set 14000");
  await eventually(() => Math.abs(bot.time.timeOfDay - 14000) < 200, "night at the client", 5000);
  forgetCaution(bot);
  // The 7y knobs, where the build has them (the line has none).
  (respawnNight as unknown as { forgetShelters?: (b: object) => void }).forgetShelters?.(bot);
  (arena.body.reflexes as unknown as { digInQuietUntil?: number }).digInQuietUntil = 0;
  respawnNight.noteRespawn(bot, null);
  const started: string[] = [];
  const onStart = (data: { name: string; why: string }): void => {
    started.push(`${r1((Date.now() - t0) / 1000)} ${data.name}: ${data.why}`);
  };
  let deaths = 0;
  const onDeath = (): void => {
    deaths += 1;
  };
  const hurts: string[] = [];
  const onDamage = (packet: { entityId: number; sourceTypeId: number; sourceCauseId: number }): void => {
    if (packet.entityId !== bot.entity?.id) return;
    const by = bot.entities[packet.sourceCauseId - 1];
    hurts.push(`${r1((Date.now() - t0) / 1000)} ${by?.name ?? `type ${packet.sourceTypeId}`} to ${r1(bot.health)}`);
  };
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  bot.on("reaction_start" as never, onStart as never);
  bot.on("death", onDeath);
  bot._client.on("damage_event", onDamage as never);
  let lowest = 20;
  let sealedAt: number | null = null;
  const pending = [...waves].sort((a, b) => a.at - b.at);
  arena.body.reflexes.start();
  let modelOn = walking;
  const programs: string[] = [];
  const model = (async () => {
    const corners: Array<[number, number]> = [[30, 30], [-30, 30], [-30, -30], [30, -30]];
    for (let i = 0; modelOn; i++) {
      const [x, z] = corners[i % corners.length];
      const c = nat(x, 0, z);
      const t1 = Date.now();
      const r = await arena.body.runProgram(`await mc.goTo({ x: ${c.x}, z: ${c.z} }, { timeoutMs: 40000 }); return "there";`, { timeoutMs: 45000 }).catch((error: unknown) => ({ status: "error", error: String(error) }) as never);
      programs.push(`${r1((t1 - t0) / 1000)}+${r1((Date.now() - t1) / 1000)} to (${x}, ${z}): ${String((r as { status?: string }).status)}`);
      await sleep(500);
    }
  })();
  try {
    let daySet = false;
    while (Date.now() - t0 < nightMs + DAY_MS) {
      const now = Date.now() - t0;
      while (pending.length && pending[0].at <= now) {
        const w = pending.shift()!;
        await summon(w.name, w.x, w.z);
      }
      if (!daySet && now >= nightMs) {
        await arena.cmd("time set 1000");
        daySet = true;
      }
      if (bot.health > 0) lowest = Math.min(lowest, bot.health);
      if (sealedAt === null && bot.entity && sealedIn(bot)) sealedAt = now;
      await sleep(250);
    }
  } finally {
    // The reflexes off first (a hold the next program waits for ends), then the stand-in's program, until it is done.
    modelOn = false;
    arena.body.reflexes.stop();
    let over = false;
    void model.then(() => {
      over = true;
    });
    while (!over) {
      arena.body.interrupt("the test is over");
      await sleep(300);
    }
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("death", onDeath);
    bot._client.removeListener("damage_event", onDamage as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  const p = bot.entity.position;
  const height = r1(p.y - N.y);
  return { deaths, lowest: r1(lowest), endHealth: r1(bot.health), hurts, started, lines, sealedAt, height, end: `at (${r1(p.x - N.x)}, ${height}, ${r1(p.z - N.z)}) of the field`, lit, programs };
}

function report(t: { diagnostic(s: string): void }, kind: string, o: Outcome): void {
  t.diagnostic(`${kind}: deaths ${o.deaths}, lowest ${o.lowest}, health at the end ${o.endHealth}, sealed ${o.sealedAt === null ? "never" : `at ${r1(o.sealedAt / 1000)} s`}, ${o.end}; ${o.hurts.length} hurts; light (block/sky) ${o.lit}`);
  t.diagnostic(`${kind} started (${o.started.length}): ${o.started.map((s) => s.slice(0, 220)).join(" | ")}`);
  t.diagnostic(`${kind} lines: ${o.lines.map((l) => l.slice(0, 900)).join(" | ")}`);
  t.diagnostic(`${kind} hurts: ${o.hurts.join("; ")}`);
  if (o.programs.length) t.diagnostic(`${kind} programs (${o.programs.length}): ${o.programs.join(" | ")}`);
}

before(async () => {
  arena = await openArena("BareNightBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  await clearField().catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await arena.reset();
  forgetCaution(arena.bot);
  for (const e of Object.values(arena.bot.entities)) if (e !== arena.bot.entity) delete arena.bot.entities[e.id];
});

/** z1y-s1's inventory through the night: 3 red sand and 2 sand. */
const Z1Y: Array<[string, number]> = [["red_sand", 3], ["sand", 2]];

describe("the bare first night (7y, z1y-s1)", () => {
  test("sand: z1y's night, its sand carried, zombies, husks and a spider in waves: up a pillar of the sand out of the zombies' reach, the spider fled", { skip: !wanted("sand") }, async (t) => {
    const o = await night("sand", Z1Y, WITH_SPIDER);
    report(t, "SAND", o);
    assert.ok(o.started.some((s) => / dig_in: at night at the surface with nothing/.test(s)), `the bare night's shelter: ${o.started.join(" | ")}`);
    assert.ok(o.lines.some((l) => /^dig_in: .*no hole the hand digs with a roof .*sand under the feet, and nothing carried or dug there that does not fall.*up a pillar of [23]/.test(l)), `a pillar of the sand: ${o.lines.join(" | ")}`);
    assert.equal(o.deaths, 0, `alive: ${o.hurts.join("; ")}`);
  });

  test("grass: nothing carried, zombies and husks in waves: into a hole, its dirt over the head, held until the day", { skip: !wanted("grass") }, async (t) => {
    const o = await night("grass", [], ZOMBIES);
    report(t, "GRASS", o);
    assert.ok(o.started.some((s) => / dig_in: at night at the surface with nothing/.test(s)), `the bare night's shelter: ${o.started.join(" | ")}`);
    assert.ok(o.sealedAt !== null && o.sealedAt < 15000, `sealed in within 15 s (${o.sealedAt})`);
    assert.ok(o.lines.some((l) => /^dig_in: .*dug 3 down by hand .*a dirt over the head; held there \d+ s.*the day came/.test(l)), `held until the day: ${o.lines.join(" | ")}`);
    assert.equal(o.deaths, 0);
    assert.ok(o.lowest >= 16, `nothing much lost (lowest ${o.lowest}): ${o.hurts.join("; ")}`);
    assert.ok(o.hurts.length <= 2, `hardly a hurt: ${o.hurts.join("; ")}`);
  });

  test("terracotta: no hand dig, z1y's sand carried, zombies and husks in waves: up a pillar out of their reach, held until the day", { skip: !wanted("terracotta") }, async (t) => {
    const o = await night("terracotta", Z1Y, ZOMBIES);
    report(t, "TERRACOTTA", o);
    assert.ok(o.lines.some((l) => /^dig_in: .*no hole the hand digs with a roof .*terracotta under the feet, which the hand does not dig.*up a pillar of [23].*left the hold: the day came/.test(l)), `a pillar, held until the day: ${o.lines.join(" | ")}`);
    assert.equal(o.deaths, 0);
    assert.ok(o.lowest >= 14, `little lost (lowest ${o.lowest}): ${o.hurts.join("; ")}`);
    // By day the unarmed flight (from 6) takes it off its pillar from the zombies at its foot (section 7 of 7y.md).
    assert.ok(o.hurts.length <= 2, `hardly a hurt: ${o.hurts.join("; ")}`);
  });

  test("z1y: grass, nothing carried, the walking stand-in, a mob every 12 s for 160 s (zombies, husks, spiders, two skeletons, a parched): into the hole, held until the day", { skip: !wanted("z1y") }, async (t) => {
    const o = await night("grass", [], Z1Y_WAVES, Z1Y_NIGHT_MS, true);
    report(t, "Z1Y", o);
    assert.ok(o.sealedAt !== null, `sealed in a hole: ${o.lines.join(" | ")}`);
    assert.equal(o.deaths, 0, `alive: ${o.hurts.join("; ")}`);
    assert.ok(o.lowest >= 14, `little lost (lowest ${o.lowest}): ${o.hurts.join("; ")}`);
  });

  test("terracotta with nothing carried: no hole, no pillar: the flight, as on the line (measured)", { skip: !wanted("bareterra") }, async (t) => {
    const o = await night("terracotta", [], ZOMBIES);
    report(t, "BARETERRA", o);
    assert.ok(!o.lines.some((l) => /^dig_in: .*(dug \d down by hand|up a pillar of)/.test(l)), `no shelter: ${o.lines.join(" | ")}`);
  });
});

// Round 9l on the server: the desert's bare night (sandPocket.ts, respawnNight.ts judgeEarlyPocket). z9c-s1 and z9f-s6
// (e181d7a, "shot by Skeleton", "shot by Parched"): a desert start with nothing; at night the sand roofed no hole, 7y's
// pillar of the carried sand stood in a parched's sight, and the flights from 10 ran in the open under the parched's arrows.
//
// A field 81 wide in the sky, open to it (barriers round it, no roof), the ground as the deaths' places have it (9l's
// probe): "desert" sand 4 over sandstone 8, "badlands" one red sand over terracotta. Lit to block light 2 or more so that
// nothing spawns on it. The bot bare in its middle (z9f: nothing carried; z9c: 4 sand and red sand); the walking stand-in
// for the model (its goTo across the field, again whenever one ends) on by default, as both runs walked on at night.
// Mobs summoned in waves at 16 to 24 off (as they come in from the dark), husks and parched (the desert's own), zombies,
// a spider; or already at 8 to 10 ("near"). NIGHT_MS of night, then the day (time set) and DAY_MS more.
//  1. "dusk": desert, nothing carried, the night just begun (12,600), the waves from 20 s.
//  2. "night": desert, z9c's 4 sand and red sand, deep night (14,000), the first two mobs at 20 and 22 at the start.
//  3. "near": desert, nothing carried, a husk 9, a zombie 10 and a parched 10 off at the start (the flight first).
//  4. "badlands": one red sand over terracotta, z9c's blocks, dusk, the waves.
//  5. "lead" (measure, not in the default set): the pocket forced (POCKET_LEAD=0 in the environment) with a husk and a
//     zombie at LEAD9L_AT (12 by default) in sight: did they come down the shaft?
// On the line each is the unarmed flight from 10 (and 7y's pillar where blocks are carried and only husks are about).
//
// Run with: npx tsx tools/coordinator/lockrun.ts 1 9l -- npx tsx --test --test-concurrency=1 src/body/desertNight9l.itest.ts
// DESERT9L=dusk,night,near,badlands picks the cases; DESERT9L_MODEL=off for no stand-in. The same file runs on the line
// (the 9l knobs are looked up, not imported).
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

const NAMED = (process.env.DESERT9L ?? "dusk,night,near,badlands").split(",").filter(Boolean);
const wanted = (name: string): boolean => NAMED.includes(name);
const NIGHT_MS = Number(process.env.DESERT9L_NIGHT_MS ?? 180000);
const DAY_MS = Number(process.env.DESERT9L_DAY_MS ?? 40000);
const MODEL = (process.env.DESERT9L_MODEL ?? "on").trim().toLowerCase() !== "off";
const LEAD_AT = Number(process.env.LEAD9L_AT ?? 12);

/** The field's origin (the ground's top at N.y - 1): x and z -FIELD..FIELD. */
const N = { x: 7700, y: 170, z: 8700 };
const FIELD = 40;
const DEPTH = 13;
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

type Ground = "desert" | "badlands";
/** The layers from the top down (the rest to DEPTH: stone). */
const LAYERS: Record<Ground, Array<[string, number]>> = {
  desert: [["sand", 4], ["sandstone", 8]],
  badlands: [["red_sand", 1], ["terracotta", 11]]
};

/** Fills a box in slabs of rows that keep under the game's 32768 a command. */
async function fillRows(y0: number, y1: number, block: string, span = FIELD): Promise<void> {
  const rows = Math.max(1, Math.floor(32000 / ((2 * span + 1) * (y1 - y0 + 1))));
  for (let z0 = -span; z0 <= span; z0 += rows) await fillSite(nat(-span, y0, z0), nat(span, y1, Math.min(span, z0 + rows - 1)), block);
}

async function field(ground: Ground): Promise<void> {
  const F = FIELD + 1;
  const a = nat(-F, -DEPTH - 1, -F);
  const b = nat(F, 8, F);
  await h.run(`forceload add ${a.x} ${a.z} ${b.x} ${b.z}`);
  await h.run(`kill @e[type=!minecraft:player,x=${a.x},y=${a.y},z=${a.z},dx=${b.x - a.x},dy=${b.y - a.y},dz=${b.z - a.z}]`).catch(() => undefined);
  await fillRows(-DEPTH - 1, 8, "minecraft:air", F);
  await fillRows(-DEPTH - 1, -DEPTH - 1, "minecraft:stone", F);
  let top = -1;
  for (const [block, n] of LAYERS[ground]) {
    await fillRows(top - n + 1, top, `minecraft:${block}`);
    top -= n;
  }
  if (top >= -DEPTH) await fillRows(-DEPTH, top, "minecraft:stone");
  for (const [lo, hi] of [
    [nat(-F, -DEPTH, -F), nat(-F, 6, F)],
    [nat(F, -DEPTH, -F), nat(F, 6, F)],
    [nat(-F, -DEPTH, -F), nat(F, 6, -F)],
    [nat(-F, -DEPTH, F), nat(F, 6, F)]
  ]) await fillSite(lo, hi, "minecraft:barrier");
  for (let x = -FIELD; x <= FIELD; x += 5) for (let z = -FIELD; z <= FIELD; z += 5) {
    const p = nat(x, 2, z);
    await h.run(`setblock ${p.x} ${p.y} ${p.z} minecraft:light[level=8]`);
  }
}

async function fieldSeen(ground: Ground): Promise<void> {
  const [top] = LAYERS[ground][0];
  const second = LAYERS[ground][1][0];
  await eventually(() => h.nameAt(nat(0, -1, 0)) === top && h.nameAt(nat(30, -1, -30)) === top && h.nameAt(nat(0, -6, 0)) === second, "the field at the client", 15000);
}

async function clearField(): Promise<void> {
  const F = FIELD + 1;
  const a = nat(-F, -DEPTH - 1, -F);
  const b = nat(F, 8, F);
  await h.run(`kill @e[type=!minecraft:player,x=${a.x},y=${a.y},z=${a.z},dx=${b.x - a.x},dy=${b.y - a.y},dz=${b.z - a.z}]`).catch(() => undefined);
  await fillRows(-DEPTH - 1, 8, "minecraft:air", F).catch(() => undefined);
  await h.run(`forceload remove ${a.x} ${a.z} ${b.x} ${b.z}`).catch(() => undefined);
}

/** Summoned as 7y's test has them: never a baby or a jockey, kept; a skeleton or a parched with no data (else no bow). */
async function summon(name: string, x: number, z: number): Promise<void> {
  const p = nat(x, 0, z);
  const data = name === "spider" ? " {PersistenceRequired:1b}" : name === "skeleton" || name === "parched" ? "" : " {IsBaby:0b,PersistenceRequired:1b}";
  await summonArmed(h.run, `summon minecraft:${name} ${p.x + 0.5} ${p.y} ${p.z + 0.5}${data}`);
}

type Wave = { at: number; name: string; d: number; deg: number };
const pos = (w: Wave): [number, number] => [Math.round(Math.cos((w.deg * Math.PI) / 180) * w.d), Math.round(Math.sin((w.deg * Math.PI) / 180) * w.d)];
/** The desert's night in short: husks and parched mostly, a zombie, a spider, coming in at 16 to 24 from all round. */
const WAVES: Wave[] = [
  { at: 20000, name: "husk", d: 20, deg: 0 },
  { at: 20000, name: "parched", d: 22, deg: 100 },
  { at: 40000, name: "zombie", d: 18, deg: 200 },
  { at: 40000, name: "husk", d: 24, deg: 280 },
  { at: 55000, name: "spider", d: 18, deg: 45 },
  { at: 70000, name: "parched", d: 20, deg: 160 },
  { at: 70000, name: "husk", d: 16, deg: 320 },
  { at: 100000, name: "zombie", d: 16, deg: 80 },
  { at: 100000, name: "parched", d: 20, deg: 240 },
  { at: 125000, name: "husk", d: 18, deg: 130 }
];
const NIGHT_START: Wave[] = [{ at: 0, name: "husk", d: 20, deg: 30 }, { at: 0, name: "parched", d: 22, deg: 210 }, ...WAVES];
const NEAR: Wave[] = [{ at: 0, name: "husk", d: 9, deg: 0 }, { at: 0, name: "zombie", d: 10, deg: 120 }, { at: 0, name: "parched", d: 10, deg: 240 }, ...WAVES];

interface Outcome {
  deaths: number;
  lowest: number;
  /** The lowest health in the night only (the round's scope; the day's husks and parched do not burn). */
  lowestNight: number;
  endHealth: number;
  hurts: string[];
  started: string[];
  lines: string[];
  sealedAt: number | null;
  sealedMs: number;
  height: number;
  end: string;
  programs: string[];
  /** Every half second: the time, the feet under the ground, the nearest walkers (name, distance, height over the ground). */
  track: string[];
}

async function night(ground: Ground, carried: Array<[string, number]>, waves: Wave[], opts: { time: number; nightMs?: number; walking?: boolean } = { time: 12600 }): Promise<Outcome> {
  const bot = arena.bot;
  const nightMs = opts.nightMs ?? NIGHT_MS;
  await field(ground);
  for (const [item, n] of carried) await h.give(item, n);
  await arena.cmd("weather clear");
  const start = nat(0, 0, 0);
  // Twice at most: the first case after the field is built sometimes has the client miss the landing (fix-ab-1's dusk).
  for (let attempt = 0; ; attempt++) {
    await h.run(`tp ${bot.username} ${start.x + 0.5} ${start.y} ${start.z + 0.5} 0 0`);
    try {
      await eventually(() => Math.abs(bot.entity.position.x - (start.x + 0.5)) < 0.3 && Math.abs(bot.entity.position.y - start.y) < 0.1 && bot.entity.onGround, "the bot on the field", 15000);
      break;
    } catch (error) {
      if (attempt >= 1) throw error;
    }
  }
  await fieldSeen(ground);
  await arena.cmd(`time set ${opts.time}`);
  await eventually(() => Math.abs(bot.time.timeOfDay - opts.time) < 200, "the time at the client", 5000);
  forgetCaution(bot);
  (respawnNight as unknown as { forgetShelters?: (b: object) => void }).forgetShelters?.(bot);
  const reflexes = arena.body.reflexes as unknown as { digInQuietUntil?: number; earlyPocketAt?: number };
  reflexes.digInQuietUntil = 0;
  reflexes.earlyPocketAt = 0;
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
  let lowestNight = 20;
  let sealedAt: number | null = null;
  let sealedMs = 0;
  let lastTick = Date.now();
  let nextTrack = 0;
  const track: string[] = [];
  const pending = [...waves].sort((a, b) => a.at - b.at);
  arena.body.reflexes.start();
  let modelOn = opts.walking ?? MODEL;
  const programs: string[] = [];
  const model = (async () => {
    const corners: Array<[number, number]> = [[30, -30], [-30, -30], [-30, 30], [30, 30]];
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
        const [x, z] = pos(w);
        await summon(w.name, x, z);
      }
      if (!daySet && now >= nightMs) {
        await arena.cmd("time set 1000");
        daySet = true;
      }
      if (bot.health > 0) lowest = Math.min(lowest, bot.health);
      if (bot.health > 0 && now < nightMs) lowestNight = Math.min(lowestNight, bot.health);
      const sealed = bot.entity && sealedIn(bot);
      if (sealed && sealedAt === null) sealedAt = now;
      if (sealed) sealedMs += Date.now() - lastTick;
      lastTick = Date.now();
      if (now >= nextTrack && bot.entity) {
        nextTrack = now + 500;
        const walkers = Object.values(bot.entities)
          .filter((e) => e !== bot.entity && e.position && /^(zombie|husk|parched|skeleton|spider)$/.test(e.name ?? ""))
          .map((e) => ({ name: e.name ?? "", d: Math.hypot(e.position.x - bot.entity.position.x, e.position.z - bot.entity.position.z), y: e.position.y - N.y }))
          .sort((a, b) => a.d - b.d)
          .slice(0, 2);
        track.push(`${r1(now / 1000)}: ${r1(bot.entity.position.y - N.y)} ${walkers.map((w) => `${w.name} ${r1(w.d)}@${r1(w.y)}`).join(" ")}`);
      }
      await sleep(250);
    }
  } finally {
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
  return { deaths, lowest: r1(lowest), lowestNight: r1(lowestNight), endHealth: r1(bot.health), hurts, started, lines, sealedAt, sealedMs, height, end: `at (${r1(p.x - N.x)}, ${height}, ${r1(p.z - N.z)}) of the field`, programs, track };
}

function report(t: { diagnostic(s: string): void }, kind: string, o: Outcome): void {
  t.diagnostic(`${kind}: deaths ${o.deaths}, lowest ${o.lowest} (at night ${o.lowestNight}), health at the end ${o.endHealth}, sealed ${o.sealedAt === null ? "never" : `at ${r1(o.sealedAt / 1000)} s, ${r1(o.sealedMs / 1000)} s in all`}, ${o.end}; ${o.hurts.length} hurts; ${o.started.length} reactions`);
  t.diagnostic(`${kind} started (${o.started.length}): ${o.started.map((s) => s.slice(0, 200)).join(" | ")}`);
  t.diagnostic(`${kind} lines: ${o.lines.map((l) => l.slice(0, 900)).join(" | ")}`);
  t.diagnostic(`${kind} hurts: ${o.hurts.join("; ")}`);
  if (o.programs.length) t.diagnostic(`${kind} programs (${o.programs.length}): ${o.programs.slice(0, 30).join(" | ")}`);
  t.diagnostic(`${kind} track (s: feet under the ground, nearest walkers distance@height): ${o.track.slice(0, 60).join(" | ")}`);
}

before(async () => {
  arena = await openArena("DesertNightBot");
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

/** z9c-s1's blocks through its night: 1 sand and 3 red sand. */
const Z9C: Array<[string, number]> = [["sand", 1], ["red_sand", 3]];
const POCKETED = /^dig_in: .*a pocket under the (sandstone|terracotta) instead: down \d+ at .*sealed in \d+ s/;

describe("the desert's bare night (9l, z9c-s1, z9f-s6)", () => {
  test("dusk: desert, nothing carried, the waves from 20 s at 16 to 24: a pocket under the sandstone before they come, held until the day, out at the day", { skip: !wanted("dusk") }, async (t) => {
    const o = await night("desert", [], WAVES, { time: 12600 });
    report(t, "DUSK", o);
    assert.ok(o.lines.some((l) => POCKETED.test(l)), `a pocket: ${o.lines.join(" | ")}`);
    assert.ok(o.sealedAt !== null && o.sealedAt < 45000, `sealed within 45 s (${o.sealedAt})`);
    assert.equal(o.deaths, 0, `alive: ${o.hurts.join("; ")}`);
    assert.ok(o.lowestNight >= 16, `little lost at night (lowest ${o.lowestNight}): ${o.hurts.join("; ")}`);
    assert.ok(o.lines.some((l) => /out at the day: the way in dug open, up the shaft \d+/.test(l)), `out at the day: ${o.lines.join(" | ")}`);
  });

  test("night: desert, z9c's sand carried, two mobs at 20 and 22 at the start and the waves: the pocket, held, out at the day", { skip: !wanted("night") }, async (t) => {
    const o = await night("desert", Z9C, NIGHT_START, { time: 14000 });
    report(t, "NIGHT", o);
    assert.ok(o.lines.some((l) => POCKETED.test(l)), `a pocket: ${o.lines.join(" | ")}`);
    assert.equal(o.deaths, 0, `alive: ${o.hurts.join("; ")}`);
    assert.ok(o.lowestNight >= 14, `little lost at night (lowest ${o.lowestNight}): ${o.hurts.join("; ")}`);
  });

  test("near: desert, nothing carried, a husk 9, a zombie 10 and a parched 10 off at the start: the flight first, the pocket at the first gap (measured)", { skip: !wanted("near") }, async (t) => {
    const o = await night("desert", [], NEAR, { time: 14000 });
    report(t, "NEAR", o);
    assert.equal(o.deaths, 0, `alive: ${o.hurts.join("; ")}`);
  });

  test("badlands: one red sand over terracotta, z9c's blocks, dusk, the waves: a pocket under the terracotta", { skip: !wanted("badlands") }, async (t) => {
    const o = await night("badlands", Z9C, WAVES, { time: 12600 });
    report(t, "BADLANDS", o);
    assert.ok(o.lines.some((l) => POCKETED.test(l)), `a pocket: ${o.lines.join(" | ")}`);
    assert.equal(o.deaths, 0, `alive: ${o.hurts.join("; ")}`);
    assert.ok(o.lowestNight >= 14, `little lost at night (lowest ${o.lowestNight}): ${o.hurts.join("; ")}`);
  });

  test("lead (measure): the pocket begun with a husk and a zombie in sight at LEAD9L_AT: do they come down the shaft?", { skip: !wanted("lead") }, async (t) => {
    const at = LEAD_AT;
    const o = await night("desert", [], [{ at: 0, name: "husk", d: at, deg: 0 }, { at: 0, name: "zombie", d: at, deg: 180 }], { time: 14000, nightMs: 60000, walking: false });
    report(t, `LEAD${at}`, o);
  });
});

// Round 5w, item 1: the vanilla facts a blaze cage stands on, measured on the server (1.21.11) before
// anything is built on them. A blaze spawner set as the fortress arena sets its spawners (blaze
// SpawnData, every other value the game's default) with only its delays shortened, in a walled Nether
// site of glass and barriers (no natural spawn on either), the test bot in creative (it counts as a
// player in range; blazes leave it alone). Each spawn is read from the client's entitySpawn (the spawn
// position, exactly as the server put it) and counted on the server (execute if entity); blazes are
// killed as they come unless a measure lets them gather.
// chk3 (docs/phases/chk3.md): the watch counted every blaze that came into the client's view as a spawn, and blazes that are
// no spawn of this spawner came into it (the setup's fault, not the game's: a spawner's spawn lies within its range of 4,
// SpawnRange as the first test reads it, and a spawned mob never has NoAI). Seen in the coordinator's runs of 2026-12-09:
//   - the world's own blazes at the edge of the client's tracking range (a blaze is tracked 128 blocks off): 7f651a3b's cage
//     measure counted one 126 off along z and 5 below, f86069d7's room measure one 127 off along z and 5 below; both measures
//     have room for a stray one, so both green;
//   - main's volume measure one at exactly (7, 0) across, its own level: the cell the nearby cap measure (the last of this file)
//     moves its six NoAI blazes to (X + 7.5, Y, Z + 0.5), on test server 8, where 7f651a3b's run of this file had ended about 65
//     minutes before; red ("a spawn at 7, 0 across"). How: killed by the cleanup, a mob dies for 20 ticks, and one saved with
//     its chunk while it dies comes back into view with the chunk, NoAI and health 0 (spawnerLeftChk3.itest: the chunks let go at
//     once after the kill, all six came back in 6 of 6 reps; let go 3 s after it, none in 6).
// So the watch leaves out a blaze that appears beyond the site's barriers (insideTheSite) and one whose metadata says NoAI
// (heldBlaze), each said in a line ("FACTS not the spawner's"); and the cleanup waits until what it killed is gone before the
// site's chunks are let go (DEATH_MS); the start waits as long after laying the site (what came back dying dies out) and kills
// what lives in it. SPAWNER_FACTS_ARM=line: the watch and the cleanup of before, for the measure.
// Needs a running server, under the server's lock.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;

/** The site: the spawner at (X, Y, Z) in the Nether, a box of air HALF across and from Y-8 to Y+8, barriers round it. */
const X = 1200;
const Y = 60;
const Z = 1200;
const HALF = 12;
/** The spawner as the arena sets it (ground.ts setSpawners), the delays short: a batch every 1 to 2 s instead of 10 to 40. */
const FAST = `{SpawnData:{entity:{id:"minecraft:blaze"}},Delay:0s,MinSpawnDelay:20s,MaxSpawnDelay:40s}`;

const nether = (command: string): Promise<string> => inDim("the_nether", command);
const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): string => `x=${x0},y=${y0},z=${z0},dx=${x1 - x0},dy=${y1 - y0},dz=${z1 - z0}`;
/** The whole site's blazes (and anything else the game put there). */
const SITE = box(X - HALF, Y - 8, Z - HALF, X + HALF + 1, Y + 9, Z + HALF + 1);
/** chk3: "line" (the watch and the cleanup of before) or "fix". */
const FACTS_ARM = (process.env.SPAWNER_FACTS_ARM ?? "fix").trim().toLowerCase() === "line" ? "line" : "fix";
/** chk3: a mob killed dies for 20 ticks; this long after a kill nothing of it is left to be saved with its chunk (a slow server's ticks too). */
const DEATH_MS = 3000;
/** chk3: the mob's flags in its metadata (1.21: index 15, bit 1 NoAI; the blaze's own flags follow at 16, shield.ts BLAZE_FLAGS). */
const MOB_FLAGS = 15;

/** chk3: whether a blaze appeared inside the site's barriers (relative to the spawner's centre, as Spawn): a spawn of its spawner can be nowhere else. */
function insideTheSite(p: { dx: number; dy: number; dz: number }): boolean {
  return Math.abs(p.dx) <= HALF + 0.5 && Math.abs(p.dz) <= HALF + 0.5 && p.dy >= -8 && p.dy <= 9;
}

/** chk3: a blaze with NoAI (the nearby cap measure's held ones): never a spawner's. */
function heldBlaze(e: Entity): boolean {
  const flags = (e as unknown as { metadata?: unknown[] }).metadata?.[MOB_FLAGS];
  return typeof flags === "number" && (flags & 1) === 1;
}

function count(out: string): number {
  const m = /count:\s*(\d+)/i.exec(out);
  if (m) return Number(m[1]);
  return /passed/i.test(out) ? 1 : 0;
}

async function blazesIn(selector: string): Promise<number> {
  return count(await nether(`execute if entity @e[type=minecraft:blaze,${selector}]`));
}

async function killBlazes(): Promise<void> {
  await nether(`kill @e[type=!minecraft:player,${SITE}]`);
}

/** The site rebuilt: barriers round, air inside, nothing living in it. */
async function site(): Promise<void> {
  await nether(`forceload add ${X - HALF - 1} ${Z - HALF - 1} ${X + HALF + 1} ${Z + HALF + 1}`);
  await fillIn("the_nether", { x: X - HALF - 1, y: Y - 9, z: Z - HALF - 1 }, { x: X + HALF + 1, y: Y + 9, z: Z + HALF + 1 }, "minecraft:barrier");
  await fillIn("the_nether", { x: X - HALF, y: Y - 8, z: Z - HALF }, { x: X + HALF, y: Y + 8, z: Z + HALF }, "minecraft:air");
  await killBlazes();
}

/** The bot in creative on a glass block with its feet at `feet`. */
async function standAt(feet: { x: number; y: number; z: number }): Promise<void> {
  const bot = arena.bot;
  await nether(`setblock ${Math.floor(feet.x)} ${feet.y - 1} ${Math.floor(feet.z)} minecraft:glass`);
  await arena.cmd("gamemode creative {bot}");
  await nether(`tp ${bot.username} ${feet.x} ${feet.y} ${feet.z}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.distanceTo({ x: feet.x, y: feet.y, z: feet.z } as never) < 0.6 && bot.entity.onGround, "the bot at its place", 20000);
}

async function setSpawner(nbt = FAST): Promise<void> {
  await nether(`setblock ${X} ${Y} ${Z} minecraft:air`);
  await nether(`setblock ${X} ${Y} ${Z} minecraft:spawner${nbt}`);
}

interface Spawn {
  dx: number;
  dy: number;
  dz: number;
  t: number;
}

/**
 * The blazes that appear for `ms` (or until `enough`), each with its spawn position relative to the
 * spawner's centre (x - (X + 0.5), y - Y, z - (Z + 0.5)); killed every 200 ms unless `gather`.
 */
async function watchSpawns(ms: number, options: { gather?: boolean; enough?: number } = {}): Promise<Spawn[]> {
  const bot = arena.bot;
  const spawns: Spawn[] = [];
  const t0 = Date.now();
  const seen = new Set<number>();
  // chk3: each spawn's entity, for its NoAI flag (its metadata comes in the packet after the spawn's).
  const entities = new Map<Spawn, Entity>();
  const counted = (): number => spawns.filter((p) => !heldBlaze(entities.get(p)!)).length;
  const onSpawn = (e: Entity): void => {
    if (e.name !== "blaze" || seen.has(e.id)) return;
    seen.add(e.id);
    const spawn = { dx: e.position.x - (X + 0.5), dy: e.position.y - Y, dz: e.position.z - (Z + 0.5), t: Date.now() - t0 };
    if (FACTS_ARM === "fix" && !insideTheSite(spawn)) {
      console.log(`FACTS not the spawner's: a blaze came into view at ${r2(spawn.dx)}, ${r2(spawn.dy)}, ${r2(spawn.dz)}, beyond the site's barriers`);
      return;
    }
    spawns.push(spawn);
    entities.set(spawn, e);
  };
  bot.on("entitySpawn", onSpawn);
  try {
    while (Date.now() - t0 < ms && (FACTS_ARM === "fix" ? counted() : spawns.length) < (options.enough ?? Infinity)) {
      await sleep(200);
      if (!options.gather) await killBlazes();
    }
  } finally {
    bot.removeListener("entitySpawn", onSpawn);
  }
  if (FACTS_ARM === "line") return spawns;
  for (const p of spawns.filter((q) => heldBlaze(entities.get(q)!))) console.log(`FACTS not the spawner's: a blaze with NoAI came into view at ${r2(p.dx)}, ${r2(p.dy)}, ${r2(p.dz)} (${r2(p.t / 1000)} s in)`);
  return spawns.filter((p) => !heldBlaze(entities.get(p)!));
}

const r2 = (n: number): number => Math.round(n * 100) / 100;

function shape(spawns: Spawn[]): Record<string, unknown> {
  const byY: Record<string, number> = {};
  for (const s of spawns) byY[String(r2(s.dy))] = (byY[String(r2(s.dy))] ?? 0) + 1;
  const xs = spawns.map((s) => s.dx);
  const zs = spawns.map((s) => s.dz);
  return { n: spawns.length, dx: [r2(Math.min(...xs)), r2(Math.max(...xs))], dz: [r2(Math.min(...zs)), r2(Math.max(...zs))], dyCounts: byY, lastAt: spawns.length ? spawns[spawns.length - 1].t : null };
}

before(async () => {
  arena = await openArena("SpawnerFactsBot");
  useArena(arena);
  await site();
  // chk3: what came back dying with the site's chunks died out, and what lives in the site killed, before the first measure.
  if (FACTS_ARM === "fix") {
    await sleep(DEATH_MS);
    await killBlazes();
  }
});

after(async () => {
  await killBlazes().catch(() => undefined);
  // chk3: what was killed gone before the chunks are let go.
  if (FACTS_ARM === "fix") await sleep(DEATH_MS);
  await nether(`setblock ${X} ${Y} ${Z} minecraft:air`).catch(() => undefined);
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await nether(`forceload remove ${X - HALF - 1} ${Z - HALF - 1} ${X + HALF + 1} ${Z + HALF + 1}`).catch(() => undefined);
  await arena?.close();
});

describe("the blaze spawner, measured (5w item 1)", () => {
  test("its values as the arena sets it: the game's defaults (range 4, player range 16, 6 nearby, 4 a batch, 200 to 800 ticks)", async () => {
    await site();
    await nether(`setblock ${X} ${Y} ${Z} minecraft:air`);
    await nether(`setblock ${X} ${Y} ${Z} minecraft:spawner{SpawnData:{entity:{id:"minecraft:blaze"}}}`);
    const out = await nether(`data get block ${X} ${Y} ${Z}`);
    const num = (key: string): number | null => {
      const m = new RegExp(`${key}: (-?\\d+)s?`).exec(out);
      return m ? Number(m[1]) : null;
    };
    const facts = { SpawnRange: num("SpawnRange"), RequiredPlayerRange: num("RequiredPlayerRange"), MaxNearbyEntities: num("MaxNearbyEntities"), SpawnCount: num("SpawnCount"), MinSpawnDelay: num("MinSpawnDelay"), MaxSpawnDelay: num("MaxSpawnDelay"), Delay: num("Delay") };
    console.log(`FACTS defaults ${JSON.stringify(facts)} (${out.slice(0, 300)})`);
    assert.equal(facts.SpawnRange, 4);
    assert.equal(facts.RequiredPlayerRange, 16);
    assert.equal(facts.MaxNearbyEntities, 6);
    assert.equal(facts.SpawnCount, 4);
  });

  test("the spawn volume in open air: within 4 of the spawner's centre across, its own level and one below and above", async () => {
    await site();
    await setSpawner();
    await standAt({ x: X + 8.5, y: Y, z: Z + 0.5 });
    const spawns = await watchSpawns(90000, { enough: 120 });
    const s = shape(spawns);
    console.log(`FACTS volume ${JSON.stringify(s)}`);
    assert.ok(spawns.length >= 60, `only ${spawns.length} spawns`);
    for (const p of spawns) {
      assert.ok(Math.abs(p.dx) < 4 && Math.abs(p.dz) < 4, `a spawn at ${r2(p.dx)}, ${r2(p.dz)} across`);
      assert.ok([-1, 0, 1].includes(Math.round(p.dy * 1000) / 1000), `a spawn at ${p.dy} up`);
    }
  });

  test("the player range: spawns with the bot 15.4 from the centre, none at 16.6", async () => {
    await site();
    await setSpawner();
    await standAt({ x: X + 0.5 + 15.4, y: Y, z: Z + 0.5 });
    const near = await watchSpawns(15000);
    await killBlazes();
    await standAt({ x: X + 0.5 + 16.6, y: Y, z: Z + 0.5 });
    await killBlazes();
    const far = await watchSpawns(15000);
    console.log(`FACTS range at 15.4: ${near.length} spawns in 15 s; at 16.6: ${far.length}`);
    assert.ok(near.length > 0, "none at 15.4");
    assert.equal(far.length, 0, "spawns at 16.6");
  });

  test("the light: blazes spawn in the dark and with every spawn cell at block light 11, none at 12 or 15 (a spawner's block light limit)", async () => {
    await site();
    await setSpawner();
    await standAt({ x: X + 8.5, y: Y, z: Z + 0.5 });
    const dark = await watchSpawns(15000);
    const at: Record<number, number> = {};
    for (const level of [7, 8, 11, 12, 15]) {
      await fillIn("the_nether", { x: X - 4, y: Y - 1, z: Z - 4 }, { x: X + 4, y: Y + 2, z: Z + 4 }, `minecraft:light[level=${level}] replace minecraft:air`);
      await killBlazes();
      await sleep(1000);
      at[level] = (await watchSpawns(15000)).length;
      await fillIn("the_nether", { x: X - 4, y: Y - 1, z: Z - 4 }, { x: X + 4, y: Y + 2, z: Z + 4 }, "minecraft:air replace minecraft:light");
    }
    console.log(`FACTS light: dark ${dark.length} spawns in 15 s; every spawn cell at block light 7: ${at[7]}, 8: ${at[8]}, 11: ${at[11]}, 12: ${at[12]}, 15: ${at[15]}`);
    assert.ok(dark.length > 0 && at[7] > 0 && at[8] > 0 && at[11] > 0, JSON.stringify({ dark: dark.length, ...at }));
    assert.equal(at[12], 0);
    assert.equal(at[15], 0);
  });

  /**
   * The cage as planned: the spawner on a floor (its level - 1), walls 3 out from it on every side up
   * to its level + 2, a roof at its level + 3: inside 5 by 5 by 3 round the spawner. `roof` lowers the roof.
   */
  async function cage(roof: number): Promise<void> {
    await fillIn("the_nether", { x: X - 3, y: Y - 1, z: Z - 3 }, { x: X + 3, y: Y + roof, z: Z + 3 }, "minecraft:glass");
    await fillIn("the_nether", { x: X - 2, y: Y, z: Z - 2 }, { x: X + 2, y: Y + roof - 1, z: Z + 2 }, "minecraft:air");
    await setSpawner();
  }

  test("inside the planned cage (5 by 5 by 3 inside, the roof 3 above the spawner): blazes spawn, all of them inside, at the spawner's level and one above", async () => {
    await site();
    await cage(3);
    await standAt({ x: X + 1.5, y: Y, z: Z + 1.5 });
    const spawns = await watchSpawns(60000, { enough: 60 });
    const s = shape(spawns);
    const batches = new Set(spawns.map((p) => Math.round(p.t / 300))).size;
    console.log(`FACTS cage(3) ${JSON.stringify(s)}; about ${batches} batches in ${Math.round((spawns[spawns.length - 1]?.t ?? 0) / 1000)} s`);
    assert.ok(spawns.length >= 20, `only ${spawns.length} spawns in the cage`);
    // 5y: now and then one beyond the walls even with room inside (part 1 of 5w: 1 of 25 there, 3.9 off; server 5 on 5y's
    // tree: 1 of 62, at (1.52, -3.91) one below): at most 1 in 20, and beyond the walls (3 out), never in them.
    const out = spawns.filter((p) => Math.abs(p.dx) > 2.2 + 1e-6 || Math.abs(p.dz) > 2.2 + 1e-6);
    assert.ok(out.length <= Math.max(1, Math.floor(spawns.length / 20)), `${out.length} of ${spawns.length} spawns outside the inside: ${out.map((p) => `${r2(p.dx)}, ${r2(p.dz)}`).join("; ")}`);
    for (const p of out) assert.ok(Math.max(Math.abs(p.dx), Math.abs(p.dz)) >= 3.5, `a spawn in the walls: ${r2(p.dx)}, ${r2(p.dz)}`);
    for (const p of spawns.filter((q) => !out.includes(q))) assert.ok([0, 1].includes(Math.round(p.dy)), `a spawn at ${p.dy} up`);
  });

  test("the room a blaze needs: with the roof 2 above the spawner only spawns at its level (1.8 high), with the roof 1 above none", async () => {
    await site();
    await cage(2);
    // Outside the low cage (a player stands in neither), 6 from the spawner.
    await standAt({ x: X + 6.5, y: Y, z: Z + 0.5 });
    const two = await watchSpawns(30000);
    await killBlazes();
    await cage(1);
    const one = await watchSpawns(20000);
    // With no room inside the spawner tries again every tick, and now and then one lands beyond the cage (3.8 or more off).
    const inside = (p: Spawn): boolean => Math.abs(p.dx) <= 2.2 + 1e-6 && Math.abs(p.dz) <= 2.2 + 1e-6;
    console.log(`FACTS room: roof 2 above ${JSON.stringify(shape(two))}; roof 1 above ${one.filter(inside).length} inside, ${one.length - one.filter(inside).length} beyond the cage (${one.map((p) => `${r2(p.dx)},${r2(p.dy)},${r2(p.dz)}`).join(" ")})`);
    assert.ok(two.length > 0, "none under a roof 2 above");
    const beyond = (p: Spawn): boolean => Math.abs(p.dx) >= 3.8 - 1e-6 || Math.abs(p.dz) >= 3.8 - 1e-6;
    assert.ok(two.every((p) => (Math.round(p.dy) === 0 && inside(p)) || beyond(p)), "a spawn above the spawner's level inside, or between the walls, under a roof 2 above");
    assert.equal(one.filter(inside).length, 0);
    assert.ok(one.every(beyond), "a spawn neither inside nor beyond the wall");
  });

  test("the spawn rate in the closed cage by its clear height (the owner's: the roof as high as about 4): 2, 3, 4 and 5 blocks clear, 60 s each", async () => {
    const rates: Record<number, Record<string, unknown>> = {};
    for (const clear of [2, 3, 4, 5]) {
      await site();
      await cage(clear);
      await standAt({ x: X + 1.5, y: Y, z: Z + 1.5 });
      await killBlazes();
      const spawns = await watchSpawns(60000);
      const inside = spawns.filter((p) => Math.abs(p.dx) <= 2.2 + 1e-6 && Math.abs(p.dz) <= 2.2 + 1e-6);
      const byY: Record<string, number> = {};
      for (const p of inside) byY[String(Math.round(p.dy))] = (byY[String(Math.round(p.dy))] ?? 0) + 1;
      // A batch: the spawns within 0.3 s of one another.
      let batches = 0;
      let lastT = -1000;
      for (const p of inside) {
        if (p.t - lastT > 300) batches++;
        lastT = p.t;
      }
      rates[clear] = { inside: inside.length, beyond: spawns.length - inside.length, batches, perBatch: batches ? Math.round((inside.length / batches) * 100) / 100 : 0, byY };
    }
    console.log(`FACTS rate by clear height (60 s each, delays 20 to 40 ticks): ${JSON.stringify(rates)}`);
    assert.ok(Number(rates[3].inside) > Number(rates[2].inside), JSON.stringify(rates));
  });

  test("the nearby cap: in the cage at most 6 gather; 6 held just outside its wall (within 4 of the spawner) stop it; moved 6 out, it spawns again", async () => {
    await site();
    await cage(3);
    await standAt({ x: X + 1.5, y: Y, z: Z + 1.5 });
    await watchSpawns(40000, { gather: true });
    const inside = await blazesIn(box(X - 2, Y, Z - 2, X + 3, Y + 3, Z + 3));
    await sleep(8000);
    const after8 = await blazesIn(box(X - 2, Y, Z - 2, X + 3, Y + 3, Z + 3));
    await killBlazes();
    // Six held outside the cage's east wall, 4.5 east of the spawner's middle: inside the box the cap counts (4 round the spawner block).
    for (let i = 0; i < 6; i++) await nether(`summon minecraft:blaze ${X + 4.5} ${Y + (i % 3) - 1 + 0.01} ${Z - 1.5 + Math.floor(i / 3) * 3} {NoAI:1b,PersistenceRequired:1b,Tags:["held"]}`);
    await eventually(() => Object.values(arena.bot.entities).filter((e) => e.name === "blaze").length >= 6, "the six held", 8000);
    // chk3: the watch's NoAI test (heldBlaze) tells the six held from spawns.
    if (FACTS_ARM === "fix") await eventually(() => Object.values(arena.bot.entities).filter((e) => e.name === "blaze" && heldBlaze(e)).length >= 6, "the six held read as held (NoAI)", 4000);
    const heldOutside = await watchSpawns(20000, { gather: true });
    // The six moved 7 east (outside the counted box): spawns again.
    await nether(`tp @e[type=minecraft:blaze,tag=held] ${X + 7.5} ${Y} ${Z + 0.5}`);
    const moved = await watchSpawns(20000, { gather: true });
    const movedInside = await blazesIn(box(X - 2, Y, Z - 2, X + 3, Y + 3, Z + 3));
    console.log(`FACTS cap: in the cage after 40 s ${inside}, 8 s later ${after8}; with 6 held 4.5 off outside its wall ${heldOutside.length} spawns in 20 s; moved 7 off, ${moved.length} spawns in 20 s (${movedInside} inside)`);
    await killBlazes();
    assert.equal(inside, 6);
    assert.equal(after8, 6);
    assert.equal(heldOutside.length, 0);
    assert.ok(moved.length > 0);
  });
});

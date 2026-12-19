// Server test of 6e, item 3: the flight at a respawn. The coordinator's n0-bare-by-portal on 6a
// (rev6a R362, server 4, 55.6 to 58.0 min) died 15 times in 2.5 minutes at its spawn at night: a
// zombie and a skeleton by the spawn, and each time the flee reflex ("no weapon and 2 hostiles") took
// the bot 3 blocks to (5820.7, 61, -1469.3), into the lake two deep beside the zombie, where it stood
// until it died. The place as the run left it (server 4's region file after the run, the fixture
// n0spawn-run; no RCON to server 4) laid in place; the bot bare, the night, the zombie and the
// skeleton where the run's hurt rows had them, the reflexes on; a death, and the respawn at the spawn
// among them, as the run's. RESPAWN_REPS (default 3) sets how often.
import assert from "node:assert/strict";
import { after, before, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { noteSpawnPointSet, setSpawnPoint } from "./spawnCell";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";
import { armed, summonArmed } from "./testing/spawnHand";

const REPS = Number(process.env.RESPAWN_REPS ?? 3);
/** How long the bot is watched after the respawn. */
const WATCH_MS = Number(process.env.RESPAWN_WATCH_MS ?? 30000);
const SPAWN: Vec3Like = { x: 5817, y: 63, z: -1472 };
const ZOMBIE: Vec3Like = { x: 5819.6, y: 62, z: -1469.4 };
const SKELETON: Vec3Like = { x: 5820.5, y: 61, z: -1470.5 };
const BOX = { x0: 5795, z0: -1495, x1: 5840, z1: -1445 };

let arena: Arena;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("RespawnFlightBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  setSpawnPoint(arena?.bot ?? {}, null);
  await ow(`kill @e[type=!minecraft:player,x=${BOX.x0},y=40,z=${BOX.z0},dx=${BOX.x1 - BOX.x0},dy=60,dz=${BOX.z1 - BOX.z0}]`).catch(() => undefined);
  await unloadSite(ow, readSite("n0spawn-run")).catch(() => undefined);
  await arena?.cmd("time set day").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

interface Outcome {
  deaths: number;
  /** Seconds the feet were in water. */
  wet: number;
  /** The bot's distance from the zombie at the end (or at the death). */
  fromZombie: number;
  at: string;
  path: string[];
  hurts: string[];
  reflexes: string[];
}

async function oneRespawn(extra: string[] = []): Promise<Outcome> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "alive", 20000);
  // The bot there first, its view loading (and on a server that never had them, generating) the box's
  // chunks off the main thread: a forceload of chunks never generated generates them on it, and the
  // watchdog stopped server 3 after 60 s so (6e's first run of this file).
  await arena.cmd("effect give {bot} minecraft:resistance 60 4 true");
  await ow(`tp {bot} ${SPAWN.x + 0.5} ${SPAWN.y + 20} ${SPAWN.z + 0.5}`);
  await arena.cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await eventually(() => [[-20, -22], [22, -22], [-20, 26], [22, 26]].every(([dx, dz]) => !!bot.blockAt(new Vec3(SPAWN.x + dx, SPAWN.y, SPAWN.z + dz))), "the box's chunks at the client", 120000);
  await laySite(ow, readSite("n0spawn-run"));
  await ow(`kill @e[type=!minecraft:player,x=${BOX.x0},y=40,z=${BOX.z0},dx=${BOX.x1 - BOX.x0},dy=60,dz=${BOX.z1 - BOX.z0}]`);
  await ow(`tp {bot} ${SPAWN.x + 0.5} ${SPAWN.y} ${SPAWN.z + 0.5}`);
  await arena.cmd("effect clear {bot}");
  await eventually(() => Math.hypot(bot.entity.position.x - (SPAWN.x + 0.5), bot.entity.position.z - (SPAWN.z + 0.5)) < 0.6 && !!bot.blockAt(new Vec3(SPAWN.x + 12, SPAWN.y, SPAWN.z + 12)), "the bot at the spawn", 30000);
  // The spawn point as the run's start set it, noted as the body notes it.
  noteSpawnPointSet(bot, await ow(`spawnpoint {bot} ${SPAWN.x} ${SPAWN.y} ${SPAWN.z}`), "the start");
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
  await arena.cmd("time set 18000");
  await ow(`summon minecraft:zombie ${ZOMBIE.x} ${ZOMBIE.y} ${ZOMBIE.z} {PersistenceRequired:1b}`);
  // bows1 (docs/phases/bows1.md): its bow in its hand (a /summon with NBT gives none: it struck at hand before).
  await summonArmed(ow, `summon minecraft:skeleton ${SKELETON.x} ${SKELETON.y} ${SKELETON.z} ${armed("skeleton", "{PersistenceRequired:1b}")}`);
  for (const command of extra) await ow(command);
  await eventually(() => Object.values(bot.entities).some((e) => e.name === "zombie") && Object.values(bot.entities).some((e) => e.name === "skeleton"), "the mobs at the client", 8000);
  arena.body.reflexes.start();
  // The death, and the respawn among them (the run's loop began so).
  const respawned = new Promise<void>((resolve) => bot.once("spawn", () => resolve()));
  await arena.cmd("kill {bot}");
  await respawned;
  await eventually(() => bot.health > 0, "the respawn", 20000);
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  let deaths = 0;
  let wet = 0;
  const path: string[] = [];
  const hurts: string[] = [];
  let last = bot.health;
  const onHealth = (): void => {
    if (bot.health < last) hurts.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${last.toFixed(1)}->${bot.health.toFixed(1)}`);
    last = bot.health;
  };
  const onDeath = (): void => {
    deaths += 1;
    last = 20;
  };
  bot.on("health", onHealth);
  bot.on("death", onDeath);
  const zombie = (): Vec3 | null => Object.values(bot.entities).find((e) => e.name === "zombie")?.position ?? null;
  try {
    while (Date.now() - t0 < WATCH_MS) {
      await sleep(250);
      const p = bot.entity.position;
      const feet = bot.blockAt(p.floored());
      if (feet?.name === "water") wet += 0.25;
      if (path.length < 400 && Math.round((Date.now() - t0) / 250) % 2 === 0) path.push(`${((Date.now() - t0) / 1000).toFixed(1)}:${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`);
    }
  } finally {
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  const p = bot.entity.position;
  const z = zombie();
  const reflexes = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  return { deaths, wet, fromZombie: z ? Math.round(z.distanceTo(p) * 10) / 10 : -1, at: `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`, path, hurts, reflexes };
}

function report(t: TestContext, label: string, o: Outcome): void {
  t.diagnostic(`${label}: ${o.deaths} deaths, ${o.wet} s in water, ${o.fromZombie} from the zombie at the end, at ${o.at}`);
  t.diagnostic(`  hurts: ${o.hurts.join(", ") || "none"}`);
  t.diagnostic(`  reflexes: ${o.reflexes.join(" | ") || "none"}`);
  t.diagnostic(`  path: ${o.path.join(" ")}`);
}

/** The run's 55th minute: the bot had not slept for three nights, and a phantom came (the defend reflex fought one at 55.3 min). */
const PHANTOM = ["summon minecraft:phantom 5809.5 74 -1480.5 {PersistenceRequired:1b}"];

test("bare at the n0 spawn at night with a zombie and a skeleton by it: after the respawn the bot gets away onto dry ground and lives", async (t) => {
  await respawns(t, []);
});

test("the same with a phantom over the lake north-west: the bot gets away onto dry ground and lives", async (t) => {
  await respawns(t, PHANTOM);
});

async function respawns(t: TestContext, extra: string[]): Promise<void> {
  const outcomes: Outcome[] = [];
  for (let rep = 0; rep < REPS; rep++) {
    const o = await oneRespawn(extra);
    report(t, `#${rep + 1}`, o);
    outcomes.push(o);
  }
  t.diagnostic(`${outcomes.filter((o) => o.deaths === 0).length} of ${outcomes.length} alive; deaths ${outcomes.map((o) => o.deaths).join(", ")}`);
  for (const o of outcomes) assert.equal(o.deaths, 0, `died after the respawn: ${o.hurts.join(", ")} | ${o.reflexes.join(" | ")}`);
}

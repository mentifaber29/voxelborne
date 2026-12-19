// Round zone1 on the server (docs/phases/zone1.md): out of an outpost's or a bastion's zone at once.
// ZONE1_CASES names the cases (a comma list):
//   where    on a server of the owner's clara1 run 05 seed (ZONE1_SEED): the world's spawn (a new player's first join) and the
//            nearest pillager outpost (locate, a harness command), printed.
//   look     there: a spectator reader bot (a harness's, not the agent) over the spawn, the outpost's blocks within 160 of it
//            (targets, banners, the tower's dark oak logs and birch planks), each one's sight from a new player's eyes at the
//            spawn, the ground's line from the spawn to the outpost, the trees about.
//   spawn    there (ZONE1_SEED set): a new player's start at the world's spawn (0.5, 72, -4.5), 73 from the outpost's tower
//            (its middle (40, 57); no target piece, its eight banners not used, 17a2): an empty inventory, full health, the
//            morning, natural spawning on (the outpost's pillagers spawn as the game spawns them), vanilla perception. The
//            model's rhythm of a whole run's first minutes (z23a's: its first program at 91 s, mc.collect("*_log", 24,
//            {maxDistance: 40})): ZONE1_IDLE_S (60) standing, then that collect again after each cut (3 s a turn), to
//            ZONE1_REP_S (360) or a death. The place laid back before each rep from what the client saw at the first
//            (ZONE1_PLACE_FILE).
//   site17a  on the tests' seed: 17a's outpost (the fixture 17a-z17b-s2-outpost laid in place, its targets on hay bales), its
//            spawning emulated (the server spawns none there: Place.spawnBox, a pillager every ZONE1_SPAWN_S in the structure's
//            box), the bot started inside the zone 29 to 32 from the tower (a start a rep: east, south, west, north of it), no
//            pillager about; the same rhythm and kit.
// ZONE1_ARMS (default "line,fix", alternating which comes first): "line" zoneLeaveKnobs all off (outpost.ts), "fix" on.
// ZONE1_REPS (default 1) reps an arm. One MEASURE line a rep: when the zone was known (s after the start), its middle and radius,
// the bot's way from it then, the walks out (start, end, words), when the bot was out of every zone (outAt), the seconds in a
// zone, the pillager hits (bolts), the lowest health, a death, the nearest to the tower, the pillagers seen, the logs.
import fs from "node:fs";
import { after, before, test } from "node:test";
import zlib from "node:zlib";
import mineflayer from "mineflayer";
import type { Entity } from "prismarine-entity";
import { DAMAGE_TYPES } from "../eval/hits";
import { loadEvalConfig } from "../eval/config";
import { RconClient } from "../server/rcon";
import { Vec3 } from "vec3";
import { forgetBastions } from "./bastion";
import { biomeAt } from "./biome";
import { forgetCaution } from "./caution";
import { stopNavigation } from "./nav";
import { forgetOutposts, outpostZones, zoneAt as outpostZoneAt, zoneLeaveKnobs } from "./outpost";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { blockInSight, entityInSight } from "./sight";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readClientBox, readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const CASES = (process.env.ZONE1_CASES ?? "where").split(",").map((s) => s.trim()).filter(Boolean);
const r1 = (v: number): number => Math.round(v * 10) / 10;

let rcon: RconClient | null = null;

before(async () => {
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
});

after(async () => {
  rcon?.close();
});

/** A new player's first join: where the server puts it and the world's spawn it is told. */
async function firstJoin(name: string): Promise<{ spawn: { x: number; y: number; z: number }; at: { x: number; y: number; z: number } }> {
  const config = loadEvalConfig();
  const bot = mineflayer.createBot({ host: config.mcHost, port: config.mcPort, username: name, auth: "offline", ...(config.mcVersion !== "auto" ? { version: config.mcVersion } : {}) });
  bot.on("error", () => undefined);
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("no spawn in 60 s")), 60000);
    bot.once("spawn", () => {
      clearTimeout(timer);
      resolve();
    });
  });
  await sleep(3000);
  const sp = (bot as unknown as { spawnPoint?: { x: number; y: number; z: number } }).spawnPoint ?? { x: NaN, y: NaN, z: NaN };
  const p = bot.entity.position;
  const out = { spawn: { x: sp.x, y: sp.y, z: sp.z }, at: { x: r1(p.x), y: r1(p.y), z: r1(p.z) } };
  bot.quit();
  await sleep(1500);
  return out;
}

for (const name of CASES.filter((c) => c === "where" || c === "look")) {
  test(`zone1: ${name}`, { timeout: 600_000 }, async () => {
    if (name === "where") {
      const seen = await firstJoin(`Zone1Look${Date.now() % 100000}`);
      console.log(`MEASURE zone1 where seed ${process.env.ZONE1_SEED ?? "?"} ${JSON.stringify(seen)}`);
      for (const s of ["pillager_outpost", "village_plains", "village_taiga", "village_savanna", "village_desert", "village_snowy"]) {
        const out = await rcon!.send(`execute in minecraft:overworld positioned ${seen.spawn.x} ${seen.spawn.y} ${seen.spawn.z} run locate structure minecraft:${s}`);
        console.log(`MEASURE zone1 where locate ${s}: ${out}`);
      }
      // ZONE1_LOCATE_FROM="x,z;x,z": the nearest outpost from where a pillager was seen far from the first (a harness command).
      for (const at of (process.env.ZONE1_LOCATE_FROM ?? "").split(";").filter(Boolean)) {
        const [lx, lz] = at.split(",").map(Number);
        const out = await rcon!.send(`execute in minecraft:overworld positioned ${lx} 80 ${lz} run locate structure minecraft:pillager_outpost`);
        console.log(`MEASURE zone1 where locate pillager_outpost from (${lx}, ${lz}): ${out}`);
      }
      const day = await rcon!.send("time query daytime");
      const age = await rcon!.send("time query gametime");
      console.log(`MEASURE zone1 where time ${day} / ${age}`);
    } else if (name === "look") {
      await lookCase();
    } else throw new Error(`no case ${name}`);
  });
}

/** The place read by a spectator reader bot (the harness's): the outpost's blocks, their sight from the spawn's eyes. */
async function lookCase(): Promise<void> {
  const config = loadEvalConfig();
  const name = "Zone1Reader";
  const bot = mineflayer.createBot({ host: config.mcHost, port: config.mcPort, username: name, auth: "offline", ...(config.mcVersion !== "auto" ? { version: config.mcVersion } : {}) });
  bot.on("error", () => undefined);
  await new Promise<void>((resolve) => bot.once("spawn", () => resolve()));
  await rcon!.send(`gamemode spectator ${name}`);
  const SPAWN = { x: 0.5, y: 72, z: -4.5 };
  await rcon!.send(`tp ${name} ${SPAWN.x} ${SPAWN.y + 30} ${SPAWN.z}`);
  await sleep(4000);
  await rcon!.send(`tp ${name} 50 110 60`);
  await sleep(8000);
  await rcon!.send(`tp ${name} ${SPAWN.x} ${SPAWN.y + 30} ${SPAWN.z}`);
  await sleep(6000);
  const eyes = [
    { what: "new player", e: new Vec3(SPAWN.x, SPAWN.y + 1.62, SPAWN.z) },
    { what: "world spawn", e: new Vec3(0.5, 72 + 1.62, 0.5) }
  ];
  const find = (names: string[], count = 400): Vec3[] => {
    const ids = names.map((n) => bot.registry.blocksByName[n]?.id).filter((i): i is number => i !== undefined);
    return bot.findBlocks({ point: new Vec3(40, 80, 50), matching: ids, maxDistance: 120, count }) as Vec3[];
  };
  const pumpkins = find(["carved_pumpkin"]).filter((c) => bot.blockAt(c.offset(0, -1, 0))?.name === "hay_block");
  const banners = find(["white_wall_banner", "white_banner"]);
  const chests = find(["chest"]);
  const darkOak = find(["dark_oak_log"], 2000);
  const birch = find(["birch_planks"], 2000);
  const cages = find(["iron_golem_spawn_egg", "dark_oak_fence"], 2000);
  const box = (cs: Vec3[]): string => (cs.length ? `x ${Math.min(...cs.map((c) => c.x))}..${Math.max(...cs.map((c) => c.x))} y ${Math.min(...cs.map((c) => c.y))}..${Math.max(...cs.map((c) => c.y))} z ${Math.min(...cs.map((c) => c.z))}..${Math.max(...cs.map((c) => c.z))}` : "none");
  console.log(`MEASURE zone1 look targets ${pumpkins.length}: ${pumpkins.map((c) => `(${c.x},${c.y},${c.z})`).join(" ")}`);
  console.log(`MEASURE zone1 look banners ${banners.length}: ${banners.map((c) => `(${c.x},${c.y},${c.z})`).join(" ")}`);
  console.log(`MEASURE zone1 look chests ${chests.length}: ${chests.map((c) => `(${c.x},${c.y},${c.z})`).join(" ")}`);
  console.log(`MEASURE zone1 look dark oak logs ${darkOak.length} ${box(darkOak)}; birch planks ${birch.length} ${box(birch)}; dark oak fences ${cages.length} ${box(cages)}`);
  for (const { what, e } of eyes) {
    const seen = (cs: Vec3[]): string => cs.map((c) => `${blockInSight(bot, c, e, 200) ? "SEEN" : "hid"}@${r1(c.distanceTo(e))}`).join(" ");
    console.log(`MEASURE zone1 look from ${what} (${e.x},${e.y},${e.z}): targets ${seen(pumpkins)}; banners ${seen(banners)}`);
  }
  // The ground from the spawn toward the outpost's middle (the tower's logs' mean), every 4 blocks: its top and what stands there.
  const mid = darkOak.length ? { x: darkOak.reduce((n, c) => n + c.x, 0) / darkOak.length, z: darkOak.reduce((n, c) => n + c.z, 0) / darkOak.length } : { x: 48, z: 64 };
  console.log(`MEASURE zone1 look tower middle (${r1(mid.x)}, ${r1(mid.z)}), ${r1(Math.hypot(mid.x - SPAWN.x, mid.z - SPAWN.z))} from the new player; targets' mean ${pumpkins.length ? `(${r1(pumpkins.reduce((n, c) => n + c.x, 0) / pumpkins.length)}, ${r1(pumpkins.reduce((n, c) => n + c.z, 0) / pumpkins.length)})` : "none"}`);
  const line: string[] = [];
  for (let t = 0; t <= Math.hypot(mid.x - SPAWN.x, mid.z - SPAWN.z) + 20; t += 4) {
    const f = t / Math.hypot(mid.x - SPAWN.x, mid.z - SPAWN.z);
    const x = Math.floor(SPAWN.x + (mid.x - SPAWN.x) * f);
    const z = Math.floor(SPAWN.z + (mid.z - SPAWN.z) * f);
    let y = 120;
    for (; y > 40; y--) {
      const b = bot.blockAt(new Vec3(x, y, z));
      if (b && b.name !== "air" && b.name !== "cave_air") break;
    }
    line.push(`${t}:(${x},${y},${z})${bot.blockAt(new Vec3(x, y, z))?.name}`);
  }
  console.log(`MEASURE zone1 look ground line ${line.join(" ")}`);
  // Logs (trees) within 40 of the spawn: how many, and their mean.
  const logs = (bot.findBlocks({ point: new Vec3(SPAWN.x, SPAWN.y, SPAWN.z), matching: (b) => /_log$/.test(b.name), maxDistance: 48, count: 2000 }) as Vec3[]).filter((c) => !darkOak.some((d) => d.equals(c)) || c.distanceTo(new Vec3(mid.x, c.y, mid.z)) > 30);
  const kinds: Record<string, number> = {};
  for (const c of logs) kinds[bot.blockAt(c)!.name] = (kinds[bot.blockAt(c)!.name] ?? 0) + 1;
  console.log(`MEASURE zone1 look logs within 48 of the spawn ${logs.length} ${JSON.stringify(kinds)} ${box(logs)}`);
  // biome1: a block's own `biome` is always empty on 1.21.11 (biome.ts).
  const biome = biomeAt(bot, { x: 0, y: 72, z: -4 });
  console.log(`MEASURE zone1 look biome at the spawn ${biome}`);
  bot.quit();
  await sleep(1500);
}

// ---- the starts inside an outpost's zone (spawn, site17a) ----------------------------------------------------------------

const ARMS = (process.env.ZONE1_ARMS ?? "line,fix").split(",").map((a) => a.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.ZONE1_REPS ?? 1));
const IDLE_S = Number(process.env.ZONE1_IDLE_S ?? 60);
/**
 * ZONE1_VISIT="x,y,z,s": one pillager with a crossbow summoned there s seconds into the rep (natural spawning goes on). The spawn
 * case's visit, "8.5,90,22.5,7.4": spawn-b's line rep 2, a pillager the outpost spawned on the hill 33 off the start, known and in
 * sight at 7.4 s (its first position), 6 bolts, the lowest 14 (one pillager: the line knows no zone).
 */
const VISIT = (process.env.ZONE1_VISIT ?? "").split(",").filter(Boolean).map(Number);
const REP_S = Number(process.env.ZONE1_REP_S ?? 360);
const KNOBS0 = { ...zoneLeaveKnobs };
const COLLECT = `await mc.collect("*_log", 24, { maxDistance: 40 });\nreturn mc.inventory();`;

function setArm(arm: string): void {
  Object.assign(zoneLeaveKnobs, KNOBS0);
  if (arm === "line") for (const k of Object.keys(zoneLeaveKnobs) as Array<keyof typeof zoneLeaveKnobs>) zoneLeaveKnobs[k] = false;
  else if (arm !== "fix") throw new Error(`no arm ${arm}`);
}

interface Place {
  name: string;
  tower: { x: number; z: number };
  /** The box kept and laid back before each rep. */
  box: SiteFixture["kept"];
  starts: Array<{ x: number; z: number; yaw: number }>;
  /** The place as it was before the rep (laid back). */
  prepare(arena: Arena): Promise<void>;
  /** The spawn point set (a death respawns there, as at a run's start). */
  spawnpoint?: { x: number; y: number; z: number };
  /**
   * The outpost's spawning, where the server does not do it (17a's place on the tests' seed: no pillager came in 180 s, its
   * structure is not this world's): one pillager with a crossbow every ZONE1_SPAWN_S (15) s on the ground at a random spot of
   * the structure's box, while fewer than ZONE1_SPAWN_CAP (6) are known within 80 of the tower (the clara outpost: 3 to 6 new
   * pillagers known a minute about the spawn).
   */
  spawnBox?: { x0: number; x1: number; z0: number; z1: number };
}

let arena: Arena | null = null;
let deaths = 0;
const damages: Array<{ t: number; type: string; cause: number }> = [];

async function ensureArena(): Promise<Arena> {
  if (arena) return arena;
  const a = await openArena("Zone1Bot");
  a.bot.on("death", () => {
    deaths += 1;
  });
  const client = (a.bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  client.on("damage_event", (p) => {
    if (p.entityId !== a.bot.entity?.id) return;
    damages.push({ t: Date.now(), type: DAMAGE_TYPES[p.sourceTypeId as number] ?? String(p.sourceTypeId), cause: Number(p.sourceCauseId ?? 0) - 1 });
  });
  await a.cmd("difficulty easy");
  await a.cmd("gamerule spawn_mobs true");
  setPerception(a.bot, VANILLA);
  arena = a;
  return a;
}

after(async () => {
  if (!arena) return;
  arena.body.reflexes.stop();
  arena.bot.clearControlStates();
  setPerception(arena.bot, OPEN);
  await arena.cmd("tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena.reset().catch(() => undefined);
  await arena.close();
});

const ow = (a: Arena, c: string): Promise<string> => a.cmd(`execute in minecraft:overworld run ${c}`);

/** The ground's top at a column as the client has it (the first cell from y 130 down that a body stands on, not a tree's). */
function groundAt(bot: mineflayer.Bot, x: number, z: number): number {
  for (let y = 130; y > 40; y--) {
    const b = bot.blockAt(new Vec3(Math.floor(x), y, Math.floor(z)));
    if (!b) continue;
    if (b.boundingBox === "block" && !/leaves|_log$/.test(b.name)) return y + 1;
  }
  return 70;
}

/** A stand on the ground at or next to a column: the feet and the head free. */
function standAt(bot: mineflayer.Bot, x: number, z: number): { x: number; y: number; z: number } {
  const free = (cx: number, y: number, cz: number): boolean => [0, 1].every((dy) => bot.blockAt(new Vec3(Math.floor(cx), y + dy, Math.floor(cz)))?.boundingBox === "empty");
  for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1], [2, 0], [-2, 0], [0, 2], [0, -2], [3, 0], [-3, 0], [0, 3], [0, -3]]) {
    const y = groundAt(bot, x + dx, z + dz);
    if (free(x + dx, y, z + dz)) return { x: Math.floor(x + dx) + 0.5, y, z: Math.floor(z + dz) + 0.5 };
  }
  return { x, y: groundAt(bot, x, z), z };
}

async function toPlace(a: Arena, p: { x: number; y: number; z: number }, yaw = 0): Promise<void> {
  await ow(a, `tp ${a.bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => Math.abs(a.bot.entity.position.x - p.x) < 1 && Math.abs(a.bot.entity.position.z - p.z) < 1, "at the place", 30000);
}

/** The box loaded at the client: every corner's column. */
async function boxLoaded(a: Arena, K: SiteFixture["kept"]): Promise<void> {
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1], [(K.x0 + K.x1) >> 1, (K.z0 + K.z1) >> 1]].every(([x, z]) => !!a.bot.blockAt(new Vec3(x, K.y0, z)) && !!a.bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 90000);
}

const SPAWN_BOX = { x0: -50, x1: 90, y0: 60, y1: 108, z0: -55, z1: 100 };
const PLACE_FILE = process.env.ZONE1_PLACE_FILE ?? "";

/** The clara1 run 05 world's spawn (ZONE1_SEED 8076292985874565138). */
const SPAWN_PLACE: Place = {
  name: "spawn",
  tower: { x: 40, z: 57 },
  box: SPAWN_BOX,
  starts: [{ x: 0.5, z: -4.5, yaw: 0 }],
  spawnpoint: { x: 0, y: 72, z: -5 },
  async prepare(a) {
    await ow(a, `forceload add ${SPAWN_BOX.x0} ${SPAWN_BOX.z0} ${SPAWN_BOX.x1} ${SPAWN_BOX.z1}`);
    await toPlace(a, { x: 0.5, y: 74, z: -4.5 });
    await boxLoaded(a, SPAWN_BOX);
    await sleep(1500);
    if (!PLACE_FILE) throw new Error("ZONE1_PLACE_FILE: where the place is kept between reps");
    if (!fs.existsSync(PLACE_FILE)) {
      // The first rep: the place as the new world has it (the client's view), kept.
      const site = readClientBox(a.bot, SPAWN_BOX, "zone1-clara1-05-spawn", `seed 8076292985874565138, a new world on test server ${process.env.MC_PORT}, read by the client before the first rep`);
      fs.writeFileSync(PLACE_FILE, zlib.gzipSync(JSON.stringify({ ...site, dim: "overworld" })));
      console.log(`zone1: the place kept in ${PLACE_FILE}`);
    } else {
      const site = JSON.parse(zlib.gunzipSync(fs.readFileSync(PLACE_FILE)).toString()) as SiteFixture;
      const set = await patchSite((c) => ow(a, c), site, (q) => a.bot.blockAt(q), 3, 1500);
      if (set.some((n) => n > 0)) console.log(`zone1: the place laid back, ${set.join("+")} cells`);
    }
  }
};

const SITE17A = readSite("17a-z17b-s2-outpost");
const K17 = SITE17A.kept;
const SITE17A_PLACE: Place = {
  name: "site17a",
  tower: { x: 71.5, z: 14120.5 },
  spawnBox: { x0: 48, x1: 95, z0: 14097, z1: 14144 },
  box: K17,
  starts: [
    { x: 102.5, z: 14120.5, yaw: -90 },
    { x: 71.5, z: 14152.5, yaw: 180 },
    { x: 42.5, z: 14124.5, yaw: 90 },
    { x: 80.5, z: 14092.5, yaw: 0 }
  ],
  async prepare(a) {
    await ow(a, `forceload add ${K17.x0} ${K17.z0} ${K17.x1} ${K17.z1}`);
    // Over the place while its chunks come (no fall: the case's start puts the bot on the ground afterwards).
    await a.cmd("effect give {bot} minecraft:slow_falling 60 0 true");
    await a.cmd("effect give {bot} minecraft:resistance 60 4 true");
    await toPlace(a, { x: 108.5, y: 100, z: 14150.5 });
    await boxLoaded(a, K17);
    await sleep(1000);
    const set = await patchSite((c) => ow(a, c), SITE17A, (q) => a.bot.blockAt(q), 3, 1500);
    if (set.some((n) => n > 0)) console.log(`zone1: 17a's place patched, ${set.join("+")} cells`);
  }
};

const MOBS = ["pillager", "zombie", "skeleton", "spider", "creeper", "witch", "enderman", "zombie_villager", "husk", "stray", "drowned", "slime", "item", "arrow"];

async function sweep(a: Arena, at: { x: number; z: number }): Promise<void> {
  for (const m of MOBS) await ow(a, `kill @e[type=minecraft:${m},x=${at.x},y=80,z=${at.z},distance=..200]`).catch(() => undefined);
}

async function freshPlayer(a: Arena): Promise<void> {
  const bot = a.bot;
  await a.cmd("clear {bot}");
  await a.cmd("effect clear {bot}");
  await a.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await a.cmd("effect give {bot} minecraft:saturation 1 4 true");
  await eventually(() => bot.inventory.items().length === 0 && bot.health >= 19.9, "an empty inventory, full health", 10000);
}

async function startCase(place: Place, arm: string, rep: number): Promise<void> {
  const a = await ensureArena();
  const bot = a.bot;
  a.body.reflexes.stop();
  await a.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  setArm(arm);
  await a.cmd("weather clear");
  await place.prepare(a);
  const start = place.starts[(rep - 1) % place.starts.length];
  await sweep(a, place.tower);
  await freshPlayer(a);
  await a.cmd("time set 300");
  const at = standAt(bot, start.x, start.z);
  await toPlace(a, at, start.yaw);
  if (place.spawnpoint) await a.cmd(`spawnpoint {bot} ${place.spawnpoint.x} ${place.spawnpoint.y} ${place.spawnpoint.z}`);
  await sweep(a, place.tower);
  forgetOutposts(bot);
  forgetBastions(bot);
  forgetCaution(bot);
  await sleep(500);
  // The measure.
  const t0 = Date.now();
  const sec = (t = Date.now()): number => r1((t - t0) / 1000);
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?");
  const lines: string[] = [];
  const deaths0 = deaths;
  const damages0 = damages.length;
  let zoneAtS: number | null = null;
  let zoneText = "";
  let outAt: number | null = null;
  let inZoneTicks = 0;
  let minHealth = bot.health;
  let nearTower = Infinity;
  const seen = new Set<number>();
  const known = new Set<number>();
  const offs: Array<() => void> = [];
  const on = <T>(event: string, f: (d: T) => void): void => {
    bot.on(event as never, f as never);
    offs.push(() => bot.removeListener(event as never, f as never));
  };
  on<{ name: string; why: string }>("reaction_start", (d) => void lines.push(`${sec()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 200)}`));
  on<{ name: string; outcome: string }>("reaction_end", (d) => void lines.push(`${sec()} end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 300)}`));
  on<{ x: number; z: number; radius: number; pillagers: number; signs: string[] }>("outpost_zone", (z) => {
    const off = bot.entity ? r1(Math.hypot(bot.entity.position.x - z.x, bot.entity.position.z - z.z)) : -1;
    zoneAtS ??= sec();
    zoneText ||= `(${z.x}, ${z.z}) r${z.radius} ${z.pillagers}p ${z.signs.join("/") || "-"}, the bot ${off} off its middle`;
    lines.push(`${sec()} zone (${z.x}, ${z.z}) r${z.radius} ${z.pillagers}p ${z.signs.join("/") || "-"}, the bot at ${where()} ${off} off`);
  });
  let lastHealth = bot.health;
  on<unknown>("health", () => {
    if (bot.health > 0) minHealth = Math.min(minHealth, bot.health);
    if (bot.health < lastHealth - 0.01) {
      const d = damages.length > damages0 ? damages[damages.length - 1] : null;
      const by = d && Date.now() - d.t < 300 ? `${d.type}${bot.entities[d.cause]?.name ? ` by ${bot.entities[d.cause].name}` : ""}` : "?";
      lines.push(`${sec()} hurt ${r1(lastHealth)} to ${r1(bot.health)} (${by}) at ${where()}`);
    }
    lastHealth = bot.health;
  });
  const sample = setInterval(() => {
    if (!bot.entity) return;
    const p = bot.entity.position;
    nearTower = Math.min(nearTower, Math.hypot(p.x - place.tower.x, p.z - place.tower.z));
    for (const e of Object.values(bot.entities) as Entity[]) {
      if (e.name !== "pillager" || !e.position) continue;
      if (!known.has(e.id)) {
        known.add(e.id);
        lines.push(`${sec()} pillager ${e.id} known at (${r1(e.position.x)},${r1(e.position.y)},${r1(e.position.z)}), ${r1(e.position.distanceTo(p))} off the bot, ${r1(Math.hypot(e.position.x - place.tower.x, e.position.z - place.tower.z))} off the tower`);
      }
      if (e.position.distanceTo(p) <= 48 && !seen.has(e.id) && entityInSight(bot, e)) {
        seen.add(e.id);
        lines.push(`${sec()} pillager ${e.id} in sight ${r1(e.position.distanceTo(p))} off, the bot at ${where()}`);
      }
    }
    const zones = outpostZones(bot);
    // The zone's column: the bot keeps to the surface here (leaveWanted reads the column above ground).
    const inside = zones.length > 0 && outpostZoneAt(zones, { x: p.x, z: p.z }) !== null;
    if (inside) inZoneTicks += 1;
    if (zoneAtS !== null && outAt === null && zones.length > 0 && !inside) {
      outAt = sec();
      lines.push(`${outAt} out of every zone at ${where()}`);
    }
  }, 250);
  a.body.reflexes.start();
  let visit: ReturnType<typeof setTimeout> | null = null;
  let spawner: ReturnType<typeof setInterval> | null = null;
  if (place.spawnBox) {
    const box = place.spawnBox;
    const every = Number(process.env.ZONE1_SPAWN_S ?? 15) * 1000;
    const cap = Number(process.env.ZONE1_SPAWN_CAP ?? 6);
    let spawned = 0;
    const ground = (x: number, z: number): number | null => {
      for (let y = 110; y > 40; y--) {
        const at = bot.blockAt(new Vec3(x, y, z));
        if (!at) return null;
        if (at.boundingBox !== "block" || /leaves|log|fence|banner/.test(at.name)) continue;
        const up1 = bot.blockAt(new Vec3(x, y + 1, z));
        const up2 = bot.blockAt(new Vec3(x, y + 2, z));
        return up1?.boundingBox === "empty" && up2?.boundingBox === "empty" ? y + 1 : null;
      }
      return null;
    };
    spawner = setInterval(() => {
      const near = Object.values(bot.entities).filter((e) => e.name === "pillager" && e.position && Math.hypot(e.position.x - place.tower.x, e.position.z - place.tower.z) <= 80).length;
      if (near >= cap) return;
      for (let tries = 0; tries < 8; tries++) {
        const x = box.x0 + Math.floor(Math.random() * (box.x1 - box.x0 + 1));
        const z = box.z0 + Math.floor(Math.random() * (box.z1 - box.z0 + 1));
        const y = ground(x, z);
        if (y === null) continue;
        spawned += 1;
        void summonArmed((c) => ow(a, c), `summon minecraft:pillager ${x + 0.5} ${y} ${z + 0.5} {PersistenceRequired:1b}`)
          .then(() => void lines.push(`${sec()} spawn ${spawned}: a pillager at (${x},${y},${z}), ${r1(Math.hypot(x + 0.5 - place.tower.x, z + 0.5 - place.tower.z))} off the tower`))
          .catch((e: unknown) => void lines.push(`${sec()} spawn failed: ${String(e).slice(0, 120)}`));
        return;
      }
    }, every);
  }
  if (VISIT.length === 4 && VISIT.every(Number.isFinite)) {
    const [vx, vy, vz, vs] = VISIT;
    visit = setTimeout(() => {
      void summonArmed(a.cmd, `summon minecraft:pillager ${vx} ${vy} ${vz} {PersistenceRequired:1b}`)
        .then(() => void lines.push(`${sec()} visit: a pillager summoned at (${vx},${vy},${vz})`))
        .catch((e: unknown) => void lines.push(`${sec()} visit failed: ${String(e).slice(0, 120)}`));
    }, vs * 1000);
  }
  const programs: string[] = [];
  try {
    // The model's first turns: the bot stands.
    while (Date.now() - t0 < IDLE_S * 1000 && bot.health > 0 && deaths === deaths0) await sleep(200);
    while (Date.now() - t0 < REP_S * 1000 && bot.health > 0 && deaths === deaths0) {
      const left = REP_S * 1000 - (Date.now() - t0);
      const r = await a.body.runProgram(COLLECT, { timeoutMs: Math.max(5000, Math.min(left, 120_000)), standstill: false });
      programs.push(`${sec()} ${r.status}${r.error ? `: ${String(r.error.message).slice(0, 120)}` : ""}`);
      // An error (no log outside the zone, say) is the model's to read: the next turn the same, as a model that keeps to its task.
      await sleep(3000);
    }
  } finally {
    clearInterval(sample);
    if (visit) clearTimeout(visit);
    if (spawner) clearInterval(spawner);
    a.body.interrupt("the case's end");
    a.body.reflexes.stop();
    await a.body.reflexes.settled();
    stopNavigation(bot);
    bot.clearControlStates();
    for (const off of offs) off();
  }
  const died = deaths > deaths0;
  const hurts: Record<string, number> = {};
  for (const d of damages.slice(damages0)) hurts[d.type] = (hurts[d.type] ?? 0) + 1;
  const logs = bot.inventory.items().filter((i) => /_log$/.test(i.name)).reduce((n, i) => n + i.count, 0);
  const zones = outpostZones(bot);
  console.log(`MEASURE zone1 ${place.name} ${arm} ${rep} ${JSON.stringify({
    start: `(${at.x},${at.y},${at.z}) ${r1(Math.hypot(at.x - place.tower.x, at.z - place.tower.z))} off the tower`,
    zoneAt: zoneAtS,
    zone: zoneText || null,
    outAt,
    inZoneS: inZoneTicks / 4,
    bolts: hurts.arrow ?? 0,
    hurts,
    minHealth: r1(minHealth),
    died,
    nearestTower: r1(nearTower),
    pillagersSeen: seen.size,
    logs,
    zones: zones.map((z) => `(${z.x}, ${z.z}) r${z.radius} ${z.pillagers}p`),
    end: where(),
    programs,
    lines
  })}`);
  await sweep(a, place.tower);
  if (died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

// lay: before a run of the real model from the spawn (the eval on this server, EVAL_GIVEN_SERVER): the place laid back, the
// mobs within 200 of the spawn gone, the time 0 (a new world's): the harness's commands, never the bot's.
if (CASES.includes("lay")) {
  test("zone1: the spawn's place laid back for a model run", { timeout: 300_000 }, async () => {
    if (!process.env.ZONE1_SEED) throw new Error("lay: a server of the clara1 run 05 seed (ZONE1_SEED)");
    const a = await ensureArena();
    await SPAWN_PLACE.prepare(a);
    await sweep(a, { x: 0, z: 0 });
    await sweep(a, SPAWN_PLACE.tower);
    await a.cmd("time set 0");
    await a.cmd("weather clear");
    await ow(a, `forceload remove ${SPAWN_BOX.x0} ${SPAWN_BOX.z0} ${SPAWN_BOX.x1} ${SPAWN_BOX.z1}`);
  });
}

for (const name of ["spawn", "site17a"]) {
  if (!CASES.includes(name)) continue;
  for (let rep = 1; rep <= REPS; rep++) {
    for (const [i, arm0] of ARMS.entries()) {
      const arm = rep % 2 === 0 ? ARMS[ARMS.length - 1 - i] : arm0;
      test(`zone1: ${name} ${arm} rep ${rep}`, { timeout: (REP_S + 240) * 1000 }, async () => {
        if (name === "spawn" && !process.env.ZONE1_SEED) throw new Error("spawn: a server of the clara1 run 05 seed (ZONE1_SEED)");
        await startCase(name === "spawn" ? SPAWN_PLACE : SITE17A_PLACE, arm, rep);
      });
    }
  }
}
void unloadSite;

// Round 15k on the server: the ancient city zone (ancientCity.ts, bastion.ts) at z15i-s11's real place and at the seed's ancient
// city beside it, the line (the knob off: ancientCityKnobs.zone false) and the fix alternating on the same server; a fresh bot
// for every rep (its warden warnings start at 0: the game keeps them with the player).
//  - "z15i": z15i-s11's place as the run left it (the fixture 15k-z15i-s11-deepdark, read from server 11's world copy
//    world.z15i-s11-death by regionSite.ts, its cells the server holds otherwise put back by patchSite), the bot where it stood at
//    256.75 min (-13964, -27, -2558) with the run's kit at the run's time of day (16041: night), the run's program
//    (mc.findStronghold({maxSeconds: 540})) again and again as its model ran it, the stronghold's sighting of the run's memory
//    noted ("cracked_stone_bricks at (-13979, -8, -2510)"). What is there: the deep dark beside the stronghold, no ancient city
//    (docs/phases/15k.md). Its arms: "line", "fix" and "deep" (the fix with the record's proposal for the deep dark).
//  - "z15iGoTo": the same place, the walk the search made in the run as the model's mc.goTo to the death's place (-13944, -41,
//    -2541), past the shrieker at (-13951, -41, -2539), again and again.
//  - "cityGoTo": the seed's ancient city nearest the place (/locate from (-13944, -41, -2541); in the world copy the city of
//    (-13724..-13507, -2669..-2450)), the bot at a stand CITY15K_WEST (default 140) west of its start at its depth (the scout's
//    first stand there), the model's mc.goTo to the city's start (y -45) again and again.
//  - "cityExplore": the same stand or CITY15K_EXPLORE_STAND, mc.exploreCave({ maxSeconds: 170 }) again and again (a fresh bot:
//    a fresh cave memory), the run's kit without its odds and ends.
// One MEASURE line a rep: the arm, alive, the lowest health, the warden warnings (the player's warden_spawn_tracker over RCON,
// its highest), the shrieks and warden sounds heard, the wardens summoned (the most within 96 at once), the nearest warden,
// the sightings (the city's blocks, shriekers, wardens noted), the zone (when, where, how big: cityFootprint, the same in both
// arms), how much deeper into it the bot went after it formed, the nearest to the city's start, the refusals' words, the
// blocks walked.
// Env: CITY15K (cases, default "z15iGoTo,z15i,cityGoTo,cityExplore"), CITY15K_REPS (pairs, default 2), CITY15K_MS (a rep's time, default
// 150 s), CITY15K_ARMS (default "line,fix", z15i's and z15iGoTo's "line,fix,deep"), CITY15K_WEST, CITY15K_STAND ("x,y,z": the city cases' stand, no scout),
// CITY15K_LOG (a tick log), CITY15K_STOP (a file whose presence stops before the next rep).
// Run: npx tsx tools/coordinator/lockrun.ts 5 "15k city" --limit 150 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/ancientCity15k.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, test } from "node:test";
import { Vec3 } from "vec3";
import { ancientCityKnobs, citySightings, cityFootprint, forgetCities } from "./ancientCity";
import { soundName } from "./hearing";
import { noteStronghold } from "./strongholdSight";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, unloadSite } from "./testing/siteFixture";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;
const CASES = (process.env.CITY15K ?? "z15iGoTo,z15i,cityGoTo,cityExplore").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.CITY15K_REPS ?? 2));
// z15i's also "deep": the fix with the record's proposal for the deep dark (ancientCityKnobs.deepDark).
const armsOf = (name: string): string[] => (process.env.CITY15K_ARMS ?? (name.startsWith("z15i") ? "line,fix,deep" : "line,fix")).split(",").map((s) => s.trim()).filter(Boolean);
const MS = Number(process.env.CITY15K_MS ?? 150_000);
const WEST = Number(process.env.CITY15K_WEST ?? 140);
const LOG = process.env.CITY15K_LOG ?? "";
const STOP = process.env.CITY15K_STOP ?? "";
const RUN = Date.now() % 1000;
const DEATH = { x: -13944, y: -41, z: -2541 };
const SITE = "15k-z15i-s11-deepdark";
const CASE_NAMES = ["z15iGoTo", "z15i", "cityGoTo", "cityExplore"];

const log = (line: string): void => {
  if (LOG) fs.appendFileSync(LOG, `${line}\n`);
};
if (LOG) fs.writeFileSync(LOG, "");

const opened: Arena[] = [];
const ow = (a: Arena, c: string): Promise<string> => a.cmd(`execute in minecraft:overworld run ${c}`);

function worn(a: Arena, item: string, left?: number): string {
  if (left === undefined) return `minecraft:${item}`;
  const max = a.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - left)))}]`;
}

/**
 * z15i-s11's kit at 256.75 min (its state, equipment and hotbar lines; the tipped arrows left out); `light`: without its
 * odds and ends (the explore's first call stopped at once on a full inventory with no model to say what can go).
 */
async function runKit(a: Arena, light = false): Promise<void> {
  const bot = a.bot;
  await a.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "iron_helmet", 0.69], ["chest", "iron_chestplate", 0.49], ["legs", "iron_leggings", 0.45], ["feet", "iron_boots", 0.37]] as Array<[string, string, number]>)
    await a.cmd(`item replace entity {bot} armor.${slot} with ${worn(a, item, left)}`);
  await a.cmd(`item replace entity {bot} weapon.offhand with ${worn(a, "shield", 0.63)}`);
  const hotbar: Array<[string, number, number | undefined]> = [["diamond_sword", 1, 0.63], ["iron_pickaxe", 1, 0.15], ["stick", 5, undefined], ["stone_pickaxe", 1, 0.99], ["cobblestone", 59, undefined], ["porkchop", 2, undefined], ["crafting_table", 1, undefined], ["spruce_boat", 1, undefined], ["cobblestone", 64, undefined]];
  for (let i = 0; i < hotbar.length; i++) {
    const [item, n, left] = hotbar[i];
    await a.cmd(`item replace entity {bot} hotbar.${i} with ${worn(a, item, left)} ${n}`);
  }
  const all: Array<[string, number]> = [["spruce_log", 4], ["water_bucket", 1], ["spruce_door", 3], ["coal", 7], ["bone", 6], ["iron_ingot", 2], ["feather", 11], ["raw_gold", 3], ["iron_pickaxe", 2], ["flint_and_steel", 1], ["clay_ball", 28], ["chicken", 2], ["string", 6], ["leather", 2], ["bow", 1], ["spider_eye", 2], ["ender_eye", 10], ["cooked_porkchop", 15], ["arrow", 14], ["oak_planks", 34], ["blaze_rod", 2], ["shield", 1], ["golden_helmet", 1], ["rotten_flesh", 19]];
  const odds = new Set(["clay_ball", "rotten_flesh", "bone", "feather", "raw_gold", "leather", "string", "spider_eye", "chicken", "golden_helmet", "blaze_rod", "ender_eye", "arrow", "bow", "spruce_log", "iron_ingot"]);
  const rest = light ? all.filter(([item]) => !odds.has(item)) : all;
  for (const [item, n] of rest) await a.cmd(`give {bot} minecraft:${item} ${n}`);
  const last = rest[rest.length - 1][0];
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === last), "the run's kit", 10000);
  bot.setQuickBarSlot(0);
  await readyShield(bot).catch(() => false);
}

/** The floor's top under (x, z) near y at the client: a cell with room for a body over a full block, no liquid. */
function standAt(a: Arena, x: number, z: number, y0: number, y1: number): P | null {
  const bot = a.bot;
  for (let y = y0; y <= y1; y++) {
    const feet = bot.blockAt(new Vec3(x, y, z));
    const head = bot.blockAt(new Vec3(x, y + 1, z));
    const ground = bot.blockAt(new Vec3(x, y - 1, z));
    if (feet && head && ground && feet.boundingBox === "empty" && head.boundingBox === "empty" && ground.boundingBox === "block" && !/lava|water/.test(feet.name + head.name + ground.name)) return { x: x + 0.5, y, z: z + 0.5 };
  }
  return null;
}

/** Every chunk within `r` of (x, z) at the client. */
async function chunksAt(a: Arena, x: number, z: number, r: number, what: string, ms = 120_000): Promise<void> {
  await eventually(
    () => {
      for (let dx = -r; dx <= r; dx += 16) for (let dz = -r; dz <= r; dz += 16) if (!a.bot.blockAt(new Vec3(x + dx, -50, z + dz))) return false;
      return true;
    },
    what,
    ms
  );
}

let city: { start: { x: number; z: number }; stand: P } | null = null;

/** The seed's ancient city nearest z15i-s11's place (/locate), and a stand WEST west of its start at its depth. */
async function scoutCity(a: Arena): Promise<{ start: { x: number; z: number }; stand: P }> {
  if (city) return city;
  const out = await ow(a, `execute positioned ${DEATH.x} ${DEATH.y} ${DEATH.z} run locate structure minecraft:ancient_city`);
  log(`locate: ${out}`);
  const m = /\[(-?\d+), (?:~|-?\d+), (-?\d+)\]/.exec(out);
  assert.ok(m, `no ancient city located: ${out}`);
  const start = { x: Number(m[1]), z: Number(m[2]) };
  const given = process.env.CITY15K_STAND?.split(",").map(Number);
  if (given && given.length === 3) return (city = { start, stand: { x: given[0], y: given[1], z: given[2] } });
  const at = { x: start.x - WEST, z: start.z };
  await ow(a, `tp {bot} ${at.x + 0.5} -45 ${at.z + 0.5}`);
  await chunksAt(a, at.x, at.z, 48, "the stand's chunks at the client");
  await sleep(2000);
  let stand: P | null = null;
  const tried: string[] = [];
  for (let d = 0; d <= 24 && !stand; d++) {
    for (const [dx, dz] of [[0, d], [0, -d], [-d, 0], [d, 0], [d, d], [-d, -d], [d, -d], [-d, d]]) {
      const s = standAt(a, at.x + dx, at.z + dz, -54, -20);
      if (s) {
        stand = s;
        break;
      }
    }
    tried.push(String(d));
  }
  if (!stand) {
    // No open stand near: a room of the bot's size cut in the rock at the city's depth (the walk digs on from there).
    await ow(a, `fill ${at.x} -45 ${at.z} ${at.x} -44 ${at.z} minecraft:air`);
    stand = { x: at.x + 0.5, y: -45, z: at.z + 0.5 };
  }
  log(`city start (${start.x}, ${start.z}); stand ${fmt(stand)} (${r1(Math.hypot(stand.x - start.x, stand.z - start.z))} from the start)`);
  return (city = { start, stand });
}

interface Outcome {
  case: string;
  arm: string;
  died: boolean;
  by: string;
  lowest: number;
  warnings: number;
  shrieks: number;
  wardenSounds: number;
  wardens: number;
  nearestWarden: number;
  seen: string;
  zoneAt: number;
  zone: string;
  deeper: number;
  nearestStart: number;
  refusals: number;
  walked: number;
  where: string;
  seconds: number;
  reactions: string;
}

async function runRep(name: string, arm: string, rep: number): Promise<Outcome> {
  const a = await openArena(`K15c${CASE_NAMES.indexOf(name)}${arm[0]}${rep}x${RUN}`);
  opened.push(a);
  const bot = a.bot;
  try {
    setPerception(bot, VANILLA);
    await a.cmd("difficulty easy");
    if (rep === 1) log(`gamerules: ${await a.cmd("gamerule spawn_wardens").catch((e: unknown) => String(e))}; ${await a.cmd("gamerule spawn_mobs").catch((e: unknown) => String(e))}`);
    let deaths = 0;
    bot.on("death", () => {
      deaths += 1;
    });
    placedBlocks(bot).length = 0;
    await a.cmd("effect give {bot} minecraft:resistance 600 4 true");
    let from: P;
    let code: string;
    let start: { x: number; z: number } | null = null;
    if (name.startsWith("z15i")) {
      const site = readSite(SITE);
      const K = site.kept;
      from = { x: -13963.5, y: -27, z: -2557.5 };
      await ow(a, `forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
      await ow(a, `tp {bot} ${from.x} ${from.y} ${from.z}`);
      await chunksAt(a, (K.x0 + K.x1) >> 1, (K.z0 + K.z1) >> 1, 48, "the place's chunks at the client");
      await sleep(1500);
      const set = await patchSite((c) => ow(a, c), site, (p) => bot.blockAt(p), 4, 2500);
      log(`${name} rep ${rep} ${arm}: the place patched (${set.join(", ")} cells)`);
      code =
        name === "z15i"
          ? "const r=await mc.findStronghold({maxSeconds:540}); log(r.stage,r.found,r.next,r.throws); return {result:r,pos:mc.observe().position};"
          : `return await mc.goTo({ x: ${DEATH.x}, y: ${DEATH.y}, z: ${DEATH.z} }, { timeoutMs: 120000 });`;
    } else {
      const c = await scoutCity(a);
      start = c.start;
      const ex = process.env.CITY15K_EXPLORE_STAND?.split(",").map(Number);
      from = name === "cityExplore" && ex && ex.length === 3 ? { x: ex[0], y: ex[1], z: ex[2] } : c.stand;
      await ow(a, `tp {bot} ${from.x} ${from.y} ${from.z}`);
      await chunksAt(a, Math.floor(from.x), Math.floor(from.z), 48, "the stand's chunks at the client");
      // The nearest standing cell round the given place (a point on the goTo's way is not always one).
      const near: P | null = (() => {
        const fx = Math.floor(from.x);
        const fz = Math.floor(from.z);
        for (let d = 0; d <= 4; d++) for (const [dx, dz] of [[0, 0], [d, 0], [-d, 0], [0, d], [0, -d], [d, d], [-d, -d], [d, -d], [-d, d]]) {
          const st = standAt(a, fx + dx, fz + dz, Math.floor(from.y) - 6, Math.floor(from.y) + 6);
          if (st) return st;
        }
        return null;
      })();
      if (near && name === "cityExplore") from = near;
      log(`${name}: from ${fmt(from)}`);
      code = name === "cityGoTo" ? `return await mc.goTo({ x: ${start.x}, y: -45, z: ${start.z} }, { timeoutMs: 170000 });` : "return await mc.exploreCave({ maxSeconds: 170 });";
    }
    // The mobs of the place before the rep out (the run's spiders and zombies come again as the place's own); no warden left over.
    await ow(a, `kill @e[type=!minecraft:player,x=${Math.floor(from.x) - 64},y=-64,z=${Math.floor(from.z) - 64},dx=128,dy=100,dz=128]`).catch(() => "");
    await ow(a, "kill @e[type=minecraft:warden]").catch(() => "");
    await runKit(a, name === "cityExplore");
    await ow(a, `tp {bot} ${from.x} ${from.y} ${from.z} 90 0`);
    await eventually(() => bot.entity.position.distanceTo(new Vec3(from.x, from.y, from.z)) < 1 && bot.entity.onGround, "the bot in its place", 20000);
    await a.cmd("effect clear {bot}");
    await a.cmd("effect give {bot} minecraft:instant_health 1 10 true");
    await a.cmd("effect give {bot} minecraft:saturation 1 20 true");
    await eventually(() => bot.health >= 20, "full health", 8000);
    forgetCities(bot);
    if (name.startsWith("z15i")) {
      // The run's night (its night watch's time 16041) and, for its search, the stronghold seen 8 min before (the run's memory).
      await a.cmd("time set 16041");
      if (name === "z15i") noteStronghold(bot, { x: -13979, y: -8, z: -2510 }, "cracked_stone_bricks", "seen");
    } else await a.cmd("time set 6000");
    ancientCityKnobs.zone = arm !== "line";
    ancientCityKnobs.deepDark = arm === "deep";
    const t0 = Date.now();
    const sec = (): number => (Date.now() - t0) / 1000;
    let lowest = bot.health;
    let by = "";
    let shrieks = 0;
    let wardenSounds = 0;
    let warnings = 0;
    let wardens = 0;
    let nearestWarden = 999;
    let zoneAt = -1;
    let zone = "-";
    let zoneMid: { x: number; z: number } | null = null;
    let atForm = 0;
    let nearestMid = 999;
    let nearestStart = 999;
    let refusals = 0;
    let walked = 0;
    let last = bot.entity.position.clone();
    const reactions: Record<string, number> = {};
    const onStart = (d: { name: string; why: string }): void => {
      reactions[d.name] = (reactions[d.name] ?? 0) + 1;
      log(`${sec().toFixed(2)} START ${d.name}: ${d.why}`);
    };
    const onHealth = (): void => {
      if (bot.health > 0) lowest = Math.min(lowest, bot.health);
    };
    const onChat = (msg: { toString(): string }): void => {
      const text = msg.toString();
      if (text.includes(bot.username) && /slain|shot|fell|died|killed|burn|lava|obliterated|sonic/.test(text)) by = text;
    };
    const onSound = (packet: { sound?: unknown; soundId?: number; x: number; y: number; z: number }): void => {
      const s = soundName(bot, packet.sound as never, packet.soundId) ?? "";
      if (s.includes("sculk_shrieker.shriek")) {
        shrieks += 1;
        log(`${sec().toFixed(2)} SHRIEK at (${r1(packet.x / 8)},${r1(packet.y / 8)},${r1(packet.z / 8)}) the bot at ${fmt(bot.entity.position)}`);
      } else if (s.includes("warden")) wardenSounds += 1;
    };
    const onEntitySound = (packet: { entityId: number; sound?: unknown; soundId?: number }): void => {
      const s = soundName(bot, packet.sound as never, packet.soundId) ?? "";
      if (s.includes("warden")) wardenSounds += 1;
    };
    bot.on("reaction_start" as never, onStart as never);
    bot.on("health", onHealth);
    bot.on("message", onChat as never);
    bot._client.on("sound_effect", onSound);
    bot._client.on("entity_sound_effect", onEntitySound);
    log(`==== ${name} rep ${rep} arm ${arm} bot ${bot.username} at ${fmt(bot.entity.position)} knobs ${JSON.stringify(ancientCityKnobs)}`);
    let over = false;
    a.body.reflexes.start();
    const model = (async (): Promise<void> => {
      while (!over && deaths === 0) {
        const r = await a.body.runProgram(code, { timeoutMs: 600_000 }).catch((error: unknown) => ({ status: "error", error: { message: String(error) } }));
        const said = JSON.stringify((r as { error?: unknown }).error ?? (r as { value?: unknown }).value ?? "");
        if (/ancient city/.test(said)) refusals += 1;
        log(`${sec().toFixed(2)} PROGRAM ${(r as { status: string }).status} ${said.slice(0, 400)}`);
        if (over || deaths !== 0) break;
        await sleep(2000);
      }
    })();
    let tick = 0;
    try {
      while (sec() * 1000 < MS && deaths === 0) {
        const p = bot.entity.position;
        walked += p.distanceTo(last);
        last = p.clone();
        if (start) nearestStart = Math.min(nearestStart, Math.hypot(p.x - start.x, p.z - start.z));
        const fp = cityFootprint(bot);
        if (fp.length > 0 && zoneAt < 0) {
          const z = fp[0];
          zoneAt = r1(sec());
          zoneMid = { x: z.x, z: z.z };
          atForm = Math.hypot(p.x - z.x, p.z - z.z);
          zone = `(${z.x},${z.z}) r ${z.radius} top ${z.top} (${z.blocks} blocks, ${z.shriekers} shriekers, ${z.wardens} wardens) the bot ${r1(atForm)} off at ${fmt(p)}`;
          log(`${sec().toFixed(2)} ZONE ${zone}`);
        }
        if (zoneMid) nearestMid = Math.min(nearestMid, Math.hypot(p.x - zoneMid.x, p.z - zoneMid.z));
        for (const e of Object.values(bot.entities)) if (e.name === "warden" && e.position) nearestWarden = Math.min(nearestWarden, e.position.distanceTo(p));
        if (tick % 8 === 0) {
          const w = /(\d+)\s*$/.exec(await a.cmd("data get entity {bot} warden_spawn_tracker.warning_level").catch(() => ""));
          if (w) warnings = Math.max(warnings, Number(w[1]));
          const n = /count:? (\d+)/i.exec(await ow(a, `execute positioned ${Math.floor(p.x)} ${Math.floor(p.y)} ${Math.floor(p.z)} if entity @e[type=minecraft:warden,distance=..96]`).catch(() => ""));
          if (n) wardens = Math.max(wardens, Number(n[1]));
          log(`${sec().toFixed(2)} T ${fmt(p)} h ${r1(bot.health)} warn ${w?.[1] ?? "?"} wardens ${n?.[1] ?? 0} ${a.body.reflexes.reacting ?? (a.body.busy ? "program" : "-")}`);
        }
        tick++;
        await sleep(250);
      }
    } finally {
      over = true;
      bot.removeListener("reaction_start" as never, onStart as never);
      bot.removeListener("health", onHealth);
      bot.removeListener("message", onChat as never);
      bot._client.removeListener("sound_effect", onSound);
      bot._client.removeListener("entity_sound_effect", onEntitySound);
    }
    const seconds = sec();
    const died = deaths !== 0;
    const where = fmt(bot.entity.position);
    a.body.reflexes.stop();
    a.body.interrupt("the rep's end");
    await Promise.race([model, sleep(15000)]);
    const seen = citySightings(bot);
    const out: Outcome = {
      case: name,
      arm,
      died,
      by,
      lowest: died ? 0 : r1(lowest),
      warnings,
      shrieks,
      wardenSounds,
      wardens,
      nearestWarden: r1(nearestWarden),
      seen: `${seen.blocks} city blocks, ${seen.shriekers} shriekers, ${seen.wardens} wardens`,
      zoneAt,
      zone,
      deeper: zoneMid ? r1(atForm - nearestMid) : 0,
      nearestStart: r1(nearestStart),
      refusals,
      walked: Math.round(walked),
      where,
      seconds: r1(seconds),
      reactions: Object.entries(reactions)
        .map(([k, v]) => `${k} ${v}`)
        .join(", ")
    };
    const line = `MEASURE ${name} rep ${rep} ${JSON.stringify(out)}`;
    console.log(line);
    log(line);
    return out;
  } finally {
    ancientCityKnobs.zone = true;
    ancientCityKnobs.deepDark = false;
    setPerception(bot, OPEN);
    await ow(a, "kill @e[type=minecraft:warden]").catch(() => "");
    await ow(a, "tp {bot} 8200.5 200 8200.5").catch(() => "");
    await a.close().catch(() => undefined);
    opened.splice(opened.indexOf(a), 1);
  }
}

after(async () => {
  ancientCityKnobs.zone = true;
  ancientCityKnobs.deepDark = false;
  for (const a of opened.splice(0)) await a.close().catch(() => undefined);
  // The forceloads added: the place's box (the arena's own are removed by its close).
  const a = await openArena(`K15end${RUN}`).catch(() => null);
  if (a) {
    await unloadSite((c) => ow(a, c), readSite(SITE)).catch(() => undefined);
    await ow(a, "kill @e[type=minecraft:warden]").catch(() => "");
    await a.close().catch(() => undefined);
  }
});

test("15k: the ancient city zone at z15i-s11's real place and at the seed's city beside it, the line against the fix", { timeout: 4 * 3600_000 }, async () => {
  const all: Outcome[] = [];
  for (const name of CASES) {
    assert.ok(CASE_NAMES.includes(name), `no case ${name}`);
    for (let rep = 1; rep <= REPS; rep++) {
      const ARMS = armsOf(name);
      for (const arm of rep % 2 === 1 ? ARMS : [...ARMS].reverse()) {
        if (STOP && fs.existsSync(STOP)) {
          console.log(`STOP file ${STOP}: stopped before ${name} rep ${rep} ${arm}`);
          return;
        }
        all.push(await runRep(name, arm, rep));
      }
    }
    for (const arm of armsOf(name)) {
      const of = all.filter((o) => o.case === name && o.arm === arm);
      console.log(`SUMMARY ${name} ${arm}: ${of.length} reps, ${of.filter((o) => o.died).length} died, warnings ${of.map((o) => o.warnings).join("/")}, shrieks ${of.map((o) => o.shrieks).join("/")}, wardens ${of.map((o) => o.wardens).join("/")}, zone at ${of.map((o) => o.zoneAt).join("/")} s, deeper ${of.map((o) => o.deeper).join("/")}, nearest start ${of.map((o) => o.nearestStart).join("/")}, refusals ${of.map((o) => o.refusals).join("/")}`);
    }
  }
});

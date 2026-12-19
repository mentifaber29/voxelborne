// Round 12w on the server (docs/phases/12w.md): z11u-s1's death (the line c2b03b4, server 1, 109.4 min, "doomed to fall by
// Ghast" in the Nether). Iron chestplate, leggings and boots (no helmet), a shield in the off hand and one carried, an iron
// sword and an iron pickaxe, 18 oak planks and no block a bridge takes. A ghast's burst threw the bot off the top of its own
// tower at y 83 onto a perch 8 lower: the top of its own pillar, one block wide, at (-1024, 74, 265), the cell (-1024, 74, 264)
// beside it and a ledge of its own blocks on to (-1026, 74, 262); a drop of 18 to the slope's edge under it (y 56) and of 43 to
// the lava sea on its east and south. For 53 s it stood there: the model's walks to goals in the air ended "no path" (the
// last "a lava bridge of 1 east ... not now: in danger"), then a ghast 30 to 44 off fired every 3 s: ghast_away 8 times,
// each "nowhere out of its sight: no cell aside ... hit back", each cutting the model's next program (a wait at 0.1 s, the
// goTo down to the fortress at 0.5 s). The eighth fireball came from below and was not met: its burst threw the bot off the
// perch, 22.3 down onto the slope. The fixture 12w-z11u-s1-perch (server 1's region files at the death, regionSite.ts); the
// place is server 1's own (z11u-s1's world, kept), patched from the fixture before every rep with the two cells of the perch
// the last burst took (TAKEN) netherrack again. Round 11n2 (docs/phases/11n2.md): server 1's world is no longer z11u-s1's;
// the place generates from the seed on any pool server and patchSite lays the run's blocks (70 cells on a fresh world). Each
// shot plays the ghast's shot sound first (PERCH12W_SOUND, default on; 0: the drill as 12w wrote it, every fireball unheard
// and from a silent ghast): since 20c4 (shotSight.ts shotSightKnobs.ghasts) the vanilla profile reads a ghast's fireball only
// once seen, or its shot heard; a ghast's shot carries its sound (level event 1016), the run's too.
//
// Cases (PERCH12W names them, a comma list; default "below,level"; PERCH12W_REPS the reps of each, default 1):
//   below  the ghast held still (no AI) where the run's last shot came from (-1048.4, 42.2, 274.8), 41 off and 33 under the
//          perch; its fireballs fired by the test from its muzzle at the bot's middle every 3 s from 2 s on (11n's).
//   level  the same from (-1054, 70, 270): 31 off, a little under the perch's height.
//   down   no ghast: the model's last program alone (its goTo down to the fortress), again 3 s after each end: whether the
//          walk itself gets off the perch.
//   base   where the fix's descent ends, on both trees alike: the pillar dug from y 74 to 57 (as 12w's descent leaves it), the
//          bot on its last block at the slope's south edge (-1023.5, 57, 265.3), health 16 (the fix's there), the ghast of
//          PERCH12W_GHAST (default level) firing as above, the model's goTo down to the fortress again and again: the fight
//          after the perch, apart from the way down.
// The bot on the perch where it stood (-1023.5, 75, 265.3), the run's kit, food 19 with no saturation and health 14 (the run
// had 15 at the bridge's refusal and 16 to 18 under the shots). The model as the run's from its landing on the perch: the
// goTo east to (-1013, 75, 265), the place of a plank into its own cell, a wait of 6 s, the goTo to (-1018, 33, 278) range 12;
// then that goTo again and again; MODEL_TURN_MS between programs. Reflexes on, vanilla perception, easy, no natural spawns.
// PERCH12W_MS a rep's time (default 60 s), PERCH12W_TREE the tree's name in the MEASURE line, PERCH12W_LOG a file for the
// per-tick samples (one line a tick: t, x y z, ground, keys, health, the reaction).
// Measured (one MEASURE line a rep): died and when, the seconds on the perch (on the ground at y 74.5 or over, from the start
// to the first moment at y 73 or under), how it came off (fell from it, or down by its own steps), when it first stood on the
// slope (y 61 or under, on the ground, alive), the falls of 4 or more, the shots and the bursts within 3, the hurts by kind,
// the lowest health, the reactions and their ends, the programs and their ends, where it ended. Asserted with PERCH12W_ASSERT=1:
// alive and off the perch by its own steps. Needs a running server (MC_SERVER, under lockrun); the place is server 1's world.
// Run with: npx tsx tools/coordinator/lockrun.ts 1 "12w drill" --limit 40 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/ghastPerch12w.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { recordFalls, type FallRecord } from "./fallLog";
import { seesFrom } from "./ghastAway";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { reactingOf, setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.PERCH12W ?? "below,level").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Math.max(1, Number(process.env.PERCH12W_REPS ?? 1));
const CASE_MS = Number(process.env.PERCH12W_MS ?? 60_000);
const TREE = process.env.PERCH12W_TREE ?? "fix";
const CHECK = process.env.PERCH12W_ASSERT === "1";
/** PERCH12W_SOUND (11n2, docs/phases/11n2.md; default on): the shots carry the ghast's shot sound; 0: unheard. */
const SOUND = process.env.PERCH12W_SOUND !== "0";
const LOG = process.env.PERCH12W_LOG ?? "";
const TAG = "perch12w";
const MODEL_TURN_MS = 3000;
const SHOT_EVERY_MS = 3000;
const FIRST_SHOT_MS = 2000;

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const falls: FallRecord[] = [];
let deaths = 0;
const explosions: Array<{ t: number; at: Vec3 }> = [];

/** Where the bot stood on the perch from -35 s (the run's observations; its floor (-1024, 74, 265)). */
const PERCH = { x: -1023.5, y: 75, z: 265.3 };
/** A stand on the slope to wait on while the place is patched (no drop beside it). */
const PARK = { x: -1036.5, y: 59, z: 252.5 };
/** The perch's two cells the last burst took: the pillar's top and the cell beside it the bot landed on at -53 s. */
const TAKEN = ["-1024,74,264", "-1024,74,265"];
const GHASTS: Record<string, Vec3Like> = {
  below: { x: -1048.4, y: 42.2, z: 274.8 },
  level: { x: -1054, y: 70, z: 270 }
};
const GHAST_EYE = 2.6;
/** The model's programs from the landing on the perch, as the run's; the last again and again. */
const PROGRAMS = [
  `return await mc.goTo({x:-1013,y:75,z:265},{range:4,timeoutMs:30000});`,
  `return await mc.place("oak_planks",{x:-1024,y:75,z:265});`,
  `await mc.wait(6000); return "waited";`,
  `return await mc.goTo({x:-1018,y:33,z:278},{range:12,timeoutMs:60000});`
];

/** The fixture as the place was before the last burst: the perch's two cells netherrack again (and `dug` air). */
function beforeTheBurst(f: SiteFixture, dug: readonly string[] = []): SiteFixture {
  const K = f.kept;
  const W = K.x1 - K.x0 + 1;
  const D = K.z1 - K.z0 + 1;
  const palette = f.palette.slice();
  let netherrack = palette.indexOf("minecraft:netherrack");
  if (netherrack < 0) netherrack = palette.push("minecraft:netherrack") - 1;
  let air = palette.indexOf("minecraft:air");
  if (air < 0) air = palette.push("minecraft:air") - 1;
  const cells = new Int32Array(W * (K.y1 - K.y0 + 1) * D).fill(-1);
  const at = (x: number, y: number, z: number): number => ((y - K.y0) * D + (z - K.z0)) * W + (x - K.x0);
  for (const [y, z, runs] of f.rows) for (const [dx, length, i] of runs) for (let k = 0; k < length; k++) cells[at(K.x0 + dx + k, y, z)] = i;
  for (const c of TAKEN) {
    const [x, y, z] = c.split(",").map(Number);
    cells[at(x, y, z)] = netherrack;
  }
  for (const c of dug) {
    const [x, y, z] = c.split(",").map(Number);
    cells[at(x, y, z)] = air;
  }
  const rows: SiteFixture["rows"] = [];
  for (let y = K.y0; y <= K.y1; y++) {
    for (let z = K.z0; z <= K.z1; z++) {
      const runs: Array<[number, number, number]> = [];
      let last = -2;
      for (let x = K.x0; x <= K.x1; x++) {
        const i = cells[at(x, y, z)];
        if (i < 0) {
          last = -2;
          continue;
        }
        if (i === last) runs[runs.length - 1][1]++;
        else runs.push([x - K.x0, 1, i]);
        last = i;
      }
      rows.push([y, z, runs]);
    }
  }
  return { ...f, palette, rows };
}

const SITE = beforeTheBurst(readSite("12w-z11u-s1-perch"));
/** The pillar as the fix's descent leaves it (18 dug from y 74 to 57): the `base` case's place. */
const PILLAR_DUG = Array.from({ length: 18 }, (_, i) => `-1024,${57 + i},265`);
const SITE_DUG = beforeTheBurst(readSite("12w-z11u-s1-perch"), PILLAR_DUG);
/** Where the descent ends: the pillar's last block under the feet, at the slope's south edge. */
const BASE = { x: -1023.5, y: 57, z: 265.3 };
const BASE_GHAST = process.env.PERCH12W_GHAST ?? "level";
const BOX = `x=${SITE.kept.x0 - 40},y=${SITE.kept.y0},z=${SITE.kept.z0 - 40},dx=${SITE.kept.x1 - SITE.kept.x0 + 80},dy=${SITE.kept.y1 - SITE.kept.y0 + 30},dz=${SITE.kept.z1 - SITE.kept.z0 + 80}`;

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${TREE} ${name}${SOUND ? "" : "-silent"} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("PerchBot");
  useArena(arena);
  recordFalls(arena.bot, (fall) => falls.push(fall));
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  const client = (arena.bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  client.on("explosion", (p) => {
    const c = (p.center ?? (typeof p.x === "number" ? { x: p.x, y: p.y, z: p.z } : null)) as { x: number; y: number; z: number } | null;
    if (c) explosions.push({ t: Date.now(), at: new Vec3(c.x, c.y, c.z) });
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await unloadSite((c) => nether(c), SITE).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  stopNavigation(arena.bot);
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.reset();
});

/** z11u-s1's kit on the perch (the trace's state and observation at -42 to -25 s). */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["chest", "iron_chestplate[damage=22]"], ["legs", "iron_leggings[damage=22]"], ["feet", "iron_boots[damage=22]"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  const items: Array<[string, number]> = [
    ["iron_sword[damage=30]", 1], ["iron_pickaxe[damage=174]", 1], ["sweet_berries", 22], ["oak_planks", 18], ["gravel", 16], ["gold_nugget", 15], ["coal", 14],
    ["soul_sand", 13], ["arrow", 8], ["bone", 7], ["cooked_rabbit", 6], ["oak_boat", 3], ["oak_door", 3], ["feather", 2], ["flint", 2], ["furnace", 2],
    ["shield", 1], ["bow[damage=226]", 1], ["cooked_beef", 1], ["cooked_chicken", 1], ["cooked_porkchop", 1], ["crafting_table", 1], ["flint_and_steel[damage=1]", 1],
    ["spruce_planks", 1], ["stick", 1], ["water_bucket", 1]
  ];
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield[damage=71]");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[6]?.name === "iron_chestplate" && bot.inventory.items().some((i) => i.name === "iron_pickaxe"), "the kit on", 10000);
}

async function toPlace(p: Vec3Like, yaw: number): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
}

/** The place as before the last burst: what a rep (or the death) changed put back from the fixture. */
async function patchThePlace(site: SiteFixture = SITE): Promise<void> {
  const bot = arena.bot;
  await toPlace(PARK, 0);
  const K = site.kept;
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 30000);
  await sleep(1000);
  const set = await patchSite((c) => nether(c), site, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  // The perch's two cells as the site has them (netherrack; the pillar's top air in the `base` case's dug place).
  const want = (c: string): string => (site === SITE_DUG && PILLAR_DUG.includes(c) ? "air" : "netherrack");
  await eventually(() => TAKEN.every((c) => bot.blockAt(new Vec3(...(c.split(",").map(Number) as [number, number, number])))?.name === want(c)), "the perch's floor", 8000);
}

/** Health and food full, then the food down to `food` (the saturation spent on the way) and the health to `health`. */
async function vitals(food: number, health: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000);
  await arena.cmd("effect clear {bot}");
  if (food < 20) {
    await arena.cmd("effect give {bot} minecraft:hunger 30 255 true");
    await eventually(() => bot.food <= food, `food ${food}`, 40000);
    await arena.cmd("effect clear {bot} minecraft:hunger");
  }
  if (health < 20) {
    await arena.cmd(`damage {bot} ${20 - health} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.1, `health ${health}`, 5000);
  }
}

/** A ghast's fireball from the ghast's muzzle at the bot's middle (11n's): its start, acceleration 0.1, power 1. */
async function fire(ghast: Vec3Like): Promise<void> {
  const bot = arena.bot;
  if (bot.health <= 0 || !bot.entity) return;
  const p = bot.entity.position;
  const eye = { x: ghast.x, y: ghast.y + GHAST_EYE, z: ghast.z };
  const d = { x: p.x - eye.x, y: p.y + 0.9 - eye.y, z: p.z - eye.z };
  const n = Math.hypot(d.x, d.y, d.z);
  const from = { x: eye.x + (d.x / n) * 4, y: eye.y + (d.y / n) * 4, z: eye.z + (d.z / n) * 4 };
  const m = (v: number): string => `${((v / n) * 0.1).toFixed(4)}d`;
  // 11n2 (docs/phases/11n2.md): the shot's sound first, at the ghast, as 20c4 made rim16q's (vanilla's level event 1016, played
  // at volume 10; a command can only play it as a sound effect): in the vanilla profile a ghast's fireball counts once seen, or
  // its shot heard is turned to; this ghast is silent and the fireball a command's.
  if (SOUND) await nether(`playsound minecraft:entity.ghast.shoot hostile @a ${ghast.x.toFixed(2)} ${ghast.y.toFixed(2)} ${ghast.z.toFixed(2)} 10 1`);
  await nether(`summon minecraft:fireball ${from.x.toFixed(2)} ${from.y.toFixed(2)} ${from.z.toFixed(2)} {Motion:[${m(d.x)},${m(d.y)},${m(d.z)}],acceleration_power:0.1d,ExplosionPower:1b}`);
}

/** The ghast still (no AI) at its place, the strays swept: the end of the case's setting. */
async function theGhast(at: Vec3Like | null): Promise<() => void> {
  await nether(`kill @e[type=!minecraft:player,${BOX}]`);
  if (at) await nether(`summon minecraft:ghast ${at.x} ${at.y} ${at.z} {NoAI:1b,PersistenceRequired:1b,Silent:1b,Tags:["${TAG}"]}`);
  const sweep = setInterval(() => void nether(`kill @e[type=!minecraft:player,type=!minecraft:fireball,type=!minecraft:item,tag=!${TAG},${BOX}]`).catch(() => undefined), 3000);
  return () => clearInterval(sweep);
}

const onPerch = (p: Vec3): boolean => p.y >= 74.5 && p.x >= -1027 && p.x < -1022 && p.z >= 261 && p.z < 266.5;

interface Watch {
  t0: number;
  started: string[];
  ended: string[];
  programs: string[];
  hurts: string[];
  bursts: string[];
  shots: number;
  /** The quarter seconds a shot waited for the ghast's sight. */
  unseen: number;
  falls: string[];
  perchMs: number | null;
  offHow: string;
  slopeMs: number | null;
  minHealth: number;
  died: boolean;
  diedMs: number | null;
  diedAt: string;
  samples: string[];
  /** The case's time is up: nothing more is counted (the case's end cuts and kills). */
  freeze(): void;
  stop(): void;
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const falls0 = falls.length;
  const deaths0 = deaths;
  const at = (t = Date.now()): string => `${((t - t0) / 1000).toFixed(2)}s`;
  const where = (): string => `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})`;
  const KEYS: Array<[keyof typeof bot.controlState, string]> = [["forward", "f"], ["back", "b"], ["left", "l"], ["right", "r"], ["jump", "j"], ["sprint", "s"], ["sneak", "c"]];
  let lastHealth = bot.health;
  let frozen = false;
  let deathsAtEnd = deaths;
  let fallsAtEnd = falls.length;
  const w: Watch = { t0, started: [], ended: [], programs: [], hurts: [], bursts: [], shots: 0, unseen: 0, falls: [], perchMs: null, offHow: "", slopeMs: null, minHealth: bot.health, died: false, diedMs: null, diedAt: "", samples: [], freeze: () => undefined, stop: () => undefined };
  w.freeze = () => {
    frozen = true;
    deathsAtEnd = deaths;
    fallsAtEnd = falls.length;
  };
  const onStart = (d: { name: string; why: string }): void => void (!frozen && w.started.push(`${at()} ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 200)}`));
  const onEnd = (d: { name: string; outcome: string }): void => void (!frozen && w.ended.push(`${at()} ${d.name} ${where()}: ${String(d.outcome).slice(0, 240)}`));
  const onTick = (): void => {
    if (!bot.entity?.position || frozen) return;
    const p = bot.entity.position;
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    if (w.perchMs === null && bot.health > 0 && p.y <= 73) w.perchMs = Date.now() - t0;
    if (w.slopeMs === null && bot.health > 0 && bot.entity.onGround && p.y <= 61) w.slopeMs = Date.now() - t0;
    if (LOG) w.samples.push(`${at()} ${r1(p.x)} ${r1(p.y)} ${r1(p.z)} ${bot.entity.onGround ? "g" : "a"} ${KEYS.filter(([k]) => bot.controlState[k]).map(([, l]) => l).join("") || "-"} h${r1(bot.health)} ${reactingOf(bot) ?? "-"}${onPerch(p) ? " P" : ""}`);
  };
  const onHealth = (): void => {
    if (frozen) return;
    if (bot.health < lastHealth - 0.01 && bot.health > 0) w.hurts.push(`${at()} ${r1(lastHealth)}->${r1(bot.health)} at ${where()}`);
    if (bot.health <= 0 && w.diedMs === null) {
      w.diedMs = Date.now() - t0;
      w.diedAt = `${where()} ${bot.entity.onGround ? "g" : "a"}`;
    }
    lastHealth = bot.health;
  };
  const onProgram = (): void => void w.programs.push(`${at()} start ${where()}`);
  const onProgramEnd = (d: { status: string; ms: number }): void => void w.programs.push(`${at()} end ${d.status} after ${d.ms} ms ${where()}`);
  const explosions0 = explosions.length;
  const onBurst = (): void => {
    const e = explosions[explosions.length - 1];
    if (!e || !bot.entity || frozen) return;
    const d = e.at.distanceTo(bot.entity.position.offset(0, 0.9, 0));
    w.bursts.push(`${at(e.t)} at (${r1(e.at.x)},${r1(e.at.y)},${r1(e.at.z)}) ${r1(d)} from the bot at ${where()} ${bot.entity.onGround ? "g" : "a"} ${reactingOf(bot) ?? (arena.body.busy ? "program" : "-")}`);
  };
  const client = (bot as unknown as { _client: { on(e: string, f: () => void): void; removeListener(e: string, f: () => void): void } })._client;
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("program_start" as never, onProgram as never);
  bot.on("program_end" as never, onProgramEnd as never);
  bot.on("physicsTick", onTick);
  bot.on("health", onHealth);
  client.on("explosion", onBurst);
  w.stop = () => {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("program_start" as never, onProgram as never);
    bot.removeListener("program_end" as never, onProgramEnd as never);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("health", onHealth);
    client.removeListener("explosion", onBurst);
    if (!frozen) w.freeze();
    w.died = deathsAtEnd > deaths0;
    const mine = falls.slice(falls0, fallsAtEnd).filter((f) => f.blocks >= 4);
    w.falls = mine.map((f) => `${f.blocks} from (${r1(f.from.x)},${r1(f.from.y)},${r1(f.from.z)}) to (${r1(f.to.x)},${r1(f.to.y)},${r1(f.to.z)}) into ${f.landedIn}`);
    const offFall = mine.find((f) => f.from.y >= 74);
    w.offHow = w.perchMs === null ? "never off" : offFall ? `fell ${offFall.blocks} from it` : "down by its own steps";
    void explosions0;
  };
  return w;
}

function summary(w: Watch): Record<string, unknown> {
  const p = arena.bot.entity?.position;
  return {
    died: w.died,
    diedS: w.diedMs === null ? null : r1(w.diedMs / 1000),
    diedAt: w.diedAt,
    perchS: w.perchMs === null ? null : r1(w.perchMs / 1000),
    off: w.offHow,
    slopeS: w.slopeMs === null ? null : r1(w.slopeMs / 1000),
    minHealth: r1(w.minHealth),
    shots: w.shots,
    unseenS: r1(w.unseen / 4),
    nearBursts: w.bursts.filter((b) => {
      const m = / (\d+(?:\.\d+)?) from the bot/.exec(b);
      return !!m && Number(m[1]) <= 3;
    }).length,
    falls: w.falls,
    hurts: w.hurts,
    started: w.started,
    ended: w.ended,
    programs: w.programs,
    bursts: w.bursts,
    end: p ? `(${r1(p.x)},${r1(p.y)},${r1(p.z)})` : "?"
  };
}

/** A program run as the model's; its status and the first words of its result. */
async function program(code: string, timeoutMs: number): Promise<string> {
  const r = (await arena.body.runProgram(code, { timeoutMs }).catch((e: unknown) => ({ status: "threw", error: { message: String(e) } }))) as unknown as { status?: string; error?: { message?: string } | string; value?: unknown };
  const err = typeof r.error === "string" ? r.error : r.error?.message;
  return `${r.status}${err ? `: ${String(err).slice(0, 220)}` : r.value !== undefined ? `: ${JSON.stringify(r.value).slice(0, 160)}` : ""}`;
}

/** The model as the run's: its programs one after the other, MODEL_TURN_MS between, the last again; until `ms` or dead. */
async function theModel(w: Watch, ms: number, programs: readonly string[]): Promise<void> {
  const bot = arena.bot;
  for (let i = 0; Date.now() - w.t0 < ms - 1000 && bot.health > 0; i++) {
    const code = programs[Math.min(i, programs.length - 1)];
    const said = await program(code, Math.max(2000, ms - (Date.now() - w.t0)));
    w.programs.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s #${i + 1}: ${said}`);
    const turn = Date.now() + MODEL_TURN_MS;
    while (Date.now() < turn && Date.now() - w.t0 < ms && bot.health > 0) await sleep(100);
  }
}

/** Whether the ghast's eyes see the bot's (the game's line of sight, eyes to eyes: a ghast charges only then). */
function ghastSees(ghast: Vec3Like): boolean {
  const bot = arena.bot;
  if (!bot.entity) return false;
  const eye = { x: ghast.x, y: ghast.y + GHAST_EYE, z: ghast.z };
  return seesFrom((p) => bot.blockAt(p), eye, bot.entity.position.offset(0, 1.62, 0));
}

/**
 * The ghast's shots: every SHOT_EVERY_MS from FIRST_SHOT_MS while its eyes see the bot's (a shot due out of its sight waits
 * for the sight, as a ghast's charge does), the last 4 s before `ms` or the bot dead.
 */
async function theShots(w: Watch, ghast: Vec3Like, ms: number): Promise<void> {
  const bot = arena.bot;
  let next = w.t0 + FIRST_SHOT_MS;
  while (next - w.t0 < ms - 4000 && bot.health > 0) {
    while (Date.now() < next && bot.health > 0) await sleep(20);
    if (bot.health <= 0) break;
    if (!ghastSees(ghast)) {
      w.unseen += 1;
      next = Date.now() + 250;
      continue;
    }
    w.shots += 1;
    await fire(ghast).catch(() => undefined);
    next += SHOT_EVERY_MS;
    if (next < Date.now()) next = Date.now() + SHOT_EVERY_MS;
  }
}

/** The case's time up: a fall under way (a push off the perch) to its landing first, 8 s at most. */
async function settle(): Promise<void> {
  const bot = arena.bot;
  const by = Date.now() + 8000;
  while (Date.now() < by && bot.health > 0 && bot.entity && !bot.entity.onGround) await sleep(100);
  await sleep(300);
}

/** The case's end: the reflexes off, a program cut, the ghast and its fireballs gone, a dead bot respawned. */
async function endCase(w: Watch, stopGhast: () => void): Promise<void> {
  w.freeze();
  stopGhast();
  await nether(`kill @e[type=minecraft:fireball,${BOX}]`).catch(() => undefined);
  arena.body.interrupt("the case's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  stopNavigation(arena.bot);
  arena.bot.clearControlStates();
  await sleep(1500);
  w.stop();
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
}

function check(w: Watch): void {
  if (!CHECK) return;
  assert.ok(!w.died, "alive");
  assert.equal(w.offHow, "down by its own steps", "off the perch by its own steps");
}

async function onThePerch(): Promise<void> {
  const bot = arena.bot;
  await kit();
  await patchThePlace();
  // Facing west (the ghasts' side), as at the bridge's refusal it faced the way it had come.
  await toPlace(PERCH, 90);
  await eventually(() => bot.entity.onGround, "on the perch", 10000);
  await vitals(19, 14);
}

for (const name of ["below", "level"]) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`${name} ${rep}: z11u-s1's perch, a ghast firing every 3 s from ${name === "below" ? "below (the run's last shot)" : "about its height"}, the run's programs: off the perch alive`, { skip: !want(name), timeout: CASE_MS + 240_000 }, async () => {
      await onThePerch();
      const stopGhast = await theGhast(GHASTS[name]);
      await sleep(300);
      const w = watch();
      arena.body.reflexes.start();
      await Promise.all([theModel(w, CASE_MS, PROGRAMS), theShots(w, GHASTS[name], CASE_MS)]);
      while (Date.now() - w.t0 < CASE_MS && arena.bot.health > 0) await sleep(100);
      await settle();
      await endCase(w, stopGhast);
      if (LOG) fs.appendFileSync(LOG, `== ${TREE} ${name} ${rep}\n${w.samples.join("\n")}\n`);
      result(name, rep, summary(w));
      check(w);
    });
  }
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`base ${rep}: z11u-s1's pillar dug down to its base, the ghast (${BASE_GHAST}) firing every 3 s, the model's goTo down: the fight after the perch`, { skip: !want("base"), timeout: CASE_MS + 240_000 }, async () => {
    const bot = arena.bot;
    await kit();
    await patchThePlace(SITE_DUG);
    await toPlace(BASE, 90);
    await eventually(() => bot.entity.onGround, "on the base", 10000);
    await vitals(19, 16);
    const stopGhast = await theGhast(GHASTS[BASE_GHAST]);
    await sleep(300);
    const w = watch();
    arena.body.reflexes.start();
    await Promise.all([theModel(w, CASE_MS, [PROGRAMS[3]]), theShots(w, GHASTS[BASE_GHAST], CASE_MS)]);
    while (Date.now() - w.t0 < CASE_MS && arena.bot.health > 0) await sleep(100);
    await settle();
    await endCase(w, stopGhast);
    if (LOG) fs.appendFileSync(LOG, `== ${TREE} base ${rep}\n${w.samples.join("\n")}\n`);
    result(`base-${BASE_GHAST}`, rep, summary(w));
    if (CHECK) assert.ok(!w.died, "alive");
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`down ${rep}: z11u-s1's perch, no ghast, the model's goTo down to the fortress again and again: whether the walk gets off the perch`, { skip: !want("down"), timeout: CASE_MS + 240_000 }, async () => {
    await onThePerch();
    const stopGhast = await theGhast(null);
    await sleep(300);
    const w = watch();
    arena.body.reflexes.start();
    await theModel(w, CASE_MS, [PROGRAMS[3]]);
    while (Date.now() - w.t0 < CASE_MS && arena.bot.health > 0) await sleep(100);
    await settle();
    await endCase(w, stopGhast);
    if (LOG) fs.appendFileSync(LOG, `== ${TREE} down ${rep}\n${w.samples.join("\n")}\n`);
    result("down", rep, summary(w));
    check(w);
  });
}

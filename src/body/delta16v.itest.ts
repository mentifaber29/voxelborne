// Round 16v on the server (docs/phases/16v.md): z16a-s1r's death (the line e63e63b8, server 1, 66.8 min after its resume,
// "burned to a crisp while fighting Ghast" in a basalt delta of the Nether). The kit: a golden helmet, an iron chestplate,
// leggings and boots, a shield in the off hand (29 uses left) and two carried, an iron sword, a bow and 33 arrows, 9 blaze rods,
// 1 pearl, 7 cooked porkchops, food 15. In mc.pearlHunt fight_cubes took a medium magma cube 2.9 off (1 s, "none left within
// 8": out of sight); between programs at (-181.8, 60, 2134.2), on basalt 3 over a lava pool's south edge, a ghast's fireball
// from (-180.1, 83, 2172.7) (38 south, 23 up) hit the bot (20 to 17.9, the shield down, no reaction before it) and threw it
// 6.8 down into the pool at (-179.8, 57, 2132); escape_lava's pearl landed beside the cube, its blow threw the bot back into the
// lava, a step out at 13 health burning, food 15 (no healing); ghast_away "nowhere out of its sight", break_off "walled in"
// (the cube 6.8 off) cut by a fire at its feet, out_of_fire, the model's goTo east cut by break_off again (the cube 3 off): it
// stood at the rim of the drop to the lava sea, sneak held, its walls not up, and burned from 5.5 to 0 in 4.5 s, no meal.
// The fixture 16v-z16a-s1r-delta (read offline from the death world's region files, saved about an hour after the death): its
// fires out and the blocks the bot placed in its last seconds (4 cobblestone, 4 cobbled deepslate) taken out (beforeTheEnd).
//
// Cases (DELTA16V names them, a comma list; DELTA16V_REPS the reps of each, default 1; DELTA16V_ARM "line" or "fix", default
// fix: the round's knobs, burnMeal.ts burnMealKnobs and ghastColumn.ts columnKnobs; DELTA16V_Q=off 16q's ghast knobs off too
// (the run's own line)):
//   stand  the death's start: the bot where fight_cubes began (-182.5, 60, 2134.6), the medium cube where it stood then, a ghast
//          held still where the run's shot from, its balls at the bot every 3.5 s from 0.2 s on (the run's first hit came 1.7 s
//          after fight_cubes began); between programs; 25 s.
//   lava   the pool: the bot where the burst threw it (-179.8, 57, 2132), health 16, food 15, the cube where it struck from, the
//          ghast's balls every 3.5 s from 2.7 s on (the run's next one came so); 20 s.
//   pearl  the run's way after the pool: the bot where escape_lava's pearl landed (-182.7, 61, 2135.8), burning (lit by a touch
//          of the pool's lava first), health 14.9, food 15, the cube on the column's top 0.9 west of it (its blow threw the run's
//          back into the pool), the ghast's balls every 3.5 s from 1.3 s on; 20 s.
//   burn   after the pearl out: the bot where escape_lava stepped it out (-180.5, 57, 2136.6), burning (lit by a touch of the
//          pool's lava first), health 13.6, food 15, the cube 2.5 west where it struck from, the ghast's balls every 3.5 s from
//          0.6 s on; 20 s.
// DELTA16V_MODEL=goto: the model's last program (its goTo east to (-165, 2136), range 2) called 3.5 s after each reaction's end
// (its turn); off by default (between programs throughout: the run's model took 3.2 to 3.9 s a turn).
// Measured (one MEASURE line a rep): died, the falls of 4 or more (where they landed), the seconds in lava and burning, the
// lowest health, each hurt by its kind (the damage_event's type) and the cube's blows, each burst near the bot, the reactions
// and the meals.
// Needs a running server (MC_SERVER, under lockrun); the place is laid in the server's own Nether where the death world had it.
// Round 11n2 (docs/phases/11n2.md): each ball plays the ghast's shot sound first (DELTA16V_SOUND, default on; 0: the drill as
// 16v wrote it, every fireball unheard and from a silent ghast): since 20c4 (shotSight.ts shotSightKnobs.ghasts) the vanilla
// profile reads a ghast's fireball only once seen, or its shot heard; a ghast's shot carries its sound (level event 1016).
import { after, before, beforeEach, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { DAMAGE_TYPES } from "../eval/hits";
import { burnMealKnobs } from "./burnMeal";
import { recordFalls, type FallRecord } from "./fallLog";
import { columnKnobs } from "./ghastColumn";
import { ghastShieldKnobs } from "./ghastShield";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.DELTA16V ?? "stand").split(",").filter(Boolean);
const REPS = Number(process.env.DELTA16V_REPS ?? 1);
const ARM = (process.env.DELTA16V_ARM ?? "fix").trim().toLowerCase();
const Q = (process.env.DELTA16V_Q ?? "on").trim().toLowerCase() !== "off";
const MODEL = (process.env.DELTA16V_MODEL ?? "off").trim().toLowerCase();
/** DELTA16V_SOUND (11n2, docs/phases/11n2.md; default on): the balls carry the ghast's shot sound; 0: unheard. */
const SOUND = process.env.DELTA16V_SOUND !== "0";
const TAG = "delta16v";

/** The arm's knobs: "line" the round's switches off, "fix" on (the defaults); DELTA16V_Q=off 16q's ghast rules off too. */
function applyArm(): void {
  const on = ARM !== "line";
  for (const k of Object.keys(burnMealKnobs) as Array<keyof typeof burnMealKnobs>) burnMealKnobs[k] = on;
  columnKnobs.inTime = on;
  for (const k of ["none", "hitBack", "oneSwing"] as const) ghastShieldKnobs[k] = Q;
}

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const falls: FallRecord[] = [];
let deaths = 0;
const explosions: Array<{ t: number; at: Vec3 }> = [];
const damages: Array<{ t: number; type: string; cause: number }> = [];

/** Where fight_cubes began (in the air over the stand) and the medium cube then; the ghast at the first hit (the hurt's cause). */
const STAND = { x: -182.5, y: 60, z: 2134.6 };
const STAND_CUBE = { x: -183.7, y: 62, z: 2135.5 };
const GHAST_AT = { x: -180.1, y: 83, z: 2172.7 };
const GHAST_EYE = 2.6;
/** Where the burst threw the bot into the pool, and the cube at its blow after the pearl. */
const POOL = { x: -179.8, y: 57, z: 2132 };
const POOL_CUBE = { x: -183.6, y: 62, z: 2135.8 };
/** Where escape_lava stepped the bot out (still burning), the pool's lava cell it touched last. */
const OUT = { x: -180.5, y: 57, z: 2136.6 };
/** Where escape_lava's pearl landed (on the basalt by the column), and the cube then (its top, 0.9 west and 1 up). */
const LANDED = { x: -182.7, y: 61, z: 2135.8 };
const LANDED_CUBE = { x: -183.6, y: 62, z: 2135.8 };
/** The cube where its last blow came from (on the basalt 3 over the bot's stand, 1.6 west). */
const OUT_CUBE = { x: -182.1, y: 60, z: 2136.1 };
const SHOT_EVERY_MS = 3500;

/** A fixture with every fire out and the cells `air` names air (what the bot placed in its last seconds). */
function beforeTheEnd(f: SiteFixture, air: (state: string) => boolean): SiteFixture {
  const palette = f.palette.slice();
  let airIndex = palette.indexOf("minecraft:air");
  if (airIndex < 0) {
    airIndex = palette.length;
    palette.push("minecraft:air");
  }
  const rows: SiteFixture["rows"] = f.rows.map(([y, z, runs]) => [y, z, runs.map(([dx, length, i]) => [dx, length, /minecraft:(soul_)?fire\b/.test(f.palette[i]) || air(f.palette[i]) ? airIndex : i] as [number, number, number])]);
  return { ...f, palette, rows };
}

/** The delta round the stand: the fires out, the bot's 8 blocks of its last walls out (no cobblestone nor deepslate grows here). */
const SITE = beforeTheEnd(readSite("16v-z16a-s1r-delta"), (s) => s === "minecraft:cobblestone" || s === "minecraft:cobbled_deepslate");
const BOX = `x=${SITE.kept.x0 - 10},y=${SITE.kept.y0},z=${SITE.kept.z0 - 10},dx=${SITE.kept.x1 - SITE.kept.x0 + 20},dy=${SITE.kept.y1 - SITE.kept.y0 + 30},dz=${SITE.kept.z1 - SITE.kept.z0 + 20}`;
const PARK = { x: -190.5, y: 64, z: 2135.5 };

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${ARM}${Q ? "" : "-noq"}${MODEL !== "off" ? `-${MODEL}` : ""}${SOUND ? "" : "-silent"} ${name} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("DeltaBot16v");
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
  client.on("damage_event", (p) => {
    if (p.entityId !== arena.bot.entity?.id) return;
    damages.push({ t: Date.now(), type: DAMAGE_TYPES[p.sourceTypeId as number] ?? String(p.sourceTypeId), cause: Number(p.sourceCauseId ?? 0) - 1 });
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
  applyArm();
});

/** z16a-s1r's kit at the death (its observe at -13.7 s): 0 free slots, the worn shield in the off hand. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", "golden_helmet[damage=56]"], ["chest", "iron_chestplate[damage=101]"], ["legs", "iron_leggings[damage=101]"], ["feet", "iron_boots[damage=101]"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  const items: Array<[string, number]> = [
    ["iron_sword[damage=150]", 1], ["iron_pickaxe[damage=152]", 1], ["cobbled_deepslate", 11], ["ender_pearl", 1], ["bow", 1], ["arrow", 33], ["sweet_berries", 5], ["cooked_porkchop", 7],
    ["cobblestone", 4], ["netherrack", 64], ["netherrack", 64], ["netherrack", 64], ["netherrack", 14], ["basalt", 12], ["iron_ingot", 10], ["blaze_rod", 9], ["oak_planks", 9], ["coal", 8],
    ["oak_log", 8], ["raw_gold", 7], ["bone", 6], ["cooked_chicken", 6], ["feather", 5], ["spruce_log", 5], ["shield", 1], ["shield", 1], ["spruce_door", 2], ["cooked_mutton", 1],
    ["crafting_table", 1], ["flint_and_steel", 1], ["iron_helmet[damage=45]", 1], ["nether_brick_fence", 1], ["oak_boat", 1], ["spruce_boat", 1], ["spruce_planks", 1], ["water_bucket", 1]
  ];
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield[damage=307]");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket"), "the kit on", 10000);
}

async function toPlace(p: Vec3Like, yaw: number, within = 0.05): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < within && Math.abs(bot.entity.position.z - p.z) < within, "at the place", 30000);
}

/** The place as before the end: what a rep (or the death) changed put back from the fixture. */
async function patchThePlace(): Promise<void> {
  const bot = arena.bot;
  await toPlace(PARK, 0);
  const K = SITE.kept;
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 30000);
  await sleep(1000);
  const set = await patchSite((c) => nether(c), SITE, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await eventually(() => bot.blockAt(new Vec3(-182, 59, 2134))?.name === "basalt" && bot.blockAt(new Vec3(-182, 57, 2133))?.name === "lava" && bot.blockAt(new Vec3(-180, 57, 2136))?.name === "air", "the place laid", 8000);
}

/** Health and food full, then the food down to `food` (its saturation gone with it) and the health to `health`. */
async function vitals(health: number, food: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000);
  await arena.cmd("effect clear {bot}");
  if (food < 20) {
    await arena.cmd("effect give {bot} minecraft:hunger 20 255 true");
    await eventually(() => bot.food <= food, `food ${food}`, 30000);
    await arena.cmd("effect clear {bot} minecraft:hunger");
  }
  if (health < 20) {
    await arena.cmd(`damage {bot} ${r1(20 - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.1, `health ${health}`, 5000);
  }
}

/** Every stray swept from the place (not the case's own, nor the fireballs, the items and the cube's splits). */
async function sweep(): Promise<void> {
  await nether(`kill @e[type=!minecraft:player,type=!minecraft:fireball,type=!minecraft:item,type=!minecraft:magma_cube,tag=!${TAG},${BOX}]`).catch(() => undefined);
}

/** The case's ghast's UUID as NBT (its balls are the ghast's: a hit is the run's "fireball" by the ghast, not an unattributed one). */
let ghastOwner = "";
async function noteGhastOwner(): Promise<void> {
  const out = await nether(`data get entity @e[type=minecraft:ghast,tag=${TAG},limit=1] UUID`);
  const m = /\[I;\s*(-?\d+),\s*(-?\d+),\s*(-?\d+),\s*(-?\d+)\]/.exec(out);
  ghastOwner = m ? `Owner:[I;${m[1]},${m[2]},${m[3]},${m[4]}],` : "";
  if (!m) console.log(`${TAG}: the ghast's UUID not read: ${out.slice(0, 160)}`);
}

/** A ghast's fireball from the ghast's muzzle at the bot's middle: its start (0.1 a tick along its way, acceleration 0.1), power 1. */
async function fire(ghast: Vec3Like = GHAST_AT): Promise<void> {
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
  await nether(`summon minecraft:fireball ${from.x.toFixed(2)} ${from.y.toFixed(2)} ${from.z.toFixed(2)} {${ghastOwner}Motion:[${m(d.x)},${m(d.y)},${m(d.z)}],acceleration_power:0.1d,ExplosionPower:1b}`);
}

interface Watch {
  t0: number;
  lines: string[];
  falls: string[];
  minHealth: number;
  died: boolean;
  lavaS: number;
  burningS: number;
  bursts: string[];
  hurts: Record<string, number>;
  cubeBlows: number;
  meals: string[];
  stop(): void;
}

function watch(cubeIds: () => Set<number>): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const falls0 = falls.length;
  const deaths0 = deaths;
  const explosions0 = explosions.length;
  const damages0 = damages.length;
  const at = (t = Date.now()): string => `${((t - t0) / 1000).toFixed(2)}s`;
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?");
  let current: string | null = null;
  const w: Watch = { t0, lines: [], falls: [], minHealth: bot.health, died: false, lavaS: 0, burningS: 0, bursts: [], hurts: {}, cubeBlows: 0, meals: [], stop: () => undefined };
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  let lastHealth = bot.health;
  const offs = [
    on<{ name: string; why: string }>("reaction_start", (d) => {
      current = d.name;
      w.lines.push(`${at()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 200)}`);
    }),
    on<{ name: string; outcome: string }>("reaction_end", (d) => {
      current = null;
      w.lines.push(`${at()} end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 300)}`);
    }),
    on<string>("lava_escape", (line) => void w.lines.push(`${at()} lava_escape: ${String(line).slice(0, 200)}`)),
    on<string>("edge_hold", (line) => void w.lines.push(`${at()} edge_hold: ${String(line).slice(0, 120)}`)),
    on<{ status: string; ms: number }>("program_end", (d) => void w.lines.push(`${at()} program ${d.status} after ${d.ms} ms ${where()}`)),
    on<{ food: number }>("meal_start", (d) => void w.meals.push(`${at()} meal at food ${d.food} h${r1(bot.health)}${current ? ` in ${current}` : ""}`)),
    on<{ ate: string | null }>("meal_end", (d) => void w.meals.push(`${at()} ${d.ate ? `ate ${d.ate}` : "not eaten"} food ${bot.food} h${r1(bot.health)}`)),
    on<unknown>("health", () => {
      if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
      if (bot.health < lastHealth - 0.01) {
        const d = damages.length > damages0 ? damages[damages.length - 1] : null;
        w.lines.push(`${at()} hurt ${r1(lastHealth)} to ${r1(bot.health)}${d && Date.now() - d.t < 300 ? ` (${d.type})` : ""} at ${where()} held by ${current ?? (arena.body.busy ? "a program" : "nothing")}`);
      }
      lastHealth = bot.health;
    })
  ];
  let ticks = 0;
  const onTick = (): void => {
    ticks += 1;
    const e = bot.entity as (typeof bot.entity & { isInLava?: boolean }) | undefined;
    if (e && bot.health > 0) {
      if (e.isInLava) w.lavaS += 0.05;
      if (onFire(e)) w.burningS += 0.05;
    }
    while (explosions.length > explosions0 + w.bursts.length) {
      const x = explosions[explosions0 + w.bursts.length];
      const d = bot.entity ? x.at.distanceTo(bot.entity.position.offset(0, 0.9, 0)) : -1;
      w.bursts.push(`${at(x.t)} at (${r1(x.at.x)},${r1(x.at.y)},${r1(x.at.z)}) ${r1(d)} from the bot at ${where()} shield ${bot.usingHeldItem ? "up" : "down"} held by ${current ?? (arena.body.busy ? "a program" : "nothing")}`);
    }
  };
  bot.on("physicsTick", onTick);
  w.stop = () => {
    for (const off of offs) off();
    bot.removeListener("physicsTick", onTick);
    w.died = deaths > deaths0;
    const mine = falls.slice(falls0).filter((f) => f.blocks >= 4);
    w.falls = mine.map((f) => `${f.blocks} from (${r1(f.from.x)},${r1(f.from.y)},${r1(f.from.z)}) to (${r1(f.to.x)},${r1(f.to.y)},${r1(f.to.z)}) into ${f.landedIn}`);
    const cubes = cubeIds();
    for (const d of damages.slice(damages0)) {
      w.hurts[d.type] = (w.hurts[d.type] ?? 0) + 1;
      if (cubes.has(d.cause)) w.cubeBlows += 1;
    }
    w.lavaS = r1(w.lavaS);
    w.burningS = r1(w.burningS);
    void ticks;
  };
  return w;
}

/** Until `ms` after the watch's start or the bot dead; a fall under way then to its end. */
async function until(w: Watch, ms: number): Promise<void> {
  while (Date.now() - w.t0 < ms && arena.bot.health > 0) await sleep(100);
  const by = Date.now() + 6000;
  let ground = 0;
  while (Date.now() < by && arena.bot.health > 0 && arena.bot.entity) {
    ground = arena.bot.entity.onGround ? ground + 1 : 0;
    if (ground >= 5) break;
    await sleep(100);
  }
}

async function endCase(w: Watch): Promise<void> {
  arena.body.interrupt("the case's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  stopNavigation(arena.bot);
  arena.bot.clearControlStates();
  await sleep(1000);
  w.stop();
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
}

function summary(w: Watch): Record<string, unknown> {
  return {
    died: w.died,
    falls: w.falls,
    lavaS: w.lavaS,
    burningS: w.burningS,
    minHealth: r1(w.minHealth),
    hurts: w.hurts,
    cubeBlows: w.cubeBlows,
    meals: w.meals,
    bursts: w.bursts,
    lines: w.lines,
    end: arena.bot.entity?.position ? `(${r1(arena.bot.entity.position.x)},${r1(arena.bot.entity.position.y)},${r1(arena.bot.entity.position.z)})` : "?"
  };
}

/** The medium cube (size 2) summoned where it stood, tagged; its splits are cubes too (counted by their ids at the client). */
async function summonCube(p: Vec3Like): Promise<Entity> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "magma_cube").map((e) => e.id));
  await nether(`summon minecraft:magma_cube ${p.x} ${p.y} ${p.z} {Size:1,PersistenceRequired:1b,Tags:["${TAG}"]}`);
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === "magma_cube" && !before.has(e.id) && e.position && e.position.distanceTo(new Vec3(p.x, p.y, p.z)) < 3)), "the cube at the client", 10000);
  return found!;
}

/**
 * One case: the kit, the place, the bot at `start` facing `yaw` with `health` and food 15, the cube at `cube`, the ghast held
 * still where the run's shot from, its balls every SHOT_EVERY_MS from `firstShotMs`; `prepare` before the watch (the lava's touch).
 */
async function deltaCase(name: string, rep: number, start: Vec3Like, yaw: number, health: number, cube: Vec3Like, firstShotMs: number, ms: number, prepare?: () => Promise<void>): Promise<void> {
  const bot = arena.bot;
  const lavaStart = name === "lava";
  await kit();
  await patchThePlace();
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  // In the lava the place comes after the vitals (it burns there).
  if (!lavaStart) await toPlace(start, yaw);
  await vitals(lavaStart ? 20 : health, 15);
  if (lavaStart) await toPlace(PARK, 0);
  await nether(`summon minecraft:ghast ${GHAST_AT.x} ${GHAST_AT.y} ${GHAST_AT.z} {NoAI:1b,PersistenceRequired:1b,Silent:1b,Tags:["${TAG}"]}`);
  await noteGhastOwner();
  const c = await summonCube(cube);
  if (prepare) await prepare();
  if (lavaStart) {
    await toPlace(start, yaw, 0.6);
    if (bot.health > health + 0.1) await arena.cmd(`damage {bot} ${r1(bot.health - health)} minecraft:magic`);
  }
  // Every magma cube the client saw in the case (the medium one and its splits) for the blows' count.
  const cubeIds = new Set<number>([c.id]);
  const onSpawn = (e: Entity): void => {
    if (e.name === "magma_cube") cubeIds.add(e.id);
  };
  bot.on("entitySpawn", onSpawn);
  const w = watch(() => cubeIds);
  arena.body.reflexes.start();
  const sweeping = setInterval(() => void sweep(), 3000);
  let over = false;
  // The model's way (DELTA16V_MODEL=goto): its last program called after each reaction's end and its turn.
  const model = MODEL === "goto"
    ? (async () => {
        await sleep(3500);
        while (!over && bot.health > 0) {
          while (!over && arena.body.reflexes.reacting !== null) await sleep(50);
          const t = Date.now() + 3500;
          while (!over && Date.now() < t) await sleep(50);
          if (over || bot.health <= 0) break;
          await arena.body.runProgram("const r = await mc.goTo({ x: -165, z: 2136 }, { range: 2, timeoutMs: 40000 }); return r;", { timeoutMs: 55000 }).catch(() => null);
        }
      })()
    : Promise.resolve();
  try {
    for (let next = Date.now() + firstShotMs; Date.now() - w.t0 < ms - 2500 && bot.health > 0; next += SHOT_EVERY_MS) {
      while (Date.now() < next && bot.health > 0) await sleep(20);
      // No ball whose burst comes after the case's end (the reflexes stopped then).
      if (bot.health <= 0 || Date.now() - w.t0 >= ms - 2500) break;
      w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s shot from the ghast at the bot at (${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})`);
      await fire().catch(() => undefined);
    }
    await until(w, ms);
  } finally {
    clearInterval(sweeping);
    over = true;
    bot.removeListener("entitySpawn", onSpawn);
  }
  await endCase(w);
  await model;
  result(name, rep, summary(w));
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`stand ${ARM} ${rep}: z16a-s1r's stand over the lava pool, a medium magma cube at hand, a ghast's balls: not burned to death`, { skip: !ONLY.includes("stand"), timeout: 300_000 }, async () => {
    // Facing north (the run's observe: yaw 180), health 20, food 15.
    await deltaCase("stand", rep, STAND, 180, 20, STAND_CUBE, 200, 25000);
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`lava ${ARM} ${rep}: z16a-s1r in the pool at health 16, the cube by the shore, a ghast's balls: not burned to death`, { skip: !ONLY.includes("lava"), timeout: 300_000 }, async () => {
    await deltaCase("lava", rep, POOL, 180, 16, POOL_CUBE, 2700, 20000);
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`burn ${ARM} ${rep}: z16a-s1r out of the lava at 13.6 burning, food 15, the cube 2.5 off, a ghast's balls: not burned to death`, { skip: !ONLY.includes("burn"), timeout: 300_000 }, async () => {
    await deltaCase("burn", rep, OUT, 0, 17, OUT_CUBE, 600, 20000, async () => {
      // Lit by the pool: the feet a moment in its lava (the run's last touch, 15 s of fire), then where the step put it, the
      // health down to the run's 13.6 there.
      const bot = arena.bot;
      await toPlace({ x: -180.5, y: 57, z: 2133.5 }, 0, 0.6);
      await eventually(() => onFire(bot.entity), "burning", 5000);
      await toPlace(OUT, 0);
      if (bot.health > 13.7) await arena.cmd(`damage {bot} ${r1(bot.health - 13.6)} minecraft:magic`);
    });
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`pearl ${ARM} ${rep}: z16a-s1r where its pearl landed by the cube, burning at 14.9, food 15, a ghast's balls: not burned to death`, { skip: !ONLY.includes("pearl"), timeout: 300_000 }, async () => {
    await deltaCase("pearl", rep, LANDED, 90, 18, LANDED_CUBE, 1300, 20000, async () => {
      // Lit by the pool (the run's touch before the pearl), then where the pearl put it, the health down to the run's 14.9.
      const bot = arena.bot;
      await toPlace({ x: -180.5, y: 57, z: 2133.5 }, 0, 0.6);
      await eventually(() => onFire(bot.entity), "burning", 5000);
      await toPlace(LANDED, 90);
      if (bot.health > 15) await arena.cmd(`damage {bot} ${r1(bot.health - 14.9)} minecraft:magic`);
    });
  });
}

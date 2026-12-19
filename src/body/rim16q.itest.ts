// Round 16q on the server (docs/phases/16q.md): z16g-s8's death (the line ad423e5a, server 8, 107.8 min, "doomed to fall by
// Enderman" in the Nether). The kit: a golden helmet, an iron chestplate, leggings and boots, a shield in the off hand and two
// carried, two iron swords, 7 blaze rods, 1 pearl, no bow. In mc.pearlHunt on the warped forest's rim at y 85 (the feet at 86) a
// ghast west of it shot three fireballs: the first met the shield raised, the second (shield down) threw the bot from (1012.1,
// 86, -2144.9) 2.1 east to the rim's last cell (1014.2, 86, -2145.1), where it stood 2.5 s, no key held; the third (shield down)
// threw it 4.3 east off the rim, 11.9 down onto a warped fungus's cap at y 76 (20 to 12). The cap hangs 21 over the floor below:
// an enderman (18031) on it struck, the defend fought it and was cut at 11 (the cut at 12); a blow in the hand-over pushed the
// bot north to the cap's rim (1018.5, 77, -2146.7); fight_close fought it there ("within reach, fought rather than hidden from":
// no step, 10l's no move with an enderman about), the shield down at its blow 7.1 to 4.9, which pushed the bot over the rim:
// 21.6 down, dead. The fixture 16q-z16g-s8-rim (read offline from the death world's region files); the walk's floor the bursts
// took laid again as nylium, the fires out (beforeTheBursts).
//
// Cases (RIM16Q names them, a comma list; RIM16Q_REPS the reps of each, default 1; RIM16Q_ARM "line" or "fix", default fix:
// the round's knobs, enderRim.ts enderRimKnobs and ghastShield.ts ghastShieldKnobs; RIM16Q_GHAST a comma list of the ghast's
// switches to have on, the rest off, in place of the arm's: none, hitBack, oneSwing; RIM16Q_REGEN=on the cap's
// cases with the game's regeneration, off by default: the run's health fell 12.5 to 4.9 in 7 s):
//   rim    the death's last moment: the bot on the cap's rim where fight_close began, health 9 (food 20), the enderman angry at
//          hand 1.5 south of it where the run's stood: the low-health fight (fight_close) from there; 25 s.
//   land   the cap from the defend's start: the bot where the fall put it (1018.6, 77, -2144.7), health 12.5, the enderman angry
//          at hand 0.85 south (RIM16Q_STALL_MS: the event loop held so long at the defend's start, the run's 1347 ms; in the drill
//          the defend blocked every blow either way, so the hand-over is "near"): the defend; 30 s.
//   near   the hand-over: the bot where the defend's open blow left it at its cut (1018.5, 77, -2145.7), 1.3 from the rim, health
//          10.9, the enderman angry at hand 1.5 south: the low-health fight (fight_close) from there; 25 s.
//   duel   z16c-s3 (the second death, the ghast rules only): the bot at its last stand on a netherrack rim over the lava lake
//          (67.6, 38, -200.5; 1.5 south and 2.5 east the drop onto the lava), no pickaxe, health 17.5, food 17, a ghast held still
//          where its last shot came from (12 below, 43 north), its shots every 3 s from 1 s on, the model's goTo west out of its
//          sight called again 3.5 s after each end (its turn); 30 s (RIM16Q_DUEL_MS).
//   pin    z16c-s3's last 20 s: the same stand and ghast, between programs (the model's turns), the run's count of 12b's "no way
//          out" noted before (two hits by the ghast, two dodges), its shots every 3 s from 1 s on; 18 s (RIM16Q_PIN_MS).
//   walkout z16c-s3's repeated cuts: the same stand and ghast, the count noted as in "pin", the model's third goTo west (35, -200)
//          through the ridge (its walk digs netherrack by hand) called again 3.5 s after each end; 30 s: the cuts of the walk.
//   walk   the ghast's part: the bot on the rim's walk where the second shot hit (1012.1, 86, -2144.9), mc.pearlHunt as the run's,
//          a ghast held still where the run's fired from, its shots at the bot every 3.2 s from 1 s on (the run's second and
//          third 3.2 s apart); 18 s.
// Measured (one MEASURE line a rep): died, the falls of 4 or more (from where, how deep), the lowest health, the enderman killed
// and when, the stands stepped to (push_stand), each burst (where, the shield, what held the bot), the reactions, the hunt's lines.
// 20c5 (docs/phases/20c5.md): RIM16Q_LOOKPAUSE "on" or "off" sets shotSight.ts shotSightKnobs.lookPause (off: 20c4's cut of a
// program standing at a ghast's shot heard; unset: the knob's default); the turns at a shot heard and the look round's holds
// ("sound_turn") are in the lines, and the program cases (walk, duel, walkout) count each program's end ("programs": every one a
// result handed to the model; "turnCuts" the cuts for the turn toward a shot heard, "reflexCuts" those of a reaction).
// 20c5's follow-up: RIM16Q_SWINGLOG=on adds to the walk's MEASURE line "swings": each fireball's places from the server (the
// client's time, its distance from the eyes, its motion's way "in" toward the eyes or "off" away), its velocity packets, each
// swing at it (the place the hit back reckoned, its distance) and its end, for the hit back's misses. RIM16Q_ANSWERWAY,
// RIM16Q_HELDWALK, RIM16Q_UNSEEN "on" or "off" set ghastShield.ts ghastShieldKnobs.answerWay, shotSight.ts shotSightKnobs.heldWalk
// and unseenInView; unset, they follow RIM16Q_LOOKPAUSE (off: the line, main as merged). The swing log has each fireball's coming
// into the view and going out of it too ("inview", "outview", the body's yaw).
// Needs a running server (MC_SERVER, under lockrun); the place is laid in the server's own Nether where the death world had it.
import { after, before, beforeEach, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { enderRimKnobs } from "./enderRim";
import { recordFalls, type FallRecord } from "./fallLog";
import { goesOffAway } from "./ghastHitBack";
import { FIREBALL_TYPE_ID, noteGhastDodge, pinnedByGhast, watchGhastFire } from "./ghastPin";
import { ghastShieldKnobs } from "./ghastShield";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { projectileInView, shotSightKnobs } from "./shotSight";
import { deathOf } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.RIM16Q ?? "rim").split(",").filter(Boolean);
const REPS = Number(process.env.RIM16Q_REPS ?? 1);
const ARM = (process.env.RIM16Q_ARM ?? "fix").trim().toLowerCase();
const TAG = "rim16q";

/** The arm's knobs: "line" every switch of the round off, "fix" on (the defaults). */
function applyArm(): void {
  const on = ARM !== "line";
  enderRimKnobs.step = on;
  // RIM16Q_GHAST: the ghast's switches on by name, a comma list (none, hitBack, oneSwing), the rest off; else as the arm.
  const ghast = (process.env.RIM16Q_GHAST ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  for (const k of ["none", "hitBack", "oneSwing"] as const) ghastShieldKnobs[k] = ghast.length > 0 ? ghast.includes(k) : on;
  // 20c5: RIM16Q_LOOKPAUSE (on, off; unset the default).
  const pause = (process.env.RIM16Q_LOOKPAUSE ?? "").trim().toLowerCase();
  shotSightKnobs.lookPause = pause === "" ? LOOK_PAUSE_DEFAULT : pause === "on";
  // 20c5's follow-up: RIM16Q_ANSWERWAY, RIM16Q_HELDWALK, RIM16Q_UNSEEN (on, off; unset: as lookPause).
  const knob = (name: string): boolean => {
    const v = (process.env[name] ?? "").trim().toLowerCase();
    return v === "" ? shotSightKnobs.lookPause : v === "on";
  };
  ghastShieldKnobs.answerWay = knob("RIM16Q_ANSWERWAY");
  shotSightKnobs.heldWalk = knob("RIM16Q_HELDWALK");
  shotSightKnobs.unseenInView = knob("RIM16Q_UNSEEN");
}
const LOOK_PAUSE_DEFAULT = shotSightKnobs.lookPause;

/** 20c5: a program's end as the model gets it (each a result handed back: a model call), and what cut it. */
interface ProgramEnds {
  programs: string[];
  turnCuts: number;
  reflexCuts: number;
}
function programEnds(): ProgramEnds {
  return { programs: [], turnCuts: 0, reflexCuts: 0 };
}
function noteProgramEnd(ends: ProgramEnds, t0: number, r: { status: string; error?: { message: string } } | null): void {
  if (!r) return;
  const why = r.status === "interrupted" ? (r.error?.message ?? "").replace(/^the program was interrupted: /, "") : "";
  if (/shot heard .* out of the view: the turn toward it/.test(why)) ends.turnCuts += 1;
  else if (why.startsWith("reflex ")) ends.reflexCuts += 1;
  ends.programs.push(`${((Date.now() - t0) / 1000).toFixed(2)}s ${r.status}${why ? `: ${why.slice(0, 120)}` : ""}`);
}

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;

/**
 * 20c5's follow-up (RIM16Q_SWINGLOG): the fireballs' places from the server and the swings at them, by the client's clock from
 * t0; returns the undo. A measurement only (bot.attack wrapped, listeners), nothing decided by it.
 */
function logSwings(t0: number, out: string[]): () => void {
  const bot = arena.bot;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(3)}`;
  const eyes = (): Vec3 => bot.entity.position.offset(0, bot.controlState.sneak ? 1.27 : 1.62, 0);
  const d = (p: Vec3): string => (bot.entity ? p.offset(0, 0.5, 0).distanceTo(eyes()).toFixed(2) : "?");
  const push = (s: string): void => void (out.length < 400 && out.push(s));
  const attack = bot.attack.bind(bot);
  (bot as unknown as { attack: typeof bot.attack }).attack = ((target: Entity, swing?: boolean) => {
    if (target?.name === "fireball") push(`${at()} swing #${target.id} reckoned d ${d(target.position)}`);
    return (attack as (t: Entity, s?: boolean) => unknown)(target, swing);
  }) as typeof bot.attack;
  const onSpawn = (e: Entity): void => {
    if (e.name === "fireball" && e.position) push(`${at()} spawn #${e.id} d ${d(e.position)}`);
  };
  const onMoved = (e: Entity): void => {
    if (e.name === "fireball" && e.position) push(`${at()} upd #${e.id} d ${d(e.position)} ${goesOffAway(e.velocity, e.position, eyes()) ? "off" : "in"}`);
  };
  const onGone = (e: Entity): void => {
    if (e.name === "fireball") push(`${at()} gone #${e.id} d ${e.position ? d(e.position) : "?"}`);
  };
  const client = (bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void; removeListener(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  const onVelocity = (p: Record<string, unknown>): void => {
    const e = bot.entities[p.entityId as number];
    if (e?.name === "fireball") push(`${at()} vel #${e.id}`);
  };
  // Each fireball's coming into the view and going out of it (shotSight.ts projectileInView), the body's yaw then.
  const inView = new Map<number, boolean>();
  const onTick = (): void => {
    for (const e of Object.values(bot.entities) as Entity[]) {
      if (e.name !== "fireball" || !e.position) continue;
      const now = projectileInView(bot, e);
      if (inView.get(e.id) === now) continue;
      inView.set(e.id, now);
      push(`${at()} ${now ? "inview" : "outview"} #${e.id} d ${d(e.position)} yaw ${Math.round((bot.entity.yaw * 180) / Math.PI)}`);
    }
  };
  bot.on("entitySpawn", onSpawn);
  bot.on("entityMoved", onMoved);
  bot.on("entityGone", onGone);
  bot.on("physicsTick", onTick);
  client.on("entity_velocity", onVelocity);
  return () => {
    bot.removeListener("physicsTick", onTick);
    (bot as unknown as { attack: typeof bot.attack }).attack = attack as typeof bot.attack;
    bot.removeListener("entitySpawn", onSpawn);
    bot.removeListener("entityMoved", onMoved);
    bot.removeListener("entityGone", onGone);
    client.removeListener("entity_velocity", onVelocity);
  };
}
const falls: FallRecord[] = [];
let deaths = 0;
const explosions: Array<{ t: number; at: Vec3 }> = [];

/** Where the run's fight_close began (the cap's north rim) and the enderman then. */
const RIM = { x: 1018.5, y: 77, z: -2146.7 };
const RIM_ENDER = { x: 1018.5, y: 77, z: -2145.2 };
/** Where the fall put the bot on the cap (the defend's start) and the enderman then. */
const LAND = { x: 1018.6, y: 77, z: -2144.7 };
const LAND_ENDER = { x: 1018.3, y: 77, z: -2143.9 };
/** Where the defend's open blow left the bot at its cut (health 10.9, 1.3 from the rim), the enderman at hand south of it. */
const NEAR = { x: 1018.5, y: 77, z: -2145.7 };
const NEAR_ENDER = { x: 1018.5, y: 77, z: -2144.2 };
/** Where the run's second shot hit the bot on the rim's walk, and the run's ghast at the third shot (its eyes 2.6 over it). */
const WALK = { x: 1012.1, y: 86, z: -2144.9 };
const GHAST_AT = { x: 968.5, y: 86.7, z: -2144.3 };
const GHAST_EYE = 2.6;
/** RIM16Q_STALL_MS: the event loop held at the defend's start in "land" (the run's 1347 ms; 0: none). */
const STALL_MS = Number(process.env.RIM16Q_STALL_MS ?? 0);
/** RIM16Q_DUEL_MS: the duel's length. */
const DUEL_MS = Number(process.env.RIM16Q_DUEL_MS ?? 30000);
/** RIM16Q_PIN_MS: the pinned case's length (12b's count lasts 20 s). */
const PIN_MS = Number(process.env.RIM16Q_PIN_MS ?? 18000);
const REGEN = (process.env.RIM16Q_REGEN ?? "off").trim().toLowerCase() === "on";
/** The model's turn before the hunt is called again (a reflex cut it). */
const HUNT_AGAIN_MS = 1500;
const HUNT = "const r = await mc.pearlHunt({pearls:12, minutes:8}); log(r.stoppedBecause, r.gained, r.fights, r.next); return r.stoppedBecause;";

/** A fixture with every fire out and `restore` laying again what the bursts took (it gets the cells, a state's index, a solid test). */
function beforeTheBursts(f: SiteFixture, restore: (cells: Int32Array, at: (x: number, y: number, z: number) => number, index: (state: string) => number, solid: (i: number) => boolean) => void): SiteFixture {
  const K = f.kept;
  const W = K.x1 - K.x0 + 1;
  const D = K.z1 - K.z0 + 1;
  const palette = f.palette.slice();
  const index = (state: string): number => {
    let i = palette.indexOf(state);
    if (i < 0) {
      i = palette.length;
      palette.push(state);
    }
    return i;
  };
  const air = index("minecraft:air");
  const cells = new Int32Array(W * (K.y1 - K.y0 + 1) * D).fill(-1);
  const at = (x: number, y: number, z: number): number => ((y - K.y0) * D + (z - K.z0)) * W + (x - K.x0);
  for (const [y, z, runs] of f.rows) for (const [dx, length, i] of runs) for (let k = 0; k < length; k++) cells[at(K.x0 + dx + k, y, z)] = /minecraft:(soul_)?fire\b/.test(f.palette[i]) ? air : i;
  const solid = (i: number): boolean => i >= 0 && !/minecraft:(air|cave_air|fire|soul_fire|warped_roots|nether_sprouts|twisting_vines|twisting_vines_plant|warped_fungus|crimson_roots)\b/.test(palette[i]);
  restore(cells, at, index, solid);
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

interface Place {
  site: SiteFixture;
  box: string;
  park: Vec3Like;
  /** The place laid as wanted, at the client. */
  ready(): boolean;
}
const boxOf = (f: SiteFixture, west: number): string => `x=${f.kept.x0 - west},y=${f.kept.y0},z=${f.kept.z0 - 30},dx=${f.kept.x1 - f.kept.x0 + west + 30},dy=${f.kept.y1 - f.kept.y0 + 30},dz=${f.kept.z1 - f.kept.z0 + 60}`;
/** z16g-s8: the walk's floor (y 85) the three bursts took laid again as nylium (the craters' fires sit on the layer under it). */
const Z16G_SITE = beforeTheBursts(readSite("16q-z16g-s8-rim"), (cells, at, index, solid) => {
  const nylium = index("minecraft:warped_nylium");
  for (let x = 1006; x <= 1013; x++) {
    for (const z of [-2146, -2145]) {
      if (!solid(cells[at(x, 85, z)]) && solid(cells[at(x, 84, z)])) cells[at(x, 85, z)] = nylium;
    }
  }
});
const Z16G: Place = {
  site: Z16G_SITE,
  box: boxOf(Z16G_SITE, 60),
  park: { x: 1005.5, y: 86, z: -2150.5 },
  ready: () => arena.bot.blockAt(new Vec3(1013, 85, -2145))?.name === "warped_nylium" && arena.bot.blockAt(new Vec3(1018, 76, -2147))?.name === "warped_wart_block"
};
/**
 * z16c-s3: the stand of its last moment (67.6, 38, -200.5) on (67, 37, -201), the cell the last burst took (its fire in it) laid
 * again as netherrack: 1.5 south and 2.5 east of it the drop onto the lava lake (its top at y 27 to 30).
 */
const Z16C_SITE = beforeTheBursts(readSite("16q-z16c-s3-rim"), (cells, at, index) => {
  cells[at(67, 37, -201)] = index("minecraft:netherrack");
});
const Z16C: Place = {
  site: Z16C_SITE,
  box: boxOf(Z16C_SITE, 30),
  park: { x: 60.5, y: 42, z: -208.5 },
  ready: () => arena.bot.blockAt(new Vec3(67, 37, -201))?.name === "netherrack"
};
let place: Place = Z16G;

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${ARM} ${name} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("RimBot16q");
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
  await arena?.cmd("gamerule natural_health_regeneration true").catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${place.box}]`).catch(() => undefined);
  for (const p of [Z16G, Z16C]) await unloadSite((c) => nether(c), p.site).catch(() => undefined);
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

/** z16g-s8's kit at the death (the run's observe at 6477 s), the shield in the off hand. */
async function kit(z16c = false): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", z16c ? "iron_helmet" : "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  const items: Array<[string, number]> = [
    ["iron_sword", 1], ["netherrack", 62], ["iron_sword", 1], ["cooked_beef", 1], ["stone_pickaxe", 1], ["crafting_table", 1], ["cooked_porkchop", 14],
    ["netherrack", 64], ["gravel", 16], ["blackstone", 13], ["spruce_log", 9], ["blaze_rod", 7], ["gold_nugget", 4], ["coal", 3], ["shield", 2],
    ["spruce_door", 3], ["iron_ingot", 2], ["ender_pearl", 1], ["spruce_boat", 1], ["water_bucket", 1], ["flint_and_steel", 1], ["iron_helmet", 1], ["stone_pickaxe", 1]
  ];
  // z16c-s3's at its death (its observe at 9911.8 s): no pickaxe ("digging netherrack by hand: no pickaxe carried").
  const z16cItems: Array<[string, number]> = [["iron_sword", 1], ["netherrack", 64], ["cooked_beef", 6], ["cooked_porkchop", 8], ["blaze_rod", 8], ["water_bucket", 1], ["shield", 1], ["spruce_door", 3], ["oak_planks", 3], ["gold_nugget", 5], ["flint_and_steel", 1]];
  for (const [item, n] of z16c ? z16cItems : items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === (z16c ? "iron_helmet" : "golden_helmet") && bot.inventory.items().some((i) => i.name === "iron_sword"), "the kit on", 10000);
}

async function toPlace(p: Vec3Like, yaw: number): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
}

/** The place as before the bursts: what a rep (or the death) changed put back from the fixture. */
async function patchThePlace(): Promise<void> {
  const bot = arena.bot;
  await toPlace(place.park, 0);
  const K = place.site.kept;
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 30000);
  await sleep(1000);
  const set = await patchSite((c) => nether(c), place.site, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await eventually(() => place.ready(), "the place laid", 8000);
}

/** Health and food full, then the health down to `health` (food 20 stays: the run's). */
async function vitals(health = 20, food = 20): Promise<void> {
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

/** Every stray swept from the place (not the case's own, nor the fireballs and items). */
async function sweep(): Promise<void> {
  await nether(`kill @e[type=!minecraft:player,type=!minecraft:fireball,type=!minecraft:item,tag=!${TAG},${place.box}]`).catch(() => undefined);
}

/** An enderman summoned (tagged, held still), waited for at the client. */
let enderTag = `${TAG}e0`;
async function summonEnderman(p: Vec3Like): Promise<Entity> {
  const bot = arena.bot;
  // Every tagged one of an earlier case gone (one that teleported out of the box lives on), this one's own tag.
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  enderTag = `${TAG}e${Date.now() % 1000000}`;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "enderman").map((e) => e.id));
  await nether(`summon minecraft:enderman ${p.x} ${p.y} ${p.z} {NoAI:1b,PersistenceRequired:1b,Tags:["${TAG}","${enderTag}"]}`);
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === "enderman" && !before.has(e.id) && e.position && e.position.distanceTo(new Vec3(p.x, p.y, p.z)) < 2)), "the enderman at the client", 10000);
  return found!;
}

function creepy(e: Entity): boolean {
  const bot = arena.bot;
  const keys = (bot.registry.entitiesByName as Record<string, { metadataKeys?: string[] } | undefined>).enderman?.metadataKeys;
  const i = keys ? keys.indexOf("creepy") : -1;
  return i >= 0 && (e.metadata as unknown[] | undefined)?.[i] === true;
}

/** Its AI on and made angry at the bot as a blow of the bot's makes it (a damage of 1 by the bot: 12l's), at the client. */
async function letGoAngry(e: Entity): Promise<boolean> {
  const bot = arena.bot;
  const merged = await nether(`data merge entity @e[type=minecraft:enderman,tag=${enderTag},limit=1] {NoAI:0b}`);
  for (let i = 0; i < 6; i++) {
    const out = await nether(`damage @e[type=minecraft:enderman,tag=${enderTag},limit=1] 1 minecraft:player_attack by ${bot.username}`);
    if (i > 0) console.log(`${TAG}: anger try ${i + 1}: ${merged.slice(0, 80)} / ${out.slice(0, 120)}`);
    try {
      await eventually(() => !!bot.entities[e.id] && creepy(bot.entities[e.id]), "the enderman angry at the bot", 2000);
      return true;
    } catch {
      // again
    }
  }
  return false;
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
  // 20c4 (docs/phases/20c4.md, shotSight.ts shotSightKnobs.ghasts): the shot's sound first, as a ghast's shot carries one
  // (vanilla's level event 1016 at the ghast's cell, played at volume 10; a command can only play it as a sound effect): in the
  // vanilla profile a ghast's fireball counts once seen, or its shot heard is turned to; this ghast is silent and the fireball
  // a command's.
  await nether(`playsound minecraft:entity.ghast.shoot hostile @a ${ghast.x.toFixed(2)} ${ghast.y.toFixed(2)} ${ghast.z.toFixed(2)} 10 1`);
  await nether(`summon minecraft:fireball ${from.x.toFixed(2)} ${from.y.toFixed(2)} ${from.z.toFixed(2)} {Motion:[${m(d.x)},${m(d.y)},${m(d.z)}],acceleration_power:0.1d,ExplosionPower:1b}`);
}

interface Watch {
  t0: number;
  lines: string[];
  falls: string[];
  fallTicks: string;
  minHealth: number;
  died: boolean;
  killedAt: number | null;
  stands: string[];
  bursts: string[];
  stop(): void;
}

function watch(enderId: number | null): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const falls0 = falls.length;
  const deaths0 = deaths;
  const explosions0 = explosions.length;
  const at = (t = Date.now()): string => `${((t - t0) / 1000).toFixed(2)}s`;
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?");
  let current: string | null = null;
  const w: Watch = { t0, lines: [], falls: [], fallTicks: "", minHealth: bot.health, died: false, killedAt: null, stands: [], bursts: [], stop: () => undefined };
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
      w.lines.push(`${at()} end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 260)}`);
    }),
    on<{ feet: Vec3Like; cell: Vec3Like | null; push: string | null; mobs: Array<{ name?: string }> }>("push_stand", (d) => {
      w.stands.push(`${at()} from (${r1(d.feet.x)},${r1(d.feet.y)},${r1(d.feet.z)}) ${d.mobs.map((m) => m.name).join("+")}: ${d.cell ? `(${d.cell.x},${d.cell.y},${d.cell.z}) ${d.push}` : "none"}`);
    }),
    on<string>("pearl_hunt", (line) => void w.lines.push(`${at()} hunt: ${String(line).slice(0, 200)}`)),
    on<string>("step_held", (line) => void w.lines.push(`${at()} step_held: ${String(line).slice(0, 160)}`)),
    on<string>("edge_hold", (line) => void w.lines.push(`${at()} edge_hold: ${String(line).slice(0, 160)}`)),
    on<string>("walk_leg", (line) => void w.lines.push(`${at()} walk_leg: ${String(line).slice(0, 160)}`)),
    // 20c5: the turns toward a shot heard and the look round's holds for them.
    on<string>("sound_turn", (line) => void w.lines.push(`${at()} sound_turn: ${String(line).slice(0, 160)}`)),
    on<{ status: string; ms: number }>("program_end", (d) => void w.lines.push(`${at()} program ${d.status} after ${d.ms} ms ${where()}`)),
    on<unknown>("health", () => {
      if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
      if (bot.health < lastHealth - 0.01) w.lines.push(`${at()} hurt ${r1(lastHealth)} to ${r1(bot.health)} at ${where()} shield ${bot.usingHeldItem ? "up" : "down"} held by ${current ?? (arena.body.busy ? "a program" : "nothing")}`);
      lastHealth = bot.health;
    })
  ];
  const onTick = (): void => {
    if (enderId !== null && w.killedAt === null && deathOf(bot, enderId)) w.killedAt = Date.now();
    while (explosions.length > explosions0 + w.bursts.length) {
      const e = explosions[explosions0 + w.bursts.length];
      const d = bot.entity ? e.at.distanceTo(bot.entity.position.offset(0, 0.9, 0)) : -1;
      w.bursts.push(`${at(e.t)} at (${r1(e.at.x)},${r1(e.at.y)},${r1(e.at.z)}) ${r1(d)} from the bot at ${where()} shield ${bot.usingHeldItem ? "up" : "down"} held by ${current ?? (arena.body.busy ? (bot.pathfinder?.isMoving() ? "a program walking" : "a program standing") : "nothing")}`);
    }
  };
  bot.on("physicsTick", onTick);
  w.stop = () => {
    for (const off of offs) off();
    bot.removeListener("physicsTick", onTick);
    w.died = deaths > deaths0;
    const mine = falls.slice(falls0).filter((f) => f.blocks >= 4);
    w.falls = mine.map((f) => `${f.blocks} from (${r1(f.from.x)},${r1(f.from.y)},${r1(f.from.z)}) to (${r1(f.to.x)},${r1(f.to.y)},${r1(f.to.z)})`);
    const first = mine[mine.length - 1];
    const lastGround = first ? first.ticks.map((t) => t.split(" ")[4]).lastIndexOf("g", first.ticks.length - 2) : -1;
    w.fallTicks = first ? first.ticks.slice(Math.max(0, lastGround - 4), lastGround + 8).join(" | ") : "";
  };
  return w;
}

/** Until `ms` after the watch's start, the bot dead, or `done`; a fall under way then to its end. */
async function until(w: Watch, ms: number, done: () => boolean = () => false): Promise<void> {
  while (Date.now() - w.t0 < ms && arena.bot.health > 0 && !done()) await sleep(100);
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
  await nether(`kill @e[type=!minecraft:player,${place.box}]`).catch(() => undefined);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
}

function summary(w: Watch): Record<string, unknown> {
  return {
    died: w.died,
    falls: w.falls,
    minHealth: r1(w.minHealth),
    killed: w.killedAt !== null ? r1((w.killedAt - w.t0) / 1000) : null,
    stands: w.stands,
    bursts: w.bursts,
    lines: w.lines,
    fallTicks: w.fallTicks,
    end: arena.bot.entity?.position ? `(${r1(arena.bot.entity.position.x)},${r1(arena.bot.entity.position.y)},${r1(arena.bot.entity.position.z)})` : "?"
  };
}

/** The cap's cases: the bot on the cap at `bot` (facing the enderman), health `health`, the enderman angry at `ender`. */
/**
 * The run's event loop held at the defend's start (z16g-s8: loop_lag 1347 ms at 6473.4 s, 1.1 s into the defend; its first blow
 * came with the shield down): `stallMs` held at the first reaction's start, after `afterMs`.
 */
function stallAtFirstReaction(stallMs: number, afterMs: number): () => void {
  const bot = arena.bot;
  let done = false;
  const onStart = (): void => {
    if (done) return;
    done = true;
    setTimeout(() => {
      const until = Date.now() + stallMs;
      while (Date.now() < until) {
        // the loop held, as the run's
      }
    }, afterMs);
  };
  bot.on("reaction_start" as never, onStart as never);
  return () => bot.removeListener("reaction_start" as never, onStart as never);
}

async function capCase(name: string, rep: number, bot: Vec3Like, ender: Vec3Like, health: number, ms: number, stallMs = 0): Promise<void> {
  place = Z16G;
  await kit();
  await patchThePlace();
  await nether(`kill @e[type=!minecraft:player,${place.box}]`).catch(() => undefined);
  // Facing south (the enderman), as the run's bot faced it.
  await toPlace(bot, 0);
  await eventually(() => arena.bot.entity.onGround, "on the cap", 10000);
  const e = await summonEnderman(ender);
  // The health held where the run's went (no regeneration on the cap: the run's fell 12.5 to 4.9 in 7 s; RIM16Q_REGEN=on as the
  // game has it, which brings it from 9 to 16 in 3 s at full food).
  await arena.cmd(`gamerule natural_health_regeneration ${REGEN ? "true" : "false"}`);
  await vitals(health);
  const w = watch(e.id);
  const angry = await letGoAngry(e);
  w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s the enderman ${angry ? "angry" : "NOT angry"} at (${r1(e.position.x)},${r1(e.position.y)},${r1(e.position.z)})`);
  const unstall = stallMs > 0 ? stallAtFirstReaction(stallMs, 0) : () => undefined;
  arena.body.reflexes.start();
  const sweeping = setInterval(() => void sweep(), 3000);
  try {
    await until(w, ms, () => w.killedAt !== null && Date.now() - w.killedAt > 2000);
  } finally {
    clearInterval(sweeping);
    unstall();
  }
  await endCase(w);
  await arena.cmd("gamerule natural_health_regeneration true");
  result(name, rep, summary(w));
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`rim ${ARM} ${rep}: z16g-s8's cap rim at health 9, the enderman at hand: the fight, not off the rim`, { skip: !ONLY.includes("rim"), timeout: 300_000 }, async () => {
    await capCase("rim", rep, RIM, RIM_ENDER, 9.1, 25000);
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`land ${ARM} ${rep}: z16g-s8's cap from the defend's start at health 12.5: the fight, not off the rim`, { skip: !ONLY.includes("land"), timeout: 300_000 }, async () => {
    await capCase("land", rep, LAND, LAND_ENDER, 12.5, 30000, STALL_MS);
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`near ${ARM} ${rep}: z16g-s8's cap after the defend's cut, health 10.9, 1.3 from the rim: the fight, not off the rim`, { skip: !ONLY.includes("near"), timeout: 300_000 }, async () => {
    await capCase("near", rep, NEAR, NEAR_ENDER, 10.9, 25000);
  });
}

/** z16c-s3: its last stand, its last ghast (the last hurt's cause), the model's goTo west out of its sight (its turn 3.5 s). */
const DUEL = { x: 67.6, y: 38, z: -200.5 };
const DUEL_GHAST = { x: 67.9, y: 26.9, z: -243.7 };
const DUEL_GOTO = "const r = await mc.goTo({x:55,z:-205},{range:4,timeoutMs:40000}); log('west', r); return mc.observe().position;";
const DUEL_TURN_MS = 3500;
/** z16c-s3's third goTo west (its walk dug netherrack by hand: no pickaxe). */
const WALKOUT_GOTO = "const r = await mc.goTo({x:35,z:-200},{range:5,timeoutMs:70000}); log('west', r); return mc.observe().position;";

/** The run's count of 12b's "no way out" noted as the body notes it (two hits by the ghast, two dodges). */
function notePinned(ghastId: number): void {
  const bot = arena.bot;
  // The count's listeners on first (the reflexes put them on at their start; the first rep's would come after the note).
  watchGhastFire(bot);
  const client = (bot as unknown as { _client: { emit(e: string, p: unknown): void } })._client;
  for (let i = 0; i < 2; i++) {
    client.emit("damage_event", { entityId: bot.entity.id, sourceTypeId: FIREBALL_TYPE_ID, sourceCauseId: ghastId + 1, sourceDirectId: 0 });
    noteGhastDodge(bot);
  }
}

async function duelCase(name: string, rep: number, goTo: string, pinned: boolean): Promise<void> {
    const bot = arena.bot;
    place = Z16C;
    await kit(true);
    await patchThePlace();
    await nether(`kill @e[type=!minecraft:player,${place.box}]`).catch(() => undefined);
    await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
    // Facing north (the ghast), health 17.5 and food 17 as the run's last minute.
    await toPlace(DUEL, 180);
    await eventually(() => bot.entity.onGround, "on the stand", 10000);
    await vitals(17.5, 17);
    await nether(`summon minecraft:ghast ${DUEL_GHAST.x} ${DUEL_GHAST.y} ${DUEL_GHAST.z} {NoAI:1b,PersistenceRequired:1b,Silent:1b,Tags:["${TAG}"]}`);
    if (pinned) {
      let ghast: Entity | undefined;
      await eventually(() => !!(ghast = Object.values(bot.entities).find((e) => e.name === "ghast")), "the ghast at the client", 10000);
      notePinned(ghast!.id);
    }
    const w = watch(null);
    if (pinned) w.lines.push(`0.00s pinned: ${pinnedByGhast(bot) ?? "no"}`);
    arena.body.reflexes.start();
    const sweeping = setInterval(() => void sweep(), 3000);
    let over = false;
    let walks = 0;
    // The model's walks cut by a reflex (each a program "interrupted"; no other mob is about).
    let cuts = 0;
    const onCut = (d: { status: string }): void => {
      if (d.status === "interrupted") cuts += 1;
    };
    bot.on("program_end" as never, onCut as never);
    const ends = programEnds();
    const model = (async () => {
      await sleep(500);
      while (!over && bot.health > 0) {
        walks += 1;
        noteProgramEnd(ends, w.t0, await arena.body.runProgram(goTo, { timeoutMs: 60000 }).catch(() => null));
        const t = Date.now() + DUEL_TURN_MS;
        while (!over && Date.now() < t) await sleep(50);
        while (!over && arena.body.reflexes.reacting !== null) await sleep(50);
      }
    })();
    let inLava = false;
    const lavaWatch = setInterval(() => {
      if ((bot.entity as typeof bot.entity & { isInLava?: boolean })?.isInLava) inLava = true;
    }, 100);
    try {
      for (let next = Date.now() + 1000; Date.now() - w.t0 < DUEL_MS - 1500 && bot.health > 0; next += 3000) {
        while (Date.now() < next && bot.health > 0) await sleep(20);
        w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s shot from the ghast at the bot at (${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})`);
        await fire(DUEL_GHAST).catch(() => undefined);
      }
      await until(w, DUEL_MS);
    } finally {
      clearInterval(sweeping);
      clearInterval(lavaWatch);
      bot.removeListener("program_end" as never, onCut as never);
      over = true;
    }
    await endCase(w);
    await model;
    result(name, rep, { ...summary(w), walks, cuts, inLava, ...ends });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`duel ${ARM} ${rep}: z16c-s3's stand at the rim over the lava, a ghast below shooting every 3 s, the model's walk west: not thrown into the lava`, { skip: !ONLY.includes("duel"), timeout: 300_000 }, async () => {
    await duelCase("duel", rep, DUEL_GOTO, false);
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`walkout ${ARM} ${rep}: z16c-s3's stand pinned by the ghast's count, the model's goTo west through the ridge (no pickaxe): the walk not cut again and again`, { skip: !ONLY.includes("walkout"), timeout: 300_000 }, async () => {
    await duelCase("walkout", rep, WALKOUT_GOTO, true);
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`pin ${ARM} ${rep}: z16c-s3's last 20 s: at its stand over the lava between programs, pinned by the ghast's count, its shots every 3 s: not thrown into the lava`, { skip: !ONLY.includes("pin"), timeout: 300_000 }, async () => {
    const bot = arena.bot;
    place = Z16C;
    await kit(true);
    await patchThePlace();
    await nether(`kill @e[type=!minecraft:player,${place.box}]`).catch(() => undefined);
    await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
    await toPlace(DUEL, 180);
    await eventually(() => bot.entity.onGround, "on the stand", 10000);
    await vitals(17.5, 17);
    await nether(`summon minecraft:ghast ${DUEL_GHAST.x} ${DUEL_GHAST.y} ${DUEL_GHAST.z} {NoAI:1b,PersistenceRequired:1b,Silent:1b,Tags:["${TAG}"]}`);
    let ghast: Entity | undefined;
    await eventually(() => !!(ghast = Object.values(bot.entities).find((e) => e.name === "ghast")), "the ghast at the client", 10000);
    // The run's count at its last 20 s (12b's "no way out": 2 bursts at the bot, 2 dodges or more): two of its hits and two
    // dodges noted as the body notes them (ghastPin.ts: the damage_event of a fireball by the ghast, noteGhastDodge).
    notePinned(ghast!.id);
    const w = watch(null);
    w.lines.push(`0.00s pinned: ${pinnedByGhast(bot) ?? "no"}`);
    arena.body.reflexes.start();
    const sweeping = setInterval(() => void sweep(), 3000);
    let inLava = false;
    const lavaWatch = setInterval(() => {
      if ((bot.entity as typeof bot.entity & { isInLava?: boolean })?.isInLava) inLava = true;
    }, 100);
    try {
      for (let next = Date.now() + 1000; Date.now() - w.t0 < PIN_MS - 1500 && bot.health > 0; next += 3000) {
        while (Date.now() < next && bot.health > 0) await sleep(20);
        w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s shot from the ghast at the bot at (${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})`);
        await fire(DUEL_GHAST).catch(() => undefined);
      }
      await until(w, PIN_MS);
    } finally {
      clearInterval(sweeping);
      clearInterval(lavaWatch);
    }
    await endCase(w);
    result("pin", rep, { ...summary(w), inLava });
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`walk ${ARM} ${rep}: z16g-s8's rim walk in mc.pearlHunt, a ghast's shots every 3.2 s: not thrown off the rim`, { skip: !ONLY.includes("walk"), timeout: 300_000 }, async () => {
    const bot = arena.bot;
    place = Z16G;
    await kit();
    await patchThePlace();
    await nether(`kill @e[type=!minecraft:player,${place.box}]`).catch(() => undefined);
    // Facing east (the hunt's walk), food 20.
    await toPlace(WALK, -90);
    await eventually(() => bot.entity.onGround, "on the rim's walk", 10000);
    await vitals(20);
    await nether(`summon minecraft:ghast ${GHAST_AT.x} ${GHAST_AT.y} ${GHAST_AT.z} {NoAI:1b,PersistenceRequired:1b,Silent:1b,Tags:["${TAG}"]}`);
    const w = watch(null);
    // 20c5's follow-up: the swings and the fireballs' places (RIM16Q_SWINGLOG=on).
    const swings: string[] = [];
    const unlogSwings = process.env.RIM16Q_SWINGLOG === "on" ? logSwings(w.t0, swings) : () => undefined;
    arena.body.reflexes.start();
    const sweeping = setInterval(() => void sweep(), 3000);
    // The model's way: the hunt called again after each end (a reflex's cut), its turn HUNT_AGAIN_MS.
    let over = false;
    const ends = programEnds();
    const hunt = (async () => {
      while (!over && bot.health > 0) {
        noteProgramEnd(ends, w.t0, await arena.body.runProgram(HUNT, { timeoutMs: 600000 }).catch(() => null));
        const t = Date.now() + HUNT_AGAIN_MS;
        while (!over && Date.now() < t) await sleep(50);
        while (!over && arena.body.reflexes.reacting !== null) await sleep(50);
      }
    })();
    try {
      for (let next = Date.now() + 1000; Date.now() - w.t0 < 18000 - 1500 && bot.health > 0; next += 3200) {
        while (Date.now() < next && bot.health > 0) await sleep(20);
        w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s shot from the ghast at the bot at (${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})`);
        await fire().catch(() => undefined);
      }
      await until(w, 18000);
    } finally {
      clearInterval(sweeping);
      over = true;
    }
    await endCase(w);
    await hunt;
    unlogSwings();
    result("walk", rep, { ...summary(w), ...ends, lookPause: shotSightKnobs.lookPause, answerWay: ghastShieldKnobs.answerWay, heldWalk: shotSightKnobs.heldWalk, unseenInView: shotSightKnobs.unseenInView, ...(swings.length > 0 ? { swings } : {}) });
  });
}

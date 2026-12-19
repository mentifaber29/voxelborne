// Round 13o on the server (docs/phases/13o.md): z12g-s7's death (snap-09d23ace, server 7, 104.0 min, "tried to swim in
// lava"). In the Nether, a golden helmet, iron, a diamond sword, a shield, no pearls, during the fortress search: its walk to
// (448, 43, 1699) towered the bot from y 37 to 41 at the lava sea's rim (416.5, 1686.5) and bridged south one block wide 10
// over the sea; a ghast's fireball from (438.2, 40.9, 1642.9), 50 off, struck it at the bridge's end (416.5, 41, 1687.8) with
// no reaction (beside a walk); the burst threw it 4.2 south off the end into the sea, dead 4.4 s on. The fixture
// 13o-z12g-s7-rim (read from the death's world, server-data-7/world.z12g-s7-death, never from server 7), the last walk's tower
// and bridge taken out (LAST_WALK), its fires out, laid before every rep on the server the drill runs on (the place is no
// other server's own: the box holds the sea, the rim and the ghast's spot).
// Cases (GHAST13O names them, a comma list, all by default; GHAST13O_REPS the reps of each, default 1):
//   bridge  the death's own fix: the run's kit, the run's walk (the search's leg to (448, 43, 1699) from where it began,
//           its rules on the movements: searchWalk); a ghast held still (no AI) where the run's was, its fireballs fired by
//           the test from its muzzle at the bot's middle (10z's drill): once the walk has the bot 2 up its tower at the
//           foot (416.5, 37, 1686.2) (the run's ball came 2.2 s before the hit, in the tower), one a second for 8 s, then
//           12 s more. Round 11n2 (docs/phases/11n2.md): each shot plays the ghast's shot sound first (GHAST13O_SOUND,
//           default on; 0: the drill as 13o wrote it, every fireball unheard). Since 20c4 (shotSight.ts
//           shotSightKnobs.ghasts) the vanilla profile reads a ghast's fireball only once seen, or its shot heard; a
//           ghast's shot carries its sound (level event 1016), the run's too. Without it the case fell on main, the ghast
//           behind the walk and no shot answered.
//           Round 13o2 (docs/phases/13o2.md): the MEASURE line also has the turns toward a shot heard (`turns`), the walk's
//           stops and goes from the first shot to the first reaction (`gaps`) and the staged walk's plans (`stages`), the
//           pitch at each shot; GHAST13O_GHAST_SIGHT=0 sets 20c4's shotSightKnobs.ghasts off (the cause's check).
//   bow     the owner's fix: the run's kit and a bow and 16 arrows, a live ghast (its AI on: its drift and its shots) where the
//           run's was, the run's walk as in bridge: 40 s. Measured: the ghast killed, the arrows and hits, the bot's falls.
//   range   the hits per arrow by range (GHAST13O_RANGES, default 16,24,32,40,48,56; GHAST13O_ARROWS a range, default 10): in
//           the sky arena, the reflexes off, a fresh live ghast at each arrow, the range off to the north and RANGE_UP (14) over the bot's
//           feet (a ghast takes a player within 4 up or down for its target only: this one drifts and does not shoot), its
//           drift 1.5 s under way, then archery.ts's shootOnce (the full draw, the lead from the drift). Fix tree only.
// Measured (one MEASURE line a rep, or a range): died, the falls of 4 or more (into what), the reactions begun, the shots
// fired (where the bot was, its keys), the ghast's end. Asserted (GHAST13O_ASSERT, default on) in bridge and bow: alive, no
// fall into the lava. Needs a running server (MC_SERVER, under lockrun).
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { shootOnce } from "./archery";
import { setEndRun } from "./bowLock";
import { recordFalls, type FallRecord } from "./fallLog";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { shotSightKnobs } from "./shotSight";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.GHAST13O ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.GHAST13O_REPS ?? 1);
const CHECK = process.env.GHAST13O_ASSERT !== "0";
const TREE = process.env.GHAST13O_TREE ?? "fix";
/** GHAST13O_SOUND (11n2, docs/phases/11n2.md; default on): the bridge case's shots carry the ghast's shot sound; 0: unheard. */
const SOUND = process.env.GHAST13O_SOUND !== "0";
/**
 * GHAST13O_GHAST_SIGHT (13o2, docs/phases/13o2.md; default on): 0 sets 20c4's `shotSightKnobs.ghasts` off for the file (a ghast's
 * fireball read wherever it flies, as before 20c4): the check of the cause on today's code.
 */
const GHAST_SIGHT = process.env.GHAST13O_GHAST_SIGHT !== "0";
const ghastsWere = shotSightKnobs.ghasts;
const RANGES = (process.env.GHAST13O_RANGES ?? "16,24,32,40,48,56").split(",").map(Number);
const ARROWS = Number(process.env.GHAST13O_ARROWS ?? 10);
const TAG = "ghast13o";
/** The range series' platform: in the open sky away from the arena's box (8200, 200, 8200). */
const RANGE_AT = { x: 8200, y: 230, z: 8400 };
/** The range series' ghast this far over the bot's feet: out of a ghast's 4 up or down for a target, with room for its drift. */
const RANGE_UP = 14;
/** How long a fresh ghast drifts before the arrow (GHAST13O_WAIT_MS; 1.5 s in the first series). */
const RANGE_WAIT_MS = Number(process.env.GHAST13O_WAIT_MS ?? 4000);

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const falls: FallRecord[] = [];
let deaths = 0;
let lastEnd = 0;

/** The run's ghast at the hit (the hurt's cause), its eyes 2.6 over it. */
const GHAST_AT = { x: 438.2, y: 40.9, z: 1642.9 };
const GHAST_EYE = 2.6;
/** Where the search's walk began (the model's goTo ended there at -25.8 s; findFortress's round "at 414,36,1673"): 14 s on it was at the tower's foot (416.5, 37, 1686.2). */
const START = { x: 413.8, y: 36, z: 1672.5 };
/** The tower's foot (the fall record's first tick). */
const FOOT = { x: 416.5, y: 37, z: 1686.2 };
/** A stand on the floor north of the tower to wait on while the place is laid. */
const PARK = { x: 414.5, y: 37, z: 1684.5 };
/**
 * The run's walk: the fortress search's leg "walk to 448,43,1699 (43 off)" (fortressSearch.ts walkWatching: range 2, its
 * 35 s, no lava bridges, the boat's lowest y over the walk's floor), with the search's rules on the plugin's movements
 * (searchWalk): no step below SEARCH_FLOOR 34, a dig 3 times and a placed block 6 times the plugin's cost, a narrow passage
 * dearer (an open-space search's).
 */
const GOTO = `return await mc.goTo({x:448,y:43,z:1699},{range:2,timeoutMs:35000,bridges:false,boatLowestY:35});`;
const SEARCH_FLOOR = 34;
/** The bridge case's shots this often (the run's ghast fires every 3 s; one a second puts a ball at the edge step). */
const BRIDGE_EVERY_MS = Number(process.env.GHAST13O_EVERY_MS ?? 1000);

/** fortressSearch.ts walkWatching's rules on the movements, as its walk has them; the undo. */
function searchWalk(): () => void {
  const bot = arena.bot;
  const m = bot.pathfinder.movements as unknown as { exclusionAreasStep: Array<(block: { position?: Vec3 }) => number>; digCost: number; placeCost: number };
  const floorY = Math.min(SEARCH_FLOOR, Math.floor(bot.entity.position.y) - 1);
  const noDeeper = (block: { position?: Vec3 }): number => (block.position && block.position.y < floorY ? 1000 : 0);
  const full = (x: number, y: number, z: number): boolean => bot.blockAt(new Vec3(x, y, z))?.boundingBox === "block";
  const passage = (block: { position?: Vec3 }): number => {
    const p = block.position;
    if (!p) return 0;
    return (full(p.x + 1, p.y, p.z) && full(p.x - 1, p.y, p.z)) || (full(p.x, p.y, p.z + 1) && full(p.x, p.y, p.z - 1)) ? 1 : 0;
  };
  m.exclusionAreasStep.push(noDeeper, passage);
  const dig = m.digCost;
  const place = m.placeCost;
  m.digCost = Math.max(dig, 3);
  m.placeCost = Math.max(place, 6);
  return () => {
    for (const fn of [noDeeper, passage]) {
      const k = m.exclusionAreasStep.indexOf(fn);
      if (k >= 0) m.exclusionAreasStep.splice(k, 1);
    }
    m.digCost = dig;
    m.placeCost = place;
  };
}
/** The last walk's blocks (the tower at z 1686 from y 37 to 40, the bridge at y 40 to z 1688): 6 cobblestone, its hotbar's 54 to 48. */
const LAST_WALK = ["416,37,1686", "416,38,1686", "416,39,1686", "416,40,1686", "416,40,1687", "416,40,1688"];

/** The fixture as the place was before the last walk: its tower and bridge out, the fires out. */
function beforeTheWalk(f: SiteFixture): SiteFixture {
  const K = f.kept;
  const W = K.x1 - K.x0 + 1;
  const D = K.z1 - K.z0 + 1;
  const palette = f.palette.slice();
  let air = palette.indexOf("minecraft:air");
  if (air < 0) {
    air = palette.length;
    palette.push("minecraft:air");
  }
  const cells = new Int32Array(W * (K.y1 - K.y0 + 1) * D).fill(-1);
  const at = (x: number, y: number, z: number): number => ((y - K.y0) * D + (z - K.z0)) * W + (x - K.x0);
  for (const [y, z, runs] of f.rows) for (const [dx, length, i] of runs) for (let k = 0; k < length; k++) cells[at(K.x0 + dx + k, y, z)] = /minecraft:fire\b/.test(f.palette[i]) ? air : i;
  for (const c of LAST_WALK) {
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

const SITE = beforeTheWalk(readSite("13o-z12g-s7-rim"));
const BOX = `x=${SITE.kept.x0 - 40},y=${SITE.kept.y0},z=${SITE.kept.z0 - 40},dx=${SITE.kept.x1 - SITE.kept.x0 + 80},dy=${SITE.kept.y1 - SITE.kept.y0 + 30},dz=${SITE.kept.z1 - SITE.kept.z0 + 80}`;

function result(name: string, rep: number | string, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${TREE} ${name} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("GhastBowBot");
  useArena(arena);
  recordFalls(arena.bot, (fall) => falls.push(fall));
  arena.bot.on("death", () => {
    deaths += 1;
  });
  // The run's mode: a dragon run (the bow lock, bowLock.ts), the vanilla profile.
  setEndRun(arena.bot, true);
  setPerception(arena.bot, VANILLA);
  if (!GHAST_SIGHT) shotSightKnobs.ghasts = false;
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  if (arena) setEndRun(arena.bot, false);
  shotSightKnobs.ghasts = ghastsWere;
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await arena?.cmd(`kill @e[type=minecraft:ghast,tag=${TAG}]`).catch(() => undefined);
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

/** z12g-s7's kit at the death (its observation's inventory, the 6 blocks of the last walk back), and `bow`: a bow and 16 arrows. */
async function kit(bow: boolean): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  const items: Array<[string, number]> = [
    ["diamond_sword", 1], ["cobblestone", 64], ["cobblestone", 39], ["sweet_berries", 29], ["cobbled_deepslate", 18], ["gravel", 16], ["coal", 15],
    ["cooked_mutton", 15], ["feather", 8], ["oak_log", 8], ["flint", 7], ["cooked_chicken", 6], ["crafting_table", 4], ["white_wool", 4], ["spruce_door", 3],
    ["stone_pickaxe", 3], ["iron_sword", 2], ["oak_boat", 2], ["oak_planks", 2], ["flint_and_steel", 1], ["furnace", 1], ["gold_ingot", 1], ["iron_helmet", 1],
    ["shield", 1], ["soul_sand", 1], ["stick", 1], ["stone_sword", 1], ["water_bucket", 1]
  ];
  if (bow) items.push(["bow", 1], ["arrow", 16]);
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "diamond_sword") && (!bow || bot.inventory.items().some((i) => i.name === "arrow")), "the kit on", 10000);
}

async function toPlace(p: Vec3Like, yaw: number): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
}

/** The place as before the last walk: what a rep (or the death) changed put back from the fixture. */
async function layThePlace(): Promise<void> {
  const bot = arena.bot;
  await toPlace(PARK, 0);
  const K = SITE.kept;
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 30000);
  await sleep(1000);
  const set = await patchSite((c) => nether(c), SITE, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: laid ${set.join("+")} cells`);
  await eventually(() => bot.blockAt(new Vec3(416, 36, 1686))?.name === "cobblestone" && bot.blockAt(new Vec3(416, 37, 1686))?.name === "air", "the tower's foot", 8000);
}

/** Health and food full. */
async function vitals(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000);
  await arena.cmd("effect clear {bot}");
}

/** A ghast's fireball from the run's ghast's muzzle at the bot's middle: its start (0.1 a tick along its way, acceleration 0.1), power 1. */
async function fire(): Promise<void> {
  const bot = arena.bot;
  if (bot.health <= 0 || !bot.entity) return;
  const p = bot.entity.position;
  const eye = { x: GHAST_AT.x, y: GHAST_AT.y + GHAST_EYE, z: GHAST_AT.z };
  const d = { x: p.x - eye.x, y: p.y + 0.9 - eye.y, z: p.z - eye.z };
  const n = Math.hypot(d.x, d.y, d.z);
  const from = { x: eye.x + (d.x / n) * 4, y: eye.y + (d.y / n) * 4, z: eye.z + (d.z / n) * 4 };
  const m = (v: number): string => `${((v / n) * 0.1).toFixed(4)}d`;
  // 11n2 (docs/phases/11n2.md): the shot's sound first, at the ghast, as 20c4 made rim16q's (vanilla's level event 1016, played
  // at volume 10; a command can only play it as a sound effect): in the vanilla profile a ghast's fireball counts once seen, or
  // its shot heard is turned to; this ghast is still and the fireball a command's.
  if (SOUND) await nether(`playsound minecraft:entity.ghast.shoot hostile @a ${GHAST_AT.x.toFixed(2)} ${GHAST_AT.y.toFixed(2)} ${GHAST_AT.z.toFixed(2)} 10 1`);
  await nether(`summon minecraft:fireball ${from.x.toFixed(2)} ${from.y.toFixed(2)} ${from.z.toFixed(2)} {Motion:[${m(d.x)},${m(d.y)},${m(d.z)}],acceleration_power:0.1d,ExplosionPower:1b}`);
}

/** The ghast where the run's was: held still (`still`, the test fires) or live (its AI: it drifts and fires itself). Returns its stop. */
async function theGhast(still: boolean): Promise<() => void> {
  while (Date.now() < lastEnd + 3000) await sleep(200);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`);
  await nether(`summon minecraft:ghast ${GHAST_AT.x} ${GHAST_AT.y} ${GHAST_AT.z} {${still ? "NoAI:1b," : ""}PersistenceRequired:1b,Tags:["${TAG}"]}`);
  const sweep = setInterval(() => void nether(`kill @e[type=!minecraft:player,type=!minecraft:fireball,type=!minecraft:item,type=!minecraft:arrow,tag=!${TAG},${BOX}]`).catch(() => undefined), 3000);
  return () => clearInterval(sweep);
}

interface Watch {
  t0: number;
  started: string[];
  ended: string[];
  shots: string[];
  falls: string[];
  died: boolean;
  lowest: number;
  minHealth: number;
  ghastHurt: number;
  ghastDead: string | null;
  program: string;
  track: string[];
  /** Each loss of health: when, how much, where, the keys, the reaction then (none: the program's or nothing). */
  hurts: string[];
  /** 13o2 (docs/phases/13o2.md): the turns toward a shot heard (reflexes.ts turnToBigShot's sound_turn lines), with the walk's state then. */
  turns: string[];
  /** 13o2: the walk's stops and goes (walkingNow: the pathfinder's path or a direction key) from the first shot to the first reaction, 4 s at most. */
  gaps: string[];
  /** 13o2: when the barrage began (ms after t0; 0 before). */
  barrage: number;
  /** 13o2: the staged walk's plans and stages (nav.ts stagedGoto's staged_walk lines): where the plugin plans again, the head is free. */
  stages: string[];
  stop(): void;
}

const KEYS: Array<["forward" | "back" | "left" | "right" | "jump" | "sprint" | "sneak", string]> = [["forward", "f"], ["back", "b"], ["left", "l"], ["right", "r"], ["jump", "j"], ["sprint", "s"], ["sneak", "c"]];
function keysNow(): string {
  const c = arena.bot.controlState;
  return KEYS.filter(([k]) => c[k]).map(([, l]) => l).join("") || "-";
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const falls0 = falls.length;
  const deaths0 = deaths;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})`;
  const w: Watch = { t0, started: [], ended: [], shots: [], falls: [], died: false, lowest: bot.entity.position.y, minHealth: bot.health, ghastHurt: 0, ghastDead: null, program: "", track: [], hurts: [], turns: [], gaps: [], barrage: 0, stages: [], stop: () => undefined };
  const moving = (): boolean => !!bot.pathfinder?.isMoving?.();
  const walking = (): boolean => moving() || ["forward", "back", "left", "right"].some((k) => bot.controlState[k as "forward"]);
  // 13o2: the turns toward a shot heard, and the walk's stops while the barrage's first shots fly (the turn waits for one).
  const onTurn = (line: string): void => {
    w.turns.push(`${at()} ${where()} keys ${keysNow()} moving ${moving() ? 1 : 0}: ${String(line).slice(0, 160)}`);
  };
  bot.on("sound_turn" as never, onTurn as never);
  const onStage = (line: string): void => {
    w.stages.push(`${at()} ${where()}: ${String(line).slice(0, 120)}`);
  };
  bot.on("staged_walk" as never, onStage as never);
  let walked: boolean | null = null;
  let reacting: string | null = null;
  let health = bot.health;
  const onHealth = (): void => {
    if (bot.health < health - 0.01) w.hurts.push(`${at()} -${r1(health - bot.health)} ${where()} ${bot.entity.onGround ? "g" : "a"} keys ${keysNow()} ${reacting ?? (arena.body.busy ? "program" : "none")}`);
    health = bot.health;
  };
  bot.on("health", onHealth);
  const onStart = (d: { name: string; why: string }): void => {
    reacting = d.name;
    w.started.push(`${at()} ${d.name} ${where()} h${r1(bot.health)} keys ${keysNow()}: ${String(d.why).slice(0, 200)}`);
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    reacting = null;
    w.ended.push(`${at()} ${d.name} ${where()}: ${String(d.outcome).slice(0, 200)}`);
  };
  const onTick = (): void => {
    if (!bot.entity) return;
    w.lowest = Math.min(w.lowest, bot.entity.position.y);
    w.minHealth = Math.min(w.minHealth, bot.health);
    if (w.barrage > 0 && Date.now() - w.t0 - w.barrage <= 4000 && w.started.length === 0) {
      const now = walking();
      if (now !== walked) w.gaps.push(`${at()} ${now ? "walk" : "stop"} ${where()} keys ${keysNow()} pitch ${Math.round((bot.entity.pitch * 180) / Math.PI)}`);
      walked = now;
    }
  };
  const onHurt = (e: { id: number; name?: string }): void => {
    if (e?.name === "ghast") w.ghastHurt += 1;
  };
  const onDead = (e: { id: number; name?: string }): void => {
    if (e?.name === "ghast" && !w.ghastDead) w.ghastDead = `${at()} with the bot at ${where()}`;
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("physicsTick", onTick);
  bot.on("entityHurt", onHurt as never);
  bot.on("entityDead", onDead as never);
  w.stop = () => {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("entityHurt", onHurt as never);
    bot.removeListener("entityDead", onDead as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("sound_turn" as never, onTurn as never);
    bot.removeListener("staged_walk" as never, onStage as never);
    w.falls = falls.slice(falls0).filter((f) => f.blocks >= 4).map((f) => `${r1(f.blocks)} from (${r1(f.from.x)},${r1(f.from.y)},${r1(f.from.z)}) into ${f.landedIn ?? "?"}`);
    w.died = deaths > deaths0;
  };
  return w;
}

function program(code: string, timeoutMs: number): Promise<unknown> {
  return arena.body.runProgram(code, { timeoutMs }).catch(() => null);
}

/** Until `ms` after the watch's start, or the bot dead; a fall or the lava under way to its end, 12 s at most. */
async function until(w: Watch, ms: number): Promise<void> {
  while (Date.now() - w.t0 < ms && arena.bot.health > 0) await sleep(100);
  const bot = arena.bot;
  const by = Date.now() + 12000;
  let ground = 0;
  while (Date.now() < by && bot.health > 0 && bot.entity) {
    const inLava = !!(bot.entity as typeof bot.entity & { isInLava?: boolean }).isInLava;
    ground = bot.entity.onGround && !inLava ? ground + 1 : 0;
    if (ground >= 5) break;
    await sleep(100);
  }
}

async function endCase(w: Watch, stopGhast: () => void): Promise<void> {
  stopGhast();
  arena.body.interrupt("the case's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  stopNavigation(arena.bot);
  arena.bot.clearControlStates();
  await sleep(1500);
  w.stop();
  lastEnd = Date.now();
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
}

function summary(w: Watch, more: Record<string, unknown> = {}): Record<string, unknown> {
  const p = arena.bot.entity?.position;
  return {
    died: w.died,
    intoLava: w.falls.filter((f) => / into lava$/.test(f)).length,
    falls: w.falls,
    lowest: r1(w.lowest),
    minHealth: r1(w.minHealth),
    ghastHurt: w.ghastHurt,
    ghastDead: w.ghastDead,
    program: w.program,
    ...more,
    shots: w.shots,
    hurts: w.hurts,
    turns: w.turns,
    gaps: w.gaps,
    stages: w.stages,
    track: w.track.join(" | "),
    started: w.started,
    ended: w.ended,
    end: p ? `(${r1(p.x)},${r1(p.y)},${r1(p.z)})` : "?"
  };
}

function check(w: Watch): void {
  if (!CHECK) return;
  assert.ok(!w.died, "alive");
  assert.ok(!w.falls.some((f) => / into lava$/.test(f)), `no fall into the lava: ${w.falls.join("; ")}`);
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`bridge ${rep}: z12g-s7's rim, the run's walk towers and bridges over the lava sea, a ghast's shot comes in the tower: no fall into the lava`, { skip: !want("bridge"), timeout: 300_000 }, async () => {
    const bot = arena.bot;
    await kit(false);
    await layThePlace();
    await toPlace(START, 180);
    await eventually(() => bot.entity.onGround, "at the walk's start", 10000);
    await vitals();
    const stopGhast = await theGhast(true);
    await sleep(500);
    const w = watch();
    arena.body.reflexes.start();
    await sleep(500);
    const undoWalk = searchWalk();
    void program(GOTO, 40000).then((r) => {
      w.program = `${((Date.now() - w.t0) / 1000).toFixed(2)}s ${JSON.stringify(r).slice(0, 400)}`;
    });
    // The first shot once the walk has the bot 2 up its tower at the foot (the run's came 2.2 s before the hit, in the
    // tower), at most 30 s on; the walk's track every second.
    const from = Date.now();
    const track = setInterval(() => w.track.push(`${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)} ${keysNow()}`), 1000);
    while (bot.health > 0 && !(bot.entity.position.y >= FOOT.y + 2 && Math.abs(bot.entity.position.x - FOOT.x) < 1.5 && Math.abs(bot.entity.position.z - FOOT.z) < 3) && Date.now() - from < 30000) await sleep(20);
    const fired = (): void => {
      w.shots.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s at (${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)}) ${bot.entity.onGround ? "g" : "a"} keys ${keysNow()} moving ${bot.pathfinder?.isMoving?.() ? 1 : 0} pitch ${Math.round((bot.entity.pitch * 180) / Math.PI)}`);
    };
    // A shot a second (BRIDGE_EVERY_MS) while the walk is in its tower and its bridge step: the ball's 2.2 s flight from 50
    // off lands where the bot was at its start, so that one of them comes while the bot is at the edge (the run's did).
    const first = Date.now();
    w.barrage = first - w.t0;
    for (let next = first; Date.now() - first < 8000 && bot.health > 0; next += BRIDGE_EVERY_MS) {
      while (Date.now() < next && bot.health > 0) await sleep(20);
      fired();
      await fire();
    }
    await until(w, first - w.t0 + 12000);
    clearInterval(track);
    await endCase(w, stopGhast);
    undoWalk();
    result(SOUND ? "bridge" : "bridge-silent", rep, summary(w));
    check(w);
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`bow ${rep}: z12g-s7's rim with a bow and 16 arrows, a live ghast where the run's was, the run's walk: no fall into the lava`, { skip: !want("bow"), timeout: 300_000 }, async () => {
    const bot = arena.bot;
    await kit(true);
    await layThePlace();
    await toPlace(START, 180);
    await eventually(() => bot.entity.onGround, "at the walk's start", 10000);
    await vitals();
    const track = setInterval(() => w0track.push(`${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)} ${keysNow()}`), 1000);
    const w0track: string[] = [];
    const arrows0 = bot.inventory.items().filter((i) => i.name === "arrow").reduce((n, i) => n + i.count, 0);
    const stopGhast = await theGhast(false);
    await sleep(500);
    const w = watch();
    arena.body.reflexes.start();
    await sleep(500);
    const undoWalk = searchWalk();
    void program(GOTO, 40000).then((r) => {
      w.program = `${((Date.now() - w.t0) / 1000).toFixed(2)}s ${JSON.stringify(r).slice(0, 400)}`;
    });
    await until(w, 40000);
    clearInterval(track);
    w.track = w0track;
    const arrows = arrows0 - bot.inventory.items().filter((i) => i.name === "arrow").reduce((n, i) => n + i.count, 0);
    await endCase(w, stopGhast);
    undoWalk();
    result("bow", rep, summary(w, { arrows }));
    check(w);
  });
}

test("range: the hits per arrow at a fresh live ghast by range, its drift under way, the full draw and its lead", { skip: !want("range") || TREE !== "fix", timeout: 3_600_000 }, async () => {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.cmd("clear {bot}");
  await arena.cmd("give {bot} minecraft:bow 1");
  await arena.cmd("give {bot} minecraft:arrow 64");
  await eventually(() => bot.inventory.items().some((i) => i.name === "arrow"), "the bow and arrows", 8000);
  // Out of the arena's box (its walls are barrier blocks, which stop arrows): a stone platform 7 by 7 in the open sky.
  const P = RANGE_AT;
  await arena.cmd(`execute in minecraft:overworld run fill ${P.x - 3} ${P.y - 1} ${P.z - 3} ${P.x + 3} ${P.y - 1} ${P.z + 3} minecraft:stone`);
  // A ring of barrier one high at the feet round it (below every arrow's way out of the bow): no push takes the bot off.
  await arena.cmd(`execute in minecraft:overworld run fill ${P.x - 4} ${P.y} ${P.z - 4} ${P.x + 4} ${P.y} ${P.z + 4} minecraft:barrier`);
  await arena.cmd(`execute in minecraft:overworld run fill ${P.x - 3} ${P.y} ${P.z - 3} ${P.x + 3} ${P.y} ${P.z + 3} minecraft:air`);
  await arena.cmd(`execute in minecraft:overworld run tp {bot} ${P.x + 0.5} ${P.y} ${P.z + 0.5} 180 0`);
  await eventually(() => Math.abs(bot.entity.position.x - (P.x + 0.5)) < 0.1 && Math.abs(bot.entity.position.z - (P.z + 0.5)) < 0.1 && bot.entity.onGround, "on the range's platform", 15000);
  // A ghast that drifts within 4 up or down takes the bot for its target and fires: the harness keeps the bot alive for the
  // count (resistance, fire resistance, regeneration); the aim is what is measured.
  await arena.cmd("effect give {bot} minecraft:resistance 1200 4 true");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 1200 0 true");
  await arena.cmd("effect give {bot} minecraft:regeneration 1200 2 true");
  const onPlatform = (): boolean => Math.abs(bot.entity.position.x - (P.x + 0.5)) < 3.6 && Math.abs(bot.entity.position.z - (P.z + 0.5)) < 3.6 && Math.abs(bot.entity.position.y - P.y) < 1.5;
  const ctx = arena.body.context(new AbortController().signal);
  const rows: string[] = [];
  for (const range of RANGES) {
    let hits = 0;
    let shot = 0;
    const speeds: number[] = [];
    const errors: string[] = [];
    const byRange: string[] = [];
    for (let i = 0; i < ARROWS; i++) {
      await arena.cmd("give {bot} minecraft:arrow 1");
      if (!onPlatform()) {
        errors.push(`off the platform before arrow ${i + 1} (deaths ${deaths}, at ${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)}): back`);
        await arena.cmd(`execute in minecraft:overworld run tp {bot} ${P.x + 0.5} ${P.y} ${P.z + 0.5} 180 0`);
        await eventually(onPlatform, "back on the platform", 15000);
      }
      if (!bot.inventory.items().some((it) => it.name === "bow")) {
        errors.push(`no bow before arrow ${i + 1} (deaths ${deaths}, at ${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)}): given again`);
        await arena.cmd("give {bot} minecraft:bow 1");
        await eventually(() => bot.inventory.items().some((it) => it.name === "bow"), "the bow again", 8000);
      }
      // The last one gone from the client first (a killed one lingers through its death), then a new one by its id.
      await arena.cmd(`kill @e[type=minecraft:ghast,tag=${TAG}]`);
      await eventually(() => !Object.values(bot.entities).some((e) => e.name === "ghast"), "the last ghast gone", 10000).catch(() => undefined);
      const before = new Set(Object.values(bot.entities).filter((e) => e.name === "ghast").map((e) => e.id));
      const p = bot.entity.position;
      // Off to the north, a little to either side, RANGE_UP over the feet (a ghast takes a target only within 4 up or down: it drifts and does not shoot).
      const across = (i % 2 === 0 ? 1 : -1) * (i % 3) * 2;
      await arena.cmd(`summon minecraft:ghast ${(p.x + across).toFixed(1)} ${(p.y + RANGE_UP).toFixed(1)} ${(p.z - Math.sqrt(Math.max(0, range * range - RANGE_UP * RANGE_UP - across * across))).toFixed(1)} {PersistenceRequired:1b,Tags:["${TAG}"]}`);
      const found = (): Entity | undefined => Object.values(bot.entities).find((e) => e.name === "ghast" && !before.has(e.id) && e.position.distanceTo(p) > range - 8);
      await eventually(() => found() !== undefined, "the ghast at the client", 8000);
      const ghast = found() as Entity;
      // Its drift under way RANGE_WAIT_MS (a ghast just summoned starts from rest; one met on the way has flown a while).
      await sleep(RANGE_WAIT_MS - 1000);
      const b = ghast.position.clone();
      await sleep(1000);
      speeds.push(ghast.position.distanceTo(b) / 20);
      const at = Math.round(bot.entity.position.offset(0, 1.52, 0).distanceTo(ghast.position.offset(0, 2, 0)));
      const out = await shootOnce(ctx, ghast, "low", 0.5).catch((e: unknown) => ({ hit: false, killed: false, error: e instanceof Error ? e.message : String(e) }));
      shot += 1;
      if (out.hit) hits += 1;
      byRange.push(`${at}${out.hit ? "+" : "-"}`);
      if (bot.health < 20) errors.push(`health ${r1(bot.health)} after arrow ${i + 1}`);
      if ("error" in out) errors.push(String(out.error).slice(0, 120));
    }
    const speed = speeds.reduce((s, v) => s + v, 0) / Math.max(1, speeds.length);
    rows.push(`${range}: ${hits}/${shot}`);
    result("range", range, { hits, arrows: shot, perArrow: Math.round((hits / Math.max(1, shot)) * 100) / 100, drift: `${speed.toFixed(3)} blocks a tick (its last second before the draw)`, at: byRange.join(" "), errors });
  }
  await arena.cmd(`kill @e[type=minecraft:ghast,tag=${TAG}]`);
  await arena.cmd(`execute in minecraft:overworld run fill ${P.x - 4} ${P.y - 1} ${P.z - 4} ${P.x + 4} ${P.y} ${P.z + 4} minecraft:air`);
  console.log(`${TAG} range: ${rows.join(", ")}`);
});

// Round 10m on the server: zombies one after another out of a cave at a bot out of full gear (z10b-s2, the line ec38750,
// 12.5 min, "slain by Zombie"). The owner's word (2026-11-25): such a wave is a group, the bot flees (and seals the way)
// back up its own stair rather than fighting them one by one or running into the open cave.
//
// The place is 10d's fixture 10d-z10b-stair (the stair's foot and the cave as the seed makes them), laid before each rep,
// with the run's stairs dug in: the second stair, the refused step and the model's step into the cave, the pathfinder's
// dirt under the step (the run's state at 12.07, 10d's "mouth"), and the run's whole first stair from the surface: its
// cells at x -563 from feet y 64 at z -12843 (where the run's digDown began) down to feet y 22 at z -12801 (10d's region
// copies: z = -12779 - y), encased in stone above the fixture's box (y 32 to 63: the live world there is no fixture),
// and a flat landing of stone at y 63 round its top (x -580..-546, z -12860..-12831, air to y 72 over it): the surface
// the run's stair came from, a way out as the run's was. The run's second stair began under the first's lowest step and
// dug its floor away (at (-563, 22, -12802)): down, a drop of 3; back up, a step with nothing under it.
//
// The run's kit at 11.98 (no armour, no shield, a stone and a wooden sword, 69 cobblestone and other stone, 12 meals), or
// the geared kit (full iron, an iron sword, a shield); vanilla perception, easy, night, natural spawning off. The head cell
// west of the bot's spot open (as by 12.38: the cave sees the spot). Each rep: the bot set on the landing at the stair's
// top and walked down the whole stair to its foot (the run's trail), then set at the run's spot in the cave
// (-562.5, 16, -12806.6) as in 10d (a jump of 2.9: the trail kept); the model waits (mc.wait). Cases (WAVE10M names them,
// default "wave,low,geared,single"; WAVE10M_REPS the reps, default 2; WAVE10M_MS a case's time, default 60 s; the A/B of
// docs/phases/10m.md ran wave 60 s, low and geared 45 s, single 40 s, one rep a run, the trees alternating):
//  1. "wave": bare; zombie A in the pit at the bot's side at once (the run's 12.07, 1.9 off), B at 3 s and C at 8 s where
//     they come out of the cave (4.3 and 6.2 off, walks of 4 and 6 to the spot); the run's skeleton in the cave's south
//     part (18 off). The line fights them one at a time; the fix reads a wave when one comes while the one before is
//     fought and flees back up the stair (the tower of 3 at its cut).
//  2. "geared": the same in full iron with an iron sword and a shield: fought as before (7z, 8p: the full kit fights up to
//     five zombies), no wave read.
//  3. "single": bare, zombie A alone: fought as before (one alone, a single fight).
//  4. "low": 10d's "flight" (the low-health flight's moment, 12.38): bare at health 7, zombie C at hand in the pit, the
//     skeleton. Where the flight goes: on the line its leg far along the trail walks a part of a plan under the stair into
//     the open cave; with 10m's legs along the trail it climbs the cut.
// Measured per rep (one MEASURE line): alive, the lowest health, the mobs' blows and arrows, the reactions (with the
// group read's words), the flights and where each ended (top: the stair above its cut or the landing; stair: below the
// cut; cave: the fixture's open cave; other: the world's own cave beyond the fixture), the seconds in the fixture's open
// cave, the blocks placed, the end. 10m3 (docs/phases/10m3.md): the blows on the stair below its cut, the falls off the cut's
// tower, the seconds in the pocket south of it, the fights where it stands (fight_close), the answers to the zombie at the
// heels (stairHeel.ts: STAIR10M3=off measures the line).
// WAVE10M_LOG a file for the tick log.
// Run with: npx tsx tools/coordinator/lockrun.ts 8 "10m wave" --limit 90 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/zombieWave10m.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { airTrailOf } from "./airPocket";
import { caveCellTest, inCaveAt } from "./bareCave";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { forgetCave, forgetCaveCues } from "./caves";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { forgetStripMine } from "./stripMine";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, siteLookup, unloadSite } from "./testing/siteFixture";
import { armed, summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.WAVE10M ?? "wave,low,geared,single").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Math.max(1, Number(process.env.WAVE10M_REPS ?? 2));
const CASE_MS = Number(process.env.WAVE10M_MS ?? 60_000);
const LOG = process.env.WAVE10M_LOG ?? "";
const SITE = "10d-z10b-stair";
const TAG = "w10m";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

const fixture = readSite(SITE);
const look = siteLookup(fixture);
const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => look(new Vec3(x, y, z));
const isCave = caveCellTest(lookup);
const inCave = (p: P): boolean => inCaveAt(isCave, lookup, p.x, p.y, p.z);

const X = -563;
/** The stair's top: feet y 64 at z -12843 (the run's start of its digDown), the landing's floor at y 63. */
const TOP_Y = 64;
const LANDING = { x0: -580, x1: -546, z0: -12860, z1: -12831, floor: 63, top: 72 };
/** The run's whole first stair: feet y at z -12779 - y, three cells each; the last two cells at z -12800. */
const FIRST_STAIR: P[] = [];
for (let y = 22; y <= TOP_Y; y++) for (let dy = 0; dy <= 2; dy++) FIRST_STAIR.push({ x: X, y: y + dy, z: -12779 - y });
FIRST_STAIR.push({ x: X, y: 22, z: -12800 }, { x: X, y: 23, z: -12800 });
/** The encasing stone over the fixture's box (y 32 to the landing's floor), one each side of the stair. */
const CASE = { x0: X - 1, x1: X + 1, y0: 32, y1: LANDING.floor, z0: -12779 - TOP_Y - 1, z1: -12810 };
/** The second stair (the run's stripMine, north from y 22): feet y 21 at z -12802 to feet y 18 at z -12805. */
const SECOND_STAIR: P[] = [];
for (const [y, z] of [[21, -12802], [20, -12803], [19, -12804], [18, -12805]] as Array<[number, number]>) for (let dy = 0; dy <= 2; dy++) SECOND_STAIR.push({ x: X, y: y + dy, z });
const STEP: P[] = [{ x: X, y: 17, z: -12806 }, { x: X, y: 18, z: -12806 }, { x: X, y: 19, z: -12806 }];
const INTO: P[] = [{ x: X, y: 17, z: -12807 }, { x: X, y: 18, z: -12807 }];
const FLIGHT_OPEN: P[] = [{ x: -564, y: 17, z: -12807 }];
const SCAFFOLD: P = { x: X, y: 16, z: -12806 };
/** The landing's spot by the stair's top, the stair's foot (the run's 11.95 spot) and the bot's spot in the cave at 12.09. */
const START: P = { x: -562.5, y: TOP_Y, z: -12844.5 };
const FOOT: P = { x: -562.5, y: 18, z: -12804.5 };
const IN_CAVE: P = { x: -562.5, y: 16, z: -12806.6 };
/** A at the run's 12.07 spot (2.2 off, in the pit); B and C where they come into the spot's sight out of the cave (offline: 6.2 and 7.8 off, walks of 6 and 8 to the pit). */
const WAVE_A: P = { x: -563.5, y: 15, z: -12805.4 };
const WAVE_B: P = { x: -566.5, y: 15, z: -12805.5 };
const WAVE_C: P = { x: -567.5, y: 13, z: -12804.5 };
const SKELETON: P = { x: -558.5, y: 8, z: -12822.5 };
/** "low": zombie C where it stood as the run's flight began (12.38). */
const LOW_C: P = { x: -563.3, y: 15, z: -12806.8 };

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const HERE = { x: -563, y: 40, z: -12825 };

before(async () => {
  arena = await openArena("Wave10m");
  setPerception(arena.bot, VANILLA);
  await cmd("difficulty easy");
  await cmd("gamerule spawn_mobs false");
  await cmd("tick unfreeze");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await ow(`kill @e[type=!minecraft:player,x=${HERE.x},y=${HERE.y},z=${HERE.z},distance=..70]`).catch(() => undefined);
  // The stair over the fixture's box shut again (the landing stays: no other test's place).
  await ow(`fill ${CASE.x0} ${CASE.y0} ${CASE.z0} ${CASE.x1} ${CASE.y1} ${CASE.z1} minecraft:stone`).catch(() => undefined);
  await unloadSite(ow, fixture).catch(() => undefined);
  await ow(`forceload remove ${LANDING.x0} ${LANDING.z0} ${LANDING.x1} ${LANDING.z1}`).catch(() => undefined);
  await cmd("gamerule spawn_mobs true").catch(() => undefined);
  await cmd("time set day").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await sleep(300);
});

const nameAt = (p: P): string | undefined => arena.bot.blockAt(new Vec3(p.x, p.y, p.z))?.name;

async function setCells(cells: readonly P[], block: string): Promise<void> {
  for (const c of cells) await ow(`setblock ${c.x} ${c.y} ${c.z} minecraft:${block}`);
}

/** The place laid afresh (the bot over it meanwhile), the landing and the encased stair, every entity in it gone, the bot's memories cleared. */
async function layPlace(): Promise<void> {
  const bot = arena.bot;
  await cmd("effect give {bot} minecraft:slow_falling 120 0 true");
  await cmd("effect give {bot} minecraft:resistance 120 4 true");
  await ow(`tp {bot} ${HERE.x + 0.5} 120 ${HERE.z + 0.5}`);
  await eventually(() => Math.hypot(bot.entity.position.x - HERE.x - 0.5, bot.entity.position.z - HERE.z - 0.5) < 1 && bot.entity.position.y > 100, "the bot over the place", 20000);
  await eventually(() => !!bot.blockAt(new Vec3(fixture.kept.x0, 20, fixture.kept.z0)) && !!bot.blockAt(new Vec3(LANDING.x0, 60, LANDING.z0)) && !!bot.blockAt(new Vec3(LANDING.x1, 60, LANDING.z0)), "the place's chunks at the client", 30000);
  await ow(`forceload add ${LANDING.x0} ${LANDING.z0} ${LANDING.x1} ${LANDING.z1}`);
  await laySite(ow, fixture);
  await ow(`fill ${CASE.x0} ${CASE.y0} ${CASE.z0} ${CASE.x1} ${CASE.y1} ${CASE.z1} minecraft:stone`);
  await ow(`fill ${LANDING.x0} ${LANDING.floor} ${LANDING.z0} ${LANDING.x1} ${LANDING.floor} ${LANDING.z1} minecraft:stone`);
  await ow(`fill ${LANDING.x0} ${LANDING.floor + 1} ${LANDING.z0} ${LANDING.x1} ${LANDING.top} ${LANDING.z1} minecraft:air`);
  await setCells(FIRST_STAIR, "air");
  await setCells([...SECOND_STAIR, ...STEP, ...INTO, ...FLIGHT_OPEN], "air");
  await setCells([SCAFFOLD], "dirt");
  for (let k = 0; k < 2; k++) {
    await ow(`kill @e[type=!minecraft:player,x=${HERE.x},y=${HERE.y},z=${HERE.z},distance=..70]`);
    await sleep(1000);
  }
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  forgetCave(bot);
  forgetCaveCues(bot);
  forgetStripMine(bot);
  await eventually(() => FIRST_STAIR.every((c) => nameAt(c) === "air") && nameAt(SCAFFOLD) === "dirt", "the stairs at the client", 20000);
}

/** The run's kit at 11.98 (no armour, no shield), or full iron with an iron sword and a shield; full health and food, at night. */
async function kit(geared: boolean): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 10 true");
  const items: Array<[string, number]> = [
    ["stone_pickaxe", 1], ["stone_sword", 1], ["wooden_pickaxe", 1], ["wooden_sword", 1],
    ["cobblestone", 64], ["cobblestone", 5], ["diorite", 25], ["granite", 11], ["gravel", 13], ["andesite", 10], ["dirt", 5],
    ["birch_planks", 13], ["birch_log", 5], ["cooked_chicken", 8], ["cooked_mutton", 4], ["coal", 6],
    ["crafting_table", 1], ["furnace", 1], ["birch_door", 3]
  ];
  if (geared) items.unshift(["iron_sword", 1], ["shield", 1]);
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  if (geared) {
    for (const [slot, item] of [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  }
  await eventually(() => bot.inventory.items().some((i) => i.name === "birch_door") && bot.inventory.items().filter((i) => i.name === "cobblestone").reduce((s, i) => s + i.count, 0) >= 69, "the kit", 10000);
  await cmd("time set 14500");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
}

async function summonMob(type: string, p: P): Promise<void> {
  const extra = type === "zombie" ? ",IsBaby:0b" : "";
  // bows1 (docs/phases/bows1.md): a skeleton with its bow (a /summon with NBT gives none: it struck at hand before).
  const out = await summonArmed(ow, `summon minecraft:${type} ${p.x} ${p.y} ${p.z} ${armed(type, `{PersistenceRequired:1b,CanPickUpLoot:0b${extra},Tags:["${TAG}"]}`)}`);
  assert.match(out, /Summoned/, out);
}

const MOBS = ["zombie", "skeleton"];
const mobsSeen = (): Array<{ id: number; name: string; position: Vec3 }> =>
  Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && MOBS.includes(e.name ?? "") && e.position && e.isValid !== false && e.position.distanceTo(arena.bot.entity.position) <= 40) as Array<{ id: number; name: string; position: Vec3 }>;

/** 10m3: the cut's column (the tower of 3 at (-563, 21..23, -12802)) and the pocket south of it (z -12801, -12800 at feet 22: a dead end). */
const CUT_Z = -12802;
const inColumn = (p: P): boolean => Math.floor(p.x) === X && Math.floor(p.z) === CUT_Z;
const inPocket = (p: P): boolean => Math.floor(p.x) === X && Math.floor(p.z) >= CUT_Z + 1 && Math.floor(p.z) <= CUT_Z + 2 && p.y >= 21.5 && p.y < 24.5;
const STAIR_CELLS = new Set([...FIRST_STAIR, ...SECOND_STAIR, ...STEP, ...INTO].map((c) => `${c.x},${c.y},${c.z}`));
/** Where a place is: the landing or the stair above the cut (feet y 24 or higher: "top"), the stair below it, the open cave (the fixture's), or elsewhere. */
function whereIs(p: P): string {
  const c = { x: Math.floor(p.x), y: Math.floor(p.y + 0.05), z: Math.floor(p.z) };
  if (c.y >= LANDING.floor + 1 && c.x >= LANDING.x0 && c.x <= LANDING.x1 && c.z >= LANDING.z0 && c.z <= LANDING.z1) return "top";
  if (STAIR_CELLS.has(`${c.x},${c.y},${c.z}`) || STAIR_CELLS.has(`${c.x},${c.y - 1},${c.z}`)) return c.y >= 23 ? "top" : "stair";
  if (inCave(p)) return "cave";
  return `other ${fmt(p)}`;
}

interface Watched {
  alive: boolean;
  lowest: number;
  blows: number;
  arrows: number;
  lost: number;
  caveS: number;
  reactions: string[];
  flights: string[];
  firstFlight: string;
  placed: number;
  end: string;
  /** 10m2: the dig-ins and walls said on the way (the "walls" events, 19c's and 20a's), the retreat's words (flight_back). */
  walls: string[];
  back: string[];
  /**
   * 10m3 (docs/phases/10m3.md): the zombie at the heels up the stair. `stairBlows` the mobs' blows taken on the stair below its
   * cut (whereIs "stair": the second stair, the cut's column, the first stair's lowest step); `towerFalls` the times the bot
   * came off the cut's tower (its feet 21.5 or higher in the cut's column, then, before the top, in the pocket south of it or
   * back at 21.2 or lower); `pocket` the seconds in that pocket (the first stair's lowest step and the cells south of it: a
   * dead end); `cutFights` the fights where it stands (fight_close); `heel` what the heel's answer said (its "stair_heel" event).
   */
  stairBlows: number;
  towerFalls: number;
  pocket: number;
  cutFights: number;
  heel: string[];
}

/** One rep: the reflexes on (from the walk down), the mobs summoned at their delays, the model waiting. */
async function watch(label: string, mobs: Array<[string, P, number]>): Promise<Watched> {
  const bot = arena.bot;
  let lowest = bot.health;
  let died = false;
  const t0 = Date.now();
  const secs = (t = Date.now()): number => r1((t - t0) / 1000);
  const ticks: string[] = [];
  const note = (line: string): void => {
    if (ticks.length < 8000) ticks.push(`${secs()} ${line}`);
  };
  const reactions: string[] = [];
  const flights: string[] = [];
  let firstFlight = "";
  let reacting: string | null = null;
  const onStart = (data: { name: string; why: string }): void => {
    reacting = data.name;
    if (data.name === "fight_close") cutFights += 1;
    const wave = /a wave: \d+/.exec(String(data.why))?.[0];
    reactions.push(`${secs()} ${data.name} h${r1(bot.health)}${wave ? ` (${wave})` : ""}`);
    if (!firstFlight && /^flee/.test(data.name)) firstFlight = `${secs()} ${data.name} h${r1(bot.health)}`;
    // 10m2: the trail the flight's retreat goes back along (its last points), and where the mobs are.
    if (/^flee/.test(data.name)) {
      const trail = (arena.body.reflexes as unknown as { trail: P[] }).trail;
      note(`TRAIL ${trail.length}: ${trail.slice(-14).map((q) => fmt(q)).join(" ")}`);
    }
    note(`REACTION ${data.name}: ${String(data.why).slice(0, 300)}`);
  };
  const onEnd = (data: { name: string; outcome: string }): void => {
    const p = bot.entity.position;
    if (/^flee/.test(data.name)) flights.push(`${data.name} -> ${whereIs(p)} y${r1(p.y)}${/sealed the passage/.test(String(data.outcome)) ? " sealed" : ""}`);
    reacting = null;
    note(`END ${data.name} at ${fmt(p)}: ${String(data.outcome).slice(0, 500)}`);
  };
  const onDeath = (): void => {
    died = true;
  };
  const stoneBefore = bot.inventory.items().filter((i) => ["cobblestone", "dirt"].includes(i.name)).reduce((s, i) => s + i.count, 0);
  let blows = 0;
  let arrows = 0;
  let lost = 0;
  // 10m3: the blows on the stair, the falls off the cut's tower, the pocket, the fights where it stands, the heel's answers.
  let stairBlows = 0;
  let towerFalls = 0;
  let pocket = 0;
  let cutFights = 0;
  const heel: string[] = [];
  let onTower = false;
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const d = data as { damage: string; cause: { name?: string } | null; health: number[]; reaction: string | null; at: number[] };
    if (d.damage === "mob_attack") {
      blows += 1;
      if (whereIs({ x: d.at[0], y: d.at[1], z: d.at[2] }) === "stair") stairBlows += 1;
    } else if (d.damage === "arrow" || d.damage === "mob_projectile") arrows += 1;
    lost += Math.max(0, d.health[0] - d.health[1]);
    note(`HURT ${d.cause?.name ?? d.damage} ${d.damage} ${d.health[0]}->${d.health[1]} at ${fmt({ x: d.at[0], y: d.at[1], z: d.at[2] })} ${d.reaction ?? "-"}`);
  });
  let lastLine = "";
  let n = 0;
  const onTick = (): void => {
    const q = bot.entity.position;
    // 10m3: on the cut's tower (its column at 21.5 or higher), then off it before the top: a fall off the tower.
    if (inColumn(q) && q.y >= 21.5) onTower = true;
    else if (onTower && whereIs(q) === "top") onTower = false;
    else if (onTower && (inPocket(q) || q.y <= 21.2)) {
      towerFalls += 1;
      onTower = false;
      note(`TOWERFALL at ${fmt(q)}`);
    }
    if (!LOG) return;
    const p = bot.entity.position;
    const c = bot.controlState;
    const keys = (["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const).filter((k) => c[k]).map((k) => k[0]).join("") || "-";
    const line = `keys ${keys} ${bot.pathfinder.isMoving() ? "M" : ""}${bot.entity.onGround ? "g" : "a"} held ${bot.heldItem?.name ?? "-"} ${reacting ?? "-"}`;
    if (line !== lastLine || n % 10 === 0) note(`${fmt(p)} h${r1(bot.health)} ${line}; ${mobsSeen().map((e) => `${e.name} ${r1(e.position.distanceTo(p))}`).join(" ")}`);
    lastLine = line;
    n += 1;
  };
  const onStall = (why: unknown): void => note(`STALL ${String(why).slice(0, 200)}`);
  const onBack = (text: unknown): void => {
    back.push(`${secs()} ${String(text).slice(0, 160)}`);
    note(`BACK ${String(text).slice(0, 400)}`);
  };
  const onPlan = (plan: unknown): void => note(`PLAN ${JSON.stringify(plan).slice(0, 300)}`);
  // 10m2 (docs/phases/10m2.md): the dig-ins and walls (19c's, 20a's), the dead ends read, for the record.
  const walls: string[] = [];
  const back: string[] = [];
  const onWalls = (text: unknown): void => {
    if (walls.length < 12) walls.push(`${secs()} ${String(text).slice(0, 220)}`);
    note(`WALLS ${String(text).slice(0, 400)}`);
  };
  const onDeadEnd = (d: unknown): void => note(`DEADEND ${JSON.stringify(d).slice(0, 300)}`);
  const onHeel = (text: unknown): void => {
    if (heel.length < 12) heel.push(`${secs()} ${String(text).slice(0, 160)}`);
    note(`HEEL ${String(text).slice(0, 400)}`);
  };
  type PathNode = { x: number; y: number; z: number; toPlace?: Array<{ x: number; y: number; z: number; dx: number; dy: number; dz: number }> };
  const onPath = (r: { status: string; path: PathNode[] }): void => {
    if (!LOG || !reacting || !/^flee/.test(reacting)) return;
    const nodes = r.path.slice(0, 12).map((n) => `${n.x},${n.y},${n.z}${n.toPlace?.length ? `[+${n.toPlace.map((t) => `${t.x + t.dx},${t.y + t.dy},${t.z + t.dz}`).join("/")}]` : ""}`);
    note(`PATH ${r.status} ${r.path.length}: ${nodes.join(" ")}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("flight_stall" as never, onStall as never);
  bot.on("flight_back" as never, onBack as never);
  bot.on("flight_plan" as never, onPlan as never);
  bot.on("path_update" as never, onPath as never);
  bot.on("walls" as never, onWalls as never);
  bot.on("flight_dead_end" as never, onDeadEnd as never);
  bot.on("stair_heel" as never, onHeel as never);
  bot.once("death", onDeath);
  bot.on("physicsTick", onTick);
  let caveS = 0;
  try {
    let timeUp = false;
    const model = (async (): Promise<void> => {
      while (!died && !timeUp) {
        const r = await arena.body.runProgram("await mc.wait(5000); return 1;", { timeoutMs: 8000 }).catch(() => undefined);
        if (!r || (r.status !== "ok" && /time is up/.test(String((r.error as { message?: string } | undefined)?.message ?? "")))) break;
      }
    })();
    const summons = mobs.map(([type, at, delay]) => sleep(delay).then(() => (died ? undefined : summonMob(type, at).then(() => note(`SUMMON ${type} at ${fmt(at)}`)))));
    let lastTrack = 0;
    while (Date.now() - t0 < CASE_MS && !died) {
      const p = bot.entity.position;
      lowest = Math.min(lowest, bot.health);
      if (inCave(p)) caveS += 0.1;
      if (inPocket(p)) pocket += 0.1;
      if (Date.now() - lastTrack >= 1000) {
        lastTrack = Date.now();
        note(`TRACK ${fmt(p)} h${r1(bot.health)} ${reacting ?? "-"} ${whereIs(p)} [${mobsSeen().map((e) => `${e.name[0]} ${r1(e.position.distanceTo(p))}`).join(" ")}]`);
      }
      await sleep(100);
    }
    timeUp = true;
    arena.body.interrupt("the case's time is up");
    await Promise.race([model, sleep(5000)]);
    await Promise.allSettled(summons);
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("flight_stall" as never, onStall as never);
    bot.removeListener("flight_back" as never, onBack as never);
    bot.removeListener("flight_plan" as never, onPlan as never);
    bot.removeListener("path_update" as never, onPath as never);
    bot.removeListener("walls" as never, onWalls as never);
    bot.removeListener("flight_dead_end" as never, onDeadEnd as never);
    bot.removeListener("stair_heel" as never, onHeel as never);
    bot.removeListener("death", onDeath);
    bot.removeListener("physicsTick", onTick);
    stopHits(bot);
    arena.body.reflexes.stop();
    await Promise.race([arena.body.reflexes.settled(), sleep(5000)]);
    bot.clearControlStates();
  }
  const stoneAfter = bot.inventory.items().filter((i) => ["cobblestone", "dirt"].includes(i.name)).reduce((s, i) => s + i.count, 0);
  if (LOG) fs.appendFileSync(LOG, `\n==== ${label} ====\n${ticks.join("\n")}\n`);
  return { alive: !died, lowest: r1(lowest), blows, arrows, lost: r1(lost), caveS: r1(caveS), reactions, flights, firstFlight, placed: died ? -1 : Math.max(0, stoneBefore - stoneAfter), end: died ? "dead" : `${fmt(bot.entity.position)} ${whereIs(bot.entity.position)}`, walls, back, stairBlows, towerFalls, pocket: r1(pocket), cutFights, heel };
}

function measure(label: string, fields: Record<string, unknown>): void {
  const line = `MEASURE ${label} ${JSON.stringify(fields)}`;
  console.log(line);
  if (LOG) fs.appendFileSync(LOG, `${line}\n`);
}

/** The bot set at `at`, on ground. */
async function setBot(at: P, yaw = 0): Promise<void> {
  const bot = arena.bot;
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await eventually(() => Math.hypot(bot.entity.position.x - at.x, bot.entity.position.z - at.z) < 0.6 && Math.abs(bot.entity.position.y - at.y) < 0.6 && bot.entity.onGround, `the bot at ${fmt(at)}`, 20000);
  await cmd("effect clear {bot}");
  await sleep(500);
}

/** From the landing down the whole stair to its foot (the run's trail), the reflexes on; then set at the run's spot in the cave. */
async function downIntoTheCave(): Promise<number> {
  await setBot(START, 0);
  arena.body.reflexes.start();
  (arena.body.reflexes as unknown as { trail: unknown[] }).trail = [];
  airTrailOf(arena.bot).length = 0;
  const r = await arena.body.runProgram(`return await mc.goTo({ x: ${FOOT.x}, y: ${FOOT.y}, z: ${FOOT.z} }, { range: 0, timeoutMs: 90000 });`, { timeoutMs: 100000 });
  assert.equal(r.status, "ok", `the walk down: ${r.status} ${String((r.error as { message?: string } | undefined)?.message ?? "")}`);
  await ow(`tp {bot} ${IN_CAVE.x} ${IN_CAVE.y} ${IN_CAVE.z} 90 0`);
  await eventually(() => Math.abs(arena.bot.entity.position.y - IN_CAVE.y) < 0.3 && arena.bot.entity.onGround, "the bot in the cave at the stair's foot", 10000);
  return (arena.body.reflexes as unknown as { trail: unknown[] }).trail.length;
}

const reps = Array.from({ length: REPS }, (_, i) => i + 1);

describe("10m: zombies one after another out of the cave at the stair's foot (z10b-s2)", { timeout: 3_600_000 }, () => {
  for (const rep of reps) {
    test(`wave (rep ${rep}): bare, A at hand, B and C coming out of the cave while the one before is fought`, { skip: !want("wave") }, async () => {
      await layPlace();
      await kit(false);
      const trail = await downIntoTheCave();
      const w = await watch(`wave rep ${rep}`, [["zombie", WAVE_A, 0], ["zombie", WAVE_B, 3000], ["zombie", WAVE_C, 8000], ["skeleton", SKELETON, 0]]);
      measure("wave", { rep, trail, ...w });
    });

    test(`geared (rep ${rep}): the same wave at full iron, an iron sword and a shield: fought as before`, { skip: !want("geared") }, async () => {
      await layPlace();
      await kit(true);
      const trail = await downIntoTheCave();
      const w = await watch(`geared rep ${rep}`, [["zombie", WAVE_A, 0], ["zombie", WAVE_B, 3000], ["zombie", WAVE_C, 8000], ["skeleton", SKELETON, 0]]);
      measure("geared", { rep, trail, ...w });
    });

    test(`single (rep ${rep}): bare, zombie A alone: fought as before`, { skip: !want("single") }, async () => {
      await layPlace();
      await kit(false);
      const trail = await downIntoTheCave();
      const w = await watch(`single rep ${rep}`, [["zombie", WAVE_A, 0]]);
      measure("single", { rep, trail, ...w });
    });

    test(`low (rep ${rep}): 10d's flight, health 7 in the cave at the stair's foot, a zombie at hand: where the flight goes`, { skip: !want("low") }, async () => {
      await layPlace();
      await kit(false);
      const trail = await downIntoTheCave();
      await cmd("damage {bot} 13 minecraft:magic");
      const w = await watch(`low rep ${rep}`, [["zombie", LOW_C, 0], ["skeleton", SKELETON, 0]]);
      measure("low", { rep, trail, ...w });
    });
  }
});

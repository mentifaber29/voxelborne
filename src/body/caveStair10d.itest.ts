// Round 10d on the server: the stair into a cave at night (z10b-s2, the line ec38750, 12.5 min, "slain by Zombie").
// At night (gatherFood stopped "night" at 9.5), no armour, no shield, a stone and a wooden sword, 12 meals: the model's
// mc.stripMine({ want: { iron: 32, coal: 16 } }) dug its stair north from (-563, 22, -12801); at y 18 the step's three
// cells at z -12806 were dug and its walk refused by 9d's cave guard ("step down to (-563, 17, -12806): refused, its way
// goes into an open cave at (-563, 16, -12806)"), the call ended "the stair down stopped at y 18 (the level is 16)", the
// step's cells left open over the cave. The model's own mc.digDown(16, { direction: "north", maxSteps: 8 }) then walked
// down through that opening into the cave (12.02); three zombies came one after another out of it (defend from 20 to 16,
// 18 to 13.5, 13.7 to 6.3); the low-health flight (12.38) took two more blows at the stair's foot and ran south and down
// into the cave, where a skeleton's arrow and the zombie after it killed the bot at 12.51.
//
// The place is the fixture 10d-z10b-stair (dumpSite.ts on server 6, which had never generated it: the stair's foot and the
// cave as the seed makes them), laid in place before each rep; the run's first stair (its cells at x -563 from feet y 31
// at z -12810 down to feet y 22 at z -12801, read from server 2's region files after the death) dug by the test. The run's
// kit at 11.98 (no armour, no shield, a stone and a wooden sword, a stone and a wooden pickaxe, 69 cobblestone and other
// stone, 12 meals), vanilla perception, easy, night, natural spawning off. Cases (CAVE10D names them, default
// "stair,mouth"; CAVE10D_REPS the reps, default 2; CAVE10D_MS a case's time, default 75 s):
//  1. "stair": the bot walks down the first stair from feet y 31 to (-562.5, 22, -12800.5) (its trail), then the run's
//     mc.stripMine({ want: { iron: 32, coal: 16 } }) (maxSeconds 90 here); three zombies summoned in the cave (where the run
//     heard them: one south-west below about 5 off, one west about 8, one south-west below about 8) and the run's skeleton
//     at its place in the cave's south part as the stair passes y 20. When the call stops with its stair at a cave (the
//     line), the run's next program: mc.digDown(16, { direction: "north", maxSteps: 8 }), then the model waits (mc.wait).
//  2. "mouth": the reflexes at the cave's mouth alone (questions 2 and 3 of the round): the run's stairs and the opened
//     step dug as at 12.07 (the scaffold's dirt at (-563, 16, -12806)), the bot walked down to the stair's foot and set at
//     the run's spot in the cave (-562.5, 16, -12806.6); zombie A 2.3 off, B 7 s later, C 13 s later (the run's times), the
//     skeleton; the model waits (mc.wait).
//  3. "flight": the low-health flight's moment (12.38): the bot at the run's spot in the cave at health 7 (the run's flight
//     began at 6.3, the defend stopped at 6), food full, zombie C at hand where it stood then (-563.3, 15, -12806.8), the
//     skeleton; the place as at that moment (the head cell west of the spot open: FLIGHT_OPEN); the model waits. Where
//     the flight goes: back up the stair or on into the cave.
// Measured per rep (one MEASURE line): alive, the lowest health, the mobs' blows and arrows, the stair's stop and whether
// the step's opening is shut at the call's end, the seconds the body was in an open cave (the fixture's cave cells, 8u's
// test), the deepest y, the reactions, where each flight ended (on the stair, in the cave, elsewhere), the end.
// CAVE10D_LOG a file for the tick log.
// Run with: npx tsx tools/coordinator/lockrun.ts 6 "10d stair" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/caveStair10d.itest.ts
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

const ONLY = (process.env.CAVE10D ?? "stair,mouth,flight").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Math.max(1, Number(process.env.CAVE10D_REPS ?? 2));
const CASE_MS = Number(process.env.CAVE10D_MS ?? 75_000);
const LOG = process.env.CAVE10D_LOG ?? "";
const SITE = "10d-z10b-stair";
const TAG = "d10";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

const fixture = readSite(SITE);
const look = siteLookup(fixture);
const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => look(new Vec3(x, y, z));
/** The fixture's open cave cells (8u's test on the place as the seed makes it). */
const isCave = caveCellTest(lookup);
const inCave = (p: P): boolean => inCaveAt(isCave, lookup, p.x, p.y, p.z);

const X = -563;
/** The run's first stair (its digDown south from the surface): feet y at z -12779 - y, three cells each; the last two cells at z -12800. */
const FIRST_STAIR: P[] = [];
for (let y = 22; y <= 31; y++) for (let dy = 0; dy <= 2; dy++) FIRST_STAIR.push({ x: X, y: y + dy, z: -12779 - y });
FIRST_STAIR.push({ x: X, y: 22, z: -12800 }, { x: X, y: 23, z: -12800 });
/** The second stair (the run's stripMine, north from y 22): feet y 21 at z -12802 to feet y 18 at z -12805. */
const SECOND_STAIR: P[] = [];
for (const [y, z] of [[21, -12802], [20, -12803], [19, -12804], [18, -12805]] as Array<[number, number]>) for (let dy = 0; dy <= 2; dy++) SECOND_STAIR.push({ x: X, y: y + dy, z });
/** The refused step's three cells (dug before its walk was refused) and the model's digDown step on into the cave. */
const STEP: P[] = [{ x: X, y: 17, z: -12806 }, { x: X, y: 18, z: -12806 }, { x: X, y: 19, z: -12806 }];
const INTO: P[] = [{ x: X, y: 17, z: -12807 }, { x: X, y: 18, z: -12807 }];
/**
 * Open at the flight's moment (12.38) in the run, rock as the seed makes it: the head cell west of the bot's spot (the
 * region files after the death: stone to air by 12.5), the way from the spot down into the pit at (-564, 15, -12807) and
 * on into the cave (the spot itself is one high: rock over (-562..-564, 17, -12807)).
 */
const FLIGHT_OPEN: P[] = [{ x: -564, y: 17, z: -12807 }];
/** The pathfinder's scaffold under the step (the run's dirt at (-563, 16, -12806): the cave's cell). */
const SCAFFOLD: P = { x: X, y: 16, z: -12806 };
/** The cell under the refused step: the cave's (the run's "open cave at (-563, 16, -12806)"). */
const MOUTH: P = { x: X, y: 16, z: -12806 };
/** The stair's top for the walk down (feet y 31, z -12810) and the second stair's start (the run's 11.77 spot). */
const TOP: P = { x: -562.5, y: 31, z: -12809.5 };
const STAIR_START: P = { x: -562.5, y: 22, z: -12800.5 };
/** The second stair's foot (the run's 11.95 spot) and the bot's spot in the cave at 12.09. */
const FOOT: P = { x: -562.5, y: 18, z: -12804.5 };
const IN_CAVE: P = { x: -562.5, y: 16, z: -12806.6 };

/** The run's mobs: zombies where it heard them at 11.98 (south-west below ~5, west ~10) and C (12.25: (-566.5, 13.2, -12801.7)); its skeleton (12.50: (-559.1, 8, -12823.1)). */
const ZOMBIE_A: P = { x: -564.5, y: 14, z: -12803.5 };
const ZOMBIE_B: P = { x: -570.5, y: 16, z: -12804.5 };
const ZOMBIE_C: P = { x: -565.5, y: 12, z: -12800.5 };
const SKELETON: P = { x: -558.5, y: 8, z: -12822.5 };
/** "flight": zombie C where it stood as the run's flight began (12.38: (-563.3, 15, -12806.8)). */
const FLIGHT_C: P = { x: -563.3, y: 15, z: -12806.8 };
/** "mouth": A at the run's 12.07 spot (2.2 off), B and C where they came from. */
const MOUTH_A: P = { x: -563.5, y: 15, z: -12805.4 };
const MOUTH_B: P = { x: -566.5, y: 15, z: -12805.5 };
const MOUTH_C: P = { x: -565.5, y: 12, z: -12800.5 };

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const HERE = { x: -563, y: 20, z: -12812 };

before(async () => {
  arena = await openArena("Stair10d");
  setPerception(arena.bot, VANILLA);
  await cmd("difficulty easy");
  await cmd("gamerule spawn_mobs false");
  await cmd("tick unfreeze");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await ow(`kill @e[type=!minecraft:player,x=${HERE.x},y=${HERE.y},z=${HERE.z},distance=..60]`).catch(() => undefined);
  await unloadSite(ow, fixture).catch(() => undefined);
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
const solidAt = (p: P): boolean => arena.bot.blockAt(new Vec3(p.x, p.y, p.z))?.boundingBox === "block";

async function setCells(cells: readonly P[], block: string): Promise<void> {
  for (const c of cells) await ow(`setblock ${c.x} ${c.y} ${c.z} minecraft:${block}`);
}

/** The place laid afresh (the bot over it meanwhile), every entity in it gone, the stairs of `stairs` dug, the bot's memories cleared. */
async function layPlace(stairs: "first" | "mouth" | "flight"): Promise<void> {
  const bot = arena.bot;
  await cmd("effect give {bot} minecraft:slow_falling 120 0 true");
  await cmd("effect give {bot} minecraft:resistance 120 4 true");
  await ow(`tp {bot} ${HERE.x + 0.5} 120 ${HERE.z + 0.5}`);
  await eventually(() => Math.hypot(bot.entity.position.x - HERE.x - 0.5, bot.entity.position.z - HERE.z - 0.5) < 1 && bot.entity.position.y > 100, "the bot over the place", 20000);
  await eventually(() => !!bot.blockAt(new Vec3(fixture.kept.x0, 20, fixture.kept.z0)) && !!bot.blockAt(new Vec3(fixture.kept.x1, 20, fixture.kept.z1)), "the place's chunks at the client", 30000);
  await laySite(ow, fixture);
  await setCells(FIRST_STAIR, "air");
  if (stairs !== "first") {
    await setCells([...SECOND_STAIR, ...STEP, ...INTO, ...(stairs === "flight" ? FLIGHT_OPEN : [])], "air");
    await setCells([SCAFFOLD], "dirt");
  }
  for (let k = 0; k < 2; k++) {
    await ow(`kill @e[type=!minecraft:player,x=${HERE.x},y=${HERE.y},z=${HERE.z},distance=..60]`);
    await sleep(1000);
  }
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  forgetCave(bot);
  forgetCaveCues(bot);
  forgetStripMine(bot);
  await eventually(() => FIRST_STAIR.every((c) => nameAt(c) === "air") && (stairs === "first" || nameAt(SCAFFOLD) === "dirt"), "the stairs at the client", 20000);
}

/** The run's kit at 11.98 (no armour, no shield), full health and food, at night. */
async function kit(): Promise<void> {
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
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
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

type Result = Awaited<ReturnType<Arena["body"]["runProgram"]>>;

/** Where a place is: on the bot's stairs (x -563, the stairs' cells and the step), in an open cave (the fixture's), or elsewhere. */
function whereIs(p: P): string {
  if (inCave(p)) return "cave";
  const c = { x: Math.floor(p.x), y: Math.floor(p.y + 0.05), z: Math.floor(p.z) };
  const on = [...FIRST_STAIR, ...SECOND_STAIR, ...STEP, ...INTO].some((s) => s.x === c.x && s.y === c.y && s.z === c.z);
  return on ? "stair" : `other ${fmt(p)}`;
}

interface Watched {
  alive: boolean;
  lowest: number;
  blows: number;
  arrows: number;
  lost: number;
  caveS: number;
  deepest: number;
  reactions: string[];
  flights: string[];
  stopped: string;
  shut: boolean | null;
  tunnel: number | null;
  dig: string;
  end: string;
}

/** One rep: the reflexes on, `model` the program(s) of the model, `mobs` the summons (at the trigger, each after its delay). */
async function watch(label: string, spec: { model: (died: () => boolean, note: (s: string) => void) => Promise<{ stopped: string; shut: boolean | null; tunnel: number | null; dig: string }>; trigger: () => boolean; mobs: Array<[string, P, number]> }): Promise<Watched> {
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
  let reacting: string | null = null;
  const onStart = (data: { name: string; why: string }): void => {
    reacting = data.name;
    reactions.push(`${secs()} ${data.name} h${r1(bot.health)}`);
    note(`REACTION ${data.name}: ${String(data.why).slice(0, 300)}`);
  };
  const onEnd = (data: { name: string; outcome: string }): void => {
    const p = bot.entity.position;
    if (/^flee/.test(data.name)) flights.push(`${data.name} -> ${whereIs(p)} y${r1(p.y)}`);
    reacting = null;
    note(`END ${data.name} at ${fmt(p)}: ${String(data.outcome).slice(0, 300)}`);
  };
  const onDeath = (): void => {
    died = true;
  };
  const onStrip = (line: unknown): void => note(`STRIP ${String(line).slice(0, 300)}`);
  const onCave = (line: unknown): void => note(`CAVE ${String(line).slice(0, 300)}`);
  let blows = 0;
  let arrows = 0;
  let lost = 0;
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const d = data as { damage: string; cause: { name?: string } | null; health: number[]; reaction: string | null; at: number[] };
    if (d.damage === "mob_attack") blows += 1;
    else if (d.damage === "arrow" || d.damage === "mob_projectile") arrows += 1;
    lost += Math.max(0, d.health[0] - d.health[1]);
    note(`HURT ${d.cause?.name ?? d.damage} ${d.damage} ${d.health[0]}->${d.health[1]} at ${fmt({ x: d.at[0], y: d.at[1], z: d.at[2] })} ${d.reaction ?? "-"}`);
  });
  let lastLine = "";
  let n = 0;
  const onTick = (): void => {
    if (!LOG) return;
    const p = bot.entity.position;
    const c = bot.controlState;
    const keys = (["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const).filter((k) => c[k]).map((k) => k[0]).join("") || "-";
    const line = `keys ${keys} ${bot.pathfinder.isMoving() ? "M" : ""}${bot.entity.onGround ? "g" : "a"} held ${bot.heldItem?.name ?? "-"} ${reacting ?? "-"}`;
    if (line !== lastLine || n % 10 === 0) note(`${fmt(p)} h${r1(bot.health)} ${line}; ${mobsSeen().map((e) => `${e.name} ${r1(e.position.distanceTo(p))}`).join(" ")}`);
    lastLine = line;
    n += 1;
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("strip_mine" as never, onStrip as never);
  bot.on("cave_explore" as never, onCave as never);
  bot.once("death", onDeath);
  bot.on("physicsTick", onTick);
  let caveS = 0;
  let deepest = bot.entity.position.y;
  let out = { stopped: "", shut: null as boolean | null, tunnel: null as number | null, dig: "" };
  try {
    let timeUp = false;
    const model = spec.model(() => died || timeUp, note).then((o) => {
      out = o;
    });
    let summoned = false;
    const summons: Array<Promise<void>> = [];
    let lastTrack = 0;
    while (Date.now() - t0 < CASE_MS && !died) {
      const p = bot.entity.position;
      lowest = Math.min(lowest, bot.health);
      deepest = Math.min(deepest, p.y);
      if (inCave(p)) caveS += 0.1;
      if (!summoned && spec.trigger()) {
        summoned = true;
        note(`MOBS at ${fmt(p)}`);
        for (const [type, at, delay] of spec.mobs) summons.push(sleep(delay).then(() => (died ? undefined : summonMob(type, at))));
      }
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
    bot.removeListener("strip_mine" as never, onStrip as never);
    bot.removeListener("cave_explore" as never, onCave as never);
    bot.removeListener("death", onDeath);
    bot.removeListener("physicsTick", onTick);
    stopHits(bot);
    arena.body.reflexes.stop();
    await Promise.race([arena.body.reflexes.settled(), sleep(5000)]);
    bot.clearControlStates();
  }
  if (LOG) fs.appendFileSync(LOG, `\n==== ${label} ====\n${ticks.join("\n")}\n`);
  return { alive: !died, lowest: r1(lowest), blows, arrows, lost: r1(lost), caveS: r1(caveS), deepest: r1(deepest), reactions, flights, ...out, end: died ? "dead" : `${fmt(bot.entity.position)} ${whereIs(bot.entity.position)}` };
}

function measure(label: string, fields: Record<string, unknown>): void {
  const line = `MEASURE ${label} ${JSON.stringify(fields)}`;
  console.log(line);
  if (LOG) fs.appendFileSync(LOG, `${line}\n`);
}

const errorText = (r: Result): string => (r.status === "ok" ? "ok" : `${r.status} ${String((r.error as { message?: string } | undefined)?.message ?? "").slice(0, 160)}`);

/** The bot set at `at` and the reflexes on: it stands there on ground. */
async function setBot(at: P, yaw = 0): Promise<void> {
  const bot = arena.bot;
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await eventually(() => Math.hypot(bot.entity.position.x - at.x, bot.entity.position.z - at.z) < 0.6 && Math.abs(bot.entity.position.y - at.y) < 0.6 && bot.entity.onGround, `the bot at ${fmt(at)}`, 20000);
  await cmd("effect clear {bot}");
  await sleep(500);
}

/** The walk down the first stair from its top to the second stair's start (the trail the run had), the reflexes on. */
async function walkDown(to: P): Promise<void> {
  arena.body.reflexes.start();
  (arena.body.reflexes as unknown as { trail: unknown[] }).trail = [];
  airTrailOf(arena.bot).length = 0;
  const r = await arena.body.runProgram(`return await mc.goTo({ x: ${to.x}, y: ${to.y}, z: ${to.z} }, { range: 0, timeoutMs: 60000 });`, { timeoutMs: 70000 });
  assert.equal(r.status, "ok", `the walk down: ${errorText(r)}`);
}

const reps = Array.from({ length: REPS }, (_, i) => i + 1);

describe("10d: the stair into a cave at night (z10b-s2)", { timeout: 3_600_000 }, () => {
  for (const rep of reps) {
    test(`stair (rep ${rep}): the run's stripMine from y 22, the step refused at the cave; the line's next program digDown north`, { skip: !want("stair") }, async () => {
      await layPlace("first");
      await kit();
      await setBot(TOP, 0);
      await walkDown(STAIR_START);
      // The run stood here 10 s (its first call's stair ended at y 22 with a dig that did not finish): digDown's way back
      // (8f: the trail's last 10 s) then holds no step of the first stair, and the second stair starts north as the run's.
      await sleep(11_000);
      forgetStripMine(arena.bot);
      forgetCaveCues(arena.bot);
      const w = await watch(`stair rep ${rep}`, {
        trigger: () => arena.bot.entity.position.y <= 20.2,
        mobs: [["zombie", ZOMBIE_A, 0], ["zombie", ZOMBIE_B, 0], ["zombie", ZOMBIE_C, 0], ["skeleton", SKELETON, 0]],
        model: async (died, note) => {
          const strip = await arena.body.runProgram("return await mc.stripMine({ want: { iron: 32, coal: 16 }, maxSeconds: 90 });", { timeoutMs: 120000 });
          const v = strip.status === "ok" ? (strip.value as { stoppedBecause?: string; tunnel?: { length: number } }) : undefined;
          const stopped = v?.stoppedBecause ?? errorText(strip);
          const shut = solidAt(STEP[0]) || solidAt(MOUTH);
          note(`STRIPMINE ${strip.status}: ${stopped.slice(0, 400)}; step ${nameAt(STEP[0])} mouth ${nameAt(MOUTH)}`);
          let dig = "";
          if (!died() && /stair down stopped/.test(stopped)) {
            // The run's next program (12.02): "cutting my own stair away from the cave entrance".
            const d = await arena.body.runProgram('return await mc.digDown(16, { direction: "north", maxSteps: 8 });', { timeoutMs: 120000 });
            dig = errorText(d);
            note(`DIGDOWN ${dig}`);
          }
          while (!died()) {
            const r = await arena.body.runProgram("await mc.wait(5000); return 1;", { timeoutMs: 8000 }).catch(() => undefined);
            if (!r || /time is up/.test(errorText(r))) break;
          }
          return { stopped: stopped.slice(0, 200), shut, tunnel: v?.tunnel?.length ?? null, dig: dig.slice(0, 120) };
        }
      });
      measure("stair", { rep, ...w });
    });

    test(`mouth (rep ${rep}): at the cave's mouth below the stair, zombies one after another, the skeleton: the reflexes`, { skip: !want("mouth") }, async () => {
      await layPlace("mouth");
      await kit();
      await setBot(TOP, 0);
      await walkDown(FOOT);
      await ow(`tp {bot} ${IN_CAVE.x} ${IN_CAVE.y} ${IN_CAVE.z} 90 0`);
      await eventually(() => Math.abs(arena.bot.entity.position.y - IN_CAVE.y) < 0.3 && arena.bot.entity.onGround, "the bot in the cave at the stair's foot", 10000);
      const w = await watch(`mouth rep ${rep}`, {
        trigger: () => true,
        mobs: [["zombie", MOUTH_A, 0], ["zombie", MOUTH_B, 7000], ["zombie", MOUTH_C, 13000], ["skeleton", SKELETON, 0]],
        model: async (died) => {
          while (!died()) {
            const r = await arena.body.runProgram("await mc.wait(5000); return 1;", { timeoutMs: 8000 }).catch(() => undefined);
            if (!r || /time is up/.test(errorText(r))) break;
          }
          return { stopped: "", shut: null, tunnel: null, dig: "" };
        }
      });
      measure("mouth", { rep, ...w });
    });

    test(`flight (rep ${rep}): at health 7 in the cave at the stair's foot, a zombie at hand, the skeleton: where the flight goes`, { skip: !want("flight") }, async () => {
      await layPlace("flight");
      await kit();
      await setBot(TOP, 0);
      await walkDown(FOOT);
      // The reflexes stay on (their trail: the walk down the stairs, the way back the run's flight had), the bot set at
      // the run's spot (a jump of 2.9: kept on the trail), then the hurt and the mobs at once.
      await ow(`tp {bot} ${IN_CAVE.x} ${IN_CAVE.y} ${IN_CAVE.z} 90 0`);
      await eventually(() => Math.abs(arena.bot.entity.position.y - IN_CAVE.y) < 0.3 && arena.bot.entity.onGround, "the bot in the cave at the stair's foot", 10000);
      await cmd("damage {bot} 13 minecraft:magic");
      const trailLength = (arena.body.reflexes as unknown as { trail: unknown[] }).trail.length;
      const w = await watch(`flight rep ${rep}`, {
        trigger: () => true,
        mobs: [["zombie", FLIGHT_C, 0], ["skeleton", SKELETON, 0]],
        model: async (over) => {
          while (!over()) {
            const r = await arena.body.runProgram("await mc.wait(5000); return 1;", { timeoutMs: 8000 }).catch(() => undefined);
            if (!r || /time is up/.test(errorText(r))) break;
          }
          return { stopped: "", shut: null, tunnel: null, dig: "" };
        }
      });
      measure("flight", { rep, trail: trailLength, ...w });
    });
  }
});

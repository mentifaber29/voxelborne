// Round 17d on the server (docs/phases/17d.md): z17d-s5's death (the line f6d87da5, server 5, 52.9 min, "slain by Zombie"), a
// desert shore, no armour (a stone and a wooden sword), almost no food all run. At 40.38 min, by day, health 3 and the bar 6 with
// nothing to eat, the model's `mc.gatherFood({meals:64,maxSeconds:540})` stopped at once "too hurt to hunt (health 3/20, under 8)
// and nothing to heal with" (9b's floor); at 50.02 min, the night begun, `mc.gatherFood({meals:1,maxSeconds:90})` stopped "night";
// the model dug a stair at night at 3, a cave opened, a spider and a zombie in it, and the last flight died at 52.9 min.
// The owner (2026-12-02): food is gathered as usual at such low health (no fight sought with hostiles), by day only; at night
// walled in at once (gatherFood.ts lowHuntKnobs: `day` the call at any health by day while nothing heals, `night` the walls,
// reflexes.ts, and the night's words).
// The fixtures, read offline from a copy of the death world's region file (r.-16.26.mca): 17d-z17d-s5-day (the place of the call
// at 40.38, -8033, 64, 13416, with the run's walls of 32.15 and its digDown of 39.77 in it) and 17d-z17d-s5-shore (the shore where
// the night began, -7903.6, 63, 13536.6, with the strip mine's stair of 44.1; the model's stair of 50.65 left out), patched into this
// server's world of the same seed where the death world had them, the mobs in their boxes killed, mobs not spawning.
// The animals: the death world's entity file (r.-16.26.mca of entities/) has within 45 of the day's place 7 rabbits and a camel,
// nothing else; they are summoned where it has them ("day", "hostile"). "cows" places 3 cows at the three nearest rabbits' spots
// instead (the place has none: placed, to see the heal with prey that the sword catches).
// Cases (HEAL17D, a comma list; "day,hostile,night" by default, "cows" besides), each in the arms of HEAL17D_ARMS ("line": the
// knobs off; "fix": on; both by default; "nofirst": 17d's day and night on, the cactus reflex at the first prick off, as 17d's
// first commit: hurtingBlock.ts hurtingBlockKnobs.cactusFirst), HEAL17D_REPS reps (default 4), the vanilla profile, the reflexes
// on, easy:
//   day      by day (1,400), health 3, the bar 6, the run's inventory at 40.38 (no food), the place's animals; the run's call with
//            maxSeconds HEAL17D_SECONDS (default 180, the run's 540), called again after each cut by a reflex (as the model would)
//            until that time is had: what it got, ate, the health and the bar.
//   cows     the same with the 3 cows.
//   hostile  "day" with a zombie (fire resistance, persistent) summoned 16 blocks west on the dune as the call starts, the whole
//            time watched in both arms (the line's bot stands after its stop): no fight sought by the call (its kills), the
//            flights, the hits, alive or not.
//   night    the shore at 12,560 (the reflexes' night from 12,500), health 3, the bar 5, the run's inventory at 49.78 (120
//            cobblestone, no food); the run's call of 50.02, then 3 s later the model's stair of 50.65 (goTo, digDown(48)); a zombie
//            in the cave that stair opened, where the run's stood (-7887.5, 45, 13579.5; HEAL17D_ZOMBIE=off: none); HEAL17D_NIGHT_S
//            (default 100) seconds of night watched: walled in or not, the stair started or held, the lowest point and health;
//            then the zombie killed, the dawn (time set 23,900) and the hold's end, the held stair cut as it starts.
// One MEASURE line a rep.
// Run with: MC_SERVER=9 npx tsx tools/coordinator/lockrun.ts 9 "17d heal" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/heal17d.itest.ts
import { after, before, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { lowHuntKnobs, lookedOver, type GatherFoodResult } from "./gatherFood";
import { hurtingBlockKnobs } from "./hurtingBlock";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite } from "./testing/siteFixture";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.HEAL17D ?? "day,hostile,night").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const ARMS = (process.env.HEAL17D_ARMS ?? "line,fix").split(",").filter(Boolean) as Arm[];
const REPS = Math.max(1, Number(process.env.HEAL17D_REPS ?? 4) || 4);
const DAY_SECONDS = Math.max(30, Number(process.env.HEAL17D_SECONDS ?? 180) || 180);
const NIGHT_S = Math.max(20, Number(process.env.HEAL17D_NIGHT_S ?? 100) || 100);
const CAVE_ZOMBIE = (process.env.HEAL17D_ZOMBIE ?? "on") !== "off";
const TAG = "heal17d";

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const f1 = (p: { x: number; y: number; z: number }): string => `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`;
const r1 = (n: number): number => Math.round(n * 10) / 10;

before(async () => {
  arena = await openArena("Heal17d");
  await cmd("difficulty easy");
  await cmd("gamerule spawn_mobs false");
});

after(async () => {
  arm("fix");
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await cmd("gamerule spawn_mobs true").catch(() => undefined);
  await cmd("time set day").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The arms: "line" the knobs off, "fix" on, "nofirst" 17d's day and night on, the cactus's first prick off. */
type Arm = "line" | "fix" | "nofirst";

/** The round's knobs (gatherFood.ts lowHuntKnobs, hurtingBlock.ts hurtingBlockKnobs.cactusFirst) by the arm. */
function arm(which: Arm): void {
  lowHuntKnobs.day = which !== "line";
  lowHuntKnobs.night = which !== "line";
  hurtingBlockKnobs.cactusFirst = which === "fix";
}

function result(t: TestContext, name: string, which: string, rep: number, data: Record<string, unknown>): void {
  t.diagnostic(`MEASURE ${TAG} ${name} ${which} ${rep} ${JSON.stringify(data)}`);
}

type Kit = Array<[string, number]>;
/** z17d-s5's inventory at 40.38 min (its state record of 40.40): no food, no armour. */
const DAY_KIT: Kit = [
  ["sand", 30], ["oak_planks", 3], ["flint", 3], ["light_gray_terracotta", 5], ["white_terracotta", 2], ["terracotta", 19], ["orange_terracotta", 9],
  ["bow", 1], ["diorite", 8], ["red_sand", 5], ["sandstone", 20], ["coal", 2], ["gravel", 21], ["wooden_pickaxe", 1], ["oak_boat", 1],
  ["brown_terracotta", 4], ["oak_log", 4], ["red_terracotta", 1], ["rabbit_foot", 2], ["crafting_table", 1], ["stone_sword", 1], ["stone_pickaxe", 2],
  ["rabbit_hide", 2], ["stick", 3], ["cobblestone", 34], ["wooden_sword", 1]
];
/** z17d-s5's inventory at 49.78 min (its state record then): 120 cobblestone, no food, no armour. */
const NIGHT_KIT: Kit = [
  ["sand", 53], ["oak_planks", 13], ["flint", 3], ["light_gray_terracotta", 5], ["white_terracotta", 2], ["terracotta", 19], ["orange_terracotta", 9],
  ["bow", 1], ["diorite", 8], ["red_sand", 5], ["sandstone", 44], ["coal", 2], ["gravel", 21], ["wooden_pickaxe", 1], ["stick", 1],
  ["brown_terracotta", 4], ["oak_log", 6], ["red_terracotta", 1], ["rabbit_foot", 2], ["crafting_table", 1], ["stone_sword", 1], ["oak_door", 2],
  ["andesite", 9], ["rabbit_hide", 2], ["cobblestone", 120], ["stone_pickaxe", 1], ["wooden_sword", 1]
];

async function kit(items: Kit): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of items) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => items.every(([n, c]) => inventoryCount(bot, n) >= c), "the kit", 8000);
}

async function fresh(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await sleep(300);
  await cmd("weather clear");
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 10 true");
  lookedOver(bot, true);
}

// ---- the places ----------------------------------------------------------------------------------------------------

const DAY = readSite("17d-z17d-s5-day");
const SHORE = readSite("17d-z17d-s5-shore");

/** The fixture laid where it was: patched in (the cells a rep changed put back), the bot over its box first, the mobs in it gone. */
async function lay(site: SiteFixture): Promise<string> {
  const bot = arena.bot;
  const K = site.kept;
  const mx = Math.round((K.x0 + K.x1) / 2);
  const mz = Math.round((K.z0 + K.z1) / 2);
  await cmd("effect give {bot} minecraft:slow_falling 600 0 true");
  await ow(`tp {bot} ${mx + 0.5} ${K.y1 + 30} ${mz + 0.5}`);
  const corners = [new Vec3(K.x0, K.y0, K.z0), new Vec3(K.x1, K.y0, K.z0), new Vec3(K.x0, K.y0, K.z1), new Vec3(K.x1, K.y0, K.z1)];
  await eventually(() => Math.abs(bot.entity.position.x - (mx + 0.5)) < 2 && corners.every((c) => !!bot.blockAt(c)), "the site's chunks in", 60000);
  await sleep(500);
  const rounds = await patchSite(ow, site, (p) => bot.blockAt(p), 2, 1500);
  await killAbout(site);
  return `${site.name} laid: ${rounds.reduce((a, b) => a + b, 0)} cells set (${rounds.join(", ")})`;
}

/** Every entity but the players in and round the box (the drops, the animals, the zombies of a rep before). */
async function killAbout(site: SiteFixture): Promise<void> {
  const K = site.kept;
  await ow(`kill @e[type=!minecraft:player,x=${K.x0 - 40},y=${K.y0 - 30},z=${K.z0 - 40},dx=${K.x1 - K.x0 + 80},dy=${K.y1 - K.y0 + 60},dz=${K.z1 - K.z0 + 80}]`).catch(() => undefined);
}

/** The bot at `at` on its floor facing `yaw` (the game's degrees: 0 south, 180 north), slow falling off. */
async function place(at: Vec3, yaw: number): Promise<void> {
  const bot = arena.bot;
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await eventually(() => bot.entity.position.distanceTo(at) < 1.2 && !!bot.entity.onGround, `the bot at ${f1(at)}`, 30000);
  await cmd("effect clear {bot} minecraft:slow_falling");
  await sleep(300);
}

/** The hunger bar to `food` or under (no healing below 18), then the health to `to` (magic, from full), the hurt let age 11 s. */
async function hurtTo(food: number, to: number): Promise<void> {
  const bot = arena.bot;
  await cmd("effect give {bot} minecraft:hunger 10 255 true");
  await eventually(() => bot.food <= food, `food ${food}`, 20000);
  await cmd("effect clear {bot} minecraft:hunger");
  await cmd(`damage {bot} ${r1(bot.health - to)} minecraft:magic`);
  await eventually(() => bot.health <= to + 0.5, `health ${to}`, 5000);
  // The call's rule holds 10 s after a hurt (gatherDanger "hurt N s ago"); the run's last hurt was minutes old.
  await sleep(11_000);
}

/** Where the run's call began at 40.38 min (its program's return: -8032.5, 64, 13416.5). */
const DAY_AT = new Vec3(-8032.5, 64, 13416.5);
/** The death world's animals within 45 of it (its entity file, at the run's end). */
const RABBITS: Array<[number, number, number]> = [
  [-8034.42, 63.09, 13400.8], [-8065.87, 64, 13413.78], [-8068, 64, 13417], [-8069, 73, 13432], [-8066.49, 69, 13436.09], [-8072, 73, 13428], [-8068.8, 71, 13437.07]
];
const CAMEL: [number, number, number] = [-8034.59, 67, 13415.98];
/** "hostile": the zombie 16 blocks west of the call's place, on the dune (the fixture's ground there: 72). */
const DAY_ZOMBIE: [number, number, number] = [-8048.5, 72, 13416.5];

async function animals(kind: "rabbits" | "cows"): Promise<number> {
  const bot = arena.bot;
  const spots = kind === "rabbits" ? RABBITS : RABBITS.slice(0, 3);
  const mob = kind === "rabbits" ? "rabbit" : "cow";
  for (const [x, y, z] of spots) await summonArmed(ow, `summon minecraft:${mob} ${x} ${y} ${z} {PersistenceRequired:1b}`);
  if (kind === "rabbits") await ow(`summon minecraft:camel ${CAMEL[0]} ${CAMEL[1]} ${CAMEL[2]} {PersistenceRequired:1b}`);
  const count = (): number => Object.values(bot.entities).filter((e) => e.name === mob).length;
  await eventually(() => count() >= spots.length, `${spots.length} ${mob}s`, 15000).catch(() => undefined);
  return count();
}

interface Watch {
  deaths: number;
  lowest: number;
  hits: number;
  reactions: string[];
  ends: string[];
  programs: number[];
  yMin: number;
  /** Each hurt: the time, its damage type and cause, the health, where. */
  hurts: string[];
  /** The call's notes (gather_food) but its start and end. */
  notes: string[];
}

/** The health, the deaths, the hits and the reflexes' reactions from now on (its stop gives them). */
function watch(): { stop: () => Watch; t0: number; programs: number[]; ends: string[] } {
  const bot = arena.bot;
  const t0 = Date.now();
  const w: Watch = { deaths: 0, lowest: bot.health, hits: 0, reactions: [], ends: [], programs: [], yMin: bot.entity.position.y, hurts: [], notes: [] };
  let last = bot.health;
  const at = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const onHealth = (): void => {
    if (bot.health < last - 0.01) w.hits += 1;
    last = bot.health;
    if (bot.health > 0) w.lowest = Math.min(w.lowest, bot.health);
  };
  const onDeath = (): void => {
    w.deaths += 1;
    w.lowest = 0;
  };
  const onStart = (d: { name: string; why: string }): void => void w.reactions.push(`${at()} ${d.name}: ${String(d.why).slice(0, 140)}`);
  const onEnd = (d: { name: string; outcome: string }): void => void w.ends.push(`${at()} ${d.name}: ${String(d.outcome).slice(0, 360)}`);
  const onProgram = (): void => void w.programs.push(r1((Date.now() - t0) / 1000));
  const onMove = (): void => {
    if (bot.entity) w.yMin = Math.min(w.yMin, bot.entity.position.y);
  };
  const onNote = (d: Record<string, unknown>): void => {
    if (d.start || d.end) return;
    if (w.notes.length < 16) w.notes.push(`${at()} ${JSON.stringify(d).slice(0, 170)}`);
  };
  watchHits(bot, (type, d) => {
    if (type !== "hurt" || !d) return;
    const cause = d.cause as { name?: string } | null;
    w.hurts.push(`${at()} ${String(d.damage)}${cause?.name ? ` by ${cause.name}` : ""} ${JSON.stringify(d.health)} at ${JSON.stringify(d.at)}${d.reaction ? ` (${String(d.reaction)})` : ""}`);
  });
  bot.on("gather_food" as never, onNote as never);
  bot.on("health", onHealth);
  bot.on("death", onDeath);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("program_start" as never, onProgram as never);
  bot.on("move", onMove);
  return {
    t0,
    programs: w.programs,
    ends: w.ends,
    stop: () => {
      bot.removeListener("health", onHealth);
      bot.removeListener("death", onDeath);
      bot.removeListener("reaction_start" as never, onStart as never);
      bot.removeListener("reaction_end" as never, onEnd as never);
      bot.removeListener("program_start" as never, onProgram as never);
      bot.removeListener("move", onMove);
      bot.removeListener("gather_food" as never, onNote as never);
      stopHits(bot);
      return w;
    }
  };
}

/** Walls on the four sides at the feet and at the head (as reflexes.ts sealedAround). */
function walledNow(): boolean {
  const bot = arena.bot;
  const feet = bot.entity.position.floored();
  return [0, 1].every((dy) => [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dz]) => bot.blockAt(feet.offset(dx, dy, dz))?.boundingBox === "block"));
}

async function stopAll(): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  arena.bot.clearControlStates();
}

// ---- day, cows, hostile: the call by day at health 3 ----------------------------------------------------------------

async function dayDrill(t: TestContext, name: string, which: Arm, rep: number, prey: "rabbits" | "cows", zombie: boolean): Promise<void> {
  const bot = arena.bot;
  arm("fix");
  await fresh();
  setPerception(bot, VANILLA);
  t.diagnostic(await lay(DAY));
  await kit(DAY_KIT);
  await cmd("time set 1400");
  arm(which);
  await place(DAY_AT, 0);
  await hurtTo(6, 3);
  const animalsIn = await animals(prey);
  const start = { health: r1(bot.health), food: bot.food };
  if (zombie) await ow(`summon minecraft:zombie ${DAY_ZOMBIE[0]} ${DAY_ZOMBIE[1]} ${DAY_ZOMBIE[2]} {PersistenceRequired:1b,CanPickUpLoot:0b,IsBaby:0b,active_effects:[{id:"minecraft:fire_resistance",duration:12000,amplifier:0,show_particles:0b}]}`);
  const w = watch();
  arena.body.reflexes.start();
  // The run's call, again after each cut (a reflex's, as the model would call it again) until DAY_SECONDS are had.
  const calls: string[] = [];
  const killed: Record<string, number> = {};
  const eaten: Record<string, number> = {};
  const got: Record<string, number> = {};
  const add = (into: Record<string, number>, from: Record<string, number> | undefined): void => {
    for (const [k, n] of Object.entries(from ?? {})) into[k] = (into[k] ?? 0) + n;
  };
  let last: GatherFoodResult | undefined;
  try {
    for (let call = 0; call < 12 && bot.health > 0; call++) {
      const left = Math.round(DAY_SECONDS - (Date.now() - w.t0) / 1000);
      if (left < 20) break;
      const c0 = Date.now();
      const r = await arena.body.runProgram(`return await mc.gatherFood({meals:64,maxSeconds:${Math.max(30, left)}});`, { timeoutMs: (Math.max(30, left) + 30) * 1000 });
      const v = r.value as GatherFoodResult | undefined;
      if (v) {
        last = v;
        add(killed, v.killed);
        add(eaten, v.eaten);
        add(got, v.got);
      }
      const why = v?.stoppedBecause ?? String((r.error as { message?: string } | undefined)?.message ?? r.error ?? "").replace(/^the program was interrupted: /, "cut: ");
      calls.push(`${r1((c0 - w.t0) / 1000)}+${r1((Date.now() - c0) / 1000)} ${r.status}: ${why.slice(0, 110)}`);
      if (r.status === "ok") break;
      await sleep(2000);
    }
    // "hostile": the whole time watched in both arms (the line's bot stands after its stop, as the run's did between programs).
    while (zombie && bot.health > 0 && Date.now() - w.t0 < DAY_SECONDS * 1000) await sleep(250);
  } finally {
    await sleep(1500);
    await stopAll();
  }
  const seen = w.stop();
  const zombieAlive = zombie ? Object.values(bot.entities).some((e) => e.name === "zombie") : null;
  result(t, name, which, rep, {
    animals: animalsIn,
    start,
    seconds: r1((Date.now() - w.t0) / 1000),
    calls,
    killed,
    got,
    eaten,
    meals: last?.meals ?? null,
    end: { health: r1(bot.health), food: bot.food },
    lowest: r1(seen.lowest),
    hits: seen.hits,
    deaths: seen.deaths,
    ...(zombie ? { zombieAlive } : {}),
    cactusPricks: seen.hurts.filter((h) => / cactus /.test(h)).length,
    offHurting: seen.reactions.filter((r) => / off_hurting_block: /.test(r)).length,
    hurts: seen.hurts.slice(0, 10),
    reactions: seen.reactions.filter((r) => !/ surface: /.test(r)).slice(0, 10),
    surfaceCuts: seen.reactions.filter((r) => / surface: /.test(r)).length,
    notes: seen.notes.slice(0, 10),
    next: last?.next?.slice(0, 140) ?? null
  });
  await killAbout(DAY);
}

for (const which of ARMS) {
  test(`17d day ${which}: the call at 40.38 min's place by day at health 3, the bar 6, nothing to eat, the place's rabbits`, { skip: !want("day") }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) await dayDrill(t, "day", which, rep, "rabbits", false);
    arm("fix");
  });
}

for (const which of ARMS) {
  test(`17d cows ${which}: the same with 3 cows placed at the nearest rabbits' spots`, { skip: !want("cows") }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) await dayDrill(t, "cows", which, rep, "cows", false);
    arm("fix");
  });
}

for (const which of ARMS) {
  test(`17d hostile ${which}: the day's call with a zombie 16 blocks west: no fight sought`, { skip: !want("hostile") }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) await dayDrill(t, "hostile", which, rep, "rabbits", true);
    arm("fix");
  });
}

// ---- night: the shore at the night's start --------------------------------------------------------------------------

/** Where the night began at 49.78 min (its state then: -7904, 63, 13537; the program's return -7903.6, 63, 13536.6). */
const NIGHT_AT = new Vec3(-7903.5, 63, 13536.5);
/** The run's zombie in the cave its stair opened (it struck at 52.99 from -7887.8, 45, 13579.5; the cave's floor at 44 there). */
const CAVE_ZOMBIE_AT: [number, number, number] = [-7887.5, 45, 13579.5];
const NIGHT_CALL = "const r=await mc.gatherFood({meals:1,maxSeconds:90}); return {stopped:r.stoppedBecause,next:r.next};";
/** The model's stair of 50.65 min, as it wrote it. */
const STAIR = 'const r = await mc.goTo({x:-7885,z:13555},{range:2,timeoutMs:30000}); log("moved inland",r.position); const d = await mc.digDown(48,{maxSteps:24,direction:"south"}); log("shallow shaft",d.reached,d.position,d.stoppedBecause); return {d};';

for (const which of ARMS) {
  test(`17d night ${which}: the shore at the night's start at health 3, the bar 5, nothing to eat: the run's call, then the model's stair`, { skip: !want("night") }, async (t) => {
    for (let rep = 1; rep <= REPS; rep++) {
      const bot = arena.bot;
      arm("fix");
      await fresh();
      setPerception(bot, VANILLA);
      t.diagnostic(await lay(SHORE));
      await kit(NIGHT_KIT);
      await cmd("time set 11000");
      arm(which);
      await place(NIGHT_AT, 0);
      await hurtTo(5, 3);
      if (CAVE_ZOMBIE) await ow(`summon minecraft:zombie ${CAVE_ZOMBIE_AT[0]} ${CAVE_ZOMBIE_AT[1]} ${CAVE_ZOMBIE_AT[2]} {PersistenceRequired:1b,CanPickUpLoot:0b,IsBaby:0b}`);
      await cmd("time set 12560");
      const start = { health: r1(bot.health), food: bot.food, at: f1(bot.entity.position) };
      const w = watch();
      arena.body.reflexes.start();
      let call: { status: string; value?: unknown; error?: string } = { status: "" };
      let walled: number | null = null;
      let stairStarted: number | null = null;
      let stair: Promise<unknown> | null = null;
      let stairOut: { status: string; value?: unknown; error?: string } = { status: "not started" };
      let dawn: Record<string, unknown> | null = null;
      try {
        const c = await arena.body.runProgram(NIGHT_CALL, { timeoutMs: 120_000 });
        call = { status: c.status, value: c.value, ...(c.error ? { error: String((c.error as { message?: string }).message ?? c.error).slice(0, 160) } : {}) };
        await sleep(3000);
        const programsBefore = w.programs.length;
        stair = arena.body.runProgram(STAIR, { timeoutMs: 240_000 }).then(
          (s) => void (stairOut = { status: s.status, value: s.value, ...(s.error ? { error: String((s.error as { message?: string }).message ?? s.error).slice(0, 200) } : {}) }),
          (e: unknown) => void (stairOut = { status: `threw: ${String(e).slice(0, 160)}` })
        );
        // The night watched: the walls (when, if), the stair's start, the bot's lowest point and health.
        const until = w.t0 + NIGHT_S * 1000;
        while (Date.now() < until && bot.health > 0) {
          if (walled === null && walledNow()) walled = r1((Date.now() - w.t0) / 1000);
          if (stairStarted === null && w.programs.length > programsBefore) stairStarted = w.programs[programsBefore];
          await sleep(250);
        }
        const nightEnd = { at: f1(bot.entity.position), walledNow: walledNow(), health: r1(bot.health) };
        if (bot.health > 0 && stairStarted === null) {
          // Held: the dawn (the zombie killed first: the drill ends with the night), the hold's end, the stair's start after it.
          await ow("kill @e[type=minecraft:zombie]").catch(() => undefined);
          const ends = w.ends.length;
          await cmd("time set 23900");
          const t1 = Date.now();
          await eventually(() => w.ends.slice(ends).some((e) => / break_off: /.test(e)), "the hold's end at the dawn", 90_000).catch(() => undefined);
          const holdEndS = r1((Date.now() - t1) / 1000);
          await eventually(() => w.programs.length > programsBefore, "the stair started", 15_000).catch(() => undefined);
          if (w.programs.length > programsBefore) stairStarted = w.programs[programsBefore];
          dawn = { holdEndS, time: bot.time?.timeOfDay ?? null, end: w.ends.slice(ends).find((e) => / break_off: /.test(e)) ?? null };
        }
        dawn = { ...(dawn ?? {}), nightEnd };
      } finally {
        // The stair cut (started or still held: the reflexes stopped let it start, and it is cut then), the reflexes off.
        arena.body.reflexes.stop();
        for (let i = 0; i < 20 && stair; i++) {
          arena.body.interrupt("the drill ends");
          const done = await Promise.race([stair.then(() => true), sleep(1500).then(() => false)]);
          if (done) break;
        }
        await stopAll();
      }
      const seen = w.stop();
      const cv = call.value as { stopped?: string; next?: string } | undefined;
      result(t, "night", which, rep, {
        start,
        call: { status: call.status, stopped: cv?.stopped ?? null, next: cv?.next?.slice(0, 220) ?? null, error: call.error ?? null },
        walledAtS: walled,
        stairStartedAtS: stairStarted,
        stair: { status: stairOut.status, error: stairOut.error ?? null, value: stairOut.value === undefined ? null : JSON.stringify(stairOut.value).slice(0, 240) },
        yMin: r1(seen.yMin),
        lowest: r1(seen.lowest),
        hits: seen.hits,
        deaths: seen.deaths,
        dawn,
        hurts: seen.hurts.slice(0, 8),
        reactions: seen.reactions.slice(0, 8),
        ends: seen.ends.slice(0, 4)
      });
      await ow("kill @e[type=minecraft:zombie]").catch(() => undefined);
      await killAbout(SHORE);
    }
    arm("fix");
  });
}

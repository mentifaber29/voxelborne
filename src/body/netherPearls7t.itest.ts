// Round 7t on the server: mc.pearlHunt, the pearls in the Nether after the rods (the owner, 2026-11-22: "get the pearls
// directly in the Nether as well"; z1o-open-s7 went home with 7 rods and no pearl).
//
// The site is in the Nether above its roof (no mob spawns there: the game's spawn heights end at the roof), in a barrier
// box x -10..80, z -14..14 round S, floor one layer of netherrack at S.y - 1 over barrier. At the west end a "fortress"
// start: a 5 by 5 floor of nether bricks and a fence, the bot on it in the run's Nether kit (a golden helmet and iron, an
// iron sword and pickaxe, 3 shields, 2 boats, 16 cooked beef, 32 cobblestone, 8 oak logs, 7 rods) with the reflexes on.
// At the east end a warped forest: a floor of warped nylium x 45..75, z -12..12, four huge fungi (stems 5 high, a wart
// canopy 3 by 3 with a shroomlight), a pool of lava at one corner, its biome set to warped_forest; endermen summoned in it
// apart. What the Nether may still put in the box (none expected) is swept every 3 s, the test's endermen and the items
// and boats left. Cases (PEARLS7T: a comma list; all by default; PEARLS7T_REPS reps, default 1):
//  1. "seen": the forest in sight from the start, 8 endermen: mc.pearlHunt({ pearls: 2, portal: start }) comes back to
//     the start with 2 pearls or more, alive (as the model calls it: run again whenever a reflex cuts it);
//  2. "wall": a wall of netherrack 12 high across the box at x 30, a gap of 3 at its north end, the forest behind it
//     out of sight from the start (the vanilla profile: in sight only): the hunt searches (the fortress search's machinery with the forest as its target),
//     finds it, comes back with a pearl, alive;
//  3. "ledge": z1's scenario run 1 of 7t: the start on a ledge of nether bricks 10 over a patch of nylium (in the forest
//     by the hunt's rule), the rest of the forest behind the wall of case 2 (vanilla): the walk on, the search for more
//     of the forest past what was walked, a pearl, back by the ledge (before the rove's change it stood there);
//  4. "long": 5 pearls with the endermen kept at 5 (one summoned far from the bot every 8 s while fewer live): what a pearl
//     costs (seconds, fights, meals, health), back at the start, alive;
//  5. "reminder": mc.enterPortal() in the Nether with the 7 rods and no pearl says the reminder once (missing_kit, the
//     forest seen named), a second call is not refused by it (no portal here: not_found); with 3 meals none at all.
// Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { forgetPearlHunt, type PearlHuntResult } from "./pearlHunt";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { forgetSearch } from "./fortressSearch";
import { OPEN, VANILLA, setPerception } from "./perception";
import { resetWarpedForest, warpedSightings } from "./warpedForest";
import { ironReserveKnobs } from "./ironReserve";

// 14s3: their kits carry no iron; they pin their rounds' cases, not the gate's reserve (netherGate14s3.itest.ts's).
ironReserveKnobs.gate = false;

const ONLY = (process.env.PEARLS7T ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
/** 13h's review, for the A/B of the wall case: 1 keeps what the open profile noted before the hunt (the suite as it was). */
const KEEP_OPEN_SIGHTINGS = process.env.PEARLS7T_KEEP_OPEN === "1";
const REPS = Number(process.env.PEARLS7T_REPS ?? 1);

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;

const S = { x: 3000, y: 150, z: 3000 };
const BOX = { x0: S.x - 10, x1: S.x + 80, y0: S.y - 2, y1: S.y + 14, z0: S.z - 14, z1: S.z + 14 };
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const N = (dx: number, y: number, dz: number): Vec3Like => ({ x: S.x + dx, y, z: S.z + dz });
const fillN = (a: Vec3Like, b: Vec3Like, block: string): Promise<void> => fillIn("the_nether", a, b, `minecraft:${block}`);
const TAG = "pearls7t";
const BOX_SEL = `x=${BOX.x0},y=${BOX.y0},z=${BOX.z0},dx=${BOX.x1 - BOX.x0},dy=${BOX.y1 - BOX.y0 + 20},dz=${BOX.z1 - BOX.z0}`;
/**
 * 14l (docs/phases/14l.md): the endermen round the box too, every height, as far as the bot's own chunks reach (its view of 10
 * chunks): one out of the box persisted on the Nether's roof under it (its summons carry PersistenceRequired), stayed angry at
 * every later run's bot and held the hunt ("another enderman angry 22 blocks away") for 15 minutes, the line's and the fix's;
 * another stood at (3150, 101, 3012). Killed at each start (with the bot there, its chunks loaded) and at the end.
 */
const AROUND = 160;
const ENDERMEN_AROUND = `type=minecraft:enderman,x=${BOX.x0 - AROUND},y=0,z=${BOX.z0 - AROUND},dx=${BOX.x1 - BOX.x0 + 2 * AROUND},dy=256,dz=${BOX.z1 - BOX.z0 + 2 * AROUND}`;
/** The fungi: a stem 5 high, its canopy 3 by 3 over it. */
const FUNGI = [N(52, 0, -6), N(60, 0, 6), N(68, 0, -3), N(57, 0, 10)];

before(async () => {
  arena = await openArena("PearlsBot");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  await nether(`kill @e[${ENDERMEN_AROUND}]`).catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`).catch(() => undefined);
  await nether(`forceload remove ${BOX.x0} ${BOX.z0} ${BOX.x1} ${BOX.z1}`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  await arena.reset();
  forgetPearlHunt(arena.bot);
  forgetSearch(arena.bot);
  resetWarpedForest(arena.bot);
});

// ---- the site ------------------------------------------------------------------------------------------------------

async function build(wall: boolean, ledge = false): Promise<void> {
  const { x0, x1, y0, y1, z0, z1 } = BOX;
  await nether(`forceload add ${x0} ${z0} ${x1} ${z1}`);
  // The shell, the inside cleared in two slices (the fill's limit), the floor.
  for (const [a, b] of [[y0, y0], [y1, y1]]) await fillN({ x: x0, y: a, z: z0 }, { x: x1, y: b, z: z1 }, "barrier");
  await fillN({ x: x0, y: y0, z: z0 }, { x: x0, y: y1, z: z1 }, "barrier");
  await fillN({ x: x1, y: y0, z: z0 }, { x: x1, y: y1, z: z1 }, "barrier");
  await fillN({ x: x0, y: y0, z: z0 }, { x: x1, y: y1, z: z0 }, "barrier");
  await fillN({ x: x0, y: y0, z: z1 }, { x: x1, y: y1, z: z1 }, "barrier");
  const mid = S.x + 35;
  await fillN({ x: x0 + 1, y: y0 + 1, z: z0 + 1 }, { x: mid, y: y1 - 1, z: z1 - 1 }, "air");
  await fillN({ x: mid + 1, y: y0 + 1, z: z0 + 1 }, { x: x1 - 1, y: y1 - 1, z: z1 - 1 }, "air");
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`);
  await fillN({ x: x0 + 1, y: S.y - 1, z: z0 + 1 }, { x: x1 - 1, y: S.y - 1, z: z1 - 1 }, "netherrack");
  // The fortress start.
  await fillN(N(-2, S.y - 1, -2), N(2, S.y - 1, 2), "nether_bricks");
  await fillN(N(-2, S.y, -2), N(-2, S.y, 2), "nether_brick_fence");
  // The forest: its floor, its biome, the fungi, a pool of lava at its south-east corner.
  await fillN(N(45, S.y - 1, -12), N(75, S.y - 1, 12), "warped_nylium");
  await nether(`fillbiome ${S.x + 44} ${S.y - 1} ${S.z - 13} ${S.x + 79} ${S.y + 13} ${S.z + 13} minecraft:warped_forest`);
  for (const f of FUNGI) {
    await fillN({ x: f.x - 1, y: S.y + 5, z: f.z - 1 }, { x: f.x + 1, y: S.y + 6, z: f.z + 1 }, "warped_wart_block");
    await fillN({ x: f.x, y: S.y, z: f.z }, { x: f.x, y: S.y + 4, z: f.z }, "warped_stem");
    await nether(`setblock ${f.x} ${S.y + 6} ${f.z} minecraft:shroomlight`);
  }
  await fillN(N(73, S.y - 1, 10), N(74, S.y - 1, 11), "lava");
  if (wall) {
    // Across the box at x 30, 12 high, the gap of 3 at its north end (z -13..-11).
    await fillN(N(30, S.y, -10), N(31, S.y + 12, 13), "netherrack");
  }
  if (ledge) {
    // z1's run 1 of r2-pearls-after-rods (7t): the start on the fortress's ledge over a patch of the forest's floor, the
    // rest of the forest out of sight. A pillar 5 by 5, its top of nether bricks 10 over the floor; nylium round its foot.
    await fillN(N(-8, S.y - 1, -7), N(6, S.y - 1, 7), "warped_nylium");
    await fillN(N(-2, S.y, -2), N(2, S.y + 8, 2), "netherrack");
    await fillN(N(-2, S.y + 9, -2), N(2, S.y + 9, 2), "nether_bricks");
  }
}

/** The run's Nether kit after the cage (the armour worn by command, the shield in the off hand). */
async function kit(meals = 16, rods = 7): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("iron_sword");
  await h.give("iron_pickaxe");
  await h.give("shield", 3);
  await h.give("oak_boat", 2);
  if (meals > 0) await h.give("cooked_beef", meals);
  await h.give("cobblestone", 32);
  await h.give("oak_log", 8);
  if (rods > 0) await h.give("blaze_rod", rods);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield" && arena.bot.inventory.slots[5]?.name === "golden_helmet", "the kit on");
}

async function toStart(feet: number = S.y): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${S.x + 0.5} ${feet} ${S.z + 0.5} -90 0`);
  await eventually(
    () => String(bot.game.dimension).includes("nether") && bot.entity.onGround && Math.abs(bot.entity.position.x - (S.x + 0.5)) < 0.4 && Math.abs(bot.entity.position.y - feet) < 0.3 && bot.blockAt(bot.entity.position.offset(0, -1, 0))?.name === "nether_bricks" && bot.blockAt(new Vec3(S.x + 60, S.y - 1, S.z))?.name === "warped_nylium",
    "at the start, the site at the client",
    30000
  );
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await sleep(1000);
  // 14l: no enderman of an earlier run round the box (its chunks loaded now, the bot here).
  await nether(`kill @e[${ENDERMEN_AROUND}]`).catch(() => undefined);
}

/** Endermen in the forest, at least 10 apart (alone by 6k's rule at the start). */
const SPOTS = [N(50, S.y, -10), N(50, S.y, 9), N(60, S.y, -1), N(70, S.y, -10), N(70, S.y, 4), N(62, S.y, 11), N(56, S.y, -8), N(66, S.y, -6)];
async function summonEndermen(n: number): Promise<void> {
  for (const p of SPOTS.slice(0, n)) await nether(`summon minecraft:enderman ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b,Tags:["${TAG}"]}`);
}

interface Run {
  results: PearlHuntResult[];
  calls: number;
  cuts: string[];
  reactions: string[];
  lines: string[];
  died: boolean;
  seconds: number;
  lowest: number;
}

/**
 * mc.pearlHunt as the model calls it: a program of 600 s, run again whenever a reflex cut it, until one ends with
 * stoppedBecause other than "time" or `ms` is over. The Nether's own mobs in the box swept every 3 s.
 */
async function hunt(options: string, ms: number, keepAlive = 0): Promise<Run> {
  const bot = arena.bot;
  const run: Run = { results: [], calls: 0, cuts: [], reactions: [], lines: [], died: false, seconds: 0, lowest: bot.health };
  const t0 = Date.now();
  const onStart = (d: { name: string; why: string }): void => {
    if (run.reactions.length < 60) run.reactions.push(`${Math.round((Date.now() - t0) / 1000)}s ${d.name}: ${d.why.slice(0, 160)}`);
  };
  const onLine = (line: string): void => {
    if (run.lines.length < 200) run.lines.push(line);
  };
  const onHealth = (): void => {
    run.lowest = Math.min(run.lowest, bot.health);
  };
  const deathsBefore = deaths;
  bot.on("reaction_start" as never, onStart as never);
  bot.on("pearl_hunt" as never, onLine as never);
  bot.on("health", onHealth);
  const sweep = setInterval(() => void nether(`kill @e[type=!minecraft:player,type=!minecraft:item,type=!minecraft:enderman,type=!#minecraft:boat,${BOX_SEL}]`).catch(() => undefined), 3000);
  // The forest's spawning, as it were: one more enderman at a spot far from the bot while fewer than keepAlive live.
  let spawned = 0;
  const spawn = keepAlive > 0 ? setInterval(() => {
    const alive = Object.values(bot.entities).filter((e) => e.name === "enderman" && (e as { health?: number }).health !== 0).length;
    if (alive >= keepAlive) return;
    const spot = [...SPOTS].sort((a, b) => Math.hypot(b.x - bot.entity.position.x, b.z - bot.entity.position.z) - Math.hypot(a.x - bot.entity.position.x, a.z - bot.entity.position.z))[spawned++ % 3];
    void nether(`summon minecraft:enderman ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {PersistenceRequired:1b,Tags:["${TAG}"]}`).catch(() => undefined);
  }, 8000) : null;
  arena.body.reflexes.start();
  try {
    while (Date.now() - t0 < ms && deaths === deathsBefore) {
      run.calls += 1;
      const left = ms - (Date.now() - t0);
      const r = await arena.body.runProgram(`return await mc.pearlHunt(${options});`, { timeoutMs: Math.min(600_000, left + 5000) });
      if (r.status === "ok" && r.value && typeof r.value === "object") {
        const value = r.value as PearlHuntResult;
        run.results.push(value);
        if (value.stoppedBecause !== "time") break;
      } else run.cuts.push(`${Math.round((Date.now() - t0) / 1000)}s ${r.status}: ${r.error ? `${r.error.code}: ${r.error.message.slice(0, 160)}` : ""}`);
      await sleep(500);
    }
  } finally {
    clearInterval(sweep);
    if (spawn) clearInterval(spawn);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("pearl_hunt" as never, onLine as never);
    bot.removeListener("health", onHealth);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  run.died = deaths !== deathsBefore;
  run.seconds = Math.round((Date.now() - t0) / 1000);
  return run;
}

function report(label: string, run: Run): void {
  const last = run.results[run.results.length - 1];
  const inv = arena.bot.inventory.items().reduce<Record<string, number>>((m, i) => ({ ...m, [i.name]: (m[i.name] ?? 0) + i.count }), {});
  const p = arena.bot.entity.position;
  console.log(`${label}: ${run.died ? "DIED" : `alive at health ${arena.bot.health.toFixed(1)}`}, ${run.seconds} s, ${run.calls} calls (${run.cuts.length} cut), at (${(p.x - S.x).toFixed(1)}, ${p.y.toFixed(1)}, ${(p.z - S.z).toFixed(1)}); pearls ${inv.ender_pearl ?? 0}, meals ${inv.cooked_beef ?? 0}, boats ${inv.oak_boat ?? 0}, lowest health ${run.lowest.toFixed(1)}`);
  if (last) console.log(`${label} last result: ${JSON.stringify({ ...last, log: undefined })}`);
  console.log(`${label} totals: fights ${run.results.reduce((n, r) => n + r.fights, 0)}, killed ${run.results.reduce((n, r) => n + r.killed, 0)}, eaten ${run.results.reduce((n, r) => n + r.eaten, 0)}`);
  console.log(`${label} cuts: ${JSON.stringify(run.cuts)}`);
  console.log(`${label} reactions: ${JSON.stringify(run.reactions)}`);
  console.log(`${label} lines: ${run.lines.join(" | ")}`);
}

const pearls = (): number => arena.bot.inventory.items().filter((i) => i.name === "ender_pearl").reduce((n, i) => n + i.count, 0);

describe("the pearls in the Nether after the rods (7t)", () => {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`seen ${rep}: the forest in sight from the fortress start, 8 endermen: back at the start with 2 pearls, alive`, { skip: !want("seen"), timeout: 1_200_000 }, async () => {
      await build(false);
      await kit();
      await toStart();
      await summonEndermen(8);
      const run = await hunt(`{ pearls: 2, portal: { x: ${S.x}, y: ${S.y}, z: ${S.z} } }`, 900_000);
      report(`SEEN ${rep}`, run);
      const last = run.results[run.results.length - 1];
      assert.ok(!run.died, "alive");
      assert.ok(pearls() >= 2, `2 pearls or more: ${pearls()}`);
      assert.equal(last?.stoppedBecause, "pearls");
      assert.ok(last?.back?.reached, `back at the start: ${JSON.stringify(last?.back)}`);
      assert.ok(arena.bot.entity.position.distanceTo(new Vec3(S.x + 0.5, S.y, S.z + 0.5)) <= 6, "by the start");
    });
  }

  for (let rep = 1; rep <= REPS; rep++) {
    test(`wall ${rep}: the forest behind a wall, out of sight: searched for, found, back with a pearl, alive`, { skip: !want("wall"), timeout: 1_200_000 }, async () => {
      await build(true);
      await kit();
      const caseStart = Date.now();
      await toStart();
      await summonEndermen(6);
      // In sight only (the vanilla profile): the open one's findBlocks sees the forest through the wall.
      setPerception(arena.bot, VANILLA);
      // 13h's review: the forest watcher looks every 4 s, in the open profile until the line above; a look of it while the bot
      // stood at the start (toStart, the summons) noted the forest through the wall, and the hunt went to "the forest seen at
      // (3045, 149, 3000)" (the nearest nylium through the wall) without a search. What it noted before the profile changed
      // is no sight of this case's: dropped, and said.
      const noted = warpedSightings(arena.bot).map((s) => ({ at: s.at, block: s.block, s: Math.round((s.seenAt - caseStart) / 100) / 10 }));
      console.log(`WALL ${rep} noted in the open profile before the hunt: ${JSON.stringify(noted)}${KEEP_OPEN_SIGHTINGS ? " (kept: PEARLS7T_KEEP_OPEN=1)" : ""}`);
      if (!KEEP_OPEN_SIGHTINGS) resetWarpedForest(arena.bot);
      let run: Run;
      try {
        run = await hunt(`{ pearls: 1, portal: { x: ${S.x}, y: ${S.y}, z: ${S.z} } }`, 900_000);
      } finally {
        setPerception(arena.bot, OPEN);
      }
      report(`WALL ${rep}`, run);
      const last = run.results[run.results.length - 1];
      assert.ok(!run.died, "alive");
      assert.ok(pearls() >= 1, `a pearl or more: ${pearls()}`);
      assert.ok(run.results.some((r) => r.forest?.how === "searched" || (r.search?.calls ?? 0) > 0) || run.lines.some((l) => /the search/.test(l)), "the search found it");
      assert.equal(last?.stoppedBecause, "pearls");
      assert.ok(last?.back?.reached, `back at the start: ${JSON.stringify(last?.back)}`);
    });
  }

  for (let rep = 1; rep <= REPS; rep++) {
    test(`ledge ${rep}: on a ledge 10 over a patch of the forest's floor, the rest of the forest behind a wall: the walk on and the search for more of it, a pearl, back by the ledge`, { skip: !want("ledge"), timeout: 1_200_000 }, async () => {
      await build(true, true);
      await kit();
      await toStart(S.y + 10);
      await summonEndermen(6);
      setPerception(arena.bot, VANILLA);
      let run: Run;
      try {
        run = await hunt(`{ pearls: 1, portal: { x: ${S.x + 4}, y: ${S.y}, z: ${S.z} } }`, 900_000);
      } finally {
        setPerception(arena.bot, OPEN);
      }
      report(`LEDGE ${rep}`, run);
      const last = run.results[run.results.length - 1];
      assert.ok(!run.died, "alive");
      assert.ok(pearls() >= 1, `a pearl or more: ${pearls()}`);
      assert.equal(last?.stoppedBecause, "pearls");
      assert.ok(last?.back?.reached, `back by the ledge: ${JSON.stringify(last?.back)}`);
    });
  }

  for (let rep = 1; rep <= REPS; rep++) {
    test(`long ${rep}: 5 pearls, endermen kept at 5 in the forest: the time, the fights, the meals and the health a pearl costs`, { skip: !want("long"), timeout: 1_500_000 }, async () => {
      await build(false);
      await kit();
      await toStart();
      await summonEndermen(5);
      const run = await hunt(`{ pearls: 5, portal: { x: ${S.x}, y: ${S.y}, z: ${S.z} } }`, 1_200_000, 5);
      report(`LONG ${rep}`, run);
      const last = run.results[run.results.length - 1];
      assert.ok(!run.died, "alive");
      assert.ok(pearls() >= 5, `5 pearls or more: ${pearls()}`);
      assert.equal(last?.stoppedBecause, "pearls");
      assert.ok(last?.back?.reached, `back at the start: ${JSON.stringify(last?.back)}`);
    });
  }

  test("reminder: mc.enterPortal out of the Nether with the rods and no pearl says it once; with 3 meals not at all", { skip: !want("reminder"), timeout: 300_000 }, async () => {
    await build(false);
    await kit();
    await toStart();
    // The forest in sight: the watcher's look notes it (every 4 s).
    await sleep(5000);
    const first = await arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 30000 });
    console.log(`REMINDER first: ${first.status} ${first.error?.code}: ${first.error?.message}`);
    assert.equal(first.error?.code, "missing_kit");
    assert.match(first.error?.message ?? "", /said once on this visit/);
    assert.match(first.error?.message ?? "", /A warped forest was seen at/);
    assert.match(first.error?.message ?? "", /mc\.pearlHunt\(\)/);
    const second = await arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 30000 });
    console.log(`REMINDER second: ${second.status} ${second.error?.code}: ${second.error?.message?.slice(0, 120)}`);
    assert.equal(second.error?.code, "not_found", "not refused again: on to the portal (none here)");
    // A new visit with few meals: out at once.
    resetWarpedForest(arena.bot);
    await arena.cmd("clear {bot} minecraft:cooked_beef");
    await h.give("cooked_beef", 3);
    const hungry = await arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 30000 });
    console.log(`REMINDER hungry: ${hungry.status} ${hungry.error?.code}: ${hungry.error?.message?.slice(0, 120)}`);
    assert.equal(hungry.error?.code, "not_found", "3 meals: no reminder");
  });
});

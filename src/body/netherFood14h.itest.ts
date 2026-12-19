// Server drills of round 14h (z13u-s3: the meals from 27 to 0 in the Nether with no Nether food taken, out at 0, dead in the
// overworld; the owner: the hoglin's meat always picked up, "first hoglins or e.g. stews ... and otherwise out in time"). A
// walled-in crimson nylium site in the Nether (barriers round and over it), the bot in the Nether kit (a golden helmet over
// iron, an iron sword, a shield), each drill line against fix by the round's knobs:
// (1) a hoglin killed by the reflexes' defend, the next program walking off at once (the trace's 0 ms): the meat picked up?
//     (killLootKnobs.hoglinMeat);
// (2) 8 meals, a lone hoglin 14 off that does not come (NoAI), a program waiting: the body takes it, cooked? (netherFoodKnobs.watch);
//     the same with a hoglin that comes (its AI on, 19 off), both knobs; a brown and a red mushroom at hand and two warped stems: a stew?
//     over 16 meals nothing cut;
// (3) the searches at the mark: mc.findFortress and mc.pearlHunt with 5 meals and the visit's portal 500 off (netherOutKnobs.mark).
// Run with: npx tsx tools/coordinator/lockrun.ts <n> "14h drills" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/netherFood14h.itest.ts
// HOGLIN14H_REPS (default 3) repeats drill 1, FOOD14H_REPS (default 2) drill 2's first case.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { countMeals } from "../core/meals";
import { countInventory } from "../core/worldState";
import { forgetKillLoot, killLootKnobs } from "./killLoot";
import { forgetNetherFood, netherFoodKnobs } from "./netherFoodWatch";
import { forgetOutLatch, netherOutKnobs } from "./netherOut";
import { nearbyEntities } from "./observe";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import { noteNetherArrival } from "./warpedForest";

let arena: Arena;

/** The site: a crimson nylium floor 2·HALF+1 across at TOP-1, air to TOP+8, barriers round and over it. */
const SITE = { x: 1560, z: 1560, top: 40, half: 16 };

async function buildSite(): Promise<void> {
  const { x, z, top, half } = SITE;
  await inDim("the_nether", `forceload add ${x - half - 1} ${z - half - 1} ${x + half + 1} ${z + half + 1}`);
  await fillIn("the_nether", { x: x - half - 1, y: top - 2, z: z - half - 1 }, { x: x + half + 1, y: top + 9, z: z + half + 1 }, "minecraft:barrier");
  await fillIn("the_nether", { x: x - half, y: top, z: z - half }, { x: x + half, y: top + 8, z: z + half }, "minecraft:air");
  await fillIn("the_nether", { x: x - half, y: top - 1, z: z - half }, { x: x + half, y: top - 1, z: z + half }, "minecraft:crimson_nylium");
}

const inSite = (): string => `x=${SITE.x - SITE.half - 1},y=${SITE.top - 2},z=${SITE.z - SITE.half - 1},dx=${2 * SITE.half + 2},dy=12,dz=${2 * SITE.half + 2}`;

async function toSite(dx = 0, dz = 0): Promise<void> {
  const bot = arena.bot;
  await inDim("the_nether", `tp ${bot.username} ${SITE.x + dx + 0.5} ${SITE.top} ${SITE.z + dz + 0.5} -90 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - (SITE.x + dx + 0.5)) < 0.6 && bot.entity.onGround, "at the Nether site", 20000);
}

/** The Nether kit: a golden helmet over iron, an iron sword, an iron pickaxe, a shield in the off hand; more items given. */
async function netherKit(extra: Array<[string, number]> = []): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await arena.cmd("give {bot} minecraft:iron_sword 1");
  await arena.cmd("give {bot} minecraft:iron_pickaxe 1");
  for (const [item, n] of extra) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => countInventory(arena.bot.inventory.slots).iron_sword === 1 && extra.every(([item, n]) => (countInventory(arena.bot.inventory.slots)[item] ?? 0) >= n), "the kit", 8000);
}

async function summonHoglin(dx: number, dz: number, noAi = false): Promise<void> {
  await inDim("the_nether", `summon minecraft:hoglin ${SITE.x + dx + 0.5} ${SITE.top} ${SITE.z + dz + 0.5} {PersistenceRequired:1b${noAi ? ",NoAI:1b" : ""}}`);
}

const hoglins = (): number => nearbyEntities(arena.bot, { name: "hoglin", maxDistance: 48 }).length;
const inv = (): Record<string, number> => countInventory(arena.bot.inventory.slots);
const pork = (): number => (inv().porkchop ?? 0) + (inv().cooked_porkchop ?? 0);
const meals = (): number => countMeals(inv());

/** The porkchop items that showed while `run` ran: their distance from the bot's feet a second after they showed. */
async function dropsSeen<T>(run: () => Promise<T>): Promise<{ value: T; drops: number[] }> {
  const bot = arena.bot;
  const drops: number[] = [];
  const onSpawn = (e: Entity): void => {
    if (e.name !== "item") return;
    setTimeout(() => {
      const item = (e as unknown as { getDroppedItem?: () => { name: string } | null }).getDroppedItem?.();
      if (item && /porkchop/.test(item.name) && bot.entities[e.id] && bot.entity) drops.push(Math.round(e.position.distanceTo(bot.entity.position) * 10) / 10);
    }, 300);
  };
  bot.on("entitySpawn", onSpawn);
  try {
    return { value: await run(), drops };
  } finally {
    bot.removeListener("entitySpawn", onSpawn);
  }
}

/** The reflex events since `cursor`, short. */
function reflexesSince(cursor: number, width = 160): string[] {
  return arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, width)}`] : []));
}

function knobs(meat: boolean, watch: boolean, mark: "way" | "fixed" = "way"): void {
  killLootKnobs.hoglinMeat = meat;
  netherFoodKnobs.watch = watch ? "on" : "off";
  netherOutKnobs.mark = mark;
}

before(async () => {
  arena = await openArena("NetherFood14h");
  useArena(arena);
  await buildSite();
});

after(async () => {
  knobs(true, true);
  arena?.body.reflexes.stop();
  await inDim("the_nether", `kill @e[type=!minecraft:player,${inSite()}]`).catch(() => undefined);
  await inDim("the_nether", `forceload remove ${SITE.x - SITE.half - 1} ${SITE.z - SITE.half - 1} ${SITE.x + SITE.half + 1} ${SITE.z + SITE.half + 1}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  knobs(true, true);
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  await buildSite();
  // Twice: a mob killed by the first drops its loot after the command picked its targets.
  await inDim("the_nether", `kill @e[type=!minecraft:player,${inSite()}]`);
  await sleep(300);
  await inDim("the_nether", `kill @e[type=!minecraft:player,${inSite()}]`);
  await toSite();
  forgetKillLoot(arena.bot);
  forgetNetherFood(arena.bot);
  forgetOutLatch(arena.bot);
  await sleep(500);
});

describe("14h drill 1: a hoglin killed by the reflexes, the next program walking off at once", () => {
  const reps = Math.max(1, Number(process.env.HOGLIN14H_REPS ?? 3));
  for (const meat of [false, true]) {
    for (let rep = 1; rep <= reps; rep++) {
      test(`${meat ? "fix" : "line"} (hoglinMeat ${meat ? "on" : "off"}), 20 meals carried, rep ${rep}: the meat picked up?`, async (t) => {
        knobs(meat, false);
        await netherKit([["cooked_beef", 20]]);
        await summonHoglin(6, 0);
        await eventually(() => hoglins() === 1, "the hoglin", 10000);
        const cursor = arena.body.events.cursor();
        const before = pork();
        arena.body.reflexes.start();
        const t0 = Date.now();
        const { value, drops } = await dropsSeen(async () => {
          const first = await arena.body.runProgram(`await mc.wait(30000); return "waited"`, { timeoutMs: 40_000 });
          // The model's next program at once (z13a-s1 102.75: mc.findFortress 0 ms after the defend's end): a walk away.
          const second = await arena.body.runProgram(`await mc.goTo({ x: ${SITE.x - 12}, y: ${SITE.top}, z: ${SITE.z} }, { range: 1 }); return "walked"`, { timeoutMs: 40_000 });
          return { first: first.status, second: second.status };
        });
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        const got = pork() - before;
        t.diagnostic(`DRILL1 ${meat ? "fix" : "line"} rep ${rep}: ${got} porkchop picked up, the drops ${JSON.stringify(drops)} off the bot as they showed, hoglins left ${hoglins()}, ${Math.round((Date.now() - t0) / 1000)} s, programs ${JSON.stringify(value)}, health ${Math.round(arena.bot.health)}; reflexes: ${reflexesSince(cursor).join(" | ").slice(0, 700)}`);
        assert.ok(arena.bot.health > 0, "alive");
        assert.equal(hoglins(), 0, "the hoglin killed");
        if (meat) assert.ok(got >= 1, `the meat picked up: ${got}`);
      });
    }
  }
});

describe("14h drill 2: food short in the Nether, the Nether food at hand", () => {
  const reps = Math.max(1, Number(process.env.FOOD14H_REPS ?? 2));
  for (const watch of [false, true]) {
    for (let rep = 1; rep <= reps; rep++) {
      test(`${watch ? "fix" : "line"} (watch ${watch ? "on" : "off"}): 8 meals, a lone hoglin 14 off that does not come, a program waiting 45 s, rep ${rep}`, async (t) => {
        knobs(true, watch);
        await netherKit([["cooked_beef", 8], ["furnace", 1], ["coal", 8]]);
        await summonHoglin(14, 0, true);
        await eventually(() => hoglins() === 1, "the hoglin", 10000);
        const cursor = arena.body.events.cursor();
        const before = meals();
        arena.body.reflexes.start();
        const t0 = Date.now();
        let rose: number | null = null;
        const watchMeals = setInterval(() => {
          if (rose === null && meals() > before) rose = Math.round((Date.now() - t0) / 100) / 10;
        }, 200);
        const r = await arena.body.runProgram(`await mc.wait(45000); return "waited"`, { timeoutMs: 60_000 });
        // The watch's reaction to its end (the fight and the cooking), as the model's next program would wait for it.
        const until = Date.now() + 160_000;
        while (arena.body.reflexes.reacting !== null && Date.now() < until) await sleep(250);
        clearInterval(watchMeals);
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        const after = meals();
        t.diagnostic(`DRILL2 hoglin ${watch ? "fix" : "line"} rep ${rep}: meals ${before} -> ${after} (risen after ${rose ?? "-"} s), raw ${inv().porkchop ?? 0}, hoglins left ${hoglins()}, the program ${r.status}, ${Math.round((Date.now() - t0) / 1000)} s, furnace ${inv().furnace ?? 0}, health ${Math.round(arena.bot.health)}; reflexes: ${reflexesSince(cursor, 260).join(" | ").slice(0, 900)}`);
        assert.ok(arena.bot.health > 0, "alive");
        if (watch) {
          assert.ok(after >= before + 2, `meals ${before} -> ${after}`);
          assert.equal(hoglins(), 0);
          assert.equal(inv().furnace ?? 0, 1, "the furnace packed up again");
        } else {
          assert.equal(after, before);
          assert.equal(r.status, "ok", "the wait ran its time");
        }
      });
    }
  }

  for (const fix of [false, true]) {
    test(`${fix ? "fix" : "line"} (both knobs ${fix ? "on" : "off"}): 8 meals, a hoglin with its AI 19 off, no program: what the body has after 60 s`, async (t) => {
      knobs(fix, fix);
      await netherKit([["cooked_beef", 8], ["furnace", 1], ["coal", 8]]);
      await summonHoglin(16, 10);
      await eventually(() => hoglins() === 1, "the hoglin", 10000);
      const cursor = arena.body.events.cursor();
      const before = meals();
      arena.body.reflexes.start();
      const t0 = Date.now();
      const until = Date.now() + 60_000;
      while (Date.now() < until && arena.bot.health > 0) await sleep(250);
      const wait = Date.now() + 120_000;
      while (arena.body.reflexes.reacting !== null && Date.now() < wait) await sleep(250);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      t.diagnostic(`DRILL2 comes ${fix ? "fix" : "line"}: meals ${before} -> ${meals()}, raw ${inv().porkchop ?? 0}, cooked porkchop ${inv().cooked_porkchop ?? 0}, hoglins left ${hoglins()}, ${Math.round((Date.now() - t0) / 1000)} s, health ${Math.round(arena.bot.health)}; reflexes: ${reflexesSince(cursor, 220).join(" | ").slice(0, 900)}`);
      assert.ok(arena.bot.health > 0, "alive");
      if (fix) assert.ok(meals() >= before + 2, `meals ${before} -> ${meals()}`);
    });
  }

  for (const watch of [false, true]) {
    test(`${watch ? "fix" : "line"} (watch ${watch ? "on" : "off"}): 8 meals, a brown and a red mushroom 6 and 9 off, 2 warped stems, a program waiting 40 s: a stew?`, async (t) => {
      knobs(true, watch);
      await netherKit([["cooked_beef", 8], ["warped_stem", 2]]);
      await inDim("the_nether", `setblock ${SITE.x + 6} ${SITE.top} ${SITE.z + 2} minecraft:brown_mushroom`);
      await inDim("the_nether", `setblock ${SITE.x + 9} ${SITE.top} ${SITE.z - 2} minecraft:red_mushroom`);
      await eventually(() => arena.bot.blockAt(new Vec3(SITE.x + 9, SITE.top, SITE.z - 2))?.name === "red_mushroom", "the mushrooms at the client", 8000);
      const cursor = arena.body.events.cursor();
      const before = meals();
      arena.body.reflexes.start();
      const t0 = Date.now();
      const r = await arena.body.runProgram(`await mc.wait(40000); return "waited"`, { timeoutMs: 60_000 });
      const until = Date.now() + 60_000;
      while (arena.body.reflexes.reacting !== null && Date.now() < until) await sleep(250);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      t.diagnostic(`DRILL2 stew ${watch ? "fix" : "line"}: meals ${before} -> ${meals()}, stews ${inv().mushroom_stew ?? 0}, bowls ${inv().bowl ?? 0}, warped ${inv().warped_stem ?? 0}/${inv().warped_planks ?? 0}, the program ${r.status}, ${Math.round((Date.now() - t0) / 1000)} s; reflexes: ${reflexesSince(cursor, 220).join(" | ").slice(0, 700)}`);
      if (watch) assert.equal(inv().mushroom_stew ?? 0, 1, "a stew made");
      else assert.equal(inv().mushroom_stew ?? 0, 0);
    });
  }

  test("fix: 20 meals, a lone hoglin 14 off that does not come and a mushroom pair at hand: nothing cut, the wait runs its time", async (t) => {
    knobs(true, true);
    await netherKit([["cooked_beef", 20], ["furnace", 1], ["coal", 8], ["bowl", 1]]);
    await summonHoglin(14, 0, true);
    await inDim("the_nether", `setblock ${SITE.x + 6} ${SITE.top} ${SITE.z + 2} minecraft:brown_mushroom`);
    await inDim("the_nether", `setblock ${SITE.x + 9} ${SITE.top} ${SITE.z - 2} minecraft:red_mushroom`);
    await eventually(() => hoglins() === 1, "the hoglin", 10000);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const t0 = Date.now();
    const r = await arena.body.runProgram(`await mc.wait(20000); return "waited"`, { timeoutMs: 30_000 });
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const reflexes = reflexesSince(cursor);
    t.diagnostic(`DRILL2 over16: the program ${r.status} in ${Math.round((Date.now() - t0) / 100) / 10} s, hoglins ${hoglins()}, stews ${inv().mushroom_stew ?? 0}; reflexes: ${reflexes.join(" | ").slice(0, 400)}`);
    assert.equal(r.status, "ok", "not cut");
    assert.ok(!reflexes.some((x) => x.startsWith("nether_food")), "no Nether food reaction");
    assert.equal(hoglins(), 1);
  });
});

describe("14h drill 3: the searches at the mark of the way back", () => {
  for (const mark of ["fixed", "way"] as const) {
    test(`${mark === "way" ? "fix" : "line"} (mark ${mark}): 5 meals, the visit's portal 500 off: mc.findFortress and mc.pearlHunt stop for food?`, async (t) => {
      knobs(true, false, mark);
      await netherKit([["cooked_beef", 5]]);
      noteNetherArrival(arena.bot, { x: SITE.x - 500, y: SITE.top, z: SITE.z });
      const f = await arena.body.runProgram(`return await mc.findFortress({ maxSeconds: 20 })`, { timeoutMs: 40_000 });
      const p = await arena.body.runProgram(`return await mc.pearlHunt({ minutes: 0.5, back: false })`, { timeoutMs: 60_000 });
      const fv = f.value as { stoppedBecause?: string; next?: string; seconds?: number } | undefined;
      const pv = p.value as { stoppedBecause?: string; next?: string; seconds?: number } | undefined;
      t.diagnostic(`DRILL3 ${mark}: findFortress ${f.status} ${fv?.seconds} s "${fv?.stoppedBecause}" next "${(fv?.next ?? "").slice(0, 200)}"; pearlHunt ${p.status} ${pv?.seconds} s "${pv?.stoppedBecause}" next "${(pv?.next ?? "").slice(0, 200)}"`);
      if (mark === "way") {
        assert.match(fv?.stoppedBecause ?? "", /^food: 5 meals left, under the mark of 12\.3/);
        assert.match(fv?.next ?? "", /walk to the portal at \(1060, 40, 1560\), 500 blocks west/);
        assert.match(pv?.stoppedBecause ?? "", /^food: 5 meals left, under the mark of 12\.3/);
      } else {
        assert.doesNotMatch(fv?.stoppedBecause ?? "", /^food/);
        assert.doesNotMatch(pv?.stoppedBecause ?? "", /^food/);
      }
    });
  }
});

// 14h's review (the coordinator's trial merge with 14f, spawnerTour14f 9 of 13): with 14f's run kit (spawnerTour14f.itest.ts
// RUN_KIT: 11 cooked rabbit and 9 berries, 14.6 meals; 2 raw porkchops; 17 raw gold, coal, a furnace and a crafting table)
// nether_food cut mc.findSpawner every 30 s, "15.6 meals, under 16: 1 raw meat carried, cooked", the same raw meat each time:
// the next program at once, the cut's reaction stopped at 20 s ("it held up the next program"), the raw back out of the
// dug furnace, the next cut in cook.ts's quiet. Here the kit on the site with 3 raw porkchops and 9 cooked rabbit, 12.6 meals
// (TOUR14H_RAW, TOUR14H_RABBIT; the first run's 2 raw and 11 rabbit had 16.6 after its first cut: over 16, nothing more to
// take): at the 20 s stop two are done, one comes back raw at 14.6, as the tour's second at 15.6), a program walking
// back and forth, run again at once after each cut as the tour's loop and the model do: line (netherFoodKnobs.retry "line")
// against fix ("guarded"), alternated. TOUR14H_REPS pairs (1).
const TOUR_KIT = (raw: number, rabbit: number): Array<[string, number]> => [
  ["netherrack", 64], ["netherrack", 36], ["nether_bricks", 46], ["cobbled_deepslate", 8], ["gravel", 16], ["coal", 26], ["cooked_rabbit", rabbit], ["sweet_berries", 9],
  ["porkchop", raw], ["spruce_log", 10], ["spruce_planks", 2], ["stick", 1], ["flint", 2], ["bone", 4], ["raw_gold", 17], ["gold_nugget", 5], ["nether_wart", 2],
  ["spruce_door", 3], ["shield", 2], ["spruce_boat", 2], ["arrow", 3], ["bow", 1], ["crafting_table", 1], ["furnace", 1], ["water_bucket", 1], ["stone_pickaxe", 1], ["stone_sword", 1]
];

describe("14h drill 4: the tour's kit, a walking program run again at once: the cuts of nether_food", () => {
  const reps = Math.max(1, Number(process.env.TOUR14H_REPS ?? 1));
  const rawGiven = Math.max(1, Number(process.env.TOUR14H_RAW ?? 3));
  const rabbit = Math.max(1, Number(process.env.TOUR14H_RABBIT ?? 9));
  const RUN_MS = 150_000;
  for (let rep = 1; rep <= reps; rep++) {
    for (const retry of rep % 2 === 1 ? (["line", "guarded"] as const) : (["guarded", "line"] as const)) {
      test(`${retry === "guarded" ? "fix" : "line"} (retry ${retry}): the tour's kit with ${rawGiven} raw porkchops and ${rabbit} cooked rabbit, a walk run again at once, ${RUN_MS / 1000} s, rep ${rep}`, async (t) => {
        knobs(true, true);
        netherFoodKnobs.retry = retry;
        try {
          await netherKit(TOUR_KIT(rawGiven, rabbit));
          const bot = arena.bot;
          const notes: string[] = [];
          const t0 = Date.now();
          const at = (): string => `${((Date.now() - t0) / 1000).toFixed(1)} s`;
          const listen = (event: string) => (data: unknown): void => void notes.push(`${at()} ${event} ${JSON.stringify(data).slice(0, 240)}`);
          const handlers = (["nether_food", "reaction_end"] as const).map((e) => [e, listen(e)] as const);
          for (const [e, h] of handlers) bot.on(e as never, h as never);
          const cursor = arena.body.events.cursor();
          const start = { meals: meals(), raw: inv().porkchop ?? 0 };
          arena.body.reflexes.start();
          const results: string[] = [];
          let walking = 0;
          try {
            const until = Date.now() + RUN_MS;
            for (let call = 0; Date.now() < until && call < 40; call++) {
              // The next program at once (the tour's loop, the model's run_program): Body.settled holds it for a reaction 20 s at most.
              const c0 = Date.now();
              const out = await arena.body.runProgram(`for (let i = 0; i < 20; i++) { await mc.goTo({ x: ${SITE.x - 8}, y: ${SITE.top}, z: ${SITE.z} }, { range: 1 }); await mc.goTo({ x: ${SITE.x + 8}, y: ${SITE.top}, z: ${SITE.z} }, { range: 1 }); } return "walked"`, { timeoutMs: Math.max(5000, until - Date.now()) });
              walking += Date.now() - c0;
              results.push(`${at()} ${out.status}${out.status === "ok" ? "" : `: ${String((out.error as { message?: string } | undefined)?.message ?? out.error).slice(0, 90)}`}`);
            }
          } finally {
            arena.body.reflexes.stop();
            await arena.body.reflexes.settled();
            for (const [e, h] of handlers) bot.removeListener(e as never, h as never);
          }
          const end = { meals: meals(), raw: inv().porkchop ?? 0, cooked: inv().cooked_porkchop ?? 0 };
          const events = reflexesSince(cursor, 300);
          const cuts = events.filter((r) => r.startsWith("nether_food"));
          const stopped = events.filter((r) => r.startsWith("settle_limit"));
          t.diagnostic(`DRILL4 ${retry} rep ${rep}: meals ${start.meals} to ${end.meals}, raw ${start.raw} to ${end.raw}, cooked ${end.cooked}; ${cuts.length} nether_food reactions, ${stopped.length} stopped for the next program; programs ${results.length}`);
          for (const r of cuts) t.diagnostic(`DRILL4 ${retry} reflex ${r}`);
          for (const n of notes.filter((n) => /nether_food/.test(n))) t.diagnostic(`DRILL4 ${retry} note ${n}`);
          t.diagnostic(`DRILL4 ${retry} programs ${JSON.stringify(results).slice(0, 1500)}`);
          assert.ok(bot.health > 0, "alive");
          if (retry === "guarded") {
            // Under 16 the raw all cooked; over it nothing more is taken (the watch's rule).
            if (end.meals < 16) assert.equal(end.raw, 0, `the raw all cooked under 16: ${JSON.stringify(end)}`);
            assert.ok(cuts.length <= rawGiven + 1, `${cuts.length} reactions for ${rawGiven} raw`);
          }
        } finally {
          netherFoodKnobs.retry = "guarded";
        }
      });
    }
  }
});

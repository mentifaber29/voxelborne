// Server tests of round 6o: food in the Nether from hoglins (the owner, 2026-11-21: "if need be it can get food
// in the Nether again from those pig things, which do a lot of damage"). A walled-in netherrack site in the Nether
// (barriers round and over it: nothing of the Nether's own comes in), the bot in the Nether kit (a golden helmet
// over iron, a sword, a shield), hoglins summoned. First what the body's plain fight does (mc.attack, the shield by
// the mob's kind), for the record; then mc.gatherFood in the Nether (the lone hoglin, the porkchops cooked).
// Run with: npx tsx tools/coordinator/lockrun.ts <n> 6o -- npx tsx --test --test-concurrency=1 src/body/hoglin.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { countMeals } from "../core/meals";
import { countInventory } from "../core/worldState";
import type { GatherFoodResult } from "./gatherFood";
import { nearbyEntities } from "./observe";
import { hoglinKnobs } from "./reflexes";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;

/** The site: a netherrack floor 2·HALF+1 across at TOP-1, air to TOP+8, barriers round and over it. */
const SITE = { x: 1400, z: 1400, top: 40, half: 16 };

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

/** The Nether kit: a golden helmet over iron, a sword of `sword`, a shield in the off hand; more items given. */
async function netherKit(sword: string, extra: Array<[string, number]> = []): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await arena.cmd(`give {bot} minecraft:${sword} 1`);
  await arena.cmd("give {bot} minecraft:iron_pickaxe 1");
  for (const [item, n] of extra) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => countInventory(arena.bot.inventory.slots)[sword] === 1, `the ${sword}`, 5000);
}

async function summonHoglin(dx: number, dz: number): Promise<void> {
  await inDim("the_nether", `summon minecraft:hoglin ${SITE.x + dx + 0.5} ${SITE.top} ${SITE.z + dz + 0.5} {PersistenceRequired:1b}`);
}

const hoglins = (): number => nearbyEntities(arena.bot, { name: "hoglin", maxDistance: 48 }).length;

/** Health lost and hits taken, the farthest the bot was from where it began, while `run` runs. */
async function measured<T>(run: () => Promise<T>): Promise<{ value: T; lost: number; hits: number; thrown: number; seconds: number }> {
  const bot = arena.bot;
  const from = bot.entity.position.clone();
  let last = bot.health;
  let lost = 0;
  let hits = 0;
  let thrown = 0;
  const onHealth = (): void => {
    if (bot.health < last - 0.01) {
      hits += 1;
      lost += last - bot.health;
    }
    last = bot.health;
  };
  const timer = setInterval(() => {
    if (bot.entity) thrown = Math.max(thrown, bot.entity.position.distanceTo(from));
  }, 100);
  bot.on("health", onHealth);
  const t0 = Date.now();
  try {
    const value = await run();
    return { value, lost: Math.round(lost * 10) / 10, hits, thrown: Math.round(thrown * 10) / 10, seconds: Math.round((Date.now() - t0) / 100) / 10 };
  } finally {
    clearInterval(timer);
    bot.removeListener("health", onHealth);
  }
}

before(async () => {
  arena = await openArena("HoglinTestBot");
  useArena(arena);
  await buildSite();
});

after(async () => {
  arena?.body.reflexes.stop();
  await inDim("the_nether", `kill @e[type=!minecraft:player,${inSite()}]`).catch(() => undefined);
  await inDim("the_nether", `forceload remove ${SITE.x - SITE.half - 1} ${SITE.z - SITE.half - 1} ${SITE.x + SITE.half + 1} ${SITE.z + SITE.half + 1}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  await buildSite();
  // Twice: a mob killed by the first drops its loot after the command picked its targets.
  await inDim("the_nether", `kill @e[type=!minecraft:player,${inSite()}]`);
  await sleep(300);
  await inDim("the_nether", `kill @e[type=!minecraft:player,${inSite()}]`);
  await toSite();
  await sleep(500);
});

describe("hoglins: the body's plain fight (for the record)", () => {
  for (const sword of ["iron_sword", "stone_sword"]) {
    test(`mc.attack on a lone hoglin 8 off with the Nether kit and a ${sword}, the reflexes on: killed, the porkchops picked up, what it cost`, async (t) => {
      await netherKit(sword);
      await summonHoglin(8, 0);
      await eventually(() => hoglins() === 1, "the hoglin", 10000);
      arena.body.reflexes.start();
      const before = countInventory(arena.bot.inventory.slots);
      const r = await measured(() => arena.body.runProgram(`return await mc.attack({ name: "hoglin", maxDistance: 24 })`, { timeoutMs: 60_000 }));
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      const after = countInventory(arena.bot.inventory.slots);
      const pork = (after.porkchop ?? 0) - (before.porkchop ?? 0);
      t.diagnostic(`${sword}: ${r.value.status} in ${r.seconds} s, ${r.hits} hits, ${r.lost} health lost, thrown up to ${r.thrown} from the start, ${pork} porkchop, ${(after.leather ?? 0) - (before.leather ?? 0)} leather, health now ${Math.round(arena.bot.health)}; ${JSON.stringify(r.value.error ?? r.value.value).slice(0, 300)}`);
      assert.equal(hoglins(), 0, "the hoglin dead");
      assert.ok(pork >= 1, `porkchops picked up: ${pork}`);
    });
  }

  test("two hoglins 8 and 10 off, the reflexes on and the program waiting: what the reflexes do (the owner: never in a group, flee first)", async (t) => {
    await netherKit("iron_sword");
    await summonHoglin(8, -1);
    await summonHoglin(10, 1);
    await eventually(() => hoglins() === 2, "the hoglins", 10000);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    // The program's wait, and 20 s with the reflexes as they go (a program cut by a reflex ends at once).
    const r = await measured(async () => {
      const p = await arena.body.runProgram(`await mc.wait(20000); return "waited"`, { timeoutMs: 30_000 });
      await sleep(20_000);
      return p;
    });
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const reflexes = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 160)}`] : []));
    t.diagnostic(`two hoglins: ${r.value.status}, ${r.hits} hits, ${r.lost} lost, thrown ${r.thrown}, ${hoglins()} left, health ${Math.round(arena.bot.health)}; reflexes: ${reflexes.join(" | ")}`);
    assert.ok(arena.bot.health > 0, "alive");
  });
});

// 6t (6o's open item): two hoglins that charge, fought (a hoglin weighs 1 in the group read: two at full health
// are no group, three are, or two once hurt) or fled from (a hoglin weighs 1.5, as a mob with an axe: two are a
// group). Each way HOGLIN_REPS times (default 1), the same two hoglins 8 and 10 off, the Nether kit, the
// reflexes on and no program, 30 s watched. Measured (6t, server 2, 3 each): fought, both dead in 15 to 17 s,
// 1 to 2 hits, 1.4 to 3.3 health lost; fled, 30 s of flights with both still after the bot, 2 to 3 hits, 3.9
// to 4.2 lost. So the weight stays 1 (docs/phases/6t.md).
describe("two charging hoglins: fought or fled (6t)", () => {
  const reps = Math.max(1, Number(process.env.HOGLIN_REPS ?? 1));
  for (const weight of [1, 1.5]) {
    for (let rep = 1; rep <= reps; rep++) {
      test(`a hoglin weighing ${weight}: two at full health ${weight * 2 >= 3 ? "a group, fled from" : "no group, fought"} (rep ${rep})`, async (t) => {
        const was = hoglinKnobs.weight;
        hoglinKnobs.weight = weight;
        try {
          await netherKit("iron_sword", [["cooked_beef", 16]]);
          await summonHoglin(8, -1);
          await summonHoglin(10, 1);
          await eventually(() => hoglins() === 2, "the hoglins", 10000);
          const cursor = arena.body.events.cursor();
          const started: string[] = [];
          const onStart = (data: { name: string; why: string }): void => {
            started.push(`${data.name}: ${data.why.slice(0, 120)}`);
          };
          arena.bot.on("reaction_start" as never, onStart as never);
          let deaths = 0;
          const onDeath = (): void => {
            deaths += 1;
          };
          arena.bot.on("death", onDeath);
          arena.body.reflexes.start();
          const r = await measured(async () => {
            const until = Date.now() + 30_000;
            while (Date.now() < until && arena.bot.health > 0 && !(hoglins() === 0 && arena.body.reflexes.reacting === null)) await sleep(250);
          });
          arena.body.reflexes.stop();
          await arena.body.reflexes.settled();
          arena.bot.removeListener("reaction_start" as never, onStart as never);
          arena.bot.removeListener("death", onDeath);
          const reflexes = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 200)}`] : []));
          t.diagnostic(`HOGLINS weight ${weight} rep ${rep}: ${r.seconds} s, ${r.hits} hits, ${r.lost} lost, thrown ${r.thrown}, ${hoglins()} hoglins left, health ${Math.round(arena.bot.health)}, deaths ${deaths}; started ${JSON.stringify(started)}; reflexes: ${reflexes.join(" | ")}`);
          if (weight * 2 >= 3) assert.ok(started.some((s) => s.startsWith("flee_group: ")), JSON.stringify(started));
          else assert.equal(hoglins(), 0, "both fought and killed");
          assert.equal(deaths, 0, "alive");
        } finally {
          hoglinKnobs.weight = was;
        }
      });
    }
  }
});

/** A glass wall across the site `dx` east of the bot: what stands beyond it is seen, and cannot come at the bot. */
async function glassWall(dx: number): Promise<void> {
  await fillIn("the_nether", { x: SITE.x + dx, y: SITE.top, z: SITE.z - SITE.half }, { x: SITE.x + dx, y: SITE.top + 8, z: SITE.z + SITE.half }, "minecraft:glass");
  await eventually(() => arena.bot.blockAt(new Vec3(SITE.x + dx, SITE.top, SITE.z))?.name === "glass", "the wall at the client", 8000);
}

/** mc.gatherFood called again after an interruption (a reflex's fight), as the model does, up to `calls` times. */
async function gatherCalls(options: Record<string, unknown>, calls: number, timeoutMs: number): Promise<{ results: Array<{ status: string; value?: GatherFoodResult; error?: unknown }> }> {
  const results: Array<{ status: string; value?: GatherFoodResult; error?: unknown }> = [];
  for (let i = 0; i < calls; i++) {
    await arena.body.reflexes.settled();
    const r = await arena.body.runProgram(`return await mc.gatherFood(${JSON.stringify(options)})`, { timeoutMs });
    results.push({ status: r.status, value: r.value as GatherFoodResult | undefined, error: r.error });
    if (r.status === "ok") break;
  }
  return { results };
}

describe("mc.gatherFood in the Nether (6o)", () => {
  test("a lone hoglin in sight, a furnace and coal carried, the reflexes on: killed, its porkchops picked up and cooked, the meals up", async (t) => {
    await netherKit("iron_sword", [["furnace", 1], ["coal", 4], ["cooked_beef", 4]]);
    await summonHoglin(10, 0);
    await eventually(() => hoglins() === 1, "the hoglin", 10000);
    arena.body.reflexes.start();
    const cursor = arena.body.events.cursor();
    const before = countMeals(countInventory(arena.bot.inventory.slots));
    const r = await measured(() => gatherCalls({ meals: 6, maxSeconds: 150 }, 3, 170_000));
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const after = countMeals(countInventory(arena.bot.inventory.slots));
    const reflexes = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail.slice(0, 140)}`] : []));
    t.diagnostic(`gatherFood in the Nether: ${r.seconds} s, ${r.hits} hits, ${r.lost} lost; meals ${before} -> ${after}; calls: ${JSON.stringify(r.value.results.map((x) => ({ status: x.status, value: x.value ? { meals: x.value.meals, raw: x.value.raw, killed: x.value.killed, picked: x.value.picked, cooked: x.value.cooked, seconds: x.value.seconds, stoppedBecause: x.value.stoppedBecause, next: x.value.next } : undefined, error: x.error }))).slice(0, 900)}; reflexes: ${reflexes.join(" | ").slice(0, 600)}`);
    const last = r.value.results[r.value.results.length - 1];
    assert.equal(last.status, "ok", JSON.stringify(last.error));
    assert.equal(hoglins(), 0, "the hoglin dead");
    assert.ok(after >= before + 2, `meals ${before} -> ${after}`);
    assert.equal(countInventory(arena.bot.inventory.slots).furnace ?? 0, 1, "the furnace packed up again");
  });

  test("two hoglins together beyond a glass wall: not hunted (the owner: never a group); it says so", async (t) => {
    await netherKit("iron_sword", [["furnace", 1], ["coal", 4], ["cooked_beef", 4]]);
    await glassWall(5);
    await summonHoglin(10, -1);
    await summonHoglin(11, 1);
    await eventually(() => hoglins() === 2, "the hoglins", 10000);
    const r = await arena.body.runProgram(`return await mc.gatherFood({ meals: 6, maxSeconds: 40 })`, { timeoutMs: 60_000 });
    const value = r.value as GatherFoodResult | undefined;
    t.diagnostic(`a pair: ${r.status}; ${JSON.stringify(value ?? r.error).slice(0, 500)}`);
    assert.equal(r.status, "ok", JSON.stringify(r.error));
    assert.equal(value?.killed.hoglin ?? 0, 0, "none hunted");
    assert.match(value?.stoppedBecause ?? "", /^hoglins together \(2 within 16\)$/);
    assert.match(value?.next ?? "", /a group: never hunted/);
    assert.equal(hoglins(), 2);
  });

  test("a lone hoglin beyond a glass wall at low health (no food to heal with): not hunted, it waits to heal and says so", async (t) => {
    await netherKit("iron_sword", [["furnace", 1], ["coal", 4]]);
    await glassWall(5);
    // The food bar emptied (no natural healing), then a hurt to 14.
    await arena.cmd("effect give {bot} minecraft:hunger 5 255 true");
    await sleep(5500);
    await arena.cmd("effect clear {bot} minecraft:hunger");
    await arena.cmd("effect give {bot} minecraft:instant_damage 1 0 true");
    await eventually(() => arena.bot.health < 16, "hurt", 5000);
    await summonHoglin(10, 0);
    await eventually(() => hoglins() === 1, "the hoglin", 10000);
    const r = await arena.body.runProgram(`return await mc.gatherFood({ meals: 6, maxSeconds: 30 })`, { timeoutMs: 50_000 });
    const value = r.value as GatherFoodResult | undefined;
    t.diagnostic(`hurt: ${r.status}, health ${Math.round(arena.bot.health)}, food ${arena.bot.food}; ${JSON.stringify(value ?? r.error).slice(0, 400)}`);
    assert.equal(value?.killed.hoglin ?? 0, 0, "none hunted at low health");
    assert.match(value?.stoppedBecause ?? "", /^low health \(\d+\/20\)$/);
  });

  test("a lone hoglin across a pit 8 deep: not hunted there (its hit throws the bot)", async (t) => {
    await netherKit("iron_sword", [["furnace", 1], ["coal", 4]]);
    // A pit 3 wide and 8 deep across the site 5 to 7 east, walled with barriers below the floor (no lava comes in).
    await fillIn("the_nether", { x: SITE.x + 4, y: SITE.top - 10, z: SITE.z - SITE.half }, { x: SITE.x + 8, y: SITE.top - 2, z: SITE.z + SITE.half }, "minecraft:barrier");
    await fillIn("the_nether", { x: SITE.x + 5, y: SITE.top - 9, z: SITE.z - SITE.half }, { x: SITE.x + 7, y: SITE.top - 1, z: SITE.z + SITE.half }, "minecraft:air");
    await eventually(() => arena.bot.blockAt(new Vec3(SITE.x + 6, SITE.top - 1, SITE.z))?.name === "air", "the pit at the client", 8000);
    await summonHoglin(10, 0);
    await eventually(() => hoglins() === 1, "the hoglin", 10000);
    const r = await arena.body.runProgram(`return await mc.gatherFood({ meals: 6, maxSeconds: 30 })`, { timeoutMs: 50_000 });
    const value = r.value as GatherFoodResult | undefined;
    t.diagnostic(`by a drop: ${r.status}; ${JSON.stringify(value ?? r.error).slice(0, 400)}`);
    assert.equal(value?.killed.hoglin ?? 0, 0, "none hunted by the drop");
    assert.match(value?.stoppedBecause ?? "", /^by a drop at /);
  });
});

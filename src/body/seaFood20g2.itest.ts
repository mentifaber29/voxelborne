// Round 20g2 (docs/phases/20g2.md) on the server: mc.gatherFood begun in the sea with raw meat and no furnace, 20g's 14i neighbour
// (wayFood14i.itest.ts on 20g's fix, server 9): at z13d-s4's stronghold column (-6092, 5860), in the sea (y 61 to 63), short of
// food with 10 of 18 meals and 15 raw that nothing could cook, 20g's restock called mc.gatherFood; its stone for a furnace
// (fetchStone: the stone in sight within 32) came before 6t's way out of the water, so it dove for the sea floor's stone until
// the air reflex cut the program (air 6 of 20, down to y 49), nine times in 4 minutes. The owner's word of 2026-12-04
// (20g's question 12): out of the water first; it never dives for the sea floor's stone. The arms (SEA20G2_ARMS, default
// "line,fix"): gatherFood.ts waterFirstKnobs.on false (the line: the fetches first) or true (the fix: 6t's way out of the water
// before a fetch of stone or fuel, and no stone or coal ore water touches fetched).
// The place (fixtures/sites/20g2-z13d-sea, read offline from a copy of server 9's r.-12.11.mca as the 14i neighbour left it, laid
// where it lies on this server's world): the column's water 8 deep over sand at y 54, its stair holes and the dives' holes
// (stone touching the water at y 48 to 51, 11 off), a shipwreck 7 to 30 west, the desert beach 3 south, no dry stone in sight
// within 32. The bot 4 north of the column at the surface over the deep sea's south slope (-6088.5, 62, 5856.5; START below),
// the slope's stone in sight; iron armour and a shield worn, an iron sword and
// pickaxe, 12 eyes of ender, a crafting table, 4 oak logs, 10 cooked beef and 15 raw (8 beef, 7 mutton), no furnace, no
// cobblestone, no coal; day, mobs off (no spawns, the place's own killed), the vanilla profile, the End run on (as the 14i
// neighbour), the reflexes on; `mc.gatherFood({ meals: 18, maxSeconds: SEA20G2_SECONDS })` as 20g's restock asks it, one
// program a rep (Body.runProgram). The cases (SEA20G2, default "sea"):
//   sea   the place as it is;
//   rock  a boulder of 12 stone on the beach 9 south of the column (dry stone in sight from the water too): the fix's stone and
//         fuel up top after the way out (the line goes for the dry stone as well: collect's under-water penalty).
// Measured (one SEA20G2 line a rep): how the program ended (a reflex's cut, its name), the seconds, the lowest feet and the
// least air, when the bot first stood dry, the gathering's own lines (water, stone, fuel, coal) with their seconds, the
// cobblestone got, a furnace placed, the meals and raw at the end, deaths. SEA20G2_REPS (4) reps an arm.
// Asserted on the fix: out of the water before any fetch of stone or fuel (the sea case), no cut by the air reflex (surface),
// the least air above 6. The line is measured only (it dives: the record's table).
// Needs a running server (MC_SERVER, under lockrun):
//   npx tsx tools/coordinator/lockrun.ts 1 "20g2 sea" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/seaFood20g2.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { countMeals } from "../core/meals";
import { setEndRun } from "./bowLock";
import { rawCarried } from "./cook";
import { forgetDescentRestock } from "./descentKit";
import { lookedOver, waterFirstKnobs } from "./gatherFood";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { boxInWater } from "./swim";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite } from "./testing/siteFixture";
import { countInventory } from "../core/worldState";

const CASES = (process.env.SEA20G2 ?? "sea").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.SEA20G2_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.SEA20G2_REPS ?? 4);
const SECONDS = Number(process.env.SEA20G2_SECONDS ?? 150);

let arena: Arena;
let deaths = 0;
const SITE = readSite("20g2-z13d-sea");
const K = SITE.kept;
const AREA = `x=${K.x0 - 8},y=${K.y0 - 16},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 32},dz=${K.z1 - K.z0 + 16}`;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const say = (data: Record<string, unknown>): void => console.log(`SEA20G2 ${JSON.stringify(data)}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
let laid = false;

/** Where the restock begins (SEA20G2_AT "x,y,z,yaw"): by default 4 north and 2 east of the column at the surface over the deep
 *  sea's south slope (20g's check runs within 40 of the column). fetchStone's collect takes the 64 stone nearest to the bot
 *  within 32 and then those in sight (blocks.ts); from the column's own surface (-6091.5, 62, 5860.5) and from 20 north of it
 *  the nearest 64 are all buried under the sand (the probes: the line's fetch "no more in sight", no dive); from here 26 of
 *  them are in sight, the slope's stone the water touches (y 50 and 51, z 5857 and 5858), the nearest 10.7 off. */
const AT = (process.env.SEA20G2_AT ?? "-6088.5,62,5856.5,0").split(",").map(Number);
const START = { x: AT[0], y: AT[1], z: AT[2] };
const START_YAW = AT[3] ?? 0;
/** The rock case's boulder: 3 by 2 by 2 stone on the beach south of the start. */
const ROCK = { x0: -6093, x1: -6091, y0: 63, y1: 64, z0: 5869, z1: 5870 };

before(async () => {
  arena = await openArena("Sea20g2Bot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  setPerception(arena.bot, VANILLA);
  setEndRun(arena.bot, true);
  arena.body.reflexes.start();
});

after(async () => {
  waterFirstKnobs.on = true;
  arena?.body.reflexes.stop();
  if (arena) {
    setEndRun(arena.bot, false);
    setPerception(arena.bot, OPEN);
    forgetDescentRestock(arena.bot);
  }
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await ow(`forceload remove ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

/** The place as the 14i neighbour left it: laid once whole, then put back cell by cell (the dives' and the digs' holes); no mob, no item. */
async function placeBack(rock: boolean): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} ${START.x} ${K.y1 + 6} ${START.z} 0 0`);
  await eventually(() => bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 120000);
  if (!laid) {
    await laySite(ow, SITE);
    laid = true;
    await sleep(2500);
  }
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  await patchSite(ow, SITE, (p) => bot.blockAt(p));
  if (rock) await ow(`fill ${ROCK.x0} ${ROCK.y0} ${ROCK.z0} ${ROCK.x1} ${ROCK.y1} ${ROCK.z1} minecraft:stone`);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  await ow(`kill @e[type=minecraft:item,${AREA}]`);
  placedBlocks(bot).length = 0;
  lookedOver(bot, true);
}

function carried(): Record<string, number> {
  return countInventory(arena.bot.inventory.slots);
}

/** The 14i neighbour's kit at the column (as 20g's record has it): 10 meals and 15 raw, no furnace, no cobblestone, no coal. */
async function kitUp(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  const worn: Array<[string, string]> = [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]];
  for (const [slot, item] of worn) await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  const rest: Array<[string, number]> = [["iron_sword", 1], ["iron_pickaxe", 1], ["ender_eye", 12], ["crafting_table", 1], ["oak_log", 4], ["cooked_beef", 10], ["beef", 8], ["mutton", 7], ["water_bucket", 1]];
  for (const [item, n] of rest) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && (carried().mutton ?? 0) === 7 && (carried().iron_pickaxe ?? 0) === 1, "the kit", 8000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "full health and food", 8000).catch(() => undefined);
}

async function placeAt(at: { x: number; y: number; z: number }, yaw: number): Promise<void> {
  const bot = arena.bot;
  for (let attempt = 0; ; attempt++) {
    await ow(`tp {bot} ${at.x.toFixed(2)} ${at.y.toFixed(2)} ${at.z.toFixed(2)} ${yaw} 0`);
    const there = await eventually(() => Math.abs(bot.entity.position.x - at.x) < 0.5 && Math.abs(bot.entity.position.z - at.z) < 0.5, "at the start", 5000).then(() => true, () => false);
    if (there) return;
    if (attempt >= 3) throw new Error(`not at the start: at ${bot.entity.position}`);
    await sleep(500);
  }
}

for (const name of CASES) {
  for (const arm of ARMS) {
    test(`20g2 ${name}: mc.gatherFood begun in the sea at z13d-s4's column, ${arm} (${REPS} reps)`, { timeout: REPS * (SECONDS + 240) * 1000 }, async () => {
      const bot = arena.bot;
      waterFirstKnobs.on = arm === "fix";
      for (let rep = 1; rep <= REPS; rep++) {
        await quiet();
        await placeBack(name === "rock");
        await kitUp();
        await arena.cmd("time set 1000");
        await placeAt(START, START_YAW);
        await arena.cmd("effect clear {bot} minecraft:slow_falling");
        await sleep(500);
        forgetDescentRestock(bot);
        arena.body.reflexes.start();
        const deathsBefore = deaths;
        const t0 = Date.now();
        const s = (): number => r1((Date.now() - t0) / 1000);
        const lines: Array<{ s: number; [k: string]: unknown }> = [];
        const onNote = (data: Record<string, unknown>): void => {
          const key = Object.keys(data)[0];
          if (["water", "stone", "fuel", "coal", "start", "end", "room"].includes(key)) lines.push({ s: s(), ...(key === "end" ? { end: { stoppedBecause: (data.end as { stoppedBecause?: string }).stoppedBecause } } : data) });
        };
        bot.on("gather_food" as never, onNote as never);
        let minY = bot.entity.position.y;
        let minAir = 20;
        let firstDry: number | null = null;
        let wetSamples = 0;
        let samples = 0;
        const sampler = setInterval(() => {
          if (!bot.entity) return;
          const p = bot.entity.position;
          minY = Math.min(minY, p.y);
          minAir = Math.min(minAir, bot.oxygenLevel ?? 20);
          samples += 1;
          const inWater = boxInWater((c) => bot.blockAt(c), p);
          if (inWater) wetSamples += 1;
          else if (firstDry === null && bot.entity.onGround) firstDry = s();
        }, 250);
        let r;
        try {
          r = await arena.body.runProgram(`return await mc.gatherFood({ meals: 18, maxSeconds: ${SECONDS} });`, { timeoutMs: (SECONDS + 60) * 1000 });
        } finally {
          clearInterval(sampler);
          bot.removeListener("gather_food" as never, onNote as never);
        }
        const inv = carried();
        const reflexes = r.events.filter((e) => e.type === "reflex").map((e) => (e as { name: string }).name);
        const value = r.value as { stoppedBecause?: string; cooked?: number; meals?: number } | undefined;
        const furnaces = bot.findBlocks({ matching: [bot.registry.blocksByName.furnace.id, bot.registry.blocksByName.smoker.id], maxDistance: 48, count: 4 }).length;
        say({
          case: name,
          arm,
          rep,
          status: r.status,
          ...(r.error ? { error: String(r.error.message ?? r.error).slice(0, 160) } : {}),
          seconds: s(),
          reflexes: [...new Set(reflexes)],
          minY: r1(minY),
          minAir,
          firstDry,
          wetShare: samples ? r1(wetSamples / samples) : null,
          cobblestone: inv.cobblestone ?? 0,
          furnaces,
          meals: countMeals(inv),
          raw: rawCarried(inv).reduce((n, x) => n + x.count, 0),
          stopped: value?.stoppedBecause ?? null,
          cooked: value?.cooked ?? null,
          died: deaths > deathsBefore,
          at: { x: r1(bot.entity.position.x), y: r1(bot.entity.position.y), z: r1(bot.entity.position.z) },
          lines: lines.slice(0, 14)
        });
        if (arm === "fix") {
          // Out of the water before any stone or coal was fetched, and no dive: the air reflex (surface, at 6 of 20) never cut it.
          const firstFetch = lines.find((l) => "stone" in l || "coal" in l || "fuel" in l);
          const out = lines.find((l) => "water" in l);
          if (name === "sea" && firstFetch) assert.ok(out && out.s <= firstFetch.s, `out of the water first: ${JSON.stringify(lines)}`);
          assert.ok(!/reflex surface/.test(String(r.error?.message ?? "")), `no dive for the floor's stone: ${String(r.error?.message ?? "")}`);
          assert.ok(minAir > 6, `no dive for the floor's stone: the least air ${minAir}`);
        }
        await quiet();
      }
    });
  }
}

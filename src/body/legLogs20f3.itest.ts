// Round 20f3 on the server (docs/phases/20f3.md, legLogs.ts legLogsKnobs.everywhere and .stems): the owner's word of 2026-12-04
// on 20f2's questions 52 and 55, each case on a real place with the reflexes on, vanilla perception, no program (the
// model's turn: between programs, the chores' moment).
// The cases (LEGLOGS20F3 a comma list, default all; LEGLOGS20F3_REPS the reps of each arm, default 3):
//   fresh  (52) a fresh start outside the End run on z20d-s5's savanna (fixtures/sites/20f-z20d-s5-savanna, 20f2's place:
//          (13419.5, 68, 17930.5), acacia trunks 8.6 and 11 off at the feet's level), day: the first stone pickaxe just made
//          (its stage not yet seen: forgetStonePickaxeStood), a wooden one beside it, the table carried, 1 oak log, 14
//          cobblestone, no stick, no planks, bread. The early gear makes the spare stone pickaxe (7p) of the log's planks'
//          sticks: the line (20f2: "some wood" in the End run only) ends with no log; the fix (some wood in every task's
//          overworld once the stone pickaxe stands) fetches back to 4 logs' worth. LEGLOGS20F3_IDLE s (100) at most.
//   stems  (55) the End run in z18b-s2's warped forest (fixtures/sites/18j-z18b-s2-forest, 18j's place: (292.3, 42, 585.5), a
//          warped stem 3.2 off), the kit's 3 shields (18j's shield wood wants nothing), 2 warped planks and 1 stick (half a
//          log's worth), 2 iron pickaxes, a table, food; mobs off: the line (18j's shield stems only) takes none; the fix (the
//          End run's wood, crimson and warped stems as good as logs) takes the stems up to 4 logs' worth.
//          LEGLOGS20F3_STEMS_S s (60) at most.
// The arms: LEGLOGS20F3_ARM "line", "fix" or "both" (default both): the case's 20f3 knob off or on.
// Measured (one MEASURE line a rep): the wood before and after (logs' worth), the stone pickaxes, the leg_logs and early_gear
// reactions with their outcomes, the stage's mark, the seconds, the deaths.
// Run with: npx tsx tools/coordinator/lockrun.ts <n> "20f3 leg logs" --limit 90 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/legLogs20f3.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { setEndRun } from "./bowLock";
import { forgetStonePickaxeStood, legLogsKnobs, logsWorth, stonePickaxeStood } from "./legLogs";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { wayFoodKnobs } from "./wayFood";

const TAG = "[20f3]";
const ONLY = (process.env.LEGLOGS20F3 ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.LEGLOGS20F3_REPS ?? 3);
const IDLE = Number(process.env.LEGLOGS20F3_IDLE ?? 100);
const STEMS_S = Number(process.env.LEGLOGS20F3_STEMS_S ?? 60);
const ARMS = ((): Array<"line" | "fix"> => {
  const a = (process.env.LEGLOGS20F3_ARM ?? "both").trim().toLowerCase();
  return a === "line" ? ["line"] : a === "fix" ? ["fix"] : ["line", "fix"];
})();

const SAVANNA = "20f-z20d-s5-savanna";
const FEET = { x: 13419.5, y: 68, z: 17930.5 };
const FOREST = "18j-z18b-s2-forest";
const START = { x: 292.3, y: 42, z: 585.5 };

/** (52) The first stone pickaxe just made: the wooden one beside it, the table, 1 oak log, 14 cobblestone, no stick, no planks. */
const FRESH: Array<[string, number]> = [["stone_pickaxe", 1], ["wooden_pickaxe", 1], ["crafting_table", 1], ["oak_log", 1], ["cobblestone", 14], ["bread", 12]];
/** (55) The End run's Nether kit: 3 shields (one in the off hand), half a log's worth of wood, 2 iron pickaxes, a table, food. */
const STEMS_KIT: Array<[string, number]> = [
  ["shield", 2], ["iron_pickaxe", 1], ["iron_pickaxe", 1], ["stone_sword", 1], ["crafting_table", 1], ["warped_planks", 2], ["stick", 1], ["cooked_beef", 24], ["cooked_porkchop", 16],
  ["cobblestone", 64], ["netherrack", 40], ["ender_pearl", 12], ["blaze_rod", 7], ["flint_and_steel", 1]
];

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
let laidSavanna = false;
let usedForest = false;

function carried(): Record<string, number> {
  const c: Record<string, number> = {};
  for (const i of arena.bot.inventory.items()) c[i.name] = (c[i.name] ?? 0) + i.count;
  return c;
}
const woodWords = (c: Record<string, number>): string =>
  Object.entries(c)
    .filter(([n]) => /_(planks|stem|log|hyphae|wood)$/.test(n) || n === "stick" || n === "crafting_table")
    .map(([n, k]) => `${k} ${n}`)
    .join(", ");
const stonePickaxes = (c: Record<string, number>): number => Object.entries(c).reduce((n, [k, v]) => n + (/^(stone|iron|diamond|netherite|copper)_pickaxe$/.test(k) ? v : 0), 0);

before(async () => {
  arena = await openArena("LegLogsBot20f3");
  await cmd("difficulty easy");
  setPerception(arena.bot, VANILLA);
  wayFoodKnobs.hunt = false;
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  legLogsKnobs.everywhere = true;
  legLogsKnobs.stems = true;
  wayFoodKnobs.hunt = true;
  if (arena) {
    setEndRun(arena.bot, false);
    setPerception(arena.bot, OPEN);
    forgetStonePickaxeStood(arena.bot);
    if (laidSavanna) await unloadSite(ow, readSite(SAVANNA)).catch(() => undefined);
    if (usedForest) {
      await arena.cmd("gamerule spawn_mobs true").catch(() => undefined);
      await unloadSite(nether, readSite(FOREST)).catch(() => undefined);
      await ow("tp {bot} 8200.5 200 8200.5").catch(() => undefined);
      await sleep(1500);
    }
  }
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The body free: no program, no reaction, nothing pressed. */
async function quiet(): Promise<void> {
  const bot = arena.bot;
  if (arena.body.busy) {
    arena.body.interrupt("the rep's start");
    await eventually(() => !arena.body.busy, "the last program over", 15000).catch(() => undefined);
  }
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

/** (52) The savanna as the death world had it (laid once, patched back each rep), the bot on its spot, healed, day, nothing about. */
async function atTheSavanna(): Promise<void> {
  const SITE = readSite(SAVANNA);
  const bot = arena.bot;
  await quiet();
  await cmd("time set day");
  await cmd("weather clear");
  if (!laidSavanna) {
    await cmd("effect give {bot} minecraft:slow_falling 60 0 true");
    await ow(`tp {bot} ${FEET.x} ${SITE.kept.y1 + 40} ${FEET.z}`);
    await eventually(() => Math.hypot(bot.entity.position.x - FEET.x, bot.entity.position.z - FEET.z) < 1 && !!bot.blockAt(new Vec3(FEET.x + 6, FEET.y, FEET.z + 6)), "the bot over the place, its chunks in", 60000);
    await sleep(1500);
    await laySite(ow, SITE);
    laidSavanna = true;
    await sleep(2000);
  }
  await ow(`tp {bot} ${FEET.x} ${FEET.y} ${FEET.z}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(FEET.x, FEET.y, FEET.z)) < 1.2, "the bot at the place", 20000);
  const K = SITE.kept;
  await eventually(() => [[K.x0, K.y0, K.z0], [K.x1, K.y1, K.z1], [K.x0, K.y1, K.z1], [K.x1, K.y0, K.z0]].every(([x, y, z]) => !!bot.blockAt(new Vec3(x, y, z))), "the box's chunks at the client", 30000);
  await sleep(500);
  await patchSite(ow, SITE, (p) => bot.blockAt(p), 3, 800);
  await ow(`tp {bot} ${FEET.x} ${FEET.y} ${FEET.z}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(FEET.x, FEET.y, FEET.z)) < 0.8 && bot.entity.onGround, "the bot on its spot", 15000);
  for (const type of ["zombie", "skeleton", "creeper", "spider", "enderman", "witch", "husk", "item", "sheep", "cow", "pig", "chicken", "rabbit", "horse", "donkey", "llama"]) await cmd(`execute at {bot} run kill @e[type=${type},distance=..64]`).catch(() => undefined);
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 20 true");
}

/** (55) z18b-s2's warped forest patched back where it lies in the server's own Nether, the bot at 18j's spot. */
async function atTheForest(): Promise<void> {
  const SITE = readSite(FOREST);
  const K = SITE.kept;
  const bot = arena.bot;
  await quiet();
  if (!usedForest) {
    await arena.cmd("gamerule spawn_mobs false");
    usedForest = true;
  }
  await arena.cmd("effect give {bot} minecraft:resistance 120 4 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
  await toNetherPlace({ x: Math.floor((K.x0 + K.x1) / 2) + 0.5, y: 128, z: Math.floor((K.z0 + K.z1) / 2) + 0.5 });
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 60000);
  await sleep(800);
  const set = await patchSite(nether, SITE, (p) => bot.blockAt(p), 4, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 48},y=${K.y0 - 24},z=${K.z0 - 48},dx=${K.x1 - K.x0 + 96},dy=${K.y1 - K.y0 + 48},dz=${K.z1 - K.z0 + 96}]`).catch(() => undefined);
}

async function toNetherPlace(p: Vec3Like, yaw = 0): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x.toFixed(3)} ${p.y.toFixed(3)} ${p.z.toFixed(3)} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
}

/** The case's inventory given (stacks one by one), the worn pieces put on; checked. */
async function kit(items: Array<[string, number]>, worn: Array<[string, string]>): Promise<void> {
  const bot = arena.bot;
  bot.closeWindow(bot.currentWindow ?? bot.inventory);
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "an empty inventory", 8000).catch(() => undefined);
  for (const [slot, item] of worn) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  const wanted: Record<string, number> = {};
  for (const [name, n] of items) {
    await cmd(`give {bot} minecraft:${name} ${n}`);
    wanted[name] = (wanted[name] ?? 0) + n;
  }
  await eventually(() => Object.entries(wanted).every(([name, n]) => (carried()[name] ?? 0) === n), "the kit", 10000);
}

type Case = "fresh" | "stems";

async function rep(c: Case, arm: "line" | "fix", n: number): Promise<Record<string, unknown>> {
  const bot = arena.bot;
  const on = arm === "fix";
  if (c === "fresh") {
    legLogsKnobs.everywhere = on;
    setEndRun(bot, false);
    await atTheSavanna();
    await kit(FRESH, []);
    // A fresh start: the stone pickaxe's stage not seen yet (the watcher marks it at its first look).
    forgetStonePickaxeStood(bot);
  } else {
    legLogsKnobs.stems = on;
    setEndRun(bot, true);
    await atTheForest();
    await kit(STEMS_KIT, [["armor.head", "golden_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]);
    await toNetherPlace(START, 90);
    await eventually(() => bot.entity.onGround, "on the ground", 10000);
    await arena.cmd("effect clear {bot}");
    await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
    await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
    await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 8000);
    const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
    if (sword) await bot.equip(sword, "hand").catch(() => undefined);
    await readyShield(bot).catch(() => false);
  }
  const before = carried();
  const markedBefore = stonePickaxeStood(bot, {});
  const t0 = Date.now();
  const sec = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const reactions: string[] = [];
  let running = 0;
  let lastEnd = Date.now();
  const onStart = (d: { name: string; why: string }): void => {
    running += 1;
    if (/^(leg_logs|early_gear|room|junk_out|nether_gold|pick_up)$/.test(d.name)) reactions.push(`${sec()} start ${d.name}: ${d.why.slice(0, 220)}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    running = Math.max(0, running - 1);
    lastEnd = Date.now();
    if (/^(leg_logs|early_gear|room|junk_out|nether_gold|pick_up)$/.test(d.name)) reactions.push(`${sec()} end ${d.name}: ${String(d.outcome ?? "").slice(0, 220)}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  let deaths = 0;
  const onDeath = (): void => {
    deaths += 1;
  };
  bot.on("death", onDeath);
  arena.body.reflexes.start();
  try {
    const limit = (c === "fresh" ? IDLE : STEMS_S) * 1000;
    // Settled: the case's end reached (fresh: the spare made; the fix's wood back to 4) and no reaction for 8 s; or the limit.
    const done = (): boolean => {
      const have = carried();
      const reached = c === "fresh" ? stonePickaxes(have) >= 2 && (!on || logsWorth(have) >= 4) : !on || logsWorth(have) >= 4;
      return reached && running === 0 && Date.now() - lastEnd > 8000 && Date.now() - t0 > 12000;
    };
    await eventually(done, "the case settled", limit).catch(() => undefined);
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("death", onDeath);
    await quiet();
  }
  const has = carried();
  const stems = (has.warped_stem ?? 0) + (has.crimson_stem ?? 0) - (before.warped_stem ?? 0) - (before.crimson_stem ?? 0);
  const data = {
    wood: { before: woodWords(before), after: woodWords(has) },
    worth: [logsWorth(before), logsWorth(has)],
    logs: Object.entries(has).reduce((k, [name, v]) => k + (/_log$/.test(name) ? v : 0), 0),
    stems,
    stonePickaxes: [stonePickaxes(before), stonePickaxes(has)],
    marked: [markedBefore, stonePickaxeStood(bot, {})],
    reactions: reactions.slice(0, 12),
    seconds: Math.round((Date.now() - t0) / 100) / 10,
    deaths
  };
  console.log(`MEASURE ${TAG} ${arm} ${c} ${n} ${JSON.stringify(data)}`);
  return data;
}

for (const c of ["fresh", "stems"] as Case[]) {
  test(`20f3 ${c}: ${c === "fresh" ? "(52) a fresh start's wood once the stone pickaxe stands, outside the End run" : "(55) the End run's wood of Nether stems"}, line against fix`, { skip: !want(c), timeout: REPS * ARMS.length * ((c === "fresh" ? IDLE : STEMS_S) + 150) * 1000 + 300000 }, async (t) => {
    for (const arm of ARMS) {
      for (let n = 1; n <= REPS; n++) {
        const d = await rep(c, arm, n);
        t.diagnostic(`${arm} ${n} ${JSON.stringify(d)}`);
        const worth = d.worth as [number, number];
        assert.equal(d.deaths, 0, "no death");
        if (c === "fresh") {
          // The fix's watcher marks the stage at its first look; the line's never looks outside the End run.
          assert.deepEqual(d.marked, [false, arm === "fix"], "the stone pickaxe's stage");
          assert.ok((d.stonePickaxes as number[])[1] >= 2, `the spare stone pickaxe made: ${JSON.stringify(d)}`);
          if (arm === "line") assert.equal(d.logs, 0, `the line: the log spent, none taken: ${JSON.stringify(d)}`);
          else assert.ok(worth[1] >= 4, `the fix: back to 4 logs' worth: ${JSON.stringify(d)}`);
        } else {
          if (arm === "line") assert.equal(d.stems, 0, `the line takes no stems: ${JSON.stringify(d)}`);
          else assert.ok(d.stems as number >= 1 && worth[1] >= 4, `the fix takes stems to 4 logs' worth: ${JSON.stringify(d)}`);
        }
      }
    }
  });
}

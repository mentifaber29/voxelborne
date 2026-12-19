// Round 18j on the server (docs/phases/18j.md), its first part: the shield's wood in the Nether (shieldWood.ts, legLogs.ts
// judgeShieldStems). z18b-s2 (b04da667, server 2) made its second shield at 138.2 min of its last 2 birch logs and lost the
// table carried: one shield in the off hand, 1 oak, 2 warped and 2 birch planks, no log, no table. At 142.58 it stood at
// (292.3, 42, 585.5) in the warped forest, a warped stem 3.2 off (the trunk at 295, 43..46, 585) and more within 12; none was
// taken, there or after. The shield broke at 152.4; "no 6 planks of one kind (nor its logs)", none made, dead at 157.1.
// The place (fixtures/sites/18j-z18b-s2-forest, read offline from server-data-2/world.z18b-s2-death), patched in the server's
// own Nether where it lies. The bot at (292.3, 42, 585.5) with the run's kit at 142.5 min (the shield in the off hand), health
// 20, food 16, vanilla perception, the reflexes on, no program (the model's turn: between programs, the chores' moment), for
// STEMS_MS; then the shield breaks (the off hand emptied) and the watch goes on for SHIELD_MS: the body's first shield
// (earlyGear.ts shieldPlan) made of the wood carried, or not.
// The arms (SHIELD18J_ARM "line" or "fix", default fix): shieldWood.ts shieldWoodKnobs.stems off or on.
// SHIELD18J_REPS the reps (default 4), SHIELD18J_LOG a directory for each rep's lines.
// Measured (one MEASURE line a rep): the stems taken and the wood after, the leg_logs reactions and their outcomes, whether a
// shield was made after the break and how soon, the early_gear lines.
// Needs a running server (MC_SERVER, under lockrun):
//   SHIELD18J_ARM=line npx tsx tools/coordinator/lockrun.ts 6 "18j wood line" --limit 40 --
//     npx tsx --test --test-concurrency=1 --test-force-exit src/body/shieldWood18j.itest.ts
import fs from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { shieldWoodKnobs } from "./shieldWood";
import { woodReserve } from "./woodReserve";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, unloadSite } from "./testing/siteFixture";

const ARM = (process.env.SHIELD18J_ARM ?? "fix").trim().toLowerCase();
const REPS = Number(process.env.SHIELD18J_REPS ?? 4);
const LOG_DIR = process.env.SHIELD18J_LOG ?? "";
const STEMS_MS = 40_000;
const SHIELD_MS = 30_000;
const TAG = "w18j";

let arena: Arena;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const START = { x: 292.3, y: 42, z: 585.5 };
const SITE = readSite("18j-z18b-s2-forest");
const K = SITE.kept;

before(async () => {
  arena = await openArena("Wood18j");
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  shieldWoodKnobs.stems = true;
  await clearBox().catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await unloadSite((c) => nether(c), SITE).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function clearBox(): Promise<void> {
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 48},y=${K.y0 - 24},z=${K.z0 - 48},dx=${K.x1 - K.x0 + 96},dy=${K.y1 - K.y0 + 48},dz=${K.z1 - K.z0 + 96}]`).catch(() => undefined);
}

async function quiet(): Promise<void> {
  const bot = arena.bot;
  // The last rep's program (a wait the model began) ended first: the rep's own starts on a free body.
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

async function toPlace(p: Vec3Like, yaw = 0): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x.toFixed(3)} ${p.y.toFixed(3)} ${p.z.toFixed(3)} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
}

async function putBack(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:resistance 120 4 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
  await toPlace({ x: Math.floor((K.x0 + K.x1) / 2) + 0.5, y: 128, z: Math.floor((K.z0 + K.z1) / 2) + 0.5 });
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 60000);
  await sleep(800);
  const set = await patchSite((c) => nether(c), SITE, (p) => bot.blockAt(p), 4, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await clearBox();
}

const worn = (item: string, usesLeft?: number): string => {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
};

/** z18b-s2's kit at 142.5 min (the state at 8547.97 s): the second shield in the off hand, no table, the wood of three kinds. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  bot.closeWindow(bot.currentWindow ?? bot.inventory);
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000).catch(() => undefined);
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 300)}`);
  for (const [item, left] of [["stone_sword", 120], ["iron_pickaxe", 221], ["iron_pickaxe", 60], ["iron_pickaxe", 40], ["stone_pickaxe", 100], ["stone_pickaxe", 100], ["iron_helmet", 152], ["flint_and_steel", 63]] as Array<[string, number]>) await arena.cmd(`give {bot} ${worn(item, left)}`);
  const items: Array<[string, number]> = [
    ["netherrack", 64], ["netherrack", 30], ["cobblestone", 48], ["feather", 20], ["cooked_beef", 18], ["gravel", 16], ["cooked_chicken", 16], ["ender_pearl", 12], ["coal", 11], ["cooked_mutton", 11],
    ["iron_ingot", 10], ["raw_gold", 9], ["cooked_porkchop", 8], ["flint", 6], ["oak_door", 3], ["stick", 3], ["white_wool", 3], ["birch_planks", 2], ["raw_iron", 2], ["warped_planks", 2], ["warped_roots", 2],
    ["furnace", 1], ["oak_planks", 1], ["warped_fungus", 1], ["water_bucket", 1]
  ];
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "water_bucket"), "the run's kit", 10000);
  const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
  await readyShield(bot).catch(() => false);
}

async function stateOf(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 8000);
}

const carried = (): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const i of arena.bot.inventory.items()) out[i.name] = (out[i.name] ?? 0) + i.count;
  return out;
};
const woodWords = (c: Record<string, number>): string =>
  Object.entries(c)
    .filter(([n]) => /_(planks|stem|log)$/.test(n) || n === "crafting_table")
    .map(([n, k]) => `${k} ${n}`)
    .join(", ");

async function rep(n: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  await putBack();
  await runKit();
  await toPlace(START, 90);
  await eventually(() => bot.entity.onGround, "on the ground", 10000);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await stateOf();
  shieldWoodKnobs.stems = ARM !== "line";
  const before = carried();
  const lines: string[] = [];
  const t0 = Date.now();
  const sec = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const say = (line: string): void => {
    lines.push(`${sec()} ${line}`);
  };
  const reactions: string[] = [];
  const onStart = (d: { name: string; why: string }): void => {
    say(`START ${d.name}: ${d.why}`);
    if (d.name === "leg_logs" || d.name === "early_gear") reactions.push(`${sec()} start ${d.name}: ${d.why.slice(0, 200)}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    say(`END ${d.name}: ${d.outcome ?? ""}`);
    if (d.name === "leg_logs" || d.name === "early_gear") reactions.push(`${sec()} end ${d.name}: ${String(d.outcome ?? "").slice(0, 240)}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  say(`==== 18j wood ${ARM} rep ${n} at ${bot.entity.position} wood ${woodWords(before)}`);
  arena.body.reflexes.start();
  let stems = 0;
  let shieldAtS: number | null = null;
  let broke = 0;
  try {
    await sleep(STEMS_MS);
    const mid = carried();
    stems = (mid.warped_stem ?? 0) + (mid.crimson_stem ?? 0) - (before.warped_stem ?? 0) - (before.crimson_stem ?? 0);
    say(`after ${STEMS_MS / 1000} s: wood ${woodWords(mid)}`);
    // The shield breaks: the off hand emptied (its break's place in the run, 152.4 min).
    await quiet();
    arena.body.reflexes.start();
    await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:air");
    await eventually(() => bot.inventory.slots[45] === null || bot.inventory.slots[45] === undefined, "the shield gone", 5000).catch(() => undefined);
    broke = Date.now();
    say("the shield broke (the off hand emptied)");
    const until = broke + SHIELD_MS;
    while (Date.now() < until) {
      if (bot.inventory.slots[45]?.name === "shield" || bot.inventory.items().some((i) => i.name === "shield")) {
        shieldAtS = Math.round((Date.now() - broke) / 100) / 10;
        break;
      }
      await sleep(200);
    }
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    await quiet();
  }
  const end = carried();
  const data = {
    stems,
    woodBefore: woodWords(before),
    woodAfter: woodWords(end),
    planksWorth: [woodReserve(before).planks, woodReserve(end).planks],
    shieldAfterBreak: shieldAtS === null ? "none" : `${shieldAtS} s`,
    reactions: reactions.slice(0, 10)
  };
  console.log(`MEASURE ${TAG} ${ARM} ${n} ${JSON.stringify(data)}`);
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${ARM}-${n}.txt`), `${JSON.stringify(data)}\n${lines.join("\n")}\n`);
  }
}

test(`18j the shield's wood in the warped forest, then the shield broken (${ARM})`, { timeout: REPS * 240000 + 120000 }, async () => {
  for (let n = 1; n <= REPS; n++) await rep(n);
});

// Server test of round 13n2, the owner's word (2026-11-29: "stop digDown before a cave"): z12h-s8's own stair into the
// lush cave (2026-11-28, server 8, the line 09d23ace, at 9.4 min). Bare, the model's mc.digDown(16, { maxSteps: 100 })
// dug its stair west along the cave's wall from y 39; at its foot, (-8821, 24, -4227), the next step's floor cell,
// (-8822, 22, -4227), was the cave's top, open three down to stone; the stair walked down into it ("a cave floor at most
// three below: the bot walks down into it"), a creeper was under it, and the bot died in that cave 3.8 minutes later. The
// place is the fixture 13n2-z12h-s8-stair: the rock as the seed makes it (server 9's region file, where no run dug), the
// cave below y 21 as the death left it; the run's stair dug by the test from its cells at x -8812 to -8815 (the run's,
// read off the death's world), the bot at the step there, feet (-8815, 30, -4227).
//  "stair": the model's mc.digDown(16, { direction: "west", maxSteps: 100 }) (the run's call went west from y 39 on; the
//    direction given here starts it so from the drill's step), the reflexes on, no mobs, 90 s. Arms in turn: the line's
//    stair (stairCaveKnobs.on false) bare, the fix's bare, the fix's in full gear (an iron helmet, chestplate, leggings,
//    boots and a shield: 20 of 18). Recorded: the call's result (where it stopped and why, its cave field), the lowest
//    feet, whether the body came into the cave (below y 23 west of x -8821), the reflexes started.
// Asserted (MEASURE=1: nothing): bare on the fix, the stop before the cave at its foot, in the cave rule's words, the bot
// never in the cave; in full gear on the fix, into the cave as before. STAIR13N2_REPS the reps of each arm (default 2).
// Needs a running server (under lockrun); natural spawning off while it runs (spawn_mobs, set back after).
// Run with: npx tsx tools/coordinator/lockrun.ts 9 "13n2 stair" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/stairCave13n2.itest.ts
import assert from "node:assert/strict";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { stairCaveKnobs, type DigDownResult } from "./descend";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const REPS = Number(process.env.STAIR13N2_REPS ?? 2);
const MEASURE = !!process.env.MEASURE;
const SITE = "13n2-z12h-s8-stair";

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const knobWas = stairCaveKnobs.on;

before(async () => {
  arena = await openArena("StairCave13n2");
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
  await cmd("gamerule spawn_mobs false");
});

after(async () => {
  stairCaveKnobs.on = knobWas;
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await cmd("gamerule spawn_mobs true").catch(() => undefined);
  await unloadSite(ow, readSite(SITE)).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The drill's step: the run's stair at x -8815 (its feet at y 30), the stair dug from x -8812 (feet y 33) to it. */
const START = { x: -8814.5, y: 30, z: -4226.5 };
const RUN_STAIR = [-8812, -8813, -8814, -8815].flatMap((x) => [0, 1, 2].map((dy) => new Vec3(x, 30 - (-8815 - x) + dy, -4227)));
/** The run's last step and the cave's top under it. */
const STEP_FLOOR = new Vec3(-8822, 22, -4227);
/** The run's kit at the second digDown (-305 s), the hotbar's first. */
const RUN_KIT: Array<[string, number]> = [
  ["stone_pickaxe", 1], ["spruce_door", 3], ["stone_sword", 1], ["cobblestone", 25], ["sand", 33], ["stone_pickaxe", 1], ["sandstone", 8],
  ["spruce_log", 16], ["spruce_planks", 13], ["mossy_cobblestone", 8], ["wooden_sword", 1], ["spruce_sapling", 1], ["stick", 1], ["dirt", 5], ["crafting_table", 1], ["wooden_pickaxe", 1]
];

const MOBS = ["item", "arrow", "zombie", "skeleton", "creeper", "spider", "cave_spider", "bat", "enderman", "witch", "glow_squid", "axolotl", "slime"];
async function clearMobs(): Promise<void> {
  for (const type of MOBS) await ow(`kill @e[type=${type},x=-8822,y=20,z=-4227,distance=..64]`).catch(() => undefined);
}

async function kit(full: boolean): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of RUN_KIT) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => inventoryCount(bot, "cobblestone") === 25 && inventoryCount(bot, "wooden_pickaxe") === 1, "the kit", 8000);
  const armour: Array<[string, string]> = full
    ? [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]
    : [["armor.head", "air"], ["armor.chest", "air"], ["armor.legs", "air"], ["armor.feet", "air"], ["weapon.offhand", "air"]];
  for (const [slot, item] of armour) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  if (full) await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[7]?.name === "iron_leggings", "full gear", 8000);
  else await eventually(() => [5, 6, 7, 8, 45].every((i) => !bot.inventory.slots[i]), "bare", 8000);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await cmd("effect give {bot} minecraft:saturation 1 10 true");
}

/** The place laid, the run's stair to the drill's step dug, the bot on that step. */
async function layPlace(full: boolean): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await cmd("effect give {bot} minecraft:resistance 60 4 true");
  const K = readSite(SITE).kept;
  await ow(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  let told = "";
  for (const until = Date.now() + 60000; !/Teleported/.test(told); await sleep(500)) {
    if (Date.now() > until) assert.fail(`the tp over the place: ${told}`);
    told = await ow(`execute positioned ${START.x} 0 ${START.z} positioned over motion_blocking_no_leaves run tp {bot} ~ ~ ~`);
  }
  await eventually(() => Math.hypot(bot.entity.position.x - START.x, bot.entity.position.z - START.z) < 1 && !!bot.blockAt(STEP_FLOOR), "the bot over the place, its chunks in", 30000);
  await sleep(1000);
  await laySite(ow, readSite(SITE));
  for (const c of RUN_STAIR) await ow(`setblock ${c.x} ${c.y} ${c.z} minecraft:air`);
  await clearMobs();
  await cmd("time set day");
  await kit(full);
  await ow(`tp {bot} ${START.x} ${START.y} ${START.z} 90 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(START.x, START.y, START.z)) < 0.4 && bot.entity.onGround, "the bot on the drill's step", 10000);
  await eventually(() => RUN_STAIR.every((c) => bot.blockAt(c)?.name === "air") && bot.blockAt(new Vec3(-8822, 23, -4227))?.boundingBox === "block" && bot.blockAt(STEP_FLOOR)?.boundingBox === "empty", "the place at the client", 10000);
  await clearMobs();
  await cmd("effect clear {bot} minecraft:resistance");
  await sleep(500);
}

interface Rep {
  arm: string;
  inCave: boolean;
  lowest: number;
  status: string;
  result: DigDownResult | null;
  error: string;
  started: string[];
}

/** The model's call from the drill's step, the reflexes on: what came of it. */
async function dig(t: TestContext, label: string, arm: string): Promise<Rep> {
  const bot = arena.bot;
  const started: string[] = [];
  const onStart = (d: { name: string; why: string }): void => void started.push(`${d.name}: ${d.why.slice(0, 120)}`);
  bot.on("reaction_start" as never, onStart as never);
  let lowest = bot.entity.position.y;
  let inCave = false;
  let stop = false;
  const watch = (async () => {
    while (!stop) {
      const p = bot.entity.position;
      lowest = Math.min(lowest, p.y);
      if (p.y < 23 && p.x < -8821) inCave = true;
      await sleep(50);
    }
  })();
  arena.body.reflexes.start();
  let out: Awaited<ReturnType<Arena["body"]["runProgram"]>>;
  try {
    out = await arena.body.runProgram(`return await mc.digDown(16, { direction: "west", maxSteps: 100 });`, { timeoutMs: 90000 });
  } finally {
    stop = true;
    await watch;
    bot.removeListener("reaction_start" as never, onStart as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const result = out.status === "ok" ? (out.value as DigDownResult) : null;
  const error = out.status === "ok" ? "" : `${(out.error as { code?: string })?.code ?? out.status}: ${String((out.error as { message?: string })?.message ?? "").slice(0, 200)}`;
  const r: Rep = { arm, inCave, lowest, status: out.status, result, error, started };
  t.diagnostic(`${label}: ${inCave ? "INTO THE CAVE" : "not in the cave"}, lowest feet ${lowest.toFixed(1)}, ${out.status}; at ${JSON.stringify(result?.position ?? null)}, steps ${result?.steps ?? "-"}; ${result?.stoppedBecause?.slice(0, 700) ?? error}`);
  if (result?.cave) t.diagnostic(`${label} cave: ${JSON.stringify(result.cave)}`);
  t.diagnostic(`${label} reflexes: ${started.join(" | ") || "none"}`);
  return r;
}

describe("z12h-s8's stair over the lush cave (13n2): out of full gear the stair stops before it", () => {
  test("stair: the line bare, the fix bare, the fix in full gear, in turn", { timeout: REPS * 3 * 240_000 }, async (t) => {
    const reps: Rep[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      for (const arm of ["line bare", "fix bare", "fix full"]) {
        stairCaveKnobs.on = arm !== "line bare";
        await layPlace(arm === "fix full");
        reps.push(await dig(t, `${arm} rep ${rep + 1}`, arm));
      }
    }
    for (const arm of ["line bare", "fix bare", "fix full"]) {
      const of = reps.filter((r) => r.arm === arm);
      t.diagnostic(`SUMMARY ${arm}: into the cave ${of.filter((r) => r.inCave).length}/${of.length}; lowest ${of.map((r) => r.lowest.toFixed(1)).join(", ")}; stopped at ${of.map((r) => JSON.stringify(r.result?.position ?? r.error)).join(", ")}`);
    }
    if (MEASURE) return;
    for (const r of reps.filter((x) => x.arm === "fix bare")) {
      assert.ok(!r.inCave, "bare on the fix: never in the cave");
      assert.match(r.result?.stoppedBecause ?? r.error, /^the stair stopped at y 24 before an open cave under its next step west, at \(-8822, 22, -4227\) \(that step not dug\): not into a cave out of full gear: /);
    }
    for (const r of reps.filter((x) => x.arm === "fix full")) assert.ok(r.inCave, "in full gear: into the cave as before");
  });
});

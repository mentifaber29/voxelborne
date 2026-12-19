// Round 17e2 on the server (docs/phases/17e2.md): z17d-s5's second mc.digDown (the line f6d87da5, server 5, at 3144.9 s, the
// program cut at 3179.7 s on a ledge inside the cave's mouth, the death 2.8 s later: 17e's case). The owner's word on 17e's open
// point 1 (2026-12-02): "yes, close the gap, a cave is a cave even if a stair starts there".
// The place: 17e's fixture 17e-z17d-s5-stair (read offline from the death world's region file, saved after the death) with the
// second stair's 22 cells filled again as they were before it (BEFORE2): the 7 steps north from the stairs' junction (feet 56, z
// 13563) down to feet 49 at z 13556, and the two cells of the 8th step it dug, (-7887, 50, 13555) and (-7887, 49, 13555). Their
// blocks are the badlands' bands at their height, read off the column beside them (x -7888, the same y and z), and they add up to
// what the run's inventory gained in that call (the state records at 3142.7 and 3177.9 s): terracotta 9, light gray terracotta 6,
// white terracotta 3, orange terracotta 2, andesite 2. Taken out too: the flight's tower block (-7891, 48, 13580) and the
// cobblestone the call put into the first stair's floor at (-7887, 49, 13573) (122 cobblestone at 3177.9 s, 123 before).
// The bot where the flight before it had left it, "now at (-7886.5, 56, 13563.3)" (the junction; the state at 3142.7 s at
// z 13564 rounded), the run's kit then (no armour, no food: 0 of 18 points), health 3, food 5, night, the reflexes on, no mob
// (spawning off), vanilla perception. Then the model's call as it was: mc.digDown(42, { maxSteps: 24, direction: "north" }), 90 s
// (the program's timeout).
// Arms on the same server, rep by rep: `line` (descend.ts stairCaveKnobs.beforeFill off: the floor over a drop laid before the
// cave rule looks), `fix` (on: the cave rule first). Measured: the call's outcome and words, the cells it ended in, the seconds
// the body was in the open cave (8u's test on BEFORE2's cells), the deepest feet, whether it stood on the ledge where the flight
// began or below it, the cave lines. Asserted on the fix: never in the cave, stopped "before an open cave" in the cave rule's words.
//   CAVE17E2_REPS (default 2), CAVE17E2_ARMS (default "line,fix").
//   MC_SERVER=7 npx tsx tools/coordinator/lockrun.ts 7 "17e2 stair" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/caveStair17e2.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { caveCellTest, inCaveAt } from "./bareCave";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { forgetCave, forgetCaveCues } from "./caves";
import { stairCaveKnobs, type DigDownResult } from "./descend";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, siteLookup } from "./testing/siteFixture";
import { JUNCTION, SITE17E, beforeTheSecondStair } from "./testing/stair17e2";

const ARMS = (process.env.CAVE17E2_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.CAVE17E2_REPS ?? 2);
const TAG = "cave17e2";

const DEATH = readSite(SITE17E);
const BEFORE2: SiteFixture = beforeTheSecondStair(DEATH);
const K = DEATH.kept;
const AREA = `x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 24},dz=${K.z1 - K.z0 + 32}`;

const look = siteLookup(BEFORE2);
const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => look(new Vec3(x, y, z));
const isCave = caveCellTest(lookup);
const inCave = (p: { x: number; y: number; z: number }): boolean => inCaveAt(isCave, lookup, p.x, p.y, p.z);

const r1 = (n: number): number => Math.round(n * 10) / 10;

let arena: Arena;
const h = arenaHelpers(() => arena);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
let laid = false;
let deaths = 0;
const knobWas = stairCaveKnobs.beforeFill;

before(async () => {
  arena = await openArena("CaveBot17e2");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  console.log(`CAVE17E2 difficulty: ${await arena.cmd("difficulty")}`);
});

after(async () => {
  stairCaveKnobs.beforeFill = knobWas;
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("time set 1000").catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await ow(`forceload remove ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
  await sleep(1000);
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

/** The place as BEFORE2 has it: laid once whole, then put back cell by cell; no mob or item in it. Resistance over the drop in. */
async function placeBack(): Promise<void> {
  const bot = arena.bot;
  // 17e2: no death by the fall onto the box while it is laid (a respawn sets the server's held slot to 0, the client's not).
  await arena.cmd("effect give {bot} minecraft:resistance 120 255 true");
  await ow(`tp {bot} -7886.5 ${K.y1 + 25} 13560.5 0 0`);
  await eventually(() => bot.game?.dimension?.includes("overworld") === true && bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 120000);
  if (!laid) {
    await laySite(ow, BEFORE2);
    laid = true;
    await sleep(2500);
  }
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  await patchSite(ow, BEFORE2, (p) => bot.blockAt(p));
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
}

function worn(item: string, left: number, max: number): string {
  return `minecraft:${item}[minecraft:damage=${max - left}]`;
}

/** The run's kit at the call (the state at 3142.7 s), the bot at the junction, health 3, food 5. */
async function atJunction(): Promise<void> {
  const bot = arena.bot;
  await ow(`tp {bot} ${JUNCTION.x} ${JUNCTION.y} ${JUNCTION.z} 180 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - JUNCTION.x) < 0.1 && Math.abs(bot.entity.position.z - JUNCTION.z) < 0.1, "at the junction", 10000);
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  await h.give("crafting_table", 1);
  await arena.cmd(`give {bot} ${worn("stone_sword", 70, 131)}`);
  await h.give("oak_door", 2);
  await h.give("andesite", 9);
  await h.give("rabbit_hide", 2);
  await h.give("cobblestone", 59);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 49, 131)}`);
  await h.give("cobblestone", 64);
  await arena.cmd(`give {bot} ${worn("wooden_sword", 9, 59)}`);
  const rest: Array<[string, number]> = [
    ["terracotta", 45], ["sand", 53], ["sandstone", 44], ["orange_terracotta", 25], ["gravel", 21], ["light_gray_terracotta", 11], ["oak_planks", 13],
    ["red_sand", 9], ["diorite", 8], ["white_terracotta", 5], ["oak_log", 6], ["brown_terracotta", 4], ["flint", 3], ["yellow_terracotta", 3], ["coal", 2],
    ["rabbit_foot", 2], ["bow", 1], ["red_terracotta", 1], ["stick", 1]
  ];
  for (const [item, n] of rest) await h.give(item, n);
  await arena.cmd(`give {bot} ${worn("wooden_pickaxe", 36, 59)}`);
  await eventually(() => bot.inventory.items().some((i) => i.name === "wooden_pickaxe"), "the kit", 8000);
  // 17e2: the held slot sent whatever the client thinks it holds (after a respawn the server's is 0, the client's is kept).
  if (bot.quickBarSlot === 5) bot.setQuickBarSlot(4);
  bot.setQuickBarSlot(5);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000).catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:hunger 20 255 true");
  await eventually(() => bot.food <= 5, "food 5", 30000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await sleep(1200);
  for (let attempt = 0; attempt < 3 && bot.health > 3.3; attempt++) {
    await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - 3)} minecraft:magic`);
    await eventually(() => bot.health <= 3.3, "health 3", 3000).catch(() => undefined);
    if (bot.health > 3.3) await sleep(600);
  }
  if (bot.health > 3.5) throw new Error(`the health ${bot.health} not brought to 3`);
  forgetCaution(bot);
  forgetCave(bot);
  forgetCaveCues(bot);
  await ow(`tp {bot} ${JUNCTION.x} ${JUNCTION.y} ${JUNCTION.z} 180 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - JUNCTION.x) < 0.1, "back at the junction", 5000);
  await sleep(300);
}

async function digCase(arm: string, rep: number): Promise<{ result: DigDownResult | null; caveS: number }> {
  const bot = arena.bot;
  await quiet();
  stairCaveKnobs.beforeFill = arm !== "line";
  await arena.cmd("time set 16300");
  await placeBack();
  await atJunction();
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  arena.body.reflexes.start();
  const t0 = Date.now();
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?");
  const lines: string[] = [];
  const deaths0 = deaths;
  let caveS = 0;
  let firstInCave = "";
  let deepest = bot.entity.position.y;
  let minHealth = bot.health;
  const onTick = (): void => {
    const p = bot.entity?.position;
    if (!p || bot.health <= 0) return;
    if (inCave(p)) {
      caveS += 0.05;
      firstInCave ||= `${at()} ${where()}`;
    }
    deepest = Math.min(deepest, p.y);
    minHealth = Math.min(minHealth, bot.health);
  };
  const onCave = (line: string): void => void lines.push(`${at()} cave: ${String(line).slice(0, 200)}`);
  const onStart = (d: { name: string; why: string }): void => void lines.push(`${at()} start ${d.name} ${where()}: ${String(d.why).slice(0, 140)}`);
  const onEnd = (d: { name: string; outcome: string }): void => void lines.push(`${at()} end ${d.name} ${where()}: ${String(d.outcome).slice(0, 200)}`);
  const ticker = setInterval(() => lines.push(`${at()} at ${where()}`), 2000);
  // The walks the call makes: each goal the pathfinder is given (a step's cell, a fill's stand), and where its plan ends.
  const onGoal = (goal: unknown): void => {
    const g = goal as { x?: number; y?: number; z?: number; constructor?: { name?: string } } | null;
    if (g) lines.push(`${at()} goal ${g.constructor?.name ?? "?"} ${g.x ?? ""},${g.y ?? ""},${g.z ?? ""} from ${where()}`);
  };
  let lastPlan = "";
  const onPath = (r: { status: string; path: Array<{ x: number; y: number; z: number }> }): void => {
    const end = r.path[r.path.length - 1];
    const plan = `${r.status} ${r.path.length} nodes${end ? ` to ${end.x},${end.y},${end.z}` : ""}${r.path.some((p) => inCave(p)) ? ", through the open cave" : ""}`;
    if (plan !== lastPlan) lines.push(`${at()} plan ${plan}`);
    lastPlan = plan;
  };
  bot.on("goal_updated" as never, onGoal as never);
  bot.on("path_update" as never, onPath as never);
  bot.on("physicsTick", onTick);
  bot.on("cave_explore" as never, onCave as never);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  let out: Awaited<ReturnType<Arena["body"]["runProgram"]>> | null = null;
  try {
    out = await arena.body.runProgram(`return await mc.digDown(42, { maxSteps: 24, direction: "north" });`, { timeoutMs: 90000 });
  } finally {
    clearInterval(ticker);
    bot.removeListener("goal_updated" as never, onGoal as never);
    bot.removeListener("path_update" as never, onPath as never);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("cave_explore" as never, onCave as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    arena.body.interrupt("the case's end");
    await quiet();
  }
  const result = out?.status === "ok" ? (out.value as DigDownResult) : null;
  const data = {
    status: out?.status,
    error: out?.status === "ok" ? undefined : `${(out?.error as { code?: string } | undefined)?.code ?? ""}: ${String((out?.error as { message?: string } | undefined)?.message ?? "").slice(0, 300)}`,
    died: deaths > deaths0,
    minHealth: r1(minHealth),
    caveS: r1(caveS),
    firstInCave,
    deepest: r1(deepest),
    end: where(),
    steps: result?.steps,
    direction: result?.direction,
    stopped: result?.stoppedBecause?.slice(0, 420),
    cave: result?.cave,
    fixes: result?.fixes,
    lines
  };
  console.log(`MEASURE ${TAG} ${arm} dig ${rep} ${JSON.stringify(data)}`);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  if (deaths > deaths0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  return { result, caveS };
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const arm of ARMS) {
    test(`dig ${arm} ${rep}: z17d-s5's second mc.digDown(42, north) from the junction out of full gear: not into the cave its first stair opened`, { timeout: 300_000 }, async () => {
      const { result, caveS } = await digCase(arm, rep);
      if (arm === "line") return;
      assert.equal(caveS, 0, "the body never in the open cave");
      assert.ok(result, "the call returned");
      assert.match(result.stoppedBecause ?? "", /stopped at y \d+ before an open cave/);
      assert.match(result.stoppedBecause ?? "", /not into a cave out of full gear/);
    });
  }
}

// The way to a fortress seen across a basalt delta (5q, item 2). In 5p's n4 run R198 the search
// saw the bricks of a fortress 79 off after 92 s, from (-10765.5, 50.8, -6698.5) in a basalt delta,
// and the bot never got there: goTo found no path, the lava bridge was refused (a magma cube 15 off),
// and the bot fell 38 blocks into the lava sea from a basalt spike (a ghast's fireball) and burned.
// The same ground here, the seed's own (the run was on server 1; the test keeps its copy as found:
// the first run on a server copies it 2000 blocks east, a lodestone under the copy marks it made,
// every run copies it back first, as deltas.itest does), the mobs in it killed, then the model's own
// call: goTo the bricks it saw with range 12. Fire resistance and resistance on, the mobs round the
// bot killed every 3 s: the walk is what is measured (where it went, the lowest the feet came, the
// falls, the bridges), not the burns or the fights.
// Needs a running server (npm run server:up); servers in the pool by MC_SERVER.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { lavaBridgeEvents, forgetLavaBridgePause } from "./lavaBridge";
import { goTo } from "./nav";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { inventoryCount } from "./items";

let arena: Arena;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

before(async () => {
  arena = await openArena("DeltaWayBot");
});

after(async () => {
  await nether("forceload remove all").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(2000);
  await arena?.close();
});

/** Where the search saw the bricks from, and the bricks (the run's trace). */
const SEEN_FROM = { x: -10765.5, y: 51, z: -6698.5 };
const BRICKS = { x: -10752, y: 70, z: -6775 };
/** What is kept: the way and the delta round it, down to the lava sea. */
const KEPT = { x0: -10815, x1: -10730, y0: 28, y1: 100, z0: -6790, z1: -6690 };
const COPY_DX = 2000;
const SLICE = Math.max(1, Math.floor(32768 / ((KEPT.y1 - KEPT.y0 + 1) * (KEPT.z1 - KEPT.z0 + 1))));
const BOUND_MS = 180000;

async function cloneAll(fromDx: number, toDx: number): Promise<void> {
  for (let x = KEPT.x0; x <= KEPT.x1; x += SLICE) {
    const x1 = Math.min(KEPT.x1, x + SLICE - 1);
    const out = await nether(`clone ${x + fromDx} ${KEPT.y0} ${KEPT.z0} ${x1 + fromDx} ${KEPT.y1} ${KEPT.z1} ${x + toDx} ${KEPT.y0} ${KEPT.z0} replace force`);
    if (!/cloned|Successfully/i.test(out)) throw new Error(`clone answered "${out}"`);
  }
}

async function keepGround(): Promise<string> {
  await nether(`forceload add ${KEPT.x0} ${KEPT.z0} ${KEPT.x1} ${KEPT.z1}`);
  await nether(`forceload add ${KEPT.x0 + COPY_DX} ${KEPT.z0} ${KEPT.x1 + COPY_DX} ${KEPT.z1}`);
  await sleep(4000);
  const marker = `${KEPT.x0 + COPY_DX} ${KEPT.y0 - 1} ${KEPT.z0}`;
  const made = /passed/i.test(await nether(`execute if block ${marker} minecraft:lodestone`));
  if (!made) {
    await cloneAll(0, COPY_DX);
    await nether(`setblock ${marker} minecraft:lodestone`);
    return "copied away (first run on this server)";
  }
  await cloneAll(COPY_DX, 0);
  return "copied back";
}

test("to a fortress seen across a basalt delta (5p's n4 R198): goTo the bricks with range 12 bridges the lava on the way, no fall, never down to the lava sea", async (t) => {
  await arena.reset();
  const kept = await keepGround();
  await nether(`kill @e[type=!minecraft:player,x=${KEPT.x0},y=${KEPT.y0},z=${KEPT.z0},dx=${KEPT.x1 - KEPT.x0},dy=${KEPT.y1 - KEPT.y0},dz=${KEPT.z1 - KEPT.z0}]`);
  await arena.cmd("clear {bot}");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 400 0 true");
  await arena.cmd("effect give {bot} minecraft:resistance 400 4 true");
  await arena.cmd("effect give {bot} minecraft:saturation 400 0 true");
  await nether(`tp {bot} ${SEEN_FROM.x} ${SEEN_FROM.y} ${SEEN_FROM.z}`);
  const bot = arena.bot;
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - SEEN_FROM.x) < 2 && bot.entity.onGround, "where the bricks were seen from", 20000);
  // The kit n4 gives that the walk uses: the pickaxe and the blocks.
  await arena.cmd("give {bot} minecraft:iron_pickaxe 1");
  await arena.cmd("give {bot} minecraft:cobblestone 64");
  await eventually(() => inventoryCount(bot, "cobblestone") === 64, "the kit", 10000);
  forgetLavaBridgePause(bot);
  await sleep(3000);
  const start = bot.entity.position.clone();
  let lowest = start.y;
  const falls: string[] = [];
  let airborneFrom: number | null = null;
  const onTick = (): void => {
    const p = bot.entity.position;
    lowest = Math.min(lowest, p.y);
    if (!bot.entity.onGround) airborneFrom ??= p.y;
    else if (airborneFrom !== null) {
      if (airborneFrom - p.y >= 5) falls.push(`${(airborneFrom - p.y).toFixed(1)} to ${p.toString()}`);
      airborneFrom = null;
    }
  };
  bot.on("physicsTick", onTick);
  // The plans as they came (the last 16), and the staged walk's rounds.
  const plans: string[] = [];
  const t0 = Date.now();
  const onPlan = (...a: unknown[]): void => {
    const r = a[0] as { status: string; path: Array<{ x: number; y: number; z: number; toPlace?: unknown[]; toBreak?: unknown[] }> };
    const end = r.path[r.path.length - 1];
    const placed = r.path.reduce((n, q) => n + (q.toPlace?.length ?? 0), 0);
    const dug = r.path.reduce((n, q) => n + (q.toBreak?.length ?? 0), 0);
    plans.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${r.status} ${r.path.length}${end ? ` to ${end.x},${end.y},${end.z}` : ""} (dig ${dug}, place ${placed}) at ${bot.entity.position.floored().toString()}`);
    if (plans.length > 16) plans.shift();
  };
  const onStaged = (...a: unknown[]): void => {
    plans.push(`${((Date.now() - t0) / 1000).toFixed(1)} staged ${String(a[0])}`);
    if (plans.length > 16) plans.shift();
  };
  bot.on("path_update" as never, onPlan as never);
  bot.on("staged_walk" as never, onStaged as never);
  const bridges = lavaBridgeEvents(bot).length;
  // The delta keeps spawning magma cubes: cleared every 3 s, so that what is measured is the way (a
  // cube within 16 refuses a bridge, the lava bridge's rule, and the run's reflexes fight it).
  const clearing = setInterval(() => {
    void arena.cmd("execute as {bot} at @s run kill @e[type=!minecraft:player,type=!minecraft:item,distance=..40]").catch(() => undefined);
  }, 3000);
  const started = Date.now();
  const outcome = await goTo(arena.body.context(), BRICKS, { range: 12, timeoutMs: BOUND_MS }).then(
    (r) => `ok ${JSON.stringify(r)}`,
    (e: unknown) => `error ${e instanceof Error ? e.message : String(e)}`
  );
  clearInterval(clearing);
  bot.removeListener("physicsTick", onTick);
  bot.removeListener("path_update" as never, onPlan as never);
  bot.removeListener("staged_walk" as never, onStaged as never);
  t.diagnostic(`plans: ${plans.join(" | ")}`);
  const seconds = (Date.now() - started) / 1000;
  const left = bot.entity.position.distanceTo(new Vec3(BRICKS.x + 0.5, BRICKS.y + 0.5, BRICKS.z + 0.5));
  t.diagnostic(`blocks left: ${bot.inventory.items().filter((i) => /cobblestone|netherrack|basalt|blackstone/.test(i.name)).map((i) => `${i.name} ${i.count}`).join(", ") || "none"}`);
  t.diagnostic(`ground ${kept}; from ${start.toString()}; ${outcome}; ${seconds.toFixed(1)} s, ${left.toFixed(1)} left to the bricks, lowest y ${lowest.toFixed(1)}, falls ${falls.join("; ") || "none"}; bridges: ${lavaBridgeEvents(bot).slice(bridges).join(" | ") || "none"}`);
  // What is asserted is the way with bridges (lavaBridge.ts, walkWithBridges): on the land alone the
  // walk stopped 62.5 from the bricks with "no path" (the tree before 5q, 3 of 3); with it, bridges
  // built by the lava bridge's routine, no fall, and nearer. The bricks themselves stand on a deck
  // 25 above the delta's land across some 70 blocks of the lava sea: with n4's 64 cobblestone the
  // blocks ran out 39 off (5q, the record's open item); reaching them is printed, not asserted.
  const built = lavaBridgeEvents(bot).slice(bridges).filter((e) => / across: \d+ placed/.test(e)).length;
  t.diagnostic(left <= 14 ? "at the bricks" : `not at the bricks: ${left.toFixed(1)} off`);
  assert.ok(lowest > 40, `down to y ${lowest.toFixed(1)}`);
  assert.equal(falls.length, 0, `falls: ${falls.join("; ")}`);
  assert.ok(built >= 1, "a lava bridge on the way built");
  assert.ok(left < 55, `${left.toFixed(1)} from the bricks (on land alone 62.5): ${outcome}`);
});

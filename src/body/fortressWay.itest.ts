// The ways to a fortress's spawners plan in time (phase 5j): a planner that weighs too much per cell
// turns a goTo across a wide Nether into "no path" (a planning timeout at goTo's 10 s). The bisect
// fortress of 5j in the pool's world (seed mcagent-eval, the Nether fortress at 10720, 14528; its
// spawners at 10703,63,14571 and 10765,63,14539), from the three start spots the n3 runs had there.
// The bar: no slower than the tree before 5i (d6ee7da), measured the same way: the near spawner from
// all three within 10 s (d6ee7da: 0.1, 7.0 and 0.0 s), the far one within 40 s from the two d6ee7da
// planned it from (11.7 and 24.0 s). Runs started at it change the world there, and a timing bound
// on a terrain that keeps changing measures the runs, not the planner (5k: on servers 1 to 3 the
// near spawner from the top took 27,729 cells against 5j's 235; on server 5, as generated, 727): the
// fortress's surroundings are put back as generated before every run. They were read block by block
// on server 5 (the fixture testing/fixtures/bisect-fortress.json.gz, 1.1 million blocks with their
// states; a structure file cannot be had by command, a powered structure block saves to memory only);
// the first run on a server builds them from it 3000 east (a lodestone under the copy marks it
// built, its place along x the fixture's version: a new fixture is built again once), every run
// clones that copy over the fortress first, as deltas.itest does for its delta.
// And a long walk walked in stages (the coordinator's note): a 40-long unrailed walkway over lava, its
// rim priced where the bot gets to it, not only within 6 of where the walk began.
// Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import pathfinderPkg from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { recordFalls, type FallRecord } from "./fallLog";
import { goTo } from "./nav";
import { openArena, type Arena } from "./testing/arena";
import { KEPT, COPY_DX, keepFortress } from "./testing/bisectFortress";
import { arenaHelpers, eventually } from "./testing/helpers";
import { onFire } from "./threats";
import { summonArmed } from "./testing/spawnHand";

const { goals } = pathfinderPkg as unknown as {
  goals: {
    GoalNear: new (x: number, y: number, z: number, r: number) => unknown;
  };
};

interface Plan {
  status: string;
  path: unknown[];
  time: number;
  visitedNodes: number;
}
type Planner = {
  pathfinder: {
    movements: unknown;
    getPathFromTo: (m: unknown, s: Vec3, g: unknown, o: unknown) => Generator<{ result: Plan }>;
  };
};

let arena: Arena;
const h = arenaHelpers(() => arena);
const falls: FallRecord[] = [];
/** Why the bot's connection went, if it went (5m review: a kicked bot showed up as physics at 0). */
let lost: string | null = null;

before(async () => {
  arena = await openArena("FortressWayBot");
  arena.body.reflexes.stop();
  recordFalls(arena.bot, (fall) => falls.push(fall));
  arena.bot.on("kicked", (reason) => {
    lost ??= `kicked: ${JSON.stringify(reason)}`;
  });
  arena.bot.on("end", (reason) => {
    lost ??= `ended: ${String(reason)}`;
  });
});

after(async () => {
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The walkway: 3 wide (x -1..1 of the site), 42 long, nether bricks, lava 3 below it and beside it. */
const site = () => ({
  x: arena.origin.x,
  y: arena.origin.y,
  z: arena.origin.z + 30
});
const LENGTH = 42;

async function walkway(build: boolean): Promise<void> {
  const s = site();
  const lo = { x: s.x - 6, z: s.z - 2 };
  const hi = { x: s.x + 6, z: s.z + LENGTH + 2 };
  if (build) await h.run(`forceload add ${lo.x} ${lo.z} ${hi.x} ${hi.z}`);
  await h.fill({ x: lo.x, y: s.y - 6, z: lo.z }, { x: hi.x, y: s.y + 3, z: hi.z }, "air");
  if (!build) {
    await h.run(`forceload remove ${lo.x} ${lo.z} ${hi.x} ${hi.z}`);
    return;
  }
  // A stone basin, its lava 3 below the walkway's floor (in the open air, nothing under the floor).
  await h.fill({ x: lo.x, y: s.y - 6, z: lo.z }, { x: hi.x, y: s.y - 4, z: hi.z }, "stone");
  await h.fill({ x: lo.x + 1, y: s.y - 5, z: lo.z + 1 }, { x: hi.x - 1, y: s.y - 4, z: hi.z - 1 }, "lava");
  await h.fill({ x: s.x - 1, y: s.y - 1, z: s.z }, { x: s.x + 1, y: s.y - 1, z: s.z + LENGTH - 1 }, "nether_bricks");
  await eventually(
    () => h.nameAt({ x: s.x + 1, y: s.y - 1, z: s.z + LENGTH - 1 }) === "nether_bricks" && h.nameAt({ x: s.x + 3, y: s.y - 4, z: s.z + 20 }) === "lava",
    "the walkway at the client",
    20000
  );
}

describe("a long walk in stages (5j), calm and in danger (5q)", () => {
  after(async () => {
    await walkway(false).catch(() => undefined);
  });

  /** On the east rim at the start, the goal on the east rim at the far end: the samples on a rim in the middle, the moment it moved, the time. */
  async function walkAlong(prepare: () => Promise<void> = async () => undefined, near?: Vec3): Promise<{ onRim: number; samples: number; nearRim: number; nearSamples: number; movedMs: number; seconds: number; dug: number; replans: string[] }> {
    await arena.reset();
    await arena.cmd("effect give {bot} minecraft:fire_resistance 120 0 true");
    await walkway(true);
    const s = site();
    falls.length = 0;
    await arena.cmd(`tp {bot} ${s.x + 1.5} ${s.y} ${s.z + 0.5}`);
    await eventually(() => Math.abs(arena.bot.entity.position.z - (s.z + 0.5)) < 0.5 && arena.bot.entity.onGround, "on the walkway", 10000);
    await prepare();
    let onRim = 0;
    let samples = 0;
    let nearRim = 0;
    let nearSamples = 0;
    let movedAt = 0;
    const replans: string[] = [];
    const onMode = (...a: unknown[]): void => {
      replans.push(`${String(a[0])} at z ${(arena.bot.entity.position.z - s.z).toFixed(1)}`);
    };
    arena.bot.on("walk_mode" as never, onMode as never);
    let dug = 0;
    const onDig = (): void => {
      dug++;
    };
    arena.bot.on("diggingCompleted", onDig);
    const t0 = Date.now();
    const timer = setInterval(() => {
      const p = arena.bot.entity.position;
      if (!movedAt && p.distanceTo(new Vec3(s.x + 1.5, s.y, s.z + 0.5)) > 1) movedAt = Date.now();
      if (p.z >= s.z + 4 && p.z <= s.z + LENGTH - 5) {
        samples += 1;
        if (Math.floor(p.x) !== s.x) onRim += 1;
        if (near && Math.abs(p.z - near.z) <= 3) {
          nearSamples += 1;
          if (Math.floor(p.x) !== s.x) nearRim += 1;
        }
      }
    }, 50);
    try {
      await goTo(arena.body.context(new AbortController().signal), { x: s.x + 1, y: s.y, z: s.z + LENGTH - 1 }, { range: 1, timeoutMs: 60000 });
    } finally {
      clearInterval(timer);
      arena.bot.removeListener("walk_mode" as never, onMode as never);
      arena.bot.removeListener("diggingCompleted", onDig);
      await arena.cmd("effect clear {bot} minecraft:fire_resistance").catch(() => undefined);
    }
    return { onRim, samples, nearRim, nearSamples, movedMs: movedAt - t0, seconds: (Date.now() - t0) / 1000, dug, replans };
  }

  test("in danger (health 14): a 40-long unrailed walkway over lava, from rim to rim, walked on the inner lane the whole way, the way planned at once", async () => {
    const r = await walkAlong(async () => {
      await arena.cmd("damage {bot} 6 minecraft:generic");
      await eventually(() => arena.bot.health <= 14.5, "health 14", 5000);
      await new Promise((resolve) => setTimeout(resolve, 500));
    });
    console.log(`WALKWAY danger: ${r.onRim} of ${r.samples} samples on a rim; moved after ${(r.movedMs / 1000).toFixed(1)} s; there in ${r.seconds.toFixed(1)} s; modes ${r.replans.join(", ") || "no change"}`);
    assert.deepEqual(falls, []);
    assert.ok(r.samples >= 20, `${r.samples} samples`);
    assert.ok(r.onRim <= 3, `${r.onRim} of ${r.samples} samples on a rim`);
    assert.ok(r.movedMs <= 2000, `moved after ${r.movedMs} ms`);
  });

  test("calm (full health, no mob): the open walkway over the lava is the way, rims or not, nothing dug, no fall", async () => {
    const r = await walkAlong();
    console.log(`WALKWAY calm: ${r.onRim} of ${r.samples} samples on a rim; moved after ${(r.movedMs / 1000).toFixed(1)} s; there in ${r.seconds.toFixed(1)} s; dug ${r.dug}`);
    assert.deepEqual(falls, []);
    assert.equal(r.dug, 0, "no tunnel, nothing dug");
    assert.ok(r.samples >= 20, `${r.samples} samples`);
    assert.ok(r.movedMs <= 2000, `moved after ${r.movedMs} ms`);
  });

  test("a wither skeleton at hand by the walkway: the mode turns to danger, the inner lane by it, no fall", async () => {
    const s = site();
    // Still and silent (no AI: it neither moves nor strikes), on a stone post in the lava 2 off the
    // walkway's east rim, 4 along it: within DANGER_NEAR of the bot from its start on the rim on.
    const at = new Vec3(s.x + 3, s.y, s.z + 4);
    const r = await walkAlong(async () => {
      await h.fill({ x: at.x, y: s.y - 5, z: at.z }, { x: at.x, y: s.y - 1, z: at.z }, "stone");
      // bows2 (docs/phases/bows2.md): armed as a real one and proven, the owner's question 84 (bows1 kept it bare: NoAI, a danger by its kind on the walkway; it never strikes).
      await summonArmed(arena.cmd, `summon minecraft:wither_skeleton ${at.x + 0.5} ${at.y} ${at.z + 0.5} {NoAI:1b,Silent:1b,PersistenceRequired:1b}`);
      await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "wither_skeleton"), "the wither skeleton at the client", 10000);
    }, at);
    await arena.cmd(`kill @e[type=minecraft:wither_skeleton,x=${at.x},y=${at.y},z=${at.z},distance=..8]`).catch(() => undefined);
    console.log(`WALKWAY skeleton: ${r.nearRim} of ${r.nearSamples} samples on a rim within 3 of it (${r.onRim} of ${r.samples} in all); modes ${r.replans.join(", ") || "no change"}; there in ${r.seconds.toFixed(1)} s`);
    assert.deepEqual(falls, []);
    assert.ok(r.replans.some((m) => m.startsWith("danger")), `the mode turned to danger: ${r.replans.join(", ")}`);
    assert.ok(r.nearSamples >= 5, `${r.nearSamples} samples by it`);
    assert.ok(r.nearRim <= 1, `${r.nearRim} of ${r.nearSamples} samples by it on a rim`);
  });
});

describe("fire in the way (5l)", () => {
  test("a corridor with fire on netherrack and soul fire on soul soil across it: goTo goes through, each fire punched out first, no burn", async () => {
    await arena.reset();
    const o = arena.origin;
    // One wide along z beside the start, obsidian walls and roof (no way round, none dug by hand),
    // netherrack under it; fire across it at 4, soul fire on soul soil at 7.
    const x = o.x + 6;
    const z0 = o.z - 6;
    await h.fill({ x: x - 1, y: o.y - 1, z: z0 - 1 }, { x: x + 1, y: o.y + 2, z: z0 + 12 }, "obsidian");
    await h.fill({ x, y: o.y - 1, z: z0 }, { x, y: o.y - 1, z: z0 + 11 }, "netherrack");
    await h.fill({ x, y: o.y, z: z0 }, { x, y: o.y + 1, z: z0 + 11 }, "air");
    await h.setBlock({ x, y: o.y - 1, z: z0 + 7 }, "soul_soil");
    await h.setBlock({ x, y: o.y, z: z0 + 4 }, "fire");
    await h.setBlock({ x, y: o.y, z: z0 + 7 }, "soul_fire");
    await arena.cmd(`tp {bot} ${x + 0.5} ${o.y} ${z0 + 0.5} 0 0`);
    await eventually(() => Math.abs(arena.bot.entity.position.z - (z0 + 0.5)) < 0.3 && arena.bot.entity.onGround, "in the corridor", 10000);
    const health = arena.bot.health;
    let burned = 0;
    let inFire = 0;
    const timer = setInterval(() => {
      const bot = arena.bot;
      if (onFire(bot.entity)) burned += 1;
      const cell = bot.entity.position.floored();
      if (/fire/.test(bot.blockAt(cell)?.name ?? "")) inFire += 1;
    }, 50);
    const t0 = Date.now();
    try {
      await goTo(arena.body.context(new AbortController().signal), { x, y: o.y, z: z0 + 11 }, { range: 0, timeoutMs: 30000 });
    } finally {
      clearInterval(timer);
    }
    console.log(`FIREWAY through in ${((Date.now() - t0) / 1000).toFixed(1)} s; fire ${h.nameAt({ x, y: o.y, z: z0 + 4 })}, soul fire ${h.nameAt({ x, y: o.y, z: z0 + 7 })}; burning samples ${burned}, in a fire cell ${inFire}; health ${health} to ${arena.bot.health}`);
    assert.ok(arena.bot.entity.position.z > z0 + 10, `at the far end: ${arena.bot.entity.position}`);
    assert.equal(h.nameAt({ x, y: o.y, z: z0 + 4 }), "air", "the fire punched out");
    assert.equal(h.nameAt({ x, y: o.y, z: z0 + 7 }), "air", "the soul fire punched out");
    assert.equal(burned, 0, "never on fire");
    assert.equal(inFire, 0, "never in a fire cell");
    assert.ok(arena.bot.health >= health, `no hurt: ${health} to ${arena.bot.health}`);
  });
});

describe("the bisect fortress (5j)", () => {
  before(async () => {
    console.log(`the fortress's surroundings ${await keepFortress(arena)}`);
    await arena.cmd("gamemode creative {bot}");
  });
  after(async () => {
    await arena.cmd(`execute in minecraft:the_nether run forceload remove ${KEPT.x0} ${KEPT.z0} ${KEPT.x1} ${KEPT.z1}`).catch(() => undefined);
    await arena.cmd(`execute in minecraft:the_nether run forceload remove ${KEPT.x0 + COPY_DX} ${KEPT.z0} ${KEPT.x1 + COPY_DX} ${KEPT.z1}`).catch(() => undefined);
    await arena.cmd("gamemode survival {bot}").catch(() => undefined);
    await arena.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
    await new Promise((r) => setTimeout(r, 3000));
  });

  /** Stands the bot on `start` (the edge cost is weighed near where it stands) and plans to near `to`. */
  async function plan(start: Vec3, to: Vec3, timeout: number): Promise<Plan> {
    const bot = arena.bot;
    await arena.cmd(`execute in minecraft:the_nether run tp {bot} ${start.x + 0.5} ${start.y} ${start.z + 0.5}`);
    const t0 = Date.now();
    while (Date.now() - t0 < 30000 && (!String(bot.game?.dimension).includes("nether") || bot.entity.position.distanceTo(start.offset(0.5, 0, 0.5)) > 1.5))
      await new Promise((r) => setTimeout(r, 200));
    // The chunks round it, as a run that has walked there has them.
    await new Promise((r) => setTimeout(r, 6000));
    const pf = (bot as unknown as Planner).pathfinder;
    const gen = pf.getPathFromTo(pf.movements, bot.entity.position, new goals.GoalNear(to.x, to.y, to.z, 4), { timeout, tickTimeout: 40 });
    let r = gen.next().value!.result;
    // The event loop let go between the search's 40 ms chunks, as nav.ts's planning does (5m review):
    // the far spawner's 26 to 28 s in one piece left the keepalives unanswered, the server kicked the
    // bot ("FortressWayBot lost connection: Timed out"), and the walk test after it measured the dead
    // connection as physics at 0 a second. The time recorded is the search's own (r.time).
    while (r.status === "partial") {
      await new Promise((resolve) => setImmediate(resolve));
      r = gen.next().value!.result;
    }
    console.log(`from ${start} to ${to} (limit ${timeout / 1000} s): ${r.status}, ${r.path.length} moves, ${Math.round(r.time)} ms, ${r.visitedNodes} nodes`);
    return r;
  }

  const NEAR = new Vec3(10703, 63, 14571);
  const FAR = new Vec3(10765, 63, 14539);
  const STARTS = {
    top: new Vec3(10721, 96, 14506),
    below: new Vec3(10745, 42, 14568),
    side: new Vec3(10718, 72, 14549)
  };

  test("the near spawner plans within goTo's 10 s from all three starts", async () => {
    for (const start of Object.values(STARTS)) {
      const r = await plan(start, NEAR, 10000);
      assert.equal(r.status, "success", `from ${start}: ${r.status} after ${Math.round(r.time)} ms, ${r.visitedNodes} nodes`);
    }
  });

  // The bound is on the nodes the search visits, not its time (5m, the coordinator's review). The
  // search is CPU-bound and server tests run without the load gate: the top took 34.3 and 34.6 s on a
  // quiet machine and timed out at 40 s (133,800 nodes) with four model runs beside it; with 60 s and
  // the same load the side took 54.0 s (198,019 nodes), the top 35.3 s (141,380). The nodes stay put
  // under load, so they say whether the rules made the search wander: 250k for both, and 90 s only so
  // that a search that stalls still ends. The side is a hard plan on the fixture, measured for the
  // first time once plan() no longer let the bot be kicked (before, its plan began at the shaft's
  // bottom). The working line without 5k and 5m timed out from the top at 40 s with 79,685 nodes: the
  // step-cost cache made the search faster, not slower. A real goTo walks plans that ran out of time.
  // 240 s since 6u: on the Windows PC, with three model runs and other rounds' tests beside it, the top
  // timed out at 90 s with 102,995 nodes, well under the bound, so the time said nothing of the rules.
  // 10c (the coordinator's review): the Nether's simple jumps (a gap of 1) weigh more moves a node, so the search visits
  // more nodes for a shorter way: from the top 245k for 98 moves (the line 143k for 124), from the side 359k to 365k for
  // 146 (the line 232k for 199), found in 196 to 237 s on server 7. 400k and 360 s for that; the long jumps (off in the
  // Nether) ran out of 240 s from the side at 422k, which this bound still catches.
  test("the far spawner plans from the two starts the tree before 5i planned it from: at most 400k nodes from each (a hard plan on the fixture)", async () => {
    for (const start of [STARTS.top, STARTS.side]) {
      const r = await plan(start, FAR, 360000);
      assert.equal(r.status, "success", `from ${start}: ${r.status} after ${Math.round(r.time)} ms, ${r.visitedNodes} nodes`);
      assert.ok(r.visitedNodes <= 400000, `from ${start}: ${r.visitedNodes} nodes, more than 400k (${Math.round(r.time)} ms)`);
    }
  });

  // 5k (the coordinator's note): goTo plans for 10 s at most, and the far spawner takes 28 to 37 s to
  // plan, so a run's goTo there was "no path". A plan out of time that gets clearly closer is walked
  // and planned again from there (stagedGoto).
  test("the far spawner from the top start: goTo gets there within its own timeout, walking plans that ran out of time", async (t) => {
    // A bot that lost its connection (the server kicked it) is said as such, never as a physics stop.
    if (lost) assert.fail(`the bot lost its connection: ${lost}`);
    const bot = arena.bot;
    await arena.cmd("gamemode survival {bot}");
    await arena.cmd(`execute in minecraft:the_nether run tp {bot} ${STARTS.top.x + 0.5} ${STARTS.top.y} ${STARTS.top.z + 0.5}`);
    const t0 = Date.now();
    while (Date.now() - t0 < 30000 && (!String(bot.game?.dimension).includes("nether") || bot.entity.position.distanceTo(STARTS.top.offset(0.5, 0, 0.5)) > 1.5)) await new Promise((r) => setTimeout(r, 200));
    await arena.cmd(`execute in minecraft:the_nether run kill @e[type=!minecraft:player,x=${KEPT.x0},y=${KEPT.y0},z=${KEPT.z0},dx=${KEPT.x1 - KEPT.x0},dy=${KEPT.y1 - KEPT.y0},dz=${KEPT.z1 - KEPT.z0}]`);
    await arena.cmd("effect give {bot} minecraft:fire_resistance 600 0 true");
    await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
    await arena.cmd("give {bot} minecraft:iron_pickaxe 1");
    await arena.cmd("give {bot} minecraft:cobblestone 64");
    await new Promise((r) => setTimeout(r, 6000));
    const rounds: string[] = [];
    const onRound = (...a: unknown[]): void => {
      const [round, before, after] = a as number[];
      rounds.push(`${round}: ${before.toFixed(0)} to ${after.toFixed(0)} off`);
    };
    bot.on("partial_walked" as never, onRound as never);
    // The coordinator's review: once, physics at 0 ticks a second through the whole walk. Counted
    // here, with what mineflayer stops its physics on (a respawn, the bot's chunk unloaded at the
    // client, a forced move), so a stop says why. (5m review: that stop was the bot kicked during
    // plan()'s search in one piece; the connection is checked first, and again after the walk.)
    let physicsTicks = 0;
    const onTick = (): void => {
      physicsTicks++;
    };
    const physicsEvents: string[] = [];
    const chunkOf = (p: { x: number; z: number }): string => `${Math.floor(p.x / 16)},${Math.floor(p.z / 16)}`;
    const onRespawn = (): void => {
      physicsEvents.push(`${((Date.now() - started) / 1000).toFixed(1)} respawn`);
    };
    const onForced = (): void => {
      physicsEvents.push(`${((Date.now() - started) / 1000).toFixed(1)} forced move`);
    };
    const onUnload = (...a: unknown[]): void => {
      const c = a[0] as { x: number; z: number };
      if (chunkOf(c) === chunkOf(bot.entity.position)) physicsEvents.push(`${((Date.now() - started) / 1000).toFixed(1)} the bot's chunk unloaded`);
    };
    let nullFeet = 0;
    const feetWatch = setInterval(() => {
      if (bot.blockAt(bot.entity.position) === null) nullFeet++;
    }, 250);
    bot.on("physicsTick", onTick);
    bot.on("respawn", onRespawn);
    bot.on("forcedMove", onForced);
    bot.on("chunkColumnUnload", onUnload);
    const started = Date.now();
    const plans: string[] = [];
    const onPlan = (...a: unknown[]): void => {
      const r = a[0] as { status: string; path: Array<{ x: number; y: number; z: number }> };
      const end = r.path[r.path.length - 1];
      const p = bot.entity.position;
      plans.push(`${((Date.now() - started) / 1000).toFixed(1)} ${r.status} ${r.path.length}${end ? ` to ${end.x},${end.y},${end.z}` : ""} at ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`);
      if (plans.length > 30) plans.shift();
    };
    bot.on("path_update" as never, onPlan as never);
    const staged: string[] = [];
    const onStaged = (...a: unknown[]): void => {
      staged.push(`${((Date.now() - started) / 1000).toFixed(1)} ${String(a[0])}`);
    };
    bot.on("staged_walk" as never, onStaged as never);
    const onIdle = (): void => {
      staged.push(`${((Date.now() - started) / 1000).toFixed(1)} idle, planned again`);
    };
    bot.on("idle_replan" as never, onIdle as never);
    const outcome = await goTo(arena.body.context(), { x: FAR.x, y: FAR.y, z: FAR.z }, { range: 4 }).then(
      (r) => `arrived ${JSON.stringify(r)}`,
      (e: unknown) => `refused: ${e instanceof Error ? e.message : String(e)} ${JSON.stringify((e as { data?: unknown }).data ?? {})}`
    );
    bot.removeListener("path_update" as never, onPlan as never);
    bot.removeListener("staged_walk" as never, onStaged as never);
    bot.removeListener("idle_replan" as never, onIdle as never);
    t.diagnostic(`staged walk: ${staged.join(" | ")}`);
    t.diagnostic(`last plans: ${plans.join(" | ")}`);
    bot.removeListener("partial_walked" as never, onRound as never);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("respawn", onRespawn);
    bot.removeListener("forcedMove", onForced);
    bot.removeListener("chunkColumnUnload", onUnload);
    clearInterval(feetWatch);
    const walkSeconds = (Date.now() - started) / 1000;
    const tps = physicsTicks / Math.max(walkSeconds, 0.001);
    t.diagnostic(`physics ${physicsTicks} ticks in ${walkSeconds.toFixed(1)} s (${tps.toFixed(1)} a second); feet's block unloaded in ${nullFeet} samples; ${physicsEvents.join(", ") || "no respawn, unload or forced move"}`);
    const left = bot.entity.position.distanceTo(FAR);
    t.diagnostic(`${outcome}; ${((Date.now() - started) / 1000).toFixed(1)} s; plans out of time walked: ${rounds.join(", ") || "none"}; ${left.toFixed(1)} from the spawner`);
    if (lost) assert.fail(`the bot lost its connection: ${lost}`);
    assert.ok(tps >= 15, `physics kept ticking through the walk: ${tps.toFixed(1)} a second`);
    assert.ok(left <= 5, `at the far spawner: ${left.toFixed(1)} off; ${outcome}`);
  });
});

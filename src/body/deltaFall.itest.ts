// The fall through a basalt delta's floor while standing still (6b, item 1). In the coordinator's r1 on
// the merged line (`runs/revline2/2026-11-19`, server 3, 34.7 min) mc.findFortress's walk
// "to 2132,65,1184 (24 off)" stood the bot on the ground at (2143.7, 65, 1166.3) with no key held for
// three ticks; then it fell 36 straight down into the lava sea, and the walk said "ok ... at
// 2144,28,1167". Read on server 2 as the seed generates it (no run went there; `6b/site-fall.json`):
// (2143, 64, 1166) and (2144, 64, 1165) are air, open down to the lava sea at y 31; the floor the bot
// stood on was (2143, 64, 1165), a corner of a basalt slope's edge (the cell above it dug by the bot)
// with the void south and east of it. No block went away under it and nothing stood there: the bot's
// box stood on that corner's south edge, and slid off it. The fall's ticks: the walk sprinted south
// down a step into the corner, the plugin's goto resolved on an empty path while the bot was in the
// air (so runGoal said nothing), runGoal's stop let go of the keys with the sprint's speed left, the
// bot landed at z 1166.2 over the corner's edge and drifted the rest (z 1166.3, then 1166.4: off).
// The same ground here, kept as found (the first run on a server copies it 2000 blocks east, a
// lodestone under the copy marks it made, every run copies it back first, as deltas.itest does), the
// bot's own digs of that walk made again.
// Needs a running server (npm run server:up); servers in the pool by MC_SERVER.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { ActionError } from "./errors";
import { inventoryCount } from "./items";
import { goTo, stopNavigation } from "./nav";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

before(async () => {
  arena = await openArena("DeltaFallBot");
});

after(async () => {
  await nether(`forceload remove ${KEPT.x0} ${KEPT.z0} ${KEPT.x1} ${KEPT.z1}`).catch(() => undefined);
  await nether(`forceload remove ${KEPT.x0 + COPY_DX} ${KEPT.z0} ${KEPT.x1 + COPY_DX} ${KEPT.z1}`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(2000);
  await arena?.close();
});

/** The corner the bot stood on, and the box kept round it (down to the lava sea). */
const CORNER = { x: 2143, y: 64, z: 1165 };
const KEPT = { x0: 2128, x1: 2160, y0: 26, y1: 76, z0: 1150, z1: 1185 };
const COPY_DX = 2000;
const SLICE = Math.max(1, Math.floor(32768 / ((KEPT.y1 - KEPT.y0 + 1) * (KEPT.z1 - KEPT.z0 + 1))));
/** What the run's walks had dug there (the cells the bot stood and walked in, basalt as generated). */
const DUG = [
  [2144, 67, 1164],
  [2144, 68, 1164],
  [2143, 66, 1164],
  [2143, 67, 1164],
  [2143, 65, 1165],
  [2143, 66, 1165],
  [2143, 67, 1165]
];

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

/** The ground as found, the run's digs made, the mobs gone, the bot at `at` with fire resistance (the lava sea below is the test's net). */
async function setUp(at: { x: number; y: number; z: number; yaw: number }): Promise<string> {
  await arena.reset();
  const kept = await keepGround();
  for (const [x, y, z] of DUG) await nether(`setblock ${x} ${y} ${z} minecraft:air`);
  await nether(`kill @e[type=!minecraft:player,x=${KEPT.x0},y=${KEPT.y0},z=${KEPT.z0},dx=${KEPT.x1 - KEPT.x0},dy=${KEPT.y1 - KEPT.y0 + 20},dz=${KEPT.z1 - KEPT.z0}]`);
  await arena.cmd("clear {bot}");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 300 0 true");
  await arena.cmd("effect give {bot} minecraft:resistance 300 4 true");
  await arena.cmd("effect give {bot} minecraft:saturation 300 0 true");
  await nether(`tp {bot} ${at.x} ${at.y} ${at.z} ${at.yaw} 0`);
  const bot = arena.bot;
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - at.x) < 0.2 && Math.abs(bot.entity.position.z - at.z) < 0.2 && bot.entity.onGround, "at the delta's edge", 20000);
  await eventually(() => bot.blockAt(new Vec3(CORNER.x, CORNER.y + 1, CORNER.z))?.name === "air" && bot.blockAt(new Vec3(CORNER.x, CORNER.y, CORNER.z + 1))?.name === "air", "the corner as in the run", 10000);
  await sleep(1500);
  return kept;
}

/** The ticks from now on, as fallLog's lines (x y z g|a|l keys), and the lowest the feet came. */
function watchTicks(): { lines: string[]; lowest: () => number; stop: () => void } {
  const bot = arena.bot;
  const lines: string[] = [];
  let lowest = bot.entity.position.y;
  const keys = (): string => (["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const).filter((k) => bot.controlState[k]).map((k) => k[0]).join("") || "-";
  const onTick = (): void => {
    const p = bot.entity.position;
    lowest = Math.min(lowest, p.y);
    const e = bot.entity as typeof bot.entity & { isInLava?: boolean };
    lines.push(`${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} ${e.isInLava ? "l" : bot.entity.onGround ? "g" : "a"} ${keys()}`);
    if (lines.length > 400) lines.shift();
  };
  bot.on("physicsTick", onTick);
  return { lines, lowest: () => lowest, stop: () => bot.removeListener("physicsTick", onTick) };
}

// The run's last ticks made again: from the step above the corner (2143.5, 66, 1164.5) the keys south
// (forward, sprint), and the stop of runGoal's end (stopNavigation: the goal gone, the keys let go, the
// speed left) once the bot is in the air over the corner, past its middle, as at tick 61 of the fall.
for (const [label, sprint, releaseZ] of [
  ["sprinting, let go at z 1165.7 (the run's)", true, 1165.7],
  ["sprinting, let go at z 1165.5", true, 1165.5],
  ["walking, let go at z 1165.7", false, 1165.7]
] as const) {
  test(`the drift off the corner (6b, the run's ticks): ${label}: the bot stays on the corner, no fall`, async (t) => {
    const kept = await setUp({ x: 2143.5, y: 66, z: 1164.5, yaw: 0 });
    const bot = arena.bot;
    // South: mineflayer's yaw for +z is pi.
    await bot.look(Math.PI, 0, true);
    const ticks = watchTicks();
    const holds: string[] = [];
    const onHold = (what: string): void => {
      holds.push(what);
    };
    bot.on("edge_hold" as never, onHold as never);
    let released = false;
    const release = (): void => {
      if (released) return;
      const p = bot.entity.position;
      if (!bot.entity.onGround && p.y < 66 && p.z >= releaseZ) {
        released = true;
        stopNavigation(bot);
      }
    };
    bot.on("physicsTick", release);
    bot.setControlState("sprint", sprint);
    bot.setControlState("forward", true);
    await eventually(() => released, "let go over the corner", 4000).catch(() => {
      stopNavigation(bot);
    });
    await sleep(3000);
    bot.removeListener("physicsTick", release);
    bot.removeListener("edge_hold" as never, onHold as never);
    ticks.stop();
    const p = bot.entity.position;
    t.diagnostic(`edge holds: ${holds.join(" | ") || "none"}`);
    t.diagnostic(`ground ${kept}; released ${released}; at ${p.toString()}, lowest y ${ticks.lowest().toFixed(2)}; ticks: ${ticks.lines.slice(0, 30).join(" | ")}`);
    assert.ok(released, "the bot came over the corner as in the run");
    assert.ok(ticks.lowest() > 64.5, `fell: lowest y ${ticks.lowest().toFixed(2)}, now ${p.toString()}`);
    // On the corner: the feet at its top, the box over it (its position may floor to the cell beside).
    assert.ok(Math.abs(p.y - 65) < 0.01 && p.z - 0.3 < CORNER.z + 1 && p.x + 0.3 > CORNER.x && p.x - 0.3 < CORNER.x + 1, `on the corner: ${p.toString()}`);
    assert.ok(!bot.controlState.sneak, "sneak let go once the drift is done");
  });
}

// The second way off the corner (6b; the run's walk made again on server 2, its fifth and sixth times):
// the plugin sprinted south off the step above the corner into its drop onto the corner (a cell one deep
// with the lava sea's drop beyond it) and flew over it with the keys held, 38 down into the lava sea
// (its check of a sprint counts a node as reached in the air); or it landed over the corner's edge
// mid-replan and went on. Here its keys made again and held for 3 s: forward and sprint south from the
// step above the corner (2143.5, 66, 1164.5), with and without sprint.
for (const sprint of [true, false]) {
  test(`the keys held south off the step above the corner (6b, the walk's ${sprint ? "sprint" : "walk"}): the step lands on the corner, no fall`, async (t) => {
    const kept = await setUp({ x: 2143.5, y: 66, z: 1164.5, yaw: 0 });
    const bot = arena.bot;
    await bot.look(Math.PI, 0, true);
    const ticks = watchTicks();
    const held: string[] = [];
    const onHeld = (what: string): void => {
      held.push(what);
    };
    bot.on("step_held" as never, onHeld as never);
    bot.on("edge_hold" as never, onHeld as never);
    // The plugin's keys every tick (it sets them again after each of its ticks): forward and sprint south.
    const keys = (): void => {
      bot.setControlState("forward", true);
      bot.setControlState("sprint", sprint);
    };
    bot.prependListener("physicsTick", keys);
    keys();
    await sleep(3000);
    bot.removeListener("physicsTick", keys);
    stopNavigation(bot);
    await sleep(1000);
    bot.removeListener("step_held" as never, onHeld as never);
    bot.removeListener("edge_hold" as never, onHeld as never);
    ticks.stop();
    const p = bot.entity.position;
    t.diagnostic(`held (${held.length}): ${held.slice(0, 4).join(" | ") || "none"}`);
    t.diagnostic(`ground ${kept}; at ${p.toString()}, lowest y ${ticks.lowest().toFixed(2)}; ticks: ${ticks.lines.slice(0, 30).join(" | ")}`);
    assert.ok(ticks.lowest() > 64.5, `fell: lowest y ${ticks.lowest().toFixed(2)}`);
    assert.ok(Math.abs(p.y - 65) < 0.01 && p.z - 0.3 < CORNER.z + 1 && p.x + 0.3 > CORNER.x && p.x - 0.3 < CORNER.x + 1, `on the corner: ${p.toString()}`);
  });
}

// The walk of the run: from where the walk began (2144.5, 67, 1164.5) to the vantage it chose, with the
// fortress search's ways (no lava bridge, range 2). Whatever way the plugin takes from there, no fall,
// and when it has none on, not "ok".
test("the run's walk from the delta's edge to its vantage (2132, 65, 1184): no fall, and no 'ok' short of it", async (t) => {
  const kept = await setUp({ x: 2144.5, y: 67, z: 1164.5, yaw: 0 });
  const bot = arena.bot;
  await arena.cmd("give {bot} minecraft:diamond_pickaxe 1");
  await arena.cmd("give {bot} minecraft:cobblestone 64");
  await eventually(() => inventoryCount(bot, "cobblestone") === 64, "the kit", 10000);
  const ticks = watchTicks();
  const plans: string[] = [];
  const holds: string[] = [];
  const t0 = Date.now();
  const onPlan = (...a: unknown[]): void => {
    const r = a[0] as { status: string; path: Array<{ x: number; y: number; z: number }> };
    plans.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${r.status} ${r.path.slice(0, 6).map((n) => `${n.x},${n.y},${n.z}`).join(">")} at ${bot.entity.position.x.toFixed(2)},${bot.entity.position.y.toFixed(2)},${bot.entity.position.z.toFixed(2)}`);
  };
  const onEvent = (name: string) => (what: unknown): void => {
    plans.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${name} ${String(what)}`);
  };
  const onStaged = onEvent("staged");
  const onKept = onEvent("recentre_kept");
  const onHold = (what: string): void => {
    holds.push(what);
  };
  bot.on("path_update" as never, onPlan as never);
  bot.on("staged_walk" as never, onStaged as never);
  bot.on("recentre_kept" as never, onKept as never);
  bot.on("edge_hold" as never, onHold as never);
  const outcome = await goTo(arena.body.context(), { x: 2132, y: 65, z: 1184 }, { range: 2, timeoutMs: 30000, bridges: false, boat: false }).then(
    (r) => ({ ok: true, text: `ok ${JSON.stringify(r)}` }),
    (e: unknown) => ({ ok: false, text: `error ${e instanceof ActionError ? `${e.code}: ` : ""}${e instanceof Error ? e.message : String(e)}` })
  );
  await sleep(1000);
  ticks.stop();
  bot.removeListener("path_update" as never, onPlan as never);
  bot.removeListener("staged_walk" as never, onStaged as never);
  bot.removeListener("recentre_kept" as never, onKept as never);
  bot.removeListener("edge_hold" as never, onHold as never);
  const p = bot.entity.position;
  // The ticks up to the first one below the floor's top (y 64.9), or the last ones.
  const off = ticks.lines.findIndex((l) => Number(l.split(" ")[1]) < 64.9);
  const shown = off >= 0 ? ticks.lines.slice(Math.max(0, off - 40), off + 3) : ticks.lines.slice(-30);
  t.diagnostic(`plans: ${plans.join(" | ")}`);
  t.diagnostic(`edge holds: ${holds.join(" | ") || "none"}`);
  t.diagnostic(`ground ${kept}; ${outcome.text}; at ${p.toString()}, lowest y ${ticks.lowest().toFixed(2)}; ticks: ${shown.join(" | ")}`);
  assert.ok(ticks.lowest() > 60, `fell: lowest y ${ticks.lowest().toFixed(2)}; ${outcome.text}`);
  if (outcome.ok) assert.ok(Math.hypot(p.x - 2132.5, p.z - 1184.5) <= 3.5, `"ok" short of the vantage: ${p.toString()}`);
});

// The walk's report (6b): a walk that falls far must not say "ok". A bridge of cobblestone south off the
// corner over the void; the walk along it to its end; its blocks taken away under the bot on the way
// (a floor gone from under it); 33 down into the lava sea. Before 6b the goTo waited for the landing and
// returned as if the walk were done.
test("a walk that falls 33 into the lava sea on the way does not report ok (6b)", async (t) => {
  const kept = await setUp({ x: 2143.5, y: 65, z: 1165.5, yaw: 0 });
  const bot = arena.bot;
  await nether(`fill 2143 64 1166 2143 64 1172 minecraft:cobblestone`);
  await eventually(() => bot.blockAt(new Vec3(2143, 64, 1172))?.name === "cobblestone", "the bridge", 10000);
  const ticks = watchTicks();
  let pulled = false;
  const pull = (): void => {
    if (!pulled && bot.entity.position.z >= 1167.6) {
      pulled = true;
      void nether(`fill 2143 64 1166 2143 64 1172 minecraft:air`);
    }
  };
  bot.on("physicsTick", pull);
  const outcome = await goTo(arena.body.context(), { x: 2143, y: 65, z: 1172 }, { range: 0, timeoutMs: 20000, bridges: false, boat: false }).then(
    (r) => ({ code: "ok", text: `ok ${JSON.stringify(r)}` }),
    (e: unknown) => ({ code: e instanceof ActionError ? e.code : "throw", text: `error ${e instanceof Error ? e.message : String(e)}` })
  );
  bot.removeListener("physicsTick", pull);
  ticks.stop();
  const p = bot.entity.position;
  t.diagnostic(`ground ${kept}; pulled ${pulled}; ${outcome.text}; at ${p.toString()}, lowest y ${ticks.lowest().toFixed(2)}`);
  assert.ok(pulled && ticks.lowest() < 40, `the floor went from under the bot and it fell: lowest ${ticks.lowest().toFixed(2)}`);
  assert.notEqual(outcome.code, "ok", `a fall of 33 reported as ok: ${outcome.text}`);
  assert.match(outcome.text, /fell \d+/, outcome.text);
});

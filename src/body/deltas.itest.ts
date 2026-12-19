// A walk across a basalt delta (5k): k6's two failures were 900 s in basalt deltas, goTo after goTo
// "no path", "stuck" or out of time. A real delta of the shared seed (mcagent-eval), pinned: the
// one `locate biome minecraft:basalt_deltas` gives from (-3000, 3000) in the Nether, at (-2840,
// 2872). Its ground is kept as found: the first run on a server copies it 2000 blocks east (a
// lodestone under the copy marks it made), every run copies it back first, so the walk meets the
// same delta every time and what earlier walks dug or placed is gone. The bot crosses 58 blocks
// east with an iron pickaxe and cobblestone, as k6 gives, within a bound.
// Before the fix: on server 2, 42 of 58 and "no progress for 12 s" after 33 s (a tower's step
// jumping in place off its column); the one near the origin, on server 1, 47.7 of 58 in 60 s. A
// delta built by command (rough ground 0 to 5, pillars, lava pools) was crossed in 27 s even
// before the fix, and the one from (2000, -2000) in 36 s: deltas differ, this one shows the fault.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { goTo } from "./nav";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;

before(async () => {
  arena = await openArena("DeltaBot");
});

after(async () => {
  await arena?.cmd("execute in minecraft:the_nether run forceload remove all").catch(() => undefined);
  await arena?.close();
});

/** The delta's middle as located on the shared seed. */
const DELTA = { x: -2840, z: 2872 };
const WALK = 58;
/** What is kept: from 8 west of the middle to 70 east, 14 to each side, y 40 to 110. */
const KEPT = { x0: DELTA.x - 8, x1: DELTA.x + 70, y0: 40, y1: 110, z0: DELTA.z - 14, z1: DELTA.z + 14 };
const COPY_DX = 2000;
/** One clone is at most 32768 blocks: slices along x. */
const SLICE = 13;
/** The bound: before 5k's fix the same kind of walk on a delta made 48 blocks in 120 s. */
const BOUND_MS = 60000;

const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

async function cloneAll(fromDx: number, toDx: number): Promise<void> {
  for (let x = KEPT.x0; x <= KEPT.x1; x += SLICE) {
    const x1 = Math.min(KEPT.x1, x + SLICE - 1);
    const out = await nether(`clone ${x + fromDx} ${KEPT.y0} ${KEPT.z0} ${x1 + fromDx} ${KEPT.y1} ${KEPT.z1} ${x + toDx} ${KEPT.y0} ${KEPT.z0} replace force`);
    if (!/cloned|Successfully/i.test(out)) throw new Error(`clone answered "${out}"`);
  }
}

/** The delta as found: copied away on a server's first run, copied back on every run. */
async function keepDelta(): Promise<string> {
  await nether(`forceload add ${KEPT.x0} ${KEPT.z0} ${KEPT.x1} ${KEPT.z1}`);
  await nether(`forceload add ${KEPT.x0 + COPY_DX} ${KEPT.z0} ${KEPT.x1 + COPY_DX} ${KEPT.z1}`);
  await sleep(3000);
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

test("across a basalt delta (a real one, pinned): goTo makes 58 blocks east within the bound", async (t) => {
  const kept = await keepDelta();
  await arena.cmd("clear {bot}");
  await nether(`spreadplayers ${DELTA.x} ${DELTA.z} 0 2 under 100 false {bot}`);
  const bot = arena.bot;
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - DELTA.x) < 4 && bot.entity.onGround, "in the delta", 20000);
  await arena.cmd("effect give {bot} minecraft:fire_resistance 300 0 true");
  await arena.cmd("effect give {bot} minecraft:resistance 300 4 true");
  await arena.cmd("give {bot} minecraft:iron_pickaxe 1");
  await arena.cmd("give {bot} minecraft:cobblestone 64");
  await sleep(3000);
  const start = bot.entity.position.clone();
  const target = { x: Math.floor(start.x) + WALK, z: Math.floor(start.z) };
  const started = Date.now();
  let plans = 0;
  const last: string[] = [];
  const onUpdate = (...a: unknown[]): void => {
    plans++;
    const r = a[0] as { status: string; path: Array<{ x: number; y: number; z: number; toBreak?: unknown[]; toPlace?: unknown[] }> };
    const end = r.path[r.path.length - 1];
    const next = r.path
      .slice(0, 3)
      .map((n) => `${n.x},${n.y},${n.z}${n.toPlace?.length ? ` place ${(n.toPlace as Array<{ x: number; y: number; z: number }>).map((q) => `${q.x},${q.y},${q.z}`).join("/")}` : ""}${n.toBreak?.length ? ` dig ${(n.toBreak as Array<{ x: number; y: number; z: number }>).map((q) => `${q.x},${q.y},${q.z}`).join("/")}` : ""}`)
      .join(" > ");
    last.push(`${((Date.now() - started) / 1000).toFixed(1)} ${r.status} ${r.path.length}${end ? ` to ${end.x},${end.y},${end.z}` : ""} at ${bot.entity.position.toString()}: ${next}`);
    if (last.length > 12) last.shift();
  };
  bot.on("path_update" as never, onUpdate as never);
  let towerReplans = 0;
  bot.on("tower_replan" as never, (() => {
    towerReplans++;
  }) as never);
  const outcome = await goTo(arena.body.context(), target, { range: 2, timeoutMs: BOUND_MS }).then(
    (r) => `ok ${JSON.stringify(r)}`,
    (e: unknown) => `error ${e instanceof Error ? e.message : String(e)} ${JSON.stringify((e as { data?: unknown }).data ?? {})}`
  );
  bot.removeListener("path_update" as never, onUpdate as never);
  const seconds = (Date.now() - started) / 1000;
  const east = bot.entity.position.x - start.x;
  t.diagnostic(`last plans: ${last.join(" | ")}`);
  t.diagnostic(`delta ${kept}; from ${start.floored().toString()}; ${outcome}; ${seconds.toFixed(1)} s, ${east.toFixed(1)} of ${WALK} east, ${plans} plan updates, ${towerReplans} towers planned again`);
  assert.ok(new Vec3(bot.entity.position.x, 0, bot.entity.position.z).distanceTo(new Vec3(target.x, 0, target.z)) <= 3, `across within ${BOUND_MS / 1000} s: ${east.toFixed(1)} of ${WALK}; ${outcome}`);
});

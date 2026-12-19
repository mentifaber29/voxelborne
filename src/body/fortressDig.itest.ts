// Walking in a fortress (5q, the owner's item): "the bot always digs a lot of tunnels in fortresses
// although normal paths exist, and it does not finish them either: it digs a bit, stops, goes back,
// digs again". In the bisect fortress of 5j (testing/bisectFortress.ts, put back as generated before
// every walk), goTos as a run makes them: from the n3 starts above the fortress and beside it to the
// near and the far spawner, and from one spawner to the other. Per walk: the blocks dug by name (the
// fortress's own: nether bricks and their fences, stairs and slabs), the blocks placed, the time, how
// often the walk turned back (its distance to the goal up 5 or more from the least so far), and at
// the start the plans' costs: the way the bot's own movements plan, and the way with no digging at
// all (the corridors and bridges a player walks), each with what it digs.
// FORTRESS_DIG_WALKS (a comma list of the walks' names) runs some; all by default.
// Needs a running server (npm run server:up); servers in the pool by MC_SERVER.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { goals, type Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { goTo } from "./nav";
import { openArena, type Arena } from "./testing/arena";
import { KEPT, COPY_DX, keepFortress } from "./testing/bisectFortress";
import { eventually, sleep } from "./testing/helpers";
import { inventoryCount } from "./items";

let arena: Arena;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

before(async () => {
  arena = await openArena("FortDigBot");
});

after(async () => {
  await nether(`forceload remove ${KEPT.x0} ${KEPT.z0} ${KEPT.x1} ${KEPT.z1}`).catch(() => undefined);
  await nether(`forceload remove ${KEPT.x0 + COPY_DX} ${KEPT.z0} ${KEPT.x1 + COPY_DX} ${KEPT.z1}`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(2000);
  await arena?.close();
});

const FORTRESS = /^(nether_bricks|nether_brick_fence|nether_brick_stairs|nether_brick_slab|nether_brick_wall|cracked_nether_bricks|chiseled_nether_bricks)$/;
const NEAR = new Vec3(10703, 63, 14571);
const FAR = new Vec3(10765, 63, 14539);
/** n3's starts there (fortressWay.itest): above the fortress, and beside it at a walkway's height. */
const TOP = new Vec3(10721, 96, 14506);
const SIDE = new Vec3(10718, 72, 14549);
const WALKS: Array<[string, Vec3, Vec3]> = [
  ["side-near", SIDE, NEAR],
  ["side-far", SIDE, FAR],
  ["top-near", TOP, NEAR],
  ["top-far", TOP, FAR],
  ["near-far", NEAR, FAR]
];
const ONLY = process.env.FORTRESS_DIG_WALKS?.split(",");

type Node = { x: number; y: number; z: number; toBreak: Vec3[]; toPlace: unknown[] };
type Planner = { getPathFromTo: (movements: unknown, start: Vec3, goal: unknown, options: { timeout: number }) => Generator<{ result: { status: string; path: Node[]; cost: number; visitedNodes: number; time: number } }> };

/** A plan from where the bot stands, in the plugin's slices with the event loop let run between. */
async function planWith(movements: unknown, to: Vec3, ms: number): Promise<string> {
  const bot = arena.bot;
  const pf = bot.pathfinder as unknown as Planner;
  const gen = pf.getPathFromTo(movements, bot.entity.position, new goals.GoalNear(to.x, to.y, to.z, 4), { timeout: ms });
  let r = gen.next().value!.result;
  while (r.status === "partial") {
    await new Promise((resolve) => setImmediate(resolve));
    r = gen.next().value!.result;
  }
  const dug: Record<string, number> = {};
  for (const n of r.path) for (const b of n.toBreak) {
    const name = bot.blockAt(new Vec3(b.x, b.y, b.z))?.name ?? "?";
    dug[name] = (dug[name] ?? 0) + 1;
  }
  const placed = r.path.reduce((s: number, n: Node) => s + n.toPlace.length, 0);
  const fortress = Object.entries(dug).filter(([k]) => FORTRESS.test(k)).reduce((s, [, v]) => s + v, 0);
  return `${r.status} ${r.path.length} moves, cost ${Math.round(r.cost)}, ${r.visitedNodes} nodes, ${(r.time / 1000).toFixed(1)} s; digs ${fortress} of the fortress (${Object.entries(dug).map(([k, v]) => `${k} ${v}`).join(", ") || "none"}), places ${placed}`;
}

describe("walking in the bisect fortress (5q): what the walks dig", () => {
  const results: string[] = [];
  after(() => {
    for (const r of results) console.log(r);
  });
  for (const [name, from, to] of WALKS) {
    if (ONLY && !ONLY.includes(name)) continue;
    test(`${name}: the way to ${to} walked, what it digs and whether it turns back`, async () => {
      const bot = arena.bot;
      console.log(`the fortress ${await keepFortress(arena)}`);
      await nether(`kill @e[type=!minecraft:player,x=${KEPT.x0},y=${KEPT.y0},z=${KEPT.z0},dx=${KEPT.x1 - KEPT.x0},dy=${KEPT.y1 - KEPT.y0},dz=${KEPT.z1 - KEPT.z0}]`);
      await arena.cmd("gamemode survival {bot}");
      await arena.cmd("clear {bot}");
      await arena.cmd("effect give {bot} minecraft:fire_resistance 600 0 true");
      await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
      // The spawner's own cell is no place to stand: the start beside a spawner is the cell over it.
      const start = from.equals(NEAR) || from.equals(FAR) ? from.offset(0, 1, 0) : from;
      await nether(`tp {bot} ${start.x + 0.5} ${start.y} ${start.z + 0.5}`);
      await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.distanceTo(start.offset(0.5, 0, 0.5)) < 1.5, "at the start", 30000);
      await arena.cmd("give {bot} minecraft:iron_pickaxe 1");
      await arena.cmd("give {bot} minecraft:cobblestone 64");
      await eventually(() => inventoryCount(bot, "cobblestone") === 64, "the kit", 10000);
      await sleep(5000);
      // The plans from the start: the bot's own movements, and none that digs.
      const own = await planWith(bot.pathfinder.movements, to, 20000);
      const noDig = Object.assign(Object.create(Object.getPrototypeOf(bot.pathfinder.movements)), bot.pathfinder.movements) as Movements;
      noDig.canDig = false;
      const corridors = await planWith(noDig, to, 20000);
      // The walk, as a run's goTo there.
      const dug: Record<string, number> = {};
      const raw = bot as unknown as { dig: (...a: unknown[]) => Promise<void> };
      const dig = raw.dig;
      const refused: Record<string, number> = {};
      raw.dig = (...a: unknown[]) => {
        const target = a[0] as { name?: string } | undefined;
        return dig.apply(bot, a).then(
          (v) => {
            dug[target?.name ?? "?"] = (dug[target?.name ?? "?"] ?? 0) + 1;
            return v;
          },
          (error: unknown) => {
            const why = (error instanceof Error ? error.message : String(error)).replace(/-?\d+/g, "#").slice(0, 60);
            refused[why] = (refused[why] ?? 0) + 1;
            throw error;
          }
        );
      };
      const cobble = inventoryCount(bot, "cobblestone");
      let least = bot.entity.position.distanceTo(to);
      let turns = 0;
      let away = false;
      const watch = setInterval(() => {
        const d = bot.entity.position.distanceTo(to);
        if (d < least) {
          least = d;
          away = false;
        } else if (!away && d >= least + 5) {
          turns++;
          away = true;
        }
      }, 500);
      let plans = 0;
      const onPlan = (): void => {
        plans++;
      };
      bot.on("path_update" as never, onPlan as never);
      const t0 = Date.now();
      const outcome = await goTo(arena.body.context(), { x: to.x, y: to.y, z: to.z }, { range: 4, timeoutMs: 180000 }).then(
        () => "arrived",
        (e: unknown) => `error ${e instanceof Error ? e.message.slice(0, 160) : String(e)}`
      );
      const seconds = (Date.now() - t0) / 1000;
      clearInterval(watch);
      bot.removeListener("path_update" as never, onPlan as never);
      raw.dig = dig;
      const fortress = Object.entries(dug).filter(([k]) => FORTRESS.test(k)).reduce((s, [, v]) => s + v, 0);
      const left = bot.entity.position.distanceTo(to);
      const line = `DIG ${name}: ${outcome} in ${seconds.toFixed(1)} s, ${left.toFixed(1)} left; dug ${fortress} of the fortress (${Object.entries(dug).map(([k, v]) => `${k} ${v}`).join(", ") || "nothing"}); placed ${cobble - inventoryCount(bot, "cobblestone")}; digs refused ${Object.entries(refused).map(([k, v]) => `${v}x ${k}`).join(" / ") || "none"}; turned back ${turns} times; ${plans} plans | plan, own movements: ${own} | plan, no digging: ${corridors}`;
      results.push(line);
      console.log(line);
      assert.ok(left <= 6, `at the goal: ${left.toFixed(1)} off; ${outcome}`);
    });
  }
});

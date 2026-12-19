// Across water to a column (phase 4o2): the pathfinder's bridge of carried blocks against the swim
// at the surface, measured. An arena of a channel of water 8 deep between two shores of stone, W
// across (W from CROSSING_SERIES, default 10, 30, 60); from the same start on the west shore, each
// way as one goTo({x, z}) to the east shore: the seconds, the blocks laid, the least air, the harm.
// Not a server test (some minutes): run it on one server of the pool with
//   CROSSING_SERIES=10,30,60 npx tsx --test src/body/crossing.series.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { openArena, type Arena } from "./testing/arena";
import { sleep } from "./testing/helpers";

let arena: Arena;
const O = { x: 9600, y: 60, z: 8600 };
const HALF_W = 4;
const SHORE = 6;
const DEEP = 8;
const at = (dx: number, dy: number, dz: number): Vec3Like => ({ x: O.x + dx, y: O.y + dy, z: O.z + dz });

async function fill(lo: Vec3Like, hi: Vec3Like, block: string): Promise<void> {
  const out = await arena.cmd(`execute in minecraft:overworld run fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:${block}`);
  if (!/Successfully|No blocks/.test(out)) throw new Error(`fill: ${out}`);
}

/** The channel: stone floor at y 0, water 1 to DEEP, the shores stone to DEEP (their top at DEEP, stand at DEEP + 1). */
async function build(w: number): Promise<{ start: Vec3Like; goal: { x: number; z: number } }> {
  const long = 2 * SHORE + w;
  await arena.cmd(`execute in minecraft:overworld run forceload add ${O.x - 2} ${O.z - HALF_W - 2} ${O.x + 80} ${O.z + HALF_W + 2}`);
  await fill(at(-1, -1, -HALF_W - 1), at(80, DEEP + 6, HALF_W + 1), "barrier outline");
  await fill(at(0, 0, -HALF_W), at(79, 0, HALF_W), "stone");
  await fill(at(0, 1, -HALF_W), at(79, DEEP + 5, HALF_W), "air");
  await fill(at(0, 1, -HALF_W), at(SHORE - 1, DEEP, HALF_W), "stone");
  await fill(at(SHORE, 1, -HALF_W), at(SHORE + w - 1, DEEP, HALF_W), "water");
  await fill(at(SHORE + w, 1, -HALF_W), at(long - 1, DEEP, HALF_W), "stone");
  await arena.cmd(`execute in minecraft:overworld run kill @e[type=!minecraft:player,x=${O.x},y=${O.y},z=${O.z - HALF_W},dx=80,dy=${DEEP + 6},dz=${2 * HALF_W}]`);
  return { start: { x: O.x + SHORE - 2.5, y: O.y + DEEP + 1, z: O.z + 0.5 }, goal: { x: O.x + SHORE + w + 2 + 0.5, z: O.z + 0.5 } };
}

before(async () => {
  arena = await openArena("CrossBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.close();
});

const widths = (process.env.CROSSING_SERIES ?? "10,30,60").split(",").map(Number);
const ways = (process.env.CROSSING_WAYS ?? "bridge,swim").split(",");

for (const w of widths) {
  for (const way of ways) {
    test(`across a channel ${w} wide, 8 deep, to the far shore's column: ${way}`, async (t) => {
      const bot = arena.bot;
      await arena.reset();
      const { start, goal } = await build(w);
      for (const [item, n] of [["cobblestone", 64], ["iron_pickaxe", 1], ["cooked_beef", 16]] as const) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
      await arena.cmd(`execute in minecraft:overworld run tp {bot} ${start.x} ${start.y} ${start.z} -90 0`);
      const deadline = Date.now() + 15000;
      while (Date.now() < deadline && !(Math.abs(bot.entity.position.x - start.x) < 0.5 && bot.entity.onGround)) await sleep(100);
      await sleep(1000);
      const blocks = (): number => bot.inventory.items().filter((i) => i.name === "cobblestone").reduce((n, i) => n + i.count, 0);
      const before = blocks();
      const healthBefore = bot.health;
      let leastAir = 20;
      let leastHealth = bot.health;
      let watching = true;
      const watch = (async () => {
        while (watching) {
          leastAir = Math.min(leastAir, bot.oxygenLevel ?? 20);
          leastHealth = Math.min(leastHealth, bot.health);
          await sleep(200);
        }
      })();
      arena.body.reflexes.start();
      const options = way === "swim" ? `{ range: 1.5, underWater: "swim", timeoutMs: 180000 }` : `{ range: 1.5, timeoutMs: 180000 }`;
      const t0 = Date.now();
      const r = (await arena.body.runProgram(`return await mc.goTo(${JSON.stringify(goal)}, ${options});`, { timeoutMs: 200000 })) as unknown as { status: string; value?: unknown; error?: unknown };
      const ms = Date.now() - t0;
      watching = false;
      await watch;
      arena.body.reflexes.stop();
      const p = bot.entity.position;
      const line = {
        w,
        way,
        reached: Math.hypot(p.x - goal.x, p.z - goal.z) <= 2.5,
        seconds: Math.round(ms / 100) / 10,
        blocksLaid: before - blocks(),
        leastAir,
        healthLost: Math.round((healthBefore - leastHealth) * 10) / 10,
        result: `${r.status} ${JSON.stringify(r.value ?? r.error).slice(0, 200)}`
      };
      t.diagnostic(`CROSSING ${JSON.stringify(line)}`);
      assert.ok(line.result.length > 0);
    });
  }
}

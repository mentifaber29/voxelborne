// The diagonal step up through rock (5p, nav.ts digOverTheHeadFirst): the plugin's move digs one
// side's two blocks, the target's two and the block over the head last; the side's upper block is
// hidden behind the block over the head until then, the vanilla dig rule refuses it, and the plugin
// planned the same way again some 230 times a walk until the stuck watch ended it ("no progress for
// 12 s"), each refusal leaving a pair of diggingAborted/diggingCompleted listeners behind. The arena
// filled with netherrack, the bot in a pocket, a goal 4 up and 4 across diagonally in a pocket of
// its own, each of the four diagonals: through, no dig refused, no listener left.
// Needs a running server (npm run server:up); servers in the pool by MC_SERVER.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import type { Vec3 } from "vec3";
import { inventoryCount } from "./items";
import { goTo } from "./nav";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
before(async () => {
  arena = await openArena("DiagDigBot");
});
after(async () => {
  await arena?.close();
});

describe("a diagonal step up through rock digs the block over the head first (5p)", () => {
  for (const [dx, dz] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1]
  ] as const) {
    test(`4 up and 4 across toward ${dx},${dz}: through, no dig refused, no listener left`, async () => {
      await arena.reset();
      const o = arena.origin;
      const lo = { x: o.x + Math.min(0, 5 * dx) - 1, z: o.z + Math.min(0, 5 * dz) - 1 };
      const hi = { x: o.x + Math.max(0, 5 * dx) + 1, z: o.z + Math.max(0, 5 * dz) + 1 };
      await arena.cmd(`fill ${lo.x} ${o.y} ${lo.z} ${hi.x} ${o.y + 7} ${hi.z} minecraft:netherrack`);
      await arena.cmd(`fill ${o.x} ${o.y} ${o.z} ${o.x} ${o.y + 1} ${o.z} minecraft:air`);
      const goal = { x: o.x + 4 * dx, y: o.y + 4, z: o.z + 4 * dz };
      await arena.cmd(`fill ${goal.x} ${goal.y} ${goal.z} ${goal.x} ${goal.y + 1} ${goal.z} minecraft:air`);
      await arena.cmd("give {bot} minecraft:iron_pickaxe 1");
      await eventually(() => inventoryCount(arena.bot, "iron_pickaxe") === 1, "the pickaxe", 10000);
      await arena.cmd(`tp {bot} ${o.x + 0.5} ${o.y} ${o.z + 0.5}`);
      await sleep(1500);
      const bot = arena.bot;
      const listeners = (): number => bot.listenerCount("diggingAborted") + bot.listenerCount("diggingCompleted");
      const before = listeners();
      const refused: string[] = [];
      const raw = bot as unknown as { dig: (...a: unknown[]) => Promise<void> };
      const dig = raw.dig;
      raw.dig = (...a: unknown[]) =>
        dig.apply(bot, a).catch((error: unknown) => {
          const f = bot.entity.position.floored();
          const b = (a[0] as { position: Vec3 }).position;
          refused.push(`${error instanceof Error ? error.message.slice(0, 120) : String(error)} [the block at feet+(${b.x - f.x},${b.y - f.y},${b.z - f.z})]`);
          throw error;
        });
      const t0 = Date.now();
      try {
        await goTo(arena.body.context(), goal, { range: 0, timeoutMs: 40000 });
      } finally {
        raw.dig = dig;
      }
      const p = bot.entity.position;
      console.log(`DIAG ${dx},${dz}: through in ${((Date.now() - t0) / 1000).toFixed(1)} s at ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}; ${refused.length} digs refused${refused[0] ? ` (the first: ${refused[0]})` : ""}; dig listeners ${before} -> ${listeners()}`);
      assert.deepEqual(
        [Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)],
        [goal.x, goal.y, goal.z],
        "at the goal"
      );
      assert.equal(refused.length, 0, `${refused.length} digs refused: ${refused[0]}`);
      assert.ok(listeners() <= before, `dig listeners left behind: ${before} -> ${listeners()}`);
    });
  }
});

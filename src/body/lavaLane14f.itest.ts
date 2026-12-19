// Round 14f on the server (docs/phases/14f.md): a lane with lava over its floor, built past by the walk. The owner,
// 2026-11-29: "when a corridor is blocked with lava or the like, just build past it". z13q-s7's east-west crossing holds 12 to 16
// cells of lava at the feet's level on its west arm; the tour (fortressTour.ts) went past it along the crossing's walls, their
// netherrack dug. Here the lane alone: 3 wide between walls and under a roof of barrier (no way over or round, nothing to dig),
// its floor stone, 12 cells of lava sources across its whole width (their running edges 3 on each way once settled), the bot
// at its dry end, the goal at the other: the body's walk (goTo) as the tour's way across calls it. The round built a routine of
// its own for this first (lavaLane.ts: blocks into the lava a level under the walk, the lava bridge's sneak); this test showed
// the walk does the same by itself (both past in 22 s, no lava touched), and the routine went. Measured: there, blocks placed,
// samples in lava (every 100 ms), health lost, seconds.
// Run with: npx tsx tools/coordinator/lockrun.ts <n> "14f lava" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/lavaLane14f.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { goTo } from "./nav";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);

/** The lane's floor at y 100, along x from 0 to 24 at z -1 to 1; the lava at x 6 to 17. */
const C = { x: 8800, y: 100, z: 8600 };
const at = (dx: number, dy: number, dz: number): Vec3Like => ({ x: C.x + dx, y: C.y + dy, z: C.z + dz });
const LAVA = { from: 6, to: 17 };

before(async () => {
  arena = await openArena("Lava14f");
});

after(async () => {
  await h.run(`forceload remove ${C.x - 4} ${C.z - 6} ${C.x + 28} ${C.z + 6}`).catch(() => undefined);
  await arena?.close();
});

async function lane(): Promise<void> {
  await h.run(`forceload add ${C.x - 4} ${C.z - 6} ${C.x + 28} ${C.z + 6}`);
  await h.fill(at(-3, -2, -4), at(27, 6, 4), "barrier outline");
  await h.fill(at(-2, -1, -3), at(26, 5, 3), "air");
  await h.fill(at(-2, -1, -3), at(26, -1, 3), "stone");
  // Walls at z -2 and 2 and the ends closed, a roof at y 3 (barrier: nothing to climb onto or dig through).
  await h.fill(at(-2, 0, -2), at(26, 3, -2), "barrier");
  await h.fill(at(-2, 0, 2), at(26, 3, 2), "barrier");
  await h.fill(at(-2, 0, -1), at(-2, 3, 1), "barrier");
  await h.fill(at(26, 0, -1), at(26, 3, 1), "barrier");
  await h.fill(at(-1, 3, -1), at(25, 3, 1), "barrier");
  await h.fill(at(LAVA.from, 0, -1), at(LAVA.to, 0, 1), "lava");
  // The lava's running edges settle (3 cells each way, 30 ticks a cell in the overworld).
  await sleep(7000);
  await h.run(`kill @e[type=item,x=${C.x - 3},y=${C.y - 2},z=${C.z - 4},dx=31,dy=9,dz=9]`);
}

test("lava over a lane's floor (14f): the walk builds past it a level over it, no lava touched, on the floor beyond", { timeout: 180_000 }, async (t) => {
  await lane();
  const bot = arena.bot;
  await h.run("clear {bot}");
  await h.give("netherrack", 64);
  await h.run("effect give {bot} minecraft:instant_health 1 10 true");
  await h.run(`tp {bot} ${C.x + 0.5} ${C.y} ${C.z + 0.5}`);
  await eventually(() => Math.abs(bot.entity.position.x - (C.x + 0.5)) < 0.4 && bot.entity.onGround, "at the lane's dry end", 15000);
  await sleep(1000);
  const before = bot.health;
  const carried = (): number => bot.inventory.items().filter((i) => i.name === "netherrack").reduce((n, i) => n + i.count, 0);
  const blocks = carried();
  let inLava = 0;
  let watching = true;
  const watch = (async () => {
    while (watching) {
      const p = bot.entity.position;
      if ((bot.entity as unknown as { isInLava?: boolean }).isInLava || bot.blockAt(p.floored())?.name === "lava") inLava++;
      await sleep(100);
    }
  })();
  const t0 = Date.now();
  const r = await goTo(arena.body.context(), { x: C.x + 22.5, y: C.y, z: C.z + 0.5 }, { range: 1, timeoutMs: 60000 }).catch((e: unknown) => (e instanceof Error ? e : new Error(String(e))));
  watching = false;
  await watch;
  const said = `${r instanceof Error ? r.message.slice(0, 200) : "there"}; ${blocks - carried()} placed, in lava ${inLava}, lost ${Math.round((before - bot.health) * 10) / 10}, ${((Date.now() - t0) / 1000).toFixed(1)} s, at ${bot.entity.position.floored()}`;
  t.diagnostic(said);
  console.log(`LAVA14F: ${said}`);
  assert.equal(inLava, 0, said);
  assert.ok(!(r instanceof Error), said);
  assert.ok(bot.entity.position.x >= C.x + LAVA.to + 1, said);
});

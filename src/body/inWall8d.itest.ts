// Round 8d (z2a-s7, 140.0 min in the Nether): the eyes across two cells, the one beside them netherrack. A pearl set the
// bot down at x 962.0 against a wall; its eye box (the game's in-wall test: 0.8 of the width) lay across (961, 54, 991) and
// (962, 54, 991). free_head dug the first (the cell under the eye point) and said "the head is free" 13 times while the
// server's in_wall hurts took it from 15 to 0. Here: a pocket one cell wide walled with netherrack at the feet all round,
// netherrack over the head and in the next cell at the head, the bot set down at x .99 (the eye box across both head
// cells), an iron pickaxe carried, the reflexes on: the head freed, alive, little lost. (Netherrack at the head alone,
// the feet's cells open, is no test: the game puts the bot in the crawl, its eyes at 0.4, and it takes one hurt.)
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const C = { x: 8760, y: 100, z: 8460 };
const at = (dx: number, dy: number, dz: number): Vec3Like => ({ x: C.x + dx, y: C.y + dy, z: C.z + dz });

before(async () => {
  arena = await openArena("WallBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

for (const rep of [1, 2, 3]) {
  test(`8d rep ${rep}: z2a-s7's pocket, the eye box across two netherrack cells (x .99): the head freed, alive`, { timeout: 90000 }, async (t) => {
    await arena.reset();
    await h.run(`forceload add ${C.x - 6} ${C.z - 6} ${C.x + 6} ${C.z + 6}`);
    await h.fill(at(-5, 0, -5), at(5, 0, 5), "stone");
    await h.fill(at(-5, 1, -5), at(5, 5, 5), "air");
    // z2a-s7's place: a pocket one cell wide walled at the feet all round (no room to step out, no pose fits: the game
    // keeps the bot standing), netherrack over its head (961, 54) and in the next cell at the feet and the head (962).
    // 8e: in a mass of it (no side free, so the client's push out has nowhere to go: the dig is tested).
    await h.fill(at(-3, 1, -3), at(3, 3, 3), "netherrack");
    await h.fill(at(0, 1, 0), at(0, 1, 0), "air");
    await h.give("iron_pickaxe");
    const bot = arena.bot;
    await h.run(`tp {bot} ${C.x + 0.99} ${C.y + 1} ${C.z + 0.4}`);
    await eventually(() => Math.abs(bot.entity.position.x - (C.x + 0.99)) < 0.05 && Math.abs(bot.entity.position.z - (C.z + 0.4)) < 0.05, "set down at x .99", 10000);
    const cursor = arena.body.events.cursor();
    const start = bot.health;
    let lowest = bot.health;
    let hurts = 0;
    const onHurt = (e: { id: number }): void => {
      if (e.id === bot.entity.id) hurts += 1;
    };
    bot.on("entityHurt", onHurt as never);
    arena.body.reflexes.start();
    const t0 = Date.now();
    while (Date.now() - t0 < 15000) {
      lowest = Math.min(lowest, bot.health);
      await sleep(100);
    }
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.removeListener("entityHurt", onHurt as never);
    const lines = arena.body.events.since(cursor).filter((e) => e.type === "reflex").map((e) => `${(e as { name?: string }).name}: ${e.detail}`);
    const block = bot.blockAt(bot.entity.position.offset(0, 0, 0).floored().offset(0, 1, 0));
    t.diagnostic(`health ${start} -> lowest ${lowest}, ${hurts} hurts, now at (${bot.entity.position.x.toFixed(2)}, ${bot.entity.position.y.toFixed(2)}, ${bot.entity.position.z.toFixed(2)}), the head's cell ${block?.name}; ${lines.join(" | ")}`);
    assert.ok(bot.health > 0, "alive");
    assert.ok(lines.some((l) => /^free_head: /.test(l)), `free_head: ${lines.join(" | ")}`);
    assert.ok(start - lowest <= 6, `lost ${start - lowest}`);
  });
}

// Round 8e (the owner, 2026-11-23: a pearl thrown anywhere as a player throws it; out of a wall it lands in). Two cases,
// the reflexes on, 3 reps each:
//  - "pearl": a real throw (mc.useItem) at a netherrack wall 2 blocks east, at the eyes' height, open ground behind the
//    bot: the pearl sets the bot down at the wall's face, partly in it, and the push out (pushOut.ts, as the game's client
//    pushes its player out of a wall) takes it out; alive, no more than the pearl's 5 and a hurt or two.
//  - "beside": set down at x .99 into the wall's first column (the eye box across it), room to the west: pushed out,
//    nothing dug.
// PEARL8E (a comma list of pearl, beside; default both).
import assert from "node:assert/strict";
import { Vec3 } from "vec3";
import { after, before, test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { airHurtsOf } from "./airHurts";

let arena: Arena;
const h = arenaHelpers(() => arena);
const C = { x: 8790, y: 100, z: 8490 };
const at = (dx: number, dy: number, dz: number): Vec3Like => ({ x: C.x + dx, y: C.y + dy, z: C.z + dz });
const ONLY = (process.env.PEARL8E ?? "pearl,beside").split(",").map((s) => s.trim());

before(async () => {
  arena = await openArena("PearlBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function field(): Promise<void> {
  await arena.reset();
  await h.run(`forceload add ${C.x - 8} ${C.z - 8} ${C.x + 8} ${C.z + 8}`);
  await h.fill(at(-6, 0, -6), at(6, 0, 6), "stone");
  await h.fill(at(-6, 1, -6), at(6, 6, 6), "air");
  // The wall: netherrack from x 2 east, 5 high, across the field.
  await h.fill(at(2, 1, -6), at(6, 5, 6), "netherrack");
}

async function watchFor(ms: number): Promise<{ lowest: number; hurts: string[]; lines: string[]; pushed: number }> {
  const bot = arena.bot;
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  let lowest = bot.health;
  let pushed = 0;
  const emitter = bot as unknown as { on(e: string, f: () => void): void; removeListener(e: string, f: () => void): void };
  const onPushed = (): void => {
    pushed += 1;
  };
  emitter.on("pushed_out", onPushed);
  while (Date.now() - t0 < ms) {
    lowest = Math.min(lowest, bot.health);
    await sleep(100);
  }
  emitter.removeListener("pushed_out", onPushed);
  const hurts = airHurtsOf(bot).filter((a) => a.t >= t0).map((a) => a.kind);
  const lines = arena.body.events.since(cursor).filter((e) => e.type === "reflex").map((e) => `${(e as { name?: string }).name}: ${e.detail}`);
  return { lowest, hurts, lines, pushed };
}

for (const rep of [1, 2, 3]) {
  test(`8e pearl rep ${rep}: a pearl thrown at a wall 2 off: set down at its face, out of it, alive`, { skip: !ONLY.includes("pearl"), timeout: 90000 }, async (t) => {
    await field();
    await h.give("ender_pearl", 1);
    await h.give("iron_pickaxe");
    const bot = arena.bot;
    await h.run(`tp {bot} ${C.x + 0.5} ${C.y + 1} ${C.z + 0.5} -90 0`);
    await eventually(() => Math.abs(bot.entity.position.x - (C.x + 0.5)) < 0.1 && bot.entity.onGround, "on the field", 10000);
    arena.body.reflexes.start();
    const watching = watchFor(12000);
    const out = await arena.body.runProgram(`return await mc.useItem('ender_pearl', { toward: { x: ${C.x + 2}, y: ${C.y + 2.6}, z: ${C.z + 0.5} } });`, { timeoutMs: 20000 });
    const w = await watching;
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const p = bot.entity.position;
    t.diagnostic(`program ${out.status}; now at (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}), health ${bot.health}, lowest ${w.lowest}; hurts ${w.hurts.join(",")}; pushed out ${w.pushed}; ${w.lines.join(" | ")}`);
    assert.ok(bot.health > 0, "alive");
    assert.ok(p.x <= C.x + 2 - 0.3 + 0.01, `out of the wall (x ${p.x.toFixed(2)}, its face at ${C.x + 2})`);
    assert.ok(w.hurts.filter((x) => /in_wall/.test(x)).length <= 2, `in-wall hurts: ${w.hurts.join(",")}`);
    assert.ok(w.lowest >= 13, `lowest ${w.lowest}`);
  });
}

for (const rep of [1, 2, 3]) {
  test(`8e beside rep ${rep}: set down 0.3 into the wall (x .99 before its face at 1), room behind: pushed out, nothing dug`, { skip: !ONLY.includes("beside"), timeout: 90000 }, async (t) => {
    await field();
    // the wall's face one nearer: x 1
    await h.fill(at(1, 1, -6), at(1, 5, 6), "netherrack");
    await h.give("iron_pickaxe");
    const bot = arena.bot;
    arena.body.reflexes.start();
    await h.run(`tp {bot} ${C.x + 0.99} ${C.y + 1} ${C.z + 0.5}`);
    const w = await watchFor(8000);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const p = bot.entity.position;
    const wall = bot.blockAt(arena.bot.entity.position.offset(0, 0, 0).floored().offset(0, 0, 0));
    t.diagnostic(`now at (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}), health ${bot.health}, lowest ${w.lowest}; hurts ${w.hurts.join(",")}; pushed out ${w.pushed}; feet's cell ${wall?.name}; ${w.lines.join(" | ")}`);
    assert.ok(bot.health > 0, "alive");
    assert.ok(p.x <= C.x + 0.7 + 0.01, `out of the wall (x ${p.x.toFixed(2)})`);
    assert.ok(!w.lines.some((l) => /dug/.test(l)), `nothing dug: ${w.lines.join(" | ")}`);
    // The wall's first column (x 1) at the feet and the head, wherever the push left the bot.
    for (const dy of [1, 2]) assert.equal(bot.blockAt(new Vec3(C.x + 1, C.y + dy, C.z))?.name, "netherrack", `the wall still there at y +${dy}`);
  });
}

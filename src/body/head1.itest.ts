// Round head1 (docs/phases/head1.md): tobycm1's 11 deaths of free_head, measured with the knob off (the line, dig1 as committed)
// and on. Since dig1's watch (digWatch.ts) a dig's look had to meet its block by mineflayer's raycast, which leaves its start cell
// out: with the eyes inside sand, gravel or ice free_head's dig was given up on its first tick, "the look could not follow it
// (0 degrees in a tick)", every quarter second until the death. aim.ts headDigKnobs.on: the eyes inside the block a dig is at meet
// it, as the game's ray does. The drills, in a stone mass hung in the sky (no room beside the head, so no step out):
// - sand (run 46, 67.7 min): the bot at the foot of a one-wide shaft, a sandstone cap over the head and sand over that; the
//   model's mc.mine of the cap; the sand comes down onto the bot.
// - gravel (run 18-r2, 20.0 min): the same with a stone cap and gravel, the model's program "mc.mine the cap, then mc.pillar(30)".
// - ice (run 48, 13.1 min): the bot on the bottom of water two deep at (.7, .7) of its cell, as the run's hurts have it, the
//   water's top frozen over it (a fill of ice): the eyes in the ice.
// A rep ends at its time, or once the health is under RESCUE_AT (the line: the cells cleared and the bot healed by command, so
// no rep dies and the next starts as the first did). HEAD1_REPS (default 2) reps a drill and arm; HEAD1_DRILLS a comma list
// (all by default); HEAD1_ARMS "line,fix" (both by default).
import assert from "node:assert/strict";
import { after, before, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { headDigKnobs } from "./aim";
import { DROWN_TYPE_ID, IN_WALL_TYPE_ID } from "./airHurts";
import { digWatchReport } from "./digWatch";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

const REPS = Number(process.env.HEAD1_REPS ?? 2);
const DRILLS = (process.env.HEAD1_DRILLS ?? "").split(",").filter(Boolean);
const ARMS = (process.env.HEAD1_ARMS ?? "line,fix").split(",").filter(Boolean) as Array<"line" | "fix">;
const want = (name: string): boolean => DRILLS.length === 0 || DRILLS.includes(name);
const RESCUE_AT = 8;

let arena: Arena;
const h = arenaHelpers(() => arena);
const C = { x: 8840, y: 100, z: 8540 };
const at = (dx: number, dy: number, dz: number): Vec3Like => ({ x: C.x + dx, y: C.y + dy, z: C.z + dz });

before(async () => {
  arena = await openArena("HeadBot1");
  await arena.cmd("difficulty easy");
  await h.run(`forceload add ${C.x - 8} ${C.z - 8} ${C.x + 8} ${C.z + 8}`);
});

after(async () => {
  headDigKnobs.on = true;
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await h.fill(at(-4, -1, -4), at(4, 10, 4), "air").catch(() => undefined);
  await arena?.close();
});

/** Everything over the floor cleared, the floor (y 0) laid: the bot standing there stays (a cleared floor dropped it 30 blocks). */
async function clear(): Promise<void> {
  await h.fill(at(-4, 0, -4), at(4, 0, 4), "stone");
  await h.fill(at(-4, 1, -4), at(4, 10, 4), "air");
}

async function heal(): Promise<void> {
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => arena.bot.health >= 19, "the bot healed", 5000);
}

async function kit(items: Array<[string, number]>): Promise<void> {
  await arena.cmd("clear {bot}");
  await eventually(() => arena.bot.inventory.items().length === 0, "empty inventory");
  for (const [item, n] of items) await h.give(item, n);
}

interface Rep {
  alive: boolean;
  lowest: number;
  wallHurts: number;
  drownHurts: number;
  /** Seconds to the rescue, or null when none was needed. */
  rescuedAt: number | null;
  /** Digs dig1's watch gave up in the rep. */
  lost: number;
  headCell: string;
  lines: string[];
  program: string;
}

/** The reflexes on, `program` run (if any), `ms` long or until the health is under RESCUE_AT. */
async function watch(ms: number, headCell: Vec3Like, program?: string): Promise<Rep> {
  const bot = arena.bot;
  let lowest = bot.health;
  let wallHurts = 0;
  let drownHurts = 0;
  let died = false;
  let rescuedAt: number | null = null;
  const onDeath = (): void => {
    died = true;
  };
  const onDamage = (packet: { entityId: number; sourceTypeId: number }): void => {
    if (!bot.entity || packet.entityId !== bot.entity.id) return;
    if (packet.sourceTypeId === IN_WALL_TYPE_ID) wallHurts++;
    if (packet.sourceTypeId === DROWN_TYPE_ID) drownHurts++;
  };
  bot.once("death", onDeath);
  bot._client.on("damage_event", onDamage);
  const lostBefore = digWatchReport(bot).lost;
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  let outcome = "no program";
  try {
    arena.body.reflexes.start();
    const run = program
      ? arena.body.runProgram(program, { timeoutMs: ms }).then(
          (r) => {
            outcome = `${r.status}${r.error ? `: ${JSON.stringify(r.error).slice(0, 300)}` : ""}`;
          },
          (e: unknown) => {
            outcome = `threw: ${String(e)}`;
          }
        )
      : Promise.resolve();
    while (Date.now() - t0 < ms && !died) {
      lowest = Math.min(lowest, bot.health);
      if (bot.health < RESCUE_AT) {
        rescuedAt = (Date.now() - t0) / 1000;
        break;
      }
      await sleep(100);
    }
    arena.body.interrupt("the drill's time is up");
    await Promise.race([run, sleep(8000)]);
  } finally {
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
    bot.removeListener("death", onDeath);
    bot._client.removeListener("damage_event", onDamage);
  }
  const head = arena.bot.blockAt(new Vec3(headCell.x, headCell.y, headCell.z))?.name ?? "?";
  if (rescuedAt !== null) {
    await clear();
    await heal();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  return { alive: !died, lowest: Math.round(lowest * 10) / 10, wallHurts, drownHurts, rescuedAt, lost: digWatchReport(bot).lost - lostBefore, headCell: head, lines, program: outcome };
}

function line(t: TestContext, arm: string, rep: number, r: Rep): void {
  const firstLines = [...new Set(r.lines.map((l) => l.slice(0, 260)))].slice(0, 4);
  t.diagnostic(`${arm} rep ${rep + 1}: ${r.alive ? "alive" : "DEAD"}, lowest ${r.lowest}, ${r.wallHurts} in-wall and ${r.drownHurts} drowning hurts, ${r.rescuedAt === null ? "no rescue" : `rescued at ${r.rescuedAt.toFixed(1)} s`}, ${r.lost} digs given up by the watch, the head's cell ${r.headCell}; program ${r.program}; ${r.lines.length} reflex lines: ${firstLines.join(" | ") || "none"}`);
}

/** The bot set at the foot of a one-wide shaft in a stone mass, `cap` over the head and `fall` (n of them) over that. */
async function shaft(cap: string, fall: string, n: number): Promise<void> {
  // The bot set on the floor first (its client then has the chunk the checks below read), the mass built round it.
  await clear();
  await arena.cmd(`tp {bot} ${C.x + 0.5} ${C.y + 1} ${C.z + 0.5}`);
  await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(C.x + 0.5, C.y + 1, C.z + 0.5)) < 0.05 && arena.bot.entity.onGround, "the bot at the shaft's foot", 10000);
  const top = 4 + n;
  await h.fill(at(-3, 1, -3), at(-1, top, 3), "stone");
  await h.fill(at(1, 1, -3), at(3, top, 3), "stone");
  await h.fill(at(0, 1, -3), at(0, top, -1), "stone");
  await h.fill(at(0, 1, 1), at(0, top, 3), "stone");
  await h.setBlock(at(0, 3, 0), cap);
  await h.fill(at(0, 4, 0), at(0, 3 + n, 0), fall);
  await h.setBlock(at(0, top, 0), "stone");
  await sleep(500);
}

const results: Record<string, Record<string, Rep[]>> = {};

async function drill(t: TestContext, name: string, setup: () => Promise<void>, ms: number, headCell: Vec3Like, program?: string): Promise<void> {
  for (const arm of ARMS) {
    headDigKnobs.on = arm === "fix";
    for (let rep = 0; rep < REPS; rep++) {
      await heal();
      await setup();
      const r = await watch(ms, headCell, program);
      line(t, arm, rep, r);
      ((results[name] ??= {})[arm] ??= []).push(r);
    }
  }
  headDigKnobs.on = true;
  for (const r of results[name]?.fix ?? []) {
    assert.ok(r.alive && r.rescuedAt === null, `the fix: alive with no rescue: ${r.lines.slice(0, 3).join(" | ")}`);
    assert.equal(r.lost, 0, "no dig given up by the watch");
    assert.ok(r.lowest >= 12, `the fix lost little: lowest ${r.lowest}`);
  }
}

test("head1 sand (tobycm1 run 46): the cap mined from under it, the sand down onto the head: freed", { skip: !want("sand"), timeout: 20 * 60 * 1000 }, async (t) => {
  await drill(t, "sand", async () => {
    await kit([["stone_pickaxe", 1], ["cobblestone", 32]]);
    await shaft("sandstone", "sand", 3);
  }, 20000, at(0, 2, 0), `const r = await mc.mine(${JSON.stringify(at(0, 3, 0))});\nreturn r;`);
});

test("head1 gravel (tobycm1 run 18-r2): the stone cap mined, then mc.pillar(30), the gravel down onto the head: freed", { skip: !want("gravel"), timeout: 20 * 60 * 1000 }, async (t) => {
  await drill(t, "gravel", async () => {
    await kit([["stone_pickaxe", 1], ["cobblestone", 40]]);
    await shaft("stone", "gravel", 3);
  }, 20000, at(0, 2, 0), `await mc.mine(${JSON.stringify(at(0, 3, 0))});\nconst a = await mc.pillar(30);\nreturn a;`);
});

test("head1 ice (tobycm1 run 48): on the bottom of water two deep, its top frozen with the eyes in it: freed", { skip: !want("ice"), timeout: 20 * 60 * 1000 }, async (t) => {
  await drill(t, "ice", async () => {
    await kit([["stone_pickaxe", 1], ["cobblestone", 16]]);
    await clear();
    // A basin 5 by 5 in stone, water two deep (y 1 and 2), the air over it; the bot on its bottom at (.7, .7) of the middle cell.
    await arena.cmd(`tp {bot} ${C.x + 0.7} ${C.y + 1} ${C.z + 0.7}`);
    await eventually(() => Math.hypot(arena.bot.entity.position.x - (C.x + 0.7), arena.bot.entity.position.z - (C.z + 0.7)) < 0.1 && arena.bot.entity.onGround, "the bot on the floor", 10000);
    await h.fill(at(-3, 1, -3), at(-3, 2, 3), "stone");
    await h.fill(at(3, 1, -3), at(3, 2, 3), "stone");
    await h.fill(at(-2, 1, -3), at(2, 2, -3), "stone");
    await h.fill(at(-2, 1, 3), at(2, 2, 3), "stone");
    await h.fill(at(-2, 1, -2), at(2, 2, 2), "water");
    await arena.cmd(`tp {bot} ${C.x + 0.7} ${C.y + 1} ${C.z + 0.7}`);
    await eventually(() => Math.hypot(arena.bot.entity.position.x - (C.x + 0.7), arena.bot.entity.position.z - (C.z + 0.7)) < 0.1 && arena.bot.entity.position.y < C.y + 1.2, "the bot on the bottom", 10000);
    await h.fill(at(-2, 2, -2), at(2, 2, 2), "ice replace minecraft:water");
    await eventually(() => h.nameAt(at(0, 2, 0)) === "ice", "the ice over the head", 4000);
  }, 35000, at(0, 2, 0));
});

// Round mode9 (docs/phases/mode9.md): the ring's first wool after the walk to the first stand, with no warden. mode8's
// second wave lost two bots at cities A and D to a first wool the server refused: the body had walked from the shrieker to
// its stand, the walk ended at the stand's middle at a walking pace, the body coasted 0.26 and 0.28 on along the walk's
// line into the cell the wool was for, and the check of it (sandTrap.ts clearOf) had looked before the coast.
// Each case is the build's own two steps (sandTrap.ts forTests: toCell to the stand at a sprint, as the first stand is
// walked to, then setWool into the cell), on the arena's stone floor, the bot in survival mode with wool, no reflexes:
//  - "a": city A's ground as the trace has it: the body on a half block in its cell (the shrieker it called the warden on;
//    here a slab, which shrieks at nothing), 0.32 east and 0.63 south of the cell's corner, the stand 4 east and 1 south of
//    that cell on the floor, the wool's cell 1 east of the stand.
//  - "d": city D's: the body on the half block at 0.50 and 0.25, the stand 1 east and 2 north, the wool's cell 1 north of
//    the stand.
//  - "aFloor", "dFloor": the same with the body on the floor, no half block.
// Each case REPS times with bury.settle off (the line) and on, in turns. One MEASURE line a try: the wool set or its error,
// where the walk ended, where the body stood at the end, the trap's lines; the test asserts nothing of the line and that
// every try with the knob on set its wool.
// A loaded thread, as a real run's is (the trace at A: event-loop stalls up to 69 ms in the half minute of the build): with
// LOAD set, a timer holds the thread for LOAD ms every LOAD_EVERY ms through the try, its first hold later from rep to
// rep, so the stalls fall on other moments of the walk and the click.
// Env: MODE9CASES (a comma list, default a,d), REPS (default 4), LOAD (ms, default 0), LOAD_EVERY (ms, default 200).
// Run: npm run test:file -- src/body/sandTrapMode9.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { Mutex, type ActionContext } from "./context";
import { bury, forTests, trapLog } from "./sandTrap";
import type { Cell } from "./sandTrapPlan";
import { openArena, type Arena } from "./testing/arena";
import { sleep } from "./testing/helpers";

const CASES = (process.env.MODE9CASES ?? "a,d").split(",").map((c) => c.trim());
const REPS = Number(process.env.REPS ?? 4);
const LOAD = Number(process.env.LOAD ?? 0);
const LOAD_EVERY = Number(process.env.LOAD_EVERY ?? 200);

/** Holds the thread `ms` every `every` ms from `first` ms on, until stopped. */
function loadThread(ms: number, every: number, first: number): () => void {
  if (ms <= 0) return () => undefined;
  let timer: NodeJS.Timeout | null = null;
  const hold = (): void => {
    const until = Date.now() + ms;
    while (Date.now() < until) {
      // busy: the thread is held, as a long observation holds it
    }
  };
  const start = setTimeout(() => {
    hold();
    timer = setInterval(hold, every);
  }, first);
  return () => {
    clearTimeout(start);
    if (timer) clearInterval(timer);
  };
}
let arena: Arena;

before(async () => {
  arena = await openArena("Mode9TrapBot");
});
after(async () => {
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.close();
});

/** A case: where the body starts in its cell, and the stand and the wool's cell from that cell. */
interface Case {
  start: { fx: number; fz: number };
  /** The body starts on a half block, the shrieker's height. */
  half: boolean;
  stand: [number, number];
  wool: [number, number];
}
const GROUND: Record<string, Case> = {
  a: { start: { fx: 0.32, fz: 0.63 }, half: true, stand: [4, 1], wool: [5, 1] },
  d: { start: { fx: 0.5, fz: 0.25 }, half: true, stand: [1, -2], wool: [1, -3] },
  aFloor: { start: { fx: 0.32, fz: 0.63 }, half: false, stand: [4, 1], wool: [5, 1] },
  dFloor: { start: { fx: 0.5, fz: 0.25 }, half: false, stand: [1, -2], wool: [1, -3] }
};

const r2 = (n: number): number => Math.round(n * 100) / 100;

async function oneTry(name: string, ground: Case, settle: boolean, rep: number): Promise<boolean> {
  const { bot } = arena;
  await arena.reset();
  await arena.cmd("gamemode survival {bot}");
  await arena.cmd("give {bot} minecraft:white_wool 16");
  const o = arena.origin;
  if (ground.half) await arena.cmd(`execute in minecraft:overworld run setblock ${o.x} ${o.y} ${o.z} minecraft:cobbled_deepslate_slab[type=bottom]`);
  await arena.cmd(`execute in minecraft:overworld run tp {bot} ${o.x + ground.start.fx} ${o.y + (ground.half ? 0.5 : 0)} ${o.z + ground.start.fz}`);
  await sleep(1500);
  const stand: Cell = { x: o.x + ground.stand[0], y: o.y, z: o.z + ground.stand[1] };
  const cell: Cell = { x: o.x + ground.wool[0], y: o.y, z: o.z + ground.wool[1] };
  const ac = new AbortController();
  const ctx: ActionContext = { bot, signal: ac.signal, hand: new Mutex(), activity: { fighting: false } };
  const lines: string[] = [];
  trapLog.on = (line) => void lines.push(line.slice(0, 160));
  const was = bury.settle;
  bury.settle = settle;
  const t0 = Date.now();
  let reached = false;
  let walked: number[] = [];
  let error: string | null = null;
  let deepest = 0;
  const watch = setInterval(() => {
    const p = bot.entity.position;
    const into = Math.min(p.x + 0.3 - cell.x, cell.x + 1 - (p.x - 0.3), p.z + 0.3 - cell.z, cell.z + 1 - (p.z - 0.3));
    deepest = Math.max(deepest, into);
  }, 10);
  const unload = loadThread(LOAD, LOAD_EVERY, (rep * 37) % LOAD_EVERY);
  try {
    reached = await forTests.toCell(ctx, stand, 4000, true);
    walked = [r2(bot.entity.position.x - stand.x), r2(bot.entity.position.z - stand.z)];
    await forTests.setWool(ctx, "white_wool", cell);
  } catch (e) {
    error = e instanceof Error ? e.message.slice(0, 200) : String(e);
  } finally {
    unload();
    clearInterval(watch);
    bury.settle = was;
    trapLog.on = null;
  }
  const set = bot.blockAt(new Vec3(cell.x, cell.y, cell.z))?.name === "white_wool";
  console.log(
    `MEASURE mode9 ${name} ${JSON.stringify({
      settle,
      rep,
      load: LOAD,
      gameMode: bot.game.gameMode,
      reached,
      walkEnded: walked,
      restedAt: [r2(bot.entity.position.x - stand.x), r2(bot.entity.position.z - stand.z)],
      deepestInto: r2(deepest),
      set,
      error,
      ms: Date.now() - t0,
      lines
    })}`
  );
  return set;
}

for (const name of CASES) {
  const ground = GROUND[name];
  test(`mode9 ${name}: the first stand walked to at a sprint along the line into the wool's cell, then the wool`, { skip: !ground }, async () => {
    const withKnob: boolean[] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      await oneTry(name, ground, false, rep);
      withKnob.push(await oneTry(name, ground, true, rep));
    }
    assert.ok(withKnob.every(Boolean), `with bury.settle every wool set: ${JSON.stringify(withKnob)}`);
  });
}

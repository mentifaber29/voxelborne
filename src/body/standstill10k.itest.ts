// Server tests of round 10k: the standstill watch (standstill.ts). A program that stands (a loop of walks refused in a
// bedrock pocket, z10a-s5's findSpawner shape; a program that hangs between calls) runs to its own limit on the line
// (no watch) and is cut at about 30 s with the watch; the waits a call declares are not cut (mc.wait 60 s, a smelt of
// 6 raw iron at its furnace, the cooking wait at its station), and the cooking wait with its station out of sight
// (z10a-s5's gatherFood, 346 s by a furnace it could not get to) is.
// Run with: npx tsx tools/coordinator/lockrun.ts 3 "10k standstill" -- npx tsx --test --test-concurrency=1 src/body/standstill10k.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { cookLoad, cookingWait, forgetCooking } from "./cook";
import { inventoryCount } from "./items";
import { StandstillWatch, forgetStandstills, type StandstillReport } from "./standstill";
import { callsInFlight } from "./calls";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
let difficulty = "easy";

before(async () => {
  arena = await openArena("StandstillBot");
  difficulty = /is (\w+)/.exec(await arena.cmd("difficulty"))?.[1]?.toLowerCase() ?? "easy";
  // Nothing comes to the bot: the stands measured are the program's own.
  await arena.cmd("difficulty peaceful");
});

after(async () => {
  await arena?.cmd(`difficulty ${difficulty}`).catch(() => undefined);
  arena?.body.reflexes.start();
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  forgetStandstills(arena.bot);
  forgetCooking(arena.bot);
  await arena.reset();
});

/** The bot sealed in a 1x2 pocket of bedrock (no way out in vanilla: no dig, no build). */
async function bedrockPocket(): Promise<void> {
  await h.fill(arena.at(-1, -1, -1), arena.at(1, 2, 1), "bedrock");
  await h.fill(arena.at(0, 0, 0), arena.at(0, 1, 0), "air");
  await eventually(() => h.nameAt(arena.at(1, 0, 0)) === "bedrock" && h.nameAt(arena.at(0, 2, 0)) === "bedrock", "the pocket seen");
  await sleep(500);
}

/** A program's loop of walks, each refused (z10a-s5 at 92 to 94 min: findSpawner's walks, each "unreachable"). */
const REFUSED_WALKS = (to: { x: number; y: number; z: number }): string => `let n=0;
for(;;){ n++; try { await mc.goTo(${JSON.stringify(to)}, {range:1, timeoutMs:15000}); } catch(e) { if(n<=2) log(n, e.code, String(e.message).slice(0,140)); } }`;

test("a loop of refused walks: the line stands to the program's limit, the watch cuts it at 30 s and says it again", { timeout: 240000 }, async (t) => {
  await bedrockPocket();
  const to = arena.at(9, 0, 0);
  const start = arena.bot.entity.position.clone();
  const line = await arena.body.runProgram(REFUSED_WALKS(to), { timeoutMs: 75000, standstill: false });
  t.diagnostic(`line: ${line.status} after ${(line.durationMs / 1000).toFixed(1)} s, moved ${arena.bot.entity.position.distanceTo(start).toFixed(1)}; ${line.logs.join(" | ").slice(0, 300)}`);
  assert.equal(line.status, "timeout", "the line: the program stands to its own limit");
  assert.ok(line.durationMs >= 74000);
  assert.equal(line.standstill, undefined);

  const fix = await arena.body.runProgram(REFUSED_WALKS(to), { timeoutMs: 75000, standstill: true });
  t.diagnostic(`fix: ${fix.status} after ${(fix.durationMs / 1000).toFixed(1)} s: ${fix.error?.message}`);
  assert.equal(fix.status, "interrupted");
  assert.ok(fix.standstill, "cut by the watch");
  assert.ok(fix.durationMs >= 30000 && fix.durationMs <= 38000, `cut at ${fix.durationMs} ms`);
  assert.match(fix.error?.message ?? "", /^the program was interrupted: standstill: the bot stood still 30 s \(moved 0\.\d blocks\) at \(-?\d+, \d+, -?\d+\) in the overworld in /);
  assert.match(fix.standstill.lastLine?.text ?? "", /^mc\.goTo failed: /);
  assert.equal(fix.standstill.again, undefined);
  // The model runs it again at once (the loop's wake): the second cut at the place says so.
  const again = await arena.body.runProgram(REFUSED_WALKS(to), { timeoutMs: 75000, standstill: true });
  t.diagnostic(`again: ${again.status} after ${(again.durationMs / 1000).toFixed(1)} s: ${again.error?.message}`);
  assert.ok(again.standstill?.again, "a repeat");
  assert.equal(again.standstill.again.times, 1);
  assert.match(again.error?.message ?? "", /stopped so at this place once before, \d+ min ago, with the same call/);
});

test("a program that hangs between calls is cut at 30 s (no mc call in flight)", { timeout: 120000 }, async (t) => {
  const r = await arena.body.runProgram("log('waiting for nothing'); await new Promise(() => {});", { timeoutMs: 90000, standstill: true });
  t.diagnostic(`${r.status} after ${(r.durationMs / 1000).toFixed(1)} s: ${r.error?.message}`);
  assert.equal(r.status, "interrupted");
  assert.deepEqual(r.standstill?.calls, []);
  assert.match(r.error?.message ?? "", /in no mc call \(between calls\)/);
  assert.ok(r.durationMs <= 38000, `cut at ${r.durationMs} ms`);
});

test("mc.wait of 60 s is never cut", { timeout: 120000 }, async (t) => {
  const r = await arena.body.runProgram("await mc.wait(60000); return 'waited';", { timeoutMs: 90000, standstill: true });
  t.diagnostic(`${r.status} after ${(r.durationMs / 1000).toFixed(1)} s`);
  assert.equal(r.status, "ok");
  assert.equal(r.value, "waited");
  assert.equal(r.standstill, undefined);
  assert.ok(r.durationMs >= 60000);
});

test("a smelt of 6 raw iron (about 60 s at its furnace) is never cut", { timeout: 180000 }, async (t) => {
  for (const [item, n] of [["furnace", 1], ["coal", 2], ["raw_iron", 6], ["stone_pickaxe", 1]] as const) await h.give(item, n);
  const r = await arena.body.runProgram("return await mc.smelt('raw_iron', 6);", { timeoutMs: 150000, standstill: true });
  t.diagnostic(`${r.status} after ${(r.durationMs / 1000).toFixed(1)} s: ${JSON.stringify(r.value ?? r.error)}`);
  assert.equal(r.status, "ok", JSON.stringify(r.error));
  assert.equal(r.standstill, undefined);
  assert.ok(r.durationMs >= 55000, "the furnace's time stood through");
  assert.equal(inventoryCount(arena.bot, "iron_ingot"), 6);
});

test("the cooking wait at its station is a wait; with its station out of sight it is cut (z10a-s5's gatherFood)", { timeout: 240000 }, async (t) => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  try {
    for (const [item, n] of [["furnace", 1], ["coal", 3], ["beef", 6], ["stone_pickaxe", 1]] as const) await h.give(item, n);
    const watched = async (ms: number): Promise<{ cut: StandstillReport | null; works: Map<string, number>; seconds: number }> => {
      const controller = new AbortController();
      const ctx = arena.body.context(controller.signal);
      let cut: StandstillReport | null = null;
      const watch = new StandstillWatch(arena.bot, {
        calls: () => callsInFlight(arena.bot),
        reflexBusy: () => false,
        onCut: (report) => {
          cut = report;
          controller.abort("standstill");
        }
      }).start();
      const works = new Map<string, number>();
      const tally = setInterval(() => {
        const w = watch.lastWork ?? "none";
        works.set(w, (works.get(w) ?? 0) + 1);
      }, 1000);
      const t0 = Date.now();
      try {
        await cookingWait(ctx, ms).catch((error: unknown) => {
          if (!controller.signal.aborted) throw error;
        });
      } finally {
        clearInterval(tally);
        watch.stop();
      }
      return { cut, works, seconds: (Date.now() - t0) / 1000 };
    };
    // At its station: 6 beef cooked (some 60 s) with the bot standing by it; no cut.
    const atHand = await watched(80000);
    t.diagnostic(`at hand: ${atHand.seconds.toFixed(1)} s, cut ${JSON.stringify(atHand.cut)}, works ${JSON.stringify([...atHand.works])}, cooked_beef ${inventoryCount(arena.bot, "cooked_beef")}`);
    assert.equal(atHand.cut, null, "no cut while it cooks at hand");
    assert.ok((atHand.works.get("a wait: cooking at its station") ?? 0) >= 20, "the cooking at hand was the wait that held it");
    assert.ok(inventoryCount(arena.bot, "cooked_beef") >= 5, "the beef cooked");

    // Out of sight: a new load set going, then the bot behind a wall 4 blocks off, the wait on there.
    await h.give("beef", 6);
    const controller = new AbortController();
    const started = cookingWait(arena.body.context(controller.signal), 60000).catch(() => undefined);
    await eventually(() => cookLoad(arena.bot) !== null, "a load under way", 30000);
    controller.abort("moved off");
    await started;
    const load = cookLoad(arena.bot);
    assert.ok(load, "the load in the station");
    const away = new Vec3(load.at.x + 4, arena.origin.y, load.at.z);
    await h.fill({ x: load.at.x + 2, y: arena.origin.y, z: load.at.z - 2 }, { x: load.at.x + 2, y: arena.origin.y + 3, z: load.at.z + 2 }, "stone");
    await arena.cmd(`execute in minecraft:overworld run tp {bot} ${away.x + 0.5} ${away.y} ${away.z + 0.5}`);
    await eventually(() => arena.bot.entity.position.distanceTo(away.offset(0.5, 0, 0.5)) < 0.5 && arena.bot.entity.onGround, "behind the wall");
    await sleep(500);
    const outOfSight = await watched(60000);
    t.diagnostic(`out of sight: ${outOfSight.seconds.toFixed(1)} s, cut ${JSON.stringify(outOfSight.cut)}, works ${JSON.stringify([...outOfSight.works])}`);
    assert.ok(outOfSight.cut, "cut: the station out of sight is no wait");
    assert.ok(outOfSight.seconds >= 29 && outOfSight.seconds <= 36, `cut at ${outOfSight.seconds} s`);
  } finally {
    forgetCooking(arena.bot);
    arena.body.reflexes.start();
  }
});

test("mc.attack at a big magma cube up on a pillar, in sight, out of reach (z10e-s3): the line stands to the call's limit, the watch cuts it at 30 s", { timeout: 300000 }, async (t) => {
  // The cube needs a difficulty above peaceful; the reflexes stand back (their fight_cubes held z10e's bot 20 s before).
  await arena.cmd("difficulty easy");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  const o = arena.origin;
  const cube = async (): Promise<void> => {
    await h.run(`kill @e[type=minecraft:magma_cube,x=${o.x - 12},y=${o.y - 2},z=${o.z - 12},dx=24,dy=16,dz=24]`);
    await h.run(`summon minecraft:magma_cube ${o.x + 3.5} ${o.y + 5} ${o.z + 0.5} {Size:3,NoAI:1b,PersistenceRequired:1b}`);
    await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "magma_cube"), "the cube seen", 10000);
    await sleep(1000);
  };
  try {
    await h.give("iron_sword", 1);
    // The pillar the cube sits on, 5 up and 3 off, of glass: in sight, out of reach (z10e: the cube 4 up on the fortress's
    // ledge, in sight, out of reach; the bot has no blocks to build to it).
    await h.fill(arena.at(3, 0, 0), arena.at(3, 4, 0), "glass");
    await cube();
    const program = "return await mc.attack({name:'magma_cube', maxDistance:16}, {timeoutMs:60000});";
    const line = await arena.body.runProgram(program, { timeoutMs: 120000, standstill: false });
    t.diagnostic(`line: ${line.status} after ${(line.durationMs / 1000).toFixed(1)} s: ${line.error?.message ?? JSON.stringify(line.value)}`);
    assert.ok(line.durationMs >= 55000, "the line: the call stands to its own limit");
    assert.equal(line.standstill, undefined);
    await cube();
    const fix = await arena.body.runProgram(program, { timeoutMs: 120000, standstill: true });
    t.diagnostic(`fix: ${fix.status} after ${(fix.durationMs / 1000).toFixed(1)} s: ${fix.error?.message}`);
    assert.ok(fix.standstill, "cut by the watch");
    assert.deepEqual(fix.standstill.calls, ["attack"]);
    assert.ok(fix.durationMs >= 30000 && fix.durationMs <= 38000, `cut at ${fix.durationMs} ms`);
  } finally {
    await h.run(`kill @e[type=minecraft:magma_cube,x=${o.x - 12},y=${o.y - 2},z=${o.z - 12},dx=24,dy=16,dz=24]`).catch(() => undefined);
    await arena.cmd("difficulty peaceful");
    arena.body.reflexes.start();
  }
});

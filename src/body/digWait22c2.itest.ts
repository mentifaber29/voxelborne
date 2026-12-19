// Round 22c2 on the server (docs/phases/22c2.md; standstill.ts digWait, digSpans.ts, the patched bot.dig in vanilla.ts): a
// long dig is a wait to the standstill watch. z22c dug its arrival portal's obsidian with an iron pickaxe (41.7 s a block as
// the game reckons it, no drop) and the watch cut 14 programs at 30 s, each before its block broke (10 mc.mine, 4
// mc.digDown). Here on the sky arena (difficulty peaceful: nothing comes, the stands are the program's own; the reflexes off)
// with an iron pickaxe, each program run as Body.runProgram runs the brain's, with the standstill watch on.
// DIGWAIT22C2_ARMS, a comma list (default "line,fix"): line sets digWaitKnobs.on false (no dig is a wait), fix true; the arms
// alternate within each rep. DIGWAIT22C2_REPS: reps of each case (default 3). DIGWAIT22C2_CASE, a comma list (default all):
//   frame    z22c's program (186.7 min): mc.mine of an obsidian block beside the bot, { allowNoDrop: true }. The line: cut at
//            30 s, the block standing; the fix: the block broken at about 42 s, no cut.
//   stair    z22c's mc.digDown (179.97 min) into obsidian: one step east down, the step's cell obsidian in the floor. As frame.
//   aborted  a stuck dig: the program mines the block again whenever its dig fails, and the test stops the dig every 10 s
//            (bot.stopDigging, as a stop from outside the dig), so it never breaks. Both arms cut: the line at 30 s, the fix
//            one dig's time (41.7 s and the margin) later, about 75 s.
//   back     a dig that never breaks for good: each time the block breaks for the client it is set back by command, and the
//            program digs it again. Both arms cut: the line at 30 s, the fix after the first break and the second dig's
//            margin, about 75 s.
// Run (one job at a time, behind the gate): npm run test:file -- --keep src/body/digWait22c2.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import type { ProgramResult } from "./body";
import { digSpansOf } from "./digSpans";
import { digWaitKnobs, forgetStandstills } from "./standstill";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

const CASES = (process.env.DIGWAIT22C2_CASE ?? "frame,stair,aborted,back").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.DIGWAIT22C2_ARMS ?? "line,fix").split(",").map((s) => s.trim().toLowerCase()).filter((a) => a === "line" || a === "fix");
const REPS = Number(process.env.DIGWAIT22C2_REPS ?? 3);
const TAG = "digwait22c2";

let arena: Arena;
const h = arenaHelpers(() => arena);
let difficulty = "easy";
const knobBefore = digWaitKnobs.on;

before(async () => {
  arena = await openArena("DigWaitBot");
  difficulty = /is (\w+)/.exec(await arena.cmd("difficulty"))?.[1]?.toLowerCase() ?? "easy";
  await arena.cmd("difficulty peaceful");
});

after(async () => {
  digWaitKnobs.on = knobBefore;
  await arena?.cmd(`difficulty ${difficulty}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const fmt = (p: Vec3Like): string => `{x:${p.x},y:${p.y},z:${p.z}}`;

/** The arena afresh, the iron pickaxe in hand's reach, `block` obsidian (the client sees it). */
async function setUp(block: Vec3Like): Promise<void> {
  forgetStandstills(arena.bot);
  await arena.reset();
  await h.give("iron_pickaxe", 1);
  await h.setBlock(block, "obsidian");
  await eventually(() => arena.bot.entity.onGround, "on the ground");
  await sleep(500);
}

interface Rep {
  arm: string;
  status: string;
  seconds: number;
  cut: boolean;
  cutSeconds?: number;
  block: string | undefined;
  digs: number;
  digMs: number[];
  words: string;
}

async function runArm(arm: string, block: Vec3Like, code: string, timeoutMs: number, beside?: () => () => void): Promise<Rep> {
  digWaitKnobs.on = arm === "fix";
  const t0 = Date.now();
  const stop = beside?.();
  let r: ProgramResult;
  try {
    r = await arena.body.runProgram(code, { timeoutMs, standstill: true });
  } finally {
    stop?.();
  }
  await sleep(500);
  const digs = digSpansOf(arena.bot).filter((s) => s.start >= t0);
  const rep: Rep = {
    arm,
    status: r.status,
    seconds: Math.round(r.durationMs / 100) / 10,
    cut: Boolean(r.standstill),
    ...(r.standstill ? { cutSeconds: r.standstill.seconds } : {}),
    block: h.nameAt(block),
    digs: digs.length,
    digMs: [...new Set(digs.map((s) => s.expectedMs))],
    words: (r.error?.message ?? JSON.stringify(r.value) ?? "").slice(0, 260) + (r.logs.length > 0 ? ` | logs: ${r.logs.join(" | ").slice(0, 200)}` : "")
  };
  console.log(`${TAG} ${JSON.stringify(rep)}`);
  return rep;
}

const reps: Record<string, Rep[]> = {};
const note = (kase: string, rep: Rep): void => {
  (reps[kase] ??= []).push(rep);
};

test("22c2 frame: mc.mine of obsidian with an iron pickaxe (41.7 s): the line cut at 30 s, the fix's block broken with no cut", { skip: !CASES.includes("frame"), timeout: REPS * ARMS.length * 120_000 + 60_000 }, async (t) => {
  const block = arena.at(1, 0, 0);
  const code = `const r = await mc.mine(${fmt(block)}, { allowNoDrop: true }); return { mined: r.mined, at: mc.observe().position };`;
  for (let i = 0; i < REPS; i++) {
    for (const arm of ARMS) {
      await setUp(block);
      const rep = await runArm(arm, block, code, 120_000);
      t.diagnostic(`rep ${i + 1} ${arm}: ${rep.status} after ${rep.seconds} s, block ${rep.block}, digs ${rep.digs} (${rep.digMs.join(", ")} ms): ${rep.words}`);
      note("frame", rep);
      assert.ok(rep.digMs.includes(41_700), `the dig's game time noted: ${rep.digMs}`);
      if (arm === "line") {
        assert.equal(rep.status, "interrupted");
        assert.ok(rep.cut, "cut by the watch");
        assert.ok(rep.seconds >= 30 && rep.seconds <= 33, `cut at ${rep.seconds} s`);
        assert.equal(rep.block, "obsidian", "the block stands");
      } else {
        assert.equal(rep.status, "ok", rep.words);
        assert.equal(rep.cut, false);
        assert.ok(rep.seconds >= 41 && rep.seconds <= 50, `broke at ${rep.seconds} s`);
        assert.notEqual(rep.block, "obsidian", "the block broken");
      }
    }
  }
});

test("22c2 stair: mc.digDown into obsidian (one step east down): the line cut at 30 s, the fix's step dug with no cut", { skip: !CASES.includes("stair"), timeout: REPS * ARMS.length * 120_000 + 60_000 }, async (t) => {
  const block = arena.at(1, -1, 0);
  const code = `const r = await mc.digDown(${arena.origin.y - 1}, { direction: "east", maxSteps: 1 }); return { dug: r.dug, steps: r.steps, reached: r.reached, stopped: r.stoppedBecause ?? null };`;
  for (let i = 0; i < REPS; i++) {
    for (const arm of ARMS) {
      await setUp(block);
      const rep = await runArm(arm, block, code, 120_000);
      t.diagnostic(`rep ${i + 1} ${arm}: ${rep.status} after ${rep.seconds} s, block ${rep.block}, digs ${rep.digs} (${rep.digMs.join(", ")} ms): ${rep.words}`);
      note("stair", rep);
      assert.ok(rep.digMs.includes(41_700), `the dig's game time noted: ${rep.digMs}`);
      if (arm === "line") {
        assert.ok(rep.cut, "cut by the watch");
        assert.ok(rep.seconds >= 30 && rep.seconds <= 33, `cut at ${rep.seconds} s`);
        assert.equal(rep.block, "obsidian", "the step's block stands");
      } else {
        assert.equal(rep.status, "ok", rep.words);
        assert.equal(rep.cut, false);
        assert.notEqual(rep.block, "obsidian", "the step dug");
      }
    }
  }
});

/** The program of the stuck cases: the block mined again whenever its dig fails or it is back; never returns by itself. */
const AGAIN = (block: Vec3Like): string => `let n = 0;
for (;;) {
  n++;
  const b = mc.blockAt(${fmt(block)});
  if (!b || b.name !== "obsidian") { await mc.wait(250); continue; }
  try { await mc.mine(${fmt(block)}, { allowNoDrop: true }); if (n <= 3) log(n, "mined"); } catch (e) { if (n <= 3) log(n, e.code, String(e.message).slice(0, 90)); }
}`;

test("22c2 aborted: a dig stopped every 10 s and begun again on the same block is cut on both arms, the fix one dig's time later", { skip: !CASES.includes("aborted"), timeout: REPS * ARMS.length * 150_000 + 60_000 }, async (t) => {
  const block = arena.at(1, 0, 0);
  for (let i = 0; i < REPS; i++) {
    for (const arm of ARMS) {
      await setUp(block);
      let stops = 0;
      const rep = await runArm(arm, block, AGAIN(block), 150_000, () => {
        const timer = setInterval(() => {
          stops++;
          try {
            arena.bot.stopDigging();
          } catch {
            // nothing being dug
          }
        }, 10_000);
        return () => clearInterval(timer);
      });
      t.diagnostic(`rep ${i + 1} ${arm}: ${rep.status} after ${rep.seconds} s, ${stops} stops, block ${rep.block}, digs ${rep.digs}: ${rep.words}`);
      note("aborted", rep);
      assert.ok(rep.cut, "cut by the watch");
      assert.equal(rep.block, "obsidian", "never broken");
      if (arm === "line") assert.ok(rep.seconds >= 30 && rep.seconds <= 34, `cut at ${rep.seconds} s`);
      else assert.ok(rep.seconds >= 70 && rep.seconds <= 82, `cut at ${rep.seconds} s`);
    }
  }
});

test("22c2 back: a block that breaks for the client and is set back each time is cut on both arms", { skip: !CASES.includes("back"), timeout: REPS * ARMS.length * 150_000 + 60_000 }, async (t) => {
  const block = arena.at(1, 0, 0);
  for (let i = 0; i < REPS; i++) {
    for (const arm of ARMS) {
      await setUp(block);
      let backs = 0;
      const rep = await runArm(arm, block, AGAIN(block), 150_000, () => {
        // Set back through air (a setblock onto the server's own obsidian, its delayed destroy still going, would change
        // nothing and send nothing: the client kept its air). Looked at twice a second, the client's air at the cell 0.4 s on.
        let airSince: number | null = null;
        let busy = false;
        const timer = setInterval(() => {
          if (h.nameAt(block) === "obsidian") {
            airSince = null;
            return;
          }
          airSince ??= Date.now();
          if (busy || Date.now() - airSince < 400) return;
          busy = true;
          backs++;
          void h
            .run(`setblock ${block.x} ${block.y} ${block.z} minecraft:air`)
            .then(() => h.run(`setblock ${block.x} ${block.y} ${block.z} minecraft:obsidian`))
            .catch(() => undefined)
            .finally(() => {
              busy = false;
              airSince = null;
            });
        }, 200);
        return () => clearInterval(timer);
      });
      t.diagnostic(`rep ${i + 1} ${arm}: ${rep.status} after ${rep.seconds} s, ${backs} set back, digs ${rep.digs}: ${rep.words}`);
      note("back", rep);
      assert.ok(rep.cut, "cut by the watch");
      if (arm === "line") assert.ok(rep.seconds >= 30 && rep.seconds <= 34, `cut at ${rep.seconds} s`);
      else {
        assert.ok(backs >= 1, "broken once for the client at least");
        assert.ok(rep.seconds >= 70 && rep.seconds <= 82, `cut at ${rep.seconds} s`);
      }
    }
  }
});

test("22c2 the summary", { timeout: 10_000 }, (t) => {
  for (const [kase, list] of Object.entries(reps)) {
    for (const arm of ARMS) {
      const of = list.filter((r) => r.arm === arm);
      if (of.length === 0) continue;
      const line = `${kase} ${arm}: ${of.length} reps; ${of.filter((r) => r.cut).length} cut; ${of.filter((r) => r.status === "ok").length} ok; seconds ${of.map((r) => r.seconds).join(", ")}; block after ${of.map((r) => r.block).join(", ")}`;
      console.log(`${TAG} SUMMARY ${line}`);
      t.diagnostic(line);
    }
  }
});

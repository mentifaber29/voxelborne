// Round 20g2 (docs/phases/20g2.md) on the server: the junk reflex's plain blocks kept in the End run before and after the
// stronghold is known, the owner's word of 2026-12-04 on 20g's question 10 ("only from the stronghold on"). 19k2
// (round 20g) kept the End's gate's 192 from the End run's start; now 128 until the stronghold is known (junk.ts keepBlocksOf,
// junkEndKnobs.stronghold; bowLock.ts noteStrongholdOn), then 192. The arms (JUNK20G2_ARMS, default "line,fix"):
// junkEndKnobs.stronghold false (the line: 192 from the start) or true. The cases (JUNK20G2, default "before,after"):
//   before  the End run, no stronghold known;
//   after   the stronghold's point preset (14x's presetStrongholdPoint, as the lines had crossed) and mc.findStronghold called
//           once with its program stopped at once: its first round marks the stronghold known (the search's own path).
// The sky arena, the End run on, the reflexes on, no program running: 300 cobblestone in 5 stacks and 30 wooden swords (1 free
// slot): the junk reflex (junk_out, between programs) throws the spoil out; the cobblestone carried 3 s after its end is the
// count kept. JUNK20G2_REPS (3) reps a case and arm; one JUNK20G2 line a rep.
// Needs a running server (MC_SERVER, under lockrun):
//   npx tsx tools/coordinator/lockrun.ts 1 "20g2 junk" --limit 30 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/junkStronghold20g2.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { setEndRun, strongholdOnFor } from "./bowLock";
import { Mutex } from "./context";
import { END_RUN_KEEP_BLOCKS, KEEP_BLOCKS, forgetJunk, junkEndKnobs, junkKeepKnobs } from "./junk";
import { findStronghold, forgetStronghold, presetStrongholdPoint } from "./strongholdSearch";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

// room1b (junk.ts junkKeepKnobs): this file pins the junk reflex's 128 plain blocks outside the End's gate, so room1b's 192 is at
// its line here; room1.test.ts measures it.
junkKeepKnobs.room1b = false;

const CASES = (process.env.JUNK20G2 ?? "before,after").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.JUNK20G2_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.JUNK20G2_REPS ?? 3);

let arena: Arena;
const say = (data: Record<string, unknown>): void => console.log(`JUNK20G2 ${JSON.stringify(data)}`);
const count = (name: string): number => arena.bot.inventory.items().filter((i) => i.name === name).reduce((n, i) => n + i.count, 0);

before(async () => {
  arena = await openArena("Junk20g2Bot");
  await arena.cmd("difficulty easy");
  setEndRun(arena.bot, true);
});

after(async () => {
  junkEndKnobs.stronghold = true;
  arena?.body.reflexes.stop();
  if (arena) {
    setEndRun(arena.bot, false);
    forgetStronghold(arena.bot);
    forgetJunk(arena.bot);
  }
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

for (const name of CASES) {
  for (const arm of ARMS) {
    test(`20g2 junk ${name}: the plain blocks kept in the End run, ${arm} (${REPS} reps)`, { timeout: REPS * 90_000 }, async () => {
      const bot = arena.bot;
      junkEndKnobs.stronghold = arm === "fix";
      for (let rep = 1; rep <= REPS; rep++) {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        forgetJunk(bot);
        forgetStronghold(bot);
        await arena.reset();
        if (name === "after") {
          presetStrongholdPoint(bot, { x: arena.origin.x + 400, z: arena.origin.z + 400 }, "the lines");
          // The search's first round marks the stronghold known; the program stopped at once.
          await findStronghold({ bot, signal: AbortSignal.abort(), hand: new Mutex(), activity: { fighting: false } }).catch(() => undefined);
        }
        const known = strongholdOnFor(bot);
        for (let left = 300; left > 0; left -= 64) await arena.cmd(`give {bot} minecraft:cobblestone ${Math.min(64, left)}`);
        for (let i = 0; i < 30; i++) await arena.cmd("give {bot} minecraft:wooden_sword 1");
        await eventually(() => count("cobblestone") === 300 && count("wooden_sword") === 30, "the kit", 10000);
        const ends: string[] = [];
        const onEnd = (d: { name: string; outcome: string }): void => {
          if (d.name === "junk_out") ends.push(d.outcome);
        };
        bot.on("reaction_end" as never, onEnd as never);
        const t0 = Date.now();
        arena.body.reflexes.start();
        try {
          await eventually(() => ends.length > 0, "the junk thrown out", 40000);
          await sleep(3000);
        } finally {
          bot.removeListener("reaction_end" as never, onEnd as never);
          arena.body.reflexes.stop();
          await arena.body.reflexes.settled();
        }
        const kept = count("cobblestone");
        say({ case: name, arm, rep, known, kept, seconds: Math.round((Date.now() - t0) / 100) / 10, junk: ends.map((e) => e.slice(0, 160)) });
        const want = arm === "line" || name === "after" ? END_RUN_KEEP_BLOCKS : KEEP_BLOCKS;
        assert.equal(kept, want, `${name} ${arm}: ${kept} kept, ${want} wanted`);
      }
    });
  }
}

// Round star1 (docs/phases/star1.md): a walk past a corner against a current gets on. A way one wide through rock, its steps
// diagonal, a source at its end: the water runs toward the bot. On the line (CURRENT1=off, or STAR1_LINE=1 for both arms) the
// bot stands in the first corner and hops for as long as the walk is given: 6 of 8 walks of 15 s on 2026-12-29.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { goals } from "mineflayer-pathfinder";
import { currentKnobs } from "./currentCorner";
import { runGoal } from "./nav";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const { fill, run, give, nameAt } = arenaHelpers(() => arena);
before(async () => {
  arena = await openArena("Star1Corner");
});
after(async () => {
  currentKnobs.corner = true;
  arena?.body.reflexes.stop();
  await arena?.close();
});

type C = [number, number];
/** The cells of each way after the bot's own, the source in the last. */
const WAYS: Record<string, C[]> = {
  "the corner north": [[0, -1], [-1, -1], [-1, -2], [-2, -2], [-2, -3], [-3, -3]],
  "the corner west": [[-1, 0], [-1, -1], [-2, -1], [-2, -2], [-3, -2], [-3, -3]],
  "one corner, then straight": [[0, -1], [-1, -1], [-1, -2], [-1, -3], [-1, -4]],
  "eight steps": [[-1, 0], [-1, -1], [-2, -1], [-2, -2], [-3, -2], [-3, -3], [-4, -3], [-4, -4]]
};

/** Walks the way against its water; the ms it took, or the walk's error. */
async function walk(way: C[], high: number): Promise<{ ms: number; error: string }> {
  const { bot, body, at } = arena;
  await arena.reset();
  await fill(at(-7, -1, -7), at(3, 7, 3), "stone");
  const end = way[way.length - 1]!;
  for (const [x, z] of way) await fill(at(x, 0, z), at(x, high - 1, z), "air");
  // Room over the bot's own cell and the last: a body in water hops there, as in the blasted room of the run.
  await fill(at(0, 0, 0), at(0, 3, 0), "air");
  await fill(at(end[0], 0, end[1]), at(end[0], 4, end[1]), "air");
  await run(`setblock ${at(end[0], 0, end[1]).x} ${at(0, 0, 0).y} ${at(end[0], 0, end[1]).z} minecraft:water`);
  if (way.length <= 7) await eventually(() => nameAt(at(0, 0, 0)) === "water", "the water at the bot's cell", 10_000);
  else await sleep(4000);
  const o = at(0, 0, 0);
  await run(`tp {bot} ${o.x + 0.5} ${o.y} ${o.z + 0.5}`);
  await give("diamond_pickaxe");
  await give("dirt", 7);
  await sleep(300);
  assert.equal(bot.game.gameMode, "survival");
  const e = at(end[0], 0, end[1]);
  const t0 = Date.now();
  let error = "";
  await runGoal(body.context(), new goals.GoalNear(e.x, e.y, e.z, 1), 15_000, "walk").catch((x: Error) => void (error = x.message.slice(0, 120)));
  return { ms: Date.now() - t0, error };
}

for (const [name, way] of Object.entries(WAYS)) {
  for (const high of [2, 3]) {
    if (process.env.STAR1_LINE === "1") {
      test(`star1 line: ${name}, ${high} high`, async () => {
        currentKnobs.corner = false;
        console.log(`MEASURE star1 off ${name} ${high} ${JSON.stringify(await walk(way, high))}`);
      });
    }
    test(`star1: ${name}, ${high} high, against the current`, async () => {
      currentKnobs.corner = true;
      const r = await walk(way, high);
      console.log(`MEASURE star1 on ${name} ${high} ${JSON.stringify(r)}`);
      assert.equal(r.error, "");
    });
  }
}

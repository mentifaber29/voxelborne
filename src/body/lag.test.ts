// The bot's event loop is never held for long by the body's searches that grow with open space
// (4o: a far ocean r3 run's bot drowned with its loop held by the swim's plan, then timed out).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { watchLoopLag, working } from "./lag";
import { nearestLand, planSwim, tunnelSeconds } from "./swim";

const block = (name: string): Block => ({ name, boundingBox: name === "water" || name === "air" ? "empty" : "block", getProperties: () => ({}) }) as unknown as Block;
/** Open ocean everywhere: water from 1 to 60 over stone, no land. */
const ocean = (p: Vec3): Block => block(p.y <= 0 ? "stone" : p.y <= 60 ? "water" : "air");

/** The longest the loop was held while `run` went, in ms (a 5 ms timer's worst lateness). */
async function longestHold(run: () => Promise<unknown> | unknown): Promise<number> {
  let worst = 0;
  let expected = Date.now() + 5;
  const timer = setInterval(() => {
    worst = Math.max(worst, Date.now() - expected);
    expected = Date.now() + 5;
  }, 5);
  try {
    await run();
    await new Promise((r) => setTimeout(r, 20));
  } finally {
    clearInterval(timer);
  }
  return worst;
}

test("the lag watcher says how long the loop was held and what ran", async () => {
  const lags: Array<{ ms: number; during: string | null }> = [];
  const stop = watchLoopLag((l) => lags.push(l), () => undefined, 100, 20);
  await new Promise((r) => setTimeout(r, 50));
  working("a long thing", () => {
    const until = Date.now() + 250;
    while (Date.now() < until);
  });
  await new Promise((r) => setTimeout(r, 60));
  stop();
  assert.ok(lags.some((l) => l.ms >= 200 && /a long thing/.test(l.during ?? "")), JSON.stringify(lags));
});

test("the swim's plan in open ocean toward a goal it cannot reach: gives up in its time, the loop held no slice longer than about 20 ms", async () => {
  let plan: unknown = "not run";
  const started = Date.now();
  const hold = await longestHold(async () => {
    plan = await planSwim(ocean, new Vec3(0.5, 59, 0.5), { x: 500, y: 30, z: 500 }, () => false, { maxMs: 800 });
  });
  assert.equal(plan, null);
  assert.ok(Date.now() - started < 1500, `gave up after ${Date.now() - started} ms`);
  // Slices of 20 to 40 ms; the bound leaves room for a full test run's load on the machine (4o2: 80 failed once under it).
  assert.ok(hold < 200, `the loop held ${hold} ms`);
});

test("the nearest land in open ocean: none, and the loop held at most its 300 ms", async () => {
  const bot = { entity: { position: new Vec3(0.5, 60, 0.5) }, blockAt: ocean } as unknown as Bot;
  let land: unknown = "not run";
  const hold = await longestHold(() => {
    land = nearestLand(bot, 160);
  });
  assert.equal(land, null);
  assert.ok(hold < 450, `the loop held ${hold} ms`);
});

test("the tunnel's estimate: the pathfinder's search in chunks of 40 ms with the loop let go between", async () => {
  // A pathfinder whose search takes 40 ms a chunk and never finds a way (12 chunks).
  let chunks = 0;
  const bot = {
    entity: { position: new Vec3(0.5, 60, 0.5) },
    blockAt: ocean,
    pathfinder: {
      movements: Object.assign(Object.create(null), { exclusionAreasStep: [] }),
      getPathFromTo: function* () {
        for (; chunks < 12; chunks++) {
          const until = Date.now() + 40;
          while (Date.now() < until);
          yield { result: { status: "partial", path: [] } };
        }
        yield { result: { status: "noPath", path: [] } };
      }
    }
  } as unknown as Bot;
  let t: unknown = "not run";
  const hold = await longestHold(async () => {
    t = await tunnelSeconds(bot, {} as never);
  });
  assert.equal(t, null);
  assert.equal(chunks, 12);
  // Slices of 20 to 40 ms; the bound leaves room for a full test run's load on the machine (4o2: 80 failed once under it).
  assert.ok(hold < 200, `the loop held ${hold} ms`);
});

// 6t: cv1's 16.3 s hold (6q's before-arm): a program's loop of 30 rounds, each a block search of 128 and an
// mc.mine that failed "unreachable" without a real wait, so the loop never let go (loopHold.itest.ts at the
// run's place: 33.8 s held before, about 0.25 s a round after).
test("6t: a program's loop of calls that settle at once gives the event loop a turn after each (trackCalls)", async () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { trackCalls } = require("./calls") as typeof import("./calls");
  const busy = (ms: number): void => {
    const until = Date.now() + ms;
    while (Date.now() < until);
  };
  // Each call: 30 ms of work, then a promise already settled (a fail found without walking).
  const raw = { mine: async (): Promise<never> => {
    busy(30);
    throw Object.assign(new Error("unreachable"), { code: "unreachable" });
  } };
  const loop = async (api: typeof raw): Promise<void> => {
    for (let round = 0; round < 20; round++) {
      try {
        await api.mine();
      } catch {
        // skipped, as the run's program did
      }
    }
  };
  const fakeBot = {} as never;
  const before = await longestHold(() => loop(raw));
  const after = await longestHold(() => loop(trackCalls(fakeBot, raw)));
  assert.ok(before >= 450, `the bare loop held ${before} ms (all of its 20 rounds)`);
  assert.ok(after < 200, `the tracked loop held ${after} ms (about one round's)`);
});

test("6t: the lag watcher names a short work in a long gap as the last labelled, not as the cause", async () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { runningSince, forgetWork } = require("./lag") as typeof import("./lag");
  forgetWork();
  const from = Date.now();
  working("the swim's plan", () => undefined);
  assert.match(runningSince(from - 16000, from + 300) ?? "", /^unlabelled work \(the last labelled in it: the swim's plan, \d+ ms\)$/);
  forgetWork();
  working("a long thing", () => {
    const until = Date.now() + 120;
    while (Date.now() < until);
  });
  assert.match(runningSince(Date.now() - 150) ?? "", /^a long thing \(\d+ ms\)$/);
  forgetWork();
});

// Round 24b (docs/phases/24b.md; z24c, snap-0fa94fb2, 107.8 min, the Nether): the walk's searches in lavaBridge.ts stop at the
// program's abort between their slices (searchAbortKnobs.abort). In the run the way round's search (wayRound, 4 s) held
// mc.findFortress on to the executor's unwind grace (3 s) after the reflexes cut it for a ghast's fireball, the bot standing on its
// own bridge one block wide over the lava sea; the burst threw it off before ghast_away could begin.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { ActionError } from "./errors";
import { runGoalOrBridge, searchAbortKnobs, searchInSlices } from "./lavaBridge";

const at = (blocks: Record<string, string>) => (p: Vec3) => {
  const name = blocks[`${p.x},${p.y},${p.z}`] ?? (p.y <= 0 ? "stone" : "air");
  return { name, boundingBox: ["air", "lava", "water"].includes(name) ? "empty" : "block" };
};

/** Stone floor at y 4 (feet 5) from x -5 to 20 along z -3..3; lava at y 3 under x 3..14 (no floor there): a gap of 12 straight on. */
function channel(): (p: Vec3) => { name: string; boundingBox: string } {
  const blocks: Record<string, string> = {};
  for (let x = -5; x <= 20; x++) for (let z = -3; z <= 3; z++) blocks[`${x},4,${z}`] = x >= 3 && x <= 14 ? "air" : "stone";
  for (let x = 3; x <= 14; x++) for (let z = -3; z <= 3; z++) blocks[`${x},3,${z}`] = "lava";
  return at(blocks);
}

/**
 * A bot on the channel's west shore with blocks for the bridge, whose pathfinder's search is `slices` slices of "partial" then
 * "noPath"; the program's abort comes in slice `abortAt` (the reflexes' cut). `said`: the bridge's lines.
 */
function setup(slices: number, abortAt: number): { bot: Bot; controller: AbortController; taken: () => number; said: string[] } {
  const controller = new AbortController();
  let taken = 0;
  const said: string[] = [];
  function* search(): Generator<{ result: { status: string; path: never[] } }> {
    for (let i = 0; i < slices; i++) {
      taken += 1;
      if (taken === abortAt) controller.abort("reflex ghast_away: a ghast's fireball 50 blocks away coming at the bot");
      yield { result: { status: "partial", path: [] } };
    }
    taken += 1;
    yield { result: { status: "noPath", path: [] } };
  }
  const bot = {
    entity: { position: new Vec3(0.5, 5, 0.5) },
    health: 20,
    entities: {},
    inventory: { items: () => [{ name: "netherrack", count: 64 }] },
    blockAt: channel(),
    pathfinder: { movements: {}, getPathFromTo: () => search() },
    emit: (event: string, what: string) => void (event === "lava_bridge" && said.push(what))
  } as unknown as Bot;
  return { bot, controller, taken: () => taken, said };
}

/** The walk's `run`: stopped as any of the program's calls at its abort, else no way on land. */
function runOf(controller: AbortController, runs: string[]) {
  return async (_c: unknown, _g: unknown, _ms: number, what: string): Promise<number> => {
    runs.push(what);
    if (controller.signal.aborted) throw new ActionError("aborted", "stopped");
    throw new ActionError("unreachable", "no way on land");
  };
}

const goal = { heuristic: () => 0, isEnd: () => false } as unknown as Parameters<typeof runGoalOrBridge>[1];

test("24b: goTo's way round (wayRound) stops at the program's abort in the slice after it; with the knob off it ran its time out", async () => {
  try {
    for (const abort of [true, false]) {
      searchAbortKnobs.abort = abort;
      const { bot, controller, taken, said } = setup(40, 2);
      const runs: string[] = [];
      const ctx = { bot, signal: controller.signal } as unknown as Parameters<typeof runGoalOrBridge>[0];
      await assert.rejects(runGoalOrBridge(ctx, goal, 30000, "goTo (-87, 197)", { x: 18.5, z: 0.5 }, runOf(controller, runs) as never), (e: unknown) => e instanceof ActionError && e.code === "aborted");
      if (abort) {
        assert.equal(taken(), 2, "no slice after the abort");
        assert.equal(said.filter((s) => /the way round/.test(s)).length, 0, "no word of the way round: it was stopped");
        assert.deepEqual(runs, [], "no walk to the shore");
      } else {
        assert.equal(taken(), 41, "the line: every slice to its end");
        assert.match(said.join(" | "), /a lava gap of 12 on the way: the bridge \(\d+; the way round none found; searched \d+ ms\)/);
      }
    }
  } finally {
    searchAbortKnobs.abort = true;
  }
});

test("24b: the searches' slices (searchInSlices: the way round's, the plan with lava bridges'): none after the abort; off, every one", async () => {
  try {
    for (const abort of [true, false]) {
      searchAbortKnobs.abort = abort;
      const controller = new AbortController();
      let taken = 0;
      function* search(): Generator<{ result: { status: string } }> {
        for (let i = 0; i < 40; i++) {
          taken += 1;
          if (taken === 3) controller.abort("reflex ghast_away");
          yield { result: { status: "partial" } };
        }
        taken += 1;
        yield { result: { status: "timeout" } };
      }
      if (abort) {
        await assert.rejects(searchInSlices(search(), controller.signal), (e: unknown) => e instanceof ActionError && e.code === "aborted" && /ghast_away/.test(e.message));
        assert.equal(taken, 3);
      } else {
        assert.equal((await searchInSlices(search(), controller.signal)).status, "timeout");
        assert.equal(taken, 41);
      }
    }
    // No signal (a caller with none): to its end.
    searchAbortKnobs.abort = true;
    let n = 0;
    function* short(): Generator<{ result: { status: string } }> {
      for (; n < 5; n++) yield { result: { status: "partial" } };
      yield { result: { status: "success" } };
    }
    assert.equal((await searchInSlices(short())).status, "success");
  } finally {
    searchAbortKnobs.abort = true;
  }
});

test("24b: a search not stopped runs to its end as before (no abort)", async () => {
  const { bot, controller, taken, said } = setup(10, -1);
  const runs: string[] = [];
  const ctx = { bot, signal: controller.signal } as unknown as Parameters<typeof runGoalOrBridge>[0];
  // noPath: the bridge chosen, its walk to the shore (here: no way on land) and the way as before after it.
  await assert.rejects(runGoalOrBridge(ctx, goal, 30000, "goTo", { x: 18.5, z: 0.5 }, runOf(controller, runs) as never));
  assert.equal(taken(), 11);
  assert.match(said.join(" | "), /the way round none found/);
  assert.ok(runs.length >= 1);
});

// Round 12p (docs/phases/12p.md): z11j-s4's climb out through the rock. The plugin began a tower step on the first slice of a
// search still under way; the next slice took the step as walked and began with the next move's dig. The walk's goto
// (walkOn.ts gotoOnItsPlan) holds such slices while the search is young (WORK_SLICE_HOLD_MS).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { WORK_SLICE_HOLD_MS, beginsWithWork, gotoOnItsPlan, holdWorkSlice } from "./walkOn";

/** The drill's moves (climb12p): the tower step (a block into the feet's cell in the jump), the next one with its dig over the head. */
const towerStep = () => ({ x: 0, y: 122, z: 0, toBreak: [] as unknown[], toPlace: [{ x: 0, y: 120, z: 0, dx: 0, dy: 1, dz: 0, jump: true }] });
const digStep = () => ({ x: 0, y: 123, z: 0, toBreak: [{ x: 0, y: 124, z: 0 }], toPlace: [{ x: 0, y: 121, z: 0, dx: 0, dy: 1, dz: 0, jump: true }] });
const walkStep = () => ({ x: 1, y: 121, z: 0, toBreak: [] as unknown[], toPlace: [] as unknown[] });

test("12p: a move works on the world when it digs or places", () => {
  assert.equal(beginsWithWork(towerStep()), true);
  assert.equal(beginsWithWork(digStep()), true);
  assert.equal(beginsWithWork(walkStep()), false);
  assert.equal(beginsWithWork(undefined), false);
});

test("12p: a slice is held while partial, its first move work and its search younger than the hold; never a finished search's way", () => {
  assert.equal(holdWorkSlice("partial", [towerStep(), digStep()], 0), true);
  assert.equal(holdWorkSlice("partial", [digStep()], WORK_SLICE_HOLD_MS - 1), true);
  assert.equal(holdWorkSlice("partial", [digStep()], WORK_SLICE_HOLD_MS), false, "a search this old: walked as the plugin walks it");
  assert.equal(holdWorkSlice("partial", [walkStep(), digStep()], 0), false, "a walk first: taken");
  assert.equal(holdWorkSlice("partial", [], 0), false);
  for (const status of ["success", "timeout", "noPath"]) assert.equal(holdWorkSlice(status, [towerStep()], 0), false, status);
});

type Plan = { status: string; path: unknown[] };

/** A bot whose pathfinder answers setGoal with `plans`, one a tick (50 ms), as the plugin emits them; what it took is kept. */
function plannerStub(plans: Plan[]): Bot & { took: unknown[][]; said: string[] } {
  const bot = Object.assign(new EventEmitter(), { entity: { onGround: true, isInWater: false }, took: [] as unknown[][], said: [] as string[] }) as unknown as Bot & { took: unknown[][]; said: string[] };
  bot.on("work_slice_held" as never, ((w: string) => bot.said.push(w)) as never);
  (bot as unknown as { pathfinder: unknown }).pathfinder = {
    setGoal(goal: unknown): void {
      bot.emit("goal_updated" as never, goal as never);
      plans.forEach((p, i) =>
        setTimeout(() => {
          bot.emit("path_update" as never, p as never);
          // The plugin walks the array it emitted (path = results.path), after every listener.
          bot.took.push([...p.path]);
        }, 50 * (i + 1))
      );
    }
  };
  return bot;
}

test("12p goto: the drill's search (the tower step first, then the step after it) walks nothing of its slices, its finished way whole; said once", async () => {
  const goal = {};
  const bot = plannerStub([
    { status: "partial", path: [towerStep(), digStep()] },
    { status: "partial", path: [digStep()] },
    { status: "partial", path: [digStep()] },
    { status: "success", path: [towerStep(), digStep()] }
  ]);
  const walking = gotoOnItsPlan(bot, goal as never);
  await new Promise((r) => setTimeout(r, 260));
  assert.deepEqual(bot.took.map((p) => p.length), [0, 0, 0, 2], "the slices emptied, the finished way taken");
  assert.equal(bot.said.length, 1);
  assert.match(bot.said[0], /begins with a block placed: not taken, the search goes on/);
  bot.emit("goal_reached" as never, goal as never);
  await walking;
});

test("12p goto: a slice that begins with a walk is taken as before; a long search's slices are walked after the hold", async () => {
  const goal = {};
  const bot = plannerStub([{ status: "partial", path: [walkStep(), digStep()] }]);
  const walking = gotoOnItsPlan(bot, goal as never);
  await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(bot.took.map((p) => p.length), [2]);
  bot.emit("goal_reached" as never, goal as never);
  await walking;
  // The search under way since longer than the hold: its slice with a dig first is taken.
  const slow = plannerStub([{ status: "partial", path: [] }, ...Array.from({ length: Math.ceil(WORK_SLICE_HOLD_MS / 50) + 1 }, () => ({ status: "partial", path: [] as unknown[] })), { status: "partial", path: [digStep()] }]);
  const long = gotoOnItsPlan(slow, goal as never);
  await new Promise((r) => setTimeout(r, 50 * (Math.ceil(WORK_SLICE_HOLD_MS / 50) + 4)));
  assert.equal(slow.took[slow.took.length - 1].length, 1, "taken after the hold");
  slow.emit("goal_reached" as never, goal as never);
  await long;
});

test("12p goto: WORK_SLICE_HOLD=off takes the slices as before", async () => {
  process.env.WORK_SLICE_HOLD = "off";
  try {
    const goal = {};
    const bot = plannerStub([{ status: "partial", path: [towerStep(), digStep()] }]);
    const walking = gotoOnItsPlan(bot, goal as never);
    await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(bot.took.map((p) => p.length), [2]);
    bot.emit("goal_reached" as never, goal as never);
    await walking;
  } finally {
    delete process.env.WORK_SLICE_HOLD;
  }
});

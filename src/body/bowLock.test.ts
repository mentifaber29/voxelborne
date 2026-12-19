// 6h: the bow kept for the End (the owner's word): in a run for the dragon no shot outside the End under
// 64 arrows; at 64, in the End, and outside a dragon run the bow is free. The reflexes, attack and the cage
// ask carriesBow, mc.shoot refuses with missing_item, a held-back shot is said once in a while.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { endRunGoal } from "../brain/endRun";
import { SCENARIOS } from "../eval/scenarios";
import { carriesBow, holdsBowAndArrows, shoot, shootOnce } from "./archery";
import { BOW_LOCK_ARROWS, bowHeldBack, bowLockReason, isEndRun, reportBowLockTo, setEndRun } from "./bowLock";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";

function fakeBot(arrows: number, dimension = "minecraft:overworld"): Bot {
  const slots: Array<{ name: string; count: number } | null> = Array(46).fill(null);
  slots[36] = { name: "bow", count: 1 };
  if (arrows > 0) slots[37] = { name: "arrow", count: Math.min(64, arrows) };
  if (arrows > 64) slots[38] = { name: "arrow", count: arrows - 64 };
  return { inventory: { slots }, game: { dimension } } as unknown as Bot;
}

test("a dragon run's goal: the ask names the dragon or the End fight; the situation's words do not count", () => {
  assert.equal(endRunGoal("Kill the ender dragon. You start at the world spawn with an empty inventory: everything from the first log to the End is yours to do."), true);
  assert.equal(endRunGoal("Kill the dragon."), true);
  assert.equal(endRunGoal("Win the End fight."), true);
  assert.equal(endRunGoal("Obtain 6 blaze rods and come back."), false);
  assert.equal(endRunGoal("Obtain a bow and 64 arrows. You are back from the Nether; the dragon comes later."), false);
  assert.equal(endRunGoal("Enter the End."), false);
});

test("11l: the scenarios in the End run's mode (the bow lock, the pearl lock, the chicken and enderman watchers): the dragon's and the End fight's; not the bow's, the pearls' or the rods' (their goals kept: no watcher there)", () => {
  const ctx = { botUsername: "Bot", origin: { x: 0, y: 64, z: 0 }, mates: [] as string[] } as never;
  const endRun = new Set(SCENARIOS.filter((s) => endRunGoal(typeof s.goal === "function" ? s.goal(ctx) : s.goal)).map((s) => s.id));
  for (const id of ["z1-dragon-from-nothing", "z1-first-100", "g2-dragon", "g3-end-fight"]) assert.ok(endRun.has(id), `${id} is an End run`);
  for (const id of ["a1-bow-and-arrows", "t1-arrows-by-trade", "e1-ender-pearls", "r2-twelve-pearls-warped", "r2-twelve-pearls-night", "r2-pearls-after-rods", "q1-rods-and-pearls", "q2-rods-and-pearls-3-agents", "c1-cooked-food"]) {
    assert.ok(SCENARIOS.some((s) => s.id === id), id);
    assert.ok(!endRun.has(id), `${id} is no End run`);
  }
});

test("in a dragon run the bow is locked outside the End under 64 arrows; free at 64, in the End, and outside a dragon run", () => {
  const bot = fakeBot(20);
  assert.equal(isEndRun(bot), false);
  assert.equal(bowLockReason(bot), null, "no dragon run: free");
  assert.equal(carriesBow(bot), true);
  setEndRun(bot, true);
  assert.match(bowLockReason(bot) ?? "", /^the bow is kept for the End: in a run for the dragon no arrow is shot outside the End while fewer than 64 are carried \(20 now\)/);
  // 11k, the owner's word (2026-11-26): the lock stays, but the End needs no count of arrows: its words ask for no gathering.
  assert.match(bowLockReason(bot) ?? "", /: fight with the sword; the arrows are kept for the End's crystals$/);
  assert.doesNotMatch(bowLockReason(bot) ?? "", /gather|get more|to 64/i);
  assert.equal(carriesBow(bot), false, "the reflexes, attack and the cage see no bow");
  assert.equal(holdsBowAndArrows(bot), true);
  const stack = fakeBot(BOW_LOCK_ARROWS);
  setEndRun(stack, true);
  assert.equal(bowLockReason(stack), null, "64: free");
  assert.equal(carriesBow(stack), true);
  const nether = fakeBot(10, "minecraft:the_nether");
  setEndRun(nether, true);
  assert.ok(bowLockReason(nether), "the Nether is outside the End");
  const end = fakeBot(10, "minecraft:the_end");
  setEndRun(end, true);
  assert.equal(bowLockReason(end), null, "in the End always free");
  assert.equal(carriesBow(end), true);
  setEndRun(bot, false);
  assert.equal(bowLockReason(bot), null);
});

test("mc.shoot and a single shot refuse under the lock with missing_item and the reason; nothing is drawn", async () => {
  const bot = fakeBot(12);
  setEndRun(bot, true);
  const ctx = { bot, signal: new AbortController().signal } as unknown as ActionContext;
  const target = { id: 7, name: "skeleton", position: { x: 0, y: 64, z: 10 } } as never;
  await assert.rejects(shoot(ctx, target), (e: unknown) => e instanceof ActionError && e.code === "missing_item" && /kept for the End/.test(e.message) && e.data.bowLocked === true && e.data.have === 12 && e.data.lockedUnder === 64 && !("need" in e.data));
  await assert.rejects(shootOnce(ctx, target), (e: unknown) => e instanceof ActionError && e.code === "missing_item");
});

test("a held-back shot is said once in three minutes, with what was held back and why", () => {
  const bot = fakeBot(30);
  const said: string[] = [];
  reportBowLockTo(bot, (d) => said.push(d));
  assert.equal(bowHeldBack(bot, "shoot_back at skeleton"), null, "not a dragon run");
  setEndRun(bot, true);
  assert.ok(bowHeldBack(bot, "shoot_back at skeleton"));
  assert.ok(bowHeldBack(bot, "the cage's thinning from range"));
  assert.deepEqual(said.length, 1);
  assert.match(said[0], /^shoot_back at skeleton: not shot; the bow is kept for the End/);
});

// Round mode5 (docs/phases/mode5.md): the run from a warden that attacks, its pure half (wardenRun.ts): the goal of a leg,
// the words, and the marks the flight reads (16k's refuge reached, a run to follow).
import assert from "node:assert/strict";
import { test } from "node:test";
import { QUIET_CLEAR } from "./deepDark";
import { CALM_PACE, RUN_FROM, RUN_MIN_GAIN, atRefuge, calmEnough, expectRun, noteRefuge, runExpected, runGoalOf, runHoldLeftMs, runWords, wardenRunKnobs, type RunCell } from "./wardenRun";

/** A corridor along x at z 0: cells from x 1 to `to`, each a step further, the way's nearest to the warden its start's. */
function corridor(to: number, warden: { x: number; z: number }, from = 1): RunCell[] {
  const cells: RunCell[] = [];
  for (let x = from; x <= to; x++) cells.push({ x, y: 64, z: 0, steps: Math.abs(x), approach: Math.hypot(0.5 - warden.x, 0.5 - warden.z) });
  return cells;
}

test("mode5: a leg's goal is the cell that gains most on the warden for its way's length", () => {
  const here = { x: 0.5, y: 64, z: 0.5 };
  const warden = { x: -10, y: 64, z: 0.5 };
  // Straight away from it: the farthest.
  const far = runGoalOf(corridor(40, warden), here, warden);
  assert.equal(far?.x, 40);
  // A cell as far from it by a way three times as long loses to a nearer one straight on.
  const winding: RunCell = { x: 40, y: 64, z: 3, steps: 130, approach: 10.5 };
  assert.equal(runGoalOf([...corridor(30, warden), winding], here, warden)?.x, 30);
  // None that gains RUN_MIN_GAIN: no goal (the run ends there).
  assert.equal(runGoalOf(corridor(RUN_MIN_GAIN - 2, warden), here, warden), null);
  // Ruled out, or burning ground: the next best.
  assert.equal(runGoalOf(corridor(40, warden), here, warden, new Set(["40,64,0"]))?.x, 39);
  assert.equal(runGoalOf(corridor(40, warden).map((c) => (c.x === 40 ? { ...c, hot: true } : c)), here, warden)?.x, 39);
});

test("mode5: no goal past the warden, and none whose way closes on it", () => {
  const here = { x: 0.5, y: 64, z: 0.5 };
  const warden = { x: -10, y: 64, z: 0.5 };
  // Behind it (past it, 16k's rule), however far.
  const behind: RunCell[] = [];
  for (let x = -60; x <= -20; x++) behind.push({ x, y: 64, z: 0, steps: Math.abs(x), approach: 0.5 });
  assert.equal(runGoalOf(behind, here, warden), null);
  // To the side, far from it, but by a way that comes to 3 blocks of it.
  const side: RunCell = { x: 0, y: 64, z: 40, steps: 60, approach: 3 };
  assert.equal(runGoalOf([side], here, warden), null);
  // The same cell by a way that keeps off it.
  assert.equal(runGoalOf([{ ...side, approach: 10.5 }], here, warden)?.z, 40);
});

test("mode5: how a run ended, in words", () => {
  const r = { blocks: 85, seconds: 14.2, legs: 3, off: 31, anger: 71 };
  const calm = runWords("calm", r);
  assert.match(calm, /ran 85 blocks from the warden in 14\.2 s \(3 legs\), the warden 31 blocks behind: it no longer attacks \(its anger 71 of the 80/);
  // It still comes looking while its anger lasts: said, with no word to go toward it.
  assert.match(calm, /still comes looking for you while its anger lasts: stay away from it and quiet, never toward it/);
  // A place it cannot walk to, found on the run: the body stays, and is told so.
  const refuge = runWords("refuge", r);
  assert.match(refuge, /ran 85 blocks from the warden in 14\.2 s \(3 legs\), to a place out of its sonic boom's reach that it cannot walk to \(the warden 31 blocks behind\): stay here/);
  assert.match(refuge, /it still attacks \(its anger 71\)/);
  const time = runWords("time", r);
  assert.match(time, /it still attacks \(its anger 71\)/);
  assert.ok(time.includes(`runs again when it is within ${RUN_FROM} blocks`));
  assert.match(time, /never toward it/);
  const none = runWords("no way", { ...r, legs: 1 });
  assert.match(none, /\(1 leg\).*no way leads further from it \(none that does not pass it, nothing dug\)/);
  assert.match(none, /mc\.goTo/);
  assert.match(runWords("gone", { ...r, off: null, anger: null }), /the warden is out of sight/);
  // A run that went on past the warden's last attack and ended at a dead end or at its time: not "it still attacks".
  const quietEnd = runWords("no way", { ...r, attacks: false });
  assert.match(quietEnd, /no way leads further from it \(none that does not pass it, nothing dug\)\. It no longer attacks \(its anger 71 of the 80/);
  assert.doesNotMatch(quietEnd, /still attacks/);
  assert.match(runWords("time", { ...r, attacks: false }), /the run's time is over\. It no longer attacks/);
  assert.match(runWords("no way", { ...r, attacks: true }), /It still attacks \(its anger 71\)/);
});

test("mode5: no run under way holds no program", () => {
  assert.equal(runHoldLeftMs({}), 0);
});

test("mode5: 16k's refuge reached holds the run off while the body stays on it, and a run is expected only with the knob on", () => {
  const bot = { entity: { position: { x: 10.5, y: 64, z: -3.5 } } } as never;
  assert.equal(atRefuge(bot), false);
  noteRefuge(bot, { x: 10, y: 64, z: -4 });
  assert.equal(atRefuge(bot), true);
  (bot as { entity: { position: { x: number } } }).entity.position.x = 11.4;
  assert.equal(atRefuge(bot), true);
  // Off it: no refuge any more, back on it too.
  (bot as { entity: { position: { x: number } } }).entity.position.x = 14;
  assert.equal(atRefuge(bot), false);
  (bot as { entity: { position: { x: number } } }).entity.position.x = 10.5;
  assert.equal(atRefuge(bot), false);
  expectRun(bot, true);
  assert.equal(runExpected(bot), true);
  wardenRunKnobs.run = false;
  try {
    assert.equal(runExpected(bot), false);
  } finally {
    wardenRunKnobs.run = true;
  }
  expectRun(bot, false);
  assert.equal(runExpected(bot), false);
});

test("mode5: a warden that no longer attacks ends the run only when it is too far to smell the body before its anger is gone", () => {
  // The fourth city's run: the run ended with its anger at 79 and the warden 29 behind; it was at the bot 26 s later.
  assert.equal(calmEnough(79, 29), false);
  // The same anger needs the quiet way's 27 and a block for each point of it.
  assert.equal(calmEnough(79, QUIET_CLEAR + 79 * CALM_PACE - 1), false);
  assert.equal(calmEnough(79, QUIET_CLEAR + 79 * CALM_PACE), true);
  // Its anger gone: the quiet way's own distance.
  assert.equal(calmEnough(0, QUIET_CLEAR), true);
  assert.equal(calmEnough(0, QUIET_CLEAR - 1), false);
  // An anger not read counts as one just under the attack's.
  assert.equal(calmEnough(null, 100), false);
  assert.equal(calmEnough(null, QUIET_CLEAR + 79 * CALM_PACE), true);
});

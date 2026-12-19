// Round 8v (docs/phases/8v.md): the answer to skeletons by their number, the armour and the health, the fight's block phase,
// the flight's zigzag (shooterFight.ts), the owner's word of 2026-11-23.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BLOCK_MAX_MS, QUIET_MS, SKELETON_KINDS, ZIGZAG_TICKS, blockOver, runAtFor, shooterAnswer, shooterKnobs, zigzagSide, type ShooterState } from "./shooterFight";

const base: ShooterState = { shooters: 2, others: 0, health: 20, armour: "full", armed: true, shield: true, walls: true };
const knobs = { ...shooterKnobs, fight: true, runAt: null, lowWalls: true };

test("8v: the defaults: the cap the most measured (8), the walls at 6, a skeleton's cost by the armour, the zigzag off (measured)", () => {
  if (process.env.SKELETON_ZIGZAG === undefined) assert.equal(shooterKnobs.zigzag, false);
  if (process.env.SKELETON_FIGHT_MAX === undefined) assert.equal(shooterKnobs.fightMax, 8);
  if (process.env.SKELETON_WALLS_AT === undefined) assert.equal(shooterKnobs.wallsAt, 6);
  if (process.env.SKELETON_RUN_AT === undefined) assert.equal(shooterKnobs.runAt, null);
  assert.ok(knobs.perSkeleton.full < knobs.perSkeleton.part && knobs.perSkeleton.part <= knobs.perSkeleton.none);
});

test("8v: the run's health by their number and the armour: the walls' plus their cost", () => {
  assert.equal(runAtFor(1, "full", knobs), knobs.wallsAt + knobs.perSkeleton.full);
  assert.equal(runAtFor(3, "full", knobs), knobs.wallsAt + 3 * knobs.perSkeleton.full);
  assert.equal(runAtFor(3, "part", knobs), knobs.wallsAt + 3 * knobs.perSkeleton.part);
  assert.equal(runAtFor(3, "full", { ...knobs, runAt: 9 }), 9, "the measurements' fixed limit");
});

test("8v: up to 8 skeletons, armed with a shield, healthy enough for them: the fight's cycle", () => {
  for (let n = 1; n <= knobs.fightMax; n++) {
    const health = Math.min(20, runAtFor(n, "full", knobs) + 0.5);
    assert.equal(shooterAnswer({ ...base, shooters: n, health }, knobs)?.answer, "fight", `${n} at ${health}`);
  }
  assert.match(shooterAnswer(base, knobs)!.why, /the shield up until an arrow strikes it/);
});

test("8v: more than the cap: away from the group at once, at full health", () => {
  const a = shooterAnswer({ ...base, shooters: knobs.fightMax + 1 }, knobs);
  assert.equal(a?.answer, "flee");
  assert.match(a!.why, /away from the group at once/);
});

test("8v: at the run's health for them the flight; the walls at the walls' health with blocks, else the line's rules", () => {
  const at3 = runAtFor(3, "full", knobs);
  assert.equal(shooterAnswer({ ...base, shooters: 3, health: at3 }, knobs)?.answer, "flee");
  assert.match(shooterAnswer({ ...base, shooters: 3, health: at3 }, knobs)!.why, /away from them at once/);
  assert.match(shooterAnswer({ ...base, shooters: 3, health: at3 }, { ...knobs, zigzag: true })!.why, /away from them at once, zigzag/);
  assert.equal(shooterAnswer({ ...base, shooters: 3, health: at3 + 0.5 }, knobs)?.answer, "fight");
  // Part armour runs earlier from the same three.
  assert.equal(shooterAnswer({ ...base, shooters: 3, health: at3 + 0.5, armour: "part" }, knobs)?.answer, "flee");
  // 5 at 12 in full iron (z5e-s5's kind of evening): away; 2 at 12: the fight.
  assert.equal(shooterAnswer({ ...base, shooters: 5, health: 12 }, knobs)?.answer, "flee");
  assert.equal(shooterAnswer({ ...base, shooters: 2, health: 12 }, knobs)?.answer, "fight");
  assert.equal(shooterAnswer({ ...base, health: knobs.wallsAt }, knobs)?.answer, "walls");
  assert.match(shooterAnswer({ ...base, health: knobs.wallsAt }, knobs)!.why, /walled in at once with blocks/);
  // No blocks or no place for walls: not the walls here (the night's dig-in, the flight: the line's rules).
  assert.equal(shooterAnswer({ ...base, health: knobs.wallsAt, walls: false }, knobs), null);
});

test("8v: the line's rules where the cycle is not the answer: none about, another mob near, no sword or no shield, the knob off", () => {
  assert.equal(shooterAnswer({ ...base, shooters: 0 }, knobs), null);
  assert.equal(shooterAnswer({ ...base, others: 1 }, knobs), null);
  assert.equal(shooterAnswer({ ...base, armed: false }, knobs), null);
  assert.equal(shooterAnswer({ ...base, shield: false }, knobs), null);
  assert.equal(shooterAnswer(base, { ...knobs, fight: false }), null);
  // One in sight that has not turned on the bot: no fight (a program is not cut for it); the flight and the walls do not wait.
  assert.equal(shooterAnswer({ ...base, engaged: false }, knobs), null);
  assert.equal(shooterAnswer({ ...base, engaged: false, health: runAtFor(2, "full", knobs) }, knobs)?.answer, "flee");
  assert.equal(shooterAnswer({ ...base, engaged: false, health: knobs.wallsAt }, knobs)?.answer, "walls");
  // Low health with a shield but no sword is still the flight (the owner: away at once); with no shield the line's rules
  // (cover from a lone shooter, the group's flight), the walls still with blocks.
  assert.equal(shooterAnswer({ ...base, armed: false, health: 8 }, knobs)?.answer, "flee");
  assert.equal(shooterAnswer({ ...base, shield: false, health: 8 }, knobs), null);
  assert.equal(shooterAnswer({ ...base, shield: false, shooters: knobs.fightMax + 1 }, knobs), null);
  assert.equal(shooterAnswer({ ...base, shield: false, health: knobs.wallsAt }, knobs)?.answer, "walls");
});

test("8v2: the low walls off (the measure's other arm, docs/phases/8v2.md): where the walls would go up the flight, else as on; on by default", () => {
  if (process.env.SKELETON_LOW_WALLS === undefined) assert.equal(shooterKnobs.lowWalls, true);
  const off = { ...knobs, lowWalls: false };
  assert.equal(shooterAnswer({ ...base, health: knobs.wallsAt }, off)?.answer, "flee");
  assert.match(shooterAnswer({ ...base, health: knobs.wallsAt }, off)!.why, /at the walls' health \(the low walls off\): away from them at once$/);
  assert.match(shooterAnswer({ ...base, health: 2 }, { ...off, zigzag: true })!.why, /away from them at once, zigzag$/);
  // Where the line has no walls (no blocks, no place for them), the line's rules as on; no shield, the line's rules too.
  assert.equal(shooterAnswer({ ...base, health: knobs.wallsAt, walls: false }, off), null);
  assert.equal(shooterAnswer({ ...base, health: knobs.wallsAt, shield: false }, off), null);
  assert.equal(shooterAnswer({ ...base, health: knobs.wallsAt, others: 1 }, off), null);
  // Above the walls' health nothing changes.
  assert.equal(shooterAnswer({ ...base, shooters: 3, health: runAtFor(3, "full", knobs) }, off)?.answer, "flee");
  assert.equal(shooterAnswer(base, off)?.answer, "fight");
  // On: the walls as 8v built them.
  assert.equal(shooterAnswer({ ...base, health: knobs.wallsAt }, knobs)?.answer, "walls");
});

test("8v: the skeleton kind only (not pillagers, blazes or ghasts)", () => {
  for (const n of ["skeleton", "stray", "bogged"]) assert.ok(SKELETON_KINDS.has(n), n);
  for (const n of ["pillager", "blaze", "ghast", "wither_skeleton"]) assert.ok(!SKELETON_KINDS.has(n), n);
});

test("8v: the block phase ends once an arrow struck and none is in the air, on a quiet, or at its limit", () => {
  const s = { struck: false, inAir: false, drawn: true, quietMs: 0, ms: 100 };
  assert.equal(blockOver(s), null);
  assert.equal(blockOver({ ...s, struck: true, inAir: true }), null, "another arrow in the air");
  assert.equal(blockOver({ ...s, struck: true }), "struck");
  assert.equal(blockOver({ ...s, drawn: false, quietMs: QUIET_MS - 1 }), null);
  assert.equal(blockOver({ ...s, drawn: false, quietMs: QUIET_MS }), "quiet");
  assert.equal(blockOver({ ...s, ms: BLOCK_MAX_MS }), "long");
});

test("8v: the zigzag steps left, then right, each ZIGZAG_TICKS long; with `off` straight between", () => {
  assert.equal(zigzagSide(0, ZIGZAG_TICKS, 0), -1);
  assert.equal(zigzagSide(ZIGZAG_TICKS - 1, ZIGZAG_TICKS, 0), -1);
  assert.equal(zigzagSide(ZIGZAG_TICKS, ZIGZAG_TICKS, 0), 1);
  assert.equal(zigzagSide(2 * ZIGZAG_TICKS, ZIGZAG_TICKS, 0), -1);
  // 3 on, 6 straight: left 0..2, straight 3..8, right 9..11, straight 12..17, left again.
  assert.deepEqual([0, 2, 3, 8, 9, 11, 12, 18].map((t) => zigzagSide(t, 3, 6)), [-1, -1, 0, 0, 1, 1, 0, -1]);
});

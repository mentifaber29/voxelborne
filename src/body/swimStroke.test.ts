// Round swim1 (docs/phases/swim1.md): the stroke on the pathfinder's ways offline (swimStroke.ts installSwimStroke), on
// mineflayer's own physics over a sea built in memory with a bank level with the water's top: the plugin's follower in water
// (forward, jump held, the sprint let go: its monitorMovement) floats across at 2.2 b/s; with the stroke after it, the body
// swims at 3.9 b/s, lets go before the bank and the plugin's own keys take it out onto the bank.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { tapPlan } from "./jumps";
import { STROKE_EXIT, STROKE_FROM, swimFastKnobs } from "./swimFast";
import { GLIDE_TICKS, installSwimStroke, keepGlide, stageEndsAfloat, strokeOf, strokeThroughStage } from "./swimStroke";
import { enableSwimming, isSwimming } from "./underwater";
import { labBot, labWorld, type PhysicsBot } from "./testing/jumpLab";

const T = 63;

interface Crossing {
  /** Seconds to the bank (on the ground on it), null when never. */
  onBank: number | null;
  /** Blocks a second from the start to the bank's edge. */
  speed: number;
  /** Ticks in the pose; where the stroke let go (z), the bank's edge at -20. */
  pose: number;
  letGoAt: number | null;
  lowest: number;
  /** How often the stroke began (a dive from the surface each). */
  swims: number;
}

/**
 * A sea x -3..3, z -20..44 (y 55 to 63, its top cell 63) with a bank from z -21 on (stone to 63: the feet at 64, level with the
 * top cell), the bot afloat at z 40.5; the plugin's path: the float nodes to z -20 and five on the bank; its follower as
 * monitorMovement presses the keys in water (forward, jump, no sprint) and on land (sprint on a straight line).
 */
function cross(stroke: boolean, width = 60, fromBank = false, staged: { moves: number; gap: number; through: boolean } | null = null): Crossing {
  const w = labWorld();
  const edge = 40 - width;
  w.fill(new Vec3(-3, 54, -45), new Vec3(3, 54, 44), "stone");
  w.fill(new Vec3(-3, 55, edge), new Vec3(3, 63, 44), "water");
  w.fill(new Vec3(-3, 55, -45), new Vec3(3, 63, edge - 1), "stone");
  // From a bank level with the water's top (z 41 to 44): run off it into the water, as the plugin's walk sprints there.
  if (fromBank) w.fill(new Vec3(-3, 55, 41), new Vec3(3, 63, 44), "stone");
  const bot = labBot(w.world, fromBank ? new Vec3(0.5, T + 1, 43.5) : new Vec3(0.5, T + 0.3, 40.5), 0, {
    look(this: PhysicsBot, yaw: number, pitch: number) {
      this.entity.yaw = yaw;
      this.entity.pitch = pitch;
      return Promise.resolve();
    }
  }) as PhysicsBot;
  bot.entity.onGround = fromBank;
  if (!fromBank) bot.entity.velocity = new Vec3(0, 0, 0);
  enableSwimming(bot as Bot);
  const whole: Array<Vec3> = [];
  if (fromBank) for (let z = 42; z >= 41; z--) whole.push(new Vec3(0.5, T + 1, z + 0.5));
  for (let z = fromBank ? 40 : 39; z >= edge; z--) whole.push(new Vec3(0.5, T, z + 0.5));
  for (let z = edge - 1; z >= edge - 5; z--) whole.push(new Vec3(0.5, T + 1, z + 0.5));
  // nav.ts's stagedGoto: stages of `moves` nodes, each a goto of its own that the plugin ends with its full stop (the keys
  // let go, the speed across set to nothing, the body set to its cell's middle when 0.2 off it); the next stage's way after
  // `gap` ticks; the stage's flag for the stroke while a stage ends in the water with more after it.
  let path: Array<Vec3> = staged ? whole.splice(0, staged.moves) : whole;
  let next: Array<Vec3> = [];
  let waiting = -1;
  let begins = false;
  // nav's stagedGoto at each goto: "stage" when this stage ends afloat with more after it, "glide" when the stage before
  // ended afloat, else null (the last goto, the rest of the way, is never "stage").
  let afloat = false;
  const mode = (stage: Array<Vec3>, last: boolean): void => {
    const ends = !last && stageEndsAfloat(bot as Bot, stage[stage.length - 1]);
    if (stroke && staged?.through) strokeThroughStage(bot as Bot, ends ? "stage" : afloat ? "glide" : null);
    afloat = ends;
  };
  if (staged) mode(path, whole.length === 0);
  // The plugin's follower (monitorMovement's keys), a listener before the stroke's as the plugin's is.
  bot.on("physicsTick", () => {
    if (waiting >= 0 && waiting-- === 0) {
      path = next;
      bot.emit("path_update" as never, { status: "success", path } as never);
    }
    if (path.length === 0) return;
    const p = bot.entity.position;
    let dx = path[0].x - p.x;
    let dz = path[0].z - p.z;
    if (Math.abs(dx) <= 0.35 && Math.abs(dz) <= 0.35 && Math.abs(path[0].y - p.y) < 1) {
      path.shift();
      if (path.length === 0) {
        bot.clearControlStates();
        if (staged && whole.length > 0) {
          bot.entity.velocity.x = 0;
          bot.entity.velocity.z = 0;
          const bx = Math.floor(p.x) + 0.5;
          const bz = Math.floor(p.z) + 0.5;
          if (Math.abs(p.x - bx) > 0.2) p.x = bx;
          if (Math.abs(p.z - bz) > 0.2) p.z = bz;
          // The next goto begins after the tick (the plugin's goto resolves on a timer); its way comes `gap` ticks later.
          next = whole.splice(0, whole.length <= staged.moves * 1.5 ? whole.length : staged.moves);
          begins = true;
          waiting = staged.gap;
        }
        return;
      }
      dx = path[0].x - p.x;
      dz = path[0].z - p.z;
    }
    bot.entity.yaw = Math.atan2(-dx, -dz);
    bot.entity.pitch = 0;
    bot.setControlState("forward", true);
    bot.setControlState("jump", false);
    if ((bot.entity as { isInWater?: boolean }).isInWater) {
      bot.setControlState("jump", true);
      bot.setControlState("sprint", false);
    } else bot.setControlState("sprint", true);
  });
  tapPlan(bot as Bot);
  if (stroke) installSwimStroke(bot as Bot);
  bot.emit("path_update" as never, { status: "success", path } as never);
  let onBank: number | null = null;
  let pose = 0;
  let letGoAt: number | null = null;
  let was = false;
  let lowest = Infinity;
  let swims = 0;
  for (let i = 0; i < 1200 && onBank === null; i++) {
    bot.tick();
    bot.emit("physicsTick");
    if (begins) {
      // nav's next goto, between two ticks: the stage's mode, then the plugin's setGoal lets go of every key (its resetPath),
      // and nav's gotoGliding keeps the glide's.
      begins = false;
      mode(next, whole.length === 0);
      bot.clearControlStates();
      if (stroke && staged?.through) keepGlide(bot as Bot);
    }
    // The lava guard's settle (lavaGuard.ts): the keys reach mineflayer once, at the tick's end, so a jump pressed by the
    // follower and let go by the stroke in the same tick queues no jump (mineflayer queues one when its key goes down).
    if (!bot.getControlState("jump")) (bot as unknown as { jumpQueued: boolean }).jumpQueued = false;
    const p = bot.entity.position;
    if (isSwimming(bot as Bot)) pose++;
    const now = strokeOf(bot as Bot) === "walk";
    if (was && !now && letGoAt === null) letGoAt = p.z;
    if (!was && now) swims++;
    was = now;
    lowest = Math.min(lowest, p.y);
    if (bot.entity.onGround && p.y >= T + 1 && p.z < edge) onBank = (i + 1) / 20;
    if (fromBank && p.z < 40) lowest = Math.min(lowest, p.y);
  }
  if (stroke) strokeThroughStage(bot as Bot, null);
  return { onBank, speed: onBank ? ((fromBank ? 43.5 : 40.5) - edge) / onBank : 0, pose, letGoAt, lowest, swims };
}

test("swim1: the plugin's follower floats across at about 2.2 b/s; with the stroke after it 3.6 b/s and more, out onto the bank", () => {
  const was = { ...swimFastKnobs };
  try {
    const line = cross(false);
    assert.ok(line.onBank !== null && line.speed > 1.9 && line.speed < 2.6, `the line ${JSON.stringify(line)}`);
    assert.equal(line.pose, 0);
    const fast = cross(true);
    if (process.env.SWIM1_SHOW) console.log(JSON.stringify({ line, fast }));
    assert.ok(fast.onBank !== null, `onto the bank ${JSON.stringify(fast)}`);
    assert.ok(fast.speed >= 3.5, `the stroke ${JSON.stringify(fast)}`);
    // Let go within STROKE_EXIT (and a tick's way) of the stretch's last node (z -19.5 .. -20), never deeper than a block under the top cell.
    assert.ok(fast.letGoAt !== null && fast.letGoAt > -20 + 0.4 && fast.letGoAt < -20 + 0.5 + STROKE_EXIT + 0.3, `let go at ${fast.letGoAt}`);
    assert.ok(fast.lowest > T - 1, `lowest ${fast.lowest}`);
    // The knob off: the follower's own float.
    swimFastKnobs.walks = false;
    const off = cross(true);
    assert.ok(off.pose === 0 && Math.abs(off.speed - line.speed) < 0.05, `the knob off ${JSON.stringify(off)}`);
  } finally {
    Object.assign(swimFastKnobs, was);
  }
});

test("swim1: run off a bank into the water: the stroke with no shift while the momentum sinks it, never out of the plugin's reach of its node", () => {
  const line = cross(false, 30, true);
  const fast = cross(true, 30, true);
  if (process.env.SWIM1_SHOW) console.log(JSON.stringify({ line, fast }));
  assert.ok(line.onBank !== null && fast.onBank !== null, JSON.stringify({ line, fast }));
  assert.ok(fast.lowest > T - 1.05, `lowest ${fast.lowest}`);
  assert.ok(fast.speed >= 3.3 && (line.onBank ?? 0) - (fast.onBank ?? 0) >= 4, JSON.stringify({ line, fast }));
});

test("swim1: no stroke on a short stretch (under STROKE_FROM of open water): the follower's float as before", () => {
  const short = cross(true, STROKE_FROM - 1);
  const line = cross(false, STROKE_FROM - 1);
  assert.equal(short.pose, 0);
  assert.ok(short.onBank !== null && Math.abs((short.onBank ?? 0) - (line.onBank ?? 0)) < 0.06, JSON.stringify({ short, line }));
});

test("swim1: nav's staged walk (stages of 8, the plugin's full stop at each end): the stroke holds the pose over the gap, one dive", () => {
  const stages = { moves: 8, gap: 3, through: true };
  const line = cross(false, 40, false, stages);
  const each = cross(true, 40, false, { ...stages, through: false });
  const glide = cross(true, 40, false, stages);
  if (process.env.SWIM1_SHOW) console.log(JSON.stringify({ line, each, glide }));
  assert.ok(line.onBank !== null && each.onBank !== null && glide.onBank !== null, JSON.stringify({ line, each, glide }));
  // Without the stage's flag the stroke lets go before each stage's end and dives again after it.
  assert.ok(each.swims >= 3, `each stage ${JSON.stringify(each)}`);
  assert.equal(glide.swims, 1, `glide ${JSON.stringify(glide)}`);
  assert.ok((glide.onBank ?? 0) < (each.onBank ?? 0) - 0.5 && (each.onBank ?? 0) < (line.onBank ?? 0), JSON.stringify({ line, each, glide }));
  assert.ok(glide.lowest > T - 1, `lowest ${glide.lowest}`);
});

test("swim1: a gap between two stages longer than GLIDE_TICKS: the stroke lets go after GLIDE_TICKS and begins again on the next way", () => {
  const long = cross(true, 40, false, { moves: 8, gap: GLIDE_TICKS + 20, through: true });
  assert.ok(long.onBank !== null && long.swims >= 2, JSON.stringify(long));
});

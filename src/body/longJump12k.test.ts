// Round 12k (docs/phases/12k.md): the plugin's planned long jump and the lava guard (lavaGuard.ts decide), offline. 11t's
// course drill (walkLegs11t.itest.ts "course"): on top of its own pillar in a ravine's dry slot 24 deep the plugin pressed
// forward+jump+sprint for its parkour over a gap of 3; without the guard the jump landed, with it the take-off was judged
// by its flight with every key let go after it ("would fall 25.3 to its death ... in 34 ticks"), held, the same plan made
// twice more, and the walk ended "unreachable". The owner's word (10c): a jump it surely lands is always allowed, no long
// jump under fire; 11j's: never into lava or a deadly fall by its own movement. The body's own physics (prismarine-physics
// as mineflayer moves the bot: testing/jumpLab.ts), the plugin's walk emulated as its monitorMovement presses the keys.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { goals, Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { guardJumpKind, leaveLongJumpsOut } from "./jumps";
import { installLavaGuard, type PlannedJumpKind } from "./lavaGuard";
import { keepOffLavaAndFire } from "./nav";
import { emulateWalk, labBot, labWorld, type LabWorld, type PhysicsBot } from "./testing/jumpLab";

/* eslint-disable @typescript-eslint/no-require-imports */
const mcData = require("minecraft-data")("1.21.11");
const AStar = require("mineflayer-pathfinder/lib/astar") as new (start: unknown, movements: Movements, goal: goals.Goal, timeout: number, tickTimeout: number) => { compute(): Planned };
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => unknown;
/* eslint-enable @typescript-eslint/no-require-imports */
type Planned = { status: string; path: Array<Vec3 & { parkour?: boolean }> };

const V = (x: number, y: number, z: number): Vec3 => new Vec3(x, y, z);
type Fill = (a: Vec3, b: Vec3, name: string) => void;

/**
 * The course's ravine turned onto z (the drill's x 9081 is z 0 here): the slot's floor at 125, open up to 149; the bot's
 * own pillar at z 0 from its bridge at 144 up to 149 (its feet at 150), the bridge back along z 1..5; the slot's far wall
 * from z -gap-1 on, its top at 149; the near wall from z 6 on.
 */
function slot(gap: number): (fill: Fill) => void {
  return (fill) => {
    fill(V(-10, 100, -30), V(10, 125, 30), "stone");
    fill(V(-10, 126, -30), V(10, 149, -gap - 1), "stone");
    fill(V(-10, 126, 6), V(10, 149, 30), "stone");
    fill(V(0, 144, 1), V(0, 144, 5), "cobblestone");
    fill(V(0, 144, 0), V(0, 149, 0), "cobblestone");
  };
}

interface Walked {
  end: Vec3;
  lowest: number;
  stops: string[];
  follows: number;
}

/** The plugin's walk from the pillar's top over the gap (its parkour landing, a node past it), the guard told `planned`. */
function walkOver(gap: number, z0: number, planned: PlannedJumpKind, guard = true): Walked {
  const { world, fill } = labWorld();
  slot(gap)(fill);
  const bot = labBot(world, V(0.5, 150, z0), 0);
  const g = guard ? installLavaGuard(bot, { hookEmit: false, jumpPlanned: () => planned }) : null;
  const stops: string[] = [];
  bot.on("lava_guard" as never, ((w: string) => stops.push(w)) as never);
  const nodes = [Object.assign(V(0.5, 150, -gap - 0.5), { parkour: true }), V(0.5, 150, -gap - 3.5)];
  const t = emulateWalk(bot, nodes, 80, { settle: () => g?.settle() });
  return { end: t.end, lowest: t.lowest, stops, follows: g ? g.stats().follows + g.stats().runUps : 0 };
}

test("12k the course's long jump off the bot's own pillar over the ravine's slot (24 deep, a gap of 3): the line's guard held its take-off as 11t's drill did (\"would fall 25.3 to its death ... in 34 ticks\"); planned long, its flight held to its landing, it goes across, as without the guard", () => {
  for (const z0 of [0.5, 0.2]) {
    const plugin = walkOver(3, z0, null, false);
    assert.ok(plugin.end.z < -3.5 && plugin.end.y === 150, `from ${z0}, no guard: across, ${plugin.end}`);
    const line = walkOver(3, z0, null);
    assert.ok(line.end.z > -0.35 && line.end.y === 150, `from ${z0}, no jump known: held on the pillar, ${line.end}`);
    assert.match(line.stops[0] ?? "", /forward\+jump\+sprint would fall 25\.3 to its death at 0,126,-3 in 34 ticks; every key let go, sneak held/);
    const fix = walkOver(3, z0, "long");
    assert.ok(fix.end.z < -3.5 && fix.end.y === 150 && fix.lowest >= 149.9, `from ${z0}, the long jump known: across, ${fix.end}, lowest ${fix.lowest}`);
    assert.equal(fix.stops.length, 0, `no stop: ${fix.stops.join(" / ")}`);
    assert.ok(fix.follows > 0, "let through by the follow-through of its flight");
  }
});

/** A program's keys on the pillar's top: forward (and sprint) toward the gap, the jump pressed once at the rim. */
function programJump(gap: number, sprint: boolean, planned: PlannedJumpKind, guard = true): Walked {
  const { world, fill } = labWorld();
  slot(gap)(fill);
  const bot: PhysicsBot = labBot(world, V(0.5, 150, 0.5), 0);
  const g = guard ? installLavaGuard(bot, { hookEmit: false, jumpPlanned: () => planned }) : null;
  const stops: string[] = [];
  bot.on("lava_guard" as never, ((w: string) => stops.push(w)) as never);
  let lowest = 150;
  let took = false;
  for (let i = 0; i < 60; i++) {
    bot.tick();
    lowest = Math.min(lowest, bot.entity.position.y);
    took ||= !bot.entity.onGround && bot.entity.velocity.y > 0;
    bot.setControlState("forward", true);
    bot.setControlState("sprint", sprint);
    bot.setControlState("jump", !took && bot.entity.onGround && bot.entity.position.z < 0.25);
    g?.settle();
  }
  return { end: bot.entity.position.clone(), lowest, stops, follows: g ? g.stats().follows + g.stats().runUps : 0 };
}

test("12k a planned long jump that falls short with its keys held to the end (a walk's jump over the gap of 3, no sprint; a sprint's over a gap of 4): held at its take-off, every key let go, never into the slot", () => {
  for (const [gap, sprint] of [[3, false], [4, true]] as const) {
    const r = programJump(gap, sprint, "long");
    assert.ok(r.end.y === 150 && r.end.z > -0.35 && r.lowest >= 149.9, `gap ${gap}${sprint ? " sprinting" : ""}: on the pillar, ${r.end}, lowest ${r.lowest}`);
    assert.match(r.stops[0] ?? "", /would fall .* to its death/, `gap ${gap}: a stop said`);
    const none = programJump(gap, sprint, "long", false);
    assert.ok(none.lowest < 130, `gap ${gap}, no guard: the jump falls into the slot (lowest ${none.lowest})`);
  }
  // The same sprint-jump over the gap of 3 lands: let through.
  const lands = programJump(3, true, "long");
  assert.ok(lands.end.z < -3.5 && lands.end.y === 150 && lands.lowest >= 149.9, `the sprint over 3: across, ${lands.end}`);
  assert.equal(lands.stops.length, 0);
});

test("12k under fire or in a fight's moves no long jump is planned for the guard (jumps.ts guardJumpKind, 10c's rules): its take-off judged by its let-go and held; a simple jump always", () => {
  assert.equal(guardJumpKind({ simple: false }, null), "long");
  assert.equal(guardJumpKind({ simple: false }, "an arrow coming at it"), null);
  assert.equal(guardJumpKind({ simple: false }, "a zombie 3.1 off"), null);
  assert.equal(guardJumpKind({ simple: false }, null, "simple"), null);
  assert.equal(guardJumpKind({ simple: true }, "an arrow coming at it"), "simple");
  assert.equal(guardJumpKind({ simple: true }, null, "simple"), "simple");
  assert.equal(guardJumpKind(null, null), null);
  // What the guard is told under fire (none): the course's jump held on the pillar.
  const fire = walkOver(3, 0.5, guardJumpKind({ simple: false }, "an arrow coming at it"));
  assert.ok(fire.end.z > -0.35 && fire.end.y === 150 && fire.stops.length >= 1, `under fire: held, ${fire.end}`);
});

test("12k a planned long jump over lava stays held at its rim (10c: no long jump over a column down to lava; its let-go falls into the lava): the follow-through of its flight is only for a fall", () => {
  const { world, fill } = labWorld();
  fill(V(-20, 0, -20), V(20, 0, 20), "stone");
  fill(V(-20, 1, -20), V(20, 1, 20), "lava");
  fill(V(-2, 2, 0), V(2, 2, 8), "stone");
  fill(V(-2, 2, -8), V(2, 2, -4), "stone");
  const bot = labBot(world, V(0.5, 3, 6.5), 0);
  const g = installLavaGuard(bot, { hookEmit: false, jumpPlanned: () => "long" });
  const stops: string[] = [];
  bot.on("lava_guard" as never, ((w: string) => stops.push(w)) as never);
  const track = emulateWalk(bot, [V(0.5, 3, 0.5), Object.assign(V(0.5, 3, -3.5), { parkour: true }), V(0.5, 3, -6.5)], 80, { settle: () => g.settle() });
  assert.ok(track.end.z > -0.35 && track.end.y === 3, `held at the rim: ${track.end}`);
  assert.ok(stops.length >= 1 && /would touch the lava/.test(stops[0]), stops.join(" / "));
});

// ---- the replan without the long jumps (nav.ts runGoal, jumps.ts leaveLongJumpsOut) --------------------------------------

function plannerBot(world: LabWorld, at: Vec3): Bot {
  return {
    registry: mcData,
    version: "1.21.11",
    health: 20,
    entity: { id: 1, position: at.clone(), velocity: new Vec3(0, 0, 0), effects: {}, onGround: true, height: 1.8, width: 0.6, eyeHeight: 1.62 },
    entities: {},
    game: { minY: -64, height: 384, dimension: "minecraft:overworld" },
    inventory: { items: () => [], slots: [] },
    world,
    blockAt: (p: Vec3) => world.getBlock(p),
    on: () => undefined,
    once: () => undefined,
    pathfinder: { bestHarvestTool: () => null, isMoving: () => false }
  } as unknown as Bot;
}

test("12k a walk held at its long jump is planned again without it (jumps.ts leaveLongJumpsOut): over the slot's gap of 3 the plan's way is the long jump; left out, no jump longer than a simple one (here no way: nothing to dig or build with); given back, the long jump again", () => {
  const { world, fill } = labWorld();
  slot(3)(fill);
  fill(V(-10, 126, 1), V(10, 149, 5), "stone");
  const from = V(0, 150, 3);
  const bot = plannerBot(world, from);
  const m = new Movements(bot);
  m.canDig = false;
  m.allowSprinting = true;
  m.allowParkour = true;
  m.allow1by1towers = false;
  m.maxDropDown = 4;
  (m as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks = [];
  keepOffLavaAndFire(bot, m);
  const plan = (): Planned => new AStar(new Move(from.x, from.y, from.z, 0, 0), m, new goals.GoalBlock(0, 150, -7), 4000, 4000).compute();
  const longest = (r: Planned): number => {
    let most = 0;
    for (let i = 0; i < r.path.length; i++) {
      const a = i === 0 ? from : r.path[i - 1];
      if (r.path[i].parkour) most = Math.max(most, Math.abs(r.path[i].z - a.z));
    }
    return most;
  };
  const before = plan();
  assert.equal(before.status, "success");
  assert.equal(longest(before), 4, "the long jump over the gap of 3");
  const back = leaveLongJumpsOut(m);
  const without = plan();
  assert.ok(without.status !== "success" || longest(without) <= 2, `no long jump: ${without.status} ${without.path.map((n) => `${n.x},${n.y},${n.z}${n.parkour ? "j" : ""}`).join(" ")}`);
  assert.notEqual(without.status, "success", "no other way here");
  back();
  assert.equal((m as unknown as { jumpLimit?: string }).jumpLimit, undefined, "its own limit as it was (none)");
  assert.equal(longest(plan()), 4, "the long jump again");
  // A fight's movements keep their own limit.
  const fight = m as unknown as { jumpLimit?: string };
  fight.jumpLimit = "simple";
  leaveLongJumpsOut(m)();
  assert.equal(fight.jumpLimit, "simple");
});

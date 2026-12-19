// Round 11j (docs/phases/11j.md): the lava guard (lavaGuard.ts) on synthetic worlds and on z10t-s6's delta, without a
// server: the body's own physics (prismarine-physics as mineflayer moves the bot: testing/jumpLab.ts), the plugin's walk
// emulated as its monitorMovement presses the keys, or a program's keys; the guard's decision at the end of each tick.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { boxInLava } from "./lavaFlow";
import { holdTheDriftAtEdges, keepStepsOnTheirLanding } from "./nav";
import { allowLavaTouch, brakeKeys, fallKills, inEndPortal, installLavaGuard, kindsOf, lavaTouchAt, lavaWithinReach, reachOf, stateLookup, type GuardOptions, type LavaGuard } from "./lavaGuard";
import { setReacting } from "./reacting";
import { emulateWalk, labBot, labWorld, type PhysicsBot } from "./testing/jumpLab";
import { readSite } from "./testing/siteFixture";
import { siteWorld } from "./testing/siteWorld";

/* eslint-disable @typescript-eslint/no-require-imports */
const PluginPhysics = require("mineflayer-pathfinder/lib/physics.js") as new (bot: unknown) => {
  canStraightLine(path: Vec3[], sprint?: boolean): boolean;
  canSprintJump(path: Vec3[], jumpAfter?: number): boolean;
  canWalkJump(path: Vec3[], jumpAfter?: number): boolean;
};
/* eslint-enable @typescript-eslint/no-require-imports */

const V = (x: number, y: number, z: number): Vec3 => new Vec3(x, y, z);
type Fill = (a: Vec3, b: Vec3, name: string) => void;
type Set1 = (p: Vec3, name: string) => void;

interface Lab {
  bot: PhysicsBot;
  guard: LavaGuard | null;
  stops: string[];
  /** Ticks the box was in lava (the server's test, lavaFlow.boxInLava), and the first place. */
  touched: { ticks: number; first: Vec3 | null };
  /** After a tick (the physics' move), the steering's keys (`keys`), then the guard's decision; the touch looked at. */
  run(ticks: number, keys?: (bot: PhysicsBot, i: number) => void): void;
  /** The keys the physics moves by (the guard's), as the lab's bot keeps them. */
  real(): string;
}

function lab(build: (fill: Fill, set: Set1) => void, at: Vec3, yaw: number, guard = true, extra: Record<string, unknown> = {}, options: GuardOptions = {}): Lab {
  const { world, fill, set } = labWorld();
  build(fill, set);
  const bot = labBot(world, at, yaw, extra);
  const realKeys = (bot as unknown as { controlState: Record<string, boolean> }).controlState;
  const realView = { ...realKeys };
  const realState = (): Record<string, boolean> => {
    for (const k of Object.keys(realView)) realView[k] = bot.getControlState(k as never);
    return realView;
  };
  const rawGet = bot.getControlState.bind(bot);
  const g = guard ? installLavaGuard(bot, { hookEmit: false, ...options }) : null;
  const stops: string[] = [];
  bot.on("lava_guard" as never, ((w: string) => stops.push(w)) as never);
  const touched = { ticks: 0, first: null as Vec3 | null };
  const lookup = (p: Vec3) => world.getBlock(p);
  return {
    bot,
    guard: g,
    stops,
    touched,
    run(ticks, keys) {
      for (let i = 0; i < ticks; i++) {
        bot.tick();
        if (boxInLava(lookup as never, bot.entity.position)) {
          touched.ticks++;
          touched.first ??= bot.entity.position.clone();
        }
        keys?.(bot, i);
        g?.settle();
      }
    },
    real: () => {
      void realState;
      return (["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const).filter((k) => rawGet(k)).join("+") || "-";
    }
  };
}

const floor: (fill: Fill, y?: number) => void = (fill, y = 0) => fill(V(-20, y, -20), V(20, y, 20), "stone");

test("11j lavaTouchAt: the server's test by state ids, as lavaFlow.boxInLava, about a source, flowing lava and a falling column", () => {
  const { world, fill, set } = labWorld();
  floor(fill);
  set(V(0, 1, 0), "lava");
  set(V(3, 1, 0), "lava[level=7]");
  set(V(6, 1, 0), "lava[level=3]");
  set(V(9, 1, 0), "lava[level=8]");
  set(V(9, 2, 0), "lava[level=8]");
  const bot = labBot(world, V(0.5, 1, 0.5), 0);
  const at = stateLookup(bot);
  const k = kindsOf(bot.registry);
  let compared = 0;
  for (let x = -1; x <= 11; x += 0.05) {
    for (const y of [0.95, 1, 1.05, 1.11, 1.12, 1.5, 1.88, 1.89, 1.9, 2.5]) {
      for (const z of [-0.35, -0.3, -0.29, 0, 0.5, 1.29, 1.3, 1.31]) {
        const p = { x, y, z };
        assert.equal(lavaTouchAt(at, k, p) !== null, boxInLava((q) => world.getBlock(q) as never, p), `at ${x.toFixed(2)},${y},${z}`);
        compared++;
      }
    }
  }
  assert.ok(compared > 8000);
});

test("11j lavaWithinReach: lava at the body's level within the reach; lava under an open column; not lava under the floor", () => {
  const { world, fill, set } = labWorld();
  floor(fill, 0);
  fill(V(-20, -10, -20), V(20, -10, 20), "lava");
  set(V(3, 1, 0), "lava");
  set(V(-4, 0, 0), "air");
  const bot = labBot(world, V(0.5, 1, 0.5), 0);
  const at = stateLookup(bot);
  const k = kindsOf(bot.registry);
  assert.equal(lavaWithinReach(at, k, V(0.5, 1, 0.5), 2), false, "the lava cell 2.5 off, the sea under the floor");
  assert.equal(lavaWithinReach(at, k, V(0.5, 1, 0.5), 3), true, "the lava cell within 3");
  assert.equal(lavaWithinReach(at, k, V(-1.5, 1, 2.5), 3), true, "the hole at (-4, 0, 0) down to the sea within 3");
  assert.equal(lavaWithinReach(at, k, V(-1.5, 1, 8.5), 3), false);
  assert.ok(reachOf(0, false) < 1 && reachOf(0.15, true) > 2 && reachOf(0.3, true) < 6, "the reach: the box, a tick's keys and the speed's coast");
});

test("11j the vanilla stop: a sprint let go coasts 0.33 blocks in 7 ticks (a walk 0.26), the look-ahead the guard follows; the back key stops sooner", () => {
  const coast = (keys: Record<string, boolean>, after: Record<string, boolean>): { on: number; ticks: number } => {
    const l = lab((fill) => floor(fill), V(0.5, 1, 15.5), 0, false);
    for (const [c, s] of Object.entries(keys)) l.bot.setControlState(c as never, s);
    l.run(30);
    const z0 = l.bot.entity.position.z;
    l.bot.clearControlStates();
    for (const [c, s] of Object.entries(after)) l.bot.setControlState(c as never, s);
    let ticks = 0;
    for (; ticks < 40; ticks++) {
      l.run(1);
      if (after.back && l.bot.entity.velocity.z >= 0) l.bot.setControlState("back", false);
      if (Math.hypot(l.bot.entity.velocity.x, l.bot.entity.velocity.z) < 0.003) break;
    }
    return { on: z0 - l.bot.entity.position.z, ticks: ticks + 1 };
  };
  const sprint = coast({ forward: true, sprint: true }, {});
  const walk = coast({ forward: true }, {});
  const sneak = coast({ forward: true, sprint: true }, { sneak: true });
  const back = coast({ forward: true, sprint: true }, { back: true });
  assert.ok(Math.abs(sprint.on - 0.333) < 0.01 && sprint.ticks <= 8, `sprint: ${sprint.on.toFixed(3)} in ${sprint.ticks}`);
  assert.ok(Math.abs(walk.on - 0.256) < 0.01, `walk: ${walk.on.toFixed(3)}`);
  assert.ok(Math.abs(sneak.on - sprint.on) < 0.01, `sneak does not brake on flat ground: ${sneak.on.toFixed(3)}`);
  assert.ok(back.on < 0.1, `back: ${back.on.toFixed(3)}`);
  assert.deepEqual(brakeKeys({ x: 0, z: -0.15 }, 0), { forward: false, back: true, left: false, right: false, jump: false, sprint: false, sneak: false });
  assert.equal(brakeKeys({ x: 0.15, z: 0 }, 0).left, true, "moving east facing north: left brakes it");
});

test("11j a program's sprint at a pool level with the floor: the keys let go at the last tick, the box stops short of the lava, said once", () => {
  for (const sprint of [false, true]) {
    for (const z0 of [5.5, 5.3, 5.1, 4.9]) {
      const l = lab((fill) => {
        floor(fill);
        fill(V(-3, 1, -4), V(3, 1, -8), "lava");
      }, V(0.5, 1, z0), 0);
      l.run(60, (bot) => {
        bot.setControlState("forward", true);
        bot.setControlState("sprint", sprint);
      });
      assert.equal(l.touched.ticks, 0, `sprint ${sprint} from ${z0}: never in the lava (${l.touched.first})`);
      const front = l.bot.entity.position.z - 0.3;
      assert.ok(front > -3 && front < -2.4, `sprint ${sprint} from ${z0}: stopped at the shore, the box's front ${front.toFixed(3)}`);
      assert.equal(l.bot.getControlState("forward"), true, "the program's key stays its own");
      assert.match(l.real(), /^sneak$/);
      assert.equal(l.stops.length, 1, l.stops.join(" | "));
      assert.match(l.stops[0], /forward.* would touch the lava at -?\d,1,-4/);
    }
  }
});

test("11j the plugin's walk along a shore (lava level with the floor, the box 0.2 from it) and to a node beside a lava cell: never held, never in the lava", () => {
  const l = lab((fill) => {
    floor(fill);
    fill(V(1, 1, -10), V(3, 1, 10), "lava");
  }, V(0.5, 1, 9.5), 0);
  const track = emulateWalk(l.bot, [V(0.5, 1, 5.5), V(0.5, 1, 0.5), V(0.5, 1, -5.5), V(0.5, 1, -9.5)], 80, { settle: () => l.guard?.settle() });
  assert.equal(track.left, 0, "walked");
  assert.equal(l.stops.length, 0, l.stops.join(" | "));
  const stats = l.guard!.stats();
  assert.ok(stats.checks > 30 && stats.vetoes === 0, JSON.stringify(stats));
  assert.ok(stats.simulated / Math.max(1, stats.checks - stats.gated) < 20, `ticks followed a decision: ${JSON.stringify(stats)}`);
});

test("11j no lava within reach: nothing followed (the gate), the walk as without the guard", () => {
  const l = lab((fill) => floor(fill), V(0.5, 1, 15.5), 0);
  const a = emulateWalk(l.bot, [V(0.5, 1, -15.5)], 200, { settle: () => l.guard?.settle() });
  const b = lab((fill) => floor(fill), V(0.5, 1, 15.5), 0, false);
  const bt = emulateWalk(b.bot, [V(0.5, 1, -15.5)], 200);
  assert.equal(a.end.z, bt.end.z);
  const stats = l.guard!.stats();
  assert.equal(stats.simulated, 0, JSON.stringify(stats));
  assert.equal(stats.gated, stats.checks);
});

/** A floor at y 2 (feet 3) over lava at y 1: from z 8 to `near`, a gap of `gap` cells, then floor again for 5. */
function gapOverLava(gap: number): (fill: Fill) => void {
  return (fill) => {
    fill(V(-20, 0, -20), V(20, 0, 20), "stone");
    fill(V(-20, 1, -20), V(20, 1, 20), "lava");
    fill(V(-2, 2, 0), V(2, 2, 8), "stone");
    fill(V(-2, 2, -gap - 5), V(2, 2, -gap - 1), "stone");
  };
}

test("11j over a gap of one over lava: the plugin's walk gets across (a sprint over it on the ground, as vanilla's, held through by the follow-through; or its jump), never in the lava; a walk off the rim at a walk's speed is held", () => {
  for (const z0 of [6.5, 4.5, 2.5, 0.5]) {
    const l = lab(gapOverLava(1), V(0.5, 3, z0), 0);
    const nodes = [V(0.5, 3, 0.5), Object.assign(V(0.5, 3, -1.5), { parkour: true }), V(0.5, 3, -4.5)];
    const track = emulateWalk(l.bot, nodes, 80, { settle: () => l.guard?.settle() });
    assert.equal(l.touched.ticks, 0);
    assert.equal(track.left, 0, `from ${z0}: over the gap, ${track.end}`);
    assert.ok(track.lowest > 2.5, `from ${z0}: never down into the gap (lowest ${track.lowest.toFixed(2)})`);
  }
  // A walk (no sprint) off the rim: it does not reach the far side on the ground; held at the rim.
  const w = lab(gapOverLava(1), V(0.5, 3, 2.5), 0);
  w.run(60, (bot) => bot.setControlState("forward", true));
  assert.equal(w.touched.ticks, 0);
  assert.ok(w.bot.entity.position.z > -0.35 && w.bot.entity.position.y === 3, `held at the rim: ${w.bot.entity.position}`);
});

test("11j a planned simple jump over lava, up one, the steering jumping only at the rim: with the plan's jump known the run-up and the take-off are let through (the flight held to its landing), without it the take-off is held (its flight with the keys let go comes down in the lava)", () => {
  const place = (fill: Fill): void => {
    fill(V(-20, 0, -20), V(20, 0, 20), "stone");
    fill(V(-20, 1, -20), V(20, 1, 20), "lava");
    fill(V(-2, 2, 0), V(2, 2, 8), "stone");
    fill(V(-2, 2, -6), V(2, 3, -2), "stone");
  };
  const run = (planned: boolean, z0: number): { touched: number; end: Vec3; helped: number } => {
    const { world, fill } = labWorld();
    place(fill);
    const bot = labBot(world, V(0.5, 3, z0), 0);
    const g = installLavaGuard(bot, { hookEmit: false, jumpPlanned: () => (planned ? "simple" : null) });
    const lookup = (p: Vec3) => world.getBlock(p);
    let touched = 0;
    let took = false;
    for (let i = 0; i < 60; i++) {
      bot.tick();
      if (boxInLava(lookup as never, bot.entity.position)) touched++;
      took ||= !bot.entity.onGround && bot.entity.velocity.y > 0;
      const p = bot.entity.position;
      bot.setControlState("forward", p.z > -4);
      bot.setControlState("sprint", p.z > -4);
      bot.setControlState("jump", !took && bot.entity.onGround && p.z < -0.05);
      g.settle();
    }
    return { touched, end: bot.entity.position.clone(), helped: g.stats().runUps + g.stats().follows };
  };
  for (const z0 of [6.5, 4.5, 2.5]) {
    const up = run(true, z0);
    assert.equal(up.touched, 0);
    assert.ok(up.end.y === 4 && up.end.z < -2, `from ${z0}: up on the far floor, ${up.end}`);
    assert.ok(up.helped > 0, "let through by the run-up or the take-off held through its flight");
    const held = run(false, z0);
    assert.equal(held.touched, 0);
    assert.ok(held.end.y === 3 && held.end.z > -0.31, `from ${z0}, the jump not known: held at the rim, ${held.end}`);
  }
});

test("11j a long jump over lava (a gap of three): it lands only with its keys held to the end; never taken, held at the rim, a stop said", () => {
  const l = lab(gapOverLava(3), V(0.5, 3, 6.5), 0);
  const nodes = [V(0.5, 3, 0.5), Object.assign(V(0.5, 3, -3.5), { parkour: true }), V(0.5, 3, -6.5)];
  const track = emulateWalk(l.bot, nodes, 80, { settle: () => l.guard?.settle() });
  assert.equal(l.touched.ticks, 0);
  assert.ok(track.left >= 2 && track.end.z > -0.35 && track.end.y === 3, `held at the rim: ${track.end}`);
  assert.ok(l.stops.length >= 1 && /would touch the lava/.test(l.stops[0]));
  assert.ok(l.guard!.blocking(), "the stop is the walk's to end");
  // The jump itself, a sprint-jump from the rim with its keys let go after the take-off: in the lava.
  const without = lab(gapOverLava(3), V(0.5, 3, 4.5), 0, false);
  let took = false;
  without.run(40, (bot) => {
    took ||= !bot.entity.onGround;
    bot.setControlState("forward", !took);
    bot.setControlState("sprint", !took);
    bot.setControlState("jump", !took && bot.entity.position.z < 0.45);
  });
  assert.ok(without.touched.ticks > 0, "the long jump with its keys let go in the air comes down in the lava");
});

test("11j a ledge over the lava sea: the step off it held (the line's walk fell into the sea), the drift off it with no key held by sneak", () => {
  const ledge = (fill: Fill): void => {
    fill(V(-20, 0, -20), V(20, 0, 20), "lava");
    fill(V(-3, 1, 0), V(3, 10, 8), "stone");
  };
  const walkOff = (bot: PhysicsBot): void => {
    bot.setControlState("forward", true);
    bot.setControlState("sprint", true);
  };
  const l = lab(ledge, V(0.5, 11, 6.5), 0);
  l.run(80, walkOff);
  assert.equal(l.touched.ticks, 0);
  assert.ok(l.bot.entity.position.y === 11 && l.bot.entity.position.z > -0.3, `on the ledge: ${l.bot.entity.position}`);
  const none = lab(ledge, V(0.5, 11, 6.5), 0, false);
  none.run(80, walkOff);
  assert.ok(none.touched.ticks > 0, "without the guard: into the sea");
  // A drift: at the rim at a sprint's speed, no key held.
  const d = lab(ledge, V(0.5, 11, 0.2), 0);
  d.bot.entity.velocity.z = -0.15;
  d.run(30);
  assert.equal(d.touched.ticks, 0);
  assert.equal(d.bot.entity.position.y, 11);
});

/**
 * 11e's flip, on a synthetic place: a floor (z >= 0), a gap at z -1 over lava, a strip one deep at z -2, past it at z -3
 * a column open down to lava. A jump north onto the strip, the keys turned back south (toward the take-off) `flip` ticks
 * into the flight (a plan replaced in the flight).
 */
function flip(guard: boolean, z0: number, at: number): { touched: number; end: Vec3; stops: string[] } {
  const l = lab((fill) => {
    fill(V(-20, 0, -20), V(20, 0, 20), "stone");
    fill(V(-20, 1, -20), V(20, 1, 20), "lava");
    fill(V(-2, 2, 0), V(2, 2, 6), "stone");
    fill(V(-2, 2, -2), V(2, 2, -2), "stone");
  }, V(0.5, 3, z0), 0, guard);
  let took = -1;
  l.run(30, (bot, i) => {
    if (took < 0 && !bot.entity.onGround && bot.entity.velocity.y > 0) took = i;
    const turned = took >= 0 && i >= took + at;
    bot.entity.yaw = turned ? Math.PI : 0;
    bot.setControlState("forward", true);
    bot.setControlState("sprint", !turned);
    bot.setControlState("jump", took < 0 && bot.entity.position.z < 0.45);
  });
  return { touched: l.touched.ticks, end: l.bot.entity.position.clone(), stops: l.stops };
}

test("11j the jump's arc: a jump onto a strip one deep with lava past it, its keys turned back in the flight (11e's case): the line's way into the lava, the guard's down clear", () => {
  let lineIn = 0;
  for (const z0 of [1.5, 2.5]) {
    for (let at = 1; at <= 10; at++) {
      const line = flip(false, z0, at);
      if (line.touched > 0) lineIn++;
      const fix = flip(true, z0, at);
      assert.equal(fix.touched, 0, `from ${z0}, turned at +${at}: ${fix.end} ${fix.stops.join(" | ")}`);
    }
  }
  assert.ok(lineIn > 0, "some of the turned flights come down in the lava without the guard");
});

const DELTA = readSite("11e-z10t-delta");
let deltaWorld: ReturnType<typeof siteWorld> | null = null;
const delta = (): ReturnType<typeof siteWorld> => (deltaWorld ??= siteWorld(DELTA, (_x, y) => (y < DELTA.kept.y0 ? "minecraft:basalt[axis=y]" : "minecraft:air"), 1));

/**
 * 11e's walk in (deltaLava11e.test jumpBack): the plugin's jump south over the gap onto the strip, the plan replaced `swap`
 * ticks into its flight; the line's step guard and drift hold on as in 11e's lab (not 11e's keeper), this round's guard
 * after them or not. Followed to rest after the landing.
 */
function deltaJump(z0: number, swap: number, guard: boolean): { lava: Vec3 | null; end: Vec3 } {
  const bot = labBot(delta() as never, V(-594.39, 53, z0), Math.PI, { game: { dimension: "minecraft:the_nether" } });
  const g = guard ? installLavaGuard(bot, { hookEmit: false }) : null;
  const drift = holdTheDriftAtEdges(bot);
  const stepHold = keepStepsOnTheirLanding(bot, () => 4, () => drift.holding());
  const helper = new PluginPhysics(bot);
  let path: Vec3[] = [Object.assign(V(-594.5, 53, -1925.5), { parkour: true })];
  let tookOff = -1;
  let lava: Vec3 | null = null;
  const lookup = (p: Vec3) => delta().getBlock(p);
  for (let i = 0; i < 60; i++) {
    bot.tick();
    const e = bot.entity;
    if (tookOff < 0 && !e.onGround && e.velocity.y > 0) tookOff = i;
    if (swap >= 0 && tookOff >= 0 && i === tookOff + swap) path = [V(-593.5, 53, -1927.5)];
    if (!lava && boxInLava(lookup as never, e.position)) lava = e.position.clone();
    if (tookOff >= 0 && i > tookOff + 1 && e.onGround && Math.hypot(e.velocity.x, e.velocity.z) < 0.003) break;
    if (path.length > 0) {
      const p = e.position;
      let dx = path[0].x - p.x;
      let dz = path[0].z - p.z;
      if (Math.abs(dx) <= 0.35 && Math.abs(dz) <= 0.35 && Math.abs(path[0].y - p.y) < 1) {
        path.shift();
        if (path.length === 0) bot.clearControlStates();
        else {
          dx = path[0].x - p.x;
          dz = path[0].z - p.z;
        }
      }
      if (path.length > 0) {
        e.yaw = Math.atan2(-dx, -dz);
        bot.setControlState("forward", true);
        bot.setControlState("jump", false);
        if (helper.canStraightLine(path, true)) bot.setControlState("sprint", true);
        else if (helper.canSprintJump(path)) {
          bot.setControlState("jump", true);
          bot.setControlState("sprint", true);
        } else if (helper.canStraightLine(path)) bot.setControlState("sprint", false);
        else if (helper.canWalkJump(path)) {
          bot.setControlState("jump", true);
          bot.setControlState("sprint", false);
        } else {
          bot.setControlState("forward", false);
          bot.setControlState("sprint", false);
        }
      }
    }
    stepHold();
    drift();
    g?.settle();
  }
  return { lava, end: bot.entity.position.clone() };
}

test("11j z10t-s6's delta cell (11e): the jump back over the gap with its plan replaced 1 to 10 ticks into the flight, four take-offs: the guard alone keeps every way out of the lava (the line's own code without its guards: in the gap's lava at +3 from -1927.6)", () => {
  const bare = deltaJump(-1927.6, 3, false);
  assert.ok(bare.lava, `without a guard: in the lava, ${bare.end}`);
  for (const z0 of [-1927.8, -1927.7, -1927.6, -1927.5]) {
    for (const swap of [-1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      const r = deltaJump(z0, swap, true);
      assert.equal(r.lava, null, `from ${z0}, replaced at +${swap}: ${r.end}`);
    }
  }
});

test("11j the key API: the steering's keys are its own (set, read, cleared); the physics' are the guard's; a jump held back takes its queue with it", () => {
  const l = lab((fill) => {
    floor(fill);
    fill(V(-3, 1, -1), V(3, 1, -4), "lava");
  }, V(0.5, 1, 0.5), 0);
  l.bot.setControlState("forward", true);
  l.bot.setControlState("jump", true);
  l.bot.setControlState("sprint", true);
  assert.equal(l.bot.controlState.forward, true);
  assert.equal(l.bot.getControlState("jump"), true);
  l.guard!.settle();
  assert.equal(l.real(), "sneak", "held back: the box's front 0.2 from the lava");
  assert.equal((l.bot as unknown as { jumpQueued: boolean }).jumpQueued, false);
  l.bot.clearControlStates();
  assert.equal(l.bot.controlState.forward, false);
  l.guard!.settle();
  assert.equal(l.real(), "-");
  // South, away from the lava: let through.
  l.bot.entity.yaw = Math.PI;
  l.bot.controlState.forward = true;
  l.guard!.settle();
  assert.equal(l.real(), "forward");
});

test("11j keys set between two ticks are decided before the next (a microtask): a program's forward toward lava never reaches the physics", async () => {
  const { world, fill } = labWorld();
  floor(fill);
  fill(V(-3, 1, -1), V(3, 1, -4), "lava");
  const bot = labBot(world, V(0.5, 1, 0.5), 0);
  const rawGet = bot.getControlState.bind(bot);
  installLavaGuard(bot, { hookEmit: false, between: true });
  bot.setControlState("forward", true);
  assert.equal(rawGet("forward"), false, "not yet given");
  await Promise.resolve();
  assert.equal(rawGet("forward"), false, "decided: held back");
  assert.equal(rawGet("sneak"), true);
});

test("11j the named exceptions: in lava now, escape_lava steering just out of it, told on purpose, a push under way: the keys go through; escape_lava out of the lava for longer is guarded", () => {
  const build = (fill: Fill): void => {
    floor(fill);
    fill(V(-3, 1, -1), V(3, 1, -4), "lava");
  };
  const client = new EventEmitter();
  const l = lab(build, V(0.5, 1, 0.5), 0, true, { _client: client });
  const press = (): string => {
    l.bot.setControlState("forward", true);
    l.guard!.settle();
    const r = l.real();
    l.bot.clearControlStates();
    l.guard!.settle();
    return r;
  };
  assert.equal(press(), "sneak");
  const undo = allowLavaTouch(l.bot, "a test");
  assert.equal(l.guard!.except(), "told");
  assert.equal(press(), "forward");
  undo();
  // escape_lava out of the lava for longer than its grace: guarded (never back in).
  setReacting(l.bot, "escape_lava");
  assert.equal(press(), "sneak");
  setReacting(l.bot, null);
  l.bot.entity.velocity.x = 0.4;
  client.emit("entity_velocity", { entityId: 1 });
  l.bot.entity.velocity.x = 0;
  assert.equal(l.guard!.except(), "pushed");
  assert.equal(press(), "forward");
  const inside = lab(build, V(0.5, 1, -1.5), 0);
  assert.equal(inside.guard!.except(), "in_lava");
  // Out of it onto the floor (the escape's step), escape_lava steering: its own for ESCAPE_GRACE_MS.
  setReacting(inside.bot, "escape_lava");
  inside.bot.entity.position.z = 0.5;
  assert.equal(inside.guard!.except(), "escape_lava");
  setReacting(inside.bot, null);
});

// ---- 11j widened: a fall that kills, the void; the announced drop; the end portal ------------------------------------

/** A tower `h` high (its top at y h, the feet at h + 1) beside the ground at y 0; the walk east off it. */
function tower(h: number, ground = "stone"): (fill: Fill) => void {
  return (fill) => {
    fill(V(-20, 0, -20), V(20, 0, 20), ground);
    fill(V(-1, 1, -1), V(1, h, 1), "stone");
  };
}
const walkEast = (bot: PhysicsBot): void => {
  bot.entity.yaw = -Math.PI / 2;
  bot.setControlState("forward", true);
  bot.setControlState("sprint", true);
};

test("11j a walk off a tower: held when the fall would kill at the body's health (a fall of 30 at 20, of 10 at 6), let through when it would not (10 at 20); the fall rule as vanilla's", () => {
  const rule = { health: 20, reduction: 0, minY: -64, fallen: 0 };
  assert.equal(fallKills(rule, 22, "stone"), false, "19 at 20");
  assert.equal(fallKills(rule, 23, "stone"), true, "20 at 20");
  assert.equal(fallKills(rule, 30, "hay_block"), false, "hay takes 80% off");
  assert.equal(fallKills({ ...rule, reduction: 0.48 }, 30, "stone"), false, "Feather Falling IV: 27 less 48%");
  const run = (h: number, health: number): { y: number; stops: string[] } => {
    const l = lab(tower(h), V(0.5, h + 1, 0.5), -Math.PI / 2, true, { health });
    l.run(80, walkEast);
    return { y: l.bot.entity.position.y, stops: l.stops };
  };
  const high = run(30, 20);
  assert.equal(high.y, 31, `held on the tower: ${high.y}`);
  assert.match(high.stops[0] ?? "", /would fall 30[.]\d to its death at/);
  const low = run(10, 20);
  assert.equal(low.y, 1, `walked off, down on the ground: ${low.y}`);
  const weak = run(10, 6);
  assert.equal(weak.y, 11, `held at health 6: ${weak.y}`);
});

test("11j Feather Falling on the boots counts: a fall of 20 at health 12 (17 bare) let through with Feather Falling IV (17 less 48%)", () => {
  const boots = { name: "diamond_boots", enchants: [{ name: "feather_falling", lvl: 4 }] };
  const slots: unknown[] = [];
  slots[8] = boots;
  const bare = lab(tower(20), V(0.5, 21, 0.5), -Math.PI / 2, true, { health: 12 });
  bare.run(80, walkEast);
  assert.equal(bare.bot.entity.position.y, 21);
  const shod = lab(tower(20), V(0.5, 21, 0.5), -Math.PI / 2, true, { health: 12, inventory: { slots } });
  shod.run(80, walkEast);
  assert.equal(shod.bot.entity.position.y, 1);
});

test("11j the void: off an island's rim in the End (the world's floor at 0), held; at full health too", () => {
  const island = (fill: Fill): void => fill(V(-3, 50, -3), V(3, 50, 3), "end_stone");
  const l = lab(island, V(0.5, 51, 0.5), -Math.PI / 2, true, { game: { dimension: "minecraft:the_end", minY: 0 } });
  l.run(80, walkEast);
  assert.equal(l.bot.entity.position.y, 51);
  assert.match(l.stops[0] ?? "", /would fall into the void at/);
});

test("11j a drop announced (drops.ts takeDrop: the fall reflex told) is let through, though the fall would kill; lava never", () => {
  let announced = true;
  const l = lab(tower(30), V(0.5, 31, 0.5), -Math.PI / 2, true, {}, { dropAnnounced: () => announced });
  // The fall reflex takes the announcement when it takes the fall (fallBreak.ts): the drop stays the body's to its landing.
  l.run(80, (bot) => {
    if (bot.entity.position.y > 2) walkEast(bot);
    else bot.clearControlStates();
    if (!bot.entity.onGround) announced = false;
  });
  assert.equal(l.bot.entity.position.y, 1, "the drop taken");
  assert.deepEqual(l.stops, [], "no word of a fall that kills: the drop was announced");
  announced = false;
  const after = lab(tower(30), V(0.5, 31, 0.5), -Math.PI / 2, true, {}, { dropAnnounced: () => announced });
  after.run(80, walkEast);
  assert.equal(after.bot.entity.position.y, 31, "no announcement: held");
  announced = true;
  const lava = lab((fill) => {
    tower(30)(fill);
    fill(V(2, 1, -4), V(18, 1, 4), "lava");
  }, V(0.5, 31, 0.5), -Math.PI / 2, true, {}, { dropAnnounced: () => announced });
  lava.run(80, walkEast);
  assert.equal(lava.touched.ticks, 0, "never into lava, announced or not");
  assert.equal(lava.bot.entity.position.y, 31);
});

test("11j the end portal: a step into it is let through with lava under it (the body is taken away there, 6u's stronghold)", () => {
  const room = (fill: Fill): void => {
    fill(V(-20, 0, -20), V(20, 0, 20), "stone");
    fill(V(-20, 1, -20), V(20, 1, 20), "lava");
    fill(V(-2, 2, 0), V(2, 2, 4), "stone");
    fill(V(-2, 2, -3), V(2, 2, -1), "end_portal");
  };
  const l = lab(room, V(0.5, 3, 2.5), 0);
  const k = kindsOf(l.bot.registry);
  const at = stateLookup(l.bot);
  let entered = -1;
  for (let i = 0; i < 30 && entered < 0; i++) {
    l.run(1, (bot) => bot.setControlState("forward", true));
    // The server takes the body away the tick it is in the portal (the lab does not): looked at up to then.
    if (inEndPortal(at, k, l.bot.entity.position)) entered = i;
  }
  assert.ok(entered >= 0, `stepped into the portal: ${l.bot.entity.position}`);
  assert.equal(l.stops.length, 0, l.stops.join(" | "));
});

// ---- 11i's open cases: out of a free waterfall into a fall that kills --------------------------------------------------

const COLUMN = readSite("11i-z10x-column");
let columnWorld: ReturnType<typeof siteWorld> | null = null;
const column = (): ReturnType<typeof siteWorld> => (columnWorld ??= siteWorld(COLUMN, (_x, y) => (y < -50 ? "minecraft:deepslate" : y > 0 ? "minecraft:stone" : "minecraft:air")));

test("11j z10x-s2's free waterfall (11i's open case): a swim out of the column is let through where it comes down in the pool at its foot, held where its fall would kill; without the guard some come down on the floor, a fall that kills", () => {
  const swimOut = (guard: boolean, yaw: number): { deadly: boolean; landed: string; stops: string[] } => {
    const bot = labBot(column() as never, V(6540.5, -16.6, 6091.5), yaw);
    Object.assign(bot.entity, { isInWater: true, onGround: false, velocity: V(0, -0.02, 0) });
    const g = guard ? installLavaGuard(bot, { hookEmit: false }) : null;
    const stops: string[] = [];
    bot.on("lava_guard" as never, ((w: string) => stops.push(w)) as never);
    let top = bot.entity.position.y;
    let landed = "none";
    let deadly = false;
    for (let i = 0; i < 120; i++) {
      bot.tick();
      const e = bot.entity as unknown as { position: Vec3; onGround: boolean; isInWater: boolean };
      if (e.isInWater) top = e.position.y;
      else if (e.onGround) {
        const fall = top - e.position.y;
        if (fall > 3) {
          landed = `ground after ${fall.toFixed(1)}`;
          if (fall - 3 >= 20) deadly = true;
        }
        top = e.position.y;
      } else top = Math.max(top, e.position.y);
      bot.setControlState("forward", true);
      bot.setControlState("jump", true);
      g?.settle();
    }
    return { deadly, landed, stops };
  };
  let lineDeadly = 0;
  for (const yaw of [Math.PI, 0, Math.PI / 2, -Math.PI / 2, Math.PI / 4, -Math.PI / 4, (3 * Math.PI) / 4, (-3 * Math.PI) / 4]) {
    if (swimOut(false, yaw).deadly) lineDeadly++;
    const fix = swimOut(true, yaw);
    assert.equal(fix.deadly, false, `the guard (yaw ${yaw.toFixed(2)}): ${fix.landed}; ${fix.stops.join(" | ")}`);
  }
  assert.ok(lineDeadly > 0, "without the guard some swims out come down on the floor, a fall that kills");
});

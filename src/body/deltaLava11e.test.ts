// Round 11e (docs/phases/11e.md): z10t-s6 (the line 2aefbe7, server 6, 193.7 min, "slain by Magma Cube", dead in lava) in a
// basalt delta, without a server, on the place as server 6 kept it (fixtures/sites/11e-z10t-delta.json.gz): the delta's
// lower floor (blocks at y 51) set with lava cells and magma, its higher one (blocks at y 52); a one-wide gap in the higher
// floor at z -1927 over the lava cell (-595, 51, -1927), a strip one deep south of it, (-595, 52, -1926), with a hole
// down to lava south of that.
// - The walk in: the plan (in danger: a magma cube near) turned back south over the gap onto the strip; replaced 3 ticks
//   into the flight, its keys turned to the next plan's first node, and the body came down in the gap's lava at the run's
//   (-594.4, -1926.3). Now no simple jump over lava onto a landing one deep with lava past it (jumps.ts landingBetweenLava).
// - The pearl: from the lava cell (the eyes under the tops of the higher floor beside it) the 200 landings tried were all
//   without a rim, none in reach; every one a throw reached was at a rim, and most in windows under the coarse degree. Now
//   the landings at a rim after them (lavaPearl.ts landingsToTry) and the pitches between two coarse ones near the floor.
// - The walk out: to (-592, 52, -1924) over the magma, along a two-high block and over two lava cells. Now the ways over
//   no lava first, a way over magma next (lavaEscape.ts walkOutOver): the step onto the magma beside the lava cell.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { keepJumpsOnTheirLanding, landingBetweenLava } from "./jumps";
import { footingsFromLava, planWays, walkOutOver, type WayOptions } from "./lavaEscape";
import type { Lookup } from "./lavaFlow";
import { aimPearl, arrivesOnLanding, landingsToTry, lookDirection, PEARL_FROM_EYES, PEARL_SPEED, pearlAimKnobs, pearlFlight, pearlLandable } from "./lavaPearl";
import { holdTheDriftAtEdges, keepOffLavaAndFire, keepStepsOnTheirLanding, lavaNeverCost, FORBIDDEN } from "./nav";
import { labBot } from "./testing/jumpLab";
import { readSite, siteLookup } from "./testing/siteFixture";
import { siteWorld, type SiteWorld } from "./testing/siteWorld";

/* eslint-disable @typescript-eslint/no-require-imports */
const mcData = require("minecraft-data")("1.21.11");
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => unknown;
const PluginPhysics = require("mineflayer-pathfinder/lib/physics.js") as new (bot: unknown) => {
  canStraightLine(path: Vec3[], sprint?: boolean): boolean;
  canSprintJump(path: Vec3[], jumpAfter?: number): boolean;
  canWalkJump(path: Vec3[], jumpAfter?: number): boolean;
};
/* eslint-enable @typescript-eslint/no-require-imports */

const V = (x: number, y: number, z: number): Vec3 => new Vec3(x, y, z);
const FIXTURE = readSite("11e-z10t-delta");
const outside = (_x: number, y: number): string => (y < FIXTURE.kept.y0 ? "minecraft:basalt[axis=y]" : "minecraft:air");
let worldMemo: SiteWorld | null = null;
const world = (): SiteWorld => (worldMemo ??= siteWorld(FIXTURE, outside, 1));
const look = (): Lookup => siteLookup(FIXTURE) as unknown as Lookup;
const deadly = (l: Lookup) => (c: Vec3) => lavaNeverCost(l as never, c) >= FORBIDDEN;

/** The run's lava cell and where the body was in it when escape_lava began ("at (-595, 51, -1927)"). */
const LAVA_CELL = V(-595, 51, -1927);
const IN_LAVA = { x: -594.4, y: 51.1, z: -1926.3 };
const eyes = (p: { x: number; y: number; z: number }): { x: number; y: number; z: number } => ({ x: p.x, y: p.y + 1.62, z: p.z });

/** 14v: the line's aim (lavaPearl.ts pearlAimKnobs.spread off), as this round recorded it. */
function lineAim<T>(f: () => T): T {
  const was = pearlAimKnobs.spread;
  pearlAimKnobs.spread = false;
  try {
    return f();
  } finally {
    pearlAimKnobs.spread = was;
  }
}

test("11e: the place: the gap's lava cell, the strip one deep south of it with a hole down to lava past it, the higher floor north, the magma beside the lava cell", () => {
  const l = look();
  assert.equal(l(LAVA_CELL)?.name, "lava");
  assert.equal(l(V(-595, 52, -1927))?.boundingBox, "empty", "the gap over it");
  for (const c of [V(-595, 52, -1926), V(-595, 52, -1928)]) assert.equal(l(c)?.name, "basalt", `the higher floor at ${c}`);
  assert.equal(l(V(-595, 52, -1925))?.boundingBox, "empty");
  assert.equal(l(V(-595, 51, -1925))?.boundingBox, "empty");
  assert.equal(l(V(-595, 50, -1925))?.name, "lava", "the hole past the strip, down to lava");
  assert.equal(l(V(-594, 51, -1926))?.name, "magma_block", "the magma beside the lava cell");
  // The run's walk out: its footing a lone basalt block in the lower floor's lava, and the cells it went over.
  assert.equal(l(V(-592, 51, -1924))?.name, "basalt");
  for (const c of [V(-593, 51, -1926), V(-592, 51, -1925)]) assert.equal(l(c)?.name, "lava", `${c}`);
});

test("11e landingBetweenLava: the strip one deep with lava past it is one; the higher floor north of the gap (magma past it), a floor going on, a wall past are none", () => {
  const l = look();
  const lookup = (p: Vec3) => l(p) ?? null;
  // South over the gap onto the strip: past it (-595, 53, -1925), open down to the lava at y 50.
  assert.equal(landingBetweenLava(lookup, V(-595, 53, -1928), V(-595, 53, -1926), deadly(l)), true);
  // North over the gap from the strip: past the landing the magma at (-595, 52, -1929) holds a step.
  assert.equal(landingBetweenLava(lookup, V(-595, 53, -1926), V(-595, 53, -1928), deadly(l)), false);
  // A plain floor going on past the landing; a wall past it (the overshoot stops at it).
  const cells: Record<string, string> = {};
  const at = (p: Vec3): { name: string; boundingBox: string } => {
    const n = cells[`${p.x},${p.y},${p.z}`] ?? (p.y < 0 ? "lava" : "air");
    return { name: n, boundingBox: n === "air" || n === "lava" ? "empty" : "block" };
  };
  for (const z of [0, 2, 3]) cells[`0,0,${z}`] = "stone";
  assert.equal(landingBetweenLava(at, V(0, 1, 0), V(0, 1, 2), deadly(at as unknown as Lookup)), false, "a floor past the landing");
  delete cells["0,0,3"];
  assert.equal(landingBetweenLava(at, V(0, 1, 0), V(0, 1, 2), deadly(at as unknown as Lookup)), true, "lava past the landing");
  cells["0,1,3"] = "stone";
  assert.equal(landingBetweenLava(at, V(0, 1, 0), V(0, 1, 2), deadly(at as unknown as Lookup)), false, "a wall past the landing");
});

/** The planner's moves over the place as setupNavigation sets them (keepOffLavaAndFire's parkour rules, the step rule's lava column). */
function movements(): Movements & { getMoveParkourForward(node: unknown, dir: unknown, out: Array<{ x: number; y: number; z: number }>): void } {
  const w = world();
  const bot = {
    registry: mcData,
    version: "1.21.11",
    entity: { id: 1, position: V(0, 0, 0), effects: {}, onGround: true },
    entities: {},
    game: { minY: -64, height: 384, dimension: "minecraft:the_nether" },
    inventory: { items: () => [], slots: [] },
    blockAt: (p: Vec3) => w.getBlock(p),
    on: () => undefined,
    once: () => undefined,
    pathfinder: { bestHarvestTool: () => null, isMoving: () => false }
  } as unknown as Bot;
  const m = new Movements(bot);
  m.allowParkour = true;
  m.allowSprinting = true;
  keepOffLavaAndFire(bot, m);
  const lookup = (p: Vec3) => w.getBlock(p);
  m.exclusionAreasStep.push((b: { position?: Vec3 }) => (b.position ? lavaNeverCost(lookup, b.position) : 0));
  return m as never;
}

test("11e, the plan keeps the delta's simple jumps over the gap both ways (a plan rule refusing the one onto the strip cut the delta's ways: the round's first try)", () => {
  const m = movements();
  const south: Array<{ x: number; y: number; z: number }> = [];
  m.getMoveParkourForward(new Move(-595, 53, -1928, 0, 0), { x: 0, z: 1 }, south);
  assert.deepEqual(south.map((n) => `${n.x},${n.y},${n.z}`), ["-595,53,-1926"], "south onto the strip");
  const north: Array<{ x: number; y: number; z: number }> = [];
  m.getMoveParkourForward(new Move(-595, 53, -1926, 0, 0), { x: 0, z: -1 }, north);
  assert.deepEqual(north.map((n) => `${n.x},${n.y},${n.z}`), ["-595,53,-1928"], "north off the strip");
});

/**
 * The plugin's walk (monitorMovement, as jumpLab.ts emulateWalk) from where the run landed north of the gap, (-594.39, 53,
 * z0), along the plan's jump south onto the strip, the body's step guard and drift hold on; `swap` ticks after the take-off
 * (-1: never) the plan replaced by one whose first node is (-593.5, 53, -1927.5) (the danger plan's next one); with `keep`
 * the body's keeper of such a jump (jumps.ts keepJumpsOnTheirLanding) after the step guard. Followed to the flight's end
 * (down again, or in lava): where the body went into lava first, or null; where it ended; the keeper's lines.
 */
function jumpBack(z0: number, swap: number, keep = false): { lava: Vec3 | null; end: Vec3; kept: string[] } {
  const bot = labBot(world() as never, V(-594.39, 53, z0), Math.PI, { game: { dimension: "minecraft:the_nether" } });
  const helper = new PluginPhysics(bot);
  const drift = holdTheDriftAtEdges(bot);
  const stepHold = keepStepsOnTheirLanding(bot, () => 4, () => drift.holding());
  const lookup = (p: Vec3) => world().getBlock(p);
  const keeper = keep ? keepJumpsOnTheirLanding(bot, (c) => lavaNeverCost(lookup, c) >= FORBIDDEN) : null;
  const kept: string[] = [];
  bot.on("jump_kept" as never, ((w: string) => kept.push(w)) as never);
  // The plugin's path as it walks it (path_update hands the same array, which it shifts at each node).
  let path: Vec3[] = [Object.assign(V(-594.5, 53, -1925.5), { parkour: true })];
  bot.emit("path_update" as never, { status: "partial", path } as never);
  let tookOff = -1;
  let lava: Vec3 | null = null;
  for (let i = 0; i < 40; i++) {
    bot.tick();
    const e = bot.entity as typeof bot.entity & { isInLava?: boolean };
    if (tookOff < 0 && !e.onGround && e.velocity.y > 0) tookOff = i;
    if (swap >= 0 && tookOff >= 0 && i === tookOff + swap) {
      path = [V(-593.5, 53, -1927.5)];
      bot.emit("path_update" as never, { status: "partial", path } as never);
    }
    if (!lava && e.isInLava) lava = e.position.clone();
    // The flight's end: down again after the take-off (what the plan does next is another walk's).
    if (tookOff >= 0 && i > tookOff && (e.onGround || e.isInLava)) break;
    if (path.length === 0) {
      keeper?.();
      continue;
    }
    const p = e.position;
    let dx = path[0].x - p.x;
    let dz = path[0].z - p.z;
    if (Math.abs(dx) <= 0.35 && Math.abs(dz) <= 0.35 && Math.abs(path[0].y - p.y) < 1) {
      path.shift();
      if (path.length === 0) {
        bot.clearControlStates();
        continue;
      }
      dx = path[0].x - p.x;
      dz = path[0].z - p.z;
    }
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
    stepHold();
    keeper?.();
    drift();
  }
  return { lava, end: bot.entity.position.clone(), kept };
}

test("11e, the walk in (the line's jump, the round's lab): onto the strip with the keys held, down at its far edge; the plan replaced 3 ticks into the flight, in the gap's lava where the run's was", () => {
  const held = jumpBack(-1927.8, -1);
  assert.equal(held.lava, null);
  assert.ok(held.end.z > -1925.2 && held.end.z < -1924.7 && held.end.y === 53, `down at the strip's far edge: ${held.end}`);
  const turned = jumpBack(-1927.6, 3);
  assert.ok(turned.lava, `in the lava: ${turned.end}`);
  assert.ok(Math.abs(turned.lava.x - -594.4) < 0.1 && Math.abs(turned.lava.z - -1926.3) < 0.1, `the run's (-594.4, -1926.3): ${turned.lava}`);
});

test("11e keepJumpsOnTheirLanding: the jump onto the strip with its plan replaced 1 to 10 ticks into the flight, from four take-off spots: every flight down on the strip (the line: in the gap's lava at +3 from -1927.6); in the plan it was taken in, not kept", () => {
  const onStrip = (z: number): boolean => z - 0.3 < -1925 && z + 0.3 > -1926;
  for (const z0 of [-1927.8, -1927.7, -1927.6, -1927.5]) {
    const own = jumpBack(z0, -1, true);
    assert.equal(own.lava, null, `from ${z0}, its own plan`);
    assert.deepEqual(own.kept, [], `from ${z0}: not kept in its own plan`);
    for (let swap = 1; swap <= 10; swap++) {
      const r = jumpBack(z0, swap, true);
      assert.equal(r.lava, null, `from ${z0}, replaced at +${swap}: ${r.end}`);
      assert.ok(r.end.y === 53 && onStrip(r.end.z), `from ${z0}, replaced at +${swap}: down on the strip, ${r.end}`);
      assert.equal(r.kept.length, 1, `from ${z0}, replaced at +${swap}: said once`);
    }
  }
});

test("11e landingsToTry: the search's first 200, then the ones at a rim after them by distance, 200 more", () => {
  const sorted = [...Array.from({ length: 250 }, (_, i) => ({ safe: true, distance: 10 + i })), ...Array.from({ length: 300 }, (_, i) => ({ safe: false, distance: 300 - i }))];
  const tried = landingsToTry(sorted);
  assert.equal(tried.length, 400);
  assert.ok(tried.slice(0, 200).every((l) => l.safe));
  assert.ok(tried.slice(200).every((l) => !l.safe));
  assert.equal(tried[200].distance, 1, "the nearest at a rim first");
  // Fewer than 200 without a rim: the search's order covers the rest as before.
  const few = [{ safe: true, distance: 5 }, { safe: false, distance: 1 }];
  assert.deepEqual(landingsToTry(few), few);
});

test("11e, the pearl: from the run's place in the lava cell an aim that holds (the line's found none): its throw comes down on the landing's floor, the body put over a landing (14v: by any face)", () => {
  const l = look();
  for (const p of [IN_LAVA, { x: -594.4, y: 51.0, z: -1926.3 }, { x: -594.6, y: 51.0, z: -1926.6 }]) {
    // 14v (the knob on): an aim every draw of the spread lands, the body put over a landing (a hit on any face), 15 ticks at most.
    const fix = aimPearl(l, eyes(p));
    assert.ok(fix && fix.holds && fix.share === 1, `the fix's holds from ${JSON.stringify(p)}`);
    assert.ok(fix.ticks <= 15, `${fix.ticks} ticks`);
    const fixHit = pearlFlight(l, V(p.x, p.y + 1.62 - PEARL_FROM_EYES, p.z), lookDirection(fix.yaw, fix.pitch).scaled(PEARL_SPEED))!;
    assert.ok(arrivesOnLanding(l, fixHit.from), `put at ${fixHit.from}`);
    // 11e's, the line's (the knob off): a throw down on the landing floor's top.
    const aim = lineAim(() => aimPearl(l, eyes(p)));
    assert.ok(aim, `an aim from ${JSON.stringify(p)}`);
    assert.equal(aim.holds, true, `holds from ${JSON.stringify(p)}`);
    assert.ok(pearlLandable(l, aim.cell));
    assert.ok(aim.ticks <= 15, `${aim.ticks} ticks`);
    const from = V(p.x, p.y + 1.62 - PEARL_FROM_EYES, p.z);
    const hit = pearlFlight(l, from, lookDirection(aim.yaw, aim.pitch).scaled(PEARL_SPEED))!;
    assert.equal(hit.face, "top");
    assert.deepEqual([hit.block.x, hit.block.y + 1, hit.block.z], [aim.cell.x, aim.cell.y, aim.cell.z]);
    assert.ok(arrivesOnLanding(l, hit.from), `put at ${hit.from}`);
  }
});

test("11e, the pearl: the walk's footing 4 off is a landing, but every throw at it meets the two-high blocks beside the lava cell (the eyes 0.28 under their tops)", () => {
  const l = look();
  assert.equal(pearlLandable(l, V(-592, 52, -1924)), true, "the delta's floor counts as a landing");
  const from = V(IN_LAVA.x, IN_LAVA.y + 1.62 - PEARL_FROM_EYES, IN_LAVA.z);
  const yaw = Math.atan2(-(-591.5 - from.x), -(-1923.5 - from.z));
  for (let deg = -60; deg <= 60; deg += 1) {
    const hit = pearlFlight(l, from, lookDirection(yaw, (deg * Math.PI) / 180).scaled(PEARL_SPEED));
    assert.ok(!hit || hit.face !== "top" || !hit.block.equals(V(-592, 51, -1924)), `pitch ${deg}`);
  }
});

const opts = (o: Partial<WayOptions> = {}): WayOptions => ({ blocks: false, maxPillar: 3, digMs: () => Infinity, dimension: "the_nether", here: IN_LAVA, ...o });

test("11e walkOutOver: the run's walk to (-592, 52, -1924) is none (past a two-high block, over the lava cells); the step onto the magma beside is over magma", () => {
  const l = look();
  assert.equal(walkOutOver(l, IN_LAVA, V(-592, 52, -1924)), "no");
  assert.equal(walkOutOver(l, IN_LAVA, V(-594, 52, -1926)), "magma");
  // Without a magma floor the step is clear; a lava cell in the way is none.
  const cells: Record<string, string> = { "1,-1,0": "stone", "2,-1,0": "stone" };
  const at: Lookup = (p) => {
    const n = cells[`${p.x},${p.y},${p.z}`] ?? (p.y < 0 ? "lava" : "air");
    return { name: n, boundingBox: n === "air" || n === "lava" ? "empty" : "block" } as never;
  };
  assert.equal(walkOutOver(at, { x: 0.5, y: -0.9, z: 0.5 }, V(2, 0, 0)), "clear");
  delete cells["1,-1,0"];
  assert.equal(walkOutOver(at, { x: 0.5, y: -0.9, z: 0.5 }, V(2, 0, 0)), "no", "a lava cell between");
});

test("11e planWays: in the run's lava cell, after the pearl the step onto the magma (its way over no lava), before the run's walk; without pearls the same after it", () => {
  const l = look();
  const kinds = (pearls: number): string[] => planWays(l, LAVA_CELL, opts({ pearls })).map((w) => `${w.kind}${"target" in w ? `@${w.target}` : ""}`);
  assert.deepEqual(kinds(3), ["pearl", "step@(-594, 52, -1926)", "walk@(-592, 52, -1924)", "shore@(-590, 52, -1920)", "away"]);
  assert.deepEqual(kinds(0), ["step@(-594, 52, -1926)", "walk@(-592, 52, -1924)", "shore@(-590, 52, -1920)", "away"]);
  // The magma counts as a footing only for this: the line's footings have none within 2.
  assert.ok(!footingsFromLava(l, LAVA_CELL, 1, 2).some((f) => f.cell.equals(V(-594, 52, -1926))));
});


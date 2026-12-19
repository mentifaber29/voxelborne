// Round lavaedge1 (docs/phases/lavaedge1.md): the server's rule of a box touching lava (lavaFlow.ts lavaTouchCell, as the
// 1.21.11 game has it), and tobycm1 run 40's stop beside a lavafall in the body's own physics (testing/jumpLab.ts): the
// guard let every key go and the body came to rest with its box 0.0004 inside the column's cell by a corner, which the old
// reading (the box shrunk by 0.001) took for outside while the server burned it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { boxCells, boxInLava, lavaEdgeKnobs, lavaOverTheFeetBeside, lavaTopsOf, lavaTouchCell, serverTop } from "./lavaFlow";
import { decide, installLavaGuard, kindsOf, lavaGuardEdge, lavaTouchAt, LAVA_HAIR, stateLookup, wayHair } from "./lavaGuard";
import { labBot, labWorld } from "./testing/jumpLab";

const V = (x: number, y: number, z: number): Vec3 => new Vec3(x, y, z);

/** With lavaEdgeKnobs.server set to `on` for `f` only. */
function withServer<T>(on: boolean, f: () => T): T {
  const was = lavaEdgeKnobs.server;
  lavaEdgeKnobs.server = on;
  try {
    return f();
  } finally {
    lavaEdgeKnobs.server = was;
  }
}

/** Run 40's place, moved to the lab: a lavafall's column at (-1, 1..4, -1) (falling lava, a source on top, down a hole in the floor), the body's cell (0, 1, 0). */
function run40World(): ReturnType<typeof labWorld> {
  const lab = labWorld();
  lab.fill(V(-20, 0, -20), V(20, 0, 20), "nether_wart_block");
  lab.set(V(-1, 5, -1), "lava");
  for (let y = 1; y <= 4; y++) lab.set(V(-1, y, -1), "lava[level=8]");
  lab.set(V(-1, 0, -1), "lava[level=8]");
  lab.fill(V(-1, -1, -1), V(-1, -3, -1), "lava[level=8]");
  return lab;
}

test("lavaedge1 the rule: run 40's stop, the box 0.0004 inside the column's cell by its corner, touches; 0.000005 does not; the old reading took neither", () => {
  const { world } = run40World();
  const tops = lavaTopsOf((p) => world.getBlock(p) as never);
  const at = (z: number): { x: number; y: number; z: number } => ({ x: 0.039, y: 1, z });
  // Run 40: x -28.961, z 58.2996 in the cell (-29, 52, 58), the column at (-30, 51..54, 57).
  assert.deepEqual(withServer(true, () => lavaTouchCell(tops, at(0.2996))), V(-1, 1, -1));
  assert.equal(withServer(false, () => lavaTouchCell(lavaTopsOf((p) => world.getBlock(p) as never), at(0.2996))), null, "the old reading: 0.0004 is under its 0.001");
  assert.equal(withServer(true, () => lavaTouchCell(tops, at(0.299995))), null, "0.000005 in: under the server's 1.0E-5");
  assert.deepEqual(withServer(true, () => lavaTouchCell(tops, at(0.29998))), V(-1, 1, -1), "0.00002 in");
  assert.equal(withServer(true, () => boxInLava((p) => world.getBlock(p) as never, V(0.039, 1, 0.2996))), true);
  assert.equal(withServer(false, () => boxInLava((p) => world.getBlock(p) as never, V(0.039, 1, 0.2996))), false);
  // The same by state ids (the guard's reading).
  const bot = labBot(world, V(0.5, 1, 0.5), 0);
  const k = kindsOf(bot.registry);
  assert.deepEqual(withServer(true, () => lavaTouchAt(stateLookup(bot), k, at(0.2996))), V(-1, 1, -1));
  assert.equal(withServer(false, () => lavaTouchAt(stateLookup(bot), k, at(0.2996))), null);
  // The cells the box is in, as the server counts them: the column's among them.
  assert.ok(withServer(true, () => boxCells(at(0.2996))).some((c) => c.equals(V(-1, 1, -1))));
  assert.ok(!withServer(false, () => boxCells(at(0.2996))).some((c) => c.equals(V(-1, 1, -1))));
});

test("lavaedge1 the rule: the top in floats, a source's 8/9 at y 52; feet under it by more than 1.0E-7 touch, at it or over not", () => {
  const top = serverTop(52, 8, false);
  assert.equal(top, Math.fround(52 + Math.fround(8 / 9)));
  assert.ok(Math.abs(top - (52 + 8 / 9)) < 4e-6);
  assert.equal(serverTop(52, 8, true), 53);
  const lab = labWorld();
  lab.fill(V(-5, 51, -5), V(5, 51, 5), "stone");
  lab.set(V(1, 52, 0), "lava");
  const tops = lavaTopsOf((p) => lab.world.getBlock(p) as never);
  // A body beside the source with its box over the source's cell by 0.1, its feet near the top.
  const at = (y: number): { x: number; y: number; z: number } => ({ x: 0.8, y, z: 0.5 });
  withServer(true, () => {
    assert.notEqual(lavaTouchCell(tops, at(top - 2e-7)), null, "2e-7 under the top");
    assert.equal(lavaTouchCell(tops, at(top)), null, "at the top");
    assert.equal(lavaTouchCell(tops, at(top + 0.001)), null);
  });
  // The old reading: a top at or over the feet + 0.001.
  withServer(false, () => {
    assert.equal(lavaTouchCell(lavaTopsOf((p) => lab.world.getBlock(p) as never), at(top - 0.0005)), null);
    assert.notEqual(lavaTouchCell(lavaTopsOf((p) => lab.world.getBlock(p) as never), at(top - 0.002)), null);
  });
});

test("lavaedge1 the rule: the path of a tick, as the server looks at a movement: a step past a lava cell's corner whose two ends are clear touches", () => {
  const lab = labWorld();
  lab.fill(V(-5, 0, -5), V(5, 0, 5), "stone");
  lab.set(V(1, 1, 1), "lava");
  const tops = lavaTopsOf((p) => lab.world.getBlock(p) as never);
  // From west of the cell's corner to north of it, the middle's line through the corner's grown box.
  const from = { x: 0.6, y: 1, z: 1.05 };
  const to = { x: 0.95, y: 1, z: 0.6 };
  withServer(true, () => {
    assert.equal(lavaTouchCell(tops, from), null);
    assert.equal(lavaTouchCell(tops, to), null);
    assert.deepEqual(lavaTouchCell(tops, to, { from }), V(1, 1, 1));
    // A path that stays clear.
    assert.equal(lavaTouchCell(tops, { x: 0.6, y: 1, z: 0.6 }, { from: { x: 0.6, y: 1, z: 1.05 } }), null);
  });
  withServer(false, () => assert.equal(lavaTouchCell(lavaTopsOf((p) => lab.world.getBlock(p) as never), to, { from }), null, "the old reading looks at the end only"));
});

test("lavaedge1 the rule: soul sand's floor beside a source at its level (9v): the top over the feet either way; a full block's floor not", () => {
  const lab = labWorld();
  lab.fill(V(-5, 0, -5), V(5, 0, 5), "soul_sand");
  lab.set(V(1, 0, 0), "lava");
  lab.set(V(-3, 0, 0), "stone");
  lab.set(V(-4, 0, 0), "lava");
  const lookup = (p: Vec3) => lab.world.getBlock(p) as never;
  for (const on of [true, false]) {
    withServer(on, () => {
      assert.equal(lavaOverTheFeetBeside(lookup, V(0, 1, 0)), true, `server ${on}: soul sand beside a source`);
      assert.equal(lavaOverTheFeetBeside(lookup, V(-3, 1, 0)), false, `server ${on}: a full block`);
    });
  }
});

/**
 * Run 40's walk in the lab: forward held toward the column (north, the body at x 0.039 as in the run), the guard under it; the
 * steering's key never let go. The body's rest and whether the server's rule finds it in the lava at any tick.
 */
function walk(z0: number, server: boolean, hair = true): { rest: Vec3; touched: number; stops: string[]; restOverlap: number } {
  const { world } = run40World();
  const bot = labBot(world, V(0.039, 1, z0), 0);
  const was = { server: lavaEdgeKnobs.server, hair: lavaGuardEdge.hair };
  lavaEdgeKnobs.server = server;
  lavaGuardEdge.hair = hair;
  try {
    const guard = installLavaGuard(bot, { hookEmit: false });
    const stops: string[] = [];
    bot.on("lava_guard" as never, ((w: string) => stops.push(w)) as never);
    let touched = 0;
    for (let i = 0; i < 80; i++) {
      bot.tick();
      if (withServer(true, () => boxInLava((p) => world.getBlock(p) as never, bot.entity.position))) touched++;
      bot.setControlState("forward", true);
      guard.settle();
    }
    const rest = bot.entity.position.clone();
    return { rest, touched, stops, restOverlap: -(rest.z - 0.3) };
  } finally {
    lavaEdgeKnobs.server = was.server;
    lavaGuardEdge.hair = was.hair;
  }
}

test("lavaedge1 run 40's stop in the body's physics: the old guard brings the body to rest inside the column's cell by less than 0.001, where the server burns it; the fix rests a hair off, never in", () => {
  // The rest is the same place relative to the start for every start in a band (the floor is flat), so a start is found whose
  // old rest is 0.0004 inside, as run 40's was: from a first walk's rest, the start moved by what is missing.
  const probe = walk(1.5, false);
  assert.ok(probe.rest.z - 0.3 > -0.001 && probe.rest.z < 1.5, `the old guard stopped the walk short of the column (rest ${probe.rest.z.toFixed(4)})`);
  const z0 = 1.5 + (0.2996 - probe.rest.z);
  const line = walk(z0, false);
  assert.ok(line.restOverlap > 1e-5 && line.restOverlap < 0.001, `the line's rest ${line.rest.z.toFixed(5)}: inside the cell by ${line.restOverlap.toFixed(5)}`);
  assert.ok(line.touched > 0, "the line stands in the lava by the server's rule");
  assert.equal(line.stops.length, 1, line.stops.join(" | "));
  assert.match(line.stops[0], /would touch the lava at -1,1,-1/);
  const fix = walk(z0, true);
  assert.equal(fix.touched, 0, `the fix rests at ${fix.rest.z.toFixed(5)}`);
  assert.ok(fix.rest.z - 0.3 >= LAVA_HAIR - 1e-9, `a hair off: the box's front ${(fix.rest.z - 0.3).toFixed(5)}`);
  // Without the hair: the server's rule alone, never in either.
  const bare = walk(z0, true, false);
  assert.equal(bare.touched, 0, `no hair: rest at ${bare.rest.z.toFixed(6)}`);
  // A band of starts round run 40's: the line rests in the lava by the server's rule in some, the fix in none.
  let lineIn = 0;
  for (let i = -8; i <= 8; i++) {
    const zi = z0 + i * 0.0001;
    if (walk(zi, false).touched > 0) lineIn++;
    assert.equal(walk(zi, true).touched, 0, `the fix from ${zi.toFixed(5)}`);
  }
  assert.ok(lineIn >= 5, `the line in the lava from ${lineIn} of 17 starts`);
});

test("lavaedge1 the guard's hair: none for a body already that close (its ways out are still told from ways in), and none with the knob off", () => {
  const { world } = run40World();
  const bot = labBot(world, V(0.039, 1, 0.305), 0);
  const at = stateLookup(bot);
  const k = kindsOf(bot.registry);
  assert.equal(wayHair(at, k, V(0.039, 1, 0.305)), 0, "0.005 off the cell");
  assert.equal(wayHair(at, k, V(0.039, 1, 0.5)), LAVA_HAIR);
  assert.equal(withServer(false, () => wayHair(at, k, V(0.039, 1, 0.5))), 0);
});

test("lavaedge1 the guard's hair where it leaves no way: a slow drift that every way of the hair's ends within it gets the let-go of the server's rule, not the steering's keys on into the lava", () => {
  // deltaLava11e's walk-b and walk-c (in the round's server run): a body more than the hair off a lava cell, drifting at it too
  // slowly for a brake (under 0.02 a tick), forward held. With the hair every preview's rest is within it (no way), and the
  // decision once fell through to the steering's keys; the server's rule alone finds the let-go's rest outside.
  const { world } = run40World();
  const at0 = V(0.039, 1, 0.3 + 0.015);
  const bot = labBot(world, at0, 0);
  bot.entity.velocity.z = -0.008; // the let-go rests 0.0026 off: within the hair, outside by the server's rule
  const at = stateLookup(bot);
  const k = kindsOf(bot.registry);
  assert.equal(wayHair(at, k, at0), LAVA_HAIR, "the hair applies there (0.015 off)");
  const forward = { forward: true, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };
  const d = decide(bot as never, bot.physics as never, at, k, forward, false);
  assert.equal(d.plan, "letGo", `the decision: ${d.plan}`);
  assert.equal(d.passed, false);
  // In the physics, forward held every tick under the guard: never in the lava by the server's rule.
  const guard = installLavaGuard(bot, { hookEmit: false });
  let touched = 0;
  for (let i = 0; i < 40; i++) {
    bot.tick();
    if (boxInLava((p) => world.getBlock(p) as never, bot.entity.position)) touched++;
    bot.setControlState("forward", true);
    guard.settle();
  }
  assert.equal(touched, 0, `rest at z ${bot.entity.position.z.toFixed(5)}`);
});

test("lavaedge1 the watch of lava hurts: the lava's damage type id is the server's; the latest unanswered hurt within its window, none while escape_lava runs or from before it began", async () => {
  const { DAMAGE_TYPES } = await import("../eval/hits");
  const { LAVA_TYPE_ID, LAVA_HURT_WINDOW_MS, unansweredLavaHurt } = await import("./lavaHurts");
  assert.equal(DAMAGE_TYPES[LAVA_TYPE_ID], "lava");
  const at = { x: 0, y: 0, z: 0 };
  const hurts = [{ t: 1000, at }, { t: 2500, at }];
  assert.equal(unansweredLavaHurt(hurts, 3000, 0, false)?.t, 2500);
  assert.equal(unansweredLavaHurt(hurts, 3000, 0, true), null, "escape_lava under way");
  assert.equal(unansweredLavaHurt(hurts, 3000, 2600, false), null, "escape_lava began after it");
  assert.equal(unansweredLavaHurt(hurts, 3000, 2100, false), null, "told within the slack after an escape: the escape's last tick");
  assert.equal(unansweredLavaHurt(hurts, 3000, 1900, false)?.t, 2500, "told later than the slack after it");
  assert.equal(unansweredLavaHurt(hurts, 2500 + LAVA_HURT_WINDOW_MS + 1, 0, false), null, "too old");
  assert.equal(unansweredLavaHurt([], 3000, 0, false), null);
});

test("lavaedge1 the owner's limit: the watch keeps the server's lava hurts only, never a fire's, a fireball's or a magma block's (burning in the cage or in walls stays the fire's reactions')", async () => {
  const { EventEmitter } = await import("node:events");
  const { DAMAGE_TYPES } = await import("../eval/hits");
  const { lavaHurtsOf, watchLavaHurts } = await import("./lavaHurts");
  const idOf = (name: string): number => {
    const id = Object.entries(DAMAGE_TYPES).find(([, n]) => n === name)?.[0];
    assert.ok(id !== undefined, name);
    return Number(id);
  };
  const client = new EventEmitter();
  const bot = Object.assign(new EventEmitter(), { _client: client, entity: { id: 7, position: V(0.5, 1, 0.5) } });
  watchLavaHurts(bot as never);
  for (const name of ["on_fire", "in_fire", "fireball", "hot_floor", "mob_attack", "campfire"]) {
    if (!Object.values(DAMAGE_TYPES).includes(name)) continue;
    client.emit("damage_event", { entityId: 7, sourceTypeId: idOf(name) });
  }
  assert.equal(lavaHurtsOf(bot as never).length, 0, "no fire's or other hurt kept");
  client.emit("damage_event", { entityId: 8, sourceTypeId: idOf("lava") });
  assert.equal(lavaHurtsOf(bot as never).length, 0, "another entity's lava hurt");
  client.emit("damage_event", { entityId: 7, sourceTypeId: idOf("lava") });
  assert.equal(lavaHurtsOf(bot as never).length, 1, "the bot's own lava hurt");
  bot.emit("death");
  assert.equal(lavaHurtsOf(bot as never).length, 0, "forgotten at a death");
});

test("lavaedge1 the owner's limit: the watch answers a body that stands at lava (within LAVA_NEAR by the server's rule), not one that walked off and burns", async () => {
  const { LAVA_NEAR, standsAtLava } = await import("./lavaHurts");
  const { world } = run40World();
  const lookup = (p: Vec3) => world.getBlock(p) as never;
  const wasServer = lavaEdgeKnobs.server;
  for (const server of [true, false]) {
    lavaEdgeKnobs.server = server;
    try {
      assert.equal(standsAtLava(lookup, V(0.039, 1, 0.2996)), true, `run 40's stand (knob ${server})`);
      assert.equal(standsAtLava(lookup, V(0.039, 1, 0.3 + LAVA_NEAR / 2)), true, "half the margin off");
      assert.equal(standsAtLava(lookup, V(0.039, 1, 0.3 + 2 * LAVA_NEAR)), false, "twice the margin off");
      assert.equal(standsAtLava(lookup, V(2.5, 1, 2.5)), false, "burning away from the lava");
    } finally {
      lavaEdgeKnobs.server = wasServer;
    }
  }
});

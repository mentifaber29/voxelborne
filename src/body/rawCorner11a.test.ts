// Round 11a (docs/phases/11a.md): z10r-s4's death (line 7f184d0, server 4, 127.0 min, "tried to swim in lava"). The model's
// mc.goTo (-2156, 36, 814) range 2 in a basalt delta: the plugin dug two blocks at a stand (-2153.5, 38, 817.5), stepped down
// one onto (-2155, 36, 816) and dropped 2 onto a lone basalt block (-2155, 34, 815) at the corner of a wall (x -2156), the
// column beside it (-2155, 814) open down to the lava sea at y 31. mineflayer-pathfinder's postProcessPath centres the nodes
// only up to the first with a block to break, so the walk aimed at the nodes' raw corners: the drop at (-2155.0, 815.0), on
// the wall's face; the body slid along the wall past the block's edge in the air, the plugin's stop at the node (reached in
// the air) took its speed over the column, and it fell 6.5 into the lava. Offline: the fixture read on server 4 after the
// death (11a-z10r-s4-step) as the client's world, mineflayer's physics and the plugin's walk emulated (testing/jumpLab.ts),
// the guards on as setupNavigation sets them; the plan by mineflayer-pathfinder's A* with the walk's movements.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { goals, Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { lavaOverTheFeetBeside, lavaStreamBeside } from "./lavaFlow";
import { bridgeOverDropCost, centreRawCornersOverDrops, centreRawLandingsOverDrops, DEADLY_DROP, FORBIDDEN, fortressDigCost, keepOffLavaAndFire, lavaNeverCost, lavaOverDigRule, rawCornerOverDeadlyDrop } from "./nav";
import { emulateWalk, labBot, labWorld, type LabWorld } from "./testing/jumpLab";
import { readSite } from "./testing/siteFixture";
import { siteWorld, type SiteWorld } from "./testing/siteWorld";

/* eslint-disable @typescript-eslint/no-require-imports */
const mcData = require("minecraft-data")("1.21.11");
const AStar = require("mineflayer-pathfinder/lib/astar") as new (start: unknown, movements: Movements, goal: goals.Goal, timeout: number, tickTimeout: number) => { compute(): Planned };
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => unknown;
const BlockFor = require("prismarine-block")(mcData);
/* eslint-enable @typescript-eslint/no-require-imports */
type Planned = { status: string; path: Array<Vec3 & { toBreak: Vec3[]; toPlace: unknown[] }> };

const V = (x: number, y: number, z: number): Vec3 => new Vec3(x, y, z);
const outside = (_x: number, y: number): string => (y < 30 ? "minecraft:lava[level=0]" : "minecraft:basalt[axis=y]");
const SITE = readSite("11a-z10r-s4-step");
/** The place as read after the death; with `dug`, the two blocks the walk dug at the stand put back (basalt). */
function place(dug = false): SiteWorld {
  const world = siteWorld(SITE, outside, 1);
  if (dug) for (const p of DUG) world.setBlockStateId(p, BlockFor.fromString("minecraft:basalt[axis=y]", 0).stateId as number);
  return world;
}
const NETHER = { game: { dimension: "minecraft:the_nether" } };
const key = (p: { x: number; y: number; z: number }): string => `${p.x},${p.y},${p.z}`;

/** The blocks inferred dug at the stand (two digs: the stone pickaxe 29 to 27 uses, 28 ticks with no key; section 3.2). */
const DUG = [V(-2155, 39, 817), V(-2155, 38, 817)];
/** The walk's start (off_magma's end, (-2144.3, 36, 815.5)) and the goal. */
const START = V(-2145, 36, 815);
const GOAL = new goals.GoalNear(-2156, 36, 814, 2);
/** The fall record's path (its first 8 nodes, the plan from the start). */
const RUN_PATH = ["-2146,36,816", "-2147,36,817", "-2148,36,818", "-2149,37,818", "-2150,37,818", "-2151,37,818", "-2152,38,818", "-2153,37,817"];
/** Where the plugin's stop and dig left the body (the fall record's 28 ticks with no key). */
const STAND = V(-2153.5, 38, 817.5);
/** The rest of the plan after the stand as the plugin aims at it: the node with the digs and the drop, at their raw corners. */
const RAW_PLAN = (): Vec3[] => [V(-2155, 37, 816), V(-2155, 35, 815)];

/** A bot over `world` with what mineflayer-pathfinder's Movements and A* read (forestLava10x.test's). */
function plannerBot(world: SiteWorld, at: Vec3): Bot {
  return {
    registry: mcData,
    version: "1.21.11",
    entity: { id: 1, position: at.offset(0.5, 0, 0.5), effects: {}, onGround: true },
    entities: {},
    health: 20,
    game: { minY: -64, height: 384, dimension: "minecraft:the_nether" },
    inventory: { items: () => [], slots: [] },
    blockAt: (p: Vec3) => world.getBlock(p),
    on: () => undefined,
    once: () => undefined,
    pathfinder: { bestHarvestTool: () => null, isMoving: () => false }
  } as unknown as Bot;
}

/** The goTo's plan over the place (setupNavigation's moves, calm: the lava step rules, dontCreateFlow, 10x's dig rule, the bridge's place rule). */
function planOver(world: SiteWorld, from: Vec3): Planned {
  const bot = plannerBot(world, from);
  const m = new Movements(bot);
  m.canDig = true;
  m.allowSprinting = true;
  m.allowParkour = true;
  m.allow1by1towers = true;
  m.maxDropDown = 4;
  m.infiniteLiquidDropdownDistance = false;
  m.dontCreateFlow = true;
  (m as unknown as { liquidCost: number }).liquidCost = 4;
  keepOffLavaAndFire(bot, m);
  const look = (p: Vec3) => world.getBlock(p);
  m.exclusionAreasStep.push((b: { position?: Vec3 }) => (b.position ? lavaNeverCost(look, b.position) : 0));
  m.exclusionAreasStep.push((b: { position?: Vec3 }) => (b.position && lavaStreamBeside(look, b.position) ? FORBIDDEN : 0));
  m.exclusionAreasStep.push((b: { position?: Vec3 }) => (b.position && lavaOverTheFeetBeside(look, b.position) ? FORBIDDEN : 0));
  m.exclusionAreasStep.push(fortressDigCost);
  m.exclusionAreasBreak.push(lavaOverDigRule(look));
  m.exclusionAreasPlace.push((b: { position?: Vec3 }) => (b.position ? bridgeOverDropCost(look, b.position) : 0));
  return new AStar(new Move(from.x, from.y, from.z, 0, 0), m, GOAL, 20000, 20000).compute();
}

test("11a: the place as the death left it: the lone block (-2155, 34, 815) at the wall's corner, the column (-2155, 814) beside it open down to the lava sea, the step (-2155, 36, 816)", () => {
  const world = place();
  const box = (x: number, y: number, z: number): string => world.getBlock(V(x, y, z))?.boundingBox ?? "?";
  const name = (x: number, y: number, z: number): string => world.getBlock(V(x, y, z))?.name ?? "?";
  assert.equal(name(-2155, 34, 815), "basalt", "the drop's landing: a lone block");
  for (let y = 35; y <= 38; y++) assert.equal(box(-2155, y, 815), "empty", `over the landing at y ${y}`);
  // The wall west of the landing's column and the step's; the column beside the landing (north) open down to the lava sea.
  for (const [y, z] of [[35, 815], [36, 815], [37, 815], [38, 815], [37, 816], [38, 816]]) assert.equal(box(-2156, y, z), "block", `the wall at -2156,${y},${z}`);
  for (let y = 36; y >= 32; y--) assert.equal(box(-2155, y, 814), "empty", `the column at y ${y}`);
  assert.equal(name(-2155, 31, 814), "lava");
  // East of the landing too: (-2154, 815) open down to lava.
  for (let y = 35; y >= 32; y--) assert.equal(box(-2154, y, 815), "empty", `east at y ${y}`);
  assert.equal(name(-2154, 31, 815), "lava");
  assert.equal(box(-2155, 36, 816), "block", "the step down's floor");
  assert.equal(box(-2154, 37, 817), "block", "the stand's floor");
  for (const p of DUG) assert.equal(box(p.x, p.y, p.z), "empty", `dug: ${p}`);
});

test("11a: the goTo's plan from its start: the run's path (its fall record's 8 nodes), then up onto the stand, down one and the drop of 2 onto the lone block; with the dug blocks back, both dug at the step down's node", () => {
  for (const dug of [false, true]) {
    const r = planOver(place(dug), START);
    assert.equal(r.status, "success");
    assert.deepEqual(r.path.slice(0, 8).map(key), RUN_PATH, `dug ${dug}`);
    assert.deepEqual(r.path.slice(8).map(key), ["-2154,38,817", "-2155,37,816", "-2155,35,815"], `dug ${dug}`);
    const digs = r.path.flatMap((n) => n.toBreak.map(key));
    assert.deepEqual(digs.sort(), dug ? DUG.map(key).sort() : [], `dug ${dug}`);
    if (dug) assert.equal(r.path[9].toBreak.length, 2, "the digs at the step down's node: from it on the plugin aims at raw corners");
  }
});

test("11a: rawCornerOverDeadlyDrop over the place: the drop's raw corner reaches over the column to the lava; the step down's (a drop of 2 beside) and centred nodes do not", () => {
  const world = place(true);
  const look = (p: Vec3) => world.getBlock(p);
  assert.equal(rawCornerOverDeadlyDrop(look, V(-2155, 35, 815)), true, "the drop onto the lone block");
  assert.equal(rawCornerOverDeadlyDrop(look, V(-2155, 37, 816)), false, "the step down: (-2155, 815) beside is a drop of 2");
  assert.equal(rawCornerOverDeadlyDrop(look, V(-2154.5, 35, 815.5)), false, "centred: the plugin's own");
  // The run's way before the digs, centred by the plugin: no raw corner. Raw, its last node (-2153, 37, 817) would reach over
  // a column down to the lava sea too ((-2153, 816), north of it): the way ran along the cavern's rim.
  for (const n of RUN_PATH) {
    const [x, y, z] = n.split(",").map(Number);
    assert.equal(rawCornerOverDeadlyDrop(look, V(x + 0.5, y, z + 0.5)), false, `the run's way: ${n}`);
  }
  assert.equal(rawCornerOverDeadlyDrop(look, V(-2153, 37, 817)), true);
});

test("11a: rawCornerOverDeadlyDrop in a plain place: a column of DEADLY_DROP or down to lava, the floor's level lava, water below, the diagonal cell and the rows a block at the body's height keeps the box out of", () => {
  const { world, set, fill } = labWorld();
  const look = (p: Vec3) => world.getBlock(p);
  // A floor at y 99 round (0, 0), the node (0, 100, 0); the columns beside cut below as each case needs.
  fill(V(-3, 99, -3), V(3, 99, 3), "stone");
  fill(V(-3, 99 - DEADLY_DROP - 5, -3), V(3, 99 - DEADLY_DROP - 5, 3), "stone");
  const n = V(0, 100, 0);
  assert.equal(rawCornerOverDeadlyDrop(look, n), false, "floors all round");
  // West (-1, 0) open down DEADLY_DROP - 1: a floor 19 under the floor's level is no deadly drop.
  for (let y = 99; y > 99 - DEADLY_DROP + 1; y--) set(V(-1, y, 0), "air");
  set(V(-1, 99 - DEADLY_DROP + 1, 0), "stone");
  assert.equal(rawCornerOverDeadlyDrop(look, n), false, "a drop of 19");
  set(V(-1, 99 - DEADLY_DROP + 1, 0), "air");
  assert.equal(rawCornerOverDeadlyDrop(look, n), true, "open DEADLY_DROP and more");
  set(V(-1, 99 - DEADLY_DROP + 1, 0), "water");
  assert.equal(rawCornerOverDeadlyDrop(look, n), false, "water breaks the fall");
  set(V(-1, 90, 0), "lava");
  assert.equal(rawCornerOverDeadlyDrop(look, n), true, "lava 9 below");
  // A block at the feet or the head in that row: the box stays out of it.
  set(V(-1, 101, 0), "stone");
  assert.equal(rawCornerOverDeadlyDrop(look, n), false, "a block at the head's height beside");
  set(V(-1, 101, 0), "air");
  set(V(-1, 100, 0), "lava");
  assert.equal(rawCornerOverDeadlyDrop(look, n), true, "lava at the feet beside");
  fill(V(-1, 80, 0), V(-1, 101, 0), "stone");
  // North (0, -1): the floor's level lava.
  set(V(0, 99, -1), "lava");
  assert.equal(rawCornerOverDeadlyDrop(look, n), true, "lava at the floor's level north");
  set(V(0, 99, -1), "stone");
  // The diagonal (-1, -1) open down to lava: only with both cells between open (here west is stone at the feet).
  for (let y = 99; y > 90; y--) set(V(-1, y, -1), "air");
  set(V(-1, 90, -1), "lava");
  assert.equal(rawCornerOverDeadlyDrop(look, n), false, "the diagonal behind a block at the feet's height");
  fill(V(-1, 100, 0), V(-1, 101, 0), "air");
  assert.equal(rawCornerOverDeadlyDrop(look, n), true, "the diagonal with both cells between open");
  // Not a raw corner: centred.
  assert.equal(rawCornerOverDeadlyDrop(look, V(0.5, 100, 0.5)), false);
});

test("11a: centreRawCornersOverDrops: the plan's raw landing over the deadly drop aimed at its middle (said), the others as they were, once", () => {
  const world = place(true);
  const bot = Object.assign(new EventEmitter(), { blockAt: (p: Vec3) => world.getBlock(p) }) as unknown as Bot;
  const said: string[] = [];
  bot.on("corner_centred" as never, ((w: string) => said.push(w)) as never);
  centreRawCornersOverDrops(bot);
  // The plan as the plugin had it after the digs (from the stand, feet 38): the step down (raw), the drop (raw).
  const path = RAW_PLAN();
  bot.emit("path_update" as never, { status: "success", path } as never);
  assert.deepEqual(path.map(key), ["-2155,37,816", "-2154.5,35,815.5"]);
  assert.deepEqual(said, ["the plan's raw landing over a deadly drop aimed at the middle: -2155,35,815"]);
  bot.emit("path_update" as never, { status: "success", path } as never);
  assert.deepEqual(path.map(key), ["-2155,37,816", "-2154.5,35,815.5"], "centred once");
  assert.equal(said.length, 1);
});

test("11a: centreRawLandingsOverDrops: only a landing (lower than the plan's node before it by more than half a block), never the plan's first node; the same raw node at the same level or higher keeps its corner", () => {
  const world = place(true);
  const look = (p: Vec3) => world.getBlock(p);
  // The drop's node after a node at 37 (a landing), at 35.4, 35 and 34 (none).
  for (const [beforeY, centred] of [[37, true], [35.4, false], [35, false], [34, false]] as Array<[number, boolean]>) {
    const path = [V(-2154.5, beforeY, 815.5), V(-2155, 35, 815)];
    assert.deepEqual(centreRawLandingsOverDrops(look, path), centred ? ["-2155,35,815"] : [], `after ${beforeY}`);
    assert.equal(path[1].x, centred ? -2154.5 : -2155);
  }
  // The plan's first node is not judged (the body's own height is no node).
  const first = [V(-2155, 35, 815)];
  assert.deepEqual(centreRawLandingsOverDrops(look, first), []);
  // The plan after the digs: the step down (raw, a landing too, its corner over the drop of 2 only) and the drop.
  const path = RAW_PLAN();
  assert.deepEqual(centreRawLandingsOverDrops(look, path), ["-2155,35,815"]);
});

test("11a: z3a-s1's tower top (8l's fixture): the next nodes' raw corners reach over the shaft once the stone beside is dug, but none is a landing: not centred", () => {
  const world = siteWorld(readSite("8l-z3a-shaft"), () => "minecraft:stone") as unknown as LabWorld;
  const look = (p: Vec3) => world.getBlock(p);
  // The shaft beside the tower (-2870, 26..47, 16191); the stone at its head's height the plan dug first (towerShaft8l's "miss").
  for (let y = 47; y >= 27; y--) assert.equal(look(V(-2870, y, 16191))?.boundingBox, "empty", `the shaft at ${y}`);
  for (let y = 48; y <= 52; y++) world.setBlockStateId(V(-2870, y, 16191), 0);
  assert.equal(rawCornerOverDeadlyDrop(look, V(-2869, 47, 16191)), true, "its corner over the shaft");
  // The step up from the tower's top and the tower on; a plan made at a jump's top, 52.1, starting at the tower's level 51.
  for (const plan of [[V(-2869, 47, 16191), V(-2869, 48, 16191), V(-2869, 49, 16191)], [V(-2869, 51, 16191), V(-2869, 52, 16191)]]) {
    const before = plan.map(key);
    assert.deepEqual(centreRawLandingsOverDrops(look, plan), [], before.join(" "));
    assert.deepEqual(plan.map(key), before);
  }
});

/** The walk from (x, z) at the stand along the plan, the guards on; `fix`: the plan through the listener as the plugin emits it. */
function walkFromTheStand(x: number, z: number, fix: boolean): ReturnType<typeof emulateWalk> {
  const world = place(false) as unknown as LabWorld;
  const bot = labBot(world, V(x, STAND.y, z), 0, NETHER);
  if (fix) centreRawCornersOverDrops(bot);
  return emulateWalk(bot, RAW_PLAN(), 60, { guard: true, jumpHold: true });
}

const near = (line: string, at: [number, number, number, string]): boolean => {
  const [, x, y, z, g] = line.split(" ");
  return Math.abs(Number(x) - at[0]) <= 0.05 && Math.abs(Number(y) - at[1]) <= 0.05 && Math.abs(Number(z) - at[2]) <= 0.05 && g === at[3];
};

test("11a: the run's walk from the stand at the raw corners (the line): the run's ticks, along the wall past the lone block, into the lava; aimed at the drop's middle (the fix): on the lone block", () => {
  const line = walkFromTheStand(STAND.x, STAND.z, false);
  // The run's fall record (ticks 80 to 91, its tenths): on the stand's corner, in the air down one, on the step's rim, off it
  // at 815.2, along the wall at x -2154.7 past the block's edge (815.0).
  for (const at of [[-2154.5, 38, 816.5, "g"], [-2154.7, 37.0, 815.75, "g"], [-2154.7, 37.0, 815.48, "g"], [-2154.7, 36.92, 815.22, "a"], [-2154.7, 36.23, 814.8, "a"], [-2154.7, 35.85, 814.7, "a"]] as Array<[number, number, number, string]>) {
    assert.ok(line.track.some((l) => near(l, at)), `the run's tick ${at.join(" ")}:\n${line.track.join("\n")}`);
  }
  assert.ok(line.lowest < 31, `into the lava sea: lowest ${line.lowest.toFixed(2)}`);
  assert.deepEqual(line.held, [], "the step guard silent (its look along the yaw goes into the wall)");
  const fix = walkFromTheStand(STAND.x, STAND.z, true);
  assert.ok(fix.lowest > 34.99, `on the lone block: lowest ${fix.lowest.toFixed(2)}\n${fix.track.join("\n")}`);
  assert.equal(Math.floor(fix.end.y + 1e-3), 35);
  assert.ok(fix.end.z > 815 && fix.end.z < 816 && fix.end.x > -2155 && fix.end.x < -2154, `on (-2155, 34, 815): ${fix.end}`);
});

test("11a: from 169 stands round the run's (x and z by 0.05 over 0.6): the raw corners fall into the lava from every one, the fix's walk from none", () => {
  let lineFell = 0;
  let fixFell = 0;
  let n = 0;
  for (let i = 0; i <= 12; i++) {
    for (let k = 0; k <= 12; k++) {
      const x = STAND.x - 0.3 + i * 0.05;
      const z = STAND.z - 0.3 + k * 0.05;
      n++;
      if (walkFromTheStand(x, z, false).lowest < 34) lineFell++;
      const fix = walkFromTheStand(x, z, true);
      if (fix.lowest < 34.99) fixFell++;
    }
  }
  assert.equal(n, 169);
  assert.equal(fixFell, 0, "the fix's walk off the lone block");
  assert.equal(lineFell, n, "the raw corners' walk");
});

// ---- 8q's two deaths of the class (lavaLedge8q.test.ts): the raw nodes there reach over the shaft down to the lava sea ---

test("11a: 8q's places: of the raw nodes after their digs that reach over the shaft, the landing (the drop, the step down) is centred; the walk from the dig so aimed stays on the ledge", () => {
  const cases = [
    { site: "8q-z4h-ledge", from: V(1743.5, 45, 478.5), nodes: [V(1743.5, 45, 478.5), V(1742, 42, 478), V(1741, 42, 479), V(1740, 42, 479), V(1739, 43, 479)], flagged: ["1742,42,478", "1741,42,479", "1740,42,479", "1739,43,479"], centred: ["1742,42,478"], floor: 41.99 },
    { site: "8q-z4b-ledge", from: V(1002.5, 39, -695.5), nodes: [V(1002.5, 39, -695.5), V(1003, 38, -697), V(1004, 38, -698), V(1005, 39, -699), V(1005, 40, -700)], flagged: ["1003,38,-697", "1004,38,-698"], centred: ["1003,38,-697"], floor: 37.99 }
  ];
  for (const c of cases) {
    const world = siteWorld(readSite(c.site), (_x, y) => (y <= 31 ? "minecraft:lava[level=0]" : "minecraft:netherrack")) as unknown as LabWorld;
    const look = (p: Vec3) => world.getBlock(p);
    assert.deepEqual(c.nodes.filter((p) => rawCornerOverDeadlyDrop(look, p)).map(key), c.flagged, c.site);
    const plan = c.nodes.map((p) => p.clone());
    assert.deepEqual(centreRawLandingsOverDrops(look, plan), c.centred, c.site);
    const bot = labBot(world, c.from, 0, NETHER);
    centreRawCornersOverDrops(bot);
    const walk = emulateWalk(bot, c.nodes.map((p) => p.clone()), 80, { guard: true, jumpHold: true });
    assert.ok(walk.lowest > c.floor, `${c.site}: off the ledge, lowest ${walk.lowest.toFixed(2)}\n${walk.track.join("\n")}`);
  }
});

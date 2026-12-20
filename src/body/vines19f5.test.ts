// Round 19f5 (docs/phases/19f5.md): the way down a ladder (the owner's word 126, 2026-12-05: yes, ladders are climbed
// down too), without a server. The plan had it before this round (19f4's open point 4 read the plugin's getMoveDown wrong): the
// line's plans go down every ladder here a cell at a time, nothing dug or placed. The walk did not: the plugin presses forward
// at a target straight under and the box meets the ladder or a wall of the shaft, which climbs. ladderDown: 19f4's column phase
// (descentKeys: no key, a slide) in a ladder's column too, and at the step off a ladder onto a landing beside and down a slide
// to 3 over it and no jump. ladderStep: the step guard reads a body in a ladder as landed. holdClutch: no clutch drop (10j) from
// a hold (the body's own planner, setupNavigation, planned one off the open walls' ladders). The pure rule, the plans, the walks
// as the plugin walks them (testing/planWalk.ts walkAsPlugin with 19f4's climb down), climbControl and the guards on a bot with
// mineflayer's physics (testing/jumpLab.ts).
// The ladders are set with waterlogged=false: prismarine-block's fromString takes a waterlogged ladder for "ladder[facing=west]"
// (the lowest state), and a waterlogged ladder is water to the physics (19f4's in-memory ladders were; the server's are not).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Movements, goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { holdTheDriftAtEdges, keepStepsOnTheirLanding, setupNavigation, stepLanding } from "./nav";
import { labBot, labWorld, type LabWorld } from "./testing/jumpLab";
import { plannerBot, pluginTargets, walkAsPlugin } from "./testing/planWalk";
import { siteBot, type SiteWorld } from "./testing/siteWorld";
import { CLIMB_PLANTS, climbControl, descentColumns, descentKeys, noClimbTraps, vineKnobs, type DescentState } from "./vines";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
const AStar = require("mineflayer-pathfinder/lib/astar");
const PluginPhysics = require("mineflayer-pathfinder/lib/physics.js") as new (bot: unknown) => {
  canStraightLine(path: Vec3[], sprint?: boolean): boolean;
  canSprintJump(path: Vec3[]): boolean;
  canWalkJump(path: Vec3[]): boolean;
};
/* eslint-enable @typescript-eslint/no-require-imports */

/** The arm: every knob of 19f2 to 19f4 on, this round's (ladderDown, ladderStep, holdClutch) on (fix) or off (line: 19f4 as merged). */
function withArm<T>(fix: boolean, f: () => T): T {
  const was = { ...vineKnobs };
  for (const k of Object.keys(vineKnobs) as Array<keyof typeof vineKnobs>) vineKnobs[k] = true;
  vineKnobs.ladderDown = fix;
  vineKnobs.ladderStep = fix;
  vineKnobs.holdClutch = fix;
  try {
    return f();
  } finally {
    Object.assign(vineKnobs, was);
  }
}

type SyncWorld = Bot["world"] & { setColumn: (x: number, z: number, c: unknown) => void; setBlockStateId: (p: Vec3, id: number) => void; getBlock: (p: Vec3) => { name: string; boundingBox: string } | null };
const stateIds = new Map<string, number>();
const stateId = (state: string): number => {
  let id = stateIds.get(state);
  if (id === undefined) {
    id = BlockFor.fromString(state, 0).stateId as number;
    stateIds.set(state, id);
  }
  return id;
};

const Y = 100;
const H = 12;
const LW = "minecraft:ladder[facing=west,waterlogged=false]";
const LE = "minecraft:ladder[facing=east,waterlogged=false]";
type Cells = ReadonlyArray<readonly [number, number, number, number, number, number, string]>;
type Place = { boxes: Cells; start: [number, number, number]; goal: [number, number, number]; column: [number, number] };
/** The server test's places (vines19f5.itest.ts), relative to the floor's top at Y - 1. */
const PLACES: Record<string, Place> = {
  shaft12: { boxes: [[-H, -1, -H, H, 11, H, "minecraft:stone"], [0, 0, 0, 0, 11, 0, LW], [-8, 0, 0, -1, 1, 0, "minecraft:air"]], start: [4, 12, 0], goal: [-7, 0, 0], column: [0, 0] },
  shaft24: { boxes: [[-H, -1, -H, H, 23, H, "minecraft:stone"], [0, 0, 0, 0, 23, 0, LW], [-8, 0, 0, -1, 1, 0, "minecraft:air"]], start: [4, 24, 0], goal: [-7, 0, 0], column: [0, 0] },
  wall12: { boxes: [[-H, -1, -H, H, -1, H, "minecraft:stone"], [2, 0, -H, H, 11, H, "minecraft:stone"], [1, 0, 0, 1, 11, 0, LW]], start: [6, 12, 0], goal: [-8, 0, 0], column: [1, 0] },
  wall24: { boxes: [[-H, -1, -H, H, -1, H, "minecraft:stone"], [2, 0, -H, H, 23, H, "minecraft:stone"], [1, 0, 0, 1, 23, 0, LW]], start: [6, 24, 0], goal: [-8, 0, 0], column: [1, 0] },
  mine: { boxes: [[-H, -1, -H, H, 20, H, "minecraft:stone"], [0, 16, 0, 8, 17, 0, "minecraft:air"], [0, 0, 0, 0, 17, 0, LE], [0, 0, 1, 0, 1, 8, "minecraft:air"]], start: [6, 16, 0], goal: [0, 0, 7], column: [0, 0] }
};

function worldOf(place: Place): SyncWorld {
  const w = new WorldFor(null).sync as SyncWorld;
  for (let cx = -2; cx <= 1; cx++) for (let cz = -2; cz <= 1; cz++) w.setColumn(cx, cz, new ChunkFor({ minY: -64, worldHeight: 384 }));
  for (const [x0, y0, z0, x1, y1, z1, s] of place.boxes) {
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) w.setBlockStateId(new Vec3(x, Y + y, z), stateId(s));
  }
  return w;
}

type Moved = { x: number; y: number; z: number; parkour?: boolean; toBreak: Vec3[]; toPlace: Vec3[]; clutch?: { x: number; y: number; z: number } };

/** nav's movements over the world (digging, towers, parkour, sprinting, maxDropDown 4) with the knobs' wrapper; the plan to the place's goal. */
function planned(w: SyncWorld, place: Place): { status: string; path: Moved[] } {
  const bot = plannerBot(w);
  const m = new Movements(bot);
  m.canDig = true;
  m.allowParkour = true;
  m.allowSprinting = true;
  m.allow1by1towers = true;
  m.maxDropDown = 4;
  noClimbTraps(bot, m);
  const [gx, gy, gz] = place.goal;
  const [sx, sy, sz] = place.start;
  // pub12: the search to its end. navPlanned below sets navigation up for a bot at each call, which makes this a process
  // of several bots, and their searches compute in slices (pathBudget.ts): one compute() gave the part of the way found
  // so far when the machine was busy, and the walk over it ended after a few ticks at the height it began at.
  const search = new AStar(new Vec3(sx, Y + sy, sz), m, new goals.GoalNear(gx, Y + gy, gz, 1), 60000, 5000) as { compute(): { status: string; path: Moved[] } };
  let found = search.compute();
  while (found.status === "partial") found = search.compute();
  return found;
}

/**
 * The body's own planner over the world (nav.ts setupNavigation: the plugin, its moves and the body's rules, 10j's clutch drop
 * among them), as lavaCellStep16m.test.ts makes it, 32 cobblestone carried as on the server; the plan to the place's goal as
 * the plugin's nodes (before its post-processing: walkAsPlugin and pluginTargets do that).
 */
function navPlanned(w: SyncWorld, place: Place): { status: string; path: Moved[] } {
  const [sx, sy, sz] = place.start;
  const at = new Vec3(sx + 0.5, Y + sy, sz + 0.5);
  const bot = siteBot(w as unknown as SiteWorld, at) as unknown as Record<string, unknown> & { registry: Bot["registry"]; entity: Record<string, unknown> };
  Object.assign(bot.entity, { onGround: true, velocity: new Vec3(0, 0, 0), height: 1.8, width: 0.6 });
  const items = (
    [
      ["cobblestone", 32],
      ["iron_pickaxe", 1]
    ] as const
  ).map(([n, c]) => ({ name: n, count: c, type: bot.registry.itemsByName[n].id }));
  const quiet = (): undefined => undefined;
  Object.assign(bot, {
    entities: {},
    health: 20,
    food: 20,
    heldItem: null,
    controlState: {},
    setControlState: quiet,
    clearControlStates: quiet,
    getMaxListeners: () => 20,
    setMaxListeners: quiet,
    removeListener: quiet,
    once: quiet,
    prependListener: quiet,
    addListener: quiet,
    emit: quiet,
    inventory: { slots: [], items: () => items },
    _client: { on: quiet, write: quiet }
  });
  (bot.world as unknown as { raycast: () => null }).raycast = () => null;
  bot.loadPlugin = (plugin: (b: unknown) => void) => plugin(bot);
  setupNavigation(bot as unknown as Bot);
  type Gen = Generator<{ result: { status: string; path: Moved[] } }>;
  const pf = (bot as unknown as Bot).pathfinder as unknown as { movements: unknown; getPathFromTo: (m: unknown, p: Vec3, g: unknown, o: object) => Gen };
  const [gx, gy, gz] = place.goal;
  const gen = pf.getPathFromTo(pf.movements, at, new goals.GoalNear(gx, Y + gy, gz, 1), { timeout: 5000, optimizePath: false });
  let r = gen.next().value.result;
  while (r.status === "partial") r = gen.next().value.result;
  return r;
}

/** Starts off the stand's middle by a few hundredths, as the server's are. */
const OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0.03, 0.02],
  [-0.04, 0.05],
  [0.07, -0.03],
  [-0.02, -0.08],
  [0.11, 0.06]
];

// ---- the pure rule ---------------------------------------------------------------------------------------------------------

test("19f5 (126): the climb down's column cells by the knob: the plants, the ladder with ladderDown on", () => {
  withArm(false, () => assert.deepEqual(descentColumns(), CLIMB_PLANTS));
  withArm(true, () => assert.deepEqual(descentColumns(), [...CLIMB_PLANTS, "ladder"]));
});

test("19f5 (126): descentKeys in a ladder's column: no key with the ladder a column cell (a ladder under no floor); the plugin's keys at its foot, on the step onto it, and in the line", () => {
  const w = worldOf(PLACES.shaft12);
  const look = (p: Vec3): { name?: string; boundingBox?: string } | null => w.getBlock(p);
  const plant = (n: string | undefined): boolean => n !== undefined && CLIMB_PLANTS.includes(n);
  const column = (n: string | undefined): boolean => plant(n) || n === "ladder";
  const state = (): DescentState => ({ creeping: false, last: null, still: 0 });
  const under = { x: 0.5, y: Y + 8, z: 0.5 };
  const none = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false, phase: "column" };
  assert.deepEqual(descentKeys(look, new Vec3(0.5, Y + 8.6, 0.5), false, under, state(), plant, column), none, "mid-shaft: no key, it slides");
  assert.deepEqual(descentKeys(look, new Vec3(0.37, Y + 8.6, 0.62), false, under, state(), plant, column), none, "off its middle too");
  assert.equal(descentKeys(look, new Vec3(0.5, Y + 8.6, 0.5), false, under, state(), plant), null, "the line (the plants alone): the plugin's keys");
  // Over the ladder's top, off the ground (the tick it drops into the shaft), the next target its top cell.
  assert.equal(descentKeys(look, new Vec3(0.5, Y + 11.9, 0.5), false, { x: 0.5, y: Y + 11, z: 0.5 }, state(), plant, column)?.phase, "column");
  // At the foot (stone under the bottom ladder): the step out into the tunnel is the plugin's.
  assert.equal(descentKeys(look, new Vec3(0.5, Y + 0.4, 0.5), false, { x: 0.5, y: Y, z: 0.5 }, state(), plant, column), null, "the foot: a floor under");
  assert.equal(descentKeys(look, new Vec3(0.5, Y + 0.6, 0.5), false, { x: -0.5, y: Y, z: 0.5 }, state(), plant, column), null, "the next target across");
  // The step onto the ladder's top from the stand beside: no crouched creep (a ladder's top is a box the body stands on).
  assert.equal(descentKeys(look, new Vec3(1.5, Y + 12, 0.5), true, { x: 0.5, y: Y + 11, z: 0.5 }, state(), plant, column), null, "the step onto the ladder: the plugin's keys");
  // The plants' rules unchanged with the ladder among the column cells (19f4's cliff: a vine over a vine, a vine over stone).
});

test("19f5 (126): descentKeys at the step off a ladder onto a landing beside and down (the open wall's drop from its ladder node 3 over the floor): no key while the landing is over 3 under the feet, then the plugin's step with its jump let go; the line's keys", () => {
  const w = worldOf(PLACES.wall12);
  const look = (p: Vec3): { name?: string; boundingBox?: string } | null => w.getBlock(p);
  const plant = (n: string | undefined): boolean => n !== undefined && CLIMB_PLANTS.includes(n);
  const column = (n: string | undefined): boolean => plant(n) || n === "ladder";
  const state = (): DescentState => ({ creeping: false, last: null, still: 0 });
  const landing = { x: 0.5, y: Y, z: 0.5 };
  const none = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false, phase: "column" };
  // The plugin counts the ladder node 3 reached from 3.99 over the floor (a block over it): there it would step off.
  for (const y of [3.97, 3.5, 3.05]) assert.deepEqual(descentKeys(look, new Vec3(1.22, Y + y, 0.5), false, landing, state(), plant, column), none, `${y} over the floor: a slide down the ladder`);
  for (const y of [3, 2.6]) assert.deepEqual(descentKeys(look, new Vec3(1.22, Y + y, 0.5), false, landing, state(), plant, column), { jump: false, phase: "off" }, `${y} over the floor: the plugin's step, no jump`);
  assert.equal(descentKeys(look, new Vec3(1.22, Y + 3.97, 0.5), false, landing, state(), plant), null, "the line: the plugin's keys");
  // Not out of the ladder (the drop's fall under way), nor a target beside in the feet's own cell's height (the foot's step).
  assert.equal(descentKeys(look, new Vec3(0.9, Y + 3.2, 0.5), false, landing, state(), plant, column), null, "out of the ladder's cell");
  assert.equal(descentKeys(look, new Vec3(1.22, Y + 0.6, 0.5), false, landing, state(), plant, column), null, "at the foot: the landing in the feet's cell's height");
});

// ---- the plans -------------------------------------------------------------------------------------------------------------

test("19f5 (126): the plans went down the ladder before this round: in each place the line's plan climbs down its column a cell at a time, nothing dug, placed or jumped; the fix's is the same", () => {
  for (const [name, place] of Object.entries(PLACES)) {
    const w = worldOf(place);
    const line = withArm(false, () => planned(w, place));
    const fix = withArm(true, () => planned(w, place));
    assert.equal(line.status, "success", name);
    assert.deepEqual(fix.path, line.path, `${name}: the same plan`);
    const [cx, cz] = place.column;
    const down = line.path.filter((n) => n.x === cx && n.z === cz).map((n) => n.y - Y);
    assert.ok(down.length >= 8, `${name}: down the ladder's column (${down.join(" ")})`);
    for (let i = 1; i < down.length; i++) assert.equal(down[i], down[i - 1] - 1, `${name}: a cell at a time (${down.join(" ")})`);
    assert.ok(line.path.every((n) => n.toBreak.length === 0 && n.toPlace.length === 0 && !n.parkour), `${name}: nothing dug, placed or jumped`);
  }
});

test("19f5 (126): holdClutch: with the body's own planner (setupNavigation, 10j's clutch drop among its moves) the line's plan on the open walls leaves the ladder 4 over the floor by a clutch drop (its block the catch's, which arms on the ground only: none placed on the server, a fall of 4 to 5.2); the fix's goes down to 3 over it and drops 3; the shafts' and the mine's plans have none in either arm", () => {
  for (const [name, place] of Object.entries(PLACES)) {
    const w = worldOf(place);
    const line = withArm(false, () => navPlanned(w, place));
    const fix = withArm(true, () => navPlanned(w, place));
    assert.equal(line.status, "success", name);
    assert.equal(fix.status, "success", name);
    const [cx, cz] = place.column;
    const leave = (path: Moved[]): string => {
      const i = path.findIndex((n, k) => k > 0 && path[k - 1].x === cx && path[k - 1].z === cz && (n.x !== cx || n.z !== cz) && n.y < path[k - 1].y);
      return i < 0 ? "none" : `${path[i - 1].y - Y}->${path[i].y - Y}${path[i].clutch ? " clutch" : ""}`;
    };
    for (const r of [line, fix]) assert.ok(r.path.every((n) => n.toBreak.length === 0 && n.toPlace.length === 0 && !n.parkour), `${name}: nothing dug, placed or jumped`);
    if (name.startsWith("wall")) {
      assert.equal(leave(line.path), "4->1 clutch", `${name}: the line's clutch drop off the ladder`);
      assert.equal(leave(fix.path), "3->0", `${name}: the fix's drop of 3 off the ladder`);
    } else {
      assert.ok(line.path.every((n) => n.clutch === undefined) && fix.path.every((n) => n.clutch === undefined), `${name}: no clutch drop`);
      assert.deepEqual(fix.path.map((n) => `${n.x},${n.y},${n.z}`), line.path.map((n) => `${n.x},${n.y},${n.z}`), `${name}: the same plan`);
    }
  }
});

test("19f5 (126): the walks down the open walls' ladders on the body's own plans as the plugin walks them: the fix's slides to 3 over the floor and steps off with no jump, a fall under 3 in every start; the line stalls at the top or drops off the clutch's 4", () => {
  const rows: string[] = [];
  for (const name of ["wall12", "wall24"]) {
    const place = PLACES[name];
    const w = worldOf(place);
    for (const fix of [false, true]) {
      const plan = withArm(fix, () => navPlanned(w, place)).path;
      for (const [dx, dz] of OFFSETS) {
        const walked = withArm(fix, () => walkAsPlugin(w, new Vec3(place.start[0] + 0.5 + dx, Y + place.start[1], place.start[2] + 0.5 + dz), plan, { descend: true, restTicks: 0 }));
        rows.push(`${name} ${fix ? "fix" : "line"} ${dx},${dz}: ${walked.end} fall ${walked.fall}`);
        if (fix) {
          assert.equal(walked.end, "reached", rows[rows.length - 1]);
          assert.ok(walked.fall < 2.5, `the fix: a fall under 3 (${rows[rows.length - 1]})`);
        } else assert.ok(walked.end !== "reached" || walked.fall >= 4, `the line: a stall at the top or the clutch's fall (${rows[rows.length - 1]})`);
      }
    }
  }
});

// ---- the walks as the plugin walks them ------------------------------------------------------------------------------------

test("19f5 (126): the walks down the ladders as the plugin walks them (19f4's climb down on): the line's keys push into the ladder and climb, and stall at the top in some; the fix slides down every one", () => {
  const rows: string[] = [];
  let lineStalls = 0;
  for (const [name, place] of Object.entries(PLACES)) {
    const w = worldOf(place);
    const plan = withArm(true, () => planned(w, place)).path;
    for (const fix of [false, true]) {
      for (const [dx, dz] of OFFSETS) {
        let ups = 0;
        let lastY = Infinity;
        const walked = withArm(fix, () =>
          walkAsPlugin(w, new Vec3(place.start[0] + 0.5 + dx, Y + place.start[1], place.start[2] + 0.5 + dz), plan, {
            descend: true,
            restTicks: 0,
            trace: (_t, p) => {
              if (w.getBlock(p.floored())?.name === "ladder" && p.y > lastY + 0.01) ups++;
              lastY = p.y;
            }
          })
        );
        rows.push(`${name} ${fix ? "fix" : "line"} ${dx},${dz}: ${walked.end} up ${ups} fall ${walked.fall}`);
        if (fix) {
          assert.equal(walked.end, "reached", rows[rows.length - 1]);
          assert.ok(ups <= 2, `the fix climbs no more than the shaft's entry: ${rows[rows.length - 1]}`);
          assert.ok(walked.fall <= 4, `no fall past the plan's own drop: ${rows[rows.length - 1]}`);
        } else if (walked.end !== "reached") lineStalls++;
      }
    }
  }
  assert.ok(lineStalls >= 5, `the line stalls in some walks (${lineStalls}):\n${rows.join("\n")}`);
});

// ---- climbControl on a bot with mineflayer's physics -------------------------------------------------------------------------

test("19f5 (126): climbControl in a ladder shaft with the plugin's way under way and its next target under: ladderDown lets go of the plugin's forward and sprint, and the body slides at the game's 0.15 a tick; off, the keys stay as the plugin set them", () => {
  const run = (fix: boolean): { y: number; forward: boolean; words: string[] } => {
    const lab = labWorld();
    lab.fill(new Vec3(-2, 0, -2), new Vec3(2, 20, 2), "stone");
    lab.fill(new Vec3(0, 1, 0), new Vec3(0, 20, 0), LW);
    const bot = labBot(lab.world, new Vec3(0.5, 15, 0.5), 0);
    bot.entity.onGround = false;
    (bot as unknown as { pathfinder: { isMoving: () => boolean } }).pathfinder = { isMoving: () => true };
    const words: string[] = [];
    bot.on("climb_hold" as never, ((w: string) => words.push(w)) as never);
    const tick = withArm(fix, () => climbControl(bot, () => ({ x: 0.5, y: Math.floor(bot.entity.position.y) - 1, z: 0.5 })));
    let forward = false;
    withArm(fix, () => {
      for (let i = 0; i < 20; i++) {
        // The plugin's keys this tick: forward and sprint at the target under.
        bot.setControlState("forward", true);
        bot.setControlState("sprint", true);
        tick();
        forward = bot.controlState.forward;
        bot.tick();
      }
    });
    return { y: bot.entity.position.y, forward, words };
  };
  const fix = run(true);
  assert.equal(fix.forward, false, "the fix: forward let go");
  assert.ok(fix.y < 15 - 2.5, `the fix: slid (${fix.y.toFixed(2)})`);
  assert.match(fix.words[0] ?? "", /in ladder: the way down the column: no key/);
  const line = run(false);
  assert.equal(line.forward, true, "the line: the plugin's forward kept");
  assert.equal(line.words.length, 0);
});

// ---- the step onto a ladder on an open wall, with the body's guards -----------------------------------------------------------

/**
 * The plan walked as the server walks it, the guards as setupNavigation runs them after the plugin's keys each tick: the step
 * guard (nav.ts keepStepsOnTheirLanding), the drift's hold (holdTheDriftAtEdges), the climb's hands (vines.ts climbControl);
 * the body with mineflayer's physics (testing/jumpLab.ts labBot), the plugin's keys as its monitorMovement presses them at its
 * postProcessPath's targets (testing/planWalk.ts pluginTargets). Not nav's wedged watch (its recentre after 1.5 s still).
 */
function guardedWalk(place: Place, fix: boolean, dx: number, dz: number, ticks = 600): { reached: boolean; held: number; ticks: number; ups: number; lowest: number; fall: number } {
  const w = worldOf(place);
  const plan = withArm(true, () => planned(w, place)).path;
  const path = pluginTargets(w, plan);
  return withArm(fix, () => {
    const bot = labBot(w as unknown as LabWorld, new Vec3(place.start[0] + 0.5 + dx, Y + place.start[1], place.start[2] + 0.5 + dz), Math.PI / 2);
    (bot as unknown as { pathfinder: { isMoving: () => boolean } }).pathfinder = { isMoving: () => path.length > 0 };
    const drift = holdTheDriftAtEdges(bot);
    const step = keepStepsOnTheirLanding(bot, () => 4, () => drift.holding());
    const climb = climbControl(bot, () => path[0] ?? null);
    const helper = new PluginPhysics(bot);
    let held = 0;
    bot.on("step_held" as never, (() => held++) as never);
    let ups = 0;
    let lowest = bot.entity.position.y;
    let fall = 0;
    let from: number | null = null;
    for (let t = 0; t < ticks; t++) {
      const p = bot.entity.position;
      if (path.length > 0 && Math.abs(path[0].x - p.x) <= 0.35 && Math.abs(path[0].z - p.z) <= 0.35 && Math.abs(path[0].y - p.y) < 1) path.shift();
      if (path.length === 0) {
        bot.clearControlStates();
        return { reached: true, held, ticks: t, ups, lowest, fall };
      }
      bot.entity.yaw = Math.atan2(-(path[0].x - p.x), -(path[0].z - p.z));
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
      step();
      drift();
      climb();
      const y0 = bot.entity.position.y;
      bot.tick();
      const q = bot.entity.position;
      const ladder = w.getBlock(q.floored())?.name === "ladder";
      if (ladder && q.y > y0 + 0.01) ups++;
      if (bot.entity.onGround || ladder) {
        if (from !== null) fall = Math.max(fall, from - q.y);
        from = null;
      } else from ??= q.y;
      lowest = Math.min(lowest, q.y);
    }
    return { reached: false, held, ticks, ups, lowest, fall };
  });
}

test("19f5 (126): stepLanding at the open wall's rim (the body on the ladder's top box, as on the server's 8291.63): the guard's one-tick step into the ladder reads as a fall the whole look long in the line, as a landing in the fix; the keys held on across the column miss in both", () => {
  const w = worldOf(PLACES.wall12);
  const at = (x: number, z = 0.5): ReturnType<typeof labBot> => {
    const bot = labBot(w as unknown as LabWorld, new Vec3(x, Y + 12, z), Math.PI / 2);
    bot.tick();
    return bot;
  };
  const walk = { forward: true, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };
  for (const x of [1.63, 1.7]) {
    withArm(false, () => assert.equal(stepLanding(at(x), walk, 4, 1, false), "misses", `the line at x ${x}: still in the ladder at the look's end, read as falling`));
    withArm(true, () => assert.equal(stepLanding(at(x), walk, 4, 1, false), "lands", `the fix at x ${x}: in the ladder at the look's end`));
    for (const fix of [false, true]) withArm(fix, () => assert.equal(stepLanding(at(x), walk, 4), "misses", `forward held the whole look: across the one-wide column and off it (${fix ? "fix" : "line"})`));
  }
  // Where the wall has no ladder (z 3): the step off the rim misses in both arms.
  for (const fix of [false, true]) withArm(fix, () => assert.equal(stepLanding(at(2.25, 3.5), walk, 4, 4, false), "misses"));
});

test("19f5 (126): the walk down the open wall's ladder with the step guard and the drift's hold: the line is held at the rim (no wedged watch here: for good); the fix steps onto the ladder and climbs down it, the column kept", () => {
  for (const name of ["wall12", "wall24"]) {
    for (const [dx, dz] of OFFSETS) {
      const line = guardedWalk(PLACES[name], false, dx, dz);
      assert.equal(line.reached, false, `${name} line ${dx},${dz}: ${JSON.stringify(line)}`);
      assert.ok(line.held > 100 && line.lowest >= Y + 12 - 0.01, `${name} line: held at the rim (${JSON.stringify(line)})`);
      const fix = guardedWalk(PLACES[name], true, dx, dz);
      assert.equal(fix.reached, true, `${name} fix ${dx},${dz}: ${JSON.stringify(fix)}`);
      assert.ok(fix.fall <= 4.1, `${name} fix: no fall past the plan's own drop at the foot (${JSON.stringify(fix)})`);
    }
  }
});

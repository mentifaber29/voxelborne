// Round 11i (docs/phases/11i.md): z10x-s2's death (124.9 min, "doomed to fall by Skeleton"). The bot swam up a waterfall one
// block wide that hangs free in a huge cave (x 6540, z 6091, from y -2 down to the floor at -44); at y -16.4 a skeleton's
// arrow from a ledge of the west wall (6540.6, -13, 6082) pushed it across (z+) out of the column, and it fell 25.8 onto the
// floor. Here, offline on the fixture read on the run's own server: take_cover's way back no longer goes back down the climb
// it made in water (fightEdge.ts walkableBackFrom, pushClearPointBack), and the fall reflex steers the bot back into the
// water it was pushed out of (fallBreak.ts steerBackIntoWater).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { fallDamage, predictFall, steerBackIntoWater, type SimState, type SimWorld, type Simulator, type SteerState } from "./fallBreak";
import { pushCarriesOver, pushClearPointBack, unsafeDrop, walkableBackFrom, WATER_CLIMB_RISE } from "./fightEdge";
import { USE_PACE, usePaceKeys } from "./useSlow";
import { readSite, siteLookup } from "./testing/siteFixture";
import { siteWorld } from "./testing/siteWorld";

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("prismarine-registry")("1.21.11");
const physicsModule = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] })) as {
  Physics: (data: unknown, world: SimWorld) => Simulator;
  PlayerState: new (bot: unknown, control: Record<string, boolean>) => SimState;
};
/* eslint-enable @typescript-eslint/no-require-imports */

const SITE = readSite("11i-z10x-column");
const cave = siteLookup(SITE);
const lookup = (p: Vec3): { name: string; boundingBox: string } | null => cave(p);

/** The waterfall's cell across, the skeleton's feet on its ledge, its eyes. */
const FALL = { x: 6540.5, z: 6091.5 };
const SKELETON = { x: 6540.6, y: -13, z: 6082 };
const SKELETON_EYE = { x: 6540.6, y: -11.4, z: 6082 };

/** The run's way: on the cave floor to the pool at the waterfall's foot, then up the column a point a block, to -16.4. */
function theClimb(): Vec3Like[] {
  const trail: Vec3Like[] = [
    { x: 6532.8, y: -41, z: 6099.5 },
    { x: 6534.6, y: -42, z: 6097.5 },
    { x: 6536.5, y: -42, z: 6095.5 },
    { x: 6538.8, y: -42, z: 6094.3 },
    { x: 6540.25, y: -42, z: 6093.3 }
  ];
  for (let y = -40.4; y <= -16.4 + 1e-9; y += 1) trail.push({ x: FALL.x, y: Math.round(y * 10) / 10, z: FALL.z });
  return trail;
}

test("11i: the place: a waterfall one block wide hanging free in the cave from the roof's source down to the floor, open air round it", () => {
  assert.equal(cave(new Vec3(6540, -1, 6090))?.name, "water", "the source in the roof");
  for (let y = -42; y <= -2; y++) assert.equal(cave(new Vec3(6540, y, 6091))?.name, "water", `the column at y ${y}`);
  assert.equal(cave(new Vec3(6540, -43, 6091))?.boundingBox, "block", "the cave floor under it");
  // Open air round it at the death's height, the floor 26 under its z+ side.
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) assert.equal(cave(new Vec3(6540 + dx, -17, 6091 + dz))?.boundingBox, "empty");
  let floor = -17;
  while (cave(new Vec3(6540, floor, 6093))?.boundingBox !== "block") floor -= 1;
  assert.equal(floor, -43);
  // The skeleton's ledge: the step of the west wall it stood on.
  assert.equal(cave(new Vec3(6540, -14, 6081))?.boundingBox, "block");
  assert.equal(cave(new Vec3(6540, -13, 6082))?.boundingBox, "empty");
});

test("11i: take_cover's way back from the column's top: the line's point 12 down inside the water, none past the climb now", () => {
  const trail = theClimb();
  // take_cover's look at the stand (offTheEdgeFirst): on the feet's level, the push from the skeleton z+ over the drop of 25.
  const here = { x: 6540.4, y: Math.floor(-16.3 + 0.01), z: 6092.4 };
  assert.equal(pushCarriesOver(lookup, here, { x: here.x - SKELETON_EYE.x, z: here.z - SKELETON_EYE.z }, 18.6), true);
  // Why the line took a point down the column: no floor of its own there (no drop "beside" it), and from about y -28 on the
  // push's drop is under the health's (unsafeDrop(18.6) = 16).
  assert.equal(unsafeDrop(18.6), 16);
  const lineChoice = trail
    .slice()
    .reverse()
    .find((p) => Math.hypot(p.x - here.x, p.y - here.y, p.z - here.z) >= 1.5 && !pushCarriesOver(lookup, p, { x: p.x - SKELETON_EYE.x, z: p.z - SKELETON_EYE.z }, 18.6));
  assert.deepEqual(lineChoice, { x: FALL.x, y: -28.4, z: FALL.z }, "the run's 'to (6541, -29, 6092)'");
  // Every leg of the column rose a block with the feet in water: the climb. The walkable way back begins after its last leg.
  assert.ok(WATER_CLIMB_RISE <= 1);
  assert.equal(walkableBackFrom(lookup, trail), trail.length - 1);
  assert.equal(pushClearPointBack(lookup, trail, here, SKELETON_EYE, 18.6, () => false), null);
  // Out of the water and on along a ledge after the climb, the ledge's points are a way back still (not the column).
  const ledge = [...trail, { x: 6540.5, y: -16, z: 6092.8 }, { x: 6540.5, y: -16, z: 6093.8 }];
  assert.equal(walkableBackFrom(lookup, ledge), trail.length - 1);
});

test("11i: no cut on a walk up dry steps, along level water, or down into water; one where the feet swam up", () => {
  // A made-up stair (dry), a pool (water at y 0..2), and a column of water (x 10, y 0..9).
  const made = (p: Vec3): { name: string; boundingBox: string } | null => {
    const { x, y, z } = p.floored();
    if (x === 10 && z === 0 && y >= 0 && y <= 9) return { name: "water", boundingBox: "empty" };
    if (x >= 20 && x <= 30 && y >= 0 && y <= 2) return { name: "water", boundingBox: "empty" };
    if (x < 0 && y < -x) return { name: "stone", boundingBox: "block" };
    return { name: "air", boundingBox: "empty" };
  };
  const stairs = [-1, -2, -3, -4, -5].map((x) => ({ x: x + 0.5, y: -x, z: 0.5 }));
  assert.equal(walkableBackFrom(made, stairs), 0, "dry steps up");
  const swimAcross = [20, 21, 22, 23, 24].map((x) => ({ x: x + 0.5, y: 1.2, z: 0.5 }));
  assert.equal(walkableBackFrom(made, swimAcross), 0, "level water");
  const downInto = [9, 8, 7, 6].map((y) => ({ x: 10.5, y, z: 0.5 }));
  assert.equal(walkableBackFrom(made, downInto), 0, "a way down the column (the legs go down)");
  const up = [1, 2, 3, 4, 5].map((y) => ({ x: 10.5, y: y + 0.1, z: 0.5 }));
  assert.equal(walkableBackFrom(made, [{ x: 9.5, y: 1, z: 0.5 }, ...up]), up.length, "swum up: only the last point");
});

// ---- the fall reflex's way back into the water ----------------------------------------------------------------

const WORLD = siteWorld(SITE, (_x, y) => (y < -50 ? "minecraft:deepslate" : y > 0 ? "minecraft:stone" : "minecraft:air")) as unknown as SimWorld;
const physics = physicsModule.Physics(registry, WORLD);
const NONE = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };

function body(pos: Vec3, vel: Vec3, inWater: boolean): { bot: unknown } {
  return {
    bot: {
      version: "1.21.11",
      entity: { position: pos.clone(), velocity: vel.clone(), onGround: false, isInWater: inWater, isInLava: false, isInWeb: false, isCollidedHorizontally: false, isCollidedVertically: false, elytraFlying: false, attributes: {}, yaw: 0, pitch: 0, effects: {} },
      jumpTicks: 0,
      jumpQueued: false,
      fireworkRocketDuration: 0,
      inventory: { slots: [] }
    }
  };
}

/** The run's push: the bot in the column at y -16.2, rising with the jump held, the arrow's motion 0.32 across z+; the ticks until out of the water. */
function pushedOut(): { pos: Vec3; vel: Vec3; ticks: number; descended: number } {
  const { bot } = body(new Vec3(6540.5, -16.2, 6091.46), new Vec3(0, -0.03, 0.32), true);
  const s = new physicsModule.PlayerState(bot, { ...NONE, jump: true });
  let ticks = 0;
  let top = s.pos.y;
  while (s.isInWater && ticks < 20) {
    if (ticks >= 2) (s as unknown as SteerState).control = NONE;
    physics.simulatePlayer(s, WORLD);
    top = Math.max(top, s.pos.y);
    ticks += 1;
  }
  return { pos: s.pos.clone(), vel: s.vel.clone(), ticks, descended: Math.max(0, top - s.pos.y) };
}

function stateAt(pos: Vec3, vel: Vec3): (control: Record<string, boolean>) => SteerState {
  return (control) => new physicsModule.PlayerState(body(pos, vel, false).bot, control) as unknown as SteerState;
}

test("11i: an arrow's push carries the bot out of the column in a handful of ticks with no key; the plain fall is the death", () => {
  const out = pushedOut();
  assert.ok(out.ticks >= 3 && out.ticks <= 7, `out of the water after ${out.ticks} ticks`);
  assert.ok(out.pos.z > 6092.3, "the box past the column's face");
  const plain = predictFall(physics, WORLD, new physicsModule.PlayerState(body(out.pos, out.vel, false).bot, NONE), out.descended, -64);
  assert.equal(plain.outcome, "ground");
  assert.equal(Math.floor(plain.feet.y), -42);
  assert.ok(fallDamage(plain.distance) >= 20, `a fall of ${plain.distance.toFixed(1)}`);
});

test("11i: steered toward the column's middle from up to 9 ticks out of it, the fall ends in the water; none for a fall outlived with the margin or with no water near", () => {
  const out = pushedOut();
  let pos = out.pos.clone();
  let vel = out.vel.clone();
  let descended = out.descended;
  const s = new physicsModule.PlayerState(body(pos, vel, false).bot, NONE);
  for (let late = 0; late <= 9; late++) {
    const decision = steerBackIntoWater(physics, WORLD, stateAt(pos, vel), { x: FALL.x, z: FALL.z }, descended, -64, 18.6);
    assert.ok(decision, `${late} ticks out: steered back`);
    assert.equal(decision.plain.outcome, "ground");
    assert.equal(decision.steered.outcome, "ends");
    assert.ok(decision.steered.feet.y > -40, `back in the water at y ${decision.steered.feet.y.toFixed(1)}, above the pool`);
    const before = s.pos.y;
    physics.simulatePlayer(s, WORLD);
    descended += Math.max(0, before - s.pos.y);
    pos = s.pos.clone();
    vel = s.vel.clone();
  }
  // A step off a block two high beside the column: the plain fall hurts nothing.
  assert.equal(steerBackIntoWater(physics, WORLD, stateAt(new Vec3(6542.5, -42, 6093.5), new Vec3(0, 0, 0.1)), { x: FALL.x, z: FALL.z }, 0, -64, 20), null);
  // A fall the health outlives with the margin: a column of water 20 high beside a floor 9 under the body (a fall's hurt of
  // 6): none at 20 (14 left), steered back at 10 (4 left).
  const column = siteWorld(
    { name: "made", dim: "overworld", from: "made", kept: { x0: 10, x1: 10, y0: 0, y1: 20, z0: 0, z1: 0 }, palette: ["minecraft:water[level=8]"], rows: Array.from({ length: 21 }, (_, y) => [y, 0, [[0, 1, 0]]] as [number, number, Array<[number, number, number]>]) },
    (_x, y) => (y < 0 ? "minecraft:stone" : "minecraft:air")
  ) as unknown as SimWorld;
  const columnPhysics = physicsModule.Physics(registry, column);
  const beside = (control: Record<string, boolean>): SteerState => new physicsModule.PlayerState(body(new Vec3(11.45, 9, 0.5), new Vec3(0.1, 0, 0), false).bot, control) as unknown as SteerState;
  assert.equal(steerBackIntoWater(columnPhysics, column, beside, { x: 10.5, z: 0.5 }, 0, -64, 20), null, "a fall of 9 at 20");
  assert.ok(steerBackIntoWater(columnPhysics, column, beside, { x: 10.5, z: 0.5 }, 0, -64, 10), "a fall of 9 at 10");
  // Far from any water (the cave's east part): no way back into water.
  assert.equal(steerBackIntoWater(physics, WORLD, stateAt(new Vec3(6556.5, -16, 6095.5), new Vec3(0, 0, 0.1)), { x: 6556.5, z: 6094.5 }, 0, -64, 20), null);
});

// old3 (docs/phases/old3.md, fallBreak.ts waterBackKnobs.freeHand): the reps that died in the server test had the shield still up as
// the push carried the bot out of the column; 11i's decision then reads the steer at 15l's pace (a fifth, no sprint) and finds none.
test("old3: with a shield raised (15l's pace in the simulation) no steer back is found from the push's ticks; read with the hand let go, every one", () => {
  // useSlow.ts installUseSlow's wrap of simulatePlayer while an item is in use: the keys at a fifth, no sprint begun.
  const paced: Simulator = {
    simulatePlayer: (state, world) => {
      const st = state as unknown as SteerState;
      const keys = st.control as unknown as Record<string, boolean>;
      (st as unknown as { control: unknown }).control = { ...usePaceKeys(keys as Record<string, unknown>, USE_PACE), sprint: false };
      try {
        return physics.simulatePlayer(state, world);
      } finally {
        (st as unknown as { control: unknown }).control = keys;
      }
    }
  };
  const out = pushedOut();
  let pos = out.pos.clone();
  let vel = out.vel.clone();
  let descended = out.descended;
  const s = new physicsModule.PlayerState(body(pos, vel, false).bot, NONE);
  const found: string[] = [];
  for (let late = 0; late <= 3; late++) {
    const up = steerBackIntoWater(paced, WORLD, stateAt(pos, vel), { x: FALL.x, z: FALL.z }, descended, -64, 19.1);
    const free = steerBackIntoWater(physics, WORLD, stateAt(pos, vel), { x: FALL.x, z: FALL.z }, descended, -64, 19.1);
    found.push(`${late}: up ${up ? "steer" : "none"}, free ${free ? "steer" : "none"}`);
    assert.equal(up, null, `${late} ticks out with the shield up: ${found.join("; ")}`);
    assert.ok(free, `${late} ticks out with the hand let go: ${found.join("; ")}`);
    const before = s.pos.y;
    physics.simulatePlayer(s, WORLD);
    descended += Math.max(0, before - s.pos.y);
    pos = s.pos.clone();
    vel = s.vel.clone();
  }
});

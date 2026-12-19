import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { REACH, dimensionRefusal, eyeOf, fallDamage, landingFactor, predictFall, supportUnder, waterTarget, worthBreaking, type SimState, type SimWorld, type Simulator } from "./fallBreak";

// The physics and blocks mineflayer moves the bot by, on a world made up here.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const mcData = require("minecraft-data")("1.21.11");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const registry = require("prismarine-registry")("1.21.11");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const BlockClass = require("prismarine-block")(registry) as { fromStateId(id: number, biome: number): Block };
// eslint-disable-next-line @typescript-eslint/no-require-imports
const physicsModule = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] })) as {
  Physics: (data: unknown, world: SimWorld) => Simulator;
  PlayerState: new (bot: unknown, control: Record<string, boolean>) => SimState;
};

type Layout = (p: Vec3) => string;

function world(layout: Layout): SimWorld {
  return {
    getBlock: (p: Vec3) => {
      const name = layout(p.floored());
      const [base, state] = name.split("[");
      const data = mcData.blocksByName[base];
      let id = data.defaultState as number;
      if (state) {
        // The few states the tests need: a bottom slab, an unwaterlogged one.
        const wanted = Object.fromEntries(state.replace("]", "").split(",").map((kv) => kv.split("=")));
        for (let s = data.minStateId as number; s <= (data.maxStateId as number); s++) {
          const b = BlockClass.fromStateId(s, 0) as Block & { getProperties(): Record<string, unknown> };
          const props = b.getProperties();
          if (Object.entries(wanted).every(([k, v]) => String(props[k]) === v)) {
            id = s;
            break;
          }
        }
      }
      const block = BlockClass.fromStateId(id, 0);
      block.position = p.floored();
      return block;
    }
  };
}

function fall(layout: Layout, from: Vec3, velocity = new Vec3(0, 0, 0), minY = -64) {
  const w = world(layout);
  const physics = physicsModule.Physics(mcData, w);
  const bot = {
    version: "1.21.11",
    entity: { position: from.clone(), velocity: velocity.clone(), onGround: false, isInWater: false, isInLava: false, isInWeb: false, isCollidedHorizontally: false, isCollidedVertically: false, elytraFlying: false, attributes: {}, yaw: 0, pitch: 0, effects: {} },
    jumpTicks: 0,
    jumpQueued: false,
    fireworkRocketDuration: 0,
    inventory: { slots: [] }
  };
  const state = new physicsModule.PlayerState(bot, { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false });
  return { prediction: predictFall(physics, w, state, 0, minY, 200), world: w };
}

const flat = (top: number, below = "stone"): Layout => (p) => (p.y < top ? below : "air");

test("fall damage is the distance beyond 3, rounded up, times what the landing block takes off", () => {
  assert.equal(fallDamage(3), 0);
  assert.equal(fallDamage(3.4), 1);
  assert.equal(fallDamage(4), 1);
  assert.equal(fallDamage(5), 2);
  assert.equal(fallDamage(23), 20);
  assert.equal(fallDamage(23, landingFactor("hay_block")), 4);
  assert.equal(landingFactor("red_bed"), 0.5);
  assert.equal(landingFactor("slime_block"), 0);
  assert.equal(landingFactor("stone"), 1);
});

test("it breaks a fall that takes 2 or more, or one that would kill; not the pathfinder's own drops of 4", () => {
  assert.equal(worthBreaking(1, 20), false);
  assert.equal(worthBreaking(2, 20), true);
  assert.equal(worthBreaking(1, 1), true);
  assert.equal(worthBreaking(0, 0.5), false);
  assert.equal(dimensionRefusal("minecraft:the_nether"), "water evaporates in the_nether");
  assert.equal(dimensionRefusal("the_end"), null);
  assert.equal(dimensionRefusal("overworld"), null);
});

test("a fall onto flat ground is followed to the landing, with its distance and the block that takes it", () => {
  const { prediction } = fall(flat(60), new Vec3(0.5, 100, 0.5));
  assert.equal(prediction.outcome, "ground");
  assert.equal(prediction.feet.y, 60);
  assert.ok(Math.abs(prediction.distance - 40) < 1e-6);
  assert.equal(prediction.support?.name, "stone");
  assert.deepEqual(prediction.support?.position, new Vec3(0, 59, 0));
  // 36 ticks, as the game's fall from 40.
  assert.ok(prediction.ticks >= 35 && prediction.ticks <= 37, `${prediction.ticks} ticks`);
});

test("a fall with a sideways speed lands where that speed takes it, not under where it started", () => {
  // Thrown east at 1 block a tick over a floor that ends: the landing is several blocks east.
  const { prediction } = fall(flat(60), new Vec3(0.5, 80, 0.5), new Vec3(1, 0.4, 0));
  assert.equal(prediction.outcome, "ground");
  assert.ok(prediction.feet.x > 6, `landed at x ${prediction.feet.x.toFixed(2)}`);
  assert.equal(prediction.support?.position.x, Math.floor(prediction.feet.x));
});

test("into a pool, into lava, into the void: the fall ends without a landing to break", () => {
  const pool = fall((p) => (p.y < 59 ? "stone" : p.y === 59 && Math.abs(p.x) < 3 && Math.abs(p.z) < 3 ? "water" : "air"), new Vec3(0.5, 90, 0.5)).prediction;
  assert.equal(pool.outcome, "ends");
  const lava = fall((p) => (p.y < 59 ? "stone" : p.y === 59 ? "lava" : "air"), new Vec3(0.5, 90, 0.5)).prediction;
  assert.equal(lava.outcome, "lava");
  const voidFall = fall(() => "air", new Vec3(0.5, 40, 0.5), new Vec3(0, 0, 0), 0).prediction;
  assert.equal(voidFall.outcome, "void");
  const ladder = fall((p) => (p.y < 59 ? "stone" : p.x === 1 && p.z === 0 && p.y < 70 ? "stone" : p.x === 0 && p.z === 0 && p.y < 70 ? "ladder[facing=west]" : "air"), new Vec3(0.5, 90, 0.5)).prediction;
  assert.equal(ladder.outcome, "ends");
});

test("at a pillar's edge, the block under the box is the one that takes the landing", () => {
  // A 1x1 pillar at x 0, z 0, top at 70; the bot's middle 0.25 out over its east edge.
  const layout: Layout = (p) => (p.y < 50 ? "stone" : p.x === 0 && p.z === 0 && p.y < 70 ? "stone" : "air");
  const { prediction, world: w } = fall(layout, new Vec3(1.25, 90, 0.5));
  assert.equal(prediction.outcome, "ground");
  assert.equal(prediction.feet.y, 70);
  assert.deepEqual(prediction.support?.position, new Vec3(0, 69, 0));
  assert.deepEqual(supportUnder(w, new Vec3(1.25, 70, 0.5))?.position, new Vec3(0, 69, 0));
});

test("where the water goes: above a full block, into a bottom slab, and not where it would stand below the feet", () => {
  const layout: Layout = (p) => (p.y < 59 ? "stone" : p.y === 59 && p.x === 1 ? "oak_slab[type=bottom,waterlogged=false]" : p.y === 59 && p.x === 2 ? "oak_leaves[waterlogged=false]" : p.y === 59 && p.x === 3 ? "iron_bars[waterlogged=false]" : p.y === 60 && p.x === 4 ? "stone" : p.y === 59 ? "stone" : "air");
  const w = world(layout);
  const at = (x: number, y = 59): Block => w.getBlock(new Vec3(x, y, 0)) as Block;
  const stone = waterTarget(w, at(0), 60);
  assert.ok("cell" in stone);
  assert.deepEqual(stone.cell, new Vec3(0, 60, 0));
  const slab = waterTarget(w, at(1), 59.5);
  assert.ok("cell" in slab, JSON.stringify(slab));
  assert.deepEqual(slab.cell, new Vec3(1, 59, 0));
  const leaves = waterTarget(w, at(2), 60);
  assert.ok("why" in leaves && /goes into it/.test(leaves.why));
  // The bars at x 3 have the stone at (4, 60, 0) beside the cell above them: poured against that.
  const bars = waterTarget(w, at(3), 60);
  assert.ok("cell" in bars && bars.clicks.length === 1 && bars.clicks[0].against.x === 4);
  const covered = waterTarget(w, at(4, 59), 60);
  assert.ok("why" in covered && /holds stone/.test(covered.why));
  // The top of a full block is clicked on its top face, a bottom slab's at its half height.
  assert.ok("cell" in stone && stone.clicks[0].face === 1 && stone.clicks[0].aimAt(new Vec3(0.5, 64, 0.5)).y === 60);
  assert.ok("cell" in slab && slab.clicks[0].aimAt(new Vec3(1.5, 64, 0.5)).y === 59.5);
});

test("onto bars or leaves the water can still come from a full block beside the cell above them, or over it", () => {
  // Bars at (0, 59, 0); stone beside the cell above them at (1, 60, 0); leaves at (5, 59, 0) under a stone at (5, 61, 0).
  const layout: Layout = (p) =>
    p.x === 0 && p.y === 59 && p.z === 0 ? "iron_bars[waterlogged=false]" : p.x === 1 && p.y === 60 && p.z === 0 ? "stone" : p.x === 5 && p.y === 59 && p.z === 0 ? "oak_leaves[waterlogged=false]" : p.x === 5 && p.y === 61 && p.z === 0 ? "stone" : p.y < 59 ? "stone" : "air";
  const w = world(layout);
  const bars = waterTarget(w, w.getBlock(new Vec3(0, 59, 0)) as Block, 60);
  assert.ok("cell" in bars, JSON.stringify(bars));
  assert.deepEqual(bars.cell, new Vec3(0, 60, 0));
  assert.equal(bars.clicks.length, 1);
  assert.deepEqual(bars.clicks[0].against, new Vec3(1, 60, 0));
  assert.equal(bars.clicks[0].face, 4, "the stone's west face");
  assert.equal(bars.clicks[0].aimAt(new Vec3(0.5, 63, 0.5)).x, 1);
  const leaves = waterTarget(w, w.getBlock(new Vec3(5, 59, 0)) as Block, 60);
  assert.ok("cell" in leaves, JSON.stringify(leaves));
  assert.equal(leaves.clicks[0].face, 0, "the underside of the stone over the cell");
});

test("from 10 to 80 blocks the landing block comes within reach in at least one tick before the landing", () => {
  const ticksInReach: Record<number, number> = {};
  for (const height of [5, 10, 23, 40, 80]) {
    const { prediction } = fall(flat(60), new Vec3(0.5, 60 + height, 0.5));
    const before = prediction.path.slice(0, -1);
    const aim = new Vec3(0.5, 60, 0.5);
    ticksInReach[height] = before.filter((feet) => eyeOf(feet).distanceTo(aim) <= REACH).length;
    assert.ok(ticksInReach[height] >= 1, `${height}: ${ticksInReach[height]} ticks`);
  }
  // Fewer ticks the faster it falls: what the reflex has to hit.
  assert.ok(ticksInReach[80] <= ticksInReach[10], JSON.stringify(ticksInReach));
});

test("the distance is what the game counts: the fall so far, then every block down, a push up in between not taken off", () => {
  const w = world(flat(60));
  const physics = physicsModule.Physics(mcData, w);
  const bot = {
    version: "1.21.11",
    entity: { position: new Vec3(0.5, 80, 0.5), velocity: new Vec3(0, 0.6, 0), onGround: false, isInWater: false, isInLava: false, isInWeb: false, isCollidedHorizontally: false, isCollidedVertically: false, elytraFlying: false, attributes: {}, yaw: 0, pitch: 0, effects: {} },
    jumpTicks: 0,
    jumpQueued: false,
    fireworkRocketDuration: 0,
    inventory: { slots: [] }
  };
  const state = new physicsModule.PlayerState(bot, { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false });
  // 10 fallen already, then pushed up: the way up is not counted, the way down from its top is.
  const p = predictFall(physics, w, state, 10, -64, 200);
  const apex = Math.max(...p.path.map((f) => f.y));
  assert.ok(apex > 81, `apex ${apex}`);
  assert.ok(Math.abs(p.distance - (10 + apex - 60)) < 1e-6, `${p.distance} against ${10 + apex - 60}`);
});

test("on stairs the part under the feet takes the landing: the low step, and the water goes into the stairs", () => {
  const layout: Layout = (p) => (p.x === 0 && p.y === 59 && p.z === 0 ? "stone_stairs[facing=east,half=bottom,waterlogged=false]" : p.y < 59 ? "stone" : "air");
  const { prediction, world: w } = fall(layout, new Vec3(0.2, 80, 0.5));
  assert.equal(prediction.outcome, "ground");
  assert.equal(prediction.feet.y, 59.5);
  assert.equal(prediction.support?.name, "stone_stairs");
  const target = waterTarget(w, prediction.support as Block, prediction.feet.y, prediction.feet.x, prediction.feet.z);
  assert.ok("cell" in target, JSON.stringify(target));
  assert.deepEqual(target.cell, new Vec3(0, 59, 0));
  const aim = target.clicks[0].aimAt(new Vec3(0.2, 62, 0.5));
  assert.equal(aim.y, 59.5);
  assert.ok(aim.x < 0.5, `aimed at the low step: x ${aim.x}`);
});

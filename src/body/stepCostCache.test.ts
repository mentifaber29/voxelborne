// The step-cost cache (5k): a cached cost is forgotten whenever a block it was read from changes,
// and only then. A stale "safe" entry over lava is the dangerous direction.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { CLIFF_EDGE_COST, EDGE_LOOK, FORBIDDEN, cliffEdgeStepCost, deadlyColumn, gatedEdgeRule, lavaStepCost } from "./nav";
import { cachedStepCost, worldStepCache } from "./stepCostCache";

/** A world of named blocks, air elsewhere; a fake bot that says each change as mineflayer does. */
function setup(blocks: Record<string, string>) {
  const world = new Map(Object.entries(blocks));
  const bot = new EventEmitter();
  const lookup = (p: Vec3) => {
    const name = world.get(`${p.x},${p.y},${p.z}`) ?? "air";
    return { name, boundingBox: ["air", "lava", "water", "fire"].includes(name) ? "empty" : "block" };
  };
  let calls = 0;
  const rule = cachedStepCost(bot as unknown as Bot, [
    (b) => {
      calls++;
      return b.position ? lavaStepCost(lookup, b.position) : 0;
    },
    (b) => (b.position ? cliffEdgeStepCost("the_nether", lookup, b.position) : 0)
  ]);
  const set = (x: number, y: number, z: number, name: string): void => {
    world.set(`${x},${y},${z}`, name);
    bot.emit("blockUpdate", null, { position: new Vec3(x, y, z) });
  };
  const cost = (x: number, y: number, z: number): number => rule({ position: new Vec3(x, y, z) });
  return { rule, set, cost, calls: () => calls, bot };
}

/** The cell (0, 110, 0) stands on (0, 109, 0); every column round it has a floor right under 110. */
function ground(extra: Record<string, string> = {}): Record<string, string> {
  const blocks: Record<string, string> = {};
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) blocks[`${x},109,${z}`] = "basalt";
  return { ...blocks, ...extra };
}

test("a block changed 100 below a cell flips its lava cost (the column under it is read down to the Nether's floor)", () => {
  // The cell (0, 110, 0) over its own open column down to a floor at 10 (the ground round it at 109).
  const blocks = ground({ "0,10,0": "basalt" });
  delete blocks["0,109,0"];
  const { cost, set, calls } = setup(blocks);
  assert.equal(cost(0, 110, 0), 0);
  assert.equal(cost(0, 110, 0), 0);
  assert.equal(calls(), 1, "asked once, then from the cache");
  set(0, 10, 0, "lava");
  assert.equal(cost(0, 110, 0), FORBIDDEN, "the column now ends in lava, 100 below");
  set(0, 10, 0, "basalt");
  assert.equal(cost(0, 110, 0), 0);
});

test("a block changed in a neighbour column within 21 below flips its edge cost", () => {
  // The column east of the cell open from 109 down to 91, a floor at 90 (20 below the cell): not deadly.
  const blocks = ground({ "1,90,0": "basalt" });
  delete blocks["1,109,0"];
  const { cost, set } = setup(blocks);
  assert.equal(cost(0, 110, 0), 0);
  set(1, 90, 0, "air");
  assert.equal(cost(0, 110, 0), CLIFF_EDGE_COST, "now open for 21 below the cell: a deadly drop beside it");
  // And lava at the foot of a shallower drop beside (2 down) is an edge too.
  set(1, 90, 0, "basalt");
  assert.equal(cost(0, 110, 0), 0);
  set(1, 108, 0, "lava");
  assert.equal(cost(0, 110, 0), CLIFF_EDGE_COST + 0, "lava 2 below beside: an edge");
});

test("a block changed above a cell, or two columns off, forgets nothing: the cost is not asked again", () => {
  const { cost, set, calls } = setup(ground());
  assert.equal(cost(0, 110, 0), 0);
  const asked = calls();
  set(0, 112, 0, "basalt");
  set(1, 111, 0, "basalt");
  set(2, 105, 0, "lava");
  assert.equal(cost(0, 110, 0), 0);
  assert.equal(calls(), asked, "from the cache");
  // At the cell's own height beside it: forgotten (lava beside costs).
  set(1, 110, 0, "lava");
  assert.ok(cost(0, 110, 0) > 0, "lava beside, read afresh");
  assert.equal(calls(), asked + 1);
});

test("a chunk loaded forgets its columns and the ring round it; a respawn forgets all", () => {
  const { cost, calls, bot, rule } = setup(ground({ "20,109,20": "basalt", "40,109,40": "basalt" }));
  cost(0, 110, 0);
  cost(20, 110, 20);
  cost(40, 110, 40);
  const asked = calls();
  // The chunk at 16..31 and the ring round it (15..32).
  bot.emit("chunkColumnLoad", new Vec3(16, 0, 16));
  cost(0, 110, 0);
  cost(40, 110, 40);
  assert.equal(calls(), asked, "outside the chunk: kept");
  cost(20, 110, 20);
  assert.equal(calls(), asked + 1, "inside: asked again");
  bot.emit("respawn");
  assert.equal(rule.size(), 0);
});

test("5j's gate on the edge cost stays outside the cache: the same cell priced with the bot near it, not with the bot far, the cache warm", () => {
  // A deadly drop east of the cell (0, 110, 0): the column at x 1 open far down.
  const blocks = ground();
  delete blocks["1,109,0"];
  const world = new Map(Object.entries(blocks));
  const bot = new EventEmitter();
  const lookup = (p: Vec3) => {
    const name = world.get(`${p.x},${p.y},${p.z}`) ?? "air";
    return { name, boundingBox: name === "air" ? "empty" : "block" };
  };
  const stores = worldStepCache(bot as unknown as Bot);
  const deadly = stores.column(deadlyColumn);
  let verdicts = 0;
  const edge = stores.cell([
    (b) => {
      verdicts++;
      return b.position ? cliffEdgeStepCost("the_nether", lookup, b.position, deadly) : 0;
    }
  ]);
  let here: Vec3 = new Vec3(0.5, 110, 0.5);
  const gated = gatedEdgeRule(() => here, () => null, edge);
  const cell = { position: new Vec3(0, 110, 0) };
  assert.equal(gated(cell), CLIFF_EDGE_COST, "near: priced");
  here = new Vec3(EDGE_LOOK + 10.5, 110, 0.5);
  assert.equal(gated(cell), 0, "far, no goal near: not weighed");
  here = new Vec3(0.5, 110, 2.5);
  assert.equal(gated(cell), CLIFF_EDGE_COST, "near again: priced from the cache");
  assert.equal(verdicts, 1, "the verdict read once");
  // A walk to a goal within 24 weighs it all the way, the bot far from the cell.
  here = new Vec3(EDGE_LOOK + 10.5, 110, 0.5);
  const toNearGoal = gatedEdgeRule(() => here, () => ({ x: EDGE_LOOK + 20, y: 110, z: 0 }), edge);
  assert.equal(toNearGoal(cell), CLIFF_EDGE_COST);
  // The column verdict too is forgotten when a block in that column changes (the drop filled in).
  world.set("1,109,0", "basalt");
  bot.emit("blockUpdate", null, { position: new Vec3(1, 109, 0) });
  here = new Vec3(0.5, 110, 0.5);
  assert.equal(gated(cell), 0, "the drop filled: no edge, read afresh");
  assert.equal(verdicts, 2);
});

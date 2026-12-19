// The head in a block (4o2): when the game suffocates the bot, room to step out, and the reach rule
// that lets a player dig the block its head is in. With the game's own block states.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { headInWall, headReaction, headTopKnobs, roomBeside, suffocates } from "./suffocation";
import { blockSight } from "./vanilla";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromProperties(name: string, props: Record<string, unknown>, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */

const make = (name: string, props: Record<string, unknown> = {}): Block => BlockFor.fromProperties(name, props, 0);

/** A shaft one wide at x 0, z 0 in stone, open from y 1 up; `cells` sets single cells by "y" or "x,y,z". */
function shaft(cells: Record<string, Block>): (p: Vec3) => Block {
  return (p: Vec3) => {
    const own = cells[`${p.x},${p.y},${p.z}`] ?? (p.x === 0 && p.z === 0 ? cells[`${p.y}`] : undefined);
    if (own) return Object.assign(Object.create(Object.getPrototypeOf(own)), own, { position: p.clone() }) as Block;
    if (p.y <= 0) return Object.assign(Object.create(Object.getPrototypeOf(make("stone"))), make("stone"), { position: p.clone() }) as Block;
    const name = p.x === 0 && p.z === 0 ? "air" : "stone";
    return Object.assign(Object.create(Object.getPrototypeOf(make(name))), make(name), { position: p.clone() }) as Block;
  };
}

const botAt = (blockAt: (p: Vec3) => Block, feet = new Vec3(0.5, 1, 0.5)): Pick<Bot, "entity" | "blockAt"> =>
  ({ entity: { position: feet, height: 1.8 }, blockAt }) as unknown as Pick<Bot, "entity" | "blockAt">;

test("gravel fallen onto the head in a shaft suffocates; glass, a door, water, the feet alone in gravel do not", () => {
  assert.equal(headInWall(botAt(shaft({ "1": make("gravel"), "2": make("gravel") }))), "head in gravel at (0, 2, 0)");
  assert.equal(headInWall(botAt(shaft({ "2": make("sand") }))), "head in sand at (0, 2, 0)");
  assert.equal(headInWall(botAt(shaft({ "1": make("gravel") }))), null, "the feet alone");
  assert.equal(headInWall(botAt(shaft({ "2": make("glass") }))), null);
  assert.equal(headInWall(botAt(shaft({ "2": make("oak_door", { half: "upper" }) }))), null);
  assert.equal(headInWall(botAt(shaft({ "2": make("water", { level: 0 }) }))), null);
  assert.equal(suffocates(make("oak_slab")), false, "a slab is no full block");
  assert.equal(suffocates(make("stone")), true);
});

test("room beside: none in a shaft; a cell open at the feet and the head over a floor", () => {
  assert.equal(roomBeside(botAt(shaft({ "2": make("gravel") }))), null);
  const open = shaft({ "2": make("gravel"), "1,1,0": make("air"), "1,2,0": make("air") });
  assert.deepEqual(roomBeside(botAt(open)), new Vec3(1, 1, 0));
});

test("the reach rule: a block the eyes are inside is dug (the game's ray meets it where it starts)", () => {
  const world = { getBlock: (p: Vec3) => shaft({ "1": make("gravel"), "2": make("gravel") })(p) } as never;
  const seen = blockSight(world, new Vec3(0.5, 2.62, 0.5), new Vec3(0, 2, 0));
  assert.ok("sight" in seen, JSON.stringify(seen));
});

test("8d (z2a-s7): the eye box of vanilla's in-wall test, 0.8 of the width across the eyes: a wall in the next cell suffocates when the eyes stand by its face", async () => {
  const { eyeCells, UNSEEN_WALL_HALF } = await import("./suffocation");
  const open = (cells: Record<string, Block>) => (p: Vec3): Block => {
    const b = cells[`${p.x},${p.y},${p.z}`] ?? (p.y <= 0 ? make("stone") : make("air"));
    return Object.assign(Object.create(Object.getPrototypeOf(b)), b, { position: p.clone() }) as Block;
  };
  // z2a-s7: set down by a pearl at x 962.0 (here 0.99): the eye point's cell is free (dug), the next one is netherrack.
  const pearl = open({ "1,2,0": make("netherrack") });
  assert.equal(headInWall(botAt(pearl, new Vec3(0.99, 1, 0.4))), "head in netherrack at (1, 2, 0)");
  // standing legally against that wall (the body's 0.3 off its face) the eye box stays in its own cell
  assert.equal(headInWall(botAt(pearl, new Vec3(0.7, 1, 0.5))), null);
  // the eyes' own cell first, then the others of the box
  assert.deepEqual(eyeCells(botAt(pearl, new Vec3(0.99, 1, 0.4))).map((c) => `${c.x},${c.y},${c.z}`), ["0,2,0", "1,2,0"]);
  // the fallback's wider box: the four cells round the eyes at a cell's middle
  assert.deepEqual(eyeCells(botAt(pearl, new Vec3(0.5, 1, 0.5)), UNSEEN_WALL_HALF).map((c) => `${c.x},${c.y},${c.z}`).sort(), ["0,2,0", "0,2,1", "1,2,0", "1,2,1"]);
});

test("head1 (tobycm1 run 46, sand at the eyes): a dig's look from eyes inside its block meets it, whatever it looks at; a place, a block beside and the knob off do not", async () => {
  const { headDigKnobs, insideShapes, lookMeets } = await import("./aim");
  const blockAt = shaft({ "1": make("gravel"), "2": make("sand") });
  // mineflayer's raycast leaves its start cell out: the shaft's walls are no matter here, nothing met (the line's answer).
  const bot = { blockAt, world: { raycast: () => null } } as unknown as Bot;
  const eyes = new Vec3(0.5, 2.62, 0.5);
  const head = { block: new Vec3(0, 2, 0), face: null };
  // run 46's free_head turned to no point (the eye point itself) and was given up: level, steep up, straight down, round.
  for (const look of [{ yaw: 0, pitch: 0 }, { yaw: 0, pitch: 1.27 }, { yaw: 2.5, pitch: -Math.PI / 2 }, { yaw: -1, pitch: 0.3 }]) {
    assert.ok(lookMeets(bot, eyes, look, head), JSON.stringify(look));
  }
  assert.equal(lookMeets(bot, eyes, { yaw: 0, pitch: 0 }, { ...head, place: true }), false, "a place's click as before");
  assert.equal(lookMeets(bot, eyes, { yaw: -Math.PI / 2, pitch: 0 }, { block: new Vec3(1, 2, 0), face: null }), false, "the stone beside: not by the start cell");
  headDigKnobs.on = false;
  try {
    assert.equal(lookMeets(bot, eyes, { yaw: 0, pitch: 0 }, head), false, "the line (dig1): never met");
  } finally {
    headDigKnobs.on = true;
  }
  // the eyes in a cell whose shape lies under them: not inside (a bottom slab, its top at 0.5)
  assert.equal(insideShapes(make("oak_slab", { type: "bottom" }).shapes, new Vec3(0, 2, 0), eyes), false);
  assert.equal(insideShapes(make("oak_slab", { type: "top" }).shapes, new Vec3(0, 2, 0), eyes), true);
});

test("head2 (tobycm5 run 10): held on a boat's top, a free_head that left the head in its block is followed by boat_top, not by itself again", () => {
  assert.equal(headTopKnobs.boatTopNext, true);
  // The head free: neither.
  assert.equal(headReaction(false, true, true), null);
  // free_head first, on a boat's top too (11o: it digs in place).
  assert.equal(headReaction(true, false, false), "free_head");
  assert.equal(headReaction(true, true, false), "free_head");
  // The run: held on the boat's top, the last free_head ended with the head still in the grass: boat_top.
  assert.equal(headReaction(true, true, true), "boat_top");
  // Not on a boat's top: free_head again, whatever the last one came to.
  assert.equal(headReaction(true, false, true), "free_head");
  // The line (the knob off): free_head again and again.
  assert.equal(headReaction(true, true, true, false), "free_head");
});

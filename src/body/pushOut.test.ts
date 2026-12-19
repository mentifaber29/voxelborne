// 8e: out of a wall as the game's client does it.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Block } from "prismarine-block";
import { PUSH_SPEED, cornerPush, pushesOut } from "./pushOut";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromProperties(name: string, props: Record<string, unknown>, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */
const make = (name: string): Block => BlockFor.fromProperties(name, {}, 0);

/** Air over a stone floor at y 0, with `solid` cells ("x,y,z") of netherrack. */
function world(solid: string[]): (p: { x: number; y: number; z: number }) => Block {
  const set = new Set(solid);
  return (p) => (p.y <= 0 ? make("stone") : set.has(`${p.x},${p.y},${p.z}`) ? make("netherrack") : make("air"));
}

test("a pearl's landing: the box 0.3 into a wall to the east (feet x .99) is pushed west at 0.1 a tick", () => {
  const wall = world(["1,1,0", "1,2,0"]);
  assert.deepEqual(pushesOut(wall, { x: 0.99, y: 1, z: 0.5 }), { x: -PUSH_SPEED });
  // standing against it legally (the body's 0.3 off its face): nothing
  assert.deepEqual(pushesOut(wall, { x: 0.7, y: 1, z: 0.5 }), {});
});

test("the nearest free side: into a wall to the north it goes south; a wall at the head only pushes too", () => {
  assert.deepEqual(pushesOut(world(["0,1,-1", "0,2,-1"]), { x: 0.5, y: 1, z: 0.05 }), { z: PUSH_SPEED });
  assert.deepEqual(pushesOut(world(["1,2,0"]), { x: 0.99, y: 1, z: 0.5 }), { x: -PUSH_SPEED });
});

test("z2a-s7's pocket (no side free at the box's height): no push, the head is dug (8d)", () => {
  const pocket: string[] = [];
  // the pocket's one cell in a mass of netherrack (the Nether's rock round it)
  for (let x = -3; x <= 3; x++) for (let y = 1; y <= 3; y++) for (let z = -3; z <= 3; z++) if (!(x === 0 && y === 1 && z === 0)) pocket.push(`${x},${y},${z}`);
  assert.deepEqual(pushesOut(world(pocket), { x: 0.99, y: 1, z: 0.4 }), {});
  assert.equal(cornerPush(world(pocket), 1.2, 0.6, 1, 2.8), null);
});

test("glass does not suffocate: no push out of it", () => {
  const glass = (p: { x: number; y: number; z: number }): Block => (p.y <= 0 ? make("stone") : p.x === 1 ? make("glass") : make("air"));
  assert.deepEqual(pushesOut(glass, { x: 0.99, y: 1, z: 0.5 }), {});
});

test("the watcher on a bot: blockAt gets a Vec3 (mineflayer's floors it), the motion set after the physics tick", async () => {
  const { EventEmitter } = await import("node:events");
  const { Vec3 } = await import("vec3");
  const { watchPushOut } = await import("./pushOut");
  const wall = world(["1,1,0", "1,2,0"]);
  const bot = Object.assign(new EventEmitter(), {
    health: 20,
    entity: { position: new Vec3(0.99, 1, 0.5), velocity: new Vec3(0, 0, 0), height: 1.8, width: 0.6 },
    blockAt(p: InstanceType<typeof Vec3>) {
      const c = p.floored();
      return wall(c);
    }
  });
  watchPushOut(bot as never);
  bot.emit("physicsTick");
  assert.equal(bot.entity.velocity.x, -PUSH_SPEED);
});

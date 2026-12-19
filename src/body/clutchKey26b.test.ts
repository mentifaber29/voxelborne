// Round 26b (docs/phases/26b.md): the forward key the clutch drop's air steering pressed is let go at the landing (z26d: a defend
// begun in the fall held no keys of its own, and the key the steering left down walked the bot after the piglin to the rim).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { catchDropsWithABlock, clutchKeyKnobs, letGoAtLanding } from "./clutchDrop";

test("26b: the landing lets go of the forward key only when the fall's steering pressed it and it is still down", () => {
  assert.equal(letGoAtLanding(true, true, true), true, "z26d: steered, the key still down");
  assert.equal(letGoAtLanding(false, true, true), false, "a key another pressed (the plugin's walk): left");
  assert.equal(letGoAtLanding(true, false, true), false, "already up");
  assert.equal(letGoAtLanding(true, true, false), false, "the knob off: the line");
});

/** A bot that takes z26d's clutch drop off the fungus's crown at (-10, 40, 25) onto the floor at (-11, 35, 25), tick by tick. */
function fakeBot() {
  const emitter = new EventEmitter();
  const controlState: Record<string, boolean> = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };
  const entity = { position: new Vec3(-9.5, 40, 25.5), velocity: new Vec3(0, 0, 0), onGround: true, yaw: 0, pitch: 0, isInWater: false, isInLava: false, height: 1.8 };
  const placed = new Set<string>();
  const bot = Object.assign(emitter, {
    entity,
    controlState,
    health: 20,
    heldItem: { name: "cobbled_deepslate", type: 1 },
    inventory: { slots: [] as unknown[] },
    pathfinder: { movements: { getScaffoldingItem: () => ({ name: "cobbled_deepslate", type: 1 }) } },
    world: { raycast: () => null },
    setControlState(key: string, on: boolean) {
      controlState[key] = on;
    },
    setQuickBarSlot() {},
    look: async () => undefined,
    blockAt: (p: Vec3) => ({ name: placed.has(p.toString()) ? "cobbled_deepslate" : "air", boundingBox: placed.has(p.toString()) ? "block" : "empty", position: p })
  });
  const tick = (x: number, y: number, z: number, onGround: boolean): void => {
    entity.position = new Vec3(x, y, z);
    entity.onGround = onGround;
    emitter.emit("physicsTick");
  };
  return { bot: bot as unknown as Bot, controlState, tick, emitter, placed };
}

async function fallOffTheCrown(letGo: boolean): Promise<{ forwardInTheAir: boolean; forwardAfter: boolean }> {
  const was = clutchKeyKnobs.letGo;
  clutchKeyKnobs.letGo = letGo;
  try {
    const f = fakeBot();
    catchDropsWithABlock(f.bot);
    // The plugin's plan: from the crown's cell (-10, 40, 25) the clutch drop west, the block into (-11, 36, 25).
    f.emitter.emit("path_update", { path: [{ x: -10, y: 40, z: 25 }, { x: -11, y: 37, z: 25, clutch: { x: -11, y: 36, z: 25 } }] });
    f.tick(-9.5, 40, 25.5, true);
    // The walk was cut (a defend in the fall): nobody else holds the keys. The fall off-centre, the steering presses forward.
    f.tick(-10.8, 39.2, 25.3, false);
    const forwardInTheAir = f.controlState.forward;
    f.tick(-10.8, 38.4, 25.3, false);
    // Landed on the clutch's block.
    f.placed.add(new Vec3(-11, 36, 25).toString());
    f.tick(-10.7, 37, 25.2, true);
    return { forwardInTheAir, forwardAfter: f.controlState.forward };
  } finally {
    clutchKeyKnobs.letGo = was;
  }
}

test("26b: z26d's clutch drop off the crown: the steering's forward key let go at the landing (fix); held on after it (the line)", async () => {
  const fix = await fallOffTheCrown(true);
  assert.equal(fix.forwardInTheAir, true, "the air steering pressed forward toward the column's middle");
  assert.equal(fix.forwardAfter, false, "let go at the landing");
  const line = await fallOffTheCrown(false);
  assert.equal(line.forwardInTheAir, true);
  assert.equal(line.forwardAfter, true, "the line: the key stays down after the landing (z26d's walk to the rim)");
  // The report's emit (400 ms after the landing) is left to run out.
  await new Promise((r) => setTimeout(r, 450));
});

// Server tests of drowning (phase 4h): under water with the eyes in seagrass, in kelp, in a bubble
// column over magma, the bot surfaces with air to spare. Before 4h the surface reflex counted only
// a plain `water` block at the eyes.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { eyeWater } from "./breathing";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const reflexes = (cursor: number): Array<{ name: string; detail: string }> =>
  arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [{ name: e.name, detail: e.detail }] : []));

before(async () => {
  arena = await openArena("BreathTestBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

/** A pool 5 deep (y 0 to 4) in a stone basin, 5 by 5, its water's surface at 4.89. */
async function pool(): Promise<void> {
  await h.fill(arena.at(-3, 0, -3), arena.at(3, 5, 3), "stone");
  await h.fill(arena.at(-2, 0, -2), arena.at(2, 4, 2), "water");
  await h.fill(arena.at(-3, 5, -3), arena.at(3, 5, 3), "air");
}

interface Dive {
  /** The least air (of 20) from when the reflex fired until the head was out. */
  leastAir: number;
  surfaced: boolean;
  healthLost: number;
  surfaceEvents: string[];
}

/** Puts the bot on the pool's floor in the middle, the reflexes on, and waits for the surface reflex to be done (or 45 s). */
async function dive(): Promise<Dive> {
  const floor = arena.at(0, 0, 0);
  await h.run(`tp {bot} ${floor.x + 0.5} ${floor.y} ${floor.z + 0.5}`);
  await eventually(() => Math.abs(arena.bot.entity.position.y - floor.y) < 0.6, "on the pool's floor", 10000);
  const cursor = arena.body.events.cursor();
  const before = arena.bot.health;
  arena.body.reflexes.start();
  let leastAir = 20;
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline && arena.bot.health > 0 && !reflexes(cursor).some((e) => e.name === "surface")) {
    leastAir = Math.min(leastAir, arena.bot.oxygenLevel ?? 20);
    await sleep(100);
  }
  leastAir = Math.min(leastAir, arena.bot.oxygenLevel ?? 20);
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  const surfaced = !eyeWater((p) => arena.bot.blockAt(p), arena.bot.entity.position).inWater;
  return { leastAir, surfaced, healthLost: before - arena.bot.health, surfaceEvents: reflexes(cursor).filter((e) => e.name === "surface").map((e) => e.detail) };
}

describe("drowning where the water is not a plain water block", () => {
  test("with the eyes in tall seagrass on the pool's floor, it surfaces with air to spare", async () => {
    await pool();
    await h.setBlock(arena.at(0, 0, 0), "tall_seagrass[half=lower]");
    await h.setBlock(arena.at(0, 1, 0), "tall_seagrass[half=upper]");
    const d = await dive();
    console.log(`DIVE ${JSON.stringify(d)}`);
    assert.ok(d.surfaced, JSON.stringify(d));
    assert.ok(d.leastAir >= 1, `air to spare: ${JSON.stringify(d)}`);
    assert.ok(d.healthLost <= 0, JSON.stringify(d));
  });

  test("with the eyes in a kelp column from the floor up, it swims up through the kelp with air to spare", async () => {
    await pool();
    await h.fill(arena.at(0, 0, 0), arena.at(0, 3, 0), "kelp_plant");
    await h.setBlock(arena.at(0, 4, 0), "kelp");
    const d = await dive();
    console.log(`DIVE ${JSON.stringify(d)}`);
    assert.ok(d.surfaced, JSON.stringify(d));
    assert.ok(d.leastAir >= 1, `air to spare: ${JSON.stringify(d)}`);
    assert.ok(d.healthLost <= 0, JSON.stringify(d));
  });

  test("in a bubble column over magma, pulled down, it gets out of the column and up with air to spare", async () => {
    await pool();
    // Magma under the middle: the water over it becomes a column that pulls down.
    await h.setBlock(arena.at(0, -1, 0), "magma_block");
    await h.setBlock(arena.at(0, 0, 0), "bubble_column[drag=true]");
    await eventually(() => h.nameAt(arena.at(0, 3, 0)) === "bubble_column", "the column up to the top", 10000);
    const d = await dive();
    console.log(`DIVE ${JSON.stringify(d)}`);
    assert.ok(d.surfaced, JSON.stringify(d));
    assert.ok(d.leastAir >= 1, `air to spare: ${JSON.stringify(d)}`);
  });
});

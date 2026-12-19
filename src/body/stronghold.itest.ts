// Integration tests for the stronghold and End primitives: block properties, eyes of ender
// (crafting, throwing, filling frames) and the trip through an end portal. Same server and
// arena as body.itest.ts. Run with: npm run test:body
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { parseLocate } from "../eval/setup";
import { craft } from "./crafting";
import { inventoryCount } from "./items";
import { blockAt } from "./observe";
import { enterPortal } from "./portal";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { useItem, useOn } from "./use";

let arena: Arena;
const h = arenaHelpers(() => arena);
const ctx = () => arena.body.context(new AbortController().signal);

before(async () => {
  arena = await openArena("EndTestBot");
});

after(async () => {
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

/**
 * The bot 8 blocks behind the arena's centre, away from the nearest stronghold, so a thrown eye
 * comes down inside the arena; the ceiling is opened (the eye rises 8 blocks, right to it).
 * Returns the horizontal unit vector towards the stronghold.
 */
async function toThrowingSpot(): Promise<{ x: number; z: number }> {
  const out = await arena.cmd(`execute in minecraft:overworld positioned ${arena.origin.x} ${arena.origin.y} ${arena.origin.z} run locate structure minecraft:stronghold`);
  const located = parseLocate(out);
  assert.ok(located, `located a stronghold: ${out}`);
  const toward = { x: located.x - arena.origin.x, z: located.z - arena.origin.z };
  const length = Math.hypot(toward.x, toward.z);
  const unit = { x: toward.x / length, z: toward.z / length };
  const from = { x: arena.origin.x + 0.5 - unit.x * 8, z: arena.origin.z + 0.5 - unit.z * 8 };
  await h.run(`tp {bot} ${from.x.toFixed(1)} ${arena.origin.y} ${from.z.toFixed(1)}`);
  await eventually(() => Math.hypot(arena.bot.entity.position.x - from.x, arena.bot.entity.position.z - from.z) < 0.5, "the bot at the throwing spot");
  await h.fill(arena.at(-12, 9, -12), arena.at(12, 9, 12), "air");
  return unit;
}

/**
 * An end portal ring north of the bot: 12 frames facing inwards around a 3 by 3 hole at z -7..-5,
 * over lava. `withEyes` frames (counted round from the north-west) already hold an eye.
 */
async function buildRing(withEyes: number): Promise<Vec3Like[]> {
  const frames: Array<{ p: Vec3Like; facing: string }> = [];
  for (let dx = -1; dx <= 1; dx++) frames.push({ p: arena.at(dx, 0, -8), facing: "south" });
  for (let dz = -7; dz <= -5; dz++) frames.push({ p: arena.at(2, 0, dz), facing: "west" });
  for (let dx = 1; dx >= -1; dx--) frames.push({ p: arena.at(dx, 0, -4), facing: "north" });
  for (let dz = -5; dz >= -7; dz--) frames.push({ p: arena.at(-2, 0, dz), facing: "east" });
  await h.fill(arena.at(-1, -1, -7), arena.at(1, -1, -5), "lava");
  for (const [i, f] of frames.entries()) await h.setBlock(f.p, `end_portal_frame[facing=${f.facing},eye=${i < withEyes}]`);
  await eventually(() => blockAt(arena.bot, arena.at(0, -1, -6))?.name === "lava", "lava under the ring");
  return frames.map((f) => f.p);
}

describe("blocks with a state", () => {
  test("blockAt reports block properties: an end portal frame's eye and facing, a liquid's level", async () => {
    await h.setBlock(arena.at(2, 0, 0), "end_portal_frame[facing=north,eye=false]");
    assert.deepEqual(blockAt(arena.bot, arena.at(2, 0, 0))?.properties, { eye: false, facing: "north" });
    await h.setBlock(arena.at(-2, -1, 0), "water");
    assert.equal(blockAt(arena.bot, arena.at(-2, -1, 0))?.properties?.level, 0);
    assert.equal(blockAt(arena.bot, arena.at(4, -1, 4))?.properties, undefined, "stone has no state");
  });
});

describe("eyes of ender", () => {
  test("blaze powder and eyes of ender are crafted without a table", async () => {
    await h.give("blaze_rod");
    await h.give("ender_pearl");
    const powder = await craft(ctx(), "blaze_powder", 2);
    assert.equal(powder.crafted.count, 2);
    const eye = await craft(ctx(), "ender_eye", 1);
    assert.equal(eye.crafted.name, "ender_eye");
    assert.equal(inventoryCount(arena.bot, "ender_eye"), 1);
    assert.equal(inventoryCount(arena.bot, "blaze_powder"), 1);
  });

  test("a thrown eye flies towards the nearest stronghold, and comes back to the bot or breaks", async () => {
    const unit = await toThrowingSpot();
    await h.give("ender_eye", 2);
    const result = await useItem(ctx(), "ender_eye");
    assert.ok(result.eye, JSON.stringify(result));
    const { direction, outcome, pickedUp } = result.eye;
    const angle = (Math.acos(Math.max(-1, Math.min(1, direction.x * unit.x + direction.z * unit.z))) * 180) / Math.PI;
    assert.ok(angle < 10, `the eye flew ${angle.toFixed(1)} degrees off the stronghold's bearing`);
    if (outcome === "dropped") {
      assert.equal(pickedUp, true, `a dropped eye is picked up again: ${JSON.stringify(result.eye)}`);
      assert.equal(inventoryCount(arena.bot, "ender_eye"), 2);
    } else {
      assert.equal(inventoryCount(arena.bot, "ender_eye"), 1, "a broken eye is gone");
    }
  });

  test("a dropped eye is still picked up when the first walk to it ends early", async () => {
    await toThrowingSpot();
    await h.give("ender_eye", 4);
    // The walk to the eye is cut short a moment after it starts, as in 2 of 50 throws of the test above.
    let cut = false;
    let movingSince: number | null = null;
    const cutter = setInterval(() => {
      if (cut) return;
      if (!arena.bot.pathfinder.isMoving()) return;
      movingSince ??= Date.now();
      if (Date.now() - movingSince > 500) {
        cut = true;
        arena.bot.pathfinder.setGoal(null);
      }
    }, 50);
    try {
      // An eye breaks one time in five: throw again until one drops.
      for (let throws = 0; throws < 3; throws++) {
        const eyesBefore = inventoryCount(arena.bot, "ender_eye");
        const result = await useItem(ctx(), "ender_eye");
        if (result.eye?.outcome !== "dropped") continue;
        assert.ok(cut, "the walk was cut short");
        assert.equal(result.eye.pickedUp, true, JSON.stringify(result.eye));
        assert.equal(inventoryCount(arena.bot, "ender_eye"), eyesBefore);
        return;
      }
      assert.fail("no eye dropped in three throws");
    } finally {
      clearInterval(cutter);
    }
  });
});

describe("the end portal", () => {
  test("an eye into the last empty frame opens the portal, and the bot goes through to the End", async () => {
    const frames = await buildRing(11);
    const last = frames[11];
    assert.equal(blockAt(arena.bot, last)?.properties?.eye, false);
    await h.give("ender_eye", 1);
    const filled = await useOn(ctx(), "ender_eye", last);
    assert.deepEqual(filled.properties, { before: { eye: false, facing: "east" }, after: { eye: true, facing: "east" } });
    assert.equal(filled.changed["air -> end_portal"], 9, JSON.stringify(filled.changed));
    assert.equal(inventoryCount(arena.bot, "ender_eye"), 0);

    const cursor = arena.body.events.cursor();
    const trip = await enterPortal(ctx());
    assert.equal(normalizeDimension(arena.bot.game.dimension), "the_end");
    assert.equal(trip.to.dimension, "the_end");
    // The arrival platform: obsidian at y 48 around (100, 0).
    assert.ok(Math.hypot(trip.to.position.x - 100.5, trip.to.position.z - 0.5) < 3, JSON.stringify(trip.to));
    assert.ok(arena.body.events.since(cursor).some((e) => e.type === "dimension" && e.to === "the_end"));
    assert.ok(arena.bot.health > 0, "never touched the lava under the portal");
    await sleep(500);
  });
});

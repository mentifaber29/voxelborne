import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { dragonPerched, dragonPhase } from "./dragon";

const KEYS = ["shared_flags", "air_supply", "custom_name", "custom_name_visible", "silent", "no_gravity", "pose", "ticks_frozen", "living_entity_flags", "health", "effect_particles", "effect_ambience", "arrow_count", "stinger_count", "sleeping_pos", "mob_flags", "phase"];
const bot = { game: { dimension: "minecraft:the_end" }, registry: { entitiesByName: { ender_dragon: { metadataKeys: KEYS } } } } as unknown as Bot;

function dragonAt(phase: number | null, position: Vec3, velocity: Vec3): Entity {
  const metadata: unknown[] = [];
  if (phase !== null) metadata[KEYS.indexOf("phase")] = phase;
  return { name: "ender_dragon", position, velocity, metadata } as unknown as Entity;
}

test("dragonPhase reads the game's phase from the client's entity data", () => {
  assert.equal(dragonPhase(bot, dragonAt(6, new Vec3(0, 69, 0), new Vec3(0, 0, 0))), 6);
  assert.equal(dragonPhase(bot, dragonAt(null, new Vec3(0, 69, 0), new Vec3(0, 0, 0))), null);
});

test("perched is the game's sitting phase, whatever speed the client last heard of (4k)", () => {
  // Sitting, with the speed of its descent still on the client: in 4k's first g2 round the flag read
  // false through whole sittings of 53 s.
  assert.equal(dragonPerched(bot, dragonAt(5, new Vec3(-0.4, 69.2, 0.5), new Vec3(0.6, -0.4, 0.3))), true);
  assert.equal(dragonPerched(bot, dragonAt(6, new Vec3(1.3, 69.1, 0.8), new Vec3(0.3, 0, 0.3))), true);
  assert.equal(dragonPerched(bot, dragonAt(7, new Vec3(0.2, 69.6, 0.9), new Vec3(0.25, 0, 0))), true);
  // Landing, taking off, circling: not sitting, arrows hurt it, even right over the portal and still.
  for (const phase of [0, 2, 3, 4, 8]) assert.equal(dragonPerched(bot, dragonAt(phase, new Vec3(0.5, 70, 0.5), new Vec3(0, 0, 0))), false, `phase ${phase}`);
  // Without the phase (a client that has none): where it is and how fast, as before.
  assert.equal(dragonPerched(bot, dragonAt(null, new Vec3(0.5, 69, 0.5), new Vec3(0, 0, 0))), true);
  assert.equal(dragonPerched(bot, dragonAt(null, new Vec3(30, 80, 0.5), new Vec3(0, 0, 0))), false);
});

test("the dragon's reach for every walk: shut above the head and neck while it sits (a block lower landing), open from inside, nothing in flight", async () => {
  const { dragonReachStepCost } = await import("./dragonReach");
  const { headStandFeet, highestSafeFeet, highestSafeFeetLanding } = await import("./dragon");
  const make = (phase: number, botAt: Vec3): Bot => {
    const metadata: unknown[] = [];
    metadata[KEYS.indexOf("phase")] = phase;
    const dragon = { id: 1, name: "ender_dragon", position: new Vec3(0.5, 69, 0.5), metadata };
    return { game: { dimension: "minecraft:the_end" }, registry: { entitiesByName: { ender_dragon: { metadataKeys: KEYS } } }, entities: { 1: dragon }, entity: { position: botAt } } as unknown as Bot;
  };
  const out = new Vec3(30.5, 62, 0.5);
  // Sitting: the head cell at 67 is feet 66, above 65.2.
  assert.equal(dragonReachStepCost(make(6, out), { x: 3, y: 67, z: 0 }), 1000);
  assert.equal(dragonReachStepCost(make(6, out), { x: 3, y: 66, z: 0 }), 0, "feet 65: below the reach");
  assert.equal(dragonReachStepCost(make(6, out), { x: 20, y: 70, z: 0 }), 0, "beyond 12.5 across");
  // Landing: a block lower.
  assert.equal(dragonReachStepCost(make(3, new Vec3(31.5, 62, 0.5)), { x: 3, y: 66, z: 0 }), 1000);
  // In flight: nothing.
  assert.equal(dragonReachStepCost(make(0, new Vec3(32.5, 62, 0.5)), { x: 3, y: 70, z: 0 }), 0);
  // The bot already in it: every way out open.
  assert.equal(dragonReachStepCost(make(6, new Vec3(3.5, 69, -5.5)), { x: 3, y: 70, z: -6 }), 0);
  assert.equal(highestSafeFeetLanding(68.9), highestSafeFeet(68.9) - 1);
  assert.equal(headStandFeet(69), highestSafeFeet(69));
});

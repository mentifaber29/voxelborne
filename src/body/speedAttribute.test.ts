import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { blockSpeedKnobs, installBlockSpeed } from "./blockSpeed";
import { attributeValue, installSpeedAttribute, movementSpeed, serverMovementSpeed, speedAttributeKnobs, type Attribute } from "./speedAttribute";
import { labBot, labWorld, type PhysicsBot } from "./testing/jumpLab";

// 16w (docs/phases/16w.md): the movement speed attribute as 1.21.11 sends it, read by the physics.

const near = (a: number, b: number, eps = 0.01): boolean => Math.abs(a - b) <= eps;
/** The steady speed on ground of friction 0.6 (blocks a second) at the attribute's value `s`: 0.98 s a tick added, kept times 0.546. */
const steady = (s: number): number => (20 * 0.98 * s) / (1 - 0.546);

/** The attribute as mineflayer keeps it from 1.21.11's entity_update_attributes (the protocol's key and fields). */
function speedAttr(...mods: Array<[string, number, number]>): Record<string, Attribute> {
  return { "generic.movement_speed": { value: 0.1, modifiers: mods.map(([uuid, amount, operation]) => ({ uuid, amount, operation })) } };
}
const SPEED = (level: number): [string, number, number] => ["minecraft:effect.speed", 0.20000000298023224 * level, 2];
const SLOWNESS = (level: number): [string, number, number] => ["minecraft:effect.slowness", -0.15000000596046448 * level, 2];
const SPRINTING: [string, number, number] = ["minecraft:sprinting", 0.30000001192092896, 2];
const SOUL_SPEED_3: [string, number, number] = ["minecraft:enchantment.soul_speed/feet", 0.0615, 0];

test("16w: the server's movement speed by its protocol key, the sprint's modifier taken out; the game's value", () => {
  assert.equal(serverMovementSpeed({}), null);
  assert.equal(serverMovementSpeed(undefined), null);
  assert.equal(serverMovementSpeed({ movement_efficiency: { value: 0, modifiers: [] } }), null);
  const a = serverMovementSpeed(speedAttr(SPEED(2), SPRINTING));
  assert.deepEqual(a, { value: 0.1, modifiers: [{ uuid: "minecraft:effect.speed", amount: 0.20000000298023224 * 2, operation: 2 }] });
  // The game's order: add_value, add_multiplied_base (of the base after add_value), add_multiplied_total.
  assert.ok(near(attributeValue({ value: 1, modifiers: [{ amount: 1, operation: 0 }, { amount: 0.5, operation: 1 }, { amount: 1, operation: 2 }] }), 6, 1e-12));
  assert.equal(attributeValue({ value: 0.1, modifiers: [{ amount: -2, operation: 2 }] }), 0, "clamped at 0");
  // The game's speeds (the attribute's value as a float).
  assert.equal(movementSpeed({}, false), Math.fround(0.1));
  assert.equal(movementSpeed({}, true), Math.fround(0.13));
  assert.ok(near(movementSpeed(speedAttr(SPEED(1)), false), 0.12, 1e-6));
  assert.ok(near(movementSpeed(speedAttr(SPEED(2)), true), 0.182, 1e-6));
  assert.ok(near(movementSpeed(speedAttr(SLOWNESS(2)), false), 0.07, 1e-6));
  assert.ok(near(movementSpeed(speedAttr(SOUL_SPEED_3), false), 0.1615, 1e-6));
  // The server's sprint modifier counts only by the client's sprint.
  assert.ok(near(movementSpeed(speedAttr(SPRINTING), false), 0.1, 1e-6));
  assert.ok(near(movementSpeed(speedAttr(SPRINTING), true), 0.13, 1e-6));
});

// ---- On prismarine's own physics (the lab's bot: mineflayer's tick) ------------------------------------------------------

function floorBot(block: string, attributes: Record<string, Attribute>, extra: Record<string, unknown> = {}): PhysicsBot {
  const { world, fill } = labWorld();
  fill(new Vec3(-3, 62, -45), new Vec3(3, 62, 44), "stone");
  fill(new Vec3(-3, 63, -45), new Vec3(3, 63, 44), block);
  const bot = labBot(world, new Vec3(0.5, block === "soul_sand" ? 63.875 : 64, -40.5), Math.PI, extra);
  (bot.entity as unknown as { attributes: Record<string, Attribute> }).attributes = attributes;
  installBlockSpeed(bot);
  installSpeedAttribute(bot);
  return bot;
}

/** The speed along +z in blocks a second over `ticks` ticks after `settle`, the keys held. */
function speedOf(bot: PhysicsBot, sprint: boolean, ticks = 100, settle = 60): number {
  bot.setControlState("forward", true);
  if (sprint) bot.setControlState("sprint", true);
  for (let i = 0; i < settle; i++) bot.tick();
  const z0 = bot.entity.position.z;
  for (let i = 0; i < ticks; i++) bot.tick();
  bot.clearControlStates();
  return ((bot.entity.position.z - z0) / ticks) * 20;
}

test("16w: Speed and Slowness reach the walk and the sprint; the line (prismarine's own lookup) walks at 4.317 under any", () => {
  const was = speedAttributeKnobs.on;
  try {
    const cases: Array<{ name: string; mods: Array<[string, number, number]>; s: number }> = [
      { name: "none sent", mods: [], s: 0.1 },
      { name: "Speed I", mods: [SPEED(1)], s: 0.12 },
      { name: "Speed II", mods: [SPEED(2)], s: 0.14 },
      { name: "Slowness I", mods: [SLOWNESS(1)], s: 0.085 },
      { name: "Slowness II", mods: [SLOWNESS(2)], s: 0.07 }
    ];
    for (const c of cases) {
      speedAttributeKnobs.on = true;
      const walk = speedOf(floorBot("stone", c.name === "none sent" ? {} : speedAttr(...c.mods)), false);
      const sprint = speedOf(floorBot("stone", c.name === "none sent" ? {} : speedAttr(...c.mods)), true);
      assert.ok(near(walk, steady(c.s)), `${c.name} walking ${walk} (the game ${steady(c.s)})`);
      assert.ok(near(sprint, steady(c.s * 1.3)), `${c.name} sprinting ${sprint} (the game ${steady(c.s * 1.3)})`);
      speedAttributeKnobs.on = false;
      assert.ok(near(speedOf(floorBot("stone", speedAttr(...c.mods)), false), 4.317), `the line ${c.name} walking`);
      assert.ok(near(speedOf(floorBot("stone", speedAttr(...c.mods)), true), 5.612), `the line ${c.name} sprinting`);
    }
  } finally {
    speedAttributeKnobs.on = was;
  }
});

test("16w: the server's sprint modifier counts once, by the client's sprint; mineflayer's attributes are not changed", () => {
  const was = speedAttributeKnobs.on;
  try {
    speedAttributeKnobs.on = true;
    // The server still thinks the bot sprints (its snapshot with "minecraft:sprinting"), the client walks: a walk.
    const attrs = speedAttr(SPEED(1), SPRINTING);
    assert.ok(near(speedOf(floorBot("stone", attrs), false), steady(0.12)));
    // Both sprint: the sprint's 30 % once.
    assert.ok(near(speedOf(floorBot("stone", attrs), true), steady(0.12 * 1.3)));
    assert.deepEqual(
      attrs["generic.movement_speed"].modifiers?.map((m) => m.uuid),
      ["minecraft:effect.speed", "minecraft:sprinting"],
      "mineflayer's own copy as the server sent it"
    );
    assert.equal(attrs["minecraft:movement_speed"], undefined, "nothing added under prismarine's key");
  } finally {
    speedAttributeKnobs.on = was;
  }
});

test("16w: Soul Speed III on soul sand: the factor lifted (16s) and the bonus read: 6.97 walking", () => {
  const was = { speed: speedAttributeKnobs.on, block: blockSpeedKnobs.on };
  try {
    blockSpeedKnobs.on = true;
    const attrs = (): Record<string, Attribute> => ({ ...speedAttr(SOUL_SPEED_3), movement_efficiency: { value: 0, modifiers: [{ uuid: "minecraft:enchantment.soul_speed/feet", amount: 1, operation: 0 }] } });
    speedAttributeKnobs.on = true;
    assert.ok(near(speedOf(floorBot("soul_sand", attrs()), false), steady(0.1615)), "6.97");
    assert.ok(near(speedOf(floorBot("soul_sand", attrs()), true), steady(0.1615 * 1.3)), "9.06");
    speedAttributeKnobs.on = false;
    assert.ok(near(speedOf(floorBot("soul_sand", attrs()), false), 4.317), "the line: the factor lifted, the bonus lost");
  } finally {
    speedAttributeKnobs.on = was.speed;
    blockSpeedKnobs.on = was.block;
  }
});

test("16w: a preview on bot.physics (the lava guard's, nav's) moves as the tick does under Slowness", () => {
  const was = speedAttributeKnobs.on;
  try {
    speedAttributeKnobs.on = true;
    const bot = floorBot("stone", speedAttr(SLOWNESS(2)));
    speedOf(bot, true, 1, 30);
    bot.setControlState("forward", true);
    bot.setControlState("sprint", true);
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { PlayerState } = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] }));
    const sim = bot.physics as unknown as { simulatePlayer: (s: { pos: Vec3 }, w: unknown) => void };
    const preview = new PlayerState(bot, { ...bot.controlState });
    sim.simulatePlayer(preview, { getBlock: (p: Vec3) => bot.world.getBlock(p) });
    bot.tick();
    assert.ok(preview.pos.distanceTo(bot.entity.position) < 1e-12, `the preview ${preview.pos} and the tick ${bot.entity.position}`);
    assert.equal(preview.attributes, (bot.entity as unknown as { attributes: unknown }).attributes, "the state's attributes given back after the call");
  } finally {
    speedAttributeKnobs.on = was;
  }
});

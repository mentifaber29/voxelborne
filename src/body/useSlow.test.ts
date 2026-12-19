import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { CONFIRM_MS, LIVING_FLAGS_KEY, STEP_ARRIVAL, STEP_ARRIVAL_PACED, USE_PACE, USE_WALK_SPEED, inputPace, installUseSlow, paceStepMs, simulatedFree, stepArrival, sprintBegins, startsUse, usePaceKeys, useSlowKnobs, usingItem, type UseView } from "./useSlow";

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("minecraft-data")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
const { Physics, PlayerState } = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] }));
/* eslint-enable @typescript-eslint/no-require-imports */

const view = (over: Partial<UseView>): UseView => ({ item: null, food: 20, creative: false, arrows: false, isFood: false, ...over });

test("15l: the keys at an item's pace: each held key at 0.2, the rest kept; twice is once (15f's own step pace with it: 0.2, not 0.04)", () => {
  const keys = { forward: true, back: false, left: true, right: false, jump: true, sprint: true, sneak: false };
  const paced = usePaceKeys(keys);
  assert.deepEqual(paced, { forward: USE_PACE, back: 0, left: USE_PACE, right: 0, jump: true, sprint: true, sneak: false });
  assert.deepEqual(usePaceKeys(paced), paced);
  assert.equal(USE_PACE, 0.2);
});

test("15l: which click begins a use the client counts (the item's rule)", () => {
  assert.equal(startsUse(view({ item: "shield" })), true);
  assert.equal(startsUse(view({ item: "bow", arrows: true })), true);
  assert.equal(startsUse(view({ item: "bow" })), false, "a bow without arrows does not draw");
  assert.equal(startsUse(view({ item: "cooked_beef", isFood: true, food: 19 })), true);
  assert.equal(startsUse(view({ item: "cooked_beef", isFood: true, food: 20 })), false, "a full bar eats no beef");
  assert.equal(startsUse(view({ item: "golden_apple", isFood: true, food: 20 })), true);
  assert.equal(startsUse(view({ item: "potion" })), true);
  for (const item of ["water_bucket", "ender_pearl", "ender_eye", "cobblestone", "oak_boat", "flint_and_steel", "diamond_sword", null]) {
    assert.equal(startsUse(view({ item })), false, `${item} is used at once`);
  }
});

test("15l: the pace and the sprint's start: 0.2 with an item in use, not riding; no sprint begins under a use, one on goes on; the knob off: the line", () => {
  assert.equal(inputPace(true, false, true), USE_PACE);
  assert.equal(inputPace(true, true, true), 1, "a passenger's input is not slowed");
  assert.equal(inputPace(false, false, true), 1);
  assert.equal(inputPace(true, false, false), 1);
  assert.equal(sprintBegins(true, false, true), false);
  assert.equal(sprintBegins(true, true, true), true);
  assert.equal(sprintBegins(false, false, true), true);
  assert.equal(sprintBegins(true, false, false), true);
});

test("15l: a positioning step's time at the pace: its own at full pace or the knob off; with the shield up its way at a fifth (10z's 1.5 s for a stand two off: 2.7 s; 13d's 0.6 s for half a block: 1 s)", () => {
  assert.ok(Math.abs(USE_WALK_SPEED - 0.8634) < 1e-3);
  assert.equal(paceStepMs(1500, 2, false, true), 1500);
  assert.equal(paceStepMs(1500, 2, true, false), 1500);
  assert.equal(paceStepMs(1500, 2, true, true), Math.round(400 + (2 / USE_WALK_SPEED) * 1000));
  assert.equal(paceStepMs(1500, 0.3, true, true), 1500, "a short way keeps the step's own time");
  assert.equal(paceStepMs(600, 0.5, true, true), Math.round(400 + (0.5 / USE_WALK_SPEED) * 1000));
});

test("15l: a positioning step's arrival: the line's 0.3 at full pace or the knob off; at the stand's middle (0.12) with the shield up", () => {
  assert.equal(stepArrival(false, true), STEP_ARRIVAL);
  assert.equal(stepArrival(true, false), STEP_ARRIVAL);
  assert.equal(stepArrival(true, true), STEP_ARRIVAL_PACED);
  assert.ok(STEP_ARRIVAL_PACED < STEP_ARRIVAL);
});

// ---- The body's physics on a flat stone floor, mineflayer's tick by hand ----------------------------------------------

interface Fake {
  bot: Bot;
  world: { getBlock: (p: Vec3) => unknown };
  client: EventEmitter;
  control: Record<string, boolean>;
  sent: string[];
  tick: () => void;
  /** The horizontal speed in blocks a second over `ticks` ticks after `settle` ticks. */
  speed: (ticks?: number, settle?: number) => number;
}

function fake(): Fake {
  const w = new WorldFor(null).sync;
  for (let cx = -4; cx < 4; cx++) for (let cz = -4; cz < 4; cz++) w.setColumn(cx, cz, new ChunkFor({ minY: -64, worldHeight: 384 }));
  const stone = registry.blocksByName.stone.defaultState;
  for (let x = -60; x < 60; x++) for (let z = -60; z < 60; z++) w.setBlockStateId(new Vec3(x, 63, z), stone);
  const world = { getBlock: (p: Vec3) => w.getBlock(p) };
  const control: Record<string, boolean> = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };
  const sent: string[] = [];
  const client = new EventEmitter();
  const slots: Array<{ name: string } | undefined> = [];
  slots[45] = { name: "shield" };
  slots[36] = { name: "cooked_beef" };
  const bot = Object.assign(new EventEmitter(), {
    version: "1.21.11",
    registry,
    _client: client,
    physics: Physics(registry, world),
    entity: { id: 7, position: new Vec3(0.5, 64, -40.5), velocity: new Vec3(0, 0, 0), onGround: true, yaw: Math.PI, pitch: 0, attributes: undefined, effects: {} },
    inventory: { slots, items: () => slots.filter(Boolean) },
    food: 18,
    game: { gameMode: "survival" },
    jumpTicks: 0,
    jumpQueued: false,
    setControlState(c: string, s: boolean) {
      if (control[c] === s) return;
      control[c] = s;
      if (c === "sprint") sent.push(s ? "start_sprinting" : "stop_sprinting");
    },
    getControlState: (c: string) => control[c],
    activateItem(offHand?: boolean) {
      sent.push(`use_item ${offHand ? "off" : "main"}`);
    },
    deactivateItem() {
      sent.push("release");
    },
    consume: async () => {
      sent.push("use_item main");
    }
  }) as unknown as Bot;
  Object.defineProperty(bot, "heldItem", { get: () => slots[36] ?? null });
  installUseSlow(bot);
  const tick = (): void => {
    // mineflayer's tickPhysics: the state of the bot and its keys, simulated, applied; then its event.
    const b = bot as unknown as { physics: { simulatePlayer: (s: unknown, w: unknown) => { apply: (b: unknown) => void } } };
    b.physics.simulatePlayer(new PlayerState(bot, control), world).apply(bot);
    bot.emit("physicsTick");
  };
  const speed = (ticks = 40, settle = 30): number => {
    for (let i = 0; i < settle; i++) tick();
    const a = bot.entity.position.clone();
    for (let i = 0; i < ticks; i++) tick();
    const p = bot.entity.position;
    return (Math.hypot(p.x - a.x, p.z - a.z) / ticks) * 20;
  };
  return { bot, world, client, control, sent, tick, speed };
}

const near = (a: number, b: number, eps = 0.01): boolean => Math.abs(a - b) <= eps;

test("old3: simulatedFree previews at the full pace with the shield up and leaves the use as it was", () => {
  const f = fake();
  f.bot.setControlState("forward", true);
  f.bot.activateItem(true);
  assert.equal(usingItem(f.bot), true);
  const up = f.speed();
  assert.ok(near(up, 4.317 * 0.2), `the shield up ${up}`);
  const free = simulatedFree(f.bot, () => f.speed());
  assert.ok(near(free, 4.317), `previewed free ${free}`);
  assert.equal(usingItem(f.bot), true, "the use as it was");
  assert.ok(near(f.speed(), 4.317 * 0.2), "at a fifth again after it");
  f.bot.deactivateItem();
  assert.equal(simulatedFree(f.bot, () => 7), 7, "no use: fn as it is");
});

test("15l: on the floor: walking 4.317 b/s, the shield up 0.863 (a fifth), down again 4.317; the knob off: 4.317 with it up", () => {
  const was = useSlowKnobs.on;
  try {
    const f = fake();
    f.bot.setControlState("forward", true);
    const walk = f.speed();
    assert.ok(near(walk, 4.317), `walking ${walk}`);
    f.bot.activateItem(true);
    assert.equal(usingItem(f.bot), true);
    const up = f.speed();
    assert.ok(near(up, 4.317 * 0.2), `the shield up ${up}`);
    f.bot.deactivateItem();
    assert.equal(usingItem(f.bot), false);
    assert.ok(near(f.speed(), 4.317));
    useSlowKnobs.on = false;
    f.bot.activateItem(true);
    assert.ok(near(f.speed(), 4.317), "the line: full pace with the shield up");
  } finally {
    useSlowKnobs.on = was;
  }
});

test("15l: the sprint: pressed with the shield up it does not begin (no packet, no speed) and begins at the lowering; one begun before goes on at 0.2 of the sprint", () => {
  const f = fake();
  f.bot.setControlState("forward", true);
  f.bot.activateItem(true);
  f.bot.setControlState("sprint", true);
  assert.equal(f.bot.getControlState("sprint"), true, "the key reads as pressed");
  assert.equal(f.control.sprint, false, "the physics has no sprint");
  assert.ok(!f.sent.includes("start_sprinting"), "the server is not told of a sprint");
  const held = f.speed();
  assert.ok(near(held, 4.317 * 0.2), `pressed under the shield ${held}`);
  f.bot.deactivateItem();
  assert.equal(f.control.sprint, true, "the sprint begins at the lowering");
  assert.ok(f.sent.includes("start_sprinting"));
  const sprint = f.speed();
  assert.ok(near(sprint, 5.612), `sprinting ${sprint}`);
  // The shield raised while sprinting: the sprint goes on (the client's stop does not ask the use), at a fifth.
  f.bot.activateItem(true);
  assert.equal(f.control.sprint, true);
  const both = f.speed();
  assert.ok(near(both, 5.612 * 0.2), `sprinting with the shield up ${both}`);
  // Let go of the sprint and press it again under the shield: held back again.
  f.bot.setControlState("sprint", false);
  f.bot.setControlState("sprint", true);
  assert.equal(f.control.sprint, false);
});

test("15l: a preview of keys with the sprint under a use moves as the tick does (lavaGuard's and nav's ways)", () => {
  const f = fake();
  f.bot.activateItem(true);
  const sim = (f.bot as unknown as { physics: { simulatePlayer: (s: { pos: Vec3; control: unknown }, w: unknown) => void } }).physics;
  const s = new PlayerState(f.bot, { forward: true, back: false, left: false, right: false, jump: false, sprint: true, sneak: false });
  const keys = s.control;
  for (let i = 0; i < 30; i++) sim.simulatePlayer(s, f.world);
  const start = s.pos.clone();
  for (let i = 0; i < 40; i++) sim.simulatePlayer(s, f.world);
  assert.equal(s.control, keys, "the preview's keys given back");
  const speed = (Math.hypot(s.pos.x - start.x, s.pos.z - start.z) / 40) * 20;
  assert.ok(near(speed, 4.317 * 0.2), `the preview walked ${speed} b/s`);
});

test("15l: the use as the client counts it: a bucket's click is none; a meal at a full bar none; the hand's item changed ends it; the server's flags begin and end it; an unconfirmed click lapses", async () => {
  const f = fake();
  const slots = (f.bot.inventory as unknown as { slots: Array<{ name: string } | undefined> }).slots;
  slots[36] = { name: "water_bucket" };
  f.bot.activateItem(false);
  assert.equal(usingItem(f.bot), false, "a bucket is used at once");
  slots[36] = { name: "cooked_beef" };
  (f.bot as unknown as { food: number }).food = 20;
  await f.bot.consume();
  assert.equal(usingItem(f.bot), false, "no meal at a full bar");
  (f.bot as unknown as { food: number }).food = 15;
  await f.bot.consume();
  assert.equal(usingItem(f.bot), true, "the meal begins");
  slots[36] = { name: "cobblestone" };
  f.tick();
  assert.equal(usingItem(f.bot), false, "another item in the hand ends it");
  // The server's word: the off hand in use, then not.
  f.client.emit("entity_metadata", { entityId: 7, metadata: [{ key: LIVING_FLAGS_KEY, type: "byte", value: 3 }] });
  assert.equal(usingItem(f.bot), true);
  f.client.emit("entity_metadata", { entityId: 99, metadata: [{ key: LIVING_FLAGS_KEY, type: "byte", value: 0 }] });
  assert.equal(usingItem(f.bot), true, "another entity's flags are not the bot's");
  f.client.emit("entity_metadata", { entityId: 7, metadata: [{ key: LIVING_FLAGS_KEY, type: "byte", value: 0 }] });
  assert.equal(usingItem(f.bot), false);
  // A raise the server never confirms lapses after CONFIRM_MS; a confirmed one stays.
  f.bot.activateItem(true);
  const since = Date.now();
  while (Date.now() - since <= CONFIRM_MS + 50) await new Promise((r) => setTimeout(r, 50));
  f.tick();
  assert.equal(usingItem(f.bot), false, "unconfirmed: dropped");
  f.bot.activateItem(true);
  f.client.emit("entity_metadata", { entityId: 7, metadata: [{ key: LIVING_FLAGS_KEY, type: "byte", value: 3 }] });
  const since2 = Date.now();
  while (Date.now() - since2 <= CONFIRM_MS + 50) await new Promise((r) => setTimeout(r, 50));
  f.tick();
  assert.equal(usingItem(f.bot), true, "confirmed: kept");
  f.bot.emit("death");
  assert.equal(usingItem(f.bot), false, "a death ends it");
});

test("15l: bot.usingHeldItem reads the client's flag with the knob on (mineflayer's writes kept aside), mineflayer's own with it off", () => {
  const was = useSlowKnobs.on;
  try {
    const f = fake();
    const b = f.bot as unknown as { usingHeldItem: boolean };
    f.bot.activateItem(true);
    // mineflayer clears its flag on any entity's status event, the shield's own block (29) too.
    b.usingHeldItem = false;
    assert.equal(b.usingHeldItem, true, "the shield is still up");
    f.bot.deactivateItem();
    assert.equal(b.usingHeldItem, false);
    // A bucket's click: mineflayer says in use, the client not.
    const slots = (f.bot.inventory as unknown as { slots: Array<{ name: string } | undefined> }).slots;
    slots[36] = { name: "bucket" };
    f.bot.activateItem(false);
    b.usingHeldItem = true;
    assert.equal(b.usingHeldItem, false);
    useSlowKnobs.on = false;
    assert.equal(b.usingHeldItem, true, "the knob off: mineflayer's flag");
  } finally {
    useSlowKnobs.on = was;
  }
});

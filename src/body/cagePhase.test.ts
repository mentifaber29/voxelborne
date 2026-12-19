// The blaze cage's phase (5w) as the reflexes read it: inside the cage a fire at the feet is the skill's
// (no out_of_fire), lava is still the reflex's (escape_lava); with the phase cleared the fire is the
// reflex's again.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { Mutex, type ActionContext } from "./context";
import { Reflexes, type ReflexHost } from "./reflexes";
import { cageFireKnobs, cagePhase, fireIsTheCages, insideCage, setCagePhase } from "./cagePhase";

const block = (name: string): Block => ({ name, boundingBox: name === "air" || name === "fire" || name === "lava" ? "empty" : "block", shapes: name === "air" || name === "fire" || name === "lava" ? [] : [[0, 0, 0, 1, 1, 1]], getProperties: () => ({}) }) as unknown as Block;

/** A bot in the Nether on nether bricks at y 63 (the floor at 62); `feet` is the block at its feet. */
function fakeBot(feet: () => string): Bot {
  const emitter = new EventEmitter();
  const bot = Object.assign(emitter, {
    entity: { id: 1, name: "player", position: new Vec3(1.5, 63, 1.5), velocity: new Vec3(0, 0, 0), onGround: true, height: 1.8, width: 0.6, metadata: [], effects: {} },
    entities: {} as Record<number, Entity>,
    registry: { effectsByName: {}, entitiesByName: {}, blocksByName: {}, itemsByName: {} },
    pathfinder: { setGoal: () => undefined, setMovements: () => undefined, stop: () => undefined, isMoving: () => false, goal: null, movements: {} },
    world: { getBlockStateId: () => null, raycast: () => null },
    health: 20,
    food: 20,
    oxygenLevel: 20,
    game: { dimension: "the_nether", minY: 0, height: 256 },
    heldItem: null,
    inventory: { items: () => [], slots: [] },
    blockAt: (p: Vec3) => block(p.y <= 62 ? "nether_bricks" : p.y === 63 && Math.floor(p.x) === 1 && Math.floor(p.z) === 1 ? feet() : "air"),
    getControlState: () => false,
    setControlState: () => undefined,
    clearControlStates: () => undefined
  });
  return bot as unknown as Bot;
}

function hostFor(bot: Bot, interrupts: string[]): ReflexHost {
  const activity = { fighting: false };
  return {
    bot,
    context: (signal: AbortSignal): ActionContext => ({ bot, signal, hand: new Mutex(), activity }),
    interrupt: (reason: string) => {
      interrupts.push(reason);
      return false;
    },
    busy: true,
    activity,
    addEvent: () => undefined,
    msSinceDamage: () => 60000
  };
}

const ROOM = { x0: -2, x1: 2, y0: 63, y1: 64, z0: -2, z1: 2 };

async function oneTick(reflexes: Reflexes): Promise<void> {
  await (reflexes as unknown as { tick(): Promise<void> }).tick();
}

test("inside the cage a fire at the feet is the skill's to put out; lava is still the reflex's; with the phase cleared the fire is the reflex's again", async () => {
  let feet = "fire";
  const bot = fakeBot(() => feet);
  const interrupts: string[] = [];
  const reflexes = new Reflexes(hostFor(bot, interrupts));
  setCagePhase(bot, "farm", ROOM);
  try {
    assert.equal(cagePhase(bot)?.phase, "farm");
    assert.equal(insideCage(bot, cagePhase(bot)!), true);
    await oneTick(reflexes);
    assert.deepEqual(interrupts, [], "no out_of_fire in the cage");
    feet = "lava";
    await oneTick(reflexes);
    assert.deepEqual(interrupts, ["reflex escape_lava: in lava"]);
    await reflexes.settled();
    feet = "fire";
    setCagePhase(bot, null);
    assert.equal(cagePhase(bot), null);
    await new Promise((r) => setTimeout(r, 600));
    await oneTick(reflexes);
    assert.deepEqual(interrupts.slice(1), ["reflex out_of_fire: standing in fire"]);
  } finally {
    setCagePhase(bot, null);
    reflexes.stop();
    await reflexes.settled();
  }
});

/** chk3c: a room away from the bot (its feet at (1, 63, 1) are outside it). */
const ROOM_AWAY = { x0: 10, x1: 14, y0: 63, y1: 64, z0: 10, z1: 14 };

test("chk3c (pure): a fire is the cage's in its room, and under the build's phase anywhere for the knob's moment; never with no phase, nor outside the room while farming or with the knob off", () => {
  const knobs = { own: true, ms: 1500 };
  const build = { phase: "build" as const, interior: ROOM_AWAY, since: 0 };
  const farm = { phase: "farm" as const, interior: ROOM_AWAY, since: 0 };
  assert.equal(fireIsTheCages(null, false, 0, knobs), false);
  assert.equal(fireIsTheCages(farm, true, 60000, knobs), true, "5w: the room's");
  assert.equal(fireIsTheCages(build, true, 60000, { own: false, ms: 1500 }), true, "5w with the knob off");
  assert.equal(fireIsTheCages(build, false, 0, knobs), true);
  assert.equal(fireIsTheCages(build, false, 1499, knobs), true);
  assert.equal(fireIsTheCages(build, false, 1500, knobs), false, "still there after the moment: out_of_fire");
  assert.equal(fireIsTheCages(farm, false, 0, knobs), false);
  assert.equal(fireIsTheCages(build, false, 0, { own: false, ms: 1500 }), false, "the line");
});

test("chk3c: under the build's phase outside the room a fire at the feet is left to the skill for the knob's moment, then out_of_fire comes; with the knob off at once", async () => {
  const bot = fakeBot(() => "fire");
  const was = { ...cageFireKnobs };
  const interrupts: string[] = [];
  const reflexes = new Reflexes(hostFor(bot, interrupts));
  try {
    cageFireKnobs.own = true;
    cageFireKnobs.ms = 400;
    setCagePhase(bot, "build", ROOM_AWAY);
    assert.equal(insideCage(bot, cagePhase(bot)!), false);
    await oneTick(reflexes);
    assert.deepEqual(interrupts, [], "the skill's for a moment");
    await new Promise((r) => setTimeout(r, 200));
    await oneTick(reflexes);
    assert.deepEqual(interrupts, [], "still the skill's within the moment");
    await new Promise((r) => setTimeout(r, 300));
    await oneTick(reflexes);
    assert.deepEqual(interrupts, ["reflex out_of_fire: standing in fire"], "still there after the moment: out_of_fire");
    await reflexes.settled();
  } finally {
    setCagePhase(bot, null);
    reflexes.stop();
    await reflexes.settled();
  }
  const bot2 = fakeBot(() => "fire");
  const interrupts2: string[] = [];
  const reflexes2 = new Reflexes(hostFor(bot2, interrupts2));
  try {
    cageFireKnobs.own = false;
    setCagePhase(bot2, "build", ROOM_AWAY);
    await oneTick(reflexes2);
    assert.deepEqual(interrupts2, ["reflex out_of_fire: standing in fire"], "the line: at once");
    await reflexes2.settled();
  } finally {
    Object.assign(cageFireKnobs, was);
    setCagePhase(bot2, null);
    reflexes2.stop();
    await reflexes2.settled();
  }
});

test("the phase keeps its start while the same phase is set again, and the room's box is the bot's feet's", () => {
  const bot = fakeBot(() => "air");
  setCagePhase(bot, "build", ROOM);
  const since = cagePhase(bot)!.since;
  setCagePhase(bot, "build", ROOM);
  assert.equal(cagePhase(bot)!.since, since);
  setCagePhase(bot, "farm", ROOM);
  assert.equal(cagePhase(bot)!.phase, "farm");
  (bot.entity as unknown as { position: Vec3 }).position = new Vec3(3.5, 63, 0.5);
  assert.equal(insideCage(bot, cagePhase(bot)!), false);
  setCagePhase(bot, null);
});

test("5y: while the cage is open (build) a dangerous group near is run from at once (the owner's first rule); once it is closed (farm) no reaction starts; with no group nothing else starts in the build either", async () => {
  const bot = fakeBot(() => "air");
  const interrupts: string[] = [];
  const reflexes = new Reflexes(hostFor(bot, interrupts));
  // The group as readDanger reads it (5r's rule; its own tests in meleeRule.test.ts).
  let flee = true;
  const group = { members: [{ id: 7, name: "wither_skeleton", kind: "hostile", position: { x: 3, y: 63, z: 1 }, distance: 1.5 }, { id: 8, name: "wither_skeleton", kind: "hostile", position: { x: 4, y: 63, z: 1 }, distance: 2.5 }], score: 2, need: 2, get flee() { return flee; } };
  (reflexes as unknown as { dangerNow: () => typeof group }).dangerNow = () => group;
  try {
    setCagePhase(bot, "farm", ROOM);
    await oneTick(reflexes);
    assert.deepEqual(interrupts, [], "closed: the owner's exception, no flight");
    setCagePhase(bot, "build", ROOM);
    await oneTick(reflexes);
    assert.equal(interrupts.length, 1);
    assert.match(interrupts[0], /^reflex flee_group: 2 wither_skeleton \(nearest 1\.5\); weight 2 of 2/);
    await reflexes.settled();
    flee = false;
    await new Promise((r) => setTimeout(r, 600));
    await oneTick(reflexes);
    assert.equal(interrupts.length, 1, "no other reaction cuts the build");
  } finally {
    setCagePhase(bot, null);
    reflexes.stop();
    await reflexes.settled();
  }
});

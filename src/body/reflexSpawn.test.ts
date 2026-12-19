// The reflexes look at a breath cloud or a dragon fireball the moment the client sees it appear, not
// at their next quarter-second tick (4p), and two appearing at once start one reaction, not two.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { Mutex, type ActionContext } from "./context";
import { Reflexes, type ReflexHost } from "./reflexes";

const block = (name: string): Block => ({ name, boundingBox: name === "air" ? "empty" : "block", getProperties: () => ({}) }) as unknown as Block;

/** A bot standing on end stone at y 64 (the floor at 63), in the End. */
function fakeBot(): Bot {
  const emitter = new EventEmitter();
  const bot = Object.assign(emitter, {
    entity: { id: 1, name: "player", position: new Vec3(0.5, 64, 0.5), velocity: new Vec3(0, 0, 0), onGround: true, height: 1.8, width: 0.6, metadata: [], effects: {} },
    entities: {} as Record<number, Entity>,
    registry: { effectsByName: {}, entitiesByName: {}, blocksByName: {}, itemsByName: {} },
    pathfinder: { setGoal: () => undefined, stop: () => undefined, isMoving: () => false, goal: null, movements: {} },
    health: 20,
    food: 20,
    oxygenLevel: 20,
    game: { dimension: "the_end", minY: 0, height: 256 },
    heldItem: null,
    inventory: { items: () => [], slots: [] },
    blockAt: (p: Vec3) => block(p.y <= 63 ? "end_stone" : "air"),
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
    busy: false,
    activity,
    addEvent: () => undefined,
    msSinceDamage: () => 60000
  };
}

/** Counts the reflexes' ticks: the instance's own tick, wrapping the class's (the interval's first is 250 ms off). */
function countTicks(reflexes: Reflexes): () => number {
  const r = reflexes as unknown as { tick: () => Promise<void> };
  const tick = r.tick.bind(reflexes);
  let n = 0;
  r.tick = () => {
    n++;
    return tick();
  };
  return () => n;
}

let nextId = 100;
function spawn(bot: Bot, name: string, at: Vec3, velocity = new Vec3(0, 0, 0)): Entity {
  const entity = { id: nextId++, name, position: at, velocity, metadata: [], height: 0.5, width: 1 } as unknown as Entity;
  bot.entities[entity.id] = entity;
  bot.emit("entitySpawn", entity);
  return entity;
}

test("a cloud or a fireball appearing within 64 runs a tick at once; one farther off, or another entity, does not", async () => {
  const bot = fakeBot();
  const interrupts: string[] = [];
  const reflexes = new Reflexes(hostFor(bot, interrupts));
  const ticks = countTicks(reflexes);
  reflexes.start();
  try {
    const before = ticks();
    spawn(bot, "area_effect_cloud", new Vec3(70.5, 64, 0.5));
    spawn(bot, "dragon_fireball", new Vec3(0.5, 64, 80.5));
    spawn(bot, "zombie", new Vec3(3.5, 64, 0.5));
    assert.equal(ticks(), before, "no tick for a cloud 70 off, a fireball 80 off, a zombie");
    // A fireball 40 off, passing far aside: a tick at once (in the emit), and no reaction.
    spawn(bot, "dragon_fireball", new Vec3(-39.5, 70, 30.5), new Vec3(0, 0, -0.5));
    assert.equal(ticks(), before + 1, "a tick at once");
    assert.deepEqual(interrupts, []);
  } finally {
    reflexes.stop();
    await reflexes.settled();
  }
});

test("a cloud appearing at the feet starts the breath reflex at once; two appearing in the same moment start one reaction", async () => {
  const bot = fakeBot();
  const interrupts: string[] = [];
  const reflexes = new Reflexes(hostFor(bot, interrupts));
  const ticks = countTicks(reflexes);
  reflexes.start();
  try {
    const before = ticks();
    // The interval's first tick is 250 ms away: the reaction must not wait for it.
    spawn(bot, "area_effect_cloud", new Vec3(0.5, 64, 0.5));
    spawn(bot, "area_effect_cloud", new Vec3(1.5, 64, 0.5));
    assert.equal(ticks(), before + 2, "a tick for each");
    assert.deepEqual(interrupts, ["reflex out_of_breath: standing in the dragon's breath"], "one reaction, started at once");
  } finally {
    reflexes.stop();
    await reflexes.settled();
  }
  assert.equal(reflexes.running, false);
  // After stop() a spawn runs no tick.
  const after = ticks();
  spawn(bot, "area_effect_cloud", new Vec3(0.5, 64, 0.5));
  assert.equal(ticks(), after);
});

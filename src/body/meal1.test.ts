// Round meal1 (docs/phases/meal1.md): no meal of the body begins that its own cut ends at once (mealStart.ts mealStartKnobs.reach).
// The decision on its own, and at the reflexes' tick in a scene as tobycm9's run 13 met it: the pearl hunt's fight (the program's,
// activity.fighting) with an enderman angry at the bot (provoked: the bot struck it) 1.5 blocks in front, the bot hungry (health 17,
// the bar at 16: no healing under 18), sweet berries and cooked porkchops carried.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { Mutex, type ActionContext } from "./context";
import { listenForSounds } from "./hearing";
import { mealStartHeld, mealStartKnobs } from "./mealStart";
import { forgetMobs } from "./mobKnown";
import { VANILLA, setPerception } from "./perception";
import { Reflexes, type ReflexHost } from "./reflexes";
import { siteBot, siteWorld } from "./testing/siteWorld";
import { provoke, trackAttackers } from "./threats";

const ON = { reach: true };
const OFF = { reach: false };

test("meal1 mealStartHeld: a wanted meal is held while a hostile is in the sword's reach; not wanted or the knob off, nothing asked", () => {
  let asked = 0;
  const at = (name: string | null) => () => {
    asked++;
    return name;
  };
  assert.equal(mealStartHeld({ wanted: true, inReach: at("enderman 0.6 blocks away") }, ON), "enderman 0.6 blocks away in reach: the meal would be cut at once");
  assert.equal(asked, 1);
  assert.equal(mealStartHeld({ wanted: true, inReach: at(null) }, ON), null, "nothing at hand: the meal begins");
  assert.equal(asked, 2);
  assert.equal(mealStartHeld({ wanted: false, inReach: at("enderman 0.6 blocks away") }, ON), null, "no meal wanted");
  assert.equal(mealStartHeld({ wanted: true, inReach: at("enderman 0.6 blocks away") }, OFF), null, "the line: the meal begins (and is cut)");
  assert.equal(asked, 2, "the reach is read only for a meal wanted with the knob on");
  assert.equal(typeof mealStartKnobs.reach, "boolean");
});

// ---- at the tick ----------------------------------------------------------------------------------------------------

/** mineflayer's yaw for a look east (+x). */
const EAST = -Math.PI / 2;

interface Scene {
  bot: Bot;
  add: (id: number, name: string, x: number, z: number) => Entity;
  meals: string[];
}

/**
 * A stone floor at y 63, open air over it, by day; the bot at (3.5, 64, 0.5) facing east, at `health` and `food`, sweet berries
 * and cooked porkchops carried, an iron sword in the hand. The meal's trace (meal_start, meal_end) kept.
 */
function scene(health: number, food: number): Scene {
  const rows: Array<[number, number, Array<[number, number, number]>]> = [];
  for (let z = -8; z <= 8; z++) rows.push([63, z, [[0, 33, 1]]]);
  const fixture = { name: "meal1", dim: "the_nether", kept: { x0: -12, x1: 20, y0: 63, y1: 66, z0: -8, z1: 8 }, from: "test", palette: ["minecraft:air", "minecraft:stone"], rows };
  const world = siteWorld(fixture as never, (_x, y) => (y < 63 ? "minecraft:stone" : "minecraft:air"), 1);
  const { on: _on, ...rest } = siteBot(world, new Vec3(3.5, 64, 0.5)) as unknown as Record<string, unknown>;
  const client = new EventEmitter();
  const emitter = new EventEmitter();
  const entities: Record<number, Entity> = {};
  const self = { id: 1, name: "player", type: "player", username: "TestMeal1", position: new Vec3(3.5, 64, 0.5), velocity: new Vec3(0, 0, 0), onGround: true, height: 1.8, width: 0.6, eyeHeight: 1.62, yaw: EAST, pitch: 0, metadata: [0] as unknown[], effects: {} };
  const sword = { name: "iron_sword", count: 1, type: 0, slot: 36 };
  const berries = { name: "sweet_berries", count: 22, type: 0, slot: 37 };
  const chops = { name: "cooked_porkchop", count: 9, type: 0, slot: 38 };
  const slots: unknown[] = [];
  slots[36] = sword;
  slots[37] = berries;
  slots[38] = chops;
  const bot = Object.assign(emitter, rest, {
    entity: self,
    entities,
    username: "TestMeal1",
    health,
    food,
    foodSaturation: 0,
    oxygenLevel: 20,
    heldItem: sword,
    quickBarSlot: 0,
    usingHeldItem: false,
    targetDigBlock: null,
    currentWindow: null,
    isSleeping: false,
    time: { timeOfDay: 6000, day: 1, age: 6000 },
    inventory: { items: () => [sword, berries, chops], slots },
    pathfinder: { setGoal: () => undefined, stop: () => undefined, isMoving: () => false, isMining: () => false, isBuilding: () => false, goal: null, movements: {} },
    controlState: { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false },
    getControlState: () => false,
    setControlState: () => undefined,
    clearControlStates: () => undefined,
    look: async () => undefined,
    lookAt: async () => undefined,
    findBlock: () => null,
    _client: client
  }) as unknown as Bot;
  setPerception(bot, VANILLA);
  listenForSounds(bot);
  trackAttackers(bot);
  forgetMobs(bot);
  const meals: string[] = [];
  emitter.on("meal_start", () => meals.push("start"));
  emitter.on("meal_end", (d: { ate: string | null }) => meals.push(`end ${d.ate ?? "none"}`));
  const add = (id: number, name: string, x: number, z: number): Entity => {
    const e = { id, name, type: "hostile", position: new Vec3(x, 64, z), velocity: new Vec3(0, 0, 0), height: name === "enderman" ? 2.9 : 1.8, width: 0.6, metadata: [], isValid: true } as unknown as Entity;
    entities[id] = e;
    return e;
  };
  return { bot, add, meals };
}

/** The pearl hunt's fight: a program under way that fights (activity.fighting), the hand free between its blows. */
function host(bot: Bot): ReflexHost {
  const activity = { fighting: true };
  return {
    bot,
    context: (signal: AbortSignal): ActionContext => ({ bot, signal, hand: new Mutex(), activity }) as ActionContext,
    interrupt: () => false,
    busy: true,
    activity,
    addEvent: () => undefined,
    msSinceDamage: () => 60000
  };
}

/** The reflexes as started (no interval, no listeners), their reactions caught and not run; ticks on demand. */
function ticker(bot: Bot): { tick: () => Promise<string | null>; stop: () => void } {
  const reflexes = new Reflexes(host(bot));
  const r = reflexes as unknown as { tick: () => Promise<void>; timer: unknown; takeOver: unknown; preempt: unknown };
  let started: string | null = null;
  const caught = (name: string): Promise<void> => {
    started ??= name;
    return Promise.resolve();
  };
  r.takeOver = caught;
  r.preempt = caught;
  r.timer = 1;
  return {
    tick: async () => {
      started = null;
      await r.tick();
      return started;
    },
    stop: () => {
      r.timer = null;
      reflexes.stop();
    }
  };
}

async function withKnob<T>(on: boolean, run: () => Promise<T>): Promise<T> {
  const was = mealStartKnobs.reach;
  mealStartKnobs.reach = on;
  try {
    return await run();
  } finally {
    mealStartKnobs.reach = was;
  }
}

const flush = async (): Promise<void> => {
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setTimeout(resolve, 80));
};

test("meal1 at the tick: hungry in the hunt's fight with an angry enderman 1.5 in front: the line begins a meal, the fix none", async () => {
  for (const on of [false, true]) {
    const s = scene(17, 16);
    const ender = s.add(18631, "enderman", 5.0, 0.5);
    provoke(s.bot, ender);
    const t = ticker(s.bot);
    const reaction = await withKnob(on, () => t.tick());
    await flush();
    const meals = [...s.meals];
    t.stop();
    assert.equal(reaction, null, `${on ? "fix" : "line"}: no reaction (${reaction}): the fight is the program's`);
    if (on) assert.deepEqual(meals, [], `the fix: no meal begun with the enderman in reach (${meals.join(", ")})`);
    else assert.equal(meals[0], "start", `the line: the meal begun (${meals.join(", ")}), to be cut at the next tick`);
  }
});

test("meal1 at the tick, the fix: the enderman out of the sword's reach (5.5 off), or calm (not provoked), the meal begins as before", async () => {
  await withKnob(true, async () => {
    const far = scene(17, 16);
    const ender = far.add(18632, "enderman", 9.0, 0.5);
    provoke(far.bot, ender);
    const t1 = ticker(far.bot);
    await t1.tick();
    await flush();
    const farMeals = [...far.meals];
    t1.stop();
    assert.equal(farMeals[0], "start", `out of reach: the meal (${farMeals.join(", ")})`);

    const calm = scene(17, 16);
    calm.add(18633, "enderman", 5.0, 0.5);
    const t2 = ticker(calm.bot);
    await t2.tick();
    await flush();
    const calmMeals = [...calm.meals];
    t2.stop();
    assert.equal(calmMeals[0], "start", `a calm one at hand is no hostile: the meal (${calmMeals.join(", ")})`);
  });
});

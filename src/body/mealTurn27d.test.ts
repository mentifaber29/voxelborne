// Round 27d (docs/phases/27d.md): a needed meal goes before a turn toward a sound (mealTurn.ts mealTurnKnobs.first). The decision
// on its own, on z27c's records (the 17 turns between the last shield's break and eat_burning), and at the reflexes' tick with a
// blaze heard behind a wall (mobKnown12m's scene).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { trackCalls } from "./calls";
import { Mutex, type ActionContext } from "./context";
import { listenForSounds } from "./hearing";
import { mealBeforeTurn, mealTurnKnobs, type MealTurnRead } from "./mealTurn";
import { forgetMobs } from "./mobKnown";
import { VANILLA, setPerception } from "./perception";
import { Reflexes, type ReflexHost } from "./reflexes";
import { beginWait } from "./standstill";
import { siteBot, siteWorld } from "./testing/siteWorld";
import { recentHits, trackAttackers } from "./threats";

const ON = { first: true };
const OFF = { first: false };
const base: MealTurnRead = { burnMeal: false, meal: false, burning: false, health: 20, food: 20, hurtBelow: 14 };

test("27d mealBeforeTurn: eat_burning's meal, or the body's meal burning or hurt under 14 with the bar under 20; none with the knob off", () => {
  assert.equal(mealBeforeTurn({ ...base, burnMeal: true, burning: true, health: 6.7, food: 17 }, ON), true, "eat_burning's (5x) meal");
  assert.equal(mealBeforeTurn({ ...base, meal: true, burning: true, health: 9.6, food: 17 }, ON), true, "the meal, burning");
  assert.equal(mealBeforeTurn({ ...base, meal: true, burning: true, health: 17, food: 17 }, ON), true, "the meal, burning at 17: the fire's hurt to come");
  assert.equal(mealBeforeTurn({ ...base, meal: true, health: 8.6, food: 17 }, ON), true, "the meal, hurt under 14, the bar at 17");
  assert.equal(mealBeforeTurn({ ...base, meal: true, health: 13.9, food: 19 }, ON), true, "the meal, hurt just under 14, the bar at 19");
  assert.equal(mealBeforeTurn({ ...base, meal: true, health: 14, food: 17 }, ON), false, "at 14 the meal for the bar alone: the turn first, as before");
  assert.equal(mealBeforeTurn({ ...base, meal: true, health: 20, food: 12 }, ON), false, "hungry at full health: the turn first, as before");
  assert.equal(mealBeforeTurn({ ...base, meal: true, health: 19, food: 16 }, ON), false, "under 18 at 19 health, not burning: the turn first");
  assert.equal(mealBeforeTurn({ ...base, meal: false, burning: true, health: 9.6, food: 17 }, ON), false, "no meal begins (a mob's hit within 3 s, no food): the turn as before");
  assert.equal(mealBeforeTurn({ ...base, meal: true, burning: true, health: 9.6, food: 17 }, OFF), false, "the line: the turn first");
  assert.equal(mealBeforeTurn({ ...base, burnMeal: true, burning: true, health: 6, food: 17 }, OFF), false, "the line: eat_burning waits for the turn too");
  assert.equal(typeof mealTurnKnobs.first, "boolean");
});

/**
 * z27c's turns (snap-ea5cfa01 run-01.jsonl, 241.71 to 241.87): each turn's start (t, ms of the run), the health and the bar then
 * (the vitals and hurts before it), and the blaze's last hit (14502456, fireball 38324; 14511056, fireball 38330). Alight from the
 * hit of 14501856 (fireball 38322, 5 s) and again from 14511056. The model's mc.wait held the hand all along (a program, no eat_burning
 * within 10 s), 16 cooked porkchops carried.
 */
const Z27C_TURNS: Array<[number, number, number, string]> = [
  [14502605, 11.6, 19, "blaze heard 5 blocks away (entity.blaze.ambient)"],
  [14503126, 11.5, 17, "blaze heard 3 blocks away (block.nether_bricks.step)"],
  [14503627, 11.5, 17, "blaze heard 3 blocks away (block.nether_bricks.step)"],
  [14503878, 10.6, 17, "blaze heard 3 blocks away (entity.blaze.ambient)"],
  [14504630, 10.6, 17, "blaze heard 4 blocks away (block.nether_bricks.step)"],
  [14505131, 9.6, 17, "blaze heard 2 blocks away (block.netherrack.step)"],
  [14505632, 9.6, 17, "blaze heard 5 blocks away (entity.blaze.ambient)"],
  [14506134, 8.6, 17, "blaze heard 3 blocks away (block.netherrack.step)"],
  [14506634, 8.6, 17, "blaze heard 3 blocks away (block.netherrack.step)"],
  [14506884, 8.6, 17, "blaze heard 3 blocks away (block.spawner.step)"],
  [14507384, 8.6, 17, "blaze heard 3 blocks away (entity.blaze.ambient)"],
  [14507905, 8.6, 17, "blaze heard 5 blocks away (entity.blaze.ambient)"],
  [14508657, 8.6, 17, "blaze heard 3 blocks away (block.netherrack.step)"],
  [14509157, 8.6, 17, "blaze heard 10 blocks away (entity.blaze.ambient)"],
  [14509908, 8.6, 17, "blaze heard 2 blocks away (entity.blaze.ambient)"],
  [14510658, 8.6, 17, "blaze heard 5 blocks away (entity.blaze.ambient)"],
  [14511175, 6.7, 17, "blaze heard 2 blocks away (entity.blaze.ambient)"]
];
const HITS = [14501856, 14502456, 14511056];
const ALIGHT: Array<[number, number]> = [[14501856, 14501856 + 5000], [14511056, 14511056 + 5000]];

/** The reflexes' own readings at that tick (reflexes.ts): 5x's eat_burning, and the body's meal (6a's hold of MEAL_AFTER_HIT_MS). */
function z27cRead(t: number, health: number, food: number): MealTurnRead {
  const burning = ALIGHT.some(([a, b]) => t >= a && t < b);
  const lastHit = Math.max(...HITS.filter((h) => h <= t));
  const hungry = food <= 14 || (health < 14 && food < 20) || (health < 20 && food < 18);
  return { burnMeal: burning && health <= 8 && food < 20, meal: hungry && t - lastHit > 3000, burning, health, food, hurtBelow: 14 };
}

test("27d on z27c's records: the line turned at all 17; with the knob the meal at 241.7605 (health 9.6, the blaze's hit 3.2 s before), eat_burning's at 241.8529 (6.7)", () => {
  const line = Z27C_TURNS.map(([t, h, f]) => mealBeforeTurn(z27cRead(t, h, f), OFF));
  assert.deepEqual(line, Z27C_TURNS.map(() => false), "the line: every turn as in the run");
  const fix = Z27C_TURNS.map(([t, h, f]) => mealBeforeTurn(z27cRead(t, h, f), ON));
  // The first six within 3 s of the blaze's hit at 14502456 (6a: the fight or the flight first), not at 8 or under: the turn.
  assert.deepEqual(fix.slice(0, 6), [false, false, false, false, false, false], "within 3 s of the hit: the turn as before");
  const first = fix.indexOf(true);
  assert.equal(first, 6, "the first meal at the seventh turn's tick");
  const [t0, h0] = Z27C_TURNS[first];
  assert.equal(t0, 14505632);
  assert.equal(h0, 9.6);
  assert.ok(t0 - 14502456 > 3000 && t0 - 14502456 < 3250, "the first tick past the hit's 3 s");
  assert.equal((14511952 - t0) / 1000 > 6, true, "6.3 s before the line's eat_burning (14511952, at 5.7)");
  // From there every tick of the run's turns has a needed meal: hurt at 8.6 with the bar at 17 (no healing under 18).
  assert.deepEqual(fix.slice(6), Z27C_TURNS.slice(6).map(() => true), "every later turn's tick: the meal first");
  // The last: the fireball at 14511056 set it alight again at 6.7 and its hit holds the body's meal; eat_burning's own reading.
  const last = z27cRead(14511175, 6.7, 17);
  assert.equal(last.meal, false, "the body's meal held by the hit 119 ms before");
  assert.equal(last.burnMeal, true, "eat_burning's: alight at 6.7, the bar at 17, the program");
});

// ---- at the tick ----------------------------------------------------------------------------------------------------

/** mineflayer's yaw for a look east (+x). */
const EAST = -Math.PI / 2;

interface Scene {
  bot: Bot;
  self: { metadata: unknown[] };
  add: (id: number, name: string, x: number, z: number) => Entity;
  hear: (name: string, at: Vec3) => void;
  hitBy: (e: Entity) => void;
  lines: string[];
  meals: string[];
}

/**
 * mobKnown12m's scene: a stone floor at y 63, a wall one thick at x 6 (y 64 to 67, z -2 to 2) in front of the bot at (3.5, 64,
 * 0.5) facing east, by day; here at `health` and `food`, 16 cooked porkchops carried, alight when asked. The turn lines
 * (sound_turn) and the meal's trace (meal_start, meal_end) are kept.
 */
function scene(health: number, food: number, burning: boolean): Scene {
  const rows: Array<[number, number, Array<[number, number, number]>]> = [];
  for (let z = -8; z <= 8; z++) rows.push([63, z, [[0, 33, 1]]]);
  for (let y = 64; y <= 67; y++) for (let z = -2; z <= 2; z++) rows.push([y, z, [[0, 18, 0], [18, 1, 1], [19, 14, 0]]]);
  const fixture = { name: "wall27d", dim: "overworld", kept: { x0: -12, x1: 20, y0: 63, y1: 67, z0: -8, z1: 8 }, from: "test", palette: ["minecraft:air", "minecraft:stone"], rows };
  const world = siteWorld(fixture as never, (_x, y) => (y < 63 ? "minecraft:stone" : "minecraft:air"), 1);
  const { on: _on, ...rest } = siteBot(world, new Vec3(3.5, 64, 0.5)) as unknown as Record<string, unknown>;
  const client = new EventEmitter();
  const emitter = new EventEmitter();
  const entities: Record<number, Entity> = {};
  const self = { id: 1, name: "player", type: "player", username: "Test27d", position: new Vec3(3.5, 64, 0.5), velocity: new Vec3(0, 0, 0), onGround: true, height: 1.8, width: 0.6, eyeHeight: 1.62, yaw: EAST, pitch: 0, metadata: [burning ? 1 : 0] as unknown[], effects: {} };
  const chops = { name: "cooked_porkchop", count: 16, type: 0, slot: 38 };
  const slots: unknown[] = [];
  slots[38] = chops;
  const bot = Object.assign(emitter, rest, {
    entity: self,
    entities,
    username: "Test27d",
    health,
    food,
    foodSaturation: 0,
    oxygenLevel: 20,
    heldItem: null,
    usingHeldItem: false,
    targetDigBlock: null,
    currentWindow: null,
    isSleeping: false,
    time: { timeOfDay: 6000, day: 1, age: 6000 },
    inventory: { items: () => [chops], slots },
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
  const lines: string[] = [];
  const meals: string[] = [];
  emitter.on("sound_turn", (line: string) => lines.push(line));
  emitter.on("meal_start", () => meals.push("start"));
  emitter.on("meal_end", (d: { ate: string | null }) => meals.push(`end ${d.ate ?? "none"}`));
  const add = (id: number, name: string, x: number, z: number): Entity => {
    const e = { id, name, type: "hostile", position: new Vec3(x, 64, z), velocity: new Vec3(0, 0, 0), height: 1.8, width: 0.6, metadata: [], isValid: true } as unknown as Entity;
    entities[id] = e;
    return e;
  };
  const hear = (name: string, at: Vec3): void => {
    client.emit("sound_effect", { sound: { data: { soundName: `minecraft:${name}` } }, x: Math.round(at.x * 8), y: Math.round(at.y * 8), z: Math.round(at.z * 8) });
  };
  const hitBy = (e: Entity): void => {
    emitter.emit("entityHurt", self, e);
  };
  return { bot, self, add, hear, hitBy, lines, meals };
}

/** As z27c's: the model's program in mc.wait (busy, the wait declared, the call in flight). */
function host(bot: Bot): ReflexHost {
  const activity = { fighting: false };
  beginWait(bot, "mc.wait");
  const api = trackCalls(bot, { wait: (): Promise<void> => new Promise<void>(() => undefined) });
  void api.wait();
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
  const was = mealTurnKnobs.first;
  mealTurnKnobs.first = on;
  try {
    return await run();
  } finally {
    mealTurnKnobs.first = was;
  }
}

/** The turn's aim ends at a physics tick (aim.ts): one given, then the promises' turn. */
const flush = async (bot?: Bot): Promise<void> => {
  await new Promise((resolve) => setImmediate(resolve));
  (bot as unknown as EventEmitter | undefined)?.emit("physicsTick");
  await new Promise((resolve) => setTimeout(resolve, 80));
};
/** A mob the client does not know (not in bot.entities): its hit holds the meal (isMob), and nothing answers it. */
const stranger = { id: 99, name: "blaze", type: "hostile", position: new Vec3(20, 64, 0) } as unknown as Entity;

test("27d at the tick: burning at 9.6 with the bar at 17 and a blaze heard behind the wall: the line turns and the meal waits, the fix eats", async () => {
  for (const on of [false, true]) {
    await withKnob(on, async () => {
      const s = scene(9.6, 17, true);
      const blaze = s.add(31, "blaze", 8.5, 0.5);
      s.hear("entity.blaze.ambient", blaze.position);
      const t = ticker(s.bot);
      const reaction = await t.tick();
      await flush();
      const lines = [...s.lines];
      const meals = [...s.meals];
      t.stop();
      assert.equal(reaction, null, `${on ? "fix" : "line"}: no reaction (${reaction})`);
      if (on) {
        assert.deepEqual(lines, [], "the fix: no turn");
        assert.equal(meals[0], "start", `the fix: the body's meal begun (${meals.join(", ")})`);
      } else {
        assert.equal(lines.length, 1, `the line: one turn (${lines.join(" | ")})`);
        assert.match(lines[0], /^turning toward blaze heard 5 blocks away \(entity\.blaze\.ambient\)/);
        assert.deepEqual(meals, [], "the line: no meal");
      }
    });
  }
});

test("27d at the tick: a turn under way is ended for the needed meal at the next tick (the fix); the line's tick returns while it runs", async () => {
  for (const on of [false, true]) {
    // A mob's hit within 3 s holds the meal (6a): the turn begins with the knob on too. The hit is of a mob the client does not
    // know (isMob's rule: a mob), so that no answer to it (the flight, the defend) comes before the turn here.
    const s = scene(9.6, 17, true);
    const blaze = s.add(32, "blaze", 8.5, 0.5);
    s.hitBy(stranger);
    s.hear("entity.blaze.ambient", blaze.position);
    const t = ticker(s.bot);
    const first = await withKnob(on, () => t.tick());
    await flush();
    assert.equal(first, null, `${on ? "fix" : "line"}: no reaction (${first})`);
    assert.equal(s.lines.length, 1, `${on ? "fix" : "line"}: the turn begun while the hit holds the meal (${s.lines.join(" | ")})`);
    assert.deepEqual(s.meals, [], "no meal within 3 s of the hit");
    // The hit's 3 s over (its time moved back), the turn still under way.
    for (const h of recentHits(s.bot, 60_000)) h.t -= 3500;
    await withKnob(on, () => t.tick());
    await flush();
    const meals = [...s.meals];
    // The aim's next physics tick: an aim cut ends there (aim.ts), one under way turns on (the fake bot's look is at once).
    await flush(s.bot);
    const lines = [...s.lines];
    t.stop();
    if (on) {
      assert.equal(meals[0], "start", `the fix: the meal begun at that tick (${meals.join(", ")})`);
      assert.equal(lines.length, 2, `the fix: the turn ended (${lines.join(" | ")})`);
      assert.match(lines[1], /^the turn toward blaze heard 5 blocks away \(entity\.blaze\.ambient\) cut: the head taken/);
    } else {
      assert.deepEqual(meals, [], "the line: no meal while the turn runs (the tick returns at it)");
      assert.equal(lines.length, 2, `the line: the turn ran on to its end (${lines.join(" | ")})`);
      assert.match(lines[1], /^turned toward blaze heard 5 blocks away \(entity\.blaze\.ambient\) in \d+ ms: nothing seen there/);
    }
  }
});

test("27d at the tick, the fix: what needs no meal turns as before (hungry at full health; within 3 s of a mob's hit); hurt and not burning, the meal (21b holds no mc.wait)", async () => {
  await withKnob(true, async () => {
    {
      const s = scene(20, 12, false);
      const blaze = s.add(33, "blaze", 8.5, 0.5);
      s.hear("entity.blaze.ambient", blaze.position);
      const t = ticker(s.bot);
      await t.tick();
      await flush();
      const lines = [...s.lines];
      t.stop();
      assert.equal(lines.length, 1, `hungry at full health: the turn first (${lines.join(" | ")})`);
      assert.deepEqual(s.meals, [], "and no meal at that tick");
    }
    {
      const s = scene(9.6, 17, true);
      const blaze = s.add(34, "blaze", 8.5, 0.5);
      s.hitBy(stranger);
      s.hear("entity.blaze.ambient", blaze.position);
      const t = ticker(s.bot);
      await t.tick();
      await flush();
      const lines = [...s.lines];
      t.stop();
      assert.equal(lines.length, 1, `hit within 3 s: the turn as before (${lines.join(" | ")})`);
      assert.deepEqual(s.meals, []);
    }
    {
      const s = scene(9.6, 17, false);
      const blaze = s.add(35, "blaze", 8.5, 0.5);
      s.hear("entity.blaze.ambient", blaze.position);
      const t = ticker(s.bot);
      const reaction = await t.tick();
      await flush();
      const lines = [...s.lines];
      const meals = [...s.meals];
      t.stop();
      assert.deepEqual(lines, [], "hurt with the bar at 17: no turn");
      // 21b (healFirst.ts healStart) holds no program that only waits (mc.wait, as z27c's): the body's meal next in the tick's order.
      assert.equal(reaction, null, `no reaction (${reaction})`);
      assert.equal(meals[0], "start", `the body's meal (${meals.join(", ")})`);
    }
  });
});

test("27d at the tick: alight again at 6.7 with a mob's hit 0.1 s before (z27c's 241.8529): the line turns, the fix gives the tick to eat_burning (5x)", async () => {
  for (const on of [false, true]) {
    const s = scene(6.7, 17, true);
    const blaze = s.add(36, "blaze", 8.5, 0.5);
    s.hitBy(stranger);
    s.hear("entity.blaze.ambient", blaze.position);
    const t = ticker(s.bot);
    const reaction = await withKnob(on, () => t.tick());
    await flush();
    const lines = [...s.lines];
    t.stop();
    assert.deepEqual(s.meals, [], "the body's meal held by the hit (6a) either way");
    if (on) {
      assert.equal(reaction, "eat_burning", `the fix: eat_burning (${reaction}; ${lines.join(" | ")})`);
      assert.deepEqual(lines, [], "no turn");
    } else {
      assert.equal(reaction, null, `the line: no reaction at that tick (${reaction})`);
      assert.equal(lines.length, 1, `the line: the turn (${lines.join(" | ")})`);
    }
  }
});

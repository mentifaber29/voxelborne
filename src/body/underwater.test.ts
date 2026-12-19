// Air under water (4o, part B): the reflex's trigger and way, the door's spot, the observation's
// line. Without doors everything is as before 4o.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import type { ActionContext } from "./context";
import { EventEmitter } from "node:events";
import { airRunningOut, airStopsLine, breatheUnderWater, doorFacings, doorSpot, ownAirOnly, secondsToAir, waterAbove } from "./underwater";

type World = Map<string, string>;
const key = (p: Vec3): string => `${p.x},${p.y},${p.z}`;
const block = (name: string): Block => ({ name, boundingBox: name === "water" || name === "air" ? "empty" : "block", getProperties: () => ({}) }) as unknown as Block;

/** Water from y 1 to `top`, stone at y 0 and below, air above; `extra` sets single cells. */
function sea(top: number, extra: Record<string, string> = {}): (p: Vec3) => Block | null {
  return (p: Vec3) => {
    const named = extra[key(p)];
    if (named) return block(named);
    if (p.y <= 0) return block("stone");
    return block(p.y <= top ? "water" : "air");
  };
}

function botAt(feet: Vec3, oxygen: number, blockAt: (p: Vec3) => Block | null, items: Array<{ name: string; count: number }> = []): Bot {
  const untouched = (): never => {
    throw new Error("touched the bot");
  };
  return {
    oxygenLevel: oxygen,
    entity: { position: feet, velocity: new Vec3(0, 0, 0) },
    inventory: { items: () => items },
    blockAt,
    equip: untouched,
    placeBlock: untouched,
    dig: untouched,
    lookAt: untouched,
    setControlState: untouched,
    clearControlStates: untouched,
    pathfinder: { setGoal: untouched }
  } as unknown as Bot;
}

test("without doors the air reflex fires and acts as before 4o: at 6 of 20 or less, whatever the depth, and swimUp alone", async () => {
  for (const depth of [2, 10, 30]) {
    const blockAt = sea(depth);
    for (let oxygen = 0; oxygen <= 20; oxygen++) {
      const bot = botAt(new Vec3(0.5, 1, 0.5), oxygen, blockAt);
      assert.equal(airRunningOut(bot, 6), oxygen <= 6, `depth ${depth}, air ${oxygen}`);
    }
    const bot = botAt(new Vec3(0.5, 1, 0.5), 5, blockAt);
    let swum = 0;
    const out = await breatheUnderWater({ bot, signal: new AbortController().signal } as unknown as ActionContext, async () => {
      swum++;
      return "swam up to air";
    });
    assert.equal(out, "swam up to air");
    assert.equal(swum, 1);
  }
});

test("with a door carried: two points earlier when the surface is out of reach, and not when it is near", () => {
  const doors = [{ name: "oak_door", count: 1 }];
  // 29 cells of water over the eyes: 8 s up at 3.5 b/s, 6 s of air at 8 points.
  assert.equal(airRunningOut(botAt(new Vec3(0.5, 1, 0.5), 8, sea(30), doors), 6), true);
  assert.equal(airRunningOut(botAt(new Vec3(0.5, 1, 0.5), 9, sea(30), doors), 6), false);
  // Two cells over the eyes: the surface is the way.
  assert.equal(airRunningOut(botAt(new Vec3(0.5, 1, 0.5), 8, sea(4), doors), 6), false);
  // Under a ceiling: no way straight up.
  assert.equal(airRunningOut(botAt(new Vec3(0.5, 1, 0.5), 8, sea(30, { "0,10,0": "stone" }), doors), 6), true);
});

test("the water over the eyes: open to the air, or ended by a ceiling; the seconds to air", () => {
  assert.deepEqual(waterAbove(sea(30), { x: 0.5, y: 2.62, z: 0.5 }), { cells: 29, open: true });
  assert.deepEqual(waterAbove(sea(30, { "0,10,0": "stone" }), { x: 0.5, y: 2.62, z: 0.5 }), { cells: 8, open: false });
  const up = secondsToAir(botAt(new Vec3(0.5, 1, 0.5), 20, sea(30)));
  assert.ok(up !== null && up > 7.5 && up < 9, String(up));
  assert.equal(secondsToAir(botAt(new Vec3(0.5, 1, 0.5), 20, sea(30, { "0,10,0": "stone" }))), null);
});

test("the door's spot: the bot's own cell on the floor, the floor under it within 2.5, a ledge beside it, or none in open water", () => {
  // On the floor.
  assert.deepEqual(doorSpot(sea(30), { x: 0.5, y: 1, z: 0.5 }), { cell: new Vec3(0, 1, 0), own: true });
  // Floating 2 above it: still its own column, after a swim down.
  assert.deepEqual(doorSpot(sea(30), { x: 0.5, y: 3, z: 0.5 }), { cell: new Vec3(0, 1, 0), own: true });
  // 10 above the floor, a ledge beside at 9: the cell on it.
  const ledge = doorSpot(sea(30, { "1,9,0": "stone" }), { x: 0.5, y: 10, z: 0.5 });
  assert.deepEqual(ledge, { cell: new Vec3(1, 10, 0), own: false });
  // Mid-water, nothing near.
  assert.equal(doorSpot(sea(30), { x: 0.5, y: 15, z: 0.5 }), null);
});

test("the observation's line: none without doors, the breaths with them", () => {
  assert.equal(airStopsLine({ cobblestone: 64, iron_pickaxe: 1 }), "");
  const line = airStopsLine({ oak_door: 2, iron_door: 1 });
  assert.match(line, /^Air under water: 3 doors carried\./);
  assert.match(line, /even one gives a breath at every stop/);
});

test("the air is the bot's own: another entity's air_supply (a fish's 6000) does not change it", () => {
  const bot = new EventEmitter() as unknown as Bot & { _client: EventEmitter; oxygenLevel: number };
  (bot as unknown as { _client: EventEmitter })._client = new EventEmitter();
  (bot as unknown as { entity: unknown }).entity = { id: 7 };
  (bot as unknown as { registry: unknown }).registry = { entitiesByName: { player: { metadataKeys: ["shared_flags", "air_supply"] } } };
  bot.oxygenLevel = 20;
  ownAirOnly(bot);
  bot._client.emit("entity_metadata", { entityId: 7, metadata: [{ key: 1, value: 150 }] });
  assert.equal(bot.oxygenLevel, 10);
  // Mineflayer's own handler writes any entity's air: ignored; a fish's packet: not the bot's.
  bot.oxygenLevel = 400;
  bot._client.emit("entity_metadata", { entityId: 12, metadata: [{ key: 1, value: 6000 }] });
  assert.equal(bot.oxygenLevel, 10);
  bot.emit("respawn");
  assert.equal(bot.oxygenLevel, 20);
});

test("a door's facing: its panel on the edge furthest from the bot's box", () => {
  // The bot west of the middle: facing west, the panel on the east edge, 0.31 clear.
  const west = doorFacings(0.3, 0.5);
  assert.equal(west[0].yaw, Math.PI / 2);
  assert.ok(Math.abs(west[0].clearance - (1 - 3 / 16 - 0.6)) < 1e-9);
  // In the middle: two clearances of 0.0125 each way; none of the four cuts into the box.
  assert.ok(doorFacings(0.5, 0.5).every((f) => f.clearance > 0));
  // Off to the north-east corner: the panel south or west.
  assert.ok([0, -Math.PI / 2].includes(doorFacings(0.75, 0.25)[0].yaw));
});

test("a door refused at 2 of 20, 30 under open water: one try, no second, and up at once (no second lost)", async () => {
  // The bot on the floor 30 down in its cell's middle, holding a door, the air at 2: the surface 8 s
  // away, the air 1.5 s. The server refuses the door (a far ocean run's sea bed, 4o.md D).
  const blockAt = sea(30);
  const door = { name: "oak_door", count: 1 };
  let places = 0;
  let swum = 0;
  const bot = {
    oxygenLevel: 2,
    entity: { position: new Vec3(0.5, 1, 0.5), velocity: new Vec3(0, 0, 0), onGround: true },
    inventory: { items: () => [door], slots: [] },
    heldItem: door,
    blockAt,
    look: async () => undefined,
    lookAt: async () => undefined,
    waitForTicks: async () => undefined,
    setControlState: () => undefined,
    clearControlStates: () => undefined,
    pathfinder: { setGoal: () => undefined },
    _placeBlockWithOptions: async () => {
      places++;
      await new Promise((r) => setTimeout(r, 60));
      throw new Error("Server refused to place oak_door at (0, 1, 0): the block is still water");
    }
  } as unknown as Bot;
  const ctx = { bot, signal: new AbortController().signal, hand: { run: <T>(fn: () => Promise<T>) => fn() } } as unknown as ActionContext;
  const t0 = Date.now();
  const out = await breatheUnderWater(ctx, async () => {
    swum++;
    return "swam up to air";
  });
  const ms = Date.now() - t0;
  assert.equal(places, 1, "no second try with the air under 4");
  assert.equal(swum, 1);
  assert.match(out, /no door placed at \(0, 1, 0\).*refused.*; swam up to air/);
  assert.ok(ms < 400, `up after ${ms} ms`);
});

/** A bot on the floor 30 under open water, in its cell's middle, whose door goes in; `axe` carried or not. */
function doorBot(axe: boolean): { bot: Bot; world: Map<string, string>; digs: number } {
  const world = new Map<string, string>();
  const base = sea(30);
  const blockAt = (p: Vec3): Block | null => {
    const named = world.get(key(p));
    return named ? block(named) : base(p);
  };
  const items: Array<{ name: string; count: number; type: number }> = [{ name: "oak_door", count: 1, type: 1 }];
  if (axe) items.push({ name: "iron_axe", count: 1, type: 2 });
  const state = { digs: 0 };
  let held: { name: string } = items[0];
  const bot = {
    oxygenLevel: 8,
    entity: { position: new Vec3(0.5, 1, 0.5), velocity: new Vec3(0, 0, 0), onGround: true, effects: {} },
    inventory: {
      items: () => items.filter((i) => i.count > 0),
      get slots() {
        return [null, null, null, null, null, ...items.filter((i) => i.count > 0)];
      }
    },
    get heldItem() {
      return held;
    },
    blockAt,
    look: async () => undefined,
    lookAt: async () => undefined,
    waitForTicks: async () => undefined,
    setControlState: () => undefined,
    clearControlStates: () => undefined,
    pathfinder: { setGoal: () => undefined },
    equip: async (item: { name: string }) => {
      held = item;
    },
    _placeBlockWithOptions: async () => {
      world.set("0,1,0", "oak_door");
      world.set("0,2,0", "oak_door");
      items[0].count--;
    },
    dig: async () => {
      state.digs++;
      world.delete("0,1,0");
      world.delete("0,2,0");
      items[0].count++;
    },
    stopDigging: () => undefined
  } as unknown as Bot;
  return { bot, world, get digs() {
    return state.digs;
  } } as { bot: Bot; world: Map<string, string>; digs: number };
}

test("a door's breath cut short from outside: dug again at once with an axe; without one remembered, and breathed in again by the next breath", async () => {
  const { airFromDoor, leftDoorsOf } = await import("./underwater");
  // With an axe: the stop comes while the air comes back; the door is dug at once, then the stop goes on.
  const a = doorBot(true);
  const stop = new AbortController();
  const hand = { run: <T>(fn: () => Promise<T>) => fn(), locked: false };
  // 14y: the stop at 400 ms (120 before): the door now goes in after the box has rested two ticks on its cell
  // (doorFloorKnobs.still, 100 ms and more), and the stop is to come while the air comes back in it.
  setTimeout(() => stop.abort("reflex defend"), 400);
  await assert.rejects(airFromDoor({ bot: a.bot, signal: stop.signal, hand } as unknown as ActionContext));
  assert.equal(a.digs, 1, "dug again at once");
  assert.equal(a.world.get("0,1,0"), undefined);
  assert.deepEqual(leftDoorsOf(a.bot), []);
  // Without an axe: left standing, remembered; the next breath by it uses it and digs it.
  const b = doorBot(false);
  const stop2 = new AbortController();
  setTimeout(() => stop2.abort("the program's time limit"), 400);
  await assert.rejects(airFromDoor({ bot: b.bot, signal: stop2.signal, hand } as unknown as ActionContext));
  assert.equal(b.digs, 0);
  assert.equal(b.world.get("0,1,0"), "oak_door");
  assert.equal(leftDoorsOf(b.bot).length, 1);
  (b.bot as unknown as { oxygenLevel: number }).oxygenLevel = 20;
  const again = await airFromDoor({ bot: b.bot, signal: new AbortController().signal, hand } as unknown as ActionContext);
  assert.match(again.text, /air from the door left at \(0, 1, 0\).*dug again and carried on/);
  assert.equal(b.digs, 1);
  assert.deepEqual(leftDoorsOf(b.bot), []);
});

test("fallingWaterAbove (5s): water of level 8 or more in the column over the eyes; a still pool is not", async () => {
  const { fallingWaterAbove } = await import("./underwater");
  const cell = (name: string, level?: number) => ({ name, boundingBox: name === "stone" ? "block" : "empty", getProperties: () => (level === undefined ? {} : { level }) });
  const fall = (p: { y: number }) => (p.y <= 70 ? cell("water", 8) : cell("air"));
  const pool = (p: { y: number }) => (p.y <= 70 ? cell("water", 0) : cell("air"));
  const eye = { x: 0.5, y: 65.6, z: 0.5 };
  assert.equal(fallingWaterAbove(fall as never, eye), true);
  assert.equal(fallingWaterAbove(pool as never, eye), false);
  assert.equal(fallingWaterAbove((() => cell("air")) as never, eye), false, "the eyes out of the water");
});

// Round 11o (z11b-s4, the line 6decd04, server 4, 125.4 min, drowned): goTo's boat across a flooded dripstone cave ended in
// a dead end with no land beside; the server set the bot on the boat's top under the cave's roof, free_head cut the program
// for the head in the stone there, and rowTo's cut take-back left the bot held on the boat's top with its physics off for
// 38 min. The decisions: the hold a boat call owns while it runs and no longer (boatDrop.ts holdingBoat, strandedOnBoat),
// the hold's end with the boat gone (offBoatTop), the water pour into the bot's own head (waterPour.ts), and the place
// (the fixture 11o-z11b-s4-drip, before the walk: testing/drip11o.ts).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { holdingBoat, offBoatTop, releaseFromBoat, stateOf, strandedOnBoat } from "./boatDrop";
import { boatRoute, floatsAt, landingBeside } from "./boatWater";
import { Mutex, type ActionContext } from "./context";
import { Reflexes, type ReflexHost } from "./reflexes";
import { beforeTheWalk } from "./testing/drip11o";
import { readSite, siteLookup } from "./testing/siteFixture";
import { pourDrownsWhy, waterReachesEyes, type PourAtHead } from "./waterPour";

function fakeBot(): Bot {
  return { entities: {}, physicsEnabled: true, entity: { position: new Vec3(15862.3, 63.0625, -1211.3) } } as unknown as Bot;
}

/** As getOut and getOutOnWater leave it on a boat's top. */
function heldOnTop(bot: Bot, boatId: number): void {
  const st = stateOf(bot);
  bot.physicsEnabled = false;
  st.onBoat = true;
  st.boatId = boatId;
}

const boatEntity = (id: number): unknown => ({ id, name: "oak_boat", position: new Vec3(15862.3, 62.5, -1211.3) });

test("11o strandedOnBoat: a hold on a boat's top is the boat call's while it runs, no one's after", async () => {
  const bot = fakeBot();
  assert.equal(strandedOnBoat(bot), null, "no hold, nothing stranded");
  (bot.entities as Record<number, unknown>)[7] = boatEntity(7);
  await holdingBoat(bot, async () => {
    heldOnTop(bot, 7);
    assert.equal(strandedOnBoat(bot), null, "rowTo under way: its own hold (it breaks the boat itself)");
  });
  assert.equal(strandedOnBoat(bot)?.boat?.id, 7, "rowTo ended with the hold on: stranded, the boat under the feet");
  // A boat call cut by a throw counts down all the same.
  await assert.rejects(holdingBoat(bot, async () => {
    throw new Error("aborted");
  }));
  assert.equal(stateOf(bot).holders, 0);
  assert.equal(strandedOnBoat(bot)?.boat?.id, 7);
  // The boat gone (z11b-s4: the model's mc.attack broke it at 5650 s; the hold stayed on 30 min more).
  delete (bot.entities as Record<number, unknown>)[7];
  assert.deepEqual(strandedOnBoat(bot), { boat: null });
  releaseFromBoat(bot);
  assert.equal(strandedOnBoat(bot), null);
  assert.equal(bot.physicsEnabled, true);
  assert.equal(stateOf(bot).boatId, null);
});

test("11o strandedOnBoat: a hold set inside a boat call nested in another (the flight's rowTo in a reaction) is owned until the outer one ends", async () => {
  const bot = fakeBot();
  (bot.entities as Record<number, unknown>)[3] = boatEntity(3);
  await holdingBoat(bot, async () => {
    await holdingBoat(bot, async () => heldOnTop(bot, 3));
    assert.equal(strandedOnBoat(bot), null);
  });
  assert.ok(strandedOnBoat(bot));
});

test("11o offBoatTop: the boat gone, the physics on at once", async () => {
  const bot = fakeBot();
  heldOnTop(bot, 9);
  const ctx = { bot, signal: new AbortController().signal } as unknown as ActionContext;
  const text = await offBoatTop(ctx);
  assert.match(text, /boat gone: physics on again/);
  assert.equal(bot.physicsEnabled, true);
  assert.equal(stateOf(bot).onBoat, false);
  assert.equal(await offBoatTop(ctx), "not held on a boat's top");
});

// ---- the water into the head (waterPour.ts) ------------------------------------------------------------------------------

const EYES = { x: 15862, y: 64, z: -1212 };
const allOpen = (): boolean => true;
const pour = (over: Partial<PourAtHead>): PourAtHead => ({ target: { x: 15862, y: 64, z: -1213 }, eyes: EYES, eyesInWater: false, airOverEyes: true, bodyMoves: true, open: allOpen, ...over });

test("11o waterReachesEyes: into the eyes' cell, over it, beside it, diagonally with a way between; not further or lower", () => {
  const at = (dx: number, dy: number, dz: number): { x: number; y: number; z: number } => ({ x: EYES.x + dx, y: EYES.y + dy, z: EYES.z + dz });
  assert.equal(waterReachesEyes(at(0, 0, 0), EYES, allOpen), true);
  assert.equal(waterReachesEyes(at(0, 1, 0), EYES, allOpen), true, "straight over: it falls in");
  assert.equal(waterReachesEyes(at(0, -1, 0), EYES, allOpen), false, "under the eyes: the feet's cell");
  assert.equal(waterReachesEyes(at(0, 0, -1), EYES, allOpen), true, "z11b-s4's pour, beside the eyes");
  assert.equal(waterReachesEyes(at(1, 0, 0), EYES, allOpen), true);
  assert.equal(waterReachesEyes(at(1, 0, 1), EYES, allOpen), true, "diagonal, open between");
  assert.equal(waterReachesEyes(at(1, 0, 1), EYES, () => false), false, "diagonal, walled between");
  assert.equal(waterReachesEyes(at(2, 0, 0), EYES, allOpen), false);
  assert.equal(waterReachesEyes(at(1, 1, 0), EYES, allOpen), false, "beside, a level up: not read (narrow)");
  assert.equal(waterReachesEyes(at(1, -1, 0), EYES, allOpen), false);
});

test("11o pourDrownsWhy: z11b-s4's last pour is refused; water by the head with a way up into air is not", () => {
  // 7498 s: into (15862, 64, -1213) beside the eyes, the cell over them air (the model had dug it), the body held.
  const why = pourDrownsWhy(pour({ bodyMoves: false }));
  assert.ok(why);
  assert.match(why!, /\(15862, 64, -1213\).*\(15862, 64, -1212\).*cannot move/);
  // The body free and air over the eyes: a player's own business (it swims up or steps out).
  assert.equal(pourDrownsWhy(pour({})), null);
  // No air over the eyes (a roof over the head): refused.
  assert.match(pourDrownsWhy(pour({ airOverEyes: false }))!, /no air over it at \(15862, 65, -1212\)/);
  // The eyes under water already: the pour floods nothing new.
  assert.equal(pourDrownsWhy(pour({ eyesInWater: true, airOverEyes: false, bodyMoves: false })), null);
  // Not reaching the eyes: let it pour.
  assert.equal(pourDrownsWhy(pour({ target: { x: 15864, y: 64, z: -1212 }, airOverEyes: false })), null);
  assert.equal(pourDrownsWhy(pour({ target: { x: 15862, y: 63, z: -1213 }, airOverEyes: false })), null, "beside the feet, not the eyes");
});

// ---- the place --------------------------------------------------------------------------------------------------------------

test("11o the place (fixture 11o-z11b-s4-drip, before the walk): the boat's way ends where no land is beside, under stone at the head on its top", () => {
  const at = siteLookup(beforeTheWalk(readSite("11o-z11b-s4-drip"))) as unknown as (p: Vec3) => Block | null;
  const target = { x: 15887, z: -1209 };
  // From where the boat was set (5223.9 s: (15851.4, 63, -1208.5)) toward the walk's goal: the water ends 23.5 short of it.
  const route = boatRoute(at, { x: 15851.4, z: -1208.5 }, target, 62, 2);
  assert.ok(route && !route.reached && route.left > 20, `the way: ${JSON.stringify(route && { reached: route.reached, left: route.left })}`);
  const end = route!.cells[route!.cells.length - 1];
  assert.equal(landingBeside(at, end, 62, target), null, "no land beside the way's end: out onto the boat's top");
  // Where the ride came to rest (5226.2 s and the line's drill): the boat at (15862.3, 62.5, -1211.3), afloat.
  assert.ok(floatsAt(at, 15862, -1212, 62));
  // The rider set on its top (62.5 + 0.5625): the eyes 1.62 over that, in the cave roof's stone.
  const eyes = new Vec3(15862.3, 62.5 + 0.5625 + 1.62, -1211.3).floored();
  assert.deepEqual([eyes.x, eyes.y, eyes.z], [15862, 64, -1212]);
  assert.equal(at(eyes)?.name, "stone");
  // As the run left it (the dump): that stone dug (free_head), the roof over it dug (the model), the last pour's water in it.
  const after = siteLookup(readSite("11o-z11b-s4-drip")) as unknown as (p: Vec3) => Block | null;
  assert.equal(after(eyes)?.name, "water");
  assert.equal(after(eyes.offset(0, 1, 0))?.name, "air");
  assert.equal(after(new Vec3(15862, 64, -1213))?.name, "water", "the source poured beside the eyes");
});

// ---- the reflex (reflexes.ts boat_top) ---------------------------------------------------------------------------------------

const solid = (name: string): Block => ({ name, boundingBox: name === "air" ? "empty" : "block", shapes: name === "air" ? [] : [[0, 0, 0, 1, 1, 1]], getProperties: () => ({}), metadata: 0 }) as unknown as Block;

/** A bot standing in the open over stone (the floor at 62), physics on. */
function tickBot(): Bot {
  const emitter = new EventEmitter();
  const bot = Object.assign(emitter, {
    entity: { id: 1, name: "player", position: new Vec3(1.5, 63, 1.5), velocity: new Vec3(0, 0, 0), onGround: true, height: 1.8, width: 0.6, metadata: [], effects: {} },
    entities: {} as Record<number, Entity>,
    registry: { effectsByName: {}, entitiesByName: {}, blocksByName: {}, itemsByName: {} },
    pathfinder: { setGoal: () => undefined, setMovements: () => undefined, stop: () => undefined, isMoving: () => false, goal: null, movements: {} },
    world: { getBlockStateId: () => null, raycast: () => null },
    physicsEnabled: true,
    health: 20,
    food: 20,
    oxygenLevel: 20,
    game: { dimension: "overworld", minY: -64, height: 384 },
    heldItem: null,
    inventory: { items: () => [], slots: [] },
    blockAt: (p: Vec3) => solid(p.y <= 62 ? "stone" : "air"),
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
    context: (signal: AbortSignal): ActionContext => ({ bot, signal, hand: new Mutex(), activity }) as unknown as ActionContext,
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

type Internals = {
  tick(): Promise<void>;
  takeOver(name: string, why: string, timeoutMs: number, react: (ctx: ActionContext) => Promise<string | void>): Promise<void>;
  timer: NodeJS.Timeout | null;
  current: { name: string } | null;
  takeover: Promise<void> | null;
};

const holdsTillCut = (ctx: ActionContext): Promise<string> => new Promise((resolve) => ctx.signal.addEventListener("abort", () => resolve(`stopped: ${String(ctx.signal.reason)}`), { once: true }));
const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

test("11o boat_top: a hold no boat call owns is taken over at the tick (a reaction that moves the body is cut for it); one a call owns is not", async () => {
  const bot = tickBot();
  const interrupts: string[] = [];
  const reflexes = new Reflexes(hostFor(bot, interrupts));
  const r = reflexes as unknown as Internals;
  r.timer = setInterval(() => undefined, 60000);
  try {
    // Held by a boat call under way (rowTo's own take-back): nothing.
    const st = stateOf(bot);
    st.holders = 1;
    heldOnTop(bot, 11);
    await r.tick();
    assert.equal(interrupts.length, 0, interrupts.join(" | "));
    assert.equal(bot.physicsEnabled, false);
    // A reaction that needs the body (a fight) under way when the call that held it ends: cut for boat_top.
    void r.takeOver("defend", "attacked by zombie from 1.1 blocks", 25000, holdsTillCut);
    await pause(30);
    st.holders = 0;
    await r.tick();
    for (let i = 0; i < 100 && r.current?.name === "defend"; i++) await pause(10);
    assert.notEqual(r.current?.name, "defend", "the fight cut for the hold");
    // The next tick: boat_top (the boat gone here: the physics on at once).
    for (let i = 0; i < 50 && !interrupts.some((x) => x.startsWith("reflex boat_top")); i++) {
      if (!r.current) await r.tick();
      await pause(20);
    }
    assert.ok(interrupts.some((x) => /^reflex boat_top: held on a boat's top at \(1\.5, 63\.0, 1\.5\) with no boat call under way \(the physics off, the boat gone\)/.test(x)), interrupts.join(" | "));
    for (let i = 0; i < 100 && !bot.physicsEnabled; i++) await pause(10);
    assert.equal(bot.physicsEnabled, true);
    assert.equal(stateOf(bot).onBoat, false);
  } finally {
    reflexes.stop();
    await reflexes.settled();
  }
});

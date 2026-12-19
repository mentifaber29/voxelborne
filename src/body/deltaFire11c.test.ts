// Round 11c (docs/phases/11c.md): out of a fire never over lava. z10u-s7 (the line 2aefbe7, server 7, 118.8 min, "burned to a
// crisp while fighting Ghast"): in a basalt delta's lava lake (the fixture 11c-z10u-delta, read on server 7 after the run) a
// ghast's burst set the bot on a 2x1 island of magma and basalt, (2213..2214, 68, 1432), into a fire at (2214, 69, 1432).
// out_of_fire's nearest footing was the 1x1 basalt pillar (2213, 68, 1430) two north, across the lava cell (2213, 68, 1431)
// level with the floor: the walk crossed it, the body dipped in (alight 15 s) and stood on the pillar, lava on every side,
// until a fire there (2213, 69, 1430) sent out_of_fire back across the lava toward (2214, 69, 1432): dead. Now no way with
// lava on it (wayOutOfFire: magmaWayOff.ts lavaOnWay), and with footings only across lava, the fire punched out by hand;
// a lava touch cuts out_of_fire for escape_lava.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { Mutex, type ActionContext } from "./context";
import { standableOutOfFire, stepOutOfFire, wayOutOfFire, type FireLookup } from "./fireWayOut";
import { lavaOnWay } from "./magmaWayOff";
import { cliffEdgeStepCost } from "./nav";
import { Reflexes, type ReflexHost } from "./reflexes";
import { readSite, siteLookup } from "./testing/siteFixture";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromString(state: string, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */
const cache = new Map<string, Block>();
function make(state: string): Block {
  let b = cache.get(state);
  if (!b) {
    b = BlockFor.fromString(state.includes(":") ? state : `minecraft:${state}`, 0);
    cache.set(state, b);
  }
  return b;
}
const key = (p: { x: number; y: number; z: number }): string => `${p.x},${p.y},${p.z}`;

const DELTA = siteLookup(readSite("11c-z10u-delta"));
/** The fires the fixture holds (read after the death): the pillar's (the last burst's) and two 3 off. */
const READ_FIRES = ["2213,69,1430", "2216,69,1429", "2217,69,1432"];

/** z10u's delta with these fires (the fixture's own put out), basalt outside the box. */
function delta(fires: string[]): FireLookup {
  return (p) => {
    const k = key(p);
    if (fires.includes(k)) return make("fire");
    if (READ_FIRES.includes(k)) return make("air");
    return (DELTA(p) as unknown as Block | null) ?? make("basalt");
  };
}

/** escapeBurning's edge rule for the fire (reflexes.ts): beside a deadly drop or lava. */
function edgeOf(lookup: FireLookup): (cell: Vec3) => boolean {
  return (cell) => {
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const dy of [-1, 0]) if (lookup(cell.offset(dx, dy, dz))?.name === "lava") return true;
    return cliffEdgeStepCost("the_nether", lookup as never, cell) > 0;
  };
}

/** Where the burst set the bot (the trace's hot_floor at -19.49 s), in the fire at (2214, 69, 1432). */
const ISLAND = { x: 2213.8, y: 69, z: 1432.9 };
/** Where out_of_fire left it (the trace's 2213.59, 1430.73; it stood at 2213.5, 1430.5), and the fire there at -2.2 s. */
const PILLAR = { x: 2213.6, y: 69, z: 1430.6 };

test("11c: on z10u's delta both of the run's ways out of the fire cross lava level with the floor; now no way, every footing across lava", () => {
  // The first: from the island in the fire at (2214, 69, 1432); the pillar two north, the lava cell (2213, 68, 1431) between.
  const first = delta(["2214,69,1432"]);
  assert.equal(first(new Vec3(2213, 68, 1431))?.name, "lava", "the lava in the floor between");
  assert.equal(first(new Vec3(2213, 68, 1432))?.name, "magma_block");
  assert.equal(first(new Vec3(2214, 68, 1432))?.name, "basalt");
  assert.ok(standableOutOfFire(first, new Vec3(2213, 69, 1430)), "the pillar is a footing out of the fire");
  assert.ok(edgeOf(first)(new Vec3(2213, 69, 1430)), "with lava beside it (5x: taken with no other)");
  assert.deepEqual(lavaOnWay(first, ISLAND, new Vec3(2213, 69, 1430), 69)?.toArray(), [2213, 68, 1431], "the straight way to it crosses the lava cell");
  const toldFirst = { acrossLava: 0 };
  assert.equal(wayOutOfFire(first, ISLAND, edgeOf(first), 6, toldFirst), null, "no way out on foot");
  assert.ok(toldFirst.acrossLava >= 5, `footings about, each across lava: ${toldFirst.acrossLava}`);
  // The second: from the pillar in the fire at (2213, 69, 1430); the line's way back to the island's basalt crossed the lava
  // (the bot fell into (2214, 68, 1431)).
  const second = delta(["2213,69,1430"]);
  assert.ok(standableOutOfFire(second, new Vec3(2214, 69, 1432)));
  assert.ok(lavaOnWay(second, PILLAR, new Vec3(2214, 69, 1432), 69), "the way back crosses the lava");
  const toldSecond = { acrossLava: 0 };
  assert.equal(wayOutOfFire(second, PILLAR, edgeOf(second), 6, toldSecond), null);
  assert.ok(toldSecond.acrossLava >= 5, `footings about, each across lava: ${toldSecond.acrossLava}`);
});

/** A floor of basalt at y 63 (the feet at 64) from x -4 to 4, z -4 to 4, with `lava` cells set into it; fires at the feet's level. */
function built(lava: string[], fires: string[], holes: string[] = []): FireLookup {
  return (p) => {
    const k = key(p);
    if (p.y === 63 && lava.includes(k)) return make("lava");
    if (p.y === 63 && holes.includes(k)) return make("air");
    if (fires.includes(k)) return make("fire");
    if (p.y === 63 && Math.abs(p.x) <= 4 && Math.abs(p.z) <= 4) return make("basalt");
    if (p.y < 63) return make("basalt");
    return make("air");
  };
}

test("11c: a lava cell level with the floor between the fire and the only footings: no way; a footing on the near side: that one", () => {
  // The bot on a one-cell island (0, 63, 0): lava in the floor round it, the floor on beyond (ring 2 on).
  const ring: string[] = [];
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) if (dx !== 0 || dz !== 0) ring.push(`${dx},63,${dz}`);
  const here = { x: 0.5, y: 64, z: 0.5 };
  const island = built(ring, ["0,64,0"]);
  const told = { acrossLava: 0 };
  assert.equal(wayOutOfFire(island, here, edgeOf(island), 6, told), null);
  assert.ok(told.acrossLava > 0);
  // One cell of the ring filled: a way over it, and only over it (it has lava beside: the 5x rule takes it with no other).
  const bridged = built(ring.filter((k) => k !== "0,63,-1"), ["0,64,0"]);
  const way = wayOutOfFire(bridged, here, edgeOf(bridged));
  assert.deepEqual(way?.cell.toArray(), [0, 64, -1]);
});

test("11c: lava beside the way, the body's middle clear of the hole, is no bar; a way with its middle over the hole is", () => {
  // The fire at (0, 64, 0); lava in the floor at (1, 63, 1), beside the way north-south along x 0.5.
  const here = { x: 0.5, y: 64, z: 0.5 };
  const lookup = built(["1,63,1"], ["0,64,0"]);
  assert.equal(lavaOnWay(lookup, here, new Vec3(0, 64, 2), 64), null, "beside the way: the middle 0.5 off the hole");
  assert.ok(lavaOnWay(lookup, here, new Vec3(2, 64, 2), 64), "diagonally over it");
  const way = wayOutOfFire(lookup, here, () => false);
  assert.ok(way, "a way out");
  assert.equal(lavaOnWay(lookup, here, way!.cell, 64), null, `not over the lava: ${way!.cell}`);
  // A dry hole (air under, a floor 2 down) is no lava: the old rule's (the caller's edge), not this one.
  const dry = built([], ["0,64,0"], ["0,63,1"]);
  assert.equal(lavaOnWay(dry, here, new Vec3(0, 64, 2), 64), null);
});

/** A bot standing at `p` in the world `w` (blocks set by dig), its keys recorded. */
function fakeWalker(w: Map<string, string>, base: FireLookup, p: Vec3): { bot: Bot; keys: string[]; dug: string[] } {
  const keys: string[] = [];
  const dug: string[] = [];
  const lookup = (q: Vec3): Block | null => {
    const k = key(q.floored());
    return w.has(k) ? make(w.get(k)!) : (base(q.floored()) as Block | null);
  };
  const emitter = new EventEmitter();
  const bot = Object.assign(emitter, {
    entity: { id: 1, name: "player", position: p.clone(), velocity: new Vec3(0, 0, 0), onGround: true, height: 1.8, width: 0.6, yaw: 0, pitch: 0 },
    blockAt: (q: Vec3) => {
      const b = lookup(q);
      return b ? Object.assign(Object.create(b), { position: q.floored() }) : null;
    },
    lookAt: async () => undefined,
    dig: async (b: { position: Vec3 }) => {
      dug.push(key(b.position));
      w.set(key(b.position), "air");
    },
    setControlState: (k: string, on: boolean) => void (on && keys.push(k)),
    clearControlStates: () => undefined,
    pathfinder: { setGoal: () => undefined, stop: () => undefined, isMoving: () => false }
  });
  return { bot: bot as unknown as Bot, keys, dug };
}

test("11c: out_of_fire's walk hemmed in by lava: no key pressed, the fire the body is in punched out (the run's island)", async () => {
  const w = new Map<string, string>();
  const { bot, keys, dug } = fakeWalker(w, delta(["2214,69,1432"]), new Vec3(ISLAND.x, ISLAND.y, ISLAND.z));
  const ctx: ActionContext = { bot, signal: new AbortController().signal, hand: new Mutex(), activity: { fighting: false } } as unknown as ActionContext;
  const out = await stepOutOfFire(ctx, edgeOf((p) => bot.blockAt(p)));
  assert.deepEqual(dug, ["2214,69,1432"], "the fire punched out");
  assert.ok(!keys.includes("forward"), `no step: ${keys.join(",")}`);
  assert.match(out, /^out of the fire at \(2213\.80,69\.00,1432\.90\)/);
  assert.match(out, /no way out on foot clear of lava \(\d+ footings about, each across it\): the fire at \(2214, 69, 1432\) punched out/);
});

test("11c: hemmed in by lava with the body off the ground (the burst's landing, the first tick after a set-down): punched out all the same", async () => {
  const w = new Map<string, string>();
  const { bot, keys, dug } = fakeWalker(w, delta(["2213,69,1430"]), new Vec3(PILLAR.x, PILLAR.y + 0.1, PILLAR.z));
  (bot.entity as unknown as { onGround: boolean }).onGround = false;
  const ctx: ActionContext = { bot, signal: new AbortController().signal, hand: new Mutex(), activity: { fighting: false } } as unknown as ActionContext;
  const out = await stepOutOfFire(ctx, edgeOf((p) => bot.blockAt(p)));
  assert.deepEqual(dug, ["2213,69,1430"]);
  assert.ok(!keys.includes("forward"));
  assert.match(out, /^still in the air at .*: no way out on foot clear of lava .*; the fire at \(2213, 69, 1430\) punched out$/);
});

const block = (name: string): Block => ({ name, boundingBox: name === "air" || name === "lava" ? "empty" : "block", shapes: name === "air" || name === "lava" ? [] : [[0, 0, 0, 1, 1, 1]], getProperties: () => ({}), metadata: 0 }) as unknown as Block;

/** A bot in the Nether on basalt at y 63 (the floor at 62); `feet` is the block at its feet (lavaHandover10z.test's). */
function tickBot(feet: () => string): Bot {
  const emitter = new EventEmitter();
  const bot = Object.assign(emitter, {
    entity: { id: 1, name: "player", position: new Vec3(1.5, 63, 1.5), velocity: new Vec3(0, 0, 0), onGround: true, height: 1.8, width: 0.6, metadata: [], effects: {} },
    entities: {} as Record<number, Entity>,
    registry: { effectsByName: {}, entitiesByName: {}, blocksByName: {}, itemsByName: {} },
    pathfinder: { setGoal: () => undefined, setMovements: () => undefined, stop: () => undefined, isMoving: () => false, goal: null, movements: {} },
    world: { getBlockStateId: () => null, raycast: () => null },
    health: 16,
    food: 20,
    oxygenLevel: 20,
    game: { dimension: "the_nether", minY: 0, height: 256 },
    heldItem: null,
    inventory: { items: () => [], slots: [] },
    blockAt: (p: Vec3) => block(p.y <= 62 ? "basalt" : p.y === 63 && Math.floor(p.x) === 1 && Math.floor(p.z) === 1 ? feet() : "air"),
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

type Internals = {
  tick(): Promise<void>;
  takeOver(name: string, why: string, timeoutMs: number, react: (ctx: ActionContext) => Promise<string | void>): Promise<void>;
  timer: NodeJS.Timeout | null;
  current: { name: string } | null;
};

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const holds = (ctx: ActionContext): Promise<string> => new Promise((resolve) => ctx.signal.addEventListener("abort", () => resolve(`stopped: ${String(ctx.signal.reason)}`), { once: true }));

test("11c: the lava cuts out_of_fire (z10u-s7: 1.1 s in the lava under its walk), escape_lava next; a fire alone does not", async () => {
  let feet = "fire";
  const bot = tickBot(() => feet);
  const interrupts: string[] = [];
  const reflexes = new Reflexes(hostFor(bot, interrupts));
  const r = reflexes as unknown as Internals;
  r.timer = setInterval(() => undefined, 60000);
  try {
    void r.takeOver("out_of_fire", "standing in fire", 6000, holds);
    await sleep(50);
    assert.equal(r.current?.name, "out_of_fire");
    await r.tick();
    assert.equal(r.current?.name, "out_of_fire", "standing in fire: its own reaction goes on");
    feet = "lava";
    await r.tick();
    for (let i = 0; i < 40 && !interrupts.includes("reflex escape_lava: in lava"); i++) await sleep(5);
    assert.deepEqual(interrupts, ["reflex out_of_fire: standing in fire", "reflex escape_lava: in lava"]);
  } finally {
    feet = "air";
    reflexes.stop();
    await reflexes.settled();
  }
});

// Round 10z (docs/phases/10z.md), the hand-over to escape_lava (z10q-s8 at 115.17 min): the defend reaction ended "stopped:
// in lava" (a zombie's blow had pushed the bot off its ledge into the lava sea) and the model's next program, queued during
// the fight, started 4 ms later; escape_lava began 3.3 s on (it waited for that program to let go), at health 2. Now a
// reaction cut "in lava" hands straight to escape_lava (the tick at once), and no program starts while the bot is in the
// lava with the reflexes on (Reflexes.settled waits for escape_lava: lavaNext).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { Mutex, type ActionContext } from "./context";
import { Reflexes, type ReflexHost } from "./reflexes";

const block = (name: string): Block => ({ name, boundingBox: name === "air" || name === "lava" ? "empty" : "block", shapes: name === "air" || name === "lava" ? [] : [[0, 0, 0, 1, 1, 1]], getProperties: () => ({}), metadata: 0 }) as unknown as Block;

/** A bot in the Nether on basalt at y 63 (the floor at 62); `feet` is the block at its feet. */
function fakeBot(feet: () => string): Bot {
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

function hostFor(bot: Bot, interrupts: string[], times: number[] = []): ReflexHost {
  const activity = { fighting: false };
  return {
    bot,
    context: (signal: AbortSignal): ActionContext => ({ bot, signal, hand: new Mutex(), activity }),
    interrupt: (reason: string) => {
      interrupts.push(reason);
      times.push(Date.now());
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

/** A reaction that holds until it is cut (as defend's fight). */
const holds = (ctx: ActionContext): Promise<string> => new Promise((resolve) => ctx.signal.addEventListener("abort", () => resolve(`stopped: ${String(ctx.signal.reason)}`), { once: true }));

test("10z: a reaction cut 'in lava' hands straight to escape_lava, and the program waiting meanwhile starts only after it (none in the lava)", async () => {
  let feet = "air";
  const bot = fakeBot(() => feet);
  const interrupts: string[] = [];
  const times: number[] = [];
  const reflexes = new Reflexes(hostFor(bot, interrupts, times));
  const r = reflexes as unknown as Internals;
  // The reflexes on, the ticks driven here (no interval of its own).
  r.timer = setInterval(() => undefined, 60000);
  try {
    void r.takeOver("defend", "attacked by zombie from 1.1 blocks", 25000, holds);
    await sleep(50);
    assert.equal(r.current?.name, "defend");
    // The model's next program waits for the reflexes (Body.runProgram -> settled).
    let settledAt = 0;
    const waiting = reflexes.settled().then(() => {
      settledAt = Date.now();
    });
    // The blow's push: the bot in the lava; the tick cuts the fight "in lava".
    feet = "lava";
    assert.equal(reflexes.lavaNext(), false, "a reaction under way: not yet");
    await r.tick();
    const cutAt = Date.now();
    // The hand-over: escape_lava began at once (no quarter second's tick, no program first).
    for (let i = 0; i < 40 && !interrupts.includes("reflex escape_lava: in lava"); i++) await sleep(5);
    // pub12: by the time escape_lava began (its interrupt), not by the time this loop comes back: the escape's first work
    // holds the thread, 170 ms and more on a slow machine, and the limit was then missed with the hand-over 20 ms after the cut.
    const began = times[interrupts.indexOf("reflex escape_lava: in lava")] ?? Number.NaN;
    assert.ok(began - cutAt < 150, `escape_lava ${began - cutAt} ms after the cut`);
    assert.deepEqual(interrupts, ["reflex defend: attacked by zombie from 1.1 blocks", "reflex escape_lava: in lava"]);
    assert.equal(settledAt, 0, "the program still waits while the bot is in the lava");
    // Out of the lava: the escape ends, the program goes on.
    feet = "air";
    await Promise.race([waiting, sleep(12000)]);
    assert.ok(settledAt > 0, "settled once out of the lava");
  } finally {
    reflexes.stop();
    await reflexes.settled();
  }
});

test("10z: lavaNext only with the reflexes on, alive, in the lava, nothing under way; settled does not wait without the reflexes", async () => {
  let feet = "lava";
  const bot = fakeBot(() => feet);
  const reflexes = new Reflexes(hostFor(bot, []));
  const r = reflexes as unknown as Internals;
  assert.equal(reflexes.lavaNext(), false, "the reflexes off");
  const t0 = Date.now();
  await reflexes.settled();
  assert.ok(Date.now() - t0 < 50, "no wait with the reflexes off (a test's bot, an agent without reflexes)");
  r.timer = setInterval(() => undefined, 60000);
  try {
    assert.equal(reflexes.lavaNext(), true);
    feet = "air";
    assert.equal(reflexes.lavaNext(), false, "out of the lava");
    feet = "lava";
    (bot as unknown as { health: number }).health = 0;
    assert.equal(reflexes.lavaNext(), false, "dead");
  } finally {
    reflexes.stop();
  }
});

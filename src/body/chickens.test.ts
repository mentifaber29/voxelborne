// 6f: the chicken watcher (when it hunts and when not), the program calls it may cut, the bot's own
// arrows in the ground (the only ones a player picks up) and the bow's items worth gathering.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { callsInFlight, noteProgram, programCode, trackCalls } from "./calls";
import { setEndRun } from "./bowLock";
import { CHICKEN_CUT_RANGE, CHICKEN_RANGE, CUTTABLE_CALLS, chickenMode, chickenWatch, chickensWanted, huntable, isChick, judgeChickens, type ChickenWatchState } from "./chickens";
import { ALWAYS_WORTH, BOW_ITEMS, gatherPlan, lootOnGround } from "./loot";
import { ARROW_GATHER_MS, inGround, ownArrowsInGround, shotBy, watchOwnArrows } from "./ownArrows";

/** The state of a calm moment between programs in the overworld with a chicken 10 blocks off in sight. */
function calm(over: Partial<ChickenWatchState> = {}): ChickenWatchState {
  return {
    mode: "on",
    dimension: "overworld",
    busy: false,
    calls: [],
    ownHunt: false,
    free: true,
    fighting: false,
    caged: false,
    wet: false,
    riding: false,
    room: true,
    now: 100_000,
    quietUntil: 0,
    cutQuietUntil: 0,
    chickens: [{ id: 7, distance: 10, dy: 0 }],
    unsafe: () => null,
    ...over
  };
}

test("between programs: a chicken in sight within range is hunted, every chicken named; none beyond the range", () => {
  const call = judgeChickens(calm({ chickens: [{ id: 7, distance: 10, dy: 0 }, { id: 8, distance: 14.2, dy: 1 }] }));
  assert.deepEqual(call, { why: "2 chickens in sight, the nearest 10 blocks away", cut: false });
  assert.equal(judgeChickens(calm({ chickens: [{ id: 7, distance: CHICKEN_RANGE + 1, dy: 0 }] })), null, "beyond the range");
  assert.equal(judgeChickens(calm({ chickens: [] })), null);
  assert.ok(CHICKEN_RANGE <= 32, "in the vanilla profile a chicken is drawn within 32 at most");
});

test("never in the Nether or the End, in a fight, the cage, under water, in a boat, with no room for the drops, right after a hunt, or switched off", () => {
  const no: Array<[string, Partial<ChickenWatchState>]> = [
    ["the Nether", { dimension: "the_nether" }],
    ["the End", { dimension: "the_end" }],
    ["a fight", { fighting: true }],
    ["the blaze cage", { caged: true }],
    ["under water", { wet: true }],
    ["in a boat", { riding: true }],
    ["no room", { room: false }],
    ["quiet after a hunt", { quietUntil: 100_001 }],
    ["off", { mode: "off" }]
  ];
  for (const [what, over] of no) assert.equal(judgeChickens(calm(over)), null, what);
});

test("nothing dangerous about: the gathering's safety rule decides, and it is asked only when a chicken is there to hunt", () => {
  let asked = 0;
  const unsafe = (): string => {
    asked++;
    return "zombie 6 blocks away";
  };
  assert.equal(judgeChickens(calm({ unsafe })), null);
  assert.equal(asked, 1);
  assert.equal(judgeChickens(calm({ unsafe, chickens: [] })), null);
  assert.equal(judgeChickens(calm({ unsafe, dimension: "the_nether" })), null);
  assert.equal(asked, 1, "not asked without a chicken, nor in the Nether");
});

test("into a program: only its walk or wait (goTo, collect, wait), the bot free, a chicken within the cut range; never a cast, the cage, a dig down, a craft or a fight", () => {
  const busy = (calls: string[], over: Partial<ChickenWatchState> = {}): ChickenWatchState => calm({ busy: true, calls, ...over });
  assert.deepEqual(judgeChickens(busy(["goTo"])), { why: "1 chicken in sight, the nearest 10 blocks away, cutting into the program's goTo", cut: true });
  assert.ok(judgeChickens(busy(["collect"]))?.cut);
  assert.ok(judgeChickens(busy(["wait"]))?.cut);
  for (const calls of [["castPortal"], ["blazeCage"], ["digDown"], ["mine"], ["craft"], ["smelt"], ["attack"], ["shoot"], ["bridge"], ["boatDown"], ["enterPortal"], ["pillar"], ["obsidian"], ["goTo", "castPortal"], []]) {
    assert.equal(judgeChickens(busy(calls)), null, calls.join(",") || "between two calls");
  }
  assert.equal(judgeChickens(busy(["goTo"], { free: false })), null, "digging, building, sneaking or the hand in use");
  assert.equal(judgeChickens(busy(["goTo"], { chickens: [{ id: 7, distance: CHICKEN_CUT_RANGE + 2, dy: 0 }] })), null, "beyond the cut range");
  assert.ok(judgeChickens(calm({ chickens: [{ id: 7, distance: CHICKEN_CUT_RANGE + 2, dy: 0 }] })), "the same chicken between programs");
  assert.equal(judgeChickens(busy(["goTo"], { chickens: [{ id: 7, distance: 8, dy: 6 }] })), null, "a chicken up a cliff: no cut");
  assert.ok(judgeChickens(calm({ chickens: [{ id: 7, distance: 8, dy: 6 }] })), "between programs the hunt plans the way");
  assert.equal(judgeChickens(busy(["goTo"], { cutQuietUntil: 100_001 })), null, "a cut again too soon");
  assert.ok(judgeChickens(calm({ cutQuietUntil: 100_001 })), "between programs it hunts on");
  assert.equal(judgeChickens(busy(["goTo"], { mode: "between" })), null, "the between mode never cuts");
  assert.equal(judgeChickens(busy(["goTo"], { ownHunt: true })), null, "a program that hunts chickens itself is not cut for them");
  assert.ok(judgeChickens(calm({ mode: "between" })));
  assert.deepEqual([...CUTTABLE_CALLS].sort(), ["collect", "goTo", "wait"]);
});

test("CHICKEN_WATCH sets the knob; on by default", () => {
  assert.equal(chickenMode({}), "on");
  assert.equal(chickenMode({ CHICKEN_WATCH: "between" }), "between");
  assert.equal(chickenMode({ CHICKEN_WATCH: " OFF " }), "off");
  assert.equal(chickenMode({ CHICKEN_WATCH: "nonsense" }), "on");
});

test("11l, the owner's word: the watcher is the End run's; off outside one whatever CHICKEN_WATCH says, the knob narrows it inside one", () => {
  assert.equal(chickenWatch(false, {}), "off", "not by default");
  assert.equal(chickenWatch(false, { CHICKEN_WATCH: "on" }), "off", "an explicit on forces nothing outside an End run");
  assert.equal(chickenWatch(false, { CHICKEN_WATCH: "between" }), "off");
  assert.equal(chickenWatch(true, {}), "on", "on in an End run");
  assert.equal(chickenWatch(true, { CHICKEN_WATCH: "between" }), "between");
  assert.equal(chickenWatch(true, { CHICKEN_WATCH: "off" }), "off", "off stays off");
});

test("11l: chickensWanted looks for chickens only while the bot is in an End run (bowLock.ts setEndRun), the knob aside", () => {
  const saved = process.env.CHICKEN_WATCH;
  const cases: Array<[knob: string | undefined, endRun: boolean, looks: boolean]> = [
    [undefined, false, false],
    ["on", false, false],
    ["between", false, false],
    [undefined, true, true],
    ["between", true, true],
    ["off", true, false]
  ];
  try {
    for (const [knob, endRun, looks] of cases) {
      if (knob === undefined) delete process.env.CHICKEN_WATCH;
      else process.env.CHICKEN_WATCH = knob;
      let looked = 0;
      const bot = Object.assign(new EventEmitter(), { entity: { id: 1, position: new Vec3(0, 64, 0), onGround: true }, game: { dimension: "minecraft:overworld" } });
      // Every look at the chickens about goes through bot.entities (huntable).
      Object.defineProperty(bot, "entities", { get: () => ((looked += 1), {}) });
      setEndRun(bot, endRun);
      assert.equal(chickensWanted(bot as unknown as Bot, { busy: false, fighting: false, hand: { locked: false } }), null);
      assert.equal(looked > 0, looks, `CHICKEN_WATCH=${knob ?? "(unset)"}, End run ${endRun}`);
    }
  } finally {
    if (saved === undefined) delete process.env.CHICKEN_WATCH;
    else process.env.CHICKEN_WATCH = saved;
  }
});

/** A bot in the overworld at the origin with entities. */
function fakeBot(): { bot: Bot; add: (e: Partial<Entity> & { id: number }) => Entity; client: EventEmitter } {
  const emitter = new EventEmitter();
  const client = new EventEmitter();
  const entities: Record<number, Entity> = {};
  const bot = Object.assign(emitter, {
    entity: { id: 1, position: new Vec3(0, 64, 0) },
    entities,
    game: { dimension: "minecraft:overworld" },
    registry: { entitiesByName: { arrow: { id: 6 } } },
    _client: client
  }) as unknown as Bot;
  const add = (e: Partial<Entity> & { id: number }): Entity => {
    const entity = { metadata: [], velocity: new Vec3(0, 0, 0), ...e } as Entity;
    entities[entity.id] = entity;
    emitter.emit("entitySpawn", entity);
    return entity;
  };
  return { bot, add, client };
}

test("which chickens: grown ones (a chick drops nothing), alive, in sight, within the range, nearest first", () => {
  const { bot, add } = fakeBot();
  add({ id: 10, name: "chicken", position: new Vec3(12, 64, 0) });
  add({ id: 11, name: "chicken", position: new Vec3(5, 64, 0) });
  const chick = add({ id: 12, name: "chicken", position: new Vec3(3, 64, 0), metadata: Object.assign([], { 16: true }) as unknown as Entity["metadata"] });
  add({ id: 13, name: "chicken", position: new Vec3(0, 64, 31) });
  add({ id: 14, name: "chicken", position: new Vec3(-6, 64, 0), health: 0 });
  add({ id: 15, name: "chicken", position: new Vec3(0, 64, -8) });
  add({ id: 16, name: "cow", position: new Vec3(2, 64, 0) });
  assert.ok(isChick(chick));
  const hidden = new Set([15]);
  const found = huntable(bot, CHICKEN_RANGE, Date.now(), (_b, e) => !hidden.has(e.id));
  assert.deepEqual(found.map((c) => c.id), [11, 10], "not the chick, the one 31 off, the dead one, the one behind a wall, the cow");
  assert.deepEqual(found.map((c) => [c.distance, c.dy]), [[5, 0], [12, 0]]);
});

test("the program running: its code noted at the start and gone at the end", () => {
  const { bot } = fakeBot();
  assert.equal(programCode(bot), null);
  noteProgram(bot, 'await mc.attack({ name: "chicken" })');
  assert.match(programCode(bot) ?? "", /chicken/);
  noteProgram(bot, null);
  assert.equal(programCode(bot), null);
});

test("the program calls in flight: counted while their promise is pending, not the ones that return at once", async () => {
  const { bot } = fakeBot();
  let release: () => void = () => undefined;
  const api = trackCalls(bot, {
    goTo: () => new Promise<void>((resolve) => (release = resolve)),
    craft: () => Promise.reject(new Error("no table")),
    observe: () => ({ x: 1 })
  });
  assert.deepEqual(api.observe(), { x: 1 });
  assert.deepEqual(callsInFlight(bot), []);
  const walking = api.goTo();
  assert.deepEqual(callsInFlight(bot), ["goTo"]);
  await assert.rejects(api.craft(), /no table/);
  assert.deepEqual(callsInFlight(bot), ["goTo"], "a failed call no longer in flight");
  release();
  await walking;
  assert.deepEqual(callsInFlight(bot), []);
});

test("the bot's own arrows in the ground are worth a walk, a skeleton's not (vanilla: only a player's arrow can be picked up); none in the End", () => {
  const { bot, add, client } = fakeBot();
  watchOwnArrows(bot);
  assert.ok(shotBy({ objectData: 1 }, 1) && !shotBy({ objectData: 0 }, 1) && !shotBy({ objectData: 1 }, undefined));
  // Its own arrow, and a skeleton's (owner 50), both spawned, then lying in the ground.
  client.emit("spawn_entity", { entityId: 20, type: 6, objectData: 1 });
  client.emit("spawn_entity", { entityId: 21, type: 6, objectData: 50 });
  client.emit("spawn_entity", { entityId: 22, type: 6, objectData: 1 });
  const grounded = Object.assign([], { 10: true }) as unknown as Entity["metadata"];
  add({ id: 20, name: "arrow", position: new Vec3(4, 64, 0), metadata: grounded });
  add({ id: 21, name: "arrow", position: new Vec3(3, 64, 0), metadata: grounded });
  // Still in flight: not yet.
  add({ id: 22, name: "arrow", position: new Vec3(2, 66, 0), velocity: new Vec3(0, 0, 1), metadata: Object.assign([], { 10: false }) as unknown as Entity["metadata"] });
  assert.ok(inGround(bot.entities[20]) && !inGround(bot.entities[22]));
  const now = Date.now();
  assert.deepEqual(ownArrowsInGround(bot, now).map((a) => a.id), [20]);
  const loot = lootOnGround(bot, now).filter((l) => l.name === "arrow");
  assert.deepEqual(loot.map((l) => l.id), [20]);
  assert.deepEqual(gatherPlan(loot, bot.entity.position, now).map((l) => l.id), [20]);
  assert.deepEqual(ownArrowsInGround(bot, now + ARROW_GATHER_MS).map((a) => a.id), [], "a minute in the ground and it is gone: not walked to near the end");
  (bot.game as { dimension: string }).dimension = "minecraft:the_end";
  assert.equal(lootOnGround(bot, now).filter((l) => l.name === "arrow").length, 0, "not in the End: the walks there are the dragon fight's");
});

test("the bow's items are always worth gathering: a skeleton's arrows, bones and bow, a spider's string, a chicken's feathers and meat, flint", () => {
  for (const name of ["arrow", "bow", "bone", "string", "feather", "chicken", "cooked_chicken", "flint"]) assert.ok(ALWAYS_WORTH.has(name), name);
  assert.ok(BOW_ITEMS.every((n) => ALWAYS_WORTH.has(n)));
  assert.ok(!ALWAYS_WORTH.has("spider_eye") && !ALWAYS_WORTH.has("rotten_flesh") && !ALWAYS_WORTH.has("egg"));
});

test("6t: the watcher's safety is the gathering's by gear (gearDanger.ts), not the cleanup's 64 for a shooter in sight", async () => {
  const { gatherDanger } = await import("./gearDanger");
  const { unsafeReason } = await import("./tidy");
  const calm = { health: 20, burning: false, msSinceHurt: Infinity, projectile: null };
  const skeleton = (distance: number, seesBot: boolean) => ({ ...calm, hostiles: [{ name: "skeleton", distance, seesBot }] });
  // 6n's runs: "skeleton in sight 36 blocks away" stopped the hunts; a skeleton shoots at 16.
  assert.match(unsafeReason(skeleton(36, true)) ?? "", /skeleton in sight 36/, "the cleanup's rule (before 6t)");
  assert.equal(gatherDanger(skeleton(36, true), false), null, "bare: in sight beyond its 16 and 8");
  assert.match(gatherDanger(skeleton(22, true), false) ?? "", /skeleton 22 blocks away/, "bare: within 24, seen or not");
  assert.match(gatherDanger(skeleton(23, false), false) ?? "", /skeleton 23 blocks away/, "bare: within 24 unseen");
  assert.equal(gatherDanger(skeleton(26, false), false), null, "bare: beyond 24 unseen");
  assert.equal(gatherDanger(skeleton(12, true), true), null, "armoured: a shooter beyond 6 holds nothing");
  assert.match(gatherDanger(skeleton(5, true), true) ?? "", /skeleton 5 blocks away/, "armoured: within 6");
  // The wiring: the watcher's look, its hunt and the hunt's fights all ask the gear rule.
  const fs = await import("node:fs");
  const path = await import("node:path");
  const source = fs.readFileSync(path.join(__dirname, "chickens.ts"), "utf8");
  assert.equal((source.match(/gatherUnsafe/g) ?? []).length, 4, "imported once and used in the look, the hunt's loop and its fights");
  assert.ok(!/notSafeToTidy/.test(source));
});

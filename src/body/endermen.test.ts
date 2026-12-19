// 6k: the enderman watcher (when it takes one on and when not), what it counts as armed, which
// endermen it sees, and its own stop rule while it fights.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import {
  ANGRY_RANGE,
  ENDERMAN_CUT_RANGE,
  ENDERMAN_RANGE,
  GROUP_RANGE,
  MIN_ARMOUR,
  RIDER_REACH,
  TRAP_OFF,
  TRAP_WALK,
  armourPoints,
  endermanCutKnobs,
  endermanMode,
  endermanWatch,
  endermenInSight,
  endermenWanted,
  judgeEndermen,
  judgeEndermenWhy,
  othersHostile,
  trapSpot,
  unarmedFor,
  type EndermanWatchState
} from "./endermen";
import { setEndRun } from "./bowLock";
import { provoke } from "./threats";
import { nearKnobs, nearKnobsOf } from "./nearEnderman";
// near1 (nearEnderman.ts): this file pins the rules before near1 (6k's group, the look at a near one, tidy.ts's hurt at full
// health, no step off); near1.test.ts measures the round against them.
Object.assign(nearKnobs, nearKnobsOf("off"));

/** A calm moment between programs in the overworld at night, armed, with a calm enderman 12 blocks off in sight. */
function calm(over: Partial<EndermanWatchState> = {}): EndermanWatchState {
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
    raining: false,
    unarmed: null,
    now: 100_000,
    quietUntil: 0,
    cutQuietUntil: 0,
    endermen: [{ id: 7, distance: 12, dy: 0, calm: true, crowd: 0 }],
    unsafe: () => null,
    lavaNear: () => false,
    ...over
  };
}

test("between programs: a calm enderman alone in sight within range is taken on, in the overworld and the Nether", () => {
  assert.deepEqual(judgeEndermen(calm()), { why: "an enderman in sight 12 blocks away, alone", cut: false, target: 7, distance: 12 });
  assert.equal(judgeEndermen(calm({ dimension: "the_nether" }))?.target, 7);
  assert.equal(judgeEndermen(calm({ endermen: [{ id: 7, distance: ENDERMAN_RANGE + 1, dy: 0, calm: true, crowd: 0 }] })), null, "beyond the range");
  assert.equal(judgeEndermen(calm({ endermen: [] })), null);
  assert.ok(ENDERMAN_RANGE <= 64, "the stare reaches 64 at most");
});

test("never in the End, a fight, the cage, under water, in a boat, in the overworld's rain, right after a hunt, or switched off", () => {
  const no: Array<[string, Partial<EndermanWatchState>]> = [
    ["the End", { dimension: "the_end" }],
    ["a fight", { fighting: true }],
    ["the blaze cage", { caged: true }],
    ["under water", { wet: true }],
    ["in a boat", { riding: true }],
    ["rain in the overworld", { raining: true }],
    ["quiet after a hunt", { quietUntil: 100_001 }],
    ["off", { mode: "off" }]
  ];
  for (const [what, over] of no) assert.equal(judgeEndermen(calm(over)), null, what);
  assert.ok(judgeEndermen(calm({ dimension: "the_nether", raining: true })), "no rain in the Nether (the flag is the overworld's)");
});

test("not armed for it: no fight; armed means a stone or better sword and armour worth MIN_ARMOUR points worn", () => {
  assert.equal(judgeEndermen(calm({ unarmed: "no stone or better sword" })), null);
  const ironSet = ["iron_helmet", "iron_chestplate", "iron_leggings", "iron_boots"];
  const netherSet = ["golden_helmet", "iron_chestplate", "iron_leggings", "iron_boots"];
  assert.equal(armourPoints(ironSet), 15);
  assert.equal(armourPoints(netherSet), 15);
  assert.equal(armourPoints([null, "iron_chestplate", "iron_leggings", null]), 11);
  assert.equal(armourPoints(["leather_helmet", "leather_chestplate", "leather_leggings", "leather_boots"]), 7);
  assert.equal(armourPoints(["iron_boots", null, null, null]), 0, "a piece counts only in its own slot");
  assert.equal(armourPoints(["turtle_helmet", null, null, null]), 2);
  assert.equal(unarmedFor(["iron_sword", "cobblestone"], netherSet), null);
  assert.equal(unarmedFor(["stone_sword"], [null, "iron_chestplate", "iron_leggings", null]), null);
  assert.equal(unarmedFor(["wooden_sword"], ironSet), "no stone or better sword");
  assert.equal(unarmedFor(["golden_sword", "iron_axe"], ironSet), "no stone or better sword");
  assert.equal(unarmedFor(["diamond_sword"], ["leather_helmet", "leather_chestplate", "leather_leggings", "leather_boots"]), `armour worth 7 points worn (${MIN_ARMOUR} wanted)`);
  assert.equal(unarmedFor(["iron_sword"], [null, null, null, null]), `armour worth 0 points worn (${MIN_ARMOUR} wanted)`);
});

test("not a group: another enderman near the target, or an angry one about, and there is no fight; the next one alone is taken instead", () => {
  assert.equal(judgeEndermen(calm({ endermen: [{ id: 7, distance: 12, dy: 0, calm: true, crowd: 1 }] })), null, "a second one by it");
  const pair = calm({
    endermen: [
      { id: 7, distance: 12, dy: 0, calm: true, crowd: 1 },
      { id: 8, distance: 14, dy: 0, calm: true, crowd: 1 },
      { id: 9, distance: 30, dy: 2, calm: true, crowd: 0 }
    ]
  });
  assert.deepEqual(judgeEndermen(pair), { why: "an enderman in sight 30 blocks away, alone (2 others further off)", cut: false, target: 9, distance: 30 });
  assert.equal(judgeEndermen(calm({ endermen: [{ id: 6, distance: 20, dy: 0, calm: false, crowd: 0 }, { id: 7, distance: 25, dy: 0, calm: true, crowd: 0 }] })), null, "an angry one about: the reflexes'");
  assert.ok(judgeEndermen(calm({ endermen: [{ id: 7, distance: 12, dy: 0, calm: true, crowd: 0 }, { id: 6, distance: ANGRY_RANGE + 4, dy: 0, calm: false, crowd: 0 }] })), "an angry one far off does not count");
  assert.ok(GROUP_RANGE >= 6);
});

test("nothing dangerous about and no lava near: asked only when an enderman is there to take on, the lava last", () => {
  let asked = 0;
  let lava = 0;
  const unsafe = (): string => {
    asked++;
    return "zombie 6 blocks away";
  };
  assert.equal(judgeEndermen(calm({ unsafe, lavaNear: () => (lava++, false) })), null);
  assert.equal(asked, 1);
  assert.equal(lava, 0, "the lava not looked for once it is unsafe");
  assert.equal(judgeEndermen(calm({ unsafe, endermen: [] })), null);
  assert.equal(judgeEndermen(calm({ unsafe, dimension: "the_end" })), null);
  assert.equal(judgeEndermen(calm({ unsafe, unarmed: "no stone or better sword" })), null);
  assert.equal(asked, 1, "not asked without an enderman, in the End, or unarmed");
  assert.equal(judgeEndermen(calm({ lavaNear: () => true })), null, "lava within reach of a fight's step");
});

test("into a program: only its walk or wait, the bot free, the enderman within the cut range and height; never the model's own hunt (6k's line, 16r's knob off)", () => {
  endermanCutKnobs.every = false;
  try {
    const busy = (calls: string[], over: Partial<EndermanWatchState> = {}): EndermanWatchState => calm({ busy: true, calls, ...over });
    assert.deepEqual(judgeEndermen(busy(["goTo"])), { why: "an enderman in sight 12 blocks away, alone, cutting into the program's goTo", cut: true, target: 7, distance: 12 });
    assert.ok(judgeEndermen(busy(["collect"]))?.cut);
    assert.ok(judgeEndermen(busy(["wait"]))?.cut);
    for (const calls of [["castPortal"], ["blazeCage"], ["digDown"], ["mine"], ["craft"], ["attack"], ["shoot"], ["bridge"], ["boatDown"], ["enterPortal"], ["pillar"], ["useItem"], ["goTo", "castPortal"], []]) {
      assert.equal(judgeEndermen(busy(calls)), null, calls.join(",") || "between two calls");
    }
    assert.equal(judgeEndermen(busy(["goTo"], { free: false })), null, "digging, building, sneaking or the hand in use");
    const far = { endermen: [{ id: 7, distance: ENDERMAN_CUT_RANGE + 2, dy: 0, calm: true, crowd: 0 }] };
    assert.equal(judgeEndermen(busy(["goTo"], far)), null, "beyond the cut range");
    assert.ok(judgeEndermen(calm(far)), "the same enderman between programs");
    const high = { endermen: [{ id: 7, distance: 14, dy: 12, calm: true, crowd: 0 }] };
    assert.equal(judgeEndermen(busy(["goTo"], high)), null, "far up a cliff: no cut");
    assert.ok(judgeEndermen(calm(high)), "between programs it may come down to the bot");
    assert.equal(judgeEndermen(busy(["goTo"], { cutQuietUntil: 100_001 })), null, "a cut again too soon");
    assert.equal(judgeEndermen(busy(["goTo"], { mode: "between" })), null, "the between mode never cuts");
    assert.equal(judgeEndermen(busy(["goTo"], { ownHunt: true })), null, "a program that hunts endermen itself is not cut for them");
    assert.ok(ENDERMAN_CUT_RANGE <= ENDERMAN_RANGE);
  } finally {
    endermanCutKnobs.every = true;
  }
});

test("ENDERMAN_WATCH sets the knob; on by default", () => {
  assert.equal(endermanMode({}), "on");
  assert.equal(endermanMode({ ENDERMAN_WATCH: "between" }), "between");
  assert.equal(endermanMode({ ENDERMAN_WATCH: " OFF " }), "off");
  assert.equal(endermanMode({ ENDERMAN_WATCH: "nonsense" }), "on");
});

test("11l, the owner's word: the hunt of calm endermen is the End run's; off outside one whatever ENDERMAN_WATCH says, the knob narrows it inside one", () => {
  assert.equal(endermanWatch(false, {}), "off", "not by default");
  assert.equal(endermanWatch(false, { ENDERMAN_WATCH: "on" }), "off", "an explicit on forces nothing outside an End run");
  assert.equal(endermanWatch(false, { ENDERMAN_WATCH: "between" }), "off");
  assert.equal(endermanWatch(true, {}), "on", "on in an End run");
  assert.equal(endermanWatch(true, { ENDERMAN_WATCH: "between" }), "between");
  assert.equal(endermanWatch(true, { ENDERMAN_WATCH: "off" }), "off", "off stays off");
  // mc.pearlHunt's own judge (pearlHunt.ts: mode "on") is the same rule in any task: no End run in it.
  assert.equal(judgeEndermen(calm())?.target, 7);
});

test("11l: endermenWanted looks for endermen to take on only while the bot is in an End run (bowLock.ts setEndRun), in both dimensions, the knob aside", () => {
  const saved = process.env.ENDERMAN_WATCH;
  const cases: Array<[knob: string | undefined, endRun: boolean, dimension: string, looks: boolean]> = [
    [undefined, false, "minecraft:overworld", false],
    ["on", false, "minecraft:overworld", false],
    [undefined, false, "minecraft:the_nether", false],
    [undefined, true, "minecraft:overworld", true],
    [undefined, true, "minecraft:the_nether", true],
    ["between", true, "minecraft:overworld", true],
    ["off", true, "minecraft:overworld", false]
  ];
  try {
    for (const [knob, endRun, dimension, looks] of cases) {
      if (knob === undefined) delete process.env.ENDERMAN_WATCH;
      else process.env.ENDERMAN_WATCH = knob;
      let looked = 0;
      const bot = Object.assign(new EventEmitter(), { entity: { id: 1, position: new Vec3(0, 64, 0), onGround: true }, game: { dimension } });
      // Every look at the endermen about goes through bot.entities (endermenInSight).
      Object.defineProperty(bot, "entities", { get: () => ((looked += 1), {}) });
      setEndRun(bot, endRun);
      assert.equal(endermenWanted(bot as unknown as Bot, { busy: false, fighting: false, hand: { locked: false } }), null);
      assert.equal(looked > 0, looks, `ENDERMAN_WATCH=${knob ?? "(unset)"}, End run ${endRun}, ${dimension}`);
    }
  } finally {
    if (saved === undefined) delete process.env.ENDERMAN_WATCH;
    else process.env.ENDERMAN_WATCH = saved;
  }
});

/** A bot in the overworld at the origin with entities; metadata keys for the enderman's flags. */
function fakeBot(): { bot: Bot; add: (e: Partial<Entity> & { id: number }) => Entity } {
  const emitter = new EventEmitter();
  const entities: Record<number, Entity> = {};
  const bot = Object.assign(emitter, {
    entity: { id: 1, position: new Vec3(0, 64, 0) },
    entities,
    game: { dimension: "minecraft:overworld" },
    registry: { entitiesByName: { enderman: { id: 30, metadataKeys: [...Array(16).fill("x"), "carry_state", "creepy", "stared_at"] } } }
  }) as unknown as Bot;
  const add = (e: Partial<Entity> & { id: number }): Entity => {
    const entity = { name: "enderman", metadata: [], velocity: new Vec3(0, 0, 0), ...e } as Entity;
    entities[entity.id] = entity;
    return entity;
  };
  return { bot, add };
}

test("which endermen: alive, in sight, within the range, nearest first; angry or provoked ones marked, each one's crowd counted", () => {
  const { bot, add } = fakeBot();
  add({ id: 10, position: new Vec3(20, 64, 0) });
  add({ id: 11, position: new Vec3(24, 64, 3) });
  add({ id: 12, position: new Vec3(0, 70, -10) });
  const angry = add({ id: 13, position: new Vec3(-15, 64, 0) });
  // 28a2 (gaze.ts angryAtBot): angry at the bot, its target a player (creepy) that is the bot (stared_at, no other player near).
  (angry.metadata as unknown[])[17] = true;
  (angry.metadata as unknown[])[18] = true;
  const hit = add({ id: 14, position: new Vec3(0, 64, 30) });
  provoke(bot, hit);
  add({ id: 15, position: new Vec3(-40, 64, -40) });
  add({ id: 16, position: new Vec3(5, 64, 5), health: 0 });
  add({ id: 17, position: new Vec3(8, 64, 0) });
  add({ id: 18, name: "zombie", position: new Vec3(3, 64, 0) });
  const hidden = new Set([17]);
  const found = endermenInSight(bot, ENDERMAN_RANGE, Date.now(), (_b, e) => !hidden.has(e.id));
  assert.deepEqual(
    found.map((e) => [e.id, e.calm, e.crowd]),
    [
      [12, true, 0],
      [13, false, 0],
      [10, true, 1],
      [11, true, 1],
      [14, false, 0]
    ],
    "not the one 57 off, the dead one, the one hidden, the zombie"
  );
  assert.deepEqual(found.map((e) => e.dy), [6, 0, 0, 0, 0]);
});

test("the boat trap's place: 2.1 or more off the bot across, clear of the enderman's box, as near the bot as that allows; none when it is too near", () => {
  assert.ok(Math.abs(RIDER_REACH - 1.8157) < 0.01, `a rider's blow reaches ${RIDER_REACH} off the boat's middle across`);
  assert.ok(TRAP_OFF > RIDER_REACH);
  const straight = trapSpot({ x: 0.5, z: 0.5 }, { x: 10.5, z: 0.5 });
  assert.ok(typeof straight !== "string");
  assert.ok(Math.abs(straight.x - (0.5 + TRAP_OFF)) < 0.06 && Math.abs(straight.z - 0.5) < 1e-9, JSON.stringify(straight));
  // Diagonal: 2.1 across on both axes, so further along the line (about 3).
  const diagonal = trapSpot({ x: 0, z: 0 }, { x: 8, z: 8 });
  assert.ok(typeof diagonal !== "string");
  assert.ok(Math.min(Math.abs(diagonal.x), Math.abs(diagonal.z)) >= TRAP_OFF - 1e-9 && Math.hypot(diagonal.x, diagonal.z) < 3.1, JSON.stringify(diagonal));
  assert.match(String(trapSpot({ x: 0, z: 0 }, { x: 3, z: 0 })), /too near \(3\.0 blocks\)/, "the boat would touch it");
  assert.ok(typeof trapSpot({ x: 0, z: 0 }, { x: 3.4, z: 0 }) !== "string", "3.4 off: room for it (2.1 + 0.69 + 0.3 + 0.15 = 3.24)");
  assert.equal(trapSpot({ x: 0, z: 0 }, { x: 0, z: 0 }), "the enderman on the bot");
  assert.ok(TRAP_WALK <= 16, "beyond 16 an angry enderman teleports toward its target instead of walking");
});

test("the reasons it holds back, in order; one caught in a boat is taken on though angry, and stops no other fight", () => {
  assert.equal(judgeEndermenWhy(calm({ fighting: true })), "a fight under way");
  assert.equal(judgeEndermenWhy(calm({ unarmed: "no stone or better sword" })), "no stone or better sword");
  assert.equal(judgeEndermenWhy(calm({ endermen: [{ id: 7, distance: 12, dy: 0, calm: true, crowd: 1 }] })), "a group: another enderman by each");
  assert.equal(judgeEndermenWhy(calm({ unsafe: () => "zombie in sight 20 blocks away" })), "zombie in sight 20 blocks away");
  assert.equal(judgeEndermenWhy(calm({ busy: true, calls: ["castPortal"] })), "a program runs: castPortal");
  assert.equal(judgeEndermenWhy(calm({ endermen: [{ id: 6, distance: 9, dy: 0, calm: false, crowd: 0 }] })), "an angry enderman 9 blocks away");
  const caught = calm({ endermen: [{ id: 6, distance: 9, dy: 0, calm: false, crowd: 0, trapped: true }] });
  assert.deepEqual(judgeEndermen(caught), { why: "an enderman caught in a boat in sight 9 blocks away, alone", cut: false, target: 6, distance: 9 });
  assert.equal(judgeEndermen(calm({ endermen: [{ id: 6, distance: 9, dy: 0, calm: false, crowd: 0, trapped: true }, { id: 7, distance: 12, dy: 0, calm: true, crowd: 0 }] }))?.target, 6);
});

test("the owner's rule: another mob hostile toward the bot is one in sight within 24, any within 10, or one alive that hit it within 30 s; the target left out", () => {
  const { bot, add } = fakeBot();
  add({ id: 20, name: "zombie", type: "hostile", position: new Vec3(8, 64, 0) } as unknown as Partial<Entity> & { id: number });
  assert.equal(othersHostile(bot), "zombie 8 blocks away");
  assert.equal(othersHostile(bot, new Set([20])), null, "left out: the target");
  delete (bot.entities as Record<number, Entity>)[20];
  assert.equal(othersHostile(bot), null);
  add({ id: 21, name: "cow", type: "animal", position: new Vec3(3, 64, 0) } as unknown as Partial<Entity> & { id: number });
  assert.equal(othersHostile(bot), null, "an animal is no hostile");
});

// Round 12m (docs/phases/12m.md): the reflexes react only to the mobs the bot knows of, in either profile: seen in the view's
// frustum (or a moment ago), heard with nothing between, its hit, a creeper's lit fuse. A mob near behind a wall, unheard
// or heard, triggers nothing; one heard is turned to.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { Mutex, type ActionContext } from "./context";
import { creakingKnobs } from "./creaking";
import { SWELL_DIR, noteSwell } from "./creeper";
import { healFirstKnobs } from "./healFirst";
import { listenForSounds } from "./hearing";
import { HEARD_KNOWN_MS, KEPT_MS, WARDEN_HEARD_MS, forgetMobs, howKnown, knownHostiles, mobKnown, mobKnownKnobs, noteSight, soundToTurnTo } from "./mobKnown";
import { OPEN, VANILLA, setPerception, type Perception } from "./perception";
import { Reflexes, type ReflexHost } from "./reflexes";
import { entityInSight, entityInView } from "./sight";
import { siteBot, siteWorld } from "./testing/siteWorld";
import { trackAttackers } from "./threats";

/** mineflayer's yaw for a look east (+x). */
const EAST = -Math.PI / 2;

interface Scene {
  bot: Bot;
  client: EventEmitter;
  add: (id: number, name: string, x: number, z: number) => Entity;
  /** A sound the client gets at a place (a positional packet: steps, a groan). */
  hear: (name: string, at: Vec3) => void;
  /** A hit on the bot by this mob (the server's hurt, threats.ts trackAttackers). */
  hitBy: (e: Entity) => void;
}

/**
 * A stone floor at y 63 (x -12 to 20, z -8 to 8), a wall one thick at x 6 (y 64 to 67, z -2 to 2) in front of the bot; the
 * bot at (3.5, 64, 0.5) facing east, in the overworld by day, full health, nothing carried.
 */
function scene(perception: Perception): Scene {
  const rows: Array<[number, number, Array<[number, number, number]>]> = [];
  for (let z = -8; z <= 8; z++) rows.push([63, z, [[0, 33, 1]]]);
  for (let y = 64; y <= 67; y++) for (let z = -2; z <= 2; z++) rows.push([y, z, [[0, 18, 0], [18, 1, 1], [19, 14, 0]]]);
  const fixture = { name: "wall12m", dim: "overworld", kept: { x0: -12, x1: 20, y0: 63, y1: 67, z0: -8, z1: 8 }, from: "test", palette: ["minecraft:air", "minecraft:stone"], rows };
  const world = siteWorld(fixture as never, (_x, y) => (y < 63 ? "minecraft:stone" : "minecraft:air"), 1);
  const { on: _on, ...base } = siteBot(world, new Vec3(3.5, 64, 0.5)) as unknown as Record<string, unknown>;
  const client = new EventEmitter();
  const emitter = new EventEmitter();
  const entities: Record<number, Entity> = {};
  const self = { id: 1, name: "player", type: "player", username: "Test12m", position: new Vec3(3.5, 64, 0.5), velocity: new Vec3(0, 0, 0), onGround: true, height: 1.8, width: 0.6, eyeHeight: 1.62, yaw: EAST, pitch: 0, metadata: [], effects: {} };
  const bot = Object.assign(emitter, base, {
    entity: self,
    entities,
    username: "Test12m",
    health: 20,
    food: 20,
    foodSaturation: 5,
    oxygenLevel: 20,
    heldItem: null,
    usingHeldItem: false,
    targetDigBlock: null,
    currentWindow: null,
    isSleeping: false,
    time: { timeOfDay: 6000, day: 1, age: 6000 },
    inventory: { items: () => [], slots: [] },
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
  setPerception(bot, perception);
  listenForSounds(bot);
  trackAttackers(bot);
  forgetMobs(bot);
  const add = (id: number, name: string, x: number, z: number): Entity => {
    const e = { id, name, type: "hostile", position: new Vec3(x, 64, z), velocity: new Vec3(0, 0, 0), height: name === "creeper" ? 1.7 : 1.95, width: 0.6, metadata: [], isValid: true } as unknown as Entity;
    entities[id] = e;
    return e;
  };
  const hear = (name: string, at: Vec3): void => {
    client.emit("sound_effect", { sound: { data: { soundName: `minecraft:${name}` } }, x: Math.round(at.x * 8), y: Math.round(at.y * 8), z: Math.round(at.z * 8) });
  };
  const hitBy = (e: Entity): void => {
    emitter.emit("entityHurt", self, e);
  };
  return { bot, client, add, hear, hitBy };
}

/** A creeper's fuse lit: its swell's metadata, as the client notes it (creeper.ts watchCreepers). */
function light(bot: Bot, e: Entity): void {
  (e as unknown as { metadata: unknown[] }).metadata[SWELL_DIR] = 1;
  noteSwell(bot, e);
}

for (const [label, profile] of [["open", OPEN], ["vanilla", VANILLA]] as const) {
  test(`12m the rule (${label} profile): seen in front in the open; not behind a wall, not behind the bot unheard; heard with an open line; its hit and a lit fuse wherever; a mob seen a moment ago`, () => {
    const { bot, add, hear, hitBy } = scene(profile);
    const front = add(11, "creeper", 7.5, 4.5);
    const walled = add(12, "creeper", 8.5, 0.5);
    const behind = add(13, "creeper", -1.5, 0.5);
    assert.equal(entityInView(bot, front), true, "the scene: in front in the open");
    assert.equal(entityInSight(bot, walled), false, "the scene: behind the wall");
    assert.equal(entityInSight(bot, behind) && !entityInView(bot, behind), true, "the scene: behind the bot, an open line, out of view");
    assert.equal(howKnown(bot, front), "seen");
    assert.equal(howKnown(bot, walled), null, "behind a wall within 6, silent: unknown");
    assert.equal(howKnown(bot, behind), null, "behind the bot in the open, silent: unknown");
    assert.deepEqual(knownHostiles(bot, 16).map((e) => e.id), [11], "the reflexes' hostile list: the one in front only");

    // A step behind the bot (a creeper plays the block's step at its feet): heard, with an open line: known.
    hear("block.stone.step", behind.position);
    const t = Date.now() + 50;
    assert.equal(howKnown(bot, behind, t), "heard");
    // The same step behind the wall: heard, but the wall between: not known; turned to.
    hear("block.stone.step", walled.position);
    assert.equal(howKnown(bot, walled, t), null, "heard behind a wall: unknown to the triggers");
    const turn = soundToTurnTo(bot, 0, t);
    assert.ok(turn, "a sound to turn to");
    assert.ok(turn.id === 12 || turn.id === 13, `${turn.id}`);
    assert.equal(howKnown(bot, behind, t + HEARD_KNOWN_MS + 100), null, "the sound gone stale");

    // Its hit: known wherever (behind the wall).
    const hitter = add(14, "zombie", 8.5, -1.5);
    assert.equal(howKnown(bot, hitter, t + 100), null);
    hitBy(hitter);
    assert.equal(howKnown(bot, hitter, Date.now() + 100), "hit", "its hit, behind the wall");

    // A creeper whose fuse is lit: known wherever (behind the wall).
    const lit = add(15, "creeper", 8.5, 1.5);
    assert.equal(howKnown(bot, lit, t + 200), null);
    light(bot, lit);
    assert.equal(howKnown(bot, lit, t + 300), "fuse", "lit behind the wall");

    // Seen, then the bot turns away: kept KEPT_MS, then not.
    const t0 = Date.now() + 1000;
    noteSight(bot, t0);
    (bot.entity as unknown as { yaw: number }).yaw = EAST + Math.PI;
    assert.equal(entityInView(bot, front), false);
    assert.equal(howKnown(bot, front, t0 + 500), "kept", "seen half a second ago");
    assert.equal(howKnown(bot, front, t0 + KEPT_MS + 100), null, "out of mind after KEPT_MS");
    // Turned west the one behind is in front.
    assert.equal(mobKnown(bot, behind, t0 + 5000), true, "looking west: seen");
  });
}

test("12m the look toward a sound: the freshest sound of a hostile not in view, not an enderman; none of one in view", () => {
  const { bot, add, hear } = scene(VANILLA);
  const front = add(21, "zombie", 7.5, 4.5);
  const walled = add(22, "zombie", 8.5, 0.5);
  const ender = add(23, "enderman", -1.5, 3.5);
  const now = Date.now() + 20;
  hear("entity.zombie.ambient", front.position);
  assert.equal(soundToTurnTo(bot, 0, now), null, "the one heard is in view: nothing to turn to");
  hear("entity.enderman.ambient", ender.position);
  assert.equal(soundToTurnTo(bot, 0, now), null, "an enderman is not turned to (11v's look)");
  hear("entity.zombie.ambient", walled.position);
  const turn = soundToTurnTo(bot, 0, now);
  assert.equal(turn?.id, 22, "the zombie behind the wall: turned to");
  assert.ok(turn && Math.abs(turn.point.x - 8.5) < 0.2 && Math.abs(turn.point.z - 0.5) < 0.2, "toward where it was heard");
  assert.equal(soundToTurnTo(bot, turn.t, now), null, "a sound turned to once is not turned to again");
  // A death's sound where another of its kind stands: that one's, not this one's (its maker is gone).
  const other = add(24, "zombie", -3.5, -3.5);
  hear("entity.zombie.death", other.position);
  assert.equal(soundToTurnTo(bot, turn.t, now), null, "a death's sound: no mob's");
  assert.equal(howKnown(bot, other, now), null);
});

test("26a: knownHostiles leaves out a creaking bound to its heart (not one with no heart); no turn to a creaking's sound; the line counts both", () => {
  const was = { ...creakingKnobs };
  try {
    // Open: bound by its entity data (19).
    const open = scene(OPEN);
    (open.add(31, "creaking", 7.5, 4.5) as unknown as { metadata: unknown[] }).metadata[19] = { x: 20, y: 70, z: 4 };
    open.add(32, "creaking", 7.5, -3.5);
    Object.assign(creakingKnobs, { on: true, noTurn: true, shown: true });
    assert.deepEqual(knownHostiles(open.bot, 16).map((e) => e.id), [32], "open: the bound one left out, the one with no heart a mob as any");
    // Vanilla (the owner's word of 2026-12-11): the server's bit unread, every creaking taken as bound.
    const { bot, add, hear } = scene(VANILLA);
    const bound = add(31, "creaking", 7.5, 4.5);
    (bound as unknown as { metadata: unknown[] }).metadata[19] = { x: 20, y: 70, z: 4 };
    add(32, "creaking", 7.5, -3.5);
    assert.deepEqual(knownHostiles(bot, 16).map((e) => e.id), [], "vanilla: both left out");
    creakingKnobs.shown = false;
    assert.deepEqual(knownHostiles(bot, 16).map((e) => e.id), [32], "vanilla with the knob off: the data read, as open");
    const behind = add(33, "creaking", -2.5, 0.5);
    const now = Date.now() + 20;
    hear("entity.creaking.ambient", behind.position);
    assert.equal(soundToTurnTo(bot, 0, now), null, "a creaking is not turned to (a look within 12 wakes it)");
    creakingKnobs.on = creakingKnobs.noTurn = false;
    assert.deepEqual(knownHostiles(bot, 16).map((e) => e.id).sort(), [31, 32, 33], "the line: all three (the one behind heard)");
    assert.equal(soundToTurnTo(bot, 0, now)?.id, 33, "the line: turned to");
  } finally {
    Object.assign(creakingKnobs, was);
  }
});

// ---- the triggers at the tick -------------------------------------------------------------------------------------

function host(bot: Bot, interrupts: string[]): ReflexHost {
  const activity = { fighting: false };
  return {
    bot,
    context: (signal: AbortSignal): ActionContext => ({ bot, signal, hand: new Mutex(), activity }) as ActionContext,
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

/**
 * One tick of the reflexes: the reaction it starts (its name and why). The tick's decision only: its takeOver and preempt
 * are caught, the reaction not run (on this bot a flight's legs never end).
 */
async function tickOnce(bot: Bot): Promise<{ reaction: string | null; why: string }> {
  const reflexes = new Reflexes(host(bot, []));
  const r = reflexes as unknown as { tick: () => Promise<void>; timer: unknown; takeOver: unknown; preempt: unknown };
  let started: { name: string; why: string } | null = null;
  const caught = (name: string, why: string): Promise<void> => {
    started ??= { name, why };
    return Promise.resolve();
  };
  r.takeOver = caught;
  r.preempt = caught;
  // The tick as the started reflexes' (start() not called: no interval, no listeners).
  r.timer = 1;
  await r.tick();
  r.timer = null;
  reflexes.stop();
  const s = started as { name: string; why: string } | null;
  return { reaction: s?.name ?? null, why: s?.why ?? "" };
}

for (const [label, profile] of [["open", OPEN], ["vanilla", VANILLA]] as const) {
  test(`12m the creeper's flight at the tick (${label}): from one in front in the open; none from one behind a wall within 6, nor from one behind the bot unheard; from one heard behind the bot in the open`, async () => {
    {
      const { bot, add } = scene(profile);
      add(31, "creeper", 7.5, 4.5);
      const r = await tickOnce(bot);
      assert.equal(r.reaction, "flee", `in front: ${r.reaction} ${r.why}`);
    }
    {
      const { bot, add } = scene(profile);
      add(32, "creeper", 8.5, 0.5);
      const r = await tickOnce(bot);
      assert.equal(r.reaction, null, `behind a wall 5 away: ${r.reaction} ${r.why}`);
    }
    {
      const { bot, add } = scene(profile);
      add(33, "creeper", -1.5, 0.5);
      const r = await tickOnce(bot);
      assert.equal(r.reaction, null, `behind the bot, unheard: ${r.reaction} ${r.why}`);
    }
    {
      const { bot, add, hear } = scene(profile);
      const e = add(34, "creeper", -1.5, 0.5);
      hear("block.stone.step", e.position);
      const r = await tickOnce(bot);
      assert.equal(r.reaction, "flee", `heard behind the bot: ${r.reaction} ${r.why}`);
    }
  });

  test(`12m a lit creeper and a hit (${label}): a creeper fusing behind a wall is met; the low health's flight from a zombie behind a wall only once it hit the bot`, async () => {
    {
      const { bot, add } = scene(profile);
      const e = add(41, "creeper", 8.5, 0.5);
      light(bot, e);
      const r = await tickOnce(bot);
      assert.equal(r.reaction, "creeper_blast", `lit behind the wall: ${r.reaction} ${r.why}`);
    }
    {
      const { bot, add } = scene(profile);
      add(42, "zombie", 8.5, 0.5);
      (bot as unknown as { health: number }).health = 6;
      const r = await tickOnce(bot);
      // 21b (healFirst.ts K1, docs/phases/21b.md): no flight from the zombie it does not know of; with no known mob within 12 the
      // hold to heal up before walking on.
      assert.equal(r.reaction, healFirstKnobs.hold ? "heal_up" : null, `health 6, a zombie behind the wall 5 off: ${r.reaction} ${r.why}`);
    }
    {
      const { bot, add, hitBy } = scene(profile);
      const e = add(43, "zombie", 8.5, 0.5);
      (bot as unknown as { health: number }).health = 6;
      hitBy(e);
      const r = await tickOnce(bot);
      assert.equal(r.reaction, "flee", `health 6, hit by it: ${r.reaction} ${r.why}`);
    }
    {
      const { bot, add } = scene(profile);
      add(44, "zombie", 7.5, 4.5);
      (bot as unknown as { health: number }).health = 6;
      const r = await tickOnce(bot);
      assert.equal(r.reaction, "flee", `health 6, a zombie in front in the open: ${r.reaction} ${r.why}`);
    }
  });
}

for (const [label, profile] of [["open", OPEN], ["vanilla", VANILLA]] as const) {
  test(`12m the group's flight and the witch at the tick (${label}): none from three zombies 4 off behind a wall, the answer to three in front at 2; a witch behind the bot only once heard`, async () => {
    {
      const { bot, add } = scene(profile);
      add(51, "zombie", 7.5, -1.5);
      add(52, "zombie", 7.5, 0.5);
      add(53, "zombie", 7.5, 1.5);
      const r = await tickOnce(bot);
      assert.equal(r.reaction, null, `three behind the wall: ${r.reaction} ${r.why}`);
    }
    {
      const { bot, add } = scene(profile);
      add(54, "zombie", 5.5, -0.7);
      add(55, "zombie", 5.5, 0.5);
      add(56, "zombie", 5.5, 1.7);
      const r = await tickOnce(bot);
      assert.ok(r.reaction !== null, `three in front: ${r.reaction} ${r.why}`);
    }
    {
      const { bot, add } = scene(profile);
      add(57, "witch", -4.5, 0.5);
      const r = await tickOnce(bot);
      assert.equal(r.reaction, null, `a witch behind the bot, unheard: ${r.reaction} ${r.why}`);
    }
    {
      const { bot, add, hear } = scene(profile);
      const w = add(58, "witch", -4.5, 0.5);
      hear("entity.witch.ambient", w.position);
      const r = await tickOnce(bot);
      assert.ok(r.reaction !== null && /witch/.test(r.why), `a witch heard behind the bot: ${r.reaction} ${r.why}`);
    }
  });
}

test("12m the guard's trigger (shield.ts shotComing with the reflexes' known): a bow drawn behind the bot in the open, unheard, is not turned to; heard, it is; with no `known` as before", async () => {
  const { shotComing } = await import("./shield");
  const { bot, add, hear } = scene(VANILLA);
  const skeleton = add(61, "skeleton", -4.5, 0.5);
  // Drawing: the living-entity flags (metadata 8) bit 1.
  (skeleton as unknown as { metadata: unknown[] }).metadata[8] = 1;
  const known = (e: Entity): boolean => mobKnown(bot, e);
  // 20c4 (shotSight.ts shotSightKnobs.draws): in the vanilla profile a draw counts only from a shooter in the view; 12m's reading
  // with the knob off (shotSight20c4.test.ts the knob on).
  const { shotSightKnobs } = await import("./shotSight");
  const draws = shotSightKnobs.draws;
  shotSightKnobs.draws = false;
  try {
  assert.equal(shotComing(bot, false)?.id, 61, "no `known` (a reaction's own guard): as before");
  assert.equal(shotComing(bot, false, known), null, "the trigger: drawing behind the bot, unheard");
  hear("entity.skeleton.ambient", skeleton.position);
  forgetMobs(bot);
  assert.equal(shotComing(bot, false, known)?.id, 61, "heard with an open line");
  shotSightKnobs.draws = true;
  assert.equal(shotComing(bot, false, known), null, "20c4: heard, but drawing out of the view: not read");
  assert.equal(shotComing(bot, false), null, "20c4: nor with no `known`");
  } finally {
    shotSightKnobs.draws = draws;
  }
});

test("26a: at the tick a creaking bound to its heart that is awake in front is faced (face_creaking), one asleep is let be; the line fights or runs", async () => {
  const was = { ...creakingKnobs };
  const creaking = (awake: boolean): Bot => {
    const { bot, add } = scene(VANILLA);
    const e = add(51, "creaking", 7.5, 4.5);
    const m = (e as unknown as { metadata: unknown[] }).metadata;
    m[19] = { x: 20, y: 70, z: 4 };
    if (awake) m[17] = true;
    return bot;
  };
  try {
    creakingKnobs.on = creakingKnobs.noTurn = creakingKnobs.heart = true;
    const faced = await tickOnce(creaking(true));
    assert.equal(faced.reaction, "face_creaking", `${faced.reaction} ${faced.why}`);
    assert.match(faced.why, /bound to its heart is after the bot, 5\.7 blocks away/);
    const asleep = await tickOnce(creaking(false));
    assert.equal(asleep.reaction, null, `asleep: ${asleep.reaction} ${asleep.why}`);
    creakingKnobs.on = creakingKnobs.noTurn = creakingKnobs.heart = false;
    const line = await tickOnce(creaking(true));
    assert.ok(line.reaction !== null && line.reaction !== "face_creaking", `the line: ${line.reaction} ${line.why}`);
  } finally {
    Object.assign(creakingKnobs, was);
  }
});

test("mode5: a warden heard behind a wall is known to the triggers; another mob heard there is not, and neither is a silent warden", () => {
  const { bot, add, hear } = scene(VANILLA);
  const warden = add(31, "warden", 8.5, 0.5);
  const zombie = add(32, "zombie", 8.5, 1.5);
  assert.equal(entityInSight(bot, warden), false, "the scene: behind the wall");
  assert.equal(howKnown(bot, warden), null, "silent behind the wall: unknown");
  hear("entity.warden.step", warden.position);
  hear("entity.zombie.ambient", zombie.position);
  const t = Date.now() + 50;
  assert.equal(howKnown(bot, warden, t), "heard", "its step heard through the wall");
  assert.equal(howKnown(bot, zombie, t), null, "12m's rule for every other mob");
  assert.deepEqual(knownHostiles(bot, 27, "warden", t + 300).map((e) => e.id), [31], "the list the quiet way's trigger reads");
  // Its sound stale: unknown again.
  assert.equal(howKnown(bot, warden, t + WARDEN_HEARD_MS + 300), null);
  // The line (the knob off): 12m's rule for the warden too.
  hear("entity.warden.sniff", warden.position);
  mobKnownKnobs.wardenHeard = false;
  try {
    assert.equal(howKnown(bot, warden, Date.now() + 700), null);
  } finally {
    mobKnownKnobs.wardenHeard = true;
  }
});

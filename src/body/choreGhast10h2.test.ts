// Round 10h2 (docs/phases/10h2.md): ghastSand10h.itest's bridge (z9w-s3's end of a bridge one block wide over the lava
// sea, the ghast 56 off to the north firing every 3 s) passed in 10h and fell 4 of 4 on main: 14d's arrows made of the
// carried makings in the Nether (earlyGear.ts arrowsAnywhere) start early_gear at 0.3 s, a table set down beside the bot
// and 3 s of crafts; 13z's give-way of a quiet chore reads the floor one layer (blastThreat) or a hit's push over an edge
// within 5 (shotPushesOffEdge), and neither holds on the step at the bridge's end once the chore's table stands on the step
// beside it (two layers under the feet; the push along the bridge ends at the table), so the chore ran on to the first
// shot's hit, and its burst took the soul soil under the feet. Here, offline on the fixture 10h-z9w-bridge (the drill's
// blocks laid again, the fires out, the table where early_gear set it in the runs): the tick that cuts a quiet chore under the ghast's shot
// seen (reflexes.ts choreUnderGhast) and heard (choreUnderHeardGhast) where its burst takes the stand as 10h's hit back
// reads it (ghastHitBack.ts burstTakesTheStand), with the knob on and off (blastChoreKnobs.stand). The second leg: the table
// early_gear left on the step, dug by hand by 19g2's fetch before the program's next call (crafting.ts fetchLeftTableWhy, about
// 4 s, the hand held), the turn to the next shot heard waiting for the dig: the fetch waits while a ghast fires at the bot where
// its burst takes the stand (blastFloor.ts fetchUnderGhastWhy, blastChoreKnobs.fetch).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { normalizeDimension } from "../core/worldState";
import { FETCH_FIRING_MS, blastChoreKnobs, fetchUnderFire, fetchUnderGhastWhy, floorGivesWay, ghastShots } from "./blastFloor";
import { Mutex, type ActionContext } from "./context";
import { fetchLeftTableWhy, leftTableNear, leftTablesOf, noteLeftByCut } from "./crafting";
import { OPEN_HIT_KEEP, shotPushesOffEdge } from "./ghastDodge";
import { spanKnobs } from "./ghastBridge";
import { burstTakesTheStand } from "./ghastHitBack";
import { listenForSounds } from "./hearing";
import { forgetMobs } from "./mobKnown";
import { VANILLA, setPerception } from "./perception";
import { Reflexes, type ReflexHost } from "./reflexes";
import { shotSightKnobs, watchShots } from "./shotSight";
import { trackAttackers } from "./threats";
import { readSite, siteLookup } from "./testing/siteFixture";
import { siteBot, siteRegistry, siteWorld } from "./testing/siteWorld";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromString(state: string, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */
const AIR = BlockFor.fromString("minecraft:air", 0);
const STONE = BlockFor.fromString("minecraft:stone", 0);
const TABLE = BlockFor.fromString("minecraft:crafting_table", 0);

/** The blocks the drill lays again at the bridge's end (ghastSand10h.itest BRIDGE.restore, ghastHitBack.test's BRIDGE). */
const RESTORE: Record<string, string> = {
  "121,37,-169": "netherrack",
  "121,37,-168": "netherrack",
  "121,37,-164": "soul_sand",
  "121,38,-164": "soul_soil",
  "121,38,-163": "soul_sand",
  "121,39,-163": "soul_soil",
  "121,39,-162": "soul_sand"
};
const FIXTURE = readSite("10h-z9w-bridge");
const SITE = siteLookup(FIXTURE);
const BLOCKS = new Map(Object.entries(RESTORE).map(([k, name]) => [k, BlockFor.fromString(`minecraft:${name}`, 0)]));
/** The place of the drill: the bridge's end laid again, the fires out, air outside the box (the lava sea's air). */
const PLACE = (p: Vec3): Block => {
  const c = p.floored();
  const laid = BLOCKS.get(`${c.x},${c.y},${c.z}`);
  if (laid) return laid;
  const b = SITE(c) as unknown as Block | null;
  return !b || b.name === "fire" || b.name === "soul_fire" ? AIR : b;
};
/** early_gear's table in the runs on main (m-main-s3, 4 of 4 reps): on the step south of the bot, the push's way. */
const TABLE_AT = { x: 121, y: 40, z: -162 };
const WITH_TABLE = (p: Vec3): Block => {
  const c = p.floored();
  return c.x === TABLE_AT.x && c.y === TABLE_AT.y && c.z === TABLE_AT.z ? TABLE : PLACE(p);
};
/** A wide floor of stone at y 39 (the feet at 40): no drop, no weak layer, no lava. */
const FLAT = (p: Vec3): Block => (Math.floor(p.y) === 39 ? STONE : AIR);
const RESIST: Record<string, number> = { netherrack: 0.4, soul_sand: 0.5, soul_soil: 0.5, nether_bricks: 6, blackstone: 6, cobbled_deepslate: 6, magma_block: 0.5, stone: 6 };

/** The drill's stand: the step at the bridge's end (soul soil over soul sand, two layers); the ghast's place (its feet). */
const STEP = { x: 121.5, y: 40, z: -162.5 };
const GHAST = { x: 116.8, y: 34.9, z: -218.3 };

test("10h2: the place: at the bridge's end two layers under the feet (13z's first reading out); the push from the ghast over the edge (its second) only until the chore's table stands on the step; a drop of 20 or more beside the feet (10h's stand the burst takes) either way", () => {
  const resistance = (name: string): number => RESIST[name] ?? 0;
  const at = new Vec3(STEP.x, STEP.y, STEP.z);
  const eyes = new Vec3(GHAST.x, GHAST.y + 2.6, GHAST.z);
  const dir = at.offset(0, 0.9, 0).minus(eyes).normalize();
  for (const world of [PLACE, WITH_TABLE]) {
    assert.equal(floorGivesWay(world, resistance, at, 20), null);
    const bot = { entity: { position: at, onGround: true }, health: 20, blockAt: world } as unknown as Bot;
    assert.match(burstTakesTheStand(bot, null) ?? "", /^a drop of 20 or more \(or onto lava\) beside the feet$/);
    assert.equal(shotPushesOffEdge(bot, { dir }, OPEN_HIT_KEEP) !== null, world === PLACE, world === PLACE ? "no table: the push over the edge" : "the table: the push ends at it");
  }
});

// ---- the shot seen (choreUnderGhast; the open profile, the tick) ----------------------------------------------------

/** A fireball from the ghast's muzzle (4 out toward the bot) at the bot's middle, `flown` along its way. */
function fireballAt(target: { x: number; y: number; z: number }, from = GHAST, flown = 6): Entity {
  const middle = new Vec3(target.x, target.y + 0.9, target.z);
  const eyes = new Vec3(from.x, from.y + 2.6, from.z);
  const dir = middle.minus(eyes).normalize();
  return { id: 222681, name: "fireball", position: eyes.plus(dir.scaled(4 + flown)), velocity: dir.scaled(1.0) } as unknown as Entity;
}

/** A bot for the reflexes' tick on a place (choreGhast13z.test's tickBot), the entities given. */
function tickBot(at: { x: number; y: number; z: number }, entities: Record<number, Entity>, world: (p: Vec3) => Block): Bot {
  const emitter = new EventEmitter();
  const bot = Object.assign(emitter, {
    entity: { id: 1, name: "player", position: new Vec3(at.x, at.y, at.z), velocity: new Vec3(0, 0, 0), onGround: true, height: 1.8, width: 0.6, metadata: [], effects: {} },
    entities,
    registry: { effectsByName: {}, entitiesByName: {}, blocksByName: Object.fromEntries(Object.entries(RESIST).map(([name, r]) => [name, { resistance: r }])), itemsByName: {} },
    pathfinder: { setGoal: () => undefined, setMovements: () => undefined, stop: () => undefined, isMoving: () => false, goal: null, movements: {} },
    world: { getBlockStateId: () => null, raycast: () => null },
    health: 20,
    food: 20,
    oxygenLevel: 20,
    game: { dimension: "the_nether", minY: 0, height: 256 },
    heldItem: null,
    inventory: { items: () => [], slots: [] },
    blockAt: (p: Vec3) => world(p),
    getControlState: () => false,
    setControlState: () => undefined,
    clearControlStates: () => undefined,
    controlState: { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false }
  });
  return bot as unknown as Bot;
}

function hostFor(bot: Bot): ReflexHost {
  const activity = { fighting: false };
  return {
    bot,
    context: (signal: AbortSignal): ActionContext => ({ bot, signal, hand: new Mutex(), activity }),
    interrupt: () => false,
    busy: false,
    activity,
    addEvent: () => undefined,
    msSinceDamage: () => 60000
  };
}

type Internals = {
  tick(): Promise<void>;
  timer: NodeJS.Timeout | null;
  acting: boolean;
  current: { name: string; controller: AbortController } | null;
};

/** One tick with the chore `name` under way: why it was cut, or null. */
async function choreUnder(name: string, at: { x: number; y: number; z: number }, entities: Record<number, Entity>, world: (p: Vec3) => Block = PLACE): Promise<string | null> {
  const bot = tickBot(at, entities, world);
  const reflexes = new Reflexes(hostFor(bot));
  const r = reflexes as unknown as Internals;
  r.timer = setInterval(() => undefined, 60000);
  const controller = new AbortController();
  r.current = { name, controller };
  r.acting = true;
  try {
    await r.tick();
    return controller.signal.aborted ? String(controller.signal.reason) : null;
  } finally {
    r.current = null;
    r.acting = false;
    reflexes.stop();
    await reflexes.settled();
  }
}

const SAID = /^given way: a ghast's fireball \d+ blocks away coming at the bot .*; a chore under way where its burst takes the stand: a drop of 20 or more \(or onto lava\) beside the feet$/;
/** span1 (ghastBridge.ts): the bridge's end is a stand one block wide, and the ball has no stand off its line before it: hit back. */
const SPAN_SAID = /^given way: a ghast's fireball \d+ blocks away coming at the bot .*; on a stand one block wide over lava at .*: hit back \(no shield, no walk\)$/;

test("10h2: the tick: early_gear at the bridge's end, its table on the step, with the ghast's fireball coming gives way where its burst takes the stand; with the knob off (the line: 13z's two readings) it runs on", async () => {
  const was = { ...blastChoreKnobs };
  // span1 takes this place over (the bridge's end is one block wide): 10h2's readings are read with it off, as before it.
  const span = spanKnobs.on;
  spanKnobs.on = false;
  try {
    Object.assign(blastChoreKnobs, { giveWay: true, stand: true });
    assert.match((await choreUnder("early_gear", STEP, { 222681: fireballAt(STEP) }, WITH_TABLE)) ?? "", SAID);
    for (const chore of ["better_sword", "junk_out", "room", "nether_gold"]) assert.match((await choreUnder(chore, STEP, { 222681: fireballAt(STEP) }, WITH_TABLE)) ?? "", SAID, chore);
    // 9t2 (docs/phases/9t2.md): the line is 9t2's dead end off too; it reads the bridge's end as well (no cell aside).
    Object.assign(blastChoreKnobs, { stand: false, deadEnd: false });
    assert.equal(await choreUnder("early_gear", STEP, { 222681: fireballAt(STEP) }, WITH_TABLE), null, "the line: on through the shot");
    Object.assign(blastChoreKnobs, { giveWay: false, stand: true });
    assert.equal(await choreUnder("early_gear", STEP, { 222681: fireballAt(STEP) }, WITH_TABLE), null, "13z's knob off: no give-way at all");
  } finally {
    Object.assign(blastChoreKnobs, was);
    spanKnobs.on = span;
  }
});

test("span1: at the bridge's end (one block wide) the chore gives way to the span's hit back, whatever 10h2's and 13z's knobs", async () => {
  const was = { ...blastChoreKnobs };
  const span = spanKnobs.on;
  spanKnobs.on = true;
  try {
    for (const knobs of [{ giveWay: true, stand: true }, { giveWay: true, stand: false, deadEnd: false }, { giveWay: false, stand: true }]) {
      Object.assign(blastChoreKnobs, was, knobs);
      assert.match((await choreUnder("early_gear", STEP, { 222681: fireballAt(STEP) }, WITH_TABLE)) ?? "", SPAN_SAID, JSON.stringify(knobs));
      assert.match((await choreUnder("early_gear", STEP, { 222681: fireballAt(STEP) })) ?? "", SPAN_SAID, `${JSON.stringify(knobs)}, no table`);
    }
  } finally {
    Object.assign(blastChoreKnobs, was);
    spanKnobs.on = span;
  }
});

test("10h2: the tick: before the table stands, 13z's push reading gives way already, with the knob on and off (its words unchanged)", async () => {
  const was = { ...blastChoreKnobs };
  const span = spanKnobs.on;
  spanKnobs.on = false;
  try {
    for (const stand of [true, false]) {
      Object.assign(blastChoreKnobs, { giveWay: true, stand });
      assert.match((await choreUnder("early_gear", STEP, { 222681: fireballAt(STEP) })) ?? "", /^given way: a ghast's fireball \d+ blocks away coming at the bot .*; a chore under way where its hit's push carries the bot over a deadly edge within 5$/, `stand ${stand}`);
    }
  } finally {
    Object.assign(blastChoreKnobs, was);
    spanKnobs.on = span;
  }
});

test("10h2: the tick: on a wide floor a chore goes on under the ghast's shot; at the bridge's end with nothing coming it goes on", async () => {
  const was = { ...blastChoreKnobs };
  try {
    Object.assign(blastChoreKnobs, { giveWay: true, stand: true });
    const flat = { x: 0.5, y: 40, z: 0.5 };
    const from = { x: flat.x - 4.7, y: flat.y - 5.1, z: flat.z - 55.8 };
    assert.equal(await choreUnder("early_gear", flat, { 222681: fireballAt(flat, from) }, FLAT), null, "a wide floor: on");
    assert.equal(await choreUnder("early_gear", STEP, {}), null, "nothing about: on");
  } finally {
    Object.assign(blastChoreKnobs, was);
  }
});

// ---- the shot heard (choreUnderHeardGhast; the vanilla profile, the drill's: the fireball out of the view) ------------

/** The fixture as the client's world, the bridge's end laid again, the fires out, the table on the step; a bot at the step facing south. */
function heardScene(): { bot: Bot; client: EventEmitter; entities: Record<number, Entity> } {
  const world = siteWorld(FIXTURE, () => "minecraft:air", 2);
  const reg = siteRegistry as unknown as { blocksByName: Record<string, { defaultState: number }> };
  for (const [k, name] of Object.entries(RESTORE)) {
    const [x, y, z] = k.split(",").map(Number);
    world.setBlockStateId(new Vec3(x, y, z), reg.blocksByName[name].defaultState);
  }
  world.setBlockStateId(new Vec3(TABLE_AT.x, TABLE_AT.y, TABLE_AT.z), reg.blocksByName.crafting_table.defaultState);
  const K = FIXTURE.kept;
  const fires = new Set(FIXTURE.palette.map((s, i) => (s.startsWith("minecraft:fire") || s.startsWith("minecraft:soul_fire") ? i : -1)).filter((i) => i >= 0));
  for (const [y, z, runs] of FIXTURE.rows) for (const [dx, length, i] of runs) if (fires.has(i)) for (let k = 0; k < length; k++) world.setBlockStateId(new Vec3(K.x0 + dx + k, y, z), 0);
  const at = new Vec3(STEP.x, STEP.y, STEP.z);
  const { on: _on, ...base } = siteBot(world, at) as unknown as Record<string, unknown>;
  const client = new EventEmitter();
  const emitter = new EventEmitter();
  const entities: Record<number, Entity> = {};
  // Facing south (yaw pi), away from the ghast to the north: the drill's look as early_gear's table and crafts keep it.
  const self = { id: 1, name: "player", type: "player", username: "Test10h2", position: at.clone(), velocity: new Vec3(0, 0, 0), onGround: true, height: 1.8, width: 0.6, eyeHeight: 1.62, yaw: Math.PI, pitch: 0, metadata: [], effects: {} };
  entities[1] = self as unknown as Entity;
  const bot = Object.assign(emitter, base, {
    entity: self,
    entities,
    username: "Test10h2",
    health: 20,
    food: 20,
    heldItem: null,
    usingHeldItem: false,
    game: { dimension: "the_nether", serverViewDistance: 10, minY: -64, height: 384 },
    inventory: { items: () => [], slots: [] },
    pathfinder: { isMoving: () => false },
    controlState: { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false },
    _client: client,
    look: async () => undefined,
    lookAt: async () => undefined
  }) as unknown as Bot;
  setPerception(bot, VANILLA);
  listenForSounds(bot);
  trackAttackers(bot);
  forgetMobs(bot);
  watchShots(bot);
  return { bot, client, entities };
}

function heardUnder(): { why: string; t: number } | null {
  const s = heardScene();
  const activity = { fighting: false };
  const host: ReflexHost = { bot: s.bot, context: (signal: AbortSignal): ActionContext => ({ bot: s.bot, signal, hand: new Mutex(), activity }) as ActionContext, interrupt: () => false, busy: false, activity, addEvent: () => undefined, msSinceDamage: () => 60000 };
  const r = new Reflexes(host) as unknown as { choreUnderHeardGhast(): { why: string; t: number } | null };
  const ghastAt = new Vec3(GHAST.x, GHAST.y, GHAST.z);
  s.entities[51] = { id: 51, name: "ghast", type: "hostile", position: ghastAt.clone(), velocity: new Vec3(0, 0, 0), height: 4, width: 4, metadata: [], isValid: true } as unknown as Entity;
  s.client.emit("world_event", { effectId: 1016, location: ghastAt.floored(), data: 0, global: false });
  return r.choreUnderHeardGhast();
}

test("10h2: the shot heard out of the view (the drill's): a quiet chore at the bridge's end, its table on the step, gives way where its burst takes the stand; with the knob off (the line) not", () => {
  const was = { ...blastChoreKnobs };
  const sightWas = { ...shotSightKnobs };
  try {
    Object.assign(blastChoreKnobs, { giveWay: true, stand: true });
    shotSightKnobs.turnBeside = true;
    const heard = heardUnder();
    assert.match(heard?.why ?? "", /^a ghast's shot heard 5\d blocks away \(its fireball out of the view\); a chore under way where its burst takes the stand: a drop of 20 or more \(or onto lava\) beside the feet$/);
    assert.ok(heard && Math.abs(heard.t - Date.now()) < 1000, "the shot's time, for the turn again");
    // 9t2 (docs/phases/9t2.md): the line is 9t2's dead end off too; it reads the bridge's end as well (no cell aside).
    Object.assign(blastChoreKnobs, { stand: false, deadEnd: false });
    assert.equal(heardUnder(), null, "the line: 20c4's two readings only, neither holds at the bridge's end");
  } finally {
    Object.assign(blastChoreKnobs, was);
    Object.assign(shotSightKnobs, sightWas);
  }
});

// ---- the second leg: 19g2's fetch of the table early_gear left (crafting.ts fetchLeftTableWhy) -----------------------

const STAND_WORDS = "a drop of 20 or more (or onto lava) beside the feet";

test("10h2: the fetch under a ghast's fire, pure: a shot seen within 5 s or heard, and a stand its burst takes; else (or the knob off) none of it", () => {
  assert.equal(fetchUnderFire(1200, false, STAND_WORDS, true), `a ghast firing at the bot (its shot seen 1.2 s ago) where its burst takes the stand: ${STAND_WORDS}`);
  assert.equal(fetchUnderFire(null, true, STAND_WORDS, true), `a ghast firing at the bot (its shot heard) where its burst takes the stand: ${STAND_WORDS}`);
  assert.match(fetchUnderFire(FETCH_FIRING_MS + 1, true, "lava beside the feet", true) ?? "", /\(its shot heard\) where its burst takes the stand: lava beside the feet$/);
  assert.equal(fetchUnderFire(FETCH_FIRING_MS + 1, false, STAND_WORDS, true), null, "the last shot 5 s ago: the ghast lost the bot");
  assert.equal(fetchUnderFire(null, false, STAND_WORDS, true), null, "no shot");
  assert.equal(fetchUnderFire(500, true, null, true), null, "a stand its burst does not take: fetched (the line's)");
  assert.equal(fetchUnderFire(500, true, STAND_WORDS, false), null, "the knob off: the line's");
});

test("10h2: the fetch under a ghast's fire on the bot: the shot seen coming at the bridge's end (the open profile, ghastShots notes it) holds it 5 s; a wide floor not", () => {
  const was = { ...blastChoreKnobs };
  try {
    Object.assign(blastChoreKnobs, { fetch: true });
    const bot = tickBot(STEP, { 222681: fireballAt(STEP) }, WITH_TABLE);
    assert.equal(fetchUnderGhastWhy(bot), null, "no shot noted yet");
    const now = Date.now();
    assert.equal(ghastShots(bot, now).length, 1, "the fireball coming at the bot");
    assert.equal(fetchUnderGhastWhy(bot, now + 2000), `a ghast firing at the bot (its shot seen 2.0 s ago) where its burst takes the stand: ${STAND_WORDS}`);
    assert.equal(fetchUnderGhastWhy(bot, now + FETCH_FIRING_MS + 1), null, "5 s on");
    blastChoreKnobs.fetch = false;
    assert.equal(fetchUnderGhastWhy(bot, now + 2000), null, "the line");
    blastChoreKnobs.fetch = true;
    const flat = tickBot(STEP, { 222681: fireballAt(STEP) }, FLAT);
    assert.equal(ghastShots(flat, now).length, 1);
    assert.equal(fetchUnderGhastWhy(flat, now + 2000), null, "a wide floor: fetched as before");
  } finally {
    Object.assign(blastChoreKnobs, was);
  }
});

test("10h2: the drill's case: the table early_gear left on the step, a ghast's shot heard out of the view: 19g2's fetch waits (nothing dug, the note kept), and early_gear's view has no table to fetch; the knob off: both as the line", async () => {
  const was = { ...blastChoreKnobs };
  try {
    Object.assign(blastChoreKnobs, { fetch: true });
    const s = heardScene();
    const ghastAt = new Vec3(GHAST.x, GHAST.y, GHAST.z);
    s.entities[51] = { id: 51, name: "ghast", type: "hostile", position: ghastAt.clone(), velocity: new Vec3(0, 0, 0), height: 4, width: 4, metadata: [], isValid: true } as unknown as Entity;
    s.client.emit("world_event", { effectId: 1016, location: ghastAt.floored(), data: 0, global: false });
    assert.equal(fetchUnderGhastWhy(s.bot), `a ghast firing at the bot (its shot heard) where its burst takes the stand: ${STAND_WORDS}`);
    noteLeftByCut(s.bot, TABLE_AT, normalizeDimension(s.bot.game.dimension));
    // 20d2's gold first (netherGold.ts goldFirstWhy) looks for a table at hand: none in the scene's finder (no golden helmet wanted).
    // The run's armour on (z9w-s3's, the drill's kit): 7x's danger rule (cook.ts backUnsafe) lets a ghast 56 off be then; in no
    // armour its gathering rule holds the fetch already for a ghast in sight within 64 (gearDanger.ts gatherDanger).
    const slots: Array<{ name: string; count: number } | null> = new Array(46).fill(null);
    for (const [i, name] of [[5, "iron_helmet"], [6, "iron_chestplate"], [7, "iron_leggings"], [8, "iron_boots"]] as const) slots[i] = { name, count: 1 };
    Object.assign(s.bot, { findBlock: () => null, inventory: { items: () => [], slots } });
    const ctx = { bot: s.bot, signal: new AbortController().signal, hand: new Mutex(), activity: { fighting: false }, report: () => undefined } as unknown as ActionContext;
    const got = await fetchLeftTableWhy(ctx, "before mc.place");
    assert.deepEqual(got, { words: null, why: `a ghast firing at the bot (its shot heard) where its burst takes the stand: ${STAND_WORDS}` });
    assert.deepEqual(leftTablesOf(s.bot).map((l) => l.at), [TABLE_AT], "still noted: fetched once the ghast stops");
    // 19g3's view (early_gear's quiet fetch): as the fetch reads it, no table to fetch now.
    assert.equal(leftTableNear(s.bot, true), null);
    blastChoreKnobs.fetch = false;
    assert.equal(fetchUnderGhastWhy(s.bot), null, "the line: the fetch goes on to its way and dig");
    assert.deepEqual(leftTableNear(s.bot, true)?.at, TABLE_AT, "the line: early_gear's view has the table to fetch");
  } finally {
    Object.assign(blastChoreKnobs, was);
  }
});

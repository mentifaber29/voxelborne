// Round 9t2 (docs/phases/9t2.md): ghastDeadEnd9t.itest's turns (z9p-s4's dead end on the lava sea's west shore, the ghast 33 off
// over the sea firing every 3 s, the bot between programs) died 3 of 8 on main: 14d's arrows made of the carried makings in the
// Nether (earlyGear.ts arrowsAnywhere) start early_gear at the dead end 0.27 s into the drill, before the ghast's first shot,
// its hand held and its window open. A quiet chore gives way to a ghast's shot only by 13z's readings (the floor one layer a
// burst takes, a hit's push over a deadly edge within 5), 10h2's (lava or a deadly drop beside the feet) and 8c's hurt: none
// holds at the dead end (a wide floor of netherrack, the lava stream 2 north, the sea 4 east, no edge on the ghast's far side),
// so the chore ran on to the first hit, the bot standing in the ghast's sight, and the bursts there let the lava in. 9t's answer
// at the dead end is ghast_away's walk out of its sight (ghastDodge.ts ghastAwayWanted: no cell aside clear of fire, lava and
// drops). Here, offline on the fixture 9t-z9p-ghast as the drill lays it (the craters filled, the death's fires in the wedge
// out): the tick that cuts a quiet chore under the ghast's shot seen (reflexes.ts choreUnderGhast) and heard
// (choreUnderHeardGhast) where no cell aside is clear (choreAtDeadEnd, blastChoreKnobs.deadEnd), with the knob on and off.
// Then shoot_ghast's draw (13o, ghastBow.ts ballDueWhy) under the shot heard whose fireball is not seen yet: the give-way left the
// head free and the draw began before the turn brought the fireball into the view (ghastBowKnobs.heardDue).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { blastChoreKnobs, floorGivesWay } from "./blastFloor";
import { Mutex, type ActionContext } from "./context";
import { ballDueWhy, ghastBowKnobs } from "./ghastBow";
import { OPEN_HIT_KEEP, asideCells, shotPushesOffEdge } from "./ghastDodge";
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
const NETHERRACK = BlockFor.fromString("minecraft:netherrack", 0);
const STONE = BlockFor.fromString("minecraft:stone", 0);

const FIXTURE = readSite("9t-z9p-ghast");
const SITE = siteLookup(FIXTURE);
/** ghastDeadEnd9t.itest's CRATER: the bursts' craters at the dead end, filled as the floor was when the bot came. */
const crater = (x: number, y: number, z: number): boolean => (y === 36 && x >= 1706 && x <= 1709 && z >= 1462 && z <= 1464) || (x === 1709 && y === 35 && z === 1463);
/** ghastDeadEnd9t.itest's WEDGE: the death's fires in it out. */
const inWedge = (x: number, y: number, z: number): boolean => x >= 1688 && x <= 1713 && y >= 32 && y <= 40 && z >= 1460 && z <= 1480;
/** The drill's place: the fixture with the craters filled and the wedge's fires out, netherrack outside the box. */
const PLACE = (p: Vec3): Block => {
  const c = p.floored();
  const b = SITE(c) as unknown as Block | null;
  if (!b) return NETHERRACK;
  if (crater(c.x, c.y, c.z) && b.boundingBox !== "block") return NETHERRACK;
  if (/fire/.test(b.name) && inWedge(c.x, c.y, c.z)) return AIR;
  return b;
};
/** A wide floor of stone at y 39 (the feet at 40): every cell aside clear. */
const FLAT = (p: Vec3): Block => (Math.floor(p.y) === 39 ? STONE : AIR);
const RESIST: Record<string, number> = { netherrack: 0.4, gravel: 0.6, soul_sand: 0.5, blackstone: 6, magma_block: 0.5, stone: 6, basalt: 4.2 };

/** The drill's DEAD_END (the bot's feet) and GHAST_AT (the ghast's feet, its eyes 2.6 up). */
const DEAD_END = { x: 1707.9, y: 37, z: 1463.5 };
const GHAST = { x: 1740.5, y: 33, z: 1459.5 };

test("9t2: the dead end: none of the give-way's readings before this round holds (the floor holds a burst, no edge within 5 from the ghast's side, no lava or deadly drop beside the feet); no cell aside from the ghast's shot is clear (9t's ghast_away there)", () => {
  const resistance = (name: string): number => RESIST[name] ?? 0;
  const at = new Vec3(DEAD_END.x, DEAD_END.y, DEAD_END.z);
  const eyes = new Vec3(GHAST.x, GHAST.y + 2.6, GHAST.z);
  const dir = at.offset(0, 0.9, 0).minus(eyes).normalize();
  assert.equal(floorGivesWay(PLACE, resistance, at, 20), null, "13z's floor");
  const bot = tickBot(DEAD_END, {}, PLACE);
  assert.equal(shotPushesOffEdge(bot, { dir }, OPEN_HIT_KEEP), null, "13z's push over an edge within 5");
  assert.equal(burstTakesTheStand(bot, null), null, "10h2's stand");
  assert.deepEqual(asideCells(bot, { from: eyes, dir }), [], "no cell aside clear of fire, lava and drops");
  const flat = tickBot({ x: 0.5, y: 40, z: 0.5 }, {}, FLAT);
  assert.ok(asideCells(flat, { from: new Vec3(33, 38.6, -4), dir: new Vec3(-32.5, 2.3, 4.5).normalize() }).length > 0, "a wide floor: cells aside");
});

// ---- the shot seen (choreUnderGhast; the open profile, the tick) ----------------------------------------------------

/** A fireball from the ghast's muzzle (4 out toward the bot) at the bot's middle, `flown` along its way. */
function fireballAt(target: { x: number; y: number; z: number }, from = GHAST, flown = 6): Entity {
  const middle = new Vec3(target.x, target.y + 0.9, target.z);
  const eyes = new Vec3(from.x, from.y + 2.6, from.z);
  const dir = middle.minus(eyes).normalize();
  return { id: 222681, name: "fireball", position: eyes.plus(dir.scaled(4 + flown)), velocity: dir.scaled(1.0) } as unknown as Entity;
}

/** A bot for the reflexes' tick on a place (choreGhast10h2.test's tickBot), the entities given. */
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

const SAID = /^given way: a ghast's fireball \d+ blocks away coming at the bot .*; a chore under way where no cell aside is clear of fire, lava and drops$/;

test("9t2: the tick: early_gear at the dead end with the ghast's fireball coming gives way where no cell aside is clear; with the knob off (the line) it runs on", async () => {
  const was = { ...blastChoreKnobs };
  try {
    Object.assign(blastChoreKnobs, { giveWay: true, stand: true, deadEnd: true });
    assert.match((await choreUnder("early_gear", DEAD_END, { 222681: fireballAt(DEAD_END) })) ?? "", SAID);
    for (const chore of ["better_sword", "junk_out", "room", "nether_gold"]) assert.match((await choreUnder(chore, DEAD_END, { 222681: fireballAt(DEAD_END) })) ?? "", SAID, chore);
    blastChoreKnobs.deadEnd = false;
    assert.equal(await choreUnder("early_gear", DEAD_END, { 222681: fireballAt(DEAD_END) }), null, "the line: on through the shot");
    Object.assign(blastChoreKnobs, { giveWay: false, deadEnd: true });
    assert.equal(await choreUnder("early_gear", DEAD_END, { 222681: fireballAt(DEAD_END) }), null, "13z's knob off: no give-way at all");
  } finally {
    Object.assign(blastChoreKnobs, was);
  }
});

test("9t2: the tick: on a wide floor a chore goes on under the ghast's shot; at the dead end with nothing coming it goes on", async () => {
  const was = { ...blastChoreKnobs };
  try {
    Object.assign(blastChoreKnobs, { giveWay: true, stand: true, deadEnd: true });
    const flat = { x: 0.5, y: 40, z: 0.5 };
    const from = { x: flat.x + 32.6, y: flat.y - 4, z: flat.z - 4 };
    assert.equal(await choreUnder("early_gear", flat, { 222681: fireballAt(flat, from) }, FLAT), null, "a wide floor: on");
    assert.equal(await choreUnder("early_gear", DEAD_END, {}), null, "nothing about: on");
  } finally {
    Object.assign(blastChoreKnobs, was);
  }
});

// ---- the shot heard (choreUnderHeardGhast; the vanilla profile, the drill's: the fireball out of the view) ------------

/** The fixture as the client's world as the drill lays it; a bot at the dead end facing west (the drill's tp, yaw 90), the ghast behind it. */
function heardScene(): { bot: Bot; client: EventEmitter; entities: Record<number, Entity> } {
  const world = siteWorld(FIXTURE, () => "minecraft:netherrack", 2);
  const reg = siteRegistry as unknown as { blocksByName: Record<string, { defaultState: number }> };
  const K = FIXTURE.kept;
  for (let x = K.x0; x <= K.x1; x++) {
    for (let y = K.y0; y <= K.y1; y++) {
      for (let z = K.z0; z <= K.z1; z++) {
        if (!crater(x, y, z) && !inWedge(x, y, z)) continue;
        const want = PLACE(new Vec3(x, y, z));
        if (want.name !== (SITE(new Vec3(x, y, z)) as unknown as Block | null)?.name) world.setBlockStateId(new Vec3(x, y, z), reg.blocksByName[want.name].defaultState);
      }
    }
  }
  const at = new Vec3(DEAD_END.x, DEAD_END.y, DEAD_END.z);
  const { on: _on, ...base } = siteBot(world, at) as unknown as Record<string, unknown>;
  const client = new EventEmitter();
  const emitter = new EventEmitter();
  const entities: Record<number, Entity> = {};
  const self = { id: 1, name: "player", type: "player", username: "Test9t2", position: at.clone(), velocity: new Vec3(0, 0, 0), onGround: true, height: 1.8, width: 0.6, eyeHeight: 1.62, yaw: Math.PI / 2, pitch: 0, metadata: [], effects: {} };
  entities[1] = self as unknown as Entity;
  const bot = Object.assign(emitter, base, {
    entity: self,
    entities,
    username: "Test9t2",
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

test("9t2: the shot heard out of the view (the drill's): a quiet chore at the dead end gives way where no cell aside is clear; with the knob off (the line: 20c4's and 10h2's readings) not", () => {
  const was = { ...blastChoreKnobs };
  const sightWas = { ...shotSightKnobs };
  try {
    Object.assign(blastChoreKnobs, { giveWay: true, stand: true, deadEnd: true });
    shotSightKnobs.turnBeside = true;
    const heard = heardUnder();
    assert.match(heard?.why ?? "", /^a ghast's shot heard 3\d blocks away \(its fireball out of the view\); a chore under way where no cell aside is clear of fire, lava and drops$/);
    assert.ok(heard && Math.abs(heard.t - Date.now()) < 1000, "the shot's time, for the turn again");
    blastChoreKnobs.deadEnd = false;
    assert.equal(heardUnder(), null, "the line: none of the readings holds at the dead end");
  } finally {
    Object.assign(blastChoreKnobs, was);
    Object.assign(shotSightKnobs, sightWas);
  }
});

test("9t2: shoot_ghast's draw under the shot heard (its fireball out of the view, the drill's): a fireball due (ghastBowKnobs.heardDue); with the knob off (the line, 13o's rule) none due", () => {
  const was = { ...ghastBowKnobs };
  try {
    const s = heardScene();
    const ghastAt = new Vec3(GHAST.x, GHAST.y, GHAST.z);
    s.entities[51] = { id: 51, name: "ghast", type: "hostile", position: ghastAt.clone(), velocity: new Vec3(0, 0, 0), height: 4, width: 4, metadata: [], isValid: true } as unknown as Entity;
    assert.equal(ballDueWhy(s.bot), null, "no shot heard: none due");
    s.client.emit("world_event", { effectId: 1016, location: ghastAt.floored(), data: 0, global: false });
    ghastBowKnobs.heardDue = true;
    assert.match(ballDueWhy(s.bot) ?? "", /^a ghast's shot heard 3\d off, its fireball unseen$/);
    ghastBowKnobs.heardDue = false;
    assert.equal(ballDueWhy(s.bot), null, "the line: a fireball not seen is not due");
  } finally {
    Object.assign(ghastBowKnobs, was);
  }
});

// Round 13z (docs/phases/13z.md): z13j-s1 (the line df303ec1, server 1, 177.8 min, "tried to swim in lava"). On the end of
// its own given-up lava bridge, one block of netherrack wide 21 over the lava sea, a ghast 35 off firing every 3 s:
// firm_ground found no floor that holds within 7 and stepped the bot 3.8 along the bridge off the first burst; early_gear
// then set a table down and crafted a stone pickaxe, and the ghast's next shot came with nothing to answer it (a quiet chore
// gave way only to a hurt or a mob at hand); the hit's burst took the bridge and threw the bot 3.4 off its side into the
// lava. Here, offline on the fixture 13z-z13j-s1-pier (a copy of server 1's world after the death; the bridge's three blocks
// the burst took laid again, the fires out): the place as firm_ground reads it, and the reflex tick that cuts a quiet chore
// under the ghast's shot (reflexes.ts choreUnderGhast), with the knob on and off.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { blastChoreKnobs, floorGivesWay, standsNear } from "./blastFloor";
import { Mutex, type ActionContext } from "./context";
import { nearestOnLine } from "./fireball";
import { offBurstCells, offBurstKnobs } from "./ghastHitBack";
import { Reflexes, type ReflexHost } from "./reflexes";
import { readSite, siteLookup } from "./testing/siteFixture";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromString(state: string, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */
const NETHERRACK = BlockFor.fromString("minecraft:netherrack", 0);
const AIR = BlockFor.fromString("minecraft:air", 0);
const STONE = BlockFor.fromString("minecraft:stone", 0);

const SITE = siteLookup(readSite("13z-z13j-s1-pier"));
/** The bridge's two blocks and its pillar's top the burst took (162 to 164 at y 52; 165 to 167 stand in the fixture). */
const TAKEN = new Set(["162,52,-1074", "163,52,-1074", "164,52,-1074"]);
/** The place before the burst: the taken blocks laid again, the fires out; air outside the box (the lava sea's air). */
const PLACE = (p: Vec3): Block => {
  const c = p.floored();
  if (TAKEN.has(`${c.x},${c.y},${c.z}`)) return NETHERRACK;
  const b = SITE(c) as unknown as Block | null;
  return !b || b.name === "fire" ? AIR : b;
};
/** A wide floor of stone at y 63 (the feet at 64): no drop, no weak layer. */
const FLAT = (p: Vec3): Block => (Math.floor(p.y) === 63 ? STONE : AIR);
const RESIST: Record<string, number> = { netherrack: 0.4, basalt: 4.2, blackstone: 6, magma_block: 0.5, gravel: 0.6, glowstone: 0.3, stone: 6 };
const resistance = (name: string): number => RESIST[name] ?? 0;

/** firm_ground's start (the end of the bridge) and its step off the first burst (163.5). */
const END = { x: 167.3, y: 53, z: -1073.5 };
const STEPPED = { x: 163.5, y: 53, z: -1073.5 };
/** The bridge's root: the top of the pillar the bot built on the end of the bridge under it (two layers and more). */
const ROOT = { x: 162.5, y: 53, z: -1073.5 };
/** The run's ghast at the hit. */
const GHAST = { x: 150.6, y: 45.4, z: -1096.7 };

test("13z: the place: on the bridge one layer of netherrack over the lava 21 below; within 7 no stand that holds, the delta's basalt beyond (10 and more off, 3 to 4 down)", () => {
  for (const at of [END, STEPPED]) {
    const floor = floorGivesWay(PLACE, resistance, at, 20);
    assert.ok(floor, `a weak floor at ${JSON.stringify(at)}`);
    assert.equal(floor.lava, true);
    assert.equal(floor.fall, 21);
    assert.deepEqual(floor.names, ["netherrack"]);
    assert.equal(standsNear(PLACE, resistance, at, 20, null, () => false).length, 0, "within 7: none (the run's 0 stands)");
  }
  const far = standsNear(PLACE, resistance, END, 20, null, () => false, { look: 10 });
  assert.ok(far.length > 0 && far.every((s) => s.cell.x >= 176), far.map((s) => String(s.cell)).join(" "));
  // The root's floor is more than one layer (the pillar), but a drop of 21 beside it on three sides.
  assert.equal(floorGivesWay(PLACE, resistance, ROOT, 20), null);
});

/** A ghast at the run's place, its charge flag up (metadata 16), its eyes in sight of the bot. */
function chargingGhast(): Entity {
  const metadata: unknown[] = [];
  metadata[16] = true;
  return { id: 26875, name: "ghast", height: 4, position: new Vec3(GHAST.x, GHAST.y, GHAST.z), velocity: new Vec3(0, 0, 0), metadata } as unknown as Entity;
}

/** A fireball from the ghast's muzzle (4 out toward the bot) at the bot's middle, `flown` along its way. */
function fireballAt(target: { x: number; y: number; z: number }, flown = 6): Entity {
  const middle = new Vec3(target.x, target.y + 0.9, target.z);
  const eyes = new Vec3(GHAST.x, GHAST.y + 2.6, GHAST.z);
  const dir = middle.minus(eyes).normalize();
  return { id: 26939, name: "fireball", position: eyes.plus(dir.scaled(4 + flown)), velocity: dir.scaled(1.0) } as unknown as Entity;
}

/** A bot for the reflexes' tick on a place (ghastRim11n.test's tickBot), the entities given. */
function tickBot(at: { x: number; y: number; z: number }, entities: Record<number, Entity>, world: (p: Vec3) => Block = PLACE): Bot {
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

test("13z: the tick: early_gear on the bridge with the ghast charging is cut for firm_ground; with the knob off (the line) it runs on", async () => {
  const was = blastChoreKnobs.giveWay;
  try {
    blastChoreKnobs.giveWay = true;
    assert.match((await choreUnder("early_gear", STEPPED, { 26875: chargingGhast() })) ?? "", /^given way: firm_ground: a ghast 27 blocks away charging at the bot .*; the floor under the feet one layer of netherrack over lava 21 below$/);
    assert.match((await choreUnder("early_gear", STEPPED, { 26939: fireballAt(STEPPED) })) ?? "", /^given way: firm_ground: a ghast's fireball \d+ blocks away coming at the bot/);
    for (const chore of ["better_sword", "junk_out", "room"]) assert.match((await choreUnder(chore, END, { 26875: chargingGhast() })) ?? "", /^given way: firm_ground: /, chore);
    blastChoreKnobs.giveWay = false;
    assert.equal(await choreUnder("early_gear", STEPPED, { 26875: chargingGhast() }), null, "the line: on through the shot");
    assert.equal(await choreUnder("early_gear", STEPPED, { 26939: fireballAt(STEPPED) }), null, "the line: on through the shot");
  } finally {
    blastChoreKnobs.giveWay = was;
  }
});

test("13z: the tick: on the bridge's root (a floor that holds, the drop beside it) a fireball coming cuts the chore by its push (11n's reading); a charge alone does not", async () => {
  const was = blastChoreKnobs.giveWay;
  try {
    blastChoreKnobs.giveWay = true;
    assert.match((await choreUnder("early_gear", ROOT, { 26939: fireballAt(ROOT) })) ?? "", /^given way: a ghast's fireball .*; a chore under way where its hit's push carries the bot over a deadly edge within 5$/);
    assert.equal(await choreUnder("early_gear", ROOT, { 26875: chargingGhast() }), null);
  } finally {
    blastChoreKnobs.giveWay = was;
  }
});

test("13z: the tick: on a wide floor that holds a chore goes on under the ghast's shot; with nothing about it goes on", async () => {
  const was = blastChoreKnobs.giveWay;
  try {
    blastChoreKnobs.giveWay = true;
    const flat = { x: 0.5, y: 64, z: 0.5 };
    // The ghast 35 off to the north-west and below, as the run's.
    const ghastAt = { x: flat.x - 12.9, y: flat.y - 7.6, z: flat.z - 23.2 };
    const middle = new Vec3(flat.x, flat.y + 0.9, flat.z);
    const eyes = new Vec3(ghastAt.x, ghastAt.y + 2.6, ghastAt.z);
    const dir = middle.minus(eyes).normalize();
    const ball = { id: 26939, name: "fireball", position: eyes.plus(dir.scaled(10)), velocity: dir.scaled(1.0) } as unknown as Entity;
    assert.equal(await choreUnder("early_gear", flat, { 26939: ball }, FLAT), null, "a wide floor: on");
    assert.equal(await choreUnder("early_gear", STEPPED, {}), null, "nothing about: on");
  } finally {
    blastChoreKnobs.giveWay = was;
  }
});

// ---- the drill's second finding: the step off the burst at the bridge's end -----------------------------------------

test("13z: at the bridge's end the step off the burst goes one block further (the cell 3 along lies under 2.5 off the line); with the knob off none", () => {
  const was = offBurstKnobs.further;
  try {
    for (const ghast of [GHAST, { x: 152.7, y: 47.9, z: -1093.3 }]) {
      const at = new Vec3(167.5, 53, -1073.5);
      const bot = { entity: { position: at }, entities: {}, blockAt: (p: Vec3) => PLACE(p) } as unknown as Bot;
      const from = new Vec3(ghast.x, ghast.y + 2, ghast.z);
      const shot = { from, dir: at.offset(0, 0.9, 0).minus(from).normalize() };
      offBurstKnobs.further = false;
      assert.deepEqual(offBurstCells(bot, shot), [], "the line: none");
      offBurstKnobs.further = true;
      const cells = offBurstCells(bot, shot);
      assert.deepEqual(cells.map((c) => [c.x, c.y, c.z]), [[163, 53, -1074]], JSON.stringify(ghast));
      assert.ok(nearestOnLine(shot.from, shot.dir, cells[0].offset(0.5, 0.9, 0.5)).distance > 3, "off the line");
      // Elsewhere on the bridge the cell 3 along is off the line already: the same as the line's.
      const mid = new Vec3(163.5, 53, -1073.5);
      const midBot = { entity: { position: mid }, entities: {}, blockAt: (p: Vec3) => PLACE(p) } as unknown as Bot;
      const midShot = { from, dir: mid.offset(0, 0.9, 0).minus(from).normalize() };
      assert.deepEqual(offBurstCells(midBot, midShot).map((c) => [c.x, c.y, c.z]), [[166, 53, -1074]]);
    }
  } finally {
    offBurstKnobs.further = was;
  }
});

// Round 11n (docs/phases/11n.md): z10z-s1 (the line 30c6392, server 1, 181.7 min, "tried to swim in lava"). On a ridge of
// netherrack 45 over a lava lake, a ghast to the north-east firing every 3 s: ghast_away walked the bot back along its way to
// the ridge's tip (-1279.5, 74, -2271.7), still in the ghast's sight; a meal began there and held the reflexes while the next
// shot came; its hit and burst threw the bot over the ridge's side, 47.7 down into the lava. Here, offline on the fixture
// 11n-z10z-rim (read on server 1 after the death; the stand's floor the last burst took laid again, its fires out): the push
// at the tip and 8 north of it, the way back's stands (ghastDodge.ts backStandClear), the meal's cut (shotCutsMeal) and the
// reflex tick that cuts a meal for it and steps aside.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import type { Movements } from "mineflayer-pathfinder";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { Mutex, type ActionContext } from "./context";
import { pushCarriesOver } from "./fightEdge";
import { backAlongTrail, fireClearMovements, trailClearOfFire } from "./ghastAway";
import { OPEN_HIT_KEEP, backStandClear, shotCutsMeal } from "./ghastDodge";
import { OPEN, VANILLA, setPerception } from "./perception";
import { Reflexes, type ReflexHost } from "./reflexes";
import { shotSightKnobs } from "./shotSight";
import { readSite, siteLookup } from "./testing/siteFixture";
import { siteBot, siteWorld } from "./testing/siteWorld";

/* eslint-disable @typescript-eslint/no-require-imports */
const BlockFor = require("prismarine-block")("1.21.11") as { fromString(state: string, biome: number): Block };
/* eslint-enable @typescript-eslint/no-require-imports */
const NETHERRACK = BlockFor.fromString("minecraft:netherrack", 0);
const AIR = BlockFor.fromString("minecraft:air", 0);

const RIM = siteLookup(readSite("11n-z10z-rim"));
/** The stand's floor the last burst took (ghast_away's path ran along x -1280 from z -2279 to -2272 at y 74). */
const TAKEN = new Set(["-1280,73,-2272", "-1280,73,-2273"]);
/** The place as it was before the last burst: the stand's floor laid again, the fires out; air outside the box. */
const PLACE = (p: Vec3): Block => {
  const c = p.floored();
  if (TAKEN.has(`${c.x},${c.y},${c.z}`)) return NETHERRACK;
  const b = RIM(c) as unknown as Block | null;
  return !b || b.name === "fire" ? AIR : b;
};
/** Blast resistance: netherrack's (the ridge's), stone's for the rest (none here takes a burst but netherrack). */
const RESIST = (name: string): number => (name === "netherrack" ? 0.4 : name === "air" || name === "cave_air" || name === "fire" ? 0 : 6);

const TIP = { x: -1279.5, y: 74, z: -2271.7 };
const NORTH = { x: -1279.5, y: 74, z: -2279.7 };
/** The run's ghast at its last hit, its eyes 2.6 over it. */
const GHAST = { x: -1243.9, y: 69.7, z: -2298.6 };
const EYES = { x: GHAST.x, y: GHAST.y + 2.6, z: GHAST.z };
const from = (p: { x: number; z: number }): { x: number; z: number } => ({ x: p.x - GHAST.x, z: p.z - GHAST.z });

test("11n: at the ridge's tip a burst's push from the ghast carries the bot over the ridge's side within 3; 8 north along the ridge it does not", () => {
  assert.equal(pushCarriesOver(PLACE, TIP, from(TIP), 18), true);
  assert.equal(pushCarriesOver(PLACE, TIP, from(TIP), 20), true);
  assert.equal(pushCarriesOver(PLACE, NORTH, from(NORTH), 18), false);
  // Within 2 it is clear (the dip one deep west of the tip is floor): the side's drop lies 2.5 to 3 along the way.
  assert.equal(pushCarriesOver(PLACE, TIP, from(TIP), 18, 2), false);
});

test("11n: the way back's stands: the tip refused, 8 north and the cell one north of the tip taken; the push from the ghast through the stand, not along the coming shot", () => {
  const clear = backStandClear(PLACE, RESIST, EYES, 18);
  assert.equal(clear(new Vec3(-1280, 74, -2272)), false, "the tip");
  assert.equal(clear(new Vec3(-1280, 74, -2280)), true, "8 north");
  assert.equal(clear(new Vec3(-1280, 74, -2273)), true, "one north of the tip (the dip one deep west of it is floor)");
  // 10v's reading took the push along the shot that is coming: aimed at the bot where it stands (8 north), along it the tip
  // reads clear.
  const shotAtNorth = { x: NORTH.x - EYES.x, z: NORTH.z - EYES.z };
  assert.equal(pushCarriesOver(PLACE, { x: -1279.5, y: 74, z: -2271.5 }, shotAtNorth, 18), false);
});

test("11n: the run's way back from 8 north along its trail: the line's ends on the tip, with the stands' rule elsewhere", () => {
  // The trail: from the tip north along x -1279.5 (a point a quarter block), as the run's bot came back from the tip.
  const trail: Array<{ x: number; y: number; z: number }> = [];
  for (let z = TIP.z; z >= NORTH.z; z -= 0.25) trail.push({ x: -1279.5, y: 74, z });
  const line = backAlongTrail(PLACE, NORTH, trail, 18);
  assert.deepEqual(line && [line.x, line.y, line.z], [-1280, 74, -2272], "the line: the farthest point back, the tip");
  const fix = backAlongTrail(PLACE, NORTH, trail, 18, undefined, backStandClear(PLACE, RESIST, EYES, 18));
  assert.ok(fix, "a stand back along the trail");
  assert.notDeepEqual([fix.x, fix.y, fix.z], [-1280, 74, -2272]);
  assert.ok(!pushCarriesOver(PLACE, fix.offset(0.5, 0, 0.5), from(fix.offset(0.5, 0, 0.5)), 18), `clear: ${fix}`);
});

/** A fireball from the ghast's muzzle (4 out toward the bot) at the bot's middle, `ahead` of the way flown. */
function fireballAt(target: { x: number; y: number; z: number }, flown = 0): Entity {
  const middle = new Vec3(target.x, target.y + 0.9, target.z);
  const eyes = new Vec3(EYES.x, EYES.y, EYES.z);
  const dir = middle.minus(eyes).normalize();
  return { id: 7, name: "fireball", position: eyes.plus(dir.scaled(4 + flown)), velocity: dir.scaled(1.0) } as unknown as Entity;
}

function standingBot(at: { x: number; y: number; z: number }, entities: Record<number, Entity>, onGround = true): Bot {
  return { entity: { id: 1, position: new Vec3(at.x, at.y, at.z), onGround, velocity: new Vec3(0, 0, 0) }, entities, health: 18, blockAt: (p: Vec3) => PLACE(p) } as unknown as Bot;
}

test("11n: a meal gives way to a ghast's shot at the bot where its open hit's push carries it over a deadly edge (within 5); not 8 north, not in the air", () => {
  assert.equal(OPEN_HIT_KEEP, 5);
  assert.match(shotCutsMeal(standingBot(TIP, { 7: fireballAt(TIP) })) ?? "", /^a ghast's fireball 4\d blocks away coming at the bot .*; a meal under way where its hit's push carries the bot over a deadly edge within 5$/);
  // One north of the tip: 10v's push (a blocked hit, within 3) is clear there, an open hit's throw (the drill: up to 4.6) is not.
  const oneNorth = { x: -1279.5, y: 74, z: -2272.5 };
  assert.equal(pushCarriesOver(PLACE, oneNorth, from(oneNorth), 18), false);
  assert.match(shotCutsMeal(standingBot(oneNorth, { 7: fireballAt(oneNorth) })) ?? "", /within 5$/);
  assert.equal(shotCutsMeal(standingBot(NORTH, { 7: fireballAt(NORTH) })), null, "8 north: the push clear");
  assert.equal(shotCutsMeal(standingBot({ ...TIP, y: 74.4 }, { 7: fireballAt(TIP) }, false)), null, "in the air");
  assert.equal(shotCutsMeal(standingBot(TIP, {})), null, "no shot");
});

// ---- the reflex tick: a meal under way cut for the shot, the step aside next -----------------------------------------

/** A bot for the reflexes' tick on the fixture (deltaFire11c.test's tickBot on the ridge), a fireball coming at it. */
function tickBot(at: { x: number; y: number; z: number }): Bot {
  const emitter = new EventEmitter();
  const bot = Object.assign(emitter, {
    entity: { id: 1, name: "player", position: new Vec3(at.x, at.y, at.z), velocity: new Vec3(0, 0, 0), onGround: true, height: 1.8, width: 0.6, metadata: [], effects: {} },
    entities: { 7: fireballAt(at) } as Record<number, Entity>,
    registry: { effectsByName: {}, entitiesByName: {}, blocksByName: { netherrack: { resistance: 0.4 } }, itemsByName: {} },
    pathfinder: { setGoal: () => undefined, setMovements: () => undefined, stop: () => undefined, isMoving: () => false, goal: null, movements: {} },
    world: { getBlockStateId: () => null, raycast: () => null },
    health: 18,
    food: 16,
    oxygenLevel: 20,
    game: { dimension: "the_nether", minY: 0, height: 256 },
    heldItem: null,
    inventory: { items: () => [], slots: [] },
    blockAt: (p: Vec3) => PLACE(p),
    getControlState: () => false,
    setControlState: () => undefined,
    clearControlStates: () => undefined,
    controlState: { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false }
  });
  return bot as unknown as Bot;
}

function hostFor(bot: Bot, interrupts: string[], busy = false): ReflexHost {
  const activity = { fighting: false };
  return {
    bot,
    context: (signal: AbortSignal): ActionContext => ({ bot, signal, hand: new Mutex(), activity }),
    interrupt: (reason: string) => {
      interrupts.push(reason);
      return false;
    },
    busy,
    activity,
    addEvent: () => undefined,
    msSinceDamage: () => 60000
  };
}

type Internals = {
  tick(): Promise<void>;
  timer: NodeJS.Timeout | null;
  acting: boolean;
  meal: { controller: AbortController; since: number } | null;
  current: { name: string; why?: string } | null;
};

async function mealUnderShot(at: { x: number; y: number; z: number }, busy = false): Promise<{ cut: string | null; started: string[] }> {
  const bot = tickBot(at);
  const reflexes = new Reflexes(hostFor(bot, [], busy));
  const r = reflexes as unknown as Internals;
  const started: string[] = [];
  bot.on("reaction_start" as never, ((d: { name: string; why: string }) => started.push(`${d.name}: ${d.why}`)) as never);
  r.timer = setInterval(() => undefined, 60000);
  const controller = new AbortController();
  r.meal = { controller, since: Date.now() - 300 };
  r.acting = true;
  try {
    await r.tick();
    await new Promise((resolve) => setTimeout(resolve, 20));
    return { cut: controller.signal.aborted ? String(controller.signal.reason) : null, started };
  } finally {
    reflexes.stop();
    await reflexes.settled();
  }
}

test("11n: the tick: a meal at the ridge's tip under a ghast's shot is cut and the shot stepped from; 8 north the meal goes on", async () => {
  const tip = await mealUnderShot(TIP);
  assert.match(tip.cut ?? "", /a meal under way where its hit's push carries the bot over a deadly edge within 5/);
  assert.equal(tip.started.length, 1, tip.started.join(" | "));
  assert.match(tip.started[0], /^(step_aside|ghast_away): a ghast's fireball/);
  const north = await mealUnderShot(NORTH);
  assert.equal(north.cut, null, "8 north: eaten on");
  assert.deepEqual(north.started, []);
});

test("11n: the tick: beside a program that stands (the run's goTo thinking) the meal is cut and the shot stepped from too", async () => {
  const tip = await mealUnderShot(TIP, true);
  assert.match(tip.cut ?? "", /a meal under way where/);
  assert.match(tip.started[0] ?? "", /^(step_aside|ghast_away): .*a program standing where its burst's push carries the bot over a deadly edge within 3/);
});

// ---- the coordinator's review: the way back clear of fire (ghastFire8w's walk) ---------------------------------------

const FIRE = BlockFor.fromString("minecraft:fire[age=0,east=false,north=false,south=false,up=false,west=false]", 0);
const STONE = BlockFor.fromString("minecraft:stone", 0);
/** A floor of stone at y 63 (the feet at 64), the fires given by "x,y,z". */
function floorWith(fires: string[]): (p: Vec3) => Block {
  return (p) => {
    const c = p.floored();
    if (fires.includes(`${c.x},${c.y},${c.z}`)) return FIRE;
    return c.y === 63 ? STONE : AIR;
  };
}

test("11n: the way back as far as the trail is clear of fire: cut at the first point by a fire, a fire by the feet not read", () => {
  const here = { x: 0.5, y: 64, z: 0.5 };
  const trail = [];
  for (let x = -16; x <= 0; x++) trail.push({ x: x + 0.5, y: 64, z: 0.5 });
  assert.equal(trailClearOfFire(floorWith([]), trail, here).length, trail.length, "no fire: all of it");
  // A fire beside the trail at x -9 (z 1): the points from x -10 to -8 are by it; the way back ends at x -7.
  const cut = trailClearOfFire(floorWith(["-9,64,1"]), trail, here);
  assert.equal(cut[0].x, -6.5);
  const back = backAlongTrail(floorWith(["-9,64,1"]), here, cut, 20);
  assert.deepEqual(back && [back.x, back.y, back.z], [-7, 64, 0], "the farthest point before the fire");
  const line = backAlongTrail(floorWith(["-9,64,1"]), here, trail, 20);
  assert.deepEqual(line && [line.x, line.y, line.z], [-16, 64, 0], "the line: past the fire, the farthest within 16");
  // A fire by the feet (the bot just out of it): not read.
  assert.equal(trailClearOfFire(floorWith(["0,64,1"]), trail, here).length, trail.length);
});

test("11n: the way back's walking rules shut the cells by a fire; by the start only the fire itself; the usual rules not changed", () => {
  const usual = { exclusionAreasStep: [() => 0] } as unknown as Movements;
  const m = fireClearMovements(usual, floorWith(["5,64,0"]), { x: 0.5, y: 64, z: 0.5 });
  const steps = (m as unknown as { exclusionAreasStep: Array<(b: { position?: Vec3 }) => number> }).exclusionAreasStep;
  assert.equal(steps.length, 2);
  assert.equal((usual as unknown as { exclusionAreasStep: unknown[] }).exclusionAreasStep.length, 1, "a copy");
  const shut = steps[1];
  assert.equal(shut({ position: new Vec3(5, 64, 0) }), 1000, "the fire's cell");
  assert.equal(shut({ position: new Vec3(4, 64, 0) }), 1000, "beside it");
  // A fire at the head's height beside the way: the feet's cell under it is shut too (the box reaches the head).
  const head = fireClearMovements(usual, floorWith(["5,65,0"]), { x: 0.5, y: 64, z: 0.5 });
  assert.equal((head as unknown as { exclusionAreasStep: Array<(b: { position?: Vec3 }) => number> }).exclusionAreasStep[1]({ position: new Vec3(4, 64, 0) }), 1000, "a fire at the head beside it");
  assert.equal(shut({ position: new Vec3(2, 64, 0) }), 0, "two off");
  const byStart = fireClearMovements(usual, floorWith(["1,64,1"]), { x: 0.5, y: 64, z: 0.5 });
  const startShut = (byStart as unknown as { exclusionAreasStep: Array<(b: { position?: Vec3 }) => number> }).exclusionAreasStep[1];
  assert.equal(startShut({ position: new Vec3(1, 64, 0) }), 0, "by the start: beside the fire open (the step away)");
  assert.equal(startShut({ position: new Vec3(1, 64, 1) }), 1000, "by the start: the fire itself shut");
});

// ---- 11n2: the drill's shots in the vanilla profile since 20c4 ------------------------------------------------------------

/**
 * Round 11n2 (docs/phases/11n2.md): ghastRim11n.itest's meal and goto died on main, every shot unanswered. The drill puts the
 * bot on the tip facing south (its tp at yaw 0) with the ghast to the north-east, 127 degrees off the look; its fireballs are a
 * command's from a silent ghast. Since 20c4 (shotSight.ts shotSightKnobs.ghasts) the vanilla profile reads a ghast's fireball only
 * once seen, or its shot heard (the turn toward it): unseen and unheard, nothing reads it, and the meal is not cut. Facing the
 * ghast (where the turn toward its shot heard leaves the head) the line's reading cuts the meal again; open, and with the knob
 * off, as before 20c4.
 */
test("11n2: the drill's stand in the vanilla profile: the ghast's fireball from behind not read, the meal not cut; facing the ghast, or open, or 20c4's knob off: the meal's cut", () => {
  const world = siteWorld(readSite("11n-z10z-rim"), () => "minecraft:air");
  let id = 70;
  const at = (yaw: number, pitch: number): Bot => {
    const base = siteBot(world, new Vec3(TIP.x, TIP.y, TIP.z)) as unknown as Record<string, unknown> & { entity: Record<string, unknown> };
    const fireball = { ...fireballAt(TIP, 6), id: ++id, type: "projectile", height: 1, width: 1, metadata: [], isValid: true } as unknown as Entity;
    const bot = { ...base, entity: { ...base.entity, id: 1, name: "player", type: "player", onGround: true, velocity: new Vec3(0, 0, 0), height: 1.8, width: 0.6, yaw, pitch }, entities: { [fireball.id]: fireball }, health: 18, game: { ...(base.game as object), dimension: "the_nether" } } as unknown as Bot;
    setPerception(bot, VANILLA);
    return bot;
  };
  // The drill's look: south (mineflayer's yaw pi; the tp's yaw 0), level.
  assert.equal(shotCutsMeal(at(Math.PI, 0)), null, "from behind, unheard: not read");
  // Facing the ghast's eyes, as the turn toward its shot heard leaves the head.
  const eyes = new Vec3(TIP.x, TIP.y + 1.62, TIP.z);
  const d = new Vec3(EYES.x, EYES.y, EYES.z).minus(eyes);
  const toGhast: [number, number] = [Math.atan2(-d.x, -d.z), Math.atan2(d.y, Math.hypot(d.x, d.z))];
  assert.match(shotCutsMeal(at(...toGhast)) ?? "", /a meal under way where its hit's push carries the bot over a deadly edge within 5$/, "facing the ghast: seen");
  const open = at(Math.PI, 0);
  setPerception(open, OPEN);
  assert.match(shotCutsMeal(open) ?? "", /within 5$/, "open: read wherever it flies");
  shotSightKnobs.ghasts = false;
  try {
    assert.match(shotCutsMeal(at(Math.PI, 0)) ?? "", /within 5$/, "20c4's knob off: read as before it");
  } finally {
    shotSightKnobs.ghasts = true;
  }
});

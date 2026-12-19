// Round 20c2 (docs/phases/20c2.md): the owner's word on 20c's questions 1 and 3. Q1: after a far blaze's first salvo the bot does
// not stand for the next: out of its sight (farBlaze.ts walkOnKnobs.afterSalvo). Q3: beside a walk the far look too, the shield
// only for a small fireball whose way meets the walking body; one that misses is ignored (walkOnKnobs.hitsOnly). The pure halves
// and the guard's reading on 20c's scene (z20f-s7's stand: a blaze 23 off and 5 up, the bot on the fortress's bridge).
// Found on the way: the cleanup waits for a blaze that shot (keepCover).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { COVER_KEPT_MS, COVER_STOOD_MS, SALVO_COVER_MS, coverKeptFor, SALVO_GAP_MS, SALVO_QUIET_MS, ageAtSpeed, ageAtWay, answerSalvo, coverAfterSalvo, farBlazeKnobs, fireballSpeed, fireballWay, perceivedShotKnobs, raiseForWalkHit, salvoAtBot, segmentMeetsBox, walkHitTicks, walkOnKnobs, walkerOf, watchBlazeShots, type SalvoRead } from "./farBlaze";
import { forgetMobs } from "./mobKnown";
import { VANILLA, setPerception } from "./perception";
import { SHOT_RANGE, incomingProjectile, noteBlazeShots, walkShotOf } from "./shield";
import { siteBot, siteWorld } from "./testing/siteWorld";
import { setCagePhase } from "./cagePhase";
import { listenForSounds } from "./hearing";
import { trackAttackers } from "./threats";

const knobsWere = { ...farBlazeKnobs };
const walkWere = { ...walkOnKnobs };
// 20c3 (docs/phases/20c3.md): these pin 20c2's readings of the fireballs themselves, in the vanilla profile with the blaze out of
// the view (57 degrees off the look): 20c3's filter of the perceived fireballs off here, its own tests in farBlaze20c3.test.ts.
const perceivedWere = { ...perceivedShotKnobs };
perceivedShotKnobs.vanilla = false;
afterEach(() => {
  Object.assign(farBlazeKnobs, knobsWere);
  Object.assign(walkOnKnobs, walkWere);
  Object.assign(perceivedShotKnobs, { ...perceivedWere, vanilla: false });
});

const WEST = Math.PI / 2;
/** A walk's pace (blocks a tick): vanilla's walking 4.3 a second. */
const WALK = 0.216;
const BLAZE = new Vec3(-351.1, 57.6, 989.3);
const STAND = new Vec3(-338.5, 53, 970.3);

interface Scene {
  bot: Bot;
  entities: Record<number, Entity>;
  blaze: Entity;
  fireball: (id: number, at: Vec3, v: Vec3) => Entity;
  walk: (vx: number, vz: number) => void;
}

/** 20c's scene: the bridge (y 52), the bot at z20f-s7's stand facing west, the blaze where the run's fired from. */
function scene(): Scene {
  const rows: Array<[number, number, Array<[number, number, number]>]> = [];
  for (let z = 960; z <= 1000; z++) rows.push([52, z, [[0, 41, 1]]]);
  const fixture = { name: "bridge20c2", dim: "the_nether", kept: { x0: -360, x1: -320, y0: 52, y1: 60, z0: 960, z1: 1000 }, from: "test", palette: ["minecraft:air", "minecraft:nether_bricks"], rows };
  const world = siteWorld(fixture as never, () => "minecraft:air", 1);
  const { on: _on, ...base } = siteBot(world, STAND) as unknown as Record<string, unknown>;
  const client = new EventEmitter();
  const emitter = new EventEmitter();
  const entities: Record<number, Entity> = {};
  const self = { id: 1, name: "player", type: "player", username: "Test20c2", position: STAND.clone(), velocity: new Vec3(0, 0, 0), onGround: true, height: 1.8, width: 0.6, eyeHeight: 1.62, yaw: WEST, pitch: 0, metadata: [], effects: {} };
  const controlState = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };
  const bot = Object.assign(emitter, base, {
    entity: self,
    entities,
    username: "Test20c2",
    health: 20,
    food: 20,
    heldItem: null,
    usingHeldItem: false,
    inventory: { items: () => [], slots: [] },
    pathfinder: { isMoving: () => false },
    controlState,
    _client: client
  }) as unknown as Bot;
  setPerception(bot, VANILLA);
  listenForSounds(bot);
  trackAttackers(bot);
  forgetMobs(bot);
  watchBlazeShots(bot);
  const blaze = { id: 33141, name: "blaze", type: "hostile", position: BLAZE.clone(), velocity: new Vec3(0, 0, 0), height: 1.8, width: 0.6, metadata: [], isValid: true } as unknown as Entity;
  entities[blaze.id] = blaze;
  const fireball = (id: number, p: Vec3, v: Vec3): Entity => {
    client.emit("spawn_entity", { entityId: id, type: bot.registry.entitiesByName.small_fireball.id, objectData: blaze.id });
    const e = { id, name: "small_fireball", type: "projectile", position: p.clone(), velocity: v.clone(), height: 0.3125, width: 0.3125, metadata: [], isValid: true } as unknown as Entity;
    entities[id] = e;
    return e;
  };
  const walk = (vx: number, vz: number): void => {
    self.velocity = new Vec3(vx, 0, vz);
    controlState.forward = vx !== 0 || vz !== 0;
  };
  return { bot, entities, blaze, fireball, walk };
}

/** The blaze's muzzle (vanilla: its middle and 0.5 up). */
const MUZZLE = BLAZE.offset(0, 0.9 + 0.5, 0);

/** The direction from the muzzle at the body's middle standing at `feet`, `across` sideways (x). */
function aimAt(feet: Vec3, across = 0): Vec3 {
  return feet.offset(across, 0.9, 0).minus(MUZZLE).normalize();
}

test("20c2 pure: a small fireball's speed and way by its age (vanilla's 0.1 at the spawn, (v + 0.1) * 0.95 a tick), and their inverses", () => {
  assert.ok(Math.abs(fireballSpeed(0) - 0.1) < 1e-9);
  assert.ok(Math.abs(fireballSpeed(1) - 0.19) < 1e-9);
  assert.ok(Math.abs(fireballSpeed(2) - 0.2755) < 1e-9);
  assert.equal(fireballWay(0), 0);
  assert.ok(Math.abs(fireballWay(2) - 0.29) < 1e-9, "0.1 + 0.19");
  // 20c's drill: 23 blocks from the blaze in 1.25 to 1.35 s.
  assert.ok(fireballWay(25) < 23 && fireballWay(27) > 23, `23 blocks in 26 ticks (${fireballWay(26).toFixed(2)})`);
  for (const age of [0.5, 3, 13.5, 26, 40]) {
    assert.ok(Math.abs(ageAtWay(fireballWay(age)) - age) < 1e-3, `ageAtWay at ${age}`);
    assert.ok(Math.abs(ageAtSpeed(fireballSpeed(age)) - age) < 1e-6, `ageAtSpeed at ${age}`);
  }
  assert.equal(ageAtWay(-1), 0);
  assert.equal(ageAtSpeed(0.05), 0);
});

test("20c2 pure: the slab test of a fireball's move against the body's box", () => {
  const lo = { x: -1, y: 0, z: -1 };
  const hi = { x: 1, y: 2, z: 1 };
  assert.equal(segmentMeetsBox({ x: -5, y: 1, z: 0 }, { x: 5, y: 1, z: 0 }, lo, hi), true, "through");
  assert.equal(segmentMeetsBox({ x: -5, y: 1, z: 0 }, { x: -2, y: 1, z: 0 }, lo, hi), false, "short of it");
  assert.equal(segmentMeetsBox({ x: -5, y: 1, z: 1.5 }, { x: 5, y: 1, z: 1.5 }, lo, hi), false, "beside");
  assert.equal(segmentMeetsBox({ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 0 }, lo, hi), true, "a point inside");
});

test("20c2 pure: a fireball aimed at the body from 23 off meets it standing and walking along its line; walking across it, it misses", () => {
  const shot = { at: MUZZLE, dir: aimAt(STAND), age: 0 };
  const stand = walkHitTicks(shot, { feet: STAND, vx: 0, vz: 0 });
  assert.ok(stand !== null && stand >= 24 && stand <= 26, `standing: met in ${stand} ticks (23 blocks in 1.25 s)`);
  assert.equal(walkHitTicks(shot, { feet: STAND, vx: -WALK, vz: 0 }), null, "walking west along the bridge, across its line: passes behind the body");
  assert.equal(walkHitTicks(shot, { feet: STAND, vx: WALK, vz: 0 }), null, "walking east");
  assert.equal(walkHitTicks(shot, { feet: STAND, vx: -0.28, vz: 0 }), null, "sprinting west");
  // Along its line toward the blaze: met sooner.
  const flat = Math.hypot(shot.dir.x, shot.dir.z);
  const toward = walkHitTicks(shot, { feet: STAND, vx: (-shot.dir.x / flat) * WALK, vz: (-shot.dir.z / flat) * WALK });
  assert.ok(toward !== null && toward < (stand as number), `toward the blaze: met in ${toward} ticks`);
  // Aimed where the walk will be: met.
  const ahead = STAND.offset(-WALK * 25, 0, 0);
  assert.ok(walkHitTicks({ at: MUZZLE, dir: aimAt(ahead), age: 0 }, { feet: STAND, vx: -WALK, vz: 0 }) !== null, "led onto the walk");
  // 3 across of the standing body: a miss (vanilla's spread at 23 off reaches some 5 across).
  assert.equal(walkHitTicks({ at: MUZZLE, dir: aimAt(STAND, 3), age: 0 }, { feet: STAND, vx: 0, vz: 0 }), null, "3 across");
  // Its age: the same fireball seen 15 blocks on (age 21) is met as soon as its way says.
  const on = 15;
  const later = walkHitTicks({ at: { x: MUZZLE.x + shot.dir.x * on, y: MUZZLE.y + shot.dir.y * on, z: MUZZLE.z + shot.dir.z * on }, dir: shot.dir, age: ageAtWay(on) }, { feet: STAND, vx: 0, vz: 0 });
  assert.ok(later !== null && Math.abs(later + ageAtWay(on) - (stand as number)) <= 1, `seen 15 on: met in ${later} ticks`);
});

test("20c2 pure: the shield beside a walk only within the lead of the hit", () => {
  assert.equal(raiseForWalkHit(null), false, "a miss: never");
  assert.equal(raiseForWalkHit(16, 800), true, "0.8 s off");
  assert.equal(raiseForWalkHit(17, 800), false, "0.85 s off: on the next update");
  assert.equal(raiseForWalkHit(25, Infinity), true, "the lead off: at its first sight");
});

test("20c2 the guard's look beside a walk: a fireball aimed at the body walking across its line is not raised for; one that meets the walk is, within the lead; standing as 20c", () => {
  const s = scene();
  const { bot } = s;
  // Its spawn at the muzzle, aimed at the body where it stands (the blaze aims at its target's place, not ahead of it).
  const v = aimAt(STAND).scaled(0.1);
  s.fireball(801, MUZZLE, v);
  assert.equal(incomingProjectile(bot)?.id, 801, "standing: 20c's far look");
  s.walk(-WALK, 0);
  assert.equal(incomingProjectile(bot), null, "walking west across its line: it passes behind the body, ignored");
  walkOnKnobs.hitsOnly = false;
  assert.equal(incomingProjectile(bot), null, "20c's line: 23 off, beyond 12 beside a walk");
  walkOnKnobs.hitsOnly = true;
  // Near (within 12), its course within 1.5 of the body now (aimed 1.2 behind it, as at a place the walk has left), the walk
  // carrying the body on out of its way: 20c's line raised for it, the fix not.
  delete s.entities[801];
  const on = 14;
  const behind = MUZZLE.plus(aimAt(STAND, 1.2).scaled(on));
  s.fireball(802, behind, aimAt(STAND, 1.2).scaled(fireballSpeed(ageAtWay(on))));
  assert.ok(behind.distanceTo(STAND.offset(0, 1, 0)) < SHOT_RANGE, "the scene: within 12");
  walkOnKnobs.hitsOnly = false;
  assert.equal(incomingProjectile(bot)?.id, 802, "20c's line: within 12, its course within 1.5 of the body now");
  walkOnKnobs.hitsOnly = true;
  assert.equal(walkHitTicks(walkShotOf(bot, s.entities[802], s.entities[802].velocity), walkerOf(bot, false)!), null, "walking west: its way passes behind the walking body");
  assert.equal(incomingProjectile(bot)?.id, 802, "within 12 the line's test as before (19e2's blazes at hand)");
  // Beyond 12 (the far look) the same miss: not raised for.
  delete s.entities[802];
  const farOn = 8;
  const farBehind = MUZZLE.plus(aimAt(STAND, 1.2).scaled(farOn));
  s.fireball(805, farBehind, aimAt(STAND, 1.2).scaled(fireballSpeed(ageAtWay(farOn))));
  assert.ok(farBehind.distanceTo(STAND.offset(0, 1, 0)) > SHOT_RANGE, "the scene: beyond 12");
  assert.equal(incomingProjectile(bot), null, "beyond 12 walking west: its way passes behind the walking body, ignored");
  delete s.entities[805];
  s.fireball(802, behind, aimAt(STAND, 1.2).scaled(fireballSpeed(ageAtWay(on))));
  s.walk(0, 0);
  assert.equal(incomingProjectile(bot)?.id, 802, "the walk ended: standing, 20c's reading");
  s.walk(-WALK, 0);
  delete s.entities[802];
  const near = MUZZLE.plus(aimAt(STAND).scaled(on));
  // One aimed where the walk will be meets it: raised for, within the lead (it is some 0.3 s off).
  delete s.entities[802];
  const ahead = STAND.offset(-WALK * 6, 0, 0);
  const dir = ahead.offset(0, 0.9, 0).minus(near).normalize();
  s.fireball(803, near, dir.scaled(fireballSpeed(ageAtWay(on))));
  assert.equal(incomingProjectile(bot)?.id, 803, "led onto the walk: raised for");
  // The cage's phase and the knob off: as before (beside a walk within 12, 1.5 off the body now).
  setCagePhase(bot, "build", { x0: -340, x1: -336, y0: 53, y1: 56, z0: 968, z1: 972 } as never);
  delete s.entities[803];
  s.fireball(804, near, aimAt(STAND).scaled(fireballSpeed(ageAtWay(on))));
  assert.equal(incomingProjectile(bot)?.id, 804, "the cage's phase: the line's reading");
  setCagePhase(bot, null);
});

test("20c2 the far fireball beside a walk: not raised for at its first sight (the lead), raised for once its hit is within the lead", () => {
  const s = scene();
  const { bot } = s;
  // Walking toward the blaze along its line: the fireball meets the body.
  const dir = aimAt(STAND);
  const flat = Math.hypot(dir.x, dir.z);
  s.walk((-dir.x / flat) * WALK, (-dir.z / flat) * WALK);
  s.fireball(901, MUZZLE, dir.scaled(0.1));
  assert.equal(incomingProjectile(bot), null, "met in some 21 ticks: beyond the lead of 0.8 s");
  walkOnKnobs.leadMs = Infinity;
  assert.equal(incomingProjectile(bot)?.id, 901, "the lead off: at its first sight");
});

test("20c2 the salvo: its fireballs noted as they come at the bot, over after SALVO_QUIET_MS, a new one after SALVO_GAP_MS, once answered not read again", () => {
  const s = scene();
  const { bot } = s;
  const t0 = Date.now();
  assert.equal(salvoAtBot(bot, t0), null, "none yet");
  const v = aimAt(STAND).scaled(0.1);
  s.fireball(1001, MUZZLE, v);
  noteBlazeShots(bot, t0);
  s.fireball(1002, MUZZLE, v);
  noteBlazeShots(bot, t0 + 300);
  // One that misses by 3 across is not of the salvo at the bot.
  s.fireball(1003, MUZZLE, aimAt(STAND, 3).scaled(0.1));
  noteBlazeShots(bot, t0 + 600);
  const read = salvoAtBot(bot, t0 + 1600);
  assert.deepEqual(read, { id: s.blaze.id, sinceMs: 1000, fireballs: 2 });
  answerSalvo(bot, s.blaze.id);
  assert.equal(salvoAtBot(bot, t0 + 1700), null, "answered");
  // Its next burst: a new salvo.
  for (const id of [1001, 1002, 1003]) delete s.entities[id];
  s.fireball(1004, MUZZLE, v);
  noteBlazeShots(bot, t0 + 600 + SALVO_GAP_MS + 100);
  assert.equal(salvoAtBot(bot, t0 + 600 + SALVO_GAP_MS + 200)?.fireballs, 1, "the next salvo");
});

test("20c2 afterSalvo (pure): the salvo over, standing, nothing coming, no cage: out of its sight; walking, in it, too soon, too late or the knob off: not", () => {
  const run: SalvoRead = { sinceSalvoMs: SALVO_QUIET_MS + 100, shotComing: false, walking: false, stoodMs: 10_000, cage: false };
  assert.equal(coverAfterSalvo(run), true, "20c's drill: the stand through the model's waits, the salvo blocked");
  assert.equal(coverAfterSalvo({ ...run, sinceSalvoMs: SALVO_QUIET_MS - 100 }), false, "its fireballs still coming (0.3 s apart)");
  assert.equal(coverAfterSalvo({ ...run, shotComing: true }), false, "a shot coming: the shield first");
  assert.equal(coverAfterSalvo({ ...run, sinceSalvoMs: SALVO_COVER_MS + 100 }), false, "long over: read at its next");
  assert.equal(coverAfterSalvo({ ...run, walking: true }), false, "a walk goes on as it was");
  assert.equal(coverAfterSalvo({ ...run, stoodMs: COVER_STOOD_MS - 100 }), false, "a walk's pause");
  assert.equal(coverAfterSalvo({ ...run, cage: true }), false, "the blaze cage: its own rules");
  walkOnKnobs.afterSalvo = false;
  assert.equal(coverAfterSalvo(run), false, "the knob off: 20c as merged");
});

test("20c2 keepCover: a blaze that shot at the bot, alive within FAR_SHOT_RANGE, keeps the cleanup off the cover; gone, long ago or the knob off: not", () => {
  const s = scene();
  const { bot } = s;
  const t0 = Date.now();
  assert.equal(coverKeptFor(bot, t0), null, "no shot yet");
  s.fireball(1101, MUZZLE, aimAt(STAND).scaled(0.1));
  noteBlazeShots(bot, t0);
  assert.equal(coverKeptFor(bot, t0 + 1000), "a blaze that shot at it 23 blocks away", "20c2's drill: dug back 26 off between programs");
  assert.equal(coverKeptFor(bot, t0 + COVER_KEPT_MS + 1000), null, "its last shot long ago");
  walkOnKnobs.keepCover = false;
  assert.equal(coverKeptFor(bot, t0 + 1000), null, "the knob off: the cleanup as before");
  walkOnKnobs.keepCover = true;
  delete s.entities[s.blaze.id];
  assert.equal(coverKeptFor(bot, t0 + 1000), null, "the blaze dead or gone");
});


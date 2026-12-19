// Round 20c (docs/phases/20c.md): z20f-s7 (main 58b554ce, server 7, 195.6 min). A blaze 23 off fired at the bot standing through
// the model's mc.wait, unknown to the reflexes, its fireball seen only 7.1 off: two hits with the shield down, alight from 20 to
// 11.6; then the group's flight from one wither skeleton and one skeleton 8.1 off at 10.5 with the Wither: dead. The pure halves
// (farBlaze.ts, loneStriker.ts) and the readings on a scene: a blaze that shoots at the bot is known ("shot"), the guard sees its
// fireball from the blaze while the bot stands, the cover when one got through, the lone wither skeleton's read with one skeleton.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { COVER_BURNING_MS, COVER_HIT_MS, COVER_STOOD_MS, FAR_SHOT_RANGE, SHOT_KNOWN_MS, blazeShotAtBot, comesAt, coverFromBlaze, farBlazeKnobs, ownerOf, perceivedShotKnobs, smallFireballRange, watchBlazeShots, type CoverRead } from "./farBlaze";
import { KIT_BLAZE_AT_HAND, loneSkeletonKnobs, skeletonBesideLone, withoutSkeletonBesideLone } from "./loneStriker";
import { forgetMobs, howKnown } from "./mobKnown";
import type { EntityInfo } from "./observe";
import { VANILLA, setPerception } from "./perception";
import { readDanger } from "./reflexes";
import { SHOT_RANGE, incomingProjectile, noteBlazeShots, shieldKind } from "./shield";
import { entityInView } from "./sight";
import { siteBot, siteWorld } from "./testing/siteWorld";
import { setCagePhase } from "./cagePhase";
import { listenForSounds } from "./hearing";
import { trackAttackers } from "./threats";

const knobsWere = { ...farBlazeKnobs };
const skeletonWere = { ...loneSkeletonKnobs };
// 20c3 (docs/phases/20c3.md): these pin 20c's readings of the fireballs themselves, in the vanilla profile with the blaze out of
// the view (57 degrees off the look): 20c3's filter of the perceived fireballs off here, its own tests in farBlaze20c3.test.ts.
const perceivedWere = { ...perceivedShotKnobs };
perceivedShotKnobs.vanilla = false;
afterEach(() => {
  Object.assign(farBlazeKnobs, knobsWere);
  Object.assign(loneSkeletonKnobs, skeletonWere);
  Object.assign(perceivedShotKnobs, { ...perceivedWere, vanilla: false });
});

/** mineflayer's yaw for a look west (-x). */
const WEST = Math.PI / 2;

interface Scene {
  bot: Bot;
  client: EventEmitter;
  entities: Record<number, Entity>;
  blaze: Entity;
  /** A small fireball of `owner` at `at` moving `v` (blocks a tick), its spawn packet sent as the server sends it. */
  fireball: (id: number, owner: number, at: Vec3, v: Vec3) => Entity;
}

/**
 * z20f-s7's stand: a nether-brick bridge (y 52) open round it, the bot at (-338.5, 53, 970.3) facing west, a blaze where the
 * run's fired from (-351.1, 57.6, 989.3): 23 off, 57 degrees off the look (out of the view), its line to the bot clear.
 */
function scene(): Scene {
  const rows: Array<[number, number, Array<[number, number, number]>]> = [];
  for (let z = 960; z <= 1000; z++) rows.push([52, z, [[0, 41, 1]]]);
  const fixture = { name: "bridge20c", dim: "the_nether", kept: { x0: -360, x1: -320, y0: 52, y1: 60, z0: 960, z1: 1000 }, from: "test", palette: ["minecraft:air", "minecraft:nether_bricks"], rows };
  const world = siteWorld(fixture as never, () => "minecraft:air", 1);
  const at = new Vec3(-338.5, 53, 970.3);
  const { on: _on, ...base } = siteBot(world, at) as unknown as Record<string, unknown>;
  const client = new EventEmitter();
  const emitter = new EventEmitter();
  const entities: Record<number, Entity> = {};
  const self = { id: 1, name: "player", type: "player", username: "Test20c", position: at.clone(), velocity: new Vec3(0, 0, 0), onGround: true, height: 1.8, width: 0.6, eyeHeight: 1.62, yaw: WEST, pitch: 0, metadata: [], effects: {} };
  const bot = Object.assign(emitter, base, {
    entity: self,
    entities,
    username: "Test20c",
    health: 20,
    food: 20,
    heldItem: null,
    usingHeldItem: false,
    inventory: { items: () => [], slots: [] },
    pathfinder: { isMoving: () => false },
    controlState: { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false },
    _client: client
  }) as unknown as Bot;
  setPerception(bot, VANILLA);
  listenForSounds(bot);
  trackAttackers(bot);
  forgetMobs(bot);
  watchBlazeShots(bot);
  const blaze = { id: 33141, name: "blaze", type: "hostile", position: new Vec3(-351.1, 57.6, 989.3), velocity: new Vec3(0, 0, 0), height: 1.8, width: 0.6, metadata: [], isValid: true } as unknown as Entity;
  entities[blaze.id] = blaze;
  const fireball = (id: number, owner: number, p: Vec3, v: Vec3): Entity => {
    client.emit("spawn_entity", { entityId: id, type: bot.registry.entitiesByName.small_fireball.id, objectData: owner });
    const e = { id, name: "small_fireball", type: "projectile", position: p.clone(), velocity: v.clone(), height: 0.3125, width: 0.3125, metadata: [], isValid: true } as unknown as Entity;
    entities[id] = e;
    return e;
  };
  return { bot, client, entities, blaze, fireball };
}

/** The blaze's fireball at its muzzle aimed at the body's middle (`off` across, sideways), a blaze's start: 0.1 a tick. */
function aimed(s: Scene, id: number, off = 0): Entity {
  const from = s.blaze.position.offset(0, 0.9 + 0.5, 0);
  const to = s.bot.entity.position.offset(off, 0.9, 0);
  const v = to.minus(from).normalize().scaled(0.1);
  return s.fireball(id, s.blaze.id, from, v);
}

test("20c pure: the spawn packet's owner, a course that comes at the body, the guard's range for a small fireball", () => {
  assert.equal(ownerOf({ objectData: 33141 }), 33141);
  assert.equal(ownerOf({ objectData: 0 }), undefined, "no owner");
  assert.equal(ownerOf({}), undefined);
  // Straight at the body; 1.4 across; 2 across; flying away; lying still.
  assert.equal(comesAt({ x: 10, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }), true);
  assert.equal(comesAt({ x: 10, y: 1.4, z: 0 }, { x: 1, y: 0, z: 0 }), true);
  assert.equal(comesAt({ x: 10, y: 2, z: 0 }, { x: 1, y: 0, z: 0 }), false);
  assert.equal(comesAt({ x: 10, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }), false);
  assert.equal(comesAt({ x: 10, y: 0, z: 0 }, { x: 0.01, y: 0, z: 0 }), false);
  // The range: standing 40 (the rim watch's), walking as before, the rim watch's 40 whatever; the knob off: the line's.
  assert.equal(FAR_SHOT_RANGE, 40);
  assert.equal(smallFireballRange(false, true, SHOT_RANGE), FAR_SHOT_RANGE);
  assert.equal(smallFireballRange(false, false, SHOT_RANGE), SHOT_RANGE, "a walk (or the cage): the shield would slow it to a fifth");
  assert.equal(smallFireballRange(true, false, SHOT_RANGE), FAR_SHOT_RANGE, "11y's rim watch as before");
  farBlazeKnobs.shots = false;
  assert.equal(smallFireballRange(false, true, SHOT_RANGE), SHOT_RANGE, "the line");
  assert.equal(smallFireballRange(true, true, SHOT_RANGE), FAR_SHOT_RANGE, "the line's rim watch");
});

test("20c z20f-s7's stand: the blaze 23 off out of the view, unknown; its fireball coming from its muzzle makes it known ('shot') for SHOT_KNOWN_MS", () => {
  const s = scene();
  const { bot, blaze } = s;
  assert.equal(entityInView(bot, blaze), false, "the scene: 57 degrees off the look, out of the view");
  assert.equal(howKnown(bot, blaze), null, "the line's reading: unknown");
  // A fireball of its burst that misses by 3 across (vanilla's spread): it shot, but not at the body: nothing noted.
  aimed(s, 501, 3);
  noteBlazeShots(bot);
  assert.equal(blazeShotAtBot(bot, blaze.id), false);
  // One that comes at the body, seen at the blaze (its spawn, 23 off): the blaze shoots at the bot.
  aimed(s, 502);
  const t = Date.now();
  noteBlazeShots(bot, t);
  assert.equal(blazeShotAtBot(bot, blaze.id, t), true);
  assert.equal(howKnown(bot, blaze, t + 100), "shot", "known at 23 off, out of the view");
  assert.equal(howKnown(bot, blaze, t + SHOT_KNOWN_MS - 100), "shot", "between its bursts (8.6 s apart in the run)");
  assert.equal(howKnown(bot, blaze, t + SHOT_KNOWN_MS + 200), null, "forgotten after");
  // The knob off: the line.
  farBlazeKnobs.known = false;
  assert.equal(howKnown(bot, blaze, t + 300), null, "the knob off");
});

test("20c: a small fireball of no blaze (no owner in its spawn, or another shooter) makes nothing known", () => {
  const s = scene();
  const { bot, blaze } = s;
  const from = blaze.position.offset(0, 1.4, 0);
  const v = bot.entity.position.offset(0, 0.9, 0).minus(from).normalize().scaled(0.1);
  s.fireball(601, 0, from, v);
  noteBlazeShots(bot);
  assert.equal(blazeShotAtBot(bot, blaze.id), false, "no owner: a dispenser's");
  s.entities[777] = { id: 777, name: "skeleton", type: "hostile", position: new Vec3(-345, 53, 975), height: 1.99, metadata: [] } as unknown as Entity;
  s.fireball(602, 777, from, v);
  noteBlazeShots(bot);
  assert.equal(blazeShotAtBot(bot, 777), false, "not a blaze");
});

test("20c the guard's look: the fireball at the blaze's muzzle (23 off) is coming at the standing bot; walking or the knob off, only within 12 (the line)", () => {
  const s = scene();
  const { bot } = s;
  const ball = aimed(s, 701);
  assert.ok(ball.position.distanceTo(bot.entity.position.offset(0, 1, 0)) > 20, "the scene: spawned 23 off");
  assert.equal(incomingProjectile(bot)?.id, 701, "standing: seen from the blaze's muzzle");
  (bot.controlState as { forward: boolean }).forward = true;
  assert.equal(incomingProjectile(bot), null, "walking: within 12 only, as before");
  (bot.controlState as { forward: boolean }).forward = false;
  setCagePhase(bot, "build", { x0: -340, x1: -336, y0: 53, y1: 56, z0: 968, z1: 972 } as never);
  assert.equal(incomingProjectile(bot), null, "the blaze cage's phase: its own rules");
  setCagePhase(bot, null);
  assert.equal(incomingProjectile(bot)?.id, 701);
  farBlazeKnobs.shots = false;
  assert.equal(incomingProjectile(bot), null, "the line: within 12 only");
  // Within 12 the line sees it too (the run's second fireball, 7.1 off).
  delete s.entities[701];
  const from = bot.entity.position.offset(-3.8, 2.9, 5.6);
  s.fireball(702, s.blaze.id, from, bot.entity.position.offset(0, 1, 0).minus(from).normalize().scaled(1.2));
  assert.equal(incomingProjectile(bot)?.id, 702, "the line within 12");
});

test("20c cover: hit or alight from a blaze's fireball, standing, no cage: out of its sight; walking, a walk's pause, the cage or the knob off: not", () => {
  const run: CoverRead = { hitByBlaze: true, sinceHitMs: 200, burning: true, walking: false, stoodMs: 3000, cage: false };
  assert.equal(coverFromBlaze(run), true, "z20f-s7 at 194.96 min: hit through the model's mc.wait, standing 3 s");
  assert.equal(coverFromBlaze({ ...run, sinceHitMs: COVER_HIT_MS - 10, burning: false }), true, "just hit, the fire out");
  assert.equal(coverFromBlaze({ ...run, sinceHitMs: 5000 }), true, "alight 5 s after the hit (the run: 16.8 at the fire's end)");
  assert.equal(coverFromBlaze({ ...run, sinceHitMs: 5000, burning: false }), false, "the fire out, the hit old");
  assert.equal(coverFromBlaze({ ...run, sinceHitMs: COVER_BURNING_MS + 100 }), false, "alight long after: another fire's");
  assert.equal(coverFromBlaze({ ...run, walking: true }), false, "a walk is not standing in its line");
  assert.equal(coverFromBlaze({ ...run, stoodMs: COVER_STOOD_MS - 100 }), false, "a walk's pause between its legs");
  assert.equal(coverFromBlaze({ ...run, cage: true }), false, "the blaze cage: the owner's exception");
  assert.equal(coverFromBlaze({ ...run, hitByBlaze: false }), false, "another shooter's hit: the line's rules");
  farBlazeKnobs.cover = false;
  assert.equal(coverFromBlaze(run), false, "the knob off: the line");
});

let nextId = 1;
const info = (name: string, distance: number): EntityInfo => ({ id: nextId++, name, kind: "hostile", position: { x: distance, y: 53, z: 0 }, distance });
const kindOf = (e: EntityInfo) => shieldKind({ name: e.name });
const all = (): boolean => true;

test("20c the lone wither skeleton with one skeleton: z20f-s7's flight's read (weight 1.5 of 1.5) is no flight in the stand's kit; as before otherwise", () => {
  const withering = { health: 10.5, burning: false, withering: true, shield: true };
  const run = (): EntityInfo[] => [info("wither_skeleton", 2.1), info("skeleton", 8.1)];
  const line = readDanger(run(), kindOf, all, all, withering);
  assert.equal(line.score, 1.5);
  assert.equal(line.need, 1.5);
  assert.equal(line.flee, true, "the line: the group's flight, as the run's");
  const fix = readDanger(run(), kindOf, all, all, { ...withering, skeletonLone: true });
  assert.equal(fix.flee, false, "the stand's kit with a shield: no group's flight");
  assert.deepEqual(fix.members.map((e) => e.name), ["wither_skeleton"]);
  // A skeleton at hand too (`atHand`: it walks in, the server drill); with `atHand` off (the first reading) it weighs there.
  assert.equal(readDanger([info("wither_skeleton", 2.1), info("skeleton", 1.3)], kindOf, all, all, { ...withering, skeletonLone: true }).flee, false, "a skeleton at hand");
  loneSkeletonKnobs.atHand = false;
  assert.equal(readDanger([info("wither_skeleton", 2.1), info("skeleton", KIT_BLAZE_AT_HAND)], kindOf, all, all, { ...withering, skeletonLone: true }).flee, true, "a skeleton at hand, atHand off");
  assert.equal(readDanger(run(), kindOf, all, all, { ...withering, skeletonLone: true }).flee, false, "8.1 off, atHand off");
  loneSkeletonKnobs.atHand = true;
  // What stays the flight: two skeletons, no shield, another kind that strikes, a second wither skeleton (no pair fight with a
  // shooter), the kit not there, the knob off.
  assert.equal(readDanger([info("wither_skeleton", 2.1), info("skeleton", 8.1), info("skeleton", 9)], kindOf, all, all, { ...withering, skeletonLone: true }).flee, true, "two skeletons");
  assert.equal(readDanger(run(), kindOf, all, all, { ...withering, shield: false, skeletonLone: true }).flee, true, "no shield");
  assert.equal(readDanger([info("wither_skeleton", 2.1), info("skeleton", 8.1), info("zombified_piglin", 5)], kindOf, all, all, { ...withering, skeletonLone: true }).flee, true, "another that strikes");
  assert.equal(readDanger([info("wither_skeleton", 2.1), info("wither_skeleton", 5), info("skeleton", 8.1)], kindOf, all, all, { ...withering, skeletonLone: true }).flee, true, "two wither skeletons and a shooter");
  assert.equal(readDanger([info("wither_skeleton", 2.1), info("stray", 8.1)], kindOf, all, all, { ...withering, skeletonLone: true }).flee, true, "another shooter kind (the death's only)");
  loneSkeletonKnobs.on = false;
  assert.equal(readDanger(run(), kindOf, all, all, { ...withering, skeletonLone: true }).flee, true, "the knob off: the line");
});

test("20c the lone stand's read without the one skeleton (loneFast.ts loneFastStriker's hostiles); as it is otherwise", () => {
  assert.equal(skeletonBesideLone({ name: "skeleton", distance: 8.1 }, true), true);
  assert.equal(skeletonBesideLone({ name: "skeleton", distance: 3 }, true), true, "at hand (atHand)");
  loneSkeletonKnobs.atHand = false;
  assert.equal(skeletonBesideLone({ name: "skeleton", distance: 3 }, true), false, "at hand, atHand off");
  loneSkeletonKnobs.atHand = true;
  assert.equal(skeletonBesideLone({ name: "skeleton", distance: 8.1 }, false), false, "no kit");
  assert.equal(skeletonBesideLone({ name: "stray", distance: 8.1 }, true), false);
  const w = { name: "wither_skeleton", distance: 4 };
  const sk = { name: "skeleton", distance: 8.1 };
  assert.deepEqual(withoutSkeletonBesideLone([w, sk], true), [w]);
  assert.deepEqual(withoutSkeletonBesideLone([w, sk], false), [w, sk], "no kit");
  assert.deepEqual(withoutSkeletonBesideLone([w, sk, { name: "skeleton", distance: 10 }], true).length, 3, "two skeletons");
  assert.deepEqual(withoutSkeletonBesideLone([w, { name: "wither_skeleton", distance: 6 }, sk], true).length, 3, "two wither skeletons");
  assert.deepEqual(withoutSkeletonBesideLone([sk, w], true), [sk, w], "the skeleton nearer: not the wither skeleton's stand");
  loneSkeletonKnobs.on = false;
  assert.deepEqual(withoutSkeletonBesideLone([w, sk], true), [w, sk], "the knob off");
});

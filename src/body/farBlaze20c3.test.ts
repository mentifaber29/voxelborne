// Round 20c3 (docs/phases/20c3.md): the owner's word on 20c2's questions 2 and 3. Q2: the vanilla mode stays vanilla, only what a
// real player could see or hear; a shot heard behind while walking is turned to and blocked, but no fireball is read from the
// server's data (farBlaze.ts perceivedShotKnobs.vanilla). Q3: 20c's cover after a hit reads the blaze's sight from its eyes
// (perceivedShotKnobs.coverEyes, reflexes.ts; measured on the server). The readings on 20c's scene: z20f-s7's stand on the
// fortress's bridge, the bot facing west, a blaze 23 off and 5 up, 57 degrees off the look (out of the view).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { BLAZE_SHOOT_EVENT, FIREBALL_SEEN_WITHIN, HEARD_SLACK_MS, SHOT_HEARD_RANGE, ageAtWay, blazeShotAtBot, farBlazeKnobs, fireballInView, fireballPerceived, fireballSeen, noteShotHeard, perceivedOnly, perceivedShotKnobs, shotHeard, shotHeardFrom, walkOnKnobs, watchBlazeShots } from "./farBlaze";
import { forgetMobs } from "./mobKnown";
import { OPEN, VANILLA, setPerception } from "./perception";
import { faceShot, incomingProjectile, noteBlazeShots, shotComing } from "./shield";
import { siteBot, siteWorld } from "./testing/siteWorld";
import { setCagePhase } from "./cagePhase";
import { lineOfSight } from "./sight";
import { listenForSounds } from "./hearing";
import { trackAttackers } from "./threats";
import { shotSightKnobs } from "./shotSight";

const knobsWere = { ...farBlazeKnobs };
const walkWere = { ...walkOnKnobs };
const perceivedWere = { ...perceivedShotKnobs };
const sightWere = { ...shotSightKnobs };
afterEach(() => {
  Object.assign(farBlazeKnobs, knobsWere);
  Object.assign(walkOnKnobs, walkWere);
  Object.assign(perceivedShotKnobs, perceivedWere);
  Object.assign(shotSightKnobs, sightWere);
});

const WEST = Math.PI / 2;
const BLAZE = new Vec3(-351.1, 57.6, 989.3);
const STAND = new Vec3(-338.5, 53, 970.3);
/** The blaze's muzzle (vanilla: its middle and 0.5 up), and the cell its shot's sound is played at. */
const MUZZLE = BLAZE.offset(0, 0.9 + 0.5, 0);
const BLAZE_CELL = BLAZE.floored();

interface Scene {
  bot: Bot;
  client: EventEmitter;
  entities: Record<number, Entity>;
  blaze: Entity;
  fireball: (id: number, at: Vec3, v: Vec3) => Entity;
  /** The bot's look turned to a point (mineflayer's yaw and pitch). */
  face: (p: Vec3) => void;
  wall: boolean | "low";
}

/**
 * 20c's scene: the bridge (y 52), the bot at z20f-s7's stand facing west, the blaze where the run's fired from; `wall` a wall of
 * bricks between them; "low" one 4 high at z 984 (its top at 57: over the line to the blaze's cell's middle, under its eyes).
 */
function scene(wall: boolean | "low" = false): Scene {
  const rows: Array<[number, number, Array<[number, number, number]>]> = [];
  for (let z = 960; z <= 1000; z++) rows.push([52, z, [[0, 41, 1]]]);
  // A wall at z 976 from x -360 to -320, y 53 to 60 (between the stand and the blaze).
  if (wall === true) for (let y = 53; y <= 60; y++) rows.push([y, 976, [[0, 41, 1]]]);
  if (wall === "low") for (let y = 53; y <= 56; y++) rows.push([y, 984, [[0, 41, 1]]]);
  const fixture = { name: "bridge20c3", dim: "the_nether", kept: { x0: -360, x1: -320, y0: 52, y1: 60, z0: 960, z1: 1000 }, from: "test", palette: ["minecraft:air", "minecraft:nether_bricks"], rows };
  const world = siteWorld(fixture as never, () => "minecraft:air", 1);
  const { on: _on, ...base } = siteBot(world, STAND) as unknown as Record<string, unknown>;
  const client = new EventEmitter();
  const emitter = new EventEmitter();
  const entities: Record<number, Entity> = {};
  const self = { id: 1, name: "player", type: "player", username: "Test20c3", position: STAND.clone(), velocity: new Vec3(0, 0, 0), onGround: true, height: 1.8, width: 0.6, eyeHeight: 1.62, yaw: WEST, pitch: 0, metadata: [], effects: {} };
  const controlState = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };
  const looks: Array<{ yaw: number; pitch: number; force: boolean }> = [];
  const bot = Object.assign(emitter, base, {
    entity: self,
    entities,
    username: "Test20c3",
    health: 20,
    food: 20,
    heldItem: null,
    usingHeldItem: false,
    inventory: { items: () => [], slots: [] },
    pathfinder: { isMoving: () => false },
    controlState,
    _client: client,
    look: async (yaw: number, pitch: number, force = false) => {
      looks.push({ yaw, pitch, force });
      self.yaw = yaw;
      self.pitch = pitch;
    },
    lookAt: async () => {
      throw new Error("lookAt: a snap");
    }
  }) as unknown as Bot;
  setPerception(bot, VANILLA);
  listenForSounds(bot);
  trackAttackers(bot);
  forgetMobs(bot);
  watchBlazeShots(bot);
  const blaze = { id: 33141, name: "blaze", type: "hostile", position: BLAZE.clone(), velocity: new Vec3(0, 0, 0), height: 1.8, width: 0.6, metadata: [], isValid: true } as unknown as Entity;
  entities[blaze.id] = blaze;
  const fireball = (id: number, p: Vec3, v: Vec3): Entity => {
    client.emit("spawn_entity", { entityId: id, type: bot.registry.entitiesByName.small_fireball.id, objectData: blaze.id, x: p.x, y: p.y, z: p.z });
    const e = { id, name: "small_fireball", type: "projectile", position: p.clone(), velocity: v.clone(), height: 0.3125, width: 0.3125, metadata: [], isValid: true } as unknown as Entity;
    entities[id] = e;
    return e;
  };
  const face = (p: Vec3): void => {
    const eyes = self.position.offset(0, 1.62, 0);
    const d = p.minus(eyes);
    self.yaw = Math.atan2(-d.x, -d.z);
    self.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
  };
  return { bot, client, entities, blaze, fireball, face, wall };
}

/** The direction from the muzzle at the body's middle standing at `feet`. */
function aimFrom(from: Vec3, feet: Vec3): Vec3 {
  return feet.offset(0, 0.9, 0).minus(from).normalize();
}

test("20c3 the scene: the blaze 57 degrees off the look, out of the view; a fireball at its muzzle out of the view, in it once the bot faces the blaze", () => {
  const s = scene();
  const f = s.fireball(701, MUZZLE, aimFrom(MUZZLE, STAND).scaled(0.1));
  assert.equal(fireballInView(s.bot, f), false, "facing west: out of the view");
  s.face(BLAZE.offset(0, 0.9, 0));
  assert.equal(fireballInView(s.bot, f), true, "facing the blaze: in the view");
  // Its draw distance: beyond FIREBALL_SEEN_WITHIN not drawn.
  const far = s.fireball(702, STAND.offset(-FIREBALL_SEEN_WITHIN - 2, 1.6, 0), new Vec3(0.1, 0, 0));
  s.face(far.position);
  assert.equal(fireballInView(s.bot, far), false, `beyond ${FIREBALL_SEEN_WITHIN}: not drawn`);
  const w = scene(true);
  const hidden = w.fireball(703, MUZZLE, aimFrom(MUZZLE, STAND).scaled(0.1));
  w.face(BLAZE.offset(0, 0.9, 0));
  assert.equal(fireballInView(w.bot, hidden), false, "behind a wall: not in sight");
});

test("20c3 the guard's look in the vanilla profile: a fireball out of the view is not read; once seen it is, and kept after a glance away; open, the knob off and the cage as before", () => {
  const s = scene();
  const { bot } = s;
  s.fireball(801, MUZZLE, aimFrom(MUZZLE, STAND).scaled(0.1));
  assert.equal(perceivedOnly(bot), true);
  assert.equal(incomingProjectile(bot), null, "vanilla: out of the view, not read");
  noteBlazeShots(bot);
  assert.equal(blazeShotAtBot(bot, s.blaze.id), false, "nor its blaze noted as shooting at the bot");
  perceivedShotKnobs.vanilla = false;
  assert.equal(incomingProjectile(bot)?.id, 801, "the knob off: 20c's far look reads it (the line)");
  perceivedShotKnobs.vanilla = true;
  setPerception(bot, OPEN);
  assert.equal(incomingProjectile(bot)?.id, 801, "open: as before");
  setPerception(bot, VANILLA);
  // The cage's phase: its own rules (no far look there: a fireball within 12, out of the view, read as before).
  const dir = aimFrom(MUZZLE, STAND);
  s.fireball(811, MUZZLE.plus(dir.scaled(15)), dir.scaled(1.5));
  setCagePhase(bot, "farm", { x0: -340, x1: -336, y0: 53, y1: 56, z0: 968, z1: 972 } as never);
  assert.equal(incomingProjectile(bot)?.id, 811, "the cage's phase: its own rules, the read as before");
  setCagePhase(bot, null);
  delete s.entities[811];
  assert.equal(incomingProjectile(bot), null, "vanilla again: not read");
  // Turned to it: seen, read; then a glance away: kept (a player follows what he saw).
  const westYaw = bot.entity.yaw;
  s.face(MUZZLE);
  assert.equal(incomingProjectile(bot)?.id, 801, "seen: its way read (20c's far look)");
  noteBlazeShots(bot);
  assert.equal(blazeShotAtBot(bot, s.blaze.id), true, "its blaze noted as shooting at the bot");
  bot.entity.yaw = westYaw;
  assert.equal(fireballInView(bot, bot.entities[801]), false);
  assert.equal(incomingProjectile(bot)?.id, 801, "kept after a glance away");
  // Arrows are not this round's: one out of the view still read. 20c4 (shotSight.ts shotSightKnobs.arrows) reads it by sight too:
  // with its knob off as 20c3 left it, on not read (shotSight20c4.test.ts).
  s.entities[802] = { id: 802, name: "arrow", type: "projectile", position: STAND.offset(0, 1, 6), velocity: new Vec3(0, 0, -1.5), height: 0.5, width: 0.5, metadata: [], isValid: true } as unknown as Entity;
  delete s.entities[801];
  shotSightKnobs.arrows = false;
  assert.equal(incomingProjectile(bot)?.id, 802, "an arrow behind the bot: read as before (a question for the owner)");
  shotSightKnobs.arrows = true;
  assert.equal(incomingProjectile(bot), null, "20c4: an arrow behind the bot, out of the view: not read");
});

test("20c3 the tick's end notes the fireballs in the view (the physics tick's microtask)", async () => {
  const s = scene();
  const f = s.fireball(901, MUZZLE, aimFrom(MUZZLE, STAND).scaled(0.1));
  s.bot.emit("physicsTick");
  await Promise.resolve();
  assert.equal(fireballSeen(s.bot, f), false, "out of the view at the tick's end");
  s.face(MUZZLE);
  s.bot.emit("physicsTick");
  await Promise.resolve();
  s.bot.entity.yaw = WEST;
  assert.equal(fireballPerceived(s.bot, f), true, "in the view at a tick's end: seen, kept");
});

test("20c3 a shot heard: within 32, out of the view, an open line to it: the blaze answered until its fireball is seen, gone or its flight over", () => {
  const s = scene();
  const { bot, client } = s;
  let heardEvents = 0;
  bot.on("blaze_shot_heard" as never, (() => void heardEvents++) as never);
  client.emit("world_event", { effectId: 1016, location: BLAZE_CELL, data: 0, global: false });
  assert.equal(shotHeard(bot), null, "a ghast's shot (1016) is not a blaze's");
  const t0 = Date.now();
  client.emit("world_event", { effectId: BLAZE_SHOOT_EVENT, location: BLAZE_CELL, data: 0, global: false });
  assert.equal(heardEvents, 1, "told as it came");
  const heard = shotHeard(bot, t0);
  assert.equal(heard?.blaze.id, s.blaze.id, "the blaze that shot, 23 off behind the bot's left");
  assert.ok(heard && heard.point.distanceTo(BLAZE_CELL.offset(0.5, 0.5, 0.5)) < 1e-9, "its sound's place");
  assert.equal(shotComing(bot, true)?.id, s.blaze.id, "the guard's trigger: the shot heard (with the bursts)");
  assert.equal(shotComing(bot, false), null, "not in a fight at hand (no bursts): no turn away from the mob fought");
  assert.equal(shotHeardFrom(bot, s.blaze.id)?.t, heard?.t);
  // Its fireball's spawn, paired by place and time; not seen yet: still answered; seen: the sight's.
  const f = s.fireball(1001, MUZZLE, aimFrom(MUZZLE, STAND).scaled(0.1));
  assert.equal(shotHeard(bot)?.blaze.id, s.blaze.id, "its fireball unseen: still the shot heard");
  assert.equal(incomingProjectile(bot), null, "its way not read before it is seen");
  s.face(MUZZLE);
  assert.equal(shotHeard(bot), null, "its fireball seen: closed");
  assert.equal(incomingProjectile(bot)?.id, f.id, "its way read now (20c's far look standing)");
  // Its flight over: from 23 off some 1.3 s and the slack.
  bot.emit("entityGone", f);
  delete s.entities[f.id];
  forgetMobs(bot);
  s.bot.entity.yaw = WEST;
  s.bot.entity.pitch = 0;
  noteShotHeard(bot, BLAZE_CELL, t0);
  const flight = ageAtWay(BLAZE.distanceTo(STAND)) * 50;
  assert.ok(shotHeard(bot, t0 + flight) !== null, "within its flight");
  assert.equal(shotHeard(bot, t0 + flight + HEARD_SLACK_MS + 200), null, "its flight over");
  // Its fireball gone (it hit or burst): closed.
  forgetMobs(bot);
  const t1 = Date.now();
  noteShotHeard(bot, BLAZE_CELL, t1);
  const g = s.fireball(1002, MUZZLE, aimFrom(MUZZLE, STAND).scaled(0.1));
  assert.ok(shotHeard(bot, t1) !== null);
  delete s.entities[g.id];
  assert.equal(shotHeard(bot, t1), null, "its fireball gone: closed");
});

test("20c3 a blaze's shot as a sound effect (a command's playsound, as blazeRim11y's drill plays it): heard as the level event; other sounds not", () => {
  const s = scene();
  const { bot, client } = s;
  let heardEvents = 0;
  bot.on("blaze_shot_heard" as never, (() => void heardEvents++) as never);
  const at = { x: Math.round(BLAZE.x * 8), y: Math.round(BLAZE.y * 8), z: Math.round(BLAZE.z * 8) };
  client.emit("sound_effect", { sound: { soundId: 0, data: { soundName: "minecraft:entity.skeleton.shoot" } }, soundCategory: 5, ...at, volume: 2, pitch: 1, seed: 0n });
  assert.equal(shotHeard(bot), null, "a skeleton's shot is not a blaze's");
  assert.equal(heardEvents, 0);
  const t0 = Date.now();
  client.emit("sound_effect", { sound: { soundId: 0, data: { soundName: "minecraft:entity.blaze.shoot" } }, soundCategory: 5, ...at, volume: 2, pitch: 1, seed: 0n });
  assert.equal(heardEvents, 1, "told as it came");
  const heard = shotHeard(bot, t0);
  assert.equal(heard?.blaze.id, s.blaze.id, "the blaze that shot, out of the view");
  assert.ok(heard && heard.point.distanceTo(BLAZE_CELL.offset(0.5, 0.5, 0.5)) < 1e-9, "at the cell it was played in");
  perceivedShotKnobs.vanilla = false;
  assert.equal(shotHeard(bot, t0), null, "the knob off: as 20c2");
});

test("20c3 a shot not answered: beyond 32, in the view (its fireball is seen), behind a wall, the open profile, the cage, the knob off", () => {
  const s = scene();
  const far = BLAZE_CELL.offset(-30, 0, 20);
  s.blaze.position = far.offset(0.5, 0, 0.5);
  assert.ok(far.offset(0.5, 0.5, 0.5).distanceTo(STAND.offset(0, 1.62, 0)) > SHOT_HEARD_RANGE);
  assert.equal(noteShotHeard(s.bot, far), false, `beyond ${SHOT_HEARD_RANGE}: not heard`);
  assert.equal(shotHeard(s.bot), null);
  s.blaze.position = BLAZE.clone();
  // In the view: the fireball is seen with it; no turn.
  s.face(BLAZE.offset(0, 0.9, 0));
  noteShotHeard(s.bot, BLAZE_CELL);
  assert.equal(shotHeard(s.bot), null, "in the view: left to the sight");
  // Behind a wall: heard, not answered (mobKnown.ts's rule for a sound).
  const w = scene(true);
  noteShotHeard(w.bot, BLAZE_CELL);
  assert.equal(shotHeard(w.bot), null, "a wall between: not answered");
  const o = scene();
  noteShotHeard(o.bot, BLAZE_CELL);
  assert.ok(shotHeard(o.bot) !== null);
  setPerception(o.bot, OPEN);
  assert.equal(shotHeard(o.bot), null, "open: the entity's reads as before, no shot heard");
  setPerception(o.bot, VANILLA);
  setCagePhase(o.bot, "build", { x0: -340, x1: -336, y0: 53, y1: 56, z0: 968, z1: 972 } as never);
  assert.equal(shotHeard(o.bot), null, "the cage's phase: its own rules");
  setCagePhase(o.bot, null);
  perceivedShotKnobs.vanilla = false;
  assert.equal(shotHeard(o.bot), null, "the knob off: the line");
});

test("20c3 a shot heard is answered with a line to the blaze that shot (its eyes or its body), not to its cell's middle (the probe's fence)", () => {
  // The probe's far stand (docs/phases/20c3.md): the cell's middle under the blaze hidden by the bridge's fence, its eyes seen.
  const s = scene("low");
  const eye = STAND.offset(0, 1.62, 0);
  assert.equal(lineOfSight(s.bot, eye, BLAZE_CELL.offset(0.5, 0.5, 0.5), BLAZE_CELL), false, "the cell's middle hidden");
  assert.equal(lineOfSight(s.bot, eye, BLAZE.offset(0, 1.53, 0)), true, "its eyes seen");
  noteShotHeard(s.bot, BLAZE_CELL);
  assert.equal(shotHeard(s.bot)?.blaze.id, s.blaze.id, "answered");
});

test("20c3 the turn toward a shot heard: a player's turn (aim.ts, eased, sent a tick at a time), never a snapped lookAt", async () => {
  const s = scene();
  const { bot } = s;
  noteShotHeard(bot, BLAZE_CELL);
  const coming = shotComing(bot, true);
  assert.equal(coming?.id, s.blaze.id);
  const turned = faceShot(bot, coming as Entity);
  // Two more calls while it turns: the same turn.
  void faceShot(bot, coming as Entity);
  for (let i = 0; i < 8; i++) bot.emit("physicsTick");
  await turned;
  const eyes = STAND.offset(0, 1.62, 0);
  const to = BLAZE_CELL.offset(0.5, 0.5, 0.5).minus(eyes);
  const want = Math.atan2(-to.x, -to.z);
  const off = Math.abs(((bot.entity.yaw - want + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
  assert.ok(off < 0.01, `turned to the sound's place (${((off * 180) / Math.PI).toFixed(2)} degrees off)`);
});

test("20c3 the shot heard paired when its fireball's spawn came first", () => {
  const s = scene();
  const f = s.fireball(1101, MUZZLE, aimFrom(MUZZLE, STAND).scaled(0.1));
  noteShotHeard(s.bot, BLAZE_CELL);
  assert.ok(shotHeard(s.bot) !== null, "its fireball unseen");
  s.face(MUZZLE);
  assert.equal(fireballSeen(s.bot, f), true);
  assert.equal(shotHeard(s.bot), null, "paired, seen: closed");
});

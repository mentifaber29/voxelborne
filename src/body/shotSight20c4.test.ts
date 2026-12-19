// Round 20c4 (docs/phases/20c4.md): the owner's word on 20c3's question 1: in the open profile the projectiles read as before, in
// the vanilla profile only on sight, or heard (turn and block), as 20c3 made the blaze's fireball (shotSight.ts shotSightKnobs).
// The scene: a stone floor (y 63), the bot at (0.5, 64, 0.5) facing north (-z); a skeleton 9.5 behind it (south, +z), out of the
// view; `wall` a wall of stone at z 4 between them; `slit` a wall of stone at z 27 from y 64 to 72 with one open row at y 66 (a
// ghast behind it: its body hidden from the bot's eyes, the line of its eyes open); `lava` a wall of lava there (rim16q's pin);
// `edge` the floor ending 2.5 ahead of the bot (north), nothing under it.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { ghastShots } from "./blastFloor";
import { Mutex, type ActionContext } from "./context";
import { setCagePhase } from "./cagePhase";
import { BLAZE_SHOOT_EVENT, perceivedShotKnobs, shotHeardFrom, watchBlazeShots } from "./farBlaze";
import { fireballComing } from "./fireball";
import { listenForSounds } from "./hearing";
import { firedAtBot } from "./lavaBridge";
import { forgetMobs } from "./mobKnown";
import { OPEN, VANILLA, setPerception } from "./perception";
import { arrowHeardOnly, drawingAt, faceShot, guardStep, guardUp, heardShotFrom, heardTurnOnly, incomingProjectile, shotComing } from "./shield";
import { HEARD_SLACK_MS, SEEN_KEPT_MS, arrowShotHeard, bigShotHeard, drawSeen, projectilePerceived, shotSightKnobs, watchShots } from "./shotSight";
import { siteBot, siteWorld } from "./testing/siteWorld";
import { trackAttackers } from "./threats";
import { beginWait } from "./standstill";
import { safetyOf } from "./tidy";
import { Reflexes, type ReflexHost } from "./reflexes";

const sightWere = { ...shotSightKnobs };
const perceivedWere = { ...perceivedShotKnobs };
afterEach(() => {
  Object.assign(shotSightKnobs, sightWere);
  Object.assign(perceivedShotKnobs, perceivedWere);
});

const STAND = new Vec3(0.5, 64, 0.5);
const NORTH = 0;
const SKELETON = new Vec3(0.5, 64, 10);

interface Scene {
  bot: Bot;
  client: EventEmitter;
  entities: Record<number, Entity>;
  skeleton: Entity;
  looks: Array<{ yaw: number; pitch: number }>;
  activated: { n: number };
  add: (id: number, name: string, at: Vec3, extra?: Record<string, unknown>) => Entity;
  projectile: (id: number, name: string, at: Vec3, v: Vec3) => Entity;
  sound: (name: string, at: Vec3, volume?: number) => void;
  face: (p: Vec3) => void;
}

function scene(wall = false, slit = false, lava = false, edge = false): Scene {
  const rows: Array<[number, number, Array<[number, number, number]>]> = [];
  for (let z = edge ? -2 : -40; z <= 40; z++) rows.push([63, z, [[0, 81, 1]]]);
  if (wall) for (let y = 64; y <= 70; y++) rows.push([y, 4, [[0, 81, 1]]]);
  if (slit) for (let y = 64; y <= 72; y++) if (y !== 66) rows.push([y, 27, [[0, 81, 1]]]);
  if (lava) for (let y = 64; y <= 72; y++) rows.push([y, 27, [[0, 81, 2]]]);
  const fixture = { name: "shot20c4", dim: "overworld", kept: { x0: -40, x1: 40, y0: 63, y1: slit || lava ? 72 : 70, z0: -40, z1: 40 }, from: "test", palette: ["minecraft:air", "minecraft:stone", "minecraft:lava"], rows };
  const world = siteWorld(fixture as never, () => "minecraft:air", 1);
  const { on: _on, ...base } = siteBot(world, STAND) as unknown as Record<string, unknown>;
  const client = new EventEmitter();
  const emitter = new EventEmitter();
  const entities: Record<number, Entity> = {};
  const self = { id: 1, name: "player", type: "player", username: "Test20c4", position: STAND.clone(), velocity: new Vec3(0, 0, 0), onGround: true, height: 1.8, width: 0.6, eyeHeight: 1.62, yaw: NORTH, pitch: 0, metadata: [], effects: {} };
  entities[1] = self as unknown as Entity;
  const looks: Array<{ yaw: number; pitch: number }> = [];
  const activated = { n: 0 };
  const shield = { name: "shield", count: 1 };
  const slots: unknown[] = [];
  slots[45] = shield;
  const bot = Object.assign(emitter, base, {
    entity: self,
    entities,
    username: "Test20c4",
    health: 20,
    food: 20,
    heldItem: null,
    usingHeldItem: false,
    inventory: { items: () => [], slots },
    pathfinder: { isMoving: () => false },
    controlState: { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false },
    _client: client,
    look: async (yaw: number, pitch: number) => {
      looks.push({ yaw, pitch });
      self.yaw = yaw;
      self.pitch = pitch;
    },
    lookAt: async () => {
      throw new Error("lookAt: a snap");
    },
    activateItem: () => {
      activated.n += 1;
    },
    deactivateItem: () => undefined
  }) as unknown as Bot;
  setPerception(bot, VANILLA);
  listenForSounds(bot);
  trackAttackers(bot);
  forgetMobs(bot);
  watchShots(bot);
  const add = (id: number, name: string, at: Vec3, extra: Record<string, unknown> = {}): Entity => {
    const e = { id, name, type: "hostile", position: at.clone(), velocity: new Vec3(0, 0, 0), height: name === "ghast" ? 4 : 1.99, width: 0.6, metadata: [], isValid: true, ...extra } as unknown as Entity;
    entities[id] = e;
    return e;
  };
  const skeleton = add(41, "skeleton", SKELETON);
  const projectile = (id: number, name: string, at: Vec3, v: Vec3): Entity => {
    const e = { id, name, type: "projectile", position: at.clone(), velocity: v.clone(), height: name === "fireball" || name === "dragon_fireball" ? 1 : 0.5, width: 0.5, metadata: [], isValid: true } as unknown as Entity;
    entities[id] = e;
    bot.emit("entitySpawn", e);
    return e;
  };
  const sound = (name: string, at: Vec3, volume = 1): void => {
    client.emit("sound_effect", { sound: { soundId: 0, data: { soundName: `minecraft:${name}` } }, soundCategory: 5, x: Math.round(at.x * 8), y: Math.round(at.y * 8), z: Math.round(at.z * 8), volume, pitch: 1, seed: 0n });
  };
  const face = (p: Vec3): void => {
    const eyes = self.position.offset(0, 1.62, 0);
    const d = p.minus(eyes);
    self.yaw = Math.atan2(-d.x, -d.z);
    self.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
  };
  return { bot, client, entities, skeleton, looks, activated, add, projectile, sound, face };
}

/** An arrow from the skeleton's eyes at the bot's middle, 1.6 a tick. */
function arrowAt(s: Scene, id: number): Entity {
  const from = SKELETON.offset(0, 1.64, 0);
  const v = STAND.offset(0, 0.9, 0).minus(from).normalize().scaled(1.6);
  return s.projectile(id, "arrow", from, v);
}

test("20c4 an arrow from behind, out of the view: in the vanilla profile not read; in the view at its spawn: seen and read, kept after a glance away; open, the knob off, the cage as before", () => {
  const s = scene();
  const a = arrowAt(s, 501);
  assert.equal(projectilePerceived(s.bot, a), false, "behind the bot: not seen");
  assert.equal(incomingProjectile(s.bot), null, "vanilla: not read");
  setPerception(s.bot, OPEN);
  assert.equal(incomingProjectile(s.bot)?.id, 501, "open: read as before");
  setPerception(s.bot, VANILLA);
  shotSightKnobs.arrows = false;
  assert.equal(incomingProjectile(s.bot)?.id, 501, "the knob off: 20c3's line");
  shotSightKnobs.arrows = true;
  setCagePhase(s.bot, "farm", { x0: -2, x1: 2, y0: 64, y1: 67, z0: -2, z1: 2 } as never);
  assert.equal(incomingProjectile(s.bot)?.id, 501, "the cage's phase: its own rules, read as before");
  setCagePhase(s.bot, null);
  delete s.entities[501];
  // The bot facing the skeleton: the arrow seen at its spawn, read, and kept when the bot looks away.
  s.face(SKELETON.offset(0, 1.6, 0));
  const b = arrowAt(s, 502);
  assert.equal(incomingProjectile(s.bot)?.id, 502, "seen leaving the bow: read");
  s.bot.entity.yaw = NORTH;
  s.bot.entity.pitch = 0;
  assert.equal(projectilePerceived(s.bot, b), true, "kept for its flight");
  assert.equal(incomingProjectile(s.bot)?.id, 502);
});

test("20c4 a skeleton's shot heard behind the bot: answered with the bursts (the shield up, the eased turn), until its arrow is seen, gone, or its flight over", async () => {
  const s = scene();
  let told = 0;
  s.bot.on("shot_heard" as never, (() => void told++) as never);
  const t0 = Date.now();
  s.sound("entity.skeleton.shoot", SKELETON);
  assert.equal(told, 1, "told as it came");
  const heard = arrowShotHeard(s.bot, t0);
  assert.equal(heard?.shooter.id, 41, "the skeleton that shot, 9.5 behind");
  assert.equal(shotComing(s.bot, true)?.id, 41, "the guard's trigger: the shot heard (with the bursts)");
  assert.equal(shotComing(s.bot, false), null, "not in a fight at hand (no bursts)");
  assert.ok(heardShotFrom(s.bot, s.skeleton));
  // The guard's step: the shield up (arm A, raiseAtSound on) and the turn by look(), never a snap.
  assert.equal(guardStep(s.bot), true, "the guard up");
  assert.equal(s.activated.n, 1, "the shield raised at the sound");
  const turned = faceShot(s.bot, s.skeleton);
  for (let i = 0; i < 8; i++) s.bot.emit("physicsTick");
  await turned;
  assert.ok(s.looks.length >= 2, `turned in eased steps (${s.looks.length} looks)`);
  const off = Math.abs(((s.bot.entity.yaw - Math.PI + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
  assert.ok(off < 0.05, `turned toward the sound behind (${((off * 180) / Math.PI).toFixed(1)} degrees off)`);
  // Its arrow: paired, unseen, still answered; seen (the bot now faces it): closed.
  s.bot.entity.yaw = NORTH;
  const a = arrowAt(s, 601);
  assert.equal(arrowShotHeard(s.bot)?.shooter.id, 41, "its arrow unseen: still the shot heard");
  s.face(SKELETON.offset(0, 1.6, 0));
  assert.equal(projectilePerceived(s.bot, a), true);
  assert.equal(arrowShotHeard(s.bot), null, "its arrow seen: closed");
  // The flight's time: 9.5 off at 1.5 a tick, some 0.4 s, and the slack.
  forgetMobs(s.bot);
  s.bot.entity.yaw = NORTH;
  s.bot.entity.pitch = 0;
  s.bot.emit("entityGone", a);
  delete s.entities[601];
  const t1 = Date.now();
  s.sound("entity.skeleton.shoot", SKELETON);
  assert.ok(arrowShotHeard(s.bot, t1 + 300) !== null, "within its flight");
  assert.equal(arrowShotHeard(s.bot, t1 + 400 + HEARD_SLACK_MS + 100), null, "its flight over");
});

test("20c4 raiseAtSound off (arm B): a shot heard is turned to, the shield not raised; a seen arrow that would hit raises it", async () => {
  const s = scene();
  shotSightKnobs.raiseAtSound = false;
  s.sound("entity.skeleton.shoot", SKELETON);
  assert.equal(guardStep(s.bot), false, "the turn only: no guard up");
  assert.equal(s.activated.n, 0, "the shield not raised at the sound");
  for (let i = 0; i < 3; i++) s.bot.emit("physicsTick");
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(s.looks.length >= 1, "the turn begun");
  // Facing the skeleton, its arrow seen at its spawn: the line's test raises the shield (the look at a seen arrow as before).
  (s.bot as unknown as { lookAt: () => Promise<void> }).lookAt = async () => undefined;
  s.face(SKELETON.offset(0, 1.6, 0));
  arrowAt(s, 701);
  assert.equal(guardStep(s.bot), true, "the seen arrow: the guard up");
  assert.equal(s.activated.n, 1);
});

test("20c4 the answer by family (section 5's measure): an arrow's shot heard raises the shield at the sound (arm A), a blaze's is turned to only (arm B); each knob flips its own", () => {
  const s = scene();
  watchBlazeShots(s.bot);
  // An arrow's shot heard: raised at the sound by default.
  s.sound("entity.skeleton.shoot", SKELETON);
  assert.equal(heardTurnOnly(s.bot, s.skeleton), false, "an arrow's: arm A");
  shotSightKnobs.raiseAtSound = false;
  assert.equal(heardTurnOnly(s.bot, s.skeleton), true, "raiseAtSound off: arm B");
  shotSightKnobs.raiseAtSound = true;
  // A blaze's shot heard 9.5 behind (its level event at its cell): turned to only by default, the shield not raised.
  forgetMobs(s.bot);
  delete s.entities[41];
  const blaze = s.add(42, "blaze", SKELETON);
  s.client.emit("world_event", { effectId: BLAZE_SHOOT_EVENT, location: { x: Math.floor(SKELETON.x), y: Math.floor(SKELETON.y), z: Math.floor(SKELETON.z) }, data: 0, global: false });
  assert.ok(shotHeardFrom(s.bot, 42), "the blaze's shot heard");
  assert.equal(heardTurnOnly(s.bot, blaze), true, "a blaze's: arm B");
  assert.equal(guardStep(s.bot), false, "the turn only: no guard up");
  assert.equal(s.activated.n, 0, "the shield not raised at the sound");
  shotSightKnobs.raiseAtBlazeSound = true;
  assert.equal(heardTurnOnly(s.bot, blaze), false, "raiseAtBlazeSound on: arm A (20c3 as built)");
  assert.equal(guardStep(s.bot), true, "the guard up at the sound");
  assert.equal(s.activated.n, 1);
});

test("20c4 a shot not answered: behind a full wall, beyond 16, in the view, the open profile, the knob off; a crossbow's and a drowned's are heard", () => {
  const w = scene(true);
  w.sound("entity.skeleton.shoot", SKELETON);
  assert.equal(arrowShotHeard(w.bot), null, "behind a full wall: not answered (20c3's question 3 as built)");
  const s = scene();
  s.skeleton.position = new Vec3(0.5, 64, 20);
  s.sound("entity.skeleton.shoot", s.skeleton.position);
  assert.equal(arrowShotHeard(s.bot), null, "beyond 16 at volume 1: not heard");
  s.skeleton.position = SKELETON.clone();
  forgetMobs(s.bot);
  s.face(SKELETON.offset(0, 1.6, 0));
  s.sound("entity.skeleton.shoot", SKELETON);
  assert.equal(arrowShotHeard(s.bot), null, "in the view: left to the sight");
  s.bot.entity.yaw = NORTH;
  s.bot.entity.pitch = 0;
  forgetMobs(s.bot);
  s.sound("entity.skeleton.shoot", SKELETON);
  setPerception(s.bot, OPEN);
  assert.equal(arrowShotHeard(s.bot), null, "open: none (every arrow read as before)");
  setPerception(s.bot, VANILLA);
  shotSightKnobs.arrows = false;
  assert.equal(arrowShotHeard(s.bot), null, "the knob off: none");
  shotSightKnobs.arrows = true;
  assert.equal(arrowShotHeard(s.bot)?.shooter.id, 41);
  // A pillager's crossbow, a drowned's trident.
  const p = scene();
  delete p.entities[41];
  p.add(42, "pillager", new Vec3(6.5, 64, 6.5));
  p.sound("item.crossbow.shoot", new Vec3(6.5, 64, 6.5));
  assert.equal(arrowShotHeard(p.bot)?.shooter.name, "pillager");
  const d = scene();
  delete d.entities[41];
  d.add(43, "drowned", new Vec3(-5.5, 64, 7.5));
  d.sound("entity.drowned.shoot", new Vec3(-5.5, 64, 7.5));
  assert.equal(arrowShotHeard(d.bot)?.shooter.name, "drowned");
  // A sound with no shooter of its kind there: not answered.
  d.sound("entity.skeleton.shoot", new Vec3(-5.5, 64, 7.5));
  assert.equal(arrowShotHeard(d.bot)?.shooter.name, "drowned", "the skeleton's sound with no skeleton: only the drowned's");
});

test("20c4 a bow drawn: in the vanilla profile only from a shooter in the view, kept 3 s after; open and the knob off as before", () => {
  const s = scene();
  (s.skeleton as unknown as { metadata: unknown[] }).metadata[8] = 1;
  assert.equal(drawingAt(s.bot), null, "drawing behind the bot: not seen");
  setPerception(s.bot, OPEN);
  assert.equal(drawingAt(s.bot)?.id, 41, "open: as before (a line, no view)");
  setPerception(s.bot, VANILLA);
  shotSightKnobs.draws = false;
  assert.equal(drawingAt(s.bot)?.id, 41, "the knob off: 20c3's line");
  shotSightKnobs.draws = true;
  s.face(SKELETON.offset(0, 1.6, 0));
  const t0 = Date.now();
  assert.equal(drawingAt(s.bot)?.id, 41, "in the view: read");
  s.bot.entity.yaw = NORTH;
  s.bot.entity.pitch = 0;
  assert.equal(drawingAt(s.bot)?.id, 41, "a glance away: kept");
  assert.equal(drawSeen(s.bot, s.skeleton, t0 + SEEN_KEPT_MS + 100), false, "kept 3 s, not more");
});

test("20c4 a ghast: its fireball out of the view not read, its shot heard (level event 1016) answered by a turn; its charge only in the view; the dragon's the same (1017)", () => {
  const s = scene();
  delete s.entities[41];
  const ghastAt = new Vec3(0.5, 72, 30.5);
  const ghast = s.add(51, "ghast", ghastAt);
  // Its charge (metadata 16 true) behind the bot.
  (ghast as unknown as { metadata: unknown[] }).metadata[16] = true;
  assert.equal(ghastShots(s.bot).length, 0, "its charge out of the view: not read");
  setPerception(s.bot, OPEN);
  assert.equal(ghastShots(s.bot).length, 1, "open: read as before");
  setPerception(s.bot, VANILLA);
  (ghast as unknown as { metadata: unknown[] }).metadata[16] = false;
  // Its shot heard as the client gets it, then its fireball 4 ahead of it.
  s.client.emit("world_event", { effectId: 1016, location: ghastAt.floored(), data: 0, global: false });
  const heard = bigShotHeard(s.bot);
  assert.equal(heard?.shooter.id, 51, "the ghast's shot heard, out of the view");
  assert.equal(heard?.family, "ghast");
  const from = ghastAt.offset(0, 2.5, -4);
  const f = s.projectile(52, "fireball", from, STAND.offset(0, 0.9, 0).minus(from).normalize().scaled(0.1));
  assert.equal(ghastShots(s.bot).filter((x) => x.fireball).length, 0, "its fireball unseen: not read");
  assert.equal(projectilePerceived(s.bot, f), false);
  s.face(from);
  assert.equal(ghastShots(s.bot).filter((x) => x.fireball).length, 1, "turned to it: seen, read");
  assert.equal(bigShotHeard(s.bot), null, "its fireball seen: the shot closed");
  shotSightKnobs.ghasts = false;
  s.bot.entity.yaw = NORTH;
  // The dragon's.
  const d = scene();
  delete d.entities[41];
  const dragonAt = new Vec3(0.5, 80, 40.5);
  d.add(61, "ender_dragon", dragonAt, { height: 8, width: 16 });
  d.client.emit("world_event", { effectId: 1017, location: dragonAt.floored(), data: 0, global: false });
  assert.equal(bigShotHeard(d.bot)?.shooter.id, 61, "the dragon's shot heard");
  const dfrom = dragonAt.offset(0, 2, -6);
  d.projectile(62, "dragon_fireball", dfrom, STAND.offset(0, 0.9, 0).minus(dfrom).normalize().scaled(0.5));
  assert.equal(fireballComing(d.bot), null, "its fireball unseen: no dodge");
  setPerception(d.bot, OPEN);
  assert.equal(fireballComing(d.bot)?.id, 62, "open: as before");
});

test("20c4 the waits: the cleanup's and the lava bridge's take a projectile flying only once seen, a shot heard still answered too", () => {
  const s = scene();
  delete s.entities[41];
  const from = new Vec3(0.5, 66, 20.5);
  s.projectile(71, "fireball", from, new Vec3(0, 0, -0.5));
  assert.equal(safetyOf(s.bot).projectile, null, "the cleanup: out of the view, not read");
  assert.equal(firedAtBot(s.bot), null, "the lava bridge: not read");
  setPerception(s.bot, OPEN);
  assert.equal(safetyOf(s.bot).projectile, "fireball", "open: as before");
  assert.ok(firedAtBot(s.bot));
  setPerception(s.bot, VANILLA);
  shotSightKnobs.waits = false;
  shotSightKnobs.ghasts = false;
  assert.equal(safetyOf(s.bot).projectile, "fireball", "the knobs off: as before");
  shotSightKnobs.waits = true;
  shotSightKnobs.ghasts = true;
  delete s.entities[71];
  s.add(41, "skeleton", SKELETON);
  s.sound("entity.skeleton.shoot", SKELETON);
  assert.match(firedAtBot(s.bot) ?? "", /skeleton's shot heard/, "the lava bridge: a shot heard");
});

// ---- 20c4's second cut (shotSightKnobs.turnBeside, docs/phases/20c4.md section 6) ----------------------------------------

test("20c4 turnBeside: a ghast's shot heard from behind a slit or a wall of lava (its body hidden from the bot's eyes, its shot's line open): answered; with the knob off not", () => {
  const s = scene(false, true);
  delete s.entities[41];
  // The ghast's feet at y 64 behind the slit at z 27: its eyes (66.6) in the open row, its body's points (64.1, 66, 67.4, 67.9) not.
  s.add(51, "ghast", new Vec3(0.5, 64, 30.5), { height: 4 });
  s.client.emit("world_event", { effectId: 1016, location: new Vec3(0, 64, 30), data: 0, global: false });
  assert.equal(bigShotHeard(s.bot)?.shooter.id, 51, "its shot's line open: answered");
  shotSightKnobs.turnBeside = false;
  assert.equal(bigShotHeard(s.bot), null, "the first cut: its body out of the eyes' lines, not answered");
  shotSightKnobs.turnBeside = true;
  // A ghast behind a wall of lava (rim16q's pin: the ghast in the lava sea): the eyes do not see through it, its shot's line goes
  // through (vanilla's ghast sees the player through fluids).
  const l = scene(false, false, true);
  delete l.entities[41];
  l.add(51, "ghast", new Vec3(0.5, 64, 30.5), { height: 4 });
  l.client.emit("world_event", { effectId: 1016, location: new Vec3(0, 64, 30), data: 0, global: false });
  assert.equal(bigShotHeard(l.bot)?.shooter.id, 51, "behind lava: answered");
  shotSightKnobs.turnBeside = false;
  assert.equal(bigShotHeard(l.bot), null, "behind lava, the first cut: not answered");
});

type TurnInternals = {
  turnToBigShot(): void;
  acting: boolean;
  current: { name: string; controller: AbortController } | null;
  takeover: Promise<void> | null;
  meal: { controller: AbortController; since: number } | null;
  handLock: { locked: boolean } | null;
};

/** The reflexes on the scene's bot, a ghast 30 behind it shooting (its shot heard): whether the head turned toward it with `set`'s state;
 * `program` a program running (the host busy), its cuts' reasons kept in `cuts`. */
function ghastTurn(set: (r: TurnInternals, s: Scene) => void, program?: { cuts: string[] }): boolean {
  const s = scene();
  const activity = { fighting: false };
  const interrupt = (why: string): boolean => {
    program?.cuts.push(why);
    return !!program;
  };
  const host: ReflexHost = { bot: s.bot, context: (signal: AbortSignal): ActionContext => ({ bot: s.bot, signal, hand: new Mutex(), activity }) as ActionContext, interrupt, busy: !!program, activity, addEvent: () => undefined, msSinceDamage: () => 60000 };
  const r = new Reflexes(host) as unknown as TurnInternals;
  set(r, s);
  let turned = 0;
  s.bot.on("sound_turn" as never, (() => void turned++) as never);
  const ghastAt = new Vec3(0.5, 72, 30.5);
  s.add(51, "ghast", ghastAt);
  s.client.emit("world_event", { effectId: 1016, location: ghastAt.floored(), data: 0, global: false });
  assert.ok(bigShotHeard(s.bot), "the shot heard and answered");
  r.turnToBigShot();
  for (let i = 0; i < 4; i++) s.bot.emit("physicsTick");
  return turned > 0;
}

test("20c4 turnBeside: a ghast's shot heard is turned to beside the reflexes' meal, a quiet chore with its hand free and the guard's shield up; not beside another reaction, a chore's held hand, or with the knob off", () => {
  const meal = (r: TurnInternals, s: Scene): void => {
    r.acting = true;
    r.meal = { controller: new AbortController(), since: Date.now() };
    (s.bot as unknown as { usingHeldItem: boolean }).usingHeldItem = true;
  };
  const chore = (name: string) => (r: TurnInternals): void => {
    r.acting = true;
    r.current = { name, controller: new AbortController() };
    r.takeover = new Promise<void>(() => undefined);
  };
  const shield = (_r: TurnInternals, s: Scene): void => {
    // The guard's shield up at a skeleton's shot heard (arm A), held.
    s.sound("entity.skeleton.shoot", SKELETON);
    assert.equal(guardStep(s.bot), true);
    (s.bot as unknown as { usingHeldItem: boolean }).usingHeldItem = true;
  };
  assert.equal(ghastTurn(() => undefined), true, "nothing under way: turned (the first cut too)");
  assert.equal(ghastTurn(meal), true, "the meal: turned");
  assert.equal(ghastTurn(chore("early_gear")), true, "a quiet chore: turned");
  assert.equal(ghastTurn(shield), true, "the guard's shield up: turned");
  assert.equal(ghastTurn(chore("flee")), false, "another reaction: not");
  assert.equal(ghastTurn((r) => {
    chore("early_gear")(r);
    r.handLock = { locked: true };
  }), false, "the chore's hand held (a block placed): not");
  shotSightKnobs.turnBeside = false;
  assert.equal(ghastTurn(meal), false, "the first cut: the meal holds the head");
  assert.equal(ghastTurn(chore("early_gear")), false, "the first cut: the chore holds it");
  assert.equal(ghastTurn(shield), false, "the first cut: the shield up holds it");
  assert.equal(ghastTurn(() => undefined), true, "the first cut: nothing under way, turned");
});

test("20c4 turnBeside: a program standing that steers the head (mc.pearlHunt's look round, rim16q's walk) is cut for the turn at a ghast's shot heard; not a declared mc.wait, not with the knob off", () => {
  // 20c4 as merged: 20c5's lookPause off (docs/phases/20c5.md; its reading in shotSight20c5.test.ts: not cut, the look round held).
  shotSightKnobs.lookPause = false;
  const standing = { cuts: [] as string[] };
  assert.equal(ghastTurn(() => undefined, standing), true, "a program standing: turned");
  assert.equal(standing.cuts.length, 1, "and cut once");
  assert.match(standing.cuts[0], /^a ghast's shot heard 31 blocks away out of the view: the turn toward it$/);
  const waiting = { cuts: [] as string[] };
  assert.equal(ghastTurn((_r, s) => void beginWait(s.bot, "mc.wait"), waiting), true, "mc.wait declared: turned");
  assert.deepEqual(waiting.cuts, [], "the wait leaves the head free: not cut");
  const crafting = { cuts: [] as string[] };
  assert.equal(ghastTurn((r) => void (r.handLock = { locked: true }), crafting), false, "the program's hand held (a craft): neither turned");
  assert.deepEqual(crafting.cuts, [], "nor cut");
  shotSightKnobs.turnBeside = false;
  const first = { cuts: [] as string[] };
  assert.equal(ghastTurn(() => undefined, first), true, "the first cut: turned beside the program");
  assert.deepEqual(first.cuts, [], "the first cut: the program not cut");
});

test("20c4 coverWalk: take_cover's walk goes on at an arrow's shot heard only (no shield, no turn); a seen arrow coming as the line; standing, another reaction or the knob off as the first cut", () => {
  type Beside = { shieldBeside(): boolean; current: { name: string; controller: AbortController } | null; acting: boolean };
  const beside = (name: string, walking: boolean, arrow = false): { up: boolean; s: Scene } => {
    const s = scene();
    const activity = { fighting: false };
    const host: ReflexHost = { bot: s.bot, context: (signal: AbortSignal): ActionContext => ({ bot: s.bot, signal, hand: new Mutex(), activity }) as ActionContext, interrupt: () => false, busy: false, activity, addEvent: () => undefined, msSinceDamage: () => 60000 };
    const r = new Reflexes(host) as unknown as Beside;
    r.acting = true;
    r.current = { name, controller: new AbortController() };
    (s.bot as unknown as { controlState: Record<string, boolean> }).controlState.forward = walking;
    (s.bot as unknown as { lookAt: () => Promise<void> }).lookAt = async () => undefined;
    s.sound("entity.skeleton.shoot", SKELETON);
    if (arrow) {
      s.face(SKELETON.offset(0, 1.6, 0));
      arrowAt(s, 801);
    }
    r.shieldBeside();
    return { up: guardUp(s.bot), s };
  };
  const heardOnly = beside("take_cover", true);
  assert.equal(arrowHeardOnly(heardOnly.s.bot), true, "the shot heard only");
  assert.equal(heardOnly.up, false, "take_cover walking: the shield not raised at the sound");
  assert.equal(heardOnly.s.activated.n, 0);
  assert.equal(beside("take_cover", true, true).up, true, "its arrow seen coming: the guard as the line");
  assert.equal(beside("take_cover", false).up, true, "take_cover standing (at its cover): arm A");
  assert.equal(beside("defend", true).up, true, "another reaction: arm A");
  shotSightKnobs.coverWalk = false;
  assert.equal(beside("take_cover", true).up, true, "the knob off: the first cut (arm A)");
});

test("20c4 turnBeside: a quiet chore that keeps the head from a ghast's shot heard (its hand, its window, its own looks after the turn) gives way where its push from the shot's side carries the bot over a deadly edge; not on a wide floor, its fireball seen, or with the knob off", () => {
  type Under = { choreUnderHeardGhast(): { why: string; t: number } | null; bigShotTurnedTo: number };
  const under = (edge: boolean, set: (r: Under, s: Scene) => void = () => undefined): { why: string; t: number } | null => {
    const s = scene(false, false, false, edge);
    delete s.entities[41];
    const activity = { fighting: false };
    const host: ReflexHost = { bot: s.bot, context: (signal: AbortSignal): ActionContext => ({ bot: s.bot, signal, hand: new Mutex(), activity }) as ActionContext, interrupt: () => false, busy: false, activity, addEvent: () => undefined, msSinceDamage: () => 60000 };
    const r = new Reflexes(host) as unknown as Under;
    // The ghast 30 behind (south) and 8 up: its hit pushes the bot north, over the floor's end 2.5 ahead.
    const ghastAt = new Vec3(0.5, 72, 30.5);
    s.add(51, "ghast", ghastAt);
    s.client.emit("world_event", { effectId: 1016, location: ghastAt.floored(), data: 0, global: false });
    set(r, s);
    return r.choreUnderHeardGhast();
  };
  const edge = under(true);
  assert.match(edge?.why ?? "", /^a ghast's shot heard 31 blocks away \(its fireball out of the view\); a chore under way where its hit's push carries the bot over a deadly edge within 5$/);
  assert.ok(edge && Math.abs(edge.t - Date.now()) < 1000, "the shot's time, for the turn again");
  assert.equal(under(false), null, "a wide floor: the chore goes on");
  // ghastPier13z's pier: turned to at the shot, the chore's own look (its table) took the head off before the fireball was seen.
  assert.ok(under(true, (r) => (r.bigShotTurnedTo = Date.now() + 1000)), "turned to, the fireball not seen yet: gives way still");
  assert.equal(under(true, (_r, s) => {
    // Its fireball 4 ahead of the ghast, turned to and seen: the shot answered no more, the line's reads (13z's choreUnderGhast).
    const from = new Vec3(0.5, 74.5, 26.5);
    s.projectile(61, "fireball", from, STAND.offset(0, 0.9, 0).minus(from).normalize().scaled(0.1));
    s.face(from);
  }), null, "its fireball seen: choreUnderGhast's (the line's)");
  shotSightKnobs.turnBeside = false;
  assert.equal(under(true), null, "the knob off: the first cut");
});

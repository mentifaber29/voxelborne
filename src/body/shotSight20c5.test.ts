// Round 20c5 (docs/phases/20c5.md): the owner's answer to 20c4's question 5 (his 200): a program that steers the head
// (mc.pearlHunt's look round) is no longer cut at a ghast's shot heard out of the view; the look round stops for a moment, the
// body turns toward the shot, then the hunt goes on (shotSight.ts shotSightKnobs.lookPause, holdLookRound, lookRoundHeld;
// frontSight.ts sweepHorizon; reflexes.ts turnToBigShot). The scene: a stone floor (y 63), the bot at (0.5, 64, 0.5) facing
// north (-z), a ghast 30 behind it (south) and 8 up, its shot heard (level event 1016).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { aimAt, installLookFirst, lookAngle, wrapRad, type Look } from "./aim";
import { Mutex, type ActionContext } from "./context";
import { SWEEP_DEG, SWEEP_DEG_PER_TICK, sweepHorizon } from "./frontSight";
import { goesOffAway } from "./ghastHitBack";
import { listenForSounds } from "./hearing";
import { forgetMobs } from "./mobKnown";
import { VANILLA, setPerception } from "./perception";
import { Reflexes, type ReflexHost } from "./reflexes";
import { HELD_WALK_S, LOOK_HOLD_MS, bigShotHeard, bigShotHeardUnseen, heldShotWalks, heldWalkWanted, holdLookRound, lookRoundHeld, shotSightKnobs, watchShots } from "./shotSight";
import { beginWait } from "./standstill";
import { eyePosition, inFrustum } from "./sight";
import { siteBot, siteWorld } from "./testing/siteWorld";
import { trackAttackers } from "./threats";

const DEG = Math.PI / 180;
const sightWere = { ...shotSightKnobs };
afterEach(() => {
  Object.assign(shotSightKnobs, sightWere);
});

const STAND = new Vec3(0.5, 64, 0.5);
const GHAST_AT = new Vec3(0.5, 72, 30.5);

interface Scene {
  bot: Bot;
  client: EventEmitter;
  entities: Record<number, Entity>;
  projectile: (id: number, name: string, at: Vec3, v: Vec3) => Entity;
}

/** The bot on the floor facing north, the reads of the vanilla profile, a ghast 30 behind it (not shot yet). */
function scene(): Scene {
  const rows: Array<[number, number, Array<[number, number, number]>]> = [];
  for (let z = -40; z <= 40; z++) rows.push([63, z, [[0, 81, 1]]]);
  const fixture = { name: "shot20c5", dim: "overworld", kept: { x0: -40, x1: 40, y0: 63, y1: 70, z0: -40, z1: 40 }, from: "test", palette: ["minecraft:air", "minecraft:stone"], rows };
  const world = siteWorld(fixture as never, () => "minecraft:air", 1);
  const { on: _on, ...base } = siteBot(world, STAND) as unknown as Record<string, unknown>;
  const client = new EventEmitter();
  const emitter = new EventEmitter();
  const entities: Record<number, Entity> = {};
  const self = { id: 1, name: "player", type: "player", username: "Test20c5", position: STAND.clone(), velocity: new Vec3(0, 0, 0), onGround: true, height: 1.8, width: 0.6, eyeHeight: 1.62, yaw: 0, pitch: 0, metadata: [], effects: {} };
  entities[1] = self as unknown as Entity;
  const slots: unknown[] = [];
  slots[45] = { name: "shield", count: 1 };
  const bot = Object.assign(emitter, base, {
    entity: self,
    entities,
    username: "Test20c5",
    health: 20,
    food: 20,
    heldItem: null,
    usingHeldItem: false,
    inventory: { items: () => [], slots },
    pathfinder: { isMoving: () => false },
    controlState: { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false },
    _client: client,
    look: async (yaw: number, pitch: number) => {
      self.yaw = yaw;
      self.pitch = pitch;
    },
    lookAt: async () => {
      throw new Error("lookAt: a snap");
    },
    activateItem: () => undefined,
    deactivateItem: () => undefined
  }) as unknown as Bot;
  setPerception(bot, VANILLA);
  listenForSounds(bot);
  trackAttackers(bot);
  forgetMobs(bot);
  watchShots(bot);
  entities[51] = { id: 51, name: "ghast", type: "hostile", position: GHAST_AT.clone(), velocity: new Vec3(0, 0, 0), height: 4, width: 4, metadata: [], isValid: true } as unknown as Entity;
  const projectile = (id: number, name: string, at: Vec3, v: Vec3): Entity => {
    const e = { id, name, type: "projectile", position: at.clone(), velocity: v.clone(), height: 1, width: 1, metadata: [], isValid: true } as unknown as Entity;
    entities[id] = e;
    bot.emit("entitySpawn", e);
    return e;
  };
  return { bot, client, entities, projectile };
}

/** The reflexes on the scene's bot with a program running (the host busy); its cuts' reasons kept. */
function reflexesOn(s: Scene): { reflexes: { turnToBigShot(): void }; cuts: string[]; turns: string[] } {
  const activity = { fighting: false };
  const cuts: string[] = [];
  const host: ReflexHost = {
    bot: s.bot,
    context: (signal: AbortSignal): ActionContext => ({ bot: s.bot, signal, hand: new Mutex(), activity }) as ActionContext,
    interrupt: (why: string) => {
      cuts.push(why);
      return true;
    },
    busy: true,
    activity,
    addEvent: () => undefined,
    msSinceDamage: () => 60000
  };
  const turns: string[] = [];
  s.bot.on("sound_turn" as never, ((line: string) => void turns.push(line)) as never);
  return { reflexes: new Reflexes(host) as unknown as { turnToBigShot(): void }, cuts, turns };
}

function ghastShoots(s: Scene): void {
  s.client.emit("world_event", { effectId: 1016, location: GHAST_AT.floored(), data: 0, global: false });
}

test("20c5 lookPause: a program standing (mc.pearlHunt's look round) is not cut at a ghast's shot heard out of the view; the head turned inside it, its look round held while the shot is answered, let go once its fireball is seen", () => {
  const s = scene();
  const { reflexes, cuts, turns } = reflexesOn(s);
  ghastShoots(s);
  assert.ok(bigShotHeard(s.bot), "the shot heard and answered");
  reflexes.turnToBigShot();
  assert.deepEqual(cuts, [], "not cut");
  assert.equal(turns.length, 1, "turned toward it");
  assert.match(turns[0], /^turning toward a ghast's shot heard 31 blocks away \(entity\.ghast\.shoot\), inside the program: its look round held$/);
  assert.equal(lookRoundHeld(s.bot), true, "the turn under way: the look round held");
  for (let i = 0; i < 8; i++) s.bot.emit("physicsTick");
  return new Promise<void>((resolve) => setImmediate(resolve)).then(() => {
    assert.ok(Math.abs(wrapRad(s.bot.entity.yaw - Math.PI)) < 0.05, `facing the ghast (south): yaw ${(s.bot.entity.yaw / DEG).toFixed(1)}`);
    assert.equal(lookRoundHeld(s.bot), true, "turned, its fireball not seen yet: still held");
    // Its fireball 4 ahead of the ghast toward the bot: in the view now, seen at its spawn: the shot closed, the look round let go.
    const from = GHAST_AT.offset(0, 2.6, -4);
    s.projectile(52, "fireball", from, STAND.offset(0, 0.9, 0).minus(from).normalize().scaled(0.1));
    assert.equal(bigShotHeard(s.bot), null, "its fireball seen: the shot closed");
    assert.equal(lookRoundHeld(s.bot), false, "the look round goes on");
    // Not turned again for the same shot.
    reflexes.turnToBigShot();
    assert.equal(turns.length, 1);
  });
});

test("20c5 lookPause off (20c4 as merged): the program standing is cut for the turn, no look round held; a declared mc.wait is turned beside, not cut, not held", () => {
  shotSightKnobs.lookPause = false;
  const s = scene();
  const { reflexes, cuts, turns } = reflexesOn(s);
  ghastShoots(s);
  reflexes.turnToBigShot();
  assert.deepEqual(cuts, ["a ghast's shot heard 31 blocks away out of the view: the turn toward it"], "cut (20c4)");
  assert.match(turns[0], /^turning toward a ghast's shot heard 31 blocks away \(entity\.ghast\.shoot\)$/);
  assert.equal(lookRoundHeld(s.bot), false, "nothing held");
  shotSightKnobs.lookPause = true;
  const w = scene();
  const waiting = reflexesOn(w);
  beginWait(w.bot, "mc.wait");
  ghastShoots(w);
  waiting.reflexes.turnToBigShot();
  assert.deepEqual(waiting.cuts, [], "mc.wait: not cut");
  assert.equal(waiting.turns.length, 1, "turned");
  assert.equal(lookRoundHeld(w.bot), false, "mc.wait sweeps no look round: nothing held");
});

test("20c5 lookRoundHeld: at most LOOK_HOLD_MS from the turn's start; the knob off lets it go; a turn ended with its shot no longer answered lets it go", async () => {
  const s = scene();
  ghastShoots(s);
  const heard = bigShotHeard(s.bot)!;
  const t0 = Date.now();
  holdLookRound(s.bot, heard.t, new Promise(() => undefined), t0);
  assert.equal(lookRoundHeld(s.bot, t0 + 100), true, "the turn under way");
  assert.equal(lookRoundHeld(s.bot, t0 + LOOK_HOLD_MS + 1), false, "past LOOK_HOLD_MS: let go");
  assert.equal(lookRoundHeld(s.bot, t0 + 100), false, "and gone");
  holdLookRound(s.bot, heard.t, new Promise(() => undefined), t0);
  shotSightKnobs.lookPause = false;
  assert.equal(lookRoundHeld(s.bot, t0 + 100), false, "the knob off: none held");
  shotSightKnobs.lookPause = true;
  // A turn ended (its promise settled) and its shot answered: held; the shooter gone (the shot no longer answered): let go.
  holdLookRound(s.bot, heard.t, Promise.resolve(3), Date.now());
  await new Promise((r) => setImmediate(r));
  assert.equal(lookRoundHeld(s.bot), true, "turned, the shot still answered: held");
  delete s.entities[51];
  assert.equal(lookRoundHeld(s.bot), false, "its shooter gone: the shot not answered, let go");
});

/** A bot whose looks go out tick by tick (aim.ts), for the look round (frontSight11v.test.ts's). */
function tickBot(look: Look): { bot: Bot; looks: Look[]; tick: () => Promise<void> } {
  const looks: Look[] = [];
  const bot = Object.assign(new EventEmitter(), {
    _client: { write: () => undefined },
    entity: { position: new Vec3(0.5, 64, 0.5), yaw: look.yaw, pitch: look.pitch, onGround: true, eyeHeight: 1.62 },
    entities: {},
    getControlState: () => false,
    world: { raycast: () => null }
  }) as unknown as Bot;
  installLookFirst(bot);
  const write = (bot._client as unknown as { write: (n: string, p: Record<string, unknown>) => void }).write;
  const sendLook = (l: Look): void => write("look", { yaw: (Math.PI - l.yaw) / DEG, pitch: -l.pitch / DEG, onGround: true });
  sendLook(look);
  (bot as unknown as { look: (y: number, p: number, f?: boolean) => Promise<void> }).look = async (yaw, pitch) => {
    bot.entity.yaw = yaw;
    bot.entity.pitch = pitch;
    looks.push({ yaw, pitch });
    sendLook({ yaw, pitch });
  };
  const tick = async (): Promise<void> => {
    bot.emit("physicsTick");
    await new Promise((r) => setTimeout(r, 1));
  };
  return { bot, looks, tick };
}

test("20c5 sweepHorizon: held while a turn toward a shot heard is made inside the program (no step of its own meanwhile), then on round its 270, the step the turn took made again; said once as a sound_turn line", async () => {
  const { bot, looks, tick } = tickBot({ yaw: 0, pitch: 0 });
  const lines: string[] = [];
  bot.on("sound_turn" as never, ((line: string) => void lines.push(line)) as never);
  const ctx = { bot, signal: new AbortController().signal } as unknown as ActionContext;
  let sweeping = true;
  const ticker = (async () => {
    while (sweeping) await tick();
  })();
  try {
    const run = sweepHorizon(ctx, () => null);
    // Some steps of the look round, then the turn toward a shot heard behind (a newer aim: it ends the look round's step).
    while (looks.length < 15) await new Promise((r) => setTimeout(r, 1));
    let release!: () => void;
    const turn = aimAt(bot, new Vec3(0.5, 66, 30.5), { perTick: 90, settle: 0, ease: true }).then(() => new Promise<void>((r) => (release = r)));
    holdLookRound(bot, Date.now(), turn);
    // The turn done (south); the hold kept while its promise is open (the shot answered): no look of the look round meanwhile.
    while (release === undefined) await new Promise((r) => setTimeout(r, 1));
    const during = looks.length;
    for (let i = 0; i < 20; i++) await tick();
    assert.equal(looks.length, during, "held: no step");
    assert.ok(Math.abs(wrapRad(bot.entity.yaw - Math.PI)) < 0.01, "facing the shot");
    release();
    const r = await run;
    assert.equal(r.turned, SWEEP_DEG, "round its 270");
    assert.equal(r.stoppedFor, null);
    for (let i = during + 1; i < looks.length; i++) assert.ok(lookAngle(looks[i - 1], looks[i]) <= SWEEP_DEG_PER_TICK + 1e-6, "on at the look round's own pace");
    const end = looks[looks.length - 1];
    assert.ok(Math.abs(wrapRad(end.yaw - SWEEP_DEG * DEG)) < 0.01, `ends where the look round ends: ${(end.yaw / DEG).toFixed(1)}`);
    assert.equal(lines.length, 1);
    assert.match(lines[0], /^the look round held \d+ ms for the turn toward a shot heard, then on$/);
    // The knob off (20c4): a hold set is no hold; the look round goes round without one.
    shotSightKnobs.lookPause = false;
    holdLookRound(bot, Date.now(), new Promise(() => undefined));
    const r2 = await sweepHorizon(ctx, () => null);
    assert.equal(r2.turned, SWEEP_DEG);
    assert.equal(lines.length, 1, "nothing held");
  } finally {
    sweeping = false;
    await ticker;
  }
});

test("20c5 big_shot_seen: the fireball of a shot heard that holds a look round, first seen (at a tick's end or by the look round's wait), wakes the reflexes at once; not without a hold, not with the knob off", async () => {
  const run = async (hold: boolean, readFirst = false): Promise<number> => {
    const s = scene();
    let woken = 0;
    s.bot.on("big_shot_seen" as never, (() => void woken++) as never);
    ghastShoots(s);
    const heard = bigShotHeard(s.bot)!;
    // The turn under way (its aim not ended), or ended (the look round's wait reads the shot).
    if (hold) holdLookRound(s.bot, heard.t, readFirst ? Promise.resolve() : new Promise(() => undefined));
    // Its fireball behind the bot (out of the view): not seen at its spawn, its shot still open.
    const from = GHAST_AT.offset(0, 2.6, -4);
    s.projectile(52, "fireball", from, STAND.offset(0, 0.9, 0).minus(from).normalize().scaled(0.1));
    s.bot.emit("physicsTick");
    await new Promise((r) => setImmediate(r));
    assert.equal(woken, 0, "out of the view: nothing");
    // The head turned to it (the turn's end): seen at the tick's end.
    const eyes = STAND.offset(0, 1.62, 0);
    const d = from.minus(eyes);
    s.bot.entity.yaw = Math.atan2(-d.x, -d.z);
    s.bot.entity.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    if (readFirst) assert.equal(lookRoundHeld(s.bot), false, "the look round's wait reads it first: on");
    s.bot.emit("physicsTick");
    await new Promise((r) => setImmediate(r));
    assert.equal(bigShotHeard(s.bot), null, "seen: the shot closed");
    s.bot.emit("physicsTick");
    await new Promise((r) => setImmediate(r));
    return woken;
  };
  assert.equal(await run(true), 1, "held: woken once");
  // rim16q's walk 2 (20c5): the look round's wait read the fireball first (its shot closed there): woken all the same.
  assert.equal(await run(true, true), 1, "held, the look round's wait first: woken once");
  assert.equal(await run(false), 0, "no hold: as 20c4 (the next tick reads it)");
  shotSightKnobs.lookPause = false;
  assert.equal(await run(true), 0, "the knob off: 20c4");
});

// 20c5's follow-up (docs/phases/20c5.md): on the review tree rim16q's walk was thrown off the rim twice of 8, both by a held shot's
// fireball seen 40 off (1.9 s from its burst) and met by 16q's hit back: once a second swing on the server's answer to the first
// sent the ball back at the bot, once a lone swing struck nothing.

test("20c5 heldWalk: a held shot's fireball seen HELD_WALK_S or more before its burst is answered as between programs; one seen nearer, one seen with no hold, the knob off or lookPause off keep 16q's hit back", async () => {
  assert.equal(HELD_WALK_S, 1.2);
  assert.equal(heldWalkWanted(true, 1.9, true), true, "far, held: as between programs");
  assert.equal(heldWalkWanted(true, 1.2, true), true);
  assert.equal(heldWalkWanted(true, 0.8, true), false, "out of the leaves 10 off: the hit back");
  assert.equal(heldWalkWanted(false, 1.9, true), false, "not seen held: the hit back");
  assert.equal(heldWalkWanted(true, 1.9, false), false, "the knob off");
  const s = scene();
  const { reflexes } = reflexesOn(s);
  ghastShoots(s);
  reflexes.turnToBigShot();
  for (let i = 0; i < 8; i++) s.bot.emit("physicsTick");
  await new Promise<void>((resolve) => setImmediate(resolve));
  const from = GHAST_AT.offset(0, 2.6, -4);
  const ball = s.projectile(52, "fireball", from, STAND.offset(0, 0.9, 0).minus(from).normalize().scaled(0.1));
  assert.equal(heldShotWalks(s.bot, { fireball: ball, eta: 1.9 }), true, "seen while held, 1.9 s to go");
  assert.equal(heldShotWalks(s.bot, { fireball: ball, eta: 0.8 }), false, "0.8 s to go");
  assert.equal(heldShotWalks(s.bot, { fireball: null, eta: 1.9 }), false, "no fireball");
  shotSightKnobs.heldWalk = false;
  assert.equal(heldShotWalks(s.bot, { fireball: ball, eta: 1.9 }), false, "heldWalk off: 6c7f9700");
  shotSightKnobs.heldWalk = true;
  shotSightKnobs.lookPause = false;
  assert.equal(heldShotWalks(s.bot, { fireball: ball, eta: 1.9 }), false, "lookPause off: 20c4 as merged");
  shotSightKnobs.lookPause = true;
  // The look round let go (its fireball seen): the next one, seen at its spawn with no shot held for, keeps the hit back.
  const next = s.projectile(53, "fireball", from, STAND.offset(0, 0.9, 0).minus(from).normalize().scaled(0.1));
  assert.equal(heldShotWalks(s.bot, { fireball: next, eta: 1.9 }), false, "seen with no hold");
});

test("20c5 answerWay: goesOffAway reads the server's motion of a struck ball (off along the look) from a ball still coming", () => {
  const eyes = new Vec3(0.5, 65.62, 0.5);
  const at = new Vec3(0.5, 65.1, -2.8);
  // Coming at the eyes from the north (mineflayer's 1.21.9+ motion 8000 times too short: the way alone counts).
  assert.equal(goesOffAway(new Vec3(0, 0, 1.4 / 8000), at, eyes), false, "still coming");
  assert.equal(goesOffAway(new Vec3(0, 0.14 / 8000, -1 / 8000), at, eyes), true, "struck: off along the look");
  assert.equal(goesOffAway(new Vec3(0, 0, 0), at, eyes), false, "no motion");
  assert.equal(goesOffAway(null, at, eyes), false, "none known");
  // Past the bot and flying on: off away too (no threat left, no swing).
  assert.equal(goesOffAway(new Vec3(0, 0, 1), new Vec3(0.5, 65.1, 2.8), eyes), true);
});

test("20c5 unseenInView: a ghast's shot heard in the view whose fireball is not seen (out of the view's edge) is turned to inside the program and its look round held; not with the knob off, nor lookPause off", () => {
  const run = (): { turns: string[]; cuts: string[]; held: boolean; plain: boolean; unseen: boolean } => {
    const s = scene();
    const { reflexes, cuts, turns } = reflexesOn(s);
    // The ghast's place just inside the view's right edge, its fireball (5 east of it, paired with the shot) just outside.
    const sound = GHAST_AT.floored().offset(0.5, 0.5, 0.5);
    const ball = GHAST_AT.offset(5, 0, -1);
    const eye = eyePosition(s.bot);
    let yaw = Math.PI;
    for (let a = 0; a < 90; a += 0.5) {
      const y = Math.PI - a * DEG;
      if (inFrustum(eye, { yaw: y, pitch: 0 }, sound) && !inFrustum(eye, { yaw: y, pitch: 0 }, ball.offset(0, 0.5, 0))) {
        yaw = y;
        break;
      }
    }
    assert.notEqual(yaw, Math.PI, "a look with the sound in the view and the fireball out of it");
    s.bot.entity.yaw = yaw;
    ghastShoots(s);
    s.projectile(52, "fireball", ball, STAND.offset(0, 0.9, 0).minus(ball).normalize().scaled(0.1));
    const plain = bigShotHeard(s.bot) !== null;
    const unseen = bigShotHeardUnseen(s.bot) !== null;
    reflexes.turnToBigShot();
    return { turns, cuts, held: lookRoundHeld(s.bot), plain, unseen };
  };
  const on = run();
  assert.equal(on.plain, false, "heard in the view: 20c4's answer none (taken as seen with its fireball)");
  assert.equal(on.unseen, true, "its fireball not seen: answered");
  assert.deepEqual(on.cuts, [], "not cut");
  assert.equal(on.turns.length, 1, "turned toward it");
  assert.match(on.turns[0], /inside the program: its look round held$/);
  assert.equal(on.held, true, "the look round held");
  shotSightKnobs.unseenInView = false;
  const off = run();
  assert.equal(off.unseen, false);
  assert.equal(off.turns.length, 0, "the knob off: no turn (6c7f9700)");
  assert.equal(off.held, false);
  shotSightKnobs.unseenInView = true;
  shotSightKnobs.lookPause = false;
  const line = run();
  assert.equal(line.unseen, false);
  assert.equal(line.turns.length, 0, "lookPause off: 20c4 as merged");
  assert.deepEqual(line.cuts, []);
});

// Round wedge2 (docs/phases/wedge2.md), the owner's word of 2026-12-05 on wedge1's question 1: a shield left up by nobody is
// lowered as soon as a program's walk goes on (not the guard's, no reaction's, no fight's), not only at the wedge; where the guard
// raises for a shot now it takes the shield as its own (wedge.ts leftUpOnWalk, guardWouldHold, lowerLeftUpOnWalk; shield.ts
// guardStep's `adopt`; reflexes.ts shieldBeside). The scene: a stone floor (y 63), the bot at (0.5, 64, 0.5) facing north (-z),
// the shield in the off hand (useSlow.ts's client flag installed); a skeleton 9.5 behind it (south, +z).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { setCagePhase } from "./cagePhase";
import { Mutex, type ActionContext } from "./context";
import { listenForSounds } from "./hearing";
import { forgetMobs } from "./mobKnown";
import { OPEN, VANILLA, setPerception } from "./perception";
import { Reflexes, type ReflexHost } from "./reflexes";
import { endGuard, guardStep, guardUp } from "./shield";
import { arrowShotHeard, shotSightKnobs, watchShots } from "./shotSight";
import { siteBot, siteWorld } from "./testing/siteWorld";
import { trackAttackers } from "./threats";
import { installUseSlow, usingItem } from "./useSlow";
import { guardWouldHold, leftUpOnWalk, lowerLeftUpOnWalk, shieldLeftUp, wedgeKnobs } from "./wedge";

const wedgeWere = { ...wedgeKnobs };
const sightWere = { ...shotSightKnobs };
afterEach(() => {
  Object.assign(wedgeKnobs, wedgeWere);
  Object.assign(shotSightKnobs, sightWere);
});

const STAND = new Vec3(0.5, 64, 0.5);
const SKELETON = new Vec3(0.5, 64, 10);

interface Scene {
  bot: Bot;
  entities: Record<number, Entity>;
  skeleton: Entity;
  clicks: { on: number; off: number };
  projectile: (id: number, name: string, at: Vec3, v: Vec3) => Entity;
  sound: (name: string, at: Vec3) => void;
}

function scene(perception = OPEN): Scene {
  const rows: Array<[number, number, Array<[number, number, number]>]> = [];
  for (let z = -40; z <= 40; z++) rows.push([63, z, [[0, 81, 1]]]);
  const fixture = { name: "wedge2", dim: "overworld", kept: { x0: -40, x1: 40, y0: 63, y1: 70, z0: -40, z1: 40 }, from: "test", palette: ["minecraft:air", "minecraft:stone"], rows };
  const world = siteWorld(fixture as never, () => "minecraft:air", 1);
  const { on: _on, ...base } = siteBot(world, STAND) as unknown as Record<string, unknown>;
  const client = new EventEmitter();
  const emitter = new EventEmitter();
  const entities: Record<number, Entity> = {};
  const self = { id: 1, name: "player", type: "player", username: "TestWedge2", position: STAND.clone(), velocity: new Vec3(0, 0, 0), onGround: true, height: 1.8, width: 0.6, eyeHeight: 1.62, yaw: 0, pitch: 0, metadata: [], effects: {} };
  entities[1] = self as unknown as Entity;
  const clicks = { on: 0, off: 0 };
  const slots: unknown[] = [];
  slots[45] = { name: "shield", count: 1 };
  const bot = Object.assign(emitter, base, {
    entity: self,
    entities,
    username: "TestWedge2",
    health: 20,
    food: 20,
    heldItem: null,
    inventory: { items: () => [], slots },
    pathfinder: { isMoving: () => false },
    controlState: { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false },
    game: { gameMode: "survival", dimension: "minecraft:overworld", serverViewDistance: 10, minY: -64, height: 384 },
    _client: client,
    look: async (yaw: number, pitch: number) => {
      self.yaw = yaw;
      self.pitch = pitch;
    },
    lookAt: async () => undefined,
    activateItem: () => {
      clicks.on += 1;
    },
    deactivateItem: () => {
      clicks.off += 1;
    }
  }) as unknown as Bot;
  installUseSlow(bot);
  setPerception(bot, perception);
  listenForSounds(bot);
  trackAttackers(bot);
  forgetMobs(bot);
  watchShots(bot);
  const skeleton = { id: 41, name: "skeleton", type: "hostile", position: SKELETON.clone(), velocity: new Vec3(0, 0, 0), height: 1.99, width: 0.6, metadata: [], isValid: true } as unknown as Entity;
  entities[41] = skeleton;
  const projectile = (id: number, name: string, at: Vec3, v: Vec3): Entity => {
    const e = { id, name, type: "projectile", position: at.clone(), velocity: v.clone(), height: 0.5, width: 0.5, metadata: [], isValid: true } as unknown as Entity;
    entities[id] = e;
    bot.emit("entitySpawn", e);
    return e;
  };
  const sound = (name: string, at: Vec3): void => {
    client.emit("sound_effect", { sound: { soundId: 0, data: { soundName: `minecraft:${name}` } }, soundCategory: 5, x: Math.round(at.x * 8), y: Math.round(at.y * 8), z: Math.round(at.z * 8), volume: 1, pitch: 1, seed: 0n });
  };
  return { bot, entities, skeleton, clicks, projectile, sound };
}

/** An arrow from the skeleton's eyes at the bot's middle, 1.6 a tick. */
function arrowAt(s: Scene, id: number): Entity {
  const from = SKELETON.offset(0, 1.64, 0);
  const v = STAND.offset(0, 0.9, 0).minus(from).normalize().scaled(1.6);
  return s.projectile(id, "arrow", from, v);
}

/** The shield raised and left up by nobody (as the guard's after its forgetGuard, or a reaction's end). */
function leaveShieldUp(s: Scene): void {
  s.bot.activateItem(true);
  assert.equal(usingItem(s.bot), true, "the shield up");
  assert.equal(guardUp(s.bot), false, "nobody holds it");
}

test("wedge2 leftUpOnWalk (pure): a shield left up by nobody lowered as the walk goes on, the guard's where it raises for a shot now; none left up or the knob off: nothing", () => {
  for (const knob of [false, true]) {
    for (const leftUp of [false, true]) {
      for (const guardWants of [false, true]) {
        const want = !knob || !leftUp ? null : guardWants ? "guard" : "lower";
        assert.equal(leftUpOnWalk({ leftUp, guardWants }, knob), want, JSON.stringify({ knob, leftUp, guardWants }));
      }
    }
  }
  assert.equal(wedgeKnobs.shieldOnWalk, true, "on by default (WEDGEWALK2=off: the line)");
});

test("wedge2 lowerLeftUpOnWalk: the shield left up by nobody lowered at the walk's tick; a reaction's or a fight's walk, the guard's own raise, the knob off (the line: at the wedge only): left up", () => {
  const s = scene();
  leaveShieldUp(s);
  assert.equal(lowerLeftUpOnWalk(s.bot, true), null, "a reaction's or a fight's walk keeps its shield");
  assert.equal(lowerLeftUpOnWalk(s.bot, false, false), null, "the knob off: the line");
  assert.equal(usingItem(s.bot), true);
  assert.equal(lowerLeftUpOnWalk(s.bot, false), "the shield left up lowered as the walk goes on");
  assert.equal(usingItem(s.bot), false, "lowered");
  assert.equal(s.clicks.off, 1, "one release");
  assert.equal(lowerLeftUpOnWalk(s.bot, false), null, "down: nothing more");
  // The guard's own raise for an arrow coming: the guard holds it, never lowered by the walk.
  const t = scene();
  arrowAt(t, 501);
  assert.equal(guardStep(t.bot), true, "the guard up for the arrow");
  assert.equal(guardUp(t.bot), true);
  assert.equal(lowerLeftUpOnWalk(t.bot, false), null, "the guard's shield stays up");
  assert.equal(usingItem(t.bot), true);
  endGuard(t.bot);
});

test("wedge2 guardWouldHold: an arrow coming at the bot keeps the shield left up (the guard takes it); a shot heard only turned to (20c4's arm B) and the blaze cage's farm do not", () => {
  const s = scene();
  leaveShieldUp(s);
  arrowAt(s, 601);
  assert.equal(guardWouldHold(s.bot), true, "the arrow coming");
  assert.equal(lowerLeftUpOnWalk(s.bot, false), null, "kept up for the guard");
  assert.equal(usingItem(s.bot), true);
  // The blaze cage's farm: no shield there (5w), the arrow coming or not.
  setCagePhase(s.bot, "farm", { x0: -2, x1: 2, y0: 64, y1: 66, z0: -2, z1: 2 } as never);
  assert.equal(guardWouldHold(s.bot), false, "the cage's farm");
  setCagePhase(s.bot, null);
  delete s.entities[601];
  assert.equal(guardWouldHold(s.bot), false, "nothing coming");
  assert.equal(lowerLeftUpOnWalk(s.bot, false), "the shield left up lowered as the walk goes on");
  // The vanilla profile: a skeleton's shot heard behind the bot, its arrow not seen yet: arm A (raiseAtSound on, the default) the
  // guard raises at the sound, so the shield left up is kept; arm B (off) the turn only, so it is lowered.
  const v = scene(VANILLA);
  leaveShieldUp(v);
  v.sound("entity.skeleton.shoot", SKELETON.offset(0, 1.5, 0));
  assert.equal(arrowShotHeard(v.bot)?.shooter.id, 41, "the shot heard and answered");
  assert.equal(guardWouldHold(v.bot), true, "arm A: the guard raises at the sound");
  shotSightKnobs.raiseAtSound = false;
  assert.equal(guardWouldHold(v.bot), false, "arm B: the turn only");
  assert.equal(lowerLeftUpOnWalk(v.bot, false), "the shield left up lowered as the walk goes on");
});

test("wedge2 guardStep's adopt: a shield left up by nobody with an arrow coming: the line leaves it to whatever holds it (nobody); adopted, the guard holds it, up already (no click anew)", () => {
  const s = scene();
  leaveShieldUp(s);
  arrowAt(s, 701);
  assert.equal(guardStep(s.bot), false, "the line: the hand in use, left to it");
  assert.equal(guardUp(s.bot), false);
  const clicks = s.clicks.on;
  assert.equal(guardStep(s.bot, undefined, true, true), true, "adopted: the guard up");
  assert.equal(guardUp(s.bot), true);
  assert.equal(s.clicks.on, clicks, "no raise anew (the shield's 5 ticks kept)");
  assert.equal(shieldLeftUp(s.bot, false), false, "the guard's now");
  endGuard(s.bot);
});

test("wedge2 shieldBeside: beside a program's walk the guard takes a shield left up by nobody for an arrow coming; standing, in a reaction, with the knob off: left to it, as the line", () => {
  type Beside = { shieldBeside(): boolean; current: { name: string; controller: AbortController } | null; acting: boolean };
  const beside = (o: { walking: boolean; busy?: boolean; reaction?: string; knob?: boolean }): boolean => {
    const s = scene();
    wedgeKnobs.shieldOnWalk = o.knob ?? true;
    const activity = { fighting: false };
    const host: ReflexHost = { bot: s.bot, context: (signal: AbortSignal): ActionContext => ({ bot: s.bot, signal, hand: new Mutex(), activity }) as ActionContext, interrupt: () => false, busy: o.busy ?? true, activity, addEvent: () => undefined, msSinceDamage: () => 60000 };
    const r = new Reflexes(host) as unknown as Beside;
    if (o.reaction) {
      r.acting = true;
      r.current = { name: o.reaction, controller: new AbortController() };
    }
    (s.bot as unknown as { controlState: Record<string, boolean> }).controlState.forward = o.walking;
    leaveShieldUp(s);
    arrowAt(s, 801);
    r.shieldBeside();
    const up = guardUp(s.bot);
    endGuard(s.bot);
    return up;
  };
  assert.equal(beside({ walking: true }), true, "the program's walk: the guard's");
  assert.equal(beside({ walking: false }), false, "standing: as the line");
  assert.equal(beside({ walking: true, busy: false }), false, "no program: as the line");
  assert.equal(beside({ walking: true, reaction: "take_cover" }), false, "a reaction's walk keeps its own");
  assert.equal(beside({ walking: true, knob: false }), false, "the knob off: the line");
});

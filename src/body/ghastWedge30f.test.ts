// Round 30f (docs/phases/30f.md): z30f's death. mc.findFortress's hop towered the bot 7 up on a promontory's rim over a lava lake
// and bridged three west from the tower's top; at the bridge's end the plugin held its path and no key, the bot still (nav.ts's
// watchdog read the walk wedged and planned it again twice). A ghast's shot heard from behind was not turned to: the walk "moved
// on" for 8w's gate. Its fireball came unseen and threw the bot off the bridge into the lake. edgeStep.ts edgeStepKnobs.wedged
// (WEDGED_STAND, default on): the walk wedged (the watchdog's reading, walkWedgedNow) counts as a stand as 13o's edge step does.
// The scene is 13o2's (edgeTurn13o2.test.ts): a stone floor (y 63), the bot at (0.5, 64, 0.5) facing north (-z), a ghast 30
// behind it (south) and 8 up, its shot heard (level event 1016).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { aim } from "./aim";
import { Mutex, type ActionContext } from "./context";
import { edgeStepKnobs, noteWalkWedged, walkWedgedNow, walkWedgedSince, wedgedStand, type WedgeReading } from "./edgeStep";
import { listenForSounds } from "./hearing";
import { forgetMobs } from "./mobKnown";
import { VANILLA, setPerception } from "./perception";
import { Reflexes, type ReflexHost } from "./reflexes";
import { bigShotHeard, lookRoundHeld, shotSightKnobs, watchShots } from "./shotSight";
import { siteBot, siteWorld } from "./testing/siteWorld";
import { trackAttackers } from "./threats";

const knobsWere = { ...edgeStepKnobs };
const sightWere = { ...shotSightKnobs };
afterEach(() => {
  Object.assign(edgeStepKnobs, knobsWere);
  Object.assign(shotSightKnobs, sightWere);
});

const STAND = new Vec3(0.5, 64, 0.5);
const GHAST_AT = new Vec3(0.5, 72, 30.5);
type Keys = { forward: boolean; back: boolean; left: boolean; right: boolean; jump: boolean; sprint: boolean; sneak: boolean };
const NO_KEYS: Keys = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };
const WEDGED: WedgeReading = { since: 1000, moving: true, mining: false, building: false, keys: false, onGround: true, speed: 0 };

/** The bot on the floor facing north (pitch 0: the plugin's look at its next node), a walk under way with `keys`, a ghast 30 behind it. */
function scene(keys: Partial<Keys>, o: { moving?: boolean; speed?: number; wedgedNote?: boolean } = {}): { bot: Bot; client: EventEmitter } {
  const rows: Array<[number, number, Array<[number, number, number]>]> = [];
  for (let z = -40; z <= 40; z++) rows.push([63, z, [[0, 81, 1]]]);
  const fixture = { name: "wedge30f", dim: "overworld", kept: { x0: -40, x1: 40, y0: 63, y1: 70, z0: -40, z1: 40 }, from: "test", palette: ["minecraft:air", "minecraft:stone"], rows };
  const world = siteWorld(fixture as never, () => "minecraft:air", 1);
  const { on: _on, ...base } = siteBot(world, STAND) as unknown as Record<string, unknown>;
  const client = new EventEmitter();
  const emitter = new EventEmitter();
  const entities: Record<number, Entity> = {};
  const self = { id: 1, name: "player", type: "player", username: "Test30f", position: STAND.clone(), velocity: new Vec3(o.speed ?? 0, 0, 0), onGround: true, height: 1.8, width: 0.6, eyeHeight: 1.62, yaw: 0, pitch: 0, metadata: [], effects: {} };
  entities[1] = self as unknown as Entity;
  const moving = o.moving ?? true;
  const bot = Object.assign(emitter, base, {
    entity: self,
    entities,
    username: "Test30f",
    health: 20,
    food: 20,
    heldItem: null,
    usingHeldItem: false,
    inventory: { items: () => [], slots: [] },
    pathfinder: { isMoving: () => moving, isMining: () => false, isBuilding: () => false },
    controlState: { ...NO_KEYS, ...keys },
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
  if (o.wedgedNote ?? true) noteWalkWedged(bot, Date.now() - 600);
  entities[51] = { id: 51, name: "ghast", type: "hostile", position: GHAST_AT.clone(), velocity: new Vec3(0, 0, 0), height: 4, width: 4, metadata: [], isValid: true } as unknown as Entity;
  return { bot, client };
}

/** The reflexes on the scene's bot with a program running (the walk's goTo: the host busy); its cuts and turns kept. */
function reflexesOn(bot: Bot): { reflexes: { turnToBigShot(): void }; cuts: string[]; turns: string[] } {
  const activity = { fighting: false };
  const cuts: string[] = [];
  const host: ReflexHost = {
    bot,
    context: (signal: AbortSignal): ActionContext => ({ bot, signal, hand: new Mutex(), activity }) as ActionContext,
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
  bot.on("sound_turn" as never, ((line: string) => void turns.push(line)) as never);
  return { reflexes: new Reflexes(host) as unknown as { turnToBigShot(): void }, cuts, turns };
}

function ghastShoots(client: EventEmitter): void {
  client.emit("world_event", { effectId: 1016, location: GHAST_AT.floored(), data: 0, global: false });
}

test("30f wedgedStand: the watchdog's wedge and the walk wedged now (its path held, nothing dug or placed, no key, on the ground, still); the knob off: never", () => {
  assert.equal(edgeStepKnobs.wedged, true, "on by default");
  assert.equal(wedgedStand(WEDGED, true), true, "z30f's bridge's end");
  assert.equal(wedgedStand(WEDGED, false), false, "the knob off: the line's");
  assert.equal(wedgedStand({ ...WEDGED, since: null }, true), false, "the watchdog has not read it wedged (a tick between two moves)");
  assert.equal(wedgedStand({ ...WEDGED, moving: false }, true), false, "no path held: no walk (a program standing already)");
  assert.equal(wedgedStand({ ...WEDGED, mining: true }, true), false, "the walk digs");
  assert.equal(wedgedStand({ ...WEDGED, building: true }, true), false, "the walk places");
  assert.equal(wedgedStand({ ...WEDGED, keys: true }, true), false, "a key held: the walk moves on");
  assert.equal(wedgedStand({ ...WEDGED, onGround: false }, true), false, "in the air");
  assert.equal(wedgedStand({ ...WEDGED, speed: 0.05 }, true), false, "moving");
});

test("30f noteWalkWedged: the watchdog's word kept for the bot until it says no longer", () => {
  const bot = {};
  assert.equal(walkWedgedSince(bot), null);
  noteWalkWedged(bot, 1234);
  assert.equal(walkWedgedSince(bot), 1234);
  noteWalkWedged(bot, null);
  assert.equal(walkWedgedSince(bot), null);
});

test("30f walkWedgedNow: read off the bot; a direction key, the jump or no word of the watchdog: not wedged", () => {
  assert.equal(walkWedgedNow(scene({}).bot), true, "wedged");
  assert.equal(walkWedgedNow(scene({ forward: true }).bot), false, "forward held");
  assert.equal(walkWedgedNow(scene({ jump: true }).bot), false, "the jump held (13o's tower is the edge step's)");
  assert.equal(walkWedgedNow(scene({}, { wedgedNote: false }).bot), false, "no word of the watchdog");
  assert.equal(walkWedgedNow(scene({}, { speed: 0.1 }).bot), false, "moving");
  edgeStepKnobs.wedged = false;
  assert.equal(walkWedgedNow(scene({}).bot), false, "the knob off");
});

test("30f turn: the walk wedged (no key, its path held, the bot still, the watchdog's word): a ghast's shot heard behind is turned to inside the program, its look round held, not cut; the knob off: not turned (the line)", () => {
  for (const on of [true, false]) {
    edgeStepKnobs.wedged = on;
    const { bot, client } = scene({});
    const { reflexes, cuts, turns } = reflexesOn(bot);
    ghastShoots(client);
    assert.ok(bigShotHeard(bot), "the shot heard and answered");
    reflexes.turnToBigShot();
    assert.deepEqual(cuts, [], "not cut");
    if (on) {
      assert.equal(turns.length, 1, "turned toward it");
      assert.match(turns[0], /^turning toward a ghast's shot heard 31 blocks away \(entity\.ghast\.shoot\), inside the program: its look round held$/);
      assert.equal(lookRoundHeld(bot), true, "its look round held for it");
    } else {
      assert.deepEqual(turns, [], "the line: the walk holds the turn back");
    }
  }
});

test("30f turn: a walk that moves on (forward held), or one standing for a tick with no word of the watchdog, keeps 8w's rule: not turned", () => {
  for (const [keys, o, what] of [[{ forward: true, sprint: true }, {}, "a walk on"], [{}, { wedgedNote: false }, "no key for a tick, the watchdog has not read it wedged"]] as const) {
    const { bot, client } = scene(keys, o);
    const { reflexes, cuts, turns } = reflexesOn(bot);
    ghastShoots(client);
    reflexes.turnToBigShot();
    assert.deepEqual(turns, [], `${what}: no turn`);
    assert.deepEqual(cuts, []);
  }
});

/** The physics ticks of the scene's bot until `done` (the turn's aim steps on them), a microtask's turn after each. */
async function ticksUntil(bot: Bot, done: () => boolean, most = 60): Promise<number> {
  for (let i = 0; i < most; i++) {
    if (done()) return i;
    (bot as unknown as EventEmitter).emit("physicsTick");
    for (let k = 0; k < 5; k++) await Promise.resolve();
  }
  return most;
}

test("30f turn again: beside the walk wedged, a shot still answered (its fireball unseen) is turned to again once the turn is over and the walk's look took the head back; not while the turn runs", async () => {
  const { bot, client } = scene({});
  const { reflexes, turns } = reflexesOn(bot);
  ghastShoots(client);
  reflexes.turnToBigShot();
  assert.equal(turns.length, 1, "turned toward it");
  reflexes.turnToBigShot();
  assert.equal(turns.length, 1, "not again while the turn runs");
  const behind = (): boolean => Math.abs(Math.abs(bot.entity.yaw) - Math.PI) < 0.05;
  await ticksUntil(bot, behind);
  assert.ok(behind(), "the turn faced the shot (south)");
  await ticksUntil(bot, () => false, 3);
  // The plugin's look at its next node (north), each tick of the wedge.
  void bot.look(0, 0, true);
  assert.ok(bigShotHeard(bot), "still answered: its fireball not seen");
  reflexes.turnToBigShot();
  assert.equal(turns.length, 2, "turned toward it again");
  assert.equal(turns[1], turns[0]);
});

test("30f turn again: with the knob off nothing is turned at all (the line); a walk that moves on is never turned (8w)", async () => {
  edgeStepKnobs.wedged = false;
  const { bot, client } = scene({});
  const { reflexes, turns } = reflexesOn(bot);
  ghastShoots(client);
  reflexes.turnToBigShot();
  await ticksUntil(bot, () => false, 12);
  reflexes.turnToBigShot();
  assert.deepEqual(turns, []);
});

test("30f aim keep: the turn's last look set again on `keep` more ticks, after a look another set in each of them (the pathfinder's at its node); 0: as before", async () => {
  for (const keep of [0, 2]) {
    const { bot } = scene({}, { wedgedNote: false });
    const self = bot.entity;
    const looks: Array<[number, boolean]> = [];
    const raw = bot.look.bind(bot);
    (bot as unknown as { look: (y: number, p: number, f?: boolean) => Promise<void> }).look = async (y, p, f) => {
      looks.push([y, !!f]);
      await raw(y, p, f);
    };
    // The walk's look at its next node (north, yaw 0) each tick, before the aim's (registered first, as the plugin's is).
    (bot as unknown as EventEmitter).prependListener("physicsTick", () => void bot.look(0, 0));
    let ticks = 0;
    let resolved = false;
    const done = aim(bot, Math.PI, 0, { settle: 0, perTick: 90, ease: true, keep }).then((n) => {
      resolved = true;
      return n;
    });
    const endLooks: number[] = [];
    while (!resolved && ticks < 20) {
      (bot as unknown as EventEmitter).emit("physicsTick");
      endLooks.push(self.yaw);
      ticks += 1;
      for (let k = 0; k < 5; k++) await Promise.resolve();
    }
    const turned = await done;
    assert.equal(turned, 2, `keep ${keep}: two ticks of turn (180 eased at 90 a tick)`);
    const atShot = endLooks.filter((y) => Math.abs(Math.abs(y) - Math.PI) < 1e-6).length;
    assert.equal(atShot, 1 + keep, `keep ${keep}: the tick ends that read the turned look (${endLooks.map((y) => y.toFixed(2)).join(" ")})`);
    // One tick more: the walk's look takes it back.
    (bot as unknown as EventEmitter).emit("physicsTick");
    assert.equal(self.yaw, 0);
  }
});

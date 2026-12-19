// Round 13o2 (docs/phases/13o2.md): ghastBow13o.itest's bridge (z12g-s7's place) on main. Since 20c4 a ghast's fireball counts in
// the vanilla profile only once seen, and the turn toward its shot heard waited for the walk to stop (8w); the walk's tower and
// its bridge step (13o's edge step, edgeStep.ts edgeStepNow) look down at the block they place, so the fireball came unseen.
// edgeStep.ts edgeStepKnobs.turn: beside the edge step inside a program the turn is made as beside a program standing (20c5's
// turn inside the program, its look round held); a walk that moves on keeps 8w's rule. The scene is 20c5's: a stone floor
// (y 63), the bot at (0.5, 64, 0.5) facing north (-z), a ghast 30 behind it (south) and 8 up, its shot heard (level event 1016).
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { Mutex, type ActionContext } from "./context";
import { edgeStepKnobs, edgeStepNow, walkHoldsTurn } from "./edgeStep";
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

/** The bot on the floor facing north, looking down (the tower's place under the feet), the vanilla profile's reads, a ghast 30 behind it; a walk under way with `keys`. */
function scene(keys: Partial<Keys>, moving = true): { bot: Bot; client: EventEmitter } {
  const rows: Array<[number, number, Array<[number, number, number]>]> = [];
  for (let z = -40; z <= 40; z++) rows.push([63, z, [[0, 81, 1]]]);
  const fixture = { name: "edge13o2", dim: "overworld", kept: { x0: -40, x1: 40, y0: 63, y1: 70, z0: -40, z1: 40 }, from: "test", palette: ["minecraft:air", "minecraft:stone"], rows };
  const world = siteWorld(fixture as never, () => "minecraft:air", 1);
  const { on: _on, ...base } = siteBot(world, STAND) as unknown as Record<string, unknown>;
  const client = new EventEmitter();
  const emitter = new EventEmitter();
  const entities: Record<number, Entity> = {};
  const self = { id: 1, name: "player", type: "player", username: "Test13o2", position: STAND.clone(), velocity: new Vec3(0, 0, 0), onGround: false, height: 1.8, width: 0.6, eyeHeight: 1.62, yaw: 0, pitch: -Math.PI / 2, metadata: [], effects: {} };
  entities[1] = self as unknown as Entity;
  const bot = Object.assign(emitter, base, {
    entity: self,
    entities,
    username: "Test13o2",
    health: 20,
    food: 20,
    heldItem: null,
    usingHeldItem: false,
    inventory: { items: () => [], slots: [] },
    pathfinder: { isMoving: () => moving },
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

test("13o2 walkHoldsTurn: a walk that moves on holds the turn back (8w); the edge step inside a program does not, with the knob on; no walk never", () => {
  assert.equal(walkHoldsTurn(false, true, null, true), false, "no walk");
  assert.equal(walkHoldsTurn(true, true, null, true), true, "a walk that moves on");
  assert.equal(walkHoldsTurn(true, true, "the walk's tower (a jump in place)", true), false, "the tower inside a program");
  assert.equal(walkHoldsTurn(true, true, "the walk's bridge step (sneaking back to the edge to place a block)", true), false, "the bridge step inside a program");
  assert.equal(walkHoldsTurn(true, false, "the walk's tower (a jump in place)", true), true, "no program: the edge step is a reaction's walk");
  assert.equal(walkHoldsTurn(true, true, "the walk's tower (a jump in place)", false), true, "the knob off: 20c4's gate");
  assert.equal(edgeStepKnobs.turn, true, "on by default");
});

test("13o2 turn: the walk's tower (a jump in place, looking down) inside the walk's program: a ghast's shot heard behind is turned to inside the program, its look round held, not cut; the knob off: not turned (20c4's gate, the line)", () => {
  for (const on of [true, false]) {
    edgeStepKnobs.turn = on;
    const { bot, client } = scene({ jump: true });
    assert.match(edgeStepNow(bot) ?? "", /tower/);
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

test("13o2 turn: the walk's bridge step (back and sneak, looking down at the edge) is turned beside as the tower; a walk forward, or sprinting and jumping on, is not (8w), with the knob on", () => {
  const bridge = scene({ back: true, sneak: true });
  const b = reflexesOn(bridge.bot);
  ghastShoots(bridge.client);
  b.reflexes.turnToBigShot();
  assert.equal(b.turns.length, 1, "the bridge step: turned toward it");
  assert.match(b.turns[0], /inside the program: its look round held$/);
  for (const keys of [{ forward: true }, { forward: true, jump: true, sprint: true }]) {
    const walk = scene(keys);
    assert.equal(edgeStepNow(walk.bot), null);
    const w = reflexesOn(walk.bot);
    ghastShoots(walk.client);
    w.reflexes.turnToBigShot();
    assert.deepEqual(w.turns, [], `a walk on (${Object.keys(keys).join("+")}): no turn`);
    assert.deepEqual(w.cuts, []);
  }
});

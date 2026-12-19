// Round 21g (docs/phases/21g.md, dragonFight.ts portalFightKnobs.shotTurn): in the portal fight the dragon's shot heard is turned
// to as beside any program (20c4, shotSight.ts), so its fireball comes into the view and is dodged. z21a: under mc.attack's
// portal fight 22 of 26 fireballs were not dodged (the fight's `fighting` kept the head from the turn), under mc.wait 6 of 7 were.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { Mutex, type ActionContext } from "./context";
import { portalFightKnobs } from "./dragonFight";
import { listenForSounds } from "./hearing";
import { forgetMobs } from "./mobKnown";
import { VANILLA, setPerception } from "./perception";
import { Reflexes, type ReflexHost } from "./reflexes";
import { bigShotHeard, watchShots } from "./shotSight";
import { siteBot, siteWorld } from "./testing/siteWorld";
import { trackAttackers } from "./threats";

const knobsWere = { ...portalFightKnobs };
afterEach(() => Object.assign(portalFightKnobs, knobsWere));

const STAND = new Vec3(14.5, 63, 0.5);

/** The bot on open ground facing north, a program running (the host busy) with `activity`; the dragon 30 south of it and 12 up shoots (level event 1017). True when the head turned toward it. */
function dragonShotTurned(activity: { fighting: boolean; portalFight?: boolean }): boolean {
  const rows: Array<[number, number, Array<[number, number, number]>]> = [];
  for (let z = -40; z <= 40; z++) rows.push([62, z, [[-20, 60, 1]]]);
  const fixture = { name: "portal21g", dim: "the_end", kept: { x0: -20, x1: 60, y0: 62, y1: 80, z0: -40, z1: 40 }, from: "test", palette: ["minecraft:air", "minecraft:end_stone"], rows };
  const world = siteWorld(fixture as never, () => "minecraft:air", 1);
  const { on: _on, ...base } = siteBot(world, STAND) as unknown as Record<string, unknown>;
  const client = new EventEmitter();
  const emitter = new EventEmitter();
  const entities: Record<number, Entity> = {};
  const self = { id: 1, name: "player", type: "player", username: "Test21g", position: STAND.clone(), velocity: new Vec3(0, 0, 0), onGround: true, height: 1.8, width: 0.6, eyeHeight: 1.62, yaw: 0, pitch: 0, metadata: [], effects: {} };
  entities[1] = self as unknown as Entity;
  const bot = Object.assign(emitter, base, {
    entity: self,
    entities,
    username: "Test21g",
    health: 20,
    food: 20,
    heldItem: null,
    usingHeldItem: false,
    inventory: { items: () => [], slots: [] },
    pathfinder: { isMoving: () => false },
    controlState: { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false },
    _client: client,
    look: async (yaw: number, pitch: number) => {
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
  watchShots(bot);
  const host: ReflexHost = { bot, context: (signal: AbortSignal): ActionContext => ({ bot, signal, hand: new Mutex(), activity }) as unknown as ActionContext, interrupt: () => true, busy: true, activity, addEvent: () => undefined, msSinceDamage: () => 60000 } as unknown as ReflexHost;
  const r = new Reflexes(host) as unknown as { turnToBigShot(): void };
  let turned = 0;
  bot.on("sound_turn" as never, (() => void turned++) as never);
  const dragonAt = new Vec3(14.5, 75, 30.5);
  entities[61] = { id: 61, name: "ender_dragon", type: "mob", position: dragonAt.clone(), velocity: new Vec3(0, 0, 0), height: 8, width: 16, metadata: [], isValid: true } as unknown as Entity;
  client.emit("world_event", { effectId: 1017, location: dragonAt.floored(), data: 0, global: false });
  assert.equal(bigShotHeard(bot)?.shooter.id, 61, "the dragon's shot heard");
  r.turnToBigShot();
  for (let i = 0; i < 4; i++) bot.emit("physicsTick");
  return turned > 0;
}

test("21g shotTurn: the dragon's shot heard is turned to in the portal fight; not in another fight; the line not in the portal fight either", () => {
  assert.equal(dragonShotTurned({ fighting: false }), true, "a program that does not fight: turned (20c4)");
  assert.equal(dragonShotTurned({ fighting: true, portalFight: true }), true, "the portal fight: turned");
  assert.equal(dragonShotTurned({ fighting: true }), false, "another fight (a plain mc.attack holds the head): not");
  portalFightKnobs.shotTurn = false;
  assert.equal(dragonShotTurned({ fighting: true, portalFight: true }), false, "the line: the portal fight keeps the head from it");
});

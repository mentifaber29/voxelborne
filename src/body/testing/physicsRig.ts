// A bot made up in memory that runs mineflayer's own physics plugin (its look stepping, its packets,
// its lookAt waits) under the gaze guard, on a stone floor, with a fake pathfinder that walks a grid
// path as mineflayer-pathfinder's monitorMovement does; and (unless off) round 6g's presenter. For the
// unit tests of cosmetics.ts and wander.ts.
import { EventEmitter } from "node:events";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { installCosmetics, type CosmeticsHost } from "../cosmetics";
import { guardGaze } from "../gaze";

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("minecraft-data")("1.21.11");
const WorldFor = require("prismarine-world")("1.21.11");
const ChunkFor = require("prismarine-chunk")("1.21.11");
const physicsPlugin = require(require.resolve("mineflayer/lib/plugins/physics.js"));
/* eslint-enable @typescript-eslint/no-require-imports */

export type Packet = { name: string; params: Record<string, unknown>; t: number };

export interface Rig {
  bot: Bot;
  /** What reached the server (under the gaze guard and the presenter). */
  sent: Packet[];
  /** What mineflayer and the callers asked for (above the presenter). */
  asked: Packet[];
  host: CosmeticsHost & { program: boolean; reflex: boolean; fight: boolean; hazard: string | null };
  ticks: () => number;
  /** A grid path the fake pathfinder walks, looking at each next node as mineflayer-pathfinder does. */
  walk: (nodes: Vec3[]) => void;
  /** Sets a block (by name) in the made-up world. */
  set: (p: Vec3, name: string) => void;
  end: () => void;
}

/** A bot at (0.5, 64, 0.5) on stone, with mineflayer's physics, the gaze guard and (unless `off`) the presenter. */
export function physicsRig(options: { cosmetics?: boolean; rng?: () => number } = {}): Rig {
  const w = new WorldFor(null).sync;
  for (let cx = -3; cx < 3; cx++) for (let cz = -3; cz < 3; cz++) w.setColumn(cx, cz, new ChunkFor({ minY: -64, worldHeight: 384 }));
  const stone = registry.blocksByName.stone.defaultState;
  for (let x = -40; x < 40; x++) for (let z = -40; z < 40; z++) w.setBlockStateId(new Vec3(x, 63, z), stone);
  const sent: Packet[] = [];
  const client = Object.assign(new EventEmitter(), {
    state: "play",
    write(name: string, params: Record<string, unknown>) {
      sent.push({ name, params: { ...params }, t: Date.now() });
    }
  });
  let path: Vec3[] = [];
  const bot = Object.assign(new EventEmitter(), {
    version: "1.21.11",
    registry,
    supportFeature: registry.supportFeature,
    _client: client,
    entity: { id: 1, position: new Vec3(0.5, 64, 0.5), velocity: new Vec3(0, 0, 0), onGround: true, yaw: 0, pitch: 0, attributes: {}, effects: {}, eyeHeight: 1.62, height: 1.8 },
    entities: {} as Record<number, unknown>,
    inventory: { slots: [] as Array<{ name: string } | undefined> },
    heldItem: null as { name: string } | null,
    game: { gameMode: "survival", dimension: "overworld" },
    health: 20,
    isAlive: true,
    isSleeping: false,
    currentWindow: null,
    world: w,
    blockAt: (p: Vec3) => w.getBlock(p),
    attack: () => undefined,
    pathfinder: { isMoving: () => path.length > 0, isMining: () => false, isBuilding: () => false },
    time: { timeOfDay: 6000 },
    thunderState: 0,
    food: 20,
    usingHeldItem: false
  }) as unknown as Bot;
  physicsPlugin(bot, { physicsEnabled: true });
  let ticks = 0;
  bot.on("physicsTick", () => {
    ticks++;
    // mineflayer-pathfinder's monitorMovement: the next node, a look at it, forward.
    if (path.length === 0) return;
    const p = bot.entity.position;
    if (Math.abs(path[0].x - p.x) <= 0.35 && Math.abs(path[0].z - p.z) <= 0.35) {
      path.shift();
      if (path.length === 0) {
        bot.clearControlStates();
        bot.emit("goal_reached" as never, null as never);
        return;
      }
    }
    void bot.look(Math.atan2(-(path[0].x - p.x), -(path[0].z - p.z)), 0);
    bot.setControlState("forward", true);
  });
  guardGaze(bot);
  const host = { program: false, reflex: false, fight: false, hazard: null as string | null, programRunning: () => host.program, reflexActive: () => host.reflex, fighting: () => host.fight, danger: () => host.hazard };
  // By default a look round that turns well away and stays (0.9: a turn of 64° to the side, held 4.6 s).
  if (options.cosmetics !== false) installCosmetics(bot, host, { force: true, rng: options.rng ?? (() => 0.9) });
  // A spy above the presenter: what was asked.
  const asked: Packet[] = [];
  const inner = (bot._client as unknown as { write: (n: string, p: Record<string, unknown>) => void }).write;
  (bot._client as unknown as { write: (n: string, p: Record<string, unknown>) => void }).write = (name, params) => {
    asked.push({ name, params: { ...params }, t: Date.now() });
    inner(name, params);
  };
  bot.emit("login");
  client.emit("position", { x: 0.5, y: 64, z: 0.5, yaw: 0, pitch: 0, flags: { x: false, y: false, z: false, yaw: false, pitch: false }, teleportId: 1 });
  return {
    bot,
    sent,
    asked,
    host,
    ticks: () => ticks,
    walk: (nodes) => {
      path = nodes;
      bot.emit("path_update" as never, { status: "success", path } as never);
    },
    set: (p, name) => w.setBlockStateId(p, registry.blocksByName[name].defaultState),
    end: () => bot.emit("end", "test over")
  };
}


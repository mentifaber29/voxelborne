/**
 * 10n: every entity's motion as the server sends it, the bot's own (a blow's knockback) too.
 *
 * Since 1.21.9 the spawn_entity and entity_velocity packets carry their motion as an lpVec3, already in blocks a tick
 * (node-minecraft-protocol decodes it so; minecraft-data's feature `entityVelocityIsLpVec3`). mineflayer 4.39 still
 * passes it through conv.fromNotchVelocity, the old packets' 1/8000 (entities.js's spawn_entity and entity_velocity
 * handlers), so every entity's velocity read 8000 times too short: an arrow sent at (1.5, 0.5, 0.2) read
 * (0.0002, 0.0001, 0.0000), a zombie's blow on the bot (-0.4, 0.36, 0) read (-0.00005, 0.00005, 0) and the bot did not
 * move at all (10n's measurement on server 2). Only the position sync's motion (sync_entity_position, sent for a long
 * move) was read right, until the next velocity packet. The explosion's knockback (vec3f64) was always read right.
 *
 * The fix sets each packet's own motion on its entity, after mineflayer's handler: a velocity packet's in a listener
 * after mineflayer's (it emits nothing between), a spawn's before the entitySpawn event mineflayer emits inside its
 * handler (a listener put first on it), and again after the handler. It sets the value as sent, so it stays right
 * if mineflayer's own conversion is ever fixed. Versions before 1.21.9 (vec3i16 in 1/8000 of a block) are left to
 * mineflayer, whose conversion is right for them.
 */
import type { Bot } from "mineflayer";

interface Motion {
  x: number;
  y: number;
  z: number;
}

interface MotionPacket {
  entityId: number;
  velocity?: Motion;
}

interface MovingEntity {
  id: number;
  velocity?: { set(x: number, y: number, z: number): unknown };
}

/** What the fix needs of a bot (a mineflayer bot, or a test's stand-in with mineflayer's entities plugin). */
export interface MotionBot {
  _client: { on(event: string, fn: (packet: MotionPacket) => void): unknown; prependListener(event: string, fn: (packet: MotionPacket) => void): unknown };
  prependListener(event: "entitySpawn", fn: (entity: MovingEntity) => void): unknown;
  supportFeature(feature: string): boolean;
  entities: Record<number, MovingEntity | undefined>;
  entity?: MovingEntity | null;
}

/** Whether this bot's protocol sends entity motion in blocks a tick (an lpVec3, 1.21.9+). */
export function motionInBlocksPerTick(bot: Pick<MotionBot, "supportFeature">): boolean {
  try {
    return bot.supportFeature("entityVelocityIsLpVec3") === true;
  } catch {
    return false;
  }
}

/** 10n: the A/B switch for the bot's own knockback (on: as the server sends it, as a player's client takes it). */
export const motionKnobs = { ownKnockback: true };

const fixed = new WeakSet<object>();

/** A blow's push on the bot: when its velocity packet came and its motion across (blocks a tick). */
export interface OwnPush {
  t: number;
  x: number;
  z: number;
}

/** A velocity packet for the bot with this much motion across or more is a push (a blow's is 0.4; the server's still player sends 0). */
const PUSH_ACROSS = 0.05;
const pushes = new WeakMap<object, OwnPush[]>();

/** 10n: the pushes the bot took (its own velocity packets, set as sent) since `since` (epoch ms), oldest first; kept 10 s. */
export function ownPushes(bot: object, since = 0): OwnPush[] {
  return (pushes.get(bot) ?? []).filter((p) => p.t >= since);
}

/** Sets every entity's motion from its spawn and velocity packets as sent (once per bot; 1.21.9+ only). True when installed. */
export function readMotionAsSent(bot: MotionBot): boolean {
  if (fixed.has(bot)) return true;
  if (!motionInBlocksPerTick(bot)) return false;
  fixed.add(bot);
  const client = bot._client;
  const entityOf = (id: number): MovingEntity | undefined => (bot.entity && bot.entity.id === id ? bot.entity : bot.entities[id]) ?? undefined;
  const set = (id: number, v: Motion | undefined): void => {
    if (!v) return;
    const own = !!bot.entity && bot.entity.id === id;
    if (own && !motionKnobs.ownKnockback) return;
    entityOf(id)?.velocity?.set(v.x, v.y, v.z);
    if (own && Math.hypot(v.x, v.z) >= PUSH_ACROSS) {
      const now = Date.now();
      const list = (pushes.get(bot) ?? []).filter((p) => now - p.t <= 10_000);
      list.push({ t: now, x: v.x, z: v.z });
      pushes.set(bot, list);
    }
  };
  // A spawn: its motion kept before mineflayer's handler, set on the entity before anyone hears of it (mineflayer emits
  // entitySpawn inside its handler, after its own reading), and after the handler (an entity it did not announce).
  const spawning = new Map<number, Motion>();
  client.prependListener("spawn_entity", (packet) => {
    if (packet.velocity) spawning.set(packet.entityId, packet.velocity);
  });
  bot.prependListener("entitySpawn", (entity) => {
    const v = spawning.get(entity.id);
    if (v) set(entity.id, v);
  });
  client.on("spawn_entity", (packet) => {
    spawning.delete(packet.entityId);
    set(packet.entityId, packet.velocity);
  });
  // A velocity packet: after mineflayer's handler, which emits nothing.
  client.on("entity_velocity", (packet) => set(packet.entityId, packet.velocity));
  return true;
}

import type { Bot } from "mineflayer";
import { countInventory, normalizeDimension } from "../core/worldState";
import { soundName } from "./hearing";
import { inLavaNow } from "./lavaEscape";
import { LOCK_RULES, type LockMob, type LockNow, type LockSigns } from "./reactionLock";
import { knownHostiles } from "./mobKnown";
import { beginLockCounts, lockCounts } from "./reactionLockCounts";
import { onFire } from "./threats";

// Round rloop1 (reactionLock.ts): what the watch of the reactions that circle reads from the bot. Three counts that only go up,
// kept from the reflexes' start on: every hurt the server deals the bot (its damage_event, whatever the source: a mob, lava,
// fire, a wall, the air), every blow taken on the raised shield (the shield's block sound at the bot; a blocked blow is no hurt
// and no health is lost, hearing.ts soundName reads the 1.21.11 registry right), and every blow the bot sends at a mob
// (vanilla.ts's hit; the counts themselves are in reactionLockCounts.ts). And the body's place, health and all it carries as it
// is now.

/** The shield's block sound within this many blocks of the bot is a blow on its own shield. */
const OWN_SHIELD_WITHIN = 2.5;
/** The air at which the bot is out of breath (reflexes.ts DROWNING_AT_OXYGEN: where `surface` begins). */
const AIR_OUT = 6;

type SoundPacket = { sound?: { soundId?: number; data?: { soundName?: string } }; soundId?: number; x?: number; y?: number; z?: number; entityId?: number };

/** Starts counting (once a bot; again is a no-op). Nothing on a test's fake bot without a client. */
export function watchLockSigns(bot: Bot): void {
  const { counts, fresh } = beginLockCounts(bot);
  if (!fresh) return;
  const client = (bot as unknown as { _client?: { on(event: string, listener: (packet: never) => void): void } })._client;
  if (!client) return;
  client.on("damage_event", (packet: { entityId: number }) => {
    if (bot.entity && packet.entityId === bot.entity.id) counts.hurts += 1;
  });
  const shield = (packet: SoundPacket, at: { x: number; y: number; z: number } | undefined): void => {
    if (!bot.entity || !at) return;
    const name = (soundName(bot, packet.sound, packet.soundId) ?? "").replace(/^minecraft:/, "");
    if (name !== "item.shield.block") return;
    const p = bot.entity.position;
    if (Math.hypot(at.x - p.x, at.y - p.y, at.z - p.z) <= OWN_SHIELD_WITHIN) counts.blocked += 1;
  };
  client.on("sound_effect", (packet: SoundPacket) => shield(packet, { x: (packet.x ?? 0) / 8, y: (packet.y ?? 0) / 8, z: (packet.z ?? 0) / 8 }));
  client.on("entity_sound_effect", (packet: SoundPacket) => shield(packet, packet.entityId === undefined ? undefined : bot.entities[packet.entityId]?.position));
}

/** The mob a reaction is about: null when it names none; its place null when the bot does not have the mob (any more). */
function targetOf(bot: Bot, target: number | undefined): { id: number; position: { x: number; y: number; z: number } | null } | null {
  if (target === undefined) return null;
  const p = bot.entities[target]?.position;
  return { id: target, position: p ? { x: p.x, y: p.y, z: p.z } : null };
}

/** The body as a reaction begins (reactionLock.ts ReactionLocks.started). */
export function lockSignsOf(bot: Bot, target: number | undefined, at = Date.now()): LockSigns {
  const p = bot.entity.position;
  const counts = lockCounts(bot);
  const carried = countInventory(bot.inventory?.slots ?? []);
  return {
    at,
    position: { x: p.x, y: p.y, z: p.z },
    dimension: normalizeDimension(bot.game?.dimension),
    health: bot.health,
    inventory: Object.keys(carried).sort().map((name) => `${name}:${carried[name]}`).join(","),
    hurts: counts.hurts,
    blocked: counts.blocked,
    dealt: counts.dealt,
    target: targetOf(bot, target)
  };
}

/** A danger that acts on the bot now, in words, or null: in lava, burning, out of air. */
export function lockDanger(bot: Bot): string | null {
  if (!bot.entity) return null;
  if (inLavaNow(bot)) return "the bot is in lava";
  if (onFire(bot.entity)) return "the bot burns";
  if ((bot.oxygenLevel ?? 20) <= AIR_OUT) return "the bot is out of air";
  return null;
}

/** The hostile mobs the bot knows near (reactionLock.ts: one more that comes ends a hold). */
export function lockMobs(bot: Bot): LockMob[] {
  return knownHostiles(bot, LOCK_RULES.mobsWithin).map((e) => ({ id: e.id, distance: e.distance }));
}

/** The body as a held reaction is asked to begin (reactionLock.ts ReactionLocks.held). */
export function lockNowOf(bot: Bot, target: number | undefined, at = Date.now()): LockNow {
  const p = bot.entity.position;
  const counts = lockCounts(bot);
  return {
    at,
    position: { x: p.x, y: p.y, z: p.z },
    dimension: normalizeDimension(bot.game?.dimension),
    health: bot.health,
    hurts: counts.hurts,
    blocked: counts.blocked,
    danger: lockDanger(bot),
    target: target === undefined ? undefined : (targetOf(bot, target)?.position ?? null),
    mobs: lockMobs(bot)
  };
}

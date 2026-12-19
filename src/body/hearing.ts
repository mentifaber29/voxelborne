import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";

/**
 * Hearing (phase 5g): what a player hears around it, through blocks. The server sends a sound to
 * the players within 16 blocks of it, 16 times its volume when that is above 1 (a ghast's cries,
 * thunder, the dragon reach far); the client itself plays a few from blocks near the player: lava
 * pops and the hum of a nether portal (within 16 blocks, the distance a quiet sound carries). A
 * subtitle shows what made a sound and an arrow toward it; the agent gets that as a direction and a
 * rough distance.
 */

export interface HeardSound {
  /** What made it: "zombie", "creeper", "lava", "nether_portal", "thunder", or the block whose sound it was. */
  what: string;
  /** The sound as the game names it: "entity.zombie.ambient". */
  sound: string;
  /** Compass direction from the bot: "north", "north-east", ... ("here" when on top of it). */
  direction: string;
  /** Rough distance, rounded to 5 blocks (at least 1). */
  distance: number;
  /** "above" or "below" when the sound came from 4 or more blocks up or down. */
  height?: "above" | "below";
  /** Seconds since it was last heard (0 for the client's own lava and portal sounds, heard now). */
  secondsAgo: number;
}

interface Sound {
  t: number;
  name: string;
  position: Vec3Like;
}

/** Sounds are kept this long. */
const KEEP_MS = 30_000;
const MAX_KEPT = 400;
/** Quiet sounds carry this far (the client fades them out there). */
export const QUIET_RANGE = 16;

const heardBy = new WeakMap<Bot, Sound[]>();

type SoundHolder = { soundId?: number; data?: { soundName?: string } };

/**
 * The sound's name from the packet: given inline, or as an id into the game's sound registry.
 * minecraft-data 1.21.11 numbers that registry from 1 where the protocol does from 0 (measured on
 * the server: a zombie's groan comes as 1795, entity.zombie.ambient is 1796 in the data), so
 * mineflayer's own soundEffectHeard names registry sounds one off; this reads the packets itself.
 */
export function soundName(bot: Bot, sound: SoundHolder | undefined, legacyId?: number): string | undefined {
  const inline = sound?.data?.soundName;
  if (inline) return inline;
  const id = sound?.soundId ?? legacyId;
  if (typeof id !== "number") return undefined;
  const sounds = (bot.registry as unknown as { sounds?: Record<number, { name: string }> }).sounds;
  return sounds?.[id + 1]?.name;
}

/** Starts keeping what the bot hears; once per bot. */
export function listenForSounds(bot: Bot): void {
  if (heardBy.has(bot)) return;
  const kept: Sound[] = [];
  heardBy.set(bot, kept);
  const keep = (name: string | undefined, position: Vec3Like | undefined): void => {
    if (!name || !position) return;
    kept.push({ t: Date.now(), name: name.replace(/^minecraft:/, ""), position: { x: position.x, y: position.y, z: position.z } });
    const cutoff = Date.now() - KEEP_MS;
    while (kept.length > 0 && (kept[0].t < cutoff || kept.length > MAX_KEPT)) kept.shift();
  };
  bot._client.on("sound_effect", (packet: { sound?: SoundHolder; soundId?: number; x: number; y: number; z: number }) => {
    keep(soundName(bot, packet.sound, packet.soundId), new Vec3(packet.x / 8, packet.y / 8, packet.z / 8));
  });
  // A sound tied to an entity: it comes from where the entity is.
  bot._client.on("entity_sound_effect", (packet: { entityId: number; sound?: SoundHolder; soundId?: number }) => {
    keep(soundName(bot, packet.sound, packet.soundId), bot.entities[packet.entityId]?.position);
  });
}

const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

/** The compass direction from `from` to `to` (north is -z). */
export function compassDirection(from: Vec3Like, to: Vec3Like): string {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  if (Math.hypot(dx, dz) < 1) return "here";
  const angle = (Math.atan2(dx, -dz) * 180) / Math.PI;
  return COMPASS[((Math.round(angle / 45) % 8) + 8) % 8];
}

/** What made a sound, from its name: entity.zombie.ambient -> zombie, block.stone.break -> stone. */
export function soundSource(name: string): string {
  const parts = name.replace(/^minecraft:/, "").split(".");
  if (parts[0] === "entity" && parts[1] === "lightning_bolt") return "thunder";
  if ((parts[0] === "entity" || parts[0] === "block" || parts[0] === "item") && parts[1]) return parts[1];
  return parts.slice(0, 2).join(".");
}

function heardLine(from: Vec3Like, what: string, sound: string, at: Vec3Like, secondsAgo: number): HeardSound {
  const d = Math.hypot(at.x - from.x, at.y - from.y, at.z - from.z);
  const dy = at.y - from.y;
  return {
    what,
    sound,
    direction: compassDirection(from, at),
    distance: Math.max(1, Math.round(d / 5) * 5),
    ...(dy >= 4 ? { height: "above" as const } : dy <= -4 ? { height: "below" as const } : {}),
    secondsAgo
  };
}

/** Exposed lava and portal blocks nearby: the client plays their sounds itself. */
function clientSounds(bot: Bot, from: Vec3): HeardSound[] {
  const out: HeardSound[] = [];
  const lava = bot.registry.blocksByName.lava?.id;
  if (lava !== undefined) {
    const exposed = bot
      .findBlocks({ matching: lava, maxDistance: QUIET_RANGE, count: 64 })
      .filter((p) => {
        const above = bot.blockAt(p.offset(0, 1, 0));
        return !!above && (above.name === "air" || above.name === "cave_air" || above.name === "void_air");
      })
      .sort((a, b) => a.distanceTo(from) - b.distanceTo(from));
    if (exposed[0]) out.push(heardLine(from, "lava", "block.lava.pop", exposed[0].offset(0.5, 0.5, 0.5), 0));
  }
  const portal = bot.registry.blocksByName.nether_portal?.id;
  if (portal !== undefined) {
    const near = bot.findBlock({ matching: portal, maxDistance: QUIET_RANGE });
    if (near) out.push(heardLine(from, "nether_portal", "block.portal.ambient", near.position.offset(0.5, 0.5, 0.5), 0));
  }
  return out;
}

/**
 * What the bot heard in the last `windowMs`, the latest of each source and rough place first;
 * at most `max`. The bot's own steps and digging (within 1.5 blocks of it) are left out.
 */
export function heardSounds(bot: Bot, windowMs = 10_000, max = 8): HeardSound[] {
  const kept = heardBy.get(bot) ?? [];
  const now = Date.now();
  const from = bot.entity.position;
  const latest = new Map<string, Sound>();
  for (const s of kept) {
    if (now - s.t > windowMs) continue;
    if (Math.hypot(s.position.x - from.x, s.position.y - from.y, s.position.z - from.z) < 1.5) continue;
    const key = `${soundSource(s.name)} ${compassDirection(from, s.position)} ${Math.round(Math.hypot(s.position.x - from.x, s.position.z - from.z) / 8)}`;
    latest.set(key, s);
  }
  const server = [...latest.values()]
    .sort((a, b) => b.t - a.t)
    .map((s) => heardLine(from, soundSource(s.name), s.name, s.position, Math.round((now - s.t) / 1000)));
  return [...clientSounds(bot, from), ...server].slice(0, max);
}

/** Every sound kept, for tests and the hearing measurement. */
export function soundsKept(bot: Bot): ReadonlyArray<Sound> {
  return heardBy.get(bot) ?? [];
}

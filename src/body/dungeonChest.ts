// Round 10d, the death of z10d-s3 (2026-11-25, the line be5d601, 19.1 min, "slain by Zombie", server 3). No armour, a
// stone and a wooden sword. The body had broken the dungeon's zombie spawner at (1795, 13, -14906) at 16.79 (8g's
// break_spawner, 20 to 6.3 under a zombie's blows); at 18.74 the model's own mc.chestContents({x:1795,y:13,z:-14903}) ("I am
// checking the dungeon chest for useful iron supplies") walked the bot from its tunnel into the dungeon while it heard
// zombies and a drowned there ("zombie north ~10; drowned north ~10" at 18.69, the chest north of it): in the room two
// zombies and the drowned were in sight 4.5 to 7.6 off, in a water pit by its east wall; the defend reflex chased one
// into the pit (20 to 10 in 4 blows), the flight from the drowned stood in the water while the zombie struck (11 to 1).
//
// The owner, 2026-11-25 (binding, refining his earlier word): no hard lock. The model should know to be
// careful without gear; the body blocks a chest in a spawner room only when hostile mobs are there; otherwise the bot may
// go in, place torches, or loot quickly. And: there is no reflex that searches chests (the body opens a chest only for
// the model's mc.chestContents, mc.deposit, mc.withdraw, and the build's own supply near a build).
//
// So (storage.ts withChest, before the walk to the chest): out of full gear (caves.ts caveGear: 18 points with the
// shield) in the overworld, a chest in a spawner room (a monster spawner within ROOM_ACROSS across and ROOM_UP up or down
// of it, or a dungeon's floor of mossy cobblestone round it below ground: the room whose spawner is gone, z10d-s3's) with
// a hostile mob in or at the room (within MOBS_NEAR of the chest: in the bot's sight, or heard there in the last
// HEARD_MS) is refused (missing_kit), the mobs named and what to do instead. With no mob there, or in full gear, the chest
// opens as before.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { OUTSIDE_FROM_Y, caveGearOf, gearShortWords, type CaveGear } from "./caves";
import { soundSource, soundsKept } from "./hearing";
import { nearbyEntities } from "./observe";
import { entityInSight } from "./sight";
import { NEUTRAL } from "./threats";

/** A spawner this near the chest (across, and up or down) makes its room a spawner room: a dungeon is 5 to 7 inside. */
export const ROOM_ACROSS = 8;
export const ROOM_UP = 4;
/** A dungeon's floor: this many mossy cobblestone at the chest's floor level within FLOOR_ACROSS of it (its spawner gone). */
export const MOSSY_FLOOR = 3;
export const FLOOR_ACROSS = 4;
/** A hostile mob this near the chest's middle is in or at the room. */
export const MOBS_NEAR = 8;
/** A hostile heard this lately at the room counts as there. */
export const HEARD_MS = 10_000;

export interface RoomFacts {
  /** The chest's cell. */
  chest: Vec3Like;
  /** A monster spawner near it (ROOM_ACROSS, ROOM_UP), or null. */
  spawner: Vec3Like | null;
  /** Mossy cobblestone at its floor level within FLOOR_ACROSS. */
  mossy: number;
  /** The hostiles in or at the room: those in sight, one each; those heard, one a kind not seen; with how far from the chest. */
  mobs: ReadonlyArray<{ name: string; distance: number; heard: boolean }>;
  gear: CaveGear;
}

const fmt = (p: Vec3Like): string => `(${p.x}, ${p.y}, ${p.z})`;

/** Whether the chest stands in a spawner room (pure): a spawner near it, or a dungeon's mossy floor below ground. */
export function spawnerRoom(f: Pick<RoomFacts, "chest" | "spawner" | "mossy">): string | null {
  if (f.spawner) return `a spawner at ${fmt(f.spawner)}`;
  if (f.mossy >= MOSSY_FLOOR && f.chest.y < OUTSIDE_FROM_Y) return "a dungeon's floor of mossy cobblestone, its spawner gone";
  return null;
}

/** 10d: the refusal of a chest in a spawner room out of full gear with mobs there (pure), or null when it may be opened. */
export function dungeonChestRefusal(f: RoomFacts): string | null {
  if (f.gear.full || f.mobs.length === 0) return null;
  const room = spawnerRoom(f);
  if (!room) return null;
  const byName = new Map<string, { n: number; nearest: number; seen: boolean }>();
  for (const m of f.mobs) {
    const k = byName.get(m.name) ?? { n: 0, nearest: m.distance, seen: false };
    k.n += 1;
    k.nearest = Math.min(k.nearest, m.distance);
    k.seen ||= !m.heard;
    byName.set(m.name, k);
  }
  const plural = (name: string, n: number): string => (n === 1 || name.endsWith("ed") ? name : /(s|x|ch|sh)$/.test(name) ? `${name}es` : `${name}s`);
  const mobs = [...byName.entries()].map(([name, k]) => (k.seen ? `${k.n} ${plural(name, k.n)} in sight ${Math.round(k.nearest)} from it` : `${plural(name, 2)} heard ${Math.round(k.nearest)} from it`)).join(", ");
  return `the chest at ${fmt(f.chest)} is in a spawner room (${room}) with hostiles there (${mobs}), and you are out of full gear (${gearShortWords(f.gear)}): not looted now. Without gear be careful there: wait till they are gone or dealt with from where you are, then go in, light the room up or loot quickly and leave`;
}

/** The facts round a chest for the bot now (the world's blocks for the room, the eyes and the ears for the mobs). */
export function roomFactsOf(bot: Bot, chest: Vec3Like, now = Date.now()): RoomFacts {
  let spawner: Vec3Like | null = null;
  let mossy = 0;
  const v = new Vec3(0, 0, 0);
  for (let dy = -ROOM_UP; dy <= ROOM_UP && !spawner; dy++) {
    for (let dx = -ROOM_ACROSS; dx <= ROOM_ACROSS && !spawner; dx++) {
      for (let dz = -ROOM_ACROSS; dz <= ROOM_ACROSS; dz++) {
        v.set(chest.x + dx, chest.y + dy, chest.z + dz);
        if (bot.blockAt(v)?.name === "spawner") {
          spawner = { x: v.x, y: v.y, z: v.z };
          break;
        }
      }
    }
  }
  for (let dx = -FLOOR_ACROSS; dx <= FLOOR_ACROSS; dx++) {
    for (let dz = -FLOOR_ACROSS; dz <= FLOOR_ACROSS; dz++) {
      v.set(chest.x + dx, chest.y - 1, chest.z + dz);
      if (bot.blockAt(v)?.name === "mossy_cobblestone") mossy += 1;
    }
  }
  const mid = new Vec3(chest.x + 0.5, chest.y + 0.5, chest.z + 0.5);
  const mobs: Array<{ name: string; distance: number; heard: boolean }> = [];
  for (const e of nearbyEntities(bot, { kind: "hostile", maxDistance: 32 })) {
    const entity = bot.entities[e.id];
    if (!entity?.position || NEUTRAL.has(e.name)) continue;
    const d = entity.position.distanceTo(mid);
    if (d <= MOBS_NEAR && entityInSight(bot, entity)) mobs.push({ name: e.name, distance: Math.round(d * 10) / 10, heard: false });
  }
  const hostile = (what: string): boolean => bot.registry.entitiesByName?.[what]?.type === "hostile" && !NEUTRAL.has(what);
  for (const s of soundsKept(bot)) {
    if (now - s.t > HEARD_MS || /\.(hurt|death)$/.test(s.name)) continue;
    const what = soundSource(s.name);
    if (!hostile(what)) continue;
    const d = Math.hypot(s.position.x - mid.x, s.position.y - mid.y, s.position.z - mid.z);
    if (d > MOBS_NEAR) continue;
    // Heard, one a kind (a mob's sounds are many; one seen of the kind is counted by its body): the nearest.
    const same = mobs.find((m) => m.name === what);
    if (!same) mobs.push({ name: what, distance: Math.round(d * 10) / 10, heard: true });
    else if (same.heard) same.distance = Math.min(same.distance, Math.round(d * 10) / 10);
  }
  return { chest: { x: chest.x, y: chest.y, z: chest.z }, spawner, mossy, mobs, gear: caveGearOf(bot) };
}

/** 10d: why the bot may not open the chest now (the refusal's words), or null; only in the overworld. */
export function dungeonChestNow(bot: Bot, chest: Vec3Like): { why: string; facts: RoomFacts } | null {
  if (normalizeDimension(bot.game?.dimension) !== "overworld") return null;
  const facts = roomFactsOf(bot, chest);
  const why = dungeonChestRefusal(facts);
  return why ? { why, facts } : null;
}

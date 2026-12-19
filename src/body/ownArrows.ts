// The bot's own arrows lying in the ground (6f, the owner's word: "always pick up the arrows"). In
// vanilla only an arrow a player shot can be picked up (the game allows the pickup only for a
// player owner; a skeleton's arrows never, server test chickens.itest), and only once it
// lies in the ground, for a minute (1200 ticks, then it is gone). The client learns an arrow's owner
// from its spawn packet (objectData: the owner's entity id) and whether it lies in the ground from
// its metadata (index 10, in_ground, from 1.21.2). The gather reaction walks over them (loot.ts).
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";

/** An arrow lies in the ground this long before the game removes it. */
export const ARROW_IN_GROUND_MS = 60_000;
/** Gathered only while younger than this in the ground (the walk there must end before it goes). */
export const ARROW_GATHER_MS = 45_000;
/** The arrow's in_ground flag in its metadata (1.21.2 and later: flags 8, pierce_level 9, in_ground 10). */
const IN_GROUND = 10;

interface Book {
  /** The arrows this bot shot, by entity id. */
  own: Set<number>;
  /** When each of them was first seen in the ground. */
  grounded: Map<number, number>;
}

const books = new WeakMap<Bot, Book>();

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) books.set(bot, (book = { own: new Set(), grounded: new Map() }));
  return book;
}

/** Whether an arrow's spawn packet names this owner (objectData is the owner's entity id; 0 for none). */
export function shotBy(packet: { objectData?: unknown }, ownerId: number | undefined): boolean {
  return ownerId !== undefined && typeof packet.objectData === "number" && packet.objectData === ownerId;
}

/** Whether an arrow entity lies in the ground: its in_ground flag, or (an older server) no motion at all. */
export function inGround(entity: Pick<Entity, "metadata" | "velocity">): boolean {
  const flag = (entity.metadata as unknown[] | undefined)?.[IN_GROUND];
  if (typeof flag === "boolean") return flag;
  const v = entity.velocity;
  return !!v && v.x === 0 && v.y === 0 && v.z === 0;
}

/** Keeps the book of the bot's own arrows from now on. Install once (Body). */
export function watchOwnArrows(bot: Bot): void {
  if (books.has(bot)) return;
  const book = bookOf(bot);
  const arrowType = bot.registry?.entitiesByName?.arrow?.id;
  const client = bot._client as typeof bot._client | undefined;
  client?.on("spawn_entity", (packet: { entityId: number; type: number; objectData?: unknown }) => {
    if (arrowType === undefined || packet.type !== arrowType) return;
    if (shotBy(packet, bot.entity?.id)) book.own.add(packet.entityId);
  });
  bot.on("entityGone", (entity: Entity) => {
    book.own.delete(entity.id);
    book.grounded.delete(entity.id);
  });
}

export interface OwnArrow {
  id: number;
  position: { x: number; y: number; z: number };
  /** When it was first seen in the ground (ms). */
  since: number;
}

/** The bot's own arrows lying in the ground now, young enough to be fetched. */
export function ownArrowsInGround(bot: Bot, now = Date.now()): OwnArrow[] {
  const book = books.get(bot);
  if (!book) return [];
  const out: OwnArrow[] = [];
  for (const id of book.own) {
    const entity = bot.entities[id];
    if (!entity?.position) continue;
    if (!inGround(entity)) {
      book.grounded.delete(id);
      continue;
    }
    let since = book.grounded.get(id);
    if (since === undefined) book.grounded.set(id, (since = now));
    if (now - since >= ARROW_GATHER_MS) continue;
    out.push({ id, position: { x: entity.position.x, y: entity.position.y, z: entity.position.z }, since });
  }
  return out;
}

// Round wolf1 (local-tobycm10 run 02, the line 8c79cd7b, 8.1 min, "slain by Wolf"; docs/phases/wolf1.md). A stone sword's sweep
// at a pig hurt a wolf of a pack of four (neutralSwing.ts sweepKnobs.wolf); the pack turned on the bot, the defend reflex killed
// two of three and the bot fled at health 8. The third wolf hunted it for three minutes over some 80 blocks, through water,
// and killed it. In the game it stayed angry all that time, 160 s past the bot's last blow at it; to the body it was a wolf
// like any other 30 s after its last bite (threats.ts PROVOKED_MS): at 420 s and 457 s its bite came before any flight, and
// the flight began only with the bite.
//
// What the game tells the client (1.21.11): a wolf's one synched long (metadata index 21, minecraft-data's `anger_end_time`)
// is the game tick its anger ends at, -1 when it is calm. It is angry while the end is over 0 and later than the world's game
// time. While the wolf has a target, every update of its anger starts the timer anew (the end set to now + 20 to 39 s), whoever
// the target is; at the end it is calm (-1). Whom it is angry at (`angry_at`) is saved with the world and never sent: the mark
// says that it hunts, not whom. So a wolf that hunts a skeleton or a sheep carries the mark too.
//
// The rule: a wolf turns hostile to the body only by a cause of its own, as before (its bite, or the bot's blow or sweep on
// it or on its pack: threats.ts). When its 30 s run out while the mark has stood without a gap since that cause, it stays
// hostile as long as the mark stands. When the mark goes after it was seen, it is a wolf like any other at once. A wolf with
// the mark and no cause of the bot's stays an animal. wolfAngerKnobs.keep (off: the line, 30 s after the cause).
// Measured: wolf1.test.ts, wolf1.itest.ts.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";

/** wolf1: the wolf's anger kept while the game's mark stands (off: the line's 30 s after the cause). */
export const wolfAngerKnobs = { keep: true };

/** The anger's mark of a provoked wolf since its cause: seen at all, and gone again after it was seen. */
export interface AngerBook {
  seen: boolean;
  broken: boolean;
}

/** A book at a cause: the mark seen if it stands then (it comes a tick after the blow that angered it). */
export function freshBook(marked: boolean): AngerBook {
  return { seen: marked, broken: false };
}

/** wolf1 (pure): whether a wolf's anger end time (game ticks; -1 calm) stands at the client's game time (null: not known yet). */
export function angerMarked(end: unknown, gameTime: number | null): boolean {
  const n = typeof end === "bigint" ? Number(end) : Array.isArray(end) && end.length === 2 ? Number(end[0]) * 2 ** 32 + (Number(end[1]) >>> 0) : end;
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0) return false;
  return gameTime === null || n > gameTime;
}

/** wolf1 (pure): the book after one read of the mark. A gap after the mark was seen breaks it for good (until a new cause). */
export function bookAfter(book: AngerBook, marked: boolean): AngerBook {
  if (book.broken) return book;
  if (marked) return book.seen ? book : { seen: true, broken: false };
  return book.seen ? { seen: true, broken: true } : book;
}

/**
 * wolf1 (pure): whether a provoked wolf is hostile now. `until`: its 30 s from the cause (threats.ts); `marked`: the mark now;
 * `book`: the mark since the cause, this read included (bookAfter). Gone after it was seen: not hostile, within the 30 s too.
 * Within the 30 s: hostile. After them: hostile while the mark has stood without a gap.
 */
export function wolfStillAngry(o: { until: number; now: number; marked: boolean; book: AngerBook }): boolean {
  if (o.book.broken) return false;
  if (o.until > o.now) return true;
  return o.book.seen && o.marked;
}

/** The index of a wolf's anger end time in its metadata (minecraft-data's key list; 21 in 1.21.11). */
function angerIndex(bot: Bot): number {
  const keys = (bot.registry?.entitiesByName as Record<string, { metadataKeys?: string[] } | undefined> | undefined)?.wolf?.metadataKeys;
  const at = keys ? keys.indexOf("anger_end_time") : -1;
  return at >= 0 ? at : 21;
}

/** wolf1: the anger's mark on a wolf as the client has it now (its metadata against the bot's game time). */
export function wolfMarked(bot: Bot, entity: Pick<Entity, "id"> & { metadata?: unknown }): boolean {
  const e = (bot.entities?.[entity.id] ?? entity) as { metadata?: unknown };
  const end = (e.metadata as unknown[] | undefined)?.[angerIndex(bot)];
  const age = (bot as { time?: { age?: number | null } }).time?.age;
  return angerMarked(end, typeof age === "number" && Number.isFinite(age) ? age : null);
}

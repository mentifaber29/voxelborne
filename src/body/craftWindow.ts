// 14s3, the owner's word (2026-11-30), translated: "He should only leave it out when the state before the model request
// and the answer has changed, which means that the body has already made it. If the body already has 1 and the model then
// requests one more, it stays possible, since the count before the request and after the request stayed the same; in the case
// from the round it would have skipped this because before it was 0 and after it already 1."
//
// z14j-s1 (line a1f6ae18, server 1): the model's smelt program ended at 45.29 min with 43 ingots and no iron armour; between
// 45.30 and 45.44, while the model thought on that result, the body's early_gear made and put on the chestplate, the boots,
// the leggings and the helmet; the model's next program (45.54) crafted the helmet and the chestplate a second time (13
// ingots) and ran short at the leggings. So a program's mc.craft leaves out what the body itself made of that item after the
// state the model last saw (a program's result, or the observation the brain gave it) and before the program ran: made in
// the model's blind spot. What it saw already carried and asks for again is crafted as asked.
//
// The body's crafts between programs (no program running: calls.ts programCode null) of an item that does not stack (armour,
// tools, weapons, shields, buckets: never a craft's planks or sticks, which the body uses up) are noted with their time; the
// model's view is noted when a program's result is made and when the brain observes (brainBody.ts). mc.craft (api.ts) takes
// off the body's made since the view, at most what is asked and what is still carried, each made counted once, and says so.
// No view noted yet (a run's first program): nothing taken off. craftWindowKnobs.skip off: the line.
import type { Bot } from "mineflayer";

/** 14s3: the model's crafts less the body's made in its blind spot (the fix); off, the line. */
export const craftWindowKnobs: { skip: boolean } = { skip: true };

/** A craft of the body's own between programs: the item, how many, when, and how many not taken off a program's craft yet. */
export interface BodyMade {
  item: string;
  count: number;
  at: number;
  left: number;
}

interface Book {
  viewAt: number;
  made: BodyMade[];
}
const books = new WeakMap<object, Book>();
function bookOf(bot: Bot): Book {
  let b = books.get(bot);
  if (!b) books.set(bot, (b = { viewAt: 0, made: [] }));
  return b;
}

/** The state the model sees is given now (a program's result, the brain's observation). */
export function noteView(bot: Bot, at = Date.now()): void {
  const b = bookOf(bot);
  b.viewAt = at;
  b.made = b.made.filter((m) => m.at > at && m.left > 0);
}

/** want1 (smeltWindow.ts): when the model last saw the state (0: not yet). */
export function viewAtOf(bot: Bot): number {
  return bookOf(bot).viewAt;
}

/** The body made `count` of `item` itself now, no program running (crafting.ts). */
export function noteBodyCraft(bot: Bot, item: string, count: number, at = Date.now()): void {
  if (count <= 0) return;
  bookOf(bot).made.push({ item, count, at, left: count });
}

/**
 * What a program's craft of `want` of `item` leaves out (pure on the book's entries): the body's made of it since the view
 * (`viewAt`, 0: none seen yet, nothing), not taken off before, at most `want` and at most `carried`. `made` the body's made
 * in that window.
 */
export function blindSkip(entries: readonly BodyMade[], item: string, viewAt: number, want: number, carried: number): { made: number; skip: number } {
  if (viewAt <= 0) return { made: 0, skip: 0 };
  const made = entries.filter((m) => m.item === item && m.at > viewAt).reduce((n, m) => n + m.left, 0);
  return { made, skip: Math.max(0, Math.min(made, want, carried)) };
}

/** A program's craft of `want` `item`: what to leave out now (the book's left counts taken down by it), with the words. */
export function takeBlind(bot: Bot, item: string, want: number, carried: number): { skip: number; words: string } | null {
  if (!craftWindowKnobs.skip) return null;
  const b = bookOf(bot);
  const { made, skip } = blindSkip(b.made, item, b.viewAt, want, carried);
  if (skip <= 0) return null;
  let left = skip;
  for (const m of b.made) {
    if (m.item !== item || m.at <= b.viewAt || left === 0) continue;
    const take = Math.min(m.left, left);
    m.left -= take;
    left -= take;
  }
  return { skip, words: `the body made ${made} ${item} since your last view: ${skip} skipped, ${want - skip} crafted` };
}

/** Forgets the bot's book (a test's reset). */
export function forgetCraftWindow(bot: Bot): void {
  books.delete(bot);
}

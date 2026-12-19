// want1 (docs/phases/want1.md): the raw iron the body smelted in the model's blind spot counts as carried for mc.stripMine.
//
// tobycm9's run 13 (vb-tobycm9-13-toby, 2026-12-15, the run that killed the dragon): after the portal the Nether's gate said
// 3 of 10 iron ingots and "mc.stripMine({ want: { iron: 7 } }), then smelt it". At 62.46 min a strip mine stopped with 6
// raw iron carried, 3 ingots, and the model asked once more for want iron 7 (one raw iron short, by the call's own count:
// want counts what is carried, raw). While the model thought (62.457 to 62.507) and before its program began (63.666), the
// body's cook watcher put the 6 raw iron into a furnace between programs and took out 6 ingots (63.626). The program began
// with no raw iron and 9 ingots, so the same call looked for 7 raw iron more: it took four veins, 14 raw iron, 66 s more of
// digging, and the model smelted them all (23 ingots for a reserve of 10). After the portal the bot dug 20 raw iron for
// the 7 the gate named.
//
// So, as 14s3's craft window (craftWindow.ts, the owner's word there: leave out only what the body did between the state
// the model saw and its request), the raw iron the body itself put into a furnace after the model's last view, less what it
// took back unsmelted, counts toward a program's want of iron in mc.stripMine: the iron the model counted on is in hand,
// smelted. Each call of the program counts it (all of them were written against that view); the next view starts anew.
// No view noted yet (a run's first program): nothing counted. smeltWindowKnobs.count off: the line (stripMine.ts).
import type { Bot } from "mineflayer";
import { viewAtOf } from "./craftWindow";

/** want1: the body's raw iron smelted since the model's view counts for mc.stripMine's want of iron (the fix); off, the line. */
export const smeltWindowKnobs: { count: boolean } = { count: true };

/** Raw iron the body put into a furnace (n > 0) or took back from one unsmelted (n < 0), and when. */
export interface BodySmelt {
  at: number;
  n: number;
}

const books = new WeakMap<object, BodySmelt[]>();

/** The body put `n` raw iron into a furnace of its own now (n < 0: took it back unsmelted). cook.ts. */
export function noteBodySmelt(bot: Bot, n: number, at = Date.now()): void {
  if (!n) return;
  let list = books.get(bot);
  if (!list) books.set(bot, (list = []));
  const viewAt = viewAtOf(bot);
  // What was before the view is no blind spot's any more: kept short.
  for (let i = list.length - 1; i >= 0; i--) if (list[i].at <= viewAt) list.splice(i, 1);
  list.push({ at, n });
}

/** The raw iron the body smelted since the view (pure): the puts less the takes after `viewAt`, never below 0; 0 with no view yet. */
export function unseenSmelt(entries: readonly BodySmelt[], viewAt: number): number {
  if (viewAt <= 0) return 0;
  return Math.max(0, entries.filter((e) => e.at > viewAt).reduce((s, e) => s + e.n, 0));
}

/** The raw iron the body smelted since the model's last view (0 with the knob off). */
export function smeltedUnseen(bot: Bot): number {
  if (!smeltWindowKnobs.count) return 0;
  return unseenSmelt(books.get(bot) ?? [], viewAtOf(bot));
}

/** Forgets the bot's book (a test's reset). */
export function forgetSmeltWindow(bot: Bot): void {
  books.delete(bot);
}

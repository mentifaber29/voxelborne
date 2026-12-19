// Round 22c2 (docs/phases/22c2.md): the digs of a bot, each block's from its start to its end with the game's time for
// it, for the standstill watch (standstill.ts digWait: a dig of more than seconds is a wait while it lasts; z22c's
// obsidian, 41.7 s a block with an iron pickaxe, was cut at 30 s fourteen times). Noted in one place, under every dig: the
// patched bot.dig (vanilla.ts enforcePlayerReach), right before mineflayer's own dig begins, so a program's mc.mine,
// mc.collect, mc.digDown, mc.stripMine, a walk's digs and the skills' all pass here. A leaf with no import of the body's
// modules: vanilla.ts sits under nearly all of them, and standstill.ts reaches vanilla.ts (flightStall.ts, shield.ts), so
// an import of standstill.ts from vanilla.ts would close a loop of modules.
import type { Bot } from "mineflayer";
import type { Vec3Like } from "../core/worldState";

/** 22c2: the digs noted per bot, the newest. */
const DIG_SPANS_KEPT = 64;

/** 22c2: one block's dig. */
export interface DigSpan {
  /** The block's cell, "x,y,z". */
  cell: string;
  name: string;
  /** When the dig began (ms, Date.now; the standstill watch's real clock). */
  start: number;
  /** The game's time for it: bot.digTime with the tool held and the bot's state at its start (what mineflayer waits out). */
  expectedMs: number;
  /** When it ended (broken, aborted, failed); absent while it goes on. */
  end?: number;
}

const digSpans = new WeakMap<Bot, DigSpan[]>();

/** 22c2: a dig of the block at `cell` begins (game time `expectedMs`); the function returned ends it. */
export function beginDig(bot: Bot, cell: Vec3Like, name: string, expectedMs: number, now: number = Date.now()): (at?: number) => void {
  const list = digSpans.get(bot) ?? [];
  digSpans.set(bot, list);
  const span: DigSpan = { cell: `${cell.x},${cell.y},${cell.z}`, name, start: now, expectedMs };
  list.push(span);
  while (list.length > DIG_SPANS_KEPT) list.shift();
  return (at: number = Date.now()) => {
    if (span.end === undefined) span.end = at;
  };
}

/**
 * 22c2: a dig of `block` begins now (the patched bot.dig, right before mineflayer's): noted with the game's time for it as
 * mineflayer reckons it now and waits it out (bot.digTime: the item held and its enchantments, the helmet's, the eyes in
 * water, the feet off the ground, the effects). The function returned ends it (the dig broke, was aborted or failed).
 */
export function noteDig(bot: Bot, block: { name: string; position: Vec3Like }): () => void {
  let ms: number;
  try {
    ms = bot.digTime(block as never);
  } catch {
    return () => undefined;
  }
  if (!Number.isFinite(ms) || ms < 0) return () => undefined;
  const end = beginDig(bot, block.position, block.name, ms);
  return () => end();
}

/** 22c2: the digs noted for a bot, oldest first. */
export function digSpansOf(bot: Bot): ReadonlyArray<DigSpan> {
  return digSpans.get(bot) ?? [];
}

/** 22c2: forgets the digs noted for a bot (the tests). */
export function forgetDigs(bot: Bot): void {
  digSpans.delete(bot);
}

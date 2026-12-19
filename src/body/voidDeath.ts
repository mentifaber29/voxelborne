// Round 19h3 (docs/phases/19h3.md), the owner's word of 2026-12-04 (on 19h2's open point 1, "Yes, adopt all the
// recommendations as they are"): in the End with none of the means against the crystals the void is let through, in
// exactly that state.
//
// 19h2 (crystalBook.ts endMeansOf, deathAllowed) tells the model, with a pillar open and no pickaxe (none to be made), fewer
// than a tower's blocks and no arrows with a bow, that a death is allowed as the way back, and it mostly chose the void
// (19h2's series: 610, 668 and 755 "deliberately fall into the void", 678 the island's edge). The body refused that death:
// z19a-s1 (snap-e8efd24d) at 375.8 to 379.6 min dug mc.pillar(-30) by hand through the island down to (9, 14, 0), answered
// "could not dig down one block after 14: the end_stone under the feet has no floor under it", and mc.mine of that block
// "holds the bot up, with the void under it" (floorDig.ts, 13j); the lava guard (lavaGuard.ts, 11j) holds every way into
// the void back. So in the End, while deathAllowed holds on what is carried now (and the crystal book has a pillar open),
// and nowhere else:
// - lavaGuard.ts: a way that ends in the void is no harm (FallRule.voidAllowed); lava and every other fall that kills or
//   hurts stay held;
// - floorDig.ts: the block that holds the bot up over the void may be dug (the dig hook in vanilla.ts, mc.mine in blocks.ts);
//   over lava, ground or water as before;
// - pillar.ts: mc.pillar(-n) digs the last block over the void, and does not walk off to a solid column first;
// - nav.ts keepStepsOnTheirLanding (6b): a step whose miss is the void is not held (stepEndsInVoid); the guard judges it.
// With any one of the means, out of the End, with every pillar cleared, or the knob off: everything as before.
//
// Round 19h4 (docs/phases/19h4.md), the owner's word of 2026-12-05 (on 19h3's question 2, "should z1 keep
// running after an allowed death in the End?": yes): a death in that state no longer ends z1 (eval/allowedDeath.ts). The
// runner learns it at the death from here (watchAllowedDeath): the End, the crystal book's open pillars as they stand, and
// the means on what was carried a moment before. The server empties the inventory at a death slot by slot, and that can
// come before the health update that tells the client of the death (events.ts SUDDEN_EMPTY_MS): read then, every kit would
// look like none of the means. So the means are read while the bot lives in the End, and a means read within a moment of
// the death makes it no allowed one.
import type { Bot } from "mineflayer";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import type { EndMeans } from "./crystalBook";
import type { FloorRead } from "./floorDig";
import { carriedNow } from "./pickaxePlan";

/**
 * The crystal book read when asked, not at load: crystalBook.ts imports pillar.ts and through it most of the body, and the
 * low modules that ask here (nav.ts, vanilla.ts, blocks.ts) are loaded early by them; a static import ran edge.ts before
 * fightEdge.ts had its constants (fallBreak.ts loaded first: "Cannot access 'PUSH_MOBS_DY' before initialization").
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const book = (): typeof import("./crystalBook") => require("./crystalBook") as typeof import("./crystalBook");

/**
 * 19h3's switches. `on` off: the void held in every state as before (the line; the server test measures it against on).
 * `stepHold` off: the walk's step hold (nav.ts keepStepsOnTheirLanding, 6b) holds a step into the void as before, the rest on.
 */
export const voidDeathKnobs = { on: true, stepHold: true };

/** 19h3: whether the void is let through (pure): the knob, the End, and a death allowed there (a pillar open, none of the means). */
export function voidAllowedIn(dimension: string | undefined | null, open: number, means: EndMeans): boolean {
  return voidDeathKnobs.on && normalizeDimension(dimension) === "the_end" && book().deathAllowed(open, means);
}

/** 19h3: the bot's state now: its world, the open pillars of its crystal book as they stand (no look taken), what it carries. */
export function voidAllowed(bot: Bot): boolean {
  if (!voidDeathKnobs.on || !bot.inventory || normalizeDimension(bot.game?.dimension) !== "the_end") return false;
  const b = book();
  return voidAllowedIn(bot.game?.dimension, b.openPillars(b.crystalBook(bot, false)).length, b.endMeansOf(carriedNow(bot)));
}

/** 19h3: voidAllowed asked at most every `ms` (the lava guard decides on every tick a key is held or the body moves). */
export function voidAllowedEvery(bot: Bot, ms = 250): () => boolean {
  let at = -Infinity;
  let knob = voidDeathKnobs.on;
  let value = false;
  return () => {
    const now = Date.now();
    if (now - at >= ms || knob !== voidDeathKnobs.on) {
      at = now;
      knob = voidDeathKnobs.on;
      value = voidAllowed(bot);
    }
    return value;
  };
}

/**
 * 19h3: whether the column under `cell` is open down to the world's floor (`minY`): no full block, no liquid and nothing
 * unloaded on the way (pure). The void under a block, as floorDig.ts's underFeet reads it.
 */
export function voidUnder(read: FloorRead, cell: Vec3Like, minY: number): boolean {
  for (let y = cell.y - 1; y >= minY; y--) {
    const b = read({ x: cell.x, y, z: cell.z });
    if (!b || b.full || b.name === "lava" || b.name === "water" || b.name === "bubble_column") return false;
  }
  return true;
}

/** 19h4: a death the owner allows, as read at the death: why (in words), the open pillars and the means then. */
export interface AllowedDeath {
  why: string;
  open: number;
  means: EndMeans;
}

/** 19h4: whether a death where it came is one the owner allows (pure): in the End, a pillar open and none of the means (19h2's deathAllowed). */
export function deathAllowedIn(dimension: string | undefined | null, open: number, means: EndMeans): boolean {
  return normalizeDimension(dimension) === "the_end" && book().deathAllowed(open, means);
}

/** 19h4: an allowed death's why, in words (pure). */
export function allowedDeathWhy(open: number, means: EndMeans): string {
  const b = book();
  return `in the End with ${open} of ${b.PILLAR_COUNT} pillars open and none of the means against the crystals (${b.noMeansWhy(means)})`;
}

/** 19h4: how often the means are read in the End, and how recent a read with a means makes a death no allowed one. */
export const ALLOWED_DEATH_READ_MS = 250;
export const ALLOWED_DEATH_SETTLE_MS = 2000;

const deathReaders = new WeakMap<Bot, () => AllowedDeath | null>();

/**
 * 19h4: the read of a death as it comes: whether it is one the owner allows, and why. The means are read while the bot
 * lives in the End (every `everyMs`, and at once when something comes into the inventory); a read with a means within
 * `settleMs` before the death makes it no allowed one (the death's own emptying of the slots is no loss of the means), and
 * none read since the bot came into the End neither. Install once a bot, before its "death" listener asks (the eval
 * runner); out of the End, with a means, every pillar cleared or 19h2's knob off: null.
 */
export function watchAllowedDeath(bot: Bot, everyMs = ALLOWED_DEATH_READ_MS, settleMs = ALLOWED_DEATH_SETTLE_MS): () => AllowedDeath | null {
  const known = deathReaders.get(bot);
  if (known) return known;
  let meansAt = -Infinity;
  /** The last read with none of the means since the last read with one (null: none yet, or out of the End). */
  let last: { means: EndMeans; items: number; at: number } | null = null;
  const sample = (): void => {
    if (!(bot.health > 0) || !bot.inventory) return;
    if (normalizeDimension(bot.game?.dimension) !== "the_end") {
      meansAt = -Infinity;
      last = null;
      return;
    }
    const b = book();
    const carried = carriedNow(bot);
    const means = b.endMeansOf(carried);
    const now = Date.now();
    if (b.endMeansLeft(means)) {
      meansAt = now;
      last = null;
      return;
    }
    const items = Object.keys(carried).length;
    // All of it gone at once a moment after a read with something: the death's emptying (events.ts), kept out of the why.
    if (items === 0 && last && last.items > 0 && now - last.at < settleMs) return;
    last = { means, items, at: now };
  };
  const timer = setInterval(sample, everyMs);
  timer.unref?.();
  // A gain read at once (a bow or a pickaxe picked up a moment before the death counts); losses wait for the sampler.
  bot.inventory?.on?.("updateSlot" as never, ((_slot: number, oldItem: { name: string; count: number } | null, newItem: { name: string; count: number } | null) => {
    if (newItem && (!oldItem || oldItem.name !== newItem.name || newItem.count > oldItem.count)) sample();
  }) as never);
  bot.on("end", () => clearInterval(timer));
  sample();
  const read = (): AllowedDeath | null => {
    if (last === null || Date.now() - meansAt < settleMs || normalizeDimension(bot.game?.dimension) !== "the_end") return null;
    const b = book();
    const open = b.openPillars(b.crystalBook(bot, false)).length;
    return deathAllowedIn(bot.game?.dimension, open, last.means) ? { why: allowedDeathWhy(open, last.means), open, means: last.means } : null;
  };
  deathReaders.set(bot, read);
  return read;
}

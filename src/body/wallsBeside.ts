// Round wall3, tobyclara1 run 13 (2026-12-11, the batch's VM 13, 276 min, "Toby was slain by Wither Skeleton" in a Nether
// fortress at (71, 64, -184); docs/phases/wall3.md) and the owner's word the same day. Three wither skeletons, no way out through
// the terrain: flee_group walled the bot in where it stood (5 blocks, the west side over a drop of 7) and said "walled in"; its
// hold in the walls ended at once (its test read the eight cells solid, the drop's two open), so nothing held the model's next
// program: mc.findSpawner's walk dug the north wall, a skeleton came into the cell, and the walls went up again with it inside
// (knocked out, walked back into it three times: walls.ts knockStepOf's `near`).
//
// The owner: the bot walls in as before; once the walls stand (a side over a drop too) it waits in them as before, but the waiting
// holds nothing up: every reaction answers as ever, and only that waits which waited before. Before this round the hold was a
// part of the flight's reaction (reflexes.ts noWayEnd, 11m, wall1, old3b): while it ran (60 s, up to 180 s) no other reaction
// began but the few that save a life, and a flight's reaction is spared the cuts a standing one gets (magma, a hurting block,
// lava running in: RUNNING).
//
// The answer here: the flight's reaction ends once its walls stand; the hold is a state of the body (HeldWalls) for as long as
// it held before (the group within 6, or coming within 10 s; 60 s, 180 s while two or more that strike stand at the walls or the
// window fought lately), and it ends as it ended before (the bot out of its cell, the walls open, the time over, nobody near).
// - The next program waits for it (body.ts), the chores and the idle routines too (holds.ts holdIdle: idleHeld).
// - The reflexes answer as ever meanwhile: the tick runs as with no reaction under way. The walls count as walls to them: a side
//   over a drop and the hold's own window shut (reflexes.ts sealedAround; wallHold.ts wallDropsAt for 11m's guard), and as a
//   roof (reflexes.ts walledShut: a mob in the sword's reach answered, one beyond it not gone after out of the walls).
// - The hold's own work, one piece at a time when one is due and no reflex answers anything (reflexes.ts wallsBesideNow, the
//   reaction `walls_hold`): wall1's fight with one that strikes inside the cell, old3b's roof and stair again, the meal under 14,
//   11m's window; at its end an open window shut. What the hold came to is said to the program that waited for it.

import type { Bot } from "mineflayer";
import { holdIdle } from "./holds";
import { shutRoundWithDrops, wallDropKnobs, wallDropsAt, type Cell } from "./wallHold";
import type { WallWindow } from "./wallWindow";

/** The reason the chores and idle routines are held for (holds.ts). */
export const WALLS_HOLD_IDLE = "the hold in its walls";
/** wall3: the most a program waits for the hold beside the reflexes (11m's longest hold and a margin). */
export const HELD_WAIT_MS = 190_000;
/** wall3: a hold whose conditions are over is waited for this long at most until the reflexes' tick has said its end. */
export const HELD_END_SAID_MS = 5_000;
/** wall3: a piece of the hold's work that did nothing (a window not opened) is not tried again for this long. */
export const WORK_QUIET_MS = 3_000;

/** The hold in the bot's walls beside the reflexes. */
export interface HeldWalls {
  /** The walls' cell (the bot's feet). */
  cell: Cell;
  /** 11m's window of this hold. */
  window: WallWindow;
  /** When the hold began. */
  from: number;
  /** Under way (false once said over). */
  holding: boolean;
  /** The hold goes on: the group within 6, or still coming (11m's `arrive`). */
  goesOn: () => boolean;
  /** The hold's limit now (11m's holdLimitMs). */
  limitMs: () => number;
  /** The flight's mobs (its `dangerous`). */
  dangerous: () => ReadonlyArray<{ name: string; distance: number }>;
  roofTries: number;
  roofLast: number;
  stairTries: number;
  stairLast: number;
  /** What the fights inside came to (wall1). */
  insideFought: string[];
  meals: number;
  /** No piece of work before this (WORK_QUIET_MS after one that did nothing). */
  quietUntil: number;
}

const held = new WeakMap<Bot, HeldWalls>();
/** The words of the last hold, for the program that waited for it (taken once). */
const lastWords = new WeakMap<Bot, { at: number; words: string }>();

/** wall3: the hold begins (the chores and idle routines held). */
export function holdWallsBeside(bot: Bot, hold: Omit<HeldWalls, "holding" | "roofTries" | "roofLast" | "stairTries" | "stairLast" | "insideFought" | "meals" | "quietUntil">): HeldWalls {
  const h: HeldWalls = { ...hold, holding: true, roofTries: 0, roofLast: 0, stairTries: 0, stairLast: 0, insideFought: [], meals: 0, quietUntil: 0 };
  held.set(bot, h);
  holdIdle(bot, WALLS_HOLD_IDLE, true);
  return h;
}

/** wall3: the bot's hold beside the reflexes (under way or said over, while known), or null. */
export function heldWallsOf(bot: Bot): HeldWalls | null {
  return wallDropKnobs.on ? (held.get(bot) ?? null) : null;
}

/** wall3: the bot stands in the cell of its hold, the walls shut round it (a side over a drop and the hold's window counted). */
export function standsInHeldWalls(bot: Bot, solid: (c: Cell) => boolean): boolean {
  const h = heldWallsOf(bot);
  if (!h || !bot.entity?.position) return false;
  const p = bot.entity.position;
  const feet = { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) };
  if (feet.x !== h.cell.x || feet.y !== h.cell.y || feet.z !== h.cell.z) return false;
  return shutRoundWithDrops(solid, h.cell, wallDropsAt(bot, h.cell), h.window.open);
}

/** wall3: the hold beside the reflexes under way now: its own conditions (the cell, the walls, the time, the group). */
export function heldWallsActive(bot: Bot, solid: (c: Cell) => boolean): boolean {
  const h = heldWallsOf(bot);
  return !!h && h.holding && standsInHeldWalls(bot, solid) && Date.now() - h.from < h.limitMs() && h.goesOn();
}

/** wall3: the hold said over: the chores let go, its words kept for the program that waited. */
export function endHeldWalls(bot: Bot, words: string): void {
  const h = held.get(bot);
  if (h) h.holding = false;
  holdIdle(bot, WALLS_HOLD_IDLE, false);
  lastWords.set(bot, { at: Date.now(), words });
}

/** wall3: the hold forgotten (the bot out of its cell, the walls' end). */
export function forgetHeldWalls(bot: Bot): void {
  held.delete(bot);
  holdIdle(bot, WALLS_HOLD_IDLE, false);
}

/** wall3: the last hold's words since `since`, taken once (the program that waited for it reads them), else null. */
export function takeHeldWords(bot: Bot, since: number): string | null {
  const w = lastWords.get(bot);
  if (!w || w.at < since) return null;
  lastWords.delete(bot);
  return w.words;
}

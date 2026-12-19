// Round 11m: the window in the walls (wallHold.ts's header, docs/phases/11m.md). Walled in with mobs that strike standing
// round the walls, the bot fights them one at a time from inside through a window a block high it opens at the feet, toward
// the one standing at that side:
// - The head wall over the window stays (its lintel): a mob taller than a block (a wither skeleton 2.4, a piglin 1.95) does
//   not come through, and none climbs in over it (z10y-s5's skeleton came over the dug head wall, the feet wall its step).
// - No mob outside reaches the bot: a mob's reach is its box grown by 0.83 across, and its box stays out of the window's
//   cell under the lintel, a block from the bot's cell.
// - The mob's eyes (2.1 up a wither skeleton) see the bot's eyes only through the head wall: no line, no blow, no target
//   kept by sight; its hurt makes it come back to the window.
// - The bot crouched at the back of its cell (the eyes 1.27 up, 0.2 back): its sight through the window meets the mob's feet
//   standing at the window (vanilla.ts entityInReach, the game's 3 from the eyes), the sword on its charge, the shield up
//   between the swings.
// The window shut again (the block back on the floor's top in the window) when nobody stood at it a while, before the next
// side's, and at the hold's end. Never with a mob that passes a block's height near (the small cubes, a silverfish).
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { pickTool, place } from "./blocks";
import { chooseWeapon } from "./combat";
import { guarded, sleep, waitFor, type ActionContext } from "./context";
import { equipUnlocked } from "./items";
import { stopNavigation } from "./nav";
import { readyShield, shieldInOffHand } from "./shield";
import { deathOf, isDead } from "./threats";
import { entityInReach } from "./vanilla";
import { wallBlockFor } from "./wallBlocks";
import { SIDES, type Cell } from "./wallHold";

/** A mob this tall or less passes a window a block high: no window with one near. */
export const WINDOW_PASSES = 1.2;
/**
 * A mob stands at a side's window with its middle this far out from the cell's middle along the side: in the window's line
 * (at most ACROSS_MAX across) from ALONG_MIN, the cells beyond; beside the line (up to CORNER_MAX across) from CORNER_MIN, the
 * corner cell beside the window's cell (its middle 1 along and 1 across: the nearest a mob comes to the bot's cell) and the
 * cell beyond that one.
 */
const ALONG_MIN = 1.3;
const ALONG_MAX = 3.2;
const ACROSS_MAX = 0.8;
const CORNER_MIN = 0.6;
const CORNER_MAX = 1.45;
/** One fight through the window at most this long before the next look round. */
export const WINDOW_FIGHT_MS = 8000;
/** Out of the sword's reach through the window this long ends a fight (its knockback, its walk off). */
const OUT_OF_REACH_MS = 2500;
/** The sword's charge between swings (a sword's 1.6 a second). */
const SWORD_READY_MS = 650;
/** The window shut when nobody stood at it this long (open, it lets nobody in: the next one at it is struck at once). */
export const WINDOW_SHUT_AFTER_MS = 12000;

export interface WindowMob {
  id: number;
  name: string;
  x: number;
  y: number;
  z: number;
  height: number;
}

export interface WindowPick {
  side: readonly [number, number];
  window: Cell;
  mob: WindowMob;
  along: number;
  /** A mob in a corner cell beside the window: on which side across (+1, -1; the side's across unit is (dz, dx)); 0 in the line. */
  corner: number;
}

const same = (a: Cell, b: Cell): boolean => a.x === b.x && a.y === b.y && a.z === b.z;

/**
 * The side to fight through (pure): its window cell at the feet (a wall block standing, or the window already open), the
 * head wall over it standing, the floor under it (the block goes back on its top); a mob taller than a block on the feet's
 * level standing in the window's line beyond it (the cell beyond free), or in a corner cell beside the window's cell (where
 * the mobs stand most: its middle 1.41 from the bot's, nearer than the line's 2; the sight goes through the window's cell
 * into it, low). The open window's mob first, else the nearest.
 */
export function windowPick(feet: Cell, mobs: ReadonlyArray<WindowMob>, solid: (c: Cell) => boolean, free: (c: Cell) => boolean, open: Cell | null = null): WindowPick | null {
  const cx = feet.x + 0.5;
  const cz = feet.z + 0.5;
  let best: { pick: WindowPick; score: number } | null = null;
  for (const side of SIDES) {
    const [dx, dz] = side;
    const window = { x: feet.x + dx, y: feet.y, z: feet.z + dz };
    const isOpen = open !== null && same(open, window);
    if (!isOpen && !solid(window)) continue;
    if (!solid({ x: window.x, y: feet.y + 1, z: window.z })) continue;
    if (!solid({ x: window.x, y: feet.y - 1, z: window.z })) continue;
    const beyondFree = free({ x: feet.x + 2 * dx, y: feet.y, z: feet.z + 2 * dz });
    for (const m of mobs) {
      if (m.height <= WINDOW_PASSES || Math.abs(m.y - feet.y) > 0.5) continue;
      const along = (m.x - cx) * dx + (m.z - cz) * dz;
      const acrossSigned = (m.x - cx) * dz + (m.z - cz) * dx;
      const across = Math.abs(acrossSigned);
      if (along > ALONG_MAX || across > CORNER_MAX) continue;
      const line = across <= ACROSS_MAX;
      if (line ? along < ALONG_MIN || !beyondFree : along < CORNER_MIN) continue;
      // Beside the line the sight goes from the window's cell through the corner cell on the mob's side, or the cell beyond.
      const sign = acrossSigned >= 0 ? 1 : -1;
      if (!line && !free({ x: window.x + sign * dz, y: feet.y, z: window.z + sign * dx }) && !(beyondFree && along >= ALONG_MIN)) continue;
      const score = Math.hypot(along, across) - (isOpen ? 1 : 0);
      if (!best || score < best.score) best = { pick: { side, window, mob: m, along: Math.round(along * 10) / 10, corner: line ? 0 : sign }, score };
    }
  }
  return best?.pick ?? null;
}

/** The window's state through one hold. */
export class WallWindow {
  open: Cell | null = null;
  /** The side the open window is on. */
  side: readonly [number, number] | null = null;
  /** When a mob last stood at the open window. */
  lastAtWindow = 0;
  /** When the window's fight last struck or killed (null: never). */
  lastAction: number | null = null;
  opened = 0;
  shut = 0;
  hits = 0;
  kills: string[] = [];
  notes: string[] = [];

  constructor(
    readonly bot: Bot,
    readonly feet: Cell
  ) {}

  note(what: string): void {
    if (this.notes.length < 8) this.notes.push(what);
    (this.bot as unknown as { emit(event: string, data: unknown): void }).emit("wall_window", what);
  }

  /** What the window came to, for the hold's words. */
  text(): string {
    if (this.opened === 0) return "";
    const killed = this.kills.length ? `killed ${this.kills.length} (${this.kills.join(", ")})` : "none killed";
    return `through a window at the feet (opened ${this.opened} time${this.opened === 1 ? "" : "s"}, ${this.hits} hits): ${killed}${this.open ? "; the window left open" : ""}`;
  }
}

/**
 * The wall block carried to shut the window with: the walls' own kinds (wallBlocks.ts since 12n), the first carried; 20b2
 * (wallBlockFor): one that does not burn where lava sets a block alight, planks there only with nothing else.
 */
function shutBlock(bot: Bot, cell: { x: number; y: number; z: number }): string | null {
  return wallBlockFor(bot, cell);
}

function lower(bot: Bot): void {
  if (bot.usingHeldItem && shieldInOffHand(bot)) bot.deactivateItem();
}

/** The window's block dug: the best tool, the shield down, the face looked at. */
async function openWindow(ctx: ActionContext, w: WallWindow, pick: WindowPick): Promise<boolean> {
  const { bot } = ctx;
  const p = new Vec3(pick.window.x, pick.window.y, pick.window.z);
  const block = bot.blockAt(p);
  if (!block || block.boundingBox !== "block") return false;
  const tool = pickTool(bot, block, true);
  if (tool) await equipUnlocked(ctx, tool);
  lower(bot);
  await bot.lookAt(p.offset(0.5 - pick.side[0] * 0.5, 0.5, 0.5 - pick.side[1] * 0.5), true);
  try {
    await guarded(ctx, bot.dig(block, true), { timeoutMs: bot.digTime(block) + 3000, cancel: () => bot.stopDigging(), what: `digging the window at (${p.x}, ${p.y}, ${p.z})` });
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    w.note(`no window at (${p.x}, ${p.y}, ${p.z}): ${error instanceof Error ? error.message.slice(0, 100) : String(error)}`);
    return false;
  }
  await waitFor(ctx, () => bot.blockAt(p)?.boundingBox !== "block", 600, 25);
  if (bot.blockAt(p)?.boundingBox === "block") return false;
  w.open = pick.window;
  w.side = pick.side;
  w.opened += 1;
  w.note(`opened (${p.x}, ${p.y}, ${p.z}) toward ${pick.mob.name} ${pick.corner ? "in the corner beside it" : `${pick.along} out`}`);
  return true;
}

/**
 * Crouched at the back of the cell, away from the window (and from the corner its mob stands in): the eyes low and back, the
 * sight through the window down to the feet beyond it or beside it.
 */
async function crouchAtBack(ctx: ActionContext, w: WallWindow, pick: WindowPick): Promise<void> {
  const { bot } = ctx;
  const [dx, dz] = pick.side;
  // Back along the side, and across away from a corner mob (the side's across unit is (dz, dx)).
  const bx = -dx * 0.2 - pick.corner * dz * 0.2;
  const bz = -dz * 0.2 - pick.corner * dx * 0.2;
  const back = new Vec3(w.feet.x + 0.5 + bx, w.feet.y, w.feet.z + 0.5 + bz);
  const away = Math.hypot(bx, bz);
  const atBack = (): boolean => ((bot.entity.position.x - (w.feet.x + 0.5)) * bx + (bot.entity.position.z - (w.feet.z + 0.5)) * bz) / away >= away - 0.08;
  stopNavigation(bot);
  if (!atBack()) {
    const until = Date.now() + 800;
    try {
      while (!atBack() && Date.now() < until) {
        await bot.lookAt(back.offset((bx / away) * 0.5, 1.2, (bz / away) * 0.5), true);
        bot.setControlState("forward", true);
        await sleep(ctx, 50);
      }
    } finally {
      bot.setControlState("forward", false);
    }
  }
  if (!bot.getControlState("sneak")) {
    bot.setControlState("sneak", true);
    await waitFor(ctx, () => ((bot.entity as unknown as { eyeHeight?: number }).eyeHeight ?? 1.62) < 1.4, 600, 25).catch(() => undefined);
  }
}

/** The fight through the window at one mob: the sword on its charge when the sight reaches it, the shield up between. */
async function fightThrough(ctx: ActionContext, w: WallWindow, mob: WindowMob): Promise<string> {
  const { bot } = ctx;
  const weapon = chooseWeapon(bot);
  if (weapon && bot.heldItem?.name !== weapon) await equipUnlocked(ctx, weapon);
  await readyShield(bot).catch(() => false);
  const start = Date.now();
  let lastSwing = 0;
  let outSince = 0;
  let hits = 0;
  try {
    while (Date.now() - start < WINDOW_FIGHT_MS) {
      const e = bot.entities[mob.id];
      if (deathOf(bot, mob.id) || (e && isDead(bot, e))) {
        w.kills.push(`${mob.name} in ${hits} hits`);
        w.lastAction = Date.now();
        return `killed ${mob.name} with ${hits} hits`;
      }
      if (!e || e.isValid === false) return `${mob.name} gone after ${hits} hits`;
      const reach = entityInReach(bot, e);
      if (!reach.ok) {
        outSince ||= Date.now();
        if (Date.now() - outSince > OUT_OF_REACH_MS) return `${mob.name} out of reach after ${hits} hits`;
      } else {
        outSince = 0;
        w.lastAtWindow = Date.now();
      }
      if (reach.ok && Date.now() - lastSwing >= SWORD_READY_MS) {
        lower(bot);
        await bot.lookAt(reach.point, true);
        try {
          bot.attack(e);
          hits += 1;
          w.hits += 1;
          lastSwing = Date.now();
          w.lastAction = lastSwing;
        } catch {
          // the sight was gone at the click (vanilla.ts refused it): the next look
        }
      } else if (Date.now() - lastSwing > 150 && shieldInOffHand(bot) && !bot.usingHeldItem) {
        await bot.lookAt(e.position.offset(0, 0.3, 0), true);
        bot.activateItem(true);
      }
      await sleep(ctx, 50);
    }
    return `${mob.name} still alive after ${hits} hits`;
  } finally {
    lower(bot);
  }
}

/** The window shut again: the walls' block on the floor's top in it, from the back of the cell. */
export async function shutWindow(ctx: ActionContext, w: WallWindow): Promise<boolean> {
  const { bot } = ctx;
  const cell = w.open;
  if (!cell) return true;
  const block = shutBlock(bot, cell);
  if (!block) {
    w.note(`the window at (${cell.x}, ${cell.y}, ${cell.z}) left open: no block to shut it with`);
    return false;
  }
  lower(bot);
  for (let attempt = 0; attempt < 3; attempt++) {
    if (bot.blockAt(new Vec3(cell.x, cell.y, cell.z))?.boundingBox === "block") break;
    try {
      await place(ctx, block, new Vec3(cell.x, cell.y, cell.z), { stayPut: true, quickRefusal: true });
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      if (attempt === 2) w.note(`the window at (${cell.x}, ${cell.y}, ${cell.z}) not shut: ${error instanceof Error ? error.message.slice(0, 100) : String(error)}`);
      await sleep(ctx, 200);
    }
  }
  const shut = bot.blockAt(new Vec3(cell.x, cell.y, cell.z))?.boundingBox === "block";
  if (shut) {
    w.open = null;
    w.side = null;
    w.shut += 1;
    w.note(`shut (${cell.x}, ${cell.y}, ${cell.z})`);
  }
  return shut;
}

/**
 * One round of the window in the hold: a mob at a side's window fought through it (opened first; another side's open
 * window shut before), else the open window shut once nobody stood at it WINDOW_SHUT_AFTER_MS. True when it fought.
 * `mobs`: the ones that strike near; `small`: a mob that passes a block's height near (no window then, the open one shut).
 */
export async function windowRound(ctx: ActionContext, w: WallWindow, mobs: ReadonlyArray<WindowMob>, small: boolean): Promise<boolean> {
  const { bot } = ctx;
  const solid = (c: Cell): boolean => bot.blockAt(new Vec3(c.x, c.y, c.z))?.boundingBox === "block";
  const free = (c: Cell): boolean => bot.blockAt(new Vec3(c.x, c.y, c.z))?.boundingBox === "empty";
  const pick = small ? null : windowPick(w.feet, mobs, solid, free, w.open);
  if (!pick) {
    if (w.open && (small || Date.now() - w.lastAtWindow > WINDOW_SHUT_AFTER_MS)) await shutWindow(ctx, w);
    return false;
  }
  if (w.open && !same(w.open, pick.window) && !(await shutWindow(ctx, w))) return false;
  if (!w.open && !(await openWindow(ctx, w, pick))) return false;
  w.lastAtWindow = Date.now();
  await crouchAtBack(ctx, w, pick);
  const r = await fightThrough(ctx, w, pick.mob);
  w.note(r);
  return true;
}

/**
 * wall3 (wallsBeside.ts): whether a round of the window has something to do now, read as windowRound reads it, nothing done: a
 * mob at a side's window to fight through, or the open window to shut (a small mob near, or nobody at it WINDOW_SHUT_AFTER_MS).
 */
export function windowDue(bot: Bot, w: WallWindow, mobs: ReadonlyArray<WindowMob>, small: boolean): boolean {
  const solid = (c: Cell): boolean => bot.blockAt(new Vec3(c.x, c.y, c.z))?.boundingBox === "block";
  const free = (c: Cell): boolean => bot.blockAt(new Vec3(c.x, c.y, c.z))?.boundingBox === "empty";
  if (!small && windowPick(w.feet, mobs, solid, free, w.open)) return true;
  return !!w.open && (small || Date.now() - w.lastAtWindow > WINDOW_SHUT_AFTER_MS);
}

/** The hold's end: the window shut (bounded: a cut reaction's own signal is gone) and the crouch let go. */
export async function endWindow(ctx: ActionContext, w: WallWindow): Promise<void> {
  const { bot } = ctx;
  try {
    if (w.open && bot.health > 0) {
      const own = new AbortController();
      const timer = setTimeout(() => own.abort("the window's shut took too long"), 2500);
      try {
        await shutWindow({ ...ctx, signal: own.signal }, w);
      } catch {
        // left open: said in the words (text)
      } finally {
        clearTimeout(timer);
      }
    }
  } finally {
    bot.setControlState("sneak", false);
    lower(bot);
  }
}

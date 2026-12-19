// Round 11m, the death of z10y-s5 (2026-11-26, the line 8f3d446, server 5, 242.5 min, "slain by Wither Skeleton",
// docs/phases/11m.md): a golden helmet, an iron chestplate, leggings and boots, one shield, stone swords only. In a pocket over
// a Nether fortress's roof, three wither skeletons, no way out through the terrain: the flight walled the bot in where it
// stood (8 netherrack) and held it there; nothing reached it in 60 s. The hold ended at its 60 s with "2 still round the
// walls"; the model's next program, written 58 s before (4.7 s into the flight), started that moment: mc.findSpawner's first
// walk (a stand within 1 of (792, 74, 1380)) dug the east head wall and stepped up onto the feet wall, the bot's head over its
// walls beside the two; one came over the open side into its cell. A defend, a mc.wait with the shield down, fight_close,
// the walls again with a skeleton inside them: 20 to 0 in 11 s.
//
// The answer here (measured on the death's place, wallHold11m.itest.ts):
// - The guard: no walk digs the bot's own walls, nor builds up out of them (a tower step in its cell), while two or more
//   mobs that strike stand at them (within the hold's 6). The walls: the bot's cell shut on its four sides at the feet and
//   the head, one of the eight cells open at most (the hold's window, a gap). The pathfinder's rules (nav.ts) and mine().
// - The hold goes on while two or more stand at the walls, past the 60 s, up to WALL_HOLD_LONG_MS; the next program waits
//   for it (body.ts settled: wallHoldLeftMs).
// - The window (wallWindow.ts): from inside the walls the bot fights the mobs that strike one at a time through a window
//   it opens at the feet toward the one standing at that side: the head wall over it stays, so no mob taller than a block
//   comes through (a wither skeleton is 2.4 tall) and none outside reaches the bot (its reach is the box grown by 0.83;
//   the wall is a block thick). Crouched at the back of its cell the bot sees the mob's feet through the window and strikes
//   them; the mob's eyes see the bot's only through the head wall. The window shut again when nothing stands at it.
//
// Round wall1, Dieter's death of 2026-12-10 (npm run agent, pool server 1, runs/2026-12-10_agent_Dieter.jsonl at
// 1790.9 to 1815.7 s, "slain by Zombie" at (1447.7, 89, 352.3); docs/phases/wall1.md): leather leggings and a shield, an iron
// sword, no food, at night in a birch forest. flee_group from a zombie and two spiders walled the bot in where it stood (5
// dirt; the four sides at the feet and the head closed, no roof, the ground a block higher to the south and west). A zombie
// came into its cell and struck it four times in three seconds, health 8 to 0, not one blow back: the hold's fight inside
// (11m's `inside`) read only the kinds the walls keep out (strikesAtWalls: the shield rule's melee and axe mobs), and a
// zombie is a plain one. Inside the walls a plain mob strikes as any other, so the hold fights every mob that strikes at
// hand in the bot's cell (`insidePlain`, strikerInside); the window and the guard stay with 11m's kinds.

import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { BIG_CUBE, cubeSize } from "./cubeFight";
import { nearbyEntities } from "./observe";
import { shieldKind } from "./shield";

/**
 * The round's switches (the server test's arms): the guard, the long hold, the window; `arrive`, the hold through the group's
 * coming (HOLD_ARRIVE_MS); `inside`, a mob that strikes inside the walls fought at once. All on: the round's answer.
 * wall1: `insidePlain`, the fight inside for a plain mob that strikes at hand too (a zombie, a spider); off, 11m's kinds only.
 */
export const wallHoldKnobs = { guard: true, longHold: true, window: true, arrive: true, inside: true, insidePlain: true };

/**
 * The walls done before the group is at them (its nearest beyond the hold's 6, within the flight's 14): the hold goes on this
 * long for it to come (the second A/B's hold rep 3: the walls done at 2.3 s with the three 8 off, no hold; the queued walk dug
 * out at 5 s, a skeleton came in).
 */
export const HOLD_ARRIVE_MS = 10_000;

/** A mob that strikes this near the bot (the hold's "round the walls") counts at the walls. */
export const AT_WALLS = 6;
/** This many at the walls keep the walls shut to a walk (the guard) and the hold on past its 60 s. */
export const SHUT_FOR = 2;
/** The hold in the walls while SHUT_FOR or more stand at them (or the window's fight goes on), at most this long. */
export const WALL_HOLD_LONG_MS = 180_000;
/** The pathfinder's cut-off is 100: a move with this cost is never made (nav.ts FORBIDDEN). */
const SHUT_COST = 1000;

export interface Cell {
  x: number;
  y: number;
  z: number;
}

/** The four sides of a cell, x then z. */
export const SIDES: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
];

/** The eight cells of the walls round `feet`: the four sides at the feet and at the head. */
export function wallCellsOf(feet: Cell): Cell[] {
  return SIDES.flatMap(([dx, dz]) => [0, 1].map((dy) => ({ x: feet.x + dx, y: feet.y + dy, z: feet.z + dz })));
}

const same = (a: Cell, b: Cell): boolean => a.x === b.x && a.y === b.y && a.z === b.z;

/** The walls' cells standing round `feet` (of 8). */
export function wallsStandingRound(solid: (c: Cell) => boolean, feet: Cell): number {
  return wallCellsOf(feet).filter(solid).length;
}

/**
 * Shut in: every wall cell round `feet` solid, but `open` (the hold's own window) or, with `gap`, any one. A 1-high opening
 * lets no bot out (1.8 tall) nor a mob that strikes in (all taller than a block but the smallest cubes and the babies).
 */
export function shutRound(solid: (c: Cell) => boolean, feet: Cell, open: Cell | null = null, gap = false): boolean {
  const missing = wallCellsOf(feet).filter((c) => !solid(c) && !(open && same(c, open)));
  return missing.length === 0 || (gap && missing.length === 1);
}

/**
 * wall3 (docs/phases/wall3.md; tobyclara1 run 13, 2026-12-11, "Toby was slain by Wither Skeleton" in a Nether fortress): the sides
 * of the bot's walls that stood over a drop when they were done. bunker says "walled in" with such a side (7d: no walker comes up
 * a drop), but the hold, the reflexes' sealedAround and the guard here read the eight cells solid: run 13's walls (5 blocks, the
 * west side over a drop of 7) ended their hold at once with three wither skeletons 2 blocks off, the next program's walk dug the
 * north wall, and one came into the cell. The owner's word the same day: walls with a side over a drop are walls done, the bot
 * waits in them as in any. Kept per bot for its walls' cell; a side counts shut while its feet cell and the cell under that are
 * still open (a drop). WALL3=off, the line (with wallsBeside.ts's hold).
 */
export const wallDropKnobs = { on: (process.env.WALL3 ?? "on").trim().toLowerCase() !== "off" };

const dropSides = new WeakMap<Bot, { cell: Cell; sides: Array<readonly [number, number]> }>();

/** wall3: the sides over a drop of the walls round `cell` (none: forgotten). */
export function setWallDrops(bot: Bot, cell: Cell | null, sides: ReadonlyArray<readonly [number, number]> = []): void {
  if (!cell || sides.length === 0) dropSides.delete(bot);
  else dropSides.set(bot, { cell: { x: cell.x, y: cell.y, z: cell.z }, sides: [...sides] });
}

/** wall3: the sides over a drop of the bot's walls round `feet`, when they are the walls it registered; else none. */
export function wallDropsAt(bot: Bot, feet: Cell): ReadonlyArray<readonly [number, number]> {
  const d = dropSides.get(bot);
  return wallDropKnobs.on && d && same(d.cell, feet) ? d.sides : [];
}

/**
 * wall3 (pure): the side (dx, dz) of `feet` is over a drop still: its feet cell open and the two under it (the walls' plan's
 * drop, walls.ts planWalls: a mob one lower still reaches the bot).
 */
export function dropSideOpen(solid: (c: Cell) => boolean, feet: Cell, side: readonly [number, number]): boolean {
  const c = { x: feet.x + side[0], y: feet.y, z: feet.z + side[1] };
  return [0, 1, 2].every((down) => !solid({ x: c.x, y: c.y - down, z: c.z }));
}

/** wall3 (pure): shutRound with the cells of `drops` (sides over a drop when the walls were done, still over one) counted shut. */
export function shutRoundWithDrops(solid: (c: Cell) => boolean, feet: Cell, drops: ReadonlyArray<readonly [number, number]>, open: Cell | null = null, gap = false): boolean {
  const open1 = drops.filter((d) => dropSideOpen(solid, feet, d));
  const asShut = (c: Cell): boolean => solid(c) || open1.some(([dx, dz]) => c.x === feet.x + dx && c.z === feet.z + dz);
  return shutRound(asShut, feet, open, gap);
}

/** The mob kinds a wall keeps out and a walk must not open to: the ones the shield rule is for (melee, axe) and the heavy cubes. */
export function strikesAtWalls(entity: { name?: string; heldItem?: { name?: string } | null; equipment?: Array<{ name?: string } | null | undefined> }, heavy = false): boolean {
  const kind = shieldKind(entity);
  return kind === "melee" || kind === "axe" || heavy;
}

/**
 * 11m's guard (pure): what the walk's rule adds for breaking `cell` (`dig`) or placing into it (`place`), with the bot's
 * feet at `shut` when its walls are to stay shut (null: no guard now). A wall cell round the feet is never dug; no block goes
 * into the feet's own cell (the plugin's tower step up, the head over the walls).
 */
export function guardCost(shut: Cell | null, cell: Vec3Like, kind: "dig" | "place"): number {
  if (!shut) return 0;
  const dx = Math.floor(cell.x) - shut.x;
  const dy = Math.floor(cell.y) - shut.y;
  const dz = Math.floor(cell.z) - shut.z;
  if (kind === "place") return dx === 0 && dy === 0 && dz === 0 ? SHUT_COST : 0;
  // A side's cell at the feet or the head (wallCellsOf), without making the eight for each of the planner's asks.
  return Math.abs(dx) + Math.abs(dz) === 1 && (dy === 0 || dy === 1) ? SHUT_COST : 0;
}

/** The mobs that strike within AT_WALLS of the bot (the hold's "round the walls"), nearest first. */
export function strikersAtWalls(bot: Bot): Array<{ id: number; name: string; distance: number; position: Vec3Like }> {
  return nearbyEntities(bot, { kind: "hostile", maxDistance: AT_WALLS })
    .filter((e) => strikesAtWalls((bot.entities[e.id] ?? e) as never, e.name === "magma_cube" && cubeSize(bot.entities[e.id]) >= BIG_CUBE))
    .sort((a, b) => a.distance - b.distance);
}

/** The guard's read of the bot (its feet when the walls are to stay shut, else null), kept this long: the planner asks for every block. */
const GUARD_READ_MS = 250;
const guardReads = new WeakMap<Bot, { at: number; shut: Cell | null }>();

/**
 * Whether the bot's walls are to stay shut now: the guard on, the bot shut in (wallCellsOf, one cell open at most) and SHUT_FOR
 * or more mobs that strike within AT_WALLS. Its feet then, else null.
 */
export function wallsToStayShut(bot: Bot): Cell | null {
  // A bot without a world (a unit test's stand-in) has no walls to keep.
  if (!wallHoldKnobs.guard || !bot.entity?.position || typeof bot.blockAt !== "function") return null;
  const read = guardReads.get(bot);
  if (read && Date.now() - read.at < GUARD_READ_MS) return read.shut;
  const p = bot.entity.position;
  const feet = { x: Math.floor(p.x), y: Math.floor(p.y + 0.05), z: Math.floor(p.z) };
  let shut: Cell | null = null;
  const solid = (c: Cell): boolean => bot.blockAt(new Vec3(c.x, c.y, c.z))?.boundingBox === "block";
  // wall3: a side of its own walls over a drop counts shut (wallDropsAt).
  if (shutRoundWithDrops(solid, feet, wallDropsAt(bot, feet), null, true)) {
    if (strikersAtWalls(bot).length >= SHUT_FOR) shut = feet;
  }
  guardReads.set(bot, { at: Date.now(), shut });
  return shut;
}

/** For nav.ts: the walk's dig rule (exclusionAreasBreak). */
export function wallGuardBreak(bot: Bot): (block: { position?: Vec3Like }) => number {
  return (block) => (block.position ? guardCost(wallsToStayShut(bot), block.position, "dig") : 0);
}

/** For nav.ts: the walk's place rule (exclusionAreasPlace): no tower step in the shut cell. */
export function wallGuardPlace(bot: Bot): (block: { position?: Vec3Like }) => number {
  return (block) => (block.position ? guardCost(wallsToStayShut(bot), block.position, "place") : 0);
}

/** What stands at the walls and what to do, in plain words (a walk's refusal, mine()'s). */
export function shutWallsWords(bot: Bot): string {
  const at = strikersAtWalls(bot);
  return `the bot is shut in its own walls with ${at.length} that strike at them (${at.slice(0, 3).map((e) => `${e.name} ${e.distance}`).join(", ")}): the walls stay shut while ${SHUT_FOR} or more stand there, no walk digs them; stay in them (mc.wait 30 s) and look again`;
}

/** The words of a dig the guard refuses (mine()). */
export function guardWords(bot: Bot, cell: Vec3Like): string | null {
  const shut = wallsToStayShut(bot);
  if (!shut || guardCost(shut, cell, "dig") === 0) return null;
  return `(${cell.x}, ${cell.y}, ${cell.z}) is a wall of the bot's shelter: ${shutWallsWords(bot)}`;
}

/**
 * A mob's box in the bot's cell's column (pure): its middle within half a cell and its half width of the cell's middle across
 * both ways, its feet within 1.2 of the cell's floor: inside the walls with the bot, or over a gap of them (z10y-s5's last
 * walls went up with 35201 in the cell; the second A/B's hold rep 3: 14 blows from one inside, the hold sleeping).
 */
export function insideCell(cell: Cell, mob: Vec3Like, width = 0.7): boolean {
  const reach = 0.5 + width / 2;
  return Math.abs(mob.x - (cell.x + 0.5)) < reach && Math.abs(mob.z - (cell.z + 0.5)) < reach && Math.abs(mob.y - cell.y) <= 1.2;
}

/** wall1: a mob near the walls as strikerInside reads it: `keptOut` one of 11m's kinds (strikesAtWalls), `plain` a plain one that strikes at hand. */
export interface InsideMob {
  id: number;
  position: Vec3Like;
  width: number;
  keptOut: boolean;
  plain: boolean;
}

/**
 * wall1 (pure): the mob the hold fights inside the walls, of `mobs` nearest first: the first whose box is in the bot's cell
 * (insideCell) and that is of 11m's kinds or, with `plainToo` (wallHoldKnobs.insidePlain), a plain mob that strikes at hand.
 * Undefined: none.
 */
export function strikerInside<T extends InsideMob>(cell: Cell, mobs: readonly T[], plainToo = wallHoldKnobs.insidePlain): T | undefined {
  return mobs.find((m) => (m.keptOut || (plainToo && m.plain)) && insideCell(cell, m.position, m.width));
}

/** The hold's end, per bot, for the next program's wait (body.ts settled). */
const holdEnds = new WeakMap<Bot, number>();

export function setWallHoldEnd(bot: Bot, until: number): void {
  if (until > 0) holdEnds.set(bot, until);
  else holdEnds.delete(bot);
}

/** How long the hold in the walls may still go on (0: none under way). */
export function wallHoldLeftMs(bot: Bot): number {
  const until = holdEnds.get(bot);
  return until ? Math.max(0, until - Date.now()) : 0;
}

/**
 * The hold's limit now (pure): WALL_HOLD_MS as before 11m; with the long hold, WALL_HOLD_LONG_MS while SHUT_FOR or more stand at
 * the walls or the window's fight went on within the last `windowGraceMs`.
 */
export function holdLimitMs(shortMs: number, strikersAt: number, windowActiveAgoMs: number | null, windowGraceMs = 10_000): number {
  if (!wallHoldKnobs.longHold) return shortMs;
  if (strikersAt >= SHUT_FOR) return WALL_HOLD_LONG_MS;
  if (windowActiveAgoMs !== null && windowActiveAgoMs <= windowGraceMs) return WALL_HOLD_LONG_MS;
  return shortMs;
}

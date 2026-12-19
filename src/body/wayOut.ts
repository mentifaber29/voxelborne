// 7i: what a player never builds into: its own body, the way up out of the water over its head, and a station
// (a table, a furnace, a chest) set down from the water. Two drownings of 2026-11-22:
// - z1p-s2 (64.4 min, full nether gear): at the bottom of a pool two deep the model's program set a furnace down
//   (placeNearby dug a niche beside the feet for it) and went on to craft a chest, the head under water for 14 s,
//   while the sea's top froze over the head;
// - z1q-s5 (9.1 min): digDown's stair opened into a pit of water; the cook reflex, the bot afloat in it, set its
//   crafting table on the stair's last dry step beside the pit, the one way out of the water, and no goTo got
//   out after (the land it was sent to was the table's top, one cell of room under the dirt).
// Pure over a block lookup; blocks.ts place/placeNearby, crafting.ts and cook.ts ask before they place.
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { holdsWater } from "./breathing";

type BlockAt = (p: Vec3) => Block | null;

const HALF_WIDTH = 0.3;
const HEIGHT = 1.8;
const EYE = 1.62;
/** How far up the water over the bot is followed for the way up. */
const MAX_UP = 32;

/** The columns the bot's box (0.6 wide) touches at `feet`, as [x, z]. */
export function boxColumns(feet: Vec3Like): Array<[number, number]> {
  const xs = [...new Set([Math.floor(feet.x - HALF_WIDTH + 1e-4), Math.floor(feet.x + HALF_WIDTH - 1e-4)])];
  const zs = [...new Set([Math.floor(feet.z - HALF_WIDTH + 1e-4), Math.floor(feet.z + HALF_WIDTH - 1e-4)])];
  return xs.flatMap((x) => zs.map((z) => [x, z] as [number, number]));
}

/** The cells the bot's body is in: the box's columns from the feet's cell to the head's. */
export function bodyCells(feet: Vec3Like): Vec3[] {
  const top = Math.floor(feet.y + HEIGHT - 1e-4);
  return boxColumns(feet).flatMap(([x, z]) => {
    const cells: Vec3[] = [];
    for (let y = Math.floor(feet.y); y <= top; y++) cells.push(new Vec3(x, y, z));
    return cells;
  });
}

/** In water: water in the feet's cell or the eyes'. */
export function inWater(blockAt: BlockAt, feet: Vec3Like): boolean {
  return holdsWater(blockAt(new Vec3(Math.floor(feet.x), Math.floor(feet.y), Math.floor(feet.z)))) || holdsWater(blockAt(new Vec3(Math.floor(feet.x), Math.floor(feet.y + EYE), Math.floor(feet.z))));
}

/**
 * Over or in the water: water in a cell the box touches from the cell under its feet up to its head. Afloat at a
 * pit's top, or bobbed up out of it into the air over it, the feet's and the eyes' cells can be dry while the cell
 * under the feet is the water (7i's server test "craft", first fix: a table set down from there, onto the one dry
 * step out of the pit, as z1q-s5's cook reflex did at 7.31 min).
 */
export function overWater(blockAt: BlockAt, feet: Vec3Like): boolean {
  const top = Math.floor(feet.y + HEIGHT - 1e-4);
  for (const [x, z] of boxColumns(feet)) {
    for (let y = Math.floor(feet.y) - 1; y <= top; y++) if (holdsWater(blockAt(new Vec3(x, y, z)))) return true;
  }
  return false;
}

/**
 * The way up out of the water: in each column the box touches, the cells from the feet's up through the
 * water over them and the first cell past it (where the head comes out at the surface). Empty when the bot
 * is not in water.
 */
export function wayUpCells(blockAt: BlockAt, feet: Vec3Like): Vec3[] {
  if (!inWater(blockAt, feet)) return [];
  const out: Vec3[] = [];
  for (const [x, z] of boxColumns(feet)) {
    let y = Math.floor(feet.y);
    for (let k = 0; k < MAX_UP && holdsWater(blockAt(new Vec3(x, y, z))); k++, y++) out.push(new Vec3(x, y, z));
    // The first cell past the water (or the head's cell when the feet's holds none): the head comes out there.
    out.push(new Vec3(x, Math.max(y, Math.floor(feet.y + EYE)), z));
  }
  return out;
}

const same = (a: Vec3Like, b: Vec3Like): boolean => a.x === b.x && a.y === b.y && a.z === b.z;
const fmt = (c: Vec3Like): string => `(${c.x}, ${c.y}, ${c.z})`;

/** Why no block may go into `cell` with the bot at `feet`: its own body, or its way up out of the water; else null. */
export function placeRefusal(blockAt: BlockAt, feet: Vec3Like, cell: Vec3Like): string | null {
  const c = { x: Math.floor(cell.x), y: Math.floor(cell.y), z: Math.floor(cell.z) };
  if (bodyCells(feet).some((b) => same(b, c))) return `${fmt(c)} is where the bot's own body is: a player places no block into itself`;
  if (wayUpCells(blockAt, feet).some((b) => same(b, c))) {
    return `${fmt(c)} is over the bot's head in the water, its way up to air: a player in the water sets no block there (it would shut itself under); get out of the water first`;
  }
  return null;
}

/** How many open cells over the water count as the air the bot breathes in. */
const AIR_OVER = 3;

/**
 * The air over the water the bot is in: in each column its box touches, the open cells (no water) right over
 * the water above its feet, up to AIR_OVER. Empty when the bot is not in water.
 */
export function airOverHead(blockAt: BlockAt, feet: Vec3Like): Vec3[] {
  if (!inWater(blockAt, feet)) return [];
  const out: Vec3[] = [];
  for (const [x, z] of boxColumns(feet)) {
    let y = Math.floor(feet.y);
    for (let k = 0; k < MAX_UP && holdsWater(blockAt(new Vec3(x, y, z))); k++) y++;
    for (let k = 0; k < AIR_OVER; k++, y++) {
      const b = blockAt(new Vec3(x, y, z));
      if (!b || b.boundingBox !== "empty" || holdsWater(b)) break;
      out.push(new Vec3(x, y, z));
    }
  }
  return out;
}

const SIDES: ReadonlyArray<readonly [number, number, number]> = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];

/**
 * 8f: the air over the head stays when water comes in at height `y` (pure): water let in at a cell's height spreads
 * there and runs down, never up, so the air's cells over that height stay air; two of them in one column, the next two
 * over it, hold the head of a bot that floats up on the new water (its eyes about two over the water's new top cell).
 */
export function airStaysOver(air: ReadonlyArray<Vec3Like>, y: number): boolean {
  return air.some((a) => a.y === y + 1 && air.some((b) => b.x === a.x && b.z === a.z && b.y === y + 2));
}

/**
 * Why the block at `cell` is not dug with the bot in the water at `feet`: water touches it (beside or over it)
 * and the cell opens onto the air over the bot's head (beside or under it), so the water runs into that air.
 * z1q-s5 (8.58 min): from the pit the model dug the dirt between the cave lake and the cell of air over the pit
 * the air reflex had swum up to three times; the lake ran in, and the next air reaction found none. 8f: not where the
 * air goes on two cells over the cell's height (airStaysOver): the water runs into the air's lowest cell, and the bot
 * floats up into the rest (z2c-s7, 38.94 and 41.27 min: the stair's foot, a hole one cell across with three cells of
 * air over the water, the cobblestone of its lowest step refused, a source behind it; the bot never got out). Null
 * otherwise.
 */
export function floodRefusal(blockAt: BlockAt, feet: Vec3Like, cell: Vec3Like): string | null {
  const air = airOverHead(blockAt, feet);
  if (air.length === 0) return null;
  const c = new Vec3(Math.floor(cell.x), Math.floor(cell.y), Math.floor(cell.z));
  const water = [...SIDES, [0, 1, 0] as const].map(([dx, dy, dz]) => c.offset(dx, dy, dz)).find((n) => holdsWater(blockAt(n)));
  if (!water) return null;
  const into = [...SIDES, [0, -1, 0] as const].map(([dx, dy, dz]) => c.offset(dx, dy, dz)).find((n) => air.some((a) => same(a, n)));
  if (!into) return null;
  if (airStaysOver(air, c.y)) return null;
  return `digging ${fmt(c)} lets the water at ${fmt(water)} into the air over the bot's head at ${fmt(into)}, the air it breathes in the water: a player there keeps that block; get out of the water first, or dig another way`;
}

/**
 * 11q: why the block at `cell` is not dug with the bot dry at `feet`: it is in the bot's own column over its head, open
 * cells between, and water touches it (over it or beside it): dug, the water falls down the column onto the bot and fills
 * the way it came by. z11a-s7 (59.4 min): standing on its pillar in the shaft one wide, dry again after the air reflex's
 * seal, the model's mc.mine dug the stone at (16442, 48, 772) under the aquifer's pocket, and the shaft flooded again. A
 * player keeps that block and digs round. Null otherwise (the bot in water: floodRefusal; a cell beside the head).
 */
export function dryFloodRefusal(blockAt: BlockAt, feet: Vec3Like, cell: Vec3Like): string | null {
  if (inWater(blockAt, feet)) return null;
  const c = new Vec3(Math.floor(cell.x), Math.floor(cell.y), Math.floor(cell.z));
  const head = new Vec3(Math.floor(feet.x), Math.floor(feet.y + EYE), Math.floor(feet.z));
  if (c.x !== head.x || c.z !== head.z || c.y <= head.y) return null;
  for (let y = head.y + 1; y < c.y; y++) {
    const b = blockAt(new Vec3(c.x, y, c.z));
    if (!b || b.boundingBox !== "empty") return null;
  }
  const water = [[0, 1, 0] as const, ...SIDES].map(([dx, dy, dz]) => c.offset(dx, dy, dz)).find((n) => holdsWater(blockAt(n)));
  if (!water) return null;
  return `digging ${fmt(c)} over the bot's head lets the water at ${fmt(water)} fall down onto it at ${fmt(head)} and fill the way it came by (a shaft floods from the top): a player keeps that block; dig up beside it, or go round the water another way`;
}

/**
 * Why no station (a crafting table, a furnace or smoker, a chest) is set down from where the bot is: in or over
 * the water (`overWater`), where the spots beside are the bank (the way out) and the water over the head. Null on
 * dry ground.
 */
export function stationRefusal(blockAt: BlockAt, feet: Vec3Like, item: string): string | null {
  if (!overWater(blockAt, feet)) return null;
  const at = { x: Math.floor(feet.x), y: Math.floor(feet.y), z: Math.floor(feet.z) };
  return `the bot is in the water at ${fmt(at)}: a player sets a ${item} down from dry ground, not from the water (a spot beside it is the bank it climbs out onto, or the water over its head); get out onto dry ground first (mc.goTo a dry cell on the bank), then set it down`;
}

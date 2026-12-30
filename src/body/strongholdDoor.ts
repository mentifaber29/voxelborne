// door2: the stronghold search opens a wooden door and walks through it; it dug every door before.
//
// The owner, 2026-12-18 (translated), after the recording of tobycm14's run 28, the dragon kill: the bot always digs out
// the stronghold's wooden doors; where its way leads through one it should open it and walk through. The check
// (docs/phases/door2.md): in that run the search dug 17 doors, 6 of wood and 11 of iron, 4.5 s a wooden one with no axe;
// the door at (1701, 38, -842) was opened by the walk and dug by the search five seconds later. mc.goTo opens wooden doors
// since w16 (doorWalk.ts), a stronghold's own too; the search is three days older (12e) and kept a rule of its own from
// when the pathfinder opened none: on its map a door is a wall, and a door in the way is walked up to and mined.
//
// The rule now: a wooden door the eyes have seen, with no water seen beside it, is a way on the search's map, shut or open
// (the walk shuts a door behind the bot, and the next look sees it solid again: read as a wall, the part behind it would be
// cut off for good, each door being tried once). A door with the unseen behind it is gone into: the walk opens it, and the
// next look is from the doorway. That look is through the open door: the map's rays end in any cell that holds a shape, so
// from the doorway, the eyes in the open door's own cell, they showed nothing at all (the first version in the server test:
// the iron doors behind never seen, 10 and 11 walls broken, no portal room in 360 s at two of three strongholds). Open, a
// door stands along its frame's side and hides nothing that the frame does not. A walk that does not get into the doorway
// leaves the door to the pickaxe, as before.
//
// As before: iron doors (the owner, 2026-11-27: "iron doors are simply broken") and a wooden door with water beside it
// (a flooded corridor is swum, and the walk's click is for a body on its feet).
import type { Vec3Like } from "../core/worldState";
import type { CellLook } from "./caves";
import { opensByHand } from "./doorWalk";

/** DOOR2=off: the line, every door in the way dug. */
export const strongholdDoorKnobs = { open: (process.env.DOOR2 ?? "on").trim().toLowerCase() !== "off" };

/** A block's name at a cell, or undefined where none is known. */
export type NameAt = (x: number, y: number, z: number) => string | undefined;
/** Whether water was seen in a cell. */
export type WetAt = (x: number, y: number, z: number) => boolean;

/** The lower half's cell of the wooden door that has a half at `cell`; null where no such door stands. */
export function woodenDoorAt(nameAt: NameAt, cell: Vec3Like): Vec3Like | null {
  const name = nameAt(cell.x, cell.y, cell.z);
  if (!name?.endsWith("_door") || !opensByHand(name)) return null;
  return { x: cell.x, y: nameAt(cell.x, cell.y - 1, cell.z) === name ? cell.y - 1 : cell.y, z: cell.z };
}

/** Whether water was seen beside either half of the door whose lower half is at `lower`, or over it. */
export function wetDoor(wetAt: WetAt, lower: Vec3Like): boolean {
  if (wetAt(lower.x, lower.y + 2, lower.z)) return true;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    for (const dy of [0, 1]) if (wetAt(lower.x + dx, lower.y + dy, lower.z + dz)) return true;
  }
  return false;
}

/** The lower half's cell of the door at `cell` that the search walks through: wooden and dry; null: no door, or one for the pickaxe. Pure. */
export function doorway(nameAt: NameAt, wetAt: WetAt, cell: Vec3Like, on = strongholdDoorKnobs.open): Vec3Like | null {
  if (!on) return null;
  const lower = woodenDoorAt(nameAt, cell);
  return lower && !wetDoor(wetAt, lower) ? lower : null;
}

const OPEN_DOOR: CellLook = { name: "cave_air", full: false, boxes: null };

/** A cell as the search's look takes it: a wooden door standing open is seen through, as the air of its doorway; else as it is. Pure but for `standsOpen`. */
export function seenThrough(cell: CellLook | null, standsOpen: () => boolean, on = strongholdDoorKnobs.open): CellLook | null {
  return on && cell?.name.endsWith("_door") && opensByHand(cell.name) && standsOpen() ? OPEN_DOOR : cell;
}

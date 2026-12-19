// 7w, z1y-s8 (2026-11-22, 14.49 to 14.89 min): four deepslate iron ores mined from a ledge at y -16, 5.6 off and
// below them, over the open dark of a cave: each mc_dig read "collected {}", the last "missedDrops": 1. The drops
// had fallen 15 blocks to the cave's floor at y -29 (the observation at 15.98 had "dropped raw_iron x2 at
// (-16544.5, -29, 6136.9)"); the model's goTo to the ores' spot found only cobbled deepslate there, its
// nearbyEntities nothing (the cave floor was out of sight), and raw iron is no loot the body gathers by itself.
// Two of them were picked up by chance in a flight through the cave at 16.1, the other two never; dead at 16.97
// with no armour.
//
// Now (blocks.ts digOne, loot.ts):
//  - before an ore is dug, where its drop would come to rest (dropLanding: the open cells under it); when that is
//    out of the pickup's walk (fallsAway: into lava, beyond the look, or 3 or more below the feet) and a throwaway
//    block is carried, that block goes under the ore first, against a face in sight and reach, as a player catches
//    an ore over a drop; the drop then lies in the ore's own cell;
//  - the drops of the ore (the items that appear in its cell) are followed where they fall; one the pickup left
//    is said in the result (dropsLeft: where it lies, how far it fell). The owner's word (2026-11-22): a lost
//    drop is not worth much, new ore is often quicker than single drops; so the gather reflex takes it only when it
//    lies a short walk off (loot.ts MINED_WAY 8 blocks of way, MINED_DOWN 3 below the feet: no stair, no cave below),
//    nothing about; else it is only said;
//  - the vein's next block is one whose drop lands in reach before one whose drop falls away (vein.ts).
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";

export type DropLookup = (p: Vec3) => { name: string; boundingBox: string } | null;

/** How far down a drop is followed in the blocks (the client's loaded world). */
export const LANDING_SCAN = 48;
/** A drop that comes to rest this far below the feet or more is no step away: a walk down. */
export const FAR_BELOW_FEET = 3;

export interface Landing {
  /** The y of the cell the drop rests in (on the floor's top, or in the water's top cell). */
  y: number;
  /** Open cells it falls through under its own cell. */
  fall: number;
  into: "floor" | "water" | "lava" | "unknown";
}

/** Where a drop from `cell` comes to rest: on the first solid block under it; water and lava stop it too (pure over the blocks). */
export function dropLanding(blockAt: DropLookup, cell: Vec3Like): Landing {
  for (let dy = 1; dy <= LANDING_SCAN; dy++) {
    const b = blockAt(new Vec3(cell.x, cell.y - dy, cell.z));
    if (!b) return { y: cell.y - dy + 1, fall: dy - 1, into: "unknown" };
    if (b.name === "lava") return { y: cell.y - dy, fall: dy, into: "lava" };
    if (b.name === "water" || b.name === "bubble_column") return { y: cell.y - dy, fall: dy, into: "water" };
    if (b.boundingBox === "block") return { y: cell.y - dy + 1, fall: dy - 1, into: "floor" };
  }
  return { y: cell.y - LANDING_SCAN, fall: LANDING_SCAN, into: "unknown" };
}

/**
 * fell1 (fellTree.ts): where a drop seen at `at` comes to rest when it only falls: the same x and z, on the floor under
 * it. Null where that is no floor a walk goes to (lava, water, out of the look). A drop that lies there already rests where it is.
 */
export function dropRest(blockAt: DropLookup, at: Vec3Like): Vec3 | null {
  const cell = new Vec3(Math.floor(at.x), Math.floor(at.y + 0.06), Math.floor(at.z));
  const landing = dropLanding(blockAt, cell);
  return landing.into === "floor" ? new Vec3(at.x, landing.y, at.z) : null;
}

/** Whether the drop falls out of the pickup's walk from feet at `feetY`: into lava, out of the look, or FAR_BELOW_FEET or more below the feet. */
export function fallsAway(landing: Landing, feetY: number): boolean {
  if (landing.into === "lava" || landing.into === "unknown") return landing.fall >= 1;
  return landing.fall >= 2 && landing.y <= feetY - FAR_BELOW_FEET;
}

/** A drop of an ore the pickup did not get: what, how many, where it lies, how far it fell from the ore's cell. */
export interface DropLeft {
  item: string;
  count: number;
  at: Vec3Like;
  fell: number;
}

/** The result's sentence for them. */
export function dropsNote(left: readonly DropLeft[]): string {
  if (left.length === 0) return "";
  const parts = left.slice(0, 4).map((d) => `${d.count} ${d.item} ${d.fell >= 2 ? `fell ${d.fell} blocks, lies` : "lies"} at (${d.at.x}, ${d.at.y}, ${d.at.z})`);
  const more = left.length > 4 ? ` and ${left.length - 4} more` : "";
  return `${parts.join("; ")}${more}: out of the pickup's reach from here. The body picks up such a drop itself only within a short walk (8 blocks, 3 down at most); a drop further off is seldom worth the way: new ore is mostly quicker.`;
}

/** Joins the drops left of several digs (the first's, the vein's), at most `max`. */
export function joinDropsLeft(...lists: ReadonlyArray<readonly DropLeft[] | undefined>): DropLeft[] {
  return lists.flatMap((l) => l ?? []).slice(0, 8);
}

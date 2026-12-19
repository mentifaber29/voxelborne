// Round old2 (docs/phases/old2.md): mc.place asked for the cell the bot stands in steps aside first and places, as a player
// does and as round 1 built it (blocks.ts place: the walk into position when the bot stands inside the position, GoalPlaceBlock
// never ends standing in it; body.itest.ts "steps aside when asked to place where it stands").
//
// 7i (wayOut.ts placeRefusal, docs/phases/7i.md item 6) checks the cell before the walk and again at the click: no block into
// the bot's own body, nor over its head in the water (its way up to air). Its cases were the water's (z1p-s2's furnace at a pool's
// bottom, z1q-s5's table on the one dry step out of a pit). Before the walk the body's own cells were refused on dry ground too,
// so the walk that steps aside never came: the test above red on every tree since 7i (merge-build's record lists it among the
// five of body.itest.ts), the model told "a player places no block into itself" where a player steps aside and places.
//
// So, narrowly: before the walk, the bot's own feet or head cell in the column it stands in (place()'s own standsInside) on dry
// ground gives way to the walk aside, when a walk may follow (not stayPut). The way up out of the water stays refused before the
// walk (7i), and the click's check after the walk stays whole: no block goes into the body. PLACE_ASIDE=off: the line.
import type { Block } from "prismarine-block";
import type { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { wayUpCells } from "./wayOut";

export const placeAsideKnobs = {
  /** The bot's own feet or head cell on dry ground: the walk aside first instead of the refusal before it. */
  stepAside: (process.env.PLACE_ASIDE ?? "on").trim().toLowerCase() !== "off"
};

/**
 * Whether 7i's refusal before the walk gives way to the walk aside (pure): `cell` is the feet's or the head's cell in the column
 * the feet stand in, not on the bot's way up out of the water, and a walk may follow (`stayPut` false); the knob on.
 */
export function stepsAside(blockAt: (p: Vec3) => Block | null, feet: Vec3Like, cell: Vec3Like, stayPut: boolean, knob = placeAsideKnobs.stepAside): boolean {
  if (!knob || stayPut) return false;
  const f = { x: Math.floor(feet.x), y: Math.floor(feet.y), z: Math.floor(feet.z) };
  const c = { x: Math.floor(cell.x), y: Math.floor(cell.y), z: Math.floor(cell.z) };
  if (f.x !== c.x || f.z !== c.z || (c.y !== f.y && c.y !== f.y + 1)) return false;
  return !wayUpCells(blockAt, feet).some((w) => w.x === c.x && w.y === c.y && w.z === c.z);
}

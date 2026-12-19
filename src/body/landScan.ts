// 6w: mc.nearestLand under a roof. swim.ts's scan read every column from 20 over the bot down and took the
// first solid block as its ground: under a cave's roof that block is the rock 20 up. In two of 6w's
// three drownings in full gear (2026-11-22; z1k A at 150 min, z1l C at 132 min) the bot was in a flooded
// cave and mc.nearestLand said land 1 block off at y +21 ({x:8847,y:25,z:844} from y 4; {x:19627,y:56,z:3384}
// from y 35). The model's goTo to it swam into the cave, deeper (A to y -11), and the air reflex took over
// at 6/20 there. Here a column's ground is a solid block under open, dry cells that the scan came down
// through: the rock at the top of a column (over a cave, a roof over the water) is gone through, not taken
// for the ground, and water under it leaves the column without land. Pure over a block lookup, for the
// tests; the bot's version keeps the old scan's limits (300 ms, rings 3 apart).
// 20b (docs/phases/20b.md), z20b-s2 at 106.6 and 107.1 min: on its own one-layer bridge over the Nether's lava sea the model asked
// mc.nearestLand twice and was told "{x:751,y:21,z:855}, distance 1": the sea's floor under ten blocks of lava (lava is open to
// the scan, as air), and its goTo there found no way. Lava ends a column as water does (no land under it), and a block with lava
// right under it (a crust, a bridge over the lava) is no ground. landScanKnobs.lava off: as before.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { holdsWater } from "./breathing";
import { working } from "./lag";

export interface LandCell {
  boundingBox: string;
  name: string;
  getProperties?: () => Record<string, unknown>;
}
type Lookup = (p: Vec3) => LandCell | null;

/** The scan's reach in each column: from this far over the bot down to this far under it. */
const OVER = 20;
const UNDER = 40;
/** Every column this near (across, each way) is looked at; the rings 3 apart from there on. */
const NEAR = 4;
/** At most this long a call (the event loop waits meanwhile). */
const SCAN_MS = 300;

const water = (b: LandCell): boolean => holdsWater(b as never);
/** 20b: lava ends a column (no land under it), and a block with lava right under it is no ground. */
export const landScanKnobs = { lava: true };
const lava = (b: LandCell | null): boolean => b?.name === "lava";

/**
 * The ground of the column at (x, z): the y of a solid block with an open, dry cell over it that the
 * scan reached through open cells from `fromY` down; the rock the scan starts in is gone through. Null
 * when the column's first open cell holds water (a lake, a flooded cave), or nothing is loaded there.
 */
export function columnGround(blockAt: Lookup, x: number, z: number, fromY: number, toY: number): number | null {
  // 7i: the open cells right over the block reached: two make room for a body (z1q-s5, 7.5 to 8.7 min: "land 1
  // block up" was a table's or a step's top under the dirt, one cell of room, and every goTo to it failed).
  let open = 0;
  for (let y = fromY; y >= toY; y--) {
    const b = blockAt(new Vec3(x, y, z));
    if (!b) return null;
    if (water(b)) {
      // Water under open air, or under the rock the scan came down through: no land in this column.
      return null;
    }
    // 20b: lava under open air (a lava sea's top) ends the column as water does.
    if (landScanKnobs.lava && lava(b)) return null;
    if (b.boundingBox === "empty") {
      open++;
      continue;
    }
    // A solid block: the ground when room for a body is over it, else rock over whatever is below. 20b: not one with lava
    // right under it (a crust, a bridge over the lava).
    if (open >= 2 && !(landScanKnobs.lava && lava(blockAt(new Vec3(x, y - 1, z))))) return y;
    open = 0;
  }
  return null;
}

/**
 * The nearest dry land from `at`, as mc.nearestLand: from the water, land it climbs out onto first (a top
 * at most a block over the water's surface, 6i), a higher shore only when there is none of that. Rings 3
 * apart past the columns within NEAR, a column every 3 along them, until `deadline`.
 */
export function landFrom(blockAt: Lookup, at: Vec3Like, maxDistance: number, deadline = Date.now() + SCAN_MS): { position: Vec3Like; distance: number } | null {
  const p = new Vec3(Math.floor(at.x), Math.floor(at.y), Math.floor(at.z));
  let top: number | null = null;
  const here = blockAt(p);
  if (here && water(here)) {
    top = p.y;
    for (let k = 0; k < UNDER; k++) {
      const over = blockAt(new Vec3(p.x, top + 1, p.z));
      if (!over || !water(over)) break;
      top++;
    }
  }
  let high: { position: Vec3Like; distance: number } | null = null;
  const look = (x: number, z: number, best: { position: Vec3Like; distance: number } | null): { position: Vec3Like; distance: number } | null => {
    const y = columnGround(blockAt, x, z, p.y + OVER, p.y - UNDER);
    if (y === null) return best;
    const d = Math.hypot(x + 0.5 - at.x, z + 0.5 - at.z);
    const found = { position: { x, y: y + 1, z }, distance: Math.round(d) };
    if (top !== null && y > top + 1) {
      if (!high || d < high.distance) high = found;
      return best;
    }
    return !best || d < best.distance ? found : best;
  };
  // Every column within NEAR first: a stair or a passage out of a flooded cave is one wide, and the rings
  // (a column every 3) pass it by (A's stair was 1 off).
  let best: { position: Vec3Like; distance: number } | null = null;
  for (let dx = -NEAR; dx <= NEAR; dx++) for (let dz = -NEAR; dz <= NEAR; dz++) if (dx !== 0 || dz !== 0) best = look(p.x + dx, p.z + dz, best);
  if (best) return best;
  for (let r = NEAR + 1; r <= maxDistance && Date.now() < deadline; r += 3) {
    const steps = Math.max(8, Math.ceil((2 * Math.PI * r) / 3));
    let ring: { position: Vec3Like; distance: number } | null = null;
    for (let k = 0; k < steps; k++) {
      const a = (2 * Math.PI * k) / steps;
      ring = look(Math.floor(p.x + Math.cos(a) * r), Math.floor(p.z + Math.sin(a) * r), ring);
    }
    if (ring) return ring;
  }
  return high;
}

/** mc.nearestLand: the bot's own version of landFrom. */
export function nearestLandOf(bot: Bot, maxDistance = 160): { position: Vec3Like; distance: number } | null {
  return working("nearestLand", () => landFrom((p) => bot.blockAt(p) as LandCell | null, bot.entity.position, maxDistance));
}

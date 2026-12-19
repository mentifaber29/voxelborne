// The gravel of the way to the stronghold: the pure half (round endbow2, docs/phases/endbow2.md; the acting half is
// legGravel.ts). The owner's word of 2026-12-14 (translated): "when he also has fewer than 8 flint and gravel
// together, he should simply pick up the remaining gravel on the way to the stronghold, so 8 gravel at most, with which he
// could then in theory make 32 arrows."
//
// endbow1's table: of the 13 runs that came to the End with a bow, 9 were short of flint for the feathers they carried, and
// the flint is made of gravel at the End's portal (endBow.ts). So, behind legGravelKnobs (off: the line 4879e996):
// - on (LEG_GRAVEL=off: no gravel taken on the way): in a run for the dragon (bowLock.ts isEndRun), in the overworld, from the
//   stronghold's place reckoned (bowLock.ts strongholdOnFor, 20g2's mark) until the stronghold is entered, read as: while the
//   bot is not below ground (gatherFood.ts undergroundAt: the descent and the stronghold's halls are below; the surface is
//   the way). While flint and gravel carried are fewer than 8 together (GRAVEL_TOGETHER), the body takes gravel it sees near
//   the way until they are 8. A block mined gives the gravel or, 1 time in 10, a flint: each counts 1.
// - No bow condition: the owner asked for none here (his second word left this decision as it was), and the
//   gravel costs seconds where the flint's making costs minutes; with no bow at the portal no flint is made of it
//   (endBow.ts gravelFlintPlan).
// - No search and no long detour: gravel in sight within GRAVEL_SIGHT (12) of the eyes. The number is the leg's wood's
//   (legLogs.ts LOG_SIGHT, 20f): the detour the same walk already makes for a tree, a walk of seconds there and back; the
//   chicken watcher's 30 and 16 are a hunt's ranges, for prey that walks off, and wider than "simply pick up" asks.
// - On safe ground (gravelCellRefusal): at the height of the feet's floor to the head (no climb, no dig down), not the floor
//   the bot stands on, the top of its column (nothing falls on the dig), resting on a whole block, itself or through the
//   falling blocks under it (a bank some blocks deep; GRAVEL_COLUMN: no floating gravel, the owner's rule of 2026-12-07, and
//   no column a dig lets fall into a cave), and no lava, fire, water or the like
//   round it or under it (endBow.ts LOSES_A_DROP: the drop is not lost, and the bot does not dig at a lava's lip or a bank).
// - room (LEG_GRAVEL_ROOM=off: the room as before): nothing throws that gravel away again. The junk rule keeps 16 gravel
//   (junk.ts SPOIL_KEEP) and so never took it; the room did (gravel is spoil to the body's own throw, roomChoice.ts
//   leastNeeded, and the model may name it). So in the End run from the stronghold on, the gravel carried is kept by the room
//   while it is no more than the junk rule's 16 (gravelKeptByRoom): the model's word for it is refused with GRAVEL_KEPT_WHY
//   (model-facing), and the body's own throw looks past it.
import { FALLING_BLOCK } from "./floatingFloor";

const knob = (name: string): boolean => (process.env[name] ?? "on").trim().toLowerCase() !== "off";

export const legGravelKnobs = {
  /** The gravel of the way taken (off: none). */
  on: knob("LEG_GRAVEL"),
  /** That gravel kept by the room (off: the room's throws as before). */
  room: knob("LEG_GRAVEL_ROOM")
};

/** Flint and gravel together the way gathers to: 8 flint make 32 arrows, the gate's number (the owner's word). */
export const GRAVEL_TOGETHER = 8;
/** Gravel this near the eyes, in sight, is taken: the leg's wood's sight (legLogs.ts LOG_SIGHT). */
export const GRAVEL_SIGHT = 12;
/** Gravel from this far under the feet's cell (the floor) to this far over it (the head). */
export const GRAVEL_BELOW = 1;
export const GRAVEL_ABOVE = 1;
/** How deep a column of falling blocks under a gravel block is followed to the whole block it rests on. */
export const GRAVEL_COLUMN = 6;
/** The gravel the room keeps is at most the junk rule's (junk.ts SPOIL_KEEP.gravel). */
export const GRAVEL_ROOM_KEPT = 16;
/** The room's words for the gravel it keeps (throwOrder's kept: model-facing). */
export const GRAVEL_KEPT_WHY = "the gravel for the End's arrows' flint: kept from the stronghold on";

/** Gravel blocks still to take: 8 less the flint and the gravel carried (pure). */
export function gravelShort(carried: Readonly<Record<string, number>>): number {
  return Math.max(0, GRAVEL_TOGETHER - (carried.flint ?? 0) - (carried.gravel ?? 0));
}

/**
 * Why no gravel is taken on the way now (pure), or null while it is wanted: the knob, the End run, the overworld, the
 * stronghold's place reckoned, not below ground, fewer than 8 flint and gravel together. No bow is asked for.
 */
export function legGravelOff(s: { on: boolean; endRun: boolean; dimension: string; strongholdOn: boolean; underground: boolean; carried: Readonly<Record<string, number>> }): string | null {
  if (!s.on) return "off";
  if (!s.endRun) return "no End run";
  if (s.dimension !== "overworld") return `in ${s.dimension}`;
  if (!s.strongholdOn) return "the stronghold's place not reckoned yet";
  if (gravelShort(s.carried) === 0) return `${(s.carried.flint ?? 0) + (s.carried.gravel ?? 0)} flint and gravel carried, the way's ${GRAVEL_TOGETHER}`;
  if (s.underground) return "below ground";
  return null;
}

/** Whether the room keeps the gravel carried now (pure): the knob, the End run from the stronghold on, 1 to 16 carried. */
export function gravelKeptByRoom(s: { room: boolean; endRun: boolean; strongholdOn: boolean; gravel: number }): boolean {
  return s.room && s.endRun && s.strongholdOn && s.gravel > 0 && s.gravel <= GRAVEL_ROOM_KEPT;
}

/** What a drop beside it is lost to, and what the bot does not dig beside (endBow.ts LOSES_A_DROP). */
const NOT_BESIDE = new Set(["lava", "fire", "soul_fire", "water", "bubble_column", "end_portal", "nether_portal", "cactus", "magma_block"]);
/** What may stand over a gravel block that is taken: nothing that falls on the dig or holds the drop. */
const OPEN_OVER = /^(air|cave_air|short_grass|tall_grass|fern|large_fern|dead_bush|snow|dandelion|poppy|leaf_litter|bush|firefly_bush|short_dry_grass|tall_dry_grass)$/;

/**
 * Why a gravel block is not taken on the way (pure), or null. `nameAt`: the block's name at a cell, undefined where the chunk
 * is not known; `whole`: whether the block there is a full, solid one (its box "block"); `feetY`: the y of the bot's feet's cell.
 */
export function gravelCellRefusal(
  nameAt: (x: number, y: number, z: number) => string | undefined,
  whole: (x: number, y: number, z: number) => boolean,
  cell: { x: number; y: number; z: number },
  feet: { x: number; y: number; z: number }
): string | null {
  const feetY = Math.floor(feet.y);
  if (cell.y < feetY - GRAVEL_BELOW || cell.y > feetY + GRAVEL_ABOVE) return "not at the feet's height";
  // The floor the body stands on (its box is 0.6 wide: any cell within a block of its middle) stays.
  if (cell.y < feetY && Math.abs(cell.x + 0.5 - feet.x) < 1.3 && Math.abs(cell.z + 0.5 - feet.z) < 1.3) return "the floor the bot stands on";
  const over = nameAt(cell.x, cell.y + 1, cell.z);
  if (over === undefined) return "unknown over it";
  if (!OPEN_OVER.test(over)) return `${over} over it`;
  // What the block rests on: a whole block, or a column of falling blocks (a gravel bank is some blocks deep) that itself
  // rests on one within GRAVEL_COLUMN cells. A dig updates the block under it: a column with nothing under it would fall,
  // the drop with it.
  let restY = cell.y - 1;
  let under = nameAt(cell.x, restY, cell.z);
  for (let n = 0; under !== undefined && FALLING_BLOCK.test(under); n++) {
    if (n >= GRAVEL_COLUMN) return `${under} under it deeper than ${GRAVEL_COLUMN} blocks: what it rests on is not known`;
    restY -= 1;
    under = nameAt(cell.x, restY, cell.z);
  }
  if (under === undefined) return "unknown under it";
  if (!whole(cell.x, restY, cell.z)) return restY === cell.y - 1 ? `${under} under it: no whole block` : `${under} under the falling blocks under it: the column floats`;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      for (const dy of [1, 0, -1]) {
        if (dx === 0 && dz === 0 && dy === 0) continue;
        const name = nameAt(cell.x + dx, cell.y + dy, cell.z + dz);
        if (name && NOT_BESIDE.has(name)) return `${name} beside it`;
      }
    }
  }
  return null;
}

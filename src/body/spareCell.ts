// Round 26c (z26c, snap-94a8e02d, 116.9 min, "speared by Zombified Piglin" in the Nether at (228, 60, -108); docs/phases/26c.md).
// mc.blazeCage had all seven rods at the fortress's blaze spawner (260, 63, -108) and left the cage through its wall. A blaze's shot
// sent take_cover back into the cage's east half beside the spawner; a blaze spawned at hand there, and at health 12 the break-off
// walled in at (261, 63, -110): "plan: 0 to place, 2 held, cannot close; east a zombified_piglin in it, south a blaze in it". The
// walls' fight at hand struck the blaze with the sword (nm1 re-aimed it past the piglin), then the walls took the east cell: 8n's
// two hits with the block in the hand (netherrack, the held slot at 116.514 min) at the calm zombified piglin standing in it.
// nm1 spares a mob only as another hit's bystander, never the hit's own target, and the walls' cell clear (mobAt) asks no kind:
// the piglin was hurt by the bot, its group turned on the bot within the second ("a dangerous group near: 3 zombified_piglin"
// cut the walls before a block went in), the flight ran 34 blocks with them within 0.2 on the way, and four blows later the bot
// was dead with the rods.
//
// The rule (the owner's nm1: no hit makes a peaceful mob aggressive): a mob in a cell of the walls that is of a kind to spare
// (nm1's toSpare) and calm by the body's read (not "hostile": no blow of it and no hurt of it by the bot within 30 s, a piglin only
// with gold worn) is not struck out of the cell, with the block or the sword. The cell is held while it stands there; the walls go
// up on the other cells and the wait fills it once the mob has walked out (7d's fillFreed), as for a mob out of reach. An angry one
// is a foe and is struck out as before (8n, 22e).
//
// spareCellKnobs.walls (SPARE_CELL=off: the line 94a8e02d, every mob in a cell struck out). Measured on the run's place:
// spareCell26c.itest.ts.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { toSpare } from "./neutralSwing";
import { describeEntity } from "./observe";

function knobsFromEnv(): { walls: boolean } {
  const v = (process.env.SPARE_CELL ?? "").trim().toLowerCase();
  return { walls: !(v === "off" || v === "line") };
}

/** 26c: a calm mob to spare in a cell of the walls left there (off: the line 94a8e02d). */
export const spareCellKnobs = knobsFromEnv();

/** 26c, the pure half: whether the walls leave a mob in their cell alone (no hit to clear the cell). */
export function leftInCell(m: { on: boolean; spare: boolean; hostile: boolean }): boolean {
  return m.on && m.spare && !m.hostile;
}

/** 26c: a mob in a cell of the walls that the walls' hits leave alone: of a kind to spare (nm1) and not hostile by the body's read. */
export function spareInCell(bot: Bot, e: Entity): boolean {
  if (!spareCellKnobs.walls) return false;
  return leftInCell({ on: true, spare: toSpare(bot, e), hostile: describeEntity(bot, e).kind === "hostile" });
}

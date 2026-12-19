// 16u (z16b-s2, 225.4 min, "slain by Zombified Piglin" by a warped forest of the Nether, the line ad423e5a; docs/phases/16u.md).
// The enderman watcher's boat trap (endermen.ts setTrap) lay in a forest with six calm zombified piglins about; the fight over, its
// fetch (fetchBoat, boatDrop.ts breakAndPickUp) broke the boat with the diamond sword, at full charge, on the ground. The game's
// sweep goes from such a hit on any target, a boat too (a full-charge sword hit on the ground, not sprinting, hurts
// every living thing whose box meets the target's widened by 1 across and 0.25 up and down, within 3 of the player): its 1 hurt
// the zombified piglin standing by the boat, and it called its kind round it onto the bot (the body read all six "hostile" in the
// next observation, none had struck; the run's look still down at the boat's drop 1.6 off). The group's flight followed, 53 blocks
// down to a ledge over the lava sea with four of them at its heels, the walls there among them, dead 28 s after the break.
// 5j's rule (shield.ts strike: beside a mob to spare, the sword's hit is made off the ground, where vanilla sweeps nothing) held
// for every fight's hit, not for the boat's break (breakBoat: bot.attack(boat)). Now the boat's break keeps it too: a sword's hit
// on a boat with a mob to spare in the sweep's reach is made from a jump; the boat breaks all the same (a hit of the diamond
// sword is 70 of its 40, a critical is no part of it). No jump to be had (a ceiling at the head): no hit, the boat stays where it
// is (the watcher fetches a boat left later, when it is safe: endermen.ts boatToFetch). Nothing to spare in reach, or no sword
// (the fist, a pickaxe, an axe: no sweep), as before.
// `boatSweepKnobs.offGround` off: the line's (every hit at the boat from where the bot stands).
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { sleep, type ActionContext } from "./context";
import { letGoOfJump, strike, sweepWouldHit } from "./shield";

export const boatSweepKnobs = { offGround: true };

/** A hit off the ground is waited for this long at most (a jump is up in 2 or 3 ticks). */
export const OFF_GROUND_MS = 700;

/**
 * 16u (pure on the bot's entities): the mob to spare that a hit with `weapon` on `boat` made now would sweep (shield.ts
 * sweepWouldHit: the target's box widened by 1 across and 0.25 up and down, within 3 of the bot); null for no sword (only a
 * sword sweeps), nothing to spare in reach, or the knob off.
 */
export function boatSweepSpares(bot: Bot, boat: Entity, weapon: string | null | undefined): Entity | null {
  if (!boatSweepKnobs.offGround || !weapon || !weapon.endsWith("_sword")) return null;
  return sweepWouldHit(bot, boat);
}

/**
 * 16u: one hit at `target` off the ground, as 5j's fights make theirs beside a mob to spare (shield.ts strike: a jump on the
 * ground, the hit once the bot is up; the mob gone from the reach meanwhile, at once). True when the hit was made, false when
 * none within OFF_GROUND_MS (no jump to be had); the jump let go either way.
 */
export async function hitOffGround(ctx: ActionContext, target: Entity): Promise<boolean> {
  const { bot } = ctx;
  const until = Date.now() + OFF_GROUND_MS;
  try {
    while (Date.now() < until && bot.entities[target.id]) {
      if (strike(bot, target)) return true;
      await sleep(ctx, 50);
    }
    return false;
  } finally {
    letGoOfJump(bot);
  }
}

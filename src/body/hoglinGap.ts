// Round hog1 (docs/phases/hog1.md): tobycm5's run 55 (vb-tobycm5-55-toby, 2026-12-14, the code a555372c, vanilla perception),
// pinned from 174.7 min to its end at 180.0 (its three hours), 0 of 12 pearls, 9 blaze rods.
//
// The pearl hunt's search for a warped forest had put up its look-out pillar, five netherrack on a shelf at y 45: the bot on its
// top at (-917.7, 51, 735.6), one block wide, the shelf 5 under it to the west and the lava sea 20 under it to the east. A hoglin
// came along the cliff to the west onto a ledge at the pillar top's level, three blocks of air between the two: off_the_rim cut
// the hunt (its push 6 across over a deadly edge: so it is, from a pillar's top), found no stand within 3 and no way back (the
// pillar), and braced. The hoglin walked to its ledge's end and stood there, its middle 3.1 off the bot's, for the 5.4 minutes
// that were left: it never struck (a hoglin strikes within 1.83 a side, rimFence.ts HOGLIN_REACH; no hurt in the trace) and it
// had no floor to come nearer on. The defend reflex took it (within its 3.5) 27 times: no stand within 2 clear of the push, no
// fence (a pillar's top has no block beside it to click), and the shield up toward it with the sword in reach of it (the eyes
// 2.4 from its box) and held by 13d's rule (rimFence.ts holdForTheBlow: at a deadly edge the sword only in the window after the
// hoglin's blow, never by the quiet rule), for a blow that could not come: "it still lives after 0 hits", each time. A defend
// ended at its own 20 s or was stopped for the next program at the body's 20 s (body.ts SETTLE_LIMIT_MS); gap1's hand-over read
// the hoglin near and began the next at the next tick, 53 to 135 ms into the program. So the model's 12 programs there (the hunt
// again, mc.attack, mc.goTo east, mc.pillar, the shield out of the off hand, mc.place of a block between them) each got a tenth
// of a second of the body, and it gave up.
//
// A player on a pillar's top with a hoglin that stands across a gap and cannot get at them strikes it from there: it is 6k's
// rule already (shield.ts QUIET_SWING_MS: one that has not swung for 1.5 s in reach, "one that cannot reach the bot: the sword
// then too"), which 13d's hold took away at a deadly edge for a hoglin whose blows come (every 2.2 s; the quiet rule's swing
// lowered the shield a tenth of a second before the next). So the hold stands back where the hoglin has no blow to wait for:
// it is out of its reach of the bot where it stands, and there is no floor it could stand on within that reach (standForIt:
// none but the block under the bot's own feet, at the three levels its blow reaches from). Then 6k's quiet rule strikes, the
// shield up between the strokes as ever. Everything else of the rim's rules is as it was: the stand, the fence, the step back
// in, the pair's wait, off_the_rim; a hoglin with floor to come on (z11r-s2's rim one wide, where it stands on the bot's own
// floor) is waited for as before; mc.attack's refusal at a deadly edge (attackRim.ts, the owner's word of 19d) is not touched.
// HOG1=off: the line (13d's hold whatever the hoglin can do), for the server test's measure.
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";

type BlockLookup = (p: Vec3) => { name: string; boundingBox: string } | null;

/** hog1: the switch (the server test's arm). On: no hold of the sword for a hoglin with no blow to come; off (HOG1=off): the line. */
export const hoglinGapKnobs = { strike: (process.env.HOG1 ?? "on").trim().toLowerCase() !== "off" };

/** hog1: half a hoglin's (a zoglin's) box across (1.3965 wide): it stands on a block while its box is over it, its middle this far past the block's edge. */
export const HOGLIN_HALF = 1.3965 / 2;

/** hog1: a cell a mob swims in counts as a way to come (the look does not judge water). */
const SWIM = new Set(["water", "bubble_column"]);

/**
 * hog1 (pure): a floor a hoglin could strike a body at `feet` from: a block (or water) whose top its feet would be on within its
 * blow's height of the body's feet (the levels one under, at and one over them; rimFence.ts inHoglinReach's 2), the cell over it
 * no block, and near enough that its middle, up to HOGLIN_HALF past the floor's edge, comes within `reach` of the body's on x and
 * on z. Not the block under the body's own feet: it gets there only over another such floor, or it is there (in its reach
 * already). The first found, "unknown" where a cell of the look is not loaded (then nothing is known), or null: no floor for it.
 */
export function standForIt(blockAt: BlockLookup, feet: Vec3Like, reach: number): { x: number; y: number; z: number } | "unknown" | null {
  const top = Math.floor(feet.y - 0.01);
  const own = { x: Math.floor(feet.x), z: Math.floor(feet.z) };
  const far = reach + HOGLIN_HALF;
  // A block [bx, bx + 1] carries its middle over [bx - HOGLIN_HALF, bx + 1 + HOGLIN_HALF]: within `reach` of feet.x from both sides.
  const x0 = Math.ceil(feet.x - far - 1 + 1e-9);
  const x1 = Math.floor(feet.x + far - 1e-9);
  const z0 = Math.ceil(feet.z - far - 1 + 1e-9);
  const z1 = Math.floor(feet.z + far - 1e-9);
  let found: { x: number; y: number; z: number } | null = null;
  for (let y = top - 1; y <= top + 1; y++) {
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const floor = blockAt(new Vec3(x, y, z));
        const over = blockAt(new Vec3(x, y + 1, z));
        if (!floor || !over) return "unknown";
        if (x === own.x && z === own.z && y <= top) continue;
        if (found) continue;
        if (SWIM.has(floor.name) || (floor.boundingBox === "block" && over.boundingBox !== "block")) found = { x, y, z };
      }
    }
  }
  return found;
}

/**
 * hog1 (pure): whether the hoglin at `mob` has no blow to wait for at a body whose feet are at `feet`: out of its reach where it
 * stands (`inReach`, rimFence.ts inHoglinReach) and no floor it could strike from (standForIt, all of the look loaded). With the
 * knob off: never.
 */
export function noBlowToCome(blockAt: BlockLookup, feet: Vec3Like, mob: Vec3Like, reach: number, inReach: (mob: Vec3Like, feet: Vec3Like) => boolean): boolean {
  if (!hoglinGapKnobs.strike) return false;
  if (inReach(mob, feet)) return false;
  return standForIt(blockAt, feet, reach) === null;
}

// Round 22e3 (docs/phases/22e3.md; 22e2's open question 6, taken by the owner's standing word): bunker's cell under a body across
// two cells. At z22e's nook (spawnerCave22e.itest.ts `nook`, 22e2's fix) the walls stood on 3 of 4 sides in 2 of 4 reps, three
// clicks refused "where the bot's own body is". This round's first job on the same drill (4 reps, the body's offset from the walls'
// cell logged every 50 ms) read it: bunker's walk to the middle of its cell (5l's, reflexes.ts bunkerNow; walked, not sneaked: the
// owner's 162 keeps it so for all walls) ran on past the middle, and its box stood over the cell's edge at the plan, 0.27 and
// 0.28 off (reps 2 and 4; 8v5's record saw the same slide of 0.2 past the middle). 8v5's step back after a knock answers only once
// the body has stood in its cell since the last step (`centred`), so a start that ended over the edge is not answered; each
// refused click counts among the cell's three tries, and in rep 2 all three went in the 1.5 s before the body came back (a lean's
// step), the west side left open. The change: where that walk leaves the box over the edge (off the middle by more than KNOCK_OFF,
// walls.ts), the step to the middle once more at a sneak, 20a4's (caveFlight.ts toNookMiddle), then the walls; a knock after it is
// 8v5's as before (the body centred at the first block). Walls whose walk ends within KNOCK_OFF are as they were (the owner's 162:
// no sneak in bunker for all walls). Measured on the drill's case `edgerun` (bunker begun on the run in up the step into that cell,
// as the flight came): the line 7 of 8 over the edge at the plan (0.21 to 0.25), each with the walls on 3 of 4 sides; the fix 8 of
// 8 walled in (7 sneaks, 0.21 to 0.25 off, then 0.04).
import { offCellMiddle } from "./caveFlight";
import { KNOCK_OFF } from "./walls";

/** 22e3's switch (the server tests' arms `e3line`/`e3fix`: spawnerCave22e.itest.ts, caveDigIn19c.itest.ts): on by default; BUNKER22E3=off, the line. */
export const bunkerMiddleKnobs = {
  on: (process.env.BUNKER22E3 ?? "on").trim().toLowerCase() !== "off"
};

/**
 * 22e3 (pure): whether bunker's start takes the sneak to the middle of its cell `feet` after its walk there: the knob on, landed,
 * and the bot at `p` off the middle by more than KNOCK_OFF (its box over the cell's edge, in the next cell: a click there is
 * refused as the bot's own body).
 */
export function bunkerSneakWanted(p: { x: number; z: number }, feet: { x: number; z: number }, landed: boolean): boolean {
  return bunkerMiddleKnobs.on && landed && offCellMiddle(p, feet) > KNOCK_OFF;
}

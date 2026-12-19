// Round wolf1b (docs/phases/wolf1.md, section 7), the owner's word of 2026-12-16 after wolf1 (translated): "with only one wolf the
// bot should fight it, at low health too. Only when there are several wolves should the low-health rule take hold, but against
// wolves it would be better to build up: wolves are rather fast, there would probably not be much time to wall in, and since
// wolves go through a gap of one block they would probably always get in to the agent; simply building up 2 blocks and fighting
// from above is probably better in that case. Against 2 wolves it could probably still fight. Test with different numbers,
// health and swords what is best, and what helps best against the flight."
//
// What a flight does against wolves (local-tobycm10 run 02): a wolf runs faster than the bot sprints; it caught up after each of
// five flights of 22 to 46 blocks and bit the bot down from 8 to 0 over three minutes. A wolf has 8 health: two full blows of any
// sword kill it. Its bite is 3 on easy, once a second at most. Its attack reaches sideways only and
// its leap at a target lifts it about a block: a top 2 over its floor is out of its reach (pillarUp.ts OVER_THEIR_FLOOR), and
// from there the sword reaches one at the pillar's foot (the eyes 3.62 over its floor, its box 0.85 high, 0.5 off the column).
//
// The answer at low health (reflexes.ts's low-health branch) where every mob about that can hurt the bot is an angry wolf
// (threats.ts, wolfAnger.ts): up to `fightUpTo` of them fought where the bot stands with a sword of any kind (loneFast.ts
// standAgainst), before 21b's walls or pillar and the flight; more of them, `more`: up a pillar 2 over their floor and fought
// from its top (pillarUp.ts pillarOutOfReach: the sword at their heads in reach, a meal while hurt), never the walls; but only
// while none of them is on the bot yet (`climbBeyond`, 2.75): with them at the bot the sword's fight. Where no
// pillar can go up, the sword's fight all the same; with no sword, the pillar alone. `on` false: the line (21b, the flight).
//
// Measured (wolf1.itest.ts, the case `matrix`: an open floor, run 02's kit, no armour, easy; docs/phases/wolf1.md section 8). The
// sword's kind made no difference (two blows kill a wolf with any of them). At health 6, wolves 4 off as the answer begins:
//   1 wolf:   fought 6 of 6 won (2.5 s, 2 bites in all); the pillar 6 of 6 (7 s, none); the line 4 won, 2 in its walls at 150 s.
//   2 wolves: fought 4 of 12 won, 8 dead; the pillar 3 of 6 won (each one begun 4 off, no bite; the 3 dead begun 2.5 to 3.3 off).
//   3 wolves: fought 0 of 6; the pillar 6 of 6, no bite; the line none won, 5 still fleeing at 150 s, 1 dead.
// At health 10 (two wolves or more: low at 12): 2 wolves fought 12 of 12 won (down to 3.5 on average), the pillar 6 of 6 (7.5);
// 3 wolves fought 3 of 6, the pillar 6 of 6. The line (flight) won 2 of 6 and 0 of 6 there. With two wolves at the bot already
// (2 off as the reflexes begin, health 6 and 10): the pillar 0 of 12 (bitten off the column as it climbed), fought 8 of 12, the
// line 2 of 12 (4 dead, 6 still fleeing). By the nearest wolf's distance as a climb began (each trial's first): at health 7 or
// less, under 2.75 off 0 of 9 alive after, 2.75 to 3.9 off 11 of 12, 4 and more 6 of 6; at 8 or more, under 2.75 9 of 14, from
// 2.75 9 of 9. 21b's own gate (beyond 4, healFirst.ts ON_THE_BOT) turned most answers into fights (the wolves come in fast):
// with it, 3 wolves 4 off at health 6 and 10 won 3 of 6 (the pillar from any distance 12 of 12).
import { pillarKnobs } from "./pillarUp";

/** wolf1b: the wolves' answer at low health; the line when `on` is false. `more`: the answer to more than `fightUpTo` of them. */
export const wolfPackKnobs = { on: true, fightUpTo: 1, more: "pillar" as "pillar" | "fight", climbBeyond: 2.75 };

/** What is about at low health, for wolfAnswer. */
export interface WolfRead {
  /** Angry wolves within reach of the bot soon (the stand's 10). */
  wolves: number;
  /** Other mobs that can hurt the bot within 10, or shooters seeing it within 16. */
  others: number;
  /** A sword of any kind carried. */
  sword: boolean;
  /** A pillar out of their reach can be begun now: none of them nearer than `climbBeyond`, the plan holds with nothing to dig. */
  pillarOk: boolean;
}

/** wolf1b (pure): the answer to wolves alone at low health, or null for the line's (the stands, the walls, the flight). */
export function wolfAnswer(r: WolfRead, k = wolfPackKnobs): "fight" | "pillar" | null {
  if (!k.on || r.wolves === 0 || r.others > 0) return null;
  const fight = r.wolves <= k.fightUpTo || k.more === "fight";
  if (fight && r.sword) return "fight";
  if (r.pillarOk && pillarKnobs.wolf) return "pillar";
  return r.sword ? "fight" : null;
}

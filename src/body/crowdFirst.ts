// Round chk3 (docs/phases/chk3.md): the crowd's break-off before the guard.
//
// 5l's break-off (reflexes.ts: health 16 or less, 6 or more lost within 5 s, two or more shooters known in sight, the walls
// where they can go up) walls the bot in among blazes, and the walls hold every blaze's fireballs off where the shield holds
// one side's. The guard against a burst or a shot coming (shield.ts) stood before it in the tick, and a guard holds the body
// up to 8 s without asking it again. blazeCrowd.itest's "burning at low health among blazes (5l)", the owner's word of
// 2026-12-10 after it failed on main (translated): "that he no longer walls himself in or eats in fights must not happen
// either, if it worked before, and it has to be fixed". The case, read tick by tick (burnCrowdChk3.itest, the process's
// thread held 150 of each 250 ms as a loaded machine holds it): at the reflexes' start no blaze is known yet (the bot faces
// away from all three; they become known by their sounds, heard, then turned to and seen); a burst due or a fireball of the
// one blaze known started the guard 1.2 to 2.5 s in, the second blaze became known while the guard held, and when the guard
// ended 4 s later the health was back over 16 and the loss within 5 s under 6: no break-off at all (main 4 of 26 reps, the
// line before the owner's merge 1 of 20; the same race on both, no change of main in it).
//
// overGuard: a guard does not begin while the break-off holds at the same tick (the break-off's branch below takes it), and
// a guard under way is cut when the break-off comes to hold (its walls at the next tick). Only where the break-off holds
// by its own rule: one shooter known, or none, or no walls to put up, and the guard is as before. Measured in that drill: the
// knob off 1 of 16 reps without a break-off (main and the line before it together 5 of 46), on 0 of 48, its first reaction the
// break-off in 47 of them (0.4 to 1.7 s in) and in the one other a guard cut for it after 0.37 s.
export const crowdFirstKnobs = { overGuard: true };

/** Whether the guard gives way to the crowd's break-off that holds at this tick (`breakOff`: reflexes.ts crowdBreakOffNow). */
export function guardGivesWay(breakOff: boolean): boolean {
  return crowdFirstKnobs.overGuard && breakOff;
}

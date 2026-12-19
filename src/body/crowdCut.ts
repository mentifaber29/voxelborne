// Round old3 (docs/phases/old3.md): night.itest's 7z day case (three zombies by day, a stone sword, no armour: 7z's crowd at hand
// is run from) red on main 1fd351c3 and on 7f651a3b: the defend fought them one at a time, 20 to 10 and the low-health flight,
// and the crowd's flight never came. The probe (the danger read every 250 ms beside the reflexes): the three came within 3 of the
// bot (7z's crowd, plainCrowd.ts) again and again during the defend, and 5r's group cut ("a dangerous group near", reflexes.ts)
// cut the defend for it; then the reflexes' quiet half second after a cut (react's finally) let the blows' knockback put one of
// the three beyond 3 again, and the next tick read no crowd and started the defend anew (the cut at 4.9 s, the defend again at
// 5.6 s; five crowd reads in 12 s, no flight). A first try of this round read the crowd in the next tick as 10m3 reads it after its
// own cut (CROWD_AT_HAND + CUT_CROWD_KNOCK): 2 of 3 against the line's 1 of 3, its miss a next tick with the zombies 1.2, 4.5 and
// 1.0 off (the middle one knocked 1.5 beyond the wide 4 by the defend's last blow). The cuts of 13z, 16k and 20e give the next
// tick at once (choreCutNow); 5r's group cut had not.
//
// `next` (CROWDCUT_OLD3=off for the line): where 5r's group cut is for a crowd at hand (the read's `crowd`, not a wave), the next
// tick comes at once (choreCutNow) and, within CROWD_CUT_CARRY_MS of the cut, the tick's group flight runs on the cut's read where
// its own read finds no flight: the cut was made to run from them at once (5r, the owner's direction), and a read that the
// knockback of the cut fight's own last blow changed is not a reason to fight on. Every other read of the group as before.
//
// `wide` (CROWDCUT_OLD3_WIDE=off for the line): the measure of `next` (b4: the fix 2 of 3 against the line's 1 of 3) found a second
// way the case fails, on both arms: the three never within 3 at once while the defend fights them (line rep 2: 3.0, 1.3 and 3.3 off;
// 3.2, 2.0 and 1.6; the defend's blows knock the one it strikes about a block back, and the next one comes in), 20 to 10 in the 12 s,
// as before 7z. 5r's cut read while the running reaction is the defend counts the crowd at hand with 10m3's knockback block
// (hurtStanding.ts cutCrowdAt: CROWD_AT_HAND + CUT_CROWD_KNOCK), as 10m3 reads it after its own cut, for the same reason: the one the
// defend's blow has just put beyond 3 is of the crowd that holds the bot. Only there: the tick's own group read is unchanged.

/** old3: the carry of 5r's crowd cut into the next tick's group flight; off: the line's (the quiet half second, the tick's own read). */
export const crowdCutKnobs = {
  next: (process.env.CROWDCUT_OLD3 ?? "on").trim().toLowerCase() !== "off",
  wide: (process.env.CROWDCUT_OLD3_WIDE ?? "on").trim().toLowerCase() !== "off",
};

/** old3: how long after 5r's crowd cut the tick's group flight may run on the cut's read (a tick and the cut reaction's end). */
export const CROWD_CUT_CARRY_MS = 1000;

/** old3 (pure): whether 5r's cut for a crowd at hand (`crowd`: the cut's read had one, `wave`: a wave's) is carried into the next tick. */
export function crowdCutCarried(read: { crowd?: number; wave?: number }, on = crowdCutKnobs.next): boolean {
  return on && read.crowd !== undefined && read.wave === undefined;
}

/** old3 (pure): whether a crowd cut at `cutAt` (null: none) is still carried at `now`. */
export function crowdCutCarries(cutAt: number | null, now: number, on = crowdCutKnobs.next): boolean {
  return on && cutAt !== null && now - cutAt >= 0 && now - cutAt <= CROWD_CUT_CARRY_MS;
}

/**
 * old3 (pure): the group read the tick's flight goes by: its own where that flees, else the crowd cut's read while it is carried
 * (`cut` the cut's read, `cutAt` its time), else its own.
 */
export function flightRead<T extends { flee: boolean }>(own: T, cut: T | null, cutAt: number | null, now: number, on = crowdCutKnobs.next): T {
  if (own.flee || !cut || !cut.flee) return own;
  return crowdCutCarries(cutAt, now, on) ? cut : own;
}

/** old3 (pure): whether 5r's cut reads the crowd at hand with 10m3's knockback block: while the running reaction is the defend. */
export function crowdCutWide(running: string | undefined, on = crowdCutKnobs.wide): boolean {
  return on && running === "defend";
}

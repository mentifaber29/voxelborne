// Round old3b (docs/phases/old3b.md; old3's open point 1, bruteFlight14g.itest.ts on 14g's recorded bastion floor of z13o-s4):
// the flight from a piglin brute (reflexes.ts, ALWAYS_FLEE: the owner's 5j, "flee first", its axe lames the shield) is the
// plain flight with a limit of 10 s. Since 22e (fleeAway.ts, the owner's word of 2026-12-07: never toward or through them) the
// brute 4.5 off on that floor leaves no way on ("every way on leads toward them"), and 22e2 ends the plain flight as the group's
// ends there (reflexes.ts noWayEnd): the walls where the bot stands and the hold in them while the mob stands round them (up to
// WALL_HOLD_MS). The walls go up in about 4 s under the brute's blows and then hold it off (out of its sight, no blow), but
// the flight's 10 s limit cut the hold at 10.3 s with the brute 1.7 to 1.9 off, and the next tick began the brute's flight
// again from inside the closed walls (its plan a pocket of 1 cell): its legs stood, jumped and towered in the cell, the bot came
// into the brute's sight over its own walls and took 3 to 4 blows more (old3's jobs F1 and F2: the drill's fix reps alive 1 of 8).
// The group's flight holds the same walls to the hold's own end (its limit 90 s, and reflexes.ts atLimit while the hold
// lasts), and no group flight begins inside walls round the bot (sealedAround).
//
// So, for the brute's flight only (HELD_WALL_KINDS; the evidence is the brute's, and an iron golem reaches over two blocks):
// - `hold`: its no-way end's walls going up or held (reflexes.ts wallsUp) are not cut by the flight's limit; the limit waits
//   for the hold's end as the group's does (limitHoldMs), and the next program waits for it too (holdingWalls).
// - `stay`: its flight does not begin with the bot inside walls round it (sealedAround); the bot stays in them.
// The first measure of the two (old3b's jobs G1 to G3, 16 reps with them): every rep whose walls closed with their roof (5 blocks,
// 1.9 s) lived; the deaths were the walls' race with the brute in the first 2 s (reflexes.ts bunker), so two more, for the
// brute's walls only, the owner's rules as they stand (walls fast and without gaps, 8n; walls with a roof, 18k):
// - `first`: the walls' sides toward a brute first, as toward the shooters (bunker's order; pure: sideMobs). On that floor the
//   brute comes up the step to the west, and the west head cell went in last (east 2, north, west): the brute stood in it by
//   1.3 s (G3 rep 4: walls on 3 sides, the brute fought in its cell, 9 blows, dead at 9.8 s; G2 rep 4 through it into the
//   bot's own cell, dead).
// - `roof`: the roof over the head put again in the hold, the bot on its feet under it (reflexes.ts noWayEnd; pure: roofAgain).
//   Bunker's click at the roof was refused as "where the bot's own body is", the bot lifted by a blow's knockback (G2 rep 6):
//   four walls round it and the roof open, the brute one step up beside them struck over the head wall, 7 blows, dead at 8.8 s.
// Measured (logs of old3b's jobs G1 to G5): the line (old3b off) alive 4 of 10, `hold,stay` 12 of 16, all four 6 of 6; with the
// roof taken away once the walls stood (as the refused click leaves it): the roof part on alive 3 of 3 (put again at 0.3 s), off 0
// of 3 (8 blows over the head wall each).
// And one after them (job F2, the drill's own test on the fix: fix rep 2 dead): the walls held 23 s, clean_up dug them back, and
// zone1's leave_bastion walked on out of the zone while the brute came again from 11.5 to 0.8 (a reaction that runs, as a
// flight: nothing cut it), two blows, the second over the floor's edge, 38 blocks down into lava, dead. zone1 begins no leave
// with a mob at hand (LEAVE_AT_HAND) and says "a brute within 6 is run from first"; so too once it walks:
// - `leave`: leave_bastion is not begun with a brute within LEAVE_BRUTE_WITHIN and gives way to one that comes within it
//   (bastion.ts leaveBastion's `cut`; pure: leaveCut), the brute's flight next at the tick (5j), or the walls round the bot kept
//   (`stay`); the walk out again once the brute is beyond 6, with no quiet of zone1's after such a cut (the brute's rule holds the
//   walk while it is near). The same walk in G3 rep 1 (stopped at low health 7.2, then lowest 3.3) and G4 rep 3 (cut standing,
//   2 blows). The first form (job L1: the cut alone, zone1's 30 s quiet after it) began walks with the brute at 3.1 to 3.4 in
//   walls round the bot, cut them at once, and the quiet held the bot in its walls while the brute was 10 off (fix rep 1).
// - the stair (walls.ts partialWallKnobs, its own knob PARTIALWALL_OLD3B): a stair in a wall's cell is dug out and filled in the
//   hold (pure: stairAgain), with no brute within STAIR_CLEAR of it: its open upper quarter let the brute's look and blow in.
// - `keep`: the walls round the bot kept while a brute is within KEEP_BRUTE_WITHIN (16, by the walks of the probes): no
//   clean_up digs them back and no leave_bastion walks out of them (reflexes.ts; pure: keepWalls). Job L3 (80 s a rep, every other
//   part on): 3 deaths of 12, every one the same way: the hold ended with the brute 6.5 to 9 off, clean_up began with it 10.1 to
//   11.1 off (tidy's rule keeps only 10 from a mob not among its DANGEROUS) and was stopped at 10 with one block of the walls dug,
//   leave_bastion began through the gap with the brute 6.2 to 7.8 off and gave way at 5.2 to 5.5 (`leave`), and the flight from
//   the opened walls stood with the brute in the gap: 7 to 8 blows, dead at 32.5 to 41.3 s. G4's fix rep 3: the walk out of whole
//   walls toward the brute, cut standing, 2 blows. Measured: every arm without `keep` (L3, L4b, L5) 20 of 24 alive, the four deaths
//   that way; with it 12 of 12 (L4b with 24: the bot held in its walls for all of 80 s in 5 reps of 6; L5 with 16).
// Nothing else of the brute's rules changes: the flight first (5j), its sight weighed (14g), the bastion left (14e, zone1); 14c's
// pillar was not merged (the owner's word after its measure, 2026-11-29) and is not brought back. `BRUTEWALLS_OLD3B=off` for the
// line (all off), or a list of the parts on (`hold,stay`: the first measure's fix).

import { partialWallKnobs } from "./walls";
export type BruteWallsKnobs = { hold: boolean; stay: boolean; first: boolean; roof: boolean; leave: boolean; keep: boolean };

export const bruteWallsKnobs: BruteWallsKnobs = knobsOf(process.env.BRUTEWALLS_OLD3B);

export function knobsOf(value: string | undefined): BruteWallsKnobs {
  const v = (value ?? "on").trim().toLowerCase();
  if (v === "on" || v === "") return { hold: true, stay: true, first: true, roof: true, leave: true, keep: true };
  const on = new Set(v.split(",").map((part) => part.trim()));
  return { hold: on.has("hold"), stay: on.has("stay"), first: on.has("first"), roof: on.has("roof"), leave: on.has("leave"), keep: on.has("keep") };
}

/** old3b: the kinds whose plain flight holds its no-way end's walls and does not begin inside walls round the bot. */
export const HELD_WALL_KINDS: ReadonlySet<string> = new Set(["piglin_brute"]);

/** old3b: while the walls are still going up at the flight's limit, the limit looked at again after this. */
export const WALLS_GOING_UP_MS = 1000;

/** old3b (pure): whether the plain flight from a mob of `kind` holds its no-way end's walls past its limit. */
export function heldWallsFlight(kind: string, knob = bruteWallsKnobs.hold): boolean {
  return knob && HELD_WALL_KINDS.has(kind);
}

/**
 * old3b (pure): at the plain flight's limit, how much longer it runs: none unless it holds its walls (`held`) and they are going
 * up or held (`wallsUp`); the hold's time left and `endMs` (the window's shut and the words, as the group flight's
 * WALL_HOLD_END_MS) while the hold lasts, else WALLS_GOING_UP_MS (the walls still going up).
 */
export function limitHoldMs(o: { held: boolean; wallsUp: boolean; holdLeftMs: number; endMs: number }): number {
  if (!o.held || !o.wallsUp) return 0;
  return o.holdLeftMs > 0 ? o.holdLeftMs + o.endMs : WALLS_GOING_UP_MS;
}

/** old3b (pure): whether the plain flight from a mob of `kind` is not begun, the bot inside walls round it (`walledRound`). */
export function stayInWalls(kind: string, walledRound: boolean, knob = bruteWallsKnobs.stay): boolean {
  return knob && walledRound && HELD_WALL_KINDS.has(kind);
}

/** old3b (pure): of the mobs about, those the walls' sides are turned toward first (bunker's order, as its shooters): the brutes. */
export function sideMobs<T extends { name: string }>(mobs: readonly T[], knob = bruteWallsKnobs.first): T[] {
  return knob ? mobs.filter((e) => HELD_WALL_KINDS.has(e.name)) : [];
}

/** old3b: the roof put again in the hold at most this often, at most ROOF_AGAIN_TRIES times. */
export const ROOF_AGAIN_MS = 1000;
export const ROOF_AGAIN_TRIES = 3;

/**
 * old3b (pure): whether the hold puts the roof over the head again now: the knob, a brute among the flight's mobs, the roof's cell
 * one to fill (walls.ts roofOf), the bot on its feet with its head under that cell (`headTop`, the box's top; the click is
 * refused while the body reaches into it), its tries and their pace.
 */
export function roofAgain(o: { brute: boolean; fill: boolean; onGround: boolean; headTop: number; roofY: number; tries: number; sinceLastMs: number }, knob = bruteWallsKnobs.roof): boolean {
  return knob && o.brute && o.fill && o.onGround && o.headTop <= o.roofY && o.tries < ROOF_AGAIN_TRIES && o.sinceLastMs >= ROOF_AGAIN_MS;
}

/** old3b: a brute this near cuts the walk out of a bastion's zone (reflexes.ts CREEPER_RANGE: the brute's flight's own reach). */
export const LEAVE_BRUTE_WITHIN = 6;

/**
 * old3b (pure): why the walk out of a bastion's zone is not begun or gives way now (a brute within LEAVE_BRUTE_WITHIN of the known
 * mobs), or null.
 */
export function leaveCut(known: ReadonlyArray<{ name: string; distance: number }>, knob = bruteWallsKnobs.leave): string | null {
  if (!knob) return null;
  const brute = known.find((e) => HELD_WALL_KINDS.has(e.name) && e.distance <= LEAVE_BRUTE_WITHIN);
  return brute ? `a ${brute.name} ${brute.distance} blocks away: its flight first` : null;
}

/** old3b (walls.ts partialWallKnobs): a stair in a wall's cell is replaced in the hold only with no brute this near its middle. */
export const STAIR_CLEAR = 4;
/** old3b: the stair's replacement tried at most this often in one hold, this far apart. */
export const STAIR_AGAIN_TRIES = 3;
export const STAIR_AGAIN_MS = 1000;

/**
 * old3b (pure): the stair in a wall's cell dug out and filled now, in the no-way end's hold: a brute among the flight's mobs, none
 * within STAIR_CLEAR of the stair (`clearOf`: the nearest's distance; it would come in through the open cell), the bot on its
 * feet, at most STAIR_AGAIN_TRIES tries STAIR_AGAIN_MS apart. `knob`: walls.ts partialWallKnobs.dig.
 */
export function stairAgain(o: { brute: boolean; clearOf: number; onGround: boolean; tries: number; sinceLastMs: number }, knob = partialWallKnobs.dig): boolean {
  return knob && o.brute && o.onGround && o.clearOf > STAIR_CLEAR && o.tries < STAIR_AGAIN_TRIES && o.sinceLastMs >= STAIR_AGAIN_MS;
}

/**
 * old3b: the walls round the bot are kept while a brute is this near. Of the walks out of a bastion's zone and the cleanups of
 * old3b's probes and drills (jobs L1 to L4, G3, G4, F2, F5), those begun with the brute 12.5 or nearer met it again within 12 s
 * in 32 of 43 walks and 17 of 38 cleanups, those begun with it 14.7 or more off in none (17 walks, 5 cleanups). 24 (tidy.ts
 * SAFE_CLEAR_OF, the first measure, job L4b) held the bot in its walls for all of 80 s in 5 reps of 6, the brute about within 24.
 */
export const KEEP_BRUTE_WITHIN = 16;

/**
 * old3b (pure): why the walls round the bot are kept now (no clean_up digs them, no walk out of a bastion's zone leaves them), or
 * null: the bot in walls round it (`inWalls`: sealedAround) and a brute within KEEP_BRUTE_WITHIN (`brute`: the nearest's
 * name and distance, or null).
 */
export function keepWalls(o: { inWalls: boolean; brute: { name: string; distance: number } | null }, knob = bruteWallsKnobs.keep): string | null {
  if (!knob || !o.inWalls || !o.brute || o.brute.distance > KEEP_BRUTE_WITHIN) return null;
  return `the walls kept: a ${o.brute.name} ${o.brute.distance} blocks away`;
}

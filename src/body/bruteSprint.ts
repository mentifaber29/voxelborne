// Round 14g: the flight from a piglin brute (z13o-s4 at 81.5 min and z13p-s6 at 108.9 min, 2026-11-29, the line df303ec1,
// "slain by Piglin Brute" on bastions' floors; 14c's record). The coordinator's question: the flight walked where it could
// sprint ("sprinting it would miss its landing; walked", nav.ts keepStepsOnTheirLanding). Measured on both places (the line,
// bruteFlight14g.itest.ts, 8 reps, 33 flights, 4122 ticks): the sprint key is down in 94 % of a flight's ticks, the step guard
// held it back in about 1 % of them (54 times), so a sprint there is not what the flight lacks. Its way is: 3.7 to 4.1 blocks
// a second along its path (a quarter to a third of its ticks in the air on the bastion's steps, a tenth standing), the
// brute's 5.3 kept up, and a leg's way to its refuge turned back past the brute (z13p's first flight: 25 west, then 8 back
// east by it, the gap 8.1 to 2.8). And a brute loses the bot out of its sight (the game's brute: its target is the nearest
// attackable player within 12 that it sees): the flights that ended out of its sight ended with it 7 to 15 off, those in it
// 1.5 to 9 (4.6 on the mean).
//
// So the open flight from a brute weighs the brute's sight as 9e's flight weighs a witch's (witchWays.ts pickWitchRefuge,
// reflexes.ts fleeToRefuge): the refuge out of its sight where there is one, never one past it, no way there that comes
// nearer it than the bot stands now, of those out of its 12 first. Nothing else of the flight changes (the trail's way back,
// the legs' time, the step guard, lavaGuard: a refuge is a dry cell the bot can walk to, as ever).
// Measured line against fix on both places (12 reps each, docs/phases/14g.md): alive 6 of 12 against 9 of 12, the brute's
// blows 88 against 40; the first flight ended out of its sight in 0 of 12 against 12 of 12, 3.6 against 9.6 off on the mean.
import type { EntityInfo } from "./observe";

export const bruteSprintKnobs: { on: boolean } = { on: true };

/** The server test's arm: the fix (true) or the line (false). */
export function setFlightArm(fix: boolean): void {
  bruteSprintKnobs.on = fix;
}

/** 14g: the brutes among a flight's threats whose sight its refuge is weighed by (the knob on), their feet. */
export function brutesWeighed(near: ReadonlyArray<EntityInfo>): Array<{ x: number; y: number; z: number }> {
  if (!bruteSprintKnobs.on) return [];
  return near.filter((e) => e.name === "piglin_brute").map((e) => ({ x: e.position.x, y: e.position.y, z: e.position.z }));
}

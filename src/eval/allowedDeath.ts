// Round 19h4 (docs/phases/19h4.md), the owner's word of 2026-12-05 (on 19h3's question 2: "Should z1 keep
// running after an allowed death in the End?" yes).
//
// z1 ends at its first death (Scenario.stopOnDeath, the owner's rule of 2026-11-22: what went wrong is looked at, the body
// hardened and a new run started). A death the owner allows (19h2, 2026-12-04: in the End with a pillar open and none of the
// means against the crystals, crystalBook.ts deathAllowed; the state 19h3's voidAllowedIn reads, src/body/voidDeath.ts) no
// longer ends it: the run goes on from the respawn in the overworld, as `npm run agent` does (the same brain: its death
// watch, the held give-up after a death, the fresh start), the stages and the budget counting on, the success unchanged.
// Every other death ends it as before.
//
// The runner reads the death as it comes (voidDeath.ts watchAllowedDeath: the End, the open pillars, the means a moment
// before), writes it into the trace's death record (allowed: true and why), and counts only the other deaths for
// stopOnDeath. The statistics keep an allowed death apart from the deaths of a run (src/stats/record.ts allowedDeaths).
import type { AllowedDeath } from "../body/voidDeath";

/** 19h4's switch. Off: no death is read as allowed, the trace's death record as before, and every death ends a stopOnDeath run (the line). */
export const allowedDeathKnobs = { on: true };

/** 19h4: the runner's read of a death as it comes (the body's, voidDeath.ts watchAllowedDeath): none with the knob off. */
export function allowedAtDeath(read: () => AllowedDeath | null): AllowedDeath | null {
  return allowedDeathKnobs.on ? read() : null;
}

/** 19h4: the trace's death record (pure): where, and for a death the owner allows `allowed: true` and why. */
export function deathRecordOf(at: { x: number; y: number; z: number }, allowed: AllowedDeath | null): Record<string, unknown> {
  return { x: Math.round(at.x), y: Math.round(at.y), z: Math.round(at.z), ...(allowed ? { allowed: true, why: allowed.why } : {}) };
}

/** 19h4: the deaths of a run that count for stopOnDeath (pure): all but the ones the owner allows. */
export function endingDeaths(result: { deaths: number; allowedDeaths?: number }): number {
  return result.deaths - (result.allowedDeaths ?? 0);
}

/** 19h4: whether the run ends now for a death (pure): a scenario that ends at a death, and a death that is not allowed. */
export function diedOut(stopOnDeath: boolean | undefined, result: { deaths: number; allowedDeaths?: number }): boolean {
  return stopOnDeath === true && endingDeaths(result) > 0;
}

// Round 17a, the death of z17b-s2 (2026-12-02, 8.2 min, "shot by Pillager", the line f6d87da5; docs/phases/17a.md). No
// armour, a stone sword, no shield. Out of a pillager outpost's zone (outpost.ts) by leave_outpost, two of its pillagers
// followed the bot out: the defend reflex killed the first; at the second, 1.8 off as it began, the chase never closed in
// (the pillager stood 2.3 to 4.5 off a block lower, four bolts in 9 s, 20 to 8.5), stopped at 6; take_cover went 5 out of
// its sight, and the rest after it ate standing while the pillager walked back into sight and shot twice: dead.
//
// The owner's word (2026-12-02, translated): "Against pillagers and parched, with armour and a shield, he should do just as
// against skeletons: block, sprint in, kill. A pillager without a shield [the bot's] that is near, outside an outpost, he may
// kill as well, but then he must really sprint at it into melee and kill it, not just stand at an edge where he does not
// reach it. From two pillagers, without armour and shield, he simply flees out of their sight."
//
// So, each behind a switch of pillagerKnobs (off: the line's rules):
// - `cycle`: with armour and a shield, pillagers in 8v's cycle with the skeleton kinds (shooterFight.ts: the shield up until
//   the shot has struck, then a sprint at it and the sword until it is dead). The bot inside an outpost's zone has leave_outpost
//   first, as before (the tick's order). The parched is in that list already (its own round is 17c's); nothing of it changes
//   here. Measured and dropped (docs/phases/17a.md): the cycle kept off pillagers in a zone (by the bot's place, then by the
//   pillager's): at the zone's edge it stood in their bolts instead (killed 2 of 3 at 22 to 29 s, 2 to 5 bolts, against 6 of 6
//   at 6 to 15 s, 0 to 2, without).
// - `close`: no shield, one pillager near outside an outpost's zone: the defend reflex's fight at it closes in at a sprint to
//   the sword's reach and strikes (closeIn), not the chase that stops 2 off; one it cannot get to on foot is not stood at.
// - `pair`: no armour and no shield, two or more pillagers in sight within their shots' reach, outside an outpost's zone (in
//   one, leave_outpost as before): the flight out of their sight (13w's bare flight), not a fight.
// - `rest`: no shield, the rest after cover from a pillager not in its sight within its shots' reach (13w's rule for a bare
//   bot, reflexes.ts bareShooterKnobs.rest): the reaction ends and the next one moves on.
import { SKELETON_KINDS } from "./shooterFight";

export const pillagerKnobs = { cycle: true, close: true, pair: true, rest: true };

/** The cycle's kinds with the pillager (`cycle`); made at the first call (shooterFight.ts and this module import each other's). */
let withPillagers: ReadonlySet<string> | null = null;

/** The armour as the care reads it (caution.ts armourOf). */
export type Armour = "full" | "part" | "none";

/** Whether pillagers are fought by 8v's cycle (pure): armour worn and a shield carried (the owner's "with armour and a shield"). */
export function pillagersInCycle(s: { armour: Armour; shield: boolean }, knobs: typeof pillagerKnobs = pillagerKnobs): boolean {
  return knobs.cycle && s.shield && s.armour !== "none";
}


/** The kinds 8v's cycle takes now (pure): the skeleton kinds, with the pillager when pillagersInCycle. */
export function cycleKinds(s: { armour: Armour; shield: boolean }, knobs: typeof pillagerKnobs = pillagerKnobs): ReadonlySet<string> {
  if (!pillagersInCycle(s, knobs)) return SKELETON_KINDS;
  return (withPillagers ??= new Set([...SKELETON_KINDS, "pillager"]));
}

/**
 * `close` (pure): the defend reflex's fight at a pillager with no shield carried (with one the shield fight has it) is the chase
 * that closes in (combat.ts attack's closeIn), and one it cannot get to on foot is not stood at: out of its sight then.
 */
export function closeInWanted(s: { name: string; shield: boolean }, knobs: typeof pillagerKnobs = pillagerKnobs): boolean {
  return knobs.close && s.name === "pillager" && !s.shield;
}

/** `pair`: pillagers that see the bot this near count (a crossbow's reach: the shooter rules' 16, readDanger's DANGER_SHOOTERS_NEAR). */
export const PAIR_WITHIN = 16;
/** `pair`: from this many. */
export const PAIR_FROM = 2;

/**
 * `pair` (pure): the flight out of their sight from PAIR_FROM or more pillagers that see the bot within PAIR_WITHIN, the bot with
 * no armour and no shield, outside an outpost's zone (in one leave_outpost has it: out of the zone, not after them). Its words,
 * or null.
 */
export function pairFlight(s: { pillagers: number; nearest: number; armour: Armour; shield: boolean; inOutpost: boolean }, knobs: typeof pillagerKnobs = pillagerKnobs): string | null {
  if (!knobs.pair || s.shield || s.armour !== "none" || s.inOutpost || s.pillagers < PAIR_FROM) return null;
  return `${s.pillagers} pillagers see the bot (the nearest ${Math.round(s.nearest * 10) / 10} off), no armour and no shield: away out of their sight, no fight`;
}

/** `rest` (pure): the rest after cover from `shooter` ends while a walking shooter sees the bot: a pillager, no shield carried. */
export function noRestInPillagerSight(s: { shooter: string; shield: boolean }, knobs: typeof pillagerKnobs = pillagerKnobs): boolean {
  return knobs.rest && s.shooter === "pillager" && !s.shield;
}

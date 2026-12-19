// Round 10p, the death of z10j-s1 (2026-11-25, the line 2b3fbce, server 1, 64.0 min, "burned to a crisp while fighting
// Blaze", docs/phases/10p.md): a golden helmet, an iron chestplate, leggings and boots (15 points), a shield and an iron
// sword, food fine. Twice in two minutes on a fortress's way the defend reflex began at a wither skeleton and was cut
// within a quarter second for the group's flight: two wither skeletons, the need 2 once the first blow's wither was on
// (5r's readDanger: health less 4 while withering, under 14). The second flight's first leg was a jump up across a trench
// one wide beside the one that struck; its blows (the shield down: the flight's rule) knocked the bot back into the trench
// ("away from the group: 0.4 in 1.5 s, wither_skeleton 1.4 off"), 4 blows in 3 s (20 to 8.5), the wither renewed with each,
// then a blaze's fireball and its fire on the way out: dead.
//
// Measured on the death's place (witherPair10p.itest.ts, the fixture 10p-z10j-corridor, docs/phases/10p.md): the flight
// from the pair, in full gear, at the run's moment, cost far more than the fight by the shield rule (the shield up until
// the blow lands on it, then the sword): the two follow a flight, every blow they land renews the wither, and the flight
// stands where its walk stops short. So, for the owner to confirm (his word on the spiders and the zombies: a well geared
// bot fights two spiders, up to five zombies): a bot in the full kit (plainCrowd.ts fullKit: 15 armour points or more, an
// iron sword or better, a shield) fights up to two wither skeletons as one at a time (the defend reflex, the shield rule),
// nothing else in the group (no shooter in sight, no other mob that strikes), no third wither skeleton within the read's 16.
// The low-health flight (fleeAt) is as ever. Three or more, a blaze in sight, less gear: the group's flight as before.
//
// Beside it, on the flight itself (stallShield): a flight's leg cut for standing still with a wither skeleton at hand (7s's
// StallWatch) meets it by the shield rule before the next leg (the shield up facing it until its blow lands on the shield,
// then one strike; WITHER_STALL_SHIELD_MS at most): standing anyway, the shield costs the flight nothing, and a blow on the
// shield is no hurt, no wither and no knockback (the attacker is pushed back instead).

import { KIT_ARMOUR, fullKit } from "./plainCrowd";

// Round 15f2 (docs/phases/15f2.md), the owner's word of 2026-12-01 (as the coordinator relayed it, translated):
// "Against the wither skeletons, can't he sprint at one and beat it quickly, and then concentrate on the other? Or simply sprint
// a few blocks at one, block, and right after strike until it is dead, and then take on the other?" After round 15f (z15e-s5, a
// pair on a fortress walkway; z15g-s9, a pair on a crimson slope): the line's pair fight is the defend reflex at whichever comes
// within 3.5, cut at fleeAt's 12 and handed to fight_close, ended at each kill and begun again; the other one meanwhile comes round
// to the back. The focus tactic, built of what exists (the shield fight, 9s's walk by the keys, 8m's push reading):
//  1. the one to fight: in the sword's reach first, else the nearer, not one the other stands between (focusTargetOf);
//  2. out of reach and at most FOCUS_SPRINT_MOST off, along a straight way clear of drops that hurt, of lava and of every edge a push
//     away from them reaches within 2 (edge.ts sprintWayClear): a sprint at it, the shield down (vanilla: no sprint with an item in
//     use), until it is in reach;
//  3. the shield fight at it (up until its blow, the sword after), to its death: the defend's low-health cut (fleeAt) held off
//     until that first kill while the pair's read holds;
//  4. then, above fleeAt, the other within FOCUS_NEAR the same way within the reaction; at or under it the reaction ends and the
//     tick's own low-health rules answer (fight_close at hand, 12x's lone stand, 5f's climb, the flight).

/** 15f2's switch (the server test's arm): the owner's focus tactic against the pair of wither skeletons. */
export const pairFocusKnobs = { focus: true };
/** 15f2: a sprint at the one to fight from this far at most ("a few blocks"). */
export const FOCUS_SPRINT_MOST = 6;
/** 15f2: the sprint ends this short of the one fought (the sword's reach is about 3 from the eyes) or in reach, or after FOCUS_SPRINT_MS. */
export const FOCUS_STOP_SHORT = 1.5;
export const FOCUS_SPRINT_MS = 1500;
/** 15f2: the other one is taken on after the first's death within this distance (the pair's read keeps to 16; nearer ones come). */
export const FOCUS_NEAR = 8;
/** 15f2: no sprint along an edge a push away from them reaches within this (8m's 2, creeper.ts BLAST_EDGE_KEEP). */
export const FOCUS_EDGE_KEEP = 2;

/** 15f2: the group read (readDanger's: its flight and members) is the pair's fight: no flight, every member a wither skeleton. Pure. */
export function pairReadOf(read: { flee: boolean; members: ReadonlyArray<{ name: string }> }): boolean {
  return !read.flee && read.members.length > 0 && read.members.every((m) => WITHER_PAIR_KINDS.has(m.name));
}

type XZ = { x: number; z: number };

/**
 * 15f2 (pure): the one of `mobs` (the pair, alive and known) to fight first: one in the sword's reach (the nearest of those); else the
 * nearest that no other of them stands between (within 1 of the straight way from `feet` to it and nearer); else the nearest.
 */
export function focusTargetOf<T extends { x: number; z: number; distance: number; inReach: boolean }>(feet: XZ, mobs: readonly T[]): T | null {
  if (mobs.length === 0) return null;
  const byDistance = [...mobs].sort((a, b) => a.distance - b.distance);
  const reached = byDistance.find((m) => m.inReach);
  if (reached) return reached;
  const between = (m: T, o: T): boolean => {
    const dx = m.x - feet.x;
    const dz = m.z - feet.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) return false;
    const t = ((o.x - feet.x) * dx + (o.z - feet.z) * dz) / (len * len);
    if (t <= 0 || t >= 1) return false;
    const px = feet.x + dx * t - o.x;
    const pz = feet.z + dz * t - o.z;
    return Math.hypot(px, pz) < 1;
  };
  return byDistance.find((m) => !byDistance.some((o) => o !== m && between(m, o))) ?? byDistance[0];
}

/** 15f2 (pure): the points of a straight way from `feet` toward `to`, every half block, ending `short` before it (none when nearer). */
export function sprintPoints(feet: XZ, to: XZ, short = FOCUS_STOP_SHORT): XZ[] {
  const dx = to.x - feet.x;
  const dz = to.z - feet.z;
  const len = Math.hypot(dx, dz);
  const points: XZ[] = [];
  for (let d = 0.5; d <= len - short + 1e-9; d += 0.5) points.push({ x: feet.x + (dx / len) * d, z: feet.z + (dz / len) * d });
  return points;
}

/**
 * 15f2 (pure): whether a shield fight at one of `name`'s kind goes by the focus tactic: the knob on, a wither skeleton, the pair's
 * kit (`kit`: witherPairKit, the kit the pair is fought in, 10p and 12x) and the pair's read (`pairRead`: pairReadOf). Without the kit
 * the line's (the drill on z15g-s9's slope, a golden sword: the focus held fights the line leaves, 3 deaths in 8 against 1).
 */
export function focusApplies(name: string, kit: boolean, pairRead: boolean): boolean {
  return pairFocusKnobs.focus && WITHER_PAIR_KINDS.has(name) && kit && pairRead;
}

/** 15f2 (pure): whether the focus sprints at the one to fight: the knob on, out of the sword's reach, at most FOCUS_SPRINT_MOST off, a way. */
export function focusSprints(distance: number, inReach: boolean, wayClear: boolean): boolean {
  return pairFocusKnobs.focus && !inReach && distance <= FOCUS_SPRINT_MOST && wayClear;
}

/** The kinds the pair's fight is for. */
export const WITHER_PAIR_KINDS: ReadonlySet<string> = new Set(["wither_skeleton"]);
/** Up to this many of them (within the group read's reach) are fought in the full kit. */
export const WITHER_PAIR_MOST = 2;
/** The stall's meeting by the shield rule: at most this long before the next leg (a block and a strike: its swing comes each second). */
export const WITHER_STALL_SHIELD_MS = 1600;

/**
 * The round's switches (the server test's arms): the pair fought in the full kit; the shield at a stall with one at hand.
 * 12x (z11t-s4): `stoneSword`, the pair fought with a stone sword in the full kit's armour and shield too (a wither
 * skeleton's 20 health takes 4 full hits of a stone sword's 5 as of an iron one's 6; on the death's bridge the stone fight
 * did as the iron one: docs/phases/12x.md section 5). On: the owner's word (2026-11-28, "Yes, with stone too").
 * 12x: `loneStand`, the lone wither skeleton stood against at low health in the full kit (loneWitherStands), on: the owner's
 * word (2026-11-28, "Leave it on").
 */
export const witherPairKnobs = { fight: true, stallShield: true, stoneSword: true, loneStand: true, wornStand: true };

/**
 * 13u (z13a-s1, the knob `wornStand`): in the lone stand's kit read a worn-out piece (caution.ts wornOut: under 15 % left) still
 * counts while it has this many uses left (caution.ts standGearOf). There, after the group's flight, a lone wither skeleton at
 * health 12.4 in the full kit: the golden helmet at 11 of 77 (14 %) read as none, 13 points, no stand; the flight from it was
 * struck four times with the shield down, dead (12x's lone flights 8 of 8 dead, the stands 0 of 13). A wither skeleton's blow
 * takes one use of each piece; 12x's stands took none but one in the shield's raise.
 */
export const WORN_STAND_USES = 5;

/** The swords of the pair's kit with `stoneSword` on: stone or better. */
const PAIR_STONE_SWORDS: ReadonlySet<string> = new Set(["stone_sword", "copper_sword", "iron_sword", "diamond_sword", "netherite_sword"]);

/** The pair's kit (pure): plainCrowd.ts fullKit; with `stoneSword` on, the same armour and shield with a stone sword or better. */
export function witherPairKit(gear: { weapon: string | null; armour: number; shield: boolean }): boolean {
  if (fullKit(gear)) return true;
  return witherPairKnobs.stoneSword && gear.weapon !== null && PAIR_STONE_SWORDS.has(gear.weapon) && gear.armour >= KIT_ARMOUR && gear.shield;
}

/**
 * Whether the full kit fights this group instead of running (pure): `members` the group read's (readDanger: the mobs that
 * strike within 10 that can reach the bot, the plain ones with them, the shooters in sight within 16), `withersNear` the
 * wither skeletons in the read's whole list (within 16), `shooters` the shooters in sight. Every member a wither skeleton,
 * at most WITHER_PAIR_MOST of them near, no shooter, the full kit.
 */
export function witherPairFights(members: readonly string[], withersNear: number, shooters: number, fullKit: boolean): boolean {
  return witherPairKnobs.fight && fullKit && shooters === 0 && members.length > 0 && members.every((n) => WITHER_PAIR_KINDS.has(n)) && withersNear <= WITHER_PAIR_MOST;
}

/** The wither skeleton at hand a stalled leg meets by the shield rule (pure): the nearest of those at hand, with a shield in the off hand; else null. */
export function stallShieldAt<T extends { name: string; distance: number }>(atHand: readonly T[], shieldOn: boolean): T | null {
  if (!witherPairKnobs.stallShield || !shieldOn) return null;
  return [...atHand].filter((e) => WITHER_PAIR_KINDS.has(e.name)).sort((a, b) => a.distance - b.distance)[0] ?? null;
}

/**
 * 12x (z11t-s4's place, the knob `loneStand`): at low health in the full kit, a lone wither skeleton where the line runs on
 * foot (beyond the 3 the line fights at, and no climb out of its reach to be had: within 4, no blocks, a shooter seeing, or
 * no room above) is stood against by the shield rule (loneFast.ts standAgainst, 7l's: the shield up facing it as it comes,
 * no chase, then the shield fight) instead. On the fortress bridge the third wither skeleton after the pair's fight followed
 * every such flight and struck the back with the shield down, the wither renewed (12x's drill: 2 of 5 deaths with the iron
 * sword, all so; the lone cases 6 of 6 dead fleeing, 0 of 6 standing). 5f's and 5j's notes say the same of the corridors.
 * Pure: `nearest` the nearest that can hurt (the low-health read's), `lone` nothing else that can hurt within 10 and no
 * shooter in sight within 16 (loneFast.ts loneFastStriker's rule), `fullKit` plainCrowd.ts's, `climb` a climb to be had.
 */
export function loneWitherStands(nearest: { name: string; distance: number } | undefined, lone: boolean, fullKit: boolean, climb: boolean): boolean {
  return witherPairKnobs.loneStand && !!nearest && WITHER_PAIR_KINDS.has(nearest.name) && lone && fullKit && !climb;
}

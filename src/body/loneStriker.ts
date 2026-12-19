// Round 11g, the death of z10v-s8 (2026-11-26, the line b46b0e1, server 8, 143.6 min, "burned to a crisp while fighting
// Blaze", docs/phases/11g.md): a golden helmet, iron chestplate, leggings and boots, a shield, a stone sword. On a Nether
// fortress's bridge the defend reflex fought one wither skeleton by the shield rule; 3.7 s in, alight from a blaze's
// fireball, the need fell to 2 (5r's readDanger: health less 4 while alight), and one wither skeleton with two blazes in
// sight 13 and 15 off weighed 2 (the blazes 0.5 each): the defend was cut for the group's flight. The flight ran 40 blocks
// west along the open bridge in the blazes' sight, alight all the way, the shield down (a flight's rule), the wither skeleton
// following; two fireballs in the back from blazes 29 and 37 off lit it again: dead.
//
// A flight takes the bot away from what walks; it does not take it out of a blaze's reach (a blaze shoots at what it sees
// within 48 and follows), and it drops the shield. Measured on the death's place (blazeFlee11g.itest.ts, the fixture
// 11g-z10v-bridge): the defend kills the lone wither skeleton in 4 to 5 s with a stone sword; the flight from it ran to the
// bridge's dead end, the skeleton following 3 to 12 behind, alight all the way, and died there. So the far blazes no longer
// make a group of one wither skeleton: beside one alone (nothing else that strikes, no plain mob, no walking shooter, no
// crowd), with a shield carried, a blaze in sight farther than LONE_BLAZE_NEAR weighs nothing in the group read; the defend
// fights the skeleton by the shield rule and the blaze is the guard's (the shield toward its shots, shield.ts), as when no
// mob strikes. A blaze within it still weighs (5x measured the flight from a wither skeleton with two blazes 8 to 9 off and
// 3 up, the flight the better there); two that strike, another kind that strikes (narrow: the death's kind only), an axe, a
// ghast, a skeleton: as before. The low-health flight (fleeAt) is as ever.
//
// Round 16t, the death of z16d-s5 (2026-12-02, the line ad423e5a, server 5, 139.9 min, "burned to a crisp while fighting
// Blaze", docs/phases/16t.md): the full kit (a golden helmet, iron chestplate, leggings and boots, a shield, an iron sword),
// health 20, 8 blaze rods, leaving its fortress by the spawner. One wither skeleton came within 3.2, two blazes in sight 7.4
// and 7.5 off; the defend at the skeleton took its first blow (20 to 17.5, the wither on) and was cut: the need fell to 2
// (health less 4 withering), and the skeleton with the two blazes within LONE_BLAZE_NEAR weighed 2. The group's flight ran with
// the shield down, the skeleton following and striking four times from behind, the wither renewed by each blow; a blaze's
// blow and a fireball at the end: dead 18 s after the cut, the skeleton never struck. So in the full kit (plainCrowd.ts fullKit,
// the kit 12x fights a lone wither skeleton in) and above the defend's low-health cut (reflexes.ts fleeAt), a blaze in sight
// beyond the defend's reach weighs nothing beside the lone skeleton either: the defend fights it by the shield rule (its face to
// a fireball that comes, shield.ts), the blazes are the guard's. At or under the cut the read is 11g's (5x measured the flight
// from a wither skeleton with two blazes 8 to 9 off the better at health 12), a blaze at hand weighs as ever, and every group of
// two that strike, a third wither skeleton, another kind: as before.

/** A blaze in sight within this weighs in the group beside a lone mob that strikes (shield.ts BURST_RANGE: its burst is near enough to guard against at once). */
export const LONE_BLAZE_NEAR = 10;
/** The shooters left out beside a lone mob that strikes when far: the hovering kind that a flight does not get away from. */
export const LONE_FAR_KINDS: ReadonlySet<string> = new Set(["blaze"]);
/** The mob that strikes the rule is for: the fortress's, among its blazes. */
export const LONE_KINDS: ReadonlySet<string> = new Set(["wither_skeleton"]);

/** The round's switch (the server test's arm). */
export const loneStrikerKnobs = { on: true };

/** What the group read holds besides the shooters (readDanger's counts). */
export interface LoneGroup {
  /** Members of LONE_KINDS (a wither skeleton). */
  lone: number;
  /** The weight of the members that strike, all kinds (1 for one wither skeleton). */
  strikeWeight: number;
  /** Plain members (a zombie beside a wither skeleton weighs half). */
  plain: number;
  /** Walking shooters that lead the group because the bot is bare (6x). */
  walkers: number;
  /** A crowd at hand (7z), a wave (10m), silverfish (8o). */
  crowded: boolean;
  /** A shield carried. */
  shield: boolean;
}

/** Whether the group read is one wither skeleton alone, nothing else that strikes, a shield carried (pure): the far blazes then weigh nothing. */
export function loneStriker(g: LoneGroup): boolean {
  return loneStrikerKnobs.on && g.shield && g.lone === 1 && g.strikeWeight === 1 && g.plain === 0 && g.walkers === 0 && !g.crowded;
}

/** A shooter in sight that weighs nothing beside a lone mob that strikes (pure): a blaze farther than LONE_BLAZE_NEAR. */
export function farFromLone(e: { name: string; distance: number }): boolean {
  return LONE_FAR_KINDS.has(e.name) && e.distance > LONE_BLAZE_NEAR;
}

/** 16t: in the full kit above the low-health cut, a blaze in sight beyond this weighs nothing beside a lone wither skeleton (reflexes.ts DEFEND_RANGE: the defend's own reach; one nearer is at hand). */
export const KIT_BLAZE_AT_HAND = 3.5;

/** 16t's switch (the server test's arm: off is the line, 11g's read). */
export const loneKitKnobs = { on: true };

/**
 * 16t (z16d-s5): a shooter in sight that weighs nothing beside a lone mob that strikes when `kitFight` (the full kit, the health
 * above the defend's low-health cut: the caller's reading) (pure): a blaze beyond KIT_BLAZE_AT_HAND.
 */
export function farFromKitLone(e: { name: string; distance: number }, kitFight: boolean): boolean {
  return loneKitKnobs.on && kitFight && LONE_FAR_KINDS.has(e.name) && e.distance > KIT_BLAZE_AT_HAND;
}

// Round 20c (docs/phases/20c.md, z20f-s7, main 58b554ce, server 7, 195.6 min, "shot by Skeleton" under the Wither): the full kit
// (a golden helmet, iron chestplate, leggings and boots, a shield, an iron sword) on a fortress bridge, burned down to 11.6 by a far
// blaze (farBlaze.ts). A skeleton's arrow, the defend at it; a wither skeleton's blow on the way (15.3 to 12.8, the Wither on); the
// defend cut at 10 (fleeAt). The group read: one wither skeleton 2.1 off and one skeleton in sight 8.1 off, weight 1.5 of the need
// 1.5 (health less 4 withering): the group's flight, the shield down, the wither skeleton after it, two more blows, the Wither
// renewed, an arrow in the back: dead 13 s after the cut. 12x's lone stand reads a shooter in sight as no lone one, and the 5l
// climb rule allows no pillar while a shooter sees the bot: the flight was all that was left.
//
// The owner's word (2026-12-04, approved for this case): a lone wither skeleton by his rule, the pillar 4 high or the
// shield, not an open flight. So with `on`: beside one wither skeleton alone (loneStriker), in the lone stand's kit (12x/13u's,
// reflexes.ts witherKit) with a shield carried, ONE skeleton, near or far, weighs nothing in the group read (no group's flight:
// the shield fight at hand, 5r's), and is no other mob of the lone stand's read (loneFast.ts loneFastStriker: 12x's stand instead
// of the low-health flight). The pillar stays off while it sees the bot (5l). Two skeletons, another shooter kind, a second mob
// that strikes, less gear: as before. The death's kind only (narrow).
// `atHand`: the skeleton within KIT_BLAZE_AT_HAND too. Measured on the run's place with the run's slow healing
// (farBlaze20c.itest.ts, the wither cases): the skeleton walks in to 1.2 to 3.4 within 2.5 s in every rep; with `atHand` off
// (the round's first reading, 16t's distance) it weighed again there, the stand was cut for the same group's flight, the wither
// skeleton after it (one death in three, the lowest 1.1 to 7.6).

/** 20c's switch (the server test's arm: off is the line 58b554ce). */
export const loneSkeletonKnobs = { on: true, atHand: true };
/** The shooter kind 20c leaves out beside a lone wither skeleton: the death's. */
export const LONE_SKELETON_KINDS: ReadonlySet<string> = new Set(["skeleton"]);

/** 20c (pure): a member that weighs nothing beside a lone wither skeleton in the stand's kit (`kit`): a skeleton (`atHand` off: beyond KIT_BLAZE_AT_HAND). */
export function skeletonBesideLone(e: { name: string; distance: number }, kit: boolean): boolean {
  return loneSkeletonKnobs.on && kit && LONE_SKELETON_KINDS.has(e.name) && (loneSkeletonKnobs.atHand || e.distance > KIT_BLAZE_AT_HAND);
}

/**
 * 20c (pure): the hostiles (nearest first) for the lone stand's read without the one skeleton beside a lone wither skeleton: the
 * nearest a wither skeleton (LONE_KINDS), no other of its kind among them, exactly one skeletonBesideLone; else the list as it is.
 */
export function withoutSkeletonBesideLone<T extends { name: string; distance: number }>(hostiles: readonly T[], kit: boolean): readonly T[] {
  if (!loneSkeletonKnobs.on || !kit || hostiles.length === 0 || !LONE_KINDS.has(hostiles[0].name)) return hostiles;
  if (hostiles.slice(1).some((e) => LONE_KINDS.has(e.name))) return hostiles;
  const skeletons = hostiles.filter((e) => skeletonBesideLone(e, kit));
  return skeletons.length === 1 ? hostiles.filter((e) => e !== skeletons[0]) : hostiles;
}

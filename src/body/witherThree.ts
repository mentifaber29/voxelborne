// Round 14u (docs/phases/14u.md), the owner's word of 2026-11-30 on three wither skeletons: "Measure what works best
// against three wither skeletons, maybe even fight them with a shield, otherwise I would say, if possible build up 4 blocks
// and then fight them, and if that does not work just run away, or in a dead end just build himself into the wall, 2 blocks,
// so that the wither skeletons cannot get through."
//
// On the line, three wither skeletons in the full kit are the group's flight (5r's readDanger: 3 of the need 3 at health 14
// or more; 10p's and 12x's fight ends at two, witherPair.ts WITHER_PAIR_MOST), with 13u's dead end behind the bot (its far end,
// 14k's pillar there from 8 clear, else the walls), 14j's dead ends ahead passed over, 14o's reads without the shooters out of
// sight, and 14p's hold on a pillar already out of their reach. Each answer the owner names is an arm here, each built of what
// exists (no new skill), measured on seven death places (witherThree14u.itest.ts) before one was chosen:
//  - `stand`: the shield fight extended to three (readDanger: no flight from three wither skeletons alone in the full kit,
//    plainCrowd.ts fullKit, no shooter in sight; the defend reflex fights them one at a time by the shield rule, 10p's), its
//    kit read as 13u's lone stand reads it; `standEdge`: not where a drop or lava is beside the bot (deadEnd.ts badEndCell).
//  - `pillar`: in the group's flight, at its start and at each leg's end with none of them within 14k's DEAD_END_PILLAR_CLEAR,
//    up a pillar by the ring rule where the bot stands (pillarUp.ts pillarPlanOf: 4 high against wither skeletons, 14k; not
//    with a blaze in sight or near, its own rule), then 7h's hold on top (pillarOutOfReach: the sword at their heads, the
//    shield up between); where it does not go up, the flight goes on. Begun at once with one at hand (the first version) its
//    blows put the bot off the column into the lava on 13u's bridge.
//  - `walls`: at the dead end behind the bot (13u's read) the walls, not 14k's pillar.
//  - `roof`: 13u's roof over the walls (deadEnd.ts climbFloorBeside) also where a floor two over the feet lies two off, level
//    with a head wall's top: z14g-s1's walls (a pocket of one cell on its own stair, the three on the blocks 2 over its feet
//    south of it) were struck from over the head and the skeletons dropped through to the side over a drop.
// The flight itself is the line's.
import { WITHER_PAIR_KINDS, WITHER_PAIR_MOST } from "./witherPair";

/**
 * 14u's switches (the server test's arms, witherThree14u.itest.ts); all off is the line. Shipped (docs/phases/14u.md, the
 * measure on the seven death places): `pillar` (the flight, up 4 at a leg's end clear of them) and `roof`. `stand` off: it
 * killed the three and died in none of the round's own reps, but without saturation it cost 5 to 7 more health than the flight
 * in the open, and on 14j's and 13u's drills (their states: no saturation, 14j's at 18 withering) it died where the flight did
 * not; in a corridor's end (z14e) it took no blow. `standEdge` on (it acts only with `stand`). `walls` off (the dead end's
 * answer stays 14k's, the owner's decision of 2026-11-30: its pillar from 8 clear, else 13u's walls).
 */
export const witherThreeKnobs = { stand: false, pillar: true, walls: false, roof: true, standEdge: true };

/** The stand's most: up to this many wither skeletons (within the group read's 16) are fought in the full kit with `stand`. */
export const WITHER_THREE_MOST = 3;

/**
 * 14u `stand` (pure): whether the full kit fights this group instead of running: the knob on, every member a wither skeleton,
 * more than the pair's WITHER_PAIR_MOST and at most WITHER_THREE_MOST of them within the read's 16 (`withersNear`), no shooter
 * in sight, the full kit (plainCrowd.ts fullKit: 15 armour points, an iron sword or better, a shield; not 12x's stone sword).
 * `standEdge`: not where the bot's cell has a drop of more than 3 or lava beside it (`edge`, deadEnd.ts badEndCell's words): a
 * blow there throws it off (z13n-s6's rim: the stand's first blow put the bot 14 down off the bridge twice in three).
 */
export function witherThreeStands(members: readonly string[], withersNear: number, shooters: number, fullKit: boolean, edge: string | null = null): boolean {
  if (witherThreeKnobs.standEdge && edge) return false;
  return witherThreeKnobs.stand && fullKit && shooters === 0 && members.length > 0 && members.every((n) => WITHER_PAIR_KINDS.has(n)) && withersNear > WITHER_PAIR_MOST && withersNear <= WITHER_THREE_MOST;
}

/**
 * 14u `pillar` (pure): whether the group's flight goes up a pillar first: the knob on, not a wave's flight, a group (14o's
 * deadEnd.ts deadEndGroup: less the walking shooters out of sight) of wither skeletons only, more than the pair's most.
 * Whether a pillar goes up where the bot stands is pillarUp.ts pillarPlanOf's (the caller's).
 */
export function witherThreePillars(group: ReadonlyArray<{ name: string }>, opts: { wave?: boolean } = {}): boolean {
  return witherThreeKnobs.pillar && !opts.wave && group.length > WITHER_PAIR_MOST && group.every((e) => WITHER_PAIR_KINDS.has(e.name));
}

/** 14u `walls` (pure): whether the dead end behind the bot from wither skeletons takes 14k's pillar (`pillarDeadEnd`, pillarUp.ts pillarKnobs.deadEnd) or the walls. */
export function deadEndPillarWanted(pillarDeadEnd: boolean): boolean {
  return pillarDeadEnd && !witherThreeKnobs.walls;
}

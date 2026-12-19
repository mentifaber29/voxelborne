// Round 7h: up a pillar out of the reach of what strikes at hand, where there is no way out (z1o-s1 and z1p-s1: a bare
// bot with a stone sword and a stack of cobblestone, two zombies at hand in a closed cave and in a one-wide stair, dead
// in 4 s in walls that could not go up, or after running round a closed cave the zombies followed it through).
//
// What a player does there: two or three blocks up under his own feet (a jump and a block, as mc.pillar), out of their
// reach; from the top he hits their heads, or waits, and comes down when they are dead or gone.
//
// Measured on the server (pillarUp7h.itest.ts, the measure, easy; docs/phases/7h.md): a zombie, a baby zombie and a husk
// at the foot of a pillar 1 high jumped onto its top and hit the bot 11 to 12 times in 12 s; at 2 and 3 high they stood
// beside it, 0 hits; a zombie on a ledge 1 up beside a pillar 2 high jumped onto it (11 hits), beside one 3 high not (0).
// The game's rule is the same: a mob's attack box is its own box grown sideways only, so its
// reach ends at its own height (a zombie's 1.95), and a jump of 1.25 gets no mob onto a top 2 over its floor. So the feet
// go 2 over the highest floor beside the column, and 3 over the ground at most (climbRule.ts). The cells over the head
// are dug first where the ceiling is low (a cave 3 high: one; 2 high: two). A zombie that jumps beside the column (up a
// stair) reaches a top 2 over its floor at the jump's height: a pillar is for a floor, not for a stair (backOffCell).
//
// Not against what climbs (a spider), shoots (no pillar while a shooter sees the bot: climbRule.ts), blows up or
// teleports; not in water (6m: a player swims there, inWaterForPillar); not under a block that falls or beside a liquid.
//
// Round 14k (docs/phases/14k.md), the owner's word after 13u's pillar on z13a-s1's fortress bridge (a wither skeleton's blow
// put the bot off the top of a pillar of 3, once into the lava): "the 3-high tower must be 3 high within a buffer of 2 blocks
// round it; where other blocks stand there, build it 4 high". A mob's attack box reaches 0.83 past its own box sideways, so
// from a floor two columns off, at that floor's near edge, it reaches the column: the floor is read over the ring of 2 round
// the column (RING, 24 columns), the feet go the needed height over the highest floor there, and the climb rule's cap
// counts from that floor where it is over the pillar's own ground (climbRule.ts ringClimbGround: 4 over a bridge's deck
// with its one-high rims two off). Where the ring is flat, 7h's and 5l's as before. `pillarKnobs.ring`.
// The owner's decision of 2026-11-30, on the round's measure (a pillar of 3 on the bridge's deck: put off its top by a wither
// skeleton jumping beside it 7 of 7; the pillar by the ring, 4 up: 0 of 8 dead, never off): against wither skeletons always 4
// high (`pillarKnobs.witherHigh`), every other mob by the ring rule as is; and at a wither dead end the pillar by the ring, not
// 13u's walls with the roof (`pillarKnobs.deadEnd`, reflexes.ts fleeGroup).
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { pickTool } from "./blocks";
import { standingOnPurpose } from "./hurtStanding";
import { chooseWeapon } from "./combat";
import { aim, aimAt, aimEyes, lookMeets, lookToward, serverEyesOf } from "./aim";
import { REFLEX_CLIMB_MAX, mayStandAt, ringClimbGround, shooterSeeing, witherClimbMax } from "./climbRule";
import { guarded, sleep, waitFor, type ActionContext } from "./context";
import { chooseFood, eat } from "./food";
import { equipUnlocked } from "./items";
import { stopNavigation } from "./nav";
import { nearbyEntities } from "./observe";
import { PILLAR_BLOCKS, inWaterForPillar, preferPillarBlock, stepDownOrWhy, stepUpOrWhy } from "./pillar";
import { forgetPlaced, groundUnderBot } from "./placed";
import { readyShield, shieldInOffHand, strike } from "./shield";
import { isDead } from "./threats";
import { ownPillarUnder } from "./tidy";
import { entityInReach } from "./vanilla";
import type { CellLookup, Point } from "./walls";

/**
 * 14k's switches (docs/phases/14k.md; the server tests' arms, line against fix on the same server), all three on as the owner
 * decided on 2026-11-30: `ring`, the floor read over the ring of 2 round the column and the climb rule's cap from the highest
 * floor there (planPillar; off: 7h's 8 columns next to it, the cap from its own ground). `deadEnd`, at the far end of a dead
 * end behind the bot from wither skeletons up a pillar by the ring (reflexes.ts fleeGroup; 13u's first answer, the far end
 * where the pillar goes up), not 13u's walls with the roof (off: the walls; witherBridge13u.itest.ts's arms). `witherHigh`,
 * a pillar against a wither skeleton at least this high over its foot (the lower of its own ground and the floor right beside
 * it), its cap the same (climbRule.ts witherClimbMax), and climb_away's climb from one this far over its ground: 4, out of a
 * jumping one's reach (its 2.4 and a jump's 1.25: 3.65; the bridge's "pillar3": struck on a top of 3 from the deck 7 of 7);
 * 3, 5l's (a standing one's 2.4). Every other mob, and the ring's floors over the foot, as the ring rule has it.
 */
export const pillarKnobs = { ring: true, deadEnd: true, witherHigh: 4, wolf: true };

/**
 * 25a (docs/phases/25a.md; z25d at 92.6 min in a fortress corridor, "withered away while fighting Wither Skeleton"): the flight from
 * three wither skeletons went up 4 by the ring rule (14u's pillar), out of their reach, and healed on top from 4 to 12.5 in 16 s with
 * the three below. The model's walk, sent during the flight, waited the settle limit's 20 s (body.ts settled) and then cut the hold
 * ("stopped: it held up the next program"); its goTo dug the pillar's top block, the feet 3 over the corridor's floor in a jumping
 * one's reach, and the bot died 17 s later (a defend on the top, a break-off's walls, a drop among them). The owner's word of
 * 2026-12-06 (healFirst.ts): "so healing always comes before fighting", at low health flee, else build up, else the walls with a
 * roof, then heal; K1 heals up to `upTo` before it gives the bot back to a program, and 21b held its walls and heal_up for the next
 * program (reflexes.ts holdingLow), not a pillar's hold. So (`hold`): a pillar's hold on top under way (pillarOutOfReach's, not 7y's
 * `until`) with the health under K1's `upTo` holds the next program as those do; at `upTo`, or at the hold's own end (HOLD_MS, them
 * gone, a shooter's sight, off the top), the program has the bot. PILLARHOLD25A=off: the line.
 */
export const pillarHealKnobs = {
  hold: (process.env.PILLARHOLD25A ?? "on").trim().toLowerCase() !== "off"
};

/** 25a: the bots in a pillar's hold on top now (pillarOutOfReach without `until`). */
const holdsOnTop = new WeakSet<Bot>();

/** 25a2: each bot's last pillar's hold on top (pillarOutOfReach without `until`): when it began and ended (null: under way), the top's feet cell. */
export interface PillarHold {
  begun: number;
  ended: number | null;
  top: Point;
}
const lastHolds = new WeakMap<Bot, PillarHold>();

/** 25a: whether the bot is in a pillar's hold on top now (pillarOutOfReach without `until`). */
export function onPillarTop(bot: Bot): boolean {
  return holdsOnTop.has(bot);
}

/** 25a: the hold on top begun (`on`) or over (pillarOutOfReach; the unit tests). 25a2: `top`, the top's feet cell, kept with its times. */
export function notePillarTop(bot: Bot, on: boolean, top?: Point): void {
  if (on) {
    holdsOnTop.add(bot);
    lastHolds.set(bot, { begun: Date.now(), ended: null, top: top ?? feetCell(bot) });
  } else {
    holdsOnTop.delete(bot);
    const hold = lastHolds.get(bot);
    if (hold && hold.ended === null) hold.ended = Date.now();
  }
}

/**
 * 25a2 (docs/phases/25a2.md; 25a's question 1, (b), taken with its recommendation by the owner's standing word): in z25d the model
 * sent its walk "to heal behind a corner" at 7 health during the group's flight; it waited for the reflexes (body.ts settled), the
 * flight went up its pillar and healed on top with the three below, and once the hold was over (25a: at K1's upTo; the run: the
 * settle limit at 12.5) the walk ran as it was written and took the bot down the pillar among them (25a's pillar case: where it ran
 * to its end 5 of 6 dead at any health). So `handBack`: a program that waited for the reflexes while a pillar's hold on top ended
 * (or was under way when the wait gave up on it) is handed back unrun when the bot still stands on that top with pillar-proof mobs
 * below, with where the bot is (pillarHandBack, body.ts runProgram), and the model writes the next step from there. With nobody
 * below, or the bot off the top (the hold came down), the program runs as before. PILLARBACK25A2=off: the line.
 */
export const pillarBackKnobs = {
  handBack: (process.env.PILLARBACK25A2 ?? "on").trim().toLowerCase() !== "off"
};

/**
 * 25a2 (pure): the words a program is handed back with, or null: the knob on, a hold on top that was under way during the wait
 * (begun before `now`, not ended before `waitFrom`), the bot's feet in the top's cell now, and pillar-proof mobs below (`below`, their
 * words, nearest first). Model-facing text (docs/phases/25a2.md has it word for word).
 */
export function handBackWords(s: { hold: PillarHold | null; waitFrom: number; feet: Point; health: number; below: readonly string[] }, knob = pillarBackKnobs.handBack): string | null {
  const h = s.hold;
  if (!knob || !h || (h.ended !== null && h.ended < s.waitFrom) || s.below.length === 0) return null;
  if (s.feet.x !== h.top.x || s.feet.y !== h.top.y || s.feet.z !== h.top.z) return null;
  return `not run: it was written before the bot went up a pillar out of their reach; it stands on the pillar's top at (${h.top.x}, ${h.top.y}, ${h.top.z}), health ${Math.round(s.health)}/20, ${s.below.join(", ")} below. Decide the next step from there.`;
}

/** 25a2: the words a program waiting since `waitFrom` is handed back with now (handBackWords), or null. */
export function pillarHandBack(bot: Bot, waitFrom: number): string | null {
  if (!pillarBackKnobs.handBack || !bot.entity || bot.health <= 0) return null;
  const hold = lastHolds.get(bot) ?? null;
  if (!hold) return null;
  const below = proofMobs(bot, GONE_BEYOND).sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position)).map((e) => named(bot, e));
  return handBackWords({ hold, waitFrom, feet: feetCell(bot), health: bot.health, below });
}

/** 25a (pure): whether the next program waits for the pillar's hold on top: the knob on, the hold under way, the health under `upTo`. */
export function pillarHealHolds(s: { onTop: boolean; health: number; upTo: number }, knob = pillarHealKnobs.hold): boolean {
  return knob && s.onTop && s.health < s.upTo;
}

/**
 * 14k (`pillarKnobs.deadEnd`; witherPair10p.itest.ts's gate on server 4, the tree 2 of 4 dead, the line 0 of 3 in the lava): the
 * dead end's pillar only at a far end at least this far from them when it is read, where the pillar is up before they come
 * (z13a-s1's bridge: 19 to 22.6 off, up 4 in 1.9 s, they at the foot 0.6 to 1.8 s later). The gate's far end was 3.5 off: the
 * pillar began with one 2 off, a blow 2 up put the bot off it into the lava 2 east. Nearer, the line's answer: 13u's walls
 * where they close (at the gate they do not: no dead end, the flight as the line's).
 */
export const DEAD_END_PILLAR_CLEAR = 8;

/** How far a cell's middle is from the nearest of `group` across the ground, to a tenth (deadEnd.ts deadEndBehind's `clear`). */
export function clearFrom(group: ReadonlyArray<{ x: number; z: number }>, c: { x: number; z: number }): number {
  return Math.round(Math.min(...group.map((m) => Math.hypot(c.x + 0.5 - m.x, c.z + 0.5 - m.z))) * 10) / 10;
}

/**
 * 14k: whether a cell takes the dead end's answer (pure, for deadEnd.ts deadEndBehind's `cellOk`): at DEAD_END_PILLAR_CLEAR or
 * more from them where the pillar goes up, nearer where the walls close.
 */
export function deadEndCellOk(group: ReadonlyArray<{ x: number; z: number }>, pillarGoes: (c: Point) => boolean, wallsClose: (c: Point) => boolean): (c: Point) => boolean {
  return (c) => (clearFrom(group, c) >= DEAD_END_PILLAR_CLEAR ? pillarGoes(c) : wallsClose(c));
}

/**
 * What a pillar is proof against: mobs that walk and strike at hand, whose reach ends at their own height and that climb
 * nothing. Not a spider (it climbs), a creeper (its blast), an enderman (it teleports: climb_away's), a shooter, a cube
 * (it jumps), a piglin (a crossbow). 7o: a polar bear (1.4 high; bearAnswer.ts).
 */
export const PILLAR_PROOF = new Set(["zombie", "husk", "drowned", "zombie_villager", "zombified_piglin", "piglin_brute", "vindicator", "wither_skeleton", "hoglin", "zoglin", "silverfish", "endermite", "polar_bear"]);
/**
 * Of the kinds a pillar keeps off: PILLAR_PROOF, and wolf1b (wolfPack.ts, `pillarKnobs.wolf`) a wolf: its attack reaches sideways
 * only, its leap lifts it about a block, a top 2 over its floor is out of its reach (wolf1.itest.ts). Off: the line (no wolf).
 */
export function pillarProof(name: string | undefined): boolean {
  return PILLAR_PROOF.has(name ?? "") || (name === "wolf" && pillarKnobs.wolf);
}
/** The feet at least this far over the highest floor beside the column: a jump (1.25) gets no mob onto the top, a zombie's reach (1.95) not over it. */
export const OVER_THEIR_FLOOR = 2;
/**
 * 7y: on top with `until` (the bare night's long hold), hit this many times up there: not out of their reach after all,
 * the hold ends and the reflexes have the bot. bareNight7y.itest's terracotta with the walking stand-in: on a pillar 2
 * high a husk among six zombies and husks jumping at its foot hit the bot 14 times in 37 s, to its death, the hold on.
 */
const HITS_TO_LEAVE = 2;
/** A block of the ceiling that takes longer than this to dig is no way up (obsidian, or stone by hand: 7.5 s). */
const DIG_MAX_MS = 2000;
/** What falls into a shaft dug under it. */
const FALLS = /^(sand|red_sand|gravel|suspicious_sand|suspicious_gravel|.*_concrete_powder|anvil|chipped_anvil|damaged_anvil|pointed_dripstone|scaffolding)$/;
const LIQUIDS = new Set(["water", "lava", "bubble_column"]);
/** 15g: what a mob swims at the top of (planPillar's `waterFloor`). */
const WATER_TOPS = new Set(["water", "bubble_column"]);
/** The mobs it is up there for: within this of the column. */
const PROOF_NEAR = 8;
/**
 * On top: held until none of them has been within this for QUIET_MS (and health is back to 14), at most HOLD_MS. Out of
 * their sight (in a shaft dug into a low ceiling) they forget the bot and stroll off a few blocks: not gone (the server
 * test's low ceiling, with 10 and 2 s: down again among them, health 19 to 1).
 */
const GONE_BEYOND = 16;
const QUIET_MS = 3000;
const HOLD_MS = 45000;
/** Their kind dies to the sword: one blow at most this often (a stone sword's 0.625 s, as bunker's). */
const SWING_MS = 650;
/**
 * In the climb a push, not a kill: a blow with the block in the hand (any hit throws a mob back 0.4, whatever it is
 * dealt with) in the jump, a few ticks before the block goes in (pillar.ts onRise), at most this often (a mob hurt
 * within the last half second takes no blow, nor its knockback). The server test's stair: the zombie on the step above
 * walked into the bot's column at the level of its first block, and the second block was refused while its box was in
 * the cell; a blow before the jump left it time to come back (the measure on a flat floor: 3 of 3 up after a blow, 1
 * of 3 without).
 */
const KNOCK_MS = 500;
/** Jumps for a block under the feet before the climb gives up (each with a blow first when one is at hand). */
const STEP_TRIES = 5;
/** Up there, eaten while health is under this and none is in the sword's reach. */
const EAT_BELOW = 20;
/**
 * Under this a meal first, the blows after: a zombie that jumps at the pillar's foot reaches a top 2 over its floor at
 * the jump's height (the server test's closed cave: 2 blows on top in 3 reps, the zombies jumping against each other).
 */
const EAT_FIRST_BELOW = 12;

export interface PillarMob {
  name: string;
  height: number;
}

export interface PillarPlan {
  ok: boolean;
  /** Why not; or what it is ("3 up, ..."). */
  why: string;
  /** The blocks to put under the feet. */
  blocks: number;
  /** The feet's y on top. */
  top: number;
  /** The cells over the head to dig first, the lowest first. */
  dig: Point[];
  /** 14k: the highest floor read round the column (the feet's y of a mob standing there); absent where none was. */
  floor?: number;
  /** 14k (`pillarKnobs.witherHigh` over 3, against a wither skeleton): the climb rule's cap for this pillar over its ground; absent: 5l's three. */
  climbMax?: number;
}

const NEIGHBOURS: ReadonlyArray<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
/** 14k: the ring of 2 round the column (24 columns), the 8 next to it first. */
const RING: ReadonlyArray<[number, number]> = [...NEIGHBOURS];
for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (Math.max(Math.abs(dx), Math.abs(dz)) === 2) (RING as Array<[number, number]>).push([dx, dz]);

/**
 * How high the feet must go to be out of the reach of `mobs` (pure, for the tests), from the floor cell `feet`: 2 over
 * the highest floor in the 8 columns round it (a cell a mob can stand in: solid under it, two free), or the tallest
 * mob's height rounded up if that is more (a wither skeleton's 2.4: 3); and what to dig over the head for it. Not more
 * than `maxUp` over the feet, nor more blocks than `carried`. `digMs` the time the best carried tool takes on the block in a
 * cell (null: it cannot be dug).
 * 14k (`pillarKnobs.ring`, the owner's word): the floor read over the 24 columns of the ring of 2 round it, and not more than
 * `maxUp` over the highest floor there where that is over the feet (climbRule.ts ringClimbGround), else over the feet.
 * 14k (`pillarKnobs.witherHigh`, the owner's 2026-11-30): against a wither skeleton the feet at least 4 over the pillar's foot
 * (the lower of its own ground and the floor right beside it: a jumping one reaches 3.65), the cap 4 for it.
 * 15g (`waterFloor`, bearAnswer.ts's): a column whose top is open water counts its floor the cell over the water's top, where
 * a mob that swims there reaches from (and climbs out onto a block level with it): on a single block of ice in the water no
 * floor was read beside it, "out of their reach already", and the polar bears in the water struck the bot on it (the server
 * test's pair, z15a-s1's place).
 */
export function planPillar(lookup: CellLookup, feet: Point, mobs: ReadonlyArray<PillarMob>, opts: { carried: number; maxUp?: number; over?: number; waterFloor?: boolean; digMs: (cell: Point, name: string) => number | null }): PillarPlan {
  const maxUp = opts.maxUp ?? REFLEX_CLIMB_MAX;
  // 14k (`pillarKnobs.witherHigh`, the owner's 2026-11-30): against a wither skeleton at least this high over the pillar's
  // foot, the cap the same (climbRule.ts witherClimbMax) where it is over 5l's three.
  const witherHigh = mobs.some((m) => m.name === "wither_skeleton") ? pillarKnobs.witherHigh : 0;
  const cap = witherHigh > REFLEX_CLIMB_MAX ? Math.max(maxUp, witherClimbMax(witherHigh)) : maxUp;
  const climb = cap > maxUp ? { climbMax: cap } : {};
  const no = (why: string): PillarPlan => ({ ok: false, why, blocks: 0, top: feet.y, dig: [] });
  const at = (x: number, y: number, z: number) => lookup(x, y, z);
  const solid = (x: number, y: number, z: number): boolean => at(x, y, z)?.boundingBox === "block";
  if (!solid(feet.x, feet.y - 1, feet.z)) return no("nothing under the feet to build on");
  let floor = -Infinity;
  // 14k: the highest floor in the 8 columns next to it (RING's first 8), where one jumps at the pillar's foot.
  let near = -Infinity;
  const ring = pillarKnobs.ring;
  const columns = ring ? RING : NEIGHBOURS;
  for (let i = 0; i < columns.length; i++) {
    const [dx, dz] = columns[i];
    for (let y = feet.y + maxUp; y >= feet.y - 3; y--) {
      const x = feet.x + dx;
      const z = feet.z + dz;
      if (at(x, y, z) == null) return no("the cells beside it are not loaded");
      // 15g: with `waterFloor`, the cell over a water's top with open air over it too.
      const swum = opts.waterFloor === true && WATER_TOPS.has(at(x, y - 1, z)?.name ?? "") && at(x, y, z)?.name === "air" && !solid(x, y + 1, z);
      if (swum || (solid(x, y - 1, z) && !solid(x, y, z) && !solid(x, y + 1, z))) {
        floor = Math.max(floor, y);
        if (i < NEIGHBOURS.length) near = Math.max(near, y);
        break;
      }
    }
  }
  // 7y: `over`, the feet this far over their floor (the bare night's 3: a zombie jumping at the foot reaches a top 2 over it).
  const tallest = Math.max(opts.over ?? OVER_THEIR_FLOOR, ...mobs.map((m) => Math.ceil(m.height - 1e-6)));
  // 14k: the feet that high over the foot, the lower of the pillar's own ground and the floor right beside it (on its own
  // pillar's top that floor; beside a rim the own ground: the ring's 3 over the rim is 4 over it).
  const need = Math.max(floor + tallest, witherHigh > 0 && Number.isFinite(near) ? Math.min(feet.y, near) + witherHigh : -Infinity);
  // On a column already (its own pillar's top): no floor beside it within 3 under the feet, or every one far enough under.
  const found = Number.isFinite(floor) ? { floor } : {};
  if (!Number.isFinite(floor) || need <= feet.y) {
    const under = Number.isFinite(floor) ? `the floor beside it ${feet.y - floor} under its feet` : "no floor beside it within 3 under its feet";
    return { ok: true, why: `out of their reach already (${under})`, blocks: 0, top: feet.y, dig: [], ...found, ...climb };
  }
  const top = Math.max(feet.y + 1, need);
  const blocks = top - feet.y;
  const beside = floor > feet.y ? `, the floor beside it ${floor - feet.y} over its own` : "";
  // 14k: the cap from the highest floor of the ring where that is over the feet (4 up beside a one-high rim two off); against
  // a wither skeleton `witherHigh` (4 up on flat ground).
  if (top - (ring ? ringClimbGround(feet.y, floor) : feet.y) > cap) return no(`out of their reach is ${blocks} up${beside}, more than ${cap}`);
  if (opts.carried < blocks) return no(`${opts.carried} blocks carried, ${blocks} wanted`);
  const dig: Point[] = [];
  for (let y = feet.y + 2; y <= top + 1; y++) {
    const b = at(feet.x, y, feet.z);
    if (b == null) return no("the cells over it are not loaded");
    if (LIQUIDS.has(b.name)) return no(`${b.name} over the head`);
    if (b.boundingBox !== "block") continue;
    const ms = opts.digMs({ x: feet.x, y, z: feet.z }, b.name);
    if (ms === null) return no(`${b.name} over the head cannot be dug`);
    if (ms > DIG_MAX_MS) return no(`${b.name} over the head takes ${(ms / 1000).toFixed(1)} s to dig`);
    for (const [dx, dz] of NEIGHBOURS.slice(0, 4)) {
      const side = at(feet.x + dx, y, feet.z + dz);
      if (side && LIQUIDS.has(side.name)) return no(`${side.name} beside the ${b.name} it would dig over the head`);
    }
    dig.push({ x: feet.x, y, z: feet.z });
  }
  if (dig.length > 0) {
    const last = dig[dig.length - 1];
    const over = at(last.x, last.y + 1, last.z);
    if (over && (FALLS.test(over.name) || LIQUIDS.has(over.name))) return no(`${over.name} over the ceiling it would dig: it would fall or run in`);
    for (const c of dig.slice(0, -1)) {
      const b = at(c.x, c.y, c.z);
      if (b && FALLS.test(b.name)) return no(`${b.name} over the head: it falls as the one under it is dug`);
    }
  }
  const words = `${blocks} up, out of their reach${beside}${dig.length ? `, ${dig.length} of the ceiling dug first` : ""}`;
  return { ok: true, why: words, blocks, top, dig, floor, ...climb };
}

function cellLookup(bot: Bot): CellLookup {
  return (x, y, z) => {
    const id = bot.world.getBlockStateId(new Vec3(x, y, z));
    return id === undefined || id === null ? null : (bot.registry.blocksByStateId[id] as { name: string; boundingBox: string } | undefined);
  };
}

/**
 * 7y: what falls, for a pillar of two or three on a solid floor (respawnNight.ts bareNightIn: a bare bot in a desert carries
 * sand and nothing else): each block stands on the one under it. Not for mc.pillar's towers (pillar.ts PILLAR_BLOCKS).
 */
const FALLING_PILLAR = ["sand", "red_sand", "gravel"];

function pillarBlocksOf(falling: boolean): string[] {
  return falling ? [...PILLAR_BLOCKS, ...FALLING_PILLAR] : PILLAR_BLOCKS;
}

function carriedPillarBlocks(bot: Bot, falling = false): number {
  const kinds = pillarBlocksOf(falling);
  return bot.inventory.items().filter((i) => kinds.includes(i.name)).reduce((n, i) => n + i.count, 0);
}

/** The cell the feet stand in (on soul sand or a block's top alike). */
function feetCell(bot: Bot): Vec3 {
  const p = bot.entity.position;
  return new Vec3(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z));
}

/** The pillar-proof mobs within PROOF_NEAR, alive. */
function proofMobs(bot: Bot, within = PROOF_NEAR): Entity[] {
  return nearbyEntities(bot, { kind: "hostile", maxDistance: within })
    .map((e) => bot.entities[e.id])
    .filter((e): e is Entity => !!e && pillarProof(e.name) && !isDead(bot, e));
}

/**
 * The pillar for the bot where it stands, against the pillar-proof mobs within `near`: none without one of them there;
 * not with one about that a pillar is no proof against (within PROOF_NEAR: a spider, a creeper, a skeleton...), nor
 * while a shooter sees it, nor in water, nor off the ground.
 */
export function pillarPlanOf(bot: Bot, near = PROOF_NEAR, opts: { falling?: boolean; over?: number; waterFloor?: boolean } = {}): PillarPlan {
  const no = (why: string): PillarPlan => ({ ok: false, why, blocks: 0, top: 0, dig: [] });
  if (!bot.entity) return no("no body");
  if (proofMobs(bot, near).length === 0) return no(`none of them within ${near}`);
  const other = nearbyEntities(bot, { kind: "hostile", maxDistance: PROOF_NEAR }).find((e) => !pillarProof(e.name));
  if (other) return no(`a ${other.name} ${other.distance} blocks away, which a pillar does not keep off`);
  const seen = shooterSeeing(bot);
  if (seen) return no(`a ${seen.name} ${seen.distance} blocks away sees the bot`);
  const wet = inWaterForPillar((p) => bot.blockAt(p), bot.entity.position);
  if (wet) return no(wet);
  const mobs = proofMobs(bot, near).map((e) => ({ name: e.name ?? "mob", height: e.height ?? 1.95 }));
  const digMs = (cell: Point): number | null => {
    const block = bot.blockAt(new Vec3(cell.x, cell.y, cell.z));
    if (!block || block.hardness === null || block.hardness < 0 || (block as unknown as { diggable?: boolean }).diggable === false) return null;
    let tool: string | null;
    try {
      tool = pickTool(bot, block, true);
    } catch {
      return null;
    }
    // The time with the tool it would take (pickTool's: the fastest carried), on the ground, out of water.
    const item = tool ? bot.inventory.items().find((i) => i.name === tool) : undefined;
    return block.digTime(item?.type ?? null, false, false, false, [], bot.entity.effects as never);
  };
  return planPillar(cellLookup(bot), feetCell(bot), mobs, { carried: carriedPillarBlocks(bot, opts.falling), over: opts.over, waterFloor: opts.waterFloor, digMs });
}

/**
 * 8b: the point of a mob's box nearest under the eyes that a ray from them meets first within 3 (its near side low
 * down, a little inside): a blow there turns the look the least from straight down, where the pillar's place looks.
 */
function lowPointOn(bot: Bot, e: Entity): Vec3 | null {
  const eye = aimEyes(bot);
  // In the jump's first tick the server still has the eyes where they were a tick before: the look meets it from both.
  const server = serverEyesOf(bot);
  const half = (e.width ?? 0.6) / 2;
  const p = e.position;
  const x = Math.max(p.x - half + 0.05, Math.min(p.x + half - 0.05, eye.x));
  const z = Math.max(p.z - half + 0.05, Math.min(p.z + half - 0.05, eye.z));
  for (const up of [0.3, 0.6, 1.0, 1.4]) {
    const point = new Vec3(x, p.y + up, z);
    const look = lookToward(eye, point);
    if (lookMeets(bot, eye, look, { entity: e }) && lookMeets(bot, server, look, { entity: e })) return point;
  }
  return null;
}

/**
 * 8b: a blow made only while its target is still in reach, and never one that throws (pure, for the tests): the turn to
 * it (aim.ts) takes ticks in which a mob steps off, and the reach rule (vanilla.ts) refuses a hit out of reach with a
 * throw, which ended the whole pillar (the merge check's bareNight7y terracotta: on top, "cannot hit zombie: 3.0 from the
 * eyes, beyond the 3 a player reaches", the reaction over at once). True when the blow was made.
 */
export function blowInReach(inReach: () => boolean, blow: () => boolean): boolean {
  if (!inReach()) return false;
  try {
    return blow();
  } catch {
    return false;
  }
}

/** The words for a mob and its distance. */
function named(bot: Bot, e: Entity): string {
  return `${e.name} ${Math.round(e.position.distanceTo(bot.entity.position) * 10) / 10} off`;
}

/**
 * Up a pillar out of the reach of what strikes at hand (planPillarOf), the ceiling dug for it first, a blow of the sword
 * at one in reach between (its knockback takes its box out of the cell the block goes into); then held on top: the
 * sword at their heads in reach, a meal while hurt, the shield up between when one is carried; down again by digging
 * the pillar once none has been within GONE_BEYOND for QUIET_MS, at most `holdMs` on top. `near`: how far off they may
 * still be for it to go up (after a flight they come from its far end). `up` false when it did not get up (the plan said
 * no, a dig or a step failed): what to do then is the caller's.
 * 7y (respawnNight.ts bareNightIn, the bare night): `falling`, sand, red sand and gravel count as blocks for it too;
 * `over`, the feet this far over their floor (planPillar); `until`, held on top until it says why (the day), not ended when
 * they are gone, but ended at the HITS_TO_LEAVE-th hit up there; `stay`, not come down by itself.
 */
export async function pillarOutOfReach(ctx: ActionContext, options: PillarOptions = {}): Promise<{ up: boolean; text: string }> {
  // 9m: the pillar and the hold on it are a deliberate stand (hurtStanding.ts): no reaction is cut for them.
  return standingOnPurpose(ctx.bot, "a pillar out of their reach", () => pillarUpNow(ctx, options));
}

type PillarOptions = { holdMs?: number; near?: number; falling?: boolean; over?: number; until?: () => string | null; stay?: boolean; waterFloor?: boolean };

async function pillarUpNow(ctx: ActionContext, options: PillarOptions): Promise<{ up: boolean; text: string }> {
  const { bot } = ctx;
  stopNavigation(bot);
  if ((bot as unknown as { targetDigBlock?: unknown }).targetDigBlock) bot.stopDigging();
  for (const control of ["forward", "back", "left", "right", "sprint", "jump", "sneak"] as const) bot.setControlState(control, false);
  await waitFor(ctx, () => bot.entity.onGround, 1500, 50);
  const plan = pillarPlanOf(bot, options.near ?? PROOF_NEAR, { falling: options.falling, over: options.over, waterFloor: options.waterFloor });
  const start = feetCell(bot);
  /** A line for the trace (the runner's "pillar" rows), at the feet's cell it began from. */
  const note = (what: string): void => void (bot as unknown as { emit(event: string, data: unknown): void }).emit("pillar", `from (${start.x}, ${start.y}, ${start.z}): ${what}`);
  note(`plan: ${plan.ok ? plan.why : `none, ${plan.why}`}; ${proofMobs(bot, options.near ?? PROOF_NEAR).map((e) => named(bot, e)).join(", ") || "none of them near"}`);
  if (!plan.ok) return { up: false, text: `no pillar here: ${plan.why}` };
  // 14k (`pillarKnobs.ring`): the climb rule counted from the highest floor within 2 where that is over its own ground.
  const ground = pillarKnobs.ring ? ringClimbGround(groundUnderBot(bot), plan.floor) : groundUnderBot(bot);
  let lastSwing = 0;
  let blows = 0;
  /** A blow at the nearest of them in the sword's reach, when the sword is ready. */
  const swat = async (): Promise<void> => {
    if (Date.now() - lastSwing < SWING_MS) return;
    const close = proofMobs(bot, 4).find((e) => entityInReach(bot, e).ok);
    if (!close) return;
    const weapon = chooseWeapon(bot);
    if (weapon && bot.heldItem?.name !== weapon) await equipUnlocked(ctx, weapon).catch(() => undefined);
    const reach = entityInReach(bot, close);
    if (!reach.ok) return;
    // 8b: turned to it as a player turns (aim.ts), not in one tick; the turn takes ticks, in which it may step out of
    // reach: then no blow (blowInReach).
    await aimAt(bot, reach.point, { settle: 0 });
    // 7o: no sweep into a mob to spare beside it (a polar bear's cub: hurt, it sets every bear within 20 on the bot):
    // shield.ts's strike jumps for the blow then, and the next look strikes in the air.
    if (!blowInReach(() => entityInReach(bot, close).ok, () => strike(bot, close))) return;
    lastSwing = Date.now();
    blows += 1;
  };
  // 1. The ceiling, from the lowest cell up: the eyes see each from under it.
  let dug = 0;
  for (const c of plan.dig) {
    const block = bot.blockAt(new Vec3(c.x, c.y, c.z));
    if (!block || block.boundingBox !== "block") continue;
    await swat();
    const tool = pickTool(bot, block, true);
    if (tool) await equipUnlocked(ctx, tool).catch(() => undefined);
    try {
      await bot.lookAt(block.position.offset(0.5, 0, 0.5), true);
      await guarded(ctx, bot.dig(block, true), { timeoutMs: bot.digTime(block) + 2500, cancel: () => bot.stopDigging(), what: `digging the ${block.name} over the head` });
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      note(`the dig of the ${block.name} at y ${c.y} failed: ${error instanceof Error ? error.message : String(error)}`);
      return { up: false, text: `no pillar: digging the ${block.name} over the head failed (${error instanceof Error ? error.message : String(error)}), ${dug} dug` };
    }
    dug += 1;
  }
  if (dug > 0) note(`dug ${dug} over the head, health ${Math.round(bot.health)}`);
  // 2. Up, a block at a time under the feet, the block in the hand; a blow at the one at hand right before each jump.
  const ups = Date.now() + 8000;
  let misses = 0;
  const feetY = (): number => feetCell(bot).y;
  /**
   * In the jump's first rising tick: a blow at the one at hand. 8b: where the eyes look, as a player's blow: on the
   * point of its box nearest under the eyes (the look least far from straight down; aim.ts's net sends it before the
   * hit), then straight down again at once, a tick or two before the place.
   */
  const knockBack = (): void => {
    if (Date.now() - lastSwing < KNOCK_MS) return;
    const close = proofMobs(bot, 4).find((e) => entityInReach(bot, e).ok);
    if (!close) return;
    const reach = entityInReach(bot, close);
    const point = lowPointOn(bot, close) ?? (reach.ok ? reach.point : null);
    if (!point) return;
    void bot.lookAt(point, true);
    const struck = blowInReach(() => entityInReach(bot, close).ok, () => (bot.attack(close), true));
    // Straight down again for the place, the blow made or not.
    void aim(bot, null, -Math.PI / 2, { settle: 0 });
    if (!struck) return;
    lastSwing = Date.now();
    blows += 1;
  };
  while (feetY() < plan.top && Date.now() < ups) {
    const block = pillarBlocksOf(!!options.falling).find((name) => bot.inventory.items().some((i) => i.name === name));
    if (block) await equipUnlocked(ctx, block).catch(() => undefined);
    // 7y: a falling block is placed only as the preferred one (pillar.ts places PILLAR_BLOCKS otherwise).
    if (options.falling) preferPillarBlock(bot, block && FALLING_PILLAR.includes(block) ? block : null);
    // The climb rule (5l, climbRule.ts): no higher than three over the ground the pillar stands on (the reaction's own
    // blocks not counted: groundUnderBot); after a flight that is not where the reaction began. 14k: or over the highest
    // floor within 2 where that is higher; against a wither skeleton `pillarKnobs.witherHigh` (4, the owner's 2026-11-30).
    if (!mayStandAt(ground, feetY() + 1, plan.climbMax)) break;
    const why = await stepUpOrWhy(ctx, 1, knockBack);
    if (why === null) {
      note(`up to ${feetY() - start.y}, health ${Math.round(bot.health)}`);
      continue;
    }
    misses += 1;
    note(`a step refused at ${feetY() - start.y} (${why.slice(0, 160)}); ${proofMobs(bot, 3).map((e) => `${e.name} at (${e.position.x.toFixed(1)}, ${e.position.y.toFixed(1)}, ${e.position.z.toFixed(1)})`).join(", ")}`);
    // Refused (a mob's box in the cell, the jump's window missed) or off the ground a moment (a push): again, a blow in
    // the next jump; else it cannot be done from here.
    if (misses >= STEP_TRIES || !/did not take|nothing under the feet/.test(why)) {
      if (options.falling) preferPillarBlock(bot, null);
      return { up: false, text: `climbed ${feetY() - start.y} of ${plan.blocks} (${why})${dug ? `, ${dug} of the ceiling dug` : ""}` };
    }
  }
  if (options.falling) preferPillarBlock(bot, null);
  await waitFor(ctx, () => bot.entity.onGround, 1000, 50);
  if (feetY() < plan.top) return { up: false, text: `climbed only ${feetY() - start.y} of ${plan.blocks}` };
  const parts = [plan.blocks === 0 ? `held where it stands, ${plan.why}` : `up a pillar of ${feetY() - start.y} (${plan.why}${blows ? `, ${blows} blows on the way` : ""})`];
  // 3. Held on top.
  const holdUntil = Date.now() + (options.holdMs ?? HOLD_MS);
  const fromHealth = bot.health;
  let hitsOnTop = 0;
  let lastHealth = bot.health;
  let meals = 0;
  const killed = new Set<string>();
  const seenIds = new Map<number, string>();
  await readyShield(bot).catch(() => false);
  let ended = "";
  let quietSince = Date.now();
  // 25a (pillarHealKnobs.hold): the hold on top is known to the reflexes (holdingLow: the next program waits while it heals).
  // 25a2 (pillarBackKnobs.handBack): with its top and times (pillarHandBack).
  if (!options.until) notePillarTop(bot, true, feetCell(bot));
  try {
    while (Date.now() < holdUntil) {
      const until = options.until?.() ?? null;
      if (until) {
        ended = until;
        break;
      }
      if (bot.health < lastHealth - 0.01) hitsOnTop += 1;
      lastHealth = bot.health;
      if (options.until && hitsOnTop >= HITS_TO_LEAVE) {
        ended = `hit ${hitsOnTop} times up there: not out of their reach after all`;
        break;
      }
      const near = proofMobs(bot, GONE_BEYOND);
      for (const e of near) seenIds.set(e.id, e.name ?? "mob");
      for (const [id, name] of seenIds) if (!bot.entities[id] || isDead(bot, bot.entities[id])) {
        killed.add(`${name} #${id}`);
        seenIds.delete(id);
      }
      const other = nearbyEntities(bot, { kind: "hostile", maxDistance: PROOF_NEAR }).find((e) => !pillarProof(e.name));
      if (other) {
        ended = `a ${other.name} came ${other.distance} blocks away`;
        break;
      }
      const seen = shooterSeeing(bot);
      if (seen) {
        ended = `a ${seen.name} ${seen.distance} blocks away sees it on top`;
        break;
      }
      if (near.length > 0) quietSince = Date.now();
      else if (!options.until && Date.now() - quietSince >= QUIET_MS && bot.health >= 14) break;
      if (feetY() < plan.top) {
        ended = `off the top (the feet at ${feetY() - start.y})`;
        break;
      }
      const inReach = near.find((e) => entityInReach(bot, e).ok);
      if (bot.health < EAT_FIRST_BELOW && bot.food < 20 && chooseFood(bot)) {
        // Low: the meal before the blows (a zombie jumping at the foot reaches a top 2 over its floor now and then).
        if (bot.usingHeldItem) bot.deactivateItem();
        if (await eat(ctx).then(() => true, () => false)) meals += 1;
      } else if (inReach && Date.now() - lastSwing >= SWING_MS) {
        if (bot.usingHeldItem) bot.deactivateItem();
        await swat();
      } else if (!inReach && bot.health < EAT_BELOW && bot.food < 20 && chooseFood(bot)) {
        if (bot.usingHeldItem) bot.deactivateItem();
        if (await eat(ctx).then(() => true, () => false)) meals += 1;
      } else if (!inReach && shieldInOffHand(bot) && !bot.usingHeldItem && near.length > 0) {
        await bot.lookAt(near[0].position.offset(0, (near[0].height ?? 1.8) * 0.8, 0), true);
        bot.activateItem(true);
      }
      await sleep(ctx, 50);
    }
  } finally {
    notePillarTop(bot, false);
  }
  if (bot.usingHeldItem && shieldInOffHand(bot)) bot.deactivateItem();
  const left = proofMobs(bot, GONE_BEYOND);
  parts.push(`on top ${killed.size ? `killed ${[...killed].map((k) => k.replace(/ #\d+$/, "")).join(", ")}` : "killed none"}, ${blows} blows, ${meals} meal${meals === 1 ? "" : "s"}, ${hitsOnTop} hit${hitsOnTop === 1 ? "" : "s"} taken up there, health ${Math.round(fromHealth)} to ${Math.round(bot.health)}`);
  if (ended) parts.push(`left the hold: ${ended}`);
  if (left.length > 0 || options.stay) {
    parts.push(left.length > 0 ? `still ${left.map((e) => named(bot, e)).join(", ")} below: stays up` : "none of them below now: stays up, the way down the program's");
    note(parts.slice(1).join("; "));
    return { up: true, text: parts.join("; ") };
  }
  // 4. Down, the pillar dug from the top (each a drop of one), while none comes back.
  let down = 0;
  for (const cell of ownPillarUnder(bot)) {
    if (proofMobs(bot, GONE_BEYOND).length > 0 || ended) break;
    const why = await stepDownOrWhy(ctx, 3000);
    if (why) {
      parts.push(`not down: ${why}`);
      break;
    }
    forgetPlaced(bot, cell);
    down += 1;
  }
  if (down > 0) parts.push(`came down ${down} block${down === 1 ? "" : "s"} of its pillar`);
  note(parts.slice(1).join("; "));
  return { up: true, text: parts.join("; ") };
}

// ---- One cell back in a one-wide passage ----
//
// In a one-wide stair (z1p-s1's, each column cut 3 high) a pillar is the wrong move: the step above is one higher, so
// out of reach is 3 up with two cells of the ceiling dug, and the zombie on that step is level with the bot after its
// first block and walks into the column (the server test: 2 of 3 dead in the climb), and on top it reaches the feet in a
// jump up the stair. What a player does there: one cell back, away from them, and the cell they would come through
// closed at once (in a stair one block: the bot's old feet cell, over the step). A zombie on that block stands 2 over
// the bot's feet, out of reach, and has no room to drop into the bot's column (its head would be in the rock).

/** Hazards it does not back into. */
const BACK_HAZARDS = new Set(["lava", "fire", "soul_fire", "magma_block", "powder_snow", "cobweb", "sweet_berry_bush", "water", "bubble_column"]);

/**
 * 7h: the cell one back from the side `toward` (where they are) along a passage: level, one down or one up, a floor
 * under it and room for the head (and for the head on the way: the cell over the old head for a step up, over the new
 * one for a step down); null when there is none. Pure.
 */
export function backOffCell(lookup: CellLookup, feet: Point, toward: { dx: number; dz: number }): Point | null {
  const x = feet.x - toward.dx;
  const z = feet.z - toward.dz;
  const solid = (yy: number, xx = x, zz = z): boolean => lookup(xx, yy, zz)?.boundingBox === "block";
  const bad = (yy: number): boolean => BACK_HAZARDS.has(lookup(x, yy, z)?.name ?? "");
  for (const dy of [0, -1, 1]) {
    const y = feet.y + dy;
    if (lookup(x, y, z) == null || lookup(x, y - 1, z) == null) return null;
    if (!solid(y - 1) || solid(y) || solid(y + 1) || bad(y) || bad(y + 1) || bad(y - 1)) continue;
    if (dy === -1 && solid(y + 2)) continue;
    if (dy === 1 && solid(feet.y + 2, feet.x, feet.z)) continue;
    return { x, y, z };
  }
  return null;
}

/**
 * 7h: a blow at `front` (its knockback), then a walk into `cell` (backOffCell's), stopped on its middle: whether the
 * feet stand in it.
 */
export async function backOff(ctx: ActionContext, cell: Point, front: Entity | null): Promise<boolean> {
  const { bot } = ctx;
  stopNavigation(bot);
  for (const control of ["forward", "back", "left", "right", "sprint", "jump", "sneak"] as const) bot.setControlState(control, false);
  if (front && !isDead(bot, front)) {
    const reach = entityInReach(bot, front);
    if (reach.ok) {
      const weapon = chooseWeapon(bot);
      if (weapon && bot.heldItem?.name !== weapon) await equipUnlocked(ctx, weapon).catch(() => undefined);
      await bot.lookAt(reach.point, true);
      try {
        bot.attack(front);
      } catch {
        // out of reach after all: the step back all the same
      }
    }
  }
  const middle = new Vec3(cell.x + 0.5, cell.y, cell.z + 0.5);
  const there = (): boolean => feetCell(bot).equals(new Vec3(cell.x, cell.y, cell.z)) && Math.hypot(bot.entity.position.x - middle.x, bot.entity.position.z - middle.z) < 0.25;
  const until = Date.now() + 1500;
  try {
    while (!there() && Date.now() < until) {
      await bot.lookAt(middle.offset(0, 1.6, 0), true);
      bot.setControlState("forward", true);
      bot.setControlState("jump", cell.y > Math.floor(bot.entity.position.y + 0.2));
      await sleep(ctx, 50);
    }
  } finally {
    bot.setControlState("forward", false);
    bot.setControlState("jump", false);
  }
  await waitFor(ctx, () => bot.entity.onGround, 800, 25);
  return feetCell(bot).equals(new Vec3(cell.x, cell.y, cell.z));
}

/** A block's place not seen within this long was refused (a mob's box in the cell): no wait of seconds for it. */
const QUICK_PLACE_MS = 500;

/**
 * 7h: a block into `cell` at once, against the first solid face beside it that the eyes see (under it first), the block
 * in the hand: null when it is there within QUICK_PLACE_MS, else why not. Not mc.place's wait of up to 10 s for a
 * place the server refused (the server test's stair: a zombie stepped into the cell, and the bot stood 5 s at it).
 */
export async function quickPlace(ctx: ActionContext, block: string, cell: Point): Promise<string | null> {
  const { bot } = ctx;
  const pos = new Vec3(cell.x, cell.y, cell.z);
  const item = bot.inventory.items().find((i) => i.name === block);
  if (!item) return `no ${block}`;
  if (bot.heldItem?.name !== block) await bot.equip(item, "hand").catch(() => undefined);
  const faces: Array<[Vec3, Vec3]> = [
    [pos.offset(0, -1, 0), new Vec3(0, 1, 0)],
    [pos.offset(1, 0, 0), new Vec3(-1, 0, 0)],
    [pos.offset(-1, 0, 0), new Vec3(1, 0, 0)],
    [pos.offset(0, 0, 1), new Vec3(0, 0, -1)],
    [pos.offset(0, 0, -1), new Vec3(0, 0, 1)],
    [pos.offset(0, 1, 0), new Vec3(0, -1, 0)]
  ];
  const place = (bot as unknown as { _genericPlace(reference: unknown, face: Vec3, options: Record<string, unknown>): Promise<unknown> })._genericPlace;
  let why = "nothing solid beside it to place against";
  for (const [at, face] of faces) {
    const reference = bot.blockAt(at);
    if (!reference || reference.boundingBox !== "block") continue;
    try {
      // The hooked place (vanilla.ts) refuses a face the eyes do not see, before any packet.
      await place.call(bot, reference, face, { forceLook: true, swingArm: "right" });
    } catch (error) {
      why = error instanceof Error ? error.message : String(error);
      continue;
    }
    const there = await waitFor(ctx, () => bot.blockAt(pos)?.boundingBox === "block", QUICK_PLACE_MS, 25);
    return there ? null : `no block there ${QUICK_PLACE_MS} ms after the click (refused: a box in the cell)`;
  }
  return why;
}

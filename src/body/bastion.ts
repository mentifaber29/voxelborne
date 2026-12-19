// Round 14e: the bastion remnants of the Nether, walked round generously. The owner, 2026-11-29 (translated): "he should
// not enter them but walk round them generously", and asked how: "a zone as for the outposts" (outpost.ts, round 7q). The
// second exception to the owner's rule of no areas barred after flights or deaths; the outposts are the first.
// Two full runs on snap-df303ec1 died that day to a single piglin brute by a bastion (docs/phases/14e.md, the world copies
// read offline):
//  - z13o-s4 (81.5 min, the warped forest beside the bastion of (-408..-353, -1023..-960), its middle (-381, -992)):
//    mc.pearlHunt walked the forest along the bastion's north wall; its blocks first came in sight at 79.3 min from
//    (-366, 69, -1033), 24 to 40 of them 26 to 37 off, the bot 44 from the middle. The hunt then took a stand 16 from them
//    and the model's goTo walked on along the wall; at 81.0 the brute whose home is (-394, 74, -1019), four blocks inside
//    the wall, came out 16 blocks for the bot at (-380, 75, -1027), 35 from the middle; the flights ran into the bastion
//    (to (-399, 69, -1009)) and it died at (-400, 71, -1022): 5 hits of 4.1, no blow back.
//  - z13p-s6 (108.9 min, the bastion of (97..152, 2576..2639), its middle (125, 2608)): mc.findFortress followed the pie
//    chart's chests (the bastion's) north through the rock; its blocks came in sight once from (129, 70, 2654) at 106.6
//    min (0 to 5 of them in one look, 7 in all, 19 to 22 off, the bot 46 from the middle), then not until 108.4 from
//    inside the bastion's box. The brute whose home is (136, 67, 2608) met the bot at (132, 67, 2608), 7 from the
//    middle; 5 hits, dead at (101, 64, 2613).
// Brutes are generated with the bastion and nowhere else, never respawn, keep to their home inside it and go for a player
// they see within 16 (their follow range), gold or not; their axe takes the shield down. A player who knows them keeps
// clear of the bastion's walls. The two world copies' ten brutes have their homes 11 to 30 from their bastion's middle:
// with their 16, 46 at the most, so BASTION_RADIUS is 48.
//
// So the body notes, in the Nether, what a player knows a bastion by: its blocks in sight (BASTION_BLOCKS, as the fortress
// search knew them; those within RUIN_NEAR of obsidian seen are a ruined portal's, which has some of the same bricks;
// those the bot placed are its own) and a piglin brute in sight (a bastion's only). An area with BLOCKS_SEEN of its blocks
// counted, a gilded blackstone (a bastion's only) or a brute is a bastion zone: BASTION_RADIUS (48) round the middle of
// what was seen, more when it was seen further out (to BASTION_RADIUS_MAX). A column: all heights. Then:
//  - the model is told once in plain words (a "bastion" event);
//  - mc.goTo into it is refused with the reason (api.ts), and from inside it deeper in, unless the model says it means to
//    go there ({bastion: true});
//  - the body's paths cost more inside it while the bot is outside (the pathfinder's step rule), and deeper in while the
//    bot is inside it: round it, not through;
//  - the fortress search (and so the warped forest search, its machinery) and the pearl hunt pick no floor or enderman in
//    it to walk to (from inside it: only those further out), their legs turn away from it, the pie chart's lead into it is
//    not followed; gatherFood's legs keep out of it and its prey in it is left;
//  - the flights pick their refuges outside it (reflexes.ts; from inside it further out).
// Unlike an outpost's, the zone usually forms with the bot inside it: both bastions came in sight from 19 to 37 blocks,
// inside 48 of what was seen. So every user's rule from inside is "out of it, not deeper", which an outpost's is not for
// the paths and goTo.
//
// Round 14l: the nether fortresses, once all the blaze rods are carried, a second kind of zone here. The owner, 2026-11-29
// (translated): "once he has all the blaze rods he should keep off fortresses like bastions". Before the rods
// are complete nothing changes: the fortress is the rods' place and is never given up (the owner's standing word); keep-off
// zones are otherwise the owner's no (the outposts, the bastions and this one the exceptions). z13v-s6 (snap-df303ec1,
// server 6, 129.9 min, "slain by Wither Skeleton" at (348, 64, -265); docs/phases/14l.md): the 7th rod came in the blaze
// cage at the spawner (332, 67, -213) of a fortress of bridges over the lava sea (its pieces x 274..414, z -287..-109); 25 s
// later mc.pearlHunt's search outward ran north from the spawner onto the bridges' crossing at (344, 64, -230) with three
// wither skeletons on it, and the flight from them ran east into the arm's dead end and back through them.
// A fortress is bridges and corridors over 100 to 200 blocks, not a body of 60 round a middle, so its zone has its own shape:
// the columns within FORTRESS_MARGIN of a fortress block seen (a wither skeleton's follow range of 16, and 8 for the bricks
// not seen yet), kept in cells FORTRESS_CELL across; each connected area of them is a zone, each of its cells with its depth:
// how near the fortress's blocks it lies (FORTRESS_MARGIN less the way to the nearest of them), for the danger is on them
// (wither skeletons spawn on its bricks and walk its bridges and halls). Seen: a fortress's blocks (FORTRESS_ZONE_BLOCKS; no
// bastion and no ruined portal holds any, the world copies' counts) in sight (the fortress watcher's look, the searches' look
// round; the open profile's findBlocks), not one the bot placed. Active only with FORTRESS_ZONE_RODS rods carried (the stage
// counter's count, netherExit.ts's: powder and eyes count back), never in the fortress's own calls (mc.findFortress for the
// fortress, mc.findSpawner, mc.blazeCage: withFortressAllowed, api.ts; the fortress search's own target), and with the knob
// `fortress` off. Then each user of the bastion zone keeps out of it as of a bastion's: goTo refused unless {fortress: true},
// the paths, the hunt's search, stands and forests, gatherFood, the flights; from inside "out, not deeper" by its depth: a
// heading out comes no nearer its blocks on its way (DEEPER_BY) and ends out of it (or half its length further out), a place to
// walk to is outside it or DEEPER_BY further from its blocks (no cone: the depth is the blocks', not a middle seen from one
// side). Measured by the depth to its edge instead (the offline check of z13v-s6's sightings, the record), the straight run
// north from the spawner was a way "out" (to the lava sea west of the north-south bridge) across the bridges' crossing where
// the three wither skeletons stood.
// The owner's design (2026-11-30, translated: "he should simply leave the fortress and the spawner quite normally, as before,
// nothing complicated; the zone need not act at once ... a small cooloff of 5 minutes or so until he is outside"): with all
// the rods carried a fortress's zone acts once the bot is out of it or fortressZoneKnobs.cooloffMs after the rods were
// complete, whichever comes first (fortressZonesOn); meanwhile the hunt leaves the fortress first by the plain walk to the
// nearest place outside (pearlHunt.ts fortressLeaveKnobs, fortressCooling here). The round's first version (the zone at once,
// the search's walk out of it, the bricks' step cost from inside) stays behind its knobs for the server test's arm "now".
//
// Round 14r: a nether portal in a zone is not blocked. The owner, 2026-11-30 (translated): "and a portal that lies in a no-go
// zone should not be blocked". z14e-s5 (the line d64ef2a1, server 5, 152.5 min; docs/phases/14r.md): the game made the bot's
// arrival portal at (1320..1321, 66..68, 534) in a fortress's east-west corridor; with all the rods 14l's zone of that fortress
// (its middle (1324, 513), its cells 119 round it) held the portal. With 8 rods and 15 pearls the model's mc.goTo({ x: 1321,
// y: 66, z: 534 }) home from (1329.5, 57, 329.4) was refused as a walk into the fortress; with {fortress: true} it walked. So
// a walk to a nether portal is one meant into the zones the portal lies in (every zone seen, acting or not): mc.goTo to the
// visit's portal (warpedForest.ts netherPortalOf, api.ts: within AT_PORTAL of its cell) is not refused for them and walks
// with their rules off, as with {bastion: true} or {fortress: true}; the pearl hunt's way back to its portal and
// mc.enterPortal's step into a portal (portal.ts) walk so too (withPortalZonesOff). Everything else keeps out as before (the
// hunt's search, gatherFood, the flights). The knob portalZoneKnobs.open (off: the line).
//
// Round 15k: the ancient cities of the overworld, a third kind of zone here (ancientCity.ts: the owner's word of 2026-12-01,
// the sightings, the rule and its radius). In the overworld bastionZones gives the cities' zones (their own knob,
// ancientCityKnobs.zone): a circle as a bastion's, and a top: a point higher than the zone's top is outside it (a walk at the
// surface over a city is no walk into it; a point with no height is the column). Every user of the bastion zones keeps out of
// them as of a bastion's (goTo refused unless {city: true}, from inside any goal in it: walkInto; the paths, the flights,
// gatherFood's and the hunt's hooks), and the
// overworld's searches through outOfCities and cityAhead (mc.exploreCave's stands, mc.findStronghold's stands, doors and
// tunnels, mc.stripMine's tunnel).
//
// Round 19e: FOOD OUT locks a fortress as all the rods do (docs/phases/19e.md). z19g-s8 (snap-e8efd24d, server 8, 243.6 min,
// "fireballed by Blaze" at (-803, 58, 562), full iron, 1 rod, 16 pearls, no food): the blaze cage at the spawner (-818, 58, 516)
// stopped for food at 233.9 ("7 meals left, 8 kept for the way out and back to the portal", 161 blocks) and left the cage; the
// model's mc.goTo to the portal at (-682, 71, 598) walked east along the bridge, was cut by magma cubes three times, the model
// made its own detour into the fortress's middle (mc.goTo({x: -790, y: 55, z: 530}), 234.7), and from there its walk to the
// portal ran past the fortress's second spawner (-805, 58, 560), where it stayed: 23 programs cut from the FOOD OUT to the death
// (the spawner's blazes above all: 11 defends, 7 break-offs, 6 guards), the 7 meals eaten (the last at 240.9), the break-off's
// walls healing nothing with no food; a fireball at 6.1. The fortress zone (14l) acted only with all the rods carried. The owner, 2026-12-03 (translated): "At FOOD OUT he leaves
// the fortress as fast as possible, as when he has all the blaze rods, without seeking fights, and the fortress is then locked.
// But make sure it does not stay locked when he comes back into the Nether later with more food." So (fortressFoodKnobs):
//  - `lock`: FOOD OUT (netherOut.ts outLatched: this visit's meals under the mark of the way back, latched; null once Nether
//    food brings them back over it, and on the next visit) makes the fortress zones active as the rods do, with 14l's cooloff
//    (acting once the bot is out of the fortress, or 5 minutes on), its words its own (fortressZoneText, fortressRefusal);
//    lifted when the meals are back over the mark (the zone off, told anew at the next lock).
//  - `refuse`: at FOOD OUT, from inside the fortress while its zone does not act yet, a walk of the model's deeper into it or on
//    along it (walkInto from inside: a goal by its blocks 12 or more off) is refused as from inside an acting zone, out first:
//    the run's detour, from where the walk to the portal went past the second spawner (the drill: the line 3 of 4 by it, out at
//    168 to 391 s with 3 to 7 meals; refused, the walk on out along the bridge at 39 to 42 s with 7, no fight).
//  - `leave` (off): mc.goTo from inside to a place outside walks out of the fortress first, the hunt's walk out with all the rods
//    (pearlHunt.ts leaveFortress: GoalOutOfZones, the nearest place outside the fortress seen), and the hunt's own at FOOD OUT.
//    Measured on the run's place (fortressFood19e.itest.ts) it led into the fortress's parts the eyes had not seen: from where
//    the run's detour ended the nearest edge of what was seen lay 25 west of the second spawner, and as the bot walked there it
//    saw more of the fortress and the edge moved on (3 reps: one death by the spawner, two never out in 300 s); from the bridge,
//    the detour refused, 4 of 4 by the spawner (3.6 to 4.1 off), out at 238 to 355 s with 4 to 6 meals, where the plain walk
//    was out along the bridge at 39 to 42 s with all 7. Off until the owner's word.
// FORTRESS19E=off: the line (all off); FORTRESS19E=leave: all on.
//
// Round zone1: out of a bastion's zone at once (docs/phases/zone1.md). The owner, 2026-12-08 (translated): "when he as good as
// spawns in such a no-go zone, at the world's spawn at the start of an End run or when he goes into the Nether and the portal is
// by a bastion, does he leave it at once? ... he should leave such areas as fast as possible, directly". Before it nothing walked
// the bot out of a bastion's zone: from inside every rule was "not deeper" (goTo, the paths, the searches, the flights), and a
// bot that arrived through a portal in one, or saw one form round it, stayed and worked where it stood. Now
// (zoneLeaveKnobs.bastion, outpost.ts; ZONE1=off the line) the reflex leave_bastion (reflexes.ts, beside 7q's leave_outpost)
// walks it out as soon as it knows itself in a bastion's zone (bastionLeaveWanted): the pathfinder's way to the nearest place
// BASTION_LEAVE_PAST past its edge (GoalOutOfZones: straight away from its middle, the brutes' homes being 11 to 30 from it), the
// bot's own walk (it digs and climbs as any walk, and places no block: a reaction's blocks are clean_up's to dig back), stopped
// at low health. Not before what saves a life, the flights and a fight at hand (LEAVE_AT_HAND; a brute within 6 is run from
// first), not at low health (21b's heal hold and the flights, whose refuges are outside the zone already), not while
// mc.enterPortal runs (the arrival's gold, lava cover and step out of the portal come first: arrival.ts), not within
// MEANT_HOLD_MS of a walk the model meant into it while the bot stays within MEANT_HOLD_NEAR of where it ended (goTo's {bastion:
// true}, and 14r's walk to the portal, withPortalZonesOff: a walk back to the portal is meant, and the step in follows it), and
// not again within BASTION_LEAVE_AGAIN_MS of a walk out that did not get out. Only a bastion's: a fortress's after the rods (14l)
// is left by the hunt's own walk and its cooloff, the owner's design, and an ancient city's (15k) lies in the deep dark, where a
// walk of a hundred blocks across the sculk is the shriekers' (16f's leave of their reach stays). And for ARRIVAL_LOOK_MS after
// coming into the Nether the watcher looks for a bastion's blocks with the searches' look round (zoneLeaveKnobs.arrivalLook), so
// that a bastion by the arrival portal is known before the model's first program looks round.
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Vec3 } from "vec3";
import { rodsOf } from "../core/runItems";
import { cityRefusal, cityZoneText, cityZones } from "./ancientCity";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { callsInFlight } from "./calls";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";
import { sectionsThatMayHold } from "./findBlocks";
import { runGoal } from "./nav";
import { LEAVE_AT_HAND, meantHolds, zoneLeaveKnobs } from "./outpost";
import { outLatched } from "./netherOut";
import { inSightOnly, perceptionOf } from "./perception";
import { placedAt, placedBlocks } from "./placed";
import { cachedVisibleSurface, entityInSight, eyePosition, viewDistance, visibleSurfaceOf } from "./sight";

/** The knobs: each of the zone's users on or off (the server test measures the line, all off, against the fix). */
export const bastionKnobs = {
  /** The zones at all (off: no zone, nothing noted is used). */
  zone: true,
  /** mc.goTo's refusal (api.ts). */
  goTo: true,
  /** The pathfinder's step cost. */
  paths: true,
  /** The fortress search's picks, legs and leads (fortressSearch.ts), the warped forest search's with it. */
  search: true,
  /** The pearl hunt's walks (pearlHunt.ts). */
  hunt: true,
  /** gatherFood's legs and prey (gatherFood.ts). */
  food: true,
  /** The flights' refuges (reflexes.ts). */
  flights: true,
  /** 14l: the fortress zones at all (once all the rods are carried); the users' knobs above are theirs too. */
  fortress: true
};

/** 14l: the fortress zones' own knobs (bastionKnobs.fortress switches them at all). */
export const fortressZoneKnobs = {
  /**
   * The owner's word (2026-11-30): with all the rods carried the fortress zones act only once the bot is outside the fortress
   * (outside every fortress zone's cells) or this long after the rods were complete, whichever comes first; the bot leaves
   * the spawner and the fortress the plain way meanwhile (pearlHunt.ts fortressLeaveKnobs). 0: at once (the round's first
   * version).
   */
  cooloffMs: 300_000,
  /**
   * The round's first version: from inside a fortress's zone a path's step on its blocks more than DEEPER_BY from the bot
   * costs STEP_COST (insideStepCost). Off since the owner's design (the zone acts once the bot is out); the drill's arm "now".
   */
  insideCost: false
};

/**
 * 19e (z19g-s8, the owner's word of 2026-12-03; see the file's head): `lock`, FOOD OUT (netherOut.ts outLatched) makes the
 * fortress zones active as all the rods do, with the same cooloff, until the meals are back over the mark (or the next visit);
 * `refuse`, at FOOD OUT from inside a fortress whose zone does not act yet mc.goTo deeper into it or on along it is refused
 * (fortressFoodCooling, refuseIntoBastion); `leave` (off: see the file's head), mc.goTo to a place outside walks out of it first
 * (fortressFoodLeaving, api.ts) and the hunt does at FOOD OUT too. FORTRESS19E=off: the line (all off); "leave": all on.
 */
export const fortressFoodKnobs = { lock: process.env.FORTRESS19E !== "off", refuse: process.env.FORTRESS19E !== "off", leave: process.env.FORTRESS19E === "leave" };

/** 19e: why the fortress zones are locked: all the rods carried, or FOOD OUT (the meals under the mark of the way back). */
export type FortressLock = "rods" | "food";

/** A bastion's blocks: the fortress search's list (fortressSearch.ts). Only bastions and the Nether's ruined portals have them. */
export const BASTION_BLOCKS: ReadonlySet<string> = new Set(["polished_blackstone_bricks", "cracked_polished_blackstone_bricks", "gilded_blackstone", "chiseled_polished_blackstone"]);
/** Of them only a bastion's: a ruined portal's bricks are stone bricks made blackstone, never gilded. */
export const BASTION_ONLY = "gilded_blackstone";
/** A ruined portal's frame: a bastion has none of it. */
export const RUIN_BLOCKS: ReadonlySet<string> = new Set(["obsidian", "crying_obsidian"]);
/** Kept clear of a bastion's middle by this at least, and at most this when it was seen further out. */
export const BASTION_RADIUS = 48;
export const BASTION_RADIUS_MAX = 64;
/** What was seen this near an area's middle is of that area (a bastion is 48 to 76 across; two stand 64 or more apart). */
export const SAME_AREA = 80;
/**
 * This many of a bastion's blocks counted in one area make a zone. z13p-s6's bastion came in sight from outside once, from
 * (129, 70, 2654): one look saw 0, 4 or 5 of its bricks by where in the cell the eyes were (7 over five places in it); the
 * run's first look at z13o-s4's saw 24 to 40. A Nether ruined portal holds some (z13p-s6's world: 11 in all) but with its
 * obsidian beside them (RUIN_NEAR); the bot's own placed blocks are not counted.
 */
export const BLOCKS_SEEN = 4;
/** A bastion's block this near obsidian or crying obsidian seen is a ruined portal's, not counted. */
export const RUIN_NEAR = 8;
/** Brutes in sight this near are noted (three times their follow range). */
export const BRUTES_WITHIN = 48;
/** From inside a zone: a place nearer its middle than the bot by more than this is deeper in. */
export const DEEPER_BY = 4;
/**
 * From inside a zone: a way out is within 60 degrees of straight away from its middle (the cosine). The middle is what was
 * seen, a wall's face toward the bot: in z13p-s6's place (the server test, the fix's first rep) the search's leg turned
 * from north to north-west, "out" by the distance from that middle, and walked along the wall into the bastion's west half.
 */
export const OUT_CONE = 0.5;
/** mc.goTo from inside a zone: refused to a goal nearer its middle than the bot by more than this. */
export const GOAL_DEEPER_BY = 12;
/** A path's step inside a zone the bot is outside of (deeper in, from inside) costs this much more (the pathfinder's own step is 1). */
export const STEP_COST = 3;
/** The brutes looked for this often; the blocks this often at the least (longer when a look costs more: 50 times its time). */
export const LOOK_MS = 1000;
export const BLOCK_LOOK_MS = 4000;
/** The blocks' look's rays (warpedForest.ts's own look: about 2.6 degrees apart), its reach the view's. */
export const BLOCK_LOOK_RAYS = 6000;
/**
 * zone1 (zoneLeaveKnobs.arrivalLook): for this long after coming into the Nether the blocks' look has ARRIVAL_LOOK_RAYS, the
 * searches' look round (sight.ts visibleSurface's). From the drill's arrival portal 44 from a bastion's middle the watcher's
 * 6,000 rays saw 1 of its bricks for 17 s, until the pearl hunt's look round of 20,000 saw 5 (a zone at 4) at 21 s; with
 * 20,000 the watcher's own look saw 6 at 4 s. A look cost 2 to 8 ms either way there.
 */
export const ARRIVAL_LOOK_MS = 30_000;
export const ARRIVAL_LOOK_RAYS = 20_000;
/** The most blocks kept (a bastion shows thousands): beyond it a new one only where none is kept within 4. */
export const MAX_SIGNS = 4096;
export const MAX_RUINS = 512;

/** 14l: a fortress's blocks (fortressSearch.ts FORTRESS_BLOCKS): no bastion and no Nether ruined portal holds any of them. */
export const FORTRESS_ZONE_BLOCKS: ReadonlySet<string> = new Set(["nether_bricks", "nether_brick_fence", "nether_brick_stairs", "nether_brick_slab", "nether_brick_wall"]);
/** 14l: the rods that make the fortress zones active (warpedForest.ts RODS_WANTED, not imported: its imports come back here). */
export const FORTRESS_ZONE_RODS = 7;
/** 14l: the columns are kept in cells this many across. */
export const FORTRESS_CELL = 4;
/** 14l: a fortress's zone: the columns within this of its blocks seen (a wither skeleton's follow range 16, and 8 for its bricks not seen yet). */
export const FORTRESS_MARGIN = 24;
/** 14l: the most cells of a fortress's blocks kept (a fortress of 140 by 180 has about 1,600), and of its blocks counted each once. */
export const MAX_FORTRESS_CELLS = 8192;
export const MAX_FORTRESS_BRICKS = 16384;
/** 14l: the open profile's look for a fortress's blocks (findBlocks through walls, as that profile's every look). */
export const FORTRESS_FIND_RANGE = 64;
export const FORTRESS_FIND_COUNT = 512;

export interface BruteSighting {
  id: number;
  x: number;
  y: number;
  z: number;
  /** Epoch ms of its first sighting. */
  at: number;
}

export interface BastionSign {
  x: number;
  y: number;
  z: number;
  /** The block's name. */
  what: string;
  /** Epoch ms of its first sighting. */
  at?: number;
}

export interface BastionZone {
  /** 14l: a fortress's zone (the cells round its blocks seen); 15k an ancient city's (a circle up to its top); a bastion's (the circle round what was seen) when absent. */
  kind?: "fortress" | "city";
  x: number;
  z: number;
  /** A bastion's radius; 14l, a fortress's: how far its cells reach from its middle (for the words). */
  radius: number;
  /** Brutes met in it (distinct), its blocks counted, a gilded blackstone among them. */
  brutes: number;
  blocks: number;
  gilded: boolean;
  /** The first sighting's epoch ms. */
  since: number;
  /** 14l, a fortress's: its column cells (cellKey) with their depth and way out. */
  cells?: ReadonlyMap<number, ZoneCell>;
  /** 15k, an ancient city's: a point higher than this is outside it; the shriekers and wardens seen in it (`gilded`: its reinforced deepslate seen). */
  top?: number;
  /** 15k, the deep dark's shriekers' (ancientCityKnobs.deepDark, `deep`): a point lower than this is outside it too. */
  bottom?: number;
  deep?: boolean;
  shriekers?: number;
  wardens?: number;
  /**
   * 16f, a sculk shrieker's reach while its warnings are up (deepDark.ts): the height of its middle; a point with a height is in
   * it by its way to the middle through the air (a ball), one without by the way across.
   */
  ball?: number;
  /** 16f: the warning level and the minutes until it is down (the words). */
  warned?: { level: number; minutes: number };
}

/** 14l: a cell (FORTRESS_CELL columns across) where a fortress's blocks were seen: how many, the first one's epoch ms. */
export interface FortressCell {
  cx: number;
  cz: number;
  n: number;
  at: number;
}

/**
 * 14l: a cell of a fortress's zone: its depth (FORTRESS_MARGIN less the way from its middle to the nearest cell of the
 * fortress's blocks seen) and that cell's middle; `e` its way to the zone's edge (to the middle of the nearest cell outside),
 * `ox`, `oz` that cell's middle.
 */
export interface ZoneCell {
  d: number;
  bx: number;
  bz: number;
  e: number;
  ox: number;
  oz: number;
}

type P = { x: number; y?: number; z: number };

// ---- pure: the zones from what was seen ----------------------------------------------------------------------

/** The unit vector (x, z) of a compass index, 0 north, clockwise (fortressSearch.ts's headingVector, outpost.ts's). */
function headingVector(index: number): { x: number; z: number } {
  const angle = ((((index % 8) + 8) % 8) * Math.PI) / 4;
  return { x: Math.round(Math.sin(angle) * 1e6) / 1e6 + 0, z: Math.round(-Math.cos(angle) * 1e6) / 1e6 + 0 };
}

const flat = (a: P, b: P): number => Math.hypot(a.x - b.x, a.z - b.z);

/** The signs not of a ruined portal: none within RUIN_NEAR of a ruin's block seen. Pure. */
export function notRuins(signs: readonly BastionSign[], ruins: readonly Vec3Like[]): BastionSign[] {
  if (ruins.length === 0) return [...signs];
  const key = (x: number, y: number, z: number): string => `${Math.floor(x / RUIN_NEAR)},${Math.floor(y / RUIN_NEAR)},${Math.floor(z / RUIN_NEAR)}`;
  const grid = new Map<string, Vec3Like[]>();
  for (const r of ruins) {
    const k = key(r.x, r.y, r.z);
    const list = grid.get(k);
    if (list) list.push(r);
    else grid.set(k, [r]);
  }
  return signs.filter((s) => {
    const gx = Math.floor(s.x / RUIN_NEAR);
    const gy = Math.floor(s.y / RUIN_NEAR);
    const gz = Math.floor(s.z / RUIN_NEAR);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          const list = grid.get(`${gx + dx},${gy + dy},${gz + dz}`);
          if (list?.some((r) => Math.hypot(r.x - s.x, r.y - s.y, r.z - s.z) <= RUIN_NEAR)) return false;
        }
    return true;
  });
}

interface Area {
  brutes: BruteSighting[];
  signs: BastionSign[];
  sx: number;
  sz: number;
  n: number;
}

/**
 * The bastion zones (pure, for the tests): the brutes' first sightings and the blocks seen (a ruined portal's left out:
 * notRuins), as areas of SAME_AREA round their middles; an area is a zone with a brute, a gilded blackstone or
 * BLOCKS_SEEN of the blocks. Its middle the mean of what was seen; its radius BASTION_RADIUS, or the farthest of them
 * from the middle and 8 more, up to BASTION_RADIUS_MAX.
 */
export function zonesOf(brutes: readonly BruteSighting[], signs: readonly BastionSign[], ruins: readonly Vec3Like[] = [], now = Date.now()): BastionZone[] {
  const areas: Area[] = [];
  const add = (p: P, put: (a: Area) => void): void => {
    let best: Area | null = null;
    let bestD = Infinity;
    for (const a of areas) {
      const d = Math.hypot(a.sx / a.n - p.x, a.sz / a.n - p.z);
      if (d <= SAME_AREA && d < bestD) {
        best = a;
        bestD = d;
      }
    }
    if (!best) areas.push((best = { brutes: [], signs: [], sx: 0, sz: 0, n: 0 }));
    put(best);
    best.sx += p.x;
    best.sz += p.z;
    best.n += 1;
  };
  for (const b of [...brutes].sort((a, c) => a.at - c.at)) add(b, (a) => a.brutes.push(b));
  for (const s of notRuins(signs, ruins)) add(s, (a) => a.signs.push(s));
  const out: BastionZone[] = [];
  for (const a of areas) {
    const ids = new Set(a.brutes.map((b) => b.id));
    const gilded = a.signs.some((s) => s.what === BASTION_ONLY);
    if (ids.size === 0 && !gilded && a.signs.length < BLOCKS_SEEN) continue;
    const mx = a.sx / a.n;
    const mz = a.sz / a.n;
    let far = 0;
    for (const p of [...a.brutes, ...a.signs]) far = Math.max(far, Math.hypot(p.x - mx, p.z - mz));
    const times = [...a.brutes.map((b) => b.at), ...a.signs.map((s) => s.at ?? now)];
    out.push({
      x: Math.round(mx),
      z: Math.round(mz),
      radius: Math.round(Math.min(BASTION_RADIUS_MAX, Math.max(BASTION_RADIUS, far + 8))),
      brutes: ids.size,
      blocks: a.signs.length,
      gilded,
      since: Math.min(now, ...times)
    });
  }
  return out;
}

/** 14l: the cell of a column (FORTRESS_CELL across). Pure. */
export const cellOf = (v: number): number => Math.floor(v / FORTRESS_CELL);
/** 14l: a cell's key (numbers: the paths ask it of every step). Pure. */
export const cellKey = (cx: number, cz: number): number => cx * 16777216 + cz;

function zoneCellAt(zone: BastionZone, p: P): ZoneCell | undefined {
  return zone.cells?.get(cellKey(cellOf(p.x), cellOf(p.z)));
}

/** 15k: `p` over an ancient city zone's top or under a deep dark zone's bottom (a point with no height never is). Pure. */
function overTop(zone: BastionZone, p: P): boolean {
  if (typeof p.y !== "number") return false;
  return (zone.top !== undefined && p.y > zone.top) || (zone.bottom !== undefined && p.y < zone.bottom);
}

/** 16f: the way from a zone's middle: through the air for a shrieker's reach (`ball`) and a point with a height, else across. Pure. */
function fromMiddle(zone: BastionZone, p: P): number {
  return zone.ball !== undefined && typeof p.y === "number" ? Math.hypot(p.x - zone.x, p.y - zone.ball, p.z - zone.z) : flat(p, zone);
}

/** A point in a zone: a bastion's within its radius across, 14l a fortress's in one of its cells (a column: every height), 15k an ancient city's within its radius up to its top; 16f a shrieker's reach within its radius through the air. */
export function inZone(zone: BastionZone, p: P): boolean {
  if (zone.kind === "fortress") return zoneCellAt(zone, p) !== undefined;
  return fromMiddle(zone, p) <= zone.radius && !overTop(zone, p);
}

/** 14l: how deep in a zone `p` lies: blocks from its edge (a bastion's), or FORTRESS_MARGIN less the way to its nearest block seen (a fortress's); under 0 outside. Pure. */
export function depthIn(zone: BastionZone, p: P): number {
  // 15k: over an ancient city's top, outside it.
  if (zone.kind !== "fortress") return overTop(zone, p) ? Math.min(-1, zone.radius - fromMiddle(zone, p)) : zone.radius - fromMiddle(zone, p);
  return zoneCellAt(zone, p)?.d ?? -1;
}

/** 14l: the way out of a zone from `p` (a unit vector): straight away from a bastion's middle, or from a fortress's nearest block seen; null on it or outside. Pure. */
export function wayOut(zone: BastionZone, p: P): { x: number; z: number } | null {
  let to: { x: number; z: number } | null;
  if (zone.kind === "fortress") {
    const c = zoneCellAt(zone, p);
    to = c ? { x: p.x - c.bx, z: p.z - c.bz } : null;
  } else to = { x: p.x - zone.x, z: p.z - zone.z };
  if (!to) return null;
  const d = Math.hypot(to.x, to.z);
  return d < 1 ? null : { x: to.x / d, z: to.z / d };
}

/**
 * 14l: the fortress zones (pure, for the tests): the columns within FORTRESS_MARGIN of the cells where its blocks were seen
 * (a cell's middle within the margin of the brick cell's square), each with its depth (the margin less that way to the
 * nearest) and the nearest brick cell's middle; each connected area of them (8 neighbours) a zone, its middle the brick
 * cells' mean, its `radius` the farthest of its cells from that.
 */
export function fortressZonesOf(bricks: readonly FortressCell[], now = Date.now()): BastionZone[] {
  if (bricks.length === 0) return [];
  const C = FORTRESS_CELL;
  const reach = Math.ceil(FORTRESS_MARGIN / C);
  const zone = new Map<number, { cx: number; cz: number; gap: number; bx: number; bz: number }>();
  const brickAt = new Map<number, FortressCell>();
  for (const b of bricks) {
    brickAt.set(cellKey(b.cx, b.cz), b);
    for (let dx = -reach; dx <= reach; dx++) {
      for (let dz = -reach; dz <= reach; dz++) {
        const gap = Math.hypot(Math.max(0, Math.abs(dx) * C - C / 2), Math.max(0, Math.abs(dz) * C - C / 2));
        if (gap > FORTRESS_MARGIN) continue;
        const k = cellKey(b.cx + dx, b.cz + dz);
        const was = zone.get(k);
        if (!was) zone.set(k, { cx: b.cx + dx, cz: b.cz + dz, gap, bx: (b.cx + 0.5) * C, bz: (b.cz + 0.5) * C });
        else if (gap < was.gap) Object.assign(was, { gap, bx: (b.cx + 0.5) * C, bz: (b.cz + 0.5) * C });
      }
    }
  }
  const done = new Set<number>();
  const out: BastionZone[] = [];
  for (const [k0, c0] of zone) {
    if (done.has(k0)) continue;
    // The connected area (8 neighbours).
    const cells = new Map<number, ZoneCell>();
    const area: Array<{ cx: number; cz: number }> = [];
    const queue = [c0];
    done.add(k0);
    let bx = 0, bz = 0, nb = 0, blocks = 0, since = now;
    while (queue.length > 0) {
      const c = queue.pop()!;
      cells.set(cellKey(c.cx, c.cz), { d: FORTRESS_MARGIN - c.gap, bx: c.bx, bz: c.bz, e: 0, ox: 0, oz: 0 });
      area.push(c);
      const b = brickAt.get(cellKey(c.cx, c.cz));
      if (b) {
        bx += (b.cx + 0.5) * C;
        bz += (b.cz + 0.5) * C;
        nb++;
        blocks += b.n;
        since = Math.min(since, b.at);
      }
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const k = cellKey(c.cx + dx, c.cz + dz);
          const n = zone.get(k);
          if (n && !done.has(k)) {
            done.add(k);
            queue.push(n);
          }
        }
      }
    }
    edgeWays(area, cells);
    const mx = bx / nb;
    const mz = bz / nb;
    let far = 0;
    for (const k of cells.keys()) {
      const cz = ((k % 16777216) + 16777216 + 8388608) % 16777216 - 8388608;
      const cx = (k - cz) / 16777216;
      far = Math.max(far, Math.hypot((cx + 0.5) * C - mx, (cz + 0.5) * C - mz) + C / 2);
    }
    out.push({ kind: "fortress", x: Math.round(mx), z: Math.round(mz), radius: Math.round(far), brutes: 0, blocks, gilded: false, since, cells });
  }
  return out;
}

/**
 * 14l: each cell's way to the edge of its area (`e`, blocks between middles to the nearest cell outside): a distance
 * transform over the area's box and a ring outside it (8SSEDT's two passes, the nearest outside cell carried).
 */
function edgeWays(area: ReadonlyArray<{ cx: number; cz: number }>, cells: Map<number, ZoneCell>): void {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const c of area) {
    x0 = Math.min(x0, c.cx);
    x1 = Math.max(x1, c.cx);
    z0 = Math.min(z0, c.cz);
    z1 = Math.max(z1, c.cz);
  }
  const gx = x0 - 1;
  const gz = z0 - 1;
  const w = x1 - x0 + 3;
  const h = z1 - z0 + 3;
  const sx = new Int32Array(w * h);
  const sz = new Int32Array(w * h);
  const d2 = new Float64Array(w * h).fill(0);
  for (let iz = 0; iz < h; iz++) for (let ix = 0; ix < w; ix++) {
    sx[iz * w + ix] = ix;
    sz[iz * w + ix] = iz;
  }
  for (const c of area) d2[(c.cz - gz) * w + (c.cx - gx)] = Infinity;
  const relax = (i: number, ix: number, iz: number, j: number): void => {
    if (d2[j] === Infinity) return;
    const dd = (ix - sx[j]) ** 2 + (iz - sz[j]) ** 2;
    if (dd < d2[i]) {
      d2[i] = dd;
      sx[i] = sx[j];
      sz[i] = sz[j];
    }
  };
  for (let iz = 0; iz < h; iz++) {
    for (let ix = 0; ix < w; ix++) {
      const i = iz * w + ix;
      if (ix > 0) relax(i, ix, iz, i - 1);
      if (iz > 0) {
        relax(i, ix, iz, i - w);
        if (ix > 0) relax(i, ix, iz, i - w - 1);
        if (ix < w - 1) relax(i, ix, iz, i - w + 1);
      }
    }
    for (let ix = w - 2; ix >= 0; ix--) relax(iz * w + ix, ix, iz, iz * w + ix + 1);
  }
  for (let iz = h - 1; iz >= 0; iz--) {
    for (let ix = w - 1; ix >= 0; ix--) {
      const i = iz * w + ix;
      if (ix < w - 1) relax(i, ix, iz, i + 1);
      if (iz < h - 1) {
        relax(i, ix, iz, i + w);
        if (ix < w - 1) relax(i, ix, iz, i + w + 1);
        if (ix > 0) relax(i, ix, iz, i + w - 1);
      }
    }
    for (let ix = 1; ix < w; ix++) relax(iz * w + ix, ix, iz, iz * w + ix - 1);
  }
  for (const c of area) {
    const cell = cells.get(cellKey(c.cx, c.cz));
    if (!cell) continue;
    const i = (c.cz - gz) * w + (c.cx - gx);
    cell.e = Math.sqrt(d2[i]) * FORTRESS_CELL;
    cell.ox = (sx[i] + gx + 0.5) * FORTRESS_CELL;
    cell.oz = (sz[i] + gz + 0.5) * FORTRESS_CELL;
  }
}

/** 14l: a point's way to the edge of the zone it is in (a bastion's: its radius less the way to its middle); 0 outside. Pure. */
export function edgeWayIn(zone: BastionZone, p: P): number {
  if (zone.kind !== "fortress") return Math.max(0, zone.radius - flat(p, zone));
  return zoneCellAt(zone, p)?.e ?? 0;
}

/** The zone `p` is in, or null. */
export function zoneAt(zones: readonly BastionZone[], p: P): BastionZone | null {
  return zones.find((z) => inZone(z, p)) ?? null;
}

/** From inside `zone` at `here`: `p` deeper in than the bot by more than `by` (a bastion's: nearer its middle; 14l a fortress's: further from its way out). Pure. */
export function deeperIn(zone: BastionZone, here: P, p: P, by = DEEPER_BY): boolean {
  return depthIn(zone, p) > depthIn(zone, here) + by;
}

/**
 * 14l: from inside a fortress's zone, a heading out of it: no nearer its blocks on the way than DEEPER_BY, onto a cell of them
 * no further on than that (off the one it stands on), and out of it on the way or its end half the length further from them. Pure.
 */
function fortressHeadingOut(zone: BastionZone, here: P, v: { x: number; z: number }, length: number): boolean {
  const d = depthIn(zone, here);
  for (let t = 4; t <= length; t += 4) {
    const p = { x: here.x + v.x * t, z: here.z + v.z * t };
    if (!inZone(zone, p)) return true;
    const dp = depthIn(zone, p);
    if (dp > d + DEEPER_BY || (dp >= FORTRESS_MARGIN && t > DEEPER_BY)) return false;
  }
  return depthIn(zone, { x: here.x + v.x * length, z: here.z + v.z * length }) <= d - length / 2;
}

/**
 * The compass headings (0 north, clockwise) a walk of `length` from `here` should not take (pure, outpost.ts's rule):
 * from outside a zone, any that comes into one on the way; from inside one, any more than 60 degrees off straight away
 * from its middle (OUT_CONE), or that does not end at least half the length further from it. 14l, from inside a fortress's:
 * any that is no way out (fortressHeadingOut); when none is, all but those with the least of its blocks on the way (the
 * quickest off them: never every heading shut, the owner's never stand idle).
 */
export function headingsIntoZones(zones: readonly BastionZone[], here: P, length: number): Set<number> {
  const blocked = new Set<number>();
  if (zones.length === 0) return blocked;
  const inside = zoneAt(zones, here);
  if (inside?.kind === "fortress") return fortressHeadingsShut(zones, inside, here, length);
  for (let i = 0; i < 8; i++) {
    const v = headingVector(i);
    if (inside) {
      const d = flat(here, inside);
      const outward = d < 1 ? 0 : (v.x * (here.x - inside.x) + v.z * (here.z - inside.z)) / d;
      const end = { x: here.x + v.x * length, z: here.z + v.z * length };
      if ((d >= 1 && outward < OUT_CONE) || flat(end, inside) < d + length / 2) blocked.add(i);
      else if (zones.some((z) => z !== inside && headingMeets(z, here, v, length))) blocked.add(i);
      continue;
    }
    if (zones.some((z) => headingMeets(z, here, v, length))) blocked.add(i);
  }
  return blocked;
}

/** 14l: the headings shut from inside a fortress's zone (headingsIntoZones). Pure. */
function fortressHeadingsShut(zones: readonly BastionZone[], inside: BastionZone, here: P, length: number): Set<number> {
  const blocked = new Set<number>();
  const onBlocks: number[] = [];
  for (let i = 0; i < 8; i++) {
    const v = headingVector(i);
    let n = 0;
    for (let t = 4; t <= length; t += 4) if (depthIn(inside, { x: here.x + v.x * t, z: here.z + v.z * t }) >= FORTRESS_MARGIN) n++;
    onBlocks.push(n);
    if (!fortressHeadingOut(inside, here, v, length) || zones.some((z) => z !== inside && headingMeets(z, here, v, length))) blocked.add(i);
  }
  if (blocked.size < 8) return blocked;
  const least = Math.min(...onBlocks);
  return new Set([0, 1, 2, 3, 4, 5, 6, 7].filter((i) => onBlocks[i] > least));
}

function headingMeets(zone: BastionZone, here: P, v: { x: number; z: number }, length: number): boolean {
  // 15k: at the walk's own height (a leg at the surface passes over an ancient city's zone).
  for (let t = 4; t <= length + 8; t += 4) if (inZone(zone, { x: here.x + v.x * t, ...(typeof here.y === "number" ? { y: here.y } : {}), z: here.z + v.z * t })) return true;
  return false;
}

/**
 * Of the places a walk may go to, those it may (pure): outside every zone; from inside one also those in it further from
 * its middle than the bot by DEEPER_BY or more and within OUT_CONE of straight away from it. May be none (the searches then
 * go another way). The way to a place outside is the paths' (their step cost from inside: not deeper).
 */
export function keepOut<T extends P>(zones: readonly BastionZone[], cells: readonly T[], here: P, offset = 0): T[] {
  if (zones.length === 0) return [...cells];
  const inside = zoneAt(zones, here);
  return cells.filter((c) => {
    // 15k: with its height (an ancient city's zone ends at its top; a bastion's and a fortress's are columns).
    const p = { x: c.x + offset, ...(typeof c.y === "number" ? { y: c.y } : {}), z: c.z + offset };
    if (!inside) return !zoneAt(zones, p);
    if (zones.some((z) => z !== inside && inZone(z, p))) return false;
    if (!inZone(inside, p)) return true;
    // Further out by DEEPER_BY (a bastion's: from its middle; 14l a fortress's: nearer its way out, and no cone).
    if (depthIn(inside, p) > depthIn(inside, here) - DEEPER_BY) return false;
    if (inside.kind === "fortress") return true;
    const d = flat(here, inside);
    const step = flat(p, here);
    if (d < 1 || step < 1) return true;
    return ((p.x - here.x) * (here.x - inside.x) + (p.z - here.z) * (here.z - inside.z)) / (d * step) >= OUT_CONE;
  });
}

/** Of a flight's cells, those it may take refuge in (pure): keepOut's; all of them when that leaves none (a flight is never stopped for a zone). */
export function cellsOutside<T extends { x: number; y: number; z: number }>(zones: readonly BastionZone[], cells: readonly T[], here: P): T[] {
  if (zones.length === 0) return cells as T[];
  const kept = keepOut(zones, cells, here, 0.5);
  return kept.length > 0 ? kept : (cells as T[]);
}

/**
 * The zone a walk from `here` to `goal` goes into (the bot outside it), or deeper into (GOAL_DEEPER_BY, the bot inside it);
 * null for neither. 14l: in a fortress's, on the bricks the depth is at its most, so deeper in is also a goal by its blocks
 * (within DEEPER_BY of them) GOAL_DEEPER_BY or more off: on along the fortress. Pure.
 */
export function walkInto(zones: readonly BastionZone[], here: P, goal: P): { zone: BastionZone; deeper: boolean } | null {
  if (zones.length === 0) return null;
  const inside = zoneAt(zones, here);
  if (inside?.kind === "fortress") {
    const along = depthIn(inside, goal) >= FORTRESS_MARGIN - DEEPER_BY && flat(goal, here) >= GOAL_DEEPER_BY;
    return inZone(inside, goal) && (along || deeperIn(inside, here, goal, GOAL_DEEPER_BY)) ? { zone: inside, deeper: true } : null;
  }
  // 15k: from inside an ancient city's, any goal in a zone (out of it first: its middle is what was seen, no city's centre).
  if (inside?.kind === "city") {
    const into = zoneAt(zones, goal);
    return into ? { zone: into, deeper: into === inside } : null;
  }
  if (inside) return inZone(inside, goal) && deeperIn(inside, here, goal, GOAL_DEEPER_BY) ? { zone: inside, deeper: true } : null;
  const zone = zoneAt(zones, goal);
  return zone ? { zone, deeper: false } : null;
}

function seenText(zone: BastionZone): string {
  return [zone.brutes > 0 ? `${zone.brutes} piglin brute${zone.brutes === 1 ? "" : "s"} seen` : null, zone.blocks > 0 ? `${zone.blocks} of its blackstone bricks seen${zone.gilded ? ", gilded blackstone among them" : ""}` : null].filter(Boolean).join("; ");
}

/** 14l: a fortress zone's words, told once when it becomes active (the rods carried). 19e: at FOOD OUT (`why` "food") its own. */
export function fortressZoneText(zone: BastionZone, why: FortressLock = "rods"): string {
  if (why === "food") return `the nether fortress about (${zone.x}, ${zone.z}) (${zone.blocks} of its blocks seen): FOOD OUT, the meals under the mark of the way back, and its blazes and wither skeletons only eat the meals that way needs. The body keeps ${FORTRESS_MARGIN} blocks clear of its blocks now: the walks go round it, the flights and searches keep out of it, and mc.goTo into it or deeper in is refused (pass {fortress: true} only if you mean to go in). Walk on out to the portal, no fight sought; it opens again once the meals are back over the mark`;
  return `the nether fortress about (${zone.x}, ${zone.z}) (${zone.blocks} of its blocks seen): with all ${FORTRESS_ZONE_RODS} blaze rods carried its work is done and its wither skeletons and blazes are only danger (three wither skeletons kill through iron). The body keeps ${FORTRESS_MARGIN} blocks clear of its blocks now: the pearl hunt, gatherFood's legs and the flights go round it, from inside it out first, and mc.goTo into it or deeper in is refused (pass {fortress: true} only if you mean to go in). Hunt elsewhere`;
}

/** 14l: a fortress zone's refusal. 19e: at FOOD OUT (`why` "food") its own reason. */
export function fortressRefusal(zone: BastionZone, what: string, deeper = false, why: FortressLock = "rods"): string {
  if (why === "food") return `${what}: ${deeper ? "deeper " : ""}into the nether fortress about (${zone.x}, ${zone.z}) (${FORTRESS_MARGIN} blocks round its ${zone.blocks} blocks seen): FOOD OUT, its blazes and wither skeletons only eat the meals the way back needs. ${deeper ? "Out of it first (away from its blocks), then round it" : "Go round it (a place outside it)"}, or pass {fortress: true} to mc.goTo if you mean to go in; it opens again once the meals are back over the mark`;
  return `${what}: ${deeper ? "deeper " : ""}into the nether fortress about (${zone.x}, ${zone.z}) (${FORTRESS_MARGIN} blocks round its ${zone.blocks} blocks seen): with all ${FORTRESS_ZONE_RODS} blaze rods carried its wither skeletons and blazes are only danger. ${deeper ? "Out of it first (away from its blocks), then round it" : "Go elsewhere (a place outside it, or round it)"}, or pass {fortress: true} to mc.goTo if you mean to go in`;
}

/** The words the model is told once. 19e: `why`, a fortress's lock (all the rods, or FOOD OUT). */
export function zoneText(zone: BastionZone, why: FortressLock = "rods"): string {
  if (zone.kind === "fortress") return fortressZoneText(zone, why);
  if (zone.kind === "city") return cityZoneText(zone);
  return `a bastion remnant about (${zone.x}, ${zone.z}) (${seenText(zone)}): its piglin brutes attack on sight, gold or not, hit for 4 or more through iron and their axes take the shield down, and they never stop coming. The body keeps ${zone.radius} blocks clear of its middle now: the fortress search, the pearl hunt, gatherFood's legs and the flights go round it, and mc.goTo into it is refused (pass {bastion: true} only if you mean to go in). Search and hunt elsewhere`;
}

/** The refusal's words. 19e: `why`, a fortress's lock (all the rods, or FOOD OUT). */
export function zoneRefusal(zone: BastionZone, what: string, deeper = false, why: FortressLock = "rods"): string {
  if (zone.kind === "fortress") return fortressRefusal(zone, what, deeper, why);
  if (zone.kind === "city") return cityRefusal(zone, what, deeper);
  return `${what}: ${deeper ? "deeper " : ""}into the bastion remnant about (${zone.x}, ${zone.z}) (${zone.radius} blocks round it; ${seenText(zone)}): its piglin brutes attack on sight and their axes take the shield down. ${deeper ? "Out of it first (away from its middle), then round it" : "Go elsewhere (a place outside it, or round it)"}, or pass {bastion: true} to mc.goTo if you mean to go in`;
}

// ---- the bot's book -----------------------------------------------------------------------------------------

interface Book {
  brutes: Map<number, BruteSighting>;
  signs: Map<string, BastionSign>;
  ruins: Map<string, Vec3Like>;
  zones: BastionZone[];
  /** Something noted since the zones were read. */
  dirty: boolean;
  /** Middles of the zones told already. */
  told: Array<{ x: number; z: number }>;
  /** A walk the model meant into a zone: its rules off until then. */
  allowUntil: number;
  watching?: boolean;
  /** 14l: a fortress's blocks seen (each counted once, up to MAX_FORTRESS_BRICKS) and their cells; the zones of them. */
  bricks: Set<string>;
  brickCells: Map<number, FortressCell>;
  fortressDirty: boolean;
  fortressZones: BastionZone[];
  /** 14l: the fortress's own calls under way (withFortressAllowed): the fortress zones off meanwhile. */
  fortressAllowed: number;
  /** 14l: the fortress zones told already (a point in each). */
  toldFortress: Array<{ x: number; z: number }>;
  /** 14l: whether the fortress zones are active, read at most every 250 ms (the rods carried). */
  fortressOn: { at: number; on: boolean };
  /** 14l: when all the rods were first seen carried (none: not all carried), and whether the zones act since (the cooloff over or the bot outside). 19e: or FOOD OUT. */
  rodsSince: number | null;
  fortressLive: boolean;
  /** 19e: why the fortress zones are locked at the last read (all the rods, FOOD OUT; null: neither), and FOOD OUT then. */
  lock: FortressLock | null;
  foodOut: boolean;
  /** zone1: where and when the last walk the model meant into a zone ended (withBastionAllowed). */
  meantEnd?: { x: number; y: number; z: number; at: number } | null;
}

const books = new WeakMap<Bot, Book>();

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) books.set(bot, (book = { brutes: new Map(), signs: new Map(), ruins: new Map(), zones: [], dirty: false, told: [], allowUntil: 0, bricks: new Set(), brickCells: new Map(), fortressDirty: false, fortressZones: [], fortressAllowed: 0, toldFortress: [], fortressOn: { at: 0, on: false }, rodsSince: null, fortressLive: false, lock: null, foodOut: false }));
  return book;
}

function nether(bot: Bot): boolean {
  return normalizeDimension(bot.game?.dimension) === "the_nether";
}

function readZones(book: Book): BastionZone[] {
  if (book.dirty) {
    book.zones = zonesOf([...book.brutes.values()], [...book.signs.values()], [...book.ruins.values()]);
    book.dirty = false;
  }
  return book.zones;
}

function readFortressZones(book: Book): BastionZone[] {
  if (book.fortressDirty) {
    book.fortressZones = fortressZonesOf([...book.brickCells.values()]);
    book.fortressDirty = false;
  }
  return book.fortressZones;
}

/** 14l: the rods carried (the stage counter's count: powder and eyes count back). */
function rodsCarried(bot: Bot): number {
  return rodsOf(countInventory(bot.inventory?.slots ?? []));
}

/**
 * 14l: the fortress zones active: the knob on, all the rods carried, none of the fortress's own calls under way, and (the
 * owner's cooloff, fortressZoneKnobs.cooloffMs) the bot outside every fortress zone since, or the cooloff over: counted from
 * the first look with all the rods after the fortress's own calls (cached 250 ms; once on, on while the rods are all carried).
 */
function fortressZonesOn(bot: Bot, book: Book, now: number): boolean {
  if (!bastionKnobs.fortress || book.fortressAllowed > 0 || book.brickCells.size === 0) return false;
  if (now - book.fortressOn.at > 250) {
    // 19e (fortressFoodKnobs.lock): FOOD OUT locks it as all the rods do, the same cooloff; lifted once the meals are back over
    // the mark (outLatched null: Nether food, or the next visit with more), and then told anew at the next lock.
    const food = fortressFoodKnobs.lock && outLatched(bot) !== null;
    const rods = rodsCarried(bot) >= FORTRESS_ZONE_RODS || food;
    if (!rods && book.lock === "food") book.toldFortress.length = 0;
    book.lock = rodsCarried(bot) >= FORTRESS_ZONE_RODS ? "rods" : food ? "food" : null;
    book.foodOut = food;
    if (!rods) {
      book.rodsSince = null;
      book.fortressLive = false;
    } else {
      book.rodsSince ??= now;
      if (!book.fortressLive) {
        const here = hereOf(bot);
        const outside = here !== null && zoneAt(readFortressZones(book), here) === null;
        book.fortressLive = outside || now - book.rodsSince >= fortressZoneKnobs.cooloffMs;
      }
    }
    book.fortressOn = { at: now, on: rods && book.fortressLive };
  }
  return book.fortressOn.on;
}

/**
 * 14l, the owner's cooloff: the fortress zones the bot stands in while they do not act yet (all the rods carried, the knob on,
 * none of the fortress's own calls under way, the cooloff not over and the bot not out since); none otherwise. The hunt's way
 * out of the fortress first (pearlHunt.ts) walks out of these.
 */
export function fortressCooling(bot: Bot, now = Date.now()): BastionZone[] {
  const book = books.get(bot);
  if (!book || !bastionKnobs.zone || !nether(bot)) return [];
  if (fortressZonesOn(bot, book, now) || !bastionKnobs.fortress || book.fortressAllowed > 0 || book.rodsSince === null || book.fortressLive) return [];
  const here = hereOf(bot);
  const zones = readFortressZones(book);
  return here && zoneAt(zones, here) ? zones : [];
}

/** 19e: why the fortress zones are locked now (all the rods, FOOD OUT), or null; read with the zones (at most every 250 ms). */
export function fortressLockOf(bot: Bot, now = Date.now()): FortressLock | null {
  const book = books.get(bot);
  if (!book || !nether(bot)) return null;
  fortressZonesOn(bot, book, now);
  return book.lock;
}

/**
 * 19e (fortressFoodKnobs.leave): at FOOD OUT, the fortress zones a walk of the model's to `goal` leaves first: the bot inside one
 * whose zone does not act yet (fortressCooling: the cooloff) and `goal` outside the one it is in (a walk out of it, not about
 * in it); none otherwise. mc.goTo then walks out of it the fastest way, as the hunt does with all the rods (pearlHunt.ts
 * leaveFortress), and on with the zone acting (round it).
 */
export function fortressFoodLeaving(bot: Bot, goal: P, now = Date.now()): BastionZone[] {
  if (!fortressFoodKnobs.leave) return [];
  const book = books.get(bot);
  const zones = fortressCooling(bot, now);
  if (!book || zones.length === 0 || !book.foodOut) return [];
  const here = hereOf(bot);
  const inside = here ? zoneAt(zones, here) : null;
  return inside && !inZone(inside, goal) ? zones : [];
}

/**
 * 19e (fortressFoodKnobs.refuse): at FOOD OUT the fortress zones the bot stands in while they do not act yet (fortressCooling);
 * none otherwise. mc.goTo's refusal from inside reads them (refuseIntoBastion: not deeper in, not on along it).
 */
export function fortressFoodCooling(bot: Bot, now = Date.now()): BastionZone[] {
  if (!fortressFoodKnobs.refuse) return [];
  const book = books.get(bot);
  const zones = fortressCooling(bot, now);
  return book && book.foodOut ? zones : [];
}

/** 14l: every fortress zone of what was seen, acting or not (the server test's way out, measured on the line too). */
export function fortressFootprint(bot: Bot): BastionZone[] {
  const book = books.get(bot);
  return book ? readFortressZones(book) : [];
}

/**
 * The zones known (in the Nether, the knob on): the bastions', none while a walk the model meant into one runs; 14l and the
 * fortresses' once all the rods are carried, none while the fortress's own calls run or a walk the model meant into one.
 * 15k: in the overworld the ancient cities' (ancientCity.ts cityZones, their own knob).
 */
export function bastionZones(bot: Bot, now = Date.now()): BastionZone[] {
  if (normalizeDimension(bot.game?.dimension) === "overworld") return cityZones(bot, now);
  const book = books.get(bot);
  if (!bastionKnobs.zone || !book || !nether(bot)) return [];
  const bastions = now < book.allowUntil ? [] : readZones(book);
  if (!fortressZonesOn(bot, book, now)) return bastions;
  const forts = readFortressZones(book);
  return bastions.length === 0 ? forts : [...bastions, ...forts];
}

/** 14l: the fortress zones active now (the server test, the trace). */
export function fortressZones(bot: Bot): BastionZone[] {
  return bastionZones(bot).filter((z) => z.kind === "fortress");
}

/** 14l: a zone's name for a user's words ("a bastion's zone", "a fortress's zone"). Pure. */
export function zoneName(zone: BastionZone | null | undefined): string {
  return zone?.kind === "fortress" ? "a fortress's zone" : zone?.kind === "city" ? "an ancient city's zone" : "a bastion's zone";
}

/** 14l: the zone a place lies in, or the one the bot is in (a user's words). */
export function zoneOf(bot: Bot, p: P, knob: keyof typeof bastionKnobs): BastionZone | null {
  const zones = zonesFor(bot, knob);
  const here = hereOf(bot);
  return zoneAt(zones, p) ?? (here ? zoneAt(zones, here) : null);
}

/** A user's zones: none with its knob off. */
function zonesFor(bot: Bot, knob: keyof typeof bastionKnobs): BastionZone[] {
  return bastionKnobs[knob] ? bastionZones(bot) : [];
}

function hereOf(bot: Bot): P | null {
  const p = bot.entity?.position;
  return p ? { x: p.x, y: p.y, z: p.z } : null;
}

/** `p` lies in a bastion zone (gatherFood's prey). */
export function inBastionZone(bot: Bot, p: P, knob: keyof typeof bastionKnobs = "food"): boolean {
  const zones = zonesFor(bot, knob);
  return zones.length > 0 && zoneAt(zones, p) !== null;
}

/** gatherFood's (and the search's) hook: the headings a leg of `length` from here should not take. */
export function bastionHeadings(bot: Bot, length: number, knob: keyof typeof bastionKnobs = "food"): Set<number> {
  const zones = zonesFor(bot, knob);
  const here = hereOf(bot);
  if (zones.length === 0 || !here) return new Set();
  return headingsIntoZones(zones, here, length);
}

/** The searches' and the hunt's hook: the places they may walk to (keepOut; may be none). */
export function outOfBastions<T extends P>(bot: Bot, places: readonly T[], knob: keyof typeof bastionKnobs, offset = 0): T[] {
  const zones = zonesFor(bot, knob);
  const here = hereOf(bot);
  if (zones.length === 0 || !here) return [...places];
  return keepOut(zones, places, here, offset);
}

/** 15k: the ancient city zones of a user (none with its knob off). */
function cityZonesFor(bot: Bot, knob: keyof typeof bastionKnobs): BastionZone[] {
  return zonesFor(bot, knob).filter((z) => z.kind === "city");
}

/** 15k: the overworld searches' hook (mc.exploreCave's stands, mc.findStronghold's): the places they may walk to, kept out of the ancient city zones (keepOut; may be none). */
export function outOfCities<T extends P>(bot: Bot, places: readonly T[], offset = 0): T[] {
  const zones = cityZonesFor(bot, "search");
  const here = hereOf(bot);
  if (zones.length === 0 || !here) return [...places];
  return keepOut(zones, places, here, offset);
}

/**
 * 15k: mc.stripMine's step: the ancient city zone a tunnel of `length` from `from` along `dir` goes into (from outside it), or
 * deeper into (from inside it: its end nearer the middle by more than 1); null for neither (pure but for the zones).
 */
export function cityAhead(bot: Bot, from: P, dir: { x: number; z: number }, length: number): BastionZone | null {
  const zones = cityZonesFor(bot, "search");
  if (zones.length === 0) return null;
  return cityAheadOf(zones, from, dir, length);
}

/** 15k: cityAhead's rule (pure). */
export function cityAheadOf(zones: readonly BastionZone[], from: P, dir: { x: number; z: number }, length: number): BastionZone | null {
  const inside = zoneAt(zones, from);
  const at = (t: number): P => ({ x: from.x + dir.x * t, ...(typeof from.y === "number" ? { y: from.y } : {}), z: from.z + dir.z * t });
  if (inside) return deeperIn(inside, from, at(length), 1) ? inside : null;
  for (let t = 1; t <= length; t++) {
    const zone = zoneAt(zones, at(t));
    if (zone) return zone;
  }
  return null;
}

/**
 * The flights' hook: the cells to pick a refuge from. 16k (wardenFlight.ts): `keep`, the zones that bar it (the flight from a
 * warden leaves out the reach of a sculk shrieker that cannot summon now: wardenFlight.ts shriekerSilenced).
 */
export function outsideBastions<T extends { x: number; y: number; z: number }>(bot: Bot, cells: T[], keep?: (zone: BastionZone) => boolean): T[] {
  const zones = keep ? zonesFor(bot, "flights").filter(keep) : zonesFor(bot, "flights");
  const here = hereOf(bot);
  if (zones.length === 0 || !here) return cells;
  return cellsOutside(zones, cells, here);
}

/**
 * Throws unreachable when a walk of the model's to `target` goes into a zone (or deeper into the one the bot is in) and it
 * did not say it means to: `meant` true or {bastion: true} for a bastion's, 14l {fortress: true} for a fortress's, 15k
 * {city: true} for an ancient city's.
 */
export function refuseIntoBastion(bot: Bot, target: P, what: string, meant: boolean | { bastion?: boolean; fortress?: boolean; city?: boolean }): void {
  const ok = typeof meant === "boolean" ? { bastion: meant, fortress: false, city: false } : { bastion: meant.bastion === true, fortress: meant.fortress === true, city: meant.city === true };
  const zones = zonesFor(bot, "goTo").filter((z) => !(z.kind === "fortress" ? ok.fortress : z.kind === "city" ? ok.city : ok.bastion));
  // 19e (fortressFoodKnobs.refuse): at FOOD OUT, from inside a fortress whose zone does not act yet (the cooloff), a walk deeper
  // into it or on along it is refused as from inside an acting one (walkInto from inside: nothing else): out first.
  const cooling = ok.fortress || !bastionKnobs.goTo ? [] : fortressFoodCooling(bot);
  const here = hereOf(bot);
  if ((zones.length === 0 && cooling.length === 0) || !here) return;
  const into = (zones.length > 0 ? walkInto(zones, here, target) : null) ?? (cooling.length > 0 ? walkInto(cooling, here, target) : null);
  if (!into) return;
  const where = { x: into.zone.x, z: into.zone.z, radius: into.zone.radius };
  throw new ActionError("unreachable", zoneRefusal(into.zone, what, into.deeper, books.get(bot)?.lock ?? "rods"), into.zone.kind === "fortress" ? { fortress: where } : into.zone.kind === "city" ? { city: where } : { bastion: where });
}

/**
 * 14l: the fortress's own calls (mc.findFortress for the fortress, mc.findSpawner, mc.blazeCage: api.ts) and a walk the model
 * meant into a fortress ({fortress: true}): the fortress zones off while it runs (the rods' place is never kept off).
 */
export async function withFortressAllowed<T>(bot: Bot, work: () => Promise<T>): Promise<T> {
  const book = bookOf(bot);
  book.fortressAllowed += 1;
  try {
    return await work();
  } finally {
    book.fortressAllowed = Math.max(0, book.fortressAllowed - 1);
  }
}

/** A walk the model meant into a zone: the zones' rules off while it runs. */
export async function withBastionAllowed<T>(bot: Bot, work: () => Promise<T>, ms = 600_000): Promise<T> {
  const book = bookOf(bot);
  book.allowUntil = Date.now() + ms;
  try {
    return await work();
  } finally {
    book.allowUntil = 0;
    // zone1: where the meant walk ended (bastionLeaveWanted holds the leave there for a while).
    const p = bot.entity?.position;
    book.meantEnd = p ? { x: p.x, y: p.y, z: p.z, at: Date.now() } : null;
  }
}

// ---- 14r: a nether portal in a zone -------------------------------------------------------------------------

/** 14r: the owner's word (2026-11-30): a portal in a zone is not blocked. Off: the line (the portal kept off as any place in the zone). */
export const portalZoneKnobs = { open: true };

/**
 * 14r: a walk's target this near the portal's cell (warpedForest.ts netherPortalOf: the feet's cell of the arrival, at the
 * bottom of the opening) is a walk to the portal. A 2 by 3 opening's cells lie within 2.3 of that cell and its frame within
 * 3.6; mc.enterPortal({ position }) takes a portal block within 3 of the position it is given; the pearl hunt walks back to
 * it with range 3, z14e-s5's model with range 4. Further off is a place in the zone as any other (z14e-s5's fortress: the
 * main corridor's mouth into the portal's corridor 12 off, the crossing north of it where the three met the bot 35).
 */
export const AT_PORTAL = 4;

/** 14r: `target` at the portal whose cell is `portal`: within AT_PORTAL (across only when the target has no height). Pure. */
export function atPortal(portal: Vec3Like | null | undefined, target: P): boolean {
  if (!portal) return false;
  const dy = typeof target.y === "number" ? target.y - portal.y : 0;
  return Math.hypot(target.x - portal.x, dy, target.z - portal.z) <= AT_PORTAL;
}

/** 14r: the kinds of the zones any of `points` lies in (a bastion's, a fortress's). Pure. */
export function zoneKindsAt(zones: readonly BastionZone[], points: readonly P[]): { bastion: boolean; fortress: boolean } {
  const kinds = { bastion: false, fortress: false };
  for (const zone of zones) if (points.some((p) => inZone(zone, p))) kinds[zone.kind === "fortress" ? "fortress" : "bastion"] = true;
  return kinds;
}

/**
 * 14r: the kinds of zone a walk to the nether portal whose cell is `portal` is meant into: those the portal (or `target`, at
 * it) lies in, of every zone seen, acting or not (a fortress's in its cooloff acts once the bot is out of it, as it may on the
 * way); none when `target` is not at the portal, outside the Nether, with the zones' knob or portalZoneKnobs.open off.
 */
export function portalWalkZones(bot: Bot, portal: Vec3Like | null | undefined, target: P): { bastion: boolean; fortress: boolean } {
  const book = books.get(bot);
  if (!portalZoneKnobs.open || !bastionKnobs.zone || !book || !portal || !nether(bot) || !atPortal(portal, target)) return { bastion: false, fortress: false };
  return zoneKindsAt([...readZones(book), ...readFortressZones(book)], [portal, target]);
}

/**
 * 14r: a walk to the nether portal whose cell is `portal` (the pearl hunt's way back, mc.enterPortal's step in): with the rules
 * of the zones it lies in off while it runs, as mc.goTo's {bastion: true} and {fortress: true} have them.
 */
export async function withPortalZonesOff<T>(bot: Bot, portal: Vec3Like, work: () => Promise<T>): Promise<T> {
  const kinds = portalWalkZones(bot, portal, portal);
  const fortress = kinds.fortress ? (): Promise<T> => withFortressAllowed(bot, work) : work;
  return kinds.bastion ? withBastionAllowed(bot, fortress) : fortress();
}

// ---- zone1: out of a bastion's zone at once ------------------------------------------------------------------

/** zone1: the walk out ends this far past the zone's edge. */
export const BASTION_LEAVE_PAST = 8;
/** zone1: the walk's time (the reaction's is 5 s more). */
export const BASTION_LEAVE_MS = 40_000;
/** zone1: after a walk out that did not get out, not again before this (a program between). */
export const BASTION_LEAVE_AGAIN_MS = 30_000;

const leaveQuiet = new WeakMap<Bot, number>();

/**
 * zone1: the leave's rule (pure): in a bastion's zone (not a fortress's, not a city's), not at low health, no mob at hand, not held
 * by a meant walk's end, not while mc.enterPortal runs (`arriving`), not in the quiet after a walk out that did not get out. The
 * reaction's why, or null.
 */
export function judgeBastionLeave(s: { zone: BastionZone | null; hostiles: ReadonlyArray<{ distance: number }>; low: boolean; now: number; quietUntil: number; held: boolean; arriving: boolean }): string | null {
  if (!s.zone || s.zone.kind !== undefined || s.low || s.held || s.arriving || s.now < s.quietUntil) return null;
  if (s.hostiles.some((e) => e.distance <= LEAVE_AT_HAND)) return null;
  return `in the bastion remnant's zone about (${s.zone.x}, ${s.zone.z}) (${seenText(s.zone)}): out of it at once, away from its middle (its brutes keep to it and come for a player they see within 16)`;
}

/** zone1: the tick's question (zoneLeaveKnobs.bastion): out of a bastion's zone now, or null. `low`: at the health the bot runs instead of fighting. */
export function bastionLeaveWanted(bot: Bot, hostiles: ReadonlyArray<{ distance: number }>, low: boolean, now = Date.now()): string | null {
  if (!zoneLeaveKnobs.bastion || !nether(bot)) return null;
  const here = hereOf(bot);
  if (!here) return null;
  const zone = zoneAt(bastionZones(bot, now).filter((z) => z.kind === undefined), here);
  if (!zone) return null;
  const held = zoneLeaveKnobs.meantHold && meantHolds(books.get(bot)?.meantEnd, { x: here.x, y: here.y ?? 0, z: here.z }, now);
  return judgeBastionLeave({ zone, hostiles, low, now, quietUntil: leaveQuiet.get(bot) ?? 0, held, arriving: callsInFlight(bot).includes("enterPortal") });
}

/**
 * zone1: out of the bastion's zone the bot is in (the reflex leave_bastion): the walk to the nearest place BASTION_LEAVE_PAST past its
 * edge, stopped at low health (`low`, read as it goes). old3b (bruteWalls.ts leaveCut, docs/phases/old3b.md): and where `cut` gives
 * its words (a brute come within 6: its flight first), with no quiet after it. Says what it did.
 */
export async function leaveBastion(ctx: ActionContext, options: { low: () => boolean; cut?: () => string | null }): Promise<string> {
  const { bot } = ctx;
  const p0 = bot.entity.position.clone();
  const zone = zoneAt(bastionZones(bot).filter((z) => z.kind === undefined), { x: p0.x, y: p0.y, z: p0.z });
  if (!zone) return "not in a bastion's zone";
  const off = (): number => flat(bot.entity.position, zone);
  const from = Math.round(off());
  const t = Date.now();
  const leg = new AbortController();
  const onAbort = (): void => leg.abort(ctx.signal.reason);
  ctx.signal.addEventListener("abort", onAbort, { once: true });
  let cutWhy: string | null = null;
  const watch = setInterval(() => {
    if (options.low()) leg.abort("low");
    else if (!leg.signal.aborted && (cutWhy = options.cut?.() ?? null)) leg.abort(cutWhy);
  }, 200);
  let why = "";
  // No block placed on the way (no scaffold, no tower; digging as any walk): a reaction's blocks are clean_up's to dig back
  // (tidy.ts), which walked the bot back to the zone's edge and away from the portal it had walked back to (the drill's walk back).
  const usual = bot.pathfinder.movements;
  const m = Object.assign(Object.create(Object.getPrototypeOf(usual)) as typeof usual, usual) as typeof usual & { allow1by1towers: boolean; scafoldingBlocks: number[] };
  m.allow1by1towers = false;
  m.scafoldingBlocks = [];
  bot.pathfinder.setMovements(m);
  try {
    await runGoal({ ...ctx, signal: leg.signal }, new GoalOutOfZones([{ ...zone, radius: zone.radius + BASTION_LEAVE_PAST }], p0), BASTION_LEAVE_MS, "out of the bastion's zone");
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    if (!leg.signal.aborted) why = error instanceof Error ? error.message.slice(0, 120) : String(error);
  } finally {
    bot.pathfinder.setMovements(usual);
    clearInterval(watch);
    ctx.signal.removeEventListener("abort", onAbort);
  }
  const now = Math.round(off());
  const out = now > zone.radius;
  // old3b: none after a cut for a brute (the cut's own rule holds the walk while the brute is near).
  if (!out && !cutWhy) leaveQuiet.set(bot, Date.now() + BASTION_LEAVE_AGAIN_MS);
  return `${out ? "out of" : "not out of"} the bastion remnant's zone about (${zone.x}, ${zone.z}): ${from} to ${now} from its middle (its edge ${zone.radius}) in ${Math.round((Date.now() - t) / 1000)} s${options.low() ? ", stopped at low health" : cutWhy ? `, stopped: ${cutWhy}` : ""}${!out && why ? `; ${why}` : ""}${out ? "; keep out of it: search and hunt elsewhere" : ""}`;
}

/** A brute seen (the watcher, the tests): noted at its first sighting; true when new. */
export function noteBrute(bot: Bot, s: BruteSighting): boolean {
  if (!nether(bot)) return false;
  const book = bookOf(bot);
  if (book.brutes.has(s.id)) return false;
  book.brutes.set(s.id, s);
  book.dirty = true;
  return true;
}

/** A bastion's block or a ruin's seen at `cell` (the watcher, the fortress search's look round, the tests); true when new. Not one the bot placed. */
export function noteBastionBlock(bot: Bot, cell: Vec3Like, name: string, now = Date.now()): boolean {
  if (!nether(bot)) return false;
  const book = bookOf(bot);
  const key = `${cell.x},${cell.y},${cell.z}`;
  if (RUIN_BLOCKS.has(name)) {
    if (book.ruins.has(key) || book.ruins.size >= MAX_RUINS) return false;
    book.ruins.set(key, { x: cell.x, y: cell.y, z: cell.z });
    book.dirty = true;
    return true;
  }
  if (!BASTION_BLOCKS.has(name) || book.signs.has(key)) return false;
  if (placedAt(bot, { x: cell.x, y: cell.y, z: cell.z } as Vec3)) return false;
  if (book.signs.size >= MAX_SIGNS) {
    // Full: a new one only where none is kept within 4 (the spread kept, not every brick of the wall).
    for (const s of book.signs.values()) if (Math.abs(s.x - cell.x) <= 4 && Math.abs(s.y - cell.y) <= 4 && Math.abs(s.z - cell.z) <= 4) return false;
  }
  book.signs.set(key, { x: cell.x, y: cell.y, z: cell.z, what: name, at: now });
  book.dirty = true;
  return true;
}

/**
 * 14l: a fortress's blocks seen (the fortress watcher's look, the searches' look round, the open profile's findBlocks, the
 * tests): each new one counted in its cell; the Nether only, none the bot placed (placed.ts) or `own` says are its own
 * (fortressSight.ts: a cell that became a fortress block after its chunk came). The cells new.
 */
export function noteFortressBlocks(bot: Bot, cells: Iterable<{ x: number; y: number; z: number; name: string }>, now = Date.now(), own?: (c: Vec3Like) => boolean): number {
  if (!nether(bot)) return 0;
  const book = bookOf(bot);
  let placed: Set<string> | null = null;
  let fresh = 0;
  for (const c of cells) {
    if (!FORTRESS_ZONE_BLOCKS.has(c.name)) continue;
    const key = `${c.x},${c.y},${c.z}`;
    if (book.bricks.has(key)) continue;
    placed ??= new Set(
      placedBlocks(bot)
        .filter((e) => FORTRESS_ZONE_BLOCKS.has(e.name) && normalizeDimension(e.dimension) === "the_nether")
        .map((e) => `${e.x},${e.y},${e.z}`)
    );
    if (placed.has(key) || own?.(c)) continue;
    if (book.bricks.size < MAX_FORTRESS_BRICKS) book.bricks.add(key);
    const cx = cellOf(c.x);
    const cz = cellOf(c.z);
    const k = cellKey(cx, cz);
    const cell = book.brickCells.get(k);
    if (cell) {
      cell.n += 1;
      continue;
    }
    if (book.brickCells.size >= MAX_FORTRESS_CELLS) continue;
    book.brickCells.set(k, { cx, cz, n: 1, at: now });
    book.fortressDirty = true;
    fresh++;
  }
  return fresh;
}

/** 14l: cells of a fortress's blocks seen, given whole (the server test's seed: what a run's eyes saw, read offline). The cells new. */
export function noteFortressCells(bot: Bot, cells: ReadonlyArray<{ cx: number; cz: number; n: number }>, now = Date.now()): number {
  if (!nether(bot)) return 0;
  const book = bookOf(bot);
  let fresh = 0;
  for (const c of cells) {
    const k = cellKey(c.cx, c.cz);
    const was = book.brickCells.get(k);
    if (was) was.n += c.n;
    else if (book.brickCells.size < MAX_FORTRESS_CELLS) {
      book.brickCells.set(k, { cx: c.cx, cz: c.cz, n: c.n, at: now });
      book.fortressDirty = true;
      fresh++;
    }
  }
  return fresh;
}

/** 14l: one fortress block seen (the tests); true when its cell is new. */
export function noteFortressBlock(bot: Bot, cell: Vec3Like, name: string, now = Date.now()): boolean {
  return noteFortressBlocks(bot, [{ x: cell.x, y: cell.y, z: cell.z, name }], now) > 0;
}

/** 14l: the open profile's look for a fortress's blocks (findBlocks through walls within FORTRESS_FIND_RANGE). The cells new. */
export function lookForFortressBlocks(bot: Bot, now = Date.now()): number {
  if (inSightOnly(perceptionOf(bot))) return 0;
  const ids = [...FORTRESS_ZONE_BLOCKS].map((n) => bot.registry.blocksByName[n]?.id).filter((id): id is number => id !== undefined);
  const cells: Array<{ x: number; y: number; z: number; name: string }> = [];
  for (const cell of bot.findBlocks({ matching: ids, maxDistance: FORTRESS_FIND_RANGE, count: FORTRESS_FIND_COUNT }) as Vec3[]) {
    const name = bot.blockAt(cell)?.name;
    if (name) cells.push({ x: cell.x, y: cell.y, z: cell.z, name });
  }
  return noteFortressBlocks(bot, cells, now);
}

export function forgetBastions(bot: Bot): void {
  const book = bookOf(bot);
  book.bricks.clear();
  book.brickCells.clear();
  book.fortressDirty = false;
  book.fortressZones = [];
  book.fortressAllowed = 0;
  book.toldFortress.length = 0;
  book.fortressOn = { at: 0, on: false };
  book.rodsSince = null;
  book.fortressLive = false;
  book.lock = null;
  book.foodOut = false;
  book.brutes.clear();
  book.signs.clear();
  book.ruins.clear();
  book.zones = [];
  book.dirty = false;
  book.told.length = 0;
  book.allowUntil = 0;
  book.meantEnd = null;
  leaveQuiet.delete(bot);
}

/** The brutes in sight now (in the vanilla profile; all the client tracks within BRUTES_WITHIN in the open one), each noted at its first sighting; true when one was new. */
export function lookForBrutes(bot: Bot, now = Date.now()): boolean {
  const sighted = inSightOnly(perceptionOf(bot));
  const eye = eyePosition(bot);
  const here = bot.entity.position;
  let fresh = false;
  for (const entity of Object.values(bot.entities)) {
    if (entity.name !== "piglin_brute" || !entity.position || bookOf(bot).brutes.has(entity.id)) continue;
    if (entity.position.distanceTo(here) > BRUTES_WITHIN) continue;
    if (sighted && !entityInSight(bot, entity, eye, BRUTES_WITHIN)) continue;
    fresh = noteBrute(bot, { id: entity.id, x: entity.position.x, y: entity.position.y, z: entity.position.z, at: now }) || fresh;
  }
  return fresh;
}

const wantedStates = new WeakMap<object, Set<number>>();

function statesOf(bot: Bot): Set<number> {
  const registry = bot.registry as unknown as object;
  let states = wantedStates.get(registry);
  if (!states) {
    states = new Set();
    for (const name of [...BASTION_BLOCKS, ...RUIN_BLOCKS]) {
      const b = bot.registry.blocksByName[name] as unknown as { minStateId?: number; maxStateId?: number } | undefined;
      for (let id = b?.minStateId ?? 0; id <= (b?.maxStateId ?? -1); id++) states.add(id);
    }
    wantedStates.set(registry, states);
  }
  return states;
}

/**
 * A bastion's blocks (and a ruin's obsidian) in sight now: in the vanilla profile the look round of the moment when one is
 * kept (the searches', sight.ts), else a look round of its own for these blocks alone (visibleSurfaceOf: rays only into the
 * sections whose palette holds one, nothing to pay where none is near); in the open profile the client's findBlocks
 * through walls. True when one was new.
 */
export function lookForBastionBlocks(bot: Bot, now = Date.now(), rays = BLOCK_LOOK_RAYS): boolean {
  const reach = viewDistance(bot);
  const names = bot.registry.blocksByStateId;
  const wanted = statesOf(bot);
  let fresh = false;
  if (inSightOnly(perceptionOf(bot))) {
    const kept = cachedVisibleSurface(bot, Math.min(reach, 96));
    const cells = kept ?? visibleSurfaceOf(bot, reach, { key: "14e-bastion", wanted: (id) => wanted.has(id), sections: (e, r) => sectionsThatMayHold(bot, (id) => wanted.has(id), e, r) }, rays);
    for (const c of cells.values()) {
      if (!wanted.has(c.stateId)) continue;
      const name = names[c.stateId]?.name;
      if (name) fresh = noteBastionBlock(bot, c, name, now) || fresh;
    }
    return fresh;
  }
  const ids = [...BASTION_BLOCKS, ...RUIN_BLOCKS].map((n) => bot.registry.blocksByName[n]?.id).filter((id): id is number => id !== undefined);
  for (const cell of bot.findBlocks({ matching: ids, maxDistance: Math.min(reach, 64), count: 256 }) as Vec3[]) {
    const name = bot.blockAt(cell)?.name;
    if (name) fresh = noteBastionBlock(bot, cell, name, now) || fresh;
  }
  return fresh;
}

/** 14l: the fortress zones active and not told yet told once through `report` (with the rods' coming); the trace gets "fortress_zone". */
function tellFortresses(bot: Bot, book: Book, report: (detail: string, zone: BastionZone) => void): void {
  if (!fortressZonesOn(bot, book, Date.now())) return;
  for (const zone of readFortressZones(book)) {
    if (book.toldFortress.some((t) => inZone(zone, t))) continue;
    book.toldFortress.push({ x: zone.x, z: zone.z });
    report(zoneText(zone, book.lock ?? "rods"), zone);
    try {
      (bot.emit as (event: string, data: unknown) => boolean)("fortress_zone", { x: zone.x, z: zone.z, radius: zone.radius, blocks: zone.blocks, cells: zone.cells?.size ?? 0, since: zone.since, lock: book.lock });
    } catch {
      // the trace's trouble only
    }
  }
}

/** The new zones told once through `report`; the trace gets "bastion_zone". */
function tellNew(bot: Bot, book: Book, report: (detail: string, zone: BastionZone) => void): void {
  for (const zone of readZones(book)) {
    if (book.told.some((t) => flat(t, zone) <= SAME_AREA)) continue;
    book.told.push({ x: zone.x, z: zone.z });
    report(zoneText(zone), zone);
    try {
      (bot.emit as (event: string, data: unknown) => boolean)("bastion_zone", { ...zone });
    } catch {
      // the trace's trouble only
    }
  }
}

/**
 * Looks in the Nether: for brutes every LOOK_MS, for the blocks every BLOCK_LOOK_MS (longer when a look costs more), and
 * tells each new zone once through `report` (what the fortress search's look round noted too). Stops when the bot ends.
 */
export function watchBastions(bot: Bot, report: (detail: string, zone: BastionZone) => void): void {
  const book = bookOf(bot);
  if (book.watching) return;
  book.watching = true;
  let nextBlocks = 0;
  let stopped = false;
  // zone1: when the bot came into the Nether (0: not there at the last look).
  let cameAt = 0;
  const look = (): void => {
    try {
      if (!bastionKnobs.zone || !bot.entity?.position || !nether(bot)) {
        cameAt = 0;
        return;
      }
      const now = Date.now();
      if (cameAt === 0) cameAt = now;
      lookForBrutes(bot, now);
      if (now >= nextBlocks) {
        // zone1 (zoneLeaveKnobs.arrivalLook): just come into the Nether, the denser look round.
        const arriving = zoneLeaveKnobs.arrivalLook && now - cameAt < ARRIVAL_LOOK_MS;
        lookForBastionBlocks(bot, now, arriving ? ARRIVAL_LOOK_RAYS : BLOCK_LOOK_RAYS);
        // 14l: and a fortress's blocks in the open profile (in the vanilla profile the fortress watcher's look notes them: fortressSight.ts).
        lookForFortressBlocks(bot, now);
        const cost = Date.now() - now;
        nextBlocks = Date.now() + Math.max(BLOCK_LOOK_MS, cost * 50);
      }
      if (book.dirty || book.zones.length > book.told.length) tellNew(bot, book, report);
      if (book.brickCells.size > 0) tellFortresses(bot, book, report);
    } catch {
      // a look that failed is no reason to stop looking
    }
  };
  const timer = setInterval(() => {
    if (!stopped) look();
  }, LOOK_MS);
  timer.unref?.();
  bot.once("end", () => {
    stopped = true;
    clearInterval(timer);
    book.watching = false;
  });
}

/**
 * From inside a zone at depth `d` (the bot at `here`), a path's step at `p`: STEP_COST deeper in than the bot by DEEPER_BY;
 * 14l's first version, `onBricks` (fortressZoneKnobs.insideCost): in a fortress's also on its blocks more than DEEPER_BY
 * from the bot (on them its depth is at its most: no step on along them is deeper, and a way along its bridges and halls is
 * where its wither skeletons walk); off since the owner's design (the zone acts once the bot is out of it). Pure.
 */
export function insideStepCost(zone: BastionZone, d: number, here: P, p: P, onBricks = false): number {
  const dp = depthIn(zone, p);
  if (dp > d + DEEPER_BY) return STEP_COST;
  return onBricks && zone.kind === "fortress" && dp >= FORTRESS_MARGIN && flat(p, here) > DEEPER_BY ? STEP_COST : 0;
}

/**
 * 14l: the pathfinder's goal out of the zones: a node outside every one of them (a column: every height); the heuristic its
 * way to the edge of the zone it is in (edgeWayIn; not its depth, the same all over a fortress's blocks: the drill's smoke
 * towered 14 up the cage's column for 59 s). The walk's own way, digging and climbing as any walk, to the nearest place outside.
 * Given where the walk begins (`from`), the goal has that place's column as its point (`x`, `z`; no height: nav.ts GoalPoint):
 * the nearest cell outside a fortress's (the edge way's), the circle's edge straight away from a bastion's middle; with the
 * point the walk's whole way is planned standing and walked in stages (nav.ts stagedGoto: a plan out of time walked as far
 * as it got, then planned again), not each slice of the plugin's search as it comes. The drill's z13v from the closed cage
 * (docs/phases/14l.md): without the point the plugin's own goto walked 30 s of slices about the cage and got nowhere; a plan
 * standing ran out of its 10 s at 7,024 nodes, its best way 47 moves up through the roof and west in the cavern's ceiling
 * (185 by the plan against an edge way of 44), which the staged walk takes.
 */
export class GoalOutOfZones extends goals.Goal {
  readonly x?: number;
  readonly z?: number;
  constructor(
    private readonly zones: readonly BastionZone[],
    from?: P
  ) {
    super();
    const zone = from ? zoneAt(zones, from) : null;
    if (!from || !zone) return;
    if (zone.kind === "fortress") {
      const c = zoneCellAt(zone, from);
      if (c && c.e > 0) {
        this.x = c.ox;
        this.z = c.oz;
      }
      return;
    }
    const way = wayOut(zone, from);
    if (!way) return;
    this.x = zone.x + way.x * (zone.radius + 1);
    this.z = zone.z + way.z * (zone.radius + 1);
  }

  heuristic(node: { x: number; y: number; z: number }): number {
    const p = { x: node.x + 0.5, z: node.z + 0.5 };
    const zone = zoneAt(this.zones, p);
    return zone ? edgeWayIn(zone, p) + 1 : 0;
  }

  isEnd(node: { x: number; y: number; z: number }): boolean {
    return zoneAt(this.zones, { x: node.x + 0.5, z: node.z + 0.5 }) === null;
  }
}

/**
 * The body's paths round the zones (install once, with the body): a step inside a zone the bot is outside of costs
 * STEP_COST more, and from inside one a step deeper in than the bot (DEEPER_BY; 14l by depthIn, a fortress's too) does (the
 * pathfinder's exclusion rule, as outpost.ts's).
 */
export function keepPathsOutOfBastions(bot: Bot): void {
  const movements = bot.pathfinder?.movements as unknown as { exclusionAreasStep?: Array<(block: { position?: Vec3Like }) => number> } | undefined;
  if (!movements?.exclusionAreasStep) return;
  let cached: { at: number; zones: BastionZone[]; inside: BastionZone | null; d: number; p: P } = { at: 0, zones: [], inside: null, d: 0, p: { x: 0, z: 0 } };
  movements.exclusionAreasStep.push((block) => {
    if (!block.position || !bot.entity) return 0;
    const now = Date.now();
    if (now - cached.at > 250) {
      const zones = zonesFor(bot, "paths");
      const p = bot.entity.position;
      const inside = zones.length > 0 ? zoneAt(zones, p) : null;
      // 14l: the bot's depth in the zone it is in (a bastion's: its radius less the way to its middle).
      cached = { at: now, zones, inside, d: inside ? depthIn(inside, p) : 0, p: { x: p.x, z: p.z } };
    }
    if (cached.zones.length === 0) return 0;
    if (cached.inside) return insideStepCost(cached.inside, cached.d, cached.p, block.position, fortressZoneKnobs.insideCost);
    return zoneAt(cached.zones, block.position) ? STEP_COST : 0;
  });
}

// Round 8g, the death of z2e-s8 (2026-11-22, 49.2 min, "shot by Skeleton", the line 210e6d5). A skeleton dungeon at
// (17510, 54, 408), its room closed but for the hole the bot's own mc.digDown broke through its ceiling at 14.7 min. Bare
// (a stone sword and a shield, no armour, two stone pickaxes) the bot fell in; four group flights found "a pocket of 228
// cells shut in all round" and walled it in by the chest, 3 from the spawner, the skeletons spawning round the walls (20
// to 1.1 health); the model's own pillar up the hole got it out at 20.4. At 47.6, still bare, the model walked back down
// the same stair for the chest and an iron ore beside the room: three defends at the skeletons (one of 20 s), a
// cobblestone on the spawner (which does not stop it), the group flight from three "no way out" again, back into the old
// walls by the chest (they could not close), four arrows, dead. The body knew nothing of a spawner; the pickaxe that ends
// one in under 2 s was in the bot's inventory all the while.
//
// In vanilla a spawner spawns while a player is within 16 of it (RequiredPlayerRange; 5w measured 15.4 yes, 16.6 no): up
// to 4 of its mob every 10 to 40 s within 4 of it across and one up or down, at most 6 about it, however many are killed,
// where the block light is 11 or less (5w). The owner's word for this round (2026-11-23): no lock for a dungeon; without
// gear the bot simply mines the spawner, or lights the room with torches, and nothing spawns any more. So the body notes
// the monster spawners it sees in the overworld (a dungeon's zombie, skeleton or spider; a mineshaft's cave spider), tells
// the model once, and puts out of action one it comes near (within its reach, in sight or within 6), in any gear:
//  1. mined with a pickaxe carried (hardness 5: 1.9 s with a stone one, 3.8 with a wooden one; it drops nothing);
//  2. without one, lit: torches on the spawner's top and the room's floor until every cell a mob could spawn in (within
//     4 across, one up and down) is at block light 12 or more, worked out as the game's client works it out (the server
//     sends no light update for a torch); torches made from carried coal and sticks when there are too few.
// The owner's flee-first holds: with a dangerous group about the group flight goes first (reflexes.ts's order); where it
// finds no way out (a closed room, z2e-s8's) the spawner is put out before the walls go up; otherwise only with one mob
// or none at hand (a lone skeleton at range is met with the shield beside it on the way). Never a blaze spawner (the
// Nether's rods: the blaze cage needs it; the book is the overworld's only) and never one the model keeps
// (mc.keepSpawner: one it means to farm). No goTo is refused for a spawner and no path is kept out of its reach: the
// owner's 7w word against area locks stands.
//
// Round 8p, the death of z4c-s3 (2026-11-23, 89.76 min, the line 05dbfd9, "slain by Zombie"): in full iron the bot's
// own stair came down into the east wall of a zombie dungeon and stood in the wall's gap, its feet 3 above the room's
// floor, five zombies below in sight 3.7 to 6 off about the spawner (three on its top), none able to reach it. None was
// within 3, so the job started; the spawner was 4.54 from the eyes (the dig's reach 4.5), and mine's walk took the bot
// down among the five: hit at once, the crowd flight from five at hand through the cave, dead 32 s later. So the job
// is not started when it needs that walk and more than one of the mobs that walk up and strike (plainCrowd.ts's kinds)
// stand within ABOUT_SPAWNER of the spawner: the job's own gate (at most one at hand) read where its walk ends, where
// the bot digs with the pickaxe in hand for 2 to 4 s. (The round's server test with 7z's crowd count instead walked to
// three about: 4 of 12 such walks cost 10.9 to 16.6 of the 20.) From where the bot stands (the spawner in the dig's
// reach) it is mined as before, and so with any number of skeletons about (they shoot from wherever the bot is);
// fleeGroup's mine before the walls is as before.
//
// Round 20e4 (docs/phases/20e4.md), the owner's word on 20e3's question 3 (2026-12-05): a spawner in cobwebs with neither
// a sword nor shears carried (20e3 refused it: "spawner at (3752, -7, 16285) is behind a cobweb at (3751, -6, 16286)", z20a-s1's
// place) is dug to from a side free of webs (through the rock or the planks round it, never a web by hand) and broken from
// there (spawnerSide.ts sideStands, the walk there and mine's webFree line); with no such side, its room lit with torches
// (lightSpawner, a click past every web; where no empty spot is left, a niche dug into the rock beside the room for the torch),
// as 8g's word has it for a bot without a pickaxe. spawnerKnobs.webSide, .webTorches, .webNiches.
//
// Round 20e5 (docs/phases/20e5.md), the owner's word on 20e4's questions 2 and 4 (2026-12-05, his 172 and 174): in that
// lighting past the webs a torch goes on a wall too (an empty cell by the room with rock beside it, wallTorchSpots; 8g's spots
// are floors), where no floor is left and before a niche is dug, from where the bot stands: on the place webbed on every side the
// floors and walls leave 3 of 61 cells dark and one niche lights the rest, 10 torches, against 12 torches and 5 niches by the
// floors and niches (offline; the walls the plan wants most sit in the webbed corridor, out of a click past the webs). And a
// lighting under way (a torch of the body's set round the spawner, it not lit yet) goes on with fewer than the 4 torches 8g's
// torchMeans needs to start: 20e4's third pass with 3 left was refused, 2 cells left dark. Found in the measures: a spot of that
// lighting is a cell a torch can be put in (no web, no rail), the webs beside the spawner having cost a pass its rounds.
// spawnerKnobs.wallTorches, .fewTorches, .openSpots.
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { REPLACEABLE, mine, place, withUnbreakable } from "./blocks";
import { bodyInWeb, carriesWebCutter, cobwebKnobs } from "./cobweb";
import { sleep, type ActionContext } from "./context";
import { craft } from "./crafting";
import { walkToCell } from "./fireWayOut";
import { BLOCK_REACH, defaultNavTimeout, distanceToBlock, runGoal, stopNavigation } from "./nav";
import { nestWith } from "./nest";
import { nearbyEntities } from "./observe";
import { inSightOnly, perceptionOf } from "./perception";
import { CROWD_KINDS } from "./plainCrowd";
import { blockInSight, eyePosition } from "./sight";
import { cellReadOf, sideStands, type SideStand } from "./spawnerSide";
import { recentHits } from "./threats";

/** A spawner spawns while a player is within this of its middle (RequiredPlayerRange, measured in 5w). */
export const SPAWNER_REACH = 16;
/** Its mobs come within this of it across (SpawnRange), its level and one above and below. */
export const SPAWN_ACROSS = 4;
/** The reach's level for the flights' refuges and the old walls: feet below this many above the spawner, not more than BAND_DOWN under it. */
export const BAND_UP = 4;
export const BAND_DOWN = 8;
/** Spawners in sight this near are noted, this often. */
export const SEEN_WITHIN = 32;
export const LOOK_MS = 1000;
/** A noted spawner is put out once the bot is within its reach and sees it, or this near without a sight of it. */
export const PUT_OUT_UNSEEN = 6;
/** Mobs this near are at hand: with more than one of them the break waits (the reflexes fight or flee first). */
export const AT_HAND = 3;
export const AT_HAND_MOST = 1;
/** 8p: mobs this near the spawner's middle stand where the walk to it ends (its spawn volume and a block). */
export const ABOUT_SPAWNER = 5;
/** Spawners monsters spawn from only at this block light or less (5w): the room is lit when every spawn cell reads more. */
export const SPAWN_LIGHT_MAX = 11;
/** The most torches a lighting places. */
export const MAX_TORCHES = 24;
/** The reaction's time: the walk to it, the dig or the torches. */
export const PUT_OUT_MS = 45_000;
/** After a try that did not put it out, not again before this; after a lighting broken off for the mobs, this. */
export const AGAIN_MS = 20_000;
export const LIGHT_AGAIN_MS = 8_000;
/** The lighting gives way at this health or with this many mobs at hand (the reflexes then), and takes this long at most. */
export const LIGHT_LOW = 10;
export const LIGHT_MS = 30_000;

/**
 * 20e (docs/phases/20e.md, z20a-s1: the walk to a cave spider spawner through its cobwebs took 14 bites with the shield down
 * and nothing cut it): the job's own gate judged during its walk too, not only at its start. `walkGivesWay`
 * (SPAWNER_20E_WALK=off: the line): while the walk to it is under way (the spawner beyond the dig's reach from the eyes), a
 * blow of a mob of the crowd's kinds (plainCrowd.ts CROWD_KINDS: those that walk up and strike; cave spiders among them)
 * within HIT_QUIET_MS, more than AT_HAND_MOST at hand, or more than AT_HAND_MOST of them about the spawner (8p's) cut it
 * (reflexes.ts), and no walk to it starts while such a blow is that recent: the fight or the flight first, the job after.
 * From where the bot stands with the spawner in reach the dig goes on as before (it ends the spawns in 1 to 2 s).
 */
export const spawnerKnobs = {
  walkGivesWay: (process.env.SPAWNER_20E_WALK ?? "on").trim().toLowerCase() !== "off",
  /**
   * 20e4 (docs/phases/20e4.md; SPAWNER_20E4_SIDE=off: the line, 20e3's refusal "behind a cobweb"): with neither a sword nor
   * shears carried and a cobweb within WEBS_NEAR of the spawner, it is dug to from a side free of webs (spawnerSide.ts
   * sideStands: the walk there, through the rock or the planks, never a web; mine's webFree line, its rock dug) and broken there.
   * The walk there gives way as the walk to it does (walkGivesWay).
   */
  webSide: (process.env.SPAWNER_20E4_SIDE ?? "on").trim().toLowerCase() !== "off",
  /**
   * 20e4 (SPAWNER_20E4_TORCH=off: the line): with no such side (or its walk or dig failed), its room lit with the torches carried
   * or made (lightSpawner, every click past the webs: blocks.ts webFreeClick), as without a pickaxe (8g).
   */
  webTorches: (process.env.SPAWNER_20E4_TORCH ?? "on").trim().toLowerCase() !== "off",
  /**
   * 20e4 (SPAWNER_20E4_NICHE=off: the lighting as 8g's, on the empty cells' floors only): in that lighting, with no empty spot
   * left that lights a dark cell (the dark ones webs or over webs), a niche dug into the rock beside the room (torchNiches) and
   * the torch set in it; no walk up to the spawner first (its dig into the rock opens more cells to spawn in), place's own walk
   * to each spot. On the place webbed on every side (site20e.ts webbedAll) the floors leave 12 of its 61 cells dark. A lighting
   * past the webs broken off for its time alone (LIGHT_MS, no blow, no mob at hand) with a torch set in it is taken up again at
   * once (no LIGHT_AGAIN_MS): its niches dug through the rock take two passes and more, and in the 8 s between them another chore
   * took the bot off (webSpawner20e.itest.ts, the kit "nowood": leg_logs walked 50 blocks away for wood, 10 of 65 cells dark).
   */
  webNiches: (process.env.SPAWNER_20E4_NICHE ?? "on").trim().toLowerCase() !== "off",
  /**
   * 20e5 (docs/phases/20e5.md; SPAWNER_20E5_WALL=off: the line, 20e4's lighting past the webs on the floors, then the niches): the
   * owner's word on 20e4's question 2 (his 172): in the lighting past the webs a torch goes on a wall too, an empty cell by a
   * spawn cell with rock beside it (wallTorchSpots), where no floor spot (8g's) lights a dark cell, before a niche is dug, set
   * from where the bot stands (place's stayPut: the walk there, blind to the webs, took the bot where nothing was seen past them).
   * On the place webbed on every side (site20e.ts webbedAll) the floors and walls leave 3 of its 61 cells dark and one niche
   * lights the rest, 10 torches (9 with the walls picked among the floors); the floors and niches take 12 torches and 5 niches
   * (the offline lighting, spawnerWall20e5.test.ts).
   */
  wallTorches: (process.env.SPAWNER_20E5_WALL ?? "on").trim().toLowerCase() !== "off",
  /**
   * 20e5 (SPAWNER_20E5_FEW=off: the line, 8g's 4 torches carried or to be made for every lighting): the owner's word on 20e4's
   * question 4 (his 174): a lighting under way (lightingUnderWay: a torch of the body's set round the spawner, it not lit yet) goes
   * on with fewer, down to one (torchMeans). 20e4's webbed runs with 16 torches: a third pass with 3 left was refused, 2 cells dark.
   */
  fewTorches: (process.env.SPAWNER_20E5_FEW ?? "on").trim().toLowerCase() !== "off",
  /**
   * 20e5 (SPAWNER_20E5_OPEN=off: the line, 8g's floor spots as they are): in the lighting past the webs a spot is a cell a torch
   * can be put in (blocks.ts REPLACEABLE: air, a plant), not a web or a rail place refuses at once ("is occupied by cobweb"). The
   * webs beside the spawner light the most cells by the estimate and were tried first, each a round of the pass's 32
   * (MAX_TORCHES + 8): on the place webbed on every side 14 to 19 of a pass's rounds went so (22 to 27 on the place as it was),
   * and a pass that ran out of rounds ended with 14 cells dark, then 20 s quiet and leg_logs walked the bot off (the server
   * test's first runs, docs/phases/20e5.md).
   */
  openSpots: (process.env.SPAWNER_20E5_OPEN ?? "on").trim().toLowerCase() !== "off",
  /**
   * nest1 (docs/phases/nest1.md; NEST1_NEARER=off: the line, no try for AGAIN_MS): the owner's word of 2026-12-28 (translated): "break the
   * spawner as fast as possible". A cave spider spawner whose dig failed from where the bot stood (rock before a web on the line to it, or a
   * bite's knockback out of the reach: NOT_FROM_THERE) is tried again as soon as the fight lets it, and then from beside it.
   */
  nearer: (process.env.NEST1_NEARER ?? "on").trim().toLowerCase() !== "off",
  /**
   * mode12 (docs/phases/mode12.md; MODE12_SPAWNER=off: the line): what runs beside a spawner gives way to putting it out (8g,
   * reflexes.ts) only where that may begin. The tick begins it only while the chore is not held (choreHeld: a warden near, an
   * ancient city's ground, a sculk sensor in hearing), but cut the fight for it without asking: beside a dungeon near a city a
   * defend at a zombie was begun and cut seven times in five seconds, and the spawner was not touched.
   */
  heldAsked: (process.env.MODE12_SPAWNER ?? "on").trim().toLowerCase() !== "off"
};
/** 20e4: a cobweb this near the spawner (across, up and down) with no sword or shears carried: the side plan (webSide). */
export const WEBS_NEAR = 2;
/** 20e4: the cheapest stands the walk is given (the pathfinder takes the one it reaches first by its costs). */
export const SIDE_STANDS = 16;
/** 20e4: the walk to a side takes this long at most. */
export const SIDE_WALK_MS = 25_000;
/** 20e4: a lighting that found no spot left for a torch (the dark cells webs or over webs) is not tried again before this. */
export const PARTLY_LIT_AGAIN_MS = 300_000;
/**
 * 20e4 (spawnerKnobs.webNiches; pure): the quiet after a lighting past the webs broken off: none when only its time was up and a
 * torch was set in it (it goes on at the next tick, before the chores), else LIGHT_AGAIN_MS (a blow, health, mobs at hand).
 */
export function lightAgainMs(lit: { timeUp?: boolean; placed?: number }): number {
  return spawnerKnobs.webNiches && lit.timeUp === true && (lit.placed ?? 0) > 0 ? 0 : LIGHT_AGAIN_MS;
}
/** 20e: a blow of a mob that strikes this recent holds the walk to a spawner back (and cuts one under way). */
export const HIT_QUIET_MS = 3000;

/**
 * The mobs an overworld spawner holds (dungeons, mineshafts) and nothing else is put out; a blaze spawner never. 8o, the
 * owner's word (2026-11-23): a silverfish spawner too, at least the stronghold portal room's.
 */
export const PUT_OUT_KINDS: ReadonlySet<string> = new Set(["zombie", "skeleton", "spider", "cave_spider", "husk", "stray", "silverfish"]);
const NEVER_KINDS = new Set(["blaze"]);
/** 8o: kinds that spawn at any light (the game's spawn rule for silverfish): torches do not put their spawner out, the pickaxe only. */
const ANY_LIGHT_KINDS: ReadonlySet<string> = new Set(["silverfish"]);
/** Kinds one block high (a spider is 0.9 high): a cell with a block over it still takes one. */
const LOW_KINDS = new Set(["spider", "cave_spider"]);

export interface Spawner {
  x: number;
  y: number;
  z: number;
  /** Its mob, when known (the block entity's SpawnData, else the mob seen nearest it). */
  kind: string | null;
  /** Epoch ms of the first sighting. */
  since: number;
  /** Lit up by the body (every spawn cell over SPAWN_LIGHT_MAX when it was done). */
  lit?: boolean;
  /** 20e5: the torches the body's lightings set round it so far (lightingUnderWay). */
  torchesSet?: number;
  /** nest1: the bot has had it in line of sight, once is enough (lookForSpawners; the open profile notes them through walls). */
  sighted?: boolean;
}

// ---- pure: the reach and the spawn cells ---------------------------------------------------------------------

const keyOf = (p: Vec3Like): string => `${p.x},${p.y},${p.z}`;

/** The 3D distance from a point (feet) to the spawner's middle. */
export function offSpawner(s: Vec3Like, p: Vec3Like): number {
  return Math.hypot(p.x - (s.x + 0.5), p.y - (s.y + 0.5), p.z - (s.z + 0.5));
}

/** Feet at `y` within the reach's level: below BAND_UP over the spawner, not more than BAND_DOWN under it. */
export function inBand(s: Vec3Like, y: number): boolean {
  return y < s.y + BAND_UP && y >= s.y - BAND_DOWN;
}

/** A point (feet) in the spawner's reach at its level (the flights' refuges, the old walls). */
export function inReach(s: Vec3Like, p: Vec3Like): boolean {
  return offSpawner(s, p) <= SPAWNER_REACH && inBand(s, p.y);
}

/** The spawner whose reach holds `p`, nearest first, or null. */
export function spawnerAt(spawners: readonly Spawner[], p: Vec3Like): Spawner | null {
  let best: Spawner | null = null;
  let bestD = Infinity;
  for (const s of spawners) {
    const d = offSpawner(s, p);
    if (d > SPAWNER_REACH || !inBand(s, p.y)) continue;
    if (d < bestD) {
      best = s;
      bestD = d;
    }
  }
  return best;
}

/** Whether the body puts this one out (pure): a known overworld monster kind, or none known (a dungeon's), never a blaze's. */
export function putOutKind(kind: string | null): boolean {
  if (kind === null) return true;
  return PUT_OUT_KINDS.has(kind) && !NEVER_KINDS.has(kind);
}

type Lookup = (p: Vec3Like) => { name: string; boundingBox: string } | null | undefined;

const FLUIDS = new Set(["water", "lava", "bubble_column"]);
const empty = (b: { name: string; boundingBox: string } | null | undefined): boolean => !!b && b.boundingBox === "empty" && !FLUIDS.has(b.name);

/**
 * The cells a mob of `kind` could spawn in round the spawner (pure): within SPAWN_ACROSS across, its level and one above
 * and below, empty (no block's box, no fluid), with the cell over it empty too for a mob two high.
 */
export function spawnCells(lookup: Lookup, s: Vec3Like, kind: string | null): Vec3Like[] {
  const out: Vec3Like[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -SPAWN_ACROSS; dx <= SPAWN_ACROSS; dx++) {
      for (let dz = -SPAWN_ACROSS; dz <= SPAWN_ACROSS; dz++) {
        const c = { x: s.x + dx, y: s.y + dy, z: s.z + dz };
        if (!empty(lookup(c))) continue;
        if (!(kind && LOW_KINDS.has(kind)) && !empty(lookup({ x: c.x, y: c.y + 1, z: c.z }))) continue;
        out.push(c);
      }
    }
  }
  return out;
}

/** The light a torch (14) at `t` gives `c` in an open room: one less a block (pure, the estimate a pick goes by). */
export function torchLight(t: Vec3Like, c: Vec3Like): number {
  return 14 - (Math.abs(t.x - c.x) + Math.abs(t.y - c.y) + Math.abs(t.z - c.z));
}

/**
 * Where the next torch goes (pure): of the `spots` (empty cells on a solid top: the floor, the spawner's top), the one
 * that by torchLight brings the most of the `dark` cells over SPAWN_LIGHT_MAX; on a tie the nearer the bot. Null when none
 * lights any.
 */
export function pickTorchSpot(spots: readonly Vec3Like[], dark: readonly Vec3Like[], here: Vec3Like): Vec3Like | null {
  let best: Vec3Like | null = null;
  let bestScore = 0;
  let bestD = Infinity;
  for (const t of spots) {
    const score = dark.filter((c) => torchLight(t, c) > SPAWN_LIGHT_MAX).length;
    const d = Math.hypot(t.x + 0.5 - here.x, t.y - here.y, t.z + 0.5 - here.z);
    if (score > bestScore || (score === bestScore && score > 0 && d < bestD)) {
      best = t;
      bestScore = score;
      bestD = d;
    }
  }
  return best;
}

/** 20e4: blocks never dug for a niche (a player cannot, or should not: the spawner, a chest). */
const NICHE_NEVER = /^(bedrock|barrier|spawner|end_portal_frame|reinforced_deepslate|obsidian|crying_obsidian|chest|trapped_chest|light)$/;
const NICHE_FLUIDS = /^(water|lava|bubble_column)$/;
const SIX: ReadonlyArray<readonly [number, number, number]> = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/**
 * 20e4 (spawnerKnobs.webNiches; pure): where a torch goes into the rock when no empty spot is left (lightSpawner past the
 * webs): a solid block beside a spawn cell (not one of `cells`), not one never dug, on a solid block, with no fluid beside it;
 * dug, the torch set on its floor, its light going into the room through the cell it opens onto.
 */
export function torchNiches(lookup: Lookup, cells: readonly Vec3Like[]): Vec3Like[] {
  const room = new Set(cells.map(keyOf));
  const out = new Map<string, Vec3Like>();
  for (const c of cells) {
    for (const [dx, dy, dz] of SIX) {
      const n = { x: c.x + dx, y: c.y + dy, z: c.z + dz };
      const k = keyOf(n);
      if (room.has(k) || out.has(k)) continue;
      const b = lookup(n);
      if (!b || b.boundingBox !== "block" || NICHE_NEVER.test(b.name)) continue;
      if (lookup({ x: n.x, y: n.y - 1, z: n.z })?.boundingBox !== "block") continue;
      if (SIX.some(([ex, ey, ez]) => NICHE_FLUIDS.test(lookup({ x: n.x + ex, y: n.y + ey, z: n.z + ez })?.name ?? ""))) continue;
      out.set(k, n);
    }
  }
  return [...out.values()];
}

/**
 * 20e5: blocks a wall torch does not hold on (no full side face to it: the game's sturdy face), and leaves (no support shape).
 * A torch clicked into a cell with only such beside it is refused by the server.
 */
const NO_WALL_HOLD = /(_fence|_fence_gate|_wall|_pane|^iron_bars$|chain$|_slab$|_stairs$|chest$|_door$|_trapdoor$|^scaffolding$|^ladder$|torch$|lantern$|_bed$|^cactus$|^hopper$|cauldron$|anvil$|_leaves$)/;
const AIRS = /^(air|cave_air|void_air)$/;
const SIDES: ReadonlyArray<readonly [number, number, number]> = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];

/**
 * 20e5 (spawnerKnobs.wallTorches; pure; the owner's 172): where a torch goes on a wall in the lighting past the webs: an empty
 * cell (air: not a web, a rail or a plant) that is a spawn cell or beside one (`cells`), with a block beside it across (north,
 * south, east or west) that a wall torch holds on (a full block, not NO_WALL_HOLD's). Its light is a torch's (14) wherever it
 * hangs; pickTorchSpot takes the one that lights the most dark cells, with the floors' spots.
 */
export function wallTorchSpots(lookup: Lookup, cells: readonly Vec3Like[]): Vec3Like[] {
  const out = new Map<string, Vec3Like>();
  for (const c of cells) {
    for (const [dx, dy, dz] of [[0, 0, 0] as const, ...SIX]) {
      const n = { x: c.x + dx, y: c.y + dy, z: c.z + dz };
      const k = keyOf(n);
      if (out.has(k) || !AIRS.test(lookup(n)?.name ?? "")) continue;
      const holds = SIDES.some(([sx, sy, sz]) => {
        const b = lookup({ x: n.x + sx, y: n.y + sy, z: n.z + sz });
        return !!b && b.boundingBox === "block" && !NO_WALL_HOLD.test(b.name);
      });
      if (holds) out.set(k, n);
    }
  }
  return [...out.values()];
}

// ---- pure: the block light, as the game's client works it out ------------------------------------------------
// The server sends no light updates for a placed torch (the round's probe on server 8: no update_light packet after a
// torch or a glowstone set beside the bot, the client's getBlockLight 0 before and after): a vanilla client works the
// light out itself, and so does the body here, from the light sources near: each lights its own cell at its level and one
// less a block through the cells light passes (not a full opaque block).

/** Blocks that give light, and how much (the game's luminance). */
export const EMITS: Readonly<Record<string, number>> = {
  torch: 14, wall_torch: 14, soul_torch: 10, soul_wall_torch: 10, redstone_torch: 7, redstone_wall_torch: 7, lantern: 15, soul_lantern: 10,
  glowstone: 15, sea_lantern: 15, jack_o_lantern: 15, shroomlight: 15, ochre_froglight: 15, verdant_froglight: 15, pearlescent_froglight: 15,
  lava: 15, fire: 15, soul_fire: 10, campfire: 15, soul_campfire: 10, end_rod: 14, beacon: 15, crying_obsidian: 10, magma_block: 3, glow_lichen: 7
};
/** Full blocks light passes through all the same (no occlusion): glass, leaves, ice, a spawner's cage, a chest, slabs and the like. */
const LIGHT_PASSES = /(glass|_leaves$|^ice$|^barrier$|^spawner$|chest$|_slab$|_stairs$|_fence$|_fence_gate$|_wall$|_pane$|^iron_bars$|torch$|lantern$|^ladder$|^scaffolding$|_door$|_trapdoor$|^light$)/;

/** Light passes the cell: no block's box, or a block that does not occlude. */
export function lightPasses(b: { name: string; boundingBox: string } | null | undefined): boolean {
  return !!b && (b.boundingBox === "empty" || LIGHT_PASSES.test(b.name));
}

/**
 * The block light at each of `cells` from `sources` (pure): a breadth-first spread from each, its level at its own cell
 * and one less a block into the cells `passes` lets light into; the brightest of them.
 */
export function blockLightOf(passes: (p: Vec3Like) => boolean, sources: ReadonlyArray<Vec3Like & { level: number }>, cells: readonly Vec3Like[]): Map<string, number> {
  const best = new Map<string, number>();
  const want = new Set(cells.map(keyOf));
  for (const src of sources) {
    const seen = new Map<string, number>([[keyOf(src), src.level]]);
    const queue: Array<Vec3Like & { level: number }> = [{ x: src.x, y: src.y, z: src.z, level: src.level }];
    while (queue.length > 0) {
      const c = queue.shift()!;
      const k = keyOf(c);
      if (want.has(k) && (best.get(k) ?? 0) < c.level) best.set(k, c.level);
      if (c.level <= 1) continue;
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const n = { x: c.x + dx, y: c.y + dy, z: c.z + dz, level: c.level - 1 };
        const nk = keyOf(n);
        if ((seen.get(nk) ?? -1) >= n.level || !passes(n)) continue;
        seen.set(nk, n.level);
        queue.push(n);
      }
    }
  }
  return best;
}

/** What it is in words: "a skeleton spawner", "a spawner". */
export function spawnerName(s: Pick<Spawner, "kind">): string {
  return s.kind ? `a ${s.kind.replace(/_/g, " ")} spawner` : "a spawner";
}

function at(s: Vec3Like): string {
  return `(${s.x}, ${s.y}, ${s.z})`;
}

/** The mob in words, plural: "skeletons", "its mobs". */
function mobsOf(s: Pick<Spawner, "kind">): string {
  return s.kind ? `${s.kind.replace(/_/g, " ")}${s.kind === "silverfish" ? "" : "s"}` : "its mobs";
}

/** The words the model is told once, when the body first sees it (pure). nest1: `nest`, it is one of several in sight near each other (nest.ts). */
export function spawnerText(s: Spawner, distance: number, kept: boolean, nest = false): string {
  const facts = `${spawnerName(s)} at ${at(s)} (${Math.round(distance)} blocks off): while a player is within ${SPAWNER_REACH} blocks of it, it spawns up to 4 ${mobsOf(s)} every 10 to 40 s round it, however many are killed (at most 6 about it). A block on it does not stop it`;
  if (kept) return `${facts}; kept (mc.keepSpawner): the body leaves it be`;
  if (!putOutKind(s.kind)) return `${facts}; the body leaves it be`;
  if (nest) return `${facts}; one of several in sight near each other: the body does not break it and leaves their reach`;
  if (s.kind && ANY_LIGHT_KINDS.has(s.kind)) return `${facts}. The body puts it out of action once it is near and no group is about: it mines it with a pickaxe (under 2 s with a stone one; it drops nothing); torches do not stop ${mobsOf(s)}, they spawn at any light. To farm it instead, mc.keepSpawner({x: ${s.x}, y: ${s.y}, z: ${s.z}}) first`;
  return `${facts}. The body puts it out of action once it is near and no group is about: it mines it with a pickaxe (under 2 s with a stone one; it drops nothing), or without one lights the room with torches (block light 12 or more where they spawn); a dungeon's spawner is broken or lit up, not fought beside${s.kind === "cave_spider" ? "; with a second cave spider spawner in sight near it the body breaks neither and leaves their reach" : ""}. To farm it instead, mc.keepSpawner({x: ${s.x}, y: ${s.y}, z: ${s.z}}) first`;
}

// ---- the bot's book -----------------------------------------------------------------------------------------

interface Book {
  spawners: Map<string, Spawner>;
  told: Set<string>;
  kept: Set<string>;
  quiet: Map<string, number>;
  watching: boolean;
  lookedAt?: number;
  /** 20e4: the walk to a side free of webs under way (spawnerWalkCut reads it as the walk to it). */
  walkingSide?: boolean;
  /** nest1 (spawnerKnobs.nearer): the spawners whose next try walks up to them first. */
  nearer?: Set<string>;
}

const books = new WeakMap<Bot, Book>();

function bookOf(bot: Bot): Book {
  let book = books.get(bot);
  if (!book) books.set(bot, (book = { spawners: new Map(), told: new Set(), kept: new Set(), quiet: new Map(), watching: false }));
  return book;
}

function overworld(bot: Bot): boolean {
  return normalizeDimension(bot.game?.dimension) === "overworld";
}

/** The spawners known (in the overworld). */
export function knownSpawners(bot: Bot): Spawner[] {
  const book = books.get(bot);
  if (!book || book.spawners.size === 0 || !overworld(bot)) return [];
  return [...book.spawners.values()];
}

/** `p` lies in a known spawner's reach that still spawns (the flights' cells, the bunker's old walls). */
export function inSpawnerReach(bot: Bot, p: Vec3Like): boolean {
  const list = knownSpawners(bot).filter((s) => !s.lit);
  return list.length > 0 && spawnerAt(list, p) !== null;
}

/** For the tests and the API: a spawner noted by hand. */
export function noteSpawner(bot: Bot, s: Spawner): void {
  bookOf(bot).spawners.set(keyOf(s), s);
}

/** The model's word: this spawner is left be (a farm). */
export function keepSpawner(bot: Bot, p: Vec3Like): { kept: boolean; text: string } {
  const cell = { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) };
  const book = bookOf(bot);
  book.kept.add(keyOf(cell));
  const block = bot.blockAt(new Vec3(cell.x, cell.y, cell.z));
  const is = block?.name === "spawner";
  return { kept: true, text: `${is ? "the spawner" : `no spawner seen at ${at(cell)} yet, but whatever stands there`} at ${at(cell)} is left be: the body neither mines nor lights it` };
}

/** nest1: the model's word on this one (keepSpawner). */
export function isKeptSpawner(bot: Bot, s: Vec3Like): boolean {
  return books.get(bot)?.kept.has(keyOf(s)) === true;
}

export function forgetSpawners(bot: Bot): void {
  const book = bookOf(bot);
  book.spawners.clear();
  book.told.clear();
  book.kept.clear();
  book.quiet.clear();
  delete book.nearer;
}

/** The spawner's mob from its block entity (the SpawnData the client gets to draw it), or null. */
export function kindOfSpawner(bot: Bot, cell: Vec3): string | null {
  const block = bot.blockAt(cell) as unknown as { blockEntity?: unknown } | null;
  const id = spawnDataId(block?.blockEntity);
  return id ? id.replace(/^minecraft:/, "") : null;
}

/** The entity id in a spawner's NBT, simplified or not (SpawnData.entity.id). */
export function spawnDataId(nbt: unknown): string | null {
  const read = (v: unknown): unknown => (v && typeof v === "object" && "value" in (v as Record<string, unknown>) && "type" in (v as Record<string, unknown>) ? (v as { value: unknown }).value : v);
  let node = read(nbt) as Record<string, unknown> | undefined;
  for (const key of ["SpawnData", "entity", "id"]) {
    if (!node || typeof node !== "object") return null;
    node = read(node[key]) as Record<string, unknown> | undefined;
  }
  return typeof node === "string" ? node : null;
}

/** The kind seen at it: the monster nearest it within SPAWN_ACROSS + 1, else null. */
function kindNear(bot: Bot, cell: Vec3): string | null {
  let best: string | null = null;
  let bestD = SPAWN_ACROSS + 1;
  for (const e of Object.values(bot.entities)) {
    if (!e.position || !e.name || (!PUT_OUT_KINDS.has(e.name) && !NEVER_KINDS.has(e.name))) continue;
    const d = e.position.distanceTo(cell.offset(0.5, 0, 0.5));
    if (d < bestD) {
      best = e.name;
      bestD = d;
    }
  }
  return best;
}

/** The spawners in sight now, each noted at its first sighting, and those known near but gone (mined) forgotten; the new ones. */
export function lookForSpawners(bot: Bot, now = Date.now()): Spawner[] {
  const book = bookOf(bot);
  const id = bot.registry.blocksByName.spawner?.id;
  if (id === undefined || !bot.entity) return [];
  const here = bot.entity.position;
  for (const [key, s] of book.spawners) {
    if (offSpawner(s, here) > SEEN_WITHIN) continue;
    const block = bot.blockAt(new Vec3(s.x, s.y, s.z));
    if (block && block.name !== "spawner") book.spawners.delete(key);
    else if (block && !s.kind) s.kind = kindOfSpawner(bot, new Vec3(s.x, s.y, s.z)) ?? kindNear(bot, new Vec3(s.x, s.y, s.z));
  }
  const sighted = inSightOnly(perceptionOf(bot));
  const eye = eyePosition(bot);
  // nest1: whether the eyes have had it, in either profile (nest.ts reads it).
  for (const s of book.spawners.values()) if (!s.sighted && offSpawner(s, here) <= SEEN_WITHIN && blockInSight(bot, s, eye, SEEN_WITHIN + 2)) s.sighted = true;
  const fresh: Spawner[] = [];
  for (const cell of bot.findBlocks({ matching: id, maxDistance: SEEN_WITHIN, count: 8 }) as Vec3[]) {
    const key = keyOf(cell);
    if (book.spawners.has(key)) continue;
    const seen = blockInSight(bot, cell, eye, SEEN_WITHIN + 2);
    if (sighted && !seen) continue;
    const s: Spawner = { x: cell.x, y: cell.y, z: cell.z, kind: kindOfSpawner(bot, cell) ?? kindNear(bot, cell), since: now, ...(seen ? { sighted: true } : {}) };
    book.spawners.set(key, s);
    fresh.push(s);
  }
  return fresh;
}

/** Looks every LOOK_MS in the overworld and tells each new spawner once through `report`; the trace gets "spawner_seen". Stops when the bot ends. */
export function watchSpawners(bot: Bot, report: (detail: string, s: Spawner) => void): void {
  const book = bookOf(bot);
  if (book.watching) return;
  book.watching = true;
  let stopped = false;
  const look = (): void => {
    try {
      if (!bot.entity?.position || !overworld(bot)) return;
      lookForSpawners(bot);
      // Every one noted and not told yet (the reflex's own look may have noted it first).
      for (const s of book.spawners.values()) {
        const key = keyOf(s);
        if (book.told.has(key)) continue;
        book.told.add(key);
        const distance = offSpawner(s, bot.entity.position);
        report(spawnerText(s, distance, book.kept.has(key), nestWith(bot, s) !== null), s);
        try {
          (bot.emit as (event: string, data: unknown) => boolean)("spawner_seen", { ...s, distance: Math.round(distance * 10) / 10 });
        } catch {
          // the trace's trouble only
        }
      }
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
 * Of a flight's cells, those it may take refuge in (pure): outside every reach of a spawner that still spawns; from
 * inside one, those 4 or more further from its spawner than the bot. All of them when that leaves none.
 */
export function cellsOutsideSpawners<T extends { x: number; y: number; z: number }>(spawners: readonly Spawner[], cells: readonly T[], here: Vec3Like): T[] {
  if (spawners.length === 0) return cells as T[];
  const inside = spawnerAt(spawners, here);
  const kept = cells.filter((c) => {
    const p = { x: c.x + 0.5, y: c.y, z: c.z + 0.5 };
    const s = spawnerAt(spawners, p);
    if (!s) return true;
    return !!inside && s === inside && offSpawner(s, p) >= offSpawner(s, here) + 4;
  });
  return kept.length > 0 ? kept : (cells as T[]);
}

/** The flights' hook: the cells to pick a refuge from. */
export function outsideSpawners<T extends { x: number; y: number; z: number }>(bot: Bot, cells: T[]): T[] {
  const list = knownSpawners(bot).filter((s) => !s.lit);
  if (list.length === 0 || !bot.entity) return cells;
  const p = bot.entity.position;
  return cellsOutsideSpawners(list, cells, { x: p.x, y: p.y, z: p.z });
}

// ---- put out of action: the reflex (reflexes.ts's tick) ------------------------------------------------------

/**
 * How it would be put out with what is carried: "mine" with a pickaxe, "torches" with torches or their makings, else null.
 * `underWay` (20e5): a lighting of it under way (lightingUnderWay): fewer torches do (torchMeans).
 */
export function meansOf(inventory: Readonly<Record<string, number>>, underWay = false): "mine" | "torches" | null {
  if (Object.keys(inventory).some((name) => name.endsWith("_pickaxe") && (inventory[name] ?? 0) > 0)) return "mine";
  if (torchMeans(inventory, underWay)) return "torches";
  return null;
}

/** The torches carried or to be made a lighting needs to start (8g). */
export const TORCHES_TO_START = 4;
/** 20e5 (spawnerKnobs.fewTorches): those a lighting under way goes on with. */
export const TORCHES_UNDER_WAY = 1;

/**
 * TORCHES_TO_START torches or more carried or to be made of coal and sticks (or planks) (pure; meansOf's, 20e4's fall-back);
 * 20e5 (spawnerKnobs.fewTorches): TORCHES_UNDER_WAY for a lighting under way (`underWay`).
 */
export function torchMeans(inventory: Readonly<Record<string, number>>, underWay = false): boolean {
  const torches = inventory.torch ?? 0;
  const fuel = (inventory.coal ?? 0) + (inventory.charcoal ?? 0);
  const sticks = (inventory.stick ?? 0) + Math.floor(((Object.entries(inventory).filter(([n]) => n.endsWith("_planks")).reduce((a, [, c]) => a + c, 0)) / 2) * 4);
  return torches + Math.min(fuel, sticks) * 4 >= (underWay && spawnerKnobs.fewTorches ? TORCHES_UNDER_WAY : TORCHES_TO_START);
}

/** 20e5 (pure): a lighting of the spawner under way: a torch of the body's lightings set round it, and it not lit yet. */
export function lightingUnderWay(s: Pick<Spawner, "lit" | "torchesSet">): boolean {
  return !s.lit && (s.torchesSet ?? 0) > 0;
}

/**
 * 20e4 (spawnerKnobs.webSide, .webTorches; pure): whether the put-out goes past the webs: neither a sword nor shears carried
 * (`cutter`), 20e3's rule on the body's digs on (`bodyDigs`), and a cobweb within WEBS_NEAR of the spawner (`webNear`).
 */
export function pastWebsWanted(s: { cutter: boolean; bodyDigs: boolean; webNear: boolean }): boolean {
  return (spawnerKnobs.webSide || spawnerKnobs.webTorches) && s.bodyDigs && !s.cutter && s.webNear;
}

/**
 * Whether a spawner near is put out now, and why (pure, for the tests). 8p: `walk` the spawner beyond the dig's reach
 * from the eyes, `crowdAbout` the mobs of the crowd's kinds within ABOUT_SPAWNER of it.
 */
export function judgePutOut(s: { spawner: Spawner | null; distance: number; seen: boolean; kept: boolean; means: "mine" | "torches" | null; atHand: number; now: number; quietUntil: number; walk?: boolean; crowdAbout?: number; hitMsAgo?: number | null }): string | null {
  if (!s.spawner || s.spawner.lit || s.kept || !putOutKind(s.spawner.kind) || !s.means || s.now < s.quietUntil) return null;
  if (s.spawner.kind && ANY_LIGHT_KINDS.has(s.spawner.kind) && s.means !== "mine") return null;
  if (s.distance > SPAWNER_REACH || (!s.seen && s.distance > PUT_OUT_UNSEEN)) return null;
  if (s.atHand > AT_HAND_MOST) return null;
  // 8p: not a walk to more than one that stand about it (z4c-s3: five zombies round it, the bot out of their reach).
  if (s.walk && (s.crowdAbout ?? 0) > AT_HAND_MOST) return null;
  // 20e: nor a walk to it while a mob that strikes has just struck the bot (`hitMsAgo`, given with spawnerKnobs.walkGivesWay).
  if (s.walk && s.hitMsAgo !== undefined && s.hitMsAgo !== null && s.hitMsAgo <= HIT_QUIET_MS) return null;
  const how = s.means === "mine" ? "mined with the pickaxe" : "its room lit with torches";
  return `${spawnerName(s.spawner)} at ${at(s.spawner)} ${Math.round(s.distance * 10) / 10} off: put out of action (${how}), not fought beside`;
}

function inventoryOf(bot: Bot): Record<string, number> {
  const out: Record<string, number> = {};
  for (const i of bot.inventory.items()) out[i.name] = (out[i.name] ?? 0) + i.count;
  const off = bot.inventory.slots[45];
  if (off) out[off.name] = (out[off.name] ?? 0) + off.count;
  return out;
}

/** The nearest known spawner the bot is within the reach of (3D, any level), or null. */
function nearestSpawner(bot: Bot): { s: Spawner; distance: number } | null {
  let best: { s: Spawner; distance: number } | null = null;
  for (const s of knownSpawners(bot)) {
    const d = offSpawner(s, bot.entity.position);
    if (d <= SPAWNER_REACH && (!best || d < best.distance)) best = { s, distance: d };
  }
  return best;
}

/**
 * 8p: the mobs of the crowd's kinds (plainCrowd.ts: those that walk up and strike) within ABOUT_SPAWNER of its middle.
 */
function crowdAboutSpawner(bot: Bot, s: Vec3Like, distance: number): number {
  const middle = new Vec3(s.x + 0.5, s.y + 0.5, s.z + 0.5);
  return nearbyEntities(bot, { kind: "hostile", maxDistance: distance + ABOUT_SPAWNER + 1 }).filter((e) => CROWD_KINDS.has(e.name) && middle.distanceTo(new Vec3(e.position.x, e.position.y, e.position.z)) <= ABOUT_SPAWNER).length;
}

/**
 * 20e (spawnerKnobs.walkGivesWay; pure): the walk to a spawner under way (`walk`: it beyond the dig's reach from the eyes)
 * gives way to a blow of a mob that strikes within HIT_QUIET_MS (`hitMsAgo`, by `hitBy`), more than AT_HAND_MOST at hand, or
 * more than AT_HAND_MOST of them about the spawner (8p's gate, read during the walk): its words, else null. The dig from
 * where the bot stands (no walk) is never cut here.
 */
export function walkGivesWay(s: { walk: boolean; hitMsAgo: number | null; hitBy?: string; atHand: number; crowdAbout: number }): string | null {
  if (!s.walk) return null;
  if (s.hitMsAgo !== null && s.hitMsAgo <= HIT_QUIET_MS) return `hit by ${(s.hitBy ?? "a mob").replaceAll("_", " ")} ${(s.hitMsAgo / 1000).toFixed(1)} s ago on the walk to it`;
  if (s.atHand > AT_HAND_MOST) return `${s.atHand} mobs at hand on the walk to it`;
  if (s.crowdAbout > AT_HAND_MOST) return `${s.crowdAbout} mobs that strike about it`;
  return null;
}

/** 20e: the last blow of a mob of the crowd's kinds (those that walk up and strike) within HIT_QUIET_MS, or null. */
function crowdHit(bot: Bot, now: number): { name: string; t: number } | null {
  const hits = recentHits(bot, HIT_QUIET_MS, now).filter((h) => CROWD_KINDS.has(h.name));
  return hits.length > 0 ? hits[hits.length - 1] : null;
}

/**
 * 20e (reflexes.ts, break_spawner under way; spawnerKnobs.walkGivesWay): whether its walk to the nearest spawner gives way now
 * (walkGivesWay on the bot): its words, else null. `atHand`: the hostiles within AT_HAND.
 */
export function spawnerWalkCut(bot: Bot, atHand: number, now = Date.now()): string | null {
  if (!spawnerKnobs.walkGivesWay || !bot.entity || !overworld(bot)) return null;
  const near = nearestSpawner(bot);
  if (!near) return null;
  // 20e4: the walk to a side free of webs is a walk to it too, the spawner within the dig's reach or not.
  const side = spawnerKnobs.webSide && bookOf(bot).walkingSide === true;
  const walk = distanceToBlock(eyePosition(bot), near.s) > BLOCK_REACH || side;
  if (!walk) return null;
  // 20e4: the walk to a side is not cut in the air (a jump or a drop under way): cut in a jump over the spider corridor, the
  // bot fell into its webs (the Q94 drill's fix rep 4); it is cut once it stands, or hangs in a web.
  if (side && !bot.entity.onGround && !inWebNow(bot)) return null;
  const hit = crowdHit(bot, now);
  return walkGivesWay({ walk, hitMsAgo: hit ? now - hit.t : null, hitBy: hit?.name, atHand, crowdAbout: crowdAboutSpawner(bot, near.s, near.distance) });
}

/** nest1 (spawnerKnobs.nearer): a dig's own words (digWatch.ts, vanilla.ts, blocks.ts) when it fails for the place the bot stands at. */
export const NOT_FROM_THERE = /it left the crosshair|from the eyes, beyond the|is in the way$/;
/** nest1: the next try begins this soon (its own gates hold it back while spiders are at hand), and walks up to this near first. */
const NEARER_AGAIN_MS = 500;
const NEARER_TO = 2;
const NEARER_WALK_MS = 10_000;

/** 20e4: the bot's box in a cobweb's cell now (cobweb.ts bodyInWeb). */
function inWebNow(bot: Bot): boolean {
  return bodyInWeb((p) => bot.blockAt(p)?.name === "cobweb", bot.entity.position);
}

/**
 * The tick's question: a spawner near to put out now, with why, or null. `atHand`: the hostiles within AT_HAND.
 * `intoCrowd` (fleeGroup's no-way branch, 8g): mined even through a crowd about it (8p's check left out there).
 */
export function putOutWanted(bot: Bot, atHand: number, now = Date.now(), opts: { intoCrowd?: boolean } = {}): { spawner: Spawner; why: string } | null {
  if (!bot.entity || !overworld(bot)) return null;
  // A look of its own (at most every LOOK_MS / 2): one the bot just dropped in beside is not left to the watcher's next look.
  const book = bookOf(bot);
  if (now - (book.lookedAt ?? 0) >= LOOK_MS / 2) {
    book.lookedAt = now;
    lookForSpawners(bot, now);
  }
  const near = nearestSpawner(bot);
  if (!near) return null;
  // nest1 (nest.ts): one of several cave spider spawners in sight near each other: not broken, their reach left.
  if (nestWith(bot, near.s)) return null;
  const key = keyOf(near.s);
  const seen = blockInSight(bot, new Vec3(near.s.x, near.s.y, near.s.z), eyePosition(bot), SPAWNER_REACH + 2);
  // 20e5 (spawnerKnobs.fewTorches): a lighting under way goes on with fewer torches.
  const means = meansOf(inventoryOf(bot), lightingUnderWay(near.s));
  // 20e4: the way past the webs (putOutPastWebs) walks to a side, the spawner within the dig's reach or not: held back as a walk
  // is (8p's crowd about it, 20e's blow just taken). Without it, a bot hanging in a web 2 off the spawner, bitten, started the
  // put-out and had its side walk cut at once, again and again, before the fight or the way out of the web (the Q94 drill's
  // fix rep 4: 18 starts in 9 s, health 17.5 to 10.4).
  const sideWalk = !opts.intoCrowd && spawnerKnobs.webSide && means === "mine" && pastWebsWanted({ cutter: carriesWebCutter(bot), bodyDigs: cobwebKnobs.bodyDigs, webNear: websNear(bot, near.s) });
  // 20e4: nor from inside a web (leave_web's first): from there the walk went nowhere, 5 s more in the web, then refused for
  // 20 s (the death place's drill, the start in the webs: 7 of 8 first tries, "ended at (3752, -7, 16279), off every stand").
  if (sideWalk && inWebNow(bot)) return null;
  const walk = !opts.intoCrowd && (distanceToBlock(eyePosition(bot), near.s) > BLOCK_REACH || sideWalk);
  const hit = walk && spawnerKnobs.walkGivesWay ? crowdHit(bot, now) : null;
  const crowd = walk ? { walk, crowdAbout: crowdAboutSpawner(bot, near.s, near.distance), ...(spawnerKnobs.walkGivesWay ? { hitMsAgo: hit ? now - hit.t : null } : {}) } : {};
  const why = judgePutOut({ spawner: near.s, distance: near.distance, seen, kept: book.kept.has(key), means, atHand, now, quietUntil: book.quiet.get(key) ?? 0, ...crowd });
  return why ? { spawner: near.s, why } : null;
}

/**
 * Puts the spawner out of action: mined with the best carried pickaxe (mc.mine's walk within reach and dig, nothing to
 * pick up), else its room lit with torches (lightSpawner). Says what it did; a try that did not put it out is not made
 * again for AGAIN_MS.
 */
export async function putOutSpawner(ctx: ActionContext, s: Spawner): Promise<string> {
  const { bot } = ctx;
  const book = bookOf(bot);
  const key = keyOf(s);
  const means = meansOf(inventoryOf(bot), lightingUnderWay(s));
  const t0 = Date.now();
  // 20e4: in cobwebs with neither a sword nor shears: a side free of webs, else torches (putOutPastWebs).
  const pastWebs = pastWebsWanted({ cutter: carriesWebCutter(bot), bodyDigs: cobwebKnobs.bodyDigs, webNear: websNear(bot, s) });
  // nest1 (spawnerKnobs.nearer): the try before failed for the place it was dug from: up to it first.
  const nearer = book.nearer?.delete(key) === true;
  try {
    if (means === "mine" && pastWebs) return await putOutPastWebs(ctx, s);
    if (means === "mine") {
      if (nearer) {
        await runGoal(ctx, new goals.GoalNear(s.x, s.y, s.z, NEARER_TO), NEARER_WALK_MS, `up to ${spawnerName(s)}`).catch((error) => {
          if (ctx.signal.aborted) throw error;
        });
        stopNavigation(bot);
      }
      if (bot.blockAt(new Vec3(s.x, s.y, s.z))?.name === "spawner") await mine(ctx, { x: s.x, y: s.y, z: s.z }, { allowNoDrop: true, pickUp: false, vein: false });
      const gone = bot.blockAt(new Vec3(s.x, s.y, s.z))?.name !== "spawner";
      if (!gone) {
        book.quiet.set(key, Date.now() + AGAIN_MS);
        return `${spawnerName(s)} at ${at(s)}: dug, but it still stands`;
      }
      book.spawners.delete(key);
      return `broke ${spawnerName(s)} at ${at(s)} with the pickaxe in ${((Date.now() - t0) / 1000).toFixed(1)} s: no more ${mobsOf(s)} spawn there; those about are the last`;
    }
    if (means === "torches") {
      const lit = await lightSpawner(ctx, s, { webFree: pastWebs && spawnerKnobs.webTorches });
      if (!lit.done) book.quiet.set(key, Date.now() + (lit.brokenOff ? LIGHT_AGAIN_MS : lit.noSpot && pastWebs && spawnerKnobs.webTorches ? PARTLY_LIT_AGAIN_MS : AGAIN_MS));
      else s.lit = true;
      return lit.text;
    }
    return `${spawnerName(s)} at ${at(s)}: no pickaxe and no torches to put it out with`;
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    const words = error instanceof Error ? error.message : String(error);
    // nest1 (spawnerKnobs.nearer): not from there: from beside it next, once.
    const again = spawnerKnobs.nearer && !nearer && means === "mine" && s.kind === "cave_spider" && NOT_FROM_THERE.test(words);
    if (again) (book.nearer ??= new Set()).add(key);
    book.quiet.set(key, Date.now() + (again ? NEARER_AGAIN_MS : AGAIN_MS));
    return `${spawnerName(s)} at ${at(s)} not put out: ${words.slice(0, 160)}${again ? "; from beside it next" : ""}`;
  }
}

/** 20e4: a cobweb within WEBS_NEAR of the spawner (across, up and down). */
function websNear(bot: Bot, s: Vec3Like): boolean {
  for (let dx = -WEBS_NEAR; dx <= WEBS_NEAR; dx++)
    for (let dy = -WEBS_NEAR; dy <= WEBS_NEAR; dy++)
      for (let dz = -WEBS_NEAR; dz <= WEBS_NEAR; dz++) if (bot.blockAt(new Vec3(s.x + dx, s.y + dy, s.z + dz))?.name === "cobweb") return true;
  return false;
}

const FACE_WORDS: Record<string, string> = { "0,-1,0": "underside", "0,1,0": "top", "0,0,-1": "north face", "0,0,1": "south face", "-1,0,0": "west face", "1,0,0": "east face" };

/**
 * 20e4 (spawnerKnobs.webSide, .webTorches; docs/phases/20e4.md): the spawner put out with neither a sword nor shears carried and
 * cobwebs about it (a pickaxe carried). webSide: to the cheapest stand a walk reaches from which a face is seen past every web
 * (spawnerSide.ts sideStands; the walk digs rock and planks, never a web: 20e's swordOnly), to its middle, and mined there on
 * that line (blocks.ts webFree: the rock on it dug first). webTorches: with no such stand, or its walk or dig failed, its room lit
 * (lightSpawner, every click past the webs) with the torches carried or made. Else not put out, and why.
 */
async function putOutPastWebs(ctx: ActionContext, s: Spawner): Promise<string> {
  const { bot } = ctx;
  const book = bookOf(bot);
  const key = keyOf(s);
  const t0 = Date.now();
  const feet = bot.entity.position;
  const stands = spawnerKnobs.webSide ? sideStands(cellReadOf(bot), s, { x: feet.x, y: feet.y, z: feet.z }, { count: SIDE_STANDS }) : [];
  // The walks here never dig the spawner (the pathfinder digs what is in its way, and its dig's sight passes a web: every line to
  // a spawner webbed all round crosses one); it is dug only on a line past every web (mine's webFree).
  const held = new Set([new Vec3(s.x, s.y, s.z).toString()]);
  let why = !spawnerKnobs.webSide ? "" : stands.length === 0 ? "no stand within 5 of it sees a face of it past every cobweb" : "";
  if (stands.length > 0) {
    let reached: SideStand | null = null;
    book.walkingSide = true;
    try {
      const goal = new goals.GoalCompositeAny(stands.map((st) => new goals.GoalBlock(st.feet.x, st.feet.y, st.feet.z)));
      await withUnbreakable(bot, held, () => runGoal(ctx, goal, Math.min(SIDE_WALK_MS, defaultNavTimeout(offSpawner(s, feet))), `to a side of ${spawnerName(s)} past its cobwebs`));
      const here = bot.entity.position.floored();
      reached = stands.find((st) => st.feet.x === here.x && st.feet.y === here.y && st.feet.z === here.z) ?? null;
      if (!reached) why = `the walk to a side of it past every cobweb ended at ${at(here)}, off every stand`;
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      why = `no way to a side of it past every cobweb: ${(error instanceof Error ? error.message : String(error)).slice(0, 120)}`;
    } finally {
      book.walkingSide = false;
    }
    if (reached) {
      // The plan's line is from the stand's middle: the bot there, at rest.
      await walkToCell(ctx, new Vec3(reached.feet.x, reached.feet.y, reached.feet.z), { ms: 3000, sprint: false, precise: true, done: (atCell) => atCell });
      try {
        await mine(ctx, { x: s.x, y: s.y, z: s.z }, { allowNoDrop: true, pickUp: false, vein: false, webFree: true });
        if (bot.blockAt(new Vec3(s.x, s.y, s.z))?.name !== "spawner") {
          book.spawners.delete(key);
          const dug = reached.own.length + reached.digs.length;
          const face = FACE_WORDS[`${reached.face.x},${reached.face.y},${reached.face.z}`] ?? "side";
          return `broke ${spawnerName(s)} at ${at(s)} with the pickaxe from its ${face}, past every cobweb (neither a sword nor shears carried: a cobweb is mined only with them), standing at ${at(reached.feet)}${dug > 0 ? `, ${dug} block${dug === 1 ? "" : "s"} dug on the way to that side` : ""}, in ${((Date.now() - t0) / 1000).toFixed(1)} s: no more ${mobsOf(s)} spawn there; those about are the last`;
        }
        why = "dug from a side past every cobweb, but it still stands";
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        why = `from ${at(reached.feet)}: ${(error instanceof Error ? error.message : String(error)).slice(0, 160)}`;
      }
    }
  }
  // 20e5 (spawnerKnobs.fewTorches): a lighting under way goes on with fewer than 4.
  if (spawnerKnobs.webTorches && torchMeans(inventoryOf(bot), lightingUnderWay(s))) {
    const lit = await withUnbreakable(bot, held, () => lightSpawner(ctx, s, { webFree: true }));
    // 20e4 (spawnerKnobs.webNiches): broken off for its time alone, a torch set: on at once (lightAgainMs).
    if (!lit.done) book.quiet.set(key, Date.now() + (lit.brokenOff ? lightAgainMs(lit) : lit.noSpot ? PARTLY_LIT_AGAIN_MS : AGAIN_MS));
    else s.lit = true;
    return `${spawnerName(s)} at ${at(s)} in cobwebs, neither a sword nor shears carried${why ? ` (${why})` : ""}: ${lit.text}`;
  }
  book.quiet.set(key, Date.now() + AGAIN_MS);
  return `${spawnerName(s)} at ${at(s)} not put out: in cobwebs, neither a sword nor shears carried${why ? `; ${why}` : ""}${spawnerKnobs.webTorches ? "; and no torches to light its room, nor coal and sticks to make them" : ""}`;
}

/** The block light the client reads at a cell (0 when it has none: the server sends none for a torch set). */
function clientLight(bot: Bot, c: Vec3Like): number {
  const world = bot.world as unknown as { getBlockLight?: (p: Vec3) => number };
  try {
    return world.getBlockLight?.(new Vec3(c.x, c.y, c.z)) ?? 0;
  } catch {
    return 0;
  }
}

/** The spawn cells still dark (block light SPAWN_LIGHT_MAX or less): the light worked out from the sources within 19 of the spawner, or the client's where more. */
export function darkCells(bot: Bot, s: Vec3Like, cells: readonly Vec3Like[]): Vec3Like[] {
  const ids = Object.keys(EMITS).map((n) => bot.registry.blocksByName[n]?.id).filter((id): id is number => id !== undefined);
  const found = bot.findBlocks({ point: new Vec3(s.x, s.y, s.z), matching: ids, maxDistance: SPAWN_ACROSS + 15, count: 256 }) as Vec3[];
  const sources = found.map((p) => ({ x: p.x, y: p.y, z: p.z, level: EMITS[bot.blockAt(p)?.name ?? ""] ?? 0 })).filter((p) => p.level > 0);
  const light = blockLightOf((p) => lightPasses(bot.blockAt(new Vec3(p.x, p.y, p.z))), sources, cells);
  return cells.filter((c) => Math.max(light.get(keyOf(c)) ?? 0, clientLight(bot, c)) <= SPAWN_LIGHT_MAX);
}

/**
 * Lights the spawner's spawn cells over SPAWN_LIGHT_MAX: to it first, then a torch at a time where it lights the most dark
 * cells (the spawner's top, the floor), the light read back from the client after each; torches made from coal and
 * sticks when the carried ones run out. Done once no spawn cell reads SPAWN_LIGHT_MAX or less.
 */
export async function lightSpawner(ctx: ActionContext, s: Spawner, opts: { webFree?: boolean } = {}): Promise<{ done: boolean; text: string; brokenOff?: boolean; noSpot?: boolean; timeUp?: boolean; placed?: number }> {
  const { bot } = ctx;
  const t0 = Date.now();
  // Torches one at a time take a while: under a group's arrows the lighting gives way (z2e-s8's room, the server test's first
  // "torches" run: 4 skeletons, dead in the lighting), the reflexes then, and again once they let it.
  const pressed = (): string | null => {
    if (bot.health <= LIGHT_LOW) return `health ${Math.round(bot.health)}/20`;
    const close = nearbyEntities(bot, { kind: "hostile", maxDistance: AT_HAND }).length;
    if (close > AT_HAND_MOST) return `${close} mobs at hand`;
    if (Date.now() - t0 > LIGHT_MS) return `${LIGHT_MS / 1000} s up`;
    return null;
  };
  const lookup: Lookup = (p) => bot.blockAt(new Vec3(p.x, p.y, p.z));
  const centre = new Vec3(s.x + 0.5, s.y, s.z + 0.5);
  // 20e4 (webFree with spawnerKnobs.webNiches): no walk up to it first: place walks to each spot.
  const walkUp = !(opts.webFree && spawnerKnobs.webNiches);
  if (walkUp && bot.entity.position.distanceTo(centre) > 3) {
    await runGoal(ctx, new goals.GoalNear(s.x, s.y, s.z, 2), 15_000, `to ${spawnerName(s)}`).catch((error) => {
      if (ctx.signal.aborted) throw error;
    });
    stopNavigation(bot);
  }
  const carried = (): number => bot.inventory.items().filter((i) => i.name === "torch").reduce((a, i) => a + i.count, 0);
  let placed = 0;
  let niches = 0;
  const refused = new Set<string>();
  for (let round = 0; round < MAX_TORCHES + 8 && placed < MAX_TORCHES; round++) {
    const cells = spawnCells(lookup, s, s.kind);
    const dark = darkCells(bot, s, cells);
    const press = dark.length > 0 ? pressed() : null;
    if (press) return { done: false, brokenOff: true, timeUp: press === `${LIGHT_MS / 1000} s up`, placed, text: `${placed} torches round ${spawnerName(s)} at ${at(s)}, ${dark.length} cells still dark; broken off: ${press}` };
    if (dark.length === 0) return { done: true, text: `lit the room of ${spawnerName(s)} at ${at(s)} with ${placed} torches${niches > 0 ? ` (${niches} in niches dug into the rock beside it)` : ""}: every cell round it reads block light 12 or more, nothing spawns there any more` };
    if (carried() === 0) {
      const has = inventoryOf(bot);
      const quiet = (error: unknown): false => {
        if (ctx.signal.aborted) throw error;
        return false;
      };
      if ((has.stick ?? 0) === 0) await craft(ctx, "stick", 4).catch(quiet);
      const made = await craft(ctx, "torch", 4).then(() => true, quiet);
      if (!made || carried() === 0) return { done: false, text: `${placed} torches round ${spawnerName(s)} at ${at(s)}, ${dark.length} cells still dark (block light 11 or less): no torches left and none to make` };
    }
    // A spot on a solid top (the floor, the spawner's own top), empty, within the spawn volume.
    // 20e5 (webFree, spawnerKnobs.openSpots): one a torch can be put in (no web, no rail: place refuses those at once).
    const open0 = opts.webFree && spawnerKnobs.openSpots;
    const spots = cells.filter((c) => !refused.has(keyOf(c)) && lookup({ x: c.x, y: c.y - 1, z: c.z })?.boundingBox === "block" && (!open0 || REPLACEABLE.has(lookup(c)?.name ?? "")));
    // 20e5 (webFree, spawnerKnobs.wallTorches): with no floor spot left that lights a dark cell, one on a wall, an empty cell by
    // the room with rock beside it (wallTorchSpots), before a niche is dug, and set from where the bot stands (place's stayPut, no
    // walk). In the server test's first forms the walls in the webbed corridor came first (picked with the floors, or after them)
    // and the walk to each, blind to the webs as the pathfinder is, dug into the rock east of the spawner and ended where no face
    // of the wall was seen past the webs: refused, and from there the floors and niches past the webs were refused too (16 torches,
    // 4 to 9 cells dark against the line's 0 to 3).
    const floorKeys = new Set(spots.map(keyOf));
    const here = bot.entity.position;
    const onFloor = pickTorchSpot(spots, dark, { x: here.x, y: here.y, z: here.z });
    const walls = !onFloor && opts.webFree && spawnerKnobs.wallTorches ? wallTorchSpots(lookup, cells).filter((c) => !refused.has(keyOf(c)) && !floorKeys.has(keyOf(c))) : [];
    const onWall = onFloor ? null : pickTorchSpot(walls, dark, { x: here.x, y: here.y, z: here.z });
    const open = onFloor ?? onWall;
    // 20e4 (webFree, spawnerKnobs.webNiches): none left: a niche dug into the rock beside the room (torchNiches).
    const niche = !open && opts.webFree && spawnerKnobs.webNiches ? pickTorchSpot(torchNiches(lookup, cells).filter((c) => !refused.has(keyOf(c))), dark, { x: here.x, y: here.y, z: here.z }) : null;
    const spot = open ?? niche;
    if (!spot) return { done: false, noSpot: true, text: `${placed} torches round ${spawnerName(s)} at ${at(s)}, ${dark.length} cells still dark: no spot left to put one` };
    try {
      if (niche) {
        await mine(ctx, niche, { allowNoDrop: true, pickUp: false, vein: false, webFree: true });
        niches += 1;
      }
      // 20e4 (webFree, putOutPastWebs): every click past the cobwebs. 20e5: a wall torch from where the bot stands.
      await place(ctx, "torch", spot, opts.webFree ? { webFreeClick: true, ...(onWall && !niche ? { stayPut: true } : {}) } : {});
      placed += 1;
      // 20e5 (spawnerKnobs.fewTorches): the lighting under way from now on (lightingUnderWay).
      s.torchesSet = (s.torchesSet ?? 0) + 1;
      try {
        const how = niche ? "niche" : floorKeys.has(keyOf(spot)) ? "floor" : "wall";
        (bot.emit as (event: string, data: unknown) => boolean)("spawner_torch", { at: spot, dark: dark.length, ms: Date.now() - t0, how });
      } catch {
        // the trace's trouble only
      }
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      refused.add(keyOf(spot));
      try {
        // 20e5: a refused spot, for the trace and the server test (webSpawner20e.itest.ts counts them).
        const how = niche ? "niche" : floorKeys.has(keyOf(spot)) ? "floor" : "wall";
        (bot.emit as (event: string, data: unknown) => boolean)("spawner_torch_refused", { at: spot, how, why: (error instanceof Error ? error.message : String(error)).slice(0, 200), ms: Date.now() - t0 });
      } catch {
        // the trace's trouble only
      }
    }
    // The light update reaches the client a tick or two after the block.
    await sleep(ctx, 250);
  }
  const left = darkCells(bot, s, spawnCells(lookup, s, s.kind)).length;
  return { done: left === 0, text: `${placed} torches round ${spawnerName(s)} at ${at(s)}${left ? `, ${left} cells still dark` : ": lit"}` };
}

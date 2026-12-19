// Round 17f (docs/phases/17f.md): z17f-s7 (the line f6d87da5, server 7, z1-dragon-from-nothing, vanilla perception), "tried to
// swim in lava" in the Nether at 89.3 min. In full iron (no golden helmet yet), a shield, an iron sword, it came through its
// portal at (-2040.5, 68, 2353.5) with no gold; the arrival's own gold mining (netherGold.ts mineGoldOre) built a cobblestone
// pillar 10 high from the portal's floor to six ores in the roof 11 over it. Then the model's own programs: of the six
// nether_gold_ore its mc.findBlocks saw within 64 (four in a floor 46 off, two in the roof of a chimney 47 off with no floor
// under it down to the lava sea), mc.goTo({x: -2076, y: 88, z: 2336}, {range: 3}) took the roof's: from the floor of the
// cavern at y 75 it climbed and built itself up to y 90, mc.mine took the vein (3 ores, 19 nuggets: 44, one short of the
// helmet's 45). A ghast's ball came (step_aside); its next program, mc.mine of the floor's ore (-2065, 77, 2385), walked from
// the high shelf along its edge, one layer of netherrack over a drop of 49 to the lava sea; firm_ground (a ghast 6 off
// charging) began, the ball hit (20 to 17.7) and its burst took the layer and threw the bot over the edge: 56.5 down into the
// lava sea, dead 4.5 s later.
//
// The owner's word (2026-12-02, translated): "yes, the cause is rather the behaviour against ghasts, a burst can throw the bot
// more than 4 blocks up and so past any of the safeties. Rather see to it that the bot in its gold search does not keep wanting
// to build itself up to ceilings because it often sees gold veins there; he should rather stay on the floor and search there,
// even when he saw something at the ceiling. Above all when he has seen a ghast in the last 60 seconds he should [not] mine gold
// at ceilings where a deep edge is near under it. But otherwise too he should rather prefer gold on the floor and rather search
// on, the farther away the gold at the ceiling is, but of course when it is right above him he can briefly build himself up to
// it." The firm_ground, the step aside and the hit back stay as they are: the answer is not to be up there.
//
// So, behind ceilingGoldKnobs.floor ("on"; "off": the line, CEILING_GOLD=off), in the Nether, for nether_gold_ore:
// - floor gold: a player mines it from a stand on the floor the bot walks (floorStandsOf: a cell with a full block under it, its
//   feet and head cells open, whose eyes see the ore within the reach, vanilla.ts blockSight; walkRegion: the stands a walk
//   reaches from the bot's feet, a step up of one, a drop of three at most, no block placed): always fine;
// - gold in a ceiling (no such stand: none sees it, or those that do hang in the roof or stand up a cliff, off the floor the
//   bot walks): fine only right over the bot (OVER_ACROSS across from its feet) and a short build up (at most SHORT_UP blocks
//   under the feet to reach it); else it is left: the search goes on along the floor;
// - floor gold first: the body's own gold mining (netherGold.ts goldOreLook) takes the nearest floor gold in sight, the
//   ceiling's right over the bot only when there is none; mc.collect skips the ceiling's (blocks.ts CollectOptions skipCell);
// - the model's own mc.mine and mc.goTo to a nether_gold_ore in a ceiling are refused with the reason, and the floor's gold in
//   sight named (ceilingGoldRefusal; api.ts).
// Behind ceilingGoldKnobs.ghast ("on"; "off": CEILING_GOLD_GHAST=off), with the floor rule: a ghast seen within GHAST_SEEN_MS
// (in view within GHAST_SEEN_RANGE, or a shot of one at the bot: noteGhastSeen from the reflexes' tick) and a deep edge near
// under the ceiling's gold (a column within EDGE_NEAR of the bot's feet at its floor's level that the health does not outlive
// by 7b's margin, fightEdge.ts columnDrop against unsafeDrop, as 8m weighs a deep edge): not even the short build up.
//
// Round 17f2 (docs/phases/17f2.md), the owner's answers to 17f's questions (2026-12-02, translated): "what is meant by
// across? he can simply walk under the gold, more than 12 blocks away from him should not be mined at the ceilings, otherwise he
// can build himself up"; "yes, when the gold at ceilings is too far away he should search on the floor or in tunnels"; "yes,
// also give the model the info that far gold ores at the ceiling are not to be preferred and that it should rather look near
// the floor".
// So, behind ceilingGoldKnobs.near ("on"; "off": 17f's right over the bot, CEILING_GOLD_NEAR=off), with the floor rule: gold
// in a ceiling is taken when it is within NEAR_GOLD of the bot, measured as mc.findBlocks measures what the model reads (the
// feet to the ore's middle, straight), and a stand on the floor the bot walks lies under it (underStandOf: a column within
// OVER_ACROSS of its middle, open from under the ore down to that floor, the stand within NEAR_GOLD of the ore too: the build
// up at most 6); the body walks there first along the floor (walkUnderCeilingGold: mc.mine, mc.goTo, mc.collect and the gold
// watch), then builds up from under it as before. Farther, or with no floor under it (open space down from it), it is left: the
// search goes on near the floor and in tunnels (the watch's strip). Floor gold first, and the ghast's 60 s, as 17f (the deep
// edge read round the stand under it, where the build up stands).
// Behind ceilingGoldKnobs.fall ("on"; "off": 7w's catch as before, CEILING_GOLD_FALL=off): the drops of such a vein. On the
// place the vein's first ore drops onto the pillar's top and is picked up; its next ones, a column over, would fall to the
// floor three under the feet, so 7w's catch (blocks.ts catchUnder) set a block under each in the roof and the drop rested in
// the ore's own cell, five over the feet, out of the pickup's reach ("no way there": 3 to 11 of a rep's nuggets left up there,
// 4 reps of 4). For nether gold ore in a ceiling over the pickup's reach no block goes under it (ceilingDropFalls): the drop
// falls to the floor under it, which the gather reflex fetches (loot.ts MINED_DOWN); over lava, or a fall it cannot follow,
// the catch as before.
//
// Round 18g (docs/phases/18g.md), the owner's answers to 17f2's questions (2026-12-03, translated): "yes, right above him
// that should count too when there is no lava around, normal gold in range he can mine at the ceiling even when there is
// nothing under it, he should just, as in normal mining already, place a block under it if possible to catch the drop, the
// model can get a short hint on gold farming in this regard in the Nether kit". So, with the near rule:
// - behind ceilingGoldKnobs.overhead ("on"; "off": 17f2's 12, CEILING_GOLD_OVERHEAD=off): gold right over the bot (its middle
//   OVER_ACROSS across from the feet at most) up to OVERHEAD_UP over the feet (12 to 14: a build up of 7 to 9) counts too, with a
//   stand on the walked floor under it (underStandOf, up to OVERHEAD_UP under the ore) and no lava about (lavaAbout: no lava open
//   to the air within LAVA_ABOUT across of the stand under it, from LAVA_UNDER under its floor up to the ore; a pocket shut in
//   the rock is none); with lava about it is left ("lava");
// - behind ceilingGoldKnobs.open ("on"; "off": 17f2's left, CEILING_GOLD_OPEN=off): gold within NEAR_GOLD with no stand on the
//   walked floor under it (open space or rock under it) is taken ("open"): the reach goes to it as to any block (the pathfinder's
//   way, as before 17f), and 7w's catch (blocks.ts catchUnder) sets a block under it where it can: 17f2's `fall` (no catch, the
//   drop falls to the floor under it) holds only for a floor within OVERHEAD_UP under the ore (openDropCaught), and no catch
//   where the underside is the only face the eyes see (catchHidesOre: the block would cover the face the dig needs); the
//   ghast's 60 s as 17f (a deep edge near under the ore or near the feet: left);
// - behind ceilingGoldKnobs.hint ("on"; "off": 15b's words, CEILING_GOLD_HINT=off): the Nether kit line's short hint on the
//   ceiling's gold (earlyGear.ts NETHER_GOLD_FIRST_18G).
// Farther gold in a ceiling (more than NEAR_GOLD off and not right overhead) is left as 17f2's; floor gold first as 17f.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import type { ActionContext } from "./context";
import { ActionError } from "./errors";
import { columnDrop, unsafeDrop } from "./fightEdge";
import { perceivedFindBlocks } from "./perception";
import { entityInView } from "./sight";
import { BLOCK_INTERACTION_RANGE, blockSight, eyesOf, faceSight } from "./vanilla";

/**
 * 17f: "on" (the defaults): the owner's word of 2026-12-02; "off": the line (CEILING_GOLD=off, CEILING_GOLD_GHAST=off).
 * 17f2: `near` "on": the owner's answers of 2026-12-02 (gold in a ceiling within NEAR_GOLD of the bot with a floor under it,
 * walked under and built up to); "off": 17f's line, right over the bot only (CEILING_GOLD_NEAR=off).
 */
export const ceilingGoldKnobs: {
  floor: "on" | "off";
  ghast: "on" | "off";
  near: "on" | "off";
  fall: "on" | "off";
  overhead: "on" | "off";
  open: "on" | "off";
  hint: "on" | "off";
} = {
  floor: (process.env.CEILING_GOLD ?? "on").trim().toLowerCase() === "off" ? "off" : "on",
  ghast: (process.env.CEILING_GOLD_GHAST ?? "on").trim().toLowerCase() === "off" ? "off" : "on",
  near: (process.env.CEILING_GOLD_NEAR ?? "on").trim().toLowerCase() === "off" ? "off" : "on",
  /** 17f2: "on": no catch block under nether gold ore in a ceiling over the pickup's reach (its drop falls to the floor); "off": 7w's catch (CEILING_GOLD_FALL=off). */
  fall: (process.env.CEILING_GOLD_FALL ?? "on").trim().toLowerCase() === "off" ? "off" : "on",
  /** 18g: "on": gold right over the bot up to OVERHEAD_UP over the feet counts too, with no lava about; "off": 17f2's 12 (CEILING_GOLD_OVERHEAD=off). */
  overhead: (process.env.CEILING_GOLD_OVERHEAD ?? "on").trim().toLowerCase() === "off" ? "off" : "on",
  /** 18g: "on": gold within NEAR_GOLD with no floor under it taken, 7w's catch under it where possible; "off": 17f2's left (CEILING_GOLD_OPEN=off). */
  open: (process.env.CEILING_GOLD_OPEN ?? "on").trim().toLowerCase() === "off" ? "off" : "on",
  /** 18g: "on": the Nether kit line's short hint on the ceiling's gold (earlyGear.ts); "off": 15b's words (CEILING_GOLD_HINT=off). */
  hint: (process.env.CEILING_GOLD_HINT ?? "on").trim().toLowerCase() === "off" ? "off" : "on"
};

/** A stand's feet this far across from the ore (the eyes in its middle within the reach of the ore's nearest face). */
const STAND_ACROSS = 4;
/** A stand's feet from this far under the ore (the eyes 4.4 under its bottom face) to this far over it. */
const STAND_DOWN = 6;
const STAND_UP = 3;
/** The stands of one ore looked for at most (the nearest first). */
const STANDS_MAX = 12;
/** The walk's region: this far round the bot and the stands across, this far under and over them, at most this many stands. */
const REGION_PAD = 8;
const REGION_DOWN = 12;
const REGION_UP = 6;
const REGION_MAX = 6000;
/** A walk steps up one block, or drops this far at most (a fall of 3 hurts nothing). */
const WALK_DROP = 3;
/** "Right over him": the ore's middle this far across from the bot's feet at most (its own column and the next). */
export const OVER_ACROSS = 2;
/** "Briefly": at most this many blocks built under the feet to reach the ore's bottom face from where the bot stands. */
export const SHORT_UP = 3;
/** The reach a build up is counted for (vanilla's 4.5, a margin for the eyes' place on the pillar). */
const BUILD_REACH = 4;
/**
 * 17f2, the owner's "more than 12 blocks away from him": gold in a ceiling this far from the bot at most, the feet to the ore's
 * middle (the distance mc.findBlocks gives the model); the stand under it this far from it at most too.
 */
export const NEAR_GOLD = 12;
/**
 * 18g, the owner's "right above him that should count too": gold right over the bot (OVER_ACROSS) this many blocks over the
 * feet at most counts beyond NEAR_GOLD (12 to 14 over the feet: a build up of 7 to 9), with no lava about.
 */
export const OVERHEAD_UP = 14;
/** 18g, "when there is no lava around": no lava open to the air this far across from the stand under the ore (its column) ... */
export const LAVA_ABOUT = 8;
/** 18g: ... from this far under the stand's floor (a pit or a pool beside the build up) up to the ore's level and one over. */
export const LAVA_UNDER = 3;
/**
 * 17f2: a drop resting in the ore's own cell this far over the feet or more is out of the pickup's reach (the body's box, 1.8
 * high, grown half a block up: 2.3 over the feet).
 */
export const PICKUP_OVER = 3;
/** The owner's 60 seconds. */
export const GHAST_SEEN_MS = 60_000;
/** A ghast in view this near is seen (its follow range: the distance it takes a player as its target from). */
export const GHAST_SEEN_RANGE = 100;
/** A deep edge this near across the bot's feet, at its floor's level, is "near under" the ceiling's gold over it. */
export const EDGE_NEAR = 3;
/** The look for ghasts in view at most this often (the reflexes' tick is 250 ms). */
const GHAST_LOOK_MS = 500;
/** The floor's gold in sight looked for this far, for the refusal's words. */
const FLOOR_LOOK = 64;
/** The body's walk region kept this long for the same feet cell (the gold watch looks every 2 s). */
const REGION_KEEP_MS = 5000;

type BlockLookup = (p: Vec3) => { name: string; boundingBox: string } | null;
const BURNING = new Set(["lava", "fire", "soul_fire", "magma_block"]);

/** A full block that holds the feet (not lava, fire or magma). */
function floorCell(b: { name: string; boundingBox: string } | null): boolean {
  return !!b && b.boundingBox === "block" && !BURNING.has(b.name);
}

/** An open cell the body can stand in (no shape, no lava nor fire). */
function openCell(b: { name: string; boundingBox: string } | null): boolean {
  return !!b && b.boundingBox !== "block" && !BURNING.has(b.name) && b.name !== "water";
}

/** The distance from `eye` to the nearest point of the block at `p`. */
function toBlock(eye: Vec3Like, p: Vec3Like): number {
  const dx = Math.max(p.x - eye.x, 0, eye.x - (p.x + 1));
  const dy = Math.max(p.y - eye.y, 0, eye.y - (p.y + 1));
  const dz = Math.max(p.z - eye.z, 0, eye.z - (p.z + 1));
  return Math.hypot(dx, dy, dz);
}

/** A cell the body stands in: a full block under it, its feet and head cells open. */
function standCell(blockAt: BlockLookup, x: number, y: number, z: number): boolean {
  return openCell(blockAt(new Vec3(x, y, z))) && openCell(blockAt(new Vec3(x, y + 1, z))) && floorCell(blockAt(new Vec3(x, y - 1, z)));
}

const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;
const SIX: ReadonlyArray<readonly [number, number, number]> = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/**
 * 17f (pure): the stands from which a player mines the ore at `ore`: a cell with a full block under it (the ore itself, or the
 * vein, may be that block), its feet and head cells open, whose eyes (1.62 over the feet, in the cell's middle) are within the
 * reach of the ore and see it (`sees`, vanilla.ts blockSight); the nearest first, STANDS_MAX at most. None: gold no stand
 * reaches (in a ceiling over open space, in a cliff's face).
 */
export function floorStandsOf(blockAt: BlockLookup, sees: (eye: Vec3, ore: Vec3) => boolean, ore: Vec3Like): Vec3Like[] {
  const o = new Vec3(Math.floor(ore.x), Math.floor(ore.y), Math.floor(ore.z));
  const cells: Array<{ d: number; x: number; y: number; z: number }> = [];
  for (let dy = -STAND_DOWN; dy <= STAND_UP; dy++) {
    for (let dx = -STAND_ACROSS; dx <= STAND_ACROSS; dx++) {
      for (let dz = -STAND_ACROSS; dz <= STAND_ACROSS; dz++) {
        const d = toBlock({ x: o.x + dx + 0.5, y: o.y + dy + 1.62, z: o.z + dz + 0.5 }, o);
        if (d <= BLOCK_INTERACTION_RANGE) cells.push({ d, x: o.x + dx, y: o.y + dy, z: o.z + dz });
      }
    }
  }
  cells.sort((a, b) => a.d - b.d);
  const out: Vec3Like[] = [];
  for (const c of cells) {
    if (!standCell(blockAt, c.x, c.y, c.z) || !sees(new Vec3(c.x + 0.5, c.y + 1.62, c.z + 0.5), o)) continue;
    out.push({ x: c.x, y: c.y, z: c.z });
    if (out.length >= STANDS_MAX) break;
  }
  return out;
}

export interface WalkRegion {
  has(stand: Vec3Like): boolean;
  /** Whether the walk was followed to its end within the box (else a stand not in it is not known to be off the floor). */
  complete: boolean;
  /** The box it was looked in. */
  box: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number };
  size: number;
}

/** The box round the feet and the points `also`, REGION_PAD across, REGION_DOWN under and REGION_UP over. */
export function regionBox(feet: Vec3Like, also: readonly Vec3Like[]): WalkRegion["box"] {
  const xs = [feet.x, ...also.map((p) => p.x)].map(Math.floor);
  const ys = [feet.y, ...also.map((p) => p.y)].map(Math.floor);
  const zs = [feet.z, ...also.map((p) => p.z)].map(Math.floor);
  return { x0: Math.min(...xs) - REGION_PAD, x1: Math.max(...xs) + REGION_PAD, y0: Math.min(...ys) - REGION_DOWN, y1: Math.max(...ys) + REGION_UP, z0: Math.min(...zs) - REGION_PAD, z1: Math.max(...zs) + REGION_PAD };
}

/**
 * 17f (pure): the floor the bot walks: the stands a walk reaches from `feet` within `box` with no block placed nor dug (the four
 * ways, the next column's stand a step up of one, level, or a drop of up to WALK_DROP through open cells). The bot's own cell
 * counts whatever is under it. A walk up a cliff or onto a knob of the roof is no part of it: there a player builds himself up.
 */
export function walkRegion(blockAt: BlockLookup, feet: Vec3Like, box: WalkRegion["box"], max = REGION_MAX): WalkRegion {
  const memo = new Map<string, boolean>();
  const stand = (x: number, y: number, z: number): boolean => {
    const k = key(x, y, z);
    let v = memo.get(k);
    if (v === undefined) memo.set(k, (v = standCell(blockAt, x, y, z)));
    return v;
  };
  const inBox = (x: number, y: number, z: number): boolean => x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1 && z >= box.z0 && z <= box.z1;
  const start = { x: Math.floor(feet.x), y: Math.floor(feet.y + 0.01), z: Math.floor(feet.z) };
  const seen = new Set<string>([key(start.x, start.y, start.z)]);
  const queue: Array<{ x: number; y: number; z: number }> = [start];
  let complete = true;
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i];
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = c.x + dx;
      const z = c.z + dz;
      let y: number | null = null;
      if (stand(x, c.y + 1, z) && openCell(blockAt(new Vec3(c.x, c.y + 2, c.z)))) y = c.y + 1;
      else {
        // Level, or a drop through the next column's open cells (its head cell at the walk's level open too).
        for (let dy = 0; dy >= -WALK_DROP; dy--) {
          if (stand(x, c.y + dy, z)) {
            y = c.y + dy;
            break;
          }
          if (!openCell(blockAt(new Vec3(x, c.y + dy, z))) || !openCell(blockAt(new Vec3(x, c.y + dy + 1, z)))) break;
        }
      }
      if (y === null || !inBox(x, y, z)) continue;
      const k = key(x, y, z);
      if (seen.has(k)) continue;
      if (seen.size >= max) {
        complete = false;
        continue;
      }
      seen.add(k);
      queue.push({ x, y, z });
    }
  }
  return { has: (p) => seen.has(key(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z))), complete, box, size: seen.size };
}

/** 17f (pure): the blocks built under the feet at `feet` (its y the feet's) for the eyes to reach the bottom face of `ore`. */
export function buildUpFor(feet: Vec3Like, ore: Vec3Like): number {
  return Math.max(0, Math.ceil(Math.floor(ore.y) - feet.y - 1.62 - BUILD_REACH));
}

/** 17f (pure): how far across the ore's middle is from the feet. */
export function acrossOf(feet: Vec3Like, ore: Vec3Like): number {
  return Math.hypot(Math.floor(ore.x) + 0.5 - feet.x, Math.floor(ore.z) + 0.5 - feet.z);
}

/** 17f2 (pure): the distance from the feet to the ore's middle, as mc.findBlocks gives it. */
export function goldDistance(feet: Vec3Like, ore: Vec3Like): number {
  return Math.hypot(Math.floor(ore.x) + 0.5 - feet.x, Math.floor(ore.y) + 0.5 - feet.y, Math.floor(ore.z) + 0.5 - feet.z);
}

/**
 * 18g (pure): gold right over the bot (its middle OVER_ACROSS across from the feet at most) at most OVERHEAD_UP over the feet:
 * the owner's "right above him", counted beyond NEAR_GOLD.
 */
export function overheadOf(feet: Vec3Like, ore: Vec3Like): boolean {
  return acrossOf(feet, ore) <= OVER_ACROSS && Math.floor(ore.y) - Math.floor(feet.y + 0.01) <= OVERHEAD_UP;
}

/**
 * 18g (pure): lava about a build up from `stand` to an ore at height `oreY` ("when there is no lava around"): a lava cell open
 * to the air (a face on a cell that is no full block and no lava: a pool, a fall, a flow; a pocket shut in the rock is none)
 * within LAVA_ABOUT across of the stand's column, from LAVA_UNDER under its floor up to one over the ore's level; the first
 * found, or null.
 */
export function lavaAbout(blockAt: BlockLookup, stand: Vec3Like, oreY: number): Vec3Like | null {
  const sx = Math.floor(stand.x);
  const sy = Math.floor(stand.y + 0.01);
  const sz = Math.floor(stand.z);
  for (let y = sy - 1 - LAVA_UNDER; y <= Math.floor(oreY) + 1; y++) {
    for (let dx = -LAVA_ABOUT; dx <= LAVA_ABOUT; dx++) {
      for (let dz = -LAVA_ABOUT; dz <= LAVA_ABOUT; dz++) {
        const x = sx + dx;
        const z = sz + dz;
        if (blockAt(new Vec3(x, y, z))?.name !== "lava") continue;
        for (const [ox, oy, oz] of SIX) {
          const n = blockAt(new Vec3(x + ox, y + oy, z + oz));
          if (n && n.boundingBox !== "block" && n.name !== "lava") return { x, y, z };
        }
      }
    }
  }
  return null;
}

/**
 * 17f2 (pure): the stand on the floor the bot walks under the ore ("he can simply walk under the gold"): of the columns
 * within OVER_ACROSS of the ore's middle, the floor down the column's open cells from the ore's level less one (a pillar there
 * builds straight up to it), a stand (standCell) on the walked floor (`walked`, walkRegion's has) within NEAR_GOLD of the ore's
 * middle; the ore's own column first (right under it: the ore seen from the pillar's top by more than its bottom face, which a
 * block set under the ore for its drop, blocks.ts catchUnder, would cover from a column beside it), then the nearer column, the
 * least build up, the nearest across to `feet`. Null: no floor the bot walks under it (open space down to a drop or the lava sea,
 * or rock between). 18g (`overhead`, gold right over the bot beyond NEAR_GOLD): a stand up to OVERHEAD_UP under the ore counts too.
 */
export function underStandOf(blockAt: BlockLookup, walked: (stand: Vec3Like) => boolean, ore: Vec3Like, feet: Vec3Like, overhead = false): Vec3Like | null {
  const o = { x: Math.floor(ore.x), y: Math.floor(ore.y), z: Math.floor(ore.z) };
  const deepest = overhead ? Math.max(NEAR_GOLD, OVERHEAD_UP) : NEAR_GOLD;
  let best: { s: Vec3Like; off: number; up: number; d: number } | null = null;
  for (let dx = -OVER_ACROSS; dx <= OVER_ACROSS; dx++) {
    for (let dz = -OVER_ACROSS; dz <= OVER_ACROSS; dz++) {
      if (Math.hypot(dx, dz) > OVER_ACROSS) continue;
      const x = o.x + dx;
      const z = o.z + dz;
      for (let y = o.y - 1; y >= o.y - deepest - 2; y--) {
        const b = blockAt(new Vec3(x, y, z));
        if (openCell(b)) continue;
        // The first cell down the column that is no open cell: a floor (a stand on it) or nothing to stand on.
        if (y < o.y - 1 && floorCell(b) && standCell(blockAt, x, y + 1, z)) {
          const s = { x, y: y + 1, z };
          const feetThere = { x: x + 0.5, y: y + 1, z: z + 0.5 };
          if (walked(s) && (goldDistance(feetThere, o) <= NEAR_GOLD || (overhead && o.y - s.y <= OVERHEAD_UP))) {
            const off = Math.hypot(dx, dz);
            const up = buildUpFor(feetThere, o);
            const d = Math.hypot(feetThere.x - feet.x, feetThere.z - feet.z);
            if (!best || off < best.off || (off === best.off && (up < best.up || (up === best.up && d < best.d)))) best = { s, off, up, d };
          }
        }
        break;
      }
    }
  }
  return best ? best.s : null;
}

/**
 * 17f (pure): a deep edge near the feet: of the columns within EDGE_NEAR across at the floor's level (the feet's y - 1), one
 * open whose drop the health does not outlive with 7b's margin (fightEdge.ts columnDrop against unsafeDrop; lava under it at any
 * depth); the bot's own column too (no floor under the feet).
 */
export function deepEdgeNear(blockAt: BlockLookup, feet: Vec3Like, health: number): boolean {
  const top = Math.floor(feet.y + 0.01) - 1;
  const x0 = Math.floor(feet.x);
  const z0 = Math.floor(feet.z);
  const deep = unsafeDrop(health);
  for (let dx = -EDGE_NEAR; dx <= EDGE_NEAR; dx++) {
    for (let dz = -EDGE_NEAR; dz <= EDGE_NEAR; dz++) {
      if (Math.hypot(dx, dz) > EDGE_NEAR + 0.5) continue;
      if (columnDrop(blockAt, x0 + dx, top, z0 + dz) >= deep) return true;
    }
  }
  return false;
}

/** 18g: "open", gold within NEAR_GOLD with no floor under it, taken (ceilingGoldKnobs.open). */
export type CeilingKind = "floor" | "over" | "open" | "ceiling" | "edge";

export interface CeilingVerdict {
  kind: CeilingKind;
  /** Whether the ore may be gone to and mined. */
  ok: boolean;
  /** The stand on the floor it is mined from (floor gold), or the nearest stand off the floor (a ceiling's gold), or null. */
  stand: Vec3Like | null;
  /** The blocks to build under the feet to reach it from where the bot stands (17f2's "over": from the stand under it), and how far across it is. */
  up: number;
  across: number;
  /** 17f2: the feet to the ore's middle (mc.findBlocks's distance). */
  distance: number;
  /**
   * 17f2: why a ceiling's gold is left: "far" (more than NEAR_GOLD from the bot), "open" (no stand on the walked floor under it;
   * 18g: on an "edge" too, gold with nothing under it left for the ghast's), 18g "lava" (right overhead beyond NEAR_GOLD with lava about).
   */
  why?: "far" | "open" | "lava";
}

export interface CeilingInput {
  ore: Vec3Like;
  feet: Vec3Like;
  /** The stands that reach the ore (floorStandsOf). */
  stands: readonly Vec3Like[];
  /** The floor the bot walks (walkRegion), over a box that holds the stands. */
  region: Pick<WalkRegion, "has" | "complete">;
  /** A ghast seen within GHAST_SEEN_MS (with the ghast knob on). */
  ghastSeen: boolean;
  /** A deep edge near the feet, or 17f2 near the stand `at` (asked only when it matters). */
  deepEdge: (at?: Vec3Like) => boolean;
  /**
   * 17f2 (ceilingGoldKnobs.near on): the stand on the walked floor under the ore (underStandOf), null with none; undefined: 17f's
   * line (right over the bot, a short build up).
   */
  under?: Vec3Like | null;
  /**
   * 18g (ceilingGoldKnobs.overhead on): gold right over the bot (overheadOf) beyond NEAR_GOLD counts with a stand under it and no
   * lava about (`lavaAbout`, asked of the stand under it only then).
   */
  overhead?: { lavaAbout: (stand: Vec3Like) => boolean };
  /** 18g (ceilingGoldKnobs.open on): gold within NEAR_GOLD with no stand under it is taken ("open"). */
  open?: boolean;
}

/**
 * 17f (pure): the owner's word for one nether_gold_ore: floor gold (a stand that reaches it on the floor the bot walks; or the
 * walk not followed to its end; or no stand above the feet: what lies level or lower is no build up) always; gold in a ceiling
 * (its stands, or the ore, two or more over the feet and off the floor the bot walks) right over the bot (OVER_ACROSS) with a
 * short build up (SHORT_UP) unless a ghast was seen lately with a deep edge near ("edge"); any other ceiling's gold left
 * ("ceiling": the search goes on along the floor).
 */
export function ceilingVerdict(input: CeilingInput): CeilingVerdict {
  const up = buildUpFor(input.feet, input.ore);
  const across = acrossOf(input.feet, input.ore);
  const distance = goldDistance(input.feet, input.ore);
  const floor = input.stands.find((s) => input.region.has(s));
  if (floor) return { kind: "floor", ok: true, stand: floor, up, across, distance };
  if (input.stands.length > 0 && !input.region.complete) return { kind: "floor", ok: true, stand: input.stands[0], up, across, distance };
  const stand = input.stands[0] ?? null;
  const low = Math.min(...input.stands.map((s) => Math.floor(s.y)), Math.floor(input.ore.y) - 1);
  if (low - Math.floor(input.feet.y + 0.01) <= 1) return { kind: "floor", ok: true, stand, up, across, distance };
  if (input.under !== undefined) {
    // 17f2: within NEAR_GOLD of the bot and a floor the bot walks under it: walked under, built up to from there.
    // 18g (input.overhead): right over the bot up to OVERHEAD_UP over the feet too, with a floor under it and no lava about.
    const overhead = !!input.overhead && distance > NEAR_GOLD && overheadOf(input.feet, input.ore);
    if (distance > NEAR_GOLD && !overhead) return { kind: "ceiling", ok: false, stand, up, across, distance, why: "far" };
    if (!input.under) {
      if (overhead || !input.open) return { kind: "ceiling", ok: false, stand, up, across, distance, why: overhead ? "far" : "open" };
      // 18g (input.open): within NEAR_GOLD with nothing under it: reached as any block, 7w's catch under it where it can be set;
      // the ghast's 60 s with a deep edge near under the ore (or near the feet): left.
      const cell = { x: Math.floor(input.ore.x), y: Math.floor(input.ore.y), z: Math.floor(input.ore.z) };
      if (input.ghastSeen && (input.deepEdge() || input.deepEdge(cell))) return { kind: "edge", ok: false, stand, up, across, distance, why: "open" };
      return { kind: "open", ok: true, stand, up, across, distance };
    }
    const under = input.under;
    const upThere = buildUpFor({ x: Math.floor(under.x) + 0.5, y: Math.floor(under.y), z: Math.floor(under.z) + 0.5 }, input.ore);
    if (overhead && input.overhead?.lavaAbout(under)) return { kind: "ceiling", ok: false, stand: under, up: upThere, across, distance, why: "lava" };
    if (input.ghastSeen && input.deepEdge(under)) return { kind: "edge", ok: false, stand: under, up: upThere, across, distance };
    return { kind: "over", ok: true, stand: under, up: upThere, across, distance };
  }
  if (across > OVER_ACROSS || up > SHORT_UP) return { kind: "ceiling", ok: false, stand, up, across, distance };
  if (input.ghastSeen && input.deepEdge()) return { kind: "edge", ok: false, stand, up, across, distance };
  return { kind: "over", ok: true, stand, up, across, distance };
}

// ---- the bot -----------------------------------------------------------------------------------------------------------

/** Whether the rule acts for this bot now: the knob on, in the Nether. */
export function ceilingRuleOn(bot: Bot): boolean {
  return ceilingGoldKnobs.floor === "on" && normalizeDimension(bot.game?.dimension) === "the_nether";
}

const ghastSeenAt = new WeakMap<Bot, { at: number; lookAt: number }>();

/**
 * 17f: the reflexes' tick (every tick, whatever runs): a ghast in view within GHAST_SEEN_RANGE noted as seen now; `shotAt` the
 * time of the last ghast's shot found coming at the bot (blastFloor.ts lastGhastShot), noted too.
 */
export function noteGhastSeen(bot: Bot, now = Date.now(), shotAt?: number | null): void {
  let s = ghastSeenAt.get(bot);
  if (!s) ghastSeenAt.set(bot, (s = { at: 0, lookAt: 0 }));
  if (typeof shotAt === "number" && shotAt > s.at) s.at = shotAt;
  if (now < s.lookAt || !bot.entity?.position || normalizeDimension(bot.game?.dimension) !== "the_nether") return;
  s.lookAt = now + GHAST_LOOK_MS;
  const me = bot.entity.position;
  for (const e of Object.values(bot.entities ?? {}) as Entity[]) {
    if (e.name !== "ghast" || !e.position || e === bot.entity || e.position.distanceTo(me) > GHAST_SEEN_RANGE) continue;
    if (entityInView(bot, e, undefined, undefined, GHAST_SEEN_RANGE)) {
      s.at = now;
      return;
    }
  }
}

/** For the tests: a ghast seen at `at` (null forgets it). */
export function markGhastSeen(bot: Bot, at: number | null): void {
  if (at === null) ghastSeenAt.delete(bot);
  else ghastSeenAt.set(bot, { at, lookAt: 0 });
}

/** The milliseconds since a ghast was last seen, or null with none within GHAST_SEEN_MS. */
export function ghastSeenAgo(bot: Bot, now = Date.now()): number | null {
  const at = ghastSeenAt.get(bot)?.at ?? 0;
  return at > 0 && now - at <= GHAST_SEEN_MS ? Math.max(0, now - at) : null;
}

/** The bot's own reads: its world's blocks, and the eyes' sight by vanilla.ts blockSight. */
function readsOf(bot: Bot): { blockAt: BlockLookup; fast: BlockLookup; sees: (eye: Vec3, ore: Vec3) => boolean } {
  const world = bot.world as unknown as Parameters<typeof blockSight>[0];
  const stateOf = (bot.world as unknown as { getBlockStateId?: (p: Vec3) => number }).getBlockStateId;
  const byState = (bot.registry as unknown as { blocksByStateId?: Record<number, { name: string; boundingBox: string }> }).blocksByStateId;
  // The stands and the walk read many cells: the state's kind, no Block made (an unloaded cell reads as air: no stand).
  const fast: BlockLookup = typeof stateOf === "function" && byState ? (p) => byState[stateOf.call(bot.world, p)] ?? null : (p) => bot.blockAt(p);
  return { blockAt: (p) => bot.blockAt(p), fast, sees: (eye, o) => "sight" in blockSight(world, eye, o) };
}

const regions = new WeakMap<Bot, { at: string; t: number; region: WalkRegion }>();

/** The bot's walk region over a box holding `points`, kept REGION_KEEP_MS for the same feet cell when its box holds them. */
export function walkRegionOf(bot: Bot, points: readonly Vec3Like[], now = Date.now()): WalkRegion {
  const feet = bot.entity.position;
  const at = key(Math.floor(feet.x), Math.floor(feet.y + 0.01), Math.floor(feet.z));
  const kept = regions.get(bot);
  const holds = (b: WalkRegion["box"]): boolean => points.every((p) => p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1 && p.z >= b.z0 && p.z <= b.z1);
  if (kept && kept.at === at && now - kept.t <= REGION_KEEP_MS && holds(kept.region.box)) return kept.region;
  const region = walkRegion(readsOf(bot).fast, feet, regionBox(feet, points));
  regions.set(bot, { at, t: now, region });
  return region;
}

/** For the tests: the kept walk region forgotten. */
export function forgetWalkRegion(bot: Bot): void {
  regions.delete(bot);
}

/** The stands that reach the nether_gold_ore at `ore`, from the bot's world (floorStandsOf). */
export function standsAt(bot: Bot, ore: Vec3Like): Vec3Like[] {
  const r = readsOf(bot);
  return floorStandsOf(r.fast, r.sees, ore);
}

/**
 * 17f: the verdict for the nether_gold_ore at `ore` from where the bot stands (`stands` given: already read; `region` given: the
 * walk region over a box that holds them, walkRegionOf over all the ores looked at).
 */
export function ceilingGoldOf(bot: Bot, ore: Vec3Like, now = Date.now(), stands?: readonly Vec3Like[], region?: () => WalkRegion): CeilingVerdict {
  const feet = bot.entity.position;
  const s = stands ?? standsAt(bot, ore);
  // 17f2: within NEAR_GOLD the stand under the ore is looked for too: the walk's box holds the ore's column down to its floor.
  // 18g: and for gold right over the bot up to OVERHEAD_UP over the feet (ceilingGoldKnobs.overhead).
  const near = ceilingGoldKnobs.near === "on";
  const overhead = near && ceilingGoldKnobs.overhead === "on" && goldDistance(feet, ore) > NEAR_GOLD && overheadOf(feet, ore);
  const within = near && (goldDistance(feet, ore) <= NEAR_GOLD || overhead);
  const o = { x: Math.floor(ore.x), y: Math.floor(ore.y), z: Math.floor(ore.z) };
  const points = within ? [...s, o, { x: o.x, y: o.y - (overhead ? OVERHEAD_UP : NEAR_GOLD) - 1, z: o.z }] : [...s];
  const holds = (r: WalkRegion): boolean => points.every((p) => p.x >= r.box.x0 && p.x <= r.box.x1 && p.y >= r.box.y0 && p.y <= r.box.y1 && p.z >= r.box.z0 && p.z <= r.box.z1);
  const shared = points.length > 0 && region ? region() : null;
  const walk = points.length === 0 ? { has: () => false, complete: true } : shared && holds(shared) ? shared : walkRegionOf(bot, points, now);
  const ghast = ceilingGoldKnobs.ghast === "on" && ghastSeenAgo(bot, now) !== null;
  const reads = readsOf(bot);
  const deepEdge = (at?: Vec3Like): boolean => deepEdgeNear(reads.blockAt, at ? { x: Math.floor(at.x) + 0.5, y: Math.floor(at.y), z: Math.floor(at.z) + 0.5 } : feet, bot.health ?? 20);
  const input: CeilingInput = { ore, feet, stands: s, region: walk, ghastSeen: ghast, deepEdge };
  if (!near) return ceilingVerdict(input);
  // 18g: the owner's answers to 17f2 (right overhead to OVERHEAD_UP with no lava about; gold with nothing under it taken).
  if (ceilingGoldKnobs.overhead === "on") input.overhead = { lavaAbout: (at) => lavaAbout(reads.fast, at, o.y) !== null };
  if (ceilingGoldKnobs.open === "on") input.open = true;
  // The stand under it read only when the verdict needs it (no stand on the walked floor reaches the ore, and it is near).
  const first = ceilingVerdict({ ...input, under: null });
  if (first.kind === "floor" || !within) return first;
  return ceilingVerdict({ ...input, under: underStandOf(reads.fast, (p) => walk.has(p), o, feet, overhead) });
}

/** 17f: the walk region over a box that holds all `points`, read only when first asked (an ore with no stand needs none). */
export function lazyRegion(bot: Bot, points: readonly Vec3Like[], now = Date.now()): () => WalkRegion {
  let region: WalkRegion | null = null;
  return () => (region ??= walkRegionOf(bot, points, now));
}

const r0 = (n: number): number => Math.round(n);
const at = (p: Vec3Like): string => `(${Math.floor(p.x)}, ${Math.floor(p.y)}, ${Math.floor(p.z)})`;

/** The nearest floor gold in sight within FLOOR_LOOK (not `but`), or null. */
function floorGoldInSight(bot: Bot, but: Vec3Like, now: number): { at: Vec3Like; distance: number } | null {
  let found: Array<{ position: Vec3Like; distance: number }> = [];
  try {
    found = perceivedFindBlocks(bot, "nether_gold_ore", { maxDistance: FLOOR_LOOK, count: 24 });
  } catch {
    return null;
  }
  const region = lazyRegion(bot, found.map((b) => b.position), now);
  for (const b of found.sort((a, c) => a.distance - c.distance)) {
    if (Math.floor(b.position.x) === Math.floor(but.x) && Math.floor(b.position.y) === Math.floor(but.y) && Math.floor(b.position.z) === Math.floor(but.z)) continue;
    if (ceilingGoldOf(bot, b.position, now, undefined, region).kind === "floor") return { at: b.position, distance: b.distance };
  }
  return null;
}

/** 17f: the refusal's words for a verdict that is not ok (`what`: "walked to", "dug"). */
export function ceilingGoldWords(bot: Bot, ore: Vec3Like, v: CeilingVerdict, what: string, now = Date.now()): string {
  const where = `the nether_gold_ore at ${at(ore)}`;
  // 17f2 (ceilingGoldKnobs.near on): the owner's 12 blocks and the floor under it in the words, the model told to look near the floor.
  const near = ceilingGoldKnobs.near === "on";
  const over = r0(Math.floor(ore.y) - bot.entity.position.y);
  const head =
    v.kind === "edge"
      ? `${where} is in a ceiling with a deep drop near under ${near && v.why !== "open" ? "the stand under it" : "it"}, and a ghast was seen ${r0((ghastSeenAgo(bot, now) ?? 0) / 1000)} s ago (a burst there throws the bot over the edge)`
      : v.why === "far"
        ? `${where} is in a ceiling ${r0(v.distance)} blocks away (${over} over the feet): far ore up in a ceiling is not taken`
        : v.why === "lava"
          ? `${where} is in a ceiling right over the bot, ${over} over the feet (${r0(v.distance)} blocks away), with lava about (within ${LAVA_ABOUT} blocks of the stand under it)`
          : v.why === "open"
            ? `${where} is in a ceiling with no stand on the floor the bot walks under it to build up from (open space or rock under it)`
            : `${where} is in a ceiling: no stand on the floor the bot walks reaches it (${over} over the feet${v.across > OVER_ACROSS ? `, ${r0(v.across)} across` : ""}${v.up > 0 ? `, ${v.up} blocks to build up under them` : ""})`;
  const rule = near ? ceilingRuleWords() : `in the Nether the gold is searched on the floor, a build up only to gold right over the bot of at most ${SHORT_UP} blocks (the owner's rule)`;
  const floor = floorGoldInSight(bot, ore, now);
  const next = floor
    ? `Gold on the floor in sight: the nether_gold_ore at ${at(floor.at)}, ${r0(floor.distance)} blocks away.`
    : near
      ? "No gold on the floor in sight: look on along the floor and in tunnels (short of the golden helmet's gold, the body strip-mines the netherrack for it between programs)."
      : "No gold on the floor in sight: look on along the floor (short of the golden helmet's gold, the body strip-mines the netherrack for it between programs).";
  return `${head}: ${rule}; not ${what}. ${next}`;
}

/**
 * 17f2's rule in the refusal's words (ceilingGoldKnobs.near on); 18g's with ceilingGoldKnobs.overhead or .open on (gold with
 * nothing under it within NEAR_GOLD; right overhead up to OVERHEAD_UP with no lava about).
 */
function ceilingRuleWords(): string {
  const overhead = ceilingGoldKnobs.overhead === "on";
  const open = ceilingGoldKnobs.open === "on";
  if (!overhead && !open) return `in the Nether the gold is searched near the floor, gold in a ceiling only within ${NEAR_GOLD} blocks with a floor under it (the body walks under it and builds up; the owner's rule)`;
  const within = `gold in a ceiling only within ${NEAR_GOLD} blocks${open ? "" : " with a floor under it"}`;
  const right = overhead ? `, or right over the bot up to ${OVERHEAD_UP} over the feet with a floor under it and no lava about` : "";
  return `in the Nether the gold is searched near the floor, ${within}${right} (the body builds up to it; the owner's rule)`;
}

/**
 * 17f: the model's own mc.mine or mc.goTo (`what`) to `position`: with the rule on, in the Nether, at a nether_gold_ore whose
 * verdict is not ok, an ActionError (unreachable: pick another target) with the words; else null.
 */
export function ceilingGoldRefusal(bot: Bot, position: unknown, what: string, now = Date.now()): ActionError | null {
  if (!ceilingRuleOn(bot) || !bot.entity?.position) return null;
  const p = position as Partial<Vec3Like> | null | undefined;
  if (!p || typeof p.x !== "number" || typeof p.y !== "number" || typeof p.z !== "number" || ![p.x, p.y, p.z].every(Number.isFinite)) return null;
  const cell = new Vec3(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z));
  if (bot.blockAt(cell)?.name !== "nether_gold_ore") return null;
  const v = ceilingGoldOf(bot, cell, now);
  if (v.ok) return null;
  return new ActionError("unreachable", ceilingGoldWords(bot, cell, v, what, now), { ceilingGold: { at: { x: cell.x, y: cell.y, z: cell.z }, kind: v.kind, up: v.up, across: r0(v.across), distance: Math.round(v.distance * 10) / 10, ...(v.why ? { why: v.why } : {}) } });
}

/**
 * 17f2 (pure): whether the drop of the block `name` at height `oreY` falls to the floor rather than being caught in its own cell
 * (7w's catch): nether gold ore PICKUP_OVER or more over the feet (a ceiling's, out of the pickup's reach there) whose drop
 * lands on a floor or in water (not lava, not out of the look: those keep the catch).
 */
export function dropFallsToFloor(name: string | undefined, oreY: number, feetY: number, into: "floor" | "water" | "lava" | "unknown"): boolean {
  return name === "nether_gold_ore" && Math.floor(oreY) - Math.floor(feetY + 0.05) >= PICKUP_OVER && (into === "floor" || into === "water");
}

/**
 * 18g (pure): the drop of gold in a ceiling that lands farther than OVERHEAD_UP under the ore (`landingY`, oreDrops.ts dropLanding's
 * y): no floor a build up to it stands on lies under it (open space down to a far floor): 7w's catch, as normal mining does.
 */
export function openDropCaught(oreY: number, landingY: number): boolean {
  return Math.floor(oreY) - landingY > OVERHEAD_UP;
}

/**
 * 17f2: for blocks.ts catchUnder: with the rule and ceilingGoldKnobs.fall on, no catch under nether gold ore in a ceiling
 * (dropFallsToFloor). 18g (ceilingGoldKnobs.open on, `landingY` given): the catch after all for a drop that lands farther than
 * OVERHEAD_UP under the ore (openDropCaught: gold with nothing under it, the owner's "place a block under it").
 */
export function ceilingDropFalls(bot: Bot, ore: Vec3Like, into: "floor" | "water" | "lava" | "unknown", landingY?: number): boolean {
  if (!ceilingRuleOn(bot) || ceilingGoldKnobs.fall !== "on" || !bot.entity?.position) return false;
  const cell = new Vec3(Math.floor(ore.x), Math.floor(ore.y), Math.floor(ore.z));
  if (!dropFallsToFloor(bot.blockAt(cell)?.name, cell.y, bot.entity.position.y, into)) return false;
  return !(ceilingGoldKnobs.open === "on" && landingY !== undefined && openDropCaught(cell.y, landingY));
}

/** 18g: the faces of an ore other than its underside. */
const NOT_UNDER: ReadonlyArray<Vec3Like> = [{ x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: -1 }];

/**
 * 18g: for blocks.ts catchUnder: with the rule and ceilingGoldKnobs.open on, no catch under a nether_gold_ore whose underside is
 * the only face the eyes see within reach (gold in a roof seen from below): the block set under it would cover the face the dig
 * needs (the smoke rep of 2026-12-03 on the open vein: "netherrack at (-2031, 76, 2351) is in the way" after the catch, and the
 * vein's next ore behind that catch block). The owner's "if possible": the catch where it leaves the ore in sight.
 */
export function catchHidesOre(bot: Bot, ore: Vec3Like): boolean {
  if (!ceilingRuleOn(bot) || ceilingGoldKnobs.open !== "on" || !bot.entity?.position) return false;
  const cell = new Vec3(Math.floor(ore.x), Math.floor(ore.y), Math.floor(ore.z));
  if (bot.blockAt(cell)?.name !== "nether_gold_ore") return false;
  const world = bot.world as unknown as Parameters<typeof faceSight>[0];
  const eye = eyesOf(bot);
  return !NOT_UNDER.some((face) => "sight" in faceSight(world, eye, cell, face));
}

/** 17f2: the walk under the ore noted for the trace (the gold watch's event, netherGold.ts). */
function noteWalk(bot: Bot, data: Record<string, unknown>): void {
  try {
    (bot.emit as (event: string, data: unknown) => boolean)("nether_gold", data);
  } catch {
    // a listener's trouble is not the body's
  }
}

/**
 * 17f2: the stand walkUnderCeilingGold walks to for the nether_gold_ore at `position`: with the rule and ceilingGoldKnobs.near
 * on, gold in a ceiling taken ("over") more than OVER_ACROSS across from the feet: the stand under it; else null.
 */
export function walkUnderOf(bot: Bot, position: unknown, now = Date.now()): { cell: Vec3; stand: Vec3Like; v: CeilingVerdict } | null {
  if (!ceilingRuleOn(bot) || ceilingGoldKnobs.near !== "on" || !bot.entity?.position) return null;
  const p = position as Partial<Vec3Like> | null | undefined;
  if (!p || typeof p.x !== "number" || typeof p.y !== "number" || typeof p.z !== "number" || ![p.x, p.y, p.z].every(Number.isFinite)) return null;
  const cell = new Vec3(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z));
  if (bot.blockAt(cell)?.name !== "nether_gold_ore") return null;
  const v = ceilingGoldOf(bot, cell, now);
  const stand = v.stand;
  if (v.kind !== "over" || !stand || acrossOf(bot.entity.position, cell) <= OVER_ACROSS) return null;
  return { cell, stand, v };
}

/**
 * 17f2, the owner's "he can simply walk under the gold ... otherwise he can build himself up": before the reach of a
 * nether_gold_ore in a ceiling that is taken (ceilingGoldKnobs.near on, the verdict "over") from more than OVER_ACROSS across,
 * the walk along the floor to the stand under it (no bridge, no boat); the caller's reach then builds up from there as before.
 * A walk that fails leaves it to the reach (the line's way); an abort is thrown. Nothing in any other case.
 */
export async function walkUnderCeilingGold(ctx: ActionContext, position: unknown): Promise<void> {
  const { bot } = ctx;
  const under = walkUnderOf(bot, position);
  if (!under) return;
  const { cell, stand, v } = under;
  const t0 = Date.now();
  const far = Math.hypot(stand.x + 0.5 - bot.entity.position.x, stand.z + 0.5 - bot.entity.position.z);
  const base = { ceiling: "walk under", ore: { x: cell.x, y: cell.y, z: cell.z }, stand, up: v.up, distance: Math.round(v.distance * 10) / 10 };
  try {
    const { goTo } = await import("./nav");
    await goTo(ctx, { x: stand.x + 0.5, y: stand.y, z: stand.z + 0.5 }, { range: 0, timeoutMs: 10_000 + 1_000 * far, bridges: false, boat: false });
    noteWalk(bot, { ...base, ms: Date.now() - t0 });
  } catch (error) {
    if (error instanceof ActionError && error.code === "aborted") throw error;
    if (ctx.signal.aborted) throw error;
    noteWalk(bot, { ...base, ms: Date.now() - t0, error: error instanceof Error ? error.message.slice(0, 200) : String(error) });
  }
}

/**
 * 17f: for mc.collect of nether_gold_ore in the Nether with the rule on: the cells it skips (gold in a ceiling not ok from
 * where the bot stands at the time) and the words for them; null when the rule does not act.
 */
export function ceilingCollectSkip(bot: Bot, asked: unknown): { test: (cell: Vec3) => boolean; words: string; before?: (cell: Vec3) => Promise<void> } | null {
  if (!ceilingRuleOn(bot)) return null;
  const name = String(asked ?? "").replace(/^minecraft:/, "");
  if (name !== "nether_gold_ore" && name !== "*gold_ore" && name !== "*_gold_ore") return null;
  const stands = new Map<string, Vec3Like[]>();
  return {
    test: (cell) => {
      if (bot.blockAt(cell)?.name !== "nether_gold_ore") return false;
      const k = key(cell.x, cell.y, cell.z);
      if (!stands.has(k)) stands.set(k, standsAt(bot, cell));
      return !ceilingGoldOf(bot, cell, Date.now(), stands.get(k)).ok;
    },
    words:
      ceilingGoldKnobs.near === "on"
        ? ceilingGoldKnobs.overhead === "on" || ceilingGoldKnobs.open === "on"
          ? `skipped as gold in a ceiling (in the Nether the gold is mined near the floor, in a ceiling only within ${NEAR_GOLD} blocks${ceilingGoldKnobs.open === "on" ? "" : " with a floor under it"}${ceilingGoldKnobs.overhead === "on" ? `, or right over the bot up to ${OVERHEAD_UP} with no lava about` : ""}: the owner's rule)`
          : `skipped as gold in a ceiling (in the Nether the gold is mined near the floor, in a ceiling only within ${NEAR_GOLD} blocks with a floor under it: the owner's rule)`
        : "skipped as gold in a ceiling (in the Nether the gold is mined from the floor: the owner's rule)"
  };
}

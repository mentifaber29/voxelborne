// 14d, the owner's word (2026-11-29, translated): "for the End round it must be seen to that he always has a spare pickaxe of
// at least stone with him (at least when he carries no arrows) ... without arrows he needs at least 3 stacks of blocks to
// build himself up everywhere ... if he has arrows in the inventory he needs no 3 stacks of blocks; in that case he takes
// no reserve of blocks into the End at all, since he can mine them there with the pickaxes." And on the gate: "there should
// be no barrier for the End ... he should not go into the End hungry." So nothing refused the way in: the body makes what
// it can of the kit at the portal, says what it did, and steps in. 19k (below, endGateCheck) replaced the "no barrier" with
// the owner's gate of 2026-12-04.
//
// z13i-s3 (df303ec1, 299.2 min): into the End with one stone pickaxe (the spare thrown by the room 30 s before, makeRoom.ts
// aheadStale; its remake failed at the sticks, mixedPlanks.ts), 4 arrows and 107 blocks. The towers by hand took the 107
// and 118 end stone the pickaxe dug; it broke at 313.7 with 4 crystals left, and in the End nothing makes one (no wood, no
// stone of a pickaxe's kind). The model then sought its death in the void (docs/phases/14d.md).
//
// At the portal (mc.enterPortal into an end portal, the End run's alone, bowLock.ts isEndRun; END_KIT=off for the line), in
// this order, each as far as what is carried goes:
// 1. the gear moment's spare pickaxe and arrows (earlyGear.ts: 7p's spare while fewer than 2 pickaxes of stone or better,
//    14d's arrows of the makings carried), as between programs; endbow1 (endBow.ts): every flint carried goes into them here,
//    and with a bow, feathers left and gravel carried the flint for them is made of that gravel first (endbow2: with no limit
//    of time, until the arrows reach the gate's 32 or no more can be made; endbow1's line: END_FLINT_MS at most, to a stack);
// 2. with no arrow carried and fewer than END_BLOCKS_NO_ARROWS of the pillar's blocks: the stronghold's stone bricks
//    about the portal mined up to them (END_BLOCKS_MS at most; tower1b: only END_BLOCKS_SHORT_DUG or more short; tower1c:
//    none where the pickaxes make the gate's way, a spare made first where it makes it);
// 3. with the pickaxes' uses left together under END_PICKAXE_USES (14d's drill: the fight takes about 190 to 220 of stone
//    pickaxes): one more pickaxe of stone or better, of what is carried;
// 4. not hungry: eaten while the bar is under END_FED (at most END_MEALS_EATEN).
//
// tower1 (docs/phases/tower1.md), the owner's word of 2026-12-16 after the replay of tobycm9-13 (6e1f0e28, the batch's run that
// killed the dragon; translated): "before the End's entry he threw away lots of solid blocks, but then straight away wanted to
// mine again, at random in the end portal room, and shortly after went straight into the End (it looked unwanted) ... no
// blocks should be thrown before the portal when some are missing (above the 3 stacks, of any kinds, yes, but not otherwise)".
// At 137.8 min (the trace's 8,267 s) the junk reflex kept 192 of its plain blocks (178 cobblestone, 7 cobbled deepslate, 7
// netherrack) and threw 89; the gear moment's spare stone pickaxe took 3 of the deepslate 1 s later (191 with 2 stone bricks);
// at 138.3 the room threw the model's 2 stone bricks, which the room's 192 did not count (roomChoice.ts PLAIN has no bricks;
// this kit and the gate count them since 14d, pillar.ts PILLAR_BLOCKS). So 189 of 192 at the portal, and step 2 took the
// nearest bricks: the step beside the frames the bot stood on, the floor round them and the ceiling over the portal (8 dug in
// 9 s from (-1498, -5, 138)). Their drops fell into the portal (2 lay on the End's platform at the arrival, 1 was picked up),
// and the bot fell into the lava under the portal at (-1501, -8, 138) and through the portal into the End, its call cut by
// escape_lava. Two parts, each behind its knob:
// - endKitPortalKnobs.clear (END_KIT_PORTAL_CLEAR=off: the nearest bricks, the line): step 2 leaves the portal's place alone,
//   every column within PORTAL_CLEAR of the frame ring at any height (byThePortal);
// - towerKeepKnobs.gateCount (END_KEEP_GATE_COUNT=off: each throw's own list, the line): in the End run from the stronghold on
//   (junk.ts endBlocksKept) the throws keep the End's 192 as this kit and the gate count them (towerBlocksIn): the junk reflex
//   (keepTowerBlocks over its spoil), the room's check of the model's answer and its own throw (roomReserves.ts reservesOf,
//   roomChoice.ts leastNeeded). What lies above them goes as before, of any kind.
// tower1b (docs/phases/tower1.md, "tower1b"), the owner's answer of 2026-12-16 to tower1's question whether the kit should still
// dig a shortfall of a few blocks (tobycm9-13's 3, which the spare pickaxe had taken out of the 192), or only from about 16
// short (translated): "No, not so few, only from 16". endBlocksShortKnobs.from16 (END_BLOCKS_SHORT=off: any shortfall dug and
// the gate at the full 192, tower1's line): step 2 digs only when END_BLOCKS_SHORT_DUG or more of the 192 are short, and then
// to the 192 as before (blocksToDig); the gate's way of the blocks holds with fewer than that short (blocksWayHolds), so that
// no refusal sends the model to mc.collect("stone_bricks") at the portal for the few the kit left. The throws keep the 192.
// tower1c (docs/phases/tower1.md, "tower1c"), the owner's next word the same day (translated): "the number of pickaxes should
// be counted too: when he still has one and the makings of a spare pickaxe, but not the 3 stacks full, only 2 say, he is not
// to gather the missing ones in the overworld but always in the End then". endKitPickaxeKnobs.endStone
// (END_KIT_PICKAXE_WAY=off: the bricks mined whatever the pickaxes, tower1b's line): where the pickaxes carried make the
// gate's way of the pickaxes (pickaxesWayHolds: 2 of stone or 1 of iron or better, not worn, 19k's), step 2 mines no brick
// (bricksAtPortal) and says that the rest is the End's end stone; where a spare made of what is carried makes that way
// (spareMakesWay), it is made first (step 3's making, before step 2). One pickaxe and no makings: the bricks as before.
import type { Bot } from "mineflayer";
import { countMeals, roundMeals } from "../core/meals";
import { countInventory, type Vec3Like } from "../core/worldState";
import { collect } from "./blocks";
import { arrowsCarried, isEndRun } from "./bowLock";
import { bodyNowKnobs, stepDoing } from "./bodyNow";
import type { ActionContext } from "./context";
import { RAW_TO_COOKED } from "./cook";
import { bowPlan, earlyGearPlan, gearViewOf, makeEarlyGear, type GearPlan } from "./earlyGear";
import { endFlintSaid, flintLimitMs, flintOfGravel, flintViewOf, gravelFlintPlan } from "./endBow";
import { chooseFood, eat } from "./food";
import { makePickaxe } from "./pickaxeFirst";
import { carriedNow, pickaxeNowPlan, pickaxeWords } from "./pickaxePlan";
import { PILLAR_BLOCKS } from "./pillar";
import { WORN_TOOL, tierRank, usesLeftShare } from "./tools";

/** Pickaxes of stone or better, not worn: the one in use and the spare (7p's PICKAXES_KEPT). */
export const END_PICKAXES = 2;
/**
 * Their uses left together, at least (14d's drill on the island, stone pickaxes, every call the model's: with 12 arrows and no
 * block carried in 149 uses for 8 of the 10 crystals, all 10 about 200 to 220; with no arrow and 192 blocks 163 for 9, all 10
 * about 190): two stone pickaxes' worth (2 x 131) less a margin for one used a little, so that a spare beside a worn one
 * gets a third made.
 */
export const END_PICKAXE_USES = 240;
/** Blocks for the towers when no arrow is carried: 3 stacks (the owner's word). */
export const END_BLOCKS_NO_ARROWS = 192;
/** The stone bricks' mining at the portal at most this long. */
export const END_BLOCKS_MS = 300_000;
/** The bar fed to this before the step in (vanilla heals from 18). */
export const END_FED = 18;
/** Meals eaten at the portal at most. */
const END_MEALS_EATEN = 3;
/** A pickaxe's uses when whole, by its material (for a view with no uses given). */
export const MAX_USES: Readonly<Record<string, number>> = { wooden: 59, golden: 32, stone: 131, copper: 190, iron: 250, diamond: 1561, netherite: 2031 };
/** The stronghold's blocks taken for the towers (pillar.ts lists them last). */
const STRONGHOLD_BLOCKS = ["stone_bricks", "cracked_stone_bricks", "mossy_stone_bricks"];

/** The End's kit at the portal (END_KIT=off: the way in as on the line, for measuring). */
export const endKitOn = (): boolean => (process.env.END_KIT ?? "on").trim().toLowerCase() !== "off";

/** tower1: step 2 leaves the end portal's place alone (END_KIT_PORTAL_CLEAR=off: the nearest bricks, the line). */
export const endKitPortalKnobs = { clear: (process.env.END_KIT_PORTAL_CLEAR ?? "on").trim().toLowerCase() !== "off" };
/** tower1: no brick of step 2 in a column within this many blocks of the frame ring, at any height (the steps, the ceiling). */
export const PORTAL_CLEAR = 2;
/** tower1: the frame ring's columns, the frames' least and most x and z. */
export interface FrameBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** tower1: the box of the frames given (pure); null with none. */
export function frameBoxOf(frames: readonly Vec3Like[]): FrameBox | null {
  if (frames.length === 0) return null;
  const xs = frames.map((f) => Math.floor(f.x));
  const zs = frames.map((f) => Math.floor(f.z));
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
}

/** tower1: whether a cell is in the portal's place: its column within `margin` of the frame ring's box, at any height (pure). */
export function byThePortal(box: FrameBox, cell: Vec3Like, margin = PORTAL_CLEAR): boolean {
  const x = Math.floor(cell.x);
  const z = Math.floor(cell.z);
  return x >= box.minX - margin && x <= box.maxX + margin && z >= box.minZ - margin && z <= box.maxZ + margin;
}

/** tower1: the frames of the end portal about the bot (step 2's 16 and a ring's width), as a box; null with none in sight of the search. */
function portalBoxNear(bot: Bot): FrameBox | null {
  const id = bot.registry.blocksByName.end_portal_frame?.id;
  if (id === undefined || typeof bot.findBlocks !== "function") return null;
  return frameBoxOf(bot.findBlocks({ matching: id, maxDistance: 24, count: 24 }));
}

/** tower1b: step 2 digs only from END_BLOCKS_SHORT_DUG short, and the gate takes fewer short (END_BLOCKS_SHORT=off: tower1's line). */
export const endBlocksShortKnobs = { from16: (process.env.END_BLOCKS_SHORT ?? "on").trim().toLowerCase() !== "off" };
/** tower1b: so many or more of the towers' blocks short, and the kit digs them (the owner's word of 2026-12-16: "only from 16"). */
export const END_BLOCKS_SHORT_DUG = 16;

/** tower1b: the towers' blocks step 2 digs (pure): what is short of `wanted`, none while fewer than END_BLOCKS_SHORT_DUG are. */
export function blocksToDig(blocks: number, wanted: number): number {
  const short = Math.max(0, wanted - blocks);
  return endBlocksShortKnobs.from16 && short < END_BLOCKS_SHORT_DUG ? 0 : short;
}

/** tower1b: the gate's way of the blocks (pure): the 192 carried, or fewer than END_BLOCKS_SHORT_DUG short of them. */
export function blocksWayHolds(blocks: number): boolean {
  return blocksToDig(blocks, END_BLOCKS_NO_ARROWS) === 0;
}

/** tower1c: no brick mined at the portal where the pickaxes make the gate's way (END_KIT_PICKAXE_WAY=off: tower1b's line). */
export const endKitPickaxeKnobs = { endStone: (process.env.END_KIT_PICKAXE_WAY ?? "on").trim().toLowerCase() !== "off" };

/** 19k's third way to the crystals (pure): pickaxes not worn, END_GATE_STONE_PICKAXES of stone (copper counted) or END_GATE_IRON_PICKAXES of iron or better. */
export function pickaxesWayHolds(pickaxes: EndKitView["pickaxes"]): boolean {
  const good = pickaxes.filter((p) => tierRank(p.name) >= 1 && p.left >= WORN_TOOL);
  return good.filter((p) => tierRank(p.name) >= 2).length >= END_GATE_IRON_PICKAXES || good.length >= END_GATE_STONE_PICKAXES;
}

/** tower1c: whether a new pickaxe of `item` beside those carried makes the gate's way of the pickaxes (pure). */
export function spareMakesWay(pickaxes: EndKitView["pickaxes"], item: string): boolean {
  return !pickaxesWayHolds(pickaxes) && pickaxesWayHolds([...pickaxes, { name: item, left: 1 }]);
}

/**
 * tower1c: the stronghold's bricks step 2 mines (pure): none where the pickaxes carried make the gate's way (the blocks short
 * are the End's end stone, the owner's word), else tower1b's (blocksToDig).
 */
export function bricksAtPortal(view: EndKitView): number {
  const need = endKitNeeds(view);
  const dig = blocksToDig(need.blocks, need.blocksWanted);
  return dig > 0 && endKitPickaxeKnobs.endStone && pickaxesWayHolds(view.pickaxes) ? 0 : dig;
}

/** tower1: the throws in the End's keep count the End's 192 as the gate does (END_KEEP_GATE_COUNT=off: each throw's own list). */
export const towerKeepKnobs = { gateCount: (process.env.END_KEEP_GATE_COUNT ?? "on").trim().toLowerCase() !== "off" };

/** The towers' blocks carried, as this kit and the gate count them (pillar.ts PILLAR_BLOCKS, of any kinds together; pure). */
export function towerBlocksIn(carried: Readonly<Record<string, number>>): number {
  return PILLAR_BLOCKS.reduce((n, name) => n + (carried[name] ?? 0), 0);
}

/**
 * tower1: a throw's list cut so that the towers' blocks carried (towerBlocksIn) stay at `keep` or more (pure). In the list's
 * order: what it names first goes first, the towers' blocks only as far as they lie above the keep; other items as named.
 */
export function keepTowerBlocks<T extends { name: string; count: number }>(carried: Readonly<Record<string, number>>, throws: readonly T[], keep: number): T[] {
  let above = Math.max(0, towerBlocksIn(carried) - keep);
  const out: T[] = [];
  for (const t of throws) {
    if (!PILLAR_BLOCKS.includes(t.name)) {
      out.push(t);
      continue;
    }
    const n = Math.min(t.count, above);
    above -= n;
    if (n > 0) out.push({ ...t, count: n });
  }
  return out;
}

/**
 * 18n (docs/phases/18n.md), the owner's word of 2026-12-03 ("Arrows count only with a bow"): z19a-s1 (e8efd24d) went into the End
 * at 335.4 min with 18 arrows and no bow, so endKitNeeds took it for a bot with arrows and wanted no blocks: 128 cobblestone and
 * 9 moss carried, the towers used them up, the one stone pickaxe broke, crystals stood and the model sought its death. Arrows
 * count only with a bow (or a crossbow) to shoot them: `needBow` (END_ARROWS_NEED_BOW=off: any arrow counts, the line).
 */
export const endArrowsKnobs = { needBow: (process.env.END_ARROWS_NEED_BOW ?? "on").trim().toLowerCase() !== "off" };

/** 18n: arrows that count for the End's kit: those carried with a bow or a crossbow to shoot them (endArrowsKnobs.needBow). */
export function arrowsThatShoot(arrows: number, carried: Readonly<Record<string, number>>, needBow = endArrowsKnobs.needBow): number {
  if (!needBow) return arrows;
  return (carried.bow ?? 0) + (carried.crossbow ?? 0) > 0 ? arrows : 0;
}

export interface EndKitView {
  /** Pickaxes carried with the share of their uses left (and the uses, else the share of a whole one's). */
  pickaxes: ReadonlyArray<{ name: string; left: number; uses?: number }>;
  carried: Readonly<Record<string, number>>;
  arrows: number;
  /** The hunger bar. */
  food: number;
}

export interface EndKitNeeds {
  /** Pickaxes of stone or better not worn, and their uses left together. */
  good: number;
  uses: number;
  /** A pickaxe more wanted: fewer than END_PICKAXES good ones, or their uses under END_PICKAXE_USES. */
  pickaxe: boolean;
  /** The pillar's blocks carried, and how many the way in wants (0 with arrows and a bow to shoot them, 18n). */
  blocks: number;
  blocksWanted: number;
  /** The bar under END_FED. */
  hungry: boolean;
}

/** What the kit wants at the portal (pure). */
export function endKitNeeds(view: EndKitView): EndKitNeeds {
  const good = view.pickaxes.filter((p) => tierRank(p.name) >= 1 && p.left >= WORN_TOOL);
  const usesOf = (p: { name: string; left: number; uses?: number }): number => p.uses ?? Math.round(p.left * (MAX_USES[p.name.split("_")[0]] ?? 131));
  const uses = good.reduce((n, p) => n + usesOf(p), 0);
  const blocks = towerBlocksIn(view.carried);
  // 18n: arrows with no bow to shoot them count as none (arrowsThatShoot). 19k2 (20g): fewer than the gate's 32 neither
  // (endGateKnobs.kitArrows; off: any arrow with a bow, 14d's line).
  const blocksWanted = arrowsThatShoot(view.arrows, view.carried) >= (endGateKnobs.kitArrows ? END_GATE_ARROWS : 1) ? 0 : END_BLOCKS_NO_ARROWS;
  return { good: good.length, uses, pickaxe: good.length < END_PICKAXES || uses < END_PICKAXE_USES, blocks, blocksWanted, hungry: view.food < END_FED };
}

/** The bot's side: its pickaxes (the 36 slots), what it carries, its arrows, its bar. */
export function endKitViewOf(bot: Bot): EndKitView {
  const pickaxes: Array<{ name: string; left: number; uses: number }> = [];
  for (let i = bot.inventory.inventoryStart; i < bot.inventory.inventoryEnd; i++) {
    const item = bot.inventory.slots[i] as (NonNullable<Bot["inventory"]["slots"][number]> & { maxDurability?: number; durabilityUsed?: number }) | null;
    if (item && item.name.endsWith("_pickaxe")) pickaxes.push({ name: item.name, left: usesLeftShare(item), uses: Math.max(0, (item.maxDurability ?? 0) - (item.durabilityUsed ?? 0)) });
  }
  return { pickaxes, carried: countInventory(bot.inventory.slots), arrows: arrowsCarried(bot), food: bot.food ?? 20 };
}

// 19k (docs/phases/19k.md), the owner's word of 2026-12-04 (translated): "At the end gate only this is checked: one of 3
// things: arrows, 3 stacks of blocks, or enough pickaxes (2 stone, 1 iron or 1 diamond pickaxe) ... for the End run of
// course, only when he must defeat the dragon. Food: not much is needed for this check. An attack tool, so a sword. A water
// bucket, which he must absolutely have. The rest is all optional." It replaces 14d's "no barrier for the End" (above).
// z19a-s1 (e8efd24d) stepped in at 335.4 min with 18 arrows and no bow, 157 of the pillar's blocks (64 cobblestone more
// thrown out by the junk reflex 20 s before), one stone pickaxe of 83 uses, no wood and no crafting table to make another,
// 4 meals, a stone sword and a water bucket; the pickaxe broke, crystals stood, and it died in the End at 426.4.
// So mc.enterPortal into an end portal from the overworld, in the End run (bowLock.ts isEndRun), refuses (missing_kit),
// after endKitAtPortal has made what it can, unless all four hold:
// a. one of: arrows with a bow or a crossbow to shoot them (18n's arrowsThatShoot), END_GATE_ARROWS (32) or more;
//    END_BLOCKS_NO_ARROWS of the pillar's blocks; pickaxes not worn (WORN_TOOL, as endKitNeeds' good), 2 of stone (copper
//    counted as stone) or 1 of iron, diamond or netherite;
// b. meals (core/meals.ts countMeals): END_GATE_MEALS_ARROWS with the arrows' way, else END_GATE_MEALS (the owner's numbers
//    of 2026-11-29: "with arrows at least 4 meals, with blocks only at least 12");
// c. any sword;
// d. a water bucket.
// The refusal names what is missing and how a survival player gets it. Not for any other task, not for the End's way home
// (endExit.ts: from the End, no gate). END_GATE=off (endGateKnobs.on): the line's way in, nothing refused.
// The kit above (endKitNeeds) is 14d's and 18n's as it was: any arrow with a bow wants no blocks, so with 1 to 31 arrows and a
// bow nothing mines the stone bricks before the gate; the refusal names them (docs/phases/19k.md, an open point).
// 19k2 (built in round 20g, docs/phases/20g.md), the owner's answer of 2026-12-04 to 19k's questions (translated):
// "yes, always at least one pickaxe with him; but if he has enough arrows, say, he hardly needs them, he shoots the crystals
// with the bow then". So beside any of the three ways at least one pickaxe of stone or better, not worn (copper counted as
// stone, as above); with the arrows' way that one is enough, the pickaxes' way stays 2 of stone or 1 of iron or diamond
// (endGateKnobs.onePickaxe, END_GATE_PICKAXE=off: 19k's gate). And the kit's arrows are the gate's: with 1 to 31 arrows and a
// bow the kit mines the stone bricks for the towers (endGateKnobs.kitArrows, END_KIT_ARROWS=off: any arrow with a bow).

/** 19k: the End's gate at the portal (END_GATE=off: the way in as on the line, for measuring). */
export const endGateKnobs = {
  on: (process.env.END_GATE ?? "on").trim().toLowerCase() !== "off",
  /** 19k2 (20g): one pickaxe of stone or better beside any way (END_GATE_PICKAXE=off: 19k's gate, a way alone lets it in). */
  onePickaxe: (process.env.END_GATE_PICKAXE ?? "on").trim().toLowerCase() !== "off",
  /** 19k2 (20g): the kit wants the towers' blocks under END_GATE_ARROWS arrows with a bow (END_KIT_ARROWS=off: under 1, 14d's). */
  kitArrows: (process.env.END_KIT_ARROWS ?? "on").trim().toLowerCase() !== "off"
};
/**
 * 19k: arrows (with a bow or a crossbow to shoot them) that make the gate's first way: 32, the owner, 2026-12-04 (asked: any
 * arrow, 32 or 64). Fewer with a bow make no way (14d's drill: 12 arrows took 8 of the 10 crystals).
 */
export const END_GATE_ARROWS = 32;
/** 19k: the first way in words. */
const ARROWS_SAID = END_GATE_ARROWS > 1 ? `${END_GATE_ARROWS} arrows` : "arrows";
/** 19k: the gate's third way, pickaxes not worn: so many of stone (copper counted as stone), or so many of iron or better. */
export const END_GATE_STONE_PICKAXES = 2;
export const END_GATE_IRON_PICKAXES = 1;
/** 19k: meals at the gate, the owner's numbers (2026-11-29): with arrows (and a bow) 4, with blocks or pickaxes only 12. */
export const END_GATE_MEALS_ARROWS = 4;
export const END_GATE_MEALS = 12;

/** 19k: the gate's kit in words (the refusal's head). */
export const END_GATE_KIT = `a sword, a water bucket, ${END_GATE_MEALS} meals (${END_GATE_MEALS_ARROWS} with ${ARROWS_SAID} and a bow), and one of: ${ARROWS_SAID} with a bow or a crossbow to shoot them, ${END_BLOCKS_NO_ARROWS} blocks for the towers, or 2 pickaxes of stone (1 of iron or diamond)`;
/** 19k2 (20g): the gate's kit in words with the one pickaxe beside any way (endGateKnobs.onePickaxe). */
export const END_GATE_KIT_PICKAXE = `a sword, a water bucket, a pickaxe of stone or better, ${END_GATE_MEALS} meals (${END_GATE_MEALS_ARROWS} with ${ARROWS_SAID} and a bow), and one of: ${ARROWS_SAID} with a bow or a crossbow to shoot them, ${END_BLOCKS_NO_ARROWS} blocks for the towers, or 2 pickaxes of stone (1 of iron or diamond)`;

export interface EndGateCheck {
  /** What refuses the way in: empty when all four hold. */
  missing: string[];
  /** What to get for each part missing, in a few words. */
  make: string[];
  /** The three ways to the crystals: which hold. */
  ways: { arrows: boolean; blocks: boolean; pickaxes: boolean };
  /** 19k2: a pickaxe of stone or better, not worn, carried (wanted beside any way with endGateKnobs.onePickaxe). */
  pickaxe: boolean;
  /** The meals carried and how many the gate wants (END_GATE_MEALS_ARROWS with the arrows' way). */
  meals: number;
  mealsWanted: number;
}

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? "" : "s"}`;

/** 19k: the End's gate on a kit (pure): what is missing of the four, and how to get it. */
export function endGateCheck(view: EndKitView): EndGateCheck {
  const c = view.carried;
  const shoot = arrowsThatShoot(view.arrows, c);
  const bow = (c.bow ?? 0) + (c.crossbow ?? 0) > 0;
  const good = view.pickaxes.filter((p) => tierRank(p.name) >= 1 && p.left >= WORN_TOOL);
  const iron = good.filter((p) => tierRank(p.name) >= 2).length;
  const blocks = PILLAR_BLOCKS.reduce((n, name) => n + (c[name] ?? 0), 0);
  const ways = { arrows: shoot >= END_GATE_ARROWS, blocks: blocksWayHolds(blocks), pickaxes: pickaxesWayHolds(view.pickaxes) };
  const missing: string[] = [];
  const make: string[] = [];
  if (!ways.arrows && !ways.blocks && !ways.pickaxes) {
    const arrowsSaid = view.arrows === 0 ? "no arrow" : `${plural(view.arrows, "arrow")}${bow ? "" : " and no bow"}`;
    const byName = new Map<string, number>();
    for (const p of good) byName.set(p.name, (byName.get(p.name) ?? 0) + 1);
    const worn = view.pickaxes.filter((p) => tierRank(p.name) >= 1 && p.left < WORN_TOOL).length;
    const pickaxesSaid = `${byName.size === 0 ? "none of stone or better" : [...byName].map(([n, k]) => `${k} ${n}`).join(", ")}${worn > 0 ? `, ${worn} worn out` : ""}`;
    missing.push(`none of the 3 ways to the crystals: ${ARROWS_SAID} with a bow or a crossbow (${arrowsSaid}), ${END_BLOCKS_NO_ARROWS} blocks for the towers (${blocks} carried) or the pickaxes (2 of stone or 1 of iron or diamond: ${pickaxesSaid})`);
    const string = c.string ?? 0;
    const bowWords = `3 string${string < 3 ? ` (${string} carried; spiders drop it)` : ""} and 3 sticks at a crafting table`;
    // A bow when none is carried, the arrows short of END_GATE_ARROWS; with them the meals' 4 (when fewer than 12 are carried).
    const arrowsShort = Math.max(0, END_GATE_ARROWS - view.arrows);
    const arrowParts = [bow ? "" : `a bow (${bowWords})`, arrowsShort > 0 ? `${view.arrows > 0 ? `${plural(arrowsShort, "arrow")} more` : `${END_GATE_ARROWS} arrows`} (1 flint, 1 stick and 1 feather make 4)` : ""].filter(Boolean);
    const arrowsFor = view.arrows > 0 ? ` for the ${plural(view.arrows, "arrow")} carried${arrowsShort > 0 ? `, ${END_GATE_ARROWS} in all` : ""}` : "";
    const arrowWay = `${arrowParts.join(" and ")}${arrowsFor}${countMeals(c) < END_GATE_MEALS ? `; with them ${END_GATE_MEALS_ARROWS} meals are enough` : ""}`;
    const blockWay = `${plural(END_BLOCKS_NO_ARROWS - blocks, "block")} more: the stronghold's stone bricks, mc.collect("stone_bricks", ${END_BLOCKS_NO_ARROWS - blocks})`;
    const short = good.length === 0 ? "2 pickaxes of stone (or 1 of iron)" : "one more pickaxe of stone or better";
    const { plan, why } = pickaxeNowPlan(c);
    const pickaxeWay = plan && plan.item !== "wooden_pickaxe" ? `${short}: ${pickaxeWords(plan)}` : `${short}: 3 cobblestone (or 3 iron ingots) and 2 sticks at a crafting table (4 planks make one; now: ${why})`;
    make.push(`one of the 3: ${arrowWay}; or ${blockWay}; or ${pickaxeWay}`);
  }
  // 19k2 (20g): one pickaxe of stone or better beside any way, the owner's word of 2026-12-04.
  const pickaxe = good.length > 0;
  if (endGateKnobs.onePickaxe && !pickaxe) {
    const worn = view.pickaxes.filter((p) => tierRank(p.name) >= 1 && p.left < WORN_TOOL).length;
    missing.push(`no pickaxe of stone or better (${worn > 0 ? `${worn} worn out; ` : ""}one with any of the 3 ways)`);
    const { plan, why } = pickaxeNowPlan(c);
    make.push(`a pickaxe of stone or better: ${plan && plan.item !== "wooden_pickaxe" ? pickaxeWords(plan) : `3 cobblestone (or 3 iron ingots) and 2 sticks at a crafting table (4 planks make one; now: ${why})`}`);
  }
  const meals = countMeals(c);
  const mealsWanted = ways.arrows ? END_GATE_MEALS_ARROWS : END_GATE_MEALS;
  if (meals < mealsWanted) {
    const raw = Object.entries(c).reduce((n, [name, k]) => n + (RAW_TO_COOKED[name] ? k : 0), 0);
    missing.push(meals === 0 ? "no food" : `only ${roundMeals(meals)} of ${mealsWanted} meals`);
    make.push(`food, ${mealsWanted} meals or more (${mealsWanted === END_GATE_MEALS ? `${END_GATE_MEALS_ARROWS} with ${ARROWS_SAID} and a bow` : `with ${ARROWS_SAID} and a bow; ${END_GATE_MEALS} without`}): at the surface mc.gatherFood() (a program of timeout_seconds 600, by day) hunts and cooks it${raw > 0 ? `; raw meat carried (${raw}) counts once cooked (the body cooks with fuel and a furnace)` : ""}`);
  }
  if (!Object.entries(c).some(([name, k]) => k > 0 && name.endsWith("_sword"))) {
    missing.push("no sword");
    make.push("a sword (a stone one: 2 cobblestone and 1 stick at a crafting table)");
  }
  if ((c.water_bucket ?? 0) === 0) {
    const bucket = (c.bucket ?? 0) > 0;
    missing.push(bucket ? "no water bucket (an empty bucket carried)" : "no water bucket");
    make.push(bucket ? `the bucket filled at a water source: mc.useOn("bucket", source)` : `a water bucket: a bucket of 3 iron ingots at a crafting table (${c.iron_ingot ?? 0} carried), filled at a water source with mc.useOn("bucket", source)`);
  }
  return { missing, make, ways, pickaxe, meals, mealsWanted };
}

/** 19k: the refusal's words: the gate's kit, what is missing, what to get first. */
export function endGateRefusal(check: EndGateCheck): string {
  const list = (parts: string[]): string => (parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`);
  return `not into the End without its kit (a dragon run: ${endGateKnobs.onePickaxe ? END_GATE_KIT_PICKAXE : END_GATE_KIT}): ${list(check.missing)}. Get first: ${check.make.join("; ")}.`;
}

/** 19k: the gate at the end portal: null when it lets the bot in (END_GATE=off, no End run, or all four hold). */
export function endGateOf(bot: Bot): EndGateCheck | null {
  if (!endGateKnobs.on || !isEndRun(bot)) return null;
  const check = endGateCheck(endKitViewOf(bot));
  return check.missing.length > 0 ? check : null;
}

const say = (ctx: ActionContext, detail: string): void => {
  try {
    ctx.report?.({ type: "reflex", name: "end_kit", detail });
  } catch {
    // the report's trouble is not the way in's
  }
  (ctx.bot as unknown as { emit(event: string, what: string): void }).emit("end_kit", detail);
};

const words = (error: unknown): string => (error instanceof Error ? error.message : String(error)).slice(0, 160);

/**
 * sync1 (bodyNow.ts): the words of the towers' mining at the portal: said at its start and at a cut (end_kit lines), and the
 * step's words while it runs (the observation's line of what the body does now). `why`: why blocks are wanted.
 */
export const endBlocksSaid = {
  start: (why: string, want: number, carried: number, wanted: number): string =>
    `at the end portal: ${why}: mining ${want} of the stronghold's stone bricks about the portal for the End's towers before the step in (${carried} of ${wanted} blocks carried; at most ${Math.round(END_BLOCKS_MS / 60_000)} min a call); a call cut meanwhile goes on with the rest at the next mc.enterPortal`,
  step: (why: string, wanted: number, carried: number): string =>
    `mining the stronghold's stone bricks about the end portal for the End's towers before it steps in (${why}: ${wanted} blocks wanted, ${carried} carried now)`,
  ends: "then it steps in; a call cut here goes on with the rest at the next mc.enterPortal",
  cut: (carried: number, wanted: number): string => `at the end portal: the mining for the End's towers cut (${carried} of ${wanted} blocks carried now); the next mc.enterPortal mines the rest before the step in`,
  /** Why blocks are wanted: no bow with the gate's arrows, or so many arrows short of them. */
  why: (shoot: number): string => (shoot > 0 ? `${shoot} arrows with a bow, short of ${END_GATE_ARROWS}` : `no bow with ${END_GATE_ARROWS} arrows`)
};

/** The End's kit made at the portal, as far as what is carried goes; the words of what was done (said as end_kit lines). */
export async function endKitAtPortal(ctx: ActionContext): Promise<string[]> {
  const { bot } = ctx;
  if (!endKitOn() || !isEndRun(bot)) return [];
  const done: string[] = [];
  const tell = (line: string): void => {
    done.push(line);
    say(ctx, `at the end portal: ${line}`);
  };
  // 1. The gear moment's spare pickaxe and arrows. endbow1: at the portal no flint is kept from them (atEndPortal).
  const gear = earlyGearPlan({ ...gearViewOf(bot), atEndPortal: true });
  if (gear.plan && (gear.plan.pickaxe || gear.plan.bow)) {
    const only: GearPlan = { wear: [], shield: null, leather: [], pickaxe: gear.plan.pickaxe ?? null, bow: gear.plan.bow ?? null };
    try {
      tell(await makeEarlyGear(ctx, only));
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      tell(`the spare pickaxe or the arrows not made: ${words(error)}`);
    }
  }
  // 1b. endbow1 (endBow.ts, the owner's word of 11k and 14d: the feathers left made into arrows, the flint of gravel): with a
  // bow carried, the flint for the feathers left made of the gravel carried, then the arrows. Said at its start, named while it
  // runs and said at a cut, as the bricks' mining below (sync1). endbow2 (endBowKnobs.flintToGate, the owner's word of
  // 2026-12-14): no limit of time, up to the gate's 32 arrows (flintLimitMs null: the lines name no minutes).
  // The owner's second word: no time spent on that flint with no bow and none to make; with 3 string and the
  // sticks or wood the bow counts (endBowKnobs.bowToMake): the bow first, then the flint. Step 1 made that bow where the gear's
  // plan held it; where it is still not carried here it is made now, and with none made no flint is.
  let flint = gravelFlintPlan(flintViewOf(bot));
  if (flint.want > 0 && flint.bowToMake) {
    const bowNow = bowPlan({ ...gearViewOf(bot), atEndPortal: true });
    let why = bowNow.why;
    if (bowNow.plan?.bow) {
      try {
        tell(await makeEarlyGear(ctx, { wear: [], shield: null, leather: [], pickaxe: null, bow: bowNow.plan }));
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        why = words(error);
      }
    }
    if ((countInventory(bot.inventory.slots).bow ?? 0) === 0) {
      tell(`no flint made of the gravel carried: no bow carried and none made (${why})`);
      flint = { want: 0, why: "no bow made" };
    } else flint = gravelFlintPlan(flintViewOf(bot));
  }
  if (flint.want > 0) {
    const limitMs = flintLimitMs();
    const flintAtStart = countInventory(bot.inventory.slots).flint ?? 0;
    const flintMade = (): number => (countInventory(bot.inventory.slots).flint ?? 0) - flintAtStart;
    say(ctx, `at the end portal: ${endFlintSaid.start(flint.why, flint.want, limitMs)}`);
    const stepOver = stepDoing(bot, { call: "mc.enterPortal", words: () => endFlintSaid.step(flint.want, flintMade()), limitMs, ends: endFlintSaid.ends });
    try {
      const made = await flintOfGravel(ctx, flint.want, limitMs);
      tell(endFlintSaid.done(made, flint.want));
    } catch (error) {
      if (ctx.signal.aborted) say(ctx, `at the end portal: ${endFlintSaid.cut(flintMade(), flint.want)}`);
      throw error;
    } finally {
      stepOver();
    }
    const arrows = bowPlan({ ...gearViewOf(bot), atEndPortal: true });
    if (arrows.plan && arrows.plan.arrows > 0) {
      try {
        tell(await makeEarlyGear(ctx, { wear: [], shield: null, leather: [], pickaxe: null, bow: arrows.plan }));
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        tell(`the arrows of the flint not made: ${words(error)}`);
      }
    }
  }
  // 3's making of a pickaxe, also tower1c's spare before step 2.
  const spare = async (plan: Parameters<typeof makePickaxe>[1], need: EndKitNeeds): Promise<void> => {
    try {
      tell(`${need.good} pickaxes of stone or better with ${need.uses} uses left (${END_PICKAXE_USES} wanted): ${await makePickaxe(ctx, plan)}`);
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      tell(`${need.good} pickaxes with ${need.uses} uses left: ${pickaxeWords(plan)} could not be made (${words(error)})`);
    }
  };
  // 2. No arrow: the towers' blocks of the stronghold's stone bricks about the portal.
  let need = endKitNeeds(endKitViewOf(bot));
  // tower1c: the blocks short and a spare of what is carried makes the pickaxes' way: the spare first, and no brick mined.
  if (endKitPickaxeKnobs.endStone && blocksToDig(need.blocks, need.blocksWanted) > 0) {
    const plan = pickaxeNowPlan(carriedNow(bot)).plan;
    if (plan && plan.item !== "wooden_pickaxe" && spareMakesWay(endKitViewOf(bot).pickaxes, plan.item)) {
      await spare(plan, need);
      need = endKitNeeds(endKitViewOf(bot));
    }
  }
  // tower1b: a shortfall under END_BLOCKS_SHORT_DUG is not dug (blocksToDig), and the gate takes it. tower1c: nor with the
  // pickaxes' way (bricksAtPortal).
  const bricks = bricksAtPortal(endKitViewOf(bot));
  if (bricks === 0 && blocksToDig(need.blocks, need.blocksWanted) > 0) {
    tell(`no stone bricks mined for the towers: ${need.blocks} of ${need.blocksWanted} blocks carried, and the pickaxes carried (${need.good} of stone or better) make the way into the End without them; the blocks short are end stone, dug in the End`);
  }
  if (bricks > 0) {
    const want = bricks;
    const t0 = Date.now();
    let got = 0;
    // sync1 (bodyNow.ts; Toby, 2026-12-11, from 208.9 min: eight calls in nine minutes cut by silverfish while this mined, the
    // model told only "interrupted: silverfish" and never that the call was mining): said at its start, named while it runs
    // (the observation's line of what the body does now), and said when a cut ends it. bodyNowKnobs.said off: said at its end
    // only, as before.
    const blocksWanted = need.blocksWanted;
    const startView = endKitViewOf(bot);
    const shootAtStart = arrowsThatShoot(startView.arrows, startView.carried);
    const why = endBlocksSaid.why(shootAtStart);
    const carriedNow = (): number => endKitNeeds(endKitViewOf(bot)).blocks;
    if (bodyNowKnobs.said) say(ctx, endBlocksSaid.start(why, want, need.blocks, blocksWanted));
    const stepOver = stepDoing(bot, { call: "mc.enterPortal", words: () => endBlocksSaid.step(why, blocksWanted, carriedNow()), limitMs: END_BLOCKS_MS, ends: endBlocksSaid.ends });
    // tower1: not the portal's own place (its steps, its floor, the ceiling over it): the drops fall into it, and the bot with them.
    const portal = endKitPortalKnobs.clear ? portalBoxNear(bot) : null;
    const leaveOut = portal ? { test: (cell: Vec3Like) => (byThePortal(portal, cell) ? "portal" : null), words: (left: Record<string, number>) => `; ${left.portal ?? 0} by the end portal left (within ${PORTAL_CLEAR} of its frames: their drops fall into it)` } : undefined;
    try {
      for (const name of STRONGHOLD_BLOCKS) {
        if (got >= want || Date.now() - t0 > END_BLOCKS_MS) break;
        if (!bot.inventory.items().some((i) => i.name.endsWith("_pickaxe"))) break;
        try {
          const r = await collect(ctx, name, want - got, { maxDistance: 16, ...(leaveOut ? { leaveOut } : {}) });
          got += Object.entries(r.collected ?? {}).filter(([n]) => PILLAR_BLOCKS.includes(n)).reduce((a, [, n]) => a + n, 0);
        } catch (error) {
          if (ctx.signal.aborted) {
            if (bodyNowKnobs.said) say(ctx, endBlocksSaid.cut(carriedNow(), blocksWanted));
            throw error;
          }
          if (got === 0 && name === STRONGHOLD_BLOCKS[0]) tell(`no stone bricks mined for the towers: ${words(error)}`);
        }
      }
    } finally {
      stepOver();
    }
    need = endKitNeeds(endKitViewOf(bot));
    const kitView = endKitViewOf(bot);
    const shoot = arrowsThatShoot(kitView.arrows, kitView.carried);
    tell(`${shoot > 0 ? `${shoot} arrows, short of ${END_GATE_ARROWS}` : "no arrow carried"}: ${got} stone bricks mined for the towers, ${need.blocks} of ${need.blocksWanted} blocks now`);
  }
  // 3. The pickaxes' uses: one more of stone or better of what is carried.
  if (need.pickaxe) {
    const plan = pickaxeNowPlan(carriedNow(bot)).plan;
    if (plan && plan.item !== "wooden_pickaxe") await spare(plan, need);
    else tell(`${need.good} pickaxes of stone or better with ${need.uses} uses left (${END_PICKAXE_USES} wanted): none more can be made of what is carried`);
  }
  // 4. Not hungry into the End.
  for (let i = 0; i < END_MEALS_EATEN && (bot.food ?? 20) < END_FED && chooseFood(bot); i++) {
    try {
      const r = await eat(ctx);
      tell(`ate ${r.ate} before the step in (the bar ${r.food}/20)`);
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      tell(`no meal before the step in (the bar ${bot.food}/20): ${words(error)}`);
      break;
    }
  }
  return done;
}

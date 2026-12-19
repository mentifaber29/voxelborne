// Round 15a, the owner's word (2026-11-30): "Yes, he should always wear a gold piece when he goes into the nether,
// but he may also enter the nether without one, but then he should just craft himself a piece right away from nuggets and
// his remaining gold ingots, directly after the entry." It replaces his 8r word of 2026-11-23 (a golden helmet broken in
// the pearl hunt: no new one, finish the pearls): in the Nether there is always a gold piece now. His other gold rules stand: the golden helmet is
// the Nether's head, swapped with the iron one at the portal (headGear.ts, 7v); it is made of the Nether's gold, not crafted
// in the overworld for it (goldHelmet.ts, 11s); gold found is taken along (cook.ts).
//
// The case, z14i-s6 (the line a1f6ae18, server 6, z1-dragon-from-nothing, vanilla perception), "slain by Hoglin" in the Nether
// at 434.0 min (docs/phases/15a.md): its golden helmet, worn on out of the Nether at 345 min (no iron helmet to swap in), broke
// in the overworld at 363.9; its 4 raw gold were smelted to 4 ingots (383.5) and a leather helmet put on (402.3). At 421.9 it
// went back in for its 12th pearl with 4 gold ingots, no nuggets, the leather helmet and no gold piece: a helmet takes 5, and
// nothing made the boots its 4 make. The model looked for nether gold ore within 64 once (none) and went on to the pearl hunt;
// 11.8 minutes later two piglins went for it (no gold worn: a spear's blows, an arrow), the defend and the flight from the pair
// took it from 20 to 2.2 and a hoglin the rest. The model's mc.craft("golden_boots") came at 2.2 health, 4.5 s before the death.
//
// So, behind netherGoldKnobs.piece ("on"; "off": the line, NETHER_GOLD_PIECE=off), in the Nether with no golden piece worn:
// - a golden piece carried goes on (the helmet first, then the boots, the leggings, the chestplate: items.ts's order, where
//   gold costs the least protection);
// - else one is made of the gold carried and put on: ingots, nuggets (9 an ingot) and raw gold where a furnace and coal are at
//   hand (10 s an ingot; never a blaze rod burnt). The golden helmet with 5 ingots' worth (the owner's slot; as good as an iron
//   helmet, 2 points each), else golden boots with 4 (the one piece 4 ingots make; 1 point, the iron boots carried on); never
//   the leggings (7) or the chestplate (8), dearer than the helmet;
// - with less than 4 ingots' worth, the nether gold ore in sight within GOLD_ORE_REACH is mined first, a block at a time with a
//   pickaxe (never by hand), up to the helmet's worth, while no piglin is within PIGLIN_SEES (gold ore mined in a piglin's
//   sight angers it, gold worn or not) and none in a bastion's zone; then the piece the gold makes.
// When: on the arrival by mc.enterPortal (arrival.ts secureArrival, before anything else: the wear or the craft first, the
// mining after the lava beside the way out is covered), and any time in the Nether without a gold piece as soon as it is
// quiet (netherGoldWanted beside the reflexes: between programs and cutting into a walk, a wait or the Nether's long calls,
// never into the model's own gold work; a quiet chore that gives way to a hurt or a mob at hand, gearDanger.ts choreCut).
// Golden boots the body put on so are its own (ownGoldFeet): once a golden helmet is worn, or out of the Nether, better boots
// carried go back on (earlyGear.ts wearPlan); golden boots the model put on stay its own (7f's rule).
//
// Round 15b, z15c-s3 (the line 20e3637f, server 3, docs/phases/15b.md): the watch mined 4 nether gold ores and got 0 nuggets of
// each. Laid from the run's world (netherGold15b.itest.ts), every drop fell out of the ore's cell, beyond any pickup: three ores
// in a floor one block thick over the open Nether, one in a cave's roof over open cells; the model's own mc.mine of them lost
// them all the same. The run's trace had no word of where the drops went: each dig's note now says it (`left`).
//
// Round 15b's second part, the owner's word (2026-12-01), translated: "Remove completely again today's changes
// with the golden boots. He should simply always put on the golden helmet in the Nether, i.e. farm gold in the overworld and
// craft one, or rather as the very first thing in the Nether farm the remaining gold nuggets. And if it should break in the
// Nether, replace it. There should be no hard lock at the Nether's entry, but it should be done at once. So regarding the gold
// armour everything as before, with the adjustment that if he is still in the Nether but cannot farm nuggets because he lacks a
// pickaxe, but could still make boots, he makes them so as not to be attacked by piglins." (z15f-s6: 15a's golden boots put its
// armour at 14, under the full kit's 15.) So, behind netherGoldKnobs.helmet ("on"; "off": 15a's pieces, NETHER_GOLD_HELMET=off),
// the Nether's gold piece is the golden helmet (helmetStep): one carried goes on; else one is made of 5 ingots' worth carried
// (ingots, nuggets, raw gold where it can be smelted, as 15a counts them); else the nether gold ore in sight is mined for the
// nuggets missing first, then the helmet. At once on the arrival and as the quiet chore after (15a's ways, kept), again when
// it breaks. No golden boots, but one way: in the Nether with no pickaxe for the nuggets, the helmet's worth not carried and 4
// ingots' worth carried, golden boots (carried, else made) for the piglins; once a pickaxe is there again the helmet as above,
// and the body's boots give way to the iron ones once the helmet is on (earlyGear.ts wearPlan, 15a's ownBootsOff). The
// overworld's gold as before (11s): kept, its raw gold smelted by the cook watcher, the helmet made of 5 ingots' worth wherever
// it is carried (goldHelmetPlan) and swapped on at the portal (7v).
//
// Round 15b2, the owner's word (2026-12-01), translated: "Yes, he should search for gold ore at once. He can also
// build himself straight into a wall and strip-mine there briefly; ore is found very quickly that way and it is safe too. So
// if he sees none right at the entry, strip-mine briefly (watch out for lava)." 15b's real place, z15f-s6 at 97.55 min: 4 of
// 5 ingots' worth, the 13 nether gold ores within 16 all in the rock, no gold worn. So, behind netherGoldKnobs.strip ("on";
// "off": 15b's line, NETHER_GOLD_STRIP=off), with the helmet rule: short of the helmet's worth, a pickaxe carried, no nether
// gold ore in sight, no piglin seeing the bot, blocks carried to seal lava with, out of a bastion's zone, and rock under the
// bot to dig into (stripWayOf: the cells of a stair STRIP_DOWN down and the tunnel's first cells beyond it rock, no lava among
// them), the watch digs into the ground with mc.stripMine's own stair and tunnel (stripMine.ts stripMineNetherGold: shafts
// left and right, the ore the digs show taken with its vein and its drops picked up in the tunnel, lava a dig shows sealed at
// once and the way turned, open space sealed, no ore while a piglin sees the bot) for at most STRIP_GOLD_SECONDS, until the
// helmet's 45 nuggets' worth is carried; then back out up the stair where it came in (the strip mine's way back), and the
// helmet. Not again within STRIP_AGAIN_MS. At the feet's level a Nether wall is mostly thin (z15f-s6's place: open air over the
// head cell, the cavern beside it): the first drill's strip opened into the open space at once.
//
// Round 16a, the owner's word (2026-12-01): "dig through netherrack where possible, with small tunnels to the left and
// right like in the overworld's strip mining, so that one sees as many new blocks as possible; don't mine in other rock such
// as basalt, in that case walk on and look for netherrack. in the overworld gold is already searched for while gearing up, so
// in the nether mostly only a few gold ingots have to be topped up". docs/phases/16a.md. The strip's pattern is 9k's
// already (a 1x2 tunnel, 1x1 shafts 4 deep left and right every 3 cells: on z15f-s6's real rock it shows more new blocks a dig than shafts every 4);
// what wasted its digs was other rock (the drill: z15f-s6's second strip, south from its place, dug 27 to 29 basalt of the
// delta's edge; on the basalt mound beside z15g-s9's arrival portal a strip's 60 digs were all basalt; at the portal itself,
// basalt over a cave, there was no way at all). So, behind netherGoldKnobs.netherrack ("on"; "off": 15b2's line, NETHER_GOLD_NETHERRACK=off): the way into the
// ground lies in netherrack (stripWayOf with rackOnly: every cell of the stair and the tunnel's first cells netherrack, its
// nylium or its ores, stripPlan.ts NETHERRACK_ROCK), the strip digs no other rock (stripMine.ts: a face of it turns the tunnel,
// a shaft's cell of it ends the shaft); with other rock under the bot (rackWanted: basalt, blackstone, magma, soul sand under
// the feet, or a way only through such rock) the watch walks on to the nearest stand on netherrack in sight within STRIP_WALK
// whose way lies in netherrack (stripStandOf; goTo, no bridge, no boat) and strips there; nether gold ore in sight where the
// walk ends is mined as it is, no strip (15b2's gate). Nothing else of 15b2's changes: its lava rules, the piglin gate, the stair
// as the way back, the 60 s.
//
// Round 16j, the owner's word (2026-12-01), to "should 'walk on and look for netherrack' cover a floor too thin for the strip
// too?": "Yes, walk on then too". docs/phases/16j.md. 16a walked on only from other rock; on a netherrack
// floor one block thick over the open Nether (z15c-s3's ledge and tunnel's end, laid from its death world) there was no way
// into the ground, so no strip and no walk. So, behind netherGoldKnobs.thin ("on"; "off": 16a's line, NETHER_GOLD_THIN=off):
// wherever there is no way into netherrack here (rackWanted with thin: the floor too thin, the stair into open space or lava,
// or other rock), the watch looks for 16a's stand (the nearest in sight within STRIP_WALK whose stair and tunnel lie in
// netherrack) and walks on to it as from basalt. Nothing else changes: the stand, the walk, the strip, 15b2's gate.
//
// Round 17f, the owner's word of 2026-12-02 (ceilingGold.ts has it whole; docs/phases/17f.md): in the gold search the bot stays
// on the floor. z17f-s7's arrival mined six ores in the roof 11 over its portal's floor from a pillar of 10 this watch built
// (goWithinReach). So, behind ceilingGold.ts ceilingGoldKnobs.floor, the ore the watch takes (goldOreLook) is the nearest floor
// gold in sight; gold in a ceiling only right over the bot with a short build up (and not that with a ghast seen within 60 s
// and a deep edge near), and only when the floor has none in sight; with none, 15b2's strip and 16a's walk as before.
//
// Round 17f2, the owner's answers to 17f (ceilingGold.ts has them; docs/phases/17f2.md): gold in a ceiling within 12 blocks of
// the bot with a floor under it is taken (behind ceilingGoldKnobs.near): the watch walks under it first (walkUnderCeilingGold),
// then goWithinReach builds up from there; farther, the strip and the walk search near the floor and in tunnels as before.
//
// Round 18g, the owner's answers to 17f2 (ceilingGold.ts has them; docs/phases/18g.md): gold right over the bot up to 14 over
// the feet with no lava about ("over", ceilingGoldKnobs.overhead) and gold within 12 with nothing under it ("open",
// ceilingGoldKnobs.open) are taken too: after the floor's, as the ceiling's within 12 with a floor under it.
//
// Round 20d, the owner's word of 2026-12-04 (helmetAhead.ts has it whole; docs/phases/20d.md): the golden helmet is replaced in
// time, not when it breaks, by a formula of its uses left against the Nether time still expected. z20g-s8 wore its helmet to
// 1 % with 22 nuggets carried; it broke at 194.23, and of the watch's four strips after it two stopped at once on a full
// inventory and two were stopped by the model's next program 20 s in. So, behind helmetAhead.ts helmetAheadKnobs:
// - ahead: with the golden helmet worn, the watch looks at it too (helmetAheadNow) and, when the formula says it is due, gets
//   the gold as for a broken one (renewStep: the ore in sight, else the strip, for 5 ingots' worth) and puts the new helmet
//   on over the worn one (wearFreshHelmet; the worn one carried);
// - room: with the free slots down to the room reserve, room is made in the open first (makeRoom.ts, the model's choice; the
//   strip's own ask comes in its stair, where nothing can be thrown), and the strip goes on with the slots full while the
//   nuggets still wanted fit in the nugget stacks carried (stripMine.ts NetherGoldStrip.fullOk, nuggetRoomOf: the spoil dug is
//   left lying; the first drill's strip stopped 45 s in on the netherrack it dug);
// - hold: the helmet's gold reaction holds the next program to its end (goldHoldLeftMs, body.ts settled), as the cook's load.
//
// Round 20d2, the owner's word of 2026-12-04 on 20d's questions (helmetAhead.ts has it whole; docs/phases/20d2.md), behind
// helmetAhead.ts helmetAheadKnobs:
// - far, the owner's (a): with the helmet due, short of its gold and no nether gold ore in sight within GOLD_ORE_REACH, the
//   floor's gold in sight within RENEW_ORE_REACH (48; goldOreLook's own rules: the floor's first, no bastion's zone, the ceiling
//   only within 12) is walked to first (goTo, no bridge, no boat; farOre), then mined as the watch's; the strip only when there
//   is none. A broken helmet keeps 15b2's ways (the owner named the renewal);
// - toss, Q3: the old helmet thrown out after the swap (helmetAhead.ts throwOldHelmet);
// - goldFirst, the 20d review's finding: 19g2's fetch of a table a cut left (crafting.ts fetchLeftTableWhy) waits while the
//   helmet's gold is wanted here and a table is at hand without it (goldFirstWhy): in 15a's hbroken drill the fetch dug the
//   arrival portal's obsidian frame for 41.7 s before the program's mc.wait, and the watch could not cut it.
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { inBastionZone } from "./bastion";
import { mine } from "./blocks";
import { eyesInWater } from "./breathing";
import { cagePhase } from "./cagePhase";
import { ceilingGoldOf, ceilingRuleOn, lazyRegion, walkUnderCeilingGold } from "./ceilingGold";
import { callsInFlight, programCode } from "./calls";
import type { ActionContext } from "./context";
import { craft, releaseTable, smelt, tableKeep } from "./crafting";
import { choreCut } from "./gearDanger";
import { NUGGETS_PER_INGOT } from "./goldHelmet";
import { RENEW_ORE_REACH, helmetAheadKnobs, helmetAheadNow, helmetAheadWords, wearFreshHelmet, type HelmetAhead } from "./helmetAhead";
import { freeSlotsOf, makeRoom } from "./makeRoom";
import { ROOM_RESERVE } from "./roomChoice";
import { equip, wearsGold } from "./items";
import { goTo, goWithinReach } from "./nav";
import { nearbyEntities } from "./observe";
import { inSightOnly, perceivedFindBlocks, perceptionOf } from "./perception";
import { setGoldAtHand } from "./piglinBolts";
import { blockInSight } from "./sight";
import { COMPASS, NETHERRACK_ROCK, facingDir, type Compass } from "./stripPlan";
import { safetyOf } from "./tidy";

/**
 * 15a `piece`: "on" (the default) or "off" (the line: no gold piece made or put on by the body for want of one in the Nether).
 * 15b `helmet`: "on" (the default: the owner's word of 2026-12-01, the golden helmet, golden boots only with no pickaxe for the
 * nuggets) or "off" (15a's pieces: any golden piece carried put on, the helmet of 5 ingots' worth, else the boots of 4).
 */
export const netherGoldKnobs: { piece: "on" | "off"; helmet: "on" | "off"; strip: "on" | "off"; netherrack: "on" | "off"; thin: "on" | "off" } = {
  piece: process.env.NETHER_GOLD_PIECE === "off" ? "off" : "on",
  helmet: process.env.NETHER_GOLD_HELMET === "off" ? "off" : "on",
  /** 15b2: "on" (the default): no ore in sight, a short strip mine into a wall for it; "off": 15b's line (NETHER_GOLD_STRIP=off). */
  strip: (process.env.NETHER_GOLD_STRIP === "off" ? "off" : "on") as "on" | "off",
  /** 16a: "on" (the default): the strip digs only netherrack, walking on to it from other rock; "off": 15b2's line (NETHER_GOLD_NETHERRACK=off). */
  netherrack: (process.env.NETHER_GOLD_NETHERRACK === "off" ? "off" : "on") as "on" | "off",
  /** 16j: "on" (the default): on to netherrack also from a floor too thin for the strip; "off": 16a's line (NETHER_GOLD_THIN=off). */
  thin: (process.env.NETHER_GOLD_THIN === "off" ? "off" : "on") as "on" | "off"
};

/** 15b: which rule the body's gold keeps: "helmet" (the owner's of 2026-12-01) or "pieces" (15a's). */
export type GoldRule = "helmet" | "pieces";
export const goldRuleNow = (): GoldRule => (netherGoldKnobs.helmet === "off" ? "pieces" : "helmet");

export type GoldSlot = "head" | "torso" | "legs" | "feet";
const PIECE: Readonly<Record<GoldSlot, string>> = { head: "helmet", torso: "chestplate", legs: "leggings", feet: "boots" };
const SLOT_INDEX: Readonly<Record<GoldSlot, number>> = { head: 5, torso: 6, legs: 7, feet: 8 };
/** A golden piece carried goes on in this order (items.ts GOLD_SLOT_ORDER: where gold costs the least protection). */
const WEAR_ORDER: readonly GoldSlot[] = ["head", "feet", "legs", "torso"];

/** The pieces the body makes, the preferred first, and their gold in ingots (the helmet 5, the boots 4). */
export const GOLD_PIECES: ReadonlyArray<{ item: string; slot: GoldSlot; ingots: number }> = [
  { item: "golden_helmet", slot: "head", ingots: 5 },
  { item: "golden_boots", slot: "feet", ingots: 4 }
];
/** The least gold a piece takes (the boots), and the mining's aim (the helmet), in ingots. */
export const GOLD_LEAST = 4;
export const GOLD_AIM = 5;
/** Nether gold ore in sight this near is mined for want of gold (mc.mine's walk and its clearing of the way). */
export const GOLD_ORE_REACH = 16;
/** No gold ore is mined with a piglin this near (vanilla angers the piglins within 16 that see it, gold worn or not). */
export const PIGLIN_SEES = 16;
/** The arrival's mining at most this long (mc.enterPortal's program goes on after it), the watch's this long. */
export const ARRIVAL_MINE_MS = 30_000;
export const WATCH_MINE_MS = 60_000;
/** The watch's reaction's limit: its mining and the crafts. */
export const NETHER_GOLD_MS = WATCH_MINE_MS + 30_000;
/** 15b2: the strip mine for gold at most this long (STRIP_GOLD_SECONDS), then the way back out and the helmet. */
export const STRIP_GOLD_SECONDS = 60;
/** 15b2: the strip's reaction's limit: the strip, the way back out of the tunnel, the crafts. */
export const NETHER_GOLD_STRIP_MS = STRIP_GOLD_SECONDS * 1000 + 60_000;
/** 15b2: a strip not again within this (the model's turn between; the ore it saw is the watch's anyway). */
export const STRIP_AGAIN_MS = 120_000;
/** 15b2: the strip's tunnel this far under the feet (its stair's steps into the ground). */
export const STRIP_DOWN = 4;
/** 15b2: blocks carried to seal what a dig opens (lava, a hole): at least this many. */
export const STRIP_BLOCKS = 8;
/** 16a: with other rock under the bot, a stand on netherrack in sight this near is walked to for the strip. */
export const STRIP_WALK = 32;
/** 16a: the walk's share of the reaction's limit. */
export const STRIP_WALK_MS = 30_000;
/** 16a: the stands looked at (the nearest netherrack tops in sight with room over them), and a look again for one not before this. */
const STAND_LOOK = 96;
const STAND_LOOK_MS = 10_000;
/** 20d2: a look for the far ore (RENEW_ORE_REACH) that found none is not made again before this. */
const FAR_LOOK_MS = 10_000;
/** 15b2: the blocks the strip mine seals with (stripMine.ts FILLERS). */
const SEAL_BLOCKS = ["netherrack", "cobblestone", "cobbled_deepslate", "blackstone", "stone", "deepslate", "dirt", "andesite", "diorite", "granite", "tuff"];
/** The calls the watch may cut, the bot free (14h's: a walk, a gathering's walk, a wait, the Nether's long calls). */
export const GOLD_CUTTABLE: ReadonlySet<string> = new Set(["goTo", "collect", "wait", "pearlHunt", "findFortress", "findSpawner"]);
/** A program that names gold is the model's own gold work: left to it. */
const OWN_GOLD = /gold/i;
/** The watch looks at most this often; a cut not again within CUT_AGAIN_MS; a gold ore it did not get is left SKIP_MS. */
const LOOK_MS = 2000;
const CUT_AGAIN_MS = 30_000;
const SKIP_MS = 120_000;

/** What the choice reads (the bot's own view, or a test's). */
export interface GoldView {
  dimension?: string;
  worn: Record<GoldSlot, string | null>;
  /** The 36 slots' counts: what is carried and not worn. */
  carried: Record<string, number>;
  /** Raw gold can be smelted here: a furnace carried or near and coal or charcoal carried. */
  smeltable?: boolean;
  /** 15b: a pickaxe carried (the nuggets can be mined); false only when none is, the boots' one way (helmetStep). */
  pickaxe?: boolean;
}

export type GoldStep =
  | { kind: "wear"; item: string; slot: GoldSlot }
  | { kind: "make"; item: string; slot: GoldSlot; cost: number; fromNuggets: number; smelt: number }
  | { kind: "short"; worth: number };

/** The golden piece worn, or null. */
export function goldWornOf(worn: Readonly<Record<GoldSlot, string | null>>): string | null {
  for (const slot of WEAR_ORDER) if (worn[slot]?.startsWith("golden_")) return worn[slot];
  return null;
}

/** The gold carried in whole ingots' worth: the ingots, the nuggets (9 an ingot) and, where it can be smelted, the raw gold. */
export function goldWorthOf(carried: Readonly<Record<string, number>>, smeltable = false): number {
  return (carried.gold_ingot ?? 0) + Math.floor((carried.gold_nugget ?? 0) / NUGGETS_PER_INGOT) + (smeltable ? carried.raw_gold ?? 0 : 0);
}

/** A slot a piece may go into: nothing there, or an armour piece of the slot (never over a carved pumpkin or an elytra). */
function slotOpen(worn: Readonly<Record<GoldSlot, string | null>>, slot: GoldSlot): boolean {
  const w = worn[slot];
  return !w || w.endsWith(`_${PIECE[slot]}`) || (slot === "head" && w === "turtle_helmet");
}

/**
 * 15a: what the body does for a gold piece now (pure), or null: in the Nether with none worn, a golden piece carried put on
 * (the helmet first); else the piece the gold carried makes (the helmet of 5 ingots' worth, else the boots of 4: the nuggets
 * made into ingots first, then the raw gold smelted where it can be); else short, and how much there is.
 */
export function goldStep(view: GoldView, rule: GoldRule = goldRuleNow()): GoldStep | null {
  if (rule === "helmet") return helmetStep(view);
  if (normalizeDimension(view.dimension) !== "the_nether" || goldWornOf(view.worn)) return null;
  const c = view.carried;
  for (const slot of WEAR_ORDER) {
    const item = `golden_${PIECE[slot]}`;
    if ((c[item] ?? 0) > 0 && slotOpen(view.worn, slot)) return { kind: "wear", item, slot };
  }
  const ingots = c.gold_ingot ?? 0;
  const ofNuggets = Math.floor((c.gold_nugget ?? 0) / NUGGETS_PER_INGOT);
  const worth = goldWorthOf(c, view.smeltable === true);
  const piece = GOLD_PIECES.find((p) => p.ingots <= worth && slotOpen(view.worn, p.slot));
  if (!piece) return { kind: "short", worth };
  const fromNuggets = Math.min(ofNuggets, Math.max(0, piece.ingots - ingots));
  return { kind: "make", item: piece.item, slot: piece.slot, cost: piece.ingots, fromNuggets, smelt: Math.max(0, piece.ingots - ingots - fromNuggets) };
}

/** A make step of `piece` with the gold carried: the nuggets made into ingots first (as few as it needs), then raw gold smelted. */
function makeStep(c: Readonly<Record<string, number>>, piece: { item: string; slot: GoldSlot; ingots: number }): GoldStep {
  const ingots = c.gold_ingot ?? 0;
  const fromNuggets = Math.min(Math.floor((c.gold_nugget ?? 0) / NUGGETS_PER_INGOT), Math.max(0, piece.ingots - ingots));
  return { kind: "make", item: piece.item, slot: piece.slot, cost: piece.ingots, fromNuggets, smelt: Math.max(0, piece.ingots - ingots - fromNuggets) };
}

/**
 * 15b, the owner's word of 2026-12-01 (pure): in the Nether with no golden helmet worn, the golden helmet carried put on; else
 * one made of 5 ingots' worth carried; else short (the nether gold ore in sight mined for the nuggets missing). The one way to
 * golden boots: no pickaxe carried (view.pickaxe false), the helmet's worth not carried, no golden piece worn, and golden boots
 * carried (put on) or 4 ingots' worth (made): the piglins leave the bot alone until a pickaxe is there again.
 */
export function helmetStep(view: GoldView): GoldStep | null {
  if (normalizeDimension(view.dimension) !== "the_nether" || view.worn.head === "golden_helmet") return null;
  const c = view.carried;
  const head = slotOpen(view.worn, "head");
  if (head && (c.golden_helmet ?? 0) > 0) return { kind: "wear", item: "golden_helmet", slot: "head" };
  const worth = goldWorthOf(c, view.smeltable === true);
  const [helmet, boots] = GOLD_PIECES;
  if (head && worth >= helmet.ingots) return makeStep(c, helmet);
  if (view.pickaxe === false && !goldWornOf(view.worn) && slotOpen(view.worn, "feet")) {
    if ((c.golden_boots ?? 0) > 0) return { kind: "wear", item: "golden_boots", slot: "feet" };
    if (worth >= boots.ingots) return makeStep(c, boots);
  }
  return head ? { kind: "short", worth } : null;
}

/**
 * 20d (helmetAhead.ts): the golden helmet worn is due for a new one: made of 5 ingots' worth carried (the nuggets made into
 * ingots first), else short (the nether gold ore in sight, else the strip, for the nuggets missing). Pure.
 */
export function renewStep(view: GoldView): GoldStep {
  const worth = goldWorthOf(view.carried, view.smeltable === true);
  return worth >= GOLD_AIM ? makeStep(view.carried, GOLD_PIECES[0]) : { kind: "short", worth };
}

/** 20d: the words of a new helmet in time (pure): the formula's, then what the step does. */
export function renewStepWords(a: HelmetAhead, step: GoldStep): string {
  const head = helmetAheadWords(a);
  if (step.kind === "short") return `${head}, ${step.worth} of ${GOLD_AIM} gold ingots' worth: the nether_gold_ore in sight mined first`;
  if (step.kind === "wear") return `${head}: the ${step.item} carried put on`;
  const ingots = step.cost - step.fromNuggets - step.smelt;
  const of = [ingots > 0 ? `${ingots} gold_ingot` : "", step.fromNuggets > 0 ? `${step.fromNuggets * NUGGETS_PER_INGOT} gold_nugget` : "", step.smelt > 0 ? `${step.smelt} raw_gold smelted` : ""].filter(Boolean).join(", ");
  return `${head}: a golden_helmet made of ${of} and put on over it`;
}

/** 15b: whether the Nether's gold is worn by the rule: the golden helmet (helmet), or any golden piece (15a's pieces). */
export function goldDoneOf(worn: Readonly<Record<GoldSlot, string | null>>, rule: GoldRule = goldRuleNow()): boolean {
  return rule === "helmet" ? worn.head === "golden_helmet" : goldWornOf(worn) !== null;
}

/** The gold short of: the helmet's 5 ingots (the helmet rule), or the boots' 4 (15a's pieces). */
export const goldLeastOf = (rule: GoldRule = goldRuleNow()): number => (rule === "helmet" ? GOLD_AIM : GOLD_LEAST);

/** The step in a few words (the reaction's why). */
export function goldStepWords(step: GoldStep, rule: GoldRule = goldRuleNow()): string {
  if (rule === "helmet") return helmetStepWords(step);
  if (step.kind === "wear") return `no gold worn in the Nether (piglins attack): the ${step.item} carried put on`;
  if (step.kind === "short") return `no gold worn in the Nether (piglins attack), ${step.worth} of ${GOLD_LEAST} gold ingots' worth: the nether_gold_ore in sight mined first`;
  const ingots = step.cost - step.fromNuggets - step.smelt;
  const of = [ingots > 0 ? `${ingots} gold_ingot` : "", step.fromNuggets > 0 ? `${step.fromNuggets * NUGGETS_PER_INGOT} gold_nugget` : "", step.smelt > 0 ? `${step.smelt} raw_gold smelted` : ""].filter(Boolean).join(", ");
  return `no gold worn in the Nether (piglins attack): ${step.item === "golden_helmet" ? "a golden_helmet" : "golden_boots"} made of ${of} and put on`;
}

/** 15b: the helmet rule's words (the boots only in their one way: no pickaxe for the nuggets). */
function helmetStepWords(step: GoldStep): string {
  const none = "no golden helmet worn in the Nether (piglins attack anyone wearing no gold)";
  const noPick = "no golden helmet in the Nether and no pickaxe to mine its nuggets";
  if (step.kind === "wear") return step.item === "golden_helmet" ? `${none}: the golden_helmet carried put on` : `${noPick}: the golden_boots carried put on (piglins leave the bot alone)`;
  if (step.kind === "short") return `${none}, ${step.worth} of ${GOLD_AIM} gold ingots' worth: the nether_gold_ore in sight mined first`;
  const ingots = step.cost - step.fromNuggets - step.smelt;
  const of = [ingots > 0 ? `${ingots} gold_ingot` : "", step.fromNuggets > 0 ? `${step.fromNuggets * NUGGETS_PER_INGOT} gold_nugget` : "", step.smelt > 0 ? `${step.smelt} raw_gold smelted` : ""].filter(Boolean).join(", ");
  return step.item === "golden_helmet" ? `${none}: a golden_helmet made of ${of} and put on` : `${noPick}: golden_boots made of ${of} and put on (piglins leave the bot alone)`;
}

// ---- the bot -----------------------------------------------------------------------------------------------------------

/** 15a: the golden boots the body put on for want of gold (its own, ownGoldFeet). */
const ownFeet = new WeakMap<Bot, boolean>();

/** Whether the golden boots worn are the body's own (put on by 15a); forgotten once they are off. */
export function ownGoldFeet(bot: Bot): boolean {
  if (!ownFeet.get(bot)) return false;
  if (bot.inventory?.slots?.[SLOT_INDEX.feet]?.name !== "golden_boots") {
    ownFeet.delete(bot);
    return false;
  }
  return true;
}

function carriedOf(bot: Bot): Record<string, number> {
  const carried: Record<string, number> = {};
  for (let i = bot.inventory.inventoryStart; i < bot.inventory.inventoryEnd; i++) {
    const item = bot.inventory.slots[i];
    if (item) carried[item.name] = (carried[item.name] ?? 0) + item.count;
  }
  return carried;
}

/** Raw gold carried, a furnace carried or within 8, and coal or charcoal carried (smelt would burn a blaze rod first else). */
function smeltableHere(bot: Bot, carried: Record<string, number>): boolean {
  if ((carried.raw_gold ?? 0) === 0 || (carried.coal ?? 0) + (carried.charcoal ?? 0) === 0) return false;
  if ((carried.furnace ?? 0) > 0) return true;
  const id = bot.registry.blocksByName.furnace?.id;
  return id !== undefined && bot.findBlock({ matching: id, maxDistance: 8 }) !== null;
}

/** 15b: the Nether's gold worn by the rule now (goldDoneOf): the golden helmet, or with 15a's pieces any golden piece (wearsGold). */
function goldDone(bot: Bot): boolean {
  return goldRuleNow() === "helmet" ? bot.inventory?.slots?.[SLOT_INDEX.head]?.name === "golden_helmet" : wearsGold(bot);
}

/** The bot's own view for the choice. */
export function goldViewOf(bot: Bot): GoldView {
  const at = (i: number): string | null => bot.inventory.slots[i]?.name ?? null;
  const carried = carriedOf(bot);
  return { dimension: normalizeDimension(bot.game?.dimension), worn: { head: at(5), torso: at(6), legs: at(7), feet: at(8) }, carried, smeltable: smeltableHere(bot, carried), pickaxe: hasPickaxe(carried) };
}

// bows3 (piglinBolts.ts goldAtHand, docs/phases/bows3.md): 8v's cycle leaves crossbow piglins alone while a golden piece can
// go on now (wear or make by goldStep), so that this chore puts it on and they turn neutral.
setGoldAtHand((bot) => {
  const step = goldStep(goldViewOf(bot));
  return step !== null && step.kind !== "short";
});

const errorWords = (error: unknown): string => (error instanceof Error ? error.message : String(error)).slice(0, 160);

/** For the trace (runner.ts): what the body did for a gold piece, a step at a time. Nothing in the body reads it. */
function note(bot: Bot, data: Record<string, unknown>): void {
  try {
    (bot.emit as (event: string, data: unknown) => boolean)("nether_gold", data);
  } catch {
    // a listener's trouble is not the body's
  }
}

/**
 * Puts on the golden piece carried, or makes the piece the gold makes and puts it on; what was done, in words. 20d `over`: the
 * new golden helmet goes on over the golden one worn (helmetAhead.ts wearFreshHelmet; equip sees its name worn already).
 */
export async function makeGoldPiece(ctx: ActionContext, step: Extract<GoldStep, { kind: "wear" | "make" }>, opts: { over?: boolean; from?: Vec3Like } = {}): Promise<string> {
  const { bot } = ctx;
  const on = (): boolean => bot.inventory.slots[SLOT_INDEX[step.slot]]?.name === step.item;
  if (step.kind === "wear") {
    await equip(ctx, step.item, step.slot);
    if (!on()) throw new Error(`the ${step.item} did not go on`);
    if (step.slot === "feet") ownFeet.set(bot, true);
    return `the ${step.item} carried put on (piglins leave the bot alone)`;
  }
  const done: string[] = [];
  const keep = tableKeep();
  try {
    if (step.smelt > 0) {
      const fuel = (carriedOf(bot).coal ?? 0) > 0 ? "coal" : "charcoal";
      await smelt(ctx, "raw_gold", step.smelt, { fuel });
      done.push(`${step.smelt} raw_gold smelted`);
    }
    if (step.fromNuggets > 0) {
      await craft(ctx, "gold_ingot", step.fromNuggets, keep);
      done.push(`${step.fromNuggets} gold_ingot made of ${step.fromNuggets * NUGGETS_PER_INGOT} gold_nugget`);
    }
    await craft(ctx, step.item, 1, keep);
    // 20d2 (helmetAheadKnobs.toss): the old one thrown out after the swap.
    const over = opts.over && step.item === "golden_helmet" ? await wearFreshHelmet(ctx, { toss: helmetAheadKnobs.toss === "on", from: opts.from }) : null;
    if (!over) {
      await equip(ctx, step.item, step.slot);
      if (!on()) throw new Error(`the ${step.item} made did not go on`);
    }
    if (step.slot === "feet") ownFeet.set(bot, true);
    const left = carriedOf(bot);
    done.push(`${step.item === "golden_helmet" ? "a golden_helmet" : "golden_boots"} made of ${step.cost} gold ingots and ${over ?? "put on"} (piglins leave the bot alone; ${left.gold_ingot ?? 0} gold_ingot, ${left.gold_nugget ?? 0} gold_nugget left)`);
    return done.join(", ");
  } catch (error) {
    if (done.length > 0 && error instanceof Error) error.message = `${error.message} (${done.join(", ")})`;
    throw error;
  } finally {
    await releaseTable(ctx, keep, "the gold piece's end").catch(() => null);
  }
}

/**
 * A piglin (or a brute) within PIGLIN_SEES whose eyes see the bot's, the nearest, or null: the game angers only the piglins that
 * see the player mine gold ore (its visibility check), not those behind a wall (the drill on server 10: a natural piglin 16
 * off outside the site's barriers stopped the mining).
 */
export function piglinNear(bot: Bot): { name: string; distance: number } | null {
  const eyes = bot.entity.position.offset(0, 1.62, 0);
  const near = nearbyEntities(bot, { maxDistance: PIGLIN_SEES })
    .filter((e) => e.name === "piglin" || e.name === "piglin_brute")
    .filter((e) => {
      const entity = bot.entities[e.id];
      if (!entity?.position) return true;
      const from = entity.position.offset(0, (entity.height ?? 1.95) * 0.85, 0);
      const d = from.distanceTo(eyes);
      return d < 0.5 || !bot.world.raycast(from, eyes.minus(from).normalize(), d);
    })
    .sort((a, b) => a.distance - b.distance)[0];
  return near ? { name: near.name, distance: near.distance } : null;
}

const cellKey = (p: Vec3Like): string => `${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`;

/** The nearest nether gold ore in sight within GOLD_ORE_REACH, not left for now and in no bastion's zone, or null and why. */
export function goldOreAt(bot: Bot, skip: Map<string, number>, now = Date.now()): Vec3Like | null {
  return goldOreLook(bot, skip, now).at;
}

/**
 * 17f (ceilingGold.ts, the owner's word of 2026-12-02): with its rule on, the floor's gold first (the nearest), the ceiling's
 * right over the bot (a short build up) only when the floor has none in sight, any other ceiling's gold left: the search goes
 * on along the floor (the strip, 15b2/16a/16j). 20d2 `reach`: how far (RENEW_ORE_REACH for a renewal's walk, farOreAt).
 */
function goldOreLook(bot: Bot, skip: Map<string, number>, now = Date.now(), reach = GOLD_ORE_REACH): { at: Vec3Like | null; why: string } {
  const found = perceivedFindBlocks(bot, "nether_gold_ore", { maxDistance: reach, count: 16 }).sort((a, b) => a.distance - b.distance);
  let left = 0;
  let zoned = 0;
  let ceiling = 0;
  let over: Vec3Like | null = null;
  const floorRule = ceilingRuleOn(bot);
  const region = lazyRegion(bot, found.map((b) => b.position), now);
  for (const b of found) {
    const until = skip.get(cellKey(b.position));
    if (until !== undefined && until > now) {
      left += 1;
      continue;
    }
    if (inBastionZone(bot, b.position, "zone")) {
      zoned += 1;
      continue;
    }
    if (floorRule) {
      const v = ceilingGoldOf(bot, b.position, now, undefined, region);
      if (!v.ok) {
        ceiling += 1;
        continue;
      }
      // 18g: "open" (within 12 with nothing under it) as "over": after the floor's gold.
      if (v.kind === "over" || v.kind === "open") {
        over ??= b.position;
        continue;
      }
    }
    return { at: b.position, why: "" };
  }
  if (over) return { at: over, why: "" };
  const also = [zoned > 0 ? `${zoned} in a bastion's zone` : "", left > 0 ? `${left} not got before` : "", ceiling > 0 ? `${ceiling} in a ceiling, left for the floor's` : ""].filter(Boolean).join(", ");
  return { at: null, why: `no nether_gold_ore in sight within ${reach}${also ? ` to mine (${also})` : ""}` };
}

/**
 * 20d2 (helmetAheadKnobs.far): the nether gold ore in sight within RENEW_ORE_REACH that a renewal walks to (goldOreLook's rules
 * and order), or null.
 */
export function farOreAt(bot: Bot, skip: Map<string, number>, now = Date.now()): Vec3Like | null {
  return goldOreLook(bot, skip, now, RENEW_ORE_REACH).at;
}

const hasPickaxe = (carried: Record<string, number>): boolean => Object.keys(carried).some((n) => n.endsWith("_pickaxe") && (carried[n] ?? 0) > 0);

/** A crafting table for the piece's craft: one carried, one within 12, or the wood for one (4 planks, or a log or stem). */
function tableAtHand(bot: Bot, carried: Record<string, number>): boolean {
  if ((carried.crafting_table ?? 0) > 0) return true;
  let planks = 0;
  for (const [name, n] of Object.entries(carried)) {
    if (n <= 0) continue;
    if (/_(log|stem|wood|hyphae)$/.test(name)) return true;
    if (name.endsWith("_planks")) planks += n;
  }
  if (planks >= 4) return true;
  const id = bot.registry.blocksByName.crafting_table?.id;
  return id !== undefined && bot.findBlock({ matching: id, maxDistance: 12 }) !== null;
}

/** 20d2: what goldFirstOf weighs (pure, for the tests). */
export interface GoldFirstState {
  knob: "on" | "off";
  rule: GoldRule;
  nether: boolean;
  /** The golden helmet worn (the helmet rule's gold done). */
  worn: boolean;
  /** The worn one due for a new one (helmetAhead.ts helmetAheadNow). */
  due: boolean;
  /** The gold carried in whole ingots' worth (goldWorthOf). */
  worth: number;
  pickaxe: boolean;
  /** A table at hand for the craft without the fetch (tableAtHand: carried, its wood, or one within 12). */
  table: boolean;
}

/**
 * 20d2 (helmetAheadKnobs.goldFirst, pure): why 19g2's fetch of a table a cut left waits now, or null: the helmet rule's gold
 * wanted in the Nether (no golden helmet worn, or the worn one due), the gold watch able to go on with it (the helmet's worth
 * carried, or a pickaxe for its ore) and a table at hand for its craft without the fetch. 15a's drill (hbroken): the fetch
 * before the program's mc.wait dug the arrival portal's obsidian frame between the eyes and the table for 41.7 s, the watch
 * could not cut it, no helmet in 30 s.
 */
export function goldFirstOf(s: GoldFirstState): string | null {
  if (s.knob === "off" || s.rule !== "helmet" || !s.nether) return null;
  if (s.worn && !s.due) return null;
  if (s.worth < GOLD_AIM && !s.pickaxe) return null;
  if (!s.table) return null;
  return `the golden helmet's gold first (${s.worn ? "the worn one due for a new one" : "no golden helmet worn in the Nether"}; a table at hand for its craft)`;
}

/** 20d2: goldFirstOf on the bot now (crafting.ts fetchLeftTableWhy asks it). */
export function goldFirstWhy(bot: Bot, now = Date.now()): string | null {
  if (helmetAheadKnobs.goldFirst === "off" || netherGoldKnobs.piece === "off" || !bot.entity || !bot.inventory) return null;
  const nether = normalizeDimension(bot.game?.dimension) === "the_nether";
  if (!nether) return null;
  const worn = goldDone(bot);
  const due = worn && goldRuleNow() === "helmet" ? helmetAheadNow(bot, now)?.due === true : false;
  if (worn && !due) return null;
  const view = goldViewOf(bot);
  return goldFirstOf({ knob: helmetAheadKnobs.goldFirst, rule: goldRuleNow(), nether, worn, due, worth: goldWorthOf(view.carried, view.smeltable === true), pickaxe: hasPickaxe(view.carried), table: tableAtHand(bot, view.carried) });
}

export interface GoldMined {
  mined: number;
  nuggets: number;
  stopped: string;
}

/**
 * The nether gold ore in sight mined a block at a time (mc.mine's walk and pickup, a pickaxe chosen: never by hand) until the
 * helmet's worth is carried, a piglin is near, none is left within reach, no pickaxe, or `ms` is up. What it did and why it stopped.
 */
export async function mineGoldOre(ctx: ActionContext, ms: number, skip: Map<string, number>): Promise<GoldMined> {
  const { bot } = ctx;
  const nuggets0 = carriedOf(bot).gold_nugget ?? 0;
  const deadline = Date.now() + ms;
  let mined = 0;
  let failed = 0;
  const out = (stopped: string): GoldMined => ({ mined, nuggets: (carriedOf(bot).gold_nugget ?? 0) - nuggets0, stopped });
  for (;;) {
    if (ctx.signal.aborted) return out("cut");
    const view = goldViewOf(bot);
    if (goldWorthOf(view.carried, view.smeltable === true) >= GOLD_AIM) return out(`the helmet's ${GOLD_AIM} ingots' worth carried`);
    const piglin = piglinNear(bot);
    if (piglin) return out(`a ${piglin.name} ${Math.round(piglin.distance)} blocks away (gold ore mined in its sight angers it)`);
    if (!hasPickaxe(view.carried)) return out("no pickaxe (never by hand)");
    if (Date.now() >= deadline) return out(`${Math.round(ms / 1000)} s up`);
    const look = goldOreLook(bot, skip);
    const ore = look.at;
    if (!ore) return out(mined > 0 ? `no more: ${look.why}` : look.why);
    const t0 = Date.now();
    const before = carriedOf(bot).gold_nugget ?? 0;
    try {
      // Into reach and sight of the ore first (nav.ts goWithinReach, as 14h's mushrooms): mc.mine from where the bot stands
      // digs what lies between its eyes and the ore (the drill: the arrival portal's obsidian frame, 42 s with an iron pickaxe).
      const at = new Vec3(ore.x, ore.y, ore.z);
      // 17f2: gold in a ceiling within 12 with a floor under it: along the floor under it first, the reach builds up from there.
      await walkUnderCeilingGold(ctx, at);
      await goWithinReach(ctx, at, "to the nether_gold_ore");
      const dug = await mine(ctx, at, { pickUp: true });
      mined += 1;
      // 15b: where the drops the dig's pickup left lie, for the trace.
      const left = dug.dropsLeft?.map((d) => ({ at: d.at, fell: d.fell, count: d.count }));
      note(bot, { mined: ore, ms: Date.now() - t0, nuggets: (carriedOf(bot).gold_nugget ?? 0) - before, ...(left ? { left } : {}) });
    } catch (error) {
      note(bot, { mined: ore, ms: Date.now() - t0, error: errorWords(error) });
      if (ctx.signal.aborted) return out("cut");
      skip.set(cellKey(ore), Date.now() + SKIP_MS);
      failed += 1;
      if (failed >= 4) return out(`the ore not got: ${errorWords(error)}`);
    }
  }
}

export const minedWords = (m: GoldMined): string => `${m.mined > 0 ? `mined ${m.mined} nether_gold_ore (${m.nuggets} gold_nugget)` : "no nether_gold_ore mined"}: ${m.stopped}`;

interface Book {
  lookAt: number;
  againAt: number;
  failures: number;
  cutQuietUntil: number;
  skip: Map<string, number>;
  /** 15b2: no strip mine before this. */
  stripAgainAt: number;
  /** 16a: no look for a stand on netherrack before this. */
  standLookAt: number;
  /** 20d: the helmet's gold reaction holds the next program until this (0: none). */
  holdUntil: number;
  /** 20d2: no look for the far ore (RENEW_ORE_REACH) before this, after one that found none. */
  farLookAt: number;
}
const books = new WeakMap<Bot, Book>();
function bookOf(bot: Bot): Book {
  let b = books.get(bot);
  if (!b) books.set(bot, (b = { lookAt: 0, againAt: 0, failures: 0, cutQuietUntil: 0, skip: new Map(), stripAgainAt: 0, standLookAt: 0, holdUntil: 0, farLookAt: 0 }));
  return b;
}

/**
 * 20d (helmetAheadKnobs.hold): the ms the helmet's gold reaction still holds the next program (Body.settled, past the settle's
 * limit, as the cook's load), 0 when none runs. z20g-s8's strips at 196.45 and 198.46 were stopped 20 s in by the next program.
 */
export function goldHoldLeftMs(bot: Bot, now = Date.now()): number {
  const until = books.get(bot)?.holdUntil ?? 0;
  return until > now ? until - now : 0;
}

/** For the tests: forgets the watch's book and the boots' mark. */
export function forgetNetherGold(bot: Bot): void {
  books.delete(bot);
  ownFeet.delete(bot);
}

/**
 * 15a on the arrival by mc.enterPortal (arrival.ts secureArrival), in the Nether with no gold worn: `first` (before anything
 * else) the piece carried put on, or the piece the gold makes made and put on; `mine` (after the lava is covered) with too
 * little gold the ore in sight mined first, then the piece. Its words, or null when there was nothing to do. Never throws.
 */
export async function goldOnArrival(ctx: ActionContext, phase: "first" | "mine"): Promise<string | null> {
  const { bot } = ctx;
  if (netherGoldKnobs.piece === "off" || normalizeDimension(bot.game?.dimension) !== "the_nether" || goldDone(bot)) return null;
  try {
    let step = goldStep(goldViewOf(bot));
    if (!step) return null;
    if (step.kind === "short") {
      if (phase === "first") return null;
      const m = await mineGoldOre(ctx, ARRIVAL_MINE_MS, bookOf(bot).skip);
      note(bot, { arrival: "mine", ...m });
      step = goldStep(goldViewOf(bot));
      if (!step) return minedWords(m);
      if (step.kind === "short") return `${goldRuleNow() === "helmet" ? "no golden helmet worn" : "no gold worn"} and none made (${step.worth} of ${goldLeastOf()} gold ingots' worth; ${minedWords(m)}): piglins attack, keep away from them`;
      return `${minedWords(m)}; ${await makeGoldPiece(ctx, step)}`;
    }
    const made = await makeGoldPiece(ctx, step);
    note(bot, { arrival: phase, step, made });
    return made;
  } catch (error) {
    note(bot, { arrival: phase, error: errorWords(error) });
    return `no gold piece made (${errorWords(error)}): piglins attack, keep away from them`;
  }
}

/** What the watch weighs (pure, for the tests). */
export interface GoldWatchState {
  mode: "on" | "off";
  dimension: string;
  goldWorn: boolean;
  fighting: boolean;
  handLocked: boolean;
  /** On the ground, out of water, riding nothing, using no item, in no blaze cage. */
  steady: boolean;
  busy: boolean;
  calls: string[];
  /** Not digging, building or sneaking for the running program. */
  free: boolean;
  /** The running program's code names gold: the model's own gold work. */
  ownGold: boolean;
  now: number;
  againAt: number;
  cutQuietUntil: number;
}

/** Whether the watch may act now, and whether it cuts into the program (pure). */
export function goldWatchGate(s: GoldWatchState): { go: boolean; cut: boolean } {
  const no = { go: false, cut: false };
  if (s.mode === "off" || s.dimension !== "the_nether" || s.goldWorn) return no;
  if (s.fighting || s.handLocked || !s.steady || s.now < s.againAt) return no;
  if (!s.busy) return { go: true, cut: false };
  if (s.now < s.cutQuietUntil || !s.free || s.ownGold) return no;
  if (s.calls.length === 0 || !s.calls.every((c) => GOLD_CUTTABLE.has(c))) return no;
  return { go: true, cut: true };
}

export interface NetherGoldCall {
  step: GoldStep;
  why: string;
  cut: boolean;
  /** 15b2: no ore in sight: a strip mine this way into the wall first. */
  strip?: Compass;
  /** 16a: other rock under the bot: first on to this stand on netherrack (its feet cell), the strip `strip` from there. */
  walkTo?: Vec3Like;
  /** The reaction's limit (NETHER_GOLD_MS; the strip's NETHER_GOLD_STRIP_MS). */
  limitMs?: number;
  /** 20d: the golden helmet worn is due for a new one (helmetAhead.ts): the formula's reading. */
  renew?: HelmetAhead;
  /** 20d2 (helmetAheadKnobs.far): the nether gold ore in sight beyond GOLD_ORE_REACH walked to first (a renewal's). */
  farOre?: Vec3Like;
}

/**
 * 15b2: what a cell ahead is for the way into a wall: solid rock, open, lava (or water), or not known (unloaded). 16a: "solid" is
 * netherrack (stripPlan.ts NETHERRACK_ROCK), "rock" a solid block of any other kind (basalt, blackstone, magma, soul sand ...).
 */
export type WayCell = "solid" | "rock" | "open" | "lava" | null;

/**
 * 15b2: the way into the ground for the strip mine (pure): of the four, those where the stair STRIP_DOWN down (a step forward
 * and down at a time) and the tunnel's first 3 cells beyond it lie in rock: every step's floor rock, its cells rock from the
 * second step on (the first may open from the bot's floor), the tunnel's feet, head and floor rock, no lava among any of them;
 * the most rock over the stair (its roof) first; on a tie the way the bot faces, else north, east, south, west. Null: no rock
 * to dig into (a floor one block thick over a drop, z15c-s3's ledge; open ground; lava).
 * 16a `rackOnly` (the owner's "not in other rock such as basalt"): all of it netherrack; a cell of other rock ("rock") anywhere
 * in the way, dug or not, and the way is none. Without it other rock counts as rock (15b2's line).
 */
export function stripWayOf(read: (dx: number, dy: number, dz: number) => WayCell, facing: Compass, rackOnly = false): Compass | null {
  const order: Compass[] = [facing, ...(["north", "east", "south", "west"] as Compass[]).filter((c) => c !== facing)];
  let best: { way: Compass; roof: number } | null = null;
  for (const way of order) {
    const d = COMPASS[way];
    const at = (k: number, dy: number): WayCell => {
      const c = read(d.x * k, dy, d.z * k);
      return c === "rock" && !rackOnly ? "solid" : c;
    };
    const must: WayCell[] = [];
    const may: WayCell[] = [];
    for (let k = 1; k <= STRIP_DOWN; k++) {
      must.push(at(k, -k - 1));
      (k === 1 ? may : must).push(at(k, -k), at(k, -k + 1));
      may.push(at(k, -k + 2));
    }
    for (let j = 1; j <= 3; j++) {
      const k = STRIP_DOWN + j;
      must.push(at(k, -STRIP_DOWN - 1), at(k, -STRIP_DOWN), at(k, -STRIP_DOWN + 1));
      may.push(at(k, -STRIP_DOWN + 2));
    }
    if ([...must, ...may].some((c) => c === "lava" || c === "rock") || must.some((c) => c !== "solid")) continue;
    const roof = may.filter((c) => c === "solid").length;
    if (!best || roof > best.roof) best = { way, roof };
  }
  return best ? best.way : null;
}

/**
 * 16a (pure): other rock where the strip would go, so the watch walks on to netherrack (the owner's "in that case walk on and
 * look for netherrack"): no way into netherrack here, and the floor under the feet is other rock (basalt, blackstone, magma,
 * soul sand ...) or a way into the ground goes through other rock only (netherrack over basalt). A thin floor over a drop,
 * open ground or lava (no way for 15b2 either) is not other rock: nothing changes there.
 * 16j `thin` (the owner's "Yes, walk on then too"): no way into netherrack here for any reason, the netherrack too thin for the
 * strip too (a floor over a drop, the stair into open space or lava): the watch walks on all the same.
 */
export function rackWanted(read: (dx: number, dy: number, dz: number) => WayCell, facing: Compass, thin = false): boolean {
  if (stripWayOf(read, facing, true)) return false;
  if (thin) return true;
  return read(0, -1, 0) === "rock" || stripWayOf(read, facing, false) !== null;
}

/**
 * 16j (pure): why there is no way into netherrack here, in words: other rock under the feet (`floor` its name), other rock under
 * the netherrack (15b2's way goes into it), or the netherrack too thin for the strip.
 */
export function walkWhyOf(read: (dx: number, dy: number, dz: number) => WayCell, floor: string): string {
  if (read(0, -1, 0) === "rock") return `${floor} under the bot, not netherrack`;
  if (stripWayOf(read, "north", false)) return "other rock under the netherrack here";
  return "the netherrack here too thin for a strip (open space or lava under it)";
}

/** The nearest of the four ways from `from` toward `to` (pure; the larger of the two steps, x on a tie). */
function compassToward(from: Vec3Like, to: Vec3Like): Compass {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  if (Math.abs(dx) >= Math.abs(dz) && dx !== 0) return dx > 0 ? "east" : "west";
  return dz > 0 ? "south" : "north";
}

/**
 * 16a (pure): where to walk on to for the strip: of the stands given (feet cells on a netherrack top in sight, nearest first), the
 * first whose floor is netherrack, its feet and head cells open, and whose way into the ground lies in netherrack (stripWayOf
 * with rackOnly, the way toward it from `from` first on a tie); its way. Null: none.
 */
export function stripStandOf(stands: readonly Vec3Like[], read: (p: Vec3Like) => WayCell, from: Vec3Like): { stand: Vec3Like; way: Compass } | null {
  for (const s of stands) {
    const rel = (dx: number, dy: number, dz: number): WayCell => read({ x: s.x + dx, y: s.y + dy, z: s.z + dz });
    if (rel(0, -1, 0) !== "solid" || rel(0, 0, 0) !== "open" || rel(0, 1, 0) !== "open") continue;
    const way = stripWayOf(rel, compassToward(from, s), true);
    if (way) return { stand: { x: s.x, y: s.y, z: s.z }, way };
  }
  return null;
}

/** 15b2: what the strip's gate weighs (pure, for the tests). */
export interface StripGateState {
  knob: "on" | "off";
  rule: GoldRule;
  /** The step is short of the helmet's worth. */
  short: boolean;
  pickaxe: boolean;
  /** Nether gold ore in sight within GOLD_ORE_REACH (the watch mines that instead). */
  oreInSight: boolean;
  /** A piglin within PIGLIN_SEES sees the bot. */
  piglinSees: boolean;
  /** Blocks carried to seal with. */
  blocks: number;
  inBastionZone: boolean;
  way: Compass | null;
  now: number;
  stripAgainAt: number;
}

/** 15b2: whether the watch strip-mines for gold now, and why not (pure). */
export function stripGate(s: StripGateState): { go: boolean; why: string } {
  const no = (why: string): { go: boolean; why: string } => ({ go: false, why });
  if (s.knob === "off" || s.rule !== "helmet") return no("the strip off");
  if (!s.short) return no("not short of the helmet's worth");
  if (!s.pickaxe) return no("no pickaxe");
  if (s.oreInSight) return no("nether gold ore in sight: mined as it is");
  if (s.piglinSees) return no("a piglin sees the bot");
  if (s.blocks < STRIP_BLOCKS) return no(`${s.blocks} blocks carried to seal with, fewer than ${STRIP_BLOCKS}`);
  if (s.inBastionZone) return no("in a bastion's zone");
  if (s.now < s.stripAgainAt) return no("a strip mine lately");
  if (!s.way) return no("no rock under the bot to dig into");
  return { go: true, why: "" };
}

/** 15b2: a cell as the way reads it (16a: "solid" netherrack, "rock" any other solid block). */
function wayCellOf(bot: Bot, p: Vec3Like): WayCell {
  const b = bot.blockAt(new Vec3(p.x, p.y, p.z));
  if (!b) return null;
  if (b.name === "lava" || b.name === "water") return "lava";
  if (b.boundingBox === "block" && b.hardness !== null && b.hardness >= 0 && b.name !== "bedrock") return NETHERRACK_ROCK.has(b.name) ? "solid" : "rock";
  return "open";
}

/** 15b2: the bot's own read of the cells round its feet for stripWayOf. */
function wayCellAt(bot: Bot): (dx: number, dy: number, dz: number) => WayCell {
  const feet = bot.entity.position.floored();
  return (dx, dy, dz) => wayCellOf(bot, { x: feet.x + dx, y: feet.y + dy, z: feet.z + dz });
}

/**
 * 16a: the stands on netherrack the eyes see within STRIP_WALK, nearest first: a netherrack top (or its nylium) in sight with air
 * in the two cells over it (the feet cell is the stand), not the bot's own column, out of a bastion's zone. The sight is part of
 * the search (the first drill at z15g-s9's portal: the 96 nearest tops all lay behind the basalt mound beside it, and the ones
 * in sight 26 off were never looked at).
 */
function rackStandsOf(bot: Bot): Vec3Like[] {
  const ids = ["netherrack", "crimson_nylium", "warped_nylium"].map((n) => bot.registry.blocksByName[n]?.id).filter((id): id is number => id !== undefined);
  const airy = (p: Vec3): boolean => {
    const n = bot.blockAt(p)?.name;
    return n === "air" || n === "cave_air";
  };
  const sightOnly = inSightOnly(perceptionOf(bot));
  const feet = bot.entity.position.floored();
  const found = bot.findBlocks({
    matching: ids,
    maxDistance: STRIP_WALK,
    count: STAND_LOOK,
    useExtraInfo: (b: Block) => !(b.position.x === feet.x && b.position.z === feet.z) && airy(b.position.offset(0, 1, 0)) && airy(b.position.offset(0, 2, 0)) && (!sightOnly || blockInSight(bot, b.position))
  });
  return found
    .filter((p) => !inBastionZone(bot, p, "zone"))
    .sort((a, b) => a.distanceTo(feet) - b.distanceTo(feet))
    .map((p) => ({ x: p.x, y: p.y + 1, z: p.z }));
}

const sealBlocksOf = (carried: Readonly<Record<string, number>>): number => SEAL_BLOCKS.reduce((n, name) => n + (carried[name] ?? 0), 0);

/**
 * 15b2: the strip mine for the helmet's gold (stripMine.ts stripMineNetherGold) the way `way`, then back out where it came in
 * (the strip mine's way back); what it did, in words.
 */
async function stripForGold(ctx: ActionContext, way: Compass): Promise<string> {
  const { bot } = ctx;
  const before = carriedOf(bot).gold_nugget ?? 0;
  const ingots0 = carriedOf(bot).gold_ingot ?? 0;
  const refuseOre = (): string | null => {
    const p = piglinNear(bot);
    return p ? `a ${p.name} ${Math.round(p.distance)} blocks away sees the bot (gold ore mined in its sight angers it)` : null;
  };
  // Loaded when needed: stripMine.ts's imports (caves.ts) read gearDanger.ts at load, which imports this file.
  const { stripMineNetherGold } = await import("./stripMine");
  const rackOnly = netherGoldKnobs.netherrack === "on";
  // 20d (helmetAheadKnobs.room): on with a full inventory while the nuggets still wanted fit in the nugget stacks carried.
  const fullOk = helmetAheadKnobs.room === "on" ? () => nuggetRoomOf(bot) >= GOLD_AIM * NUGGETS_PER_INGOT - goldWorthNow(bot) : undefined;
  const r = await stripMineNetherGold(ctx, { nuggets: GOLD_AIM * NUGGETS_PER_INGOT, down: STRIP_DOWN, refuseOre, rackOnly, ...(fullOk ? { fullOk } : {}) }, STRIP_GOLD_SECONDS, way);
  const got = (carriedOf(bot).gold_nugget ?? 0) - before + 9 * ((carriedOf(bot).gold_ingot ?? 0) - ingots0);
  note(bot, { strip: way, rackOnly, stopped: r.stoppedBecause, seconds: r.seconds, length: r.tunnel.length, shafts: r.tunnel.shafts, turns: r.tunnel.turns, dug: r.dug, seen: r.seen, mined: r.mined, nuggets: got, sealed: r.sealed ?? null, met: r.met ?? [], wayBack: r.wayBack });
  let back = "back out where it came in";
  try {
    await goTo(ctx, r.wayBack.to, { range: 1, timeoutMs: 20_000 + 1500 * r.wayBack.blocks });
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    back = `not back out (${errorWords(error)})`;
  }
  note(bot, { strip: way, back, at: { x: Math.round(bot.entity.position.x * 10) / 10, y: Math.round(bot.entity.position.y * 10) / 10, z: Math.round(bot.entity.position.z * 10) / 10 } });
  const sealed = r.sealed && r.sealed.lava > 0 ? `, ${r.sealed.lava} lava sealed` : "";
  return `strip-mined ${r.tunnel.length} blocks ${way} into the netherrack ${STRIP_DOWN} under the feet for nether_gold_ore in ${Math.round(r.seconds)} s (${got} gold_nugget${sealed}; ${r.stoppedBecause}), ${back}`;
}

/**
 * 16a: the other rock in words: what the bot stands on when it is not netherrack, else the rock under the netherrack here. 16j
 * (the knob thin on): walkWhyOf, the netherrack too thin for the strip among them.
 */
function otherRockWords(bot: Bot): string {
  const floor = bot.blockAt(bot.entity.position.floored().offset(0, -1, 0));
  if (netherGoldKnobs.thin === "on") return walkWhyOf(wayCellAt(bot), floor?.name ?? "air");
  return floor && !NETHERRACK_ROCK.has(floor.name) ? `${floor.name} under the bot, not netherrack` : "other rock under the netherrack here";
}

/**
 * 16a: on from other rock to the stand on netherrack (the existing walk: goTo, no bridge, no boat), then its way read again
 * where the bot stands (`way` first on a tie); the way, or null and why, in words.
 */
async function walkToRack(ctx: ActionContext, stand: Vec3Like, way: Compass): Promise<{ way: Compass | null; words: string }> {
  const { bot } = ctx;
  const p0 = bot.entity.position;
  const far = Math.round(Math.hypot(stand.x + 0.5 - p0.x, stand.y - p0.y, stand.z + 0.5 - p0.z));
  const under = otherRockWords(bot);
  const at = `(${stand.x}, ${stand.y}, ${stand.z})`;
  try {
    await goTo(ctx, stand, { range: 0, timeoutMs: 10_000 + 1_000 * far, bridges: false, boat: false });
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    note(bot, { walk: stand, error: errorWords(error) });
    return { way: null, words: `${under}: the walk on to the netherrack at ${at} failed (${errorWords(error)})` };
  }
  const now = stripWayOf(wayCellAt(bot), way, true);
  note(bot, { walk: stand, way: now, at: { x: Math.round(bot.entity.position.x * 10) / 10, y: Math.round(bot.entity.position.y * 10) / 10, z: Math.round(bot.entity.position.z * 10) / 10 } });
  if (!now) return { way: null, words: `${under}: walked ${far} blocks on to the netherrack at ${at}, but no way into it there` };
  return { way: now, words: `${under}: walked ${far} blocks on to the netherrack at ${at}` };
}

/** The tick's look (Reflexes.tick, among the chores): the gold piece to see to now, or null. */
export function netherGoldWanted(bot: Bot, host: { busy: boolean; fighting: boolean; hand: { locked: boolean } }, now = Date.now()): NetherGoldCall | null {
  if (netherGoldKnobs.piece === "off" || !bot.entity || !bot.inventory || bot.health <= 0) return null;
  const dimension = normalizeDimension(bot.game?.dimension);
  if (dimension !== "the_nether") return null;
  // 20d (helmetAhead.ts): the golden helmet worn is looked at too, by the owner's formula: replaced in time, not when it breaks.
  const done = goldDone(bot);
  if (done && (helmetAheadKnobs.ahead === "off" || goldRuleNow() !== "helmet")) return null;
  const book = bookOf(bot);
  if (now < book.lookAt) return null;
  book.lookAt = now + LOOK_MS;
  const renew = done ? helmetAheadNow(bot, now) : null;
  if (done && !renew?.due) return null;
  const pf = bot.pathfinder as unknown as { isBuilding?: () => boolean; isMining?: () => boolean } | undefined;
  const calls = host.busy ? callsInFlight(bot) : [];
  const gate = goldWatchGate({
    mode: netherGoldKnobs.piece,
    dimension,
    goldWorn: false,
    fighting: host.fighting,
    handLocked: host.hand.locked,
    steady: !!bot.entity.onGround && !eyesInWater(bot) && !(bot as unknown as { vehicle?: unknown }).vehicle && !bot.usingHeldItem && cagePhase(bot) === null,
    busy: host.busy,
    calls,
    free: !bot.targetDigBlock && !pf?.isBuilding?.() && !pf?.isMining?.() && !bot.getControlState?.("sneak"),
    ownGold: host.busy && OWN_GOLD.test(programCode(bot) ?? ""),
    now,
    againAt: book.againAt,
    cutQuietUntil: book.cutQuietUntil
  });
  if (!gate.go) return null;
  const view = goldViewOf(bot);
  const step = renew ? renewStep(view) : goldStep(view);
  if (!step) return null;
  // Short: only with gold ore in sight to mine, a pickaxe, and no piglin to see it. A piece to make: only with a table to hand
  // (a craft that cannot be made is no reason to cut the hunt again and again; the status's gold words tell the model).
  // 15b2: no ore in sight: a short strip mine into a wall beside the bot (stripGate), else nothing.
  let strip: Compass | undefined;
  let walkTo: Vec3Like | undefined;
  let farOre: Vec3Like | null = null;
  if (step.kind === "short") {
    if (!hasPickaxe(view.carried) || piglinNear(bot)) return null;
    // 20d2 (helmetAheadKnobs.far): a renewal walks to the floor's gold in sight within RENEW_ORE_REACH before it strips.
    if (!goldOreAt(bot, book.skip, now) && !(farOre = renew ? farLook(bot, book, now) : null)) {
      // 16a: the way only into netherrack (the knob on); other rock under the bot: on to a stand on netherrack in sight first.
      const rackOnly = netherGoldKnobs.netherrack === "on";
      const read = wayCellAt(bot);
      const facing = compassOfDir(facingDir(bot.entity.yaw));
      let way = stripWayOf(read, facing, rackOnly);
      const stripNow = (w: Compass | null): { go: boolean; why: string } => stripGate({ knob: netherGoldKnobs.strip, rule: goldRuleNow(), short: true, pickaxe: true, oreInSight: false, piglinSees: false, blocks: sealBlocksOf(view.carried), inBastionZone: inBastionZone(bot, bot.entity.position, "zone"), way: w, now, stripAgainAt: book.stripAgainAt });
      let s = stripNow(way);
      // 16j: also from a floor too thin for the strip (netherGoldKnobs.thin).
      if (!s.go && !way && rackOnly && stripNow(facing).go && now >= book.standLookAt && rackWanted(read, facing, netherGoldKnobs.thin === "on")) {
        book.standLookAt = now + STAND_LOOK_MS;
        const t0 = Date.now();
        const stands = rackStandsOf(bot).filter((p) => (book.skip.get(cellKey(p)) ?? 0) <= now);
        const found = stripStandOf(stands, (p) => wayCellOf(bot, p), bot.entity.position.floored());
        // 16j: the look in the trace (it runs in the tick, now on any place with no way into netherrack).
        note(bot, { standLook: { ms: Date.now() - t0, stands: stands.length, found: found ?? null } });
        if (found) {
          way = found.way;
          walkTo = found.stand;
          s = stripNow(way);
        }
      }
      if (!s.go || !way) return null;
      strip = way;
    }
  }
  if (step.kind !== "wear" && !tableAtHand(bot, view.carried)) return null;
  // A quiet chore: not with a hurt just now or a mob at hand (the reflexes cut it for those too).
  if (choreCut(safetyOf(bot))) return null;
  if (gate.cut) book.cutQuietUntil = now + CUT_AGAIN_MS;
  if (farOre && renew && step.kind === "short") {
    const p = bot.entity.position;
    const far = Math.round(Math.hypot(farOre.x + 0.5 - p.x, farOre.y + 0.5 - p.y, farOre.z + 0.5 - p.z));
    const why = `${helmetAheadWords(renew)}, ${step.worth} of ${GOLD_AIM} gold ingots' worth and no nether_gold_ore in sight within ${GOLD_ORE_REACH}: on to the nether_gold_ore in sight ${far} blocks away at (${farOre.x}, ${farOre.y}, ${farOre.z}) first`;
    return { step, why: `${why}${gate.cut ? `, cutting into the program's ${calls.join(", ")}` : ""}`, cut: gate.cut, farOre, limitMs: NETHER_GOLD_MS + STRIP_WALK_MS, renew };
  }
  if (strip && step.kind === "short") {
    const head = renew
      ? `${helmetAheadWords(renew)}, ${step.worth} of ${GOLD_AIM} gold ingots' worth and no nether_gold_ore in sight`
      : `no golden helmet worn in the Nether (piglins attack anyone wearing no gold), ${step.worth} of ${GOLD_AIM} gold ingots' worth and no nether_gold_ore in sight`;
    // 16a: from other rock, on to the netherrack in sight first.
    const why = walkTo
      ? `${head}; ${otherRockWords(bot)}: on to the netherrack at (${walkTo.x}, ${walkTo.y}, ${walkTo.z}) for a short strip mine ${strip} into it`
      : `${head}: a short strip mine ${strip} into the netherrack under the feet for it`;
    return { step, why: `${why}${gate.cut ? `, cutting into the program's ${calls.join(", ")}` : ""}`, cut: gate.cut, strip, ...(walkTo ? { walkTo } : {}), limitMs: NETHER_GOLD_STRIP_MS + (walkTo ? STRIP_WALK_MS : 0), ...(renew ? { renew } : {}) };
  }
  return { step, why: `${renew ? renewStepWords(renew, step) : goldStepWords(step)}${gate.cut ? `, cutting into the program's ${calls.join(", ")}` : ""}`, cut: gate.cut, ...(renew ? { renew } : {}) };
}

const compassOfDir = (d: { x: number; z: number }): Compass => (d.x > 0 ? "east" : d.x < 0 ? "west" : d.z > 0 ? "south" : "north");

/** 20d2: the far ore for a renewal (farOreAt), the knob on; a look that finds none waits FAR_LOOK_MS. */
function farLook(bot: Bot, book: Book, now: number): Vec3Like | null {
  if (helmetAheadKnobs.far === "off" || now < book.farLookAt) return null;
  const at = farOreAt(bot, book.skip, now);
  if (!at) book.farLookAt = now + FAR_LOOK_MS;
  return at;
}

/**
 * 20d2 (helmetAheadKnobs.far): on to the nether gold ore seen beyond GOLD_ORE_REACH (16a's walk: goTo, no bridge, no boat) into
 * the mining's reach of it; one not reached is left SKIP_MS. What it did, in words.
 */
async function walkToFarOre(ctx: ActionContext, ore: Vec3Like, book: Book): Promise<string> {
  const { bot } = ctx;
  const p0 = bot.entity.position;
  const far = Math.round(Math.hypot(ore.x + 0.5 - p0.x, ore.y + 0.5 - p0.y, ore.z + 0.5 - p0.z));
  const at = `(${ore.x}, ${ore.y}, ${ore.z})`;
  try {
    await goTo(ctx, ore, { range: 3, timeoutMs: 10_000 + 1_000 * far, bridges: false, boat: false });
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    book.skip.set(cellKey(ore), Date.now() + SKIP_MS);
    note(bot, { farOre: ore, far, error: errorWords(error) });
    return `the walk to the nether_gold_ore ${far} blocks away at ${at} failed (${errorWords(error)})`;
  }
  note(bot, { farOre: ore, far, at: { x: Math.round(bot.entity.position.x * 10) / 10, y: Math.round(bot.entity.position.y * 10) / 10, z: Math.round(bot.entity.position.z * 10) / 10 } });
  return `walked ${far} blocks on to the nether_gold_ore at ${at}`;
}

/** A failure's wait before the next try: 30 s, doubling to 4 min (earlyGear.ts gearAgainAfter's). */
function againAfter(failures: number): number {
  return failures <= 0 ? 0 : Math.min(240_000, 30_000 * 2 ** (failures - 1));
}

/** The watch's reaction: the ore mined first when short, then the piece put on or made; what it did, in words. */
export async function takeNetherGold(ctx: ActionContext, call: NetherGoldCall): Promise<string> {
  const { bot } = ctx;
  const book = bookOf(bot);
  // 20d2 (helmetAheadKnobs.tossRoom): where the gold work began, for the old helmet's throw out of a nook.
  const from: Vec3Like = { x: bot.entity.position.x, y: bot.entity.position.y, z: bot.entity.position.z };
  // 20d: the helmet's gold holds the next program to the reaction's end (helmetAheadKnobs.hold; Body.settled).
  if (helmetAheadKnobs.hold === "on") book.holdUntil = Date.now() + (call.limitMs ?? NETHER_GOLD_MS);
  // 20d: a new helmet in time is read again by its own step (helmetStep has nothing to do while one is worn).
  const stepNow = (): GoldStep | null => (call.renew ? renewStep(goldViewOf(bot)) : goldStep(goldViewOf(bot)));
  try {
    let step: GoldStep | null = call.step;
    const words: string[] = [];
    // 20d (helmetAheadKnobs.room): with the free slots down to the reserve, room made here in the open first.
    if (step.kind === "short" && helmetAheadKnobs.room === "on" && freeSlotsOf(bot) <= ROOM_RESERVE) words.push(await roomForGold(ctx));
    if (step.kind === "short" && call.strip) {
      // 15b2: no ore in sight: the short strip mine, then back out.
      book.stripAgainAt = Date.now() + STRIP_AGAIN_MS;
      // 16a: from other rock, on to the netherrack first (the strip from where the walk ends, if a way into it is there).
      let way: Compass | null = call.strip;
      if (call.walkTo) {
        const walked = await walkToRack(ctx, call.walkTo, call.strip);
        words.push(walked.words);
        way = walked.way;
        // A stand not reached, or with no way there: another one the next time.
        if (!way) book.skip.set(cellKey(call.walkTo), Date.now() + SKIP_MS);
        // 15b2's gate where the walk ended: nether gold ore in sight there is mined as it is, no strip (the first drill on
        // z15g-s9's basalt mound: an ore beside the stand, mined only after the 58 s strip).
        else if (goldOreAt(bot, book.skip)) {
          way = null;
          const m = await mineGoldOre(ctx, WATCH_MINE_MS, book.skip);
          note(bot, { watch: "mine", afterWalk: true, ...m });
          words.push(minedWords(m));
        }
      }
      if (way) words.push(await stripForGold(ctx, way));
      step = stepNow();
      if (!step || step.kind === "short") {
        book.againAt = Date.now() + 10_000;
        return `${words.join("; ")}${step ? `; ${step.worth} of ${goldLeastOf()} gold ingots' worth, no piece` : ""}`;
      }
    } else if (step.kind === "short") {
      // 20d2 (helmetAheadKnobs.far): a renewal's ore seen beyond GOLD_ORE_REACH walked to first.
      if (call.farOre) words.push(await walkToFarOre(ctx, call.farOre, book));
      const m = await mineGoldOre(ctx, WATCH_MINE_MS, book.skip);
      note(bot, { watch: "mine", ...(call.farOre ? { far: true } : {}), ...m });
      words.push(minedWords(m));
      step = stepNow();
      if (!step || step.kind === "short") {
        // No failure (the ore ran out, a piglin came): the next look decides again, not at once.
        book.againAt = Date.now() + 10_000;
        return `${words.join("; ")}${step ? `; ${step.worth} of ${goldLeastOf()} gold ingots' worth, no piece` : ""}`;
      }
    }
    const made = await makeGoldPiece(ctx, step, { over: !!call.renew, from });
    note(bot, { watch: step.kind, step, made, cut: call.cut, ...(call.renew ? { renew: call.renew } : {}) });
    words.push(made);
    book.failures = 0;
    book.againAt = 0;
    return words.join("; ");
  } catch (error) {
    note(bot, { watch: call.step.kind, error: errorWords(error), aborted: ctx.signal.aborted });
    if (ctx.signal.aborted) throw error;
    book.failures += 1;
    book.againAt = Date.now() + againAfter(book.failures);
    throw error;
  } finally {
    book.holdUntil = 0;
  }
}

/** 20d: the gold carried in nuggets' worth (nuggets, 9 an ingot). */
function goldWorthNow(bot: Bot): number {
  const c = carriedOf(bot);
  return (c.gold_nugget ?? 0) + NUGGETS_PER_INGOT * (c.gold_ingot ?? 0);
}

/**
 * 20d: the nuggets the inventory takes now: the room left in the nugget stacks carried, and a stack's in each free slot. With
 * the slots full the nuggets of an ore still go on the stacks carried (vanilla's pickup), the netherrack dug is left lying.
 */
export function nuggetRoomOf(bot: Bot): number {
  let room = 0;
  for (let i = bot.inventory.inventoryStart; i < bot.inventory.inventoryEnd; i++) {
    const item = bot.inventory.slots[i];
    if (!item) room += 64;
    else if (item.name === "gold_nugget") room += Math.max(0, 64 - item.count);
  }
  return room;
}

/**
 * 20d (helmetAheadKnobs.room): room made in the open before the helmet's gold work (makeRoom.ts: the model names what can go):
 * the strip's own ask comes in its 1-wide stair, where nothing can be thrown (z20g-s8 at 194.6, 200.6 and 202.6: "the inventory
 * is full", 0 blocks dug). What it did, in words.
 */
async function roomForGold(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  const free = freeSlotsOf(bot);
  const made = await makeRoom(ctx, { asking: "the golden helmet's gold (nether_gold_ore for 45 gold_nugget)", wanted: ["gold_nugget"], quiet: true });
  note(bot, { room: { free, freeAfter: made.freeAfter, thrown: made.thrown, skipped: made.skipped ?? null } });
  return made.thrown.length > 0 ? `room made first: threw out ${made.thrown.map((t) => `${t.count} ${t.item}`).join(", ")} (free slots ${free} to ${made.freeAfter})` : `no room made first (${free} free slots: ${made.skipped ?? "nothing thrown"})`;
}

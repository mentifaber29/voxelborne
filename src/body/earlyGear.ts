// Early gear from what is carried (round 7f). Four whole runs of 2026-11-22 died bare in caves between minute 10 and
// 15 (z1m-s6 at 15.5, z1n-s6 at 11.4, z1n-s5 at 10.9, z1o-s1 at 15.5 min): skeleton arrows and zombie blows on a bot
// with a stone sword and nothing worn. z1o-s1 carried 9 leather from 8.3 min to its death, z1n-s5 4 leather from
// 8.5 min; neither wore anything, and no run had a shield. The body put on nothing by itself (mc.wearArmor is the
// model's call; a shield carried went into the off hand only as a mob came near, reflexes.ts) and armed itself only
// with no weapon at all (armUp.ts) or with iron to spare (betterSword.ts).
//
// The rule: between programs, in a quiet moment (no program, no fight, the hand free, on the ground, out of water,
// nothing near by gearDanger's rule), as betterSword.ts's:
// - what is carried and not worn goes on: a piece for a slot with nothing worn, or one with more armour points than
//   the piece worn there (never over a golden piece: the Nether's gold is the model's, nor over what is no armour, an
//   elytra or a carved pumpkin); the head by the world (7v, below); a shield carried into
//   an empty off hand;
// - with no shield at all, the first one from 1 iron ingot and 6 planks of one kind (planks of a log first if need
//   be), into the off hand: with an iron (or better) pickaxe carried from the first ingot, without one from 4 (the
//   iron pickaxe's 3 left; docs/phases/7f.md says why). Later shields up to the owner's three stay the kit's
//   (netherKit.ts, betterSword.ts's kitNeeds);
// - leather pieces from the leather carried, for each slot with nothing worn and no piece of it carried: the tunic
//   (8), then the leggings (7), the cap (5), the boots (4), whatever the leather covers; each worn at once.
// - 7p, the water bucket (z1v-s8 died at 62 min of the fire after a touch of lava, a shield and an iron pickaxe
//   carried, 8 raw iron, nothing to put the fire out with): with an iron (or better) pickaxe and a shield, and no
//   bucket of any kind, the next 3 iron ingots are a bucket; an empty bucket carried and no water bucket, it is
//   filled at a water source within FILL_NEAR in the overworld (the next water: carried empty until one is near).
//   The burning reflexes pour it (lavaEscape.ts); the cast portal takes it as its water bucket, and as its lava's
//   bucket once the water is poured (12a, the owner's word: one bucket does the cast; betterSword.ts's kitNeeds keeps
//   the iron for that one). 10t: an empty bucket carried alone
//   is filled by bucketFill.ts (water in sight, between programs and cutting a program's walk); here only the bucket
//   made in the moment and an empty one beside a lava bucket.
// - 7p, kept kit (the owner's word, 2026-11-22: a spare pickaxe always carried, armour replaced before it breaks;
//   z1o-open-s7 on b06a5eb, the best run so far: its iron pickaxe broke at 37 min and it was without any pickaxe 70
//   of its 294 minutes, in gaps up to 21 min, each time making a single wooden or stone one; it died with its armour
//   at 5 to 23 %): a piece worn below ARMOUR_WORN of its uses is made again of its own material (iron, gold, diamond,
//   copper, leather) when that is carried, and put on (the worn one stays carried); two pickaxes of stone or better
//   with tools.ts's WORN_TOOL or more left are kept: one made when fewer, of iron with ingots beyond what the kit
//   still needs (betterSword.ts's kitNeeds), else of stone (tools.ts keeps a worn one back while one as quick is
//   not, and uses one up at a time: the other is the spare). What it cannot make is said in the status
//   (kitLine: what is worn, how much is left, what a new one needs).
// - 7p, iron armour (the coordinator's word after z1w-s4, which carried 18 to 21 raw iron bare for 15 minutes and was
//   shot dead in a cave): one iron budget for all the body makes of iron (ironBudget.ts: worn iron pieces made again,
//   the iron pickaxe, the shield, the chestplate and the boots, the bucket, the leggings, the helmet), the raw iron
//   for it smelted by the cook watcher (cook.ts), the things made here of the ingots in that order and each piece
//   put on. The moment's second tier (worn armour, the budget's things, the bucket, the spare pickaxe) only when the
//   first (7f's: what is carried put on, the first shield, leather) has nothing to do, so 7f's moments stay as they
//   were. A moment cut from outside (a program's start, danger) is no failure: the next goes on.
// - 7v, the head by the world (the owner's word, 2026-11-22: an iron helmet as part of the gear by default, worn; only
//   in the Nether the golden one): in the Nether (and in a nether portal: the way in, the arrival home) the golden
//   helmet carried goes on over any other; elsewhere (the overworld, the End) the best other helmet carried with the
//   golden one's points or more (iron, chainmail, turtle, copper, diamond, netherite) goes on over a golden one, which
//   stays carried for the Nether (headStep). The iron budget makes the iron helmet last, also with a golden one
//   carried (ironBudget.ts); headGear.ts puts the golden one on at the portal and swaps at once on a change of world.
// - 8a, doors (the owner's word: doors give air under water; z2b-s3 drowned at 18.6 min with no door, 3 planks, 5 logs
//   and a crafting table carried): with no door carried and the wood for one beyond the reserve (woodReserve.ts: 20
//   planks' worth stays; a door craft is 6 planks of one kind, of its logs if need be, and makes 3 doors), the doors
//   are made, last of the second tier. Short of that the air reflex makes one where it needs it (doorAir.ts), the
//   reserve or not.
// - 8r, the golden helmet in the Nether (the owner's word, 2026-11-23): worn out with no gold for a new one, or gone,
//   the status says how to get one of nether gold and when (netherGoldWords: only before the pearl hunt), and a new
//   one carried while the old is worn (it goes on when the old breaks: headStep); the model decides, the body makes
//   nothing more.
// - 11s, the first golden helmet (the owner's word, 2026-11-27: out of the Nether's gate, not to be made in the overworld
//   for it; the gold found goes along, the rest is the Nether's nuggets): with no golden helmet worn or carried and 5 gold
//   ingots' worth of ingots and nuggets carried, the nuggets are made into ingots (9 each) and the helmet is made, last but
//   the doors of the second tier; in the Nether it goes on at once (the head's rule), elsewhere it is carried for it
//   (goldHelmetPlan; the raw gold is the cook watcher's, cook.ts). In the Nether without one the status says the first job
//   is its gold (netherGoldWords).
// - 15a, a gold piece always worn in the Nether (the owner's word, 2026-11-30; netherGold.ts makes or puts one on at the
//   arrival and between programs): golden boots the body put on there for want of a helmet's gold (ownGoldFeet) give way to
//   better boots carried once a golden helmet is worn, or out of the Nether (wearPlan); the status's gold words drop 8r's "no
//   new one in the pearl hunt" and say nothing while another gold piece is worn (netherGoldWords). Knob netherGoldKnobs.piece.
// - 15b, the owner's word of 2026-12-01 (netherGold.ts helmetStep; knob netherGoldKnobs.helmet): the Nether's gold piece is the
//   golden helmet again; golden boots only with no pickaxe for the nuggets (the body's own, ownGoldFeet: they give way as
//   above). The status's gold words lose 15a's boots and speak of the helmet while golden boots are worn (NETHER_GOLD_*_15B).
// - 13o, the bow before the Nether (the owner's choice of 2026-11-28, "the bow when the string is
//   there"): in an End run, in the overworld before the Nether (no blaze rod nor eye of ender carried), 3 string carried and no
//   bow: the bow is made, and arrows of the feathers and flint carried (one flint kept while no flint and steel is: the
//   portal's light), last of the second tier. No looking for string, feathers or gravel: what the run brings. In the Nether the
//   bow shoots only ghasts (bowLock.ts, ghastBow.ts). room1 (bowKit.ts bowKitKnobs.anywhere, the owner's word of 2026-12-12: a bow
//   in the End run's base kit): the bow in every world of the End run, as soon as 3 string are carried and none is.
// - 19g, the base kit's crafting table (tableKit.ts, the owner's word of 2026-12-03: always one carried): with none carried, one
//   made of 4 planks carried (a log cut first with two logs' worth or more), first of the second tier and alone in its moment:
//   the tier's other things are planned on the next look, on what is carried then.
// - 19g3 (tableKit.ts quiet, the owner's word of 2026-12-04): before that make, a table a cut left near is fetched
//   instead, by 19g2's rules (within 16, none carried, 7x's danger rule clear; crafting.ts leftTableNear in the view, the way
//   and the dig in fetchLeftTableWhy); the planks only when the fetch brings none.
// - 19g4 (tableKit.ts hold, the owner's word of 2026-12-04): the moment makes no table and cuts no log for
//   one; with none carried it only fetches one a cut left near (19g3's rules), whatever wood is carried. The wood stays as it is
//   until a craft needs a table (crafting.ts makes it then of the 4 planks' worth kept).
// - 21c (lastShield.ts, the owner's word of 2026-12-06 after z21g: the last shield made again before it breaks, as long as all
//   it takes is there): one shield left (the off hand's or one carried) with less than lastShieldKnobs.mark of its uses left is
//   made again by the first shield's step (shieldPlan, the first tier), of the iron the budget's order leaves after what it puts
//   before a shield (ironBudget.ts ironOrder: 16i's sword with no usable sword, the iron pickaxe with none of iron or better; the
//   reserve's ingots do not hold it back); the new one goes into the off hand, the worn one is carried as the spare (5r puts it on
//   when the new one breaks). lastShieldKnobs.on off: the line's (a shield only when none is left).
// - 29d (lastShield.ts shieldIronKnobs, the owner's word of 2026-12-13 after z29d: with no shield left and iron still there, it may
//   be used; a pickaxe can be of stone or wood in a pinch): the iron pickaxe no longer holds the shield's ingot back with no
//   shield left after one broke in the off hand since the spawn (shieldBroken, shield.ts watchShieldBreak), nor for 21c's last
//   shield worn under the mark. 16i's sword keeps its place before it; the first shield of the early game (none broken yet)
//   keeps 7f's rule. Off: the line's.
// The crafts go through crafting.ts (a table near, the one carried set down and taken back, or one made); the
// inventory must have room for what they make. Something come near before a step stops it there, no failure; a
// failure waits as an arming does (30 s, doubling to 4 min); a death forgets the failures.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import type { ActionContext } from "./context";
import { craft, fetchLeftTableWhy, leftTableNear, releaseTable, tableKeep } from "./crafting";
import { eyesInWater } from "./breathing";
import { armourPoints } from "./endermen";
import { armouredNow, choreCut, gatherDanger } from "./gearDanger";
import { equip, equipUnlocked } from "./items";
import { freeSlots } from "./junk";
import { safetyOf } from "./tidy";
import { cagePhase } from "./cagePhase";
import { forgetShieldBreaks, readyShield, shieldBrokeSinceSpawn, shieldInOffHand } from "./shield";
import { useOn } from "./use";
import { kitNeeds } from "./betterSword";
import { WORN_TOOL, tierRank, usesLeftShare } from "./tools";
import { ironBudget, ironOrder, ironReserveOf, type IronUse } from "./ironBudget";
import { cookLoad } from "./cook";
import { waitFor } from "./context";
import { DOOR_PLANKS, TABLE_PLANKS, doorMaking } from "./doorPlan";
import { WOOD_RESERVE_MIN, woodReserve } from "./woodReserve";
import { noPickaxeWords, pickaxeNowPlan, pickaxeWords, type PickaxeNow } from "./pickaxePlan";
import { makePickaxe } from "./pickaxeFirst";
import { HELMET_INGOTS, NUGGETS_PER_INGOT, goldWorth, goldenHelmetHeld } from "./goldHelmet";
import { KIT_SHIELDS } from "./netherKit";
import { netherGoldKnobs, ownGoldFeet } from "./netherGold";
import { ceilingGoldKnobs } from "./ceilingGold";
import { bowKitKnobs } from "./bowKit";
import { endBowKnobs } from "./endBow";
import { isEndRun } from "./bowLock";
import { golemIronKept } from "./golemPhase";
import { mixedShield, shieldWoodKnobs } from "./shieldWood";
import { SHIELD_USES, lastShieldWorn, shieldIronKnobs, shieldUses } from "./lastShield";
import { TABLE_QUIET_WHEN, tableKitKnobs, tableKitStep, type LeftNear, type TableMake } from "./tableKit";

export type ArmourSlot = "head" | "torso" | "legs" | "feet";
export const ARMOUR_SLOTS: readonly ArmourSlot[] = ["head", "torso", "legs", "feet"];
const PIECE: Readonly<Record<ArmourSlot, string>> = { head: "helmet", torso: "chestplate", legs: "leggings", feet: "boots" };
const INDEX: Readonly<Record<ArmourSlot, number>> = { head: 0, torso: 1, legs: 2, feet: 3 };
/** Equal points: the better material first (toughness, durability). */
const TIERS = ["netherite", "diamond", "iron", "turtle", "chainmail", "copper", "golden", "leather"];

/** The leather pieces in the order they are made, what each costs, and its slot. */
export const LEATHER_ORDER: ReadonlyArray<{ item: string; slot: ArmourSlot; leather: number }> = [
  { item: "leather_chestplate", slot: "torso", leather: 8 },
  { item: "leather_leggings", slot: "legs", leather: 7 },
  { item: "leather_helmet", slot: "head", leather: 5 },
  { item: "leather_boots", slot: "feet", leather: 4 }
];
/** A shield: 6 planks of one kind and an iron ingot. */
export const SHIELD_PLANKS = 6;
/** Without an iron pickaxe, the first shield takes its ingot from this many (the pickaxe's 3 left). */
export const SHIELD_IRON_WITHOUT_PICKAXE = 4;
/** An iron (or better) pickaxe, for the iron order. */
const GOOD_PICKAXE = /^(iron|diamond|netherite)_pickaxe$/;

export interface GearView {
  worn: Record<ArmourSlot, string | null>;
  offHand: string | null;
  /** Item counts of the 36 slots: what is carried and not worn. */
  carried: Record<string, number>;
  /** A crafting table within a short walk. */
  tableNear: boolean;
  /** Free slots of the 36. */
  free: number;
  /** 7p: a water source to fill an empty bucket at (within FILL_NEAR, the overworld), looked for only when one would be filled. */
  waterNear?: Vec3Like | null;
  /** 7p: the share of its uses each worn armour piece has left (0 to 1), by slot. */
  wornLeft?: Partial<Record<ArmourSlot, number>>;
  /** 7p: the pickaxes carried (not worn), each with the share of its uses left. */
  pickaxes?: Array<{ name: string; left: number }>;
  /** 7p: raw iron in the body's own furnace load (cook.ts), not yet taken out: the budget counts it as carried. */
  smelting?: number;
  /** 7v: the world the bot is in ("overworld", "the_nether", "the_end"); none read as outside the Nether. */
  dimension?: string;
  /** 7v: standing in a nether portal (the golden helmet's rule holds there too: the way in, the arrival home). */
  inPortal?: boolean;
  /** 13o: an End run (bowLock.ts isEndRun): the bow before the Nether. */
  endRun?: boolean;
  /** 15a: the golden boots worn are the body's own, put on in the Nether for want of a helmet's gold (netherGold.ts ownGoldFeet). */
  goldFeetOwn?: boolean;
  /** 19g3 (tableKit.ts quiet): a table a cut left that the quiet moment fetches before it makes the kit's table (crafting.ts leftTableNear). */
  leftTable?: LeftNear | null;
  /** 21c (lastShield.ts): each shield's share of its uses left, the off hand's first, then those carried; none given reads as none worn. */
  shieldsLeft?: number[];
  /** 29d (lastShield.ts shieldIronKnobs): a shield broke in the off hand since the spawn (shield.ts watchShieldBreak); none given reads as none. */
  shieldBroken?: boolean;
  /** endbow1 (endBow.ts): the End kit's step at the end portal (endKit.ts endKitAtPortal): nothing is lit any more, no flint kept from the arrows. */
  atEndPortal?: boolean;
}

/** Whether an item is an armour piece for the slot. */
export function pieceFor(name: string, slot: ArmourSlot): boolean {
  return name.endsWith(`_${PIECE[slot]}`) || (slot === "head" && name === "turtle_helmet");
}

/** The armour points of a piece in its slot (vanilla's; endermen.ts's table, copper with it). */
export function pointsOf(name: string, slot: ArmourSlot): number {
  const worn: Array<string | null> = [null, null, null, null];
  worn[INDEX[slot]] = name;
  return armourPoints(worn);
}

const tierOf = (name: string): number => {
  const i = TIERS.findIndex((t) => name.startsWith(`${t}_`));
  return i < 0 ? TIERS.length : i;
};

/**
 * The best piece carried (not worn) for the slot, or null: the most points, the better material on a tie (iron before
 * gold). 7v: the golden helmet's place on the head is the world's rule (headStep), no longer a bonus here.
 */
export function bestCarried(carried: Record<string, number>, slot: ArmourSlot): string | null {
  const pieces = Object.keys(carried).filter((n) => (carried[n] ?? 0) > 0 && pieceFor(n, slot) && pointsOf(n, slot) > 0);
  if (pieces.length === 0) return null;
  return pieces.sort((a, b) => pointsOf(b, slot) - pointsOf(a, slot) || tierOf(a) - tierOf(b))[0];
}

/** 7v: the golden helmet is the head's in the Nether and in a nether portal (the way in, the arrival home). */
export function goldHead(view: { dimension?: string; inPortal?: boolean }): boolean {
  return normalizeDimension(view.dimension) === "the_nether" || view.inPortal === true;
}

/**
 * 7v: the helmet to put on now (pure), or null. Never over what is no helmet (a carved pumpkin). By the golden rule
 * (goldHead) the golden helmet carried over any other worn; else, outside it, the best other helmet carried with the
 * golden one's points or more over a golden one worn (it stays carried for the Nether); else, as 7f, the best carried
 * over an empty head or one with fewer points.
 */
export function headStep(view: Pick<GearView, "worn" | "carried" | "dimension" | "inPortal">): WearStep | null {
  const worn = view.worn.head;
  if (worn && !pieceFor(worn, "head")) return null;
  const gold = goldHead(view);
  if (gold && worn === "golden_helmet") return null;
  if (gold && (view.carried.golden_helmet ?? 0) > 0) return { slot: "head", item: "golden_helmet", over: worn };
  const best = bestCarried(view.carried, "head");
  if (!best) return null;
  if (worn === "golden_helmet") return best !== "golden_helmet" && pointsOf(best, "head") >= pointsOf(worn, "head") ? { slot: "head", item: best, over: worn } : null;
  if (worn && pointsOf(best, "head") <= pointsOf(worn, "head")) return null;
  return { slot: "head", item: best, over: worn };
}

export interface WearStep {
  slot: ArmourSlot | "off-hand";
  item: string;
  /** What is worn there now, or null. */
  over: string | null;
}

/**
 * What carried and not worn goes on (pure): for each slot with nothing worn, the best piece carried; over a piece
 * worn, one with more points (never over a golden piece, nor over what is no armour piece for the slot: an elytra, a
 * carved pumpkin); the head by the world (7v, headStep); a shield carried into an empty off hand.
 */
export function wearPlan(view: GearView): WearStep[] {
  const steps: WearStep[] = [];
  for (const slot of ARMOUR_SLOTS) {
    if (slot === "head") {
      const head = headStep(view);
      if (head) steps.push(head);
      continue;
    }
    const worn = view.worn[slot];
    if (worn && (!pieceFor(worn, slot) || (worn.startsWith("golden_") && !ownBootsOff(view, slot)))) continue;
    const best = bestCarried(view.carried, slot);
    if (!best) continue;
    if (worn && pointsOf(best, slot) <= pointsOf(worn, slot)) continue;
    steps.push({ slot, item: best, over: worn });
  }
  if (!view.offHand && (view.carried.shield ?? 0) > 0) steps.push({ slot: "off-hand", item: "shield", over: null });
  return steps;
}

/**
 * 15a: the body's own golden boots (netherGold.ts) give way to better boots carried once they are not the Nether's one gold
 * piece: a golden helmet worn, or out of the Nether and its portal. Golden boots the model put on stay (7f's rule).
 */
function ownBootsOff(view: GearView, slot: ArmourSlot): boolean {
  if (netherGoldKnobs.piece === "off" || slot !== "feet" || view.worn.feet !== "golden_boots" || !view.goldFeetOwn) return false;
  return view.worn.head === "golden_helmet" || !goldHead(view);
}

/** Planks carried by kind ("oak" -> 10) and logs or stems by kind (not stripped: the ones a planks recipe surely takes). */
function woodOf(carried: Record<string, number>): { planks: Map<string, number>; logs: Map<string, { name: string; count: number }> } {
  const planks = new Map<string, number>();
  const logs = new Map<string, { name: string; count: number }>();
  for (const [name, count] of Object.entries(carried)) {
    if (count <= 0) continue;
    const p = /^([a-z_]+)_planks$/.exec(name);
    if (p) planks.set(p[1], (planks.get(p[1]) ?? 0) + count);
    const l = /^([a-z_]+)_(log|stem)$/.exec(name);
    if (l && !name.startsWith("stripped_")) logs.set(l[1], { name, count: (logs.get(l[1])?.count ?? 0) + count });
  }
  return { planks, logs };
}

/** Whether a crafting table is to hand for the crafts: one near, one carried, or the wood for one left (4 planks of a kind or a log). */
function tableFor(view: GearView, planks: Map<string, number>, logs: Map<string, { count: number }>): "near" | "carried" | "made" | null {
  if (view.tableNear) return "near";
  if ((view.carried.crafting_table ?? 0) > 0) return "carried";
  if ([...planks.values()].some((n) => n >= 4) || [...logs.values()].some((l) => l.count >= 1)) return "made";
  return null;
}

export interface ShieldMake {
  /** The kind of planks it is made of ("oak"); 18j: "mixed" for planks of mixed kinds (`mixed` says which). */
  kind: string;
  /** 18j (shieldWood.ts shieldWoodKnobs.mixed): the planks by kind of a mixed shield. */
  mixed?: Array<[string, number]>;
  /** Planks to make first from a log of that kind, and how many (4 a log). */
  planksFrom?: { log: string; planks: string; count: number };
  iron: number;
  /** 21c (lastShield.ts): the last shield's replacement, made before it breaks: its share of its uses left; the new one goes into the off hand. */
  renew?: { left: number };
}

/**
 * 21c: the ingots the iron budget's order wants before a shield (pure): 16i's iron sword with no usable sword, the iron pickaxe
 * with none of iron or better (ironBudget.ts ironOrder, a shield counted as none), and what they are, in words.
 * 29d (lastShield.ts shieldIronKnobs): `pickaxe` false leaves the iron pickaxe out (the shield's ingot before it; 16i's sword stays).
 */
export function ironBeforeShield(all: Readonly<Record<string, number>>, pickaxe = true): { ingots: number; words: string } {
  const order = ironOrder({ ...all, shield: 0 });
  const at = order.findIndex((u) => u.item === "shield");
  const before = (at < 0 ? [] : order.slice(0, at)).filter((u) => pickaxe || u.item !== "iron_pickaxe");
  return { ingots: before.reduce((n, u) => n + u.cost, 0), words: before.map((u) => `the ${u.item} (${u.cost})`).join(" and ") };
}

/**
 * The first shield to make now, or null with the reason (pure): no shield carried or worn, the iron by the order
 * (with an iron or better pickaxe from 1 ingot, without one from 4), 6 planks of one kind (of its logs if need be),
 * a table to hand and room for what is made.
 * 21c (lastShield.ts): also the last shield's replacement, one shield left and worn under the mark (lastShieldWorn on the view's
 * shieldsLeft), of the ingot after those the budget's order puts before a shield (ironBeforeShield); the same wood, table and room.
 * 29d (lastShield.ts shieldIronKnobs.first): the iron pickaxe holds no ingot back from the last shield's replacement, nor with no
 * shield left after one broke in the off hand since the spawn (the view's shieldBroken: 7f's "kept for the iron pickaxe (3)" stays
 * for the first shield of the early game); 16i's sword keeps its place before the shield in both.
 */
export function shieldPlan(view: GearView): { plan: ShieldMake | null; why: string } {
  const shields = (view.carried.shield ?? 0) + (view.offHand === "shield" ? 1 : 0);
  const last = shields === 1 ? lastShieldWorn(view.shieldsLeft) : null;
  if (shields > 0 && last === null) return { plan: null, why: "a shield carried" };
  const lastSaid = last === null ? "" : `the last shield ${pct(last)} left (${shieldUses(last)} of ${SHIELD_USES} uses), `;
  const iron = view.carried.iron_ingot ?? 0;
  const ingots = `${iron} iron ingot${iron === 1 ? "" : "s"}`;
  if (iron < 1) return { plan: null, why: `${lastSaid}no iron ingot` };
  const pickaxe = Object.keys(view.carried).some((n) => GOOD_PICKAXE.test(n) && (view.carried[n] ?? 0) > 0);
  // 29d: none left after a shield broke in the off hand, where 7f's rule kept the ingot for the iron pickaxe: the shield's ingot first.
  const gone = shieldIronKnobs.first && last === null && view.shieldBroken === true && !pickaxe && iron < SHIELD_IRON_WITHOUT_PICKAXE;
  const kept = last !== null ? ironBeforeShield(allOf(view), !shieldIronKnobs.first) : gone ? ironBeforeShield(allOf(view), false) : null;
  if (kept && iron < 1 + kept.ingots) return { plan: null, why: `${lastSaid}${ingots} kept for ${kept.words}` };
  if (!kept && !pickaxe && iron < SHIELD_IRON_WITHOUT_PICKAXE) return { plan: null, why: `${ingots} kept for the iron pickaxe (3)` };
  const keptSaid = kept && kept.ingots > 0 ? `${kept.ingots} kept for ${kept.words}` : "";
  const ironSaid = gone
    ? `${ingots} carried (the shield gone: a new one before the iron pickaxe${keptSaid ? `; ${keptSaid}` : ""})`
    : kept
      ? `${lastSaid}${ingots} carried${keptSaid ? ` (${keptSaid})` : ""}`
      : pickaxe
        ? `${ingots} and an iron pickaxe carried`
        : `${iron} iron ingots carried (3 left for the iron pickaxe)`;
  const renew = last === null ? {} : { renew: { left: last } };
  const { planks, logs } = woodOf(view.carried);
  // A kind whose planks cover it, the most first; else one whose logs make up the rest.
  const kinds = [...new Set([...planks.keys(), ...logs.keys()])].map((kind) => ({ kind, planks: planks.get(kind) ?? 0, logs: logs.get(kind) }));
  kinds.sort((a, b) => b.planks - a.planks);
  const pick = kinds.find((k) => k.planks >= SHIELD_PLANKS) ?? kinds.find((k) => k.planks + 4 * (k.logs?.count ?? 0) >= SHIELD_PLANKS);
  // 18j (shieldWood.ts shieldWoodKnobs.mixed, the owner's word: vanilla's shield takes mixed planks; the craft lays them since 14d):
  // with no 6 of one kind, 6 planks of any kinds.
  const mixed = !pick && shieldWoodKnobs.mixed ? mixedShield(planks) : null;
  if (mixed) {
    const table = tableFor(view, mixed.left, logs);
    if (!table) return { plan: null, why: "no crafting table near, none carried, and no wood beyond the shield's for one" };
    // Room: the kinds spent whole free their slots, the ingot's when it was the last; the shield one, a table made one.
    const emptied = [...mixed.spent].filter(([k, n]) => (planks.get(k) ?? 0) === n).length;
    if (view.free - (table === "made" ? 1 : 0) + emptied + (iron === 1 ? 1 : 0) - 1 < 0) return { plan: null, why: `no room (${view.free} free slots)` };
    return { plan: { kind: "mixed", mixed: [...mixed.spent], iron, ...renew }, why: `${ironSaid}, 6 planks of mixed kinds` };
  }
  if (!pick) return { plan: null, why: shieldWoodKnobs.mixed ? "no 6 planks (nor 6 of one kind with its logs)" : "no 6 planks of one kind (nor its logs)" };
  const crafts = pick.planks >= SHIELD_PLANKS ? 0 : Math.ceil((SHIELD_PLANKS - pick.planks) / 4);
  // What is left for a table once the shield's planks are made and spent.
  const after = new Map(planks);
  after.set(pick.kind, pick.planks + 4 * crafts - SHIELD_PLANKS);
  const logsAfter = new Map([...logs].map(([k, l]) => [k, { count: k === pick.kind ? l.count - crafts : l.count }]));
  const table = tableFor(view, after, logsAfter);
  if (!table) return { plan: null, why: "no crafting table near, none carried, and no wood beyond the shield's for one" };
  // Room: the planks made (a new stack when none of the kind was carried, the log's slot freed when its last is used),
  // then the shield (the 6 planks' slot freed when they were all, the ingot's when it was the last); a table made
  // stays carried after.
  const afterPlanks = view.free - (table === "made" ? 1 : 0) + (crafts > 0 ? (pick.logs && pick.logs.count === crafts ? 1 : 0) - (pick.planks === 0 ? 1 : 0) : 0);
  const afterShield = afterPlanks + (pick.planks + 4 * crafts === SHIELD_PLANKS ? 1 : 0) + (iron === 1 ? 1 : 0) - 1;
  if (afterPlanks < 0 || afterShield < 0) return { plan: null, why: `no room (${view.free} free slots)` };
  const planksFrom = crafts > 0 && pick.logs ? { log: pick.logs.name, planks: `${pick.kind}_planks`, count: 4 * crafts } : undefined;
  return { plan: { kind: pick.kind, iron, ...(planksFrom ? { planksFrom } : {}), ...renew }, why: ironSaid };
}

export interface LeatherMake {
  item: string;
  slot: ArmourSlot;
  leather: number;
}

/**
 * The leather pieces to make now, in LEATHER_ORDER, or none with the reason (pure): each for a slot with nothing
 * worn and no piece of it carried, while the leather covers it; a table to hand, a free slot for each (worn at once,
 * it gives the slot back; the leather's own slot frees when the last of it goes).
 */
export function leatherPlan(view: GearView): { pieces: LeatherMake[]; why: string } {
  let leather = view.carried.leather ?? 0;
  if (leather < 4) return { pieces: [], why: leather === 0 ? "no leather" : `${leather} leather` };
  const pieces: LeatherMake[] = [];
  for (const p of LEATHER_ORDER) {
    if (view.worn[p.slot] || bestCarried(view.carried, p.slot)) continue;
    if (leather < p.leather) continue;
    pieces.push({ ...p });
    leather -= p.leather;
  }
  if (pieces.length === 0) return { pieces: [], why: "every slot the leather covers worn or its piece carried" };
  const { planks, logs } = woodOf(view.carried);
  const table = tableFor(view, planks, logs);
  if (!table) return { pieces: [], why: "no crafting table near, none carried, and no wood for one" };
  const free = view.free - (table === "made" ? 1 : 0);
  if (free < 1 && !(pieces.length === 1 && (view.carried.leather ?? 0) === pieces[0].leather)) return { pieces: [], why: `no room (${view.free} free slots)` };
  return { pieces, why: `${view.carried.leather} leather carried` };
}

/** 7p: a bucket's iron, and how near water is to fill it at (a short walk between programs). */
export const BUCKET_IRON = 3;
export const FILL_NEAR = 8;

export interface BucketMake {
  /** A bucket made of 3 iron ingots now. */
  make: boolean;
  /** The water source to fill the empty bucket at now, or null. */
  fill: Vec3Like | null;
}

/**
 * 7p: the water bucket (pure): with no water bucket carried, an empty one filled at water near; with no bucket of any
 * kind, one made of 3 iron ingots once an iron (or better) pickaxe and a shield are there (carried, worn, or the
 * shield made in the same moment of its own ingot: `shieldIron`), a table to hand and room for it. Null with the
 * reason when there is nothing to do.
 */
export function bucketPlan(view: GearView, shieldIron = 0, ironSpent = 0): { plan: BucketMake | null; why: string } {
  const c = view.carried;
  if ((c.water_bucket ?? 0) > 0) return { plan: null, why: "a water bucket carried" };
  const water = view.waterNear ?? null;
  if ((c.bucket ?? 0) > 0) return water ? { plan: { make: false, fill: water }, why: `an empty bucket carried, water ${cellWords(water)} near` } : { plan: null, why: "an empty bucket carried, no water near" };
  if ((c.lava_bucket ?? 0) > 0) return { plan: null, why: "a lava bucket carried" };
  if (!Object.keys(c).some((n) => GOOD_PICKAXE.test(n) && (c[n] ?? 0) > 0)) return { plan: null, why: "no iron pickaxe yet (its 3 ingots first)" };
  if (view.offHand !== "shield" && (c.shield ?? 0) === 0 && shieldIron === 0) return { plan: null, why: "no shield yet (its ingot first)" };
  const iron = (c.iron_ingot ?? 0) - shieldIron - ironSpent;
  if (iron < BUCKET_IRON) return { plan: null, why: `${Math.max(0, iron)} iron ingot${iron === 1 ? "" : "s"} for a bucket (3)` };
  const { planks, logs } = woodOf(c);
  // The shield's craft in the same moment leaves its table carried when it made one.
  if (shieldIron === 0 && !tableFor(view, planks, logs)) return { plan: null, why: "no crafting table near, none carried, and no wood for one" };
  // Room: the bucket's slot (the ingots' freed when the last of them goes into it).
  if (view.free - (shieldIron > 0 ? 1 : 0) < 1 && iron > BUCKET_IRON) return { plan: null, why: `no room (${view.free} free slots)` };
  return { plan: { make: true, fill: water }, why: `an iron pickaxe and a shield, ${iron} iron ingots${water ? `, water ${cellWords(water)} near` : ""}` };
}

const cellWords = (p: Vec3Like): string => `at ${p.x},${p.y},${p.z}`;

/** 9f: the Nether or the End (none given reads as the overworld). */
const beyondOverworld = (dimension: unknown): boolean => dimension !== undefined && /^(the_nether|the_end)$/.test(normalizeDimension(dimension));

// ---- 7p: kept kit: armour made again before it breaks, a spare pickaxe ----

/** A worn piece with less than this of its uses left is made again (the owner: about 15 to 20 %). */
export const ARMOUR_WORN = 0.2;
/** Pickaxes of stone or better, not worn, kept carried. */
export const PICKAXES_KEPT = 2;
/** What each material's pieces are made of (chainmail, turtle and netherite pieces are not made at a table). */
export const ARMOUR_MATERIAL: Readonly<Record<string, string>> = { iron: "iron_ingot", golden: "gold_ingot", diamond: "diamond", copper: "copper_ingot", leather: "leather" };
/** A piece's cost in its material, by slot. */
export const ARMOUR_COST: Readonly<Record<ArmourSlot, number>> = { head: 5, torso: 8, legs: 7, feet: 4 };
/** The raw ore a material is smelted from, for the words. */
const RAW_OF: Readonly<Record<string, string>> = { iron_ingot: "raw_iron", gold_ingot: "raw_gold", copper_ingot: "raw_copper" };
const STONE = ["cobblestone", "cobbled_deepslate", "blackstone"];
/** A furnace's stone, kept by a spare pickaxe's craft. */
const FURNACE_STONE = 8;
/**
 * 20f (docs/phases/20f.md, z20d-s5: the spare refused in 23 results from 370 to 386 min for "no 11 cobblestone (3 and a
 * furnace's 8 kept)" with a furnace carried and 5 to 10 blackstone; the pickaxe broke at 391.6 and the wood was gone by the
 * next): with a furnace carried the cook places that one (cook.ts stationPlan), so the spare keeps no furnace's stone beside
 * it: any 3 make it. SPARE_FURNACE=off: the line.
 */
export const sparePickaxeKnobs = {
  furnace: (process.env.SPARE_FURNACE ?? "on").trim().toLowerCase() !== "off",
  /**
   * 20f2 (docs/phases/20f2.md), the owner's word of 2026-12-04 on 20f's fourth question ("for safety, yes": the body
   * makes room for a craft or the spare pickaxe, so that a full inventory does not block the spare for 100 minutes again; z20d-s5
   * refused it "no room" from 266 to 375 min): the spare is not refused for room; its crafts make room for their results
   * (crafting.ts craftAt: the room request first, the body's own throw after its word). SPARE_ROOM=off: the line's "no room".
   */
  room: (process.env.SPARE_ROOM ?? "on").trim().toLowerCase() !== "off"
};

export interface RenewMake {
  slot: ArmourSlot;
  item: string;
  material: string;
  cost: number;
  /** The worn piece's share of its uses left. */
  left: number;
}

export interface RenewShort {
  slot: ArmourSlot;
  item: string;
  left: number;
  /** The material, or null when no table makes the piece (chainmail, turtle, netherite). */
  material: string | null;
  need: number;
  have: number;
}

const materialOf = (item: string): string | null => ARMOUR_MATERIAL[item.split("_")[0]] ?? null;
const pct = (left: number): string => `${Math.round(left * 100)} %`;

/**
 * 7p: the worn pieces to make again now (pure): for each slot whose piece has less than ARMOUR_WORN of its uses left,
 * a new piece of its own kind when its material covers it (after `spent`: what the moment's earlier steps take), a
 * table to hand and a free slot for it; the rest short, with what they need. The golden helmet as any piece (the
 * Nether's head is golden).
 */
export function renewPlan(view: GearView, spent: Readonly<Record<string, number>> = {}): { pieces: RenewMake[]; short: RenewShort[] } {
  const pieces: RenewMake[] = [];
  const short: RenewShort[] = [];
  const left = { ...view.carried };
  for (const [k, n] of Object.entries(spent)) left[k] = (left[k] ?? 0) - n;
  const { planks, logs } = woodOf(view.carried);
  const table = tableFor(view, planks, logs) !== null || Object.values(spent).some((n) => n > 0);
  let free = view.free;
  for (const slot of ARMOUR_SLOTS) {
    const item = view.worn[slot];
    const share = view.wornLeft?.[slot];
    if (!item || share === undefined || share >= ARMOUR_WORN || !pieceFor(item, slot)) continue;
    const material = materialOf(item);
    const cost = ARMOUR_COST[slot];
    const have = material ? Math.max(0, left[material] ?? 0) : 0;
    if (!material || have < cost || !table) {
      short.push({ slot, item, left: share, material, need: material ? cost : 0, have });
      continue;
    }
    // The new piece takes a slot until it is put on, the worn one takes it then; the material's frees when it is all used.
    if (free < 1 && have > cost) {
      short.push({ slot, item, left: share, material, need: cost, have });
      continue;
    }
    pieces.push({ slot, item, material, cost, left: share });
    left[material] = have - cost;
    if (have > cost) free -= 1;
  }
  return { pieces, short };
}

export interface PickaxeMake {
  item: "iron_pickaxe" | "stone_pickaxe" | "wooden_pickaxe";
  /** Sticks to make first (4 of 2 planks), and planks of a log before them. */
  sticks: boolean;
  planksFrom?: { log: string; planks: string };
  /** 9f: a wooden one's whole making (pickaxePlan.ts: the sticks, the logs cut, the table), made by pickaxeFirst.ts. */
  wood?: PickaxeNow;
}

/**
 * 7p: the spare pickaxe to make now (pure): fewer than PICKAXES_KEPT of stone or better with WORN_TOOL or more left;
 * of iron with 3 ingots beyond what the moment's earlier steps take (`ironSpent`) and what the kit still needs
 * (kitNeeds of `all`, the whole inventory with what is worn), else of 3 cobblestone (cobbled deepslate, blackstone);
 * 2 sticks (of planks or a log), a table to hand and a free slot. Null with the reason when there is nothing to do.
 * 9f: with neither, of wood (pickaxePlan.ts: 3 planks of one kind, crimson and warped first) while fewer than
 * PICKAXES_KEPT pickaxes of any kind are carried: with none at all of any wood, with one only of wood beyond the
 * reserve's WOOD_RESERVE_MIN (woodReserve.ts).
 */
export function sparePickaxePlan(view: GearView, all: Readonly<Record<string, number>>, ironSpent = 0, ironPickaxeNow = false): { plan: PickaxeMake | null; why: string } {
  const picks = view.pickaxes ?? [];
  const good = picks.filter((p) => tierRank(p.name) >= 1 && p.left >= WORN_TOOL);
  if (good.length >= PICKAXES_KEPT) return { plan: null, why: `${good.length} pickaxes` };
  const c = view.carried;
  // 14s (ironBudget.ts IRON_RESERVE): the reserve's ingots held back from a spare while a pickaxe has its uses; with none
  // that has (none carried, or worn ones only) they make it: iron before stone and wood, 9f's order (z14c-s3 made about 13
  // wooden ones in the Nether). 16b: all 10 held, the sword's 2 with the pickaxes' 8 (z15b-s2 at 126.4 made a spare iron
  // pickaxe of the 3 of its 11 beyond the line's 8).
  const held = picks.some((p) => p.left >= WORN_TOOL) ? ironReserveOf() : 0;
  const spareIron = (c.iron_ingot ?? 0) - ironSpent - kitNeeds(all as Record<string, number>).iron - held;
  const stone = STONE.reduce((n, m) => n + (c[m] ?? 0), 0);
  // A spare keeps a furnace's 8 stone carried (the cook watcher's furnace, cook.ts); with no pickaxe at all, any 3. 20f: with
  // a furnace carried, any 3 (sparePickaxeKnobs.furnace).
  const furnaceKept = good.length > 0 && !(sparePickaxeKnobs.furnace && (c.furnace ?? 0) > 0);
  const needStone = 3 + (furnaceKept ? FURNACE_STONE : 0);
  const item = spareIron >= 3 ? "iron_pickaxe" : STONE.some((m) => (c[m] ?? 0) >= 3) && stone >= needStone ? "stone_pickaxe" : null;
  const now = good.length === 0 ? "no pickaxe to use" : `one pickaxe (${good[0].name}, ${pct(good[0].left)})`;
  if (!item) {
    const why = `${now}, no spare: ${stone < needStone ? `no ${needStone} cobblestone${needStone > 3 ? " (3 and a furnace's 8 kept)" : ""}` : "no 3 cobblestone of one kind"} (nor 3 iron ingots beyond the kit's)`;
    // 9f: no pickaxe of any kind left to use (none, or worn ones only) outside the overworld, where the first ones are
    // not the model's to make and the Nether has wood: one of wood (pickaxePlan.ts), the reserve's wood too.
    if (picks.some((p) => p.left >= WORN_TOOL) || !beyondOverworld(view.dimension)) return { plan: null, why };
    // 14s: the budget's iron pickaxe made in this moment (of the reserve's ingots) is the one to use: no wooden one beside it.
    if (ironPickaxeNow && ironReserveOf() > 0) return { plan: null, why: `${why}; an iron_pickaxe made of the ingots now` };
    const wood = pickaxeNowPlan(c, { tableNear: view.tableNear, wood: "only" });
    if (!wood.plan) return { plan: null, why: `${why}, nor of wood: ${wood.why}` };
    if (!sparePickaxeKnobs.room && view.free < 1 + (wood.plan.sticks && (c.stick ?? 0) === 0 ? 1 : 0) + (wood.plan.table === "made" ? 1 : 0)) return { plan: null, why: `${why}; no room (${view.free} free slots)` };
    return { plan: { item: "wooden_pickaxe", sticks: wood.plan.sticks !== null, wood: wood.plan }, why: `no pickaxe to use, no stone or iron for one: ${pickaxeWords(wood.plan)}` };
  }
  const { planks, logs } = woodOf(c);
  const planksNow = [...planks.values()].reduce((a, b) => a + b, 0);
  const sticks = (c.stick ?? 0) < 2;
  let planksFrom: PickaxeMake["planksFrom"];
  let afterPlanks = planks;
  if (sticks && planksNow < 2) {
    const log = [...logs.entries()].find(([, l]) => l.count > 0);
    if (!log) return { plan: null, why: `${now}, no spare: no 2 sticks, nor planks or a log for them` };
    planksFrom = { log: log[1].name, planks: `${log[0]}_planks` };
    afterPlanks = new Map(planks);
    afterPlanks.set(log[0], (planks.get(log[0]) ?? 0) + 4);
  }
  if (!tableFor(view, afterPlanks, logs)) return { plan: null, why: `${now}, no spare: no crafting table near, none carried, and no wood for one` };
  // 20f2 (sparePickaxeKnobs.room): no refusal for room; the crafts make it.
  if (!sparePickaxeKnobs.room && view.free < 1 + (sticks && (c.stick ?? 0) === 0 ? 1 : 0)) return { plan: null, why: `${now}, no spare: no room (${view.free} free slots)` };
  return { plan: { item, sticks, ...(planksFrom ? { planksFrom } : {}) }, why: `${now}, no spare` };
}

/**
 * 26e (docs/phases/26e.md; legLogs.ts judgeEndStems): the spare pickaxe short of stone or better (pure): fewer than
 * PICKAXES_KEPT pickaxes of stone or better with WORN_TOOL left, and no spare of iron or stone to be made of what is carried
 * (sparePickaxePlan's own reckoning, the iron reserve held as it holds it; a table and room taken as given: the material
 * only). Then the pickaxes to come are wooden ones (9f), and in the End run's Nether the stems for them are taken.
 */
export function spareStoneShort(view: GearView, all: Readonly<Record<string, number>>): boolean {
  const good = (view.pickaxes ?? []).filter((p) => tierRank(p.name) >= 1 && p.left >= WORN_TOOL).length;
  if (good >= PICKAXES_KEPT) return false;
  const pick = sparePickaxePlan({ ...view, tableNear: true, free: Math.max(view.free, 3) }, all);
  return !pick.plan || pick.plan.item === "wooden_pickaxe";
}

/** 26e: spareStoneShort on the bot's own inventory (no look for a table or water: the spare's material only). */
export function spareStoneShortOf(bot: Bot): boolean {
  const slots = bot.inventory.slots;
  const at = (i: number): string | null => slots[i]?.name ?? null;
  const carried: Record<string, number> = {};
  const pickaxes: Array<{ name: string; left: number }> = [];
  for (let i = bot.inventory.inventoryStart; i < bot.inventory.inventoryEnd; i++) {
    const item = slots[i];
    if (!item) continue;
    carried[item.name] = (carried[item.name] ?? 0) + item.count;
    if (item.name.endsWith("_pickaxe")) pickaxes.push({ name: item.name, left: usesLeftShare(item) });
  }
  const view: GearView = { worn: { head: at(5), torso: at(6), legs: at(7), feet: at(8) }, offHand: at(45), carried, tableNear: true, free: 3, pickaxes, dimension: normalizeDimension(bot.game?.dimension) };
  return spareStoneShort(view, allOf(view));
}

/**
 * 7p: the kit's words for the status when the body cannot keep it itself (pure): each worn piece below ARMOUR_WORN
 * it cannot make again (how much is left, what a new one needs, what is carried), and the pickaxes when no spare can
 * be made; 8r: in the Nether the golden helmet's own words (netherGoldWords); null when all is kept.
 */
export function kitWords(view: GearView, all: Readonly<Record<string, number>>): string | null {
  const parts: string[] = [];
  for (const sh of renewPlan(view).short) {
    if (!sh.material) {
      parts.push(`${sh.item} ${pct(sh.left)} left: no crafting table makes one, wear another ${PIECE[sh.slot]}`);
      continue;
    }
    // 8r: in the Nether a new golden helmet made by the rule (netherGoldWords) is carried until this one breaks.
    if (sh.item === "golden_helmet" && normalizeDimension(view.dimension) === "the_nether" && (view.carried.golden_helmet ?? 0) > 0) {
      parts.push(`${sh.item} ${pct(sh.left)} left: a new one carried (the body puts it on when this one breaks)`);
      continue;
    }
    const raw = RAW_OF[sh.material];
    const rawN = raw ? view.carried[raw] ?? 0 : 0;
    const smelt = sh.have < sh.need && rawN > 0 ? `, smelt ${raw} (${rawN} carried)` : "";
    parts.push(`${sh.item} ${pct(sh.left)} left: a new one needs ${sh.need} ${sh.material} (${sh.have} carried${smelt})${sh.have >= sh.need ? ", a crafting table and a free slot" : ""}`);
  }
  // The pickaxes once one of stone or better is carried (before that the first ones are the model's own).
  const pick = sparePickaxePlan(view, all);
  const stonePlus = (view.pickaxes ?? []).some((p) => tierRank(p.name) >= 1);
  if (stonePlus && !pick.plan && !/^\d+ pickaxes/.test(pick.why)) parts.push(`${pick.why}: a spare needs 3 cobblestone (or iron ingots) and 2 sticks at a crafting table`);
  const lines = parts.length > 0 ? [`Kit wearing out (the body makes these again itself when it can): ${parts.join("; ")}.`] : [];
  // 9f: no pickaxe at all: how the body makes one before a dig that needs it (or, outside the overworld, why it cannot).
  const none = (view.pickaxes?.length ?? 0) > 0 ? null : noPickaxeWords(view.carried, view.dimension);
  if (none) lines.push(none);
  const gold = netherGoldWords(view);
  if (gold) lines.push(gold);
  const shield = noShieldWords(view);
  if (shield) lines.push(shield);
  return lines.length > 0 ? lines.join(" ") : null;
}

/**
 * 12i (z11g-s8: the Nether's one shield broke 3.8 min before the death, in an enderman fight in the warped forest; no spare,
 * no iron ingot; the status said nothing of it, and the hunt went on with nothing to block a blow): beyond the overworld with
 * no shield in the off hand or carried, and none the body makes itself now (shieldPlan: an iron ingot, 6 planks of one kind,
 * a table), the line says so and why (pure). The Nether kit's shields are netherKit.ts's (KIT_SHIELDS).
 */
export function noShieldWords(view: GearView): string | null {
  if (!beyondOverworld(view.dimension)) return null;
  if (view.offHand === "shield" || (view.carried.shield ?? 0) > 0) return null;
  const make = shieldPlan(view);
  if (make.plan) return null;
  const iron = (view.carried.iron_ingot ?? 0) === 0 ? " (no iron ore outside the overworld)" : "";
  return `No shield: nothing blocks a blow, an arrow or a blaze's fire (the Nether kit carries ${KIT_SHIELDS}). One takes 1 iron ingot and 6 planks${shieldWoodKnobs.mixed ? " (any kinds)" : " of one kind"} at a crafting table; none can be made now: ${make.why}${iron}.`;
}

/**
 * 8r, the owner's word (2026-11-23): a new golden helmet in the Nether of the Nether's own gold, only with much of the
 * stay still ahead (z4b-s2: the helmet worn from 97 to 1 % in the pearl hunt's 65 minutes, broken, no gold carried).
 */
export const NETHER_GOLD_RULE =
  'gold from nether_gold_ore (any pickaxe; 2 to 6 gold_nugget a block, 9 an ingot, 45 a helmet: mc.craft("gold_ingot", 5), then mc.craft("golden_helmet") at a crafting table), only before the pearl hunt in the warped forest; in the forest for pearls already, no new one: finish them, then back (or make it before the rods)';

/**
 * 11s, the owner's word (2026-11-27): no golden helmet comes from the overworld unless its gold was found there by the way;
 * in the Nether without one, its gold is the first job, of the Nether's own gold ore near the arrival. The body makes the
 * ingots and the helmet itself once the gold is carried (goldHelmetPlan). 8r's rule holds for the pearl hunt.
 */
export const NETHER_GOLD_FIRST =
  "the first job here, before the fortress or the pearls: nether_gold_ore near you (in the netherrack; any pickaxe, 2 to 6 gold_nugget a block, mc.mine takes its vein) until 45 nuggets' worth with what you carry (9 an ingot); the body then makes the ingots and the helmet itself (a crafting table carried, or wood for one) and puts it on. In the warped forest for pearls already: none, finish them, then back";

/**
 * 15a, the owner's word (2026-11-30: a gold piece always worn in the Nether; netherGold.ts): 8r's rule without its "no new
 * one in the pearl hunt" (NETHER_GOLD_RULE stays the line's, netherGoldKnobs.piece off).
 */
export const NETHER_GOLD_RULE_15A =
  'gold from nether_gold_ore (any pickaxe; 2 to 6 gold_nugget a block, 9 an ingot, 45 a helmet: mc.craft("gold_ingot", 5), then mc.craft("golden_helmet") at a crafting table), in the warped forest too: a gold piece is always worn in the Nether (when it breaks the body makes golden boots of 4 ingots if that is all)';

/** 15b, the owner's word of 2026-12-01: the golden helmet always, its replacement too; no boots (15a's words without them). */
export const NETHER_GOLD_RULE_15B =
  'gold from nether_gold_ore (any pickaxe; 2 to 6 gold_nugget a block, 9 an ingot, 45 a helmet: mc.craft("gold_ingot", 5), then mc.craft("golden_helmet") at a crafting table), in the warped forest too: a golden helmet is always worn in the Nether (when it breaks the body makes a new one of 5 ingots\' worth, the nether_gold_ore in sight mined for the nuggets missing)';

/** 15b: the first job, the helmet's (15a's without "golden boots at once with 4 ingots' worth"). */
export const NETHER_GOLD_FIRST_15B =
  "the first job here, before the fortress or the pearls: nether_gold_ore near you (in the netherrack; any pickaxe, 2 to 6 gold_nugget a block, mc.mine takes its vein) until 45 nuggets' worth with what you carry (9 an ingot); the body then makes the ingots and the helmet itself (a crafting table carried, or wood for one) and puts it on. In the warped forest too: a golden helmet is always worn in the Nether";

/**
 * 18g, the owner's word of 2026-12-03 ("the model can get a short hint on gold farming in this regard in the Nether kit"):
 * 15b's first job with the ceiling's gold as ceilingGold.ts takes it (within 12 blocks; right overhead up to 14 with no lava
 * about; farther left for the floor's and the tunnels'), behind ceilingGoldKnobs.hint (off: NETHER_GOLD_FIRST_15B).
 */
export const NETHER_GOLD_FIRST_18G =
  "the first job here, before the fortress or the pearls: nether_gold_ore near you (in the netherrack; any pickaxe, 2 to 6 gold_nugget a block, mc.mine takes its vein; ore up in a roof only within 12 blocks, right overhead up to 14 with no lava about: farther, look near the floor and in tunnels) until 45 nuggets' worth with what you carry (9 an ingot); the body then makes the ingots and the helmet itself (a crafting table carried, or wood for one) and puts it on. In the warped forest too: a golden helmet is always worn in the Nether";

/** 15a: 11s's first job without its "none in the pearl hunt" (NETHER_GOLD_FIRST stays the line's). */
export const NETHER_GOLD_FIRST_15A =
  "the first job here, before the fortress or the pearls: nether_gold_ore near you (in the netherrack; any pickaxe, 2 to 6 gold_nugget a block, mc.mine takes its vein) until 45 nuggets' worth with what you carry (9 an ingot); the body then makes the ingots and the helmet itself (a crafting table carried, or wood for one) and puts it on, golden boots at once with 4 ingots' worth. In the warped forest too: a gold piece is always worn in the Nether";

/**
 * 8r: the Nether's words on the golden helmet (pure), or null: in the Nether, the golden helmet worn below ARMOUR_WORN
 * with no spare and under 5 gold ingots (the body makes it again itself with 5), or none worn nor carried (11s: the first
 * job, NETHER_GOLD_FIRST; with its gold carried, the body's to make). 15a (netherGoldKnobs.piece on): the rule's words
 * without the pearl hunt's exception, and nothing while another golden piece is worn or carried (the body puts it on).
 */
export function netherGoldWords(view: Pick<GearView, "worn" | "carried" | "wornLeft" | "dimension">): string | null {
  if (normalizeDimension(view.dimension) !== "the_nether") return null;
  const piece = netherGoldKnobs.piece === "on";
  // 15b: the helmet rule (netherGold.ts helmetStep): its words; the golden boots of its one way say nothing of the helmet's want.
  const helmet = piece && netherGoldKnobs.helmet !== "off";
  const c = view.carried;
  const ingots = c.gold_ingot ?? 0;
  const carried = `${ingots} gold_ingot, ${c.gold_nugget ?? 0} gold_nugget carried`;
  if (view.worn.head === "golden_helmet") {
    const worn = (view.wornLeft?.head ?? 1) < ARMOUR_WORN && (c.golden_helmet ?? 0) === 0 && ingots < ARMOUR_COST.head;
    return worn ? `A new golden helmet in the Nether (${carried}): ${helmet ? NETHER_GOLD_RULE_15B : piece ? NETHER_GOLD_RULE_15A : NETHER_GOLD_RULE}.` : null;
  }
  if ((c.golden_helmet ?? 0) > 0) return null;
  // 15a: another golden piece worn (the body's boots) keeps the piglins neutral, one carried goes on: nothing to say.
  if (piece && !helmet && (Object.values(view.worn).some((w) => !!w && GOLD_PIECE.test(w)) || Object.keys(c).some((n) => GOLD_PIECE.test(n) && (c[n] ?? 0) > 0))) return null;
  // 11s: the gold's worth in ingots and nuggets (raw gold wants a furnace first: said).
  const worth = Math.min(goldWorth({ gold_ingot: ingots, gold_nugget: c.gold_nugget ?? 0 }), HELMET_INGOTS);
  const raw = (c.raw_gold ?? 0) > 0 ? `, ${c.raw_gold} raw_gold (smelt it: an ingot each)` : "";
  const fromNuggets = Math.max(0, HELMET_INGOTS - ingots);
  const craft = `${fromNuggets > 0 ? `mc.craft("gold_ingot", ${fromNuggets}) of the nuggets, then ` : ""}mc.craft("golden_helmet") at a crafting table`;
  // 18g (ceilingGoldKnobs.hint): the helmet's first job with the short hint on the ceiling's gold.
  const first = ceilingGoldKnobs.hint === "on" ? NETHER_GOLD_FIRST_18G : NETHER_GOLD_FIRST_15B;
  const how = worth >= HELMET_INGOTS ? `the body makes it itself between programs (a crafting table carried, or wood for one), or ${craft}` : helmet ? first : piece ? NETHER_GOLD_FIRST_15A : NETHER_GOLD_FIRST;
  return `No golden helmet in the Nether (piglins attack anyone wearing no gold: keep away from them until it is on; ${carried}${raw}, ${worth} of ${HELMET_INGOTS} ingots' worth): ${how}.`;
}

/** 15a: a golden armour piece. */
const GOLD_PIECE = /^golden_(helmet|chestplate|leggings|boots)$/;

/** 8a: the doors to make: the door, its planks, and the logs cut into planks first. */
export interface DoorKitMake {
  door: string;
  planks: string;
  cut: { log: string; count: number } | null;
}

/**
 * 8a: doors for the kit now, or null with the reason (pure): none carried; a door craft's 6 planks of one kind (of its
 * logs if need be) beyond WOOD_RESERVE_MIN planks' worth (a table made for it counted too); a table to hand; room.
 */
export function doorKitPlan(view: GearView): { plan: DoorKitMake | null; why: string } {
  const c = view.carried;
  if (Object.entries(c).some(([name, n]) => /_door$/.test(name) && n > 0)) return { plan: null, why: "a door carried" };
  const make = doorMaking(c, view.tableNear);
  if (!make) return { plan: null, why: "no 6 planks of one kind (nor its logs)" };
  const wood = woodReserve(c).planks;
  const spend = DOOR_PLANKS + (make.table === "made" ? TABLE_PLANKS : 0);
  if (wood - spend < WOOD_RESERVE_MIN) return { plan: null, why: `${wood} planks' worth of wood, ${WOOD_RESERVE_MIN} kept` };
  // Room: the doors' stack; a stack of planks when none of the kind was carried; a table made stays carried.
  const room = 1 + (make.cut && (c[make.planks] ?? 0) === 0 ? 1 : 0) + (make.table === "made" ? 1 : 0);
  if (view.free < room) return { plan: null, why: `no room (${view.free} free slots)` };
  return { plan: { door: make.door, planks: make.planks, cut: make.cut }, why: `no door carried, ${wood} planks' worth of wood` };
}

export interface GearPlan {
  wear: WearStep[];
  shield: ShieldMake | null;
  leather: LeatherMake[];
  /** 7p: the water bucket made and filled, or null. */
  bucket?: BucketMake | null;
  /** 7p: worn armour made again and put on. */
  renew?: RenewMake[];
  /** 7p: the spare pickaxe made, or null. */
  pickaxe?: PickaxeMake | null;
  /** 7p: the iron budget's things made now of the ingots carried (the iron pickaxe, armour pieces put on), in order. */
  iron?: IronMake[];
  /** 8a: the doors made (air under water), or null. */
  doors?: DoorKitMake | null;
  /** 11s: the first golden helmet made of the gold carried, or null. */
  gold?: GoldHelmetMake | null;
  /** 13o: the bow and arrows made before the Nether, or null. */
  bow?: BowMake | null;
  /** 19g (tableKit.ts): the base kit's crafting table made (none carried), or null. */
  table?: TableMake | null;
}

/** 11s: the golden helmet to make: gold ingots made of nuggets first (9 each), and whether it goes on at once (the Nether's head). */
export interface GoldHelmetMake {
  ingots: number;
  wear: boolean;
}

/**
 * 11s: the first golden helmet to make now (pure), or null with the reason: none worn or carried, 5 gold ingots carried or
 * as many made of the nuggets carried (9 each; raw gold is the furnace's, cook.ts), a table to hand and a free slot.
 */
export function goldHelmetPlan(view: GearView): { plan: GoldHelmetMake | null; why: string } {
  if (goldenHelmetHeld(allOf(view))) return { plan: null, why: "a golden helmet carried" };
  const c = view.carried;
  const ingots = c.gold_ingot ?? 0;
  const nuggets = c.gold_nugget ?? 0;
  const fromNuggets = Math.max(0, HELMET_INGOTS - ingots);
  if (nuggets < fromNuggets * NUGGETS_PER_INGOT) return { plan: null, why: `${Math.min(goldWorth({ gold_ingot: ingots, gold_nugget: nuggets }), HELMET_INGOTS)} of ${HELMET_INGOTS} gold ingots' worth` };
  const { planks, logs } = woodOf(c);
  const table = tableFor(view, planks, logs);
  if (!table) return { plan: null, why: "no crafting table near, none carried, and no wood for one" };
  // Room: the ingots made of nuggets stack on those carried or take a slot the helmet's 5 free again; the helmet one.
  if (view.free - (table === "made" ? 1 : 0) < 1) return { plan: null, why: `no room (${view.free} free slots)` };
  return { plan: { ingots: fromNuggets, wear: goldHead(view) }, why: `no golden helmet, ${ingots} gold ingot${ingots === 1 ? "" : "s"}${fromNuggets > 0 ? ` and ${nuggets} gold nuggets` : ""} carried` };
}

/** 13o: the bow and the arrows to make before the Nether: the bow or not, arrow crafts (4 each), stick crafts first (4 each), planks of a log first. */
export interface BowMake {
  bow: boolean;
  arrows: number;
  sticks: number;
  /** endbow1: `logs` when the sticks take more than one log's planks (none given: one log, as before). */
  planksFrom?: { log: string; planks: string; logs?: number };
}

/** 13o: string for a bow. */
export const BOW_STRING = 3;

/**
 * 13o: the bow and arrows to make now (pure), or null with the reason: an End run, the overworld, before the Nether (no blaze
 * rod nor eye of ender carried); 3 string and no bow (the bow), and with a bow carried or made the arrows of the feathers and
 * flint carried (1 flint kept with no flint and steel); the sticks (3 for the bow, 1 an arrow craft) of those carried, else of
 * planks (2 make 4), else of a log; a table to hand; room.
 */
export function bowPlan(view: GearView): { plan: BowMake | null; why: string } {
  if (!view.endRun) return { plan: null, why: "no End run" };
  const c = view.carried;
  // 14d, the owner's word (2026-11-29): the arrows are made, all the makings carried make, as soon as they are there, before
  // the End or in it (z13i-s3: a bow from 123 min, 2 flint, 4 feathers and 6 sticks on the stronghold's leg, no arrow made,
  // into the End with 4); the bow itself as 13o has it, in the overworld before the Nether. ARROWS_ANYWHERE=off: the line's.
  // room1 (bowKit.ts bowKitKnobs.anywhere, the owner's word of 2026-12-12: a bow in the End run's base kit, made as soon as the 3
  // string are there): the bow too in every world of the End run, of the string carried (never looked for). BOW_ANYWHERE=off: 13o's.
  const beforeNether = normalizeDimension(view.dimension) === "overworld" && (c.blaze_rod ?? 0) === 0 && (c.ender_eye ?? 0) === 0;
  const hasBow = (allOf(view).bow ?? 0) > 0;
  const bowHere = beforeNether || bowKitKnobs.anywhere;
  const notHere = normalizeDimension(view.dimension) !== "overworld" ? "not in the overworld" : "after the Nether (rods or eyes carried)";
  if (!bowHere && (!arrowsAnywhere() || !hasBow)) return { plan: null, why: notHere };
  // room1: a bow carried after the Nether and the arrows there off (ARROWS_ANYWHERE=off): nothing to make, in 13o's words.
  if (!beforeNether && hasBow && !arrowsAnywhere()) return { plan: null, why: notHere };
  const string = c.string ?? 0;
  const bow = bowHere && !hasBow && string >= BOW_STRING;
  if (!hasBow && !bow) return { plan: null, why: `${string} of ${BOW_STRING} string` };
  // endbow1 (endBow.ts endBowKnobs.everyFlint; z18c-s3, z25a and cm4ga-03 stepped into the End with that flint and the feathers
  // for it, z29c's room threw it at the portal): at the End's portal and in the End nothing is lit any more, no flint is kept.
  const lightKept = (c.flint_and_steel ?? 0) === 0 && !(endBowKnobs.everyFlint && (view.atEndPortal === true || normalizeDimension(view.dimension) === "the_end"));
  const flint = Math.max(0, (c.flint ?? 0) - (lightKept ? 1 : 0));
  const arrows = beforeNether || arrowsAnywhere() ? Math.min(c.feather ?? 0, flint) : 0;
  if (!bow && arrows === 0) return { plan: null, why: "a bow carried, no feather and flint for arrows" };
  const need = (bow ? 3 : 0) + arrows - (c.stick ?? 0);
  const sticks = need > 0 ? Math.ceil(need / 4) : 0;
  const { planks, logs } = woodOf(c);
  const planksHad = [...planks.values()].reduce((a, b) => a + b, 0);
  let planksFrom: BowMake["planksFrom"];
  if (sticks > 0 && planksHad < 2 * sticks) {
    const log = [...logs.entries()].find(([, l]) => l.count > 0);
    if (!log) return { plan: null, why: `no sticks, planks or logs for ${need} sticks` };
    planksFrom = { log: log[1].name, planks: `${log[0]}_planks` };
    // endbow1 (endBow.ts gravelFlint: up to 16 arrow crafts of the flint made of gravel): the logs the sticks take, where one
    // log's 4 planks (8 sticks) are too few; the stick craft failed there before.
    const logsWanted = Math.ceil((2 * sticks - planksHad) / 4);
    if (endBowKnobs.gravelFlint && logsWanted > 1) planksFrom.logs = Math.min(log[1].count, logsWanted);
  }
  const table = tableFor(view, planks, logs);
  if (!table) return { plan: null, why: "no crafting table near, none carried, and no wood for one" };
  // Room: the bow, the arrows' stack, the sticks' and the planks' when none were carried, a table made stays carried.
  const room = (bow ? 1 : 0) + (arrows > 0 && (c.arrow ?? 0) === 0 ? 1 : 0) + (sticks > 0 && (c.stick ?? 0) === 0 ? 1 : 0) + (planksFrom && planksHad === 0 ? 1 : 0) + (table === "made" ? 1 : 0);
  if (view.free < room) return { plan: null, why: `no room (${view.free} free slots)` };
  const parts = [bow ? `${string} string, no bow` : "a bow carried", arrows > 0 ? `${arrows} feather${arrows === 1 ? "" : "s"} and flint` : ""].filter(Boolean);
  return { plan: { bow, arrows, sticks, ...(planksFrom ? { planksFrom } : {}) }, why: `${beforeNether ? "before the Nether" : bow ? "the End run's bow" : "the arrows' makings carried"}, ${parts.join(", ")}` };
}

/** 14d: the arrows made of the makings carried in every world of the End run, not only before the Nether (ARROWS_ANYWHERE=off: 13o's). */
export const arrowsAnywhere = (): boolean => (process.env.ARROWS_ANYWHERE ?? "on").trim().toLowerCase() !== "off";

export interface IronMake {
  item: string;
  cost: number;
  slot?: ArmourSlot;
  /** The iron pickaxe's (12x: the iron sword's) sticks: made first (4 of 2 planks), of a log's planks when no planks. */
  sticks?: boolean;
  planksFrom?: { log: string; planks: string };
}

/**
 * 7p: the iron budget's things to make now (pure): the pickaxe and the armour pieces among ironBudget's `now` (the
 * shield and the bucket are their own plans', renewals renewPlan's), while a table is to hand, a slot free for each
 * and, for the pickaxe, 2 sticks of what is carried (12x: for the iron sword 1); the first one that cannot be made ends
 * the list (the order kept).
 */
export function ironMakePlan(now: readonly IronUse[], view: GearView): IronMake[] {
  const out: IronMake[] = [];
  const c = view.carried;
  const { planks, logs } = woodOf(c);
  const table = tableFor(view, planks, logs) !== null;
  let free = view.free;
  for (const use of now) {
    if (use.renew || use.item === "shield" || use.item === "bucket") continue;
    if (!table || free < 1) break;
    if (use.item === "iron_pickaxe" || use.item === "iron_sword") {
      const sticks = (c.stick ?? 0) < (use.item === "iron_sword" ? 1 : 2);
      let planksFrom: IronMake["planksFrom"];
      if (sticks && [...planks.values()].reduce((a, b) => a + b, 0) < 2) {
        const log = [...logs.entries()].find(([, l]) => l.count > 0);
        if (!log) break;
        planksFrom = { log: log[1].name, planks: `${log[0]}_planks` };
      }
      out.push({ item: use.item, cost: use.cost, sticks, ...(planksFrom ? { planksFrom } : {}) });
    } else {
      // 7v: in the Nether an iron helmet made is carried: the head there is the golden one's.
      const wear = use.slot && !(use.slot === "head" && goldHead(view));
      out.push({ item: use.item, cost: use.cost, ...(wear ? { slot: use.slot } : {}) });
    }
    free -= 1;
  }
  return out;
}

/** Everything the quiet moment does now (pure): what is carried put on, the first shield, the leather pieces; null when nothing. */
export function earlyGearPlan(view: GearView): { plan: GearPlan | null; why: string } {
  const wear = wearPlan(view);
  const shield = shieldPlan(view);
  const leather = leatherPlan(view);
  // 7p: the second tier only when 7f's first has nothing to do. Worn armour (renewPlan: the iron ones as the budget
  // has them, the others of their own material), the budget's things of the ingots carried in its order, the bucket
  // when the budget comes to it, the spare pickaxe of what is left.
  const first = wear.length > 0 || !!shield.plan || leather.pieces.length > 0;
  // 19g (tableKit.ts, the owner's word): the base kit's crafting table first of the second tier, alone in its moment: the tier's
  // other things are planned on the next look, on what is carried then (they may want the same planks). 19g3: a table a cut left
  // near (the view's leftTable) is fetched first, the make kept for when that brings none.
  const table = first ? null : tableKitStep(view.carried, view.free, view.leftTable ?? null);
  if (table?.plan) return { plan: { wear: [], shield: null, leather: [], table: table.plan }, why: table.why };
  const all = allOf(view);
  // The raw iron in the body's furnace is the budget's too (it comes out as ingots by and by: the order kept).
  if (view.smelting) all.raw_iron = (all.raw_iron ?? 0) + view.smelting;
  const renewAll = first ? { pieces: [], short: [] } : renewPlan(view);
  const ironRenew: IronUse[] = renewAll.pieces.filter((r) => r.material === "iron_ingot").map((r) => ({ item: r.item, cost: r.cost, slot: r.slot, renew: true }));
  const budget = ironBudget(all, ironRenew);
  const renewNow = new Set(budget.now.filter((u) => u.renew).map((u) => u.slot));
  const renew = { pieces: renewAll.pieces.filter((r) => r.material !== "iron_ingot" || renewNow.has(r.slot)) };
  const iron = first ? [] : ironMakePlan(budget.now, view);
  const ironBefore = (item: string): number => {
    let n = 0;
    for (const u of budget.now) {
      if (u.item === item) return n;
      n += u.cost;
    }
    return n;
  };
  const bucketMay = budget.now.some((u) => u.item === "bucket");
  const bucketAsked = first ? { plan: null, why: "the first tier first" } : bucketPlan(view, 0, bucketMay ? ironBefore("bucket") : 0);
  const bucket = bucketAsked.plan?.make && !bucketMay ? { plan: null, why: "the iron budget's earlier things first" } : bucketAsked;
  const pickaxe = first ? { plan: null, why: "the first tier first" } : sparePickaxePlan(view, all, budget.spent, iron.some((m) => m.item === "iron_pickaxe"));
  // 8a: the doors last (the reserve's wood beyond what the tier's other things may take is not counted: they take none).
  const doors = first ? { plan: null, why: "the first tier first" } : doorKitPlan(view);
  // 11s: the first golden helmet of the gold carried (before the doors).
  const gold = first ? { plan: null, why: "the first tier first" } : goldHelmetPlan(view);
  // 13o: the bow and arrows before the Nether, last.
  const bow = first ? { plan: null, why: "the first tier first" } : bowPlan(view);
  if (!first && !bucket.plan && renew.pieces.length === 0 && !pickaxe.plan && iron.length === 0 && !doors.plan && !gold.plan && !bow.plan) return { plan: null, why: `nothing: shield ${shield.why}; leather ${leather.why}; bucket ${bucket.why}; pickaxe ${pickaxe.why}; iron ${budget.covered.map((u) => u.item).join(", ") || "nothing wanted"}; doors ${doors.why}; bow ${bow.why}; golden helmet ${gold.why}` };
  const words: string[] = [];
  for (const w of wear) words.push(w.slot === "off-hand" ? "the shield carried into the off hand" : `${an(w.item)} ${w.item} carried put on${w.over ? ` over the ${w.over}` : ""}${headWords(w, view)}`);
  if (shield.plan) {
    const of = `1 iron ingot and ${shield.plan.mixed ? shield.plan.mixed.map(([k, n]) => `${n} ${k}_planks`).join(", ") : `6 ${shield.plan.kind}_planks`}`;
    // 21c (lastShield.ts): the last shield's replacement, before it breaks.
    words.push(shield.plan.renew ? `${shield.why}: a new shield made of ${of} before it breaks, into the off hand (the worn one carried as the spare)` : `no shield, ${shield.why}: one made of ${of}, into the off hand`);
  }
  if (leather.pieces.length > 0) {
    const slots = leather.pieces.map((p) => p.slot).join(", ");
    words.push(`nothing worn on the ${slots}, ${leather.why}: ${leather.pieces.map((p) => `${an(p.item)} ${p.item} (${p.leather})`).join(", ")} made and worn`);
  }
  for (const r of renew.pieces) words.push(`the ${r.item} worn down to ${pct(r.left)}: a new one made of ${r.cost} ${r.material} and put on`);
  if (iron.length > 0) words.push(`the iron budget (${view.carried.iron_ingot ?? 0} iron ingots${view.carried.raw_iron ? `, ${view.carried.raw_iron} raw iron` : ""}): ${iron.map((m) => `${an(m.item)} ${m.item} (${m.cost})${m.slot ? " made and put on" : " made"}`).join(", ")}`);
  if (bucket.plan) words.push(`no water bucket, ${bucket.why}: ${bucket.plan.make ? `a bucket made of 3 iron ingots${bucket.plan.fill ? " and filled there" : " (filled at the next water)"}` : "the bucket filled there"}`);
  if (pickaxe.plan) words.push(`${pickaxe.why}: a ${pickaxe.plan.item} made`);
  if (gold.plan) words.push(`${gold.why}: ${gold.plan.ingots > 0 ? `${gold.plan.ingots} gold ingots made of ${gold.plan.ingots * NUGGETS_PER_INGOT} nuggets, ` : ""}a golden_helmet made${gold.plan.wear ? " and put on (the Nether's head)" : " (carried for the Nether)"}`);
  if (doors.plan) words.push(`${doors.why}: 3 ${doors.plan.door} made of ${DOOR_PLANKS} ${doors.plan.planks} (air under water)`);
  if (bow.plan) words.push(`${bow.why}: ${[bow.plan.bow ? "a bow made of 3 string and 3 sticks" : "", bow.plan.arrows > 0 ? `${4 * bow.plan.arrows} arrows made` : ""].filter(Boolean).join(", ")}`);
  return { plan: { wear, shield: shield.plan, leather: leather.pieces, bucket: bucket.plan, renew: renew.pieces, pickaxe: pickaxe.plan, iron, doors: doors.plan, gold: gold.plan, bow: bow.plan }, why: words.join("; ") };
}

/** What is carried and worn, by name (kitNeeds reads the whole kit). */
function allOf(view: GearView): Record<string, number> {
  const all = { ...view.carried };
  for (const slot of ARMOUR_SLOTS) {
    const w = view.worn[slot];
    if (w) all[w] = (all[w] ?? 0) + 1;
  }
  if (view.offHand) all[view.offHand] = (all[view.offHand] ?? 0) + 1;
  return all;
}

const an = (word: string): string => (/^[aeiou]/.test(word) ? "an" : "a");

/** 7v: why a helmet goes on, when the world decides it. */
function headWords(w: WearStep, view: GearView): string {
  if (w.slot !== "head") return "";
  if (w.item === "golden_helmet" && goldHead(view)) return normalizeDimension(view.dimension) === "the_nether" ? " (the Nether's head)" : " (in a nether portal: the Nether's head)";
  if (w.over === "golden_helmet") return " (outside the Nether; the golden one carried for it)";
  return "";
}

/** A failure's wait before the next try, as an arming's: 30 s, doubling to 4 min. */
export function gearAgainAfter(failures: number): number {
  return failures <= 0 ? 0 : Math.min(240000, 30000 * 2 ** (failures - 1));
}

/** How often the quiet moments look at what is carried. */
const LOOK_MS = 5000;
/** A table this near counts as near (crafting.ts walks to one this far, STATION_WALK 12). */
const TABLE_NEAR = 12;
/** The reaction's time: a shield and up to four leather pieces, the table set down and taken back for each. */
export const EARLY_GEAR_MS = 60000;

interface Book {
  failures: number;
  againAt: number;
  lookAt: number;
}
const books = new WeakMap<Bot, Book>();
function bookOf(bot: Bot): Book {
  let b = books.get(bot);
  if (!b) books.set(bot, (b = { failures: 0, againAt: 0, lookAt: 0 }));
  return b;
}

/** The bot's own view: the armour slots (5 to 8), the off hand (45), the 36 slots' counts, a table near, the free slots. */
export function gearViewOf(bot: Bot): GearView {
  const slots = bot.inventory.slots;
  const at = (i: number): string | null => slots[i]?.name ?? null;
  const carried: Record<string, number> = {};
  for (let i = bot.inventory.inventoryStart; i < bot.inventory.inventoryEnd; i++) {
    const item = slots[i];
    if (item) carried[item.name] = (carried[item.name] ?? 0) + item.count;
  }
  // golem1b (golemPhase.ts): the iron of the golem that is still to be built, in its task mode alone (0 in every other task).
  const golemIron = golemIronKept(bot, carried);
  if (golemIron > 0) carried.iron_ingot -= golemIron;
  // The search for a table only when something could be made: 4 leather or more, an ingot and no shield, or 3 and no bucket.
  const noBucket = (carried.bucket ?? 0) === 0 && (carried.water_bucket ?? 0) === 0 && (carried.lava_bucket ?? 0) === 0;
  // 7p: the worn pieces' share of their uses left, and the pickaxes carried with theirs.
  const wornLeft: Partial<Record<ArmourSlot, number>> = {};
  for (const slot of ARMOUR_SLOTS) {
    const item = slots[5 + INDEX[slot]];
    if (item && (item.maxDurability ?? 0) > 0) wornLeft[slot] = usesLeftShare(item);
  }
  const pickaxes: Array<{ name: string; left: number }> = [];
  for (let i = bot.inventory.inventoryStart; i < bot.inventory.inventoryEnd; i++) {
    const item = slots[i];
    if (item && item.name.endsWith("_pickaxe")) pickaxes.push({ name: item.name, left: usesLeftShare(item) });
  }
  const goodPicks = pickaxes.filter((p) => tierRank(p.name) >= 1 && p.left >= WORN_TOOL).length;
  // 21c (lastShield.ts): each shield's share of its uses left, the off hand's first.
  const shieldsLeft: number[] = [];
  if (slots[45]?.name === "shield") shieldsLeft.push(usesLeftShare(slots[45]));
  for (let i = bot.inventory.inventoryStart; i < bot.inventory.inventoryEnd; i++) {
    const item = slots[i];
    if (item?.name === "shield") for (let k = 0; k < item.count; k++) shieldsLeft.push(usesLeftShare(item));
  }
  const wornDown = Object.values(wornLeft).some((l) => l < ARMOUR_WORN);
  const makings =
    (carried.leather ?? 0) >= 4 ||
    ((carried.iron_ingot ?? 0) > 0 && (carried.shield ?? 0) === 0 && at(45) !== "shield") ||
    // 21c: the last shield worn under the mark and an ingot carried.
    ((carried.iron_ingot ?? 0) > 0 && lastShieldWorn(shieldsLeft) !== null) ||
    ((carried.iron_ingot ?? 0) >= BUCKET_IRON && noBucket) ||
    wornDown ||
    (goodPicks < PICKAXES_KEPT && STONE.some((m) => (carried[m] ?? 0) >= 3)) ||
    // 9f: no pickaxe to use outside the overworld and wood for a wooden one.
    (!pickaxes.some((p) => p.left >= WORN_TOOL) && beyondOverworld(bot.game?.dimension) && Object.keys(carried).some((n) => /_(log|stem|planks)$/.test(n))) ||
    // 8a: no door and the wood for doors beyond the reserve.
    (!Object.keys(carried).some((n) => /_door$/.test(n)) && woodReserve(carried).planks >= WOOD_RESERVE_MIN + DOOR_PLANKS) ||
    // 11s: no golden helmet and its gold in ingots and nuggets.
    ((carried.golden_helmet ?? 0) === 0 && at(5) !== "golden_helmet" && goldWorth({ gold_ingot: carried.gold_ingot ?? 0, gold_nugget: carried.gold_nugget ?? 0 }) >= HELMET_INGOTS) ||
    // 13o: the bow's string, or a bow and the arrows' feathers and flint.
    ((carried.string ?? 0) >= BOW_STRING && (carried.bow ?? 0) === 0) ||
    ((carried.bow ?? 0) > 0 && (carried.feather ?? 0) > 0 && (carried.flint ?? 0) > 0);
  const table = bot.registry.blocksByName.crafting_table?.id;
  const tableNear = makings && (carried.crafting_table ?? 0) === 0 && table !== undefined && bot.findBlock({ matching: table, maxDistance: TABLE_NEAR }) !== null;
  // 7p: water to fill a bucket at, looked for only when one would be filled (or made) now. 10t: an empty bucket carried
  // alone (no water bucket, no lava bucket) is bucketFill.ts's to fill (water in sight, between programs and cutting a
  // walk); here only the bucket made now and an empty one carried beside a lava bucket.
  const fillable = (carried.water_bucket ?? 0) === 0 && (((carried.bucket ?? 0) > 0 && (carried.lava_bucket ?? 0) > 0) || ((carried.iron_ingot ?? 0) >= BUCKET_IRON && noBucket));
  const waterNear = fillable ? waterToFill(bot) : null;
  const load = cookLoad(bot);
  const smelting = load && load.input === "raw_iron" ? Math.max(0, load.count - load.taken) : 0;
  // 7v: the world and a nether portal at the feet or the head, for the head's rule (headStep).
  const feet = bot.entity?.position.floored();
  const inPortal = !!feet && (bot.blockAt(feet)?.name === "nether_portal" || bot.blockAt(feet.offset(0, 1, 0))?.name === "nether_portal");
  // 19g3 (tableKit.ts quiet): a table a cut left near, looked at only while none is carried.
  const leftTable = tableKitKnobs.quiet && (carried.crafting_table ?? 0) === 0 ? leftTableNear(bot) : null;
  return { worn: { head: at(5), torso: at(6), legs: at(7), feet: at(8) }, offHand: at(45), carried, tableNear, free: freeSlots(bot), waterNear, wornLeft, pickaxes, smelting, dimension: normalizeDimension(bot.game?.dimension), inPortal, endRun: isEndRun(bot), goldFeetOwn: ownGoldFeet(bot), leftTable, shieldsLeft, shieldBroken: shieldBrokeSinceSpawn(bot) };
}

/** 7p: the status's line on kit the body cannot keep itself (kitWords on the bot's own view), or null. */
export function kitLine(bot: Bot): string | null {
  if (!bot.inventory || !bot.registry) return null;
  const view = gearViewOf(bot);
  return kitWords(view, allOf(view));
}

/** A water source failed at is not tried again for this long. */
const FILL_AGAIN_MS = 120_000;
const failedWater = new WeakMap<Bot, Map<string, number>>();

/**
 * 7p: the nearest water source to fill a bucket at: in the overworld, within FILL_NEAR, open over it, from 3 below the
 * feet to 1 over them, not one failed at in the last 2 minutes; or null.
 */
export function waterToFill(bot: Bot, now = Date.now()): Vec3Like | null {
  if (!/overworld/.test(String(bot.game?.dimension ?? ""))) return null;
  const id = bot.registry.blocksByName.water?.id;
  if (id === undefined || !bot.entity) return null;
  const feet = bot.entity.position.floored();
  const failed = failedWater.get(bot);
  const found = bot.findBlocks({ matching: id, maxDistance: FILL_NEAR, count: 24 }).filter((p) => {
    if (p.y < feet.y - 3 || p.y > feet.y + 1) return false;
    if ((failed?.get(`${p.x},${p.y},${p.z}`) ?? 0) > now) return false;
    const b = bot.blockAt(p);
    const level = Number((b?.getProperties?.() as { level?: unknown } | undefined)?.level ?? b?.metadata ?? 0);
    if (level !== 0) return false;
    const over = bot.blockAt(p.offset(0, 1, 0));
    return !!over && over.boundingBox === "empty" && over.name !== "lava" && over.name !== "water";
  });
  const best = found.sort((a, b) => a.distanceTo(feet) - b.distanceTo(feet))[0];
  return best ? { x: best.x, y: best.y, z: best.z } : null;
}

function noteWaterFailed(bot: Bot, p: Vec3Like): void {
  let m = failedWater.get(bot);
  if (!m) failedWater.set(bot, (m = new Map()));
  m.set(`${p.x},${p.y},${p.z}`, Date.now() + FILL_AGAIN_MS);
}

/**
 * Whether early gear is to be put on or made now: between programs (the caller says busy), no fight, the hand free,
 * the bot on the ground, out of water, not riding nor using an item, no blaze-cage phase, nothing near by
 * gearDanger's rule; no sooner than LOOK_MS after the last look nor before a failure's wait is over. The plan and the
 * words for the reaction, or null.
 */
export function earlyGearWanted(bot: Bot, host: { busy: boolean; fighting: boolean; hand: { locked: boolean } }, now = Date.now()): { plan: GearPlan; why: string } | null {
  if (host.busy || host.fighting || host.hand.locked || !bot.entity || bot.health <= 0) return null;
  const book = bookOf(bot);
  if (now < book.againAt || now < book.lookAt) return null;
  book.lookAt = now + LOOK_MS;
  if (!bot.entity.onGround || eyesInWater(bot) || (bot as unknown as { vehicle?: unknown }).vehicle || bot.usingHeldItem || cagePhase(bot) !== null) return null;
  const { plan, why } = earlyGearPlan(gearViewOf(bot));
  if (!plan) return null;
  // 8c: nor within a hurt's 1.5 s or with a mob at hand (the reflex would cut it at once: gearDanger.ts choreCut).
  const safety = safetyOf(bot);
  if (gatherDanger(safety, armouredNow(bot)) !== null || choreCut(safety) !== null) return null;
  return { plan, why };
}

/**
 * 7p: puts on the carried piece of this name with the most uses left (equip by name does nothing when a piece of the
 * same name is worn there already): the worn one comes back into the inventory.
 */
async function wearFresh(ctx: ActionContext, name: string, slot: ArmourSlot): Promise<void> {
  const { bot } = ctx;
  const worn = (): number => {
    const item = bot.inventory.slots[5 + INDEX[slot]];
    return item?.name === name ? usesLeftShare(item) : -1;
  };
  await ctx.hand.run(async () => {
    const fresh = bot.inventory.items().filter((i) => i.name === name).sort((a, b) => usesLeftShare(b) - usesLeftShare(a))[0];
    if (!fresh) throw new Error(`no ${name} carried to put on`);
    const was = worn();
    if (usesLeftShare(fresh) <= was) return;
    await bot.equip(fresh, slot);
    const ok = await waitFor(ctx, () => worn() > was, 2000, 50);
    if (!ok) throw new Error(`the new ${name} did not go on (the ${slot} holds ${bot.inventory.slots[5 + INDEX[slot]]?.name ?? "nothing"})`);
  });
}

/**
 * 21c (lastShield.ts): the carried shield with the most uses left into the off hand, over a worn one there (it comes back into
 * the inventory: the spare, 5r's next one when this breaks), or into an empty one; an off hand that holds something else is left
 * as it is. Whether the off hand holds a shield with more uses left than before.
 */
async function freshShieldOn(ctx: ActionContext): Promise<boolean> {
  const { bot } = ctx;
  const inHand = (): number => {
    const item = bot.inventory.slots[45];
    return item?.name === "shield" ? usesLeftShare(item) : -1;
  };
  return ctx.hand.run(async () => {
    // What else the off hand holds stays there (the first shield's rule: readyShield fills an empty one only).
    const off = bot.inventory.slots[45];
    if (off && off.name !== "shield") return false;
    const fresh = bot.inventory.items().filter((i) => i.name === "shield").sort((a, b) => usesLeftShare(b) - usesLeftShare(a))[0];
    const was = inHand();
    if (!fresh || usesLeftShare(fresh) <= was) return false;
    await bot.equip(fresh, "off-hand");
    return (await waitFor(ctx, () => inHand() > was, 2000, 50)) === true;
  });
}

/**
 * Puts on what is carried, makes the first shield and the leather pieces and puts each on (crafting.ts finds or
 * makes the table); counts a failure. Something come near before a step stops it there, no failure (the reflexes
 * fight; the next quiet moment goes on); a step under way is finished (a table set down is taken back), but for a hurt
 * or a mob at hand, which cut it at once (8c: the reflex's choreCut, gearDanger.ts; a table set down may be left).
 * 9i: the job's crafts share one table set down: kept standing between them, taken back after the last.
 */
export async function makeEarlyGear(ctx: ActionContext, plan: GearPlan): Promise<string> {
  const { bot } = ctx;
  const book = bookOf(bot);
  const danger = (): string | null => {
    if (!bot.entity) return "not in the world";
    const s = safetyOf(bot);
    return gatherDanger(s, armouredNow(bot)) ?? choreCut(s);
  };
  const done: string[] = [];
  const tables = new Set<string>();
  // 9i: the job's crafts in a row share the table set down for them; taken back before the bucket's walk to the water,
  // before 9f's wooden pickaxe (its plan counts the table carried) and at the job's end (cut: left and remembered).
  const keep = tableKeep();
  const giveBack = async (when: string): Promise<void> => {
    const back = await releaseTable(ctx, keep, when);
    if (back) tables.add(back);
  };
  const stopped = (before: string): string | null => {
    const near = danger();
    return near ? `stopped before ${before}: ${near}${done.length > 0 ? ` (${done.join("; ")})` : ""}` : null;
  };
  try {
    for (const w of plan.wear) {
      const stop = stopped(`the ${w.item}`);
      if (stop) return stop;
      // The shield by shield.ts's swap: the guard beside a reaction (guardStep) puts one carried there too, and one
      // swap waits for the other's.
      if (w.slot === "off-hand") {
        if (!(await readyShield(bot)) && !shieldInOffHand(bot)) throw new Error(`the shield could not go into the off hand (it holds ${bot.inventory.slots[45]?.name ?? "nothing"})`);
        done.push("the shield put in the off hand");
        continue;
      }
      // 7v: looked at under the hand lock: a helmet the head watch (headGear.ts) put on meanwhile is on already.
      const slot = w.slot;
      const already = await ctx.hand.run(async () => {
        if (bot.inventory.slots[5 + INDEX[slot]]?.name === w.item) return true;
        await equipUnlocked(ctx, w.item, slot);
        return false;
      });
      done.push(already ? `the ${w.item} on already` : `${an(w.item)} ${w.item} put on${w.over ? ` over the ${w.over}` : ""}`);
    }
    if (plan.shield) {
      const s = plan.shield;
      if (s.planksFrom) {
        const stop = stopped(`the ${s.planksFrom.planks}`);
        if (stop) return stop;
        await craft(ctx, s.planksFrom.planks, s.planksFrom.count, keep);
      }
      const stop = stopped("the shield");
      if (stop) return stop;
      const made = await craft(ctx, "shield", 1, keep);
      if (made.table) tables.add(made.table);
      const left = bot.inventory.items().filter((i) => i.name === "iron_ingot").reduce((n, i) => n + i.count, 0);
      const of = `made a shield of 1 iron ingot (${left} left)${s.planksFrom ? ` and ${s.planksFrom.planks} of a ${s.planksFrom.log}` : ""}`;
      if (s.renew) {
        // 21c (lastShield.ts): the new one into the off hand, the worn one carried as the spare.
        const swapped = await freshShieldOn(ctx).catch(() => false);
        done.push(swapped ? `${of} before the last one broke (${pct(s.renew.left)} left), in the off hand; the worn one carried as the spare` : `${of} before the last one broke (${pct(s.renew.left)} left), carried as the spare (the off hand holds ${bot.inventory.slots[45]?.name ?? "nothing"})`);
      } else {
        const on = (await readyShield(bot).catch(() => false)) || shieldInOffHand(bot);
        done.push(on ? `${of}, in the off hand` : `${of}, carried (the off hand holds ${bot.inventory.slots[45]?.name ?? "nothing"})`);
      }
    }
    // 19g (tableKit.ts): the base kit's crafting table, of 4 planks (a log cut into planks first), in the inventory's grid.
    // 19g3 (tableKit.ts quiet): a table a cut left near fetched first (19g2's fetch, in this reaction); made only when none came.
    if (plan.table) {
      const stop = stopped("the crafting table");
      if (stop) return stop;
      const planksNow = (): number => bot.inventory.items().filter((i) => /_planks$/.test(i.name)).reduce((n, i) => n + i.count, 0);
      const tables = (): number => bot.inventory.items().filter((i) => i.name === "crafting_table").reduce((n, i) => n + i.count, 0);
      let fetched = false;
      let unfetched: string | null = null;
      if (plan.table.fetch) {
        const got = await fetchLeftTableWhy(ctx, TABLE_QUIET_WHEN, { own: "early_gear", knob: tableKitKnobs.quiet });
        fetched = got.why === "took it back" && tables() > 0;
        if (!fetched) unfetched = got.why;
      }
      if (fetched) done.push(`the kit's crafting table: the one a cut left fetched back, carried (${planksNow()} planks kept)`);
      else if (plan.table.make === false) {
        // 19g4 (tableKit.ts hold, the owner's word): no new one made: the wood stays as it is for a craft that needs a table.
        done.push(`the crafting table a cut left not fetched (${unfetched ?? "not tried"}); none made, the wood kept as it is (${planksNow()} planks) for a craft that needs one`);
      } else {
        if (plan.table.cut) await craft(ctx, plan.table.cut.planks, 4, keep);
        await craft(ctx, "crafting_table", 1, keep);
        done.push(`made the kit's crafting table, carried (${planksNow()} planks left)${unfetched ? `; the one a cut left not fetched (${unfetched})` : ""}`);
      }
    }
    // 7p: worn armour made again and put on (the new piece the one with the most uses left of its name).
    for (const r of plan.renew ?? []) {
      const stop = stopped(`the new ${r.item}`);
      if (stop) return stop;
      const made = await craft(ctx, r.item, 1, keep);
      if (made.table) tables.add(made.table);
      await wearFresh(ctx, r.item, r.slot);
      const left = bot.inventory.items().filter((i) => i.name === r.material).reduce((n, i) => n + i.count, 0);
      done.push(`the ${r.item} worn down to ${pct(r.left)}: a new one made of ${r.cost} ${r.material} (${left} left) and put on, the worn one carried`);
    }
    // 7p: the iron budget's things of the ingots carried, in its order (each piece put on).
    for (const m of plan.iron ?? []) {
      const stop = stopped(`the ${m.item}`);
      if (stop) return stop;
      if (m.planksFrom) await craft(ctx, m.planksFrom.planks, 4, keep);
      if (m.sticks) await craft(ctx, "stick", 4, keep);
      const made = await craft(ctx, m.item, 1, keep);
      if (made.table) tables.add(made.table);
      if (m.slot) await equip(ctx, m.item, m.slot);
      const left = bot.inventory.items().filter((i) => i.name === "iron_ingot").reduce((n, i) => n + i.count, 0);
      done.push(`made ${an(m.item)} ${m.item} of ${m.cost} iron ingots (${left} left)${m.slot ? ", worn" : ""}`);
    }
    for (const p of plan.leather) {
      const stop = stopped(`the ${p.item}`);
      if (stop) return stop;
      const made = await craft(ctx, p.item, 1, keep);
      if (made.table) tables.add(made.table);
      await equip(ctx, p.item, p.slot);
      const left = bot.inventory.items().filter((i) => i.name === "leather").reduce((n, i) => n + i.count, 0);
      done.push(`made ${an(p.item)} ${p.item} of ${p.leather} leather (${left} left), worn`);
    }
    // 7p: the water bucket: made of 3 iron ingots, filled at the water near (a fill that fails is said, no failure:
    // that water is left for 2 minutes and the bucket carried empty to the next).
    const b = plan.bucket;
    if (b?.make) {
      const stop = stopped("the bucket");
      if (stop) return stop;
      const made = await craft(ctx, "bucket", 1, keep);
      if (made.table) tables.add(made.table);
      const left = bot.inventory.items().filter((i) => i.name === "iron_ingot").reduce((n, i) => n + i.count, 0);
      done.push(`made a bucket of 3 iron ingots (${left} left)`);
    }
    if (b?.fill) {
      const stop = stopped("filling the bucket");
      if (stop) return stop;
      await giveBack("before filling the bucket");
      const at = new Vec3(b.fill.x, b.fill.y, b.fill.z);
      try {
        await useOn(ctx, "bucket", at);
        done.push(bot.inventory.items().some((i) => i.name === "water_bucket") ? `the bucket filled at the water at ${at.x},${at.y},${at.z}` : `the bucket used at ${at.x},${at.y},${at.z}, no water in it`);
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        noteWaterFailed(bot, b.fill);
        done.push(`the bucket not filled at ${at.x},${at.y},${at.z} (${error instanceof Error ? error.message.slice(0, 80) : String(error)}): carried empty`);
      }
    }
    // 7p: the spare pickaxe: sticks (of planks, of a log) first when short, then the pickaxe.
    const k = plan.pickaxe;
    if (k?.wood) {
      // 9f: of wood, as a dig's pickaxe is made (pickaxeFirst.ts).
      const stop = stopped(`the ${k.item}`);
      if (stop) return stop;
      await giveBack(`before the ${k.item}`);
      done.push(await makePickaxe(ctx, k.wood));
    } else if (k) {
      const stop = stopped(`the ${k.item}`);
      if (stop) return stop;
      if (k.planksFrom) await craft(ctx, k.planksFrom.planks, 4, keep);
      if (k.sticks) await craft(ctx, "stick", 4, keep);
      const made = await craft(ctx, k.item, 1, keep);
      if (made.table) tables.add(made.table);
      done.push(`made a spare ${k.item}`);
    }
    // 11s: the first golden helmet: the nuggets into ingots first (9 each), then the helmet; on at once in the Nether (the
    // head's rule, headStep), carried for it elsewhere.
    const g = plan.gold;
    if (g) {
      const stop = stopped("the golden helmet");
      if (stop) return stop;
      if (g.ingots > 0) await craft(ctx, "gold_ingot", g.ingots, keep);
      const made = await craft(ctx, "golden_helmet", 1, keep);
      if (made.table) tables.add(made.table);
      if (g.wear) await equip(ctx, "golden_helmet", "head");
      done.push(`made a golden helmet of ${HELMET_INGOTS} gold ingots${g.ingots > 0 ? ` (${g.ingots} of them of ${g.ingots * NUGGETS_PER_INGOT} gold nuggets)` : ""}${g.wear ? ", worn (the Nether's head)" : ", carried for the Nether"}`);
    }
    // 8a: the doors: planks of a log first when short, then the door craft (3 doors).
    const d = plan.doors;
    if (d) {
      const stop = stopped(`the ${d.door}`);
      if (stop) return stop;
      if (d.cut) await craft(ctx, d.planks, 4 * d.cut.count, keep);
      const made = await craft(ctx, d.door, 1, keep);
      if (made.table) tables.add(made.table);
      done.push(`made ${made.crafted.count} ${d.door} of ${DOOR_PLANKS} ${d.planks}${d.cut ? ` (${4 * d.cut.count} of ${d.cut.count} ${d.cut.log} first)` : ""}: air under water`);
    }
    // 13o: the bow and the arrows before the Nether: planks of a log and sticks first when short.
    const w = plan.bow;
    if (w) {
      const stop = stopped(w.bow ? "the bow" : "the arrows");
      if (stop) return stop;
      if (w.planksFrom) await craft(ctx, w.planksFrom.planks, 4 * (w.planksFrom.logs ?? 1), keep);
      if (w.sticks > 0) await craft(ctx, "stick", 4 * w.sticks, keep);
      if (w.bow) {
        const made = await craft(ctx, "bow", 1, keep);
        if (made.table) tables.add(made.table);
        done.push("made a bow of 3 string and 3 sticks (before the Nether: in the Nether it shoots only ghasts)");
      }
      if (w.arrows > 0) {
        const made = await craft(ctx, "arrow", 4 * w.arrows, keep);
        if (made.table) tables.add(made.table);
        done.push(`made ${made.crafted.count} arrows of ${w.arrows} feather${w.arrows === 1 ? "" : "s"} and flint`);
      }
    }
    await giveBack("the early gear's end");
    book.failures = 0;
    book.againAt = 0;
    return `${done.join("; ")}${tables.size > 0 ? `; ${[...tables].join("; ")}` : ""}`;
  } catch (error) {
    // 7p: cut from outside (a program's start, danger, the reflexes stopped) is no failure: the next moment goes on.
    if (ctx.signal.aborted) throw error;
    book.failures += 1;
    book.againAt = Date.now() + gearAgainAfter(book.failures);
    if (done.length > 0 && error instanceof Error) error.message = `${error.message} (${done.join("; ")})`;
    throw error;
  } finally {
    // 9i: a stop before a step, a failure or a cut: the kept table back now (cut: left standing and remembered).
    await releaseTable(ctx, keep, "the early gear's end").catch(() => undefined);
  }
}

/** A respawn is a fresh start: the count of failures with it (as the arming's). 29d: and the shield's breaks (the first one is 7f's again). */
export function forgetGearFailures(bot: Bot): void {
  const book = bookOf(bot);
  book.failures = 0;
  book.againAt = 0;
  forgetShieldBreaks(bot);
}

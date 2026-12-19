// Room in a full inventory, decided by the model (round 8j). The owner, 2026-11-23 (translated): "The z2g-s3 run
// showed another weakness: it could not pick up meat from killed sheep because its inventory was apparently full.
// That must never happen in a task like gathering food. It had a lot of useless things in the inventory like cocoa
// beans, copper or saplings. It should not happen in other gathering tasks either." And on the way to do it: "For
// throwing out it makes more sense to make a short LLM request; keeping every item in ranked lists is not
// sustainable [...] maybe its task is to collect cocoa beans, and it throws them away when making room [...] The LLM
// should simply throw out what is really not needed and where it is absolutely sure (and also get the information what
// belongs in the base kit, or in the respective packs)."
//
// So the body decides when room is wanted (a gathering's reserve of free slots, a drop that lies for want of a slot)
// and where a throw lands out of its own reach (makeRoom.ts); what goes is the model's word, asked in a short request of
// its own (src/brain/roomAdvisor.ts, as the fortress search's navigator of 5v): the task's goal, its plan and step,
// what the call in flight gathers, the inventory slot by slot, the kit the body keeps carried by itself. No list of
// worth in the body: it only checks that what it is told to throw is carried, in that count. Without a model (a test
// with no key, a body with no brain) no room is made by guessing, and the call says so.
//
// Round room1 (docs/phases/room1.md), the owner's word of 2026-12-12 after cmp1-haiku's death in the Nether at 97.5 min (translated):
// "with 192 even: the 32 were only ever meant as a reserve and not as a maximum. Above all he should first throw away useless
// things he really does not need, like spider eyes or bones." cmp1-haiku came into the Nether with 125 cobblestone; the room's
// answers threw 61 cobblestone at 90.2 ("beyond the 32 wanted"), the 50 netherrack its gold tunnel brought at 91.1 ("60
// cobblestone still cover the 32 plain blocks wanted") and 57 cobblestone at 92.8 (41 left), a spider eye and a bone kept all
// the while. From 93.2 on every lava bridge of its fortress search was refused with 26 to 34 blocks carried ("its far side not
// within the 33 blocks carried (8 kept in reserve)": a bridge is begun only with the far shore within what is carried less 8); it
// stood 35 over the lava sea with no way on, and a ghast's fireball knocked it 44 down into the lava. So, each behind roomKitKnobs:
// - plain (ROOM_PLAIN_192=off: the kit's 32): the room keeps PLAIN_KEPT_ROOM1 plain blocks in every world and task: the reserve
//   the request states ("plain blocks: 192 wanted"), the reserve check holds (roomReserves.ts), the body's own throw keeps
//   (leastNeeded, makeRoom.ts plainKeptOf) and the kit line says, as a floor kept, not a number to gather (nothing gathers to it);
// - junkFirst (ROOM_JUNK_FIRST=off: all of it the model's to name): before the model is asked, the body throws the stacks of
//   JUNK_FIRST (junkFirst: the owner's spider eyes and bones, the bones a bed's dye takes now kept, and the ground's spoil the junk
//   reflex keeps none of), never one the call gathers, the goal or the step names; the model is asked only when that frees
//   too few slots (makeRoom.ts), and an answer asked ahead is asked without them.
import type { Bot } from "mineflayer";
import { bowKitKnobs } from "./bowKit";
import { FULL_NETHER_SET, GATHER_MEALS, KIT_EXTRAS } from "./netherKit";
import { roomFoodKnobs } from "./roomFood";
import { roomKeepsTable, tableKitKnobs } from "./tableKit";
import { woolFor } from "./woolDye";
import { WOOD_RESERVE_MIN, WOOD_RESERVE_TARGET, WOOD_RESERVE_TARGET_LOGS } from "./woodReserve";

const knob = (name: string): boolean => (process.env[name] ?? "on").trim().toLowerCase() !== "off";
/** room1: the 192 plain blocks kept (plain) and the junk thrown before the model is asked (junkFirst); off, each the line. */
export const roomKitKnobs = {
  plain: knob("ROOM_PLAIN_192"),
  junkFirst: knob("ROOM_JUNK_FIRST")
};

/** A gathering keeps this many slots free: a kill drops two kinds (mutton and wool, a chicken and a feather). */
export const ROOM_RESERVE = 2;
/** When room is made, this many free are asked for, so that the next few drops fit without another request. */
export const ROOM_WANT = 4;

/** One carried stack, as the request has it (the main inventory and the hotbar, a slot each). */
export interface RoomSlot {
  name: string;
  count: number;
  /** For a tool or armour piece: its uses left of its uses ("29/59"). */
  uses?: string;
}

export interface RoomRequest {
  /** What asks for room, outermost first: "mc.gatherFood (meals 16)", "mc.collect("oak_log", 8)", "between programs". */
  asking: string;
  /** What the call in flight gathers now: never what it was asked to bring. */
  wanted: string[];
  /** Free slots now (of 36), and how many the body wants free. */
  free: number;
  slotsWanted: number;
  slots: RoomSlot[];
  worn: { head: string | null; chest: string | null; legs: string | null; feet: string | null; offhand: string | null };
  /** What the body keeps carried by its own rules (kitLines). */
  kit: string[];
  dimension: string;
  /** 10l: the room is for an item a pickup never leaves (MUST_PICK): at least one slot must come free. */
  must?: boolean;
  /** dia1 (roomReserves.ts reserveWords): the reserves the body keeps, wanted and carried, under their head. */
  reserves?: { head: string; lines: string[] };
}

/**
 * 10l, the owner's word (2026-11-25, translated: "ALWAYS pick up pearls ... that it does not pick up a pearl must not
 * happen; the LLM must throw something away in that case, at least 1 item that makes room for pearls"): what a full
 * inventory never leaves lying. Room for them is always made: the task's cap on room requests does not hold for them, and
 * when the model's answer fails or frees no slot the body throws the least needed stack itself (leastNeeded).
 */
export const MUST_PICK: ReadonlySet<string> = new Set(["ender_pearl", "blaze_rod", "ender_eye"]);

export function mustPick(name: string): boolean {
  return MUST_PICK.has(name.replace(/^minecraft:/, ""));
}

/** 10l: spoil no kit line names, of the kinds a run picks up on its way (the junk rule's and the Nether's floor and plants). */
const SPOIL: ReadonlySet<string> = new Set([
  "pointed_dripstone", "gravel", "sand", "red_sand", "leaf_litter", "moss_carpet", "short_grass", "cobweb", "poisonous_potato", "rotten_flesh", "rabbit_hide", "spider_eye",
  "phantom_membrane", "warped_roots", "crimson_roots", "nether_sprouts", "warped_fungus", "crimson_fungus", "warped_nylium", "crimson_nylium", "warped_wart_block",
  "nether_wart_block", "twisting_vines", "weeping_vines", "soul_sand", "soul_soil", "magma_block", "shroomlight", "oak_sapling", "spruce_sapling", "birch_sapling",
  "jungle_sapling", "acacia_sapling", "dark_oak_sapling", "cherry_sapling", "mangrove_propagule", "dead_bush", "fern", "tall_grass", "dandelion", "poppy", "kelp",
  "seagrass", "lily_pad", "glow_lichen", "hanging_roots", "moss_block"
]);
/** 10l: blocks for pillars, bridges and walls (the kit's "32 or more cobblestone or other plain blocks"), the least wanted last. */
export const PLAIN: readonly string[] = [
  "cobblestone", "cobbled_deepslate", "blackstone", "netherrack", "stone", "deepslate", "dirt", "coarse_dirt", "andesite", "diorite", "granite", "tuff", "calcite",
  "basalt", "smooth_basalt", "dripstone_block", "sandstone", "end_stone", "mud", "rooted_dirt", "nether_bricks"
];
/** The kit's plain blocks kept by the room before room1 (the line of roomKitKnobs.plain off). */
export const PLAIN_KEPT = 32;
/** room1 (roomKitKnobs.plain, the owner's word of 2026-12-12): the plain blocks the room keeps, in every world and task. */
export const PLAIN_KEPT_ROOM1 = 192;
/** The kit's plain blocks the room keeps now: room1's 192, the line's 32 with its knob off. */
export function plainKeptNow(): number {
  return roomKitKnobs.plain ? PLAIN_KEPT_ROOM1 : PLAIN_KEPT;
}
/**
 * 20f3 (docs/phases/20f3.md, the owner's word of 2026-12-04 on 20f2's third question): in the End run with no way of
 * arrows, from the stronghold on (junk.ts endBlocksKept: 20g2's mark, the junk reflex's own test), the body's own throw keeps
 * the End's gate's 192 plain blocks (endKit.ts END_BLOCKS_NO_ARROWS), before it PLAIN_KEPT (makeRoom.ts plainKeptOf).
 */
export const PLAIN_KEPT_END = 192;

/**
 * 10l: the one stack the body throws by itself when room must be made for a MUST_PICK item and the model's answer failed
 * (aborted, timed out, the task's requests used up) or freed no slot. Least needed first: spoil no kit line names (the
 * smallest stack), then plain blocks beyond PLAIN_KEPT (the least wanted kind, the smallest stack that leaves 32), then a
 * pickaxe beyond the kit's two or a sword beyond the best (the most worn), then plain blocks under 32 (the smallest
 * stack). Never armour, a shield, food, wood, the kit's tools and things, nor a MUST_PICK item. Null when nothing is left
 * to throw (all of it kit). Pure, for the unit tests. 20f3: `plainKept` the plain blocks kept (PLAIN_KEPT; PLAIN_KEPT_END in the
 * End run from the stronghold on, the End's words). dia1 (roomReserves.ts reserveCheck's spare): `spare`, the pickaxes and
 * swords beyond the reserves, the worst first: the one thrown is the first of them (the line's sort by tier kept a pickaxe of
 * 4 % of iron and threw a good stone one). room1: the kit's plain blocks are plainKeptNow (192; 32 with roomKitKnobs.plain off).
 * tower1 (roomReserves.ts plainNamesOf): `plainNames` the kinds counted as plain blocks, PLAIN; in the End's keep the End's gate's
 * (pillar.ts PILLAR_BLOCKS), whose soul sand and wart blocks are then no spoil but towers' blocks kept with the rest.
 */
export function leastNeeded(stacks: ReadonlyArray<{ slot: number; name: string; count: number; uses?: string }>, plainKept = plainKeptNow(), spare?: { pickaxe: readonly number[]; sword: readonly number[] }, plainNames: readonly string[] = PLAIN): { slot: number; name: string; count: number; why: string } | null {
  const pick = (s: { slot: number; name: string; count: number }, why: string) => ({ slot: s.slot, name: s.name, count: s.count, why });
  const spoil = stacks.filter((s) => SPOIL.has(s.name) && !plainNames.includes(s.name)).sort((a, b) => a.count - b.count)[0];
  if (spoil) return pick(spoil, "spoil no kit line names");
  const plain = stacks.filter((s) => plainNames.includes(s.name));
  const total = plain.reduce((n, s) => n + s.count, 0);
  const kept = plainKept === plainKeptNow() ? `the kit's ${plainKept}` : `the End's ${plainKept}`;
  const beyond = plain.filter((s) => total - s.count >= plainKept).sort((a, b) => plainNames.indexOf(b.name) - plainNames.indexOf(a.name) || a.count - b.count)[0];
  if (beyond) return pick(beyond, `plain blocks beyond ${kept} (${total} carried)`);
  const left = (s: { uses?: string }): number => {
    const m = /^(\d+)\/(\d+)$/.exec(s.uses ?? "");
    return m ? Number(m[1]) / Math.max(1, Number(m[2])) : 1;
  };
  const tier = (name: string): number => ["wooden", "golden", "stone", "copper", "iron", "diamond", "netherite"].indexOf(name.split("_")[0]);
  for (const [kind, keep] of [["_pickaxe", 2], ["_sword", 1]] as const) {
    if (spare) {
      const slot = (kind === "_pickaxe" ? spare.pickaxe : spare.sword)[0];
      const tool = stacks.find((s) => s.slot === slot && s.name.endsWith(kind));
      if (tool) return pick(tool, `a ${kind.slice(1)} beyond the kit's ${keep}`);
      continue;
    }
    const tools = stacks.filter((s) => s.name.endsWith(kind)).sort((a, b) => tier(b.name) - tier(a.name) || left(b) - left(a));
    if (tools.length > keep) return pick(tools[tools.length - 1], `a ${kind.slice(1)} beyond the kit's ${keep}`);
  }
  const fewPlain = plain.sort((a, b) => a.count - b.count)[0];
  if (fewPlain) return pick(fewPlain, `plain blocks (${total} carried, under ${kept})`);
  return null;
}

/**
 * room1 (roomKitKnobs.junkFirst, the owner's word of 2026-12-12: "first throw away useless things he really does not need, like
 * spider eyes or bones"): the kinds the room throws before the model is asked. The owner's two, a poisonous potato (no meal, no
 * use), and the ground's spoil the junk reflex keeps none of (junk.ts SPOIL_KEEP at 0; not its sand, which makes glass). Rotten
 * flesh is the body's last food (food.ts, 7l) and stays the model's to name.
 */
export const JUNK_FIRST: ReadonlySet<string> = new Set(["spider_eye", "bone", "poisonous_potato", "leaf_litter", "moss_carpet", "short_grass", "cobweb", "pointed_dripstone"]);
/** room1: what the room throws first, in words (its event, its line, the made room's words). */
export const JUNK_FIRST_WHY = "junk first: of no use to the task or the kit, thrown by the body before the model is asked";

/** room1: the bones the bed's dye takes now (woolDye.ts woolFor: the odd wool dyed white of bone meal, 3 a bone); none with a bed carried. */
export function bedBones(carried: Readonly<Record<string, number>>): number {
  if (Object.keys(carried).some((name) => /_bed$/.test(name) && (carried[name] ?? 0) > 0)) return 0;
  const meal = woolFor(carried).dye?.boneMealToMake ?? 0;
  return Math.ceil(meal / 3);
}

/** room1: whether the words (the goal and the step) name an item: "spider_eye" as "spider eye(s)" too, "bone" as "bones". */
export function namesItem(words: string, item: string): boolean {
  const parts = item.replace(/^minecraft:/, "").split("_").map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`\\b${parts.join("[ _]")}(s|es)?\\b`, "i").test(words);
}

/**
 * room1 (pure): the stacks the room throws first, whole: those of JUNK_FIRST kinds that `keep` leaves (the call's gathering, the
 * goal's items, what the goal or the step names, the throw's own keeps), the bones only while the bed's dye takes none of them
 * (bedBones). In slot order.
 */
export function junkFirst<S extends { slot: number; name: string; count: number }>(stacks: readonly S[], keep: (name: string) => boolean = () => false): S[] {
  const carried: Record<string, number> = {};
  for (const s of stacks) carried[s.name] = (carried[s.name] ?? 0) + s.count;
  const bones = bedBones(carried) > 0;
  return stacks.filter((s) => JUNK_FIRST.has(s.name) && !keep(s.name) && !(s.name === "bone" && bones)).sort((a, b) => a.slot - b.slot);
}

export interface RoomAnswer {
  /** What to throw out and how many of each (all of a kind is its whole count); empty: nothing is surely unneeded. */
  items: Array<{ item: string; count: number }>;
  /** One short sentence: why these can go (or why nothing can). */
  reason: string;
}

export interface RoomOutcome {
  answer: RoomAnswer | null;
  /** The model's time and tokens for this request. */
  ms: number;
  inputTokens: number;
  outputTokens: number;
  error?: string;
}

export interface RoomAdvisor {
  advise(request: RoomRequest, signal: AbortSignal): Promise<RoomOutcome>;
  /**
   * 8t: what of the task an answer holds for (the goal and the step it is on): an answer asked ahead (makeRoom.ts
   * roomAhead) is used only while this is the same. None: the answer holds for the advisor's whole time.
   */
  stamp?(): string;
}

const advisors = new WeakMap<Bot, RoomAdvisor>();

/** The brain gives the body its advisor (null takes it back). */
export function setRoomAdvisor(bot: Bot, advisor: RoomAdvisor | null): void {
  if (advisor) advisors.set(bot, advisor);
  else advisors.delete(bot);
}

export function roomAdvisorOf(bot: Bot): RoomAdvisor | null {
  return advisors.get(bot) ?? null;
}

/**
 * What the body keeps carried by its own rules, for the request (the owner: the model gets "the information what
 * belongs in the base kit"): the Nether set and kit (netherKit.ts), the wood reserve (6c), doors (8a), the spare
 * pickaxe (7p), the bed (7v), the iron helmet (7v), coal and food (6n, 6o), the bow's things (6f, 6h; 11k: no count of
 * arrows). Facts, not a verdict: whether the task needs them is the model's call.
 */
export function kitLines(): string[] {
  return [
    `For the Nether: ${FULL_NETHER_SET}; the Nether kit also carries ${KIT_EXTRAS}.`,
    `Wood always carried: ${WOOD_RESERVE_TARGET} planks' worth (${WOOD_RESERVE_TARGET_LOGS} logs of one overworld kind), never under ${WOOD_RESERVE_MIN}; logs, planks and sticks of any wood: a table, sticks, a shield, a boat anywhere.`,
    // 19g (tableKit.ts, the owner's word of 2026-12-03): a crafting table always carried; with none, 4 planks kept for one.
    // 19g4 (tableKit.ts hold, the owner's word of 2026-12-04): no table made ahead; the wood kept becomes one when a craft needs it.
    ...(tableKitKnobs.kit || tableKitKnobs.hold
      ? [
          tableKitKnobs.hold
            ? "A crafting table always carried (one; the body takes back every one placed); with none carried, 4 planks' worth of wood kept as it is, made into a table when a craft needs one."
            : "A crafting table always carried (one; the body makes it of 4 planks when none is, and takes back every one placed); with none carried, 4 planks' worth of wood kept for it."
        ]
      : []),
    "Doors: 3 doors of any wood (oak_door, cherry_door and the like) carried for air under water.",
    "Pickaxes: two of stone or better carried (stone_pickaxe, iron_pickaxe or better), the second the spare; an iron helmet worn outside the Nether.",
    // 2026-11-26 (z10t-s6: the room threw the only pickaxes, wooden ones made in the Nether with no stone about, three
    // times as "below the kit's stone or better"; the bot then had none to dig with, the owner's "never dig by hand"):
    // with fewer than two of stone or better, the best others carried stand in for them.
    "With fewer than two of stone or better carried, the best other pickaxes carried (wooden or golden) are kept in their place: never the last pickaxes thrown.",
    "A bucket (a water bucket for falls and fire).",
    // The owner, 2026-11-26 (z10m-s7's room threw 4 iron ingots once the iron set was worn): iron already carried belongs
    // to the kit, for tools where they are needed (a pickaxe in the Nether when all broke), not searched for.
    "Iron: the iron ingots and raw iron already carried, kept (one stack is enough): tools where they are needed, a pickaxe in the Nether when all broke, a bucket, a shield; not searched for.",
    // 11s, the owner's word (2026-11-27): the golden helmet is out of the Nether's gate; the gold found goes along for it.
    "Gold: the golden helmet and the raw gold, gold ingots and gold nuggets already carried, kept: the helmet piglins leave alone (5 ingots, 9 nuggets an ingot; the body makes it); the rest of its gold comes from the Nether's nether_gold_ore, not searched for.",
    "A bed, or 3 wool of one colour (other colours dyed white with bone meal from a bone) and 3 planks: the body sleeps at night.",
    // 25f (roomFood.ts, the owner's word of 2026-12-10): z25f's room read "up to 64" as a cap and threw 4 cooked rabbit as "surplus
    // beyond the 64-meal reserve"; the body keeps all food now, and the line says so (measured: roomFood25f.series.ts).
    roomFoodKnobs.words
      ? "Food: all the meals carried, and raw meat and fish, kept (food is never thrown out: the body refuses it); raw meat is cooked by the body with coal (16 coal kept) in a furnace carried."
      : `Food: up to ${GATHER_MEALS} meals for the whole run; raw meat is cooked by the body with coal (16 coal kept) in a furnace carried.`,
    // room1 (roomKitKnobs.plain, the owner's word of 2026-12-12: the 32 "were only ever meant as a reserve and not as a
    // maximum"): the plain blocks a line of their own, for every task and world, a floor kept and no number to gather to.
    ...(roomKitKnobs.plain
      ? [`Plain blocks (cobblestone, cobbled deepslate, netherrack and the like) for pillars, bridges over lava and walls: ${PLAIN_KEPT_ROOM1} of those carried are kept when room is made, in every world (a reserve kept, not a number to gather).`]
      : []),
    // 11k, the owner's word (2026-11-26): no count of arrows for the End; what is carried is kept, the feathers made into
    // arrows once the eyes are thrown (the pack "stronghold"), gravel only for that flint. room1 (bowKit.ts): the bow of 3 string
    // made by the body in every world (bowKitKnobs.anywhere), the string never thrown in the End run (bowKitKnobs.string).
    `For the End: ${endBowWords()}the arrows and the feathers carried (no count of arrows is needed; the feathers become arrows with flint from gravel once the eyes are thrown), ender pearls, blaze rods${roomKitKnobs.plain ? "" : "; 32 or more cobblestone or other plain blocks for pillars, bridges and walls"}.`
  ];
}

/** room1: the End line's bow (kitLines): what the body does of string and keeps of it, by bowKit.ts's knobs; "the bow, " with both off. */
function endBowWords(): string {
  const parts = [bowKitKnobs.anywhere ? "the body makes it of 3 string carried when none is carried" : "", bowKitKnobs.string ? "string is never thrown out" : ""].filter(Boolean);
  return parts.length > 0 ? `the bow (${parts.join("; ")}), ` : "the bow, ";
}

/** The answer's items in words: "12 raw_copper, 2 oak_sapling". */
export function itemsWords(items: ReadonlyArray<{ item: string; count: number }>): string {
  return items.map((i) => `${i.count} ${i.item}`).join(", ");
}

/** One whole or partial throw from a slot: a whole stack frees its slot (a player's Ctrl+Q), a part only lightens it (Q). */
export interface Toss {
  slot: number;
  item: string;
  count: number;
  whole: boolean;
}

/**
 * 20f2 (docs/phases/20f2.md), the owner's word of 2026-12-04 (translated): "rods must never be thrown away for
 * crafting, nor the powder, in the End run when there is no room left". In the End run (bowLock.ts isEndRun) the room's throw
 * never takes them, whatever the model names (throwOrder's `keep`); a craft's result is never thrown either (craftRoom.ts), and
 * the body's own throw never named them (leastNeeded, junk.ts). ROOM_END_KEEPS=off: the line.
 */
export const END_RUN_KEEPS: ReadonlySet<string> = new Set(["blaze_rod", "blaze_powder"]);
/**
 * 20f3 (docs/phases/20f3.md), the owner's word of 2026-12-04 on 20f2's second question: in the End run the eyes of
 * ender and the ender pearls are never thrown for room either, whatever the model names (makeRoom.ts roomKeeps with
 * makeRoomKnobs.endEyes; ROOM_END_EYES=off: 20f2's rods and powder only). 10l's MUST_PICK already picks them up.
 */
export const END_RUN_EYE_KEEPS: ReadonlySet<string> = new Set(["ender_eye", "ender_pearl"]);

/**
 * The model's answer as throws from what is carried (pure): each item it names that is carried, at most its carried
 * count (asked for more, all of it), the smallest stacks first and whole, so that each frees its slot; what is left of a
 * count comes off the next stack. Items not carried are refused (named back), nothing else is judged. 19g (tableKit.ts
 * roomKeepsTable, the owner's word): the kit's last crafting table is kept, and with none carried the wood down to 4 planks'
 * worth (`kept` says what). 20f2: `keep`, items never thrown (the End run's rods and powder, END_RUN_KEEPS), named in `kept`.
 * dia1: `keepWhy`, the words of an item kept for another reason than the End run's (makeRoom.ts: the diamonds while they make
 * gear). dia1, part two (roomReserves.ts reserveCheck): `slots`, the reserves' tools: the slots never thrown, and of those
 * beyond, the higher ranked thrown first (the most worn and the worst); the line took the smallest stack first, for tools the
 * first slot of the name (z22a at 133.2: the iron pickaxe of 51 %, the one of 4 % kept).
 */
export function throwOrder(answer: RoomAnswer, stacks: ReadonlyArray<{ slot: number; name: string; count: number }>, keep: ReadonlySet<string> = new Set(), keepWhy: Readonly<Record<string, string>> = {}, slots?: { reserved: ReadonlySet<number>; rank: ReadonlyMap<number, number> }): { tosses: Toss[]; refused: string[]; clipped: string[]; kept: string[] } {
  const asked = new Map<string, number>();
  for (const { item, count } of answer.items) {
    const name = item.replace(/^minecraft:/, "").trim();
    if (!name || !Number.isFinite(count) || count <= 0) continue;
    asked.set(name, (asked.get(name) ?? 0) + Math.floor(count));
  }
  // 19g (tableKit.ts, the owner's word): never the kit's last crafting table; with none carried, the wood only down to 4 planks' worth.
  const all: Record<string, number> = {};
  for (const s of stacks) all[s.name] = (all[s.name] ?? 0) + s.count;
  const table = roomKeepsTable(all, asked);
  const tosses: Toss[] = [];
  const refused: string[] = [];
  const clipped: string[] = [];
  const endKept: string[] = [];
  for (const [name, count] of asked) {
    const stacksOf = stacks.filter((s) => s.name === name);
    const of = stacksOf.filter((s) => !slots?.reserved.has(s.slot)).sort((a, b) => (slots?.rank.get(b.slot) ?? 0) - (slots?.rank.get(a.slot) ?? 0) || a.count - b.count);
    const carried = stacksOf.reduce((n, s) => n + s.count, 0);
    if (carried === 0) {
      refused.push(`${name}: not carried`);
      continue;
    }
    // 20f2: the End run's rods and powder are never thrown for room.
    if (keep.has(name)) {
      endKept.push(`${name} (${keepWhy[name] ?? "never thrown in the End run"})`);
      continue;
    }
    const may = Math.min(count, table.allowed.get(name) ?? count);
    if (may <= 0) continue;
    let left = Math.min(may, carried);
    if (count > carried) clipped.push(`${name}: ${count} asked, ${carried} carried`);
    for (const s of of) {
      if (left <= 0) break;
      if (left >= s.count) {
        tosses.push({ slot: s.slot, item: name, count: s.count, whole: true });
        left -= s.count;
      } else {
        tosses.push({ slot: s.slot, item: name, count: left, whole: false });
        left = 0;
      }
    }
  }
  return { tosses, refused, clipped, kept: [...table.kept, ...endKept] };
}

/** The slots a set of throws frees. */
export function slotsFreed(tosses: readonly Toss[]): number {
  return tosses.filter((t) => t.whole).length;
}

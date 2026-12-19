// The crafting table in the base kit (round 19g, docs/phases/19g.md). z19a-s1 (the line e8efd24d, server 1) went into the End
// at 335.4 min with one stone pickaxe, 41 sticks and 128 cobblestone, and no crafting table and no planks to make one: the
// pickaxe broke there, crystals stood, and the run ended in a death (426.4 min). How the table and the wood went:
// - 313.96 min: a program's mc.craft("stone_pickaxe", 2) set the carried table down (one of two); 9i's take-back at the
//   program's end was cut by the defend reflex while digging it: "left it standing (cut while digging it; remembered)".
// - 320.6 min, in the stronghold search's shaft at (15316, 26, 7140): the model's own mc.craft("stick", 40) turned the last 20
//   planks into sticks (a table carried then: nothing kept them), then its mc.place("crafting_table", {15315, 27, 7140}) set
//   the other table down to make one stone pickaxe at it; the program ended and nothing took a table the model had placed
//   back. From then on no table and no planks: the spare pickaxe could not be made again.
//
// The owner's word (2026-12-03, translated): "He should always have a crafting table with him in his base kit. After
// use he always picks the placed one up again, so that one is always in the inventory; that holds for one the model placed
// itself too. If he has none in the inventory at the moment, he always keeps at least 4 planks to craft one, and he may use
// these planks for nothing else, not for the model's own crafts either."
//
// So, three parts, each a knob (tableKitKnobs; TABLE_KIT=line: all three off, the line):
// - kit: a crafting table belongs to the base kit (roomChoice.ts kitLines says so to the room's model). With none carried the
//   body makes one between programs, of carried wood (earlyGear.ts: the first thing of the quiet moment's second tier, in the
//   inventory's grid): of 4 planks of any kinds, else of a log cut into planks when two or more logs' worth is carried (a lone
//   log stays one: it is the 4 planks' worth kept below, and it may be what a task gathers). The room never throws the last one
//   (roomChoice.ts throwOrder), and the junk rule never named one (junk.ts: plain blocks and spoil only).
// - placed: a crafting table the program places itself (mc.place, mc.placeNearby) is the program's run's table as 9i's own
//   (crafting.ts TableKeep): crafts at it count it, the program's first call other than a craft or a look takes it back first,
//   the program's end takes it back; cut, it is left standing and remembered (a "placed" event), as 9i's. Memory hears of none
//   taken back.
// - reserve: with no table carried (nor one of the bot's own standing for the craft: set down by the body, kept by the run),
//   a craft never brings the wood carried under TABLE_PLANKS planks' worth (planks, logs 4 each: woodReserve.ts), the model's
//   mc.craft and the body's own alike, the craft of the table itself excepted. The craft stops before such a step and says why
//   (missing_ingredients). Under 4 planks' worth before the craft there is no table's wood to keep, and the craft goes on. The
//   room never throws wood under 4 planks' worth while no table is carried.
//
// 19g2 (docs/phases/19g2.md), 19g's open point 1: a table left by a cut is fetched. 9i's take-back cut by a reflex (z19a-s1 at
// 313.96 min: the defend reflex cut the dig at the program's end, "left it standing (cut while digging it; remembered)") left the
// table standing and nothing went back for it. The hole 19g left: a table carried, all the planks used (the owner's word allows
// it), then the last table left by a cut. The owner's word (2026-12-04, translated): fetch it when it is near (about
// 16 blocks) and there is no danger, "but only when he has no crafting table in the inventory now; with one he need not dig up
// every crafting table near". So, a fourth part (TABLE_KIT_FETCH=off; TABLE_KIT=line too):
// - fetch: a crafting table a cut left standing (crafting.ts takeStationBack notes it: the take-back of 9i, 19g's placed, 6s's
//   own station, cut by a reflex, a death or the time) is taken back before the program's next call that is not a craft or a
//   look, where 9i's take-back acts (crafting.ts keepTablesFirst): only with no crafting table carried, the table within
//   TABLE_FETCH_NEAR of the bot in its dimension and still there, a way to it as a station's (crafting.ts shortWayTo: at most 20
//   blocks, nothing dug or built), no danger by 7x's rule for going back to a station left behind (cook.ts backUnsafe: health,
//   food, no shooter, group or creeper about the bot or the table, the night in poor gear), not in a reaction. With a table
//   carried it stands. Fetched or found gone, it is forgotten; cut again, noted again.
//
// 19g3 (docs/phases/19g3.md), 19g2's open point 1: the quiet moment between programs comes first. With 4 planks or more and no
// table carried, the kit (earlyGear.ts) made a new table there before the next program's first call could fetch the one a cut
// left, which then stood; 4 planks' worth spent each time. The z20 batch (58b554ce) did so 4 times with the left table 1.7 to 7.4
// blocks off, within a minute of the cut (z20a-s1 at 106.35 and 317.84 min, z20d-s5 at 123.60, z20g-s8 at 101.86; three of them cut a
// log for it). The owner's word (2026-12-04, the coordinator's recommendation taken): the quiet moment fetches a left
// table near before it makes a new one of planks; wood ran short in z20d-s5, so the left table near comes first; the same rules
// as 19g2's fetch (within 16 blocks, no table carried, 7x's danger rule clear); the danger rule stays as it is. So, a fifth part
// (TABLE_KIT_QUIET=off; TABLE_KIT=line too):
// - quiet: when the quiet moment would make the kit's table (tableKitPlan: of 4 planks, or a log cut first), a table a cut left
//   that 19g2's fetch would take now (crafting.ts leftTableNear: the nearest noted one within TABLE_FETCH_NEAR in the bot's
//   dimension, still a crafting table, cook.ts backUnsafe clear) is fetched instead (tableKitStep; crafting.ts fetchLeftTableWhy,
//   the walk as a station's within 20, nothing dug or built). Only when that fetch brings no table (no short way, cut, gone) is
//   one made of the planks, as before. Danger, a table beyond 16 or none left: the make as before. With fewer than 4 planks
//   the moment makes nothing and does not fetch either: the next program's call does (19g2).
//
// 19g4 (docs/phases/19g4.md), the owner's word on 19g3's questions (2026-12-04, translated): "when he has no
// crafting table in the inventory at the moment, he keeps at least the 4 planks for another one reserved in the inventory, even
// when a model wants to use them. So that when, for example, he has placed one and cannot fetch it back right now, he does not
// at once craft another one and then fetch the old one after all and have 2. And so he always has the means to make a new one
// when he wants to craft something and has no table, and at that moment it is certain that an old table can no longer be used
// or dug up." And: "he does not craft another table at once, but simply leaves the 4 wood as they are." So three parts more
// (TABLE_KIT=line turns them off with the others):
// - hold (TABLE_KIT_HOLD=off): the quiet moment never makes a table, nor cuts a log for one. With none carried it only fetches
//   one a cut left (19g3's rules: within 16, a short way, 7x's danger rule clear), with any wood or none (19g3's question 2: the
//   fetch no longer needs 4 planks). The wood stays as it is, planks or logs. The reserve's words no longer say
//   mc.craft("crafting_table") first, and the room's kit line says the table is made when a craft needs one.
// - spend (TABLE_KIT_SPEND=off): the 4 planks' worth kept against the other spenders while no table is carried (tableWoodSpare):
//   the model's mc.place and mc.placeNearby of wood (crafting.ts placeKept), the walls' planks (wallBlocks.ts), the build hands'
//   wood (buildHands.ts), mc.smelt's wood fuel and wood smelted into charcoal (crafting.ts smelt, smeltFuel). The crafts kept it
//   since 19g (reserve), the room's throw too (roomKeepsTable), the body's cooking keeps 32 (cook.ts reserveHolds), and the
//   pillar, the bridge and the walk's scaffolding take no wood (pillar.ts PILLAR_BLOCKS, lavaBridge.ts BRIDGE_BLOCKS). Under 4
//   planks' worth there is nothing to keep (as 19g).
// - craft (TABLE_KIT_CRAFT=off): a table is made only when a craft needs one, and only once no table is carried, none stands
//   near to use and none a cut left can be fetched now: the program's craft fetches a table a cut left (19g2's fetch, its rules:
//   danger holds it, and then the craft makes one, 19g3's question 1) before it makes one of the wood (crafting.ts tablePlan,
//   craftAtOwnTable); and a table is made of 4 planks of mixed kinds too (the reserve is 4 planks of any kinds, mixedPlanks.ts).
//
// 19g5 (docs/phases/19g5.md), the owner's word on 19g4's open point 3 (2026-12-04, his question 77: "Yes, adopt all the
// recommendations as they are"): only the program's crafts fetched a table a cut left before they made one; the body's own
// crafts kept their own table handling. They too fetch it first, by 19g2's fetch and its rules (within 16, a short way, 7x's
// danger rule), before they make one of the reserve; not in danger (then the make, as 19g3's question 1), and never for the air's door or another
// emergency's craft (life first). So one part more (TABLE_KIT=line turns it off with the others):
// - body (TABLE_KIT_BODY=off): the body's crafts that would make a table (crafting.ts craftWith: none carried, none at hand or a
//   short walk off, tablePlan's make) fetch a table a cut left first, in the reaction that runs them (the early gear's tiers, the
//   bed, the gold watch's pieces, the cook's furnace, mc.smelt's furnace, the better sword, the boat, the 9f pickaxe, the cast's
//   pickaxe, the hunt's sword, the bread, the stew's bowl: tableFetchAtCraft). The emergencies craft with crafting.ts
//   craftForLife (the air's door, doorAir.ts; the arm-up's sword, armUp.ts, the defend's rearm too): no fetch, the make at once.
//   The body's explicit makes of a table (the bed's and the cook's "made", the arm-up's, the door's) come only with no table
//   within 16 (their own look, findBlock 16), so no table a cut left is there to fetch; they stay as they were.
//
// 20d3 (docs/phases/20d3.md), the owner's word of 2026-12-05 on 20d2's question 3 (his 109): a table a cut left that
// the fetch reaches only through obsidian or a portal's frame: never break obsidian or a portal's frame for the fetch; walk round
// it; else a new table of the 4 planks' worth kept (19g4). 15a's hbroken drill (20d2's record, section 1; again on this round's
// base): before the program's mc.wait the fetch found its short way (19g2's shortWayTo plans to a stand in sight), but the bot
// stood 0.3 off the arrival portal's frame on its other side with the table within reach; the dig (crafting.ts takeStationBack,
// cook.ts digBack, blocks.ts mine) walks only to reach, not to sight, so it walked nowhere and dug the frame's obsidian in the way
// for 41 s (an iron pickaxe: no drop), the portal broken. So one part more (TABLE_KIT=line turns it off with the others):
// - round (TABLE_KIT_ROUND=off): the fetch (crafting.ts fetchLeftTableWhy: before a program's call, in the quiet moment, before a
//   craft's make) first walks to a stand with the table in reach and in sight (nav.ts goWithinReach), on foot: nothing dug or
//   built, as 19g2's way; and its dig breaks none of TABLE_FETCH_SPARED in the way (blocks.ts MineOptions.spare). No stand
//   reached: the table is not fetched now (its way missing for TABLE_FETCH_AGAIN_MS, as 19g2's), and a craft that needs a table
//   makes one of the 4 planks' worth (19g4's craft, 19g5's body crafts). A frame met at the dig all the same: left standing, as a
//   failed dig (forgotten), and the craft makes one.
// 19g6 (docs/phases/19g6.md), the owner's word on 19g5's open point 3 (2026-12-05, his question 116: "yes, the recommendations
// are all fine"): the arm-up (armUp.ts) sets a table of its own down for the sword when none stands within 16 (the carried one, or
// one made of 4 planks), and left it standing since 5i, noted nowhere: once the bot walked off, the next craft that needed a table
// made another. It takes that table back after the sword when no mob is near; with a mob near it leaves it (safety first) and
// notes it as left (19g2's book, crafting.ts noteLeftByCut), so 19g2's fetch takes it back later (within 16, no table carried,
// 7x's danger rule). His questions 114 (the bed at night in poor gear fetches no left table: 7x's rule stays whole) and 115 (the
// arm-up's sword never fetches a left table: life first, craftForLife) keep. So one part more (TABLE_KIT=line turns it off too):
// - arm (TABLE_KIT_ARM=off): the arm-up's own table taken back after the sword (crafting.ts takeStationBack: dug, its drop made
//   sure of), the dig watched and stopped when a mob comes near; with a mob near (armUp.ts armTableHeld: the rule the quiet
//   sword's steps keep, 16i's make_sword, gearDanger.ts gatherDanger by the gear worn and choreCut, over the mobs the bot knows,
//   no health floor) left standing and noted for the fetch; in a fight (rearm.ts: 16i's sword remade, the fight on after it)
//   left and noted at once. Memory hears of the table only when it is left (no "placed" event at its setting down, as 6s's
//   stations and 19g's placed table).
import type { Vec3Like } from "../core/worldState";
import { mixedPlanksOn } from "./mixedPlanks";
import { woodKind, woodReserve } from "./woodReserve";

const on = (name: string): boolean => (process.env[name] ?? "on").trim().toLowerCase() !== "off";
const line = (): boolean => (process.env.TABLE_KIT ?? "on").trim().toLowerCase() === "line";

/** 19g: the three parts of the kit's table (docs/phases/19g.md); TABLE_KIT=line turns all three off. */
export const tableKitKnobs = {
  /** The base kit's table: made of carried wood between programs when none is carried (earlyGear.ts). */
  kit: !line() && on("TABLE_KIT_MAKE"),
  /** A crafting table the program places (mc.place, mc.placeNearby) taken back after its use (crafting.ts placeKept). */
  placed: !line() && on("TABLE_KIT_PLACED"),
  /** With no table carried, the last 4 planks' worth of wood kept for one (crafting.ts craftAt, roomChoice.ts throwOrder). */
  reserve: !line() && on("TABLE_KIT_RESERVE"),
  /** 19g2: with none carried, a table a cut left standing near fetched before the program's next call (crafting.ts fetchLeftTable). */
  fetch: !line() && on("TABLE_KIT_FETCH"),
  /** 19g3: the quiet moment fetches a table a cut left near instead of making the kit's table of planks (earlyGear.ts). */
  quiet: !line() && on("TABLE_KIT_QUIET"),
  /** 19g4: the quiet moment makes no table (nor cuts a log for one); with none carried it only fetches one a cut left, any wood. */
  hold: !line() && on("TABLE_KIT_HOLD"),
  /** 19g4: with none carried, the 4 planks' worth kept against places, walls, build hands and mc.smelt's fuel and input. */
  spend: !line() && on("TABLE_KIT_SPEND"),
  /** 19g4: the program's craft fetches a table a cut left before it makes one; a table made of mixed planks too (crafting.ts). */
  craft: !line() && on("TABLE_KIT_CRAFT"),
  /** 19g5: the body's own crafts fetch a table a cut left before they make one; an emergency's craft never (crafting.ts craftForLife). */
  body: !line() && on("TABLE_KIT_BODY"),
  /** 20d3: the fetch walks round to the table in sight, on foot, and breaks no obsidian or portal frame for it (crafting.ts fetchLeftTableWhy). */
  round: !line() && on("TABLE_KIT_ROUND"),
  /** 19g6: the arm-up's own table taken back after the sword when no mob is near, else left and noted for the fetch (armUp.ts). */
  arm: !line() && on("TABLE_KIT_ARM")
};

/** A crafting table: 4 planks of any kinds (vanilla's #planks, mixedPlanks.ts). */
export const TABLE_PLANKS = 4;
/** 19g: a log is cut for the kit's table only with this much wood carried (two logs' worth): a lone log stays a log. */
export const TABLE_CUT_WOOD = 2 * TABLE_PLANKS;

/** Planks' worth of the wood carried (planks 1, a log, stem or wood block 4, a bamboo block 2: woodReserve.ts). */
export function tableWood(inventory: Readonly<Record<string, number>>): number {
  return woodReserve({ ...inventory }).planks;
}

/** 19g: the reserve's words: why a craft stopped (crafting.ts) and what the model can do. */
export const TABLE_RESERVE_WORDS = `no crafting table is carried, so the last ${TABLE_PLANKS} planks' worth of wood is kept to make one (the kit's table): mc.craft("crafting_table") first, or get more wood`;

/** 19g4 (hold): why the wood is kept, with no table made ahead: it becomes a table when a craft needs one. */
export const TABLE_KEPT_WORDS = `no crafting table is carried, so the last ${TABLE_PLANKS} planks' worth of wood is kept as it is to make one when a craft needs a table (the kit's table)`;

/** 19g4: the reserve's words for a craft (19g's, without "mc.craft("crafting_table") first" when the moment holds the make). */
export function tableReserveWords(hold = tableKitKnobs.hold): string {
  return hold ? `${TABLE_KEPT_WORDS}: get more wood` : TABLE_RESERVE_WORDS;
}

/**
 * 19g4 (spend): how many of `item` may go now (pure), with `spent` going too (an input smelted beside its fuel): all carried
 * beyond `spent`, unless the knob is on, no crafting table is carried, the item is wood (tableWood) and 4 planks' worth or more
 * is carried; then only what leaves 4 planks' worth after `spent` and it. Under 4 planks' worth there is nothing to keep (19g).
 */
export function tableWoodSpare(carried: Readonly<Record<string, number>>, item: string, spent: Readonly<Record<string, number>> = {}, knob = tableKitKnobs.spend): number {
  const have = Math.max(0, (carried[item] ?? 0) - (spent[item] ?? 0));
  const unit = tableWood({ [item]: 1 });
  if (!knob || unit <= 0 || (carried.crafting_table ?? 0) > 0 || tableWood(carried) < TABLE_PLANKS) return have;
  const left: Record<string, number> = { ...carried };
  for (const [name, n] of Object.entries(spent)) left[name] = Math.max(0, (left[name] ?? 0) - n);
  return Math.max(0, Math.min(have, Math.floor((tableWood(left) - TABLE_PLANKS) / unit)));
}

/** 19g4 (spend): the model's place of wood that would take the table's 4 planks' worth: its words, or null (pure). */
export function tableWoodPlaceRefusal(carried: Readonly<Record<string, number>>, item: string, knob = tableKitKnobs.spend): string | null {
  if ((carried[item] ?? 0) === 0 || tableWoodSpare(carried, item, {}, knob) >= 1) return null;
  return `no ${item} to place beyond the wood kept for a crafting table: ${TABLE_KEPT_WORDS}; place another block, or get more wood`;
}

/**
 * 19g: whether a craft step from `before` to `after` (the inventory before and after one craft) eats into the table's wood:
 * the reserve on, no table of the bot's own (`ownTable`), not the table's own craft, the wood TABLE_PLANKS or more before and
 * under it after. Pure.
 */
export function cutsTableWood(before: Readonly<Record<string, number>>, after: Readonly<Record<string, number>>, item: string, ownTable: boolean, reserve = tableKitKnobs.reserve): boolean {
  if (!reserve || ownTable || item === "crafting_table") return false;
  const was = tableWood(before);
  return was >= TABLE_PLANKS && tableWood(after) < TABLE_PLANKS;
}

/** 19g: the kit's table to make now: a log of `log`'s kind cut into 4 planks first, or none (planks carried). */
export interface TableMake {
  cut: { log: string; planks: string } | null;
  /** 19g3: a table a cut left near, fetched first (crafting.ts fetchLeftTableWhy); the make only when that brings none. */
  fetch?: LeftNear;
  /** 19g4 (hold): false: only the fetch, no table made when it brings none (the wood kept as it is). */
  make?: boolean;
}

/** 19g3: a table a cut left that the quiet moment would fetch now (crafting.ts leftTableNear): where, and how far from the feet. */
export interface LeftNear {
  at: Vec3Like;
  distance: number;
}

/**
 * 19g: the base kit's crafting table to make now (pure), or null with the reason: none carried; 4 planks carried (any kinds; of
 * one kind with MIXED_PLANKS=off, mixedPlanks.ts), or
 * a log (or a stem, not stripped) to cut with TABLE_CUT_WOOD or more wood carried; a free slot for the table (two when a cut
 * makes a new stack of planks).
 */
export function tableKitPlan(carried: Readonly<Record<string, number>>, free: number, knob = tableKitKnobs.kit, mixed = mixedPlanksOn()): { plan: TableMake | null; why: string } {
  if (!knob) return { plan: null, why: "the kit's table off" };
  if ((carried.crafting_table ?? 0) > 0) return { plan: null, why: "a crafting table carried" };
  const kinds = Object.entries(carried).filter(([name, c]) => /_planks$/.test(name) && c > 0);
  const planks = mixed ? kinds.reduce((n, [, c]) => n + c, 0) : Math.max(0, ...kinds.map(([, c]) => c));
  if (planks >= TABLE_PLANKS) {
    if (free < 1) return { plan: null, why: `no room (${free} free slots)` };
    return { plan: { cut: null }, why: `no crafting table carried, ${planks} planks` };
  }
  const wood = tableWood(carried);
  const log = Object.entries(carried)
    .filter(([name, c]) => c > 0 && /_(log|stem)$/.test(name) && !name.startsWith("stripped_") && woodKind(name) !== null)
    .sort((a, b) => b[1] - a[1])[0];
  if (!log) return { plan: null, why: wood > 0 ? `${wood} planks' worth of wood, no 4 planks nor a log` : "no wood" };
  if (wood < TABLE_CUT_WOOD) return { plan: null, why: `${wood} planks' worth of wood: kept as it is (a table's worth)` };
  const kind = woodKind(log[0]) as string;
  const plankName = `${kind}_planks`;
  const room = 1 + ((carried[plankName] ?? 0) === 0 && log[1] > 1 ? 1 : 0);
  if (free < room) return { plan: null, why: `no room (${free} free slots)` };
  return { plan: { cut: { log: log[0], planks: plankName } }, why: `no crafting table carried, ${wood} planks' worth of wood` };
}

/** 19g: the kit's table made, in the early gear's words. */
export function tableMadeWords(plan: TableMake): string {
  return plan.cut ? `a crafting table made of a ${plan.cut.log} cut into 4 ${plan.cut.planks} (the kit's table)` : "a crafting table made of 4 planks (the kit's table)";
}

/**
 * 19g3: the quiet moment's kit table (pure): tableKitPlan's make, and with `left` (a table a cut left that 19g2's fetch would take
 * now, crafting.ts leftTableNear) and the knob on, that table fetched first, the make kept for when the fetch brings none. No make
 * (a table carried, too little wood, no room, the kit off): nothing, and no fetch here either (the program's next call: 19g2).
 */
export function tableKitStep(carried: Readonly<Record<string, number>>, free: number, left: LeftNear | null, knobs: { kit: boolean; quiet: boolean; hold?: boolean } = tableKitKnobs, mixed = mixedPlanksOn()): { plan: TableMake | null; why: string } {
  // 19g4 (hold, the owner's word): no table made here; with none carried only a table a cut left fetched, whatever wood is carried.
  if (knobs.hold) {
    if ((carried.crafting_table ?? 0) > 0) return { plan: null, why: "a crafting table carried" };
    const wood = tableWood(carried);
    if (!knobs.quiet || !left) return { plan: null, why: `no crafting table carried, ${wood} planks' worth of wood: kept as it is (a table made of it when a craft needs one)` };
    if (free < 1) return { plan: null, why: `no room (${free} free slots)` };
    return { plan: { cut: null, fetch: left, make: false }, why: `no crafting table carried, ${wood} planks' worth of wood: ${tableFetchOnlyWords(left)}` };
  }
  const make = tableKitPlan(carried, free, knobs.kit, mixed);
  if (!make.plan) return make;
  if (!knobs.quiet || !left) return { plan: make.plan, why: `${make.why}: ${tableMadeWords(make.plan)}` };
  return { plan: { ...make.plan, fetch: left }, why: `${make.why}: ${tableFetchFirstWords(left, make.plan)}` };
}

/** 19g3: the quiet moment's words for a left table fetched first (the reaction's why). */
export function tableFetchFirstWords(left: LeftNear, plan: TableMake): string {
  const instead = plan.cut ? `cutting a ${plan.cut.log} for a new one` : "making a new one of 4 planks";
  return `the crafting table a cut left standing at (${left.at.x}, ${left.at.y}, ${left.at.z}), ${Math.round(left.distance)} blocks away, fetched back instead of ${instead} (the kit's table)`;
}

/** 19g4 (hold): the quiet moment's words for a left table fetched with no make behind it (the reaction's why). */
export function tableFetchOnlyWords(left: LeftNear): string {
  return `the crafting table a cut left standing at (${left.at.x}, ${left.at.y}, ${left.at.z}), ${Math.round(left.distance)} blocks away, fetched back (the kit's table; no new one made of the wood)`;
}

/**
 * 19g: of the throws the room's model asked for (`asked`, item to count, in its order), what the room may throw: never the last
 * crafting table carried; with none carried, wood only down to TABLE_PLANKS planks' worth (none of it when there is less). What
 * was kept back, in words. Pure.
 */
export function roomKeepsTable(carried: Readonly<Record<string, number>>, asked: ReadonlyMap<string, number>, knobs: { kit: boolean; reserve: boolean } = tableKitKnobs): { allowed: Map<string, number>; kept: string[] } {
  const allowed = new Map(asked);
  const kept: string[] = [];
  const tables = carried.crafting_table ?? 0;
  if (knobs.kit && asked.has("crafting_table") && tables > 0) {
    const may = Math.min(asked.get("crafting_table") as number, tables - 1);
    if (may < (asked.get("crafting_table") as number)) kept.push("crafting_table: the kit's table, kept");
    allowed.set("crafting_table", may);
  }
  if (knobs.reserve && tables === 0) {
    let budget = Math.max(0, tableWood(carried) - TABLE_PLANKS);
    for (const [name, count] of asked) {
      const unit = tableWood({ [name]: 1 });
      if (unit <= 0) continue;
      const may = Math.min(count, Math.floor(budget / unit));
      budget -= may * unit;
      if (may < count) kept.push(`${name}: ${count - may} kept for a crafting table (none carried)`);
      allowed.set(name, may);
    }
  }
  return { allowed, kept };
}

// ---- 19g2: a table left by a cut, fetched when none is carried ---------------------------------------------------------

/** 19g2: a left table this near the bot (from the feet to the block's middle) is fetched (the owner's "about 16 blocks"). */
export const TABLE_FETCH_NEAR = 16;
/** 19g2: a left table no way was found to is not planned again for this long (the planner's 0.8 s not spent before every call). */
export const TABLE_FETCH_AGAIN_MS = 20_000;

/** 19g2: a crafting table a cut left standing (crafting.ts notes it), for the fetch. */
export interface LeftTable {
  at: Vec3Like;
  dimension: string;
  /** When no way to it was found (shortWayTo): not planned again before TABLE_FETCH_AGAIN_MS after it. */
  noWayAt?: number;
}

/**
 * 19g2: the left table to fetch now (pure), or null with the reason: the knob on, no crafting table carried (`tables`), of the
 * tables a cut left the nearest in the bot's dimension within TABLE_FETCH_NEAR (from the feet to the block's middle) whose way was
 * not found missing in the last TABLE_FETCH_AGAIN_MS. The danger, the block still there and the way are the caller's.
 */
export function leftTableToFetch(left: readonly LeftTable[], view: { tables: number; feet: Vec3Like; dimension: string; now: number }, knob = tableKitKnobs.fetch): { table: LeftTable | null; why: string } {
  if (!knob) return { table: null, why: "the fetch off" };
  if (left.length === 0) return { table: null, why: "no table left by a cut" };
  if (view.tables > 0) return { table: null, why: "a crafting table carried: the one left stands" };
  const away = (l: LeftTable): number => Math.hypot(l.at.x + 0.5 - view.feet.x, l.at.y + 0.5 - view.feet.y, l.at.z + 0.5 - view.feet.z);
  const here = left.filter((l) => l.dimension === view.dimension);
  if (here.length === 0) return { table: null, why: "none left in this dimension" };
  const near = here.filter((l) => away(l) <= TABLE_FETCH_NEAR).sort((a, b) => away(a) - away(b));
  if (near.length === 0) return { table: null, why: `none within ${TABLE_FETCH_NEAR} (the nearest ${Math.round(Math.min(...here.map(away)))} blocks away)` };
  const ready = near.find((l) => l.noWayAt === undefined || view.now - l.noWayAt >= TABLE_FETCH_AGAIN_MS);
  if (!ready) return { table: null, why: "no way found to it lately" };
  return { table: ready, why: `no crafting table carried, one a cut left ${Math.round(away(ready))} blocks away` };
}

/**
 * 19g5: whether a craft that would make a crafting table now (none carried, none at hand or a short walk off: crafting.ts
 * tablePlan's make) first fetches one a cut left, and how (pure): the program's craft by 19g4's knob (craft), the body's own
 * by 19g5's (body), in the reaction that runs it (`reacting`, the fetch's own steering: crafting.ts fetchLeftTableWhy `own`);
 * an emergency's craft never (`lifeFirst`: the air's door, the arm-up's sword). The station line's last words (`when`), or null:
 * no fetch, the make at once. Within 16, the way and 7x's danger rule are the fetch's (19g2).
 */
export function tableFetchAtCraft(c: { item: string; program: boolean; lifeFirst: boolean; reacting: string | null }, knobs: { craft: boolean; body: boolean } = tableKitKnobs): { when: string; own?: string } | null {
  if (c.program) return knobs.craft ? { when: `before mc.craft("${c.item}") makes a new one` } : null;
  if (c.lifeFirst || !knobs.body) return null;
  return { when: `before the body's ${c.item} craft${c.reacting ? ` in ${c.reacting}` : ""} makes a new one`, ...(c.reacting ? { own: c.reacting } : {}) };
}

/**
 * 20d3: what the fetch of a table a cut left never breaks in the way (the owner's 109): obsidian, a Nether portal's frame (and a
 * ruined portal's crying obsidian). The portal block itself and an End portal's frame cannot be dug at all. 20d4 (stationBack.ts
 * STATION_SPARED, the owner's 142): every take-back of the body's own stations spares the same.
 */
export const TABLE_FETCH_SPARED: readonly string[] = ["obsidian", "crying_obsidian"];

/**
 * 20d3 (pure): how the fetch goes to the table it takes back: with `round`, first on foot to a stand with it in reach and in sight
 * (`walk`), and nothing of TABLE_FETCH_SPARED dug in the way (`spare`); the line: no walk of its own, the dig's (to reach, then
 * whatever lies between the eyes and it).
 */
export function tableFetchWay(knob = tableKitKnobs.round): { walk: boolean; spare?: readonly string[] } {
  return knob ? { walk: true, spare: TABLE_FETCH_SPARED } : { walk: false };
}

/** 20d3: why a fetch's walk round came to nothing (no words to the model: nothing was fetched, as with no short way). */
export function tableRoundWhy(why: string): string {
  return `no way round to it in sight on foot (${why}); obsidian and a portal's frame are never broken for it`;
}

/** 19g3: when the quiet moment's fetch is said (the station line's last words, tableFetchWords). */
export const TABLE_QUIET_WHEN = "in the quiet moment between programs";

/** 19g2: the fetch's words (a station line the model reads): where, how far, what came of it, when. */
export function tableFetchWords(at: Vec3Like, distance: number, back: string, when: string): string {
  const how = back === "took it back" ? "fetched it back (no crafting table carried; the kit keeps one)" : back;
  return `the crafting table a cut left standing at (${at.x}, ${at.y}, ${at.z}), ${Math.round(distance)} blocks away: ${how} (${when})`;
}

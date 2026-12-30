// Wood always carried (round 6c, the owner's rule of 2026-11-19: "wood belongs to the default kit; the
// bot should always have it with it, to craft things in an emergency"). In the r1 runs of that day the
// bot rebuilt from nothing for up to an hour after a death; a few logs on it make a crafting table,
// sticks, a shield's planks and a boat at once, wherever it is.
//
// The amount, in planks (a log, a wood block or a stem is 4 planks, a bamboo block 2):
//   a crafting table 4 + sticks for a stone pickaxe, sword and axe (5 sticks: two crafts of 2 planks) 4
//   + a shield 6 (with an iron ingot) + a boat 5 (of one overworld kind: no crimson or warped boat)
//   = 19, so 20 (5 logs) was the least that does each of them once (6c's floor); since 2026-11-28 the owner's
//   floor is 32 (8 logs: that and two shields more, the owner's shield rule: 3 in the Nether, a broken one
//   replaced at once) and the restock 64 (16 logs), so one craft or a long dig does not leave it short.
// What it costs: logs stack to 64, so 16 of one kind are one slot of the 36 (two with planks or a
// second kind); 16 logs are about four trees, a minute or two with an axe. Sticks are kept too (never
// spoil), but count for nothing here: they make no table, shield or boat.
// 2026-11-28, the owner (z11z-s3 in a cave with no pickaxe and no wood, digging stone by hand: "that is simply the result
// of bad planning, i.e. too few wood reserves"): "raise the limit to 32 planks, and the gathering at the start should be
// raised to at least 16 logs". So the reserve never under 32 planks' worth (8 logs: the 19 above and
// two shields more, with room), and the first gathering and every restock bring 16 logs (64 planks' worth, one stack); 18j: 24
// logs (96); wood1: 26 (104), below.
/** Below this many planks' worth the reserve is short (8 logs). */
export const WOOD_RESERVE_MIN = 32;
/**
 * 18j, the owner's word (2026-12-03, on z18b-s2: "that at the start, when farming wood, simply enough gets mined, and
 * maybe rather raise it"): z18b-s2 got 27 logs in the overworld (9 by 10 min, 6 by 20, 10 at 46, 2 at 84: the first gathering 15 logs'
 * worth with what it had made of them), used 97 planks' worth there (two boats, a shield, tables, sticks, doors, the wooden
 * tools) and went into the Nether with 11, the floor's 32 not kept. A first gathering of 16 logs (64) holds the floor through
 * the overworld only with restocks; 24 (96) would have left that run 43 at the portal. So the first gathering and every restock
 * bring 24 logs (one slot of one kind, a minute more at the trees); the floor stays 32. WOOD_START=line: the line's 16 logs.
 * wood1 (docs/phases/wood1.md), the owner's word of 2026-12-18 (on tobycm14's runs 28 and 53, in the Nether with no pickaxe and
 * no wood for one): "raise the wood at the start by 2 logs too, everywhere in all the instructions. When it is gathering wood
 * anyway it can simply take 2 more" (translated). So 26 logs (104), in the prompt, the WOOD line and the room
 * question, which all read it here. WOOD_START=18j: 24 logs.
 * Read once (the system prompt names it).
 */
export const woodStartLogs = (word = process.env.WOOD_START): number => {
  const w = (word ?? "on").trim().toLowerCase();
  return w === "line" ? 16 : w === "18j" ? 24 : 26;
};
/** What the first gathering and a restock bring it up to: 26 logs (wood1; 24 with 18j, 16 on the line). */
export const WOOD_RESERVE_TARGET = woodStartLogs() * 4;
/** The reserve's floor and target in logs, for the words. */
export const WOOD_RESERVE_MIN_LOGS = WOOD_RESERVE_MIN / 4;
export const WOOD_RESERVE_TARGET_LOGS = WOOD_RESERVE_TARGET / 4;
/** A boat: 5 planks of one kind, overworld wood only. */
export const BOAT_PLANKS = 5;

const LOGLIKE = /^(?:stripped_)?([a-z_]+?)_(log|wood|stem|hyphae)$/;
const PLANKS = /^([a-z_]+)_planks$/;
const NETHER_KINDS = new Set(["crimson", "warped"]);

/** The wood family of an item (oak, birch, crimson), or null when it is no wood. */
export function woodKind(name: string): string | null {
  if (name === "mushroom_stem") return null;
  const log = LOGLIKE.exec(name);
  if (log) return log[1];
  const planks = PLANKS.exec(name);
  if (planks) return planks[1];
  if (name === "bamboo_block" || name === "stripped_bamboo_block") return "bamboo";
  return null;
}

/** Wood the body never throws out: logs, wood blocks, stems, planks, bamboo blocks, sticks. */
export function isWoodItem(name: string): boolean {
  return name === "stick" || woodKind(name) !== null;
}

export function planksOf(name: string, count: number): number {
  if (PLANKS.test(name)) return count;
  if (name === "bamboo_block" || name === "stripped_bamboo_block") return 2 * count;
  if (LOGLIKE.test(name)) return 4 * count;
  return 0;
}

export interface WoodReserve {
  /** Planks' worth of all wood carried. */
  planks: number;
  /** Of it, overworld wood (what makes a boat). */
  overworld: number;
  /** The kinds with planks enough for a boat (5 of one overworld kind). */
  boatKinds: string[];
  /** What is carried, by item, for the line ("3 oak_log, 6 oak_planks"). */
  carried: Array<{ name: string; count: number }>;
}

export function woodReserve(inventory: Record<string, number>): WoodReserve {
  const byKind: Record<string, number> = {};
  const carried: Array<{ name: string; count: number }> = [];
  let planks = 0;
  let overworld = 0;
  for (const [name, count] of Object.entries(inventory)) {
    const kind = woodKind(name);
    if (!kind || count <= 0) continue;
    const p = planksOf(name, count);
    planks += p;
    if (!NETHER_KINDS.has(kind)) overworld += p;
    byKind[kind] = (byKind[kind] ?? 0) + p;
    carried.push({ name, count });
  }
  const boatKinds = Object.entries(byKind).filter(([kind, p]) => !NETHER_KINDS.has(kind) && p >= BOAT_PLANKS).map(([kind]) => kind);
  return { planks, overworld, boatKinds, carried: carried.sort((a, b) => b.count - a.count) };
}

// ---- 20f: the program's crafts keep two pickaxes' wood --------------------------------------------------------------
// 20f, the owner's word (2026-12-04, on z20d-s5, docs/phases/20f.md): the reserve holds against the model's own
// mc.craft too, at least the wood for two pickaxes, sticks counted. z20d-s5 went from 110 planks' worth at 288 min to none at
// 391.7, broke its last pickaxe in the overworld with 1 stick and no wood (408.7), dug by hand and died stranded at 532 min.
// The reserve above only keeps the body's throws off the wood; a program's craft could take the last of it. So, narrowly: a
// craft of the program's (api.ts mc.craft) that takes the wood carried from at least the floor to under it stops before that
// craft and says why: the floor two pickaxes' sticks (4 sticks, 2 planks' worth) and, with no crafting table of the bot's own,
// the table's 4 planks (19g's, tableKit.ts). Sticks count half a plank here (2 planks make 4). Not the pickaxe's own craft nor
// the table's; never the body's crafts (the kit's pickaxe, shield, boat). WOOD_CRAFTS=off: the line.

// wood1 (docs/phases/wood1.md), the owner's word of 2026-12-18 ("build only the holding back of a log for sticks", translated): until the
// End run's first way into the Nether the floor is a whole log, 4 planks' worth (8 sticks: four pickaxes), not 2. tobycm14's run
// 28 made a chest, two shields and two boats of its last 32 planks (46.7 to 46.9 min) and landed on the floor of 2 to the plank;
// the body's two spare pickaxes took those sticks (53.7, 59.1), it went in with no wood at all (64.3), its three pickaxes were
// worn out 4.7 minutes later and it walked 8.6 minutes without one. With the floor at 4 the second boat is refused and 7 planks
// stay. No new gate (iron1's word, "just go through", translated): the first sword, axe, shield or boat goes by 20f's 2 (firstOfItsKind: the
// Nether's kit asks for one of each but the axe, and the start's stone tools are made of 4 logs), and the words say to go on
// without the craft, not to go back for wood. Once the bot was in the Nether, 20f's 2 as before. WOOD_KEEP_LOG=off: 20f's line.

/** 20f: two more pickaxes' sticks (4), in planks' worth. */
export const CRAFT_KEEP_PICKAXE_WOOD = 2;
/** wood1: a whole log for sticks (8, four pickaxes), in planks' worth, before the first way into the Nether. */
export const CRAFT_KEEP_PICKAXE_WOOD_FIRST = 4;
/** 20f: a crafting table's planks (tableKit.ts TABLE_PLANKS, not imported: tableKit.ts imports this module). */
const CRAFT_KEEP_TABLE_WOOD = 4;

// 20f2 (docs/phases/20f2.md), the owner's word of 2026-12-04 on 20f's second question: the program's reserve of two
// pickaxes' wood holds only in the End run (the dragon's run, bowLock.ts isEndRun, as 14d's watchers), not in every task (20f
// held it in every task: a model's mc.craft("torch", 32) of its last sticks stopped in any task). crafting.ts craftAt asks
// endRun. WOOD_CRAFTS_END=off: 20f's line, every task.
export const woodReserveKnobs = {
  /** 20f: the program's crafts keep two pickaxes' wood (and a table's with none of the bot's own). */
  crafts: (process.env.WOOD_CRAFTS ?? "on").trim().toLowerCase() !== "off",
  /** 20f2: only in the End run. */
  endRun: (process.env.WOOD_CRAFTS_END ?? "on").trim().toLowerCase() !== "off",
  /** wood1: a whole log kept, not half of one, until the End run's first way into the Nether. */
  wholeLog: (process.env.WOOD_KEEP_LOG ?? "on").trim().toLowerCase() !== "off"
};

/** 20f: the wood for pickaxes carried, in planks' worth (pure): woodReserve's planks and the sticks at half a plank each. */
export function pickaxeWood(inventory: Readonly<Record<string, number>>): number {
  return woodReserve({ ...inventory }).planks + Math.max(0, inventory.stick ?? 0) / 2;
}

/**
 * 20f: the floor a program's craft keeps (pure): two pickaxes' sticks, and a table's planks when none of the bot's own. wood1:
 * `wholeLog`, a whole log for the sticks (before the first way into the Nether).
 */
export function craftWoodFloor(ownTable: boolean, wholeLog = false): number {
  return (wholeLog ? CRAFT_KEEP_PICKAXE_WOOD_FIRST : CRAFT_KEEP_PICKAXE_WOOD) + (ownTable ? 0 : CRAFT_KEEP_TABLE_WOOD);
}

/** wood1: whether `item` is the first sword, axe, shield or boat (none of its kind carried or worn): not held by the whole log (pure). */
export function firstOfItsKind(before: Readonly<Record<string, number>>, item: string): boolean {
  const kind = [/_sword$/, /_axe$/, /^shield$/, /_(?:boat|raft)$/].find((k) => k.test(item));
  return kind !== undefined && !Object.entries(before).some(([name, n]) => n > 0 && kind.test(name));
}

/**
 * 20f: whether a program's craft step from `before` to `after` (the inventory before and after one craft) takes the wood for
 * pickaxes under the floor (pure): on, not a pickaxe nor the table, the wood at the floor or over it before and under it after.
 * A conversion (logs to planks, planks to sticks) keeps it. wood1: `wholeLog`, the floor of a whole log, for all but the first
 * sword, axe, shield or boat.
 */
export function cutsPickaxeWood(before: Readonly<Record<string, number>>, after: Readonly<Record<string, number>>, item: string, ownTable: boolean, on = woodReserveKnobs.crafts, wholeLog = false): boolean {
  if (!on || item === "crafting_table" || item.endsWith("_pickaxe")) return false;
  const floor = craftWoodFloor(ownTable, wholeLog && !firstOfItsKind(before, item));
  return pickaxeWood(before) >= floor && pickaxeWood(after) < floor;
}

/** 20f: why a program's craft stopped (crafting.ts), and what the model can do. wood1: with the whole log kept, go on without it. */
export function pickaxeWoodWords(ownTable: boolean, wholeLog = false): string {
  const last = `the last ${craftWoodFloor(ownTable, wholeLog)} planks' worth of wood (a stick counts half) is kept for`;
  const table = ownTable ? "" : " and a crafting table";
  return wholeLog
    ? `${last} the sticks of new pickaxes in the Nether${table}: go on without this craft and do not go back up for wood; only with a tree in reach take a log or two first`
    : `${last} two more pickaxes' sticks${table}: get more wood first (logs off a tree)`;
}

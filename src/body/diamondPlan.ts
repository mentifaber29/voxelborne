// Diamonds into gear, the pure half (round dia1, docs/phases/dia1.md; diamondGear.ts acts on it). The owner's word of
// 2026-12-07 (translated): "The body also seems to throw away diamonds when tidying up. Technically that is not wrong, since
// you don't need them in the end run, but if you already have some from finding them on the side, you should use them. So
// the body should, as far as possible, craft them automatically by making a sword or pickaxe or upgrading armour. Above all,
// when the model wants to throw such things away, it should upgrade its gear automatically first, as far as the diamonds go,
// and throw the rest away for all I care."
//
// z22a (snap 69573e66, test server 1) at y -54 in mc.stripMine for the cast's lava, full iron worn, an iron pickaxe and an
// iron sword: the room's model threw 7 diamonds at 83.05 min and 11 at 86.23 ("not used by the goal, plan, base kit, or pack
// kit lines"). No rule made diamond armour or a diamond pickaxe; 7a's better sword (betterSword.ts) makes a diamond sword only
// of the diamonds beyond 3 kept for a diamond pickaxe nothing makes, and both quiet moments with diamonds carried (79.28,
// 84.43) went to the early gear's spare pickaxe, the model's next program starting the moment it let go.
//
// So:
// - The order (DIAMOND_ORDER), the most protection and use per diamond for a run to the dragon: the boots (4: a diamond piece's
//   1 point and 2 toughness; the toughness keeps the iron set's points under heavy hits: a wither skeleton's 8 is cut 12 % in
//   full iron, 32 % with one diamond piece), the sword (2: 7 damage against 6, a hit fewer on every 20-health mob, 1561 uses
//   against 250), the chestplate (8: 2 points), the leggings (7: 1 point), the helmet (5: in the Nether the golden one is worn,
//   the owner's rule, so its diamonds protect only in the overworld and the End), the pickaxe last (3: obsidian is cast, not
//   mined; the obsidian frame's last resort and its uses). A piece is open while nothing of its kind of diamond or netherite is
//   held, worn or carried; the diamonds carried go to the open pieces in the order, one they do not cover passed over for a
//   cheaper one after it (diamondsCover), as far as they go. What is left is the rest the owner lets go.
// - While the diamonds carried cover an open piece, the room's request leaves them out and its throw keeps them
//   (diamondsKept: makeRoom.ts), whatever the moment: the quiet moment between programs makes the gear (diamondGear.ts), never
//   a program's room need (a table set down in a one-wide tunnel mid-call). Once they cover none, they are the model's again.
// - The quiet moment's plan (diamondGearPlan): the sticks for a sword or a pickaxe as betterSword.ts gets them (of planks, of a
//   log), a table to hand (near, carried, or the wood for one: crafting.ts sets it down or makes it), and room as it goes: a
//   piece takes a slot unless it uses the last diamonds; an armour piece is put on (not the helmet in the Nether or a nether
//   portal, nor over a golden piece: earlyGear.ts's rules) and the worse one comes back into the inventory; the pieces it
//   replaces (not golden: the Nether's; never a pickaxe: the spare) are thrown while the free slots are at the room's reserve
//   (ROOM_RESERVE), else kept.
// Knobs: diamondGearKnobs.make (DIAMOND_GEAR=off: the line, no diamond gear but 7a's sword), .room (DIAMOND_ROOM=off: the line's
// request and throw).
import { normalizeDimension } from "../core/worldState";
import { ROOM_RESERVE } from "./roomChoice";

const knob = (name: string): boolean => (process.env[name] ?? "on").trim().toLowerCase() !== "off";

/** dia1 (docs/phases/dia1.md): DIAMOND_GEAR=off, DIAMOND_ROOM=off: the line. */
export const diamondGearKnobs = {
  /** The quiet moment between programs makes diamond gear of the diamonds carried, in DIAMOND_ORDER. */
  make: knob("DIAMOND_GEAR"),
  /** While the diamonds cover an open piece, the room's request leaves them out and its throw keeps them (with `make` on). */
  room: knob("DIAMOND_ROOM")
};

export type GearSlot = "head" | "torso" | "legs" | "feet";
export type DiamondItem = "diamond_boots" | "diamond_sword" | "diamond_chestplate" | "diamond_leggings" | "diamond_helmet" | "diamond_pickaxe";

export interface DiamondPiece {
  item: DiamondItem;
  /** The diamonds it takes. */
  cost: number;
  /** The kind: what of diamond or netherite held closes it ("boots", "sword", ...). */
  kind: string;
  /** The armour slot it is worn in. */
  slot?: GearSlot;
}

/** The order the diamonds go in (the header says why). */
export const DIAMOND_ORDER: readonly DiamondPiece[] = [
  { item: "diamond_boots", cost: 4, kind: "boots", slot: "feet" },
  { item: "diamond_sword", cost: 2, kind: "sword" },
  { item: "diamond_chestplate", cost: 8, kind: "chestplate", slot: "torso" },
  { item: "diamond_leggings", cost: 7, kind: "leggings", slot: "legs" },
  { item: "diamond_helmet", cost: 5, kind: "helmet", slot: "head" },
  { item: "diamond_pickaxe", cost: 3, kind: "pickaxe" }
];

/** The sticks a piece takes. */
const STICKS: Readonly<Partial<Record<DiamondItem, number>>> = { diamond_sword: 1, diamond_pickaxe: 2 };
/** The tiers below diamond, the worst first. */
const BELOW = ["wooden", "leather", "golden", "stone", "chainmail", "copper", "turtle", "iron"];

const held = (all: Readonly<Record<string, number>>, name: string): boolean => (all[name] ?? 0) > 0;

/** The pieces still open (pure): of each kind nothing of diamond or netherite held, worn or carried; in the order. */
export function openPieces(all: Readonly<Record<string, number>>): DiamondPiece[] {
  return DIAMOND_ORDER.filter((p) => !held(all, `diamond_${p.kind}`) && !held(all, `netherite_${p.kind}`));
}

/**
 * The open pieces the diamonds cover (pure): in the order, each whose cost the diamonds left cover, one they do not passed over
 * for a cheaper one after it; and the diamonds left. `skip`: kinds left out (no wood for the sticks).
 */
export function diamondsCover(all: Readonly<Record<string, number>>, skip: ReadonlySet<string> = new Set()): { pieces: DiamondPiece[]; left: number } {
  let left = all.diamond ?? 0;
  const pieces: DiamondPiece[] = [];
  for (const p of openPieces(all)) {
    if (skip.has(p.kind) || p.cost > left) continue;
    pieces.push(p);
    left -= p.cost;
  }
  return { pieces, left };
}

const DIAMONDS: ReadonlySet<string> = new Set(["diamond"]);
const NONE: ReadonlySet<string> = new Set();

/**
 * dia1 (diamondGearKnobs.room): what the room's request leaves out and its throw keeps now (pure, on everything held): the
 * diamonds while they cover an open piece (the quiet moment between programs makes the gear); none once they cover none (the
 * rest, the model's to name), nor with either knob off.
 */
export function diamondsKept(all: Readonly<Record<string, number>>): ReadonlySet<string> {
  if (!diamondGearKnobs.make || !diamondGearKnobs.room) return NONE;
  return diamondsCover(all).pieces.length > 0 ? DIAMONDS : NONE;
}

/** The words of the room's throw for what it kept of the diamonds. */
export const DIAMONDS_KEPT_WHY = "kept for diamond gear: the body makes it between programs, then the rest may go";

/** The tier of a tool or armour piece below diamond (the worst 0), or -1 for diamond, netherite or none. */
function tierBelow(name: string): number {
  return BELOW.indexOf(name.split("_")[0]);
}

const ARMOUR_KINDS: ReadonlySet<string> = new Set(["helmet", "chestplate", "leggings", "boots"]);

/** Whether a name is a piece of the kind (a turtle shell is a helmet). */
const ofKind = (name: string, kind: string): boolean => name.endsWith(`_${kind}`) || (kind === "helmet" && name === "turtle_helmet");

/**
 * The pieces of a kind among `names` that a diamond one replaces (pure): below diamond; of armour never a golden piece (the
 * Nether's gold: the golden helmet, 15a's boots), of the pickaxes none (the spare, PICKAXES_KEPT).
 */
export function replacedBy(kind: string, names: readonly string[]): string[] {
  if (kind === "pickaxe") return [];
  return names.filter((n) => ofKind(n, kind) && tierBelow(n) >= 0 && !(ARMOUR_KINDS.has(kind) && n.startsWith("golden_")));
}

/** 7v (earlyGear.ts goldHead): the golden helmet is the head's in the Nether and in a nether portal. */
const goldHead = (view: { dimension?: string; inPortal?: boolean }): boolean => normalizeDimension(view.dimension) === "the_nether" || view.inPortal === true;

export interface DiamondView {
  /** Everything held by name: the 36 slots, the armour worn and the off hand. */
  all: Record<string, number>;
  /** The 36 slots' counts (not worn). */
  carried: Record<string, number>;
  worn: Record<GearSlot, string | null>;
  /** Free slots of the 36. */
  free: number;
  /** A crafting table within a short walk. */
  tableNear: boolean;
  dimension?: string;
  inPortal?: boolean;
}

export interface DiamondMake {
  item: DiamondItem;
  cost: number;
  kind: string;
  slot?: GearSlot;
  /** What it upgrades: the piece of its kind worn, else the best carried; null when none. */
  over: string | null;
  /** Put on once made (an armour piece, but the helmet where the golden one is the head's, or over a golden piece worn). */
  wear: boolean;
}

export interface DiamondPlan {
  pieces: DiamondMake[];
  /** 4 sticks made first (a sword's 1, a pickaxe's 2), of planks; of a log's planks first when `planksFrom`. */
  sticks: boolean;
  planksFrom?: { log: string; planks: string };
  /** The diamonds left after the pieces. */
  left: number;
}

/**
 * What a piece upgrades (pure): the piece of its kind worn in its slot (not a golden one: the Nether's), else the best of its
 * kind carried that it replaces (replacedBy), else for a tool the best one carried; null when none.
 */
function overOf(view: DiamondView, p: DiamondPiece): string | null {
  const worn = p.slot ? view.worn[p.slot] : null;
  if (worn && ofKind(worn, p.kind) && tierBelow(worn) >= 0 && !worn.startsWith("golden_")) return worn;
  const carried = Object.keys(view.carried).filter((n) => held(view.carried, n) && ofKind(n, p.kind) && tierBelow(n) >= 0);
  const replaced = replacedBy(p.kind, carried);
  const pool = replaced.length > 0 ? replaced : p.slot ? [] : carried;
  return pool.sort((a, b) => tierBelow(b) - tierBelow(a))[0] ?? null;
}

/** Whether an armour piece made now goes on (pure): earlyGear.ts's rules, the helmet by the world, never over a golden piece. */
function wearsNow(view: DiamondView, p: DiamondPiece): boolean {
  if (!p.slot) return false;
  if (p.slot === "head") return !goldHead(view) && (view.worn.head === null || ofKind(view.worn.head, "helmet"));
  const worn = view.worn[p.slot];
  return worn === null || (worn.endsWith(`_${p.kind}`) && !worn.startsWith("golden_"));
}

function planksOf(carried: Readonly<Record<string, number>>): number {
  return Object.entries(carried)
    .filter(([n]) => n.endsWith("_planks"))
    .reduce((s, [, c]) => s + c, 0);
}

/**
 * dia1: the diamond gear the quiet moment makes now (pure), or null with the reason: the open pieces the diamonds cover in the
 * order (diamondsCover), a sword and a pickaxe only with wood for their sticks; a table to hand; room as it goes (a piece takes
 * a slot unless it uses the last diamonds, the sticks and the planks a slot each when none are carried; a piece it replaces
 * thrown while the free slots are at ROOM_RESERVE, the pickaxe's never), the pieces from the first with no slot left for the
 * next moment.
 */
export function diamondGearPlan(view: DiamondView): { plan: DiamondPlan | null; why: string } {
  if (!diamondGearKnobs.make) return { plan: null, why: "off" };
  const c = view.carried;
  const diamonds = c.diamond ?? 0;
  if (diamonds < 2) return { plan: null, why: `${diamonds} diamond${diamonds === 1 ? "" : "s"}` };
  const open = openPieces(view.all);
  if (open.length === 0) return { plan: null, why: "diamond gear held of every kind" };
  const planks = planksOf(c);
  const log = Object.keys(c).find((n) => /_(log|stem)$/.test(n) && !n.startsWith("stripped_") && held(c, n));
  // The sticks: what the sword and the pickaxe covered want, of the sticks carried, else of 2 planks, else of a log's 4; with no
  // wood for more, the tools the sticks carried do not cover are left out (the armour wants none).
  const wood = planks >= 2 || !!log;
  const stick = c.stick ?? 0;
  const skip = new Set<string>(wood ? [] : [...(stick < 1 ? ["sword"] : []), ...(stick < 2 ? ["pickaxe"] : [])]);
  let first = diamondsCover(view.all, skip);
  if (!wood && first.pieces.reduce((n, p) => n + (STICKS[p.item] ?? 0), 0) > stick) first = diamondsCover(view.all, skip.add("pickaxe"));
  if (first.pieces.length === 0) return { plan: null, why: `${diamonds} diamonds cover no open piece (${open.map((p) => `${p.item} ${p.cost}`).join(", ")})${skip.size > 0 ? "; no wood for the sticks" : ""}` };
  const sticksWanted = first.pieces.reduce((n, p) => n + (STICKS[p.item] ?? 0), 0);
  const sticks = sticksWanted > stick;
  const planksFrom = sticks && planks < 2 && log ? { log, planks: log.replace(/_(log|stem)$/, "_planks") } : undefined;
  const planksLeft = planks + (planksFrom ? 4 : 0) - (sticks ? 2 : 0);
  if (!view.tableNear && !held(c, "crafting_table") && planksLeft < 4 && !(log && (c[log] ?? 0) > (planksFrom ? 1 : 0))) return { plan: null, why: "no crafting table near, none carried, and no wood for one" };
  // Room as it goes.
  let free = view.free;
  if (planksFrom && !held(c, planksFrom.planks)) free -= 1;
  if (sticks && !held(c, "stick")) free -= 1;
  if (free < 0) return { plan: null, why: `no room (${view.free} free slots)` };
  let left = diamonds;
  const pieces: DiamondMake[] = [];
  for (const p of first.pieces) {
    const after = left - p.cost;
    const need = after > 0 ? 1 : 0;
    if (free < need) break;
    free -= need;
    left = after;
    const over = overOf(view, p);
    pieces.push({ item: p.item, cost: p.cost, kind: p.kind, ...(p.slot ? { slot: p.slot } : {}), over, wear: wearsNow(view, p) });
    // The worse piece comes back into the slot the new one leaves (worn) or stays where it is (carried); thrown at the reserve.
    if (over && replacedBy(p.kind, [over]).length > 0 && free <= ROOM_RESERVE) free += 1;
  }
  if (pieces.length === 0) return { plan: null, why: `no room (${view.free} free slots)` };
  const words = pieces.map((p) => `${p.item} (${p.cost})${p.over ? ` over the ${p.over}` : ""}`).join(", ");
  return { plan: { pieces, sticks, ...(planksFrom ? { planksFrom } : {}), left }, why: `${diamonds} diamonds carried: ${words}${left > 0 ? `; ${left} left` : ""}` };
}

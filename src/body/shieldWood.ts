// 18j (docs/phases/18j.md): a shield's wood kept in the Nether while the kit's shields are short. z18b-s2 (b04da667, server 2)
// went into the Nether at 110.9 min with one shield of the kit's three (netherKit.ts KIT_SHIELDS: named, not refused) and 11
// planks' worth of wood (3 oak planks, 2 birch logs, a crafting table): the reserve's floor is 32 (woodReserve.ts), the WOOD
// line said so in every result, the model hunted pearls. The shield broke at 133.7 in the warped forest; at 138.2 the body
// made the next of the 2 birch logs (earlyGear.ts shieldPlan) and lost the table carried (dug, its drop never came back): 1
// oak, 2 warped and 2 birch planks left, no log, no table. From then to 148 min warped stems stood in sight 1 to 7 blocks off
// in result after result; none was taken. The shield broke again at 152.4 in the blaze cage: "No shield ... none can be made
// now: no 6 planks of one kind (nor its logs)", the model's "No warped stems in sight" by the fortress at 156.3, dead at 157.1
// (blazeRest.ts has the rest of it). The owner's rules: 3 shields in the Nether, a broken one replaced at once; wood always
// carried (woodReserve.ts).
//
// So, narrowly, as legLogs.ts does on the stronghold's leg (a player takes a few logs off a tree he passes): in the Nether,
// fewer than KIT_SHIELDS shields carried (the off hand counted) and the wood carried short of one shield and its table
// (shieldWoodHeld: 6 planks of one kind, its logs counted, earlyGear.ts shieldPlan's rule, and a table carried or the wood
// for one beyond them), the stems of a crimson or warped trunk in sight are taken, as many as make it hold (stemsWanted,
// SHIELD_STEMS_MAX at most), by legLogs.ts's take (in sight within LOG_SIGHT, its lowest stem at the feet to LOG_ABOVE over
// them, walked to on foot, between programs or cutting a walk or a wait, never the model's own wood, the chores' danger rule).
// The shield itself is made by earlyGear.ts as before (the first one when none is carried, in a quiet moment). Nothing else
// of the kit changes. shieldWoodKnobs.stems off: the line's (no wood taken in the Nether).
// The owner's word on the case (2026-12-03, relayed): vanilla's shield takes any planks in its six cells, mixed kinds
// too; the body's first shield (earlyGear.ts shieldPlan) asked for 6 of one kind, while the craft itself lays mixed planks since
// 14d (mixedPlanks.ts; minecraft-data lists the shield once per kind). shieldWoodKnobs.mixed: with no 6 of one kind, 6 planks of
// any kinds make it (mixedShield: the kinds with the fewest spent first, as mixedPlanks.ts lays them), and this module's wood
// counts them so. Off: the line's one kind.
import { KIT_SHIELDS } from "./netherKit";

/** The round's switches (the line: off). `mixed`: a shield of planks of mixed kinds. */
export const shieldWoodKnobs = { stems: true, mixed: true };

/** A shield: 6 planks of one kind (earlyGear.ts SHIELD_PLANKS) and an iron ingot. */
const SHIELD_PLANKS = 6;
/** A crafting table: 4 planks. */
const TABLE_PLANKS = 4;
/** Stems one take brings at most. */
export const SHIELD_STEMS_MAX = 4;

/** Shields carried, the off hand's among them (pure). */
export function shieldsOf(carried: Readonly<Record<string, number>>, offHand: string | null): number {
  return (carried.shield ?? 0) + (offHand === "shield" ? 1 : 0);
}

/** Planks by kind and logs (stems) by kind of what is carried, not stripped (the ones a planks recipe surely takes). */
function woodOf(carried: Readonly<Record<string, number>>): { planks: Map<string, number>; logs: Map<string, number> } {
  const planks = new Map<string, number>();
  const logs = new Map<string, number>();
  for (const [name, count] of Object.entries(carried)) {
    if (count <= 0) continue;
    const p = /^([a-z_]+)_planks$/.exec(name);
    if (p) planks.set(p[1], (planks.get(p[1]) ?? 0) + count);
    const l = /^([a-z_]+)_(log|stem)$/.exec(name);
    if (l && !name.startsWith("stripped_") && name !== "mushroom_stem") logs.set(l[1], (logs.get(l[1]) ?? 0) + count);
  }
  return { planks, logs };
}

/**
 * 18j (shieldWoodKnobs.mixed): the shield's 6 planks of mixed kinds (pure), when no kind has 6 (its logs not counted: those
 * make planks of their own kind, earlyGear's one-kind rule): the planks by kind it spends (the kinds with the fewest first,
 * mixedPlanks.ts's order) and those left; null when fewer than 6 planks are carried in all.
 */
export function mixedShield(planks: ReadonlyMap<string, number>): { spent: Map<string, number>; left: Map<string, number> } | null {
  const total = [...planks.values()].reduce((a, b) => a + b, 0);
  if (total < SHIELD_PLANKS) return null;
  const order = [...planks.entries()].filter(([, n]) => n > 0).sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
  const spent = new Map<string, number>();
  const left = new Map(planks);
  let need = SHIELD_PLANKS;
  for (const [kind, n] of order) {
    if (need <= 0) break;
    const take = Math.min(n, need);
    spent.set(kind, take);
    left.set(kind, n - take);
    need -= take;
  }
  return { spent, left };
}

/**
 * Whether the wood carried makes a shield and its table (pure): 6 planks of one kind, its logs made into planks as need be
 * (earlyGear.ts shieldPlan), or with shieldWoodKnobs.mixed 6 planks of any kinds (mixedShield); and a table: one carried, or 4
 * planks of a kind or a log left once the shield's are spent.
 */
export function shieldWoodHeld(carried: Readonly<Record<string, number>>, mixed = shieldWoodKnobs.mixed): boolean {
  const { planks, logs } = woodOf(carried);
  const table = (carried.crafting_table ?? 0) > 0;
  const tableLeft = (left: ReadonlyMap<string, number>, leftLogs: ReadonlyMap<string, number>): boolean => table || [...left.values()].some((n) => n >= TABLE_PLANKS) || [...leftLogs.values()].some((n) => n >= 1);
  if (mixed && ![...new Set([...planks.keys(), ...logs.keys()])].some((k) => (planks.get(k) ?? 0) + 4 * (logs.get(k) ?? 0) >= SHIELD_PLANKS)) {
    const use = mixedShield(planks);
    return !!use && tableLeft(use.left, logs);
  }
  for (const kind of new Set([...planks.keys(), ...logs.keys()])) {
    const p = planks.get(kind) ?? 0;
    const l = logs.get(kind) ?? 0;
    if (p + 4 * l < SHIELD_PLANKS) continue;
    if (table) return true;
    const crafts = p >= SHIELD_PLANKS ? 0 : Math.ceil((SHIELD_PLANKS - p) / 4);
    const leftPlanks = new Map(planks);
    leftPlanks.set(kind, p + 4 * crafts - SHIELD_PLANKS);
    const leftLogs = new Map(logs);
    leftLogs.set(kind, l - crafts);
    if ([...leftPlanks.values()].some((n) => n >= TABLE_PLANKS) || [...leftLogs.values()].some((n) => n >= 1)) return true;
  }
  return false;
}

/** The stems of `stem` (warped_stem, crimson_stem) that make the wood hold (pure): 0 when it holds, null when even SHIELD_STEMS_MAX do not. */
export function stemsWanted(carried: Readonly<Record<string, number>>, stem: string, mixed = shieldWoodKnobs.mixed): number | null {
  for (let n = 0; n <= SHIELD_STEMS_MAX; n++) if (shieldWoodHeld({ ...carried, [stem]: (carried[stem] ?? 0) + n }, mixed)) return n;
  return null;
}

/**
 * 18j: whether the Nether's stems are wanted for the shield's wood now (pure): the knob, the Nether, fewer than KIT_SHIELDS
 * shields (the off hand counted), the wood short of a shield and its table. The words, or null.
 */
export function shieldWoodShort(o: { on: boolean; dimension: string; carried: Readonly<Record<string, number>>; offHand: string | null }): string | null {
  if (!o.on || o.dimension !== "the_nether") return null;
  const shields = shieldsOf(o.carried, o.offHand);
  if (shields >= KIT_SHIELDS || shieldWoodHeld(o.carried)) return null;
  return `${shields} shield${shields === 1 ? "" : "s"} of the kit's ${KIT_SHIELDS} and no wood for the next (6 planks of one kind and a table)`;
}

// 8a: what a door for air under water is made of (pure; doorAir.ts makes it, underwater.ts's early trigger counts
// its making). A door craft takes 6 planks of one kind at a crafting table (the 3 by 3 grid) and makes 3 doors.
import type { Bot } from "mineflayer";

/** A door craft takes 6 planks of one kind and makes 3 doors; a crafting table takes 4 planks. */
export const DOOR_PLANKS = 6;
export const DOORS_MADE = 3;
export const TABLE_PLANKS = 4;
/** About what making the door takes (planks cut, the table set down, the craft at it): the air reflex's early trigger counts it. */
export const DOOR_MAKING_S = 3.5;

export interface DoorMaking {
  /** The door ("oak_door") and its planks ("oak_planks"). */
  door: string;
  planks: string;
  /** Logs of the door's kind cut into planks first (4 each), or null. */
  cut: { log: string; count: number } | null;
  /** The table: one at hand, the one carried, or one made of 4 of the door's planks. */
  table: "at_hand" | "carried" | "made";
}

/**
 * How to make a door of what is carried (pure): null with a door carried already, or without 6 planks of one kind (of
 * its logs if need be: plain logs or stems, as earlyGear's woodOf, not bamboo) and 4 more for a table when none is at
 * hand or carried. The kind that cuts the fewest logs, of two alike the one with the most planks.
 */
export function doorMaking(inventory: Record<string, number>, tableAtHand: boolean, known: (item: string) => boolean = () => true): DoorMaking | null {
  if (Object.entries(inventory).some(([name, n]) => /_door$/.test(name) && n > 0)) return null;
  const table: DoorMaking["table"] = tableAtHand ? "at_hand" : (inventory.crafting_table ?? 0) > 0 ? "carried" : "made";
  const need = DOOR_PLANKS + (table === "made" ? TABLE_PLANKS : 0);
  const kinds = new Map<string, { planks: number; log: string | null; logs: number }>();
  const kindOf = (k: string): { planks: number; log: string | null; logs: number } => {
    let v = kinds.get(k);
    if (!v) kinds.set(k, (v = { planks: 0, log: null, logs: 0 }));
    return v;
  };
  for (const [name, n] of Object.entries(inventory)) {
    if (n <= 0) continue;
    const p = /^([a-z_]+)_planks$/.exec(name);
    if (p && p[1] !== "bamboo") kindOf(p[1]).planks += n;
    const l = /^([a-z_]+)_(log|stem)$/.exec(name);
    if (l && !name.startsWith("stripped_")) {
      const v = kindOf(l[1]);
      v.log = name;
      v.logs += n;
    }
  }
  let best: (DoorMaking & { cuts: number; have: number }) | null = null;
  for (const [kind, v] of kinds) {
    const door = `${kind}_door`;
    if (!known(door) || v.planks + 4 * v.logs < need) continue;
    const cuts = v.planks >= need ? 0 : Math.ceil((need - v.planks) / 4);
    if (best && (cuts > best.cuts || (cuts === best.cuts && v.planks <= best.have))) continue;
    best = { door, planks: `${kind}_planks`, cut: cuts > 0 && v.log ? { log: v.log, count: cuts } : null, table, cuts, have: v.planks };
  }
  if (!best) return null;
  return { door: best.door, planks: best.planks, cut: best.cut, table: best.table };
}

/** Whether a door could be made of what is carried now (the early trigger's question: no table looked for, a door carried is none to make). */
export function canMakeDoor(bot: Bot, tableAtHand = false): boolean {
  return doorMaking(carriedOf(bot), tableAtHand, knownTo(bot)) !== null;
}

/** What the bot carries in its 36 slots, by name. */
export function carriedOf(bot: Bot): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
}

/** Whether the game has the item (any, when the bot has no registry: a test's bot). */
export function knownTo(bot: Bot): (item: string) => boolean {
  return (n) => !bot.registry?.itemsByName || !!bot.registry.itemsByName[n];
}


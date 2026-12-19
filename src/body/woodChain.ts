// chain1 (docs/phases/chain1.md), the owner's word of 2026-12-13: mc.craft makes the planks and sticks a craft is short of
// from the logs and planks carried, as a player with the recipe book does; the wood chain only, never a chain that could use up
// iron, gold or the like.
// stone1b's run 2 (runs/stone1b/fix, 2.6 to 2.8 min): its planks went into the table, the pickaxe and 3 doors (early_gear's
// doorKitPlan, 8a), the sticks ran out, mc.craft("stone_axe") was refused "2 stick (have 1)" with 2 acacia logs carried, and the
// model went on to iron without the axe. Run 3 and stone1's first look had "stick (have 0)" refusals, a model call each.
// The rule, pure (woodChainPlan): of the item's recipes, the one whose shortfall for the count asked is planks and sticks only,
// and the fewest logs cut for it: the planks of one kind it is short of cut from logs of that kind (4 a log), the sticks (4 a
// craft of 2 planks of one kind) of the planks carried beyond the item's own, else of logs cut for them, the kind carried most
// first. Nothing else is made: an item short of anything but planks and sticks is refused as before. The reserves stay the
// crafts' own (crafting.ts craftAt: 19g's table wood, 20f's pickaxe wood in the End run): each step is a craft of its own.
// Knob woodChainKnobs.on (CHAIN1=off: the line, mc.craft refuses what it is short of).

/** chain1: mc.craft makes the planks and sticks it is short of from the wood carried. */
export const woodChainKnobs = {
  on: (process.env.CHAIN1 ?? "on").trim().toLowerCase() !== "off"
};

/** One way to craft the item: what one craft takes and makes (knowledge.ts RecipeInfo). */
export interface ChainRecipe {
  ingredients: Record<string, number>;
  yields: number;
}

/** A step of the chain: `count` of `item` crafted (planks of a kind, or sticks of planks of `from`). */
export interface ChainStep {
  item: string;
  count: number;
  /** For sticks: the planks they are made of. For planks: the logs. */
  from: string;
}

export interface ChainPlan {
  steps: ChainStep[];
  /** What the steps use and make, in words, for the result. */
  words: string;
}

const PLANKS = /^([a-z_]+)_planks$/;
/** Logs, wood, stems and hyphae (stripped or not) that a craft cuts into 4 planks of their kind. */
const LOGLIKE = /^(?:stripped_)?([a-z_]+?)_(?:log|wood|stem|hyphae)$/;

/** chain1: the planks a carried item is cut into (4 of them), or null. Pure. */
export function planksOfLog(name: string, known: (item: string) => boolean = () => true): string | null {
  const m = LOGLIKE.exec(name);
  if (!m || m[1] === "mushroom") return null;
  const planks = `${m[1]}_planks`;
  return known(planks) ? planks : null;
}

interface Pool {
  planks: Record<string, number>;
  logs: Record<string, Array<{ log: string; count: number }>>;
}

function poolOf(inventory: Readonly<Record<string, number>>, known: (item: string) => boolean): Pool {
  const pool: Pool = { planks: {}, logs: {} };
  for (const [name, n] of Object.entries(inventory)) {
    if (n <= 0) continue;
    if (PLANKS.test(name)) pool.planks[name] = n;
    const planks = planksOfLog(name, known);
    if (planks) (pool.logs[planks] ??= []).push({ log: name, count: n });
  }
  return pool;
}

const logsOf = (pool: Pool, planks: string): number => (pool.logs[planks] ?? []).reduce((n, l) => n + l.count, 0);

/** Cut `logs` logs of `planks`' kind out of the pool (the kind's logs in the order carried). */
function cut(pool: Pool, planks: string, logs: number): string {
  let left = logs;
  let first = "";
  for (const l of pool.logs[planks] ?? []) {
    const take = Math.min(l.count, left);
    if (take <= 0) continue;
    first ||= l.log;
    l.count -= take;
    left -= take;
  }
  pool.planks[planks] = (pool.planks[planks] ?? 0) + logs * 4;
  return first;
}

/** The plan for one recipe, or null when it is short of more than planks and sticks, or of more than the wood carried. */
function planFor(recipe: ChainRecipe, inventory: Readonly<Record<string, number>>, count: number, known: (item: string) => boolean): { steps: ChainStep[]; logs: number } | null {
  const crafts = Math.ceil(count / Math.max(1, recipe.yields));
  const need: Record<string, number> = {};
  for (const [name, n] of Object.entries(recipe.ingredients)) need[name] = n * crafts;
  const short: Record<string, number> = {};
  for (const [name, n] of Object.entries(need)) if ((inventory[name] ?? 0) < n) short[name] = n - (inventory[name] ?? 0);
  if (Object.keys(short).some((name) => name !== "stick" && !PLANKS.test(name))) return null;
  const pool = poolOf(inventory, known);
  const steps: ChainStep[] = [];
  let logs = 0;
  // The item's own planks first: of logs of their kind.
  for (const [planks, n] of Object.entries(short)) {
    if (planks === "stick") continue;
    const logsNeeded = Math.ceil(n / 4);
    if (logsOf(pool, planks) < logsNeeded) return null;
    const log = cut(pool, planks, logsNeeded);
    steps.push({ item: planks, count: logsNeeded * 4, from: log });
    logs += logsNeeded;
  }
  // The planks the item takes are not the sticks'.
  for (const [name, n] of Object.entries(need)) if (PLANKS.test(name)) pool.planks[name] = Math.max(0, (pool.planks[name] ?? 0) - n);
  let stickCrafts = Math.ceil((short.stick ?? 0) / 4);
  const sticks: Record<string, number> = {};
  // Of the planks carried beyond the item's, the kind carried most first; then of logs cut, the kind carried most first.
  for (const planks of Object.keys(pool.planks).sort((a, b) => pool.planks[b] - pool.planks[a])) {
    const take = Math.min(stickCrafts, Math.floor(pool.planks[planks] / 2));
    if (take <= 0) continue;
    sticks[planks] = (sticks[planks] ?? 0) + take;
    pool.planks[planks] -= take * 2;
    stickCrafts -= take;
  }
  for (const planks of Object.keys(pool.logs).sort((a, b) => logsOf(pool, b) - logsOf(pool, a))) {
    if (stickCrafts <= 0) break;
    // A log is 4 planks, 2 crafts of sticks; planks of the kind left over count.
    const wanted = Math.max(0, stickCrafts * 2 - (pool.planks[planks] ?? 0));
    const logsNeeded = Math.min(logsOf(pool, planks), Math.ceil(wanted / 4));
    if (logsNeeded <= 0) continue;
    const log = cut(pool, planks, logsNeeded);
    steps.push({ item: planks, count: logsNeeded * 4, from: log });
    logs += logsNeeded;
    const take = Math.min(stickCrafts, Math.floor(pool.planks[planks] / 2));
    sticks[planks] = (sticks[planks] ?? 0) + take;
    pool.planks[planks] -= take * 2;
    stickCrafts -= take;
  }
  if (stickCrafts > 0) return null;
  for (const [planks, n] of Object.entries(sticks)) steps.push({ item: "stick", count: n * 4, from: planks });
  // One step a kind: the planks of the same logs cut for the item and for its sticks together.
  const merged: ChainStep[] = [];
  for (const step of steps) {
    const same = merged.find((m) => m.item === step.item && m.from === step.from);
    if (same) same.count += step.count;
    else merged.push({ ...step });
  }
  return { steps: merged, logs };
}

/**
 * chain1: the planks and sticks to make first for `count` of an item from these recipes and what is carried (pure), or null:
 * nothing short, or short of more than planks and sticks, or of more than the wood carried makes. `known`: an item name the
 * game has (the planks of a kind).
 */
export function woodChainPlan(recipes: readonly ChainRecipe[], inventory: Readonly<Record<string, number>>, count: number, known: (item: string) => boolean = () => true): ChainPlan | null {
  const fits = recipes.some((r) => Object.entries(r.ingredients).every(([name, n]) => (inventory[name] ?? 0) >= n * Math.ceil(count / Math.max(1, r.yields))));
  if (fits) return null;
  let best: { steps: ChainStep[]; logs: number } | null = null;
  for (const recipe of recipes) {
    const plan = planFor(recipe, inventory, count, known);
    if (plan && plan.steps.length > 0 && (!best || plan.logs < best.logs || (plan.logs === best.logs && plan.steps.length < best.steps.length))) best = plan;
  }
  if (!best) return null;
  const words = best.steps.map((s) => (s.item === "stick" ? `${s.count} stick of ${s.count / 2} ${s.from}` : `${s.count} ${s.item} of ${s.count / 4} ${s.from}`)).join(", ");
  return { steps: best.steps, words: `made first: ${words}` };
}

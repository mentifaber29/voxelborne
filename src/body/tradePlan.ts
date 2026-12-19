// The offers on a villager's trade screen and the way from what is carried to what is wanted (6h): the
// fletcher sells arrows for emeralds and buys sticks for them, so 64 arrows are some emeralds, the
// emeralds some sticks, the sticks planks, the planks logs. Pure, for the unit tests; trade.ts acts.
import { WOOD_RESERVE_MIN } from "./woodReserve";

/** One offer as the trade screen shows it: what the villager wants (the first item at today's price) and what it gives. */
export interface Offer {
  index: number;
  give: Array<{ name: string; count: number }>;
  get: { name: string; count: number };
  /** Trades left until it restocks at its workstation. */
  usesLeft: number;
  maxUses: number;
  /** Out of stock (the red cross). */
  disabled: boolean;
}

/** mineflayer's trade, as much of it as the offer reads (its realPrice already holds demand and reputation). */
export interface RawTrade {
  inputItem1?: { name: string; count: number } | null;
  inputItem2?: { name: string; count: number } | null;
  hasItem2?: boolean;
  outputItem?: { name: string; count: number } | null;
  tradeDisabled?: boolean;
  nbTradeUses?: number;
  maximumNbTradeUses?: number;
  realPrice?: number;
}

export function readOffers(trades: readonly RawTrade[] | null | undefined): Offer[] {
  return (trades ?? []).flatMap((t, index) => {
    const first = t.inputItem1;
    const out = t.outputItem;
    if (!first?.name || !out?.name) return [];
    const give = [{ name: first.name, count: Math.max(1, t.realPrice ?? first.count) }];
    if (t.hasItem2 && t.inputItem2?.name && t.inputItem2.count > 0) give.push({ name: t.inputItem2.name, count: t.inputItem2.count });
    const maxUses = t.maximumNbTradeUses ?? 0;
    const usesLeft = Math.max(0, maxUses - (t.nbTradeUses ?? 0));
    return [{ index, give, get: { name: out.name, count: out.count }, usesLeft, maxUses, disabled: !!t.tradeDisabled || usesLeft === 0 }];
  });
}

/** "32 stick -> 1 emerald (16 left)". */
export function offerText(o: Offer): string {
  return `${o.give.map((g) => `${g.count} ${g.name}`).join(" + ")} -> ${o.get.count} ${o.get.name} (${o.disabled ? "out of stock" : `${o.usesLeft} left`})`;
}

/** The novice fletcher's offers as the game has them (Java 1.21; two of the three at random), for a plan before the screen is seen. */
export const NOVICE_FLETCHER: Offer[] = [
  { index: 0, give: [{ name: "stick", count: 32 }], get: { name: "emerald", count: 1 }, usesLeft: 16, maxUses: 16, disabled: false },
  { index: 1, give: [{ name: "emerald", count: 1 }], get: { name: "arrow", count: 16 }, usesLeft: 12, maxUses: 12, disabled: false },
  { index: 2, give: [{ name: "emerald", count: 1 }, { name: "gravel", count: 10 }], get: { name: "flint", count: 10 }, usesLeft: 12, maxUses: 12, disabled: false }
];

const LOG = /^(?:[a-z_]+_log|[a-z_]+_wood|crimson_stem|warped_stem|crimson_hyphae|warped_hyphae)$/;
const PLANKS = /_planks$/;
/** What the body sells for emeralds of its own accord: sticks, made from wood beyond the reserve. Nothing it needs (flint, string, feathers). */
export const SOLD_FOR_EMERALDS = ["stick"];

export interface TradePlan {
  want: string;
  count: number;
  have: number;
  /** The offer that gives what is wanted, and how often (null: the villager does not have it). */
  buy: { index: number; times: number; text: string } | null;
  emeralds: { needed: number; carried: number };
  /** The offer that gives emeralds for sticks, and how often. */
  sell: { index: number; times: number; text: string; sticks: number } | null;
  /** Made first, in the inventory (no table): planks from logs, sticks from planks. Logs and planks counted as used. */
  craft: { logs: number; planks: number; sticks: number };
  /** What it comes to: the wanted item carried after the trades (`have` and what they bring). */
  after: number;
  enough: boolean;
  /** When not enough: what is short, in the words for the model. */
  short?: string;
  /** Planks' worth kept back as the wood reserve (woodReserve.ts, the owner's rule). */
  kept: number;
}

/**
 * From what is carried to `count` more of `want`: buy it with emeralds (or whatever its offer asks), and
 * when the emeralds are short sell sticks for them, the sticks made from planks and logs beyond the wood
 * reserve (WOOD_RESERVE_MIN planks' worth stays). Bounded by the offers' uses left.
 */
export function tradePlan(inventory: Record<string, number>, offers: readonly Offer[], want: string, count: number, keep = WOOD_RESERVE_MIN): TradePlan {
  const have = inventory[want] ?? 0;
  const needed = Math.max(0, count);
  const base: TradePlan = { want, count, have, buy: null, emeralds: { needed: 0, carried: inventory.emerald ?? 0 }, sell: null, craft: { logs: 0, planks: 0, sticks: 0 }, after: have, enough: needed === 0, kept: keep };
  if (needed === 0) return base;
  const buys = offers.filter((o) => o.get.name === want && !o.disabled);
  // Paid with emeralds alone first (the arrows' 1 emerald, not the flint's emerald and gravel).
  const buy = buys.sort((a, b) => a.give.length - b.give.length)[0];
  if (!buy) {
    const gone = offers.find((o) => o.get.name === want);
    return { ...base, short: gone ? `its ${want} offer is out of stock (${offerText(gone)}): it restocks at its workstation, up to twice a day` : `it has no offer that gives ${want}` };
  }
  const timesWanted = Math.min(Math.ceil(needed / buy.get.count), buy.usesLeft);
  const price = buy.give.find((g) => g.name === "emerald")?.count ?? 0;
  const others = buy.give.filter((g) => g.name !== "emerald");
  // What else the offer asks for, carried: it bounds the trades as the emeralds do.
  let times = timesWanted;
  for (const g of others) times = Math.min(times, Math.floor((inventory[g.name] ?? 0) / g.count));
  const emeraldsNeeded = times * price;
  const carried = inventory.emerald ?? 0;
  let sell: TradePlan["sell"] = null;
  let craftPlan = { logs: 0, planks: 0, sticks: 0 };
  let emeraldsThen = carried;
  let woodShort = "";
  if (emeraldsNeeded > carried) {
    const sale = offers.filter((o) => o.get.name === "emerald" && !o.disabled && o.give.length === 1 && SOLD_FOR_EMERALDS.includes(o.give[0].name))[0];
    if (sale) {
      const sticksEach = sale.give[0].count;
      const salesFull = Math.ceil((emeraldsNeeded - carried) / sale.get.count);
      const salesWanted = Math.min(salesFull, sale.usesLeft);
      const sticksCarried = inventory.stick ?? 0;
      const planksCarried = Object.entries(inventory).filter(([n]) => PLANKS.test(n)).reduce((s, [, c]) => s + c, 0);
      const logsCarried = Object.entries(inventory).filter(([n]) => LOG.test(n)).reduce((s, [, c]) => s + c, 0);
      // Planks' worth free to use: all of it less the reserve, kept as logs where it can be.
      const spare = Math.max(0, planksCarried + 4 * logsCarried - keep);
      const sticksPossible = sticksCarried + Math.floor(spare / 2) * 4;
      const sales = Math.min(salesWanted, Math.floor(sticksPossible / sticksEach));
      if (sales > 0) {
        const sticks = sales * sticksEach;
        const toMake = Math.max(0, sticks - sticksCarried);
        const stickCrafts = Math.ceil(toMake / 4);
        const planks = stickCrafts * 2;
        const fromLogs = Math.max(0, planks - planksCarried);
        craftPlan = { logs: Math.ceil(fromLogs / 4), planks, sticks: stickCrafts * 4 };
        sell = { index: sale.index, times: sales, text: offerText(sale), sticks };
        emeraldsThen = carried + sales * sale.get.count;
      }
      if (sales < salesWanted) {
        const sticksMissing = salesWanted * sticksEach - sticksPossible;
        const logsMissing = Math.ceil((Math.ceil(sticksMissing / 4) * 2) / 4);
        woodShort = `${logsMissing} more logs (${sticksMissing} sticks) beyond the ${keep} planks' worth kept as the wood reserve`;
      } else if (salesFull > sale.usesLeft) {
        woodShort = `its stick offer has ${sale.usesLeft} trades left`;
      }
    } else {
      woodShort = "it buys no sticks: bring emeralds";
    }
  }
  const affordable = price > 0 ? Math.min(times, Math.floor(emeraldsThen / price)) : times;
  const after = have + affordable * buy.get.count;
  const buyPlan = affordable > 0 ? { index: buy.index, times: affordable, text: offerText(buy) } : null;
  const enough = after - have >= count;
  let short: string | undefined;
  if (!enough) {
    const parts: string[] = [];
    if (timesWanted < Math.ceil(needed / buy.get.count)) parts.push(`its ${want} offer has ${buy.usesLeft} trades left (${buy.usesLeft * buy.get.count} ${want})`);
    for (const g of others) if (Math.floor((inventory[g.name] ?? 0) / g.count) < timesWanted) parts.push(`${g.count * timesWanted} ${g.name} for it (${inventory[g.name] ?? 0} carried)`);
    if (woodShort) parts.push(`${emeraldsNeeded - emeraldsThen} emeralds short: ${woodShort}`);
    short = parts.join("; ") || `${count - (after - have)} ${want} more than it can pay for`;
  }
  return { ...base, buy: buyPlan, emeralds: { needed: affordable * price, carried }, sell, craft: craftPlan, after, enough, ...(short ? { short } : {}) };
}

/** The plan as one line: "craft 8 planks from 2 logs and 16 sticks; sell 32 stick -> 1 emerald x1; buy 1 emerald -> 16 arrow x4: 64 arrow". */
export function planText(p: TradePlan): string {
  const parts: string[] = [];
  if (p.craft.sticks > 0) parts.push(`${p.craft.logs > 0 ? `${p.craft.logs * 4} planks from ${p.craft.logs} logs, ` : ""}${p.craft.sticks} sticks from ${p.craft.planks} planks`);
  if (p.sell) parts.push(`sell ${p.sell.text.replace(/ \(.*\)$/, "")} x${p.sell.times}`);
  if (p.buy) parts.push(`buy ${p.buy.text.replace(/ \(.*\)$/, "")} x${p.buy.times}`);
  return `${parts.join("; ") || "nothing to trade"}: ${p.after} ${p.want}${p.short ? ` (short: ${p.short})` : ""}`;
}

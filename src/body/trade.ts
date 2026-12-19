// Trading with villagers as a player does (6h, the owner's word of 2026-11-20): up to the villager,
// a click on it opens its trade screen (mineflayer's openVillager, the player's merchant window), an
// offer is chosen and taken as often as wanted and its uses allow, the screen closed. For arrows: a
// fletcher sells 16 for an emerald and buys 32 sticks for one; with no fletcher in sight an unemployed
// villager is made one with a carried fletching table placed near it (it takes a free workstation of
// its own accord; the profession is read from its metadata), and a new fletcher whose two novice offers
// (of three) lack what is needed is given another try: the table mined and placed again before any
// trade, which a villager never traded with gives up its profession for (the game's own rule).
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { countInventory, type Vec3Like } from "../core/worldState";
import { mine, place } from "./blocks";
import { guarded, throwIfAborted, waitFor, type ActionContext } from "./context";
import { craft } from "./crafting";
import { ActionError } from "./errors";
import { goTo, roundPos } from "./nav";
import { inSightOnly, perceivedNearbyEntities, perceptionOf } from "./perception";
import { tradePlan, offerText, planText, readOffers, type Offer, type RawTrade } from "./tradePlan";
import { entityInReach } from "./vanilla";
import { SOLD_BY, WORKSTATION, lookText, unemployed, villagerLook, type Profession } from "./villagers";
import { WOOD_RESERVE_MIN } from "./woodReserve";
import { waitingOnPurpose } from "./standstill";

/** Villagers looked for within this (in sight in the vanilla profile). */
export const VILLAGER_RANGE = 32;
/** A new workstation is taken within this, else the trade gives up (measured: docs/phases/6h.md). */
export const TAKE_WAIT_MS = 60_000;
/** A villager given up its profession within this after its table was mined. */
const DROP_WAIT_MS = 30_000;
/**
 * At most this many tries of a new fletcher's offers (the table mined and placed again), about 7 s
 * each. A novice fletcher draws 2 of its 3 offers, and only the stick and arrow pair serves a bot
 * without emeralds: 1 in 3 by the game's rule, 10 in 51 draws on the Windows pool (6u). With 6 tries
 * after the first, 7 draws without that pair failed 3 of 9 pens in three runs of trade.itest; with 20
 * the chance is under 1 % even at 1 in 5 a draw, and the tries take under three minutes.
 */
export const MAX_REROLLS = 20;
/** A trade screen that did not open within this: none will (no profession, a nitwit, a child, asleep). */
const OPEN_MS = 5000;
/** One offer taken n times: this long and a second a trade at most. */
const TRADE_MS = 8000;
const DEFAULT_MAX_SECONDS = 300;

export interface VillagerInfo {
  id: number;
  /** What its robe shows: "fletcher (novice)", "unemployed", "nitwit", "a child". */
  is: string;
  profession: string;
  level: number;
  position: Vec3Like;
  distance: number;
}

export interface TradesResult {
  villager: VillagerInfo;
  offers: Offer[];
  /** The offers as the screen shows them: "32 stick -> 1 emerald (16 left)". */
  text: string[];
}

export interface TradeOptions {
  /** An entity id; else the nearest villager in sight that sells `want`, else one made a fletcher. */
  villager?: number;
  /** The whole trade's bound (default 300 s): the walk, making a fletcher, the trades. */
  maxSeconds?: number;
}

export interface TradeResult {
  villager: VillagerInfo;
  /** A fletcher made first: where the table stands, how often its offers were tried again, how long it took. */
  made?: { table: Vec3Like; villager: number; rerolls: number; seconds: number; tried?: string[][] };
  /** Made in the inventory before the trades: planks from logs, sticks from planks. */
  crafted?: Record<string, number>;
  /** The trades taken: the offer and how often. */
  trades: Array<{ offer: string; times: number }>;
  /** What left the inventory and what came into it, in all. */
  gave: Record<string, number>;
  got: Record<string, number>;
  /** Of `want`, carried now. */
  have: number;
  /** The offers after the trades. */
  offers: string[];
  plan: string;
  /** Why fewer came than asked: what is short. */
  short?: string;
}

interface VillagerWindow {
  trades: RawTrade[] | null;
  slots: Array<{ name: string; count: number; stackSize?: number } | null>;
  inventoryStart: number;
  inventoryEnd: number;
  close(): void;
}

/**
 * What the player carries as the open screen shows it: while a screen is open the client keeps the
 * inventory in the screen's own slots (copied back when it closes), so bot.inventory does not change
 * with a trade (the server test: "brought nothing" with the emerald there).
 */
function screenCounts(window: VillagerWindow): Record<string, number> {
  const out: Record<string, number> = {};
  for (let i = window.inventoryStart; i < window.inventoryEnd; i++) {
    const item = window.slots[i];
    if (item) out[item.name] = (out[item.name] ?? 0) + item.count;
  }
  return out;
}

/** Whether the screen's inventory part has room for this item. */
function screenRoom(window: VillagerWindow, item: { name: string; count: number }): boolean {
  for (let i = window.inventoryStart; i < window.inventoryEnd; i++) {
    const it = window.slots[i];
    if (!it || (it.name === item.name && it.count + item.count <= (it.stackSize ?? 64))) return true;
  }
  return false;
}

function info(bot: Bot, entity: Entity): VillagerInfo {
  const look = villagerLook(entity) ?? { profession: "none", level: 1, baby: false };
  return { id: entity.id, is: lookText(look), profession: String(look.profession), level: look.level, position: roundPos(entity.position), distance: Math.round(bot.entity.position.distanceTo(entity.position) * 10) / 10 };
}

/** The offers last read off each villager's screen, by entity id: a fletcher read and found without arrows is not walked to again. */
const books = new WeakMap<Bot, Map<number, Offer[]>>();
function offersBook(bot: Bot): Map<number, Offer[]> {
  let b = books.get(bot);
  if (!b) books.set(bot, (b = new Map()));
  return b;
}

/** The villagers in sight (the vanilla profile; all the client knows of in the open one) within VILLAGER_RANGE, nearest first. */
function villagersInSight(bot: Bot): Entity[] {
  return perceivedNearbyEntities(bot, { name: "villager", maxDistance: VILLAGER_RANGE })
    .map((e) => bot.entities[e.id])
    .filter((e): e is Entity => !!e && !!e.position);
}

function resolveVillager(bot: Bot, id: unknown): Entity {
  if (typeof id !== "number" || !Number.isInteger(id)) throw new ActionError("invalid_argument", `villager must be an entity id (from mc.nearbyEntities), got ${JSON.stringify(id)}`);
  const entity = bot.entities[id];
  if (!entity || entity.name !== "villager") throw new ActionError("not_found", `no villager with id ${id}`);
  if (inSightOnly(perceptionOf(bot)) && !perceivedNearbyEntities(bot, { name: "villager", maxDistance: 64 }).some((e) => e.id === id)) {
    throw new ActionError("not_found", `villager #${id} is not in sight`);
  }
  return entity;
}

/** Up to the villager until it is within a player's reach and in sight (it walks about: followed a few times). */
async function walkUpTo(ctx: ActionContext, entity: Entity, until: number): Promise<void> {
  const { bot } = ctx;
  for (let walks = 0; walks < 6; walks++) {
    throwIfAborted(ctx);
    if (!entity.isValid) throw new ActionError("not_found", `villager #${entity.id} is gone`);
    if (entityInReach(bot, entity).ok) return;
    if (Date.now() > until) break;
    const p = entity.position;
    await goTo(ctx, { x: p.x, y: p.y, z: p.z }, { range: 2, timeoutMs: Math.min(60000, Math.max(5000, until - Date.now())) }).catch((error: unknown) => {
      if (error instanceof ActionError && error.code === "aborted") throw error;
    });
  }
  const reach = entityInReach(bot, entity);
  if (!reach.ok) throw new ActionError("unreachable", `cannot get within reach of villager #${entity.id}: ${reach.why}`, { villager: entity.id });
}

/** A click on the villager: its trade screen, or failed when none opens (no profession, a nitwit, a child, asleep). */
async function openScreen(ctx: ActionContext, entity: Entity): Promise<VillagerWindow> {
  const { bot } = ctx;
  await bot.lookAt(entity.position.offset(0, (entity.height ?? 1.95) * 0.85, 0), true);
  const opening = (bot as unknown as { openVillager: (e: Entity) => Promise<VillagerWindow> }).openVillager(entity);
  // Late, after the wait was given up: closed again, nothing left open.
  opening.then((w) => (late ? w.close() : undefined), () => undefined);
  let late = false;
  try {
    return await guarded(ctx, opening, { timeoutMs: OPEN_MS, what: `the trade screen of villager #${entity.id}` });
  } catch (error) {
    late = true;
    if (error instanceof ActionError && error.code === "timeout") {
      const look = villagerLook(entity);
      throw new ActionError("failed", `villager #${entity.id} (${look ? lookText(look) : "?"}) opened no trade screen: one without a profession, a nitwit, a child or a sleeping villager has none`, { villager: entity.id });
    }
    throw error;
  }
}

/**
 * Closes the screen and has the server send the inventory again (mineflayer's no-op click). Measured
 * (6h): after a merchant screen the next clicks in the inventory's own grid went with the merchant
 * screen's state id, and a craft of planks right after failed ("missing ingredient", buttons in the
 * grid, a result stuck on the cursor), with or without a wait; with the sync it does not.
 */
async function closeScreen(ctx: ActionContext, window: VillagerWindow): Promise<void> {
  window.close();
  await syncInventory(ctx);
}

/** The server sends the inventory again (a no-op click, mineflayer's _syncWindow): the client's state id and slots are the server's after it. */
async function syncInventory(ctx: ActionContext): Promise<void> {
  const { bot } = ctx;
  const sync = (bot as unknown as { _syncWindow?: (w: unknown) => Promise<void> })._syncWindow;
  if (typeof sync !== "function") return;
  await guarded(ctx, sync.call(bot, bot.inventory), { timeoutMs: 3000, what: "the inventory's sync" }).catch((error: unknown) => {
    if (error instanceof ActionError && error.code === "aborted") throw error;
  });
}

/** Opens, reads and closes. */
async function readScreen(ctx: ActionContext, entity: Entity): Promise<Offer[]> {
  const window = await openScreen(ctx, entity);
  try {
    return readOffers(window.trades);
  } finally {
    await closeScreen(ctx, window);
  }
}

/** The offers of a villager in sight (an id, or the nearest that has a profession): walks up to it, opens its screen, reads, closes. */
export async function trades(ctx: ActionContext, villager?: unknown, options: { maxSeconds?: number } = {}): Promise<TradesResult> {
  const { bot } = ctx;
  throwIfAborted(ctx);
  const until = Date.now() + (options.maxSeconds ?? 120) * 1000;
  let entity: Entity;
  if (villager !== undefined && villager !== null) entity = resolveVillager(bot, villager);
  else {
    const seen = villagersInSight(bot);
    const trader = seen.find((e) => {
      const look = villagerLook(e);
      return !!look && !look.baby && look.profession !== "none" && look.profession !== "nitwit";
    });
    if (!trader) throw new ActionError("not_found", seen.length ? `no villager in sight with a profession (${seen.map((e) => `#${e.id} ${lookText(villagerLook(e)!)}`).join(", ")})` : `no villager in sight within ${VILLAGER_RANGE} blocks`);
    entity = trader;
  }
  const look = villagerLook(entity);
  if (look && (look.baby || look.profession === "none" || look.profession === "nitwit")) {
    // Known from its robe: no screen to open.
    return { villager: info(bot, entity), offers: [], text: [] };
  }
  await walkUpTo(ctx, entity, until);
  const offers = await ctx.hand.run(() => readScreen(ctx, entity));
  offersBook(bot).set(entity.id, offers);
  return { villager: info(bot, entity), offers, text: offers.map(offerText) };
}

/** Free cells by the villager where a workstation stands on solid ground, nearest the bot first; never its cell nor the bot's. */
export function tableCells(bot: Bot, near: Vec3): Vec3[] {
  const centre = near.floored();
  const feet = bot.entity.position.floored();
  const open = (name: string | undefined): boolean => !!name && /^(air|cave_air|short_grass|fern|snow)$/.test(name);
  const boxes = Object.values(bot.entities).filter((e) => e.position && e !== bot.entity && e.position.distanceTo(near) < 8 && e.name !== "item");
  const out: Vec3[] = [];
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      for (let dy = -1; dy <= 1; dy++) {
        const cell = centre.offset(dx, dy, dz);
        if (Math.abs(dx) + Math.abs(dz) < 2) continue;
        if (cell.x === feet.x && cell.z === feet.z && (cell.y === feet.y || cell.y === feet.y + 1)) continue;
        const here = bot.blockAt(cell);
        const below = bot.blockAt(cell.offset(0, -1, 0));
        const above = bot.blockAt(cell.offset(0, 1, 0));
        if (!open(here?.name) || below?.boundingBox !== "block" || !open(above?.name)) continue;
        // Not on a bed, a workstation or a path's edge a villager needs; not into anyone's box.
        if (/_bed$|^bell$|_table$|^composter$|^lectern$|^barrel$|^cauldron$|^loom$|^grindstone$|^stonecutter$|^smoker$|^blast_furnace$|^brewing_stand$|^dirt_path$|^farmland$/.test(below.name)) continue;
        if (boxes.some((e) => Math.abs(e.position.x - (cell.x + 0.5)) < 0.3 + (e.width ?? 0.6) / 2 && Math.abs(e.position.z - (cell.z + 0.5)) < 0.3 + (e.width ?? 0.6) / 2 && e.position.y < cell.y + 1 && e.position.y + (e.height ?? 1.8) > cell.y)) continue;
        out.push(cell);
      }
    }
  }
  return out.sort((a, b) => a.distanceTo(bot.entity.position) + 0.5 * a.distanceTo(near) - (b.distanceTo(bot.entity.position) + 0.5 * b.distanceTo(near)));
}

/** The profession of every villager the client knows of within 32 of a point, by id. */
function professionsNear(bot: Bot, at: Vec3): Map<number, string> {
  const out = new Map<number, string>();
  for (const e of Object.values(bot.entities)) {
    if (e.name !== "villager" || !e.position || e.position.distanceTo(at) > 32) continue;
    const look = villagerLook(e);
    if (look) out.set(e.id, String(look.profession));
  }
  return out;
}

/** Places the workstation and waits until a villager near it takes the profession; returns that villager. */
async function placeAndWait(ctx: ActionContext, block: string, profession: string, cell: Vec3 | null, near: Vec3, until: number): Promise<{ table: Vec3; taker: Entity; ms: number }> {
  const { bot } = ctx;
  const before = professionsNear(bot, near);
  let table: Vec3 | null = null;
  const tried: string[] = [];
  // The cell asked for first (a reroll's: where the table stood), then the free cells by the villager
  // (the server test: the villager had stepped into the old cell, and the table went nowhere).
  const cells = [...(cell ? [cell] : []), ...tableCells(bot, near).filter((c) => !cell || !c.equals(cell))].slice(0, 6);
  for (const c of cells) {
    try {
      const placed = await place(ctx, block, c);
      table = new Vec3(placed.placed.position.x, placed.placed.position.y, placed.placed.position.z);
      break;
    } catch (error) {
      if (!(error instanceof ActionError) || error.code === "aborted" || error.code === "missing_item") throw error;
      tried.push(`(${c.x}, ${c.y}, ${c.z}): ${error.message}`);
    }
  }
  if (!table) throw new ActionError("cannot_place", `no cell by the villager took the ${block}${tried.length ? `: ${tried.join("; ")}` : ": no free cell on solid ground within 3 of it"}`);
  const t0 = Date.now();
  // Out of its way a little: a villager takes its workstation within 2 of it.
  // 10k: a villager taking the workstation is waited for: a wait of its own (standstill.ts).
  const taker = await waitingOnPurpose(bot, "a villager taking the workstation", () =>
    waitFor(
      ctx,
      () =>
        Object.values(bot.entities).find((e) => {
          if (e.name !== "villager" || !e.position || e.position.distanceTo(table!) > 32) return false;
          const look = villagerLook(e);
          return !!look && look.profession === profession && before.get(e.id) !== profession;
        }),
      Math.max(1000, Math.min(TAKE_WAIT_MS, until - Date.now())),
      500
    )
  );
  if (!taker) {
    throw new ActionError("failed", `no villager took the ${block} at (${table.x}, ${table.y}, ${table.z}) within ${Math.round(Math.min(TAKE_WAIT_MS, until - t0) / 1000)} s (it stands there still; villagers take a workstation by day, awake, when they can walk to it)`, { table: { x: table.x, y: table.y, z: table.z } });
  }
  return { table, taker, ms: Date.now() - t0 };
}

/** What a new fletcher's offers must have for the plan: the wanted item, and sticks to emeralds when the emeralds carried do not pay. */
function offersServe(offers: Offer[], want: string, count: number, emeralds: number): boolean {
  const buy = offers.find((o) => o.get.name === want && !o.disabled);
  if (!buy) return false;
  const price = buy.give.find((g) => g.name === "emerald")?.count ?? 0;
  if (emeralds >= Math.ceil(count / buy.get.count) * price) return true;
  return offers.some((o) => o.get.name === "emerald" && !o.disabled && o.give.length === 1 && o.give[0].name === "stick");
}

/** The kind of log carried most (its planks made first, the reserve kept as the rest). */
function mostLogs(inventory: Record<string, number>): string | null {
  const logs = Object.entries(inventory).filter(([n]) => /_(log|stem)$/.test(n) && !n.startsWith("stripped_")).sort((a, b) => b[1] - a[1]);
  return logs[0]?.[0] ?? null;
}

function planksOfLog(log: string): string {
  return log.replace(/_(log|stem)$/, "_planks");
}

function diff(before: Record<string, number>, after: Record<string, number>): { gave: Record<string, number>; got: Record<string, number> } {
  const gave: Record<string, number> = {};
  const got: Record<string, number> = {};
  for (const name of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const d = (after[name] ?? 0) - (before[name] ?? 0);
    if (d > 0) got[name] = d;
    if (d < 0) gave[name] = -d;
  }
  return { gave, got };
}

/**
 * Trades for `count` more of `want` with a villager in sight (or `options.villager`): its offer for it
 * taken as often as needed and its uses allow, paid with emeralds; when they are short, the sticks
 * offer sold first, the sticks made in the inventory from planks and logs beyond the wood reserve.
 * With no villager in sight that sells it, an unemployed one is made one (arrows: a fletcher, with a
 * carried fletching table). Says what it made, gave and got, and what is left.
 */
export async function trade(ctx: ActionContext, wantArg: unknown, countArg: unknown = 1, options: TradeOptions = {}): Promise<TradeResult> {
  const { bot } = ctx;
  throwIfAborted(ctx);
  if (typeof wantArg !== "string" || !bot.registry.itemsByName[wantArg.replace(/^minecraft:/, "")]) throw new ActionError("invalid_argument", `want must be an item name, got ${JSON.stringify(wantArg)}`);
  const want = wantArg.replace(/^minecraft:/, "");
  if (typeof countArg !== "number" || !Number.isInteger(countArg) || countArg < 1 || countArg > 2304) throw new ActionError("invalid_argument", `count must be a whole number from 1 to 2304, got ${JSON.stringify(countArg)}`);
  const count = countArg;
  const t0 = Date.now();
  const until = t0 + Math.max(10, options.maxSeconds ?? DEFAULT_MAX_SECONDS) * 1000;
  const startInv = countInventory(bot.inventory.slots);
  const startHave = startInv[want] ?? 0;
  const profession = SOLD_BY[want] as Exclude<Profession, "none" | "nitwit"> | undefined;
  const station = profession ? WORKSTATION[profession] : undefined;

  // The villager: the one named, else one in sight whose robe says it sells it, else one made so.
  let entity: Entity | null = options.villager !== undefined ? resolveVillager(bot, options.villager) : null;
  let made: TradeResult["made"];
  let madeHere: { table: Vec3; rerolls: number } | null = null;
  const book = offersBook(bot);
  /** Offers read in the choice below, for the villager chosen. */
  let readNow: Offer[] | null = null;
  if (!entity) {
    const seen = villagersInSight(bot);
    // Those of the profession: the ones known to sell it first, then those not read yet; one read and found without it is left.
    const sellers = profession ? seen.filter((e) => villagerLook(e)?.profession === profession && !villagerLook(e)?.baby) : [];
    const sells = (o: Offer[] | undefined): boolean => !!o?.some((x) => x.get.name === want);
    const ordered = [...sellers.filter((e) => sells(book.get(e.id))), ...sellers.filter((e) => !book.has(e.id))];
    const without: string[] = [];
    for (const candidate of ordered.slice(0, 4)) {
      if (Date.now() > until - 20000) break;
      await walkUpTo(ctx, candidate, until);
      const offers = await ctx.hand.run(() => readScreen(ctx, candidate));
      book.set(candidate.id, offers);
      if (offers.some((o) => o.get.name === want && !o.disabled)) {
        entity = candidate;
        readNow = offers;
        break;
      }
      without.push(`#${candidate.id} (${offers.map(offerText).join("; ") || "no offers"})`);
    }
    for (const e of sellers) if (book.has(e.id) && !sells(book.get(e.id)) && !without.some((w) => w.startsWith(`#${e.id} `))) without.push(`#${e.id} (${(book.get(e.id) ?? []).map(offerText).join("; ")})`);
    if (!entity) {
      const seenText = `${seen.length ? `seen: ${seen.map((e) => `#${e.id} ${lookText(villagerLook(e)!)}`).join(", ")}` : `no villager in sight within ${VILLAGER_RANGE} blocks`}${without.length ? `; without ${want} now: ${without.join(", ")}` : ""}`;
      if (!profession || !station) throw new ActionError("not_found", `no villager in sight known to sell ${want} (${seenText}); name one: { villager: id }`);
      const free = seen.find((e) => unemployed(villagerLook(e)));
      if (!free) throw new ActionError("not_found", `no ${profession} in sight that sells ${want} and no unemployed villager to make one (${seenText}); a nitwit or a child never takes a workstation`);
      if (!(startInv[station] ?? 0)) throw new ActionError("missing_item", `no ${profession} in sight: villager #${free.id} (unemployed) becomes one at a ${station} placed near it, and none is carried (craft one: ${station === "fletching_table" ? "2 flint and 4 planks at a crafting table" : "mc.recipes"})`, { item: station, villager: free.id });
      await walkUpTo(ctx, free, until);
      const first = await placeAndWait(ctx, station, profession, null, free.position.clone(), until);
      entity = first.taker;
      madeHere = { table: first.table, rerolls: 0 };
    }
  }
  if (villagerLook(entity)?.baby) throw new ActionError("invalid_argument", `villager #${entity.id} is a child: no trades`);

  // Its offers; a fletcher made here whose offers do not serve is tried again (the table mined and placed anew).
  let offers = readNow ?? (await walkUpTo(ctx, entity, until), await ctx.hand.run(() => readScreen(ctx, entity!)));
  book.set(entity.id, offers);
  /** Each new fletcher's offers, as tried (the record's count of the novice draws). */
  const tried: string[][] = madeHere ? [offers.map(offerText)] : [];
  while (madeHere && !offersServe(offers, want, count, startInv.emerald ?? 0) && madeHere.rerolls < MAX_REROLLS && Date.now() < until - 20000) {
    const table = madeHere.table;
    const was = entity.id;
    await mine(ctx, table, { vein: false });
    // The game takes the profession back from one never traded with once its workstation is gone.
    // 10k: a villager dropping its profession is waited for: a wait of its own (standstill.ts).
    const dropped = await waitingOnPurpose(bot, "a villager dropping its profession", () => waitFor(ctx, () => villagerLook(bot.entities[was] ?? entity!)?.profession === "none", Math.min(DROP_WAIT_MS, Math.max(1000, until - Date.now())), 500));
    if (!dropped) break;
    const again = await placeAndWait(ctx, station!, profession!, (bot.blockAt(table)?.name ?? "air") === "air" ? table : null, entity.position.clone(), until);
    entity = again.taker;
    madeHere = { table: again.table, rerolls: madeHere.rerolls + 1 };
    await walkUpTo(ctx, entity, until);
    offers = await ctx.hand.run(() => readScreen(ctx, entity!));
    book.set(entity.id, offers);
    tried.push(offers.map(offerText));
  }
  if (madeHere) made = { table: { x: madeHere.table.x, y: madeHere.table.y, z: madeHere.table.z }, villager: entity.id, rerolls: madeHere.rerolls, seconds: Math.round((Date.now() - t0) / 1000), tried };

  // The plan from what is carried; the sticks made before the screen opens again (a player crafts in its own grid).
  const plan = tradePlan(countInventory(bot.inventory.slots), offers, want, count, WOOD_RESERVE_MIN);
  if (!plan.buy) {
    const sells = offers.some((o) => o.get.name === want && !o.disabled);
    const who = `villager #${entity.id} (${lookText(villagerLook(entity)!)})`;
    const data = { villager: entity.id, offers: offers.map(offerText), ...(made ? { made } : {}) };
    // It sells it, but nothing carried pays for one trade.
    if (sells) throw new ActionError("missing_item", `${who} sells ${want}, but what you carry pays for no trade: ${plan.short ?? "nothing to pay with"}`, data);
    throw new ActionError("not_found", `${who} does not sell ${want} now: ${plan.short ?? "no such offer"}; its offers: ${offers.map(offerText).join("; ") || "none"}${made ? `; tried ${made.rerolls + 1} times with the ${station} at (${made.table.x}, ${made.table.y}, ${made.table.z})` : ""}`, data);
  }
  let crafted: Record<string, number> | undefined;
  if (plan.craft.sticks > 0) {
    crafted = {};
    // The kind carried most first; the rest of the reserve stays logs of the kinds left.
    let logsLeft = plan.craft.logs;
    for (let kinds = 0; logsLeft > 0 && kinds < 4; kinds++) {
      const log = mostLogs(countInventory(bot.inventory.slots));
      if (!log) break;
      const n = Math.min(logsLeft, countInventory(bot.inventory.slots)[log] ?? 0);
      const planks = planksOfLog(log);
      crafted[planks] = (crafted[planks] ?? 0) + (await craft(ctx, planks, n * 4)).crafted.count;
      logsLeft -= n;
    }
    crafted.stick = (await craft(ctx, "stick", plan.craft.sticks)).crafted.count;
  }

  // The trades: the sticks sold, then what is wanted bought, in one opening of the screen.
  throwIfAborted(ctx);
  await walkUpTo(ctx, entity, until);
  const beforeTrades = countInventory(bot.inventory.slots);
  const done: TradeResult["trades"] = [];
  let shortBy: string | undefined;
  let after: Offer[] = offers;
  await ctx.hand.run(async () => {
    const window = await openScreen(ctx, entity!);
    try {
      const take = async (offerIndex: number, times: number): Promise<number> => {
        let taken = 0;
        for (let i = 0; i < times; i++) {
          throwIfAborted(ctx);
          const now = readOffers(window.trades).find((o) => o.index === offerIndex);
          if (!now || now.disabled) break;
          const inv = screenCounts(window);
          if (now.give.some((g) => (inv[g.name] ?? 0) < g.count)) break;
          if (!screenRoom(window, now.get)) {
            shortBy = "the inventory is full";
            break;
          }
          const gotBefore = inv[now.get.name] ?? 0;
          try {
            await guarded(ctx, (bot as unknown as { trade: (w: VillagerWindow, i: number, n: number) => Promise<void> }).trade(window, offerIndex, 1), { timeoutMs: TRADE_MS, what: `the trade ${offerText(now)}` });
          } catch (error) {
            if (error instanceof ActionError && error.code === "aborted") throw error;
            shortBy = `the trade ${offerText(now)} failed: ${error instanceof Error ? error.message : String(error)}`;
            break;
          }
          const arrived = await waitFor(ctx, () => (screenCounts(window)[now.get.name] ?? 0) > gotBefore, 2000, 50);
          if (!arrived) {
            shortBy = `the trade ${offerText(now)} brought nothing into the inventory`;
            break;
          }
          taken += 1;
        }
        return taken;
      };
      if (plan.sell) {
        const sold = await take(plan.sell.index, plan.sell.times);
        if (sold > 0) done.push({ offer: plan.sell.text.replace(/ \(.*\)$/, ""), times: sold });
      }
      // Bought as far as the emeralds now carried pay, up to what was asked.
      const buyOffer = readOffers(window.trades).find((o) => o.index === plan.buy!.index);
      if (buyOffer) {
        const price = buyOffer.give.find((g) => g.name === "emerald")?.count ?? 0;
        const emeralds = screenCounts(window).emerald ?? 0;
        const times = Math.min(Math.ceil(count / buyOffer.get.count), price > 0 ? Math.floor(emeralds / price) : plan.buy!.times, buyOffer.usesLeft);
        const bought = await take(buyOffer.index, times);
        if (bought > 0) done.push({ offer: offerText(buyOffer).replace(/ \(.*\)$/, ""), times: bought });
      }
      after = readOffers(window.trades);
      book.set(entity!.id, after);
    } finally {
      await closeScreen(ctx, window);
    }
  });
  const end = countInventory(bot.inventory.slots);
  const { gave, got } = diff(beforeTrades, end);
  const have = end[want] ?? 0;
  const gained = have - startHave;
  const short = gained >= count ? undefined : shortBy ?? plan.short ?? `${count - gained} ${want} short`;
  return {
    villager: info(bot, entity),
    ...(made ? { made } : {}),
    ...(crafted ? { crafted } : {}),
    trades: done,
    gave,
    got,
    have,
    offers: after.map(offerText),
    plan: planText(plan),
    ...(short ? { short } : {})
  };
}

/** For the server tests: a villager's look by id. */
export function professionOf(bot: Bot, id: number): string | null {
  const e = bot.entities[id];
  const look = e ? villagerLook(e) : null;
  return look ? String(look.profession) : null;
}

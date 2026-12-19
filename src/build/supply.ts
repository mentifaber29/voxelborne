import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { waitFor, type ActionContext } from "../body/context";
import { ActionError } from "../body/errors";
import { guardedSite } from "../body/keepClear";
import { chestContents, chestKeptShut, deposit, withdraw, type ChestInfo } from "../body/storage";
import { tierRank } from "../body/tools";
import { LEG_LOGS } from "../body/legLogs";
import { createApi } from "../body/api";
import { guardedAt, keptClearAt, nearestClear } from "../body/keepClear";
import { STORE_REACH, chestRefusal } from "../body/siteRules";
import { chestSpots } from "../body/stash";

/**
 * A build's materials fetched by code, not by the model (the owner, 2026-11-19, round w6 part 1):
 * "fetching from chests should not go through the model as such, it should simply scan the nearby
 * chests for the items, or if it was explicitly asked for it can also fetch the items from
 * elsewhere. It all just has to be managed well so that the bot doesn't constantly have a full
 * inventory and nothing fits in anymore, and fetching more etc. has to work well too".
 *
 * Before a build, and again whenever it stops for want of material, `ensure(bill)` takes from the
 * chests near the build and near the bot (and near any place the model named, `addPlace`) what
 * the rest of the build needs and the bot does not carry, as much as fits. Before it takes, it puts
 * away what the bot carries and the build does not need (`keep` aside: tools, buckets, food, some
 * dirt for helper columns), so the inventory has room. After the build, `storeSpoils` puts away
 * what the digs gave. Chests are read once and then counted by what was moved, and read again
 * after a while (another agent, or a refill, changes them) or when one did not hold what was
 * counted.
 *
 * For tests of building (the owner, w6: "Also, when something is being built right now, all the
 * materials for it should really be there and not be fetched extra through model calls"),
 * BUILD_SUPPLY=given: what no chest near holds is given by command after the chests, so a build
 * never lacks and the model never fetches; the chests are still used first.
 */

export type SupplyMode = "chests" | "given";

/** BUILD_SUPPLY: chests (the default: what no chest holds is said) or given (tests: what no chest holds is given by command). */
export function supplySetting(env: NodeJS.ProcessEnv = process.env): SupplyMode {
  const raw = (env.BUILD_SUPPLY ?? "").trim().toLowerCase();
  if (raw !== "" && raw !== "chests" && raw !== "given") throw new Error(`BUILD_SUPPLY is chests or given, not ${JSON.stringify(env.BUILD_SUPPLY)}`);
  return raw === "given" ? "given" : "chests";
}

/** Chests, barrels and the like the supply takes from and puts into. */
const CONTAINERS = ["chest", "trapped_chest", "barrel"];
/**
 * ct45: a chest or barrel inside a planned building's own box (or a road's or a wall's cells) is
 * that building's furniture, not a store. The castle town of 2026-12-02 (town3-s7): the inn, the
 * gardener's house and the others stand with barrels in them (2 and 5 on their bills), and the
 * supply counted each one as a chest near: of the 23 "chests" the last road's builder tried, 10
 * were barrels in finished houses, each one a walk through a door and up a stair for nothing, and
 * a build's spoils (dirt) were the next thing to go into them. A package's materials stand in
 * chests beside its site, never in a building. A store the model names (use_chests_at) inside a
 * building counts all the same: that is its owner's word.
 *
 * ct47: the word is for the place named, not for everything round it. town4-s7: a builder named
 * its district's middle, as its task did, and the church's own chest eleven blocks from there was
 * a store again (one walk to its wall for nothing). A building's container counts when it is at
 * the named place itself: the block, or within a player's reach of where one stands at it.
 */
export function isFurniture(p: Vec3Like): boolean {
  return guardedSite(p) !== null;
}
/**
 * store1 (docs/phases/store1.md; the owner's beach village, 2026-12-08): a chest that cannot be opened is no store. A
 * buried treasure lay at (153, 59, 41) under four blocks of the beach's sand, 20 blocks from the building site; from 100 s
 * on it was "a chest near" to all three builders ("no progress for 12 s at (153.6, 62, 41.6)", twenty such lines in the
 * first builder's trace alone), the walks toward it ended in the water hole beside it, and the pit one of them dug from
 * there drowned him and shut the next one in (shaft1). A chest with a full block over it (storage.ts chestKeptShut) is
 * left out of the list, a named place's too: no word opens it. `supplyKnobs.shutChests` off: the line before.
 *
 * site5c (docs/phases/site5c.md), the owner's word of 2026-12-11 ("Yes, both") after Toby's wall: the supply put away the bot's
 * own wood and its crafting table before and after a build (20 birch logs and the table), and the body's rule of some wood
 * carried always (legLogs.ts, 20f2/20f3: LEG_LOGS logs' worth, for a table, sticks, a pickaxe) sent it to the trees for two
 * minutes straight after. Kept beside the build's bill now: one crafting table, and wood up to LEG_LOGS logs' worth (logs
 * first, then planks by 4, as legLogs.ts logsWorth counts). `supplyKnobs.keepWood` off: the line before.
 *
 * spoil1 (docs/phases/spoil1.md), the owner's yes of 2026-12-15 to "for the spoils a chest is set up": Toby's settlement on pool
 * server 2 (BUILD_SUPPLY=given) dug 768 dirt, 411 sand, 225 leaf litter and 28 gravel out of four foundations, and no chest stood
 * near to take them: at the market hall the inventory had 3 free slots, the command gave cobblestone 128 and nothing more, and the
 * build stopped at 195 of 930 blocks. Its words said "No chest near held: oak_stairs 173, ...; get it", where the blocks were the
 * command's to give and only the room was missing. With fewer than STORE_SET_BELOW slots free after the chests near, the spoils
 * get a store of their own (setStore): a chest carried, else one given (BUILD_SUPPLY=given), set where the site's rules let a
 * store stand (siteRules.ts chestRefusal: beside a store that stands, off what is planned, dry, open, not in a pit), and what
 * still does not fit is said as no room (SupplyResult.noRoom). `supplyKnobs.setStore` off: the line before.
 */
export const supplyKnobs = { shutChests: true, keepWood: true, setStore: true };
/** spoil1: a store is set for the spoils only when fewer slots than this are free after the chests near (a quarter of the 36). */
export const STORE_SET_BELOW = 9;
/** spoil1: after a store that could not be set, not tried again before this. */
const STORE_AGAIN_MS = 60_000;

/** How near a named place a building's own container has to be to be the store that was named. */
const NAMED_AT = 3;

/** How far round a place the supply looks for chests. */
export const SUPPLY_RADIUS = 24;
/** A chest's contents as read are trusted this long; then it is read again. */
const READ_FOR_MS = 20_000;
/**
 * ct24: a chest that could not be reached is left alone this long. The castle town of 2026-12-01:
 * a church's builder walked to the same five chests a hundred blocks off every twenty
 * seconds, twelve seconds of "no progress" each, and placed nothing in sixteen minutes.
 */
const UNREACHED_FOR_MS = 180_000;
/**
 * ct43: this many chests in a row that could not be reached, and no chest is walked to for
 * `UNREACHED_FOR_MS`. The castle town of 2026-12-02: a builder that could not get anywhere (at
 * (426, 67, -1037), every walk "did not finish") tried 14 chests one after the other before its
 * build and again after it, 30 to 100 s each: its last building stood complete for half an hour
 * while its package stayed claimed, and the district's roads and wall waited behind it. With
 * BUILD_SUPPLY=given what the chests would have given is given; with chests the build says what it
 * lacks, as with no chest near.
 */
const UNREACHED_IN_A_ROW = 2;
/** Inventory slots left free for what a build's digs drop. */
const FREE_FOR_DROPS = 3;
/** Kept whatever the build needs: the kit, food, buckets, and up to this much dirt for helper columns. */
const KEEP_DIRT = 64;
const KEEP = /(_pickaxe|_shovel|_axe|_sword|_hoe|^shears|^bucket|_bucket|^bread|^cooked_|^baked_potato|^golden_carrot|^apple|^carrot|^potato|_stew|^torch$|^flint_and_steel)$/;

/** site5c: wood as legLogs.ts logsWorth counts it, logs and stems of every kind. */
const WOOD_LOG = (name: string): boolean => /_(log|stem|wood|hyphae)$/.test(name) && !name.startsWith("stripped_") && name !== "mushroom_stem";

/** The tools a build digs with: the hands take the fastest one carried (src/body/buildHands.ts fastestTool). */
export const DIG_TOOLS = ["shovel", "pickaxe", "axe"] as const;

/**
 * w14 (the owner, 2026-11-30, watching the village's builders dig grass and sand by hand beside a
 * chest of shovels): the digging tools a builder lacks and a chest holds, one of each kind, the
 * best of its kind in that chest. The supply took a build's blocks from the chests near and never
 * its tools: a tool was the model's to fetch, and a sub-agent that joins with nothing and takes a
 * package at once had none. "_axe" is no pickaxe: the names end differently.
 */
export function toolsToTake(carried: string[], chest: Record<string, number>): Record<string, number> {
  const take: Record<string, number> = {};
  for (const kind of DIG_TOOLS) {
    if (carried.some((name) => name.endsWith(`_${kind}`))) continue;
    const there = Object.keys(chest).filter((name) => name.endsWith(`_${kind}`) && (chest[name] ?? 0) > 0);
    if (there.length === 0) continue;
    const best = there.reduce((a, b) => (tierRank(b) > tierRank(a) ? b : a));
    take[best] = 1;
  }
  return take;
}

/**
 * ct24: whether anything of `need` still goes into the inventory: a free slot (beyond the ones kept
 * for drops), or room in a stack already carried. With none, a walk to the next chest brings nothing:
 * the bill of a large building is more than a player carries, and the chest loop went on to every
 * chest it knew of, the ones round a place named across the town among them.
 */
export function roomFor(need: Record<string, number>, carried: Record<string, number>, stackOf: (item: string) => number, freeSlots: number): boolean {
  if (freeSlots > 0) return Object.values(need).some((n) => n > 0);
  return Object.entries(need).some(([item, n]) => n > 0 && (carried[item] ?? 0) % Math.max(1, stackOf(item)) !== 0);
}

/**
 * ct24: the stacks `spoils` take in a chest: enough free slots in the chests read so far, and the
 * ones further off need no visit.
 */
export function stacksOf(spoils: Record<string, number>, stackOf: (item: string) => number): number {
  return Object.entries(spoils).reduce((sum, [item, n]) => sum + Math.ceil(n / Math.max(1, stackOf(item))), 0);
}

export interface SupplyResult {
  /** What was taken, item to count. */
  took: Record<string, number>;
  /** What was put away to make room or after the build. */
  stored: Record<string, number>;
  /** What the build needs and no chest near had. */
  lacking: Record<string, number>;
  /** What a chest had but did not fit in the inventory now (taken later, once there is room). */
  later: Record<string, number>;
  /** What no chest near held and was given by command (BUILD_SUPPLY=given). */
  given: Record<string, number>;
  /** spoil1: what the command would have given (BUILD_SUPPLY=given) and the inventory had no room for. */
  noRoom: Record<string, number>;
  chests: number;
}

interface KnownChest extends ChestInfo {
  read: number;
}

export interface SupplyOptions {
  log?: (event: Record<string, unknown>) => void;
  radius?: number;
  /** BUILD_SUPPLY=given: gives the bot this many of the item by command; what no chest near holds then comes this way. */
  give?: (item: string, n: number) => Promise<void>;
  /**
   * With `give`: what a builder carries besides the bill, given where the bot has none of its kind
   * (w6: a sub-agent joins with nothing, and a build as a player wants a pickaxe, a shovel, an axe
   * and dirt for helper columns). An item ending in _pickaxe, _shovel or _axe counts any of that tool.
   */
  kit?: Record<string, number>;
}

export class Supply {
  private readonly chests = new Map<string, KnownChest>();
  /** ct24: chests that could not be reached, and when. */
  private readonly unreached = new Map<string, number>();
  /** ct43: chests in a row that could not be reached, and until when none is walked to. */
  private missedInARow = 0;
  private noWalksUntil = 0;
  private readonly places: Vec3Like[] = [];
  /** store1: the chests left out for the block over them, said once each. */
  private readonly shutSaid = new Set<string>();

  constructor(
    private readonly bot: Bot,
    private readonly options: SupplyOptions = {}
  ) {}

  /** Chests round this place count too (the model named it: "take the blocks from the store at ..."). */
  addPlace(p: Vec3Like): void {
    if (!this.places.some((q) => q.x === p.x && q.y === p.y && q.z === p.z)) this.places.push({ ...p });
  }

  get placesNamed(): readonly Vec3Like[] {
    return this.places;
  }

  private log(type: string, data: Record<string, unknown>): void {
    this.options.log?.({ type, ...data });
  }

  /** The chests round the bot, the build and the places named, nearest to the bot first; known ones as counted. */
  private found(near: Vec3Like[]): Vec3[] {
    const radius = this.options.radius ?? SUPPLY_RADIUS;
    const ids = CONTAINERS.map((n) => this.bot.registry.blocksByName[n]?.id).filter((id): id is number => id !== undefined);
    const out = new Map<string, Vec3>();
    const look = (c: Vec3Like, named: boolean): void => {
      const point = new Vec3(c.x, c.y, c.z);
      for (const p of this.bot.findBlocks({ matching: ids, point, maxDistance: radius, count: 64 })) {
        // ct45: a building's own barrels and chests are no store, unless the model named the place (ct47: that very place).
        if (isFurniture(p) && !(named && p.distanceTo(point) <= NAMED_AT)) continue;
        // store1: a chest under a full block does not open: no walk to it, and none dug toward it.
        const shut = supplyKnobs.shutChests ? chestKeptShut((c) => this.bot.blockAt(c), p) : null;
        if (shut) {
          const k = `${p.x},${p.y},${p.z}`;
          if (!this.shutSaid.has(k)) {
            this.shutSaid.add(k);
            this.log("supply_shut", { chest: k, by: shut.name, at: `${shut.position.x},${shut.position.y},${shut.position.z}` });
          }
          continue;
        }
        out.set(`${p.x},${p.y},${p.z}`, p);
      }
    };
    for (const c of [this.bot.entity.position, ...near]) look(c, false);
    for (const c of this.places) look(c, true);
    const me = this.bot.entity.position;
    return [...out.values()].sort((a, b) => a.distanceTo(me) - b.distanceTo(me));
  }

  private async read(ctx: ActionContext, p: Vec3): Promise<KnownChest | null> {
    const k = `${p.x},${p.y},${p.z}`;
    const known = this.chests.get(k);
    if (known && Date.now() - known.read < READ_FOR_MS) return known;
    const failed = this.unreached.get(k);
    if (failed !== undefined && Date.now() - failed < UNREACHED_FOR_MS) return null;
    if (Date.now() < this.noWalksUntil) return null;
    try {
      const info = await chestContents(ctx, p);
      const chest = { ...info, read: Date.now() };
      this.chests.set(k, chest);
      this.unreached.delete(k);
      this.missedInARow = 0;
      return chest;
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
      this.unreached.set(k, Date.now());
      this.log("supply_unread", { chest: k, why: error instanceof Error ? error.message : String(error) });
      if (++this.missedInARow >= UNREACHED_IN_A_ROW) {
        this.missedInARow = 0;
        this.noWalksUntil = Date.now() + UNREACHED_FOR_MS;
        this.log("supply_no_walks", { chests: UNREACHED_IN_A_ROW, forSeconds: UNREACHED_FOR_MS / 1000 });
      }
      return null;
    }
  }

  private count(item: string): number {
    return this.bot.inventory.items().reduce((n, i) => n + (i.name === item ? i.count : 0), 0);
  }

  private carried(items: string[]): Record<string, number> {
    return Object.fromEntries(items.map((item) => [item, this.count(item)]));
  }

  private stackOf(item: string): number {
    return this.bot.registry.itemsByName[item]?.stackSize ?? 64;
  }

  /** Slots `n` of `item` take on top of what the bot carries of it already. */
  private slotsFor(item: string, n: number): number {
    const stack = this.stackOf(item);
    const have = this.count(item);
    const room = have > 0 ? (stack - (have % stack)) % stack : 0;
    return Math.ceil(Math.max(0, n - room) / stack);
  }

  private freeSlots(): number {
    return this.bot.inventory.emptySlotCount();
  }

  /**
   * What the bot carries and neither the build (`bill`) nor its own kit needs: what may be put away. `only` (site5c, a
   * take-down: what it dug) caps each item, and an item it does not name stays.
   */
  spoils(bill: Record<string, number>, only?: Record<string, number>): Record<string, number> {
    const out: Record<string, number> = {};
    for (const i of this.bot.inventory.items()) {
      if (KEEP.test(i.name)) continue;
      out[i.name] = (out[i.name] ?? 0) + i.count;
    }
    for (const [item, n] of Object.entries(out)) {
      const kept = (bill[item] ?? 0) + (item === "dirt" ? KEEP_DIRT : 0) + (item === "crafting_table" && supplyKnobs.keepWood ? 1 : 0);
      if (n <= kept) delete out[item];
      else out[item] = n - kept;
    }
    if (supplyKnobs.keepWood) {
      // Wood beyond the bill, kept up to LEG_LOGS logs' worth: the logs first (the largest stack first), then planks by 4.
      let worth = LEG_LOGS;
      for (const [item, n] of Object.entries(out).filter(([name]) => WOOD_LOG(name)).sort((a, b) => b[1] - a[1])) {
        const keep = Math.min(n, worth);
        worth -= keep;
        if (n - keep > 0) out[item] = n - keep;
        else delete out[item];
      }
      for (const [item, n] of Object.entries(out).filter(([name]) => /_planks$/.test(name)).sort((a, b) => b[1] - a[1])) {
        const keep = Math.min(n, worth * 4);
        worth -= Math.ceil(keep / 4);
        if (n - keep > 0) out[item] = n - keep;
        else delete out[item];
      }
    }
    if (only) {
      for (const [item, n] of Object.entries(out)) {
        const cap = Math.max(0, only[item] ?? 0);
        if (cap === 0) delete out[item];
        else out[item] = Math.min(n, cap);
      }
    }
    return out;
  }

  /** Puts away what the build does not need, into chests near: the one that holds that item first, else one with room. */
  async storeSpoils(ctx: ActionContext, bill: Record<string, number>, near: Vec3Like[], onlyIfFree = Infinity, only?: Record<string, number>): Promise<Record<string, number>> {
    const stored: Record<string, number> = {};
    if (this.freeSlots() >= onlyIfFree) return stored;
    const spoils = this.spoils(bill, only);
    if (Object.keys(spoils).length === 0) return stored;
    const chests: KnownChest[] = [];
    // ct24: the nearest chests until they have the room; before, every chest known was walked to and read first.
    const wanted = stacksOf(spoils, (item) => this.stackOf(item));
    let room = 0;
    for (const p of this.found(near)) {
      if (room >= wanted) break;
      const c = await this.read(ctx, p);
      if (!c) continue;
      chests.push(c);
      room += c.freeSlots;
    }
    const left = await this.putInto(ctx, spoils, chests, stored);
    // spoil1: the spoils that found no room near, with the inventory short of room: a store of their own, and the rest into it.
    if (supplyKnobs.setStore && Object.keys(left).length > 0 && this.freeSlots() < STORE_SET_BELOW) {
      const store = await this.setStore(ctx, near);
      if (store) await this.putInto(ctx, left, [store], stored);
    }
    if (Object.keys(stored).length > 0) this.log("supply_stored", { stored, free: this.freeSlots() });
    return stored;
  }

  /** The spoils into `chests` (the one that holds an item first, else the one with most room); what did not go in. */
  private async putInto(ctx: ActionContext, spoils: Record<string, number>, chests: KnownChest[], stored: Record<string, number>): Promise<Record<string, number>> {
    const rest: Record<string, number> = {};
    for (const [item, n] of Object.entries(spoils)) {
      const order = [...chests].sort((a, b) => Number((b.items[item] ?? 0) > 0) - Number((a.items[item] ?? 0) > 0) || b.freeSlots - a.freeSlots);
      let left = n;
      for (const chest of order) {
        if (left <= 0) break;
        if (chest.freeSlots <= 0 && !(chest.items[item] ?? 0)) continue;
        try {
          const r = await deposit(ctx, { [item]: left }, { position: chest.position });
          const put = r.deposited[item] ?? 0;
          left -= put;
          stored[item] = (stored[item] ?? 0) + put;
          Object.assign(chest, r.chest, { read: Date.now() });
        } catch (error) {
          if (error instanceof ActionError && error.code === "aborted") throw error;
          const put = (error instanceof ActionError ? (error.data as { deposited?: Record<string, number> } | undefined)?.deposited?.[item] : 0) ?? 0;
          left -= put;
          if (put) stored[item] = (stored[item] ?? 0) + put;
          chest.freeSlots = 0;
        }
      }
      if (left > 0) rest[item] = left;
    }
    return rest;
  }

  /** spoil1: no store tried again before this (after one that could not be set). */
  private storeAgainAt = 0;

  /**
   * spoil1: a store for the spoils where the site's rules let one stand (siteRules.ts chestRefusal): beside a store that stands
   * near first, else beside the bot, else beside the nearest ground no site holds (keepClear.ts nearestClear). The chest is one
   * carried, else one given by command (BUILD_SUPPLY=given); with neither, none. The store read, or null.
   */
  private async setStore(ctx: ActionContext, near: Vec3Like[]): Promise<KnownChest | null> {
    if (Date.now() < this.storeAgainAt || !this.bot.entity) return null;
    const none = (why: string): null => {
      this.storeAgainAt = Date.now() + STORE_AGAIN_MS;
      this.log("supply_store_none", { why, free: this.freeSlots() });
      return null;
    };
    let given = false;
    if (this.count("chest") === 0) {
      if (!this.options.give) return none("no chest carried");
      await this.options.give("chest", 1);
      await waitFor(ctx, () => this.count("chest") > 0, 3000, 25);
      if (this.count("chest") === 0) return none("the chest given did not come");
      given = true;
    }
    const api = createApi(ctx);
    const look = (p: Vec3Like): { name: string; boundingBox: string } | null => this.bot.blockAt(new Vec3(p.x, p.y, p.z)) as { name: string; boundingBox: string } | null;
    const stores = this.found(near).filter((p) => Math.hypot(p.x - this.bot.entity.position.x, p.z - this.bot.entity.position.z) <= STORE_REACH + 8);
    const free = (p: Vec3Like): boolean => keptClearAt(p.x, p.z) === null && guardedAt(p) === null;
    const tried: string[] = [];
    const tryAround = async (feet: Vec3Like): Promise<KnownChest | null> => {
      const ask = { look: (c: Vec3) => look(c), planned: keptClearAt, stores: stores.filter((p) => Math.hypot(p.x - feet.x, p.z - feet.z) <= STORE_REACH) };
      for (const spot of chestSpots(feet, look, null, keptClearAt).filter(free).slice(0, 8)) {
        const why = chestRefusal(spot, "chest", ask);
        if (why) {
          tried.push(why);
          continue;
        }
        try {
          const placed = await api.place("chest", spot);
          const p = placed.placed.position;
          this.log("supply_store_set", { at: `${p.x},${p.y},${p.z}`, chest: given ? "given" : "carried" });
          return await this.read(ctx, new Vec3(p.x, p.y, p.z));
        } catch (error) {
          if (error instanceof ActionError && error.code === "aborted") throw error;
          tried.push(error instanceof Error ? error.message : String(error));
        }
      }
      return null;
    };
    const walkTo = async (p: Vec3Like | { x: number; z: number }): Promise<boolean> => {
      try {
        await api.goTo(p, { range: 1, timeoutMs: 20_000 });
        return true;
      } catch (error) {
        if (error instanceof ActionError && error.code === "aborted") throw error;
        return false;
      }
    };
    // Beside a store that stands near (one store a site), then where the bot stands, then off the site.
    for (const s of stores.slice(0, 2)) {
      const spot = chestSpots(s, look, null, keptClearAt).filter(free)[0];
      if (spot && (await walkTo(spot))) {
        const store = await tryAround(s);
        if (store) return store;
      }
    }
    const here = await tryAround(this.bot.entity.position);
    if (here) return here;
    const off = nearestClear(this.bot.entity.position);
    if (off && (await walkTo(off))) {
      const there = await tryAround(this.bot.entity.position);
      if (there) return there;
    }
    return none(`no spot for a store: ${tried.slice(0, 3).join("; ") || "no open spot on solid ground"}`);
  }

  /**
   * Takes what `bill` needs beyond what the bot carries, from the chests near `near` (the build's
   * corners), nearest first, as much as fits with a few slots left for drops; puts spoils away first
   * where the room is short. What fits later is said as `later`, what no chest holds as `lacking`.
   */
  async ensure(ctx: ActionContext, bill: Record<string, number>, near: Vec3Like[]): Promise<SupplyResult> {
    const result: SupplyResult = { took: {}, stored: {}, lacking: {}, later: {}, given: {}, noRoom: {}, chests: 0 };
    const need: Record<string, number> = {};
    for (const [item, n] of Object.entries(bill)) {
      const short = n - this.count(item);
      if (short > 0) need[item] = short;
    }
    if (this.options.give && this.options.kit) await this.giveKit(ctx, result);
    else if (!this.options.give) await this.takeTools(ctx, near, result);
    if (Object.keys(need).length === 0) return result;
    const positions = this.found(near);
    result.chests = positions.length;
    if (positions.length === 0 && !this.options.give) {
      Object.assign(result.lacking, need);
      this.log("supply", { ...result, why: "no chest near" });
      return result;
    }
    // Room first: what the build needs in slots, against what is free.
    const slotsNeeded = Object.entries(need).reduce((s, [item, n]) => s + this.slotsFor(item, n), 0);
    if (this.freeSlots() - FREE_FOR_DROPS < slotsNeeded) Object.assign(result.stored, await this.storeSpoils(ctx, bill, near));
    // ct24, BUILD_SUPPLY=given: only the chests round the bot and the build are walked to. One round a
    // place named further off is not: what it holds is given, and the walk across a town is saved.
    const radius = this.options.radius ?? SUPPLY_RADIUS;
    const anchors = [this.bot.entity.position, ...near].map((a) => new Vec3(a.x, a.y, a.z));
    for (const p of positions) {
      if (Object.keys(need).length === 0) break;
      if (this.options.give && !anchors.some((a) => a.distanceTo(p) <= radius + 1)) continue;
      // ct24: nothing more fits: the rest is taken when the build has used what is carried.
      if (!roomFor(need, this.carried(Object.keys(need)), (item) => this.stackOf(item), this.freeSlots() - FREE_FOR_DROPS)) break;
      const chest = await this.read(ctx, p);
      if (!chest) continue;
      const take: Record<string, number> = {};
      let free = this.freeSlots() - FREE_FOR_DROPS;
      for (const [item, n] of Object.entries(need)) {
        const there = chest.items[item] ?? 0;
        if (there <= 0) continue;
        let amount = Math.min(n, there);
        // As many as fit: whole stacks into free slots, and the rest of a stack already carried.
        while (amount > 0 && this.slotsFor(item, amount) > free) amount -= Math.min(amount, this.stackOf(item));
        if (amount <= 0) continue;
        take[item] = amount;
        free -= this.slotsFor(item, amount);
      }
      if (Object.keys(take).length === 0) continue;
      try {
        const r = await withdraw(ctx, take, { position: chest.position });
        Object.assign(chest, r.chest, { read: Date.now() });
        for (const [item, n] of Object.entries(r.withdrew)) {
          result.took[item] = (result.took[item] ?? 0) + n;
          need[item] = (need[item] ?? 0) - n;
          if (need[item]! <= 0) delete need[item];
        }
      } catch (error) {
        if (error instanceof ActionError && error.code === "aborted") throw error;
        // The chest did not hold what was counted (someone took from it): read again next time.
        this.chests.delete(`${p.x},${p.y},${p.z}`);
        const got = (error instanceof ActionError ? (error.data as { withdrew?: Record<string, number> } | undefined)?.withdrew : undefined) ?? {};
        for (const [item, n] of Object.entries(got)) {
          result.took[item] = (result.took[item] ?? 0) + n;
          need[item] = (need[item] ?? 0) - n;
          if (need[item]! <= 0) delete need[item];
        }
        this.log("supply_withdraw_failed", { chest: `${p.x},${p.y},${p.z}`, why: error instanceof Error ? error.message : String(error) });
      }
    }
    // BUILD_SUPPLY=given: the rest by command, as much as fits.
    if (this.options.give) await this.giveRest(ctx, need, result);
    // What is still needed: in a chest but no room now, or in no chest at all.
    for (const [item, n] of Object.entries(need)) {
      // spoil1: what the command gives (BUILD_SUPPLY=given) and did not fit is the room's, not a chest's: said so.
      if (this.options.give && supplyKnobs.setStore && this.slotsFor(item, n) > Math.max(0, this.freeSlots() - FREE_FOR_DROPS)) {
        result.noRoom[item] = n;
        continue;
      }
      const anywhere = [...this.chests.values()].reduce((s, c) => s + (c.items[item] ?? 0), 0);
      if (anywhere > 0) result.later[item] = Math.min(n, anywhere);
      if (n - anywhere > 0) result.lacking[item] = n - anywhere;
    }
    this.log("supply", { took: result.took, stored: result.stored, later: result.later, lacking: result.lacking, ...(this.options.give ? { given: result.given } : {}), ...(Object.keys(result.noRoom).length > 0 ? { noRoom: result.noRoom } : {}), chests: result.chests, free: this.freeSlots() });
    return result;
  }

  /** w14: a shovel, a pickaxe and an axe from the chests near where the bot carries none (toolsToTake); none found is no lack. */
  private async takeTools(ctx: ActionContext, near: Vec3Like[], result: SupplyResult): Promise<void> {
    const carried = (): string[] => this.bot.inventory.items().map((i) => i.name);
    const lacks = (): boolean => DIG_TOOLS.some((kind) => !carried().some((name) => name.endsWith(`_${kind}`)));
    if (!lacks()) return;
    for (const p of this.found(near)) {
      if (!lacks() || this.freeSlots() <= FREE_FOR_DROPS) break;
      const chest = await this.read(ctx, p);
      if (!chest) continue;
      const take = toolsToTake(carried(), chest.items);
      if (Object.keys(take).length === 0) continue;
      try {
        const r = await withdraw(ctx, take, { position: chest.position });
        Object.assign(chest, r.chest, { read: Date.now() });
        for (const [item, n] of Object.entries(r.withdrew)) result.took[item] = (result.took[item] ?? 0) + n;
        this.log("supply_tools", { chest: `${p.x},${p.y},${p.z}`, took: r.withdrew });
      } catch (error) {
        if (error instanceof ActionError && error.code === "aborted") throw error;
        this.chests.delete(`${p.x},${p.y},${p.z}`);
        this.log("supply_withdraw_failed", { chest: `${p.x},${p.y},${p.z}`, why: error instanceof Error ? error.message : String(error) });
      }
    }
  }

  /** The builder's kit where the bot has none of a kind (BUILD_SUPPLY=given). */
  private async giveKit(ctx: ActionContext, result: SupplyResult): Promise<void> {
    for (const [item, n] of Object.entries(this.options.kit ?? {})) {
      const tool = /_(pickaxe|shovel|axe)$/.exec(item)?.[1];
      const have = tool ? this.bot.inventory.items().filter((i) => i.name.endsWith(`_${tool}`)).length : this.count(item);
      const lack = tool ? (have > 0 ? 0 : n) : Math.max(0, n - have);
      if (lack <= 0 || this.freeSlots() <= FREE_FOR_DROPS) continue;
      const before = this.count(item);
      await this.options.give!(item, lack);
      await waitFor(ctx, () => this.count(item) >= before + lack, 3000, 25);
      const got = Math.max(0, this.count(item) - before);
      if (got > 0) result.given[item] = (result.given[item] ?? 0) + got;
    }
  }

  /** What `need` still holds, given by command as far as it fits with the slots for drops left; `need` and `result.given` follow. */
  private async giveRest(ctx: ActionContext, need: Record<string, number>, result: SupplyResult): Promise<void> {
    const give = this.options.give!;
    for (const [item, n] of Object.entries(need)) {
      const free = this.freeSlots() - FREE_FOR_DROPS;
      let amount = n;
      while (amount > 0 && this.slotsFor(item, amount) > free) amount -= Math.min(amount, this.stackOf(item));
      if (amount <= 0) continue;
      const before = this.count(item);
      await give(item, amount);
      await waitFor(ctx, () => this.count(item) >= before + amount, 3000, 25);
      const got = Math.max(0, this.count(item) - before);
      if (got <= 0) continue;
      result.given[item] = (result.given[item] ?? 0) + got;
      need[item] = n - got;
      if (need[item]! <= 0) delete need[item];
    }
  }
}

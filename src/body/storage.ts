import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Window } from "prismarine-windows";
import { Vec3 } from "vec3";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { guarded, throwIfAborted, type ActionContext } from "./context";
import { isEndRun } from "./bowLock";
import { depositBowRefused } from "./bowKit";
import { dungeonChestNow } from "./dungeonChest";
import { ActionError } from "./errors";
import { gained, inventoryCount } from "./items";
import { requireItem } from "./knowledge";
import { quietOpening, type QuietOpening } from "./chestShield";
import { goWithinReach, requirePos } from "./nav";
import { END_RUN_DEPOSIT_WHY, depositFoodRefused } from "./roomFood";
import { quietChests } from "./taskMode";

const CONTAINERS = ["chest", "trapped_chest", "barrel"];
/** How far the bot looks for a chest when no position is given. */
const CHEST_SEARCH = 16;

/** What the lid's rule reads of a block. */
export interface LidBlock {
  name: string;
  boundingBox?: string;
  transparent?: boolean;
  shapes?: number[][];
  getProperties?: () => Record<string, unknown>;
}

/** Full cubes that keep no chest shut (the game's own exceptions to "a solid block"; glass, leaves and ice read as transparent already). */
const NO_LID = /^(glowstone|sea_lantern|redstone_block|beacon|observer)$|glass$|_leaves$/;
/** Where a double chest's other half is: the step from a chest of type "left" facing this way ("right": the other way). */
const LEFT_HALF_STEP: Record<string, [number, number]> = { north: [1, 0], east: [0, 1], south: [-1, 0], west: [0, -1] };

/** A block that surely keeps a chest under it shut: a full cube that is solid to the game (pure). */
function shutsALid(b: LidBlock | null): boolean {
  if (!b || b.boundingBox !== "block" || b.transparent === true || NO_LID.test(b.name)) return false;
  // A chest on a chest, a slab, a stair, a path: no full cube. Where the shapes are not known, not said to shut it.
  const shape = b.shapes;
  return !!shape && shape.length === 1 && shape[0].every((v, i) => v === (i < 3 ? 0 : 1));
}

/** The cells whose lids open with the container at `at`: its own, and a double chest's other half. Pure. */
export function lidCells(blockAt: (p: Vec3) => LidBlock | null, at: Vec3): Vec3[] {
  const chest = blockAt(at);
  const cells = [at];
  if (!chest || !/^(trapped_)?chest$/.test(chest.name)) return cells;
  let props: Record<string, unknown> = {};
  try {
    props = chest.getProperties?.() ?? {};
  } catch {
    // a block with no state: a single chest
  }
  const step = LEFT_HALF_STEP[String(props.facing)];
  if (step && (props.type === "left" || props.type === "right")) {
    const sign = props.type === "left" ? 1 : -1;
    const other = at.offset(step[0] * sign, 0, step[1] * sign);
    if (blockAt(other)?.name === chest.name) cells.push(other);
  }
  return cells;
}

/**
 * store1 (docs/phases/store1.md): a chest or trapped chest with a full, solid block over it (or over its other half) does
 * not open, for a player as for the bot; a barrel always does. The block that keeps the chest at `p` shut, or null: for a
 * caller that would walk to a chest for nothing (the build's supply: the buried treasure under the beach village's sand
 * was a "chest near" to three builders, and two of them ended in the pit dug toward it). Pure. Only what surely shuts
 * it: an open that fails for another reason says so after the try (withChest).
 */
export function chestKeptShut(blockAt: (p: Vec3) => LidBlock | null, p: Vec3Like): { name: string; position: Vec3 } | null {
  const at = new Vec3(p.x, p.y, p.z);
  const chest = blockAt(at);
  if (!chest || !/^(trapped_)?chest$/.test(chest.name)) return null;
  for (const c of lidCells(blockAt, at)) {
    const over = blockAt(c.offset(0, 1, 0));
    if (shutsALid(over)) return { name: (over as LidBlock).name, position: c.offset(0, 1, 0) };
  }
  return null;
}

export interface ChestInfo {
  position: Vec3Like;
  block: string;
  /** Item name -> count of what the chest holds. */
  items: Record<string, number>;
  freeSlots: number;
  /** mode11 (the deep dark's mode, a sculk sensor in the lid's hearing): what was done for a quiet opening. */
  quiet?: QuietOpening;
}

/** Items to move: name -> count, or "all" for every one of that item. */
export type ItemAmounts = Record<string, number | "all">;

export interface ChestOptions {
  /** The chest to use. Default: the nearest chest or barrel within 16 blocks. */
  position?: Vec3Like;
}

export interface DepositResult {
  deposited: Record<string, number>;
  chest: ChestInfo;
}

export interface WithdrawResult {
  withdrew: Record<string, number>;
  chest: ChestInfo;
}

type ContainerWindow = Window & {
  deposit(itemType: number, metadata: number | null, count: number | null): Promise<void>;
  withdraw(itemType: number, metadata: number | null, count: number | null): Promise<void>;
  close(): void;
};

const fmt = (p: Vec3Like): string => `(${p.x}, ${p.y}, ${p.z})`;

function findContainer(bot: Bot, position: Vec3Like | undefined): Block {
  if (position !== undefined) {
    const pos = requirePos(position, "chest position").floored();
    const block = bot.blockAt(pos);
    if (!block) throw new ActionError("not_found", `the block at ${fmt(pos)} is not loaded; go closer first`);
    if (!CONTAINERS.includes(block.name)) {
      throw new ActionError("not_found", `no chest at ${fmt(pos)}: it is ${block.name}`);
    }
    return block;
  }
  const ids = CONTAINERS.map((name) => bot.registry.blocksByName[name]?.id).filter((id): id is number => id !== undefined);
  const block = bot.findBlock({ matching: ids, maxDistance: CHEST_SEARCH });
  if (!block) {
    throw new ActionError("not_found", `no chest within ${CHEST_SEARCH} blocks; craft one from 8 planks and place it, or pass its position`);
  }
  return block;
}

function chestInfo(window: Window, block: Block): ChestInfo {
  const items: Record<string, number> = {};
  for (const item of window.containerItems()) items[item.name] = (items[item.name] ?? 0) + item.count;
  let freeSlots = 0;
  for (let slot = 0; slot < window.inventoryStart; slot++) if (!window.slots[slot]) freeSlots += 1;
  return { position: { x: block.position.x, y: block.position.y, z: block.position.z }, block: block.name, items, freeSlots };
}

function parseAmounts(bot: Bot, items: unknown, what: string): Array<{ id: number; name: string; amount: number | "all" }> {
  if (!items || typeof items !== "object" || Array.isArray(items) || Object.keys(items).length === 0) {
    throw new ActionError("invalid_argument", `${what} needs items like { cobblestone: 32, dirt: "all" }, got ${JSON.stringify(items)}`);
  }
  return Object.entries(items as Record<string, unknown>).map(([name, amount]) => {
    const item = requireItem(bot.registry, name);
    if (amount !== "all" && !(typeof amount === "number" && Number.isInteger(amount) && amount > 0)) {
      throw new ActionError("invalid_argument", `${what}: the amount of ${item.name} must be a positive integer or "all", got ${JSON.stringify(amount)}`);
    }
    return { id: item.id, name: item.name, amount: amount as number | "all" };
  });
}

/**
 * Walks to the chest, opens it, runs `use`, and closes it again. Window clicks are not
 * acknowledged: the client shows their result at once and the server applies them a tick or
 * two later, so the window stays open for a few ticks before it is closed.
 */
async function withChest<T>(ctx: ActionContext, position: Vec3Like | undefined, use: (window: ContainerWindow, block: Block) => Promise<T>): Promise<T> {
  const { bot } = ctx;
  const found = findContainer(bot, position);
  // 10d (z10d-s3, the owner's word): out of full gear, a chest in a spawner room with hostiles there is not gone for.
  const dungeon = dungeonChestNow(bot, found.position);
  if (dungeon) {
    const f = dungeon.facts;
    throw new ActionError("missing_kit", dungeon.why, { chest: f.chest, spawner: f.spawner, mossy: f.mossy, mobs: f.mobs.map((m) => m.name), gearPoints: f.gear.points, fullGear: f.gear.full });
  }
  // mode11 (chestShield.ts): in the deep dark's mode a chest a sculk sensor would hear is gone to crouched, shielded with
  // wool and opened from the crouch, or not opened. Null: nothing of that here, the walk and the opening as ever.
  const quiet = quietChests(bot) ? await quietOpening(ctx, found.position, found.name, lidCells((p) => bot.blockAt(p) as LidBlock | null, found.position)) : null;
  if (!quiet) await goWithinReach(ctx, found.position, `reach the ${found.name} at ${fmt(found.position)}`);
  const block = bot.blockAt(found.position) ?? found;
  return ctx.hand.run(async () => {
    throwIfAborted(ctx);
    let window: ContainerWindow;
    // 8g (z2e-s8 at 48.50, "opening the chest did not finish within 8 s", and the server test's chest cut by a reflex): an
    // open given up on (a cut, the 8 s) before the server answered leaves the window it opens after open, the client's
    // inventory read through it from then on: closed at once when it comes.
    let gaveUp = false;
    const opening = bot.openContainer(block);
    opening.then(
      (w) => {
        if (gaveUp) (w as unknown as { close(): void }).close();
      },
      () => undefined
    );
    try {
      window = (await guarded(ctx, opening, { timeoutMs: 8000, what: `opening the ${block.name}`, cancel: () => (gaveUp = true) })) as unknown as ContainerWindow;
    } catch (error) {
      gaveUp = true;
      // A chest with a full block over it does not open (vanilla): z2e-s8's had the bot's own wall block on it.
      const over = bot.blockAt(block.position.offset(0, 1, 0));
      if (error instanceof ActionError && error.code === "timeout" && /chest$/.test(block.name) && over?.boundingBox === "block") {
        throw new ActionError("failed", `the ${block.name} at ${fmt(block.position)} does not open: the ${over.name} over it keeps it shut (dig it first: mc.mine({x: ${over.position.x}, y: ${over.position.y}, z: ${over.position.z}}))`, { over: over.name });
      }
      if (error instanceof ActionError) throw error;
      throw new ActionError("failed", `could not open the ${block.name} at ${fmt(block.position)}: ${error instanceof Error ? error.message : String(error)}`);
    }
    try {
      const result = await use(window, block);
      if (quiet && result && typeof result === "object") Object.assign(result, { quiet });
      const seen = chestInfo(window, block);
      ctx.report?.({ type: "container", block: seen.block, position: seen.position, dimension: normalizeDimension(bot.game?.dimension), items: seen.items });
      return result;
    } finally {
      await bot.waitForTicks(4).catch(() => undefined);
      window.close();
      await bot.waitForTicks(2).catch(() => undefined);
    }
  });
}

/** What a chest holds. Walks to it and opens it; nothing is moved. */
export async function chestContents(ctx: ActionContext, position?: Vec3Like): Promise<ChestInfo> {
  return withChest(ctx, position, async (window, block) => chestInfo(window, block));
}

/**
 * Puts items from the inventory into a chest. Fails before moving anything when an item is not carried. 25f2 (roomFood.ts
 * roomFoodKnobs.deposit, the owner's word): in the End run food is refused before anything is moved (invalid_argument, the
 * reason and the food named). endbow2 (bowKit.ts depositBowRefused, the owner's word): in the End run the last bow carried is
 * refused the same way; a second bow may go.
 */
export async function deposit(ctx: ActionContext, items: unknown, options: ChestOptions = {}): Promise<DepositResult> {
  const { bot } = ctx;
  const wanted = parseAmounts(bot, items, "deposit");
  const food = depositFoodRefused(wanted.map((w) => w.name), isEndRun(bot), (name) => !!(bot.registry.foodsByName as Record<string, unknown> | undefined)?.[name]);
  if (food.length) throw new ActionError("invalid_argument", `cannot deposit ${food.join(", ")}: ${END_RUN_DEPOSIT_WHY}; nothing was moved`, { items: food });
  const carried = countInventory(bot.inventory.slots);
  const bowAsked = wanted.find((w) => w.name === "bow");
  const bow = bowAsked ? depositBowRefused(bowAsked.amount, carried.bow ?? 0, isEndRun(bot)) : null;
  if (bow) throw new ActionError("invalid_argument", `cannot deposit the last bow: ${bow.why}; nothing was moved`, { items: ["bow"], may: bow.may });
  for (const w of wanted) {
    const have = carried[w.name] ?? 0;
    if (have === 0 || (w.amount !== "all" && have < w.amount)) {
      throw new ActionError("missing_item", `cannot deposit ${w.amount} ${w.name}: carrying ${have}`, { item: w.name });
    }
  }
  const before = countInventory(bot.inventory.slots);
  let full: string | null = null;
  const chest = await withChest(ctx, options.position, async (window, block) => {
    for (const w of wanted) {
      const count = w.amount === "all" ? inventoryCount(bot, w.name) : w.amount;
      try {
        await window.deposit(w.id, null, count);
      } catch (error) {
        full = error instanceof Error ? error.message : String(error);
        break;
      }
    }
    return chestInfo(window, block);
  });
  const deposited = gained(countInventory(bot.inventory.slots), before);
  if (full) {
    throw new ActionError("inventory_full", `the ${chest.block} at ${fmt(chest.position)} is full; deposited ${describe(deposited)}`, { deposited });
  }
  return { deposited, chest };
}

/** Takes items out of a chest. Fails before moving anything when the chest holds too few. */
export async function withdraw(ctx: ActionContext, items: unknown, options: ChestOptions = {}): Promise<WithdrawResult> {
  const { bot } = ctx;
  const wanted = parseAmounts(bot, items, "withdraw");
  const before = countInventory(bot.inventory.slots);
  let problem: ActionError | null = null;
  const chest = await withChest(ctx, options.position, async (window, block) => {
    const inside = chestInfo(window, block).items;
    for (const w of wanted) {
      const have = inside[w.name] ?? 0;
      if (have === 0 || (w.amount !== "all" && have < w.amount)) {
        problem = new ActionError("missing_item", `the ${block.name} has ${have} ${w.name}, wanted ${w.amount}`, { item: w.name, inChest: inside });
        return chestInfo(window, block);
      }
    }
    for (const w of wanted) {
      const count = w.amount === "all" ? inside[w.name] : w.amount;
      try {
        await window.withdraw(w.id, null, count);
      } catch (error) {
        problem = new ActionError("inventory_full", `no room for ${count} ${w.name}: ${error instanceof Error ? error.message : String(error)}`);
        break;
      }
    }
    return chestInfo(window, block);
  });
  const withdrew = gained(before, countInventory(bot.inventory.slots));
  const failure = problem as ActionError | null;
  if (failure) {
    if (Object.keys(withdrew).length > 0) throw new ActionError(failure.code, `${failure.message}; took ${describe(withdrew)}`, { ...failure.data, withdrew });
    throw failure;
  }
  return { withdrew, chest };
}

function describe(items: Record<string, number>): string {
  const entries = Object.entries(items);
  return entries.length === 0 ? "nothing" : entries.map(([name, count]) => `${count} ${name}`).join(", ");
}

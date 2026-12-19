import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { stateOf, worldOf } from "../body/buildHands";
import { throwIfAborted, waitFor, type ActionContext } from "../body/context";
import { ActionError } from "../body/errors";
import { inventoryCount } from "../body/items";
import { defaultNavTimeout, runGoal } from "../body/nav";
import type { BlockData } from "./blockData";
import { exactState, formatBlockState, isAir, isLiquid, joinedByTheGame, type BlockState } from "./blockState";
import { secondCell, type BuildHands } from "./execute";
import { placementOf } from "./materials";
import { setblockCommand } from "./stateSetter";

/**
 * The owner's second way to build (2026-11-19): blocks placed from where the bot stands, within a
 * radius, each in its exact state, without walking to it, climbing or clicking: "within a radius
 * of maybe 30-50 blocks it can just place blocks without going there, in the correct position
 * and with the right state". `BUILD_PLACE=remote` (`vanilla`, the default, is the
 * body's hands of w2, src/body/buildHands.ts).
 *
 * Every cell goes by `setblock ... strict` (no neighbour updates: the state stays as the
 * structure says, a stair's shape too, and no water runs into a cell dug next to it). A pane, bars,
 * a fence and a wall whose sides the structure leaves to the game are set once more at the build's
 * end, not strict, so that the game joins them (ct15). What a
 * build places still comes out of the bot's inventory (\`clear\`, the bill's items one for one: a
 * double slab two slabs) and a dig gives the bot what a player's dig would (\`give\`), so getting
 * the materials stays the agent's work. A cell further off than the radius: the bot walks nearer
 * first. A floating block needs no support. Only for the build's cells: the model's own programs
 * keep a survival player's abilities.
 */

export type PlaceMode = "vanilla" | "remote";

export interface PlaceSetting {
  mode: PlaceMode;
  /** How far from the bot's eyes a cell may be, 8 to 64; default 40. */
  radius: number;
}

export const DEFAULT_PLACE_RADIUS = 40;

/** BUILD_PLACE (vanilla or remote) and BUILD_PLACE_RADIUS (8 to 64, default 40). */
export function placeSetting(env: NodeJS.ProcessEnv = process.env): PlaceSetting {
  const raw = (env.BUILD_PLACE ?? "").trim().toLowerCase();
  if (raw !== "" && raw !== "vanilla" && raw !== "remote") throw new Error(`BUILD_PLACE is vanilla or remote, not ${JSON.stringify(env.BUILD_PLACE)}`);
  const r = (env.BUILD_PLACE_RADIUS ?? "").trim();
  const radius = r === "" ? DEFAULT_PLACE_RADIUS : Number(r);
  if (!Number.isInteger(radius) || radius < 8 || radius > 64) throw new Error(`BUILD_PLACE_RADIUS is a whole number from 8 to 64, not ${JSON.stringify(env.BUILD_PLACE_RADIUS)}`);
  return { mode: raw === "remote" ? "remote" : "vanilla", radius };
}

/** What a dig of the block gives (a player's drop with the kit's tools); null: nothing worth carrying. */
const DUG_GIVES: Record<string, string> = {
  stone: "cobblestone",
  deepslate: "cobbled_deepslate",
  grass_block: "dirt",
  podzol: "dirt",
  mycelium: "dirt",
  dirt_path: "dirt",
  farmland: "dirt",
  rooted_dirt: "dirt"
};
const DROPS_NOTHING = /(^|_)(glass|glass_pane|ice|leaves|ore|spawner|bush|grass|fern|seagrass|kelp|vine|flower|tulip|poppy|dandelion|orchid|allium|bluet|daisy|cornflower|lily|sapling|mushroom|coral|budding_amethyst|infested)(_|$)|^(short_grass|tall_grass|snow|fire|cobweb|bedrock|barrier|light)$/;

export function droppedBy(name: string, data: BlockData): string | null {
  if (DUG_GIVES[name]) return DUG_GIVES[name]!;
  if (DROPS_NOTHING.test(name)) return null;
  return data.isItem(name) ? name : null;
}

/** The other half of a two-cell block, in its state: a door's upper half, a bed's head, a tall flower's top. */
function secondState(target: BlockState): BlockState | null {
  const p = target.properties;
  if (p.part === "foot") return { name: target.name, properties: { ...p, part: "head" } };
  if (p.half === "lower") return { name: target.name, properties: { ...p, half: "upper" } };
  return null;
}

const PLAYER_NAME = /^[A-Za-z0-9_]{1,16}$/;

/** A player's body: its feet's middle, and a survival player's box (0.6 wide, 1.8 high). */
export interface BodyAt {
  x: number;
  y: number;
  z: number;
  width?: number;
  height?: number;
}

/**
 * Whether a body stands in a cell (ct41). A player cannot click a block into the space its own
 * body or another player's fills: the game refuses it. `setblock` does not, and the castle town of
 * 2026-12-02 lost a builder to it: Anna, placing the street smithy from afar, set an oak log in its
 * wall where she stood herself, and "Anna suffocated in a wall".
 */
export function bodyInCell(body: BodyAt, cell: Vec3Like): boolean {
  const half = (body.width ?? 0.6) / 2;
  const height = body.height ?? 1.8;
  const apart = (low: number, high: number, at: number): boolean => high <= at || low >= at + 1;
  return !(apart(body.x - half, body.x + half, cell.x) || apart(body.y, body.y + height, cell.y) || apart(body.z - half, body.z + half, cell.z));
}

/** Knobs for the server tests: the old line against the fix on the same server. */
export const remoteKnobs = {
  /** ct41: no block set where a player stands. Off: the line of before, a block into a body. */
  keepBodiesClear: true
};

export interface RemoteHandsOptions {
  data: BlockData;
  /** Server commands on the bot's own server (src/build/stateSetter.ts commandChannelFor). */
  send: (command: string) => Promise<string>;
  radius?: number;
  log?: (event: Record<string, unknown>) => void;
  /** Resolves once no reflex is steering the bot and no program of the model runs (as for the body's hands). */
  settled?: () => Promise<void>;
  /**
   * Puts away what the build does not need (the supply's storeSpoils), called when a dig's item
   * leaves fewer than 3 free slots: a long dig (an undo, a terrain cut) fills the inventory, and a
   * `give` into a full one drops the item on the ground.
   */
  stash?: () => Promise<void>;
}

export interface RemoteBuildHands extends BuildHands {
  /** The executor places a block nothing holds without supports. */
  readonly anywhere: true;
  release(): void;
}

export function remoteHands(initial: ActionContext, options: RemoteHandsOptions): RemoteBuildHands {
  const { bot } = initial;
  const ctx = initial;
  const radius = options.radius ?? DEFAULT_PLACE_RADIUS;
  if (!PLAYER_NAME.test(bot.username)) throw new Error(`not a player name for a command: ${JSON.stringify(bot.username)}`);
  const log = (type: string, data: Record<string, unknown> = {}): void => options.log?.({ type, ...data });
  const at = (p: Vec3Like) => bot.blockAt(new Vec3(p.x, p.y, p.z));
  const xyz = (p: Vec3Like): string => `${p.x},${p.y},${p.z}`;
  const dimension = (): string => String(bot.game?.dimension ?? "overworld");
  const eyes = (): Vec3 => bot.entity.position.offset(0, 1.62, 0);
  const placed = new Map<string, { pos: Vec3Like; target: BlockState }>();

  const gate = async (): Promise<void> => {
    if (options.settled) await options.settled();
    throwIfAborted(ctx);
  };

  /** Within the radius, else nearer: a walk to a spot some blocks inside it. */
  const near = async (p: Vec3Like): Promise<void> => {
    const centre = new Vec3(p.x + 0.5, p.y + 0.5, p.z + 0.5);
    if (eyes().distanceTo(centre) <= radius) return;
    const range = Math.max(4, radius - 8);
    log("remote_walk", { cell: xyz(p), from: xyz(bot.entity.position.floored()) });
    await runGoal(ctx, new goals.GoalNear(p.x, p.y, p.z, range), defaultNavTimeout(bot.entity.position.distanceTo(centre)), `get within ${radius} blocks of (${p.x}, ${p.y}, ${p.z})`);
    if (eyes().distanceTo(centre) > radius) throw new ActionError("unreachable", `(${p.x}, ${p.y}, ${p.z}) is ${eyes().distanceTo(centre).toFixed(0)} blocks off, more than the ${radius} placing from afar reaches`);
  };

  /**
   * ct41: no block that fills its cell goes where a player stands. The bot steps out of the cell
   * itself; another player is waited for a few seconds, as a builder waits for a passer-by.
   */
  const clearOfBodies = async (p: Vec3Like, target: BlockState): Promise<void> => {
    if (!remoteKnobs.keepBodiesClear || isAir(target) || isLiquid(target)) return;
    const own = (): boolean => bodyInCell(bot.entity.position, p);
    if (own()) {
      log("remote_step_aside", { cell: xyz(p), from: xyz(bot.entity.position.floored()) });
      await runGoal(ctx, new goals.GoalInvert(new goals.GoalNear(p.x, p.y, p.z, 1)), defaultNavTimeout(4), `step out of (${p.x}, ${p.y}, ${p.z}) before a block is set there`);
      if (own()) throw new ActionError("cannot_place", `the bot stands in (${p.x}, ${p.y}, ${p.z}) and could not step out of it`);
    }
    const others = (): string[] =>
      Object.values(bot.entities)
        .filter((e) => e.type === "player" && e !== bot.entity && bodyInCell(e.position, p))
        .map((e) => e.username ?? "a player");
    if (others().length === 0) return;
    log("remote_wait_for_player", { cell: xyz(p), players: others() });
    if (!(await waitFor(ctx, () => others().length === 0, 8000, 100))) {
      throw new ActionError("cannot_place", `${others().join(", ")} stands in (${p.x}, ${p.y}, ${p.z})`);
    }
  };

  const command = async (c: string): Promise<string> => {
    const out = await options.send(c);
    return out;
  };

  /** One cell to exactly this state, the bot's world shown it before the next. */
  const setCell = async (p: Vec3Like, state: BlockState): Promise<void> => {
    const out = await command(setblockCommand(p, state, dimension(), true));
    if (!/^Changed the block|^Could not set the block/i.test(out)) throw new ActionError("cannot_place", `setblock at (${p.x}, ${p.y}, ${p.z}) answered "${out.slice(0, 160)}"`);
    const shown = await waitFor(ctx, () => {
      const now = stateOf(at(p));
      if (!now) return false;
      if (isAir(state)) return isAir(now);
      return now.name === state.name && Object.entries(state.properties).every(([k, v]) => now.properties[k] === v);
    }, 3000, 25);
    if (!shown) log("remote_unseen", { cell: xyz(p), state: formatBlockState(state, { namespaced: false }) });
  };

  /** The items out of the inventory, all or none: missing_item names the first one short. */
  const consume = async (items: Record<string, number>): Promise<void> => {
    for (const [item, n] of Object.entries(items)) {
      if (inventoryCount(bot, item) < n) throw new ActionError("missing_item", `no ${item} carried (${n} wanted)`, { item });
    }
    for (const [item, n] of Object.entries(items)) {
      const before = inventoryCount(bot, item);
      const out = await command(`clear ${bot.username} minecraft:${item} ${n}`);
      if (!/^Removed/i.test(out)) throw new ActionError("missing_item", `${item} could not be taken from the inventory: "${out.slice(0, 120)}"`, { item });
      await waitFor(ctx, () => inventoryCount(bot, item) <= before - n, 2000, 25);
    }
  };

  const hands: RemoteBuildHands = {
    anywhere: true,
    world: worldOf(bot),
    isSolid: (p) => {
      const b = at(p);
      return !!b && b.boundingBox === "block" && !isLiquid({ name: b.name, properties: {} });
    },
    helperItem: () => null,

    async place(p, target) {
      await gate();
      await near(p);
      const placement = placementOf(target, options.data);
      const second = secondCell(p, target);
      const other = second ? secondState(target) : null;
      await clearOfBodies(p, target);
      if (second && other) await clearOfBodies(second, other);
      await consume(placement.items);
      // The other half first where it has one: a door's lower half alone is no door.
      if (second && other) await setCell(second, other);
      await setCell(p, target);
      placed.set(xyz(p), { pos: { ...p }, target });
      log("placed_remote", { cell: xyz(p), state: formatBlockState(target, { namespaced: false }) });
      return { attempts: 1 };
    },

    async dig(p) {
      await gate();
      await near(p);
      const there = stateOf(at(p));
      if (!there || isAir(there)) return;
      await setCell(p, { name: "air", properties: {} });
      const drop = isLiquid(there) ? null : droppedBy(there.name, options.data);
      if (drop && options.stash && bot.inventory.emptySlotCount() < 3) await options.stash();
      if (drop) await command(`give ${bot.username} minecraft:${drop} 1`);
      log("dug_remote", { cell: xyz(p), was: there.name, gave: drop });
    },

    async pour(p, liquid, into) {
      await gate();
      await near(p);
      // ct47: into a vessel that stands there (a cauldron): the filled block, as full as a bucket makes it unless the structure says how full.
      if (into) {
        const levels = options.data.states(into.name)?.level;
        const full = levels !== undefined && into.properties.level === undefined ? { name: into.name, properties: { ...into.properties, level: levels.at(-1) ?? "3" } } : into;
        await setCell(p, full);
        log("poured_remote", { cell: xyz(p), liquid, into: into.name });
        return;
      }
      await setCell(p, { name: liquid === "lava" ? "lava" : "water", properties: { level: "0" } });
      log("poured_remote", { cell: xyz(p), liquid });
    },

    async adjust(p, target) {
      await gate();
      await near(p);
      const now = stateOf(at(p));
      if (!now || now.name !== target.name) return;
      await setCell(p, { name: now.name, properties: { ...now.properties, ...target.properties } });
    },

    async settle() {
      // Nothing to come down from: the bot never left the ground.
    },

    async abandon() {
      // No helpers, no column.
    },

    async exact() {
      // ct15: first the blocks whose sides are the game's (a pane, bars, a fence, a wall). Every cell
      // went in strict, with no word to its neighbours, so each of them stands as a lone post beside
      // the next. Set once more, not strict, the game joins it to what stands round it now that
      // everything stands. Before the exact states: this one tells the neighbours, and a stair
      // beside it whose shape the structure wrote is set right again below.
      let joined = 0;
      for (const { pos, target } of placed.values()) {
        const have = stateOf(at(pos));
        const loose = have ? joinedByTheGame(target, have) : null;
        if (!loose) continue;
        const out = await command(setblockCommand(pos, loose, dimension(), false));
        if (/^Changed the block/i.test(out)) joined++;
      }
      if (joined > 0) {
        // The sides come back from the server before the exact states are read.
        await waitFor(ctx, () => false, 400, 50);
        log("joined", { cells: joined });
      }
      // Every other cell went in strict already; a later neighbour's update is all that changes one.
      const defaults = (name: string): Record<string, string> | null => options.data.defaults?.(name) ?? null;
      let set = 0;
      for (const { pos, target } of placed.values()) {
        const have = stateOf(at(pos));
        const want = have ? exactState(target, have, defaults) : null;
        if (!want) continue;
        await setCell(pos, want);
        set++;
      }
      log("exact", { placed: placed.size, set, remote: true });
      return set;
    },

    release() {
      // Nothing set on the body.
    }
  };
  return hands;
}

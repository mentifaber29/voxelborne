// The blocks the body placed (5l, the user's cleanup after a fight at a spawner): a break-off's
// walls, cover, a climb's pillar, the pathfinder's bridges and towers in a flight. Recorded under
// every placement (the `_genericPlace` that a player's click on a face goes through, the
// pathfinder's and mc.place's alike), with the reaction that steered the bot then. Once it is safe
// again the reflexes dig back those a reaction placed, nearest first, and come down the climb's
// pillar (reflexes.ts, tidyUp); the program's own builds (mc.place, mc.pillar, a blaze stand) are
// the model's and stay. The ground under a pillar is found past these blocks (climbRule.ts).
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { reactingOf } from "./reacting";

export interface PlacedBlock {
  x: number;
  y: number;
  z: number;
  name: string;
  dimension: string;
  at: number;
  /** The reflex reaction steering the bot then; null for an action of the program. */
  by: string | null;
  /** Placed by the pathfinder (a bridge or tower on its way), not by a place of its own. */
  scaffold: boolean;
  /**
   * w16: a block to stand on or walk over, not one that was wanted where it is: the pathfinder's
   * (scaffold) or a step of a pillar (pillar.ts stepUp, mc.pillar's and the body's own climbs).
   * Never a block of mc.place or of a build's target.
   */
  helper?: boolean;
}

/** w16: while a pillar's step is set (pillar.ts), per bot: what is placed then is a helper block. */
const HELPER_STEP = new WeakSet<Bot>();
export function asHelperStep(bot: Bot, on: boolean): void {
  if (on) HELPER_STEP.add(bot);
  else HELPER_STEP.delete(bot);
}

/**
 * w16 (the owner, 2026-11-30, looking at the village: "all the helper blocks with dirt towers or
 * cobble towers look ugly"): on a building site the body takes its helper blocks down
 * again, a program's too, not only a reaction's. Per bot, set by the brain for a task that builds
 * and for the parts of one (a gatherer's walk bridges the same shore); every other task leaves a
 * program's blocks to the model as before, so no survival run changes.
 */
const SITE_TIDY = new WeakSet<Bot>();
export function tidyBuildSite(bot: Bot, on: boolean): void {
  if (on) SITE_TIDY.add(bot);
  else SITE_TIDY.delete(bot);
}
export function siteTidy(bot: Bot): boolean {
  return SITE_TIDY.has(bot);
}

/** Whether a listed block is the body's to take down: a reaction's always, a program's helper block on a building site. */
export function ownToTidy(bot: Bot, e: Pick<PlacedBlock, "by" | "helper">): boolean {
  if (wayOut(e)) return false;
  return e.by !== null || (e.helper === true && SITE_TIDY.has(bot));
}

/**
 * The same for the dig back of the blocks about (tidyUp's plan and whether one is wanted): a reaction's
 * own work stays as on every other ground (15b2, fightPlaced below), a helper block on a building site goes.
 */
export function ownToDigBack(bot: Bot, e: Pick<PlacedBlock, "by" | "helper">): boolean {
  if (wayOut(e)) return false;
  return fightPlaced(e) || (e.helper === true && SITE_TIDY.has(bot));
}

/**
 * hole1 (docs/phases/hole1.md): reactions whose blocks are the way the bot came up by. The climb out from below ground with no
 * pickaxe (digOut.ts) sets a step or a column of what is carried; taken down again, the bot is back below ground and the climb
 * begins anew. Dieter, 2026-12-08, with no task after a building task (the site's rule still on): dig_out up from y 52 to 60
 * with a block of dirt, ten seconds later clean_up "2 of its helper blocks ... within 24 blocks (the nearest 8 off)", walked
 * back down to it and dug it, at y 52 again; a cycle every 20 s for over ten minutes. Never taken down, as a pillar under the
 * feet or from about, on a building site or off it. placedKnobs.wayOutKept off: the line before.
 */
export const WAY_OUT_BY: ReadonlySet<string> = new Set(["dig_out"]);
export const placedKnobs = { wayOutKept: true };

/** A block of a reaction's way out (pure but for the knob). */
export function wayOut(e: Pick<PlacedBlock, "by">): boolean {
  return placedKnobs.wayOutKept && e.by !== null && WAY_OUT_BY.has(e.by);
}

/** The most kept; the oldest go first. */
const MAX_KEPT = 400;
/** How long a placement is waited for at the client before it counts as not placed. */
const LANDING_MS = 3000;
const lists = new WeakMap<Bot, PlacedBlock[]>();
const RECORDING = new WeakSet<Bot>();

const key = (p: { x: number; y: number; z: number }): string => `${p.x},${p.y},${p.z}`;

/**
 * 15b2: reactions whose blocks are their own work, not a fight's to dig back: the gold watch's strip mine (netherGold.ts) seals
 * its tunnel's openings (lava, the Nether's open space) as it digs. The 15b2 drill on z15f-s6's place: after its strip and the
 * way back out, clean_up dug back its seals and walked the bot 20 blocks back down into the tunnel.
 */
export const OWN_WORK_BY: ReadonlySet<string> = new Set(["nether_gold"]);

/** A block a reaction placed in a fight or a flight (tidyUp digs those back), not one of a reaction's own work (pure). */
export function fightPlaced(e: Pick<PlacedBlock, "by">): boolean {
  return e.by !== null && !OWN_WORK_BY.has(e.by);
}

export function placedBlocks(bot: Bot): PlacedBlock[] {
  let list = lists.get(bot);
  if (!list) lists.set(bot, (list = []));
  return list;
}

/** Adds a block to the bot's list (the recorder's, and the tests'). A block placed again where one was replaces it. */
export function notePlaced(bot: Bot, entry: PlacedBlock): void {
  const list = placedBlocks(bot);
  const at = list.findIndex((e) => e.x === entry.x && e.y === entry.y && e.z === entry.z && e.dimension === entry.dimension);
  if (at >= 0) list.splice(at, 1);
  list.push(entry);
  if (list.length > MAX_KEPT) list.splice(0, list.length - MAX_KEPT);
}

/** Takes a block off the list (dug back, or gone). */
export function forgetPlaced(bot: Bot, p: { x: number; y: number; z: number }): void {
  const list = placedBlocks(bot);
  const at = list.findIndex((e) => e.x === p.x && e.y === p.y && e.z === p.z);
  if (at >= 0) list.splice(at, 1);
}

/** The list's entry at a cell when the block there is still the one placed. */
export function placedAt(bot: Bot, p: Vec3): PlacedBlock | undefined {
  const dimension = dimensionOf(bot);
  const entry = placedBlocks(bot).find((e) => e.x === p.x && e.y === p.y && e.z === p.z && e.dimension === dimension);
  return entry && bot.blockAt(p)?.name === entry.name ? entry : undefined;
}

function dimensionOf(bot: Bot): string {
  return String(bot.game?.dimension ?? "").replace(/^minecraft:/, "");
}

/** Records every placement of this bot from now on. Install over the vanilla rule's wrapper (vanilla.ts). */
export function recordPlacements(bot: Bot): void {
  if (RECORDING.has(bot)) return;
  RECORDING.add(bot);
  // A listed block that changes (dug, burnt, blown up, or the cell filled by a command) leaves the
  // list: else a block put there later by other means (a test's fill, another player) would read as
  // the reaction's own (5l: a bridge filled where an earlier test's climb had stood).
  bot.on("blockUpdate", (_old: Block | null, now: Block | null) => {
    if (!now) return;
    const list = lists.get(bot);
    if (!list || list.length === 0) return;
    const p = now.position;
    const at = list.findIndex((e) => e.x === p.x && e.y === p.y && e.z === p.z);
    if (at >= 0 && list[at].name !== now.name) list.splice(at, 1);
  });
  const raw = bot as unknown as { _genericPlace: (reference: Block, face: Vec3, options?: Record<string, unknown>) => Promise<unknown> };
  const inner = raw._genericPlace.bind(bot);
  raw._genericPlace = async (reference, face, options) => {
    const dest = reference.position.plus(face);
    const name = bot.heldItem?.name ?? "";
    const by = reactingOf(bot);
    const scaffold = Boolean((bot.pathfinder as unknown as { isBuilding?: () => boolean } | undefined)?.isBuilding?.());
    const helper = scaffold || HELPER_STEP.has(bot);
    const dimension = dimensionOf(bot);
    const result = await inner(reference, face, options);
    if (name) watchLanding(bot, dest, name, { by, scaffold, helper, dimension });
    return result;
  };
}

/** Lists the block once the client sees it at `dest` (the server's answer), within LANDING_MS. */
function watchLanding(bot: Bot, dest: Vec3, name: string, how: { by: string | null; scaffold: boolean; helper?: boolean; dimension: string }): void {
  const note = (): void => notePlaced(bot, { x: dest.x, y: dest.y, z: dest.z, name, at: Date.now(), ...how });
  if (bot.blockAt(dest)?.name === name) return note();
  const event = `blockUpdate:${dest}`;
  const emitter = bot as unknown as NodeJS.EventEmitter;
  const timer = setTimeout(() => emitter.removeListener(event, onUpdate), LANDING_MS);
  function onUpdate(_old: Block | null, now: Block | null): void {
    if (now?.name !== name) return;
    clearTimeout(timer);
    emitter.removeListener(event, onUpdate);
    note();
  }
  emitter.on(event, onUpdate);
}

type Lookup = (p: Vec3) => { name: string; boundingBox: string } | null;

/** How deep the ground under the bot is looked for past air and the body's own blocks. */
const GROUND_DEPTH = 24;

/**
 * The y of the feet on the ground under `feet`: down the column past air and the blocks `isPlaced`
 * names (the reactions' own: a climb's pillar) to the first other block. The feet's own y when nothing is
 * found within GROUND_DEPTH (out over a drop: no ground to count from).
 */
export function groundUnder(blockAt: Lookup, isPlaced: (p: Vec3) => boolean, feet: Vec3): number {
  for (let dy = 1; dy <= GROUND_DEPTH; dy++) {
    const below = feet.offset(0, -dy, 0);
    const block = blockAt(below);
    if (!block) return feet.y;
    if (block.boundingBox === "block" && !isPlaced(below)) return below.y + 1;
  }
  return feet.y;
}

/**
 * The ground under the bot now for the climb rule: past the blocks a reaction placed (an earlier
 * climb's pillar), not past the program's own (a tower it built on purpose is where a reaction
 * starts from: the breath reflex's one step up on a tower's top in the End is not a climb from the
 * ground below the tower).
 */
export function groundUnderBot(bot: Bot): number {
  const p = bot.entity.position;
  const y = Math.floor(p.y + 0.2);
  // Under every column the bot's box stands over, the highest: at the edge of a bridge's last block
  // the middle is over the air, and the ground is the bridge it stands on, not the floor below it.
  const isReactions = (c: Vec3): boolean => (placedAt(bot, c)?.by ?? null) !== null;
  return Math.max(...cellsUnderBox(p).map((c) => groundUnder((q) => bot.blockAt(q), isReactions, new Vec3(c.x, y, c.z))));
}

/**
 * The reaction-placed blocks right under the feet, from the top down, while each has a floor under
 * it (the next of them, or the ground): the climb's pillar that comes down one dig at a time, each a
 * drop of one block. Stops above one with lava under or beside it, or nothing under it.
 */
export function pillarUnder(blockAt: Lookup, byReaction: (p: Vec3) => boolean, feet: Vec3): Vec3[] {
  const column: Vec3[] = [];
  for (let dy = 1; dy <= GROUND_DEPTH; dy++) {
    const cell = feet.offset(0, -dy, 0);
    if (!byReaction(cell)) break;
    const under = blockAt(cell.offset(0, -1, 0));
    if (!under || under.boundingBox !== "block" || holdsBackLiquid(blockAt, cell)) break;
    column.push(cell);
  }
  return column;
}

/** A liquid above, beside or under the block: digging it would let the lava (or water) in, or open it under the bot. */
export function holdsBackLiquid(blockAt: Lookup, p: Vec3): boolean {
  for (const [dx, dy, dz] of [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) {
    const name = blockAt(p.offset(dx, dy, dz))?.name;
    if (name === "lava" || name === "water") return true;
  }
  return false;
}

/** How far from the feet the cleanup takes blocks: in reach from where the bot stands, or a step or two. */
export const CLEANUP_WITHIN = 6;

/**
 * The blocks to dig back, nearest first (5l): those a reaction placed (a break-off's walls, cover, a
 * climb's pillar, a flight's bridge) in this dimension within `within` of the feet, still there as
 * placed, never one the bot stands on (the cells under its box, and the column under them), never
 * one that holds back lava or water, and none it gave up on. The fortress's own blocks are never on
 * the list, so the cage's surroundings are left as the fortress had them.
 */
export function cleanupPlan(
  list: readonly PlacedBlock[],
  blockAt: Lookup,
  feet: Vec3,
  standingOn: readonly Vec3[],
  dimension: string,
  options: { within?: number; skip?: ReadonlySet<string>; own?: (e: PlacedBlock) => boolean; topFirst?: boolean } = {}
): Vec3[] {
  const within = options.within ?? CLEANUP_WITHIN;
  const own = options.own ?? fightPlaced;
  const under = new Set<string>();
  for (const cell of standingOn) for (let dy = 0; dy <= GROUND_DEPTH; dy++) under.add(key(cell.offset(0, -dy, 0)));
  const centre = feet.offset(0.5, 0.5, 0.5);
  const seen = new Set<string>();
  const plan = list
    .filter((e) => own(e) && e.dimension === dimension)
    .filter((e) => {
      const k = key(e);
      if (seen.has(k) || under.has(k) || options.skip?.has(k)) return false;
      seen.add(k);
      const p = new Vec3(e.x, e.y, e.z);
      return blockAt(p)?.name === e.name && !holdsBackLiquid(blockAt, p) && p.offset(0.5, 0.5, 0.5).distanceTo(centre) <= within;
    })
    .map((e) => new Vec3(e.x, e.y, e.z))
    .sort((a, b) => a.offset(0.5, 0.5, 0.5).distanceTo(centre) - b.offset(0.5, 0.5, 0.5).distanceTo(centre));
  return options.topFirst ? columnsFromTheTop(plan) : plan;
}

/**
 * ct35: the same plan with every column taken from its top: the cells of one column keep their
 * places in the order, the highest in the first of them. Nearest first took a tower from the
 * ground up (its foot is nearest), and what was out of reach above stayed, hanging: the castle
 * town of 2026-12-01 had one block of dirt in the air over a road's line, and the road was refused
 * for it. On a building site only (tidy.ts): a fight's walls come down as they did.
 */
export function columnsFromTheTop(plan: readonly Vec3[]): Vec3[] {
  const columns = new Map<string, Vec3[]>();
  for (const cell of plan) {
    const column = columns.get(`${cell.x},${cell.z}`) ?? [];
    column.push(cell);
    columns.set(`${cell.x},${cell.z}`, column);
  }
  for (const column of columns.values()) column.sort((a, b) => b.y - a.y);
  return plan.map((cell) => columns.get(`${cell.x},${cell.z}`)!.shift()!);
}

/** The cells under the bot's box (it stands on the edge of up to four). */
export function cellsUnderBox(p: { x: number; y: number; z: number }): Vec3[] {
  const y = Math.floor(p.y + 0.2) - 1;
  const xs = new Set([Math.floor(p.x - 0.3 + 1e-3), Math.floor(p.x + 0.3 - 1e-3)]);
  const zs = new Set([Math.floor(p.z - 0.3 + 1e-3), Math.floor(p.z + 0.3 - 1e-3)]);
  const cells: Vec3[] = [];
  for (const x of xs) for (const z of zs) cells.push(new Vec3(x, y, z));
  return cells;
}

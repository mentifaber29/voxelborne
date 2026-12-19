// Round 10j (docs/phases/10j.md), the owner's words of 2026-11-25: "there should never be an 'unreachable' (unless the
// game forbids it); it can always build its way somewhere or dig through", "just standing about must not happen". The
// walk's "no path from (x, y, z) (the pathfinder found no move from here)" stopped full runs again and again; three
// causes in how the walk asks mineflayer-pathfinder, each fixed here, narrowly, on the bot's own movements:
//   1. the plugin's goto (its lib/goto.js) takes any plan with an empty path as the walk's end, the first slice of a
//      search still under way among them: a slice (40 ms) whose best node is still the start (nothing nearer the goal
//      yet: every way leads round first, or a goal by reach whose every cell near it counts 0) ended the walk in 0.1 s
//      while the plugin searched on (gotoOnItsPlan);
//   2. the plugin counts and places only its own scaffolding list (dirt, cobblestone, and nav.ts's end stone): a bot
//      with 128 netherrack or 122 cobbled deepslate and no cobblestone planned no tower, no bridge, no step (4m found it
//      "not mine"; 10b gives the walk onto a fortress the body's list): plainScaffolding;
//   3. the plugin digs a snow layer, short grass, a fern before it places a block into its cell, where a player's block
//      replaces it (vanilla: a snow layer of 1 is replaceable, 2 to 8 are not): replaceLikeAPlayer.
// And the 4-high drop with a block placed in the fall (clutchDrop.ts), installed with these (walkOnRules).
import type { Bot } from "mineflayer";
import type { Movements, goals } from "mineflayer-pathfinder";
import { PILLAR_BLOCKS } from "./pillar";
import { planClutchDrops, catchDropsWithABlock } from "./clutchDrop";
import { doorNodesPlain, doorsAsWays, openDoorsOnTheWay, trapdoorsAsTheyStand } from "./doorWalk";
import { holdWalksOffBuildings } from "./keepClear";
import { placedAt } from "./placed";
import { BUILT_WOOD_COST, builtWood, treeLogKnobs } from "./treeLog";
import { Vec3 } from "vec3";
import { floorDigKnobs, floorDigRefusal, minYOf, stepAsideCell, type FloorRead, type PlanStep } from "./floorDig";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number, toBreak?: unknown[], toPlace?: unknown[], parkour?: boolean) => Vec3 & { toBreak: unknown[]; toPlace: unknown[] };

/**
 * What the walk's towers, bridges and steps may be built of besides the plugin's own (dirt, cobblestone, nav.ts's end
 * stone first): the body's pillar blocks (pillar.ts PILLAR_BLOCKS), less soul sand (the bot sinks into it, 7/8 high)
 * and nether bricks (a few bricks seen mean a fortress to the search: feedback-fortress-never-give-up; 10b's walk onto
 * a fortress keeps them). Their order is the pillar's: the plugin takes the first of its list carried (nav.ts's
 * keepStoneForPickaxes then keeps the last stone for pickaxes as before).
 */
export function walkScaffolding(): string[] {
  return PILLAR_BLOCKS.filter((name) => name !== "soul_sand" && name !== "nether_bricks");
}

type Scaffold = { scafoldingBlocks: number[] };

/** 10j: the plain blocks (walkScaffolding) added to the movements' scaffolding list after the plugin's own, each once. */
export function plainScaffolding(bot: Pick<Bot, "registry">, movements: Movements): void {
  const list = (movements as unknown as Scaffold).scafoldingBlocks;
  for (const name of walkScaffolding()) {
    const id = bot.registry.itemsByName[name]?.id;
    if (id !== undefined && !list.includes(id)) list.push(id);
  }
}

/**
 * The plants a block placed into their cell replaces in vanilla (the body's own place: blocks.ts REPLACEABLE), as the
 * plugin's replaceables (its own: air, cave air, void air, water, lava). Fire and soul fire are left as the plugin has
 * them (blocks to avoid; the body puts fire out first). Names this version lacks are skipped.
 */
export const PLANTS_REPLACED = [
  "short_grass",
  "grass",
  "tall_grass",
  "fern",
  "large_fern",
  "dead_bush",
  "vine",
  "seagrass",
  "tall_seagrass",
  "leaf_litter",
  "short_dry_grass",
  "tall_dry_grass",
  "bush",
  "glow_lichen",
  "hanging_roots",
  "crimson_roots",
  "warped_roots",
  "nether_sprouts"
];

type BlockLike = { type: number; stateId?: number; replaceable?: boolean };
type GetBlock = (pos: unknown, dx: number, dy: number, dz: number) => BlockLike;

/**
 * 10j, the owner's word: a block placed on snow replaces it. The plugin's getBlock marks a cell replaceable by its block
 * type; a snow layer of 1 (its first state) is replaceable in vanilla, 2 to 8 are not (a block clicked on them goes on
 * top): only that state is marked, the rest as the plugin has it (it digs them first, as before). And the plants of
 * PLANTS_REPLACED. On the movements given (an own property: the copies of them take it along, as nav.ts's wrappers).
 */
export function replaceLikeAPlayer(bot: Pick<Bot, "registry">, movements: Movements): void {
  const replaceables = (movements as unknown as { replaceables: Set<number> }).replaceables;
  for (const name of PLANTS_REPLACED) {
    const id = bot.registry.blocksByName[name]?.id;
    if (id !== undefined) replaceables.add(id);
  }
  const snow = bot.registry.blocksByName.snow;
  if (!snow) return;
  const snowId = snow.id;
  const oneLayer = snow.minStateId;
  const m = movements as unknown as { getBlock: GetBlock };
  const own = m.getBlock;
  m.getBlock = function (this: unknown, pos: unknown, dx: number, dy: number, dz: number): BlockLike {
    const b = own.call(this, pos, dx, dy, dz);
    if (b.type === snowId && b.stateId === oneLayer) b.replaceable = true;
    return b;
  };
}

type PathUpdate = { status?: string; path?: unknown[] };
type BlockSeen = { position?: { x: number; y: number; z: number }; boundingBox?: string };

/**
 * The plugin's "stuck" resets in one goto while its search is still under way (its plans "partial"), the last of them
 * within SEARCH_STUCK_SAME of an earlier one, before the goto is out of time (a walk to and fro, not one that gets on).
 */
export const SEARCH_STUCK_RESETS = 3;
export const SEARCH_STUCK_SAME = 2;

/** Per bot: the plugin's search under way with no way yet to walk (an empty plan, "partial"), since when (ms), or null. */
const searching = new WeakMap<Bot, number | null>();

/** 12k: a move of the plugin's plan as the undo rule reads it: its blocks to break, its blocks to place (the reference and the face). */
export interface PlanMove {
  toBreak?: ReadonlyArray<{ x: number; y: number; z: number }>;
  toPlace?: ReadonlyArray<{ x: number; y: number; z: number; dx?: number; dy?: number; dz?: number }>;
}

/** 12k: the cells one goto changed itself, by "x,y,z": a full block dug out, a full block built in (the last change a cell's). */
export interface OwnChanges {
  dug: Set<string>;
  built: Set<string>;
}

/** 12k: a block change this near the bot (across and up or down, from its feet) is taken for the walk's own. */
export const OWN_CHANGE_NEAR = 5;

/** 12k: the undo rule on (WALK_UNDO_HOLD=off: the plugin's slices taken as before, for measuring). */
export const undoHoldOn = (): boolean => (process.env.WALK_UNDO_HOLD ?? "on").trim().toLowerCase() !== "off";

/** 12k (pure): a block change noted as the walk's own: a full block gone is dug, one come built. */
export function noteOwnChange(own: OwnChanges, cell: string, wasFull: boolean, isFull: boolean): void {
  if (wasFull && !isFull) {
    own.dug.add(cell);
    own.built.delete(cell);
  } else if (!wasFull && isFull) {
    own.built.add(cell);
    own.dug.delete(cell);
  }
}

/** 12k (pure): whether a plan's move undoes a change of the walk's own: it digs a block the walk built, or builds where it dug. */
export function undoesOwnChange(move: PlanMove | null | undefined, own: OwnChanges): boolean {
  if (!move) return false;
  if ((move.toBreak ?? []).some((b) => own.built.has(`${b.x},${b.y},${b.z}`))) return true;
  return (move.toPlace ?? []).some((p) => own.dug.has(`${p.x + (p.dx ?? 0)},${p.y + (p.dy ?? 0)},${p.z + (p.dz ?? 0)}`));
}

/**
 * 12p: a slice of a search still under way whose way begins with work (a dig, a block placed) is not taken while the search
 * is younger than this (ms): the plugin waits for the next slice. z11j-s4's climb out through the rock (36 to 44 min, no
 * pickaxe) and the drill on its ground (climb12p.itest.ts): after each dig or block the plugin plans anew, a search of 4 to 6
 * slices with the goal 12 up; it began the tower step (the jump, its block shifted out of the move) on the first slice, and
 * the next slice of the same search, rebuilt from the same moves, took the step as walked (the plugin's pathFromPlayer: a
 * move with nothing left to dig or place) and began with the next move's dig: the jump went with no block, and on landing
 * the bot dug the block three over its feet by hand (7.5 s), the block under it never placed, the first block of every
 * goTo 19 to 30 s in. A search that has run this long already is walked as the plugin walks it (5k's ways out of time).
 */
export const WORK_SLICE_HOLD_MS = 1500;

/** 12p: the hold on (WORK_SLICE_HOLD=off: the plugin's slices taken as before, for measuring). */
export const workSliceHoldOn = (): boolean => (process.env.WORK_SLICE_HOLD ?? "on").trim().toLowerCase() !== "off";

/** 12p (pure): whether a move of the plugin's plan works on the world: blocks to dig or to place. */
export function beginsWithWork(move: { toBreak?: ArrayLike<unknown>; toPlace?: ArrayLike<unknown> } | null | undefined): boolean {
  return !!move && ((move.toBreak?.length ?? 0) > 0 || (move.toPlace?.length ?? 0) > 0);
}

/** 12p (pure): whether a slice is held (WORK_SLICE_HOLD_MS): partial, its first move work, its search younger than the hold. */
export function holdWorkSlice(status: string | undefined, path: ReadonlyArray<unknown> | undefined, searchMs: number): boolean {
  return status === "partial" && !!path && path.length > 0 && beginsWithWork(path[0] as { toBreak?: unknown[]; toPlace?: unknown[] }) && searchMs < WORK_SLICE_HOLD_MS;
}

/**
 * 10j: whether the plugin is still searching a way for its goal with none yet to walk (its last plan "partial", empty):
 * the bot stands meanwhile (up to the plugin's think time, 10 s), which runGoal's progress watch counts as progress, as
 * it counts a whole way being planned (stagedGoto's).
 */
export function stillSearching(bot: Bot): boolean {
  return (searching.get(bot) ?? null) !== null;
}

function named(name: string, message: string): Error {
  const error = new Error(message);
  error.name = name;
  return error;
}

/**
 * mineflayer-pathfinder's goto (lib/goto.js) as the walk needs it (10j): it resolves on the goal reached, rejects on a
 * plan with no way ("NoPath") or out of time ("Timeout"), a goal set by another ("GoalChanged") or the walk stopped
 * ("PathStopped"), as the plugin's does; and on a plan with an empty path:
 *   - "partial" (a slice of a search still under way whose best node is the start): waits for the next slice, where the
 *     plugin's resolved at once (the walk's "the pathfinder found no move from here" in 0.1 s while the plugin searched
 *     on: z10a-s5's walks in a fortress's search, its walk back to its furnace 3 off, z10e-s3's);
 *   - "timeout" with the bot on the ground or in water: rejects "Timeout" as a plan out of time with a way does (runGoal's
 *     Nether place-cost replan follows; the plugin's resolved, "no move from here");
 *   - else ("noPath": the search exhausted, nothing reachable nearer; or in the air) resolves as the plugin's did: runGoal
 *     judges the place it comes to rest at (6b), "no move from here" when it is not the goal.
 * And after SEARCH_STUCK_RESETS of the plugin's "stuck" resets while its search is still under way, the last back where an
 * earlier one was, it rejects "Timeout" (onReset): each such reset searches anew from where the bot is, so the search
 * never runs out of its time, and the walk goes to and fro between the same places.
 * `tread` (nav.ts treadWhilePlanning) holds the head out of the water while the search goes on afloat.
 */
export function gotoOnItsPlan(bot: Bot, goal: goals.Goal, tread?: (bot: Bot) => () => void): Promise<void> {
  return new Promise((resolve, reject) => {
    let stopTread: (() => void) | null = null;
    let lastStatus = "";
    const stuckAt: Array<{ x: number; y: number; z: number }> = [];
    // 12p: the search under way (its first slice's time) and whether its held slice was said.
    let searchSince: number | null = null;
    let workHeldSaid = false;
    const resting = (): boolean => {
      const e = bot.entity as unknown as { onGround?: boolean; isInWater?: boolean } | undefined;
      return e?.onGround === true || e?.isInWater === true;
    };
    // 12k: the cells this goto changed itself (the plugin's digs and placements near the bot), for the undo rule (onPlan).
    const own: OwnChanges = { dug: new Set(), built: new Set() };
    let heldSince: number | null = null;
    const onBlock = (old: BlockSeen | null, now: BlockSeen | null): void => {
      const p = now?.position;
      const e = bot.entity?.position;
      if (!old || !now || !p || !e) return;
      if (Math.abs(p.x + 0.5 - e.x) > OWN_CHANGE_NEAR || Math.abs(p.y - e.y) > OWN_CHANGE_NEAR || Math.abs(p.z + 0.5 - e.z) > OWN_CHANGE_NEAR) return;
      noteOwnChange(own, `${p.x},${p.y},${p.z}`, old.boundingBox === "block", now.boundingBox === "block");
    };
    const cleanup = (error?: Error): void => {
      bot.removeListener("goal_reached", goalReached);
      bot.removeListener("blockUpdate", onBlock as never);
      bot.removeListener("path_update", onPlan as never);
      bot.removeListener("goal_updated", goalChanged as never);
      bot.removeListener("path_stop", pathStopped);
      bot.removeListener("path_reset", onReset as never);
      bot.removeListener("path_reset", newSearch);
      searching.set(bot, null);
      stopTread?.();
      stopTread = null;
      // On the next turn of the event loop, as the plugin's: it cleans up after its emit first.
      setTimeout(() => (error ? reject(error) : resolve()), 0);
    };
    const goalReached = (): void => cleanup();
    // Where the walk counts as there (the plugin's own end of a path, and runGoal's after an empty plan): the goal at the
    // feet's cell or the one over it (the feet on a block not a full one high).
    const atGoal = (): boolean => {
      const p = bot.entity?.position;
      if (!p) return false;
      const feet = p.floored();
      return goal.isEnd(feet as never) || goal.isEnd(feet.offset(0, 1, 0) as never);
    };
    const onPlan = (results: PathUpdate): void => {
      // 12k: a slice of a search still under way whose best way so far begins by undoing what this goto built or dug is
      // not taken (emptied in place: the plugin walks the array it emitted); the search goes on to its end, whose way is
      // walked whatever it begins with. 11t's course drill: in a ravine's slot, where the plugin's search takes some 200
      // slices, each slice's best way (the node nearest the goal so far) began with the tower's block dug again, then the
      // cell dug built again, and each change began the search anew before it ended: 263 s on the spot.
      if (results.status === "partial" && results.path && results.path.length > 0 && undoHoldOn() && undoesOwnChange(results.path[0] as PlanMove, own)) {
        const move = results.path[0] as PlanMove;
        results.path.length = 0;
        if (heldSince === null) {
          heldSince = Date.now();
          const what = (move.toBreak ?? []).map((b) => `a dig at ${b.x},${b.y},${b.z}`).concat((move.toPlace ?? []).map((q) => `a block into ${q.x + (q.dx ?? 0)},${q.y + (q.dy ?? 0)},${q.z + (q.dz ?? 0)}`));
          bot.emit("plan_held" as never, `the search's best way so far undoes the walk's own work (${what.join(", ")}): not taken, the search goes on` as never);
        }
      } else if (results.status !== "partial") heldSince = null;
      // 12p: a slice of a search still under way that begins with a dig or a block is not taken (emptied in place: the
      // plugin walks the array it emitted) while the search is young (WORK_SLICE_HOLD_MS): the step is begun on a way
      // that the search's next slice keeps.
      if (results.status === "partial") searchSince ??= Date.now();
      if (workSliceHoldOn() && holdWorkSlice(results.status, results.path, Date.now() - (searchSince ?? Date.now()))) {
        const move = results.path![0] as { toBreak?: unknown[]; toPlace?: unknown[] };
        results.path!.length = 0;
        if (!workHeldSaid) {
          workHeldSaid = true;
          bot.emit("work_slice_held" as never, `a slice of the search under way begins with ${move.toBreak?.length ? "a dig" : "a block placed"}: not taken, the search goes on` as never);
        }
      }
      if (results.status !== "partial") searchSince = null;
      const empty = (results.path?.length ?? 0) === 0;
      lastStatus = results.status ?? "";
      if (lastStatus !== "partial") stuckAt.length = 0;
      // At rest where the walk counts as there already: done, as the plugin's goto was on its first empty slice and runGoal
      // judged it (caveTrap9q's "defend": the goal one over the cell over the feet, the search for a cell nearer went on 22 s
      // with nothing to climb with and said "no path").
      if (empty && resting() && atGoal()) {
        cleanup();
        return;
      }
      if (results.status === "partial" && empty) {
        if (searching.get(bot) == null) searching.set(bot, Date.now());
        stopTread ??= tread ? tread(bot) : null;
        bot.emit("search_on" as never);
        return;
      }
      searching.set(bot, null);
      stopTread?.();
      stopTread = null;
      if (empty) {
        if (results.status === "timeout" && resting()) cleanup(named("Timeout", "Took to long to decide path to goal!"));
        else cleanup();
      } else if (results.status === "noPath") cleanup(named("NoPath", "No path to the goal!"));
      else if (results.status === "timeout") cleanup(named("Timeout", "Took to long to decide path to goal!"));
    };
    // The plugin's own "stuck" (its next node not reached in 3.5 s) while its search is still under way: it searches anew
    // from where the bot is, and walks the best way of that search so far. With a goal only a long way round reaches, the
    // best so far is the dead end nearest the goal and back again: z10a-s5's bridge end, a rep walked between it and the
    // shore for 90 s, each search cut by the next "stuck" before its 10 s. Out of time as a search is, after a few.
    const onReset = (reason: unknown): void => {
      if (reason !== "stuck" || lastStatus !== "partial") return;
      const p = bot.entity?.position;
      if (!p) return;
      // Back where it was stuck before (the dead end and the shore, in turn): no way on is being found, only walked to and fro.
      const again = stuckAt.some((q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) <= SEARCH_STUCK_SAME);
      stuckAt.push({ x: p.x, y: p.y, z: p.z });
      if (again && stuckAt.length >= SEARCH_STUCK_RESETS) {
        bot.emit("search_stuck" as never, stuckAt.length as never);
        cleanup(named("Timeout", "Took to long to decide path to goal!"));
      }
    };
    const goalChanged = (newGoal: unknown): void => {
      searchSince = null;
      if (newGoal !== goal) cleanup(named("GoalChanged", "The goal was changed before it could be completed!"));
    };
    // 12p: a reset begins a new search.
    const newSearch = (): void => {
      searchSince = null;
    };
    const pathStopped = (): void => cleanup(named("PathStopped", "Path was stopped before it could be completed! Thus, the desired goal was not reached."));
    bot.on("path_stop", pathStopped);
    bot.on("path_reset", onReset as never);
    bot.on("path_reset", newSearch);
    bot.on("blockUpdate", onBlock as never);
    bot.on("goal_reached", goalReached);
    bot.on("path_update", onPlan as never);
    bot.on("goal_updated", goalChanged as never);
    bot.pathfinder.setGoal(goal);
  });
}

/**
 * 13j: a plan whose first step digs the block that holds the bot up over a fall that hurts (floorDig.ts; the plugin
 * dropped the step before it as passed: floorDig.ts stepAsideCell) gets that step back: a step to the cell beside it the
 * plan meant the bot to dig from, put first. With no such cell the plan is not taken (emptied in place; the vanilla dig
 * rule refuses the dig in any case, and the plugin plans again). Every plan of the plugin's, whoever walks.
 */
export function stepAsideFromTheFloor(bot: Bot): void {
  let saidAt = 0;
  bot.on("path_update" as never, ((results: { path?: Array<PlanStep & { remainingBlocks?: number }> }) => {
    const path = results.path;
    const first = path?.[0];
    const p = bot.entity?.position;
    if (!floorDigKnobs.hold || !path || !first?.toBreak?.length || !p) return;
    const read: FloorRead = (q) => {
      const b = bot.blockAt(new Vec3(q.x, q.y, q.z));
      return b ? { name: b.name, full: b.boundingBox === "block" } : null;
    };
    const support = first.toBreak.find((b) => {
      const name = read(b)?.name ?? "block";
      return floorDigRefusal(p, b, name, read, minYOf(bot)) !== null;
    });
    if (!support) return;
    const aside = stepAsideCell(first, support, read, p);
    const now = Date.now();
    if (now - saidAt > 2000) {
      saidAt = now;
      bot.emit("floor_dig_held" as never, `the plan's first step digs ${support.x},${support.y},${support.z} under the feet over a fall: ${aside ? `a step to ${aside.x},${aside.y},${aside.z} beside it first` : "not taken"}` as never);
    }
    if (!aside) {
      path.length = 0;
      return;
    }
    // The plugin's own Move (a Vec3: its walk and its straight-line test call Vec3 methods on the steps), at the cell's
    // middle on its floor as postProcessPath sets a step with no digs.
    const step = new Move(aside.x, aside.y, aside.z, first.remainingBlocks ?? 0, 0, [], [], false);
    step.x = aside.x + 0.5;
    step.z = aside.z + 0.5;
    path.unshift(step as never);
  }) as never);
}

/**
 * 10j: the walk's rules of this round on the bot's own movements (setupNavigation): the plain blocks to build with, the
 * plants and a snow layer of 1 replaced, the 4-high drop with a block in the fall, and the plugin's goto that waits for
 * its search. `tread`: nav.ts treadWhilePlanning.
 */
/** Glass in all its kinds: a block a hand breaks in a moment and never gets back. */
export function isGlass(name: string): boolean {
  return name === "glass" || name === "glass_pane" || name === "tinted_glass" || name.endsWith("_stained_glass") || name.endsWith("_stained_glass_pane");
}

/**
 * w17 (the owner, 2026-11-30: "do agents currently still quite often break glass to get
 * somewhere"): the walk's plan breaks no glass. To the plugin a window is the cheapest block of a
 * wall, broken in a tenth of a second, and it gives nothing back to set again; a walk that must
 * dig takes a block it can put back, a plank or a stone, or better the door.
 */
export function breakNoGlass(bot: Pick<Bot, "registry">, movements: Movements): void {
  const glass = new Set(bot.registry.blocksArray.filter((b) => isGlass(b.name)).map((b) => b.id));
  const rules = (movements as unknown as { exclusionAreasBreak?: Array<(b: { type?: number }) => number> }).exclusionAreasBreak;
  rules?.push((b) => (b.type !== undefined && glass.has(b.type) ? 100 : 0));
}

/**
 * site4 (treeLog.ts, the owner's word: a player's house "not prefer, but not simply block it completely either"): the walk's
 * plan digs a building's wood (planks, stairs, a door, a log lying, wool, ...) only where no way round is near, at
 * BUILT_WOOD_COST blocks' worth a dig: a house is walked round or entered by its door, a mineshaft's planks are dug when
 * nothing else leads on. What the bot set itself (placed.ts: a pillar's planks, its own table) is any block.
 * The plugin adds an exclusionAreasBreak rule's weight to a dig only where a block is replaced for a placement, and else
 * reads it as a ban at 100 or more (its safeToBreak): a cost of a dig in the body's way goes through exclusionAreasStep,
 * which it adds for every cell the body passes (safeOrBreak, the moves). A cell the body passes as it is (an open door, a
 * gate) costs nothing, and the floor walked on is no such cell.
 */
export function walkRoundBuiltWood(bot: Bot, movements: Movements): void {
  const steps = (movements as unknown as { exclusionAreasStep?: Array<(b: { name?: string; safe?: boolean; position?: Vec3; getProperties?: () => Record<string, unknown> }) => number> }).exclusionAreasStep;
  steps?.push((b) => {
    if (!treeLogKnobs.walk || b.safe !== false || !b.name) return 0;
    const lying = b.name.endsWith("_log") ? b.getProperties?.().axis : undefined;
    if (!builtWood(b.name, lying)) return 0;
    return b.position && placedAt(bot, b.position) ? 0 : BUILT_WOOD_COST;
  });
}

export function walkOnRules(bot: Bot, movements: Movements, tread: (bot: Bot) => () => void): void {
  plainScaffolding(bot, movements);
  replaceLikeAPlayer(bot, movements);
  // w16: a door a hand opens is a way to the plan, and the walk opens it (doorWalk.ts).
  doorsAsWays(bot, movements);
  openDoorsOnTheWay(bot);
  // merge-build: the plan's node in a door's cell at the cell's middle and floor, not on the door's plate (doorWalk.ts).
  doorNodesPlain(bot);
  // w24: an open trapdoor is a plate at the side of its cell, nothing to stand on (doorWalk.ts).
  trapdoorsAsTheyStand(bot, movements);
  // w17: no block of a settlement's building is dug or set by a walk (keepClear.ts), and no walk breaks glass.
  holdWalksOffBuildings(movements as never);
  breakNoGlass(bot, movements);
  walkRoundBuiltWood(bot, movements);
  planClutchDrops(bot, movements);
  catchDropsWithABlock(bot);
  stepAsideFromTheFloor(bot);
  bot.pathfinder.goto = (goal: goals.Goal) => gotoOnItsPlan(bot, goal, tread);
}

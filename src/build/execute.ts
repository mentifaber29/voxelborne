import type { Vec3Like } from "../core/worldState";
import type { BlockData } from "./blockData";
import { falls, isAir, isLiquid, isReplaceable, isUnseen, type BlockState } from "./blockState";
import { diffStructure, type BuildDiff, type CellAction, type DiffCell, type WorldLookup } from "./diff";
import { DIRS, FACES, cellKey, isFace, plus, type Face } from "./faces";
import { materialBill, placementOf, vesselOf } from "./materials";
import { buildOrder, heldNow, type BuildStep } from "./order";
import { sidesToPlace, waysToPlace, type PlacingWay } from "./placing";
import { cellIndex, type Structure } from "./schematic";

/**
 * Builds a structure in the world, as a survival player does (round w2): the diff, the order, then
 * each step by the hands, and the diff again until the world shows the structure or nothing more
 * comes of trying. The hands are the body's (src/body/buildHands.ts): they walk, look, click and
 * check; this file decides what comes next and keeps the helper blocks, which always go again.
 * No model in it: building is code, from the schematic to the last block.
 */

export interface PlaceOptions {
  /** Cells the bot's body must not stand in: the cell itself, a door's upper half, a bed's head. */
  keepClear: Vec3Like[];
  /** Whether a helper block may stand in a cell for a while (a column to stand on): not a cell of the structure that is to hold a block. */
  mayFill: (pos: Vec3Like) => boolean;
  /**
   * The cells the next steps place, in order: the hands may go up onto the build for this block
   * when from up there the next ones are within reach too, rather than climb for each of them.
   */
  next?: Vec3Like[];
}

export interface BuildHands {
  /** The world as the bot knows it now. */
  world: WorldLookup;
  /** Whether a block stands there that a block can be placed against. */
  isSolid(pos: Vec3Like): boolean;
  /** Digs that block and no other; `mayFill` as for place, for a column to stand on to reach it. */
  dig(pos: Vec3Like, options?: Pick<PlaceOptions, "mayFill" | "next">): Promise<void>;
  /** Places `target` from `item` one of these ways, checks what came out and tries again; throws why it could not. */
  place(pos: Vec3Like, target: BlockState, item: string, ways: PlacingWay[], options: PlaceOptions): Promise<{ attempts: number }>;
  /**
   * A liquid into the cell. With `into` (ct47) the cell holds an empty vessel (a cauldron) and the
   * liquid goes into it as from a bucket: `into` is the filled block that is to stand there after.
   */
  pour(pos: Vec3Like, liquid: string, into?: BlockState): Promise<void>;
  /** Opens or closes a door, gate or trapdoor to the target's `open`. */
  adjust(pos: Vec3Like, target: BlockState): Promise<void>;
  /**
   * Ends a pass: down from the helper blocks under the feet, taking them down, and out of the
   * build, dug free when it walled the bot in (what it dug, the next pass puts back).
   */
  settle(): Promise<void>;
  /**
   * The build stops here (stopped from outside: the night, the owner): these helper blocks and
   * the column under the feet taken down, the bot out of the build. Works when the build's own
   * context is stopped; what stands of the build stays, and a later build goes on from it.
   */
  abandon(helpers: Vec3Like[]): Promise<void>;
  /** The block to build helpers of (a column to stand on, a support for a floating block), or null. */
  helperItem(): string | null;
  /**
   * Why `place` would refuse this block before it does anything (ct53): its item is not carried,
   * the error `place` throws for it (code "missing_item"); null when it is carried. Asked before
   * helpers go up for a floating block, so that none goes up for a block that is not there.
   * Absent: known only by trying.
   */
  lack?(target: BlockState, item: string): Error | null;
  /**
   * Places anywhere in reach, a block nothing holds too (src/build/remoteHands.ts, placing from
   * afar): the executor then places floating blocks as any other, without supports.
   */
  readonly anywhere?: boolean;
  /**
   * Places a block with states by a plain click from any side and sets its state by command after
   * (w2b): the order then waits only for something to click (w2d).
   */
  readonly setsStates?: boolean;
  /**
   * What the rest of the build still needs, item to count: helpers come only of what is carried
   * beyond it (w3: with no dirt, the hands built a column of the wall's own cobblestone, and the
   * wall came out one short).
   */
  reserve?(items: Record<string, number>): void;
  /**
   * After the last pass: every block the hands placed set to exactly its target state, the
   * properties the game derives included (a stair's shape changes as its neighbours go in), by a
   * command that updates no neighbour. Returns how many were set. Without a command: absent.
   */
  exact?(): Promise<number>;
  /**
   * After the last pass (w5c, the owner: a tunnel the bot dug has to be filled again): every block
   * the bot dug only for its way while it built (the pathfinder through a hill, a wall dug free, a
   * tunnel, the swim's way into the water) put back, with the block or what its dig gave, but none
   * in a cell the structure names (`named`): those are the build's, and its diff says what they want.
   */
  putBack?(named: (pos: Vec3Like) => boolean): Promise<{ put: number; left: Array<{ pos: Vec3Like; was: string; why: string }> }>;
}

export interface BuildProgress {
  pass: number;
  step: number;
  steps: number;
  kind: BuildStep["kind"] | "support";
  pos: Vec3Like;
}

export interface BuildFailure {
  pos: Vec3Like;
  kind: string;
  why: string;
}

export interface BuildReport {
  passes: number;
  placed: number;
  dug: number;
  poured: number;
  adjusted: number;
  /** Placements that took more than one click (the model's way did not give the state at once). */
  retried: number;
  failures: BuildFailure[];
  /** Helper blocks placed as supports for floating blocks, and those of them still standing (none, unless digging one failed). */
  helpers: { placed: number; left: Vec3Like[] };
  /** What the last diff found: nothing left to place, dig or adjust when the build is complete. */
  remaining: Record<CellAction, number>;
  matching: number;
  unknown: number;
  seconds: number;
  /** Why the build stopped before it was done, when it was stopped from outside. */
  stopped?: string;
  /** Placed blocks set to exactly their target state at the end (BuildHands.exact). */
  exact?: number;
  /** Blocks dug only for the way, put back at the end, and those that could not be (BuildHands.putBack, w5c). */
  putBack?: { put: number; left: number };
}

export interface BuildOptions {
  /**
   * Diffs and orders at most. Default 6; a pass that changed nothing ends the build earlier (a
   * pass after one that dug the bot free puts back what it dug).
   */
  maxPasses?: number;
  signal?: AbortSignal;
  onProgress?: (p: BuildProgress) => void;
  /**
   * On a stop: "clean" (default) takes every helper down and gets the bot out of the build
   * (`abandon`); "leave" leaves them, for a build that goes on at once (a reflex's short fight).
   */
  onStop?: "clean" | "leave";
}

/**
 * How far a way in from a cell left for lack of its block is looked for: the cells between it and
 * air the structure keeps (w2d, finding 8).
 */
const KEEP_OPEN_DEPTH = 6;

/** Blocks two cells tall, placed from the lower one. */
const TWO_TALL = ["*_door", "sunflower", "lilac", "rose_bush", "peony", "tall_grass", "large_fern", "tall_seagrass", "pitcher_plant", "small_dripleaf"];

/** The cells a block takes besides its own: a door's upper half, a bed's head. */
export function secondCell(pos: Vec3Like, state: BlockState): Vec3Like | null {
  const p = state.properties;
  if (p.part === "foot" && isFace(p.facing)) return plus(pos, DIRS[p.facing]);
  if (p.half === "lower" && TWO_TALL.some((t) => (t.startsWith("*") ? state.name.endsWith(t.slice(1)) : state.name === t))) return plus(pos, DIRS.up);
  return null;
}

/**
 * The shortest line of helper cells from a block that stands to a cell nothing holds, each next to
 * the one before, through cells that are free and may hold a helper for a while; placed from its
 * first cell (beside the block that stands) to its last (beside the cell). Null when there is none
 * within `maxLength`.
 */
export function supportChain(cell: Vec3Like, hands: Pick<BuildHands, "world" | "isSolid">, mayFill: (p: Vec3Like) => boolean, maxLength = 8, lastSides: readonly Face[] = FACES): Vec3Like[] | null {
  const free = (p: Vec3Like): boolean => {
    const s = hands.world(p);
    return s !== null && (isAir(s) || isReplaceable(s)) && mayFill(p);
  };
  const parent = new Map<string, string | null>();
  const at = new Map<string, Vec3Like>();
  let frontier: Vec3Like[] = [];
  // The last helper only where the block can be placed against it in its state (a log lying east-west: east or west of it).
  for (const f of lastSides) {
    const n = plus(cell, DIRS[f]);
    if (free(n) && !parent.has(cellKey(n))) {
      parent.set(cellKey(n), null);
      at.set(cellKey(n), n);
      frontier.push(n);
    }
  }
  for (let depth = 1; depth <= maxLength && frontier.length > 0; depth++) {
    // Down first: a column from the ground is the line a player builds.
    frontier.sort((a, b) => a.y - b.y);
    for (const node of frontier) {
      const held = FACES.some((f) => {
        const n = plus(node, DIRS[f]);
        return cellKey(n) !== cellKey(cell) && hands.isSolid(n);
      });
      if (!held) continue;
      const line: Vec3Like[] = [];
      for (let k: string | null = cellKey(node); k !== null; k = parent.get(k) ?? null) line.push(at.get(k)!);
      return line;
    }
    const next: Vec3Like[] = [];
    for (const node of frontier) {
      for (const f of FACES) {
        const n = plus(node, DIRS[f]);
        const k = cellKey(n);
        if (parent.has(k) || k === cellKey(cell) || !free(n)) continue;
        parent.set(k, cellKey(node));
        at.set(k, n);
        next.push(n);
      }
    }
    frontier = next;
  }
  return null;
}

export async function executeBuild(structure: Structure, origin: Vec3Like, hands: BuildHands, data: BlockData, options: BuildOptions = {}): Promise<BuildReport> {
  const startedAt = Date.now();
  const report: BuildReport = { passes: 0, placed: 0, dug: 0, poured: 0, adjusted: 0, retried: 0, failures: [], helpers: { placed: 0, left: [] }, remaining: { place: 0, replace: 0, dig: 0, drain: 0, adjust: 0 }, matching: 0, unknown: 0, seconds: 0 };
  const inBox = (p: Vec3Like): { x: number; y: number; z: number } | null => {
    const l = { x: p.x - origin.x, y: p.y - origin.y, z: p.z - origin.z };
    return l.x >= 0 && l.y >= 0 && l.z >= 0 && l.x < structure.size.x && l.y < structure.size.y && l.z < structure.size.z ? l : null;
  };
  /** What the structure wants in a cell, or null outside its box. */
  const targetAt = (p: Vec3Like): BlockState | null => {
    const l = inBox(p);
    return l ? structure.palette[structure.cells[cellIndex(structure.size, l.x, l.y, l.z)]] : null;
  };
  /** A helper may stand where the structure wants air (or knows nothing), or outside it. */
  const mayFill = (p: Vec3Like): boolean => {
    const want = targetAt(p);
    return !want || isAir(want) || isUnseen(want);
  };
  /** The hands set states by command after a plain click: the order waits for any block to click (w2d). */
  const plain = (): boolean => hands.setsStates === true;
  const stopped = (): void => {
    if (options.signal?.aborted) throw options.signal.reason ?? new Error("stopped");
  };
  /** A stop from outside: the build's signal, or the hands' own context stopped (their "aborted"). */
  const isStop = (error: unknown): boolean => options.signal?.aborted === true || (typeof error === "object" && error !== null && (error as { code?: unknown }).code === "aborted");
  const fail = (pos: Vec3Like, kind: string, error: unknown): void => {
    if (isStop(error)) throw error;
    stopped();
    report.failures.push({ pos, kind, why: error instanceof Error ? error.message : String(error) });
  };
  /** Helpers for floating blocks that stand now: taken down after their block, or by `abandon` on a stop. */
  const liveHelpers = new Map<string, Vec3Like>();

  // w2d, finding 8 (settlement run 6): with no cobblestone left after the bot's death, the first
  // take laid the floor over the cobblestone layer it could not place, and the takes after found no
  // spot for those 53 cells: every face was the floor, a wall or the ground. Now a cell left for
  // lack of its block keeps a way in: the cells between it and the nearest air the structure keeps
  // wait until it stands, and the package goes back lacking with them open.
  const lacking = new Map<string, { pos: Vec3Like; item: string; way: Vec3Like[] }>();
  const kept = new Map<string, { lacks: Vec3Like; item: string }>();
  const openNow = (p: Vec3Like): boolean => {
    const s = hands.world(p);
    return s !== null && (isAir(s) || isReplaceable(s) || isLiquid(s));
  };
  /**
   * The cells to keep open from `from` to a cell that stays open (air or water the structure keeps,
   * a cell it leaves as it is, or one outside it): the shortest way through cells open now, up
   * before the sides. Empty when a neighbour stays open anyway, or when it is closed in already.
   */
  const wayIn = (from: Vec3Like): Vec3Like[] => {
    const faces: Face[] = ["up", "north", "south", "east", "west", "down"];
    const parent = new Map<string, string | null>([[cellKey(from), null]]);
    const cellOf = new Map<string, Vec3Like>([[cellKey(from), from]]);
    let frontier: Vec3Like[] = [from];
    for (let depth = 0; depth < KEEP_OPEN_DEPTH && frontier.length > 0; depth++) {
      const next: Vec3Like[] = [];
      for (const node of frontier) {
        for (const f of faces) {
          const n = plus(node, DIRS[f]);
          const k = cellKey(n);
          if (parent.has(k) || !openNow(n)) continue;
          parent.set(k, cellKey(node));
          cellOf.set(k, n);
          const want = targetAt(n);
          if (!want || isAir(want) || isUnseen(want) || isLiquid(want)) {
            const way: Vec3Like[] = [];
            for (let q = parent.get(k) ?? null; q !== null && q !== cellKey(from); q = parent.get(q) ?? null) way.push(cellOf.get(q)!);
            return way;
          }
          next.push(n);
        }
      }
      frontier = next;
    }
    return [];
  };
  const keepWays = (): void => {
    kept.clear();
    for (const l of lacking.values()) for (const p of l.way) kept.set(cellKey(p), { lacks: l.pos, item: l.item });
  };
  /** A placement that failed: for lack of the cell's own block, the cell keeps its way in. */
  const lacks = (pos: Vec3Like, item: string, error: unknown): void => {
    if (hands.anywhere || typeof error !== "object" || error === null) return;
    const e = error as { code?: unknown; data?: { item?: unknown } };
    if (e.code !== "missing_item" || (e.data?.item !== undefined && e.data.item !== item)) return;
    if (!lacking.has(cellKey(pos))) {
      lacking.set(cellKey(pos), { pos, item, way: wayIn(pos) });
      keepWays();
    }
  };
  /** At a pass's start: a cell placed since lacks nothing, and a way closed meanwhile is sought again. */
  const reviewLacking = (open: Set<string>): void => {
    for (const [k, l] of [...lacking.entries()]) {
      if (!open.has(k)) lacking.delete(k);
      else if (!l.way.every(openNow)) l.way = wayIn(l.pos);
    }
    keepWays();
  };
  /** A cell kept open as the way in to a lacking one: not placed while that one lacks its block. */
  const heldBack = (pos: Vec3Like): boolean => {
    const k = kept.get(cellKey(pos));
    if (!k) return false;
    report.failures.push({ pos, kind: "place", why: `kept open as the way in to (${k.lacks.x}, ${k.lacks.y}, ${k.lacks.z}), which waits for ${k.item}` });
    return true;
  };

  const placeOne = async (pos: Vec3Like, target: BlockState, next: Vec3Like[] = []): Promise<boolean> => {
    const placement = placementOf(target, data);
    const items = Object.keys(placement.items);
    if (items.length !== 1 || placement.tools.length > 0) {
      fail(pos, "place", new Error(`${target.name} takes ${items.length !== 1 ? `${items.length} items` : `a ${placement.tools.join(", ")}`}; such blocks are not built yet`));
      return false;
    }
    // ct47: a filled vessel (a water cauldron) is set down empty, and the pour step fills it. One that stands is left.
    const vessel = vesselOf(target, data);
    if (vessel && hands.world(pos)?.name === vessel.name) return true;
    const asPlaced = vessel ?? target;
    const ways = waysToPlace(asPlaced, items[0], data);
    if (ways.length === 0) {
      fail(pos, "place", new Error(`no way to place ${target.name} with these properties is known`));
      return false;
    }
    if (heldBack(pos)) return false;
    const second = secondCell(pos, target);
    try {
      const { attempts } = await hands.place(pos, asPlaced, items[0], ways, { keepClear: second ? [pos, second] : [pos], mayFill, next });
      report.placed++;
      if (attempts > 1) report.retried++;
      if (lacking.delete(cellKey(pos))) keepWays();
      return true;
    } catch (error) {
      fail(pos, "place", error);
      lacks(pos, items[0], error);
      return false;
    }
  };

  let diff: BuildDiff = diffStructure(structure, origin, hands.world, data);
  const maxPasses = options.maxPasses ?? 6;
  // ct53: helpers set and taken down again are no work. Counted, a pass that built nothing but
  // them was not idle, and every pass after it did the same until the sixth.
  const work = (): number => report.placed + report.dug + report.poured + report.adjusted;
  let idle = false;
  try {
    for (let pass = 1; pass <= maxPasses && !idle; pass++) {
      const open = diff.counts.place + diff.counts.replace + diff.counts.dig + diff.counts.drain + diff.counts.adjust;
      if (open === 0) break;
      const workBefore = work();
      report.passes = pass;
      reviewLacking(new Set(diff.cells.filter((c) => c.action === "place" || c.action === "replace").map((c) => cellKey(c.pos))));
      const order = buildOrder(diff, hands.world, data, { plain: plain() });
      // What the rest needs is no helper.
      hands.reserve?.(materialBill(diff.cells.filter((c) => c.action === "place" || c.action === "replace").map((c) => c.target), data).items);
      for (const s of order.skipped) report.failures.push({ pos: s.cell.pos, kind: "skipped", why: s.why });
      const steps = order.steps;
      for (const [i, step] of steps.entries()) {
        options.onProgress?.({ pass, step: i + 1, steps: steps.length, kind: step.kind, pos: step.pos });
        stopped();
        try {
          if (step.kind === "dig" || step.kind === "drain") {
            const next = steps.slice(i + 1, i + 13).filter((s) => s.kind === "dig" || s.kind === "drain").map((s) => s.pos);
            await hands.dig(step.pos, { mayFill, next });
            report.dug++;
          } else if (step.kind === "place" && step.state) {
            const next = steps.slice(i + 1, i + 13).filter((s) => s.kind === "place").map((s) => s.pos);
            await placeOne(step.pos, step.state, next);
          } else if (step.kind === "pour" && step.state) {
            const vessel = vesselOf(step.state, data);
            if (vessel) {
              // ct47: filled already, or its vessel does not stand (the place step said why): nothing to pour.
              if (hands.world(step.pos)?.name !== vessel.name) continue;
              await hands.pour(step.pos, placementOf(step.state, data).liquid ?? "water", step.state);
            } else await hands.pour(step.pos, step.state.name === "lava" ? "lava" : "water");
            report.poured++;
          } else if (step.kind === "adjust" && step.state) {
            await hands.adjust(step.pos, step.state);
            report.adjusted++;
          }
        } catch (error) {
          fail(step.pos, step.kind, error);
        }
      }
      // What nothing held when the pass was ordered: first a cell the blocks placed since hold (a
      // row of them goes on against the one before); a line of helpers to it, the block, and the
      // helpers gone again at once only for a cell nothing holds yet. (w2, the house: kept until
      // every floating cell of the pass stood, the helpers under a roof of stairs, one under each
      // stair, were 140 at once, and 56 of them were out of reach at the end. w2d, settlement run 6:
      // a helper under every plank of a ceiling whose first plank held the next, 166 in a cottage.)
      const rest = [...order.unsupported];
      while (rest.length > 0) {
        stopped();
        const held = hands.anywhere ? 0 : rest.findIndex((c) => heldNow(c.pos, c.target, hands.world, data, { plain: plain() }));
        const [cell] = rest.splice(Math.max(0, held), 1);
        const after = rest.slice(0, 12).map((c) => c.pos);
        options.onProgress?.({ pass, step: steps.length, steps: steps.length, kind: "support", pos: cell.pos });
        if (held >= 0) await placeOne(cell.pos, cell.target, after);
        else if (!heldBack(cell.pos)) await supported(cell, after);
      }
      await hands.settle().catch((error: unknown) => fail(origin, "settle", error));
      diff = diffStructure(structure, origin, hands.world, data);
      // A pass that did nothing at all: another would do the same.
      idle = work() === workBefore;
    }
    // What the bot dug only for its way, put back (w5c): before the exact states, so the blocks it
    // puts back are set exactly too. A cell the structure names is the build's.
    if (hands.putBack) {
      try {
        const named = (p: Vec3Like): boolean => {
          const l = inBox(p);
          return !!l && !isUnseen(structure.palette[structure.cells[cellIndex(structure.size, l.x, l.y, l.z)]]);
        };
        const back = await hands.putBack(named);
        if (back.put > 0 || back.left.length > 0) report.putBack = { put: back.put, left: back.left.length };
        for (const l of back.left) report.failures.push({ pos: l.pos, kind: "put back", why: `${l.was} dug on the way: ${l.why}` });
      } catch (error) {
        if (isStop(error)) throw error;
        report.failures.push({ pos: origin, kind: "put back", why: error instanceof Error ? error.message : String(error) });
      }
    }
    // Last: every placed block exactly as the structure says (w2b, the owner's rule).
    if (hands.exact) {
      try {
        report.exact = await hands.exact();
      } catch (error) {
        if (isStop(error)) throw error;
        report.failures.push({ pos: origin, kind: "exact", why: error instanceof Error ? error.message : String(error) });
      }
    }
  } catch (error) {
    if (!isStop(error)) throw error;
    const reason = options.signal?.reason ?? (error instanceof Error ? error.message : String(error));
    report.stopped = typeof reason === "string" ? reason : reason instanceof Error ? reason.message : "stopped";
    // Stopped from outside: what stands stays, the helpers and the bot come down (unless told to leave them).
    if ((options.onStop ?? "clean") === "clean") {
      try {
        await hands.abandon([...liveHelpers.values()]);
        liveHelpers.clear();
      } catch (cleanup) {
        report.failures.push({ pos: origin, kind: "abandon", why: cleanup instanceof Error ? cleanup.message : String(cleanup) });
      }
    }
    diff = diffStructure(structure, origin, hands.world, data);
  }

  /** Helper blocks taken down, the last placed first; one already gone is no failure. */
  async function takeDown(helpers: Vec3Like[]): Promise<void> {
    const order = [...helpers].reverse();
    for (const [i, p] of order.entries()) {
      stopped();
      if (!hands.isSolid(p)) {
        liveHelpers.delete(cellKey(p));
        continue;
      }
      try {
        await hands.dig(p, { mayFill, next: order.slice(i + 1, i + 13) });
        liveHelpers.delete(cellKey(p));
      } catch (error) {
        if (isStop(error)) throw error;
        report.failures.push({ pos: p, kind: "helper", why: `the helper block could not be taken down: ${error instanceof Error ? error.message : String(error)}` });
      }
    }
    helpers.length = 0;
  }

  /**
   * `after`: the floating cells that come next, so the hands may go up onto the build for them all.
   * The helpers come down again right after their block, the one next to it first (on a stop,
   * `abandon` takes them down).
   */
  /** The open cells under `pos` down to ground, bottom first: three at most, none the structure names (w25); null when it is no such hole. */
  function bedUnder(pos: Vec3Like): Vec3Like[] | null {
    const cells: Vec3Like[] = [];
    for (let d = 1; d <= 4; d++) {
      const p = { x: pos.x, y: pos.y - d, z: pos.z };
      if (hands.isSolid(p)) return cells.length > 0 ? cells.reverse() : null;
      const there = hands.world(p);
      const want = targetAt(p);
      if (d === 4 || there === null || !(isAir(there) || isReplaceable(there)) || (want && !isUnseen(want))) return null;
      cells.push(p);
    }
    return null;
  }

  async function supported(cell: DiffCell, after: Vec3Like[]): Promise<void> {
    if (falls(cell.target)) {
      // w25 (the village's roads, 2026-11-30): a falling block over a hole. The road's gravel was taken and the
      // ground under it dug out too, and the road's target names only what the road changed, not that ground:
      // "gravel would fall once its helper went" at (159..161, 63, 66), in every pass. A player fills the hole
      // first. So: ground from the bottom of the hole up, at most three deep, through cells the structure says
      // nothing of; it stays, and the block is set on it as on any ground.
      const bed = bedUnder(cell.pos);
      if (!bed) return fail(cell.pos, "support", new Error(`${cell.target.name} would fall once its helper went; nothing in the build holds it`));
      const ground = hands.helperItem();
      if (!ground) return fail(cell.pos, "support", new Error(`no ground carried (dirt, cobblestone, ...) to fill the hole under ${cell.target.name}`));
      try {
        for (const [i, p] of bed.entries()) {
          await hands.place(p, { name: ground, properties: {} }, ground, waysToPlace({ name: ground, properties: {} }, ground, data), { keepClear: [p, cell.pos], mayFill, next: [...bed.slice(i + 1), cell.pos, ...after] });
        }
        await placeOne(cell.pos, cell.target, after);
      } catch (error) {
        fail(cell.pos, "support", error);
      }
      return;
    }
    const items = Object.keys(placementOf(cell.target, data).items);
    // ct53 (the beach village, 2026-12-08): the helpers went up before anyone asked whether the
    // block they are for is carried. A builder short of planks, stairs and panes set two dirt
    // under each floating cell of a house, was told "no oak_planks carried" and dug them again:
    // 76 dirt set and 77 dug in four minutes, no block of the house. Asked first now, and the cell
    // is left as any other that lacks its block (its way in kept open, w2d).
    const lack = items.length === 1 ? (hands.lack?.(vesselOf(cell.target, data) ?? cell.target, items[0]) ?? null) : null;
    if (lack) {
      fail(cell.pos, "place", lack);
      lacks(cell.pos, items[0], lack);
      return;
    }
    const helper = hands.helperItem();
    if (!helper) return fail(cell.pos, "support", new Error("no helper blocks carried (dirt, cobblestone, ...)"));
    const sides = items.length === 1 ? sidesToPlace(vesselOf(cell.target, data) ?? cell.target, items[0], data, plain()) : [];
    if (sides.length === 0) return fail(cell.pos, "support", new Error(`no way to place ${cell.target.name} is known`));
    const line = supportChain(cell.pos, hands, mayFill, 8, sides);
    if (!line) return fail(cell.pos, "support", new Error(`no line of free cells within 8 from a block that stands to the ${sides.join(" or ")} of it`));
    const placed: Vec3Like[] = [];
    try {
      for (const [i, p] of line.entries()) {
        const next = [...line.slice(i + 1), cell.pos, ...after];
        await hands.place(p, { name: helper, properties: {} }, helper, waysToPlace({ name: helper, properties: {} }, helper, data), { keepClear: [p, cell.pos], mayFill, next });
        placed.push(p);
        liveHelpers.set(cellKey(p), p);
        report.helpers.placed++;
      }
      await placeOne(cell.pos, cell.target, after);
    } catch (error) {
      fail(cell.pos, "support", error);
    } finally {
      if (!options.signal?.aborted) await takeDown(placed);
    }
  }

  report.helpers.left = [...liveHelpers.values()];
  report.remaining = { ...diff.counts };
  report.matching = diff.matching;
  report.unknown = diff.unknown.length;
  report.seconds = (Date.now() - startedAt) / 1000;
  return report;
}

/** The report in a few lines, for a log or the model. */
export function describeBuild(r: BuildReport): string {
  const left = Object.entries(r.remaining).filter(([, n]) => n > 0).map(([k, n]) => `${k} ${n}`);
  const lines = [
    `${left.length === 0 ? "Built" : r.stopped ? `Stopped (${r.stopped})` : "Not finished"} in ${Math.round(r.seconds)} s over ${r.passes} pass${r.passes === 1 ? "" : "es"}: ${r.placed} placed (${r.retried} after a wrong first click), ${r.dug} dug, ${r.poured} poured, ${r.adjusted} set open or shut; ${r.matching} cells as wanted${r.exact ? `; ${r.exact} set to their exact state` : ""}.`
  ];
  if (left.length > 0) lines.push(`Left: ${left.join(", ")}${r.unknown > 0 ? `, ${r.unknown} cells not known` : ""}.`);
  if (r.helpers.placed > 0) lines.push(`Helper blocks for floating parts: ${r.helpers.placed}, ${r.helpers.left.length === 0 ? "all taken down" : `${r.helpers.left.length} still standing`}.`);
  if (r.putBack) lines.push(`Dug on the way and put back: ${r.putBack.put}${r.putBack.left > 0 ? `; ${r.putBack.left} not put back` : ""}.`);
  if (r.failures.length > 0) lines.push(`Problems (${r.failures.length}): ${r.failures.slice(0, 5).map((f) => `${f.kind} at (${f.pos.x}, ${f.pos.y}, ${f.pos.z}): ${f.why}`).join("; ")}${r.failures.length > 5 ? "; ..." : ""}`);
  return lines.join("\n");
}

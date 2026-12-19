import type { Vec3Like } from "../core/worldState";
import type { BlockData } from "./blockData";
import { compareForBuild, isAir, isFlowing, isLiquid, isReplaceable, isUnseen, type BlockState } from "./blockState";
import { placementOf, vesselOf } from "./materials";
import { eachCell, type Structure } from "./schematic";

/**
 * A structure laid over the world: what has to happen in every cell for the world to show it. The
 * structure's cell (0, 0, 0) sits at `origin`. The world is asked through a lookup, so the same
 * code runs on a bot's view (through its perception profile: what it has not seen comes back as
 * null) and in tests on a map.
 */

/** A block in the world, or null where it is not known (not loaded, or not seen). */
export type WorldLookup = (pos: Vec3Like) => BlockState | null;

export type CellAction =
  /** A block goes where there is air, liquid or a plant a block replaces. */
  | "place"
  /** Another block stands there: dig it, then place. */
  | "replace"
  /** The structure wants air where a block stands. */
  | "dig"
  /** The structure wants air where water or lava is: fill it, then dig the filler. */
  | "drain"
  /** The block is there, but a property set by use differs (a door to open or close). */
  | "adjust";

export interface DiffCell {
  /** In the world. */
  pos: Vec3Like;
  action: CellAction;
  /** What the structure wants, by its current name (an old name read as the new). */
  target: BlockState;
  world: BlockState;
}

export interface BuildDiff {
  origin: Vec3Like;
  size: Vec3Like;
  /** Cells where something has to happen, in the structure's order (bottom up). */
  cells: DiffCell[];
  /** Cells the world already shows as wanted. */
  matching: number;
  /** Cells where the world is not known: neither placed nor dug until it is. */
  unknown: Vec3Like[];
  /** Cells the structure leaves alone: unseen when it was captured, flowing liquid, the second half of a two-cell block. */
  ignored: number;
  counts: Record<CellAction, number>;
}

/**
 * ct6 (the town's run of 2026-12-01, the harvest hall of the farmers' quarter): a state as this
 * version can hold it. A draft named `oak_planks[half=lower]`; planks have no half. The diff took
 * the cell for a place (a property one side lacks is no difference), the hands took a plank out of
 * the inventory, and the server refused the state: "does not have property". One cell of 694 was
 * left, tried by builder after builder for six minutes each, and its district could not end. A
 * property the block does not have, or a value the property does not take, is dropped: what is
 * left is the block the draft named. An unknown block is left as it is (the bill names it).
 */
export function holdable(state: BlockState, data: BlockData): BlockState {
  const known = data.states(state.name);
  if (!known) return state;
  const entries = Object.entries(state.properties);
  // A property whose values this data does not list (a number's range) is taken as written.
  const kept = entries.filter(([key, value]) => known[key] !== undefined && (known[key]!.length === 0 || known[key]!.includes(value)));
  return kept.length === entries.length ? state : { name: state.name, properties: Object.fromEntries(kept) };
}

export function diffStructure(structure: Structure, origin: Vec3Like, world: WorldLookup, data: BlockData): BuildDiff {
  const cells: DiffCell[] = [];
  const unknown: Vec3Like[] = [];
  const counts: Record<CellAction, number> = { place: 0, replace: 0, dig: 0, drain: 0, adjust: 0 };
  let matching = 0;
  let ignored = 0;
  const add = (pos: Vec3Like, action: CellAction, target: BlockState, have: BlockState): void => {
    cells.push({ pos, action, target, world: have });
    counts[action]++;
  };
  for (const c of eachCell(structure)) {
    const pos = { x: origin.x + c.x, y: origin.y + c.y, z: origin.z + c.z };
    if (isUnseen(c.state) || isFlowing(c.state)) {
      ignored++;
      continue;
    }
    const current = data.current(c.state.name);
    const target: BlockState = holdable(current && current.name !== c.state.name ? { name: current.name, properties: c.state.properties } : c.state, data);
    const have = world(pos);
    if (!have) {
      unknown.push(pos);
      continue;
    }
    const compared = compareForBuild(target, have);
    if (compared === "same") {
      matching++;
      continue;
    }
    // The second half of a door or a bed comes with the first, and opens with it; its cell only has to be clear.
    if (placementOf(target, data).secondary) {
      if (compared === "soft" || isAir(have) || isReplaceable(have)) ignored++;
      else add(pos, isLiquid(have) ? "drain" : "dig", target, have);
      continue;
    }
    if (compared === "soft") {
      add(pos, "adjust", target, have);
      continue;
    }
    if (isAir(target)) {
      add(pos, isLiquid(have) ? "drain" : "dig", target, have);
      continue;
    }
    // ct47: the empty vessel of a filled one (a cauldron where a water cauldron is wanted) is not dug: it is filled.
    const vessel = vesselOf(target, data);
    add(pos, isAir(have) || isReplaceable(have) || (vessel !== null && have.name === vessel.name) ? "place" : "replace", target, have);
  }
  return { origin: { ...origin }, size: { ...structure.size }, cells, matching, unknown, ignored, counts };
}

/** The diff in one line, for a log or the model. */
export function describeDiff(diff: BuildDiff): string {
  const parts = (Object.entries(diff.counts) as Array<[CellAction, number]>).filter(([, n]) => n > 0).map(([a, n]) => `${a} ${n}`);
  const total = diff.size.x * diff.size.y * diff.size.z;
  return `${diff.size.x}x${diff.size.y}x${diff.size.z} at (${diff.origin.x}, ${diff.origin.y}, ${diff.origin.z}), ${total} cells: ${parts.length > 0 ? parts.join(", ") : "nothing to do"}; ${diff.matching} as wanted${diff.unknown.length > 0 ? `, ${diff.unknown.length} not known yet` : ""}${diff.ignored > 0 ? `, ${diff.ignored} left alone` : ""}.`;
}

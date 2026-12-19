import { matchesName } from "../core/conditions";
import type { BlockData } from "./blockData";
import { compareForBuild, type BlockState } from "./blockState";
import { CLOCKWISE, FACES, HORIZONTAL, OPPOSITE, axisOf, isHorizontal, type Face } from "./faces";

/**
 * What the game makes of a click with an item (round w2): the block and its state follow from
 * which face of which block was clicked, where on it, and where the player looks. That is how a
 * player orients a stair, a log, a torch or a sign, and it is all a bot can do too (the owner's
 * rule: only what a player can do). This file is the game's side as a model: `placedBy` predicts
 * a click, `waysToPlace` searches the clicks that give a wanted state. The body then finds where to
 * stand for one and checks what came out (src/body/buildHands.ts); a family the model gets wrong
 * is caught there and tried another way.
 */

export interface Click {
  /** From the cell to the block clicked: "down" is the block under the cell, whose top face is clicked. */
  toward: Face;
  /** How high on the clicked face, in the cell's own height: 0.25 low, 0.75 high; 0 or 1 on a top or bottom face. */
  hitY: number;
}

export interface Look {
  /** The cardinal the player faces. */
  horizontal: Face;
  /** The nearest of the six to its look, pitch included. */
  nearest: Face;
  /** A standing sign's or banner's rotation for this look (0 to 15). */
  rotation: number;
}

/** What a way to place needs from the look: only the parts the block's state depends on. */
export interface LookNeed {
  horizontal?: Face;
  nearest?: Face;
  rotation?: number;
}

export interface PlacingWay extends Click, LookNeed {
  /** Clicks on the block itself after the first, to grow it: a double slab, three candles. */
  more: number;
}

type Uses = { horizontal?: true; nearest?: true; rotation?: true };
type Predicted = { state: BlockState; uses: Uses } | null;

/** The face of the clicked block, as the game names it: its side towards the cell. */
const clickedFaceOf = (c: Click): Face => OPPOSITE[c.toward];
const upperHalf = (c: Click): boolean => c.hitY > 0.5;

const WALL_VARIANT: Array<[string, (item: string) => string]> = [
  ["torch", () => "wall_torch"],
  ["soul_torch", () => "soul_wall_torch"],
  ["redstone_torch", () => "redstone_wall_torch"],
  ["copper_torch", () => "copper_wall_torch"]
];
/** Blocks that face the player who places them (their front towards the eyes). */
const FACES_THE_PLAYER = [
  "furnace", "blast_furnace", "smoker", "chest", "trapped_chest", "ender_chest", "lectern", "loom", "stonecutter", "carved_pumpkin",
  "jack_o_lantern", "beehive", "bee_nest", "chiseled_bookshelf", "*_glazed_terracotta", "repeater", "comparator", "decorated_pot",
  "big_dripleaf", "small_dripleaf", "pink_petals", "wildflowers", "leaf_litter", "end_portal_frame", "*_shelf"
];
/** Blocks that face the way the player looks. */
const FACES_THE_LOOK = ["*_stairs", "*_door", "*_bed", "*_fence_gate", "campfire", "soul_campfire"];
/** Blocks whose front points back at the player along its whole look, up and down included. */
const FACE_BACK_ALONG_LOOK = ["piston", "sticky_piston", "dispenser", "dropper", "barrel", "crafter"];
/** Blocks that point out of the face they are placed against. */
const POINT_OUT = ["end_rod", "*lightning_rod", "amethyst_cluster", "*_amethyst_bud", "*shulker_box"];
const ATTACHED_BY_FACE = ["*_button", "lever", "grindstone"];
const matches = (patterns: string[], name: string): boolean => patterns.some((p) => matchesName(p, name));

/**
 * What a click with `item` makes, and what of the look it depended on; null when the click places
 * nothing this model knows (a torch on a ceiling, a ladder on the floor).
 */
export function placedBy(item: string, click: Click, look: Look, data: BlockData): Predicted {
  const face = clickedFaceOf(click);
  const side = isHorizontal(face);
  const states = data.states(item) ?? {};
  const has = (key: string): boolean => key in states;
  const state = (name: string, properties: Record<string, string> = {}, uses: Uses = {}): Predicted => ({ state: { name, properties }, uses });

  const wall = WALL_VARIANT.find(([standing]) => standing === item);
  if (wall) return face === "up" ? state(item) : side ? state(wall[1](item), { facing: face }) : null;
  if (item.endsWith("_sign") && !item.endsWith("_hanging_sign")) return face === "up" ? state(item, { rotation: String(look.rotation) }, { rotation: true }) : side ? state(item.replace(/_sign$/, "_wall_sign"), { facing: face }) : null;
  if (item.endsWith("_hanging_sign")) return face === "down" ? state(item, { rotation: String(look.rotation) }, { rotation: true }) : null;
  if (item.endsWith("_banner")) return face === "up" ? state(item, { rotation: String(look.rotation) }, { rotation: true }) : side ? state(item.replace(/_banner$/, "_wall_banner"), { facing: face }) : null;
  if (/_(head|skull)$/.test(item)) return face === "up" ? state(item, { rotation: String(look.rotation) }, { rotation: true }) : side ? state(item.replace(/_(head|skull)$/, "_wall_$1"), { facing: face }) : null;
  if (item.endsWith("_coral_fan")) return face === "up" ? state(item) : side ? state(item.replace(/_coral_fan$/, "_coral_wall_fan"), { facing: face }) : null;
  if (item === "ladder" || item === "tripwire_hook") return side ? state(item, { facing: face }) : null;
  if (matches(ATTACHED_BY_FACE, item)) return face === "up" ? state(item, { face: "floor", facing: look.horizontal }, { horizontal: true }) : face === "down" ? state(item, { face: "ceiling", facing: look.horizontal }, { horizontal: true }) : state(item, { face: "wall", facing: face });
  if (has("hanging")) return face === "down" ? state(item, { hanging: "true" }) : face === "up" ? state(item, { hanging: "false" }) : null;
  if (matches(POINT_OUT, item)) return state(item, { facing: face });
  if (item === "hopper") return state(item, { facing: face === "down" ? "down" : OPPOSITE[face] === "up" ? "down" : OPPOSITE[face] });
  if (item === "cocoa_beans") return side ? state("cocoa", { facing: OPPOSITE[face] }) : null;
  if (matches(FACE_BACK_ALONG_LOOK, item)) return state(item, { facing: OPPOSITE[look.nearest] }, { nearest: true });
  if (item === "observer") return state(item, { facing: look.nearest }, { nearest: true });
  if (item.endsWith("_slab")) return state(item, { type: face === "down" ? "top" : face === "up" ? "bottom" : upperHalf(click) ? "top" : "bottom" });
  if (item.endsWith("_trapdoor")) {
    return side ? state(item, { facing: face, half: upperHalf(click) ? "top" : "bottom", open: "false" }) : state(item, { facing: OPPOSITE[look.horizontal], half: face === "up" ? "bottom" : "top", open: "false" }, { horizontal: true });
  }
  if (item.endsWith("_stairs")) return state(item, { facing: look.horizontal, half: face === "down" || (side && upperHalf(click)) ? "top" : "bottom" }, { horizontal: true });
  if (item.endsWith("_door")) return state(item, { facing: look.horizontal, half: "lower", open: "false" }, { horizontal: true });
  if (item.endsWith("_bed")) return state(item, { facing: look.horizontal, part: "foot" }, { horizontal: true });
  if (item.endsWith("_fence_gate")) return state(item, { facing: look.horizontal, open: "false" }, { horizontal: true });
  if (matches(["anvil", "chipped_anvil", "damaged_anvil"], item)) return state(item, { facing: CLOCKWISE[look.horizontal] }, { horizontal: true });
  if (matches(FACES_THE_LOOK, item)) return state(item, { facing: look.horizontal }, { horizontal: true });
  if (matches(FACES_THE_PLAYER, item) && has("facing")) return state(item, { facing: OPPOSITE[look.horizontal] }, { horizontal: true });
  if (item === "glow_lichen" || item === "vine" || item === "sculk_vein" || item === "resin_clump") return item === "vine" && click.toward === "down" ? null : state(item, { [click.toward]: "true" });
  if (has("axis") && (states.axis ?? []).includes(axisOf(face))) return state(item, { axis: axisOf(face) });
  // Any other block with a horizontal facing: most of those face the player (a guess the body checks).
  if (has("facing") && (states.facing ?? []).every((f) => isHorizontal(f as Face))) return state(item, { facing: OPPOSITE[look.horizontal] }, { horizontal: true });
  return state(item);
}

/** Properties a count stacks into: a block of them is made by clicking the block itself again. */
const STACKS: Record<string, string> = { candles: "candles", pickles: "pickles", eggs: "eggs", layers: "layers", flower_amount: "flower_amount", segment_amount: "segment_amount" };

/** How many clicks more on the block itself a target needs after the first (a double slab: one more). */
export function moreClicks(target: BlockState): number {
  if (target.name.endsWith("_slab") && target.properties.type === "double") return 1;
  for (const key of Object.keys(STACKS)) if (target.properties[key] !== undefined) return Math.max(0, Number(target.properties[key]) - 1);
  return 0;
}

/** The first click's target: a double slab begins as a bottom one, three candles as one. */
function firstOf(target: BlockState): BlockState {
  const p = { ...target.properties };
  if (target.name.endsWith("_slab") && p.type === "double") p.type = "bottom";
  for (const key of Object.keys(STACKS)) if (p[key] !== undefined) p[key] = "1";
  return { name: target.name, properties: p };
}

const ROTATIONS = Array.from({ length: 16 }, (_, i) => i);
const DEFAULT_LOOK: Look = { horizontal: "north", nearest: "north", rotation: 0 };
const cache = new Map<string, PlacingWay[]>();

/**
 * Every way to place `target` from `item` that the model says gives it, most natural first: on the
 * block below, then against a side, then under a ceiling; each with what of the look it needs.
 * Only the parts of the look the block depends on are tried, and a state's ways are kept.
 */
export function waysToPlace(target: BlockState, item: string, data: BlockData): PlacingWay[] {
  const key = `${data.version}|${item}|${JSON.stringify(target)}`;
  const known = cache.get(key);
  if (known) return known;
  const first = firstOf(target);
  const more = moreClicks(target);
  const ways: PlacingWay[] = [];
  const order: Face[] = ["down", ...HORIZONTAL, "up"];
  const same = (a: Predicted, b: Predicted): boolean => JSON.stringify(a) === JSON.stringify(b);
  for (const toward of order) {
    // A side clicked low or high: two ways only when the height makes a difference (a stair, a slab);
    // else one, in the middle of the face, which is the easiest point to see.
    const split = isHorizontal(toward) && !same(placedBy(item, { toward, hitY: 0.25 }, DEFAULT_LOOK, data), placedBy(item, { toward, hitY: 0.75 }, DEFAULT_LOOK, data));
    const heights = isHorizontal(toward) ? (split ? [0.25, 0.75] : [0.5]) : [toward === "down" ? 0 : 1];
    for (const hitY of heights) {
      const click = { toward, hitY };
      const base = placedBy(item, click, DEFAULT_LOOK, data);
      if (!base) continue;
      const looks: Look[] = [];
      for (const horizontal of base.uses.horizontal ? HORIZONTAL : [DEFAULT_LOOK.horizontal]) {
        for (const nearest of base.uses.nearest ? FACES : [DEFAULT_LOOK.nearest]) {
          for (const rotation of base.uses.rotation ? ROTATIONS : [DEFAULT_LOOK.rotation]) looks.push({ horizontal, nearest, rotation });
        }
      }
      for (const look of looks) {
        const p = placedBy(item, click, look, data);
        if (!p || compareForBuild(first, p.state) === "different") continue;
        // w20: no click with the back to it. The face clicked is the one towards the cell, so the eyes look along
        // `toward`; a look that has to point the other way (a stair facing north against the block south of it)
        // is no way a player has. The town hall's lectern stair had a dirt south of it for its only block to click.
        if ((p.uses.horizontal && look.horizontal === OPPOSITE[toward]) || (p.uses.nearest && look.nearest === OPPOSITE[toward])) continue;
        ways.push({ toward, hitY, ...(p.uses.horizontal ? { horizontal: look.horizontal } : {}), ...(p.uses.nearest ? { nearest: look.nearest } : {}), ...(p.uses.rotation ? { rotation: look.rotation } : {}), more });
      }
    }
  }
  cache.set(key, ways);
  return ways;
}

/**
 * Blocks the hands do not set by command after a plain click (src/build/stateSetter.ts): a bed,
 * whose other half goes where the look points, and blocks with an item per face they cover (one
 * click and a command would make all faces of one item).
 */
const NOT_BY_COMMAND = ["*_bed", "vine", "glow_lichen", "sculk_vein", "resin_clump"];

/** Whether a plain click and then a command may give `target` (the owner's rule of 2026-11-18 evening). */
export function setsByCommand(target: BlockState): boolean {
  return !matches(NOT_BY_COMMAND, target.name);
}

/**
 * The sides of a cell (toward the block clicked) from which a click places `target`: with
 * `plain` (the hands set the state by command after a plain click), every side a click places the
 * item against at all, else only those whose click gives the state. w2d, settlement run 6: the
 * order waited for a block along a lying log's axis, which the hands never needed, so a rim of logs
 * along the walls and the whole ceiling on it counted as floating, each plank on a helper.
 */
export function sidesToPlace(target: BlockState, item: string, data: BlockData, plain: boolean): Face[] {
  const ways = plain && setsByCommand(target) && Object.keys(target.properties).length > 0 ? [...plainWays(target, item, data), ...waysToPlace(target, item, data)] : waysToPlace(target, item, data);
  return [...new Set(ways.map((w) => w.toward))];
}

const plainCache = new Map<string, PlacingWay[]>();

/**
 * Every click that places `item` at all, without a look it needs: on the block below, against a
 * side (low and high on the face), under a ceiling. The state comes out as it does and is then set
 * by command; a double slab or candles still take their clicks on the block itself.
 */
export function plainWays(target: BlockState, item: string, data: BlockData): PlacingWay[] {
  const key = `${data.version}|${item}|${JSON.stringify(target)}`;
  const known = plainCache.get(key);
  if (known) return known;
  const more = moreClicks(target);
  const ways: PlacingWay[] = [];
  for (const toward of ["down", ...HORIZONTAL, "up"] as Face[]) {
    // A side low and high: beside a bottom slab only the low half of its face is there to click
    // (w2b, the stone cottage's ridge: its middle slabs between slabs had "no block to click").
    for (const hitY of isHorizontal(toward) ? [0.25, 0.75] : [toward === "down" ? 0 : 1]) {
      const click = { toward, hitY };
      if (placedBy(item, click, DEFAULT_LOOK, data)) ways.push({ ...click, more });
    }
  }
  plainCache.set(key, ways);
  return ways;
}

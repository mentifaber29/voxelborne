import { matchesName } from "../core/conditions";
import type { Vec3Like } from "../core/worldState";
import type { BlockData } from "./blockData";
import { falls, isAir, isLiquid, type BlockState } from "./blockState";
import type { BuildDiff, DiffCell, WorldLookup } from "./diff";
import { DIRS, OPPOSITE, cellKey as key, isFace, plus, type Face } from "./faces";
import { placementOf } from "./materials";
import { sidesToPlace } from "./placing";

export type { Face } from "./faces";

/**
 * The order a survival player builds a diff in. A block can only be placed against a block that
 * stands (src/body/blocks.ts: "a solid block must touch that position"), a torch only on its wall,
 * sand only on something, a lantern only under its ceiling. So: first everything that goes (water
 * drained, then blocks dug from the top down, so nothing falls into a dug cell), then the blocks
 * from the bottom up, each once what holds it is there; liquids last (they would flow into the
 * cells still open), then doors opened or closed. A block that nothing ever holds needs a scaffold:
 * it is listed, not guessed at.
 */

export type StepKind = "drain" | "dig" | "place" | "pour" | "adjust";

export interface BuildStep {
  kind: StepKind;
  pos: Vec3Like;
  /** What the cell is to be (place, pour, adjust). */
  state?: BlockState;
  /** What placing uses up: two slabs for a double slab. */
  items?: Record<string, number>;
  /** Kept: a flint and steel for fire, a hoe for farmland. */
  tools?: string[];
  /** The block to click and the face of it toward the cell ("up": its top face). */
  against?: { pos: Vec3Like; face: Face };
}

export interface BuildOrder {
  steps: BuildStep[];
  /** Blocks that nothing in the build or the world holds up: a scaffold first, or the build floats there. */
  unsupported: DiffCell[];
  /** Cells not built, with why: an unknown block, one a survival player cannot have. */
  skipped: Array<{ cell: DiffCell; why: string }>;
}

/**
 * What has to stand next to a block before it can be placed: a solid block on one of these sides
 * ("solid"), anything at all there ("present": a cane on a cane, a vine under a vine), or a solid
 * block on any side ("any"). `sides` are the directions from the block to its support.
 */
type Need = { mode: "any"; prefer: Face[] } | { mode: "solid" | "present"; sides: Face[] };

const FLOOR_PRESENT = ["*_carpet", "*_candle", "candle", "*cake", "flower_pot", "potted_*", "*_sapling", "turtle_egg", "lily_pad", "wheat", "carrots", "potatoes", "beetroots", "*_stem", "torchflower_crop", "pitcher_crop", "sweet_berry_bush", "nether_wart"];
const STACKS = ["sugar_cane", "cactus", "bamboo", "bamboo_sapling", "kelp", "kelp_plant", "twisting_vines", "twisting_vines_plant", "seagrass", "tall_seagrass", "*_coral", "*_coral_fan", "sea_pickle"];
const HANGS = ["cave_vines", "cave_vines_plant", "weeping_vines", "weeping_vines_plant"];
const UNDER_CEILING = ["hanging_roots", "spore_blossom", "pale_hanging_moss"];
const POINTED = ["end_rod", "*lightning_rod", "amethyst_cluster", "*_amethyst_bud"];
const PER_FACE = new Set(["glow_lichen", "sculk_vein", "vine", "resin_clump"]);
/** Placed after every other block. */
const LAST = ["*_door", "*_fence_gate"];
const matches =(patterns: string[], name: string): boolean => patterns.some((p) => matchesName(p, name));

function needOf(state: BlockState, data: BlockData, plain: boolean): Need {
  const { name, properties: p } = state;
  const solid = (...sides: Face[]): Need => ({ mode: "solid", sides });
  const present = (...sides: Face[]): Need => ({ mode: "present", sides });
  const facing = isFace(p.facing) ? p.facing : null;
  if (p.face && facing) return p.face === "floor" ? solid("down") : p.face === "ceiling" ? solid("up") : solid(OPPOSITE[facing]);
  if (facing && (name === "ladder" || name === "tripwire_hook" || (name.includes("wall_") && !name.endsWith("_wall_hanging_sign")))) return solid(OPPOSITE[facing]);
  if (name === "cocoa" && facing) return solid(facing);
  if (facing && matches(POINTED, name)) return solid(OPPOSITE[facing]);
  // A lantern placed by a plain click and its state set after (w2b) goes on whichever of its floor
  // or its ceiling stands first: hung in a niche, it goes in before the ceiling closes the niche
  // (w2d, run 7's cottage-two: a lantern in a space one high, reached through the doorway only at
  // an angle a pillar beside it blocked, and no spot left once the ceiling stood).
  if (p.hanging !== undefined && plain && /lantern$/.test(name)) return solid(p.hanging === "true" ? "up" : "down", p.hanging === "true" ? "down" : "up");
  if (p.hanging !== undefined) return p.hanging === "true" ? solid("up") : solid("down");
  if (name === "pointed_dripstone") return p.vertical_direction === "down" ? present("up") : present("down");
  if (name === "bell") return p.attachment === "floor" ? solid("down") : p.attachment === "ceiling" ? solid("up") : { mode: "any", prefer: ["down", "north", "south", "east", "west", "up"] };
  if (name.endsWith("_hanging_sign") && !name.endsWith("_wall_hanging_sign")) return present("up");
  if (matches(HANGS, name)) return present("up");
  if (matches(UNDER_CEILING, name)) return solid("up");
  if (matches(STACKS, name)) return present("down");
  if (PER_FACE.has(name)) {
    const sides = (Object.keys(DIRS) as Face[]).filter((f) => p[f] === "true");
    if (sides.length > 0) return solid(...sides);
  }
  if (falls(state) || name.endsWith("_door")) return solid("down");
  if (matches(FLOOR_PRESENT, name)) return present("down");
  // Torches, standing signs and banners, flowers, rails, plates, wire: no collision box, on the floor.
  // A cobweb has none either, but hangs on whatever it is placed against.
  if (!data.isSolid(name) && name !== "cobweb") return solid("down");
  // The sides a click can give the wanted state from (src/build/placing.ts, which the body places
  // by): a log lying east-west only against a block east or west of it, a top half from above or
  // the upper half of a side. So the order waits for the very block the hands will click. With
  // `plain` (the hands set the state by command after any click, w2b), any side a click places the
  // item against at all.
  const items = Object.keys(placementOf(state, data).items);
  const sides = items.length === 1 ? sidesToPlace(state, items[0], data, plain) : [];
  if (sides.length > 0) return solid(...sides);
  return { mode: "any", prefer: ["down", "north", "south", "east", "west", "up"] };
}

/** Snake order inside a layer, to walk less: z rows, x forward and back by turns. */
function snake(origin: Vec3Like) {
  return (a: DiffCell, b: DiffCell): number => {
    const dz = a.pos.z - b.pos.z;
    if (dz !== 0) return dz;
    const forward = (a.pos.z - origin.z) % 2 === 0;
    return forward ? a.pos.x - b.pos.x : b.pos.x - a.pos.x;
  };
}

/**
 * Whether something in the world as it stands now holds a block at `pos` by the order's own rule
 * (w2d): the executor asks it for a floating cell once the cells before it are placed, so a row
 * of them needs a helper for its first cell only, and the next ones go against the one before.
 */
export function heldNow(pos: Vec3Like, target: BlockState, world: WorldLookup, data: BlockData, options: OrderOptions = {}): boolean {
  const need = needOf(target, data, options.plain === true);
  const sides = need.mode === "any" ? need.prefer : need.sides;
  return sides.some((side) => {
    const s = world(plus(pos, DIRS[side]));
    if (!s || isAir(s)) return false;
    return need.mode === "present" ? !isLiquid(s) || s.name === "water" : data.isSolid(s.name) && !isLiquid(s);
  });
}

export interface OrderOptions {
  /**
   * The hands place a block with states by a plain click from any side and set its state by command
   * after (w2b, the owner's rule): a block waits only for something to click, not for the side whose
   * click gives the state.
   */
  plain?: boolean;
}

export function buildOrder(diff: BuildDiff, world: WorldLookup, data: BlockData, options: OrderOptions = {}): BuildOrder {
  const plain = options.plain === true;
  const steps: BuildStep[] = [];
  const unsupported: DiffCell[] = [];
  const skipped: BuildOrder["skipped"] = [];
  const order = snake(diff.origin);
  const topDown = (a: DiffCell, b: DiffCell): number => b.pos.y - a.pos.y || order(a, b);

  // 1. What goes: water first (it would run into the cells dug next to it), then blocks from the top.
  const cleared = new Set<string>();
  const drains = diff.cells.filter((c) => c.action === "drain").sort(topDown);
  const digs = diff.cells.filter((c) => c.action === "dig" || c.action === "replace").sort(topDown);
  for (const c of drains) steps.push({ kind: "drain", pos: c.pos });
  for (const c of digs) steps.push({ kind: "dig", pos: c.pos });
  for (const c of [...drains, ...digs]) cleared.add(key(c.pos));

  // 2. The blocks, bottom up, each once what holds it stands.
  const placed = new Map<string, BlockState>();
  const standing = (pos: Vec3Like): BlockState | null => placed.get(key(pos)) ?? (cleared.has(key(pos)) ? { name: "air", properties: {} } : world(pos));
  const holds = (pos: Vec3Like, mode: "solid" | "present"): boolean => {
    const s = standing(pos);
    if (!s || isAir(s)) return false;
    return mode === "present" ? !isLiquid(s) || s.name === "water" : data.isSolid(s.name) && !isLiquid(s);
  };
  const pours: DiffCell[] = [];
  const blocks: Array<{ cell: DiffCell; need: Need; placement: ReturnType<typeof placementOf> }> = [];
  for (const cell of diff.cells) {
    if (cell.action !== "place" && cell.action !== "replace") continue;
    const placement = placementOf(cell.target, data);
    if (placement.unknown) {
      skipped.push({ cell, why: `${cell.target.name} is not a block of Minecraft ${data.version}` });
      continue;
    }
    if (placement.obtain === "unobtainable") {
      skipped.push({ cell, why: `${cell.target.name} cannot be had in survival` });
      continue;
    }
    const hasItems = Object.keys(placement.items).length > 0 || placement.tools.length > 0;
    if (placement.liquid) pours.push(cell);
    if (hasItems) blocks.push({ cell, need: needOf(cell.target, data, plain), placement });
  }
  const supportOf = (cell: DiffCell, need: Need): BuildStep["against"] | null => {
    const sides = need.mode === "any" ? need.prefer : need.sides;
    const mode = need.mode === "present" ? "present" : "solid";
    for (const side of sides) {
      const at = plus(cell.pos, DIRS[side]);
      if (holds(at, mode)) return { pos: at, face: OPPOSITE[side] };
    }
    return null;
  };
  // Doors and gates last: until they stand, their openings are the way in and out (a closed door
  // is a wall to the pathfinder), and nobody is walled in behind one.
  const late = blocks.filter((b) => LAST.some((p) => matchesName(p, b.cell.target.name)));
  const byLayer = new Map<number, typeof blocks>();
  for (const b of blocks) if (!late.includes(b)) byLayer.set(b.cell.pos.y, [...(byLayer.get(b.cell.pos.y) ?? []), b]);
  const settle = (queue: typeof blocks): typeof blocks => {
    for (;;) {
      const left: typeof blocks = [];
      for (const b of queue) {
        const against = supportOf(b.cell, b.need);
        if (!against) {
          left.push(b);
          continue;
        }
        placed.set(key(b.cell.pos), b.cell.target);
        steps.push({ kind: "place", pos: b.cell.pos, state: b.cell.target, items: b.placement.items, ...(b.placement.tools.length > 0 ? { tools: b.placement.tools } : {}), against });
      }
      if (left.length === queue.length) return left;
      queue = left;
    }
  };
  // A block left over in its layer (a lantern under a ceiling still to come) is tried again in each layer above.
  let carried: typeof blocks = [];
  for (const y of [...byLayer.keys()].sort((a, b) => a - b)) {
    carried = settle([...carried, ...(byLayer.get(y) ?? []).sort((a, b) => order(a.cell, b.cell))]);
  }
  carried = settle(carried);
  unsupported.push(...settle([...carried, ...late.sort((a, b) => a.cell.pos.y - b.cell.pos.y || order(a.cell, b.cell))]).map((b) => b.cell));

  // 3. Liquids, bottom up; 4. doors and gates set as wanted.
  for (const c of pours.sort((a, b) => a.pos.y - b.pos.y || order(a, b))) steps.push({ kind: "pour", pos: c.pos, state: c.target });
  for (const c of diff.cells.filter((x) => x.action === "adjust").sort((a, b) => a.pos.y - b.pos.y || order(a, b))) steps.push({ kind: "adjust", pos: c.pos, state: c.target });
  return { steps, unsupported, skipped };
}

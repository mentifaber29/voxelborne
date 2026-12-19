// site4 (docs/phases/site4.md), the owner's word of 2026-12-10, after Dieter took 27 logs out of the beach village's houses
// with mc.collect('*_log', 24): "how do I handle it, then, so that he does not destroy houses I personally built myself
// either? ... not prefer (but not simply block it completely either? when, for example, wood is needed in a shaft, wreck or
// village, that should be possible after all)", and "see to it that the tree detection has no unwanted side effects, such
// as that he can no longer mine wood in the nether".
//
// No code knows a house a player built: to the body it is blocks, as a village's house and a wreck are. What a tree has and a
// building never has is its crown as the world grew it. The game marks leaves: every leaf a tree grows is `persistent=false`,
// every leaf a hand sets is `persistent=true` (it would rot away otherwise). A Nether fungus has no leaves: its crown is wart
// blocks and shroomlights (nether_wart_block, warped_wart_block), a huge mushroom's its caps. What a building has and a tree
// never has is what a hand makes beside its logs: planks and what is made of them, glass, a door, a torch, wool. A log is a
// building's when it has the second and not the first; with neither (a stump, a fallen log, a test's column of logs on stone,
// a tree of leaves a hand set) it is taken as before site4: the rule leaves what it cannot tell alone.
//
// The rule (treeLogKnobs):
//   - collect: mc.collect takes a tree's logs only and says how many of a building's it left and where the nearest is; the
//     model takes those deliberately with mc.mine at their place (a wreck, a ruin), or goes to the trees.
//   - fell: w15's felling of the rest of a trunk follows a tree's log only: a house's post is not taken whole with its beam.
//   - walk (walkOn.ts): a walk's plan digs a building's wood (planks, stairs, a log lying, a door, wool, ...) only where no
//     way round is near: a cost, not a ban, so that a mineshaft and a village stay passable.
//
// What the check reads (treeLog): the log's column up and down through logs of its kind (fellTree.ts trunkColumn, gaps of a
// walk's digs included), then from the column's top through the logs of its kind that touch it, upwards and sideways (an
// acacia's or a cherry's bend, a big oak's branch, a 2x2 trunk past a creaking heart, a house's beams), at most TREE_LOGS of
// them. A crown cell beside any of them: a tree. Else a block a hand makes beside any (BY_HAND; not one the bot set itself,
// placed.ts: its table beside the tree it cut): a building's. A stripped log never grows: a building's.
//
// Known limits: a house whose beam a tree's own leaves touch counts as a tree, and so does a cabin of logs alone with nothing
// made by a hand at its logs (both as before site4).
import { Vec3 } from "vec3";
import { isTrunk, trunkColumn } from "./fellTree";

export const treeLogKnobs = {
  /** Off: mc.collect takes every log it finds, a house's too (the line before site4). */
  collect: true,
  /** Off: a building's log mined is felled as a trunk too (w15's line). */
  fell: true,
  /** Off: a walk digs a building's wood as cheaply as any block (the line before site4). */
  walk: true
};

/** What the check asks of a cell: its name and, for leaves, whether a hand set them. Null: the client does not hold it. */
export type CellLook = (p: Vec3) => { name: string; persistent?: boolean } | null;

/** The crowns that are no leaves: a Nether fungus's (wart blocks, its lights), a huge mushroom's caps. */
const CROWN_BLOCKS: ReadonlySet<string> = new Set(["nether_wart_block", "warped_wart_block", "shroomlight", "red_mushroom_block", "brown_mushroom_block"]);

/** The most logs walked from a column's top in search of its crown: a pale oak's 2x2 past a creaking heart, a jungle giant's branches. */
export const TREE_LOGS = 64;
/** How far from the log the way to the crown may lead sideways: an acacia's bend, a big oak's branch. */
const SIDEWAYS = 6;

/** Whether a cell is a crown as the world grew it: a leaf no hand set, a fungus's wart block or light. Null: not known. */
export function crownCell(cell: { name: string; persistent?: boolean } | null): boolean | null {
  if (!cell) return null;
  if (cell.name.endsWith("_leaves")) return cell.persistent !== true;
  return CROWN_BLOCKS.has(cell.name);
}

/** A log of a trunk's kind, the ones the rule is about: logs, Nether stems and the huge mushroom's stem, stripped or not. */
export function isLogKind(name: string): boolean {
  return isTrunk(name) || /^stripped_[a-z_]+_(log|stem)$/.test(name);
}

const SIDES = [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1), new Vec3(0, 1, 0), new Vec3(0, -1, 0)];
const key = (p: Vec3): string => `${p.x},${p.y},${p.z}`;

/**
 * Whether the log at `at` is a tree's ("tree") or a building's ("built"); null when the cell holds no log at all. `seen` keeps
 * the answers of one search (mc.collect asks for many logs of the same trunks): every log on the way gets the answer.
 */
export function treeLog(look: CellLook, at: Vec3, seen?: Map<string, "tree" | "built">, own?: (p: Vec3) => boolean): "tree" | "built" | null {
  const here = look(at);
  if (!here || !isLogKind(here.name)) return null;
  const known = seen?.get(key(at));
  if (known) return known;
  if (here.name.startsWith("stripped_")) {
    seen?.set(key(at), "built");
    return "built";
  }
  const kind = here.name;
  const nameAt = (p: Vec3): string | null => look(p)?.name ?? null;
  const column = trunkColumn(nameAt, at, kind);
  const walked: Vec3[] = [...column];
  const crownBeside = (p: Vec3): boolean => SIDES.some((side) => crownCell(look(p.plus(side))) === true);
  let answer: "tree" | "built" | null = null;
  const top = column.at(-1) ?? at;
  // The column's top and the logs of its kind that go on from it, upwards and sideways, never below the top's level less one.
  const queue = [top];
  const met = new Set([key(top)]);
  for (let i = 0; i < queue.length && i < TREE_LOGS; i++) {
    const p = queue[i]!;
    if (crownBeside(p)) {
      answer = "tree";
      break;
    }
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dy = 0; dy <= 1; dy++) {
          const n = p.offset(dx, dy, dz);
          if (met.has(key(n)) || n.y < top.y - 1 || Math.abs(n.x - at.x) > SIDEWAYS || Math.abs(n.z - at.z) > SIDEWAYS) continue;
          met.add(key(n));
          if (nameAt(n) === kind) {
            queue.push(n);
            walked.push(n);
          }
        }
      }
    }
  }
  // No crown: a building's where a hand made something beside its logs; with nothing either way as before site4, a tree's.
  if (answer === null) {
    const handMade = (p: Vec3): boolean => {
      const c = look(p);
      return c !== null && byHand(c.name) && !(own?.(p) ?? false);
    };
    answer = walked.some((p) => SIDES.some((side) => handMade(p.plus(side)))) ? "built" : "tree";
  }
  if (seen) for (const p of walked) if (!seen.has(key(p))) seen.set(key(p), answer);
  seen?.set(key(at), answer);
  return answer;
}

/**
 * What a hand makes and a tree never has beside it (site4): a building's wood (BUILT_WOOD), glass, a light, a ladder, a
 * chest and its kin, a carpet that is no moss. Leaves a hand set are not among them: a test's tree and a player's garden have
 * them as a house does not.
 */
const BY_HAND = /^(?:(?:[a-z_]+_)?glass(?:_pane)?|tinted_glass|(?:soul_|redstone_)?(?:wall_)?torch|(?:soul_)?lantern|ladder|chest|trapped_chest|barrel|furnace|smoker|blast_furnace|(?!moss_|pale_moss_)[a-z_]+_carpet)$/;

/** Whether a block is one a hand makes (site4): what tells a building's log from a tree's where no crown does. */
export function byHand(name: string): boolean {
  return BY_HAND.test(name) || BUILT_WOOD.test(name);
}

/** What the check reads from a bot's world: the block's name and its leaves' mark. */
export function lookOf(blockAt: (p: Vec3) => { name: string; getProperties?: () => Record<string, unknown> } | null): CellLook {
  return (p) => {
    const b = blockAt(p);
    if (!b) return null;
    if (!b.name.endsWith("_leaves")) return { name: b.name };
    const persistent = b.getProperties?.().persistent;
    return { name: b.name, persistent: persistent === true || persistent === "true" };
  };
}

/** The words of mc.collect's not_found for the logs it left out (site4): how many, the nearest, and what to do instead. */
export function builtLogsWords(count: number, nearest: Vec3Like | null): string {
  if (count === 0) return "";
  const where = nearest ? ` (the nearest at (${nearest.x}, ${nearest.y}, ${nearest.z}))` : "";
  return `; ${count} log${count === 1 ? "" : "s"} left out as a building's, not a tree's (planks, glass or the like beside ${count === 1 ? "it" : "them"} and no crown of a tree: a house, a village's, a wreck's)${where}: a player's house stays standing; get logs from trees, or mine one of a wreck or a ruin with mc.mine at its place`;
}

type Vec3Like = { x: number; y: number; z: number };

/**
 * walk: a building's wood that a walk's plan digs only where no way round is near (walkOn.ts). Names alone: planks and what is
 * made of them, stripped logs and bark blocks, wool, a bed, a bookshelf, a crafting table (no carpet: moss grows as one). A log
 * lying (axis x or z) is asked apart.
 */
const BUILT_WOOD = /^(?:(?:oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|pale_oak|bamboo|crimson|warped)_(?:planks|stairs|slab|fence|fence_gate|door|trapdoor)|bamboo_mosaic(?:_stairs|_slab)?|stripped_[a-z_]+_(?:log|wood|stem|hyphae)|[a-z_]+_wood|[a-z_]+_wool|bookshelf|chiseled_bookshelf|crafting_table|[a-z_]+_bed)$/;

/** Whether a walk's plan should rather go round the block than dig it (site4): a building's wood, or a log that lies. */
export function builtWood(name: string, axis?: unknown): boolean {
  if (BUILT_WOOD.test(name)) return true;
  return isTrunk(name) && !name.endsWith("_stem") && (axis === "x" || axis === "z");
}

/** As many blocks' worth of way as one dig of a building's wood costs a walk's plan: a house is walked round, a shaft passed. */
export const BUILT_WOOD_COST = 20;

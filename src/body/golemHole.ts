// Round golem1 (docs/phases/golem1.md), the pure half of golemFight.ts: where the hole can be dug that a golem which strikes back
// is fought from. One wide and two deep: the bot's head is 0.2 under the floor the golem stands on, and the golem's blow reaches
// to the sides of its body only (its attack box is its own box, 0.83 wider on the four sides and no higher or lower: read in the
// game's code). So no column round the hole may be lower than its rim: from there the box would reach the bot. A column that is
// higher does no harm (a golem on it stands above the bot; measured as the stand "rim"), as long as enough of them are level for
// the golem to get to the rim.
import type { GolemCell, GolemCellKind, GolemKindAt } from "./golemPlan";

export interface HolePlan {
  /** The two blocks to dig, the upper first. */
  dig: [GolemCell, GolemCell];
  /** Where the bot stands in it. */
  bottom: GolemCell;
  /** Where it is dug from. */
  beside: GolemCell;
}

/** How far from the golem, across: near enough to run back to, far enough to be dug and to be in before it. */
export const HOLE_FROM_GOLEM = { min: 5.5, best: 7.5, max: 12 };
/** Of the 8 columns round the hole, how many are level with its rim at the least. */
export const LEVEL_ROUND = 5;
const HOLE_WITHIN = 12;
const HOLE_LEVELS = 3;
const SIDES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
] as const;
const open = (k: GolemCellKind): boolean => k === "air" || k === "clear";

/** Whether a hole can be dug under `top` (the open cell over it), and from where. */
export function holeAt(kindAt: GolemKindAt, top: GolemCell): HolePlan | null {
  const cell = (dx: number, dy: number, dz: number): GolemCell => ({ x: top.x + dx, y: top.y + dy, z: top.z + dz });
  // Dug already (a call that was cut): open cells are as good as full ones.
  for (const down of [-1, -2]) {
    const k = kindAt(cell(0, down, 0));
    if (k !== "full" && k !== "air") return null;
    for (const [dx, dz] of SIDES) if (kindAt(cell(dx, down, dz)) !== "full") return null;
  }
  if (kindAt(cell(0, -3, 0)) !== "full") return null;
  const level = (dx: number, dz: number): boolean => [0, 1, 2].every((up) => open(kindAt(cell(dx, up, dz))));
  if (!level(0, 0)) return null;
  let levelRound = 0;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      if (dx === 0 && dz === 0) continue;
      if (kindAt(cell(dx, -1, dz)) !== "full") return null;
      if (level(dx, dz)) levelRound++;
      else if (kindAt(cell(dx, 0, dz)) !== "full") return null;
    }
  }
  const beside = SIDES.find(([dx, dz]) => level(dx, dz));
  if (!beside || levelRound < LEVEL_ROUND) return null;
  return { dig: [cell(0, -1, 0), cell(0, -2, 0)], bottom: cell(0, -2, 0), beside: cell(beside[0], 0, beside[1]) };
}

/** The places for the hole, the best first: about 7 from the golem, and near the bot. */
export function planHole(kindAt: GolemKindAt, asked: { from: GolemCell; golem: { x: number; y: number; z: number } }): HolePlan[] {
  const found: Array<{ plan: HolePlan; cost: number }> = [];
  const { from, golem } = asked;
  for (let dx = -HOLE_WITHIN; dx <= HOLE_WITHIN; dx++) {
    for (let dz = -HOLE_WITHIN; dz <= HOLE_WITHIN; dz++) {
      for (let dy = -HOLE_LEVELS; dy <= HOLE_LEVELS; dy++) {
        const top = { x: from.x + dx, y: from.y + dy, z: from.z + dz };
        const off = Math.hypot(top.x + 0.5 - golem.x, top.z + 0.5 - golem.z);
        if (off < HOLE_FROM_GOLEM.min || off > HOLE_FROM_GOLEM.max || Math.abs(top.y - golem.y) > 1.5) continue;
        const plan = holeAt(kindAt, top);
        if (plan) found.push({ plan, cost: Math.abs(off - HOLE_FROM_GOLEM.best) * 2 + Math.hypot(dx, dy, dz) });
      }
    }
  }
  return found.sort((a, b) => a.cost - b.cost).map((f) => f.plan);
}

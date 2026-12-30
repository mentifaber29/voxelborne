// Round golem1 (docs/phases/golem1.md), the pure half of golemBuild.ts: where an iron golem can be built, in what order, and what
// is missing for it.
//
// What the 1.21.11 game takes for one (read in its code, measured in golemBuildGolem1.itest.ts): a T of four iron blocks with a
// carved pumpkin or a jack o'lantern over its middle, and AIR in the four cells beside the head and beside the foot (short grass
// or a snow layer there is no air). The head is what makes it: the moment one comes into its cell the T is looked for, so it goes
// last; a pumpkin that stands there and is carved in place with shears counts as one that comes in. The T may stand, hang or LIE,
// whichever way it faces. The golem comes out where the foot was.
//
// So the bot lays it flat on the ground: every block goes on the floor's top, which a player beside it sees and reaches (a T that
// stands has its head's place 2 up, on a face no player on the ground sees), and nothing has to be climbed. In the bot's view:
//
//      . F .        F the foot (the golem comes out here), A B A the arms and the body, H the head, "." air
//      A B A
//      . H .
//        S          S where the bot stands, 3 cells from the foot
//
// The blocks go from the far end to the near one, so that none stands in the line to the next.

export interface GolemCell {
  x: number;
  y: number;
  z: number;
}

/**
 * A cell as the plan reads it: air; a plant or a snow layer (dug away first); a full block; an iron block or a pumpkin that stands
 * there (a build that was cut goes on); anything else (water, lava, a slab, a block that is not loaded).
 */
export type GolemCellKind = "air" | "clear" | "full" | "iron" | "pumpkin" | "other";
export type GolemKindAt = (c: GolemCell) => GolemCellKind;

export interface GolemPlan {
  foot: GolemCell;
  body: GolemCell;
  arms: [GolemCell, GolemCell];
  head: GolemCell;
  /** The four cells beside the foot and the head: air, or no golem comes out. */
  beside: GolemCell[];
  stand: GolemCell;
  /** The iron blocks' cells in the order they are set, those that stand already left out. */
  iron: GolemCell[];
  /** Plants and snow to be dug away first. */
  clear: GolemCell[];
  /** A pumpkin, not carved, stands in the head's cell. */
  pumpkinSet: boolean;
}

/** How far from the bot a place is looked for, across and up or down. */
export const GOLEM_WITHIN = 10;
export const GOLEM_LEVELS = 3;
/** A golem is 2.7 high and 1.4 wide: open cells over the ground it comes out on, round its foot. */
export const GOLEM_HIGH = 3;

const DIRECTIONS = [
  { x: 1, z: 0 },
  { x: -1, z: 0 },
  { x: 0, z: 1 },
  { x: 0, z: -1 }
] as const;

const at = (c: GolemCell, d: { x: number; z: number }, along: number, s: { x: number; z: number }, side: number, up = 0): GolemCell => ({
  x: c.x + d.x * along + s.x * side,
  y: c.y + up,
  z: c.z + d.z * along + s.z * side
});
const open = (k: GolemCellKind): boolean => k === "air" || k === "clear";

/** The plan with the golem's foot at `foot` and its head in direction `d`, or why there is none. */
export function planAt(kindAt: GolemKindAt, foot: GolemCell, d: { x: number; z: number }): GolemPlan | { why: string } {
  const s = { x: -d.z, z: d.x };
  const say = (c: GolemCell): string => `(${c.x}, ${c.y}, ${c.z})`;
  const ironCells = [foot, at(foot, d, 1, s, -1), at(foot, d, 1, s, 1), at(foot, d, 1, s, 0)];
  const head = at(foot, d, 2, s, 0);
  const airCells = [at(foot, d, 0, s, -1), at(foot, d, 0, s, 1), at(foot, d, 2, s, -1), at(foot, d, 2, s, 1)];
  const clear: GolemCell[] = [];
  const iron: GolemCell[] = [];
  for (const c of [...ironCells, head, ...airCells]) {
    if (kindAt({ ...c, y: c.y - 1 }) !== "full") return { why: `no full block under ${say(c)}` };
  }
  for (const c of ironCells) {
    const k = kindAt(c);
    if (k === "iron") continue;
    if (!open(k)) return { why: `${say(c)} is not free` };
    iron.push(c);
    if (k === "clear") clear.push(c);
  }
  const headKind = kindAt(head);
  // A pumpkin counts only beside iron that stands: a build of the bot's that was cut, not one that grew there.
  const pumpkinSet = headKind === "pumpkin" && iron.length < ironCells.length;
  if (!pumpkinSet && !open(headKind)) return { why: `${say(head)} is not free` };
  for (const c of [head, ...airCells]) {
    const k = kindAt(c);
    if (c !== head && !open(k)) return { why: `${say(c)} is not free` };
    if (k === "clear") clear.push(c);
  }
  // The golem's own room: the 3 x 3 columns round its foot, but for the blocks of the T, which are gone when it is there.
  for (let along = -1; along <= 1; along++) {
    for (let side = -1; side <= 1; side++) {
      for (let up = along === -1 ? 0 : 1; up < GOLEM_HIGH; up++) {
        const c = at(foot, d, along, s, side, up);
        if (!open(kindAt(c))) return { why: `no room for the golem, 3 high and 3 wide, at ${say(c)}` };
      }
    }
  }
  // golem1b: nor anything over the head's row, which the bot looks across at the T (leaves there hid the ground of an arm).
  for (let side = -1; side <= 1; side++) {
    const c = at(foot, d, 2, s, side, 1);
    if (!open(kindAt(c))) return { why: `no sight of the ground past ${say(c)}` };
  }
  const stand = [0, -1, 1].map((side) => at(foot, d, 3, s, side)).find((c) => open(kindAt(c)) && open(kindAt({ ...c, y: c.y + 1 })) && kindAt({ ...c, y: c.y - 1 }) === "full");
  if (!stand) return { why: `nowhere to stand beside the head at ${say(head)}` };
  return { foot, body: ironCells[3], arms: [ironCells[1], ironCells[2]], head, beside: airCells, stand, iron, clear, pumpkinSet };
}

export interface GolemPlaceAsked {
  /** The bot's feet. */
  from: GolemCell;
  /** The cell the golem is to come out on; absent: the nearest place with the room. */
  foot?: GolemCell;
}

/** The places for a golem, the best first: a build begun there first, then the shortest walk and the least to clear away. */
export function planGolem(kindAt: GolemKindAt, asked: GolemPlaceAsked): { plans: GolemPlan[]; why: string } {
  const plans: Array<{ plan: GolemPlan; cost: number }> = [];
  let why = "";
  const tryFoot = (foot: GolemCell): void => {
    for (const d of DIRECTIONS) {
      const plan = planAt(kindAt, foot, d);
      if ("why" in plan) {
        why ||= plan.why;
        continue;
      }
      const walk = Math.hypot(plan.stand.x - asked.from.x, plan.stand.y - asked.from.y, plan.stand.z - asked.from.z);
      plans.push({ plan, cost: walk + plan.clear.length - (4 - plan.iron.length + (plan.pumpkinSet ? 1 : 0)) * 20 });
    }
  };
  if (asked.foot) tryFoot(asked.foot);
  else {
    for (let dx = -GOLEM_WITHIN; dx <= GOLEM_WITHIN; dx++) {
      for (let dz = -GOLEM_WITHIN; dz <= GOLEM_WITHIN; dz++) {
        for (let dy = -GOLEM_LEVELS; dy <= GOLEM_LEVELS; dy++) {
          const foot = { x: asked.from.x + dx, y: asked.from.y + dy, z: asked.from.z + dz };
          // Cheap first: a floor and a free cell over it.
          if (kindAt({ ...foot, y: foot.y - 1 }) !== "full" || kindAt(foot) === "full") continue;
          tryFoot(foot);
        }
      }
    }
  }
  plans.sort((a, b) => a.cost - b.cost);
  return { plans: plans.map((p) => p.plan), why: plans.length ? "" : why || "no level floor of full blocks" };
}

export const GOLEM_IRON = 4;
const INGOTS_A_BLOCK = 9;

export interface GolemNeeds {
  /** Iron blocks to be crafted first. */
  craft: number;
  /** What makes it: a head carried, or a pumpkin set (or standing) and carved in place with shears. */
  head: "carved_pumpkin" | "jack_o_lantern" | "shears";
  /** What is short, by item; empty: everything is there. */
  missing: Record<string, number>;
}

/** What a golem of `ironShort` more blocks asks of what is carried (pure). */
export function golemNeeds(carried: Record<string, number>, ironShort = GOLEM_IRON, pumpkinSet = false): GolemNeeds {
  const missing: Record<string, number> = {};
  const craft = Math.max(0, ironShort - (carried.iron_block ?? 0));
  const ingots = craft * INGOTS_A_BLOCK - (carried.iron_ingot ?? 0);
  if (ingots > 0) missing.iron_ingot = ingots;
  if (pumpkinSet) {
    if (!carried.shears) missing.shears = 1;
    return { craft, head: "shears", missing };
  }
  if (carried.carved_pumpkin) return { craft, head: "carved_pumpkin", missing };
  if (carried.jack_o_lantern) return { craft, head: "jack_o_lantern", missing };
  if (!carried.pumpkin) missing.pumpkin = 1;
  if (!carried.shears) missing.shears = 1;
  return { craft, head: "shears", missing };
}

/** An iron golem's full health, and what one ingot gives back. */
export const GOLEM_HEALTH = 100;
export const INGOT_HEALS = 25;

/** How cracked a golem looks to a player (0: whole, 1: under three quarters of its health, 2: under half, 3: under a quarter). */
export function golemCracks(health: number): 0 | 1 | 2 | 3 {
  const f = health / GOLEM_HEALTH;
  return f < 0.25 ? 3 : f < 0.5 ? 2 : f < 0.75 ? 1 : 0;
}

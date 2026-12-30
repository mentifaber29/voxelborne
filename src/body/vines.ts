// Round 19f2 (docs/phases/19f2.md): vines in a walk as the game has them. The owner's yes (2026-12-04) to 19f's open point 2, a
// round of its own on vines. z19d-s5 (the line e8efd24d, server 5) stood twice in a jungle on its way to its smoker, each time with
// no key held, then the model cut 18 vines in three programs of its own:
//   366.06 min (-6029.5, 73, 10192.5): goTo (-6122, 10004) "no progress for 12 s", 3 wedged replans; a vine column beside it;
//   366.69 min (-6041.5, 73, 10173.5) on a bush's leaves: goTo (-6050, 10170) the same, the feet and the head in vines' cells.
//
// What the game has (1.21.11): a vine has no collision, and it is #climbable. The game's climb test asks the block at the feet's
// cell; in one the speed across is clamped to 0.15 a tick each way, the fall to 0.15, and after the move a wall met
// (a collision sideways) or the jump key held climbs at 0.2 a tick (16w). prismarine's ladder rule is the
// same for vine. A player walks through vines (slowly), drops through them (slowly), and climbs them when he pushes against a
// block or holds the jump key in one.
//
// What the bot had: mineflayer-pathfinder plans a vine's cell as air (its climbables are the ladder alone: `vine` is commented out
// in its Movements). Its plan can hold a move that a body passing a vine cannot make, and its own simulation of the next move (the
// same physics: canStraightLine, canSprintJump, canWalkJump) then finds none that reaches the node: it holds no key, plans the same
// again after its 3.5 s, nav.ts's wedged watch puts it on its cell's middle three times, and the stuck watch ends the walk. On the
// real place laid in server 5's world (vines19f2.itest.ts) both stands came again, the run's own words:
//   bush  a parkour jump planned from the feet's vine cell over 4 to a cocoa pod, vines in the cells it flies over: in one the
//         speed across is 0.15, and the jump falls short (the simulation never lands);
//   edge  a diagonal step north-west past a leaf block's corner at the head's height, the other side a vine column, a leaf block
//         over the target's head: the box meets the corner, its feet in the vine climb, and the head no longer fits under the
//         target's ceiling. Without that leaf, without the corner's leaf or without the vines over the feet's cell the step goes.
//
// Here, behind vineKnobs, over the plugin's moves (noClimbTraps, after every other wrapper of the movements' getNeighbors):
//   jumps    no parkour jump with a vine in a column it flies over (not the take-off's, not the landing's) at the feet's height
//            or one over (jumpThroughVine);
//   corners  no diagonal step past a solid corner whose other side is a vine column (the feet's height and the head's) under a
//            block over the target's head (diagonalCornerInVine). Two straight moves go round it.
// Every other move by a vine (the walk through one, the drop and the step up, a jump from or into one, a diagonal out of one) stays
// as the plugin plans it. The rules are drawn from the moves themselves, each walked alone from rest with the plugin's own key
// decision over prismarine's physics on the real place (vines19f2.series.ts): of its 3,075 diagonals and 170 jumps with a vine in
// their cells that go, these take out 4 and 80; of the 11 and 4 that vines stop, 9 and 3, the run's two among them. Off: the
// line's plans, unchanged.
//
// Round 19f3 (docs/phases/19f3.md): the owner's word (2026-12-04) on 19f2's open points 1 and 4.
//   1. Weeping, twisting and cave vines are taken in like vines (plants): CLIMB_PLANTS holds 16w's six beside the vine, and the
//      rules above read all seven. Twisting vines grow in the warped forest, where the pearl hunt goes.
//   4. He should be allowed and able to climb vines; it should not be barred; only carefully, so that he does not fall when he
//      does it (climb).
// What the plugin had: it plans a climb up a ladder alone (its getMoveUp: a node whose feet's cell is in its `climbables` goes
// one up with no block placed; `vine` is commented out of that set). A vine column was no way up: a walk to a cliff's top beside
// one towered, dug stairs or went round. The body's physics climbs every one of the seven as the game does (prismarine: ladder
// and vine; 16w: the six), and the plugin walks such a climb with its own key decision: forward, and the jump key that climbs in
// a climbable (canWalkJump), over the same physics.
// Here, behind vineKnobs.climb:
//   the climb plants are the plugin's climbables (its getMoveUp climbs them, the rest of its moves as before);
//   from a node the body holds on a plant (hangingNode: no floor under the feet, the feet's cell or the one under them a climb
//   plant) no move that the body cannot make, or makes only now and then, from a hold (hangingMoveRefused): none that digs or
//   places (the plugin digs and places only with the body on the ground: from a hold it never begins, the body slides down, and
//   after its 3.5 s it plans the same again: a climb and a slide over and over that the stuck watch counts as progress), no
//   parkour jump (a jump takes off from the ground: in a climbable the jump key climbs) and no diagonal step level or up (the
//   plugin counts the hold reached a block early, and the box meets the corner beside the column or leaves the plants beside it).
//   Walked from the column's foot with the plugin's own key decision over the body's physics (vines19f3.series.ts), on z19d-s5's
//   jungle and z13c-s3's warped forest: of the parkour jumps 110 of 528 and 117 of 208 stand still and 24 and 1 fall, of the
//   diagonals 95 of 419 and 38 of 78 stand still; the rest go, and the plan takes the climb's top, a step out or a drop instead.
//   Kept: the climb, the step and the jump up straight onto a block beside (the box pushes against it and climbs), a drop or a
//   diagonal down off the column, the way down in it: of those 1 in 200 stands still (the diagonal down: 5 of 773, 11 of 185);
//   no plan ends at a hold (endsOffHolds, over the plugin's A*: a goal reached by range in the column, as a branch's leaves one
//   off the column's top, ends at the stand beside it): the plugin counts the hold reached a block or two under it, stops all
//   keys at the plan's end, and the body slides down the plants (the trunk's first drill: 15 down to the column's foot, again
//   after each plan, until "no progress for 12 s");
//   a plan cut short (the search's slice, its time out) loses the holds at its end.
// And the walk's fall watch (nav.ts watchWalkFall) counts a body in a climb plant as standing, as the game counts no fall there
// (a climbable cell resets the fall's distance): a slide down a column read as a fall ended the walk "fell 15 blocks".
// Off: the plugin's climbables (the ladder) and every move from a hold as it plans it.
//
// Round 19f4 (docs/phases/19f4.md): the owner's word (2026-12-04, his questions 78 to 80 on 19f3's open points 1, 6, 7).
//   78 (hold): when a walk stops mid-climb (its stop, a reflex's cut, the program's end), the bot holds on as a player does
//      (sneak in a climbable holds the body: the game's and prismarine's rule) until the next move. 19f3's trunkstop slid 10
//      down the column to its foot, unhurt, with every key let go. climbControl: sneak held while the body is in a climb cell
//      over no floor (gripWanted) with no movement key held and no planned way under way; let go when a key is pressed, a way is
//      planned, or the body leaves the climb cell. At a column's foot (the cell under the feet a block) it slides the last block.
//      Armed by a walk only (the plugin's way steered in the climb cell): a climb by keys or a fall into the plants is left as it was.
//   79 (descend): long columns of climb plants are climbed down too, not only drops of up to 4 (the plugin's getMoveDown lands
//      on a block within maxDropDown). From a node over a climb plant the move one down into it (the climb down), and from a
//      stand the step straight onto a hold beside it (a column's top or side, where the plugin plans a block placed under the
//      cell): descentMoves. The care stays: from a hold the moves 19f3 refuses are refused, no plan ends at a hold, and the
//      column's foot or a drop the plugin plans (4 at most) ends the way down. The walk of it (climbControl's descentKeys,
//      over the plugin's keys): the step onto the column crouched to the rim and let go there, slow, so the body drops into
//      the one-wide column and not across it (a walk's speed there drifts 1.5 across); in the column no key: it slides.
//   80 (ladders): the ladder is a climb cell of the care too: no plan ends at a ladder hold, from one no move the body cannot
//      make (hangingMoveRefused; a ladder under the feet no floor, though the plugin reads it as a block), the walk's fall
//      watch counts a body on one as standing, and the hold above holds on one. Not climbed down (the owner's 79 names vine
//      columns): its own question.
//   guard (19f3's open point 9, needed by 79): the lava guard counts no fall in a climbable, as the game resets the fall's
//      distance there (lavaGuard.ts trackFall, followWay): a climb down a column of 17 read as a fall of 17 at its foot.
//
// Round 19f5 (docs/phases/19f5.md): the owner's word (2026-12-05) on 19f4's question 126: yes, ladders are climbed down too.
//   The plan had the way down a ladder before this round (19f4's open point 4 read it wrong): the plugin reads the ladder as a
//   block (physical, its box the thin slab at the wall), so its getMoveDown from a cell over a ladder lands on the ladder under
//   it, one cell down, and its drop from a stand beside lands in the ladder's top cell; its postProcessPath aims a ladder node
//   with a lower next at its own cell's middle. The walk did not go down as a player does (vines19f5.itest.ts, server 11):
//   ladderDown  in the column the plugin presses forward and sprint at a target straight under, its look turned by a few
//               hundredths each tick, and the box meets the ladder or the shaft's wall, which climbs (a collision sideways in a
//               climbable: 0.2 up): in a shaft 12 and 24 deep and a mine's shaft 16 deep, 24 to 47 ticks climbed and the walk a
//               third slower; in memory some walks climb at the top for good. Now descentKeys' column phase reads the ladder
//               too (descentColumns): in a ladder's column with the next target straight under, no key at all, and the body
//               slides at the game's 0.15 a tick (a ladder under the feet no floor, as 19f4's care reads it). The step onto a
//               ladder stays the plugin's (no crouched creep: a ladder's top is a box the body stands on, and sneak keeps a
//               body on any box it stands on). And the step off a ladder onto a landing beside and down (the plan's drop from
//               its last ladder node, which the plugin counts reached up to a block over it, and steps off from there: a fall
//               of 3.4 in memory, 4 on the walls, one hurt in four): no key, a slide on down the ladder, while the landing is
//               over 3 under the feet (LADDER_SAFE_DROP); then the plugin's step with its jump let go (a jump in a climbable
//               climbs: the first fix probe's 0.44 up off the wall's ladder and a fall of 5.19).
//   ladderStep  on a ladder down an open wall, the step guard (nav.ts keepStepsOnTheirLanding) held the step off the rim into
//               the ladder: its stepLanding read a body in a ladder as still falling at the end of its look ("misses"), every
//               tick, until the wedged watch put the body over the ladder's cell (2 to 3 s). Now stepLanding counts the fall
//               from the last tick in a ladder, as the game does (ladderCatchesStep), and a body still in one at the look's end
//               lands: the guard's one-tick step at the rim drops the body into the ladder, slow, and it stays in the column.
//   holdClutch  with the body's own moves (setupNavigation) the walls' plans left the ladder 4 over the floor by 10j's clutch
//               drop (clutchDrop.ts: a block placed in the fall onto the floor, a fall of 3 on it), every arm; its block is the
//               catch's (catchDropsWithABlock), which arms with the body on the ground at the take-off only, and a body in a
//               ladder hangs: no block, a fall of 4 (line) to 5.2 (2 hurt). Now noClimbTraps refuses a clutch drop from a hold
//               (hangingNode) as it refuses a dig or a placing there: the plan goes down to 3 over the floor and drops 3.
// VINES=off starts a process with every knob off (a drill's line arm); VINES19F4_KNOBS=off with 19f4's four off (and 19f5's);
// VINES19F5_KNOBS=off with 19f5's off (19f4 as merged).
//
// Round 21d (docs/phases/21d.md, vineFight.ts): the owner's word (2026-12-06) after z21b clung in twisting vines in an enderman
// fight: in the Nether, and generally on the ground, the vine moves do not apply, holding sneak there makes no sense; in an
// enderman fight he leaves the vines. The hold (78) yields to a melee fight's reaction in the Nether and to an enderman fight
// anywhere where the slide down the plants ends safe (vineFightKnobs.hold, holdYields); the rest is vineFight.ts's.
//
// Round ladder1 (docs/phases/ladder1.md): a walk at a ladder's foot. The owner's word (2026-12-19) to creep1's finding: in the
// stronghold at (-12880, -6528) a walk that began in a ladder's lowest cell stood there with no key held until "no progress for
// 12 s", every time. Both halves are the same thing: a push against a block climbs in a climbable, on its floor too.
//   ladderCorner  the plan's first step was a diagonal out of the ladder's cell past the corner of the wall it hangs on. The box
//               meets the corner and the body climbs; the cell beside it, through which the box has to pass, is two high there (a
//               loft round the ladder's hole), and 0.2 up its lid holds the body in the ladder's column: it climbs to the loft.
//               None of the plugin's simulations reaches the step, so it holds no key, and it plans the same again. In memory
//               (ladder1.test.ts) it is this and nothing else: the own column open over the head, the corner solid, the free
//               side's lid at two. Such a diagonal is taken out (cornerOffClimb), and two straight steps go round the corner.
//   ladderFoot  the plugin aims a node in a ladder's cell at the top of the ladder's block: a block over the floor and 0.2 toward
//               the wall. Walked past or into from beside, the body steers into the thin slab's edge and stands there (7 of 25
//               starts), or climbs over a block up first (18 of 25). The node of a ladder's foot (a floor under it) is aimed at
//               its floor, in the middle of what the slab leaves free (ladderFootNodes, each plan as path_update tells it, as
//               doorWalk.ts makes its door nodes plain).
// LADDER1=off starts a process with both off.

import type { Bot } from "mineflayer";
import type { Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { CLIMBABLE_ADDED } from "./blockSpeed";
import { holdYields } from "./vineFight";

// The plugin's A* (its getPathTo and its own searches make one), for endsOffHolds.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const AStar = require("mineflayer-pathfinder/lib/astar") as { prototype: { compute(): Planned } };
// 19f4: the plugin's own move (its hash is what the A* keys a node by), for descentMoves.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const PluginMove = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number, toBreak?: unknown[], toPlace?: unknown[], parkour?: boolean) => Node;
type Planned = { status: string; path: Point[] };

const OFF = (process.env.VINES ?? "on").trim().toLowerCase() === "off";
/** 19f4: VINES19F4_KNOBS=off starts a process with 19f4's four knobs off (19f3 as merged): a neighbour drill's line arm. */
const OFF_19F4 = OFF || (process.env.VINES19F4_KNOBS ?? "on").trim().toLowerCase() === "off";
/** 19f5: VINES19F5_KNOBS=off starts a process with 19f5's three knobs off (19f4 as merged): a neighbour drill's line arm. */
const OFF_19F5 = OFF_19F4 || (process.env.VINES19F5_KNOBS ?? "on").trim().toLowerCase() === "off";

/** ladder1: LADDER1=off starts a process with its two knobs off (the line). */
const OFF_LADDER1 = OFF || (process.env.LADDER1 ?? "on").trim().toLowerCase() === "off";
export const vineKnobs = {
  /** No parkour jump with a vine in a column it flies over. */
  jumps: !OFF,
  /** No diagonal step past a solid corner with a vine column on its other side and a block over the target's head. */
  corners: !OFF,
  /** 19f3: the weeping, twisting and cave vines read as vines by every rule here (CLIMB_PLANTS), not the vine alone. */
  plants: !OFF,
  /** 19f3: a column of climb plants a way up for the walk (the plugin's climbables), no move from a hold the body cannot make. */
  climb: !OFF,
  /** 19f4 (78): after a walk in a climb cell over no floor, with no key held and no way under way, the body holds on (sneak): climbControl. */
  hold: !OFF_19F4,
  /** 19f4 (79): a column of climb plants a way down too: the climb down a cell at a time and the step onto a hold (descentMoves). */
  descend: !OFF_19F4,
  /** 19f4 (80): the ladder a climb cell of the care (hangingNode, the plan's end, the fall watch, the hold), not of the climb down. */
  ladders: !OFF_19F4,
  /** 19f4 (19f3's open point 9): the lava guard counts no fall in a climbable, as the game (lavaGuard.ts climbResets). */
  guard: !OFF_19F4,
  /** 19f5 (126): the climb down's column phase (descentKeys: no key, a slide) in a ladder's column too, not the plants' alone. */
  ladderDown: !OFF_19F5,
  /** 19f5 (126): the step guard (nav.ts stepLanding) counts the fall from the last tick in a ladder, as the game: a step into one lands. */
  ladderStep: !OFF_19F5,
  /** 19f5 (126): no clutch drop (clutchDrop.ts, 10j) from a hold the body hangs at: its block is the catch's, which arms on the ground only. */
  holdClutch: !OFF_19F5,
  /** ladder1: no diagonal step out of a climb cell past a solid corner where the cell beside it has its lid two over the floor (cornerOffClimb). */
  ladderCorner: !OFF_LADDER1,
  /** ladder1: a plan's node in a ladder's foot aimed at its floor beside the slab, not at the top of the ladder's block (ladderFootNodes). */
  ladderFoot: !OFF_LADDER1
};

/**
 * The climbable plants the plugin plans as air: the vine of 19f2's case and (19f3, the owner's word) 16w's weeping, twisting and
 * cave vines with their plants (blockSpeed.ts CLIMBABLE_ADDED), which the body's physics climbs the same way.
 */
export const CLIMB_PLANTS: readonly string[] = ["vine", ...CLIMBABLE_ADDED];

/** The plants the knobs read now: CLIMB_PLANTS with `plants` on, else 19f2's vine alone. */
export function climbPlants(): readonly string[] {
  return vineKnobs.plants ? CLIMB_PLANTS : ["vine"];
}

/**
 * 19f4: the climb cells of the care (a hold, the plan's end, the fall watch, the hold on): the climb plants with `climb` on
 * (19f3), the ladder with `ladders` on (80). Not scaffolding: sneak in it goes down, the game's own rule.
 */
export function climbCells(): readonly string[] {
  return [...(vineKnobs.climb ? climbPlants() : []), ...(vineKnobs.ladders ? ["ladder"] : [])];
}

/**
 * 19f5: the climb cells whose column the walk's climb down slides down with no key (descentKeys' column phase): the climb plants,
 * and the ladder with `ladderDown` on (126). The step onto a column (the crouched creep) reads the plants alone.
 */
export function descentColumns(): readonly string[] {
  return [...climbPlants(), ...(vineKnobs.ladderDown ? ["ladder"] : [])];
}

/**
 * 19f4 (pure): whether a body there holds on (78): its feet's cell a climb cell, the cell under it no floor (a slide would go on
 * past it: at a column's foot, over a block, it slides the last block onto the floor; a ladder under is no floor, its thin box at
 * the wall), not on the ground, not in a liquid. `under` the block under the feet (its name and box).
 */
export function gripWanted(feet: string | undefined, under: { name?: string; boundingBox?: string } | null | undefined, onGround: boolean, inLiquid: boolean, cells: readonly string[] = climbCells()): boolean {
  const floor = under?.boundingBox === "block" && !cells.includes(under.name ?? "");
  return feet !== undefined && cells.includes(feet) && !floor && !onGround && !inLiquid;
}

export interface Point {
  x: number;
  y: number;
  z: number;
}

/**
 * A parkour jump from the feet cell `node` to the feet cell `landing` (along one axis) flies through a vine (pure): the cells of the
 * columns between the take-off's and the landing's, from the lower of the two feet cells to one over the take-off's (the feet rise
 * 1.25 in the jump). The take-off's and the landing's own columns do not count: a jump from a vine or into one goes. The first
 * such cell, else null.
 */
export function jumpThroughVine(isVine: (p: Vec3) => boolean, node: Point, landing: Point): Vec3 | null {
  const sx = Math.sign(landing.x - node.x);
  const sz = Math.sign(landing.z - node.z);
  const length = Math.max(Math.abs(landing.x - node.x), Math.abs(landing.z - node.z));
  const lo = Math.min(node.y, landing.y);
  const hi = node.y + 1;
  for (let k = 1; k < length; k++) {
    for (let y = lo; y <= hi; y++) {
      const c = new Vec3(node.x + sx * k, y, node.z + sz * k);
      if (isVine(c)) return c;
    }
  }
  return null;
}

/**
 * A diagonal step from the feet cell `node` along `dir` (one across, one along) to the feet height `nextY` that a vine climbs out
 * of the way (pure): a block over the target's head (the target's feet cell + 2), a corner on one side (a side cell, node +
 * (dir.x, 0) or node + (0, dir.z), that stops the body at the heights the box passes it: the lower feet cell to the higher head
 * cell), and on the other side a vine at a feet height with a vine over it. The box slides along the corner into the other side's
 * cell, the feet there climb, and the head meets the target's ceiling. Blocks the step digs (`toBreak`) count as gone. The vine's
 * cell, else null.
 */
export function diagonalCornerInVine(
  isVine: (p: Vec3) => boolean,
  blocked: (p: Vec3) => boolean,
  node: Point,
  dir: { x: number; z: number },
  nextY: number,
  toBreak: ReadonlyArray<Point> = []
): Vec3 | null {
  const lo = Math.min(node.y, nextY);
  const feetHi = Math.max(node.y, nextY);
  const sides: Array<[number, number]> = [
    [dir.x, 0],
    [0, dir.z]
  ];
  const dug = new Set(toBreak.map((b) => `${b.x},${b.y},${b.z}`));
  const solid = (p: Vec3): boolean => !dug.has(`${p.x},${p.y},${p.z}`) && blocked(p);
  let ceiling: boolean | undefined;
  for (let s = 0; s < 2; s++) {
    // The vine column first (a state id read), then the target's ceiling and the corner (the plugin's blocks).
    const [bx, bz] = sides[1 - s];
    let vine: Vec3 | null = null;
    for (let y = lo; y <= feetHi && !vine; y++) {
      const c = new Vec3(node.x + bx, y, node.z + bz);
      if (isVine(c) && isVine(new Vec3(c.x, y + 1, c.z))) vine = c;
    }
    if (!vine) continue;
    ceiling ??= solid(new Vec3(node.x + dir.x, nextY + 2, node.z + dir.z));
    if (!ceiling) return null;
    const [ax, az] = sides[s];
    for (let y = lo; y <= feetHi + 1; y++) if (solid(new Vec3(node.x + ax, y, node.z + az))) return vine;
  }
  return null;
}

/**
 * ladder1: a diagonal step from the climb cell `node` along `dir` that the climb stops (pure): a corner on one side (a side cell
 * that stops the body at its feet or its head), over which the box climbs as it pushes past, the own column open two over the feet
 * (it can climb) and the other side, through which the box passes, with a block there: 0.2 up the lid holds the body in the
 * column, and it climbs on. `solid` a block that stops the body and is no climb cell (a ladder over the feet is no lid). Blocks
 * the step digs (`toBreak`) count as gone. The corner's cell, else null.
 */
export function cornerOffClimb(isCell: (p: Vec3) => boolean, solid: (p: Vec3) => boolean, node: Point, dir: { x: number; z: number }, toBreak: ReadonlyArray<Point> = []): Vec3 | null {
  if (!isCell(new Vec3(node.x, node.y, node.z))) return null;
  const dug = new Set(toBreak.map((b) => `${b.x},${b.y},${b.z}`));
  const stops = (p: Vec3): boolean => !dug.has(`${p.x},${p.y},${p.z}`) && solid(p);
  if (stops(new Vec3(node.x, node.y + 2, node.z))) return null;
  const sides = [new Vec3(node.x + dir.x, node.y, node.z), new Vec3(node.x, node.y, node.z + dir.z)];
  for (let s = 0; s < 2; s++) {
    if (!stops(sides[1 - s].offset(0, 2, 0))) continue;
    for (const c of [sides[s], sides[s].offset(0, 1, 0)]) if (stops(c)) return c;
  }
  return null;
}

/**
 * ladder1: the nodes of a plan that stand in a ladder's foot (its lowest cell, a block under it), aimed at the floor there, at the
 * middle of what the ladder's slab leaves free (besideSlab; the cell's own middle is 0.01 off the slab's edge, along which the body
 * then slides for seconds). Pure but for the nodes it moves; how many. The plugin's own aim there (its postProcessPath) is the top
 * of the ladder's block: a block over the floor, off the middle toward the ladder's wall. Read off that aim: a node with no work,
 * at the height over a ladder's cell that stands on a block, off the cell's middle. A node at the middle is the way down's (the
 * plugin's own aim with a lower next), and over a ladder of one block alone the aim is the one for standing on its top too: both
 * are left.
 */
export function ladderFootNodes(path: Array<Point & { toBreak?: ArrayLike<unknown>; toPlace?: ArrayLike<unknown> }>, blockAt: (cell: Vec3) => { name: string; boundingBox?: string; shapes?: number[][] } | null): number {
  let n = 0;
  for (const node of path) {
    if ((node.toBreak?.length ?? 0) > 0 || (node.toPlace?.length ?? 0) > 0) break;
    const cell = new Vec3(Math.floor(node.x), node.y - 1, Math.floor(node.z));
    if (!Number.isInteger(node.y) || (node.x === cell.x + 0.5 && node.z === cell.z + 0.5)) continue;
    const ladder = blockAt(cell);
    if (ladder?.name !== "ladder" || blockAt(cell.offset(0, 1, 0))?.name !== "ladder") continue;
    const under = blockAt(cell.offset(0, -1, 0));
    if (under?.boundingBox !== "block" || under.name === "ladder") continue;
    const [x0, , z0, x1, , z1] = ladder.shapes?.[0] ?? [0, 0, 0, 1, 1, 1];
    node.x = cell.x + besideSlab(x0, x1);
    node.y = cell.y;
    node.z = cell.z + besideSlab(z0, z1);
    n += 1;
  }
  return n;
}

/** ladder1: the middle, along one axis of a cell, of what the ladder's slab from `lo` to `hi` leaves free (its whole width: the cell's middle). */
const besideSlab = (lo: number, hi: number): number => (lo > 0 ? lo / 2 : hi < 1 ? (1 + hi) / 2 : 0.5);

const footNodesOf = new WeakSet<object>();

/** ladder1: each plan the plugin makes (path_update: it walks the array it emits, the same nodes) with its ladder's foot aimed at the floor (ladderFootNodes). Once a bot. */
export function aimAtLadderFeet(bot: Bot): void {
  if (footNodesOf.has(bot)) return;
  footNodesOf.add(bot);
  bot.on("path_update" as never, ((results: { path?: Point[] } | undefined) => {
    if (vineKnobs.ladderFoot && results?.path?.length) ladderFootNodes(results.path, (cell) => bot.blockAt(cell));
  }) as never);
}

/**
 * 19f3: a node the body holds on a climb plant (pure): no floor under its feet (the cell under them stops nothing), its feet not in
 * a liquid, and its feet's cell or the one under them a plant (in the column, or one over its top, where the climb ends).
 */
export function hangingNode(isPlant: (p: Vec3) => boolean, blocked: (p: Vec3) => boolean, liquid: (p: Vec3) => boolean, node: Point): boolean {
  const feet = new Vec3(node.x, node.y, node.z);
  const under = feet.offset(0, -1, 0);
  if (!isPlant(feet) && !isPlant(under)) return false;
  return !blocked(under) && !liquid(feet);
}

/**
 * 19f3: why a planned move from a node the body holds on a climb plant (hangingNode) is one the body cannot make from there, or
 * makes only now and then (pure): "work" it digs or places (the plugin digs and places only with the body on the ground), "jump" a
 * parkour jump (a jump takes off from the ground: in a climbable the jump key climbs; a quarter to a half stand still), "diagonal" a
 * diagonal step level or up (the plugin counts the hold reached a block under the node: from there the box meets the corner beside
 * the column or leaves the plants; a quarter to a half stand still). vines19f3.series.ts walks every one.
 * Null: the climb, a straight step or jump up onto a block beside, a drop, a diagonal down, the way down.
 */
export function hangingMoveRefused(node: Point, next: Point & { parkour?: boolean; toBreak?: ArrayLike<unknown>; toPlace?: ArrayLike<unknown> }): "work" | "jump" | "diagonal" | null {
  if ((next.toBreak?.length ?? 0) > 0 || (next.toPlace?.length ?? 0) > 0) return "work";
  if (next.parkour) return "jump";
  if (Math.abs(next.x - node.x) === 1 && Math.abs(next.z - node.z) === 1 && next.y >= node.y) return "diagonal";
  return null;
}

type Node = Point & { parkour?: boolean; toBreak?: Point[]; toPlace?: unknown[]; remainingBlocks?: number; hash?: string; clutch?: Point };
type Cell = { physical?: boolean; liquid?: boolean; safe?: boolean; position?: Vec3 };
type Self = {
  getNeighbors(node: Node): Node[];
  getBlock(pos: Point, dx: number, dy: number, dz: number): Cell;
  exclusionStep(block: Cell): number;
  climbables: Set<number>;
  endRefused?: (node: Point) => boolean;
};

const CARDINALS: ReadonlyArray<{ x: number; z: number }> = [
  { x: -1, z: 0 },
  { x: 1, z: 0 },
  { x: 0, z: -1 },
  { x: 0, z: 1 }
];

/**
 * 19f4 (79): the moves down a column of climb plants that the plugin does not plan (its getMoveDown lands on a block within
 * maxDropDown, its getMoveForward places a block under a cell over a plant):
 *   the climb down: from a node over a climb plant (the cell under the feet one, the feet's not a liquid) one down into it;
 *   the step onto a hold: from a stand (`hanging` false), one straight across onto a hold (hangingNode: a column's top or its
 *   side), the feet's and the head's cells open (safe: nothing dug), nothing placed.
 * Each costs a step (1) and the step rules of its cells (the movements' exclusionStep: lava under, the void's edge, ...): none
 * past 100. A move the plugin plans already to the same cell with nothing dug or placed is not doubled. `isPlant` reads the
 * climb plants (not the ladder: the owner's 79 names vine columns).
 */
export function descentMoves(self: Self, node: Node, neighbors: readonly Node[], isPlant: (p: Vec3) => boolean, blocked: (p: Vec3) => boolean, liquid: (p: Vec3) => boolean, hanging: boolean): Node[] {
  const out: Node[] = [];
  const planned = (x: number, y: number, z: number): boolean => neighbors.some((n) => n.x === x && n.y === y && n.z === z && (n.toBreak?.length ?? 0) === 0 && (n.toPlace?.length ?? 0) === 0);
  const remaining = node.remainingBlocks ?? 0;
  const under = self.getBlock(node, 0, -1, 0);
  if (under.position && under.safe && isPlant(under.position) && !self.getBlock(node, 0, 0, 0).liquid && !planned(node.x, node.y - 1, node.z)) {
    const cost = 1 + self.exclusionStep(under);
    if (cost <= 100) out.push(new PluginMove(node.x, node.y - 1, node.z, remaining, cost, [], []));
  }
  if (hanging) return out;
  for (const dir of CARDINALS) {
    const target = { x: node.x + dir.x, y: node.y, z: node.z + dir.z };
    if (!hangingNode(isPlant, blocked, liquid, target) || planned(target.x, target.y, target.z)) continue;
    const feet = self.getBlock(node, dir.x, 0, dir.z);
    const head = self.getBlock(node, dir.x, 1, dir.z);
    if (!feet.safe || !head.safe) continue;
    const cost = 1 + self.exclusionStep(feet) + self.exclusionStep(head);
    if (cost <= 100) out.push(new PluginMove(target.x, target.y, target.z, remaining, cost, [], []));
  }
  return out;
}

let endsHeld = false;

/**
 * 19f3: the plugin's A* asks its movements' `endRefused` (where the movements have one) before it ends a plan at a node: a goal
 * reached at a refused node does not end the search, which goes on to the next node that reaches it; a plan cut short (not
 * "success": the search's slice, its time out, no path) loses the refused nodes at its end. Once a process, over the prototype;
 * movements without the hook plan as before.
 */
export function endsOffHolds(): void {
  if (endsHeld) return;
  endsHeld = true;
  const compute = AStar.prototype.compute;
  AStar.prototype.compute = function (this: { movements?: Self; goal: { isEnd(n: Point): boolean }; endsOff?: boolean }): Planned {
    const refused = this.movements?.endRefused;
    if (typeof refused !== "function") return compute.call(this);
    if (!this.endsOff) {
      const goal = this.goal;
      const movements = this.movements;
      this.goal = Object.create(goal, { isEnd: { value: (n: Point): boolean => goal.isEnd(n) && !refused.call(movements, n) } }) as typeof goal;
      this.endsOff = true;
    }
    const result = compute.call(this);
    if (result.status !== "success") while (result.path.length > 0 && refused.call(this.movements, result.path[result.path.length - 1])) result.path.pop();
    return result;
  };
}

/**
 * 19f3: whether the body is in a climb cell now (its feet's cell): the walk's fall watch counts it as a stand. The climb plants
 * with `climb` on, 19f4: the ladder with `ladders` on (climbCells).
 */
export function inClimbCell(bot: Pick<Bot, "entity" | "blockAt">): boolean {
  if (!bot.entity) return false;
  const cells = climbCells();
  if (cells.length === 0) return false;
  const name = bot.blockAt(bot.entity.position.floored())?.name;
  return name !== undefined && cells.includes(name);
}

/** 19f4: the keys the walk's climb down sets over the plugin's (descentKeys). */
export type ClimbKeys = { forward?: boolean; back?: boolean; left?: boolean; right?: boolean; jump?: boolean; sprint?: boolean; sneak?: boolean; phase: "column" | "creep" | "slip" | "off" };
/** 19f4: what descentKeys keeps between two ticks of one walk (the creep to the rim, the ticks of the slip off it left). */
export type DescentState = { creeping: boolean; last: { x: number; z: number } | null; still: number; slip?: number };
/** 19f4: the creep's ticks with the body not moving (held by sneak at the rim) before it lets go and slips off. */
const RIM_STILL_TICKS = 2;
/** 19f4: the slip's ticks with every key let go (the body off the rim's block, the physics' ground still under it for a tick). */
const SLIP_TICKS = 3;
/** 19f4: held over the column by sneak in a climb cell at the rim (no block's edge): let go once this near its middle (each way)... */
const RIM_CENTRED = 0.15;
/** ...and this slow (blocks a tick): the drift after it, in the air's 0.91 a tick, under a quarter of a block. */
const RIM_SLOW = 0.02;
/** 19f5: the step off a ladder onto a landing beside waits until the landing is this far under the feet at most (the game's safe fall, fallBreak.ts SAFE_FALL). */
const LADDER_SAFE_DROP = 3;

/**
 * 19f4 (79, pure): the keys of a walk down a column of climb plants, over the plugin's (it aims at the next cell's middle,
 * presses forward with sprint where its checks reach it, and its parkour, step and jump checks know no climbable):
 *   in the column (the feet in a climb plant over no floor, or just over one, on no ground) with the next target straight under
 *   in the same column: no key at all: it slides down at the game's 0.15 a tick; no sprint, no jump (the jump key climbs), no
 *   push into the plants' wall (a wall met climbs), and no forward (the lava guard follows a key held 8 ticks: across the
 *   column and out of it, a fall it held back on the server's first trunk walk);
 *   on the ground with the next target a hold beside (a cell straight across from the feet's, at the feet's height or under:
 *   a column's top or side; or the feet's own, the body's middle over it on the rim's edge): the step onto it walked as a
 *   player edges into a ladder, crouched: sneak and forward (no sprint, no jump) up to the rim, where sneak holds the body on
 *   its block (or, a climb cell at the rim, in the cell over the column: there it walks on to the column's middle); once it
 *   stands there RIM_STILL_TICKS (or is over the middle, RIM_CENTRED, and slow, RIM_SLOW), every key let go for SLIP_TICKS,
 *   sneak too, whoever holds it (then the creep again if it still stands): the speed sneak left it (about 0.035 a tick) slips
 *   it off into the plants, slow enough that it stays in the column with every key let go after it (19f4's walks in memory: a
 *   walk's 0.2 to 0.28 there drifts 1.5 across, out of a one-wide column; the plugin's own walk down the cliff's column came
 *   within 0.07 of its edge).
 * Null: not the climb down (the plugin's keys as they are). `look` the block at a cell (its name and box), `target` the
 * plugin's next target (its live path's first, as its postProcessPath set it), `plant` whether a name is a climb plant.
 * 19f5 (126): `column` whether a name is a climb cell of the column phase (descentColumns: the plants, the ladder with
 * `ladderDown` on; default `plant`). A block of the column (the ladder's thin box) is no floor under the feet there. The creep
 * reads `plant` alone: a ladder's top is a box the body stands on, and sneak would hold it there. In a ladder (a column cell no
 * plant), off the ground, with the next target beside and in a cell under the feet's (the plan's drop from its last ladder
 * node, which the plugin counts reached up to a block over it): no key, a slide down the ladder, while that target is more
 * than LADDER_SAFE_DROP under the feet; then the plugin's step off with its jump let go (a jump in a climbable climbs), phase
 * "off".
 */
export function descentKeys(
  look: (p: Vec3) => { name?: string; boundingBox?: string } | null,
  pos: Vec3,
  onGround: boolean,
  target: (Point & { toBreak?: ArrayLike<unknown>; toPlace?: ArrayLike<unknown> }) | null,
  state: DescentState,
  plant: (name: string | undefined) => boolean,
  column: (name: string | undefined) => boolean = plant
): ClimbKeys | null {
  if (!target || (target.toBreak?.length ?? 0) > 0 || (target.toPlace?.length ?? 0) > 0) {
    state.creeping = false;
    state.last = null;
    state.still = 0;
    state.slip = 0;
    return null;
  }
  const feet = pos.floored();
  const cell = new Vec3(Math.floor(target.x), Math.floor(target.y + 0.01), Math.floor(target.z));
  // The column's cell the body is in or just over (the tick it slipped off the rim: the feet still over the column's top).
  // 19f5: a block of the column (a ladder) no floor.
  const floor = (b: { name?: string; boundingBox?: string } | null): boolean => b?.boundingBox === "block" && !column(b.name);
  const over = column(look(feet)?.name) ? feet : !floor(look(feet)) && column(look(feet.offset(0, -1, 0))?.name) ? feet.offset(0, -1, 0) : null;
  // At the rim's height still in the creep or the slip (the plugin counts the hold reached a block over it there, and sneak in a
  // climb cell at the rim leaves the body off the ground for a tick): the step goes on, not the slide.
  const atRim = (state.creeping || (state.slip ?? 0) > 0) && Math.abs(pos.y - Math.round(pos.y)) < 0.01;
  if (!onGround && !atRim && over && !floor(look(over.offset(0, -1, 0))) && cell.x === feet.x && cell.z === feet.z && target.y < pos.y - 0.01) {
    state.creeping = false;
    state.last = null;
    state.still = 0;
    state.slip = 0;
    return { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false, phase: "column" };
  }
  // 19f5 (ladderDown): the step off a ladder onto a landing beside and lower. The plugin counts the last ladder node reached up to a
  // block over it and steps off from there (a fall of 3.4 in memory, 4 on the server's walls, one hurt in four); with a jump where
  // its checks found one (a jump in a climbable climbs: 0.44 up, a fall of 5.19 and 2 hurt in the fix's first wall reps).
  const rung = look(feet)?.name;
  if (!onGround && column(rung) && !plant(rung) && (cell.x !== feet.x || cell.z !== feet.z) && cell.y < feet.y) {
    state.creeping = false;
    state.last = null;
    state.still = 0;
    state.slip = 0;
    if (pos.y - target.y > LADDER_SAFE_DROP) return { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false, phase: "column" };
    return { jump: false, phase: "off" };
  }
  // The hold straight across, or the column's cell the body's middle is over already, standing on the rim's edge. Once
  // creeping, a tick off the ground goes on with it: sneak in a climb cell holds the body up (no ground met that tick).
  const across = Math.abs(cell.x - feet.x) + Math.abs(cell.z - feet.z);
  if ((onGround || state.creeping || (state.slip ?? 0) > 0) && across <= 1 && cell.y <= feet.y && cell.y >= feet.y - 1 && plant(look(cell)?.name) && look(cell.offset(0, -1, 0))?.boundingBox !== "block") {
    const slip = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false, phase: "slip" as const };
    if ((state.slip ?? 0) > 0) {
      state.slip = (state.slip ?? 0) - 1;
      return slip;
    }
    const moved = state.last ? Math.hypot(pos.x - state.last.x, pos.z - state.last.z) : Infinity;
    state.last = { x: pos.x, z: pos.z };
    state.still = state.creeping && moved < 0.005 ? state.still + 1 : 0;
    const centred = across === 0 && Math.abs(pos.x - (cell.x + 0.5)) <= RIM_CENTRED && Math.abs(pos.z - (cell.z + 0.5)) <= RIM_CENTRED && moved < RIM_SLOW;
    if (state.still >= RIM_STILL_TICKS || (state.creeping && centred)) {
      state.creeping = false;
      state.still = 0;
      state.slip = SLIP_TICKS - 1;
      return { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false, phase: "slip" };
    }
    state.creeping = true;
    return { forward: true, back: false, left: false, right: false, jump: false, sprint: false, sneak: true, phase: "creep" };
  }
  state.creeping = false;
  state.last = null;
  state.still = 0;
  state.slip = 0;
  return null;
}

/**
 * 19f4: the body's hands on a climb, each physics tick (nav.ts setupNavigation's listener, after the drift's hold), over the
 * keys the steering set in that tick:
 *   78 (hold), vineKnobs.hold: a player who lets go of the keys on a ladder or a vine sneaks there, and sneak holds the body in a
 *     climbable (the game's climbing rule, prismarine's ladder rule: no fall while sneaking). Every stop of a walk lets go
 *     of the keys (the plugin's fullStop and setGoal, nav.ts stopNavigation, a reflex's cut, the program's end), and 19f3's
 *     trunkstop slid 10 down the column. With no movement key held and no way under way (the plugin's path), a body in a
 *     climb cell over no floor (gripWanted) holds sneak, let go once a key is pressed, a way is planned, or the body leaves the
 *     climb cell, lands or is in a liquid. Only after a walk: the hold is armed by the plugin's way steered with the body in
 *     such a cell, and disarmed once the body is out of one; a climb by keys alone (16w's drill, speedVines16w.itest.ts: the
 *     hold and the slide by the test's own sneak) or a fall into the plants is no walk's and is left as it was.
 *   79 (descend), vineKnobs.descend: with the plugin's way under way, its climb down a column of climb plants by descentKeys.
 * Sneak written by anything else is that writer's from then on (never let go by this), as nav.ts holdTheDriftAtEdges keeps
 * its own; but for the climb down's slip off the rim, which lets go of sneak whoever holds it (the drift's hold reads the
 * column as a drop and holds the body on the rim). `next` the plugin's next target (jumps.ts livePath).
 */
export function climbControl(bot: Bot, next: () => (Point & { toBreak?: ArrayLike<unknown>; toPlace?: ArrayLike<unknown> }) | null): (() => void) & { holding: () => boolean } {
  let ours = false;
  let self = false;
  let said = "";
  // 78: a walk was steered with the body in a climb cell over no floor, and the body has not left one since.
  let armed = false;
  const descent: DescentState = { creeping: false, last: null, still: 0 };
  const raw = bot.setControlState.bind(bot);
  bot.setControlState = ((control: Parameters<Bot["setControlState"]>[0], state: boolean) => {
    if (control === "sneak" && !self) ours = false;
    raw(control, state);
  }) as Bot["setControlState"];
  const sneak = (state: boolean): void => {
    self = true;
    try {
      bot.setControlState("sneak", state);
    } finally {
      self = false;
    }
  };
  const look = (q: Vec3): { name?: string; boundingBox?: string } | null => bot.blockAt(q);
  const plant = (name: string | undefined): boolean => name !== undefined && climbPlants().includes(name);
  // 19f5 (126): the column phase in a ladder's column too (descentColumns).
  const column = (name: string | undefined): boolean => name !== undefined && descentColumns().includes(name);
  const tell = (what: string): void => {
    if (what === said) return;
    said = what;
    const e = bot.entity;
    bot.emit("climb_hold" as never, `at ${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)} in ${bot.blockAt(e.position.floored())?.name}: ${what}` as never);
  };
  const tick = (): void => {
    const e = bot.entity as (Bot["entity"] & { isInWater?: boolean; isInLava?: boolean }) | undefined;
    if (!e?.position) return;
    const c = bot.controlState;
    const steering = (bot.pathfinder as { isMoving?: () => boolean } | undefined)?.isMoving?.() === true;
    // 78: armed by a walk in the climb, disarmed out of it.
    if (vineKnobs.hold) {
      const feet = e.position.floored();
      if (!gripWanted(bot.blockAt(feet)?.name, bot.blockAt(feet.offset(0, -1, 0)), e.onGround, e.isInWater === true || e.isInLava === true)) armed = false;
      else if (steering) armed = true;
    } else armed = false;
    // 79: the climb down, over the plugin's keys of this tick.
    const keys = vineKnobs.descend && vineKnobs.climb && steering && !e.isInWater && !e.isInLava ? descentKeys(look, e.position, e.onGround, next(), descent, plant, column) : null;
    if (!keys) {
      descent.creeping = false;
      descent.last = null;
      descent.still = 0;
      descent.slip = 0;
    }
    if (keys) {
      for (const k of ["forward", "back", "left", "right", "jump", "sprint"] as const) if (keys[k] !== undefined && c[k] !== keys[k]) bot.setControlState(k, keys[k] as boolean);
      if (keys.sneak === true && !c.sneak) {
        sneak(true);
        ours = true;
      } else if (keys.sneak === false && c.sneak && (ours || keys.phase === "slip")) {
        // The slip lets go of sneak whoever holds it: the edge's drift hold (nav.ts holdTheDriftAtEdges) reads the column as a
        // drop that hurts and holds the body on the rim (the server's first cliff walk); the plants catch it.
        sneak(false);
        ours = false;
      }
      tell(keys.phase === "creep" ? "the step onto the column crouched to the rim" : keys.phase === "slip" ? "let go at the rim: off into the plants" : keys.phase === "off" ? "the step off the ladder: no jump" : "the way down the column: no key");
      return;
    }
    // 78: the hold on. 21d (vineFight.ts holdYields, docs/phases/21d.md): not in a melee fight's reaction in the Nether, nor in an
    // enderman fight, where the slide down the plants ends safe (z21b: clung in twisting vines 4.7 over the floor, two blows taken).
    const moving = c.forward || c.back || c.left || c.right || c.jump;
    const wanted = armed && !moving && !steering && !(bot as unknown as { vehicle?: unknown }).vehicle && !holdYields(bot, plant);
    if (ours) {
      if (!wanted) {
        ours = false;
        if (c.sneak) sneak(false);
        said = "";
      }
      return;
    }
    if (!wanted || c.sneak) {
      // Nothing of this one's this tick: its next word said again (a hold's sneak let go by another left its word behind).
      said = "";
      return;
    }
    sneak(true);
    ours = true;
    tell("no key held: sneak held");
  };
  return Object.assign(tick, { holding: () => ours && bot.controlState.sneak });
}

/** 19f5 (ladderStep): whether the step guard (nav.ts stepLanding) counts no fall in a ladder now. */
export function ladderCatchesStep(): boolean {
  return vineKnobs.ladderStep;
}

/** 19f4 (guard): whether the lava guard counts no fall in a climbable now (lavaGuard.ts). */
export function climbResetsFall(): boolean {
  return vineKnobs.guard;
}

/**
 * The knobs' reading: the movements' planned moves that a vine stops taken out (jumpThroughVine, diagonalCornerInVine). Over the
 * movements' own getNeighbors as it is (an own property: the copies of the movements take it along, as bamboo.ts's
 * noStandOnStalks); call it after the other wrappers, so that it sees every move they add. A vine's cell read by its state id
 * (CLIMB_PLANTS' ranges), no Block made; the corner's and the ceiling's cells by the plugin's own getBlock (physical), only for a
 * diagonal.
 * 19f3: the climb plants the plugin's climbables while `climb` is on (its own set's `has`, which every copy of the movements
 * shares), and the moves from a hold the body cannot make taken out (hangingNode, hangingMoveRefused; the floor and the liquid
 * by the plugin's getBlock, only where the feet's cell or the one under them is a plant).
 * 19f4: a hold on a ladder too with `ladders` on (80); the way down a column of climb plants added with `descend` on (79,
 * descentMoves), after the rules above: none of its moves is one they take out.
 */
export function noClimbTraps(bot: Pick<Bot, "world" | "registry">, movements: Movements): void {
  const blocks = CLIMB_PLANTS.map((name) => bot.registry.blocksByName[name]).filter((b) => b !== undefined);
  if (blocks.length === 0) return;
  const rangesOf = (names: readonly string[]): Array<readonly [number, number]> => blocks.filter((b) => names.includes(b.name)).map((b) => [b.minStateId, b.maxStateId] as const);
  const vineRanges = rangesOf(["vine"]);
  const plantRanges = rangesOf(CLIMB_PLANTS);
  const vineIds = new Set(blocks.filter((b) => b.name === "vine").map((b) => b.id));
  const plantIds = new Set(blocks.map((b) => b.id));
  const isVine = (p: Vec3): boolean => {
    const id = bot.world.getBlockStateId(p);
    return typeof id === "number" && (vineKnobs.plants ? plantRanges : vineRanges).some(([lo, hi]) => id >= lo && id <= hi);
  };
  // 19f4 (80): the climb cells of the care (climbCells): the plants with `climb` on, the ladder with `ladders` on.
  const ladder = bot.registry.blocksByName.ladder;
  const isCell = (p: Vec3): boolean => {
    const id = bot.world.getBlockStateId(p);
    if (typeof id !== "number") return false;
    if (vineKnobs.climb && (vineKnobs.plants ? plantRanges : vineRanges).some(([lo, hi]) => id >= lo && id <= hi)) return true;
    return vineKnobs.ladders && ladder !== undefined && id >= ladder.minStateId && id <= ladder.maxStateId;
  };
  // 19f3: the plugin's getBlock asks `climbables.has(type)` for every block it reads (b.climbable, its getMoveUp).
  const climbables = (movements as unknown as Self).climbables;
  const has = Set.prototype.has;
  climbables.has = function (this: Set<number>, id: number): boolean {
    return has.call(this, id) || (vineKnobs.climb && (vineKnobs.plants ? plantIds : vineIds).has(id));
  };
  // 19f3: no plan ends at a hold (endsOffHolds).
  endsOffHolds();
  // 19f4 (80): the floor of a hold's rule: a physical block that is no climb cell (the plugin reads the ladder as physical, its
  // box the thin slab at the wall: a body in the cell over it falls into it and climbs, it stands on nothing there).
  const floorOf = (self: Self) => (p: Vec3): boolean => self.getBlock(p, 0, 0, 0).physical === true && !isCell(p);
  (movements as unknown as Self).endRefused = function (this: Self, node: Point): boolean {
    if (!vineKnobs.climb && !vineKnobs.ladders) return false;
    return hangingNode(isCell, floorOf(this), (p) => this.getBlock(p, 0, 0, 0).liquid === true, node);
  };
  const before = (movements as unknown as Self).getNeighbors;
  (movements as unknown as Self).getNeighbors = function (this: Self, node: Node): Node[] {
    const neighbors = before.call(this, node);
    if (!vineKnobs.jumps && !vineKnobs.corners && !vineKnobs.climb && !vineKnobs.ladders && !vineKnobs.ladderCorner) return neighbors;
    const blocked = (p: Vec3): boolean => this.getBlock(p, 0, 0, 0).physical === true;
    const liquid = (p: Vec3): boolean => this.getBlock(p, 0, 0, 0).liquid === true;
    const hanging = (vineKnobs.climb || vineKnobs.ladders) && hangingNode(isCell, floorOf(this), liquid, node);
    for (let i = neighbors.length - 1; i >= 0; i--) {
      const next = neighbors[i];
      if (hanging && hangingMoveRefused(node, next)) {
        neighbors.splice(i, 1);
        continue;
      }
      // 19f5 (holdClutch): nor a clutch drop from a hold (clutchDrop.ts clutchMove: its block placed in the fall by the catch,
      // catchDropsWithABlock, which arms on the ground only): from a ladder's cell 4 over the floor the walk's drop fell 4 to 5.2
      // with no block placed (vines19f5.itest.ts wall12 and wall24, every arm), where the ladder goes on down.
      if (hanging && vineKnobs.holdClutch && next.clutch !== undefined) {
        neighbors.splice(i, 1);
        continue;
      }
      if (next.parkour) {
        if (vineKnobs.jumps && jumpThroughVine(isVine, node, next)) neighbors.splice(i, 1);
        continue;
      }
      const dx = next.x - node.x;
      const dz = next.z - node.z;
      if (vineKnobs.corners && Math.abs(dx) === 1 && Math.abs(dz) === 1 && diagonalCornerInVine(isVine, blocked, node, { x: dx, z: dz }, next.y, next.toBreak ?? [])) {
        neighbors.splice(i, 1);
        continue;
      }
      // ladder1 (cornerOffClimb): nor one out of a climb cell past a corner, with the cell beside it two high.
      if (vineKnobs.ladderCorner && Math.abs(dx) === 1 && Math.abs(dz) === 1 && cornerOffClimb(isCell, floorOf(this), node, { x: dx, z: dz }, next.toBreak ?? [])) neighbors.splice(i, 1);
    }
    // 19f4 (79): the way down a column of climb plants (descentMoves), with the plants the plugin's climbables.
    if (vineKnobs.descend && vineKnobs.climb) neighbors.push(...descentMoves(this, node, neighbors, isVine, blocked, liquid, hanging));
    return neighbors;
  };
}

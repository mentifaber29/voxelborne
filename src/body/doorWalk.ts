// w16 (the owner, 2026-11-30, in the village the agents built): a door is a way, not a wall.
//
// The agents left their own houses through holes they dug in the walls beside the doors. To the
// pathfinder a closed door is a full block: its plugin opens nothing but fence gates, and those
// only with a switch that is off ("causes issues"). So a way through a doorway was a block to
// break, as dear as the plank beside it, and the walk took whichever lay nearer.
//
// The rule, as a player walks: a door or gate that a hand opens (every door but the iron one,
// every fence gate) is an open cell to the plan, and the walk opens it as it comes to it: a click
// on the closed door in the cell ahead, in reach and in sight like every click (vanilla.ts). What
// the bot opened it shuts again once it is through, as a player does behind himself; a door found
// open stays open. Nothing is dug for it and no block is set.
//
// There is no switch for it (the owner, 2026-11-30: "walking through doors should be the default, no
// switch"): a body that cannot walk through a door is not one to measure against.
//
// sea1 (docs/phases/sea1.md): a door with water over it is a door for air under water (underwater.ts), no way of a walk, and
// is not clicked. The bot steers into its own door's cell with the forward key (centreOn), which read as a walk: each door
// it set for air on a sea bed was opened 0.3 s after it stood (the client's own click on it, seen in sea1's trials), and the
// panel swung to the side its hinge gave, there between the eyes and the hole the bot was to dig from the door's air
// (seaHole.ts). An open door holds its air all the same, so the air was never short for it. `doorWalkKnobs.underWater`
// (SEA1_DOOR_WALK=off: the line, clicked as any).
//
// door3 (docs/phases/door3.md; the owner, 2026-12-18, on the stronghold's doors that opened, shut and opened again before the
// bot): two causes. A door is clicked from up to 2.2 away, and one opened was shut as soon as the bot was 1.6 from it, through
// or not. And each half was read for itself: a click on the upper half that did not show its new state yet shut the door the
// click before had opened. Now a door is shut once the bot was in its doorway and is past it, or when it turned away from it
// or stays before it; its state is its lower half's, and a door just clicked is left until the server has answered.
// `doorWalkKnobs.shutThrough` (DOOR3=off: the line).
import type { Bot } from "mineflayer";
import type { Movements } from "mineflayer-pathfinder";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";

/** A door or gate a player's hand opens: every door but the iron one, every fence gate. Trapdoors are no way of a walk. */
export function opensByHand(name: string): boolean {
  return (name.endsWith("_door") && name !== "iron_door") || name.endsWith("_fence_gate");
}

/** Whether a door or gate stands open, by its block state. */
export function standsOpen(block: Pick<Block, "getProperties">): boolean {
  const open = (block.getProperties() as { open?: unknown }).open;
  return open === true || open === "true";
}

type BlockLike = { type: number; safe: boolean; physical: boolean; openable?: boolean };
type GetBlock = (this: unknown, pos: unknown, dx: number, dy: number, dz: number) => BlockLike;

/** To the plan a door that a hand opens is an open cell: nothing to break, nothing to stand on. On the movements given, as walkOn.ts's wrappers. */
export function doorsAsWays(bot: Pick<Bot, "registry">, movements: Movements): void {
  const ids = new Set(bot.registry.blocksArray.filter((b) => opensByHand(b.name)).map((b) => b.id));
  const m = movements as unknown as { getBlock: GetBlock };
  const own = m.getBlock;
  m.getBlock = function (this: unknown, pos: unknown, dx: number, dy: number, dz: number): BlockLike {
    const b = own.call(this, pos, dx, dy, dz);
    if (ids.has(b.type)) {
      b.safe = true;
      b.physical = false;
      b.openable = false;
    }
    return b;
  };
}

/** The cells a walking bot comes to next, at the feet's and the head's height: half a block, one and one and a half ahead of where it looks. */
export function cellsAhead(position: { x: number; y: number; z: number }, yaw: number): Vec3[] {
  const [fx, fz] = [-Math.sin(yaw), -Math.cos(yaw)];
  const out: Vec3[] = [];
  const seen = new Set<string>();
  for (const d of [0, 0.5, 1, 1.5]) {
    for (const dy of [0, 1]) {
      const cell = new Vec3(Math.floor(position.x + fx * d), Math.floor(position.y + 0.01) + dy, Math.floor(position.z + fz * d));
      const key = `${cell.x},${cell.y},${cell.z}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(cell);
    }
  }
  return out;
}

export const doorWalkKnobs = {
  underWater: (process.env.SEA1_DOOR_WALK ?? "on").trim().toLowerCase() !== "off",
  shutThrough: (process.env.DOOR3 ?? "on").trim().toLowerCase() !== "off"
};

/** sea1: a door with water over its upper half (the cell two above its lower one): a door for air under water, no way. */
export function doorUnderWater(blockAt: (p: Vec3) => { name: string; getProperties?: () => object } | null, lower: Vec3): boolean {
  const over = blockAt(lower.offset(0, 2, 0));
  if (!over) return false;
  const props = (over.getProperties?.() ?? {}) as { waterlogged?: unknown };
  return /^(water|bubble_column|kelp|kelp_plant|seagrass|tall_seagrass)$/.test(over.name) || props.waterlogged === true || props.waterlogged === "true";
}

/** How long after a click on a door the next one is at the earliest: the server's answer has to come first. */
const CLICK_EVERY_MS = 300;
/** A door the bot opened is shut once the bot is this far past it, and forgotten when it is farther than a hand reaches. */
const SHUT_FROM = 1.6;
const SHUT_WITHIN = 4;
/** door3: not gone through, it is shut when the bot is this much farther from it than it has been, or stood this long before it. */
const TURNED_AWAY = 1;
const STAYED_MS = 2000;
/** door3: a door clicked is not clicked again before its new state is seen, or this long after. */
const ANSWER_MS = 1500;

/** A door the bot opened: its lower half's cell, the nearest the bot has been to it since, whether it was in its doorway, since when it stands still. */
export interface OpenedDoor {
  cell: Vec3;
  nearest: number;
  entered: boolean;
  stillSince: number | null;
}

/** door3: the bot's place noted at a door it opened. Every tick, so that a doorway run through is not missed. */
export function noteAtDoor(door: OpenedDoor, p: { x: number; y: number; z: number }, walking: boolean, now: number): void {
  door.nearest = Math.min(door.nearest, Math.hypot(p.x - (door.cell.x + 0.5), p.z - (door.cell.z + 0.5)));
  if (Math.floor(p.x) === door.cell.x && Math.floor(p.z) === door.cell.z && Math.abs(p.y - door.cell.y) < 1.5) door.entered = true;
  if (walking) door.stillSince = null;
  else door.stillSince ??= now;
}

/** door3: whether the bot is done with a door it opened, SHUT_FROM or more from it: through it, turned away from it, or staying before it. Pure. */
export function doneWithDoor(door: OpenedDoor, distance: number, now: number): boolean {
  return door.entered || distance >= door.nearest + TURNED_AWAY || (door.stillSince !== null && now - door.stillSince >= STAYED_MS);
}

/** Opens the doors and gates the walk comes to, and shuts those it opened once it is through. */
export function openDoorsOnTheWay(bot: Bot): void {
  const opened = new Map<string, OpenedDoor>();
  let clickedAt = 0;
  let busy = false;
  /** door3: the door clicked last, until it shows the state the click gave it. */
  let asked: { cell: Vec3; open: boolean; at: number } | null = null;
  const click = (block: Block, lower: Vec3, open: boolean, after: () => void): void => {
    busy = true;
    clickedAt = Date.now();
    bot
      .activateBlock(block)
      .then(() => {
        asked = { cell: lower, open, at: Date.now() };
        after();
      })
      .catch(() => undefined)
      .finally(() => (busy = false));
  };
  const unanswered = (): boolean => {
    if (!asked || !doorWalkKnobs.shutThrough) return false;
    const block = bot.blockAt(asked.cell);
    if (!block || !opensByHand(block.name) || standsOpen(block) === asked.open || Date.now() - asked.at > ANSWER_MS) asked = null;
    return asked !== null;
  };
  bot.on("physicsTick", () => {
    if (!bot.entity) return;
    const c = bot.controlState;
    const walking = !!bot.pathfinder?.isMoving() || !!(c?.forward || c?.sprint);
    const now = Date.now();
    for (const door of opened.values()) noteAtDoor(door, bot.entity.position, walking, now);
    if (busy || now - clickedAt < CLICK_EVERY_MS || unanswered()) return;
    if (walking) {
      for (const cell of cellsAhead(bot.entity.position, bot.entity.yaw)) {
        const block = bot.blockAt(cell);
        if (!block || !opensByHand(block.name) || standsOpen(block)) continue;
        // A door is two cells with one state: remembered by its lower one.
        const lower = (block.getProperties() as { half?: unknown }).half === "upper" ? cell.offset(0, -1, 0) : cell;
        if (doorWalkKnobs.shutThrough && lower !== cell) {
          // door3: and read by it, the upper half's own update may be still to come.
          const under = bot.blockAt(lower);
          if (under?.name === block.name && standsOpen(under)) continue;
        }
        if (doorWalkKnobs.underWater && block.name.endsWith("_door") && doorUnderWater((p) => bot.blockAt(p), lower)) continue;
        click(block, lower, true, () => opened.set(`${lower.x},${lower.y},${lower.z}`, { cell: lower, nearest: Infinity, entered: false, stillSince: null }));
        return;
      }
    }
    for (const [key, door] of opened) {
      const { cell } = door;
      const block = bot.blockAt(cell);
      if (!block || !opensByHand(block.name) || !standsOpen(block)) {
        opened.delete(key);
        continue;
      }
      const p = bot.entity.position;
      const d = Math.hypot(p.x - (cell.x + 0.5), p.z - (cell.z + 0.5));
      if (d > SHUT_WITHIN + 2) opened.delete(key);
      else if (d >= SHUT_FROM && d <= SHUT_WITHIN && Math.abs(p.y - cell.y) < 2 && (!doorWalkKnobs.shutThrough || doneWithDoor(door, d, now))) {
        click(block, cell, false, () => opened.delete(key));
        return;
      }
    }
  });
}

/**
 * merge-build (docs/phases/merge-build.md): a plan's node in a door's cell stands in the middle of the cell, at its floor.
 *
 * The plugin sets every node of a plan on top of the shape in the node's cell (postProcessPath). A door's lower half is
 * a plate one block high at one side of its cell, so the node of a door's cell went one block up and, with the door
 * standing open, 0.2 to the side, toward the plate: (8202.70, 202, 8203.50) for the door at (8202, 201, 8203). From a
 * floor one lower no jump the plugin tries comes to that point past the plate's edge, and it lets its keys go: the net
 * mender's hut again (w16), its door standing open, "no progress for 12 s at (8202.5, 200, 8202.5)". doorWalk.itest.ts
 * did not see it on the branch: there the bot shut the door before the walk (the door of the test before it, still
 * remembered as opened by it), and a door shut when the plan is made has its node in the middle (x) and is walked. With
 * the door open when the plan is made: 4 of 6 walks failed after the merge, and the walk on the branch's own tree too.
 * To the plan a door is an open cell (doorsAsWays), so its node is an open cell's: the cell's middle, at its floor.
 */
export const doorNodeKnobs = { plain: process.env.DOOR_NODE_PLAIN !== "off" };

type PlanNode = { x: number; y: number; z: number };

/**
 * merge-build: the door's cell that the plugin set a plan's node on top of: the lower half of a door a hand opens, one
 * below the node (a door's plate is one block high; the cell over a lower half is the door's upper half, no node's own).
 * Null for every other node. Pure.
 */
export function doorCellUnder(node: PlanNode, blockAt: (cell: Vec3) => Pick<Block, "name" | "getProperties"> | null): Vec3 | null {
  if (!Number.isInteger(node.y)) return null;
  const cell = new Vec3(Math.floor(node.x), node.y - 1, Math.floor(node.z));
  const block = blockAt(cell);
  if (!block || !block.name.endsWith("_door") || !opensByHand(block.name)) return null;
  if ((block.getProperties() as { half?: unknown }).half !== "lower") return null;
  return cell;
}

/** merge-build: the nodes of a plan that the plugin set on a door's plate, put in the middle of the door's cell at its floor; how many. */
export function plainDoorNodes(path: PlanNode[], blockAt: (cell: Vec3) => Pick<Block, "name" | "getProperties"> | null): number {
  let n = 0;
  for (const node of path) {
    const cell = doorCellUnder(node, blockAt);
    if (!cell) continue;
    node.x = cell.x + 0.5;
    node.y = cell.y;
    node.z = cell.z + 0.5;
    n += 1;
  }
  return n;
}

const plainNodesOf = new WeakSet<object>();

/** merge-build: each plan the plugin makes (path_update: it walks the array it emits, the same nodes) with its door nodes made plain. Once a bot. */
export function doorNodesPlain(bot: Bot): void {
  if (plainNodesOf.has(bot)) return;
  plainNodesOf.add(bot);
  bot.on("path_update" as never, ((results: { path?: PlanNode[] } | undefined) => {
    if (!doorNodeKnobs.plain || !results?.path?.length) return;
    plainDoorNodes(results.path, (cell) => bot.blockAt(cell));
  }) as never);
}

/**
 * w24 (the owner, 2026-11-30, MrBob at the line fisher's hut: "he doesn't know trapdoors, he thinks it is a normal
 * block and wants to jump onto it"): a trapdoor that stands open is a thin plate upright at one side of its cell. Its
 * shape reaches the cell's top, so the pathfinder's plan took it for a block to stand on and to jump onto, and the
 * build's hands took the cell over it for a spot ((173, 65, 79): 27 s of jumps at it, "did not finish"). Nobody
 * stands on it: to the plan it holds nothing up and is no cell to walk into, and no walk breaks one (as glass, w17:
 * it is a part of something built). Shut, a trapdoor is the floor or the lid it looks like, as before.
 */
export function isOpenTrapdoor(block: Pick<Block, "name" | "getProperties"> | null | undefined): boolean {
  return !!block && block.name.endsWith("_trapdoor") && standsOpen(block);
}

type PlanBlock = BlockLike & Partial<Pick<Block, "name" | "getProperties">>;

/** On the movements given: an open trapdoor is nothing to stand on or to walk into, and no trapdoor is broken for a way. */
export function trapdoorsAsTheyStand(bot: Pick<Bot, "registry">, movements: Movements): void {
  const ids = new Set(bot.registry.blocksArray.filter((b) => b.name.endsWith("_trapdoor")).map((b) => b.id));
  const m = movements as unknown as { getBlock: (this: unknown, pos: unknown, dx: number, dy: number, dz: number) => PlanBlock; exclusionAreasBreak?: Array<(b: { type?: number }) => number> };
  const own = m.getBlock;
  m.getBlock = function (this: unknown, pos: unknown, dx: number, dy: number, dz: number): PlanBlock {
    const b = own.call(this, pos, dx, dy, dz);
    if (ids.has(b.type) && typeof b.getProperties === "function" && standsOpen(b as Pick<Block, "getProperties">)) {
      b.physical = false;
      b.safe = false;
      b.openable = false;
    }
    return b;
  };
  m.exclusionAreasBreak?.push((b) => (b.type !== undefined && ids.has(b.type) ? 100 : 0));
}

// Round 20e6 (docs/phases/20e6.md), the owner's word of 2026-12-05 on 20e4's questions 3 and 5 (the coordinator's 173
// and 175): with neither a sword nor shears carried, the walks dig no block behind a cobweb and take no move over one.
//
// - Q173: "A walk may dig a block whose every line from the eyes crosses a web, with no sword or shears carried: its sight passes a
//   web, where a player's crosshair would meet the web." 20e3's rule (blocks.ts clearLineTo) covers the body's own digs, 20e4's
//   the put-out's (spawners.ts: the spawner held from the walks). The walks refuse such a dig everywhere (vanilla.ts, the dig
//   patch: no point of the block past every web and no cutter: refused, cobweb.ts cobwebKnobs.digPast), at the cost of some ways
//   they find today. A refused dig alone would loop: the plugin plans the same dig again at once (5p's record: some 230 times a
//   walk, until the stuck watch cut it after 12 s), so the plan keeps off it too (keepWalksOffWebs below): a move whose dig is so
//   from its stand is no move, the stand the bot is in read from its own eyes as well.
// - Q175: "The pathfinder keeps its drops off a web (20e), but a move that passes over one at a height can drop the bot into it:
//   q92a4 rep 4, 65 s in the webs after." On z20a-s1's place the walk to a side of the spawner (20e4's putOutPastWebs) towered up
//   from the spider corridor's floor at (3751, -7, 16277) and bridged south over the corridor's webs at y -5 (nav.ts's
//   bridgeOverDropCost reads a web as air: the planks under the webs made the column no drop, and the cave beside it is one); the
//   box fell from the tower's top at y -4.8 into the web under the first bridge cell, (3751, -6, 16278), no blow. So no
//   placement (a bridge's floor, a jump up's column) over a column whose first cell a falling box does not pass is a cobweb, and no
//   parkour jump over a gap so (cobwebKnobs.overWebs): the box off the edge, or short of the landing, falls into it.
//
// Both only with neither a sword nor shears carried (cobweb.ts carriesWebCutter): with one the web is cut (20e's swordOnly, 20e3's
// clearLineTo), and the walks are as before.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { carriesWebCutter, cobwebKnobs, lineCells, type Point } from "./cobweb";
import { FACES, facesTheEyes, sidePoints } from "./spawnerSide";
import { eyesAt, eyesOf } from "./vanilla";

/** A cell as a falling box meets it: a cobweb, open (no box to land on and no fluid: it falls through) or one that stops it. */
export type FallRead = "web" | "open" | "stop";
export type FallAt = (x: number, y: number, z: number) => FallRead;

/** Fluids stop a fall (a box in one floats or sinks slowly: no web is met under it). */
const FLUIDS = new Set(["water", "lava", "bubble_column"]);

/**
 * 20e6: a column is read this far down for a web (nav.ts DEADLY_DROP: a column open further is a deadly drop, never bridged nor
 * jumped over; a web catches a fall from any height, and holds the box as one a block deep does).
 */
export const WEB_UNDER_CELLS = 20;

/** The cobweb a box falling down the column (x, z) from the cell `top` meets first, within `depth` cells (pure), else null. */
export function webUnder(at: FallAt, x: number, top: number, z: number, depth = WEB_UNDER_CELLS): Point | null {
  for (let y = top; y > top - depth; y--) {
    const read = at(x, y, z);
    if (read === "web") return { x, y, z };
    if (read === "stop") return null;
  }
  return null;
}

/** A move of the plugin's plan as the rules read it. */
export interface PlanMove extends Point {
  toBreak?: ReadonlyArray<Point>;
  toPlace?: ReadonlyArray<Point & { dx?: number; dy?: number; dz?: number; useOne?: boolean }>;
  parkour?: boolean;
}

/**
 * 20e6 (cobwebKnobs.overWebs; pure): the cobweb under the move from `node` to `move` a falling box would meet: under each block
 * it places (the plugin's toPlace: the block against `(x, y, z)` on the face `(dx, dy, dz)`; the column from the placed cell
 * down, open till placed), and under each cell of a parkour jump's gap (from the floor's height down). Null: none.
 */
export function moveOverWeb(at: FallAt, node: Point, move: PlanMove): Point | null {
  for (const t of move.toPlace ?? []) {
    if (t.useOne) continue;
    const web = webUnder(at, t.x + (t.dx ?? 0), t.y + (t.dy ?? 0), t.z + (t.dz ?? 0));
    if (web) return web;
  }
  if (move.parkour) {
    const dx = Math.sign(move.x - node.x);
    const dz = Math.sign(move.z - node.z);
    const length = Math.max(Math.abs(move.x - node.x), Math.abs(move.z - node.z));
    for (let d = 1; d < length; d++) {
      const web = webUnder(at, node.x + dx * d, node.y - 1, node.z + dz * d);
      if (web) return web;
    }
  }
  return null;
}

const same = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y && a.z === b.z;

/**
 * 20e6 (cobwebKnobs.digPast; pure): the cobweb that hides the block at `target` from `eye`: on every face facing the eyes, every
 * point a player aims at (spawnerSide.ts sidePoints, vanilla.ts's facePoints) lies behind a web's cell (cobweb.ts lineCells,
 * exact; the target's own cell not counted); the first web on the first point's line. Null when a line passes no web, when no
 * web lies between the eyes' cell and the block's (read first: most digs have none near), or with the eyes in the block.
 */
export function webHidesDig(isWeb: (x: number, y: number, z: number) => boolean, eye: Point, target: Point): Point | null {
  const lo = { x: Math.min(Math.floor(eye.x - 1e-3), target.x), y: Math.min(Math.floor(eye.y - 1e-3), target.y), z: Math.min(Math.floor(eye.z - 1e-3), target.z) };
  const hi = { x: Math.max(Math.floor(eye.x + 1e-3), target.x), y: Math.max(Math.floor(eye.y + 1e-3), target.y), z: Math.max(Math.floor(eye.z + 1e-3), target.z) };
  let near = false;
  for (let x = lo.x; x <= hi.x && !near; x++)
    for (let y = lo.y; y <= hi.y && !near; y++)
      for (let z = lo.z; z <= hi.z && !near; z++) near = !(x === target.x && y === target.y && z === target.z) && isWeb(x, y, z);
  if (!near) return null;
  let first: Point | null = null;
  for (const face of FACES) {
    if (!facesTheEyes(eye, target, face)) continue;
    for (const point of sidePoints(target, face, eye)) {
      const web = lineCells(eye, point).find((c) => !same(c, target) && isWeb(c.x, c.y, c.z));
      if (!web) return null;
      first ??= web;
    }
  }
  return first;
}

/**
 * 20e6: the eyes a move's digs are made from (pure): the stand's (its middle, upright: vanilla.ts eyesAt) and, for the stand the bot
 * is in (`feet`: its feet; the plugin plans from the cell it stands in, one up on a part block), its own eyes as well: the plan's
 * first move is begun from where the bot is, which a blow or a web may have put off the stand's middle.
 */
export function standEyes(node: Point, feet: Point | null, eyes: Point | null): Point[] {
  const out: Point[] = [eyesAt(node)];
  if (feet && eyes && node.x === Math.floor(feet.x) && node.z === Math.floor(feet.z) && node.y >= Math.floor(feet.y) && node.y <= Math.floor(feet.y) + 1) out.push(eyes);
  return out;
}

/**
 * 20e6: the moves the rules took out of the walks' plans since the process began (the planner weighs a node again and again: a
 * count of weighings, not of walks), and the last few in words; read by the server tests (webSpawner20e.itest.ts), never by a
 * decision.
 */
export const webWalkDrops = { over: 0, hidden: 0, last: [] as string[] };

function noteDrop(kind: "over" | "hidden", node: Point, move: Point, what: string): void {
  webWalkDrops[kind] += 1;
  const line = `${kind} ${node.x},${node.y},${node.z}->${move.x},${move.y},${move.z} ${what}`;
  if (webWalkDrops.last.includes(line)) return;
  webWalkDrops.last.push(line);
  if (webWalkDrops.last.length > 12) webWalkDrops.last.shift();
}

/**
 * 20e6: the rules over the movements' own getNeighbors as it is (an own property: the copies of the movements take it along, as
 * bamboo.ts's and vines.ts's wrappers); called last in nav.ts setupNavigation, so that it sees every move the others add. With
 * neither a sword nor shears carried (asked once a node, and only when a rule meets a web): no move over a web
 * (cobwebKnobs.overWebs, moveOverWeb) and none whose dig a web hides from the stand's eyes (cobwebKnobs.digPast, webHidesDig). The
 * cells read by their state ids (a web's range, the registry's box), no Block made: the plugin weighs some 60 blocks a node.
 */
export function keepWalksOffWebs(bot: Pick<Bot, "world" | "registry" | "blockAt" | "entity" | "inventory">, movements: object): void {
  type Self = { getNeighbors(node: PlanMove): PlanMove[] };
  const web = bot.registry.blocksByName.cobweb;
  if (!web) return;
  const world = bot.world as unknown as { getBlockStateId?: (p: Vec3) => number | undefined } | undefined;
  const byState = (bot.registry as unknown as { blocksByStateId?: Record<number, { name: string; boundingBox: string }> }).blocksByStateId;
  const read = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => {
    const p = new Vec3(x, y, z);
    if (world?.getBlockStateId && byState) {
      let id: number | undefined;
      try {
        id = world.getBlockStateId(p);
      } catch {
        return null;
      }
      return typeof id === "number" ? (byState[id] ?? null) : null;
    }
    const b = bot.blockAt(p);
    return b ? { name: b.name, boundingBox: b.boundingBox } : null;
  };
  const isWeb = (x: number, y: number, z: number): boolean => read(x, y, z)?.name === "cobweb";
  const fallAt: FallAt = (x, y, z) => {
    const b = read(x, y, z);
    if (!b) return "stop";
    if (b.name === "cobweb") return "web";
    return b.boundingBox !== "empty" || FLUIDS.has(b.name) ? "stop" : "open";
  };
  const before = (movements as unknown as Self).getNeighbors;
  (movements as unknown as Self).getNeighbors = function (this: Self, node: PlanMove): PlanMove[] {
    const moves = before.call(this, node);
    if (!cobwebKnobs.digPast && !cobwebKnobs.overWebs) return moves;
    let cutter: boolean | null = null;
    const uncut = (): boolean => (cutter ??= carriesWebCutter(bot as Bot)) === false;
    let eyes: Point[] | null = null;
    for (let i = moves.length - 1; i >= 0; i--) {
      const move = moves[i];
      const over = cobwebKnobs.overWebs && ((move.toPlace?.length ?? 0) > 0 || move.parkour) ? moveOverWeb(fallAt, node, move) : null;
      if (over && uncut()) {
        moves.splice(i, 1);
        noteDrop("over", node, move, `over the web at ${over.x},${over.y},${over.z}`);
        continue;
      }
      if (cobwebKnobs.digPast && (move.toBreak?.length ?? 0) > 0) {
        const p = bot.entity?.position;
        eyes ??= standEyes(node, p ?? null, p ? eyesOf(bot as Bot) : null);
        let hidden: string | null = null;
        for (const b of move.toBreak!) {
          for (const e of eyes) {
            const web = webHidesDig(isWeb, e, b);
            if (web) {
              hidden = `dig ${b.x},${b.y},${b.z} behind the web at ${web.x},${web.y},${web.z} from (${e.x.toFixed(1)}, ${e.y.toFixed(1)}, ${e.z.toFixed(1)})`;
              break;
            }
          }
          if (hidden) break;
        }
        if (hidden && uncut()) {
          moves.splice(i, 1);
          noteDrop("hidden", node, move, hidden);
        }
      }
    }
    return moves;
  };
}


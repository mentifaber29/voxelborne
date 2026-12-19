// 22c (docs/phases/22c.md): an arrival portal ringed by running lava, and a frame block dug that held it back.
//
// z22c (snap-69573e66, 165.85 to 216.9 min): the bot came out of its own portal in the Nether at (49.2, 37, -90.5). A lava
// fall from a source 59 over it landed on the new portal's top and ran down both faces of its west column (x 48) to the
// floor, and on from there to the west, away from the bot: the cells in front of the bot's own column (x 49) were dry, with
// the falls beside them. secureArrival (arrival.ts) put a block on each fall's landing (48, 37, -92) and (48, 37, -90), 0.8 s
// after the arrival: each fall landed on its block one higher, at the body's height, and ran from there into the cells in
// front of the bot and down into them. From then on every walk said "the pathfinder found no move from here": the cells round
// the portal were lava or beside running lava (nav.ts, 6d), and the portal's own cells were shut while the way out was held
// (netherExit.ts, 13h; inside a portal the cooldown renews, so the way back was no way either). 51 minutes and about 300
// programs on the spot; then the model dug the frame block (50, 37, -91) beside the bot with an iron pickaxe (42 s, no drop):
// the portal went out, its six cells opened to the lava in front of them, and the bot burned in its cell, the frame on three
// sides and the lava over its head (escape_lava's wall of two cells and a walk into the frame, 5 s, dead from 18).
//
// The round's parts, each a knob (pocketKnobs) with an env switch, on by default; a server test measures the line (off) against
// the fix (on) on the place (testing/fixtures/sites/22c-z22c-portal, portalPocket22c.itest.ts):
// - cover: secureArrival covers no lava cell with lava over it (a fall's landing, or the fall itself): the block lifts the fall's
//   run onto itself, a block higher, and the fall runs on from there at the body's height.
// - frame: a dig that brings a lit portal down (a block beside a portal block along its axis or over or under it: the frame) is
//   read as opening every cell of that portal too (refuseLava, blocks.ts): the lava beside those cells runs in, and where it
//   runs onto the bot the dig is refused (lava_nearby), allowLava or not, as for the lava beside the block itself (5z).
// - wall: escape_lava (lavaEscape.ts) in a pocket of one cell under a roof (blocks carried, no pillar, a full block two or three
//   over the feet; every side of the feet a full block, lava or a cell the lava runs into; no step out; the lava under the bot
//   flowing) walls off the lava coming in beside the feet with that at the head (12u's "beside the feet a pillar is quicker"
//   does not hold with no pillar), from the bottom up, a cell with no face of its own kept when one walled before it gives one;
//   a wall of cells not walled before is a new way.
// - way: still in the arrival portal after the trip's steps out (portal.ts stepOut: no cell without lava beside it; the pathfinder
//   steps beside no running lava, 6d), the body walks out by the keys (pocketWalk.ts) on the way pocketWay finds: cells a side
//   step each on the feet's level that no lava is in or runs into on its next flow (lavaSpreadsTo, the game's rule: a fall
//   runs to no side, a landing only towards its nearest drop), to the first out of the portal with no running lava round it.
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { boxCells, isLava, lavaReach, lavaRun, SIDES, type CellInfo, type Lookup } from "./lavaFlow";
import { lavaComesInto, lavaLevel } from "./lavaSpread";
export { lavaComesInto, lavaSpreadsTo } from "./lavaSpread";

const knob = (name: string): boolean => (process.env.POCKET22C ?? "on").trim().toLowerCase() !== "off" && (process.env[name] ?? "on").trim().toLowerCase() !== "off";

/** 22c: the round's switches (POCKET22C=off all of them; POCKET22C_COVER, _FRAME, _WALL each), on by default. */
export const pocketKnobs = {
  cover: knob("POCKET22C_COVER"),
  frame: knob("POCKET22C_FRAME"),
  wall: knob("POCKET22C_WALL"),
  way: knob("POCKET22C_WAY")
};

const PORTAL = "nether_portal";
const FACES = [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 1, 0), new Vec3(0, -1, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)];
/** A portal is 21 by 21 at most. */
const PORTAL_MAX = 441;
const key = (p: Vec3): string => `${p.x},${p.y},${p.z}`;
const fmt = (p: Vec3Like): string => `(${p.x}, ${p.y}, ${p.z})`;

/** 22c (cover): lava with lava over it, a fall's landing or a cell of the fall (pure). A block there lifts the fall's run onto it. */
export function underALavaFall(lookup: Lookup, cell: Vec3): boolean {
  return isLava(lookup(cell)) && isLava(lookup(cell.offset(0, 1, 0)));
}

function axisOf(b: CellInfo): string {
  return String(b.getProperties?.().axis ?? "x");
}

/**
 * 22c (frame): the cells of the lit portal that go out when the block at `dug` is broken (pure), or none. A portal block goes out
 * when a block beside it along its axis, over it or under it is no portal block and its frame is no longer whole (the game's
 * rule for a portal block's neighbours): the block there is a frame block, and with it the whole portal goes, every portal block joined
 * to it along the axis and up and down.
 */
export function portalCollapse(lookup: Lookup, dug: Vec3): Vec3[] {
  const start: Vec3[] = [];
  for (const d of FACES) {
    const p = dug.plus(d);
    const b = lookup(p);
    if (b?.name !== PORTAL) continue;
    const axis = axisOf(b);
    if (d.y !== 0 || (axis === "x" ? d.x !== 0 : d.z !== 0)) start.push(p);
  }
  if (start.length === 0) return [];
  const axis = axisOf(lookup(start[0])!);
  const steps = axis === "x" ? [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 1, 0), new Vec3(0, -1, 0)] : [new Vec3(0, 0, 1), new Vec3(0, 0, -1), new Vec3(0, 1, 0), new Vec3(0, -1, 0)];
  const seen = new Set<string>(start.map(key));
  const out: Vec3[] = [...start];
  for (let i = 0; i < out.length && out.length < PORTAL_MAX; i++) {
    for (const s of steps) {
      const n = out[i].plus(s);
      if (seen.has(key(n))) continue;
      seen.add(key(n));
      if (lookup(n)?.name === PORTAL) out.push(n);
    }
  }
  return out;
}

/** 22c (frame): lava beside or over the cells `opened` (not in them): where it runs in from once they are open (pure). */
export function lavaBesideCells(lookup: Lookup, opened: readonly Vec3[]): Vec3[] {
  const inside = new Set(opened.map(key));
  const out = new Map<string, Vec3>();
  for (const c of opened) {
    for (const d of [...SIDES, new Vec3(0, 1, 0)]) {
      const n = c.plus(d);
      if (!inside.has(key(n)) && isLava(lookup(n))) out.set(key(n), n);
    }
  }
  return [...out.values()];
}

const OPEN: CellInfo = { name: "air", boundingBox: "empty" };

/**
 * 22c (frame): why digging `dug` lets lava onto the bot at `pos` through the portal it brings down, or null (pure): the portal's
 * cells (portalCollapse) and the dug block open, the lava beside those cells runs in (lavaRun from each cell it comes into), and
 * reaches a cell the bot's box is in. z22c: the frame block east of the bot, the bot in the portal's east column, the lava
 * fallen in front of both columns at the head's height and over it.
 */
export function lavaThroughPortal(lookup: Lookup, dug: Vec3, pos: Vec3Like, dimension: string): { onto: string | null; opened: Vec3[]; lava: Vec3[] } {
  const opened = portalCollapse(lookup, dug);
  if (opened.length === 0) return { onto: null, opened, lava: [] };
  const lava = lavaBesideCells(lookup, opened);
  if (lava.length === 0) return { onto: null, opened, lava };
  const gone = new Set([key(dug), ...opened.map(key)]);
  const after: Lookup = (p) => (gone.has(key(p)) ? OPEN : lookup(p));
  const cells = boxCells(pos);
  const feetY = Math.floor(pos.y + 0.001);
  for (const c of opened) {
    const run = lavaRun(after, c, lavaReach(dimension));
    const hit = run.find((r) => cells.some((b) => b.equals(r)));
    if (!hit) continue;
    const where = hit.y === feetY ? "the cell of the feet" : hit.y === feetY + 1 ? "the cell of the head" : "a cell the bot is in";
    return { onto: `it is a frame block of the lit portal at ${fmt(opened[0])}: the portal goes out with it, its ${opened.length} cells open, and the lava beside them at ${lava.slice(0, 3).map(fmt).join(", ")} runs in and on into ${where} at ${fmt(hit)}`, opened, lava };
  }
  return { onto: null, opened, lava };
}

// ---- way: out of the arrival portal on foot past the falls --------------------------------------------------------------

const DOWN = new Vec3(0, -1, 0);
const UP = new Vec3(0, 1, 0);

const HOT = new Set(["lava", "fire", "soul_fire", "magma_block", "campfire", "soul_campfire"]);
const ROUND = [...SIDES, new Vec3(1, 0, 1), new Vec3(1, 0, -1), new Vec3(-1, 0, 1), new Vec3(-1, 0, -1)];

/** 22c (way): a cell to stand in on the way (feet `cell`, the head over it): open, no lava or fire, a floor that is no hot block, no lava coming in. */
export function pocketStand(lookup: Lookup, cell: Vec3, dimension: string): boolean {
  const feet = lookup(cell);
  const head = lookup(cell.plus(UP));
  const floor = lookup(cell.plus(DOWN));
  if (!feet || !head || !floor) return false;
  if (feet.boundingBox !== "empty" || head.boundingBox !== "empty" || floor.boundingBox !== "block") return false;
  if (HOT.has(feet.name) || HOT.has(head.name) || HOT.has(floor.name) || feet.name === "water" || head.name === "water") return false;
  return !lavaComesInto(lookup, cell, dimension) && !lavaComesInto(lookup, cell.plus(UP), dimension) && !isLava(lookup(cell.offset(0, 2, 0)));
}

/** 22c (way): the end of the way: out of every portal block, and no running lava round it at the body's height (6d's walks go on from it). */
export function pocketOut(lookup: Lookup, cell: Vec3): boolean {
  const running = (c: Vec3): boolean =>
    ROUND.some((s) => {
      const b = lookup(c.plus(s));
      return !!b && isLava(b) && lavaLevel(b) >= 1;
    });
  return lookup(cell)?.name !== PORTAL && lookup(cell.plus(UP))?.name !== PORTAL && !running(cell) && !running(cell.plus(UP));
}

/** 22c (way): how far the way out of a portal is looked for (cells walked). */
export const POCKET_WAY_MAX = 6;

/**
 * 22c (way): the way on foot out of the portal from the feet's cell `from` (pure): the cells to walk through, a side step each,
 * on the feet's level, every one a stand (pocketStand: no lava in it or coming into it, a cool floor; a portal's cells too), to
 * the nearest out of the portal with no running lava round it (pocketOut); null when there is none within POCKET_WAY_MAX. The
 * walk keeps the body at each cell's middle (0.2 off the cells beside it), so a fall beside the way is passed, not touched.
 */
export function pocketWay(lookup: Lookup, from: Vec3, dimension: string): Vec3[] | null {
  const prev = new Map<string, Vec3 | null>([[key(from), null]]);
  let frontier = [from];
  for (let d = 0; d < POCKET_WAY_MAX && frontier.length > 0; d++) {
    const next: Vec3[] = [];
    for (const c of frontier) {
      for (const s of SIDES) {
        const n = c.plus(s);
        if (prev.has(key(n)) || !pocketStand(lookup, n, dimension)) continue;
        prev.set(key(n), c);
        if (pocketOut(lookup, n)) {
          const way: Vec3[] = [];
          for (let p: Vec3 | null = n; p && !p.equals(from); p = prev.get(key(p)) ?? null) way.unshift(p);
          return way;
        }
        next.push(n);
      }
    }
    frontier = next;
  }
  return null;
}

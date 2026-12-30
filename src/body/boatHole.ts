// Round 18b (docs/phases/18b.md), the owner's word of 2026-12-03 (translated): "to get straight down somewhere where nothing
// else works there is the boat, made for coming down from such heights; check why it could not be used. If the portal lay at
// an edge, the bot must build its way a little to where there is more land and come down there by boat."
//
// The case: 17k's review drill (docs/phases/17k.md, the coordinator's review; the same in 17k's own natural rep, section 4),
// z17a-s1's way back to its portal at (-2083, 33, 241). The walk in legs went up over the basalt delta and over the plate of
// soul sand and netherrack that roofs the portal's cave (y 44 to 53), dug down through it over the portal, and ended "no path
// from (-2082.5, 45.9, 243.3) ... no straight leg: north: not on a floor", 13 straight above the portal, on the plate's last
// layer of soul sand with 11 of the cave's air under it. Why the boat (5t, boatDrop.ts) took no part:
//   1. goTo asks whether the boat may help (nav.ts boatMayHelp: the goal 4 or more below, a boat carried, no danger) once,
//      before its walk, from where the walk starts: on the bridge's end at y 34 the portal (y 33) was no drop. The walk then
//      climbed 19 and came down to 13 over it, and its "no path" was the goTo's error with no second look (2 boats carried).
//   2. Asked, boatDown had no edge: in the pit the walk had dug, the floor whole round it, no cell beside a drop within 10
//      ("no edge with a drop of 4 or more within 10 blocks"). A player there digs the floor out beside it, sets the boat at the
//      hole's edge and drives into it.
// The changes (boatHoleKnobs):
//   afterWalk: in the Nether, goTo asks boatMayHelp again from where its walk ended (nav.ts walkThere), and a walk that had its
//      bridges already ends with the boat's why said; off: the start's answer only.
//   made: in the Nether, when boatDown finds no edge or none whose ride is safe and the goal lies straight below (within
//      MADE_WITHIN across), a boat edge is made at the bot's own floor level within MADE_SEARCH: a hole dug in the floor (two
//      long, two wide beside a wall that sets the boat to that side, else three; HOLE_DEPTH deep at most, open air under it),
//      the room for the boat and its rider over the floor block at its edge (two high), and the stand behind that block. Its place: where the ride from it, planned with the boat's own ticks
//      and judged by boatDown's own rules (judgeRide: down on ground, no lava within 1 of the landing nor under it, no ledge),
//      comes down safely, the landing nearest the goal first: where straight down would land at the lava's edge the hole goes
//      a little aside, over more land (the owner's word). The cells are dug with the body's own dig (mc.mine's: reach and
//      sight, no dig that lets lava or water in, none of the floor under the feet over a drop), the hole's from the stand;
//      then boatDown itself, which judges the made edge again by what the bot knows and sees (in the vanilla profile leaning
//      out over the hole, the landing in sight) and rides. Off: boatDown's refusal is the walk's, as before.
// The place is chosen on the loaded world, as the walks plan theirs (the pathfinder's, the legs'); the ride's go is boatDown's.
// Neither change outside the Nether (a goal below in the Overworld is a cave's, under the cave rules; the End's void).
//
// Round down2 (docs/phases/down2.md), the owner's choice of the way down after mode8 (docs/phases/mode8.md, section 5):
// twice in mode8's runs at an ancient city the model's mc.digDown came out in the ceiling of the city's hall, in a stair
// one block wide (C: on the ceiling's last layer at y -25 with 29 of air under it; E: on sculk at -32 with 10 under), and
// from there no call got down: mc.goTo found no way on land and "no edge with a drop of 4 or more within 10 blocks in
// sight" (the floor whole round the bot, as in 18b's pit), mc.digDown and mc.pillar(-n) no floor to dig down, mc.mine
// refused the floor under the feet, the water bucket no cell to pour into. It is 18b's case in the Overworld. So
// `overworld`: there too goTo makes a boat edge where boatDown has none, but only where the bot's own floor block stands
// over open air of BOAT_MIN_DROP or more down to ground (dropUnderFloor: no way down by digging there, the drop is the
// way), for a goal BOAT_MIN_DROP or more below, at any distance across (the walk goes on from the drop's foot). Where none
// can be made goTo's error says why, as in the Nether. After its runs with the model two more (down2's run of
// `ac2-city-centre` at C): `digAgain`, a cell of the edge whose dig ran out of time is dug once more (a stone pickaxe broke
// in the dig, which went on by hand, and the made edge ended "digging deepslate did not finish within 6 s"); and a refusal
// remembered holds only for a call judged with the same lowest landing (boatDrop.ts refusalKnobs). DOWN2=off: the line.
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { BOAT_MIN_DROP, DIRS, boatDown, botView, carriedBoat, findEdges, judgeRide, landingFloor, placeable, planFromEdge, refusalHolds, type BoatDownOptions, type BoatDownResult, type Dir, type DropView, type Refusal, type ViewBlock } from "./boatDrop";
import { BOAT_WIDTH } from "./boatPhysics";
import { throwIfAborted, waitFor, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { working } from "./lag";

/**
 * 18b: goTo asks for the boat again where its walk ended (afterWalk); a boat edge made where boatDown has none (made). down2:
 * the made edge in the Overworld too, from a floor over a drop (overworld).
 */
const DOWN2_ON = (process.env.DOWN2 ?? "on").trim().toLowerCase() !== "off";
export const boatHoleKnobs = { afterWalk: true, made: true, overworld: DOWN2_ON, digAgain: DOWN2_ON };
/** A boat edge is made only for a goal within this across of the bot (straight below: the walk's way down is the drop). */
export const MADE_WITHIN = 12;
/** Its floor block within this across of the bot, at the bot's floor level. */
export const MADE_SEARCH = 8;
/** The hole goes through at most this many layers of floor (then open air under it). */
export const HOLE_DEPTH = 2;
/** At most this many cells dug for it (the room and the hole). */
export const MADE_DIGS = 24;
/** A dug cell counts this much in a made edge's score (a block's walk is 1). */
const DIG_WEIGHT = 0.25;
/** The safe made edges looked for before the best is taken, and the edges judged at most. */
const MADE_KEEP = 4;
const MADE_JUDGE_MAX = 600;
/** The judging runs in slices of this long, the event loop let run between them (boatDrop's JUDGE_SLICE_MS). */
const SLICE_MS = 40;

const NO_DIG = new Set(["bedrock", "barrier", "obsidian", "crying_obsidian", "end_portal_frame", "reinforced_deepslate", "nether_portal", "end_portal", "end_gateway", "command_block", "chain_command_block", "repeating_command_block", "structure_block", "jigsaw", "light", "respawn_anchor", "ancient_debris", "spawner", "chest", "trapped_chest", "barrel", "ender_chest"]);
const FLUIDS = new Set(["lava", "water", "bubble_column"]);
const FALLS = /^(sand|red_sand|gravel|suspicious_sand|suspicious_gravel|.*_concrete_powder|anvil|chipped_anvil|damaged_anvil|pointed_dripstone)$/;

const key = (c: Vec3Like): string => `${c.x},${c.y},${c.z}`;
const fmt = (c: Vec3Like): string => `(${Math.round(c.x * 10) / 10}, ${Math.round(c.y * 10) / 10}, ${Math.round(c.z * 10) / 10})`;
const dirName = (d: Dir): string => (d.x === 1 ? "east" : d.x === -1 ? "west" : d.z === 1 ? "south" : "north");

/** The view with the cells in `dug` as air. */
export function withDug(view: DropView, dug: ReadonlySet<string>): DropView {
  return {
    block: (x, y, z) => (dug.has(`${x},${y},${z}`) ? { name: "air", shapes: [] } : view.block(x, y, z)),
    seen: (x, y, z) => view.seen(x, y, z)
  };
}

/** A boat edge to make: what is dug for it (the room over the floor block and the stand, the hole), and the ride it gives. */
export interface MadeEdge {
  /** The floor block the boat is set on, and the way off it into the hole. */
  floor: Vec3Like;
  dir: Dir;
  /** Which side of the floor block's line the hole's second column lies on (1: boatDrop's perp, -1: the other); a hole three wide: 1. */
  side: 1 | -1;
  /** The feet cell the bot digs the hole from and places the boat from (behind the floor block). */
  stand: Vec3Like;
  /** Cells over the floor level to dig (two high), and the floor's cells of the hole (the top layer first). */
  room: Vec3Like[];
  hole: Vec3Like[];
  /** The ride as planned with the cells dug: where it comes to rest, and how far down. */
  landing: Vec3Like;
  drop: number;
  score: number;
}

/** A made edge before its ride is judged (madeCandidates). */
export interface MadeCandidate {
  floor: Vec3Like;
  dir: Dir;
  side: 1 | -1;
  stand: Vec3Like;
  room: Vec3Like[];
  hole: Vec3Like[];
  /** A guess of its score (the walk, the hole's middle to the goal across, the digs): the order the rides are judged in. */
  guess: number;
}

export interface MadeOptions {
  toward?: { x: number; y?: number; z: number };
  maxDistance?: number;
  minDrop?: number;
  lowestY?: number;
  maxDigs?: number;
}

const solid = (b: ViewBlock | null): boolean => !!b && b.shapes.length > 0;

/**
 * Why a cell cannot be dug for the edge (null: it can): unknown, a fluid or a block no player digs here, a fluid beside it
 * that the dig would let in (unless that cell is dug too), a block over it that falls in.
 */
function undiggable(view: DropView, c: Vec3Like, dug: ReadonlySet<string>): string | null {
  const b = view.block(c.x, c.y, c.z);
  if (!b) return `${fmt(c)} is not loaded`;
  if (FLUIDS.has(b.name)) return `${b.name} at ${fmt(c)}`;
  if (NO_DIG.has(b.name)) return `${b.name} at ${fmt(c)}`;
  for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
    const n = { x: c.x + dx, y: c.y + dy, z: c.z + dz };
    if (dug.has(key(n))) continue;
    const nb = view.block(n.x, n.y, n.z);
    if (nb && FLUIDS.has(nb.name)) return `${nb.name} beside ${fmt(c)}`;
    if (dy === 1 && nb && FALLS.test(nb.name)) return `${nb.name} over ${fmt(c)}, which falls`;
  }
  return null;
}

/**
 * The boat edges that can be made at the floor level `floorY` (the block the bot stands on) within `maxDistance` across of
 * `feet`: for each floor block, way off and side, the room (two high over the stand behind it, over it and over the hole,
 * as wide as the hole) and the hole (two long beyond it, two wide beside a wall that sets the boat to that side, else three;
 * down through at most HOLE_DEPTH layers to open air), the cells that are solid there to dig. Not one with nothing to dig (an edge there is boatDown's), more than `maxDigs`, a cell
 * that cannot be dug, or no floor to stand on. Ordered by `guess`.
 */
export function madeCandidates(view: DropView, feet: Vec3Like, floorY: number, options: MadeOptions = {}): MadeCandidate[] {
  const max = options.maxDistance ?? MADE_SEARCH;
  const maxDigs = options.maxDigs ?? MADE_DIGS;
  const out: MadeCandidate[] = [];
  for (let dx = -max; dx <= max; dx++) {
    for (let dz = -max; dz <= max; dz++) {
      if (dx * dx + dz * dz > max * max) continue;
      const fx = feet.x + dx;
      const fz = feet.z + dz;
      if (!solid(view.block(fx, floorY, fz))) continue;
      for (const d of DIRS) {
        for (const side of [1, -1] as const) {
          const lat = { x: -d.z * side, z: d.x * side };
          const col = (along: number, l: number): { x: number; z: number } => ({ x: fx + d.x * along + lat.x * l, z: fz + d.z * along + lat.z * l });
          const stand = col(-1, 0);
          if (!solid(view.block(stand.x, floorY, stand.z))) continue;
          // The boat (1.375 wide) is set in the floor block's middle unless a block beside it at the boat's height shifts it toward
          // the hole's second column (boatDrop's findEdges): with none on the other side (open air over the floor) the hole is
          // three wide, else the boat would lie across a hole of two and never fall (the drill's open plate, 600 of 600 so).
          const opposite = col(0, -1);
          const wide = !solid(view.block(opposite.x, floorY + 1, opposite.z));
          if (wide && side === -1) continue;
          const lats = wide ? [-1, 0, 1] : [0, 1];
          const room: Vec3Like[] = [];
          const hole: Vec3Like[] = [];
          const cols = [col(-1, 0), ...[0, 1, 2].flatMap((along) => lats.map((l) => col(along, l)))];
          for (const c of cols) for (const y of [floorY + 1, floorY + 2]) if (solid(view.block(c.x, y, c.z))) room.push({ x: c.x, y, z: c.z });
          let deep = false;
          for (const c of [1, 2].flatMap((along) => lats.map((l) => col(along, l)))) {
            let layers = 0;
            for (let y = floorY; y > floorY - HOLE_DEPTH - 1; y--) {
              const b = view.block(c.x, y, c.z);
              if (!solid(b)) break;
              if (layers === HOLE_DEPTH) {
                deep = true;
                break;
              }
              hole.push({ x: c.x, y, z: c.z });
              layers++;
            }
            if (deep) break;
          }
          if (deep || hole.length === 0 || room.length + hole.length > maxDigs) continue;
          const dug = new Set([...room, ...hole].map(key));
          if ([...room, ...hole].some((c) => undiggable(view, c, dug) !== null)) continue;
          const middle = { x: fx + 0.5 + d.x * 2 + (wide ? 0 : lat.x * 0.5), z: fz + 0.5 + d.z * 2 + (wide ? 0 : lat.z * 0.5) };
          const t = options.toward;
          const guess = Math.hypot(stand.x - feet.x, stand.z - feet.z) + (t ? Math.hypot(middle.x - t.x, middle.z - t.z) : 0) + DIG_WEIGHT * dug.size;
          out.push({ floor: { x: fx, y: floorY, z: fz }, dir: d, side, stand: { x: stand.x, y: floorY + 1, z: stand.z }, room, hole: hole.sort((a, b) => b.y - a.y), guess });
        }
      }
    }
  }
  return out.sort((a, b) => a.guess - b.guess);
}

/** Why the candidate's ride is not safe, or the made edge: boatDown's own edge off its floor block (findEdges) judged with the cells dug. */
export function judgeMade(view: DropView, feet: Vec3Like, c: MadeCandidate, options: MadeOptions = {}): { edge: MadeEdge } | { why: string } {
  const minDrop = options.minDrop ?? BOAT_MIN_DROP;
  const dug = withDug(view, new Set([...c.room, ...c.hole].map(key)));
  const edges = findEdges(dug, c.stand, { maxDistance: 2, minDrop, dirs: [c.dir] }).filter((e) => e.floor.x === c.floor.x && e.floor.y === c.floor.y && e.floor.z === c.floor.z);
  if (edges.length === 0) return { why: "no edge off it with the cells dug" };
  let why = "";
  for (const e of edges.slice(0, 2)) {
    const room = placeable(dug, e.aim);
    if (room) {
      why = room;
      continue;
    }
    const plan = planFromEdge(e, dug);
    const v = judgeRide(plan, dug, { minDrop, ...(options.lowestY !== undefined ? { lowestY: options.lowestY } : {}) });
    if (!v.ok) {
      why = v.why;
      continue;
    }
    // Not into a portal, nor down beside one (the rider would be taken through it: a goal straight below is often the portal).
    const portal = portalNear(dug, plan.cells, v.landing);
    if (portal) {
      why = portal;
      continue;
    }
    const t = options.toward;
    const across = t ? Math.hypot(v.landing.x - t.x, v.landing.z - t.z) : 0;
    const down = t && typeof t.y === "number" ? Math.abs(v.landing.y - t.y) : 0;
    const walk = Math.hypot(e.stand.x - feet.x, e.stand.y - feet.y, e.stand.z - feet.z);
    const score = walk + across + down + DIG_WEIGHT * (c.room.length + c.hole.length);
    return { edge: { floor: c.floor, dir: c.dir, side: c.side, stand: e.stand, room: c.room, hole: c.hole, landing: v.landing, drop: v.drop, score } };
  }
  return { why };
}

/** A nether portal's cell on the ride's way or within 1 of where it comes to rest (its level and one over), or null. */
function portalNear(view: DropView, cells: ReadonlySet<string>, rest: Vec3Like): string | null {
  const look = (x: number, y: number, z: number): boolean => view.block(x, y, z)?.name === "nether_portal";
  for (const k of cells) {
    const [x, y, z] = k.split(",").map(Number);
    if (look(x, y, z)) return `a nether portal at (${x}, ${y}, ${z}) on the way down`;
  }
  const h = BOAT_WIDTH / 2;
  for (let x = Math.floor(rest.x - h) - 1; x <= Math.floor(rest.x + h) + 1; x++) {
    for (let z = Math.floor(rest.z - h) - 1; z <= Math.floor(rest.z + h) + 1; z++) {
      for (let y = Math.floor(rest.y); y <= Math.floor(rest.y) + 2; y++) if (look(x, y, z)) return `a nether portal at (${x}, ${y}, ${z}) within 1 of where it would land`;
    }
  }
  return null;
}

/** The made edges, judged, best first (the tests; boatDownMade judges the same in slices). */
export function madeEdges(view: DropView, feet: Vec3Like, floorY: number, options: MadeOptions = {}): MadeEdge[] {
  const safe: MadeEdge[] = [];
  let judged = 0;
  for (const c of madeCandidates(view, feet, floorY, options)) {
    if (judged >= MADE_JUDGE_MAX || safe.length >= MADE_KEEP) break;
    judged++;
    const r = judgeMade(view, feet, c, options);
    if ("edge" in r) safe.push(r.edge);
  }
  return safe.sort((a, b) => a.score - b.score);
}

/** The floor block the bot stands on: under the feet, soul sand's (0.875 high) as a full block's. */
export function floorYOf(feetY: number): number {
  return Math.floor(feetY - 0.25);
}

/** 18b: goTo asks for the boat again where its walk ended (boatHoleKnobs.afterWalk): in the Nether (the case's), as the made edge. */
export function askBoatAfterWalk(bot: Bot): boolean {
  return boatHoleKnobs.afterWalk && normalizeDimension(bot.game?.dimension) === "the_nether";
}

/**
 * 18b: whether a boat edge may be made for goTo's goal at `pos` (boatHoleKnobs.made): in the Nether, the goal straight below
 * (BOAT_MIN_DROP or more down, within MADE_WITHIN across). goTo asks it after boatDown found no safe edge. down2
 * (boatHoleKnobs.overworld): in the Overworld, the goal BOAT_MIN_DROP or more down at any distance across, with the bot's own
 * floor block over BOAT_MIN_DROP or more of open air to ground (dropUnderFloor).
 */
export function madeEdgeFits(bot: Bot, pos: Vec3Like): boolean {
  if (!boatHoleKnobs.made || !bot.entity) return false;
  const p = bot.entity.position;
  const dimension = normalizeDimension(bot.game?.dimension);
  if (dimension === "overworld") return boatHoleKnobs.overworld && pos.y <= p.y - BOAT_MIN_DROP && (dropUnderFloor(floorCells(bot), p, minYOfBot(bot)) ?? 0) >= BOAT_MIN_DROP;
  if (dimension !== "the_nether") return false;
  return pos.y <= p.y - BOAT_MIN_DROP && Math.hypot(pos.x - p.x, pos.z - p.z) <= MADE_WITHIN;
}

/** A cell as dropUnderFloor reads it: its name and whether it is a full block (a collision box); null when not loaded. */
export type FloorCell = (x: number, y: number, z: number) => { name: string; full: boolean } | null;

/**
 * down2 (pure): the open cells under the bot's own floor block (the block under the middle of its feet) before the first full
 * block, the ground; null where that floor is no full block, or what lies under it is a fluid, not loaded or the world's floor.
 */
export function dropUnderFloor(read: FloorCell, feet: Vec3Like, minY: number): number | null {
  const x = Math.floor(feet.x);
  const z = Math.floor(feet.z);
  const floorY = floorYOf(feet.y);
  if (!read(x, floorY, z)?.full) return null;
  let open = 0;
  for (let y = floorY - 1; y >= minY; y--) {
    const b = read(x, y, z);
    if (!b || FLUIDS.has(b.name)) return null;
    if (b.full) return open;
    open++;
  }
  return null;
}

function floorCells(bot: Bot): FloorCell {
  return (x, y, z) => {
    const b = typeof bot.blockAt === "function" ? bot.blockAt(new Vec3(x, y, z), false) : null;
    return b ? { name: b.name, full: b.boundingBox === "block" } : null;
  };
}

const minYOfBot = (bot: Bot): number => {
  const y = (bot.game as { minY?: number } | undefined)?.minY;
  return typeof y === "number" ? y : -64;
};

/** Where a made edge was last found to be none, and until when (the same floor looked at again would say the same). */
const refusals = new WeakMap<Bot, Refusal>();
const REFUSAL_MS = 60000;

function note(bot: Bot, what: string): void {
  (bot as unknown as { emit(event: string, what: string): void }).emit("boat_hole", what);
}

export interface BoatHoleResult extends BoatDownResult {
  /** What was made: the hole, its floor block and way, the cells dug. */
  made: string;
  dug: number;
}

/**
 * 18b: down by boat through a hole made in the floor (the file's head): the best made edge within MADE_SEARCH, its room and
 * hole dug, then boatDown. ActionError "failed" with why when none can be made or its making fails.
 */
export async function boatDownMade(ctx: ActionContext, options: BoatDownOptions = {}): Promise<BoatHoleResult> {
  const { bot } = ctx;
  throwIfAborted(ctx);
  if (!carriedBoat(bot)) throw new ActionError("missing_item", "a boat edge made: no boat carried");
  if (!bot.entity.onGround && !(await waitFor(ctx, () => bot.entity.onGround, 2000, 50))) throw new ActionError("failed", "a boat edge made: not standing on the ground");
  const r = refusals.get(bot);
  const here = bot.entity.position;
  const lowestY = landingFloor(bot, options);
  // down2 (boatDrop.ts refusalKnobs): a refusal judged with another lowest landing does not hold.
  if (refusalHolds(r, here, Date.now(), { lowestY })) throw new ActionError("failed", `${r!.why} (looked at here less than a minute ago)`);
  const floorY = floorYOf(here.y);
  const feet = { x: Math.floor(here.x), y: floorY + 1, z: Math.floor(here.z) };
  const minDrop = options.minDrop ?? BOAT_MIN_DROP;
  const o: MadeOptions = { ...(options.toward ? { toward: options.toward } : {}), minDrop, ...(lowestY !== undefined ? { lowestY } : {}) };
  // The loaded world, as the walks plan (the go is boatDown's, by its own sight rules).
  const view = botView(bot, false);
  const candidates = working("a boat edge's places", () => madeCandidates(view, feet, floorY, o));
  const safe: MadeEdge[] = [];
  const whys = new Map<string, number>();
  let judged = 0;
  let sliceFrom = Date.now();
  for (const c of candidates) {
    if (judged >= MADE_JUDGE_MAX || safe.length >= MADE_KEEP) break;
    if (Date.now() - sliceFrom >= SLICE_MS) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      throwIfAborted(ctx);
      sliceFrom = Date.now();
    }
    judged++;
    const j = working("a made boat edge's ride judged", () => judgeMade(view, feet, c, o));
    if ("edge" in j) safe.push(j.edge);
    else {
      const w = j.why.replace(/\(-?[\d.]+, -?[\d.]+, -?[\d.]+\)/g, "(...)").replace(/-?\d+(\.\d+)?/g, "n").slice(0, 80);
      whys.set(w, (whys.get(w) ?? 0) + 1);
    }
  }
  if (safe.length === 0) {
    const top = [...whys.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([w, n]) => `${n}: ${w}`).join("; ");
    const why = candidates.length === 0 ? `no boat edge to make within ${MADE_SEARCH} at the floor's level y ${floorY} (no hole of ${HOLE_DEPTH} or less with room to dig)` : `no boat edge to make within ${MADE_SEARCH} whose ride lands safely (${judged} judged${top ? `: ${top}` : ""})`;
    refusals.set(bot, { at: { x: here.x, y: here.y, z: here.z }, until: Date.now() + REFUSAL_MS, why, lowestY });
    note(bot, `refused: ${why}`);
    throw new ActionError("failed", why);
  }
  safe.sort((a, b) => a.score - b.score);
  const e = safe[0];
  const made = `a hole ${dirName(e.dir)} of the floor block at ${fmt(e.floor)} (${e.room.length} of room and ${e.hole.length} of floor dug), a ride of ${e.drop} to ${fmt(e.landing)}`;
  note(bot, `making ${made}`);
  const dug = await makeEdge(ctx, e);
  note(bot, `made: ${dug} dug; boatDown from the stand at ${fmt(e.stand)}`);
  const down = await boatDown(ctx, options);
  return { ...down, made, dug };
}

const at = (bot: Bot, cell: Vec3Like): boolean => {
  const p = bot.entity.position;
  return Math.floor(p.x) === cell.x && Math.floor(p.z) === cell.z && Math.abs(p.y - cell.y) < 0.6;
};

/** Digs the edge's room (nearest first), walks to its stand, digs its hole from there (the top layer first). The cells dug. */
async function makeEdge(ctx: ActionContext, e: MadeEdge): Promise<number> {
  const { bot } = ctx;
  const { mine } = await import("./blocks");
  const { runGoal } = await import("./nav");
  const solidNow = (c: Vec3Like): boolean => bot.blockAt(new Vec3(c.x, c.y, c.z))?.boundingBox === "block";
  const near = (c: Vec3Like): number => bot.entity.position.distanceTo(new Vec3(c.x + 0.5, c.y + 0.5, c.z + 0.5));
  let dug = 0;
  const dig = async (c: Vec3Like): Promise<void> => {
    throwIfAborted(ctx);
    if (!solidNow(c)) return;
    try {
      await mine(ctx, c, { pickUp: false });
    } catch (error) {
      // down2 (digAgain): a dig whose time ran out is dug once more (the run's stone pickaxe broke in the dig, which went on
      // by hand past its limit; the next dig takes another tool).
      if (!boatHoleKnobs.digAgain || !(error instanceof ActionError) || error.code !== "timeout" || !solidNow(c)) throw error;
      throwIfAborted(ctx);
      await mine(ctx, c, { pickUp: false });
    }
    dug++;
  };
  for (const c of [...e.room].sort((a, b) => near(a) - near(b))) await dig(c);
  if (!at(bot, e.stand)) await runGoal(ctx, new goals.GoalNear(e.stand.x, e.stand.y, e.stand.z, 0.5), 20000, `to the stand of a boat edge at ${fmt(e.stand)}`);
  await waitFor(ctx, () => bot.entity.onGround || null, 1500, 50);
  if (!at(bot, e.stand)) throw new ActionError("failed", `a boat edge made: the walk to its stand at ${fmt(e.stand)} ended at ${fmt(bot.entity.position)}`);
  for (const c of [...e.hole].sort((a, b) => b.y - a.y || near(a) - near(b))) await dig(c);
  return dug;
}

/** For the tests. */
export const forTests = { undiggable };

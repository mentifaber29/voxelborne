// Round 8w (docs/phases/8w.md): out of fire on foot, clear of it. z5b-s2 (172.98 min, "burned to a crisp while fighting
// Ghast") stood in a field of fires a ghast's bursts had set about it, soul fire on soul sand and soul soil, fire on gravel.
// out_of_fire (reflexes.ts escapeBurning) took the nearest footing with no fire in it, held the forward key (and the jump,
// the cell being "one up" from the floor of a soul sand block, whose top is 0.875) and let go at the first tick the body
// touched no fire: three times in the air of that jump, over the fire a level below, once at the fire's edge; each time the
// landing or the last steps put the bot in the next fire within 0.05 to 0.9 s. On fire 22 s on end, with no water in the
// Nether, from 19.7 to 2.
// What a player does there: steps out of the fires onto ground with none in or beside the place he stands, and stops
// there, on his feet. So, for the fire only (lava and magma keep their way): the feet's level as the floor's top gives it
// (a soul sand floor is no step up), a cell with no fire in it or beside it (the body's box half a block wider round, at
// the feet and the head, so a soul sand floor's fire a level down beside counts too) where one is within a few rings of
// the nearest footing, the way to it through no fire where such a cell is; walked to with the look on it, and out only on
// the ground, in no fire and clear of it (or at the cell, when there was none clear). The rules of the drop and the lava
// beside a cell (5i, 5x) are the caller's, as before.
// Round 11c (docs/phases/11c.md): never over lava. z10u-s7 (118.8 min, "burned to a crisp while fighting Ghast"): a ghast's
// burst set the bot on a 2x1 island of magma and basalt in a basalt delta's lava lake (lava level with the floor all round)
// into a fire; the nearest footing was a 1x1 basalt pillar two north, across a lava cell in the floor. The walk crossed it:
// the step guard let go of the keys and the drift's hold held sneak (nav.ts), and this walk pressed forward and let go of the
// sneak again 50 ms later, three times; the body dipped into the lava (alight 15 s, no water in the Nether) and stood on
// the pillar, lava on every side, until a fire there sent it back across the lava, dead. So: no way with lava on it
// (magmaWayOff.ts lavaOnWay, the way off magma's rule), the walk ended where the guard lets go (`edgeStops`, as off_magma's
// since 9s), and with no way out on foot clear of lava, or none walked, the fire the body is in punched out by hand.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { guarded, sleep, throwIfAborted, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { lavaOnWay, type ColumnMemo } from "./magmaWayOff";
import { DRIFT_DONE, keysLetGoAt, stopNavigation } from "./nav";
import { fireCellsAt } from "./wallFire";

export type FireLookup = (p: Vec3) => { name: string; boundingBox: string; shapes?: number[][] } | null;

const FIRES = new Set(["fire", "soul_fire"]);
/** A body's half width (the player's box 0.6 across). */
const HALF = 0.3;
const BODY_HEIGHT = 1.8;
/** Clear of the fire: the body's box this much wider round touches none (a cell beside the body's, at the feet and the head). */
export const CLEAR_MARGIN = 0.5;
/** Rings past the nearest footing's that a cell clear of the fire is looked for in. */
const WIDER = 3;
/** The way to a cell through a fire costs as this many blocks more. */
const CROSS_COST = 2;
/** At the cell: the body's middle this near its middle (the keys let go nearer). */
const AT_CELL = 0.35;
const LET_GO_AT = 0.2;
/** At a cell with a fire beside (no clear one about): the middle within this, at rest; let go this near, at a sneak from PRECISE_SLOW. */
const PRECISE_AT = 0.15;
const PRECISE_LET_GO = 0.08;
const PRECISE_SLOW = 0.6;
/** A walk at a sprint lets the sprint go this near its cell. */
const SPRINT_UNTIL = 1.2;
/** The walk's time (the reaction's limit is 6 s). */
const WALK_MS = 5800;
/** Keys held this long with the body moved under 0.15 across: the walk is held up (a jump in place is no way). */
const STALL_MS = 1000;
/** The most a cell's floor may stand over the floor the bot stands on: a jump lifts the feet 1.25. */
const MAX_RISE = 1.2;
const EYE = 1.62;

export interface Box {
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
}

/** The body's box with its feet at `p`, `margin` wider round across (not up or down). */
export function bodyBox(p: Vec3Like, margin = 0): Box {
  const h = HALF + margin;
  return { x0: p.x - h, y0: p.y, z0: p.z - h, x1: p.x + h, y1: p.y + BODY_HEIGHT, z1: p.z + h };
}

/** The fire cells the box overlaps (as the game counts the cells a body is in: reflexes.ts inFire), as "x,y,z". */
export function firesInBox(isFire: (x: number, y: number, z: number) => boolean, b: Box): string[] {
  const out: string[] = [];
  for (let x = Math.floor(b.x0); x <= Math.floor(b.x1 - 1e-6); x++) {
    for (let z = Math.floor(b.z0); z <= Math.floor(b.z1 - 1e-6); z++) {
      for (let y = Math.floor(b.y0); y <= Math.floor(b.y1 - 1e-6); y++) if (isFire(x, y, z)) out.push(`${x},${y},${z}`);
    }
  }
  return out;
}

const fireAt = (lookup: FireLookup) => (x: number, y: number, z: number): boolean => FIRES.has(lookup(new Vec3(x, y, z))?.name ?? "");

/** The top of a floor block within its cell (1 for a full block, 0.875 for soul sand), from its shape. */
export function floorTop(block: { boundingBox: string; shapes?: number[][] } | null): number {
  if (!block || block.boundingBox !== "block") return 1;
  const tops = (block.shapes ?? []).map((s) => s[4]).filter((v) => typeof v === "number");
  return tops.length ? Math.min(1, Math.max(...tops)) : 1;
}

/** The floor under the body's box (the highest block under its corners, down to 3 below the feet): its top and the feet's level over it. */
export function floorUnder(lookup: FireLookup, here: Vec3Like): { top: number; level: number } | null {
  const from = Math.floor(here.y + 0.2) - 1;
  for (let y = from; y >= Math.floor(here.y) - 3; y--) {
    let top: number | null = null;
    for (const dx of [-HALF, HALF]) {
      for (const dz of [-HALF, HALF]) {
        const b = lookup(new Vec3(Math.floor(here.x + dx), y, Math.floor(here.z + dz)));
        if (b?.boundingBox === "block" && y + floorTop(b) <= here.y + 0.05) top = Math.max(top ?? -Infinity, y + floorTop(b));
      }
    }
    if (top !== null) return { top, level: y + 1 };
  }
  return null;
}

/** Where the feet stand in `cell` (its floor's top). */
export function feetIn(lookup: FireLookup, cell: Vec3): number {
  return cell.y - 1 + floorTop(lookup(cell.offset(0, -1, 0)));
}

/** A cell a body stands in out of the fire: room for it with no fire or lava at the feet or the head, over a floor that is a block, not magma. */
export function standableOutOfFire(lookup: FireLookup, cell: Vec3): boolean {
  const at = lookup(cell);
  const above = lookup(cell.offset(0, 1, 0));
  const below = lookup(cell.offset(0, -1, 0));
  const burns = (name: string): boolean => name === "lava" || FIRES.has(name);
  return !!at && !!above && !!below && at.boundingBox === "empty" && !burns(at.name) && above.boundingBox === "empty" && !burns(above.name) && below.boundingBox === "block" && below.name !== "magma_block";
}

export interface FireWayOut {
  cell: Vec3;
  /** No fire in the cell or beside it (a body there clear of it by CLEAR_MARGIN). */
  clear: boolean;
  /** The straight way to it goes through a fire the body is not in now. */
  crosses: boolean;
  /** Beside a deadly drop or lava (the caller's rule): taken only with no other. */
  edge: boolean;
  ring: number;
}

/**
 * The cell to step to out of the fire from `here` (the feet), or null with no footing within `look`. The old rule first
 * (reflexes.ts escapeBurning, 5i and 5x): the nearest ring with a footing, within it a cell beside no deadly drop or lava
 * (`edge` false), a ring more looked at for one. 8w: among the cells beside no drop, one clear of the fire within WIDER
 * rings more with room for the straight walk to it (openWay), the nearest, its way through no fire where one is as near
 * (CROSS_COST); with none clear, the nearest as before (one with room first). 11c: no cell whose straight way has lava on
 * it (magmaWayOff.ts lavaOnWay: a hole in the floor with lava in it, lava at the feet or the head), how many counted in
 * `told`. Pure but for the lookups, for the tests.
 */
export function wayOutOfFire(lookup: FireLookup, here: Vec3Like, edge: (cell: Vec3) => boolean, look = 6, told?: { acrossLava: number }): FireWayOut | null {
  // The level from the floor under the body, not from the feet's height: the reaction may start in the air (a jump, a
  // bounce off the fire; 8w's trial merge: from y 35.88 over a floor at 35.0 a cell "one up" was two up, out of reach).
  const floor = floorUnder(lookup, here);
  const feet = new Vec3(Math.floor(here.x), floor ? floor.level : Math.floor(here.y + 0.2), Math.floor(here.z));
  const feetFrom = floor ? floor.top : here.y;
  // The fires about, once (the boxes below ask them often).
  const fires = new Set<string>();
  for (let x = feet.x - look - 2; x <= feet.x + look + 2; x++) {
    for (let z = feet.z - look - 2; z <= feet.z + look + 2; z++) {
      for (let y = feet.y - 3; y <= feet.y + 5; y++) if (FIRES.has(lookup(new Vec3(x, y, z))?.name ?? "")) fires.add(`${x},${y},${z}`);
    }
  }
  const isFire = (x: number, y: number, z: number): boolean => fires.has(`${x},${y},${z}`);
  const startIn = new Set(firesInBox(isFire, bodyBox(here)));
  const memo: ColumnMemo = new Map();
  const found: Array<FireWayOut & { cost: number; feetY: number }> = [];
  for (let r = 1; r <= look; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        // From a floor a jump reaches one block up, no more (escapeBurning's two up are for climbing out of lava).
        for (let dy = -1; dy <= 1; dy++) {
          const cell = feet.offset(dx, dy, dz);
          if (!standableOutOfFire(lookup, cell)) continue;
          const feetY = feetIn(lookup, cell);
          // Reached on foot: at most a jump up from the floor it stands on (a jump lifts the feet 1.25).
          if (feetY - feetFrom > MAX_RISE) continue;
          // 11c (z10u-s7): never over lava, nor along it within the body's reach (the way off magma's rule, 9h and 9s): the
          // straight walk to the pillar crossed a lava cell level with the floor and the body dipped into it.
          if (lavaOnWay(lookup, here, cell, feet.y, memo)) {
            if (told) told.acrossLava += 1;
            continue;
          }
          const clear = firesInBox(isFire, bodyBox({ x: cell.x + 0.5, y: feetY, z: cell.z + 0.5 }, CLEAR_MARGIN)).length === 0;
          found.push({ cell, clear, crosses: false, edge: edge(cell), ring: r, cost: Math.hypot(dx, dz) + Math.abs(dy) * 0.5, feetY });
        }
      }
    }
  }
  if (found.length === 0) return null;
  // The walk is straight (no pathfinder): a cell with no room on the way (behind a wall) would hold the bot against it,
  // in the fire; such cells only when no other is.
  const open = new Map<string, boolean>();
  const walkable = (f: (typeof found)[number]): boolean => {
    const k = f.cell.toString();
    if (!open.has(k)) open.set(k, openWay(lookup, here, f.cell, feet.y));
    return open.get(k)!;
  };
  const best = (list: typeof found): (typeof found)[number] | undefined => list.sort((a, b) => a.cost + (a.crosses ? CROSS_COST : 0) - (b.cost + (b.crosses ? CROSS_COST : 0)))[0];
  const minRing = (list: typeof found): number => Math.min(...list.map((f) => f.ring));
  const choose = (cells: typeof found): (typeof found)[number] | undefined => {
    if (cells.length === 0) return undefined;
    const first = minRing(cells);
    // The old rule: the nearest ring with a footing, within it one beside no deadly drop or lava, a ring more looked at.
    const safe = cells.filter((f) => !f.edge && f.ring <= first + 1);
    if (safe.length > 0) {
      const ring = minRing(safe);
      // 8w: one clear of the fire within WIDER rings more, its way through no fire where one is as near.
      const clear = cells.filter((f) => !f.edge && f.clear && f.ring <= ring + WIDER);
      for (const f of clear) f.crosses = crossesFire(isFire, here, f.cell, f.feetY, startIn);
      return best(clear) ?? best(safe.filter((f) => f.ring === ring));
    }
    // Beside a drop or lava only: within the nearest ring (no further along an edge), one clear of the fire first.
    const edgeRing = cells.filter((f) => f.ring === first);
    return best(edgeRing.filter((f) => f.clear)) ?? best(edgeRing);
  };
  const pick = choose(found.filter(walkable)) ?? choose(found);
  if (!pick) return null;
  const { cell, clear: isClear, crosses, edge: isEdge, ring: r } = pick;
  return { cell, clear: isClear, crosses, edge: isEdge, ring: r };
}

/**
 * Whether the body's straight way from `here` to the middle of `cell` has room for it: no block at the higher of the two
 * levels or the one over it in a column the body passes (a step up onto the cell's floor and a step down are room).
 */
export function openWay(lookup: FireLookup, here: Vec3Like, cell: Vec3, level: number): boolean {
  const to = { x: cell.x + 0.5, z: cell.z + 0.5 };
  const top = Math.max(level, cell.y);
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - here.x, to.z - here.z) / 0.25));
  for (let i = 1; i <= steps; i++) {
    const x = here.x + ((to.x - here.x) * i) / steps;
    const z = here.z + ((to.z - here.z) * i) / steps;
    for (let cx = Math.floor(x - HALF); cx <= Math.floor(x + HALF - 1e-6); cx++) {
      for (let cz = Math.floor(z - HALF); cz <= Math.floor(z + HALF - 1e-6); cz++) {
        for (const y of [top, top + 1]) if (lookup(new Vec3(cx, y, cz))?.boundingBox === "block") return false;
      }
    }
  }
  return true;
}

/** Whether the body's straight way from `from` (the feet) to the middle of `cell` goes through a fire it is not in now. */
export function wayThroughFire(lookup: FireLookup, from: Vec3Like, cell: Vec3): boolean {
  const isFire = fireAt(lookup);
  return crossesFire(isFire, from, cell, feetIn(lookup, cell), new Set(firesInBox(isFire, bodyBox(from))));
}

/** Whether the body's straight way from `here` to the middle of `cell` goes through a fire it is not in now (`startIn`). */
function crossesFire(isFire: (x: number, y: number, z: number) => boolean, here: Vec3Like, cell: Vec3, feetY: number, startIn: Set<string>): boolean {
  const to = { x: cell.x + 0.5, z: cell.z + 0.5 };
  const length = Math.hypot(to.x - here.x, to.z - here.z);
  const steps = Math.max(1, Math.ceil(length / 0.2));
  const y0 = Math.min(here.y, feetY);
  const y1 = Math.max(here.y, feetY) + BODY_HEIGHT;
  for (let i = 1; i <= steps; i++) {
    const s = i / steps;
    const x = here.x + (to.x - here.x) * s;
    const z = here.z + (to.z - here.z) * s;
    const box = { x0: x - HALF, y0, z0: z - HALF, x1: x + HALF, y1, z1: z + HALF };
    if (firesInBox(isFire, box).some((key) => !startIn.has(key))) return true;
  }
  return false;
}

/**
 * The walk out of the fire (out_of_fire's, reflexes.ts escapeBurning with no lava and no magma): to the cell wayOutOfFire
 * gives, the look on its middle and the forward key held (no sprint: 5i), the jump only near a cell a level up; out only on
 * the ground with the body in no fire and clear of it by CLEAR_MARGIN, or at the cell (one not clear, the only one). With
 * no footing about, on the way it faces, out once out (the old step). Every key let go at the end.
 * 11c: no way with lava on it (wayOutOfFire); a step the guard holds back ends the walk there, the drift held (`edgeStops`,
 * nav.ts keepStepsOnTheirLanding); with footings about but every one across lava, no walk; and still in the fire after that
 * (no way clear of lava, or none walked), the fire the body is in punched out by hand (punchOutFiresInBody).
 */
export async function stepOutOfFire(ctx: ActionContext, edge: (cell: Vec3) => boolean): Promise<string> {
  const { bot } = ctx;
  const lookup: FireLookup = (p) => bot.blockAt(p);
  const isFire = fireAt(lookup);
  const inFireNow = (): boolean => firesInBox(isFire, bodyBox(bot.entity.position)).length > 0;
  const out = (): boolean => bot.entity.onGround && !inFireNow();
  const clearNow = (): boolean => firesInBox(isFire, bodyBox(bot.entity.position, CLEAR_MARGIN)).length === 0;
  const start = Date.now();
  const deadline = start + WALK_MS;
  const given = new Set<string>();
  let last = "no way out";
  // A walk held up on its way (a block the look did not see, a burst's crater, a jump in place), or its cell alight
  // meanwhile (a burst's fire), chooses again at once from where it stands, those cells last.
  for (let tries = 0; tries < 5 && Date.now() < deadline - 300; tries++) {
    const from = bot.entity.position.clone();
    const told = { acrossLava: 0 };
    const way = wayOutOfFire(lookup, from, (cell) => edge(cell) || given.has(cell.toString()), 6, told);
    // 11c: footings about, every one across lava: no step as it faces (the old step's, with no footing at all).
    if (!way && told.acrossLava > 0) {
      tellWay(bot, { from: roundTo(from), cell: null, acrossLava: told.acrossLava, walked: "none", at: roundTo(bot.entity.position) });
      last = `no way out on foot clear of lava (${told.acrossLava} ${told.acrossLava === 1 ? "footing" : "footings"} about, each across it)`;
      break;
    }
    const target = way?.cell ?? null;
    const walked = await walkToCell(ctx, target, {
      ms: deadline - Date.now(),
      sprint: false,
      // 11c: the guard's let-go stands (the walk pressed forward again and let go of the drift's sneak each 50 ms, z10u-s7).
      edgeStops: true,
      done: (atCell) => out() && (!target || atCell || clearNow()),
      stale: (atCell) => !!target && (!standableOutOfFire(lookup, target) || (atCell && !out() && bot.entity.onGround)),
      precise: !!way && !way.clear
    });
    tellWay(bot, { from: roundTo(from), cell: target ? target.toString() : null, clear: way?.clear ?? null, crosses: way?.crosses ?? null, edge: way?.edge ?? null, ring: way?.ring ?? null, acrossLava: told.acrossLava, walked, at: roundTo(bot.entity.position) });
    last = target ? `the way to ${target} ${walked === "done" ? "walked" : walked === "time" ? "not walked in time" : walked === "edge" ? "held at an edge (the step would miss its landing)" : "held up"}` : walked === "edge" ? "no footing about, held at an edge" : "no footing about";
    if (walked === "done" || !target) break;
    given.add(target.toString());
  }
  // 11c: still in the fire: the fire punched out where the body is, as a player does (fire has no hardness); in the air too
  // (the drill's first tick after the bot was set down, the run's landing from the burst's push: in_fire at y 70.2).
  const punched = inFireNow() ? await punchOutFiresInBody(ctx) : [];
  const hand = punched.length > 0 ? `; ${last}: the fire at ${punched.join(" and ")} punched out` : "";
  // "Out" only when out: a walk that failed or ran out of time with the body in fire says so (8w's trial merge: "done" in
  // the air over the fire after a time-out, in it again 0.06 s later).
  const at = roundTo(bot.entity.position);
  const secs = ((Date.now() - start) / 1000).toFixed(1);
  if (out()) return `out of the fire at (${at}) after ${secs} s${clearNow() ? ", clear of it" : ", a fire beside"}${hand}`;
  return `still ${inFireNow() ? "in the fire" : "in the air"} at (${at}) after ${secs} s: ${last}${punched.length > 0 ? `; the fire at ${punched.join(" and ")} punched out` : ""}`;
}

/**
 * 11c: the fires the body's cells hold punched out by hand, one hit each (fire has no hardness), the feet's level first, as
 * a player does where no step out of them keeps off lava (wallFire.ts punchOutFireAtFeet's hit, 10e, and the blaze cage's,
 * 9r). The cells punched out, as "(x, y, z)".
 */
export async function punchOutFiresInBody(ctx: ActionContext): Promise<string[]> {
  const { bot } = ctx;
  const isFire = fireAt((p) => bot.blockAt(p));
  const out: string[] = [];
  for (let i = 0; i < 4; i++) {
    throwIfAborted(ctx);
    const cell = fireCellsAt(isFire, bot.entity.position)[0];
    const block = cell ? bot.blockAt(cell) : null;
    if (!cell || !block) break;
    try {
      await ctx.hand.run(() => guarded(ctx, bot.dig(block, true), { timeoutMs: 1500, what: "punching out the fire it stands in" }));
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
      break;
    }
    if (isFire(cell.x, cell.y, cell.z)) break;
    out.push(`(${cell.x}, ${cell.y}, ${cell.z})`);
  }
  tellWay(bot, { punched: out, at: roundTo(bot.entity.position) });
  return out;
}

const roundTo = (p: Vec3): string => `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`;

/** Each way out and how its walk ended, for the trace and the tests (a bot event; nothing in the body listens). */
function tellWay(bot: Bot, data: Record<string, unknown>): void {
  try {
    (bot as unknown as { emit(event: string, data: unknown): void }).emit("fire_way", data);
  } catch {
    // the trace's trouble only
  }
}

/** 9s: a walk ended at an edge waits this long at most for the drift's hold to stop the body. */
const EDGE_SETTLE_MS = 1000;

/**
 * A walk by the keys to the middle of `cell` (null: on as the bot faces), the look on it, a jump where the floor ahead
 * rises more than a step (anywhere on the way), until `done` (given whether the body is at the cell, on its level) or the
 * time; "stalled" when the keys held moved it under 0.15 in a second (`stallMs`), or `stale` says the cell is no way out
 * now. 9s, with `edgeStops`: "edge" once the step guard (nav.ts keepStepsOnTheirLanding) has let go of the keys for a
 * step that would miss its landing, the keys not pressed again and the drift's sneak (holdTheDriftAtEdges) left to hold
 * the body until it is still (z9r-s3: the walk's next press undid the guard's let-go and the hold's sneak three times, a
 * walking step each tick, into the lava). Every key let go at the end.
 */
export async function walkToCell(ctx: ActionContext, cell: Vec3 | null, options: { ms: number; sprint: boolean; done: (atCell: boolean) => boolean; stale?: (atCell: boolean) => boolean; precise?: boolean; stallMs?: number; edgeStops?: boolean }): Promise<"done" | "time" | "stalled" | "edge"> {
  const { bot } = ctx;
  stopNavigation(bot);
  const began = Date.now();
  const deadline = began + options.ms;
  let mark = { at: bot.entity.position.clone(), t: Date.now() };
  try {
    for (;;) {
      throwIfAborted(ctx);
      // (Strictly after the walk began: a let-go of the walk before, the pathfinder's, in the same millisecond is not this walk's.)
      if (options.edgeStops && keysLetGoAt(bot) > began) {
        // The guard's let-go stands: no key pressed again; the drift's own sneak (or none) until the body is still.
        for (const k of ["forward", "back", "left", "right", "jump", "sprint"] as const) bot.setControlState(k, false);
        const until = Date.now() + EDGE_SETTLE_MS;
        while (Date.now() < until && (Math.hypot(bot.entity.velocity.x, bot.entity.velocity.z) >= DRIFT_DONE || !bot.entity.onGround)) await sleep(ctx, 50);
        return "edge";
      }
      const p = bot.entity.position;
      const level = Math.floor(p.y + 0.2);
      const off = cell ? Math.hypot(cell.x + 0.5 - p.x, cell.z + 0.5 - p.z) : Infinity;
      // 8w (the trial merge's ghast 2): a cell with a fire beside is stood in at its middle and at rest (the body 0.2 off
      // the fire there), not 0.35 off it still coasting.
      const letGo = options.precise ? PRECISE_LET_GO : LET_GO_AT;
      const settled = bot.entity.onGround && Math.hypot(bot.entity.velocity.x, bot.entity.velocity.z) < 0.01;
      const atCell = !!cell && level === cell.y && (options.precise ? off <= PRECISE_AT && settled : off <= AT_CELL);
      if (options.done(atCell)) return "done";
      if (Date.now() >= deadline) return "time";
      if (options.stale?.(atCell)) return "stalled";
      if (cell && off > letGo) {
        if (Math.hypot(p.x - mark.at.x, p.z - mark.at.z) >= 0.15) mark = { at: p.clone(), t: Date.now() };
        else if (Date.now() - mark.t >= (options.stallMs ?? STALL_MS)) return "stalled";
        await bot.lookAt(new Vec3(cell.x + 0.5, p.y + EYE, cell.z + 0.5), true);
        bot.setControlState("forward", true);
        // The last of the way to a precise stand, on the cell's level already, at a sneak (a third of the speed: it stops
        // where it is let go; not before a step down, which a sneak does not take).
        const slow = !!options.precise && off < PRECISE_SLOW && level === cell.y;
        // A sprint only while the cell is more than a stride off: it stops at the cell, not past it.
        bot.setControlState("sprint", options.sprint && !slow && off > SPRINT_UNTIL);
        bot.setControlState("sneak", slow);
        bot.setControlState("jump", bot.entity.onGround && riseAhead(bot, cell, p));
      } else {
        // At the cell: still while it settles; with no cell, on as it faces.
        mark = { at: p.clone(), t: Date.now() };
        bot.setControlState("forward", !cell);
        bot.setControlState("sprint", false);
        bot.setControlState("sneak", false);
        bot.setControlState("jump", false);
      }
      await sleep(ctx, 50);
    }
  } finally {
    bot.clearControlStates();
  }
}

/** Whether the floor half a block ahead toward `cell` rises more than a step (0.6) and no more than a jump (1.25) over the feet. */
function riseAhead(bot: Bot, cell: Vec3, p: Vec3): boolean {
  const dx = cell.x + 0.5 - p.x;
  const dz = cell.z + 0.5 - p.z;
  const n = Math.hypot(dx, dz) || 1;
  const ax = Math.floor(p.x + (dx / n) * (HALF + 0.3));
  const az = Math.floor(p.z + (dz / n) * (HALF + 0.3));
  for (let y = Math.floor(p.y); y <= Math.floor(p.y) + 1; y++) {
    const b = bot.blockAt(new Vec3(ax, y, az));
    if (b?.boundingBox !== "block") continue;
    const rise = y + floorTop(b) - p.y;
    if (rise > 0.6 && rise <= 1.25) return true;
  }
  return false;
}

/** Whether a body standing in `cell` would be clear of the fire (none in it or beside it), by the lookups. */
export function cellClearOfFire(lookup: FireLookup, cell: Vec3): boolean {
  return firesInBox(fireAt(lookup), bodyBox({ x: cell.x + 0.5, y: feetIn(lookup, cell), z: cell.z + 0.5 }, CLEAR_MARGIN)).length === 0;
}


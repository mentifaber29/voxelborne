// Round 9x (docs/phases/9x.md): the blaze cage at a spawner whose room holds lava. z9d-s5's throne spawner (9n's
// fixture) stood in a basalt delta's lava: the delta's pool lies at y 66 over the throne's open top, its sources over
// the room's air, and the lava falls into the room round the spawner. The cage refused it ("lava inside the spawner's
// room"); the run searched on for hours. Now the room is made safe first, as a player does it: the lava's sources that
// feed the room are stopped, each with a carried block put into it from a stand where the bot is not beside lava, then
// the flow left in the room drains, and the cage is built as before. Where it cannot be done (lava from further off,
// too much, no stand, not enough blocks), the cage refuses as before, with the reason.
//
// What lava does (the game's flowing fluid, the Nether's lava: a tick every 10 game ticks, a level lost a block): a
// source (level 0) stays; a cell with air or lava under it flows down (the cell under it "falling", level 8 or more);
// a cell on a floor spreads to the sides, a level more each block (1 to 7). So the lava in a cell comes from the cell
// over it (a falling one) or from a side with a lower level (a flowing one; a source or a falling cell spreads as 0):
// traced up that way from the room's lava, the trace ends in the sources that feed the room (lavaFeeds). A source
// filled with a block is gone; the lava it fed drains within seconds. Pure: what the bot knows of the cells comes in
// through a lookup, the sight test is passed in (the body's on the server; cagePlan.ts's cell sight in the unit tests).
import { EYE, REACH, inBox, key, kindOf, type Box, type SightTest, type V3 } from "./cagePlan";

/** A cell as the lava planner reads it: its block's name, its lava level (null: no lava), whether it is a full cube. */
export interface LavaCellInfo {
  name: string;
  level: number | null;
  full: boolean;
}
export type LavaLookup = (p: V3) => LavaCellInfo | null;

/** How far round the room's box the feeds are traced: lava fed from further off is not stopped (refused). */
export const FEED_MARGIN = 6;
/** How far up from the room's top they are traced. */
export const FEED_UP = 6;
/** More sources feeding the room than this: too much lava to stop. */
export const SOURCES_MAX = 32;
/** The eyes a little lower while sneaking (the fill from a pool's rim is made sneaking: no step off its edge). */
export const SNEAK_EYE = 1.27;
/** How far out over the edge the eyes come when leaning (blocks.ts leanOver: the body's middle up to 0.3 past the edge). */
export const LEAN_OUT = 0.8;
/** The sight tests one plan may make (each a few rays): the plan holds the event loop for no longer. */
export const SIGHT_TESTS_MAX = 1500;

const FIRE = new Set(["fire", "soul_fire"]);
/** Floors that hurt to walk on (a player sneaks over magma; the fill's stands do not use them). */
const HOT_FLOOR = new Set(["magma_block", "campfire", "soul_campfire"]);

const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const SIDES: V3[] = [
  { x: 1, y: 0, z: 0 },
  { x: -1, y: 0, z: 0 },
  { x: 0, y: 0, z: 1 },
  { x: 0, y: 0, z: -1 }
];
const SIX: V3[] = [...SIDES, { x: 0, y: 1, z: 0 }, { x: 0, y: -1, z: 0 }];

export function isLava(info: LavaCellInfo | null): boolean {
  return !!info && info.name.replace(/^minecraft:/, "") === "lava";
}

/** The level as the spread reads it: a source or a falling cell spreads to its sides as 0, a flowing one as its level. */
function spreadLevel(info: LavaCellInfo): number {
  const level = info.level ?? 0;
  return level === 0 || level >= 8 ? 0 : level;
}

/**
 * The cells the room is made safe in: its air, its walls with their corners at the room's heights (the room's box one wider
 * each way), and its roof over the air. The build stands on the room's floor beside its walls (the brief: never beside
 * lava), lava in a wall's cell comes into the air, and a roof's pours into it when a block beside it changes.
 */
export function watchedBoxes(room: Box): Box[] {
  return [
    { x0: room.x0 - 1, x1: room.x1 + 1, y0: room.y0, y1: room.y1, z0: room.z0 - 1, z1: room.z1 + 1 },
    { x0: room.x0, x1: room.x1, y0: room.y1 + 1, y1: room.y1 + 1, z0: room.z0, z1: room.z1 }
  ];
}

/** The lava in the room's air, walls and roof (watchedBoxes). */
export function lavaWatched(lookup: LavaLookup, room: Box): V3[] {
  return watchedBoxes(room).flatMap((b) => lavaIn(lookup, b));
}

/** The lava in a box. */
export function lavaIn(lookup: LavaLookup, room: Box): V3[] {
  const out: V3[] = [];
  for (let x = room.x0; x <= room.x1; x++) for (let y = room.y0; y <= room.y1; y++) for (let z = room.z0; z <= room.z1; z++) if (isLava(lookup({ x, y, z }))) out.push({ x, y, z });
  return out;
}

export interface LavaFeeds {
  /** The sources the room's lava comes from (any in its air, walls and roof among them), in the order traced (those first). */
  sources: V3[];
  /** A feed traced out of the box round the room (FEED_MARGIN, FEED_UP): lava from further off; null when none. */
  beyond: V3 | null;
  /** The lava cells traced. */
  traced: number;
}

/** The box the feeds are traced in. */
export function feedBox(room: Box): Box {
  return { x0: room.x0 - FEED_MARGIN, x1: room.x1 + FEED_MARGIN, y0: room.y0 - 1, y1: room.y1 + FEED_UP, z0: room.z0 - FEED_MARGIN, z1: room.z1 + FEED_MARGIN };
}

/**
 * Where the room's lava comes from: traced up from each lava cell in its air, walls and roof (watchedBoxes), a falling cell to the cell over it, a
 * flowing one to each side with a lower level (a source or a falling cell as 0), until the sources. Lava left in the
 * room that traces to no source is draining (its source gone). Pure.
 */
export function lavaFeeds(lookup: LavaLookup, room: Box): LavaFeeds {
  const box = feedBox(room);
  const seen = new Set<string>();
  const queue: V3[] = [];
  for (const p of lavaWatched(lookup, room)) {
    seen.add(key(p));
    queue.push(p);
  }
  const sources: V3[] = [];
  let beyond: V3 | null = null;
  while (queue.length) {
    const p = queue.shift()!;
    const info = lookup(p);
    if (!info || !isLava(info)) continue;
    const level = info.level ?? 0;
    if (level === 0) {
      sources.push(p);
      continue;
    }
    const ups: V3[] = [];
    if (level >= 8) {
      const over = { ...p, y: p.y + 1 };
      if (isLava(lookup(over))) ups.push(over);
    } else {
      for (const d of SIDES) {
        const q = add(p, d);
        const qi = lookup(q);
        if (qi && isLava(qi) && spreadLevel(qi) < level) ups.push(q);
      }
    }
    for (const q of ups) {
      const k = key(q);
      if (seen.has(k)) continue;
      seen.add(k);
      if (!inBox(q, box)) {
        beyond ??= q;
        continue;
      }
      queue.push(q);
    }
  }
  return { sources, beyond, traced: seen.size };
}

function name(info: LavaCellInfo | null): string {
  return info ? info.name.replace(/^minecraft:/, "") : "";
}

/** Room for the body: open to a placed block (cagePlan's kindOf "open"), not lava, not fire. */
function bodyRoom(info: LavaCellInfo | null): boolean {
  return !!info && kindOf({ name: info.name, full: info.full }) === "open" && !FIRE.has(name(info)) && !isLava(info);
}

/** A cell the bot can stand in: a full floor that does not burn, its feet's and head's cells open. */
export function standable(lookup: LavaLookup, s: V3): boolean {
  const floor = lookup({ ...s, y: s.y - 1 });
  return !!floor && floor.full && !isLava(floor) && !HOT_FLOOR.has(name(floor)) && bodyRoom(lookup(s)) && bodyRoom(lookup({ ...s, y: s.y + 1 }));
}

/**
 * Not beside lava (the brief: never into or beside lava to do it; 6d's rule of the walks: no step beside lava at the
 * body's height): no lava or fire in the feet's and the head's cells nor the eight beside each, and no lava over the
 * head within 3 (a fall onto it). Lava one level lower beside the floor block (a pool's rim) is allowed: the fill is
 * placed sneaking there (onRim).
 */
export function standSafe(lookup: LavaLookup, s: V3): boolean {
  for (const dy of [0, 1]) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const info = lookup({ x: s.x + dx, y: s.y + dy, z: s.z + dz });
        if (isLava(info) || FIRE.has(name(info))) return false;
      }
    }
  }
  for (let dy = 2; dy <= 4; dy++) if (isLava(lookup({ ...s, y: s.y + dy }))) return false;
  return true;
}

/** Lava beside the stand's floor block, at its level (a pool's rim): the place is made sneaking (no step off the edge). */
export function onRim(lookup: LavaLookup, s: V3): boolean {
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) if ((dx || dz) && isLava(lookup({ x: s.x + dx, y: s.y - 1, z: s.z + dz }))) return true;
  return false;
}

export interface LavaFill {
  /** The lava cell to fill (a source). */
  cell: V3;
  /** The feet's cell to stand in. */
  stand: V3;
  /** The full block the new one goes against, and the face (from it to the cell). */
  support: V3;
  face: V3;
  /** Placed leaning out over the edge of the stand's own floor (blocks.ts leanOver), sneaking. */
  lean: boolean;
  /** The stand on a pool's rim (lava one lower beside its floor): placed sneaking. */
  rim: boolean;
}

/** The eyes for a fill from `stand`: standing (sneaking on a rim), or leaning out over its floor's edge toward `face`. */
export function fillEye(stand: V3, rim: boolean, lean: V3 | null): V3 {
  if (lean) return { x: stand.x + 0.5 + lean.x * LEAN_OUT, y: stand.y + SNEAK_EYE, z: stand.z + 0.5 + lean.z * LEAN_OUT };
  return { x: stand.x + 0.5, y: stand.y + (rim ? SNEAK_EYE : EYE), z: stand.z + 0.5 };
}

/** Whether the eyes are on the face's outer side and within reach of its nearest point (before the rays). */
function faceNear(eye: V3, support: V3, face: V3): boolean {
  const plane = { x: support.x + (face.x > 0 ? 1 : 0), y: support.y + (face.y > 0 ? 1 : 0), z: support.z + (face.z > 0 ? 1 : 0) };
  if (face.x !== 0 && (eye.x - plane.x) * face.x <= 1e-6) return false;
  if (face.y !== 0 && (eye.y - plane.y) * face.y <= 1e-6) return false;
  if (face.z !== 0 && (eye.z - plane.z) * face.z <= 1e-6) return false;
  const clamp = (v: number, lo: number): number => Math.max(lo, Math.min(lo + 1, v));
  const near = {
    x: face.x !== 0 ? plane.x : clamp(eye.x, support.x),
    y: face.y !== 0 ? plane.y : clamp(eye.y, support.y),
    z: face.z !== 0 ? plane.z : clamp(eye.z, support.z)
  };
  return Math.hypot(eye.x - near.x, eye.y - near.y, eye.z - near.z) <= REACH;
}

/**
 * The next source to fill and from where: of every source, every full block beside it (not lava) as the support and
 * every stand round it the body can stand in (standable) and that is not beside lava (standSafe), the cheapest whose
 * eyes see the support's face toward the source within reach: standing, or leaning out over the edge of the stand's
 * own floor (the support under the stand, the source beside it one level lower: a player bridging). The cost: the walk
 * from `from` (straight), a lean 2 more, a rim 2 more. `skipCells` and `skipStands`: given up on. Null when none. Pure;
 * at most SIGHT_TESTS_MAX sight tests, the cheapest first.
 */
export function nextLavaFill(lookup: LavaLookup, sight: SightTest, sources: V3[], from: V3, skipCells: ReadonlySet<string> = new Set(), skipStands: ReadonlySet<string> = new Set()): LavaFill | null {
  const standOk = new Map<string, { ok: boolean; rim: boolean }>();
  const standInfo = (s: V3): { ok: boolean; rim: boolean } => {
    const k = key(s);
    let v = standOk.get(k);
    if (!v) {
      const ok = !skipStands.has(k) && standable(lookup, s) && standSafe(lookup, s);
      v = { ok, rim: ok && onRim(lookup, s) };
      standOk.set(k, v);
    }
    return v;
  };
  const tries: Array<LavaFill & { cost: number; eye: V3 }> = [];
  for (const cell of sources) {
    if (skipCells.has(key(cell)) || !isLava(lookup(cell))) continue;
    for (const d of SIX) {
      const support = add(cell, d);
      const si = lookup(support);
      if (!si || !si.full || isLava(si)) continue;
      const face = { x: -d.x, y: -d.y, z: -d.z };
      for (let dx = -5; dx <= 5; dx++) {
        for (let dz = -5; dz <= 5; dz++) {
          for (let dy = -2; dy <= 4; dy++) {
            const stand = { x: cell.x + dx, y: cell.y + dy, z: cell.z + dz };
            const walk = Math.hypot(stand.x - from.x, stand.y - from.y, stand.z - from.z);
            // Leaning: the support in the stand's own column at the cell's level, the cell beside it one or more below the feet.
            const leanable = support.x === stand.x && support.z === stand.z && support.y === cell.y && cell.y < stand.y && Math.abs(cell.x - stand.x) + Math.abs(cell.z - stand.z) === 1;
            const standingEye = fillEye(stand, false, null);
            const sneakingEye = fillEye(stand, true, null);
            const leanEye = leanable ? fillEye(stand, true, { x: cell.x - stand.x, y: 0, z: cell.z - stand.z }) : null;
            if (!faceNear(standingEye, support, face) && !faceNear(sneakingEye, support, face) && !(leanEye && faceNear(leanEye, support, face))) continue;
            const info = standInfo(stand);
            if (!info.ok) continue;
            if (leanable) {
              // The body's room out over the edge (leanOver's own check): the cells over the source open.
              const over = { x: cell.x, y: stand.y, z: cell.z };
              if (!bodyRoom(lookup(over)) || !bodyRoom(lookup({ ...over, y: over.y + 1 }))) continue;
            }
            const eye = info.rim ? sneakingEye : standingEye;
            if (faceNear(eye, support, face)) tries.push({ cell, stand, support, face, lean: false, rim: info.rim, cost: walk + (info.rim ? 2 : 0), eye });
            if (leanEye && faceNear(leanEye, support, face)) tries.push({ cell, stand, support, face, lean: true, rim: info.rim, cost: walk + 2 + (info.rim ? 2 : 0), eye: leanEye });
          }
        }
      }
    }
  }
  tries.sort((a, b) => a.cost - b.cost);
  let tests = 0;
  for (const t of tries) {
    if (++tests > SIGHT_TESTS_MAX) break;
    if (sight(t.eye, t.support, t.face)) {
      const { cost: _cost, eye: _eye, ...fill } = t;
      return fill;
    }
  }
  return null;
}

/**
 * The lava a fill leaves (for the unit tests, a stand-in for the game's flow): every lava cell in the box round the room
 * that no source reaches any more down its flow (the reverse of lavaFeeds' trace) is gone. Pure.
 */
export function drained(lookup: LavaLookup, room: Box): Set<string> {
  const box = feedBox(room);
  const fed = new Set<string>();
  const queue: V3[] = [];
  for (let x = box.x0; x <= box.x1; x++) {
    for (let y = box.y0; y <= box.y1; y++) {
      for (let z = box.z0; z <= box.z1; z++) {
        const info = lookup({ x, y, z });
        if (isLava(info) && (info!.level ?? 0) === 0) {
          fed.add(key({ x, y, z }));
          queue.push({ x, y, z });
        }
      }
    }
  }
  while (queue.length) {
    const p = queue.shift()!;
    const pi = lookup(p)!;
    for (const d of [...SIDES, { x: 0, y: -1, z: 0 }]) {
      const q = add(p, d);
      const k = key(q);
      if (fed.has(k) || !inBox(q, box)) continue;
      const qi = lookup(q);
      if (!qi || !isLava(qi)) continue;
      const ql = qi.level ?? 0;
      // Down: a falling cell under lava; to a side: a flowing cell with a higher level than this one spreads as.
      const ok = d.y === -1 ? ql >= 8 : ql >= 1 && ql < 8 && spreadLevel(pi) < ql;
      if (!ok) continue;
      fed.add(k);
      queue.push(q);
    }
  }
  const gone = new Set<string>();
  for (let x = box.x0; x <= box.x1; x++) for (let y = box.y0; y <= box.y1; y++) for (let z = box.z0; z <= box.z1; z++) if (isLava(lookup({ x, y, z })) && !fed.has(key({ x, y, z }))) gone.add(key({ x, y, z }));
  return gone;
}

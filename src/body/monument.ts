// An ocean monument on the way (phase 4o2). Its guardians target a player within 16 (their follow
// range, the game's attribute) and beam it while it is in their sight. An ocean r3 run swam over one
// and died twice. A player swims round a monument and dives beside it, not through it.
// - Where it is: the chunk sections about the bot whose palette has the monument's blocks
//   (prismarine, its bricks, dark prismarine, sea lanterns), a palette look per section, no block
//   by block; and any guardian seen.
// - The way round: the swim's legs go by a corner of the monument's box widened by the beam's
//   reach, when the straight way would cross it. A dive point inside it moves out to its edge, and
//   the tunnel under the sea bed goes on from there, out of the guardians' sight.
// mon1 (docs/phases/mon1.md; the owner's word of 2026-12-08, after a whole run in the cloud whose stronghold search's way
// ended over a monument: the bot got out of its boat there and died): the monument's zone is its guardians' 16 and its elder
// guardians' 50. An elder gives every survival player within 50 Mining Fatigue III for 6000 ticks, again each minute
// (the game's rule), a rider in a boat as much as a swimmer (seen on a test server: monumentFactsMon1.itest.ts).
// Under it a block of stone takes 139 s with an iron pickaxe dry and 694 s under water. So (monumentKnobs, each on):
// - `endOut`: no way ends or holds in the zone: a goTo's, a boat ride's or a swim's end in it is moved out to its edge on the
//   side the bot comes from, and a ride cut in it rides out before the bot gets out (outToEdge, the zone near the end).
// - `descentOut`: a dive to a point under or beside the monument goes down outside the zone, on the side the bot comes from,
//   and its tunnel at a depth out of the elders' reach where that is known (reachTop, tunnelTop).
// - `fatigue`: the effect known (miningFatigue.ts): said in the observation, no dig under water started under it.
// - `boatRound`: the boat's way goes round the zone, corner by corner, as the swim's legs go round the guardians' box (4o2).
// ruin1 (the owner's word of 2026-12-15 after tobycm7-18: a ruin is no monument, its zone bars the way for nothing): the
// run's ocean ruin (the game's underwater_ruin/big_brick_2: 6 prismarine and 2 sea lanterns among its bricks) was read as a
// monument, its zone the 50 round its chunk, and every way toward the stronghold it was taken for (strongholdSight.ts)
// ended 55 to 64 blocks short at that zone's edge. A palette that holds one of these blocks is no monument: the blocks are
// counted, the chunks holding them that touch are one find, and a find of fewer than MONUMENT_LEAST is left out (`count`).
// Guardians seen count as before: they spawn at monuments alone.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";

/** A guardian targets within this (its follow range, 16 in the game's data) and beams while it sees. */
export const GUARDIAN_RANGE = 16;
/** mon1: an elder guardian gives Mining Fatigue to every survival player within this (the game's rule; seen on a test server). */
export const ELDER_REACH = 50;
/** mon1: kept between the feet and an elder's reach for a tunnel's depth (blocks), round the blocks when the elders are not known. */
const REACH_MARGIN = 2;
/**
 * mon1: how far an elder swims from where the bot saw it: its zone and depths kept this much further out. Drill 1 read the
 * zone's west edge live from 3861 to 3874 (the facts' read 3869: an elder 7 off its place either way), and drill 6's dive at
 * that edge got the effect 39 s in, at the sea bed, its air run out under it.
 */
export const ELDER_WANDER = 8;
/** mon1: a monument holds three elders; fewer known, the zone is from its blocks. */
const ELDERS = 3;

const on = (name: string): boolean => (process.env[name] ?? "on").trim().toLowerCase() !== "off";
/** mon1 (see the header): each part of the round on its own switch, on by default; off, 4o2's line. */
export const monumentKnobs = {
  endOut: on("MON1_END_OUT"),
  descentOut: on("MON1_DESCENT_OUT"),
  fatigue: on("MON1_FATIGUE"),
  boatRound: on("MON1_BOAT_ROUND"),
  /** ruin1: a monument's blocks counted, a find of fewer than MONUMENT_LEAST none; off, every section whose palette holds one. */
  count: on("RUIN1_COUNT")
};

const MONUMENT_BLOCKS = ["prismarine", "prismarine_bricks", "dark_prismarine", "sea_lantern"];
/**
 * ruin1: a find of a monument's blocks (the chunks holding them that touch) of fewer than this is no monument. The game's ocean
 * ruins hold 9 at most (underwater_ruin/big_mossy_2: 7 prismarine, 2 sea lanterns; the game's 48 ruin templates of
 * 1.21.11), a cluster of one big ruin and up to eight small ones with a sea lantern each 17; five ruins the server made beside
 * each other 16 within five chunks (monumentRuin1.itest.ts). The tests' world's monument: 13,569 in 16 chunks, 372 the
 * fewest in one of them. A section is counted up to this.
 */
export const MONUMENT_LEAST = 64;
const SECTION_CELLS = 4096;
const GUARDIANS = new Set(["guardian", "elder_guardian"]);

export interface Box {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface Section {
  palette?: number[];
  data?: { palette?: number[]; value?: number; get?(index: number): number };
}

/**
 * ruin1: how many of a section's cells hold one of `states`, counted up to `cap` (a client's chunk section: its container's
 * values cell by cell). A section that cannot be read cell by cell counts as `cap` (as before ruin1: its palette holds one).
 */
function countIn(sec: Section, states: ReadonlySet<number>, cap: number): number {
  const data = sec.data;
  if (typeof data?.value === "number") return states.has(data.value) ? cap : 0;
  if (typeof data?.get !== "function") return cap;
  let n = 0;
  for (let i = 0; i < SECTION_CELLS && n < cap; i++) if (states.has(data.get(i))) n++;
  return n;
}

/** mon1: what the bot's chunks and entities tell of a monument near a point: its blocks' box with their sections' heights, its guardians and its elders. */
export interface MonumentSeen {
  /** The chunks holding its blocks (x, z), and the lowest and highest y of their sections; null when only its guardians are known. */
  blocks: (Box & { minY: number; maxY: number }) | null;
  guardians: Vec3Like[];
  elders: Vec3Like[];
}

type SeeBot = Pick<Bot, "entity" | "world" | "registry" | "entities" | "game">;

/**
 * The monument near `center` (the bot by default): the sections within `range` that hold its blocks (a palette look per
 * section), and the guardians and elder guardians within `range`; null when none.
 */
export function monumentNear(bot: SeeBot, center: Vec3Like = bot.entity.position, range = 96): MonumentSeen | null {
  const states = new Set<number>();
  for (const name of MONUMENT_BLOCKS) {
    const b = bot.registry.blocksByName[name];
    if (!b) continue;
    for (let s = b.minStateId ?? b.defaultState; s <= (b.maxStateId ?? b.defaultState); s++) states.add(s);
  }
  const p = center;
  const minY = (bot.game as unknown as { minY?: number } | undefined)?.minY ?? -64;
  const world = bot.world as unknown as { getColumn(x: number, z: number): { sections: Section[] } | null };
  const cr = Math.ceil(range / 16);
  const cx0 = Math.floor(p.x / 16);
  const cz0 = Math.floor(p.z / 16);
  // The chunks holding its blocks: how many, and their sections' heights.
  const held = new Map<string, { cx: number; cz: number; n: number; minY: number; maxY: number }>();
  for (let cx = cx0 - cr; cx <= cx0 + cr; cx++) {
    for (let cz = cz0 - cr; cz <= cz0 + cr; cz++) {
      const column = world.getColumn(cx, cz);
      if (!column) continue;
      column.sections.forEach((sec, i) => {
        if (!sec) return;
        const palette = sec.palette ?? sec.data?.palette;
        const holds = Array.isArray(palette) ? palette.some((s) => states.has(s)) : typeof sec.data?.value === "number" && states.has(sec.data.value);
        if (!holds) return;
        // Up to MONUMENT_LEAST a section: enough to tell. A palette keeps a block that is gone: no cell of it left, no find.
        const n = monumentKnobs.count ? countIn(sec, states, MONUMENT_LEAST) : 1;
        if (n === 0) return;
        const k = `${cx},${cz}`;
        const was = held.get(k);
        const y0 = minY + i * 16;
        held.set(k, was ? { ...was, n: was.n + n, minY: Math.min(was.minY, y0), maxY: Math.max(was.maxY, y0 + 16) } : { cx, cz, n, minY: y0, maxY: y0 + 16 });
      });
    }
  }
  // ruin1: the chunks that touch (a side or a corner) are one find; a find of fewer than MONUMENT_LEAST blocks is no monument.
  const kept: Array<{ cx: number; cz: number; minY: number; maxY: number }> = [];
  const done = new Set<string>();
  for (const [start, first] of held) {
    if (done.has(start)) continue;
    done.add(start);
    const find = [first];
    for (let j = 0; j < find.length; j++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const k = `${find[j].cx + dx},${find[j].cz + dz}`;
          const next = held.get(k);
          if (!next || done.has(k)) continue;
          done.add(k);
          find.push(next);
        }
      }
    }
    if (monumentKnobs.count && find.reduce((sum, c) => sum + c.n, 0) < MONUMENT_LEAST) continue;
    kept.push(...find);
  }
  const blocks: MonumentSeen["blocks"] =
    kept.length === 0
      ? null
      : {
          minX: Math.min(...kept.map((c) => c.cx * 16)),
          maxX: Math.max(...kept.map((c) => c.cx * 16 + 16)),
          minZ: Math.min(...kept.map((c) => c.cz * 16)),
          maxZ: Math.max(...kept.map((c) => c.cz * 16 + 16)),
          minY: Math.min(...kept.map((c) => c.minY)),
          maxY: Math.max(...kept.map((c) => c.maxY))
        };
  const guardians: Vec3Like[] = [];
  const elders: Vec3Like[] = [];
  const c = new Vec3(p.x, p.y, p.z);
  for (const e of Object.values(bot.entities)) {
    if (!e?.position || !GUARDIANS.has(e.name ?? "") || e.position.distanceTo(c) > range) continue;
    const at = { x: e.position.x, y: e.position.y, z: e.position.z };
    guardians.push(at);
    if (e.name === "elder_guardian") elders.push(at);
  }
  if (!blocks && guardians.length === 0) return null;
  return { blocks, guardians, elders };
}

/** The box of the monument's blocks and every guardian seen (elders too), widened by `margin` all round (4o2's box). */
export function guardianBox(seen: MonumentSeen | null, margin = GUARDIAN_RANGE): Box | null {
  if (!seen) return null;
  let box: Box | null = seen.blocks ? { minX: seen.blocks.minX, maxX: seen.blocks.maxX, minZ: seen.blocks.minZ, maxZ: seen.blocks.maxZ } : null;
  for (const g of seen.guardians) {
    const x = Math.floor(g.x);
    const z = Math.floor(g.z);
    box = box ? { minX: Math.min(box.minX, x), maxX: Math.max(box.maxX, x + 1), minZ: Math.min(box.minZ, z), maxZ: Math.max(box.maxZ, z + 1) } : { minX: x, maxX: x + 1, minZ: z, maxZ: z + 1 };
  }
  if (!box) return null;
  return { minX: box.minX - margin, maxX: box.maxX + margin, minZ: box.minZ - margin, maxZ: box.maxZ + margin };
}

/**
 * The monument's box on the map (x, z), from the sections within `range` that hold its blocks and
 * the guardians seen, or null when none is near. Widened by `margin` all round.
 */
export function monumentBox(bot: SeeBot, range = 96, margin = GUARDIAN_RANGE): Box | null {
  return guardianBox(monumentNear(bot, bot.entity.position, range), margin);
}

/**
 * mon1: the elders that count for their reach: all three when known, else none (the reach is then from the blocks). Pure.
 */
function knownElders(seen: MonumentSeen): Vec3Like[] | null {
  if (seen.elders.length >= ELDERS || !seen.blocks) return seen.elders.length > 0 ? seen.elders : null;
  return null;
}

/**
 * mon1: the monument's zone on the map: its guardians' reach (4o2's box, widened by 16) and its elders' 50 (from the three
 * elders when they are known, else from its blocks' box), as one box. Null when no monument is known. Pure.
 */
export function monumentZone(seen: MonumentSeen | null): Box | null {
  // The beams' part round the blocks when they are known: a guardian that swam out of the monument is a mob for the reflexes
  // (4o2's swim-away), not the zone (drill 7: one east of it took a boat's way's end 146 east of the middle into the zone, and
  // the ride ended 117 short); round the guardians seen while no block is.
  const beam = guardianBox(seen?.blocks ? { ...seen, guardians: [] } : seen);
  if (!seen || !beam) return beam;
  const elders = knownElders(seen);
  let reach: Box | null = null;
  if (elders) {
    const xs = elders.map((e) => Math.floor(e.x));
    const zs = elders.map((e) => Math.floor(e.z));
    const r = ELDER_REACH + ELDER_WANDER;
    reach = { minX: Math.min(...xs) - r, maxX: Math.max(...xs) + 1 + r, minZ: Math.min(...zs) - r, maxZ: Math.max(...zs) + 1 + r };
  } else if (seen.blocks) reach = { minX: seen.blocks.minX - ELDER_REACH, maxX: seen.blocks.maxX + ELDER_REACH, minZ: seen.blocks.minZ - ELDER_REACH, maxZ: seen.blocks.maxZ + ELDER_REACH };
  if (!reach) return beam;
  return { minX: Math.min(beam.minX, reach.minX), maxX: Math.max(beam.maxX, reach.maxX), minZ: Math.min(beam.minZ, reach.minZ), maxZ: Math.max(beam.maxZ, reach.maxZ) };
}

/** mon1: how much further than a look's range a monument's blocks are looked for when only guardians are near the point. */
export const MONUMENT_SPAN = 64;

/**
 * mon1: the zone of the monument near a point (monumentNear and monumentZone). Guardians near it and none of a monument's blocks
 * within the range: the blocks looked for again MONUMENT_SPAN further out (a monument is 58 across, and its guardians swim out
 * of it), and with them found the zone is their monument's (drill 8: a way's end 146 east of the monument's middle, 114 from its
 * blocks, read as in the zone by a guardian swum out east of it, and the ride ended 81 short); none found, the guardians' 16 as
 * 4o2 read them.
 */
export function zoneNear(bot: SeeBot, center: Vec3Like, range = 96): Box | null {
  const seen = monumentNear(bot, center, range);
  if (seen && !seen.blocks && seen.guardians.length > 0) {
    const wider = monumentNear(bot, center, range + MONUMENT_SPAN);
    if (wider?.blocks) return monumentZone(wider);
  }
  return monumentZone(seen);
}

export const inside = (b: Box, x: number, z: number): boolean => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ;

/** Whether the straight way from a to b on the map crosses the box (sampled every half block). */
export function crosses(b: Box, a: Vec3Like, to: Vec3Like): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(to.x - a.x, to.z - a.z) * 2));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (inside(b, a.x + (to.x - a.x) * t, a.z + (to.z - a.z) * t)) return true;
  }
  return false;
}

/**
 * The corner of the box (a block further out) to swim by on the way from `from` to `to` when the
 * straight way crosses it: of the corners reachable straight from `from` without crossing, the one
 * that makes the way shortest. Null when the straight way does not cross, or the start is inside.
 */
export function wayRound(b: Box, from: Vec3Like, to: Vec3Like, near = 2): Vec3Like | null {
  if (!crosses(b, from, to) || inside(b, from.x, from.z)) return null;
  const corners = [
    { x: b.minX - 1, z: b.minZ - 1 },
    { x: b.minX - 1, z: b.maxZ + 1 },
    { x: b.maxX + 1, z: b.minZ - 1 },
    { x: b.maxX + 1, z: b.maxZ + 1 }
  ];
  const len = (a: { x: number; z: number }, c: { x: number; z: number }): number => Math.hypot(a.x - c.x, a.z - c.z);
  // Not the corner it is at already, within `near` (the next leg asks again from there; mon1: a boat stops up to 2.5 off it).
  const usable = corners.filter((c) => len(from, { x: c.x + 0.5, z: c.z + 0.5 }) > near && !crosses(b, from, { x: c.x + 0.5, y: 0, z: c.z + 0.5 }));
  const best = usable.sort((a, c) => len(from, a) + len(a, to) - (len(from, c) + len(c, to)))[0];
  return best ? { x: best.x + 0.5, y: from.y, z: best.z + 0.5 } : null;
}

/** A dive point outside the box: the target's column if it is outside, else the nearest point on the box's edge, a block out. */
export function divePoint(b: Box | null, target: Vec3Like): Vec3Like {
  if (!b || !inside(b, target.x, target.z)) return target;
  const options = [
    { x: b.minX - 1, z: target.z, d: target.x - b.minX },
    { x: b.maxX + 1, z: target.z, d: b.maxX - target.x },
    { x: target.x, z: b.minZ - 1, d: target.z - b.minZ },
    { x: target.x, z: b.maxZ + 1, d: b.maxZ - target.z }
  ].sort((a, c) => a.d - c.d)[0];
  return { x: Math.floor(options.x) + 0.5, y: target.y, z: Math.floor(options.z) + 0.5 };
}

/**
 * mon1: a point in the zone moved out to its edge, a block out, on the side `from` lies (where the segment from the point to
 * `from` leaves the box: the way there from `from` stays out of it); `from` inside the box too, the edge nearest `from`, the
 * shortest way out from there (drill 4: a bot a block inside a zone grown since its last look was sent to the edge nearest the
 * target, across the zone's corner, 60 off). A point outside is kept. Pure.
 */
export function outToEdge<T extends { x: number; z: number }>(b: Box | null, target: T, from: { x: number; z: number }): T {
  if (!b || !inside(b, target.x, target.z)) return target;
  if (inside(b, from.x, from.z)) {
    const d = divePoint(b, { x: from.x, y: 0, z: from.z });
    return { ...target, x: d.x, z: d.z };
  }
  const dx = from.x - target.x;
  const dz = from.z - target.z;
  let t = Infinity;
  if (dx > 0) t = Math.min(t, (b.maxX + 1 - target.x) / dx);
  if (dx < 0) t = Math.min(t, (b.minX - 1 - target.x) / dx);
  if (dz > 0) t = Math.min(t, (b.maxZ + 1 - target.z) / dz);
  if (dz < 0) t = Math.min(t, (b.minZ - 1 - target.z) / dz);
  t = Math.min(1, t);
  const x = target.x + dx * t;
  const z = target.z + dz * t;
  // The cell's middle: a block out on the axis it leaves by (maxX + 1 floors to maxX + 1.5, minX - 1 to minX - 0.5).
  return { ...target, x: Math.floor(x) + 0.5, z: Math.floor(z) + 0.5 };
}

/** mon1: a bot out of the zone this near its way down's point on the edge goes down where it is. */
export const DIVE_SLACK = 16;

/**
 * mon1: the way down's spot for a target in the zone: its point on the edge on the side of `from` (outToEdge), or `from`'s own
 * cell when `from` is out of the zone and within DIVE_SLACK of that point: the edge moves with the elders as they swim (drill 8:
 * from 3859 to 3870 between a dive cut for air and the next program, and a swim to the new point and a dive from the sea's top
 * again; drill 6: a walk from the sea bed to a point 9 off found no path), and out of the zone the spot is out of their reach
 * as well. Pure.
 */
export function diveSpot<T extends { x: number; z: number }>(b: Box | null, target: T, from: { x: number; z: number }): T {
  const at = outToEdge(b, target, from);
  if (!b || at === target || inside(b, from.x, from.z) || Math.hypot(at.x - from.x, at.z - from.z) > DIVE_SLACK) return at;
  return { ...target, x: Math.floor(from.x) + 0.5, z: Math.floor(from.z) + 0.5 };
}

/**
 * mon1: the highest feet's y in the column (x, z) out of every elder's reach, a margin kept (their wander): from the three
 * elders when they are known, else from the monument's lowest section (an elder may be at its floor) and the column's distance to its blocks.
 * Null when the column is out of reach at any height. Pure.
 */
export function reachTop(seen: MonumentSeen | null, x: number, z: number): number | null {
  if (!seen) return null;
  let r = ELDER_REACH + REACH_MARGIN;
  let top = Infinity;
  const elders = knownElders(seen);
  if (elders) {
    r = ELDER_REACH + ELDER_WANDER;
    for (const e of elders) {
      const dh = Math.hypot(x - e.x, z - e.z);
      if (dh < r) top = Math.min(top, e.y - Math.sqrt(r * r - dh * dh));
    }
  } else if (seen.blocks) {
    const b = seen.blocks;
    const dh = Math.hypot(Math.max(b.minX - x, 0, x - b.maxX), Math.max(b.minZ - z, 0, z - b.maxZ));
    if (dh < r) top = b.minY - Math.sqrt(r * r - dh * dh);
  }
  return top === Infinity ? null : Math.floor(top) - 1;
}

/** mon1: the highest feet's y a straight tunnel from `from` to `to` (on the map) keeps out of every elder's reach; null when none is near it. Pure. */
export function tunnelTop(seen: MonumentSeen | null, from: { x: number; z: number }, to: { x: number; z: number }): number | null {
  const n = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z)));
  let top: number | null = null;
  for (let i = 0; i <= n; i++) {
    const t = reachTop(seen, from.x + ((to.x - from.x) * i) / n, from.z + ((to.z - from.z) * i) / n);
    if (t !== null && (top === null || t < top)) top = t;
  }
  return top;
}

/**
 * mon1: a leg of up to `leg` blocks from `from` toward `to` (on the map) at `from`'s height, when its feet keep out of every
 * elder's reach all along it (tunnelTop); null else, or when `to` is less than a block off. Pure.
 */
export function acrossOutOfReach(seen: MonumentSeen | null, from: { x: number; y: number; z: number }, to: { x: number; z: number }, leg: number): { x: number; z: number } | null {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d < 1) return null;
  const s = Math.min(leg, d) / d;
  const end = { x: from.x + dx * s, z: from.z + dz * s };
  const top = tunnelTop(seen, from, end);
  return top === null || Math.floor(from.y) <= top ? end : null;
}

/** A guardian's eyes to the bot's: nothing solid between (it beams only what it sees). */
export function inGuardianSight(bot: Pick<Bot, "entity" | "world">, guardian: { position: Vec3; height?: number }): boolean {
  const from = guardian.position.offset(0, (guardian.height ?? 0.85) / 2, 0);
  const to = bot.entity.position.offset(0, 1.62, 0);
  const d = from.distanceTo(to);
  if (d < 0.5) return true;
  return !(bot.world as unknown as { raycast(f: Vec3, dir: Vec3, d: number): unknown }).raycast(from, to.minus(from).normalize(), d);
}


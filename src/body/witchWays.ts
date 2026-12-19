// Round 9e, the death of z7e-s2 (2026-11-24, 78.6 min, the line 7b40eb1, "EvalBot was killed by Witch using magic") and
// the owner's word of 2026-11-24: "witches should always be walked round when possible".
// Underground in full iron, mining iron, a skeleton at hand and a witch 15.7 off in sight: the witch's rule
// (witch.ts) sent the bot away, and the flight took the way back along its trail, which stood 12 s at 0 blocks (it had
// dropped 4 into the cavern) while the witch walked in to 9.7 and threw: slowness, poison, harming. The next flight ran
// 35 blocks along the open cavern in the witch's sight, the poison taking 15.5 to 1 at food 17 (no regeneration under
// 18); the witch followed it, and a harming potion at about 3 killed it.
//
// What a player does: a witch's throw and sight are kept out of the way, round it where a way round is, a detour before
// a pass. A witch sees what its eyes see within 16 (its follow range) and throws within about 12; out of its sight for
// 3 s, or past 16, it lets the player go. So:
//  - the walks (nav.ts's step rule, witchStepCost): a step a witch sees costs more, within its throw most, so that a goTo,
//    a mc.mine's way to its block or a flight's leg goes round its sight where that is not much longer;
//  - the flight from one in sight (reflexes.ts fleeToRefuge and fleeGroup, pickWitchRefuge): to a cell out of its sight,
//    not reached past it within its throw, rather than to the open ground farthest from the group; a meal there against
//    its poison (reflexes.ts mealOutOfWitchSight);
//  - the fight (witch.ts witchAnswer) only where no way round is left.
// Pure but for what reads `bot.entities` and `bot.world`. No import of nav.ts (it reads this file).
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { isDead } from "./threats";

/**
 * A witch takes, and keeps, a player it sees within this as its target (vanilla's follow range): it throws at it from up
 * to here, walking in (its potions reach 12 on level ground: the range probe's splash edge at 12, nothing at 14).
 */
export const WITCH_SIGHT = 16;
/** A flight from a witch ends this far from it, or out of its sight; a rest is only so. */
export const WITCH_CLEAR = WITCH_SIGHT + 2;
/** As witch.ts's eye heights (vanilla's: 1.62 both). */
const WITCH_EYES = 1.62;
const BOT_EYES = 1.62;

/**
 * 9e, the owner's word (2026-11-24): witches are walked round where that can be: the walks' step cost, the flight's refuge
 * out of a witch's sight and not past it, the fight only where no way round is left. WITCH9E=off: 8i's as it was.
 */
export const witchWaysKnobs = {
  round: (process.env.WITCH9E ?? "on").trim().toLowerCase() !== "off",
  /**
   * 10r (z10i-s8): the flight from a witch out of its throw, not into a dead end it follows the bot into, never back into
   * its throw (pickWitchRefuge's tiers, witchRoomReader, reflexes.ts fleeToRefuge's last pick). WITCH10R=off: 9e's.
   */
  out: (process.env.WITCH10R ?? "on").trim().toLowerCase() !== "off"
};

/** 9e: a witch's throw: within this of it, in its sight (it walks to 10 and throws; the range probe's splash reached 12). */
export const WITCH_THROW = 12;
/**
 * 9e: what a walk's step costs in a witch's sight (nav.ts's step rule, asked for the feet and the head of a move: about
 * three times this a step): within WITCH_THROW, and within WITCH_WALK_CLEAR beyond it. Round it where that is not much
 * longer.
 */
export const WITCH_STEP_NEAR = 1.5;
export const WITCH_STEP_FAR = 0.5;
/**
 * 9e: the walks keep this far from a witch's sight where they can: its follow range (16, where the witch's rule takes the
 * bot) and 2 for its wandering. On the line 77772af the walk past a witch planned to 16.0 off its sight, the witch strolled,
 * and the witch's rule took the bot at 15.6 to 15.9 in 3 reps of 3 (one of them 2 flights and the fight); at 16 before.
 */
export const WITCH_WALK_CLEAR = WITCH_SIGHT + 2;
/** 9e: witches this near the bot are read by the walks' step rule (a walk plans this far and more). */
const WITCH_WAYS_WITHIN = 64;
/** 9e: the walks' read of the witches, again after this. */
const WITCH_WAYS_READ_MS = 1000;
/** 9e: the flight's pick: a cell out of every witch's sight weighs this much more. */
export const WITCH_HIDE_BONUS = 8;
/**
 * 9e: the flight's read of a witch's sight reaches this far: a cell one sees within it is no hiding place, however far
 * (it follows what it took as its target: in the server test's first form a refuge 20 off in its sight was 8 off it by
 * the leg's end), and the way's `approach` is read within it.
 */
export const WITCH_HIDE_RANGE = 32;
/** 9e: a refuge in a witch's sight is at least this far across from where the flight starts (the plain flight's 8). */
const WITCH_REFUGE_MIN_AWAY = 8;

type Ray = (from: Vec3, direction: Vec3, range: number) => unknown;

/**
 * 9e: how far a witch at `witch` (its feet) is from a bot standing in `cell` when it sees it there, within `within`
 * (the game's line of sight: its eyes to the bot's eyes, blocks only); Infinity when it does not, or is farther.
 */
export function witchSightOf(ray: Ray, witch: { x: number; y: number; z: number }, cell: { x: number; y: number; z: number }, within = WITCH_CLEAR): number {
  const ex = cell.x + 0.5;
  const ey = cell.y + BOT_EYES;
  const ez = cell.z + 0.5;
  const fx = witch.x;
  const fy = witch.y + WITCH_EYES;
  const fz = witch.z;
  const d = Math.hypot(ex - fx, ey - fy, ez - fz);
  if (d > within) return Infinity;
  if (d < 0.5) return d;
  try {
    const origin = new Vec3(fx, fy, fz);
    return ray(origin, new Vec3(ex - fx, ey - fy, ez - fz).normalize(), d) ? Infinity : d;
  } catch {
    return d;
  }
}

/** 9e: the nearest of `witches` that sees a bot standing in `cell` within `within` (witchSightOf), Infinity when none. */
export function witchesSightOf(ray: Ray, witches: ReadonlyArray<{ x: number; y: number; z: number }>, cell: { x: number; y: number; z: number }, within = WITCH_CLEAR): number {
  let best = Infinity;
  for (const w of witches) best = Math.min(best, witchSightOf(ray, w, cell, within));
  return best;
}

/** What the step rule reads of the witches about each bot, and the cells it has weighed since. */
const waysRead = new WeakMap<object, { at: number; witches: Array<{ x: number; y: number; z: number }>; cells: Map<string, number> }>();
/** 9e: while a bot fights a witch (witch.ts fightWitch) its walks are at it: no step cost for its sight. */
const atTheWitch = new WeakSet<object>();

/** 9e: the chase at a witch begun (witch.ts fightWitch): no step cost for its sight until the returned end is called. */
export function chaseWitch(bot: object): () => void {
  atTheWitch.add(bot);
  return () => {
    atTheWitch.delete(bot);
  };
}

/** 9e: the step cost of a cell in a witch's sight (pure on the sight's distance, Infinity for none): near, far, none. */
export function witchStepCostOf(sight: number): number {
  if (sight <= WITCH_THROW) return WITCH_STEP_NEAR;
  if (sight <= WITCH_WALK_CLEAR) return WITCH_STEP_FAR;
  return 0;
}

/**
 * 9e, the owner's word: nav.ts's step rule, so that a walk (the model's goTo, mc.mine's way to its block, the gathering's
 * legs, a flight's legs) goes round a witch's throw and sight where that is not much longer: a step a witch sees within
 * WITCH_WALK_CLEAR costs WITCH_STEP_FAR, within WITCH_THROW WITCH_STEP_NEAR. The witches within WITCH_WAYS_WITHIN read once a
 * second; each cell weighed once a read. None about, 0 (one read of the entities a second).
 */
export function witchStepCost(bot: Bot): (block: { position?: { x: number; y: number; z: number } }) => number {
  return (block) => {
    const p = block.position;
    if (!p || !witchWaysKnobs.round || atTheWitch.has(bot)) return 0;
    const now = Date.now();
    let read = waysRead.get(bot);
    if (!read || now - read.at > WITCH_WAYS_READ_MS) {
      const here = bot.entity?.position;
      const witches: Array<{ x: number; y: number; z: number }> = [];
      if (here) {
        for (const e of Object.values(bot.entities ?? {})) {
          if (e?.name !== "witch" || !e.position || e === bot.entity || isDead(bot, e)) continue;
          if (e.position.distanceTo(here) <= WITCH_WAYS_WITHIN) witches.push({ x: e.position.x, y: e.position.y, z: e.position.z });
        }
      }
      read = { at: now, witches, cells: new Map() };
      waysRead.set(bot, read);
    }
    if (read.witches.length === 0) return 0;
    const key = `${p.x},${p.y},${p.z}`;
    let cost = read.cells.get(key);
    if (cost === undefined) {
      const ray: Ray = (from, dir, range) => bot.world.raycast(from, dir, range);
      cost = witchStepCostOf(witchesSightOf(ray, read.witches, p, WITCH_WALK_CLEAR));
      read.cells.set(key, cost);
    }
    return cost;
  };
}

/**
 * 9e: whether `cell` lies past one of the witches seen from `start`: farther along the line from the start to that witch
 * than the witch itself (across, by x and z), so that the way there goes by it.
 */
export function pastWitch(start: { x: number; z: number }, cell: { x: number; z: number }, witches: ReadonlyArray<{ x: number; z: number }>): boolean {
  for (const w of witches) {
    const wx = w.x - start.x;
    const wz = w.z - start.z;
    const d = Math.hypot(wx, wz);
    if (d < 0.5) continue;
    const along = ((cell.x + 0.5 - start.x) * wx + (cell.z + 0.5 - start.z) * wz) / d;
    if (along > d) return true;
  }
  return false;
}

/** 9e: a cell the flight can reach (reachableCells), with `approach`: the nearest it comes to a witch in that witch's sight on its way there. */
export interface WitchRefugeCell {
  x: number;
  y: number;
  z: number;
  steps: number;
  hot?: boolean;
  approach?: number;
}

/**
 * 10r (z10i-s8, 97.3 min, the line 2b3fbce, "killed by Witch using magic" in full iron with a diamond sword): a witch 1.6
 * off; the way round 9e found was a ramp down into a pocket of about 200 cells whose one way out was back past it. The
 * witch walked after the bot down the ramp (it walks to the player it targets whether it sees it or not), and the pocket
 * held it in the witch's throw: the poison, the harming, 20 to 8.7; the next flight, at 8.7, hopped from nook to nook in
 * its throw and turned back to it. A refuge is a way round only with a way on from it: the cells the bot can walk to from
 * there without coming back the way it went (the cells within ROOM_CUT of that way cut, but its last ROOM_KEEP), more than
 * WITCH_ROOM of them or reaching the search's edge. Fewer, all shut in: a dead end the witch walks into after the bot.
 */
export const WITCH_ROOM = 300;
/** 10r: the cells within this across of the way to a refuge (and 3 up or down) are cut from its room. */
const ROOM_CUT = 2;
/** 10r: the way's last cells before the refuge, not cut (the room starts round it). */
const ROOM_KEEP = 3;
/** 10r: at most this many refuges are looked at for a way on, the best first (each a search of at most WITCH_ROOM cells). */
const ROOM_LOOKS = 40;

/**
 * 10r: whether a refuge has a way on from it (pure on the flight's search: reachableCells' cells and its `moves`, the feet,
 * its radius and node count): true, or false for a dead end (WITCH_ROOM). The way there is the search's breadth-first one.
 */
export function witchRoomReader(
  cells: ReadonlyArray<{ x: number; y: number; z: number }>,
  moves: ReadonlyMap<string, ReadonlyArray<string>>,
  feet: { x: number; y: number; z: number },
  maxRadius: number,
  maxNodes: number
): (c: { x: number; y: number; z: number }) => boolean {
  const key = (c: { x: number; y: number; z: number }): string => `${c.x},${c.y},${c.z}`;
  const byKey = new Map<string, { x: number; y: number; z: number }>(cells.map((c) => [key(c), c]));
  const truncated = cells.length >= maxNodes;
  const parent = new Map<string, string | null>();
  const startKey = key(feet);
  if (byKey.has(startKey)) {
    parent.set(startKey, null);
    const queue = [startKey];
    for (let i = 0; i < queue.length; i++) {
      for (const next of moves.get(queue[i]) ?? []) {
        if (parent.has(next) || !byKey.has(next)) continue;
        parent.set(next, queue[i]);
        queue.push(next);
      }
    }
  }
  const edgeOf = (k: string, c: { x: number; z: number }): boolean => Math.abs(c.x - feet.x) >= maxRadius - 1 || Math.abs(c.z - feet.z) >= maxRadius - 1 || (truncated && !moves.has(k));
  const memo = new Map<string, boolean>();
  return (c) => {
    const k0 = key(c);
    const known = memo.get(k0);
    if (known !== undefined) return known;
    // The way there, from the refuge back to the feet; its cells but the last ROOM_KEEP cut, with those within ROOM_CUT.
    const way: Array<{ x: number; y: number; z: number }> = [];
    for (let p = parent.get(k0) ?? null; p !== null; p = parent.get(p) ?? null) way.push(byKey.get(p)!);
    const cut = new Map<string, number[]>();
    for (const w of way.slice(ROOM_KEEP)) {
      const at = `${w.x},${w.z}`;
      const ys = cut.get(at);
      if (ys) ys.push(w.y);
      else cut.set(at, [w.y]);
    }
    const isCut = (n: { x: number; y: number; z: number }): boolean => {
      for (let dx = -ROOM_CUT; dx <= ROOM_CUT; dx++) {
        for (let dz = -ROOM_CUT; dz <= ROOM_CUT; dz++) {
          const ys = cut.get(`${n.x + dx},${n.z + dz}`);
          if (ys && ys.some((y) => Math.abs(y - n.y) <= 3)) return true;
        }
      }
      return false;
    };
    const seen = new Set<string>([k0]);
    const queue = [k0];
    let open = edgeOf(k0, c);
    for (let i = 0; i < queue.length && !open; i++) {
      for (const next of moves.get(queue[i]) ?? []) {
        if (seen.has(next)) continue;
        const n = byKey.get(next);
        if (!n || isCut(n)) continue;
        seen.add(next);
        queue.push(next);
        if (seen.size > WITCH_ROOM || edgeOf(next, n)) {
          open = true;
          break;
        }
      }
    }
    memo.set(k0, open);
    return open;
  };
}

/**
 * 9e: where a flight from a witch in sight goes (pure): of the cells the bot can walk to, the one that weighs most: its
 * distance from the nearest of the `others` it runs from (the mobs but the witches; up to WITCH_CLEAR, as the plain
 * pick's), WITCH_HIDE_BONUS where no witch sees a bot standing there (`sight`: the nearest witch that sees the cell,
 * read within WITCH_HIDE_RANGE, Infinity for none: `clear`), a quarter of its distance from the nearest witch (up to
 * WITCH_HIDE_RANGE), less a quarter a step. So a hiding place beside the others is no refuge, and of two out of its
 * sight the farther from it. Never one past a witch (pastWitch: beyond it on the line from the bot to it), nor one whose
 * way comes to a witch in its sight nearer than the bot stands now, within its throw (`approach` under the lesser of
 * WITCH_THROW and now, less 1: by it). One in a witch's sight is at least WITCH_REFUGE_MIN_AWAY across and no
 * nearer a witch that sees it than the bot is now (not toward its side). After the first leg (`onFrom`, where the flight
 * began) on away from there, as the plain pick's. Null when none is left: the plain pick then (the only way out may
 * pass it).
 * 10r (z10i-s8): out of its throw first (`beyond`: WITCH_THROW or more from every witch), of those one with a way on from
 * it first (`room`, witchRoomReader: no dead end it follows the bot into; `open`), then a dead end out of its throw,
 * then one in its throw (a nook round a corner 9 off it: it walks round the corner); and the way to it out of its throw
 * when the bot is out of it (`approach` under the lesser of WITCH_THROW and now less 1). Only with a `room` reader given
 * (the flight from a witch, reflexes.ts fleeToRefuge, and 9e's way round, witchWayRound); without one 9e's pick as it was
 * (the group flight's, where the witch is one of the group: with the tiers its first leg went 19 blocks in its sight past
 * the meal 9e's leg was cut for, in 9e's "poisoned"). WITCH10R=off: 9e's pick.
 */
export function pickWitchRefuge(
  cells: ReadonlyArray<WitchRefugeCell>,
  start: { x: number; y: number; z: number },
  others: ReadonlyArray<{ position: { x: number; y: number; z: number } }>,
  witches: ReadonlyArray<{ x: number; y: number; z: number }>,
  sight: (c: { x: number; y: number; z: number }) => number,
  ruledOut: ReadonlySet<string> = new Set(),
  onFrom?: { x: number; z: number },
  room?: (c: { x: number; y: number; z: number }) => boolean
): (WitchRefugeCell & { safety: number; clear: boolean; beyond: boolean; open?: boolean }) | null {
  if (witches.length === 0) return null;
  const out = witchWaysKnobs.out && room !== undefined;
  const nowNear = Math.min(...witches.map((w) => Math.hypot(start.x - w.x, start.y - w.y, start.z - w.z)));
  const passBy = out ? Math.min(WITCH_THROW, nowNear - 1) : Math.min(WITCH_THROW, nowNear) - 1;
  const gone = onFrom ? Math.hypot(start.x - onFrom.x, start.z - onFrom.z) : 0;
  let best: (WitchRefugeCell & { safety: number; clear: boolean; beyond: boolean }) | null = null;
  let bestScore = -Infinity;
  // 10r: those out of its throw, by their score, for the way on.
  const outOfThrow: Array<{ c: WitchRefugeCell & { safety: number; clear: boolean; beyond: boolean }; score: number }> = [];
  for (const c of cells) {
    if (c.hot || ruledOut.has(`${c.x},${c.y},${c.z}`)) continue;
    if (c.approach !== undefined && c.approach < passBy) continue;
    if (pastWitch(start, c, witches)) continue;
    const across = Math.hypot(c.x + 0.5 - start.x, c.z + 0.5 - start.z);
    if (across < 2) continue;
    if (onFrom && Math.hypot(c.x + 0.5 - onFrom.x, c.z + 0.5 - onFrom.z) < gone + 4) continue;
    const seenAt = sight(c);
    const clear = seenAt === Infinity;
    if (!clear && (across < WITCH_REFUGE_MIN_AWAY || seenAt < nowNear)) continue;
    const fromOthers = others.length ? Math.min(...others.map((e) => Math.hypot(c.x + 0.5 - e.position.x, c.y - e.position.y, c.z + 0.5 - e.position.z))) : Infinity;
    const fromWitches = Math.min(...witches.map((w) => Math.hypot(c.x + 0.5 - w.x, c.y - w.y, c.z + 0.5 - w.z)));
    const safety = Math.min(fromOthers, WITCH_CLEAR);
    const score = safety + (clear ? WITCH_HIDE_BONUS : 0) + Math.min(fromWitches, WITCH_HIDE_RANGE) / 4 - c.steps / 4;
    const beyond = fromWitches >= WITCH_THROW;
    if (out && beyond) outOfThrow.push({ c: { ...c, safety, clear, beyond }, score });
    if (score > bestScore) {
      bestScore = score;
      best = { ...c, safety, clear, beyond };
    }
  }
  if (!out || !room || outOfThrow.length === 0) return best;
  outOfThrow.sort((a, b) => b.score - a.score);
  for (const { c } of outOfThrow.slice(0, ROOM_LOOKS)) if (room(c)) return { ...c, open: true };
  return { ...outOfThrow[0].c, open: false };
}

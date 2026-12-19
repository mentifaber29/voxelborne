// Round 26a (docs/phases/26a.md): the creaking, the pure half (the half that acts: faceCreaking.ts).
//
// z26e (snap-94a8e02d, 2026-12-11, 73.9 to 78.9 min): a creaking of a pale garden's heart came at the bot in its strip mine at
// night. The defend reflex struck it nine times for 20 s each ("creaking is still alive after 20 s"); each blow wore the sword, two
// stone swords broke, and arm_up made one again. Every program of the model was cut for five minutes. The creaking hit only while the
// bot looked away from it (arm_up's crafting, mc.mine, mc.place); at health 11 the flight ran 25 blocks with its back to it, was hit
// on every leg, ran into a second creaking's reach, and the bot died.
//
// The game (1.21.11):
// - A creaking with a home (its heart's place, entity data 19) is hurt by nothing a player does: a hit is taken with no damage
//   (a twitch and the heart's particles; the weapon's use is spent). It dies when its heart is broken.
// - It moves only while no player looks at it: the player's view within 60 degrees (dot over 0.5) of one of three points of its
//   body (its eyes, its feet's half block up, between them) with nothing visual between, up to 128 blocks. A creaking that is not
//   active (entity data 17) is woken by such a look within 12 blocks; an active one stands while it is looked at.
// - An active one falls still when no player is within its follow range (32). Its heart takes it down at day, or once it is more
//   than 34 from the heart; a heart spawns one at night with a player within 32 of it.
// - Its blow: 3 (on easy 2.5, 1.3 through iron), once each 40 ticks, and only while it can move. It walks at 0.4 (about 7 blocks
//   a second): faster than a player's sprint, so a flight with the back to it is caught.
//
// The owner's word of 2026-12-11 (creakingKnobs.shown): the heart's place from the entity data may be used once the
// bot's own blow landed on that creaking (a player sees the particles' trail to the heart then), not before, in the vanilla
// profile; in open always. Vanilla reads no server bit for "bound" either: a creaking met in survival always is.
import type { Vec3Like } from "../core/worldState";

/**
 * 26a: `on`, a creaking bound to its heart is no mob for a fight, a flight or a chore's danger (mobKnown.ts knownHostiles leaves it
 * out; the reflexes' answer is face_creaking: faced, backed away from while looked at, its heart broken when in sight and reach) and
 * mc.attack refuses it; `noTurn`, the turn to a sound is not made toward a creaking (a look within 12 wakes it); `heart`, the heart
 * is broken when in sight and reach with the creaking in the look. `CREAKING26A=off`: the line (all three off).
 */
export const creakingKnobs = {
  on: (process.env.CREAKING26A ?? "on") !== "off",
  noTurn: (process.env.CREAKING26A ?? "on") !== "off",
  heart: (process.env.CREAKING26A ?? "on") !== "off",
  /**
   * The owner's word of 2026-12-11 (the heart's place from the entity data): in the vanilla profile only once the
   * bot's own blow showed it (the particles' trail from the struck creaking to its heart), never before; in open always. On, the
   * vanilla profile reads no heart's place (entity data 19) before such a blow and takes every creaking as bound to a heart (a
   * creaking met in survival is: one with none comes from a spawn egg). `CREAKING26A_SHOWN=off`: the first form, the data read in
   * every profile.
   */
  shown: (process.env.CREAKING26A_SHOWN ?? "on") !== "off"
};

/** A perception profile's name (perception.ts PerceptionMode; the pure half takes it as given). */
export type CreakingSight = "open" | "vanilla";

export const CREAKING = "creaking";
/** 1.21.11's entity data of the creaking: 16 can_move, 17 is_active, 18 is_tearing_down, 19 home_pos (minecraft-data). */
const ACTIVE_INDEX = 17;
const HOME_INDEX = 19;
/** A creaking not active is woken by a look within this (Creaking ACTIVATION_RANGE_SQ 144). */
export const ACTIVATION_RANGE = 12;
/** Its follow range: with no player within it, it falls still. */
export const FOLLOW_RANGE = 32;
/** The look's cone: the view's dot with the way to a point of its body over this (the game's look test, 1 - 0.5). */
export const LOOK_COS = 0.5;
/** Its height (minecraft-data 2.7); its eyes at 0.85 of it. */
export const CREAKING_HEIGHT = 2.7;
const CREAKING_EYES = CREAKING_HEIGHT * 0.85;
/** An active creaking known within this is faced. */
export const FACE_RANGE = 16;
/** A blow of a creaking this recent makes it the one to face, wherever it stands. */
export const FACE_HIT_MS = 3000;
/** The way back ends this far from it: beyond its follow range, so it falls still. */
export const RETREAT_TO = 34;
/** The way back never comes nearer to it than this. */
export const RETREAT_NEAR = 2.5;
/** The heart is broken only with the creaking within this cone of the look at the heart (40 degrees, inside the game's 60). */
export const HEART_CONE_COS = Math.cos((40 * Math.PI) / 180);

type DataEntity = { name?: string; metadata?: unknown[] } | null | undefined;

/** Its heart's place (entity data 19), or null: not a creaking, or one with no heart (a spawn egg's, hurt as any mob). */
export function creakingHome(entity: DataEntity): Vec3Like | null {
  if (!entity || entity.name !== CREAKING) return null;
  const v = entity.metadata?.[HOME_INDEX] as { x?: unknown; y?: unknown; z?: unknown } | null | undefined;
  if (!v || typeof v !== "object" || typeof v.x !== "number" || typeof v.y !== "number" || typeof v.z !== "number") return null;
  return { x: v.x, y: v.y, z: v.z };
}

/** A creaking bound to its heart by its entity data (19): nothing a player does hurts it. */
export function boundCreaking(entity: DataEntity): boolean {
  return creakingHome(entity) !== null;
}

/** Whether the profile may read the heart's place from the entity data: open always, vanilla once the bot's blow showed it. */
export function heartReadable(sight: CreakingSight, shown: boolean): boolean {
  return sight === "open" || shown || !creakingKnobs.shown;
}

/**
 * 26a (creakingKnobs.shown): a creaking taken as bound to its heart. Open reads the entity data; vanilla takes every creaking
 * as bound (what a player knows: survival meets no other), the server's own bit unread.
 */
export function boundAs(entity: DataEntity, sight: CreakingSight): boolean {
  if (!entity || entity.name !== CREAKING) return false;
  return sight === "open" || !creakingKnobs.shown ? boundCreaking(entity) : true;
}

/** 26a (creakingKnobs.shown): the heart's place the profile may use (heartReadable), or null. */
export function heartAs(entity: DataEntity, sight: CreakingSight, shown: boolean): Vec3Like | null {
  return heartReadable(sight, shown) ? creakingHome(entity) : null;
}

/** The bot's own blow and the creaking's twitch (entity event 66) within this: the blow landed, its heart's trail shown. */
export const SHOW_MS = 1500;

/** Per bot: the creakings it swung at lately (id to when) and those whose heart its blow showed. */
const blows = new WeakMap<object, { swung: Map<number, number>; shown: Set<number> }>();

function blowsOf(bot: object): { swung: Map<number, number>; shown: Set<number> } {
  let b = blows.get(bot);
  if (!b) {
    b = { swung: new Map(), shown: new Set() };
    blows.set(bot, b);
  }
  return b;
}

/** 26a: the bot's own blow went out at the creaking `id` (vanilla.ts's reach rule passed). */
export function noteOwnSwing(bot: object, id: number, now = Date.now()): void {
  blowsOf(bot).swung.set(id, now);
}

/**
 * 26a: the creaking `id` twitched (entity event 66: a blow landed on it, hurt by nothing; the server sends the heart's particles
 * then, its trail from the creaking to the heart). After the bot's own swing within SHOW_MS its heart is shown to the bot.
 */
export function noteTwitch(bot: object, id: number, now = Date.now()): boolean {
  const b = blowsOf(bot);
  const at = b.swung.get(id);
  if (at === undefined || now - at > SHOW_MS) return false;
  b.swung.delete(id);
  b.shown.add(id);
  return true;
}

/** 26a: the creaking `id` is gone: its record forgotten. */
export function forgetCreaking(bot: object, id: number): void {
  const b = blows.get(bot);
  if (!b) return;
  b.swung.delete(id);
  b.shown.delete(id);
}

/** 26a: whether the bot's own blow showed the creaking `id`'s heart. */
export function heartShown(bot: object, id: number): boolean {
  return blows.get(bot)?.shown.has(id) ?? false;
}

/** A creaking that is awake (entity data 17): it goes after a player while not looked at. */
export function creakingActive(entity: DataEntity): boolean {
  return !!entity && entity.name === CREAKING && entity.metadata?.[ACTIVE_INDEX] === true;
}

/** 26a: a creaking no fight, flight or danger read counts (creakingKnobs.on): one bound to its heart (boundAs). */
export function creakingLetBe(entity: DataEntity, sight: CreakingSight): boolean {
  return creakingKnobs.on && boundAs(entity, sight);
}

/** 26a: where its heart is, for the model: the place when the profile may use it (heartAs), else only near. Model-facing. */
export function heartWords(home: Vec3Like | null): string {
  return home ? `at (${home.x}, ${home.y}, ${home.z})` : "somewhere near, inside a pale oak trunk";
}

/** 26a: mc.attack's refusal at a creaking bound to its heart (creakingKnobs.on), or null. Model-facing text. */
export function creakingAttackRefusal(entity: DataEntity, sight: CreakingSight, shown: boolean): string | null {
  if (!creakingLetBe(entity, sight)) return null;
  return `the creaking is bound to its creaking heart ${heartWords(heartAs(entity, sight, shown))}: nothing hurts it while the heart stands, a blow only wears the weapon. It moves only while not looked at; break the heart or keep away from it at night`;
}

/** The three points of its body the game's look test aims at: its eyes, its feet's half block up, between them. */
export function creakingPoints(feet: Vec3Like): Vec3Like[] {
  return [
    { x: feet.x, y: feet.y + CREAKING_EYES, z: feet.z },
    { x: feet.x, y: feet.y + 0.5, z: feet.z },
    { x: feet.x, y: feet.y + CREAKING_EYES / 2, z: feet.z }
  ];
}

/** The point the bot looks at: between its eyes and its feet (the middle of the game's three). */
export function creakingAim(feet: Vec3Like): Vec3Like {
  return { x: feet.x, y: feet.y + CREAKING_EYES / 2, z: feet.z };
}

/** The view's unit vector for a mineflayer yaw and pitch. */
export function viewOf(yaw: number, pitch: number): Vec3Like {
  return { x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) };
}

/** Whether `point` lies within the cone (`cos`) of the view from `eye`. */
export function inCone(eye: Vec3Like, view: Vec3Like, point: Vec3Like, cos = LOOK_COS): boolean {
  const dx = point.x - eye.x;
  const dy = point.y - eye.y;
  const dz = point.z - eye.z;
  const length = Math.hypot(dx, dy, dz);
  if (length < 1e-6) return true;
  return (dx * view.x + dy * view.y + dz * view.z) / length > cos;
}

export interface CreakingSeen {
  id: number;
  distance: number;
  bound: boolean;
  active: boolean;
  /** Known to the reflexes (mobKnown.ts: seen, heard with nothing between, its blow). */
  known: boolean;
  /** Since its last blow on the bot, or null. */
  hitMsAgo: number | null;
}

/**
 * 26a: the creaking to face, or null: one bound to its heart that struck the bot within FACE_HIT_MS; else the nearest known one
 * that is awake within FACE_RANGE. One that is not awake is let be (a look within 12 would wake it).
 */
export function creakingToFace(seen: ReadonlyArray<CreakingSeen>): { id: number; why: string } | null {
  const bound = seen.filter((c) => c.bound);
  const struck = bound.filter((c) => c.hitMsAgo !== null && c.hitMsAgo <= FACE_HIT_MS).sort((a, b) => a.distance - b.distance)[0];
  if (struck) return { id: struck.id, why: `a creaking bound to its heart struck the bot, ${struck.distance.toFixed(1)} blocks away: faced, never fought` };
  const awake = bound.filter((c) => c.known && c.active && c.distance <= FACE_RANGE).sort((a, b) => a.distance - b.distance)[0];
  if (awake) return { id: awake.id, why: `a creaking bound to its heart is after the bot, ${awake.distance.toFixed(1)} blocks away: faced, never fought` };
  return null;
}

// ---- The way back while it is looked at ----------------------------------------------------------------------------------------

export type CellLookup = (x: number, y: number, z: number) => { name: string; boundingBox: string } | null | undefined;

/** Cells the way back never stands in or on. */
const HURTS = new Set(["lava", "fire", "soul_fire", "powder_snow", "cobweb", "sweet_berry_bush", "campfire", "soul_campfire", "magma_block", "wither_rose", "cactus", "pointed_dripstone", "nether_portal", "end_portal"]);

function thin(name: string): boolean {
  return name.endsWith("carpet");
}

/** A cell the body passes through: no shape (or a carpet's), nothing that hurts. Unknown is not. */
function passable(b: { name: string; boundingBox: string } | null | undefined): boolean {
  return !!b && (b.boundingBox === "empty" || thin(b.name)) && !HURTS.has(b.name);
}

function floorOk(b: { name: string; boundingBox: string } | null | undefined): boolean {
  return !!b && b.boundingBox === "block" && !thin(b.name) && !HURTS.has(b.name);
}

function standable(lookup: CellLookup, x: number, y: number, z: number): boolean {
  return passable(lookup(x, y, z)) && passable(lookup(x, y + 1, z)) && floorOk(lookup(x, y - 1, z));
}

function clear(lookup: CellLookup, x: number, y: number, z: number): boolean {
  return passable(lookup(x, y, z)) && passable(lookup(x, y + 1, z));
}

const DIRS: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** The cells one step from `c` (feet cells), with the step's cost: level, one up (a jump, straight only), or a drop of 1 to 3. */
export function stepsFrom(lookup: CellLookup, c: Vec3Like): Array<{ x: number; y: number; z: number; cost: number }> {
  const out: Array<{ x: number; y: number; z: number; cost: number }> = [];
  for (const [dx, dz] of DIRS) {
    const x = c.x + dx;
    const z = c.z + dz;
    const diagonal = dx !== 0 && dz !== 0;
    if (diagonal) {
      if (!clear(lookup, c.x + dx, c.y, c.z) || !clear(lookup, c.x, c.y, c.z + dz)) continue;
      if (standable(lookup, x, c.y, z)) out.push({ x, y: c.y, z, cost: 1.42 });
      continue;
    }
    if (standable(lookup, x, c.y, z)) {
      out.push({ x, y: c.y, z, cost: 1 });
      continue;
    }
    if (passable(lookup(c.x, c.y + 2, c.z)) && standable(lookup, x, c.y + 1, z)) {
      out.push({ x, y: c.y + 1, z, cost: 2 });
      continue;
    }
    if (!clear(lookup, x, c.y, z)) continue;
    for (let k = 1; k <= 3; k++) {
      const below = lookup(x, c.y - k, z);
      if (!passable(below)) break;
      if (floorOk(lookup(x, c.y - k - 1, z))) {
        out.push({ x, y: c.y - k, z, cost: 1 + 0.5 * k });
        break;
      }
    }
  }
  return out;
}

/** Whether a line from `from` to `to` meets no block with a shape (carpets aside), sampled each `step`. */
export function lineClear(lookup: CellLookup, from: Vec3Like, to: Vec3Like, step = 0.4): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy, dz) / step));
  let last = "";
  for (let i = 1; i < n; i++) {
    const x = Math.floor(from.x + (dx * i) / n);
    const y = Math.floor(from.y + (dy * i) / n);
    const z = Math.floor(from.z + (dz * i) / n);
    const key = `${x},${y},${z}`;
    if (key === last) continue;
    last = key;
    const b = lookup(x, y, z);
    if (!b) return false;
    if (b.boundingBox === "block" && !thin(b.name)) return false;
  }
  return true;
}

export interface RetreatPlan {
  /** The cells to walk (feet cells, the start left out). */
  path: Vec3Like[];
  /** Whether the path ends RETREAT_TO or more from the creaking. */
  reached: boolean;
  /** The path's end's distance from it (across). */
  distance: number;
  expanded: number;
}

const EYE = 1.62;
const NO_SIGHT_COST = 6;
const WATER_COST = 3;

/**
 * 26a: the way back from a creaking that stands while looked at: from `start` (the feet cell) over cells a player walks (level,
 * a jump of one, a drop of up to 3; nothing that hurts), each step no nearer to it (across; never within RETREAT_NEAR), to a cell
 * RETREAT_TO from it; cells from whose eyes the creaking's body cannot be seen cost more (it moves once out of the look), so do the
 * cells within FOLLOW_RANGE of a known heart (`hearts`) and the water. With no such cell within `maxNodes`, the farthest one found.
 */
export function planRetreat(lookup: CellLookup, start: Vec3Like, creaking: Vec3Like, options: { hearts?: ReadonlyArray<Vec3Like>; goal?: number; maxNodes?: number } = {}): RetreatPlan {
  const goal = options.goal ?? RETREAT_TO;
  const maxNodes = options.maxNodes ?? 3000;
  const hearts = options.hearts ?? [];
  const points = creakingPoints(creaking);
  const across = (c: Vec3Like): number => Math.hypot(c.x + 0.5 - creaking.x, c.z + 0.5 - creaking.z);
  const key = (c: Vec3Like): string => `${c.x},${c.y},${c.z}`;
  const sightCache = new Map<string, boolean>();
  const sees = (c: Vec3Like): boolean => {
    const k = key(c);
    let v = sightCache.get(k);
    if (v === undefined) {
      const eye = { x: c.x + 0.5, y: c.y + EYE, z: c.z + 0.5 };
      v = points.some((p) => lineClear(lookup, eye, p));
      sightCache.set(k, v);
    }
    return v;
  };
  const heartCost = (c: Vec3Like): number => {
    let cost = 0;
    for (const h of hearts) {
      const d = Math.hypot(c.x + 0.5 - (h.x + 0.5), c.y - h.y, c.z + 0.5 - (h.z + 0.5));
      if (d < FOLLOW_RANGE) cost += (0.5 * (FOLLOW_RANGE - d)) / FOLLOW_RANGE;
    }
    return cost;
  };
  const s = { x: Math.floor(start.x), y: Math.floor(start.y), z: Math.floor(start.z) };
  const g = new Map<string, number>([[key(s), 0]]);
  const parent = new Map<string, Vec3Like | null>([[key(s), null]]);
  const closed = new Set<string>();
  // A small binary heap of [f, cell].
  const heap: Array<{ f: number; c: Vec3Like }> = [];
  const push = (f: number, c: Vec3Like): void => {
    heap.push({ f, c });
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p].f <= heap[i].f) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = (): { f: number; c: Vec3Like } | undefined => {
    const top = heap[0];
    const end = heap.pop();
    if (heap.length && end) {
      heap[0] = end;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l].f < heap[m].f) m = l;
        if (r < heap.length && heap[r].f < heap[m].f) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  const h = (c: Vec3Like): number => Math.max(0, goal - across(c));
  push(h(s), s);
  let best: Vec3Like = s;
  let expanded = 0;
  const pathTo = (end: Vec3Like): Vec3Like[] => {
    const out: Vec3Like[] = [];
    for (let c: Vec3Like | null | undefined = end; c && key(c) !== key(s); c = parent.get(key(c))) out.push(c);
    return out.reverse();
  };
  while (heap.length && expanded < maxNodes) {
    const top = pop() as { f: number; c: Vec3Like };
    const k = key(top.c);
    if (closed.has(k)) continue;
    closed.add(k);
    expanded++;
    const d = across(top.c);
    if (d >= goal) return { path: pathTo(top.c), reached: true, distance: d, expanded };
    if (d > across(best) + 1e-9) best = top.c;
    for (const n of stepsFrom(lookup, top.c)) {
      const nk = key(n);
      if (closed.has(nk)) continue;
      const nd = across(n);
      // Never toward it: each step keeps its distance (across) or gains, and never within RETREAT_NEAR.
      if (nd < d - 0.3 || nd < RETREAT_NEAR) continue;
      const water = lookup(n.x, n.y, n.z)?.name === "water" ? WATER_COST : 0;
      const cost = (g.get(k) ?? 0) + n.cost + water + heartCost(n) + (sees(n) ? 0 : NO_SIGHT_COST);
      if (cost >= (g.get(nk) ?? Number.POSITIVE_INFINITY)) continue;
      g.set(nk, cost);
      parent.set(nk, top.c);
      push(cost + h(n), { x: n.x, y: n.y, z: n.z });
    }
  }
  return { path: pathTo(best), reached: false, distance: across(best), expanded };
}

/**
 * 26a: whether the heart may be broken from here: the creaking stays in the look while the bot looks at the heart's seen point
 * (one of its body's points within HEART_CONE_COS of that look, with a clear line from the eyes).
 */
export function heartInLook(eye: Vec3Like, heartPoint: Vec3Like, creakingFeet: Vec3Like, sight: (point: Vec3Like) => boolean): boolean {
  const dx = heartPoint.x - eye.x;
  const dy = heartPoint.y - eye.y;
  const dz = heartPoint.z - eye.z;
  const length = Math.hypot(dx, dy, dz);
  if (length < 1e-6) return false;
  const view = { x: dx / length, y: dy / length, z: dz / length };
  return creakingPoints(creakingFeet).some((p) => inCone(eye, view, p, HEART_CONE_COS) && sight(p));
}

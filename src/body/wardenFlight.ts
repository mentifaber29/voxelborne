// Round 16k: the flight from a warden that attacks, never past it and out of its sonic boom's reach; no chore with a warden
// near (docs/phases/16k.md).
// The case: 16f's drill with a warden that really attacks, at z15i-s11's place (the run's death at 257.75 min, docs/phases/16f.md
// section 4). 15i's flight (reflexes.ts `flee` from a warden within 12) lived there only by reaching the 2-high pocket the warden
// cannot enter, and it ended at its SAFE_DISTANCE of 14, inside the sonic boom's 15 across: a boom of 6 each 5.1 s through
// the walls with the cook there, dead in about 45 s (four deaths); from other starts its legs went past the warden ("the
// safest soonest, through or past them": two deaths); a flight on out of the boom's reach by the same pick ran past it (16f's
// `deepDarkKnobs.boom`: dead 4 of 4). The cook (and other chores) started 14 to 27 off a warden, attacking or searching; their
// noise brought it and caused most of the deaths.
// The owner, 2026-12-01, to 16f's open points 1 and 2: "Yes, never past it" (the flight from an attacking warden weighs it
// like 14g's piglin brute, never past it, and ends only beyond its boom's reach of 15 by a way that does not pass it), and
// "Yes, block them" (no cooking, digging, building or crafting while a warden is known within about 30 blocks: away first, then
// work).
//
// The game's rules (1.21.11; 16f's probes):
//  - its sonic boom reaches a target closer than 15 across and 20 up or down, through walls,
//    armour and shield, once each 5.1 s (16f: 6 a boom on easy through iron); its blow 16 on easy;
//  - it is 2.9 tall: it walks only where three blocks are free over a floor (a 2-high pocket shuts it out), and with a target it
//    drops any height (a mob's longest fall grows with its health: about 330 for its 500);
//  - a target it cannot reach it walks as near to as it can and booms from there (16f: (-13944.4, -42, -2539.4) at the
//    pocket's mouth, every rep).
// So "beyond the boom's reach" of a warden that walks is a place BOOM_CLEAR across (the reach and 1: it stands anywhere on its
// floor) from every place it can walk to, or 20 up or down: in the open (16f's east cave) there is none, it follows, and the
// flight there died (16f's boom arm); in z15i-s11's pocket, its far end (16.6 and 17.0 off the warden's nearest floor).
//
// The flight (reflexes.ts fleeToRefuge and fleeWith, behind wardenFlightKnobs.never), with a warden that attacks among those it
// runs from:
//  - its refuge (pickWardenRefuge): a dry cell the bot can walk to, never past the warden (14g's and 9e's pastWitch), out of
//    the boom's reach of every place it can walk to (wardenCells, boomFreeReader), by a way that keeps out of its blow's reach
//    from where it walks and does not close on it where it stands (wardenWayReader: 14g's `approach`, read against its walk
//    too: it cannot follow into a 2-high pocket); the nearest by the way;
//  - none such: 15i's pick (pickRefuge) of the cells not by it (byWarden); none of those at the first leg, 15i's plain pick (as
//    14g's brute rule: the only way may pass it), after it none (the legs end);
//  - it goes on while the warden is in its boom's reach (reflexes.ts stillNear), not along the trail back (the way back is not
//    weighed by it: 14g's open point 2);
//  - it starts at 15i's 12, and also for an attacking warden known in its boom's reach (after one that found no way out of it,
//    not again for WARDEN_AGAIN_MS);
//  - 16f's warned reach bars its refuges as any flight's, but a shrieker's with a warden within 24 every way of it (that one
//    cannot warn or summon: shriekerSilenced).
// The chores (wardenHoldsChores, behind wardenFlightKnobs.chores): WARDEN_CHORES (the cook, the gathering, the pick-up, the
// clean-up, the crafting reactions, the digging ones) do not start, and one under way is cut, while a warden is known within
// WARDEN_CHORE_CLEAR, by 12m's rule or heard there through the walls (or was, within WARDEN_KEPT_MS, at a place within it): its
// own answers first (the quiet way, the flight), the chore after.
import type { Bot } from "mineflayer";
import { BOOM_ACROSS, BOOM_CLEAR, WARDEN_SMELLS, attacksNow, boxAway } from "./deepDark";
import { knownHostiles, soundOf } from "./mobKnown";
import { nearbyEntities, type EntityInfo } from "./observe";
import { neverFought } from "./threats";
import { pastWitch } from "./witchWays";

/**
 * The round's knobs: `never` (the flight from a warden that attacks: never past it, out of its boom's reach; off: 15i's flight
 * as 16f left it) and `chores` (no chore with a warden near; off: 16f's). Both on; both off, the line.
 */
export const wardenFlightKnobs = { never: true, chores: true };

/** The boom's reach up and down (the game's: closer than 15 across and 20 up or down). */
export const BOOM_UP = 20;
/**
 * A chore (WARDEN_CHORES) waits while a warden is known within this: its hearing through a sculk sensor (a sensor within 8 of
 * the bot clicks, the warden hears the click within 16 of the sensor as the bot's: 24) and its smell's box (WARDEN_SMELLS, 24
 * every way) with a margin; 16f's quiet drill rep 3: the cook 27 off it (the smoker's blocks) brought it.
 */
export const WARDEN_CHORE_CLEAR = 30;
/** A warden once known holds the chores this long at its last known place, while the client still has it (it goes back into the ground only after a minute without a disturbance: its dig cooldown, 1200 ticks). */
export const WARDEN_KEPT_MS = 60_000;
/** After a flight from a warden's boom that found no way out of it, none again from its boom (15i's from 12 as ever) for this long. */
export const WARDEN_AGAIN_MS = 10_000;
/**
 * The way to a refuge it cannot follow to keeps this far across from where it can walk (walkDistanceReader): its blow reaches
 * about 1.6 across from its middle (a mob's attack box, its own grown by 0.83), it stands anywhere on its floor (up to 1 off a
 * cell's middle at a rim), and a leg's walk cuts a corner by 1: 4.
 */
export const WARDEN_PASS = 4;
/** Its blow up or down: its body is 2.9 tall. */
export const WARDEN_REACH_UP = 3;
/** walkDistanceReader reads this far (farther is as far). */
export const WALK_READ = 8;
/** The warden's walk read this far round it, at most this many cells (wardenCells). */
export const WARDEN_CELLS = 6000;
export const WARDEN_CELL_RADIUS = 64;

/**
 * The reactions held near a warden: what cooks, digs, builds or crafts (the owner's four), and the gathering, the pick-up and
 * the clean-up (their walks and the clean-up's digging). Not the fights, the flights, the shelters (dig_in, the walls, the
 * pillar: answers to a danger), the meals.
 */
export const WARDEN_CHORES: ReadonlySet<string> = new Set(["cook", "gather", "pick_up", "clean_up", "arm_up", "early_gear", "better_sword", "diamond_gear", "break_spawner", "leg_logs", "leg_gravel", "dig_out"]);

type P3 = { x: number; y: number; z: number };
type Lookup = (x: number, y: number, z: number) => { name: string; boundingBox: string } | null | undefined;

// ---- pure ----------------------------------------------------------------------------------------------------

/** In the warden's boom's reach (pure): closer than `across` across and BOOM_UP up or down (the game's rule). */
export function inBoomReach(warden: P3, at: P3, across = BOOM_ACROSS): boolean {
  return Math.hypot(warden.x - at.x, warden.z - at.z) < across && Math.abs(warden.y - at.y) < BOOM_UP;
}

/**
 * The cells a warden can walk to from `feet` (pure on `lookup`): three blocks free over a floor (no fluid, no fire), a step up
 * of 1 with the head room, drops of any height to 24 (with a target its longest fall is its health's). Breadth first, at most
 * `maxNodes`, within `radius` across of `center` (the bot: farther cells cannot reach a refuge's boom). Its floor first: the
 * cell under its feet, or the first standable one below (in a jump or a fall), else the one above. `truncated` when the count
 * ended the search (cells it can walk to may be missing).
 */
export function wardenCells(lookup: Lookup, feet: P3, maxNodes = WARDEN_CELLS, radius = WARDEN_CELL_RADIUS, center: P3 = feet): P3[] & { truncated: boolean } {
  const open = (x: number, y: number, z: number): boolean => {
    const b = lookup(x, y, z);
    return !!b && b.boundingBox === "empty" && !/lava|water|fire/.test(b.name);
  };
  const stand = (x: number, y: number, z: number): boolean => {
    const f = lookup(x, y - 1, z);
    return !!f && f.boundingBox === "block" && open(x, y, z) && open(x, y + 1, z) && open(x, y + 2, z);
  };
  const fx = Math.floor(feet.x);
  const fz = Math.floor(feet.z);
  const cx = Math.floor(center.x);
  const cz = Math.floor(center.z);
  let fy: number | null = null;
  for (const dy of [0, -1, -2, -3, 1]) {
    if (stand(fx, Math.floor(feet.y) + dy, fz)) {
      fy = Math.floor(feet.y) + dy;
      break;
    }
  }
  if (fy === null) return Object.assign([] as P3[], { truncated: false });
  const seen = new Set<string>([`${fx},${fy},${fz}`]);
  const queue: P3[] = [{ x: fx, y: fy, z: fz }];
  let head = 0;
  while (head < queue.length && head < maxNodes) {
    const c = queue[head++];
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = c.x + dx;
      const nz = c.z + dz;
      if (Math.abs(nx - cx) > radius || Math.abs(nz - cz) > radius) continue;
      let ny: number | null = null;
      if (stand(nx, c.y, nz)) ny = c.y;
      else if (open(c.x, c.y + 3, c.z) && stand(nx, c.y + 1, nz)) ny = c.y + 1;
      else if (open(nx, c.y, nz) && open(nx, c.y + 1, nz) && open(nx, c.y + 2, nz)) {
        for (let k = 1; k <= 24; k++) {
          if (stand(nx, c.y - k, nz)) {
            ny = c.y - k;
            break;
          }
          if (!open(nx, c.y - k, nz)) break;
        }
      }
      if (ny === null) continue;
      const key = `${nx},${ny},${nz}`;
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push({ x: nx, y: ny, z: nz });
    }
  }
  return Object.assign(queue.slice(0, head), { truncated: head < queue.length });
}

/** The walk of the wardens a flight weighs (wardenCells from each, round the bot): the cells, their columns, whether a search was cut short. */
export function wardenWalkOf(lookup: Lookup, wardens: readonly P3[], bot: P3, maxNodes = WARDEN_CELLS, radius = WARDEN_CELL_RADIUS): { cells: P3[]; on: Set<string>; truncated: boolean } {
  const cells: P3[] = [];
  const keys = new Set<string>();
  const on = new Set<string>();
  let truncated = false;
  for (const w of wardens) {
    if (on.has(`${Math.floor(w.x)},${Math.floor(w.z)}`)) continue;
    const walk = wardenCells(lookup, w, maxNodes, radius, bot);
    // No floor read under it (a block the read does not stand on): its walk unknown.
    truncated ||= walk.truncated || walk.length === 0;
    for (const c of walk) {
      const k = `${c.x},${c.y},${c.z}`;
      if (keys.has(k)) continue;
      keys.add(k);
      cells.push(c);
      on.add(`${c.x},${c.z}`);
    }
  }
  return { cells, on, truncated };
}

/**
 * Whether a bot standing in a cell is out of the boom's reach of a warden anywhere it can walk (pure): `clear` or more across
 * from every one of `walk` (the cells' middles) and of `wardens` (where they stand now), or BOOM_UP up or down.
 */
export function boomFreeReader(walk: readonly P3[], wardens: readonly P3[], clear = BOOM_CLEAR): (c: P3) => boolean {
  // The warden's cells by column.
  const columns = new Map<string, number[]>();
  for (const w of walk) {
    const k = `${w.x},${w.z}`;
    const ys = columns.get(k);
    if (ys) ys.push(w.y);
    else columns.set(k, [w.y]);
  }
  const r = Math.ceil(clear);
  const memo = new Map<string, boolean>();
  return (c) => {
    const key = `${c.x},${c.y},${c.z}`;
    const known = memo.get(key);
    if (known !== undefined) return known;
    const mx = c.x + 0.5;
    const mz = c.z + 0.5;
    let free = !wardens.some((w) => Math.hypot(w.x - mx, w.z - mz) < clear && Math.abs(w.y - c.y) < BOOM_UP);
    for (let dx = -r; dx <= r && free; dx++) {
      for (let dz = -r; dz <= r && free; dz++) {
        if (Math.hypot(dx, dz) >= clear) continue;
        const ys = columns.get(`${c.x + dx},${c.z + dz}`);
        if (ys && ys.some((y) => Math.abs(y - c.y) < BOOM_UP)) free = false;
      }
    }
    memo.set(key, free);
    return free;
  };
}

/**
 * Whether a zone is a sculk shrieker's reach that cannot warn now (pure): 16f's warned zone (a ball round the shrieker) with one of
 * `wardens` within WARDEN_SMELLS every way of the shrieker (the game: no warning, no summon, with a warden within 24 every way
 * of it). The flight from a warden leaves those out of its bar (the pocket by z15i-s11's first shrieker, the warden at it) and
 * keeps the rest: the measure's quiet rep 3 (the first version, every warned reach left out), the flight to the pocket's far end
 * from 33 off that shrieker went by it: a shriek, a second warden.
 */
export function shriekerSilenced(zone: { warned?: unknown; x: number; z: number; ball?: number }, wardens: readonly P3[]): boolean {
  if (!zone.warned || zone.ball === undefined) return false;
  return wardens.some((w) => boxAway(w, { x: zone.x, y: zone.ball!, z: zone.z }) < WARDEN_SMELLS);
}

/** The way through the air from a cell (its feet's middle) to the nearest of `wardens` (pure): reachableCells' `sight` for the way's `approach`. */
export function wardenDistanceReader(wardens: readonly P3[]): (x: number, y: number, z: number) => number {
  return (x, y, z) => Math.min(...wardens.map((w) => Math.hypot(x + 0.5 - w.x, y - w.y, z + 0.5 - w.z)));
}

/**
 * How near a cell (its middle) comes to the places the warden can walk to (pure): across to the nearest of `walk` within
 * WARDEN_REACH_UP up or down, up to WALK_READ (farther reads as WALK_READ). reachableCells' `sight` for the way's `approach`
 * to its reach: a warden that cannot follow (a 2-high pocket) is passed at 8 off its floor's edge safely, but not 2 off it (16f's
 * second flight: back by the death's place, 2 off its floor, two blows).
 */
export function walkDistanceReader(walk: readonly P3[]): (x: number, y: number, z: number) => number {
  const columns = new Map<string, number[]>();
  for (const w of walk) {
    const k = `${w.x},${w.z}`;
    const ys = columns.get(k);
    if (ys) ys.push(w.y);
    else columns.set(k, [w.y]);
  }
  const memo = new Map<string, number>();
  return (x, y, z) => {
    const key = `${x},${y},${z}`;
    const known = memo.get(key);
    if (known !== undefined) return known;
    let best = WALK_READ;
    for (let dx = -WALK_READ; dx <= WALK_READ; dx++) {
      for (let dz = -WALK_READ; dz <= WALK_READ; dz++) {
        const d = Math.hypot(dx, dz);
        if (d >= best) continue;
        const ys = columns.get(`${x + dx},${z + dz}`);
        if (ys && ys.some((wy) => Math.abs(wy - y) <= WARDEN_REACH_UP)) best = d;
      }
    }
    memo.set(key, best);
    return best;
  };
}

/**
 * Whether a refuge is by a warden for 15i's pick (pure): past one of them seen from `start` (pastWitch), or its way
 * (`approach` by wardenDistanceReader: the least distance to them on the way that keeps farthest) nearer one than the bot
 * stands now less 1, and within BOOM_CLEAR (14g's rule for the brute).
 */
export function byWarden(start: P3, c: { x: number; z: number; approach?: number }, wardens: readonly P3[]): boolean {
  if (wardens.length === 0) return false;
  if (pastWitch(start, c, wardens)) return true;
  const nowNear = Math.min(...wardens.map((w) => Math.hypot(start.x - w.x, start.y - w.y, start.z - w.z)));
  return (c.approach ?? Infinity) < Math.min(BOOM_CLEAR, nowNear - 1);
}

/**
 * The way's read for the refuge it cannot follow to (pure; reachableCells' `sight`, its `approach` the way's least): a cell's
 * margin, the lesser of its distance across from where the warden walks (walkDistanceReader) over the lesser of WARDEN_PASS and
 * the bot's own less 1, and its distance through the air from where the wardens stand now over the lesser of WARDEN_PASS and
 * the bot's own less 1 (a share at 0 or under is no bar). A way whose `approach` is 1 or more keeps out of its blow's reach
 * from everywhere it walks and does not close on it where it stands: 16f's pocket mouth (the way to the far end 7.8 off its
 * walk, 8.0 off it, the bot 11.1 off) passes; the measure's "east" rep 1 (the bot on its walk, the way to the pocket through
 * where it stood 9.6 off) does not.
 */
export function wardenWayReader(walkAt: (x: number, y: number, z: number) => number, wardens: readonly P3[], feet: P3, here: P3): (x: number, y: number, z: number) => number {
  const nowWalk = walkAt(feet.x, feet.y, feet.z);
  const nowNear = Math.min(...wardens.map((w) => Math.hypot(here.x - w.x, here.y - w.y, here.z - w.z)));
  const byWalk = Math.min(WARDEN_PASS, nowWalk - 1);
  const byStand = Math.min(WARDEN_PASS, nowNear - 1);
  const at = wardenDistanceReader(wardens);
  return (x, y, z) => Math.min(byWalk > 0 ? walkAt(x, y, z) / byWalk : Infinity, byStand > 0 ? at(x, y, z) / byStand : Infinity);
}

/**
 * Where the flight from a warden that attacks goes (pure): of the cells the bot can walk to (reachableCells, with `approach`
 * by wardenWayReader), the nearest by the way that is out of the boom's reach of everywhere it walks (`free`,
 * boomFreeReader), not past it (pastWitch), and whose way keeps out of its reach (`approach` 1 or more); not one hot, ruled
 * out, or the bot's own cell. Null: none (15i's pick next).
 */
export function pickWardenRefuge<T extends P3 & { steps: number; hot?: boolean; approach?: number }>(cells: readonly T[], start: P3, wardens: readonly P3[], free: (c: T) => boolean, ruledOut: ReadonlySet<string> = new Set()): T | null {
  if (wardens.length === 0) return null;
  const passBy = 1;
  let best: T | null = null;
  for (const c of cells) {
    if (best && c.steps >= best.steps) continue;
    if (c.hot || ruledOut.has(`${c.x},${c.y},${c.z}`)) continue;
    if (Math.hypot(c.x + 0.5 - start.x, c.z + 0.5 - start.z) < 1) continue;
    if (pastWitch(start, c, wardens)) continue;
    if ((c.approach ?? Infinity) < passBy) continue;
    if (!free(c)) continue;
    best = c;
  }
  return best;
}

// ---- the bot ---------------------------------------------------------------------------------------------------

/** The wardens a flight weighs (the knob on): those among `near` that attack as the client reads them, where they stand. */
export function wardensWeighed(bot: Bot, near: ReadonlyArray<EntityInfo>): P3[] {
  if (!wardenFlightKnobs.never) return [];
  return near.filter((e) => neverFought(e.name) && attacksNow(bot, bot.entities[e.id])).map((e) => ({ x: e.position.x, y: e.position.y, z: e.position.z }));
}

/** A warden that attacks, in its boom's reach of the bot (the knob on; the flight's `stillNear`). */
export function boomStillNear(bot: Bot, e: EntityInfo): boolean {
  return wardenFlightKnobs.never && neverFought(e.name) && !!bot.entity && inBoomReach(e.position, bot.entity.position) && attacksNow(bot, bot.entities[e.id]);
}

/** The reflexes' warden in its boom's reach that attacks (known, 12m), the nearest; or undefined. */
export function wardenInBoomReach(bot: Bot): EntityInfo | undefined {
  if (!wardenFlightKnobs.never || !bot.entity) return undefined;
  return knownHostiles(bot, BOOM_ACROSS + BOOM_UP, "warden").find((e) => neverFought(e.name) && inBoomReach(e.position, bot.entity.position) && attacksNow(bot, bot.entities[e.id]));
}

/** A warden's last known place (wardenHoldsChores). */
export interface KeptWarden {
  x: number;
  y: number;
  z: number;
  t: number;
}

/**
 * The chores' hold (pure): `known` (the wardens the reflexes know now) noted in `kept` with `now`; those the client no longer
 * has (`alive` false: gone into the ground, dead) or known last more than WARDEN_KEPT_MS ago dropped; the nearest last known
 * place within WARDEN_CHORE_CLEAR of `here`, its distance and whether it is a kept one (not known now); or null.
 */
export function choreHoldOf(kept: Map<number, KeptWarden>, known: ReadonlyArray<{ id: number; position: P3 }>, here: P3, alive: (id: number) => boolean, now: number): { distance: number; kept: boolean } | null {
  for (const e of known) kept.set(e.id, { x: e.position.x, y: e.position.y, z: e.position.z, t: now });
  let value: { distance: number; kept: boolean } | null = null;
  for (const [id, k] of kept) {
    if (!alive(id) || now - k.t > WARDEN_KEPT_MS) {
      kept.delete(id);
      continue;
    }
    const distance = Math.round(Math.hypot(here.x - k.x, here.y - k.y, here.z - k.z) * 10) / 10;
    if (distance <= WARDEN_CHORE_CLEAR && (!value || distance < value.distance)) value = { distance, kept: k.t !== now };
  }
  return value;
}

const keptBook = new WeakMap<Bot, { at: number; value: { distance: number; kept: boolean } | null; wardens: Map<number, KeptWarden> }>();

/**
 * The warden that holds the chores (the knob on): one known within WARDEN_CHORE_CLEAR (12m: seen, heard with a line, its hit,
 * in reach) or heard there through the walls (any of its sounds within HEARD_KNOWN_MS at its place: its steps and sniffs are
 * loud and come through the walls; the final quiet rep 1: the warden out of sight behind the cave's walls came from 30 to 20.8 while the cook ran and
 * to 12.3 at a gather, unknown to 12m's rule, which asks a line for a sound because it starts reactions; a chore held is none),
 * or one known within the last WARDEN_KEPT_MS whose last known place lies within it while the client still has it (a player
 * who saw or heard it a moment ago knows it is there). Its distance (to its last known place when kept); or null. Read at most
 * once in 100 ms.
 */
export function wardenHoldsChores(bot: Bot, now = Date.now()): { distance: number; kept: boolean } | null {
  if (!wardenFlightKnobs.chores || !bot.entity) return null;
  let book = keptBook.get(bot);
  if (!book) keptBook.set(bot, (book = { at: 0, value: null, wardens: new Map() }));
  if (now - book.at < 100) return book.value;
  const known: Array<{ id: number; position: P3 }> = knownHostiles(bot, WARDEN_CHORE_CLEAR + WARDEN_SMELLS, "warden", now).filter((e) => neverFought(e.name));
  for (const e of nearbyEntities(bot, { kind: "hostile", maxDistance: WARDEN_CHORE_CLEAR + WARDEN_SMELLS, name: "warden" })) {
    if (!neverFought(e.name) || known.some((k) => k.id === e.id)) continue;
    const entity = bot.entities[e.id];
    const heard = entity ? soundOf(bot, entity, now) : null;
    if (heard) known.push({ id: e.id, position: heard.position });
  }
  book.value = choreHoldOf(book.wardens, known, bot.entity.position, (id) => !!bot.entities[id], now);
  book.at = now;
  return book.value;
}

/** Forgotten (the tests: a fresh bot). */
export function forgetKeptWardens(bot: Bot): void {
  keptBook.delete(bot);
}

/** The words of a hold (a chore cut, the model reads them in the reaction's end). Pure. */
export function choreHoldText(name: string, hold: { distance: number; kept: boolean }): string {
  return `a warden ${hold.distance} blocks away${hold.kept ? " (where it was last seen)" : ""}: no ${name.replace(/_/g, " ")} within ${WARDEN_CHORE_CLEAR} of it (its hearing and smell); away from it first, the chore later`;
}

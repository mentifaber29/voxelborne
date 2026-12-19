// Round 11p (z11a-s7, the line 5bbb0b2, 173.4 min, "tried to swim in lava"; docs/phases/11p.md).
//
// In the Nether in full iron with a shield and 128 cobblestone, on a crimson ridge 69 over a lava lake: off_the_rim (11d) had
// stepped off the rim before a first hoglin and killed it; a second one was at hand by then, and the defend reflex found "no
// stand within 2 where it is not" (10z's step). The shield fight held where the bot stood, and each of that hoglin's blocked
// blows (no hurt; 11d measured 0.6 to 2.2 a blow) pushed the bot north: 1.5 down a step, 0.9, then over the rim 0.1 s before
// the kill. The pushes add up: a stand clear of one blow's push (10z, 11d) is not clear of three, the fight never steps
// back, and in the drill (rimFence11p.itest) the line's off_the_rim stand on the plateau was walked off the far rim so too.
//
// A player there puts a block behind himself: a body against a block is not pushed through it. So in a shield fight with a
// hoglin (a zoglin) at a rim, in the window after its swing (its next blow two seconds off), when its blocked blow's push
// from where it stands carries the bot over a deadly edge (fightEdge.ts blowCarriesOver, blocked): carried blocks at the
// feet's level in the cells beside the bot's on the push's side (the fewest that make the push clear by that same reading,
// FENCE_MAX at most; one under a cell over a step down first), the bot in its cell's middle. A body in a cell passes no
// corner between two blocks, so a diagonal cell with blocks on both its sides toward the bot counts as closed. Only for the
// kinds whose blocked blow was measured to push (a zombie's pushes nothing, 11d) and only with a shield (the fence is
// against the blocked blow's push, which lifts 0.8 at most: a one-high block holds it; the open blow's throw lifts up to 2).
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { place, REPLACEABLE } from "./blocks";
import { sleep, type ActionContext } from "./context";
import { COMING_DY, stepOutOfThePush, walkOffTheRim } from "./edge";
import { blowCarriesOver, blowsCarryOver, inBlowWindow, PUSH_MOBS_WITHIN, pushClearPointBack, raiseShieldBy, rimFightKnobs, rimStepFast, WINDOW_LOOK } from "./fightEdge";
import { mobsAtHand } from "./flightStall";
import { noBlowToCome } from "./hoglinGap";
import { lavaBeside } from "./nav";
import { nearbyEntities } from "./observe";
import { PILLAR_BLOCKS } from "./pillar";
import { carriesShield, shieldInOffHand } from "./shield";
import { isDead } from "./threats";
import { inputPace, paceStepMs, useSlowKnobs, usingItem } from "./useSlow";

type BlockLookup = (p: Vec3) => { name: string; boundingBox: string } | null;

/** 11p: the kinds whose blocked blow still pushes (11d: a hoglin's 0.6 to 2.2; a zoglin's the same). */
export const FENCE_KINDS: ReadonlySet<string> = new Set(["hoglin", "zoglin"]);
/** 11p: at most this many blocks in one fence (a few clicks in the two seconds between a hoglin's blows). */
export const FENCE_MAX = 4;
/** 11p: the feet further than this from their cell's middle are stepped there first (the body's box out of the cells beside). */
const CENTRE_OFF = 0.12;
/** 11p: the step to the cell's middle at most this long. */
const CENTRE_MS = 600;
/** The bot's half width. */
const HALF = 0.3;
/** What a planned block reads as. */
const FENCE_BLOCK = { name: "cobblestone", boundingBox: "block" };
/** Cells no block is put into: liquids and fire (pushCarriesOver's deadly ones), and what is not replaced by a placed block. */
const NOT_INTO = new Set(["lava", "water", "bubble_column", "fire", "soul_fire"]);
/** The eyes over the feet (vanilla's 1.62). */
const EYE = 1.62;

export interface FenceMob {
  x: number;
  y: number;
  z: number;
  name?: string;
  /** Its box's width (a hoglin's 1.4), for the cells it stands in. */
  width?: number;
  /** Its entity id, for where it is now. */
  id?: number;
}

const key = (p: Vec3Like): string => `${p.x},${p.y},${p.z}`;

/** Whether a block may go into this cell: open, replaceable by a placed block (air, grass, roots), no liquid or fire. */
function fenceable(b: { name: string; boundingBox: string } | null): boolean {
  return !!b && b.boundingBox === "empty" && REPLACEABLE.has(b.name) && !NOT_INTO.has(b.name);
}

/**
 * 11p: the cell of the floor the body stands on, at the feet's level (pushCarriesOver's: the floor's level + 1): the one under
 * the feet when it holds, else the one under the body's box nearest the feet (a body on a block's edge); null with none.
 */
export function standCell(blockAt: BlockLookup, feet: Vec3Like): Vec3 | null {
  return standCells(blockAt, feet)[0] ?? null;
}

/** 11p: every cell of a floor under the body's box at the feet's level, nearest the feet first (standCell's the first). */
export function standCells(blockAt: BlockLookup, feet: Vec3Like): Vec3[] {
  const level = Math.floor(feet.y - 0.01) + 1;
  const cells: Vec3[] = [];
  for (const x of new Set([Math.floor(feet.x), Math.floor(feet.x - HALF + 1e-3), Math.floor(feet.x + HALF - 1e-3)])) {
    for (const z of new Set([Math.floor(feet.z), Math.floor(feet.z - HALF + 1e-3), Math.floor(feet.z + HALF - 1e-3)])) {
      if (blockAt(new Vec3(x, level - 1, z))?.boundingBox === "block") cells.push(new Vec3(x, level, z));
    }
  }
  cells.sort((a, b) => Math.hypot(a.x + 0.5 - feet.x, a.z + 0.5 - feet.z) - Math.hypot(b.x + 0.5 - feet.x, b.z + 0.5 - feet.z));
  return cells;
}

/** 11p: a cell beside the one the body stands in is stepped into for the fence when its middle is this near the feet. */
export const STEP_IN = 1.3;

/**
 * 11p: the fence from the cells the body stands on (standCells, nearest first), then from a cell beside the nearest of them at
 * its level (straight, its middle within STEP_IN of the feet, a floor and room for the body, no mob in it): null when the push
 * is clear from the nearest (fencePlan's null); else the first with blocks to place, the feet stepped to its middle (a body
 * straddling the rim's own cell and the one inside it, or pushed whole into the rim's own cell, where nothing beside it can be
 * clicked: the fence from the one inside); or the nearest one's why. Pure.
 * 19d4 (rimNoStandKnobs.fence): `fewest`, of those cells (under the box, then beside within STEP_IN) the one whose fence has the
 * fewest blocks, the first of them on a tie: its clicks fit the window after the swings (z11a's corner: from (2068.7, 97, 93.2)
 * the cell under the box has a fence of 4, the corner's cell beside it, 0.85 off, one of 2).
 */
export function fenceFrom(blockAt: BlockLookup, feet: Vec3Like, mobs: readonly FenceMob[], health: number, fewest = false): { own: Vec3; plan: FencePlan } | null {
  const under = standCells(blockAt, feet);
  const candidates = [...under];
  if (under[0]) {
    const room = (c: Vec3): boolean => {
      const floor = blockAt(c.offset(0, -1, 0));
      return floor?.boundingBox === "block" && floor.name !== "magma_block" && fenceable(blockAt(c)) && fenceable(blockAt(c.offset(0, 1, 0)));
    };
    const free = (c: Vec3): boolean =>
      !mobs.some((m) => {
        const half = (m.width ?? 0.6) / 2;
        return m.x + half > c.x && m.x - half < c.x + 1 && m.z + half > c.z && m.z - half < c.z + 1 && Math.abs(m.y - c.y) < 1.5;
      });
    const beside = [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)]
      .map((o) => under[0].plus(o))
      .filter((c) => !candidates.some((u) => u.equals(c)) && Math.hypot(c.x + 0.5 - feet.x, c.z + 0.5 - feet.z) <= STEP_IN && room(c) && free(c))
      .sort((a, b) => Math.hypot(a.x + 0.5 - feet.x, a.z + 0.5 - feet.z) - Math.hypot(b.x + 0.5 - feet.x, b.z + 0.5 - feet.z));
    candidates.push(...beside);
  }
  let first: { own: Vec3; plan: FencePlan } | null = null;
  let least: { own: Vec3; plan: { cells: Vec3[] } } | null = null;
  for (const own of candidates) {
    const plan = fencePlan(blockAt, own, feet.y, mobs, health, feet);
    if (!plan) return least ?? first;
    if ("cells" in plan) {
      if (!fewest) return { own, plan };
      if (!least || plan.cells.length < least.plan.cells.length) least = { own, plan };
    } else first ??= { own, plan };
  }
  return least ?? first;
}

/**
 * 11p: `blockAt` with `cells` holding blocks and, at `own`'s level, a diagonal neighbour of `own` closed when both cells
 * beside it toward `own` hold a block (a body in `own` passes no corner between two blocks). Pure.
 */
export function fencedLookup(blockAt: BlockLookup, own: Vec3Like, cells: readonly Vec3Like[]): BlockLookup {
  const planned = new Set(cells.map(key));
  const solid = (x: number, y: number, z: number): boolean => planned.has(key({ x, y, z })) || blockAt(new Vec3(x, y, z))?.boundingBox === "block";
  return (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    if (planned.has(key({ x, y, z }))) return FENCE_BLOCK;
    if (y === own.y && Math.abs(x - own.x) === 1 && Math.abs(z - own.z) === 1 && solid(x, y, own.z) && solid(own.x, y, z)) return FENCE_BLOCK;
    return blockAt(p);
  };
}

/** Whether the blocked blow of any of `mobs` carries a body at `feet` over a deadly edge (fightEdge.ts blowCarriesOver, blocked). */
function blockedPushOver(blockAt: BlockLookup, feet: Vec3Like, mobs: readonly FenceMob[], health: number): boolean {
  return mobs.some((m) => Math.abs(m.y - feet.y) <= COMING_DY && blowCarriesOver(blockAt, feet, m, health, true));
}

interface Unit {
  /** The cell beside the bot's at the feet's level. */
  cell: Vec3;
  /** The blocks to place, in order: a support under it first over a step down. */
  cells: Vec3[];
  /** No floor under it: placed only against a block beside it at its level. */
  side: boolean;
}

export type FencePlan = { cells: Vec3[] } | { why: string };

/**
 * 11p: the fence for a body standing in `own` (the cell at the feet's level, its feet at `own`'s middle, `feetY` high)
 * against the blocked blows of `mobs`: null when none of them carries it over a deadly edge from there nor from `now` (where
 * the feet are before the step to the middle; fencedLookup's corners counted); else the fewest blocks (FENCE_MAX at most) in the cells beside `own` at its level, in the order they
 * go in, after which none does; or why there is none. A cell takes a block when it is open (fenceable), no mob stands in
 * it, and a face to click faces the eyes (over `own`'s middle): the floor's top under it, over a step down of one the
 * floor's top under a block put under it first, else (over a drop) a block beside it at its level, of the world or put in
 * before it. Pure.
 */
export function fencePlan(blockAt: BlockLookup, own: Vec3, feetY: number, mobs: readonly FenceMob[], health: number, now?: Vec3Like): FencePlan | null {
  const feet = { x: own.x + 0.5, y: feetY, z: own.z + 0.5 };
  const open = fencedLookup(blockAt, own, []);
  if (!blockedPushOver(open, feet, mobs, health) && !(now && blockedPushOver(open, now, mobs, health))) return null;
  const eye = new Vec3(feet.x, feetY + EYE, feet.z);
  const mobIn = (c: Vec3): boolean =>
    mobs.some((m) => {
      const half = (m.width ?? 0.6) / 2;
      return m.x + half > c.x && m.x - half < c.x + 1 && m.z + half > c.z && m.z - half < c.z + 1 && m.y < c.y + 1 && m.y + 1.4 > c.y;
    });
  const units: Unit[] = [];
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      if (dx === 0 && dz === 0) continue;
      const cell = own.offset(dx, 0, dz);
      if (!fenceable(blockAt(cell)) || mobIn(cell)) continue;
      const below = cell.offset(0, -1, 0);
      if (blockAt(below)?.boundingBox === "block") units.push({ cell, cells: [cell], side: false });
      else if (fenceable(blockAt(below)) && !mobIn(below) && blockAt(below.offset(0, -1, 0))?.boundingBox === "block") units.push({ cell, cells: [below, cell], side: false });
      else units.push({ cell, cells: [cell], side: true });
    }
  }
  // A block beside `cell` at its level (not `own`: the body's) whose face toward it faces the eyes.
  const sideFace = (cell: Vec3, put: ReadonlySet<string>): boolean =>
    [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)].some((o) => {
      const s = cell.minus(o);
      if (s.equals(own)) return false;
      if (!put.has(key(s)) && blockAt(s)?.boundingBox !== "block") return false;
      const centre = s.offset(0.5 + o.x * 0.5, 0.5, 0.5 + o.z * 0.5);
      return (eye.x - centre.x) * o.x + (eye.z - centre.z) * o.z > 1e-6;
    });
  let best: { cells: Vec3[]; count: number; sides: number } | null = null;
  for (let mask = 1; mask < 1 << units.length; mask++) {
    const chosen = units.filter((_, i) => mask & (1 << i));
    const count = chosen.reduce((n, u) => n + u.cells.length, 0);
    if (count > FENCE_MAX) continue;
    const sides = chosen.filter((u) => u.side).length;
    if (best && (count > best.count || (count === best.count && sides >= best.sides))) continue;
    // The order: those over a floor first, then those over a drop as a block beside each is in.
    const order: Vec3[] = [];
    const put = new Set<string>();
    for (const u of chosen.filter((x) => !x.side)) for (const c of u.cells) {
      order.push(c);
      put.add(key(c));
    }
    let left = chosen.filter((u) => u.side);
    while (left.length > 0) {
      const next = left.find((u) => sideFace(u.cell, put));
      if (!next) break;
      order.push(next.cell);
      put.add(key(next.cell));
      left = left.filter((u) => u !== next);
    }
    if (left.length > 0) continue;
    if (blockedPushOver(fencedLookup(blockAt, own, order), feet, mobs, health)) continue;
    best = { cells: order, count, sides };
  }
  if (!best) return { why: `no ${FENCE_MAX} blocks beside it stop the push` };
  return { cells: best.cells };
}

/**
 * 13s: on (the fix) or off (the line), for the drill's A/B: `pairNoFence` the fence's rule for a second hoglin at hand
 * (twoAtHand); `defendInAgain` the defend reflex's step back into the cell before its shield fight (reflexes.ts).
 */
export const fenceKnobs = { pairNoFence: true, defendInAgain: true, pairWindow: true };

/** 13s: a second hoglin's swing this recent puts it on its cooldown (its blows some 2 s apart): the window is safe from it too. */
export const PAIR_SWING_MS = 700;

/**
 * 13s (the drill's fix death on 0a8929e/49f2bbd: two hoglins at the cliff's edge, the fight's strike in the window after the
 * first's swing, the second's blow 0.15 s later open, the bot thrown 37.8 into the lava): the shield fight's `pairWait` (shield.ts
 * MeleeShieldOptions): at a deadly edge (holdForTheBlow) with another hoglin (zoglin) at hand (PUSH_MOBS_WITHIN) that has not
 * swung within PAIR_SWING_MS, the sword waits in the window too, the shield up for its blow; both swung, it strikes.
 */
export function pairWaitFor(bot: Bot): (mob: Entity, swings: ReadonlyMap<number, number>) => boolean {
  return (mob, swings) => {
    // 14q: the pair's wait stays the hoglins' (its mob one of FENCE_KINDS, as before witherRimKnobs.hold).
    if (!fenceKnobs.pairWindow || !bot.entity || !FENCE_KINDS.has(mob.name ?? "") || !holdForTheBlow(bot, mob)) return false;
    const now = Date.now();
    const me = bot.entity.position;
    return Object.values(bot.entities).some((e) => e.id !== mob.id && e !== bot.entity && FENCE_KINDS.has(e.name ?? "") && !!e.position && !isDead(bot, e) && e.position.distanceTo(me) <= PUSH_MOBS_WITHIN && now - (swings.get(e.id) ?? 0) > PAIR_SWING_MS);
  };
}

/**
 * 13s: a second hoglin this near counts against a fence: at hand or coming, it is at the bot within the second or more the
 * fence's clicks hold the shield down (a hoglin's 4 to 8 a second at a run).
 */
export const PAIR_WITHIN = 8;

/**
 * 13s: whether two or more of `mobs` (FENCE_KINDS) are within `within` (PAIR_WITHIN) of `feet`: a second blow can come while the
 * fence's clicks hold the shield down. Pure.
 */
export function twoAtHand(feet: Vec3Like, mobs: readonly { x: number; y: number; z: number }[], within = PAIR_WITHIN): boolean {
  return mobs.filter((m) => Math.hypot(m.x - feet.x, m.y - feet.y, m.z - feet.z) <= within).length >= 2;
}

// ---- 19d4: no stand off the rim within reach: the fence first, in the window after the swings; else the way back -------------
// The owner (2026-12-04, on 19d3's first question; docs/phases/19d4.md): where no stand off such a rim is within
// reach (z11a's corner over the lava lake, z11r-s2's rim, any ledge one cell wide) the bot does not stand and block in its cell,
// which is itself inside the hoglin's blocked push: first blocks at the edge behind it as a fence (11p's), else back along its
// own track (off_the_rim's trail). The fence early enough to be built: when the first hoglin is coming and no stand exists,
// before two are at hand, in the window after the swings (19d3's). Before, in rimFence11p's corner and pair (19d3's drills),
// the first blow came during off_the_rim's step and brace, before the shield fight's rim guard listened, and the guard's next
// chance came a blow later, when 13s's rule refused it for a second hoglin within PAIR_WITHIN, coming or at hand.

/**
 * 19d4 (docs/phases/19d4.md): `fence` on (the fix): off_the_rim's fence (its shield fight's rim guard, and once before that fight
 * when a hoglin's blow came during the brace or the step before it) only in the window after the swings of the hoglins at hand
 * (fenceWindowNow), a second one counted once it is at hand (PUSH_MOBS_WITHIN) instead of 13s's PAIR_WITHIN; 13d's step back
 * into the cell before the brace stopped at that blow (offTheRim's `stop`) so the fence begins in it, once the blow's push has
 * landed (landFromTheBlow); of the cells within reach the one whose fence has the fewest blocks (fenceFrom's `fewest`: z11a's
 * corner cell, 2); each click only when it ends before the shield must be up again (clickFits, fightEdge.ts raiseShieldBy),
 * the rest after the next blow; its step into the cell at the full pace where rimStepFast holds (19d3's step, its shield down
 * for the clicks anyway). `back` on: where no fence can be set and no stand is within reach, back along the trail in that
 * window (wayBackInWindow) before 13d's step back into the cell. Both off: 19d3's line.
 * 19d5 (docs/phases/19d5.md, the owner's word on 19d4's first and fifth questions): `keep` on: the defend reflex begins in a cell
 * the rim guard fenced whose fence stands without its step out of it (fencedCellKept; reflexes.ts defendFight: no
 * stepBackFromEdge then). `defend` on, with `fence`: the defend reflex's own rim guard gets the fence of the window after the
 * swings too (its `early`: the window, the click deadline, the fewest blocks; no way back: no trail), not 13s's rule and the
 * nearest cell's fence with no click deadline. Both off: 19d4's line.
 * 19d6 (docs/phases/19d6.md, the owner's word on 19d4's second question): `before` on: where no stand is within reach and the
 * hoglins coming were seen FIRST_FENCE_FROM or more off, off_the_rim's fence before their first blow (rimCharge.ts offTheRim, the
 * fence's `before`: the fewest blocks, each click only while it and the shield's raise end before the nearest can strike,
 * firstBlowWindow). Off: 19d5's line (the fence in the window after the first blow).
 */
export const rimNoStandKnobs = { fence: true, back: true, keep: true, defend: true, before: true };

/** 19d4: a fence's click takes about this long (blocks.ts place's own waits for the block and the inventory; 11p: 0.3 s). */
export const FENCE_CLICK_MS = 350;
/** 19d4: the way back is walked only with this long left before the shield must be up again (its plan on foot takes 0.4 s). */
export const BACK_WINDOW_MIN_MS = 700;
/** 19d4: the way back walked this long at most (11d's RIM_BACK_MS). */
const BACK_MS = 3000;

/**
 * 19d4: how long the way back may be walked from `now` with the shield down: until `raiseBy` (the shield up again before the next
 * blow), BACK_MS at most; null with less than BACK_WINDOW_MIN_MS left (its plan on foot alone takes up to 0.4 s). Pure.
 */
export function backWalkMs(now: number, raiseBy: number, most = BACK_MS): number | null {
  const ms = Math.min(most, raiseBy - now);
  return ms >= BACK_WINDOW_MIN_MS ? ms : null;
}

/** 19d4: whether a click begun at `now` ends before `raiseBy` (the shield up again before the next blow). Pure. */
export function clickFits(now: number, raiseBy: number, clickMs = FENCE_CLICK_MS): boolean {
  return now + clickMs <= raiseBy;
}

/**
 * 19d4: the window for the fence's clicks (or the way back's walk) from the last swings `swung` of the hoglins (zoglins) at hand
 * (0: not seen to swing): open when there is one and each swung within FAST_WINDOW_MS (fightEdge.ts inBlowWindow, 19d3's, its
 * knob aside); `raiseBy` when the shield must be up again (raiseShieldBy: the earliest swing's next blow less the raise's quarter
 * second); `since` the earliest of those swings. A hoglin further off is not counted until it is at hand. Pure.
 */
export function fenceWindow(swung: readonly number[], now: number): { open: boolean; raiseBy: number; since: number } {
  const open = swung.length > 0 && inBlowWindow(swung, now, true);
  return { open, raiseBy: raiseShieldBy(swung), since: swung.length > 0 ? Math.min(...swung) : 0 };
}

/**
 * 19d4: whether a click may begin at `now` in a fence begun in the window from `since` (fenceWindow): it ends before `raiseBy`,
 * and every hoglin at hand now (`swungNow`, their last swings) swung within that window or after (a hoglin come to hand during
 * the fence that has not swung: its blow may come in the click). Pure.
 */
export function clickInWindow(now: number, window: { raiseBy: number; since: number }, swungNow: readonly number[], clickMs = FENCE_CLICK_MS): boolean {
  return clickFits(now, window.raiseBy, clickMs) && swungNow.every((t) => t > 0 && t >= window.since);
}

/** 19d4: fenceWindow over the hoglins (zoglins) at hand now (PUSH_MOBS_WITHIN, alive), as watchSwings saw them. */
export function fenceWindowNow(bot: Bot): { open: boolean; raiseBy: number; since: number } {
  return fenceWindow(swingsAbout(bot, [], PUSH_MOBS_WITHIN) ?? [], Date.now());
}

/** 11p: the mobs of FENCE_KINDS at hand (PUSH_MOBS_WITHIN) and those of `coming` (ids), alive. */
function fenceMobs(bot: Bot, coming: readonly number[]): FenceMob[] {
  const ids = new Set<number>(mobsAtHand(bot, PUSH_MOBS_WITHIN).map((e) => e.id));
  for (const id of coming) ids.add(id);
  const out: FenceMob[] = [];
  for (const id of ids) {
    const e = bot.entities[id];
    if (!e?.position || isDead(bot, e) || !FENCE_KINDS.has(e.name ?? "")) continue;
    out.push({ x: e.position.x, y: e.position.y, z: e.position.z, name: e.name, width: e.width, id });
  }
  return out;
}

/**
 * 11p: the fence (fencePlan) where the bot stands against the hoglins (zoglins) at hand and `coming`, when their blocked
 * blow's push carries it over a deadly edge and it carries a shield and blocks (PILLAR_BLOCKS): in its cell's middle first
 * (by the keys, facing the nearest of them, CENTRE_MS at most), then each block from where it stands (no walk, no leaning
 * out over the edge), `weapon` back in the hand after. "" when there was nothing to do; else what it did, or why not.
 */
export async function fenceThePush(ctx: ActionContext, options: FenceOptions = {}): Promise<string> {
  const words = await fence(ctx, options);
  // For the trace (eval/runner.ts): each fence and each one that could not be.
  if (words) {
    try {
      (ctx.bot as unknown as { emit(event: string, what: string): void }).emit("rim_fence", `at ${ctx.bot.entity.position.x.toFixed(2)},${ctx.bot.entity.position.y.toFixed(2)},${ctx.bot.entity.position.z.toFixed(2)}: ${words}`);
    } catch {
      // the trace's trouble only
    }
  }
  return words;
}

/**
 * 11p: what the fence and the rim guard take. 19d4: `early`, off_the_rim's (rimNoStandKnobs); `trail`, its way back.
 * 19d6: `before`, off_the_rim's fence before the first blow (rimNoStandKnobs.before, firstBlowWindow).
 */
export interface FenceOptions {
  coming?: readonly number[];
  weapon?: string | null;
  early?: boolean;
  trail?: readonly Vec3Like[];
  before?: boolean;
}

/** 19d4: the push of a blow comes this long after its swing (the drills' velocity packets: 0.05 s), with a margin. */
export const PUSH_AFTER_SWING_MS = 150;
/** 19d4: how long the fence waits for the feet to land from that push (a blocked one lifts 0.3: some 0.45 s in the air). */
export const LAND_MS = 700;
/**
 * 19d4: the push has spent itself under this speed across (blocks a tick; the step at the shield's fifth of the pace goes at some
 * 0.02 to 0.04): landed on the rim's very edge still sliding, the feet are not yet where they stay.
 */
export const SETTLED_SPEED = 0.06;

/** 19d4: on the ground and no longer carried across by a push (SETTLED_SPEED). */
export function settledNow(bot: Bot): boolean {
  const e = bot.entity as (Entity & { velocity?: Vec3Like }) | undefined;
  if (!e?.onGround) return false;
  const v = e.velocity;
  return !v || Math.hypot(v.x, v.z) < SETTLED_SPEED;
}

/**
 * 19d4 (docs/phases/19d4.md, rimNoStandKnobs.fence): the early fence begun right after a swing (offTheRim's step stopped at the
 * blow) waits for its push to come (PUSH_AFTER_SWING_MS after the latest swing at hand) and the feet to land (LAND_MS at most),
 * so its plan and its step into the cell are read from where the push left the feet. Before it, rimFence11p's corner on the
 * first fix: the fence begun 0.02 s after the swing, the feet lifted 0.23 a moment later in the cell's corner, both blocks'
 * cells under the box, the server refused the first. Nothing to wait for when the window is shut or the swing is older.
 */
async function landFromTheBlow(ctx: ActionContext): Promise<void> {
  const { bot } = ctx;
  if (!fenceWindowNow(bot).open) return;
  const latest = Math.max(0, ...(swingsAbout(bot, [], PUSH_MOBS_WITHIN) ?? []));
  const pushBy = latest + PUSH_AFTER_SWING_MS;
  if (Date.now() < pushBy) await sleep(ctx, pushBy - Date.now());
  const until = Date.now() + LAND_MS;
  while (bot.entity && !settledNow(bot) && Date.now() < until && !ctx.signal.aborted && bot.health > 0) await sleep(ctx, 25);
}

/**
 * 19d4 (docs/phases/19d4.md): offTheRim's stop of 13d's step before the brace: the window after the swings of the hoglins at hand
 * open, the latest swing's push come (PUSH_AFTER_SWING_MS) and the feet on the ground again, no longer carried across by it
 * (settledNow). Until then the step's keys stay toward the middle through the push (rimFence11p's pair on the step stopped at
 * the swing itself: its first blocked push, 0.36 across, carried the bot over with the keys let go; stopped on the ground at the
 * rim's very edge, 1.68 off its place, still sliding: over).
 */
export function blowLandedNow(bot: Bot): boolean {
  if (!settledNow(bot)) return false;
  const swung = swingsAbout(bot, [], PUSH_MOBS_WITHIN) ?? [];
  if (!fenceWindow(swung, Date.now()).open) return false;
  return Date.now() >= Math.max(0, ...swung) + PUSH_AFTER_SWING_MS;
}

/** 19d4: one fence's clicks, for the drills (a `fence_clicks` event, as `rim_centre`); no model reads it. */
export interface FenceClicks {
  early: boolean;
  /** The time from the earliest swing of the hoglins at hand to the fence's start (early only). */
  sinceSwing: number | null;
  planned: number;
  placed: number;
  /** Why the clicks stopped short: the window's end, a hoglin come to hand, a refusal of the block; null when all went in. */
  cut: string | null;
  /** From the shield down for it to the fence's end. */
  ms: number;
  /** The time left before the shield must be up again at the fence's end (early only). */
  left: number | null;
  /** Its step into the cell went at the full pace. */
  fast: boolean;
  /** 19d6: the fence before the first blow (off_the_rim's, rimNoStandKnobs.before). */
  before?: boolean;
  /** 19d6: the time from its start to the nearest hoglin's first blow as read then (firstBlowWindow; before only). */
  toBlow?: number | null;
  /** 19d6: its step into the cell's middle, ms. */
  stepMs?: number;
}

function fenceClicksLine(bot: Bot, what: FenceClicks): void {
  try {
    (bot as unknown as { emit(event: string, what: FenceClicks): void }).emit("fence_clicks", what);
  } catch {
    // the drill's trouble only
  }
}

// ---- 19d5: the defend reflex keeps a fenced cell ---------------------------------------------------------------------------
// The owner (2026-12-05, on 19d4's first question; docs/phases/19d5.md): the defend reflex keeps a cell that
// off_the_rim fenced: no step out of it at its start while the fence stands. In 19d4's pair drill a fence of off_the_rim's held
// through its whole fight (14 and 18 s, two hoglins striking in turn, its sword never struck); the defend reflex that took over
// stepped the bot out of the fenced cell at its start (edge.ts stepBackFromEdge: 10z's step out of the open blow's push, which
// a one-high fence does not stop along all of its throw's ways) onto the stand one up at (2069 to 2070, 98, 93 to 94), where the
// next blocked push carried it over: 2 of the fix's 9 deaths there.

/** 19d5: a cell the rim guard fenced (`own`, at the feet's level): its latest fence's planned blocks and every block its fences put in. */
export interface FencedCell {
  own: Vec3Like;
  plan: Vec3Like[];
  placed: Vec3Like[];
}

/** 19d5: the cells a bot's rim guard fenced, by own's key, the oldest first (noteFenced). */
const fencedOf = new WeakMap<Bot, Map<string, FencedCell>>();
/** 19d5: at most this many fenced cells are remembered a bot (the oldest forgotten first). */
const FENCED_KEPT = 16;

const plain = (c: Vec3Like): Vec3Like => ({ x: c.x, y: c.y, z: c.z });

/** 19d5: notes a fence of the rim guard's: its cell, its plan, the blocks it put in (a cut one's rest goes in with the next). */
export function noteFenced(bot: Bot, own: Vec3, plan: readonly Vec3[], placed: readonly Vec3[]): void {
  let cells = fencedOf.get(bot);
  if (!cells) {
    cells = new Map();
    fencedOf.set(bot, cells);
  }
  const k = key(own);
  const before = cells.get(k);
  cells.delete(k);
  const all = new Map<string, Vec3Like>();
  for (const c of [...(before?.placed ?? []), ...placed]) all.set(key(c), plain(c));
  cells.set(k, { own: plain(own), plan: plan.map(plain), placed: [...all.values()] });
  while (cells.size > FENCED_KEPT) cells.delete(cells.keys().next().value as string);
}

/** 19d5: the cells `bot`'s rim guard fenced (noteFenced), the oldest first. */
export function fencedCellsOf(bot: Bot): FencedCell[] {
  return [...(fencedOf.get(bot)?.values() ?? [])];
}

/**
 * 19d5: of `fenced`, the one the body at `feet` stands in whose fence stands, or null. It stands in it: `own` is the floor's cell
 * nearest the feet at their level (standCell). Its fence stands: a block of it went in, and every block its fences put in and
 * every cell of its latest plan is a block now (a fence cut short stands once its rest is in; one dug back or never complete
 * does not). Pure.
 */
export function fencedCellHeld(blockAt: BlockLookup, feet: Vec3Like, fenced: readonly FencedCell[]): FencedCell | null {
  const cell = standCell(blockAt, feet);
  if (!cell) return null;
  const solid = (c: Vec3Like): boolean => blockAt(new Vec3(c.x, c.y, c.z))?.boundingBox === "block";
  return fenced.find((f) => f.own.x === cell.x && f.own.y === cell.y && f.own.z === cell.z && f.placed.length > 0 && f.placed.every(solid) && f.plan.every(solid)) ?? null;
}

/**
 * 19d5 (docs/phases/19d5.md, rimNoStandKnobs.keep): the defend reflex begins against a hoglin (a zoglin) with a shield carried, on
 * the ground in a cell the rim guard fenced whose fence stands (fencedCellHeld): its words, for no step out of it at its start
 * (reflexes.ts defendFight: no stepBackFromEdge); "" otherwise (the line's step).
 */
export function fencedCellKept(bot: Bot, target: { name?: string }): string {
  if (!rimNoStandKnobs.keep || !bot.entity?.onGround || !FENCE_KINDS.has(target.name ?? "") || !carriesShield(bot)) return "";
  const held = fencedCellHeld((p) => bot.blockAt(p), bot.entity.position, fencedCellsOf(bot));
  if (!held) return "";
  const words = `in the cell it fenced at (${held.own.x}, ${held.own.y}, ${held.own.z}), its fence standing: no step out of it`;
  try {
    (bot as unknown as { emit(event: string, what: string): void }).emit("rim_fence", `kept: ${words}`);
  } catch {
    // the trace's trouble only
  }
  return words;
}

// ---- 19d6: the fence before the first blow ---------------------------------------------------------------------------------
// The owner (2026-12-05, on 19d4's second question; docs/phases/19d6.md): where no stand is within reach and the
// coming hoglin is seen 7.3 or more off, the fence before its first blow instead of after it. At z11a's corner (rimFence11p's
// corner and pair, the hoglin seen 4.2 to 5.2 off) its first blow came 0.35 to 0.65 s into off_the_rim, before any fence could
// be: open during the step to a stand one up, or blocked with a push of 0.36 to 0.40 across that carried the bot over from the
// corner's cell itself (19d4's open point 1); with 19d5 every corner and pair death read closely was off_the_rim's own, that first
// blow or 19d4's early fence cut short. A hoglin closes some 4 blocks a second and strikes from about 2.5; the step into the
// cell, two clicks and the shield's raise take some 1.2 s: from 7.3 or more off they end before it. (11p's fence at once, with the
// hoglin 4.2 to 4.9 off, met its first blow open during the clicks: 11p.md, section 4.)
// Measured (rimFence11p's far and farpair, the hoglin summoned 8.5 off, 12 reps an arm and case): off_the_rim read it coming 6.9
// to 8.0 off (its look of RIM_CHARGE_LOOK 8 every 250 ms, the hoglin some 1.1 a look; 7.3 or more in half), its first blow came
// 0.95 to 1.26 s on, the hoglin closing 4.0 to 4.8 a second; the step into the corner's cell took 0.37 to 0.54 s with the shield
// down. So before the blow the first click goes in (9 of 11: the cell west of the corner's, the one the line's pushes carried the
// bot into), the second is cut "its first blow near" and goes in after it (19d4's window). Each click reads the hoglins again
// (firstBlowWindowNow): no blow came during one, every first blow met the shield up. Dead with the gate open: 0 of 11 against
// the line's 3 of 13.

/** 19d6: the hoglins coming seen this far off or more (and none other about nearer): the fence before their first blow (the owner's 7.3). */
export const FIRST_FENCE_FROM = 7.3;
/** 19d6: a hoglin coming closes this many blocks a second (19d4's some 4; the drills' 3.4 to 4.4 into its first swing; 19d6's far cases 4.0 to 4.8). */
export const HOGLIN_CLOSE_SPEED = 4;
/** 19d6: a hoglin coming strikes from this far (19d4's reckoning of the 7.3; the drills' first swings 1.8 to 2.5 off). */
export const FIRST_STRIKE_FROM = 2.5;
/** 19d6: a raised shield blocks after 5 ticks: it goes up this long before the blow. */
export const SHIELD_RAISE_MS = 250;
/** 19d6: the hoglins (zoglins) read for the first blow this far (from beyond it none strikes within a fence of FENCE_MAX clicks). */
const FIRST_LOOK = 10;

/**
 * 19d6 (docs/phases/19d6.md): whether off_the_rim's fence goes before the first blow: the nearest coming one seen (`seen`, the
 * reflex's reading) FIRST_FENCE_FROM or more off, and every other hoglin (zoglin) about (`others`) so too. Pure.
 */
export function firstFenceSeen(seen: number | undefined, others: readonly number[]): boolean {
  return seen !== undefined && seen >= FIRST_FENCE_FROM && others.every((d) => d >= FIRST_FENCE_FROM);
}

/** 19d6: the distances of the hoglins (zoglins) alive within WINDOW_LOOK other than `ids` (offTheRim's start: firstFenceSeen's `others`). */
export function otherHoglinsOff(bot: Bot, ids: readonly number[]): number[] {
  const me = bot.entity?.position;
  if (!me) return [];
  return Object.values(bot.entities)
    .filter((e) => e !== bot.entity && !ids.includes(e.id) && FENCE_KINDS.has(e.name ?? "") && !!e.position && !isDead(bot, e) && e.position.distanceTo(me) <= WINDOW_LOOK)
    .map((e) => e.position.distanceTo(me));
}

/**
 * 19d6 (docs/phases/19d6.md): the window of the fence's clicks before the first blow, from the distances `dists` of the hoglins
 * (zoglins) coming and about: `toBlow`, the time to the nearest one's first blow (from FIRST_STRIKE_FROM, closing at
 * HOGLIN_CLOSE_SPEED); `raiseBy`, when the shield must be up for it (SHIELD_RAISE_MS before); open while a click ends by then
 * (clickFits) and none of them has struck yet (`struck`). Pure.
 */
export function firstBlowWindow(dists: readonly number[], struck: boolean, now: number): { open: boolean; raiseBy: number; toBlow: number } {
  const near = dists.length > 0 ? Math.min(...dists) : Number.POSITIVE_INFINITY;
  const toBlow = (Math.max(0, near - FIRST_STRIKE_FROM) / HOGLIN_CLOSE_SPEED) * 1000;
  const raiseBy = now + toBlow - SHIELD_RAISE_MS;
  return { open: !struck && clickFits(now, raiseBy), raiseBy, toBlow };
}

/** 19d6: firstBlowWindow over the hoglins (zoglins) within FIRST_LOOK and the `coming` ones, alive; struck, one of them swung at or after `since` (watchSwings). */
export function firstBlowWindowNow(bot: Bot, coming: readonly number[], since: number): { open: boolean; raiseBy: number; toBlow: number } {
  watchSwings(bot);
  const me = bot.entity?.position;
  if (!me) return { open: false, raiseBy: 0, toBlow: 0 };
  const about = Object.values(bot.entities).filter((e) => e !== bot.entity && !!e.position && !isDead(bot, e) && ((FENCE_KINDS.has(e.name ?? "") && e.position.distanceTo(me) <= FIRST_LOOK) || coming.includes(e.id)));
  const struck = about.some((e) => swungAt(bot, e.id) >= since);
  return firstBlowWindow(about.map((e) => e.position.distanceTo(me)), struck, Date.now());
}

async function fence(ctx: ActionContext, options: FenceOptions): Promise<string> {
  const { bot } = ctx;
  // 19d6 (rimNoStandKnobs.before): off_the_rim's fence before the first blow, the fewest blocks and a deadline for each click as
  // 19d4's early one, the deadline the nearest hoglin's first blow (firstBlowWindow), not the window after its swing.
  const before = options.before === true && rimNoStandKnobs.before;
  const early = before || (options.early === true && rimNoStandKnobs.fence);
  // 19d4: in the window right after the swing, its push lands first (the plan read from where it leaves the feet).
  if (early && !before) await landFromTheBlow(ctx);
  if (!bot.entity?.onGround || !carriesShield(bot)) return "";
  const mobs = fenceMobs(bot, options.coming ?? []);
  if (mobs.length === 0) return "";
  const lookup = (p: Vec3): ReturnType<BlockLookup> => bot.blockAt(p);
  const from = fenceFrom(lookup, bot.entity.position, mobs, bot.health, early);
  if (!from) return "";
  const { own, plan } = from;
  const what = `${mobs[0].name}'s blocked blow pushes it over a deadly edge`;
  if ("why" in plan) return `${what}: no fence (${plan.why})`;
  // 13s (z13g-s7, 81.6 min: two hoglins at a cliff's edge 39 over the lava sea): with a second one at hand, no fence. Its
  // clicks take the shield down for a second or more (11p: the shield down for them), time a second hoglin's blow comes in:
  // three open blows came there and threw the bot onto its own fence, then onto the next, a column two high and one wide at
  // the edge, whose end the blocked blows pushed it off. A player with two at hand keeps the shield up. The words a "no fence",
  // so the guard goes on as with any (10z's step, 13d's step back in, the shield kept: shield.ts rimGuardOnlyRead).
  // The second counted within PAIR_WITHIN, at hand or coming (rimFence11p's pair on the first fix: the fence begun with the
  // second 4.5 to 6 off, its open blow from 2.5 to 3 during the clicks, three of six reps over the edge).
  const near = nearbyEntities(bot, { kind: "hostile", maxDistance: PAIR_WITHIN }).filter((e) => FENCE_KINDS.has(e.name ?? "") && !mobs.some((m) => m.id === e.id) && !isDead(bot, bot.entities[e.id] ?? (e as never)));
  // 19d4 (rimNoStandKnobs.fence, off_the_rim's): in the window after the swings of the hoglins at hand instead, a second one
  // counted once at hand: the fence before two are at hand (rimFence11p's pair: the second within 8 from its summons on, about
  // when the first one's first blow comes; the line's guard came to a fence after that and refused it so, or not at all before
  // the fall).
  const window = early && !before ? fenceWindowNow(bot) : null;
  if (window && !window.open) return `${what}: no fence (a blow near: no time for its clicks with the shield down)`;
  // 19d6: before the first blow, only while a click and the shield's raise end before the nearest one can strike.
  const opened = Date.now();
  const first = before ? firstBlowWindowNow(bot, options.coming ?? [], opened) : null;
  if (first && !first.open) return `${what}: no fence (its first blow near: no time for its clicks with the shield down)`;
  if (!early && fenceKnobs.pairNoFence && twoAtHand(bot.entity.position, [...mobs, ...near.map((e) => e.position)])) return `${what}: no fence (two at hand: no time for its clicks with the shield down)`;
  const block = PILLAR_BLOCKS.find((name) => bot.inventory.items().some((i) => i.name === name));
  if (!block) return `${what}: no blocks for a fence`;
  const nearest = (): Vec3 | null => {
    const p = bot.entity.position;
    const live = mobs.map((m) => (m.id !== undefined ? bot.entities[m.id]?.position : undefined) ?? new Vec3(m.x, m.y, m.z));
    return live.sort((a, b) => a.distanceTo(p) - b.distanceTo(p))[0] ?? null;
  };
  // The shield down for the clicks (the server keeps an off-hand use under way through the swap to the block).
  const began = Date.now();
  bot.deactivateItem();
  // 19d4: in the window its step into the cell at the full pace where even the blocked blow carries the bot over (19d3's
  // rimStepFast; the shield is down for the clicks right after it anyway).
  const live = (): Array<{ x: number; y: number; z: number; name?: string }> =>
    mobs.flatMap((m) => {
      const e = m.id !== undefined ? bot.entities[m.id] : undefined;
      if (e && isDead(bot, e)) return [];
      const p = e?.position ?? new Vec3(m.x, m.y, m.z);
      return [{ x: p.x, y: p.y, z: p.z, name: m.name }];
    });
  const stepFrom = Date.now();
  const step = await centre(ctx, own, nearest, { x: 0, z: 0 }, false, window || first ? (p: Vec3Like): boolean => rimStepFast(lookup, p, live(), bot.health, true) : undefined);
  const stepMs = Date.now() - stepFrom;
  const placed: Vec3[] = [];
  let failed = "";
  let cut: string | null = null;
  for (const cell of plan.cells) {
    if (bot.blockAt(cell)?.boundingBox === "block") continue;
    // 19d6: before the first blow, each click only while it and the shield's raise end before the nearest can strike, none struck.
    if (first && !firstBlowWindowNow(bot, options.coming ?? [], opened).open) {
      cut = "its first blow near";
      break;
    }
    // 19d4: each click only while it ends before the shield must be up again, no hoglin come to hand that has not swung.
    if (window && !clickInWindow(Date.now(), window, swingsAbout(bot, [], PUSH_MOBS_WITHIN) ?? [])) {
      cut = clickFits(Date.now(), window.raiseBy) ? "a hoglin come to hand" : "the next blow near";
      break;
    }
    try {
      await place(ctx, block, cell, { stayPut: true, quickRefusal: true, noLean: true });
      placed.push(cell);
    } catch (error) {
      if (ctx.signal.aborted) throw error;
      failed = `; (${cell.x}, ${cell.y}, ${cell.z}) not placed: ${(error instanceof Error ? error.message : String(error)).slice(0, 100)}`;
      cut = "refused";
      break;
    }
  }
  if (options.weapon) {
    const item = bot.inventory.items().find((i) => i.name === options.weapon);
    if (item && bot.heldItem?.name !== options.weapon) await bot.equip(item, "hand").catch(() => undefined);
  }
  const mob = nearest();
  if (mob) await bot.lookAt(mob.offset(0, 1.1, 0), true);
  const left = window ? window.raiseBy - Date.now() : first ? Math.round(firstBlowWindowNow(bot, options.coming ?? [], opened).raiseBy - Date.now()) : null;
  fenceClicksLine(bot, { early, sinceSwing: window ? began - window.since : null, planned: plan.cells.length, placed: placed.length, cut, ms: Date.now() - began, left, fast: step.fast, before: !!first, toBlow: first ? Math.round(first.toBlow) : null, stepMs });
  // 19d5: the fenced cell noted, for the defend reflex's start (fencedCellKept).
  noteFenced(bot, own, plan.cells, placed);
  const cells = placed.map((c) => `(${c.x}, ${c.y}, ${c.z})`).join(", ");
  // 19d4: a fence cut short by the window: the rest after the next blow (the guard after the next swing).
  const short = cut && cut !== "refused" ? ` (${cut}: the rest after it)` : "";
  // 19d6: the fence before the first blow says so.
  const ahead = first && placed.length > 0 ? " before its first blow" : "";
  return `${what}: ${placed.length > 0 ? `fenced it with ${placed.length} ${block} at ${cells}${ahead}` : "no block of the fence went in"}${short}${failed}`;
}

/**
 * 11p: the shield fight's rim guard (shield.ts MeleeShieldOptions.rimGuard), in the window after a swing at hand: the fence
 * (fenceThePush); where none can be (the bot's cell the rim's own edge: an open throw carried it there, nothing beside it to
 * click), 10z's step to a stand within two clear of the push (edge.ts stepOutOfThePush, by the keys facing the mob).
 */
export async function guardTheRim(ctx: ActionContext, options: FenceOptions = {}): Promise<string> {
  const fence = await fenceThePush(ctx, options);
  // 16h: the step back in leaves the shield up at its end, for the fight (shield.ts rimGuardKeptUp). At the pace of a raised
  // shield (15l) its end comes near the hoglin's next blow: lowered there and raised again by the fight, the quarter second
  // of a raise was still running when it struck (rimBack12t on the walk alone: the step at its place 0.04 s before the blow,
  // the blow open, the bot thrown off; the next blow after a step open: the line 4 of 18, kept up 0 of 22, docs/phases/16h.md).
  const keepShield = useSlowKnobs.on && useSlowKnobs.centre;
  // 13d: nothing read for a fence (no cell under the box: a push left it on the floor's very edge, 12t's shore drill): back in,
  // while the hoglin can strike it there (the review: inHoglinReach).
  if (!fence) return toTheMiddle(ctx, { ...options, inReachOnly: true, keepShield });
  if (!/: no fence|: no blocks for a fence/.test(fence)) return fence;
  // 19d3 (docs/phases/19d3.md, the owner's word): where even the hoglin's blocked blow carries the bot over, the fight's stand moves
  // off such a rim at the full pace, its raised shield lowered for the step (fightEdge.ts rimStepBegins), in the window after the
  // swings of the hoglins at hand (inBlowWindow): the bot does not stand and block there.
  // The shield up again before their next blow (raiseByNow), wherever the feet are.
  const lower = rimFightKnobs.stand && blowWindowNow(ctx.bot, options.coming ?? []);
  const raiseBy = lower && rimFightKnobs.window ? raiseByNow(ctx.bot, options.coming ?? []) : undefined;
  const step = await stepOutOfThePush(ctx, { coming: options.coming, lowerShield: lower, raiseBy });
  if (step) rimLine(ctx, `instead: ${step}`);
  // 19d4 (rimNoStandKnobs.back, the owner's word): no fence and no stand within reach: back along the bot's own way, in the window
  // after the swings, before it stands and blocks in its cell.
  const back = /no stand within/.test(step) && options.early === true && rimNoStandKnobs.back && options.trail ? await wayBackInWindow(ctx, { coming: options.coming, trail: options.trail }) : "";
  if (back) rimLine(ctx, `instead: ${back}`);
  if (/^back the way it came/.test(back)) return [fence, step, back].join("; ");
  // 13d: neither a fence nor a stand: back to the middle of the cell the body stands on (the blocked pushes add up from where the
  // last one left it: z11r-s2's drill, 0.5 and 0.4, the second over the rim's edge).
  const middle = /no stand within/.test(step) ? await toTheMiddle(ctx, { ...options, inReachOnly: true, keepShield }) : "";
  return [fence, step, back, middle].filter(Boolean).join("; ");
}

/**
 * 19d4 (docs/phases/19d4.md, rimNoStandKnobs.back): where no fence can be set and no stand is within reach, back along the way the
 * bot came (`trail`, oldest first) to the nearest point clear of the nearest hoglin's push (fightEdge.ts pushClearPointBack: its
 * blocked push with a shield carried, not toward it, no lava beside; 10v's and 11d's way back), walked as the body walks at a rim
 * (edge.ts walkOffTheRim: on foot, no block placed or dug) with the shield down, only in the window after the swings of the
 * hoglins at hand (fenceWindowNow) and only until the shield must be up again (its raiseBy). Its words: "" with no hoglin, no
 * ground or no window time left; else what it did or why not.
 */
export async function wayBackInWindow(ctx: ActionContext, options: { coming?: readonly number[]; trail: readonly Vec3Like[] }): Promise<string> {
  const { bot } = ctx;
  if (!bot.entity?.onGround) return "";
  const mobs = fenceMobs(bot, options.coming ?? []);
  const here = bot.entity.position.clone();
  const mob = mobs.map((m) => ((m.id !== undefined ? bot.entities[m.id]?.position : undefined) ?? new Vec3(m.x, m.y, m.z))).sort((a, b) => a.distanceTo(here) - b.distanceTo(here))[0];
  if (!mob) return "";
  const window = fenceWindowNow(bot);
  if (!window.open) return "no walk back (a blow near)";
  const lookup = (p: Vec3): ReturnType<BlockLookup> => bot.blockAt(p);
  const kind = mobs.find((m) => m.id !== undefined && bot.entities[m.id]?.position?.equals(mob))?.name ?? mobs[0].name;
  const point = pushClearPointBack(lookup, options.trail, here, mob, bot.health, (p) => lavaBeside(lookup, new Vec3(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z))), { kind, notToward: mob, blocked: carriesShield(bot) });
  if (!point) return "no point of the way back clear of its push";
  const ms = backWalkMs(Date.now(), window.raiseBy);
  const where = `(${Math.round(point.x)}, ${Math.round(point.y)}, ${Math.round(point.z)})`;
  if (ms === null) return `no walk back to ${where} (the next blow near)`;
  bot.deactivateItem();
  try {
    await walkOffTheRim(ctx, new goals.GoalNear(point.x, point.y, point.z, 0.5), ms, "off the rim");
    return `back the way it came to ${where}, where its push is clear`;
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    return `the way back to ${where} did not get there`;
  }
}

function rimLine(ctx: ActionContext, what: string): void {
  try {
    (ctx.bot as unknown as { emit(event: string, what: string): void }).emit("rim_fence", what);
  } catch {
    // the trace's trouble only
  }
}

/** 19d3: the swings of the hoglins (zoglins) seen by the bot, by entity id (watchSwings). */
const swingsOf = new WeakMap<Bot, Map<number, number>>();

/**
 * 19d3 (docs/phases/19d3.md): notes every swing of a mob of FENCE_KINDS the bot sees (once a bot; the reflexes install it at their
 * start, the rim's steps here too), for the window after one (fightEdge.ts inBlowWindow).
 */
export function watchSwings(bot: Bot): void {
  if (swingsOf.has(bot) || typeof (bot as unknown as { on?: unknown }).on !== "function") return;
  const seen = new Map<number, number>();
  swingsOf.set(bot, seen);
  bot.on("entitySwingArm", (e: Entity) => {
    if (FENCE_KINDS.has(e.name ?? "")) seen.set(e.id, Date.now());
  });
}

/** 19d3: when the mob `id` last swung (watchSwings), 0 when not seen. */
export function swungAt(bot: Bot, id: number): number {
  return swingsOf.get(bot)?.get(id) ?? 0;
}

/**
 * 19d3: whether a step with the shield down begins in the window after the swings of the hoglins (zoglins) about (fightEdge.ts
 * WINDOW_LOOK, alive) and of the `coming` ones: fightEdge.ts inBlowWindow on their last swings (watchSwings).
 */
export function blowWindowNow(bot: Bot, coming: readonly number[] = []): boolean {
  const swung = swingsAbout(bot, coming);
  return swung !== null && inBlowWindow(swung, Date.now());
}

/** 19d3: by when a shield lowered for the rim guard's step is up again (fightEdge.ts raiseShieldBy on the swings about). */
export function raiseByNow(bot: Bot, coming: readonly number[] = []): number {
  const swung = swingsAbout(bot, coming);
  return swung === null ? Number.POSITIVE_INFINITY : raiseShieldBy(swung);
}

/**
 * 19d3: the last swings of the hoglins (zoglins) about (WINDOW_LOOK) and of the `coming` ones; null without a body.
 * 19d4: `within`, those this near only and no coming one beyond (fenceWindowNow: the hoglins at hand).
 */
function swingsAbout(bot: Bot, coming: readonly number[], within?: number): number[] | null {
  watchSwings(bot);
  if (!bot.entity) return null;
  const me = bot.entity.position;
  // rimFightKnobs.coming off: those at hand only (the first commit's).
  const look = within ?? (rimFightKnobs.coming ? WINDOW_LOOK : PUSH_MOBS_WITHIN);
  const named = within === undefined && rimFightKnobs.coming ? coming : [];
  const swung = Object.values(bot.entities)
    .filter((e) => e !== bot.entity && FENCE_KINDS.has(e.name ?? "") && !!e.position && !isDead(bot, e) && (e.position.distanceTo(me) <= look || named.includes(e.id)))
    .map((e) => swungAt(bot, e.id));
  return swung;
}

/** 13d: off its place in the cell by this much the body is stepped back to it (a blocked push of a hoglin carries 0.3 to 2.2). */
export const MIDDLE_OFF = 0.2;
/**
 * 13d: the brace's pieces, on (the fix) or off (the line), for the drills' arms (rimBack12t, rimFence11p: RIM13D_ARMS):
 * `middle` the step back into the cell (toTheMiddle), `holdForBlow` the sword waiting for the hoglin's blow (holdForTheBlow),
 * `guardInReach` the rim guard's step back in only while the hoglin can strike the bot where it stands (inHoglinReach).
 */
export const rimBraceKnobs = { middle: true, holdForBlow: true, guardInReach: true };

/**
 * 14q (z14g-s1, the line d64ef2a1, 150.0 min, docs/phases/14q.md): 13d's hold (holdForTheBlow) for a wither skeleton too. On a
 * fortress bridge's rail one wide, the drop beside it onto a ledge one wide over a lava pool, the defend reflex's shield fight
 * with one: its first blow (the shield raised 0.2 s before, not up yet) left the bot on the rail's outer edge, where 10z's
 * reading of its push is a deadly edge (the column to the lava 1.5 along it); a blow on the shield pushed the skeleton back, and
 * as it came in again 1.7 s later the quiet rule (shield.ts QUIET_SWING_MS) lowered the shield for the sword: its blow with the
 * shield down put the bot off the rail, 8.6 down, then off a pillar onto the lava pool's rim, dead. A wither skeleton strikes
 * every second while in its reach (the owner's shield rule: up until the blow, then the sword); a blocked blow pushes it back,
 * not the bot. On the run's place (witherRail14q.itest.ts, 68 reps an arm): the line's quiet swings at such a rim 100 where
 * counted, its open blows there 4 (3 right after a quiet swing, one of them off the rail as in the run); the hold's 2 (at the
 * window's end) and 0; no death in either arm.
 * `hold` false: the line (hoglins only, 13d's).
 */
export const witherRimKnobs = { hold: true };
/** 14q: the kinds witherRimKnobs.hold holds the sword for. */
export const WITHER_HOLD_KINDS: ReadonlySet<string> = new Set(["wither_skeleton"]);

/**
 * 13d (the review): a hoglin's (zoglin's) reach, a side: vanilla's attack box (its box grown
 * sqrt(2.04) - 0.6 = 0.83 a side; the hoglin 1.4 wide) against the bot's box (0.3 a side): it strikes the bot while their
 * centres are this near on each of x and z.
 */
export const HOGLIN_REACH = 1.3965 / 2 + (Math.sqrt(2.04) - 0.6) + 0.3;
/** 13d: how long the rim guard waits for a hoglin out of its reach to come within it before it steps back in (its blows ~2 s apart). */
export const REACH_WAIT_MS = 1200;

/**
 * 13d (the review): whether the hoglin at `mob` can strike a body whose feet are at `feet` (HOGLIN_REACH on x and on z, its box
 * and the bot's at about one height). Pure. At z11r-s2's rim a blocked blow leaves the bot at the rim's edge 0.8 further from the
 * hoglin, out of its reach, and the hoglin (1.4 wide) has no room on the one-wide rim to come nearer: the line's fight ends
 * there ("out of reach", 4 of 6 reps, 1 or 2 blows a rep); the guard's step back in took the bot into its reach again, up to
 * 6 blows a rep, each a chance of the long push over (the review: the fix 2 of 8 dead against the line's 0 of 6).
 */
export function inHoglinReach(mob: Vec3Like, feet: Vec3Like): boolean {
  return Math.abs(mob.x - feet.x) <= HOGLIN_REACH && Math.abs(mob.z - feet.z) <= HOGLIN_REACH && Math.abs(mob.y - feet.y) < 2;
}
/**
 * 13d: the place is this far off the cell's middle toward the hoglin (the box, 0.6 wide, still over the cell): 0.2 more of the
 * floor along its push (z11r-s2's rim: 1.0 to the point where the body goes over instead of 0.8).
 */
export const INSIDE_SHIFT = 0.2;

/**
 * 13d: the cell a body on a floor's very edge stands on: its box just touching the floor (12t's shore drill: the feet at
 * (-1673.3, 33, 1092.0), the box's side on the line x -1673 of the floor's cell (-1673, 32, 1092)), which standCell (the cells
 * under the box) does not count. The nearest cell beside the feet's at their level with a floor and room, its middle within 1. Pure.
 */
export function edgeCell(blockAt: BlockLookup, feet: Vec3Like): Vec3 | null {
  const level = Math.floor(feet.y - 0.01) + 1;
  const fx = Math.floor(feet.x);
  const fz = Math.floor(feet.z);
  let best: { cell: Vec3; d: number } | null = null;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const cell = new Vec3(fx + dx, level, fz + dz);
      const floor = blockAt(cell.offset(0, -1, 0));
      if (floor?.boundingBox !== "block" || floor.name === "magma_block" || !fenceable(blockAt(cell)) || !fenceable(blockAt(cell.offset(0, 1, 0)))) continue;
      const d = Math.hypot(cell.x + 0.5 - feet.x, cell.z + 0.5 - feet.z);
      if (d <= 1 && (!best || d < best.d)) best = { cell, d };
    }
  }
  return best?.cell ?? null;
}

/** 13d: where in `own` the feet go against a push from `mob`: the middle, INSIDE_SHIFT toward the mob. Pure. */
export function insidePlace(own: Vec3Like, mob: Vec3Like): { x: number; z: number } {
  const mx = own.x + 0.5;
  const mz = own.z + 0.5;
  const dx = mob.x - mx;
  const dz = mob.z - mz;
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) return { x: mx, z: mz };
  return { x: mx + (dx / len) * INSIDE_SHIFT, z: mz + (dz / len) * INSIDE_SHIFT };
}

/**
 * 13d: a hoglin (zoglin) at hand or coming whose blocked blow's push carries the bot over a deadly edge from where it stands, no
 * fence and no stand clear of it (guardTheRim, offTheRim's brace): the feet back into the cell the body stands on (standCell, or
 * edgeCell on a floor's very edge), to its middle INSIDE_SHIFT toward the hoglin (insidePlace), by the keys, facing the nearest,
 * the shield up (11p's centre, 0.6 s at most), when they are MIDDLE_OFF or more off that place. A player knocked toward the edge
 * steps in again before the next blow. Its words, "" when nothing was done.
 */
export async function toTheMiddle(ctx: ActionContext, options: { coming?: readonly number[]; keepShield?: boolean; inReachOnly?: boolean; reachWaitMs?: number; stop?: () => boolean } = {}): Promise<string> {
  const { bot } = ctx;
  watchSwings(bot);
  if (!rimBraceKnobs.middle || !bot.entity?.onGround) return "";
  const mobs = fenceMobs(bot, options.coming ?? []);
  if (mobs.length === 0) return "";
  const lookup = (p: Vec3): ReturnType<BlockLookup> => bot.blockAt(p);
  const feet = bot.entity.position;
  // Where its blocked blow carries the bot over (the shield up: the push the brace takes; 11p's fence reads the same).
  if (!mobs.some((m) => blowCarriesOver(lookup, feet, m, bot.health, true))) return "";
  const own = standCell(lookup, feet) ?? edgeCell(lookup, feet);
  if (!own) return "";
  const nearest = (): Vec3 | null => {
    const p = bot.entity.position;
    const live = mobs.map((m) => (m.id !== undefined ? bot.entities[m.id]?.position : undefined) ?? new Vec3(m.x, m.y, m.z));
    return live.sort((a, b) => a.distanceTo(p) - b.distanceTo(p))[0] ?? null;
  };
  const mob = nearest();
  if (!mob) return "";
  const place = insidePlace(own, mob);
  const off = Math.hypot(feet.x - place.x, feet.z - place.z);
  if (off < MIDDLE_OFF) return "";
  // The review (inHoglinReach): from the rim guard, the step back in only while a hoglin can strike the bot where it stands, or
  // comes within that before its next blow (REACH_WAIT_MS); out of its reach, the bot stays where the push left it.
  if (options.inReachOnly && rimBraceKnobs.guardInReach) {
    const reached = (): boolean => mobs.some((m) => {
      const p = (m.id !== undefined ? bot.entities[m.id]?.position : undefined) ?? new Vec3(m.x, m.y, m.z);
      return inHoglinReach(p, bot.entity.position);
    });
    // 13s: `reachWaitMs` 0 from the defend reflex's start (no shield fight yet, the shield as it was): in reach now or not at all.
    const until = Date.now() + (options.reachWaitMs ?? REACH_WAIT_MS);
    while (!reached() && Date.now() < until && !ctx.signal.aborted && bot.health > 0) await sleep(ctx, 50);
    if (!reached()) {
      const m = nearest();
      rimLine(ctx, `stays ${Math.round(off * 100) / 100} off its place in (${own.x}, ${own.y}, ${own.z}): the hoglin out of its reach (${m ? Math.round(m.distanceTo(bot.entity.position) * 10) / 10 : "?"} off)`);
      return "";
    }
  }
  // 19d3 (docs/phases/19d3.md, the owner's word): where even their blocked blow carries the bot over from the feet (fightEdge.ts
  // rimStepFast: the shield saves the hurt, not the fall), the step at the full pace with the shield down, begun in the window
  // after the swings of the hoglins at hand (blowWindowNow); the shield up once the feet are out of that reading, or at its end
  // (`keepShield`). Elsewhere, and out of that window, the line's step: the shield up at a fifth of the pace (15l).
  const liveMobs = (): Array<{ x: number; y: number; z: number; name?: string }> =>
    mobs.flatMap((m) => {
      const e = m.id !== undefined ? bot.entities[m.id] : undefined;
      if (e && isDead(bot, e)) return [];
      const p = e?.position ?? new Vec3(m.x, m.y, m.z);
      return [{ x: p.x, y: p.y, z: p.z, name: m.name }];
    });
  const rim = rimFightKnobs.middle && blowWindowNow(bot, options.coming ?? []) ? (p: Vec3Like): boolean => rimStepFast(lookup, p, liveMobs(), bot.health, true) : undefined;
  const step = await centre(ctx, own, nearest, { x: place.x - (own.x + 0.5), z: place.z - (own.z + 0.5) }, options.keepShield ?? false, rim, options.stop);
  const now = bot.entity.position;
  const left = Math.hypot(now.x - place.x, now.z - place.z);
  // 19d3: the words say how the step went (the line's unchanged): at the full pace, the shield down, up at its end or not.
  const how = step.fast ? `at the full pace, the shield ${step.up ? "up at its end" : "down"}` : "the shield toward it";
  // 19d4: a step `stop` ended (offTheRim's: a blow came, its window open for the fence) says so.
  const stopped = step.stopped ? ", stopped at its blow" : "";
  const words = `back into (${own.x}, ${own.y}, ${own.z}), its side toward the hoglin, from ${Math.round(off * 100) / 100} off (${Math.round(left * 100) / 100} now), ${how}${stopped}`;
  rimLine(ctx, words);
  return words;
}

/** hog1: when each bot's trace was last told that the hold stood back (gapSaid). */
const gapSaidAt = new WeakMap<Bot, number>();
/** hog1: the trace's line where the hold stands back (hoglinGap.ts noBlowToCome), at most every GAP_SAID_MS a bot. */
const GAP_SAID_MS = 10000;
function gapSaid(bot: Bot, mob: { x: number; y: number; z: number; name?: string }): void {
  const now = Date.now();
  if (now - (gapSaidAt.get(bot) ?? 0) < GAP_SAID_MS) return;
  gapSaidAt.set(bot, now);
  const r = (n: number): number => Math.round(n * 10) / 10;
  try {
    (bot as unknown as { emit(event: string, what: string): void }).emit("rim_fence", `${mob.name ?? "hoglin"} at (${r(mob.x)}, ${r(mob.y)}, ${r(mob.z)}) out of its reach of the bot, no floor for it to strike from: the sword not held for its blow (the quiet rule)`);
  } catch {
    // the trace's trouble only
  }
}

/**
 * 13d: whether the shield fight's sword waits for the blow (fightMeleeWithShield's holdForBlow: no swing by the quiet rule): a
 * hoglin (zoglin) whose open blow from where it is carries the bot over a deadly edge. Its blows come about 2.2 s apart (40
 * ticks and its step in); the quiet rule's swings (1.5 s after its last, then every 0.65 s) lowered the shield 0.1 s before its
 * next blow (z11r-s2's drill on 12t's fix: an open second blow over the rim).
 * 14q (witherRimKnobs.hold): a wither skeleton too, within PUSH_MOBS_DY of the feet (10z's blowsCarryOver; a hoglin's reading as
 * 13d had it).
 * hog1 (hoglinGap.ts hoglinGapKnobs.strike): not for a hoglin that is out of its reach of the bot with no floor to strike from.
 */
export function holdForTheBlow(bot: Bot, mob: { name?: string; position?: Vec3 }): boolean {
  if (!rimBraceKnobs.holdForBlow || !mob.position || !bot.entity) return false;
  const lookup = (p: Vec3): ReturnType<BlockLookup> => bot.blockAt(p);
  const at = { x: mob.position.x, y: mob.position.y, z: mob.position.z, name: mob.name };
  if (FENCE_KINDS.has(mob.name ?? "")) {
    if (!blowCarriesOver(lookup, bot.entity.position, at, bot.health)) return false;
    // hog1 (hoglinGap.ts; tobycm5 run 55: on its look-out pillar's top, a hoglin across three blocks of air, the sword held for
    // 5.4 minutes for a blow that could not come): no hold for one out of its reach with no floor to strike from; 6k's quiet rule.
    if (noBlowToCome(lookup, bot.entity.position, at, HOGLIN_REACH, inHoglinReach)) {
      gapSaid(bot, at);
      return false;
    }
    return true;
  }
  // 14q: a wither skeleton within its strike's height of the feet (10z's PUSH_MOBS_DY) whose open blow carries the bot over a
  // deadly edge (blowsCarryOver: 10z's reading, the defend's step out of the push); its blocked blow pushes nothing (11d's zombie).
  if (witherRimKnobs.hold && WITHER_HOLD_KINDS.has(mob.name ?? "")) return blowsCarryOver(lookup, bot.entity.position, [at], bot.health).length > 0;
  return false;
}

/** 11p: within this of its place the step sneaks (at full pace its run-on, about 0.3, braked). */
const CENTRE_SNEAK = 0.3;
/** A key is held for a direction this far along it (keysFor's 0.38 in edge.ts: a diagonal from 22.5 degrees off an axis). */
const CENTRE_KEY = 0.38;

/**
 * 11p: the keys of the step to its place `(dx, dz)` off (blocks), the bot facing `yaw` (mineflayer's: 0 north, forward (-sin,
 * -cos)): toward it, the sneak within CENTRE_SNEAK of it.
 * 16h (docs/phases/16h.md; 16d's reds since 15l, z11r-s2's rim in rimBack12t and z11a's in rimFence11p): at the pace of an item
 * in use (`paced`: the shield up, a fifth, useSlow.ts) no sneak. The sneak brakes the full pace's run-on; at a fifth there is
 * next to none (0.05), and the sneak's 0.3 on top of the fifth made the step's last 0.3 a crawl of 0.26 blocks a second (the
 * keys' 0.06). 13d's step back in then took 1.4 s (median) on z11r-s2's rim where it took 0.3 at full pace, and the hoglin's
 * next blow (some 2 s after the last) came mid-step, the feet short of the place, in 9 of the line's 18 such steps there and 35
 * of its 85 on z11a's (at full pace 0 of 12 and 5 of 91). Its keys always went toward the place, never to the rim. A player with
 * the shield up walks it at the fifth (the round's: 8 of 22 and 22 of 80 caught so). Pure.
 */
export function centreKeys(yaw: number, dx: number, dz: number, paced: boolean, on = useSlowKnobs.centre): { forward: boolean; back: boolean; left: boolean; right: boolean; sneak: boolean } {
  const len = Math.hypot(dx, dz);
  if (len < 1e-9) return { forward: false, back: false, left: false, right: false, sneak: false };
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const ahead = (dx * fx + dz * fz) / len;
  const right = (dx * -fz + dz * fx) / len;
  return { forward: ahead > CENTRE_KEY, back: ahead < -CENTRE_KEY, right: right > CENTRE_KEY, left: right < -CENTRE_KEY, sneak: len < CENTRE_SNEAK && !(on && paced) };
}

/** 16h: one step into the middle, for the drills (centreArms16h.itest.ts): its start and its end. */
export interface CentreStep {
  phase: "start" | "end";
  /** Where the feet go. */
  target: { x: number; z: number };
  /** The feet's distance from it. */
  off: number;
  /** At the pace of an item in use. */
  paced: boolean;
  /** The step's time (paceStepMs). */
  ms: number;
  /** 19d3: begun at the full pace with the shield down (toTheMiddle's `rim`). */
  fast?: boolean;
}

/** 16h: whether the keys go at the pace of an item in use now (useSlow.ts inputPace: in use, riding nothing, 15l's knob on). */
function pacedNow(bot: Bot): boolean {
  return inputPace(usingItem(bot), (bot as unknown as { vehicle?: unknown }).vehicle != null) < 1;
}

function centreLine(bot: Bot, step: CentreStep): void {
  try {
    (bot as unknown as { emit(event: string, what: CentreStep): void }).emit("rim_centre", step);
  } catch {
    // the drill's trouble only
  }
}

/**
 * 11p: the feet to the middle of `own` by the keys, facing `face` (the shield toward it), CENTRE_MS at most.
 * 19d3 (docs/phases/19d3.md): `rim` (toTheMiddle's: even the hoglin's blocked blow carries the bot over from the feet) holding
 * where the step begins: at the full pace with the shield down (a raised one lowered), the shield up once the feet are out of
 * that reading (the rest at the pace, its time read anew) or at the end with `keepShield`. Whether it began so, and the shield
 * at its end.
 * 19d4 (docs/phases/19d4.md): `stop` (offTheRim's 13d step before the brace, rimNoStandKnobs.fence) ends the step when it holds:
 * a hoglin's blow came and its push landed, the window for the fence open (blowLandedNow), its clicks begun then instead of after
 * the slow step.
 */
async function centre(ctx: ActionContext, own: Vec3, face: () => Vec3 | null, shift: { x: number; z: number } = { x: 0, z: 0 }, keepShield = false, rim?: (feet: Vec3Like) => boolean, stop?: () => boolean): Promise<{ fast: boolean; up: boolean; stopped?: boolean }> {
  const { bot } = ctx;
  // 13d: `shift` off the middle (toTheMiddle: toward the hoglin, the box still over the cell).
  const target = { x: own.x + 0.5 + shift.x, z: own.z + 0.5 + shift.z };
  const off = (): number => Math.hypot(bot.entity.position.x - target.x, bot.entity.position.z - target.z);
  if (off() <= CENTRE_OFF) return { fast: false, up: bot.usingHeldItem };
  let until = Date.now() + CENTRE_MS;
  let stopped = false;
  const carried = shieldInOffHand(bot);
  // 19d3: at the full pace with the shield down where `rim` holds at the feet.
  let fast = carried && !!rim && rim(bot.entity.position);
  const fastAtStart = fast;
  // 13d: a shield up already stays up (a raise begins the block's quarter second anew): raised here, lowered here.
  const shield = !fast && carried && !bot.usingHeldItem;
  let raisedHere = false;
  try {
    if (fast && bot.usingHeldItem) bot.deactivateItem();
    if (shield) bot.activateItem(true);
    // 15l: with the shield up the feet go at a fifth of the pace (useSlow.ts): the time by the way at that pace.
    const ms = paceStepMs(CENTRE_MS, off(), usingItem(bot));
    until = Date.now() + ms;
    centreLine(bot, { phase: "start", target, off: off(), paced: pacedNow(bot), ms, fast: fastAtStart });
    while (off() > CENTRE_OFF / 2 && Date.now() < until && !ctx.signal.aborted && bot.health > 0) {
      if (stop?.()) {
        stopped = true;
        break;
      }
      const p = bot.entity.position;
      // 19d3: out of the reading on the ground: the shield up toward the hoglin, the rest at the pace (its time anew).
      if (fast && rim && bot.entity.onGround && !rim(p)) {
        fast = false;
        if (!bot.usingHeldItem) {
          bot.activateItem(true);
          raisedHere = true;
        }
        until = Math.max(until, Date.now() + paceStepMs(CENTRE_MS, off(), usingItem(bot)));
      }
      const look = face();
      if (look) await bot.lookAt(look.offset(0, 1.1, 0), true);
      // 16h: at the pace of an item in use no sneak in the last 0.3 (centreKeys).
      const keys = centreKeys(bot.entity.yaw, target.x - p.x, target.z - p.z, pacedNow(bot));
      for (const k of ["forward", "back", "right", "left", "sneak"] as const) bot.setControlState(k, keys[k]);
      await sleep(ctx, 50);
    }
  } finally {
    for (const k of ["forward", "back", "left", "right", "sneak"] as const) bot.setControlState(k, false);
    centreLine(bot, { phase: "end", target, off: off(), paced: pacedNow(bot), ms: 0, fast: fastAtStart });
    // 13d: `keepShield`, left up for the brace that follows (lowered and raised again, its quarter second began anew: the corner
    // drill on d99b739, the hoglin's blow 0.11 s after the step, open).
    if (shield && !keepShield) bot.deactivateItem();
    // 19d3: the fast step's shield: up for the brace or the fight that follows (`keepShield`), else as the line's (what it raised
    // on the way lowered; the caller's fight raises it).
    if (fastAtStart && carried) {
      if (keepShield && !bot.usingHeldItem && bot.health > 0) bot.activateItem(true);
      else if (!keepShield && raisedHere) bot.deactivateItem();
    }
  }
  return { fast: fastAtStart, up: bot.usingHeldItem, stopped };
}

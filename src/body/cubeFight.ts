import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { sleep, type ActionContext } from "./context";
import { deathOf, isDead } from "./threats";
import { endGuard, guardStep, letGoOfJump, shieldInOffHand, shotComing, strike } from "./shield";
import { entityInReach } from "./vanilla";
import { entityInSight } from "./sight";
import { stopNavigation } from "./nav";

// ---- 5x: magma cubes fought in melee to the end -------------------------------------------------
// The owner asked why the bot still dies to magma cubes, "normal, easy mobs", and why it does not
// fight them in melee. In 5u's magma-lava drill the defend reflex took 15 hits, all with the shield
// down: mc.attack's chase (a follow goal to 2 blocks) walks into the cube, and a cube hurts whoever
// stands within its box widened by 0.83, every half second it is touched; each kill (a big cube
// splitting into mediums, a medium into smalls) ended the reaction, and the splits were left. A
// player keeps just out of its touch and strikes as it lands within the sword's reach: the sword
// reaches 3 from the eyes to the box, the touch about 1.1 past the box's side, so a big cube can be hit
// from about 4 blocks off and hurts from about 2.2, a medium from 3.5 and 1.7, a small from 3 and 1.4.

/** The mobs fought so: a magma cube (and a slime, the same body). */
export const CUBES = new Set(["magma_cube", "slime"]);
/** The touch reaches this far past the cube's box (vanilla's attack box, sqrt(2.04) - 0.6), plus the player's half width. */
const TOUCH_PAST_BOX = 0.828 + 0.3;
/** A cube of this size or more is a big one (sizes 1, 2 and 4). */
export const BIG_CUBE = 3;

/**
 * A cube's size (1 small, 2 medium, 4 big): its metadata 16. The server sends an entity's data only
 * where it differs from the default, and a slime's default size is 1: a small cube comes with none
 * (5x, measured: every split small "undefined"; 5r's leftover "tiny" cubes counted as big ones).
 */
export function cubeSize(entity: { name?: string; metadata?: unknown[]; width?: number } | undefined): number {
  if (!entity || !CUBES.has(entity.name ?? "")) return 0;
  const size = entity.metadata?.[16];
  return typeof size === "number" && size >= 1 ? size : 1;
}

/** Horizontal distance between centres within which a cube of `size` hurts the bot. */
export function touchRadius(size: number): number {
  return 0.26 * size + TOUCH_PAST_BOX;
}

/** Horizontal distance between centres within which the sword reaches a cube of `size` standing level with the bot. */
export function reachRadius(size: number): number {
  const half = 0.26 * size;
  const height = 0.52 * size;
  const below = Math.max(0, 1.62 - height);
  return half + Math.sqrt(Math.max(0, 9 - below * below));
}

/** What the step chooser knows of a block. */
export type CubeLookup = (x: number, y: number, z: number) => { name: string; boundingBox: string } | null | undefined;

export interface CubeSeen {
  id: number;
  x: number;
  y: number;
  z: number;
  size: number;
  /** In the air (a leap). */
  airborne?: boolean;
}

/** The eight ways and standing still. */
const WAYS: Array<[number, number]> = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, 0.7071], [-0.7071, -0.7071]];

/**
 * Whether a cell is a place to stand (5x, pure): no lava or fire in the feet or head, a floor at most
 * 2 below and no lava in the column; null when not, else the drop (0 to 2) and what is wrong near it.
 */
export function cellRisk(lookup: CubeLookup, x: number, y: number, z: number): { ok: boolean; risk: number; why: string } {
  const at = (dx: number, dy: number, dz: number) => lookup(x + dx, y + dy, z + dz);
  const burns = (b: { name: string } | null | undefined): boolean => !!b && (b.name === "lava" || b.name === "fire" || b.name === "soul_fire");
  const feet = at(0, 0, 0);
  const head = at(0, 1, 0);
  if (!feet || !head || feet.boundingBox !== "empty" || head.boundingBox !== "empty" || burns(feet) || burns(head)) return { ok: false, risk: 99, why: "no room" };
  let floor: { name: string; boundingBox: string } | null | undefined = null;
  let drop = 0;
  for (let k = 1; k <= 3; k++) {
    const b = at(0, -k, 0);
    if (burns(b)) return { ok: false, risk: 99, why: "lava below" };
    if (b && b.boundingBox === "block") {
      floor = b;
      drop = k - 1;
      break;
    }
    if (!b) return { ok: false, risk: 99, why: "unknown below" };
  }
  if (!floor) return { ok: false, risk: 99, why: "a drop" };
  let risk = drop * 0.5;
  let why = "";
  if (floor.name === "magma_block") {
    risk += 1;
    why = "magma";
  }
  // Lava or a drop of more than 3 beside: a cube's hit throws the bot about a block. The nearest ring
  // of lava counts (3 beside, 0.8 a block further), a deep drop beside 1.5.
  let lavaRing = 0;
  let deepBeside = false;
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      if (dx === 0 && dz === 0) continue;
      const ring = Math.max(Math.abs(dx), Math.abs(dz));
      let lava = false;
      for (const dy of [-drop - 1, -drop, 1 - drop]) if (at(dx, dy, dz)?.name === "lava") lava = true;
      if (lava) {
        if (!lavaRing || ring < lavaRing) lavaRing = ring;
        continue;
      }
      if (ring === 1 && !deepBeside) {
        // A deep drop beside (nothing to stand on within 4 below the floor).
        let deep = true;
        for (let k = 1; k <= 4 + drop; k++) {
          const b = at(dx, -k, dz);
          if (!b || b.boundingBox === "block") {
            deep = false;
            break;
          }
        }
        deepBeside = deep;
      }
    }
  }
  if (lavaRing) {
    risk += lavaRing === 1 ? 3 : 0.8;
    why = "lava beside";
  }
  if (deepBeside) {
    risk += 1.5;
    why ||= "a drop beside";
  }
  return { ok: true, risk, why };
}

/**
 * The step this tick of a fight with cubes (5x, pure for the tests): of standing still and the eight
 * ways a block on, the one that keeps the bot out of every cube's touch (with half a block to spare,
 * a big one's leap a block more), within the sword's reach of the target, and off lava, drops and
 * magma ("the back away from the lava"). Null: stand.
 */
export function chooseCubeStep(lookup: CubeLookup, me: { x: number; y: number; z: number }, cubes: ReadonlyArray<CubeSeen>, target: CubeSeen | null, bigKeep = cubeLavaKnobs.bigKeep): { dx: number; dz: number; score: number; why: string } | null {
  const feet = { x: Math.floor(me.x), y: Math.floor(me.y + 0.2), z: Math.floor(me.z) };
  let best: { dx: number; dz: number; score: number; why: string } | null = null;
  for (const [dx, dz] of WAYS) {
    const px = me.x + dx * 0.9;
    const pz = me.z + dz * 0.9;
    // The cell the step ends in, and the one half way (an edge at half a block).
    let risk = 0;
    let why = "";
    let ok = true;
    for (const f of dx === 0 && dz === 0 ? [0] : [0.5, 0.9]) {
      const cx = Math.floor(me.x + dx * f);
      const cz = Math.floor(me.z + dz * f);
      const r = cellRisk(lookup, cx, feet.y, cz);
      if (!r.ok) {
        ok = false;
        break;
      }
      risk = Math.max(risk, r.risk);
      why = r.why || why;
    }
    if (!ok) continue;
    let score = -risk;
    for (const c of cubes) {
      const d = Math.hypot(px - c.x, pz - c.z);
      const touch = touchRadius(c.size) + (c.airborne && c.size >= BIG_CUBE ? 1 : 0);
      if (d < touch) score -= 4 * (touch - d) + 2;
      else if (d < touch + 0.5) score -= 1;
    }
    if (target) {
      const d = Math.hypot(px - target.x, pz - target.z);
      const reach = reachRadius(target.size) - 0.3;
      if (d > reach) score -= 0.6 * (d - reach);
    }
    // 18c (the owner's word): a big cube's blow from where it is through the stand meets the lava within CUBE_LAVA_KEEP of floor
    // along its way: BIG_KEEP_WEIGHT a block short of it (bigKeepShort), so the steps keep 2 to 3 blocks of floor between the bot
    // and the lava along each big cube's way where a step gets there.
    if (bigKeep) {
      for (const c of cubes) {
        if (c.size >= BIG_CUBE) score -= BIG_KEEP_WEIGHT * bigKeepShort(lookup, { x: px, y: me.y, z: pz }, c);
      }
    }
    // Standing still wins a tie: no step for nothing.
    if (dx === 0 && dz === 0) score += 0.15;
    if (!best || score > best.score) best = { dx, dz, score, why };
  }
  return best && (best.dx !== 0 || best.dz !== 0) ? best : null;
}

// ---- 17h, the owner's word (2026-12-02): forward on the block, away from the lava --------------------------------------
// z17c-s3 (125.4 min, the Nether): the model's goTo left the bot at (54.3, 33, -2190.5), on a basalt nook over a lava pool (the
// lava one below its floor's level west, north and south, a basalt wall east), its box flush with the floor's west edge.
// fight_cubes took a medium cube 2 off come out of the pool: no cell to step to ("0 steps": every one about it over the lava),
// so the bot stood where the walk had left it, and the cube's blow carried it 2.2 north-west into the pool. The steps judge
// cells (5x); within its cell the bot stood wherever it was. The owner: "at least in the fight against magma cubes he should not
// stand at the back end of the edge by lava, but he doesn't need a huge distance from lava, just further forward on the block,
// away from the lava." So where the fight stands (no step), the bot stands on its block on the side away from the lava beside it:
// the block's middle moved FORWARD_SHIFT away from the lava's sides (a side 1, a corner half), the middle itself where the lava
// lies all round (a bridge one wide), never nearer an edge than the body's half width.

/** 17h: how far from its block's middle the stand moves away from the lava (to 0.3 of the side away from it: the body against it). */
export const FORWARD_SHIFT = 0.2;
/** 17h: a column beside open this deep down to lava is the lava's side (a push over it lands in the lava). */
const LAVA_BELOW = 21;
/** 17h: the stand is walked to when the body is this far from it, and let be within FORWARD_NEAR. */
const FORWARD_FAR = 0.15;
export const FORWARD_NEAR = 0.08;

/** 17h: whether a push over the column beside at (x, z) lands in lava or fire: open from the feet's level down to it within LAVA_BELOW. Pure. */
export function lavaSideAt(lookup: CubeLookup, x: number, feetY: number, z: number): boolean {
  for (let k = 0; k <= LAVA_BELOW; k++) {
    const b = lookup(x, feetY - k, z);
    if (!b) return false;
    if (b.name === "lava" || b.name === "fire" || b.name === "soul_fire") return true;
    if (b.boundingBox === "block") return false;
  }
  return false;
}

/**
 * 17h: the point on the bot's block away from the lava beside it (pure, for the tests): the block it stands on (the cell its
 * middle is over, else the one its box rests on nearest its middle), and along each axis with the lava's side (lavaSideAt) on one
 * hand FORWARD_SHIFT from the block's middle away from it (0.3 from the far side: the body against it), on both hands the middle;
 * an axis with no lava's side keeps the body's own place (no walk sideways: 16v's stand drill, where the cell's lava lay north
 * only, went into the pool more often when the walk also centred the body across). The corners count only where no side is the
 * lava's. Null with no lava beside or no block under the body.
 */
export function forwardOnBlock(lookup: CubeLookup, me: { x: number; y: number; z: number }): { x: number; z: number; why: string } | null {
  const feetY = Math.floor(me.y + 0.2);
  const holds = (x: number, z: number): boolean => lookup(x, feetY - 1, z)?.boundingBox === "block" && lookup(x, feetY, z)?.boundingBox === "empty";
  let cell: { x: number; z: number } | null = holds(Math.floor(me.x), Math.floor(me.z)) ? { x: Math.floor(me.x), z: Math.floor(me.z) } : null;
  if (!cell) {
    let best = Infinity;
    for (const x of new Set([Math.floor(me.x - 0.3), Math.floor(me.x + 0.3)])) {
      for (const z of new Set([Math.floor(me.z - 0.3), Math.floor(me.z + 0.3)])) {
        const d = Math.hypot(x + 0.5 - me.x, z + 0.5 - me.z);
        if (holds(x, z) && d < best) {
          best = d;
          cell = { x, z };
        }
      }
    }
  }
  if (!cell) return null;
  const c = cell;
  const lava = (dx: number, dz: number): boolean => lavaSideAt(lookup, c.x + dx, feetY, c.z + dz);
  const west = lava(-1, 0);
  const east = lava(1, 0);
  const north = lava(0, -1);
  const south = lava(0, 1);
  const sides = [west && "west", east && "east", north && "north", south && "south"].filter((x): x is string => !!x);
  // Along one axis: on both hands the middle, on one hand FORWARD_SHIFT from it away, on neither the body's own place.
  const along = (lo: number, minus: boolean, plus: boolean, now: number): number => (minus && plus ? lo + 0.5 : minus ? lo + 0.5 + FORWARD_SHIFT : plus ? lo + 0.5 - FORWARD_SHIFT : now);
  if (sides.length > 0) return { x: along(c.x, west, east, me.x), z: along(c.z, north, south, me.z), why: `lava beside ${sides.join(", ")}` };
  const nw = lava(-1, -1);
  const ne = lava(1, -1);
  const sw = lava(-1, 1);
  const se = lava(1, 1);
  if (!nw && !ne && !sw && !se) return null;
  return { x: along(c.x, nw || sw, ne || se, me.x), z: along(c.z, nw || ne, sw || se, me.z), why: "lava beside at the corners" };
}

/**
 * 17h: whether the walk from `from` to `to` takes the body into a cube's touch it is out of (5x's rule above the stand: the walk
 * forward waits then; within a touch already, the stand is walked to). Pure.
 */
export function intoATouch(cubes: ReadonlyArray<CubeSeen>, from: { x: number; z: number }, to: { x: number; z: number }): boolean {
  return cubes.some((c) => {
    const touch = touchRadius(c.size) + (c.airborne && c.size >= BIG_CUBE ? 1 : 0);
    return Math.hypot(to.x - c.x, to.z - c.z) < touch && Math.hypot(from.x - c.x, from.z - c.z) >= touch;
  });
}

// ---- 18c, the owner's word (2026-12-03): a cube's blow by the lava ------------------------------------------------------------
// 17h (docs/phases/17h.md) measured on the two deaths' places (z17c-s3's nook over a lava pool, z17a-s1's one-wide bridge over the
// lava sea) that a cube's blow carries the bot about 2 blocks (a medium 1.65 to 2.25 across, a big one 1.62 to 2.57), more than
// any place on a one-cell stand keeps from the lava. The owner, asked: "against big cubes the bot should keep 2-3 blocks'
// distance from the lava, and yes, when he stands at an edge and a medium cube's blow would send him into lava, he should raise
// the shield when there is no way out". So (docs/phases/18c.md):
// - a big cube: the fight's steps keep CUBE_LAVA_KEEP of floor between the bot and the lava along the cube's way (from where it
//   is through the bot) where a step gets there (chooseCubeStep: a stand short of it costs BIG_KEEP_WEIGHT a block; 10z's
//   push-clear stand of the other mobs' fights, fightEdge.ts, here in the cubes' own steps); where none does, as before;
// - a medium cube within MEDIUM_SHIELD_LEAD of its touch, up to the feet's level or in a leap, whose blow carries the bot into the
//   lava from where the step leaves it (no way off that edge): the shield up toward it while the sword waits (its charge, counted
//   from the fight's own equip too, or the cube out of reach), down only for the strike (a medium dies of one charged hit), up
//   again at once after: the owner's melee rule, up until the strike, then strike. (Not until a blow on the shield: 17h's shield drill had the run's blow on the raised
//   shield, kept off 4 of 4, and then the cube in the pool below the floor's level within its touch across for 6 s with no second
//   one: a cube's attack box grows sideways only, so one below the floor's level strikes no one on the floor; the sword would wait
//   for ever. A medium cube's blow comes in its leap up to the bot's level, z17c-s3's at (55.2, 32.2).)
// The lava only, as 17h's lavaSideAt: a drop with no lava under it is 7b's and 10v's (fightEdge.ts).
// Not the cube in the lava (unseen, its first blow before any fight: the owner dropped that question).

/** 18c: the floor a cube's blow may need along its way before the lava (17h's pushes 1.6 to 2.6 across; the owner's 2 to 3). */
export const CUBE_LAVA_KEEP = 3;
/** 18c: a big cube's stand costs this much (chooseCubeStep's score) a block of floor short of CUBE_LAVA_KEEP along its way. */
export const BIG_KEEP_WEIGHT = 1.2;
/** 18c: a medium cube's size; the shield for one comes up within this of its touch (where the reflex begins the fight, 2 past it). */
export const MEDIUM_CUBE = 2;
export const MEDIUM_SHIELD_LEAD = 2;
/** 18c: a cube's box is this tall a size (reachRadius's height). */
const CUBE_HEIGHT = 0.52;

/**
 * 18c: how far along the way of a cube's blow (from `from` through `feet`, across) its push meets the lava: every half block up to
 * `keep`, a block at the feet's level stops the push (null); lava or fire at the feet's level, or a column open from the feet's
 * level down to lava (lavaSideAt), is the lava (that distance); a floor goes on; a drop with no lava under it ends the look (null:
 * not the lava, 7b's and 10v's). Null with no way (the cube on the feet) or no lava within `keep`. Pure.
 */
export function lavaAlongBlow(lookup: CubeLookup, feet: { x: number; y: number; z: number }, from: { x: number; z: number }, keep = CUBE_LAVA_KEEP): number | null {
  const wx = feet.x - from.x;
  const wz = feet.z - from.z;
  const len = Math.hypot(wx, wz);
  if (len < 1e-6) return null;
  const feetY = Math.floor(feet.y + 0.2);
  for (let d = 0.5; d <= keep + 1e-9; d += 0.5) {
    const x = Math.floor(feet.x + (wx / len) * d);
    const z = Math.floor(feet.z + (wz / len) * d);
    const at = lookup(x, feetY, z);
    if (!at) return null;
    if (at.name === "lava" || at.name === "fire" || at.name === "soul_fire") return d;
    if (at.boundingBox === "block") return null;
    if (lookup(x, feetY - 1, z)?.boundingBox === "block") continue;
    return lavaSideAt(lookup, x, feetY, z) ? d : null;
  }
  return null;
}

/** 18c: the blocks of floor a stand at `feet` is short of CUBE_LAVA_KEEP along a cube's way (lavaAlongBlow; 0 with no lava within it). Pure. */
export function bigKeepShort(lookup: CubeLookup, feet: { x: number; y: number; z: number }, cube: { x: number; z: number }): number {
  const d = lavaAlongBlow(lookup, feet, cube);
  return d === null ? 0 : CUBE_LAVA_KEEP + 0.5 - d;
}

/**
 * 18c: whether the shield comes up toward this medium cube (pure, for the tests): a medium one (MEDIUM_CUBE) within
 * MEDIUM_SHIELD_LEAD of its touch of `me`, up to the feet's level (its box's top at the feet or over them: its attack box grows
 * sideways only, so one lower strikes no one on the floor) or in a leap, whose blow from where it is through `after` (where the
 * step leaves the body: `me` with none) meets the lava within CUBE_LAVA_KEEP (lavaAlongBlow).
 */
export function mediumShieldFor(lookup: CubeLookup, me: { x: number; y: number; z: number }, after: { x: number; z: number }, cube: CubeSeen): boolean {
  if (cube.size !== MEDIUM_CUBE) return false;
  if (Math.hypot(cube.x - me.x, cube.z - me.z) - touchRadius(cube.size) >= MEDIUM_SHIELD_LEAD) return false;
  if (!cube.airborne && cube.y + CUBE_HEIGHT * cube.size < me.y - 0.1) return false;
  return lavaAlongBlow(lookup, { x: after.x, y: me.y, z: after.z }, cube) !== null;
}

/** The movement keys for a step `dx, dz` with the bot facing `yaw` (mineflayer's: 0 north, forward (-sin, -cos)). */
export function keysFor(yaw: number, dx: number, dz: number): { forward: boolean; back: boolean; left: boolean; right: boolean } {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const ahead = dx * fx + dz * fz;
  const right = dx * -fz + dz * fx;
  return { forward: ahead > 0.38, back: ahead < -0.38, right: right > 0.38, left: right < -0.38 };
}

/**
 * The shield against a big cube's touch when the step cannot get the bot out of it (cornered, or its
 * leap coming in): up facing it, the sword waits until the shield has thrown it back into the band.
 * On: the server showed a raised shield facing a big cube blocks its touch (5x, cubeFight.itest's
 * measurement: 15 s with the cube on the bot, the shield up 18 touches and 4.3 lost, down 31 touches).
 */
export const cubeKnobs = { shield: true };

/** 17h (docs/phases/17h.md): the stand on its block away from the lava's edge in a cube fight; off: the line (5x's cells only). */
export const cubeStandKnobs = { forward: true };

/**
 * 18c (docs/phases/18c.md, the owner's word): `bigKeep`, a big cube's fight keeps CUBE_LAVA_KEEP of floor between the bot and the
 * lava along its way where a step gets there (chooseCubeStep); `mediumShield`, the shield up toward a medium cube whose blow carries
 * the bot into the lava with no step off that edge, down only for the strike (fightCubes). Off: the line (17h's).
 */
export const cubeLavaKnobs = { bigKeep: true, mediumShield: true };

/** After a big or medium cube's death its splits appear when the death ends (20 ticks): waited for this long. */
const SPLIT_WAIT_MS = 1800;

/** The sword's wait between hits at a cube of this size: a small one dies of any hit, a medium of a hit 85 % charged, a big one wants the full charge. */
function cooldownFor(size: number): number {
  return size <= 1 ? 250 : size <= 2 ? 560 : 650;
}

export interface CubeFightResult {
  killed: number;
  bySize: Record<string, number>;
  hits: number;
  lost: number;
  steps: number;
  text: string;
}

/** The cubes about the bot that can reach it: within `range`, in sight or in reach. */
export function cubesNear(bot: Bot, range: number): Entity[] {
  const me = bot.entity.position;
  return Object.values(bot.entities).filter((e) => {
    if (!e.name || !CUBES.has(e.name) || !e.position || isDead(bot, e) || deathOf(bot, e.id)) return false;
    if (e.position.distanceTo(me) > range) return false;
    return entityInReach(bot, e).ok || entityInSight(bot, e);
  });
}

const SIZE_NAME: Record<number, string> = { 1: "small", 2: "medium", 4: "big" };

/**
 * Fights the magma cubes about the bot to the end (5x): each tick the step that keeps it out of
 * every cube's touch and in reach of the one to strike, off lava and drops; the sword at the cube in
 * reach that is nearest its touch (smaller first), as soon as its charge kills it; the splits after
 * the big one. The shield only while a shot comes at the bot (guardStep). Until no cube within 8 can
 * reach the bot, or `maxMs`. `first`: a cube to strike first when in reach (a program's target).
 * 12o (smallCubes.ts): `letBe`, the cubes the fight leaves alone (the reflex's: a small one that has not just struck the
 * bot): not struck, not waited for, the fight ends with none but those left; its steps keep out of their touch all the same.
 */
export async function fightCubes(ctx: ActionContext, options: { weapon?: string | null; maxMs?: number; first?: number; range?: number; letBe?: (cube: Entity) => boolean } = {}): Promise<CubeFightResult> {
  const { bot } = ctx;
  const maxMs = options.maxMs ?? 40000;
  const range = options.range ?? 8;
  const letBe = options.letBe;
  const start = Date.now();
  const from = bot.health;
  stopNavigation(bot);
  const weapon = options.weapon ?? null;
  /** 18c: when the fight put the sword in the hand (its charge begins there): the strike at a medium cube by the lava waits for it. */
  let equippedAt = 0;
  if (weapon && bot.heldItem?.name !== weapon) {
    const item = bot.inventory.items().find((i) => i.name === weapon);
    if (item) {
      await bot.equip(item, "hand").catch(() => undefined);
      equippedAt = Date.now();
    }
  }
  const lookup: CubeLookup = (x, y, z) => bot.blockAt(new Vec3(x, y, z)) as { name: string; boundingBox: string } | null;
  const killedIds = new Set<number>();
  const bySize: Record<string, number> = {};
  const struckAt = new Map<number, number>();
  /** Each struck cube's size when struck (it is gone at its death). */
  const struckSize = new Map<number, number>();
  let lastSwing = 0;
  let hits = 0;
  let steps = 0;
  let raised = false;
  let shieldUps = 0;
  /** 18c: the medium cubes the shield came up toward (once each in the trace). */
  const mediumShielded = new Set<number>();
  let movingWay = "";
  let quietSince = 0;
  /** When a cube of size 2 or more last died: its splits come at the end of its death (20 ticks), so the fight waits for them. */
  let splitDue = 0;
  const lastY = new Map<number, { y: number; t: number }>();
  const onHurt = (): void => {
    hits += 1;
  };
  const hurtListener = (entity: Entity): void => {
    if (entity === bot.entity) onHurt();
  };
  bot.on("entityHurt", hurtListener);
  const clearKeys = (): void => {
    for (const k of ["forward", "back", "left", "right", "sprint"] as const) bot.setControlState(k, false);
  };
  try {
    ctx.activity.fighting = true;
    while (Date.now() - start < maxMs) {
      if (ctx.signal.aborted) break;
      const me = bot.entity.position;
      const near = cubesNear(bot, range + 2);
      // The ones killed since: counted by size.
      for (const id of [...struckAt.keys()]) {
        const e = bot.entities[id];
        if ((!e || isDead(bot, e) || deathOf(bot, id)) && !killedIds.has(id)) {
          killedIds.add(id);
          const size = SIZE_NAME[struckSize.get(id) ?? 4] ?? "big";
          bySize[size] = (bySize[size] ?? 0) + 1;
          // 12o: with the small ones let be, only a big one's splits (mediums) are waited for.
          if ((struckSize.get(id) ?? 4) >= (letBe ? BIG_CUBE : 2)) splitDue = Date.now();
        }
      }
      const within = near.filter((e) => e.position.distanceTo(me) <= range);
      // 12o: the ones fought (all but those let be); the steps keep out of every one's touch.
      const fought = letBe ? within.filter((e) => !letBe(e)) : within;
      if (fought.length === 0) {
        quietSince ||= Date.now();
        // A big or medium one just killed: its splits come out when its death ends (a second).
        if (Date.now() - quietSince > 600 && Date.now() - splitDue > SPLIT_WAIT_MS) break;
        clearKeys();
        await sleep(ctx, 50);
        continue;
      }
      quietSince = 0;
      const seen: CubeSeen[] = within.map((e) => {
        const before = lastY.get(e.id);
        const airborne = !!before && Math.abs(e.position.y - before.y) > 0.05 && Date.now() - before.t < 400;
        lastY.set(e.id, { y: e.position.y, t: Date.now() });
        return { id: e.id, x: e.position.x, y: e.position.y, z: e.position.z, size: cubeSize(e), airborne };
      });
      // The one to strike: in reach, nearest its touch (the one about to hurt), smaller first; else the nearest.
      const inReach = fought.filter((e) => entityInReach(bot, e).ok);
      const margin = (e: Entity): number => Math.hypot(e.position.x - me.x, e.position.z - me.z) - touchRadius(cubeSize(e));
      inReach.sort((a, b) => (a.id === options.first ? -1 : b.id === options.first ? 1 : 0) || margin(a) - margin(b) || cubeSize(a) - cubeSize(b));
      const strikeAt = inReach[0];
      const aim = strikeAt ?? [...fought].sort((a, b) => margin(a) - margin(b))[0];
      const target = seen.find((c) => c.id === aim.id) ?? null;
      // A shot coming: the shield up for it, the sword waits (the user's rule for shooters, 5j).
      // 18c: the shield the fight holds up toward a medium cube by the lava is the guard's for the shot (guardStep leaves a hand in
      // use alone): down here, up toward the shot in guardStep, as on the line where it was down.
      if (raised && !within.some((e) => margin(e) < 0.4) && shieldInOffHand(bot) && shotComing(bot)) {
        bot.deactivateItem();
        raised = false;
      }
      if (!within.some((e) => margin(e) < 0.4) && guardStep(bot)) {
        clearKeys();
        await sleep(ctx, 50);
        continue;
      }
      endGuard(bot);
      // Face the cube to strike (or the nearest), and step.
      const reach = strikeAt ? entityInReach(bot, strikeAt) : null;
      await bot.lookAt(reach?.ok ? reach.point : aim.position.offset(0, 0.26 * cubeSize(aim), 0), true);
      const step = chooseCubeStep(lookup, me, seen, target);
      // 17h: no step: the stand on its block away from the lava beside it (the owner's word), walked to on the ground (not into a
      // cube's touch the body is out of), the keys let go where the way left is what the body coasts (its speed now and the
      // ground's 0.546 a tick).
      const standAt = !step && cubeStandKnobs.forward && bot.entity.onGround ? forwardOnBlock(lookup, me) : null;
      const forward = standAt && !intoATouch(seen, me, standAt) ? standAt : null;
      const forwardLeft = forward ? Math.hypot(forward.x - me.x, forward.z - me.z) : 0;
      const coast = Math.hypot(bot.entity.velocity.x, bot.entity.velocity.z) * 2.2;
      const walkForward = !!forward && forwardLeft > (movingWay === "forward" ? FORWARD_NEAR + coast : FORWARD_FAR);
      // A big one on the bot (or leaping in) that the step does not get out of: the shield, when on.
      const after = step ? { x: me.x + step.dx * 0.9, z: me.z + step.dz * 0.9 } : { x: me.x, z: me.z };
      const bigOnIt = cubeKnobs.shield && shieldInOffHand(bot)
        ? within.find((e) => {
            const c = seen.find((x) => x.id === e.id);
            if (!c || c.size < BIG_CUBE) return false;
            const reachIn = margin(e) < (c.airborne ? 1 : 0.3);
            return reachIn && Math.hypot(after.x - e.position.x, after.z - e.position.z) < touchRadius(c.size) + 0.2;
          })
        : undefined;
      // 18c: a medium one within its lead whose blow carries the bot into the lava from where the step leaves it: the shield up
      // toward it while the sword waits (its charge, from the fight's equip too; or no cube in reach), down only for the strike.
      const mediumAtEdge = !bigOnIt && cubeLavaKnobs.mediumShield && shieldInOffHand(bot)
        ? within.find((e) => {
            const c = seen.find((x) => x.id === e.id);
            return !!c && mediumShieldFor(lookup, me, after, c);
          })
        : undefined;
      const strikeReady = !!strikeAt && Date.now() - Math.max(lastSwing, mediumAtEdge ? equippedAt : 0) >= cooldownFor(cubeSize(strikeAt));
      if (bigOnIt) {
        await bot.lookAt(bigOnIt.position.offset(0, 0.26 * cubeSize(bigOnIt), 0), true);
        if (!raised) {
          bot.activateItem(true);
          raised = true;
          shieldUps += 1;
        }
      } else if (mediumAtEdge && !strikeReady) {
        await bot.lookAt(mediumAtEdge.position.offset(0, 0.26 * MEDIUM_CUBE, 0), true);
        if (!mediumShielded.has(mediumAtEdge.id)) {
          mediumShielded.add(mediumAtEdge.id);
          const way = lavaAlongBlow(lookup, { x: after.x, y: me.y, z: after.z }, mediumAtEdge.position);
          bot.emit("cube_shield" as never, `the shield up toward a medium cube by the lava (its blow from ${mediumAtEdge.position.x.toFixed(2)},${mediumAtEdge.position.z.toFixed(2)} meets the lava ${way ?? "?"} along its way, ${Math.hypot(mediumAtEdge.position.x - me.x, mediumAtEdge.position.z - me.z).toFixed(2)} off): at ${me.x.toFixed(2)},${me.z.toFixed(2)}${step ? ", stepping" : ""}` as never);
        }
        if (!raised) {
          bot.activateItem(true);
          raised = true;
        }
      } else if (raised) {
        bot.deactivateItem();
        raised = false;
      }
      if (step) {
        const keys = keysFor(bot.entity.yaw, step.dx, step.dz);
        const way = `${step.dx},${step.dz}`;
        if (way !== movingWay) steps += 1;
        movingWay = way;
        bot.setControlState("sprint", false);
        bot.setControlState("forward", keys.forward);
        bot.setControlState("back", keys.back);
        bot.setControlState("left", keys.left);
        bot.setControlState("right", keys.right);
      } else if (forward && walkForward) {
        if (movingWay !== "forward") {
          bot.emit("cube_stand" as never, `forward on its block away from the lava (${forward.why}): from ${me.x.toFixed(2)},${me.z.toFixed(2)} to ${forward.x.toFixed(2)},${forward.z.toFixed(2)}` as never);
        }
        movingWay = "forward";
        const keys = keysFor(bot.entity.yaw, (forward.x - me.x) / forwardLeft, (forward.z - me.z) / forwardLeft);
        bot.setControlState("sprint", false);
        bot.setControlState("forward", keys.forward);
        bot.setControlState("back", keys.back);
        bot.setControlState("left", keys.left);
        bot.setControlState("right", keys.right);
      } else {
        movingWay = "";
        clearKeys();
      }
      if (!bigOnIt && strikeAt && strikeReady) {
        if (shieldInOffHand(bot) && bot.usingHeldItem) bot.deactivateItem();
        if (strike(bot, strikeAt)) {
          lastSwing = Date.now();
          struckAt.set(strikeAt.id, Date.now());
          struckSize.set(strikeAt.id, cubeSize(strikeAt));
        }
      }
      await sleep(ctx, 50);
    }
  } finally {
    bot.removeListener("entityHurt", hurtListener);
    if (raised) bot.deactivateItem();
    clearKeys();
    letGoOfJump(bot);
    ctx.activity.fighting = false;
  }
  // The last kills (the body lies a moment).
  for (const id of struckAt.keys()) {
    const e = bot.entities[id];
    if (!killedIds.has(id) && (!e || isDead(bot, e) || deathOf(bot, id))) {
      killedIds.add(id);
      const size = SIZE_NAME[struckSize.get(id) ?? 4] ?? "big";
      bySize[size] = (bySize[size] ?? 0) + 1;
    }
  }
  const leftAll = cubesNear(bot, range);
  const left = letBe ? leftAll.filter((e) => !letBe(e)).length : leftAll.length;
  const spared = leftAll.length - left;
  const lost = Math.max(0, Math.round((from - bot.health) * 10) / 10);
  const sizes = Object.entries(bySize).map(([k, n]) => `${n} ${k}`).join(", ");
  const text = `killed ${killedIds.size} magma cube${killedIds.size === 1 ? "" : "s"}${sizes ? ` (${sizes})` : ""}, kept out of their touch (${steps} steps${shieldUps ? `, the shield up ${shieldUps} times against a big one` : ""}), ${hits} hits taken, health ${Math.round(from)} to ${Math.round(bot.health)}; ${left === 0 ? `none left within ${range}` : `${left} still within ${range}`}${spared > 0 ? ` (${spared} small let be)` : ""}`;
  return { killed: killedIds.size, bySize, hits, lost, steps, text };
}


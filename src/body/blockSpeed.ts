import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";

/**
 * 16s: the block's speed factor as 1.21.11 applies it (docs/phases/16s.md). The owner's word of 2026-12-02, translated: "the
 * bot does not get slower when sprinting on soul sand, which would be normal? Look up the reason briefly and put it in a round
 * of its own if something is wrong." Watching, it did not slow down at all: prismarine-physics (the copy mineflayer loads,
 * 1.11.1) applies soul sand's and honey's 0.4 only for the versions its features.json names, `velocityBlocksOnTop` 1.15 to
 * 1.20 and `velocityBlocksOnCollision` 1.8 to 1.14: for 1.21.11 neither, so the bot walked and sprinted at full pace on soul
 * sand and honey (the server takes the moves: it checks no speed that low). No player can (AGENTS.md: only what a survival
 * player can do). And even where prismarine applies it, it reads the block at floor(y) - 1 (`entity.pos.floored().offset(0,
 * -0.5, 0)`): on soul sand, whose top is 0.875, that is the block under the soul sand.
 *
 * The game, 1.21.11:
 * - In a body's move, after the collision and the block effects, the speed across (x and z) is multiplied by the block's speed
 *   factor; the y untouched. The move's own length is not scaled: the factor takes the speed the next tick starts with (then
 *   the ground's or the air's friction, as prismarine has it after its move).
 * - The block's speed factor: the block at the feet (the floor of the position): water and a bubble column give their own (1);
 *   a factor not 1 is the factor; else the block 0.500001 under the feet in the supporting block's column (the supporting block
 *   is set in the move on the ground: of the blocks whose collision meets the box 1e-6 under the feet the one whose middle is
 *   nearest the position, ties to the higher y, z, x; none found, the box where the move began); no supporting block (in the
 *   air), the position's own column there. So in a jump off soul sand the factor holds while the feet are within half a block
 *   over it.
 * - A living body's: that factor moved toward 1 by its movement_efficiency (0 to 1, synced to the client), the factor plus
 *   (1 - the factor) times it; the attribute is what Soul Speed gives on soul_speed_blocks (soul sand, soul soil: +1, and
 *   movement_speed +0.0405 + 0.0105 a level). A player's: 1 while flying or gliding (an elytra).
 * - The factors: soul_sand 0.4, honey_block 0.4; no other block has one, and nothing else changes them. Soul soil 1.
 *   (honey_block's jump factor 0.5: not here, docs/phases/16s.md.)
 * And an open trapdoor over a ladder facing its way is climbable: still in 1.21.11, while prismarine's `climbableTrapdoor`
 * stops at 1.20.
 *
 * Where: bot.physics.simulatePlayer wrapped per bot (as useSlow.ts, 15l), so mineflayer's tick and every preview the body runs
 * on it (the lava guard's ways, nav's previews, the fall reflex's, mineflayer-pathfinder's own jump checks) move alike. After
 * prismarine's tick the speed across times the factor read at the position the tick ended at: prismarine's ground and air
 * branches multiply the speed after their move by the friction alone, so scaling it after the tick is the game's order
 * exactly. The trapdoor: the world the tick reads gives an open trapdoor over a ladder facing its way as a ladder's kind
 * (its shape and state kept), which prismarine's own ladder rule then climbs.
 *
 * 16w (docs/phases/16w.md): the same view gives the rest of 1.21.11's #climbable (weeping, twisting and cave vines with their
 * plants: CLIMBABLE_ADDED) as a ladder's kind; prismarine climbed only ladder, vine and scaffolding, at no version, so in the
 * Nether's forests the bot passed through the vines at full pace and fell through them as through air (`vines`).
 *
 * Off (`on` false, `trapdoor` false, `vines` false): the line's movement, unchanged. BLOCK_SPEED=off starts a process with `on`
 * false, BLOCK_CLIMB=off with `vines` false (any drill's line arm).
 */
export const blockSpeedKnobs = {
  /** The block's speed factor (soul sand, honey 0.4) as 1.21.11 applies it. */
  on: (process.env.BLOCK_SPEED ?? "on").trim().toLowerCase() !== "off",
  /** An open trapdoor over a ladder facing its way climbable, as 1.21.11 has it. */
  trapdoor: true,
  /**
   * 16w (docs/phases/16w.md): the rest of 1.21.11's #climbable climbed (CLIMBABLE_ADDED: the Nether's weeping and twisting
   * vines, the caves' cave vines; prismarine climbs only ladder, vine and scaffolding). BLOCK_CLIMB=off starts a process with
   * it off (the line arm).
   */
  vines: (process.env.BLOCK_CLIMB ?? "on").trim().toLowerCase() !== "off"
};

/**
 * 16w: what 1.21.11's #climbable holds beyond prismarine's ladder, vine and scaffolding (the block tag climbable: ladder, vine,
 * scaffolding, weeping_vines and its plant, twisting_vines and its plant, cave_vines and its plant). The game asks the tag at
 * the feet's cell; in one the speed across is held to 0.15 a tick each way and the fall to 0.15 a tick (none sneaking), the
 * fall's distance reset, and a wall ahead or the jump key climbs at 0.2: prismarine's ladder rule, which these now get.
 */
export const CLIMBABLE_ADDED: readonly string[] = ["weeping_vines", "weeping_vines_plant", "twisting_vines", "twisting_vines_plant", "cave_vines", "cave_vines_plant"];

/** The blocks whose speed factor is not 1 in 1.21.11. */
export const SPEED_FACTORS: Readonly<Record<string, number>> = { soul_sand: 0.4, honey_block: 0.4 };
/** At the feet these give their own factor, 1, whatever is under them. */
const OWN_FACTOR = new Set(["water", "bubble_column"]);
/** The player's box, half its width (prismarine's playerHalfWidth). */
const HALF_WIDTH = 0.3;
/** How deep under the feet the supporting block is looked for. */
const SUPPORT_DEPTH = 1e-6;
/** How far under the feet, in the supporting block's column, the block that sets the speed lies. */
const BELOW = 0.500001;
/** A box within this of a face touches it, an overlap smaller than this is none (physicsFix.ts's tolerance). */
const EPS = 1e-7;

export interface SpeedBlock {
  name?: string;
  /** The collision boxes in the cell, [x0, y0, z0, x1, y1, z1] (prismarine-block). */
  shapes?: ReadonlyArray<ReadonlyArray<number>>;
}
export type SpeedWorld = { getBlock: (p: Vec3) => SpeedBlock | null | undefined };
type XZ = { x: number; z: number };
type XYZ = XZ & { y: number };

/** A block's own speed factor (1 for any block but soul sand and honey). */
export function speedFactorOf(block: SpeedBlock | null | undefined): number {
  return (block?.name !== undefined ? SPEED_FACTORS[block.name] : undefined) ?? 1;
}

/** The game's order of two cells in a tie: y, then z, then x. */
function compareCells(a: XYZ, b: XYZ): number {
  return a.y !== b.y ? a.y - b.y : a.z !== b.z ? a.z - b.z : a.x - b.x;
}

/** The supporting block in the box under the feet with its middle across at (cx, cz); the distance is from the position. */
function supportIn(world: SpeedWorld, pos: XYZ, cx: number, cz: number): Vec3 | null {
  const minX = cx - HALF_WIDTH;
  const maxX = cx + HALF_WIDTH;
  const minZ = cz - HALF_WIDTH;
  const maxZ = cz + HALF_WIDTH;
  const minY = pos.y - SUPPORT_DEPTH;
  const maxY = pos.y;
  let best: Vec3 | null = null;
  let bestD = Infinity;
  // A cell lower too: a block whose collision rises over its cell (a fence, a wall: 1.5).
  for (let y = Math.floor(minY) - 1; y <= Math.floor(maxY); y++) {
    for (let z = Math.floor(minZ); z <= Math.floor(maxZ); z++) {
      for (let x = Math.floor(minX); x <= Math.floor(maxX); x++) {
        const shapes = world.getBlock(new Vec3(x, y, z))?.shapes;
        if (!shapes?.length) continue;
        const meets = shapes.some((s) => x + s[3] > minX + EPS && x + s[0] < maxX - EPS && z + s[5] > minZ + EPS && z + s[2] < maxZ - EPS && y + s[4] > minY + EPS && y + s[1] < maxY - EPS);
        if (!meets) continue;
        const d = (x + 0.5 - pos.x) ** 2 + (y + 0.5 - pos.y) ** 2 + (z + 0.5 - pos.z) ** 2;
        const cell = { x, y, z };
        if (d < bestD || (d === bestD && best !== null && compareCells(best, cell) < 0)) {
          best = new Vec3(x, y, z);
          bestD = d;
        }
      }
    }
  }
  return best;
}

/**
 * The supporting block of a body standing with its feet at `pos`, as the game finds it:
 * of the blocks whose collision meets the box 1e-6 under the feet, the one whose middle is nearest the position (a tie to the
 * higher y, then z, then x); none, then the same in the box where the move began (`move` across taken back); else null. (The
 * game keeps "none" from the tick before while the body stands on no block, on an entity: not followed here.)
 */
export function supportingBlock(world: SpeedWorld, pos: XYZ, move?: XZ | null): Vec3 | null {
  const found = supportIn(world, pos, pos.x, pos.z);
  if (found || !move || (move.x === 0 && move.z === 0)) return found;
  return supportIn(world, pos, pos.x - move.x, pos.z - move.z);
}

export interface SpeedState {
  /** The feet where the tick's move ended. */
  pos: XYZ;
  onGround: boolean;
  /** The move of the tick across (its end less its start): the supporting block's second look. */
  move?: XZ | null;
  /** The movement_efficiency attribute, 0 to 1 (Soul Speed on soul sand and soil: 1). */
  efficiency?: number;
  /** Gliding (an elytra) or flying: 1. */
  gliding?: boolean;
}

/** Whether a factor other than 1 can be met at all: a factor block at the feet or under one of the box's columns. */
function factorNear(world: SpeedWorld, pos: XYZ, move: XZ | null | undefined): boolean {
  const ys = [Math.floor(pos.y), Math.floor(pos.y - BELOW)];
  const centres: XZ[] = [{ x: pos.x, z: pos.z }];
  if (move && (move.x !== 0 || move.z !== 0)) centres.push({ x: pos.x - move.x, z: pos.z - move.z });
  const seen = new Set<string>();
  for (const c of centres) {
    for (let z = Math.floor(c.z - HALF_WIDTH); z <= Math.floor(c.z + HALF_WIDTH); z++) {
      for (let x = Math.floor(c.x - HALF_WIDTH); x <= Math.floor(c.x + HALF_WIDTH); x++) {
        const key = `${x},${z}`;
        if (seen.has(key)) continue;
        seen.add(key);
        for (const y of ys) if (speedFactorOf(world.getBlock(new Vec3(x, y, z))) !== 1) return true;
      }
    }
  }
  return false;
}

/**
 * The factor the speed across is multiplied by after a tick's move (a player's, 1.21.11): 1 gliding; the block at the feet
 * (water and a bubble column their own 1; a factor not 1 that one), else the block at floor(y - 0.500001) in the supporting
 * block's column (the position's own column with none, in the air); then moved toward 1 by movement_efficiency e (f plus e
 * times (1 - f)). As a float, as the game has it.
 */
export function floorSpeedFactor(world: SpeedWorld, s: SpeedState): number {
  if (s.gliding) return 1;
  if (!factorNear(world, s.pos, s.move)) return 1;
  const feet = world.getBlock(new Vec3(Math.floor(s.pos.x), Math.floor(s.pos.y), Math.floor(s.pos.z)));
  let f = speedFactorOf(feet);
  if (f === 1 && !(feet?.name !== undefined && OWN_FACTOR.has(feet.name))) {
    // A wall or a fence gate as the supporting block gives its own cell (the game's rule): with its collision 1.5 high that is
    // floor(y - 0.500001) in its column already.
    const support = s.onGround ? supportingBlock(world, s.pos, s.move) : null;
    const below = support ? new Vec3(support.x, Math.floor(s.pos.y - BELOW), support.z) : new Vec3(Math.floor(s.pos.x), Math.floor(s.pos.y - BELOW), Math.floor(s.pos.z));
    f = speedFactorOf(world.getBlock(below));
  }
  if (f === 1) return 1;
  const e = Math.min(1, Math.max(0, s.efficiency ?? 0));
  return Math.fround(f + e * (1 - f));
}

type Modifier = { amount?: number; operation?: number };
type Attribute = { value?: number; modifiers?: Modifier[] };

/**
 * The movement_efficiency attribute as the server sent it (mineflayer keeps it by the protocol's key: "movement_efficiency"
 * on 1.21.11), its modifiers applied as the game does (add_value, add_multiplied_base, add_multiplied_total), 0 to 1.
 */
export function movementEfficiency(attributes: Record<string, Attribute | undefined> | null | undefined): number {
  const a = attributes?.movement_efficiency ?? attributes?.["minecraft:movement_efficiency"];
  if (!a || typeof a.value !== "number") return 0;
  const mods = a.modifiers ?? [];
  let base = a.value;
  for (const m of mods) if (m.operation === 0) base += m.amount ?? 0;
  let v = base;
  for (const m of mods) if (m.operation === 1) v += base * (m.amount ?? 0);
  for (const m of mods) if (m.operation === 2) v *= 1 + (m.amount ?? 0);
  return Math.min(1, Math.max(0, v));
}

type ClimbBlock = SpeedBlock & { type?: number; getProperties?: () => Record<string, unknown> };
type ClimbWorld = { getBlock: (p: Vec3) => ClimbBlock | null | undefined };

/** Whether an open trapdoor over a ladder facing its way is climbable (as 1.21.11 has it). */
export function climbableTrapdoor(trapdoor: ClimbBlock | null | undefined, below: ClimbBlock | null | undefined): boolean {
  if (!trapdoor?.name?.endsWith("_trapdoor") || below?.name !== "ladder") return false;
  const p = trapdoor.getProperties?.();
  return p?.open === true && p.facing !== undefined && p.facing === below.getProperties?.().facing;
}

/**
 * The world as the physics reads it with 1.21.11's climbable trapdoor and (16w) the rest of its #climbable: an open trapdoor
 * over a ladder facing its way, and a block of `climbableIds` (CLIMBABLE_ADDED), come as a block of the ladder's kind (its
 * shape, state and position its own), which prismarine's ladder rule climbs; every other block as it is.
 */
export function climbingWorld<W extends ClimbWorld>(world: W, ladderId: number, trapdoorIds: ReadonlySet<number>, climbableIds: ReadonlySet<number> = new Set()): W {
  const asLadder = (block: ClimbBlock): ClimbBlock => Object.create(block, { type: { value: ladderId, enumerable: true } }) as ClimbBlock;
  return {
    ...world,
    getBlock: (p: Vec3) => {
      const block = world.getBlock(p);
      if (!block || block.type === undefined) return block;
      if (climbableIds.has(block.type)) return asLadder(block);
      if (!trapdoorIds.has(block.type)) return block;
      if (!climbableTrapdoor(block, world.getBlock(p.offset(0, -1, 0)))) return block;
      return asLadder(block);
    }
  };
}

type SimState = { pos: Vec3; vel: Vec3; onGround: boolean; elytraFlying?: boolean; attributes?: Record<string, Attribute | undefined> };
type Sim = { simulatePlayer?: (state: SimState, world: ClimbWorld) => unknown };
const installed = new WeakSet<Bot>();

/**
 * Installs 1.21.11's block speed factor and climbable trapdoor on `bot` (once): wraps bot.physics.simulatePlayer, so the tick
 * and every preview on it have them. With the bot riding, nothing (the vehicle moves).
 */
export function installBlockSpeed(bot: Bot): void {
  if (installed.has(bot)) return;
  installed.add(bot);
  const b = bot as unknown as { physics?: Sim; vehicle?: unknown; registry?: { blocksByName?: Record<string, { id: number }>; blocksArray?: Array<{ id: number; name: string }> } };
  const physics = b.physics;
  const simulate = physics?.simulatePlayer;
  if (!physics || typeof simulate !== "function") return;
  const ladderId = b.registry?.blocksByName?.ladder?.id;
  // Every trapdoor (the game's rule takes every kind: wood, iron, copper; prismarine's own list stops at cherry).
  const trapdoorIds = new Set((b.registry?.blocksArray ?? []).filter((x) => x.name.endsWith("_trapdoor")).map((x) => x.id));
  // 16w: the rest of #climbable (the names this version lacks skipped).
  const climbableIds = new Set(CLIMBABLE_ADDED.map((n) => b.registry?.blocksByName?.[n]?.id).filter((id): id is number => id !== undefined));
  const none: ReadonlySet<number> = new Set();
  physics.simulatePlayer = (state, world) => {
    const riding = b.vehicle != null;
    const trapdoors = blockSpeedKnobs.trapdoor ? trapdoorIds : none;
    const climbables = blockSpeedKnobs.vines ? climbableIds : none;
    const view = !riding && ladderId !== undefined && (trapdoors.size > 0 || climbables.size > 0) ? climbingWorld(world, ladderId, trapdoors, climbables) : world;
    if (!blockSpeedKnobs.on || riding || !state?.pos || !state.vel) return simulate.call(physics, state, view);
    const x0 = state.pos.x;
    const z0 = state.pos.z;
    const gliding = state.elytraFlying === true;
    const out = simulate.call(physics, state, view);
    const f = floorSpeedFactor(world, { pos: state.pos, onGround: state.onGround, move: { x: state.pos.x - x0, z: state.pos.z - z0 }, efficiency: movementEfficiency(state.attributes), gliding });
    if (f !== 1) {
      state.vel.x *= f;
      state.vel.z *= f;
    }
    return out;
  };
}

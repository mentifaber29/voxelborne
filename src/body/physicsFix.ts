/**
 * prismarine-physics computes the bot's box as position ± 0.3, and in floating point that does not
 * always land on the block face the bot stands flush against: at x = 2.3, 2.3 - 0.3 is
 * 1.9999999999999998. Its collision test then counts the box as overlapping the block at x 1..2
 * instead of touching it, an overlapping block does not clip the move, and the bot walks into it;
 * the server refuses the move and puts the bot back to x 2.3, every tick, for good. On g1 that held
 * the bot in the air beside a one-block step four times, three of them under the dragon's breath
 * (x 2.3 on four runs, z 2.3 once; 4 of 257 columns across the End's island round this way).
 *
 * The fix gives the box tests a tolerance far below anything physical: a box within EPS of a face
 * touches it, and an overlap smaller than EPS is none.
 */
import { Vec3 } from "vec3";

// The copy mineflayer's physics loads (there is no other today, but a nested one would differ).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const AABB: unknown = require(require.resolve("prismarine-physics/lib/aabb", { paths: [require.resolve("mineflayer")] }));

const EPS = 1e-7;

interface Box {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

let applied = false;

export function fixPhysicsRounding(): void {
  if (applied) return;
  applied = true;
  const proto = (AABB as unknown as { prototype: Record<string, unknown> }).prototype;
  proto.computeOffsetX = function (this: Box, other: Box, offsetX: number): number {
    if (other.maxY > this.minY + EPS && other.minY < this.maxY - EPS && other.maxZ > this.minZ + EPS && other.minZ < this.maxZ - EPS) {
      if (offsetX > 0 && other.maxX <= this.minX + EPS) offsetX = Math.min(this.minX - other.maxX, offsetX);
      else if (offsetX < 0 && other.minX >= this.maxX - EPS) offsetX = Math.max(this.maxX - other.minX, offsetX);
    }
    return offsetX;
  };
  proto.computeOffsetY = function (this: Box, other: Box, offsetY: number): number {
    if (other.maxX > this.minX + EPS && other.minX < this.maxX - EPS && other.maxZ > this.minZ + EPS && other.minZ < this.maxZ - EPS) {
      if (offsetY > 0 && other.maxY <= this.minY + EPS) offsetY = Math.min(this.minY - other.maxY, offsetY);
      else if (offsetY < 0 && other.minY >= this.maxY - EPS) offsetY = Math.max(this.maxY - other.minY, offsetY);
    }
    return offsetY;
  };
  proto.computeOffsetZ = function (this: Box, other: Box, offsetZ: number): number {
    if (other.maxX > this.minX + EPS && other.minX < this.maxX - EPS && other.maxY > this.minY + EPS && other.minY < this.maxY - EPS) {
      if (offsetZ > 0 && other.maxZ <= this.minZ + EPS) offsetZ = Math.min(this.minZ - other.maxZ, offsetZ);
      else if (offsetZ < 0 && other.minZ >= this.maxZ - EPS) offsetZ = Math.max(this.maxZ - other.minZ, offsetZ);
    }
    return offsetZ;
  };
}

// ---- 6d: the lift out of a liquid at a wall, as the game's client has it ----------------------------
//
// In water or lava, pressed against a wall, a player gets 0.3 a tick up when its box raised by 0.6 is
// free (the game's movement in a fluid: that box meets no block and holds no liquid): the climb out onto
// a shore one up. mineflayer's physics tests the raised box for water in the cells from floor(min) to
// floor(max), so a box flush against a face (max exactly on it) counts the cell beyond it, and water in
// that cell stops the lift; the game counts to ceil(max) - 1 and does not. The coordinator's p1 on 5m2
// (R275, 12.3 min): in a deep lava lake at its top (y -55), the shore one up south and the wall east
// both with the pour's flowing water over them (mc.obsidian's, taken back a moment before), the step
// onto the shore "did not take" and the pillar's jump "did not lift it over the cell" (rose to 0.62,
// as high as the bot swims in lava without the lift), and it burned to death. With the game's own test
// (here, after mineflayer's tick) the same blocks give the lift in the 5th tick (the site's own blocks,
// physicsFix.test.ts).

/** What the lift's test reads of a block. */
export interface LiftCell {
  name: string;
  shapes?: number[][];
  getProperties?: () => Record<string, unknown>;
}

const FLUIDS = new Set(["water", "lava", "bubble_column", "seagrass", "tall_seagrass", "kelp", "kelp_plant"]);

function holdsFluid(b: LiftCell | null | undefined): boolean {
  if (!b) return false;
  if (FLUIDS.has(b.name)) return true;
  return b.getProperties?.().waterlogged === true;
}

/**
 * The game's test of a free box for a player with its feet at (x, y, z): no block's shape overlapping it
 * (a touch is no overlap), no fluid in the cells from floor(min) to ceil(max) - 1.
 */
export function boxFreeAsTheGame(blockAt: (p: { x: number; y: number; z: number }) => LiftCell | null | undefined, x: number, y: number, z: number): boolean {
  const minX = x - 0.3;
  const maxX = x + 0.3;
  const minY = y;
  const maxY = y + 1.8;
  const minZ = z - 0.3;
  const maxZ = z + 0.3;
  const e = EPS;
  for (let cx = Math.floor(minX - e); cx <= Math.floor(maxX + e); cx++) {
    for (let cy = Math.floor(minY - e) - 1; cy <= Math.floor(maxY + e); cy++) {
      for (let cz = Math.floor(minZ - e); cz <= Math.floor(maxZ + e); cz++) {
        const b = blockAt({ x: cx, y: cy, z: cz });
        for (const s of b?.shapes ?? []) {
          if (cx + s[0] < maxX - e && cx + s[3] > minX + e && cy + s[1] < maxY - e && cy + s[4] > minY + e && cz + s[2] < maxZ - e && cz + s[5] > minZ + e) return false;
        }
      }
    }
  }
  for (let cx = Math.floor(minX); cx < Math.ceil(maxX); cx++) {
    for (let cy = Math.floor(minY); cy < Math.ceil(maxY); cy++) {
      for (let cz = Math.floor(minZ); cz < Math.ceil(maxZ); cz++) if (holdsFluid(blockAt({ x: cx, y: cy, z: cz }))) return false;
    }
  }
  return true;
}

/** The lift's state after a physics tick: what mineflayer's tick left in the entity, and the feet's y before it. */
export interface LiftState {
  position: { x: number; y: number; z: number };
  velocity: { x: number; y: number; z: number };
  inLiquid: boolean;
  collidedHorizontally: boolean;
  /** The feet's y at the tick's start. */
  startY: number;
}

/** The lift's velocity (0.3) when the game would give it and mineflayer's tick did not; else null. */
export function liftAsTheGame(blockAt: (p: { x: number; y: number; z: number }) => LiftCell | null | undefined, s: LiftState): number | null {
  if (!s.inLiquid || !s.collidedHorizontally) return null;
  if (s.velocity.y >= OUT_OF_LIQUID_IMPULSE - 1e-9) return null;
  if (Math.abs(s.position.y - s.startY) > 1) return null;
  return boxFreeAsTheGame(blockAt, s.position.x + s.velocity.x, s.startY + s.velocity.y + 0.6, s.position.z + s.velocity.z) ? OUT_OF_LIQUID_IMPULSE : null;
}

const OUT_OF_LIQUID_IMPULSE = 0.3;
const lifted = new WeakSet<object>();

/** After each of mineflayer's physics ticks, the game's lift where mineflayer's own test missed it (once per bot). */
export function liftOutOfLiquidsAsTheGame(bot: { on(event: "physicsTick", fn: () => void): unknown; entity?: unknown; blockAt(p: unknown): unknown }): void {
  if (lifted.has(bot)) return;
  lifted.add(bot);
  let startY: number | null = null;
  const at = (p: { x: number; y: number; z: number }): LiftCell | null => bot.blockAt(new Vec3(p.x, p.y, p.z)) as LiftCell | null;
  bot.on("physicsTick", () => {
    const e = bot.entity as { position?: { x: number; y: number; z: number }; velocity?: { x: number; y: number; z: number }; isInWater?: boolean; isInLava?: boolean; isCollidedHorizontally?: boolean } | undefined;
    if (!e?.position || !e.velocity) {
      startY = null;
      return;
    }
    const before = startY;
    startY = e.position.y;
    if (before === null) return;
    const v = liftAsTheGame(at, { position: e.position, velocity: e.velocity, inLiquid: Boolean(e.isInWater || e.isInLava), collidedHorizontally: Boolean(e.isCollidedHorizontally), startY: before });
    if (v !== null) e.velocity.y = v;
  });
}

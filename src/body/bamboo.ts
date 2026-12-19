// Round 19f (docs/phases/19f.md): bamboo as the game has it. The owner's word (2026-12-03, translated): "Look in a fix round how
// the bot navigates through bamboo ... also scenarios where he has to go up a slope of bamboo." z19d-s5 (the line e8efd24d,
// server 5) stood from 359 to 367 min in a bamboo thicket on a jungle hillside (-5971, 66, 10385): gatherFood's leg to
// (-5964, 10392) and the model's goTo to its smoker both ended "no progress for 12 s" with the feet and the head in bamboo's
// cells, then the model broke bamboo round itself in 8 programs of its own ("no face of it can be seen from the eyes" twice).
//
// What the game has (1.21.11; bamboo is a block with an offset across): a stalk's collision is a post 3/16 wide (6.5 to
// 9.5 of 16) moved by the block's offset, which the column alone decides: a hash of the column, its low 4 bits and the 4 over
// bit 8 each one of 16 steps from -0.25 to 0.25 across x and z (the game's XZ offset). The crosshair meets its
// outline (6/16 wide, 10/16 with large leaves) moved the same way. A player walks between the stalks and cuts the one in the
// way (a sword at once).
//
// What the bot had: minecraft-data gives every bamboo state one collision box, the post as it stands at (0, 0) (offset -0.25,
// -0.25: 0.156 to 0.344), and prismarine-block puts that box in every cell. So the client's physics, mineflayer-pathfinder's
// previews and the sight's rays had each stalk in its cell's north-west corner, the server where its column puts it: the bot
// walked into stalks the client did not see (the server put it back) and stopped at stalks that were not there; and the sight
// (vanilla.ts blockSight) aims at points on the cube's faces, which a post inside the cell never meets: "no face of it can be
// seen from the eyes" for a stalk in plain view, so the walk's dig of it was refused and the plugin planned the same dig again.
//
// Here, behind bambooKnobs:
//   shape  a bamboo block read from the world (prismarine-world's WorldSync.getBlock: bot.blockAt, the physics, the plugin's
//          previews and every ray) carries its post where its column puts it (stalkBox);
//   sight  a stalk is seen when a ray from the eyes to its post's middle meets it first (vanilla.ts stalkSight): the crosshair on
//          it;
//   floor  no planned stand on a stalk (noStandOnStalks): the plugin counts a stalk a full block, so with the two above it cut a
//          stalk's top cell and stood on the rest, and stepped from top to top up the slope (bamboo19f.itest.ts slope: 2 or 3
//          wedged replans a walk, one walk of 4 out of its 90 s); a post 3/16 across is no floor a player walks on. A stalk in the
//          way is cut at the feet and the head instead (the cells over a cut fall with it), the bot on the ground under it.
// Off: the line's reading, unchanged. BAMBOO=off starts a process with every knob off (a drill's line arm).

import type { Bot } from "mineflayer";
import type { Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";

const OFF = (process.env.BAMBOO ?? "on").trim().toLowerCase() === "off";

export const bambooKnobs = {
  /** A stalk's collision post where the game has it (its column's offset), not in its cell's north-west corner. */
  shape: !OFF,
  /** A stalk seen (to dig) when a ray from the eyes meets its post first, not only on its cell's faces. */
  sight: !OFF,
  /** No planned move that stands the bot on a stalk. */
  floor: !OFF
};

/** A bamboo stalk's collision post across, in its cell before the offset: 6.5/16 to 9.5/16. */
export const STALK_MIN = 6.5 / 16;
export const STALK_MAX = 9.5 / 16;

const offsets = new Map<number, readonly [number, number]>();
const SPAN = 2 ** 26;

/**
 * The game's horizontal offset of a block that is offset across, in column (x, z): a 64-bit hash h of the column (x times
 * 3129871 wrapped to 32 bits, xor z times 116129781), then h·h·42317861 + h·11 shifted right by 16; its low 4 bits give one of
 * 16 steps from -0.25 to 0.25 across x (the fraction rounded to a float32), bits 8 to 11 the same across z, each clamped to the
 * block's max offset (bamboo's is no less than 0.25).
 */
export function xzOffset(x: number, z: number): { dx: number; dz: number } {
  const key = (x + SPAN / 2) * SPAN + (z + SPAN / 2);
  let hit = offsets.get(key);
  if (!hit) {
    let i = BigInt.asIntN(64, BigInt(Math.imul(x, 3129871)) ^ (BigInt(z) * 116129781n));
    i = BigInt.asIntN(64, i * i * 42317861n + i * 11n) >> 16n;
    const step = (bits: bigint): number => (Math.fround(Number(bits & 15n) / 15) - 0.5) * 0.5;
    hit = [step(i), step(i >> 8n)];
    if (offsets.size > 200_000) offsets.clear();
    offsets.set(key, hit);
  }
  return { dx: hit[0], dz: hit[1] };
}

/** The collision box of the bamboo stalk in column (x, z), in its cell's coordinates (prismarine's shape: x0, y0, z0, x1, y1, z1). */
export function stalkBox(x: number, z: number): number[] {
  const { dx, dz } = xzOffset(x, z);
  return [STALK_MIN + dx, 0, STALK_MIN + dz, STALK_MAX + dx, 1, STALK_MAX + dz];
}

/** The middle of the stalk in the cell at `pos`, at `h` of its height (world coordinates). */
export function stalkMiddle(pos: { x: number; y: number; z: number }, h = 0.5): { x: number; y: number; z: number } {
  const { dx, dz } = xzOffset(pos.x, pos.z);
  return { x: pos.x + 0.5 + dx, y: pos.y + h, z: pos.z + 0.5 + dz };
}

type ShapedBlock = { name: string; shapes: number[][]; position?: { x: number; y: number; z: number } };
let installed = false;

/**
 * The shape knob's reading: prismarine-world's WorldSync.getBlock (the copy mineflayer loads) gives a bamboo block its post where
 * its column has it. Every caller gets a fresh Block from the chunk, so the shapes are set on that one (the registry's are not
 * touched). Once per process (the prototype): every bot and every world after a dimension change alike.
 */
export function installBambooShapes(): void {
  if (installed) return;
  installed = true;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const WorldSync = require(require.resolve("prismarine-world/src/worldsync", { paths: [require.resolve("mineflayer")] })) as unknown;
  const proto = (WorldSync as { prototype: { getBlock(pos: unknown): ShapedBlock | null } }).prototype;
  const own = proto.getBlock;
  proto.getBlock = function (this: unknown, pos: unknown): ShapedBlock | null {
    const block = own.call(this, pos);
    if (block && bambooKnobs.shape && block.name === "bamboo" && block.position) block.shapes = [stalkBox(block.position.x, block.position.z)];
    return block;
  };
}

type Node = { x: number; y: number; z: number };

/** A planned node stands on a stalk: its floor cell (the one under its feet) is bamboo (`isStalk` of that cell). */
export function standsOnStalk(isStalk: (p: Vec3) => boolean, node: Node): boolean {
  return isStalk(new Vec3(Math.floor(node.x), Math.floor(node.y) - 1, Math.floor(node.z)));
}

/**
 * The floor knob: the movements' planned moves that stand the bot on a bamboo stalk taken out. Over the movements' own
 * getNeighbors as it is (an own property: the copies of the movements take it along, as waterBridge.ts's and surfaceWalk.ts's
 * wrappers); call it after them, so that it sees every move they add. The floor read by its state id (bamboo's range), no
 * Block made: the plugin asks for some 60 blocks a node it weighs, this one more.
 */
export function noStandOnStalks(bot: Pick<Bot, "world" | "registry">, movements: Movements): void {
  type Self = { getNeighbors(node: Node): Node[] };
  const bamboo = bot.registry.blocksByName.bamboo;
  if (!bamboo) return;
  const isStalk = (p: Vec3): boolean => {
    const id = bot.world.getBlockStateId(p);
    return id >= bamboo.minStateId && id <= bamboo.maxStateId;
  };
  const before = (movements as unknown as Self).getNeighbors;
  (movements as unknown as Self).getNeighbors = function (this: Self, node: Node): Node[] {
    const neighbors = before.call(this, node);
    if (!bambooKnobs.floor) return neighbors;
    for (let i = neighbors.length - 1; i >= 0; i--) if (standsOnStalk(isStalk, neighbors[i])) neighbors.splice(i, 1);
    return neighbors;
  };
}

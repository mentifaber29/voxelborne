// Round drip1 (docs/phases/drip1.md): pointed dripstone as the game has it. The owner's word (2026-12-16, translated): "also look
// at the movement at dripstone in general, when it stands on the floor: right next to dripstone he is stuck and cannot move, and
// spends a long time getting away". pc2-04 (z1-complete-minecraft, 2026-12-16) stood three times beside a stalagmite with the
// keys pressed and the bot not moving: the goTo of 2695 s ("no progress for 12 s at (524.3, 16.3, 435.1)"), exploreCave's walk of
// 2786 s (the standstill watch's cut after 32 s) and the mc.mine of 3484 s ("no progress for 12 s at (544.3, 7, 404.6)", then the
// model mined the stalagmite itself). Its recording has the server's answer: 201, 487 and 197 position packets, one a tick, each
// putting the bot back where it stood, its box 0.5 to 4.5 mm off the stalagmite's box as the game has it (below).
//
// What the game has (1.21.11): pointed dripstone is a block with an offset across, at most 0.125. Its
// collision (and outline) is its thickness's box (tip_merge 5..11 of 16 across, tip 5..11, frustum 4..12, middle 3..13, base
// 2..14) moved by the column's offset: a hash of the column, each of x and z one of 16 steps from -0.25 to 0.25, clamped to
// 0.125 (bamboo.ts xzOffset, the same function). The server checks a player's move against those boxes (a move whose box
// meets a shape the old box did not is put back, with nothing in the server's log).
//
// What the bot had: minecraft-data gives each state's box as it stands at (0, 0, 0), whose offset is -0.125 on both axes (its
// step -0.25 clamped): every box 0.125 west and north of its middle. prismarine-block puts that box in every cell, so the
// client's physics, the plugin's previews and every ray had each stalagmite and stalactite in its cell's north-west part, the
// server where its column puts it, up to 0.25 off on each axis. A walk past one on its east or south side pressed into the box
// the server has and was put back every tick: velocity 0, the keys down, the walk's no-progress cut after 12 s.
//
// Here, behind dripstoneKnobs.shape (DRIP1=off: the line), as 19f's bamboo (bamboo.ts installBambooShapes): a pointed dripstone
// read from the world (prismarine-world's WorldSync.getBlock: bot.blockAt, the physics, the plugin's previews and every ray)
// carries its boxes where its column puts them: minecraft-data's boxes moved by 0.125 plus the column's offset. Nothing else of
// a stalagmite changes (nav.ts's never-stand rule 5s, the bad floors, the hurt reads).

import { xzOffset } from "./bamboo";

const OFF = (process.env.DRIP1 ?? "on").trim().toLowerCase() === "off";

export const dripstoneKnobs = {
  /** A pointed dripstone's boxes where its column's offset puts them, not 0.125 to 0.25 off as minecraft-data's (drip1). */
  shape: !OFF
};

/** A pointed dripstone's max horizontal offset. */
export const DRIP_MAX_OFFSET = 0.125;

/** minecraft-data's boxes stand at the offset of (0, 0, 0): the game's step -0.25 on both axes, clamped to the max. */
const DATA_OFFSET = -DRIP_MAX_OFFSET;

const clamp = (v: number): number => Math.max(-DRIP_MAX_OFFSET, Math.min(DRIP_MAX_OFFSET, v));

/** The game's horizontal offset of a pointed dripstone in column (x, z): the XZ offset clamped to 0.125 (pure). */
export function dripOffset(x: number, z: number): { dx: number; dz: number } {
  const { dx, dz } = xzOffset(x, z);
  return { dx: clamp(dx), dz: clamp(dz) };
}

/**
 * A pointed dripstone's collision boxes in column (x, z), from minecraft-data's (prismarine's shape: x0, y0, z0, x1, y1, z1, as
 * the state stands at (0, 0, 0)): each moved across by the column's offset less the data's own (pure; new arrays).
 */
export function dripShapes(shapes: ReadonlyArray<ReadonlyArray<number>>, x: number, z: number): number[][] {
  const { dx, dz } = dripOffset(x, z);
  const sx = dx - DATA_OFFSET;
  const sz = dz - DATA_OFFSET;
  return shapes.map((s) => [s[0] + sx, s[1], s[2] + sz, s[3] + sx, s[4], s[5] + sz]);
}

type ShapedBlock = { name: string; shapes: number[][]; position?: { x: number; y: number; z: number } };
let installed = false;

/**
 * The shape knob's reading: prismarine-world's WorldSync.getBlock (the copy mineflayer loads) gives a pointed dripstone its boxes
 * where its column has them. Every caller gets a fresh Block from the chunk, so the shapes are set on that one (the registry's
 * are not touched). Once per process (the prototype): every bot and every world after a dimension change alike.
 */
export function installDripstoneShapes(): void {
  if (installed) return;
  installed = true;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const WorldSync = require(require.resolve("prismarine-world/src/worldsync", { paths: [require.resolve("mineflayer")] })) as unknown;
  const proto = (WorldSync as { prototype: { getBlock(pos: unknown): ShapedBlock | null } }).prototype;
  const own = proto.getBlock;
  proto.getBlock = function (this: unknown, pos: unknown): ShapedBlock | null {
    const block = own.call(this, pos);
    if (block && dripstoneKnobs.shape && block.name === "pointed_dripstone" && block.position && block.shapes?.length) block.shapes = dripShapes(block.shapes, block.position.x, block.position.z);
    return block;
  };
}

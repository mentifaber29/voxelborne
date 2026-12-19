// A Nether portal's frame is not dug (frame1). benny1's run 18 (the cloud's batch of 2026-12-08, vb-benny1-18-benny-r2):
// with six blaze rods and 14 pearls the bot came back to its portal for food and stood 22 below it (mc.goTo to the
// portal's column with no height; mc.enterPortal found no way up in seven minutes). The model's mc.pillar(22) climbed
// the column straight under the frame's bottom row, and the obsidian over the head was dug as 12p digs a cap: 125 s with
// a wooden pickaxe, no drop, the portal out with it, netherrack set in its place. No obsidian, no water that stays in
// the Nether, no other portal: the run gave up at minute 275 with its whole kit, in the Nether, out of food.
//
// The rule (the owner's word, 2026-12-08: the portal's frame of obsidian, and only that; other obsidian is dug as
// before): an obsidian block of a Nether portal's frame is never dug, whoever digs: mc.mine and what digs as it does
// (mc.pillar's cap, mc.collect) say so before any walk (blocks.ts digOne), the hook under every dig refuses it
// (vanilla.ts), and the pathfinder plans no dig of it (nav.ts).
//
// What a frame is: the game's own rule for a portal that lights. In an upright plane along x or along z,
// an inside 2 to 21 wide and 3 to 21 high of cells that hold nothing (air, fire, the portal's own blocks), with obsidian
// under it, over it and at both its sides. The four corners are no part of it (the game lights a frame without them),
// so they are dug as any obsidian. A frame that is out but whole is kept as a lit one is: a ghast's fireball puts a
// portal out and leaves the frame, and flint and steel light it again. A ring with a gap (a ruined portal, a cast not
// finished, a frame something stands in) is no frame: its obsidian is dug as before.
// (20d3 and 20d4 spare all obsidian for one case, the take-back of the body's own table or furnace; this is every dig,
// and the frame only.)
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";

/** `keep` off: the line before frame1 (a frame's obsidian dug as any block), for a server test's comparison. */
export const portalFrameKnobs = { keep: true };

/** The game's limits of a portal's inside. */
const MIN_WIDTH = 2;
const MIN_HEIGHT = 3;
const MAX_SIDE = 21;
/** What the inside of a frame may hold (the game's own list: air, fire, the portal). */
const EMPTY = new Set(["air", "cave_air", "void_air", "fire", "soul_fire", "nether_portal"]);
/** The pathfinder's cost of a dig it must not plan. */
const FORBIDDEN = 100;

type Lookup = (cell: Vec3Like) => { name: string } | null | undefined;

export interface PortalFrame {
  /** The axis the portal's plane runs along. */
  axis: "x" | "z";
  /** The inside's corner lowest in x, y and z. */
  inside: Vec3Like;
  width: number;
  height: number;
  /** Whether the portal is lit (its inside holds portal blocks). */
  lit: boolean;
}

const cellOf = (c: Vec3Like): Vec3Like => ({ x: Math.floor(c.x), y: Math.floor(c.y), z: Math.floor(c.z) });
const fmt = (c: Vec3Like): string => `(${c.x}, ${c.y}, ${c.z})`;

/** The frame whose inside holds `start`, in the plane along `axis`, or null when there is none whole. */
function frameAbout(lookup: Lookup, start: Vec3Like, axis: "x" | "z"): PortalFrame | null {
  const dx = axis === "x" ? 1 : 0;
  const dz = axis === "z" ? 1 : 0;
  const at = (a: number, y: number): Vec3Like => ({ x: start.x + dx * a, y, z: start.z + dz * a });
  const empty = (a: number, y: number): boolean => EMPTY.has(lookup(at(a, y))?.name ?? "");
  const obsidian = (a: number, y: number): boolean => lookup(at(a, y))?.name === "obsidian";
  // Down to the inside's bottom row, then along it to its low end: each cell of the row stands on obsidian.
  let y0 = start.y;
  for (let i = 0; i < MAX_SIDE && empty(0, y0 - 1); i++) y0 -= 1;
  let a0 = 0;
  for (let i = 0; i < MAX_SIDE && empty(a0 - 1, y0) && obsidian(a0 - 1, y0 - 1); i++) a0 -= 1;
  if (!obsidian(a0 - 1, y0)) return null;
  let width = 0;
  while (width <= MAX_SIDE && empty(a0 + width, y0) && obsidian(a0 + width, y0 - 1)) width += 1;
  if (width < MIN_WIDTH || width > MAX_SIDE || !obsidian(a0 + width, y0)) return null;
  // Up row by row: both sides of obsidian, every cell between them empty; then the row of obsidian over it.
  let height = 0;
  let lit = false;
  rows: while (height <= MAX_SIDE) {
    const y = y0 + height;
    if (!obsidian(a0 - 1, y) || !obsidian(a0 + width, y)) break;
    for (let i = 0; i < width; i++) if (!empty(a0 + i, y)) break rows;
    for (let i = 0; i < width; i++) if (lookup(at(a0 + i, y))?.name === "nether_portal") lit = true;
    height += 1;
  }
  if (height < MIN_HEIGHT || height > MAX_SIDE) return null;
  for (let i = 0; i < width; i++) if (!obsidian(a0 + i, y0 + height)) return null;
  return { axis, inside: at(a0, y0), width, height, lit };
}

/** Whether `cell` is one of the frame's blocks: under, over or beside its inside, never a corner. */
function ofFrame(frame: PortalFrame, cell: Vec3Like): boolean {
  const along = frame.axis === "x" ? cell.x - frame.inside.x : cell.z - frame.inside.z;
  const across = frame.axis === "x" ? cell.z - frame.inside.z : cell.x - frame.inside.x;
  const up = cell.y - frame.inside.y;
  if (across !== 0) return false;
  const inWidth = along >= 0 && along < frame.width;
  const inHeight = up >= 0 && up < frame.height;
  return (inWidth && (up === -1 || up === frame.height)) || (inHeight && (along === -1 || along === frame.width));
}

/**
 * The Nether portal's frame that the obsidian at `cell` is a block of, or null: the block is no obsidian, or no whole
 * frame (lit or not) has it under, over or beside its inside.
 */
export function portalFrameOf(lookup: Lookup, cell: Vec3Like): PortalFrame | null {
  const c = cellOf(cell);
  if (lookup(c)?.name !== "obsidian") return null;
  for (const axis of ["x", "z"] as const) {
    const side = axis === "x" ? { x: 1, z: 0 } : { x: 0, z: 1 };
    // The inside's cell this block would border: over it (the bottom row), under it (the top row), beside it (a side).
    const beside: Vec3Like[] = [
      { x: c.x, y: c.y + 1, z: c.z },
      { x: c.x, y: c.y - 1, z: c.z },
      { x: c.x + side.x, y: c.y, z: c.z + side.z },
      { x: c.x - side.x, y: c.y, z: c.z - side.z }
    ];
    for (const inner of beside) {
      if (!EMPTY.has(lookup(inner)?.name ?? "")) continue;
      const frame = frameAbout(lookup, inner, axis);
      if (frame && ofFrame(frame, c)) return frame;
    }
  }
  return null;
}

type BlockSource = { blockAt?: (p: Vec3, extraInfos?: boolean) => { name: string } | null };

const lookupOf = (bot: BlockSource): Lookup => (p) => bot.blockAt?.(new Vec3(p.x, p.y, p.z), false) ?? null;

/** Why the block at `cell` is not dug (it is a block of a Nether portal's frame), or null. `name`: the block's, when known. */
export function portalFrameRefusal(bot: object, cell: Vec3Like, name?: string): string | null {
  if (!portalFrameKnobs.keep || (name !== undefined && name !== "obsidian")) return null;
  const frame = portalFrameOf(lookupOf(bot as BlockSource), cell);
  if (!frame) return null;
  const c = cellOf(cell);
  const what = frame.lit ? "the Nether portal" : "the Nether portal's frame (out, whole: flint and steel light it)";
  return `obsidian at ${fmt(c)} is a block of ${what} whose inside begins at ${fmt(frame.inside)}: a frame is never dug (the portal is lost without it, and obsidian drops only for a diamond pickaxe); go round it`;
}

/** The pathfinder's dig rule: never a block of a Nether portal's frame. */
export function portalFrameBreakCost(bot: object): (block: { name?: string; position?: Vec3Like }) => number {
  return (block) => (block.name === "obsidian" && block.position && portalFrameRefusal(bot, block.position, block.name) ? FORBIDDEN : 0);
}

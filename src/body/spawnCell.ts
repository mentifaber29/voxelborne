// The spawn point kept (6e, item 2). A spawn point set with /spawnpoint (a start's, the eval's) is
// "forced": the game respawns the player there only while its feet and head cells are neither solid
// nor liquid (isPossibleToRespawnInThis); else at the world spawn. The coordinator's r1 on server 5
// (revline4 R449) respawned 6.7 km from its start for a cobblestone in its spawn cell, put there
// by the pathfinder's tower step on the first walk away from the start (a jump and a block under the
// feet; server 5's region file after the run). A hole under it is no better: every respawn falls in
// (5f, 5i). So the body never places a block into the two cells (every placement passes the player-
// reach hook under bot.placeBlock, vanilla.ts: the pathfinder's towers and bridges, pillar, the
// reflexes' walls and place itself), never pours into them, and never digs the block under them; the
// pathfinder plans neither (rules above its cut-off, nav.ts). A player keeps their spawn the same way.
//
// Where the spawn point is: where the start set it (the eval's setup tells the body, src/eval/setup.ts,
// as a player knows where they set theirs), a bed slept in (bed.ts), a respawn anchor the start put by
// it. A bed and an anchor are the game's own spawn blocks: a bed is never dug by the pathfinder
// already (nav.ts), and nothing round it is kept (the game stands the player up beside it wherever
// there is room); an anchor is not dug, and the two cells over it (the setup's sure place to stand up)
// are kept free.
import type { Vec3Like } from "../core/worldState";
import { normalizeDimension } from "../core/worldState";

export type SpawnKind = "point" | "bed" | "anchor";

export interface SpawnPoint {
  /** A point's feet cell, a bed's or an anchor's block. */
  cell: Vec3Like;
  dimension: string;
  kind: SpawnKind;
  /** Where it came from, said in a refusal: "the start", "the bed slept in". */
  from: string;
}

const spawns = new WeakMap<object, SpawnPoint>();

/** The pathfinder's cost for a forbidden step (nav.ts FORBIDDEN; not imported, nav imports this). */
const FORBIDDEN = 1000;

const floorOf = (p: Vec3Like): Vec3Like => ({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) });

/** Sets (or forgets, with null) the bot's spawn point. */
export function setSpawnPoint(bot: object, spawn: SpawnPoint | null): void {
  if (spawn) spawns.set(bot, { ...spawn, cell: floorOf(spawn.cell), dimension: normalizeDimension(spawn.dimension) });
  else spawns.delete(bot);
}

export function spawnPointOf(bot: object): SpawnPoint | null {
  return spawns.get(bot) ?? null;
}

/** The cells no block goes into, and the ones not dug, of a spawn point. */
export function keptCells(spawn: SpawnPoint): { free: Vec3Like[]; whole: Vec3Like[] } {
  const { x, y, z } = spawn.cell;
  switch (spawn.kind) {
    case "point":
      return { free: [{ x, y, z }, { x, y: y + 1, z }], whole: [{ x, y: y - 1, z }] };
    case "anchor":
      return { free: [{ x, y: y + 1, z }, { x, y: y + 2, z }], whole: [{ x, y, z }] };
    case "bed":
      return { free: [], whole: [] };
  }
}

function dimensionOf(bot: object): string {
  return normalizeDimension((bot as { game?: { dimension?: unknown } }).game?.dimension);
}

function among(cells: Vec3Like[], p: Vec3Like): boolean {
  const c = floorOf(p);
  return cells.some((k) => k.x === c.x && k.y === c.y && k.z === c.z);
}

/** The spawn point in the bot's dimension now, or null. */
function here(bot: object): SpawnPoint | null {
  const spawn = spawns.get(bot);
  if (!spawn) return null;
  // A test's fake bot without a world: the spawn point's own dimension.
  const now = (bot as { game?: unknown }).game ? dimensionOf(bot) : spawn.dimension;
  return now === spawn.dimension ? spawn : null;
}

const where = (p: Vec3Like): string => `(${Math.floor(p.x)}, ${Math.floor(p.y)}, ${Math.floor(p.z)})`;

/** Why a block (or a bucket's fluid) may not go into `cell`, or null. */
export function spawnPlaceRefusal(bot: object, cell: Vec3Like): string | null {
  const spawn = here(bot);
  if (!spawn || !among(keptCells(spawn).free, cell)) return null;
  return `${where(cell)} is your spawn point's room (${spawn.from}, at ${where(spawn.cell)}): a block or a fluid there and the next respawn is at the world spawn, far away; place it elsewhere (a cell or two beside)`;
}

/** Why the block at `cell` may not be dug, or null. */
export function spawnDigRefusal(bot: object, cell: Vec3Like): string | null {
  const spawn = here(bot);
  if (!spawn || !among(keptCells(spawn).whole, cell)) return null;
  const what = spawn.kind === "anchor" ? "the respawn anchor that holds your spawn point" : "the block under your spawn point";
  return `${where(cell)} is ${what} (${spawn.from}): dug, the next respawn falls into the hole or is lost; dig 2 blocks or more away from it`;
}

/** The pathfinder's placement rule: no tower or bridge block into the spawn point's room. */
export function spawnPlaceCost(bot: object): (block: { position?: Vec3Like }) => number {
  return (block) => (block.position && spawnPlaceRefusal(bot, block.position) ? FORBIDDEN : 0);
}

/** The pathfinder's dig rule: never the block under the spawn point (nor its anchor). */
export function spawnBreakCost(bot: object): (block: { position?: Vec3Like }) => number {
  return (block) => (block.position && spawnDigRefusal(bot, block.position) ? FORBIDDEN : 0);
}

/**
 * The game's answer to /spawnpoint ("Set spawn point to -5999, 68, -3206 [0.0, 0.0] in
 * minecraft:overworld for EvalBot"), as the one who set it reads it: the spawn point noted, of the
 * kind given (a respawn anchor's cell is "anchor"). Null and nothing noted when the answer is another.
 */
export function noteSpawnPointSet(bot: object, reply: string, from: string, kind: SpawnKind = "point"): SpawnPoint | null {
  const m = /Set spawn point to (-?\d+), (-?\d+), (-?\d+)(?: \[[^\]]*\])? in ([a-z_:]+)/.exec(reply);
  if (!m) return null;
  const spawn: SpawnPoint = { cell: { x: Number(m[1]), y: Number(m[2]), z: Number(m[3]) }, dimension: normalizeDimension(m[4]), kind, from };
  setSpawnPoint(bot, spawn);
  return spawnPointOf(bot);
}

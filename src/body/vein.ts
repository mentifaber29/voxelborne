// The whole ore vein (round 6c, the owner's rule of 2026-11-19: "when mining resources like iron,
// mine everything out of the vein, so that the bot has reserves when needed"). Before 6c mc.mine dug
// one block and mc.collect stopped at its count: the rest of a vein stayed in the rock, and after a
// death the bot had no spare iron for a shield or a pickaxe.
//
// A player mines a vein by what it sees: the dig of one ore block opens its cell, and what that
// opening shows of the ore round it comes into sight. So the vein's next block is one of the same kind
// next to a block of the vein already dug (the 26 cells round it), in sight from the eyes (never
// through rock: the perception's rule, sight.ts), and in reach (4.5 from the eyes), or in reach after
// one step or one dig along the vein (mine's own short walk, at most one block cleared in the way).
// When none is in sight, the bot steps into the space the vein opened (at most twice) and looks
// again. Capped in blocks and in time; each dig is mc.mine's own, with all its refusals (lava that
// would run onto the bot, the block holding the bot up over a drop) and its stop for a reflex.
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { ActionError } from "./errors";
import { blockInSight } from "./sight";
import { BLOCK_INTERACTION_RANGE, blockSight } from "./vanilla";
import { dropLanding, fallsAway, joinDropsLeft, type DropLeft } from "./oreDrops";
import { ROOM_RESERVE } from "./roomChoice";

/** Ore block -> its kind; the deepslate form is the same kind (veins cross the deepslate line). */
export const VEIN_ORES: Record<string, string> = {
  coal_ore: "coal",
  deepslate_coal_ore: "coal",
  iron_ore: "iron",
  deepslate_iron_ore: "iron",
  copper_ore: "copper",
  deepslate_copper_ore: "copper",
  gold_ore: "gold",
  deepslate_gold_ore: "gold",
  redstone_ore: "redstone",
  deepslate_redstone_ore: "redstone",
  lapis_ore: "lapis",
  deepslate_lapis_ore: "lapis",
  diamond_ore: "diamond",
  deepslate_diamond_ore: "diamond",
  emerald_ore: "emerald",
  deepslate_emerald_ore: "emerald",
  nether_gold_ore: "nether_gold",
  nether_quartz_ore: "quartz"
};

export function veinKind(name: string | undefined): string | null {
  return name ? (VEIN_ORES[name] ?? null) : null;
}

/**
 * At most this many blocks beyond the first. Vanilla's blobs: iron and gold up to about 9 to 13
 * blocks, copper 10 (more in a large vein), coal 17; the 1.18 noise veins of iron and copper run to
 * hundreds of blocks, which a reserve does not need.
 */
export const VEIN_MAX_BLOCKS = 16;
/** And at most this long for the rest of the vein (a dig with its pickup takes 1 to 3 s). */
export const VEIN_MAX_MS = 60_000;
/** Seen within this from the eyes: the vein is round the dug blocks, a few blocks off at most. */
const VEIN_SIGHT = 8;
/** One step along the vein brings the eyes this much nearer: a candidate this much beyond reach is walked to. */
export const VEIN_STEP = 1.5;
/** Steps into the space the vein opened, to look, when nothing more is in sight. */
const VEIN_LOOKS = 2;
/** Failed digs in a row before the vein is given up. */
const VEIN_FAILURES = 3;
/**
 * 7w: a block whose drop would fall away from the bot (oreDrops.ts: a shaft or a cave's dark under it) counts as
 * this much further off, so that the ones whose drops land in reach go first (z1y-s8's four ores over a cave).
 */
export const FALLS_AWAY_PENALTY = 6;

const OPEN = new Set(["air", "cave_air", "void_air"]);
const FALLING = /^(sand|red_sand|gravel|suspicious_sand|suspicious_gravel|.*_concrete_powder)$/;

const AROUND: Vec3[] = [];
for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) if (dx || dy || dz) AROUND.push(new Vec3(dx, dy, dz));
const FACES = [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 1, 0), new Vec3(0, -1, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)];

/** What the choice reads of the bot: the world (for sight), the blocks, where it stands. */
export interface VeinBot {
  world: unknown;
  registry: unknown;
  entity: { position: Vec3 };
  blockAt(p: Vec3): Block | null;
}

const key = (p: Vec3Like): string => `${p.x},${p.y},${p.z}`;

/** Why a block of the vein is left alone whatever the eyes see: lava or water at it, gravel over it, a stalactite under it. */
export function veinRefusal(bot: Pick<VeinBot, "blockAt">, cell: Vec3): string | null {
  for (const f of FACES) {
    const name = bot.blockAt(cell.plus(f))?.name;
    if (name === "lava") return "lava touches it";
    if (name === "water" || name === "bubble_column") return "water touches it";
  }
  const over = bot.blockAt(cell.offset(0, 1, 0))?.name ?? "";
  if (FALLING.test(over)) return `${over} over it would fall`;
  if (bot.blockAt(cell.offset(0, -1, 0))?.name === "pointed_dripstone") return "pointed dripstone hangs from it";
  return null;
}

export interface VeinPick {
  cell: Vec3;
  /** In reach and sight from where the bot stands: dug from here. Otherwise a step (or one dig) along the vein first. */
  fromHere: boolean;
}

/**
 * The vein's next block: of `kind`, next to a dug block of the vein, not dug or skipped, in sight from
 * `eye`, and in reach or within one step of it; those in reach from here first, nearest first. Cells
 * refused for what lies round them (veinRefusal) go into `refused`.
 */
export function nextVeinBlock(bot: VeinBot, kind: string, dug: Vec3[], skipped: Set<string>, eye: Vec3, refused?: Map<string, string>, far?: { n: number }): VeinPick | null {
  const done = new Set(dug.map(key));
  const seen = new Set<string>();
  const near: Array<{ cell: Vec3; d: number }> = [];
  const step: Array<{ cell: Vec3; d: number }> = [];
  for (const m of dug) {
    for (const o of AROUND) {
      const cell = m.plus(o);
      const k = key(cell);
      if (seen.has(k) || done.has(k) || skipped.has(k)) continue;
      seen.add(k);
      if (veinKind(bot.blockAt(cell)?.name) !== kind) continue;
      const why = veinRefusal(bot, cell);
      if (why) {
        refused?.set(k, why);
        continue;
      }
      if (!blockInSight(bot as never, cell, eye, VEIN_SIGHT)) continue;
      const away = fallsAway(dropLanding((p) => bot.blockAt(p), cell), Math.floor(bot.entity.position.y + 0.05));
      const d = eye.distanceTo(cell.offset(0.5, 0.5, 0.5)) + (away ? FALLS_AWAY_PENALTY : 0);
      if ("sight" in blockSight(bot.world as never, eye, cell)) near.push({ cell, d });
      else if (nearestPoint(eye, cell) <= BLOCK_INTERACTION_RANGE + VEIN_STEP) step.push({ cell, d });
      else if (far) far.n += 1;
    }
  }
  const byDistance = (a: { d: number }, b: { d: number }): number => a.d - b.d;
  const first = near.sort(byDistance)[0];
  if (first) return { cell: first.cell, fromHere: true };
  const next = step.sort(byDistance)[0];
  return next ? { cell: next.cell, fromHere: false } : null;
}

function nearestPoint(eye: Vec3, cell: Vec3): number {
  const n = (v: number, lo: number): number => Math.max(lo, Math.min(lo + 1, v));
  return Math.hypot(eye.x - n(eye.x, cell.x), eye.y - n(eye.y, cell.y), eye.z - n(eye.z, cell.z));
}

const isOpen = (b: Block | null): boolean => !!b && (OPEN.has(b.name) || b.boundingBox === "empty") && b.name !== "lava" && b.name !== "water" && b.name !== "fire" && b.name !== "soul_fire";

/**
 * Where to step to look into the space the vein opened, when nothing more of it is in sight: a cell
 * one step from the feet whose feet or head cell is a dug block of the vein, open at both with solid
 * ground under it and no lava beside, not stood in or looked from before. Null when there is none.
 */
export function veinLookSpot(bot: VeinBot, dug: Vec3[], looked: Set<string>): Vec3 | null {
  const feet = bot.entity.position.floored();
  const opened = new Set(dug.map(key));
  const spots: Vec3[] = [];
  for (const m of dug) {
    for (const f of [m, m.offset(0, -1, 0)]) {
      if (!opened.has(key(f)) && !opened.has(key(f.offset(0, 1, 0)))) continue;
      if (looked.has(key(f)) || f.equals(feet)) continue;
      if (Math.max(Math.abs(f.x - feet.x), Math.abs(f.z - feet.z)) > 1 || Math.abs(f.y - feet.y) > 1) continue;
      if (!isOpen(bot.blockAt(f)) || !isOpen(bot.blockAt(f.offset(0, 1, 0)))) continue;
      const ground = bot.blockAt(f.offset(0, -1, 0));
      if (!ground || ground.boundingBox !== "block" || ground.name === "magma_block") continue;
      if ([f, f.offset(0, 1, 0)].some((c) => FACES.some((o) => bot.blockAt(c.plus(o))?.name === "lava"))) continue;
      spots.push(f);
    }
  }
  return spots.sort((a, b) => a.distanceTo(feet) - b.distanceTo(feet))[0] ?? null;
}

export interface VeinResult {
  /** Blocks of the vein dug beyond the first. */
  mined: number;
  /** By name (iron_ore, deepslate_iron_ore). */
  blocks: Record<string, number>;
  /** Steps taken into the opened space to look. */
  looks: number;
  /** Blocks of the vein left alone: lava or water at them, gravel over them, a dig that failed. */
  left?: Record<string, number>;
  stoppedBecause: string;
  missedDrops?: number;
  /** 7w: the drops its digs' pickups left, where they lie (oreDrops.ts). */
  dropsLeft?: DropLeft[];
  /** 7w: blocks set under its ores first, so that their drops did not fall away. */
  caughtDrops?: number;
}

export interface VeinDeps {
  bot: VeinBot;
  /** Digs one block of the vein (mine's own dig, with its refusals, its short walk and at most one block cleared); throws ActionError. */
  dig(cell: Vec3): Promise<{ name: string; missedDrops?: number; dropsLeft?: DropLeft[]; caughtDrops?: number }>;
  /** Steps into a cell one step away; false when the step did not happen. */
  stepTo(cell: Vec3): Promise<boolean>;
  /** Throws when the program was stopped (a reflex took over, a time limit). */
  checkAborted(): void;
  freeSlots(): number;
  /** 8j: makes room when the free slots are down to the reserve (the model says what can go, makeRoom.ts). */
  /** throw1: told the vein's dug cells so far (the room throws away from where it goes on). */
  makeRoom?(dug: readonly Vec3[]): Promise<void>;
  /** throw2 (makeRoom.ts throwBack): what came back of the body's throws out again at once, each block, whatever the free slots. */
  throwBack?(dug: readonly Vec3[]): Promise<void>;
  /** 8j: the vein's drop still goes into a stack carried (no free slot needed). */
  fits?(): boolean;
  eyes(): Vec3;
  now?: () => number;
}

/**
 * Mines the rest of the vein whose first block (of `kind`) was just dug at `start`. Stops when no
 * more of it is in sight (after up to two steps into the opened space to look), at the caps, with
 * the inventory full, without a tool for it, or after three failed digs in a row; an abort (a reflex,
 * the program's end) goes through.
 */
export async function mineVein(start: Vec3, kind: string, deps: VeinDeps, limits: { blocks?: number; ms?: number } = {}): Promise<VeinResult> {
  const now = deps.now ?? Date.now;
  const maxBlocks = limits.blocks ?? VEIN_MAX_BLOCKS;
  const maxMs = limits.ms ?? VEIN_MAX_MS;
  const t0 = now();
  const dug: Vec3[] = [start.clone()];
  const skipped = new Set<string>();
  const looked = new Set<string>();
  const blocks: Record<string, number> = {};
  const left: Record<string, number> = {};
  let looks = 0;
  let missed = 0;
  let dropsLeft: DropLeft[] = [];
  let caught = 0;
  let failures = 0;
  let stoppedBecause = "";
  const leave = (why: string): void => {
    left[why] = (left[why] ?? 0) + 1;
  };
  for (;;) {
    deps.checkAborted();
    if (dug.length - 1 >= maxBlocks) {
      stoppedBecause = `the cap of ${maxBlocks} blocks beyond the first`;
      break;
    }
    if (now() - t0 >= maxMs) {
      stoppedBecause = `the vein's time (${Math.round(maxMs / 1000)} s)`;
      break;
    }
    // 8j: the reserve of free slots kept (room made, the model's word on what goes); full, it goes on while its drop
    // still goes into the stack carried (z2g-s3 had raw_iron 2 with no free slot: the line stopped at once).
    if (deps.throwBack) await deps.throwBack(dug);
    let free = deps.freeSlots();
    if (free < ROOM_RESERVE && deps.makeRoom) {
      await deps.makeRoom(dug);
      free = deps.freeSlots();
    }
    if (free <= 0 && !(deps.fits?.() ?? false)) {
      stoppedBecause = "the inventory is full";
      break;
    }
    const refused = new Map<string, string>();
    const far = { n: 0 };
    const pick = nextVeinBlock(deps.bot, kind, dug, skipped, deps.eyes(), refused, far);
    for (const [k, why] of refused) {
      skipped.add(k);
      leave(why);
    }
    if (!pick) {
      const spot = looks < VEIN_LOOKS ? veinLookSpot(deps.bot, dug, looked) : null;
      if (!spot) {
        stoppedBecause = far.n > 0 ? `no more of it in reach (${far.n} in sight further off)` : "no more of it in sight";
        break;
      }
      looked.add(key(spot));
      looks += 1;
      await deps.stepTo(spot);
      continue;
    }
    try {
      const r = await deps.dig(pick.cell);
      dug.push(pick.cell.clone());
      blocks[r.name] = (blocks[r.name] ?? 0) + 1;
      missed += r.missedDrops ?? 0;
      if (r.dropsLeft) dropsLeft = joinDropsLeft(dropsLeft, r.dropsLeft);
      caught += r.caughtDrops ?? 0;
      failures = 0;
    } catch (error) {
      if (!(error instanceof ActionError) || error.code === "aborted") throw error;
      if (error.code === "missing_tool") {
        stoppedBecause = `no tool for it (${error.message})`;
        break;
      }
      skipped.add(key(pick.cell));
      leave(error.code);
      failures += 1;
      if (failures >= VEIN_FAILURES) {
        stoppedBecause = `${VEIN_FAILURES} digs in a row failed (last: ${error.message.slice(0, 120)})`;
        break;
      }
    }
  }
  return {
    mined: dug.length - 1,
    blocks,
    looks,
    ...(Object.keys(left).length ? { left } : {}),
    stoppedBecause,
    ...(missed > 0 ? { missedDrops: missed } : {}),
    ...(dropsLeft.length > 0 ? { dropsLeft } : {}),
    ...(caught > 0 ? { caughtDrops: caught } : {})
  };
}

// ---- 6o: coal along the way --------------------------------------------------------------------------
// The owner, 2026-11-21 (translated): "It would be good if the agent could cook with coal. Now it often uses wood
// for it and keeps going up to the surface for it. So let the agent also mine coal along the way, which it can use
// for cooking." While the bot carries little coal, a coal ore in reach and in sight (the same rule as a vein's next
// block: never through rock, never beyond a player's reach) is mined where the bot happens to be, with its vein
// (mine's vein, above), by the body (cook.ts: before a program's walk or dig, and between programs).

/** Coal and charcoal carried under this: coal ore in reach and sight is taken along the way. */
export const COAL_LOW = 16;
/** The coal ores (the deepslate one too). */
export const COAL_ORES: readonly string[] = ["coal_ore", "deepslate_coal_ore"];

/**
 * 11s, the owner's word (2026-11-27): the gold found on the way goes along for the golden helmet (goldHelmet.ts). The
 * overworld's gold ores, taken along the way by the same rule while the helmet wants gold (cook.ts); nether gold ore is
 * the Nether's first job, the model's (earlyGear.ts netherGoldWords).
 */
export const GOLD_ORES: readonly string[] = ["gold_ore", "deepslate_gold_ore"];

/** Coal and charcoal carried (charcoal burns as coal does). */
export function coalCarried(inventory: Record<string, number>): number {
  return (inventory.coal ?? 0) + (inventory.charcoal ?? 0);
}

/** The nearest coal ore in reach and sight from `eye` (oreInReach of COAL_ORES), or null. */
export function coalInReach(bot: VeinBot, eye: Vec3, skip: ReadonlySet<string> = new Set()): Vec3 | null {
  return oreInReach(bot, eye, COAL_ORES, skip);
}

/**
 * The nearest ore of `ores` in reach and sight from `eye` (a face of it seen within BLOCK_INTERACTION_RANGE, nothing in
 * the way: blockSight), not refused for what lies round it (veinRefusal: lava or water at it, gravel over it), not
 * in `skip`; null when none. Looks at the cells within reach of the eyes only. 11s: coal's rule for any ore (gold too).
 */
export function oreInReach(bot: VeinBot, eye: Vec3, ores: readonly string[], skip: ReadonlySet<string> = new Set()): Vec3 | null {
  if (ores.length === 0) return null;
  const r = Math.ceil(BLOCK_INTERACTION_RANGE);
  const found: Array<{ cell: Vec3; d: number }> = [];
  const base = eye.floored();
  for (let dx = -r; dx <= r; dx++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dz = -r; dz <= r; dz++) {
        const cell = base.offset(dx, dy, dz);
        if (nearestPoint(eye, cell) > BLOCK_INTERACTION_RANGE) continue;
        const name = bot.blockAt(cell)?.name;
        if (!name || !ores.includes(name) || skip.has(key(cell))) continue;
        if (veinRefusal(bot, cell)) continue;
        if (!("sight" in blockSight(bot.world as never, eye, cell))) continue;
        found.push({ cell, d: eye.distanceTo(cell.offset(0.5, 0.5, 0.5)) });
      }
    }
  }
  return found.sort((a, b) => a.d - b.d)[0]?.cell ?? null;
}

/** For the book of cells a take along the way failed at (cook.ts). */
export function cellKey(p: Vec3Like): string {
  return key(p);
}

// Round wdig1 (docs/phases/wdig1.md): a dig from the water, as a player makes it. The owner's word of 2026-12-12 (translated): at or
// in water, best a block placed and stood on, its top at the water's surface or one block below it; otherwise no jumping while
// digging: sink with the target in the crosshair, and rise a little now and then. The case is tobyclara2's run 6-2
// (vb-tobyclara2-06-toby-r2): a coal ore dug from the sea afloat; the bot sank 3.3 blocks in 7.5 s, and the dig went on, with no
// look, until the ore broke after mc.mine had returned (dig1, digWatch.ts, now gives such a dig up when its block leaves the
// crosshair).
//
// Why the stand: the game digs five times slower with the eyes in water (no Aqua Affinity) and five times again off the ground;
// afloat in the sea a stone with an iron pickaxe takes 9.4 s instead of 0.4, and the body sinks out of reach meanwhile. Standing on
// a block whose top is one under the water's top cell (the feet in the top cell, the eyes over the surface) the dig is a dry one.
// 4o's readiness (underwater.ts readyToWorkUnderWater) swims the bot down onto a floor near it when its eyes are under water: on
// the floor the eyes stay in the water, five times slower.
//
// The rule, in mc.mine's and mc.collect's dig of one block (blocks.ts digOne), before 4o's readiness:
// - the stand (standCell, standForDig): the feet in water and the bot not standing with its eyes out of it, the water's top cell T
//   at most two over the feet's cell, the cell S under it in the bot's column (T - 1) water, with a solid face beside or under it
//   to click, and the block to dig within reach of the eyes as they will be on it: jump held (it swims up) until the body is out of
//   S, a throwaway block carried (cobblestone, dirt and the like: none that falls) placed into S as any place is (vanilla.ts's
//   rules: a face in sight, the box out of the cell, no walk), then the jump let go and the bot settled on it. Said in the result.
//   The block stays (the owner's word names no taking back).
// - else the keel (keelStep, withKeel), while the dig goes on with the feet in water: no jump while the bot stands (on a floor:
//   a jump would lift it off, five times slower); afloat it sinks with the jump let go, and swims up a little (jump held) when its
//   eyes are SINK_BAND under where they were at the dig's start or the block's nearest point is beyond REACH_KEEP, until the eyes
//   are back within RISE_TO of the start. The look on the block is dig1's (the watch turns it each tick).
// Knobs waterDigKnobs.stand and .keel (WDIG1=off: neither, the line 928ecdf3+dig1; WDIG1=keel: the keel alone).
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { holdsWater } from "./breathing";
import { waitFor, type ActionContext } from "./context";
import { bodyCells } from "./wayOut";

function knobsFromEnv(): { stand: boolean; keel: boolean } {
  const v = (process.env.WDIG1 ?? "").trim().toLowerCase();
  if (v === "off" || v === "line") return { stand: false, keel: false };
  if (v === "keel") return { stand: false, keel: true };
  return { stand: true, keel: true };
}

/** wdig1: the stand and the keel; both off, the line (a dig from the water as dig1 left it). */
export const waterDigKnobs = knobsFromEnv();

const EYE = 1.62;
const REACH = 4.5;
/** The stand only with the block this much within the reach from the eyes on it. */
const STAND_REACH = REACH - 0.25;
/** The water's top cell at most this many cells over the feet's cell (the swim up to the surface before the place). */
const RISE_CELLS = 2;
/** The keel: swims up once the eyes are this far under the dig's start (blocks). */
export const SINK_BAND = 0.8;
/** The keel: up to within this of the start's eyes. */
export const RISE_TO = 0.15;
/** The keel: swims up too once the block's nearest point is beyond this from the eyes. */
export const REACH_KEEP = REACH - 0.4;
/** The stand's place tried on this many bobs at most. */
const STAND_TRIES = 3;
/** Blocks set as a stand, most carried first: none that falls, none worth keeping. */
export const STAND_BLOCKS = ["cobblestone", "cobbled_deepslate", "dirt", "netherrack", "andesite", "diorite", "granite", "tuff", "blackstone", "stone", "deepslate"];
const OPENS = /door|gate|chest|barrel|furnace|table|anvil|bed$|button|lever|shulker|hopper|dispenser|dropper|smoker|loom|stonecutter|grindstone|lectern|cartography|smithing|enchanting|brewing|beacon|bell|note_block|jukebox|crafter|trapped/;

type BlockAt = (p: Vec3) => Pick<Block, "name" | "boundingBox"> | null;

const SIDES = [new Vec3(0, -1, 0), new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)];

/** The nearest point of a block's cell to `eyes`, and its distance. */
export function nearestOfCell(eyes: Vec3Like, cell: Vec3Like): number {
  const clamp = (v: number, lo: number): number => Math.max(lo, Math.min(lo + 1, v));
  const dx = clamp(eyes.x, cell.x) - eyes.x;
  const dy = clamp(eyes.y, cell.y) - eyes.y;
  const dz = clamp(eyes.z, cell.z) - eyes.z;
  return Math.hypot(dx, dy, dz);
}

export interface StandPlan {
  /** The cell the block goes into (T - 1 in the bot's column). */
  cell: Vec3;
  /** The water's top cell over it. */
  top: number;
  /** A solid block beside or under the cell, to click. */
  against: Vec3;
}

/**
 * wdig1: where a block to stand on goes, from `feet` (the bot's position) for a dig of `target`, or null: the feet in water, the
 * water's top cell T at most RISE_CELLS over the feet's cell with open air over it (no ceiling of blocks: the swim up), the cell
 * T - 1 in the bot's column water and not the target, a solid block beside or under it to click (not one that opens), and the
 * target within STAND_REACH of the eyes on it. `standing`: the bot on the ground with its eyes out of the water needs none.
 */
export function standCell(blockAt: BlockAt, feet: Vec3Like, target: Vec3Like, standing: boolean): StandPlan | null {
  const x = Math.floor(feet.x);
  const z = Math.floor(feet.z);
  const fy = Math.floor(feet.y + 0.05);
  if (!holdsWater(blockAt(new Vec3(x, fy, z)) as Block | null)) return null;
  const eyesIn = holdsWater(blockAt(new Vec3(x, Math.floor(feet.y + EYE), z)) as Block | null);
  if (standing && !eyesIn) return null;
  let top = fy;
  while (top - fy <= RISE_CELLS && holdsWater(blockAt(new Vec3(x, top + 1, z)) as Block | null)) top++;
  if (top - fy > RISE_CELLS) return null;
  const over = blockAt(new Vec3(x, top + 1, z));
  if (!over || over.boundingBox !== "empty") return null;
  const cell = new Vec3(x, top - 1, z);
  if (cell.x === Math.floor(target.x) && cell.y === Math.floor(target.y) && cell.z === Math.floor(target.z)) return null;
  if (!holdsWater(blockAt(cell) as Block | null) || blockAt(cell)?.boundingBox !== "empty") return null;
  const eyesOn = new Vec3(x + 0.5, top + EYE, z + 0.5);
  if (nearestOfCell(eyesOn, target) > STAND_REACH) return null;
  // The stand must not hide the block: a block of the wall under the stand's top beside it is behind the stand itself.
  if (!seenFrom(blockAt, eyesOn, target, cell)) return null;
  for (const side of SIDES) {
    const n = cell.plus(side);
    const b = blockAt(n);
    if (!b || b.boundingBox !== "block" || holdsWater(b as Block) || OPENS.test(b.name)) continue;
    return { cell, top, against: n };
  }
  return null;
}

/**
 * wdig1 (pure): a point of the block's open faces that the eyes see within STAND_REACH, past nothing solid and not through
 * `also` (the stand to be set). Sampled along the line every 0.05: a reckoning for the choice of the stand only; the dig's
 * own sight rules (vanilla.ts blockSight) judge the dig.
 */
export function seenFrom(blockAt: BlockAt, eyes: Vec3, target: Vec3Like, also: Vec3): boolean {
  const t = new Vec3(Math.floor(target.x), Math.floor(target.y), Math.floor(target.z));
  const solid = (c: Vec3): boolean => c.equals(also) || blockAt(c)?.boundingBox === "block";
  for (const side of FACES) {
    if (solid(t.plus(side))) continue;
    for (const [u, v] of FACE_POINTS) {
      const point = facePoint(t, side, u, v);
      const length = eyes.distanceTo(point);
      if (length > STAND_REACH) continue;
      const steps = Math.ceil(length / 0.05);
      let clear = true;
      for (let i = 1; i < steps && clear; i++) {
        const at = eyes.plus(point.minus(eyes).scaled(i / steps));
        const c = at.floored();
        if (!c.equals(t) && solid(c)) clear = false;
      }
      if (clear) return true;
    }
  }
  return false;
}

const FACES = [new Vec3(0, 1, 0), ...SIDES];

/** Points of a face, as shares of its two axes. */
const FACE_POINTS: ReadonlyArray<readonly [number, number]> = [
  [0.5, 0.5],
  [0.15, 0.15],
  [0.85, 0.15],
  [0.15, 0.85],
  [0.85, 0.85]
];

function facePoint(cell: Vec3, side: Vec3, u: number, v: number): Vec3 {
  const inset = 0.001;
  if (side.x !== 0) return new Vec3(cell.x + (side.x > 0 ? 1 + inset : -inset), cell.y + u, cell.z + v);
  if (side.y !== 0) return new Vec3(cell.x + u, cell.y + (side.y > 0 ? 1 + inset : -inset), cell.z + v);
  return new Vec3(cell.x + u, cell.y + v, cell.z + (side.z > 0 ? 1 + inset : -inset));
}

/** wdig1: the keel's jump for this tick: held while rising, let go else; `rising` is the state carried from tick to tick. */
export function keelStep(state: { rising: boolean }, s: { inWater: boolean; onGround: boolean; eyesY: number; startEyesY: number; reachNow: number }): { rising: boolean; jump: boolean } {
  if (!s.inWater || s.onGround) return { rising: false, jump: false };
  let rising = state.rising;
  if (!rising && (s.eyesY < s.startEyesY - SINK_BAND || s.reachNow > REACH_KEEP)) rising = true;
  else if (rising && s.eyesY >= s.startEyesY - RISE_TO && s.reachNow <= REACH_KEEP) rising = false;
  return { rising, jump: rising };
}

/** wdig1: what the stand and the keel did, per bot (the server test reads it). */
export interface WaterDigReport {
  stands: number;
  standFailed: number;
  keels: number;
  /** Ticks the keel held jump. */
  riseTicks: number;
}

const reports = new WeakMap<Bot, WaterDigReport>();

export function waterDigReport(bot: Bot): WaterDigReport {
  let r = reports.get(bot);
  if (!r) {
    r = { stands: 0, standFailed: 0, keels: 0, riseTicks: 0 };
    reports.set(bot, r);
  }
  return r;
}

const ticks = (bot: Bot, n: number): Promise<void> =>
  new Promise((resolve) => {
    let left = n;
    const on = (): void => {
      if (--left > 0) return;
      bot.removeListener("physicsTick", on);
      resolve();
    };
    bot.on("physicsTick", on);
  });

/**
 * wdig1: before a dig of `target` from the water, a block placed to stand on (see the top), with `place` (blocks.ts's place, no
 * walk). The words of what was done, or null when nothing was (no stand there, nothing to set, or the place failed: the keel's).
 */
export async function standForDig(ctx: ActionContext, target: Vec3, place: (item: string, cell: Vec3) => Promise<unknown>): Promise<string | null> {
  const { bot } = ctx;
  if (!waterDigKnobs.stand || !bot.entity || (bot as unknown as { vehicle?: unknown }).vehicle) return null;
  const blockAt = (p: Vec3): Block | null => bot.blockAt(p);
  const plan = standCell(blockAt, bot.entity.position, target, bot.entity.onGround);
  if (!plan) return null;
  const count = (name: string): number => bot.inventory.items().filter((i) => i.name === name).reduce((a, i) => a + i.count, 0);
  const item = STAND_BLOCKS.map((n) => ({ n, c: count(n) })).filter((x) => x.c > 0).sort((a, b) => b.c - a.c)[0]?.n;
  if (!item) return null;
  const report = waterDigReport(bot);
  const out = (): boolean => !bodyCells(bot.entity.position).some((c) => c.equals(plan.cell)) && bot.entity.position.y >= plan.top - 0.02;
  let placed = false;
  bot.setControlState("jump", true);
  try {
    // Up out of the cell (the swim up to the surface, a bob over it), the place on a bob; three bobs at most.
    for (let attempt = 0; attempt < STAND_TRIES && !placed; attempt++) {
      if (!(await waitFor(ctx, out, 3000, 50))) break;
      try {
        await place(item, plan.cell);
        placed = true;
      } catch (error) {
        if ((error as { code?: string }).code === "aborted") throw error;
      }
    }
  } finally {
    bot.setControlState("jump", false);
  }
  if (!placed) {
    report.standFailed += 1;
    return null;
  }
  // Down onto it.
  await waitFor(ctx, () => bot.entity.onGround, 2000, 50);
  await ticks(bot, 2);
  report.stands += 1;
  const p = plan.cell;
  return `stood on ${item} placed at (${p.x}, ${p.y}, ${p.z}) in the water, its top one under the water's top, to dig with the eyes out of the water`;
}

/**
 * wdig1: runs `dig` (the dig of `target`) under the keel (see the top) when the feet are in water; the jump it pressed let go at
 * the end. A dig on dry ground runs as it is.
 */
export async function withKeel<T>(bot: Bot, target: Vec3, dig: () => Promise<T>): Promise<T> {
  const feetIn = (): boolean => holdsWater(bot.blockAt(bot.entity.position.offset(0, 0.05, 0).floored()));
  if (!waterDigKnobs.keel || !bot.entity || !feetIn()) return dig();
  const report = waterDigReport(bot);
  report.keels += 1;
  const startEyesY = bot.entity.position.y + EYE;
  let state = { rising: false };
  let pressed = false;
  const onTick = (): void => {
    if (!bot.entity) return;
    const eyes = bot.entity.position.offset(0, EYE, 0);
    const next = keelStep(state, { inWater: feetIn(), onGround: bot.entity.onGround, eyesY: eyes.y, startEyesY, reachNow: nearestOfCell(eyes, target) });
    state = { rising: next.rising };
    if (next.jump) report.riseTicks += 1;
    if (next.jump !== bot.getControlState("jump")) bot.setControlState("jump", next.jump);
    pressed = pressed || next.jump;
  };
  // No jump from the start: what held it before (a walk's swim, the treading) lets go.
  bot.setControlState("jump", false);
  bot.on("physicsTick", onTick);
  try {
    return await dig();
  } finally {
    bot.removeListener("physicsTick", onTick);
    if (pressed || bot.getControlState("jump")) bot.setControlState("jump", false);
  }
}

import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { guarded, throwIfAborted, waitFor, type ActionContext } from "./context";
import { stepIntoNest } from "./nest";
import { ActionError } from "./errors";
import { pickTool, place } from "./blocks";
import { equipUnlocked } from "./items";
import { roundPos, runGoal, stopNavigation } from "./nav";
import { PILLAR_DROP_TAKEN, standingCell } from "./pillar";
import { canDrop, dropOffTop, onPillarUp } from "./drops";
import { recentHits } from "./threats";
import { airTrailOf } from "./airPocket";
import { bareDepthOf } from "./bareDepth";
import { carriedNow, carriesPickaxe, fillFrom, needsPickaxe, stoneKeepOf } from "./pickaxePlan";
import { breaksWithoutDrop, chooseTool, dugByHand } from "./tools";
import type { CaveTest, StairCaveGuard } from "./bareCave";
import { bodyWebRefusal } from "./cobweb";
import { SEARCH_MAX, WALK_MAX, drySpotKnobs, drySpotOf } from "./drySpot";
import { seenNow } from "./perception";

export type Direction = "north" | "south" | "east" | "west";

const DIRECTIONS: Record<Direction, Vec3> = {
  north: new Vec3(0, 0, -1),
  south: new Vec3(0, 0, 1),
  east: new Vec3(1, 0, 0),
  west: new Vec3(-1, 0, 0)
};

const AIR = new Set(["air", "cave_air", "void_air"]);
const LIQUID = new Set(["water", "lava", "bubble_column"]);
const FALLING = new Set(["gravel", "sand", "red_sand", "suspicious_gravel", "suspicious_sand"]);
const FACES = [new Vec3(0, 1, 0), new Vec3(0, -1, 0), new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)];
/** Below this the overworld floor is bedrock, which cannot be dug. */
const LOWEST_TARGET_Y = -58;
/** How far a step may drop into an open space without fall damage. */
const MAX_DROP = 3;
const LOOKAHEAD_STEPS = 4;
/** 8f: the trail's points this young at a digDown's start show the step the bot came down by (wayBackUnder). */
const CAME_BY_MS = 10000;

export interface DigDownOptions {
  /** Which way the staircase starts. Default: the first direction whose next steps look clear. It turns by itself when blocked. */
  direction?: Direction;
  /** Stop after this many steps. Default 200. */
  maxSteps?: number;
  /** 7w: below y 0 bare with no iron all the same (bareDepth.ts: without it the stair stops at y 0 then). */
  deep?: boolean;
  /**
   * 12e: the water a step may seal, face by face, with carried blocks (default 1: a single face, as before), and with more
   * than one the water in the step's own cells too (a block set into it, then dug dry). The stronghold search's stair
   * over the start (strongholdSearch.ts) passes more: an aquifer in the rock over a start (the 12e drill's surface arm at
   * (-6480, -12176), y 40) had water at two faces or more of every step, and the stair could not go on.
   */
  sealFaces?: number;
  /**
   * 16p (docs/phases/16p.md): the ways to start in, best first: the first whose next steps look clear (as with no
   * direction), else the first; a turn tries them first too. The strip mine's stair started again a few blocks on passes
   * the ways away from where it stopped. `direction` wins over it.
   */
  ways?: Direction[];
}

export interface DigDownResult {
  position: Vec3Like;
  /** True when the bot's feet are at or below the target y. */
  reached: boolean;
  steps: number;
  direction: Direction;
  /** Blocks dug, by name (stone, ores). Their drops are picked up on the way down. */
  dug: Record<string, number>;
  /** Blocks in the way that no carried tool could harvest; they were dug through and dropped nothing. */
  lost?: Record<string, number>;
  /** Water faces it sealed and floors it laid over holes, with carried blocks. */
  fixes?: { sealedWater: number; floorsLaid: number };
  /** Why it stopped early: every direction blocked, a step it could not take, the step limit, or an attack (6a: mob hits coming fast). */
  stoppedBecause?: string;
  /** When it stopped because every direction was blocked: what each one showed. */
  tried?: Array<{ direction: Direction; problem: string }>;
  /**
   * 10d: the step's walk was refused by the call's cave guard (bareCave.ts, out of full gear: its way into an open cave):
   * the cave's cell on the way, the step's cells filled again (its opening shut), those left open (the call's own dig,
   * shut off from the cave), and why the opening is still open when it is.
   */
  cave?: { at: Vec3Like; filled: Vec3Like[]; open: Vec3Like[]; shut: boolean; why?: string };
  /** wdig2 (drySpot.ts): refused at its start for water beside the stair, it walked to dry ground and dug from there. */
  dry?: string;
}

/**
 * 13n2, the owner's word (2026-11-29: "stop digDown before a cave"): the model's mc.digDown out of full gear (bareCave.ts
 * stairCaveGuard) stops before a step that breaks into an open cave (caveAtStep), and seals what of its own stair opens
 * into one. z12h-s8 (13.2 min, the line 09d23ace): bare, its stair west along a lush cave's wall; the next step's floor
 * cell, (-8822, 22, -4227), was the cave's top, open three down to stone: "a cave floor at most three below: the bot walks
 * down into it" (stepHazard), the bot fell into the cave, a creeper under it, and died in it 3.8 minutes later. In full
 * gear that rule stands (stepHazard walks into a cave floor at most three below, a deeper one is floored over); out of
 * full gear the stop comes first, before the step's cells are dug. `on` false (DIGDOWN_CAVE_STOP=off): the line's stair.
 */
export const stairCaveKnobs = {
  on: (process.env.DIGDOWN_CAVE_STOP ?? "on").trim().toLowerCase() !== "off",
  /**
   * 17e2 (docs/phases/17e2.md), the owner's word on 17e's open point 1 (2026-12-02: "yes, close the gap, a cave is a cave even
   * if a stair starts there"): the cave rule's look (caveAtStep) before a step's fill too, not only before its dig.
   * z17d-s5's second stair (the line f6d87da5, 3144.9 to 3179.7 s): at its 8th step north the floor under the step, (-7887,
   * 47, 13555), was the top of the cave its first stair had opened, 5 deep: stepHazard's "an open drop of more than 3", filled
   * with a carried block first, and the fill's place walked to a face of that cell, which only the cave shows: up the stair,
   * down the first stair and through its opening into the cave's mouth, where the low-health flight began on a ledge (17e's
   * death). The cave rule (13n2) came after the fill and never looked. `false`: the line's order (the fill first).
   */
  beforeFill: (process.env.DIGDOWN_CAVE_BEFORE_FILL ?? "on").trim().toLowerCase() !== "off"
};

/**
 * 13n2: the open cave's cell (`isCave`, bareCave.ts caveCellTest) that the next step's dig opens into, else null (pure):
 * the step's floor (the cell under its feet cell), else a cell beside one of the step's three cells (the head room at the
 * level it leaves, the feet's and the head's of the new step), over its top or under its feet, not one of the step's
 * cells nor of the stair's own (`own`).
 */
export function caveAtStep(isCave: CaveTest, ahead: Vec3, own: (c: Vec3) => boolean): Vec3 | null {
  const cells = [ahead.offset(0, 1, 0), ahead, ahead.offset(0, -1, 0)];
  const floor = ahead.offset(0, -2, 0);
  if (isCave(floor.x, floor.y, floor.z)) return floor;
  for (const c of cells) {
    for (const f of FACES) {
      const n = c.plus(f);
      if (cells.some((s) => s.equals(n)) || own(n)) continue;
      if (isCave(n.x, n.y, n.z)) return n;
    }
  }
  return null;
}

/**
 * 13n2: the stair's own open cells (each step's three, `stair` its feet cells) that touch an open cave's cell at a face
 * (pure): what of the stair opens into a cave, to be filled. None where the stop came before every opening.
 */
export function stairOpenings(isCave: CaveTest, nameAt: NameAt, stair: readonly Vec3[], own: (c: Vec3) => boolean): Vec3[] {
  const out: Vec3[] = [];
  for (const s of stair) {
    for (let dy = 0; dy <= 2; dy++) {
      const c = s.offset(0, dy, 0);
      if (!AIR.has(nameAt(c) ?? "") || out.some((o) => o.equals(c))) continue;
      if (FACES.some((f) => {
        const n = c.plus(f);
        return !own(n) && isCave(n.x, n.y, n.z);
      })) out.push(c);
    }
  }
  return out;
}

/** 13n2: the stair's openings into the cave (stairOpenings) filled from where the bot stands (no walk), its body's cells left. */
async function sealStairFromCave(ctx: ActionContext, isCave: CaveTest, at: Vec3, stair: readonly Vec3[], own: (c: Vec3) => boolean): Promise<NonNullable<DigDownResult["cave"]>> {
  const { bot } = ctx;
  const nameAt: NameAt = (p) => bot.blockAt(p)?.name;
  const p = bot.entity.position;
  const body = [Math.floor(p.y + 0.05), Math.floor(p.y + 1.75)].map((y) => new Vec3(Math.floor(p.x), y, Math.floor(p.z)));
  const filled: Vec3Like[] = [];
  let why: string | undefined;
  for (const cell of stairOpenings(isCave, nameAt, stair, own)) {
    if (body.some((b) => b.equals(cell))) continue;
    const block = filler(bot);
    if (!block) {
      why = "no block carried to fill it";
      break;
    }
    try {
      await place(ctx, block, cell, { stayPut: true });
      filled.push({ x: cell.x, y: cell.y, z: cell.z });
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
      why = `the fill at ${fmt(cell)} failed: ${error instanceof Error ? error.message.slice(0, 120) : String(error)}`;
    }
  }
  const left = stairOpenings(isCave, nameAt, stair, own).map((c) => ({ x: c.x, y: c.y, z: c.z }));
  return { at: { x: at.x, y: at.y, z: at.z }, filled, open: left, shut: left.length === 0, ...(left.length > 0 ? { why: why ?? `${left.map(fmt).join(", ")} where the bot stands` } : {}) };
}

const fmt = (p: Vec3Like): string => `(${p.x}, ${p.y}, ${p.z})`;
const isOpen = (name: string | undefined): boolean => name === undefined || AIR.has(name);

interface Hazard {
  kind: "lava" | "water" | "drop" | "unloaded" | "stair" | "web" | "nest";
  /** The cell to fill to make the step safe: the water cell, or the missing floor. */
  at: Vec3;
  text: string;
  /** Only a single water face next to the step, or a hole under it, can be filled with a block. */
  fillable: boolean;
}

type NameAt = (p: Vec3) => string | undefined;

/**
 * 8f: the step's middle cell (at the feet's height) is the floor of a stand one up that the bot came down by (`cameBy`:
 * its own stair's steps, the trail of where it stood): the way back up, which the step would dig out from under itself
 * (pure). z2c-s7 (36.0 min): digDown's stair, blocked by water ahead at (-16256, 30, 13177), turned to the first
 * direction not tried, the way it had come, and dug the floor of its own last step at (-16256, 30, 13178); its next
 * steps went down beside the water into a hole over it, under a stair now broken a step up. Its words, or null.
 */
export function wayBackUnder(nameAt: NameAt, feet: Vec3, dir: Vec3, cameBy: (c: Vec3) => boolean): string | null {
  const ahead = feet.plus(dir);
  const over = ahead.offset(0, 1, 0);
  const floor = nameAt(ahead);
  if (floor === undefined || isOpen(floor) || LIQUID.has(floor)) return null;
  const feetCell = nameAt(over);
  const headCell = nameAt(over.offset(0, 1, 0));
  if (!isOpen(feetCell) || !isOpen(headCell) || feetCell === undefined || headCell === undefined || !cameBy(over)) return null;
  return `${fmt(ahead)} is the floor of the step one up at ${fmt(over)}, the way back up the stair: a step that way digs it out from under itself`;
}

/** What would make the step from `feet` in `dir` unsafe, or null when it is fine. */
function stepHazard(bot: Bot, feet: Vec3, dir: Vec3, cameBy: (c: Vec3) => boolean = () => false, sealFaces = 1): Hazard | null {
  const ahead = feet.plus(dir);
  // 8f: never the way back up out from under the stair.
  const back = wayBackUnder((p) => bot.blockAt(p)?.name, feet, dir, cameBy);
  if (back) return { kind: "stair", at: ahead, text: back, fillable: false };
  // nest1 (nest.ts): not into the reach of a nest of cave spider spawners.
  const nest = stepIntoNest(bot, feet, ahead.offset(0, -1, 0));
  if (nest) return { kind: "nest", at: new Vec3(nest.at.x, nest.at.y, nest.at.z), text: nest.text, fillable: false };
  const cells = [ahead.offset(0, 1, 0), ahead, ahead.offset(0, -1, 0)];
  const water: Vec3[] = [];
  for (const cell of cells) {
    const name = bot.blockAt(cell)?.name;
    if (name === undefined) return { kind: "unloaded", at: cell, text: `the world at ${fmt(cell)} is not loaded`, fillable: false };
    if (name === "lava") return { kind: "lava", at: cell, text: `lava at ${fmt(cell)}`, fillable: false };
    if (LIQUID.has(name)) return { kind: "water", at: cell, text: `${name} at ${fmt(cell)}`, fillable: sealFaces > 1 && name === "water" };
    // 20e3 (cobweb.ts cobwebKnobs.bodyDigs, docs/phases/20e3.md): a cobweb in the step's cells with neither a sword nor shears
    // carried is not broken by hand: the stair turns from it, as from lava.
    const web = bodyWebRefusal(bot, name, cell);
    if (web) return { kind: "web", at: cell, text: web, fillable: false };
    for (const face of FACES) {
      const near = bot.blockAt(cell.plus(face));
      if (!near) continue;
      if (near.name === "lava") return { kind: "lava", at: near.position, text: `lava at ${fmt(near.position)}`, fillable: false };
      if (near.name === "water" && !water.some((w) => w.equals(near.position))) water.push(near.position.clone());
    }
  }
  if (water.length > 0) {
    return { kind: "water", at: water[0], text: `water at ${water.map(fmt).join(", ")}`, fillable: water.length <= sealFaces };
  }
  // The block the bot will stand on after the step: open space means a drop.
  const floor = ahead.offset(0, -2, 0);
  // 20e3: a cobweb for the step's floor holds no foot (the box sinks into it): with no sword or shears, the stair turns from it too.
  const webFloor = bodyWebRefusal(bot, bot.blockAt(floor)?.name, floor);
  if (webFloor) return { kind: "web", at: floor, text: `under the step: ${webFloor}`, fillable: false };
  if (isOpen(bot.blockAt(floor)?.name)) {
    let depth = 1;
    while (depth <= MAX_DROP + 1 && isOpen(bot.blockAt(floor.offset(0, -depth, 0))?.name)) depth += 1;
    const landing = bot.blockAt(floor.offset(0, -depth, 0))?.name;
    if (landing === "lava") return { kind: "lava", at: floor.offset(0, -depth, 0), text: `lava below ${fmt(ahead.offset(0, -1, 0))}`, fillable: false };
    if (depth > MAX_DROP || (landing && LIQUID.has(landing))) {
      return { kind: "drop", at: floor, text: `an open drop of more than ${MAX_DROP} blocks below ${fmt(ahead.offset(0, -1, 0))}`, fillable: true };
    }
    // A cave whose floor is at most three below: the bot walks down into it.
  }
  return null;
}

/**
 * 6a: under attack the descent stops (r1 R187: a zombie followed the bot down its stair and hit
 * it 18 times in 35 s, health 20 to 0, while the steps went on, no reflex answering): two hits by a
 * mob within ATTACK_WINDOW_MS, or one at UNDER_ATTACK_HEALTH or less. The reflexes answer a hit
 * themselves; this is for when none does, and so the program is told.
 */
const ATTACK_WINDOW_MS = 5000;
const UNDER_ATTACK_HEALTH = 12;

/** Why the descent must stop for the hits since `since`, or null. Where the attacker is, as the stair runs (`dir`). */
export function attackedWhy(bot: Bot, since: number, dir: Vec3, now = Date.now()): string | null {
  const hits = recentHits(bot, ATTACK_WINDOW_MS, now).filter((h) => h.t >= since && (bot.entities[h.id]?.type as string | undefined) !== "player");
  if (hits.length === 0 || (hits.length < 2 && bot.health > UNDER_ATTACK_HEALTH)) return null;
  const last = hits[hits.length - 1];
  const e = bot.entities[last.id];
  let where = "";
  if (e?.position && bot.entity) {
    const d = e.position.minus(bot.entity.position);
    const along = d.x * dir.x + d.z * dir.z;
    const up = Math.round(d.y * 10) / 10;
    where = ` ${Math.round(e.position.distanceTo(bot.entity.position) * 10) / 10} off, ${along < -0.3 ? "behind" : along > 0.3 ? "ahead" : "beside"}${up >= 0.5 ? ` and ${up} above` : up <= -0.5 ? ` and ${-up} below` : ""} (#${last.id})`;
  }
  const names = [...new Set(hits.map((h) => h.name))].join(", ");
  return `under attack: ${hits.length} hit${hits.length === 1 ? "" : "s"} by ${names} in ${Math.round((now - hits[0].t) / 100) / 10} s, the last one${where}; health ${Math.round(bot.health * 10) / 10}/20. Fight it (mc.attack(${last.id})) or get away first, then dig on`;
}

/** A fall this long hurts: the game takes a point of health for every block beyond three. */
const HURTING_FALL = 4;

/**
 * What the bot stands on when two or more of its sides are a fall that hurts (a tower, a pillar's
 * top, a one-wide bridge in the air), said in words; null on the ground or in a cave. 16p: exported for the strip mine's
 * new start of its stair (no stand on a perch).
 */
export function perchOverFall(bot: Bot, feet: Vec3): string | null {
  const open = (p: Vec3): boolean => isOpen(bot.blockAt(p)?.name);
  let falls = 0;
  let deepest = 0;
  for (const dir of Object.values(DIRECTIONS)) {
    const side = feet.plus(dir);
    if (!open(side) || !open(side.offset(0, 1, 0))) continue;
    let drop = 0;
    while (drop < 64 && open(side.offset(0, -drop - 1, 0))) drop += 1;
    if (drop + 1 >= HURTING_FALL) {
      falls += 1;
      deepest = Math.max(deepest, drop + 1);
    }
  }
  return falls >= 2 ? `a perch with a fall of up to ${deepest} blocks on ${falls} sides` : null;
}

/**
 * 10d: the cave's cell when a walk was refused by the call's cave guard (bareCave.ts caveWalkVeto: missing_kit with the
 * cave's cell in its data), else null (pure).
 */
export function caveRefusedAt(error: unknown): Vec3Like | null {
  if (!(error instanceof ActionError) || error.code !== "missing_kit") return null;
  const c = error.data.cave as Partial<Vec3Like> | undefined;
  return c && typeof c.x === "number" && typeof c.y === "number" && typeof c.z === "number" ? { x: c.x, y: c.y, z: c.z } : null;
}

/**
 * 10d: which of a refused step's cells to fill, in order (pure): from the lowest up, each one open that touches open
 * space (a face) other than the step's own cells, the stair's (`own`: where the bot stood and the two cells over) and
 * those filled before it. The step's opening into the cave is then shut; what is left open is the call's own dig.
 */
export function stepCellsToShut(nameAt: NameAt, cells: readonly Vec3[], own: (c: Vec3) => boolean): Vec3[] {
  const filled: Vec3[] = [];
  const isStep = (c: Vec3): boolean => cells.some((s) => s.equals(c));
  const shutNow = (c: Vec3): boolean => filled.some((s) => s.equals(c));
  for (const cell of [...cells].sort((a, b) => a.y - b.y)) {
    if (!AIR.has(nameAt(cell) ?? "")) continue;
    const opens = FACES.some((f) => {
      const n = cell.plus(f);
      return !isStep(n) && !own(n) && !shutNow(n) && AIR.has(nameAt(n) ?? "");
    });
    if (opens) filled.push(cell);
  }
  return filled;
}

/** 10d: the refused step's cells filled where they open into the cave (stepCellsToShut), with carried blocks. */
async function shutStepFromCave(ctx: ActionContext, at: Vec3Like, cells: readonly Vec3[], own: (c: Vec3) => boolean): Promise<NonNullable<DigDownResult["cave"]>> {
  const { bot } = ctx;
  const filled: Vec3Like[] = [];
  let why: string | undefined;
  for (const cell of stepCellsToShut((p) => bot.blockAt(p)?.name, cells, own)) {
    // Asked again before each: the one under it filled may have shut it off already.
    if (!stepCellsToShut((p) => bot.blockAt(p)?.name, [cell], (c) => own(c) || cells.some((s) => s.equals(c))).length) continue;
    const block = filler(bot);
    if (!block) {
      why = "no block carried to fill it";
      break;
    }
    try {
      await place(ctx, block, cell);
      filled.push({ x: cell.x, y: cell.y, z: cell.z });
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
      why = `the fill at ${fmt(cell)} failed: ${error instanceof Error ? error.message.slice(0, 120) : String(error)}`;
      break;
    }
  }
  const left = stepCellsToShut((p) => bot.blockAt(p)?.name, cells, own);
  const open = cells.filter((c) => AIR.has(bot.blockAt(c)?.name ?? "")).map((c) => ({ x: c.x, y: c.y, z: c.z }));
  return { at, filled, open, shut: left.length === 0, ...(left.length > 0 ? { why: why ?? `${left.map(fmt).join(", ")} still open` } : {}) };
}

/** Plain blocks the descent may use to seal water or lay a floor; the most plentiful goes first. */
const FILLERS = ["cobblestone", "cobbled_deepslate", "dirt", "stone", "deepslate", "andesite", "diorite", "granite", "tuff", "netherrack", "blackstone"];

function filler(bot: Bot): string | null {
  const counts = new Map<string, number>();
  for (let i = 5; i < bot.inventory.slots.length; i++) {
    const item = bot.inventory.slots[i];
    if (item && FILLERS.includes(item.name)) counts.set(item.name, (counts.get(item.name) ?? 0) + item.count);
  }
  // 20d3 (docs/phases/20d3.md, the owner's 108; pickaxePlan.ts fillFrom, cobbleKeepKnobs.seal): the strip's stair is this descent; in
  // the Nether its fills spare 20d2's reserve of the overworld's stone (the last 11) while another filler is carried.
  return fillFrom([...counts.entries()], carriedNow(bot), stoneKeepOf(bot));
}

function chooseDirection(bot: Bot, feet: Vec3, preferred: Direction | undefined, cameBy: (c: Vec3) => boolean, ways: readonly Direction[] = []): Direction {
  if (preferred) return preferred;
  // 16p: the ways given first (the strip mine's new start: away from its stops), then the rest only with none given.
  const order = ways.length > 0 ? [...ways] : (Object.keys(DIRECTIONS) as Direction[]);
  // The first direction whose next steps look clear, so a staircase does not start toward water.
  for (const direction of order) {
    const dir = DIRECTIONS[direction];
    let clear = true;
    for (let k = 0; k < LOOKAHEAD_STEPS && clear; k++) clear = stepHazard(bot, feet.plus(dir.scaled(k)).offset(0, -k, 0), dir, cameBy) === null;
    if (clear) return direction;
  }
  return order[0];
}

/**
 * 9m: a cell in the step's hold of the hand that needs a pickaxe, none carried: the hold is left and the pickaxe made
 * outside it (digDown). The making crafts, and a craft takes the hand: inside the hold it waited for itself for good
 * (z9g-s6 at 88.37 min: the program stood 600 s, the hand held to the run's end, every meal and chore after it with it).
 */
class PickaxeWanted extends Error {
  constructor(readonly block: Block) {
    super(`a pickaxe wanted for ${block.name}`);
  }
}

/**
 * Digs one cell (and whatever falls into it) without walking anywhere. 9m: run in the hand's hold, so a pickaxe is not
 * made here: a block that needs one with none carried throws PickaxeWanted for the caller to make one outside the hold,
 * unless `pickaxeTried` (one was tried and none made: the dig as the line's without one).
 */
async function clearCell(ctx: ActionContext, cell: Vec3, dug: Record<string, number>, lost: Record<string, number>, pickaxeTried = false): Promise<void> {
  const { bot } = ctx;
  for (let attempt = 0; attempt < 10; attempt++) {
    throwIfAborted(ctx);
    const block = bot.blockAt(cell);
    if (!block || isOpen(block.name)) return;
    if (LIQUID.has(block.name)) throw new ActionError("failed", `${block.name} flowed into ${fmt(cell)}`);
    if (block.hardness === null || block.hardness < 0) {
      throw new ActionError("cannot_dig", `${block.name} at ${fmt(cell)} cannot be dug`);
    }
    // 20e3 (cobweb.ts cobwebKnobs.bodyDigs): never a cobweb by hand (stepHazard turns the stair from one first).
    const web = bodyWebRefusal(bot, block.name, cell);
    if (web) throw new ActionError("missing_tool", web, { block: "cobweb" });
    // A block no carried tool can harvest (say an ore that needs iron) is dug through and its drop
    // is lost, as long as there is a pickaxe; without one a staircase through stone would take forever.
    // 9f: none carried and the block needs one: one made first, of the best there is (pickaxeFirst.ts); 9m: outside the hold.
    if (!pickaxeTried && !carriesPickaxe(bot) && needsPickaxe(bot, block)) throw new PickaxeWanted(block);
    let tool: string | null;
    try {
      // 17b2 (tools.ts breakKnobs): the stair only breaks: what drops nothing with what is carried and needs no pickaxe (snow, a
      // cobweb) is broken all the same, with no pickaxe carried too.
      const breaks = breaksWithoutDrop(bot, block);
      tool = pickTool(bot, block, breaks);
      // 17b: snow dug with the hand (no shovel carried, tools.ts dugByHand): its drop lost, as the line counted it where it
      // dug it (with a pickaxe carried). 17b2: so whatever is broken so.
      if ((breaks || dugByHand(block.name)) && !chooseTool(bot, block, false).harvests) lost[block.name] = (lost[block.name] ?? 0) + 1;
    } catch (error) {
      const hasPickaxe = bot.inventory.slots.some((s, i) => i >= 5 && Boolean(s?.name.endsWith("_pickaxe")));
      if (!(error instanceof ActionError) || error.code !== "missing_tool" || !hasPickaxe) throw error;
      tool = pickTool(bot, block, true);
      lost[block.name] = (lost[block.name] ?? 0) + 1;
    }
    if (tool) await equipUnlocked(ctx, tool);
    const digMs = block.digTime(bot.heldItem?.type ?? null, false, false, !bot.entity.onGround, [], bot.entity.effects);
    try {
      await guarded(ctx, bot.dig(block, true), { timeoutMs: digMs + 5000, cancel: () => bot.stopDigging(), what: `digging ${block.name}` });
    } catch (error) {
      if (error instanceof ActionError) throw error;
      throw new ActionError("cannot_dig", `digging ${block.name} at ${fmt(cell)} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    dug[block.name] = (dug[block.name] ?? 0) + 1;
    await waitFor(ctx, () => bot.blockAt(cell)?.name !== block.name, 2000, 50);
    // Gravel or sand above slides down into the gap; give it a moment to land, then go again.
    if (FALLING.has(bot.blockAt(cell.offset(0, 1, 0))?.name ?? "")) await waitFor(ctx, () => !isOpen(bot.blockAt(cell)?.name), 1500, 50);
  }
  throw new ActionError("failed", `${fmt(cell)} keeps filling up (falling gravel or sand?)`);
}

/**
 * Digs a staircase down to `targetY` (rounded down), one block down per step, so the bot can walk
 * back up the same way. Before every step it looks at the three blocks it is about to dig and the
 * ground it will stand on: a single water face is sealed and a deep hole floored with a carried
 * block, a cave floor at most three below is walked into, and lava or anything else it cannot
 * mend makes it turn to another direction; when none is left it stops and says what each showed.
 */
export async function digDown(ctx: ActionContext, targetYValue: unknown, options: DigDownOptions = {}, caveGuard: StairCaveGuard | null = null, walkedDry = false): Promise<DigDownResult> {
  const { bot } = ctx;
  if (typeof targetYValue !== "number" || !Number.isFinite(targetYValue)) {
    throw new ActionError("invalid_argument", `digDown needs a target y, got ${JSON.stringify(targetYValue)}`);
  }
  const targetY = Math.floor(targetYValue);
  if (options.direction !== undefined && !(options.direction in DIRECTIONS)) {
    throw new ActionError("invalid_argument", `direction must be north, south, east or west, got ${JSON.stringify(options.direction)}`);
  }
  const startFeet = standingCell(bot) ?? bot.entity.position.floored();
  // 12f (the owner's word, 2026-11-27): down off one of the End's pillars with a full water bucket, the drop off its edge
  // first (g3f-fix-1: mc.digDown(60) into its obsidian, 9.4 s a block, the dragon striking through the blocks); with no
  // drop taken it digs its staircase as before, and without water too.
  if (onPillarUp(bot) && canDrop(bot)) {
    const account = (await dropOffTop(ctx)) ?? "";
    if (PILLAR_DROP_TAKEN.test(account)) {
      const at = standingCell(bot) ?? bot.entity.position.floored();
      return { position: roundPos(bot.entity.position), reached: at.y <= targetY, steps: 0, direction: options.direction ?? "north", dug: {}, stoppedBecause: `down off the pillar by the water drop off its edge, not a staircase through it: ${account}` };
    }
  }
  // A staircase is dug into the ground: from a tower's top or a bridge every step is out over the
  // air, and the way down it finds is a fall (g1 review `R373` run 2: `digDown(60)` on a tower's
  // top at 83, "fell from a high place" 4 s later). A player comes down the tower first.
  const perch = perchOverFall(bot, startFeet);
  if (perch) {
    throw new ActionError("cannot_dig", `digDown digs a staircase into the ground, and the bot stands on ${perch}: come down first (mc.pillar(-n) digs down a tower, goTo walks off a bridge)`, { position: { x: startFeet.x, y: startFeet.y, z: startFeet.z } });
  }
  if (targetY >= startFeet.y) {
    throw new ActionError("invalid_argument", `the target y ${targetY} is not below the bot's feet at y ${startFeet.y}`);
  }
  if (normalizeDimension(bot.game?.dimension) === "overworld" && targetY < LOWEST_TARGET_Y) {
    throw new ActionError("invalid_argument", `the target y ${targetY} is in the bedrock layer; go no deeper than ${LOWEST_TARGET_Y}`);
  }
  // 7w: bare with no iron, not into the deepslate (bareDepth.ts): stopped at y 0, refused from below it.
  const kept = bareDepthOf(bot, targetY, startFeet.y, options.deep === true);
  if (kept?.refuse) throw new ActionError("missing_kit", kept.text, { position: { x: startFeet.x, y: startFeet.y, z: startFeet.z }, floor: kept.floor });
  const stairTarget = kept ? kept.floor : targetY;
  const maxSteps = Math.min(Math.max(1, options.maxSteps ?? 200), 400);
  const dug: Record<string, number> = {};
  const lost: Record<string, number> = {};
  const fixes = { sealedWater: 0, floorsLaid: 0 };
  // 6i: the stair's steps, for the way back up out of water it opened into.
  const stair: Vec3[] = [startFeet.clone()];
  // 8f: where the bot stood coming down, for the way back up that no step digs out from under itself (wayBackUnder):
  // this stair's steps, and the step it came down by just before this call (the trail's last seconds: a cell one up beside
  // the start, a stair an earlier call dug). Not the rest of the trail: a seal's or a floor's walk stands off the stair,
  // and another stair's cells are no way back (body.itest's floor over a deep hole turned north for a cell of the trail).
  const startedAt = Date.now();
  const cameDown = airTrailOf(bot)
    .filter((p) => startedAt - p.t <= CAME_BY_MS)
    .map((p) => new Vec3(Math.floor(p.x), Math.floor(p.y + 0.05), Math.floor(p.z)))
    .filter((c) => c.y === startFeet.y + 1 && Math.abs(c.x - startFeet.x) + Math.abs(c.z - startFeet.z) === 1);
  const cameBy = (c: Vec3): boolean => stair.some((s) => s.equals(c)) || cameDown.some((s) => s.equals(c));
  const ways = Array.isArray(options.ways) ? options.ways.filter((d) => typeof d === "string" && d in DIRECTIONS) : [];
  let direction = chooseDirection(bot, startFeet, options.direction, cameBy, ways);
  /** 16p: the order a turn tries the ways in: those given first. */
  const turnOrder = ways.concat((Object.keys(DIRECTIONS) as Direction[]).filter((d) => !ways.includes(d)));
  let steps = 0;
  let stoppedBecause: string | undefined;
  let tried: Array<{ direction: Direction; problem: string }> = [];

  let cave: DigDownResult["cave"];
  // 13n2: a stair begun in an open space (a cave, a big room) leaves it: its cells are no cave the stair breaks into.
  const home = caveGuard && caveGuard.inCave(bot.entity.position) ? caveGuard.region(bot.entity.position) : null;
  const openCave: CaveTest | null = caveGuard ? (x, y, z) => caveGuard.isCave(x, y, z) && !home?.(x, y, z) : null;
  const result = (): DigDownResult => ({
    position: roundPos(bot.entity.position),
    reached: bot.entity.position.floored().y <= targetY,
    steps,
    direction,
    dug,
    ...(Object.keys(lost).length > 0 ? { lost } : {}),
    ...(fixes.sealedWater + fixes.floorsLaid > 0 ? { fixes } : {}),
    ...(stoppedBecause ? { stoppedBecause } : {}),
    ...(stoppedBecause && tried.length > 0 ? { tried } : {}),
    ...(cave ? { cave } : {})
  });

  /** Fills a water cell or a missing floor with a carried block; true when it worked. */
  const fill = async (hazard: Hazard): Promise<boolean> => {
    const block = filler(bot);
    if (!block || !hazard.fillable) return false;
    try {
      // 8f: the walk to a face in sight of water digs no block touching it and steps into no water (z2c-s7's dug the
      // stone over the water and took the bot into it); with no such face the stair turns.
      await place(ctx, block, hazard.at, { keepWaterShut: true });
    } catch (error) {
      if (error instanceof ActionError && error.code === "aborted") throw error;
      return false;
    }
    if (hazard.kind === "water") fixes.sealedWater += 1;
    else fixes.floorsLaid += 1;
    return true;
  };

  /**
   * 13n2 (the owner's word): out of full gear, not into an open cave under or beside the next step (`ahead`, from `feet`): the
   * stair stops before that step is dug, what of it opens into the cave filled, said in the cave rule's words; true when it
   * stopped. Not from inside a cave (a stair down out of one is the way away from it, as the walks out of a cave stay free: 9q),
   * nor at the space it began in. 17e2: asked before a step's fill too (stairCaveKnobs.beforeFill).
   */
  const caveStop = async (feet: Vec3, ahead: Vec3): Promise<boolean> => {
    if (!caveGuard || !openCave || !stairCaveKnobs.on || caveGuard.inCave(bot.entity.position)) return false;
    const own = (c: Vec3): boolean => stair.some((s) => s.x === c.x && s.z === c.z && c.y >= s.y && c.y <= s.y + 2);
    const into = caveAtStep(openCave, ahead, own);
    if (!into) return false;
    cave = await sealStairFromCave(ctx, openCave, into, stair, own);
    const where = into.y <= ahead.y - 2 ? "under" : into.y >= ahead.y + 2 ? "over" : "beside";
    const sealed = cave.filled.length > 0 ? `; the stair's opening into it filled (${cave.filled.map(fmt).join(", ")})` : "";
    const still = cave.shut ? "" : `; still open into it: ${cave.open.map(fmt).join(", ")} (${cave.why ?? "not filled"}): back up the stair, away from it`;
    stoppedBecause = `the stair stopped at y ${feet.y} before an open cave ${where} its next step ${direction}, at ${fmt(into)} (that step not dug): ${caveGuard.words()}${sealed}${still}. Mine your own tunnels and stairs another way, not into it`;
    bot.emit("cave_explore" as never, `out of full gear: digDown stopped before an open cave at ${fmt(into)}${sealed}` as never);
    return true;
  };

  let fixesHere = 0;
  /** 9m: a pickaxe was tried for this call's digs and none was made (clearCell digs on as the line's). */
  let pickaxeTried = false;
  const started = Date.now();
  while (bot.entity.position.floored().y > stairTarget) {
    throwIfAborted(ctx);
    const attacked = attackedWhy(bot, started, DIRECTIONS[direction]);
    if (attacked) {
      stoppedBecause = attacked;
      break;
    }
    if (steps >= maxSteps) {
      stoppedBecause = `the step limit of ${maxSteps}`;
      break;
    }
    const feet = standingCell(bot) ?? bot.entity.position.floored();
    const perchNow = perchOverFall(bot, feet);
    if (perchNow) {
      stoppedBecause = `the bot stands on ${perchNow}, where a step down would be a fall`;
      break;
    }
    const sealFaces = Math.max(1, Math.min(12, options.sealFaces ?? 1));
    const hazard = stepHazard(bot, feet, DIRECTIONS[direction], cameBy, sealFaces);
    if (hazard) {
      // Water at one face or a hole under the step: fill it with a block and look again (a few
      // times at most; 12e: with more faces to seal, as many more). Lava is never filled or bridged: turn away from it.
      // 20e3: nor a cobweb with no sword or shears (fillable false): turned from.
      const fills = hazard.kind !== "lava" && fixesHere < 3 + (sealFaces > 1 ? sealFaces : 0);
      // 17e2 (stairCaveKnobs.beforeFill): a fill walks (blocks.ts place, to a face in sight): out of full gear the cave rule looks
      // first, as before the step's dig; a step that breaks into an open cave stops the stair there, not filled from in the cave.
      if (fills && stairCaveKnobs.beforeFill && hazard.fillable && filler(bot) && (await caveStop(feet, feet.plus(DIRECTIONS[direction])))) break;
      if (fills && (await fill(hazard))) {
        fixesHere += 1;
        continue;
      }
      tried.push({ direction, problem: hazard.text });
      const next = turnOrder.find((d) => !tried.some((t) => t.direction === d));
      if (!next) {
        // 8f: the way on from a stair's foot that is blocked all round.
        const back = steps > 0 ? "; go back up the stair a few steps and dig down from there another way" : "";
        stoppedBecause = `every direction is blocked here: ${tried.map((t) => `${t.direction}: ${t.problem}`).join("; ")}${back}`;
        break;
      }
      direction = next;
      fixesHere = 0;
      continue;
    }
    const ahead = feet.plus(DIRECTIONS[direction]);
    if (await caveStop(feet, ahead)) break;
    let wanted: Block | null = null;
    try {
      await ctx.hand.run(async () => {
        stopNavigation(bot);
        // Head room at the current level, then the two cells of the step down.
        for (const cell of [ahead.offset(0, 1, 0), ahead, ahead.offset(0, -1, 0)]) {
          if (attackedWhy(bot, started, DIRECTIONS[direction])) return;
          await clearCell(ctx, cell, dug, lost, pickaxeTried);
        }
      });
    } catch (error) {
      if (!(error instanceof PickaxeWanted)) throw error;
      wanted = error.block;
    }
    if (wanted) {
      // 9m: the pickaxe made outside the hold (as blocks.ts's mine does before its own), then the step again; none made:
      // the step dug as the line's without one (pickaxeTried) for the rest of the call.
      await (await import("./pickaxeFirst")).pickaxeFirst(ctx, wanted, `dig ${wanted.name} on the way down`);
      if (!carriesPickaxe(bot)) pickaxeTried = true;
      continue;
    }
    const attackedNow = attackedWhy(bot, started, DIRECTIONS[direction]);
    if (attackedNow) {
      stoppedBecause = attackedNow;
      break;
    }
    const next = ahead.offset(0, -1, 0);
    try {
      await runGoal(ctx, new goals.GoalBlock(next.x, next.y, next.z), 8000, `step down to ${fmt(next)}`);
    } catch (error) {
      // A mob in the way, a block that came back: say where it got stuck instead of losing the whole descent.
      if (!(error instanceof ActionError) || error.code === "aborted") throw error;
      stoppedBecause = `could not step down to ${fmt(next)} (${error.code}: ${error.message})`;
      // 10d: refused by the call's cave guard (mc.stripMine's stair out of full gear): the step's cells it dug over or
      // beside the cave filled again at once, as the strip mine's tunnel fills a cave its dig opens (z10b-s2: the step at
      // (-563, 17, -12806) left open over the cave; the model's own digDown went down through it, three zombies came).
      const into = caveRefusedAt(error);
      if (into) {
        cave = await shutStepFromCave(ctx, into, [ahead.offset(0, -1, 0), ahead, ahead.offset(0, 1, 0)], (c) => stair.some((s) => s.x === c.x && s.z === c.z && c.y >= s.y && c.y <= s.y + 2));
        stoppedBecause += !cave.shut ? `; the step's opening over the cave could not be filled (${cave.why ?? "no cell to fill"}): back up the stair, away from it` : cave.filled.length > 0 ? `; the step's opening over the cave filled again (${cave.filled.map(fmt).join(", ")})` : "; none of the step's cells opens into it";
      }
      break;
    }
    await waitFor(ctx, () => bot.entity.onGround, 1500, 50);
    steps += 1;
    stair.push(next.clone());
    // A new spot: every direction may be worth a try again.
    tried = [];
    fixesHere = 0;
  }
  if (kept && !stoppedBecause && bot.entity.position.floored().y <= stairTarget) stoppedBecause = kept.text;
  // 6i: a descent that ends in water (the stair opened into a flooded cave: z1b at 5.9 min, 6f p1 at 6.2,
  // 5m3 i's three deaths, each next program started from the water) steps back up its stair to the
  // last step out of it, as a player does when the water comes in.
  const back = await outOfOpenedWater(ctx, stair);
  if (back) stoppedBecause = `${stoppedBecause ?? "stopped"}; ${back}`;
  // wdig2 (drySpot.ts, the owner's word): refused at its start for water beside the stair, it walks to the nearest dry spot in
  // sight (no water within 3 blocks, firm ground, 16 or more from the spawn point) within WALK_MAX and digs from there, once.
  // stone1b's run 3: two digs refused so, then stone taken with mc.collect at a shore.
  if (drySpotKnobs.on && !walkedDry && steps === 0 && stoppedBecause?.startsWith("every direction is blocked") && tried.some((t) => /^water\b/.test(t.problem))) {
    const spot = drySpotOf(bot, stairTarget, seenNow(bot));
    if (spot && spot.distance <= WALK_MAX) {
      const from = roundPos(bot.entity.position);
      try {
        await runGoal(ctx, new goals.GoalBlock(spot.feet.x, spot.feet.y, spot.feet.z), Math.min(120000, 20000 + spot.distance * 1500), `walk to dry ground at ${fmt(new Vec3(spot.feet.x, spot.feet.y, spot.feet.z))} for the stair`);
      } catch (error) {
        if (!(error instanceof ActionError) || error.code === "aborted") throw error;
        stoppedBecause = `${stoppedBecause}; the walk to dry ground at ${fmt(new Vec3(spot.feet.x, spot.feet.y, spot.feet.z))}, ${spot.distance} blocks off, failed (${error.code}: ${error.message})`;
        return result();
      }
      const dry = `water beside the stair at ${fmt(new Vec3(from.x, from.y, from.z).floored())}: walked ${spot.distance} blocks to dry ground at ${fmt(new Vec3(spot.feet.x, spot.feet.y, spot.feet.z))} (no water within ${3} blocks) and dug from there`;
      return { ...(await digDown(ctx, targetYValue, options, caveGuard, true)), dry };
    }
    stoppedBecause += spot
      ? `; the nearest dry ground in sight (no water within 3 blocks) is at ${fmt(new Vec3(spot.feet.x, spot.feet.y, spot.feet.z))}, ${spot.distance} blocks off: walk there first`
      : `; no dry ground in sight within ${SEARCH_MAX} blocks (no water within 3 blocks of the stair's start)`;
  }
  return result();
}

/** The feet's and the eyes' cells hold water (a source, a flow, a waterlogged block). */
function wet(bot: Bot, p: Vec3): boolean {
  const water = (q: Vec3): boolean => {
    const b = bot.blockAt(q.floored());
    return !!b && (LIQUID.has(b.name) || (b.getProperties?.() as { waterlogged?: boolean } | undefined)?.waterlogged === true);
  };
  return water(p) || water(p.offset(0, 1.62, 0));
}

/** In water at the end of the descent: back up the stair to its last step with dry feet and head, said in words; null when it is not in water. */
export async function outOfOpenedWater(ctx: ActionContext, stair: Vec3[]): Promise<string | null> {
  const { bot } = ctx;
  if (!wet(bot, bot.entity.position)) return null;
  // Its own steps, newest first, then where the eyes were last out of the water, newest first (the trail
  // of air: the steps before this call's first, when it started in the water).
  const here = bot.entity.position;
  const trail = airTrailOf(bot).map((p) => new Vec3(p.x, p.y, p.z).floored()).filter((c) => c.distanceTo(here) <= 16);
  const dry = [...stair].reverse().concat([...trail].reverse())
    .find((c) => !wet(bot, c.offset(0.5, 0, 0.5)) && !isOpen(bot.blockAt(c.offset(0, -1, 0))?.name) && !LIQUID.has(bot.blockAt(c.offset(0, -1, 0))?.name ?? ""));
  if (!dry) return "it is in water the stair opened into, with no dry step on it to go back to";
  // By the swim's plan (the pathfinder makes no move up or down in water), the pathfinder if that fails.
  // 7i: out onto the bank nearest the way back first (swim.ts outOfWater, 6m: up and over a bank one high, a
  // step dug where it is higher), then the walk on from there: z1q-s5's stair opened into a pit at 7.3 min, the
  // dry step a block over the water's top beside it, and the swim to the step further back and the pathfinder
  // both left it in the water ("did not get it out").
  const { goUnderWater, outOfWater } = await import("./swim");
  for (const go of [
    async () => {
      await outOfWater(ctx, { x: dry.x + 0.5, y: dry.y, z: dry.z + 0.5 });
      if (!wet(bot, bot.entity.position)) await runGoal(ctx, new goals.GoalBlock(dry.x, dry.y, dry.z), 8000, `back up the stair to ${fmt(dry)}`).catch((error: unknown) => {
        if (ctx.signal.aborted || (error instanceof ActionError && error.code === "aborted")) throw error;
      });
    },
    () => goUnderWater(ctx, { x: dry.x + 0.5, y: dry.y, z: dry.z + 0.5 }, { range: 0.6, way: "swim", oneWay: true, timeoutMs: 10000 }),
    () => runGoal(ctx, new goals.GoalBlock(dry.x, dry.y, dry.z), 8000, `back up the stair out of the water to ${fmt(dry)}`)
  ]) {
    if (!wet(bot, bot.entity.position)) break;
    try {
      await go();
    } catch (error) {
      if (ctx.signal.aborted || (error instanceof ActionError && error.code === "aborted")) throw error;
    }
  }
  return wet(bot, bot.entity.position) ? `the stair opened into water; the way back up to ${fmt(dry)} did not get it out` : `the stair opened into water: back up it to ${fmt(dry)}, out of the water`;
}

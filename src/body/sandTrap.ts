// Round mode3 (docs/phases/mode3.md): mc.buryWarden, the deep dark's second skill (the task mode `deep_dark`,
// src/core/taskModes.ts; its line is in MODE_SKILLS and the mode's pack tells the model of it). The owner, 2026-12-20
// (translated): the warden killed "by sand". ac1-warden's first run with a model ended dead beside a warden it had called and could do
// nothing about (docs/phases/mode1b.md): a warden has 500 health, kills in two blows and booms through walls, and no fight
// of the body's is a match for it. What a player does instead is what this skill does, in one call, because the time for
// it is 11 s and no model answers inside them:
//  1. It stands on a sculk shrieker (which then shrieks every 10 s by itself) until the fourth warning brings a warden.
//  2. While the warden comes out of the ground and sniffs (it stands in its cell for 11.1 s and hears nothing for the
//     first 6.8), it walls the cell in with wool, 2 high on the four sides, from three corners: wool set makes no sound,
//     and the warden does not get out of the ring.
//  3. From the top of one side it raises a second to 4 and sets three sand against it over the warden's head: they fall
//     into its cells, and it loses 2 health a second from then.
//  4. The sand was heard, so the warden roars: the body goes out of its boom's reach (17.5 blocks across and more) and
//     stands still there. A buried warden with nobody about goes back into the ground after a minute; with a player that
//     near it stays, and is dead 250 s after the sand.
//  5. It sneaks to the sculk catalyst the warden left and picks it up.
// sandTrapPlan.ts is the pure half (the measures are in its header); trapPhase.ts holds the reflexes back while this runs.
// What it does not do: a warden that is out already (it has to come out where the body waits), a cell with no room round
// it (a wall, a carpet, a sensor in the ring: said, and the body's own flights are next), a warden that comes out on
// another floor. A call cut while the warden is buried is taken up by the next call.
//
// Round mode5 (docs/phases/mode5.md): the retreat after a try that failed is the skill's. The second wave's runs: a try
// that failed left a warden out three times, and the bot died of it twice. The call ended with its error, the phase with
// it, and what came next was nobody's: the body's quiet way took the bot off and stood wedged, the model's own sneaking
// walks found no path, and its words "a warden nobody disturbs goes back into the ground after a minute" sent it back
// toward a warden that stays while a player is in its smell (24 blocks every way; at one city 18 minutes with the bot 20
// to 55 off). Once a reaction cut the program before the error was read. So after a try that failed with the warden out
// (leaveWarden): the failure is said as an event at once; under the phase "away" the body goes from the warden the quiet
// way (16f's: walking while it hears nothing, sneaking in its hearing) until it is 27 and more every way from it, and
// waits there, still, until the warden has gone back into the ground, again away when it comes into smelling range; the
// error then says how that ended. A warden that attacks ends the phase at once: 16k's flight is the body's.
// Knob bury.retreat (MODE5=off: the line).
//
// Round mode6 (docs/phases/mode6.md): the ground readied before the call. The owner, after mode5's second wave (three
// wardens in a row came out at one city where the trap had no room, at another the one shrieker reached had none): the
// ground round the shrieker is made such that the trap works there, with helper blocks where they are needed. The game
// takes one place a column within 5 of the shrieker (sandTrapPlan.ts spawnCellOf, measured), and a carpet is none and
// makes none over it; set, dug and walked on it is heard by no sculk sensor (measured). So before it stands on the
// shrieker the call lays a carpet on every place where the trap would not fit that it reaches from the shrieker's floor
// (readyGround: crouched, from stands it sneaks to, the carpets made of the wool it carries beyond the trap's 12); the
// count of the room is then the ground's as it is, and the wait on the shrieker as long as the places left ask for
// (shrieksAsked: one place in 121 columns is a warden 3 calls in 20). A carpet at a corner is stood on, one in a side's
// lower cell has the wool set on it, and one at the last corner is taken up before the step there. Knob bury.ready
// (MODE6=off: the line, no carpets laid).
//
// Round mode9 (docs/phases/mode9.md): the body at rest before a wool's check. In mode8's second wave the ring's first wool
// was refused twice ("had no effect; the position still holds air"), the warden out, and the bot died both times (cities
// A and D). The walk to a stand ends 0.2 off its middle at a walking pace, and the body coasts on along the walk's
// line once the keys are let go: 0.2 to 0.3 blocks in every build of mode8's traces. clearOf looked at the body before
// the coast: it stood clear, the click went out, and by the time the server read it the body reached 0.06 and 0.02 into
// the cell the wool was for, which lay on that line both times. So clearOf waits until the body is still (atRest) and
// then looks; a body that came to rest in the cell is walked back to its own cell's middle, as mode5 does. Knob
// bury.settle (MODE9=off: the line).
import type { Bot } from "mineflayer";
import { goals, type Movements } from "mineflayer-pathfinder";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { countInventory, type Vec3Like } from "../core/worldState";
import { craft } from "./crafting";
import { BLOCK_INTERACTION_RANGE, eyesOf, faceSight } from "./vanilla";
import { place, REPLACEABLE } from "./blocks";
import { stepDoing } from "./bodyNow";
import { guarded, sleep, throwIfAborted, waitFor, type ActionContext } from "./context";
import { POSE, QUIET_CLEAR, SUMMON_SPREAD, WARDEN_SMELLS, attacksNow, boxAway, readWarden, warningState } from "./deepDark";
import { quietAway } from "./deepDarkWalk";
import { ActionError } from "./errors";
import { walkToCell } from "./fireWayOut";
import { equipUnlocked, inventoryCount } from "./items";
import { runGoal, stopNavigation } from "./nav";
import { ontoTheMiddle, preferPillarBlock, stepUpOrWhy } from "./pillar";
import { reachableCells } from "./reflexes";
import { HOLD_MS, IN_CELL, REACH_OF_TRAP, ROOM_SHARE, SAND_COUNT, STANDS_MS, WOOL_ASKED, pickupCell, readyPlan, shrieksAsked, spawnPlaces, trapPlanKnobs, trapRoom, buriedMove, holdCell, planTrap, sandOf, trapNeeds, woolOf, type Cell, type CellKind, type KindAt, type SpawnAt, type SpawnCell, type SpawnPlace, type TrapPlan } from "./sandTrapPlan";
import { sneakTo, standUp } from "./sneakWalk";
import { beginWait } from "./standstill";
import { endTrapCall, setTrapPhase, TRAP_WARDEN_WITHIN } from "./trapPhase";

export interface BuryOptions {
  /** The sculk shrieker to call the warden with. Default: the nearest one within 6 blocks. */
  shrieker?: Vec3Like;
  /** Call the warden at this shrieker whatever room its ground gives the trap (the caller's risk). */
  anyRoom?: boolean;
}

export interface BuryResult {
  /** The warden is dead. */
  killed: boolean;
  /** Sculk catalysts carried now. */
  catalyst: number;
  /** The cell the warden was buried in. */
  cell: Vec3Like | null;
  seconds: number;
  /** What happened, in words. */
  said: string;
}

/**
 * mode3's knobs: `roomCheck` off calls the warden whatever the ground round the shrieker is (the server test's line).
 * mode5: `retreat` off leaves a try that failed to its error and the body's own reactions (the line); `centre` off sets a
 * wool from wherever in its cell the body stands (the line: bodyReachesInto).
 */
export const bury = {
  roomCheck: true,
  retreat: (process.env.MODE5 ?? "on").trim().toLowerCase() !== "off",
  centre: (process.env.MODE5 ?? "on").trim().toLowerCase() !== "off",
  /** mode6: the ground readied with carpets before the call (off: the line). */
  ready: (process.env.MODE6 ?? "on").trim().toLowerCase() !== "off",
  /** mode6: the catalyst fetched from a cell it is picked up from, beside it where it lies under a wool (off: its own cell). */
  pickup: (process.env.MODE6 ?? "on").trim().toLowerCase() !== "off",
  /** mode6: a stand of the readying on a full block's floor, in no ladder or vines (off: every cell the search walks). */
  standFloor: (process.env.MODE6 ?? "on").trim().toLowerCase() !== "off",
  /** mode9: the body still before a wool's check, its coast after a walk over (off: the line, the check at once). */
  settle: (process.env.MODE9 ?? "on").trim().toLowerCase() !== "off"
};

/**
 * mode9: a body still enough that what it coasts on is under the check's own slack (bodyReachesInto's 0.03): on the
 * ground at under 0.01 a tick, the last 0.012 of a walk's coast, and how long that is waited for at the most (a walk's
 * pace takes 5 or 6 ticks to come under it).
 */
export const REST_SPEED = 0.01;
export const REST_MS = 600;

/** mode6: what a stand of the readying never is: a climb. */
const CLIMBS = /ladder|vine|scaffolding/;

/** mode6: how long the readying may take at the most, and from how many stands. */
export const READY_MS = 150_000;
export const READY_STANDS = 20;
/**
 * The reach a stand is chosen by: the player's (4.5, vanilla.ts) less what the crouched walk to a stand may leave the
 * body off its middle.
 */
export const READY_REACH = 4.1;
const CROUCHED_EYES = 1.27;
/** How far from the shrieker along x and z a stand for the readying may be, and up or down. */
const READY_STANDS_WITHIN = 7;
const READY_STANDS_HIGH = 6;
/** mode6: a test's ear on the readying (each stand and each click that failed) and the catalyst's fetch; none in a game. */
export const trapLog: { on: ((line: string) => void) | null } = { on: null };

/**
 * mode7: a line of the build and of the fetch, to `trapLog` and as the bot's event `bury_trap`, which an eval's trace
 * keeps (a wool that "had no effect" at a real city twice and a fetch that stood, their causes not read off the traces:
 * docs/phases/mode7.md). Nothing of it reaches the model.
 */
function trapSaid(bot: Bot, line: string): void {
  trapLog.on?.(line);
  bot.emit("bury_trap" as never, line as never);
}

/** mode5: how long the skill waits out of a warden's smell for it to go back into the ground (it does after a minute undisturbed). */
export const AWAY_WAIT_MS = 150_000;
/**
 * The retreat goes on again when the warden is this near every way: one under the quiet way's own 27, so that a body that
 * stands at the quiet way's end is not sent on for a hair. A way that made no step is tried again after AWAY_RETRY_MS;
 * two in a row with the body still in its smell end the retreat ("near").
 */
export const AWAY_AGAIN = QUIET_CLEAR - 1;
export const AWAY_RETRY_MS = 3000;
/** The words of a try that failed, for a caller that is left with the warden (the line, bury.retreat off). */
const AWAY_SAID = "Get away from it now, quietly: mc.sneakTo to a place 30 blocks off (it hears no sneaking step)";

/**
 * The failure of a trap round a warden that is out, as the retreat takes it (pure). The skill's own failures say where the
 * warden is and pass as they are. Anything else that stopped the trap is one too: in the round's own run at the first
 * city the server refused a wool over a sculk vein, the click's error was none of the skill's, the call ended "internal
 * error" with the warden out, nothing took the body away, and the bot died of that warden four minutes later.
 */
export function trapFailure(error: unknown, warden: { x: number; y: number; z: number }): ActionError {
  if (error instanceof ActionError && error.code === "failed" && error.data.warden) return error;
  const cell = { x: Math.floor(warden.x), y: Math.floor(warden.y), z: Math.floor(warden.z) };
  const why = error instanceof ActionError ? `${error.code}: ${error.message}` : error instanceof Error ? error.message : String(error);
  return new ActionError("failed", `the sand trap round the warden that came out at ${fmt(cell)} was not finished: ${why.slice(0, 200)}`, { warden: cell, next: "For the next try take another sculk shrieker, with open, level floor of full blocks round it" });
}

/** How near the shrieker the body has to be when the call begins (the model sneaks there first). */
export const SHRIEKER_WITHIN = 6;
/**
 * The wait on the shrieker: four warnings 10 s apart, the warden 4.6 s after the last, and a little. mode6: a call that
 * finds no place brings none, and the next shriek tries again: 10 s more for each shriek the places left ask for.
 */
const CALL_MS = 50_000;
const SHRIEK_MS = 10_000;
/** The pose the client reads while it dies. */
const DYING_POSE = 7;
const LIQUID = new Set(["water", "lava", "bubble_column"]);
/**
 * What a player's click sets a block over besides the body's own list (blocks.ts REPLACEABLE): a sculk vein, which lies on
 * a city's floor round every shrieker. Measured (sandTrapMode3.itest.ts, `vein`): wool clicked onto the floor under a
 * vein's cell stood in that cell on the client and on the server; the body's `place` refuses the cell by its list.
 */
export const CLICKED_OVER: ReadonlySet<string> = new Set(["sculk_vein"]);

/** The trap a bot holds a warden in, from call to call. */
interface Trap {
  plan: TrapPlan;
  wardenId: number;
  appearedAt: number;
  buriedAt: number;
}
const traps = new WeakMap<Bot, Trap>();

const v = (c: Cell): Vec3 => new Vec3(c.x, c.y, c.z);
const fmt = (c: { x: number; y: number; z: number }): string => `(${Math.floor(c.x)}, ${Math.floor(c.y)}, ${Math.floor(c.z)})`;
const secs = (ms: number): string => (ms / 1000).toFixed(1);

/** mode6: a carpet, a block a sixteenth high (wool's, moss's): a cell of its own kind for the plan. */
export function isCarpet(block: Pick<Block, "name" | "shapes"> | null): boolean {
  const s = block?.shapes;
  return !!block && block.name.endsWith("_carpet") && Array.isArray(s) && s.length === 1 && s[0][1] === 0 && s[0][4] <= 0.0625 + 1e-6;
}

/** A cell as the plan reads it. */
export function kindOfBlock(block: Pick<Block, "name" | "boundingBox" | "shapes"> | null): CellKind {
  if (!block || LIQUID.has(block.name)) return "other";
  // mode5: the shrieker itself can be a side of the ring (sandTrapPlan.ts).
  if (block.name === "sculk_shrieker") return "shrieker";
  if (REPLACEABLE.has(block.name) || CLICKED_OVER.has(block.name)) return "free";
  if (trapPlanKnobs.carpets && isCarpet(block)) return "carpet";
  const s = block.shapes;
  const full = block.boundingBox === "block" && Array.isArray(s) && s.length === 1 && s[0][0] === 0 && s[0][1] === 0 && s[0][2] === 0 && s[0][3] === 1 && s[0][4] === 1 && s[0][5] === 1;
  return full ? "full" : "other";
}

/**
 * mode6: a cell as the game reads it for a called warden's place (sandTrapPlan.ts SpawnCell): its collision boxes, a top
 * face of one of them that covers the cell, water. A cell not loaded is closed (no place in it).
 */
export function spawnOfBlock(block: (Pick<Block, "name" | "shapes"> & { getProperties?: () => Record<string, unknown> }) | null): SpawnCell {
  if (!block) return { open: false, topFull: false, wet: false, low: 0 };
  const shapes = Array.isArray(block.shapes) ? (block.shapes as number[][]) : [];
  const wet = LIQUID.has(block.name) || String(block.getProperties?.().waterlogged) === "true";
  const topFull = shapes.some((b) => b[0] <= 1e-6 && b[2] <= 1e-6 && b[3] >= 1 - 1e-6 && b[5] >= 1 - 1e-6 && Math.abs(b[4] - 1) < 1e-6);
  return { open: shapes.length === 0, topFull, wet, low: shapes.length ? Math.min(...shapes.map((b) => b[1])) : 1 };
}

/**
 * Whether a body at `p` (0.6 wide, 1.8 high) reaches into `cell`, or to within `slack` of it (pure). mode5: the stand at a
 * corner of the ring counts as reached 0.2 from its middle, where the body's side lies on the edge of the cells beside
 * it, and a body that coasts on a hair is in one. The server sets no block where a player stands: in the round's own run
 * at the first city the body stood 0.2 off its corner's middle toward the side it was to shut, the wool was refused
 * ("the block is still sculk_vein"), and the warden was out with no trap.
 */
export function bodyReachesInto(p: { x: number; y: number; z: number }, cell: Cell, slack = 0.03): boolean {
  const half = 0.3 + slack;
  return Math.abs(p.x - (cell.x + 0.5)) < 0.5 + half && Math.abs(p.z - (cell.z + 0.5)) < 0.5 + half && p.y < cell.y + 1 && p.y + 1.8 > cell.y;
}

/** mode9: whether a body is still enough for the wool's check (pure). */
export function atRest(entity: { onGround: boolean; velocity: { x: number; z: number } }): boolean {
  return entity.onGround && Math.hypot(entity.velocity.x, entity.velocity.z) < REST_SPEED;
}

/**
 * The body brought to the middle of its own cell when it reaches into the cell a wool is to be set in (bodyReachesInto).
 * mode9: looked at once the body is still (bury.settle), where its coast after the walk to the stand has left it.
 */
async function clearOf(ctx: ActionContext, wool: string, cell: Cell): Promise<void> {
  const { bot } = ctx;
  if (bury.settle && !atRest(bot.entity)) await waitFor(ctx, () => atRest(bot.entity), REST_MS, 25);
  const p = bot.entity.position;
  if (!bury.centre || !bodyReachesInto(p, cell)) return;
  if (bury.settle) trapSaid(bot, `clear of ${fmt(cell)}: the body came to rest at ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}, reaching into it; back to its own cell's middle`);
  const own = new Vec3(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z));
  if (own.x !== cell.x || own.z !== cell.z) await walkToCell(ctx, own, { ms: 1200, sprint: false, done: (at) => at, stallMs: 600, precise: true });
  if (bodyReachesInto(bot.entity.position, cell, 0)) throw new ActionError("cannot_place", `the body stands in the cell (${cell.x}, ${cell.y}, ${cell.z}) the ${wool} is to be set in`);
}

/**
 * Sets a block of wool into a ring's cell. A cell that holds a sculk vein, which a city's floor round a shrieker is full
 * of, is set by the skill's own click on the top of the block under it: the body's `place` refuses such a cell by its
 * list, and the game takes the click and puts the wool where the vein was (CLICKED_OVER). mode5: the cell over a sculk
 * shrieker that is a side of the ring is set the same way, by a click on the shrieker's top (it has no other face the
 * cell's wool could be set against, and the body's `place` asks for a full block).
 */
export async function setWool(ctx: ActionContext, wool: string, cell: Cell): Promise<void> {
  const { bot } = ctx;
  const at = v(cell);
  await clearOf(ctx, wool, cell);
  const under = bot.blockAt(at.offset(0, -1, 0));
  // mode6: over a carpet as over a shrieker, a click on its top.
  const overShrieker = under?.name === "sculk_shrieker" || (trapPlanKnobs.carpets && isCarpet(under as Block | null));
  if (!overShrieker && !CLICKED_OVER.has(bot.blockAt(at)?.name ?? "")) {
    await place(ctx, wool, cell, { stayPut: true, noLean: true });
    return;
  }
  const what = overShrieker ? `the ${under?.name.replaceAll("_", " ")}` : "the sculk vein";
  if (!under || (!overShrieker && kindOfBlock(under as Block) !== "full")) throw new ActionError("cannot_place", `no full block under ${what} at (${cell.x}, ${cell.y}, ${cell.z}) to set ${wool} on`);
  // mode6: a carpet's top is clicked at a point on it the eyes see (carpetTop): the player rules look for a top at the
  // cell's top, which a ray to the carpet 1/16 over the floor does not meet from beside it.
  const onCarpet = under.name !== "sculk_shrieker" && isCarpet(under as Block);
  const point = onCarpet ? carpetTop(bot, under as Block) : null;
  if (onCarpet && !point) throw new ActionError("cannot_place", `the top of the ${under.name.replaceAll("_", " ")} at ${fmt(under.position)} is not in sight from the eyes, to set ${wool} on`);
  await ctx.hand.run(async () => {
    await equipUnlocked(ctx, wool);
    stopNavigation(bot);
    const click = point
      ? (bot as unknown as { _placeBlockWithOptions: (b: Block, f: Vec3, o: object) => Promise<void> })._placeBlockWithOptions(under as Block, new Vec3(0, 1, 0), { delta: point.minus(under.position), swingArm: "right" })
      : bot.placeBlock(under, new Vec3(0, 1, 0));
    await guarded(ctx, click, { timeoutMs: 1500, what: `setting ${wool}` });
  });
  const set = await waitFor(ctx, () => (bot.blockAt(at)?.name === wool ? true : null), 1500, 25);
  if (!set) throw new ActionError("cannot_place", `setting ${wool} over ${what} at (${cell.x}, ${cell.y}, ${cell.z}) had no effect`);
}

/**
 * mode6: a point on the top of a carpet that a ray from the eyes meets on that top first, within a player's reach: the
 * one nearest the eyes, else one of nine over the top; null where none is.
 */
function carpetTop(bot: Bot, carpet: Block): Vec3 | null {
  const eye = eyesOf(bot);
  const p = carpet.position;
  const top = Math.max(0, ...(carpet.shapes ?? []).map((s) => s[4]));
  const near = (e: number, lo: number): number => Math.max(lo + 0.05, Math.min(lo + 0.95, e));
  const points = [new Vec3(near(eye.x, p.x), p.y + top, near(eye.z, p.z))];
  for (const a of [0.5, 0.15, 0.85]) for (const b of [0.5, 0.15, 0.85]) points.push(new Vec3(p.x + a, p.y + top, p.z + b));
  for (const point of points) {
    const d = point.minus(eye);
    const distance = d.norm();
    if (distance > BLOCK_INTERACTION_RANGE || distance === 0) continue;
    const hit = bot.world.raycast(eye, d.scaled(1 / distance), distance + 1e-3) as { position: Vec3; face: number } | null;
    if (hit && hit.position.equals(p) && hit.face === 1) return point;
  }
  return null;
}

function kindAtOf(bot: Bot): KindAt {
  return (c) => kindOfBlock(bot.blockAt(v(c)) as Block | null);
}

function spawnAtOf(bot: Bot): SpawnAt {
  return (c) => spawnOfBlock(bot.blockAt(v(c)) as Block | null);
}

/**
 * mode6: a carpet set on a place a warden would come out at, by a click on the top of the block under it (a sculk vein in
 * the cell is clicked over, as a wool is: CLICKED_OVER). Reach and sight are the player's (vanilla.ts, under the click).
 */
async function setCarpet(ctx: ActionContext, carpet: string, cell: Cell): Promise<void> {
  const { bot } = ctx;
  const at = v(cell);
  const under = bot.blockAt(at.offset(0, -1, 0));
  if (!under || !spawnOfBlock(under as Block).topFull) throw new ActionError("cannot_place", `no full top under ${fmt(cell)} to set ${carpet} on`);
  await ctx.hand.run(async () => {
    await equipUnlocked(ctx, carpet);
    stopNavigation(bot);
    await guarded(ctx, bot.placeBlock(under, new Vec3(0, 1, 0)), { timeoutMs: 1500, what: `setting ${carpet}` });
  });
  const set = await waitFor(ctx, () => (bot.blockAt(at)?.name === carpet ? true : null), 1500, 25);
  if (!set) throw new ActionError("cannot_place", `setting ${carpet} at ${fmt(cell)} had no effect`);
}

/** mode6: a carpet taken up by hand (it breaks at once and drops itself), as at the last corner before the step there. */
async function takeUpCarpet(ctx: ActionContext, cell: Cell): Promise<void> {
  const { bot } = ctx;
  const block = bot.blockAt(v(cell));
  if (!block || !isCarpet(block)) return;
  const name = block.name;
  await ctx.hand.run(async () => {
    stopNavigation(bot);
    await guarded(ctx, bot.dig(block, true), { timeoutMs: 1500, what: `taking up the ${name}` });
  });
  const gone = await waitFor(ctx, () => (bot.blockAt(v(cell))?.name === name ? null : true), 1500, 25);
  if (!gone) throw new ActionError("failed", `the ${name.replaceAll("_", " ")} at ${fmt(cell)} was not taken up`);
}

/** What the readying did, for the call's words. */
export interface Readied {
  set: number;
  /** Places where the trap does not fit that are left, carpeted or not reached. */
  left: number;
  stands: number;
  seconds: number;
  /** Why it stopped before every place it readies had its carpet, or null. */
  stopped: string | null;
}

/** mode6: the stands the readying may use, and which of them see the top a place's carpet is set on. */
interface ReadyReach {
  stands: Cell[];
  /** The stands from which the top under `place` is in reach and in sight, crouched (memoized). */
  seers: (place: Cell) => Cell[];
}

/** The eyes of a body crouched at a cell's middle. */
const crouchedEyes = (c: Cell): Vec3 => new Vec3(c.x + 0.5, c.y + CROUCHED_EYES, c.z + 0.5);
const UP = { x: 0, y: 1, z: 0 };

/** Whether the top under a place is clicked from `eye` (the player's sight and reach, vanilla.ts faceSight). */
function seesTop(bot: Bot, eye: Vec3, place: Cell, reach = READY_REACH): boolean {
  const under = new Vec3(place.x, place.y - 1, place.z);
  if (eye.distanceTo(new Vec3(place.x + 0.5, place.y, place.z + 0.5)) > reach + 0.75) return false;
  return "sight" in faceSight(bot.world, eye, under, UP, reach);
}

/**
 * mode6: the stands of the readying: the cells the body walks to from where it stands (reflexes.ts reachableCells, dry),
 * within READY_STANDS_WITHIN of the shrieker, none on a sculk sensor or a shrieker (the quiet walk steps on neither). Read
 * once before the first carpet: a carpet laid shuts no walk, but the search would take its cell for a block.
 */
function readyReach(bot: Bot, shrieker: Vec3): ReadyReach {
  const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => {
    const id = bot.world.getBlockStateId(new Vec3(x, y, z));
    return id === undefined || id === null ? null : ((bot.registry.blocksByStateId[id] as { name: string; boundingBox: string } | undefined) ?? null);
  };
  const feet = bot.entity.position.offset(0, 0.2, 0).floored();
  const quietFloor = (c: Cell): boolean => !/sculk_sensor|sculk_shrieker/.test(lookup(c.x, c.y - 1, c.z)?.name ?? "");
  // A stand is a floor of a full block, never a climb (a ladder, vines): the search walks those, and a body that sneaks
  // onto a ladder holds on to it (city D of mode6's runs: crouched on a ladder of the city, still, until the standstill
  // watch cut the call, twice).
  const standFloor = (c: Cell): boolean => {
    if (CLIMBS.test(lookup(c.x, c.y, c.z)?.name ?? "") || CLIMBS.test(lookup(c.x, c.y + 1, c.z)?.name ?? "")) return false;
    return kindOfBlock(bot.blockAt(new Vec3(c.x, c.y - 1, c.z)) as Block | null) === "full";
  };
  const stands = reachableCells(lookup, { x: feet.x, y: feet.y, z: feet.z }, 2500, READY_STANDS_WITHIN + 8, { dry: true })
    .filter((c) => Math.abs(c.x - shrieker.x) <= READY_STANDS_WITHIN && Math.abs(c.z - shrieker.z) <= READY_STANDS_WITHIN && Math.abs(c.y - shrieker.y) <= READY_STANDS_HIGH)
    .map((c) => ({ x: c.x, y: c.y, z: c.z }))
    .filter((c) => quietFloor(c) && (!bury.standFloor || standFloor(c)));
  const memo = new Map<string, Cell[]>();
  const seers = (place: Cell): Cell[] => {
    const k = `${place.x},${place.y},${place.z}`;
    let got = memo.get(k);
    if (!got) {
      got = stands.filter((st) => !(st.x === place.x && st.z === place.z && Math.abs(st.y - place.y) <= 1) && seesTop(bot, crouchedEyes(st), place));
      memo.set(k, got);
    }
    return got;
  };
  return { stands, seers };
}

/**
 * mode6: the ground round the shrieker readied (see the header): a carpet on every place where the trap does not fit that
 * the body reaches, from stands it sneaks to, crouched; the carpets made of the wool beyond the trap's. It stops when
 * none is left, when no stand reaches one, at READY_MS, or when a warning brings the shriekers to 3 (the next one calls).
 */
async function readyGround(ctx: ActionContext, shrieker: Vec3, wool: string, reach: ReadyReach, say: (words: string) => void): Promise<Readied> {
  const { bot } = ctx;
  const t0 = Date.now();
  const s: Cell = { x: shrieker.x, y: shrieker.y, z: shrieker.z };
  const key = (c: Cell): string => `${c.x},${c.y},${c.z}`;
  const wanted = (): SpawnPlace[] => spawnPlaces(s, kindAtOf(bot), spawnAtOf(bot)).filter((p) => !p.fits && reach.seers(p.cell).length > 0);
  const leftNow = (): number => spawnPlaces(s, kindAtOf(bot), spawnAtOf(bot)).filter((p) => !p.fits).length;
  const done = (set: number, stands: number, stopped: string | null): Readied => ({ set, left: leftNow(), stands, seconds: Math.round((Date.now() - t0) / 1000), stopped });
  const plan = readyPlan(s, kindAtOf(bot), spawnAtOf(bot), (p) => reach.seers(p.cell).length > 0);
  if (plan.carpets.length === 0) return done(0, 0, null);
  const carpet = wool.replace(/_wool$/, "_carpet");
  const short = plan.carpets.length - inventoryCount(bot, carpet);
  const spare = inventoryCount(bot, wool) - WOOL_ASKED;
  if (short > 0 && spare >= 2) await craft(ctx, carpet, Math.min(short, Math.floor(spare / 2) * 3));
  if (inventoryCount(bot, carpet) === 0) return done(0, 0, `no ${carpet} carried and no wool beyond the trap's ${WOOL_ASKED} to make one of (2 wool make 3)`);
  const level0 = warningState(bot).level;
  let set = 0;
  let stands = 0;
  const triedStands = new Set<string>();
  // A place whose click failed from a stand is not tried from it again.
  const failed = new Set<string>();
  while (Date.now() - t0 < READY_MS) {
    throwIfAborted(ctx);
    const level = warningState(bot).level;
    if (level >= 3 && level > level0) return done(set, stands, `a shrieker warned while the ground was readied (warning ${level} of 4)`);
    const now = wanted();
    if (now.length === 0) return done(set, stands, null);
    if (inventoryCount(bot, carpet) === 0) return done(set, stands, `the carpets ran out (${set} laid)`);
    const here = bot.entity.position;
    const hereKey = key({ x: Math.floor(here.x), y: Math.floor(here.y + 0.2), z: Math.floor(here.z) });
    const eyes = here.offset(0, CROUCHED_EYES, 0);
    const inReach = now.filter((p) => !bodyReachesInto(here, p.cell, 0.05) && !failed.has(`${hereKey}>${key(p.cell)}`) && seesTop(bot, eyes, p.cell, 4.5));
    let laid = 0;
    for (const p of inReach) {
      throwIfAborted(ctx);
      try {
        await setCarpet(ctx, carpet, p.cell);
        laid++;
        set++;
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        failed.add(`${hereKey}>${key(p.cell)}`);
        trapLog.on?.(`click at ${fmt(p.cell)} from ${fmt(here)} failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    trapLog.on?.(`at ${fmt(here)}: ${inReach.length} in reach, ${laid} laid, ${now.length - laid} left`);
    if (laid > 0) continue;
    // The next stand: the one that reaches the most places left, the nearest of those.
    triedStands.add(hereKey);
    if (stands >= READY_STANDS) return done(set, stands, `${READY_STANDS} stands tried`);
    let best: { c: Cell; n: number; off: number } | null = null;
    const counts = new Map<string, { c: Cell; n: number }>();
    for (const p of now) {
      for (const c of reach.seers(p.cell)) {
        if (triedStands.has(key(c)) || failed.has(`${key(c)}>${key(p.cell)}`)) continue;
        const got = counts.get(key(c)) ?? { c, n: 0 };
        got.n++;
        counts.set(key(c), got);
      }
    }
    for (const { c, n } of counts.values()) {
      const off = Math.hypot(c.x + 0.5 - here.x, c.y - here.y, c.z + 0.5 - here.z);
      if (!best || n > best.n || (n === best.n && off < best.off)) best = { c, n, off };
    }
    if (!best) return done(set, stands, null);
    stands++;
    triedStands.add(key(best.c));
    say(`readies the ground round the sculk shrieker at ${fmt(shrieker)}: ${set} carpets laid, sneaking to the next stand`);
    trapLog.on?.(`to the stand ${fmt(best.c)} (${best.n} places from it)`);
    // A walk's time by its way (1.5 s a block crouched, 4 s more), and a walk that got nowhere ends the readying: the
    // body stuck where it stands stays stuck for the next stand too (the standstill watch cuts the call after 30 s).
    const from = bot.entity.position.clone();
    let stuck = false;
    await sneakTo(ctx, { x: best.c.x, y: best.c.y, z: best.c.z }, { range: 0.4, timeoutMs: Math.min(20_000, 4000 + 1500 * best.off) }, { asIs: true }).catch((error: unknown) => {
      if (ctx.signal.aborted) throw error;
      trapLog.on?.(`the walk to ${fmt(best.c)} failed: ${error instanceof Error ? error.message : String(error)}`);
      stuck = bury.standFloor && bot.entity.position.distanceTo(from) < 0.5;
    });
    if (stuck) return done(set, stands, `the body got nowhere on its way to a stand at ${fmt(best.c)}`);
  }
  return done(set, stands, `the readying's ${Math.round(READY_MS / 1000)} s were over`);
}

function carriedOf(bot: Bot): Record<string, number> {
  return countInventory(bot.inventory.slots);
}

/** The warden of the trap: its entity while it is there, in its cell. */
function wardenOf(bot: Bot, trap: Trap): Entity | null {
  const e = bot.entities[trap.wardenId];
  if (!e || !e.isValid || !e.position) return null;
  const c = trap.plan.cell;
  return Math.hypot(e.position.x - (c.x + 0.5), e.position.z - (c.z + 0.5)) <= TRAP_WARDEN_WITHIN ? e : null;
}

function anyWarden(bot: Bot, near: Vec3, within: number): Entity | null {
  return Object.values(bot.entities).find((e) => e.name === "warden" && e.isValid && !!e.position && e.position.distanceTo(near) <= within) ?? null;
}

/** The body's own movements with nothing dug, set or towered (the walks of the skill are plain). */
function plainMovements(usual: Movements): Movements {
  const m = Object.assign(Object.create(Object.getPrototypeOf(usual)) as Movements, usual);
  m.canDig = false;
  m.allow1by1towers = false;
  m.allowParkour = false;
  (m as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks = [];
  return m;
}

/** To the middle of `cell` by the keys (a straight walk), by the plain way where that is held up. Whether the body stands in it. */
async function toCell(ctx: ActionContext, cell: Cell, ms: number, sprint: boolean, precise = false): Promise<boolean> {
  const { bot } = ctx;
  const inIt = (): boolean => {
    const p = bot.entity.position;
    return bot.entity.onGround && Math.floor(p.y + 0.2) === cell.y && Math.max(Math.abs(p.x - (cell.x + 0.5)), Math.abs(p.z - (cell.z + 0.5))) <= 0.2;
  };
  if (inIt()) return true;
  // `precise` (the ring's top, one block wide beside the warden's cell): the last of the way at a sneak, which steps off no edge.
  const walked = await walkToCell(ctx, v(cell), { ms, sprint, done: () => inIt(), stallMs: 600, precise });
  if (walked === "done") return true;
  if (precise) return inIt();
  const usual = bot.pathfinder.movements;
  bot.pathfinder.setMovements(plainMovements(usual));
  try {
    await runGoal(ctx, new goals.GoalBlock(cell.x, cell.y, cell.z), ms, `a stand of the sand trap at ${fmt(cell)}`).catch((error: unknown) => {
      if (ctx.signal.aborted) throw error;
    });
  } finally {
    bot.pathfinder.setMovements(usual);
  }
  if (inIt()) return true;
  return (await walkToCell(ctx, v(cell), { ms: 1500, sprint: false, done: () => inIt(), stallMs: 600 })) === "done";
}

/** The room's refusal, in words for the model (mode6: with what the readying did or would leave). */
function roomRefusal(at: Vec3, room: { fits: number; of: number }, readied: Readied | null, before: boolean): ActionError {
  const places = `${room.fits} of the ${room.of} places a warden can come out there (5 blocks to each side of the shrieker and 6 above and below it; the trap fits on the shrieker's own floor, where full blocks lie level for 2 blocks round the place with 5 of air over it: a ledge or a floor above or below, a slab, a sculk sensor, a wall or a hole is none)`;
  if (!bury.ready) {
    return new ActionError(
      "failed",
      `the ground round the sculk shrieker at ${fmt(at)} gives the sand trap room at ${places}: nothing was called, and the body is still crouched. Under one place in two the call is refused: take a shrieker on more open, level floor (each refusal says its count), or pass { anyRoom: true } to call here all the same; where the warden then comes out with no room the call fails at once and you have to get away from it`,
      { shrieker: { x: at.x, y: at.y, z: at.z }, room }
    );
  }
  const did = readied ? ` ${readied.set} carpets were laid on places where it does not fit${readied.stopped ? `, and the readying stopped: ${readied.stopped}` : ""}; ` : " ";
  return new ActionError(
    "failed",
    `the ground round the sculk shrieker at ${fmt(at)} gives the sand trap room at ${places}${before ? ", counted with a carpet on every place the body can reach from the shrieker's floor" : " after the readying"}:${did}nothing was called, and the body is still crouched. Under one place in two the call is refused: take a shrieker on more open, level floor (each refusal says its count), or pass { anyRoom: true } to call here all the same; where the warden then comes out with no room the call fails at once and you have to get away from it`,
    { shrieker: { x: at.x, y: at.y, z: at.z }, room }
  );
}

/** The shrieker the call is made with: the one named, else the nearest within SHRIEKER_WITHIN. */
function shriekerFor(bot: Bot, named: Vec3Like | undefined, anyRoom = false): { at: Vec3; reach: ReadyReach | null } {
  const id = bot.registry.blocksByName.sculk_shrieker?.id;
  const here = bot.entity.position;
  let at: Vec3 | null = null;
  if (named && typeof named.x === "number" && typeof named.y === "number" && typeof named.z === "number") at = new Vec3(named.x, named.y, named.z).floored();
  else if (id !== undefined) at = bot.findBlocks({ matching: id, maxDistance: SHRIEKER_WITHIN, count: 8 }).sort((a, b) => a.distanceTo(here) - b.distanceTo(here))[0] ?? null;
  const block = at ? bot.blockAt(at) : null;
  if (!at || block?.name !== "sculk_shrieker") {
    throw new ActionError("not_found", `no sculk shrieker ${named ? `at ${fmt(named)}` : `within ${SHRIEKER_WITHIN} blocks`}: mc.buryWarden calls the warden with one, standing on it. Find one (mc.findBlocks("sculk_shrieker")) with open, level floor round it, sneak to it (mc.sneakTo) and call again, or name it: mc.buryWarden({ shrieker: {x, y, z} })`);
  }
  if (at.distanceTo(here) > SHRIEKER_WITHIN + 1) {
    throw new ActionError("unreachable", `the sculk shrieker at ${fmt(at)} is ${Math.round(at.distanceTo(here))} blocks away: sneak to it first (mc.sneakTo, within ${SHRIEKER_WITHIN - 2} blocks), then call mc.buryWarden again`);
  }
  const summons = String((block.getProperties() as { can_summon?: unknown }).can_summon);
  if (summons !== "true") throw new ActionError("failed", `the sculk shrieker at ${fmt(at)} calls no warden (one a player set does not): take another`);
  // The ground round it, before anything is called: the warden comes out somewhere within 5 blocks, and the trap needs
  // level floor of full blocks round that cell.
  // mode6: counted as the ground will be once readied (a carpet on every place the body reaches where the trap does not fit).
  const s = { x: at.x, y: at.y, z: at.z };
  const reach = bury.ready ? readyReach(bot, at) : null;
  const room = reach ? readyPlan(s, kindAtOf(bot), spawnAtOf(bot), (p) => reach.seers(p.cell).length > 0).room : trapRoom(s, kindAtOf(bot), spawnAtOf(bot));
  if (!roomGives(room, anyRoom)) throw roomRefusal(at, room, null, true);
  return { at, reach };
}

/** Whether the room lets the call go on (the check on, under one place in two refused unless { anyRoom: true }). */
function roomGives(room: { fits: number; of: number }, anyRoom: boolean): boolean {
  return !bury.roomCheck || anyRoom || (room.of > 0 && room.fits / room.of >= ROOM_SHARE);
}

/** mode6: the wait on the shrieker, for the places a warden comes out at as the ground is now (sandTrapPlan.ts shrieksAsked). */
function callMsFor(bot: Bot, shrieker: Vec3): number {
  if (!trapPlanKnobs.byColumn) return CALL_MS;
  const places = spawnPlaces({ x: shrieker.x, y: shrieker.y, z: shrieker.z }, kindAtOf(bot), spawnAtOf(bot)).length;
  return CALL_MS + (shrieksAsked(places) - 1) * SHRIEK_MS;
}

/** Stands on the shrieker until a warden comes out by it. The warden and when it appeared. */
async function callWarden(ctx: ActionContext, shrieker: Vec3): Promise<{ entity: Entity; at: number; warnings: number }> {
  const { bot } = ctx;
  const cell = { x: shrieker.x, y: shrieker.y, z: shrieker.z };
  const began = Date.now();
  const levelBefore = warningState(bot).level;
  if (!(await toCell(ctx, cell, 6000, false))) {
    throw new ActionError("unreachable", `no way onto the sculk shrieker at ${fmt(shrieker)} (the body stands at ${fmt(bot.entity.position)}): stand beside it with nothing between and call again`);
  }
  const mid = shrieker.offset(0.5, 0, 0.5);
  const callMs = callMsFor(bot, shrieker);
  const endWait = beginWait(bot, "on a sculk shrieker until its fourth warning brings a warden");
  try {
    while (Date.now() - began < callMs) {
      throwIfAborted(ctx);
      const entity = anyWarden(bot, mid, SUMMON_SPREAD + 4);
      if (entity) return { entity, at: Date.now(), warnings: Math.max(0, warningState(bot).level - levelBefore) };
      // Pushed or slid off it: back on (it shrieks only with a player on it).
      const p = bot.entity.position;
      if (Math.floor(p.x) !== cell.x || Math.floor(p.z) !== cell.z) await toCell(ctx, cell, 2000, false);
      await sleep(ctx, 50);
    }
  } finally {
    endWait();
  }
  throw new ActionError("failed", `no warden came in ${Math.round(callMs / 1000)} s on the sculk shrieker at ${fmt(shrieker)} (warning ${warningState(bot).level} of 4 heard): it may be a warden is near already, or the shrieker is spent. Nothing was set`);
}

/** The ring, the perch and the sand round the warden that just appeared. Throws with what is to do when it does not work. */
async function buildTrap(ctx: ActionContext, entity: Entity, appearedAt: number, wool: string, sand: string): Promise<Trap> {
  const { bot } = ctx;
  const p0 = entity.position;
  const cell: Cell = { x: Math.floor(p0.x), y: Math.floor(p0.y + 0.2), z: Math.floor(p0.z) };
  const mid = new Vec3(cell.x + 0.5, cell.y, cell.z + 0.5);
  const since = (): number => Date.now() - appearedAt;
  // mode5: with the retreat the skill's own, a failure says what failed and what the next try needs; how the body got
  // away is said after it (leaveWarden). The line: the words that leave the retreat to the caller.
  const fail = (what: string, data: Record<string, unknown>, next = ""): ActionError =>
    new ActionError("failed", bury.retreat ? what : `${what}. ${AWAY_SAID}${next ? `. ${next}` : ""}`, { ...data, ...(next ? { next } : {}) });
  if (Math.abs(cell.y - Math.floor(bot.entity.position.y + 0.2)) > 1 || Math.hypot(mid.x - bot.entity.position.x, mid.z - bot.entity.position.z) > REACH_OF_TRAP) {
    throw fail(`the warden came out at ${fmt(cell)}, too far from the body at ${fmt(bot.entity.position)} to wall it in in the ${Math.round(STANDS_MS / 1000)} s it stands there`, { warden: cell });
  }
  const plan = planTrap(cell, bot.entity.position, kindAtOf(bot));
  if ("why" in plan) {
    throw fail(`the warden came out at ${fmt(cell)}, where the sand trap has no room: ${plan.why}`, { warden: cell }, "For the next try take a sculk shrieker with open, level floor of full blocks round it");
  }
  setTrapPhase(bot, "build", cell);
  // mode6: a test's ear on the build's times (trapLog); none in a game.
  const note = (what: string): void => trapSaid(bot, `build ${secs(since())} s: ${what}; warden ${(entity.position.x - mid.x).toFixed(2)},${(entity.position.z - mid.z).toFixed(2)} off its middle, body at ${bot.entity.position.x.toFixed(2)},${bot.entity.position.y.toFixed(2)},${bot.entity.position.z.toFixed(2)}`);
  note(`plan at ${fmt(cell)}: ${plan.steps.length} stands, ${plan.uncarpet ? "a carpet at the last corner" : "no carpet at the last corner"}`);
  const inCell = (): boolean => !!entity.isValid && Math.hypot(entity.position.x - mid.x, entity.position.z - mid.z) <= IN_CELL;
  let set = 0;
  const ring = plan.steps.reduce((n, s) => n + s.set.length, 0);
  const out = (what: string): ActionError => fail(`the warden left its cell at ${fmt(cell)} ${secs(since())} s after it appeared, before ${what} (${set} of ${ring} wool of the ring set)`, { warden: cell, ringSet: set });
  const wall = async (cells: readonly Cell[], what: string): Promise<void> => {
    for (const c of cells) {
      throwIfAborted(ctx);
      if (!inCell()) throw out(what);
      if (kindAtOf(bot)(c) === "full") continue;
      // mode6: a carpet in a cell the plan sets (on a step's top): taken up first.
      if (kindAtOf(bot)(c) === "carpet") await takeUpCarpet(ctx, c);
      try {
        await setWool(ctx, wool, c);
      } catch (error) {
        note(`the wool at ${fmt(c)} failed`);
        throw error;
      }
      set++;
      note(`wool at ${fmt(c)}`);
    }
  };
  // 1. The ring, from three corners, each side walked through closed behind the body.
  for (const [i, step] of plan.steps.entries()) {
    if (!inCell()) throw out("the ring was closed");
    if (!(await toCell(ctx, step.stand, i === 0 ? 4000 : 2500, i === 0))) {
      throw fail(`the body did not get to its stand at ${fmt(step.stand)} beside the warden's cell ${fmt(cell)} (${set} of ${ring} wool of the ring set, ${secs(since())} s after it appeared)`, { warden: cell, ringSet: set });
    }
    note(`at the stand ${fmt(step.stand)}`);
    await wall(step.set, "the ring was closed");
  }
  const ringMs = since();
  if (!inCell()) throw out("the ring was closed");
  // 2. A block under the feet at the last corner, and onto the top of the side beside it (mode6: a carpet there taken
  // up first: the block goes into its cell).
  if (plan.uncarpet) await takeUpCarpet(ctx, plan.uncarpet);
  preferPillarBlock(bot, wool);
  let why: string | null;
  try {
    why = await stepUpOrWhy(ctx, 3);
  } finally {
    preferPillarBlock(bot, null);
  }
  const held = `The warden is walled in at ${fmt(cell)} (the ring closed ${secs(ringMs)} s after it appeared) and not buried: it stays in the ring, and with nobody within 24 blocks of it goes back into the ground after about a minute`;
  if (why) throw fail(`no block under the feet beside the ring (${why}). ${held}`, { warden: cell, ring: true });
  if (!(await toCell(ctx, plan.perch, 3000, false, true))) throw fail(`the body did not get onto the ring's top at ${fmt(plan.perch)}. ${held}`, { warden: cell, ring: true });
  await ontoTheMiddle(ctx);
  // 3. The side beside it raised, and the sand against it, over the warden's head.
  for (const c of plan.raise) {
    throwIfAborted(ctx);
    if (kindAtOf(bot)(c) === "carpet") await takeUpCarpet(ctx, c);
    if (kindAtOf(bot)(c) !== "full") await setWool(ctx, wool, c);
  }
  note("on the ring's top, the side raised");
  const landed = await setSand(ctx, plan, sand);
  note(`${landed} sand landed`);
  if (landed < SAND_COUNT) throw fail(`only ${landed} of ${SAND_COUNT} ${sand} came to lie in the warden's cells. ${held}`, { warden: cell, ring: true, sand: landed });
  return { plan, wardenId: entity.id, appearedAt, buriedAt: Date.now() };
}

/** The sand in the warden's column now (its three cells). */
function sandIn(bot: Bot, plan: TrapPlan): number {
  let n = 0;
  for (let dy = 0; dy < SAND_COUNT; dy++) {
    const name = bot.blockAt(new Vec3(plan.cell.x, plan.cell.y + dy, plan.cell.z))?.name ?? "";
    if (name === "sand" || name === "red_sand" || name === "gravel") n++;
  }
  return n;
}

/**
 * Sets sand over the warden's head against the raised side until three lie in its cells (one more try than needed at the
 * most). Each falls at once, so the cell over the head is free again when the one before has landed. How many lie there.
 */
async function setSand(ctx: ActionContext, plan: TrapPlan, sand: string): Promise<number> {
  const { bot } = ctx;
  const over = v(plan.sandAt);
  for (let tries = 0; tries < SAND_COUNT + 1 && sandIn(bot, plan) < SAND_COUNT; tries++) {
    throwIfAborted(ctx);
    const before = sandIn(bot, plan);
    const reference = bot.blockAt(v(plan.against));
    if (!reference || reference.boundingBox !== "block") break;
    if (inventoryCount(bot, sand) === 0) break;
    await ctx.hand.run(async () => {
      await equipUnlocked(ctx, sand);
      stopNavigation(bot);
      // The click's own wait is for a block that stays: this one falls. The world says below what came of it.
      await guarded(ctx, bot.placeBlock(reference, over.minus(reference.position)), { timeoutMs: 1200, what: `setting ${sand}` }).catch((error: unknown) => {
        if (error instanceof ActionError && error.code === "aborted") throw error;
      });
    });
    await waitFor(ctx, () => sandIn(bot, plan) > before, 2000, 25);
  }
  return sandIn(bot, plan);
}

/** The dry cells the body walks to from where it stands (reflexes.ts's search, as for the hold). */
/** mode6: the cells a body stands in on the way to an item. The search takes a carpet for a block stood on top of; a body
 *  there stands in the carpet's own cell, 1/16 up, and picks up from that height. */
function pickupCells(bot: Bot): Array<{ x: number; y: number; z: number; steps: number }> {
  return cellsFrom(bot).map((c) => (isCarpet(bot.blockAt(new Vec3(c.x, c.y - 1, c.z)) as Block | null) ? { ...c, y: c.y - 1 } : c));
}

function cellsFrom(bot: Bot): ReturnType<typeof reachableCells> {
  const lookup = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => {
    const id = bot.world.getBlockStateId(new Vec3(x, y, z));
    return id === undefined || id === null ? null : ((bot.registry.blocksByStateId[id] as { name: string; boundingBox: string } | undefined) ?? null);
  };
  const feet = bot.entity.position.offset(0, 0.2, 0).floored();
  return reachableCells(lookup, { x: feet.x, y: feet.y, z: feet.z }, 2500, 40, { dry: true });
}

/** One leg toward the place the warden is held from (out of its boom's reach, where a still player keeps it there). */
async function toHold(ctx: ActionContext, trap: Trap, quiet: boolean): Promise<void> {
  const { bot } = ctx;
  const cells = cellsFrom(bot);
  const goal = holdCell(cells, trap.plan.cell);
  if (!goal) return;
  if (quiet) {
    await sneakTo(ctx, { x: goal.x, y: goal.y, z: goal.z }, { range: 1, timeoutMs: 20000 }, { asIs: true }).catch((error: unknown) => {
      if (ctx.signal.aborted) throw error;
    });
    return;
  }
  const usual = bot.pathfinder.movements;
  bot.pathfinder.setMovements(plainMovements(usual));
  try {
    await runGoal(ctx, new goals.GoalBlock(goal.x, goal.y, goal.z), 12000, "out of the buried warden's boom").catch((error: unknown) => {
      if (ctx.signal.aborted) throw error;
    });
  } finally {
    bot.pathfinder.setMovements(usual);
  }
}

/** Holds the buried warden from out of its boom's reach until its entity is gone. How it went. */
async function holdBuried(ctx: ActionContext, trap: Trap): Promise<"dead" | "dug" | "gone" | "time"> {
  const { bot } = ctx;
  const cell = trap.plan.cell;
  let dying = false;
  let digging = false;
  let legs = 0;
  const endWait = beginWait(bot, "holding a buried warden until it is dead");
  try {
    for (;;) {
      throwIfAborted(ctx);
      const entity = bot.entities[trap.wardenId];
      const there = !!entity && !!entity.isValid && !!entity.position;
      if (there) {
        const read = readWarden(bot, entity);
        if (read.pose === DYING_POSE) dying = true;
        if (read.pose === POSE.DIGGING) digging = true;
        if (!dying && Math.hypot(entity.position.x - (cell.x + 0.5), entity.position.z - (cell.z + 0.5)) > TRAP_WARDEN_WITHIN) {
          traps.delete(bot);
          throw new ActionError("failed", `the warden got out of the trap at ${fmt(cell)} (it is at ${fmt(entity.position)}, ${secs(Date.now() - trap.buriedAt)} s after the sand). Get away from it: mc.sneakTo to a place 30 blocks off`, { warden: cell });
        }
      }
      const p = bot.entity.position;
      const move = buriedMove(there, Math.hypot(p.x - (cell.x + 0.5), p.z - (cell.z + 0.5)));
      if (move === "gone") return dying ? "dead" : digging ? "dug" : "gone";
      if (Date.now() - trap.buriedAt > HOLD_MS) return "time";
      if ((move === "retreat" || move === "nearer") && legs < 12) {
        legs++;
        await toHold(ctx, trap, move === "nearer");
        continue;
      }
      await sleep(ctx, 200);
    }
  } finally {
    endWait();
  }
}

/** Sneaks to what the warden dropped by the trap and picks it up. Sculk catalysts carried after. */
/**
 * mode7: the most one walk of the fetch takes, by the way it has to go: FETCH_WALK_MS and FETCH_BLOCK_MS a block of the
 * straight line, 40 s at most. At city E (docs/phases/mode7.md, section 5) a walk to the cell it was to pick the catalyst
 * up from stood wedged at that cell's edge, 0.2 blocks short of it, and the standstill watch (30 s within 2 blocks) cut
 * the call before the walk's own 40 s were over: the model was told of a standstill, not where the catalyst lay. A walk
 * that ends within 2 blocks of its cell without the catalyst sends the next try to another cell. A bound of 15 s for
 * every walk cut a sneaking walk of 18 blocks in the arena while it went on (the catalyst left: measured).
 */
const FETCH_WALK_MS = 8000;
const FETCH_BLOCK_MS = 2000;

async function fetchCatalyst(ctx: ActionContext, trap: Trap): Promise<number> {
  const { bot } = ctx;
  const cell = trap.plan.cell;
  const mid = new Vec3(cell.x + 0.5, cell.y, cell.z + 0.5);
  const before = inventoryCount(bot, "sculk_catalyst");
  // mode6: the catalyst among the items there (a carpet taken up at the trap lies there too: measured, the fetch walked to
  // it and left the catalyst); an item whose kind the client has not been told yet only where no catalyst is known.
  const kindOf = (e: Entity): string | null => (e as unknown as { getDroppedItem?: () => { name: string } | null }).getDroppedItem?.()?.name ?? null;
  const dropped = (): Entity | null => {
    const items = Object.values(bot.entities).filter((e) => e.name === "item" && e.isValid && !!e.position && e.position.distanceTo(mid) <= 8);
    return items.find((e) => kindOf(e) === "sculk_catalyst") ?? items.find((e) => kindOf(e) === null) ?? null;
  };
  // The body is out of the client's sight of small things at the hold's distance sometimes: nearer first, then the item.
  if (!(await waitFor(ctx, dropped, 3000, 100))) {
    await sneakTo(ctx, { x: cell.x, y: cell.y, z: cell.z }, { range: 4, timeoutMs: 40000 }, { asIs: true }).catch((error: unknown) => {
      if (ctx.signal.aborted) throw error;
    });
  }
  // mode7: the cells a walk of the fetch came within 2 blocks of and did not pick it up from; the next try takes another.
  const walked: string[] = [];
  for (let tries = 0; tries < 3 && inventoryCount(bot, "sculk_catalyst") <= before; tries++) {
    const item = await waitFor(ctx, dropped, 3000, 100);
    trapSaid(bot, `fetch ${tries}: from ${fmt(bot.entity.position)}, items ${Object.values(bot.entities).filter((e) => e.name === "item" && e.isValid && !!e.position && e.position.distanceTo(mid) <= 16).map((e) => `${kindOf(e) ?? "?"} at ${fmt(e.position)}`).join(", ") || "none"}; ${item ? `to ${fmt(item.position)}` : "none to fetch"}`);
    if (!item) break;
    // mode6: to a cell it is picked up from (pickupCell): its own, else one beside it (under a wool of the ring, a carpet's
    // cell, no body stands). The line: the item's own cell.
    const own = item.position.floored();
    const to = bury.pickup ? (pickupCell(pickupCells(bot).filter((c) => !walked.includes(`${c.x},${c.y},${c.z}`)), item.position) ?? own) : own;
    trapSaid(bot, `fetch ${tries}: the walk to ${fmt(to)}`);
    const far = Math.hypot(to.x + 0.5 - bot.entity.position.x, to.y - bot.entity.position.y, to.z + 0.5 - bot.entity.position.z);
    await sneakTo(ctx, { x: to.x, y: to.y, z: to.z }, { range: 0.5, timeoutMs: bury.pickup ? Math.min(40000, FETCH_WALK_MS + FETCH_BLOCK_MS * far) : 40000 }, { asIs: true }).catch((error: unknown) => {
      if (ctx.signal.aborted) throw error;
    });
    await waitFor(ctx, () => inventoryCount(bot, "sculk_catalyst") > before, 2500, 100);
    if (bury.pickup && bot.entity.position.distanceTo(new Vec3(to.x + 0.5, to.y, to.z + 0.5)) <= 2) walked.push(`${to.x},${to.y},${to.z}`);
  }
  return inventoryCount(bot, "sculk_catalyst");
}

/** How a retreat ended (pure words): what the model reads after the failure. */
export function awayWords(end: "gone" | "dug" | "attacks" | "out" | "near", r: { blocks: number; seconds: number; off: number | null }): string {
  const went = `The body went ${r.blocks} blocks from it, quietly`;
  if (end === "dug") return `${went}, and waited out of its smell: the warden went back into the ground ${r.seconds} s after the try failed. The shriekers' warnings stay with the body for about 10 minutes each: sneak on (mc.sneakTo), the next shriek brings another warden`;
  if (end === "gone") return `${went}: the warden is no longer seen ${r.seconds} s after the try failed. The shriekers' warnings stay with the body for about 10 minutes each: sneak on (mc.sneakTo)`;
  if (end === "attacks") return `${went} (${r.seconds} s), and the warden attacks: the body's own flight has it now, out of its boom's reach. No fight with it, and no call of mc.buryWarden while it is out`;
  const where = r.off === null ? "" : `, ${r.off} blocks from it`;
  if (end === "out") return `${went} and waited ${r.seconds} s out of its smell${where}: the warden is still out. It goes back into the ground only after a minute with nobody within 24 blocks of it every way: stay away from it, further off if anything, and do not walk back toward it or its shrieker while it is out`;
  return `${went} in ${r.seconds} s and found no way further${where}: still within its smell (24 blocks every way). Stand still and crouched; if there is a way further from it, mc.sneakTo there, never toward it`;
}

/**
 * mode5: the retreat after a try that failed with the warden `entity` out (see the header). Returns the error to throw:
 * `error`'s words, how the retreat ended, and what the next try needs.
 */
async function leaveWarden(ctx: ActionContext, entity: Entity, error: ActionError, say: (words: string) => void): Promise<ActionError> {
  const { bot } = ctx;
  const t0 = Date.now();
  const from = bot.entity.position.clone();
  try {
    ctx.report?.({ type: "reflex", name: "sand_trap", detail: `mc.buryWarden failed: ${error.message}. The body goes away from the warden quietly and waits out of its smell`.slice(0, 420) });
  } catch {
    // the report's trouble is not the retreat's
  }
  setTrapPhase(bot, "away");
  say("goes away from the warden quietly after a try that failed, and waits out of its smell until it is back in the ground");
  const there = (): Entity | null => {
    const e = bot.entities[entity.id];
    return e && e.isValid && e.position ? e : null;
  };
  const smell = (): number => {
    const e = there();
    return e ? boxAway(e.position, bot.entity.position) : Infinity;
  };
  let digging = false;
  let stuck = 0;
  let nextWay = 0;
  let end: Parameters<typeof awayWords>[0] = "out";
  const endWait = beginWait(bot, "waiting out of a warden's smell until it is back in the ground");
  try {
    while (Date.now() - t0 < AWAY_WAIT_MS) {
      throwIfAborted(ctx);
      const e = there();
      if (!e) {
        end = digging ? "dug" : "gone";
        break;
      }
      if (readWarden(bot, e).pose === POSE.DIGGING) digging = true;
      if (attacksNow(bot, e)) {
        end = "attacks";
        break;
      }
      if (smell() < AWAY_AGAIN && Date.now() >= nextWay) {
        const before = bot.entity.position.clone();
        await quietAway(ctx, entity.id);
        if (bot.entity.position.distanceTo(before) >= 1) {
          stuck = 0;
          continue;
        }
        // No step made: again in a moment; twice in a row within its smell, the wait is not here.
        stuck++;
        nextWay = Date.now() + AWAY_RETRY_MS;
        const now = there();
        if (stuck >= 2 && now && smell() < WARDEN_SMELLS && !attacksNow(bot, now)) {
          end = "near";
          break;
        }
        continue;
      }
      await sleep(ctx, 250);
    }
  } finally {
    endWait();
    // The warden attacks, or the call is cut: the body's own answers from here.
    if (end === "attacks" || ctx.signal.aborted) setTrapPhase(bot, null);
  }
  const e = there();
  const said = awayWords(end, {
    blocks: Math.round(bot.entity.position.distanceTo(from)),
    seconds: Math.round((Date.now() - t0) / 1000),
    off: e ? Math.round(e.position.distanceTo(bot.entity.position)) : null
  });
  const next = typeof error.data.next === "string" ? `. ${error.data.next}` : "";
  return new ActionError("failed", `${error.message}. ${said}${next}`, { ...error.data, away: end });
}

/**
 * mode3: calls a warden with a sculk shrieker, walls it in with wool where it comes out, buries it in sand, holds it from
 * out of its boom's reach until it is dead and picks up its sculk catalyst (see the header). Needs 12 wool and 4 sand (or
 * red sand, gravel) and the body within 6 blocks of the shrieker.
 */
export async function buryWarden(ctx: ActionContext, options: BuryOptions = {}): Promise<BuryResult> {
  const { bot } = ctx;
  const t0 = Date.now();
  let trap = traps.get(bot) ?? null;
  let words = "";
  // mode6: what the readying did, said in the result.
  let readied: Readied | null = null;
  const readySaid = (): string => (readied && readied.set > 0 ? ` Before the call ${readied.set} carpets were laid round the shrieker, on places where the trap would not have fit (${readied.left} such places left${readied.stopped ? `; the readying stopped: ${readied.stopped}` : ""}).` : "");
  const endStep = stepDoing(bot, {
    call: "mc.buryWarden",
    words: () => words,
    limitMs: null,
    ends: "a warden walled in or buried stays so for about a minute with nobody near; mc.buryWarden again goes on with a buried one"
  });
  try {
    if (trap) standUp(bot);
    if (trap && !wardenOf(bot, trap)) {
      // Gone since the last call was cut: dead if it left its catalyst.
      traps.delete(bot);
      setTrapPhase(bot, "fetch", trap.plan.cell);
      const before = inventoryCount(bot, "sculk_catalyst");
      words = "looks for the sculk catalyst of the warden that was buried";
      const catalyst = await fetchCatalyst(ctx, trap);
      const cell = { x: trap.plan.cell.x, y: trap.plan.cell.y, z: trap.plan.cell.z };
      const killed = catalyst > before;
      return { killed, catalyst, cell, seconds: Math.round((Date.now() - t0) / 1000), said: killed ? `the warden buried at ${fmt(cell)} is dead: its sculk catalyst picked up (${catalyst} carried)` : `the warden buried at ${fmt(cell)} is gone and left no sculk catalyst there: it went back into the ground` };
    }
    if (trap) {
      setTrapPhase(bot, "buried", trap.plan.cell);
    } else {
      const need = trapNeeds(carriedOf(bot));
      if (need) throw new ActionError("missing_item", need);
      const loose = anyWarden(bot, bot.entity.position, 48);
      if (loose) {
        throw new ActionError("failed", `a warden is out already, ${Math.round(loose.position.distanceTo(bot.entity.position))} blocks away: the sand trap takes one only while it comes out of the ground. Get away from it quietly (mc.sneakTo, 30 blocks and more) and stay there${bury.retreat ? ": it goes back into the ground only after a minute with nobody within 24 blocks of it every way" : "; a warden nobody disturbs goes back into the ground after a minute"}`);
      }
      const carried = carriedOf(bot);
      const wool = woolOf(carried) as string;
      const sand = sandOf(carried) as string;
      const { at: shrieker, reach } = shriekerFor(bot, options.shrieker, options.anyRoom === true);
      // mode6: the ground readied, crouched, then counted again as it is.
      if (reach) {
        setTrapPhase(bot, "ready");
        words = `readies the ground round the sculk shrieker at ${fmt(shrieker)} with carpets, where the trap would not fit`;
        readied = await readyGround(ctx, shrieker, wool, reach, (w) => (words = w));
        const room = trapRoom({ x: shrieker.x, y: shrieker.y, z: shrieker.z }, kindAtOf(bot), spawnAtOf(bot));
        if (!roomGives(room, options.anyRoom === true)) throw roomRefusal(shrieker, room, readied, false);
      }
      // Upright from here (a refusal above left the body crouched: sneakWalk.ts CROUCH_KEEPS).
      standUp(bot);
      setTrapPhase(bot, "call");
      words = `stands on the sculk shrieker at ${fmt(shrieker)} until its fourth warning brings a warden`;
      const called = await callWarden(ctx, shrieker);
      words = "walls in the warden that comes out of the ground and buries it in sand";
      try {
        trap = await buildTrap(ctx, called.entity, called.at, wool, sand);
      } catch (error) {
        // mode5: the warden is out and the trap is not: the retreat is the skill's, whatever stopped the trap (trapFailure).
        if (!bury.retreat || ctx.signal.aborted) throw error;
        throw await leaveWarden(ctx, called.entity, trapFailure(error, called.entity.position), (w) => (words = w));
      }
      traps.set(bot, trap);
      setTrapPhase(bot, "buried", trap.plan.cell);
    }
    words = `holds the buried warden at ${fmt(trap.plan.cell)} from out of its boom's reach until it is dead (about ${Math.max(0, Math.round((250_000 - (Date.now() - trap.buriedAt)) / 1000))} s more)`;
    const end = await holdBuried(ctx, trap);
    traps.delete(bot);
    setTrapPhase(bot, end === "dead" ? "fetch" : null, trap.plan.cell);
    const cell = { x: trap.plan.cell.x, y: trap.plan.cell.y, z: trap.plan.cell.z };
    const buried = `walled in with wool and buried in ${SAND_COUNT} sand at ${fmt(cell)} ${secs(trap.buriedAt - trap.appearedAt)} s after it came out`;
    if (end !== "dead") {
      const how = end === "dug" ? "went back into the ground" : end === "time" ? "is still there and not dead" : "is gone";
      return { killed: false, catalyst: inventoryCount(bot, "sculk_catalyst"), cell, seconds: Math.round((Date.now() - t0) / 1000), said: `the warden (${buried}) ${how} ${secs(Date.now() - trap.buriedAt)} s after the sand: it left nothing. The warnings stay with the body for about 10 minutes each.${readySaid()}` };
    }
    words = "sneaks to the sculk catalyst the dead warden left";
    const catalyst = await fetchCatalyst(ctx, trap);
    return {
      killed: true,
      catalyst,
      cell,
      seconds: Math.round((Date.now() - t0) / 1000),
      said: `the warden is dead: ${buried}, dead ${secs(Date.now() - trap.buriedAt)} s after the sand; ${catalyst} sculk catalyst carried. The shriekers' warnings stay with the body for about 10 minutes each: go on sneaking (mc.sneakTo), or the next shriek brings another warden.${readySaid()}`
    };
  } finally {
    endStep();
    endTrapCall(bot);
  }
}

/** Test hook: forgets a trap (a new arena). */
export function forgetTrap(bot: Bot): void {
  traps.delete(bot);
  setTrapPhase(bot, null);
}

/** mode9: the build's walk to a stand and its wool, as the ring sets them, for a server test with no warden. */
export const forTests = { toCell, setWool };

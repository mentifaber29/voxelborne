// 14s, the owner's word (2026-11-30, after z14c-s3), translated: "On the death in the cave without a tool: in an
// emergency, when he really has no tool left but is down in a cave, he may of course dig his way up through the stone by
// hand, slowly; he should not walk round in the cave, for that way he would never get out; simply build up by hand, even if
// it takes long." His exception to "never dig by hand" (9f), for this emergency only.
//
// z14c-s3 (line d64ef2a1, server 3): out of the Nether at 205.8 min into its portal at y -55 with 1 plank, no stick and a
// wooden pickaxe that broke at 206.8 at y -39; from then on no pickaxe and nothing to make one (pickaxe_first: "no 2 sticks,
// nor planks or a log for them"). The model's walks went from cave to cave for 50 minutes (to the strip mine, to the bed,
// back to the portal at y -55 to "make a stone sword", 40 goTo calls, most of them cut by "flee: no weapon"); a pillar it
// built by hand had it at y 35 at 212.8, then it went down again. Shot dead at y -12 at 259.6.
//
// The rule, narrowly: in the overworld, below ground (gatherFood.ts undergroundAt: covered, and little sky light or deep
// cover), no pickaxe carried and none to be made of what is carried (pickaxePlan.ts pickaxeNowPlan: no iron, no stone,
// no wood for it, or no table), the body free and nothing at hand (gearDanger.ts choreCut), between programs or cutting a
// program's walk or wait (goTo, wait: the walks round the cave; never the model's own mine, pillar or dig): the body
// climbs to the surface by mc.gatherFood's own climb (gatherFood.ts climbUp, 6n and 6t: stages of 4 up within a few blocks
// of the column, the pathfinder digging its stair, a column of what is carried where it builds up), each stage given the
// minutes a dig by hand takes. A stop that did not get it out is tried again after DIG_OUT_AGAIN_MS. digOutKnobs.handUp
// off: the line (nothing climbs by itself).
//
// hole1 (docs/phases/hole1.md; the owner's server, 2026-12-08): the hole the idle routine digs for the night
// (src/brain/idle.ts: three down and a block over the head) is no cave the bot is lost in. Dieter, with no task after a
// building task and no pickaxe (a wooden axe, sand, dirt), dug in at dusk; 1.5 s later this rule had him "below ground with
// no pickaxe" and climbed him out, the routine dug in again, 14 times in ten minutes, each hole deeper (y 60 down to 52).
// The routine names its hole to the body (shelterAt); while the bot is in it, nothing climbs. digOutKnobs.shelter off: the
// line before.
import type { Bot } from "mineflayer";
import { normalizeDimension } from "../core/worldState";
import { eyesInWater } from "./breathing";
import { callsInFlight } from "./calls";
import type { ActionContext } from "./context";
import { choreCut } from "./gearDanger";
import { climbToSurface, undergroundAt } from "./gatherFood";
import { carriedNow, pickaxeNowPlan } from "./pickaxePlan";
import { safetyOf } from "./tidy";
import { inHole, shelterOf } from "./shelterHole";

/** 14s: the climb by hand in the emergency (the fix); off, the line. */
export const digOutKnobs: { handUp: boolean; shelter: boolean } = { handUp: true, shelter: true };

// hole1: the night shelter's hole (the floor cell the bot stands in), named by the idle routine; null when it is out of it.
// sync1: kept in shelterHole.ts, a module that imports nothing, so that the observation's line of what the body does now
// (bodyNow.ts) reads it without this module's imports (a cycle through gatherFood.ts and bareCave.ts).
export { inHole, shelterAt, shelterOf } from "./shelterHole";
/** hole1: the bot sits in the hole its idle routine dug for the night. */
export function inShelter(bot: Bot): boolean {
  return !!bot.entity && inHole(bot.entity.position, shelterOf(bot));
}

/** The reaction's limit: a long program's (the climb goes on from where it stopped at the next quiet moment). */
export const DIG_OUT_MS = 600_000;
/** A stage of the climb (4 up) by hand: three to ten blocks dug, 7.5 s each in stone, 15 in deepslate. */
export const DIG_OUT_STAGE_MS = 180_000;
/** A climb that ended below ground is not begun again within this. */
export const DIG_OUT_AGAIN_MS = 60_000;
/** A program's walk or wait cut for the climb not again within this. */
export const DIG_OUT_CUT_AGAIN_MS = 60_000;
/** Looked at at most this often. */
const LOOK_MS = 2000;
/** The calls the climb may cut into: the walks round the cave and the waits; never the model's own digging or building. */
const CUT_CALLS: ReadonlySet<string> = new Set(["goTo", "wait"]);
/** A crafting table this near is at hand (pickaxePlan.ts's TABLE_AT_HAND). */
const TABLE_AT_HAND = 4.5;

export interface DigOutWatch {
  dimension: string;
  underground: boolean;
  /** hole1: in the hole the idle routine dug for the night (its shelter, not a cave). */
  sheltered?: boolean;
  carried: Readonly<Record<string, number>>;
  tableNear: boolean;
  busy: boolean;
  calls: readonly string[];
  free: boolean;
  fighting: boolean;
  now: number;
  againAt: number;
  cutQuietUntil: number;
  unsafe: () => string | null;
}

/** Whether the body climbs out now (pure): the words and whether it cuts a program's walk, or null. */
export function judgeDigOut(s: DigOutWatch): { why: string; cut: boolean } | null {
  if (!digOutKnobs.handUp || s.dimension !== "overworld" || !s.underground) return null;
  if (digOutKnobs.shelter && s.sheltered) return null;
  if (Object.entries(s.carried).some(([name, n]) => n > 0 && name.endsWith("_pickaxe"))) return null;
  const { plan, why } = pickaxeNowPlan(s.carried, { tableNear: s.tableNear });
  if (plan) return null;
  if (s.fighting || !s.free || s.now < s.againAt) return null;
  let cut = false;
  if (s.busy) {
    if (s.now < s.cutQuietUntil || s.calls.length === 0 || !s.calls.every((c) => CUT_CALLS.has(c))) return null;
    cut = true;
  }
  if (s.unsafe()) return null;
  return {
    why: `below ground with no pickaxe and nothing to make one (${why}): up to the surface by hand, a stair dug through the stone, slow as it is${cut ? `, cutting into the program's ${s.calls.join(", ")}` : ""}`,
    cut
  };
}

interface Book {
  lookAt: number;
  againAt: number;
  cutQuietUntil: number;
}
const books = new WeakMap<Bot, Book>();
function bookOf(bot: Bot): Book {
  let b = books.get(bot);
  if (!b) books.set(bot, (b = { lookAt: 0, againAt: 0, cutQuietUntil: 0 }));
  return b;
}

/** The tick's look (Reflexes.tick, with the chores): the climb to begin, or null. */
export function digOutWanted(bot: Bot, host: { busy: boolean; fighting: boolean; hand: { locked: boolean } }, now = Date.now()): { why: string; cut: boolean } | null {
  if (!digOutKnobs.handUp || !bot.entity || bot.health <= 0 || !bot.inventory) return null;
  if (normalizeDimension(bot.game?.dimension) !== "overworld") return null;
  const book = bookOf(bot);
  if (now < book.lookAt) return null;
  book.lookAt = now + LOOK_MS;
  const calls = host.busy ? callsInFlight(bot) : [];
  if (host.busy && (calls.length === 0 || !calls.every((c) => CUT_CALLS.has(c)))) return null;
  const carried = carriedNow(bot);
  if (Object.entries(carried).some(([name, n]) => n > 0 && name.endsWith("_pickaxe"))) return null;
  const table = bot.registry.blocksByName.crafting_table?.id;
  const pf = bot.pathfinder as unknown as { isBuilding?: () => boolean; isMining?: () => boolean } | undefined;
  const free = !!bot.entity.onGround && !eyesInWater(bot) && !bot.targetDigBlock && !pf?.isBuilding?.() && !pf?.isMining?.() && !host.hand.locked && !bot.usingHeldItem && !(bot as unknown as { vehicle?: unknown }).vehicle;
  const call = judgeDigOut({
    dimension: "overworld",
    underground: undergroundAt(bot),
    sheltered: inShelter(bot),
    carried,
    tableNear: table !== undefined && typeof bot.findBlock === "function" && bot.findBlock({ matching: table, maxDistance: TABLE_AT_HAND }) !== null,
    busy: host.busy,
    calls,
    free,
    fighting: host.fighting,
    now,
    againAt: book.againAt,
    cutQuietUntil: book.cutQuietUntil,
    unsafe: () => choreCut(safetyOf(bot))
  });
  if (call?.cut) book.cutQuietUntil = now + DIG_OUT_CUT_AGAIN_MS;
  return call;
}

/** The climb: gatherFood's stages to the surface by hand, DIG_OUT_MS at most; the words of where it got to. */
export async function digOut(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  const from = bot.entity.position.floored();
  const t0 = Date.now();
  let why: string | null = null;
  try {
    why = await climbToSurface(ctx, t0 + DIG_OUT_MS - 3000, { stageMs: DIG_OUT_STAGE_MS });
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    why = error instanceof Error ? error.message.slice(0, 200) : String(error);
  }
  const y = Math.floor(bot.entity.position.y);
  const seconds = Math.round((Date.now() - t0) / 1000);
  if (!undergroundAt(bot)) return `out at the surface by hand: y ${from.y} to ${y} in ${seconds} s`;
  bookOf(bot).againAt = Date.now() + DIG_OUT_AGAIN_MS;
  return `y ${from.y} to ${y} in ${seconds} s, still below ground${why ? ` (${why.slice(0, 200)})` : ""}; again in ${DIG_OUT_AGAIN_MS / 1000} s`;
}

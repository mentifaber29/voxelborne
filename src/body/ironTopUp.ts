// Round iron1 (docs/phases/iron1.md), the owner's word of 2026-12-16 (ironReserve.ts has it in full): "yes, reserve before
// the lava search ... he should simply gather the reserves together before that and enter the Nether with what is left ...
// only if he then has fewer than 10 before the lava search should he top up once more, but then straight through".
// The case: pc4-04 and pc4-06 (2026-12-16, z1-complete-minecraft) began their lava search with 7 and 3 iron ingots (the kit
// made; the model's extra shields, a second bucket and the spare iron pickaxes took the rest) and lit their cast portals at 85.2
// and 86.6 min with 0 ingots. 14s3's gate held them for the reserve's 10; both went back up for iron and were not in the Nether
// when the two-hour rule stopped them at 120 min.
// So, once a bot, at the first call of the model's that begins the search for lava for the cast portal, with fewer than the
// reserve's 10 iron carried (ingots and raw iron together: the body smelts the raw iron), the body mines the rest first with the
// strip mine's own iron mining (mc.stripMine's want of iron, at its level y 16; 14s2's floor applies as to every iron mining),
// and the call then goes on as asked: the model has nothing new to learn. The entries (api.ts, the programs' calls only, so no
// body's own call starts it): mc.stripMine and mc.exploreCave with lava wanted, mc.castPortal, and mc.digDown to below the
// iron's band (y -24: the way down to the lakes at y -55 passes y 16; the packs' "mc.digDown(-54), then mc.castPortal()", as
// pc4-04 and pc4-06 both began). Then "straight through": the mark is the bot's for the run, and no later lava search, worn
// pickaxe or portal sends it back for iron (the gate's iron is gone: ironReserve.ts iron1Knobs.noGate).
// Only in an End run (iron1b, the owner's word of 2026-12-16, translated: "the top-up before the lava search applies only in
// End runs; there it stays exactly as built; in ordinary tasks (npm run agent) there is never a top-up"): with isEndRun(bot)
// false (bowLock.ts: set by the brain when the goal names the dragon, brain/endRun.ts) nothing is mined and nothing is marked,
// so an End run set later still gets its one top-up.
// Not asked: in the Nether or the End; after the bot's first way into the Nether (marked: the top-up is the way to the first
// portal's); with a piece of the set's armour still to make (the first mining's floor mines the reserve with the kit; not
// marked); with 10 or more carried (marked: the check is made once, at the lava search's first call).
// Time: it runs inside the program that called, whose time limit the body does not move: the top-up gets that program's time
// left less TOP_UP_KEEP (the call's own), at most TOP_UP_SECONDS (the strip mine's own 300), and with less than TOP_UP_LEAST
// to give it waits for the next entry (not marked). A top-up cut from outside (a reflex, a stop, a death) is no try: the next
// entry goes on with it (the strip mine remembers its tunnel), TOP_UP_TRIES starts at most. Said to the model as the reflex
// event `iron_reserve`, and to the trace as strip_mine lines. Knob: iron1Knobs.topUp (IRON1=off: the line, no top-up).
import type { Bot } from "mineflayer";
import { countInventory, normalizeDimension } from "../core/worldState";
import { programTimeLeft } from "./calls";
import { throwIfAborted, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { armourToMake, iron1Knobs, ironReserveFor, ironReserveOf } from "./ironBudget";
import { isEndRun } from "./bowLock";
import { netherEnteredOf } from "./netherFirstFood";
import type { StripMineOptions, StripMineResult } from "./stripMine";

/** The top-up's most seconds: the strip mine's own default call (stripPlan.ts STRIP_SECONDS). */
export const TOP_UP_SECONDS = 300;
/** Seconds of the program's time kept for the call itself after the top-up. */
export const TOP_UP_KEEP = 60;
/** Fewer seconds than this to give the top-up: not begun in this call (the stair to y 16 alone takes a minute from the surface). */
export const TOP_UP_LEAST = 120;
/** Starts at most: a top-up cut from outside goes on at the next entry, the last start marks it whatever comes of it. */
export const TOP_UP_TRIES = 3;
/** Seconds kept free of the program's time limit for a call's own end after a top-up (fitSeconds). */
export const AFTER_MARGIN = 15;
/**
 * The iron's band's foot (caves.ts BANDS.iron.low: the middle ore's triangle from -24 to 56): a mc.digDown to below it is the way
 * down past the iron to the lakes (or the diamonds), the last place on the way where the reserve is mined well.
 */
export const IRON_BAND_LOW = -24;
/** What counts as iron carried beside the ingots (caves.ts CARRIED.iron, the strip mine's own count). */
const IRON_RAW = ["raw_iron", "iron_ore", "deepslate_iron_ore"];

export interface TopUpState {
  /** Checked once and done (or tried to its end): never again for this bot. */
  done: boolean;
  /** Top-ups begun. */
  starts: number;
}

export interface TopUpView {
  dimension: string;
  /** Everything carried and worn. */
  inventory: Readonly<Record<string, number>>;
  /** The bot has been in the Nether (netherFirstFood.ts netherEnteredOf). */
  netherEntered: boolean;
  /** iron1b: the bot is in an End run (bowLock.ts isEndRun); the top-up is only there. */
  endRun: boolean;
  /** The ms left of the calling program's time limit, or null (none noted). */
  programLeftMs: number | null;
  state: TopUpState;
}

export type TopUpPlan =
  | { want: number; seconds: number; carried: number; reserve: number; last: boolean }
  | { skip: string; mark: boolean };

/** iron1: the ingots and the raw iron (and iron ore) carried, the reserve's count (the body smelts the raw). */
export function ironCarried(all: Readonly<Record<string, number>>): number {
  return (all.iron_ingot ?? 0) + IRON_RAW.reduce((n, name) => n + (all[name] ?? 0), 0);
}

/** iron1: whether a mc.digDown to `targetY` in this dimension is the way down past the iron (pure). */
export function descentPastIron(dimension: string, targetY: unknown): boolean {
  return dimension === "overworld" && typeof targetY === "number" && targetY < IRON_BAND_LOW;
}

/**
 * iron1: the top-up before the lava search (pure): the iron to ask of the strip mine (the reserve less the ingots carried: the
 * strip mine counts the raw iron carried toward its want) and its seconds, or why not now and whether that is the run's answer.
 */
export function topUpPlan(v: TopUpView, on: boolean = iron1Knobs.topUp): TopUpPlan {
  if (!on) return { skip: "off", mark: false };
  // iron1b: only in an End run; not marked, so that an End run set later still gets its one top-up.
  if (!v.endRun) return { skip: "not an End run", mark: false };
  if (v.state.done) return { skip: "checked before in this run", mark: false };
  if (v.dimension !== "overworld") return { skip: `in ${v.dimension}`, mark: false };
  if (v.netherEntered) return { skip: "after the first way into the Nether", mark: true };
  const reserve = ironReserveOf();
  if (reserve === 0) return { skip: "no reserve kept", mark: false };
  if (armourToMake(v.inventory)) return { skip: "the set's armour still to make: the first mining's floor mines the reserve with it", mark: false };
  const carried = ironCarried(v.inventory);
  if (carried >= reserve) return { skip: `${carried} iron carried, the reserve's ${reserve} in hand`, mark: true };
  const left = v.programLeftMs === null ? TOP_UP_SECONDS : Math.floor(v.programLeftMs / 1000) - TOP_UP_KEEP;
  const seconds = Math.min(TOP_UP_SECONDS, left);
  if (seconds < TOP_UP_LEAST) return { skip: `${Math.max(0, left)} s of the program's time to give it, ${TOP_UP_LEAST} wanted`, mark: false };
  return { want: reserve - (v.inventory.iron_ingot ?? 0), seconds, carried, reserve, last: v.state.starts + 1 >= TOP_UP_TRIES };
}

/** iron1: a call's maxSeconds after a top-up, within the program's time left less AFTER_MARGIN (pure; undefined: as asked). */
export function fitSeconds(asked: number | undefined, fallback: number, programLeftMs: number | null): number | undefined {
  if (programLeftMs === null) return asked;
  const fit = Math.floor(programLeftMs / 1000) - AFTER_MARGIN;
  const want = typeof asked === "number" && Number.isFinite(asked) && asked > 0 ? asked : fallback;
  return fit < want ? Math.max(20, fit) : asked;
}

const states = new WeakMap<Bot, TopUpState>();

/** iron1: the bot's mark for the run. */
export function topUpStateOf(bot: Bot): TopUpState {
  let s = states.get(bot);
  if (!s) states.set(bot, (s = { done: false, starts: 0 }));
  return s;
}

/** iron1: the mark forgotten (the server tests: each rep a run's first lava search). */
export function forgetTopUp(bot: Bot): void {
  states.delete(bot);
}

function trail(bot: Bot, line: string): void {
  try {
    bot.emit("strip_mine" as never, line as never);
  } catch {
    // the trace's trouble only
  }
}

export interface TopUpDone {
  entry: string;
  /** The iron carried before and after (ingots and raw). */
  before: number;
  after: number;
  seconds: number;
  /** The strip mine's stop, or its failure. */
  stopped: string;
  words: string;
}

/**
 * iron1: before the lava search (`entry`, the model's call), once a bot: the reserve's iron mined first when fewer than its 10
 * are carried, by `mine` (api.ts: the model's mc.stripMine as it is bound, with the want of iron). Null when nothing was mined
 * (topUpPlan's reasons); a cut from outside is thrown on as the call's own.
 */
export async function topUpBeforeLava(ctx: ActionContext, entry: string, mine: (options: StripMineOptions) => Promise<StripMineResult>): Promise<TopUpDone | null> {
  const { bot } = ctx;
  throwIfAborted(ctx);
  const state = topUpStateOf(bot);
  const plan = topUpPlan({ dimension: normalizeDimension(bot.game?.dimension), inventory: countInventory(bot.inventory.slots), netherEntered: netherEnteredOf(bot), endRun: isEndRun(bot), programLeftMs: programTimeLeft(bot), state });
  if ("skip" in plan) {
    if (plan.mark) {
      state.done = true;
      trail(bot, `iron1: the reserve checked before the lava search (${entry}): ${plan.skip}; not asked again in this run`);
    } else if (plan.skip !== "off" && plan.skip !== "not an End run" && !state.done) trail(bot, `iron1: the reserve not topped up at ${entry} now: ${plan.skip}`);
    return null;
  }
  state.starts++;
  if (plan.last) state.done = true;
  const t0 = Date.now();
  trail(bot, `iron1: before the lava search (${entry}): ${plan.carried} of the reserve's ${plan.reserve} iron carried, the rest mined first: mc.stripMine({ want: { iron: ${plan.want} } }) for up to ${plan.seconds} s (start ${state.starts})`);
  let stopped: string;
  try {
    const r = await mine({ want: { iron: plan.want }, maxSeconds: plan.seconds });
    stopped = r.stoppedBecause;
  } catch (error) {
    if (ctx.signal.aborted || (error instanceof ActionError && error.code === "aborted")) {
      trail(bot, `iron1: the top-up cut after ${Math.round((Date.now() - t0) / 1000)} s: ${error instanceof Error ? error.message.slice(0, 120) : String(error)}${state.done ? "" : "; the next lava call goes on with it"}`);
      throw error;
    }
    stopped = `the strip mine failed: ${error instanceof Error ? error.message.slice(0, 160) : String(error)}`;
  }
  state.done = true;
  const after = ironCarried(countInventory(bot.inventory.slots));
  const seconds = Math.round((Date.now() - t0) / 1000);
  const words = `before the lava search (${entry}), once in the run: ${plan.carried} iron carried (ingots and raw), under the reserve's ${plan.reserve} for ${ironReserveFor()}; the rest mined first, mc.stripMine({ want: { iron: ${plan.want} } }) at its level, in ${seconds} s: ${after} carried now (${stopped.slice(0, 140)}). The lava search goes on; the iron is not asked for again in this run.`;
  try {
    ctx.report?.({ type: "reflex", name: "iron_reserve", detail: words });
  } catch {
    // the report's trouble is not the call's
  }
  trail(bot, `iron1: ${words}`);
  return { entry, before: plan.carried, after, seconds, stopped, words };
}

import type { Body, ProgramResult } from "../body/body";
import type { BodyEvent } from "../body/events";
import type { Observation } from "../body/observe";
import { observeAs, perceivedSnapshot, perceptionOf } from "../body/perception";
import { renderViewAsync } from "../body/view";
import type { Looker } from "./look";
import { setSearchNavigator, type SearchNavigator } from "../body/searchChoice";
import { setRoomAdvisor, type RoomAdvisor } from "../body/roomChoice";
import { setStepMarks, setTaskStep, type StepMarks } from "../body/oreSearch";
import type { HelperSource } from "../body/program";
import { setGiveRecipients } from "../body/give";
import { setEndRun } from "../body/bowLock";
import { setBuildingTask, setTeammates } from "../body/legLogs";
import { setTaskModes } from "../body/taskMode";
import { playerFoes, regardPlayer, watchPlayerHits } from "../body/playerFoe";
import { keepNetherBook, type NetherRecord } from "../body/netherFirstFood";
import { keepTrailStore } from "../body/trailWalk";
import type { TrailStore } from "../body/trail";
import { homeAtFinish, homeUnderWay, setEndStay, type FinishHome } from "../body/endExit";
import type { WorldState } from "../core/worldState";
import { wanderAbout } from "../body/wander";
import { shelterAt } from "../body/digOut";
import { routineDoing } from "../body/bodyNow";
import { holdIdle, idleHeld } from "../body/holds";
import { canSleepTonight } from "../body/nightBed";
import { placedBlocks, siteTidy, tidyBuildSite } from "../body/placed";
import { takeHelpersDown } from "../body/tidy";
import { stashAll, takeBack, type StashResult, type TakeBackResult } from "../body/stash";
import type { ActionContext } from "../body/context";
import type { Vec3Like } from "../core/worldState";
import { noteView } from "../body/craftWindow";

/** What the agent loop needs from the body. Narrow, so the loop can be tested without a server. */
export interface BrainBody {
  /** 10k: `standstill` asks for the standstill watch (src/body/standstill.ts): the program cut once the bot stood with no wait declared. */
  runProgram(code: string, options: { timeoutMs: number; helpers?: HelperSource[]; standstill?: boolean }): Promise<ProgramResult>;
  observe(): Observation;
  /** The state plan conditions are evaluated against. */
  snapshot(): WorldState;
  eventCursor(): number;
  eventsSince(cursor: number): BodyEvent[];
  /** Stops the running program, if any. */
  interrupt(reason: string): boolean;
  /**
   * Calls `listener` whenever the inventory changes; returns a function that stops it. Lets
   * conditions be checked at the moment an item arrives, not only when a timer comes round:
   * a craft can use up what was just collected within a fraction of a second.
   */
  watchInventory?(listener: () => void): () => void;
  /** The bot's name, to tell its own death messages among the server's lines. */
  username?(): string;
  /** Says a line: whispered to `to`, or in public chat with `to` null. Not a program: it can be said while one runs. */
  speak?(to: string | null, text: string): Promise<void>;
  /** The players `mc.give` may hand items to (the owners), or anyone with null. */
  allowGiveTo?(names: readonly string[] | null): void;
  /** Whether a player is on the server now. */
  isOnline?(name: string): boolean;
  /** The players on the server now, the bot included (12c: BRAIN_LISTEN=auto looks who else is there). */
  onlinePlayers?(): string[];
  /**
   * pvp1 (src/body/playerFoe.ts): turns the body's watch of real players' hits on: each is told as a "struck" event, one
   * blow is struck back, and a player whose hits come thick is a foe to the reflexes for some minutes. `isAgent`: the
   * names that are agents, never players. Not called (an eval run), a player is nothing to the body, as before.
   */
  watchPlayers?(isAgent: (name: string) => boolean): void;
  /** pvp1: the model's word on one player: a foe from now for `minutes` (null: five), or no foe any more. What was done, in words. */
  regardPlayer?(player: string, as: "foe" | "friend", minutes: number | null): string;
  /** pvp1: the players the body treats as foes now. */
  playerFoes?(): Array<{ player: string; msLeft: number }>;
  /** The look tool's renderer, when the perception profile allows images (5g); null otherwise. */
  looker?(): Looker | null;
  /** 5v: the fortress search's navigator (the model choosing its way at its decision points); null takes it back. */
  setSearchNavigator?(navigator: SearchNavigator | null): void;
  /**
   * 9a: whether the fortress search's decisions may go to the model with images of the bot's view (the views and the
   * sketch the search renders itself): in the vanilla profile, also without the look tool's images=on; off with
   * MC_SEARCH_NAVIGATOR=off.
   */
  searchViews?(): boolean;
  /** 8j: the advisor the body asks what a full inventory can throw out (the model, in a short call of its own); null takes it back. */
  setRoomAdvisor?(advisor: RoomAdvisor | null): void;
  /** 9w: how the body reads the plan's current step (src/body/oreSearch.ts: an ore search by hand); null takes it back. */
  setTaskStep?(read: (() => string | null) | null): void;
  /** rt5: how the body reads what a model said of the plan's current step (ore search, magma cubes); null takes it back. */
  setStepMarks?(read: (() => StepMarks | null) | null): void;
  /** 6h: the task is a run for the dragon: the bow is kept for the End (src/body/bowLock.ts); 11l: the chicken and enderman watchers run. */
  setEndRun?(on: boolean): void;
  /** 20f4: the task is a building task (the router's building group, else the goal's words): the body's "some wood" rule holds not (src/body/legLogs.ts). */
  setBuildingTask?(on: boolean): void;
  /** mode1: the task's modes (src/core/taskModes.ts: the router's word), none as an empty list: the body's rules a mode changes read them (src/body/taskMode.ts). */
  setTaskModes?(ids: readonly string[]): void;
  /** 20f4: the agent's teammates (other bots of its team): no foreign players to the body's "some wood" rule (src/body/legLogs.ts). */
  setTeammates?(names: readonly string[]): void;
  /** 14m: what the task names to do in the End beyond the dragon (brain/endRun.ts endStayGoal), or null: home through the exit portal after it (src/body/endExit.ts). */
  setEndStay?(why: string | null): void;
  /** 19j3: the record on disk of the bot's first way into the Nether in this world (brain/memory/netherRecord.ts; src/body/netherFirstFood.ts keepNetherBook), or null. */
  keepNetherRecord?(record: NetherRecord | null): void;
  /** 25e: the world's known ways on disk (brain/memory/trails.ts; src/body/trailWalk.ts keepTrailStore), or null. */
  keepTrails?(store: TrailStore | null): void;
  /** 14m: the way home through the End's exit portal while it is under way (src/body/endExit.ts), for a finish to wait for; null when none. */
  homeBound?(): Promise<void> | null;
  /**
   * 21f: at a finish in the End after the dragon's death (src/body/endExit.ts homeAtFinish): the way home through the exit
   * portal started and waited for; null when none is due (out of the End, no death known, a further task there, the knob off).
   */
  homeAtFinish?(): Promise<FinishHome | null>;
  /** 6g: walks about a little while `signal` holds, with really no task (src/body/wander.ts; cosmetic). */
  wander?(signal: AbortSignal, trace: (type: string, data: Record<string, unknown>) => void): Promise<void>;
  /** Why the idle routines must leave the body alone now (a build in the background, src/body/holds.ts), or null. */
  idleHeld?(): string | null;
  /** 6p: the body may sleep tonight where it is (a bed or its makings carried, its own bed near; src/body/nightBed.ts). */
  canSleepTonight?(): boolean;
  /**
   * hole1: the hole the idle routine dug for the night and sits in (its floor cell), null once it is out of it or the routine
   * ends: the body's climb out from below ground with no pickaxe leaves its own shelter alone (src/body/digOut.ts shelterAt).
   */
  shelter?(hole: { x: number; y: number; z: number } | null): void;
  /**
   * sync1: names a routine of the waiting while its program runs ("digging itself in for the night"), for the model's line of
   * what the body does now (src/body/bodyNow.ts routineDoing); returns the function that ends it.
   */
  routineDoing?(words: string): () => void;
  /**
   * 12d: a sub-agent about to leave puts everything it carries into a chest placed beside itself (src/body/stash.ts),
   * by code; within `timeoutMs`, or until `signal` aborts. Any program running is stopped first.
   */
  stashAll?(options: { timeoutMs: number; signal?: AbortSignal }): Promise<StashResult>;
  /**
   * w16: whether the task at hand builds (or is a part of one that does): on a building site the
   * body takes its helper blocks down again between programs (src/body/placed.ts tidyBuildSite).
   */
  siteTidy?(on: boolean): void;
  /**
   * ct35: the helper blocks the bot set to stand on or walk over, taken down now (src/body/tidy.ts
   * takeHelpersDown): for a sub-agent about to leave the game, whose blocks nobody takes after it.
   * Within `timeoutMs`, or until `signal` aborts. What it did, "" for nothing.
   */
  tidyHelpers?(options: { timeoutMs: number; signal?: AbortSignal }): Promise<string>;
  /** 12d: a sub-agent that joined again takes its kit back from its own chests (armour, tools, food, wood). */
  takeBack?(chests: Vec3Like[], options: { timeoutMs: number; signal?: AbortSignal }): Promise<TakeBackResult>;
}

/** hole2: the reason the body's chores wait while its helper blocks are taken down by code (holds.ts). */
const TIDY_HOLD = "taking its helper blocks down";

/** 12d: work by code on the body outside a program, cut at `timeoutMs` (or by `signal`); a program running is stopped first. */
async function bodyWork<T>(body: Body, options: { timeoutMs: number; signal?: AbortSignal }, work: (ctx: ActionContext) => Promise<T>): Promise<T> {
  body.interrupt("the sub-agent is leaving or joining: its gear by code");
  const controller = new AbortController();
  const cut = (why: string): void => {
    if (!controller.signal.aborted) controller.abort(why);
  };
  const timer = setTimeout(() => cut(`no more than ${Math.round(options.timeoutMs / 1000)} s`), options.timeoutMs);
  const onAbort = (): void => cut(String(options.signal?.reason ?? "stopped"));
  options.signal?.addEventListener("abort", onAbort);
  if (options.signal?.aborted) onAbort();
  let late: NodeJS.Timeout | undefined;
  try {
    const working = work(body.context(controller.signal));
    working.catch(() => undefined);
    // An action that does not look at the signal is not waited for long after it.
    return await Promise.race([
      working,
      new Promise<never>((_, reject) => {
        late = setTimeout(() => reject(new Error(`not done within ${Math.round(options.timeoutMs / 1000) + 5} s`)), options.timeoutMs + 5000);
      })
    ]);
  } finally {
    clearTimeout(timer);
    if (late) clearTimeout(late);
    options.signal?.removeEventListener("abort", onAbort);
  }
}

/**
 * 9a: the search's own images for the model, by the profile: vanilla (what a player sees; the z1 runs' profile had no
 * images=on, so their searches decided 0 of 272 times by the model), unless MC_SEARCH_NAVIGATOR=off. Pure.
 */
export function searchViewsAllowed(p: { mode: string }, env: NodeJS.ProcessEnv = process.env): boolean {
  return p.mode === "vanilla" && (env.MC_SEARCH_NAVIGATOR ?? "").trim().toLowerCase() !== "off";
}

export function brainBody(body: Body): BrainBody {
  return {
    runProgram: (code, options) => body.runProgram(code, options),
    // 14s3 (craftWindow.ts): the state the model is given.
    observe: () => {
      noteView(body.bot);
      return observeAs(body.bot);
    },
    // The plan checks see what the bot perceives (5p; perceivedSnapshot).
    snapshot: () => perceivedSnapshot(body.bot),
    eventCursor: () => body.events.cursor(),
    eventsSince: (cursor) => body.events.since(cursor),
    interrupt: (reason) => body.interrupt(reason),
    watchInventory: (listener) => {
      body.bot.inventory.on("updateSlot", listener);
      return () => {
        body.bot.inventory.removeListener("updateSlot", listener);
      };
    },
    username: () => body.bot.username,
    speak: async (to, text) => {
      const api = body.api();
      if (to) await api.whisper(to, text);
      else await api.chat(text);
    },
    allowGiveTo: (names) => setGiveRecipients(body.bot, names),
    isOnline: (name) => Object.keys(body.bot.players).some((p) => p.toLowerCase() === name.toLowerCase()),
    onlinePlayers: () => Object.keys(body.bot.players),
    watchPlayers: (isAgent) =>
      watchPlayerHits(body.bot, {
        isAgent,
        onHit: (hit) => body.events.add({ type: "struck", by: hit.by, hits: hit.hits, foe: hit.foe, became: hit.became, minutes: Math.max(1, Math.round(hit.msLeft / 60_000)), health: Math.round(body.bot.health * 10) / 10 }),
        onEnd: (player, why) => body.addEvent("foe_over", `the player ${player} is no foe any more (${why}): your body leaves it alone again`)
      }),
    regardPlayer: (player, as, minutes) => regardPlayer(body.bot, player, as, minutes),
    playerFoes: () => playerFoes(body.bot),
    setSearchNavigator: (navigator) => setSearchNavigator(body.bot, navigator),
    searchViews: () => searchViewsAllowed(perceptionOf(body.bot)),
    setRoomAdvisor: (advisor) => setRoomAdvisor(body.bot, advisor),
    setTaskStep: (read) => setTaskStep(body.bot, read),
    setStepMarks: (read) => setStepMarks(body.bot, read),
    setEndRun: (on) => setEndRun(body.bot, on),
    setBuildingTask: (on) => setBuildingTask(body.bot, on),
    setTaskModes: (ids) => setTaskModes(body.bot, ids),
    setTeammates: (names) => setTeammates(body.bot, names),
    setEndStay: (why) => setEndStay(body.bot, why),
    keepNetherRecord: (record) => keepNetherBook(body.bot, record),
    keepTrails: (store) => keepTrailStore(body.bot, store),
    homeBound: () => homeUnderWay(body.bot),
    // 21f: the way home is the reflexes' end_exit, asked for; with no reflexes running none would start.
    homeAtFinish: () => (body.reflexes.running ? homeAtFinish(body.bot) : Promise.resolve(null)),
    wander: (signal, trace) => wanderAbout(body.bot, signal, trace),
    idleHeld: () => idleHeld(body.bot),
    canSleepTonight: () => canSleepTonight(body.bot),
    shelter: (hole) => shelterAt(body.bot, hole),
    routineDoing: (words) => routineDoing(body.bot, words),
    stashAll: (options) => bodyWork(body, options, (ctx) => stashAll(ctx)),
    siteTidy: (on) => tidyBuildSite(body.bot, on),
    // hole2: while the body's code takes them down, the chores between programs wait as under a build in the background
    // (holds.ts): the reflexes' own clean_up would begin beside it, for the same blocks.
    tidyHelpers: (options) =>
      siteTidy(body.bot) && placedBlocks(body.bot).some((e) => e.helper === true)
        ? bodyWork(body, options, async (ctx) => {
            holdIdle(body.bot, TIDY_HOLD, true);
            try {
              return await takeHelpersDown(ctx);
            } finally {
              holdIdle(body.bot, TIDY_HOLD, false);
            }
          })
        : Promise.resolve(""),
    takeBack: (chests, options) => bodyWork(body, options, (ctx) => takeBack(ctx, chests)),
    looker: () => {
      const p = perceptionOf(body.bot);
      if (p.mode !== "vanilla" || p.images !== true) return null;
      return {
        // 5v: in slices, the event loop let run between (a round of four held it up to 3 s in an r1 run).
        view: async (yaw, pitch) => {
          const v = await renderViewAsync(body.bot, { ...(yaw !== null ? { yaw } : {}), pitch, width: 512, height: 288 });
          return { png: v.png, ms: v.ms };
        }
      };
    }
  };
}

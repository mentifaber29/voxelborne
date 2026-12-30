import { monitorEventLoopDelay } from "node:perf_hooks";
import mineflayer, { type Bot, type BotOptions } from "mineflayer";
import { advancementsIn, evaluate, type Condition } from "../core/conditions";
import { snapshotFromBot, type GameFacts } from "../core/worldState";
import type { RconClient } from "../server/rcon";
import { NO_USAGE, finishOfLastTask, outcomeOfFinish, type AgentAdapter, type AgentFinish, type AgentSession } from "./agents/agent";
import { describeServer, type EvalConfig } from "./config";
import { resolveGoal, resolvePlayer, resolveRestart, resolveSuccess, resolveTasks, resolveTimed, type Scenario, type ScenarioContext } from "./scenario";
import { goalItems, wantItems } from "../body/loot";
import { startPlayer, type PlayerRun } from "./agents/player";
import { mateName, prepareMate } from "./agents/team";
import { joinSubAgent } from "./agents/spawn";
import { gameFactsNeeded, needsGameFacts, readGameFacts } from "./gameFacts";
import { watchEndExit } from "./endExit";
import { joinAsPlayer, setupMarks, prepareBot, rekitOnRespawn } from "./setup";
import { spawnRulesOf, spawnVerdict, surveySpawn, waitForSurveyGround, type WorldTry } from "./spawnBiomes";
import { watchSearches } from "./searchLog";
import type { Outcome, RunResult } from "./summary";
import { TraceWriter, traceKnobs } from "./trace";
import { EvalRunControl } from "../control/evalRun";
import { EvalLedger } from "../control/evalUsage";
import { buildAssistAllowed, vanillaMode } from "../core/vanilla";
import { enforcePlayerReach } from "../body/vanilla";
import { difficultyOf, watchDifficulty } from "../body/difficulty";
import { keepChatSeen } from "../body/chatSeen";
import { watchNetherWorld } from "../body/netherFirstFood";
import { watchWorldSeen, worldSeenOf } from "../core/worldSeen";
import { testWorldRefusal } from "./testWorld";
import { describePerception, resolvePerception, setPerception, type Perception } from "../body/perception";
import { recordFalls } from "../body/fallLog";
import { watchAllowedDeath } from "../body/voidDeath";
import { allowedAtDeath, deathRecordOf, diedOut } from "./allowedDeath";
import { clockNow, recordOverlay } from "../overlay/recorder";
import { checkRun, recordRunStats } from "../stats/runHook";
import { ArenaRun } from "./arena/run";
import { WaterArenaRun } from "./arena/water";
import type { ResumeState } from "./resume";
import { GOAL_ENV, cappedBudget, deadlineOf, dueStages, goalInOtherWords, markMetStages, runHistory, runSecondsOf, stageCutError, stageList } from "./stages";

/**
 * The eval's perception unless the scenario, MC_PERCEPTION or --perception says otherwise (5g). Open
 * for now, so the other rounds' measurements and every earlier number stay comparable; vanilla, the
 * benchmark's profile, becomes the default in a later, deliberate step, when the ladder is measured
 * again under it. A benchmark-like scenario sets `perception: "vanilla"` itself (z1).
 */
export const EVAL_DEFAULT_PERCEPTION = "open";
import { digestTicks, parseTickQuery, type TickSample } from "./ticks";

const POLL_MS = 250;
/** How often facts only the server knows (end crystals, advancements) are read over RCON. */
const GAME_FACTS_MS = 2000;
const STATE_SAMPLE_MS = 5000;
/** After the agent says "done", the world gets this long to catch up (e.g. an item still flying into the inventory). */
const FINISH_GRACE_MS = 1500;
/** At most this long after a finish for the server's facts to be read once more. */
const FINISH_FACTS_WAIT_MS = 15000;

/**
 * Whether a run whose agent has finished can be ended: after the grace, and, when success is read
 * from the server, once a read of its facts started after the finish (a deposit just before the
 * finish is in no earlier read: the facts come every 2 s, the grace is 1.5 s), or at the latest
 * after FINISH_FACTS_WAIT_MS.
 */
export function finishSettled(p: { now: number; finishSeenAt: number; needsFacts: boolean; factsReadStartedAt: number | null }): boolean {
  const waited = p.now - p.finishSeenAt;
  if (waited < FINISH_GRACE_MS) return false;
  if (!p.needsFacts) return true;
  return (p.factsReadStartedAt !== null && p.factsReadStartedAt >= p.finishSeenAt) || waited >= FINISH_FACTS_WAIT_MS;
}

export interface RunOptions {
  scenario: Scenario;
  agent: AgentAdapter;
  config: EvalConfig;
  rcon: RconClient;
  run: number;
  tracePath: string;
  origin?: { x: number; z: number };
  /** 11u: go on with the run of this trace (--resume): the world and the bot as they are, its memory, its clock. */
  resume?: ResumeState;
  /**
   * fw1: the run's server was made for it with a new world of this seed (Scenario.freshWorld): the bot joins as a
   * player does and no start command is sent (setup.ts joinAsPlayer).
   * biome2 (spawnBiomes.ts): `check` judges the biomes round the spawn before the agent starts: this is try `try` of
   * `of`, after the worlds `earlier` thrown away (written into this trace first).
   */
  freshWorld?: { seed: string; check?: { try: number; of: number; earlier: WorldTry[] } };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function connectBot(config: EvalConfig): Promise<Bot> {
  return new Promise((resolve, reject) => {
    const options: BotOptions = {
      host: config.mcHost,
      port: config.mcPort,
      username: config.botUsername,
      auth: "offline"
    };
    if (config.mcVersion !== "auto") {
      options.version = config.mcVersion;
    }

    const bot = mineflayer.createBot(options);
    // 19j4: the world's advancements watched from the join on (their list comes before "spawn"): the record of the first way
    // into the Nether counts only in the world that says so (src/body/netherFirstFood.ts).
    watchNetherWorld(bot);
    // 21h: the world's identity as the client is sent it (the hashed seed of the login, the age), from the join on: the agent's
    // memory is the world's (src/brain/memory/worlds.ts), and a short scenario on a named server checks its world by it.
    watchWorldSeen(bot);
    // 22e (src/body/difficulty.ts): the server's difficulty from the join on (mineflayer's own reading is undefined on 1.21.11).
    watchDifficulty(bot);
    // lan1 (src/body/chatSeen.ts): the signed chat lines the bot has seen, told to the server as the game's client tells them.
    // Where a player with an account plays (a singleplayer world opened to LAN) the library's own count ends the connection.
    keepChatSeen(bot);
    const timer = setTimeout(() => {
      bot.end();
      reject(new Error(`bot did not spawn on ${config.mcHost}:${config.mcPort} within 30 s`));
    }, 30000);
    const fail = (error: Error): void => {
      clearTimeout(timer);
      reject(error);
    };
    bot.once("spawn", () => {
      clearTimeout(timer);
      // What the harness has the bot do itself (placing the End's fifth crystal) follows a player's rules too.
      enforcePlayerReach(bot);
      resolve(bot);
    });
    bot.once("kicked", (reason) => fail(new Error(`kicked while joining: ${JSON.stringify(reason)}`)));
    bot.once("error", (error) => fail(new Error(`cannot join ${config.mcHost}:${config.mcPort}: ${error.message}`)));
    bot.once("end", (reason) => fail(new Error(`connection ended before spawn: ${reason}`)));
  });
}

export async function disconnect(bot: Bot | null): Promise<void> {
  if (!bot) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 3000);
    bot.once("end", () => {
      clearTimeout(timer);
      resolve();
    });
    try {
      bot.quit();
    } catch {
      clearTimeout(timer);
      resolve();
    }
  });
}

/** One attempt of one agent at one scenario, on a freshly connected bot at a fresh spot. */
export async function runOnce(options: RunOptions): Promise<RunResult> {
  const { scenario, agent, config, rcon } = options;
  // 6v: its model calls in the owner's ledger as an eval run's, in the statistics only (never limited).
  const ledger = new EvalLedger({ scenario: scenario.id, agent: agent.name, run: options.run, server: config.server !== null ? `server ${config.server}` : `${config.mcHost}:${config.mcPort}` });
  // The run in the dashboard (w7b): a control service of its own while it lasts, its trace tapped.
  const control = await EvalRunControl.start({ scenario: scenario.id, agent: agent.name, run: options.run, config, tracePath: options.tracePath }, process.env, ledger);
  // 28c (docs/phases/28c.md): the trace queued off the event loop (trace.ts traceKnobs): a stalled share of the box's
  // runs/ held z28b's loop 21.5 s in a synchronous append, and the server kicked the bot.
  const traced = { queued: traceKnobs.queued };
  const trace = control ? control.writer(options.tracePath, traced) : new TraceWriter(options.tracePath, traced);
  ledger.onProblem((error) => trace.write("usage_ledger_error", { error }));
  const result: RunResult = {
    scenario: scenario.id,
    agent: agent.name,
    run: options.run,
    outcome: "harness_error",
    seconds: 0,
    deaths: 0,
    usage: NO_USAGE,
    detail: "",
    origin: null,
    tracePath: options.tracePath,
    server: config.server,
    serverAddress: `${config.mcHost}:${config.mcPort}`
  };
  const joinedAt = Date.now();
  const tickSamples: TickSample[] = [];
  let ticksUnread = 0;
  let tickReading = false;
  /** The server's tick times, read at the pace of the state samples; a read that fails is counted, not fatal. */
  const sampleTicks = (): void => {
    if (tickReading) return;
    tickReading = true;
    rcon.send("tick query").then(
      (out) => {
        tickReading = false;
        const sample = parseTickQuery(out);
        if (!sample) {
          ticksUnread += 1;
          trace.write("tick_error", { out });
          return;
        }
        tickSamples.push(sample);
        trace.write("tick", { ...sample });
      },
      (error) => {
        tickReading = false;
        ticksUnread += 1;
        trace.write("tick_error", { error: String(error) });
      }
    );
  };

  let bot: Bot | null = null;
  /** A team scenario's other bots, beside the first. */
  const mates: Bot[] = [];
  let session: AgentSession | null = null;
  let player: PlayerRun | null = null;
  /** The fortress arena's pressure, drill and meter while the run goes (5u). */
  let arena: ArenaRun | WaterArenaRun | null = null;
  const timers: NodeJS.Timeout[] = [];
  let factsTimer: NodeJS.Timeout | null = null;
  let stopOverlay: (() => void) | null = null;
  /** 14m: the watch on the ways home through the End's exit portal (endExit.ts), from the agent's start. */
  let stopExitWatch: (() => void) | null = null;
  const finishRun = async (outcome: Outcome, error?: string): Promise<RunResult> => {
    for (const timer of timers) clearTimeout(timer);
    if (factsTimer) clearInterval(factsTimer);
    stopExitWatch?.();
    result.outcome = outcome;
    if (error) result.error = error;
    if (tickSamples.length > 0 || ticksUnread > 0) result.ticks = digestTicks(tickSamples, ticksUnread);
    if (session) {
      try {
        await session.stop();
      } catch (stopError) {
        trace.write("agent_stop_error", { error: String(stopError) });
      }
      result.usage = session.usage();
    }
    if (player) await player.stop().catch(() => undefined);
    if (arena) await arena.stop().catch((arenaError) => trace.write("arena_error", { error: String(arenaError) }));
    for (const mate of mates) await disconnect(mate);
    await disconnect(bot);
    stopOverlay?.();
    ledger.close();
    trace.write("run_end", { ...result });
    // 28c: every queued record in the file before the statistics read it, and before the run is given back.
    await trace.flush();
    // stats1: the run's record in the run statistics (src/stats/, the dashboard's Runs tab); never throws.
    // fw3: but not of a check run (--check) or of a self-test agent's.
    const check = checkRun(process.env, agent);
    if (check) trace.write("run_stats", { skipped: check });
    else await recordRunStats(options.tracePath, (type, data) => trace.write(type, data));
    await trace.flush();
    await control?.stop();
    return result;
  };

  /** biome2: a world thrown away for its spawn's biomes: the bot leaves, the trace ends there, no run_end and no statistics. */
  const rejectWorld = async (judged: WorldTry): Promise<RunResult> => {
    for (const timer of timers) clearTimeout(timer);
    await disconnect(bot);
    stopOverlay?.();
    ledger.close();
    await trace.flush();
    await control?.stop();
    result.worldRejected = judged;
    result.detail = `the world of seed ${judged.seed} thrown away: ${Math.round(judged.avoided * 100)} % of the ground round the spawn of biomes avoided`;
    return result;
  };

  let disconnected: string | null = null;

  /** The first death's place and time (stopOnDeath's error). */

  let lastDeath: string | null = null;
  let ctx: ScenarioContext;
  let perceived: { perception: Perception; from: string } | null = null;
  try {
    bot = await connectBot(config);
    const connected = bot;
    // 21h: a scenario on places of the tests' seed runs only in the tests' world; a named pool server's world is random now.
    const notHere = testWorldRefusal(scenario, worldSeenOf(connected));
    if (notHere) throw new Error(notHere);
    // ov1: the HUD and what the bot is doing, as it changes, for the overlay (src/overlay/recorder.ts):
    // the hotbar, the held slot, the armour, health and food, programs, mc calls, reflexes, meals.
    stopOverlay = recordOverlay(connected, (type, data) => trace.write(type, data), { t0EpochMs: trace.startedAt });
    connected.on("error", (error) => trace.write("bot_error", { error: String(error) }));
    connected.on("end", (reason) => {
      disconnected = String(reason);
    });
    connected.on("kicked", (reason) => trace.write("kicked", { reason: JSON.stringify(reason) }));
    // 19h4 (allowedDeath.ts): whether a death is one the owner allows, read in the body as it comes (the End, the open
    // pillars, the means a moment before); it does not end a stopOnDeath run, the trace's record says it and why.
    const readDeath = watchAllowedDeath(connected);
    connected.on("death", () => {
      result.deaths += 1;
      const p = connected.entity.position;
      const allowed = allowedAtDeath(readDeath);
      trace.write("death", deathRecordOf(p, allowed));
      if (allowed) {
        result.allowedDeaths = (result.allowedDeaths ?? 0) + 1;
        return;
      }
      lastDeath ??= `died at (${Math.round(p.x)}, ${Math.round(p.y)}, ${Math.round(p.z)}) after ${Math.round((Date.now() - startedAt) / 1000)} s`;
    });
    // Every drop of 5 blocks or more, tick by tick (5i: three Nether falls the 5 s states could not explain).
    recordFalls(connected, (fall) => trace.write("fall", { ...fall }));
    // path1 (searchLog.ts): the path searches that took 2 s or more for one goal, how often begun anew and how they ended.
    watchSearches(connected, (search) => trace.write("path_search", { ...search }));
    // What the lava bridge weighed and did (5k: k6b's bridge given up, with no line in the trace).
    connected.on("lava_bridge" as never, ((what: string) => trace.write("lava_bridge", { what })) as never);
    // The ways out of lava tried, one line each with its outcome (5z).
    connected.on("lava_escape" as never, ((what: string) => trace.write("lava_escape", { what })) as never);
    // The fortress search's trail (5p): each round's look, its picks, each walk and how it ended.
    connected.on("fortress_search" as never, ((line: string) => trace.write("fortress_search", { line })) as never);
    // The walking's own corrections (5q): the plugin's stop kept on the floor, a wedged walk set on its
    // cell's middle, a plan begun from the block the bot stands on.
    // 6b: the drift held at an edge (sneak), a step held back that would miss its landing.
    // 7d: a break-off's walls, their plan and what went up (reflexes.ts bunker).
    // 7h: a pillar out of the reach of what strikes at hand, its plan, its steps and its hold (pillarUp.ts).
    // 7s: a flight's leg cut for standing still with a mob at hand (flightStall.ts).
    // 8l: a tower's block under the feet kept from the plugin's dig (vanilla.ts digsTowerFloor).
    // 9f: a pickaxe made before a dig that needs one, none carried, or why none was (pickaxeFirst.ts).
    // 10j: a 4-high drop onto a block placed in the fall, the block, its tick, the landing, the health (clutchDrop.ts).
    // 11a: a plan's raw corner after a dig over a deadly drop, aimed at the middle (nav.ts centreRawCornersOverDrops).
    // 11p: a fence at a rim against a hoglin's blocked blows, or why none (rimFence.ts).
    // 12m: the reflexes' turn toward a hostile heard and not seen (mobKnown.ts), and what it found.
    // 12o: a small magma cube that struck the bot, struck once where it stood (smallCubes.ts, reflexes.ts swatSmallCube).
    // 14m: the credits after the End's exit portal, and who asked for the respawn (endExit.ts watchWinGame).
    // 17b: a flight's leg planned again after a blow's knockback on ice (iceKnock.ts). 17b2: a walk's drift on ice (iceDrift.ts).
    // 17h: a cube fight's walk forward on its block away from the lava (cubeFight.ts forwardOnBlock).
    // 18c: a cube fight's shield up toward a medium cube whose blow carries the bot into the lava (cubeFight.ts mediumShieldFor).
    // wedge1: the wedge's steps before its plan again (wedge.ts: the shield left up lowered, the post dug first; docs/phases/wedge1.md).
    // wedge2: the shield left up by nobody lowered as a program's walk goes on (wedge.ts lowerLeftUpOnWalk; docs/phases/wedge2.md).
    // 20e6: a dig refused for a cobweb on every line from the eyes, no sword or shears carried (vanilla.ts webHeldDig).
    // xh1: a plant before a hit or a dig in the crosshair, broken or dug first (vanilla.ts, crosshair.ts; docs/phases/xh1.md).
    // 29f: the group's flight's refuge passed over on a rim with one that strikes at hand pursuing (fleeRim.ts; docs/phases/29f.md).
    // gap1: a reaction that ended with the threat at the bot handed over to the tick at once (reflexes.ts, handOver.ts).
    // cell1: the fight against the mob that attacks the bot in its own cell, at a flight that was not possible (ownCell.ts).
    // mode7: the sand trap's build and its fetch of the catalyst, step by step (sandTrap.ts trapSaid).
    // mode11: a chest's wool shield, step by step (chestShield.ts).
    for (const event of ["bury_trap", "chest_shield", "city_pass", "recentre_kept", "wedged_replan", "wedge1", "wedge2", "onto_its_block", "edge_hold", "step_held", "walls", "pillar", "flight_stall", "tower_floor_kept", "portal_frame_kept", "work_slice_held", "floor_dig_held", "pickaxe_first", "clutch_drop", "corner_centred", "rim_fence", "blaze_rim", "sound_turn", "cube_swat", "win_game", "knock_replan", "cube_stand", "ice_drift", "cube_shield", "web_dig_held", "crosshair_plant", "flee_rim", "hand_over", "own_cell", "cover_back", "flight_leg"]) {
      connected.on(event as never, ((what: unknown) => trace.write(event, { what: String(what) })) as never);
    }
    // 11j: the lava guard's stops (lavaGuard.ts: the keys that would touch lava held back) and a walk planned again for one.
    // lip1: a walk's first step out of a run of water that carries the body to lava (runLip.ts outOfRunFirst).
    for (const event of ["lava_guard", "lava_replan", "run_left"]) {
      connected.on(event as never, ((what: unknown) => trace.write(event, { what: String(what) })) as never);
    }
    // The boat descent (5t): the edges looked down, the one taken, the landing, the boat back or not.
    connected.on("boat_down" as never, ((what: string) => trace.write("boat_down", { what })) as never);
    // 18b: a boat edge made in the floor (boatHole.ts): refused and why, the hole chosen, what was dug.
    connected.on("boat_hole" as never, ((what: string) => trace.write("boat_hole", { what })) as never);
    // 11o: the boat on the water (7m, goTo's crossing): set, in, each leg, out (onto the land, its top or the water), broken, back
    // (z11b-s4's 38 min on a boat's top left no line of how it got there).
    connected.on("boat_water" as never, ((what: string) => trace.write("boat_water", { what })) as never);
    // 11t: a walk's legs (walkLegs.ts: a leg toward the goal where the walk's plan ran out of time or found no way).
    connected.on("walk_leg" as never, ((what: string) => trace.write("walk_leg", { what })) as never);
    // 25e: a walk along the known way in the Nether (trailWalk.ts), and each piece of it ended (where, why, how long).
    connected.on("trail_walk" as never, ((what: string) => trace.write("trail_walk", { what })) as never);
    connected.on("trail_piece" as never, ((data: Record<string, unknown>) => trace.write("trail_piece", data)) as never);
    // 19e2: a blaze at hand left to the walk at FOOD OUT, no defend at it (foodOutBlazes.ts).
    connected.on("food_out_blaze" as never, ((what: string) => trace.write("food_out_blaze", { what })) as never);
    // 8v3: 8v's cycle held back at a skeleton, another mob near by the cycle's stop's reading (reflexes.ts noteCycleHeld).
    connected.on("cycle_held" as never, ((what: string) => trace.write("cycle_held", { what })) as never);
    // nm1: a hit turned past a mob to spare in the crosshair, made from a jump for one in the sweep's reach, or held (neutralSwing.ts).
    connected.on("neutral_swing" as never, ((what: string) => trace.write("neutral_swing", { what })) as never);
    // strike1: a fight's swings and the hits its gate held, a line per target fought and one at a long hold (strikeLog.ts).
    connected.on("strike" as never, ((data: Record<string, unknown>) => trace.write("strike", data)) as never);
    // settle1: an enderman fight gone on with another at hand that swung while the one fought was out of reach (enderAside.ts).
    connected.on("enderman_aside" as never, ((what: string) => trace.write("enderman_aside", { what })) as never);
    // 8v4: the defend held back at a skeleton out of the sword's reach beside a blaze in sight (reflexes.ts noteDefendHeld).
    connected.on("defend_held" as never, ((what: string) => trace.write("defend_held", { what })) as never);
    // 13p: a reaction's wait for the program to let go, against a mob at the bot (letGo.ts): its length, when the movement
    // stopped and the shield went up (z12d-s8's wait had no record but its two hurts).
    connected.on("let_go_hold" as never, ((report: Record<string, unknown>) => trace.write("let_go_hold", { ...report })) as never);
    // The blaze cage (5w): its lines as they come (the build, the emergencies, the farming's tally), also of a call a death cuts.
    connected.on("blaze_cage" as never, ((what: string) => trace.write("blaze_cage", { what })) as never);
    // Each mc.mine and mc.collect with what it brought (6c: the raw iron per call, the vein's blocks).
    connected.on("mc_dig" as never, ((data: Record<string, unknown>) => trace.write("mc_dig", data)) as never);
    // 6b: the spawner search's trail (findSpawner, and the cage's own search).
    connected.on("spawner_search" as never, ((line: string) => trace.write("spawner_search", { line })) as never);
    // A reflex reaction as it takes over (5m: one that hung held the next program 7 minutes, unnamed),
    // and its end (ov1): both written by the overlay's recorder above.
    // 6f: the chicken watcher's chickens seen (during a program or between) and its hunts (chickens.ts).
    connected.on("chicken_watch" as never, ((data: Record<string, unknown>) => trace.write("chicken_watch", data)) as never);
    // 6j: the body's cooking (cook.ts) and a fusing creeper met (creeper.ts).
    connected.on("cook_watch" as never, ((data: Record<string, unknown>) => trace.write("cook_watch", data)) as never);
    // 10g: the pearls and rods a kill left at hand, picked up by the body (killLoot.ts): what it got, left, why it stopped.
    connected.on("kill_loot" as never, ((data: Record<string, unknown>) => trace.write("kill_loot", data)) as never);
    // 6n: mc.gatherFood's steps (its legs, the climb up, the batch cooked, what it left and why).
    connected.on("gather_food" as never, ((data: Record<string, unknown>) => trace.write("gather_food", data)) as never);
    // 8j: each request for room in a full inventory (makeRoom.ts): what asked, the model's answer, what went out, its cost.
    connected.on("room_made" as never, ((data: Record<string, unknown>) => trace.write("room_made", data)) as never);
    connected.on("creeper_watch" as never, ((data: Record<string, unknown>) => trace.write("creeper_watch", data)) as never);
    // 6q: mc.exploreCave's steps (the stair down, the stands, the ore taken or left, a lake, the danger left).
    connected.on("cave_explore" as never, ((line: string) => trace.write("cave_explore", { line })) as never);
    // 9k: mc.stripMine's lines (its start and level, the lava, water and caves met and what was done, turns, the ore, the lava found).
    connected.on("strip_mine" as never, ((line: string) => trace.write("strip_mine", { line })) as never);
    // 6k: the enderman watcher's endermen seen and its fights (endermen.ts).
    connected.on("enderman_watch" as never, ((data: Record<string, unknown>) => trace.write("enderman_watch", data)) as never);
    // 7t: mc.pearlHunt's lines (the forest, each fight, the stop, the way back) and each warped forest the eyes saw first (warpedForest.ts).
    connected.on("pearl_hunt" as never, ((line: string) => trace.write("pearl_hunt", { line })) as never);
    connected.on("warped_seen" as never, ((data: Record<string, unknown>) => trace.write("warped_seen", data)) as never);
    // 9c: each lava lake the eyes saw that is fit for the cast, the first time (lavaLakes.ts).
    connected.on("lava_lake_seen" as never, ((data: Record<string, unknown>) => trace.write("lava_lake_seen", data)) as never);
    // 10a: each fortress the eyes saw in the Nether, the first time on a visit (fortressSight.ts).
    connected.on("fortress_seen" as never, ((data: Record<string, unknown>) => trace.write("fortress_seen", data)) as never);
    // 14e: each bastion zone the body knows, the first time (bastion.ts).
    connected.on("bastion_zone" as never, ((data: Record<string, unknown>) => trace.write("bastion_zone", data)) as never);
    // 14l: each fortress zone the body keeps (all the rods carried), the first time (bastion.ts).
    connected.on("fortress_zone" as never, ((data: Record<string, unknown>) => trace.write("fortress_zone", data)) as never);
    // 12e: each stronghold the eyes saw in the overworld, or the bot inside one (Eye Spy) (strongholdSight.ts); the stronghold search's steps (strongholdSearch.ts).
    // 13k: the ground each Nether search (fortress, forest) saw and walked, the cells changed at each call's end (a resume reads them back).
    connected.on("nether_ground" as never, ((data: Record<string, unknown>) => trace.write("nether_ground", data)) as never);
    // 15a: the body's gold piece in the Nether (netherGold.ts): the ore mined for it, the piece put on or made, why none.
    connected.on("nether_gold" as never, ((data: Record<string, unknown>) => trace.write("nether_gold", data)) as never);
    connected.on("stronghold_seen" as never, ((data: Record<string, unknown>) => trace.write("stronghold_seen", data)) as never);
    connected.on("stronghold_search" as never, ((line: string) => trace.write("stronghold_search", { line })) as never);
    // 12j: each change of a pillar of the End in the crystal book (seen, seen empty, destroyed, its cage; crystalBook.ts).
    connected.on("crystal_book" as never, ((data: Record<string, unknown>) => trace.write("crystal_book", data)) as never);
    // 22d: each sitting of the dragon the portal fight saw (dragonFight.ts tellSitting): its length, the dragon's health lost, the
    // swings, the bot's health, what the fight did in it, what ended it (z22d's 40 sittings had to be read from places).
    connected.on("portal_sitting" as never, ((data: Record<string, unknown>) => trace.write("portal_sitting", data)) as never);
    // 10f: the look round on entering the Nether (asked, ended: how far round, what the eyes noted meanwhile) and the gaze toward a fortress recognised (netherLook.ts).
    for (const event of ["nether_look", "fortress_gaze"]) connected.on(event as never, ((data: Record<string, unknown>) => trace.write(event, data)) as never);
    // 9g: mc.findFortress stopped for a warped forest at hand (forestFirst.ts), and a pearl throw refused (use.ts).
    for (const event of ["forest_first", "pearl_kept"]) connected.on(event as never, ((what: unknown) => trace.write(event, { what: String(what) })) as never);
    // 6p: the night (nightWatch.ts): the time of day and the caution by gear as they change, and the bed's steps.
    connected.on("night_watch" as never, ((data: Record<string, unknown>) => trace.write("night_watch", data)) as never);
    // 6h: each village the watcher told (villageWatch.ts).
    connected.on("village_seen" as never, ((data: Record<string, unknown>) => trace.write("village_seen", data)) as never);
    // 6h: each mc.trade with what it came to (api.ts).
    connected.on("mc_trade" as never, ((data: Record<string, unknown>) => trace.write("mc_trade", data)) as never);
    // 10k: a program the standstill watch cut (standstill.ts): how long, where, the calls, their last line, a repeat.
    connected.on("standstill" as never, ((data: Record<string, unknown>) => trace.write("standstill", data)) as never);
    connected.on("messagestr", (message, position) => trace.write("chat", { position, message }));

    // fw1: in a world made for the run the bot is where a new player is; on any other server the start is set by command.
    const asPlayer = options.freshWorld !== undefined && options.resume === undefined;
    // biome2: with the spawn check, `fresh_world` names only the world that is played (written once it is judged), and the
    // worlds thrown away before it come first, each a `spawn_biomes` record.
    const check = asPlayer ? options.freshWorld?.check : undefined;
    for (const earlier of check?.earlier ?? []) trace.write("spawn_biomes", { ...earlier });
    if (asPlayer && !check) trace.write("fresh_world", { seed: options.freshWorld?.seed, server: describeServer(config) });
    const origin = asPlayer
      ? await joinAsPlayer(connected, (type, data) => trace.write(type, data))
      : await prepareBot(connected, rcon, scenario.setup, options.origin, (type, data) => trace.write(type, data), { resume: options.resume !== undefined });
    result.origin = origin;
    if (check && options.freshWorld) {
      // The ground round the spawn loaded first (joinAsPlayer waits for 5 by 5 chunks only).
      const waitedFrom = Date.now();
      const missing = await waitForSurveyGround(connected, origin);
      const survey = surveySpawn(connected, origin);
      const judged: WorldTry = { try: check.try, of: check.of, seed: options.freshWorld.seed, verdict: spawnVerdict(survey, check.try, check.of, spawnRulesOf(process.env)), ...survey };
      trace.write("spawn_biomes", { ...judged, waitedSeconds: Math.round((Date.now() - waitedFrom) / 100) / 10, ...(missing > 0 ? { chunksMissing: missing } : {}) });
      if (check.earlier.length > 0) result.worldsRejected = check.earlier;
      // Thrown away: no agent, no model call, no statistics; the eval makes the next world (ownServers.ts).
      if (judged.verdict === "new_world") return await rejectWorld(judged);
      trace.write("fresh_world", { seed: options.freshWorld.seed, server: describeServer(config), ...(check.try > 1 ? { try: check.try } : {}) });
    }
    // Each life with the full kit (5l): given again at every respawn.
    if (scenario.setup?.rekitOnRespawn) rekitOnRespawn(connected, rcon, scenario.setup, (type, data) => trace.write(type, data));
    if (scenario.setup?.arena) arena = new ArenaRun(connected, (command) => rcon.send(command), scenario.setup.arena, (type, data) => trace.write(type, data));
    // The water arena (6d): its drill's drowned and the meter, as the fortress arena's drill.
    else if (scenario.setup?.waterArena) arena = new WaterArenaRun(connected, (command) => rcon.send(command), scenario.setup.waterArena, (type, data) => trace.write(type, data));
    // A team: its other bots join on the same server and are set up beside the first, touching only themselves.
    if (scenario.team) {
      if (!agent.teams) throw new Error(`the agent "${agent.name}" cannot run a team; ${scenario.id} has ${scenario.team.mates.length + 1} agents`);
      for (const [i, spec] of scenario.team.mates.entries()) {
        const mate = await connectBot({ ...config, botUsername: mateName(connected.username, i + 1) });
        mates.push(mate);
        mate.on("error", (error) => trace.write("bot_error", { bot: mate.username, error: String(error) }));
        mate.on("end", (reason) => {
          disconnected = `${mate.username}: ${String(reason)}`;
        });
        mate.on("kicked", (reason) => trace.write("kicked", { bot: mate.username, reason: JSON.stringify(reason) }));
        mate.on("death", () => {
          result.deaths += 1;
          const p = mate.entity.position;
          trace.write("death", { bot: mate.username, x: Math.round(p.x), y: Math.round(p.y), z: Math.round(p.z) });
        });
        const at = await prepareMate(mate, rcon, origin, spec, i + 1, (type, data) => trace.write(type, data));
        trace.write("mate_ready", { bot: mate.username, at });
      }
    }
    // What the agent may perceive: set on its bots before it starts (5g).
    perceived = resolvePerception({ env: process.env, scenario: scenario.perception, fallback: EVAL_DEFAULT_PERCEPTION });
    for (const b of [connected, ...mates]) setPerception(b, perceived.perception);
    ctx = { botUsername: connected.username, origin, mates: mates.map((m) => m.username), ...(setupMarks.get(connected) ? { marks: setupMarks.get(connected) } : {}) };
    const spec = resolvePlayer(scenario, ctx);
    if (spec) player = await startPlayer(spec, config, rcon, [connected.username, ...mates.map((m) => m.username)], origin, (type, data) => trace.write(type, data));
  } catch (error) {
    return finishRun("harness_error", String(error instanceof Error ? error.message : error));
  }

  // rt8: a check run's goal in other words (EVAL_GOAL): the scenario's start, success and budget stay.
  let otherWords: string | null;
  try {
    otherWords = goalInOtherWords(process.env, checkRun(process.env, agent) !== null);
  } catch (error) {
    return finishRun("harness_error", String(error instanceof Error ? error.message : error));
  }
  const goal = otherWords ?? resolveGoal(scenario, ctx);
  const success = resolveSuccess(scenario, ctx);
  // The success's advancements revoked before the run (conditions.ts advancementsIn): z1e on server 1 "succeeded"
  // after 0.3 s with a kill_dragon its bot's name had from before.
  try {
    // fw1: not in a world made for the run: its bot has none, and no start command is sent there.
    if (options.freshWorld === undefined || options.resume !== undefined) for (const id of advancementsIn(success)) await rcon.send(`advancement revoke ${ctx.botUsername} only ${id}`);
  } catch (error) {
    return finishRun("harness_error", `revoking the success's advancements: ${String(error instanceof Error ? error.message : error)}`);
  }
  // The goal's own items, wanted on the ground besides the always-worth ones (5l, loot.ts).
  if (bot) wantItems(bot, goalItems(success));
  const restartWhen = resolveRestart(scenario, ctx);
  let restarted = false;
  /** The scenario's later tasks, each added once, the first time its trigger comes. */
  const later = resolveTasks(scenario, ctx).map((task) => ({ ...task, added: false }));
  /** When the last of them was given: a wait that began before it is not the agent's end. */
  let lastAddedAt = 0;
  // cloud1: EVAL_MAX_SECONDS ends the run sooner than its scenario would, in order.
  const budget = cappedBudget(scenario.budget, process.env);
  // A death while the harness was still setting up (looking at start spots) is not the agent's.
  result.deaths = 0;
  delete result.allowedDeaths;
  // 14m, the owner's word (endExit.ts): each way home from the End through its exit portal (a change of world with no
  // death before it), as a trace record; from here, so that the setup's own teleports out of the End are not one.
  if (bot) stopExitWatch = watchEndExit(bot, (data) => trace.write("end_exit", { ...data }));
  const spec = resolvePlayer(scenario, ctx);
  const owners = [...(spec?.owner ? [spec.name] : []), ...(scenario.owners ?? [])];
  // 11u: a resumed run's clock (the budget, the stages, the calls) goes on from the old run's.
  const resume = options.resume;
  const offset = resume?.seconds ?? 0;
  if (resume) result.resumedFrom = { trace: resume.trace, seconds: resume.seconds, id: resume.id };
  // 12g: the stages met in a resumed run's earlier parts pass at their time.
  const stages = stageList(scenario.stages, resume?.stagesMet);
  /** The dimensions the bot has been in during this run (the condition "visited"). */
  const visited = new Set<string>();
  // ov1: the anchor a video of the run is aligned by (docs/phases/ov1.md): the wall clock at this
  // record and at t = 0, and the world's age in ticks as the client last had it (no RCON).
  // fw3: a check run says so at its start, so that a trace cut short is none of the statistics either (src/stats/record.ts).
  const checkOnly = checkRun(process.env, agent);
  // bench1: with the server's difficulty, which no record of a trace said and a published result has to.
  const difficulty = difficultyOf(bot);
  trace.write("run_start", { scenario: scenario.id, agent: agent.name, run: options.run, ...(checkOnly ? { check: checkOnly } : {}), clock: clockNow(bot, trace.startedAt), goal, ...(otherWords ? { goalFrom: GOAL_ENV } : {}), success, budget, ...(difficulty !== null ? { difficulty } : {}), usageLedger: { file: ledger.file, from: ledger.root.from, run: ledger.run }, origin: ctx.origin, vanilla: { mode: vanillaMode(), buildAids: scenario.building === true && buildAssistAllowed({ kind: "eval", buildingScenario: true }) }, ...(perceived ? { perception: { profile: describePerception(perceived.perception), from: process.env.MC_PERCEPTION_FROM === "flag" && perceived.from === "env" ? "flag" : perceived.from } } : {}), ...(restartWhen ? { restartWhen } : {}), ...(later.length > 0 ? { tasks: later } : {}), ...(spec ? { player: spec, owners } : {}), ...(scenario.team ? { team: { agents: [ctx.botUsername, ...(ctx.mates ?? [])], goalToBoard: scenario.team.goalToBoard ?? false } } : {}), ...(scenario.stages ? { stages: scenario.stages } : {}), ...(resume ? { resumedFrom: { trace: resume.trace, seconds: resume.seconds, id: resume.id, outcome: resume.outcome, usage: resume.usage, visited: resume.visited, traced: resume.traced, stagesMet: resume.stagesMet } } : {}) });

  let finish: AgentFinish | null = null;
  let agentError: string | null = null;
  const startedAt = Date.now();
  result.setupSeconds = Math.round((startedAt - joinedAt) / 100) / 10;
  try {
    session = await agent.start({
      bot,
      goal,
      owners,
      join: (name, near) => joinSubAgent({ config, rcon, trace: (type, data) => trace.write(type, data), onDeath: () => void (result.deaths += 1) }, name, near),
      trace: (type, data) => trace.write(type, data),
      deadline: deadlineOf(startedAt, budget.maxSeconds, offset),
      budget,
      ...(control ? { control } : {}),
      ledger,
      ...(resume ? { resume } : {}),
      // mode1: the task modes the scenario measures (src/core/taskModes.ts).
      ...(scenario.modes?.length ? { modes: scenario.modes } : {}),
      // MC_VANILLA (src/core/vanilla.ts): the build aids only in a building scenario, over the harness's RCON.
      ...(scenario.building ? { buildingScenario: true } : {}),
      ...(scenario.building && buildAssistAllowed({ kind: "eval", buildingScenario: true }) ? { commands: (command: string) => rcon.send(command) } : {}),
      ...(scenario.team ? { team: { mates, goalToBoard: scenario.team.goalToBoard ?? false, by: scenario.team.by ?? "harness" } } : {})
    });
  } catch (error) {
    return finishRun("agent_error", String(error instanceof Error ? error.message : error));
  }
  // The arena's drill scene and pressure begin once the agent (and its body's reflexes) runs.
  if (arena) {
    try {
      await arena.begin();
    } catch (error) {
      return finishRun("harness_error", `the arena's beginning: ${String(error instanceof Error ? error.message : error)}`);
    }
  }
  /** Sends a timed entry's commands in order, each after the last one's reply. */
  const sendTimed = async (timed: { afterSeconds: number; commands: string[] }, extra: Record<string, unknown> = {}): Promise<void> => {
    for (const command of timed.commands) {
      try {
        const out = await rcon.send(command);
        trace.write("timed_command", { afterSeconds: timed.afterSeconds, atSeconds: (Date.now() - startedAt) / 1000, command, out, ...extra });
      } catch (error) {
        trace.write("timed_command", { afterSeconds: timed.afterSeconds, atSeconds: (Date.now() - startedAt) / 1000, command, error: String(error), ...extra });
      }
    }
  };
  /** Timed commands waiting for their condition (each sent once, from the loop below). */
  const onCondition: Array<{ afterSeconds: number; commands: string[]; when: Condition; latestSeconds?: number; sent: boolean }> = [];
  for (const timed of resolveTimed(scenario, ctx)) {
    if (timed.when) {
      onCondition.push({ afterSeconds: timed.afterSeconds, commands: timed.commands, when: timed.when, ...(timed.latestSeconds !== undefined ? { latestSeconds: timed.latestSeconds } : {}), sent: false });
      continue;
    }
    timers.push(setTimeout(() => void sendTimed(timed), timed.afterSeconds * 1000));
  }
  session.finished.then(
    (value) => {
      finish = value;
      trace.write("agent_finished", { ...value });
    },
    (error) => {
      agentError = String(error);
    }
  );

  // Success read from the game itself (a dead dragon, no crystals left), not from the bot's view.
  const needs = gameFactsNeeded(success);
  let facts: GameFacts | undefined;
  /** When the read that gave `facts` started. */
  let factsReadStartedAt: number | null = null;
  let refresh = (): void => undefined;
  if (needsGameFacts(needs)) {
    let reading = false;
    refresh = (): void => {
      if (reading) return;
      reading = true;
      const startedReadAt = Date.now();
      readGameFacts((command) => rcon.send(command), ctx.botUsername, needs).then(
        (read) => {
          facts = read;
          factsReadStartedAt = startedReadAt;
          reading = false;
        },
        (error) => {
          trace.write("game_facts_error", { error: String(error) });
          reading = false;
        }
      );
    };
    refresh();
    factsTimer = setInterval(refresh, GAME_FACTS_MS);
  }

  // How the bot's own process kept up between two state samples: the longest and 99th-percentile
  // delay of its event loop, and its physics ticks a second (20 at full speed). Runs side by side
  // share the machine; a stall here holds the bot's physics and moves, whatever the server's tick.
  const loopDelay = monitorEventLoopDelay({ resolution: 10 });
  loopDelay.enable();
  let physicsTicks = 0;
  (bot as Bot).on("physicsTick", () => {
    physicsTicks += 1;
  });
  let processSampledAt = Date.now();
  const processSample = (now: number): { loopMaxMs: number; loopP99Ms: number; physicsPerSecond: number } => {
    const sample = {
      loopMaxMs: Math.round(loopDelay.max / 1e6),
      loopP99Ms: Math.round(loopDelay.percentile(99) / 1e6),
      physicsPerSecond: Math.round((physicsTicks / Math.max(0.001, (now - processSampledAt) / 1000)) * 10) / 10
    };
    loopDelay.reset();
    physicsTicks = 0;
    processSampledAt = now;
    return sample;
  };

  let outcome: Outcome;
  let finishSeenAt: number | null = null;
  let lastSampleAt = 0;
  let playerStep = 0;
  for (;;) {
    const now = Date.now();
    result.seconds = (now - startedAt) / 1000;

    if (disconnected !== null) {
      outcome = "disconnected";
      result.error = disconnected;
      break;
    }
    // The owner's whole runs end at the first death (stopOnDeath): looked at, hardened, started anew. 19h4: not at a death
    // the owner allows (in the End with none of the means against the crystals): the run goes on from the respawn.
    if (diedOut(scenario.stopOnDeath, result)) {
      outcome = "died";
      result.error = lastDeath ?? "the bot died";
      break;
    }

    const playerFacts = player?.facts();
    const seen = snapshotFromBot(bot);
    if (seen.dimension && seen.dimension !== "unknown") visited.add(seen.dimension);
    const state = { ...seen, game: { ...(facts ?? {}), ...(playerFacts ? { player: playerFacts } : {}), run: runHistory(visited, trace.counts, resume) } };
    /** The run's clock: a resumed run's earlier part counted. */
    const runSeconds = runSecondsOf(result.seconds, offset);
    // The scripted player says its next line when it is due; a line said counts as a task given.
    if (player) {
      player.tick(state, result.seconds);
      const nowStep = player.facts().step;
      if (nowStep !== playerStep) {
        playerStep = nowStep;
        lastAddedAt = Date.now();
      }
    }
    const check = evaluate(success, state);
    result.detail = check.detail;
    // Not while the bot lies dead (5t: a ghast's fall to the valley floor counted as reaching it, the bot dead there).
    if (check.ok && !scenario.survive && !(bot.health <= 0)) {
      outcome = "success";
      break;
    }
    // 12g: a stage whose condition holds now is met, marked once and traced; at its time a met stage passes.
    for (const met of markMetStages(stages, runSeconds, state)) trace.write("stage_met", { ...met });
    // 11u: a stage due checked once; one that does not hold ends the run (Scenario.stages).
    let cut: ReturnType<typeof dueStages>[number] | null = null;
    for (const due of dueStages(stages, runSeconds, state)) {
      trace.write("stage", { atSeconds: due.stage.atSeconds, runSeconds: Math.round(runSeconds * 10) / 10, ok: due.ok, detail: due.detail, ...(due.met ? { metAt: due.met.runSeconds } : {}), ...(due.ok ? {} : { why: due.stage.why }) });
      if (!due.ok) cut = due;
    }
    if (cut) {
      outcome = "stage_cut";
      result.error = stageCutError(cut.stage);
      result.stage = { atSeconds: cut.stage.atSeconds, why: cut.stage.why, detail: cut.detail };
      break;
    }
    if (agentError !== null) {
      outcome = "agent_error";
      result.error = agentError;
      break;
    }
    // Half way: stop the agent as Ctrl-C would and start a new one on the same memory.
    if (restartWhen && !restarted && ((): AgentFinish | null => finish)() === null && evaluate(restartWhen, state).ok) {
      restarted = true;
      const usageBefore = session.usage();
      result.restart = { atSeconds: Math.round(result.seconds * 10) / 10, usageBefore, deathsBefore: result.deaths, supported: session.restart !== undefined };
      trace.write("agent_restart", { ...result.restart, check: evaluate(restartWhen, state).detail });
      if (session.restart) {
        try {
          await session.restart();
          trace.write("agent_restarted", { seconds: (Date.now() - startedAt) / 1000 });
        } catch (error) {
          agentError = `restart failed: ${error instanceof Error ? error.message : String(error)}`;
        }
      }
      continue;
    }
    // Commands the scenario sends once their condition holds (a kill at the iron, wherever that is).
    for (const timed of onCondition) {
      if (timed.sent || result.seconds < timed.afterSeconds) continue;
      const due = evaluate(timed.when, state);
      const late = timed.latestSeconds !== undefined && result.seconds >= timed.latestSeconds;
      if (!due.ok && !late) continue;
      timed.sent = true;
      void sendTimed(timed, { when: due.ok ? due.detail : `not met by ${timed.latestSeconds} s (${due.detail})` });
    }
    // The scenario's later tasks, given as a player would give them.
    for (const task of later) {
      if (task.added) continue;
      const due = (task.afterSeconds !== undefined && result.seconds >= task.afterSeconds) || (task.when !== undefined && evaluate(task.when, state).ok);
      if (!due) continue;
      task.added = true;
      lastAddedAt = Date.now();
      const usageNow = session.usage();
      if (session.addTask) session.addTask({ goal: task.goal, urgent: task.urgent, ...(task.agent !== undefined ? { agent: task.agent } : {}), ...(task.board ? { board: true } : {}) });
      result.tasksAdded = [...(result.tasksAdded ?? []), { atSeconds: Math.round(result.seconds * 10) / 10, goal: task.goal, urgent: task.urgent, llmCallsBefore: usageNow.llmCalls, taken: session.addTask !== undefined }];
      trace.write("task_added", { atSeconds: result.seconds, goal: task.goal, urgent: task.urgent, llmCallsBefore: usageNow.llmCalls, taken: session.addTask !== undefined, ...(task.agent !== undefined ? { agent: task.agent } : {}), ...(task.board ? { board: true } : {}) });
    }
    // An agent that stays between tasks never says it is done: it waits. With nothing more to add,
    // a wait after its last task is its end.
    const stays = session.status?.();
    if (stays && later.every((t) => t.added) && (player?.done() ?? true) && stays.ended.length > 0 && stays.idleSince !== null && stays.idleSince > lastAddedAt && finish === null) {
      const last = stays.ended[stays.ended.length - 1];
      if (now - stays.idleSince >= FINISH_GRACE_MS) finish = finishOfLastTask(last);
    }
    // Read through a function so TypeScript does not narrow `finish` to null (it is set from a callback).
    const finished = ((): AgentFinish | null => finish)();
    if (finished !== null && (session.status === undefined || (later.every((t) => t.added) && (player?.done() ?? true)))) {
      if (finishSeenAt === null) {
        finishSeenAt = now;
        // The server's view of the end, without waiting for the timer.
        timers.push(setTimeout(refresh, FINISH_GRACE_MS / 2));
      }
      if (finishSettled({ now, finishSeenAt, needsFacts: needsGameFacts(needs), factsReadStartedAt })) {
        // An end by an error (the model out of reach) is no give-up (4m).
        outcome = outcomeOfFinish(finished);
        if (finished.error ?? finished.note) result.error = finished.error ?? finished.note;
        break;
      }
    }

    const usage = session.usage();
    // A resumed run's calls and tokens go on from the old run's.
    const calls = usage.llmCalls + (resume?.usage.llmCalls ?? 0);
    const tokens = usage.inputTokens + usage.outputTokens + (resume ? resume.usage.inputTokens + resume.usage.outputTokens : 0);
    if ((budget.maxLlmCalls !== undefined && calls > budget.maxLlmCalls) || (budget.maxTokens !== undefined && tokens > budget.maxTokens)) {
      outcome = "budget_exceeded";
      break;
    }
    if (runSeconds >= budget.maxSeconds) {
      // A scenario about staying alive succeeds by reaching its end with no death.
      if (scenario.survive && check.ok && result.deaths === 0) {
        outcome = "success";
        result.detail = `alive after ${budget.maxSeconds} s with no death; ${check.detail}`;
      } else {
        outcome = "timeout";
        if (scenario.survive) result.detail = `${result.deaths} death${result.deaths === 1 ? "" : "s"} in ${budget.maxSeconds} s; ${check.detail}`;
      }
      break;
    }

    if (now - lastSampleAt >= STATE_SAMPLE_MS) {
      lastSampleAt = now;
      sampleTicks();
      trace.write("state", {
        x: Math.round(state.position.x),
        y: Math.round(state.position.y),
        z: Math.round(state.position.z),
        dimension: state.dimension,
        health: state.health,
        food: state.food,
        inventory: state.inventory,
        check: check.detail,
        process: processSample(now)
      });
    }
    await sleep(POLL_MS);
  }

  loopDelay.disable();
  return finishRun(outcome);
}

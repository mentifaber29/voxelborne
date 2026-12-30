import type { Condition } from "../core/conditions";
import type { Vec3Like } from "../core/worldState";
import type { PlayerSpec } from "./agents/player";
import type { TeammateSpec } from "./agents/team";
import type { PerceptionSetting } from "../body/perception";
import type { ArenaSpec } from "./arena/knobs";
import type { WaterArenaSpec } from "./arena/water";
import type { DeepDarkStart } from "./deepDarkStart";

/** What a scenario knows once the bot stands at its start position. */
export interface ScenarioContext {
  botUsername: string;
  /** Block coordinates of the bot's feet after setup. */
  origin: Vec3Like;
  /** The names of the first bot's teammates in a team scenario, in order; empty otherwise. */
  mates?: string[];
  /** Places the setup chose (5m: k6's return portal, on ground at the first offset that has it). */
  marks?: Record<string, Vec3Like>;
}

/**
 * Several agents in one run (phase 5d): the first bot and these teammates, each its own agent with
 * its own queue, plans and journal, sharing the run's memory and the team's board.
 */
export interface ScenarioTeam {
  /** The other agents besides the first. Empty: one agent, with a board (the same route as a team's). */
  mates: TeammateSpec[];
  /** The goal goes on the team's board, for whoever is free, instead of into the first agent's queue. */
  goalToBoard?: boolean;
  /** Who gave what goes on the board (and hears how it ended). Default "harness". */
  by?: string;
}

export interface ScenarioSetup {
  /**
   * Start where a new player appears: at the world spawn, without a biome search. Every run of
   * such a scenario starts in the same area, so later runs find it changed by earlier ones.
   */
  worldSpawn?: boolean;
  /** Start in the nearest biome of this id, e.g. "minecraft:forest". */
  biome?: string;
  /**
   * Start in the Nether instead, below its roof. A respawn anchor with 4 charges stands next to
   * the start and holds the spawn point, so a death (up to four) puts the bot back at the start
   * with an empty inventory (its things lie where it died for five minutes), not at the overworld
   * spawn thousands of blocks from any portal.
   */
  nether?: {
    /** Start within `range` blocks of the nearest structure of this id, e.g. "minecraft:fortress". */
    nearStructure?: string;
    /** Start in the nearest Nether biome of this id, e.g. "minecraft:warped_forest". */
    biome?: string;
    /**
     * 7t: with nearStructure, a biome that must lie within `within` blocks of the structure (the server's locate from
     * it); another random origin when it does not, up to `draws` in all (a fortress with a warped forest in reach).
     * Traced ("nether_near_biome"), never told to the agent.
     */
    nearBiome?: { biome: string; within: number; draws?: number };
    range?: number;
    /**
     * Arrive as by a portal from the overworld (5p): at a random column (the start's random origin,
     * the Nether's own grid), on the floor nearest to y 64 within 16 blocks of it with room for a
     * portal's height, as the game's portal search picks the place for a new portal. No structure is
     * looked for; the nearest fortress is traced for the record only, never told to the agent.
     */
    portalArrival?: boolean;
    /**
     * Start on this very spot (5t: a high ledge of the shared seed's Nether, where a boat descent is
     * the way down), as NETHER_START_AT pins one; what earlier runs left round it is scrubbed first.
     */
    at?: { x: number; y: number; z: number };
  };
  /**
   * Start in the overworld this many blocks (a random distance in the range, a random direction)
   * from the nearest stronghold, which the agent has to find.
   */
  strongholdDistance?: [number, number];
  /** With strongholdDistance: the stronghold is one under the ocean (found by locate, 4o); "far": its shore 150 or more off, the start there. */
  strongholdUnderOcean?: boolean | "far";
  /** Start inside the nearest stronghold, on the floor of its end portal room beside the frames. */
  portalRoom?: boolean;
  /**
   * 6h: start this many blocks (a random distance in the range, a random direction) from the nearest
   * village of this structure (default minecraft:village_plains), located from the start's origin; the
   * village is traced, not told to the agent.
   */
  village?: { structure?: string; distance: [number, number] };
  /**
   * Start in the End on the arrival platform, as after the portal, facing the island. The End is
   * reset first: the dragon killed if it lives, crystals, items, arrows and orbs removed, four
   * crystals put on the exit portal, and the game's own respawn sequence rebuilds the pillars and
   * brings a fresh dragon (about 35 s); checked for one dragon and 10 crystals. The bot's
   * "minecraft:end/kill_dragon" advancement is revoked, so a success condition can ask for it.
   */
  end?: {
    /** false: the 10 crystals are removed after the reset (the dragon without them). Default true. */
    crystals?: boolean;
  };
  /**
   * A lit nether portal this far east of the start, at its height, on an obsidian floor with room
   * round it, standing on ground (5m): the offsets are tried in order until the ground under the
   * floor is solid and not over lava, and samples of the way at the floor's level and below are
   * mostly not lava (a land or tunnel way, as a player's own portal would have). Its cell is
   * ctx.marks.returnPortal (the bottom of its opening).
   */
  returnPortal?: { offsets: number[] };
  /**
   * The fortress arena (5u, src/eval/arena): the bisect fortress laid from its fixture and reset,
   * the bot at its fixed start, and while the run goes the level's scripted pressure or the drill's
   * scene. Its knobs are in src/eval/arena/knobs.ts.
   */
  arena?: ArenaSpec;
  /**
   * The water arena (6d, src/eval/arena/water.ts): a lake laid by command at a place of its own, the
   * bot at the drill's place (in deep water, at the surface or on a shore), its spawn point on the
   * west shore; the drill's drowned summoned once the agent runs.
   */
  waterArena?: WaterArenaSpec;
  /**
   * mode1 (src/eval/deepDarkStart.ts): start at the depth of the nearest ancient city, a walk from its middle, in the cave
   * it lies in; with `warden`, one out of the ground toward the middle. The places are ctx.marks.city, .stand and .warden.
   */
  deepDark?: DeepDarkStart;
  /** Argument for `/time set`. Default "day". */
  time?: string;
  /** Items handed to the bot before the run. */
  give?: Array<{ item: string; count: number }>;
  /** Extra server commands; "{bot}" is replaced by the bot's name. */
  commands?: string[];
  /**
   * After each death, at the respawn, `give` and `commands` again, as at the start (5l, the user's
   * direction: each life measured with the full kit; the things at the death spot stay there).
   */
  rekitOnRespawn?: boolean;
}

export interface ScenarioBudget {
  maxSeconds: number;
  maxLlmCalls?: number;
  /** Input plus output tokens. */
  maxTokens?: number;
  /**
   * 6e: how long a start of this scenario has taken at the fastest in the runs (a success from its
   * own start). After a death a give-up is held while at least this much time is left (a respawn is
   * a fresh start, the owner's word); unset, while any is left (BrainLimits.restartMs).
   */
  restartSeconds?: number;
}

/** 11u: one checkpoint of a run (Scenario.stages). */
export interface ScenarioStage {
  /** Seconds since the run's start (a resumed run's earlier part counted). */
  atSeconds: number;
  /** What must hold then for the run to go on. */
  require: Condition;
  /** What a cut says is missing, e.g. "never in the Nether and no lava lake seen". */
  why: string;
}

/** A server command the harness sends while the agent runs, e.g. a kill to test death handling. */
export interface TimedCommand {
  /** Seconds after the agent started; with `when`, the earliest time. */
  afterSeconds: number;
  /**
   * Sent once, the first time this holds (checked like the success condition, from `afterSeconds`
   * on) instead of at `afterSeconds`: e.g. a kill once the bot holds raw iron, wherever it is then.
   */
  when?: Condition | ((ctx: ScenarioContext) => Condition);
  /** With `when`: sent at this time (seconds after the agent started) at the latest, if `when` has not held by then. */
  latestSeconds?: number;
  /** "{bot}" is replaced by the bot's name. Several are sent in order, each after the last one's reply. */
  command: string | string[];
}

export interface Scenario {
  id: string;
  title: string;
  /** The task text handed to the agent. */
  goal: string | ((ctx: ScenarioContext) => string);
  /** Checked by the harness; the agent's own "done" does not count. */
  success: Condition | ((ctx: ScenarioContext) => Condition);
  /**
   * A building scenario (the bw* ones of scenarios/building.ts and settlement.ts): the only runs
   * whose builds may use the aids of MC_VANILLA=build-assist (src/core/vanilla.ts).
   */
  building?: boolean;
  setup?: ScenarioSetup;
  /** Commands sent at fixed times during the run. */
  timed?: TimedCommand[];
  /**
   * Stops the agent half way, as Ctrl-C would, the first time `when` holds (checked like the
   * success condition), and starts a new one on the same memory: an LLM agent then goes on from
   * the plan the first one saved. An agent that cannot restart goes on as it is.
   */
  restart?: { when: Condition | ((ctx: ScenarioContext) => Condition) };
  /**
   * Tasks the harness gives the agent while it runs, as a player would: each once, the first time
   * its trigger comes (seconds after the agent started, or a condition checked like the success
   * condition, or both: whichever first). For agents with a queue; others get only the goal.
   */
  tasks?: ScenarioTask[];
  /**
   * A scenario about staying alive: the run goes on to the end of its time budget, and succeeds
   * there when the bot never died and `success` holds; `success` holding earlier ends nothing.
   */
  survive?: boolean;
  /**
   * The run ends at the bot's first death, as "died" (the owner, 2026-11-22: in an eval run a death is not
   * gone on from; what went wrong is looked at, the body hardened, and a new run started from nothing).
   * 19h4, the owner's word (2026-12-05): not at a death the owner allows (in the End with a pillar open and none of
   * the means against the crystals, 19h2): the run goes on from the respawn (eval/allowedDeath.ts, allowedDeathKnobs).
   */
  stopOnDeath?: boolean;
  /**
   * fw1, the owner's word (2026-12-04): a whole run starts "like a completely normal player into a random seed
   * world that has never been loaded before". Each run of such a scenario gets a server of its own with a new
   * world of a seed drawn for it (src/server/testServers.ts; the seed in the trace), and the bot joins it as
   * a player does: at the world's spawn, with no command sent (nothing cleared, moved or set; `setup` is not
   * used). The world is kept beside the run's trace. On a server the owner names (MC_SERVER, the box) the
   * eval cannot make a world, and the run starts the way it did before fw1.
   */
  freshWorld?: boolean;
  /**
   * 11u, the owner's word (2026-11-27): checkpoints of a long run. At each `atSeconds` of the run (a resumed
   * run's earlier part counted) `require` is checked once, like the success condition; when it does not hold
   * the run ends there as "stage_cut", its error "stage <time>: <why>". 12g, the owner's word (2026-11-27): a
   * `require` that held at any time of the run before (a resumed run's earlier parts counted) holds the stage.
   */
  stages?: ScenarioStage[];
  /**
   * A scripted second player on the same server (src/eval/agents/player.ts): it stands near the
   * bot, says its lines and walks, and its own view (what it carries, what it read from the bot,
   * where it is) is there for the success condition (playerHas, playerHeard, nearPlayer). When it
   * is an owner the agent is told so. The run does not end on the agent waiting before its script is done.
   */
  player?: PlayerSpec | ((ctx: ScenarioContext) => PlayerSpec);
  /** Owners of the agent besides the scripted player when it is one; they need not be online. */
  owners?: string[];
  /** Several agents (src/eval/agents/team.ts); only for agents that can run a team. */
  team?: ScenarioTeam;
  budget: ScenarioBudget;
  /**
   * mode1 (src/core/taskModes.ts): the task modes this scenario's task is of, by id. The task router decides from the goal as
   * for a user's task and is not told them; an agent that asks no router (`script`) is put into them, and the series that
   * measure the router hold its answer to them.
   */
  modes?: readonly string[];
  /**
   * What the agent may perceive (phase 5g): "vanilla" (in sight only, plus hearing and the debug
   * screen) or "open" (through walls, as before). Unset: the eval's default, open (EVAL_DEFAULT_PERCEPTION). MC_PERCEPTION
   * or the eval's --perception flag win over it.
   */
  perception?: PerceptionSetting;
}

export function resolvePlayer(scenario: Scenario, ctx: ScenarioContext): PlayerSpec | null {
  const p = scenario.player;
  if (!p) return null;
  return typeof p === "function" ? p(ctx) : p;
}

export interface ScenarioTask {
  goal: string | ((ctx: ScenarioContext) => string);
  /** Puts a normal task that runs aside. Default false. */
  urgent?: boolean;
  afterSeconds?: number;
  when?: Condition | ((ctx: ScenarioContext) => Condition);
  /** In a team scenario: whose queue (0 the first bot, 1 its first teammate, ...). Default 0. */
  agent?: number;
  /** In a team scenario: onto the team's board instead of a queue. */
  board?: boolean;
}

export function resolveTasks(scenario: Scenario, ctx: ScenarioContext): Array<{ goal: string; urgent: boolean; afterSeconds?: number; when?: Condition; agent?: number; board?: boolean }> {
  return (scenario.tasks ?? []).map((t) => ({
    goal: typeof t.goal === "function" ? t.goal(ctx) : t.goal,
    urgent: t.urgent ?? false,
    ...(t.agent !== undefined ? { agent: t.agent } : {}),
    ...(t.board ? { board: true } : {}),
    ...(t.afterSeconds !== undefined ? { afterSeconds: t.afterSeconds } : {}),
    ...(t.when !== undefined ? { when: typeof t.when === "function" ? t.when(ctx) : t.when } : {})
  }));
}

export function resolveGoal(scenario: Scenario, ctx: ScenarioContext): string {
  return typeof scenario.goal === "function" ? scenario.goal(ctx) : scenario.goal;
}

export function resolveSuccess(scenario: Scenario, ctx: ScenarioContext): Condition {
  return typeof scenario.success === "function" ? scenario.success(ctx) : scenario.success;
}

/** The scenario's timed commands with the bot's name in and their conditions resolved. */
export function resolveTimed(scenario: Scenario, ctx: ScenarioContext): Array<{ afterSeconds: number; commands: string[]; when?: Condition; latestSeconds?: number }> {
  return (scenario.timed ?? []).map((t) => ({
    afterSeconds: t.afterSeconds,
    ...(t.latestSeconds !== undefined ? { latestSeconds: t.latestSeconds } : {}),
    commands: (Array.isArray(t.command) ? t.command : [t.command]).map((c) => c.replaceAll("{bot}", ctx.botUsername)),
    ...(t.when !== undefined ? { when: typeof t.when === "function" ? t.when(ctx) : t.when } : {})
  }));
}

export function resolveRestart(scenario: Scenario, ctx: ScenarioContext): Condition | null {
  const when = scenario.restart?.when;
  if (!when) return null;
  return typeof when === "function" ? when(ctx) : when;
}

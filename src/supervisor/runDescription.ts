// One description of every option of `npm run agent` that a run started from the Control page takes
// (stage 4 of docs/plans/dashboard-control.md): each flag and each variable with its type, its bounds,
// closed set or pattern, its default and one line of help. The page builds its form from it; the
// supervisor checks a request against it value by value and makes the run from it: the agent's
// arguments, the variables, and, where one is exact, the command a person would type for the same run.
// A new flag is written here once (and in src/brain/cli.ts, where `runDescription.test.ts` holds both
// the same).
//
// The description is total (ctl2's review, point 1): every option of the form reaches the run
// explicitly, on or off, default or not, as a variable the run's process holds before it reads .env
// (dotenv never replaces one) or as a flag. So nothing of .env's agent settings, nor the dashboard's
// settings file (src/control/settings.ts fills only what the environment leaves unset), decides
// anything for a run started here: what the review shows is what runs. The form starts from the
// checkout's .env where it sets an option (`envDefaults`), else from the agent's own default.
//
// Read from the code, not from memory: the flags of src/brain/cli.ts; BRAIN_PROVIDER, BRAIN_MODEL, the
// efforts, BRAIN_COMPACT_AT_TOKENS, BRAIN_IDLE_SHELTER, BRAIN_OWNERS, BRAIN_LISTEN and BRAIN_TEAM of
// src/brain/config.ts (and the providers of llm-providers.json, customProviders.ts); BRAIN_MULTIAGENT
// and the sub-agents' bounds of src/brain/spawn/settings.ts (AGENT_BOUNDS of src/control/settings.ts,
// which a test keeps the same); MC_PERCEPTION of src/body/perception.ts; MC_SERVER of
// src/server/pool.ts; MC_VANILLA of src/core/vanilla.ts; BRAIN_CHAT of src/brain/talk/chatLine.ts;
// BRAIN_BUILD and the build aids' variables of src/build/ (BUILD_PLACE and BUILD_PLACE_RADIUS,
// BUILD_SUPPLY, BUILD_SET_STATE) and BRAIN_JOIN; MAX_PLAYERS of compose.yaml. Where the agent has a
// check of its own it runs too (parseOwners, loadSpawnSettings, parsePerception, vanillaMode,
// chatLineSetting, loadBrainConfig on the variables made here), so a run the agent would refuse is
// refused before it starts.
//
// What never goes through here: a key, a token or a password (the run reads .env itself in the box),
// a path (the output is a label under runs/), an image, a command, or the name of a variable that is
// not one of the description's.
//
// Stage 5: a description has a kind. `agent` is stage 4's (`npm run agent`, one bot or a team); `eval`
// is `npm run eval` (src/eval/cli.ts: the scenario, the agent, the runs, the origin, the output, the
// perception) with the variables an eval reads (EVAL_BOT_USERNAME, NETHER_START_AT, OCEAN_STRONGHOLD_AT,
// ARENA_GROUND, ARENA_WATCHER, and the agent's: the model, BRAIN_CHAT whose default is off for an eval,
// sub-agents, BRAIN_JOIN, the build aids, the shelter); `arena` is `npm run arena -- <level|drill>`
// (src/eval/arena/cli.ts, which runs the eval with the arena's scenario and prints each life after it).
// The scenarios, the eval's agents and the arena's levels and drills are closed sets read from the code
// (evalCatalog.ts). Each option says the kinds it belongs to; a key of another kind is taken only at its
// default (a description is stored whole in a run's label) and goes nowhere. `--parallel` is left out:
// it spreads one eval over several servers by itself, which a run of one server (its lock, the Running
// list's server, the difficulty set under that lock) does not describe.
//
// Two options are the run's own and happen before its container starts, as the owner's script does
// before a long run: the CPU gate (cpuGate.ts) and the server's difficulty, set under the server's lock
// (difficulty.ts).
import { parsePerception } from "../body/perception";
import { LLM_PROVIDERS, PROVIDER_DEFAULTS, loadBrainConfig, parseOwners, type LlmProvider } from "../brain/config";
import { REASONING_EFFORTS } from "../brain/llm/openaiClient";
import { AGENT_SPAWN_DEFAULTS, DEFAULT_BOT_NAME, SPAWN_DEFAULTS, loadSpawnSettings } from "../brain/spawn/settings";
import { chatLineSetting } from "../brain/talk/chatLine";
import { LISTEN_MODES } from "../brain/talk/desk";
import { DEFAULT_WORLD_API_PORT } from "../container/box";
import { AGENT_BOUNDS } from "../control/settings";
import { vanillaMode } from "../core/vanilla";
import { groundOf } from "../eval/arena/knobs";
import { joinBesideParent } from "../eval/agents/hiveSession";
import { mateName } from "../eval/agents/team";
import { MAX_SERVERS } from "../server/pool";
import { durationText, evalCatalog, type EvalCatalog } from "./evalCatalog";
import { DIFFICULTIES } from "./settings";
import type { OptionSpec, ProviderView, RunDescription, RunKey, RunKind, ServiceModel } from "./types";

export type { OptionCard, OptionSpec, ProviderView, RunDescription, RunKey, RunKind } from "./types";

export const RUN_KINDS: readonly RunKind[] = ["agent", "eval", "arena"];
const EVALS: readonly RunKind[] = ["eval", "arena"];
/** fw3: where an eval plays: in a world made new for it, or in a pool server's as it is. */
export const WORLDS = ["new", "server"] as const;
/** An eval in a world of its own: it names no pool server (`server` is 0), the supervisor makes its server (runs.ts). */
export const ownWorld = (d: Pick<RunDescription, "kind" | "world">): boolean => d.kind === "eval" && d.world === "new";
const AGENT: readonly RunKind[] = ["agent"];
/** Runs of an eval one after the other on one server. */
export const MAX_EVAL_RUNS = 20;
/** The CPU gate's longest wait, in minutes: from 5 minutes to a day. */
export const GATE_MINUTES = { min: 5, max: 1440, default: 240 } as const;
/** A run's recorded area (stage 6, replay.ts): chunks around its centre. */
export const RECORD_RADIUS = { min: 1, max: 8, default: 4 } as const;
/** How far from 0 a block's x or z may be: the world's border. */
export const WORLD_LIMIT = 29_999_984;
/** "x,z": whole numbers, no space, no plus. */
export const XZ_PATTERN = "^-?\\d{1,8},-?\\d{1,8}$";
/** "x,y,z": whole numbers, no space, no plus. */
export const XYZ_PATTERN = "^-?\\d{1,8},-?\\d{1,3},-?\\d{1,8}$";

/** compose.yaml's MAX_PLAYERS when it cannot be read. */
export const DEFAULT_MAX_PLAYERS = 8;
/** A bot's, an owner's or a teammate's name, as parseOwners (src/brain/config.ts) and the game take it. */
export const NAME_PATTERN = "^\\w{1,16}$";
/** A model's name: OpenAI's, Anthropic's, Gemini's, OpenRouter's ("vendor/model"), a server's ("qwen3:32b"). */
/** bmod1: the providers the build services speak (their settings refuse any other); "" is pipeline/.env's. */
export const SERVICE_PROVIDERS = ["", "openai", "anthropic"] as const;
export const MODEL_PATTERN = "^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,127}$";
/** The output's label: one directory under runs/, no dot, no slash. */
export const OUT_PATTERN = "^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$";
export const MAX_GOAL = 2000;
const MODEL_TEXT = "a model's name: letters and digits, then also . _ : / @ + -";
/** Owners and teammates: a few names each. */
const MAX_PEOPLE = 16;
/** The agent's default when BRAIN_COMPACT_AT_TOKENS is unset (src/brain/config.ts). */
const DEFAULT_COMPACT = 100_000;
/** Names Windows keeps for devices: as a bot's name or the output's label they would be a directory on a mounted Windows folder. */
const DEVICE_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** The perception profiles offered (src/body/perception.ts parses each). The agent's default here is open. */
export const PERCEPTIONS = ["open", "vanilla", "vanilla:images=on"] as const;

/**
 * ctl6 (the owner's word of 2026-12-15): an agent launched with Build tools not off gets what `npm run up` gives one,
 * the build services started and their addresses. Before, the form sent BRAIN_BUILD alone: the agent had the build
 * tools, no design service and no planner ("structures of the library only"), and the services' cards started
 * services whose addresses no run was told. Where a run in the box reaches the two services this supervisor starts on
 * the PC (programs.ts PORTS; the box passes both ports on, BOX_OUT_PORTS).
 */
export const BUILD_SERVICE_URLS = { v1: "http://127.0.0.1:8766", planner: "http://127.0.0.1:8768" } as const;

/** ctl6: the run is an agent's and builds: its start starts the build services and it is given their addresses. */
export const needsBuildServices = (d: Pick<RunDescription, "kind" | "build">): boolean => d.kind === "agent" && d.build !== "off";

/** ctl6: what the page writes in red under Build tools while they are not off (an agent's run). */
export const BUILD_SERVICES_WARNING =
  "Launching starts the build services on this PC unless they answer already: /v1 (127.0.0.1:8766) and the planner (127.0.0.1:8768), as npm run up does. The agent is given their addresses. Both keep running after the run, until stopped under Services or until the supervisor ends. Designs are made by a large model and cost real money.";

export const RUN_OPTIONS: readonly OptionSpec[] = [
  {
    key: "kind",
    card: "kind",
    label: "Kind",
    help: "agent: npm run agent, one bot or a team; eval: npm run eval, a scenario of the eval's registry; arena: npm run arena, a level or a drill.",
    type: "choice",
    default: "agent",
    choices: RUN_KINDS,
    choiceLabels: { agent: "an agent or a team", eval: "an eval run", arena: "an arena run" },
    runOnly: true
  },
  { key: "server", card: "server", label: "Server", help: "The pool server the run plays on; it must be up and its lock free. An agent may also join one where an agent plays, beside it (--beside).", type: "number", variable: "MC_SERVER", default: null, min: 1, max: MAX_SERVERS, required: true },
  {
    // fw3 (the owner, 2026-12-04: "adapt the control page too"): an eval from the page plays in a new world too.
    key: "world",
    card: "server",
    label: "World",
    help: "A new world: the supervisor makes a server for this eval and removes it afterwards. A whole run (z1-...) gets a world of a random seed that nobody has loaded, the bot joins it as a player does, and the world is kept beside the run's trace; every other scenario gets a new world of the tests' seed. A pool server's world: the server chosen, as it is.",
    type: "choice",
    default: "server",
    kindDefaults: { eval: "new" },
    choices: WORLDS,
    choiceLabels: { new: "a new world, on a server made for the run", server: "a pool server's world as it is" },
    runOnly: true,
    kinds: ["eval"]
  },
  {
    key: "bots",
    card: "bots",
    label: "Bots",
    help: "One agent each; more than one is a team in one process (one server, one lock), sharing the world's memory and the team's board.",
    type: "names",
    flag: "--bot",
    envDefault: "MC_USERNAME",
    default: [],
    // The agent's own name when .env names none (src/brain/cli.ts), as npm run agent joins.
    kindDefaults: { agent: [DEFAULT_BOT_NAME] },
    pattern: NAME_PATTERN,
    minItems: 1,
    maxItems: DEFAULT_MAX_PLAYERS,
    kinds: AGENT
  },
  {
    key: "goal",
    card: "task",
    label: "Goal",
    help: "A task to do now: first in the queue for one bot, onto the team's board for a team. Empty: the queue as it is.",
    type: "text",
    flag: "--goal",
    default: "",
    maxLength: MAX_GOAL,
    kinds: AGENT
  },
  { key: "untilEmpty", card: "task", label: "Until empty", help: "End when the queue has nothing left; else the agent stays and waits for tasks.", type: "boolean", flag: "--until-empty", flagWhen: true, default: false, kinds: AGENT },
  { key: "resume", card: "task", label: "Resume", help: "Put tasks that a limit or an error stopped back in the queue.", type: "boolean", flag: "--resume", flagWhen: true, default: false, kinds: AGENT },
  { key: "director", card: "task", label: "Director", help: "One context per milestone instead of one per task.", type: "boolean", flag: "--director", flagWhen: true, default: false, kinds: AGENT },
  { key: "scenario", card: "eval", label: "Scenario", help: "A scenario of the eval's registry: its task, its start, its success and its limits of time and calls.", type: "choice", flag: "--scenario", default: "", choices: "scenarios", kinds: ["eval"] },
  { key: "arena", card: "eval", label: "Level or drill", help: "npm run arena's first word: a level (f1-arena-<level>) or a drill (f1-drill-, f2-drill-<drill>); the lives are printed after the run.", type: "choice", default: "", choices: "arena", kinds: ["arena"] },
  { key: "evalAgent", card: "eval", label: "Agent", help: "The agent under test, of the eval's list.", type: "choice", flag: "--agent", default: "brain", choices: "agents", kinds: EVALS },
  { key: "runs", card: "eval", label: "Runs", help: "Runs one after the other on this server, each at a fresh spot.", type: "number", flag: "--runs", default: 1, min: 1, max: MAX_EVAL_RUNS, kinds: EVALS },
  { key: "origin", card: "eval", label: "Origin", help: 'The first run starts its search at "x,z" (whole numbers), each later run 512 blocks east of the one before. Empty: a random spot.', type: "text", flag: "--origin", default: "", pattern: XZ_PATTERN, patternText: '"x,z": two whole numbers, no space', maxLength: 18, kinds: ["eval"] },
  { key: "botName", card: "eval", label: "Bot's name", help: "The first bot's name; a team's others are named after it (EvalBot_2 ...).", type: "text", variable: "EVAL_BOT_USERNAME", default: "EvalBot", pattern: NAME_PATTERN, patternText: "1 to 16 letters, digits or _", maxLength: 16, minLength: 1, kinds: EVALS },
  {
    key: "evalPerception",
    card: "eval",
    label: "Perception",
    help: "What the agent may perceive. Empty: the scenario's own, else the eval's default (open).",
    type: "choice",
    flag: "--perception",
    variable: "MC_PERCEPTION",
    default: "",
    choices: ["", ...PERCEPTIONS],
    choiceLabels: { "": "the scenario's own", open: "open (through walls)", vanilla: "vanilla (in sight, hearing, F3)", "vanilla:images=on": "vanilla with images" },
    kinds: EVALS
  },
  { key: "netherStartAt", card: "eval", label: "Nether start", help: 'A Nether scenario starts the bot on "x,y,z" itself (a bisect in one world). Empty: where the setup picks.', type: "text", variable: "NETHER_START_AT", default: "", pattern: XYZ_PATTERN, patternText: '"x,y,z": three whole numbers, no space', maxLength: 22, kinds: ["eval"] },
  { key: "oceanStrongholdAt", card: "eval", label: "Ocean stronghold", help: 'An ocean stronghold scenario uses the stronghold at "x,z" again. Empty: one it finds.', type: "text", variable: "OCEAN_STRONGHOLD_AT", default: "", pattern: XZ_PATTERN, patternText: '"x,z": two whole numbers, no space', maxLength: 18, kinds: ["eval"] },
  { key: "arenaGround", card: "eval", label: "Arena ground", help: "An arena's ground for any level or drill: a copy of a fortress, or natural ground. Empty: the level's own.", type: "choice", variable: "ARENA_GROUND", default: "", choices: ["", "copy", "natural"], choiceLabels: { "": "the level's own" }, kinds: EVALS },
  { key: "arenaWatcher", card: "eval", label: "Arena watcher", help: "A player who watches the arena from the spectators' place. Empty: none.", type: "text", variable: "ARENA_WATCHER", default: "", pattern: NAME_PATTERN, patternText: "a player's name: 1 to 16 letters, digits or _", maxLength: 16, kinds: EVALS },
  {
    key: "provider",
    card: "model",
    label: "Provider",
    help: "Who answers the model's calls: a built-in provider or an entry of llm-providers.json.",
    type: "choice",
    variable: "BRAIN_PROVIDER",
    default: "openai",
    choices: "providers"
  },
  { key: "model", card: "model", label: "Model", help: "Empty: the provider's default model.", type: "text", variable: "BRAIN_MODEL", default: "", pattern: MODEL_PATTERN, patternText: MODEL_TEXT, maxLength: 128 },
  { key: "effort", card: "model", label: "Effort", help: "How hard the model thinks. Empty: the model's default (none is not offered by Claude models).", type: "choice", variable: "BRAIN_REASONING_EFFORT", default: "", choices: ["", ...REASONING_EFFORTS] },
  { key: "plannerModel", card: "model", label: "Planner's model", help: "The planning step's model, which decides a split into sub-agents. Empty: the working model.", type: "text", variable: "BRAIN_PLANNER_MODEL", default: "", pattern: MODEL_PATTERN, patternText: MODEL_TEXT, maxLength: 128 },
  { key: "plannerEffort", card: "model", label: "Planner's effort", help: "Empty: the working model's effort when it is the same model.", type: "choice", variable: "BRAIN_PLANNER_REASONING_EFFORT", default: "", choices: ["", ...REASONING_EFFORTS] },
  { key: "compactAt", card: "model", label: "Compact at", help: "Compact a context once an answer's input reached this many tokens; 0 never.", type: "number", variable: "BRAIN_COMPACT_AT_TOKENS", default: DEFAULT_COMPACT, min: 0, max: 2_000_000 },
  {
    key: "multiagent",
    card: "subagents",
    label: "Sub-agents",
    help: "An agent may start sub-agents for parts of its task, each a bot of its own on this server; the model decides when.",
    type: "boolean",
    variable: "BRAIN_MULTIAGENT",
    default: SPAWN_DEFAULTS.on,
    // npm run agent has them on unless set off; an eval run stays without.
    kindDefaults: { agent: AGENT_SPAWN_DEFAULTS.on }
  },
  { key: "maxAgents", card: "subagents", label: "Agents at once", help: "Agents in the game at once in this process, the bots and every sub-agent.", type: "number", variable: "BRAIN_MAX_AGENTS", default: SPAWN_DEFAULTS.maxAgents, kindDefaults: { agent: AGENT_SPAWN_DEFAULTS.maxAgents }, min: AGENT_BOUNDS.maxAgents.min, max: AGENT_BOUNDS.maxAgents.max, when: { key: "multiagent", is: true } },
  { key: "maxDepth", card: "subagents", label: "Depth", help: "How deep sub-agents go: a bot is 0, its sub-agents 1.", type: "number", variable: "BRAIN_MAX_DEPTH", default: SPAWN_DEFAULTS.maxDepth, min: AGENT_BOUNDS.maxDepth.min, max: AGENT_BOUNDS.maxDepth.max, when: { key: "multiagent", is: true } },
  { key: "maxSpawns", card: "subagents", label: "Spawns per task", help: "Sub-agents one task may start in all, the ended ones included.", type: "number", variable: "BRAIN_MAX_SPAWNS_PER_TASK", default: SPAWN_DEFAULTS.maxSpawnsPerTask, min: AGENT_BOUNDS.maxSpawnsPerTask.min, max: AGENT_BOUNDS.maxSpawnsPerTask.max, when: { key: "multiagent", is: true } },
  {
    key: "perception",
    card: "behaviour",
    label: "Perception",
    help: "What the agent may perceive.",
    type: "choice",
    variable: "MC_PERCEPTION",
    default: "open",
    choices: PERCEPTIONS,
    choiceLabels: { open: "open (through walls)", vanilla: "vanilla (in sight, hearing, F3)", "vanilla:images=on": "vanilla with images" },
    kinds: AGENT
  },
  { key: "chat", card: "behaviour", label: "Chat lines", help: "Each agent says its plan and its steps in public chat, in a few words.", type: "choice", variable: "BRAIN_CHAT", default: "on", kindDefaults: { eval: "off", arena: "off" }, choices: ["on", "off"] },
  {
    key: "vanilla",
    card: "behaviour",
    label: "Vanilla mode",
    help: "strict: everything as a survival player plays; build-assist: the build aids act in a building or settlement task.",
    type: "choice",
    variable: "MC_VANILLA",
    default: "strict",
    choices: ["strict", "build-assist"]
  },
  { key: "build", card: "behaviour", label: "Build tools", help: "The whole building part. off (an agent's default, sw1): no build tools, a building task is refused in chat; designs cost real money, so it is switched on by hand. auto: offered to a task about a building or a settlement; on: always.", type: "choice", variable: "BRAIN_BUILD", default: "auto", kindDefaults: { agent: "off" }, choices: ["auto", "on", "off"], warn: { values: ["auto", "on"], kinds: AGENT, text: BUILD_SERVICES_WARNING } },
  { key: "buildPlace", card: "behaviour", label: "Placing", help: "remote: every cell within the radius by command; vanilla: by look and click.", type: "choice", variable: "BUILD_PLACE", default: "vanilla", choices: ["vanilla", "remote"], when: { key: "vanilla", is: "build-assist" } },
  { key: "buildPlaceRadius", card: "behaviour", label: "Placing radius", help: "Blocks around the bot that remote placing reaches.", type: "number", variable: "BUILD_PLACE_RADIUS", default: 40, min: 8, max: 64, when: { key: "vanilla", is: "build-assist" } },
  { key: "buildSupply", card: "behaviour", label: "Materials", help: "chests: from the chests near; given: what no chest holds is given by command.", type: "choice", variable: "BUILD_SUPPLY", default: "chests", choices: ["chests", "given"], when: { key: "vanilla", is: "build-assist" } },
  { key: "buildSetState", card: "behaviour", label: "Exact block states", help: "on: a placed block is set to its exact state by setblock after the click.", type: "choice", variable: "BUILD_SET_STATE", default: "on", choices: ["on", "off"], when: { key: "vanilla", is: "build-assist" } },
  // bmod1: the build services' models, for the services this launch starts (runOnly: the agent gets none of them).
  { key: "designModel", card: "behaviour", label: "Design model", help: "The model /v1 drafts each building with, for /v1 when this launch starts it. Empty: pipeline/.env's (PIPELINE_DRAFT_MODEL). A /v1 that runs already keeps its own.", type: "text", default: "", pattern: MODEL_PATTERN, patternText: MODEL_TEXT, maxLength: 128, runOnly: true, kinds: AGENT, when: { key: "build", not: "off" } },
  { key: "designProvider", card: "behaviour", label: "Design provider", help: "Who answers the design model. Empty: pipeline/.env's (PIPELINE_DRAFT_PROVIDER). Its key: pipeline/.env's when it names one, else the main .env's.", type: "choice", default: "", choices: SERVICE_PROVIDERS, choiceLabels: { "": "pipeline/.env's" }, runOnly: true, kinds: AGENT, when: { key: "build", not: "off" } },
  { key: "layoutModel", card: "behaviour", label: "Layout model", help: "The model the planner lays out a settlement with (its buildings, zones and places), for the planner when this launch starts it. Empty: pipeline/.env's (PIPELINE_PLANNER_LLM_MODEL). A planner that runs already keeps its own.", type: "text", default: "", pattern: MODEL_PATTERN, patternText: MODEL_TEXT, maxLength: 128, runOnly: true, kinds: AGENT, when: { key: "build", not: "off" } },
  { key: "layoutProvider", card: "behaviour", label: "Layout provider", help: "Who answers the layout model. Empty: pipeline/.env's (PIPELINE_PLANNER_LLM_PROVIDER).", type: "choice", default: "", choices: SERVICE_PROVIDERS, choiceLabels: { "": "pipeline/.env's" }, runOnly: true, kinds: AGENT, when: { key: "build", not: "off" } },
  { key: "join", card: "behaviour", label: "Sub-agents join", help: "spawn: a new player at the world spawn; parent: beside the agent that started it.", type: "choice", variable: "BRAIN_JOIN", default: "spawn", choices: ["spawn", "parent"], when: { key: "vanilla", is: "build-assist" } },
  { key: "shelter", card: "behaviour", label: "Shelter at night", help: "While waiting, dig in at dusk and come out in the morning; off: stand with the reflexes only.", type: "boolean", variable: "BRAIN_IDLE_SHELTER", default: true },
  { key: "owners", card: "behaviour", label: "Owners", help: "Players who may give tasks and orders in the game's chat; none: every player gets an answer at most.", type: "names", variable: "BRAIN_OWNERS", default: [], pattern: NAME_PATTERN, minItems: 0, maxItems: MAX_PEOPLE, kinds: AGENT, sentEmptyFor: EVALS },
  {
    key: "listen",
    card: "behaviour",
    label: "Listening",
    help: "auto: every chat line of an owner while only owners and agents are online, else only lines to it (its name, a whisper, a reply); owners: every line of an owner; addressed: only lines to it. Other players always need to address it.",
    type: "choice",
    variable: "BRAIN_LISTEN",
    default: "auto",
    choices: LISTEN_MODES,
    choiceLabels: { auto: "auto (all of an owner's lines while no one else is online)", owners: "every line of an owner", addressed: "only lines to it" },
    kinds: AGENT,
    sentEmptyFor: EVALS
  },
  { key: "teammates", card: "behaviour", label: "Teammates elsewhere", help: "Agents of the team that run in another process.", type: "names", variable: "BRAIN_TEAM", default: [], pattern: NAME_PATTERN, minItems: 0, maxItems: MAX_PEOPLE, kinds: AGENT, sentEmptyFor: EVALS },
  {
    key: "gate",
    card: "before",
    label: "Wait for the CPU gate",
    help: "Before the run: wait until three checks in a row, 20 s apart, find the CPU at least 50 % idle over 2 s and one core at 25 million steps in 200 ms (tools/coordinator/gate.mjs). Cancel stops the wait.",
    type: "boolean",
    default: true,
    runOnly: true,
    kinds: EVALS
  },
  { key: "gateMinutes", card: "before", label: "Longest wait", help: "Minutes the gate is waited for at most; then the start fails and nothing runs.", type: "number", default: GATE_MINUTES.default, min: GATE_MINUTES.min, max: GATE_MINUTES.max, runOnly: true, when: { key: "gate", is: true }, kinds: EVALS },
  {
    key: "difficulty",
    card: "before",
    label: "Difficulty",
    help: "Set on the server before the run, while the supervisor holds the server's lock (one RCON command, as tools/coordinator/lockrun.ts does). Empty: left as it is.",
    type: "choice",
    envDefault: "MC_DIFFICULTY",
    default: "easy",
    choices: ["", ...DIFFICULTIES],
    choiceLabels: { "": "as it is" },
    runOnly: true,
    kinds: EVALS
  },
  {
    key: "record",
    card: "before",
    label: "Record this run",
    help: "ServerReplay records one fixed chunk area while the run plays: started under the server's lock before the run takes the server, stopped and saved by the supervisor once the run has ended. It does not follow the bot: a bot that walks away, and an eval's later runs (each 512 blocks east of the one before), are mostly outside it. The file grows until it is stopped. Only on a server that runs Fabric with ServerReplay, with 5 GiB free on its disk.",
    type: "boolean",
    default: false,
    runOnly: true
  },
  { key: "recordAround", card: "before", label: "Area's centre", help: 'The block "x,z" the recorded area is around (in the overworld). Empty: the eval\'s origin when it has one, else 0,0.', type: "text", default: "", pattern: XZ_PATTERN, patternText: '"x,z": two whole numbers, no space', maxLength: 18, runOnly: true, when: { key: "record", is: true } },
  { key: "recordRadius", card: "before", label: "Area's radius", help: "Chunks around the centre: 1 is 3 by 3 chunks, 8 is 17 by 17 (all loaded when the recording starts).", type: "number", default: RECORD_RADIUS.default, min: RECORD_RADIUS.min, max: RECORD_RADIUS.max, runOnly: true, when: { key: "record", is: true } },
  { key: "out", card: "run", label: "Output", help: "A directory under runs/ for the traces, one per bot. Empty: runs/ itself.", type: "text", flag: "--out", default: "", pattern: OUT_PATTERN, patternText: "one name of letters, digits, - and _ (a directory under runs/)", maxLength: 48 },
  {
    key: "buildImage",
    card: "run",
    label: "Build the image first",
    help: "Builds the box's image from this checkout before the run, as npm run box does, so the run has the checkout's code as it is (unchanged code is cached). Off: the image as it was last built.",
    type: "boolean",
    default: true,
    runOnly: true
  }
];

const SPEC = new Map(RUN_OPTIONS.map((spec) => [spec.key, spec]));

/** A request that does not describe a run the supervisor starts; the message names the field, never a value it does not know. */
export class RunRequestError extends Error {}

/** What a check needs to know besides the request: the providers this checkout knows, the server's player limit. */
export interface RunContext {
  providers: readonly ProviderView[];
  maxPlayers: number;
  /** BRAIN_BASE_URL is set in the checkout's .env (the `compatible` provider needs it); its value is not passed. */
  baseUrlSet: boolean;
  /** The providers file, for the agent's own check (loadBrainConfig reads it for a custom entry). */
  providersFile: string | null;
  /** The eval's scenarios, agents and arena; default this checkout's code (evalCatalog). */
  catalog?: EvalCatalog;
  /** ctl6: the port the box publishes for the agent's world API (BOX_WORLD_API_PORT); default compose's own. */
  worldApiPort?: number;
}

const catalogOf = (ctx: RunContext): EvalCatalog => ctx.catalog ?? evalCatalog();

/** Whether an option belongs to a kind of run. */
export const ofKind = (spec: OptionSpec, kind: RunKind): boolean => !spec.kinds || spec.kinds.includes(kind);

/** An option's first value for a kind of run. */
function defaultOf(spec: OptionSpec, kind: RunKind): unknown {
  const own = spec.kindDefaults?.[kind];
  const value = own !== undefined ? own : spec.default;
  return Array.isArray(value) ? [...value] : value;
}

/**
 * The providers of this checkout: the built-in ones and the entries of llm-providers.json, each with
 * whether `env` sets its key's variable. `env` is what the run will read: the checkout's .env as the
 * file says it (a run in the box reads that file and nothing of the supervisor's environment).
 */
export function knownProviders(env: Record<string, string | undefined>, custom: Record<string, { keyVariable?: string; model?: string; format: string }> | null): ProviderView[] {
  const set = (name: string | null): boolean => !!name && (env[name] ?? "").trim() !== "";
  const builtIn = LLM_PROVIDERS.map((name): ProviderView => {
    const d = PROVIDER_DEFAULTS[name];
    return { name, builtIn: true, model: d.model, keyVariable: d.keyVariable, keySet: set(d.keyVariable), format: null };
  });
  const own = Object.entries(custom ?? {}).map(([name, entry]): ProviderView => ({ name, builtIn: false, model: entry.model ?? null, keyVariable: entry.keyVariable ?? null, keySet: set(entry.keyVariable ?? null), format: entry.format }));
  return [...builtIn, ...own];
}

/** MAX_PLAYERS of compose.yaml's server, else 8. */
export function maxPlayersOf(composeText: string): number {
  const match = /^\s*MAX_PLAYERS:\s*"?(\d{1,3})"?\s*$/m.exec(composeText);
  const n = match ? Number(match[1]) : NaN;
  return Number.isInteger(n) && n >= 1 ? n : DEFAULT_MAX_PLAYERS;
}

/** Every key at its first value for a kind (an agent's when none is said). */
export function defaultDescription(kind: RunKind = "agent"): RunDescription {
  const out: Record<string, unknown> = {};
  for (const spec of RUN_OPTIONS) out[spec.key] = defaultOf(spec, kind);
  out.kind = kind;
  return out as unknown as RunDescription;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The line and paragraph separators (U+2028, U+2029), the direction overrides and isolates (U+202A to U+202E, U+2066 to U+2069), made from their code points. */
const LAYOUT_CHARS = new RegExp(`[${String.fromCharCode(0x2028, 0x2029)}${String.fromCharCode(0x202a)}-${String.fromCharCode(0x202e)}${String.fromCharCode(0x2066)}-${String.fromCharCode(0x2069)}]`);

/**
 * A goal is text: newlines and tabs, nothing a terminal, a log or the chat would read otherwise. Refused:
 * C0 controls but tab and newline, a carriage return that is not part of CRLF, DEL, the C1 controls
 * (U+0080 to U+009F, NEL and CSI among them), the line and paragraph separators, the direction
 * overrides and isolates (U+202A to U+202E, U+2066 to U+2069), and half of a surrogate pair.
 */
export function goalProblem(goal: string): string | null {
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/.test(goal) || /\r(?!\n)/.test(goal)) return "Goal: it holds a control character (only newlines and tabs are taken)";
  if (LAYOUT_CHARS.test(goal)) return "Goal: it holds a line separator or a direction override";
  if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(goal)) return "Goal: it is not well-formed text";
  return null;
}

/** One name of a list, checked by the agent's own parseOwners: it must come back whole, and be no device's name. */
function nameProblem(name: unknown, label: string): string | null {
  const wrong = `${label}: each name is 1 to 16 letters, digits or _, and no name Windows keeps for a device (CON, NUL, COM1 ...)`;
  if (typeof name !== "string" || !new RegExp(NAME_PATTERN).test(name) || DEVICE_NAME.test(name)) return wrong;
  try {
    const parsed = parseOwners(name, label);
    if (parsed.length !== 1 || parsed[0] !== name) return wrong;
  } catch {
    return wrong;
  }
  return null;
}

/** A position's numbers within the world's border (and a height a world has). */
function positionProblem(spec: OptionSpec, text: string): string | null {
  const numbers = text.split(",").map(Number);
  const height = numbers.length === 3 ? numbers[1] : 0;
  if (numbers.some((n) => !Number.isSafeInteger(n)) || [numbers[0], numbers[numbers.length - 1]].some((n) => Math.abs(n) > WORLD_LIMIT) || height < -64 || height > 320) {
    return `${spec.label} (${spec.key}): x and z within ${WORLD_LIMIT.toLocaleString("en-GB")} of 0${numbers.length === 3 ? ", y from -64 to 320" : ""}`;
  }
  return null;
}

/** A closed set's values: its own, this checkout's providers, or the eval's sets read from its code ("" among them: none chosen). */
function choicesOf(spec: OptionSpec, ctx: RunContext): readonly string[] {
  if (spec.choices === "providers") return ctx.providers.map((p) => p.name);
  if (spec.choices === "scenarios") return ["", ...catalogOf(ctx).scenarios.map((s) => s.id)];
  if (spec.choices === "agents") return catalogOf(ctx).agents.map((a) => a.name);
  if (spec.choices === "arena") return ["", ...catalogOf(ctx).arena.map((a) => a.name)];
  return spec.choices ?? [];
}

function checkValue(spec: OptionSpec, value: unknown, ctx: RunContext): unknown {
  const what = spec.label;
  switch (spec.type) {
    case "boolean":
      if (typeof value !== "boolean") throw new RunRequestError(`${what} (${spec.key}) is true or false`);
      return value;
    case "number": {
      if (typeof value !== "number" || !Number.isInteger(value) || value < (spec.min ?? 0) || value > (spec.max ?? Number.MAX_SAFE_INTEGER)) {
        throw new RunRequestError(`${what} (${spec.key}) is a whole number from ${spec.min} to ${spec.max}`);
      }
      return value;
    }
    case "choice": {
      const choices = choicesOf(spec, ctx);
      if (typeof value !== "string" || !choices.includes(value)) {
        // The eval's sets are long: they are named by what they are, not listed.
        if (spec.choices === "scenarios") throw new RunRequestError(`${what} (${spec.key}) is a scenario of the eval's registry (npm run eval -- --list)`);
        if (spec.choices === "agents") throw new RunRequestError(`${what} (${spec.key}) is one of the eval's agents: ${choices.join(", ")}`);
        if (spec.choices === "arena") throw new RunRequestError(`${what} (${spec.key}) is one of the arena's levels or drills (npm run arena)`);
        throw new RunRequestError(`${what} (${spec.key}) is one of: ${choices.map((c) => (c === "" ? '"" (the default)' : c)).join(", ")}`);
      }
      return value;
    }
    case "text": {
      if (typeof value !== "string") throw new RunRequestError(`${what} (${spec.key}) is a text`);
      const text = value.trim();
      if (text.length > (spec.maxLength ?? 0)) throw new RunRequestError(`${what} (${spec.key}) is at most ${(spec.maxLength ?? 0).toLocaleString("en-GB")} characters`);
      if (text.length < (spec.minLength ?? 0)) throw new RunRequestError(`${what} (${spec.key}) is needed: ${spec.patternText ?? "a text"}`);
      if (text !== "" && spec.pattern && !new RegExp(spec.pattern).test(text)) throw new RunRequestError(`${what} (${spec.key}) is ${spec.patternText ?? `a text matching ${spec.pattern}`}`);
      if ((spec.key === "out" || spec.pattern === NAME_PATTERN) && DEVICE_NAME.test(text)) throw new RunRequestError(`${what} (${spec.key}) is no name Windows keeps for a device (CON, NUL, COM1 ...)`);
      if (text !== "" && (spec.pattern === XZ_PATTERN || spec.pattern === XYZ_PATTERN)) {
        const problem = positionProblem(spec, text);
        if (problem) throw new RunRequestError(problem);
      }
      if (spec.key === "goal") {
        const problem = goalProblem(text);
        if (problem) throw new RunRequestError(problem);
      }
      return text;
    }
    case "names": {
      if (!Array.isArray(value)) throw new RunRequestError(`${what} (${spec.key}) is a list of names`);
      if (value.length < (spec.minItems ?? 0) || value.length > (spec.maxItems ?? 0)) throw new RunRequestError(`${what} (${spec.key}): ${spec.minItems ?? 0} to ${spec.maxItems} names`);
      for (const name of value) {
        const problem = nameProblem(name, what);
        if (problem) throw new RunRequestError(problem);
      }
      const lower = value.map((n: string) => n.toLowerCase());
      if (new Set(lower).size !== lower.length) throw new RunRequestError(`${what} (${spec.key}): a name is there twice`);
      return [...(value as string[])];
    }
  }
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** The scenario an eval or an arena run plays (an arena's from its level or drill), or null. */
export function scenarioOf(d: RunDescription, catalog: EvalCatalog = evalCatalog()): EvalCatalog["scenarios"][number] | null {
  const id = d.kind === "eval" ? d.scenario : d.kind === "arena" ? catalog.arena.find((a) => a.name === d.arena)?.scenario : null;
  return id ? (catalog.scenarios.find((s) => s.id === id) ?? null) : null;
}

/** The bots an eval's scenario plays with: the first bot's name and a team's others named after it (src/eval/agents/team.ts). */
export function evalBots(d: RunDescription, catalog: EvalCatalog = evalCatalog()): string[] {
  const n = scenarioOf(d, catalog)?.teamOf ?? 1;
  return [d.botName, ...Array.from({ length: n - 1 }, (_, i) => mateName(d.botName, i + 1))];
}

/** The bots of any run: an agent's as named, an eval's from its scenario. */
export const botsOf = (d: RunDescription, catalog?: EvalCatalog): string[] => (d.kind === "agent" ? [...d.bots] : evalBots(d, catalog));

/**
 * A request's description checked value by value against RUN_OPTIONS, with the keys it leaves out at
 * their defaults for its kind. A key the description does not know is refused and not repeated (ctl1: a
 * guessed secret came back as "[hidden]"); a value outside its set is refused naming the field; a key of
 * another kind is taken only at its default (a description is kept whole in a run's label).
 */
export function checkRun(raw: unknown, ctx: RunContext, o: { agentChecks?: boolean } = {}): RunDescription {
  if (!isRecord(raw)) throw new RunRequestError("a run is described by an object");
  const unknown = Object.keys(raw).filter((k) => !SPEC.has(k as RunKey));
  if (unknown.length > 0) throw new RunRequestError(`${unknown.length} key${unknown.length === 1 ? "" : "s"} of the request ${unknown.length === 1 ? "is" : "are"} no option of a run`);
  const kind = Object.hasOwn(raw, "kind") ? raw.kind : "agent";
  if (typeof kind !== "string" || !(RUN_KINDS as readonly string[]).includes(kind)) throw new RunRequestError(`Kind (kind) is one of: ${RUN_KINDS.join(", ")}`);
  const k = kind as RunKind;
  // fw3: an eval says where it plays; one that does not say (every description before fw3, a preset's, a
  // label's read back) names a pool server, as before.
  const own = k === "eval" && raw.world === "new";
  for (const spec of RUN_OPTIONS) if (spec.required && !Object.hasOwn(raw, spec.key) && !(own && spec.key === "server")) throw new RunRequestError(`${spec.key} is needed: ${spec.help}`);
  const out: Record<string, unknown> = { ...defaultDescription(k) };
  if (k === "eval" && !Object.hasOwn(raw, "world")) out.world = "server";
  if (own) {
    if (Object.hasOwn(raw, "server") && raw.server !== 0 && raw.server !== null) throw new RunRequestError("Server (server): an eval in a new world names no pool server (the supervisor makes its server); leave it out, or choose World: a pool server's world");
    out.server = 0;
  }
  for (const spec of RUN_OPTIONS) {
    if (spec.key === "kind" || !Object.hasOwn(raw, spec.key) || (own && spec.key === "server")) continue;
    if (!ofKind(spec, k)) {
      if (!same(raw[spec.key], defaultOf(spec, k))) throw new RunRequestError(`${spec.label} (${spec.key}) is no option of ${k === "agent" ? "an agent's" : `an ${k}`} run`);
      continue;
    }
    out[spec.key] = checkValue(spec, raw[spec.key], ctx);
  }
  const d = out as unknown as RunDescription;
  const catalog = catalogOf(ctx);
  if (k === "agent") {
    // Bots as the server takes them: at most its players.
    if (d.bots.length < 1) throw new RunRequestError("Bots: at least one name");
    if (d.bots.length > ctx.maxPlayers) throw new RunRequestError(`Bots: the server allows ${ctx.maxPlayers} players`);
    const bots = new Set(d.bots.map((b) => b.toLowerCase()));
    if (d.teammates.some((t) => bots.has(t.toLowerCase()))) throw new RunRequestError("Teammates elsewhere: a bot of this run is not a teammate elsewhere");
  } else {
    if (k === "eval" && d.scenario === "") throw new RunRequestError("Scenario (scenario) is needed: choose one of the eval's registry");
    if (k === "arena" && d.arena === "") throw new RunRequestError("Level or drill (arena) is needed: choose one of the arena's");
    const scenario = scenarioOf(d, catalog);
    if (!scenario) throw new RunRequestError("Scenario (scenario) is a scenario of the eval's registry (npm run eval -- --list)");
    const agent = catalog.agents.find((a) => a.name === d.evalAgent);
    if (scenario.teamOf && !agent?.teams) throw new RunRequestError(`Agent (evalAgent): ${scenario.id} is a team's scenario (${scenario.teamOf} bots); only ${catalog.agents.filter((a) => a.teams).map((a) => a.name).join(" and ")} run a team`);
    // Each later run starts 512 blocks east of the one before (src/eval/cli.ts originOf): the last run's origin too is within the border.
    if (k === "eval" && d.origin && Number(d.origin.split(",")[0]) + (d.runs - 1) * 512 > WORLD_LIMIT) throw new RunRequestError(`Origin (origin): with ${d.runs} runs the last starts at x ${Number(d.origin.split(",")[0]) + (d.runs - 1) * 512}, past the world's border (${WORLD_LIMIT.toLocaleString("en-GB")})`);
    if ((scenario.teamOf ?? 1) > ctx.maxPlayers) throw new RunRequestError(`Scenario (scenario): its ${scenario.teamOf} bots are more than the server's ${ctx.maxPlayers} players`);
    if (own) {
      if (d.record) throw new RunRequestError("Record this run (record): ServerReplay records on a pool server; an eval in a new world is not recorded (choose World: a pool server's world to record)");
      // One container, one server: a whole run's world is its own, so each start is one run.
      if (scenario.wholeRun && d.runs > 1) throw new RunRequestError(`Runs (runs): ${scenario.id} is a whole run, and each needs a world of its own: one run per start in a new world (start it again for the next)`);
      if (scenario.wholeRun && d.origin) throw new RunRequestError(`Origin (origin): ${scenario.id} is a whole run in a world of its own: the bot starts at the world's spawn, as a player does`);
    }
  }
  // Sub-agents: the bots count among the agents at once; with all of them taken none can start.
  const b = botsOf(d, catalog).length;
  if (d.multiagent && b >= d.maxAgents) {
    throw new RunRequestError(`Sub-agents: ${b} bot${b === 1 ? "" : "s"} and at most ${d.maxAgents} agents at once leave no room for a sub-agent; raise Agents at once or turn sub-agents off`);
  }
  // The build aids act only with build-assist (src/core/vanilla.ts): other than their defaults they would mean nothing.
  const aids: RunKey[] = ["buildPlace", "buildPlaceRadius", "buildSupply", "buildSetState", "join"];
  if (d.vanilla !== "build-assist" && aids.some((key) => d[key] !== SPEC.get(key)?.default)) {
    throw new RunRequestError("The build aids (placing, radius, materials, block states, sub-agents' join) act only with Vanilla mode build-assist");
  }
  if (o.agentChecks !== false) agentChecks(d, ctx);
  return d;
}

/** A value as its variable holds it: on or off for a switch, names joined by commas. */
function asVariable(spec: OptionSpec, value: unknown): string {
  if (spec.type === "boolean") return value ? "on" : "off";
  if (spec.type === "names") return (value as string[]).join(",");
  return String(value);
}

/**
 * The variables a run gets, made from the description: only these names, only checked values, only the
 * run's kind's, and every one of them, whatever its value (ctl2's review, point 1: an option left out
 * would be .env's or the dashboard's settings file's).
 */
export function runVariables(d: RunDescription): Array<{ name: string; value: string }> {
  return RUN_OPTIONS.filter((spec) => spec.variable && (ofKind(spec, d.kind) || spec.sentEmptyFor?.includes(d.kind))).map((spec) => ({
    name: spec.variable as string,
    // An option of another kind that its runs still read (the owners, the team): sent empty, so that .env's decides nothing (ctl3's review, point 11).
    // fw3: an eval in a world of its own names no server: MC_SERVER goes empty, so that .env's names none either.
    value: ofKind(spec, d.kind) ? (spec.key === "server" && ownWorld(d) ? "" : asVariable(spec, d[spec.key])) : ""
  }));
}

/** bmod1: the build services' models a launch chose, for Programs.ensureBuildServices. */
export function serviceModelsOf(d: Pick<RunDescription, "designModel" | "designProvider" | "layoutModel" | "layoutProvider">): { design: ServiceModel; layout: ServiceModel } {
  const provider = (v: string): ServiceModel["provider"] => (v === "openai" || v === "anthropic" ? v : "");
  return { design: { provider: provider(d.designProvider), model: d.designModel }, layout: { provider: provider(d.layoutProvider), model: d.layoutModel } };
}

/** bmod1: the models chosen for the build services, as the review says them ("" where none was chosen). */
function serviceModelsSaid(d: Pick<RunDescription, "designModel" | "designProvider" | "layoutModel" | "layoutProvider">): string {
  const one = (provider: string, model: string): string => (provider || model ? [provider, model || "pipeline/.env's model"].filter(Boolean).join(" ") : "pipeline/.env's");
  if (!d.designModel && !d.designProvider && !d.layoutModel && !d.layoutProvider) return " Their models: pipeline/.env's.";
  return ` Design model: ${one(d.designProvider, d.designModel)}; layout model: ${one(d.layoutProvider, d.layoutModel)} (a service that answers already keeps its own).`;
}

/** The variable an agent serves the planner's world API by (src/build/packageTools.ts). */
export const WORLD_API_VARIABLE = "AGENT_WORLD_API_PORT";

/**
 * ctl6: the build services' addresses for an agent's run that builds, as `npm run up` gives them to its agent
 * (src/up.ts): the design service, the planner, and the port the agent's own bot serves the planner's world API on
 * (the box publishes it; the planner this supervisor starts for the run reads its world there). No other run gets
 * them: .env's decide for it, as before.
 */
export function buildServiceVariables(d: RunDescription, worldApiPort: number = DEFAULT_WORLD_API_PORT): Array<{ name: string; value: string }> {
  if (!needsBuildServices(d)) return [];
  return [
    { name: "PIPELINE_V1_URL", value: BUILD_SERVICE_URLS.v1 },
    { name: "PIPELINE_PLANNER_URL", value: BUILD_SERVICE_URLS.planner },
    { name: WORLD_API_VARIABLE, value: String(worldApiPort) }
  ];
}

const outArgument = (d: RunDescription): string => `--out=${d.out ? `runs/${d.out}` : "runs"}`;

/**
 * The arguments after the kind's entry, each a whole word, `--flag=value`, so a value is never read as a
 * flag. An agent's from the description's flags; an eval's as src/eval/cli.ts takes them; an arena's as
 * src/eval/arena/cli.ts takes them: its level or drill first, then the agent as two words (the arena adds
 * `--agent brain` unless it finds the word `--agent`; the name is one of the eval's closed set), then the
 * eval's own options, which it passes on.
 */
export function runArguments(d: RunDescription): string[] {
  if (d.kind === "eval" || d.kind === "arena") {
    const common = [`--runs=${d.runs}`, outArgument(d), ...(d.evalPerception ? [`--perception=${d.evalPerception}`] : [])];
    if (d.kind === "eval") return [`--scenario=${d.scenario}`, `--agent=${d.evalAgent}`, ...(d.origin ? [`--origin=${d.origin}`] : []), ...common];
    return [d.arena, "--agent", d.evalAgent, ...common];
  }
  const args: string[] = [];
  for (const spec of RUN_OPTIONS) {
    if (!spec.flag || !ofKind(spec, "agent")) continue;
    const value = d[spec.key];
    if (spec.type === "boolean") {
      if (value === spec.flagWhen) args.push(spec.flag);
    } else if (spec.type === "names") {
      for (const name of value as string[]) args.push(`${spec.flag}=${name}`);
    } else if (spec.key === "out") {
      args.push(outArgument(d));
    } else if (value !== null && value !== "") {
      args.push(`${spec.flag}=${String(value)}`);
    }
  }
  return args;
}

/** The agent's entry in the box's image, started directly: no shell, no npm (which builds a shell line). */
export const AGENT_ENTRY: readonly string[] = ["node", "--import", "tsx", "src/brain/cli.ts"];
/** Each kind's entry: `npm run agent`, `npm run eval` and `npm run arena` as package.json names them, without npm. */
export const ENTRIES: Readonly<Record<RunKind, readonly string[]>> = {
  agent: AGENT_ENTRY,
  eval: ["node", "--import", "tsx", "src/eval/cli.ts"],
  arena: ["node", "--import", "tsx", "src/eval/arena/cli.ts"]
};
/** The npm script a person would run for each kind. */
const SCRIPT: Readonly<Record<RunKind, string>> = { agent: "agent", eval: "eval", arena: "arena" };

/**
 * The characters a word of a shown command may hold: what Windows PowerShell 5.1 and PowerShell 7 pass
 * to npm, npm to cmd and on to the script as written when it is in single quotes (checked against
 * PowerShell itself: runDescription.test.ts). A double quote, `$`, `%`, `!`, `^`, `&`, `|`, a backtick,
 * a quote, brackets or a newline is not among them: 5.1 splits a word at a double quote, cmd and npm
 * read the others.
 */
const SHELL_SAFE = /^[A-Za-z0-9 _.,:/=+@-]*$/;

/** A word in single quotes for PowerShell (5.1 and 7); only for words of SHELL_SAFE, which hold no quote. */
const psWord = (word: string): string => `'${word}'`;

export interface MadeRun {
  kind: RunKind;
  /** What the container runs before the arguments. */
  entry: string[];
  /** The arguments, after the entry. */
  args: string[];
  /** The variables, every option's of the kind, in the order of the description; then the build services' addresses (ctl6) where the run gets them. */
  env: Array<{ name: string; value: string }>;
  /** The same run on this PC as a PowerShell line (5.1 and 7), or null when none is exact. */
  command: string | null;
  /** The same run in the box: `npm run box -- -e NAME=value ... npm run <script> -- ...`, or null likewise. */
  boxCommand: string | null;
  /** Why no command is shown, or null. */
  noCommand: string | null;
  /** More than one bot: a team in one process. */
  team: boolean;
  /** What the numbers come to on this server. */
  agentsLine: string;
  what: string;
  money: string | null;
  before: string[];
}

export function agentsLine(d: RunDescription, maxPlayers: number, bots: readonly string[] = botsOf(d)): string {
  const b = bots.length;
  const named = d.kind === "agent" ? `${b} bot${b === 1 ? "" : "s"}` : `${b} bot${b === 1 ? "" : "s"} (${bots.join(", ")})`;
  if (!d.multiagent) return `${named}, no sub-agents (BRAIN_MULTIAGENT=off is sent); the server allows ${maxPlayers} players, its owner's among them.`;
  const room = Math.max(0, Math.min(d.maxAgents, maxPlayers) - b);
  const cut = d.maxAgents > maxPlayers ? ` (Agents at once is ${d.maxAgents}, but the server holds ${maxPlayers})` : "";
  return `${named} plus up to ${room} sub-agent${room === 1 ? "" : "s"} at once${cut}; the server allows ${maxPlayers} players, its owner's among them.`;
}

/**
 * The PowerShell lines for a made run, when they are exact. A variable set to '' is removed by
 * PowerShell, after which the run would read .env's: an empty value is written as one space, which
 * every reader of these variables trims to nothing (the test holds that), so the run sees what an
 * empty value means and .env does not fill it. Words outside SHELL_SAFE: no line, and why.
 */
export function commandLines(args: readonly string[], env: ReadonlyArray<{ name: string; value: string }>, script = "agent"): { command: string | null; boxCommand: string | null; noCommand: string | null } {
  const words = [...args, ...env.map((e) => e.value)];
  if (!words.every((w) => SHELL_SAFE.test(w))) {
    return { command: null, boxCommand: null, noCommand: "A value holds a character (a quote, $, %, !, a bracket, a newline ...) that PowerShell 5.1, cmd or npm would change on the way, so no command line is shown: the variables and the arguments above are exact." };
  }
  const run = `npm run ${script} -- ${args.map(psWord).join(" ")}`;
  const command = `${env.map((e) => `$env:${e.name}=${psWord(e.value === "" ? " " : e.value)}`).join("; ")}; ${run}`;
  const boxCommand = `npm run box -- ${env.map((e) => `-e ${psWord(`${e.name}=${e.value}`)}`).join(" ")} ${run}`;
  return { command, boxCommand, noCommand: null };
}

const thousands = (n: number): string => n.toLocaleString("en-GB");

/** What a run is, in a line. */
export function whatOf(d: RunDescription, catalog: EvalCatalog = evalCatalog()): string {
  if (d.kind === "agent") return `${d.bots.length > 1 ? "team" : "agent"} ${d.bots.join(", ")}${d.goal ? `: ${d.goal.length > 160 ? `${d.goal.slice(0, 160)}…` : d.goal}` : ""}`;
  const runs = `${d.runs} run${d.runs === 1 ? "" : "s"}`;
  if (d.kind === "arena") return `arena ${d.arena} (${scenarioOf(d, catalog)?.id ?? "?"}) with the agent ${d.evalAgent}, ${runs}`;
  return `eval ${d.scenario} with the agent ${d.evalAgent}, ${runs}${ownWorld(d) ? ", in a new world" : ""}`;
}

/**
 * What an eval is to the owner's money (src/control/evalUsage.ts): its calls go to the owner's ledger as
 * kind "eval" and the budget's limit does not stop them; what bounds them is the scenario's own limits
 * of time and calls, per run. An agent run: null (the budget's limit holds for it).
 */
export function moneyLine(d: RunDescription, catalog: EvalCatalog = evalCatalog()): string | null {
  if (d.kind === "agent") return null;
  const s = scenarioOf(d, catalog);
  const agent = catalog.agents.find((a) => a.name === d.evalAgent);
  if (!s) return null;
  const per = `${s.id} allows ${durationText(s.maxSeconds)}${s.maxCalls !== null ? ` and ${thousands(s.maxCalls)} model calls` : ", with no limit of calls of its own"} per run`;
  const all = d.runs > 1 ? `; ${d.runs} runs: up to ${durationText(s.maxSeconds * d.runs)}${s.maxCalls !== null ? ` and ${thousands(s.maxCalls * d.runs)} calls` : ""}` : "";
  // What is true for each agent (ctl3's review, point 5): the brain's two record their calls in the owner's ledger as an
  // eval's (src/eval/agents/brainAgent.ts, its ledger), where the budget's limit does not stop them; the others call
  // no model. The harness ends any run at the scenario's limits.
  if (agent && !agent.model) return `The agent ${agent.name} calls no model. ${per}${all}.`;
  return `Its model calls are recorded in the owner's ledger as an eval's and are not stopped by the budget's limit; the eval ends the run at the scenario's limits. ${per}${all}.`;
}

/** What happens before the container starts, in order. */
export function beforeLines(d: RunDescription, catalog: EvalCatalog = evalCatalog()): string[] {
  const out: string[] = [];
  if (d.kind !== "agent" && d.gate) out.push(`Wait for the CPU gate (3 checks in a row, 20 s apart), at most ${d.gateMinutes} minutes; cancel stops the wait.`);
  out.push(d.buildImage ? "Build the box's image from this checkout (cached when the code is unchanged)." : "Run the image as it was last built.");
  if (ownWorld(d)) {
    // fw3: no pool server, no lock of one: the supervisor makes the run's server and removes it.
    const whole = scenarioOf(d, catalog)?.wholeRun === true;
    out.push(
      `Make a server for the run (a minute or two; difficulty ${d.difficulty || "easy"}; only if one more fits into Docker's memory): ${
        whole ? "a world of a random seed that nobody has loaded. The bot joins it at the world's spawn as a player does; no command sets it down." : "a new world of the tests' seed; the run starts by command at a spot of it, as before."
      }`
    );
    out.push("Look at the box again, then start the container.");
    out.push(`Once the run's container has ended: remove the server${whole ? "; its world is kept beside the run's trace (run-NN.world)" : " and its world"}.`);
    return out;
  }
  // ctl6: before the server is looked at: the services may take a minute or two to answer.
  if (needsBuildServices(d)) out.push(`Start the build services on this PC unless they answer already (a minute or two the first time): /v1 on 127.0.0.1:8766 and the planner on 127.0.0.1:8768 in agents mode, its world read through this agent's bot. Both keep running after the run, until stopped under Services or until the supervisor ends.${serviceModelsSaid(d)}`);
  const difficulty = d.kind !== "agent" && !!d.difficulty;
  if (difficulty || d.record) {
    const what = [
      ...(difficulty ? [`set its difficulty to ${d.difficulty}`] : []),
      ...(d.record ? [`start ServerReplay's recording of the chunks ${d.recordRadius} around the block ${recordCentre(d) || "0,0"} in the overworld (named run-<its id>)`] : [])
    ];
    out.push(`Take server ${d.server}'s lock, ${what.join(" and ")} (${what.length === 1 ? "one RCON command" : "two RCON commands"}), give the lock back.`);
  }
  out.push(`Look at the box, server ${d.server} and its lock again, then start the container.`);
  if (d.record) {
    out.push("The recording is of that fixed area only: it does not follow the bot, so a bot that walks away (and an eval's later runs, each 512 blocks east) are mostly outside it. Its file grows until it is stopped.");
    out.push("Once the run's container has ended and the server's lock is free: stop the recording under the lock; ServerReplay saves it to recordings/chunks/run-<its id>/ in the server's data directory.");
  }
  return out;
}

/** The block "x,z" a run's recording is around: its own, else the eval's origin, else "" (0,0). */
export function recordCentre(d: RunDescription): string {
  return d.recordAround || (d.kind === "eval" ? d.origin : "") || "";
}

export function makeRun(d: RunDescription, maxPlayers: number, catalog: EvalCatalog = evalCatalog(), worldApiPort: number = DEFAULT_WORLD_API_PORT): MadeRun {
  const args = runArguments(d);
  const env = [...runVariables(d), ...buildServiceVariables(d, worldApiPort)];
  const lines = commandLines(args, env, SCRIPT[d.kind]);
  const boxCommand = lines.boxCommand && !d.buildImage ? lines.boxCommand.replace(/^npm run box -- /, "npm run box -- --no-build ") : lines.boxCommand;
  const bots = botsOf(d, catalog);
  return {
    kind: d.kind,
    entry: [...ENTRIES[d.kind]],
    args,
    env,
    command: lines.command,
    boxCommand,
    noCommand: lines.noCommand,
    team: bots.length > 1,
    agentsLine: agentsLine(d, maxPlayers, bots),
    what: whatOf(d, catalog),
    money: moneyLine(d, catalog),
    before: beforeLines(d, catalog)
  };
}

/**
 * The form's first values for a kind from the checkout's .env (`file`, as the file says it), where it
 * sets an option of that kind to a value the description takes; else the option's own default. The run
 * gets every value explicitly whichever it is, so .env decides only where the form starts.
 */
export function envDefaults(file: Record<string, string | undefined>, ctx: RunContext, kind: RunKind = "agent"): { defaults: RunDescription; fromEnv: string[]; problems: string[] } {
  const d = defaultDescription(kind) as unknown as Record<string, unknown>;
  const fromEnv: string[] = [];
  const problems: string[] = [];
  for (const spec of RUN_OPTIONS) {
    const name = spec.envDefault ?? spec.variable;
    if (!name || spec.key === "server" || !ofKind(spec, kind)) continue;
    const raw = (file[name] ?? "").trim();
    if (raw === "") continue;
    let value: unknown;
    if (spec.type === "boolean") value = /^(on|true|1)$/i.test(raw) ? true : /^(off|false|0)$/i.test(raw) ? false : raw;
    else if (spec.type === "number") value = /^\d+$/.test(raw) ? Number(raw) : raw;
    else if (spec.type === "names") value = raw.split(/[\s,]+/).filter(Boolean);
    else if (spec.key === "provider" || spec.type === "choice") value = raw.toLowerCase();
    else value = raw;
    try {
      d[spec.key] = checkValue(spec, value, ctx);
      fromEnv.push(name);
    } catch {
      problems.push(`${name} in .env is not a value the form takes; it starts from ${JSON.stringify(defaultOf(spec, kind))}`);
    }
  }
  return { defaults: d as unknown as RunDescription, fromEnv, problems };
}

/**
 * The agent's and the eval's own checks on what was made, so that a run they would refuse at its start
 * is refused here: the names (parseOwners, in checkValue), the sub-agents (loadSpawnSettings on the made
 * variables), the perception (parsePerception), MC_VANILLA (vanillaMode), BRAIN_CHAT (chatLineSetting,
 * with the eval's default off), BRAIN_JOIN (the eval's joinBesideParent), ARENA_GROUND (the arena's
 * groundOf takes it as sent), and the model's settings with the owners, the team and the shelter
 * (loadBrainConfig, on the made variables alone: a key's presence is said by a placeholder, never read),
 * for an agent run and for an eval whose agent is the brain's.
 */
function agentChecks(d: RunDescription, ctx: RunContext): void {
  const env: NodeJS.ProcessEnv = {};
  for (const { name, value } of runVariables(d)) env[name] = value;
  const run = (what: string, check: () => unknown): void => {
    try {
      check();
    } catch (error) {
      throw new RunRequestError(`${what}: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  run("Sub-agents", () => loadSpawnSettings(env));
  run("Vanilla mode", () => vanillaMode(env));
  if (d.kind === "agent") {
    run("Perception", () => parsePerception(d.perception));
    run("Chat lines", () => chatLineSetting(env, "on"));
  } else {
    if (d.evalPerception) run("Perception", () => parsePerception(d.evalPerception));
    run("Chat lines", () => chatLineSetting(env, "off"));
    run("Sub-agents join", () => joinBesideParent(env));
    if (d.arenaGround && groundOf({}, env) !== d.arenaGround) throw new RunRequestError("Arena ground: the arena does not take it");
    const agent = catalogOf(ctx).agents.find((a) => a.name === d.evalAgent);
    // An agent that calls no model of the Model card: its variables go to the run as they are, and say nothing.
    if (!agent?.model) return;
  }
  const provider = ctx.providers.find((p) => p.name === d.provider);
  if (!provider) throw new RunRequestError("Provider: not one this checkout knows");
  if (provider.keyVariable && !provider.keySet && (provider.builtIn ? PROVIDER_DEFAULTS[provider.name as LlmProvider].keyNeeded : true)) {
    throw new RunRequestError(`Provider: ${provider.name} needs ${provider.keyVariable} in .env, which is not set`);
  }
  const dry: NodeJS.ProcessEnv = { ...env };
  // Placeholders: the agent checks that they are set, and nothing of .env's values enters an answer.
  if (provider.keyVariable) dry[provider.keyVariable] = provider.keySet ? "set" : "";
  if (ctx.baseUrlSet) dry.BRAIN_BASE_URL = "http://set.invalid/v1";
  if (ctx.providersFile) dry.BRAIN_PROVIDERS_FILE = ctx.providersFile;
  run("Model", () => loadBrainConfig(dry));
}

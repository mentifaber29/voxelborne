// The supervisor's answers over HTTP (src/supervisor/http.ts), as the Control page reads them through
// the control service's /control/supervisor/... (pipeline/ui/src/supervisor/types.ts imports these as
// types only). Nothing here carries a value of .env or the supervisor's token.

export type ServerType = "FABRIC" | "VANILLA";
export type Difficulty = "peaceful" | "easy" | "normal" | "hard";

/** A pool server's settings, the same four for every server (the wanted ones, in the supervisor's file). */
export interface ServerSettings {
  type: ServerType;
  /** The ServerReplay mod installed (Fabric only; it records nothing until told to). */
  replay: boolean;
  /** The world's seed: used when a new world is made, never for one that exists. */
  seed: string;
  difficulty: Difficulty;
}

/** The settings a container was made with, read from it: Docker's text as it is. */
export interface RunningSettings {
  type: string;
  replay: boolean;
  seed: string;
  difficulty: string;
  /** The mods it installs (compose's MODRINTH_PROJECTS), "slug:version". */
  mods: string[];
}

/**
 * A server's lock (src/server/lock.ts): who holds it, never its token. What the lock files say: a
 * process in the box's containers can write that directory, so "free" means no file says otherwise.
 * unreadable: the lock's place holds something that is not a lock file (a stop or a restart then
 * needs force).
 */
export interface LockView {
  state: "free" | "held" | "dead" | "unreadable";
  /** What holds it ("eval z1-dragon-from-nothing/brain, 1 run(s)"). */
  job: string | null;
  pid: number | null;
  /** The holder's machine (the PC, or the box). */
  host: string | null;
  cwd: string | null;
  since: string | null;
  /** Why a lock counts as dead. */
  reason: string | null;
  /** One line, as servers:status says it. */
  text: string;
}

/**
 * absent: no container; stopped: a container that does not run; starting, healthy, unhealthy:
 * Docker's health check; running: up without a health check yet; out-of-memory: up, but its log
 * has an OutOfMemoryError since it started (no player gets in; Docker still says healthy).
 */
export type ServerPhase = "absent" | "stopped" | "starting" | "healthy" | "unhealthy" | "running" | "out-of-memory";

/** reset (stage 6): the server stopped, its world moved aside as world.prev, started again with a new world from the seed. */
export type ServerAction = "start" | "stop" | "apply" | "reset";

export interface ActionResult {
  action: ServerAction;
  ok: boolean;
  message: string;
  /** ISO time it ended. */
  at: string;
}

/** A variable of compose.yaml that a container was made with another value of (src/server/dockerPool.ts). */
export interface VariableChange {
  name: string;
  /** The container's value and compose's; null for a variable the container does not have, and both null when `hidden`. */
  from: string | null;
  to: string | null;
  /** Its values are never shown (RCON_PASSWORD): only that it differs is said. */
  hidden: boolean;
}

/**
 * Whether compose would make the container again from today's compose.yaml, .env and the wanted
 * settings (src/supervisor/remake.ts): compose's own hash of them against the one it wrote on the
 * container. An image pulled anew since, which makes compose do the same, is not seen here.
 */
export interface RemakeView {
  /** compose would make it again: at the next start of a stopped container (unless `foreignWorld`: that one is started as it is), at a restart of one that runs. */
  differs: boolean;
  /** compose.yaml's variables that differ, by name; the four settings among them are in `pending` too. */
  changes: VariableChange[];
}

export interface ServerView {
  n: number;
  gamePort: number;
  rconPort: number;
  /** The container's name, or null without one. */
  container: string | null;
  phase: ServerPhase;
  /** Docker's status ("running", "exited") and health, as it says them. */
  status: string | null;
  health: string | null;
  /** The log's time of the first OutOfMemoryError since the start, or null. */
  outOfMemorySince: string | null;
  memory: { usedBytes: number | null; text: string } | null;
  cpu: string | null;
  /** The container's CPU limit in CPUs, or null without one. */
  cpuLimit: number | null;
  /** The world's directory: the container's, else this server's in the main checkout. */
  dataDir: string;
  worldExists: boolean;
  /**
   * The world before the last reset (world.prev beside it), with its directory's time: when that world
   * was last written, not when it was moved aside (a rename keeps the time). null without one. A reset
   * deletes it.
   */
  previousWorld: { modifiedAt: string } | null;
  /**
   * The container keeps its world outside the main checkout (another checkout's): never moved. A
   * start of such a stopped container is `docker start`: as it is, no setting applied. The same
   * directory written another way (`C:/...` for `C:...`) is this checkout's (ctl1d).
   */
  foreignWorld: boolean;
  lock: LockView;
  running: RunningSettings | null;
  wanted: ServerSettings;
  /** What differs between the two: what "restart to apply" would change (the seed only for a new world). */
  pending: Array<keyof ServerSettings>;
  /** What compose would do with the container; null without a container, or when it could not be told (`problems` says why). */
  remake: RemakeView | null;
  /** An action under way, or null. */
  busy: { action: ServerAction; since: string } | null;
  /** The last action's outcome, while the supervisor runs. */
  last: ActionResult | null;
  /** Stage 6: the recordings this supervisor started on it and has not seen end. */
  recordings: RecordingView[];
}

export interface PoolView {
  servers: ServerView[];
  docker: {
    memoryBytes: number;
    /** Servers that fit into Docker's memory (serverBytes each, 1.5 GiB headroom). */
    fits: number;
    /** What one server holds in Docker by the memory check (src/server/pool.ts SERVER_MEMORY_BYTES). */
    serverBytes: number;
    running: number;
  };
  /** The mods of a Fabric server, from compose.yaml's pinned list: always, and with ServerReplay only. */
  mods: { base: string[]; replay: string[] };
  /** Today's settings, from .env and compose.yaml: what a server without its own gets. */
  defaults: ServerSettings;
  settingsFile: string;
  /** What is wrong with the settings file, or with .env's values (each falls back to its default). */
  problems: string[];
  /** ISO time of this view. */
  at: string;
}

/** A chunk area recorded by ServerReplay (src/supervisor/replay.ts): chunk coordinates, not blocks. */
export interface ChunkAreaView {
  cx: number;
  cz: number;
  radius: number;
  dimension: "minecraft:overworld" | "minecraft:the_nether" | "minecraft:the_end";
}

/** A recording this supervisor started and did not see end: the page's, or a run's. */
export interface RecordingView {
  name: string;
  area: ChunkAreaView;
  since: string;
  /** The run it records, or null for the page's. */
  run: string | null;
  /**
   * recording: the server confirmed its start; unknown: its start was sent and no answer came (it may be
   * recording); stopping: its stop is due (its run ended, or its run never started); stop-failed: the server
   * answered its stop with something else, five times (stop it from the card).
   */
  state: "recording" | "unknown" | "stopping" | "stop-failed";
  /** Why its stop waits, in words ("waiting for the server's lock (in use by ...), next try at hh:mm:ss"); null when nothing waits. */
  waiting: string | null;
}

/** `replay status` as the server answered it (ctl4: asked only by a click, POST .../recordings/status). */
export interface ReplayStatusView {
  chunks: string[] | null;
  players: boolean | null;
  saving: number;
  /** When it was asked. */
  at: string;
}

/** GET /servers/<n>/recordings (stage 6): read from the disk and the supervisor's memory; it takes no lock and sends nothing. */
export interface RecordingsView {
  n: number;
  /** Fabric with ServerReplay as the container runs: false, nothing can be recorded. */
  installed: boolean;
  /** Up, healthy, with the mod: a recording can be started or stopped, the status asked. */
  usable: boolean;
  /** The last `replay status` asked from the page while this supervisor ran, with its time; null: never asked. */
  status: ReplayStatusView | null;
  /** What this supervisor started and has not seen end. */
  started: RecordingView[];
  /** The files: the directory, newest first, at most 400. */
  dir: string;
  files: Array<{ kind: "chunks" | "players"; name: string; file: string; bytes: number; modifiedAt: string }>;
  more: number;
  partial: number;
  /** All the recordings' bytes, and the disk's free bytes where they are written; null when unknown. */
  totalBytes: number | null;
  freeBytes: number | null;
  problem: string | null;
  at: string;
}

/** PUT /servers/<n>/settings. */
export interface SettingsSavedView {
  n: number;
  wanted: ServerSettings;
}

/** POST /servers/<n>/start|stop|apply: accepted, under way; GET /state shows how it ends. */
export interface ActionAccepted {
  n: number;
  action: ServerAction;
  message: string;
}

/** GET /servers/<n>/logs?lines=<1..1000>. */
export interface LogsView {
  n: number;
  container: string | null;
  lines: string[];
}

export interface SupervisorError {
  detail: string;
}

// ---- Runs (stage 4): agents and teams started in the box ----------------------------------------

/** What a run is: `npm run agent` (one bot or a team), `npm run eval`, or `npm run arena` (stage 5). */
export type RunKind = "agent" | "eval" | "arena";

/**
 * What a request describes: one run of `npm run agent` (one bot or a team of several), of `npm run eval`
 * or of `npm run arena` (src/supervisor/runDescription.ts checks every value). Every key is there for
 * every kind; a key that is not of the run's kind holds its default and goes nowhere.
 */
export interface RunDescription {
  /** What runs; a description without one (a run of stage 4) is an agent's. */
  kind: RunKind;
  /** MC_SERVER: the pool server, 1 to MAX_SERVERS (src/server/pool.ts). 0 for an eval in a world of its own (`world` "new"), which names none. */
  server: number;
  /**
   * fw3, an eval's: "new": the supervisor makes a test server for the run and removes it afterwards
   * (src/server/testServers.ts): a whole run gets a world of a random seed that nobody has loaded, kept beside
   * its trace; every other scenario a new world of the tests' seed. "server": the pool server named, in its
   * world as it is (every run before fw3; a description that does not say which is of this kind).
   */
  world: string;
  /** --bot, once each: one agent each; more than one is a team in one process. */
  bots: string[];
  /** --goal: a task to do now; "" none. */
  goal: string;
  untilEmpty: boolean;
  resume: boolean;
  director: boolean;
  /** BRAIN_PROVIDER: a provider this checkout knows. */
  provider: string;
  model: string;
  effort: string;
  plannerModel: string;
  plannerEffort: string;
  /** BRAIN_COMPACT_AT_TOKENS. */
  compactAt: number;
  multiagent: boolean;
  maxAgents: number;
  maxDepth: number;
  maxSpawns: number;
  perception: string;
  chat: string;
  vanilla: string;
  build: string;
  buildPlace: string;
  buildPlaceRadius: number;
  buildSupply: string;
  buildSetState: string;
  /**
   * bmod1: the models of the build services a launch that builds starts (Programs.ensureBuildServices): the design
   * model of /v1 (PIPELINE_DRAFT_MODEL and _PROVIDER) and the layout model of the planner (PIPELINE_PLANNER_LLM_MODEL
   * and _PROVIDER). "" is pipeline/.env's. A service that answers already keeps the model it was started with.
   */
  designModel: string;
  designProvider: string;
  layoutModel: string;
  layoutProvider: string;
  join: string;
  /** BRAIN_IDLE_SHELTER on or off. */
  shelter: boolean;
  owners: string[];
  /** BRAIN_LISTEN (12c): auto, owners or addressed. */
  listen: string;
  teammates: string[];
  /** A directory under runs/ for the traces; "" is runs/ itself. */
  out: string;
  /** Build the box's image from the checkout first, as `npm run box --` does (`--no-build` there). */
  buildImage: boolean;
  // ---- eval and arena (stage 5) ----
  /** --scenario: a scenario of the eval's registry ("" none chosen). */
  scenario: string;
  /** --agent: an agent of the eval's list. */
  evalAgent: string;
  /** npm run arena's first word: a level or a drill of the arena ("" none chosen). */
  arena: string;
  /** --runs: one after the other on the server. */
  runs: number;
  /** --origin: "x,z" whole numbers, or "" (a random spot). */
  origin: string;
  /** --perception and MC_PERCEPTION: "" is the scenario's own (else the eval's default, open). */
  evalPerception: string;
  /** EVAL_BOT_USERNAME: the first bot's name (a team's others are named after it). */
  botName: string;
  /** NETHER_START_AT: "x,y,z" or "". */
  netherStartAt: string;
  /** OCEAN_STRONGHOLD_AT: "x,z" or "". */
  oceanStrongholdAt: string;
  /** ARENA_GROUND: "", copy or natural. */
  arenaGround: string;
  /** ARENA_WATCHER: a player's name or "". */
  arenaWatcher: string;
  /** Wait for the CPU gate before the run (tools/coordinator/gate.mjs's rule). */
  gate: boolean;
  /** The gate's longest wait, in minutes; then the start fails. */
  gateMinutes: number;
  /** The server's difficulty set before the run, under its lock ("" left as it is). */
  difficulty: string;
  /** Stage 6: ServerReplay records a chunk area while the run plays (started under the lock before it, stopped after it). */
  record: boolean;
  /** The area's centre, "x,z" in blocks; "" the eval's origin, else 0,0. */
  recordAround: string;
  /** Chunks around the centre, 1 to 8. */
  recordRadius: number;
}

export type RunKey = keyof RunDescription;

/** The parts of the Launch form. */
export type OptionCard = "kind" | "server" | "bots" | "task" | "eval" | "model" | "subagents" | "behaviour" | "before" | "run";

/** One option of a run: where it goes, what it may be, and what it does. */
export interface OptionSpec {
  key: RunKey;
  card: OptionCard;
  label: string;
  /** One line: what it does. */
  help: string;
  type: "number" | "boolean" | "text" | "choice" | "names";
  /** `npm run agent`'s flag (written `--flag=value`, or `--flag` alone for a boolean). */
  flag?: string;
  /** The variable the run gets (`-e NAME=value`), always, whatever its value: what the form shows is what runs. */
  variable?: string;
  /** Where the form's first value comes from in the checkout's .env, for an option sent as a flag (the bots: MC_USERNAME). */
  envDefault?: string;
  default: number | boolean | string | string[] | null;
  /** The kinds of run it is an option of; absent: every kind. */
  kinds?: readonly RunKind[];
  /** A default of its own for a kind (BRAIN_CHAT is off for an eval). */
  kindDefaults?: Partial<Record<RunKind, number | boolean | string | string[]>>;
  /** A boolean flag is written when the value is this one. */
  flagWhen?: boolean;
  min?: number;
  max?: number;
  /** The closed set; "providers": this checkout's; "scenarios", "agents", "arena": the eval's, read from its code ("" among them: none chosen). */
  choices?: readonly string[] | "providers" | "scenarios" | "agents" | "arena";
  /** What each choice means, where its word does not say it. */
  choiceLabels?: Readonly<Record<string, string>>;
  /** A text's or a name's pattern (a regular expression's source). */
  pattern?: string;
  /** The pattern in words, for a refusal. */
  patternText?: string;
  maxLength?: number;
  /** A text that may not be empty has 1. */
  minLength?: number;
  minItems?: number;
  maxItems?: number;
  /** The field means something only when another has this value (the page shows it only then). */
  /** bmod1: `not`, the field shows while the other has any value but this one. */
  when?: { key: RunKey; is?: string | boolean; not?: string | boolean };
  /** Not the agent's: an option of the run itself. */
  runOnly?: boolean;
  /** Kinds it is no option of, whose runs still get its variable, empty (an eval's loadBrainConfig reads BRAIN_OWNERS and BRAIN_TEAM). */
  sentEmptyFor?: readonly RunKind[];
  /** A request must give it (the server); every other option has its default. */
  required?: boolean;
  /**
   * ctl6: a line the page writes in red under the field while its value is one of `values` (for a run of `kinds`;
   * absent: every kind): what that choice starts or costs beyond the run itself.
   */
  warn?: { values: readonly string[]; kinds?: readonly RunKind[]; text: string };
}

/** A provider this checkout knows: a built-in one or an entry of llm-providers.json. */
export interface ProviderView {
  name: string;
  builtIn: boolean;
  /** Its model when none is given (null: one must be given). */
  model: string | null;
  /** The name of the variable of its key in .env (never the key), or null for a server without one. */
  keyVariable: string | null;
  /** Whether .env sets that variable (its value is never read into an answer). */
  keySet: boolean;
  /** A custom entry's API format. */
  format: string | null;
}

/** A scenario of the eval's registry, as it says itself (src/supervisor/evalCatalog.ts). */
export interface EvalScenarioView {
  id: string;
  title: string;
  /** Its id up to the first dash: "z1", "f1", "bw6". */
  family: string;
  /** Its limit of time per run, in seconds. */
  maxSeconds: number;
  /** Its limit of model calls per run, or null (it ends at its time). */
  maxCalls: number | null;
  maxTokens: number | null;
  /** A team's scenario: this many bots in one run; null for one bot. */
  teamOf: number | null;
  /** Written for sub-agents (src/eval/scenarios/spawn.ts): run with Sub-agents on and off. */
  subAgents: boolean;
  /** A building scenario: the only ones whose builds may use the aids of build-assist. */
  building: boolean;
  /** A death ends the run, except one the owner allows in the End with no means against the crystals (19h4, src/eval/allowedDeath.ts). */
  stopOnDeath: boolean;
  /** It runs to the end of its time and succeeds if the bot never died. */
  survive: boolean;
  /** The perception it was written for, or null (the eval's default, open). */
  perception: string | null;
  /** fw3: a whole run from nothing (the scenario's `freshWorld`): in a world of its own the bot joins as a player does, one run per world. */
  wholeRun: boolean;
}

/** An agent of the eval's list. */
export interface EvalAgentView {
  name: string;
  description: string;
  /** Runs a team's scenario. */
  teams: boolean;
  /** Its model is the Model card's (BRAIN_PROVIDER and the rest). */
  model: boolean;
}

/** A level or a drill of the arena, and the scenario `npm run arena -- <name>` runs. */
export interface EvalArenaView {
  name: string;
  kind: "level" | "drill" | "water drill";
  scenario: string;
}

/** GET /runs/options: what the Launch form is made from. */
export interface RunOptionsView {
  options: OptionSpec[];
  /** The agent's first values (stage 4); `byKind` has each kind's. */
  defaults: RunDescription;
  byKind: Record<RunKind, RunDescription>;
  /** The eval's scenarios, agents and the arena, read from this checkout's code. */
  catalog: { scenarios: EvalScenarioView[]; agents: EvalAgentView[]; arena: EvalArenaView[] };
  providers: ProviderView[];
  /** compose.yaml's MAX_PLAYERS. */
  maxPlayers: number;
  /** The checkout the box's image is built from and whose .env the run reads. */
  checkout: string;
  /** That checkout has a .env (the box mounts it; without one no run starts). */
  envFile: boolean;
  /** The image a run gets: the checkout's own, as npm run box names it. */
  image: string;
  /** What is wrong with the providers file, or with a value of .env the form could not start from. */
  problems: string[];
  /** The options whose first value the checkout's .env gave (their variables' names). */
  fromEnv: string[];
}

/** POST /runs/preview: what a description makes, without starting anything. */
export interface RunPreview {
  kind: RunKind;
  /** What the container runs before the arguments: node --import tsx and the kind's entry. */
  entry: string[];
  args: string[];
  env: Array<{ name: string; value: string }>;
  /** The same run on this PC, a PowerShell line right for 5.1 and 7, or null when none is exact (why: `noCommand`). */
  command: string | null;
  /** The same run in the box: npm run box -- -e ... npm run agent -- ..., or null likewise. */
  boxCommand: string | null;
  /** Why no command line is shown, or null. */
  noCommand: string | null;
  team: boolean;
  /** "2 bots plus up to 6 sub-agents at once; the server allows 8 players, its owner's among them." */
  agentsLine: string;
  /** What the run is, in a line ("eval z1-dragon-from-nothing with the agent brain, 1 run"). */
  what: string;
  /** What the run is to the owner's money: an eval's calls and its scenario's limits; null for an agent (the budget's limit holds). */
  money: string | null;
  /** What happens before the container starts, in order (the CPU gate, the image's build, the difficulty). */
  before: string[];
}

/**
 * starting: taken, the image building or the container being made; running; stopping; ended; failed:
 * it never started (a start that failed or was cancelled, or a container made but never started).
 */
export type RunState = "starting" | "running" | "stopping" | "ended" | "failed";

export type RunAction = "start" | "stop" | "remove" | "cancel" | "clear-lock";

/** An eval or an arena run: its own (from its description) or another's (from its command). */
export interface EvalRunView {
  scenario: string;
  agent: string;
  /** The arena's level or drill, for npm run arena. */
  arena: string | null;
  runs: number;
  /** The scenario's limits per run, from the registry. */
  maxSeconds: number | null;
  maxCalls: number | null;
}

export interface RunView {
  /** The supervisor's id (12 hex digits) for its own runs; "c-" and the container's first 12 for another's. */
  id: string;
  /** The container's name, or null before it exists. */
  container: string | null;
  /** Started by this supervisor (its own id in the labels); another's is stopped or removed only with force. */
  ours: boolean;
  /** Who asked: the paired browser's label for a supervisor's run; null for one of npm run box. */
  by: string | null;
  /** Started by another supervisor (another checkout or port): its id. */
  otherSupervisor: string | null;
  /** A start under way that can still be cancelled (no container yet). */
  cancellable: boolean;
  kind: "agent" | "team" | "eval" | "arena" | "other";
  /** An eval's or an arena's run: what it runs. Another's too, when its command is npm run eval or arena. */
  eval: EvalRunView | null;
  /** An eval's runs ended so far and how many there are, from its log's "run i/n" lines; null when not known. */
  progress: { done: number; of: number } | null;
  /** A start under way: what it waits for (the CPU gate, the image's build, the difficulty). */
  phase: string | null;
  /** What it is, in a line: the bots and the goal, or another's command. */
  what: string;
  /** The pool server it plays on; null when not known, and for a run in a world of its own (`ownWorld`). */
  server: number | null;
  /** fw3: a supervisor's eval in a world of its own: the test server made for it (null before it is made) and, for a whole run, its world's seed. */
  ownWorld: { testServer: number | null; seed: string | null } | null;
  bots: string[];
  goal: string | null;
  state: RunState;
  createdAt: string | null;
  startedAt: string | null;
  endedAt: string | null;
  exitCode: number | null;
  /** How it ended, in words ("exit 0", "exit 137, killed: out of memory"), or why it never started. */
  ended: string | null;
  /** The supervisor's own runs: the command line it stands for (when one is exact), and the description. */
  command: string | null;
  request: RunDescription | null;
  /** The last stop or remove the page asked for, while the supervisor runs. */
  last: { action: RunAction; ok: boolean; message: string; at: string } | null;
}

/** GET /runs. */
export interface RunsView {
  runs: RunView[];
  box: { up: boolean; problem: string | null };
  /** Starts under way, and how many may be at once. */
  starting: number;
  maxStarting: number;
  /** Ended runs of the supervisor's that are kept (their log and exit code); older ones are removed at the next start. */
  keepEnded: number;
  /**
   * Server locks a process of the box holds while no run container of the box that is, or may be, on
   * that server runs (a run killed after its grace period, or by memory): the PC reads them as held
   * for good. Each can be cleared from the page, after a question, re-checked at that moment.
   * `startClears` (ctl7): a start on that server clears it itself, so the server is free to the Launch
   * form; false for the lock of this supervisor's own step, which it tries again in the background.
   */
  boxLocks: Array<{ server: number; job: string; since: string | null; startClears: boolean }>;
  /** Stage 6: the recordings this supervisor started and has not seen end (a run's shows on its row). */
  recordings: RecordingView[];
  at: string;
}

/** POST /runs (202), /runs/<id>/stop (202), /runs/<id>/remove and /runs/<id>/cancel (200), /runs/locks/<n>/clear (200). */
export interface RunAccepted {
  id: string;
  action: RunAction;
  message: string;
}

/** GET /runs/<id>/logs?lines=<1..1000>. */
export interface RunLogsView {
  id: string;
  container: string;
  lines: string[];
}

// ---- Presets and activity (stage 5) -------------------------------------------------------------

/** A named composition of a run, and the server's settings it expects (src/supervisor/presets.ts). */
export interface PresetView {
  /** The supervisor's id for it (8 hex digits): routes name a preset by it, never by its name. */
  id: string;
  /** Its name, or null when the entry is broken and its name cannot be read. */
  name: string | null;
  /** A hash of its entry as kept: what a start was reviewed on (null for a broken entry). */
  revision: string | null;
  /** The run as saved and checked again now; null when it no longer checks or cannot be read. */
  run: RunDescription | null;
  /** The server's settings it expects (stage 3's four), or null: the server as it is. */
  server: ServerSettings | null;
  savedAt: string | null;
  /** The paired browser that saved it last. */
  by: string | null;
  /** What it starts, in a line. */
  what: string | null;
  /** Why it starts nothing now (it no longer passes a check, or the entry is broken); null when it passes. */
  problem: string | null;
  /** The entry cannot be read as a preset at all: it is kept in the file as it is and can only be deleted. */
  broken: boolean;
}

export type PresetStep = "check" | "settings" | "server" | "run";

export interface PresetStepView {
  step: PresetStep;
  /** In a plan: will, skip or blocked. While a start runs: waiting, running, done, skipped, failed, cancelled. */
  state: "will" | "skip" | "blocked" | "waiting" | "running" | "done" | "skipped" | "failed" | "cancelled";
  line: string;
}

/** GET /presets/<id>/plan: what starting it would do now, step by step; nothing is started by it. */
export interface PresetPlanView {
  /** The preset's revision and the steps as shown, in one hash: POST /presets/<id>/start {plan} carries it, and the supervisor starts nothing when its own plan then differs. */
  digest: string;
  preset: PresetView;
  steps: PresetStepView[];
  /** The run's review, as Launch shows it. */
  preview: RunPreview | null;
  /** Why it cannot start now, or null. */
  blocked: string | null;
}

/** A preset's start under way or ended, while the supervisor runs. */
export interface PresetStartView {
  id: string;
  preset: string;
  name: string;
  by: string;
  at: string;
  state: "running" | "done" | "failed" | "cancelled";
  steps: PresetStepView[];
  /** The run it started, once its start was taken. */
  runId: string | null;
  /** It can be cancelled before its next step. */
  cancellable: boolean;
}

export interface PresetsView {
  presets: PresetView[];
  /** How many may be kept. */
  max: number;
  /** The file they are kept in (the supervisor's directory). */
  file: string;
  /** What is wrong with the file; while it cannot be read, nothing is written to it. */
  problems: string[];
  /** Saving, renaming and deleting are possible (the file could be read). */
  writable: boolean;
  starts: PresetStartView[];
}

/** POST /presets, /presets/<id>/rename, /presets/<id>/delete, /presets/<id>/start, /presets/starts/<id>/cancel. */
export interface PresetAccepted {
  id: string;
  message: string;
}

/** What was done from the page (src/supervisor/activity.ts), a closed set. */
export type ActivityAction =
  | "server-start"
  | "server-stop"
  | "server-apply"
  | "server-settings"
  /** Stage 6: the world moved aside as world.prev and made new from the seed. */
  | "server-reset"
  /** A reset's end: ok or failed; `replaced`: an older world.prev was deleted (ctl4's review, point 4c). */
  | "server-reset-end"
  /** Stage 6: ServerReplay's recording started or stopped from a server's card. */
  | "recording-start"
  | "recording-stop"
  /** ServerReplay's status asked from a card (ctl4's review, point 1). */
  | "recording-status"
  /** A run's recording: started under the lock before it, ended after it. */
  | "run-recording"
  | "run-recording-end"
  | "run-start"
  | "run-cancel"
  | "run-stop"
  | "run-remove"
  | "lock-clear"
  // What happens after a start's 202 (ctl3's review, point 3): the gate, the build, the difficulty, the container, the run's end.
  | "run-gate"
  | "run-build"
  /** ctl6: the build services (/v1, the planner) looked at and started before the container of an agent's run that builds. */
  | "run-services"
  | "run-difficulty"
  /** fw3: the test server of a run in a world of its own made, and removed after the run (its world kept). */
  | "run-server"
  | "run-server-end"
  | "run-container"
  | "run-ended"
  | "preset-save"
  | "preset-rename"
  | "preset-delete"
  | "preset-start"
  | "preset-cancel"
  /** A preset's start that ended: done, failed at a step, or cancelled. */
  | "preset-ended"
  | "browser-pair"
  | "browser-unpair"
  | "browser-forget"
  /** A browser's refused requests past the rate bound, collapsed into one line with their count. */
  | "refused-requests"
  /** Stage 7: the box started or stopped from the page (or by npm run hub at the supervisor's start), and the end of that start or stop. */
  | "box-start"
  | "box-stop"
  | "box-ended"
  /** Stage 7: a program of this checkout started or stopped from the page (programs.ts), and its end. */
  | "program-start"
  | "program-stop"
  | "program-ended";

/** One line of the activity: only values the supervisor made or checked. */
export interface ActivityLine {
  /** When it happened; for a line that collapsed repeats, the last of them. */
  at: string;
  /** The paired browser ("browser-3"), or "this PC" for npm run supervisor:pair. */
  by: string;
  action: ActivityAction;
  /** On what: a server's number, a run's id, a preset's name and the supervisor's id for it, a browser's label; each checked. */
  server: number | null;
  run: string | null;
  preset: string | null;
  presetId: string | null;
  /** A rename: the preset's name before it. */
  previous: string | null;
  /** A save that replaced a preset of the same name. */
  replaced: boolean;
  browser: string | null;
  /** A run's kind, for a start. */
  kind: RunKind | null;
  /** ok: taken or done; refused: a check said no (4xx); failed: an error (5xx); cancelled: stopped from the page or by the supervisor's end. */
  outcome: "ok" | "refused" | "failed" | "cancelled";
  status: number;
  forced: boolean;
  /** Done as a step of a preset's start: the preset's name. */
  via: string | null;
  /** How many times it came, one after the other (a refused request repeated is one line). */
  count: number;
  /** A run's end: its exit code. */
  exit: number | null;
  /** Stage 7: the program a line is about (programs.ts), or null. */
  program: ProgramId | null;
}

/** GET /activity?skip=k: newest first, a page of lines after the newest k. */
export interface ActivityView {
  lines: ActivityLine[];
  /** How many lines are kept; older ones are dropped. */
  max: number;
  /** Lines skipped from the newest, and how many a page holds. */
  skip: number;
  page: number;
  /** Lines the file holds now that pass the check. */
  total: number;
  /** Why the file could not be read or written, or null. */
  problem: string | null;
}

// ---- stage 7: the box, the programs of this checkout, maintenance -----------------------------------

/** One container of the box's compose project (compose.agent.yaml): the box itself or its dashboard. */
export interface BoxContainerView {
  /** compose's service: "box" or "dashboard". */
  service: "box" | "dashboard";
  name: string;
  running: boolean;
  /** Docker's health ("healthy", "starting", "unhealthy") or null when the container has no check. */
  health: string | null;
  status: string;
  startedAt: string | null;
  /** The image it runs, as Docker names it. */
  image: string | null;
  /** The checkout compose started it from (its project's working directory label). */
  checkout: string | null;
}

/** A run container that runs in the box now (a stop of the box cuts its network). */
export interface BoxRunView {
  /** The run's id as Running gives it. */
  id: string;
  /** Its container's name, as Docker gave it; null for a start that has none yet. */
  container: string | null;
  state: "starting" | "running" | "stopping";
  ours: boolean;
  what: string;
  server: number | null;
}

/** GET /box: the box as Docker says it, and what the supervisor does to it. */
export interface BoxView {
  /** up: the box and its dashboard run; partly: one of them; down: neither. */
  state: "up" | "partly" | "down";
  /** Docker said the containers without an error: only then is Start offered (ctl5's review, point 1). */
  known: boolean;
  containers: BoxContainerView[];
  /** The image this checkout's box would run (box.ts imageFor, or BOX_IMAGE), whether Docker has it (null: not known), and the one the box runs now. */
  image: { name: string; present: boolean | null; running: string | null };
  /** The checkout the running box was started from, and whether it is this supervisor's (a Stop from here stops another checkout's box too). */
  startedFrom: string | null;
  ownCheckout: boolean | null;
  /** This checkout's .env is a file: box:up, and the page's Start, refuse without it. */
  envFile: boolean;
  /** Runs whose container runs in the box. */
  runs: BoxRunView[];
  /** Server locks held by a process of the box (its hostname): a stop of the box cuts that job off. */
  locks: Array<{ server: number; job: string }>;
  /** What the supervisor does to the box now. */
  busy: "starting" | "stopping" | null;
  /** The last start or stop from the page (or by npm run hub), while the supervisor runs. */
  last: { action: "start" | "stop"; ok: boolean; message: string; at: string; by: string } | null;
  /** The dashboard's address on this PC (BOX_CONTROL_PORT). */
  dashboardUrl: string;
  /** The commands the page's Start and Stop stand for. */
  commands: { up: string; down: string };
  /** Why Docker could not be asked, or null. */
  problem: string | null;
  at: string;
}

/** POST /box/start and /box/stop (202). */
export interface BoxAccepted {
  action: "start" | "stop";
  accepted: true;
  message: string;
}

/** GET /box/logs. */
export interface BoxLogsView {
  lines: string[];
  at: string;
}

/** The programs of this checkout the supervisor can start (programs.ts PROGRAMS): a closed list. */
export type ProgramId = "test-body" | "test-shards" | "inference" | "planner" | "world-api" | "admin" | "pipeline-setup" | "stats-backfill";
export type ProgramGroup = "check" | "service" | "setup" | "maintenance";

/** A program's arguments, each from a closed set (programs.ts checkArgs); a program takes only its own. */
export interface ProgramArgs {
  /** test:body, world-api, admin: a pool server's number. */
  server?: number;
  /** test:shards: the pool servers to spread over, each 1 to MAX_SERVERS (src/server/pool.ts). */
  servers?: number[];
  /** admin: real or hut. */
  drafter?: "real" | "hut";
  /** admin: placement open for this long at its start (0 starts it shut). */
  arm?: 0 | 600 | 3600;
  /** pipeline:setup: the dashboard's page not built. */
  skipUi?: boolean;
  /** pipeline:setup: pipeline/.env's models when it writes one. */
  provider?: "openai" | "anthropic";
  /**
   * planner (ctl6): through what it reads the world. observer: the World API's bot on 8767 (its card, the default);
   * agent: the bot of the agent that builds, on the box's world API port, as npm run up starts it (a launch with Build tools).
   */
  world?: "observer" | "agent";
  /** inference, planner (bmod1): the model it is started with (absent: pipeline/.env's); the design model for /v1, the layout model for the planner. */
  model?: string;
  /** inference, planner (bmod1): that model's provider (absent: pipeline/.env's). */
  modelProvider?: "openai" | "anthropic";
}

/** What a check printed, counted (never its text). */
export interface CheckProgress {
  /** Tests passed and failed so far, as the tool's reporter printed them. */
  passed: number;
  failed: number;
  /** test:shards: files done, and files with no result or killed at their limit. */
  files: number;
  broken: number;
  /** test:shards: its log directory under runs/ ("itest_<time>"), or null. */
  logDir: string | null;
  /** The tool's own summary was seen (the run is over, whatever its exit code). */
  summary: boolean;
}

/** One start of a program by this supervisor. */
export interface ProgramRunView {
  /** 8 hex digits, the supervisor's. */
  id: string;
  program: ProgramId;
  args: ProgramArgs;
  /** The command it stands for. */
  command: string;
  by: string;
  at: string;
  pid: number | null;
  state: "running" | "stopping" | "ended";
  exit: number | null;
  signal: string | null;
  endedAt: string | null;
  /** Ended by a stop from the page (or by the supervisor's end). */
  stopped: boolean;
  /** A stop that did not end it (it can be asked again), or null. */
  stopProblem: string | null;
  /** A server whose lock the supervisor holds for it (world-api, admin), or null. */
  holds: number | null;
  /** Lines kept in memory now; the whole output (bounded) is in `file`. */
  lines: number;
  file: string;
  progress: CheckProgress | null;
  /** Why it did not start (the program could not be started at all), or null. */
  failed: string | null;
}

/** bmod1: a build service's model as a launch chose it; "" for pipeline/.env's. */
export interface ServiceModel {
  provider: "" | "openai" | "anthropic";
  model: string;
}

/** A program as the page shows it. */
export interface ProgramView {
  id: ProgramId;
  group: ProgramGroup;
  title: string;
  /** What it does, in a sentence (read from its source, ctl5.md). */
  about: string;
  /** The command a person would run on this PC. */
  command: string;
  /** Its port on 127.0.0.1, and whether something listens there now (a service); null for a program without one. */
  port: { port: number; answers: boolean } | null;
  /** The latest start of this supervisor's, running or ended. */
  run: ProgramRunView | null;
  /** Why it cannot start now (whatever its arguments), or null. */
  blocked: string | null;
  /** It asks first (pipeline:setup: it installs from the network and writes into the checkout). */
  asks: boolean;
  /** The world API: the server its observer is on now, or null. */
  observing: number | null;
}

/** GET /programs. */
export interface ProgramsView {
  programs: ProgramView[];
  /** bmod1: the models pipeline/.env names (a service started with no model of its own takes these); "" where it names none. */
  models: { design: { provider: string; model: string }; layout: { provider: string; model: string } };
  /** What `npm run up` puts together and why the page gives its pieces instead (ctl5.md). */
  up: { command: string; why: string };
  /** The pool's servers as a check needs them: up, and whether their lock is free. */
  servers: Array<{ n: number; up: boolean; lock: "free" | "held" | "unreadable"; holder: string | null; observable: boolean }>;
  at: string;
}

/** GET /programs/<run>/output. */
export interface ProgramOutputView {
  id: string;
  program: ProgramId;
  lines: string[];
  /** Lines dropped from memory before these (the file keeps more). */
  dropped: number;
  file: string;
  at: string;
}

/** POST /programs/<id>/start and /programs/<id>/stop. */
export interface ProgramAccepted {
  program: ProgramId;
  run: string;
  message: string;
}

/** GET /maintenance: the run statistics' store (npm run stats). */
export interface MaintenanceView {
  /** The store's file, or null when it is switched off. */
  file: string | null;
  exists: boolean;
  runs: number;
  /** Lines of the file that could not be read. */
  unread: number;
  /** The folder a backfill reads: this checkout's runs/. */
  runsDir: string;
  backfill: ProgramRunView | null;
  /** The counts the last backfill printed. */
  outcome: { added: number; updated: number; same: number; skipped: number; failed: number; total: number } | null;
  problem: string | null;
  at: string;
}

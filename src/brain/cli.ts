// The agent outside the eval harness, on whatever the server holds, with persistent memory
// (BRAIN_MEMORY_DIR), a queue of tasks and plans that last. It stays connected between tasks.
//   npm run agent -- [--goal "<task>"] [--until-empty] [--director]   start the agent
//   npm run agent -- --add "<task>" [--urgent] [--by name]              give a running (or stopped) agent a task
//   npm run agent -- --list | --cancel <number or id>
//   npm run agent -- --bot Alex --bot Sam [--owner Ada]                    two agents, a team, in one process
//   npm run agent -- --add "<task>" --team [--by Ada]                       a task for whichever agent of the team is free
import { randomUUID } from "node:crypto";
import path from "node:path";
import { parseArgs } from "node:util";
import { Body } from "../body/body";
import { PERCEPTION_ENV, parsePerception, resolvePerception, setPerception } from "../body/perception";

/** Outside the benchmark the agent sees as before 5g unless told otherwise. */
const AGENT_DEFAULT_PERCEPTION = "open";
import { describeServer, loadEvalConfig } from "../eval/config";
import { ServerBusyError, ServerLock, seatBeside, type ServerSeat } from "../server/lock";
import { AgentSeats } from "../server/agentSeats";
import { TownManagers, townManagersSetting, watchStarter } from "./town/managers";
import { connectBot, disconnect } from "../eval/runner";
import { agentTrace, flushTraces, timestampForPath } from "../eval/trace";
import { TaskAgent, type IdleRoutine, type TaskAgentOptions } from "./agent";
import { brainBody } from "./brainBody";
import { OWNER_LIMITS, ownerLimitWords } from "./loop";
import { plannerTaskTools } from "../build/packageTools";
import { AGENT_BUILD_DEFAULT, BUILD_OFF_JOIN_LINE, BUILD_SWITCH_HOW, buildClosed, buildToolsSetting } from "../build/agentTools";
import { red } from "../core/red";
import { nodeRefusal } from "../core/runtime";
import { attributedTo } from "../control/budget";
import { ROUTER_ENV, announcing, chatRulingsOn, describeRoute } from "./router";
import { routerClient, taskRouterFor } from "./routerClient";
import { loadBrainConfig, memoryRoot, parseListenMode, parseOwners } from "./config";
import type { ListenMode } from "./talk/desk";
import { alongside, idleRoutine, wanderRoutine } from "./idle";
import { cosmeticsSetting } from "../body/cosmetics";
import { brainClient } from "./llm/clients";
import { MemoryStore } from "./memory/store";
import { describeGathered, gatherHelpers } from "./memory/helpersFile";
import { describeKeptWorld, keepSitesOfWorld, sitesFileOf, type KeptWorld } from "./memory/sitesFile";
import { keepPlansIn } from "../build/ownPlans";
import { bringProfiles, describeEntered, enterWorld, homeBeforeJoin, noteWorldAge, serverName, type BroughtProfile, type Entered } from "./memory/worlds";
import { tellProcessWorld, waitWorldSeen, worldSeenOf } from "../core/worldSeen";
import { describeQueue } from "./tasks/describe";
import { TaskQueue, isOpen } from "./tasks/queue";
import { TaskStore } from "./tasks/store";
import { TeamBoard, describeBoard } from "./team/board";
import { cliHive } from "./spawn/cliHive";
import { AGENT_SPAWN_DEFAULTS, DEFAULT_BOT_NAME, describeSpawnSettings, loadSpawnSettings, type SpawnSettings } from "./spawn/settings";
import { Control } from "../control/wire";
import { CHAT_ENV, chatLineSetting, chatLinesElsewhere, describeChatLineSetting, recentChatLines, type ChatLineSetting } from "./talk/chatLine";
import { PERSONALITY_ENV, describePersonality, personalitySetting, setPersonality } from "./personality";
import { STUCK_ENV, describeStuck, setStuck, stuckSetting } from "../core/stuck";
import { PLAYER_HITS_ENV, playerHitsSetting } from "./talk/hits";
import { recordOverlay } from "../overlay/recorder";
import { traceBodyNotes } from "./bodyNotes";

const USAGE = `Usage: npm run agent -- [--bot <name>]... [--goal "<task>"] [--owner <player>]... [--listen auto|owners|addressed] [--teammate <bot>]... [--until-empty] [--beside] [--director] [--no-shelter] [--multiagent [--max-agents n] [--max-depth n] [--max-spawns n]] [--perception open|vanilla] [--out dir]
       npm run agent -- --resume [...]
       npm run agent -- --add "<task>" [--urgent] [--by <name>] [--bot <name> | --team]
       npm run agent -- --list [--bot <name>]
       npm run agent -- --cancel <number, id or board id> [--by <name>] [--bot <name>]

Starting the agent (no --add, --list or --cancel):
  --goal         a task to do now. With one bot it goes first in its queue, as an urgent one; a
                 normal task that was under way is set aside and goes on from its plan afterwards
                 (nothing is abandoned). With several bots it goes onto the team's board, where the
                 first agent that is free takes it
  --until-empty  end when the queue has nothing left; without it the agent stays connected and
                 waits for tasks (no model calls while it waits) until Ctrl-C
  --beside       join a server that another agent process holds, as one more agent beside it (a
                 town's site managers are a process each; the first one starts the others so). It
                 takes no lock of its own while that agent runs. Never beside an eval or a test run
  --resume       also put tasks that a limit or an error stopped back in the queue; ends at once
                 when nothing is open
  --director     one context per milestone instead of one context per task
  --no-shelter   while waiting, stand where it is at night with only the reflexes (as
                 BRAIN_IDLE_SHELTER=off); by default it digs in at dusk (three down, a block over the
                 head, away from water) and comes out in the morning
  --owner        a player who may give the agent tasks and orders in the game's chat (repeat it
                 for several; added to BRAIN_OWNERS). With an owner named, only the named may;
                 without one every player on the server is an owner. In chat an owner can give a
                 task, ask where the agent is, what it does and what is in its queue, and say come
                 here, follow me, wait, give me <item>
  --listen       which of an owner's public lines the agent hears (as BRAIN_LISTEN): auto (the
                 default) hears every line of an owner while only owners and agents are online,
                 and needs its name (or a whisper, or a reply) once anyone else is there (with no
                 owner named: once a second player is there); owners
                 always hears them; addressed always needs its name. Other players always need its
                 name, a whisper or a reply
  --bot          the bot's name (default MC_USERNAME, else ${DEFAULT_BOT_NAME}). Repeat it to run several
                 agents, a team, in this one process (one server, one lock): each its own bot,
                 brain, queue, plans and journal; together the world's memory and the team's board.
                 A task for the team (--add --team, or an owner's "one of you ..." in chat) is taken
                 by the first agent that is free; teammates may ask each other for information and
                 items, never give each other tasks or orders
  --teammate     another agent of the team that runs elsewhere (repeat it; added to BRAIN_TEAM)
  --multiagent   an agent may start sub-agents for parts of its task (as BRAIN_MULTIAGENT=on): each
                 a bot of its own that joins this server as a new player, with its own task, plan,
                 queue, journal and trace, reporting back when it ends; whether a task is split is
                 the planning step's decision. On by default; BRAIN_MULTIAGENT=off turns it off
  --max-agents   agents in the game at once, roots and sub-agents (BRAIN_MAX_AGENTS, default 5, at most 16;
                 BRAIN_AGENT_NAMES gives the sub-agents names, by default the ones with a profile)
  --max-depth    how deep sub-agents go: a root is 0 (BRAIN_MAX_DEPTH, default 2)
  --max-spawns   spawns one task may make in all (BRAIN_MAX_SPAWNS_PER_TASK, default 4)
  --out          directory for the traces (default "runs"; one per bot)
  --perception   what the agent may perceive: open (default here: through walls;
                 open:radius=48,walls=off) or vanilla (in sight only, hearing, F3). Wins over
                 MC_PERCEPTION

The queue, for an agent that runs or not (no server connection, no lock):
  --add          add a task, normal (in turn) or --urgent (puts a normal task that runs aside)
  --team         with --add: onto the team's board (board.json), for whichever agent is free
  --by           who adds or cancels, free text (default "cli"); with --team, who hears the end
  --list         every task with its state: waiting, running, set aside, stopped, done, cancelled;
                 and the team's board
  --cancel       take a task off by its number in --list or its id; a running one is stopped; a
                 board id (b1, b2, ...) takes it off the board, and its claimer stops it

The bot joins as MC_USERNAME (default ${DEFAULT_BOT_NAME}) on MC_SERVER's server (default 1) and keeps its world
state. In BRAIN_MEMORY_DIR (default memory/), one directory per world (world-<hashed seed>, told by
what the game sends a player: the seed's hash and the world's age; worlds.json says which server had
which world last): the places and chests its agents share (places.json, places.md to read them);
each bot's own knowledge.md (what it learned, by topic; you may edit it) and profile.md (who
it is: write it yourself, it goes into every context) in agents/<bot>/; the queue (queue.<bot>.json);
one plan file per task (plans.<bot>/); the journal of its tasks (journal.<bot>.json); all written on
every change and kept across restarts. A task added while no agent runs goes to the world the server
had last; when the agent joins another world, the tasks added so come along (a task begun or given
in the game stays with its world). A running agent looks at the queue twice a second. Ctrl-C stops
it; the task under way stays running in the queue and goes on first at the next start. The agent
holds that server's lock while it runs. The helpers the agents save (functions their programs call)
are no world's: helpers.json in BRAIN_MEMORY_DIR itself, shared by every world.

MC_COSMETICS (what a watcher sees, nothing else): on (default) smooths the look the server shows
while the bot walks, has it look round while it waits, and by day with no task walks it about a few
blocks on safe flat ground; looks keeps the first two; off turns all of it off.

BRAIN_CHAT: on (default) has each agent say in public chat, in its own name and in a few
words, its plan and what each program is for, in the language its owner last spoke to it (a line in
chat, or a task typed here); off says nothing and leaves the model's tools as they were.`;

/** The agent's idle option: the routine when there is one. */
function withIdle(idle: IdleRoutine | undefined): { idle?: IdleRoutine } {
  return idle ? { idle } : {};
}

/** Waits until the chunks around the bot have arrived, at most `timeoutMs`; false when they did not. */
async function chunksLoaded(bot: Awaited<ReturnType<typeof connectBot>>, timeoutMs: number): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs);
  });
  try {
    return await Promise.race([bot.waitForChunksToLoad().then(() => true, () => false), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * What one Ctrl-C does: stop the agent, which ends its session and leaves the task open. One
 * Ctrl-C reaches this process more than once under `npm run` (the terminal's signal, then npm's
 * and tsx's forwarded copies, measured 33 ms apart), and with no listener left tsx exits the
 * process at once: the copies are taken as the same Ctrl-C. A second Ctrl-C later quits at once.
 */
export function onInterrupt(stop: () => void, now: () => number = Date.now, quit: () => void = () => process.exit(130), sameWithinMs = 1500): () => void {
  let first: number | null = null;
  return () => {
    if (first === null) {
      first = now();
      stop();
    } else if (now() - first > sameWithinMs) {
      quit();
    }
  };
}

/**
 * --resume for every agent of this process: the tasks a limit or an error stopped go back into
 * their queues. `open`: whether any queue (or the team's board) has something to do now.
 */
export function resumeQueues(queues: readonly TaskQueue[], board: TeamBoard | null): { back: number; open: boolean } {
  const back = queues.reduce((n, q) => n + q.resumeStopped(), 0);
  const open = queues.some((q) => q.list().some(isOpen)) || (board?.list().some((t) => t.state === "open" || t.state === "claimed") ?? false);
  return { back, open };
}

/**
 * --goal: for one agent, first in its queue as an urgent task; for a team, onto the team's board,
 * where the first agent that is free takes it (at the start that is any of them, at once).
 * Returns the line to print.
 */
export function placeGoal(goal: string, by: string, queues: readonly TaskQueue[], board: TeamBoard | null): string {
  if (board && queues.length > 1) {
    const { task, added } = board.post({ goal, by });
    return added ? `Goal on the team's board: ${task.goal} (${task.id}); the first agent that is free takes it.` : `Goal already on the board: ${task.goal} (${task.id}, ${task.state}).`;
  }
  const { task, added } = queues[0].add({ goal, priority: "urgent", by });
  return added ? `Goal added first: ${task.goal}` : `Goal already in the queue, now first: ${task.goal} (${task.state})`;
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      goal: { type: "string" },
      resume: { type: "boolean", default: false },
      "until-empty": { type: "boolean", default: false },
      beside: { type: "boolean", default: false },
      director: { type: "boolean", default: false },
      "no-shelter": { type: "boolean", default: false },
      owner: { type: "string", multiple: true },
      listen: { type: "string" },
      bot: { type: "string", multiple: true },
      teammate: { type: "string", multiple: true },
      team: { type: "boolean", default: false },
      add: { type: "string" },
      urgent: { type: "boolean", default: false },
      by: { type: "string", default: "cli" },
      list: { type: "boolean", default: false },
      cancel: { type: "string" },
      out: { type: "string", default: "runs" },
      multiagent: { type: "boolean", default: false },
      "max-agents": { type: "string" },
      "max-depth": { type: "string" },
      "max-spawns": { type: "string" },
      perception: { type: "string" },
      help: { type: "boolean", short: "h", default: false }
    }
  });
  if (values.help) {
    console.log(USAGE);
    return 0;
  }
  if (values.perception) {
    try {
      parsePerception(values.perception);
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      return 2;
    }
    process.env[PERCEPTION_ENV] = values.perception;
  }
  const evalConfig = loadEvalConfig();
  const bots = [...new Set(parseOwners((values.bot ?? []).join(","), "--bot"))];
  const username = bots[0] ?? ((process.env.MC_USERNAME ?? "").trim() || DEFAULT_BOT_NAME);
  // 21h: the memory is the world's (memory/worlds.ts). Before a bot has joined, the world the server had last holds the
  // queue and the board; the join finds the world and brings the open tasks along when it is another one.
  const server = serverName(evalConfig.mcHost, evalConfig.mcPort);
  const root = memoryRoot();
  const world = homeBeforeJoin(root, server);
  const queue = TaskQueue.open(root, world, username);
  const board = TeamBoard.open(root, world);
  const by = values.by ?? "cli";

  // The queue commands: one call each, whether the agent runs or not.
  if (values.add !== undefined) {
    if (values.team) {
      const { task, added } = board.post({ goal: values.add, by });
      console.log(added ? `On the team's board: ${task.goal} (${task.id}); the first agent that is free takes it.` : `Already on the board: ${task.goal} (${task.id}, ${task.state}).`);
      console.log(describeBoard(board.list(), null, new Date(), board));
      return 0;
    }
    const { task, added } = queue.add({ goal: values.add, priority: values.urgent ? "urgent" : "normal", by });
    console.log(added ? `Added: ${task.goal} (${task.priority}, id ${task.id}).` : `Already in the queue: ${task.goal} (${task.state}, ${task.priority}, id ${task.id}).`);
    console.log(describeQueue(queue.list(), new Date()));
    return 0;
  }
  if (values.list) {
    console.log(`Queue of ${username} on ${describeServer(evalConfig)} (${queue.file}):`);
    console.log(describeQueue(queue.list(), new Date()));
    if (board.list().length > 0) {
      console.log(`The team's board (${board.file}):`);
      console.log(describeBoard(board.list(), null, new Date(), board));
    }
    return 0;
  }
  if (values.cancel !== undefined && /^b\d+$/i.test(values.cancel)) {
    const task = board.cancel(values.cancel, by);
    if (!task) {
      console.error(`No open task ${values.cancel} on the team's board. --list shows it.`);
      return 2;
    }
    console.log(`Off the board: ${task.goal.replace(/[.\s]+$/, "")}${task.claimedBy ? ` (${task.claimedBy} stops it)` : ""}.`);
    return 0;
  }
  if (values.cancel !== undefined) {
    const task = queue.cancel(values.cancel, by);
    if (!task) {
      console.error(`No open task "${values.cancel}" in the queue. --list shows them.`);
      return 2;
    }
    console.log(`Cancelled: ${task.goal.replace(/[.\s]+$/, "")}${task.closePending ? " (the agent closes its plan and journal entry)" : ""}.`);
    return 0;
  }

  // Starting the agent: one per bot; a team when there is more than one of them, here or elsewhere.
  // sw2: on the PC only when that was set by hand (AGENT_RUNTIME=node); the agent's place is the box.
  const refusal = nodeRefusal(process.env);
  if (refusal) {
    console.error(red(refusal));
    return 2;
  }
  // The dashboard's settings file (w7) goes into the environment where it and the flags set nothing.
  const control = Control.prepare(process.env, { multiagent: values.multiagent, maxAgents: values["max-agents"], maxDepth: values["max-depth"], maxSpawnsPerTask: values["max-spawns"], perception: values.perception });
  const brainConfig = loadBrainConfig();
  // chat1: on by default here, where players may watch; a wrong value stops the start.
  const chat = chatLineSetting(process.env, "on");
  // chat2: every agent here is someone (a profile, the default one without a file) and chats in
  // that voice; said before any memory is opened. A wrong value stops the start.
  const personality = personalitySetting(process.env, "on");
  setPersonality(personality);
  // pvp1: a wrong value stops the start.
  playerHitsSetting(process.env, true);
  // stuck1 (src/core/stuck.ts): the stuck check, here where no limit of turns or time ends a task (lim1). stuck4: its
  // body's part acts and its model's part only watches unless BRAIN_STUCK=on.
  setStuck(stuckSetting(process.env, "body"));
  // Sub-agents are on here unless set off, five agents at once, under names with a profile (the owner, 2026-12-07);
  // whether a task is split stays the planning step's decision.
  let spawn = loadSpawnSettings(process.env, { multiagent: values.multiagent, maxAgents: values["max-agents"], maxDepth: values["max-depth"], maxSpawnsPerTask: values["max-spawns"] }, AGENT_SPAWN_DEFAULTS);
  const names = bots.length > 0 ? bots : [username];
  const elsewhere = [...new Set([...brainConfig.teammates, ...parseOwners((values.teammate ?? []).join(","), "--teammate")])].filter((n) => !names.some((b) => b.toLowerCase() === n.toLowerCase()));
  const owners = [...new Set([...brainConfig.owners, ...parseOwners((values.owner ?? []).join(","), "--owner")])];
  // The default names are nobody else's here: a bot's, a teammate's, an owner's and a site manager's own
  // name go out of the list. Said into the environment, where a town's site managers read the list they
  // deal among themselves (src/brain/town/managers.ts): every bot on the server needs a name of its own.
  if (process.env.BRAIN_AGENT_NAMES === undefined && spawn.names) {
    const others = new Set([...names, ...elsewhere, ...owners, ...(process.env.BRAIN_TOWN_MANAGER_NAMES ?? "").split(",").map((n) => n.trim())].map((n) => n.toLowerCase()));
    const free = spawn.names.filter((n) => !others.has(n.toLowerCase()));
    const { names: _all, ...rest } = spawn;
    spawn = free.length > 0 ? { ...rest, names: free } : rest;
    process.env.BRAIN_AGENT_NAMES = free.join(",");
  }
  const team = names.length + elsewhere.length > 1 ? { board, members: [...names, ...elsewhere] } : null;
  const queues = names.map((n) => TaskQueue.open(root, world, n));
  if (values.resume) {
    const { back, open } = resumeQueues(queues, team ? board : null);
    if (back > 0) console.log(`${back} stopped task${back === 1 ? "" : "s"} back in the queue${queues.length > 1 ? "s" : ""}.`);
    if (!open && values.goal === undefined) {
      const lasts = names.map((n) => {
        const last = TaskStore.open(brainConfig.memoryDir, world, n).journal.at(-1);
        return last ? ` ${n}'s last one, "${last.goal}", ended: ${last.outcome}.` : "";
      });
      console.error(`Nothing to resume: ${names.join(", ")} ${names.length === 1 ? "has" : "have"} no open task${team ? ", and the team's board none" : ""}.${lasts.join("")}`);
      return 2;
    }
  }
  let lock: ServerSeat;
  const target = { host: evalConfig.mcHost, port: evalConfig.mcPort, server: evalConfig.server };
  const job = `npm run agent (${(bots.length > 0 ? bots : [username]).join(", ")})`;
  try {
    // ct3: a town's site manager is a process of its own on the server its first manager holds.
    lock = values.beside ? seatBeside(target, job) : ServerLock.acquire(target, job);
  } catch (error) {
    if (error instanceof ServerBusyError) {
      console.error(error.message);
      console.error(`To give the agent that runs there a task: npm run agent -- --add "<task>"`);
      return 2;
    }
    throw error;
  }
  const note = lock.takeoverNote();
  if (note) console.log(note);
  // ag2: this process's agents written down beside the server's lock, and the other agent processes' read there: their
  // agents are this one's teammates while they play (src/server/agentSeats.ts).
  const seats = AgentSeats.join(target, job, names);
  // ag2: their status lines too, so that a line one of them says to nobody is no question to the agents here, and ours to them.
  seats.saidFrom(() => recentChatLines());
  chatLinesElsewhere({ said: () => seats.refresh(), heard: (from, words, now) => seats.saidAt(from, words, now) });
  // Only once this process is the agent: a refused start must not leave its goal in another agent's queue.
  if (values.goal !== undefined) console.log(placeGoal(values.goal, by, queues, team ? board : null));
  try {
    return await runAgents({
      director: values.director ?? false,
      untilEmpty: values["until-empty"] ?? false,
      shelter: brainConfig.idleShelter && !(values["no-shelter"] ?? false),
      owners,
      listen: values.listen !== undefined ? parseListenMode(values.listen, "--listen") : brainConfig.listen,
      out: values.out ?? "runs",
      evalConfig,
      brainConfig,
      names,
      team,
      home: world,
      server,
      spawn,
      chat,
      control,
      seats
    });
  } finally {
    chatLinesElsewhere(null);
    // 28c3: the seat's beat runs off the event loop: one under way ends first (2 s at most), so that its writing cannot
    // come after the entry was taken out.
    await seats.leaveAfterBeat();
    lock.release();
  }
}

interface AgentRun {
  director: boolean;
  untilEmpty: boolean;
  shelter: boolean;
  owners: string[];
  /** 12c: which of the owners' public lines the agents hear (BRAIN_LISTEN, --listen). */
  listen: ListenMode;
  out: string;
  evalConfig: ReturnType<typeof loadEvalConfig>;
  brainConfig: ReturnType<typeof loadBrainConfig>;
  /** The bots this process runs, one agent each. */
  names: string[];
  /** The team: the board and every member's name (these bots and teammates elsewhere); null for one agent alone. */
  team: { board: TeamBoard; members: string[] } | null;
  /** 21h: the world the server had last (memory/worlds.ts homeBeforeJoin), where a goal given at the start went. */
  home: string;
  /** 21h: the server's name in the memory (`<host>-<port>`). */
  server: string;
  /** Sub-agents (5h): on or off, and the limits. */
  spawn: SpawnSettings;
  /** chat1: the agents' status lines in public chat (BRAIN_CHAT), null when off. */
  chat: ChatLineSetting | null;
  /** The dashboard and the owner's budget (w7). */
  control: Control;
  /** ag2: this process's seat among the agent processes of its server; theirs are its agents' teammates. */
  seats: AgentSeats;
}

/** One agent of this process: its bot, its agent, its stores and trace. */
interface Running {
  name: string;
  bot: Awaited<ReturnType<typeof connectBot>>;
  body: Body;
  agent: TaskAgent;
  queue: TaskQueue;
  run: Promise<Awaited<ReturnType<TaskAgent["run"]>>>;
}

async function runAgents({ director, untilEmpty, shelter, owners, listen, out, evalConfig, brainConfig, names, team: given, home, server, spawn, chat, control, seats }: AgentRun): Promise<number> {
  // llm1: BRAIN_PROVIDER's client (OpenAI's as before unless set).
  const llm = control.budgeted(brainClient(brainConfig));
  const stamp = timestampForPath();
  const several = names.length > 1 || spawn.on;
  // The terminal's own time of day, not UTC: the person reading it compares it with their clock.
  const sayAs = (who: string) => (line: string): void => console.log(`[${new Date().toLocaleTimeString("en-GB", { hour12: false })}]${several ? ` ${who}:` : ""} ${line}`);
  // own1: no owner named, every player is one; a name keeps the agents to the named.
  console.log(owners.length > 0 ? `Owners (may give tasks and orders in chat): ${owners.join(", ")}; nobody else.` : "Owners: every player on the server may give tasks and orders in chat (no owner is named; BRAIN_OWNERS or --owner <player> keeps it to the named).");
  console.log(`Listening (BRAIN_LISTEN): ${listen === "auto" ? (owners.length > 0 ? "auto: every line of an owner while only owners and agents are online, else only lines to it" : "auto: every line while one player is online with the agents, else only lines to it") : listen === "owners" ? "owners: every line of an owner" : "addressed: only lines to it (its name, a whisper or a reply)"}.`);
  /** own1: agents of other processes on the server by name (a town's site managers): no owners when every player is one. */
  const elsewhereAgents = (process.env.BRAIN_TOWN_MANAGER_NAMES ?? "").split(",").map((n) => n.trim()).filter(Boolean);
  console.log(`Chat lines (the plan and each step in public chat, ${CHAT_ENV}): ${describeChatLineSetting(chat)}.`);
  console.log(`Personality (${PERSONALITY_ENV}): ${describePersonality(personalitySetting(process.env, "on"))}.`);
  console.log(`Stuck check (${STUCK_ENV}): ${describeStuck(stuckSetting(process.env, "body"))}.`);
  // pvp1: on here, where players are about (src/body/playerFoe.ts).
  const playerHits = playerHitsSetting(process.env, true);
  console.log(`Players' hits (${PLAYER_HITS_ENV}): ${playerHits ? "on: a player's hit is struck back once and answered in chat; a player whose hits come thick is fought as a foe for five minutes" : "off: a player's hit is nothing to the agent"}.`);
  // sw1: the whole building part is off unless switched on by hand (designs cost real money); said in red while it is off.
  const building = buildToolsSetting(process.env, AGENT_BUILD_DEFAULT);
  if (building === "off") console.log(red(`Building (BRAIN_BUILD): off. The agent has no build tools and does not start a building task; it says so in the game's chat. Designs are made by a large model and cost real money, so building is switched on by hand: ${BUILD_SWITCH_HOW}.`));
  else console.log(`Building (BRAIN_BUILD): ${building === "on" ? "on, the build tools for every task" : "auto, the build tools for a task that is about building"}; design service ${(process.env.PIPELINE_V1_URL ?? "").trim() || "none (PIPELINE_V1_URL is not set: no designs of its own, structures of the library only)"}, planner ${(process.env.PIPELINE_PLANNER_URL ?? "").trim() || "none (PIPELINE_PLANNER_URL is not set: no settlements)"}.`);
  // 21h: the first bot joins before anything opens the memory: the world it sees is the memory's directory (memory/worlds.ts),
  // the server's old directory sorted out and the open tasks of the world it had before brought along. The others join below.
  const first = await connectBot({ ...evalConfig, botUsername: names[0]! });
  let entered: Entered;
  try {
    entered = enterWorld(brainConfig.memoryDir, server, await waitWorldSeen(first, 10000));
    console.log(describeEntered(entered, brainConfig.memoryDir));
  } catch (error) {
    await disconnect(first);
    throw error;
  }
  const world = entered.key;
  // eyes1b: the build tools name a settlement's world by this key (the hashed seed is the same on every pool server of one MC_SEED).
  tellProcessWorld(world);
  // 21h (the coordinator's word on question 2): an owner's profile of these bots follows them into a world where they have none.
  let profiles: BroughtProfile[] = [];
  try {
    profiles = bringProfiles(brainConfig.memoryDir, entered, names);
    for (const p of profiles) console.log(`The profile of ${p.bot} came along from ${p.from}: it had none in ${world}.`);
  } catch (error) {
    console.log(`The bots' profiles could not be brought into ${world} (${error instanceof Error ? error.message : String(error)}); each has what that world has.`);
  }
  // 21h2 (the owner's word): the helpers are no world's. Those still in the worlds' own directories (saved before 21h2) go into
  // the root's helpers.json once, which every world shares (memory/helpersFile.ts); each store opened below would do it too.
  try {
    const gathered = gatherHelpers(brainConfig.memoryDir);
    if (gathered) console.log(describeGathered(gathered, brainConfig.memoryDir));
  } catch (error) {
    console.log(`The helpers in the worlds' own directories could not be gathered now (${error instanceof Error ? error.message : String(error)}); the next opening of the memory tries again.`);
  }
  // site2 (memory/sitesFile.ts, the owner's word): the ground kept clear is the world's: the buildings, roads and walls the
  // agents named before come back before any agent starts, and every change from now on is written into the world's sites.json.
  let keptWorld: KeptWorld | null = null;
  try {
    keptWorld = keepSitesOfWorld(brainConfig.memoryDir, world);
    console.log(describeKeptWorld(keptWorld));
    // site5: the plans of the agents' own builds beside it (src/build/ownPlans.ts), so that build_take_down knows yesterday's house.
    keepPlansIn(path.join(path.dirname(keptWorld.file), "builds"));
  } catch (error) {
    console.log(red(`The ground kept clear could not be read from ${sitesFileOf(brainConfig.memoryDir, world)} (${error instanceof Error ? error.message : String(error)}): no building of before is known to this process, and nothing is stored.`));
  }
  // 21h: the world's age kept in its record while the agents play, so a world made new from the same seed reads younger.
  const keepAge = setInterval(() => noteWorldAge(brainConfig.memoryDir, world, worldSeenOf(first).age), 60_000);
  keepAge.unref();
  const team = given ? { board: TeamBoard.open(brainConfig.memoryDir, world), members: given.members } : null;
  if (team) console.log(`Team: ${team.members.join(", ")}; the team's board in ${team.board.file}.`);
  // With the mode off nothing of 5h is made: the agents are as before.
  const hive = spawn.on ? cliHive({ settings: spawn, config: evalConfig, memoryDir: brainConfig.memoryDir, world, out, stamp, say: (who, line) => sayAs(who)(line), perception: resolvePerception({ env: process.env, fallback: AGENT_DEFAULT_PERCEPTION }).perception, control }) : null;
  if (hive) console.log(describeSpawnSettings(spawn));
  // ag2: the sub-agents in the game, for the other agent processes of the server: agents to them, never players.
  if (hive) seats.helpersFrom(() => hive.subAgents().filter((s) => s.state !== "ended").map((s) => s.name));
  const beside = seats.mates();
  console.log(`Agents beside on this server (ag2: teammates while they play, whenever they join): ${beside.length > 0 ? beside.join(", ") : "none now"}.`);
  // lim1: what ends a task now, said once; red when it is nothing but the task's own finish.
  const limitWords = ownerLimitWords(control.budget.settings().budget);
  console.log(limitWords.none ? red(limitWords.line) : limitWords.line);
  // llm4: the planning step's model as its client names it ("<provider>:<model>"), so a model name with ":" (a local server's qwen3:32b) stays whole.
  await control.start({ server: describeServer(evalConfig), address: { host: evalConfig.mcHost, port: evalConfig.mcPort, pool: evalConfig.server }, label: `npm run agent: ${names.join(", ")}`, world, spawn, models: [llm.name, ...(hive ? [`${brainConfig.provider}:${brainConfig.plannerModel}`] : [])], hive, board: team ? { source: team.board, team: team.members } : null });
  const makeAgent = (options: TaskAgentOptions): TaskAgent => (hive ? hive.root(options) : new TaskAgent(options));
  // w10: one router for the process's tasks, its sub-agents' parts included; its calls count as planning in the budget.
  const router = taskRouterFor(process.env, "model", llm, (client, own) => (own ? control.budgeted(client, { kind: "planning", who: "task router" }) : attributedTo(client, { kind: "planning", who: "task router" })));
  console.log(`Task router (${ROUTER_ENV}): ${router.model !== "rules" ? `${router.model} chooses each task's tool groups and task modes` : "off, the goal's words decide (rules)"}.`);
  // chat2: the voice's short calls (a line the agents' code writes, put into their own words) go to
  // the router's small model when one is named, else to the working model; counted as the agents'.
  const small = routerClient(process.env);
  const chatRulings = chatRulingsOn(process.env, "model");
  const voiceLlm = small ? control.budgeted(small, { kind: "agent", who: "chat voice" }) : null;
  const running: Running[] = [];
  let interrupted = false;
  // ct4: the site managers started here are told to stop with this process's own agents, not after
  // them (run ct4-1: the first manager's agents took 39 s to end, the second manager built on
  // meanwhile and was never told).
  let stoppingOthers: Promise<void> | null = null;
  let stopOthers: () => Promise<void> = () => Promise.resolve();
  const interrupt = onInterrupt(() => {
    interrupted = true;
    console.log("Stopping... (Ctrl-C again to quit at once)");
    for (const r of running) r.agent.stop("stopped by the user");
    stoppingOthers ??= stopOthers();
  });
  process.on("SIGINT", interrupt);
  // ct44: a kill and a closed terminal end the agent in order too. With no listener either one ends
  // the process on the spot, with no "exit" event: its session cut, and the server's lock left
  // behind (town3-s7: `npm run up` stopped its agent with SIGTERM while the Ctrl-C's stop ran).
  process.on("SIGTERM", interrupt);
  process.on("SIGHUP", interrupt);
  // ct3: a site manager that another agent's process started ends in order when that process is gone.
  const unwatch = watchStarter(process.env, () => {
    console.log("The process that started this site manager is gone: stopping.");
    interrupt();
  });
  // ct3: the other site managers of a town an agent of this process asks for (plan_town), as processes of their own.
  const managers = new TownManagers({
    first: names[0]!,
    maxAgents: spawn.maxAgents,
    inherit: {
      ...(owners.length > 0 ? { BRAIN_OWNERS: owners.join(",") } : {}),
      BRAIN_LISTEN: listen,
      BRAIN_MAX_DEPTH: String(spawn.maxDepth),
      BRAIN_MAX_SPAWNS_PER_TASK: String(spawn.maxSpawnsPerTask),
      MC_PERCEPTION: resolvePerception({ env: process.env, fallback: AGENT_DEFAULT_PERCEPTION }).perception.mode
    },
    places: () => {
      const bot = running[0]?.bot;
      const max = (bot?.game as { maxPlayers?: number } | undefined)?.maxPlayers;
      return bot && typeof max === "number" && max > 0 ? { max, online: Object.keys(bot.players ?? {}).length } : null;
    },
    online: () => Object.keys(running[0]?.bot?.players ?? {}),
    say: (line) => sayAs("town")(line)
  });
  stopOthers = () => managers.stop();
  try {
    for (const name of names) {
      // 6s: found again by the server and the bot's name, so a reconnect keeps all it knows.
      const memory = MemoryStore.forAgent(brainConfig.memoryDir, world, name, !!(team || hive));
      const tasks = TaskStore.open(brainConfig.memoryDir, world, name);
      const queue = TaskQueue.open(brainConfig.memoryDir, world, name);
      const tracePath = path.resolve(out, `${stamp}_agent${director ? "_director" : ""}${several ? `_${name}` : ""}.jsonl`);
      // 28c2 (docs/phases/28c2.md): queued off the event loop as an eval run's is (BRAIN_TRACE_QUEUED=off: the line), so that
      // a stall of the box's runs/ share does not hold the bot until the server kicks it.
      const traceFile = agentTrace(tracePath);
      const say = sayAs(name);
      console.log(`Agent ${name} on ${describeServer(evalConfig)}; memory, queue and plans in ${memory.dir} (its knowledge and profile in ${memory.agentDir}; the helpers of every world in ${memory.helpersFile}); trace in ${tracePath}`);
      console.log(describeQueue(queue.list(), new Date()));
      const bot = name === names[0] ? first : await connectBot({ ...evalConfig, botUsername: name });
      // The first message (a resumed one above all: what each step's check says now) is built from the
      // world as the client has it; right after joining no chunk has arrived yet.
      const loaded = await chunksLoaded(bot, 20000);
      if (!loaded) say("The chunks around the bot did not all arrive within 20 s; starting anyway.");
      const body = new Body(bot);
      // What the agent may perceive (5g): --perception (put into MC_PERCEPTION by main), MC_PERCEPTION, then open.
      setPerception(bot, resolvePerception({ env: process.env, fallback: AGENT_DEFAULT_PERCEPTION }).perception);
      const trace = (type: string, data: Record<string, unknown>): void => {
        traceFile.write(type, data);
        control.tap(name, type, data);
        if (type === "agent_task_start") say(`task: ${String(data.goal)} (${String(data.priority)}${data.state === "waiting" ? "" : `, was ${String(data.state)}`})`);
        if (type === "agent_task_end") say(`task ended: ${String(data.goal)}: ${String(data.outcome)}${data.summary ? ` - ${String(data.summary).slice(0, 200)}` : ""}`);
        if (type === "agent_task_refused") console.error(red(`${several ? `${name}: ` : ""}Building is switched off (BRAIN_BUILD=off): the task ${JSON.stringify(String(data.goal))} was not started. To switch building on, ${BUILD_SWITCH_HOW}.`));
        if (type === "agent_idle_start") say(`nothing to do; waiting (npm run agent -- --add "<task>"${team ? " [--team]" : ""})`);
        if (type === "agent_idle_end") say(`waited ${Math.round(Number(data.seconds))} s, ${String(data.llmCallsDuring)} model calls, ${String(data.deaths)} deaths`);
        if (type === "idle_shelter") say(`while waiting: ${String(data.detail)}`);
        if (type === "agent_mates") say(`teammates now: ${(data.mates as string[]).join(", ") || "none"}${(data.joined as string[]).length > 0 ? `; joined the server: ${(data.joined as string[]).join(", ")}` : ""}${(data.left as string[]).length > 0 ? `; left it: ${(data.left as string[]).join(", ")}` : ""}`);
        if (type === "talk_heard" && (data.listen || data.note)) say(`${String(data.from)}${data.owner ? " (owner)" : data.teammate ? " (teammate)" : ""}${data.whisper ? " whispers" : ""}: ${String(data.text)}`);
        if (type === "talk_said") say(`-> ${String(data.to)}${data.whisper ? " (whisper)" : ""}: ${String(data.text)}`);
        if (type === "chat_line") say(`-> chat: ${String(data.text)}`);
        if (type === "agent_order_start") say(`order from ${String(data.player)}: ${String(data.kind)}${data.item ? ` ${String(data.count ?? 1)} ${String(data.item)}` : ""}`);
        if (type === "agent_order_end") say(`order ${String(data.kind)} ended: ${String(data.status)}${data.endedBecause ? ` (${String(data.endedBecause)})` : ""}`);
        if (type === "agent_board_post") say(`board: ${String(data.id)} ${data.added ? "posted" : "was there already"}: ${String(data.goal)}`);
        if (type === "agent_board_claim") say(`board: took ${String(data.id)}: ${String(data.goal)}`);
        if (type === "agent_board_share") say(`board: shared ${String(data.id)} (a part of ${String(data.parent)}): ${String(data.goal)}`);
        if (type === "agent_board_end") say(`board: ${String(data.id)} ${String(data.state)}`);
        if (type === "agent_board_lost") say(`board: ${String(data.board)} is not ours any more (${String(data.why)})`);
      };
      // ov1: the HUD and what the bot is doing, as it changes, for the overlay (src/overlay/recorder.ts).
      recordOverlay(bot, trace, { t0EpochMs: traceFile.startedAt });
      // wall2 (bodyNotes.ts): the walls' notes (bunker's plan, what went up, the roof, the clicks refused), as an eval's trace has them.
      traceBodyNotes(bot, trace);
      // 21h: which world's memory this agent works with, and what its join did to the memory (memory/worlds.ts).
      trace("memory_world", { world, home, server, hashedSeed: entered.seen.hashedSeed, age: entered.seen.age, isNew: entered.isNew, previous: entered.previous, adopted: entered.adopted, movedAside: entered.movedAside, carried: entered.carried, profileFrom: profiles.find((p) => p.bot === name)?.from ?? null });
      const bodyForBrain = brainBody(body);
      const agent = makeAgent({
        // Its calls counted as its own in the owner's ledger (w9).
        llm: attributedTo(llm, { kind: "agent", who: name }),
        body: bodyForBrain,
        memory,
        tasks,
        queue,
        trace,
        cacheKey: `mc-agent-${randomUUID()}`,
        compactAtInputTokens: brainConfig.compactAtInputTokens,
        // lim1: no limit of turns, tokens or time of the code's own: the owner's budget ends a task (loop.ts OWNER_LIMITS).
        limits: OWNER_LIMITS,
        director,
        untilEmpty,
        owners,
        // own1: nobody named: every player is an owner, but for the agents (a town's other site managers are no players).
        // ag2: the agents of the other agent processes on the server too, and their sub-agents (no teammates of a sub-agent here).
        ...(owners.length === 0 ? { everyone: true, knownAgents: () => [...elsewhereAgents, ...seats.mates(), ...seats.helpers()] } : {}),
        listen,
        // chat5: a line while a tool runs is answered at once beside the work, by the task's own model; the hive's sub-agents get it as their root.
        answerBeside: true,
        // rt6, rt7: whether a public line that names no agent is spoken to the team, and whether a chat answer only
        // promised an action (and gets the second call for it), are the small model's word, not a word list's.
        // rt9: where the router is asked; BRAIN_ROUTER=rules gives the words.
        ...(chatRulings ? { teamRulings: true, judgePromises: true } : {}),
        // pvp1: a real player's hit is struck back once and told to the model; hits that come thick make a foe for some minutes (BRAIN_PLAYER_HITS).
        ...(playerHits ? { playerHits: true } : {}),
        // chat1: its plan and steps in public chat, in its own name; the hive's sub-agents get it as their root.
        chat,
        ...(voiceLlm ? { voiceLlm } : {}),
        ...(team ? { team: { board: team.board, mates: team.members.filter((m) => m.toLowerCase() !== name.toLowerCase()) } } : {}),
        // ag2: the other agent processes' agents on this server are teammates while they play, with the world's board.
        serverMates: { board: team?.board ?? TeamBoard.open(brainConfig.memoryDir, world), names: () => seats.mates() },
        // 6g: the cosmetic wander beside the shelter (MC_COSMETICS=on, the default here).
        ...withIdle(alongside(shelter ? idleRoutine(bodyForBrain, trace) : null, cosmeticsSetting().wander ? wanderRoutine(bodyForBrain, trace) : null)),
        // The build tools (w3, BRAIN_BUILD); with sub-agents on, beside the hive's (w6), as every sub-agent has them.
        // sw1: with building off (the default here) a building task is not worked at all, and says so.
        ...(buildClosed(building) ? { closedGroups: buildClosed(building)! } : {}),
        taskTools: plannerTaskTools(body, {
          setting: building,
          log: (event) => trace("build", event),
          usage: control.usageSink(),
          scope: { kind: "cli" },
          // ct3: once this agent's town is planned, its other site managers are started (each a process of its own).
          onTown: (town, asked) => managers.start({ id: town.id, name: town.name, districts: town.districts.length }, asked),
          managers: townManagersSetting(process.env)
        }),
        // w10: said on the console too, so that what a task was given is seen where the task is typed.
        ...(router ? { router: announcing(router, (task, route) => sayAs(name)(`tools for ${JSON.stringify(task.goal.length > 70 ? `${task.goal.slice(0, 67)}...` : task.goal)}: ${describeRoute(route)}`)) } : {})
      });
      control.addRoot({ name, body: bodyForBrain, tasks, queue, agent, traceFile: tracePath });
      running.push({ name, bot, body, agent, queue, run: agent.run() });
      // sw1b: with building off the first agent says so in the game once it has joined: who plays reads the chat, not this console.
      if (building === "off" && name === names[0]) void agent.announce(BUILD_OFF_JOIN_LINE);
    }
    const statuses = await Promise.all(running.map((r) => r.run));
    // ct3: this process's tasks ended and it was not stopped: the site managers it started go on
    // with their districts, and it stays as their starter until they have ended by themselves.
    if (!interrupted && managers.names.length > 0) {
      console.log(`Waiting for the site managers started here to end their work: ${managers.names.join(", ")} (Ctrl-C stops them).`);
      await managers.finished();
    }
    // Sub-agents of tasks that ended are closing; any still in the game leave now, before the totals.
    await hive?.stop("the agents ended");
    for (const [i, r] of running.entries()) {
      const used = r.agent.usage();
      const say = sayAs(r.name);
      const ended = statuses[i].ended;
      say(`Tasks ended in this run: ${ended.length === 0 ? "none" : ended.map((e) => `${e.goal} (${e.outcome})`).join("; ")}`);
      say(`LLM calls ${used.llmCalls} | tokens in ${used.inputTokens} (cached ${used.cachedInputTokens}) out ${used.outputTokens}`);
      if (r.queue.list().some(isOpen)) say(`Open in the queue:\n${describeQueue(r.queue.list().filter(isOpen), new Date())}\nnpm run agent goes on with them.`);
    }
    for (const sub of hive?.subAgents() ?? []) sayAs(sub.name)(`sub-agent of ${sub.parent} (depth ${sub.depth}) for "${sub.goal}": ${sub.outcome ?? sub.state} | LLM calls ${sub.usage.llmCalls} | tokens in ${sub.usage.inputTokens} (cached ${sub.usage.cachedInputTokens}) out ${sub.usage.outputTokens}`);
    if (team && team.board.list().some((t) => t.state === "open" || t.state === "claimed")) console.log(`Open on the team's board:\n${describeBoard(team.board.list().filter((t) => t.state === "open" || t.state === "claimed"), null, new Date(), team.board)}`);
    return interrupted ? 1 : 0;
  } finally {
    clearInterval(keepAge);
    try {
      noteWorldAge(brainConfig.memoryDir, world, worldSeenOf(first).age);
    } catch {
      // the next join reads the age again
    }
    unwatch();
    for (const r of running) r.agent.stop("the process ends");
    // ct3: the site managers started here end with this process, each in order (its builders first).
    const others = (stoppingOthers ??= managers.stop());
    await Promise.all(running.map((r) => r.run.catch(() => undefined)));
    await hive?.stop("the process ends");
    await others;
    // site2: what is still to be written of the ground kept clear (a lock that was held), once more.
    keptWorld?.close();
    keepPlansIn(null);
    for (const r of running) {
      r.body.reflexes.stop();
      await disconnect(r.bot);
    }
    // The first bot joined before its agent was made: gone with the others, or here when its agent never came.
    if (!running.some((r) => r.bot === first)) await disconnect(first);
    await control.stop();
    // 28c2: the traces' queues (the agents', the sub-agents', the processes record) in their files before the process
    // exits; what is written after this, or on an end that skips it, the exit appends (trace.ts).
    await flushTraces();
  }
}

if (require.main === module) {
  main().then(
    (code) => process.exit(code),
    (error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exit(1);
    }
  );
}

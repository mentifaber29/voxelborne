import type { BrainBody } from "./brainBody";
import { ridingFact } from "../body/mount";
import { Director, type DirectorLimits, type DirectorResult } from "./director";
import type { LlmClient } from "./llm/types";
import { Brain, type BrainResult, type LimitsGiven, type BrainUsage, type StopKind, type TraceFn } from "./loop";
import { MemoryRecorder } from "./memory/recorder";
import type { MemoryStore } from "./memory/store";
import type { Priority, QueuedTask, TaskQueue } from "./tasks/queue";
import type { TaskStore } from "./tasks/store";
import { describeQueue } from "./tasks/describe";
import { Talker } from "./talk/talker";
import type { Order } from "./talk/tools";
import { FOLLOW_LOST, followLostLine, orderProgram, orderRepeats } from "./talk/orders";
import type { HeardLine, ListenMode } from "./talk/desk";
import type { AddresseeRuler } from "./talk/addressee";
import { judgePromise, type PromiseAsk } from "./talk/promise";
import { ruleTeam, type TeamAsk } from "./talk/teamLine";
import { sameName } from "./talk/desk";
import { describeBoard, type BoardTask, type TeamBoard } from "./team/board";
import { teamContext, teamFacts, type Team } from "./team/team";
import type { ContainerSeen } from "./memory/store";
import { LockBusyError, setLockWaitMs } from "./memory/files";
import { DeathWatch } from "./deathWatch";
import type { ToolHandler } from "./toolHandler";
import { routeByRules, stepsOf, type TaskRoute, type TaskRouting } from "./router";
import { ChatLines, type ChatLineSetting } from "./talk/chatLine";
import { Voice } from "./talk/voice";
import { Lately, ago } from "./talk/lately";

/** An agent process waits this long for a shared file's lock before it tries again later (the wait blocks its event loop). */
export const AGENT_LOCK_WAIT_MS = 250;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** follow1: the least a follow's program takes before the next begins after a cut of the body's own. */
const FOLLOW_AGAIN_MS = 500;

/**
 * hole2: the most a building task's end takes down its helper blocks for, before the agent goes on to its next task or
 * waits (ct35 gives a builder that leaves the same; a round of the clean-up is a walk of up to 24 blocks and a dig a block).
 */
export const SITE_LEAVE_MS = 45_000;

/** follow1: `ms`, or less when `signal` aborts. */
function pauseUnless(signal: AbortSignal, ms: number): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const done = (): void => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done);
  });
}

/** What the agent does while it waits for a task: no model calls. Ends when `signal` aborts. */
export type IdleRoutine = (signal: AbortSignal) => Promise<void>;

export interface TaskAgentOptions {
  llm: LlmClient;
  body: BrainBody;
  memory: MemoryStore;
  tasks: TaskStore;
  queue: TaskQueue;
  trace?: TraceFn;
  /** Each task's loop gets its own key from this one. */
  cacheKey?: string;
  compactAtInputTokens?: number;
  checkIntervalMs?: number;
  /** One context per milestone (the director) instead of one context per task. */
  director?: boolean;
  limits?: LimitsGiven;
  /** With `director`: its own limits (workers, turns, tokens, time); its workers take `limits`. */
  directorLimits?: Partial<DirectorLimits>;
  /** How often the queue file is looked at, while waiting and while a task runs. Default 500 ms. */
  pollMs?: number;
  /** End when nothing is left to do, instead of waiting for the next task. */
  untilEmpty?: boolean;
  /** What to do while waiting, besides the reflexes, which always run. Default: nothing. */
  idle?: IdleRoutine;
  /**
   * Players who may give the agent tasks and orders in the game's chat. Default none: then every
   * player gets an answer at most. Talking needs a body that can speak (BrainBody.speak).
   */
  owners?: readonly string[];
  /**
   * own1: no owner is named, so every player is one (src/brain/talk/desk.ts TalkConfig.everyone): whoever is on the
   * server may give tasks and orders and be handed items. `npm run agent` sets it when nobody is named. Default off.
   */
  everyone?: boolean;
  /**
   * sw1: tool groups this agent does not work for at all (src/build/agentTools.ts buildClosed: the
   * building switch is off). A task the router gives one of them (without a router: the goal's
   * words) ends before its first turn, given up, with `summary` as why; a person who gave it, or
   * the public chat when it came from the command line, is told `chat` at once. Plain data, so that
   * a sub-agent in a worker process has it as its root does. Default none.
   */
  closedGroups?: { groups: readonly string[]; summary: string; chat: string };
  /**
   * 12c: which of an owners' public lines it hears without being named (src/brain/talk/desk.ts,
   * BRAIN_LISTEN). Default addressed, as before; the CLI passes the configured one (default auto).
   */
  listen?: ListenMode;
  /** Agents of this process that are no players to wait for (the hive's), for listen auto. */
  knownAgents?: () => readonly string[];
  /** chat4: the team's rulings on an owner's line that names a sub-agent (the hive's; src/brain/talk/addressee.ts). */
  addressees?: AddresseeRuler;
  /**
   * chat5 (src/brain/talk/beside.ts): a line of an owner while a task's tool runs is answered at once in a
   * call of the task's model beside the work, which goes on; the work is ended early (a program cut, a
   * wait woken) only when the model has to act on the line. On for `npm run agent`. Off, the default and an
   * eval run's: the line cuts a running program and is read at the task's next turn, as before chat5.
   */
  answerBeside?: boolean;
  /**
   * rt6 (src/brain/talk/teamLine.ts): whether a player's public line that names no agent is spoken to this agent's
   * team is one short call's word (the voice's small model, else the task's), asked once for the agents of the
   * process. On for `npm run agent` and, since rt9, an eval run (chatRulingsOn in router.ts: wherever the router is
   * asked). Off, the default and BRAIN_ROUTER=rules: the words (TEAM_WORDS), as before.
   */
  teamRulings?: boolean;
  /**
   * rt7 (src/brain/talk/promise.ts): whether a chat answer to an owner only promised an action, and so gets the
   * second call for the action itself, is one short call's word (the same model). On for `npm run agent` and, since
   * rt9, an eval run. Off, the default and BRAIN_ROUTER=rules: the English words ("I'll", "on my way"), as before.
   */
  judgePromises?: boolean;
  /**
   * pvp1 (src/body/playerFoe.ts, src/brain/talk/hits.ts): the body watches real players' hits: one blow is struck back,
   * a player whose hits come thick is a foe to the reflexes for some minutes, and each hit worth it is told to the model
   * as that player's line, with regard_player to overrule the body's count. On for `npm run agent` (BRAIN_PLAYER_HITS).
   * Off, the default and an eval run's: a player is nothing to the body, as before pvp1.
   */
  playerHits?: boolean;
  /** Hear and answer players at all. Default true when the body can speak. */
  talk?: boolean;
  /**
   * The agent's team (src/brain/team): the board it shares with the other agents of the world, and
   * who they are. With it the agent takes tasks from the board when it has nothing else to do,
   * renews its claims, tells the others where it is and what it does, and may hand them items.
   */
  team?: Team;
  /**
   * ag2: the agents of the other agent processes on this server now (src/server/agentSeats.ts), read anew at each
   * heartbeat: teammates while they are there, with the world's board, whether or not this agent has a team of its
   * own. `npm run agent` gives it; an eval run does not.
   */
  serverMates?: { board: TeamBoard; names: () => readonly string[] };
  /** How often the agent renews its claims and tells the board about itself. Default 5 s. */
  heartbeatMs?: number;
  /** The wait between two tries of a write whose file lock is busy. Default 250 ms (1 s after 40 tries). */
  lockRetryMs?: number;
  /**
   * When the agent's whole run ends (epoch ms), e.g. an eval's time budget: after a death, a give-up
   * is weighed against the time left until then (BrainOptions.deadline).
   */
  deadline?: number;
  /**
   * Tools beside the loop's own for each task's context (src/brain/toolHandler.ts; 5h's sub-agents); the director does not pass them on.
   * `route`: what the router gave the task (w10); null without a router, and then the goal's words decide as before.
   */
  taskTools?: (task: QueuedTask, route?: TaskRoute | null) => ToolHandler | null;
  /**
   * w10: decides each task's optional tool groups and the agents its owner asks for, in one short
   * model call before the task's first turn (src/brain/router.ts). Absent: the rules of before.
   */
  router?: TaskRouting;
  /**
   * chat1: say in public chat, in the bot's own name, the plan and what each program is for, in the
   * model's own words (BRAIN_CHAT, src/brain/talk/chatLine.ts). Needs a body that can speak; absent
   * or null, nothing is said and the tools are as before. Sub-agents of the hive get it as their root.
   */
  chat?: ChatLineSetting | null;
  /**
   * chat2: the client of the voice's short calls (src/brain/talk/voice.ts: a line the agent's code
   * writes, put into the agent's own words). Default `llm`; a small, fast model is enough.
   */
  voiceLlm?: LlmClient;
}

/** How one task's work ended, for the agent's caller. */
export interface TaskEnd {
  id: string;
  goal: string;
  /** finished, gave_up, limit, error, set_aside, cancelled, stopped */
  outcome: string;
  /** What the model's finish said; absent when it never called finish. */
  claimedSuccess?: boolean;
  summary: string;
  at: number;
}

export interface AgentStatus {
  state: "starting" | "working" | "idle" | "order" | "ended";
  /** When the agent last found nothing to do (epoch ms), null while it works. */
  idleSince: number | null;
  /** The task it works on now. */
  task: QueuedTask | null;
  /** Every task end so far, in order. */
  ended: TaskEnd[];
}

type Loop = Brain | Director;

const NO_USAGE: BrainUsage = { llmCalls: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
const add = (a: BrainUsage, b: BrainUsage): BrainUsage => ({
  llmCalls: a.llmCalls + b.llmCalls,
  inputTokens: a.inputTokens + b.inputTokens,
  cachedInputTokens: a.cachedInputTokens + b.cachedInputTokens,
  outputTokens: a.outputTokens + b.outputTokens
});

/**
 * An agent that stays: it takes the tasks of its queue one at a time, each in a context of its own
 * (a new loop, which goes on from the task's saved plan when there is one), and waits when the
 * queue is empty, connected, without calling the model, while the body's reflexes keep it alive.
 * It looks at the queue file every `pollMs`, so a task added by another process (a command, later
 * a chat line) is seen without a restart: an urgent one puts a normal task that runs aside (its plan
 * stays as saved and it goes on after), a cancelled one is stopped and closed. 28c3: those looks read
 * off the event loop (TaskQueue.looked, src/core/offLoop.ts), so a share that stalls (the box's memory
 * directory) does not hold the bot with them; a change is seen one look later. Taking the next task and
 * every write read the file at once, as before.
 */
export class TaskAgent {
  private readonly trace: TraceFn;
  private readonly recorder: MemoryRecorder;
  private readonly pollMs: number;
  private loop: Loop | null = null;
  private done: BrainUsage = NO_USAGE;
  private stopped = false;
  private wake: (() => void) | null = null;
  private loops = 0;
  private readonly current: AgentStatus = { state: "starting", idleSince: null, task: null, ended: [] };
  /** Hears and answers players; null when the agent does not talk. */
  private readonly talker: Talker | null;
  /** A quick order to carry out next, before any task. */
  private pendingOrder: Order | null = null;
  /** The order being carried out, and how to end it. */
  private runningOrder: { order: Order; controller: AbortController } | null = null;
  /** Why the running task's loop is being stopped from outside (urgent task, cancel, an order). */
  private interruption: { kind: StopKind; reason: string } | null = null;
  /** This agent's name: the bot's. */
  private readonly me: string;
  /** mem1: what happened in the last minutes (the body's reactions, the server's lines, deaths), for the facts of a chat message. */
  private readonly lately: Lately;
  /** The deaths and the clock of what they left, for every task's loop (a death during one task matters to the next). */
  private readonly deathWatch: DeathWatch;
  /** chat1: its status lines in public chat, for every task's loop; null when it says none. */
  private readonly chatLines: ChatLines | null;
  /** chat2: puts the lines its code writes for a person into its own voice; null when it does not talk. */
  private readonly voice: Voice | null;

  constructor(private readonly options: TaskAgentOptions) {
    this.trace = options.trace ?? (() => undefined);
    this.deathWatch = new DeathWatch(options.body);
    this.lately = new Lately(options.body);
    this.recorder = new MemoryRecorder(options.memory, options.body, (message) => this.trace("agent_lock_busy", { where: "memory recorder", error: message }));
    this.pollMs = options.pollMs ?? 500;
    // Its physics and reflexes run on this event loop: a lock wait must stay short (src/brain/memory/files.ts).
    setLockWaitMs(AGENT_LOCK_WAIT_MS);
    const { body, team } = options;
    this.me = body.username?.() ?? "agent";
    const talks = (options.talk ?? true) && body.speak !== undefined;
    const owners = [...(options.owners ?? [])];
    this.matesNow = this.mateNames();
    this.giveMates(this.matesNow);
    // pvp1: real players' hits watched; never an agent's (this bot, a teammate, an agent of the team or of the town).
    if (options.playerHits) body.watchPlayers?.((name) => sameName(name, this.me) || this.matesNow.some((m) => sameName(m, name)) || (options.knownAgents?.() ?? []).some((a) => sameName(a, name)));
    // chat2: who it is, read anew each time (its owner may write the file while it runs); "" when it has no profile.
    const profile = (): string => {
      try {
        return options.memory.profile();
      } catch {
        return "";
      }
    };
    this.voice = talks ? new Voice({ llm: options.voiceLlm ?? options.llm, profile, trace: this.trace, ...(options.cacheKey ? { cacheKey: options.cacheKey } : {}) }) : null;
    this.talker = talks
      ? new Talker({
          llm: options.llm,
          body,
          config: {
            botName: this.me === "agent" ? (body.username?.() ?? "") : this.me,
            owners,
            ...(options.everyone ? { everyone: true } : {}),
            // ag2: read at each line: the agents of other processes on the server come and go.
            teammates: () => this.matesNow,
            ...(body.isOnline ? { isOnline: (name: string) => body.isOnline?.(name) ?? true } : {}),
            // 12c: an owner's lines without the bot's name, as BRAIN_LISTEN says.
            ...(options.listen ? { listen: options.listen } : {}),
            ...(body.onlinePlayers ? { onlinePlayers: () => body.onlinePlayers?.() ?? [] } : {}),
            ...(options.knownAgents ? { knownAgents: options.knownAgents } : {}),
            ...(options.addressees ? { addressees: options.addressees } : {}),
            ...(options.teamRulings ? { teamRuler: { rule: (ask: TeamAsk) => ruleTeam(options.voiceLlm ?? options.llm, ask, options.cacheKey ? { cacheKey: options.cacheKey } : {}) } } : {}),
            ...(options.playerHits && body.watchPlayers ? { playerHits: true } : {})
          },
          trace: this.trace,
          ...(options.cacheKey ? { cacheKey: options.cacheKey } : {}),
          addTask: (input) => this.addTask(input),
          order: (order) => this.requestOrder(order),
          cancelTask: (which, by) => this.cancelTask(which, by),
          facts: () => this.facts(),
          ...(options.judgePromises ? { promiseJudge: (ask: PromiseAsk) => judgePromise(options.voiceLlm ?? options.llm, ask, options.cacheKey ? { cacheKey: options.cacheKey } : {}) } : {}),
          ...(team || options.serverMates ? { postTeamTask: (input: { goal: string; by: string; source?: { from: string; text: string } }) => this.postTeamTask(input), shareTask: (goal: string) => this.shareTask(goal) } : {}),
          ...(options.chat ? { ownerSaid: (text: string) => options.chat?.language.note(text), ownerWords: () => options.chat?.language.words() ?? null } : {}),
          profile,
          ...(this.voice ? { voice: this.voice } : {})
        })
      : null;
    const speak = body.speak;
    this.chatLines =
      options.chat && speak
        ? new ChatLines({ name: this.me, setting: options.chat, speak: (text) => speak(null, text), trace: this.trace, voice: () => profile() !== "" })
        : null;
  }

  /** Whether `name` is someone this agent tells things: an owner (own1: any player when none is named) or a teammate. */
  private speaksWith(name: string, mates: readonly string[]): boolean {
    return (this.options.everyone === true && !sameName(name, this.me)) || (this.options.owners ?? []).concat(mates).some((n) => sameName(n, name));
  }

  /** The teammates as last read (ag2: the team's own and the agents beside it on the server), without this agent. */
  private matesNow: string[] = [];

  /** The teammates now: the team's own and (ag2) the other agent processes' agents on the server, without this agent. */
  private mateNames(): string[] {
    const all = [...(this.options.team?.mates ?? []), ...(this.options.serverMates?.names() ?? [])].filter((m) => !sameName(m, this.me));
    return all.filter((m, i) => all.findIndex((n) => sameName(n, m)) === i);
  }

  /** What the body is told of the teammates: whom it may hand items to, whose logs are no foreign player's. */
  private giveMates(mates: readonly string[]): void {
    const { body } = this.options;
    // Items go to owners and teammates only, whatever a program asks; own1: to anyone when every player is an owner.
    body.allowGiveTo?.(this.options.everyone ? null : [...(this.options.owners ?? []), ...mates]);
    // 20f4: the teammates are no foreign players to the body's "some wood" rule (src/body/legLogs.ts).
    body.setTeammates?.([...mates]);
  }

  /** ag2: the teammates read anew; a change is told to the body and the trace. */
  private syncMates(): void {
    if (!this.options.serverMates) return;
    const now = this.mateNames();
    const before = this.matesNow;
    const joined = now.filter((m) => !before.some((n) => sameName(n, m)));
    const left = before.filter((m) => !now.some((n) => sameName(n, m)));
    if (joined.length === 0 && left.length === 0) return;
    this.matesNow = now;
    this.giveMates(now);
    this.trace("agent_mates", { mates: now, joined, left });
  }

  /** The team without this agent in its list of mates; null without a teammate (ag2: an agent alone on its server). */
  private get team(): Team | null {
    const board = this.options.team?.board ?? this.options.serverMates?.board;
    if (!board) return null;
    if (!this.options.serverMates) return { board, mates: (this.options.team?.mates ?? []).filter((m) => !sameName(m, this.me)) };
    return this.matesNow.length > 0 ? { board, mates: [...this.matesNow] } : null;
  }

  /** An owner's task for the team (chat, or --add --team): onto the board; a free agent takes it. */
  postTeamTask(input: { goal: string; by: string; source?: { from: string; text: string } }): { id: string; goal: string; added: boolean; state: string; claimedBy?: string } {
    const team = this.team;
    if (!team) throw new Error("this agent has no team");
    const { task, added } = team.board.post({ goal: input.goal, by: input.by, for: input.by, ...(input.source ? { source: input.source } : {}) });
    this.trace("agent_board_post", { id: task.id, goal: task.goal, by: input.by, added });
    this.wake?.();
    return { id: task.id, goal: task.goal, added, state: task.state, ...(task.claimedBy ? { claimedBy: task.claimedBy } : {}) };
  }

  /** share_task: a part of the board task being worked on, onto the board for a teammate. */
  private shareTask(goal: string): string {
    const team = this.team;
    const task = this.current.task;
    if (!team) return "error: you have no team.";
    if (!task || this.current.state !== "working") return "error: share_task is only for the task you work on.";
    if (!task.board) return `error: share_task is only for a task from the team's board; "${task.goal}" was given to you alone (by ${task.addedBy}). Do it yourself.`;
    const parent = team.board.get(task.board);
    if (parent?.parent) return `error: ${task.board} is itself a part that ${parent.for} shared; do it yourself.`;
    const { task: part, added } = team.board.post({ goal, by: this.me, for: this.me, parent: task.board });
    this.trace("agent_board_share", { id: part.id, goal: part.goal, parent: task.board, added });
    return added
      ? `Shared on the team's board as ${part.id}, a part of ${task.board}: a teammate who is free takes it, and you are told when it does and when it ends. Do the rest yourself; before you finish, check the part's result in the world.`
      : `Already on the board as ${part.id} (${part.state}${part.claimedBy ? ` by ${part.claimedBy}` : ""}): ${part.goal}.`;
  }

  /** What this agent is doing, in a few words, for its teammates. */
  private doingText(): string {
    if (this.runningOrder) return `an order from ${this.runningOrder.order.player}: ${this.runningOrder.order.kind}`;
    const task = this.current.task;
    if (task && this.current.state === "working") {
      const steps = this.options.tasks.get(task.id)?.steps ?? [];
      const at = steps.findIndex((st) => st.status !== "done");
      const step = steps.length > 0 ? `, plan step ${at === -1 ? steps.length : at + 1} of ${steps.length}${at === -1 ? "" : `: ${steps[at].title}`}` : "";
      return `the task "${task.goal.slice(0, 100)}"${task.board ? ` (${task.board})` : ""}${step}`;
    }
    return this.current.state === "ended" ? "stopped" : "waiting for a task";
  }

  /**
   * Renews this agent's claims and tells the board where it is and what it does. 28c4 (docs/phases/28c4.md): the timer's
   * beats off the event loop (TeamBoard.beat: the change written on the looks' thread under the board's lock, a beat while
   * the last is under way skipped); the agent's first and last (`atOnce`) at once, as before.
   */
  private heartbeat(atOnce = false): void {
    this.syncMates();
    const team = this.team;
    if (!team) return;
    // Tasks every member still about has tried: whoever gave them hears it was given up.
    const heard = (gaveUp: BoardTask[]): void => {
      for (const task of gaveUp) {
        this.trace("agent_board_given_up", { id: task.id, goal: task.goal, for: task.for, tried: task.tried ?? [] });
        if (this.talker && this.speaksWith(task.for, team.mates)) {
          void this.talker.report({ goal: task.goal, outcome: "gave_up", summary: `nobody else on the team could take it after ${(task.tried ?? []).join(", ")} let it go`, by: task.for }).catch((e: unknown) => this.trace("talk_report_error", { error: String(e) }));
        }
      }
    };
    try {
      const s = this.options.body.snapshot();
      const carrying = Object.fromEntries(Object.entries(s.inventory).sort((a, b) => b[1] - a[1]).slice(0, 12));
      const status = { position: { x: s.position.x, y: s.position.y, z: s.position.z }, dimension: s.dimension, health: s.health, doing: this.doingText(), carrying };
      if (atOnce) heard(team.board.heartbeat(this.me, status));
      else team.board.beat(this.me, status, heard, (why) => this.trace("agent_heartbeat_error", { error: why }));
    } catch (error) {
      this.trace("agent_heartbeat_error", { error: String(error) });
    }
  }

  /** With nothing else to do: the oldest task on the board this agent may take, into its own queue. */
  private claimFromBoard(): BoardTask | null {
    const team = this.team;
    if (!team || this.pendingOrder) return null;
    // 28c4: whether to try, from the board as last read (off the event loop); the claim reads it at once under the lock.
    if (team.board.claimable(this.me, { looked: true }).length === 0) return null;
    const claimed = team.board.claim(this.me);
    if (!claimed) return null;
    const { task } = this.options.queue.add({ goal: claimed.goal, by: claimed.for, board: claimed.id, ...(claimed.source ? { said: claimed.source.text } : {}) });
    this.trace("agent_board_claim", { id: claimed.id, goal: claimed.goal, for: claimed.for, queueId: task.id, ...(claimed.freed?.length ? { freed: claimed.freed } : {}) });
    // Whoever gave it hears who took it.
    if (this.talker && this.speaksWith(claimed.for, team.mates)) {
      void this.talker.sayCodeLine(claimed.for, `Taken from the board: ${claimed.goal.replace(/[.\s]+$/, "")} (${claimed.id}). I do it.`);
    }
    return claimed;
  }

  /** Model use over every task so far, the one running included, and the chat turns. */
  usage(): BrainUsage {
    return add(add(add(this.done, this.loop?.usage() ?? NO_USAGE), this.talker?.usage() ?? NO_USAGE), this.voice?.usage() ?? NO_USAGE);
  }

  status(): AgentStatus {
    return { ...this.current, ended: [...this.current.ended] };
  }

  /** Adds a task to the queue, as a command or (later) a chat line does, and wakes the agent. */
  addTask(input: { goal: string; priority?: Priority; by?: string; board?: string; said?: string }): { task: QueuedTask; added: boolean } {
    const result = this.options.queue.add(input);
    this.trace("agent_task_added", { id: result.task.id, goal: result.task.goal, priority: result.task.priority, by: result.task.addedBy, added: result.added, ...(result.task.said ? { said: result.task.said } : {}) });
    // No longer idle from this moment, for whoever reads the status next.
    if (this.current.state === "idle") this.current.idleSince = null;
    this.wake?.();
    return result;
  }

  /**
   * Ends the agent as Ctrl-C does: the running task's loop is stopped and the task stays running in
   * the queue, so the next start goes on with it from its plan.
   */
  stop(reason = "stopped by the user"): void {
    if (this.stopped) return;
    this.stopped = true;
    this.loop?.stop(reason, "stopped");
    this.runningOrder?.controller.abort(reason);
    this.wake?.();
  }

  /**
   * An owner's quick order (through the talking tools). "wait" ends an order that runs; the others
   * are carried out next, before any task: a task that runs is set aside for it and goes on after.
   */
  /**
   * cancel1 (docs/phases/cancel1.md): an owner calls a task off in chat. The queue's cancel, as `--cancel` and the
   * dashboard do: a running task is stopped by the task's watch within pollMs, a waiting one never starts. `which` is the
   * task's id, or its number in the queue as the facts show it (the open tasks), null the task being worked on.
   */
  cancelTask(which: string | null, by: string): { goal: string; running: boolean } | string {
    const queue = this.options.queue;
    const open = queue.list().filter((t) => t.state !== "done" && t.state !== "cancelled");
    const running = this.current.state === "working" ? this.current.task : null;
    const listed = (): string => (open.length === 0 ? "your queue is empty" : `your queue: ${describeQueue(open, new Date()).split("\n").join("; ")}`);
    let task: QueuedTask | undefined;
    if (which === null) {
      task = running ? open.find((t) => t.id === running.id) : undefined;
      if (!task) return `error: you work on no task now, so name the task to cancel by its id; ${listed()}.`;
    } else {
      const n = /^\d+$/.test(which) ? Number(which) : NaN;
      task = open.find((t) => t.id === which) ?? (Number.isInteger(n) && n >= 1 ? open[n - 1] : undefined);
      if (!task) return `error: no open task "${which}"; ${listed()}.`;
    }
    const cancelled = queue.cancel(task.id, by);
    if (!cancelled) return `error: the task "${task.goal}" could not be cancelled (it ended meanwhile?); ${listed()}.`;
    const isRunning = running?.id === task.id;
    this.trace("agent_task_cancel_said", { id: task.id, goal: task.goal, by, running: isRunning });
    return { goal: task.goal, running: isRunning };
  }

  requestOrder(order: Order): string | { deferred: true; text: string } {
    this.trace("agent_order_requested", { ...order });
    if (order.kind === "wait") {
      this.pendingOrder = null;
      if (this.runningOrder) {
        const was = this.runningOrder.order.kind;
        this.runningOrder.controller.abort(`${order.player} said wait`);
        return `Stopped ${was === "follow" ? "following" : was === "come" ? "coming" : "the order"}; staying where you are now.`;
      }
      return `Nothing to stop: you were not coming or following. You stay where you are${this.current.state === "working" ? " and go on with your task" : ""}.`;
    }
    // A teammate's items while a task runs: handed over from the task's own context, which goes on.
    const mate = (this.team?.mates ?? []).some((m) => sameName(m, order.player)) && !(this.options.owners ?? []).some((o) => sameName(o, order.player));
    if (mate && order.kind === "give" && this.current.state === "working" && this.loop) {
      return { deferred: true, text: `You work on a task: hand the items over with a program now, return await mc.give(${JSON.stringify(order.player)}, ${JSON.stringify(order.item ?? "")}, ${JSON.stringify(order.count ?? 1)}), then go on with your task.` };
    }
    this.pendingOrder = order;
    const what =
      order.kind === "give" ? `give ${order.player} ${order.count === "all" ? "all" : (order.count ?? 1)} ${order.item}` :
      // mount1: the seat's two orders.
      order.kind === "mount" ? `get ${order.item ? `onto the ${order.item}` : `into what ${order.player} rides`}` :
      order.kind === "dismount" ? "get off what you ride" :
      `${order.kind} ${order.kind === "follow" ? order.player : `to ${order.player}`}`;
    if (this.runningOrder) this.runningOrder.controller.abort(`a new order: ${what}`);
    if (this.current.state === "working" && this.loop) {
      this.interruption = { kind: "set_aside", reason: `set aside for ${order.player}'s order: ${what}` };
      this.trace("agent_task_interrupt", { id: this.current.task?.id ?? null, ...this.interruption });
      this.loop.stop(this.interruption.reason, "set_aside");
      return `The order runs as soon as this answer is done: ${what}. Your task is set aside meanwhile and goes on from its plan afterwards; this context ends here.`;
    }
    this.wake?.();
    return `On it: ${what}.`;
  }

  /** Lines read from the body for the facts; none when the read fails. */
  private guardedLines(read: () => string[]): string[] {
    try {
      return read();
    } catch {
      return [];
    }
  }

  /** What the agent knows about itself, for answers to players: never invented, read from the world, the plan and the queue. */
  private facts(): string {
    const { body, queue, tasks } = this.options;
    const lines: string[] = [];
    // sync1 (src/body/bodyNow.ts): what the body does now by itself, after the doing line (2026-12-07: dug in for the night
    // while it waited, the facts said "doing: nothing", and it answered "I'm not digging right now").
    let bodyNow = "";
    try {
      const o = body.observe();
      bodyNow = o.bodyNow ? ` ${o.bodyNow}` : "";
      // gear1 (the owner's game of 2026-12-08: "give me the armour back", answered "I don't have any armour on me" by an
      // agent in an iron helmet, chestplate and boots): the twelve kinds it carried most of were all it was told, so a
      // piece of armour, a tool or a weapon (one of each) fell out behind the blocks, and what it wears stood nowhere.
      // Every kind now (FACT_KINDS at most), and what is worn and held by its slot.
      const kinds = Object.entries(o.inventory).sort((a, b) => b[1] - a[1]);
      const carried = kinds.slice(0, FACT_KINDS).map(([n, c]) => `${n} ${c}`).join(", ") || "nothing";
      const more = kinds.length > FACT_KINDS ? ` and ${kinds.length - FACT_KINDS} more kinds` : "";
      // The block the feet are in, as a player's F3 screen shows it.
      lines.push(`- you are at (${Math.floor(o.position.x)}, ${Math.floor(o.position.y)}, ${Math.floor(o.position.z)}) in ${o.dimension}, health ${Math.round(o.health)}/20, food ${o.food}/20, ${o.time.phase}; carrying ${carried}${more}`);
      const worn = wornWords(o.armor);
      if (worn || o.heldItem) lines.push(`- of what you carry you wear: ${worn || "nothing"}; in your hand: ${o.heldItem ?? "nothing"}. These are yours to hand over like anything else you carry (give takes a piece off by itself; several kinds at once are a task)`);
      // mount1 (src/body/mount.ts): the seat, or asked "are you in the boat?" it has nothing to answer from.
      if (o.riding) lines.push(`- ${ridingFact(o.riding)}`);
      const players = o.entities.filter((e) => e.kind === "player").map((e) => `${e.name} ${Math.round(e.distance)} blocks away`);
      if (players.length > 0) lines.push(`- players in view: ${players.join(", ")}`);
      // pvp1: the players the body treats as foes now (src/body/playerFoe.ts).
      const foes = (body.playerFoes?.() ?? []).map((f) => {
        const seen = o.entities.find((e) => e.player !== undefined && sameName(e.player, f.player));
        return `${f.player} (${Math.max(1, Math.round(f.msLeft / 60_000))} more minutes${seen ? `, ${Math.round(seen.distance)} blocks away` : ""})`;
      });
      if (foes.length > 0) lines.push(`- players your body treats as foes now (they hit you; it fights them when at hand, by itself): ${foes.join(", ")}`);
    } catch {
      lines.push("- where you are cannot be read right now");
    }
    const task = this.current.task;
    if (this.runningOrder) {
      const o = this.runningOrder.order;
      lines.push(`- doing: an order from ${o.player}: ${o.kind}${o.kind === "give" ? ` ${o.count ?? 1} ${o.item}` : ""}${bodyNow ? `.${bodyNow}` : ""}`);
    } else if (task && this.current.state === "working") {
      const saved = tasks.get(task.id);
      const steps = saved?.steps ?? [];
      const at = steps.findIndex((st) => st.status !== "done");
      const plan = steps.length > 0 ? `; plan step ${at === -1 ? steps.length : at + 1} of ${steps.length}${at === -1 ? "" : `: ${steps[at].title}`}` : "; no plan yet";
      lines.push(`- doing: the task "${task.goal}" (given by ${task.addedBy})${plan}${bodyNow ? `.${bodyNow}` : ""}`);
    } else {
      // sync1's game check (w24-night-hole-chat): "doing: nothing" before the line of the hole, and "what are you doing right
      // now?" was answered "I'm not doing anything right now" (4 of 6 in the series); with the body doing something, no "nothing".
      lines.push(bodyNow ? `- doing: no task, so only what your body does by itself:${bodyNow}` : "- doing: nothing; waiting for a task");
    }
    const open = queue.list().filter((t) => t.state !== "done" && t.state !== "cancelled");
    lines.push(`- queue: ${open.length === 0 ? "empty" : describeQueue(open, new Date()).split("\n").join("; ")}`);
    // mem1 (talk/lately.ts): what each came to, not only that it ended; after a start the journal's entries of the last
    // day stand in (the process's own list is empty then, and the agent had forgotten what it did an hour before).
    const now = Date.now();
    const own = this.current.ended.slice(-ENDED_TOLD).map((e) => ({ id: e.id, goal: e.goal, outcome: e.outcome, summary: e.summary, at: e.at }));
    const before = own.length >= ENDED_TOLD ? [] : tasks.journal
      .map((j) => ({ id: j.id, goal: j.goal, outcome: String(j.outcome), summary: j.summary ?? "", at: Date.parse(j.endedAt) }))
      .filter((j) => Number.isFinite(j.at) && now - j.at <= ENDED_WITHIN_MS && !own.some((e) => e.id === j.id))
      .slice(-(ENDED_TOLD - own.length));
    const ended = [...before, ...own].map((e) => `"${clipTo(e.goal, 160)}" ${e.outcome} ${ago(now - e.at)}${e.summary ? `: ${clipTo(e.summary, 220)}` : ""}`);
    if (ended.length > 0) lines.push(`- tasks ended lately: ${ended.join("; ")}`);
    const happened = this.guardedLines(() => this.lately.lines(now));
    lines.push(...happened);
    const team = this.team;
    if (team) {
      let here: { position: { x: number; y: number; z: number }; dimension: string } | null = null;
      try {
        const s = body.snapshot();
        here = { position: s.position, dimension: s.dimension };
      } catch {
        // where cannot be read now
      }
      lines.push(...teamFacts(team, this.me, here, new Date()));
    }
    return lines.join("\n");
  }

  /** The team for a task's context: teammates, the board, and this task's place on it. */
  private teamText(boardId: string | undefined): string {
    const team = this.team;
    if (!team) return "";
    let here: { position: { x: number; y: number; z: number }; dimension: string } | null = null;
    try {
      const s = this.options.body.snapshot();
      here = { position: s.position, dimension: s.dimension };
    } catch {
      // unknown
    }
    return teamContext(team, this.me, here, new Date(), boardId);
  }

  async run(): Promise<AgentStatus> {
    const { queue } = this.options;
    this.recorder.sync();
    this.trace("agent_start", { queue: queue.list().map((t) => ({ id: t.id, goal: t.goal, state: t.state, priority: t.priority })), untilEmpty: this.options.untilEmpty ?? false, ...(this.team ? { team: this.team.mates } : {}) });
    this.heartbeat(true);
    const beat = this.team || this.options.serverMates ? setInterval(() => this.heartbeat(), this.options.heartbeatMs ?? 5000) : null;
    try {
      await this.runQueue();
    } finally {
      if (beat) clearInterval(beat);
      // Lines still waiting are not said after the agent ended.
      this.chatLines?.close();
    }
    this.current.state = "ended";
    this.current.task = null;
    // 28c4: the beat under way lands first (2 s at most): what it gives up is traced before the end, and it cannot overwrite the last.
    await (this.options.team?.board ?? this.options.serverMates?.board)?.beatSettled(this.me);
    this.heartbeat(true);
    this.recorder.sync();
    this.trace("agent_end", { usage: this.usage(), ended: this.current.ended });
    return this.status();
  }

  /**
   * sw1b: a line of the agent's starter for everyone on the server (building is switched off), in
   * public chat, in the agent's voice when it has one. Never throws; nothing without a body that speaks.
   */
  async announce(line: string): Promise<void> {
    try {
      if (this.talker) await this.talker.announce(line, "cli");
      else await this.options.body.speak?.(null, line);
    } catch (error) {
      this.trace("talk_report_error", { error: String(error) });
    }
  }

  private async runQueue(): Promise<void> {
    while (!this.stopped) {
      try {
        await this.step();
      } catch (error) {
        // A file another process holds (a lock left by a killed command): try again in a moment.
        if (!(error instanceof LockBusyError)) throw error;
        this.trace("agent_lock_busy", { where: "queue", error: error.message });
        await sleep(this.pollMs);
      }
    }
  }

  /** One turn of the agent's loop: an order, the next task (its own or the board's), or a wait. Returns at the end of it. */
  private async step(): Promise<void> {
    const { queue } = this.options;
    this.closeCancelled();
    if (this.pendingOrder) {
      const order = this.pendingOrder;
      this.pendingOrder = null;
      await this.runOrder(order);
      return;
    }
    let next = queue.next();
    // Nothing of its own: a task from the team's board, if there is one it may take.
    if (!next && this.claimFromBoard()) next = queue.next();
    if (!next) {
      if (this.options.untilEmpty) {
        this.stopped = true;
        return;
      }
      await this.idle();
      return;
    }
    if (!this.stillOurs(next)) return;
    await this.work(next);
  }

  /**
   * A timer's work (the idle loop, a task's watch, an order's watch): what goes wrong in it is
   * traced, never thrown out of the timer (an uncaught exception would end the process). A lock
   * that stays held (another process) is tried again at the next poll.
   */
  private guarded(where: string, fn: () => void): void {
    try {
      fn();
    } catch (error) {
      this.trace(error instanceof LockBusyError ? "agent_lock_busy" : "agent_timer_error", { where, error: error instanceof Error ? error.message : String(error) });
    }
  }

  /** A change to a shared file at a point that must not be lost (a task's start or end): tried again while another process holds its lock. */
  /**
   * Runs `fn` (a write under a file lock), trying again while the lock is busy: about 40 times
   * (some 10 s), then the LockBusyError goes on. With `untilDone` (a task's end) it keeps trying
   * until the agent is stopped: given up, the task stayed "running" in the queue and the next round
   * started it again although its work was over (5e part 0).
   */
  private async locked<T>(what: string, fn: () => T, untilDone = false): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return fn();
      } catch (error) {
        if (!(error instanceof LockBusyError) || (attempt >= 40 && (!untilDone || this.stopped))) throw error;
        if (attempt === 0 || attempt % 80 === 0) this.trace("agent_lock_busy", { where: what, error: error.message, attempt });
        const ms = this.options.lockRetryMs ?? 250;
        await sleep(attempt < 40 ? ms : ms * 4);
      }
    }
  }

  /**
   * A task from the board is worked only while this agent holds its claim: one that a teammate took
   * over (this agent was gone too long), or that ended or was cancelled on the board, is cancelled
   * in this queue. A claim that lapsed and nobody took is claimed again.
   */
  private stillOurs(entry: QueuedTask): boolean {
    const team = this.team;
    if (!team || !entry.board) return true;
    const task = team.board.get(entry.board);
    let why: string | null = null;
    if (!task) why = `${entry.board} is no longer on the team's board`;
    else if (task.state === "claimed" && task.claimedBy && sameName(task.claimedBy, this.me)) return true;
    else if (task.state === "claimed" && team.board.isFresh(task)) why = `taken over by ${task.claimedBy ?? "a teammate"} on the team's board`;
    else if (task.state === "open" || task.state === "claimed") {
      if (team.board.claim(this.me, task.id)) return true;
      why = `${entry.board} could not be claimed again`;
    } else why = `${entry.board} ${task.state.replace("_", " ")} on the team's board${task.claimedBy ? ` (${task.claimedBy})` : ""}`;
    this.options.queue.update(entry.id, (t) => {
      t.state = "cancelled";
      t.outcome = `cancelled: ${why}`;
      t.endedAt = new Date().toISOString();
      if (t.startedAt) t.closePending = true;
    });
    this.trace("agent_board_lost", { id: entry.id, board: entry.board, why });
    this.closeCancelled();
    return false;
  }

  /** Waits for the queue to change or the agent to stop. No model call is made here. */
  private async idle(): Promise<void> {
    const { queue, body } = this.options;
    const since = Date.now();
    const calls = this.usage().llmCalls;
    const cursor = body.eventCursor();
    this.current.state = "idle";
    this.current.idleSince = since;
    this.current.task = null;
    this.trace("agent_idle_start", { llmCalls: calls });
    const routine = new AbortController();
    const running = this.options.idle ? this.options.idle(routine.signal).catch((error: unknown) => this.trace("agent_idle_error", { error: String(error) })) : Promise.resolve();
    const revision = queue.revision();
    let seen = cursor;
    await new Promise<void>((resolve) => {
      const timer = setInterval(() => this.guarded("idle", () => {
        this.recorder.sync();
        // What happens to the bot while it waits (fights, flights, damage, deaths), for the trace.
        const events = body.eventsSince(seen).filter((e) => e.type === "reflex" || e.type === "death" || e.type === "respawn" || e.type === "damage");
        seen = body.eventCursor();
        if (events.length > 0) this.trace("agent_idle_events", { events });
        // mem1: what happened, for the facts of the next chat message.
        this.lately.note();
        // A line worth answering gets a model call of its own; everything else is only recorded.
        const lines = (this.talker?.poll() ?? []).filter((l) => l.listen);
        if (lines.length > 0) void this.talker?.answer(lines, "You have no task now and wait for one");
        // A task put on the team's board meanwhile: taken now if it may be (that changes the queue).
        if (!this.stopped && !this.pendingOrder) this.claimFromBoard();
        // 28c3: the look off the event loop (the baseline above was read at once).
        if (this.stopped || queue.lookedRevision() !== revision || this.pendingOrder) done();
      }), this.pollMs);
      const done = (): void => {
        clearInterval(timer);
        this.wake = null;
        resolve();
      };
      this.wake = done;
    });
    routine.abort(this.pendingOrder ? "an order came" : "a task came");
    body.interrupt(this.pendingOrder ? "an order came" : "a task came");
    await running;
    // A chat turn still answering finishes before the next task or order starts.
    await this.talker?.idle();
    this.recorder.sync();
    const deaths = body.eventsSince(cursor).filter((e) => e.type === "death").length;
    this.current.idleSince = null;
    this.trace("agent_idle_end", { seconds: (Date.now() - since) / 1000, llmCallsDuring: this.usage().llmCalls - calls, deaths });
  }

  /** The router's word on a task, traced; a router that throws is the rules (it has its own fallback, this is the last one). */
  private async route(entry: QueuedTask): Promise<TaskRoute> {
    let route: TaskRoute;
    try {
      // sub3: with the owner's own words, where the task came out of chat: the goal is the chat model's sentence.
      route = await this.options.router!.route(entry, entry.said ? { said: entry.said } : {});
    } catch (error) {
      route = routeByRules(entry.goal, `the router failed (${error instanceof Error ? error.message : String(error)}): the goal's words decided`, entry.said);
    }
    this.trace("agent_task_route", { id: entry.id, goal: entry.goal, groups: route.groups, agents: route.agents, ...(route.endRun !== undefined ? { endRun: route.endRun, endStay: route.endStay ?? null } : {}), by: route.by, why: route.why, model: route.model ?? null, usage: route.usage ?? null, calls: route.calls ?? 0, ms: route.ms ?? 0 });
    return route;
  }

  /** One task's work, in a loop of its own, while the queue is watched for urgent tasks and cancels. */
  private async work(entry: QueuedTask): Promise<void> {
    const { queue, body, memory, tasks, llm } = this.options;
    const startedAt = Date.now();
    const started = await this.locked("task start", () =>
      queue.update(entry.id, (t) => {
        t.state = "running";
        t.startedAt ??= new Date(startedAt).toISOString();
      })
    );
    this.current.state = "working";
    this.current.task = started;
    this.loops += 1;
    const n = this.loops;
    // Every record of the task's loop says whose it is (brain_start keeps its own `task` object).
    const trace: TraceFn = (type, data) => this.trace(type, { ...data, taskId: entry.id });
    // w10: the task's tool groups, decided once before its first turn; the list then stays for the task.
    const route = this.options.router ? await this.route(entry) : null;
    // sw1: a task of a group that is switched off is not worked: said at once, in the trace and in chat.
    const closed = this.options.closedGroups;
    const shut = closed ? (route ?? routeByRules(entry.goal)).groups.find((g) => closed.groups.includes(g)) : undefined;
    if (closed && shut) {
      await this.refuse(entry, shut, closed, startedAt);
      return;
    }
    // w16: a task that builds, and a part of one, leaves no helper block standing (the body's own clean-up).
    // hole2: until its end, and no longer (leaveSite below).
    const builds = [...(route?.groups ?? []), ...(route?.partOf ?? [])].includes("building");
    try {
      this.options.body.siteTidy?.(builds);
    } catch {
      // a body without the switch tidies as before
    }
    const extra = this.options.taskTools?.(entry, route) ?? null;
    // chat1: a task typed at the command line is the owner's own words: the status lines take their language.
    if (entry.addedBy === "cli") this.options.chat?.language.note(entry.goal);
    const common = {
      llm,
      body,
      memory,
      tasks,
      goal: entry.goal,
      taskId: entry.id,
      trace,
      deaths: this.deathWatch,
      ...(extra ? { extra } : {}),
      ...(route ? { groups: route.groups } : {}),
      // rt1: the router's word on the End run's mode; a route that does not say (a stand-in) leaves it to the goal's words.
      ...(route?.endRun !== undefined ? { endRun: route.endRun, endStay: route.endStay ?? null } : {}),
      // rt2: the task's router marks each plan step's packs too (stepRouter.ts); none without a router.
      ...(route && stepsOf(this.options.router) ? { steps: stepsOf(this.options.router)! } : {}),
      ...(this.chatLines ? { chat: this.chatLines } : {}),
      ...(this.options.deadline !== undefined ? { deadline: this.options.deadline } : {}),
      ...(this.options.cacheKey ? { cacheKey: `${this.options.cacheKey}-${n}` } : {}),
      ...(this.options.compactAtInputTokens !== undefined ? { compactAtInputTokens: this.options.compactAtInputTokens } : {}),
      ...(this.options.checkIntervalMs !== undefined ? { checkIntervalMs: this.options.checkIntervalMs } : {})
    };
    const teamText = this.team ? { team: () => this.teamText(entry.board) } : {};
    // The chests as they were before this task: what it leaves in one is its delivery when it finishes.
    const containersBefore = this.options.memory.containers.map((c) => ({ ...c, items: { ...c.items } }));
    const eventsFrom = body.eventCursor();
    const loop: Loop = this.options.director
      ? new Director({ ...common, ...(this.options.directorLimits ? { limits: this.options.directorLimits } : {}), ...(this.talker ? { talk: this.talker.forTask() } : {}), ...teamText })
      : new Brain({ ...common, recorder: this.recorder, ...(this.options.limits ? { limits: this.options.limits } : {}), ...(this.talker ? { talk: this.talker.forTask() } : {}), ...teamText });
    this.loop = loop;
    this.trace("agent_task_start", { id: entry.id, goal: entry.goal, priority: entry.priority, state: entry.state, addedBy: entry.addedBy });
    this.interruption = null;
    const watch = setInterval(() => this.guarded("task watch", () => {
      // Players' lines go into the task's context at its next turn; an owner's stops a program that
      // runs, so the model reads it within seconds instead of after the program.
      this.lately.note();
      const lines = this.talker?.poll() ?? [];
      if (lines.length > 0) this.talker?.hold(lines);
      /** What runs is ended early for the line: a program is cut, a tool that waits returns (chat5). */
      const cut = (owner: HeardLine): void => {
        const reason = owner.hit ? `${owner.from} hit you` : `${owner.from} spoke: ${JSON.stringify(owner.text.slice(0, 80))}`;
        const program = body.interrupt(reason);
        const wait = this.options.answerBeside ? loop.wake(reason) : false;
        if (program || wait) this.trace("agent_program_interrupted", { by: owner.from, text: owner.text, ...(wait ? { wait: true } : {}) });
      };
      if (this.options.answerBeside && this.talker) {
        // chat5: answered beside the work, which goes on; cut only for a line the model has to act on
        // (or whose call beside the work failed), and then at every look, as before for every line.
        const talker = this.talker;
        const due = talker.cutDue();
        if (due) cut(due);
        else if (talker.besideDue()) {
          const at = loop.inTool();
          if (at) {
            void talker.beside(at.tool, (message) => loop.beside(message)).then(() => {
              const now = this.loop === loop ? talker.cutDue() : null;
              if (now) cut(now);
            });
          }
        }
      } else {
        // Also a program that started after the line came (it came while the model was thinking).
        const owner: HeardLine | null = this.talker?.ownerWaiting() ?? null;
        if (owner) cut(owner);
      }
      // Read the deaths while the body still keeps their events (it keeps the last 500).
      this.deathWatch.sync();
      if (this.interruption || this.stopped) return;
      // 28c3: the look off the event loop: a cancel or an urgent task of another process is seen one look later.
      const list = queue.looked();
      const self = list.find((t) => t.id === entry.id);
      // 28c4: a board task's state from the board as last read (off the event loop): a cancel or a takeover one look later.
      const onBoard = entry.board ? this.team?.board.get(entry.board, { looked: true }) : undefined;
      if (self?.state === "cancelled") {
        this.interruption = { kind: "cancelled", reason: self.outcome ?? "cancelled" };
      } else if (onBoard && onBoard.state === "cancelled") {
        this.interruption = { kind: "cancelled", reason: onBoard.outcome ?? "cancelled on the team's board" };
      } else if (onBoard && onBoard.state === "claimed" && onBoard.claimedBy && !sameName(onBoard.claimedBy, this.me)) {
        this.interruption = { kind: "cancelled", reason: `taken over by ${onBoard.claimedBy} on the team's board` };
      } else if (self?.priority === "normal") {
        const urgent = list.find((t) => t.state === "waiting" && t.priority === "urgent");
        if (urgent) this.interruption = { kind: "set_aside", reason: `set aside for the urgent task "${urgent.goal}"` };
      }
      if (this.interruption) {
        this.trace("agent_task_interrupt", { id: entry.id, ...this.interruption });
        loop.stop(this.interruption.reason, this.interruption.kind);
      }
    }), this.pollMs);
    let result: BrainResult | DirectorResult | null = null;
    let error: string | null = null;
    try {
      result = await loop.run();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      clearInterval(watch);
      this.done = add(this.done, loop.usage());
      this.loop = null;
    }
    const interruption = this.interruption as { kind: StopKind; reason: string } | null;
    this.interruption = null;
    const kind = interruption?.kind ?? null;
    const stopReason = interruption?.reason ?? "";
    let outcome: string;
    if (error !== null) outcome = `error: ${error.slice(0, 300)}`;
    else if (!result) outcome = "stopped";
    else if (result.outcome === "finished") outcome = result.success ? "finished" : "gave_up";
    else if (result.outcome === "gave_up") outcome = "gave_up";
    else if (result.outcome === "limit") outcome = `limit: ${result.summary}`;
    else outcome = kind ?? "stopped";
    await this.locked("task end", () => queue.update(entry.id, (t) => {
      if (outcome === "set_aside") {
        t.state = "set_aside";
        t.putAside = (t.putAside ?? 0) + 1;
      } else if (outcome === "cancelled") {
        t.closePending = false;
      } else if (outcome === "stopped") {
        // Stopped as Ctrl-C stops it: it stays running and is the first to go on next time.
      } else if (outcome === "finished" || outcome === "gave_up") {
        t.state = "done";
        t.endedAt = new Date().toISOString();
      } else {
        t.state = "stopped";
      }
      if (outcome !== "cancelled") t.outcome = outcome;
    }), true);
    const end: TaskEnd = {
      id: entry.id,
      goal: entry.goal,
      outcome,
      ...(result && result.outcome === "finished" ? { claimedSuccess: result.success } : {}),
      // Set aside or cancelled: why, as the plan file has it, not the loop's "stopped from outside".
      summary: outcome === "set_aside" || outcome === "cancelled" ? `${outcome === "set_aside" ? "set aside" : "cancelled"}: ${stopReason}` : (result?.summary ?? error ?? ""),
      at: Date.now()
    };
    this.current.ended.push(end);
    this.current.task = null;
    // A finished task's things left in a chest are its delivery: later tasks are told to leave them.
    if (outcome === "finished") this.guarded("deliveries", () => this.markDeliveries(entry, eventsFrom, containersBefore));
    const board = entry.board ? await this.locked("board end", () => this.endOnBoard(entry, outcome, kind, end.summary), true) : null;
    this.trace("agent_task_end", { ...end, seconds: (Date.now() - startedAt) / 1000, usage: this.usage(), ...(board ? { board: { id: board.id, state: board.state } } : {}) });
    // The owner who gave it hears how it ended: done, given up, or stuck (a limit or an error).
    if (this.talker && (outcome === "finished" || outcome === "gave_up" || outcome.startsWith("limit") || outcome.startsWith("error"))) {
      const back = board?.state === "open" ? `it is back on the team's board (${board.id}) for a teammate; ` : "";
      await this.talker.report({ goal: entry.goal, outcome, summary: `${back}${end.summary}`, by: entry.addedBy }).catch((e: unknown) => this.trace("talk_report_error", { error: String(e) }));
    }
    // Lines that came after the task's last turn are answered as while waiting.
    // chat5: an answer beside the work that is still on its way is said first.
    await this.talker?.besideSettled();
    const left = this.talker?.takeHeld() ?? [];
    if (left.length > 0 && this.talker) await this.talker.answer(left, `Your task "${entry.goal.slice(0, 100)}" just ended (${outcome})`);
    // hole2: the building site's rule ends with its task.
    if (builds) await this.leaveSite(entry, outcome);
  }

  /**
   * hole2, the owner's word of 2026-12-15 (docs/phases/hole2.md): the building site's rule (w16: the body takes its helper
   * blocks down again between programs) ends with the task that builds, however it ended: finished, given up, at a limit,
   * with an error, cancelled. Until this round it was set at a task's start and stayed until the next one's: with no task
   * the clean-up took down whatever the body had set to stand on, the pillar the idle routine comes out of its night hole
   * on among it (the bot back in its open hole), and walked the bot out of its night hole to a walk's steps (Toby,
   * runs/2026-12-15_agent_Toby.jsonl from 2088 s, half an hour after a building task was cancelled).
   *
   * First the helper blocks about are taken down once, by code (ct35's takeHelpersDown, as a builder that leaves does),
   * for SITE_LEAVE_MS at the most; an order, a task that waits and the agent's stop cut it, and lines heard meanwhile are
   * answered as after a task's end. Then the rule is off: what was not taken (it was not safe, the time was over, it was
   * cut) stays standing. Not for a task set aside (the urgent one does not wait; the task sets the rule again when it goes
   * on, its blocks still listed) and not when the agent stops, before the tidying or in it (a sub-agent that is closed
   * tidies as it leaves, with the rule on: Hive.leaveOnce).
   */
  private async leaveSite(entry: QueuedTask, outcome: string): Promise<void> {
    const { body, queue } = this.options;
    if (this.stopped || outcome === "set_aside" || outcome === "stopped") return;
    try {
      if (typeof body.tidyHelpers !== "function") return;
      const startedAt = Date.now();
      const controller = new AbortController();
      const ended = `Your task "${entry.goal.slice(0, 100)}" just ended (${outcome})`;
      let revision = queue.revision();
      let answered = false;
      const watch = setInterval(() => this.guarded("site watch", () => {
        this.lately.note();
        const lines = (this.talker?.poll() ?? []).filter((l) => l.listen);
        if (lines.length > 0) {
          answered = true;
          void this.talker?.answer(lines, ended);
        }
        if (this.stopped) controller.abort("the agent stops");
        else if (this.pendingOrder) controller.abort("an order came");
        else if (queue.lookedRevision() !== revision) {
          // Only a task to work on cuts it: a cancel of one that waited, or a write of another kind, does not.
          revision = queue.lookedRevision();
          if (queue.next()) controller.abort("a task came");
        }
      }), this.pollMs);
      let did = "";
      let error: string | null = null;
      try {
        did = await body.tidyHelpers({ timeoutMs: SITE_LEAVE_MS, signal: controller.signal });
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
      } finally {
        clearInterval(watch);
      }
      const cut = controller.signal.aborted ? String(controller.signal.reason ?? "cut") : null;
      if (did || error || cut) this.trace("agent_site_left", { id: entry.id, did, seconds: (Date.now() - startedAt) / 1000, ...(cut ? { cut } : {}), ...(error ? { error } : {}) });
      // A chat turn still answering finishes before the next task or order starts.
      if (answered) await this.talker?.idle();
    } finally {
      // The agent stopped meanwhile (a sub-agent that is closed): the rule stays, as above; it tidies as it leaves.
      if (!this.stopped) {
        try {
          body.siteTidy?.(false);
        } catch {
          // a body without the switch
        }
      }
    }
  }

  /** sw1: ends a task of a switched-off group before its first turn (TaskAgentOptions.closedGroups). */
  private async refuse(entry: QueuedTask, group: string, closed: { summary: string; chat: string }, startedAt: number): Promise<void> {
    await this.locked("task end", () => this.options.queue.update(entry.id, (t) => {
      t.state = "done";
      t.endedAt = new Date().toISOString();
      t.outcome = "gave_up";
    }), true);
    const end: TaskEnd = { id: entry.id, goal: entry.goal, outcome: "gave_up", summary: closed.summary, at: Date.now() };
    this.current.ended.push(end);
    this.current.task = null;
    const board = entry.board ? await this.locked("board end", () => this.endOnBoard(entry, "gave_up", null, end.summary), true) : null;
    this.trace("agent_task_refused", { id: entry.id, goal: entry.goal, group, addedBy: entry.addedBy, summary: closed.summary });
    this.trace("agent_task_end", { ...end, seconds: (Date.now() - startedAt) / 1000, usage: this.usage(), ...(board ? { board: { id: board.id, state: board.state } } : {}) });
    // Whoever is there reads it in the game at once. Another agent that gave it (a parent, a teammate) reads the task's end instead.
    if (this.talker) await this.talker.announce(closed.chat, entry.addedBy).catch((e: unknown) => this.trace("talk_report_error", { error: String(e) }));
    const left = this.talker?.takeHeld() ?? [];
    if (left.length > 0 && this.talker) await this.talker.answer(left, `Your task "${entry.goal.slice(0, 100)}" just ended (gave_up: ${closed.summary})`);
  }

  /** How a board task's work ended, on the board: done, let go for a teammate, or cancelled. */
  private endOnBoard(entry: QueuedTask, outcome: string, kind: StopKind | null, summary: string): BoardTask | null {
    const team = this.team;
    if (!team || !entry.board) return null;
    let result: BoardTask | null = null;
    if (outcome === "finished") result = team.board.end(entry.board, this.me, { outcome: "finished", summary });
    else if (outcome === "gave_up") result = team.board.end(entry.board, this.me, { outcome: "gave_up", summary });
    else if (outcome.startsWith("limit") || outcome.startsWith("error")) result = team.board.end(entry.board, this.me, { outcome: "stopped", summary });
    else if (outcome === "cancelled" && kind === "cancelled") {
      // Cancelled in this agent's queue (not taken over): off the board too.
      const now = team.board.get(entry.board);
      if (now && now.state === "claimed" && now.claimedBy && sameName(now.claimedBy, this.me)) result = team.board.cancel(entry.board, `${this.me}'s queue`);
    }
    // set_aside and stopped (Ctrl-C) keep the claim: the task goes on from its plan.
    if (result) this.trace("agent_board_end", { id: result.id, state: result.state, outcome, ...(result.tried ? { tried: result.tried } : {}) });
    return result ?? team.board.get(entry.board);
  }

  /** Marks what a finished task left in the chests it used as its delivery (src/brain/memory/store.ts Delivery). */
  private markDeliveries(entry: QueuedTask, eventsFrom: number, before: readonly ContainerSeen[]): void {
    const { body, memory } = this.options;
    const looked = new Map<string, { position: { x: number; y: number; z: number }; dimension: string }>();
    for (const e of body.eventsSince(eventsFrom)) {
      if (e.type === "container") looked.set(`${e.dimension}:${Math.floor(e.position.x)},${Math.floor(e.position.y)},${Math.floor(e.position.z)}`, { position: e.position, dimension: e.dimension });
    }
    for (const { position, dimension } of looked.values()) {
      const after = memory.containerAt(position, dimension);
      if (!after) continue;
      const was = before.find((c) => c.dimension === dimension && c.position.x === after.position.x && c.position.y === after.position.y && c.position.z === after.position.z);
      const items: Record<string, number> = {};
      for (const [item, count] of Object.entries(after.items)) {
        const more = count - (was?.items[item] ?? 0);
        if (more > 0) items[item] = more;
      }
      if (Object.keys(items).length === 0) continue;
      if (memory.markDelivered(after.position, dimension, { goal: entry.goal, taskId: entry.id, by: this.me, for: entry.addedBy, items })) {
        this.trace("agent_delivered", { id: entry.id, position: after.position, dimension, items });
      }
    }
  }

  /**
   * A quick order, outside the queue: a program run by code, without the model. Lines that come
   * meanwhile are answered as while waiting; a new task ends a follow; "wait" ends any order.
   * follow1 (docs/phases/follow1.md; the owner's word of 2026-12-14, in a game: the follow is to stay until they say
   * stop, whatever a reflex does meanwhile): a follow whose program the body cut itself (a reflex's reaction, a death)
   * runs its program again, and the next one waits for the reaction's end as every program does (Body.runProgram).
   * Before, the first flight ended the order ("I could not keep following you: aborted: ..."). What ends a follow is
   * the order's own abort (the owner's "wait", a new order, a new task, the agent's stop), the player out of sight for
   * 20 s, or a program that failed.
   */
  private async runOrder(order: Order): Promise<void> {
    const { body, queue } = this.options;
    const controller = new AbortController();
    this.runningOrder = { order, controller };
    this.current.state = "order";
    this.current.idleSince = null;
    const startedAt = Date.now();
    this.trace("agent_order_start", { ...order });
    const revision = queue.revision();
    let undelivered: string | null = null;
    const watch = setInterval(() => this.guarded("order watch", () => {
      this.lately.note();
      const lines = (this.talker?.poll() ?? []).filter((l) => l.listen);
      if (lines.length > 0) void this.talker?.answer(lines, `You are carrying out ${order.player}'s order "${order.kind}"`);
      if (this.stopped) controller.abort("the agent stops");
      // Following ends when a new task comes; the other orders are short and finish first.
      else if (order.kind === "follow" && queue.lookedRevision() !== revision) controller.abort("a task came");
      // follow1: the order's end came while no program ran (the next one waited for a reaction's end): told to the body
      // once that program runs, or it would follow on for its whole time limit.
      if (undelivered !== null && body.interrupt(undelivered)) undelivered = null;
    }), this.pollMs);
    const onAbort = (): void => {
      const reason = String(controller.signal.reason ?? "the order was ended");
      if (!body.interrupt(reason)) undelivered = reason;
    };
    controller.signal.addEventListener("abort", onAbort);
    let status = "ok";
    let detail = "";
    let value: unknown = null;
    let cuts = 0;
    let died = false;
    try {
      for (let round = 0; round < orderRepeats(order) && !controller.signal.aborted; ) {
        const began = Date.now();
        const result = await body.runProgram(orderProgram(order), { timeoutMs: order.kind === "follow" ? 600_000 : 90_000 });
        status = result.status;
        value = result.value ?? null;
        detail = result.error ? `${result.error.code}: ${result.error.message}` : JSON.stringify(value).slice(0, 200);
        // follow1: cut by the body itself and not by the order's end: the follow goes on. Such a cut is no round of the
        // time limit's; one that came back at once waits a moment, so that a body that hands every program back spins nothing.
        if (order.kind === "follow" && result.status === "interrupted" && !controller.signal.aborted) {
          cuts += 1;
          if (result.death) died = true;
          this.trace("agent_order_cut", { ...order, cuts, detail: detail.slice(0, 300), seconds: (Date.now() - began) / 1000 });
          const left = FOLLOW_AGAIN_MS - (Date.now() - began);
          if (left > 0) await pauseUnless(controller.signal, left);
          continue;
        }
        // A follow that lost sight of the player, or any other order that failed, is over.
        if (result.status !== "ok" && result.status !== "timeout") break;
        if (order.kind !== "follow") break;
        if (result.status === "ok") break;
        round += 1;
      }
    } catch (error) {
      status = "error";
      detail = error instanceof Error ? error.message : String(error);
    } finally {
      clearInterval(watch);
      controller.signal.removeEventListener("abort", onAbort);
      this.runningOrder = null;
    }
    const ended = controller.signal.aborted ? String(controller.signal.reason ?? "ended") : null;
    this.trace("agent_order_end", { ...order, status, detail, ...(ended ? { endedBecause: ended } : {}), ...(cuts > 0 ? { cuts } : {}), seconds: (Date.now() - startedAt) / 1000 });
    // Items thrown that still lie by the player: they are told where, as a person would say "they're at your feet".
    const lying = (value as { notPickedUp?: Array<{ item: string; count: number; distance: number }> } | null)?.notPickedUp;
    if (this.talker && order.kind === "give" && status === "ok" && lying && lying.length > 0) {
      const what = lying.map((l) => `${l.count} ${l.item}`).join(", ");
      await this.talker.sayCodeLine(order.player, `I threw them to you: ${what} still lie ${lying[0].distance} blocks from you; pick them up.`);
    }
    // follow1b: a follow that ended with its player out of sight tells them so, through the voice (orders.ts followLostLine).
    if (this.talker && !ended && order.kind === "follow" && status === "ok" && (value as { stopped?: unknown } | null)?.stopped === FOLLOW_LOST) {
      await this.talker.sayCodeLine(order.player, followLostLine(body.observe().position, died));
    }
    // A failure the owner should hear of: what went wrong, in the body's own words.
    if (this.talker && !ended && status !== "ok") {
      const could = order.kind === "give" ? `give you ${order.item}` : order.kind === "come" ? "get to you" : order.kind === "mount" ? "get in" : order.kind === "dismount" ? "get off" : "keep following you";
      await this.talker.sayCodeLine(order.player, `I could not ${could}: ${detail}`);
    }
    await this.talker?.idle();
  }

  /** Tasks cancelled while they had a plan and did not run: their plan and journal entry are closed here. */
  private closeCancelled(): void {
    const { queue, tasks } = this.options;
    for (const task of queue.list().filter((t) => t.state === "cancelled" && t.closePending)) {
      const entry = tasks.closeTask(task.id, "cancelled", [task.outcome ?? "cancelled"]);
      queue.update(task.id, (t) => {
        t.closePending = false;
      });
      this.trace("agent_task_closed", { id: task.id, goal: task.goal, journal: entry });
    }
  }
}

/** mem1: how many ended tasks the facts name, and how far back the journal's stand in after a start. */
const ENDED_TOLD = 3;
const ENDED_WITHIN_MS = 24 * 3600_000;
const clipTo = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max)}...` : text);

/** gear1: how many kinds of items the facts of a chat message name (a full inventory has 36 stacks and the worn five). */
const FACT_KINDS = 41;

/** gear1: what is worn, by its slot, for the facts of a chat message: "head iron_helmet, off-hand shield"; "" for nothing. */
export function wornWords(armor: { head: string | null; chest: string | null; legs: string | null; feet: string | null; offhand: string | null }): string {
  return (["head", "chest", "legs", "feet", "offhand"] as const).flatMap((slot) => (armor[slot] ? [`${slot === "offhand" ? "off-hand" : slot} ${armor[slot]}`] : [])).join(", ");
}

import type { Bot } from "mineflayer";
import type { RunControl } from "../../control/evalRun";
import type { RunLedger } from "../../control/evalUsage";
import type { ResumeState } from "../resume";

export interface AgentUsage {
  llmCalls: number;
  /** All input tokens, cached ones included. */
  inputTokens: number;
  /** The part of inputTokens read from the provider's prompt cache, when the agent knows it. */
  cachedInputTokens?: number;
  outputTokens: number;
}

export const NO_USAGE: AgentUsage = { llmCalls: 0, inputTokens: 0, outputTokens: 0 };

export interface AgentRunContext {
  bot: Bot;
  goal: string;
  /** Players who may give the agent tasks and orders in chat (the scenario's player when it is an owner). */
  owners?: string[];
  /**
   * A team scenario: the first bot's teammates (bots set up beside it), and whether the goal goes on
   * the team's board. Only for adapters with `teams`.
   */
  team?: { mates: Bot[]; goalToBoard: boolean; by: string };
  /**
   * A bot for a sub-agent (5h) joins the run's server under this name, set up as a new player: at
   * the world spawn, or with `near` (w6, BRAIN_JOIN=parent) where its parent stands.
   */
  join?(name: string, near?: { position: { x: number; y: number; z: number }; dimension: string }): Promise<Bot>;
  /** Writes an event into the run's trace file. */
  trace(type: string, data?: Record<string, unknown>): void;
  /** When the run's time budget ends (epoch ms): the agent may weigh what is left. */
  deadline?: number;
  /** The run's budget, so the agent's own limits do not end it sooner (5f: a run of hours). */
  budget?: { maxSeconds: number; maxLlmCalls?: number; maxTokens?: number };
  /** The run's dashboard (w7b), absent with CONTROL_PORT=off: an agent tells it its bots, plans and queues. */
  control?: RunControl;
  /**
   * 6v: the owner's ledger, where every model call of the run is recorded as kind "eval" (in the
   * statistics only, never limited): an agent puts its model clients and its design tools through it.
   */
  ledger?: RunLedger;
  /**
   * A building scenario (Scenario.building, the bw* ones): only in one may the build aids of
   * MC_VANILLA=build-assist act (src/core/vanilla.ts); every other run is vanilla whatever the switch says.
   */
  buildingScenario?: boolean;
  /**
   * The harness's own RCON for the build aids of such a run (set only with build-assist): one
   * connection, so their replies never mix with the harness's tick samples.
   */
  commands?: (command: string) => Promise<string>;
  /** 11u: the run goes on with an earlier one (--resume): an agent with memory seeds its run's memory from it. */
  resume?: ResumeState;
  /**
   * mode1 (src/core/taskModes.ts, Scenario.modes): the task modes the scenario's task is of, set on the body by an agent
   * that asks no task router (`script`).
   */
  modes?: readonly string[];
}

/** The build tools' scope for an eval run (src/build/agentTools.ts BuildAidScope). */
export function buildScopeOf(ctx: Pick<AgentRunContext, "buildingScenario" | "commands">): { scope: { kind: "eval"; buildingScenario: boolean }; commands?: (command: string) => Promise<string> } {
  return { scope: { kind: "eval", buildingScenario: ctx.buildingScenario === true }, ...(ctx.commands ? { commands: ctx.commands } : {}) };
}

export interface AgentFinish {
  /** True when the agent says it reached the goal; false when it gave up. */
  claimedSuccess: boolean;
  note?: string;
  /**
   * Set when its end was no decision of the agent's but an error (the model out of reach after the
   * retries): the run's outcome is then "agent_error", not "gave_up" (4m).
   */
  error?: string;
}

/** How an agent that stays between tasks ended, told by its last task: an error is no give-up. */
export function finishOfLastTask(last: { goal: string; outcome: string; claimedSuccess?: boolean; summary: string }): AgentFinish {
  const note = `idle after its tasks; the last, "${last.goal}", ended ${last.outcome}: ${last.summary}`.slice(0, 600);
  return { claimedSuccess: last.claimedSuccess === true, note, ...(last.outcome.startsWith("error") ? { error: last.outcome.slice(0, 600) } : {}) };
}

/** The run's outcome for an agent's finish, once the success condition did not hold. */
export function outcomeOfFinish(finish: AgentFinish): "agent_error" | "false_claim" | "gave_up" {
  return finish.error ? "agent_error" : finish.claimedSuccess ? "false_claim" : "gave_up";
}

export interface AgentSession {
  /** Settles when the agent stops on its own. A rejection is recorded as an agent error. */
  finished: Promise<AgentFinish>;
  /** Stops the agent; must be safe to call after it finished. */
  stop(): Promise<void>;
  usage(): AgentUsage;
  /**
   * Stops the agent as Ctrl-C would and starts a new one on the same memory and plan files,
   * which goes on from what the first one saved. `finished` then settles with the new one's end;
   * `usage` counts both. Absent for agents that cannot.
   */
  restart?(): Promise<void>;
  /**
   * Gives the agent another task while it runs (a scenario's `tasks`). Absent for agents without a
   * queue. In a team: `agent` picks whose queue (0 the first), `board` puts it on the team's board.
   */
  addTask?(task: { goal: string; urgent: boolean; agent?: number; board?: boolean }): void;
  /**
   * For agents that stay between tasks: whether they wait with nothing to do (since when, epoch ms)
   * and how each task ended. The harness ends a run on it once nothing more is to be added, instead
   * of on `finished`, which such an agent never settles while it is fine.
   */
  status?(): { idleSince: number | null; ended: Array<{ goal: string; outcome: string; claimedSuccess?: boolean; summary: string }> };
}

/** The thing under test. One session per run, on a freshly connected bot. */
export interface AgentAdapter {
  readonly name: string;
  readonly description: string;
  /** Can run several agents in one run (AgentRunContext.team). */
  readonly teams?: boolean;
  /** fw3: a self-test of the harness, not an agent that plays: its runs leave no record in the run statistics (src/stats/runHook.ts). */
  readonly selfTest?: boolean;
  start(ctx: AgentRunContext): Promise<AgentSession>;
}

// mp1: how a team's agents are spread over processes: the two settings and the rule.
//
// The owner's village run of 2026-11-30 (a root and ten sub-agents) ran in one process, and w12 made
// that one thread hold. One core stayed the ceiling: nine building agents took half a fast core on
// average and nearly all of it in their peaks (measured on that run), so the same team on a slower
// machine fills its thread again while the machine's other cores idle. The rule here: a process
// holds at most BRAIN_AGENTS_PER_PROCESS agents; the main process fills first (a team that small is
// one process, exactly as before mp1), then one worker after another; with every allowed process at
// its count, the next agent goes where the fewest are. A process whose thread is measured full
// (src/core/processLoad.ts) takes no further agent whatever its count, and only when every allowed
// process is measured full is the spawn refused, as w12 refuses it for the one.
import os from "node:os";
import type { Perception } from "../../body/perception";
import { processFull } from "../../core/processLoad";
import type { EvalConfig } from "../../eval/config";

/** The variable a worker process reads what it is from (workerMain.ts); set by the team's main process alone. */
export const WORKER_ENV = "BRAIN_WORKER";

/** What the main process tells a worker it starts. No secret: the keys are the environment's. */
export interface WorkerInit {
  id: number;
  /** The server the team plays on (without the RCON password: a worker sends no command). */
  config: EvalConfig;
  perception?: Perception;
  memoryDir: string;
  world: string;
  handOver: boolean;
}

export interface ProcessSettings {
  /** BRAIN_AGENTS_PER_PROCESS: the most agents one process holds, the roots among the main process's. */
  perProcess: number;
  /** BRAIN_MAX_PROCESSES: the most processes of one team, the main one among them. 1: one process, as before mp1. */
  maxProcesses: number;
}

/**
 * Four, measured (perProcess.series.ts on the owner's MacBook Air, 2026-11-30; docs/phases/mp1.md):
 * four bots that walk and dig took 43 % of their process's thread, the loop's 99th percentile 27 ms
 * late; ten took 75 % and left it 204 ms late at worst, four physics ticks. Four leave a machine
 * half as fast some room. BRAIN_MAX_AGENTS is 4 by default where sub-agents are set on by hand
 * (an eval run), so nothing starts a worker there; `npm run agent`'s default is 5, whose fifth agent
 * is a worker's.
 */
export const DEFAULT_PER_PROCESS = 4;
const MOST = 16;

function whole(raw: string, name: string): number {
  const n = Number(raw.trim());
  if (!Number.isInteger(n) || n < 1 || n > MOST) throw new Error(`${name} must be a whole number from 1 to ${MOST}, got "${raw.trim()}"`);
  return n;
}

/**
 * BRAIN_AGENTS_PER_PROCESS and BRAIN_MAX_PROCESSES. Without the second: as many processes as the
 * team's size needs, and no more than the machine's cores less one (the game's server and the rest
 * of the machine keep that one).
 */
export function loadProcessSettings(env: NodeJS.ProcessEnv, maxAgents: number, cores: number = os.availableParallelism()): ProcessSettings {
  const per = (env.BRAIN_AGENTS_PER_PROCESS ?? "").trim();
  const max = (env.BRAIN_MAX_PROCESSES ?? "").trim();
  const perProcess = per ? whole(per, "BRAIN_AGENTS_PER_PROCESS") : DEFAULT_PER_PROCESS;
  const needed = Math.max(1, Math.ceil(maxAgents / perProcess));
  const maxProcesses = max ? whole(max, "BRAIN_MAX_PROCESSES") : Math.max(1, Math.min(needed, cores - 1));
  return { perProcess, maxProcesses };
}

/** The settings in one line, for the console. */
export function describeProcessSettings(s: ProcessSettings): string {
  return s.maxProcesses <= 1
    ? "The team runs in this one process (BRAIN_MAX_PROCESSES=1, or a team no larger than BRAIN_AGENTS_PER_PROCESS)."
    : `The team's processes: at most ${s.perProcess} agents in each (BRAIN_AGENTS_PER_PROCESS), at most ${s.maxProcesses} processes (BRAIN_MAX_PROCESSES); this one fills first.`;
}

/** One process of the team as the rule sees it: 0 is the main process, workers count from 1. */
export interface ProcessSlot {
  id: number;
  /** The agents it holds, those still joining among them. */
  agents: number;
  /** Its thread's busy share over the last half minute (0 to 1); null before it was measured. */
  busy: number | null;
}

export type Placement = { kind: "process"; id: number } | { kind: "new" } | { kind: "none"; why: string };

/**
 * Where the next sub-agent goes: the first process (the main one, then the workers in their order)
 * that holds fewer than `perProcess` and is not measured full; else a new worker while the team may
 * have another process; else, every process at its count, the one with the fewest agents that is not
 * measured full (the count spreads a team, the measured load is what refuses: w12's rule, per
 * process); else nowhere, with why. Pure.
 */
export function place(slots: readonly ProcessSlot[], settings: ProcessSettings, full: (busy: number | null) => boolean = processFull): Placement {
  const ordered = [...slots].sort((a, b) => a.id - b.id);
  const free = ordered.find((s) => s.agents < settings.perProcess && !full(s.busy));
  if (free) return { kind: "process", id: free.id };
  if (ordered.length < settings.maxProcesses) return { kind: "new" };
  const room = ordered.filter((s) => !full(s.busy)).sort((a, b) => a.agents - b.agents || a.id - b.id)[0];
  if (room) return { kind: "process", id: room.id };
  const each = ordered.map((s) => `${s.agents} agent${s.agents === 1 ? "" : "s"}, ${Math.round((s.busy ?? 0) * 100)} % busy`).join("; ");
  return { kind: "none", why: ordered.length === 1 ? `its one process is full (${each})` : `each of its ${ordered.length} processes is full (${each})` };
}

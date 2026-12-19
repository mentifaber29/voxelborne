// Runs side by side: which servers a --parallel eval gets, and how its runs go over them.
import type { RunResult } from "./summary";

export interface Candidate {
  n: number;
  state: "free" | "locked" | "down";
  /** Who holds a locked server, for the message. */
  holder?: string;
}

export interface ServerPlan {
  servers: number[];
  /** Said on the console when the plan is not what was asked for; null otherwise. */
  note: string | null;
}

/**
 * Up to `requested` free servers, never more than there are runs; the preferred one (MC_SERVER)
 * first when it is free, then in order. Fewer free than asked for: those, and a note why.
 */
export function planServers(requested: number, runs: number, candidates: Candidate[], preferred: number | null = null): ServerPlan {
  const want = Math.max(1, Math.min(requested, runs));
  const free = candidates.filter((c) => c.state === "free").map((c) => c.n);
  const ordered = preferred !== null && free.includes(preferred) ? [preferred, ...free.filter((n) => n !== preferred)] : free;
  const servers = ordered.slice(0, want);
  if (servers.length >= want) return { servers, note: null };
  const locked = candidates.filter((c) => c.state === "locked").map((c) => `server ${c.n} in use${c.holder ? ` by ${c.holder}` : ""}`);
  const why = locked.length > 0 ? `; ${locked.join("; ")}` : "";
  if (servers.length === 0) {
    const hint = locked.length > 0 ? "Wait for one, or start more with npm run servers:up -- <count>." : "Start them with npm run servers:up -- <count>.";
    return { servers, note: `no free server for the runs (asked for ${want})${why}. ${hint}` };
  }
  return { servers, note: `asked for ${want} servers, ${servers.length} free: ${servers.map((n) => `server ${n}`).join(", ")}${why}` };
}

export interface SpreadEvents {
  /** A server is retired after a run on it failed and it no longer answers. */
  retired?(server: number, run: number, reason: string): void;
  /** A server takes no more runs (none left, or retired): its lock can go. */
  done?(server: number): void;
}

/**
 * Hands the runs to the servers, each server one run at a time, the next run to whichever server
 * is free first. A run that fails without its server answering afterwards retires that server: the
 * run keeps its own result, the server takes no more, and the others take the rest. Runs left when
 * every server is gone come back as harness errors ("no server left").
 */
export async function spreadRuns(
  runs: number[],
  servers: number[],
  execute: (run: number, server: number) => Promise<RunResult>,
  healthy: (server: number) => Promise<boolean>,
  unstarted: (run: number, reason: string) => RunResult,
  events: SpreadEvents = {}
): Promise<RunResult[]> {
  const queue = [...runs];
  const results: RunResult[] = [];
  const retired: string[] = [];
  const worker = async (server: number): Promise<void> => {
    try {
      for (let run = queue.shift(); run !== undefined; run = queue.shift()) {
        const result = await execute(run, server);
        results.push(result);
        if ((result.outcome === "harness_error" || result.outcome === "disconnected") && !(await healthy(server))) {
          const reason = result.error ?? result.outcome;
          retired.push(`server ${server} after run ${run}: ${reason}`);
          events.retired?.(server, run, reason);
          return;
        }
      }
    } finally {
      events.done?.(server);
    }
  };
  await Promise.all(servers.map((server) => worker(server)));
  for (const run of queue.splice(0)) results.push(unstarted(run, `no server left (${retired.join("; ") || "none was free"})`));
  return results.sort((a, b) => a.run - b.run);
}

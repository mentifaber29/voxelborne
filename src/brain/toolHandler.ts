import type { ToolDefinition } from "./llm/types";

/**
 * Tools a task's loop offers beside its own and the talking tools (BrainOptions.extra), and what
 * comes with them: the loop offers `tools` and passes their calls to `execute`; `pending()` is put
 * into the conversation before each turn (news since the model last looked); `context()` goes into
 * every new context after the memory digest (the first message, a resumed one, after a compaction);
 * `holdFinish` may hold a finish back once (its text is the tool's answer). Phase 5h's sub-agents
 * (src/brain/spawn/) are one; without a handler the loop is as before.
 */
export interface ToolHandler {
  readonly tools: readonly ToolDefinition[];
  execute(name: string, args: unknown): Promise<string>;
  pending(): string | null;
  context?(): string;
  holdFinish?(success: boolean): string | null;
  /**
   * For the planning step of a task split among sub-agents (5h's plan_split): what these tools mean
   * for a split, every sub-agent having them too (w6: a settlement's packages are built by several
   * agents at once); null when nothing.
   */
  splitHint?(): string | null;
  /**
   * ct32: how many agents the owner asked for this task, the agent that has it included, where
   * these tools know it better than the task's words do (a town's site manager: the builders the
   * owner named for every manager are in the town, not in the manager's one sentence of a task);
   * null when they know none.
   */
  askedAgents?(): number | null;
  /**
   * mp1: for a handler whose answers come from another process (a sub-agent in a worker process: its
   * hive is in the team's main process, src/brain/spawn/workers.ts). Called and awaited right before
   * the loop reads `pending` ("turn"), `context` ("context") or `holdFinish` ("finish"), so that those
   * stay the plain reads they are. A handler of the loop's own process has none, and the loop then
   * awaits nothing there.
   */
  prepare?(what: "turn" | "context" | "finish"): Promise<void>;
  /**
   * chat5: ends a wait of these tools that is running now (wait_build, wait_agents, work_packages, a
   * district's planning): the tool returns at once with what it knows, and what it waited for goes on
   * by itself. Called when the agent has to take its next turn now: an owner's line that needs it to
   * act, a stop. Returns whether a wait was ended. A handler with no tool that waits has none.
   */
  wake?(reason: string): boolean;
}

/**
 * chat5: a wait a tool can be woken from. Before, a tool that waited (up to ten minutes for a build)
 * kept its agent deaf: a line of its owner was read when the wait was over, and a stop did not cut it.
 */
export class Waker {
  private readonly sleepers = new Set<(reason: string | null) => void>();

  /** Ends every wait that runs now; false when none does (a wake is for the wait that runs, not for a later one). */
  wake(reason: string): boolean {
    const sleepers = [...this.sleepers];
    for (const done of sleepers) done(reason);
    return sleepers.length > 0;
  }

  /** Waits `ms`, or until one of `until` settles: null then; the reason when woken before. */
  async wait(ms: number, ...until: Array<Promise<unknown>>): Promise<string | null> {
    let done!: (reason: string | null) => void;
    const woken = new Promise<string | null>((resolve) => (done = resolve));
    const timer = setTimeout(() => done(null), ms);
    this.sleepers.add(done);
    try {
      return await Promise.race([woken, ...until.map((p) => p.then(() => null, () => null))]);
    } finally {
      clearTimeout(timer);
      this.sleepers.delete(done);
    }
  }
}

/**
 * Two handlers as one (w6: a hive member's own task tools, the build and package tools, beside the
 * hive's spawn tools): both lists of tools (the first's where a name is in both), each call to the
 * one that offers it, both news and contexts, and a finish held back by either. Null when both are.
 */
export function combineHandlers(first: ToolHandler | null, second: ToolHandler | null): ToolHandler | null {
  if (!first) return second;
  if (!second) return first;
  const a = first;
  const b = second;
  const joined = (x: string | null | undefined, y: string | null | undefined): string | null => [x, y].filter((s): s is string => !!s && s.length > 0).join("\n\n") || null;
  // mp1: only when one of the two has it, so that two handlers of this process stay without.
  const prepare = a.prepare || b.prepare ? async (what: "turn" | "context" | "finish"): Promise<void> => {
    await a.prepare?.(what);
    await b.prepare?.(what);
  } : null;
  // chat5: only when one of the two has a tool that waits.
  const wake = a.wake || b.wake ? (reason: string): boolean => {
    const first = a.wake?.(reason) ?? false;
    return (b.wake?.(reason) ?? false) || first;
  } : null;
  return {
    ...(prepare ? { prepare } : {}),
    ...(wake ? { wake } : {}),
    get tools() {
      const names = new Set(a.tools.map((t) => t.name));
      return [...a.tools, ...b.tools.filter((t) => !names.has(t.name))];
    },
    execute: (name, args) => (a.tools.some((t) => t.name === name) ? a.execute(name, args) : b.execute(name, args)),
    pending: () => joined(a.pending(), b.pending()),
    context: () => joined(a.context?.(), b.context?.()) ?? "",
    holdFinish: (success) => a.holdFinish?.(success) ?? b.holdFinish?.(success) ?? null,
    splitHint: () => joined(a.splitHint?.(), b.splitHint?.()),
    askedAgents: () => a.askedAgents?.() ?? b.askedAgents?.() ?? null
  };
}

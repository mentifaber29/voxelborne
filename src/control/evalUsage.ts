import { execFileSync } from "node:child_process";
import path from "node:path";
import type { LlmClient, LlmRequest, LlmResponse, LlmUsage } from "../brain/llm/types";
import { Budget, LEDGER_FILE_NAME, type BudgetedClient } from "./budget";
import type { UsageSource } from "./types";
import type { UsageSink } from "./wire";

/**
 * 6v: an eval run's model calls in the owner's ledger (`<memory>/budget.json`, src/control/budget.ts),
 * in the statistics only. The owner's word (2026-11-22), asked whether eval runs count in the totals
 * and in the budget's limit, translated: "Only in the statistics".
 *
 * - Every call of the run's agents, their sub-agents, the planning step and the designs through /v1
 *   is recorded as kind "eval", under the run (scenario, agent, run number, server, start) and the
 *   bot that made it, by model, by minute, and in dollars at the settings' prices; the ledger is
 *   written under its file lock as for the agents.
 * - Never limited: the client has no `limit`, refuses no call, and the ledger keeps the eval runs'
 *   tokens and dollars apart from what the limit counts. A ledger that cannot be written never stops
 *   a run either: the run's trace says so once (`usage_ledger_error`).
 * - One ledger for every checkout (ledgerRoot): an eval run from a round's worktree or from the
 *   coordinator's snapshot records into the ledger the dashboard of the main checkout reads.
 */

/** src/control -> the repository root, the same from tsx and from dist/. */
const REPO_ROOT = path.resolve(__dirname, "..", "..");

/** The variable that names the owner's memory directory for an eval run from a copy of the code (a snapshot). */
export const LEDGER_DIR_VARIABLE = "EVAL_LEDGER_DIR";

const checkouts = new Map<string, string | null>();

/**
 * The main checkout of the git repository `dir` belongs to: itself in the main checkout, the main
 * one from a worktree of it (as src/server/servers.ts finds the worlds); null outside any repository
 * (a snapshot, a copy without .git) or when git cannot be asked. Asked once per directory.
 */
export function mainCheckoutOf(dir: string): string | null {
  const known = checkouts.get(dir);
  if (known !== undefined) return known;
  let found: string | null = null;
  try {
    const out = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 10_000, windowsHide: true }).trim();
    // The common directory of a checkout is its .git; anything else (a bare repository, GIT_DIR elsewhere) is no checkout.
    if (out && path.basename(out) === ".git") found = path.dirname(path.resolve(out));
  } catch {
    found = null;
  }
  checkouts.set(dir, found);
  return found;
}

export interface LedgerRoot {
  /** The directory of the ledger (budget.json) and of the settings whose prices it counts at. */
  dir: string;
  /** Where it came from: the variable for snapshots, BRAIN_MEMORY_DIR, the main checkout's memory/, or this checkout's when it is in no repository. */
  from: typeof LEDGER_DIR_VARIABLE | "BRAIN_MEMORY_DIR" | "main checkout" | "this checkout";
}

/**
 * Where an eval run records its calls: the owner's memory directory, which the dashboard of the
 * main checkout (`npm run control`) reads.
 *
 * 1. EVAL_LEDGER_DIR, set: there (the coordinator sets it in a snapshot's .env, a copy that is no checkout);
 * 2. BRAIN_MEMORY_DIR, set: there, as `npm run agent` and `npm run control` take it;
 * 3. else memory/ of the main checkout, also from a worktree under .worktrees/ (git's common directory);
 * 4. else (no repository) memory/ of this copy, as before.
 *
 * `npm run agent` and `npm run control` keep src/brain/config.ts memoryRoot: in the main checkout it
 * is this same directory, so nothing moves there.
 */
export function ledgerRoot(env: NodeJS.ProcessEnv = process.env, repoRoot: string = REPO_ROOT): LedgerRoot {
  const own = (env[LEDGER_DIR_VARIABLE] ?? "").trim();
  if (own) return { dir: path.resolve(own), from: LEDGER_DIR_VARIABLE };
  const memory = (env.BRAIN_MEMORY_DIR ?? "").trim();
  if (memory) return { dir: path.resolve(memory), from: "BRAIN_MEMORY_DIR" };
  const main = mainCheckoutOf(repoRoot);
  if (main) return { dir: path.join(main, "memory"), from: "main checkout" };
  return { dir: path.join(repoRoot, "memory"), from: "this checkout" };
}

/** What names an eval run in the ledger. */
export interface EvalRunName {
  scenario: string;
  agent: string;
  run: number;
  /** "server 5", or the address without a pool server. */
  server: string;
  /** When the run started; in the name, so two invocations of the same run are two rows. */
  startedAt?: Date;
}

/** What an agent adapter gets of the run's ledger (AgentRunContext.ledger). */
export interface RunLedger {
  /** The client recording each call as the run's and `who`'s (a bot): never limited, never refused. A sub-agent's or the planning step's (`as`) are named so. */
  client(inner: LlmClient, who: string): LlmClient;
  /** For the build tools' designs through /v1 (BuildToolsOptions.usage): never refused, recorded as the run's. */
  designs(): UsageSink;
}

const pad = (n: number): string => String(n).padStart(2, "0");

/** "t2-stone-pickaxe/brain run 1, server 5, 11-22 03:41" (the local time, as the run's folder under runs/ has it). */
export function evalRunLabel(name: EvalRunName): string {
  const t = name.startedAt ?? new Date();
  return `${name.scenario}/${name.agent} run ${name.run}, ${name.server}, ${pad(t.getMonth() + 1)}-${pad(t.getDate())} ${pad(t.getHours())}:${pad(t.getMinutes())}`;
}

export class EvalLedger implements RunLedger {
  readonly budget: Budget;
  readonly root: LedgerRoot;
  /** The run as the ledger names it. */
  readonly run: string;
  private problem: ((message: string) => void) | null = null;
  private told = false;

  constructor(name: EvalRunName, options: { env?: NodeJS.ProcessEnv; repoRoot?: string; now?: () => Date } = {}) {
    this.root = ledgerRoot(options.env ?? process.env, options.repoRoot);
    this.budget = new Budget({ root: this.root.dir, ...(options.now ? { now: options.now } : {}) });
    this.run = evalRunLabel(name);
  }

  get file(): string {
    return path.join(this.root.dir, LEDGER_FILE_NAME);
  }

  /** Where a ledger that cannot be written is told (the run's trace); once a run. */
  onProblem(tell: (message: string) => void): void {
    this.problem = tell;
  }

  /** The source of a call of `who` in this run. */
  source(who: string, building?: { key: string; label: string }): UsageSource {
    return { kind: "eval", who: `${this.run}: ${who}`, ...(building ? { building: building.key, label: building.label } : {}) };
  }

  /** Records one call; a ledger that cannot be written is told once and never stops the run. */
  record(model: string, usage: LlmUsage, source: UsageSource): void {
    try {
      this.budget.record(model, usage, source);
    } catch (error) {
      if (this.told) return;
      this.told = true;
      this.problem?.(`the run's model calls could not be recorded in ${this.file}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  client(inner: LlmClient, who: string): LlmClient {
    return evalClient(inner, this, who);
  }

  designs(): UsageSink {
    return {
      spent: () => null,
      record: (model, usage, source) => {
        // A key of the run's own: every run's first design is "design-1", as an agent's of npm run agent is.
        const name = (source.building ?? "design/unnamed").replace(/^design\//, "");
        this.record(model, usage, this.source(source.who, { key: `eval/${this.run}/${name}`, label: `${this.run}: ${source.label ?? name}` }));
      }
    };
  }

  /** What the run still holds back (its lock was busy) into the file, at the run's end. */
  close(): void {
    try {
      if (!this.budget.flush()) this.problem?.(`the last model calls of the run could not be written into ${this.file}: its lock stayed busy`);
    } catch (error) {
      this.problem?.(`the last model calls of the run could not be written into ${this.file}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

/**
 * A client whose calls go to the run's ledger as `who`'s. No `limit`: the run's own scenario budget
 * is the harness's to keep, the owner's never stops it. `as` names a sub-agent's or the planning
 * step's calls on the same client (the hive asks it, src/brain/spawn/hive.ts countedAs).
 */
function evalClient(inner: LlmClient, ledger: EvalLedger, who: string): BudgetedClient {
  return {
    name: inner.name,
    // warm1: a keep-alive goes into the run's ledger as any call does.
    ...(inner.warms ? { warms: true } : {}),
    async complete(request: LlmRequest): Promise<LlmResponse> {
      const response = await inner.complete(request);
      ledger.record(inner.name, response.usage, ledger.source(who));
      return response;
    },
    as: (source) => evalClient(inner, ledger, source.who)
  };
}

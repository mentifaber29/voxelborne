// Whether compose would make a server's container again, and what it would change. Found by the
// first live test (2026-11-26, docs/phases/ctl1d.md): a start is `docker compose up -d`, so compose
// makes the container again whenever compose.yaml, .env or a setting changed since it was made.
// Server 9's container had VIEW_DISTANCE 10, compose.yaml said 12, and the card said nothing: it
// compared the page's four settings only.
//
// Asked of compose itself, with the variables a start would give it: its hash of the service
// (`docker compose config --hash`) against the hash it wrote on the container, which is what `up`
// compares. Only when they differ is compose's configuration read, to name the variables. Both are
// reads; nothing is made or changed.
//
// A look at the pool comes every few seconds, so compose's answers are kept per server until what
// they depend on changes: compose.yaml and the .env beside it (compose reads that file itself at
// every call; each by its time and size), the server's settings and its world's directory. The
// environment compose runs in is the supervisor's own for as long as it runs.
import fs from "node:fs";
import path from "node:path";
import { COMPOSE_FILE, composeHash, composeVariables, variableChanges, type Container, type DockerRun, type VariableChange } from "../server/dockerPool";
import type { PoolServer } from "../server/pool";

export interface RemakeLook {
  /** compose's hash is not the container's: `up` makes the container again. */
  differs: boolean;
  /** compose.yaml's variables whose value is not the container's (none named when only something else differs). */
  changes: VariableChange[];
}

/**
 * After a question failed, compose is asked nothing new for this long: a missing MC_EULA fails for
 * every server at every look, and a compose that hangs would hold every look for its timeout.
 */
export const RETRY_FAILED_MS = 30000;

interface Kept<T> {
  key: string;
  answer: Promise<T>;
}

function fileStamp(file: string): string {
  try {
    const stat = fs.statSync(file);
    return `${stat.mtimeMs}:${stat.size}`;
  } catch {
    return "none";
  }
}

/**
 * What compose reads from the disk, as it is now: compose.yaml and the .env beside it, each by its
 * time and size, which change when the file is edited.
 */
export function composeStamp(file: string = COMPOSE_FILE): string {
  return `${fileStamp(file)}|${fileStamp(path.join(path.dirname(file), ".env"))}`;
}

export class RemakeWatch {
  private readonly hashes = new Map<number, Kept<string>>();
  private readonly variables = new Map<number, Kept<Map<string, string>>>();
  /** The last question that failed: when it failed, and with what. */
  private failed: { at: number; error: unknown } | null = null;

  constructor(
    private readonly docker: DockerRun,
    private readonly o: { stamp?: () => string; now?: () => number } = {}
  ) {}

  private now(): number {
    return this.o.now?.() ?? Date.now();
  }

  private kept<T>(store: Map<number, Kept<T>>, n: number, key: string, ask: () => Promise<T>): Promise<T> {
    const have = store.get(n);
    if (have && have.key === key) return have.answer;
    // Nothing new is asked for a while after a failure: said again as it failed.
    if (this.failed && this.now() - this.failed.at < RETRY_FAILED_MS) return Promise.reject(this.failed.error);
    const entry: Kept<T> = { key, answer: ask() };
    store.set(n, entry);
    entry.answer.catch((error: unknown) => {
      // Counted from when it failed, not from when it was asked (a timeout fails late); asked again after the wait.
      this.failed = { at: this.now(), error };
      if (store.get(n) === entry) store.delete(n);
    });
    return entry.answer;
  }

  /**
   * What `up` would do with `container` for the variables in `env` (dockerPool's composeEnv, with the
   * server's settings in `settings` and its world in `dataDir`: both are in `env` already, and are
   * what an answer is kept by). null for a container compose wrote no hash on. Throws compose's words
   * when it cannot say (a variable compose.yaml requires is missing).
   */
  async look(server: PoolServer, container: Container, env: NodeJS.ProcessEnv, settings: Record<string, string>, dataDir: string): Promise<RemakeLook | null> {
    if (!container.configHash) return null;
    const key = JSON.stringify([this.o.stamp?.() ?? composeStamp(), dataDir, Object.entries(settings).sort(([a], [b]) => a.localeCompare(b))]);
    const hash = await this.kept(this.hashes, server.n, key, () => composeHash(this.docker, server, env));
    if (hash === container.configHash) return { differs: false, changes: [] };
    // The hash says it all; the variables only name what differs, so a failed read of them names nothing.
    const wanted = await this.kept(this.variables, server.n, key, () => composeVariables(this.docker, server, env)).catch(() => null);
    return { differs: true, changes: wanted ? variableChanges(container.variables, wanted) : [] };
  }
}

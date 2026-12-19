import http from "node:http";
import { PEER_KINDS, passOn } from "./answerFilter";
import type { Registry } from "./registry";
import type { PeersView, PeerView, ProcessSummary, RegistryEntry } from "./types";

/**
 * The other processes, as the page's own service sees them (w7b): every service is a hub. It lists
 * the registry's processes with a summary from each (`GET /control/summary` on its port), and passes
 * `/control/peers/<id>/...` on to that process's `/control/...`, the event stream included. The page
 * talks only to the service that served it, so the writes are checked there as before (server.ts)
 * and go on without the browser's Origin, as /api does to the planner.
 *
 * A process is listed while its service answers as itself. One whose port refuses or answers as
 * another process (its service stopped, its pid reused) is left out; one that does not answer in
 * time (an event loop busy with pathfinding) stays, marked, with the last summary it gave.
 */

export interface PeersOptions {
  registry: Registry;
  /** This process's id in the registry, once it registered. */
  selfId: () => string | null;
  selfSummary: () => ProcessSummary;
  /** How long a summary may take. Default 1.5 s. */
  timeoutMs?: number;
}

type Answer = { ok: true; summary: ProcessSummary } | { ok: false; gone: boolean; problem: string };

/** Only loopback: a registry entry never sends a request elsewhere. */
const PEER_HOST = "127.0.0.1";

function getJson(port: number, path: string, timeoutMs: number): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    const req = http.get({ hostname: PEER_HOST, port, path, headers: { host: `${PEER_HOST}:${port}`, accept: "application/json" }, timeout: timeoutMs }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => {
        try {
          resolve({ status: res.statusCode ?? 0, body: JSON.parse(Buffer.concat(chunks).toString("utf8")) });
        } catch (error) {
          reject(error);
        }
      });
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" })));
    req.on("error", reject);
  });
}

export class Peers {
  private readonly last = new Map<string, ProcessSummary>();
  private readonly timeoutMs: number;

  constructor(private readonly o: PeersOptions) {
    this.timeoutMs = o.timeoutMs ?? 1500;
  }

  get registryDir(): string {
    return this.o.registry.dir;
  }

  /** A listed process by id (the page's own included), or null. */
  entry(id: string): RegistryEntry | null {
    return this.o.registry.get(id);
  }

  private async ask(entry: RegistryEntry): Promise<Answer> {
    try {
      const { status, body } = await getJson(entry.port, "/control/summary", this.timeoutMs);
      const summary = body as ProcessSummary;
      if (status !== 200 || typeof summary !== "object" || summary === null) return { ok: false, gone: true, problem: `port ${entry.port} answers ${status}, not as a control service` };
      if (summary.id !== entry.id) return { ok: false, gone: true, problem: `port ${entry.port} is another process's now` };
      return { ok: true, summary };
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ETIMEDOUT") return { ok: false, gone: false, problem: `busy: no answer within ${(this.timeoutMs / 1000).toLocaleString("en-US")} s` };
      if (code === "ECONNREFUSED" || code === "ECONNRESET") return { ok: false, gone: true, problem: `port ${entry.port} is closed` };
      return { ok: false, gone: false, problem: error instanceof Error ? error.message : String(error) };
    }
  }

  async view(): Promise<PeersView> {
    const self = this.o.selfId();
    const entries = this.o.registry.list();
    const answers = await Promise.all(entries.map((e) => (e.id === self ? Promise.resolve<Answer>({ ok: true, summary: this.o.selfSummary() }) : this.ask(e))));
    const processes: PeerView[] = [];
    entries.forEach((entry, i) => {
      const answer = answers[i];
      if (answer.ok) {
        this.last.set(entry.id, answer.summary);
        processes.push({ entry, self: entry.id === self, summary: answer.summary, answering: true, problem: null });
      } else if (!answer.gone) {
        processes.push({ entry, self: false, summary: this.last.get(entry.id) ?? null, answering: false, problem: answer.problem });
      } else {
        this.last.delete(entry.id);
      }
    });
    // A page served by an unregistered service (CONTROL_PORT set in a test) still sees itself.
    if (self === null) {
      const summary = this.o.selfSummary();
      processes.unshift({ entry: { version: 1, id: "self", pid: summary.pid, hostname: "", port: 0, kind: summary.kind, label: summary.label, server: summary.server, checkout: "", startedAt: summary.startedAt }, self: true, summary, answering: true, problem: null });
    }
    for (const id of [...this.last.keys()]) if (!entries.some((e) => e.id === id)) this.last.delete(id);
    return { self, processes, registry: this.o.registry.dir };
  }

  /**
   * Passes one request on to a listed process: `rest` is the path after /control/ (with the query).
   * The caller checked the write. The browser's Origin, cookies, Authorization and its supervisor key
   * stay here; of the answer only the types and headers of answerFilter.ts come back (ctl1b: any
   * container can list a process, and its answer would otherwise run under the dashboard's address).
   */
  proxy(req: http.IncomingMessage, res: http.ServerResponse, entry: RegistryEntry, rest: string, onError: (status: number, detail: string) => void): void {
    passOn({ req, res, hostname: PEER_HOST, port: entry.port, path: `/control/${rest}`, allowed: PEER_KINDS, who: `${entry.label} (pid ${entry.pid})`, fail: onError, down: (reason) => `${entry.label} (pid ${entry.pid}) does not answer on port ${entry.port}: ${reason}; it may have ended` });
  }
}

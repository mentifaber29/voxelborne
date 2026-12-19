import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import type { Budget } from "./budget";
import { IconSource } from "../overlay/icons";
import { PLANNER_KINDS, passOn } from "./answerFilter";
import { HubError, type ControlHub } from "./hub";
import type { Peers } from "./peers";
import { SettingsError, saveSettings } from "./settings";
import { servePage } from "./staticPage";
import { readStore, statsFile } from "../stats/store";
import type { RunStatsView } from "../stats/types";
import type { ControlError, PeersView, SettingsSaved, TraceEventView, UsageKind, UsageSource } from "./types";

/** What a told call may be for (POST /control/usage, w9). */
/** What POST /control/usage takes; not "eval" (6v): an eval run writes the ledger itself, and nothing told over HTTP escapes the limit. */
const USAGE_KINDS: readonly UsageKind[] = ["agent", "planning", "design", "composer", "drafter", "other"];

/**
 * The control service's HTTP side, on 127.0.0.1 only:
 *
 * - `/control/...`: the agents' state, a stream of everything that happens (Server-Sent Events),
 *   the settings and the budget, and the owner's tasks for the agents;
 * - `/` and `/static/...`: the dashboard (pipeline/ui's build, the same page the planner serves);
 * - `/overlay?agent=<name>`: the overlay alone (ov1), on a transparent page for a recorder;
 * - `/control/icons/<item>` and `/control/textures/<path>`: item icons from the owner's client jar;
 * - `/control/font`: the table of the game's font from the same jar (ov3b: the overlay's chat lines);
 * - `/control/runs`: the eval runs' statistics (stats1, src/stats/), for the Runs tab;
 * - `/control/board` and `POST /control/board/tasks`, `POST /control/board/tasks/<b n>/cancel`: the team's
 *   board (ctl4), read and written as `npm run agent -- --add --team` and `--cancel b<n>` do;
 * - `/control/agents/<name>/decisions[/<id>/images/<index>]`: the fortress search's navigator
 *   decisions and their images (nav1, src/control/navDecisions.ts), for the Navigator tab;
 * - `/api/...`: passed on to the build pipeline's planner, so that one page shows both;
 * - `/control/supervisor/...`: not here (ctl1c): the Control page is the supervisor's own, on the PC;
 *   this service answers every such request with a 404 that names the supervisor's address, and
 *   passes nothing to it.
 *
 * Writes come only from the dashboard itself: a write must be JSON (a page elsewhere cannot send
 * that without the browser asking first, and nothing here answers that question), and a browser's
 * `Origin` must be this service's own (or the UI's dev server). The `Host` must be a loopback name,
 * so a site that points its own name at 127.0.0.1 gets nothing. `readOnly` refuses every write.
 */

export interface ControlServerOptions {
  hub: ControlHub;
  budget: Budget;
  /** BRAIN_MEMORY_DIR: the settings file is written there. */
  root: string;
  /** 0: a free port (tests). */
  port: number;
  readOnly?: boolean;
  /** pipeline/ui's build output; null or missing: a page that says how to build it. */
  uiDir?: string | null;
  /** The planner the /api requests go to. */
  plannerUrl: string;
  /** Origins besides this service's own that may write (the UI's dev server). */
  extraOrigins?: readonly string[];
  /** The other processes (w7b): /control/peers lists them, /control/peers/<id>/... reaches them. */
  peers?: Peers | null;
  /**
   * ov1: where the overlay's item icons come from (the owner's client jar, src/overlay/icons.ts);
   * undefined opens the default jar at the first icon asked for, null serves none.
   */
  icons?: IconSource | null;
  /** stats1: the run statistics' store; undefined: RUN_STATS_FILE's (src/stats/store.ts), null: none. */
  runStats?: string | null;
  /** ctl1c: where the Control page lives (the supervisor's page, `http://127.0.0.1:<port>/#/control`), named in the 404 of /control/supervisor/...; undefined: the default port's. */
  supervisorPage?: string;
}

export interface RunningControlServer {
  url: string;
  port: number;
  close(): Promise<void>;
}

/** The UI's dev server (`npm run dev` in pipeline/ui), which passes /control on to this service. */
export const DEV_ORIGINS = ["http://127.0.0.1:5173", "http://localhost:5173"];

const MAX_BODY = 512 * 1024;
/** A stream that stopped reading is closed rather than buffered without end. */
const MAX_BUFFERED = 8 * 1024 * 1024;


/**
 * ctl1b: the page and its files. The paired browser's supervisor key lives under this address, so the
 * page is framed by no other page, and runs only its own scripts: no inline script, nothing from
 * elsewhere (the build has none; the overlay and the fallback page have inline styles).
 */
export const PAGE_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join("; ");
const PAGE_HEADERS = { "X-Content-Type-Options": "nosniff", "Content-Security-Policy": PAGE_POLICY } as const;

function send(res: http.ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Content-Length": Buffer.byteLength(text) });
  res.end(text);
}

const fail = (res: http.ServerResponse, status: number, detail: string): void => send(res, status, { detail } satisfies ControlError);

class RequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

function readJson(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new RequestError(413, `the body is larger than ${MAX_BODY / 1024} KiB`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8");
      if (!text.trim()) return resolve({});
      try {
        resolve(JSON.parse(text));
      } catch (error) {
        reject(new RequestError(400, `the body is not valid JSON (${error instanceof Error ? error.message : String(error)})`));
      }
    });
    req.on("error", reject);
  });
}


/** The first part of a path as the service reads it (decoded): "%73upervisor" is "supervisor". */
function firstSegment(rest: string): string {
  // The first part that is not empty: "/control/peers/self//supervisor" is read as ".../supervisor" there.
  const first = rest.split("/").filter(Boolean)[0] ?? "";
  try {
    return decodeURIComponent(first);
  } catch {
    return first;
  }
}

/** The Control page's address when no other is named: the supervisor's default port (src/supervisor/config.ts). */
const DEFAULT_SUPERVISOR_PAGE = "http://127.0.0.1:8780/#/control";

export function startControlServer(o: ControlServerOptions): Promise<RunningControlServer> {
  const streams = new Set<http.ServerResponse>();
  let icons: IconSource | null | undefined = o.icons;
  const iconSource = (): IconSource | null => {
    if (icons === undefined) icons = IconSource.open();
    return icons;
  };
  let port = o.port;
  const origins = (): Set<string> => new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`, `http://[::1]:${port}`, ...(o.extraOrigins ?? DEV_ORIGINS)]);
  const hostAllowed = (host: string | undefined): boolean => !!host && [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`].includes(host.toLowerCase());

  /** Why this write is refused, or null. */
  /** A call the pipeline tells (POST /control/usage), checked field by field. */
  function usageOf(raw: unknown): { model: string; usage: { inputTokens: number; cachedInputTokens: number; outputTokens: number }; source: UsageSource } {
    const b = (raw ?? {}) as Record<string, unknown>;
    const count = (v: unknown, name: string): number => {
      if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 1e9) throw new RequestError(422, `${name} must be a whole number from 0 to 1e9`);
      return v;
    };
    const text = (v: unknown, name: string, max: number): string => {
      if (typeof v !== "string" || v.trim() === "" || v.length > max) throw new RequestError(422, `${name} must be a text of 1 to ${max} characters`);
      return v.trim();
    };
    const src = (b.source ?? {}) as Record<string, unknown>;
    const kind = src.kind;
    if (!USAGE_KINDS.includes(kind as UsageKind)) throw new RequestError(422, `source.kind must be one of ${USAGE_KINDS.join(", ")}`);
    const inputTokens = count(b.inputTokens, "inputTokens");
    const cachedInputTokens = Math.min(count(b.cachedInputTokens ?? 0, "cachedInputTokens"), inputTokens);
    const source: UsageSource = {
      kind: kind as UsageKind,
      who: text(src.who, "source.who", 120),
      ...(src.building !== undefined ? { building: text(src.building, "source.building", 200) } : {}),
      ...(src.label !== undefined ? { label: text(src.label, "source.label", 200) } : {})
    };
    return { model: text(b.model, "model", 100), usage: { inputTokens, cachedInputTokens, outputTokens: count(b.outputTokens, "outputTokens") }, source };
  }

  function writeRefused(req: http.IncomingMessage, needJson: boolean): RequestError | null {
    if (o.readOnly) return new RequestError(403, "this control service is read-only (CONTROL_READONLY=on)");
    const origin = req.headers.origin;
    if (origin && !origins().has(origin)) return new RequestError(403, `writes are taken only from the dashboard itself, not from ${origin}`);
    if (needJson && !/^application\/json\b/i.test(req.headers["content-type"] ?? "")) return new RequestError(415, "a write must be sent as application/json");
    return null;
  }

  function stream(req: http.IncomingMessage, res: http.ServerResponse, url: URL): void {
    const since = Number(req.headers["last-event-id"] ?? url.searchParams.get("since") ?? 0) || 0;
    res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
    streams.add(res);
    const write = (event: string, data: unknown, id?: number): void => {
      if (res.writableLength > MAX_BUFFERED) {
        res.destroy();
        return;
      }
      res.write(`${id !== undefined ? `id: ${id}\n` : ""}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    res.write("retry: 2000\n\n");
    write("state", o.hub.state());
    for (const event of o.hub.eventsSince(since)) write("trace", event, event.seq);
    const off = o.hub.subscribe((event, data) => write(event, data, event === "trace" ? (data as TraceEventView).seq : undefined));
    const ping = setInterval(() => res.write(": ping\n\n"), 15_000);
    const end = (): void => {
      off();
      clearInterval(ping);
      streams.delete(res);
    };
    req.on("close", end);
    res.on("close", end);
  }

  /** Without a registry (a test, CONTROL_PORT=off has no service at all): this process alone. */
  async function peersView(): Promise<PeersView> {
    if (o.peers) return o.peers.view();
    const summary = o.hub.summary();
    return { self: summary.id, processes: [{ entry: { version: 1, id: summary.id ?? "self", pid: summary.pid, hostname: "", port, kind: summary.kind, label: summary.label, server: summary.server, checkout: "", startedAt: summary.startedAt }, self: true, summary, answering: true, problem: null }], registry: "" };
  }

  /** /control/peers/<id>/<rest>: this process's own /control/<rest>, or another's through the proxy. */
  async function toPeer(req: http.IncomingMessage, res: http.ServerResponse, url: URL, id: string): Promise<void> {
    // The rest as the page sent it, still encoded: an agent's name with a space stays one segment.
    const rest = url.pathname.split("/").slice(4).join("/");
    // ctl1: the supervisor is one for the PC and is reached through the page's own service only, never
    // through a process (another's service may be an agent's, in a container without the token).
    if (firstSegment(rest) === "supervisor") throw new RequestError(400, "the supervisor is reached through /control/supervisor/... of this page's own service, not through a process");
    if (id === "self" || id === o.hub.processId()) return control(req, res, new URL(`/control/${rest}${url.search}`, url));
    // Read as the other process reads it (decoded): "%70eers" is "peers" there.
    if (firstSegment(rest) === "peers") throw new RequestError(400, "a process's own peers are these: ask /control/peers here");
    const entry = o.peers?.entry(id) ?? null;
    if (!entry) throw new RequestError(404, `no process ${id} in the registry: it ended`);
    if (req.method !== "GET" && req.method !== "HEAD") {
      const refused = writeRefused(req, true);
      if (refused) throw refused;
    }
    o.peers?.proxy(req, res, entry, `${rest}${url.search}`, (status, detail) => fail(res, status, detail));
  }

  async function control(req: http.IncomingMessage, res: http.ServerResponse, url: URL): Promise<void> {
    const method = req.method ?? "GET";
    const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    // parts[0] is "control"
    const route = parts.slice(1);
    if (method === "GET" && route.length === 1 && route[0] === "state") return send(res, 200, o.hub.state());
    if (method === "GET" && route.length === 1 && route[0] === "events") return stream(req, res, url);
    if (method === "GET" && route.length === 1 && route[0] === "summary") return send(res, 200, o.hub.summary());
    // ov1: the overlay's icons, read from the owner's own client jar (none in the repository).
    if (method === "GET" && ((route[0] === "icons" && route.length === 2) || (route[0] === "textures" && route.length >= 2))) {
      const source = iconSource();
      const name = route.slice(1).join("/").replace(/\.png$/, "");
      const png = source ? (route[0] === "icons" ? source.icon(name) : source.texture(name)) : null;
      if (!png) throw new RequestError(404, source ? `no icon for ${name}` : "no Minecraft client jar here for icons (MC_CLIENT_JAR)");
      res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "public, max-age=3600", "Content-Length": png.length });
      res.end(png);
      return;
    }
    // ov3b: the game's font for the overlay's chat, from the same jar: its table here, its pictures as textures.
    if (method === "GET" && route.length === 1 && route[0] === "font") {
      const source = iconSource();
      const table = source?.fontTable() ?? null;
      if (!table) throw new RequestError(404, source ? "the client jar has no bitmap font" : "no Minecraft client jar here for the font (MC_CLIENT_JAR)");
      return send(res, 200, table);
    }
    // stats1: every eval run's record, read from the store at each request (a few hundred small lines).
    if (method === "GET" && route.length === 1 && route[0] === "runs") {
      const file = o.runStats === undefined ? statsFile() : o.runStats;
      const view: RunStatsView = file ? { file, ...readStore(file) } : { file: null, records: [], problems: ["RUN_STATS_FILE is off: no run statistics are kept"] };
      return send(res, 200, view);
    }
    // ctl1c: the Control page is the supervisor's own page; nothing goes to it from here, no key and no code.
    if (route[0] === "supervisor") return send(res, 404, { detail: `the Control page lives at the supervisor on this PC: ${o.supervisorPage ?? DEFAULT_SUPERVISOR_PAGE}`, supervisor: o.supervisorPage ?? DEFAULT_SUPERVISOR_PAGE });
    if (route[0] === "peers") {
      if (method === "GET" && route.length === 1) return send(res, 200, await peersView());
      if (route.length >= 3) return toPeer(req, res, url, route[1]);
    }
    if (route.length === 1 && route[0] === "settings") {
      if (method === "GET") return send(res, 200, o.hub.state().settings);
      if (method === "PUT") {
        const refused = writeRefused(req, true);
        if (refused) throw refused;
        const body = await readJson(req);
        try {
          saveSettings(o.root, body);
        } catch (error) {
          if (error instanceof SettingsError) throw new RequestError(422, error.message);
          throw error;
        }
        o.hub.settingsChanged();
        const saved: SettingsSaved = {
          settings: o.hub.state().settings,
          live: ["the budget's limits", "the prices"],
          nextStart: ["multi-agent mode and its limits", "the perception profile", "the build presets (read when a structure is requested, from w4)"]
        };
        return send(res, 200, saved);
      }
    }
    // w9: one budget over the agents and the pipeline. The usage tab's report; the planner's calls
    // told (an accounting, so taken in read-only mode too, but never from another page); and the
    // planner's question before a call.
    if (method === "GET" && route.length === 1 && route[0] === "usage") return send(res, 200, o.budget.report());
    if (method === "POST" && route.length === 1 && route[0] === "usage") {
      const origin = req.headers.origin;
      if (origin && !origins().has(origin)) throw new RequestError(403, `usage is taken only from the pipeline and the dashboard, not from ${origin}`);
      if (!/^application\/json\b/i.test(req.headers["content-type"] ?? "")) throw new RequestError(415, "usage must be sent as application/json");
      const told = usageOf(await readJson(req));
      o.budget.record(told.model, told.usage, told.source);
      o.hub.budgetChanged();
      return send(res, 200, { recorded: true, exhausted: o.budget.exhausted() });
    }
    if (method === "GET" && route.length === 2 && route[0] === "budget" && route[1] === "allow") {
      const reason = o.budget.exhausted();
      return send(res, 200, { allowed: reason === null, reason });
    }
    if (method === "POST" && route.length === 2 && route[0] === "budget" && route[1] === "reset") {
      const refused = writeRefused(req, true);
      if (refused) throw refused;
      await readJson(req);
      o.budget.reset();
      o.hub.budgetChanged();
      return send(res, 200, o.budget.view());
    }
    // ctl4: the team's board, as the agents' queues: read with the state (and its own event), written as
    // `--add --team` and `--cancel b<n>` do, under the same checks as a task for one agent.
    if (route[0] === "board") {
      if (method === "GET" && route.length === 1) return send(res, 200, o.hub.boardView());
      if (method === "POST" && route.length === 2 && route[1] === "tasks") {
        const refused = writeRefused(req, true);
        if (refused) throw refused;
        const body = (await readJson(req)) as { goal?: unknown };
        const goal = typeof body.goal === "string" ? body.goal.trim() : "";
        if (!goal || goal.length > 2000) throw new RequestError(422, "goal must be a task of 1 to 2,000 characters");
        return send(res, 201, o.hub.postToBoard(goal));
      }
      if (method === "POST" && route.length === 4 && route[1] === "tasks" && route[3] === "cancel") {
        const refused = writeRefused(req, true);
        if (refused) throw refused;
        await readJson(req);
        return send(res, 200, o.hub.cancelOnBoard(route[2]));
      }
    }
    if (route[0] === "agents" && route.length >= 3) {
      const name = route[1];
      if (method === "GET" && route.length === 3 && route[2] === "trace") {
        const file = o.hub.traceFileOf(name);
        if (!file || !fs.existsSync(file)) throw new RequestError(404, `no trace file for ${name}`);
        res.writeHead(200, { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Content-Disposition": `attachment; filename="${path.basename(file)}"` });
        fs.createReadStream(file).pipe(res);
        return;
      }
      // nav1: the navigator's decisions, and an image of one while the hub holds it (the latest decisions').
      if (method === "GET" && route.length === 3 && route[2] === "decisions") return send(res, 200, o.hub.decisionsOf(name));
      if (method === "GET" && route.length === 6 && route[2] === "decisions" && route[4] === "images") {
        const id = Number(route[3]);
        const index = Number(route[5]);
        const png = Number.isInteger(id) && Number.isInteger(index) ? o.hub.decisionImage(name, id, index) : null;
        if (!png) throw new RequestError(404, `no image ${route[5]} of decision ${route[3]} of ${name} here (only the latest decisions' are held; the trace file has them all)`);
        // A decision's id is the process's own and its images never change; the page adds the process's start to the URL.
        res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "private, max-age=86400, immutable", "Content-Length": png.length });
        res.end(png);
        return;
      }
      if (method === "POST" && route.length === 3 && route[2] === "tasks") {
        const refused = writeRefused(req, true);
        if (refused) throw refused;
        const body = (await readJson(req)) as { goal?: unknown; urgent?: unknown };
        const goal = typeof body.goal === "string" ? body.goal.trim() : "";
        if (!goal || goal.length > 2000) throw new RequestError(422, "goal must be a task of 1 to 2,000 characters");
        return send(res, 201, o.hub.addTask(name, goal, body.urgent === true));
      }
      if (method === "POST" && route.length === 5 && route[2] === "tasks" && route[4] === "cancel") {
        const refused = writeRefused(req, true);
        if (refused) throw refused;
        await readJson(req);
        return send(res, 200, o.hub.cancelTask(name, route[3]));
      }
    }
    throw new RequestError(404, `no ${method} ${url.pathname} here`);
  }

  function serveStatic(req: http.IncomingMessage, res: http.ServerResponse, url: URL): void {
    servePage(req, res, url, { uiDir: o.uiDir, headers: PAGE_HEADERS, fail });
  }

  function proxy(req: http.IncomingMessage, res: http.ServerResponse): void {
    if (req.method !== "GET" && req.method !== "HEAD") {
      const refused = writeRefused(req, false);
      if (refused) return fail(res, refused.status, refused.message);
    }
    const target = new URL(req.url ?? "/", o.plannerUrl);
    // ctl1b: the browser's Origin, cookies, Authorization and supervisor key stay here, and only the
    // planner's own types come back, as answerFilter.ts allows them (nothing of it runs as this page).
    passOn({
      req,
      res,
      hostname: target.hostname,
      port: Number(target.port || 80),
      path: `${target.pathname}${target.search}`,
      allowed: PLANNER_KINDS,
      who: `the planner at ${o.plannerUrl}`,
      fail: (status, detail) => fail(res, status, detail),
      down: (reason) => `the planner does not answer at ${o.plannerUrl} (${reason}); start it to see the build pipeline here`
    });
  }

  /** ctl1: a request this service cannot read (a path such as "//" or "%") is answered 400; the listener never throws. */
  function route(req: http.IncomingMessage, res: http.ServerResponse): void {
    if (!hostAllowed(req.headers.host)) return fail(res, 421, `this service answers to 127.0.0.1:${port} and localhost:${port} only`);
    let url: URL;
    try {
      url = new URL(req.url ?? "/", "http://control.invalid");
    } catch {
      return fail(res, 400, "not a path this service reads");
    }
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) return proxy(req, res);
    if (url.pathname.startsWith("/control/")) {
      control(req, res, url).catch((error: unknown) => {
        if (res.headersSent) return void res.destroy();
        if (error instanceof RequestError || error instanceof HubError) return fail(res, error.status, error.message);
        if (error instanceof URIError) return fail(res, 400, "not a path this service reads");
        fail(res, 500, error instanceof Error ? error.message : String(error));
      });
      return;
    }
    if (req.method === "GET" || req.method === "HEAD") return serveStatic(req, res, url);
    fail(res, 405, `no ${req.method} ${url.pathname} here`);
  }

  const server = http.createServer((req, res) => {
    try {
      route(req, res);
    } catch {
      if (res.headersSent) res.destroy();
      else fail(res, 400, "not a request this service reads");
    }
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(o.port, "127.0.0.1", () => {
      server.off("error", reject);
      port = (server.address() as AddressInfo).port;
      resolve({
        url: `http://127.0.0.1:${port}/`,
        port,
        close: () =>
          new Promise<void>((done) => {
            for (const res of streams) res.end();
            streams.clear();
            server.closeAllConnections?.();
            server.close(() => done());
          })
      });
    });
  });
}

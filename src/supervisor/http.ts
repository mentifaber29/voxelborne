// The supervisor's HTTP side, on 127.0.0.1 only (round ctl1c): it serves the whole dashboard. The page
// that holds a paired browser's key comes from the PC, never from a port a container could take.
//
// - The Host must be a loopback name with this port (a site that points its own name at 127.0.0.1
//   gets nothing), checked first. No CORS header is ever sent.
// - `/`, `/static/...`, `/overlay`: the checkout's build (src/control/staticPage.ts), under a strict
//   content policy (PAGE_POLICY below).
// - `/control/supervisor/<route>`: the supervisor's own. An Origin other than its own is refused.
//   Every request about the pool carries a paired browser's key (`X-Supervisor-Key`, checked in
//   constant time against the keys' hashes, pairing.ts), reads too; without one: 401 with
//   `pair: true`. The pairing itself (`POST /control/supervisor/pair {code}`) and `hello` need no key.
// - `/admin/...`: the pairing commands of `npm run supervisor:pair`, with the admin token
//   (`Authorization: Bearer`) and no Origin at all; never under `/control/supervisor/`, never the pool.
// - `/control/...` (all else): passed on to one dashboard (SUPERVISOR_DASHBOARD_URL), `/api/...` to
//   the planner, both through src/control/answerFilter.ts: the dashboard and the planner are not
//   trusted, what they answer is data (JSON, an event stream, a download, a PNG), never a page or a
//   script under this address. A write is checked here first (this address's own Origin, JSON) and
//   goes on without an Origin; the key, cookies and Authorization never go on.
// - Fixed routes with checked values: a server's number 1 to MAX_SERVERS, the settings' closed sets
//   (settings.ts), `force` as a boolean, `lines` 1 to 1,000. No route takes a command, a path, an
//   image, a compose file or the name of a variable. A write is JSON of at most 16 KiB; an error is
//   one line, without a stack or a secret.
//
//   GET  /control/supervisor/hello                     this is the supervisor's page (no key needed)
//   GET  /control/supervisor/state                     the pool (PoolView)
//   GET  /control/supervisor/servers/<n>/logs?lines=k  the last k lines of its log
//   PUT  /control/supervisor/servers/<n>/settings      {type, replay, seed, difficulty}
//   POST /control/supervisor/servers/<n>/start         {}
//   POST /control/supervisor/servers/<n>/stop          {force?: boolean}
//   POST /control/supervisor/servers/<n>/apply         {force?: boolean}: made again, the world stays
//   GET  /control/supervisor/servers/<n>/recordings    ServerReplay: the files, what the supervisor started, the last
//                                                      status asked (stage 6); no lock taken, nothing sent
//   POST /control/supervisor/servers/<n>/recordings/status {}: replay status, at most every 10 s per server
//   POST /control/supervisor/servers/<n>/recordings/start {cx, cz, radius, dimension}: the page's chunk recording
//   POST /control/supervisor/servers/<n>/recordings/stop  {name?}: stopped and saved (the page's, or one tracked there)
//   POST /control/supervisor/servers/<n>/reset         {previous}: a new world from the seed, the old one kept as
//                                                      world.prev (the one before deleted); never forced (stage 6)
//   GET  /control/supervisor/runs                      every run container of the box (RunsView)
//   GET  /control/supervisor/runs/options              the Launch form's description (RunOptionsView)
//   POST /control/supervisor/runs/preview              a description (the body is the description itself,
//                                                      RunDescription): its arguments, variables and command
//   POST /control/supervisor/runs                      a description, likewise: start a run (202; runs.ts)
//   GET  /control/supervisor/runs/<id>/logs?lines=k    the last k lines of a run's log
//   POST /control/supervisor/runs/<id>/stop            {force?: boolean}: as Ctrl-C (another's needs force)
//   POST /control/supervisor/runs/<id>/remove          {force?: boolean}: an ended run, or one never started
//   POST /control/supervisor/runs/<id>/cancel          {}: a start under way makes no container
//   POST /control/supervisor/runs/locks/<n>/clear      {}: a lock a process of the box left behind
//   GET  /control/supervisor/presets                   the presets, each checked again, and their starts (stage 5)
//   POST /control/supervisor/presets                   {name, run, server?, replace?}: save one
//   GET  /control/supervisor/presets/<id>/plan         what starting it would do now, step by step (starts nothing)
//   POST /control/supervisor/presets/<id>/rename       {name}
//   POST /control/supervisor/presets/<id>/delete       {}
//   POST /control/supervisor/presets/<id>/start        {}: its steps, each the single action's own (202)
//   POST /control/supervisor/presets/starts/<id>/cancel {}: no further step is taken
//   GET  /control/supervisor/activity                  what was done from the page, newest first
//   GET  /control/supervisor/box                       the box as Docker says it (stage 7, boxControl.ts)
//   POST /control/supervisor/box/start                 {}: as npm run box:up (202)
//   POST /control/supervisor/box/stop                  {force?, runs?}: as npm run box:down (202); forced, the runs' ids
//                                                      its question named
//   GET  /control/supervisor/box/logs?lines=k          the box's and its dashboard's last k lines, the secrets hidden
//   GET  /control/supervisor/programs                  the programs of this checkout the supervisor starts (stage 7,
//                                                      programs.ts): Checks, Services, the pipeline's setup
//   POST /control/supervisor/programs/<id>/start       {its arguments, each of a closed set}; <id> of PROGRAM_IDS
//   POST /control/supervisor/programs/<id>/stop        {}: the one this supervisor started, with its children
//   GET  /control/supervisor/programs/<id>/output?lines=k  its latest start's output, kept bounded, the secrets hidden
//   GET  /control/supervisor/maintenance               the run statistics' store; its backfill is the program stats-backfill
//   POST /control/supervisor/pair                      {code}: the key, once (no key needed)
//   POST /control/supervisor/unpair                    {}: this key is forgotten
//   POST /admin/code                                   {}: a new pairing code (admin token)
//   GET  /admin/paired                                 the paired browsers (admin token)
//   POST /admin/forget                                 {which: <label> | "all"} (admin token)
//
// Stage 5: every write a paired browser asks for, and a pairing, an unpairing and a forgetting, is a line
// of the activity (activity.ts), written before the answer is sent, the refused and failed ones too;
// a line holds only values checked here or made by the supervisor, never a message.
import http from "node:http";
import type { AddressInfo } from "node:net";
import { PLANNER_KINDS, PEER_KINDS, passOn } from "../control/answerFilter";
import { inlineStyleHashes, servePage } from "../control/staticPage";
import { errorLine, redact, tokenMatches } from "./config";
import { MAX_CODE_INPUT, PairedFileError, type PairOutcome } from "./pairing";
import { MAX_SERVERS, isPoolNumber } from "../server/pool";
import { SettingsError, serverNumber } from "./settings";
import { RUN_ID } from "./runs";
import { MAX_LOG_LINES, Refusal } from "./supervisor";
import type { ActivityInput } from "./activity";
import type { RecordingView, RecordingsView, ReplayStatusView } from "./types";
import type { BoxAccepted, BoxLogsView, BoxView, MaintenanceView, ProgramAccepted, ProgramId, ProgramOutputView, ProgramsView } from "./types";
import { programId } from "./programs";
import type { ActionAccepted, ActivityView, LogsView, PoolView, PresetAccepted, PresetPlanView, PresetsView, RunAccepted, RunKind, RunLogsView, RunOptionsView, RunPreview, RunsView, SettingsSavedView, SupervisorError } from "./types";

/** What the HTTP side needs of the supervisor (supervisor.ts); a test gives its own. */
export interface SupervisorApi {
  /** The pool; fresh: not the look of a moment ago (a preset's run step reads it so). */
  state(o?: { fresh?: boolean }): Promise<PoolView>;
  saveSettings(n: number, raw: unknown): SettingsSavedView;
  start(n: number): Promise<ActionAccepted>;
  stop(n: number, force: boolean): Promise<ActionAccepted>;
  apply(n: number, force: boolean): Promise<ActionAccepted>;
  logs(n: number, lines: number): Promise<LogsView>;
  /** Stage 6: a new world from the seed; without it the route is 404. */
  resetWorldFor?(n: number, raw: unknown, by: string): Promise<ActionAccepted>;
  /** Stage 6: ServerReplay's recordings of a server; without them the routes are 404. GET takes no lock and sends nothing. */
  recordings?(n: number): Promise<RecordingsView>;
  /** `replay status`, by a click only, at most every 10 s per server. */
  askStatus?(n: number): Promise<ReplayStatusView>;
  startRecording?(n: number, raw: unknown, by: string): Promise<RecordingView>;
  stopRecording?(n: number, raw: unknown): Promise<{ n: number; stopped: boolean; message: string }>;
}

/**
 * What the HTTP side needs of the runs (runs.ts, stage 4); a test gives its own. A run is named by the
 * id the list gives it, never by a container's name; the description is checked there value by value.
 */
export interface RunsApi {
  options(): RunOptionsView;
  preview(raw: unknown): RunPreview;
  list(): Promise<RunsView>;
  /** `by`: the paired browser's label, kept in the run's label. */
  start(raw: unknown, by: string): Promise<RunAccepted>;
  logs(id: string, lines: number): Promise<RunLogsView>;
  stop(id: string, force: boolean): Promise<RunAccepted>;
  remove(id: string, force: boolean): Promise<RunAccepted>;
  cancel(id: string): RunAccepted;
  clearBoxLock(n: number): Promise<RunAccepted>;
}

/** Stage 7: what the HTTP side needs of the box (boxControl.ts). */
export interface BoxApi {
  view(): Promise<BoxView>;
  start(by: string): Promise<BoxAccepted>;
  stop(raw: unknown, by: string): Promise<BoxAccepted>;
  logs(lines: number): Promise<BoxLogsView>;
}

/** Stage 7: what the HTTP side needs of the programs (programs.ts). A program is named by its id of a closed set. */
export interface ProgramsApi {
  view(): Promise<ProgramsView>;
  start(id: ProgramId, raw: unknown, by: string): Promise<ProgramAccepted>;
  stop(id: ProgramId): ProgramAccepted;
  output(id: ProgramId, lines: number): ProgramOutputView;
  maintenance(): MaintenanceView;
}

/** What the HTTP side needs of the presets (presets.ts and presetStart.ts, stage 5). A preset is named by its id, never by its name. */
export interface PresetsApi {
  list(): PresetsView;
  plan(id: string): Promise<PresetPlanView>;
  save(raw: unknown, by: string): PresetAccepted & { name: string; replaced: boolean };
  rename(id: string, raw: unknown): PresetAccepted & { name: string; from: string };
  delete(id: string): PresetAccepted & { name: string | null };
  /** `raw`: the body, {plan}: the digest of the plan its question was asked on. */
  start(id: string, by: string, raw: unknown): Promise<PresetAccepted & { name: string }>;
  cancel(id: string): PresetAccepted & { name: string; presetId: string };
}

/** What the HTTP side needs of the activity (activity.ts). */
export interface ActivityApi {
  record(line: ActivityInput): unknown;
  /** A page of lines, newest first, after the newest `skip`. */
  view(skip?: number): ActivityView;
}

/** A preset's id, and a preset start's, in a path: 8 hex digits. */
const PRESET_ID = /^[0-9a-f]{8}$/;
const RUN_KINDS: readonly RunKind[] = ["agent", "eval", "arena"];

/** What the HTTP side needs of the pairing (pairing.ts). */
export interface PairingApi {
  newCode(): { code: string; expires: string };
  pair(given: string): PairOutcome;
  check(key: string | null | undefined): { label: string } | null;
  list(): Array<{ label: string; at: string }>;
  forget(which: string): number;
  forgetKey(key: string): boolean;
  /** The code's number: failed tries are logged once per code. */
  readonly codeGeneration: number;
}

/** The header that carries a paired browser's key: read here, and passed on to nothing. */
export const KEY_HEADER = "x-supervisor-key";

/**
 * The content policy of the page that holds the key: its own scripts and nothing inline, its own
 * address for every request, no worker, no frame around it, no other base or form target, styles from
 * its own files. Svelte sets its styles through the DOM, which the policy allows; the one exception is
 * an inline <style> block of a page of the build itself (the overlay's, the "not built" page's), which
 * is allowed by its own hash and nothing else (pagePolicy). Tried in a browser on every view
 * (docs/phases/ctl1c.md).
 */
export const PAGE_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join("; ");

/** PAGE_POLICY for one page: its inline <style> blocks (and only those) named by their hashes. */
export function pagePolicy(html: string | null): string {
  const hashes = html ? inlineStyleHashes(html) : [];
  return hashes.length === 0 ? PAGE_POLICY : PAGE_POLICY.replace("style-src 'self'", `style-src 'self' ${hashes.join(" ")}`);
}

const pageHeaders = (html: string | null): Record<string, string> => ({ "X-Content-Type-Options": "nosniff", "Content-Security-Policy": pagePolicy(html) });

/** A loopback http address that requests are passed on to. */
export interface Upstream {
  hostname: string;
  port: number;
  url: string;
}

export interface SupervisorServerOptions {
  supervisor: SupervisorApi;
  pairing: PairingApi;
  /** The runs (stage 4); without them the run routes are 404. */
  runs?: RunsApi;
  /** The presets (stage 5); without them their routes are 404. */
  presets?: PresetsApi;
  /** Stage 7: the box and the programs; without them their routes are 404. */
  box?: BoxApi;
  programs?: ProgramsApi;
  /** What was done from the page (stage 5); without it nothing is recorded and its route is 404. */
  activity?: ActivityApi;
  /** The admin token: the pairing commands only (`npm run supervisor:pair`), never the pool. */
  token: string;
  /** 0: a free port (tests). */
  port: number;
  /** What must never be in an answer (config.ts secretValues); the token is always among them. */
  secrets?: readonly string[];
  /** One line per action taken, for the supervisor's own output; never a value of a request. */
  log?: (line: string) => void;
  /** The dashboard `/control/...` goes to (SUPERVISOR_DASHBOARD_URL), or why there is none. */
  dashboard?: Upstream | { problem: string };
  /** The planner `/api/...` goes to (PIPELINE_PLANNER_URL). */
  planner?: Upstream | null;
  /** pipeline/ui's build; null or undefined: the page that says how to build it. */
  uiDir?: string | null;
}

export interface RunningSupervisorServer {
  url: string;
  port: number;
  /** The address it listens on, as the system says it: 127.0.0.1. */
  address: string;
  close(): Promise<void>;
}

export const MAX_BODY = 16 * 1024;
export const DEFAULT_LOG_LINES = 200;

function send(res: http.ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Content-Length": Buffer.byteLength(text) });
  res.end(text);
}

function readBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers["content-length"] ?? 0);
    if (declared > MAX_BODY) return reject(new Refusal(413, `a request's body is at most ${MAX_BODY / 1024} KiB`));
    const chunks: Buffer[] = [];
    let size = 0;
    let over = false;
    req.on("data", (chunk: Buffer) => {
      if (over) return;
      size += chunk.length;
      if (size > MAX_BODY) {
        over = true;
        reject(new Refusal(413, `a request's body is at most ${MAX_BODY / 1024} KiB`));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (over) return;
      const text = Buffer.concat(chunks).toString("utf8");
      if (!text.trim()) return resolve({});
      try {
        resolve(JSON.parse(text));
      } catch {
        reject(new Refusal(400, "the body is not valid JSON"));
      }
    });
    req.on("error", () => reject(new Refusal(400, "the request broke off")));
  });
}

/** `{}` or `{force: true|false}`, nothing else. */
function forceOf(body: unknown): boolean {
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new Refusal(422, "the body must be an object");
  const keys = Object.keys(body);
  if (keys.some((k) => k !== "force")) throw new Refusal(422, "the body takes only force");
  const force = (body as { force?: unknown }).force;
  if (force !== undefined && typeof force !== "boolean") throw new Refusal(422, "force must be true or false");
  return force === true;
}

function emptyBody(body: unknown): void {
  if (typeof body !== "object" || body === null || Array.isArray(body) || Object.keys(body).length > 0) throw new Refusal(422, "the body must be {}");
}

/** `{code}` and nothing else, a text of at most MAX_CODE_INPUT characters. */
function codeOf(body: unknown): string {
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new Refusal(422, "the body must be {code}");
  if (Object.keys(body).some((k) => k !== "code")) throw new Refusal(422, "the body takes only code");
  const code = (body as { code?: unknown }).code;
  if (typeof code !== "string" || code.length === 0 || code.length > MAX_CODE_INPUT) throw new Refusal(422, `code must be a text of 1 to ${MAX_CODE_INPUT} characters`);
  return code;
}

/** `{which}`: a paired browser's label or "all". */
function whichOf(body: unknown): string {
  if (typeof body !== "object" || body === null || Array.isArray(body) || Object.keys(body).some((k) => k !== "which")) throw new Refusal(422, "the body takes only which");
  const which = (body as { which?: unknown }).which;
  if (typeof which !== "string" || !/^(all|browser-\d{1,6})$/.test(which)) throw new Refusal(422, 'which must be a paired browser\'s label ("browser-3") or "all"');
  return which;
}

function linesOf(url: URL): number {
  const keys = [...url.searchParams.keys()];
  if (keys.some((k) => k !== "lines")) throw new Refusal(400, "the log takes only lines");
  const raw = url.searchParams.get("lines");
  if (raw === null) return DEFAULT_LOG_LINES;
  if (!/^\d{1,4}$/.test(raw) || Number(raw) < 1 || Number(raw) > MAX_LOG_LINES) throw new Refusal(422, `lines must be a whole number from 1 to ${MAX_LOG_LINES}`);
  return Number(raw);
}

export function startSupervisorServer(o: SupervisorServerOptions): Promise<RunningSupervisorServer> {
  let port = o.port;
  const secrets = [...new Set([...(o.secrets ?? []), o.token])].sort((a, b) => b.length - a.length);
  const log = o.log ?? (() => undefined);
  // IPv4 only, as it listens: whoever listens on [::1] at this port is not the supervisor (third review).
  const hostAllowed = (host: string | undefined): boolean => !!host && [`127.0.0.1:${port}`, `localhost:${port}`].includes(host.toLowerCase());
  const fail = (res: http.ServerResponse, status: number, detail: string): void => send(res, status, { detail: redact(detail, secrets) } satisfies SupervisorError);

  /** One line of the activity; it never stops an answer (activity.ts says when it cannot be written). */
  const note = (line: ActivityInput): void => {
    try {
      o.activity?.record(line);
    } catch {
      log("an activity line could not be written");
    }
  };
  const statusOf = (error: unknown): number => (error instanceof Refusal ? error.status : 500);

  /**
   * A write's work, with its activity line written before its answer is sent: "ok" with the answer's
   * status, else "refused" (a check said no) or "failed" (an error), and the error goes on to be answered.
   */
  async function audited(res: http.ServerResponse, base: Omit<ActivityInput, "outcome" | "status">, work: () => Promise<{ status: number; body: unknown; line?: Partial<ActivityInput> }>): Promise<void> {
    let done: { status: number; body: unknown; line?: Partial<ActivityInput> };
    try {
      done = await work();
    } catch (error) {
      const status = statusOf(error);
      note({ ...base, outcome: status >= 500 ? "failed" : "refused", status });
      throw error;
    }
    note({ ...base, ...done.line, outcome: "ok", status: done.status });
    send(res, done.status, done.body);
  }

  /** The code whose failed tries were logged (-1: none yet). */
  let loggedFailures = -1;
  const NOT_PAIRED = "this browser is not paired with the supervisor: pair it with the code the supervisor printed at its start, or a new one from npm run supervisor:pair on this PC";
  const CODE_REFUSED = "the code is wrong, used or expired (5 wrong tries end it): ask for a new one with npm run supervisor:pair on this PC";

  /** A write's body, JSON only, no query. */
  async function writeBody(req: http.IncomingMessage, url: URL): Promise<unknown> {
    if ([...url.searchParams.keys()].length > 0) throw new Refusal(400, "a write takes no query");
    if (!/^application\/json\b/i.test(req.headers["content-type"] ?? "")) throw new Refusal(415, "a write must be sent as application/json");
    return readBody(req);
  }

  /** The admin token's routes: the pairing commands, never the pool. */
  async function admin(req: http.IncomingMessage, res: http.ServerResponse, url: URL, parts: string[]): Promise<void> {
    const auth = req.headers.authorization ?? "";
    if (!tokenMatches(auth.startsWith("Bearer ") ? auth.slice(7) : null, o.token)) throw new Refusal(401, "the pairing commands need the supervisor's admin token (npm run supervisor:pair on this PC)");
    const method = req.method ?? "GET";
    const what = parts.length === 2 ? parts[1] : "";
    if (what === "paired" && method === "GET") return send(res, 200, { paired: o.pairing.list() });
    if (what === "code" && method === "POST") {
      emptyBody(await writeBody(req, url));
      log("a new pairing code was asked for");
      return send(res, 200, o.pairing.newCode());
    }
    if (what === "forget" && method === "POST") {
      const which = whichOf(await writeBody(req, url));
      let forgotten: number;
      try {
        forgotten = o.pairing.forget(which);
      } catch (error) {
        if (error instanceof PairedFileError) throw new Refusal(503, error.message);
        throw error;
      }
      log(`forgot ${forgotten} paired browser${forgotten === 1 ? "" : "s"} (${which})`);
      note({ by: "this PC", action: "browser-forget", browser: which, outcome: "ok", status: 200 });
      return send(res, 200, { forgotten });
    }
    throw new Refusal(404, "no such route");
  }

  /** `/control/supervisor/<parts>`: the supervisor's own routes. */
  async function own(req: http.IncomingMessage, res: http.ServerResponse, url: URL, parts: string[]): Promise<void> {
    const method = req.method ?? "GET";
    if (parts.length === 0 || parts.some((p) => p === "")) throw new Refusal(404, "no such route");
    // The pairing commands are the PC's own: never under this path, whatever the token.
    if (parts[0] === "admin") throw new Refusal(404, "no such route: the pairing commands are npm run supervisor:pair on this PC");
    if (parts.length === 1 && parts[0] === "hello") {
      if (method !== "GET") throw new Refusal(405, "GET only");
      return send(res, 200, { supervisor: true, dashboard: o.dashboard && "url" in o.dashboard ? o.dashboard.url : null });
    }
    if (parts.length === 1 && parts[0] === "pair") {
      if (method !== "POST") throw new Refusal(405, "POST /pair only");
      const outcome = o.pairing.pair(codeOf(await writeBody(req, url)));
      if (!outcome.ok && outcome.unavailable) {
        log("pairing refused: the list of paired browsers cannot be read now");
        return send(res, 503, { detail: "the supervisor cannot read its list of paired browsers now; try again in a moment" });
      }
      if (!outcome.ok) {
        // Once per code (and once while none is alive): any container can reach this route.
        if (loggedFailures !== o.pairing.codeGeneration) {
          loggedFailures = o.pairing.codeGeneration;
          log("a pairing try failed (further failed tries of this code are not logged)");
        }
        if (outcome.ended) log("the pairing code ended after 5 wrong tries: npm run supervisor:pair gives a new one");
        return send(res, 403, { detail: CODE_REFUSED, pair: true });
      }
      log(`a browser was paired (${outcome.label})`);
      // A failed try is no line: any container can reach this route, and would push the page's actions out.
      note({ by: outcome.label, action: "browser-pair", browser: outcome.label, outcome: "ok", status: 200 });
      return send(res, 200, { key: outcome.key, label: outcome.label });
    }
    // Everything else is a paired browser's: its key is checked before anything of the request is read.
    const key = req.headers[KEY_HEADER];
    const paired = o.pairing.check(typeof key === "string" ? key : null);
    if (!paired) return send(res, 401, { detail: NOT_PAIRED, pair: true });
    if (parts.length === 1 && parts[0] === "unpair") {
      if (method !== "POST") throw new Refusal(405, "POST /unpair only");
      emptyBody(await writeBody(req, url));
      try {
        o.pairing.forgetKey(key as string);
      } catch (error) {
        if (error instanceof PairedFileError) throw new Refusal(503, "the supervisor cannot read its list of paired browsers now; try again in a moment");
        throw error;
      }
      log(`a browser unpaired itself (${paired.label})`);
      note({ by: paired.label, action: "browser-unpair", browser: paired.label, outcome: "ok", status: 200 });
      return send(res, 200, { forgotten: paired.label });
    }
    if (parts[0] === "presets") return presetRoute(req, res, url, parts.slice(1), paired.label);
    if (parts.length === 1 && parts[0] === "activity") {
      if (!o.activity) throw new Refusal(404, "no such route");
      if (method !== "GET") throw new Refusal(405, "GET only");
      // ?skip=k reads further back, a page at a time (ctl3's review, point 3).
      if ([...url.searchParams.keys()].some((k) => k !== "skip")) throw new Refusal(400, "/activity takes only skip");
      const raw = url.searchParams.get("skip");
      if (raw !== null && (!/^\d{1,4}$/.test(raw) || Number(raw) > 5000)) throw new Refusal(422, "skip is a whole number from 0 to 5000");
      return send(res, 200, o.activity.view(raw === null ? 0 : Number(raw)));
    }
    if (parts.length === 1 && parts[0] === "state") {
      if (method !== "GET") throw new Refusal(405, "GET /state only");
      if ([...url.searchParams.keys()].length > 0) throw new Refusal(400, "/state takes no query");
      return send(res, 200, await o.supervisor.state());
    }
    if (parts[0] === "runs") return runRoute(req, res, url, parts.slice(1), paired.label);
    if (parts[0] === "box") return boxRoute(req, res, url, parts.slice(1), paired.label);
    if (parts[0] === "programs" || (parts.length === 1 && parts[0] === "maintenance")) return programRoute(req, res, url, parts, paired.label);
    if (parts[0] === "servers" && parts[2] === "recordings" && (parts.length === 3 || parts.length === 4)) {
      const n = serverNumber(parts[1]);
      if (n === null) throw new Refusal(404, `a pool server is numbered 1 to ${MAX_SERVERS}`);
      return recordingRoute(req, res, url, n, parts[3] ?? null, paired.label);
    }
    if (parts.length !== 3 || parts[0] !== "servers") throw new Refusal(404, "no such route");
    const n = serverNumber(parts[1]);
    if (n === null) throw new Refusal(404, `a pool server is numbered 1 to ${MAX_SERVERS}`);
    const action = parts[2];
    if (action === "logs") {
      if (method !== "GET") throw new Refusal(405, "GET only");
      return send(res, 200, await o.supervisor.logs(n, linesOf(url)));
    }
    const writes: Record<string, string> = { settings: "PUT", start: "POST", stop: "POST", apply: "POST", reset: "POST" };
    if (!Object.hasOwn(writes, action)) throw new Refusal(404, "no such route");
    if (method !== writes[action]) throw new Refusal(405, `${writes[action]} only`);
    const by = paired.label;
    if (action === "settings") {
      return audited(res, { by, action: "server-settings", server: n }, async () => {
        const body = await writeBody(req, url);
        try {
          const saved = o.supervisor.saveSettings(n, body);
          log(`server ${n}: settings saved`);
          return { status: 200, body: saved };
        } catch (error) {
          if (error instanceof SettingsError) throw new Refusal(422, error.message);
          throw error;
        }
      });
    }
    if (action === "reset") {
      const reset = o.supervisor.resetWorldFor?.bind(o.supervisor);
      if (!reset) throw new Refusal(404, "no such route");
      return audited(res, { by, action: "server-reset", server: n }, async () => {
        // {previous}: the world.prev the question named (ctl4's review, point 4b); the supervisor checks it.
        const accepted = await reset(n, await writeBody(req, url), by);
        log(`server ${n}: world reset taken`);
        return { status: 202, body: accepted };
      });
    }
    // The line's fields are set as they are checked: a refusal after the force was read says it was forced.
    const base: Omit<ActivityInput, "outcome" | "status"> = { by, action: action === "start" ? "server-start" : action === "stop" ? "server-stop" : "server-apply", server: n, forced: false };
    return audited(res, base, async () => {
      const body = await writeBody(req, url);
      let accepted: ActionAccepted;
      if (action === "start") {
        emptyBody(body);
        accepted = await o.supervisor.start(n);
      } else {
        base.forced = forceOf(body);
        accepted = action === "stop" ? await o.supervisor.stop(n, base.forced) : await o.supervisor.apply(n, base.forced);
      }
      log(`server ${n}: ${action} taken`);
      return { status: 202, body: accepted };
    });
  }

  /** `/control/supervisor/servers/<n>/recordings[/start|/stop]` (stage 6), for a paired browser (its key was checked before). */
  async function recordingRoute(req: http.IncomingMessage, res: http.ServerResponse, url: URL, n: number, what: string | null, by: string): Promise<void> {
    const sup = o.supervisor;
    if (!sup.recordings || !sup.startRecording || !sup.stopRecording || !sup.askStatus) throw new Refusal(404, "no such route");
    const method = req.method ?? "GET";
    if (what === null) {
      if (method !== "GET") throw new Refusal(405, "GET only");
      if ([...url.searchParams.keys()].length > 0) throw new Refusal(400, "/recordings takes no query");
      return send(res, 200, await sup.recordings(n));
    }
    if (what !== "start" && what !== "stop" && what !== "status") throw new Refusal(404, "no such route");
    if (method !== "POST") throw new Refusal(405, "POST only");
    const action = what === "start" ? "recording-start" : what === "stop" ? "recording-stop" : "recording-status";
    return audited(res, { by, action, server: n }, async () => {
      const body = await writeBody(req, url);
      if (what === "status") {
        emptyBody(body);
        return { status: 200, body: await sup.askStatus!(n) };
      }
      if (what === "start") {
        const started = await sup.startRecording!(n, body, by);
        log(`server ${n}: recording started`);
        return { status: 200, body: started };
      }
      const stopped = await sup.stopRecording!(n, body);
      log(`server ${n}: recording stopped`);
      return { status: 200, body: stopped };
    });
  }

  /** `/control/supervisor/box[/start|/stop|/logs]` (stage 7), for a paired browser (its key was checked before). */
  async function boxRoute(req: http.IncomingMessage, res: http.ServerResponse, url: URL, parts: string[], by: string): Promise<void> {
    const box = o.box;
    if (!box) throw new Refusal(404, "no such route");
    const method = req.method ?? "GET";
    if (parts.length === 0) {
      if (method !== "GET") throw new Refusal(405, "GET only");
      if ([...url.searchParams.keys()].length > 0) throw new Refusal(400, "/box takes no query");
      return send(res, 200, await box.view());
    }
    if (parts.length !== 1) throw new Refusal(404, "no such route");
    if (parts[0] === "logs") {
      if (method !== "GET") throw new Refusal(405, "GET only");
      return send(res, 200, await box.logs(linesOf(url)));
    }
    if (parts[0] !== "start" && parts[0] !== "stop") throw new Refusal(404, "no such route");
    if (method !== "POST") throw new Refusal(405, "POST only");
    if (parts[0] === "start") {
      return audited(res, { by, action: "box-start" }, async () => {
        emptyBody(await writeBody(req, url));
        const accepted = await box.start(by);
        log(`the box: start taken (${by})`);
        return { status: 202, body: accepted };
      });
    }
    const base: Omit<ActivityInput, "outcome" | "status"> = { by, action: "box-stop", forced: false };
    return audited(res, base, async () => {
      const body = await writeBody(req, url);
      base.forced = typeof body === "object" && body !== null && (body as { force?: unknown }).force === true;
      const accepted = await box.stop(body, by);
      log(`the box: stop taken (${by})${base.forced ? " (forced)" : ""}`);
      return { status: 202, body: accepted };
    });
  }

  /** `/control/supervisor/programs[/<id>/start|stop|output]` and `/maintenance` (stage 7). A program by its id of a closed set, never a command. */
  async function programRoute(req: http.IncomingMessage, res: http.ServerResponse, url: URL, parts: string[], by: string): Promise<void> {
    const programs = o.programs;
    if (!programs) throw new Refusal(404, "no such route");
    const method = req.method ?? "GET";
    const noQuery = (): void => {
      if ([...url.searchParams.keys()].length > 0) throw new Refusal(400, "this route takes no query");
    };
    if (parts[0] === "maintenance") {
      if (method !== "GET") throw new Refusal(405, "GET only");
      noQuery();
      return send(res, 200, programs.maintenance());
    }
    if (parts.length === 1) {
      if (method !== "GET") throw new Refusal(405, "GET only");
      noQuery();
      return send(res, 200, await programs.view());
    }
    const id = parts.length === 3 ? programId(parts[1]) : null;
    if (id === null) throw new Refusal(404, "no such program");
    const action = parts[2];
    if (action === "output") {
      if (method !== "GET") throw new Refusal(405, "GET only");
      return send(res, 200, programs.output(id, linesOf(url)));
    }
    if (action !== "start" && action !== "stop") throw new Refusal(404, "no such route");
    if (method !== "POST") throw new Refusal(405, "POST only");
    if (action === "stop") {
      return audited(res, { by, action: "program-stop", program: id }, async () => {
        emptyBody(await writeBody(req, url));
        const stopped = programs.stop(id);
        log(`program ${id}: stop taken (${by})`);
        return { status: 202, body: stopped };
      });
    }
    const base: Omit<ActivityInput, "outcome" | "status"> = { by, action: "program-start", program: id };
    return audited(res, base, async () => {
      const body = await writeBody(req, url);
      // Only a number that passes its closed check goes into the line before the program checks the rest.
      const server = typeof body === "object" && body !== null ? (body as { server?: unknown }).server : undefined;
      if (isPoolNumber(server)) base.server = server;
      const started = await programs.start(id, body, by);
      log(`program ${id}: started (${by})`);
      return { status: 202, body: started };
    });
  }

  /** `/control/supervisor/presets/...`, for a paired browser (its key was checked before). Named by the supervisor's id, never by a name. */
  async function presetRoute(req: http.IncomingMessage, res: http.ServerResponse, url: URL, parts: string[], by: string): Promise<void> {
    const presets = o.presets;
    if (!presets) throw new Refusal(404, "no such route");
    const method = req.method ?? "GET";
    if (parts.length === 0) {
      if (method === "GET") {
        if ([...url.searchParams.keys()].length > 0) throw new Refusal(400, "this route takes no query");
        return send(res, 200, presets.list());
      }
      if (method !== "POST") throw new Refusal(405, "GET or POST only");
      return audited(res, { by, action: "preset-save" }, async () => {
        const saved = presets.save(await writeBody(req, url), by);
        log(`preset ${saved.id}: saved`);
        return { status: 200, body: saved, line: { preset: saved.name, presetId: saved.id, replaced: saved.replaced } };
      });
    }
    // A start's cancel, by the start's id.
    if (parts[0] === "starts") {
      if (parts.length !== 3 || !PRESET_ID.test(parts[1]) || parts[2] !== "cancel") throw new Refusal(404, "no such route");
      if (method !== "POST") throw new Refusal(405, "POST only");
      return audited(res, { by, action: "preset-cancel" }, async () => {
        emptyBody(await writeBody(req, url));
        const cancelled = presets.cancel(parts[1]);
        log(`preset start ${parts[1]}: cancelled`);
        return { status: 200, body: cancelled, line: { preset: cancelled.name, presetId: cancelled.presetId } };
      });
    }
    if (parts.length !== 2 || !PRESET_ID.test(parts[0])) throw new Refusal(404, "no such preset");
    const [id, action] = parts;
    if (action === "plan") {
      if (method !== "GET") throw new Refusal(405, "GET only");
      if ([...url.searchParams.keys()].length > 0) throw new Refusal(400, "this route takes no query");
      return send(res, 200, await presets.plan(id));
    }
    if (method !== "POST") throw new Refusal(405, "POST only");
    if (action === "rename") {
      return audited(res, { by, action: "preset-rename", presetId: id }, async () => {
        const renamed = presets.rename(id, await writeBody(req, url));
        log(`preset ${id}: renamed`);
        return { status: 200, body: renamed, line: { preset: renamed.name, previous: renamed.from } };
      });
    }
    if (action === "delete") {
      return audited(res, { by, action: "preset-delete", presetId: id }, async () => {
        emptyBody(await writeBody(req, url));
        const deleted = presets.delete(id);
        log(`preset ${id}: deleted`);
        return { status: 200, body: deleted, line: { preset: deleted.name } };
      });
    }
    if (action === "start") {
      return audited(res, { by, action: "preset-start", presetId: id }, async () => {
        const started = await presets.start(id, by, await writeBody(req, url));
        log(`preset ${id}: start taken (${by})`);
        return { status: 202, body: started, line: { preset: started.name } };
      });
    }
    throw new Refusal(404, "no such route");
  }

  /** `/control/supervisor/runs/...`, for a paired browser (its key was checked before). */
  async function runRoute(req: http.IncomingMessage, res: http.ServerResponse, url: URL, parts: string[], by: string): Promise<void> {
    const runs = o.runs;
    if (!runs) throw new Refusal(404, "no such route");
    const method = req.method ?? "GET";
    const noQuery = (): void => {
      if ([...url.searchParams.keys()].length > 0) throw new Refusal(400, "this route takes no query");
    };
    if (parts.length === 0) {
      if (method === "GET") {
        noQuery();
        return send(res, 200, await runs.list());
      }
      if (method !== "POST") throw new Refusal(405, "GET or POST only");
      const base: Omit<ActivityInput, "outcome" | "status"> = { by, action: "run-start" };
      return audited(res, base, async () => {
        const body = await writeBody(req, url);
        // Only what passes a closed check goes into the line before the description is checked.
        if (typeof body === "object" && body !== null && !Array.isArray(body)) {
          const { kind, server } = body as { kind?: unknown; server?: unknown };
          base.kind = kind === undefined ? "agent" : typeof kind === "string" && (RUN_KINDS as readonly string[]).includes(kind) ? (kind as RunKind) : null;
          base.server = isPoolNumber(server) ? server : null;
        }
        const accepted = await runs.start(body, by);
        log(`run ${accepted.id}: start taken (${by})`);
        return { status: 202, body: accepted, line: { run: accepted.id } };
      });
    }
    if (parts.length === 1 && parts[0] === "options") {
      if (method !== "GET") throw new Refusal(405, "GET only");
      noQuery();
      return send(res, 200, runs.options());
    }
    if (parts.length === 1 && parts[0] === "preview") {
      if (method !== "POST") throw new Refusal(405, "POST only");
      return send(res, 200, runs.preview(await writeBody(req, url)));
    }
    // A lock a process of the box left behind, by the server's number written plainly.
    if (parts[0] === "locks") {
      const n = parts.length === 3 && parts[2] === "clear" ? serverNumber(parts[1]) : null;
      if (n === null) throw new Refusal(404, "no such route");
      if (method !== "POST") throw new Refusal(405, "POST only");
      return audited(res, { by, action: "lock-clear", server: n }, async () => {
        emptyBody(await writeBody(req, url));
        const cleared = await runs.clearBoxLock(n);
        log(`server ${n}: a lock the box left behind was cleared`);
        return { status: 200, body: cleared };
      });
    }
    // A run by the id the list gives it; anything else is no run (a container's name never reaches Docker).
    if (parts.length !== 2 || !RUN_ID.test(parts[0])) throw new Refusal(404, "no such run");
    const [id, action] = parts;
    if (action === "logs") {
      if (method !== "GET") throw new Refusal(405, "GET only");
      return send(res, 200, await runs.logs(id, linesOf(url)));
    }
    if (action === "cancel") {
      if (method !== "POST") throw new Refusal(405, "POST only");
      return audited(res, { by, action: "run-cancel", run: id }, async () => {
        emptyBody(await writeBody(req, url));
        const cancelled = runs.cancel(id);
        log(`run ${id}: start cancelled`);
        return { status: 200, body: cancelled };
      });
    }
    if (action !== "stop" && action !== "remove") throw new Refusal(404, "no such route");
    if (method !== "POST") throw new Refusal(405, "POST only");
    const base: Omit<ActivityInput, "outcome" | "status"> = { by, action: action === "stop" ? "run-stop" : "run-remove", run: id, forced: false };
    return audited(res, base, async () => {
      const force = forceOf(await writeBody(req, url));
      base.forced = force;
      if (action === "stop") {
        const accepted = await runs.stop(id, force);
        log(`run ${id}: stop taken${force ? " (forced)" : ""}`);
        return { status: 202, body: accepted };
      }
      const removed = await runs.remove(id, force);
      log(`run ${id}: removed${force ? " (forced)" : ""}`);
      return { status: 200, body: removed };
    });
  }

  const origins = (): Set<string> => new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`]);

  /** A write that goes on to the dashboard or the planner: this address's own page only, JSON where the dashboard wants it. */
  function writeRefused(req: http.IncomingMessage, needJson: boolean): Refusal | null {
    if (req.method === "GET" || req.method === "HEAD") return null;
    const origin = req.headers.origin;
    if (origin !== undefined && !origins().has(origin)) return new Refusal(403, `writes are taken only from this page itself, not from ${origin}`);
    if (needJson && !/^application\/json\b/i.test(req.headers["content-type"] ?? "")) return new Refusal(415, "a write must be sent as application/json");
    return null;
  }

  function toUpstream(req: http.IncomingMessage, res: http.ServerResponse, url: URL, up: Upstream, allowed: typeof PEER_KINDS, who: string, start: string): void {
    passOn({ req, res, hostname: up.hostname, port: up.port, path: `${url.pathname}${url.search}`, allowed, who, fail: (status, detail) => fail(res, status, detail), down: (reason) => `${who} does not answer (${reason}): ${start}` });
  }

  async function front(req: http.IncomingMessage, res: http.ServerResponse, url: URL): Promise<void> {
    const raw = url.pathname.split("/");
    if (raw[1] === "control" && raw[2] === "supervisor") {
      const origin = req.headers.origin;
      if (origin !== undefined && !origins().has(origin)) throw new Refusal(403, `the supervisor takes requests from its own page only, not from ${origin}`);
      return own(req, res, url, raw.slice(3));
    }
    if (raw[1] === "admin") {
      if (req.headers.origin !== undefined) throw new Refusal(403, "the pairing commands take no request from a browser");
      return admin(req, res, url, raw.slice(1).filter(Boolean));
    }
    if (url.pathname.startsWith("/control/")) {
      const refused = writeRefused(req, true);
      if (refused) throw refused;
      if (!o.dashboard || !("url" in o.dashboard)) throw new Refusal(502, `no dashboard is set up behind the supervisor: ${o.dashboard?.problem ?? "SUPERVISOR_DASHBOARD_URL"}`);
      return toUpstream(req, res, url, o.dashboard, PEER_KINDS, `the dashboard at ${o.dashboard.url}`, "start one with npm run box:up, or npm run control on this PC");
    }
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      const refused = writeRefused(req, false);
      if (refused) throw refused;
      if (!o.planner) throw new Refusal(502, "no planner is set up behind the supervisor (PIPELINE_PLANNER_URL)");
      return toUpstream(req, res, url, o.planner, PLANNER_KINDS, `the planner at ${o.planner.url}`, "start it to see the build pipeline here");
    }
    if (req.method === "GET" || req.method === "HEAD") return servePage(req, res, url, { uiDir: o.uiDir, headers: pageHeaders, fail });
    throw new Refusal(405, `no ${req.method} ${url.pathname} here`);
  }

  const server = http.createServer((req, res) => {
    if (!hostAllowed(req.headers.host)) return fail(res, 421, `the supervisor answers to 127.0.0.1:${port} and localhost:${port} only`);
    let url: URL;
    try {
      url = new URL(req.url ?? "/", "http://supervisor.invalid");
    } catch {
      return fail(res, 400, "not a path");
    }
    front(req, res, url).catch((error: unknown) => {
      if (res.headersSent) return void res.destroy();
      if (error instanceof Refusal) return fail(res, error.status, error.message);
      // Docker's own words in one line: the secrets hidden first, no line of a stack.
      const text = error instanceof Error ? error.message : String(error);
      fail(res, 500, `the supervisor failed: ${errorLine(text, secrets, { lines: 3, max: 600 })}`);
    });
  });
  server.requestTimeout = 30_000;
  server.headersTimeout = 10_000;

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(o.port, "127.0.0.1", () => {
      server.off("error", reject);
      const bound = server.address() as AddressInfo;
      port = bound.port;
      resolve({
        url: `http://127.0.0.1:${port}`,
        port,
        address: bound.address,
        close: () =>
          new Promise<void>((done) => {
            server.closeAllConnections?.();
            server.close(() => done());
          })
      });
    });
  });
}

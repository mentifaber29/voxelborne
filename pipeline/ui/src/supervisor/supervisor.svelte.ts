/* The Control page's way to the supervisor (stage 3). Since ctl1c the whole
 * page is the supervisor's own (http://127.0.0.1:8780/), so /control/supervisor/...
 * is the supervisor itself; a page a control service serves gets a 404 there that
 * names the supervisor's address, and this store then sends nothing more.
 *
 * ctl1b: the supervisor acts only for a browser a person paired at the PC. The
 * pairing (a one-time code from the supervisor's terminal or from
 * `npm run supervisor:pair`) gives this browser a key once; it is kept in the
 * supervisor's origin's localStorage and sent in its own header with every
 * request to the supervisor, never in an address and never shown. A page that is
 * not the supervisor's never sends a key, and drops one it may have kept. Without
 * a key, or when the supervisor no longer knows it (forgotten), the page asks to
 * pair.
 *
 * The pool's state is asked for while the page is open: every few seconds, more
 * often while an action runs (a start takes from seconds to minutes). Stage 4:
 * the box's runs with it, and the Launch form's description once. Stage 5: the
 * presets with them (each checked again by the supervisor, and the starts of
 * presets under way); the activity when its part is open. Stage 7: the box's
 * state and the programs of the checkout the supervisor starts (Checks,
 * Services), each only while a part that shows it is open (need()), and never
 * more often than every 5 s, also while the box builds (ctl5's review, point 4:
 * a look at the box is several docker calls, on a PC the owner's servers share);
 * maintenance when Settings shows it.
 */
import type { ChunkAreaView, RecordingView, RecordingsView, ReplayStatusView } from "./types";
import type { BoxAccepted, BoxLogsView, BoxView, MaintenanceView, ProgramAccepted, ProgramArgs, ProgramId, ProgramOutputView, ProgramsView } from "./types";
import type { ActionAccepted, ActivityView, LogsView, PoolView, PresetAccepted, PresetPlanView, PresetsView, RunAccepted, RunDescription, RunLogsView, RunOptionsView, RunPreview, RunsView, ServerAction, ServerSettings, SettingsSavedView } from "./types";

const BASE = "/control/supervisor";
const SLOW_MS = 5000;
const FAST_MS = 1500;
/** Where this browser keeps its key (this origin's storage: each dashboard's address is paired on its own). */
const KEY_STORE = "control.supervisorKey";
const KEY_HEADER = "X-Supervisor-Key";
const KEY_PATTERN = /^[0-9a-f]{64}$/;
/** The box and the programs are asked at most this often. */
const SIDE_MS = 5000;

/** Whether this page is the supervisor's (its `hello`); null until it is known. A key goes only there. */
let supervisorPage: boolean | null = null;

/** The supervisor's Control page, as a control service names it in its 404: http://127.0.0.1:<port>/#/control. */
const ELSEWHERE = /^http:\/\/(127\.0\.0\.1|localhost):\d{1,5}\/#\/control$/;

export interface Outcome<T> {
  ok: boolean;
  /** The answer, when ok. */
  value: T | null;
  /** What the service or the supervisor said, when not. */
  detail: string;
  status: number;
  /** The supervisor asks for pairing (no key, or one it does not know). */
  pair: boolean;
  /** A control service's 404: where the Control page lives. */
  elsewhere: string | null;
  /** The key this request was sent with, or null for none. */
  sent: string | null;
}

function storedKey(): string | null {
  try {
    const key = localStorage.getItem(KEY_STORE);
    return key && KEY_PATTERN.test(key) ? key : null;
  } catch {
    return null;
  }
}

function storeKey(key: string | null): void {
  try {
    if (key) localStorage.setItem(KEY_STORE, key);
    else localStorage.removeItem(KEY_STORE);
  } catch {
    // a page without storage pairs again after a reload
  }
}

async function call<T>(method: string, path: string, body?: unknown, sendKey = true): Promise<Outcome<T>> {
  const key = sendKey && supervisorPage === true ? storedKey() : null;
  try {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (key) headers[KEY_HEADER] = key;
    const response = await fetch(`${BASE}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    const data = (await response.json().catch(() => null)) as { detail?: unknown; pair?: unknown; supervisor?: unknown } | null;
    if (response.ok) return { ok: true, value: data as T, detail: "", status: response.status, pair: false, elsewhere: null, sent: key };
    const detail = data?.detail;
    const elsewhere = response.status === 404 && typeof data?.supervisor === "string" && ELSEWHERE.test(data.supervisor) ? data.supervisor : null;
    return { ok: false, value: null, detail: typeof detail === "string" ? detail : `HTTP ${response.status}`, status: response.status, pair: data?.pair === true, elsewhere, sent: key };
  } catch (error) {
    return { ok: false, value: null, detail: error instanceof Error ? error.message : String(error), status: 0, pair: false, elsewhere: null, sent: key };
  }
}

class SupervisorStore {
  /** The pool as last read; kept while a later look fails. */
  pool = $state.raw<PoolView | null>(null);
  /** The box's runs as last read (stage 4). */
  runs = $state.raw<RunsView | null>(null);
  /** Why the runs could not be read, while the pool could. */
  runsProblem = $state<string | null>(null);
  /** The Launch form's description, asked once per page. */
  runOptions = $state.raw<RunOptionsView | null>(null);
  /** The presets as last read (stage 5), each checked again by the supervisor, and the starts of presets. */
  presets = $state.raw<PresetsView | null>(null);
  presetsProblem = $state<string | null>(null);
  /** Stage 7: the box as the supervisor says it, and the programs it can start. */
  box = $state.raw<BoxView | null>(null);
  boxProblem = $state<string | null>(null);
  programs = $state.raw<ProgramsView | null>(null);
  programsProblem = $state<string | null>(null);
  /** Why the supervisor does not answer (the control service's 502), or null while it does. */
  unreachable = $state<string | null>(null);
  /** Writes are off. Since ctl1c the supervisor's own page takes them; CONTROL_READONLY binds a control service, not it. */
  readOnly = $state(false);
  /** This page is the supervisor's (null while that is asked). */
  here = $state<boolean | null>(null);
  /** A control service's page: where the Control page lives instead. */
  elsewhere = $state<string | null>(null);
  /** The dashboard the supervisor reads its data from, as it names it. */
  dashboard = $state<string | null>(null);
  private helloAnswer: Promise<boolean> | null = null;
  /** Before the first answer. */
  loading = $state(true);
  /** This browser holds a key the supervisor took at the last look. */
  paired = $state(storedKey() !== null);
  /** The supervisor asks this browser to pair (no key, or a forgotten one). */
  needsPairing = $state(storedKey() === null);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private watching = 0;
  /** How many open parts show the box and the programs, and when each was last asked. */
  private needs = { box: 0, programs: 0 };
  private asked = { box: 0, programs: 0 };

  /** A part that shows the box or the programs while it is open: asked at once (if not just asked), then with the pool. The returned function lets go. */
  need(what: "box" | "programs"): () => void {
    this.needs[what] += 1;
    if (Date.now() - this.asked[what] >= SIDE_MS) void this.side(what);
    let let_go = false;
    return () => {
      if (let_go) return;
      let_go = true;
      this.needs[what] -= 1;
    };
  }

  /** The box's or the programs' state, when a part shows it and it was not asked in the last SIDE_MS (`again`: after an action of the page). */
  async side(what: "box" | "programs", again = false): Promise<void> {
    if (this.needs[what] <= 0 || (!again && Date.now() - this.asked[what] < SIDE_MS)) return;
    this.asked[what] = Date.now();
    if (what === "box") {
      const box = await call<BoxView>("GET", "/box");
      if (box.ok && box.value) {
        this.box = box.value;
        this.boxProblem = null;
      } else if (!(box.status === 401 && box.pair)) this.boxProblem = box.detail;
      return;
    }
    const programs = await call<ProgramsView>("GET", "/programs");
    if (programs.ok && programs.value) {
      this.programs = programs.value;
      this.programsProblem = null;
    } else if (!(programs.status === 401 && programs.pair)) this.programsProblem = programs.detail;
  }

  async refresh(): Promise<void> {
    const [answer, runs, presets] = await Promise.all([call<PoolView>("GET", "/state"), call<RunsView>("GET", "/runs"), call<PresetsView>("GET", "/presets"), this.side("box"), this.side("programs")]);
    this.loading = false;
    if (presets.ok && presets.value) {
      this.presets = presets.value;
      this.presetsProblem = null;
    } else if (!(presets.status === 401 && presets.pair)) this.presetsProblem = presets.detail;
    if (runs.ok && runs.value) {
      this.runs = runs.value;
      this.runsProblem = null;
    } else if (!(runs.status === 401 && runs.pair)) this.runsProblem = runs.detail;
    if (answer.ok && answer.value) {
      this.pool = answer.value;
      this.unreachable = null;
      this.paired = true;
      this.needsPairing = false;
    } else if (answer.status === 401 && answer.pair) {
      // Refused was the key this look was sent with. Another key in the storage now is a pairing made
      // meanwhile (in another tab of this page, or here while this look was under way): it is kept, and the
      // next look goes with it. Before ctl1d a tab without a key took the other tab's new key away.
      const now = storedKey();
      if (now !== null && now !== answer.sent) return;
      // No key, or one the supervisor forgot: this browser pairs (again); nothing of the pool is kept.
      storeKey(null);
      this.pool = null;
      this.runs = null;
      this.runOptions = null;
      this.presets = null;
      this.box = null;
      this.programs = null;
      this.paired = false;
      this.needsPairing = true;
      this.unreachable = null;
    } else {
      this.unreachable = answer.detail;
    }
  }

  /**
   * Whether this page is the supervisor's: asked once (the shell asks too), with no key. A page that is
   * not drops a key it may hold from before ctl1c and from then on sends none.
   */
  hello(): Promise<boolean> {
    this.helloAnswer ??= call<{ supervisor?: unknown; dashboard?: unknown }>("GET", "/hello", undefined, false).then((answer) => {
      const yes = answer.ok && answer.value?.supervisor === true;
      supervisorPage = yes;
      this.here = yes;
      if (yes) this.dashboard = typeof answer.value?.dashboard === "string" ? answer.value.dashboard : null;
      else {
        storeKey(null);
        this.paired = false;
        this.needsPairing = false;
        this.elsewhere = answer.elsewhere;
        this.loading = false;
      }
      return yes;
    });
    return this.helloAnswer;
  }

  /**
   * Looks at the pool while the page is open; the returned function stops it. `everyMs`: the pause when
   * nothing is under way (the Overview reads every 30 s: a look asks Docker and checks every preset again).
   */
  watch(everyMs = SLOW_MS): () => void {
    const mine = ++this.watching;
    const tick = async (): Promise<void> => {
      if (!(await this.hello())) return;
      await this.refresh();
      if (mine !== this.watching) return;
      const busy =
        (this.pool?.servers.some((s) => s.busy) ?? false) ||
        (this.runs?.runs.some((r) => r.state === "starting" || r.state === "stopping") ?? false) ||
        (this.presets?.starts.some((p) => p.state === "running") ?? false);
      this.timer = setTimeout(() => void tick(), busy ? FAST_MS : everyMs);
    };
    void tick();
    return () => {
      if (mine === this.watching) this.watching++;
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
    };
  }

  async act(n: number, action: Exclude<ServerAction, "reset">, force = false): Promise<Outcome<ActionAccepted>> {
    const body = action === "start" ? {} : { force };
    const answer = await call<ActionAccepted>("POST", `/servers/${n}/${action}`, body);
    void this.refresh();
    return answer;
  }

  /* Stage 6: ServerReplay's recordings of a server (read on demand: it asks the server under its lock), and the page's own recording. */
  recordings(n: number): Promise<Outcome<RecordingsView>> {
    return call<RecordingsView>("GET", `/servers/${n}/recordings`);
  }

  async startRecording(n: number, area: ChunkAreaView): Promise<Outcome<RecordingView>> {
    const answer = await call<RecordingView>("POST", `/servers/${n}/recordings/start`, area);
    void this.refresh();
    return answer;
  }

  /* ctl4's review, point 4b: the reset carries the world.prev its question named (its time, or null for none). */
  async reset(n: number, previous: string | null): Promise<Outcome<ActionAccepted>> {
    const answer = await call<ActionAccepted>("POST", `/servers/${n}/reset`, { previous });
    void this.refresh();
    return answer;
  }

  /* ctl4's review, point 1: the status is asked by a click only. */
  askStatus(n: number): Promise<Outcome<ReplayStatusView>> {
    return call<ReplayStatusView>("POST", `/servers/${n}/recordings/status`, {});
  }

  async stopRecording(n: number, name: string): Promise<Outcome<{ n: number; stopped: boolean; message: string }>> {
    const answer = await call<{ n: number; stopped: boolean; message: string }>("POST", `/servers/${n}/recordings/stop`, { name });
    void this.refresh();
    return answer;
  }

  async save(n: number, settings: ServerSettings): Promise<Outcome<SettingsSavedView>> {
    const answer = await call<SettingsSavedView>("PUT", `/servers/${n}/settings`, settings);
    void this.refresh();
    return answer;
  }

  logs(n: number, lines: number): Promise<Outcome<LogsView>> {
    return call<LogsView>("GET", `/servers/${n}/logs?lines=${lines}`);
  }

  /** The Launch form's description (the options, this checkout's providers, the server's players); asked again with `again`. */
  async options(again = false): Promise<Outcome<RunOptionsView>> {
    if (this.runOptions && !again) return { ok: true, value: this.runOptions, detail: "", status: 200, pair: false, elsewhere: null, sent: null };
    const answer = await call<RunOptionsView>("GET", "/runs/options");
    if (answer.ok && answer.value) this.runOptions = answer.value;
    return answer;
  }

  /** What a description makes (its arguments, variables and command), or why it does not check. Starts nothing. */
  preview(description: RunDescription): Promise<Outcome<RunPreview>> {
    return call<RunPreview>("POST", "/runs/preview", description);
  }

  async launch(description: RunDescription): Promise<Outcome<RunAccepted>> {
    const answer = await call<RunAccepted>("POST", "/runs", description);
    void this.refresh();
    return answer;
  }

  async runAction(id: string, action: "stop" | "remove", force = false): Promise<Outcome<RunAccepted>> {
    const answer = await call<RunAccepted>("POST", `/runs/${encodeURIComponent(id)}/${action}`, { force });
    void this.refresh();
    return answer;
  }

  /** Cancels a start under way: no container is made for it. */
  async cancelRun(id: string): Promise<Outcome<RunAccepted>> {
    const answer = await call<RunAccepted>("POST", `/runs/${encodeURIComponent(id)}/cancel`, {});
    void this.refresh();
    return answer;
  }

  /** Clears a server's lock that a process of the box left behind (the supervisor checks it again first). */
  async clearBoxLock(n: number): Promise<Outcome<RunAccepted>> {
    const answer = await call<RunAccepted>("POST", `/runs/locks/${n}/clear`, {});
    void this.refresh();
    return answer;
  }

  /** What starting a preset would do now, step by step; starts nothing. */
  presetPlan(id: string): Promise<Outcome<PresetPlanView>> {
    return call<PresetPlanView>("GET", `/presets/${encodeURIComponent(id)}/plan`);
  }

  /** Saves a preset: the run as Launch describes it, the server's settings or null. */
  async savePreset(name: string, run: RunDescription, server: ServerSettings | null, replace = false): Promise<Outcome<PresetAccepted>> {
    const answer = await call<PresetAccepted>("POST", "/presets", { name, run, server, replace });
    void this.refresh();
    return answer;
  }

  async renamePreset(id: string, name: string): Promise<Outcome<PresetAccepted>> {
    const answer = await call<PresetAccepted>("POST", `/presets/${encodeURIComponent(id)}/rename`, { name });
    void this.refresh();
    return answer;
  }

  async deletePreset(id: string): Promise<Outcome<PresetAccepted>> {
    const answer = await call<PresetAccepted>("POST", `/presets/${encodeURIComponent(id)}/delete`, {});
    void this.refresh();
    return answer;
  }

  /**
   * Starts a preset's steps; the page asks first, as Launch does, on a plan read right before the question.
   * `plan` is that plan's digest: the supervisor starts nothing when its own plan differs (ctl3's review, point 1).
   */
  async startPreset(id: string, plan: string): Promise<Outcome<PresetAccepted>> {
    const answer = await call<PresetAccepted>("POST", `/presets/${encodeURIComponent(id)}/start`, { plan });
    void this.refresh();
    return answer;
  }

  async cancelPresetStart(id: string): Promise<Outcome<PresetAccepted>> {
    const answer = await call<PresetAccepted>("POST", `/presets/starts/${encodeURIComponent(id)}/cancel`, {});
    void this.refresh();
    return answer;
  }

  /* Stage 7: the box, as npm run box:up and box:down do it. */
  async startBox(): Promise<Outcome<BoxAccepted>> {
    const answer = await call<BoxAccepted>("POST", "/box/start", {});
    void this.side("box", true);
    return answer;
  }

  /** Forced: with the ids of the runs and the servers of the locks the question named (the supervisor refuses when the box holds others now). */
  async stopBox(force: boolean, runs: string[], locks: number[]): Promise<Outcome<BoxAccepted>> {
    const answer = await call<BoxAccepted>("POST", "/box/stop", force ? { force: true, runs, locks } : {});
    void this.side("box", true);
    return answer;
  }

  boxLogs(lines: number): Promise<Outcome<BoxLogsView>> {
    return call<BoxLogsView>("GET", `/box/logs?lines=${Math.trunc(lines)}`);
  }

  /* Stage 7: a program of the checkout, by its id of the supervisor's closed list, with arguments of closed sets. */
  async startProgram(id: ProgramId, args: ProgramArgs): Promise<Outcome<ProgramAccepted>> {
    const answer = await call<ProgramAccepted>("POST", `/programs/${encodeURIComponent(id)}/start`, args);
    void this.side("programs", true);
    return answer;
  }

  async stopProgram(id: ProgramId): Promise<Outcome<ProgramAccepted>> {
    const answer = await call<ProgramAccepted>("POST", `/programs/${encodeURIComponent(id)}/stop`, {});
    void this.side("programs", true);
    return answer;
  }

  programOutput(id: ProgramId, lines: number): Promise<Outcome<ProgramOutputView>> {
    return call<ProgramOutputView>("GET", `/programs/${encodeURIComponent(id)}/output?lines=${Math.trunc(lines)}`);
  }

  maintenance(): Promise<Outcome<MaintenanceView>> {
    return call<MaintenanceView>("GET", "/maintenance");
  }

  /** What was done from the page, newest first; `skip` reads further back. */
  activity(skip = 0): Promise<Outcome<ActivityView>> {
    return call<ActivityView>("GET", skip > 0 ? `/activity?skip=${Math.trunc(skip)}` : "/activity");
  }

  runLogs(id: string, lines: number): Promise<Outcome<RunLogsView>> {
    return call<RunLogsView>("GET", `/runs/${encodeURIComponent(id)}/logs?lines=${lines}`);
  }

  /**
   * Pairs this browser with a code (from the supervisor's terminal or `npm run supervisor:pair`).
   * The key of the answer is kept and never shown; the request itself carries no key.
   */
  async pair(code: string): Promise<Outcome<{ label: string }>> {
    // A code goes to the supervisor's own page only, never to a control service's.
    if (!(await this.hello())) return { ok: false, value: null, detail: "this page is not the supervisor's: pair on its own page", status: 0, pair: false, elsewhere: this.elsewhere, sent: null };
    // Sent without the key this browser may hold: the answer then carries the new one whole.
    const answer = await call<{ key?: unknown; label?: unknown }>("POST", "/pair", { code: code.trim() }, false);
    const key = answer.value?.key;
    if (!answer.ok || typeof key !== "string" || !KEY_PATTERN.test(key)) {
      return { ...answer, ok: false, value: null, detail: answer.ok ? "the supervisor's answer held no key" : answer.detail };
    }
    storeKey(key);
    this.paired = true;
    this.needsPairing = false;
    void this.refresh();
    return { ...answer, value: { label: String(answer.value?.label ?? "") } };
  }

  /** Drops this browser's key here and asks the supervisor to forget it. */
  async unpair(): Promise<Outcome<unknown>> {
    const answer = await call<unknown>("POST", "/unpair", {});
    storeKey(null);
    this.pool = null;
    this.runs = null;
    this.runOptions = null;
    this.presets = null;
    this.box = null;
    this.programs = null;
    this.paired = false;
    this.needsPairing = true;
    return answer;
  }
}

export const supervisor = new SupervisorStore();

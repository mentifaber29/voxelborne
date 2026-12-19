// Starting a preset (stage 5): what a person could do by clicking the existing actions in order, each
// step through the same method and with its own checks, never with force:
//
//   1. check: the preset read again and its run checked again, as Launch checks a run;
//   2. settings: when the preset names the server's settings and they differ, they are saved as that
//      server's (Servers' PUT /settings, settings.ts checkSettings), and only for a server that is not up
//      and has no action under way. A server that is up with other settings stops the start: its restart
//      stays a click on Servers;
//   3. server: a server that is not up is started (Servers' Start, with its memory check), and the step
//      waits until it is healthy (at most SERVER_WAIT_MS); one that is starting is waited for;
//   4. run: the server's state read fresh (not the cached look) and, when the preset names settings, the
//      server's running settings must be the preset's; then the run's start, as Launch's (runs.ts start:
//      the box, the server, its lock, one run per server, the gate and the difficulty when the run says so).
//
// What was reviewed is what starts (ctl3's review, point 1): the plan carries a digest of the preset's
// revision and of its steps as shown; the start carries it, and the supervisor plans afresh and starts
// nothing (409) when its own plan's digest differs. The page reads the plan again right before it asks.
//
// One start per server (point 2): a preset's start is refused while another preset's start or a run's
// start under way names the same server. The steps are kept while the supervisor runs and shown; a start
// can be cancelled before the run's step and while it waits for the server; once the run's step began the
// cancel is refused there (the run is then cancelled or stopped as a run, point 10). What a step started
// stays (a server that was started stays up). Each step that acts is an activity line, naming the preset
// and its id, and so is the start's end. At the supervisor's end (close) no start is taken, every start
// under way is cancelled, then waited for (point 9).
import crypto from "node:crypto";
import { SETTING_NAMES, variableText } from "./cardText";
import { abortableSleep } from "./cpuGate";
import { MAX_PRESETS, PRESET_ID, type Presets } from "./presets";
import { ownWorld } from "./runDescription";
import type { PresetsApi } from "./http";
import { pendingChanges } from "./settings";
import { Refusal } from "./supervisor";
import type { ActivityInput } from "./activity";
import type { ActionAccepted, PoolView, PresetAccepted, PresetPlanView, PresetStartView, PresetStepView, RunAccepted, RunDescription, RunPreview, ServerSettings, SettingsSavedView } from "./types";

export const SERVER_WAIT_MS = 15 * 60 * 1000;
const POLL_MS = 3000;
/** Preset starts kept after they ended, newest first. */
const KEEP = 10;
/** Preset starts under way at once. */
const MAX_RUNNING = 2;
const START_ID = /^[0-9a-f]{8}$/;
/** A plan's digest as the start carries it. */
export const PLAN_DIGEST = /^[0-9a-f]{16}$/;

export interface PresetStartOptions {
  presets: Pick<Presets, "get">;
  supervisor: {
    /** The pool; fresh: not the cached look (the run's step reads it so). */
    state(o?: { fresh?: boolean }): Promise<PoolView>;
    saveSettings(n: number, raw: unknown): SettingsSavedView;
    start(n: number): Promise<ActionAccepted>;
  };
  runs: {
    start(raw: unknown, by: string): Promise<RunAccepted>;
    preview(raw: unknown): RunPreview;
    /** A run's start under way names server n. */
    startingOn?(n: number): boolean;
  };
  /** An activity line for each step that acts, and for the start's end. */
  record?: (line: ActivityInput) => void;
  /** Hides the secrets in what a step says of an error. */
  clean?: (text: string) => string;
  now?: () => Date;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
  serverWaitMs?: number;
  pollMs?: number;
  newId?: () => string;
}

interface Under {
  view: PresetStartView;
  abort: AbortController;
  server: number;
  done: Promise<void>;
}

const statusOf = (error: unknown): number => (error instanceof Refusal ? error.status : 500);

/** The description as a request sends it: a run is started from its checked values, nothing else. */
const asRequest = (d: RunDescription): Record<string, unknown> => ({ ...d });

/** The digest of a plan: the preset's revision and every step as shown. */
export function planDigest(revision: string | null, steps: readonly PresetStepView[]): string {
  return crypto.createHash("sha256").update(JSON.stringify([revision, steps.map((s) => [s.step, s.state, s.line])])).digest("hex").slice(0, 16);
}

/** The body of POST /presets/<id>/start: {plan}, the digest of the plan the question was asked on. */
export function startBody(raw: unknown): string {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw) || Object.keys(raw).some((k) => k !== "plan")) throw new Refusal(422, "the body takes only plan, the digest of the reviewed plan");
  const plan = (raw as { plan?: unknown }).plan;
  if (typeof plan !== "string" || !PLAN_DIGEST.test(plan)) throw new Refusal(422, "plan is the reviewed plan's digest (16 hex digits): read the plan, then start");
  return plan;
}

export class PresetStarts {
  private readonly starts: Under[] = [];
  private closing = false;

  constructor(private readonly o: PresetStartOptions) {}

  private now(): Date {
    return this.o.now?.() ?? new Date();
  }

  private messageOf(error: unknown): string {
    const text = (error instanceof Error ? error.message : String(error)).split(/\r?\n/)[0];
    return (this.o.clean ? this.o.clean(text) : text).slice(0, 400);
  }

  private note(line: ActivityInput): void {
    try {
      this.o.record?.(line);
    } catch {
      // the activity says itself when it cannot write
    }
  }

  /** What starting the preset would do now, step by step: nothing is started by it. */
  async plan(id: string): Promise<PresetPlanView> {
    const { view, run, server } = this.o.presets.get(id);
    const steps: PresetStepView[] = [{ step: "check", state: view.problem ? "blocked" : "will", line: view.problem ?? "the preset's run passes Launch's checks now; it is checked again at the start" }];
    const done = (preview: RunPreview | null, blocked: string | null): PresetPlanView => ({ preset: view, steps, preview, blocked, digest: planDigest(view.revision, steps) });
    if (!run) return done(null, view.problem ?? "its run does not check");
    // fw3: a preset's steps are a pool server's (its settings, its start); an eval in a new world has none.
    if (ownWorld(run)) return done(null, "its run is an eval in a new world, which names no pool server: start it from Launch (a preset starts a run on a pool server)");
    const pool = await this.o.supervisor.state();
    const sv = pool.servers.find((s) => s.n === run.server);
    if (!sv) return done(null, `server ${run.server} is not in the pool`);
    steps.push(settingsPlan(run.server, server, sv));
    const down = isDown(sv);
    steps.push(
      sv.busy
        ? { step: "server", state: "blocked", line: `server ${sv.n} is busy: ${sv.busy.action} since ${sv.busy.since}` }
        : down
          ? { step: "server", state: "will", line: `start server ${sv.n} (Servers' Start, with its memory check) and wait until it is healthy, at most ${SERVER_WAIT_MS / 60000} minutes${remadeAtStart(sv, server)}` }
          : sv.phase === "starting"
            ? { step: "server", state: "will", line: `wait until server ${sv.n} is healthy` }
            : sv.phase === "healthy" || sv.phase === "running"
              ? { step: "server", state: "skip", line: `server ${sv.n} is up` }
              : { step: "server", state: "blocked", line: `server ${sv.n} is ${sv.phase}: look at it on Servers` }
    );
    let preview: RunPreview | null = null;
    try {
      preview = this.o.runs.preview(asRequest(run));
      const other = this.otherStartOn(run.server, id);
      // The lock as the pool shows it now: held or unreadable, Launch would refuse the run, so the plan says so first.
      if (other) steps.push({ step: "run", state: "blocked", line: other });
      else if (sv.lock.state === "held" || sv.lock.state === "unreadable") steps.push({ step: "run", state: "blocked", line: sv.lock.state === "held" ? `server ${sv.n} is in use by ${sv.lock.job ?? "a job"}: one run per server` : `server ${sv.n}'s lock cannot be read` });
      else steps.push({ step: "run", state: "will", line: `${preview.what}: started as Launch starts it, its server's settings, its lock and the box looked at again then` });
    } catch (error) {
      steps.push({ step: "run", state: "blocked", line: this.messageOf(error) });
    }
    const blocked = steps.find((s) => s.state === "blocked");
    return done(preview, blocked ? blocked.line : null);
  }

  /** Another start under way that names server n: a preset's (but this one's own), or a run's. */
  private otherStartOn(n: number, presetId: string | null): string | null {
    const preset = this.starts.find((s) => s.view.state === "running" && s.server === n && s.view.preset !== presetId);
    if (preset) return `the preset ${preset.view.name} is starting on server ${n}: one start per server`;
    if (this.o.runs.startingOn?.(n)) return `a run is starting on server ${n}: one start per server`;
    return null;
  }

  /** The starts under way and the last that ended, newest first. */
  list(): PresetStartView[] {
    return this.starts.map((s) => ({ ...s.view, steps: s.view.steps.map((step) => ({ ...step })) }));
  }

  /**
   * Starts a preset's steps when the plan the question was asked on (its digest) is the plan now; answered
   * at once, the steps run on and show in list().
   */
  async start(id: string, by: string, reviewed: string): Promise<PresetAccepted & { name: string }> {
    if (this.closing) throw new Refusal(503, "the supervisor is ending: no start is taken");
    if (!PLAN_DIGEST.test(reviewed)) throw new Refusal(422, "plan is the reviewed plan's digest");
    const plan = await this.plan(id);
    const name = plan.preset.name ?? id;
    if (plan.blocked) throw new Refusal(409, `preset ${name} starts nothing now: ${plan.blocked}`);
    if (plan.digest !== reviewed) throw new Refusal(409, `preset ${name} or what its start would do changed since it was reviewed: nothing was started; read its review again`);
    if (this.closing) throw new Refusal(503, "the supervisor is ending: no start is taken");
    if (this.starts.some((s) => s.view.state === "running" && s.view.preset === id)) throw new Refusal(409, `preset ${name} is starting already`);
    const run = plan.preset.run as RunDescription;
    const other = this.otherStartOn(run.server, null);
    if (other) throw new Refusal(409, other);
    if (this.starts.filter((s) => s.view.state === "running").length >= MAX_RUNNING) throw new Refusal(429, `${MAX_RUNNING} presets are starting already: wait until one is done`);
    const sid = this.o.newId?.() ?? crypto.randomBytes(4).toString("hex");
    if (!START_ID.test(sid)) throw new Error("a preset start's id is 8 hex digits");
    const steps: PresetStepView[] = plan.steps.map((s) => ({ step: s.step, state: s.state === "skip" ? "skipped" : "waiting", line: s.line }));
    const under: Under = { view: { id: sid, preset: id, name, by, at: this.now().toISOString(), state: "running", steps, runId: null, cancellable: true }, abort: new AbortController(), server: run.server, done: Promise.resolve() };
    this.starts.unshift(under);
    under.done = this.steps(under, id, by, plan.preset.revision).finally(() => {
      under.view.cancellable = false;
      const v = under.view;
      this.note({ by, action: "preset-ended", preset: plan.preset.name, presetId: PRESET_ID.test(id) ? id : null, server: run.server, run: v.runId, kind: run.kind, outcome: v.state === "done" ? "ok" : v.state === "cancelled" ? "cancelled" : "failed", status: v.state === "done" ? 200 : 409 });
      const ended = this.starts.filter((s) => s.view.state !== "running");
      for (const old of ended.slice(KEEP)) this.starts.splice(this.starts.indexOf(old), 1);
    });
    return { id: sid, name, message: `preset ${name} is starting: its steps show on Presets` };
  }

  /** Cancels a preset's start before its run's step; what a step started stays. */
  cancel(sid: string): PresetAccepted & { name: string; presetId: string } {
    const under = START_ID.test(sid) ? this.starts.find((s) => s.view.id === sid) : undefined;
    if (!under || under.view.state !== "running") throw new Refusal(409, "no start of a preset is under way with this id");
    if (under.abort.signal.aborted) throw new Refusal(409, "it is cancelled already");
    const run = under.view.steps.find((s) => s.step === "run");
    if (!under.view.cancellable || run?.state === "running" || run?.state === "done") {
      throw new Refusal(409, `preset ${under.view.name}'s run is being started: cancel or stop it as a run on Running`);
    }
    under.abort.abort();
    return { id: sid, name: under.view.name, presetId: under.view.preset, message: `preset ${under.view.name}'s start is cancelled: no further step is taken (what a step started stays)` };
  }

  /** Waits for the starts under way (tests). */
  async idle(): Promise<void> {
    while (this.starts.some((s) => s.view.state === "running")) await Promise.all(this.starts.map((s) => s.done));
  }

  /** The supervisor's end: no start is taken from now on, every start under way is cancelled, then waited for. */
  async close(): Promise<void> {
    this.closing = true;
    for (const s of this.starts) if (s.view.state === "running") s.abort.abort();
    await this.idle();
  }

  private async steps(under: Under, id: string, by: string, revision: string | null): Promise<void> {
    const v = under.view;
    const signal = under.abort.signal;
    const step = (name: PresetStepView["step"]): PresetStepView => v.steps.find((s) => s.step === name) as PresetStepView;
    const set = (s: PresetStepView, state: PresetStepView["state"], line?: string): void => {
      s.state = state;
      if (line !== undefined) s.line = line;
    };
    const stopped = (): boolean => {
      if (!signal.aborted) return false;
      for (const s of v.steps) if (s.state === "waiting" || s.state === "running") set(s, "cancelled", "cancelled before this step");
      v.state = "cancelled";
      return true;
    };
    const fail = (s: PresetStepView, error: unknown): void => {
      set(s, "failed", this.messageOf(error));
      for (const rest of v.steps) if (rest.state === "waiting") set(rest, "cancelled", "not taken: a step before it failed");
      v.state = "failed";
    };
    const via = v.name;
    const presetId = PRESET_ID.test(id) ? id : null;
    // 1. The preset and its run, checked again; the revision the question was asked on.
    const check = step("check");
    set(check, "running");
    let run: RunDescription;
    let server: ServerSettings | null;
    try {
      const got = this.o.presets.get(id);
      if (!got.run) throw new Refusal(409, got.view.problem ?? "its run does not check");
      if (got.view.revision !== revision) throw new Refusal(409, "the preset changed since it was reviewed");
      run = got.run;
      server = got.server;
      set(check, "done", "the preset's run passes Launch's checks");
    } catch (error) {
      return fail(check, error);
    }
    const n = run.server;
    // 2. The server's settings, only for a server that is not up and has no action under way.
    if (stopped()) return;
    const settings = step("settings");
    if (settings.state !== "skipped") {
      set(settings, "running");
      try {
        const sv = (await this.o.supervisor.state({ fresh: true })).servers.find((s) => s.n === n);
        if (!sv) throw new Refusal(404, `server ${n} is not in the pool`);
        if (sv.busy) throw new Refusal(409, `server ${n} is busy: ${sv.busy.action} since ${sv.busy.since}`);
        const planned = settingsPlan(n, server, sv);
        if (planned.state === "blocked") throw new Refusal(409, planned.line);
        if (planned.state === "will" && server) {
          if (stopped()) return;
          try {
            this.o.supervisor.saveSettings(n, server);
            this.note({ by, action: "server-settings", server: n, outcome: "ok", status: 200, via, presetId });
          } catch (error) {
            this.note({ by, action: "server-settings", server: n, outcome: statusOf(error) >= 500 ? "failed" : "refused", status: statusOf(error) === 500 ? 422 : statusOf(error), via, presetId });
            throw error;
          }
          set(settings, "done", `saved as server ${n}'s settings`);
        } else set(settings, "skipped", planned.line);
      } catch (error) {
        return fail(settings, error);
      }
    }
    // 3. The server up and healthy.
    if (stopped()) return;
    const up = step("server");
    set(up, "running");
    try {
      let sv = (await this.o.supervisor.state({ fresh: true })).servers.find((s) => s.n === n);
      if (!sv) throw new Refusal(404, `server ${n} is not in the pool`);
      if (sv.phase === "healthy" || sv.phase === "running") set(up, "skipped", `server ${n} is up`);
      else {
        if (isDown(sv)) {
          try {
            await this.o.supervisor.start(n);
            this.note({ by, action: "server-start", server: n, outcome: "ok", status: 202, via, presetId });
          } catch (error) {
            this.note({ by, action: "server-start", server: n, outcome: statusOf(error) >= 500 ? "failed" : "refused", status: statusOf(error), via, presetId });
            throw error;
          }
          set(up, "running", `server ${n} is starting; waiting until it is healthy`);
        } else if (sv.phase !== "starting") throw new Refusal(409, `server ${n} is ${sv.phase}: look at it on Servers`);
        const wait = this.o.serverWaitMs ?? SERVER_WAIT_MS;
        const since = Date.now();
        for (;;) {
          if (stopped()) {
            set(up, "cancelled", `cancelled while server ${n} was starting: it goes on starting (stop it on Servers)`);
            return;
          }
          sv = (await this.o.supervisor.state({ fresh: true })).servers.find((s) => s.n === n);
          if (sv && (sv.phase === "healthy" || sv.phase === "running")) break;
          if (sv && (sv.phase === "unhealthy" || sv.phase === "out-of-memory")) throw new Refusal(409, `server ${n} is ${sv.phase}: look at its log on Servers`);
          if (sv && !sv.busy && isDown(sv) && sv.last && !sv.last.ok) throw new Refusal(409, `server ${n} did not start: ${sv.last.message}`);
          if (Date.now() - since > wait) throw new Refusal(409, `server ${n} was not healthy within ${Math.round(wait / 60000)} minutes`);
          await (this.o.sleep ?? abortableSleep)(this.o.pollMs ?? POLL_MS, signal).catch(() => undefined);
        }
        set(up, "done", `server ${n} is up`);
      }
    } catch (error) {
      return fail(up, error);
    }
    // 4. The run, as Launch starts it, on a server with the preset's settings (read fresh: point 2).
    if (stopped()) return;
    const start = step("run");
    v.cancellable = false;
    set(start, "running");
    try {
      const sv = (await this.o.supervisor.state({ fresh: true })).servers.find((s) => s.n === n);
      if (!sv || isDown(sv)) throw new Refusal(409, `server ${n} is not up any more`);
      if (server) {
        const differ = pendingOf(sv, server);
        if (differ.length > 0) throw new Refusal(409, `server ${n} runs with other settings than the preset's (${differ.join(", ")}): the run does not start`);
      }
    } catch (error) {
      this.note({ by, action: "run-start", server: n, kind: run.kind, outcome: "refused", status: statusOf(error), via, presetId });
      return fail(start, error);
    }
    try {
      const accepted = await this.o.runs.start(asRequest(run), by);
      this.note({ by, action: "run-start", server: n, run: accepted.id, kind: run.kind, outcome: "ok", status: 202, via, presetId });
      v.runId = accepted.id;
      set(start, "done", accepted.message);
      v.state = "done";
    } catch (error) {
      this.note({ by, action: "run-start", server: n, kind: run.kind, outcome: statusOf(error) >= 500 ? "failed" : "refused", status: statusOf(error), via, presetId });
      return fail(start, error);
    }
  }
}

/** A server that is not up: no container, or one that does not run. */
export const isDown = (sv: PoolView["servers"][number]): boolean => sv.phase === "absent" || sv.phase === "stopped";

/** What differs between a server's container and the wanted settings, in words; the seed only for a world not made yet. */
export function pendingOf(sv: PoolView["servers"][number], wanted: ServerSettings): string[] {
  if (!sv.running) return [];
  const names: Record<keyof ServerSettings, string> = { type: "type", replay: "ServerReplay", seed: "seed", difficulty: "difficulty" };
  return pendingChanges(sv.running, wanted)
    .filter((k) => k !== "seed" || !sv.worldExists)
    .map((k) => names[k]);
}

/**
 * What the plan's start line adds when compose makes the server's container again at that start
 * (ctl1d: the plan that is reviewed says it, as the card does): the settings the container was not
 * made with (the preset's, else the server's own; the seed too, which makes compose remake it even
 * for a world that keeps its own), and compose.yaml's other variables that differ. Empty for a
 * server with no container, and for a container a start leaves as it is.
 */
export function remadeAtStart(sv: PoolView["servers"][number], preset: ServerSettings | null): string {
  if (!sv.container || sv.foreignWorld) return "";
  const settings = sv.running ? pendingChanges(sv.running, preset ?? sv.wanted) : [];
  const named = new Set(["TYPE", "MODRINTH_PROJECTS", "SEED", "DIFFICULTY"]);
  const others = (sv.remake?.changes ?? []).filter((change) => !named.has(change.name)).map(variableText);
  const otherwise = sv.remake?.differs && sv.remake.changes.length === 0 ? ["what changed in compose.yaml or .env since it was made"] : [];
  const why = [...settings.map((key) => SETTING_NAMES[key]), ...others, ...otherwise];
  return why.length > 0 ? `; compose makes its container again for it (${why.join(", ")}), its world stays` : "";
}

/** The settings' step for server n now: skip (none named, or the same), will (saved, the server down), blocked (up with others, or busy). */
export function settingsPlan(n: number, wanted: ServerSettings | null, sv: PoolView["servers"][number]): PresetStepView {
  if (!wanted) return { step: "settings", state: "skip", line: "the preset names no settings: the server's as they are" };
  if (sv.busy) return { step: "settings", state: "blocked", line: `server ${n} is busy: ${sv.busy.action} since ${sv.busy.since}` };
  const differ = pendingOf(sv, wanted);
  if (!isDown(sv)) {
    if (differ.length === 0) return { step: "settings", state: "skip", line: `server ${n} runs with the preset's settings` };
    return { step: "settings", state: "blocked", line: `server ${n} is up with other settings (${differ.join(", ")}): restart it with them on Servers, or stop it; a preset never restarts a server that is up` };
  }
  if (sv.foreignWorld && differ.length > 0) return { step: "settings", state: "blocked", line: `server ${n}'s container keeps its world in another checkout: its settings stay as they were, so the preset's (${differ.join(", ")}) cannot be given to it from here` };
  const same = sv.wanted.type === wanted.type && sv.wanted.replay === wanted.replay && sv.wanted.seed === wanted.seed && sv.wanted.difficulty === wanted.difficulty;
  if (same) return { step: "settings", state: "skip", line: `server ${n}'s settings are the preset's already` };
  return { step: "settings", state: "will", line: `save the preset's settings as server ${n}'s (it is not up; they hold from its start)` };
}

/** The presets' routes (http.ts) over the file and the starts. */
export function presetsApi(presets: Presets, starts: PresetStarts): PresetsApi {
  return {
    list: () => ({ ...presets.list(), max: MAX_PRESETS, file: presets.file, starts: starts.list() }),
    plan: (id) => starts.plan(id),
    save: (raw, by) => presets.save(raw, by),
    rename: (id, raw) => presets.rename(id, raw),
    delete: (id) => presets.delete(id),
    start: async (id, by, raw) => starts.start(id, by, startBody(raw)),
    cancel: (id) => starts.cancel(id)
  };
}

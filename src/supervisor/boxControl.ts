// The box from the page (stage 7 of docs/plans/dashboard-control.md): its state, Start (as `npm run
// box:up`), Stop (as `npm run box:down`) and its log, done by the supervisor with Docker, the only
// thing it reaches.
//
// - Start is box.ts's own: the directories it makes (boxDirs), compose's environment (composeEnv over the
//   supervisor's own, with what findBox finds: the mounts, the image's name, the time zone) and compose's
//   words (boxUpWords): a box that runs already is left as it is and only its dashboard brought up, else
//   everything, the image built from the checkout when it changed. The project by name and
//   compose.agent.yaml by its full path, as the runs do (box.ts detachedRunArgs). Nothing of a request
//   changes what is mounted or built: Start takes {}.
// - Stop is `npm run box:down`'s rule: refused while a run of the box runs or starts (its network is the
//   box's), or while a process of the box holds a server's lock (its job would be cut off), unless forced;
//   a forced stop carries the runs its question named and is refused when the box holds others now (a run
//   started between the question and the click would be cut without being named). A start under way of
//   this supervisor's is never cut: it is cancelled on Running first. Forced, each run's container is
//   stopped as Ctrl-C does (`docker stop <its name>`, a name Docker gave and Running lists), then
//   `compose down`.
// - The log is `compose logs` of the box and its dashboard, at most MAX_LINES lines, each with the
//   secrets hidden first and cut (programs.ts keptLine), shown in a panel opened by a click.
// - One action at a time; it runs after the 202, and its end is a line of the activity (box-ended). A
//   failure is caught: background work never rejects.
import fs from "node:fs";
import path from "node:path";
import { BOX_CONTAINER, BOX_DOWN_WORDS, PROJECT, boxUpWords } from "../container/box";
import { sameDirectory, type DockerRun } from "../server/dockerPool";
import { MAX_SERVERS, isPoolNumber } from "../server/pool";
import type { ActivityInput } from "./activity";
import { errorLine } from "./config";
import { keptLine } from "./programs";
import { RUN_ID } from "./runs";
import { Refusal } from "./supervisor";
import type { BoxAccepted, BoxContainerView, BoxLogsView, BoxRunView, BoxView } from "./types";

export const MAX_BOX_LOG_LINES = 1000;
/** compose up with a first build takes minutes. */
const START_TIMEOUT_MS = 20 * 60 * 1000;
/** docker stop waits a run's grace period (30 s) and kills it; compose down the same for the box's two. */
const STOP_TIMEOUT_MS = 3 * 60 * 1000;
const CONTAINER_ID = /^[0-9a-f]{64}$/;
/** A look at the box is given again for this long (ctl5's review, point 4). */
export const VIEW_MS = 5000;

export interface BoxControlOptions {
  docker: DockerRun;
  /** compose.agent.yaml by its full path. */
  composeFile: string;
  /** This checkout: a box started from another is said so. */
  checkout: string;
  /** compose's environment, as npm run box:up makes it (box.ts composeEnv over findBox). */
  composeEnv: () => NodeJS.ProcessEnv;
  /** The directories box:up makes first (box.ts boxDirs). */
  dirs: () => string[];
  mkdir?: (dir: string) => void;
  /** Whether the checkout's .env is a file (tests); else the disk is asked. */
  envFileThere?: () => boolean;
  /** The runs of the box that run, start or stop now (Running's list; `fresh`: not the one of a moment ago). */
  runs: (fresh?: boolean) => Promise<BoxRunView[]>;
  /** Server locks a process of the box holds now. */
  locks: () => Array<{ server: number; job: string }>;
  /** The image's name compose runs (BOX_IMAGE, else this checkout's). */
  image: () => string;
  dashboardUrl: string;
  secrets: () => readonly string[];
  record?: (line: ActivityInput) => void;
  warn?: (line: string) => void;
  now?: () => Date;
}

interface Inspected {
  Id?: string;
  Name?: string;
  State?: { Running?: boolean; Status?: string; StartedAt?: string; Health?: { Status?: string } };
  Config?: { Labels?: Record<string, string>; Image?: string };
}

export class BoxControl {
  private busy: "starting" | "stopping" | null = null;
  private last: BoxView["last"] = null;
  private work: Promise<void> | null = null;
  /** The last look, kept VIEW_MS (ctl5's review, point 4): a look is five or six docker calls. */
  private cached: { at: number; view: BoxView } | null = null;

  constructor(private readonly o: BoxControlOptions) {}

  private now(): Date {
    return this.o.now?.() ?? new Date();
  }

  private compose(...words: string[]): string[] {
    return ["compose", "-p", PROJECT, "-f", this.o.composeFile, ...words];
  }

  private note(line: ActivityInput): void {
    try {
      this.o.record?.(line);
    } catch {
      // the activity says itself when it cannot write
    }
  }

  /** Where the lines of what happens after a start's or a stop's 202 go. */
  recordTo(record: (line: ActivityInput) => void): void {
    this.o.record = record;
  }

  /** A stop under way: no run starts in the box meanwhile (Runs asks). */
  stopping(): boolean {
    return this.busy === "stopping";
  }

  /** The containers of the box's project, as Docker says them: its own two, and the one-offs that run. */
  private async look(): Promise<{ containers: BoxContainerView[]; oneoffs: Array<{ id: string; name: string; service: string }> }> {
    const { stdout } = await this.o.docker(["ps", "-a", "-q", "--no-trunc", "--filter", `label=com.docker.compose.project=${PROJECT}`], { timeoutMs: 15000 });
    const ids = [...new Set(stdout.split(/\r?\n/).map((l) => l.trim()).filter((l) => CONTAINER_ID.test(l)))];
    if (ids.length === 0) return { containers: [], oneoffs: [] };
    const raw = JSON.parse((await this.o.docker(["inspect", ...ids], { timeoutMs: 15000, maxBuffer: 32 * 1024 * 1024 })).stdout) as unknown;
    if (!Array.isArray(raw)) throw new Error("Docker's answer was no list");
    const containers: BoxContainerView[] = [];
    const oneoffs: Array<{ id: string; name: string; service: string }> = [];
    for (const entry of raw as Inspected[]) {
      const labels = entry.Config?.Labels ?? {};
      const service = labels["com.docker.compose.service"];
      if (labels["com.docker.compose.project"] !== PROJECT || typeof service !== "string") continue;
      const name = String(entry.Name ?? "").replace(/^\//, "").slice(0, 128);
      // As box:down counts them: every one-off of the project that runs, whatever its service.
      if (labels["com.docker.compose.oneoff"] === "True") {
        if (entry.State?.Running === true && typeof entry.Id === "string" && CONTAINER_ID.test(entry.Id)) oneoffs.push({ id: entry.Id, name, service: service.slice(0, 40) });
        continue;
      }
      if (service !== "box" && service !== "dashboard") continue;
      containers.push({
        service,
        name: name.slice(0, 100),
        running: entry.State?.Running === true,
        health: typeof entry.State?.Health?.Status === "string" ? entry.State.Health.Status.slice(0, 20) : null,
        status: String(entry.State?.Status ?? "unknown").slice(0, 20),
        startedAt: typeof entry.State?.StartedAt === "string" && !entry.State.StartedAt.startsWith("0001") ? entry.State.StartedAt.slice(0, 40) : null,
        image: typeof entry.Config?.Image === "string" ? entry.Config.Image.slice(0, 200) : null,
        checkout: typeof labels["com.docker.compose.project.working_dir"] === "string" ? labels["com.docker.compose.project.working_dir"].slice(0, 400) : null
      });
    }
    return { containers: containers.sort((a, b) => a.service.localeCompare(b.service)), oneoffs };
  }

  /** What runs in the box: Running's runs, and every other one-off of the project that runs (as box:down counts). */
  private async inBox(oneoffs: Array<{ id: string; name: string; service: string }>, fresh = false): Promise<BoxRunView[]> {
    const runs = [...(await this.o.runs(fresh))];
    const named = new Set(runs.map((r) => r.container).filter(Boolean));
    for (const c of oneoffs) {
      if (named.has(c.name)) continue;
      runs.push({ id: `c-${c.id.slice(0, 12)}`, container: c.name, state: "running", ours: false, what: `a one-off of the box's ${c.service} service`, server: null });
    }
    return runs;
  }

  /** Whether Docker has the image: null when that cannot be told. */
  private async imagePresent(name: string): Promise<boolean | null> {
    try {
      await this.o.docker(["image", "inspect", "--format", "{{.Id}}", name], { timeoutMs: 15000 });
      return true;
    } catch (error) {
      return /no such image/i.test(error instanceof Error ? error.message : String(error)) ? false : null;
    }
  }

  /** The box's state; a look of less than VIEW_MS ago is given again, unless `fresh`. */
  async view(o: { fresh?: boolean } = {}): Promise<BoxView> {
    const now = Date.now();
    if (!o.fresh && this.cached && now - this.cached.at < VIEW_MS) return { ...this.cached.view, busy: this.busy, last: this.last ? { ...this.last } : null };
    let containers: BoxContainerView[] = [];
    let oneoffs: Array<{ id: string; name: string; service: string }> = [];
    let problem: string | null = null;
    let known = true;
    try {
      ({ containers, oneoffs } = await this.look());
    } catch (error) {
      known = false;
      problem = `Docker did not say the box's state: ${errorLine(error instanceof Error ? error.message : String(error), this.o.secrets(), { lines: 2, max: 300 })}`;
    }
    let runs: BoxRunView[] = [];
    try {
      runs = await this.inBox(oneoffs);
    } catch (error) {
      problem ??= `the box's runs could not be listed: ${errorLine(error instanceof Error ? error.message : String(error), this.o.secrets(), { lines: 1, max: 200 })}`;
    }
    const image = this.o.image();
    const up = (s: "box" | "dashboard"): boolean => containers.some((c) => c.service === s && c.running);
    const boxItself = containers.find((c) => c.service === "box") ?? null;
    const from = boxItself?.checkout ?? containers.find((c) => c.checkout)?.checkout ?? null;
    const view: BoxView = {
      state: up("box") && up("dashboard") ? "up" : up("box") || up("dashboard") ? "partly" : "down",
      known,
      containers,
      image: { name: image, present: await this.imagePresent(image), running: boxItself?.running ? boxItself.image : null },
      startedFrom: from,
      ownCheckout: from === null ? null : sameDirectory(from, this.o.checkout),
      envFile: this.envFileThere(),
      runs,
      locks: this.o.locks(),
      busy: this.busy,
      last: this.last ? { ...this.last } : null,
      dashboardUrl: this.o.dashboardUrl,
      commands: { up: "npm run box:up", down: "npm run box:down" },
      problem,
      at: this.now().toISOString()
    };
    this.cached = { at: now, view };
    return view;
  }

  /** The checkout's .env is a file (box:up's own check; a directory of that name is none). */
  private envFileThere(): boolean {
    if (this.o.envFileThere) return this.o.envFileThere();
    try {
      return fs.statSync(path.join(this.o.checkout, ".env")).isFile();
    } catch {
      return false;
    }
  }

  /**
   * The box up as npm run box:up brings it (202): the work goes on after the answer. Only on what is known
   * (ctl5's review, point 1): the containers read without an error; a box that runs gets only its dashboard.
   */
  async start(by: string): Promise<BoxAccepted> {
    if (this.busy) throw new Refusal(409, `the box is ${this.busy} already`);
    // Taken before the first await: a second request meanwhile is refused (ctl5's review, point 8).
    this.busy = "starting";
    let words: string[];
    let boxUp: boolean;
    try {
      if (!this.envFileThere()) throw new Refusal(409, `there is no .env in ${this.o.checkout}: npm run box:up refuses so too (compose would mount a directory in its place). Copy .env.example to .env there, or start the box from the checkout that has one`);
      let found: Awaited<ReturnType<BoxControl["look"]>>;
      try {
        found = await this.look();
      } catch (error) {
        throw new Refusal(503, `Docker did not say the box's state, so it is not started (a box that runs could be made again): ${errorLine(error instanceof Error ? error.message : String(error), this.o.secrets(), { lines: 1, max: 200 })}`);
      }
      const box = found.containers.find((c) => c.service === "box") ?? null;
      const dashboard = found.containers.find((c) => c.service === "dashboard") ?? null;
      boxUp = box?.running === true;
      if (boxUp && dashboard?.running) throw new Refusal(409, "the box and its dashboard are up already");
      const other = found.containers.find((c) => c.checkout !== null && !sameDirectory(c.checkout, this.o.checkout));
      if (other) throw new Refusal(409, `the box's containers are another checkout's (${other.checkout}): start it from there, or stop it there first; from here this checkout's image would be put beside it`);
      words = boxUpWords(boxUp);
    } catch (error) {
      this.busy = null;
      throw error;
    }
    this.cached = null;
    this.work = this.run("start", by, async () => {
      for (const dir of this.o.dirs()) (this.o.mkdir ?? ((d: string) => fs.mkdirSync(d, { recursive: true })))(dir);
      await this.o.docker(this.compose(...words), { env: this.o.composeEnv(), timeoutMs: START_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 });
      return boxUp ? "the box's dashboard is up; the box was left as it was" : "the box and its dashboard are up";
    });
    return { action: "start", accepted: true, message: boxUp ? "the box runs: only its dashboard is brought up (the box is left as it is, so the runs in it keep their network)" : "the box is starting: compose up, the image built from this checkout when it changed (a first build takes minutes)" };
  }

  /**
   * The box stopped as npm run box:down does (202). `raw`: {force?, runs?, locks?}: forced, the ids of the
   * runs and the servers of the locks the question named; refused when the box holds others now.
   */
  async stop(raw: unknown, by: string): Promise<BoxAccepted> {
    const { force, named, locksNamed } = stopBody(raw);
    if (this.busy) throw new Refusal(409, `the box is ${this.busy} already`);
    this.busy = "stopping";
    let names: string[];
    let stopped: Set<string>;
    let lockedBefore: Set<number>;
    try {
      const found = await this.look();
      if (found.containers.length === 0) throw new Refusal(409, "the box is not up: nothing to stop");
      // The owner (2026-11-26): a box another checkout started is stopped there, not from here.
      const other = found.containers.find((c) => c.checkout !== null && !sameDirectory(c.checkout, this.o.checkout));
      if (other) throw new Refusal(409, `the box was started from another checkout (${other.checkout}): it is stopped there (npm run box:down in that checkout, or its own supervisor), not from here`);
      const runs = await this.inBox(found.oneoffs, true);
      const starting = runs.filter((r) => r.state === "starting");
      if (starting.length > 0) throw new Refusal(409, `a run of this supervisor's is starting (${starting.map((r) => r.id).join(", ")}): cancel it on Running first; a start under way is never cut`);
      const locks = this.o.locks();
      if (!force && (runs.length > 0 || locks.length > 0)) {
        const said = [...(runs.length > 0 ? [`${runs.length} run${runs.length === 1 ? " is" : "s are"} in the box (${runs.map((r) => r.id).join(", ")})`] : []), ...(locks.length > 0 ? [`a process of the box holds server ${locks.map((l) => l.server).join(", ")}'s lock`] : [])];
        throw new Refusal(409, `${said.join("; ")}: stopping the box cuts their network. End them on Running first, or stop the box anyway`);
      }
      if (force) {
        const now = runs.map((r) => r.id).sort();
        const asked = [...named].sort();
        if (now.join(",") !== asked.join(",")) throw new Refusal(409, `the box holds other runs now than the question named (${now.join(", ") || "none"}): ask again`);
        const lockNow = locks.map((l) => l.server).sort((a, b) => a - b);
        const lockAsked = [...locksNamed].sort((a, b) => a - b);
        if (lockNow.join(",") !== lockAsked.join(",")) throw new Refusal(409, `a process of the box holds other servers' locks now than the question named (${lockNow.join(", ") || "none"}): ask again`);
      }
      names = runs.map((r) => r.container).filter((n): n is string => typeof n === "string" && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(n));
      stopped = new Set(runs.map((r) => r.id));
      lockedBefore = new Set(locks.map((l) => l.server));
    } catch (error) {
      this.busy = null;
      throw error;
    }
    this.cached = null;
    this.work = this.run("stop", by, async () => {
      // As box:down: each run stopped first (a failed one is said and the rest goes on).
      const failed: string[] = [];
      for (const name of names) await this.o.docker(["stop", name], { timeoutMs: STOP_TIMEOUT_MS }).catch(() => failed.push(name));
      // ctl5's review, point 9c: a run started meanwhile would be cut by compose down unnamed: looked at again.
      const again = await this.inBox((await this.look()).oneoffs, true);
      const newcomers = again.filter((r) => !stopped.has(r.id)).map((r) => r.id);
      for (const l of this.o.locks()) if (!lockedBefore.has(l.server)) newcomers.push(`a lock of server ${l.server}`);
      const first = names.length > 0 ? `${names.length - failed.length} of its ${names.length} run${names.length === 1 ? "" : "s"} stopped${failed.length > 0 ? ` (${failed.join(", ")} did not stop as asked)` : ""}` : "";
      if (newcomers.length > 0) throw new Error(`the box was not stopped: ${newcomers.join(", ")} came in it meanwhile${first ? `; ${first}` : ""}`);
      await this.o.docker(this.compose(...BOX_DOWN_WORDS), { env: this.o.composeEnv(), timeoutMs: STOP_TIMEOUT_MS });
      return `the box is down${first ? `; ${first} first` : ""}${failed.length > 0 ? ", and lost its network with the box" : ""}`;
    });
    return { action: "stop", accepted: true, message: names.length > 0 ? `the box is stopping; first its ${names.length} run${names.length === 1 ? "" : "s"}, as Ctrl-C does` : "the box is stopping" };
  }

  private run(action: "start" | "stop", by: string, work: () => Promise<string>): Promise<void> {
    return (async () => {
      let ok = false;
      let message: string;
      try {
        message = await work();
        ok = true;
      } catch (error) {
        const text = error instanceof Error ? error.message : String(error);
        message = text.startsWith("the box was not stopped") ? errorLine(text, this.o.secrets(), { lines: 1, max: 600 }) : `${action === "start" ? "the box did not come up" : "the box did not stop"}: ${errorLine(text, this.o.secrets(), { lines: 3, max: 600 })}`;
        this.o.warn?.(message);
      }
      this.last = { action, ok, message, at: this.now().toISOString(), by };
      this.busy = null;
      this.cached = null;
      this.note({ by, action: "box-ended", outcome: ok ? "ok" : "failed", status: ok ? 200 : 500 });
    })().catch(() => {
      this.busy = null;
    });
  }

  /** The start or stop under way, waited for (the supervisor's end, tests). */
  async idle(): Promise<void> {
    await this.work;
  }

  async logs(lines: number): Promise<BoxLogsView> {
    const n = Math.max(1, Math.min(MAX_BOX_LOG_LINES, Math.trunc(lines)));
    let text: string;
    try {
      const { stdout, stderr } = await this.o.docker(this.compose("logs", "--no-color", "--tail", String(n), "box", "dashboard"), { env: this.o.composeEnv(), timeoutMs: 20000, maxBuffer: 16 * 1024 * 1024 });
      text = `${stdout}${stderr ? `\n${stderr}` : ""}`;
    } catch (error) {
      throw new Refusal(502, `Docker did not give the box's log: ${errorLine(error instanceof Error ? error.message : String(error), this.o.secrets(), { lines: 2, max: 300 })}`);
    }
    const secrets = this.o.secrets();
    const all = text.split(/\r?\n/).filter((l) => l.trim() !== "").map((l) => keptLine(l, secrets));
    return { lines: all.slice(-n * 2), at: this.now().toISOString() };
  }
}

/**
 * npm run hub's one step (cli.ts): the box and its dashboard brought up when they are known not to be, as
 * the page's Start does; a failure is a line, never the supervisor's end. Resolves when it is done.
 */
export async function bringBoxUp(box: Pick<BoxControl, "view" | "start" | "idle">, record: (line: ActivityInput) => unknown, say: (line: string) => void): Promise<void> {
  try {
    const view = await box.view({ fresh: true });
    if (!view.known) {
      say(`npm run hub: the box's state is not known (${view.problem ?? "Docker did not answer"}); it is not started`);
      return;
    }
    if (view.state === "up") {
      say(`npm run hub: the box and its dashboard are up (${view.dashboardUrl})`);
      return;
    }
    try {
      const accepted = await box.start("this PC");
      record({ by: "this PC", action: "box-start", outcome: "ok", status: 202 });
      say(`npm run hub: ${accepted.message}`);
      await box.idle();
      const after = await box.view({ fresh: true });
      say(`npm run hub: ${after.last?.message ?? "the box's start ended"}`);
    } catch (error) {
      record({ by: "this PC", action: "box-start", outcome: "refused", status: error instanceof Refusal ? error.status : 500 });
      say(`npm run hub: the box was not started: ${errorLine(error instanceof Error ? error.message : String(error), [], { lines: 1, max: 300 })}`);
    }
  } catch (error) {
    say(`npm run hub: ${errorLine(error instanceof Error ? error.message : String(error), [], { lines: 1, max: 300 })}`);
  }
}

/** `{}`, `{force}`, or `{force: true, runs: [ids], locks: [servers]}`: nothing else. */
function stopBody(raw: unknown): { force: boolean; named: string[]; locksNamed: number[] } {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Refusal(422, "the body must be an object");
  const body = raw as Record<string, unknown>;
  if (Object.keys(body).some((k) => k !== "force" && k !== "runs" && k !== "locks")) throw new Refusal(422, "the body takes only force, runs and locks");
  if (body.force !== undefined && typeof body.force !== "boolean") throw new Refusal(422, "force must be true or false");
  const runs = body.runs ?? [];
  if (!Array.isArray(runs) || runs.length > 50 || runs.some((r) => typeof r !== "string" || !RUN_ID.test(r))) throw new Refusal(422, "runs is a list of the runs' ids the question named");
  const locks = body.locks ?? [];
  if (!Array.isArray(locks) || locks.length > MAX_SERVERS || locks.some((n) => !isPoolNumber(n))) throw new Refusal(422, "locks is a list of the servers whose locks the question named");
  return { force: body.force === true, named: runs as string[], locksNamed: locks as number[] };
}

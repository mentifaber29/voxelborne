// A Docker for the run tests (runs.test.ts, runsHttp.test.ts): the box's containers as `docker inspect`
// shows them (the box itself, its dashboard, a pool server, runs of others and of the supervisor), with
// `ps` applying its label filters as Docker does, and every call recorded with its arguments. No real
// Docker. `ignoreFilters` makes `ps` list every container, as a Docker whose filter failed would.
import crypto from "node:crypto";
import type { DockerOptions, DockerRun } from "../server/dockerPool";

export interface FakeBoxContainer {
  Id: string;
  Name: string;
  Labels: Record<string, string>;
  Running: boolean;
  Status: string;
  ExitCode: number;
  OOMKilled?: boolean;
  Created: string;
  StartedAt: string;
  FinishedAt: string;
  Cmd: string[];
  Env: string[];
  /** The image it runs (stage 7). */
  Image?: string;
  /** Lines of each stream, each "<RFC3339Nano time> <text>" as `docker logs --timestamps` prints them. */
  stdout: string[];
  stderr: string[];
}

export interface BoxCall {
  args: string[];
  /** compose's environment had one: its variable names, for a test to see what compose got. */
  envNames: string[] | null;
}

/** A compose call's command (run, build), after its -p and -f options. */
export function composeCommand(args: readonly string[]): string | undefined {
  let i = 1;
  while (args[i] === "-p" || args[i] === "-f") i += 2;
  return args[i];
}

export const fakeId = (seed: string): string => crypto.createHash("sha256").update(seed).digest("hex");

const BOX_LABELS = (service: string, oneoff: boolean): Record<string, string> => ({ "com.docker.compose.project": "voxelborne-box", "com.docker.compose.service": service, "com.docker.compose.oneoff": oneoff ? "True" : "False" });

export function boxContainer(): FakeBoxContainer {
  return { Id: fakeId("box"), Name: "/voxelborne-box", Labels: BOX_LABELS("box", false), Running: true, Status: "running", ExitCode: 0, Created: "2026-11-24T20:00:00Z", StartedAt: "2026-11-24T20:00:01Z", FinishedAt: "0001-01-01T00:00:00Z", Cmd: ["node", "--import", "tsx", "src/container/forwardCli.ts"], Env: [], stdout: [], stderr: [] };
}

export function dashboardContainer(): FakeBoxContainer {
  return { ...boxContainer(), Id: fakeId("dashboard"), Name: "/voxelborne-box-dashboard-1", Labels: BOX_LABELS("dashboard", false), Cmd: ["npm", "run", "--silent", "control"] };
}

export function poolContainer(n: number): FakeBoxContainer {
  return { ...boxContainer(), Id: fakeId(`pool-${n}`), Name: `/voxelborne-server${n === 1 ? "" : `-${n}`}-mc-1`, Labels: { "com.docker.compose.project": `voxelborne-server${n === 1 ? "" : `-${n}`}`, "com.docker.compose.service": "mc", "com.docker.compose.oneoff": "False" }, Cmd: [], Env: ["RCON_PASSWORD=rcon-secret-4711"] };
}

/** A run of `npm run box -- ...` (the coordinator's), as compose makes it. */
export function othersRun(o: { seed?: string; running?: boolean; server?: number; cmd?: string[]; exitCode?: number } = {}): FakeBoxContainer {
  const running = o.running ?? true;
  return {
    Id: fakeId(o.seed ?? "coordinator"),
    Name: `/voxelborne-box-agent-run-${fakeId(o.seed ?? "coordinator").slice(0, 12)}`,
    Labels: BOX_LABELS("agent", true),
    Running: running,
    Status: running ? "running" : "exited",
    ExitCode: running ? 0 : (o.exitCode ?? 0),
    Created: "2026-11-25T22:02:20Z",
    StartedAt: "2026-11-25T22:02:24.465872582Z",
    FinishedAt: running ? "0001-01-01T00:00:00Z" : "2026-11-25T23:00:00Z",
    Cmd: o.cmd ?? ["npm", "run", "eval", "--", "-s", "z1-dragon-from-nothing", "-a", "brain", "-n", "1", "--out", "runs/z10l-s6"],
    Env: [...(o.server ? [`MC_SERVER=${o.server}`] : []), "OPENAI_API_KEY=sk-should-never-show", "PATH=/usr/bin"],
    stdout: [],
    stderr: []
  };
}

export class FakeBox {
  readonly calls: BoxCall[] = [];
  containers: FakeBoxContainer[];
  /** `ps` lists every container, whatever its filters (a Docker whose filter failed). */
  ignoreFilters = false;
  /** A `compose ... run` fails with this text. */
  composeFails: string | null = null;
  /** Held until released: a test looks while a start runs. */
  hold: Promise<void> | null = null;
  /** Stage 7: the images Docker has (`image inspect`), and the log `compose logs` gives. */
  images = new Set<string>();
  composeLog: string[] = [];
  /** Called at each `docker stop` (a test changes the world while the box's runs are stopped). */
  beforeStop: (() => void) | null = null;
  /** Every `inspect` and `ps` fails (a Docker that does not answer). */
  down = false;
  /** Called after the image's build, before the container is made: a test changes the world between the two. */
  beforeRun: (() => void) | null = null;
  /** ctl6: what the box's forwarder wrote down (`exec <box> cat /tmp/box.ready`); null: a box that cannot be read. */
  readyFile: string | null = null;
  private clock = 0;
  /** The box's times count from when it was made: the runs compare a run's end with the real clock ("it ended while this supervisor ran"). */
  private readonly base = Date.now();

  constructor(containers: FakeBoxContainer[] = [boxContainer(), dashboardContainer(), poolContainer(1), poolContainer(3)]) {
    this.containers = containers;
  }

  byId(id: string): FakeBoxContainer | undefined {
    return this.containers.find((c) => c.Id === id);
  }

  /** The calls that change something: compose run and build, stop, rm. */
  changes(): string[][] {
    return this.calls.map((c) => c.args).filter((a) => a[0] === "compose" || a[0] === "stop" || a[0] === "rm" || a[0] === "kill");
  }

  private tick(): string {
    this.clock += 1;
    // Docker's nine digits of a second; a second later at each call. (Fixed times of 2026-11-26 10:00 UTC were
    // here before: once the real clock had passed them, every end counted as "before this supervisor started".)
    return new Date(this.base + this.clock * 1000).toISOString().replace("Z", "000001Z");
  }

  readonly run: DockerRun = async (args: string[], options: DockerOptions = {}) => {
    this.calls.push({ args: [...args], envNames: options.env ? Object.keys(options.env).sort() : null });
    if (this.down && (args[0] === "ps" || args[0] === "inspect")) throw new Error("error during connect: the docker engine did not answer in 15 s");
    if (args[0] === "ps") {
      const filters: Array<[string, string]> = [];
      for (let i = 0; i < args.length; i++) {
        if (args[i] !== "--filter") continue;
        const m = /^label=([^=]+)=(.*)$/.exec(args[i + 1] ?? "");
        if (m) filters.push([m[1], m[2]]);
      }
      const listed = this.containers.filter((c) => this.ignoreFilters || filters.every(([k, v]) => c.Labels[k] === v));
      return { stdout: listed.map((c) => `${c.Id}\n`).join(""), stderr: "" };
    }
    if (args[0] === "inspect" && args[1] === "--format") {
      const c = this.containers.find((x) => x.Name === `/${args[3]}`);
      if (!c) throw new Error(`Error: No such object: ${args[3]}`);
      return { stdout: `${c.Running}\n`, stderr: "" };
    }
    if (args[0] === "inspect") {
      const found = args.slice(1).map((id) => this.byId(id)).filter((c): c is FakeBoxContainer => !!c);
      const out = found.map((c) => ({
        Id: c.Id,
        Name: c.Name,
        Created: c.Created,
        State: { Running: c.Running, Status: c.Status, ExitCode: c.ExitCode, OOMKilled: c.OOMKilled ?? false, StartedAt: c.StartedAt, FinishedAt: c.FinishedAt },
        Config: { Labels: c.Labels, Cmd: c.Cmd, Env: c.Env, ...(c.Image ? { Image: c.Image } : {}) }
      }));
      const stdout = JSON.stringify(out);
      if (found.length < args.length - 1) throw Object.assign(new Error("Error: No such object"), { stdout });
      return { stdout, stderr: "" };
    }
    if (args[0] === "image" && args[1] === "inspect") {
      const name = args[args.length - 1];
      if (!this.images.has(name)) throw new Error(`Error response from daemon: No such image: ${name}`);
      return { stdout: "sha256:0", stderr: "" };
    }
    if (args[0] === "compose" && composeCommand(args) === "logs") return { stdout: this.composeLog.join(String.fromCharCode(10)), stderr: "" };
    if (args[0] === "compose" && (composeCommand(args) === "up" || composeCommand(args) === "down")) {
      if (this.hold) await this.hold;
      if (this.composeFails) throw new Error(`Command failed: docker ${args.join(" ")}: ${this.composeFails}`);
      if (composeCommand(args) === "down") {
        this.containers = this.containers.filter((c) => !(c.Labels["com.docker.compose.project"] === "voxelborne-box" && c.Labels["com.docker.compose.oneoff"] === "False"));
        return { stdout: "", stderr: "" };
      }
      for (const make of [boxContainer, dashboardContainer]) {
        const want = make();
        const have = this.containers.find((c) => c.Name === want.Name);
        if (have) {
          have.Running = true;
          have.Status = "running";
        } else this.containers.push(want);
      }
      return { stdout: "", stderr: "" };
    }
    if (args[0] === "compose") {
      if (this.hold) await this.hold;
      if (composeCommand(args) === "build") {
        if (this.composeFails) throw new Error(`Command failed: docker compose build\n${this.composeFails}`);
        this.beforeRun?.();
        return { stdout: "", stderr: "" };
      }
      if (this.composeFails) throw new Error(`Command failed: docker ${args.slice(0, 4).join(" ")}\n${this.composeFails}`);
      const at = args.indexOf("run");
      let i = at + 1;
      let name = "";
      const labels: Record<string, string> = { ...BOX_LABELS("agent", true) };
      const env: string[] = [];
      for (; i < args.length; i++) {
        const a = args[i];
        if (a === "--name") name = args[++i];
        else if (a === "--label") {
          const [k, ...v] = args[++i].split("=");
          labels[k] = v.join("=");
        } else if (a === "-e") env.push(args[++i]);
        else if (a.startsWith("-")) continue;
        else break;
      }
      const cmd = args.slice(i + 1);
      const id = fakeId(`run-${name}`);
      const now = this.tick();
      this.containers.push({ Id: id, Name: `/${name}`, Labels: labels, Running: true, Status: "running", ExitCode: 0, Created: now, StartedAt: now, FinishedAt: "0001-01-01T00:00:00Z", Cmd: cmd, Env: [...env, "PATH=/usr/bin"], stdout: [], stderr: [] });
      return { stdout: `${id}\n`, stderr: "" };
    }
    if (args[0] === "stop") {
      this.beforeStop?.();
      const c = this.byId(args[1]) ?? this.containers.find((x) => x.Name === `/${args[1]}`);
      if (!c) throw new Error(`Error: No such container: ${args[1]}`);
      c.Running = false;
      c.Status = "exited";
      c.ExitCode = 1;
      c.FinishedAt = this.tick();
      return { stdout: `${args[1]}\n`, stderr: "" };
    }
    if (args[0] === "rm") {
      const c = this.byId(args[1]);
      if (!c) throw new Error(`Error: No such container: ${args[1]}`);
      if (c.Running) throw new Error("Error: cannot remove a running container");
      this.containers = this.containers.filter((x) => x !== c);
      return { stdout: `${args[1]}\n`, stderr: "" };
    }
    if (args[0] === "logs") {
      const c = this.byId(args[args.length - 1]);
      if (!c) throw new Error("Error: No such container");
      const tail = Number(args[args.indexOf("--tail") + 1]);
      return { stdout: c.stdout.slice(-tail).join("\n"), stderr: c.stderr.slice(-tail).join("\n") };
    }
    if (args[0] === "exec" && args[2] === "cat" && args[3] === "/tmp/box.ready" && this.readyFile !== null) return { stdout: this.readyFile, stderr: "" };
    throw new Error(`the fake box does not know docker ${args.join(" ")}`);
  };
}

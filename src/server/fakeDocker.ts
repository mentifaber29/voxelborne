// A Docker for tests (servers.test.ts, src/supervisor/*.test.ts): containers as `docker inspect`
// shows them, every call recorded with its arguments and the variables compose got. No real Docker.
import { createHash } from "node:crypto";
import fs from "node:fs";
import { COMPOSE_FILE, type DockerOptions, type DockerRun } from "./dockerPool";
import { poolServer } from "./pool";

/**
 * The service's variables as compose resolves them: compose.yaml's own lines (the real file's), with
 * `${NAME:-default}` and `${NAME:?message}` taken from `env`. A required one that is missing fails
 * in compose's words.
 */
export function composeService(env: NodeJS.ProcessEnv): Record<string, string> {
  const variables: Record<string, string> = {};
  for (const line of fs.readFileSync(COMPOSE_FILE, "utf8").split(/\r?\n/)) {
    const entry = /^ {6}([A-Z_]+): "(.*)"\s*$/.exec(line);
    if (!entry) continue;
    variables[entry[1]] = entry[2].replace(/\$\{(\w+)(?::-([^}]*)|:\?([^}]*))?\}/g, (_all, name: string, fallback: string | undefined, required: string | undefined) => {
      const value = env[name] ?? "";
      if (value !== "") return value;
      if (required !== undefined) throw new Error(`error while interpolating services.mc.environment.${entry[1]}: required variable ${name} is missing a value: ${required}`);
      return fallback ?? "";
    });
  }
  return variables;
}

/** The fake's hash of a service: its variables, both ports and the world's directory, as compose's own covers them. */
export function fakeHash(variables: Record<string, string>, env: NodeJS.ProcessEnv): string {
  const sorted = Object.entries(variables).sort(([a], [b]) => a.localeCompare(b));
  return createHash("sha256").update(JSON.stringify([sorted, env.MC_PORT ?? "", env.RCON_PORT ?? "", env.MC_DATA_DIR ?? ""])).digest("hex");
}

/**
 * A container as compose made it from `env` (dockerPool's composeEnv), with compose's hash on it;
 * `then` are variables whose value was another when it was made (VIEW_DISTANCE 12 before pool1, compose.yaml 10).
 */
export function composeMade(n: number, env: NodeJS.ProcessEnv, o: { running?: boolean; then?: Record<string, string> } = {}): FakeContainer {
  const variables = { ...composeService(env), ...o.then };
  return { n, running: o.running ?? false, dataDir: env.MC_DATA_DIR ?? null, env: Object.entries(variables).map(([name, value]) => `${name}=${value}`), configHash: fakeHash(variables, env) };
}

export interface FakeContainer {
  n: number;
  running: boolean;
  status?: string;
  health?: string | null;
  dataDir: string | null;
  startedAt?: string;
  nanoCpus?: number;
  /** "NAME=value" lines of its environment, RCON_PASSWORD among them as in a real one. */
  env?: string[];
  /** Its log, as `docker logs` gives it. */
  log?: string;
  /** compose's hash on it (its config-hash label); none on a container a test made by hand. */
  configHash?: string;
}

export interface DockerCall {
  args: string[];
  /** The variables of compose's environment that a server's start or stop sets. */
  env: Record<string, string | undefined>;
}

/** The variables a test looks at in compose's environment. */
export const WATCHED = ["MC_PORT", "RCON_PORT", "MC_DATA_DIR", "MC_SERVER_TYPE", "MC_MODRINTH_PROJECTS", "MC_SEED", "MC_DIFFICULTY"] as const;

export class FakeDocker {
  readonly calls: DockerCall[] = [];
  containers = new Map<number, FakeContainer>();
  memTotal = 33_324_748_800;
  /** A call whose arguments start with these fails with this text. */
  failures: Array<{ prefix: string[]; message: string }> = [];
  /** Held until released: a test looks while an action runs. */
  hold: Promise<void> | null = null;
  /** Called before each call is answered: a test changes the containers between two looks. */
  beforeCall: ((args: readonly string[]) => void) | null = null;

  constructor(containers: FakeContainer[] = []) {
    for (const c of containers) this.containers.set(c.n, c);
  }

  readonly run: DockerRun = async (args: string[], options: DockerOptions = {}) => {
    const env: Record<string, string | undefined> = {};
    if (options.env) for (const name of WATCHED) if (options.env[name] !== undefined) env[name] = options.env[name];
    this.calls.push({ args: [...args], env });
    this.beforeCall?.(args);
    for (const f of this.failures) if (f.prefix.every((p, i) => args[i] === p)) throw new Error(`Command failed: docker ${args.join(" ")}\n${f.message}`);
    const name = (n: number): string => poolServer(n).container;
    if (args[0] === "info") return { stdout: `${this.memTotal}\n`, stderr: "" };
    if (args[0] === "ps") return { stdout: [...this.containers.keys()].map((n) => `${name(n)}\n`).join(""), stderr: "" };
    if (args[0] === "inspect") {
      const out = args.slice(1).map((wanted) => {
        const c = [...this.containers.values()].find((x) => name(x.n) === wanted);
        if (!c) throw new Error(`no such container ${wanted}`);
        return {
          Name: `/${wanted}`,
          State: { Running: c.running, Status: c.status ?? (c.running ? "running" : "exited"), ...(c.health ? { Health: { Status: c.health } } : {}), StartedAt: c.startedAt ?? "2026-11-25T01:00:00.000000000Z" },
          Config: {
            Labels: { "com.docker.compose.project": poolServer(c.n).project, "com.docker.compose.service": "mc", ...(c.configHash ? { "com.docker.compose.config-hash": c.configHash } : {}) },
            Env: c.env ?? []
          },
          Mounts: c.dataDir ? [{ Source: c.dataDir, Destination: "/data" }] : [],
          HostConfig: { NanoCpus: c.nanoCpus ?? 0 }
        };
      });
      return { stdout: JSON.stringify(out), stderr: "" };
    }
    if (args[0] === "stats") {
      const lines = args.slice(4).map((wanted) => `${wanted}\t2.768GiB / 31.04GiB\t6.09%`);
      return { stdout: `${lines.join("\n")}\n`, stderr: "" };
    }
    if (args[0] === "logs") {
      const target = args[args.length - 1];
      const c = [...this.containers.values()].find((x) => name(x.n) === target);
      let log = c?.log ?? "";
      const tail = args.indexOf("--tail");
      if (tail >= 0) log = log.split("\n").slice(-Number(args[tail + 1])).join("\n");
      return { stdout: log, stderr: "" };
    }
    // compose's reads (dockerPool's composeHash and composeVariables): answered at once, never held.
    if (isComposeConfig(args)) {
      const variables = composeService(options.env ?? {});
      if (args.includes("--hash")) return { stdout: `mc ${fakeHash(variables, options.env ?? {})}\n`, stderr: "" };
      // As compose prints them: by name, and a dollar sign of a value doubled.
      const printed = Object.fromEntries(Object.entries(variables).sort(([a], [b]) => a.localeCompare(b)).map(([name, value]) => [name, value.replaceAll("$", () => "$$")]));
      return { stdout: JSON.stringify({ name: args[4], services: { mc: { environment: printed, image: "itzg/minecraft-server:java21" } } }), stderr: "" };
    }
    if (this.hold) await this.hold;
    return { stdout: "", stderr: "" };
  };

  /** The calls that change something (start, compose up and down); compose's reads (config) are not among them. */
  changes(): DockerCall[] {
    return this.calls.filter((c) => (c.args[0] === "compose" && !isComposeConfig(c.args)) || c.args[0] === "start" || c.args[0] === "stop" || c.args[0] === "rm");
  }

  /** compose's reads: what a start would make, asked without making it. */
  reads(): DockerCall[] {
    return this.calls.filter((c) => isComposeConfig(c.args));
  }
}

/** `docker compose -f <file> -p <project> config ...`: compose reads, nothing is made. */
function isComposeConfig(args: readonly string[]): boolean {
  return args[0] === "compose" && args[5] === "config";
}

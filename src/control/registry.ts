import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { machineId, sameMachine } from "../core/machine";
import { isPoolNumber, serverForGamePort } from "../server/pool";
import type { ProcessKind, RegistryEntry, ServerRef } from "./types";

/**
 * Where the processes with a control service find each other (w7b): one JSON file per process in a
 * directory outside the checkout, beside the server locks (~/.cache/voxelborne/control,
 * CONTROL_REGISTRY_DIR), so `npm run agent`, the eval's runs and `npm run control` of every checkout
 * and worktree see the same list. A process writes its file once its service listens and removes it
 * when the service stops (and when the process exits). A file whose process is gone (killed, crashed)
 * is removed by the next listing; one whose process lives but whose port no longer answers as that
 * process is left out by the peers (peers.ts) until its process is gone.
 */

export const REGISTRY_ENV = "CONTROL_REGISTRY_DIR";

export function registryDir(env: Record<string, string | undefined> = process.env): string {
  const configured = (env[REGISTRY_ENV] ?? "").trim();
  return configured || path.join(os.homedir(), ".cache", "voxelborne", "control");
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

/** A server's reference: the pool's number for a loopback host on one of the pool's game ports. */
export function serverRef(host: string, port: number, pool: number | null = null): ServerRef {
  const n = pool ?? (LOOPBACK.has(host.toLowerCase()) ? serverForGamePort(port) : null);
  const valid = isPoolNumber(n) ? n : null;
  return { host, port, pool: valid, label: valid !== null ? `server ${valid} (${host}:${port})` : `${host}:${port}` };
}

/** Whether a process runs: true, false, or null when that cannot be told (src/server/lock.ts's probe without `ps`). */
export interface PidProbe {
  alive(pid: number): boolean | null;
  hostname: string;
  /** ct44: this machine's own id, where it has one (src/core/machine.ts). */
  machine?: string | undefined;
}

export const systemPidProbe: PidProbe = {
  alive(pid) {
    try {
      process.kill(pid, 0);
      return true;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ESRCH") return false;
      return code === "EPERM" ? true : null;
    }
  },
  hostname: os.hostname(),
  machine: machineId()
};

export interface RegisterInput {
  port: number;
  kind: ProcessKind;
  label: string;
  server: ServerRef | null;
  checkout: string;
}

export interface Registration {
  readonly id: string;
  readonly file: string;
  entry(): RegistryEntry;
  /** Removes the file; safe to call twice. */
  remove(): void;
}

/** A broken file younger than this may be one being written: it is skipped, not removed. */
const BROKEN_GRACE_MS = 60_000;

function isEntry(v: unknown): v is RegistryEntry {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  return (
    o.version === 1 &&
    typeof o.id === "string" &&
    /^[A-Za-z0-9_-]{1,80}$/.test(o.id) &&
    Number.isInteger(o.pid) &&
    typeof o.hostname === "string" &&
    (o.machine === undefined || typeof o.machine === "string") &&
    Number.isInteger(o.port) &&
    (o.port as number) >= 1 &&
    (o.port as number) <= 65535 &&
    (o.kind === "agent" || o.kind === "eval" || o.kind === "control") &&
    typeof o.label === "string" &&
    typeof o.startedAt === "number"
  );
}

export class Registry {
  readonly dir: string;
  private readonly probe: PidProbe;
  private readonly now: () => number;

  constructor(options: { dir?: string; probe?: PidProbe; now?: () => number } = {}) {
    this.dir = options.dir ?? registryDir();
    this.probe = options.probe ?? systemPidProbe;
    this.now = options.now ?? Date.now;
  }

  private fileOf(id: string): string {
    return path.join(this.dir, `${id}.json`);
  }

  /** Writes this process's entry; it is removed by `remove`, and at the latest when the process exits. */
  register(input: RegisterInput, pid = process.pid): Registration {
    fs.mkdirSync(this.dir, { recursive: true });
    const id = `p${pid}-${randomUUID().slice(0, 8)}`;
    const file = this.fileOf(id);
    const entry: RegistryEntry = { version: 1, id, pid, hostname: this.probe.hostname, ...(this.probe.machine !== undefined ? { machine: this.probe.machine } : {}), port: input.port, kind: input.kind, label: input.label, server: input.server, checkout: input.checkout, startedAt: this.now() };
    // Whole or not at all: a listing never reads half an entry.
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(entry, null, 2)}\n`);
    fs.renameSync(tmp, file);
    let removed = false;
    const remove = (): void => {
      if (removed) return;
      removed = true;
      process.off("exit", remove);
      try {
        fs.rmSync(file, { force: true });
      } catch {
        // gone already, or the directory went away: the next listing finds nothing either way
      }
    };
    // Ctrl-C and errors end the process through exit; a killed process leaves its file to the next listing.
    process.once("exit", remove);
    return {
      id,
      file,
      entry: () => entry,
      remove
    };
  }

  /** The live entries, oldest first; files of processes that are gone are removed on the way. */
  list(): RegistryEntry[] {
    let names: string[];
    try {
      names = fs.readdirSync(this.dir).filter((n) => n.endsWith(".json"));
    } catch {
      return [];
    }
    const live: RegistryEntry[] = [];
    for (const name of names) {
      const file = path.join(this.dir, name);
      let parsed: unknown;
      try {
        parsed = JSON.parse(fs.readFileSync(file, "utf8"));
      } catch {
        this.dropBroken(file);
        continue;
      }
      if (!isEntry(parsed) || `${parsed.id}.json` !== name) {
        this.dropBroken(file);
        continue;
      }
      // ct44: the same machine by its own id, where it has one: the Mac's hostname changes with its network.
      if (sameMachine(parsed, this.probe) && this.probe.alive(parsed.pid) === false) {
        fs.rmSync(file, { force: true });
        continue;
      }
      live.push(parsed);
    }
    return live.sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id));
  }

  get(id: string): RegistryEntry | null {
    return this.list().find((e) => e.id === id) ?? null;
  }

  private dropBroken(file: string): void {
    try {
      if (this.now() - fs.statSync(file).mtimeMs > BROKEN_GRACE_MS) fs.rmSync(file, { force: true });
    } catch {
      // removed meanwhile
    }
  }
}

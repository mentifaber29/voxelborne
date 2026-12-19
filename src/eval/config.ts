import dotenv from "dotenv";
import { poolServer, selectServer } from "../server/pool";
import { isServerTestProcess, offTestServer, testServer, testServerForGamePort } from "../server/testServers";

/** What .env itself says (dotenv does not override what the shell already set). */
const dotenvValues: Record<string, string> = dotenv.config().parsed ?? {};

function env(name: string, fallback: string): string {
  const value = (process.env[name] ?? "").trim();
  return value || fallback;
}

export interface EvalConfig {
  mcHost: string;
  mcPort: number;
  /** Explicit version like "1.21.11", or "auto" to let mineflayer detect it. */
  mcVersion: string;
  rconHost: string;
  rconPort: number;
  rconPassword: string;
  botUsername: string;
  /** The pool server these ports belong to (MC_SERVER, default 1), or null for ports outside the pool. */
  server: number | null;
  /** How the server was chosen, for messages ("MC_SERVER=2", "default"). */
  serverSource: string;
}

export function loadEvalConfig(): EvalConfig {
  const mcHost = env("MC_HOST", "127.0.0.1");
  const selection = selectServer(process.env, dotenvValues);
  // fw1: a server test's process talks to a test server of its own or to none (testServers.ts).
  if (isServerTestProcess() && testServerForGamePort(selection.mcPort) === null) throw new Error(offTestServer(selection.mcPort));
  return {
    mcHost,
    mcPort: selection.mcPort,
    // env1: the version every setup had from .env.example's line, which is gone; "auto" stays a value to set.
    mcVersion: env("MC_VERSION", "1.21.11"),
    rconHost: env("RCON_HOST", mcHost),
    rconPort: selection.rconPort,
    rconPassword: env("RCON_PASSWORD", ""),
    botUsername: env("EVAL_BOT_USERNAME", "EvalBot"),
    server: selection.server,
    serverSource: selection.source
  };
}

/** The same settings pointed at pool server n (a parallel run's own server). */
export function configForServer(base: EvalConfig, n: number): EvalConfig {
  const s = poolServer(n);
  return { ...base, mcPort: s.gamePort, rconPort: s.rconPort, server: n, serverSource: `pool server ${n}` };
}

/** fw1: the same settings pointed at test server t (a server the job made for itself, testServers.ts). */
export function configForTestServer(base: EvalConfig, t: number): EvalConfig {
  const s = testServer(t);
  return { ...base, mcPort: s.gamePort, rconPort: s.rconPort, server: null, serverSource: `test server ${t}` };
}

/** The values .env sets, to tell them apart from what the shell set. */
export function dotenvSettings(): Record<string, string> {
  return dotenvValues;
}

/** "server 2 (127.0.0.1:25566)", "test server 1 (127.0.0.1:25801)", or the address alone outside both. */
export function describeServer(config: Pick<EvalConfig, "server" | "mcHost" | "mcPort">): string {
  if (config.server !== null) return `server ${config.server} (${config.mcHost}:${config.mcPort})`;
  const t = testServerForGamePort(config.mcPort);
  return t !== null ? `test server ${t} (${config.mcHost}:${config.mcPort})` : `${config.mcHost}:${config.mcPort}`;
}

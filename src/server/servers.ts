// The pool of test servers in Docker: npm run servers:up -- <count> | servers:down [-- <n>... | --all] | servers:status
// Server 1 is compose.yaml as it always was (container voxelborne-server-mc-1, server-data/,
// ports 25565 and 25575); server n gets project voxelborne-server-<n>, server-data-<n>/ and
// its ports from pool.ts (servers 2 to 9: 25565 + n - 1 and 25575 + n - 1; 10 and up: 25600 + n and
// 25700 + n). A server's new world comes from .env's MC_SEED, and with none (the default) from a random seed of its own
// (21h: the tests' seed is the test servers' alone).
// The Docker side is dockerPool.ts, which the supervisor (src/supervisor/) uses too.
import dotenv from "dotenv";
import { RconClient } from "./rcon";
import { describeHolder, lockDir } from "./lock";
import { MAX_SERVERS, gib, memoryFit, memoryNeeded, memoryRule, poolServer, type PoolServer } from "./pool";
import { containerStats, dockerMemory, executeStart, mainCheckout, outOfMemorySince, planStart, poolContainers, serverLock, stopServer, systemDocker, type DockerRun } from "./dockerPool";
import { parseTickQuery } from "../eval/ticks";

/** What the commands use of the world; a test gives its own. */
export interface CliDeps {
  docker: DockerRun;
  env: NodeJS.ProcessEnv;
  root: () => Promise<string>;
  log: (line: string) => void;
  error: (line: string) => void;
  /** The tick line of a free server ("" for none). */
  tick: (server: PoolServer) => Promise<string>;
  /** Waits between looks while servers start. */
  sleep: (ms: number) => Promise<void>;
}

function parseCount(raw: string | undefined): number {
  const n = Number(raw);
  if (!raw || !Number.isInteger(n) || n < 1 || n > MAX_SERVERS) throw new Error(`usage: npm run servers:up -- <count from 1 to ${MAX_SERVERS}>`);
  return n;
}

export async function up(args: string[], d: CliDeps): Promise<number> {
  const count = parseCount(args[0]);
  const root = await d.root();
  const [total, existing] = await Promise.all([dockerMemory(d.docker), poolContainers(d.docker)]);
  // Every server that will be up afterwards counts, also ones above the count that already run.
  const after = new Set<number>([...Array.from({ length: count }, (_, i) => i + 1), ...[...existing.values()].filter((c) => c.running).map((c) => c.n)]);
  const fit = memoryFit(after.size, total);
  if (!fit.ok) {
    d.error(
      `${after.size} servers need about ${gib(memoryNeeded(after.size))} in Docker (${memoryRule()}); ` +
        `Docker has ${gib(total)}, which fits ${fit.fits}. Raise Docker Desktop's memory (Settings, Resources) or start fewer.`
    );
    return 2;
  }
  const starts: Array<Promise<string>> = [];
  for (let n = 1; n <= count; n++) {
    const plan = planStart(n, existing.get(n), root);
    d.log(plan.message);
    if (plan.kind === "running") continue;
    starts.push(executeStart(d.docker, plan, d.env).then(() => `server ${n}`));
  }
  const results = await Promise.allSettled(starts);
  let failed = 0;
  for (const r of results) {
    if (r.status === "rejected") {
      failed += 1;
      d.error(`failed: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`);
    }
  }
  await waitHealthy([...after], d);
  await status(d);
  return failed > 0 ? 1 : 0;
}

/** `docker start` does not wait like compose's --wait does. */
async function waitHealthy(servers: number[], d: CliDeps): Promise<void> {
  const deadline = Date.now() + 900000;
  while (Date.now() < deadline) {
    const containers = await poolContainers(d.docker);
    if (servers.every((n) => containers.get(n)?.health !== "starting")) return;
    await d.sleep(3000);
  }
}

export async function down(args: string[], d: CliDeps): Promise<number> {
  const all = args.includes("--all");
  const force = args.includes("--force");
  const numbers = args.filter((a) => !a.startsWith("--")).map((a) => parseCount(a));
  const root = await d.root();
  const existing = await poolContainers(d.docker);
  const targets = numbers.length > 0 ? numbers : [...existing.keys()].filter((n) => all || n >= 2).sort((a, b) => a - b);
  if (targets.length === 0) {
    d.log("No pool server to stop (server 1 only with --all, or use npm run server:down).");
    return 0;
  }
  let refused = 0;
  for (const n of targets) {
    const outcome = await stopServer(d.docker, n, existing.get(n), root, d.env, { force, lock: serverLock(n, d.env) });
    if (outcome.kind === "refused") {
      d.error(outcome.message);
      refused += 1;
      continue;
    }
    d.log(outcome.message);
  }
  return refused > 0 ? 1 : 0;
}

async function tickOf(server: PoolServer): Promise<string> {
  const password = (process.env.RCON_PASSWORD ?? "").trim();
  if (!password) return "";
  try {
    const rcon = await RconClient.connect({ host: (process.env.MC_HOST ?? "").trim() || "127.0.0.1", port: server.rconPort, password, timeoutMs: 3000 });
    try {
      const sample = parseTickQuery(await rcon.send("tick query"));
      return sample ? `tick ${sample.avgMs} ms (P99 ${sample.p99Ms})` : "";
    } finally {
      rcon.close();
    }
  } catch {
    return "no RCON answer";
  }
}

export async function status(d: CliDeps): Promise<number> {
  const [total, containers] = await Promise.all([dockerMemory(d.docker), poolContainers(d.docker)]);
  const running = [...containers.values()].filter((c) => c.running);
  const measured = await containerStats(d.docker, running.map((c) => c.name));
  const stats = new Map<string, string>();
  for (const [name, s] of measured) stats.set(name, `${s.usedBytes === null ? s.usedText : gib(s.usedBytes)}, cpu ${s.cpu}`);
  const shown = new Set<number>([1, ...containers.keys()]);
  d.log(`Docker: ${gib(total)}, fits ${memoryFit(1, total).fits} servers (${memoryRule()}). Locks in ${lockDir(d.env)}.`);
  for (const n of [...shown].sort((a, b) => a - b)) {
    const server = poolServer(n);
    const c = containers.get(n);
    const lock = serverLock(n, d.env);
    const lockText = lock.state === "free" ? "free" : lock.state === "held" ? `locked by ${describeHolder(lock.holder)}` : `free (dead lock: ${lock.reason})`;
    const oom = c?.running ? await outOfMemorySince(d.docker, c) : null;
    const state = c ? (c.running ? (oom ? `up but OUT OF MEMORY since ${oom} (log time; needs a restart, no bot gets in)` : `up (${c.health ?? c.status})`) : c.status) : "not created";
    const parts = [`server ${n}`, state, `ports ${server.gamePort}/${server.rconPort}`, lockText];
    if (c?.running) {
      parts.push(`memory ${stats.get(c.name) ?? "?"}`);
      // No RCON to a server another job holds: vanilla RCON shares one output buffer between
      // connections, so this query could mix its reply into the job's (5p found status asking every
      // server while shards and runs held them). The tick is shown for free servers only.
      const tick = lock.state === "held" ? "" : await d.tick(server);
      if (tick) parts.push(tick);
    }
    if (c?.nanoCpus) parts.push(`CPU limit ${c.nanoCpus / 1e9}`);
    if (c?.dataDir) parts.push(c.dataDir);
    d.log(parts.join(" | "));
  }
  return 0;
}

export async function main(argv: string[], d: CliDeps): Promise<number> {
  const [command, ...args] = argv;
  if (command === "up") return up(args, d);
  if (command === "down") return down(args, d);
  if (command === "status") return status(d);
  d.error("usage: tsx src/server/servers.ts up <count> | down [<n>...] [--all] [--force] | status");
  return 2;
}

if (require.main === module) {
  dotenv.config();
  const deps: CliDeps = {
    docker: systemDocker,
    env: process.env,
    root: mainCheckout,
    log: (line) => console.log(line),
    error: (line) => console.error(line),
    tick: tickOf,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  };
  main(process.argv.slice(2), deps).then(
    (code) => process.exit(code),
    (error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exit(1);
    }
  );
}

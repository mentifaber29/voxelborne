// Round up1 (the owner, 2026-12-08): `npm run up` brings the Minecraft server along. It looks whether
// a server answers at the place the agent will join (MC_SERVER's game port, default 25565); one that
// answers is used as it is, a pool server's or the owner's own. When nothing answers it starts the
// pool server of that number, as `npm run server:up` and `npm run servers:up` do, and waits for it.
//
// What it never does: start a server at a place that is not this PC's pool (another MC_HOST, ports
// outside the pool), accept the Minecraft EULA for anyone (MC_EULA stays the owner's own line in
// .env), or stop a server: the world goes on when `npm run up` ends, as it does after server:up.
//
// Round lan2 (the owner, 2026-12-11; docs/phases/lan2.md): the guide's usual place for an agent is its
// owner's singleplayer world, opened to LAN at that port. Such a world answers as a server does and is
// used as it is, so nothing changed here but two texts: the refusal without the EULA names that way
// first (nobody who follows the guide has set MC_EULA), and a start of the pool server says that a
// world open at the port would have been used instead.
import net from "node:net";
import { gib, memoryFit, memoryNeeded, memoryRule, selectServer } from "./pool";
import { dockerMemory, executeStart, outOfMemorySince, planStart, poolContainers, type DockerRun } from "./dockerPool";

type Env = Record<string, string | undefined>;

export interface EnsureDeps {
  docker: DockerRun;
  /** The settings as the agent reads them: .env with the shell's over it, MC_SERVER as this start names it. */
  env: Env;
  /** What .env itself says (selectServer tells a port of the shell from .env's). */
  file: Env;
  /** The main checkout, where the pool's worlds are. */
  root: () => Promise<string>;
  /** Whether something accepts a connection there. */
  listening: (host: string, port: number) => Promise<boolean>;
  say: (line: string) => void;
  sleep: (ms: number) => Promise<void>;
  /** How long a started server has to answer. Default 15 minutes (a first start downloads the server). */
  waitMs?: number;
}

export type Ensured =
  /** A server answers there already, or was started and answers now. */
  | { kind: "answers" | "started"; host: string; port: number; server: number | null; message: string }
  /** No server, and none was started: why, for a red line. */
  | { kind: "refused"; message: string };

const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

/** One connection attempt: true when the port takes it. */
export function listening(host: string, port: number, timeoutMs = 1500): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const done = (value: boolean): void => {
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
}

const first = (error: unknown): string => (error instanceof Error ? error.message : String(error)).trim().split(/\r?\n/)[0].slice(0, 200);

export async function ensureServer(d: EnsureDeps): Promise<Ensured> {
  const chosen = selectServer(d.env, d.file);
  const host = (d.env.MC_HOST ?? "").trim() || "127.0.0.1";
  const local = LOOPBACK.has(host.toLowerCase());
  const where = `${host}:${chosen.mcPort}`;
  const what = chosen.server !== null && local ? `pool server ${chosen.server} (${where})` : `the server at ${where}`;
  // The pool's own container, when Docker says anything about it: a server that is still starting
  // takes connections before its world is there, and one out of heap takes them and no player.
  const own = async (): Promise<Awaited<ReturnType<typeof poolContainers>> | null> => {
    if (!local || chosen.server === null) return null;
    try {
      return await poolContainers(d.docker);
    } catch {
      return null;
    }
  };
  const until = async (ready: () => Promise<boolean>): Promise<boolean> => {
    const deadline = Date.now() + (d.waitMs ?? 900_000);
    while (!(await ready())) {
      if (Date.now() > deadline) return false;
      await d.sleep(3000);
    }
    return true;
  };

  if (await d.listening(host, chosen.mcPort)) {
    const container = (await own())?.get(chosen.server ?? -1);
    if (container?.running) {
      if (container.health === "starting") {
        d.say(`${what} is starting: waiting for it`);
        const up = await until(async () => (await own())?.get(chosen.server ?? -1)?.health !== "starting");
        if (!up) return { kind: "refused", message: `${what} did not finish starting. Its log: docker logs ${container.name}` };
      }
      const oom = await outOfMemorySince(d.docker, container).catch(() => null);
      if (oom) return { kind: "refused", message: `${what} answers, but it ran out of memory at ${oom} (its log's time) and takes no player any more, though Docker calls it healthy. Start it again: docker restart ${container.name}` };
    }
    // Whose it is: the pool's when its container runs; anything else on that port is the owner's own.
    const pool = container?.running === true;
    return { kind: "answers", host, port: chosen.mcPort, server: pool ? chosen.server : null, message: pool ? `${what} answers and is used as it is` : `a Minecraft server answers at ${where} and is used as it is` };
  }

  if (!local || chosen.server === null) {
    return { kind: "refused", message: `No Minecraft server answers at ${where}, and that is no pool server of this PC (${chosen.source}${local ? "" : `, MC_HOST=${host}`}), so none is started here. Start it, or name a pool server (MC_SERVER).` };
  }
  const n = chosen.server;
  if ((d.env.MC_EULA ?? "").trim().toUpperCase() !== "TRUE") {
    return { kind: "refused", message: `No Minecraft server answers at ${where}, and none is started. To play in a singleplayer world, open it to LAN at port ${chosen.mcPort} first (in the game: Esc, Open to LAN, Port Number ${chosen.mcPort}, Start LAN World), then run the command again. To have the project's own server started there instead, accept the Minecraft EULA yourself (https://aka.ms/MinecraftEULA): set MC_EULA=TRUE in .env.` };
  }
  if (!(d.env.RCON_PASSWORD ?? "").trim()) {
    return { kind: "refused", message: `No Minecraft server answers at ${where}, and none is started: RCON_PASSWORD is not set in .env (the server's own password for its console; any word of your own).` };
  }
  let total: number;
  let existing: Awaited<ReturnType<typeof poolContainers>>;
  try {
    [total, existing] = await Promise.all([dockerMemory(d.docker), poolContainers(d.docker)]);
  } catch (error) {
    return { kind: "refused", message: `No Minecraft server answers at ${where}, and none can be started: Docker does not answer (${first(error)}). Start Docker and run the command again, or start a server of your own on that port.` };
  }
  const after = new Set<number>([n, ...[...existing.values()].filter((c) => c.running).map((c) => c.n)]);
  const fit = memoryFit(after.size, total);
  if (!fit.ok) {
    return { kind: "refused", message: `No Minecraft server answers at ${where}, and one more does not fit: ${after.size} server${after.size === 1 ? "" : "s"} need about ${gib(memoryNeeded(after.size))} in Docker (${memoryRule()}); Docker has ${gib(total)}, which fits ${fit.fits}. Raise Docker Desktop's memory (Settings, Resources; with WSL 2 on Windows: memory= under [wsl2] in .wslconfig) or stop a server.` };
  }
  const plan = planStart(n, existing.get(n), await d.root());
  if (plan.kind === "running") {
    // Its container runs and its port takes no connection: still starting, or stuck.
    d.say(`pool server ${n}'s container runs, but ${where} does not answer yet: waiting for it`);
  } else {
    d.say(plan.message);
    // lan2: whoever meant to play in a singleplayer world reads here why a server comes up instead.
    d.say(`nothing answered at ${where}, so the project's own server is started there; a singleplayer world opened to LAN at port ${chosen.mcPort} would have been used instead (guide/worlds-and-servers.md)`);
    try {
      await executeStart(d.docker, plan, d.env as NodeJS.ProcessEnv);
    } catch (error) {
      return { kind: "refused", message: `Pool server ${n} did not start: ${first(error)}. More: npm run server:logs (server 1), npm run servers:status.` };
    }
  }
  // `docker start` (an existing container) does not wait as compose's --wait does.
  const up = await until(async () => (await own())?.get(n)?.health !== "starting" && (await d.listening(host, chosen.mcPort)));
  if (!up) return { kind: "refused", message: `Pool server ${n} was started, but ${where} does not answer. More: npm run servers:status.` };
  return { kind: "started", host, port: chosen.mcPort, server: n, message: `pool server ${n} is up at ${where}; it stays up when this command ends (npm run ${n === 1 ? "server:down" : `servers:down -- ${n}`} stops it)` };
}

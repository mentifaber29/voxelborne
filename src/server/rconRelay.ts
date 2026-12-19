// ct5: one RCON connection to a server for several agent processes.
//
// Vanilla RCON has one reply buffer for all its connections (src/build/stateSetter.ts sharedChannel
// keeps one connection per process for that reason). A town's site managers are a process each
// (src/brain/town/managers.ts), and with MC_VANILLA=build-assist each of them sends commands: the
// cells placed from afar (`setblock`, `clear`), what no chest holds (`give`). Four connections at
// once mix each other's replies, and a `clear` that reads another's "Changed the block" is a
// missing item to the hands.
//
// The relay is a small RCON server on 127.0.0.1 that holds the one connection to the Minecraft
// server and sends every command of every client over it, one at a time. An agent process is told
// its port with BUILD_RCON_PORT (stateSetter.ts commandChannelFor) and speaks RCON to it as it
// would to the server, with the same password. Whoever else sends commands during such a run (the
// script that fills a town's chests) sends them through `send`, or as one more client.
//
//   npx tsx src/server/rconRelay.ts --server 7 --port 25981
import net from "node:net";
import { parseArgs } from "node:util";
import dotenv from "dotenv";
import { poolServer } from "./pool";
import { RconClient, decodePackets, encodePacket, type RconOptions } from "./rcon";

const TYPE_RESPONSE = 0;
const TYPE_COMMAND = 2;
const TYPE_AUTH_RESPONSE = 2;
const TYPE_AUTH = 3;

export interface RconRelayOptions {
  /** Where the relay listens, on 127.0.0.1; 0: any free port. */
  listenPort: number;
  /** The Minecraft server's RCON. */
  host: string;
  port: number;
  password: string;
  /** How long one command may take at the server. Default 10 s. */
  timeoutMs?: number;
  log?: (line: string) => void;
  /** For tests: the connection to the server. */
  connectTo?: (options: RconOptions) => Promise<Pick<RconClient, "send" | "close">>;
}

export interface RconRelay {
  port: number;
  /** A command over the relay's own connection, in line with the clients'. */
  send(command: string): Promise<string>;
  /** Commands sent to the server so far. */
  sent(): number;
  close(): Promise<void>;
}

export async function startRconRelay(options: RconRelayOptions): Promise<RconRelay> {
  const connectTo = options.connectTo ?? ((o: RconOptions) => RconClient.connect(o));
  let upstream: Promise<Pick<RconClient, "send" | "close">> | null = null;
  let count = 0;
  // One command at a time, whoever asks: the server's reply buffer is one.
  let line: Promise<unknown> = Promise.resolve();
  const connect = (): Promise<Pick<RconClient, "send" | "close">> => {
    upstream ??= connectTo({ host: options.host, port: options.port, password: options.password, timeoutMs: options.timeoutMs ?? 10_000 }).catch((error: unknown) => {
      upstream = null;
      throw error;
    });
    return upstream;
  };
  const drop = (): void => {
    const c = upstream;
    upstream = null;
    void c?.then((r) => r.close()).catch(() => undefined);
  };
  const once = async (command: string): Promise<string> => {
    try {
      return await (await connect()).send(command);
    } catch (error) {
      // A connection the server closed, or a reply that never came: once more on a new one.
      drop();
      options.log?.(`rcon relay: ${error instanceof Error ? error.message : String(error)}; connecting again`);
      return (await connect()).send(command);
    }
  };
  const send = (command: string): Promise<string> => {
    const run = line.then(() => {
      count += 1;
      return once(command);
    });
    line = run.catch(() => undefined);
    return run;
  };

  const sockets = new Set<net.Socket>();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    let buffer: Buffer = Buffer.alloc(0);
    let authed = false;
    // A client's packets are answered in the order they came.
    let turn: Promise<unknown> = Promise.resolve();
    socket.on("error", () => undefined);
    socket.on("close", () => sockets.delete(socket));
    socket.on("data", (chunk) => {
      let decoded: ReturnType<typeof decodePackets>;
      try {
        decoded = decodePackets(Buffer.concat([buffer, chunk]));
      } catch {
        socket.destroy();
        return;
      }
      buffer = decoded.rest;
      for (const packet of decoded.packets) {
        turn = turn.then(async () => {
          if (packet.type === TYPE_AUTH) {
            authed = packet.body === options.password;
            socket.write(encodePacket(authed ? packet.id : -1, TYPE_AUTH_RESPONSE, ""));
            return;
          }
          if (packet.type !== TYPE_COMMAND || !authed) {
            socket.destroy();
            return;
          }
          let body: string;
          try {
            body = await send(packet.body);
          } catch (error) {
            // No reply is the client's timeout; the line says why.
            options.log?.(`rcon relay: "${packet.body.slice(0, 60)}" failed: ${error instanceof Error ? error.message : String(error)}`);
            socket.destroy();
            return;
          }
          if (!socket.destroyed) socket.write(encodePacket(packet.id, TYPE_RESPONSE, body));
        });
      }
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.listenPort, "127.0.0.1", () => resolve());
  });
  const port = (server.address() as net.AddressInfo).port;
  return {
    port,
    send,
    sent: () => count,
    close: async () => {
      for (const s of sockets) s.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      drop();
    }
  };
}

/** BUILD_RCON_PORT: the relay's port for an agent process's commands, or null (the server's own RCON). */
export function relayPort(env: NodeJS.ProcessEnv = process.env): number | null {
  const raw = (env.BUILD_RCON_PORT ?? "").trim();
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(`BUILD_RCON_PORT is a port, not ${JSON.stringify(env.BUILD_RCON_PORT)}`);
  return n;
}

if (require.main === module) {
  dotenv.config({ quiet: true } as dotenv.DotenvConfigOptions);
  const { values } = parseArgs({ options: { server: { type: "string", default: process.env.MC_SERVER ?? "1" }, port: { type: "string", default: "25981" } } });
  const password = (process.env.RCON_PASSWORD ?? "").trim();
  if (!password) throw new Error("no RCON_PASSWORD (.env)");
  const target = poolServer(Number(values.server));
  startRconRelay({ listenPort: Number(values.port), host: (process.env.MC_HOST ?? "").trim() || "127.0.0.1", port: target.rconPort, password, log: (l) => console.log(l) }).then(
    (relay) => console.log(`rcon relay: 127.0.0.1:${relay.port} for server ${values.server} (RCON ${target.rconPort}); agents: BUILD_RCON_PORT=${relay.port}`),
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exit(1);
    }
  );
}

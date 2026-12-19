// The box's port forwarder (docs/docker.md): plain TCP in both directions, nothing read or changed.
//
// The agent in a container keeps every address it has on the PC. Inside the box, 127.0.0.1:25565
// is still pool server 1 and 127.0.0.1:25575 its RCON, because this forwarder listens there and
// passes each connection on to the same port of the PC (host.docker.internal). So the server locks'
// names, the server's name in the memory's worlds.json ("127.0.0.1-25565", 21h) and the dashboard's labels are the same
// in the box and on the PC, and no line of the agent knows which of the two it runs in.
//
// It forwards both ports of every place of the pool (src/server/pool.ts: servers 1 to 9 on 25565 + n - 1
// and 25575 + n - 1, 10 and up on 25600 + n and 25700 + n), as its image's copy of pool.ts has them: a
// change of the pool's ports or of MAX_SERVERS reaches the box only with its image built again
// (npm run box:down, then npm run box:up).
//
// fw2: and both ports of every test server (src/server/testServers.ts: 25800 + t and 25900 + t), so that
// a run in the box plays on the server the eval's host half made for it (src/eval/boxRuns.ts).
//
// The other direction: the dashboard's service listens on 127.0.0.1 only (src/control/server.ts),
// which Docker's published port cannot reach. The forwarder listens on the container's own address
// at that port and passes on to 127.0.0.1, so the service and its checks stay as they are.
import net from "node:net";
import { poolNumbers, poolServer } from "../server/pool";
import { testServer, testSlots } from "../server/testSlots";

export interface ForwardRule {
  listenHost: string;
  listenPort: number;
  targetHost: string;
  targetPort: number;
}

export interface RunningForward {
  rule: ForwardRule;
  /** The port listened on: the rule's, or the one the system gave for 0 (tests). */
  port: number;
  /** Connections passing through now. */
  open(): number;
  /** Stops listening and cuts every connection. */
  close(): Promise<void>;
}

export function describeRule(rule: ForwardRule): string {
  return `${rule.listenHost}:${rule.listenPort} -> ${rule.targetHost}:${rule.targetPort}`;
}

function reset(socket: net.Socket): void {
  if (!socket.destroyed) socket.resetAndDestroy();
}

/**
 * Listens as the rule says and passes every connection on. Both sockets send at once (no Nagle
 * delay: the game's packets are small and timed) and keep a half-closed connection half open, as
 * the two ends would have it without the forwarder. A target that refuses, or either end's reset,
 * resets the other end: the caller gets an error at once, not a connection that says nothing.
 */
export function startForward(rule: ForwardRule, onProblem: (text: string) => void = () => undefined): Promise<RunningForward> {
  const sockets = new Set<net.Socket>();
  let connections = 0;
  const server = net.createServer({ allowHalfOpen: true, noDelay: true }, (client) => {
    const upstream = net.connect({ host: rule.targetHost, port: rule.targetPort, allowHalfOpen: true, noDelay: true });
    connections++;
    sockets.add(client).add(upstream);
    let connected = false;
    upstream.once("connect", () => {
      connected = true;
    });
    upstream.on("error", (error) => {
      if (!connected) onProblem(`${describeRule(rule)}: ${error.message}`);
      reset(client);
    });
    client.on("error", () => reset(upstream));
    // A socket closes once both of its directions ended (or it was reset): then the other goes too.
    upstream.on("close", () => {
      sockets.delete(upstream);
      client.destroy();
    });
    client.on("close", () => {
      sockets.delete(client);
      connections--;
      upstream.destroy();
    });
    client.pipe(upstream);
    upstream.pipe(client);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(rule.listenPort, rule.listenHost, () => {
      server.off("error", reject);
      server.on("error", (error) => onProblem(`${describeRule(rule)}: ${error.message}`));
      resolve({
        rule,
        port: (server.address() as net.AddressInfo).port,
        open: () => connections,
        close: () =>
          new Promise<void>((done) => {
            for (const socket of sockets) socket.destroy();
            server.close(() => done());
          })
      });
    });
  });
}

/** "8768, 8770-8772" or the same with spaces: the ports, in order and once each. Throws on anything else. */
export function parsePorts(raw: string | undefined, name: string): number[] {
  const ports: number[] = [];
  for (const part of (raw ?? "").split(/[\s,]+/).filter(Boolean)) {
    const match = /^(\d+)(?:-(\d+))?$/.exec(part);
    const first = match ? Number(match[1]) : NaN;
    const last = match ? Number(match[2] ?? match[1]) : NaN;
    if (!match || first < 1 || last > 65535 || first > last) throw new Error(`${name} must be ports like "8768, 8770-8772", got "${part}"`);
    for (let p = first; p <= last; p++) if (!ports.includes(p)) ports.push(p);
  }
  return ports;
}

export const DEFAULT_UPSTREAM_HOST = "host.docker.internal";
const LOOPBACK = "127.0.0.1";

/**
 * What the box forwards.
 *
 * Out, from 127.0.0.1 in the box to the same port of BOX_UPSTREAM_HOST (default the PC): every
 * pool server's and every test server's game and RCON port, and BOX_OUT_PORTS (the build planner's).
 *
 * In, from each of the container's own addresses to 127.0.0.1 in the box: BOX_IN_PORTS (the
 * dashboard's port, the one Docker publishes on the PC's 127.0.0.1).
 */
export function boxRules(env: Record<string, string | undefined>, addresses: readonly string[]): ForwardRule[] {
  const upstream = (env.BOX_UPSTREAM_HOST ?? "").trim() || DEFAULT_UPSTREAM_HOST;
  const out: number[] = [];
  for (const n of poolNumbers()) out.push(poolServer(n).gamePort, poolServer(n).rconPort);
  for (const t of testSlots()) out.push(testServer(t).gamePort, testServer(t).rconPort);
  for (const port of parsePorts(env.BOX_OUT_PORTS, "BOX_OUT_PORTS")) if (!out.includes(port)) out.push(port);
  const into = parsePorts(env.BOX_IN_PORTS, "BOX_IN_PORTS");
  const both = into.filter((p) => out.includes(p));
  if (both.length > 0) throw new Error(`port ${both.join(", ")} cannot go both out of the box and into it (BOX_OUT_PORTS, BOX_IN_PORTS)`);
  return [
    ...out.map((port) => ({ listenHost: LOOPBACK, listenPort: port, targetHost: upstream, targetPort: port })),
    ...addresses.flatMap((address) => into.map((port) => ({ listenHost: address, listenPort: port, targetHost: LOOPBACK, targetPort: port })))
  ];
}

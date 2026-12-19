import assert from "node:assert/strict";
import net from "node:net";
import test from "node:test";
import { BASE_GAME_PORT, MAX_SERVERS, poolNumbers, poolServer } from "../server/pool";
import { boxRules, parsePorts, startForward, type RunningForward } from "./portForward";
import { MAX_TEST_SERVERS, testServer, testSlots } from "../server/testSlots";

const LOOPBACK = "127.0.0.1";

function listen(onConnection: (socket: net.Socket) => void): Promise<{ port: number; close(): Promise<void> }> {
  const sockets = new Set<net.Socket>();
  const server = net.createServer({ allowHalfOpen: true }, (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => undefined);
    onConnection(socket);
  });
  return new Promise((resolve) => {
    server.listen(0, LOOPBACK, () =>
      resolve({
        port: (server.address() as net.AddressInfo).port,
        close: () =>
          new Promise<void>((done) => {
            for (const s of sockets) s.destroy();
            server.close(() => done());
          })
      })
    );
  });
}

/** A port nothing listens on: one that was free a moment ago. */
async function closedPort(): Promise<number> {
  const s = await listen(() => undefined);
  await s.close();
  return s.port;
}

function forwardTo(port: number, problems: string[] = []): Promise<RunningForward> {
  return startForward({ listenHost: LOOPBACK, listenPort: 0, targetHost: LOOPBACK, targetPort: port }, (text) => problems.push(text));
}

/** Everything the socket receives until it ends, or the error that ended it. */
function drain(socket: net.Socket): Promise<{ data: Buffer; error: NodeJS.ErrnoException | null }> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let error: NodeJS.ErrnoException | null = null;
    socket.on("data", (c: Buffer) => chunks.push(c));
    socket.on("error", (e: NodeJS.ErrnoException) => (error = e));
    socket.on("close", () => resolve({ data: Buffer.concat(chunks), error }));
  });
}

/** The forwarder's side of a connection closes a moment after the caller's: waits for the count. */
async function settled(forward: RunningForward): Promise<number> {
  for (let i = 0; i < 200 && forward.open() > 0; i++) await new Promise((resolve) => setTimeout(resolve, 10));
  return forward.open();
}

test("bytes pass in both directions, unchanged and in order", async () => {
  const target = await listen((socket) => socket.pipe(socket));
  const forward = await forwardTo(target.port);
  try {
    const client = net.connect({ host: LOOPBACK, port: forward.port });
    const done = drain(client);
    // Larger than one socket buffer, so the pipes' back-pressure is on the way too.
    const sent = Buffer.alloc(3 * 1024 * 1024);
    for (let i = 0; i < sent.length; i++) sent[i] = (i * 31) % 251;
    client.end(sent);
    const { data, error } = await done;
    assert.equal(error, null);
    assert.equal(data.length, sent.length);
    assert.ok(data.equals(sent));
  } finally {
    await forward.close();
    await target.close();
  }
});

test("a half-closed connection stays open for the answer", async () => {
  // The target answers only once the caller has ended its side, as a request/response exchange does.
  const target = await listen((socket) => {
    const chunks: Buffer[] = [];
    socket.on("data", (c: Buffer) => chunks.push(c));
    socket.on("end", () => socket.end(`heard ${Buffer.concat(chunks).toString("utf8")}`));
  });
  const forward = await forwardTo(target.port);
  try {
    const client = net.connect({ host: LOOPBACK, port: forward.port, allowHalfOpen: true });
    const done = drain(client);
    client.end("ping");
    const { data, error } = await done;
    assert.equal(error, null);
    assert.equal(data.toString("utf8"), "heard ping");
  } finally {
    await forward.close();
    await target.close();
  }
});

test("a target that refuses resets the caller at once and is said", async () => {
  const problems: string[] = [];
  const forward = await forwardTo(await closedPort(), problems);
  try {
    const client = net.connect({ host: LOOPBACK, port: forward.port });
    const started = Date.now();
    const { data, error } = await drain(client);
    assert.equal(data.length, 0);
    // A reset, as a caller of the closed port itself would see an error: never a quiet, empty end.
    assert.equal(error?.code, "ECONNRESET");
    assert.ok(Date.now() - started < 5000, "the caller waited for the refusal");
    assert.equal(problems.length, 1);
    assert.match(problems[0], /ECONNREFUSED/);
    assert.equal(await settled(forward), 0);
  } finally {
    await forward.close();
  }
});

test("the target's end reaches the caller, and the count of open connections follows", async () => {
  const target = await listen((socket) => socket.end("bye"));
  const forward = await forwardTo(target.port);
  try {
    const client = net.connect({ host: LOOPBACK, port: forward.port });
    assert.equal((await drain(client)).data.toString("utf8"), "bye");
    assert.equal(await settled(forward), 0);
  } finally {
    await forward.close();
    await target.close();
  }
});

test("closing the forwarder cuts what passes through and frees the port", async () => {
  const target = await listen(() => undefined);
  const forward = await forwardTo(target.port);
  const client = net.connect({ host: LOOPBACK, port: forward.port });
  const done = drain(client);
  await new Promise<void>((resolve) => client.once("connect", () => resolve()));
  await forward.close();
  await done;
  const again = await startForward({ listenHost: LOOPBACK, listenPort: forward.port, targetHost: LOOPBACK, targetPort: target.port });
  await again.close();
  await target.close();
});

test("a port in use is an error, not a forwarder that listens nowhere", async () => {
  const taken = await listen(() => undefined);
  try {
    await assert.rejects(startForward({ listenHost: LOOPBACK, listenPort: taken.port, targetHost: LOOPBACK, targetPort: 1 }), /EADDRINUSE/);
  } finally {
    await taken.close();
  }
});

test("parsePorts reads lists and ranges and refuses the rest", () => {
  assert.deepEqual(parsePorts(undefined, "X"), []);
  assert.deepEqual(parsePorts("  ", "X"), []);
  assert.deepEqual(parsePorts("8768, 8770-8772 8768", "X"), [8768, 8770, 8771, 8772]);
  for (const bad of ["abc", "0", "70000", "8772-8770", "8768;8769", "-5"]) assert.throws(() => parsePorts(bad, "BOX_OUT_PORTS"), /BOX_OUT_PORTS must be ports/, bad);
});

test("the box forwards every pool server's ports out and the dashboard's in", () => {
  const rules = boxRules({ BOX_OUT_PORTS: "8768", BOX_IN_PORTS: "8770" }, ["172.20.0.2"]);
  const out = rules.filter((r) => r.listenHost === LOOPBACK);
  // The same port on both sides: 127.0.0.1:<port> names the same server in the box as on the PC.
  for (const r of out) assert.deepEqual([r.targetHost, r.targetPort], ["host.docker.internal", r.listenPort]);
  const ports = out.map((r) => r.listenPort);
  for (const n of poolNumbers()) assert.ok(ports.includes(poolServer(n).gamePort) && ports.includes(poolServer(n).rconPort), `server ${n}`);
  // fw2: and every test server's (src/server/testSlots.ts).
  for (const t of testSlots()) assert.ok(ports.includes(testServer(t).gamePort) && ports.includes(testServer(t).rconPort), `test server ${t}`);
  assert.equal(ports.length, 2 * MAX_SERVERS + 2 * MAX_TEST_SERVERS + 1);
  // pool1: servers 1 to 9 as always, 10 to 16 on the second range.
  for (const port of [25565, 25573, 25575, 25583, 25610, 25616, 25710, 25716]) assert.ok(ports.includes(port), String(port));
  assert.ok(!ports.includes(25574) && !ports.includes(25584), "no port between the first range's game and RCON ports, none after it");
  assert.ok(ports.includes(8768));
  assert.deepEqual(rules.filter((r) => r.listenHost !== LOOPBACK), [{ listenHost: "172.20.0.2", listenPort: 8770, targetHost: LOOPBACK, targetPort: 8770 }]);
});

test("the box's rules follow BOX_UPSTREAM_HOST and refuse a port in both directions", () => {
  const rules = boxRules({ BOX_UPSTREAM_HOST: "mc.example" }, []);
  assert.ok(rules.every((r) => r.targetHost === "mc.example"));
  assert.equal(rules.length, 2 * MAX_SERVERS + 2 * MAX_TEST_SERVERS);
  assert.throws(() => boxRules({ BOX_IN_PORTS: String(BASE_GAME_PORT) }, ["172.20.0.2"]), /both out of the box and into it/);
  assert.throws(() => boxRules({ BOX_OUT_PORTS: "8770", BOX_IN_PORTS: "8770" }, ["172.20.0.2"]), /both out of the box and into it/);
});

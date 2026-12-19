// ct5: the relay sends every client's command over one connection, one at a time, and each client
// reads its own reply (rconRelay.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { RconClient } from "./rcon";
import { relayPort, startRconRelay } from "./rconRelay";

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** A server with one reply buffer, as vanilla's: a command that overlaps another reads the other's reply. */
function oneBuffer(): { connects: number; inFlight: number; most: number; seen: string[]; connectTo: () => Promise<{ send(c: string): Promise<string>; close(): void }> } {
  const state = {
    connects: 0,
    inFlight: 0,
    most: 0,
    seen: [] as string[],
    connectTo: async () => {
      state.connects += 1;
      return {
        send: async (command: string): Promise<string> => {
          state.inFlight += 1;
          state.most = Math.max(state.most, state.inFlight);
          state.seen.push(command);
          await sleep(3);
          state.inFlight -= 1;
          return `done ${command}`;
        },
        close: () => undefined
      };
    }
  };
  return state;
}

test("three clients, twenty commands each at once: one connection, never two commands in flight, every reply its own", async () => {
  const server = oneBuffer();
  const relay = await startRconRelay({ listenPort: 0, host: "127.0.0.1", port: 1, password: "pw", connectTo: server.connectTo });
  try {
    const clients = await Promise.all([1, 2, 3].map(() => RconClient.connect({ host: "127.0.0.1", port: relay.port, password: "pw" })));
    const replies = await Promise.all(clients.flatMap((c, i) => Array.from({ length: 20 }, (_, n) => c.send(`say ${i}-${n}`).then((out) => ({ want: `done say ${i}-${n}`, out })))));
    // The relay's own sender shares the line.
    const own = await relay.send("time query daytime");
    for (const c of clients) c.close();
    assert.equal(replies.length, 60);
    for (const r of replies) assert.equal(r.out, r.want);
    assert.equal(own, "done time query daytime");
    assert.equal(server.connects, 1);
    assert.equal(server.most, 1);
    assert.equal(relay.sent(), 61);
  } finally {
    await relay.close();
  }
});

test("a wrong password is refused as the server refuses it", async () => {
  const server = oneBuffer();
  const relay = await startRconRelay({ listenPort: 0, host: "127.0.0.1", port: 1, password: "pw", connectTo: server.connectTo });
  try {
    await assert.rejects(RconClient.connect({ host: "127.0.0.1", port: relay.port, password: "other" }), /authentication failed/);
    assert.equal(server.connects, 0);
  } finally {
    await relay.close();
  }
});

test("a connection the server closed is opened once more for the command", async () => {
  let connects = 0;
  const relay = await startRconRelay({
    listenPort: 0,
    host: "127.0.0.1",
    port: 1,
    password: "pw",
    connectTo: async () => {
      const mine = ++connects;
      return { send: async (c: string) => (mine === 1 ? Promise.reject(new Error("RCON: connection closed")) : `ok ${c}`), close: () => undefined };
    }
  });
  try {
    assert.equal(await relay.send("list"), "ok list");
    assert.equal(connects, 2);
  } finally {
    await relay.close();
  }
});

test("BUILD_RCON_PORT: unset is none, a port is the port, anything else is said", () => {
  assert.equal(relayPort({}), null);
  assert.equal(relayPort({ BUILD_RCON_PORT: " 25981 " }), 25981);
  assert.throws(() => relayPort({ BUILD_RCON_PORT: "relay" }), /BUILD_RCON_PORT is a port/);
});

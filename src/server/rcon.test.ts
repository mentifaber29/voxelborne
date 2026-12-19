import assert from "node:assert/strict";
import net from "node:net";
import { test } from "node:test";
import { RconClient, decodePackets, encodePacket } from "./rcon";

test("encode/decode round trip, including a packet split across chunks", () => {
  const a = encodePacket(7, 2, "time set day");
  const b = encodePacket(8, 2, "say héllo");
  const joined = Buffer.concat([a, b]);

  const whole = decodePackets(joined);
  assert.deepEqual(whole.packets, [
    { id: 7, type: 2, body: "time set day" },
    { id: 8, type: 2, body: "say héllo" }
  ]);
  assert.equal(whole.rest.length, 0);

  const cut = a.length + 5;
  const first = decodePackets(joined.subarray(0, cut));
  assert.equal(first.packets.length, 1);
  assert.equal(first.rest.length, 5);
  const second = decodePackets(Buffer.concat([first.rest, joined.subarray(cut)]));
  assert.deepEqual(second.packets, [{ id: 8, type: 2, body: "say héllo" }]);
});

test("packet layout matches the RCON wire format", () => {
  const buf = encodePacket(1, 3, "pw");
  assert.equal(buf.readInt32LE(0), 12); // 4 id + 4 type + 2 body + 2 NUL
  assert.equal(buf.length, 16);
  assert.equal(buf[14], 0);
  assert.equal(buf[15], 0);
});

/** Fake server: accepts one password, echoes commands back as "ran: <command>". */
function startFakeServer(password: string): Promise<{ port: number; close: () => void }> {
  return new Promise((resolve) => {
    const server = net.createServer((socket) => {
      let buffer: Buffer = Buffer.alloc(0);
      socket.on("data", (chunk) => {
        const decoded = decodePackets(Buffer.concat([buffer, chunk]));
        buffer = decoded.rest;
        for (const packet of decoded.packets) {
          if (packet.type === 3) {
            socket.write(encodePacket(packet.body === password ? packet.id : -1, 2, ""));
          } else {
            socket.write(encodePacket(packet.id, 0, `ran: ${packet.body}`));
          }
        }
      });
    });
    server.listen(0, "127.0.0.1", () => {
      const address = server.address() as net.AddressInfo;
      resolve({ port: address.port, close: () => server.close() });
    });
  });
}

test("client authenticates and returns command output in order", async () => {
  const server = await startFakeServer("secret");
  try {
    const client = await RconClient.connect({ host: "127.0.0.1", port: server.port, password: "secret" });
    const replies = await Promise.all([client.send("list"), client.send("time set day")]);
    assert.deepEqual(replies, ["ran: list", "ran: time set day"]);
    client.close();
  } finally {
    server.close();
  }
});

test("wrong password is rejected", async () => {
  const server = await startFakeServer("secret");
  try {
    await assert.rejects(
      RconClient.connect({ host: "127.0.0.1", port: server.port, password: "nope" }),
      /authentication failed/
    );
  } finally {
    server.close();
  }
});

test("connection refused gives a readable error", async () => {
  const server = await startFakeServer("secret");
  const port = server.port;
  server.close();
  await assert.rejects(RconClient.connect({ host: "127.0.0.1", port, password: "x", timeoutMs: 1000 }), /cannot connect/);
});

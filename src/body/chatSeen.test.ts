// lan1 (chatSeen.ts, docs/phases/lan1.md): the signed chat lines a client says it has seen, against the server's rule.
// ServerWindow below is that rule as the 1.21.11 game's server keeps it for each player (as the 1.21.11 game behaves;
// a LAN world runs on the client's built-in server): a window of 20, the offset, the bits, the checksum. The bot's protocol library
// (its own src/client/chat.js, the copy the bot loads) is run against it with the module off and on, and every packet the
// client writes is read back through the library's serializer, as the server reads it off the wire.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import path from "node:path";
import { test } from "node:test";
import { ACK_AFTER, SEEN_WINDOW, SeenMessages, chatSeenKnobs, installChatSeen, seenChecksum, type SeenClient } from "./chatSeen";

const VERSION = "1.21.11";
// The copy of the protocol library that mineflayer's bot loads.
const protocolDir = path.dirname(require.resolve("minecraft-protocol/package.json", { paths: [require.resolve("mineflayer")] }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const mc = require(protocolDir) as {
  createSerializer(o: { state: string; isServer: boolean; version: string }): { createPacketBuffer(p: { name: string; params: unknown }): Buffer };
  createDeserializer(o: { state: string; isServer: boolean; version: string }): { parsePacketBuffer(b: Buffer): { data: { name: string; params: Record<string, unknown> } } };
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const chatPlugin = require(path.join(protocolDir, "src/client/chat.js")) as (client: unknown, options: unknown) => void;

const toServer = mc.createSerializer({ state: "play", isServer: false, version: VERSION });
const atServer = mc.createDeserializer({ state: "play", isServer: true, version: VERSION });

/** A packet of the client as the server reads it off the wire. */
function wire(name: string, params: Record<string, unknown>): { bytes: Buffer; read: Record<string, unknown> } {
  const bytes = toServer.createPacketBuffer({ name, params });
  const packet = atServer.parsePacketBuffer(bytes).data;
  assert.equal(packet.name, name);
  return { bytes, read: packet.params };
}

/** Java's Arrays.hashCode(byte[]), in Java's own arithmetic: 32 bits, the bytes signed. Not the module's code. */
function javaHash(bytes: Uint8Array): bigint {
  let hash = 1n;
  for (const byte of bytes) hash = BigInt.asIntN(32, 31n * hash + BigInt(byte > 127 ? byte - 256 : byte));
  return hash;
}

/** The checksum the server computes over the signatures a client acknowledged: the sum's low byte, 1 for 0. */
function javaChecksum(signatures: readonly Uint8Array[]): number {
  let sum = 1n;
  for (const signature of signatures) sum = BigInt.asIntN(32, 31n * sum + javaHash(signature));
  const low = Number(BigInt.asUintN(8, sum));
  return low === 0 ? 1 : low;
}

interface Update {
  offset: number;
  acknowledged: Buffer;
  checksum: number;
}

/**
 * The server's list for one player. A refusal here ends the connection in the game ("Chat message validation failure");
 * the first one is the line of the owner's log, "Last seen update acknowledged unknown or previously ignored message at
 * index N".
 */
class ServerWindow {
  /** Twenty empty places first, then every signed line sent to the player, each pending until the player says it saw it. */
  private readonly tracked: Array<{ signature: Buffer; pending: boolean } | null> = new Array<null>(SEEN_WINDOW).fill(null);
  private last: Buffer | null = null;
  /** What the last update acknowledged, the oldest first. */
  seen: Buffer[] = [];

  /** A signed line goes to the player. The signature that went last is not counted again. */
  addPending(signature: Buffer): void {
    if (this.last !== null && this.last.equals(signature)) return;
    this.tracked.push({ signature, pending: true });
    this.last = signature;
  }

  /** The window moves on by what the player says came since. */
  applyOffset(offset: number): void {
    const most = this.tracked.length - SEEN_WINDOW;
    if (offset < 0 || offset > most) throw new Error(`window advanced by ${offset}, at most ${most}`);
    this.tracked.splice(0, offset);
  }

  applyUpdate(update: Update): void {
    this.applyOffset(update.offset);
    assert.equal(update.acknowledged.length, 3);
    const bits = update.acknowledged[0]! | (update.acknowledged[1]! << 8) | (update.acknowledged[2]! << 16);
    if (bits >>> SEEN_WINDOW !== 0) throw new Error(`more than ${SEEN_WINDOW} lines in an update`);
    const seen: Buffer[] = [];
    for (let i = 0; i < SEEN_WINDOW; i++) {
      const entry = this.tracked[i] ?? null;
      if ((bits >>> i) & 1) {
        if (!entry) throw new Error(`acknowledged a line the window does not hold, at index ${i}`);
        this.tracked[i] = { signature: entry.signature, pending: false };
        seen.push(entry.signature);
      } else {
        if (entry && !entry.pending) throw new Error(`left out a line acknowledged before, at index ${i}`);
        this.tracked[i] = null;
      }
    }
    // A checksum of 0 is not checked.
    if (update.checksum !== 0 && update.checksum !== javaChecksum(seen)) throw new Error("checksum mismatch");
    this.seen = seen;
  }
}

/** The signature of line n: 256 bytes that no other line has. */
function sig(n: number): Buffer {
  return Buffer.concat([0, 1, 2, 3, 4, 5, 6, 7].map((part) => createHash("sha256").update(`line ${n} part ${part}`).digest()));
}

type TestClient = EventEmitter & SeenClient & { version: string; serverFeatures: Record<string, unknown>; _signedChat: (message: string, options?: { timestamp?: bigint; salt?: bigint }) => void };

interface Joined {
  client: TestClient;
  server: ServerWindow;
  /** Every packet the client wrote, as the server read it. */
  sent: Array<{ name: string; bytes: Buffer; read: Record<string, unknown> }>;
  /** A player with an account says a line: the server sends it signed and counts it for this player. */
  hear: (signature: Buffer) => void;
  /** A player without an account says a line: no signature, on nobody's list. */
  hearUnsigned: () => void;
  /** Why the server ended the connection, or null while it stands. */
  refused: () => string | null;
}

/** A client as far as the library's chat code goes, joined to a server that keeps the game's rule; chatSeen installed when `install`. */
function join(install = true): Joined {
  const server = new ServerWindow();
  const sent: Joined["sent"] = [];
  let refusal: string | null = null;
  const client = Object.assign(new EventEmitter(), {
    version: VERSION,
    serverFeatures: {},
    write: (name: string, params: Record<string, unknown>): void => {
      const { bytes, read } = wire(name, params);
      sent.push({ name, bytes, read });
      // The server has ended the connection: nothing after its refusal counts.
      if (refusal !== null) return;
      try {
        if (name === "chat_message") server.applyUpdate({ offset: read.offset as number, acknowledged: read.acknowledged as Buffer, checksum: read.checksum as number });
        else if (name === "message_acknowledgement") server.applyOffset(read.count as number);
        // A command without signatures carries no list: the server's is not touched.
        else assert.equal(name, "chat_command");
      } catch (error) {
        if (error instanceof assert.AssertionError) throw error;
        refusal = (error as Error).message;
      }
    }
  }) as unknown as TestClient;
  // The order of a real bot: the hook from the join on (connectBot), the library's chat code at the login.
  if (install) installChatSeen(client);
  chatPlugin(client, {});
  let index = 0;
  const line = (signature: Buffer | undefined): void => {
    client.emit("player_chat", { globalIndex: index, senderUuid: "0f7c1c1e-6a3a-4b41-9a1e-000000000001", index: index++, signature, plainMessage: "a line", timestamp: BigInt(Date.now()), salt: 0n, previousMessages: [], unsignedChatContent: undefined, filterType: 0, type: { registryIndex: 1 } });
  };
  return {
    client,
    server,
    sent,
    hear: (signature) => {
      server.addPending(signature);
      line(signature);
    },
    hearUnsigned: () => line(undefined),
    refused: () => refusal
  };
}

/** Runs `fn` with the knob set and puts the knob back. */
function withKnob<T>(enabled: boolean, fn: () => T): T {
  const was = chatSeenKnobs.enabled;
  chatSeenKnobs.enabled = enabled;
  try {
    return fn();
  } finally {
    chatSeenKnobs.enabled = was;
  }
}

const names = (joined: Joined): string[] => joined.sent.map((p) => p.name);
const lastOf = (joined: Joined, name: string): Record<string, unknown> => joined.sent.filter((p) => p.name === name).at(-1)!.read;

test("the checksum is the game's: Java's hash over each signature and over those, the low byte, 1 for 0", () => {
  assert.equal(seenChecksum([]), 1);
  assert.equal(javaChecksum([]), 1);
  // One signature of one byte b: 31 * 1 + (31 + b). With b = -62 (194 on the wire) the sum is 0, which is sent as 1.
  assert.equal(javaChecksum([Uint8Array.of(194)]), 1);
  assert.equal(seenChecksum([Uint8Array.of(194)]), 1);
  assert.equal(seenChecksum([Uint8Array.of(1)]), 63);
  assert.equal(seenChecksum([Uint8Array.of(255)]), 61);
  for (let n = 0; n < 60; n++) {
    const list = Array.from({ length: n % 21 }, (_, i) => sig(n * 100 + i));
    assert.equal(seenChecksum(list), javaChecksum(list), `a list of ${list.length}`);
  }
  // The order counts: the same lines in another order are another list.
  assert.notEqual(seenChecksum([sig(1), sig(2), sig(3)]), seenChecksum([sig(3), sig(1), sig(2)]));
});

test("the owner's log: three signed lines, a whisper, a public line. The library's count is refused at index 17; the list kept here is taken", () => {
  const talk = (joined: Joined): void => {
    joined.hear(sig(1));
    joined.hear(sig(2));
    joined.hear(sig(3));
    joined.client._signedChat("/tell Ada on my way");
    joined.client._signedChat("on my way");
  };
  // The line before lan1, with the knob off and with nothing installed: the whisper zeroes the library's count, the public
  // line names an offset of 0 and three lines the server's window has not moved to.
  for (const joined of [withKnob(false, () => { const j = join(); talk(j); return j; }), (() => { const j = join(false); talk(j); return j; })()]) {
    assert.deepEqual(names(joined), ["chat_command", "chat_message"]);
    assert.equal(lastOf(joined, "chat_message").offset, 0);
    assert.equal(joined.refused(), "acknowledged a line the window does not hold, at index 17");
  }
  // If the two above fail because nothing is refused any more, the library keeps its count right and chatSeen.ts may go.

  const fixed = withKnob(true, () => { const j = join(); talk(j); return j; });
  assert.equal(fixed.refused(), null);
  assert.deepEqual(names(fixed), ["chat_command", "chat_message"]);
  // The whisper is the packet it was: the command alone.
  assert.deepEqual(lastOf(fixed, "chat_command"), { command: "tell Ada on my way" });
  const said = lastOf(fixed, "chat_message");
  assert.equal(said.message, "on my way");
  assert.equal(said.offset, 3);
  // Bits 17, 18 and 19: the three newest places of the window.
  assert.deepEqual([...(said.acknowledged as Buffer)], [0x00, 0x00, 0x0e]);
  assert.equal(said.checksum, javaChecksum([sig(1), sig(2), sig(3)]));
  assert.deepEqual(fixed.server.seen, [sig(1), sig(2), sig(3)]);
});

test("a talk with a whisper after every line, sixty lines long, is never refused", () => {
  const joined = withKnob(true, () => {
    const j = join();
    for (let n = 1; n <= 60; n++) {
      j.hear(sig(n));
      j.client._signedChat(`/tell Ada answer ${n}`);
      if (n % 3 === 0) j.client._signedChat(`answer ${n}`);
    }
    return j;
  });
  assert.equal(joined.refused(), null);
  assert.deepEqual(joined.server.seen, Array.from({ length: 20 }, (_, i) => sig(41 + i)));
});

test("past twenty signed lines the library's checksum is another list's (the ring's order); the one written here is the window's", () => {
  const talk = (joined: Joined): void => {
    for (let n = 1; n <= 5; n++) joined.hear(sig(n));
    joined.client._signedChat("five lines read");
    assert.equal(joined.refused(), null, "five lines: the ring has not wrapped, both lists are the same");
    for (let n = 6; n <= 25; n++) joined.hear(sig(n));
    joined.client._signedChat("twenty-five lines read");
  };
  const before = withKnob(false, () => { const j = join(); talk(j); return j; });
  assert.equal(lastOf(before, "chat_message").offset, 20);
  assert.equal(before.refused(), "checksum mismatch");
  // If this fails because nothing is refused, the library's checksum follows the window now.

  const fixed = withKnob(true, () => { const j = join(); talk(j); return j; });
  assert.equal(fixed.refused(), null);
  const said = lastOf(fixed, "chat_message");
  assert.equal(said.offset, 20);
  assert.deepEqual([...(said.acknowledged as Buffer)], [0xff, 0xff, 0x0f]);
  assert.deepEqual(fixed.server.seen, Array.from({ length: 20 }, (_, i) => sig(6 + i)));
});

test("more than 64 lines with no word of the bot's: the count goes alone once, the library's own is held back", () => {
  const joined = withKnob(true, () => {
    const j = join();
    for (let n = 1; n <= ACK_AFTER; n++) j.hear(sig(n));
    assert.deepEqual(names(j), [], "64 lines: nothing said yet");
    j.hear(sig(ACK_AFTER + 1));
    assert.deepEqual(names(j), ["message_acknowledgement"]);
    assert.deepEqual(lastOf(j, "message_acknowledgement"), { count: ACK_AFTER + 1 });
    // A whisper, three more lines, a public line: the three are owed, not the 65 again.
    j.client._signedChat("/tell Ada still here");
    for (let n = 1; n <= 3; n++) j.hear(sig(100 + n));
    j.client._signedChat("still here");
    return j;
  });
  assert.equal(joined.refused(), null);
  assert.deepEqual(names(joined), ["message_acknowledgement", "chat_command", "chat_message"]);
  assert.equal(lastOf(joined, "chat_message").offset, 3);
  assert.deepEqual(joined.server.seen.slice(-3), [sig(101), sig(102), sig(103)]);
  assert.equal(joined.server.seen.length, 20);
});

test("on a server where nobody has an account (the project's own) a line goes out byte for byte as before", () => {
  const talk = (joined: Joined): Buffer => {
    for (let n = 0; n < 30; n++) joined.hearUnsigned();
    joined.client._signedChat("/tell Ada hello");
    joined.client._signedChat("hello", { timestamp: 1765000000000n, salt: 7n });
    assert.equal(joined.refused(), null);
    return joined.sent.at(-1)!.bytes;
  };
  const before = withKnob(false, () => talk(join()));
  const plain = talk(join(false));
  const fixed = withKnob(true, () => talk(join()));
  assert.deepEqual(before, plain);
  assert.deepEqual(fixed, plain);
  const read = wire("chat_message", { message: "x", timestamp: 1n, salt: 1n, signature: undefined, ...new SeenMessages().update() }).read;
  assert.deepEqual({ offset: read.offset, acknowledged: [...(read.acknowledged as Buffer)], checksum: read.checksum }, { offset: 0, acknowledged: [0, 0, 0], checksum: 1 });
});

test("the signature that came last is counted once, as the server counts it", () => {
  const seen = new SeenMessages();
  assert.equal(seen.add(sig(1)), true);
  assert.equal(seen.add(sig(1)), false);
  assert.equal(seen.owed, 1);
  assert.equal(seen.add(sig(2)), true);
  // Not the last one any more: counted again.
  assert.equal(seen.add(sig(1)), true);
  assert.equal(seen.owed, 3);

  const joined = withKnob(true, () => {
    const j = join();
    j.hear(sig(1));
    j.hear(sig(1));
    j.client._signedChat("read once");
    return j;
  });
  assert.equal(joined.refused(), null);
  assert.equal(lastOf(joined, "chat_message").offset, 1);
});

test("a client that signs what it says is left to the library whole", () => {
  const out: Array<{ name: string; params: Record<string, unknown> }> = [];
  const client = Object.assign(new EventEmitter(), { profileKeys: { private: "a key" }, _session: { index: 0 }, write: (name: string, params: Record<string, unknown>) => void out.push({ name, params }) }) as unknown as EventEmitter & SeenClient;
  withKnob(true, () => {
    installChatSeen(client);
    client.emit("player_chat", { signature: sig(1) });
    const line = { message: "signed", offset: 1, acknowledged: Buffer.from([0, 0, 8]), checksum: 99 };
    client.write("chat_message", line);
    client.write("message_acknowledgement", { count: 70 });
    assert.deepEqual(out, [{ name: "chat_message", params: line }, { name: "message_acknowledgement", params: { count: 70 } }]);
    assert.equal(out[0]!.params, line);
  });
});

test("installed once a client: a second call gives the first one's list and wraps nothing again", () => {
  const out: string[] = [];
  const client = Object.assign(new EventEmitter(), { write: (name: string) => void out.push(name) }) as unknown as EventEmitter & SeenClient;
  const first = installChatSeen(client);
  const wrapped = client.write;
  assert.equal(installChatSeen(client), first);
  assert.equal(client.write, wrapped);
  assert.equal(client.listenerCount("player_chat"), 1);
  withKnob(true, () => client.write("chat_message", { message: "once" }));
  assert.deepEqual(out, ["chat_message"]);
});

test("any talk at all: lines, repeats, whispers, public lines and long silences in a drawn order are never refused", () => {
  // A small generator with a fixed start, so that a failure names the same talk again.
  let state = 0x2545f491;
  const draw = (): number => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
  withKnob(true, () => {
    const server = new ServerWindow();
    let refusal: string | null = null;
    const heard: Buffer[] = [];
    const client = Object.assign(new EventEmitter(), {
      write: (name: string, params: Record<string, unknown>): void => {
        const { read } = wire(name, params);
        try {
          if (name === "chat_message") server.applyUpdate({ offset: read.offset as number, acknowledged: read.acknowledged as Buffer, checksum: read.checksum as number });
          else if (name === "message_acknowledgement") server.applyOffset(read.count as number);
        } catch (error) {
          refusal ??= (error as Error).message;
        }
      }
    }) as unknown as EventEmitter & SeenClient;
    installChatSeen(client);
    let next = 1;
    const hear = (): void => {
      // One line in ten is the last one's signature again.
      const signature = heard.length > 0 && draw() < 0.1 ? heard.at(-1)! : sig(next++);
      if (heard.length === 0 || !heard.at(-1)!.equals(signature)) heard.push(signature);
      server.addPending(signature);
      client.emit("player_chat", { signature });
    };
    let said = 0;
    for (let step = 0; step < 4000 && refusal === null; step++) {
      const roll = draw();
      if (roll < 0.6) hear();
      else if (roll < 0.63) for (let i = 0; i < 70; i++) hear();
      else if (roll < 0.8) client.write("chat_command", { command: "tell Ada a whisper" });
      else {
        // What the library wrote into the three fields does not matter: they are written anew.
        client.write("chat_message", { message: "a line", timestamp: 1n, salt: 1n, signature: undefined, offset: 4095, acknowledged: Buffer.from([0xff, 0xff, 0xff]), checksum: 0 });
        said += 1;
        assert.equal(refusal, null, `step ${step}`);
        // The server now holds as seen what the player heard last: at most twenty lines, the oldest first.
        assert.deepEqual(server.seen, heard.slice(-SEEN_WINDOW), `step ${step}`);
      }
    }
    assert.equal(refusal, null);
    assert.ok(said > 500 && next > 2000, `${said} lines said, ${next} heard`);
  });
});

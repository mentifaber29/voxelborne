import net from "node:net";

const TYPE_RESPONSE = 0;
const TYPE_COMMAND = 2;
const TYPE_AUTH_RESPONSE = 2;
const TYPE_AUTH = 3;

export interface RconPacket {
  id: number;
  type: number;
  body: string;
}

export function encodePacket(id: number, type: number, body: string): Buffer {
  const bodyBytes = Buffer.from(body, "utf8");
  // size counts everything after the size field: id(4) + type(4) + body + 2 terminating NULs
  const size = 10 + bodyBytes.length;
  const buf = Buffer.alloc(4 + size);
  buf.writeInt32LE(size, 0);
  buf.writeInt32LE(id, 4);
  buf.writeInt32LE(type, 8);
  bodyBytes.copy(buf, 12);
  return buf;
}

/** Splits complete packets off the front of `buffer`; `rest` is the incomplete tail. */
export function decodePackets(buffer: Buffer): { packets: RconPacket[]; rest: Buffer } {
  const packets: RconPacket[] = [];
  let offset = 0;
  while (buffer.length - offset >= 4) {
    const size = buffer.readInt32LE(offset);
    if (size < 10) {
      throw new Error(`RCON: invalid packet size ${size}`);
    }
    if (buffer.length - offset < 4 + size) break;
    packets.push({
      id: buffer.readInt32LE(offset + 4),
      type: buffer.readInt32LE(offset + 8),
      body: buffer.toString("utf8", offset + 12, offset + 4 + size - 2)
    });
    offset += 4 + size;
  }
  return { packets, rest: buffer.subarray(offset) };
}

export interface RconOptions {
  host: string;
  port: number;
  password: string;
  timeoutMs?: number;
}

interface Pending {
  id: number;
  resolve: (packet: RconPacket) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

/**
 * Minimal RCON client for the test server. Commands are sent one at a time.
 * Responses longer than one packet (~4 KB) are not reassembled; the harness only
 * sends commands with short answers.
 */
export class RconClient {
  private buffer: Buffer = Buffer.alloc(0);
  private pending: Pending | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private nextId = 1;
  private closed = false;

  private constructor(private readonly socket: net.Socket, private readonly timeoutMs: number) {
    socket.on("data", (chunk) => this.onData(chunk));
    socket.on("error", (error) => this.failPending(error));
    socket.on("close", () => {
      this.closed = true;
      this.failPending(new Error("RCON: connection closed"));
    });
  }

  static async connect(options: RconOptions): Promise<RconClient> {
    const timeoutMs = options.timeoutMs ?? 5000;
    const socket = await new Promise<net.Socket>((resolve, reject) => {
      const s = net.createConnection({ host: options.host, port: options.port });
      const timer = setTimeout(() => {
        s.destroy();
        reject(new Error(`RCON: connect to ${options.host}:${options.port} timed out`));
      }, timeoutMs);
      s.once("connect", () => {
        clearTimeout(timer);
        s.removeAllListeners("error");
        resolve(s);
      });
      s.once("error", (error) => {
        clearTimeout(timer);
        reject(new Error(`RCON: cannot connect to ${options.host}:${options.port}: ${error.message}`));
      });
    });

    const client = new RconClient(socket, timeoutMs);
    try {
      // A failed login is answered with id -1 instead of the request id.
      const reply = await client.request(TYPE_AUTH, options.password, (p) => p.type === TYPE_AUTH_RESPONSE);
      if (reply.id === -1) {
        throw new Error("RCON: authentication failed (wrong password)");
      }
    } catch (error) {
      client.close();
      throw error;
    }
    return client;
  }

  /** Runs a server command (without leading slash) and returns its output. */
  send(command: string): Promise<string> {
    const run = this.queue.then(() => this.request(TYPE_COMMAND, command, (p) => p.type === TYPE_RESPONSE));
    this.queue = run.catch(() => undefined);
    return run.then((packet) => packet.body);
  }

  close(): void {
    this.closed = true;
    this.socket.destroy();
  }

  /** Lets the process end while the connection is open (a build's state setter keeps one between uses). */
  unref(): void {
    this.socket.unref();
  }

  private request(type: number, body: string, accept: (packet: RconPacket) => boolean): Promise<RconPacket> {
    if (this.closed) {
      return Promise.reject(new Error("RCON: connection closed"));
    }
    const id = this.nextId++;
    return new Promise<RconPacket>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending = null;
        reject(new Error(`RCON: no reply within ${this.timeoutMs} ms`));
      }, this.timeoutMs);
      this.pending = {
        id,
        timer,
        reject,
        resolve: (packet) => {
          if (!accept(packet)) return; // e.g. the empty RESPONSE some servers send before the auth reply
          clearTimeout(timer);
          this.pending = null;
          resolve(packet);
        }
      };
      this.socket.write(encodePacket(id, type, body));
    });
  }

  private onData(chunk: Buffer): void {
    let decoded: { packets: RconPacket[]; rest: Buffer };
    try {
      decoded = decodePackets(Buffer.concat([this.buffer, chunk]));
    } catch (error) {
      this.failPending(error instanceof Error ? error : new Error(String(error)));
      this.close();
      return;
    }
    this.buffer = decoded.rest;
    for (const packet of decoded.packets) {
      const pending = this.pending;
      if (pending && (packet.id === pending.id || packet.id === -1)) {
        pending.resolve(packet);
      }
    }
  }

  private failPending(error: Error): void {
    const pending = this.pending;
    if (!pending) return;
    this.pending = null;
    clearTimeout(pending.timer);
    pending.reject(error);
  }
}

// mp1: the channel between a team's main process and one of its worker processes.
//
// A team was one Node process (the hive of src/brain/spawn/hive.ts), and its bots shared that one
// thread. Since mp1 sub-agents may run in worker processes (src/brain/spawn/workers.ts), each with
// its body and its brain, while the hive stays whole in the main process. The two sides talk in
// JSON messages over the pipe that child_process.fork opens: no port, nothing to bind, the same in
// a container. This file is that channel without the pipe: requests with their answers, and notes
// that need none, over any `Port`; a test joins two of them in memory.
import type { ChildProcess } from "node:child_process";

/** One end of a pipe that carries JSON messages in order. */
export interface Port {
  send(message: unknown): void;
  onMessage(listener: (message: unknown) => void): void;
  /** Called once when the other end is gone. */
  onClose(listener: (why: string) => void): void;
  close(): void;
}

type Envelope =
  | { k: "req"; id: number; type: string; data: unknown }
  | { k: "res"; id: number; ok: true; value: unknown }
  | { k: "res"; id: number; ok: false; error: string }
  | { k: "note"; type: string; data: unknown };

/** The other end closed while a request waited for its answer. */
export class ChannelClosed extends Error {
  constructor(why: string) {
    super(`the other process is gone (${why})`);
    this.name = "ChannelClosed";
  }
}

/**
 * Requests and notes over a port. A request's handler may take as long as it needs (a wait for
 * agents, an agent's whole run); its answer or its error comes back to the asker. A note is told
 * and forgotten. Once the port closes every open request fails with ChannelClosed.
 */
export class Channel {
  private next = 1;
  private closed: string | null = null;
  private readonly open = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>();
  private readonly handlers = new Map<string, (data: never) => unknown>();
  private readonly listeners = new Map<string, (data: never) => void>();
  private readonly closeListeners: Array<(why: string) => void> = [];

  constructor(private readonly port: Port) {
    port.onMessage((message) => this.take(message as Envelope));
    port.onClose((why) => this.ended(why));
  }

  get isClosed(): boolean {
    return this.closed !== null;
  }

  /** Asks the other side; rejects with its error, or with ChannelClosed when it is gone. */
  request<T>(type: string, data: unknown): Promise<T> {
    if (this.closed !== null) return Promise.reject(new ChannelClosed(this.closed));
    const id = this.next++;
    return new Promise<T>((resolve, reject) => {
      this.open.set(id, { resolve: resolve as (value: unknown) => void, reject });
      this.post({ k: "req", id, type, data });
    });
  }

  /** Tells the other side; nothing comes back, and nothing is thrown when it is gone. */
  note(type: string, data: unknown): void {
    if (this.closed === null) this.post({ k: "note", type, data });
  }

  /** Answers the other side's requests of a type. */
  handle<D, R>(type: string, handler: (data: D) => R | Promise<R>): void {
    this.handlers.set(type, handler as (data: never) => unknown);
  }

  /** Hears the other side's notes of a type. */
  on<D>(type: string, listener: (data: D) => void): void {
    this.listeners.set(type, listener as (data: never) => void);
  }

  onClose(listener: (why: string) => void): void {
    if (this.closed !== null) listener(this.closed);
    else this.closeListeners.push(listener);
  }

  close(): void {
    this.port.close();
    this.ended("closed here");
  }

  private post(envelope: Envelope): void {
    try {
      this.port.send(envelope);
    } catch (error) {
      this.ended(error instanceof Error ? error.message : String(error));
    }
  }

  private ended(why: string): void {
    if (this.closed !== null) return;
    this.closed = why;
    for (const waiting of this.open.values()) waiting.reject(new ChannelClosed(why));
    this.open.clear();
    for (const listener of this.closeListeners.splice(0)) {
      try {
        listener(why);
      } catch {
        // one listener's fault is not the next one's
      }
    }
  }

  private take(e: Envelope): void {
    if (typeof e !== "object" || e === null) return;
    if (e.k === "res") {
      const waiting = this.open.get(e.id);
      if (!waiting) return;
      this.open.delete(e.id);
      if (e.ok) waiting.resolve(e.value);
      else waiting.reject(new Error(e.error));
      return;
    }
    if (e.k === "note") {
      try {
        this.listeners.get(e.type)?.(e.data as never);
      } catch {
        // a note cannot be answered: its listener's fault stays here
      }
      return;
    }
    if (e.k !== "req") return;
    const handler = this.handlers.get(e.type);
    const { id } = e;
    if (!handler) {
      this.post({ k: "res", id, ok: false, error: `no handler for "${e.type}"` });
      return;
    }
    void Promise.resolve()
      .then(() => handler(e.data as never))
      .then(
        (value) => {
          if (this.closed === null) this.post({ k: "res", id, ok: true, value: value ?? null });
        },
        (error: unknown) => {
          if (this.closed === null) this.post({ k: "res", id, ok: false, error: error instanceof Error ? error.message : String(error) });
        }
      );
  }
}

/**
 * Two ports joined in memory, for tests: what one sends the other hears, as JSON and in order, a
 * moment later (a real pipe never delivers within the sender's own call).
 */
export function memoryPorts(): [Port, Port] {
  const make = (): { port: Port; deliver(message: unknown): void; closed(why: string): void; peer: { deliver(message: unknown): void; closed(why: string): void } | null } => {
    const messages: Array<(message: unknown) => void> = [];
    const closes: Array<(why: string) => void> = [];
    let open = true;
    const end = {
      peer: null as { deliver(message: unknown): void; closed(why: string): void } | null,
      deliver: (message: unknown): void => {
        if (open) for (const l of messages) l(message);
      },
      closed: (why: string): void => {
        if (!open) return;
        open = false;
        for (const l of closes) l(why);
      },
      port: {
        send: (message: unknown): void => {
          if (!open) throw new Error("the port is closed");
          const text = JSON.stringify(message);
          const peer = end.peer;
          queueMicrotask(() => peer?.deliver(JSON.parse(text)));
        },
        onMessage: (listener: (message: unknown) => void): void => void messages.push(listener),
        onClose: (listener: (why: string) => void): void => void closes.push(listener),
        close: (): void => {
          if (!open) return;
          open = false;
          const peer = end.peer;
          queueMicrotask(() => peer?.closed("the other end closed"));
        }
      } satisfies Port
    };
    return end;
  };
  const a = make();
  const b = make();
  a.peer = b;
  b.peer = a;
  return [a.port, b.port];
}

/** The main process's end of a forked worker's pipe. */
export function childPort(child: ChildProcess): Port {
  return {
    send: (message) => {
      if (!child.connected) throw new Error("the worker's pipe is closed");
      child.send(message as never);
    },
    onMessage: (listener) => void child.on("message", listener),
    onClose: (listener) => {
      let told = false;
      const once = (why: string): void => {
        if (told) return;
        told = true;
        listener(why);
      };
      child.once("exit", (code, signal) => once(signal ? `its process was killed (${signal})` : `its process ended (code ${code ?? "?"})`));
      child.once("disconnect", () => once("its pipe closed"));
      child.once("error", (error) => once(error.message));
    },
    close: () => {
      if (child.connected) child.disconnect();
    }
  };
}

/** A worker's own end: the pipe to the process that forked it. */
export function parentPort(): Port {
  return {
    send: (message) => {
      if (!process.send || !process.connected) throw new Error("no pipe to the main process");
      process.send(message as never);
    },
    onMessage: (listener) => void process.on("message", listener),
    onClose: (listener) => void process.once("disconnect", () => listener("the main process's pipe closed")),
    close: () => {
      if (process.connected) process.disconnect();
    }
  };
}

// ag2 (the owner's word of 2026-12-11, after ag1's game): agents that play on one server, each in a process of its own,
// are teammates, whoever started them and in which order. ag1 had Launch start an agent beside one that plays
// (`--beside`, ct3's seat); in its game Leo heard Emma's status line as an owner's line: with no owner named every
// player is one, and an agent of another process that nobody named is a player. The lock names its holder only, and
// the holder knows nothing of those that sit beside it. So every agent process of a server writes down here, beside
// the server's lock, which agents it has in the game, and reads the others' entries: one file per process
// (`server-<host>-<port>.agents/<pid>-<token>.json`), written anew every few seconds and taken out when it ends.
// An entry counts while it is fresh and, on this machine, while its process runs (as a lock's holder: lock.ts).
//
// 28c3 (docs/phases/28c3.md): the heartbeat writes and reads off the event loop. In the box the lock directory is a share
// of Docker Desktop, and a share that stalls held the bot with the synchronous writing every 5 s (28c, 28c2). The beat now
// makes its file calls on the looks' thread (src/core/offLoop.ts), in its turn among the process's looks: one beat at a
// time, a beat skipped while the last one is under way, the reading as last made kept meanwhile. What stays at once, and
// why: the first writing and reading at the join (before the agents start: their teammates are read right after it, and
// no bot is in the game yet to hold), the writing when a status line is noted (ag2: the seat must say it before the line
// is said, so the others know it when they hear it), the reading when a line is heard (`saidAt`: a line is heard a moment
// after its speaker's process wrote it down) and the leaving (at the process's end, also from its exit hook).
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { sameMachine } from "../core/machine";
import { lookFiles, offLoopKnobs } from "../core/offLoop";
import { holderState, lockDir, lockPath, systemProbe, MAX_LOCK_FILE_BYTES, type LockTarget, type ProcessProbe } from "./lock";

/** One agent process on a server, as its file says. */
export interface SeatEntry {
  pid: number;
  hostname: string;
  machine?: string;
  /** When the process started (ms since the epoch), to tell a reused pid from it. */
  processStartedAt: number;
  /** When the process last wrote its entry. */
  seenAt: string;
  /** Its job as the lock says it, e.g. "npm run agent (Leo)". */
  job: string;
  /** Its own agents, each with a queue of its own (`--bot`): teammates of the other processes' agents. */
  agents: string[];
  /** Its sub-agents in the game now (the hive's): agents to the others, never players. */
  helpers: string[];
  /**
   * The status lines its agents said within the last minute (chat1's, src/brain/talk/chatLine.ts), by speaker and
   * words: the others hear them as status lines, said to nobody, as the agents of one process do.
   */
  said: Array<{ from: string; words: string; at: number }>;
  token: string;
}

/** How often a process writes its entry anew and reads the others'. */
export const SEAT_EVERY_MS = 5_000;
/** An entry not written for this long is no agent's any more (a process whose loop stands, or another machine's). */
export const SEAT_STALE_MS = 30_000;
/** How long a status line of another process is known as one (chatLine.ts KNOWN_MS). */
const SAID_MS = 60_000;
/** An entry this old is taken out by whoever reads it. */
const SEAT_GONE_MS = 10 * 60_000;
/** A player's name: the only names read from another process's file (the directory is the box's to write too). */
const NAME = /^[A-Za-z0-9_]{1,16}$/;
const MAX_NAMES = 32;
const MAX_SAID = 60;
const MAX_WORDS = 300;

export function seatsDir(target: Pick<LockTarget, "host" | "port">, dir = lockDir()): string {
  return lockPath(target, dir).replace(/\.lock$/, ".agents");
}

const names = (value: unknown): string[] | null =>
  Array.isArray(value) ? value.filter((n): n is string => typeof n === "string" && NAME.test(n)).slice(0, MAX_NAMES) : null;

/** Status lines read from a file: only compared with lines heard, never shown to a model. */
const saidLines = (value: unknown): SeatEntry["said"] =>
  Array.isArray(value)
    ? value
        .filter((l): l is { from: string; words: string; at: number } => typeof l === "object" && l !== null && typeof l.from === "string" && NAME.test(l.from) && typeof l.words === "string" && typeof l.at === "number")
        .slice(0, MAX_SAID)
        .map((l) => ({ from: l.from, words: l.words.slice(0, MAX_WORDS), at: l.at }))
    : [];

/** An entry's text checked; null for anything that is not one. */
function seatOf(text: string): SeatEntry | null {
  const raw = JSON.parse(text) as Record<string, unknown>;
  const agents = names(raw.agents);
  const helpers = names(raw.helpers ?? []);
  if (typeof raw.pid !== "number" || typeof raw.token !== "string" || typeof raw.hostname !== "string" || typeof raw.seenAt !== "string" || !agents || !helpers) return null;
  return {
    pid: raw.pid,
    hostname: raw.hostname,
    ...(typeof raw.machine === "string" ? { machine: raw.machine } : {}),
    processStartedAt: typeof raw.processStartedAt === "number" ? raw.processStartedAt : Number.NaN,
    seenAt: raw.seenAt,
    job: typeof raw.job === "string" ? raw.job.slice(0, 200) : "",
    agents,
    helpers,
    said: saidLines(raw.said),
    token: raw.token
  };
}

/** An entry's file read and checked; null for anything that is not one. */
export function readSeat(file: string): SeatEntry | null {
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > MAX_LOCK_FILE_BYTES) return null;
    return seatOf(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

/** 28c3: the same, off the event loop (the heartbeat's reading). */
async function readSeatOffLoop(file: string): Promise<SeatEntry | null> {
  try {
    const stat = await lookFiles.stat(file);
    if (!stat.isFile || stat.size > MAX_LOCK_FILE_BYTES) return null;
    return seatOf(await lookFiles.readFile(file));
  } catch {
    return null;
  }
}

/** Whether an entry stands for a process on the server now: fresh, and on this machine a process that runs. */
export function seatState(entry: SeatEntry, probe: ProcessProbe, now: number): "here" | "stale" | "gone" {
  const age = now - Date.parse(entry.seenAt);
  if (!(age <= SEAT_GONE_MS)) return "gone";
  if (sameMachine(entry, probe) && holderState(entry, probe).state === "dead") return "gone";
  return age <= SEAT_STALE_MS ? "here" : "stale";
}

export interface SeatOptions {
  dir?: string;
  probe?: ProcessProbe;
  everyMs?: number;
  now?: () => number;
  /** For tests: the process's pid and start, default this process. */
  pid?: number;
  processStartedAt?: number;
}

/** 28c3: how often a beat that finds its entry written at once meanwhile writes it again, at most (each time the newest). */
const BEAT_WRITES = 3;

/** This process's seat on a server and what it last read of the others'. */
export class AgentSeats {
  private others: SeatEntry[] = [];
  private timer: NodeJS.Timeout | null = null;
  private left = false;
  private helpersNow: () => readonly string[] = () => [];
  private saidNow: () => SeatEntry["said"] = () => [];
  private readonly onExit = (): void => this.leave();
  /** 28c3: the beat under way, off the event loop (null: none). */
  private beating: Promise<void> | null = null;
  /** 28c3: goes up with each writing and each reading at once: a beat begun before one does not undo it. */
  private writes = 0;
  private reads = 0;
  /** 28c3: beats skipped because the one before was still under way (a share that stalls). */
  skipped = 0;

  private constructor(
    readonly dir: string,
    private readonly file: string,
    private readonly own: Omit<SeatEntry, "seenAt" | "helpers" | "said">,
    private readonly probe: ProcessProbe,
    private readonly now: () => number
  ) {}

  /** Writes this process's entry with its own agents, reads the others' and keeps doing both every few seconds until leave(). */
  static join(target: Pick<LockTarget, "host" | "port">, job: string, agents: readonly string[], options: SeatOptions = {}): AgentSeats {
    const dir = seatsDir(target, options.dir ?? lockDir());
    const probe = options.probe ?? systemProbe;
    const token = randomUUID();
    const pid = options.pid ?? process.pid;
    const own = {
      pid,
      hostname: probe.hostname,
      ...(probe.machine !== undefined ? { machine: probe.machine } : {}),
      processStartedAt: options.processStartedAt ?? Date.now() - process.uptime() * 1000,
      job,
      agents: [...agents],
      token
    };
    const seats = new AgentSeats(dir, path.join(dir, `${pid}-${token}.json`), own, probe, options.now ?? Date.now);
    // 28c3: the first writing and reading at once: the agents' teammates are read right after the join.
    seats.refresh();
    seats.timer = setInterval(() => seats.beat(), options.everyMs ?? SEAT_EVERY_MS);
    seats.timer.unref?.();
    process.once("exit", seats.onExit);
    return seats;
  }

  /** Writes this process's entry anew and reads the others'. Never throws: a directory that cannot be used leaves the last reading. */
  refresh(): void {
    if (this.left) return;
    this.write();
    this.read();
  }

  /**
   * 28c3: the heartbeat (every SEAT_EVERY_MS): the writing and the reading off the event loop, its file calls on the
   * looks' thread (src/core/offLoop.ts). A beat while the last one is under way is skipped, not queued. Off
   * (offLoopKnobs): `refresh()`, at once, as before.
   */
  beat(): void {
    if (this.left) return;
    if (!offLoopKnobs.on) {
      this.refresh();
      return;
    }
    if (this.beating) {
      this.skipped += 1;
      return;
    }
    const beat = (async (): Promise<void> => {
      await this.writeOffLoop();
      await this.readOffLoop();
    })()
      .catch(() => undefined)
      .finally(() => {
        if (this.beating === beat) this.beating = null;
      });
    this.beating = beat;
  }

  /** 28c3: resolves once no beat is under way (at once when none is). */
  settled(): Promise<void> {
    return this.beating ?? Promise.resolve();
  }

  /**
   * 28c3: leave() once the beat under way has ended, waiting `waitMs` at most (the agent's orderly end): so that a beat's
   * writing cannot land after the entry was taken out.
   */
  async leaveAfterBeat(waitMs = 2000): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const under = this.beating;
    if (under) {
      let timer: NodeJS.Timeout | null = null;
      await Promise.race([under, new Promise<void>((resolve) => (timer = setTimeout(resolve, waitMs)))]);
      if (timer) clearTimeout(timer);
    }
    this.leave();
  }

  private entryText(): string {
    const entry: SeatEntry = { ...this.own, seenAt: new Date(this.now()).toISOString(), helpers: [...this.helpersNow()], said: this.saidNow().slice(-MAX_SAID) };
    return `${JSON.stringify(entry, null, 2)}\n`;
  }

  private write(): void {
    this.writes += 1;
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      const temp = `${this.file}.tmp`;
      fs.writeFileSync(temp, this.entryText());
      fs.renameSync(temp, this.file);
    } catch {
      // the next writing tries again
    }
  }

  /**
   * 28c3: the beat's writing. Its own temporary file, so that a writing at once beside it (a status line noted, ag2) never
   * writes into the same one. A writing at once while this one was under way may have landed first and been replaced by
   * this older entry: then it is written again, the newest. Left meanwhile: what it wrote is taken out again.
   */
  private async writeOffLoop(): Promise<void> {
    const temp = `${this.file}.beat.tmp`;
    try {
      await lookFiles.mkdir(this.dir);
      for (let round = 0; round < BEAT_WRITES && !this.left; round++) {
        const began = this.writes;
        await lookFiles.writeFile(temp, this.entryText());
        if (this.left) break;
        await lookFiles.rename(temp, this.file);
        if (this.writes === began) break;
      }
      if (this.left) {
        await lookFiles.rm(temp);
        await lookFiles.rm(this.file);
      }
    } catch {
      // the next beat tries again
    }
  }

  /** 28c3: the beat's reading; a reading at once while it was under way (a line heard: saidAt) is newer and stays. */
  private async readOffLoop(): Promise<void> {
    if (this.left) return;
    const began = this.reads;
    try {
      const now = this.now();
      const others: SeatEntry[] = [];
      for (const name of await lookFiles.readdir(this.dir)) {
        if (this.left) return;
        if (!name.endsWith(".json")) continue;
        const file = path.join(this.dir, name);
        if (file === this.file) continue;
        const entry = await readSeatOffLoop(file);
        if (!entry || entry.token === this.own.token) continue;
        const state = seatState(entry, this.probe, now);
        if (state === "here") others.push(entry);
        else if (state === "gone") await lookFiles.rm(file);
      }
      if (this.reads === began && !this.left) this.others = others;
    } catch {
      // the last reading stands
    }
  }

  private read(): void {
    if (this.left) return;
    this.reads += 1;
    try {
      const now = this.now();
      const others: SeatEntry[] = [];
      for (const name of fs.readdirSync(this.dir)) {
        if (!name.endsWith(".json")) continue;
        const file = path.join(this.dir, name);
        if (file === this.file) continue;
        const entry = readSeat(file);
        if (!entry || entry.token === this.own.token) continue;
        const state = seatState(entry, this.probe, now);
        if (state === "here") others.push(entry);
        else if (state === "gone") fs.rmSync(file, { force: true });
      }
      this.others = others;
    } catch {
      // the last reading stands
    }
  }

  /** Where this process's sub-agents in the game are read from at each writing (the hive's, made after the seat). */
  helpersFrom(helpers: () => readonly string[]): void {
    this.helpersNow = helpers;
  }

  /** Where this process's status lines of the last minute are read from at each writing (chatLine.ts recentChatLines). */
  saidFrom(said: () => SeatEntry["said"]): void {
    this.saidNow = said;
  }

  /**
   * When another agent process on the server said this status line within the last minute (by speaker and words; the
   * newest time), or null. The entries are read anew for it: a line is heard a moment after its speaker's process wrote
   * it down.
   */
  saidAt(from: string, words: string, now = this.now()): number | null {
    this.read();
    const who = from.toLowerCase();
    let at: number | null = null;
    for (const e of this.others) for (const l of e.said) if (l.from.toLowerCase() === who && l.words === words && Math.abs(now - l.at) <= SAID_MS && (at === null || l.at > at)) at = l.at;
    return at;
  }

  /** The other agent processes on the server, as last read. */
  get beside(): readonly SeatEntry[] {
    return this.others;
  }

  /** The other processes' own agents: this process's agents' teammates (ag2). */
  mates(): string[] {
    return unique(this.others.flatMap((e) => e.agents));
  }

  /** The other processes' sub-agents in the game: agents, never players. */
  helpers(): string[] {
    return unique(this.others.flatMap((e) => e.helpers));
  }

  /** Takes this process's entry out. Safe to call twice. */
  leave(): void {
    if (this.left) return;
    this.left = true;
    if (this.timer) clearInterval(this.timer);
    process.removeListener("exit", this.onExit);
    fs.rmSync(this.file, { force: true });
    fs.rmSync(`${this.file}.tmp`, { force: true });
    // 28c3: a beat's own temporary file (a beat under way takes out what it writes after this).
    fs.rmSync(`${this.file}.beat.tmp`, { force: true });
    try {
      fs.rmdirSync(this.dir);
    } catch {
      // others sit there still, or it is gone
    }
  }
}

function unique(list: readonly string[]): string[] {
  const seen = new Set<string>();
  return list.filter((n) => {
    const key = n.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

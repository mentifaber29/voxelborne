// Round ctl1b: the supervisor's secret is the browser's. A person at the PC pairs a browser with a
// one-time code (printed by the supervisor at its start when no browser is paired, or by
// `npm run supervisor:pair`); the browser gets a key of 32 random bytes once, keeps it, and sends it
// with every request. The supervisor keeps only each key's SHA-256, its label and when it was made
// (`paired.json` in SUPERVISOR_DIR), so a paired browser survives a restart. No container and no
// control service holds anything that acts.
//
// A code: 8 characters of Crockford's base 32 (no I, L, O, U), shown as two groups of four: 40 bits.
// Typed, "O" reads as 0 and "I" or "L" as 1. One code at a time; valid 10 minutes; used once; dead
// after 5 wrong tries. A wrong try says nothing more than a code that is not there or has expired,
// and costs the same work (a dummy hash when no code is alive).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const CODE_LENGTH = 8;
export const CODE_TTL_MS = 10 * 60 * 1000;
export const CODE_TRIES = 5;
/** What the pairing route takes at most of a code (it is 9 with its dash; spaces are allowed). */
export const MAX_CODE_INPUT = 32;
export const PAIRED_FILE_NAME = "paired.json";
const KEY_PATTERN = /^[0-9a-f]{64}$/;

const sha256 = (text: string): Buffer => crypto.createHash("sha256").update(text).digest();

/** A code as typed: upper case, without spaces and dashes, O as 0, I and L as 1; null when it cannot be one. */
export function normalCode(raw: string): string | null {
  const text = raw.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  if (text.length !== CODE_LENGTH) return null;
  for (const ch of text) if (!CODE_ALPHABET.includes(ch)) return null;
  return text;
}

/** "ABCD-EFGH". */
export const showCode = (code: string): string => `${code.slice(0, 4)}-${code.slice(4)}`;

export interface PairedEntry {
  label: string;
  /** SHA-256 of the key, hex. */
  hash: string;
  /** ISO time it was paired. */
  at: string;
}

/** The file of the paired browsers as read: there (with its entries), not there, or there and not readable now. */
export type PairedFile = { state: "ok"; entries: PairedEntry[]; next: number } | { state: "missing"; old?: true } | { state: "unreadable"; reason: string };

/**
 * The file's version. 2 since ctl1c: a browser paired before (version 1, ctl1b) was paired on a
 * control service's address, which a container can serve; its key counts for nothing, and the
 * browser pairs again at the supervisor's own address (third review).
 */
export const PAIRED_VERSION = 2;

/** The paired browsers' file cannot be read: nothing is paired or forgotten until it can. */
export class PairedFileError extends Error {}

interface ActiveCode {
  hash: Buffer;
  expires: number;
  tries: number;
}

export interface PairingOptions {
  /** SUPERVISOR_DIR. */
  dir: string;
  now?: () => number;
}

/**
 * ok: paired; unavailable: the file of the paired browsers cannot be read (the code is not looked at);
 * otherwise refused, `ended` when this try was the fifth wrong one.
 */
export type PairOutcome = { ok: true; key: string; label: string } | { ok: false; unavailable?: true; ended?: true };

export class Pairing {
  readonly file: string;
  private code: ActiveCode | null = null;
  /** Counts the codes made: a log says a code's failures once. */
  private generation = 0;
  private entries: PairedEntry[] = [];
  /** The file's time and size as last read, to read it again when it changed (a forget on the file). */
  private seen = "";
  /** Compared against when no code is alive, so a try costs the same either way. */
  private readonly dummy = crypto.randomBytes(32);
  /** The file was of a version before PAIRED_VERSION at the start: its browsers count for nothing. */
  readonly oldFile: boolean;

  constructor(private readonly o: PairingOptions) {
    this.file = path.join(o.dir, PAIRED_FILE_NAME);
    const first = readPaired(this.file);
    this.oldFile = first.state === "missing" && first.old === true;
    this.reload();
  }

  private now(): number {
    return this.o.now?.() ?? Date.now();
  }

  /** The code's number since the start (a new code, a new number). */
  get codeGeneration(): number {
    return this.generation;
  }

  /** Reads the file again when its time or size changed; a file that cannot be read now keeps what was known. */
  private reload(): void {
    let mark: string;
    try {
      const stat = fs.statSync(this.file);
      mark = `${stat.mtimeMs}:${stat.size}`;
    } catch {
      mark = "missing";
    }
    if (mark === this.seen) return;
    const read = readPaired(this.file);
    if (read.state === "unreadable") return;
    this.entries = read.state === "ok" ? read.entries : [];
    this.seen = mark;
  }

  /** A new code; the one before is dead from now on. */
  newCode(): { code: string; expires: string } {
    let code = "";
    for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    const expires = this.now() + CODE_TTL_MS;
    this.code = { hash: sha256(code), expires, tries: 0 };
    this.generation += 1;
    return { code: showCode(code), expires: new Date(expires).toISOString() };
  }

  /**
   * Pairs a browser: the code compared in constant time (as hashes of the same length, a dummy one
   * when no code is alive). A wrong code counts a try; the fifth kills it. Not there, expired, used,
   * dead or wrong: the same answer. While the file of the paired browsers cannot be read, nothing is
   * paired (and the code is not looked at): writing it anew would drop the browsers in it.
   */
  pair(given: string): PairOutcome {
    const file = readPaired(this.file);
    if (file.state === "unreadable") return { ok: false, unavailable: true };
    const normal = normalCode(given) ?? "";
    const active = this.code && this.now() <= this.code.expires ? this.code : null;
    if (this.code && !active) this.code = null;
    const match = crypto.timingSafeEqual(sha256(normal), active ? active.hash : this.dummy);
    if (!active) return { ok: false };
    if (!match) {
      active.tries += 1;
      if (active.tries >= CODE_TRIES) {
        this.code = null;
        return { ok: false, ended: true };
      }
      return { ok: false };
    }
    this.code = null;
    const key = crypto.randomBytes(32).toString("hex");
    const entries = file.state === "ok" ? file.entries : [];
    // Labels are never given twice: the file counts them, also past a forget.
    const highest = entries.reduce((most, e) => Math.max(most, Number(/^browser-(\d+)$/.exec(e.label)?.[1] ?? 0)), 0);
    const next = Math.max(file.state === "ok" ? file.next : 1, highest + 1);
    const label = `browser-${next}`;
    this.write([...entries, { label, hash: sha256(key).toString("hex"), at: new Date(this.now()).toISOString() }], next + 1);
    return { ok: true, key, label };
  }

  private write(entries: PairedEntry[], next: number): void {
    writePaired(this.file, entries, next);
    this.entries = entries;
    this.seen = "";
    this.reload();
  }

  /** The paired browser a key belongs to, or null. Every entry is compared, in constant time each. */
  check(key: string | null | undefined): PairedEntry | null {
    this.reload();
    if (typeof key !== "string" || !KEY_PATTERN.test(key)) return null;
    const given = sha256(key);
    let found: PairedEntry | null = null;
    for (const entry of this.entries) {
      const theirs = Buffer.from(entry.hash, "hex");
      if (theirs.length === given.length && crypto.timingSafeEqual(theirs, given) && !found) found = entry;
    }
    return found;
  }

  list(): Array<{ label: string; at: string }> {
    this.reload();
    return this.entries.map((e) => ({ label: e.label, at: e.at }));
  }

  /** Forgets one browser by its label, or all; refused at once from then on. Returns how many. Throws PairedFileError on a file it cannot read. */
  forget(which: string): number {
    const file = readPaired(this.file);
    if (file.state === "unreadable") throw new PairedFileError(`${this.file} cannot be read now (${file.reason}); nothing was forgotten`);
    const before = file.state === "ok" ? file.entries : [];
    const kept = which === "all" ? [] : before.filter((e) => e.label !== which);
    this.write(kept, file.state === "ok" ? file.next : 1);
    return before.length - kept.length;
  }

  /** Forgets the browser that holds this key (its own "unpair"). */
  forgetKey(key: string): boolean {
    const entry = this.check(key);
    return entry ? this.forget(entry.label) > 0 : false;
  }
}

/**
 * What the supervisor says about pairing at its start: a code only when no browser is paired yet,
 * and only to a terminal (output that goes to a file or a pipe may be read by others, and a code
 * nobody asked for is one more to spend).
 */
export function startupPairing(o: { paired: number; terminal: boolean; newCode: () => { code: string }; link: (code: string) => string }): string[] {
  if (o.paired > 0) return [`${o.paired} browser(s) paired. A pairing code for another browser: npm run supervisor:pair`];
  if (!o.terminal) return ["No browser is paired. This output is not a terminal, so no code is printed here: npm run supervisor:pair gives one."];
  const { code } = o.newCode();
  const own = o.link(code).replace(/#.*$/, "");
  return [
    `Pair a browser (the code works once, for 10 minutes): ${o.link(code)}`,
    `or type the code ${code} on the Control page of ${own} - only there, the supervisor's own address, never on another dashboard's. A new one: npm run supervisor:pair`
  ];
}

function isEntry(e: unknown): e is PairedEntry {
  return typeof e === "object" && e !== null && typeof (e as PairedEntry).label === "string" && /^[0-9a-f]{64}$/.test(String((e as PairedEntry).hash)) && typeof (e as PairedEntry).at === "string";
}

/** The file of the paired browsers: there, not there, or not readable (a broken or half-written file). */
export function readPaired(file: string): PairedFile {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return code === "ENOENT" ? { state: "missing" } : { state: "unreadable", reason: code ?? "an error" };
  }
  try {
    const parsed = JSON.parse(text) as { version?: unknown; paired?: unknown; next?: unknown };
    // A file of before ctl1c: nothing paired (its browsers pair again, at the supervisor's own address).
    if (typeof parsed?.version === "number" && parsed.version < PAIRED_VERSION) return { state: "missing", old: true };
    if (parsed?.version !== PAIRED_VERSION || !Array.isArray(parsed.paired)) return { state: "unreadable", reason: "no list of paired browsers in it" };
    const next = typeof parsed.next === "number" && Number.isInteger(parsed.next) && parsed.next > 0 ? parsed.next : 1;
    return { state: "ok", entries: parsed.paired.filter(isEntry), next };
  } catch {
    return { state: "unreadable", reason: "not valid JSON" };
  }
}

/** Written whole, readable by this user only (on Windows the home directory's own rights hold). */
export function writePaired(file: string, entries: readonly PairedEntry[], next: number): void {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify({ version: PAIRED_VERSION, next, paired: entries }, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(temp, file);
}

// Presets (stage 5 of docs/plans/dashboard-control.md): named compositions of a run (an agent or a
// team, an eval, an arena run) and, if wanted, the server's settings it expects (stage 3's four). They
// are entries of one file in the supervisor's directory (`presets.json`), which no container can reach
// (config.ts dirRefused): never files of their own, so a preset's name is never a path.
//
// - A name is 1 to 40 letters, digits, spaces, "-" and "_", starting and ending with a letter, a digit,
//   "-" or "_": no dot, no slash, no backslash, no colon. Names are unique without regard to case.
//   Routes name a preset by an id the supervisor made (8 hex digits), never by its name.
// - What is kept is what was checked: the run's description as checkRun gave it back (every value of
//   its closed set, bounds or pattern), the settings as checkSettings gave them back, the name, the id,
//   the time and the paired browser's label. Nothing of .env, no key, no text a request sent unchecked.
// - At most MAX_PRESETS entries in a file of at most MAX_FILE_BYTES, read whole only if it is a file of
//   that size (read from one open handle), written whole (a temporary file, then renamed).
// - A stored preset is input like any other: its run is checked again whenever it is read and when it
//   is started; one that no longer passes is shown as such and starts nothing. An entry that cannot be
//   read as a preset at all is named and left out, and kept in the file as it was: a write never drops
//   it, and only a delete by its id (when it has one) takes it away. A file that cannot be read is never
//   written: nothing is overwritten because a read failed.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { RunRequestError } from "./runDescription";
import { SettingsError, checkSettings } from "./settings";
import { Refusal } from "./supervisor";
import type { PresetAccepted, PresetView, RunDescription, ServerSettings } from "./types";

export const PRESETS_FILE_NAME = "presets.json";
export const MAX_PRESETS = 50;
export const MAX_FILE_BYTES = 256 * 1024;
const VERSION = 1;
/** A preset's name: no file name and no path (no dot, no slash, no backslash, no colon), no space at either end. */
export const PRESET_NAME = /^[A-Za-z0-9_-](?:[A-Za-z0-9 _-]{0,38}[A-Za-z0-9_-])?$/;
export const PRESET_ID = /^[0-9a-f]{8}$/;
const BROWSER = /^browser-\d{1,6}$/;
const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/;

/** A preset as the file keeps it, its fields checked. */
export interface StoredPreset {
  id: string;
  name: string;
  run: Record<string, unknown>;
  server: ServerSettings | null;
  savedAt: string;
  by: string | null;
}

type Entry = { raw: unknown; preset: StoredPreset; problem: null } | { raw: unknown; preset: null; problem: string; id: string | null; name: string | null };

export type PresetsFile = { state: "ok"; entries: Entry[] } | { state: "missing" } | { state: "unreadable"; reason: string };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * A preset's revision: a hash of its entry as the file keeps it (its name, its run, its settings, its
 * time). A start carries the revision its question was asked on (ctl3's review, point 1).
 */
export function revisionOf(p: StoredPreset): string {
  return crypto.createHash("sha256").update(JSON.stringify([p.id, p.name, p.run, p.server, p.savedAt, p.by])).digest("hex").slice(0, 16);
}

/** A name as a request sends it: checked, and given back trimmed. */
export function presetName(raw: unknown): string {
  if (typeof raw !== "string") throw new Refusal(422, "a preset's name is a text");
  const name = raw.trim();
  if (!PRESET_NAME.test(name)) throw new Refusal(422, 'a preset\'s name is 1 to 40 letters, digits, spaces, "-" and "_", with no space at either end');
  return name;
}

/** One entry of the file, its fields checked; the run is checked against the checkout later (it may change). */
function entryOf(raw: unknown, ids: Set<string>, names: Set<string>): Entry {
  const id = isRecord(raw) && typeof raw.id === "string" && PRESET_ID.test(raw.id) ? raw.id : null;
  const name = isRecord(raw) && typeof raw.name === "string" && PRESET_NAME.test(raw.name) ? raw.name : null;
  // Its id stays deletable when no entry before it has the same.
  const ownId = id && !ids.has(id) ? id : null;
  const broken = (problem: string): Entry => ({ raw, preset: null, problem, id: ownId, name });
  if (!isRecord(raw)) return broken("it is not an object");
  if (!id) return broken("its id is not 8 hex digits");
  if (ids.has(id)) return broken("its id is another entry's");
  ids.add(id);
  if (!name) return broken("its name is not one a preset may have");
  if (names.has(name.toLowerCase())) return broken("its name is another entry's");
  if (!isRecord(raw.run)) return broken("it holds no run");
  if (typeof raw.savedAt !== "string" || !TIME.test(raw.savedAt)) return broken("its time is not one the supervisor writes");
  if (raw.by !== null && !(typeof raw.by === "string" && BROWSER.test(raw.by))) return broken("who saved it is not a paired browser's label");
  let server: ServerSettings | null = null;
  if (raw.server !== null && raw.server !== undefined) {
    try {
      server = checkSettings(raw.server);
    } catch (error) {
      return broken(`its server's settings do not check (${error instanceof SettingsError ? error.message : "an error"})`);
    }
  }
  const extra = Object.keys(raw).filter((k) => !["id", "name", "run", "server", "savedAt", "by"].includes(k));
  if (extra.length > 0) return broken(`it holds ${extra.length} key${extra.length === 1 ? "" : "s"} a preset does not have`);
  names.add(name.toLowerCase());
  return { raw, preset: { id, name, run: raw.run, server, savedAt: raw.savedAt, by: raw.by as string | null }, problem: null };
}

/** The file, read whole from one handle only if it is a file of at most MAX_FILE_BYTES. */
export function readPresetsFile(file: string): PresetsFile {
  let fd: number;
  try {
    fd = fs.openSync(file, "r");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return code === "ENOENT" ? { state: "missing" } : { state: "unreadable", reason: code ?? "an error" };
  }
  let text: string;
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile()) return { state: "unreadable", reason: "it is not a file" };
    if (stat.size > MAX_FILE_BYTES) return { state: "unreadable", reason: `it is larger than ${MAX_FILE_BYTES / 1024} KiB` };
    const buffer = Buffer.alloc(MAX_FILE_BYTES + 1);
    let read = 0;
    for (;;) {
      const n = fs.readSync(fd, buffer, read, buffer.length - read, read);
      if (n === 0) break;
      read += n;
      if (read > MAX_FILE_BYTES) return { state: "unreadable", reason: `it is larger than ${MAX_FILE_BYTES / 1024} KiB` };
    }
    text = buffer.subarray(0, read).toString("utf8");
  } catch (error) {
    return { state: "unreadable", reason: (error as NodeJS.ErrnoException).code ?? "an error" };
  } finally {
    fs.closeSync(fd);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { state: "unreadable", reason: "it is not valid JSON" };
  }
  if (!isRecord(parsed) || parsed.version !== VERSION || !Array.isArray(parsed.presets)) return { state: "unreadable", reason: "it holds no list of presets of this version" };
  if (parsed.presets.length > MAX_PRESETS) return { state: "unreadable", reason: `it holds more than ${MAX_PRESETS} entries` };
  const ids = new Set<string>();
  const names = new Set<string>();
  return { state: "ok", entries: parsed.presets.map((raw) => entryOf(raw, ids, names)) };
}

/** Written whole: a temporary file beside it, then renamed; readable by this user only. */
function writePresetsFile(file: string, entries: readonly unknown[]): void {
  const text = `${JSON.stringify({ version: VERSION, presets: entries }, null, 2)}\n`;
  if (Buffer.byteLength(text) > MAX_FILE_BYTES) throw new Refusal(413, `the presets would come to more than ${MAX_FILE_BYTES / 1024} KiB: delete one first`);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(temp, text, { mode: 0o600 });
    fs.renameSync(temp, file);
  } finally {
    // A rename that failed leaves nothing behind (ctl3's review, point 11).
    fs.rmSync(temp, { force: true });
  }
}

export interface PresetsOptions {
  /** SUPERVISOR_DIR. */
  dir: string;
  /** The run's check, as Launch's (runs.ts check: checkRun with the agent's checks, a 422 when it does not pass). */
  check: (raw: unknown) => RunDescription;
  /** What a run is, in a line (its secrets hidden). */
  what: (d: RunDescription) => string;
  now?: () => Date;
  newId?: () => string;
}

/** The body of POST /presets: a name, a run, the server's settings or null, and whether a preset of that name is replaced. */
interface SaveBody {
  name: string;
  run: unknown;
  server: unknown;
  replace: boolean;
}

function saveBody(raw: unknown): SaveBody {
  if (!isRecord(raw)) throw new Refusal(422, "a preset is saved as {name, run, server?, replace?}");
  const extra = Object.keys(raw).filter((k) => !["name", "run", "server", "replace"].includes(k));
  if (extra.length > 0) throw new Refusal(422, `${extra.length} key${extra.length === 1 ? "" : "s"} of the request ${extra.length === 1 ? "is" : "are"} no part of a preset`);
  if (raw.replace !== undefined && typeof raw.replace !== "boolean") throw new Refusal(422, "replace is true or false");
  return { name: presetName(raw.name), run: raw.run, server: raw.server ?? null, replace: raw.replace === true };
}

export class Presets {
  readonly file: string;

  constructor(private readonly o: PresetsOptions) {
    this.file = path.join(o.dir, PRESETS_FILE_NAME);
  }

  private now(): Date {
    return this.o.now?.() ?? new Date();
  }

  /** A stored preset as the page sees it: its run checked again now. */
  private viewOf(p: StoredPreset): PresetView & { checked: RunDescription | null } {
    let checked: RunDescription | null = null;
    let problem: string | null = null;
    try {
      checked = this.o.check(p.run);
    } catch (error) {
      problem = error instanceof Refusal || error instanceof RunRequestError ? `it no longer passes Launch's check: ${error.message}` : "its run cannot be checked";
    }
    return { id: p.id, name: p.name, revision: revisionOf(p), run: checked, server: p.server, savedAt: p.savedAt, by: p.by, what: checked ? this.o.what(checked) : null, problem, broken: false, checked };
  }

  /** Every preset, each checked again; the file's problems named. */
  list(): { presets: PresetView[]; problems: string[]; writable: boolean } {
    const file = readPresetsFile(this.file);
    if (file.state === "missing") return { presets: [], problems: [], writable: true };
    if (file.state === "unreadable") return { presets: [], problems: [`${this.file} cannot be read (${file.reason}): no preset is shown, and nothing is written to it until it is mended or moved away`], writable: false };
    const presets: PresetView[] = [];
    const problems: string[] = [];
    file.entries.forEach((entry, i) => {
      if (entry.preset) {
        const { checked: _checked, ...view } = this.viewOf(entry.preset);
        presets.push(view);
        return;
      }
      problems.push(`entry ${i + 1} of ${this.file}${entry.name ? ` (${entry.name})` : ""}: ${entry.problem}; it is left out and kept in the file as it is`);
      if (entry.id) presets.push({ id: entry.id, name: entry.name, revision: null, run: null, server: null, savedAt: null, by: null, what: null, problem: `the entry cannot be read as a preset: ${entry.problem}`, broken: true });
    });
    return { presets, problems, writable: true };
  }

  /** A preset by its id, checked again now: what a start or a plan reads. */
  get(id: string): { view: PresetView; run: RunDescription | null; server: ServerSettings | null } {
    if (!PRESET_ID.test(id)) throw new Refusal(404, "no such preset");
    const file = readPresetsFile(this.file);
    if (file.state === "unreadable") throw new Refusal(503, `the presets' file cannot be read now (${file.reason})`);
    const entry = file.state === "ok" ? file.entries.find((e) => (e.preset ? e.preset.id === id : e.id === id)) : undefined;
    if (!entry) throw new Refusal(404, "no such preset");
    if (!entry.preset) throw new Refusal(409, `the preset's entry cannot be read as a preset (${entry.problem}): it starts nothing`);
    const { checked, ...view } = this.viewOf(entry.preset);
    return { view, run: checked, server: entry.preset.server };
  }

  /** The file's entries for a write: refused while the file cannot be read. */
  private entriesForWrite(): Entry[] {
    const file = readPresetsFile(this.file);
    if (file.state === "unreadable") throw new Refusal(503, `the presets' file cannot be read (${file.reason}): nothing is written to it until it is mended or moved away`);
    return file.state === "ok" ? file.entries : [];
  }

  /** Saves a preset from the Launch form: the run checked as Launch checks it, the settings as Servers checks them. */
  save(raw: unknown, by: string): PresetAccepted & { name: string; replaced: boolean } {
    if (!BROWSER.test(by)) throw new Refusal(400, "who asks is a paired browser");
    const body = saveBody(raw);
    const run = this.o.check(body.run);
    let server: ServerSettings | null = null;
    if (body.server !== null) {
      try {
        server = checkSettings(body.server);
      } catch (error) {
        throw new Refusal(422, `the server's settings: ${error instanceof SettingsError ? error.message : "they do not check"}`);
      }
    }
    const entries = this.entriesForWrite();
    const same = entries.findIndex((e) => (e.preset ? e.preset.name : e.name)?.toLowerCase() === body.name.toLowerCase());
    if (same >= 0 && !body.replace) throw new Refusal(409, `a preset named ${body.name} exists: save with replace, or choose another name`);
    if (same >= 0 && !entries[same].preset) throw new Refusal(409, `the entry named ${body.name} cannot be read as a preset: delete it first`);
    if (same < 0 && entries.length >= MAX_PRESETS) throw new Refusal(409, `${MAX_PRESETS} presets are kept at most: delete one first`);
    const ids = new Set(entries.map((e) => (e.preset ? e.preset.id : e.id)).filter((x): x is string => !!x));
    let id = same >= 0 ? (entries[same].preset as StoredPreset).id : (this.o.newId?.() ?? crypto.randomBytes(4).toString("hex"));
    while (same < 0 && ids.has(id)) id = crypto.randomBytes(4).toString("hex");
    if (!PRESET_ID.test(id)) throw new Error("a preset's id is 8 hex digits");
    const stored: StoredPreset = { id, name: body.name, run: run as unknown as Record<string, unknown>, server, savedAt: this.now().toISOString(), by };
    const next = entries.map((e) => e.raw);
    if (same >= 0) next[same] = stored;
    else next.push(stored);
    writePresetsFile(this.file, next);
    return { id, name: body.name, replaced: same >= 0, message: `preset ${body.name} ${same >= 0 ? "replaced" : "saved"}` };
  }

  rename(id: string, raw: unknown): PresetAccepted & { from: string; name: string } {
    if (!PRESET_ID.test(id)) throw new Refusal(404, "no such preset");
    if (!isRecord(raw) || Object.keys(raw).some((k) => k !== "name")) throw new Refusal(422, "the body takes only name");
    const name = presetName(raw.name);
    const entries = this.entriesForWrite();
    const at = entries.findIndex((e) => e.preset?.id === id);
    if (at < 0) throw new Refusal(entries.some((e) => !e.preset && e.id === id) ? 409 : 404, entries.some((e) => !e.preset && e.id === id) ? "this entry cannot be read as a preset: it can only be deleted" : "no such preset");
    const taken = entries.some((e, i) => i !== at && (e.preset ? e.preset.name : e.name)?.toLowerCase() === name.toLowerCase());
    if (taken) throw new Refusal(409, `a preset named ${name} exists`);
    const from = (entries[at].preset as StoredPreset).name;
    const next = entries.map((e) => e.raw);
    next[at] = { ...(entries[at].preset as StoredPreset), name };
    writePresetsFile(this.file, next);
    return { id, from, name, message: `preset ${from} is now ${name}` };
  }

  /** Deletes a preset, or a broken entry by its id; the rest of the file stays as it was. */
  delete(id: string): PresetAccepted & { name: string | null } {
    if (!PRESET_ID.test(id)) throw new Refusal(404, "no such preset");
    const entries = this.entriesForWrite();
    const at = entries.findIndex((e) => (e.preset ? e.preset.id === id : e.id === id));
    if (at < 0) throw new Refusal(404, "no such preset");
    const entry = entries[at];
    const name = entry.preset ? entry.preset.name : entry.name;
    writePresetsFile(this.file, entries.filter((_, i) => i !== at).map((e) => e.raw));
    return { id, name, message: `preset ${name ?? id} deleted` };
  }
}

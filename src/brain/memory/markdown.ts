import type { Vec3Like } from "../../core/worldState";

/**
 * 6s: the agent's own memory as Markdown files a person can read and edit, beside the structured
 * data code needs (places.json, containers.json; helpers.json in the memory root, 21h2). One directory per agent in the
 * world's memory (`agents/<bot>/`):
 *
 * - `knowledge.md`: facts and lessons under a heading per topic ("## iron"), one "- " line each, the
 *   time it was written in brackets (UTC). save_note adds a line at the end of its topic's section;
 *   the newest line of a topic counts. A person may add, change or delete lines and headings; text
 *   outside the sections and HTML comments are kept and not read as notes.
 * - `profile.md`: who the agent is (role, personality), written by its owner. Its text (outside
 *   comments, below the title) goes into every context, bounded. The agent does not write it.
 *
 * And one readable view of the world's places for people (`places.md`), made again from the JSON
 * on every change; nothing reads it back. Pure functions on text: the store does the files.
 */

/** A note as the store keeps it: its topic, its text, when it was written (ISO), and whose file it is in. */
export interface NoteEntry {
  topic: string;
  text: string;
  /** ISO time; "" for a line a person wrote without one. */
  time: string;
}

/**
 * Characters of the profile that go into a context. prof1 (the owner's word of 2026-12-14): 2000, not 600; the profile of the
 * cm4 runs (profiles-cm4/Toby.md, 1188 characters) was cut after its first paragraph, its rules for chat lost.
 */
export const MAX_PROFILE_CHARS = 2000;

const HEADING = /^##\s+(.*?)\s*#*\s*$/;
const TITLE = /^#\s/;
const ENTRY = /^[-*]\s+(.*)$/;
const DATED = /^\[(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)Z?\]\s*(.*)$/;

/** "2026-11-12 10:00:05": the time of a note in the file, UTC to the second. */
export function fileTime(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  return d.toISOString().slice(0, 19).replace("T", " ");
}

function isoOf(date: string, clock: string): string {
  const full = clock.length === 5 ? `${clock}:00` : clock;
  const d = new Date(`${date}T${full}Z`);
  return Number.isFinite(d.getTime()) ? d.toISOString() : "";
}

/** A topic as a heading takes it: one line, no surrounding space. */
export function cleanTopic(topic: string): string {
  return topic.replace(/\s+/g, " ").trim();
}

/** The lines of a note: the first after "- [time] ", the rest indented under it. */
export function entryLines(note: { text: string; time: string }): string[] {
  const [first, ...rest] = note.text.replace(/\r\n?/g, "\n").split("\n");
  const stamp = fileTime(note.time);
  return [`- ${stamp ? `[${stamp}] ` : ""}${first}`, ...rest.map((line) => (line.trim() === "" ? "" : `  ${line}`))];
}

/** Each line of the text and whether it lies inside an HTML comment (or is one); comments in a line are cut out of `text`. */
interface Line {
  raw: string;
  /** The line without its comments. */
  text: string;
  /** The whole line is comment (or blank once its comments are out, and it had one). */
  comment: boolean;
}

function linesOf(content: string): Line[] {
  const out: Line[] = [];
  let open = false;
  for (const raw of content.replace(/\r\n?/g, "\n").split("\n")) {
    let text = "";
    let rest = raw;
    let had = open;
    for (;;) {
      if (open) {
        const end = rest.indexOf("-->");
        if (end < 0) {
          rest = "";
          break;
        }
        rest = rest.slice(end + 3);
        open = false;
        continue;
      }
      const start = rest.indexOf("<!--");
      if (start < 0) {
        text += rest;
        break;
      }
      text += rest.slice(0, start);
      rest = rest.slice(start + 4);
      open = true;
      had = true;
    }
    out.push({ raw, text, comment: had && text.trim() === "" });
  }
  return out;
}

/** Where each note of a knowledge file is: its topic, its text, its time, and the lines it takes. */
interface Located extends NoteEntry {
  from: number;
  /** One past its last line. */
  to: number;
  dated: boolean;
}

function locate(content: string): { lines: Line[]; notes: Located[]; headings: Array<{ topic: string; at: number }> } {
  const lines = linesOf(content);
  const notes: Located[] = [];
  const headings: Array<{ topic: string; at: number }> = [];
  let topic: string | null = null;
  let current: Located | null = null;
  let lastTime = "";
  /** Blank lines since the last line of text. */
  let blanks = 0;
  const close = (): void => {
    if (current) {
      current.text = current.text.replace(/\s+$/, "");
      if (current.text) notes.push(current);
    }
    current = null;
  };
  lines.forEach((line, i) => {
    if (line.comment) return;
    const text = line.text;
    const heading = HEADING.exec(text);
    if (heading) {
      close();
      topic = cleanTopic(heading[1]);
      headings.push({ topic, at: i });
      blanks = 0;
      return;
    }
    if (TITLE.test(text)) {
      close();
      topic = null;
      return;
    }
    if (text.trim() === "") {
      blanks += 1;
      return;
    }
    if (topic === null) return;
    const entry = ENTRY.exec(text);
    if (entry) {
      close();
      const dated = DATED.exec(entry[1]);
      const time = dated ? isoOf(dated[1], dated[2]) : "";
      if (time) lastTime = time;
      current = { topic, text: dated ? dated[3] : entry[1], time: time || lastTime, from: i, to: i + 1, dated: !!time };
      blanks = 0;
      return;
    }
    // Indented lines go on the note above (blank lines between them kept); a line of its own after a
    // blank line, or before any "- ", is a note too.
    if (current && (/^\s/.test(text) || blanks === 0)) {
      current.text += `${"\n".repeat(blanks + 1)}${text.replace(/^ {1,2}/, "")}`;
      current.to = i + 1;
      blanks = 0;
      return;
    }
    close();
    current = { topic, text: text.trim(), time: lastTime, from: i, to: i + 1, dated: false };
    blanks = 0;
  });
  close();
  return { lines, notes, headings };
}

/** The notes of a knowledge file in the order of the file. A line without a time takes the one of the line before it. */
export function parseKnowledge(content: string): NoteEntry[] {
  return locate(content).notes.map(({ topic, text, time }) => ({ topic, text, time }));
}

/** The text of a knowledge file with the note added at the end of its topic's section (a new section at the end). */
export function addNote(content: string, note: NoteEntry): string {
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  const { headings } = locate(content);
  const topic = cleanTopic(note.topic);
  const add = entryLines(note);
  const heading = headings.find((h) => h.topic.toLowerCase() === topic.toLowerCase());
  if (heading) {
    const next = headings.find((h) => h.at > heading.at);
    const titleAfter = lines.findIndex((l, i) => i > heading.at && TITLE.test(l));
    let end = Math.min(next?.at ?? lines.length, titleAfter >= 0 ? titleAfter : lines.length);
    while (end > heading.at + 1 && lines[end - 1].trim() === "") end -= 1;
    lines.splice(end, 0, ...add);
    return lines.join("\n").replace(/\n*$/, "\n");
  }
  const body = lines.join("\n").replace(/\n*$/, "");
  return `${body}${body ? "\n\n" : ""}## ${topic}\n${add.join("\n")}\n`;
}

/**
 * Keeps at most `max` notes: the oldest lines with a time go first (code wrote them), then the oldest
 * without; a heading left with nothing under it goes with them.
 */
export function trimKnowledge(content: string, max: number): string {
  const { lines, notes, headings } = locate(content);
  if (notes.length <= max) return content;
  const order = notes
    .map((n, index) => ({ n, index }))
    .sort((a, b) => (a.n.dated === b.n.dated ? 0 : a.n.dated ? -1 : 1) || a.n.time.localeCompare(b.n.time) || a.index - b.index);
  const drop = new Set<number>();
  for (const { n } of order.slice(0, notes.length - max)) for (let i = n.from; i < n.to; i++) drop.add(i);
  // Headings whose section holds nothing but blank lines once the notes are out.
  for (const h of headings) {
    const next = headings.find((o) => o.at > h.at)?.at ?? lines.length;
    let empty = true;
    for (let i = h.at + 1; i < next; i++) {
      if (!drop.has(i) && lines[i].raw.trim() !== "") empty = false;
    }
    if (empty) for (let i = h.at; i < next; i++) drop.add(i);
  }
  const kept = lines.filter((_, i) => !drop.has(i)).map((l) => l.raw);
  return kept.join("\n").replace(/\n{3,}/g, "\n\n").replace(/\n*$/, "\n");
}

/** A new knowledge file. */
export function knowledgeTemplate(agent: string): string {
  return `# Knowledge of ${agent}

<!-- What this agent learned that is worth keeping: facts about this world and lessons, under a
heading per topic ("## iron"), one "- " line each with the time it was written in brackets (UTC).
The agent adds a line with save_note; the newest line of a topic counts. Read and edit it as you
like: keep the "## topic" headings and the "- " lines. Text outside the sections and these comments
are not read. -->
`;
}

/** A new profile file: nothing in it but how to fill it. */
export function profileTemplate(agent: string): string {
  return `# Profile of ${agent}

<!-- Who this agent is: its role and personality, in a few lines of your own, e.g. "You are Ada's
miner. You keep the base tidy and say little." Whatever you write below this comment goes into
every context of the agent, at most ${MAX_PROFILE_CHARS} characters; left empty, the agent gets
profiles/<Name>.md or profiles/_default.md where BRAIN_PERSONALITY is on (the default of npm run
agent), and no profile where it is off. The agent reads this file and does not write it. -->
`;
}

/** The profile's text for a context: what is written outside comments and the title, bounded; "" when there is none. */
export function profileText(content: string): string {
  const text = linesOf(content)
    .filter((l) => !l.comment)
    .map((l) => l.text)
    .filter((t, i, all) => !(TITLE.test(t) && all.slice(0, i).every((s) => s.trim() === "")))
    .join("\n")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text.length > MAX_PROFILE_CHARS ? `${text.slice(0, MAX_PROFILE_CHARS).trimEnd()}... (cut at ${MAX_PROFILE_CHARS} characters)` : text;
}

/** What places.md shows of one place. */
export interface ViewPlace {
  name: string;
  kind: string;
  position: Vec3Like;
  dimension: string;
  note?: string;
  time: string;
  auto?: boolean;
  by?: string;
}

/** What places.md shows of a chest's last look. */
export interface ViewContainer {
  position: Vec3Like;
  dimension: string;
  items: Record<string, number>;
  time: string;
}

/** places.md: the world's places for people, by dimension and kind, made from the JSON (edits are lost). */
export function placesView(world: string, places: readonly ViewPlace[], containers: readonly ViewContainer[]): string {
  const lines = [
    `# Places of ${world}`,
    "",
    "<!-- Made from places.json (and containers.json for what chests held) on every change, for reading:",
    "edits here are lost. Times are UTC. -->"
  ];
  if (places.length === 0) lines.push("", "No places yet.");
  const dimensions = [...new Set(places.map((p) => p.dimension))].sort();
  const seen = (p: ViewPlace): ViewContainer | undefined =>
    containers.find((c) => c.dimension === p.dimension && c.position.x === p.position.x && c.position.y === p.position.y && c.position.z === p.position.z);
  for (const dimension of dimensions) {
    lines.push("", `## ${dimension}`);
    const here = places.filter((p) => p.dimension === dimension);
    for (const kind of [...new Set(here.map((p) => p.kind))].sort()) {
      lines.push("", `### ${kind}`);
      for (const p of here.filter((q) => q.kind === kind).sort((a, b) => a.time.localeCompare(b.time))) {
        const at = `(${p.position.x}, ${p.position.y}, ${p.position.z})`;
        const note = p.note ? `: ${p.note.replace(/\s+/g, " ")}` : "";
        const chest = seen(p);
        const held = chest
          ? `; held ${Object.entries(chest.items).map(([n, c]) => `${n} ${c}`).join(", ") || "nothing"} when looked into ${fileTime(chest.time)}`
          : "";
        const who = `${p.auto ? "recorded" : "saved"} ${fileTime(p.time)}${p.by ? ` by ${p.by}` : ""}`;
        lines.push(`- ${p.name} ${at}${note}${held} (${who})`);
      }
    }
  }
  return `${lines.join("\n")}\n`;
}

import type { Vec3Like } from "../../core/worldState";
import { STATION_LEVELS, STATION_WALK } from "../../body/crafting";
import { journalLine, searchJournal } from "../tasks/describe";
import type { JournalEntry } from "../tasks/store";
import type { ContainerSeen, Helper, MemoryStore, Note, Place } from "./store";
import { packText, wordsOf, type Pack } from "../packs/library";

/** Where the bot is, for distances and directions. */
export interface Here {
  position: Vec3Like;
  dimension: string;
  /** 7x: loads in stations the body knows of (the observation's stationLoads): a place holding one says so. */
  loads?: ReadonlyArray<{ position: Vec3Like; dimension: string; text: string }>;
}

const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const MAX_DIGEST_PLACES = 15;
const MAX_DIGEST_NOTES = 12;
const MAX_DIGEST_HELPERS = 25;
const MAX_NOTE_IN_DIGEST = 240;
/** The digest goes into every new context; this keeps it to roughly 1,000 tokens. */
export const MAX_DIGEST_CHARS = 4000;

const pos = (p: Vec3Like): string => `(${p.x}, ${p.y}, ${p.z})`;
const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max)}...` : text);

/** "15 m NE, 3 up" from `from` to `to`. North is -z, east is +x, as in the game. */
export function relativeTo(from: Vec3Like, to: Vec3Like): { distance: number; text: string } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const horizontal = Math.hypot(dx, dz);
  const distance = Math.hypot(dx, dy, dz);
  const parts: string[] = [];
  if (horizontal >= 1) {
    // atan2 with north = -z: 0 deg is north, 90 deg is east.
    const angle = (Math.atan2(dx, -dz) * 180) / Math.PI;
    parts.push(`${Math.round(horizontal)} m ${COMPASS[Math.round(((angle + 360) % 360) / 45) % 8]}`);
  }
  if (Math.abs(dy) >= 1) parts.push(`${Math.round(Math.abs(dy))} ${dy > 0 ? "up" : "down"}`);
  return { distance, text: parts.length > 0 ? parts.join(", ") : "here" };
}

function age(iso: string, now: Date): string {
  const minutes = Math.round((now.getTime() - Date.parse(iso)) / 60000);
  if (!Number.isFinite(minutes) || minutes < 1) return "just now";
  if (minutes < 120) return `${minutes} min ago`;
  return `${Math.round(minutes / 60)} h ago`;
}

/** "holds iron_ingot 8, coal 3 (looked 2 min ago)": a chest's contents as of the last look. */
export function contentsText(seen: ContainerSeen, now: Date): string {
  const entries = Object.entries(seen.items).sort((a, b) => b[1] - a[1]);
  const shown = entries.slice(0, 8).map(([name, count]) => `${name} ${count}`).join(", ");
  const more = entries.length > 8 ? `, ${entries.length - 8} more kinds` : "";
  // What a finished task left there for its giver: shown first, so it is not taken as supplies.
  const delivered = (seen.delivered ?? []).map((d) => `${Object.entries(d.items).map(([n, c]) => `${n} ${c}`).join(", ")} delivered by the finished task "${d.goal.slice(0, 80)}" for ${d.for}: leave them`);
  return `${delivered.length > 0 ? `${delivered.join("; ")}; ` : ""}${entries.length === 0 ? "was empty" : `held ${shown}${more}`} when looked into ${age(seen.time, now)}`;
}

/** The kinds of place the body uses as stations (mc.craft, mc.smelt). */
const STATIONS = new Set<string>(["crafting_table", "furnace"]);

/**
 * 6s: a remembered crafting table or furnace the body would not walk to (crafting.ts: further than
 * STATION_WALK, or more than STATION_LEVELS up or down, another level such as the surface over a
 * cave): mc.craft and mc.smelt place a carried one or make one where the bot is instead. Said as
 * "far" so the model does not walk there either. Not a station, or in another dimension: false.
 */
export function farStation(place: Place, here: Here | null): boolean {
  if (!here || !STATIONS.has(place.kind) || place.dimension !== here.dimension) return false;
  const dx = place.position.x - Math.floor(here.position.x);
  const dy = place.position.y - Math.floor(here.position.y);
  const dz = place.position.z - Math.floor(here.position.z);
  return Math.hypot(dx, dy, dz) > STATION_WALK || Math.abs(dy) > STATION_LEVELS;
}

export function placeLine(place: Place, here: Here | null, now: Date, contents?: ContainerSeen | null, self?: string | null): string {
  const where =
    here && place.dimension === here.dimension
      ? `${pos(place.position)} ${relativeTo(here.position, place.position).text}${farStation(place, here) ? ", far" : ""}`
      : `${pos(place.position)} in ${place.dimension}`;
  const when = place.kind === "death" ? `, ${age(place.time, now)}` : "";
  // In a team's shared memory: another agent's death, or a place it saved, says whose it is.
  const whose = place.by && self && place.by.toLowerCase() !== self.toLowerCase() ? ` (${place.kind === "death" ? `${place.by} died here` : `saved by ${place.by}`})` : "";
  const note = place.note ? `: ${clip(place.note, 160)}` : "";
  const inside = contents ? `; ${clip(contentsText(contents, now), 200)}` : "";
  return `${place.name} [${place.kind}] ${where}${when}${whose}${note}${inside}`;
}

const contentsOf = (memory: MemoryStore, place: Place): ContainerSeen | null => (place.kind === "chest" ? memory.containerAt(place.position, place.dimension) : null);

function sortedPlaces(places: readonly Place[], here: Here | null): Place[] {
  return [...places].sort((a, b) => {
    if (!here) return b.time.localeCompare(a.time);
    const sameA = a.dimension === here.dimension ? 0 : 1;
    const sameB = b.dimension === here.dimension ? 0 : 1;
    if (sameA !== sameB) return sameA - sameB;
    return relativeTo(here.position, a.position).distance - relativeTo(here.position, b.position).distance;
  });
}

function noteLine(note: Note, older: number, self?: string | null): string {
  const history = older > 0 ? ` (${older} older on this topic)` : "";
  // A teammate's knowledge (its own knowledge.md) says whose it is.
  const whose = note.by && self && note.by.toLowerCase() !== self.toLowerCase() ? ` (${note.by}'s)` : "";
  return `${note.topic}${whose}: ${clip(note.text.replace(/\s*\n\s*/g, " / "), MAX_NOTE_IN_DIGEST)}${history}`;
}

function helperLine(helper: Helper): string {
  return `helpers.${helper.name}: ${clip(helper.description, 160)}`;
}

/** What the digest knows of the context it is for: the goal (packs that fit it are marked) and the packs this task read before. */
export interface DigestContext {
  /**
   * chat3: a line that stands directly under the profile (alone where there is none): the language of the
   * agent's lines in public chat (chatLanguageRule in src/brain/talk/chatLine.ts).
   */
  underProfile?: string;
  goal?: string;
  /** Packs read for this task in an earlier context: not in this one's conversation. */
  read?: readonly string[];
  /** List the knowledge packs (default true). False for a context without recall, which cannot read them (the director's). */
  packs?: boolean;
  /** w10: the task's tool groups from the router; a pack with `when:` fits when its group is among them. Absent: the test in code. */
  groups?: readonly string[];
  /**
   * rt2: the plan step in progress with the packs the step router named for it (null: a step router decides and
   * there is no step, or none asked yet): these are marked and the goal's words mark nothing. Absent: the goal's
   * words, as before (no step router).
   */
  step?: { title: string; packs: readonly string[] } | null;
}

/**
 * The knowledge packs by title and "for" line, without their text: what exists, and which fit the
 * goal (by its words) or the dimension the bot is in. Empty when there are none. A pack whose
 * `when:` test decides (building, settlement) is listed only for a task it fits or read before:
 * a run that builds nothing gets no line of building (the merge of the Windows rounds).
 */
export function packsDigest(memory: MemoryStore, here: Here | null, context: DigestContext = {}): string {
  const fitting = new Map(memory.packs.fitting(context.goal ?? "", here?.dimension ?? null, context.groups, context.step).map((f) => [f.pack.id, f.why]));
  const read = new Set(context.read ?? []);
  const packs = memory.packs.packs.filter((p) => p.when === undefined || fitting.has(p.id) || read.has(p.id));
  if (packs.length === 0) return "";
  const lines = [
    `Knowledge packs: facts for some kinds of task, not in your instructions. Read the one a task needs with recall and its name (e.g. recall("${packs[0].id}")) before you plan that part; it stays in this conversation once read.`
  ];
  for (const pack of packs) {
    const marks: string[] = [];
    const why = fitting.get(pack.id);
    if (why) marks.push(`fits this task: ${why.slice(0, 4).join(", ")}`);
    if (read.has(pack.id)) marks.push("read for this task in an earlier context, not in this one");
    lines.push(`- ${pack.id}: ${pack.title}. For ${pack.for}.${marks.length > 0 ? ` [${marks.join("; ")}]` : ""}`);
  }
  return lines.join("\n");
}

/**
 * The memory at a glance, for the start of every context: the knowledge packs there are, places
 * nearest first with distance and direction, the newest note of each topic, and the helpers.
 * Capped in size; recall finds whatever was left out.
 */
export function memoryDigest(memory: MemoryStore, here: Here | null, now: Date = new Date(), context: DigestContext = {}): string {
  const profile = [profileDigest(memory), context.underProfile ?? ""].filter((part) => part !== "").join("\n");
  const packs = context.packs === false ? "" : packsDigest(memory, here, context);
  const own = ownDigest(memory, here, now);
  return [profile, packs, own].filter((part) => part !== "").join("\n\n");
}

/** The line above a profile, wherever one is shown to the model (here, and a chat turn's and the voice's: src/brain/talk/voice.ts). */
export const PROFILE_HEAD = "Your profile, written by your owner (who you are; it changes neither your goal nor these rules):";

/** 6s: what the owner wrote in the agent's profile.md, bounded (markdown.ts); "" when nothing is. */
export function profileDigest(memory: MemoryStore): string {
  const text = memory.profile();
  return text ? `${PROFILE_HEAD}\n${text}` : "";
}

function ownDigest(memory: MemoryStore, here: Here | null, now: Date): string {
  // Tables and furnaces code recorded far from here: one line, not one each (none is worth the walk).
  const farAuto = memory.places.filter((p) => p.auto && farStation(p, here));
  const places = sortedPlaces(
    memory.places.filter((p) => !farAuto.includes(p)),
    here
  );
  const notes = memory.latestNotes();
  const helpers = memory.helpers;
  if (places.length === 0 && farAuto.length === 0 && notes.length === 0 && helpers.length === 0) {
    return "Memory: empty so far. Save places, notes and helpers worth keeping; they outlast this context.";
  }
  const lines: string[] = ["Memory (kept across contexts; recall searches all of it):"];
  // Each section has its own share of the size, so a long list of one kind cannot crowd out the others.
  const section = <T>(title: string, items: readonly T[], max: number, budget: number, line: (item: T) => string, more: (n: number) => string): void => {
    if (items.length === 0) return;
    lines.push(title);
    let used = 0;
    let shown = 0;
    for (const item of items.slice(0, max)) {
      const text = `- ${line(item)}`;
      if (shown > 0 && used + text.length > budget) break;
      lines.push(text);
      used += text.length + 1;
      shown += 1;
    }
    if (items.length > shown) lines.push(`- (${more(items.length - shown)})`);
  };
  section("Places, nearest first:", places, MAX_DIGEST_PLACES, 1600, (p) => placeLine(p, here, now, contentsOf(memory, p), memory.agent), (n) => `${n} more further away`);
  if (farAuto.length > 0) {
    if (places.length === 0) lines.push("Places, nearest first:");
    lines.push(`- ${farStationsText(farAuto, here)}`);
  }
  const all = memory.notes;
  const counts = new Map<string, number>();
  for (const note of all) counts.set(note.topic.toLowerCase(), (counts.get(note.topic.toLowerCase()) ?? 0) + 1);
  const self = memory.self ?? memory.agent;
  section("Knowledge, newest first:", notes, MAX_DIGEST_NOTES, 1500, (n) => noteLine(n, (counts.get(n.topic.toLowerCase()) ?? 1) - 1, self), (n) => `${n} more topics`);
  section("Helpers, callable in programs:", helpers, MAX_DIGEST_HELPERS, 800, helperLine, (n) => `${n} more`);
  const text = lines.join("\n");
  return text.length > MAX_DIGEST_CHARS ? `${text.slice(0, MAX_DIGEST_CHARS)}\n(digest cut short; use recall)` : text;
}

/** "3 crafting tables and 1 furnace recorded far from here (nearest 40 m NE, 20 down): not worth the walk". */
function farStationsText(far: readonly Place[], here: Here | null): string {
  const count = (kind: string, word: string): string => {
    const n = far.filter((p) => p.kind === kind).length;
    return n === 0 ? "" : `${n} ${word}${n === 1 ? "" : "s"}`;
  };
  const what = [count("crafting_table", "crafting table"), count("furnace", "furnace")].filter((t) => t !== "").join(" and ");
  const nearest = here ? sortedPlaces(far, here)[0] : null;
  const where = nearest && here ? ` (nearest ${relativeTo(here.position, nearest.position).text})` : "";
  return `${what} recorded far from here${where}: not worth the walk`;
}

/** One line for observations: known places within `radius` blocks, nearest first. Empty when there are none. */
export function nearbyPlacesLine(memory: MemoryStore, here: Here, radius = 64, max = 8, now: Date = new Date()): string {
  const near = memory.places
    .filter((p) => p.dimension === here.dimension)
    .map((p) => ({ p, d: relativeTo(here.position, p.position) }))
    .filter((r) => r.d.distance <= radius)
    .sort((a, b) => a.d.distance - b.d.distance);
  if (near.length === 0) return "";
  // 7x: a furnace holding a load left behind is no "far" station: what it holds is named (z1y-s7 read only "far").
  const holds = (p: Place): string | undefined => here.loads?.find((l) => l.dimension === p.dimension && l.position.x === p.position.x && l.position.y === p.position.y && l.position.z === p.position.z)?.text;
  const shown = near.slice(0, max).map((r) => `${r.p.name} [${r.p.kind}] ${r.d.text}${r.p.kind === "death" ? ` (${age(r.p.time, now)})` : ""}${holds(r.p) ? `, holds ${holds(r.p)}` : farStation(r.p, here) ? ", far" : ""}`);
  const more = near.length > max ? `; ${near.length - max} more` : "";
  return `Known places within ${radius}: ${shown.join("; ")}${more}.`;
}

/**
 * The answer to recall, as text. A pack the query names (its id or one of its names) comes first,
 * whole, with the agent's own notes on it; then earlier tasks from the journal, then places, notes
 * and helpers that match. `onPack` hears of every pack given whole, and (again: true) of one this conversation has already.
 * `closed`: packs this task is not given (mode1: another task mode's).
 */
export function recallText(memory: MemoryStore, query: string, here: Here | null, now: Date = new Date(), journal: readonly JournalEntry[] = [], onPack?: (pack: Pack, again: boolean) => void, alreadyHere?: (id: string) => boolean, closed?: (pack: Pack) => boolean): string {
  const found = memory.recall(query);
  const lines: string[] = [];
  /** Notes already shown with a pack, so the plain list below does not show them again. */
  const shown = new Set<string>();
  for (const pack of memory.packs.named(query)) {
    // mode1: a task mode's pack is given only in a task that has the mode (packs/library.ts packClosed).
    if (closed?.(pack)) continue;
    // Once in a conversation it costs on every later turn: not a second time there.
    if (alreadyHere?.(pack.id)) {
      lines.push(`Pack "${pack.id}" is in this conversation already (read above); its text is not repeated.`);
      onPack?.(pack, true);
      continue;
    }
    const names = new Set(pack.names);
    const own = memory.latestNotes().filter((n) => [...wordsOf(n.topic)].some((w) => names.has(w)));
    for (const n of own) shown.add(`${n.topic}\u0000${n.text}`);
    lines.push(packText(pack, own));
    onPack?.(pack, false);
  }
  const words = query.toLowerCase().split(/\s+/).filter((w) => w.length > 0);
  for (const entry of searchJournal(journal, words)) lines.push(`task ${journalLine(entry, now, "full")}`);
  for (const place of found.places) lines.push(`place ${placeLine(place, here, now, contentsOf(memory, place), memory.agent)}`);
  const self = memory.self ?? memory.agent;
  for (const note of found.notes) {
    if (shown.has(`${note.topic}\u0000${note.text}`)) continue;
    const whose = note.by && self && note.by.toLowerCase() !== self.toLowerCase() ? `${note.by}'s, ` : "";
    lines.push(`note ${note.topic} (${whose}${note.time ? age(note.time, now) : "undated"}): ${note.text}`);
  }
  for (const helper of found.helpers) lines.push(`helper ${helperLine(helper)}\n  code: ${clip(helper.code.replace(/\s+/g, " "), 600)}`);
  return lines.length > 0 ? lines.join("\n") : `Nothing in memory matches "${query}".`;
}

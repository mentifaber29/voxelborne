import fs from "node:fs";
import path from "node:path";
import { checkHelper } from "../../body/program";
import type { Vec3Like } from "../../core/worldState";
import { fileSignature, withFileLock, writeAtomic, writeTextAtomic } from "./files";
import { HELPERS_FILE, MAX_HELPERS, gatherHelpers } from "./helpersFile";
import { addNote, cleanTopic, knowledgeTemplate, parseKnowledge, placesView, profileTemplate, profileText, trimKnowledge } from "./markdown";
import { PackLibrary, shippedPacks } from "../packs/library";
import { personality } from "../personality";

export const PLACE_KINDS = ["base", "chest", "crafting_table", "furnace", "bed", "portal", "death", "resource", "village", "other"] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];

export interface Place {
  name: string;
  kind: PlaceKind;
  position: Vec3Like;
  dimension: string;
  note?: string;
  /** ISO time it was saved. */
  time: string;
  /** Recorded by code (a death, a placed block), not by the model. */
  auto?: boolean;
  /** The agent (bot) that saved it, when the memory is shared by a team. */
  by?: string;
}

export interface Note {
  topic: string;
  text: string;
  /** ISO time; "" for a line a person wrote into knowledge.md without one (and none before it). */
  time: string;
  /** The agent (bot) whose knowledge it is: whose knowledge.md it is in. */
  by?: string;
}

export interface Helper {
  name: string;
  description: string;
  /** A JavaScript function expression; programs call it as helpers.<name>(...). */
  code: string;
  time: string;
}

/** What a finished task left in a container for whoever gave it: not a store for later tasks to take from. */
export interface Delivery {
  goal: string;
  taskId: string;
  /** The agent whose task it was. */
  by: string;
  /** Who the task was for (its giver). */
  for: string;
  items: Record<string, number>;
  time: string;
}

/** What a chest or barrel held when the bot last had it open. Recorded by code. */
export interface ContainerSeen {
  position: Vec3Like;
  dimension: string;
  block: string;
  items: Record<string, number>;
  /** ISO time the bot looked. */
  time: string;
  /** What finished tasks delivered into it and is still in it. */
  delivered?: Delivery[];
}

/** Items taken out of a container that a finished task delivered them into. */
export interface TakenBack {
  position: Vec3Like;
  dimension: string;
  item: string;
  count: number;
  delivery: Delivery;
}

/** Input the model wrote that does not fit; the message says what to change. */
export class MemoryInputError extends Error {}

const MAX_PLACES = 300;
const MAX_NOTES = 300;
const MAX_CONTAINERS = 100;
const MAX_NAME = 60;
const MAX_TEXT = 1000;
const MAX_CODE = 6000;
const RESERVED_HELPER_NAMES = new Set(["constructor", "prototype", "__proto__", "toString", "valueOf", "hasOwnProperty"]);

/**
 * The shared files: the world's places and chests (one file each per world, all its agents write them), and the helpers, one
 * file in the memory root that every world shares (21h2, helpersFile.ts). The notes are each agent's own (agents/<bot>/knowledge.md).
 */
const FILES = { places: "places.json", helpers: HELPERS_FILE, containers: "containers.json" } as const;
type Kind = keyof typeof FILES;
/** 21h2: the kinds whose file is in the memory root, not in the world's directory. */
const ROOT_KINDS: ReadonlySet<Kind> = new Set<Kind>(["helpers"]);
interface Lists {
  places: Place[];
  helpers: Helper[];
  containers: ContainerSeen[];
}

/** 6s: the per-agent directory inside a world's memory, and the files in it. */
export const AGENTS_DIR = "agents";
export const KNOWLEDGE_FILE = "knowledge.md";
export const PROFILE_FILE = "profile.md";

/** The profiles shipped in the repository (`profiles/`, or BRAIN_PROFILES_DIR): `<Name>.md` per agent name. */
const SHIPPED_PROFILES_DIR = path.resolve(__dirname, "..", "..", "..", "profiles");

/**
 * The profile the repository ships for an agent of this name, bounded as an owner's is; "" when
 * there is none. Used only where the owner wrote nothing in the agent's own profile.md, so that a
 * sub-agent spawned under a name of BRAIN_AGENT_NAMES is someone in any world from its first task
 * on (the owner, 2026-11-29). By name only: the profile of an agent whose name has no file is
 * defaultProfile's, and only where the process's setting is on (chat2, src/brain/personality.ts).
 */
export function shippedProfile(name: string, env: NodeJS.ProcessEnv = process.env): string {
  if (!/^[A-Za-z0-9_]{1,32}$/.test(name) || name.toLowerCase() === DEFAULT_PROFILE) return "";
  const dir = (env.BRAIN_PROFILES_DIR ?? "").trim() || SHIPPED_PROFILES_DIR;
  try {
    return profileText(fs.readFileSync(path.join(dir, `${name}.md`), "utf8"));
  } catch {
    return "";
  }
}

/** The file of the default profile, without its ending: no agent's name (the underscore first). */
const DEFAULT_PROFILE = "_default";

/**
 * chat2: the profile of an agent that has none of its own and none under its name: `_default.md`
 * of BRAIN_PROFILES_DIR, else the repository's, with `{name}` as the agent's name. Bounded as
 * every profile; "" when no such file is there. Only with the personality on: an eval run's bots
 * stay without.
 */
export function defaultProfile(name: string, env: NodeJS.ProcessEnv = process.env): string {
  const own = (env.BRAIN_PROFILES_DIR ?? "").trim();
  for (const dir of own ? [own, SHIPPED_PROFILES_DIR] : [SHIPPED_PROFILES_DIR]) {
    try {
      const text = profileText(fs.readFileSync(path.join(dir, `${DEFAULT_PROFILE}.md`), "utf8").replace(/\{name\}/g, name));
      if (text) return text;
    } catch {
      // none in this directory
    }
  }
  return "";
}
/** The world's places for people, made again from the JSON on every change. */
export const PLACES_VIEW_FILE = "places.md";
/** Before 6s the notes were one shared JSON file; it is moved into the agents' knowledge.md files once, and kept as this. */
const OLD_NOTES_FILE = "notes.json";

/** An agent's directory name: its bot's name, made safe (as the queue's and the journal's file names). */
export function agentDirName(agent: string): string {
  return agent.replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 40) || "agent";
}

/**
 * An agent's directory in a world's directory: one there already whose name differs only in case (a player's name is the same
 * then), else the one it gets (not made here).
 */
export function agentDirIn(worldDir: string, self: string): string {
  const root = path.join(worldDir, AGENTS_DIR);
  const name = agentDirName(self);
  let found = name;
  try {
    found = fs.readdirSync(root).find((d) => d.toLowerCase() === name.toLowerCase()) ?? name;
  } catch {
    // no agents yet
  }
  return path.join(root, found);
}

const samePosition = (a: Vec3Like, b: Vec3Like): boolean => a.x === b.x && a.y === b.y && a.z === b.z;

function cleanText(value: unknown, what: string, max: number): string {
  if (typeof value !== "string" || value.trim() === "") throw new MemoryInputError(`${what} must be a non-empty string`);
  const text = value.trim();
  if (text.length > max) throw new MemoryInputError(`${what} is ${text.length} characters long; keep it under ${max}`);
  return text;
}

function cleanPosition(value: unknown): Vec3Like {
  const p = value as Partial<Vec3Like> | null;
  if (!p || ![p.x, p.y, p.z].every((n) => typeof n === "number" && Number.isFinite(n))) {
    throw new MemoryInputError(`position must be {x, y, z} with numbers, got ${JSON.stringify(value)}`);
  }
  // The block that contains the point, as the game counts it (so -3.5 is in block -4).
  return { x: Math.floor(p.x as number), y: Math.floor(p.y as number), z: Math.floor(p.z as number) };
}

function readList<T>(file: string): T[] {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    // A damaged file is kept for a human to look at, and memory starts empty instead of failing.
    try {
      fs.renameSync(file, `${file}.damaged-${Date.now()}`);
    } catch {
      // another reader moved it first
    }
    return [];
  }
}

/** Directory names are made of the world's identity, e.g. "world-b5b04c3088a82c4b" (21h: brain/memory/worlds.ts). */
export function worldDirName(world: string): string {
  return world.replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 80) || "world";
}

/**
 * What the agent knows across contexts and runs: places, notes, helper functions and what chests
 * held. One directory per world. The world's places and chests are human-readable JSON the agents
 * of the world share (a team sees the places one of them found); the helpers are one such file in
 * the memory root, shared by every world (21h2, the owner's word: helpersFile.ts). Every change is a
 * read, change and write under a lock file, so two writers never lose each other's entries, and a
 * read takes the file again when another writer changed it. places.md shows the places for people.
 *
 * 6s: each agent has its own directory (agents/<bot>/) with two Markdown files a person can read and
 * edit (markdown.ts): knowledge.md, its notes by topic, which only it writes and its teammates read
 * too; and profile.md, who it is, which its owner writes. The directory is found again by the world
 * and the bot's name, so a long-lived agent keeps all of it across disconnects and restarts; an
 * eval run opens a fresh root of its own (brainAgent.ts). Without a directory it lives in memory
 * only (tests, throwaway runs).
 */
export class MemoryStore {
  private readonly lists: Lists = { places: [], helpers: [], containers: [] };
  /** The version of each file the lists were read from. */
  private readonly seen: Record<Kind, string | null> = { places: null, helpers: null, containers: null };
  /** Notes of a store without a directory. */
  private memoryNotes: Note[] = [];
  /** Each agent's knowledge.md as last read: its version and its notes. */
  private readonly knowledgeRead = new Map<string, { signature: string | null; notes: Note[] }>();
  /** The knowledge packs (src/brain/packs): the shipped library beside what the agent saved itself. */
  private library: PackLibrary;
  /** This agent's own directory (agents/<bot>/), or null without a directory. */
  readonly agentDir: string | null;
  /** 21h2: the memory root the world's directory is in, where the helpers every world shares are; null without a directory. */
  readonly root: string | null;

  private constructor(
    readonly dir: string | null,
    private readonly now: () => Date,
    /** Who writes through this store in a team: the places it saves carry the name. */
    readonly agent: string | null,
    packs: PackLibrary,
    /** Whose own files these are (knowledge.md, profile.md): the bot's name, in a team or alone. */
    readonly self: string | null = agent
  ) {
    this.library = packs;
    this.root = dir ? path.dirname(dir) : null;
    this.agentDir = dir ? MemoryStore.findAgentDir(dir, self ?? "agent") : null;
    if (dir && this.agentDir) this.prepare(dir, this.agentDir);
    for (const kind of Object.keys(FILES) as Kind[]) this.refresh(kind);
  }

  /** The agent's directory: one there already whose name differs only in case (a player's name is the same then), else a new one. */
  private static findAgentDir(dir: string, self: string): string {
    return agentDirIn(dir, self);
  }

  /**
   * The agent's files made when missing, the old shared notes moved into the agents' knowledge, the places' view made, and
   * (21h2) the helpers still in the worlds' own directories gathered into the root's file.
   */
  private prepare(dir: string, agentDir: string): void {
    this.gatherHelpers();
    fs.mkdirSync(agentDir, { recursive: true });
    const name = this.self ?? path.basename(agentDir);
    for (const [file, text] of [
      [PROFILE_FILE, profileTemplate(name)],
      [KNOWLEDGE_FILE, knowledgeTemplate(name)]
    ] as const) {
      const at = path.join(agentDir, file);
      if (!fs.existsSync(at)) {
        try {
          fs.writeFileSync(at, text, { flag: "wx" });
        } catch (error) {
          // another process made it meanwhile
          if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        }
      }
    }
    this.migrateNotes(dir);
    if (!fs.existsSync(path.join(dir, PLACES_VIEW_FILE))) this.writePlacesView();
  }

  /**
   * 21h2: the helpers a world's directory still holds (saved there before 21h2, or by a copy of the code from before it) go into
   * the root's file, which every world shares (helpersFile.ts). Best effort: a lock held by another process gathering them at
   * this moment, or any other failure, leaves them for the next opening; the store reads the root's file as it is.
   */
  private gatherHelpers(): void {
    if (!this.root) return;
    try {
      gatherHelpers(this.root, this.now);
    } catch {
      // the next opening tries again
    }
  }

  /**
   * Before 6s the notes were notes.json, shared by the world's agents (each with `by` in a team):
   * each note goes into the knowledge.md of the agent that wrote it (one without `by`, into this
   * agent's), with its own time, and the file is kept as notes.json.migrated for a person to look at.
   * Under its lock, so two agents starting together move it once.
   */
  private migrateNotes(dir: string): void {
    const old = path.join(dir, OLD_NOTES_FILE);
    if (!fs.existsSync(old)) return;
    withFileLock(old, () => {
      if (!fs.existsSync(old)) return;
      const notes = readList<Note>(old).filter((n) => n && typeof n.topic === "string" && typeof n.text === "string");
      const byAgent = new Map<string, Note[]>();
      for (const note of notes) {
        const who = typeof note.by === "string" && note.by.trim() ? note.by.trim() : (this.self ?? path.basename(this.agentDir ?? "agent"));
        byAgent.set(who, [...(byAgent.get(who) ?? []), note]);
      }
      for (const [who, list] of byAgent) {
        const agentDir = who.toLowerCase() === (this.self ?? "").toLowerCase() && this.agentDir ? this.agentDir : MemoryStore.findAgentDir(dir, who);
        fs.mkdirSync(agentDir, { recursive: true });
        const file = path.join(agentDir, KNOWLEDGE_FILE);
        withFileLock(file, () => {
          let text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : knowledgeTemplate(who);
          for (const note of [...list].sort((a, b) => String(a.time).localeCompare(String(b.time)))) text = addNote(text, { topic: cleanTopic(note.topic) || "notes", text: note.text, time: String(note.time ?? "") });
          writeTextAtomic(file, trimKnowledge(text, MAX_NOTES));
        });
      }
      if (fs.existsSync(old)) {
        const kept = fs.existsSync(`${old}.migrated`) ? `${old}.migrated-${Date.now()}` : `${old}.migrated`;
        fs.renameSync(old, kept);
      }
    });
  }

  /** The knowledge packs this memory offers: the shipped ones for a store on disk, none in memory unless given. */
  get packs(): PackLibrary {
    return this.library;
  }

  /** Uses this library of packs instead (tests, or a store in memory that should offer them). */
  withPacks(packs: PackLibrary): this {
    this.library = packs;
    return this;
  }

  /** The helpers programs get: the agent's own, then the packs' (a saved one of the same name comes first). */
  programHelpers(): Array<{ name: string; code: string }> {
    const own = this.helpers.map((h) => ({ name: h.name, code: h.code }));
    const taken = new Set(own.map((h) => h.name));
    return [...own, ...this.library.helpers().filter((h) => !taken.has(h.name)).map((h) => ({ name: h.name, code: h.code }))];
  }

  /** The store's own time: what "just now" and "5 min ago" in recall are measured against. */
  clockNow(): Date {
    return this.now();
  }

  /**
   * Opens (and creates) the memory of one world under `root`. `agent` names who writes in a team (its
   * places carry the name); `self` is the bot whose own files (knowledge.md, profile.md) these are,
   * `agent` when not given, "agent" when neither is.
   */
  static open(root: string, world: string, now: () => Date = () => new Date(), agent: string | null = null, self: string | null = agent): MemoryStore {
    const dir = path.join(root, worldDirName(world));
    fs.mkdirSync(dir, { recursive: true });
    return new MemoryStore(dir, now, agent, shippedPacks(), self ?? agent);
  }

  /**
   * 6s: the memory of one agent, as `npm run agent` and an eval run open it: the world's shared files
   * and the bot's own; `team` when others share the world (then what it saves says whose it is).
   */
  static forAgent(root: string, world: string, bot: string, team: boolean, now: () => Date = () => new Date()): MemoryStore {
    return MemoryStore.open(root, world, now, team ? bot : null, bot);
  }

  static inMemory(now: () => Date = () => new Date(), agent: string | null = null): MemoryStore {
    return new MemoryStore(null, now, agent, PackLibrary.empty());
  }

  get places(): readonly Place[] {
    return this.read("places");
  }

  /** Every agent's notes in the world (its own and its teammates'), oldest first; each says whose it is. */
  get notes(): readonly Note[] {
    if (!this.dir) return this.memoryNotes;
    const root = path.join(this.dir, AGENTS_DIR);
    let agents: string[] = [];
    try {
      agents = fs.readdirSync(root).sort();
    } catch {
      // none yet
    }
    const all: Array<{ note: Note; agent: number; index: number }> = [];
    agents.forEach((agent, a) => {
      for (const [index, note] of this.knowledgeOf(path.join(root, agent, KNOWLEDGE_FILE), agent).entries()) all.push({ note, agent: a, index });
    });
    // By time; a time shared (to the second) by agent, then by the order in its file.
    return all.sort((x, y) => x.note.time.localeCompare(y.note.time) || x.agent - y.agent || x.index - y.index).map((x) => x.note);
  }

  /** One agent's knowledge.md, read again only when it changed. */
  private knowledgeOf(file: string, agent: string): Note[] {
    const signature = fileSignature(file);
    const known = this.knowledgeRead.get(file);
    if (known && signature !== null && known.signature === signature) return known.notes;
    let notes: Note[] = [];
    try {
      notes = parseKnowledge(fs.readFileSync(file, "utf8")).map((n) => ({ ...n, by: agent }));
    } catch {
      // gone or unreadable: no notes from it
    }
    this.knowledgeRead.set(file, { signature, notes });
    return notes;
  }

  /** This agent's knowledge.md, profile.md and the world's places.md; null without a directory. */
  get files(): { knowledge: string; profile: string; placesView: string } | null {
    if (!this.dir || !this.agentDir) return null;
    return { knowledge: path.join(this.agentDir, KNOWLEDGE_FILE), profile: path.join(this.agentDir, PROFILE_FILE), placesView: path.join(this.dir, PLACES_VIEW_FILE) };
  }

  /**
   * Who the agent is, bounded (markdown.ts): what the owner wrote in profile.md, else the profile
   * shipped under its name, else (chat2, with the process's personality on) the default profile;
   * "" when nothing is, and always with the personality off (src/brain/personality.ts).
   */
  profile(): string {
    const files = this.files;
    if (!files) return this.memoryProfile;
    const mode = personality();
    if (mode === "off") return "";
    let own = "";
    try {
      own = profileText(fs.readFileSync(files.profile, "utf8"));
    } catch {
      own = "";
    }
    const name = this.self ?? path.basename(this.agentDir ?? "");
    return own || shippedProfile(name) || (mode === "on" ? defaultProfile(name) : "");
  }

  private memoryProfile = "";

  /** A profile for a store without a directory (tests). */
  withProfile(text: string): this {
    this.memoryProfile = profileText(text);
    return this;
  }

  get helpers(): readonly Helper[] {
    return this.read("helpers");
  }

  get containers(): readonly ContainerSeen[] {
    return this.read("containers");
  }

  /** Everything, for traces. */
  snapshot(): { places: Place[]; notes: Note[]; helpers: Helper[]; containers: ContainerSeen[]; profile: string } {
    return { places: [...this.places], notes: [...this.notes], helpers: [...this.helpers], containers: [...this.containers], profile: this.profile() };
  }

  /**
   * Records what a container held when the bot had it open; replaces the earlier look at the same
   * block. What finished tasks delivered into it stays marked as long as it is still in it; what was
   * taken out of such a delivery is returned.
   */
  recordContainer(input: { position: Vec3Like; dimension: string; block: string; items: Record<string, number> }): { seen: ContainerSeen; takenBack: TakenBack[] } {
    let result!: { seen: ContainerSeen; takenBack: TakenBack[] };
    this.change("containers", (list) => {
      const seen: ContainerSeen = { position: cleanPosition(input.position), dimension: input.dimension, block: input.block, items: { ...input.items }, time: this.now().toISOString() };
      const index = list.findIndex((c) => c.dimension === seen.dimension && samePosition(c.position, seen.position));
      const takenBack: TakenBack[] = [];
      if (index >= 0) {
        const before = list[index];
        const kept: Delivery[] = [];
        for (const delivery of before.delivered ?? []) {
          const items: Record<string, number> = {};
          for (const [item, count] of Object.entries(delivery.items)) {
            const held = seen.items[item] ?? 0;
            if (held < count) takenBack.push({ position: seen.position, dimension: seen.dimension, item, count: count - held, delivery });
            if (Math.min(held, count) > 0) items[item] = Math.min(held, count);
          }
          if (Object.keys(items).length > 0) kept.push({ ...delivery, items });
        }
        if (kept.length > 0) seen.delivered = kept;
        list.splice(index, 1);
      }
      list.push(seen);
      if (list.length > MAX_CONTAINERS) list.splice(0, list.length - MAX_CONTAINERS);
      result = { seen, takenBack };
    });
    return result;
  }

  /** Marks what a finished task left in a container (it must have been looked into). False when it was not. */
  markDelivered(position: Vec3Like, dimension: string, delivery: Omit<Delivery, "time">): boolean {
    let marked = false;
    this.change("containers", (list) => {
      const p = cleanPosition(position);
      const seen = list.find((c) => c.dimension === dimension && samePosition(c.position, p));
      if (!seen) return;
      const items: Record<string, number> = {};
      for (const [item, count] of Object.entries(delivery.items)) if (count > 0 && (seen.items[item] ?? 0) > 0) items[item] = Math.min(count, seen.items[item] ?? 0);
      if (Object.keys(items).length === 0) return;
      seen.delivered = [...(seen.delivered ?? []).filter((d) => d.taskId !== delivery.taskId), { ...delivery, items, time: this.now().toISOString() }];
      marked = true;
    });
    return marked;
  }

  /** The latest look into the container at this block, or null. */
  containerAt(position: Vec3Like, dimension: string): ContainerSeen | null {
    const p = { x: Math.floor(position.x), y: Math.floor(position.y), z: Math.floor(position.z) };
    return this.containers.find((c) => c.dimension === dimension && samePosition(c.position, p)) ?? null;
  }

  /** Saves a place; one with the same name (any case) is replaced. */
  savePlace(input: { name: unknown; kind: unknown; position: unknown; dimension: string; note?: unknown; auto?: boolean }): { place: Place; replaced: boolean } {
    const name = cleanText(input.name, "name", MAX_NAME);
    if (typeof input.kind !== "string" || !(PLACE_KINDS as readonly string[]).includes(input.kind)) {
      throw new MemoryInputError(`kind must be one of ${PLACE_KINDS.join(", ")}, got ${JSON.stringify(input.kind)}`);
    }
    const place: Place = {
      name,
      kind: input.kind as PlaceKind,
      position: cleanPosition(input.position),
      dimension: input.dimension,
      time: this.now().toISOString(),
      ...(input.note !== undefined && input.note !== null && String(input.note).trim() ? { note: cleanText(input.note, "note", MAX_TEXT) } : {}),
      ...(input.auto ? { auto: true } : {}),
      ...(this.agent ? { by: this.agent } : {})
    };
    let replaced = false;
    this.change("places", (list) => {
      const index = list.findIndex((p) => p.name.toLowerCase() === name.toLowerCase());
      replaced = index >= 0;
      if (index >= 0) list.splice(index, 1);
      list.push(place);
      if (list.length > MAX_PLACES) {
        // Drop what code recorded before what the model chose to keep.
        const victim = list.findIndex((p) => p.auto);
        list.splice(victim >= 0 ? victim : 0, 1);
      }
    });
    return { place, replaced };
  }

  /**
   * Adds a note to this agent's knowledge (knowledge.md: a line at the end of its topic's section).
   * Notes with the same topic are kept as a history; the newest counts.
   */
  saveNote(topicValue: unknown, textValue: unknown): Note {
    const topic = cleanTopic(cleanText(topicValue, "topic", MAX_NAME).replace(/^#+\s*|\s*#+$/g, ""));
    if (!topic) throw new MemoryInputError("topic must be a non-empty string");
    // A comment mark in the text would hide the rest of the file from the parser (markdown.ts).
    const text = cleanText(textValue, "text", MAX_TEXT).replace(/<!--/g, "< !--").replace(/-->/g, "-- >");
    const note: Note = { topic, text, time: this.now().toISOString(), ...(this.self ? { by: this.self } : {}) };
    const files = this.files;
    if (!files) {
      this.memoryNotes = [...this.memoryNotes, note].slice(-MAX_NOTES);
      return note;
    }
    withFileLock(files.knowledge, () => {
      let content = knowledgeTemplate(this.self ?? "agent");
      try {
        content = fs.readFileSync(files.knowledge, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
      writeTextAtomic(files.knowledge, trimKnowledge(addNote(content, note), MAX_NOTES));
    });
    return note;
  }

  /** Saves a helper after checking that it loads; one with the same name is replaced. */
  saveHelper(nameValue: unknown, descriptionValue: unknown, codeValue: unknown): { helper: Helper; replaced: boolean } {
    const name = cleanText(nameValue, "name", 40);
    if (RESERVED_HELPER_NAMES.has(name)) throw new MemoryInputError(`"${name}" cannot be a helper name`);
    const description = cleanText(descriptionValue, "description", 300);
    const code = cleanText(codeValue, "code", MAX_CODE);
    const problem = checkHelper({ name, code });
    if (problem) throw new MemoryInputError(`the helper does not load: ${problem}`);
    const helper: Helper = { name, description, code, time: this.now().toISOString() };
    let replaced = false;
    this.change("helpers", (list) => {
      const index = list.findIndex((h) => h.name === name);
      replaced = index >= 0;
      if (index >= 0) {
        list[index] = helper;
      } else {
        if (list.length >= MAX_HELPERS) throw new MemoryInputError(`there are ${MAX_HELPERS} helpers already; replace one by saving under its name`);
        list.push(helper);
      }
    });
    return { helper, replaced };
  }

  /** Newest note of each topic, newest topic first. */
  latestNotes(): Note[] {
    const byTopic = new Map<string, Note>();
    for (const note of this.notes) {
      // Re-inserting moves a topic to the end, so the order is by each topic's newest note.
      byTopic.delete(note.topic.toLowerCase());
      byTopic.set(note.topic.toLowerCase(), note);
    }
    return [...byTopic.values()].reverse();
  }

  /** Places, notes and helpers whose text contains the words of the query (any case), best matches first. */
  recall(query: unknown, limit = 8): { places: Place[]; notes: Note[]; helpers: Helper[] } {
    const words = cleanText(query, "query", 200)
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 0);
    const rank = <T>(items: readonly T[], text: (item: T) => string): T[] =>
      items
        .map((item, index) => {
          const haystack = text(item).toLowerCase();
          return { item, index, score: words.filter((w) => haystack.includes(w)).length };
        })
        .filter((r) => r.score > 0)
        .sort((a, b) => b.score - a.score || b.index - a.index)
        .slice(0, limit)
        .map((r) => r.item);
    return {
      places: rank(this.places, (p) => `${p.name} ${p.kind} ${p.dimension} ${p.note ?? ""}`),
      notes: rank(this.notes, (n) => `${n.topic} ${n.text}`),
      helpers: rank(this.helpers, (h) => `${h.name} ${h.description}`)
    };
  }

  /** A kind's file: the world's own, or (21h2, the helpers) the memory root's that every world shares; null without a directory. */
  private file(kind: Kind): string | null {
    if (!this.dir || !this.root) return null;
    return path.join(ROOT_KINDS.has(kind) ? this.root : this.dir, FILES[kind]);
  }

  /** 21h2: the file of the helpers, in the memory root (every world's); null without a directory. */
  get helpersFile(): string | null {
    return this.file("helpers");
  }

  /** Reads the file again when another writer changed it since. */
  private refresh(kind: Kind): void {
    const file = this.file(kind);
    if (!file) return;
    const signature = fileSignature(file);
    if (signature !== null && signature === this.seen[kind]) return;
    (this.lists as unknown as Record<Kind, unknown[]>)[kind] = readList(file);
    this.seen[kind] = signature;
  }

  private read<K extends Kind>(kind: K): Lists[K] {
    this.refresh(kind);
    return this.lists[kind];
  }

  /** Read, change and write one file under its lock: what another agent wrote meanwhile is kept. */
  private change<K extends Kind>(kind: K, apply: (list: Lists[K]) => void): void {
    const file = this.file(kind);
    if (!file) {
      const list = [...this.lists[kind]] as Lists[K];
      apply(list);
      this.lists[kind] = list;
      return;
    }
    withFileLock(file, () => {
      const list = readList(file) as Lists[K];
      apply(list);
      writeAtomic(file, list);
      this.lists[kind] = list;
      this.seen[kind] = fileSignature(file);
    });
    if (kind === "places" || kind === "containers") this.writePlacesView();
  }

  /**
   * places.md made again from the places and the chests' last looks. A view for people: best effort,
   * never a reason for a save to fail; two writers at once leave the later one's (each from the
   * newest files), and the next change makes it again.
   */
  private writePlacesView(): void {
    if (!this.dir) return;
    try {
      writeTextAtomic(path.join(this.dir, PLACES_VIEW_FILE), placesView(path.basename(this.dir), this.places, this.containers));
    } catch {
      // the view only
    }
  }
}

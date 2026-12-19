// Round 21h (docs/phases/21h.md), the owner's word of 2026-12-06: "And the agent's memory should depend on the world, not on
// the server." Before it, `npm run agent` kept its memory under the server's address (BRAIN_MEMORY_DIR/<host>-<port>/):
// a world set anew on the same server got the old world's places, chests, portals and notes, and the memory's digest sent the
// model hundreds of blocks to things that were not there (only the Nether's record was guarded, 19j4).
//
// Now each world has a directory of its own, named by a key, and `worlds.json` in the memory root says which worlds are known
// and which world each server had last:
//
// - The world is told by what its client is sent (src/core/worldSeen.ts): the hashed seed, and the age that only grows in a
//   world. A world is one known already when it has that hashed seed, was seen on this server, and is not younger than it was
//   last seen there; of several such, the server's own last one, else the one seen last. Any other world is new: its key is
//   `world-<hashed seed>`, with `-2`, `-3`, ... for another world of the same seed (one remade from it). The record's age is
//   kept up to date while an agent plays (noteWorldAge), so a world remade from the same seed is younger than the old one's.
// - Before the bot joins (the queue commands, a goal given at the start) the server's pointer names the world: the one it had
//   last (`homeBeforeJoin`). With none yet, the server's old directory (`<host>-<port>`) holds what is given.
// - At the join (`enterWorld`, under the registry's lock): when the world is not the one the server had last, the tasks of
//   that world that were given for the next join follow the agent into this one, queue and team board (21h3, `CarryRule`:
//   never begun, not made of a player's words in the game, added since an agent was last seen there; until 21h3 every open
//   task followed, and a bridge begun in one world went on in another). Everything else (the tasks begun or given in that
//   world, places, chests, each agent's knowledge.md and profile.md, the journals,
//   the record of the Nether, the sub-agents' records, the ended tasks) stays with its world. The helpers are no world's since
//   21h2 (the owner's word): one helpers.json in the memory root that every world shares (helpersFile.ts).
// - The migration of an old per-server directory, at the first join on that server: it becomes the world's directory when it
//   holds nothing of a world (only tasks given before), or when this is the world it was written in; otherwise its open
//   tasks follow the agent and the rest is moved aside as `<host>-<port>.aside-<time>` with a note why. Nothing is deleted.
//   "Written in": every pool server ran the seed mcagent-eval until 21h (TEST_SEED; or MC_SEED where a user named one), and
//   a world that old enough: at least half the game time its agents worked there (the journals' worked seconds, 10 ticks each).
//
// - An owner's profile.md of a bot follows it into a world where it has none (the coordinator's word on 21h's question 2: it is
//   who the agent is, not knowledge of a world): from the world the bot was in last, else from the world the server had
//   before, else from the server's old directory moved aside (bringProfiles). A profile with text is never overwritten.
//
// The dashboard's settings.json, the spending ledger budget.json and (21h2) the helpers' helpers.json stay in the memory root.
// An eval run keeps its own fresh memory (src/eval/agents/brainAgent.ts), its helpers.json too, and never comes here.
import fs from "node:fs";
import path from "node:path";
import { hashedSeedOf, type WorldSeen } from "../../core/worldSeen";
import { TEST_SEED } from "../../server/pool";
import { TeamBoard, isOpenOnBoard, type BoardTask } from "../team/board";
import { TaskQueue, isOpen, type QueuedTask } from "../tasks/queue";
import { agentFileName } from "../tasks/store";
import { withFileLock, writeAtomic, writeTextAtomic } from "./files";
import { profileText } from "./markdown";
import { PROFILE_FILE, agentDirIn, agentDirName, worldDirName } from "./store";

/** The registry of known worlds and of each server's last one, in the memory root. */
export const WORLDS_FILE = "worlds.json";

/** One world the agents of this memory have been in. */
export interface WorldRecord {
  /** Its directory's name in the memory root. */
  key: string;
  /** The hashed seed its client was sent (16 hex digits), null when none came. */
  hashedSeed: string | null;
  firstSeen: string;
  lastSeen: string;
  /** The greatest age (game ticks) an agent saw in it; null when none came. */
  age: number | null;
  /** The servers (`<host>-<port>`) it was seen on. */
  servers: string[];
  /** The old per-server directory it took over at its first sight (the migration), if it did. */
  adopted?: string;
}

interface Registry {
  version: 1;
  worlds: WorldRecord[];
  /** Each server's last world: where the queue commands put a task before a bot joins. */
  servers: Record<string, { world: string; at: string }>;
  /** Each bot's last world (by its directory's name in lower case): where its owner's profile follows it from. */
  agents: Record<string, { world: string; at: string }>;
}

const emptyRegistry = (): Registry => ({ version: 1, worlds: [], servers: {}, agents: {} });
const objectOr = <T>(value: unknown): Record<string, T> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, T>) : {});

/** A server's name in the memory: `<host>-<port>`, the name its directory had before 21h. */
export function serverName(host: string, port: number): string {
  return worldDirName(`${host}-${port}`);
}

function registryFile(root: string): string {
  return path.join(root, WORLDS_FILE);
}

/** The registry as written (an empty one when there is none or it cannot be read; a damaged file is kept, renamed). */
export function readRegistry(root: string): Registry {
  const file = registryFile(root);
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return emptyRegistry();
  }
  try {
    const parsed = JSON.parse(text) as Partial<Registry> | null;
    if (parsed && Array.isArray(parsed.worlds)) return { version: 1, worlds: parsed.worlds, servers: objectOr(parsed.servers), agents: objectOr(parsed.agents) };
  } catch {
    // damaged: below
  }
  try {
    fs.renameSync(file, `${file}.damaged-${Date.now()}`);
  } catch {
    // another reader moved it first
  }
  return emptyRegistry();
}

function changeRegistry<T>(root: string, apply: (reg: Registry) => T): T {
  fs.mkdirSync(root, { recursive: true });
  const file = registryFile(root);
  return withFileLock(file, () => {
    const reg = readRegistry(root);
    const out = apply(reg);
    writeAtomic(file, reg);
    return out;
  });
}

/**
 * Where a server's tasks go before a bot has joined (the queue commands, a goal given at the start): the world it had last,
 * or with none known the server's own directory (an old one, or one that only holds tasks), which the first join sorts out.
 */
export function homeBeforeJoin(root: string, server: string): string {
  const last = readRegistry(root).servers[server]?.world;
  return last && worldDirName(last) === last ? last : server;
}

/**
 * How much younger than its record a world may read and still be that world: one minute of game time. Two agents of one world
 * read its age at their joins and note it while they play (noteWorldAge), each from its own last packet: the one that joins
 * may read an age a little under what the other noted a moment before.
 */
export const AGE_SLACK_TICKS = 1200;

/**
 * The known world this is, or null for a new one (pure): the hashed seed the same, seen on this server, and not younger than
 * it was last seen (AGE_SLACK_TICKS aside); the server's own last one first, else the one seen last.
 */
export function matchWorld(reg: Pick<Registry, "worlds" | "servers">, server: string, seen: WorldSeen): WorldRecord | null {
  const fits = reg.worlds.filter((w) => w.hashedSeed === seen.hashedSeed && w.servers.includes(server) && (seen.age === null || w.age === null || seen.age + AGE_SLACK_TICKS >= w.age));
  if (fits.length === 0) return null;
  const last = reg.servers[server]?.world;
  return fits.find((w) => w.key === last) ?? [...fits].sort((a, b) => b.lastSeen.localeCompare(a.lastSeen))[0]!;
}

/** A new world's key (pure): `world-<hashed seed>`, then `-2`, `-3`, ... past every key and directory name taken. */
export function newWorldKey(hashedSeed: string | null, taken: (key: string) => boolean): string {
  const base = `world-${hashedSeed ?? "unknown"}`;
  if (!taken(base)) return base;
  for (let n = 2; ; n++) if (!taken(`${base}-${n}`)) return `${base}-${n}`;
}

/** What only tasks are: the queues and the board (and their lock files), all a directory made by the queue commands holds. */
const TASK_FILE = /^(queue\..+\.json|board\.json)(\.lock)?$/;

/** Whether an old directory holds anything of a world (places, chests, notes, journals, plans, ...), not only tasks. */
export function holdsWorldMemory(dir: string): boolean {
  try {
    return fs.readdirSync(dir).some((name) => !TASK_FILE.test(name));
  } catch {
    return false;
  }
}

/** The seeds an old per-server directory can have been written in: the pool's seed until 21h (TEST_SEED), and MC_SEED where one is named. */
export function legacySeeds(env: NodeJS.ProcessEnv = process.env): string[] {
  return [...new Set([TEST_SEED, (env.MC_SEED ?? "").trim()].filter(Boolean))];
}

/** The game time an old directory's agents worked in its world at the least: per agent the journal's worked seconds, the most of them. */
export function workedSecondsIn(dir: string): number {
  let most = 0;
  let names: string[] = [];
  try {
    names = fs.readdirSync(dir).filter((n) => /^journal\..+\.json$/.test(n));
  } catch {
    return 0;
  }
  for (const name of names) {
    try {
      const entries = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")) as unknown;
      if (!Array.isArray(entries)) continue;
      const sum = entries.reduce((s: number, e) => s + (typeof (e as { workedSeconds?: unknown })?.workedSeconds === "number" ? (e as { workedSeconds: number }).workedSeconds : 0), 0);
      most = Math.max(most, sum);
    } catch {
      // a journal not read counts nothing
    }
  }
  return most;
}

/** Ticks per worked second an old world must have aged at the least: half the game's 20, for a server that lagged. */
export const LEGACY_TICKS_PER_SECOND = 10;

/**
 * Whether an old per-server directory was written in this world (pure but for reading the directory): its hashed seed is one
 * of the seeds the old directories were written in, and it is at least as old as its agents worked there.
 */
export function writtenIn(dir: string, seen: WorldSeen, seeds: readonly string[]): { yes: boolean; why: string } {
  const hashes = seeds.map((s) => hashedSeedOf(s)).filter((h): h is string => h !== null);
  if (seen.hashedSeed === null || !hashes.includes(seen.hashedSeed)) return { yes: false, why: `the world's hashed seed (${seen.hashedSeed ?? "none came"}) is not that of the seed the old memory was written in (${seeds.join(", ")})` };
  const worked = workedSecondsIn(dir);
  const least = worked * LEGACY_TICKS_PER_SECOND;
  if (seen.age === null) return { yes: false, why: "the world's age did not come, so it cannot be told from a world made new from the same seed" };
  if (seen.age < least) return { yes: false, why: `the world is ${seen.age} ticks old, younger than the ${worked} s its agents worked in the old one (${least} ticks at the least): a world made new from the same seed` };
  return { yes: true, why: `the seed's world, ${seen.age} ticks old (its agents worked ${worked} s there)` };
}

/** Which queues of a directory are sub-agents' (spawn.json): their tasks are parts of their parent's in that world, and stay. */
function subAgentsIn(dir: string): Set<string> {
  try {
    const file = JSON.parse(fs.readFileSync(path.join(dir, "spawn.json"), "utf8")) as { spawns?: Array<{ name?: unknown }> };
    return new Set((file.spawns ?? []).map((s) => (typeof s.name === "string" ? agentFileName(s.name).toLowerCase() : "")).filter(Boolean));
  } catch {
    return new Set();
  }
}

/** What followed the agent from one world's directory into another's. */
export interface Carried {
  /** Queue tasks, by agent. */
  tasks: Record<string, number>;
  /** Board tasks. */
  board: number;
  /** 21h3: open tasks (queues and board) that stayed in their world: begun or given there. Absent when none did. */
  stayed?: number;
}

/**
 * 21h3 (the owner, 2026-12-14: "but the task is always world-specific, isn't it?"; a bridge "where the player is standing",
 * begun in a singleplayer world opened at port 25565, went on in pool server 1's world at the same port): which open
 * tasks of a world follow the agent into another one. Only what was given for the next join and not for that world: a
 * task that never ran, that was not made of a player's words in the game, and that was added after an agent was last
 * seen in that world (`since`, the world's `lastSeen`, written every minute while an agent plays and at its end; null
 * when no record says). That is the case the carry exists for: `--add` and a `--goal` at the start are written before
 * the bot has joined, into the world the server had last, and the bot may join another one. Everything else is that
 * world's: it has places, a plan and words of there, and goes on when an agent is in that world again.
 */
export interface CarryRule {
  since: string | null;
}

const after = (at: string | undefined, since: string | null): boolean => since === null || (at !== undefined && Date.parse(at) > Date.parse(since));

/** A queue task given for the next join: waiting, never begun, no claim of the board's, no words of a player's. */
export function queueTaskFollows(t: QueuedTask, rule: CarryRule): boolean {
  return t.state === "waiting" && t.startedAt === undefined && !t.putAside && t.board === undefined && !t.said && after(t.addedAt, rule.since);
}

/** A board task given for the next join: open, never claimed, no part of another, not made of a line in the game's chat. */
export function boardTaskFollows(t: BoardTask, rule: CarryRule): boolean {
  return t.state === "open" && t.claimedBy === undefined && !t.parent && !t.source && !t.tried?.length && !t.freed?.length && after(t.postedAt, rule.since);
}

/**
 * Moves open tasks of `from` into `to`: the team board's (under the board's next ids), then each root agent's queue tasks
 * with their plan files (a board task named by its id here). Sub-agents' tasks stay. Nothing is deleted: a task is taken
 * out of one file and written into the other. With `rule` (21h3: a world the server had before) only the tasks given for
 * the next join go, and the rest is counted as stayed; without it (an old per-server directory that is moved aside, which
 * no agent comes back to) every open task goes, as since 21h.
 */
export function carryOpenTasks(from: string, to: string, now: () => Date = () => new Date(), rule: CarryRule | null = null): Carried {
  const carried: Carried = { tasks: {}, board: 0 };
  if (path.resolve(from) === path.resolve(to) || !fs.existsSync(from)) return carried;
  let stayed = 0;
  let ids = new Map<string, string>();
  if (fs.existsSync(path.join(from, "board.json"))) {
    const board = TeamBoard.at(from, now);
    const open = board.takeOpen(rule ? (t) => boardTaskFollows(t, rule) : undefined);
    if (rule) stayed += board.list().filter(isOpenOnBoard).length;
    if (open.length > 0) {
      ids = TeamBoard.at(to, now).bring(open);
      carried.board = open.length;
    }
  }
  const subs = subAgentsIn(from);
  for (const name of fs.readdirSync(from)) {
    const m = /^queue\.(.+)\.json$/.exec(name);
    if (!m || subs.has(m[1]!.toLowerCase())) continue;
    let agent = m[1]!;
    try {
      const said = (JSON.parse(fs.readFileSync(path.join(from, name), "utf8")) as { agent?: unknown }).agent;
      if (typeof said === "string" && agentFileName(said) === m[1]) agent = said;
    } catch {
      // the file's own name then
    }
    const source = TaskQueue.at(from, agent, now);
    const open = source.takeOpen(rule ? (t) => queueTaskFollows(t, rule) : undefined);
    if (rule) stayed += source.list().filter(isOpen).length;
    if (open.length === 0) continue;
    const brought = TaskQueue.at(to, agent, now).bring(open.map((t) => (t.board ? { ...t, board: ids.get(t.board) ?? t.board } : t)));
    // One the other world's queue has already (its id, or an open task of its goal) stays where it was.
    const left = open.filter((t) => !brought.some((b) => b.id === t.id));
    if (left.length > 0) source.bring(left);
    const plans = `plans.${agentFileName(agent)}`;
    for (const task of brought) {
      const plan = path.join(from, plans, `${task.id}.json`);
      const there = path.join(to, plans, `${task.id}.json`);
      if (!fs.existsSync(plan) || fs.existsSync(there)) continue;
      fs.mkdirSync(path.dirname(there), { recursive: true });
      fs.renameSync(plan, there);
    }
    if (brought.length > 0) carried.tasks[agent] = brought.length;
  }
  if (stayed > 0) carried.stayed = stayed;
  return carried;
}

/** What the join decided. */
export interface Entered {
  /** The world's key: its directory's name in the memory root, the `world` the stores open. */
  key: string;
  /** No agent of this memory had been in it before. */
  isNew: boolean;
  seen: WorldSeen;
  /** The world the server had last, when it was another one. */
  previous: string | null;
  /** The old per-server directory this world took over. */
  adopted: string | null;
  /** The old per-server directory moved aside (its new name), and why. */
  movedAside: { to: string; why: string } | null;
  /** The open tasks that followed the agent here, from where. */
  carried: Array<{ from: string } & Carried>;
}

const stampOf = (at: Date): string => at.toISOString().replace(/\.\d+Z$/, "").replace(/[-:]/g, "");

function asideName(root: string, server: string, at: Date): string {
  const base = `${server}.aside-${stampOf(at)}`;
  let name = base;
  for (let n = 2; fs.existsSync(path.join(root, name)); n++) name = `${base}-${n}`;
  return name;
}

const isDirectory = (dir: string): boolean => {
  try {
    return fs.lstatSync(dir).isDirectory();
  } catch {
    return false;
  }
};

/**
 * A bot of this memory joined `server` and saw `seen`: the world's key, its record kept, the server's pointer set to it, an
 * old per-server directory adopted or moved aside, and the open tasks of the world the server had before carried here. Under
 * the registry's lock, so two processes that join at once (a town's site managers) come to the same key.
 */
export function enterWorld(root: string, server: string, seen: WorldSeen, o: { now?: () => Date; seeds?: readonly string[] } = {}): Entered {
  const now = o.now ?? (() => new Date());
  const seeds = o.seeds ?? legacySeeds();
  return changeRegistry(root, (reg) => {
    const at = now();
    const iso = at.toISOString();
    const before = reg.servers[server]?.world ?? null;
    const known = matchWorld(reg, server, seen);
    const key = known?.key ?? newWorldKey(seen.hashedSeed, (k) => reg.worlds.some((w) => w.key === k) || fs.existsSync(path.join(root, k)));
    const dir = path.join(root, key);
    const entered: Entered = { key, isNew: !known, seen, previous: before && before !== key ? before : null, adopted: null, movedAside: null, carried: [] };
    // The old per-server directory: the world's own, or aside.
    const old = path.join(root, server);
    if (server !== key && isDirectory(old)) {
      const only = !holdsWorldMemory(old);
      const written = only ? { yes: true, why: "it holds only tasks" } : writtenIn(old, seen, seeds);
      if (!fs.existsSync(dir) && written.yes) {
        fs.renameSync(old, dir);
        entered.adopted = server;
      } else {
        const carried = carryOpenTasks(old, dir, now);
        if (carried.board > 0 || Object.keys(carried.tasks).length > 0) entered.carried.push({ from: server, ...carried });
        const why = fs.existsSync(dir) && written.yes ? `the world ${key} has a directory of its own already` : written.why;
        const to = asideName(root, server, at);
        fs.renameSync(old, path.join(root, to));
        const note = [
          `# The memory of ${server} before round 21h, moved aside`,
          "",
          `Until round 21h (docs/phases/21h.md) the agent's memory was kept per server. On ${iso} an agent joined ${server} and saw`,
          `the world ${key} (hashed seed ${seen.hashedSeed ?? "none came"}, ${seen.age ?? "no"} ticks old), not the one this was written in: ${why}.`,
          `Its open tasks went on in ${key}; everything else is here as it was. Nothing was deleted.`,
          ""
        ].join("\n");
        try {
          fs.writeFileSync(path.join(root, to, "MOVED-ASIDE.md"), note, { flag: "wx" });
        } catch {
          // the note is for a person; the move is what counts
        }
        entered.movedAside = { to, why };
      }
    }
    // The world the server had last: the tasks given since an agent was last seen in it follow the agent (21h3); what was
    // begun or given there stays there.
    if (entered.previous) {
      const since = reg.worlds.find((w) => w.key === entered.previous)?.lastSeen ?? null;
      const carried = carryOpenTasks(path.join(root, entered.previous), dir, now, { since });
      if (carried.board > 0 || Object.keys(carried.tasks).length > 0 || carried.stayed) entered.carried.push({ from: entered.previous, ...carried });
    }
    fs.mkdirSync(dir, { recursive: true });
    const record: WorldRecord = known ?? { key, hashedSeed: seen.hashedSeed, firstSeen: iso, lastSeen: iso, age: seen.age, servers: [], ...(entered.adopted ? { adopted: entered.adopted } : {}) };
    record.lastSeen = iso;
    if (seen.age !== null) record.age = Math.max(record.age ?? 0, seen.age);
    if (!record.servers.includes(server)) record.servers.push(server);
    if (!known) reg.worlds.push(record);
    reg.servers[server] = { world: key, at: iso };
    return entered;
  });
}

/** A profile.md with the owner's text in it: not missing, not only the template a store makes at its first opening. */
function holdsProfile(file: string): boolean {
  try {
    return profileText(fs.readFileSync(file, "utf8")) !== "";
  } catch {
    return false;
  }
}

/** A bot's profile that came along into a world, and from where. */
export interface BroughtProfile {
  bot: string;
  /** The directory (a world's key, or an old directory moved aside) it was copied from. */
  from: string;
}

/**
 * The joining bots' profiles brought into the world they joined, where they have none, and each bot's world noted as its last
 * one. A bot's profile.md is its owner's text about who it is, not knowledge of a world (the coordinator's word on 21h's
 * question 2): it is copied from the world the bot was in last, else from the world the server had before, else from the
 * server's old directory moved aside; the first of these with text. A profile with text is never overwritten; a file that holds
 * only the template (a store opened there before the owner wrote one elsewhere) counts as none. Under the registry's lock.
 */
export function bringProfiles(root: string, entered: Pick<Entered, "key" | "previous" | "movedAside">, bots: readonly string[], now: () => Date = () => new Date()): BroughtProfile[] {
  return changeRegistry(root, (reg) => {
    const brought: BroughtProfile[] = [];
    const iso = now().toISOString();
    const worldDir = path.join(root, entered.key);
    for (const bot of bots) {
      const id = agentDirName(bot).toLowerCase();
      const here = path.join(agentDirIn(worldDir, bot), PROFILE_FILE);
      if (!holdsProfile(here)) {
        const sources = [reg.agents[id]?.world, entered.previous, entered.movedAside?.to].filter((w): w is string => !!w && w !== entered.key);
        for (const from of [...new Set(sources)]) {
          const there = path.join(agentDirIn(path.join(root, from), bot), PROFILE_FILE);
          if (!holdsProfile(there)) continue;
          fs.mkdirSync(path.dirname(here), { recursive: true });
          writeTextAtomic(here, fs.readFileSync(there, "utf8"));
          brought.push({ bot, from });
          break;
        }
      }
      reg.agents[id] = { world: entered.key, at: iso };
    }
    return brought;
  });
}

/** The world's age as an agent sees it now, kept as its record's (only ever raised): a world remade from the same seed is younger. */
export function noteWorldAge(root: string, key: string, age: number | null, now: () => Date = () => new Date()): void {
  if (age === null || !fs.existsSync(registryFile(root))) return;
  changeRegistry(root, (reg) => {
    const record = reg.worlds.find((w) => w.key === key);
    if (!record) return;
    record.age = Math.max(record.age ?? 0, age);
    record.lastSeen = now().toISOString();
  });
}

/** One line for the console: which world, and what the join did. */
export function describeEntered(e: Entered, root: string): string {
  const parts = [`World ${e.key} (hashed seed ${e.seen.hashedSeed ?? "not sent"}, ${e.seen.age ?? "?"} ticks old), ${e.isNew ? "new to this memory" : "known"}: its memory in ${path.join(root, e.key)}.`];
  if (e.adopted) parts.push(`The old memory of ${e.adopted} was written in it and is its memory now.`);
  if (e.movedAside) parts.push(`The old memory of the server was not written in this world (${e.movedAside.why}): moved aside as ${path.join(root, e.movedAside.to)}.`);
  for (const c of e.carried) {
    const tasks = [...Object.entries(c.tasks).map(([agent, n]) => `${n} of ${agent}`), ...(c.board > 0 ? [`${c.board} on the team's board`] : [])];
    if (tasks.length > 0) parts.push(`Open tasks that came along from ${c.from}: ${tasks.join(", ")}.`);
    if (c.stayed) parts.push(`${c.stayed} open ${c.stayed === 1 ? "task" : "tasks"} begun or given in ${c.from} stayed there and ${c.stayed === 1 ? "goes" : "go"} on when an agent is in that world again.`);
  }
  return parts.join(" ");
}

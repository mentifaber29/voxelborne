import { spawn as spawnProcess, type ChildProcess } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { managerGoal } from "../../build/townTools";

/**
 * A town's site managers as processes (round ct3; the design is docs/plans/town-districts.md).
 *
 * The owner, 2026-11-30: every site manager is "basically a whole agent node process of its own ... not
 * the site managers sharing anything, but each with entirely its own sub-agents". So a manager is
 * not a member of the first agent's hive: it is `npm run agent` once more, with its own bot, hive,
 * pool of sub-agents (BRAIN_MAX_AGENTS is each manager's), worker processes (mp1), model client and
 * dashboard service. The managers share one thing, the build planner, which gives the districts
 * out, carries their messages and passes on the questions about a district's ground. That is all a
 * manager needs to reach, so one started by hand in another terminal, or later on another machine,
 * does the same work: its whole task is one sentence (managerGoal).
 *
 * This module is the convenience for one machine: the agent that asked for the town starts the
 * other managers as child processes of the same command, deals out what must not collide (names,
 * cores), and ends them when it ends. In the box that is the same container, as mp1's workers are;
 * no container starts another.
 *
 * What a child is told through its environment and what it finds out itself:
 * - `--beside`: it takes no lock of the server but a seat beside the agent that holds it.
 * - TOWN_STARTED_BY: the starter's pid. When that process is gone without a word, the child ends in
 *   order (out of the game, its builders' things into the chests): no manager plays on alone that a
 *   person did not start.
 * - Its district: from the planner, by its first plan_district.
 */

/** The starter's pid in a manager's environment: the process whose end is this one's end too. */
export const STARTED_BY_ENV = "BRAIN_TOWN_STARTED_BY";

/** BRAIN_TOWN_MANAGERS: the site managers that build at the same time, the first one included. */
export const DEFAULT_TOWN_MANAGERS = 2;

export function townManagersSetting(env: NodeJS.ProcessEnv = process.env): number {
  const raw = (env.BRAIN_TOWN_MANAGERS ?? "").trim();
  if (!raw) return DEFAULT_TOWN_MANAGERS;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 16) throw new Error(`BRAIN_TOWN_MANAGERS is a whole number from 1 to 16, not ${JSON.stringify(env.BRAIN_TOWN_MANAGERS)}`);
  return n;
}

const PLAYER_NAME = /^[A-Za-z0-9_]{3,16}$/;

/**
 * The other managers' names: BRAIN_TOWN_MANAGER_NAMES in order ("Emma, Leo"), then `<first>_m<n>`,
 * cut so that the whole name is a player's (16 characters). Never the first manager's own, and
 * never a name of BRAIN_AGENT_NAMES: the first manager's hive read that list before any town was
 * planned and may give any of its names to a builder, and two players of one name cannot be in
 * the game.
 */
export function managerNames(first: string, count: number, env: NodeJS.ProcessEnv = process.env): string[] {
  const given = (env.BRAIN_TOWN_MANAGER_NAMES ?? "").split(",").map((n) => n.trim()).filter(Boolean);
  for (const name of given) if (!PLAYER_NAME.test(name)) throw new Error(`BRAIN_TOWN_MANAGER_NAMES: "${name}" is no player name (3 to 16 letters, digits or _)`);
  const out: string[] = [];
  const taken = new Set([first.toLowerCase(), ...(env.BRAIN_AGENT_NAMES ?? "").split(",").map((n) => n.trim().toLowerCase()).filter(Boolean)]);
  const add = (name: string): void => {
    if (out.length >= count || taken.has(name.toLowerCase())) return;
    taken.add(name.toLowerCase());
    out.push(name);
  };
  for (const name of given) add(name);
  for (let n = 1; out.length < count && n < 100; n++) {
    const tail = `_m${n}`;
    add(`${first.slice(0, 16 - tail.length)}${tail}`);
  }
  return out;
}

/**
 * How many other managers are started: what was asked for (the owner's number, else
 * BRAIN_TOWN_MANAGERS), no more than there are districts, and no more than the server has places
 * for, each manager with its whole pool. `why` says what cut the number, for the tool's answer.
 */
export function howManyOthers(o: { asked: number | null; setting: number; districts: number; maxAgents: number; places: { max: number; online: number } | null }): { others: number; why: string | null } {
  const wanted = Math.max(1, o.asked ?? o.setting);
  let others = Math.min(wanted, o.districts) - 1;
  let why: string | null = null;
  if (wanted > o.districts && o.districts >= 1) why = `the town has ${o.districts} district${o.districts === 1 ? "" : "s"}`;
  if (o.places && others > 0) {
    // The first manager's own builders are still to join: its pool is counted too.
    const free = o.places.max - o.places.online - Math.max(0, o.maxAgents - 1);
    const fit = Math.max(0, Math.floor(free / Math.max(1, o.maxAgents)));
    if (fit < others) {
      others = fit;
      why = `the server takes ${o.places.max} players and each site manager needs ${o.maxAgents} places for itself and its builders (MC_MAX_PLAYERS)`;
    }
  }
  return { others: Math.max(0, others), why };
}

/**
 * BRAIN_AGENT_NAMES dealt out: every bot on the server needs a name of its own, and every manager's
 * hive deals its list from the start. The first manager keeps the first `perManager` names (its
 * hive read the whole list before any town was planned, and never has more sub-agents at once);
 * manager `index` (1 for the first one started) gets the next slice. Past the end of the list a
 * manager's builders are `<manager>_s<n>`, which is unique by the manager's name.
 */
export function dealNames(all: readonly string[], managers: readonly string[], perManager: number, index: number): string[] {
  const free = all.filter((n) => !managers.some((m) => m.toLowerCase() === n.toLowerCase()));
  return free.slice(index * perManager, (index + 1) * perManager);
}

export interface ManagerChild {
  name: string;
  /** The command that is this manager: by default this process's own node with its loader and the agent's CLI. */
  file: string;
  args: string[];
  env: NodeJS.ProcessEnv;
}

export interface TownManagersOptions {
  /** The first manager's name (the agent that asked for the town). */
  first: string;
  env?: NodeJS.ProcessEnv;
  /** Each manager's pool (BRAIN_MAX_AGENTS as this process reads it), and whether sub-agents are on. */
  maxAgents: number;
  /** Settings this process got by flags, which a child gets by its environment (BRAIN_OWNERS, MC_PERCEPTION, ...). */
  inherit?: Record<string, string>;
  /** The server's places: what its login said and who is online now; null when not known. */
  places?: () => { max: number; online: number } | null;
  /**
   * ct12: the names of the players on the server now. A manager that is in the game and was not
   * started here (by a person, or by this process before it was started again) is at work already:
   * a second process under its name would throw its bot out of the game.
   */
  online?: () => readonly string[];
  say: (line: string) => void;
  /** For tests: the command for a manager instead of the agent's CLI. */
  command?: (child: ManagerChild) => { file: string; args: string[] };
  /** How long a manager has to leave in order before it is killed. Default 25 s. */
  graceMs?: number;
  /** How often a manager that ended badly is started again. Default 3. */
  restarts?: number;
  /** How long after a bad end it is started again. Default 5 s. */
  restartAfterMs?: number;
  cores?: number;
}

interface Running {
  child: ManagerChild;
  process: ChildProcess;
  restarts: number;
  ended: Promise<void>;
}

/** The other site managers of the towns this process asked for: started, watched, ended. */
export class TownManagers {
  private readonly running = new Map<string, Running>();
  private stopping = false;

  constructor(private readonly options: TownManagersOptions) {}

  get names(): string[] {
    return [...this.running.keys()];
  }

  /**
   * Starts the managers a town needs beside the first one, those not running already. Returns the
   * sentence for plan_town's answer.
   */
  async start(town: { id: string; name: string; districts: number }, asked: number | null): Promise<string> {
    const env = this.options.env ?? process.env;
    const { others, why } = howManyOthers({ asked, setting: townManagersSetting(env), districts: town.districts, maxAgents: this.options.maxAgents, places: this.options.places?.() ?? null });
    const cut = why ? ` (${why})` : "";
    if (others === 0) return `No other site manager is started here${cut}: the districts are built one after the other, or by site managers started elsewhere with the task "${managerGoal(town)}"`;
    const names = managerNames(this.options.first, others, env);
    const all = [this.options.first, ...names];
    const fresh: string[] = [];
    const inGame = new Set((this.options.online?.() ?? []).map((n) => n.toLowerCase()));
    for (const [i, name] of names.entries()) {
      if (this.running.has(name)) continue;
      if (inGame.has(name.toLowerCase())) {
        this.options.say(`site manager ${name}: in the game already, not started here`);
        continue;
      }
      this.launch(this.child(name, i + 1, all, town, env), 0);
      fresh.push(name);
    }
    const now = names.length === 1 ? `A site manager of its own is ${fresh.length > 0 ? "started" : "at work"} for the other district${town.districts > 2 ? "s" : ""}: ${names[0]}` : `Site managers of their own are ${fresh.length > 0 ? "started" : "at work"} for the other districts: ${names.join(", ")}`;
    return `${now}${cut}. Each joins the game as a new player, takes the next district without a manager and builds it with its own builders; message_manager reaches them.`;
  }

  /** What one manager is started with. */
  child(name: string, index: number, all: readonly string[], town: { id: string; name: string }, env: NodeJS.ProcessEnv = this.options.env ?? process.env): ManagerChild {
    const mates = all.filter((n) => n.toLowerCase() !== name.toLowerCase());
    const cores = this.options.cores ?? os.availableParallelism();
    const given = (env.BRAIN_AGENT_NAMES ?? "").split(",").map((n) => n.trim()).filter(Boolean);
    const childEnv: NodeJS.ProcessEnv = { ...env, ...(this.options.inherit ?? {}) };
    // What is this process's own and not a child's: its bot, its dashboard's port (a child finds
    // the next free one and is listed on the same page through the registry), its world API.
    for (const key of ["MC_USERNAME", "AGENT_WORLD_API_PORT", "BRAIN_TOWN_MANAGER_NAMES"]) delete childEnv[key];
    // A port of its own: without the variable a child finds the next free one. "off" stays off.
    if ((childEnv.CONTROL_PORT ?? "").trim().toLowerCase() !== "off") delete childEnv.CONTROL_PORT;
    childEnv[STARTED_BY_ENV] = String(process.pid);
    // A manager started here starts none itself: the town is the first one's.
    childEnv.BRAIN_TOWN_MANAGERS = "1";
    childEnv.BRAIN_MULTIAGENT = "on";
    childEnv.BRAIN_MAX_AGENTS = String(this.options.maxAgents);
    const names = dealNames(given, all, Math.max(1, this.options.maxAgents - 1), index);
    // Set even when none is left for it: an unset list is the default names (src/brain/spawn/settings.ts),
    // which another manager's builders have; empty, its builders are `<manager>_s<n>`.
    childEnv.BRAIN_AGENT_NAMES = names.join(",");
    // The machine's cores among the managers' teams (each team's own workers, mp1), one left for the rest.
    childEnv.BRAIN_MAX_PROCESSES = String(Math.max(1, Math.floor((cores - 1) / all.length)));
    const args = ["--bot", name, "--beside", "--until-empty", "--multiagent", "--goal", managerGoal(town), ...mates.flatMap((m) => ["--teammate", m])];
    const child: ManagerChild = { name, file: process.execPath, args: [...process.execArgv, path.join(__dirname, "..", `cli${path.extname(__filename)}`), ...args], env: childEnv };
    const other = this.options.command?.(child);
    return other ? { ...child, ...other } : child;
  }

  private launch(child: ManagerChild, restarts: number): void {
    const proc = spawnProcess(child.file, child.args, { env: child.env, stdio: ["ignore", "inherit", "inherit"] });
    this.options.say(`site manager ${child.name}: process ${proc.pid ?? "?"} started${restarts > 0 ? ` again (${restarts} of ${this.options.restarts ?? 3})` : ""}`);
    const ended = new Promise<void>((resolve) => {
      proc.once("error", (error) => {
        this.options.say(`site manager ${child.name}: could not be started: ${error.message}`);
        this.running.delete(child.name);
        resolve();
      });
      proc.once("exit", (code, signal) => {
        const now = this.running.get(child.name);
        if (now?.process !== proc) return resolve();
        this.running.delete(child.name);
        const bad = code !== 0 && !this.stopping;
        this.options.say(`site manager ${child.name}: its process ended${code === 0 ? " (its work is done)" : ` (${signal ?? `code ${code}`})`}`);
        if (bad && restarts < (this.options.restarts ?? 3)) {
          // Its queue has its task as running: the same command goes on with it (its district is its own at the planner).
          const timer = setTimeout(() => {
            if (!this.stopping) this.launch(child, restarts + 1);
          }, this.options.restartAfterMs ?? 5_000);
          timer.unref?.();
        }
        resolve();
      });
    });
    this.running.set(child.name, { child, process: proc, restarts, ended });
  }

  /**
   * Waits for the managers started here to end by themselves: this process's own task ended and
   * theirs go on (a manager ends when the town has no district left for it). Its bot has left; the
   * process stays as their starter, and an interrupt still ends them all in order (stop).
   */
  async finished(): Promise<void> {
    while (this.running.size > 0 && !this.stopping) {
      await Promise.race([...this.running.values()].map((r) => r.ended));
      // One that ended badly is started again after a moment: look again then.
      await new Promise((resolve) => setTimeout(resolve, (this.options.restartAfterMs ?? 5_000) + 200));
    }
  }

  /** Ends every manager started here: an interrupt (tasks stopped, things into the chests, out of the game), then a kill for what is left. */
  async stop(): Promise<void> {
    this.stopping = true;
    const all = [...this.running.values()];
    for (const r of all) r.process.kill("SIGINT");
    const grace = this.options.graceMs ?? 25_000;
    await Promise.all(
      all.map(async (r) => {
        let timer: NodeJS.Timeout | null = null;
        const late = new Promise<"late">((resolve) => {
          timer = setTimeout(() => resolve("late"), grace);
        });
        const how = await Promise.race([r.ended.then(() => "ended" as const), late]);
        if (timer) clearTimeout(timer);
        if (how === "late") {
          this.options.say(`site manager ${r.child.name}: still there after ${Math.round(grace / 1000)} s, ended by force`);
          r.process.kill("SIGKILL");
          await r.ended;
        }
      })
    );
    this.running.clear();
  }
}

/**
 * The lifeline of a manager that another process started: when the starter is gone, `gone` is
 * called once (the manager then ends in order, as on an interrupt). Returns how to stop watching.
 */
export function watchStarter(env: NodeJS.ProcessEnv, gone: () => void, everyMs = 2_000, alive: (pid: number) => boolean = isAlive): () => void {
  const pid = Number((env[STARTED_BY_ENV] ?? "").trim());
  if (!Number.isInteger(pid) || pid <= 1) return () => undefined;
  const timer = setInterval(() => {
    if (alive(pid)) return;
    clearInterval(timer);
    gone();
  }, everyMs);
  timer.unref?.();
  return () => clearInterval(timer);
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

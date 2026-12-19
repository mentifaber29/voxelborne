import mineflayer, { type Bot, type BotOptions } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import { evaluate, matchesName, type Condition } from "../../core/conditions";
import { countInventory, type GameFacts, type Vec3Like, type WorldState } from "../../core/worldState";
import { setupNavigation } from "../../body/nav";
import { parseChat } from "../../body/talk";
import type { RconClient } from "../../server/rcon";
import type { EvalConfig } from "../config";

/**
 * A scripted second player for the eval: it joins the agent's server, stands near the agent, says
 * lines to it at times or once something happened, walks when told, and reads what the agent says
 * back. Its own view (what it carries, where it is, what it read) is what chat scenarios succeed on.
 */

export interface PlayerStep {
  /** Seconds after the step before ended (for the first: after the agent started). Default 0. */
  afterSeconds?: number;
  /** Then waits until the player read a line from the agent, after the step before, matching this regular expression (no case). */
  afterHeard?: string;
  /** Then waits until this holds on the agent's state (as a success condition is checked). */
  when?: Condition;
  /** What the player says to the agent. "{bot}" is the first agent's name, "{mate}" its first teammate's, "{mate2}" the next. */
  say?: string;
  /** In a whisper (the default) or in public chat. */
  whisper?: boolean;
  /** In a team: whom it whispers (0 the first agent, 1 its first teammate, ...). Default 0. */
  to?: number;
  /** Walks this far from where it stands, at walking speed. */
  walk?: { dx: number; dz: number };
  /** mount1: gets into or onto the nearest entity whose name matches this ("*" wildcard, e.g. "*_boat"), as a player does: walks up to it and clicks it. */
  board?: string;
  /** A wait that does not come is given up after this many seconds and the script goes on. Default 300. */
  timeoutSeconds?: number;
}

export interface PlayerSpec {
  /** Its name on the server, 3 to 16 letters, digits or _. */
  name: string;
  /** Whether the agent is told that this player is an owner. */
  owner: boolean;
  /** Where it stands at the start, from the bot's origin. Default 4 blocks east. */
  at?: { dx: number; dz: number };
  give?: Array<{ item: string; count: number }>;
  /** Walks over items lying within 5 blocks and picks them up, as a person given something does. Default true. */
  picksUp?: boolean;
  script: PlayerStep[];
}

export interface PlayerRun {
  bot: Bot;
  /** The facts for success conditions: where it is, what it carries and read, how far its script is. */
  facts(): NonNullable<GameFacts["player"]>;
  /** Runs one step of the script when it is due; call it on every poll of the runner. */
  tick(agentState: WorldState, seconds: number): void;
  done(): boolean;
  stop(): Promise<void>;
}

type Trace = (type: string, data: Record<string, unknown>) => void;

function connect(config: EvalConfig, username: string): Promise<Bot> {
  return new Promise((resolve, reject) => {
    const options: BotOptions = { host: config.mcHost, port: config.mcPort, username, auth: "offline" };
    if (config.mcVersion !== "auto") options.version = config.mcVersion;
    const bot = mineflayer.createBot(options);
    const timer = setTimeout(() => {
      bot.end();
      reject(new Error(`the scripted player ${username} did not spawn within 30 s`));
    }, 30000);
    bot.once("spawn", () => {
      clearTimeout(timer);
      resolve(bot);
    });
    bot.once("kicked", (reason) => {
      clearTimeout(timer);
      reject(new Error(`the scripted player was kicked while joining: ${JSON.stringify(reason)}`));
    });
    bot.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

/** Fills in the agents' names: {bot} the first, {mate} its first teammate, {mate2} the second. */
export function fillNames(text: string, agents: readonly string[]): string {
  return text.replaceAll("{bot}", agents[0] ?? "").replace(/\{mate(\d*)\}/g, (_, n: string) => agents[n ? Number(n) : 1] ?? "");
}

/** Joins, stands beside the agent's start, and is ready to play its script. In a team it hears every agent of it. */
export async function startPlayer(spec: PlayerSpec, config: EvalConfig, rcon: RconClient, agentNames: string | readonly string[], origin: Vec3Like, trace: Trace): Promise<PlayerRun> {
  const agents = typeof agentNames === "string" ? [agentNames] : [...agentNames];
  const agentName = agents[0];
  const bot = await connect(config, spec.name);
  bot.on("error", (error) => trace("player_error", { error: String(error) }));
  setupNavigation(bot);
  // It walks as a person does, not at a sprint, and goes round rather than digging through.
  const movements = bot.pathfinder.movements;
  movements.allowSprinting = false;
  movements.canDig = false;
  const name = bot.username;
  const at = spec.at ?? { dx: 4, dz: 0 };
  const commands = [
    `gamemode survival ${name}`,
    `clear ${name}`,
    // It plays a person standing by, not a fighter: nothing kills it during a run.
    `effect give ${name} minecraft:resistance infinite 4 true`,
    `effect give ${name} minecraft:regeneration infinite 2 true`,
    `effect give ${name} minecraft:saturation infinite 0 true`,
    `execute in minecraft:overworld positioned ${origin.x + at.dx} ${origin.y + 8} ${origin.z + at.dz} positioned over motion_blocking_no_leaves run tp ${name} ~ ~ ~`,
    ...(spec.give ?? []).map((g) => `give ${name} minecraft:${g.item} ${g.count}`)
  ];
  for (const command of commands) trace("player_rcon", { command, out: await rcon.send(command) });
  const heard: Array<{ text: string; step: number; botAt: Vec3Like | null; from: string }> = [];
  bot.on("messagestr", (text: string, position: string) => {
    if (position !== "chat") return;
    const line = parseChat(String(text));
    if (!line || !agents.includes(line.from)) return;
    // Where the player sees the agent as it reads the line: an answer to "where are you" is checked against it.
    const seen = bot.players[line.from]?.entity?.position;
    const botAt = seen ? { x: seen.x, y: seen.y, z: seen.z } : null;
    heard.push({ text: line.text, step, botAt, from: line.from });
    trace("player_heard", { from: line.from, text: line.text, whisper: line.whisper, step, botAt });
  });

  let step = 0;
  /** When the step before ended, and how many lines had been read by then. */
  let stepStart = { at: Date.now(), heardCount: 0 };
  let acting = false;
  let stopped = false;
  /** Item entities it walked to once already. */
  const triedItems = new Set<number>();
  const script = spec.script;

  const perform = async (s: PlayerStep): Promise<void> => {
    if (s.say) {
      const text = fillNames(s.say, agents);
      const to = agents[s.to ?? 0] ?? agentName;
      if (s.whisper === false) bot.chat(text);
      else bot.whisper(to, text);
      trace("player_said", { text, whisper: s.whisper !== false, ...(s.whisper === false ? {} : { to }) });
    }
    if (s.walk) {
      const p = bot.entity.position;
      const goal = new goals.GoalNearXZ(p.x + s.walk.dx, p.z + s.walk.dz, 1);
      trace("player_walk", { from: { x: Math.round(p.x), y: Math.round(p.y), z: Math.round(p.z) }, by: s.walk });
      try {
        await Promise.race([bot.pathfinder.goto(goal), new Promise((resolve) => setTimeout(resolve, 60000))]);
      } catch (error) {
        trace("player_walk_error", { error: String(error) });
      } finally {
        bot.pathfinder.setGoal(null);
      }
    }
    if (s.board) {
      const what = s.board;
      const far = (e: { position: { distanceTo(p: unknown): number } }): number => e.position.distanceTo(bot.entity.position);
      const target = Object.values(bot.entities)
        .filter((e) => e !== bot.entity && matchesName(what, e.name ?? ""))
        .sort((a, b) => far(a) - far(b))[0];
      trace("player_board", { what, found: target ? { name: target.name, id: target.id, distance: Math.round(far(target) * 10) / 10 } : null });
      if (target) {
        try {
          await Promise.race([bot.pathfinder.goto(new goals.GoalNear(target.position.x, target.position.y, target.position.z, 2)), new Promise((resolve) => setTimeout(resolve, 20000))]);
        } catch (error) {
          trace("player_walk_error", { error: String(error) });
        } finally {
          bot.pathfinder.setGoal(null);
        }
        await bot.lookAt(target.position.offset(0, 0.3, 0), true);
        // The click of a player's hand on it: interact at, then interact.
        bot._client.write("use_entity", { target: target.id, mouse: 2, x: 0, y: 0.3, z: 0, hand: 0, sneaking: false });
        bot._client.write("use_entity", { target: target.id, mouse: 0, hand: 0, sneaking: false });
        await new Promise((resolve) => setTimeout(resolve, 800));
        trace("player_boarded", { what, on: (bot as unknown as { vehicle?: { name?: string } | null }).vehicle?.name ?? null });
      }
    }
  };

  return {
    bot,
    facts: () => ({
      name,
      position: bot.entity ? { x: bot.entity.position.x, y: bot.entity.position.y, z: bot.entity.position.z } : null,
      inventory: countInventory(bot.inventory.slots),
      heard: [...heard],
      step,
      scriptDone: step >= script.length
    }),
    tick: (agentState, seconds) => {
      if (stopped || acting) return;
      // As a person does: items thrown at it that lie close by are walked over and picked up, each
      // tried once (an item up in the leaves of a tree the agent felled is not reachable: retrying
      // it held w18 run 3's script back for 330 s).
      const near = spec.picksUp === false ? undefined : Object.values(bot.entities).find((e) => e.name === "item" && !triedItems.has(e.id) && e.position.distanceTo(bot.entity.position) <= 5 && e.position.distanceTo(bot.entity.position) > 1);
      if (near) {
        triedItems.add(near.id);
        acting = true;
        trace("player_pick_up", { at: { x: Math.round(near.position.x), y: Math.round(near.position.y), z: Math.round(near.position.z) } });
        Promise.race([bot.pathfinder.goto(new goals.GoalNear(near.position.x, near.position.y, near.position.z, 0.5)), new Promise((resolve) => setTimeout(resolve, 8000))])
          .catch(() => undefined)
          .finally(() => {
            bot.pathfinder.setGoal(null);
            acting = false;
          });
        return;
      }
      if (step >= script.length) return;
      const s = script[step];
      const waited = (Date.now() - stepStart.at) / 1000;
      const giveUp = waited >= (s.timeoutSeconds ?? 300);
      if (step === 0 && seconds < (s.afterSeconds ?? 0)) return;
      if (step > 0 && waited < (s.afterSeconds ?? 0)) return;
      if (!giveUp && s.afterHeard) {
        const pattern = new RegExp(s.afterHeard, "i");
        if (!heard.slice(stepStart.heardCount).some((l) => pattern.test(l.text))) return;
      }
      if (!giveUp && s.when && !evaluate(s.when, agentState).ok) return;
      acting = true;
      trace("player_step", { step, ...(giveUp ? { gaveUpWaiting: true } : {}), say: s.say ?? null, walk: s.walk ?? null, ...(s.board ? { board: s.board } : {}) });
      perform(s).finally(() => {
        acting = false;
        step += 1;
        stepStart = { at: Date.now(), heardCount: heard.length };
      });
    },
    done: () => step >= script.length && !acting,
    stop: async () => {
      stopped = true;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 3000);
        bot.once("end", () => {
          clearTimeout(timer);
          resolve();
        });
        try {
          bot.quit();
        } catch {
          clearTimeout(timer);
          resolve();
        }
      });
    }
  };
}

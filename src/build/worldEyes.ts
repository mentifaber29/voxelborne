import type { Bot } from "mineflayer";
import type { BlockData } from "./blockData";
import { PlannerClient } from "./planner";
import { botWorldReader, type WorldApiAnswerer, type WorldReader } from "./worldApi";

/**
 * The eyes of a town's district (round ct2): the planner's questions about a district's ground,
 * fetched and answered by the process of the site manager that holds it.
 *
 * A settlement's ground is read through one world API at one address, served from the root agent's
 * bot (packageTools.ts, AGENT_WORLD_API_PORT): the planner calls the agent. A town's districts lie
 * hundreds of blocks apart, each with a manager's process of its own, and those processes may run in
 * the box, on a second PC or on a VM (the owner, 2026-11-30: later a manager per machine, all on
 * one server). So for a district the direction turns round: the planner leaves its question (the
 * world API's own request) under the district's channel, and this loop fetches it, answers it with
 * the same code that serves the world API (worldApiAnswerer), and posts the answer. No port is
 * opened here and the planner needs no address of an agent.
 *
 * A question the loop cannot answer (ground no bot of this process has loaded) is answered with the
 * world API's own refusal, which the planner takes as "wait" (ct1): the plot stays queued.
 *
 * eyes1 (docs/phases/eyes1.md): since then a settlement an agent asks for by itself is read the same
 * way, under a channel of that agent (agentChannel; packageTools.ts). Before, the planner read every
 * such settlement through its one world API, which only the first agent with the port served: a second
 * agent that built had its ground read from the first one's bot, wherever that stood, in whatever world.
 */
export interface WorldEyes {
  readonly channel: string;
  /** Questions answered so far, by path. */
  readonly answered: Readonly<Record<string, number>>;
  stop(): void;
}

export interface WorldEyesOptions {
  planner: PlannerClient;
  /** The channel at the planner: a district's ("<town id>:<district key>"), or an agent's own (agentChannel, eyes1). */
  channel: string;
  /** The agent that looks (the manager's name), for the planner's notes. */
  agent: string;
  answerer: WorldApiAnswerer;
  log?: (event: Record<string, unknown>) => void;
  /** How long one fetch waits at the planner for a question. Default 20 s (under the client's 30 s). */
  waitSeconds?: number;
  /** After a fetch that failed (the planner down). Default 3 s. */
  retryMs?: number;
}

interface Question {
  id: string;
  method: string;
  path: string;
  payload: Record<string, unknown>;
}

/** eyes1: how the channel of a settlement an agent asked for by itself begins (the planner's AGENT_CHANNEL). */
export const AGENT_CHANNEL = "agent:";

/** What the planner takes as a channel's name (its CreateSettlement.world_channel): these characters, 160 at most. */
const channelPart = (text: string): string => text.replace(/[^A-Za-z0-9_.-]/g, "_");

/**
 * eyes1: the channel an agent's own settlements are read under: `agent:<name>@<world>`, the world by the name the
 * process's memory has for it (eyes1b: `world-<hashed seed>`, `-2` for a second world of that seed; where a process
 * keeps no memory by world, the login's hashed seed: src/core/worldSeen.ts); `agent:<name>` while nothing says (a bot
 * nobody watched). The world is in the name so that the same agent in another world answers nothing for a
 * settlement of the first one, and so that an agent tells whose world a settlement at the planner is.
 */
export function agentChannel(agent: string, world: string | null): string {
  const name = channelPart(agent).slice(0, 64) || "agent";
  return world ? `${AGENT_CHANNEL}${name}@${channelPart(world).slice(0, 64)}` : `${AGENT_CHANNEL}${name}`;
}

/** The world an agent's channel names, or null: a channel of another kind (a district's), or one with no world in it. */
export function worldOfChannel(channel: string): string | null {
  if (!channel.startsWith(AGENT_CHANNEL)) return null;
  const at = channel.lastIndexOf("@");
  return at > AGENT_CHANNEL.length && at < channel.length - 1 ? channel.slice(at + 1) : null;
}

export function startWorldEyes(options: WorldEyesOptions): WorldEyes {
  const { planner, channel, agent, answerer } = options;
  const stopping = new AbortController();
  const answered: Record<string, number> = {};
  const wait = Math.max(0, options.waitSeconds ?? 20);

  const loop = async (): Promise<void> => {
    while (!stopping.signal.aborted) {
      let question: Question | null = null;
      try {
        const route = `/world-relay/${encodeURIComponent(channel)}/next?agent=${encodeURIComponent(agent)}&wait=${wait}`;
        question = (await planner.call<{ question: Question | null }>("GET", route, "fetching the planner's question about the ground", undefined, stopping.signal)).question;
      } catch {
        if (stopping.signal.aborted) return;
        // The planner is down or busy: it asks again when it is back.
        await pause(options.retryMs ?? 3_000, stopping.signal);
        continue;
      }
      if (!question) continue;
      const started = Date.now();
      const answer = await answerer.answer(question.method, question.path, question.payload ?? {});
      answered[question.path] = (answered[question.path] ?? 0) + 1;
      options.log?.({ type: "world_eyes_answer", channel, path: question.path, status: answer.status, ms: Date.now() - started });
      // ct4: sent twice at most. The first try can go out on a connection the planner closed while
      // the answer was made (run ct4-1: "fetch failed", and the town was planned without its ground);
      // the second opens a new one. An answer is its question's, so sending it again does no harm.
      for (let attempt = 1; attempt <= 2 && !stopping.signal.aborted; attempt++) {
        try {
          const sent = await planner.call<{ taken?: boolean }>("POST", `/world-relay/answers/${encodeURIComponent(question.id)}`, "answering the planner's question about the ground", { status: answer.status, body: answer.body });
          // An answer nobody waited for any more is said, not dropped in silence.
          if (sent?.taken === false) options.log?.({ type: "world_eyes_lost", channel, path: question.path, why: "the planner no longer waited for it", ms: Date.now() - started });
          break;
        } catch (error) {
          // After the second try the planner's question times out and it asks again.
          options.log?.({ type: "world_eyes_lost", channel, path: question.path, attempt, why: error instanceof Error ? error.message : String(error) });
        }
      }
    }
  };
  void loop();
  return { channel, answered, stop: () => stopping.abort() };
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(done, ms);
    timer.unref?.();
    function done(): void {
      signal.removeEventListener("abort", done);
      clearTimeout(timer);
      resolve();
    }
    signal.addEventListener("abort", done, { once: true });
  });
}

/**
 * ct3: the bots of this process that lend their loaded chunks to a site manager's eyes: its
 * builders that joined in its own process (src/brain/spawn/cliHive.ts). With them a district's
 * ground is still read while the manager itself has walked off; a builder in a worker process
 * lends none yet (its chunks are another process's memory).
 */
const LENT = new Map<Bot, WorldReader | null>();

/** A bot's chunks for the eyes, until it leaves the game. */
export function lendEyes(bot: Bot): void {
  if (LENT.has(bot)) return;
  LENT.set(bot, null);
  bot.once("end", () => {
    LENT.delete(bot);
  });
}

/** The lent bots as readers (made once each). */
export function lentEyes(data: BlockData): WorldReader[] {
  const out: WorldReader[] = [];
  for (const [bot, reader] of LENT) {
    const made = reader ?? botWorldReader(bot, data);
    if (!reader) LENT.set(bot, made);
    out.push(made);
  }
  return out;
}

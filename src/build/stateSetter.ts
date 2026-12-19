import type { Bot } from "mineflayer";
import type { Vec3Like } from "../core/worldState";
import { RconClient } from "../server/rcon";
import { poolServer, serverForGamePort } from "../server/pool";
import { relayPort } from "../server/rconRelay";
import type { BlockState } from "./blockState";

/**
 * The owner's rule of 2026-11-18 evening (after w5b's settlement run, where roof stairs and a door
 * found "no spot to stand on"): a block with states is placed with a plain click, like any other
 * block, from any side and with any look, its item used up as usual; then that one cell is set to
 * exactly the state the schematic wants, by a server command. Looking and clicking so that the game
 * gives the state (src/build/placing.ts) stays the way without a command.
 *
 * The hands call it only for a cell they have just placed, whose block came from the same item as
 * the target's (src/body/buildHands.ts): it changes a state, never what block is there.
 */
export type StateSetter = (pos: Vec3Like, state: BlockState, dimension?: string, strict?: boolean) => Promise<void>;

const NAME = /^(minecraft:)?[a-z0-9_]+$/;
const PART = /^[a-z0-9_]+$/;
const DIMENSION = /^(minecraft:)?(overworld|the_nether|the_end)$/;

/**
 * The command for one cell: `setblock` with the whole state, `replace` (the old block goes without a
 * drop). A name or property that is not plain letters, digits and underscores is refused, so that
 * nothing from a schematic gets into the command line as more than a state.
 */
export function setblockCommand(pos: Vec3Like, state: BlockState, dimension = "overworld", strict = false): string {
  const [dim, where] = [dimensionArg(dimension), positionArg(pos)];
  // strict: no neighbour updates, so the state stays as given (a stair's shape is not recomputed).
  return `execute in ${dim} run setblock ${where} ${stateArg(state)} ${strict ? "strict" : "replace"}`;
}

/**
 * The command for a box of cells that all want one state (round w8, the admin placement): `fill`
 * from one corner to the other, `strict` as `setblockCommand`'s, with the same checks. The game
 * takes at most 32,768 cells in one fill; the caller cuts its boxes to that.
 */
export function fillCommand(from: Vec3Like, to: Vec3Like, state: BlockState, dimension = "overworld", strict = true): string {
  const [dim, a, b] = [dimensionArg(dimension), positionArg(from), positionArg(to)];
  return `execute in ${dim} run fill ${a} ${b} ${stateArg(state)} ${strict ? "strict" : "replace"}`;
}

function positionArg(pos: Vec3Like): string {
  if (![pos.x, pos.y, pos.z].every(Number.isInteger)) throw new Error(`not a block position: ${JSON.stringify(pos)}`);
  return `${pos.x} ${pos.y} ${pos.z}`;
}

function dimensionArg(dimension: string): string {
  if (!DIMENSION.test(dimension)) throw new Error(`not a dimension: ${JSON.stringify(dimension)}`);
  return dimension.startsWith("minecraft:") ? dimension : `minecraft:${dimension}`;
}

/** The block with its whole state; a name or property that is not plain letters, digits and underscores is refused. */
function stateArg(state: BlockState): string {
  if (!NAME.test(state.name)) throw new Error(`not a block name: ${JSON.stringify(state.name)}`);
  const props = Object.entries(state.properties).map(([k, v]) => {
    if (!PART.test(k) || !PART.test(v)) throw new Error(`not a block property: ${JSON.stringify(k)}=${JSON.stringify(v)}`);
    return `${k}=${v}`;
  });
  const name = state.name.startsWith("minecraft:") ? state.name : `minecraft:${state.name}`;
  return `${name}${props.length > 0 ? `[${props.join(",")}]` : ""}`;
}

/** A setter over a command channel; the server's "Changed the block" is success, anything else an error. */
export function commandStateSetter(send: (command: string) => Promise<string>): StateSetter {
  return async (pos, state, dimension, strict) => {
    const out = await send(setblockCommand(pos, state, dimension, strict));
    // "Could not set the block" also comes when the block is that state already: the hands read the world after.
    if (/^Changed the block/i.test(out) || /^Could not set the block/i.test(out)) return;
    throw new Error(`setblock answered "${out.slice(0, 200)}"`);
  };
}

/** BUILD_SET_STATE: on (the default) or off. */
export function setStateSetting(env: NodeJS.ProcessEnv = process.env): "on" | "off" {
  const v = (env.BUILD_SET_STATE ?? "").trim().toLowerCase();
  if (v === "" || v === "on" || v === "1" || v === "true") return "on";
  if (v === "off" || v === "0" || v === "false") return "off";
  throw new Error(`BUILD_SET_STATE is on or off, not ${JSON.stringify(env.BUILD_SET_STATE)}`);
}

/** The port the bot plays on, as its connection has it. */
function gamePortOf(bot: Bot): number | null {
  const socket = (bot as unknown as { _client?: { socket?: { remotePort?: number } } })._client?.socket;
  return typeof socket?.remotePort === "number" ? socket.remotePort : null;
}

/**
 * The setter for this bot's own server: RCON at the pool server whose game port the bot is
 * connected to (an eval run picks its server itself, so MC_SERVER may name another one), or
 * RCON_PORT when MC_PORT is the bot's port outside the pool. The password is RCON_PASSWORD, which
 * the entry points have from .env (src/eval/config.ts loads it). Null when BUILD_SET_STATE is off,
 * no RCON password is set, or the bot's server is not known: the hands then place by looking and
 * clicking alone. The connection opens at the first use and closes after a minute without one, so
 * it never keeps a process alive.
 */
export function stateSetterFor(bot: Bot, env: NodeJS.ProcessEnv = process.env, log?: (event: Record<string, unknown>) => void): StateSetter | null {
  if (setStateSetting(env) === "off") return null;
  const send = commandChannelFor(bot, env, log);
  return send ? commandStateSetter(send) : null;
}

/**
 * Server commands for this bot's own server (RCON, as for `stateSetterFor`): what the state setter
 * and the hands that place from afar (src/build/remoteHands.ts) send. Null without an RCON
 * password. A connection the server closed is opened once more. With BUILD_RCON_PORT the commands
 * go to the relay at that port instead (ct5).
 */
export function commandChannelFor(bot: Bot, env: NodeJS.ProcessEnv = process.env, log?: (event: Record<string, unknown>) => void): ((command: string) => Promise<string>) | null {
  const password = (env.RCON_PASSWORD ?? "").trim();
  if (!password) return null;
  const host = (env.RCON_HOST ?? "").trim() || (env.MC_HOST ?? "").trim() || "127.0.0.1";
  const rconPortFor = (): number | null => {
    const game = gamePortOf(bot);
    if (game === null) return null;
    const n = serverForGamePort(game);
    if (n !== null) return poolServer(n).rconPort;
    return Number(env.MC_PORT) === game && Number(env.RCON_PORT) > 0 ? Number(env.RCON_PORT) : null;
  };
  // ct5: several agent processes on one server (a town's site managers) send through one relay
  // that holds the server's one connection (src/server/rconRelay.ts); it is on this machine.
  const relay = relayPort(env);
  const send = async (command: string): Promise<string> => {
    if (relay !== null) return sharedChannel("127.0.0.1", relay, password, log)(command);
    const port = rconPortFor();
    if (port === null) throw new Error("the bot's server is not known: no RCON for it");
    return sharedChannel(host, port, password, log)(command);
  };
  return send;
}

/**
 * One RCON connection per server for the whole process (the merge of the Windows rounds): vanilla
 * RCON has one reply buffer for all its connections, so two of them at once (the bots of a hive in
 * npm run agent, each with its build) mix each other's replies. RconClient sends one command at a
 * time on its connection; the connection opens at the first use, closes after a minute without one,
 * never keeps the process alive, and a connection the server closed is opened once more.
 *
 * A server (or relay) that is gone is not asked again at once (ct10). The town's run of 2026-12-01:
 * the relay was down for six seconds, a refused connection fails in a millisecond, the hands tried
 * their cell again without a pause, and one builder's trace has 909 `state_set_reconnect` lines of
 * those six seconds. After a command whose second connection failed too, the next command waits
 * before it connects: `RETRY_PAUSE_MS` at first, twice as long after each further failure, never
 * longer than `RETRY_PAUSE_MAX_MS`; one command that gets through ends it.
 */
const CHANNELS = new Map<string, (command: string) => Promise<string>>();

export const RETRY_PAUSE_MS = 250;
export const RETRY_PAUSE_MAX_MS = 4000;

/** How long the channel waits after its nth failed command in a row (n from 1). */
export function retryPauseMs(failures: number): number {
  return failures <= 0 ? 0 : Math.min(RETRY_PAUSE_MAX_MS, RETRY_PAUSE_MS * 2 ** Math.min(failures - 1, 10));
}

const unrefWait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms).unref();
  });

export function sharedChannel(
  host: string,
  port: number,
  password: string,
  log?: (event: Record<string, unknown>) => void,
  connectTo: typeof RconClient.connect = RconClient.connect.bind(RconClient),
  wait: (ms: number) => Promise<void> = unrefWait
): (command: string) => Promise<string> {
  const key = `${host}:${port}`;
  const known = CHANNELS.get(key);
  if (known) return known;
  let client: Promise<RconClient> | null = null;
  let idle: NodeJS.Timeout | null = null;
  /** Commands in a row that found no connection, and when the next one may try. */
  let failures = 0;
  let retryAt = 0;
  const close = (): void => {
    const c = client;
    client = null;
    void c?.then((r) => r.close()).catch(() => undefined);
  };
  const connect = (): Promise<RconClient> => {
    client ??= connectTo({ host, port, password, timeoutMs: 10_000 }).then(
      (c) => {
        c.unref();
        return c;
      },
      (error: unknown) => {
        client = null;
        throw error;
      }
    );
    return client;
  };
  const send = async (command: string): Promise<string> => {
    if (idle) clearTimeout(idle);
    idle = setTimeout(close, 60_000);
    idle.unref();
    const pause = retryAt - Date.now();
    if (pause > 0) await wait(pause);
    try {
      const out = await (await connect()).send(command);
      failures = retryAt = 0;
      return out;
    } catch (error) {
      // A connection the server closed: once more on a new one.
      close();
      log?.({ type: "state_set_reconnect", why: error instanceof Error ? error.message : String(error), ...(failures > 0 ? { failedBefore: failures } : {}) });
      try {
        const out = await (await connect()).send(command);
        failures = retryAt = 0;
        return out;
      } catch (again) {
        close();
        failures++;
        retryAt = Date.now() + retryPauseMs(failures);
        throw again;
      }
    }
  };
  CHANNELS.set(key, send);
  return send;
}

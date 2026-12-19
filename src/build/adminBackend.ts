import mineflayer, { type Bot } from "mineflayer";
import type { EvalConfig } from "../eval/config";
import { RconClient } from "../server/rcon";
import { ArmWindow, MAX_ARM_SECONDS, adminPlacement, eyeView, type WriteEvent } from "./adminWorld";
import { blockDataFor, type BlockData } from "./blockData";
import { botWorldReader, startWorldApi, type WorldApiServer, type WorldReader } from "./worldApi";
import { requireBuildAssist } from "../core/vanilla";

/**
 * Round w8: the planner's admin backend for one vanilla server, in one call. An observer bot
 * (`eye`, PlannerEye by default; never an agent) joins in spectator mode and is the planner's eyes;
 * RCON writes; the world API (src/build/worldApi.ts) serves both to the planner at `url`, with a
 * placement (src/build/adminWorld.ts) whose window `window` is. src/build/adminRun.ts starts it with
 * /v1 and the planner; admin.itest.ts starts it against the test site.
 */
export interface AdminBackendOptions {
  config: Pick<EvalConfig, "mcHost" | "mcPort" | "mcVersion" | "rconHost" | "rconPort" | "rconPassword">;
  /** The observer's name (default PlannerEye). */
  eye?: string;
  /** The world API's port (0: a free one). */
  port?: number;
  host?: string;
  /** PIPELINE_PLANNER_WORLD_API_TOKEN, if the planner sends one. */
  token?: string;
  /** Seconds to open the placement window for at the start (0: shut until armed). */
  armSeconds?: number;
  maxArmSeconds?: number;
  /** Where a snapshot waits while it is written (see AdminPlacementOptions.journalDir). */
  journalDir?: string;
  /** Where the observer first looks (x, y, z), before the planner asks for anything. */
  lookAt?: { x: number; y: number; z: number };
  data?: BlockData;
  log?: (event: Record<string, unknown>) => void;
  /** Every write that went in (src/build/adminCheck.ts keeps them). */
  onWrite?: (write: WriteEvent) => void;
}

export interface AdminBackend {
  readonly url: string;
  readonly eye: Bot;
  readonly reader: WorldReader;
  readonly window: ArmWindow;
  /** Server commands on this backend's RCON connection. */
  send(command: string): Promise<string>;
  /** Resolves when the observer is gone (kicked, the server stopped). */
  readonly ended: Promise<string>;
  close(): Promise<void>;
}

const PLAYER_NAME = /^[A-Za-z0-9_]{1,16}$/;

function joinEye(options: AdminBackendOptions, name: string): Promise<Bot> {
  const { config } = options;
  return new Promise((resolve, reject) => {
    const bot = mineflayer.createBot({ host: config.mcHost, port: config.mcPort, username: name, auth: "offline", ...(config.mcVersion !== "auto" ? { version: config.mcVersion } : {}) });
    const timer = setTimeout(() => fail(new Error(`the observer ${name} did not spawn within 30 s; is the server up?`)), 30_000);
    const fail = (error: Error): void => {
      clearTimeout(timer);
      bot.removeAllListeners("spawn");
      bot.on("error", () => undefined);
      try {
        bot.end("the observer did not get in");
      } catch {
        // gone already
      }
      reject(error);
    };
    bot.once("spawn", () => {
      clearTimeout(timer);
      resolve(bot);
    });
    bot.once("error", (e) => fail(new Error(`the observer cannot join ${config.mcHost}:${config.mcPort}: ${e.message}`)));
    bot.once("kicked", (reason) => fail(new Error(`the observer was kicked: ${JSON.stringify(reason)}`)));
  });
}

export async function startAdminBackend(options: AdminBackendOptions): Promise<AdminBackend> {
  // MC_VANILLA (src/core/vanilla.ts): the admin mode places by setblock and fill, an aid in itself.
  requireBuildAssist("The planner's admin mode");
  const name = options.eye ?? "PlannerEye";
  if (!PLAYER_NAME.test(name)) throw new Error(`the observer's name is a player name, not ${JSON.stringify(name)}`);
  if (!options.config.rconPassword) throw new Error("no RCON_PASSWORD: the admin backend places by server command");
  const log = options.log ?? (() => undefined);
  const data = options.data ?? blockDataFor();
  const { config } = options;
  const connect = (): Promise<RconClient> => RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 30_000 });
  let rcon = connect();
  await rcon;
  let eye: Bot;
  try {
    eye = await joinEye(options, name);
  } catch (error) {
    (await rcon).close();
    throw error;
  }
  eye.on("error", (e) => log({ type: "eye_error", message: e.message }));
  // It stays where it is put: no gravity, no drift out of the chunks it was sent to.
  eye.physicsEnabled = false;
  /** A command; a connection the server closed is opened once more. */
  const send = async (command: string): Promise<string> => {
    try {
      return await (await rcon).send(command);
    } catch (error) {
      log({ type: "admin_rcon_reconnect", why: error instanceof Error ? error.message : String(error) });
      void rcon.then((r) => r.close()).catch(() => undefined);
      rcon = connect();
      return (await rcon).send(command);
    }
  };
  const spectator = await send(`gamemode spectator ${name}`);
  log({ type: "eye_joined", eye: name, gamemode: spectator.slice(0, 80) });
  const ended = new Promise<string>((resolve) => {
    eye.once("end", (reason) => resolve(String(reason ?? "ended")));
    eye.once("kicked", (reason) => resolve(`kicked: ${JSON.stringify(reason)}`));
  });

  const reader = botWorldReader(eye, data);
  const view = eyeView(eye, reader, send, { log });
  if (options.lookAt) {
    const { x, y, z } = options.lookAt;
    await view.ensure({ minX: x, minZ: z, maxX: x, maxZ: z, y }, null);
  }
  const window = new ArmWindow(options.maxArmSeconds ?? MAX_ARM_SECONDS);
  if (options.armSeconds && options.armSeconds > 0) {
    const granted = window.arm(options.armSeconds);
    log({ type: "admin_armed", seconds: granted, by: "start" });
  }
  const placement = adminPlacement({ reader, data, send, view, window, ...(options.journalDir ? { journalDir: options.journalDir } : {}), ...(options.onWrite ? { onWrite: options.onWrite } : {}), log });
  let api: WorldApiServer;
  try {
    api = await startWorldApi({ reader, data, placement, view, port: options.port ?? 0, ...(options.host ? { host: options.host } : {}), ...(options.token ? { token: options.token } : {}), log });
  } catch (error) {
    eye.quit();
    void rcon.then((r) => r.close()).catch(() => undefined);
    throw error;
  }
  return {
    url: api.url,
    eye,
    reader,
    window,
    send,
    ended,
    async close() {
      await api.close();
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 3_000);
        eye.once("end", () => {
          clearTimeout(timer);
          resolve();
        });
        eye.quit();
      });
      void rcon.then((r) => r.close()).catch(() => undefined);
    }
  };
}

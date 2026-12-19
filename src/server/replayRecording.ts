// rec1 (the owner, 2026-12-08: whole runs recorded with ServerReplay, the files with the run's other data):
// a whole run's server records every player who joins, from its start, by the mod's own config.
//
// The way is the third of docs/plans/replay-bot-view.md: the config file says "record every player" before
// the server starts, so no command is sent and nothing has to be stopped. A server the eval makes for one
// whole run (src/eval/ownServers.ts) has one run's bots as its players, and its data directory is new, so
// the file is written into it between the directory's making and the container's start.
//
// What is known of the mod (ServerReplay 3.3.1+1.21.11, from how it behaves and a config it wrote):
// - `automatically_record` with `player_predicate` {"type":"all"} records each player from its join; the
//   recording ends and is saved when the player leaves or the server stops.
// - Files: `recordings/players/<uuid>/<date>.mcpr` in the data directory (ReplayMod's format).
// - `max_duration` with `restart_after_max_duration` would end a recording after that time and start the
//   next: a run in pieces. Until rec3 a run could be recorded so (EVAL_RECORD_PIECE, the cloud's 30 minutes).
//   rec3 (the owner, 2026-12-16): a run is one recording, always. Each piece after the first began as a new
//   join of the player, so about half a second of the game was missing at every seam of a video made from
//   them, every piece wanted its own camera path and render, and a piece that began in a boss fight had to
//   be mended (rec2, removed with the pieces). The price: a server that is killed (a Spot VM taken away,
//   src/cloud) leaves no finished recording of its run.
//
// The recordings follow the world: where a whole run's world is kept (`run-NN.world`), its recordings go
// beside it (`run-NN.replay`) and the server's log too (`run-NN.server.log`), by the job's own release and
// by whoever clears the server away for a job that is gone (testServers.ts tidyTestServer).
import fs from "node:fs";
import path from "node:path";

/** Whether a whole run's server records: `players` is every player who joins (the run's bots). */
export type RecordMode = "off" | "players";

export interface RecordSetting {
  mode: RecordMode;
}

export const RECORD_ENV = "EVAL_RECORD";

/** EVAL_RECORD read. Throws on a value that is neither. (EVAL_RECORD_PIECE of before rec3 is not read: one file a run.) */
export function recordSetting(env: Record<string, string | undefined>): RecordSetting {
  const raw = (env[RECORD_ENV] ?? "").trim().toLowerCase();
  if (raw !== "" && raw !== "off" && raw !== "players") throw new Error(`${RECORD_ENV} must be "players" or "off", got "${raw}"`);
  return { mode: raw === "players" ? "players" : "off" };
}

/**
 * The mod's whole config for a server that records every player: the file as the mod writes it by itself
 * (3.3.1, read on a pool server), with the recording on and never cut into pieces (rec3). Written whole, so that
 * nothing hangs on what the mod fills in for a field that is missing.
 */
export function replayConfig(setting: RecordSetting): Record<string, unknown> {
  return {
    default_encoding: "replay_mod",
    world_name: "World",
    server_name: "Server",
    chunk_recording_path: "./recordings/chunks",
    player_recording_path: "./recordings/players",
    player_recording_name: "{uuid}",
    max_file_size: "0 B",
    restart_after_max_file_size: false,
    max_duration: "0s",
    restart_after_max_duration: false,
    recover_unsaved_replays: true,
    delete_replays_after_duration: "0s",
    log_deleted_replays: true,
    chunk_recorder_load_radius: -1,
    chunk_recording_strategy: "always",
    pause_notify_players: true,
    notify_admins_of_status: true,
    include_resource_packs: true,
    ignore_custom_payloads: false,
    ignore_sound_packets: false,
    ignore_light_packets: true,
    ignore_chat_packets: false,
    ignore_action_bar_packets: false,
    ignore_scoreboard_packets: false,
    optimize_explosion_packets: true,
    optimize_entity_packets: false,
    record_hotbar: false,
    record_voice_chat: false,
    replay_server_ip: null,
    allow_downloading_replays: false,
    automatically_record: setting.mode === "players",
    player_predicate: { type: setting.mode === "players" ? "all" : "none" },
    chunks: []
  };
}

/** Where the mod reads its config in a server's data directory. */
export function replayConfigPath(dataDir: string): string {
  return path.join(dataDir, "config", "server-replay", "config.json");
}

/** Writes the mod's config into a data directory whose server is not running. Nothing for `off`: the mod's own default records nothing. */
export function writeReplayConfig(dataDir: string, setting: RecordSetting): boolean {
  if (setting.mode === "off") return false;
  const file = replayConfigPath(dataDir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(replayConfig(setting), null, 2)}\n`);
  return true;
}

/** Where a kept world's recordings and server log go: beside it, under the run's name (`run-01.world` → `run-01.replay`). */
export function besideWorld(worldAt: string, what: "replay" | "server.log"): string {
  return `${worldAt.replace(/\.world$/, "")}.${what}`;
}

/** Every finished recording under a directory (`*.mcpr` files, at any depth), with its size. */
export function recordingsIn(dir: string): Array<{ file: string; bytes: number }> {
  const found: Array<{ file: string; bytes: number }> = [];
  const look = (at: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(at, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = path.join(at, e.name);
      if (e.isDirectory()) look(p);
      else if (e.isFile() && e.name.endsWith(".mcpr")) {
        try {
          found.push({ file: p, bytes: fs.statSync(p).size });
        } catch {
          // Gone meanwhile.
        }
      }
    }
  };
  look(dir);
  return found.sort((a, b) => a.file.localeCompare(b.file));
}

/** Whether a data directory holds anything the mod recorded or was recording. */
export function hasRecordings(dataDir: string): boolean {
  try {
    return fs.readdirSync(path.join(dataDir, "recordings")).length > 0;
  } catch {
    return false;
  }
}

function moveTo(from: string, to: string): void {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  try {
    fs.renameSync(from, to);
  } catch (error) {
    // Another volume (an --out elsewhere): copied, then removed.
    if ((error as NodeJS.ErrnoException).code !== "EXDEV") throw error;
    fs.cpSync(from, to, { recursive: true });
    fs.rmSync(from, { recursive: true, force: true });
  }
}

/**
 * Moves a stopped server's recordings (the directory `recordings`, an unfinished one included: the mod
 * rebuilds those at a server's next start) to `to`. False when it recorded nothing.
 */
export function keepRecordings(dataDir: string, to: string): boolean {
  if (!hasRecordings(dataDir)) return false;
  moveTo(path.join(dataDir, "recordings"), to);
  return true;
}

/** Moves a stopped server's log (`logs/latest.log`) to `to`. False when there is none. */
export function keepServerLog(dataDir: string, to: string): boolean {
  const log = path.join(dataDir, "logs", "latest.log");
  if (!fs.existsSync(log)) return false;
  moveTo(log, to);
  return true;
}

/** The newest change of any file under a directory, in milliseconds, or 0 when it has none. */
export function newestChange(dir: string): number {
  let newest = 0;
  const look = (at: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(at, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = path.join(at, e.name);
      if (e.isDirectory()) look(p);
      else {
        try {
          newest = Math.max(newest, fs.statSync(p).mtimeMs);
        } catch {
          // Gone meanwhile.
        }
      }
    }
  };
  look(dir);
  return newest;
}

/**
 * Waits until the mod has stopped writing in a data directory's `recordings`: no file changed for
 * `quietMs`. The players have left by then, so each recording is being packed into its file or is done.
 * Gives up after `maxMs` (false): the server is stopped all the same, and what was not packed stays as the
 * mod's unfinished files.
 */
export async function recordingsSettled(
  dataDir: string,
  o: { quietMs?: number; maxMs?: number; now?: () => number; sleep?: (ms: number) => Promise<void> } = {}
): Promise<boolean> {
  const quietMs = o.quietMs ?? 8000;
  const maxMs = o.maxMs ?? 600000;
  const now = o.now ?? Date.now;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const dir = path.join(dataDir, "recordings");
  const start = now();
  for (;;) {
    if (now() - newestChange(dir) >= quietMs) return true;
    if (now() - start >= maxMs) return false;
    await sleep(1000);
  }
}

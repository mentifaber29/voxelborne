// rec1: a whole run's server records every player by the mod's config (replayRecording.ts), and what it
// recorded follows the world beside the trace.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { DockerRun } from "./dockerPool";
import { DOCKER_HEADROOM_BYTES, SERVER_MEMORY_BYTES } from "./pool";
import { besideWorld, hasRecordings, keepRecordings, keepServerLog, newestChange, recordSetting, recordingsIn, recordingsSettled, replayConfig, replayConfigPath, writeReplayConfig } from "./replayRecording";
import { claimTestServer } from "./testServers";

function scratch(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "rec1-"));
}

test("rec1, rec3: EVAL_RECORD is off unless it says players, and a piece's length of before rec3 is not read", () => {
  assert.deepEqual(recordSetting({}), { mode: "off" });
  assert.deepEqual(recordSetting({ EVAL_RECORD: "off", EVAL_RECORD_PIECE: "30m" }), { mode: "off" });
  assert.deepEqual(recordSetting({ EVAL_RECORD: "players" }), { mode: "players" });
  assert.deepEqual(recordSetting({ EVAL_RECORD: " Players ", EVAL_RECORD_PIECE: "30m" }), { mode: "players" });
  assert.deepEqual(recordSetting({ EVAL_RECORD: "players", EVAL_RECORD_PIECE: "half an hour" }), { mode: "players" });
  assert.throws(() => recordSetting({ EVAL_RECORD: "chunks" }), /EVAL_RECORD must be/);
});

test("rec1, rec3: the config records every player from its join, one file for the whole stay and never in pieces", () => {
  const whole = replayConfig({ mode: "players" });
  assert.equal(whole.automatically_record, true);
  assert.deepEqual(whole.player_predicate, { type: "all" });
  assert.deepEqual([whole.max_duration, whole.restart_after_max_duration], ["0s", false]);
  const pieces = whole;
  // Where the recordings go is what the rest counts on.
  assert.equal(pieces.player_recording_path, "./recordings/players");
  assert.equal(pieces.recover_unsaved_replays, true);
});

test("rec1: the config is written into a data directory for players only", () => {
  const data = scratch();
  assert.equal(writeReplayConfig(data, { mode: "off" }), false);
  assert.equal(fs.existsSync(replayConfigPath(data)), false, "off: the mod's own default records nothing");
  assert.equal(writeReplayConfig(data, { mode: "players" }), true);
  const written = JSON.parse(fs.readFileSync(replayConfigPath(data), "utf8")) as Record<string, unknown>;
  assert.deepEqual(written, replayConfig({ mode: "players" }));
});

test("rec1: the recordings and the log go beside the world under the run's name", () => {
  assert.equal(besideWorld("/runs/x/run-03.world", "replay"), "/runs/x/run-03.replay");
  assert.equal(besideWorld("/runs/x/run-03.world", "server.log"), "/runs/x/run-03.server.log");
  assert.equal(besideWorld("/runs/world-of-seed-7", "replay"), "/runs/world-of-seed-7.replay");

  const data = scratch();
  assert.equal(hasRecordings(data), false);
  assert.equal(keepRecordings(data, path.join(data, "kept.replay")), false, "nothing recorded: nothing kept");
  assert.equal(keepServerLog(data, path.join(data, "kept.server.log")), false);
  const player = path.join(data, "recordings", "players", "uuid-1");
  fs.mkdirSync(path.join(player, "2026-12-08--02-10-26.tmp"), { recursive: true });
  fs.writeFileSync(path.join(player, "2026-12-08--02-09-26.mcpr"), "piece one");
  fs.writeFileSync(path.join(player, "2026-12-08--02-10-26.tmp", "changed"), "unfinished");
  fs.mkdirSync(path.join(data, "logs"));
  fs.writeFileSync(path.join(data, "logs", "latest.log"), "Starting replay for EvalBot\n");
  const out = path.join(scratch(), "a-run");
  assert.equal(keepRecordings(data, path.join(out, "run-01.replay")), true);
  assert.equal(keepServerLog(data, path.join(out, "run-01.server.log")), true);
  assert.equal(fs.existsSync(path.join(data, "recordings")), false);
  assert.deepEqual(recordingsIn(path.join(out, "run-01.replay")).map((r) => [path.basename(r.file), r.bytes]), [["2026-12-08--02-09-26.mcpr", 9]], "only finished pieces count as recordings");
  assert.ok(fs.existsSync(path.join(out, "run-01.replay", "players", "uuid-1", "2026-12-08--02-10-26.tmp", "changed")), "an unfinished piece is kept too: the mod can rebuild it");
  assert.equal(fs.readFileSync(path.join(out, "run-01.server.log"), "utf8"), "Starting replay for EvalBot\n");
});

test("rec1: a server is stopped only once the mod has stopped writing its recordings", async () => {
  const data = scratch();
  const file = path.join(data, "recordings", "players", "u", "a.mcpr");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, "x");
  const written = newestChange(path.join(data, "recordings"));
  assert.ok(written > 0);
  let clock = written;
  const sleeps: number[] = [];
  const settled = await recordingsSettled(data, { quietMs: 8000, maxMs: 60000, now: () => clock, sleep: async (ms) => void (sleeps.push(ms), (clock += ms)) });
  assert.equal(settled, true);
  assert.equal(sleeps.length, 8, "it waited until eight quiet seconds had passed");
  // A file that is written on and on: given up after the longest wait.
  clock = written;
  const never = await recordingsSettled(data, {
    quietMs: 8000,
    maxMs: 20000,
    now: () => clock,
    sleep: async (ms) => {
      clock += ms;
      fs.utimesSync(file, clock / 1000, clock / 1000);
    }
  });
  assert.equal(never, false);
});

test("rec1: a claim with a recording writes the mod's config before the server starts, and the release keeps recordings and log beside the world", async () => {
  const root = scratch();
  const locks = path.join(root, "locks");
  const seenAtStart: boolean[] = [];
  const docker: DockerRun = async (args, options = {}) => {
    if (args[0] === "info") return { stdout: `${4 * SERVER_MEMORY_BYTES + DOCKER_HEADROOM_BYTES}\n`, stderr: "" };
    if (args[0] === "ps") return { stdout: "", stderr: "" };
    if (args[0] === "inspect") throw new Error("no such container");
    if (args[0] === "compose" && args.includes("up")) {
      const data = (options.env ?? {}).MC_DATA_DIR as string;
      seenAtStart.push(fs.existsSync(replayConfigPath(data)));
      // The server makes its world, records its player and writes its log.
      fs.mkdirSync(path.join(data, "world"), { recursive: true });
      fs.writeFileSync(path.join(data, "world", "level.dat"), "level");
      fs.mkdirSync(path.join(data, "recordings", "players", "u"), { recursive: true });
      fs.writeFileSync(path.join(data, "recordings", "players", "u", "a.mcpr"), "replay");
      const old = Date.now() / 1000 - 60;
      fs.utimesSync(path.join(data, "recordings", "players", "u", "a.mcpr"), old, old);
      fs.mkdirSync(path.join(data, "logs"), { recursive: true });
      fs.writeFileSync(path.join(data, "logs", "latest.log"), "log");
    }
    return { stdout: "", stderr: "" };
  };
  const claimed = await claimTestServer(docker, root, {}, { job: "an eval", seed: "5", difficulty: "easy", lock: { dir: locks }, record: { mode: "players" } });
  assert.deepEqual(seenAtStart, [true], "the config was there when the container started");
  const kept = path.join(root, "runs", "a-run", "run-01.world");
  assert.deepEqual(await claimed.release({ keepWorldAt: kept }), { world: kept });
  assert.equal(fs.readFileSync(path.join(root, "runs", "a-run", "run-01.replay", "players", "u", "a.mcpr"), "utf8"), "replay");
  assert.equal(fs.readFileSync(path.join(root, "runs", "a-run", "run-01.server.log"), "utf8"), "log");
  assert.equal(fs.existsSync(path.join(root, "server-data-test-1")), false);

  // Without a recording asked for, no config is written.
  const plain = await claimTestServer(docker, root, {}, { job: "a test", seed: "5", difficulty: "easy", lock: { dir: locks } });
  assert.deepEqual(seenAtStart, [true, false]);
  await plain.release();
});

// ServerReplay's recording (stage 6, replay.ts, rconLock.ts and the Supervisor's recording methods): the
// commands made from closed sets only, the mod's answers read as its source writes them, the files listed
// without following a link, and every command sent only while the supervisor holds the server's lock itself
// (the lock's own code in a directory of the test's own; a recorded RCON that looks at the lock at each send).
// Nothing is sent while another job holds the lock, and the password is in nothing that comes back.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { COMPOSE_FILE, composeEnv } from "../server/dockerPool";
import { FakeDocker, composeMade } from "../server/fakeDocker";
import { inspectLock, tryAcquire, type ProcessProbe } from "../server/lock";
import { poolServer } from "../server/pool";
import { secretValues } from "./config";
import type { RconLike } from "./difficulty";
import { sendUnderLock } from "./rconLock";
import { DIMENSIONS, MAX_LISTED, chunkAreaOf, chunkOf, listRecordings, parseStatus, runArea, startCommand, startOutcome, stopCommand, stopOutcome } from "./replay";
import { composeMods, defaultSettings, settingsEnv } from "./settings";
import { Refusal, Supervisor } from "./supervisor";
import type { ServerSettings } from "./types";

const COMPOSE = fs.readFileSync(COMPOSE_FILE, "utf8");
const PASSWORD = "rcon-secret-4711";
const BASE = { RCON_PASSWORD: PASSWORD, MC_EULA: "TRUE", MC_SEED: "mcagent-eval" };
const alive: ProcessProbe = { hostname: "this-pc", startedAt: () => null, alive: () => true };
const target = (n: number) => ({ host: "127.0.0.1", port: poolServer(n).gamePort, server: n });

/** Answers as ServerReplay 3.3.1 writes them (docs/phases/ctl4.md, section 1). */
const STATUS_NONE = "Replay Status:\nNot Currently Recording Players\nNot Currently Recording Chunks";
const STATUS_PAGE =
  "Replay Status:\nNot Currently Recording Players\nCurrently Recording Chunks:\nChunkRecorder@1a2b[name=page,recording_length=00:01:02,total_recording_length=00:01:02,chunks_world=minecraft:overworld,chunks_from=[-4, -4],chunks_to=[4, 4],raw_size=1.2 MB]";

test("the commands: made from the closed sets only, chunk coordinates, the two names", () => {
  const area = chunkAreaOf({ cx: -3, cz: 12, radius: 4, dimension: "minecraft:the_nether" });
  assert.equal(startCommand(area, "page"), "replay start chunks around -3 12 radius 4 in minecraft:the_nether named page");
  assert.equal(startCommand(area, "run-0123456789ab"), "replay start chunks around -3 12 radius 4 in minecraft:the_nether named run-0123456789ab");
  assert.equal(stopCommand("page"), "replay stop chunks named page");
  for (const name of ["Page", "run-xyz", "page; stop", "page\nop x", "", "run-0123456789abc"]) {
    assert.throws(() => startCommand(area, name));
    assert.throws(() => stopCommand(name));
  }
  for (const bad of [
    null,
    [],
    { cx: 0, cz: 0, radius: 4 },
    { cx: 0, cz: 0, radius: 4, dimension: "minecraft:overworld", name: "x" },
    { cx: 0.5, cz: 0, radius: 4, dimension: "minecraft:overworld" },
    { cx: "0", cz: 0, radius: 4, dimension: "minecraft:overworld" },
    { cx: 1_875_000, cz: 0, radius: 4, dimension: "minecraft:overworld" },
    { cx: 0, cz: 0, radius: 0, dimension: "minecraft:overworld" },
    { cx: 0, cz: 0, radius: 9, dimension: "minecraft:overworld" },
    { cx: 0, cz: 0, radius: 4, dimension: "overworld" },
    { cx: 0, cz: 0, radius: 4, dimension: "minecraft:overworld named x" }
  ]) {
    assert.throws(() => chunkAreaOf(bad), (e: unknown) => e instanceof Refusal && e.status === 422, JSON.stringify(bad));
  }
  assert.deepEqual(DIMENSIONS, ["minecraft:overworld", "minecraft:the_nether", "minecraft:the_end"]);
  // A run's area: blocks to chunks (the game's floor), the overworld; no centre: chunk 0,0.
  assert.equal(chunkOf(-1), -1);
  assert.equal(chunkOf(15), 0);
  assert.deepEqual(runArea("-100,250", 2), { cx: -7, cz: 15, radius: 2, dimension: "minecraft:overworld" });
  assert.deepEqual(runArea("", 4), { cx: 0, cz: 0, radius: 4, dimension: "minecraft:overworld" });
});

test("the answers: start, stop and status as the mod writes them; another text is no confirmation", () => {
  assert.equal(startOutcome("Successfully started chunk replay: 3f1c"), "started");
  assert.equal(startOutcome("Failed to start chunk recorder, already exists"), "exists");
  assert.equal(startOutcome("Unknown or incomplete command, see below for error"), "other");
  assert.equal(stopOutcome("Successfully stopped chunk recording 'page'", "page"), "stopped");
  assert.equal(stopOutcome("No such recorder with name 'page' exists", "page"), "none");
  assert.equal(stopOutcome("Successfully stopped chunk recording 'other'", "page"), "other");
  assert.deepEqual(parseStatus(STATUS_NONE), { chunks: [], players: false, saving: 0 });
  assert.deepEqual(parseStatus(STATUS_PAGE), { chunks: ["page"], players: false, saving: 0 });
  // A recorder another started is counted, its name not given on; one being saved is counted.
  assert.deepEqual(parseStatus("Replay Status:\nCurrently Recording Players:\n[name=Steve]\nCurrently Recording Chunks:\n[name = Base area, recording_length = 1]\nCurrently Saving:\nrun-0123456789ab"), { chunks: ["another's"], players: true, saving: 1 });
  assert.deepEqual(parseStatus("Unknown command"), { chunks: null, players: null, saving: 0 });
});

test("the files: recordings/<chunks|players>/<name>/<file>.mcpr, newest first, no link followed, bounded; another directory in the config is said", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-replay-files-"));
  assert.deepEqual(listRecordings(dir).files, [], "no recordings yet");
  const chunks = path.join(dir, "recordings", "chunks", "page");
  fs.mkdirSync(chunks, { recursive: true });
  fs.writeFileSync(path.join(chunks, "2026-11-26--10-00-00.mcpr"), Buffer.alloc(2048));
  fs.utimesSync(path.join(chunks, "2026-11-26--10-00-00.mcpr"), new Date("2026-11-26T10:00:00Z"), new Date("2026-11-26T10:00:00Z"));
  fs.writeFileSync(path.join(chunks, "2026-11-26--11-00-00.mcpr"), Buffer.alloc(10));
  fs.utimesSync(path.join(chunks, "2026-11-26--11-00-00.mcpr"), new Date("2026-11-26T11:00:00Z"), new Date("2026-11-26T11:00:00Z"));
  // Being written: a directory without an extension and its .tmp beside it.
  fs.mkdirSync(path.join(chunks, "2026-11-26--12-00-00"));
  fs.writeFileSync(path.join(chunks, "2026-11-26--12-00-00.tmp"), "x");
  fs.mkdirSync(path.join(dir, "recordings", "players", "0b3f-uuid"), { recursive: true });
  fs.writeFileSync(path.join(dir, "recordings", "players", "0b3f-uuid", "2026-11-25--09-00-00.mcpr"), "x");
  // Its time set too: left at "now", it was the newest once the real clock had passed the two above.
  fs.utimesSync(path.join(dir, "recordings", "players", "0b3f-uuid", "2026-11-25--09-00-00.mcpr"), new Date("2026-11-25T09:00:00Z"), new Date("2026-11-25T09:00:00Z"));
  const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), "mc-replay-elsewhere-"));
  fs.writeFileSync(path.join(elsewhere, "secret.mcpr"), "not the server's");
  try {
    fs.symlinkSync(elsewhere, path.join(dir, "recordings", "chunks", "linked"), "junction");
  } catch {
    // no links on this system: nothing to see
  }
  const listed = listRecordings(dir);
  assert.equal(listed.dir, path.join(dir, "recordings"));
  assert.deepEqual(
    listed.files.map((f) => [f.kind, f.name, f.file, f.bytes]),
    [
      ["chunks", "page", "2026-11-26--11-00-00.mcpr", 10],
      ["chunks", "page", "2026-11-26--10-00-00.mcpr", 2048],
      ["players", "0b3f-uuid", "2026-11-25--09-00-00.mcpr", 1]
    ]
  );
  assert.equal(listed.partial, 2);
  assert.equal(listed.problem, null);
  // Bounded.
  const many = path.join(dir, "recordings", "chunks", "many");
  fs.mkdirSync(many);
  for (let i = 0; i < MAX_LISTED + 5; i++) fs.writeFileSync(path.join(many, `f${i}.mcpr`), "");
  const bounded = listRecordings(dir);
  assert.equal(bounded.files.length, MAX_LISTED);
  assert.equal(bounded.more, 8);
  // The config names another directory: nothing listed, and said.
  fs.mkdirSync(path.join(dir, "config", "server-replay"), { recursive: true });
  fs.writeFileSync(path.join(dir, "config", "server-replay", "config.json"), JSON.stringify({ chunk_recording_path: "/elsewhere", player_recording_path: "./recordings/players" }));
  const moved = listRecordings(dir);
  assert.deepEqual(moved.files, []);
  assert.match(moved.problem ?? "", /names other directories/);
});

/** A recorded RCON: what it was sent, whether the lock was the supervisor's at each send, its answers by command. */
function recorded(locks: string, n: number, answer: (command: string) => string | Error) {
  const sent: Array<{ command: string; job: string | null }> = [];
  const connects: Array<{ port: number; password: string }> = [];
  let closed = 0;
  const connect = async (c: { host: string; port: number; password: string; timeoutMs: number }): Promise<RconLike> => {
    connects.push({ port: c.port, password: c.password });
    return {
      send: async (command: string) => {
        const lock = inspectLock(target(n), { dir: locks, probe: alive });
        sent.push({ command, job: lock.state === "held" ? lock.holder.job : null });
        const a = answer(command);
        if (a instanceof Error) throw a;
        return a;
      },
      close: () => void closed++
    };
  };
  return { sent, connects, connect, closed: () => closed };
}

function setup(o: { settings?: ServerSettings; running?: boolean; free?: number | null; answer?: (command: string, recording: boolean) => string | Error | undefined } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-replay-sup-"));
  const locks = fs.mkdtempSync(path.join(os.tmpdir(), "mc-replay-locks-"));
  const settings = o.settings ?? { ...defaultSettings(BASE, COMPOSE).settings, replay: true };
  const env = composeEnv(BASE, poolServer(9), path.join(root, "server-data-9"), settingsEnv(settings, composeMods(COMPOSE)));
  const container = { ...composeMade(9, env, { running: o.running ?? true }), health: o.running === false ? null : "healthy", startedAt: "2026-11-26T08:00:00.000000000Z" };
  const docker = new FakeDocker([container]);
  let recording = false;
  const rcon = recorded(locks, 9, (command) => {
    const given = o.answer?.(command, recording);
    if (given !== undefined) return given;
    if (command === "replay status") return recording ? STATUS_PAGE : STATUS_NONE;
    if (command.startsWith("replay start chunks")) {
      if (recording) return "Failed to start chunk recorder, already exists";
      recording = true;
      return "Successfully started chunk replay: 3f1c";
    }
    if (command === "replay stop chunks named page") {
      const was = recording;
      recording = false;
      return was ? "Successfully stopped chunk recording 'page'" : "No such recorder with name 'page' exists";
    }
    return "Unknown command";
  });
  let now = Date.parse("2026-11-26T09:00:00.000Z");
  const sup = new Supervisor({
    docker: docker.run,
    env: BASE,
    root,
    dir: path.join(root, "supervisor"),
    composeText: COMPOSE,
    secrets: secretValues(BASE, "d".repeat(64)),
    lock: (n) => inspectLock(target(n), { dir: locks, probe: alive }),
    acquire: (t, job) => tryAcquire(t, job, { dir: locks, probe: alive }),
    rcon: { connect: rcon.connect },
    stateCacheMs: 0,
    composeStamp: () => "same",
    now: () => new Date(now),
    freeBytes: () => o.free === undefined ? 100 * 1024 ** 3 : o.free
  });
  return { sup, docker, rcon, locks, root, container, advance: (ms: number) => void (now += ms), setRecording: (v: boolean) => void (recording = v) };
}

const AREA = { cx: 2, cz: -1, radius: 3, dimension: "minecraft:overworld" };

test("from the card: start, status and stop, each one command under the supervisor's own lock, given back", async () => {
  const s = setup();
  const started = await s.sup.startRecording(9, AREA, "browser-1");
  assert.deepEqual([started.name, started.state, started.area], ["page", "recording", AREA]);
  assert.deepEqual(s.rcon.sent, [{ command: "replay start chunks around 2 -1 radius 3 in minecraft:overworld named page", job: "supervisor: recording on server 9" }]);
  assert.deepEqual(s.rcon.connects, [{ port: poolServer(9).rconPort, password: PASSWORD }]);
  assert.equal(inspectLock(target(9), { dir: s.locks, probe: alive }).state, "free");
  assert.deepEqual((await s.sup.state()).servers[8].recordings.map((r) => [r.name, r.state]), [["page", "recording"]], "the card says it records");
  const status = await s.sup.askStatus(9);
  assert.deepEqual({ ...status, at: "" }, { chunks: ["page"], players: false, saving: 0, at: "" });
  assert.equal(s.rcon.sent.at(-1)?.job, "supervisor: replay status of server 9");
  const view = await s.sup.recordings(9);
  assert.equal(view.usable, true);
  assert.deepEqual(view.status, status, "the listing gives the last status asked, with its time");
  const stopped = await s.sup.stopRecording(9, {});
  assert.equal(stopped.stopped, true);
  assert.equal(s.rcon.sent.at(-1)?.command, "replay stop chunks named page");
  assert.deepEqual((await s.sup.state()).servers[8].recordings, []);
  assert.equal((await s.sup.stopRecording(9, { name: "page" })).stopped, false, "a second stop: none running, said so");
  assert.equal(s.rcon.closed(), s.rcon.connects.length, "every connection closed");
  assert.ok(s.rcon.sent.every((x) => x.job?.startsWith("supervisor: ")), "every command under the supervisor's lock");
  assert.equal(inspectLock(target(9), { dir: s.locks, probe: alive }).state, "free");
  assert.ok(!JSON.stringify(view).includes(PASSWORD));
});

test("review, point 1: many looks at the state and many GETs of the recordings take no lock and send nothing; the status is asked at most every 10 s", async () => {
  const s = setup();
  let acquired = 0;
  const sup = new Supervisor({
    docker: s.docker.run,
    env: BASE,
    root: s.root,
    dir: path.join(s.root, "supervisor2"),
    composeText: COMPOSE,
    secrets: [],
    lock: () => ({ state: "free" }),
    acquire: (t, job) => (acquired++, tryAcquire(t, job, { dir: s.locks, probe: alive })),
    rcon: { connect: s.rcon.connect },
    stateCacheMs: 0,
    composeStamp: () => "same"
  });
  for (let i = 0; i < 20; i++) {
    await sup.state();
    await sup.recordings(9);
  }
  assert.equal(acquired, 0, "no lock taken");
  assert.equal(s.rcon.connects.length, 0, "nothing sent");
  // The status: once; a second ask within 10 s gets the same answer, with its time, and takes nothing.
  const first = await s.sup.askStatus(9);
  const again = await s.sup.askStatus(9);
  assert.equal(again, first);
  assert.equal(s.rcon.sent.length, 1);
  s.advance(10_001);
  await s.sup.askStatus(9);
  assert.equal(s.rcon.sent.length, 2, "asked again after 10 s");
});

test("another job's lock: nothing connected or sent, the status is not asked, and the refusals say whose the server is", async () => {
  const s = setup();
  const theirs = tryAcquire(target(9), "eval z1-dragon-from-nothing/brain, 1 run(s)", { dir: s.locks, probe: alive });
  assert.ok(!(theirs instanceof Error));
  await assert.rejects(s.sup.startRecording(9, AREA), (e: unknown) => e instanceof Refusal && e.status === 409 && /in use by eval z1-dragon-from-nothing.*its recording was not started/.test(e.message));
  await assert.rejects(s.sup.stopRecording(9, {}), (e: unknown) => e instanceof Refusal && e.status === 409);
  await assert.rejects(s.sup.askStatus(9), (e: unknown) => e instanceof Refusal && e.status === 409 && /in use by eval z1/.test(e.message));
  const view = await s.sup.recordings(9);
  assert.equal(view.status, null);
  assert.equal(s.rcon.connects.length, 0);
  const still = inspectLock(target(9), { dir: s.locks, probe: alive });
  assert.equal(still.state === "held" && still.holder.job, "eval z1-dragon-from-nothing/brain, 1 run(s)", "their lock stays theirs");
  theirs.release();
});

test("only on a server up, healthy and with ServerReplay: a vanilla or Fabric-only server, one that is down or unhealthy, is refused before the lock is taken", async () => {
  for (const [what, o, health] of [
    ["Fabric without the mod", { settings: { ...defaultSettings(BASE, COMPOSE).settings, replay: false } }, "healthy"],
    ["vanilla", { settings: { ...defaultSettings(BASE, COMPOSE).settings, type: "VANILLA" as const, replay: false } }, "healthy"],
    ["stopped", { running: false }, null],
    ["unhealthy", {}, "unhealthy"]
  ] as const) {
    const s = setup(o);
    s.container.health = health;
    await assert.rejects(s.sup.startRecording(9, AREA), (e: unknown) => e instanceof Refusal && e.status === 409, what);
    await assert.rejects(s.sup.askStatus(9), (e: unknown) => e instanceof Refusal && e.status === 409, what);
    const view = await s.sup.recordings(9);
    assert.equal(view.usable, false, what);
    assert.equal(s.rcon.connects.length, 0, what);
  }
  // A body outside the sets, and a stop of a name the supervisor does not track, are refused before anything.
  const s = setup();
  await assert.rejects(s.sup.startRecording(9, { ...AREA, dimension: "minecraft:overworld named x; stop" }), (e: unknown) => e instanceof Refusal && e.status === 422);
  for (const bad of [{ name: "run-0123456789ab" }, { name: "Base area" }, { name: 7 }, { name: "page", force: true }, []]) {
    await assert.rejects(s.sup.stopRecording(9, bad), (e: unknown) => e instanceof Refusal && e.status === 422, JSON.stringify(bad));
  }
  assert.equal(s.rcon.connects.length, 0);
});

test("review, point 3b and 5: an answer that never came leaves the page's recording as 'may be recording', with Stop; one the server already has is taken up, not lost", async () => {
  const lost = setup({ answer: (c) => (c.startsWith("replay start") ? new Error("RCON: no reply within 4000 ms") : undefined) });
  await assert.rejects(lost.sup.startRecording(9, AREA), (e: unknown) => e instanceof Refusal && e.status === 502 && /it may be recording; the card shows it with Stop/.test(e.message));
  assert.deepEqual((await lost.sup.state()).servers[8].recordings.map((r) => [r.name, r.state]), [["page", "unknown"]]);
  assert.equal(inspectLock(target(9), { dir: lost.locks, probe: alive }).state, "free", "the lock is given back after the timeout");

  // The server records the page's area already (started before this supervisor knew of it): tracked now, with Stop.
  const before = setup();
  before.setRecording(true);
  await assert.rejects(before.sup.startRecording(9, AREA), /records the page's area already: it is shown on the card now, with Stop/);
  assert.deepEqual((await before.sup.state()).servers[8].recordings.map((r) => [r.name, r.state]), [["page", "recording"]]);
  assert.equal((await before.sup.stopRecording(9, {})).stopped, true);

  // It follows the server: a container started again since it began ended it (saved at the stop).
  const follows = setup();
  await follows.sup.startRecording(9, AREA);
  follows.container.startedAt = "2026-11-26T10:00:00.000000000Z";
  follows.setRecording(false); // the restart ended it on the server too
  assert.deepEqual((await follows.sup.state()).servers[8].recordings, [], "restarted: the card no longer says it records");
  await follows.sup.startRecording(9, AREA);
  follows.container.running = false;
  assert.deepEqual((await follows.sup.state()).servers[8].recordings, [], "stopped: likewise");
});

test("disk: under 5 GiB free no recording is started; the listing gives the recordings' size and the free space", async () => {
  const s = setup({ free: 4 * 1024 ** 3 });
  await assert.rejects(s.sup.startRecording(9, AREA), (e: unknown) => e instanceof Refusal && e.status === 409 && /4\.0 GiB free, under 5 GiB/.test(e.message));
  assert.equal(s.rcon.connects.length, 0);
  const dir = path.join(s.root, "server-data-9", "recordings", "chunks", "page");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "a.mcpr"), Buffer.alloc(3000));
  const view = await s.sup.recordings(9);
  assert.equal(view.totalBytes, 3000);
  assert.equal(view.freeBytes, 4 * 1024 ** 3);
});

test("rconLock: no password, nothing tried; a command not of the supervisor's form is never sent; a throw after an answer sends nothing further", async () => {
  let acquired = 0;
  const acquire = () => (acquired++, { release: () => undefined });
  await assert.rejects(sendUnderLock(9, "supervisor: x", ["replay status"], "nothing done", { password: "", acquire }), /RCON_PASSWORD is not set/);
  for (const bad of [["replay status\nstop"], ["/op Evil"], [], ["a", "b", "c", "d", "e"]]) await assert.rejects(sendUnderLock(9, "supervisor: x", bad, "nothing done", { password: PASSWORD, acquire }));
  await assert.rejects(sendUnderLock(9, "someone else", ["replay status"], "nothing done", { password: PASSWORD, acquire }));
  assert.equal(acquired, 0);
  const sent: string[] = [];
  const connect = async (): Promise<RconLike> => ({ send: async (c: string) => (sent.push(c), "Unknown command"), close: () => undefined });
  const marked: number[] = [];
  await assert.rejects(
    sendUnderLock(9, "supervisor: x", ["difficulty easy", "replay status"], "nothing done", {
      password: PASSWORD,
      acquire,
      connect,
      beforeSend: (i) => void marked.push(i),
      afterAnswer: () => {
        throw new Error("not confirmed");
      }
    }),
    /not confirmed/
  );
  assert.deepEqual(sent, ["difficulty easy"], "the second command is never sent");
  assert.deepEqual(marked, [0]);
});

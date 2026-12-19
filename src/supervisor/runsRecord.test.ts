// Stage 6: a run that is recorded (runs.ts with the test box, fakeBox.ts, and recordingKeeper.ts): the
// difficulty and the recording's start on one connection under the server's lock, the difficulty confirmed
// before the start is sent; refused before its 202 on a server without ServerReplay or under 5 GiB free;
// the recording tracked from the moment its start is sent, stopped under the lock once the run's container
// has ended (or the run never started), never on a server that is down, tried again later while the lock is
// another's, said as failed after five answers that are no stop. The RCON is recorded; one test runs the real
// path through sendUnderLock with the lock's own code and a recorded connection.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { inspectLock, tryAcquire, type ProcessProbe } from "../server/lock";
import { poolServer } from "../server/pool";
import type { ActivityInput } from "./activity";
import { secretValues } from "./config";
import type { RconLike } from "./difficulty";
import { evalCatalog } from "./evalCatalog";
import { FakeBox, boxContainer, composeCommand, dashboardContainer, poolContainer } from "./fakeBox";
import { AFTER_TIMEOUT_MS, BACKOFF_MS, MAX_STOP_TRIES, RECORDINGS_FILE_NAME, RecordingKeeper, type ServerLook } from "./recordingKeeper";
import { beforeLines, checkRun, knownProviders, type RunContext } from "./runDescription";
import { RECORD_JOB, Runs, type RunsOptions } from "./runs";
import { Refusal } from "./supervisor";

const SECRETS = secretValues({ RCON_PASSWORD: "rcon-secret-4711", OPENAI_API_KEY: "sk-openai-0123456789" }, "a".repeat(64));
const CTX: RunContext = { providers: knownProviders({ OPENAI_API_KEY: "sk-openai-0123456789" }, null), maxPlayers: 8, baseUrlSet: false, providersFile: null };
const Z1 = { kind: "eval", server: 6, scenario: "z1-dragon-from-nothing", evalAgent: "brain", runs: 1, chat: "on", gate: false, buildImage: false, origin: "300,-40", record: true, recordRadius: 2 };
const UP: ServerLook = { running: true, health: "healthy", startedAt: "2026-11-26T08:00:00Z", replay: true, dataDir: "C:/worlds/server-data-6" };
const alive: ProcessProbe = { hostname: "this-pc", startedAt: () => null, alive: () => true };

type Answer = (command: string) => string | Error;
const ANSWERS: Answer = (c) => {
  if (c.startsWith("difficulty")) return "The difficulty has been set to Easy";
  if (c.startsWith("replay start chunks")) return "Successfully started chunk replay: 3f1c";
  if (c.startsWith("replay stop chunks named run-")) return `Successfully stopped chunk recording '${c.split(" ").at(-1)}'`;
  return "Unknown command";
};

function setup(more: Partial<RunsOptions> = {}, o: { answer?: Answer; busyTimes?: number; look?: () => ServerLook | null } = {}) {
  const box = new FakeBox([boxContainer(), dashboardContainer(), poolContainer(6)]);
  let ids = 0;
  const order: string[] = [];
  const sent: Array<{ n: number; job: string; commands: string[] }> = [];
  const lines: ActivityInput[] = [];
  const state = { busy: o.busyTimes ?? 0, answer: o.answer ?? ANSWERS };
  const docker: RunsOptions["docker"] = async (args, options) => {
    if (args[0] === "compose") order.push(composeCommand(args) ?? "?");
    return box.run(args, options);
  };
  const runs = new Runs({
    docker,
    checkout: "C:/checkout",
    composeFile: "C:/checkout/compose.agent.yaml",
    supervisorId: "5e0000000001",
    image: "voxelborne-box:0123456789",
    composeEnv: () => ({}),
    context: () => CTX,
    secrets: SECRETS,
    lock: () => ({ state: "free" }),
    server: async () => ({ up: true }),
    envFileExists: () => true,
    codeVersion: () => evalCatalog().version,
    newId: () => (++ids).toString(16).padStart(12, "b"),
    setDifficulty: async () => {
      throw new Error("a recorded run sets its difficulty in the recording's step");
    },
    replayOn: async () => true,
    serverLook: async () => (o.look ? o.look() : UP),
    freeBytes: () => 100 * 1024 ** 3,
    serverRcon: async (n, job, commands, what, hooks) => {
      if (state.busy > 0) {
        state.busy--;
        throw new Refusal(409, `server ${n} is in use by eval x: ${what}`);
      }
      const answers: string[] = [];
      for (const [i, c] of commands.entries()) {
        hooks?.beforeSend?.(i, c);
        const a = state.answer(c);
        order.push(c.split(" ").slice(0, 2).join(" "));
        if (a instanceof Error) {
          sent.push({ n, job, commands: commands.slice(0, answers.length + 1) });
          throw a;
        }
        answers.push(a);
        try {
          hooks?.afterAnswer?.(i, a);
        } catch (error) {
          sent.push({ n, job, commands: commands.slice(0, i + 1) });
          throw error;
        }
      }
      sent.push({ n, job, commands });
      return answers;
    },
    record: (line) => void lines.push(line),
    recordingCheckMs: 60_000,
    ...more
  });
  return { runs, box, order, sent, lines, state };
}

const endRun = (box: FakeBox, id: string): void => {
  const c = box.containers.find((x) => x.Name === `/voxelborne-run-${id}`);
  assert.ok(c);
  c.Running = false;
  c.Status = "exited";
  c.FinishedAt = "2026-11-26T12:00:00.000000001Z";
};

test("a recorded eval: the difficulty, then the recording's start, in one step under the lock before the container; the area around the eval's origin", async () => {
  const { runs, order, sent, lines } = setup();
  const accepted = await runs.start(Z1, "browser-1");
  await runs.idle();
  assert.deepEqual(order, ["difficulty easy", "replay start", "run"], "one locked step, then the container");
  assert.deepEqual(sent, [{ n: 6, job: `supervisor: difficulty easy and recording before run ${accepted.id}`, commands: ["difficulty easy", `replay start chunks around 18 -3 radius 2 in minecraft:overworld named run-${accepted.id}`] }]);
  assert.match(sent[0].job, RECORD_JOB);
  assert.deepEqual(runs.recordingsOn(6).map((r) => [r.name, r.run, r.state, r.area.cx, r.area.cz]), [[`run-${accepted.id}`, accepted.id, "recording", 18, -3]]);
  assert.deepEqual((await runs.list()).recordings.map((r) => r.run), [accepted.id], "Running shows it");
  assert.deepEqual(
    lines.map((l) => [l.action, l.outcome]),
    [
      ["run-recording", "ok"],
      ["run-container", "ok"]
    ]
  );
  await runs.close();
});

test("an agent's run records too (no difficulty), around 0,0 by default; the review says each step and that the area is fixed", async () => {
  const { runs, sent } = setup();
  const d = { kind: "agent", server: 6, bots: ["Alex"], record: true, buildImage: false };
  const accepted = await runs.start(d, "browser-1");
  await runs.idle();
  assert.deepEqual(sent.map((s) => [s.job, s.commands]), [[`supervisor: recording before run ${accepted.id}`, [`replay start chunks around 0 0 radius 4 in minecraft:overworld named run-${accepted.id}`]]]);
  const lines = beforeLines(checkRun(d, CTX));
  assert.ok(lines.some((l) => /^Take server 6's lock, start ServerReplay's recording of the chunks 4 around the block 0,0 in the overworld \(named run-<its id>\) \(one RCON command\), give the lock back\.$/.test(l)), lines.join("\n"));
  assert.ok(lines.some((l) => /does not follow the bot.*Its file grows until it is stopped/.test(l)));
  assert.ok(lines.some((l) => /^Once the run's container has ended and the server's lock is free: stop the recording under the lock/.test(l)));
  await runs.close();
});

test("refused before its 202 on a server without ServerReplay, and under 5 GiB free: nothing locked, nothing made", async () => {
  const a = setup({ replayOn: async () => false });
  await assert.rejects(a.runs.start(Z1, "browser-1"), (e: unknown) => e instanceof Refusal && e.status === 409 && /runs without ServerReplay, so this run cannot be recorded/.test(e.message));
  const b = setup({ freeBytes: () => 2 * 1024 ** 3 });
  await assert.rejects(b.runs.start(Z1, "browser-1"), (e: unknown) => e instanceof Refusal && e.status === 409 && /2\.0 GiB free, under 5 GiB/.test(e.message));
  for (const s of [a, b]) {
    await s.runs.idle();
    assert.deepEqual(s.order, []);
    assert.deepEqual(s.sent, []);
    assert.equal((await s.runs.list()).runs.length, 0);
  }
});

test("review, point 3a: a difficulty the server does not confirm: the start is never sent, nothing is tracked, the run does not start", async () => {
  const s = setup({}, { answer: (c) => (c.startsWith("difficulty") ? "Unknown command" : ANSWERS(c)) });
  const accepted = await s.runs.start(Z1, "browser-1");
  await s.runs.idle();
  assert.deepEqual(s.order, ["difficulty easy"], "no start, no container");
  assert.deepEqual(s.runs.recordingsOn(6), []);
  const view = (await s.runs.list()).runs.find((r) => r.id === accepted.id);
  assert.equal(view?.state, "failed");
  assert.match(view?.ended ?? "", /^it never started: server 6 did not confirm the difficulty easy .*no recording was started$/);
  await s.runs.close();
});

test("a start the server does not confirm: the run does not start and nothing is tracked; a start whose answer never came, or a container that failed: the recording is stopped at once", async () => {
  const refused = setup({}, { answer: (c) => (c.startsWith("replay start") ? "Unknown or incomplete command" : ANSWERS(c)) });
  const a = await refused.runs.start(Z1, "browser-1");
  await refused.runs.idle();
  assert.ok(!refused.order.includes("run"), "no container");
  const view = (await refused.runs.list()).runs.find((r) => r.id === a.id);
  assert.match(view?.ended ?? "", /^it never started: server 6 did not start the recording \(it answered: Unknown or incomplete command\): the run does not start$/);
  assert.deepEqual(refused.runs.recordingsOn(6), [], "the server said it did not start: not tracked");
  await refused.runs.close();

  // Review, point 3b: the answer to the start never came: it may be recording; the run does not start, so it is stopped.
  const lost = setup({}, { answer: (c) => (c.startsWith("replay start") ? new Error("RCON: no reply within 4000 ms") : ANSWERS(c)) });
  const b = await lost.runs.start(Z1, "browser-1");
  await lost.runs.idle();
  assert.deepEqual(
    lost.sent.map((x) => x.commands.at(-1)),
    [`replay start chunks around 18 -3 radius 2 in minecraft:overworld named run-${b.id}`, `replay stop chunks named run-${b.id}`],
    "tracked from the moment its start was sent, then stopped"
  );
  assert.deepEqual(lost.runs.recordingsOn(6), []);
  await lost.runs.close();

  const failing = setup();
  failing.box.composeFails = "Error response from daemon: no space left on device";
  const c = await failing.runs.start(Z1, "browser-1");
  await failing.runs.idle();
  assert.deepEqual(
    failing.sent.map((x) => x.commands.at(-1)),
    [`replay start chunks around 18 -3 radius 2 in minecraft:overworld named run-${c.id}`, `replay stop chunks named run-${c.id}`],
    "started, then stopped when the container failed"
  );
  assert.deepEqual(failing.runs.recordingsOn(6), []);
  assert.deepEqual(failing.lines.at(-1), { by: "browser-1", action: "run-recording-end", run: c.id, server: 6, kind: "eval", outcome: "ok", status: 200 });
  await failing.runs.close();
});

test("the run's end: stopped under the lock once its container ended, once; the lock another's: it waits, and the card says why", async () => {
  const s = setup({}, { busyTimes: 0 });
  const accepted = await s.runs.start(Z1, "browser-1");
  await s.runs.idle();
  await s.runs.keeper.tick();
  assert.equal(s.sent.length, 1, "still running: nothing is stopped");
  endRun(s.box, accepted.id);
  s.state.busy = 1;
  await s.runs.keeper.tick();
  assert.equal(s.sent.length, 1, "the lock was another's: not sent");
  const waiting = s.runs.recordingsOn(6)[0];
  assert.equal(waiting.state, "stopping");
  assert.match(waiting.waiting ?? "", /^waiting for the server's lock; next try at \d\d:\d\d:\d\d$/);
  // The next try is not before its time.
  await s.runs.keeper.tick();
  assert.equal(s.sent.length, 1);
  // Its time come (the keeper's clock moved on): stopped, once.
  const t = s.runs.keeper["tracked"][0];
  t.nextAt = 0;
  await s.runs.keeper.tick();
  assert.deepEqual(s.sent.at(-1), { n: 6, job: `supervisor: recording end after run ${accepted.id}`, commands: [`replay stop chunks named run-${accepted.id}`] });
  assert.deepEqual(s.runs.recordingsOn(6), []);
  assert.equal(s.lines.filter((l) => l.action === "run-recording-end").length, 1);
  await s.runs.keeper.tick();
  await s.runs.list();
  assert.equal(s.sent.filter((x) => x.commands[0].startsWith("replay stop")).length, 1, "never again for this run");
  // Review, point 3c: removing the ended run does not lose a stop (none is due now), and none is sent again.
  await s.runs.close();
});

test("review, point 3e: an unhealthy server still runs and records; only one with no running container ended it (saved at its stop)", async () => {
  let look: ServerLook | null = { ...UP, health: "unhealthy" };
  const s = setup({}, { look: () => look });
  const accepted = await s.runs.start(Z1, "browser-1");
  await s.runs.idle();
  endRun(s.box, accepted.id);
  s.state.answer = (c) => (c.startsWith("replay stop") ? new Error("RCON: no reply within 4000 ms") : ANSWERS(c));
  await s.runs.keeper.tick();
  assert.equal(s.runs.recordingsOn(6).length, 1, "unhealthy: still tracked");
  assert.match(s.runs.recordingsOn(6)[0].waiting ?? "", /^RCON did not answer in time/);
  look = null;
  s.runs.keeper["tracked"][0].nextAt = 0;
  const before = s.sent.length;
  await s.runs.keeper.tick();
  assert.equal(s.sent.length, before, "a server that is down: nothing is sent");
  assert.deepEqual(s.runs.recordingsOn(6), []);
  assert.equal(s.lines.at(-1)?.action, "run-recording-end");
  await s.runs.close();
});

test("review, point 2: a Docker error in the watch does not reject; it is tried again at the next look", async () => {
  let fail = true;
  const s = setup({}, {
    look: () => {
      if (fail) throw new Error("Error: No such object: voxelborne-server-6-mc-1");
      return UP;
    }
  });
  const accepted = await s.runs.start(Z1, "browser-1").catch(() => null);
  // The start reads the server too: with Docker failing the start fails, and nothing rejects in the background.
  await s.runs.idle();
  fail = false;
  const ok = await s.runs.start({ ...Z1, server: 6 }, "browser-1");
  await s.runs.idle();
  endRun(s.box, ok.id);
  fail = true;
  await s.runs.keeper.tick(); // throws inside: caught
  assert.equal(s.runs.recordingsOn(6).length, 1, "kept");
  fail = false;
  await s.runs.keeper.tick();
  assert.deepEqual(s.runs.recordingsOn(6), [], "stopped at the next look");
  void accepted;
  await s.runs.close();
});

test("the real path: Runs' RCON through sendUnderLock, under the lock's own code, the password from the checkout's .env", async () => {
  const locks = fs.mkdtempSync(path.join(os.tmpdir(), "mc-record-real-"));
  const sentAt: Array<{ command: string; job: string | null; password: string }> = [];
  const connect = async (c: { password: string }): Promise<RconLike> => ({
    send: async (command: string) => {
      const lock = inspectLock({ host: "127.0.0.1", port: poolServer(6).gamePort, server: 6 }, { dir: locks, probe: alive });
      sentAt.push({ command, job: lock.state === "held" ? lock.holder.job : null, password: c.password });
      return ANSWERS(command) as string;
    },
    close: () => undefined
  });
  const s = setup({ serverRcon: undefined, envFile: () => ({ RCON_PASSWORD: "rcon-secret-4711" }), lockedRcon: { connect, acquire: (t, job) => tryAcquire(t, job, { dir: locks, probe: alive }) } });
  const accepted = await s.runs.start(Z1, "browser-1");
  await s.runs.idle();
  assert.deepEqual(
    sentAt.map((x) => [x.command.split(" ").slice(0, 2).join(" "), x.job, x.password]),
    [
      ["difficulty easy", `supervisor: difficulty easy and recording before run ${accepted.id}`, "rcon-secret-4711"],
      ["replay start", `supervisor: difficulty easy and recording before run ${accepted.id}`, "rcon-secret-4711"]
    ]
  );
  assert.equal(inspectLock({ host: "127.0.0.1", port: poolServer(6).gamePort, server: 6 }, { dir: locks, probe: alive }).state, "free");
  assert.deepEqual(s.runs.recordingsOn(6).map((r) => r.state), ["recording"]);
  await s.runs.close();
});

test("the live test's finding: one password for the supervisor; a checkout with no .env of its own (a worktree) still stops what was started", async () => {
  const locks = fs.mkdtempSync(path.join(os.tmpdir(), "mc-record-pass-"));
  const passwords: string[] = [];
  const connect = async (c: { password: string }): Promise<RconLike> => ({
    send: async (command: string) => {
      passwords.push(c.password);
      return command.startsWith("replay stop") ? "Successfully stopped chunk recording 'page'" : "Unknown command";
    },
    close: () => undefined
  });
  const lockedRcon: RunsOptions["lockedRcon"] = { connect, acquire: (t, job) => tryAcquire(t, job, { dir: locks, probe: alive }) };
  // As on server 9, 2026-11-26: the Servers part had started the page's recording with the environment's
  // password; its stop goes through the keeper, which is the runs', and the runs read only the checkout's .env.
  const worktree = setup({ serverRcon: undefined, envFile: () => ({}), rconPassword: () => "rcon-secret-4711", lockedRcon });
  assert.equal(await worktree.runs.keeper.stopNow(6, "page"), "stopped");
  assert.deepEqual(passwords, ["rcon-secret-4711"]);
  await worktree.runs.close();

  // With no such source the checkout's .env is the one, as before; none at all refuses before anything is connected.
  const own = setup({ serverRcon: undefined, envFile: () => ({ RCON_PASSWORD: " from-the-file " }), lockedRcon });
  assert.equal(await own.runs.keeper.stopNow(6, "page"), "stopped");
  assert.deepEqual(passwords, ["rcon-secret-4711", "from-the-file"]);
  await own.runs.close();
  const none = setup({ serverRcon: undefined, envFile: () => ({}), rconPassword: () => "", lockedRcon });
  await assert.rejects(none.runs.keeper.stopNow(6, "page"), /RCON_PASSWORD is not set/);
  assert.equal(passwords.length, 2, "nothing was connected");
  await none.runs.close();
});

// ---- the keeper alone: its file, its waits, its queue ------------------------------------------

function keeper(o: { dir?: string | null; answer?: Answer; look?: () => ServerLook | null; running?: boolean } = {}) {
  let now = Date.parse("2026-11-26T09:00:00.000Z");
  const sent: string[] = [];
  const lines: ActivityInput[] = [];
  const k = new RecordingKeeper({
    dir: o.dir ?? null,
    rcon: async (_n, _job, commands) => {
      const a = (o.answer ?? ANSWERS)(commands[0]);
      sent.push(commands[0]);
      if (a instanceof Error) throw a;
      return [a];
    },
    server: async () => (o.look ? o.look() : UP),
    runRunning: async () => o.running ?? false,
    note: (l) => void lines.push(l),
    now: () => now
  });
  return { k, sent, lines, advance: (ms: number) => void (now += ms) };
}

const AREA = { cx: 0, cz: 0, radius: 2, dimension: "minecraft:overworld" as const };
const RUN = { server: 6, name: "run-0123456789ab", run: "0123456789ab", by: "browser-1", kind: "eval" as const, area: AREA, containerStartedAt: UP.startedAt };

test("review, point 6: a stop waits 30 s, 1, 2, 5, 10 minutes, then 10 minutes; after an RCON timeout at least a minute", async () => {
  const k = keeper({ answer: (c) => (c.startsWith("replay stop") ? new Refusal(409, "server 6 is in use by eval x: tried again") : "Unknown command") });
  k.k.begin(RUN);
  k.k.confirm(6, RUN.name);
  const waits: number[] = [];
  for (let i = 0; i < 7; i++) {
    await k.k.tick();
    const t = k.k["tracked"][0];
    waits.push(t.nextAt - Date.parse("2026-11-26T09:00:00.000Z") - (waits.reduce((a, b) => a + b, 0)));
    k.advance(waits.at(-1) as number);
  }
  assert.deepEqual(waits, [...BACKOFF_MS, 600_000, 600_000]);
  const t = keeper({ answer: () => new Error("RCON: no reply within 4000 ms") });
  t.k.begin(RUN);
  await t.k.tick();
  assert.equal(t.k["tracked"][0].nextAt - Date.parse("2026-11-26T09:00:00.000Z"), Math.max(BACKOFF_MS[1], AFTER_TIMEOUT_MS));
});

test("review, point 3d: an answer that is no stop is tried again; after five it is said as failed and kept shown", async () => {
  const k = keeper({ answer: () => "Unknown command" });
  k.k.begin(RUN);
  for (let i = 0; i < MAX_STOP_TRIES + 2; i++) {
    k.k["tracked"][0] && (k.k["tracked"][0].nextAt = 0);
    await k.k.tick();
  }
  assert.equal(k.sent.length, MAX_STOP_TRIES, "five tries, then no more by itself");
  assert.deepEqual(k.k.views(6).map((v) => v.state), ["stop-failed"]);
  assert.deepEqual(k.lines.map((l) => [l.action, l.outcome]), [["run-recording-end", "failed"]]);
});

test("review, points 3f and 6: kept in SUPERVISOR_DIR; a keeper started again stops what the file names, and never a run's end twice", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-keeper-"));
  const first = keeper({ dir, running: true });
  first.k.begin(RUN);
  first.k.confirm(6, RUN.name);
  assert.ok(fs.existsSync(path.join(dir, RECORDINGS_FILE_NAME)));
  await first.k.close();
  // The supervisor started again; the run ended meanwhile.
  const again = keeper({ dir, running: false });
  assert.deepEqual(again.k.views(6).map((v) => [v.name, v.state]), [[RUN.name, "recording"]], "read from the file, with no page asked");
  await again.k.tick();
  assert.deepEqual(again.sent, [`replay stop chunks named ${RUN.name}`]);
  assert.deepEqual(again.k.views(6), []);
  assert.ok(again.k.endedRun(RUN.run));
  const third = keeper({ dir });
  assert.ok(third.k.endedRun(RUN.run), "remembered as done");
  await third.k.tick();
  assert.deepEqual(third.sent, []);
  // A file that cannot be read is said and never written over.
  fs.writeFileSync(path.join(dir, RECORDINGS_FILE_NAME), "{broken");
  const broken = keeper({ dir });
  assert.match(broken.k.problem ?? "", /cannot be read/);
  broken.k.begin(RUN);
  assert.equal(fs.readFileSync(path.join(dir, RECORDINGS_FILE_NAME), "utf8"), "{broken");
});

test("review, point 6: one queue per server; its uses never overlap", async () => {
  const k = keeper();
  const log: string[] = [];
  const job = (name: string, ms: number) => k.k.serial(6, async () => {
    log.push(`${name}+`);
    await new Promise((r) => setTimeout(r, ms));
    log.push(`${name}-`);
  });
  assert.equal(k.k.active(6), false);
  const all = Promise.all([job("a", 30), job("b", 1), job("c", 10)]);
  assert.equal(k.k.active(6), true, "counted from the moment it is queued");
  await all;
  assert.deepEqual(log, ["a+", "a-", "b+", "b-", "c+", "c-"]);
  assert.equal(k.k.active(6), false);
  // A failing use does not stop the queue.
  await assert.rejects(k.k.serial(6, async () => Promise.reject(new Error("x"))));
  assert.equal(await k.k.serial(6, async () => 7), 7);
});

test("review, point 3c: a stop that is due outlives its run's entry: removing the ended run does not lose it", async () => {
  const s = setup();
  const accepted = await s.runs.start(Z1, "browser-1");
  await s.runs.idle();
  endRun(s.box, accepted.id);
  s.state.busy = 1;
  await s.runs.keeper.tick();
  assert.equal(s.runs.recordingsOn(6)[0]?.state, "stopping");
  await s.runs.remove(accepted.id, false);
  await s.runs.idle();
  assert.equal((await s.runs.list()).runs.some((r) => r.id === accepted.id), false, "the run is gone from the list");
  s.runs.keeper["tracked"][0].nextAt = 0;
  await s.runs.keeper.tick();
  assert.deepEqual(s.sent.at(-1)?.commands, [`replay stop chunks named run-${accepted.id}`]);
  assert.deepEqual(s.runs.recordingsOn(6), []);
  await s.runs.close();
});

import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { COMPOSE_FILE } from "./dockerPool";
import {
  DOCKER_HEADROOM_BYTES,
  MAX_SERVERS,
  POOL_NUMBER_PATTERN,
  SERVER_HEAP_BYTES,
  SERVER_MEMORY_BYTES,
  firstOutOfMemory,
  isPoolNumber,
  memoryFit,
  memoryNeeded,
  memoryRule,
  parseDockerBytes,
  parseServerNumber,
  plainPoolNumber,
  poolNumbers,
  poolServer,
  portsPinned,
  selectServer,
  serverForGamePort,
  serverForProject
} from "./pool";
import { UNKNOWN_FILE_LIMIT_FLOOR, expectedSeconds, fileTimeLimitSeconds, fileTimeLimits, longestFirst, parseTap, planShards } from "./shardPlan";

const GIB = 1024 ** 3;

test("server 1 is today's server; server n shifts both ports and has its own project and world", () => {
  assert.deepEqual(poolServer(1), { n: 1, project: "voxelborne-server", container: "voxelborne-server-mc-1", dataDir: "server-data", gamePort: 25565, rconPort: 25575 });
  assert.deepEqual(poolServer(3), { n: 3, project: "voxelborne-server-3", container: "voxelborne-server-3-mc-1", dataDir: "server-data-3", gamePort: 25567, rconPort: 25577 });
  assert.throws(() => poolServer(0));
  assert.throws(() => poolServer(17), /1 to 16/);
  assert.throws(() => poolServer(2.5));
  assert.equal(serverForGamePort(25568), 4);
  assert.equal(serverForGamePort(25600), null);
  assert.equal(serverForProject("voxelborne-server"), 1);
  assert.equal(serverForProject("voxelborne-server-2"), 2);
  assert.equal(serverForProject("voxelborne-server-12"), 12);
  assert.equal(serverForProject("voxelborne-server-16"), 16);
  assert.equal(serverForProject("voxelborne-server-17"), null);
  assert.equal(serverForProject("voxelborne-server-012"), null);
  assert.equal(serverForProject("voxelborne-server-1"), null);
  assert.equal(serverForProject("other-project"), null);
});

test("pool1: servers 1 to 9 keep their ports, 10 to 16 are on 25600 + n and 25700 + n, no port twice", () => {
  assert.equal(MAX_SERVERS, 16);
  // The old line, exactly as before: locks, memory directories and labels hang on these.
  for (let n = 1; n <= 9; n++) {
    const s = poolServer(n);
    assert.deepEqual([s.gamePort, s.rconPort], [25564 + n, 25574 + n], `server ${n}`);
  }
  assert.deepEqual([poolServer(9).gamePort, poolServer(9).rconPort], [25573, 25583]);
  assert.deepEqual(poolServer(10), { n: 10, project: "voxelborne-server-10", container: "voxelborne-server-10-mc-1", dataDir: "server-data-10", gamePort: 25610, rconPort: 25710 });
  assert.deepEqual([poolServer(12).gamePort, poolServer(12).rconPort], [25612, 25712]);
  assert.deepEqual([poolServer(16).gamePort, poolServer(16).rconPort], [25616, 25716]);
  // Every port once, all between 25565 and 25716: clear of the dashboards' and the pipeline's (8766 to 8780)
  // and of Windows' dynamic range (49152 and up).
  const ports = poolNumbers().flatMap((n) => [poolServer(n).gamePort, poolServer(n).rconPort]);
  assert.equal(new Set(ports).size, 2 * MAX_SERVERS);
  assert.ok(ports.every((p) => p >= 25565 && p <= 25716), "all in 25565 to 25716");
  // The round trip: each game port gives its server back; an RCON port, a port between the ranges or past the last, none.
  for (const n of poolNumbers()) {
    assert.equal(serverForGamePort(poolServer(n).gamePort), n, `server ${n}`);
    assert.equal(serverForGamePort(poolServer(n).rconPort), null, `server ${n}'s RCON port is no game port`);
  }
  for (const port of [25564, 25574, 25584, 25599, 25600, 25601, 25609, 25617, 25700, 25710, 25716, 25565.5]) assert.equal(serverForGamePort(port), null, String(port));
});

test("pool1: a server's number, checked and written plainly; the pattern of the lock jobs' texts", () => {
  assert.deepEqual(poolNumbers(), Array.from({ length: 16 }, (_, i) => i + 1));
  for (const n of [1, 9, 10, 16]) assert.equal(isPoolNumber(n), true, String(n));
  for (const n of [0, 17, -1, 2.5, Number.NaN, "3", null, undefined]) assert.equal(isPoolNumber(n), false, String(n));
  assert.equal(plainPoolNumber("7"), 7);
  assert.equal(plainPoolNumber("12"), 12);
  assert.equal(plainPoolNumber("16"), 16);
  for (const raw of ["0", "17", "07", "012", "+7", " 7", "7 ", "1e1", "10.0", "", "99"]) assert.equal(plainPoolNumber(raw), null, JSON.stringify(raw));
  assert.equal(parseServerNumber("12"), 12);
  assert.throws(() => parseServerNumber("17"), /from 1 to 16/);
  const whole = new RegExp(`^server ${POOL_NUMBER_PATTERN}$`);
  for (const n of poolNumbers()) assert.ok(whole.test(`server ${n}`), String(n));
  for (const raw of ["0", "17", "01", "100", "1x", "", "9 "]) assert.equal(whole.test(`server ${raw}`), false, JSON.stringify(raw));
});

test("without MC_SERVER the ports come from the environment as before", () => {
  assert.deepEqual(selectServer({}), { server: 1, mcPort: 25565, rconPort: 25575, source: "default" });
  const dotenv = { MC_PORT: "25565", RCON_PORT: "25575" };
  assert.equal(selectServer({ ...dotenv }, dotenv).mcPort, 25565);
  // A server outside the pool, set in .env, keeps working.
  const custom = selectServer({ MC_PORT: "30000", RCON_PORT: "30010" }, { MC_PORT: "30000", RCON_PORT: "30010" });
  assert.deepEqual([custom.server, custom.mcPort, custom.rconPort], [null, 30000, 30010]);
});

test("MC_SERVER picks the pool server over .env's ports, but ports set in the shell win", () => {
  const dotenv = { MC_PORT: "25565", RCON_PORT: "25575" };
  // The shell's environment after dotenv: .env's values plus MC_SERVER.
  const s2 = selectServer({ ...dotenv, MC_SERVER: "2" }, dotenv);
  assert.deepEqual(s2, { server: 2, mcPort: 25566, rconPort: 25576, source: "MC_SERVER=2" });
  // MC_SERVER in .env (a worktree's) beside the old MC_PORT line.
  const fromFile = { ...dotenv, MC_SERVER: "3" };
  assert.equal(selectServer({ ...fromFile }, fromFile).mcPort, 25567);
  // The shell sets MC_PORT: it wins, RCON still follows MC_SERVER.
  const pinned = selectServer({ MC_PORT: "25568", RCON_PORT: "25575", MC_SERVER: "2" }, dotenv);
  assert.deepEqual([pinned.server, pinned.mcPort, pinned.rconPort], [4, 25568, 25576]);
  assert.match(pinned.source, /MC_PORT from the shell/);
  assert.throws(() => selectServer({ MC_SERVER: "x" }), /MC_SERVER must be/);
  assert.throws(() => selectServer({ MC_SERVER: "17" }), /1 to 16/);
  // Server 12 (pool1): its ports from the second range; .env's MC_PORT line gives way as for any server.
  assert.deepEqual(selectServer({ ...dotenv, MC_SERVER: "12" }, dotenv), { server: 12, mcPort: 25612, rconPort: 25712, source: "MC_SERVER=12" });
  // A game port of the second range set in the shell names its server.
  assert.equal(selectServer({ MC_PORT: "25611", MC_SERVER: "2" }, dotenv).server, 11);
});

test("ports are pinned only when the shell set them", () => {
  const dotenv = { MC_PORT: "25565", RCON_PORT: "25575" };
  assert.equal(portsPinned({ ...dotenv }, dotenv), false);
  assert.equal(portsPinned({ ...dotenv, MC_PORT: "25570" }, dotenv), true);
  assert.equal(portsPinned({ RCON_PORT: "25575" }, {}), true);
});

test("memory (pool1): 3.8 GiB a server (the 2.5 GiB heap and 1.3 GiB of the JVM's own) plus 1.5 GiB headroom", () => {
  assert.equal(SERVER_MEMORY_BYTES, 3.8 * GIB);
  assert.equal(DOCKER_HEADROOM_BYTES, 1.5 * GIB);
  assert.equal(memoryRule(), "3.8 GiB each plus 1.5 GiB headroom");
  // Docker's 31.0 GiB VM of 2026-11-29 (WSL's default, half the PC's 64 GB): seven of them (the nine
  // up then held 27.3 GiB with their 2 GiB heaps, 2.3 GiB left).
  const vm31 = 33324744704;
  assert.equal(memoryFit(1, vm31).fits, 7);
  assert.deepEqual(memoryFit(7, vm31), { fits: 7, needBytes: memoryNeeded(7), ok: true });
  assert.equal(memoryFit(8, vm31).ok, false);
  // A 44 GB VM (.wslconfig memory=44GB; MemTotal about 43.1 GiB, as 31.0 is of today's 31.7): ten.
  const vm44 = 43.1 * GIB;
  assert.equal(memoryFit(1, vm44).fits, 10);
  assert.equal(memoryFit(10, vm44).ok, true);
  assert.equal(memoryFit(11, vm44).ok, false);
  // Twelve need 47.1 GiB.
  assert.equal((memoryNeeded(12) / GIB).toFixed(1), "47.1");
  assert.equal(memoryFit(12, 47.1 * GIB).ok, true);
  // Never more than the pool has places.
  assert.equal(memoryFit(1, 1024 * GIB).fits, MAX_SERVERS);
  assert.equal(memoryFit(1, 2 * GIB).fits, 0);
});

test("pool1: compose.yaml's heap is the memory check's (MEMORY and SERVER_HEAP_BYTES change together)", () => {
  const text = fs.readFileSync(COMPOSE_FILE, "utf8");
  const memory = /^\s*MEMORY:\s*"(\d+)([MG])"\s*$/m.exec(text);
  assert.ok(memory, "compose.yaml sets MEMORY in M or G");
  const bytes = Number(memory[1]) * (memory[2] === "G" ? GIB : 1024 ** 2);
  assert.equal(bytes, SERVER_HEAP_BYTES, `compose.yaml's MEMORY ${memory[1]}${memory[2]} is not pool.ts's SERVER_HEAP_BYTES`);
});

test("docker's memory figures", () => {
  assert.equal(parseDockerBytes("2.768GiB"), 2.768 * GIB);
  assert.equal(parseDockerBytes(" 91.22MiB "), 91.22 * 1024 ** 2);
  assert.equal(parseDockerBytes("1.5GB"), 1.5e9);
  assert.equal(parseDockerBytes("n/a"), null);
});

test("shards: longest file first onto the least loaded server", () => {
  const seconds = { a: 600, b: 400, c: 300, d: 200, e: 100 };
  const files = Object.keys(seconds);
  assert.deepEqual(longestFirst(files, seconds), ["a", "b", "c", "d", "e"]);
  const two = planShards(files, seconds, [1, 2]);
  assert.deepEqual(two.shards.map((s) => s.files), [["a", "d"], ["b", "c", "e"]]);
  assert.equal(two.wallSeconds, 800);
  // More servers than help: the longest file is the floor.
  const four = planShards(files, seconds, [1, 2, 3, 4]);
  assert.equal(four.wallSeconds, 600);
  assert.equal(four.floorFile, "a");
  assert.deepEqual(planShards(files, seconds, []).shards, []);
});

test("shards: measured times win over the table, unknown files get the mean", () => {
  const seconds = expectedSeconds(["a", "b", "new"], { a: 50 }, { a: 500, b: 150 });
  assert.deepEqual(seconds, { a: 50, b: 150, new: 100 });
  assert.deepEqual(expectedSeconds(["x"]), { x: 120 });
});

test("TAP: the closing counts and the failed tests", () => {
  const tap = [
    "TAP version 13",
    "# Subtest: perception",
    "    ok 1 - observe reports position",
    "    not ok 2 - blockAt sees states",
    "      ---",
    "      duration_ms: 12.5",
    "      ...",
    "not ok 1 - perception",
    "ok 2 - mining # SKIP",
    "1..2",
    "# tests 3",
    "# suites 1",
    "# pass 1",
    "# fail 1",
    "# cancelled 0",
    "# skipped 1",
    "# todo 0",
    "# duration_ms 4021.75"
  ].join("\n");
  const summary = parseTap(tap);
  assert.ok(summary);
  assert.deepEqual([summary.tests, summary.pass, summary.fail, summary.skipped, summary.durationMs], [3, 1, 1, 1, 4021.75]);
  assert.deepEqual(summary.failures, ["blockAt sees states", "perception"]);
  assert.equal(parseTap("TAP version 13\nok 1 - half a run"), null);
});

test("a test file's time limit in the shards: three times its expected time, five minutes at least (4o2)", () => {
  assert.equal(fileTimeLimitSeconds(240), 720);
  assert.equal(fileTimeLimitSeconds(30), 300);
  assert.equal(fileTimeLimitSeconds(0), 300);
  assert.equal(fileTimeLimitSeconds(Number.NaN), 300);
  assert.equal(fileTimeLimitSeconds(1300), 3900);
});

test("a server's log with an OutOfMemoryError: its time; none, null (4o2)", () => {
  const log = "[08:17:10] [Server thread/INFO]: Saving\n[109170.617s][warning][gc,alloc] Retried waiting for GCLocker\n[08:17:11] [Worker-Main-274/ERROR]: Caught exception in thread\njava.lang.OutOfMemoryError: Java heap space\n";
  assert.equal(firstOutOfMemory(log), "08:17:11");
  assert.equal(firstOutOfMemory("[08:00:00] [Server thread/INFO]: Done\n"), null);
  assert.equal(firstOutOfMemory("java.lang.OutOfMemoryError: Java heap space"), "?");
  assert.equal(firstOutOfMemory('[09:00:00] [Server thread/ERROR]: x\nException in thread "Netty Epoll" java.lang.OutOfMemoryError: Direct buffer memory'), "09:00:00");
  assert.equal(firstOutOfMemory("[09:00:01] [Worker-Main-2/ERROR]: Caught java.lang.OutOfMemoryError: Java heap space\r\n"), "09:00:01");
});

test("a player called OutOfMemoryError, or a chat line with the word, is no out-of-memory (ctl1)", () => {
  const lines = [
    "[12:00:00] [Server thread/INFO]: <Steve> OutOfMemoryError",
    "[12:00:00] [Server thread/INFO]: <Steve> java.lang.OutOfMemoryError: Java heap space",
    "[12:00:01] [Server thread/INFO]: OutOfMemoryError joined the game",
    "[12:00:02] [Server thread/INFO]: OutOfMemoryError[/10.2.0.5:51234] logged in with entity id 77",
    "[12:00:03] [Server thread/WARN]: OutOfMemoryError moved too quickly! 3.2,0.0,1.1",
    "[12:00:04] [Server thread/INFO]: OutOfMemoryError lost connection: java.lang.OutOfMemoryError",
    "[12:00:05] [Async Chat Thread - #0/INFO]: [Not Secure] <x> java.lang.OutOfMemoryError"
  ];
  for (const line of lines) assert.equal(firstOutOfMemory(line), null, line);
});

test("a file no table knows is not killed for being new: its limit at least three times the longest known file, 30 min at least (4p)", () => {
  // dragon.itest, not in the table, got three times the known files' mean (the plan's guess) as its
  // limit, and was killed at 11m07s; alone it takes 10m56s.
  const limits = fileTimeLimits(["a", "b", "new"], { a: 100 }, { a: 900, b: 700 });
  assert.equal(limits.a, 300, "measured here before: three times 100, five minutes at least");
  assert.equal(limits.b, 2100);
  assert.equal(limits.new, 2700, "three times the longest known (900, in the table)");
  // Short known files only: 30 min.
  assert.equal(fileTimeLimits(["new"], { a: 60, b: 90 }).new, UNKNOWN_FILE_LIMIT_FLOOR);
  assert.equal(fileTimeLimits(["new"]).new, UNKNOWN_FILE_LIMIT_FLOOR, "no table at all");
  // The plan still guesses the mean for the new file; the limit does not.
  assert.equal(expectedSeconds(["a", "new"], { a: 100 }, { a: 900, b: 700 }).new, 100);
});

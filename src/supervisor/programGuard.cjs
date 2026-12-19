// The guard between the supervisor and a program it starts (stage 7, ctl5's review, point 2): the only
// thing programs.ts spawns. It starts the program itself (its file and arguments as an array, no shell,
// the same directory and environment) and ends the program's whole tree as soon as its own stdin, a pipe
// from the supervisor that the supervisor never writes, closes: that happens when the supervisor ends,
// however it ends (Ctrl-C, its console closed, Task Manager, a logoff), and when the supervisor stops the
// program (it closes the pipe). So no program of the page outlives the supervisor, and a lock the
// supervisor held for it reads as free only once the program is gone.
//
// argv: [node, this file, <program file>, ...<its arguments>]. Plain JavaScript, so that node runs it
// without tsx. Its exit code is the program's (128 + the signal's number for a signal, 1 when unknown).
"use strict";
const { spawn, spawnSync } = require("node:child_process");
const path = require("node:path");

const [file, ...args] = process.argv.slice(2);
if (!file) {
  process.stderr.write("[guard] no program given\n");
  process.exit(2);
}

const windows = process.platform === "win32";
/** taskkill by its full path: found by name, the working directory would be looked in first. */
const TASKKILL = path.join(process.env.SystemRoot || process.env.windir || "C:\\Windows", "System32", "taskkill.exe");
const GRACE_MS = 10000;

const child = spawn(file, args, {
  stdio: ["ignore", "inherit", "inherit"],
  windowsHide: true,
  shell: false,
  // Elsewhere than Windows the program leads a process group of its own, which is ended whole.
  detached: !windows
});

let ending = false;
let exited = false;

function endTree(how) {
  if (exited || child.pid === undefined) return;
  if (windows) {
    // Windows has no signals: the tree at once, forced; read so that a failure is said.
    const out = spawnSync(TASKKILL, ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true, encoding: "utf8" });
    if (out.status !== 0 && !exited) process.stderr.write(`[guard] taskkill of ${child.pid} answered ${out.status}: ${(out.stderr || out.stdout || "").trim().slice(0, 300)}\n`);
    return;
  }
  try {
    process.kill(-child.pid, how);
  } catch {
    // gone already
  }
}

function end() {
  if (ending) return;
  ending = true;
  endTree("SIGTERM");
  if (!windows) setTimeout(() => endTree("SIGKILL"), GRACE_MS).unref();
}

// The supervisor's pipe: closed when it stops the program or when it is gone.
process.stdin.on("data", () => undefined);
process.stdin.on("end", end);
process.stdin.on("close", end);
process.stdin.on("error", end);
// A signal to the guard itself ends the program too.
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) {
  try {
    process.on(signal, end);
  } catch {
    // not on this platform
  }
}

child.once("error", (error) => {
  process.stderr.write(`[guard] the program could not be started: ${error.message}\n`);
  process.exit(127);
});
child.once("exit", (code, signal) => {
  exited = true;
  const numbers = { SIGHUP: 1, SIGINT: 2, SIGKILL: 9, SIGTERM: 15 };
  process.exit(code !== null ? code : signal ? 128 + (numbers[signal] || 0) : 1);
});

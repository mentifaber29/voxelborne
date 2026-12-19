// The CPU gate before a counted run (the Mac's gate.sh, in Node so it runs on Windows too): waits
// until three checks in a row, 20 s apart, find the CPU 50 % idle or more over 2 s and the
// single-thread probe (cpuprobe.mjs's 200 ms loop) at 25 million steps or more; logs each check.
// The probe runs in a fresh child process each check: Windows moves a process that mostly sleeps
// to the slow cores, and on 2026-12-07 four waiting gates read 16 to 20 for hours at
// 80 % idle while a freshly started node read 42. A job started after the gate is a fresh process.
// Usage: node tools/coordinator/gate.mjs <label> [log file, default gate.log in the current dir]
import fs from "node:fs";
import os from "node:os";
import { spawnSync } from "node:child_process";

const label = process.argv[2] ?? "run";
const log = process.argv[3] ?? "gate.log";
const now = () => new Date().toTimeString().slice(0, 8);
const write = (line) => fs.appendFileSync(log, `${now()} ${label} ${line}\n`);
const times = () => os.cpus().reduce((t, c) => ({ idle: t.idle + c.times.idle, all: t.all + Object.values(c.times).reduce((a, b) => a + b, 0) }), { idle: 0, all: 0 });
const idleOver = async (ms) => {
  const a = times();
  await new Promise((r) => setTimeout(r, ms));
  const b = times();
  return (100 * (b.idle - a.idle)) / Math.max(1, b.all - a.all);
};
const PROBE = "console.log((() => { const stop = performance.now() + 200; let n = 0, x = 1; while (performance.now() < stop) { for (let i = 0; i < 20000; i++) x = (x * 1664525 + 1013904223) >>> 0; n += 20000; } return n / 1e6; })());";
const probe = () => {
  const r = spawnSync(process.execPath, ["-e", PROBE], { encoding: "utf8" });
  const v = Number(String(r.stdout ?? "").trim());
  return Number.isFinite(v) ? v : 0;
};
const start = Date.now();
let ok = 0;
for (;;) {
  const idle = await idleOver(2000);
  const p = probe();
  ok = idle >= 50 && p >= 25 ? ok + 1 : 0;
  if (ok >= 3) {
    write(`go: idle ${idle.toFixed(1)} probe ${p.toFixed(1)}, waited ${Math.round((Date.now() - start) / 1000)} s`);
    break;
  }
  write(`check ${ok}/3: idle ${idle.toFixed(1)} probe ${p.toFixed(1)}`);
  await new Promise((r) => setTimeout(r, 20000));
}

// A process that saves records into a store, for the tests of runs that end at the same moment
// (stats.test.ts): `saveWorker.ts <store> <name> <start, epoch ms> <count>`.
import { saveRecord } from "../store";
import type { RunRecord } from "../types";

const [file, who, startAt, count] = process.argv.slice(2);

function record(i: number): RunRecord {
  return {
    schema: 1,
    extractor: 1,
    id: `${who}-${i}`,
    label: null,
    scenario: "t0-collect-log",
    agent: "script",
    run: i,
    perception: "vanilla",
    mode: "vanilla",
    version: { commit: null, source: null },
    server: null,
    startedAt: "2026-11-24T00:00:00.000Z",
    endedAt: null,
    minutes: 1,
    budgetMinutes: 5,
    outcome: "timeout",
    // Lines of different lengths: lines that got mixed do not parse.
    detail: "x".repeat(200 + ((i * 37) % 900)),
    deaths: [],
    milestones: {},
    firsts: {},
    most: { blazeRods: 0, pearls: 0, eyes: 0, diamonds: 0, meals: 0 },
    netherEntry: null,
    dimensionMinutes: {},
    usage: null,
    trace: { path: "none", bytes: 0, records: 0 },
    extractedAt: "2026-11-24T00:00:00.000Z"
  };
}

// All workers start at the same moment, whatever each one's start took.
while (Date.now() < Number(startAt)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2);
for (let i = 0; i < Number(count); i++) saveRecord(file, record(i));

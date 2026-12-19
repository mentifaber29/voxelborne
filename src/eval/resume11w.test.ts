// 11w: a resumed run stopped from outside (docker stop) wrote no memory_final and no tasks_final; a resume of it takes
// the memory and the plan of the run it resumed (its run_start's resumedFrom.trace), its own summary if it has one.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { readResume } from "./resume";

const FIXTURE = path.join(__dirname, "fixtures", "z11c-s2-end.jsonl");

function stoppedTrace(lines: object[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "resume11w-"));
  const file = path.join(dir, "run-01.jsonl");
  fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
  return file;
}

test("a stopped resumed run without memory_final takes the memory and the plan of the run it resumed", async () => {
  const earlier = await readResume(FIXTURE);
  assert.ok(earlier.memory && earlier.tasks, "the fixture holds both");
  const file = stoppedTrace([
    { t: 2071, type: "run_start", scenario: "z1-dragon-from-nothing", run: 1, clock: { t0EpochMs: 1795744616028 }, resumedFrom: { trace: FIXTURE, seconds: 18000.2 } },
    { t: 60000, type: "state", dimension: "the_nether" },
    { t: 1114830, type: "brain_compaction", compaction: 1, summary: "Done: 8 rods, 7 pearls. State: in the warped forest." },
    { t: 1300000, type: "state", dimension: "the_nether" }
  ]);
  const r = await readResume(file);
  assert.deepEqual(r.memory, earlier.memory);
  assert.deepEqual(r.tasks, earlier.tasks);
  assert.equal(r.summary?.compaction, 1, "its own summary, the later one");
  assert.match(r.summary?.text ?? "", /7 pearls/);
  assert.ok(Math.abs(r.seconds - (18000.2 + (1300000 - 2071) / 1000)) < 0.01, "the old seconds and its own");
});

test("with no summary of its own it takes the earlier run's", async () => {
  const earlier = await readResume(FIXTURE);
  const file = stoppedTrace([
    { t: 2071, type: "run_start", scenario: "z1-dragon-from-nothing", run: 1, clock: { t0EpochMs: 1795744616028 }, resumedFrom: { trace: FIXTURE, seconds: 18000.2 } },
    { t: 90000, type: "state", dimension: "the_nether" }
  ]);
  const r = await readResume(file);
  assert.deepEqual(r.summary, earlier.summary);
});

test("a run that wrote its own memory_final keeps it", async () => {
  const file = stoppedTrace([
    { t: 1, type: "run_start", scenario: "z1-dragon-from-nothing", run: 1, clock: { t0EpochMs: 1 }, resumedFrom: { trace: FIXTURE, seconds: 10 } },
    { t: 5, type: "memory_final", places: [{ name: "only mine" }], notes: [], helpers: [], containers: [], profile: "" },
    { t: 6, type: "tasks_final", queue: [], plan: null, open: [], journal: [] }
  ]);
  const r = await readResume(file);
  assert.equal(r.memory?.places.length, 1);
  assert.equal((r.memory?.places[0] as { name: string }).name, "only mine");
  assert.deepEqual(r.tasks?.queue, []);
});

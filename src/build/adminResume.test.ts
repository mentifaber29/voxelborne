import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { PLANNER_DATABASE, resumeDataDir } from "./adminResume";

/** A runs/ folder with admin runs; `planner: true` gives one planner data of its own. */
function runsWith(runs: Array<{ name: string; planner: boolean }>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-admin-resume-"));
  for (const run of runs) {
    fs.mkdirSync(path.join(dir, run.name), { recursive: true });
    if (!run.planner) continue;
    fs.mkdirSync(path.join(dir, run.name, "planner"));
    fs.writeFileSync(path.join(dir, run.name, "planner", PLANNER_DATABASE), "");
  }
  return dir;
}

test("--resume last: the newest admin run of this server that has planner data of its own", () => {
  const runs = runsWith([
    { name: "2026-11-29_18-38-20_admin_s1", planner: true },
    { name: "2026-11-29_19-07-49_admin_s1", planner: true },
    // A run that was itself resumed has none: "last" still means the data it went on with.
    { name: "2026-11-29_21-30-00_admin_s1", planner: false },
    // Another server's world is another history.
    { name: "2026-11-29_22-00-00_admin_s2", planner: true },
    // Not an admin run at all.
    { name: "2026-11-29_23-00-00_t1-wooden-pickaxe_brain", planner: false }
  ]);
  assert.equal(resumeDataDir(runs, "1", "last"), path.join(runs, "2026-11-29_19-07-49_admin_s1", "planner"));
  assert.equal(resumeDataDir(runs, "2", "last"), path.join(runs, "2026-11-29_22-00-00_admin_s2", "planner"));
  assert.throws(() => resumeDataDir(runs, "3", "last"), /no earlier admin run of server 3/);
  assert.throws(() => resumeDataDir(path.join(runs, "missing"), "1", "last"), /no earlier admin run/);
});

test("--resume <run>: a run folder or its planner folder, as a path or as a name under runs/", () => {
  const runs = runsWith([{ name: "2026-11-29_19-07-49_admin_s1", planner: true }, { name: "2026-11-29_20-00-00_admin_s1", planner: false }]);
  const planner = path.join(runs, "2026-11-29_19-07-49_admin_s1", "planner");
  assert.equal(resumeDataDir(runs, "1", path.join(runs, "2026-11-29_19-07-49_admin_s1")), planner);
  assert.equal(resumeDataDir(runs, "1", planner), planner);
  assert.equal(resumeDataDir(runs, "1", "2026-11-29_19-07-49_admin_s1"), planner);
  // A folder without a planner's database is refused, not started on empty.
  assert.throws(() => resumeDataDir(runs, "1", "2026-11-29_20-00-00_admin_s1"), /no planner\.sqlite3/);
  assert.throws(() => resumeDataDir(runs, "1", "nowhere"), /no planner\.sqlite3/);
});

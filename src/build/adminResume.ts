// Which planner data an admin run goes on with (`npm run admin -- --resume <last|run>`).
//
// Every `npm run admin` made its own folder, runs/<time>_admin_s<n>, and its planner an empty
// database in it. So a restart of the planner (to load changed code, 2026-11-29) lost the page its
// settlement: the plan, the build history, and with the history the undo of everything standing in
// the world, which only the planner that placed it can take back.
//
// A resumed run uses the earlier run's planner folder where it lies, and does not copy it. The
// history describes one world; a copy would be a second history of the same blocks, and whichever
// planner was not the last to place would undo to a state the world no longer has. The new run's
// own folder still gets its logs and the backend's trace.
//
// Pure, so a unit test reaches it without a server: the folder names are read, nothing is started.
import fs from "node:fs";
import path from "node:path";

/** The planner's database inside its data folder (PIPELINE_PLANNER_DATABASE_PATH of adminRun.ts). */
export const PLANNER_DATABASE = "planner.sqlite3";

const hasPlanner = (dir: string): boolean => fs.existsSync(path.join(dir, PLANNER_DATABASE));

/**
 * The planner data folder `--resume <value>` means, or an error that says what was looked for.
 * "last": the newest admin run of this server that has planner data of its own (a run that was
 * itself resumed has none and is passed over, so "last" keeps meaning the same data).
 * Else a run folder or its planner folder, as a path or as a name under runs/.
 */
export function resumeDataDir(runsDir: string, server: string, value: string): string {
  if (value === "last") {
    const suffix = `_admin_s${server}`;
    const runs = fs.existsSync(runsDir)
      ? fs
          .readdirSync(runsDir)
          .filter((name) => name.endsWith(suffix))
          .sort()
          .reverse()
      : [];
    const found = runs.map((name) => path.join(runsDir, name, "planner")).find(hasPlanner);
    if (!found) throw new Error(`--resume last: no earlier admin run of server ${server} with planner data in ${runsDir}`);
    return found;
  }
  for (const base of [path.resolve(value), path.join(runsDir, value)]) {
    if (hasPlanner(base)) return base;
    if (hasPlanner(path.join(base, "planner"))) return path.join(base, "planner");
  }
  throw new Error(`--resume ${value}: no ${PLANNER_DATABASE} there, in its planner folder, or under ${runsDir}`);
}

// The ids of the programs the supervisor can start (programs.ts PROGRAMS): one list, which the activity's
// check reads too, so that a new program's lines are not dropped (ctl5's review, point 15).
import type { ProgramId } from "./types";

export const PROGRAM_IDS: readonly ProgramId[] = ["test-body", "test-shards", "inference", "planner", "world-api", "admin", "pipeline-setup", "stats-backfill"];

// How the server test files are spread over the servers (npm run test:shards), and what a file's
// TAP output says. Pure logic; the runner is testShards.ts.

/**
 * Seconds per file, the measured times of the Windows PC's pool (6u): the shard run of 2026-11-21 over
 * servers 3 to 8 (runs/itest-durations.json of that run, each file's time beside five other servers'
 * files and the coordinator's model runs), the longer of that and of the Mac's table for setup.itest;
 * fortressWay (killed at its old limit of 5m18s there; alone 244 and 263 s, its far search given up to
 * 240 s since 6u) at 300, stronghold (killed at 5 min there by a hang, 6u) at 84 as measured alone,
 * and undo (stopped by hand there) at 2400, the Mac's three tests (801, 1473 and about 100 s). The table
 * before 6u was the Mac's of 4p and 5k, and its stale times set limits the files now outrun
 * (fortressWay 106 s, a limit of 5m18s). Files in no table get the mean for the plan and the unknown
 * limit (fileTimeLimits). A run of npm run test:shards keeps its own measurements in
 * runs/itest-durations.json and prefers those.
 */
export const MEASURED_ITEST_SECONDS: Record<string, number> = {
  "src/build/undo.itest.ts": 2400,
  "src/body/water6i.itest.ts": 1396,
  "src/body/fortressSearch.itest.ts": 1202,
  "src/body/blazeCage.itest.ts": 1110,
  "src/build/packages.itest.ts": 1059,
  "src/body/spawnerSearch.itest.ts": 1039,
  "src/body/castSite.itest.ts": 994,
  "src/build/settlement.itest.ts": 954,
  "src/build/build.itest.ts": 827,
  "src/body/hazards.itest.ts": 809,
  "src/build/buildMoves.itest.ts": 764,
  "src/body/fortressReach.itest.ts": 741,
  "src/eval/setup.itest.ts": 692,
  "src/body/dragon.itest.ts": 645,
  "src/body/spawnerFacts.itest.ts": 624,
  "src/body/fortressDig.itest.ts": 587,
  "src/body/cook.itest.ts": 582,
  "src/body/openCaverns.itest.ts": 525,
  "src/body/body.itest.ts": 499,
  "src/body/cookWhile.itest.ts": 472,
  "src/body/endermen.itest.ts": 466,
  "src/eval/arena.itest.ts": 437,
  "src/body/survival.itest.ts": 402,
  "src/body/lavaEscape.itest.ts": 389,
  "src/body/underwater.itest.ts": 376,
  "src/body/gazeRule.itest.ts": 364,
  "src/body/blazeFlight.itest.ts": 327,
  "src/body/chickens.itest.ts": 326,
  "src/body/castPortal.itest.ts": 325,
  "src/body/blazeCrowd.itest.ts": 320,
  "src/body/airPocket.itest.ts": 304,
  "src/body/fortressWay.itest.ts": 300,
  "src/body/cubeFight.itest.ts": 294,
  "src/body/obsidian.itest.ts": 288,
  "src/build/agentTools.itest.ts": 280,
  "src/body/blaze.itest.ts": 268,
  "src/body/drowned.itest.ts": 267,
  "src/body/stairFight.itest.ts": 246,
  "src/build/supply.itest.ts": 224,
  "src/body/respawnFlight.itest.ts": 220,
  "src/body/deltaApproach.itest.ts": 196,
  "src/build/remote.itest.ts": 184,
  "src/brain/brain.itest.ts": 182,
  "src/body/combat.itest.ts": 167,
  "src/body/crystalShot.itest.ts": 167,
  "src/body/trade.itest.ts": 161,
  "src/body/lavaBridge.itest.ts": 155,
  "src/body/creeper.itest.ts": 136,
  "src/body/fireball.itest.ts": 126,
  "src/body/dragonReach.itest.ts": 123,
  "src/body/nether.itest.ts": 110,
  "src/body/cosmetics.itest.ts": 105,
  "src/body/deltaFall.itest.ts": 104,
  "src/body/meleeRule.itest.ts": 95,
  "src/body/cliff.itest.ts": 90,
  "src/body/stronghold.itest.ts": 84,
  "src/body/portalBuild.itest.ts": 78,
  "src/body/craftSync.itest.ts": 74,
  "src/body/perception.itest.ts": 72,
  "src/body/drops.itest.ts": 67,
  "src/body/vein.itest.ts": 64,
  "src/body/fall.itest.ts": 62,
  "src/body/gaze.itest.ts": 62,
  "src/body/breakOff.itest.ts": 58,
  "src/body/boatDrop.itest.ts": 57,
  "src/body/boatWay.itest.ts": 47,
  "src/build/water.itest.ts": 46,
  "src/body/deltas.itest.ts": 42,
  "src/body/arrival.itest.ts": 37,
  "src/body/breathing.itest.ts": 36,
  "src/body/diagonalDig.itest.ts": 35,
  "src/body/bridgeWeigh.itest.ts": 28,
  "src/brain/spawn/spawn.itest.ts": 27,
  "src/body/spawnCell.itest.ts": 25,
  "src/body/edgeStop.itest.ts": 24,
  "src/build/admin.itest.ts": 23,
  "src/body/rimGuard.itest.ts": 19,
  "src/body/fire.itest.ts": 17,
  "src/body/talk.itest.ts": 16,
  "src/body/woodReserve.itest.ts": 12,
  "src/body/breathRespawn.itest.ts": 10,
  "src/eval/ladder.itest.ts": 8,
  "src/eval/netherAnchor.itest.ts": 5,
  "src/build/design.itest.ts": 1
};

/** A valid measured time. */
function isSeconds(s: unknown): s is number {
  return typeof s === "number" && Number.isFinite(s) && s > 0;
}

/** The files' seconds where some table knows them: the first table that does, wins. */
export function knownSeconds(files: string[], ...tables: Array<Record<string, number>>): Record<string, number> {
  const known: Record<string, number> = {};
  for (const file of files) {
    const hit = tables.map((t) => t[file]).find(isSeconds);
    if (hit !== undefined) known[file] = hit;
  }
  return known;
}

/** A file's expected seconds: measured here before, else the table, else the mean of the known ones. */
export function expectedSeconds(files: string[], ...tables: Array<Record<string, number>>): Record<string, number> {
  const known = knownSeconds(files, ...tables);
  const values = Object.values(known);
  const fallback = values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : 120;
  return Object.fromEntries(files.map((f) => [f, known[f] ?? fallback]));
}

/** Longest first: the order in which a free server takes the next file. */
export function longestFirst(files: string[], seconds: Record<string, number>): string[] {
  return [...files].sort((a, b) => (seconds[b] ?? 0) - (seconds[a] ?? 0) || a.localeCompare(b));
}

export interface Shard {
  server: number;
  files: string[];
  seconds: number;
}

/**
 * Longest first onto whichever server is free first (LPT): what the runner does as files end,
 * computed ahead with the expected times. The longest file alone is a floor no spreading beats.
 */
export function planShards(files: string[], seconds: Record<string, number>, servers: number[]): { shards: Shard[]; wallSeconds: number; floorFile: string | null } {
  const shards: Shard[] = servers.map((server) => ({ server, files: [], seconds: 0 }));
  if (shards.length === 0) return { shards, wallSeconds: 0, floorFile: null };
  for (const file of longestFirst(files, seconds)) {
    const target = shards.reduce((best, s) => (s.seconds < best.seconds ? s : best), shards[0]);
    target.files.push(file);
    target.seconds += seconds[file] ?? 0;
  }
  const ordered = longestFirst(files, seconds);
  return { shards, wallSeconds: Math.max(...shards.map((s) => s.seconds)), floorFile: ordered[0] ?? null };
}

export interface TapSummary {
  tests: number;
  pass: number;
  fail: number;
  cancelled: number;
  skipped: number;
  todo: number;
  durationMs: number;
  /** Names of the failed tests, nested ones included. */
  failures: string[];
}

/** The closing counts of Node's TAP reporter ("# pass 21" ...), or null when the run never got there. */
export function parseTap(tap: string): TapSummary | null {
  const count = (name: string): number | null => {
    const match = new RegExp(`^# ${name} (\\d+(?:\\.\\d+)?)\\s*$`, "m").exec(tap);
    return match ? Number(match[1]) : null;
  };
  const tests = count("tests");
  const pass = count("pass");
  const fail = count("fail");
  if (tests === null || pass === null || fail === null) return null;
  // A suite that failed because a test in it failed is listed too; the leaves are what failed.
  const failures = [...tap.matchAll(/^(\s*)not ok \d+ - (.+?)(?:\s+#.*)?$/gm)].map((m) => m[2].trim());
  return {
    tests,
    pass,
    fail,
    cancelled: count("cancelled") ?? 0,
    skipped: count("skipped") ?? 0,
    todo: count("todo") ?? 0,
    durationMs: count("duration_ms") ?? 0,
    failures
  };
}

/**
 * How long a file may run before the shard runner kills it: three times its expected time, at least
 * `floor` seconds (4o2: survival.itest hung 3.5 h on a server out of memory, the shard held it all along).
 */
export function fileTimeLimitSeconds(expected: number, floor = 300, factor = 3): number {
  return Math.max(floor, Math.round((Number.isFinite(expected) && expected > 0 ? expected : 0) * factor));
}

/** The least limit of a file no table knows: 30 min. */
export const UNKNOWN_FILE_LIMIT_FLOOR = 1800;

/**
 * Each file's time limit in the shards: three times its known time (fileTimeLimitSeconds); a file no
 * table knows, no lower than three times the longest file any table knows, nor 30 min, so that a
 * new test is never killed for being new (4p: dragon.itest, in no table, got three times the known
 * files' mean, and was killed at 11m07s in the coordinator's shard run; alone it takes 10m56s).
 */
export function fileTimeLimits(files: string[], ...tables: Array<Record<string, number>>): Record<string, number> {
  const known = knownSeconds(files, ...tables);
  const longest = Math.max(0, ...tables.flatMap((t) => Object.values(t).filter(isSeconds)));
  const unknown = Math.max(UNKNOWN_FILE_LIMIT_FLOOR, fileTimeLimitSeconds(longest));
  return Object.fromEntries(files.map((f) => [f, known[f] !== undefined ? fileTimeLimitSeconds(known[f]) : unknown]));
}

export function formatDuration(seconds: number): string {
  const s = Math.round(seconds);
  return s >= 60 ? `${Math.floor(s / 60)}m${String(s % 60).padStart(2, "0")}s` : `${s}s`;
}

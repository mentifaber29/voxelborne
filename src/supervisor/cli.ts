// The supervisor on the PC: npm run supervisor (docs/plans/dashboard-control.md, stage 3).
// Docker is reached from here and from no container. It listens on 127.0.0.1:SUPERVISOR_PORT
// (default 8780) and, since ctl1c, serves the whole dashboard there: the page, its data from one
// dashboard (SUPERVISOR_DASHBOARD_URL, default the box's) and the planner, both passed on as data
// only. With no browser paired it prints (to a terminal) a pairing link with a one-time code,
// through which a person at the PC pairs a browser (pairing.ts); only a paired browser's key acts on
// the pool. It makes a new admin token at each start and writes it to SUPERVISOR_DIR/token for `npm run supervisor:pair` alone; the
// token is never printed and mounted into no container. Ctrl-C ends it (an action under way is let
// finish first) and removes the token.
//
// Stage 4: it also starts runs in the box from this checkout (runs.ts). The first import makes this
// checkout's root the working directory before anything reads a .env (ownCheckout.ts).
//
// Stage 5: eval and arena runs (their scenarios, agents, levels and drills read from this checkout's
// code at the start, evalCatalog.ts), presets (presets.ts, presetStart.ts) and the activity
// (activity.ts), both files in SUPERVISOR_DIR.
//
// Stage 7: the box from the page (boxControl.ts), the programs of this checkout it starts on the PC
// (programs.ts: the server tests, the build pipeline's services, pipeline:setup, the statistics'
// backfill) and maintenance (maintenance.ts). `npm run hub` is this same start with one step added
// (`--hub`, the only argument it takes): once it listens, it brings the box and its dashboard up when
// they are down, as the page's Start does. Nothing is registered with Windows. At its end it stops the
// programs it started and gives back the locks it holds for them.
import "./ownCheckout";
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { lockDir } from "../server/lock";
import { COMPOSE_FILE, mainCheckout, systemDocker } from "../server/dockerPool";
import { DEFAULT_PLANNER_URL, UI_BUILD_DIR } from "../control/staticPage";
import { TOKEN_FILE_NAME, dirRefused, hubArgument, errorLine, loopbackUpstream, newToken, pairLink, removeToken, secretValues, secretValuesFrom, supervisorDashboard, supervisorDir, supervisorId, supervisorPort, writeToken } from "./config";
import { startSupervisorServer } from "./http";
import { Pairing, startupPairing } from "./pairing";
import { Supervisor } from "./supervisor";
import { LLM_PROVIDERS } from "../brain/config";
import { PROVIDERS_FILE_NAME, readCustomProviders } from "../brain/llm/customProviders";
import { composeEnv, findBox, imageFor, worldApiPortOf } from "../container/box";
import { knownProviders, maxPlayersOf, type RunContext } from "./runDescription";
import { Runs } from "./runs";
import { Activity } from "./activity";
import { evalCatalog } from "./evalCatalog";
import { Presets } from "./presets";
import { PresetStarts, presetsApi } from "./presetStart";
import { boxDirs } from "../container/box";
import { BOX_HOSTNAME } from "./runs";
import { BoxControl, bringBoxUp } from "./boxControl";
import { Programs, acquireFor, type ServerLook } from "./programs";
import { maintenanceView } from "./maintenance";
import { lockTargetOf } from "./difficulty";
import { serverLock } from "../server/dockerPool";
import { TSX_CLI } from "../server/testBody";
import { poolNumbers } from "../server/pool";
import { inferenceDir, pipelineEnv, pipelinePython } from "../build/pipelinePaths";
import type { BoxRunView } from "./types";

const REPO_ROOT = path.resolve(__dirname, "..", "..");

async function main(): Promise<number> {
  const hub = hubArgument(process.argv.slice(2));
  if (hub === null) {
    console.error("npm run supervisor takes no arguments; npm run hub (--hub) also brings the box up.");
    return 2;
  }
  const root = await mainCheckout();
  // The checkout's .env, else the main checkout's (a worktree has none): compose needs MC_EULA and
  // RCON_PASSWORD from it, as servers:up does. Its values are never printed.
  // A directory named .env is none (Docker makes one where compose mounts a file that is not there).
  const envFile = [path.join(REPO_ROOT, ".env"), path.join(root, ".env")].find((file) => isFile(file));
  if (envFile) dotenv.config({ path: envFile });
  const env = process.env;
  const port = supervisorPort(env);
  const dir = supervisorDir(env);
  // The box may be started from this checkout or from the main one: the directories of both count.
  const refused = dirRefused(dir, env, lockDir(env), [REPO_ROOT, root]);
  if (refused) {
    console.error(refused);
    return 2;
  }
  const token = newToken();
  const secrets = secretValues(env, token);
  const composeText = fs.readFileSync(COMPOSE_FILE, "utf8");
  // compose.yaml is read again when it changes: compose reads it at every start, so the supervisor's mods and defaults follow it (ctl1d).
  const say = (line: string): void => console.log(`[supervisor] ${new Date().toLocaleTimeString("en-GB", { hour12: false })} ${line}`);
  // ctl4's review, point 2: a rejection nobody caught is said in a line and does not end the supervisor
  // (a reset under way would be abandoned and its lock left).
  process.on("unhandledRejection", (reason) => {
    say(`an error nobody caught (the supervisor goes on): ${errorLine(reason instanceof Error ? reason.message : String(reason), secretValues(process.env, token), { lines: 1, max: 300 })}`);
  });
  const ownEnv = path.join(REPO_ROOT, ".env");
  // One RCON password for the whole supervisor (the live test of stage 6: the Servers part read the
  // environment, the runs' side only this checkout's .env, which a worktree does not have, so a recording
  // was started and could not be stopped): this checkout's .env as the file says it now, else the
  // environment the supervisor started with (the .env loaded above, in a worktree the main checkout's).
  const rconPassword = (): string => (readEnvFile(ownEnv).RCON_PASSWORD ?? "").trim() || (process.env.RCON_PASSWORD ?? "").trim();
  const supervisor = new Supervisor({ docker: systemDocker, env, root, dir, composeText, secrets, readCompose: () => fs.readFileSync(COMPOSE_FILE, "utf8"), rcon: { password: rconPassword } });
  // Stage 4: runs in the box, from this checkout (its image, its compose.agent.yaml, its .env), as npm run box makes them.
  // The run reads this checkout's .env in the box and nothing of this process's environment: what the
  // form starts from, which keys are set and what is hidden in a run's log are read from that file, at
  // each use (a key changed in it later is hidden too).
  const context = (): RunContext & { problems: string[] } => runContext(readEnvFile(ownEnv), env, composeText);
  const runs = new Runs({
    docker: systemDocker,
    checkout: REPO_ROOT,
    composeFile: path.join(REPO_ROOT, "compose.agent.yaml"),
    supervisorId: supervisorId(dir),
    image: imageFor(REPO_ROOT),
    composeEnv: () => composeEnv(process.env, findBox(), readEnvFile(ownEnv)),
    context,
    envFile: () => readEnvFile(ownEnv),
    rconPassword,
    secrets: () => secretValuesFrom([readEnvFile(ownEnv), process.env], token, context().providers.map((p) => p.keyVariable ?? "").filter(Boolean)),
    // Stage 6: the recordings started are kept in SUPERVISOR_DIR (recordings.json), so that one started again stops them.
    recordingsDir: dir,
    // Stage 7: a lock the supervisor holds for a program (world-api, admin) is its own use of the server too.
    supervisorBusy: (n) => supervisor.isBusy(n) || programs.holds(n),
    boxStopping: () => box.stopping(),
    // The owner (2026-11-26): an eval's or an arena's world has no observer in it.
    observerOn: (n) => programs.observes(n),
    // ctl6: an agent's run that builds has /v1 and the planner started before its container, as npm run up does.
    buildServices: { problem: () => programs.buildServicesProblem(), ensure: (by, o) => programs.ensureBuildServices(by, o) },
    warn: say
  });
  // Stage 7: the pipeline's places, found once (inferenceDir asks git in a checkout without pipeline/.venv):
  // nothing on the way of a look or of a line of output starts a program (ctl5's review, point 3).
  const pipelineDir = inferenceDir();
  const pipelinePy = pipelinePython();
  // The values hidden in what a program or the box prints: the run's (.env, the environment, the providers'
  // keys), and pipeline/.env's, which the pipeline's services read. Made again only when one of those files'
  // time or size changed.
  const secretSources = [ownEnv, path.join(pipelineDir, ".env"), path.resolve(REPO_ROOT, (env.BRAIN_PROVIDERS_FILE ?? "").trim() || PROVIDERS_FILE_NAME)];
  let secretsKept: { stamp: string; values: string[] } | null = null;
  const programSecrets = (): string[] => {
    const stamp = secretSources.map(fileStamp).join("|");
    if (secretsKept?.stamp !== stamp) secretsKept = { stamp, values: secretValuesFrom([readEnvFile(ownEnv), process.env, readEnvFile(path.join(pipelineDir, ".env"))], token, context().providers.map((p) => p.keyVariable ?? "").filter(Boolean)) };
    return secretsKept.values;
  };
  const dashboardForBox = supervisorDashboard(env);
  const programs = new Programs({
    dir: path.join(dir, "programs"),
    context: () => ({
      checkout: REPO_ROOT,
      node: process.execPath,
      tsxCli: TSX_CLI,
      python: pipelinePy,
      inferenceDir: pipelineDir,
      env: process.env,
      pipelineEnv: (extra) => pipelineEnv(extra),
      budgetUrl: "url" in dashboardForBox ? dashboardForBox.url : null,
      // ctl6: the port a run is told for its world API is the one its planner reads.
      worldApiPort: context().worldApiPort
    }),
    // A start looks afresh, and at the runs as a reset does (ctl5's review, point 6): one starting there (also
    // at the CPU gate) or one that plays there reserves the server.
    servers: async (fresh): Promise<ServerLook[]> => {
      const pool = await supervisor.state({ fresh });
      const out: ServerLook[] = [];
      for (const s of pool.servers) {
        const reserved = runs.startingOn(s.n) || (fresh ? await runs.playsOn(s.n).catch(() => true) : false);
        const evalReserved = runs.evalStartingOn(s.n) || (fresh ? await runs.evalPlaysOn(s.n).catch(() => true) : false);
        // An agent's run holds its lock as `npm run agent (bots)` (src/brain/cli.ts), also in the box.
        const holderKind = s.lock.state === "held" ? (/^npm run agent\b/.test(s.lock.job ?? "") ? "agent" : "other") : null;
        out.push({ n: s.n, up: s.phase === "healthy" || s.phase === "running", busy: s.busy !== null, reserved, evalReserved, holderKind, lock: s.lock.state === "held" ? "held" : s.lock.state === "unreadable" ? "unreadable" : "free", holder: s.lock.state === "held" ? s.lock.text : null });
      }
      return out;
    },
    acquire: acquireFor((n) => lockTargetOf(n, process.env), lockDir(process.env)),
    secrets: programSecrets,
    warn: say
  });
  // The box's look uses Running's list of a moment ago (ctl5's review, point 4); its start and stop look afresh.
  let runsKept: { at: number; list: Promise<BoxRunView[]> } | null = null;
  const boxRuns = (): Promise<BoxRunView[]> =>
    runs.list().then((v) =>
      v.runs
        .filter((r) => r.state === "starting" || r.state === "running" || r.state === "stopping")
        .map((r) => ({ id: r.id, container: r.container, state: r.state as BoxRunView["state"], ours: r.ours, what: r.what.slice(0, 200), server: r.server }))
    );
  const box = new BoxControl({
    docker: systemDocker,
    composeFile: path.join(REPO_ROOT, "compose.agent.yaml"),
    checkout: REPO_ROOT,
    composeEnv: () => composeEnv(process.env, findBox(), readEnvFile(ownEnv)),
    dirs: () => boxDirs(findBox()),
    runs: async (fresh?: boolean): Promise<BoxRunView[]> => {
      if (fresh || !runsKept || Date.now() - runsKept.at > 5000) runsKept = { at: Date.now(), list: boxRuns() };
      const kept = runsKept;
      return [...(await kept.list.catch((error: unknown) => {
        if (runsKept === kept) runsKept = null;
        throw error;
      }))];
    },
    locks: () => {
      const held: Array<{ server: number; job: string }> = [];
      for (const n of poolNumbers()) {
        const lock = serverLock(n, process.env);
        if (lock.state === "held" && lock.holder.hostname === BOX_HOSTNAME) held.push({ server: n, job: runs.cleanText(String(lock.holder.job ?? "")).slice(0, 200) });
      }
      return held;
    },
    image: () => (process.env.BOX_IMAGE ?? "").trim() || imageFor(REPO_ROOT),
    dashboardUrl: "url" in dashboardForBox ? dashboardForBox.url : `http://127.0.0.1:${(env.BOX_CONTROL_PORT ?? "").trim() || "8770"}`,
    secrets: programSecrets,
    warn: say
  });
  // Stage 6: a world's reset waits for no run that is starting or plays on its server; one keeper of the
  // recordings and of the supervisor's own uses of each server's lock for both.
  supervisor.watchRuns((n) => runs.startingOn(n), (n) => runs.playsOn(n));
  supervisor.useKeeper(runs.keeper);
  if (runs.keeper.problem) say(runs.keeper.problem);
  const catalog = evalCatalog();
  const activity = new Activity({ dir, warn: say });
  // What happens after a start's 202 (the gate, the build, the difficulty, the container, a run's end) is the activity's too.
  runs.recordTo((line) => activity.record(line));
  // fw3: the servers of this supervisor's runs in a world of their own are its again (a run outlives its supervisor).
  void runs.resumeOwn().catch((error: unknown) => say(`the servers of runs in a world of their own were not taken over: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`));
  programs.recordTo((line) => activity.record(line));
  box.recordTo((line) => activity.record(line));
  supervisor.recordTo((line) => activity.record(line));
  const presets = new Presets({ dir, check: (raw) => runs.describe(raw), what: (d) => runs.whatLine(d) });
  const starts = new PresetStarts({ presets, supervisor, runs, record: (line) => activity.record(line), clean: (t) => runs.cleanText(t) });
  const pairing = new Pairing({ dir });
  const dashboard = supervisorDashboard(env);
  const planner = loopbackUpstream((env.PIPELINE_PLANNER_URL ?? "").trim() || DEFAULT_PLANNER_URL, "PIPELINE_PLANNER_URL");
  let server;
  try {
    server = await startSupervisorServer({
      supervisor,
      runs,
      presets: presetsApi(presets, starts),
      activity,
      pairing,
      token,
      port,
      secrets,
      log: say,
      dashboard,
      planner: "url" in planner ? planner : null,
      uiDir: UI_BUILD_DIR,
      box,
      programs: {
        view: () => programs.view(),
        start: (id, raw, by) => programs.start(id, raw, by),
        stop: (id) => programs.stop(id),
        output: (id, lines) => programs.output(id, lines),
        maintenance: () => maintenanceView({ programs, env: process.env, checkout: REPO_ROOT, secrets: programSecrets })
      }
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EADDRINUSE") {
      console.error(`Port ${port} is taken: a supervisor runs already (or set SUPERVISOR_PORT). Its token is left as it is.`);
      return 2;
    }
    throw error;
  }
  // Written only once the port is this one's: a second supervisor never replaces the first's token.
  const file = path.join(dir, TOKEN_FILE_NAME);
  writeToken(file, token);
  say(`the dashboard: ${server.url}/ (127.0.0.1 only); its data from ${"url" in dashboard ? dashboard.url : `nowhere: ${dashboard.problem}`}, the build pipeline's from ${"url" in planner ? planner.url : `nowhere: ${planner.problem}`}.`);
  if (pairing.oldFile) say(`${pairing.file} is of before ctl1c: the browsers paired there count for nothing now (they were paired on a dashboard's address, which a container can serve). Pair them again at ${server.url}/.`);
  for (const line of startupPairing({ paired: pairing.list().length, terminal: process.stdout.isTTY === true, newCode: () => pairing.newCode(), link: (code) => pairLink(env, code) })) say(line);
  say(`worlds in ${root}; servers' settings in ${supervisor.settingsFile}; .env ${envFile ? `from ${envFile}` : "not found (compose will ask for MC_EULA and RCON_PASSWORD)"}.`);
  say(`the eval's ${catalog.scenarios.length} scenarios, ${catalog.agents.length} agents and the arena's ${catalog.arena.length} levels and drills read from this checkout; presets in ${presets.file}; the activity in ${activity.file}.`);
  for (const problem of catalog.problems) say(problem);
  if (hub) void bringBoxUp(box, (line) => activity.record(line), say);
  say("Ctrl-C ends it; the programs it started from the page end with it.");
  // Ctrl-C, Ctrl-Break, the console closed (SIGHUP on Windows) and SIGTERM end it alike; once it ends, a
  // further one is said and changes nothing (ctl5's review, point 2: a second Ctrl-C skipped the end).
  const why = await new Promise<string>((resolve) => {
    let ending = false;
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"] as const) {
      try {
        process.on(signal, () => {
          if (ending) return say(`${signal}: ending already; the programs it started are being stopped`);
          ending = true;
          resolve(signal);
        });
      } catch {
        // not on this platform
      }
    }
  });
  say(`stopping (${why}): first the programs it started, then an action under way is let finish`);
  // The programs first, before anything that can wait (their guards end them anyway once this process is gone).
  await programs.close();
  removeToken(file, token);
  await server.close();
  // Then no start is taken and every wait is cancelled (the presets' starts, then the runs' gates and builds),
  // then what is under way is waited for (ctl3's review, point 9): a server's action may take minutes.
  await starts.close();
  await runs.close();
  await supervisor.idle();
  // A start or a stop of the box under way is waited for, so that its end is written (ctl5's review, point 9d).
  await box.idle();
  return 0;
}

/** A file, not a directory of that name. */
function isFile(file: string): boolean {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

/** A file's time and size, or "-": what the secrets are made again on. */
function fileStamp(file: string): string {
  try {
    const s = fs.statSync(file);
    return `${s.mtimeMs}:${s.size}`;
  } catch {
    return "-";
  }
}

/** .env's values as compose reads them for a run's mounts (npm run box does the same); never printed. */
function readEnvFile(file: string): Record<string, string> {
  try {
    return dotenv.parse(fs.readFileSync(file));
  } catch {
    return {};
  }
}

/**
 * What a run's description is checked in: the providers this checkout knows (built in, and the entries
 * of its llm-providers.json as npm run box finds the file), whether the checkout's .env (`file`, which
 * the run reads) sets each one's key (never the key itself), and the server's players from compose.yaml.
 */
function runContext(file: Record<string, string>, env: NodeJS.ProcessEnv, composeText: string): RunContext & { problems: string[] } {
  const providers = path.resolve(REPO_ROOT, (env.BRAIN_PROVIDERS_FILE ?? "").trim() || PROVIDERS_FILE_NAME);
  const problems: string[] = [];
  let custom: ReturnType<typeof readCustomProviders> = null;
  try {
    custom = readCustomProviders(providers, LLM_PROVIDERS);
  } catch (error) {
    problems.push(`the providers file cannot be used: ${error instanceof Error ? error.message : String(error)}`);
  }
  return {
    providers: knownProviders(file, custom),
    maxPlayers: maxPlayersOf(composeText),
    baseUrlSet: /^https?:\/\/\S+$/i.test((file.BRAIN_BASE_URL ?? "").trim()),
    providersFile: fs.existsSync(providers) ? providers : null,
    // ctl6: the port the box publishes for an agent's world API, as npm run up reads it (the shell's wins over .env's).
    worldApiPort: worldApiPortOf({ BOX_WORLD_API_PORT: (env.BOX_WORLD_API_PORT ?? "").trim() || file.BOX_WORLD_API_PORT }),
    problems
  };
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(`[supervisor] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
);

// Round w9: everything with one command. Rounds sw1 and sw2 (the owner's word of 2026-12-08): the agent in the
// box by default, and the building part only when it is switched on.
//   npm run up                                   the agent in the box (Docker) on MC_SERVER's server (default 1), with the
//                                                box's dashboard; with building on, /v1 and the planner too, one budget over them
//   npm run up -- --server 2 -- --bot Ada        the arguments after a second -- go to `npm run agent`
//   npm run up -- --no-agent                     the dashboard (and /v1 and the planner) alone
//   npm run up -- --mode admin --server 1        admin mode (w8): the dashboard and `npm run admin` (observer, placement by command)
//   npm run up -- --mode admin --resume last     the same, going on with the last admin run's planner data (`npm run admin -- --resume`)
//   npm run up -- --servers 4                    the Minecraft server pool, 4 servers (`npm run servers:up -- 4`); without
//                                                it, only the server the agent joins, when none answers there
//
// Two switches in .env decide what it starts (a variable set in the shell wins):
//   AGENT_RUNTIME   docker (the default): the agent runs in the box (compose.agent.yaml), which this command starts
//                   itself, so `npm run box:up` is not needed before it, after a change of the code either (up2: a
//                   box of an older commit is renewed when no run is in it). Without Docker nothing is started and a red
//                   line says why; it never falls back to the PC. node: the agent is a plain Node process on this PC,
//                   as before sw2 (src/core/runtime.ts).
//   BRAIN_BUILD     off (the default here): no /v1, no planner, and the agent has no build tools and refuses a
//                   building task in chat. auto or on: /v1 and the planner are started and the agent is given their
//                   addresses (PIPELINE_V1_URL, PIPELINE_PLANNER_URL), in the box as on the PC (src/build/buildSwitch.ts).
//
// What it starts, in this order, and stops again at Ctrl-C (or when one of them ends):
//   1. the dashboard's build (pipeline/ui) when it is missing or older than its sources (not for the box alone: its
//      image has its own);
//   2. the Minecraft servers with --servers; and the server the agent joins (up1): one that answers at its game port
//      is used as it is, else the pool server of that number is started and waited for (it needs MC_EULA=TRUE in
//      .env, which nobody sets for the owner). It stays up when this command ends, as the box does. Since lan2 the
//      guide's usual start has the owner's singleplayer world opened to LAN at that port: it answers and is used;
//      nothing is started for it, and neither MC_EULA nor a server's memory is asked for;
//   3. building on: the pipeline's /v1 service (:8766) with the real drafter, unless one answers already;
//   4. the control service with the dashboard (:8770, or the next free port): the box's (docker), or inside
//      `npm run agent`, or `npm run control` alone (node);
//      Stopping: last started first, each one waited for; the agent ends its own session and gives
//      its server's lock back before the services go (ct44, src/upStop.ts). A second Ctrl-C hurries.
//      The box itself stays up, as the servers do (`npm run box:down` stops it).
//   5. building on: the planner (:8768), told the control service's address
//      (PIPELINE_PLANNER_OWNER_BUDGET_URL): it asks the owner's budget before every model call and
//      reports every call, so one limit stops agents and pipeline, and the dashboard's Usage tab
//      shows both. In agents mode its world is the agent's bot (AGENT_WORLD_API_PORT; from the box
//      through the port the box publishes for it); in admin mode `npm run admin` starts its own
//      planner with the same address. Since eyes1 that port is the planner's one world API only,
//      for what has no channel (a settlement made on its page, one of before the round): the
//      settlement an agent asks for is read through that agent's own bots, which fetch the
//      planner's questions (src/build/worldEyes.ts), so every agent that builds reads its own ground.
// The services read their own .env files; no key is printed or passed on by this script.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { stopAtOnce, stopInOrder, type Started } from "./upStop";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { parseArgs } from "node:util";
import { requireBuildAssist } from "./core/vanilla";
import { inferenceDir, missingPipeline, pipelineEnv, pipelinePython } from "./build/pipelinePaths";
import dotenv from "dotenv";
import { AGENT_BUILD_DEFAULT, BUILD_SWITCH_HOW, buildToolsSetting } from "./build/buildSwitch";
import { red } from "./core/red";
import { RUNTIME_ENV, agentRuntime, dockerMissing } from "./core/runtime";
import { BOX_DOWN_WORDS, COMPOSE_FILE, DEFAULT_OUT_PORTS, DEFAULT_WORLD_API_PORT, boxBehind, boxCodeVersions, boxDirs, boxMove, boxPorts, boxRuns, boxUpWords, composeEnv, findBox, forwardedNames, heldBackSecrets, runArgs, runsInBox, versionWords } from "./container/box";
import { parsePorts } from "./container/portForward";
import { ensureServer, listening } from "./server/ensureServer";
import { mainCheckout, systemDocker } from "./server/dockerPool";

const ROOT = path.resolve(__dirname, "..");
const INFERENCE_DIR = inferenceDir();
const PYTHON = pipelinePython();
const V1 = "http://127.0.0.1:8766";
const UI_DIR = path.join(ROOT, "pipeline", "ui");
const UI_BUILD = path.join(ROOT, "pipeline", "src", "settlement_planner", "service", "static", "index.html");

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const say = (line: string): void => console.log(`[up] ${line}`);

/** A start that a switch or a missing piece refuses: said in red, nothing started in its place. */
class Refused extends Error {}

/** The port of /v1, as V1 names it. */
const V1_PORT = 8766;

function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once("error", () => resolve(false));
    s.listen(port, "127.0.0.1", () => s.close(() => resolve(true)));
  });
}

async function firstFree(from: number, tries = 10): Promise<number> {
  for (let p = from; p < from + tries; p++) if (await portFree(p)) return p;
  return await new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const port = (s.address() as net.AddressInfo).port;
      s.close(() => resolve(port));
    });
  });
}

async function answers(url: string): Promise<boolean> {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(2000) })).ok;
  } catch {
    return false;
  }
}

async function waitUp(url: string, what: string, child: ChildProcess | null, seconds = 120): Promise<void> {
  const deadline = Date.now() + seconds * 1000;
  while (!(await answers(url))) {
    if (child && child.exitCode !== null) throw new Error(`${what} ended with ${child.exitCode} before it answered`);
    if (Date.now() > deadline) throw new Error(`${what} did not answer at ${url} within ${seconds} s`);
    await sleep(500);
  }
}


/** The newest modification time under a folder (the dashboard's sources). */
function newest(dir: string): number {
  let t = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    t = Math.max(t, entry.isDirectory() ? newest(p) : fs.statSync(p).mtimeMs);
  }
  return t;
}

function uiStale(): boolean {
  if (!fs.existsSync(UI_BUILD)) return true;
  const built = fs.statSync(UI_BUILD).mtimeMs;
  const sources = Math.max(newest(path.join(UI_DIR, "src")), fs.statSync(path.join(ROOT, "src", "control", "types.ts")).mtimeMs);
  return sources > built;
}

const children: Started[] = [];

/** ct44: every child ended in order and waited for; a further Ctrl-C a moment later ends the waiting. */
async function stopAll(): Promise<void> {
  const began = Date.now();
  let hurried = false;
  const hurry = new Promise<void>((resolve) => {
    const again = (): void => {
      // One Ctrl-C arrives more than once under `npm run` (the terminal's, then npm's and tsx's copies).
      if (hurried || Date.now() - began < 1500) return;
      hurried = true;
      say("again: ending everything at once");
      resolve();
    };
    process.on("SIGINT", again);
    process.on("SIGTERM", again);
  });
  await stopInOrder(children, { hurry, say });
}

function start(name: string, command: string, args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv; log?: string; stdin?: boolean }): ChildProcess {
  const child = spawn(command, args, { cwd: options.cwd ?? ROOT, env: options.env ?? process.env, stdio: [options.stdin ? "inherit" : "ignore", options.log ? "pipe" : "inherit", options.log ? "pipe" : "inherit"] });
  if (options.log) {
    const out = fs.createWriteStream(options.log);
    child.stdout?.pipe(out);
    child.stderr?.pipe(out);
  }
  // What has the terminal stops in order on an interrupt: the agent and the admin run.
  children.push({ name, child, interrupts: options.stdin === true });
  return child;
}

const tsx = (file: string, args: string[]): [string, string[]] => [process.execPath, ["--import", "tsx", file, ...args]];

/** The settings as the agent will read them: .env, and over it what the shell sets. */
function settingsNow(): { file: Record<string, string>; all: Record<string, string | undefined> } {
  let file: Record<string, string> = {};
  try {
    file = dotenv.parse(fs.readFileSync(path.join(ROOT, ".env")));
  } catch {
    // no .env: the defaults, and the shell's
  }
  const all: Record<string, string | undefined> = { ...file };
  for (const [name, value] of Object.entries(process.env)) if ((value ?? "") !== "" || !(name in all)) all[name] = value;
  return { file, all };
}

/** up1: on macOS, a word when the system is short of memory before another server or service is started; never a refusal. */
function memoryNote(): void {
  if (process.platform !== "darwin") return;
  const level = Number(spawnSync("sysctl", ["-n", "kern.memorystatus_vm_pressure_level"], { encoding: "utf8" }).stdout);
  if (level >= 2) say(`note: this Mac is short of memory (pressure level ${level}; 1 is normal). A server and the agent may be slow; closing other programs helps`);
}

const dockerRun = (args: string[], env: NodeJS.ProcessEnv): number => spawnSync("docker", args, { cwd: ROOT, env, stdio: "inherit", windowsHide: true }).status ?? 1;

/**
 * sw2: the box up with the ports this start needs (`out` to the PC: the planner's and /v1's; `into`
 * the box: the agent's world API). A box that runs with them is left as it is. One that lacks a port
 * is renewed when no run is in it, and else left alone: a restart would cut that run's network.
 *
 * up2: a box that runs the code of another commit than this checkout (`codeVersion`) is renewed too when no run is
 * in it, so that this command alone is enough after a change: before, the forwarder and the dashboard stayed the
 * image they were started from until `npm run box:down`. With a run in it the box is left and a line says so; the
 * agent this command starts has the checkout's code either way (its container is built at every start).
 */
function boxUp(env: NodeJS.ProcessEnv, need: { out: number[]; into: number[] }, codeVersion: string | null): void {
  const compose = (...words: string[]): number => dockerRun(["compose", "-f", COMPOSE_FILE, ...words], env);
  if (boxRuns()) {
    const has = boxPorts();
    const lacking = [...need.out.filter((p) => !has.out.includes(p)), ...need.into.filter((p) => !has.in.includes(p))];
    const behind = boxBehind(codeVersion, boxCodeVersions());
    const runs = lacking.length > 0 || behind ? runsInBox() : [];
    const move = boxMove({ lacking: lacking.length, behind: behind !== null, runs: runs.length });
    if (move === "keep" || move === "keep_old") {
      if (move === "keep") say("the box is up already and is left as it is");
      else
        say(
          `note: the box runs the code of ${versionWords(behind!)}, this checkout is at ${versionWords(codeVersion!)}, and ${runs.length === 1 ? "a run is" : `${runs.length} runs are`} in it (${runs.join(", ")}): it is left as it is, because renewing it would cut ${runs.length === 1 ? "that run's" : "their"} network. ` +
            "Its dashboard and its port forwarder stay the older code; the agent started now has this checkout's. The next npm run up with no run in the box renews it"
        );
      if (compose(...boxUpWords(true)) !== 0) throw new Refused("The box's dashboard did not come up (npm run box:logs shows why).");
      return;
    }
    if (move === "renew" && lacking.length === 0) {
      say(`the box runs the code of ${versionWords(behind!)}, this checkout is at ${versionWords(codeVersion!)}, and no run is in it: renewing it`);
      if (compose(...BOX_DOWN_WORDS) !== 0) throw new Refused("The box could not be stopped (npm run box:down).");
    } else if (move === "refuse") {
      throw new Refused(
        `The box that runs does not pass on port ${lacking.join(", ")}, which building needs (it was started before this was set up), and ${runs.length === 1 ? "a run is" : `${runs.length} runs are`} in it: ${runs.join(", ")}.\n` +
          `Renewing the box would cut ${runs.length === 1 ? "its" : "their"} network. End ${runs.length === 1 ? "it" : "them"} first (docker stop <name> stops one as Ctrl-C does), then run this command again; or start with building off (BRAIN_BUILD=off).`
      );
    } else {
      say(`the box that runs does not pass on port ${lacking.join(", ")} and no run is in it: renewing it`);
      if (compose(...BOX_DOWN_WORDS) !== 0) throw new Refused("The box could not be stopped (npm run box:down).");
    }
  }
  say("starting the box (its image is built from this checkout: minutes the first time, seconds after)");
  if (compose(...boxUpWords(false)) !== 0) throw new Refused("The box did not come up. A port it publishes may be taken on this PC (the dashboard's, BOX_CONTROL_PORT; the world API's, BOX_WORLD_API_PORT); npm run box:logs shows more.");
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  const split = argv.indexOf("--");
  const own = split === -1 ? argv : argv.slice(0, split);
  const agentArgs = split === -1 ? [] : argv.slice(split + 1);
  const { file, all } = settingsNow();
  const { values } = parseArgs({
    args: own,
    options: {
      mode: { type: "string", default: "agents" },
      server: { type: "string", default: (all.MC_SERVER ?? "").trim() || "1" },
      servers: { type: "string" },
      "no-agent": { type: "boolean", default: false },
      "planner-port": { type: "string", default: "8768" },
      "control-port": { type: "string", default: (all.CONTROL_PORT ?? "").trim() || "8770" },
      "skip-ui": { type: "boolean", default: false },
      resume: { type: "string" }
    }
  });
  if (values.mode !== "agents" && values.mode !== "admin") throw new Error(`--mode is agents or admin, not ${values.mode}`);
  // In agents mode the planner's data is one folder already (pipeline/data/planner), the same at every start.
  if (values.resume && values.mode !== "admin") throw new Error("--resume is for --mode admin; in agents mode the planner keeps its data between starts anyway");
  // sw1: the whole building part is off until it is switched on by hand. sw2: the agent's place is the box.
  const building = buildToolsSetting(all, AGENT_BUILD_DEFAULT) !== "off";
  // Admin mode has no agent: an observer and the planner's own placement, on the PC as before.
  const inBox = values.mode === "agents" && agentRuntime(all) === "docker";
  if (values.mode === "admin") {
    if (!building) throw new Refused(`Building is switched off (BRAIN_BUILD=off), and admin mode is nothing but building: its designs cost real money. To switch building on, ${BUILD_SWITCH_HOW.replace("the agent", "this command")}.`);
    requireBuildAssist("npm run up -- --mode admin (the planner's admin mode)");
  }
  if (building && !fs.existsSync(PYTHON)) throw new Error(missingPipeline(PYTHON));
  if (inBox) {
    if (!fs.existsSync(path.join(ROOT, ".env"))) throw new Refused(`No .env in ${ROOT}: copy .env.example to .env and fill it in (the box reads it as the agent on the PC does).`);
    const docker = spawnSync("docker", ["version", "--format", "{{.Server.Version}}"], { encoding: "utf8", windowsHide: true });
    if (docker.error || docker.status !== 0) throw new Refused(dockerMissing(docker.error ? `the docker command could not be started: ${docker.error.message}` : (docker.stderr || docker.stdout || "no answer").trim().split(/\r?\n/)[0].slice(0, 200)));
  }
  const logs = path.join(ROOT, "runs", `${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}_up_s${values.server}`);
  fs.mkdirSync(logs, { recursive: true });
  process.env.MC_SERVER = values.server;
  if (building) say(`building is on (BRAIN_BUILD=${buildToolsSetting(all, AGENT_BUILD_DEFAULT)}): /v1 and the planner are started, and the agent is given their addresses`);
  else console.log(red(`[up] Building is off (BRAIN_BUILD=off, the default): /v1 and the planner are not started, the agent has no build tools and refuses a building task in the game's chat. Designs are made by a large model and cost real money, so building is switched on by hand: ${BUILD_SWITCH_HOW.replace("the agent", "this command")}.`));
  if (values.mode === "agents") say(inBox ? `the agent's place is the box (${RUNTIME_ENV}=docker, the default)` : `the agent runs as a plain Node process on this PC (${RUNTIME_ENV}=node): the programs the model writes run with your own rights here`);

  // 1. The dashboard's build: the PC's control service and the planner serve it; the box's image has its own.
  if (!values["skip-ui"] && (!inBox || building) && uiStale()) {
    say("the dashboard's build is missing or older than its sources: building it (pipeline/ui)");
    const npm = process.platform === "win32" ? "npm.cmd" : "npm";
    const built = spawnSync(npm, ["run", "build"], { cwd: UI_DIR, stdio: "inherit", shell: process.platform === "win32" });
    if (built.status !== 0) throw new Error("the dashboard did not build (npm run build in pipeline/ui)");
  }
  // 2. The servers.
  if (values.servers) {
    say(`the Minecraft server pool: ${values.servers} servers`);
    const [cmd, args] = tsx("src/server/servers.ts", ["up", values.servers]);
    const up = spawnSync(cmd, args, { cwd: ROOT, stdio: "inherit" });
    if (up.status !== 0) throw new Error("the servers did not come up (npm run servers:up)");
  }
  // 2b. up1: the server the agent joins (admin mode: its observer). One that answers is used as it is; else the
  // pool server of that number is started and waited for. Without an agent no server is needed.
  // lan2: what answers there in the guide's usual start is the owner's singleplayer world, opened to LAN.
  if (!(values.mode === "agents" && values["no-agent"])) {
    memoryNote();
    const server = await ensureServer({
      docker: systemDocker,
      env: { ...all, MC_SERVER: values.server },
      file,
      root: mainCheckout,
      listening,
      say,
      sleep
    });
    if (server.kind === "refused") throw new Refused(server.message);
    say(server.message);
    if (server.server === null) say("it is not a pool server of this PC (a singleplayer world opened to LAN, or a server of your own): what works by the pool's own console (the build aids of MC_VANILLA=build-assist) does not reach it");
  }
  // 3. /v1.
  if (building) {
    if (await answers(`${V1}/v1/health`)) say(`/v1 answers at ${V1} already; it is left running`);
    else {
      const v1 = start("/v1", PYTHON, ["-m", "building_inference.main"], { cwd: INFERENCE_DIR, env: pipelineEnv({ PYTHONUNBUFFERED: "1" }), log: path.join(logs, "inference.log") });
      await waitUp(`${V1}/v1/health`, "the /v1 service", v1);
      say(`/v1 started at ${V1}`);
    }
  }
  const data = path.join(INFERENCE_DIR, "data", "planner");
  /** The planner in agents mode, its world the agent's bot at `worldPort`. */
  const startPlanner = async (plannerPort: number, worldPort: number, controlUrl: string, where: string): Promise<void> => {
    const plannerUrl = `http://127.0.0.1:${plannerPort}`;
    const planner = start(
      "planner",
      PYTHON,
      ["-c", "from settlement_planner.service.app import run; run()"],
      {
        cwd: INFERENCE_DIR,
        env: pipelineEnv({
          PYTHONPATH: path.join(ROOT, "pipeline", "src"),
          PYTHONUNBUFFERED: "1",
          PIPELINE_PLANNER_PORT: String(plannerPort),
          PIPELINE_PLANNER_DATA_DIR: data,
          PIPELINE_PLANNER_PLACEMENT: "agents",
          PIPELINE_PLANNER_WORLD_API_URL: `http://127.0.0.1:${worldPort}`,
          PIPELINE_PLANNER_INFERENCE_URL: V1,
          PIPELINE_PLANNER_OWNER_BUDGET_URL: controlUrl
        }),
        log: path.join(logs, "planner.log")
      }
    );
    await waitUp(`${plannerUrl}/api/health`, "the planner", planner);
    say(`planner ${plannerUrl} (agents mode${values["no-agent"] ? ", no agent: its world API answers once an agent with AGENT_WORLD_API_PORT runs" : `, its world the agent's bot${where}`}), one budget with the dashboard`);
  };

  // 4. The control service with the dashboard, and the planner after it.
  if (inBox) {
    // The box's ports are fixed when it starts: the planner's is the one named, never the next free one.
    const plannerPort = Number(values["planner-port"]);
    const worldPort = Number((all.BOX_WORLD_API_PORT ?? "").trim()) || DEFAULT_WORLD_API_PORT;
    const controlUrl = `http://127.0.0.1:${(all.BOX_CONTROL_PORT ?? "").trim() || "8770"}`;
    if (building && !(await portFree(plannerPort))) throw new Refused(`Port ${plannerPort} is taken on this PC, and the box reaches the planner on that port only. End what holds it (another npm run up, a planner started by hand), or name another: npm run up -- --planner-port <port>.`);
    const found = findBox();
    const composed = composeEnv(process.env, found, file);
    const out = building ? [plannerPort, V1_PORT] : [];
    // What the box is started with, should it be started here: the owner's ports (or the defaults) and this start's.
    const base = (composed.BOX_OUT_PORTS ?? "").trim() || (file.BOX_OUT_PORTS ?? "").trim() || DEFAULT_OUT_PORTS;
    const more = out.filter((port) => !parsePorts(base, "BOX_OUT_PORTS").includes(port));
    const boxEnv = { ...composed, ...(more.length > 0 ? { BOX_OUT_PORTS: `${base} ${more.join(" ")}` } : {}) } as NodeJS.ProcessEnv;
    for (const dir of boxDirs(found)) fs.mkdirSync(dir, { recursive: true });
    boxUp(boxEnv, { out, into: building ? [worldPort] : [] }, found.codeVersion);
    say(`dashboard ${controlUrl}/ (Usage: ${controlUrl}/#usage), the box's`);
    if (building) await startPlanner(plannerPort, worldPort, controlUrl, ", reached through the box");
    if (!values["no-agent"]) {
      for (const name of heldBackSecrets(process.env, file)) say(`note: ${name} of this shell is not passed into the box; the box uses ${file[name] ? ".env's" : "none (.env sets none)"}`);
      const scripts = Object.keys((JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")) as { scripts?: Record<string, string> }).scripts ?? {});
      const given = [`MC_SERVER=${values.server}`, ...(building ? [`PIPELINE_PLANNER_URL=http://127.0.0.1:${plannerPort}`, `PIPELINE_V1_URL=${V1}`, `AGENT_WORLD_API_PORT=${worldPort}`] : [])];
      const args = runArgs({ env: given, build: true, command: ["npm", "run", "agent", "--", ...agentArgs] }, forwardedNames(process.env, file), scripts);
      // Named, so that it can be stopped by its name should docker's own process be gone before it.
      boxAgent = `voxelborne-up-agent-${process.pid}`;
      args.splice(args.indexOf("run") + 1, 0, "--name", boxAgent);
      say("starting the agent in the box");
      start("agent", "docker", args, { env: boxEnv, stdin: true });
    }
  } else {
    const controlPort = await firstFree(Number(values["control-port"]));
    const controlUrl = `http://127.0.0.1:${controlPort}`;
    const plannerPort = (await portFree(Number(values["planner-port"]))) ? Number(values["planner-port"]) : await firstFree(Number(values["planner-port"]) + 1);
    const plannerUrl = `http://127.0.0.1:${plannerPort}`;
    const shared = { CONTROL_PORT: String(controlPort), ...(building ? { PIPELINE_PLANNER_URL: plannerUrl, PIPELINE_PLANNER_OWNER_BUDGET_URL: controlUrl } : {}) };
    let main: ChildProcess;
    if (values.mode === "admin") {
      const [cmd, args] = tsx("src/control/cli.ts", []);
      start("dashboard", cmd, args, { env: { ...process.env, ...shared }, log: path.join(logs, "control.log") });
      await waitUp(`${controlUrl}/control/state`, "the control service", null);
      say(`dashboard ${controlUrl}/`);
      const [acmd, aargs] = tsx("src/build/adminRun.ts", ["--server", values.server, "--planner-port", String(plannerPort), ...(values.resume ? ["--resume", values.resume] : [])]);
      main = start("admin", acmd, aargs, { env: { ...process.env, ...shared }, stdin: true });
    } else {
      const worldPort = await firstFree(18_770);
      // sw1: with building on the agent is given the design service too (PIPELINE_V1_URL): before, only the planner.
      const env = { ...process.env, ...shared, ...(building ? { AGENT_WORLD_API_PORT: String(worldPort), PIPELINE_V1_URL: V1 } : {}) };
      if (values["no-agent"]) {
        const [cmd, args] = tsx("src/control/cli.ts", []);
        main = start("dashboard", cmd, args, { env, log: path.join(logs, "control.log") });
      } else {
        const [cmd, args] = tsx("src/brain/cli.ts", agentArgs);
        main = start("agent", cmd, args, { env, stdin: true });
      }
      await waitUp(`${controlUrl}/control/state`, "the control service", main, 180);
      say(`dashboard ${controlUrl}/ (Usage: ${controlUrl}/#usage)`);
      if (building) await startPlanner(plannerPort, worldPort, controlUrl, "");
    }
  }
  say(`logs in ${logs}; Ctrl-C stops everything${inBox ? " but the box, which stays up as the servers do (npm run box:down stops it)" : ""}`);
  if (children.length === 0) {
    // The box's dashboard alone (docker, no agent, building off): nothing of this command's own to wait for.
    say("nothing else to start: the box runs by itself");
    return 0;
  }
  const why = await Promise.race([
    new Promise<string>((resolve) => process.once("SIGINT", () => resolve("Ctrl-C"))),
    new Promise<string>((resolve) => process.once("SIGTERM", () => resolve("SIGTERM"))),
    ...children.map(({ name, child }) => new Promise<string>((resolve) => child.once("exit", (code) => resolve(`${name} ended (${code})`))))
  ]);
  say(`stopping: ${why}`);
  return 0;
}

/** sw2: the agent's container in the box, by the name this command gave it; null when it started none. */
let boxAgent: string | null = null;

/** The agent's container ended with docker's own process, or is stopped now by its name (as Ctrl-C stops it). */
function stopBoxAgent(): void {
  if (!boxAgent) return;
  const state = spawnSync("docker", ["inspect", "-f", "{{.State.Running}}", boxAgent], { encoding: "utf8", windowsHide: true });
  if (state.status !== 0 || state.stdout.trim() !== "true") return;
  say("the agent's container still runs: stopping it");
  spawnSync("docker", ["stop", boxAgent], { stdio: "ignore", windowsHide: true });
}

// However this process ends, what it started ends with it.
process.once("exit", () => stopAtOnce(children));

main()
  .then(async (code) => {
    await stopAll();
    stopBoxAgent();
    process.exit(code);
  })
  .catch(async (error: unknown) => {
    console.error(error instanceof Refused ? red(error.message) : error instanceof Error ? error.message : error);
    await stopAll();
    stopBoxAgent();
    process.exit(1);
  });

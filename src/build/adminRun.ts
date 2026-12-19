// Round w8: the planner's admin mode on a vanilla server, one command.
//   npm run admin -- --server 1 [--arm 3600] [--drafter real|hut] [--planner-port 8768]
//   npm run admin -- --server 1 --settle "two cottages and a road" --area <x>,<z>,<w>,<d> [--undo]
//   npm run admin -- --server 1 --resume last     go on with the planner data of the last admin run of this server
//                                                (or --resume <run folder>): its settlements, plans, history and undo
// Starts what admin mode needs for pool server <n>, and stops it again at the end (Ctrl-C):
//   1. the pipeline's /v1 service with the real drafter (from PIPELINE_DIR, default the main
//      checkout's pipeline/ with its .venv and the owner's pipeline/.env, so its models are the ones
//      used), unless one answers already; with --drafter hut none (a house of fixed blocks, no model);
//   2. the admin backend (src/build/adminBackend.ts): the observer bot PlannerEye in spectator mode,
//      RCON, the planner's world API with placement by server command;
//   3. this checkout's planner with PIPELINE_PLANNER_PLACEMENT=world against that backend, its
//      data in runs/<time>_admin_s<n>/planner; the planner's page is its URL. With --resume the
//      data is an earlier run's, used where it lies (src/build/adminResume.ts): a restart to load
//      changed code keeps the settlement, and what stands in the world can still be undone.
// Placement is off unless its window is open: --arm <seconds> at the start (default 3,600, the
// longest; 0 starts it shut), and typing "arm <seconds>" or "disarm" here while it runs. The
// planner can shut it (its disarm), never open it. Agents on the same server are not touched: the
// backend writes only what the planner places.
// --settle runs one settlement through it without the page: surveyed, composed by the planner's
// model, roads laid, released, placed; then checked cell for cell against what the planner placed
// (src/build/adminCheck.ts), and with --undo undone and checked against the world before. A
// summary goes to runs/<...>/admin-summary.json. No key is printed: the services read their .env.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import readline from "node:readline";
import { parseArgs } from "node:util";
import { loadEvalConfig } from "../eval/config";
import { timestampForPath } from "../eval/trace";
import { WriteRecord, compareWorld, describeComparison } from "./adminCheck";
import { startAdminBackend, type AdminBackend } from "./adminBackend";
import { PLANNER_DATABASE, resumeDataDir } from "./adminResume";
import { requireBuildAssist } from "../core/vanilla";
import { inferenceDir, missingPipeline, pipelineEnv, pipelinePython } from "./pipelinePaths";

const ROOT = path.resolve(__dirname, "..", "..");
const INFERENCE_DIR = inferenceDir();
const PYTHON = pipelinePython();
const V1 = "http://127.0.0.1:8766";

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once("error", () => resolve(false));
    s.listen(port, "127.0.0.1", () => s.close(() => resolve(true)));
  });
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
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

async function waitUp(url: string, what: string, child: ChildProcess, seconds = 90): Promise<void> {
  const deadline = Date.now() + seconds * 1000;
  while (!(await answers(url))) {
    if (child.exitCode !== null) throw new Error(`${what} exited with ${child.exitCode}`);
    if (Date.now() > deadline) throw new Error(`${what} did not answer within ${seconds} s`);
    await sleep(500);
  }
}

/** A process tree ended (on Windows a venv's python is a launcher with a child). */
function stop(child: ChildProcess | null): void {
  if (!child?.pid || child.exitCode !== null) return;
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  else child.kill("SIGTERM");
}

const numbers = (raw: string, n: number, what: string): number[] => {
  const v = raw.split(",").map((s) => Number(s.trim()));
  if (v.length !== n || !v.every(Number.isInteger)) throw new Error(`${what} is ${n} whole numbers separated by commas, not ${JSON.stringify(raw)}`);
  return v;
};

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      server: { type: "string", default: process.env.MC_SERVER ?? "1" },
      arm: { type: "string", default: "3600" },
      drafter: { type: "string", default: "real" },
      "planner-port": { type: "string", default: "8768" },
      "world-port": { type: "string", default: "0" },
      eye: { type: "string", default: process.env.WORLD_API_BOT ?? "PlannerEye" },
      look: { type: "string" },
      settle: { type: "string" },
      area: { type: "string" },
      blocks: { type: "string" },
      "max-plots": { type: "string", default: "4" },
      minutes: { type: "string", default: "60" },
      undo: { type: "boolean", default: false },
      check: { type: "boolean", default: false },
      resume: { type: "string" }
    }
  });
  process.env.MC_SERVER = values.server;
  const config = loadEvalConfig();
  if (values.drafter !== "real" && values.drafter !== "hut") throw new Error(`--drafter is real or hut, not ${values.drafter}`);
  const armSeconds = Number(values.arm);
  if (!Number.isInteger(armSeconds) || armSeconds < 0) throw new Error(`--arm is whole seconds (0 starts shut), not ${values.arm}`);
  const area = values.area ? numbers(values.area, 4, "--area") : null;
  if (values.settle && !area) throw new Error("--settle needs --area <x>,<z>,<width>,<depth>");
  requireBuildAssist("npm run admin (the planner's admin mode)");
  if (!fs.existsSync(PYTHON)) throw new Error(missingPipeline(PYTHON));
  // Before anything is started: a --resume that names no data ends here, not with a planner on an empty database.
  const resumed = values.resume ? resumeDataDir(path.join(ROOT, "runs"), values.server, values.resume) : null;
  const out = path.join(ROOT, "runs", `${timestampForPath()}_admin_s${values.server}`);
  fs.mkdirSync(out, { recursive: true });
  const trace = fs.createWriteStream(path.join(out, "backend.jsonl"));
  const log = (e: Record<string, unknown>): void => void trace.write(`${JSON.stringify({ t: new Date().toISOString(), ...e })}\n`);
  const record = new WriteRecord();
  let inference: ChildProcess | null = null;
  let planner: ChildProcess | null = null;
  let backend: AdminBackend | null = null;
  try {
    // 1. /v1 with the real drafter, unless it runs already (the hut drafter needs none).
    if (values.drafter === "real") {
      if (await answers(`${V1}/v1/health`)) console.log(`/v1 answers at ${V1} already; it is left running`);
      else {
        inference = spawn(PYTHON, ["-m", "building_inference.main"], { cwd: INFERENCE_DIR, env: pipelineEnv({ PYTHONUNBUFFERED: "1" }) });
        const l = fs.createWriteStream(path.join(out, "inference.log"));
        inference.stdout?.pipe(l);
        inference.stderr?.pipe(l);
        await waitUp(`${V1}/v1/health`, "the /v1 service", inference);
        console.log(`/v1 started at ${V1}`);
      }
    }
    // 2. The backend: the observer and placement by command.
    const look = values.look ? numbers(values.look, 3, "--look") : area ? [area[0]! + Math.floor(area[2]! / 2), 120, area[1]! + Math.floor(area[3]! / 2)] : null;
    backend = await startAdminBackend({
      config,
      eye: values.eye,
      port: Number(values["world-port"]),
      armSeconds,
      journalDir: path.join(out, "journal"),
      ...(look ? { lookAt: { x: look[0]!, y: look[1]!, z: look[2]! } } : {}),
      log,
      onWrite: (w) => {
        record.add(w);
        console.log(`${w.kind} ${w.placementId ?? ""} [${w.box.min.x},${w.box.min.y},${w.box.min.z}]..[${w.box.max.x},${w.box.max.y},${w.box.max.z}]: ${w.changed} cells written${w.mismatched ? `, ${w.mismatched} not shown as wanted` : ""}`);
      }
    });
    const p = backend.eye.entity.position;
    console.log(`admin backend ${backend.url}: ${values.eye} (spectator) at (${Math.floor(p.x)}, ${Math.floor(p.y)}, ${Math.floor(p.z)}) on server ${values.server}; placement ${backend.window.armed ? `open for ${backend.window.secondsRemaining} s` : "shut (type arm <seconds>)"}`);
    // 3. The planner in admin mode against it.
    let plannerPort = Number(values["planner-port"]);
    if (!(await portFree(plannerPort))) {
      const taken = plannerPort;
      plannerPort = await freePort();
      console.log(`port ${taken} is taken; the planner gets ${plannerPort}`);
    }
    const data = resumed ?? path.join(out, "planner");
    if (resumed) log({ type: "admin_resumed", data: resumed });
    const plannerEnv = pipelineEnv({
      PYTHONPATH: path.join(ROOT, "pipeline", "src"),
      PYTHONUNBUFFERED: "1",
      PIPELINE_PLANNER_PORT: String(plannerPort),
      PIPELINE_PLANNER_DATA_DIR: data,
      PIPELINE_PLANNER_DATABASE_PATH: path.join(data, PLANNER_DATABASE),
      PIPELINE_PLANNER_PLACEMENT: "world",
      PIPELINE_PLANNER_WORLD_API_URL: backend.url,
      PIPELINE_PLANNER_INFERENCE_URL: V1
    });
    planner =
      values.drafter === "real"
        ? spawn(PYTHON, ["-c", "from settlement_planner.service.app import run; run()"], { cwd: INFERENCE_DIR, env: plannerEnv })
        : spawn(PYTHON, [path.join(ROOT, "pipeline", "tools", "agents_planner.py"), "--port", String(plannerPort), "--world", backend.url, "--placement", "world", "--data", data], { cwd: path.join(ROOT, "pipeline"), env: plannerEnv });
    const pl = fs.createWriteStream(path.join(out, "planner.log"));
    planner.stdout?.pipe(pl);
    planner.stderr?.pipe(pl);
    const plannerUrl = `http://127.0.0.1:${plannerPort}`;
    await waitUp(`${plannerUrl}/api/health`, "the planner", planner);
    console.log(`planner ${plannerUrl} (admin mode, ${values.drafter === "real" ? "the real drafter" : "the hut drafter"}); ${resumed ? `it goes on with the data in ${resumed}, its logs in ${out}` : `its data and logs in ${out}`}`);
    if (values.check) {
      const arming = (await (await fetch(`${plannerUrl}/api/world/arming`)).json()) as Record<string, unknown>;
      console.log(`planner health ${JSON.stringify(await (await fetch(`${plannerUrl}/api/health`)).json())}; the world's arming as the planner sees it ${JSON.stringify(arming)}`);
      return 0;
    }
    if (values.settle) return await settle(plannerUrl, backend, record, out, values.settle, area!, values.blocks, Number(values["max-plots"]), Number(values.minutes), values.undo);
    // Serve until Ctrl-C (or the observer is gone), with arm/disarm typed here.
    console.log(`Open ${plannerUrl}/ for the planner. Type "arm <seconds>", "disarm" or "status"; Ctrl-C stops everything.`);
    const rl = readline.createInterface({ input: process.stdin });
    rl.on("line", (line) => {
      const [word, arg] = line.trim().split(/\s+/);
      if (word === "arm") console.log(`placement open for ${backend!.window.arm(Number(arg) || 600)} s`);
      else if (word === "disarm") (backend!.window.disarm(), console.log("placement shut"));
      else if (word === "status") console.log(`placement ${backend!.window.armed ? `open, ${backend!.window.secondsRemaining} s left` : "shut"}; ${record.writes.length} writes`);
      else if (word) console.log('"arm <seconds>", "disarm" or "status"');
      if (word === "arm") log({ type: "admin_armed", seconds: backend!.window.secondsRemaining, by: "terminal" });
    });
    const why = await Promise.race([new Promise<string>((resolve) => process.once("SIGINT", () => resolve("Ctrl-C"))), backend.ended.then((r) => `the observer left (${r})`)]);
    rl.close();
    console.log(`stopping: ${why}`);
    return 0;
  } finally {
    stop(planner);
    stop(inference);
    await backend?.close().catch(() => undefined);
    trace.end();
  }
}

type Plan = { id: string; status: string; plots: Array<{ key: string; kind: string; status: string; statusDetail: string; placed: boolean; prompt: string; size: number[] }> };

/** One settlement through the planner without its page, then checked by code. */
async function settle(url: string, backend: AdminBackend, record: WriteRecord, out: string, description: string, area: number[], blocks: string | undefined, maxPlots: number, minutes: number, undo: boolean): Promise<number> {
  const call = async <T>(method: string, route: string, body?: unknown): Promise<T> => {
    const r = await fetch(`${url}/api${route}`, { method, ...(body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
    const text = await r.text();
    if (!r.ok) throw new Error(`${method} ${route}: HTTP ${r.status} ${text.slice(0, 400)}`);
    return (text ? JSON.parse(text) : {}) as T;
  };
  const started = Date.now();
  const [x, z, width, depth] = area as [number, number, number, number];
  const only = blocks ? ` Use only these blocks: ${blocks.split(",").map((b) => b.trim().replace(/^minecraft:/, "")).filter(Boolean).join(", ")}.` : "";
  const created = await call<{ plan: { id: string } }>("POST", "/settlements", { name: "w8 admin settlement", origin: [x, z], size: [width, depth], source: "world" });
  const planId = created.plan.id;
  console.log(`surveyed ${width} by ${depth} at (${x}, ${z}); plan ${planId}; composing "${description}"`);
  const composed = await call<{ plan: Plan; notes: string[]; unplaced: string[] }>("POST", `/plans/${planId}/compose`, { prompt: `${description}${only}`, replace: true, max_plots: maxPlots });
  for (const key of composed.unplaced ?? []) await call("DELETE", `/plans/${planId}/plots/${encodeURIComponent(key)}`);
  if (composed.plan.plots.filter((p) => p.kind === "building" && p.placed).length >= 2) {
    try {
      await call("POST", `/plans/${planId}/roads`);
    } catch (error) {
      console.log(`no road: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const released = await call<{ plan: Plan }>("POST", `/plans/${planId}/release`);
  console.log(`released: ${released.plan.plots.map((p) => `${p.key} (${p.kind}${p.kind === "building" ? ` ${p.size.join("x")}` : ""})`).join(", ")}`);
  const deadline = Date.now() + minutes * 60_000;
  let plan = released.plan;
  let last = "";
  for (;;) {
    plan = (await call<{ plan: Plan }>("GET", `/plans/${planId}`)).plan;
    const line = plan.plots.map((p) => `${p.key} ${p.status}`).join(", ");
    if (line !== last) console.log(`${Math.round((Date.now() - started) / 1000)} s: ${line}`);
    last = line;
    if (plan.plots.every((p) => ["applied", "failed"].includes(p.status))) break;
    if (Date.now() > deadline) break;
    await sleep(3_000);
  }
  const placedAt = Date.now();
  const placed = compareWorld(backend.reader, record.now());
  const changed = record.changed().length;
  console.log(`placed (${Math.round((placedAt - started) / 1000)} s, ${record.writes.length} writes, ${changed} cells changed): ${describeComparison(placed)}`);
  for (const w of placed.wrong.slice(0, 20)) console.log(`  ${w}`);
  const builds = (await call<{ builds: Array<{ plotKey: string; stage: string; detail: string; model: string; tokens: Record<string, number> }> }>("GET", `/plans/${planId}/builds`)).builds;
  const compositions = (await call<{ compositions: Array<{ model: string; tokens: Record<string, number> }> }>("GET", `/plans/${planId}/compositions`)).compositions;
  const summary: Record<string, unknown> = { planId, description, area, seconds: Math.round((placedAt - started) / 1000), plots: plan.plots.map((p) => ({ key: p.key, kind: p.kind, status: p.status, detail: p.statusDetail, size: p.size })), builds, compositions, writes: record.writes.map((w) => ({ kind: w.kind, box: w.box, changed: w.changed, mismatched: w.mismatched })), changedCells: changed, placed: { ...placed, ground: placed.ground.length, wrong: placed.wrong.slice(0, 50) } };
  let ok = plan.plots.every((p) => p.status === "applied") && placed.wrong.length === 0 && placed.unknown === 0;
  if (undo) {
    const undone = await call<{ undone: string[]; stoppedAt: string | null; reason: string | null }>("POST", `/plans/${planId}/undo`);
    const back = compareWorld(backend.reader, record.original());
    console.log(`undone ${undone.undone.join(", ")}${undone.stoppedAt ? `, stopped at ${undone.stoppedAt}: ${undone.reason}` : ""}: ${describeComparison(back)}`);
    for (const w of back.wrong.slice(0, 20)) console.log(`  ${w}`);
    summary.undo = { ...undone, back: { ...back, ground: back.ground.length, wrong: back.wrong.slice(0, 50) } };
    ok = ok && !undone.stoppedAt && back.wrong.length === 0 && back.unknown === 0;
  }
  fs.writeFileSync(path.join(out, "admin-summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(`summary: ${path.join(out, "admin-summary.json")}`);
  return ok ? 0 : 1;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
);

// ct3: a town of two districts planned by two site managers, each a process of its own, on a real
// server, with no model and no cost.
//
// The real things: `npm run agent` twice (the first started here, the second by the first, with
// --beside), the server's lock and the seat beside it, the bots, the planner (the pipeline, agents
// mode) with its towns, the layout, a district's plan on the world's own ground, the eyes that fetch
// the planner's questions and answer them from the managers' chunks, the mailbox, the stop in order.
// Stand-ins: the agents' model is scripted behind HTTP (src/brain/testing/scriptedModel.ts), the
// planner's planning model gives canned replies and its drafter is a hut
// (pipeline/tools/agents_planner.py --llm). Nothing is built in the world: no builder is started, so
// the districts' packages stay open. The run with a model that builds is round ct4, the owner's go.
//
// Run it by hand on a pool server nothing else holds (the CLI takes the lock itself; the server
// has to take two bots), with the pipeline's Python (PIPELINE_PYTHON, or pipeline/.venv):
//   MC_SERVER=2 npx tsx src/brain/town/town.series.ts
// It prints each manager's steps and fails unless: the town is planned in two districts, each held
// and planned by another manager, the gate between them has its two ends, a package of each
// district came out (its ground was read through its own manager's eyes), each manager read the
// other's message, and both processes ended by themselves. TOWN_SIDE (west) is the side of the
// first district the second lies on: one with land, where the world's spawn is on a coast.
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { pipelinePython } from "../../build/pipelinePaths";
import type { TownView } from "../../build/planner";
import { scriptedModel, type ScriptedCall, type ScriptedRequest } from "../testing/scriptedModel";

const REPO = path.resolve(__dirname, "..", "..", "..");
const FIRST = "TownBob";
const SECOND = "TownEmma";
const TOWN_GOAL = "Build a small town in two districts here, a market quarter and a craft quarter, 6 buildings in all, of cobblestone and oak planks. Use 2 site managers.";

/** The planning model's canned replies: the town's districts, then the same small program for each district. */
const REPLIES = [
  {
    style: "Cobblestone walls on a cobblestone footing, roofs of oak planks.",
    main_road: { surface: "minecraft:cobblestone", width: 3 },
    districts: [
      { key: "market", title: "Market quarter", buildings: 3, character: "The town's heart: a small market hall and two shops with living rooms above them." },
      { key: "craft", title: "Craft quarter", buildings: 3, near: "market", side: (process.env.TOWN_SIDE ?? "west") as "west", character: "A smithy and two workshops with the workers' rooms beside them, low and plain." }
    ]
  },
  {
    style: "Cobblestone and oak planks.",
    plots: [
      { key: "hall", prompt: "A small hall of cobblestone with a flat roof of oak planks and one door.", size: [9, 6, 9], priority: 10 },
      { key: "house-a", prompt: "A small house of cobblestone with a flat roof of oak planks and one door.", size: [7, 6, 7] },
      { key: "house-b", prompt: "A small house of cobblestone with a flat roof of oak planks and one door.", size: [7, 6, 8] }
    ],
    roads: { surface: "minecraft:cobblestone", width: 3 }
  }
];

const finish = (success: boolean, summary: string): ScriptedCall => ({ tool: "finish", args: { success, summary, criterion_observed: null } });

/** What a manager does next, from what its tools answered so far. */
function decide(r: ScriptedRequest): ScriptedCall {
  const goal = /^Goal: (.*)$/m.exec(r.first)?.[1] ?? "";
  const all = r.texts.join("\n");
  const last = r.lastTool;
  const me = goal === TOWN_GOAL ? FIRST : SECOND;
  const other = me === FIRST ? SECOND : FIRST;
  const said = (text: string): boolean => all.includes(text);
  // Away from the district's middle: walk there, then ask again.
  const away = /blocks from its middle at \((-?\d+), (-?\d+)\): go there first/.exec(last);
  if (away) return { tool: "run_program", args: { code: `const r = await mc.goTo({ x: ${away[1]}, z: ${away[2]} }, { range: 3, timeoutMs: 110000 }); log("at " + JSON.stringify(r.position));`, timeout_seconds: 120 } };
  if (me === FIRST && !said("The planner planned the town") && !said("The planner already holds a town")) {
    // ct4: a model asks for the town half a minute after it joined, with every chunk round it loaded;
    // asked in the first second, nine tenths of the ground were still unknown and the read was short.
    if (!said("waited for the chunks")) return { tool: "run_program", args: { code: `await mc.wait(${Number(process.env.TOWN_WAIT_MS ?? 20000)}); log("waited for the chunks");`, timeout_seconds: 60 } };
    const at = /Position \((-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\)/.exec(all);
    if (/^Error:/.test(last) && r.turn > 3) return finish(false, `plan_town failed: ${last.slice(0, 200)}`);
    return { tool: "plan_town", args: { description: "A small town of cobblestone and oak planks: a market quarter and a craft quarter.", buildings: 6, x: Math.round(Number(at?.[1] ?? 0)), z: Math.round(Number(at?.[3] ?? 0)), managers: 2, blocks: ["cobblestone", "oak_planks"] } };
  }
  const town = /\((town_[a-z0-9]+)(?: at the build planner)?\)/.exec(all)?.[1] ?? null;
  if (!said("You are its site manager.")) {
    if (/^Error: .* could not be planned/.test(last) && r.turn > 12) return finish(false, `plan_district failed: ${last.slice(0, 300)}`);
    if (r.turn > 30) return finish(false, "no district planned after thirty turns");
    return { tool: "plan_district", args: { town, wait_seconds: null } };
  }
  if (!said(`Sent to ${other}`) && !said("Sent to the town's other site managers")) {
    return { tool: "message_manager", args: { to: me === FIRST ? null : other, text: `${me} here: my district is planned, and its main street is at the gate.` } };
  }
  // Until the other's message is read (it comes with a turn's news), look at the town by waiting on it.
  if (!said(`${other} `) || !new RegExp(`${other}(?: \\(site manager of [^)]*\\))? writes`).test(all)) {
    if (r.turn > 40) return finish(false, `no message of ${other} after forty turns`);
    return { tool: "run_program", args: { code: "await mc.wait(5000);", timeout_seconds: 20 } };
  }
  // Its district's first work package: the planner captured that ground through this manager's eyes.
  if (!said("Open work packages")) {
    if (r.turn > 60) return finish(false, "no work package of its district after sixty turns");
    return { tool: "work_packages", args: { wait_seconds: 30 } };
  }
  return finish(true, `${me}: district planned, ${other}'s message read, its packages listed.`);
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const port = (server.address() as net.AddressInfo).port;
      server.close(() => resolve(port));
    });
  });
}

async function main(): Promise<number> {
  const python = pipelinePython();
  if (!fs.existsSync(python)) {
    console.error(`no Python for the planner at ${python}: set PIPELINE_PYTHON, or npm run pipeline:setup`);
    return 2;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-town-series-"));
  const out = path.join(dir, "runs");
  fs.writeFileSync(path.join(dir, "replies.json"), JSON.stringify(REPLIES));
  const model = await scriptedModel(decide);
  const port = await freePort();
  const plannerUrl = `http://127.0.0.1:${port}`;
  const plannerLog = fs.createWriteStream(path.join(dir, "planner.log"));
  const planner: ChildProcess = spawn(python, [path.join(REPO, "pipeline", "tools", "agents_planner.py"), "--port", String(port), "--world", "http://127.0.0.1:9", "--llm", path.join(dir, "replies.json"), "--data", path.join(dir, "planner")], {
    cwd: path.join(REPO, "pipeline"),
    env: { ...process.env, PYTHONPATH: path.join(REPO, "pipeline", "src"), PYTHONUNBUFFERED: "1", PIPELINE_PLANNER_TERRAFORM_CLEANUP_HALO: "2", PIPELINE_PLANNER_TERRAFORM_TREE_CAPTURE_HALO: "2", PIPELINE_PLANNER_TERRAFORM_CANOPY_CLEARANCE: "12", PIPELINE_PLANNER_PACKAGE_POLL_SECONDS: "1", PIPELINE_PLANNER_MAX_PARALLEL_BUILDS: "2" }
  });
  planner.stdout?.pipe(plannerLog);
  planner.stderr?.pipe(plannerLog);
  const api = async <T>(route: string): Promise<T> => (await (await fetch(`${plannerUrl}/api${route}`)).json()) as T;
  let child: ChildProcess | null = null;
  try {
    for (let i = 0; ; i++) {
      try {
        await api("/health");
        break;
      } catch {
        if (i > 120) throw new Error(`the planner did not start: see ${path.join(dir, "planner.log")}`);
        await new Promise((r) => setTimeout(r, 500));
      }
    }
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      // sw2: a series is its developer's own command: the agent as a process on this PC.
      AGENT_RUNTIME: "node",
      BRAIN_PROVIDER: "compatible",
      BRAIN_BASE_URL: model.url,
      BRAIN_MODEL: "scripted",
      BRAIN_PLANNER_MODEL: "",
      BRAIN_ROUTER: "rules",
      BRAIN_BUILD: "auto",
      BRAIN_CHAT: "off",
      BRAIN_MEMORY_DIR: path.join(dir, "memory"),
      BRAIN_AGENT_NAMES: "",
      BRAIN_TOWN_MANAGERS: "2",
      BRAIN_TOWN_MANAGER_NAMES: SECOND,
      PIPELINE_PLANNER_URL: plannerUrl,
      CONTROL_PORT: "off",
      MC_USERNAME: FIRST
    };
    delete env.AGENT_WORLD_API_PORT;
    console.log(`town: ${FIRST} and ${SECOND}, a process each, server ${env.MC_SERVER ?? "1"}; the planner at ${plannerUrl}; files in ${dir}`);
    child = spawn(process.execPath, ["--import", "tsx", "src/brain/cli.ts", "--bot", FIRST, "--goal", TOWN_GOAL, "--multiagent", "--until-empty", "--no-shelter", "--out", out], { cwd: REPO, env, stdio: ["ignore", "pipe", "pipe"] });
    const lines: string[] = [];
    const take = (chunk: Buffer): void => {
      for (const line of chunk.toString("utf8").split("\n")) {
        if (!line.trim()) continue;
        lines.push(line);
        if (/town:|site manager|plan_town|plan_district|message_manager|writes|Tasks ended|runs beside|error|Error/i.test(line)) console.log(`  ${line.slice(0, 260)}`);
      }
    };
    child.stdout?.on("data", take);
    child.stderr?.on("data", take);
    const code = await new Promise<number | null>((resolve) => {
      const limit = setTimeout(() => {
        console.error("not ended after 15 minutes: stopping");
        child?.kill("SIGINT");
      }, 15 * 60_000);
      child!.once("exit", (c) => {
        clearTimeout(limit);
        resolve(c);
      });
    });
    fs.writeFileSync(path.join(dir, "console.log"), lines.join("\n"));

    const towns = (await api<{ towns: TownView[] }>("/towns")).towns;
    const town = towns[0];
    const problems: string[] = [];
    const check = (ok: boolean, what: string): void => {
      console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
    };
    check(code === 0, `the first manager's process ended by itself (code ${code})`);
    check(lines.some((l) => new RegExp(`site manager ${SECOND}: its process ended \\(its work is done\\)`).test(l)), "the second manager's process ended by itself, before the first");
    check(lines.some((l) => /runs beside npm run agent \(TownBob\)/.test(l)), "the second manager sat beside the first on the server's lock");
    check(!!town && town.status === "planned" && town.districts.length === 2, `the town is planned in two districts (${town?.status}, ${town?.districts.length})`);
    // ct4: with a model the ground's answer did not reach the planner and nothing said so.
    check(!!town && !town.notes.some((n) => /ground round the town's place could not be read/.test(n)), `the town call was told the ground round its place, read through ${FIRST}'s eyes (notes: ${town?.notes.join("; ") || "none"})`);
    const [market, craft] = town?.districts ?? [];
    check(market?.manager === FIRST && craft?.manager === SECOND, `each district has its own manager (${market?.manager}, ${craft?.manager})`);
    check(market?.state === "fixed" && craft?.state === "fixed", `both districts are planned (${market?.state}: ${market?.detail}; ${craft?.state}: ${craft?.detail})`);
    const gate = market?.gates.find((g) => g.to === "craft");
    const back = craft?.gates.find((g) => g.to === "market");
    check(!!gate && !!back && Math.abs(gate.cell[0]! - back.cell[0]!) + Math.abs(gate.cell[1]! - back.cell[1]!) === 1, `the gate between them has two ends that touch (${JSON.stringify(gate?.cell)}, ${JSON.stringify(back?.cell)})`);
    for (const d of [market, craft]) {
      if (!d?.planId) continue;
      const plan = await api<{ plan: { plots: Array<{ key: string; kind: string; status: string; statusDetail: string }> } }>(`/plans/${d.planId}`);
      const packages = (await api<{ packages: Array<{ id: string; kind: string }> }>(`/packages?status=open,claimed,built&planId=${d.planId}`)).packages;
      console.log(`     ${d.title}: ${plan.plan.plots.map((p) => `${p.key} ${p.status}`).join(", ")}; notes: ${d.notes.join("; ") || "none"}`);
      check(packages.length > 0, `${d.title}: a work package came out, its ground read through ${d.manager}'s eyes (${packages.length})`);
    }
    // A manager's script ends well only after the other's message came with a turn's news.
    check(lines.some((l) => new RegExp(`finished - ${FIRST}: district planned, ${SECOND}'s message read`).test(l)), `${FIRST} read ${SECOND}'s message`);
    check(lines.some((l) => new RegExp(`finished - ${SECOND}: district planned, ${FIRST}'s message read`).test(l)), `${SECOND} read ${FIRST}'s message`);
    console.log(`the scripted model answered ${model.requests} requests; the console is in ${path.join(dir, "console.log")}`);
    return problems.length === 0 ? 0 : 1;
  } finally {
    child?.kill("SIGKILL");
    planner.kill("SIGTERM");
    await model.close();
  }
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error instanceof Error ? (error.stack ?? error.message) : error);
    process.exit(1);
  }
);

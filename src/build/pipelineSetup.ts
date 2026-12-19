// The build pipeline (pipeline/) set up once in this checkout, the same on Windows, macOS and Linux:
//   npm run pipeline:setup [-- --skip-ui] [--provider openai|anthropic]
// 1. a Python of 3.12 or newer (PIPELINE_BASE_PYTHON, else python3.13 / python3.12 / python3, on
//    Windows py -3.13 / py -3.12 / python); the pipeline needs no GPU, CUDA or model weights: its
//    drafter and composer are models behind an API;
// 2. pipeline/.venv with the project's own requirements (pip install -e ".[dev]", pyproject.toml);
// 3. pipeline/.env from pipeline/.env.example when there is none, with the OpenAI drafter and
//    composer the owner uses (gpt-6.1-sol, gpt-5.6-sol) and no key: the services get the agent's
//    OPENAI_API_KEY from the main .env while pipeline/.env names none (src/build/pipelinePaths.ts);
// 4. the dashboard's page: npm ci and npm run build in pipeline/ui.
// Nothing is started; no Minecraft server is touched. A step already done is skipped.
import { spawnSync, type SpawnSyncOptions } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { ROOT, venvPython } from "./pipelinePaths";

const DIR = path.join(ROOT, "pipeline");
const say = (line: string): void => console.log(`[pipeline:setup] ${line}`);

function run(command: string, args: string[], options: SpawnSyncOptions = {}): number {
  const out = spawnSync(command, args, { stdio: "inherit", shell: process.platform === "win32" && /\.cmd$/i.test(command), ...options });
  return out.status ?? 1;
}

/** The first Python of 3.12 or newer: [command, ...its own args]. */
export function basePython(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string[] | null {
  const given = (env.PIPELINE_BASE_PYTHON ?? "").trim();
  const candidates = given ? [[given]] : platform === "win32" ? [["py", "-3.13"], ["py", "-3.12"], ["python"]] : [["python3.13"], ["python3.12"], ["python3"]];
  for (const [command, ...args] of candidates) {
    const v = spawnSync(command, [...args, "-c", "import sys; print('%d.%d' % sys.version_info[:2])"], { encoding: "utf8" });
    if (v.status !== 0) continue;
    const [major, minor] = v.stdout.trim().split(".").map(Number);
    if (major === 3 && minor >= 12) return [command, ...args];
  }
  return null;
}

/** pipeline/.env.example with the owner's OpenAI models (or as it is for anthropic), no key in it. */
export function envFromExample(example: string, provider: "openai" | "anthropic"): string {
  if (provider === "anthropic") return example;
  const set = (text: string, key: string, value: string): string => text.replace(new RegExp(`^${key}=.*$`, "m"), `${key}=${value}`);
  let out = example;
  out = set(out, "PIPELINE_DRAFT_PROVIDER", "openai");
  out = set(out, "PIPELINE_DRAFT_MODEL", "gpt-6.1-sol");
  out = set(out, "PIPELINE_PLANNER_LLM_PROVIDER", "openai");
  out = set(out, "PIPELINE_PLANNER_LLM_MODEL", "gpt-5.6-sol");
  return out;
}

function main(): number {
  const { values } = parseArgs({ options: { "skip-ui": { type: "boolean", default: false }, provider: { type: "string", default: "openai" } } });
  if (values.provider !== "openai" && values.provider !== "anthropic") throw new Error(`--provider is openai or anthropic, not ${values.provider}`);
  if (!fs.existsSync(path.join(DIR, "pyproject.toml"))) throw new Error(`no pipeline/ in ${ROOT}`);
  const python = venvPython(DIR);
  if (fs.existsSync(python)) say(`pipeline/.venv is there (${python})`);
  else {
    const base = basePython();
    if (!base) throw new Error("no Python 3.12 or newer found (python3.13, python3.12, python3; on Windows py -3.12): install one, or set PIPELINE_BASE_PYTHON");
    say(`pipeline/.venv from ${base.join(" ")}`);
    if (run(base[0], [...base.slice(1), "-m", "venv", ".venv"], { cwd: DIR }) !== 0) throw new Error("python -m venv .venv failed");
  }
  say("the project's requirements: pip install -e \".[dev]\" (pipeline/pyproject.toml)");
  if (run(python, ["-m", "pip", "install", "--upgrade", "pip"], { cwd: DIR }) !== 0) throw new Error("pip could not be upgraded");
  if (run(python, ["-m", "pip", "install", "-e", ".[dev]"], { cwd: DIR }) !== 0) throw new Error("pip install -e .[dev] failed");
  const envFile = path.join(DIR, ".env");
  if (fs.existsSync(envFile)) say("pipeline/.env is there: left as it is");
  else {
    fs.writeFileSync(envFile, envFromExample(fs.readFileSync(path.join(DIR, ".env.example"), "utf8"), values.provider));
    say(`pipeline/.env written from .env.example (${values.provider}${values.provider === "openai" ? ": drafter gpt-6.1-sol, composer gpt-5.6-sol" : ""}); no key in it: the services take the agent's from the main .env`);
  }
  if (!values["skip-ui"]) {
    const npm = process.platform === "win32" ? "npm.cmd" : "npm";
    const ui = path.join(DIR, "ui");
    say("the dashboard's page: npm ci and npm run build in pipeline/ui");
    if (run(npm, ["ci"], { cwd: ui }) !== 0) throw new Error("npm ci in pipeline/ui failed");
    if (run(npm, ["run", "build"], { cwd: ui }) !== 0) throw new Error("npm run build in pipeline/ui failed");
  }
  say(`done: ${python}`);
  return 0;
}

if (require.main === module) {
  try {
    process.exit(main());
  } catch (error) {
    console.error(`[pipeline:setup] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

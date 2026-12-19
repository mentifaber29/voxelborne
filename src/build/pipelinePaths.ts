import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { PLAIN_SETTINGS } from "../core/plainSettings";

/**
 * Where the build pipeline (pipeline/, Python) is and how its services are started, the same on
 * Windows, macOS and Linux (the merge of the Windows rounds: before, each script had the Windows
 * venv layout beside the other and took the main checkout as three folders up, which holds for
 * .claude/worktrees/<name> but not for .worktrees/<name>).
 */

/** This checkout's root. */
export const ROOT = path.resolve(__dirname, "..", "..");

/** The main checkout a worktree belongs to (the folder of git's common directory), or `root` itself. */
export function mainCheckout(root: string = ROOT): string {
  const out = spawnSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: root, encoding: "utf8" });
  const common = out.status === 0 ? out.stdout.trim() : "";
  return common && path.basename(common) === ".git" ? path.dirname(common) : root;
}

/** A venv's Python: .venv\Scripts\python.exe on Windows, .venv/bin/python elsewhere. */
export function venvPython(dir: string, platform: NodeJS.Platform = process.platform): string {
  return platform === "win32" ? path.join(dir, ".venv", "Scripts", "python.exe") : path.join(dir, ".venv", "bin", "python");
}

/**
 * The pipeline's folder with its venv and .env: PIPELINE_DIR, else this checkout's pipeline/
 * when it has a venv, else the main checkout's (a worktree uses the main checkout's venv).
 */
export function inferenceDir(env: NodeJS.ProcessEnv = process.env, root: string = ROOT): string {
  const given = (env.PIPELINE_DIR ?? "").trim();
  if (given) return given;
  const own = path.join(root, "pipeline");
  if (fs.existsSync(venvPython(own))) return own;
  return path.join(mainCheckout(root), "pipeline");
}

/** The pipeline's Python: PIPELINE_PYTHON, else the venv of `inferenceDir`. */
export function pipelinePython(env: NodeJS.ProcessEnv = process.env, root: string = ROOT): string {
  return (env.PIPELINE_PYTHON ?? "").trim() || venvPython(inferenceDir(env, root));
}

/** The agent's .env: MAIN_ENV, else this checkout's .env, else the main checkout's. */
export function mainEnvFile(env: NodeJS.ProcessEnv = process.env, root: string = ROOT): string {
  const given = (env.MAIN_ENV ?? "").trim();
  if (given) return given;
  const own = path.join(root, ".env");
  return fs.existsSync(own) ? own : path.join(mainCheckout(root), ".env");
}

const SECRET = /KEY|TOKEN|SECRET|PASSWORD/i;
/** Keys the pipeline's services read for their models. */
const MODEL_KEYS = ["PIPELINE_DRAFT_API_KEY", "PIPELINE_PLANNER_LLM_API_KEY", "OPENAI_API_KEY", "ANTHROPIC_API_KEY"];

function readEnvFile(file: string): Record<string, string> {
  try {
    return dotenv.parse(fs.readFileSync(file));
  } catch {
    return {};
  }
}

/**
 * The environment for the pipeline's services: this process's without its secrets, plus `extra`. A secret is
 * known by its name; the settings whose names only read like one (`..._JOBS_PER_KEY`, `..._MAX_TOKENS`) are
 * passed on (ct11, `PLAIN_SETTINGS`). The model keys: where pipeline/.env names a model key of its own
 * (`MODEL_KEYS`), none is passed here and the services read their keys from that file (the planner reads
 * OPENAI_API_KEY and ANTHROPIC_API_KEY from its environment only, never from that file); where it names none,
 * the agent's OPENAI_API_KEY and ANTHROPIC_API_KEY from the agent's .env file are passed to the services.
 * Nothing is printed or logged.
 */
export function pipelineEnv(extra: Record<string, string>, options: { env?: NodeJS.ProcessEnv; dir?: string; mainEnv?: string } = {}): NodeJS.ProcessEnv {
  const env = options.env ?? process.env;
  const out: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(env)) if (!SECRET.test(k) || PLAIN_SETTINGS.has(k)) out[k] = v;
  const ownFile = path.join(options.dir ?? inferenceDir(env), ".env");
  const own = readEnvFile(ownFile);
  if (!MODEL_KEYS.some((k) => (own[k] ?? "").trim())) {
    const agent = readEnvFile(options.mainEnv ?? mainEnvFile(env));
    for (const k of ["OPENAI_API_KEY", "ANTHROPIC_API_KEY"]) if ((agent[k] ?? "").trim()) out[k] = agent[k].trim();
  }
  return { ...out, ...extra };
}

/** What a missing pipeline needs, in one line for an error. */
export function missingPipeline(python: string): string {
  return `no Python for the build pipeline at ${python}: run npm run pipeline:setup once (or set PIPELINE_DIR or PIPELINE_PYTHON)`;
}

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { ROOT, inferenceDir, mainCheckout, mainEnvFile, pipelineEnv, pipelinePython, venvPython } from "./pipelinePaths";
import { envFromExample } from "./pipelineSetup";
import { forwardedNames, heldBackSecrets } from "../container/box";
import { PIPELINE_SECRETS, PLAIN_SETTINGS } from "../core/plainSettings";

const tempDir = (prefix: string): string => fs.mkdtempSync(path.join(os.tmpdir(), prefix));

test("the venv's Python on each system, and the paths a variable names first", () => {
  assert.equal(venvPython("/x/pipeline", "darwin"), path.join("/x/pipeline", ".venv", "bin", "python"));
  assert.equal(venvPython("/x/pipeline", "linux"), path.join("/x/pipeline", ".venv", "bin", "python"));
  assert.equal(venvPython("C:/x/pipeline", "win32"), path.join("C:/x/pipeline", ".venv", "Scripts", "python.exe"));
  assert.equal(inferenceDir({ PIPELINE_DIR: "/elsewhere/pipeline" }), "/elsewhere/pipeline");
  assert.equal(pipelinePython({ PIPELINE_PYTHON: "/usr/bin/python3.12" }), "/usr/bin/python3.12");
  assert.equal(mainEnvFile({ MAIN_ENV: "/a/.env" }), "/a/.env");
});

test("the main checkout from git, for a worktree at any depth; a folder that is no checkout is its own", () => {
  const main = mainCheckout(ROOT);
  // A frozen copy of the tree (git archive, as the coordinator's reviews run the tests) is no checkout: its own.
  const inCheckout = spawnSync("git", ["rev-parse", "--is-inside-work-tree"], { cwd: ROOT, encoding: "utf8" }).stdout?.trim() === "true";
  // The main checkout holds the repository itself (a .git folder; a worktree's .git is a file), wherever the worktree lies.
  if (inCheckout) assert.ok(fs.statSync(path.join(main, ".git")).isDirectory(), `${main} holds the repository`);
  else assert.equal(main, ROOT, "a tree that is no checkout is its own");
  const lone = tempDir("mc-no-checkout-");
  assert.equal(mainCheckout(lone), lone);
  // A venv in this checkout's pipeline/ wins; else the main checkout's.
  const dir = inferenceDir({});
  assert.ok(dir === path.join(ROOT, "pipeline") || dir === path.join(main, "pipeline"), dir);
});

test("the services' environment: no secret of this process; the agent's model key only while pipeline/.env names none", () => {
  const dir = tempDir("mc-pipeline-");
  const agentEnv = path.join(tempDir("mc-agent-"), ".env");
  fs.writeFileSync(agentEnv, "OPENAI_API_KEY=sk-test-agent\nRCON_PASSWORD=pw\nBRAIN_MODEL=m\n");
  const env = { OPENAI_API_KEY: "sk-from-process", RCON_PASSWORD: "pw", MC_SERVER: "1", PIPELINE_PLANNER_INFERENCE_TOKEN: "t" };
  fs.writeFileSync(path.join(dir, ".env"), "PIPELINE_DRAFT_PROVIDER=openai\nPIPELINE_DRAFT_API_KEY=\n");
  const shared = pipelineEnv({ PYTHONUNBUFFERED: "1" }, { env, dir, mainEnv: agentEnv });
  assert.equal(shared.OPENAI_API_KEY, "sk-test-agent", "the agent's .env key, not this process's");
  assert.equal(shared.RCON_PASSWORD, undefined);
  assert.equal(shared.PIPELINE_PLANNER_INFERENCE_TOKEN, undefined);
  assert.equal(shared.BRAIN_MODEL, undefined, "nothing else of the agent's .env");
  assert.equal(shared.MC_SERVER, "1");
  assert.equal(shared.PYTHONUNBUFFERED, "1");
  fs.writeFileSync(path.join(dir, ".env"), "PIPELINE_DRAFT_PROVIDER=openai\nPIPELINE_DRAFT_API_KEY=sk-its-own\n");
  assert.equal(pipelineEnv({}, { env, dir, mainEnv: agentEnv }).OPENAI_API_KEY, undefined, "pipeline/.env has its own: as on Windows");
  fs.rmSync(path.join(dir, ".env"));
  assert.equal(pipelineEnv({}, { env, dir, mainEnv: path.join(dir, "none.env") }).OPENAI_API_KEY, undefined, "no .env anywhere: no key");
});

test("ct11: a setting whose name only reads like a secret's reaches the services, in npm run up and in the box", () => {
  const dir = tempDir("mc-pipeline-");
  fs.writeFileSync(path.join(dir, ".env"), "PIPELINE_DRAFT_API_KEY=sk-its-own\n");
  // The run's shell: 16 drafts at once asked for, and the service's own token for comparison.
  const env = { PIPELINE_MAX_CONCURRENT_JOBS_PER_KEY: "16", PIPELINE_DRAFT_MAX_TOKENS: "20000", PIPELINE_DRAFT_CACHE_KEY_NAMESPACE: "town", PIPELINE_API_KEYS: "k1,k2", PIPELINE_V1_TOKEN: "t", OPENAI_API_KEY: "sk-shell" };
  const shared = pipelineEnv({}, { env, dir, mainEnv: path.join(dir, "none.env") });
  assert.equal(shared.PIPELINE_MAX_CONCURRENT_JOBS_PER_KEY, "16");
  assert.equal(shared.PIPELINE_DRAFT_MAX_TOKENS, "20000");
  assert.equal(shared.PIPELINE_DRAFT_CACHE_KEY_NAMESPACE, "town");
  assert.equal(shared.PIPELINE_API_KEYS, undefined);
  assert.equal(shared.PIPELINE_V1_TOKEN, undefined);
  assert.equal(shared.OPENAI_API_KEY, undefined);
  // The box: passed on as the other settings of a run are, and not listed as a key held back.
  assert.deepEqual(forwardedNames({ ...env, MC_SERVER: "7" }, {}), ["MC_SERVER", "PIPELINE_DRAFT_CACHE_KEY_NAMESPACE", "PIPELINE_DRAFT_MAX_TOKENS", "PIPELINE_MAX_CONCURRENT_JOBS_PER_KEY"]);
  assert.deepEqual(heldBackSecrets(env, {}), ["OPENAI_API_KEY", "PIPELINE_API_KEYS", "PIPELINE_V1_TOKEN"]);
});

test("ct11: every setting of pipeline/ that reads like a secret is named as one or as none", () => {
  const sources = [path.join(ROOT, "pipeline", ".env.example"), path.join(ROOT, ".env.example")].map((file) => fs.readFileSync(file, "utf8")).join("\n");
  const names = new Set([...sources.matchAll(/\bPIPELINE_[A-Z0-9_]+/g)].map((m) => m[0]).filter((name) => /KEY|TOKEN|SECRET|PASSWORD/.test(name)));
  assert.ok(names.has("PIPELINE_MAX_CONCURRENT_JOBS_PER_KEY") && names.has("PIPELINE_DRAFT_API_KEY"));
  for (const name of names) assert.ok(PLAIN_SETTINGS.has(name) !== PIPELINE_SECRETS.has(name), `${name}: add it to PLAIN_SETTINGS or to PIPELINE_SECRETS (src/core/plainSettings.ts)`);
  for (const name of PIPELINE_SECRETS) assert.ok(!PLAIN_SETTINGS.has(name));
});

test("pipeline/.env from the example: the owner's OpenAI models, no key; anthropic leaves the example as it is", () => {
  const example = fs.readFileSync(path.join(ROOT, "pipeline", ".env.example"), "utf8");
  const env = envFromExample(example, "openai");
  assert.match(env, /^PIPELINE_DRAFT_PROVIDER=openai$/m);
  assert.match(env, /^PIPELINE_DRAFT_MODEL=gpt-6\.1-sol$/m);
  assert.match(env, /^PIPELINE_PLANNER_LLM_PROVIDER=openai$/m);
  assert.match(env, /^PIPELINE_DRAFT_API_KEY=$/m);
  assert.match(env, /^PIPELINE_PLANNER_LLM_API_KEY=$/m);
  assert.equal(envFromExample(example, "anthropic"), example);
});

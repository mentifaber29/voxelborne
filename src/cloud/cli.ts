// cloud1: `npm run cloud`, the PC's side of runs in the cloud (plan.ts has what is decided, this file acts
// through Google's CLI; cloud/vm/ has what runs on a VM).
//
//   npm run cloud -- setup                 what is there and what is missing (project, bucket, image, key file)
//   npm run cloud -- image                 make the image of the run VMs (once, and after its parts change)
//   npm run cloud -- run --bots A,B,C      start a batch: one VM per bot, each a whole run with its personality
//   npm run cloud -- status [batch]        where a batch's runs are
//   npm run cloud -- start <batch> [numbers]  start the runs held back with run --hold
//   npm run cloud -- again <batch>         start the runs again whose VMs were taken away
//   npm run cloud -- more <batch> [count]  add runs to a batch, each in a new world
//   npm run cloud -- fetch <batch>         copy a batch's data from the bucket to runs/cloud/<batch>
//   npm run cloud -- sweep [batch]         delete the VMs whose runs are over
//   npm run cloud -- delete <batch>        delete every VM of a batch (its runs end and copy what they have)
//   npm run cloud -- ssh <vm> [--dashboard]  a shell; --dashboard forwards port 8770 (nothing answers there yet)
//
// The model's key never leaves the PC but to the VMs themselves: it is copied from the owner's key file
// (~/.config/voxelborne/run.env) to each VM over SSH when its run is started, and is in no image, bucket
// or metadata. This file reads the key file's names only and prints none of its values.
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs, promisify } from "node:util";
import dotenv from "dotenv";
import { red } from "../core/red";
import { AGENTS } from "../eval/agents";
import { findScenario } from "../eval/scenarios";
import { randomSeed } from "../server/testServers";
import {
  BATCH_LABEL,
  IMAGE_FAMILY,
  LOGIN,
  SELF_DELETE_ROLE,
  batchName,
  batchRefusal,
  batchRows,
  batchUrl,
  botRefusal,
  builderArgs,
  cloudSettings,
  codeUrl,
  dealSeeds,
  createArgs,
  extraRefusal,
  hoursOf,
  jobOf,
  keyFileProblems,
  limitSeconds,
  maxRunSeconds,
  moreRuns,
  nextTry,
  parseStatuses,
  quotaShortfalls,
  readKeyFile,
  rowLine,
  runNumber,
  runNumbers,
  runSeconds,
  runsToStartAgain,
  seedRefusal,
  seedsOf,
  tunnelArgs,
  vmName,
  vmsToSweep,
  type BatchRecord,
  type CloudSettings,
  type Job,
  type Quota,
  type RunPlan,
  type RunRow,
  type VmStatus
} from "./plan";

const run = promisify(execFile);
const REPO = path.resolve(__dirname, "..", "..");
const BUILDER = "vb-image-builder";

const USAGE = `Usage: npm run cloud -- <command>

  setup [--self-delete]     what is there and what is missing: the project, the bucket, the VMs' service
                            account, the image, the key file. --self-delete makes the role with which a
                            VM may delete itself when its run is over (else it waits for a sweep or its
                            time limit)
  image                     make the image of the run VMs: a VM is set up (Docker, Node, the server's
                            image, the packages), saved as an image and deleted. About ten minutes
  run                       start a batch of runs, one VM per run
      --bots A,B,C          the bots' names, one run each (their profiles: profiles/<Name>.md, or --profiles)
      -n, --runs N          instead of --bots: N runs, named after the shipped profiles in turn
      --profiles <dir>      a directory of profiles (<Name>.md) for the bots it names
      --seeds-of <batch>    the worlds of that batch again, run by run: its seeds in its order (24 x Clara, then 24 x Benny
                            in the same 24 worlds). Without it and --seed: a new seed for each run, kept in the batch
      --seed <n>            one seed for every run of the batch: all in the same world
      --any-spawn           every world is played as it comes. Without it (and without --seed and --seeds-of) a run whose
                            spawn lies mostly in ice, snowy mountains, desert, jungle or badlands gets a new world first (biome2)
      --code-of <batch>     the code that batch ran, not the commit here (two batches to compare run the same code)
      --hold <numbers>      these runs ("6,14") are written into the batch and not started: npm run cloud -- start <batch>
      --no-personality      runs as an eval's: no profile, the bot named EvalBot
      -s, --scenario <id>   default z1-dragon-from-nothing (a whole run)
      -a, --agent <name>    default brain
      --label <name>        the batch's name (default: r<month><day>-<hour><minute>)
      --hours <h>           a run's time limit (default 5, or CLOUD_HOURS; never more than the scenario's
                            own budget): the run ends in order then, and its data is copied
      --record <on|off>     the run's recording, one file a run (default on); off for none
      --env NAME=VALUE      a further setting of the runs (no secret: those are the key file's)
      --world               the world as each run left it goes to the bucket too, packed (else only its seed does)
      --check               runs that try the harness: no record in the run statistics
      --standard            ordinary VMs instead of Spot VMs (dearer, never taken away)
      --dry-run             say what would be started and start nothing
  status [batch]            a batch's runs: state, VM, outcome. Without a batch: the batches and VMs there are
  start <batch> [numbers]   start the runs that were held back with run --hold (all, or "6,14")
  again <batch> [--standard]  start the runs again whose VMs were taken away or went down before their end
  more <batch> [count]      add count runs (default 1) to the batch and start them, numbered on: each with the
                            settings of one of the batch's first runs in turn, in a new world (keep1;
                            tools/cloud/watch_batch.py --keep keeps a batch's runs going with it). --dry-run
  fetch <batch> [--to dir]  copy the batch's data from the bucket (default runs/cloud/<batch>)
  sweep [batch]             delete the VMs whose runs are over
  delete <batch>            delete every VM of the batch
  ssh <vm> [--dashboard]    a shell on a VM; --dashboard: the VM's port 8770 forwarded to this PC's instead,
                            where nothing answers yet (an eval's dashboard takes a free port there)

  Settings (the shell or .env): CLOUD_PROJECT, CLOUD_ZONE, CLOUD_BUCKET, CLOUD_SERVICE_ACCOUNT, CLOUD_TAG,
  CLOUD_MACHINE, CLOUD_DISK_GB, CLOUD_HOURS, CLOUD_KEY_FILE (default ~/.config/voxelborne/run.env; cloud/run.env.example).`;

class Refused extends Error {}

async function gcloud(args: readonly string[], o: { timeoutMs?: number } = {}): Promise<string> {
  try {
    const { stdout } = await run("gcloud", [...args], { timeout: o.timeoutMs ?? 300000, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, CLOUDSDK_CORE_DISABLE_PROMPTS: "1" } });
    return stdout;
  } catch (error) {
    const e = error as NodeJS.ErrnoException & { stderr?: string };
    if (e.code === "ENOENT") throw new Refused("Google's CLI is not installed (gcloud): https://cloud.google.com/sdk/docs/install");
    const said = (e.stderr ?? e.message ?? "").split("\n").filter((l) => l.trim()).slice(0, 6).join("\n");
    throw new Error(`gcloud ${args.slice(0, 3).join(" ")} failed:\n${said}`);
  }
}

/** A gcloud call that answers a question: its output, or null when it failed (the thing is not there). */
async function gcloudOrNull(args: readonly string[]): Promise<string | null> {
  try {
    return await gcloud(args);
  } catch (error) {
    if (error instanceof Refused) throw error;
    return null;
  }
}

function inherit(command: string, args: readonly string[]): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(command, [...args], { stdio: "inherit" });
    child.on("exit", (code) => resolve(code ?? 1));
    child.on("error", () => resolve(1));
  });
}

async function git(args: readonly string[]): Promise<string> {
  const { stdout } = await run("git", [...args], { cwd: REPO, maxBuffer: 16 * 1024 * 1024 });
  return stdout.trim();
}

async function settingsHere(): Promise<CloudSettings> {
  // .env's CLOUD_* count too; the shell's win.
  dotenv.config({ path: path.join(REPO, ".env") });
  const project = ((await gcloudOrNull(["config", "get-value", "project"])) ?? "").trim();
  const zone = ((await gcloudOrNull(["config", "get-value", "compute/zone"])) ?? "").trim();
  return cloudSettings(process.env, { project: project === "(unset)" ? "" : project, zone: zone === "(unset)" ? "" : zone });
}

/** seed1: what `vms` more VMs need that the region's and the project's quotas do not have. Quotas that cannot be read are not held against a batch. */
async function quotasShort(settings: CloudSettings, vms: number): Promise<string[]> {
  const quotas = async (args: string[]): Promise<Quota[]> => {
    try {
      const parsed = JSON.parse((await gcloudOrNull([...args, `--project=${settings.project}`, "--format=json(quotas)"])) ?? "{}") as { quotas?: Quota[] };
      return (parsed.quotas ?? []).filter((q) => typeof q.metric === "string" && typeof q.limit === "number" && typeof q.usage === "number");
    } catch {
      return [];
    }
  };
  const region = settings.zone.replace(/-[a-z]$/, "");
  const [inRegion, inProject] = await Promise.all([quotas(["compute", "regions", "describe", region]), quotas(["compute", "project-info", "describe"])]);
  return quotaShortfalls(inRegion, inProject, settings, vms);
}

async function inLanes<T, R>(items: readonly T[], lanes: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(lanes, items.length) }, async () => {
      for (let i = next++; i < items.length; i = next++) results[i] = await work(items[i]);
    })
  );
  return results;
}

function scratch(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "voxelborne-cloud-"));
}

// --- the code and the key ---

/** The committed code as an archive in the bucket (uploaded once per commit), and the commit. */
async function codeInBucket(settings: CloudSettings, dir: string): Promise<{ commit: string; archive: string }> {
  const commit = await git(["rev-parse", "--short=12", "HEAD"]);
  const dirty = (await git(["status", "--porcelain", "--untracked-files=no"])).split("\n").filter((l) => l.trim()).length;
  if (dirty > 0) console.log(`Note: ${dirty} changed file(s) are not committed and are not part of what runs: the VMs get commit ${commit}.`);
  const archive = path.join(dir, "code.tar.gz");
  await run("git", ["archive", "--format=tar.gz", "-o", archive, "HEAD"], { cwd: REPO });
  const url = codeUrl(settings, commit);
  if ((await gcloudOrNull(["storage", "ls", url])) === null) {
    console.log(`The code of commit ${commit} goes to the bucket (${(fs.statSync(archive).size / 1e6).toFixed(1)} MB).`);
    await gcloud(["storage", "cp", "--quiet", archive, url]);
  }
  return { commit, archive };
}

/** A file of the committed code, written out: what a VM gets is the commit's, not the working tree's. */
async function committedFile(file: string, dir: string): Promise<string> {
  const { stdout } = await run("git", ["show", `HEAD:${file}`], { cwd: REPO, maxBuffer: 4 * 1024 * 1024 });
  const at = path.join(dir, path.basename(file));
  fs.writeFileSync(at, stdout);
  return at;
}

function keyFileChecked(settings: CloudSettings, model: boolean): void {
  let text: string;
  try {
    text = fs.readFileSync(settings.keyFile, "utf8");
  } catch {
    throw new Refused(
      `The key file is missing: ${settings.keyFile}\n` +
        "It holds what a run needs and what is never in the repository, an image or the bucket: the model's key and MC_EULA=TRUE.\n" +
        `Make it from cloud/run.env.example:  mkdir -p ${path.dirname(settings.keyFile)} && cp cloud/run.env.example ${settings.keyFile} && chmod 600 ${settings.keyFile}\n` +
        "then write your key into it. Use a key of its own for these runs, with a spending limit."
    );
  }
  const problems = keyFileProblems(readKeyFile(text), { model });
  if (problems.length > 0) throw new Refused(`The key file ${settings.keyFile} will not do:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  if (process.platform !== "win32" && (fs.statSync(settings.keyFile).mode & 0o077) !== 0) {
    console.log(`Note: ${settings.keyFile} can be read by other users of this PC (chmod 600 ${settings.keyFile}).`);
  }
}

// --- a VM ---

async function waitForSsh(settings: CloudSettings, vm: string): Promise<void> {
  let last = "";
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      await gcloud(["compute", "ssh", `${LOGIN}@${vm}`, ...tunnelArgs(settings), "--quiet", "--command=true"], { timeoutMs: 60000 });
      return;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
      await new Promise((resolve) => setTimeout(resolve, 6000));
    }
  }
  throw new Error(`${vm} did not answer over SSH: ${last.split("\n").slice(0, 3).join(" ")}`);
}

async function ssh(settings: CloudSettings, vm: string, command: string, timeoutMs = 300000): Promise<string> {
  return gcloud(["compute", "ssh", `${LOGIN}@${vm}`, ...tunnelArgs(settings), "--quiet", `--command=${command}`], { timeoutMs });
}

async function scp(settings: CloudSettings, vm: string, from: string, to: string): Promise<void> {
  await gcloud(["compute", "scp", from, `${LOGIN}@${vm}:${to}`, ...tunnelArgs(settings), "--quiet"], { timeoutMs: 300000 });
}

async function deleteVms(settings: CloudSettings, vms: readonly string[]): Promise<void> {
  if (vms.length === 0) return;
  await gcloud(["compute", "instances", "delete", ...vms, `--project=${settings.project}`, `--zone=${settings.zone}`, "--quiet"], { timeoutMs: 600000 });
}

async function selfDeleteRole(settings: CloudSettings): Promise<boolean> {
  return (await gcloudOrNull(["iam", "roles", "describe", SELF_DELETE_ROLE, `--project=${settings.project}`, "--format=value(name)"])) !== null;
}

/** One run started: its VM made, the key and the start script copied, the run begun. A VM whose start failed is deleted. */
async function startRun(settings: CloudSettings, job: Job, o: { spot: boolean; dir: string; startScript: string; selfDelete: boolean }): Promise<{ vm: string; started: boolean; why: string }> {
  const say = (line: string): void => console.log(`[${job.vm}] ${line}`);
  const jobFile = path.join(o.dir, `${job.vm}.job.json`);
  fs.writeFileSync(jobFile, `${JSON.stringify(job)}\n`);
  try {
    await gcloud(createArgs(settings, job, jobFile, { spot: o.spot }), { timeoutMs: 600000 });
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    say(red(`its VM could not be made: ${why}`));
    return { vm: job.vm, started: false, why };
  }
  say(`VM made (${settings.machineType}${o.spot ? ", Spot" : ""}, at most ${(maxRunSeconds(job.limitSeconds) / 3600).toFixed(1)} h)`);
  try {
    if (o.selfDelete) {
      await gcloud(["compute", "instances", "add-iam-policy-binding", job.vm, `--project=${settings.project}`, `--zone=${settings.zone}`, `--member=serviceAccount:${settings.serviceAccount}`, `--role=projects/${settings.project}/roles/${SELF_DELETE_ROLE}`, "--format=none"]);
    }
    await waitForSsh(settings, job.vm);
    await scp(settings, job.vm, settings.keyFile, "/tmp/voxelborne-run.env");
    await scp(settings, job.vm, o.startScript, "/tmp/voxelborne-start.sh");
    await ssh(settings, job.vm, "sudo bash /tmp/voxelborne-start.sh /tmp/voxelborne-run.env && rm -f /tmp/voxelborne-start.sh");
    say(`run started: ${job.scenario} / ${job.agent} as ${job.bot}; its data goes to ${job.dest}`);
    return { vm: job.vm, started: true, why: "" };
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    say(red(`the run could not be started, the VM is deleted again: ${why}`));
    await deleteVms(settings, [job.vm]).catch(() => undefined);
    return { vm: job.vm, started: false, why };
  }
}

// --- a batch in the bucket ---

async function readBatch(settings: CloudSettings, batch: string): Promise<BatchRecord> {
  const text = await gcloudOrNull(["storage", "cat", `${batchUrl(settings, batch)}/batch.json`]);
  if (text === null) throw new Refused(`No batch "${batch}" in gs://${settings.bucket}/runs/ (npm run cloud -- status lists them).`);
  return JSON.parse(text) as BatchRecord;
}

async function writeBatch(settings: CloudSettings, record: BatchRecord, dir: string): Promise<void> {
  const file = path.join(dir, "batch.json");
  fs.writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`);
  await gcloud(["storage", "cp", "--quiet", file, `${batchUrl(settings, record.batch)}/batch.json`]);
}

async function instancesOf(settings: CloudSettings, batch: string | null): Promise<Map<string, string>> {
  const filter = batch === null ? `labels.${BATCH_LABEL}:*` : `labels.${BATCH_LABEL}=${batch}`;
  const text = await gcloud(["compute", "instances", "list", `--project=${settings.project}`, `--filter=${filter}`, "--format=json(name,status)"]);
  return new Map((JSON.parse(text || "[]") as Array<{ name: string; status: string }>).map((i) => [i.name, i.status]));
}

/**
 * The statuses the batch's VMs wrote. A batch whose VMs said nothing yet has none ("matched no objects"). A read
 * that fails for another reason is tried again and then refused: read as "no status", every run that is over
 * would look like one that never started, and `again` would start them all anew (seen on 2026-12-08 in batch
 * clara1: one failed read named 19 finished runs as lost; the next read was whole, so none was started).
 */
async function statusesOf(settings: CloudSettings, batch: string): Promise<VmStatus[]> {
  let last = "";
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 5000));
    try {
      return parseStatuses(await gcloud(["storage", "cat", `${batchUrl(settings, batch)}/*/status.json`]));
    } catch (error) {
      if (error instanceof Refused) throw error;
      last = error instanceof Error ? error.message : String(error);
      if (/matched no objects/i.test(last)) return [];
    }
  }
  throw new Refused(`The statuses of batch ${batch} could not be read from the bucket, so nothing is said or started:\n${last}`);
}

async function rowsOf(settings: CloudSettings, batch: string): Promise<{ record: BatchRecord; rows: RunRow[] }> {
  const record = await readBatch(settings, batch);
  const statuses = await statusesOf(settings, batch);
  return { record, rows: batchRows(record, statuses, await instancesOf(settings, batch)) };
}

// --- the commands ---

async function setup(argv: string[]): Promise<number> {
  const { values } = parseArgs({ args: argv, options: { "self-delete": { type: "boolean", default: false } } });
  const settings = await settingsHere();
  const line = (ok: boolean, what: string, fix = ""): void => console.log(`  ${ok ? "ok     " : red("missing")} ${what}${!ok && fix ? `\n          ${fix}` : ""}`);
  console.log(`Project ${settings.project}, zone ${settings.zone}`);
  line((await gcloudOrNull(["storage", "buckets", "describe", `gs://${settings.bucket}`, "--format=value(name)"])) !== null, `the bucket gs://${settings.bucket}`, "guide/cloud.md, \"One-time setup\"");
  line((await gcloudOrNull(["iam", "service-accounts", "describe", settings.serviceAccount, `--project=${settings.project}`, "--format=value(email)"])) !== null, `the VMs' service account ${settings.serviceAccount}`, "guide/cloud.md, \"One-time setup\"");
  const image = ((await gcloudOrNull(["compute", "images", "describe-from-family", IMAGE_FAMILY, `--project=${settings.project}`, "--format=value(name)"])) ?? "").trim();
  line(image !== "", `the image of the run VMs${image ? ` (${image})` : ""}`, "npm run cloud -- image");
  let key = false;
  let keyWhy = "";
  try {
    keyFileChecked(settings, true);
    key = true;
  } catch (error) {
    keyWhy = error instanceof Error ? error.message.split("\n").slice(0, 3).join("\n          ") : String(error);
  }
  line(key, `the key file ${settings.keyFile}`, keyWhy);
  let role = await selfDeleteRole(settings);
  if (!role && values["self-delete"]) {
    await gcloud(["iam", "roles", "create", SELF_DELETE_ROLE, `--project=${settings.project}`, "--title=Run VM deletes itself", "--description=A run's VM may delete itself when its run is over (bound per VM, on that VM only)", "--permissions=compute.instances.delete", "--stage=GA", "--format=none"]);
    role = true;
    console.log(`  made    the role ${SELF_DELETE_ROLE}: each run's VM is given it on itself alone when it is started`);
  }
  if (role) line(true, `the role ${SELF_DELETE_ROLE}: a VM deletes itself when its run is over`);
  else console.log(`  off     a VM cannot delete itself: it stays until npm run cloud -- sweep or its time limit\n          npm run cloud -- setup --self-delete   makes the role for it (only compute.instances.delete, bound to each VM on itself)`);
  return 0;
}

async function image(): Promise<number> {
  const settings = await settingsHere();
  const dir = scratch();
  try {
    const { archive } = await codeInBucket(settings, dir);
    const script = await committedFile("cloud/vm/setup-image.sh", dir);
    if ((await gcloudOrNull(["compute", "instances", "describe", BUILDER, `--project=${settings.project}`, `--zone=${settings.zone}`, "--format=value(name)"])) !== null) {
      console.log(`A VM named ${BUILDER} is there from an earlier try: deleted first.`);
      await deleteVms(settings, [BUILDER]);
    }
    console.log(`Making ${BUILDER} (${settings.machineType}, Ubuntu 24.04) ...`);
    await gcloud(builderArgs(settings, BUILDER), { timeoutMs: 600000 });
    try {
      await waitForSsh(settings, BUILDER);
      await scp(settings, BUILDER, archive, "/tmp/voxelborne-code.tar.gz");
      await scp(settings, BUILDER, script, "/tmp/voxelborne-setup-image.sh");
      console.log("Setting it up (Docker, Node, the server's image, the packages): some minutes ...");
      const code = await inherit("gcloud", ["compute", "ssh", `${LOGIN}@${BUILDER}`, ...tunnelArgs(settings), "--quiet", "--command=sudo bash /tmp/voxelborne-setup-image.sh /tmp/voxelborne-code.tar.gz && sudo rm -f /tmp/voxelborne-setup-image.sh"]);
      if (code !== 0) throw new Error(`the setup on ${BUILDER} ended with code ${code}`);
      await gcloud(["compute", "instances", "stop", BUILDER, `--project=${settings.project}`, `--zone=${settings.zone}`, "--quiet"], { timeoutMs: 600000 });
      const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 13).toLowerCase().replace("t", "-");
      const name = `${IMAGE_FAMILY}-${stamp}`;
      console.log(`Saving the image ${name} ...`);
      await gcloud(["compute", "images", "create", name, `--project=${settings.project}`, `--source-disk=${BUILDER}`, `--source-disk-zone=${settings.zone}`, `--family=${IMAGE_FAMILY}`, "--format=none"], { timeoutMs: 1200000 });
      // The two newest images of the family stay; older ones only cost.
      const all = (await gcloud(["compute", "images", "list", `--project=${settings.project}`, "--no-standard-images", `--filter=family=${IMAGE_FAMILY}`, "--sort-by=~creationTimestamp", "--format=value(name)"])).split("\n").filter((n) => n.trim());
      for (const old of all.slice(2)) {
        await gcloud(["compute", "images", "delete", old, `--project=${settings.project}`, "--quiet"]);
        console.log(`An older image deleted: ${old}`);
      }
      console.log(`The image is ${name} (family ${IMAGE_FAMILY}): npm run cloud -- run uses it from now on.`);
    } finally {
      await deleteVms(settings, [BUILDER]).catch((error) => console.log(red(`${BUILDER} could not be deleted (it deletes itself two hours after its start): ${error instanceof Error ? error.message : String(error)}`)));
    }
    return 0;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function shippedBots(): string[] {
  try {
    return fs
      .readdirSync(path.join(REPO, "profiles"))
      .filter((f) => /^[A-Za-z0-9]+\.md$/.test(f) && f !== "README.md")
      .map((f) => f.replace(/\.md$/, ""))
      .sort();
  } catch {
    return [];
  }
}

/** rec3: a run's recording is one file, so the flag is on or off ("whole" of before is on; a piece's length is refused). */
function recordOf(raw: string | undefined): boolean {
  const value = (raw ?? "on").trim().toLowerCase();
  if (value === "off" || value === "none") return false;
  if (value === "on" || value === "whole") return true;
  throw new Refused(`--record takes "on" or "off", got "${value}": a run is recorded as one file, no longer in pieces`);
}

async function start(settings: CloudSettings, jobs: readonly Job[], o: { spot: boolean; dir: string }): Promise<Array<{ vm: string; started: boolean; why: string }>> {
  const startScript = await committedFile("cloud/vm/start.sh", o.dir);
  const selfDelete = await selfDeleteRole(settings);
  return inLanes(jobs, 6, (job) => startRun(settings, job, { spot: o.spot, dir: o.dir, startScript, selfDelete }));
}

async function runBatch(argv: string[]): Promise<number> {
  const { values } = parseArgs({
    args: argv,
    options: {
      bots: { type: "string" },
      runs: { type: "string", short: "n" },
      profiles: { type: "string" },
      seed: { type: "string" },
      "seeds-of": { type: "string" },
      "any-spawn": { type: "boolean", default: false },
      "code-of": { type: "string" },
      hold: { type: "string" },
      "no-personality": { type: "boolean", default: false },
      scenario: { type: "string", short: "s", default: "z1-dragon-from-nothing" },
      agent: { type: "string", short: "a", default: "brain" },
      label: { type: "string" },
      hours: { type: "string" },
      record: { type: "string" },
      env: { type: "string", multiple: true },
      check: { type: "boolean", default: false },
      world: { type: "boolean", default: false },
      standard: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false }
    }
  });
  const settings = await settingsHere();
  const scenario = findScenario(values.scenario ?? "");
  if (!scenario) throw new Refused(`No scenario "${values.scenario}" (npm run eval -- --list).`);
  const agent = AGENTS.find((a) => a.name === values.agent);
  if (!agent) throw new Refused(`No agent "${values.agent}" (npm run eval -- --list).`);
  const personality = !values["no-personality"];
  let hours: number;
  try {
    hours = hoursOf(values.hours, process.env);
  } catch (error) {
    throw new Refused(error instanceof Error ? error.message : String(error));
  }
  const extra: Record<string, string> = {};
  for (const pair of values.env ?? []) {
    const at = pair.indexOf("=");
    const name = at > 0 ? pair.slice(0, at) : pair;
    const refusal = at > 0 ? extraRefusal(name) : `--env takes NAME=VALUE, got "${pair}"`;
    if (refusal) throw new Refused(refusal);
    extra[name] = pair.slice(at + 1);
  }
  // The recording is a whole run's (EVAL_RECORD): another scenario's server records nothing.
  const record = scenario.freshWorld ? recordOf(values.record) : false;
  if (!scenario.freshWorld && values.record !== undefined && recordOf(values.record)) console.log(`Note: only a whole run is recorded; ${scenario.id} is not one.`);
  // seed1: one world for every run of the batch. Only a whole run's world is made new from a seed.
  const seed = values.seed === undefined ? null : values.seed.trim();
  if (seed !== null) {
    const refusal = seedRefusal(seed);
    if (refusal) throw new Refused(refusal);
    if (!scenario.freshWorld) throw new Refused(`--seed is a whole run's (its world is made new for it); ${scenario.id} plays in the tests' world.`);
  }
  const seedsFrom = values["seeds-of"] === undefined ? null : values["seeds-of"].trim();
  if (seedsFrom !== null && !scenario.freshWorld) throw new Refused(`--seeds-of is a whole run's (its world is made new for it); ${scenario.id} plays in the tests' world.`);
  // biome2: a world drawn for a whole run is judged by its spawn's biomes on the VM (a bad one gets a new world there);
  // a world named (--seed, --seeds-of) is played as it is, and so is every world with --any-spawn.
  const spawnCheck = scenario.freshWorld === true && seed === null && seedsFrom === null && values["any-spawn"] !== true;
  // The seed is each run's own (dealt below, seed2); the plan has none.
  const plan: RunPlan = { scenario: scenario.id, agent: agent.name, budgetSeconds: scenario.budget.maxSeconds, hours, record, personality, check: values.check === true, world: values.world === true, seed: null, spawnCheck, extra };

  let bots: string[];
  if (values.bots !== undefined) bots = values.bots.split(",").map((b) => b.trim()).filter((b) => b);
  else {
    const n = values.runs === undefined ? 1 : Number(values.runs);
    if (!Number.isInteger(n) || n < 1 || n > 100) throw new Refused(`--runs takes a number from 1 to 100, got "${values.runs}"`);
    const names = personality ? shippedBots() : [];
    bots = Array.from({ length: n }, (_, i) => (names.length > 0 ? names[i % names.length] : "EvalBot"));
  }
  if (bots.length === 0) throw new Refused("No run named: --bots A,B or --runs N.");
  for (const bot of bots) {
    const refusal = botRefusal(bot);
    if (refusal) throw new Refused(refusal);
  }
  const batch = values.label ?? batchName(new Date());
  const refusal = batchRefusal(batch);
  if (refusal) throw new Refused(refusal);
  if (!values["dry-run"] && (await gcloudOrNull(["storage", "ls", `${batchUrl(settings, batch)}/batch.json`])) !== null) {
    throw new Refused(`A batch "${batch}" is in the bucket already: give this one another --label (or start that one's lost runs again: npm run cloud -- again ${batch}).`);
  }
  const usesModel = agent.name === "brain" || agent.name === "director";
  keyFileChecked(settings, usesModel);

  const profileOf = (bot: string): string | null => {
    if (!personality || values.profiles === undefined) return null;
    const file = path.join(path.resolve(values.profiles), `${bot}.md`);
    return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
  };
  const limit = limitSeconds(plan);
  console.log(`Batch ${batch}: ${bots.length} run(s) of ${scenario.id} / ${agent.name}, each on a VM of its own (${settings.machineType}${values.standard ? "" : ", Spot"}, ${settings.zone}).`);
  console.log(`  bots: ${bots.join(", ")}${personality ? " (with their personalities)" : ""}`);
  const own = runSeconds(plan);
  console.log(`  a run has ${(own / 3600).toFixed(own % 3600 === 0 ? 0 : 2)} h${own < Math.round(hours * 3600) ? " (the scenario's own budget)" : ""}; its VM is gone ${(maxRunSeconds(limit) / 3600).toFixed(1)} h after its start whatever happens`);
  console.log(`  recording: ${record ? "one file per run, copied when the run is over (a run whose VM is taken away leaves none)" : "none"}`);
  // seed2: each run's world is named here and written into its job: a later batch plays the same worlds again.
  let seeds: Array<string | null> = bots.map(() => null);
  if (scenario.freshWorld) {
    // biome2: a batch's worlds are the ones its runs played (a new one after a spawn thrown away), as their VMs said.
    const dealt = dealSeeds(bots.length, { one: seed, of: seedsFrom === null ? null : { batch: seedsFrom, seeds: seedsOf(await readBatch(settings, seedsFrom), await statusesOf(settings, seedsFrom)) }, draw: randomSeed });
    if ("refusal" in dealt) throw new Refused(dealt.refusal);
    seeds = dealt.seeds;
    const some = `${dealt.seeds.slice(0, 3).join(", ")}${dealt.seeds.length > 3 ? ", ..." : ""}`;
    console.log(
      `  worlds: ${
        seed !== null
          ? `seed ${seed} for every run, each on a server and in a world of its own made new`
          : seedsFrom !== null
            ? `the ${dealt.seeds.length} world(s) of batch ${seedsFrom} again, run by run (seeds ${some}), each made new`
            : `a new seed for each run (${some}); npm run cloud -- run --seeds-of ${batch} plays these worlds again`
      }`
    );
    if (spawnCheck) console.log("  a run whose spawn lies mostly in ice, snowy mountains, desert, jungle or badlands gets a new world on its VM before its agent starts (up to 5 worlds; status shows the seed played; --any-spawn: none)");
  }
  console.log(`  data: ${batchUrl(settings, batch)}/<vm>/ (the trace, the logs, the recording${scenario.freshWorld ? (values.world ? ", the world packed" : "; the world's seed, not the world: --world") : ""})`);
  if (usesModel) console.log("  the model is asked with the key of your key file: this costs money.");
  // hold1: runs that wait for `start <batch>` (their VMs would not fit beside others that still run).
  let held: number[] = [];
  if (values.hold !== undefined) {
    const named = runNumbers(values.hold, bots.length);
    if ("refusal" in named) throw new Refused(`--hold: ${named.refusal}`);
    held = named.numbers;
    console.log(`  held back: run(s) ${held.join(", ")} (npm run cloud -- start ${batch} [numbers] starts them)`);
  }
  // The code another batch ran: its archive is in the bucket.
  let codeOf: string | null = null;
  if (values["code-of"] !== undefined) {
    const other = await readBatch(settings, values["code-of"].trim());
    const commits = [...new Set(other.jobs.map((j) => j.commit))];
    if (commits.length !== 1) throw new Refused(`Batch ${other.batch} ran ${commits.length} commits (${commits.join(", ")}): no one code to take.`);
    if ((await gcloudOrNull(["storage", "ls", codeUrl(settings, commits[0])])) === null) throw new Refused(`The code of batch ${other.batch} (commit ${commits[0]}) is no longer in the bucket.`);
    codeOf = commits[0];
    console.log(`  code: commit ${codeOf}, the one batch ${other.batch} ran`);
  }
  const now = bots.length - held.length;
  const short = await quotasShort(settings, now);
  if (short.length > 0) throw new Refused(`The project's quotas do not hold ${now} more VM(s) at once:\n${short.map((l) => `  ${l}`).join("\n")}`);
  if (values["dry-run"]) {
    console.log("Dry run: nothing was started.");
    return 0;
  }
  const [image, imageGb] = ((await gcloudOrNull(["compute", "images", "describe-from-family", IMAGE_FAMILY, `--project=${settings.project}`, "--format=value(name,diskSizeGb)"])) ?? "").trim().split(/\s+/);
  if (!image) throw new Refused("There is no image of the run VMs yet: npm run cloud -- image");
  // seed1: a VM's disk cannot be smaller than its image's; said here, not by each VM's failed start.
  if (Number(imageGb) > settings.diskGb) {
    throw new Refused(`The image of the run VMs (${image}) is of ${imageGb} GB and a VM's disk is ${settings.diskGb} GB (CLOUD_DISK_GB): make the image again at this size (npm run cloud -- image), or set CLOUD_DISK_GB=${imageGb}.`);
  }

  const dir = scratch();
  try {
    const commit = codeOf ?? (await codeInBucket(settings, dir)).commit;
    const jobs = bots.map((bot, i) => ({ ...jobOf(settings, { ...plan, seed: seeds[i] }, { batch, vm: vmName(batch, i + 1, bot), bot, commit, profile: profileOf(bot) }), ...(held.includes(i + 1) ? { held: true } : {}) }));
    const started0: BatchRecord = { batch, createdAt: new Date().toISOString(), spot: !values.standard, settings: { project: settings.project, zone: settings.zone, bucket: settings.bucket, machineType: settings.machineType }, jobs };
    await writeBatch(settings, started0, dir);
    const toStart = jobs.filter((job) => job.held !== true);
    const results = await start(settings, toStart, { spot: !values.standard, dir });
    const started = results.filter((r) => r.started).length;
    console.log(`\n${started} of ${toStart.length} run(s) started${held.length > 0 ? `, ${held.length} held back` : ""}.`);
    console.log(`  npm run cloud -- status ${batch}     where they are`);
    console.log(`  npm run cloud -- again ${batch}      start the ones again whose VMs were taken away`);
    console.log(`  npm run cloud -- fetch ${batch}      their data to runs/cloud/${batch}`);
    return started === toStart.length ? 0 : 1;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function status(argv: string[]): Promise<number> {
  const settings = await settingsHere();
  const batch = argv[0];
  if (batch === undefined) {
    const listed = ((await gcloudOrNull(["storage", "ls", `gs://${settings.bucket}/runs/`])) ?? "").split("\n").map((l) => l.trim().replace(/\/$/, "").split("/").pop() ?? "").filter((n) => n);
    console.log(listed.length > 0 ? `Batches in gs://${settings.bucket}/runs/: ${listed.join(", ")}` : `No batch in gs://${settings.bucket}/runs/ yet.`);
    const instances = await instancesOf(settings, null);
    console.log(instances.size > 0 ? `VMs: ${[...instances.entries()].map(([name, state]) => `${name} (${state})`).join(", ")}` : "No run VM exists: only the bucket costs.");
    return 0;
  }
  const { rows } = await rowsOf(settings, batch);
  console.log(`Batch ${batch}: ${rows.length} run(s)`);
  for (const row of rows) console.log(rowLine(row));
  const again = runsToStartAgain(rows);
  if (again.length > 0) console.log(`${again.length} run(s) lost their VM before their end: npm run cloud -- again ${batch}`);
  const sweep = vmsToSweep(rows);
  if (sweep.length > 0) console.log(`${sweep.length} VM(s) are still there though their runs are over: npm run cloud -- sweep ${batch}`);
  const waiting = rows.filter((row) => row.state === "held");
  if (waiting.length > 0) console.log(`${waiting.length} run(s) are held back: npm run cloud -- start ${batch}`);
  return 0;
}

async function again(argv: string[]): Promise<number> {
  // --standard: the new tries on VMs that Google does not take away, whatever the batch's first VMs were.
  const { values, positionals } = parseArgs({ args: argv, options: { standard: { type: "boolean", default: false } }, allowPositionals: true });
  const batch = positionals[0];
  if (batch === undefined) throw new Refused("Which batch? npm run cloud -- again <batch> [--standard]");
  const settings = await settingsHere();
  const { record, rows } = await rowsOf(settings, batch);
  const lost = runsToStartAgain(rows);
  if (lost.length === 0) {
    console.log(`No run of ${batch} lost its VM before its end.`);
    return 0;
  }
  // biome2: in the world the lost try played where its VM said one (a new one after a spawn thrown away).
  const jobs = lost.map((row) => nextTry(settings, record.jobs.find((j) => j.vm === row.vm) as Job, row.status?.seed ?? null));
  keyFileChecked(settings, jobs.some((j) => j.agent === "brain" || j.agent === "director"));
  const dir = scratch();
  try {
    // The same code as the first try: its archive is in the bucket.
    console.log(`Starting ${jobs.length} run(s) of ${batch} again: ${jobs.map((j) => j.vm).join(", ")}`);
    await writeBatch(settings, { ...record, jobs: [...record.jobs, ...jobs] }, dir);
    const results = await start(settings, jobs, { spot: record.spot && !values.standard, dir });
    return results.every((r) => r.started) ? 0 : 1;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * keep1: more runs in a batch, numbered on, each with the settings of one of the batch's first runs (`moreRuns`)
 * and a world of its own; the code is the one that run had.
 */
async function more(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({ args: argv, options: { "dry-run": { type: "boolean", default: false } }, allowPositionals: true });
  const [batch, countText] = positionals;
  if (batch === undefined) throw new Refused("Which batch? npm run cloud -- more <batch> [count]");
  const count = countText === undefined ? 1 : Number(countText);
  if (!Number.isInteger(count) || count < 1 || count > 100) throw new Refused(`more takes a count of runs from 1 to 100, got "${countText}"`);
  const settings = await settingsHere();
  const record = await readBatch(settings, batch);
  const jobs = moreRuns(settings, record, count, randomSeed);
  if (jobs.length === 0) throw new Refused(`Batch ${batch} has no run of its own start whose settings a new run could take.`);
  for (const commit of new Set(jobs.map((j) => j.commit))) {
    if ((await gcloudOrNull(["storage", "ls", codeUrl(settings, commit)])) === null) throw new Refused(`The code of batch ${batch} (commit ${commit}) is no longer in the bucket.`);
  }
  console.log(`Batch ${batch}: ${jobs.length} more run(s), each in a new world:`);
  for (const job of jobs) console.log(`  ${job.vm} as ${job.like} was started (${job.scenario} / ${job.agent} as ${job.bot}, commit ${job.commit})${job.env.EVAL_WORLD_SEED ? `, seed ${job.env.EVAL_WORLD_SEED}` : ""}`);
  const short = await quotasShort(settings, jobs.length);
  if (short.length > 0) throw new Refused(`The project's quotas do not hold ${jobs.length} more VM(s) at once:\n${short.map((l) => `  ${l}`).join("\n")}`);
  keyFileChecked(settings, jobs.some((j) => j.agent === "brain" || j.agent === "director"));
  if (values["dry-run"]) {
    console.log("Dry run: nothing was started.");
    return 0;
  }
  const dir = scratch();
  try {
    await writeBatch(settings, { ...record, jobs: [...record.jobs, ...jobs] }, dir);
    const results = await start(settings, jobs, { spot: record.spot, dir });
    console.log(`${results.filter((r) => r.started).length} of ${jobs.length} run(s) started.`);
    return results.every((r) => r.started) ? 0 : 1;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** hold1: starts runs of a batch that were held back (`run --hold`): all of them, or the numbers named. */
async function startHeld(argv: string[]): Promise<number> {
  const [batch, list] = argv;
  if (batch === undefined) throw new Refused("Which batch? npm run cloud -- start <batch> [numbers]");
  const settings = await settingsHere();
  const record = await readBatch(settings, batch);
  let jobs = record.jobs.filter((job) => job.held === true);
  if (list !== undefined) {
    const named = runNumbers(list, record.jobs.length);
    if ("refusal" in named) throw new Refused(named.refusal);
    const notHeld = named.numbers.filter((n) => !jobs.some((job) => runNumber(record, job.vm) === n));
    if (notHeld.length > 0) throw new Refused(`Run(s) ${notHeld.join(", ")} of ${batch} are not held back (npm run cloud -- status ${batch}).`);
    jobs = jobs.filter((job) => named.numbers.includes(runNumber(record, job.vm) ?? -1));
  }
  if (jobs.length === 0) {
    console.log(`No run of ${batch} is held back.`);
    return 0;
  }
  const short = await quotasShort(settings, jobs.length);
  if (short.length > 0) throw new Refused(`The project's quotas do not hold ${jobs.length} more VM(s) at once:\n${short.map((l) => `  ${l}`).join("\n")}`);
  keyFileChecked(settings, jobs.some((j) => j.agent === "brain" || j.agent === "director"));
  const dir = scratch();
  try {
    console.log(`Starting ${jobs.length} held run(s) of ${batch}: ${jobs.map((j) => j.vm).join(", ")}`);
    const starting = new Set(jobs.map((j) => j.vm));
    // No longer held from here on: a start that fails is a run to start again, as any other.
    await writeBatch(settings, { ...record, jobs: record.jobs.map((job) => (starting.has(job.vm) ? { ...job, held: false } : job)) }, dir);
    const results = await start(settings, jobs, { spot: record.spot, dir });
    return results.every((r) => r.started) ? 0 : 1;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function fetch(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({ args: argv, options: { to: { type: "string" } }, allowPositionals: true });
  const batch = positionals[0];
  if (batch === undefined) throw new Refused("Which batch? npm run cloud -- fetch <batch>");
  const settings = await settingsHere();
  const to = path.resolve(values.to ?? path.join(REPO, "runs", "cloud", batch));
  fs.mkdirSync(to, { recursive: true });
  const code = await inherit("gcloud", ["storage", "rsync", "--recursive", batchUrl(settings, batch), to]);
  if (code !== 0) return code;
  console.log(`\nThe batch's data is in ${to}: a directory per VM.`);
  console.log(`  npm run stats -- backfill ${path.relative(REPO, to) || to}        its runs into the run statistics`);
  console.log("  npx tsx src/overlay/replayLive.ts <vm>/run-01.jsonl               the dashboard's overlay of a run, replayed");
  console.log("  <vm>/run-01.replay/players/<uuid>/*.mcpr                          the recording (ReplayMod)");
  console.log("  <vm>/run-01.world.json                                            the world's seed (the world itself only of a batch with --world: run-01.world.tar.zst)");
  return 0;
}

async function sweep(argv: string[]): Promise<number> {
  const settings = await settingsHere();
  const batches = argv[0] !== undefined ? [argv[0]] : ((await gcloudOrNull(["storage", "ls", `gs://${settings.bucket}/runs/`])) ?? "").split("\n").map((l) => l.trim().replace(/\/$/, "").split("/").pop() ?? "").filter((n) => n);
  let gone = 0;
  for (const batch of batches) {
    let rows: RunRow[];
    try {
      ({ rows } = await rowsOf(settings, batch));
    } catch {
      continue;
    }
    const vms = vmsToSweep(rows);
    if (vms.length === 0) continue;
    console.log(`${batch}: deleting ${vms.join(", ")}`);
    await deleteVms(settings, vms);
    gone += vms.length;
  }
  console.log(gone > 0 ? `${gone} VM(s) deleted.` : "No VM whose run is over.");
  return 0;
}

async function deleteBatch(argv: string[]): Promise<number> {
  const batch = argv[0];
  if (batch === undefined) throw new Refused("Which batch? npm run cloud -- delete <batch>");
  const settings = await settingsHere();
  const vms = [...(await instancesOf(settings, batch)).keys()];
  if (vms.length === 0) {
    console.log(`No VM of ${batch} exists.`);
    return 0;
  }
  console.log(`Deleting ${vms.join(", ")}: runs that are going end and copy what they have.`);
  await deleteVms(settings, vms);
  return 0;
}

async function shell(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({ args: argv, options: { dashboard: { type: "boolean", default: false } }, allowPositionals: true });
  const vm = positionals[0];
  if (vm === undefined) throw new Refused("Which VM? npm run cloud -- ssh <vm> (npm run cloud -- status lists them)");
  const settings = await settingsHere();
  if (values.dashboard) console.log("The VM's port 8770 is forwarded to http://127.0.0.1:8770 while this command runs (Ctrl-C ends it). Nothing on the VM answers there yet: an eval's dashboard takes a free port.");
  return inherit("gcloud", ["compute", "ssh", `${LOGIN}@${vm}`, ...tunnelArgs(settings), ...(values.dashboard ? ["--", "-N", "-L", "8770:127.0.0.1:8770"] : [])]);
}

async function main(): Promise<number> {
  const [command, ...rest] = process.argv.slice(2);
  switch (command) {
    case "setup":
      return setup(rest);
    case "image":
      return image();
    case "run":
      return runBatch(rest);
    case "status":
      return status(rest);
    case "again":
      return again(rest);
    case "more":
      return more(rest);
    case "start":
      return startHeld(rest);
    case "fetch":
      return fetch(rest);
    case "sweep":
      return sweep(rest);
    case "delete":
      return deleteBatch(rest);
    case "ssh":
      return shell(rest);
    default:
      console.log(USAGE);
      return command === undefined || command === "--help" || command === "-h" ? 0 : 2;
  }
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(red(error instanceof Refused ? error.message : `npm run cloud: ${error instanceof Error ? error.message : String(error)}`));
    process.exit(error instanceof Refused ? 2 : 1);
  }
);

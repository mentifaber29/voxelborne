// cloud1 (the owner, 2026-12-08): runs in the cloud, one VM per run. The half that decides, with no call
// to anything: names, the job a VM is told, the arguments of Google's CLI, what a key file must hold,
// which runs of a batch are run again. `cli.ts` is the half that acts.
//
// The shape (docs/plans/cloud-runs.md): a VM is made from the project's image for one run, runs the
// Minecraft server (Docker) and the agent (a process: the VM is the sandbox) on localhost, copies its data
// to the bucket while the run goes on and at its end, and is gone afterwards. A VM is a Spot VM unless
// told otherwise: it can be taken away with 30 seconds' notice, and such a run is started again.
import os from "node:os";
import path from "node:path";

/** Where the VMs live and what they are; every value has a default that fits a project set up as the plan says. */
export interface CloudSettings {
  project: string;
  zone: string;
  /** The bucket's name, without gs://. */
  bucket: string;
  /** The VMs' service account: it may write to the bucket and nothing else. */
  serviceAccount: string;
  machineType: string;
  diskGb: number;
  /** The image family of the run VMs in the project (npm run cloud -- image makes its images). */
  imageFamily: string;
  /** The network tag the firewall's SSH rule names. */
  tag: string;
  /** The owner's key file on this PC: the model's key and MC_EULA. Never in the repository. */
  keyFile: string;
}

export const IMAGE_FAMILY = "voxelborne-run";
export const BATCH_LABEL = "voxelborne-batch";
/** The user the PC logs in as on a VM (the files it copies are root's and runner's afterwards). */
export const LOGIN = "ops";
/** The custom role with which a VM may delete itself, and nothing else (npm run cloud -- setup --self-delete). */
export const SELF_DELETE_ROLE = "voxelborneRunVmSelfDelete";

/**
 * A VM's disk in GB. 20 and not 30 (seed1): the owner runs 24 VMs at once, and the balanced disks count
 * against the region's SSD_TOTAL_GB, 500 GB in a new project: 24 x 30 GB do not fit, 24 x 20 GB do. The
 * image takes 5 GB, a whole run's world was 120 MB at most and five hours of recording are about 1 GB.
 */
export const DEFAULT_DISK_GB = 20;

export function defaultKeyFile(home: string = os.homedir()): string {
  return path.join(home, ".config", "voxelborne", "run.env");
}

/** The settings from CLOUD_* and what Google's CLI is configured with (its project and zone). */
export function cloudSettings(env: Record<string, string | undefined>, configured: { project?: string; zone?: string }, home: string = os.homedir()): CloudSettings {
  const get = (name: string): string => (env[name] ?? "").trim();
  const project = get("CLOUD_PROJECT") || (configured.project ?? "").trim();
  if (!project) throw new Error("no project: set CLOUD_PROJECT, or `gcloud config set project <id>`");
  const zone = get("CLOUD_ZONE") || (configured.zone ?? "").trim() || "europe-west4-a";
  const diskRaw = get("CLOUD_DISK_GB") || String(DEFAULT_DISK_GB);
  if (!/^[1-9]\d{1,3}$/.test(diskRaw)) throw new Error(`CLOUD_DISK_GB must be a size in GB, got "${diskRaw}"`);
  const keyFile = get("CLOUD_KEY_FILE") || defaultKeyFile(home);
  return {
    project,
    zone,
    bucket: (get("CLOUD_BUCKET") || `${project}-runs`).replace(/^gs:\/\//, "").replace(/\/+$/, ""),
    serviceAccount: get("CLOUD_SERVICE_ACCOUNT") || `run-vm@${project}.iam.gserviceaccount.com`,
    machineType: get("CLOUD_MACHINE") || "e2-custom-4-8192",
    diskGb: Number(diskRaw),
    imageFamily: IMAGE_FAMILY,
    tag: get("CLOUD_TAG") || "run-vm",
    keyFile: keyFile.startsWith("~/") ? path.join(home, keyFile.slice(2)) : keyFile
  };
}

/** A zone's region ("europe-west4-a" → "europe-west4"). */
export function regionOf(zone: string): string {
  return zone.replace(/-[a-z]$/, "");
}

// --- names ---

const BATCH = /^[a-z][a-z0-9-]{0,22}[a-z0-9]$|^[a-z]$/;

/** A batch's name when none is given: "r" and the time, "r1208-0314". */
export function batchName(now: Date): string {
  const two = (n: number): string => String(n).padStart(2, "0");
  return `r${two(now.getUTCMonth() + 1)}${two(now.getUTCDate())}-${two(now.getUTCHours())}${two(now.getUTCMinutes())}`;
}

/** Why a batch's name cannot be used (it is part of every VM's name and a label's value), or null. */
export function batchRefusal(batch: string): string | null {
  return BATCH.test(batch) ? null : `a batch's name is lowercase letters, digits and "-", starts with a letter and has at most 24 characters, got "${batch}"`;
}

/** Why a bot's name cannot be used, or null: a Minecraft name. */
export function botRefusal(bot: string): string | null {
  return /^[A-Za-z0-9_]{1,16}$/.test(bot) ? null : `a bot's name is 1 to 16 letters, digits or "_", got "${bot}"`;
}

/** A VM's name: "vb-<batch>-<nn>-<bot>", as Compute Engine takes it; `again` is the try (2: "-r2"). */
export function vmName(batch: string, index: number, bot: string, again = 1): string {
  const who = bot.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "bot";
  return `vb-${batch}-${String(index).padStart(2, "0")}-${who}${again > 1 ? `-r${again}` : ""}`;
}

/** Where a batch's data is in the bucket, and a VM's under it. */
export function batchUrl(settings: Pick<CloudSettings, "bucket">, batch: string): string {
  return `gs://${settings.bucket}/runs/${batch}`;
}
export function destUrl(settings: Pick<CloudSettings, "bucket">, batch: string, vm: string): string {
  return `${batchUrl(settings, batch)}/${vm}`;
}
export function codeUrl(settings: Pick<CloudSettings, "bucket">, commit: string): string {
  return `gs://${settings.bucket}/code/${commit}.tar.gz`;
}

// --- the job ---

/** What a VM is told of its run, as its metadata: no secret is in it. */
export interface Job {
  batch: string;
  vm: string;
  bot: string;
  scenario: string;
  agent: string;
  /** The code archive in the bucket and the commit it is. */
  code: string;
  commit: string;
  /** Where the run's data goes: gs://<bucket>/runs/<batch>/<vm>. */
  dest: string;
  /** After this many seconds the VM ends the run itself. */
  limitSeconds: number;
  /** `--check`: a run that tries the harness leaves no record in the run statistics. */
  check: boolean;
  /**
   * hold1: a run of the batch that is not started with it (`run --hold`): it waits for `start <batch>`. The owner,
   * 2026-12-08: Benny's runs beside the last two of Clara's, "and when Clara is done, the rest of the
   * bennys there too", 24 VMs being the most at once.
   */
  held?: boolean;
  /** --world: the world as the run left it goes to the bucket too (packed). Off unless asked (world1). */
  world?: boolean;
  /** Settings of the run, set in the eval's environment (they win over the key file's). */
  env: Record<string, string>;
  /** The bot's profile text when the owner gave a directory of profiles that has one for it. */
  profile: string | null;
  /** keep1: a run added to a batch that is kept going (`more`): the VM of the batch's first run whose settings it has. */
  like?: string;
}

export interface RunPlan {
  scenario: string;
  agent: string;
  /** The scenario's own time budget. */
  budgetSeconds: number;
  /** The run's time limit in hours (--hours, CLOUD_HOURS, else DEFAULT_HOURS): the run ends then, or at its scenario's budget when that is less. */
  hours: number;
  /** Whether the run is recorded: one file a run (rec3; before it a piece's length, 30 minutes unless said). */
  record: boolean;
  personality: boolean;
  check: boolean;
  /**
   * world1: whether the world as the run left it is copied to the bucket. The owner, 2026-12-08: "I really
   * only need the traces and logs ... not the world (I have that through the seed anyway) and the
   * serverreplay recording, that for sure". The seed stays in run-NN.world.json.
   */
  world?: boolean;
  /** The seed of the run's new world (seed1, seed2: dealt run by run, `dealSeeds`), or null for one drawn on the VM. */
  seed: string | null;
  /**
   * biome2: the run's spawn is judged by its biomes and a bad one gets a new world (EVAL_SPAWN_CHECK). On for a whole
   * run whose seed is drawn; off for a world named (--seed, --seeds-of) or asked for as it comes (--any-spawn).
   */
  spawnCheck?: boolean;
  /** --env NAME=VALUE: further settings of the run. */
  extra: Record<string, string>;
}

/** The owner's word (2026-12-08): a run in the cloud has five hours unless told otherwise. */
export const DEFAULT_HOURS = 5;
/** Room for the server's start and the packages before the run's clock begins. */
export const START_ROOM_SECONDS = 30 * 60;
/** Room after the run for packing the world and the last copy, before Google ends the VM. */
export const END_ROOM_SECONDS = 45 * 60;

/** --hours, else CLOUD_HOURS, else five. Throws on a value that is no number of hours. */
export function hoursOf(flag: string | undefined, env: Record<string, string | undefined>): number {
  const raw = (flag ?? env.CLOUD_HOURS ?? "").trim();
  if (raw === "") return DEFAULT_HOURS;
  const hours = Number(raw);
  if (!(hours > 0 && hours <= 48)) throw new Error(`${flag !== undefined ? "--hours" : "CLOUD_HOURS"} takes a number of hours up to 48, got "${raw}"`);
  return hours;
}

/**
 * The run's own time limit, on the run's clock: the hours, or the scenario's budget when that is less.
 * The eval ends the run in order then (EVAL_MAX_SECONDS).
 */
export function runSeconds(plan: Pick<RunPlan, "budgetSeconds" | "hours">): number {
  return Math.min(plan.budgetSeconds, Math.round(plan.hours * 3600));
}

/** After how long the VM ends the eval from outside if it has not ended: the run's limit with room for the start. */
export function limitSeconds(plan: Pick<RunPlan, "budgetSeconds" | "hours">): number {
  return runSeconds(plan) + START_ROOM_SECONDS;
}

/** The VM's own time limit (Google deletes it then, whatever else happens): the run's with room for its end. */
export function maxRunSeconds(limit: number): number {
  return limit + END_ROOM_SECONDS;
}

const SECRET_NAME = /(KEY|KEYS|TOKEN|SECRET|PASSWORD)$/i;

/** Why a setting cannot be passed with --env (it would be in the VM's metadata, which is no place for a secret), or null. */
export function extraRefusal(name: string): string | null {
  if (!/^[A-Z][A-Z0-9_]*$/.test(name)) return `--env takes NAME=VALUE with a name in capitals, got "${name}"`;
  if (SECRET_NAME.test(name)) return `${name} looks like a secret: it belongs in the key file, not in --env (a VM's metadata can be read by everyone who may read the project)`;
  return null;
}

/** The settings a run's eval gets from its job. */
export function runEnv(plan: RunPlan, bot: string): Record<string, string> {
  return {
    EVAL_BOT_USERNAME: bot,
    // Every whole run's world stays until it is copied: the VM is gone afterwards.
    EVAL_KEEP_WORLDS: "all",
    ...(runSeconds(plan) < plan.budgetSeconds ? { EVAL_MAX_SECONDS: String(runSeconds(plan)) } : {}),
    ...(plan.record ? { EVAL_RECORD: "players" } : {}),
    // A run with a personality: the profile in every context, and its chat lines heard (the eval's default is neither).
    ...(plan.personality ? { BRAIN_PERSONALITY: "on", BRAIN_CHAT: "on" } : {}),
    // seed1, seed2: the run's world, named in its job so that it can be played again.
    ...(plan.seed !== null ? { EVAL_WORLD_SEED: plan.seed } : {}),
    // biome2: a spawn in ice, snowy mountains, desert, jungle or badlands (biome3) gets a new world (the VM draws its seed).
    ...(plan.spawnCheck === true ? { [SPAWN_CHECK]: "on" } : {}),
    ...plan.extra
  };
}

/** Why --seed's value is no world seed, or null. A seed is a whole number as Minecraft takes it (64 bits). */
export function seedRefusal(seed: string): string | null {
  return /^-?\d{1,19}$/.test(seed) ? null : `--seed takes a world seed in digits (as a run's world.json or "fresh_world" in its trace says it), got "${seed}"`;
}

/** biome2: the eval's switch of the spawn check (src/eval/spawnBiomes.ts SPAWN_CHECK_ENV), as a job's setting. */
export const SPAWN_CHECK = "EVAL_SPAWN_CHECK";

/**
 * seed2: the seeds of a batch's runs, in the order its runs were named (its first tries: a run started again
 * has its first try's seed). null for a run whose job names no seed (a batch of before seed2, whose VMs drew
 * their own). biome2: where a VM says which world it played (its status's `seed`: a new one after a spawn
 * thrown away), that one: of the run's newest try that says one.
 */
export function seedsOf(record: Pick<BatchRecord, "jobs">, statuses: readonly Pick<VmStatus, "vm" | "seed">[] = []): Array<string | null> {
  const played = new Map<string, { again: number; seed: string }>();
  for (const s of statuses) {
    if (typeof s.seed !== "string" || s.seed === "") continue;
    const { base, again } = tryOf(s.vm);
    const have = played.get(base);
    if (!have || have.again < again) played.set(base, { again, seed: s.seed });
  }
  return record.jobs.filter((job) => tryOf(job.vm).again === 1).map((job) => played.get(job.vm)?.seed ?? job.env.EVAL_WORLD_SEED ?? null);
}

/**
 * seed2: the seed of each run of a new batch. The owner, 2026-12-08: "24 times clara on 24 vm's with 24
 * different seeds. after that the same but 24 times benny again with the same 24 worlds."
 * - `--seed`: that one for every run.
 * - `--seeds-of <batch>`: that batch's seeds, run by run (its third run's world is this batch's third run's).
 * - neither: a seed drawn here for each run and written into its job, so the batch can be played again.
 */
export function dealSeeds(count: number, o: { one: string | null; of: { batch: string; seeds: ReadonlyArray<string | null> } | null; draw: () => string }): { seeds: string[] } | { refusal: string } {
  if (o.one !== null && o.of !== null) return { refusal: "--seed and --seeds-of name the runs' worlds both: give one of them." };
  if (o.one !== null) return { seeds: Array.from({ length: count }, () => o.one as string) };
  if (o.of !== null) {
    const known = o.of.seeds.filter((seed): seed is string => seed !== null);
    if (known.length < o.of.seeds.length || known.length === 0) {
      return { refusal: `Batch ${o.of.batch} names no seed for ${known.length === 0 ? "its runs" : `${o.of.seeds.length - known.length} of its runs`} (started before the seeds were written into a batch): each of its runs' seeds is in its run-01.world.json.` };
    }
    if (count > known.length) return { refusal: `Batch ${o.of.batch} has ${known.length} world(s) and this batch ${count} run(s): name at most ${known.length} run(s) with --seeds-of ${o.of.batch}.` };
    return { seeds: known.slice(0, count) };
  }
  const seeds: string[] = [];
  while (seeds.length < count) {
    const seed = o.draw();
    if (!seeds.includes(seed)) seeds.push(seed);
  }
  return { seeds };
}

/** One line of a region's or the project's quotas, as `gcloud compute regions describe` says them. */
export interface Quota {
  metric: string;
  limit: number;
  usage: number;
}

/** The cores of a machine type as its name says them ("e2-custom-4-8192", "n2-standard-8"), or null. */
export function coresOf(machineType: string): number | null {
  const m = /-custom-(\d+)-\d+/.exec(machineType) ?? /-(?:standard|highmem|highcpu)-(\d+)$/.exec(machineType);
  return m ? Number(m[1]) : null;
}

/**
 * seed1: what a batch of `vms` VMs needs that the quotas do not have, one line each; none when it fits. A
 * batch that does not fit fails VM by VM in the middle; said before the first VM it costs nothing. A VM is
 * one instance, one external address, its cores and its balanced disk (which counts as SSD).
 */
export function quotaShortfalls(region: readonly Quota[], project: readonly Quota[], settings: Pick<CloudSettings, "machineType" | "diskGb">, vms: number): string[] {
  const cores = coresOf(settings.machineType);
  const needs: Array<{ from: readonly Quota[]; metric: string; each: number; what: string; way: string }> = [
    { from: region, metric: "INSTANCES", each: 1, what: "VM instances in the region", way: "fewer runs at once" },
    { from: region, metric: "IN_USE_ADDRESSES", each: 1, what: "external addresses in the region", way: "fewer runs at once" },
    { from: region, metric: "SSD_TOTAL_GB", each: settings.diskGb, what: "GB of balanced and SSD disks in the region", way: "a smaller CLOUD_DISK_GB (with an image made at that size: npm run cloud -- image)" },
    ...(cores !== null
      ? [
          { from: region, metric: "CPUS", each: cores, what: "cores in the region", way: "fewer runs at once" },
          { from: project, metric: "CPUS_ALL_REGIONS", each: cores, what: "cores in the project", way: "fewer runs at once" }
        ]
      : [])
  ];
  const short: string[] = [];
  for (const need of needs) {
    const quota = need.from.find((q) => q.metric === need.metric);
    if (!quota) continue;
    const free = quota.limit - quota.usage;
    const wanted = need.each * vms;
    if (wanted > free) short.push(`${need.metric}: ${vms} VM(s) need ${wanted} ${need.what}, ${free} of ${quota.limit} are free (${Math.floor(free / need.each)} VM(s) fit). The ways: ${need.way}, or the quota raised in Google's console.`);
  }
  return short;
}

export function jobOf(settings: CloudSettings, plan: RunPlan, o: { batch: string; vm: string; bot: string; commit: string; profile: string | null }): Job {
  return {
    batch: o.batch,
    vm: o.vm,
    bot: o.bot,
    scenario: plan.scenario,
    agent: plan.agent,
    code: codeUrl(settings, o.commit),
    commit: o.commit,
    dest: destUrl(settings, o.batch, o.vm),
    limitSeconds: limitSeconds(plan),
    check: plan.check,
    world: plan.world === true,
    env: runEnv(plan, o.bot),
    profile: o.profile
  };
}

// --- Google's CLI ---

/** `gcloud compute instances create` for a run's VM. `jobFile`: the job as a file (its metadata). */
export function createArgs(settings: CloudSettings, job: Pick<Job, "vm" | "batch" | "limitSeconds">, jobFile: string, o: { spot: boolean }): string[] {
  return [
    "compute", "instances", "create", job.vm,
    `--project=${settings.project}`,
    `--zone=${settings.zone}`,
    `--machine-type=${settings.machineType}`,
    ...(o.spot ? ["--provisioning-model=SPOT"] : []),
    "--instance-termination-action=DELETE",
    `--max-run-duration=${maxRunSeconds(job.limitSeconds)}s`,
    `--image-family=${settings.imageFamily}`,
    `--image-project=${settings.project}`,
    `--boot-disk-size=${settings.diskGb}GB`,
    "--boot-disk-type=pd-balanced",
    `--tags=${settings.tag}`,
    `--service-account=${settings.serviceAccount}`,
    "--scopes=cloud-platform",
    `--labels=${BATCH_LABEL}=${job.batch}`,
    `--metadata-from-file=voxelborne-job=${jobFile}`,
    "--format=value(name)"
  ];
}

/** `gcloud compute instances create` for the VM an image is made on: Ubuntu, not Spot, gone after two hours whatever happens. */
export function builderArgs(settings: CloudSettings, name: string): string[] {
  return [
    "compute", "instances", "create", name,
    `--project=${settings.project}`,
    `--zone=${settings.zone}`,
    `--machine-type=${settings.machineType}`,
    "--instance-termination-action=DELETE",
    "--max-run-duration=2h",
    "--image-family=ubuntu-2404-lts-amd64",
    "--image-project=ubuntu-os-cloud",
    `--boot-disk-size=${settings.diskGb}GB`,
    "--boot-disk-type=pd-balanced",
    `--tags=${settings.tag}`,
    `--service-account=${settings.serviceAccount}`,
    "--scopes=cloud-platform",
    "--format=value(name)"
  ];
}

/** The arguments every ssh and scp to a VM shares: through Google's tunnel, the VM has no open port. */
export function tunnelArgs(settings: Pick<CloudSettings, "project" | "zone">): string[] {
  return [`--project=${settings.project}`, `--zone=${settings.zone}`, "--tunnel-through-iap"];
}

// --- the key file ---

export interface KeyFile {
  /** The names it sets to something, never a value. */
  names: string[];
  eula: boolean;
  provider: string;
}

/** A key file read for what it names. The values stay where they are. */
export function readKeyFile(text: string): KeyFile {
  const set = new Map<string, string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    const value = m[2].trim().replace(/^(['"])(.*)\1$/, "$2");
    if (value !== "") set.set(m[1], value);
  }
  return { names: [...set.keys()], eula: (set.get("MC_EULA") ?? "").toUpperCase() === "TRUE", provider: (set.get("BRAIN_PROVIDER") ?? "openai").toLowerCase() };
}

/** The key variable of a built-in provider (src/brain/config.ts PROVIDER_DEFAULTS); null: one of the owner's own. */
export function providerKeyName(provider: string): string | null {
  const known: Record<string, string> = { openai: "OPENAI_API_KEY", anthropic: "ANTHROPIC_API_KEY", gemini: "GEMINI_API_KEY", openrouter: "OPENROUTER_API_KEY", compatible: "BRAIN_API_KEY" };
  return known[provider] ?? null;
}

/** What a key file lacks for a run, in words; empty when it will do. `model`: the agent asks a model. */
export function keyFileProblems(key: KeyFile, o: { model: boolean }): string[] {
  const problems: string[] = [];
  if (!key.eula) problems.push("MC_EULA=TRUE is missing: the Minecraft server starts only when its EULA is accepted (https://aka.ms/MinecraftEULA), and nobody accepts it for you");
  if (o.model) {
    const name = providerKeyName(key.provider);
    if (name !== null && key.provider !== "compatible" && !key.names.includes(name)) problems.push(`${name} is missing (BRAIN_PROVIDER is ${key.provider})`);
    if (name === null && !key.names.some((n) => /KEY$/.test(n))) problems.push(`no key is set for the provider ${key.provider}`);
  }
  return problems;
}

// --- a batch's state ---

/** What a VM says of its run (cloud/vm/run.sh put_status). */
export interface VmStatus {
  vm: string;
  batch: string;
  bot: string;
  scenario: string;
  agent: string;
  commit: string;
  phase: "starting" | "running" | "done" | "failed" | "preempted" | "shutdown";
  at: string;
  startedAt: string;
  outcome: string | null;
  detail: string | null;
  seconds: number | null;
  note: string;
  /** biome2: the seed of the world the run plays, from its trace (`fresh_world`); a VM of before biome2 says none. */
  seed?: string | null;
}

/** The statuses in what `gcloud storage cat` of several status.json gives: one JSON object a line. */
export function parseStatuses(text: string): VmStatus[] {
  const found: VmStatus[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim().startsWith("{")) continue;
    try {
      const value = JSON.parse(line) as VmStatus;
      // A VM's name alone, also where a host name was written (<name>.<zone>.c.<project>.internal).
      if (typeof value.vm === "string" && typeof value.phase === "string") found.push({ ...value, vm: value.vm.split(".")[0] });
    } catch {
      // Not a status.
    }
  }
  return found;
}

/** A batch as it was started, kept in the bucket (batch.json): enough to start one of its runs again. */
export interface BatchRecord {
  batch: string;
  createdAt: string;
  spot: boolean;
  settings: Pick<CloudSettings, "project" | "zone" | "bucket" | "machineType">;
  jobs: Job[];
}

export type RunState = "starting" | "running" | "done" | "failed" | "preempted" | "shutdown" | "gone" | "unstarted" | "held";

export interface RunRow {
  vm: string;
  bot: string;
  state: RunState;
  /** Whether its VM still exists, and Compute Engine's word for it. */
  instance: string | null;
  status: VmStatus | null;
  /** seed2: the seed of the run's world when its job names it. */
  seed?: string | null;
}

/**
 * Each run of a batch with what is known of it: its own status from the bucket and whether its VM exists.
 * `gone`: it said it was starting or running, and its VM is no more (killed with no time to say so).
 * `unstarted`: its VM never said anything.
 */
export function batchRows(record: Pick<BatchRecord, "jobs">, statuses: readonly VmStatus[], instances: ReadonlyMap<string, string>): RunRow[] {
  const byVm = new Map(statuses.map((s) => [s.vm, s]));
  return record.jobs.map((job) => {
    const status = byVm.get(job.vm) ?? null;
    const instance = instances.get(job.vm) ?? null;
    let state: RunState;
    // hold1: a held run has no VM and said nothing: it is not one whose start failed, and `again` leaves it.
    if (!status) state = instance ? "starting" : job.held === true ? "held" : "unstarted";
    else if ((status.phase === "starting" || status.phase === "running") && !instance) state = "gone";
    else state = status.phase;
    // biome2: the world played where the VM says it (a new one after a spawn thrown away), else the job's.
    return { vm: job.vm, bot: job.bot, state, instance, status, seed: (typeof status?.seed === "string" && status.seed !== "" ? status.seed : null) ?? job.env.EVAL_WORLD_SEED ?? null };
  });
}

/**
 * hold1: a run's number in its batch: its place among the batch's runs as they were named (the number in its
 * VM's name; a later try has its first try's), or null for a VM that is not the batch's. Read from the batch,
 * not from the name: a batch's name and a bot's may hold digits and dashes of their own.
 */
export function runNumber(record: Pick<BatchRecord, "jobs">, vm: string): number | null {
  const firsts = record.jobs.filter((job) => tryOf(job.vm).again === 1).map((job) => job.vm);
  const at = firsts.indexOf(tryOf(vm).base);
  return at < 0 ? null : at + 1;
}

/** hold1: "6,14" or "1-3,9" as run numbers of a batch of `count` runs; a refusal in words for anything else. */
export function runNumbers(text: string, count: number): { numbers: number[] } | { refusal: string } {
  const numbers = new Set<number>();
  for (const part of text.split(",").map((p) => p.trim()).filter((p) => p)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part);
    if (!m) return { refusal: `run numbers are given as "6,14" or "1-3", got "${part}"` };
    const from = Number(m[1]);
    const to = m[2] === undefined ? from : Number(m[2]);
    if (from < 1 || to < from || to > count) return { refusal: `the batch's runs are numbered 1 to ${count}, got "${part}"` };
    for (let n = from; n <= to; n++) numbers.add(n);
  }
  if (numbers.size === 0) return { refusal: "no run number named" };
  return { numbers: [...numbers].sort((a, b) => a - b) };
}

/** The try a VM's name says ("...-r3" → 3), and the name without it. */
export function tryOf(vm: string): { base: string; again: number } {
  const m = /^(.*)-r(\d+)$/.exec(vm);
  return m ? { base: m[1], again: Number(m[2]) } : { base: vm, again: 1 };
}

/**
 * The runs of a batch to start again: the newest try of each run when its VM was taken away or went down
 * before the run was over. A run that ended (done, or failed by itself) is not started again: it had its run.
 */
export function runsToStartAgain(rows: readonly RunRow[]): RunRow[] {
  const newest = new Map<string, RunRow>();
  for (const row of rows) {
    const { base, again } = tryOf(row.vm);
    const have = newest.get(base);
    if (!have || tryOf(have.vm).again < again) newest.set(base, row);
  }
  return [...newest.values()].filter((row) => row.state === "preempted" || row.state === "shutdown" || row.state === "gone" || row.state === "unstarted");
}

/**
 * The job of a run's next try: the same run on a VM of a new name, its data beside the earlier try's. biome2: in
 * the world the earlier try played where it said one (`played`, its status's seed): that world is played again as
 * it is, so no spawn check.
 */
export function nextTry(settings: Pick<CloudSettings, "bucket">, job: Job, played: string | null = null): Job {
  const { base, again } = tryOf(job.vm);
  const vm = `${base}-r${again + 1}`;
  if (played === null || played === "") return { ...job, vm, dest: destUrl(settings, job.batch, vm) };
  const { [SPAWN_CHECK]: _check, ...env } = job.env;
  return { ...job, vm, dest: destUrl(settings, job.batch, vm), env: { ...env, EVAL_WORLD_SEED: played } };
}

/**
 * keep1: the next runs of a batch that is kept going. The owner, 2026-12-13: "when one is done or over the
 * limit, a new run should start there right after the data is saved, with exactly the same settings, so that
 * practically all 24 are running all the time", and "but a new run should always have a new world".
 * The batch's runs numbered on (25, 26, ... after 24), each the job of one of the runs the batch was started
 * with, in turn (run 25 is run 1's, 26 run 2's): the bot, its profile, the code, the scenario, the time limit
 * and the settings. Each on a VM of its own and in a new world: a seed drawn here where that job names one
 * (else its VM draws one). A run that lost its VM before its end is `again`'s, in its own world, as before.
 */
export function moreRuns(settings: Pick<CloudSettings, "bucket">, record: Pick<BatchRecord, "batch" | "jobs">, count: number, draw: () => string): Job[] {
  const firsts = record.jobs.filter((job) => tryOf(job.vm).again === 1);
  const started = firsts.filter((job) => job.like === undefined);
  if (started.length === 0) return [];
  return Array.from({ length: count }, (_, i) => {
    const n = firsts.length + i + 1;
    const like = started[(n - 1) % started.length];
    const vm = vmName(record.batch, n, like.bot);
    const { held: _held, ...rest } = like;
    const env = like.env.EVAL_WORLD_SEED !== undefined ? { ...like.env, EVAL_WORLD_SEED: draw() } : { ...like.env };
    return { ...rest, vm, dest: destUrl(settings, record.batch, vm), env, like: like.vm };
  });
}

/** The runs of a batch whose VMs can go: the run is over and the VM is still there. */
export function vmsToSweep(rows: readonly RunRow[]): string[] {
  return rows.filter((row) => row.instance !== null && (row.state === "done" || row.state === "failed" || row.instance === "TERMINATED")).map((row) => row.vm);
}

/** One line of `status` for a run. */
export function rowLine(row: RunRow): string {
  const s = row.status;
  const time = s?.seconds !== null && s?.seconds !== undefined ? ` after ${(s.seconds / 60).toFixed(0)} min` : "";
  const what = s?.outcome ? `${s.outcome}${time}${s.detail ? ` (${s.detail})` : ""}` : (s?.note ?? "");
  return `  ${row.vm.padEnd(34)} ${row.bot.padEnd(12)} ${row.state.padEnd(10)} ${(row.instance ?? "no VM").padEnd(11)} ${row.seed ? `seed ${row.seed}  ` : ""}${what}`.trimEnd();
}

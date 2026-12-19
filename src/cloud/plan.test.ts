// cloud1: what `npm run cloud` decides before it calls anything (plan.ts): names, a VM's job, the
// arguments of Google's CLI, the key file's check, a batch's state.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  BATCH_LABEL,
  DEFAULT_HOURS,
  END_ROOM_SECONDS,
  START_ROOM_SECONDS,
  batchName,
  batchRefusal,
  batchRows,
  botRefusal,
  builderArgs,
  cloudSettings,
  createArgs,
  destUrl,
  extraRefusal,
  hoursOf,
  jobOf,
  keyFileProblems,
  limitSeconds,
  maxRunSeconds,
  moreRuns,
  nextTry,
  parseStatuses,
  readKeyFile,
  regionOf,
  rowLine,
  runNumber,
  runNumbers,
  runEnv,
  runSeconds,
  runsToStartAgain,
  tryOf,
  vmName,
  vmsToSweep,
  type RunPlan,
  dealSeeds,
  seedsOf,
  coresOf,
  quotaShortfalls,
  seedRefusal,
  type VmStatus,
  SPAWN_CHECK
} from "./plan";

const SETTINGS = cloudSettings({}, { project: "my-project", zone: "europe-west4-a" }, "/home/ada");
const PLAN: RunPlan = { scenario: "z1-dragon-from-nothing", agent: "brain", budgetSeconds: 36000, hours: 5, record: true, personality: true, check: false, seed: null, extra: {} };

test("cloud1: the settings follow the project unless CLOUD_* says otherwise", () => {
  assert.deepEqual(SETTINGS, {
    project: "my-project",
    zone: "europe-west4-a",
    bucket: "my-project-runs",
    serviceAccount: "run-vm@my-project.iam.gserviceaccount.com",
    machineType: "e2-custom-4-8192",
    diskGb: 20,
    imageFamily: "voxelborne-run",
    tag: "run-vm",
    // The key file is a file of this PC: its path is joined as this PC writes paths (Windows: backslashes).
    keyFile: path.join("/home/ada", ".config", "voxelborne", "run.env")
  });
  const own = cloudSettings({ CLOUD_PROJECT: "mine", CLOUD_BUCKET: "gs://my-bucket/", CLOUD_MACHINE: "n2-custom-4-8192", CLOUD_KEY_FILE: "~/keys/run.env", CLOUD_DISK_GB: "50" }, { project: "other" }, "/home/ada");
  assert.deepEqual([own.project, own.bucket, own.machineType, own.keyFile, own.diskGb, own.zone], ["mine", "my-bucket", "n2-custom-4-8192", path.join("/home/ada", "keys/run.env"), 50, "europe-west4-a"]);
  assert.throws(() => cloudSettings({}, {}), /no project/);
  assert.throws(() => cloudSettings({ CLOUD_DISK_GB: "big" }, { project: "p" }), /CLOUD_DISK_GB/);
  assert.equal(regionOf("europe-west4-a"), "europe-west4");
});

test("cloud1: a batch's and a VM's name are ones Compute Engine takes", () => {
  assert.equal(batchName(new Date("2026-12-08T03:14:00Z")), "r1208-0314");
  assert.equal(batchRefusal("r1208-0314"), null);
  assert.equal(batchRefusal("dragon-night"), null);
  for (const bad of ["", "1208", "Dragon", "a_b", "x-", "a".repeat(25)]) assert.ok(batchRefusal(bad) !== null, bad);
  assert.equal(botRefusal("Clara"), null);
  assert.equal(botRefusal("Mr_Bob2"), null);
  for (const bad of ["", "has space", "seventeen_letters_", "é"]) assert.ok(botRefusal(bad) !== null, bad);
  assert.equal(vmName("r1208-0314", 3, "Mr_Bob"), "vb-r1208-0314-03-mr-bob");
  assert.equal(vmName("r1208-0314", 3, "Clara", 2), "vb-r1208-0314-03-clara-r2");
  assert.equal(vmName("b", 1, "___"), "vb-b-01-bot");
  // The longest name there can be fits Compute Engine's 63 characters.
  const longest = vmName("a".repeat(24), 100, "A".repeat(16), 10);
  assert.ok(longest.length <= 63 && /^[a-z]([-a-z0-9]*[a-z0-9])?$/.test(longest), longest);
});

test("cloud1: a run has five hours unless told otherwise, never more than its scenario's budget; the VM's own limits have room for the start and the end", () => {
  assert.equal(hoursOf(undefined, {}), DEFAULT_HOURS);
  assert.equal(DEFAULT_HOURS, 5);
  assert.equal(hoursOf(undefined, { CLOUD_HOURS: "8" }), 8);
  assert.equal(hoursOf("2.5", { CLOUD_HOURS: "8" }), 2.5, "the flag wins");
  assert.throws(() => hoursOf("0", {}), /--hours takes/);
  assert.throws(() => hoursOf(undefined, { CLOUD_HOURS: "a day" }), /CLOUD_HOURS takes/);
  assert.equal(runSeconds(PLAN), 5 * 3600);
  assert.equal(runSeconds({ ...PLAN, hours: 12 }), 36000, "the scenario's own budget is the most");
  assert.equal(runSeconds({ budgetSeconds: 1500, hours: 5 }), 1500);
  assert.equal(limitSeconds(PLAN), 5 * 3600 + START_ROOM_SECONDS);
  assert.equal(maxRunSeconds(limitSeconds(PLAN)), 5 * 3600 + START_ROOM_SECONDS + END_ROOM_SECONDS);
  // The eval is told the limit only when it is tighter than the scenario's.
  assert.equal(runEnv(PLAN, "Clara").EVAL_MAX_SECONDS, "18000");
  assert.equal(runEnv({ ...PLAN, hours: 10 }, "Clara").EVAL_MAX_SECONDS, undefined);
});

test("cloud1: a job says the run, its place in the bucket and its settings, and holds no secret", () => {
  const job = jobOf(SETTINGS, PLAN, { batch: "r1208-0314", vm: "vb-r1208-0314-01-clara", bot: "Clara", commit: "abc123def456", profile: null });
  assert.deepEqual(job, {
    batch: "r1208-0314",
    vm: "vb-r1208-0314-01-clara",
    bot: "Clara",
    scenario: "z1-dragon-from-nothing",
    agent: "brain",
    code: "gs://my-project-runs/code/abc123def456.tar.gz",
    commit: "abc123def456",
    dest: "gs://my-project-runs/runs/r1208-0314/vb-r1208-0314-01-clara",
    limitSeconds: 19800,
    check: false,
    world: false,
    env: { EVAL_BOT_USERNAME: "Clara", EVAL_KEEP_WORLDS: "all", EVAL_MAX_SECONDS: "18000", EVAL_RECORD: "players", BRAIN_PERSONALITY: "on", BRAIN_CHAT: "on" },
    profile: null
  });
  assert.deepEqual(runEnv({ ...PLAN, hours: 10, record: true, personality: false, extra: { BRAIN_MODEL: "some-model" } }, "EvalBot"), { EVAL_BOT_USERNAME: "EvalBot", EVAL_KEEP_WORLDS: "all", EVAL_RECORD: "players", BRAIN_MODEL: "some-model" });
  assert.deepEqual(runEnv({ ...PLAN, hours: 10, record: false, personality: false }, "EvalBot"), { EVAL_BOT_USERNAME: "EvalBot", EVAL_KEEP_WORLDS: "all" });
  assert.equal(jobOf(SETTINGS, { ...PLAN, world: true }, { batch: "b", vm: "vb-b-01-clara", bot: "Clara", commit: "abc", profile: null }).world, true, "world1: the world goes to the bucket only when asked");
  assert.equal(extraRefusal("BRAIN_MODEL"), null);
  assert.equal(extraRefusal("PIPELINE_MAX_TOKENS_OUT"), null);
  for (const secret of ["OPENAI_API_KEY", "RCON_PASSWORD", "SOME_TOKEN", "X_SECRET"]) assert.match(extraRefusal(secret) ?? "", /looks like a secret/);
  assert.match(extraRefusal("lower") ?? "", /name in capitals/);
});

test("cloud1: a run's VM is a Spot VM from the project's image that Google deletes at its time limit; no key is in its arguments", () => {
  const job = jobOf(SETTINGS, PLAN, { batch: "b1", vm: "vb-b1-01-clara", bot: "Clara", commit: "abc", profile: null });
  const args = createArgs(SETTINGS, job, "/tmp/job.json", { spot: true });
  assert.deepEqual(args.slice(0, 4), ["compute", "instances", "create", "vb-b1-01-clara"]);
  for (const want of [
    "--project=my-project",
    "--zone=europe-west4-a",
    "--machine-type=e2-custom-4-8192",
    "--provisioning-model=SPOT",
    "--instance-termination-action=DELETE",
    `--max-run-duration=${19800 + END_ROOM_SECONDS}s`,
    "--image-family=voxelborne-run",
    "--image-project=my-project",
    "--boot-disk-size=20GB",
    "--boot-disk-type=pd-balanced",
    "--tags=run-vm",
    "--service-account=run-vm@my-project.iam.gserviceaccount.com",
    `--labels=${BATCH_LABEL}=b1`,
    "--metadata-from-file=voxelborne-job=/tmp/job.json"
  ]) {
    assert.ok(args.includes(want), want);
  }
  assert.ok(!createArgs(SETTINGS, job, "/tmp/job.json", { spot: false }).includes("--provisioning-model=SPOT"));
  assert.ok(!args.some((a) => /run\.env|KEY|PASSWORD/.test(a)), "the key file is copied over SSH, never named to Compute Engine");
  const builder = builderArgs(SETTINGS, "vb-image-builder");
  assert.ok(builder.includes("--image-family=ubuntu-2404-lts-amd64") && builder.includes("--max-run-duration=2h") && !builder.includes("--provisioning-model=SPOT"));
});

test("cloud1: the key file is read for its names only, and a run is refused without the EULA or the provider's key", () => {
  const key = readKeyFile(["# a comment", "MC_EULA=TRUE", "BRAIN_PROVIDER=anthropic", 'ANTHROPIC_API_KEY="sk-something"', "OPENAI_API_KEY=", "export BRAIN_MODEL=some-model", ""].join("\n"));
  assert.deepEqual(key, { names: ["MC_EULA", "BRAIN_PROVIDER", "ANTHROPIC_API_KEY", "BRAIN_MODEL"], eula: true, provider: "anthropic" });
  assert.ok(!JSON.stringify(key).includes("sk-something"), "no value leaves the file");
  assert.deepEqual(keyFileProblems(key, { model: true }), []);
  const empty = readKeyFile("MC_EULA=\nOPENAI_API_KEY=\n");
  assert.equal(keyFileProblems(empty, { model: true }).length, 2);
  assert.match(keyFileProblems(empty, { model: true })[0], /MC_EULA=TRUE is missing/);
  assert.match(keyFileProblems(empty, { model: true })[1], /OPENAI_API_KEY is missing/);
  assert.deepEqual(keyFileProblems(readKeyFile("MC_EULA=true\n"), { model: false }), [], "a run that asks no model needs no key");
  assert.deepEqual(keyFileProblems(readKeyFile("MC_EULA=TRUE\nBRAIN_PROVIDER=compatible\n"), { model: true }), [], "a server of one's own may take no key");
  assert.match(keyFileProblems(readKeyFile("MC_EULA=TRUE\nBRAIN_PROVIDER=mine\n"), { model: true })[0], /no key is set for the provider mine/);
  // The example in the repository is a file that will not do until it is filled in.
  const example = readKeyFile(fs.readFileSync(path.resolve(__dirname, "..", "..", "cloud", "run.env.example"), "utf8"));
  assert.equal(example.eula, false);
  assert.ok(!example.names.some((n) => /KEY$/.test(n)), "the example holds no key");
});

function status(vm: string, phase: VmStatus["phase"], more: Partial<VmStatus> = {}): VmStatus {
  return { vm, batch: "b1", bot: "Clara", scenario: "z1-dragon-from-nothing", agent: "brain", commit: "abc", phase, at: "2026-12-08T04:00:00Z", startedAt: "2026-12-08T03:00:00Z", outcome: null, detail: null, seconds: null, note: "", ...more };
}

test("cloud1: a batch's runs are told apart: over, taken away, gone without a word, never started; only lost runs are started again", () => {
  const jobs = ["vb-b1-01-a", "vb-b1-02-b", "vb-b1-03-c", "vb-b1-04-d", "vb-b1-05-e", "vb-b1-06-f"].map((vm) => jobOf(SETTINGS, PLAN, { batch: "b1", vm, bot: "Clara", commit: "abc", profile: null }));
  const text = [status("vb-b1-01-a", "done", { outcome: "success", seconds: 14000 }), status("vb-b1-02-b", "preempted"), status("vb-b1-03-c", "running"), status("vb-b1-04-d", "running"), status("vb-b1-06-f", "done", { outcome: "death", seconds: 600, detail: "died" })]
    .map((s) => JSON.stringify(s))
    .join("\n");
  const statuses = parseStatuses(`${text}\nnot json\n`);
  assert.equal(statuses.length, 5);
  assert.equal(parseStatuses(JSON.stringify(status("vb-b1-01-a.europe-west4-a.c.my-project.internal", "running")))[0].vm, "vb-b1-01-a", "a host name is read as the VM's name");
  const rows = batchRows({ jobs }, statuses, new Map([["vb-b1-03-c", "RUNNING"], ["vb-b1-06-f", "RUNNING"]]));
  assert.deepEqual(rows.map((r) => r.state), ["done", "preempted", "running", "gone", "unstarted", "done"]);
  assert.deepEqual(runsToStartAgain(rows).map((r) => r.vm), ["vb-b1-02-b", "vb-b1-04-d", "vb-b1-05-e"]);
  assert.deepEqual(vmsToSweep(rows), ["vb-b1-06-f"], "a VM whose run is over and that is still there");

  // A second try stands for its run: one that is running is not started a third time, one that was taken again is.
  const second = nextTry(SETTINGS, jobs[1]);
  assert.deepEqual([second.vm, second.dest], ["vb-b1-02-b-r2", destUrl(SETTINGS, "b1", "vb-b1-02-b-r2")]);
  assert.deepEqual(tryOf("vb-b1-02-b-r2"), { base: "vb-b1-02-b", again: 2 });
  assert.equal(nextTry(SETTINGS, second).vm, "vb-b1-02-b-r3");
  const withSecond = batchRows({ jobs: [...jobs.slice(0, 2), second] }, [status("vb-b1-01-a", "done"), status("vb-b1-02-b", "preempted"), status("vb-b1-02-b-r2", "running")], new Map([["vb-b1-02-b-r2", "RUNNING"]]));
  assert.deepEqual(runsToStartAgain(withSecond), []);
  const takenAgain = batchRows({ jobs: [...jobs.slice(0, 2), second] }, [status("vb-b1-02-b", "preempted"), status("vb-b1-02-b-r2", "preempted")], new Map());
  assert.deepEqual(runsToStartAgain(takenAgain).map((r) => r.vm), ["vb-b1-01-a", "vb-b1-02-b-r2"]);
});

test("seed1: --seed names the world of every run of a batch; a seed is a whole number", () => {
  assert.equal(runEnv(PLAN, "Clara").EVAL_WORLD_SEED, undefined, "unset: each run's seed is drawn on its VM");
  assert.equal(runEnv({ ...PLAN, seed: "-7408924643170951581" }, "Clara").EVAL_WORLD_SEED, "-7408924643170951581");
  assert.equal(runEnv({ ...PLAN, seed: "42" }, "Benny").EVAL_WORLD_SEED, "42", "the same for every bot");
  assert.equal(seedRefusal("-7408924643170951581"), null);
  assert.equal(seedRefusal("0"), null);
  assert.match(seedRefusal("my world") ?? "", /--seed takes a world seed in digits/);
  assert.match(seedRefusal("12345678901234567890") ?? "", /--seed/);
});

test("seed1: a batch that the quotas do not hold is said before its first VM: 24 VMs of 30 GB do not fit 500 GB of SSD, of 20 GB they do", () => {
  const region = [
    { metric: "CPUS", limit: 200, usage: 0 },
    { metric: "INSTANCES", limit: 24, usage: 0 },
    { metric: "IN_USE_ADDRESSES", limit: 24, usage: 0 },
    { metric: "SSD_TOTAL_GB", limit: 500, usage: 0 }
  ];
  const project = [{ metric: "CPUS_ALL_REGIONS", limit: 96, usage: 0 }];
  const machine = { machineType: "e2-custom-4-8192" };
  assert.deepEqual(quotaShortfalls(region, project, { ...machine, diskGb: 20 }, 24), []);
  const disks = quotaShortfalls(region, project, { ...machine, diskGb: 30 }, 24);
  assert.equal(disks.length, 1);
  assert.match(disks[0], /SSD_TOTAL_GB: 24 VM\(s\) need 720 .* 500 of 500 are free \(16 VM\(s\) fit\)/);
  const many = quotaShortfalls(region, project, { ...machine, diskGb: 20 }, 25);
  assert.deepEqual(many.map((l) => l.split(":")[0]), ["INSTANCES", "IN_USE_ADDRESSES", "CPUS_ALL_REGIONS"]);
  const busy = quotaShortfalls(region.map((q) => (q.metric === "INSTANCES" ? { ...q, usage: 20 } : q)), project, { ...machine, diskGb: 20 }, 6);
  assert.match(busy[0], /INSTANCES: 6 VM\(s\) need 6 .* 4 of 24 are free \(4 VM\(s\) fit\)/, "what runs already counts");
  assert.deepEqual(quotaShortfalls([], [], { ...machine, diskGb: 20 }, 100), [], "a quota that is not told is not held against the batch");
  assert.equal(coresOf("e2-custom-4-8192"), 4);
  assert.equal(coresOf("n2-standard-8"), 8);
  assert.equal(coresOf("f1-micro"), null);
});

test("seed2: each run of a batch has a seed of its own, written into its job; a later batch plays the same worlds again, run by run", () => {
  let n = 100;
  const draw = (): string => String(n++);
  const first = dealSeeds(3, { one: null, of: null, draw });
  assert.deepEqual(first, { seeds: ["100", "101", "102"] }, "a new seed for each run");
  const twice = [7, 7, 8];
  assert.deepEqual(dealSeeds(2, { one: null, of: null, draw: () => String(twice.shift()) }), { seeds: ["7", "8"] }, "never one world twice in a batch of new worlds");

  // The first batch as it is in the bucket: three runs of Clara, the second started again after its VM was taken away.
  const seeds = (first as { seeds: string[] }).seeds;
  const jobs = seeds.map((seed, i) => jobOf(SETTINGS, { ...PLAN, seed }, { batch: "p1", vm: `vb-p1-0${i + 1}-clara`, bot: "Clara", commit: "abc", profile: null }));
  const record = { jobs: [...jobs, nextTry(SETTINGS, jobs[1])] };
  assert.equal(record.jobs[3].env.EVAL_WORLD_SEED, "101", "a run started again plays its first try's world");
  assert.deepEqual(seedsOf(record), ["100", "101", "102"], "the runs' seeds in the order they were named, a second try not counted twice");

  assert.deepEqual(dealSeeds(3, { one: null, of: { batch: "p1", seeds: seedsOf(record) }, draw }), { seeds: ["100", "101", "102"] }, "Benny's batch: the same worlds, run by run");
  assert.deepEqual(dealSeeds(2, { one: null, of: { batch: "p1", seeds: seedsOf(record) }, draw }), { seeds: ["100", "101"] }, "fewer runs: the first worlds");
  const more = dealSeeds(4, { one: null, of: { batch: "p1", seeds: seedsOf(record) }, draw });
  assert.match("refusal" in more ? more.refusal : "", /Batch p1 has 3 world\(s\) and this batch 4 run\(s\)/);
  assert.deepEqual(dealSeeds(3, { one: "42", of: null, draw }), { seeds: ["42", "42", "42"] }, "--seed: one world for all");
  const both = dealSeeds(3, { one: "42", of: { batch: "p1", seeds: ["1"] }, draw });
  assert.match("refusal" in both ? both.refusal : "", /--seed and --seeds-of/);

  // A batch of before seed2: its VMs drew their own seeds, and its jobs name none.
  const old = { jobs: [jobOf(SETTINGS, PLAN, { batch: "m1", vm: "vb-m1-01-benny", bot: "Benny", commit: "abc", profile: null })] };
  assert.deepEqual(seedsOf(old), [null]);
  const none = dealSeeds(1, { one: null, of: { batch: "m1", seeds: seedsOf(old) }, draw });
  assert.match("refusal" in none ? none.refusal : "", /Batch m1 names no seed for its runs .* run-01\.world\.json/);

  const rows = batchRows(record, [], new Map());
  assert.equal(rows[2].seed, "102");
  assert.match(rowLine(rows[2]), /vb-p1-03-clara .* seed 102/);
});

test("hold1: a run held back is no run whose start failed: again leaves it, and its number is its VM's", () => {
  const jobs = [1, 2, 3].map((n) => ({ ...jobOf(SETTINGS, PLAN, { batch: "benny1", vm: `vb-benny1-0${n}-benny`, bot: "Benny", commit: "abc", profile: null }), ...(n === 2 ? { held: true } : {}) }));
  const rows = batchRows({ jobs }, [], new Map([["vb-benny1-01-benny", "RUNNING"]]));
  assert.deepEqual(rows.map((r) => r.state), ["starting", "held", "unstarted"]);
  assert.deepEqual(runsToStartAgain(rows).map((r) => r.vm), ["vb-benny1-03-benny"], "only the run whose start failed");
  const record = { jobs: [...jobs, nextTry(SETTINGS, jobs[2])] };
  assert.equal(runNumber(record, "vb-benny1-02-benny"), 2);
  assert.equal(runNumber(record, "vb-benny1-03-benny-r2"), 3, "a later try has its run's number");
  assert.equal(runNumber(record, "vb-other-01-benny"), null);
  assert.deepEqual(runNumbers("6,14", 24), { numbers: [6, 14] });
  assert.deepEqual(runNumbers("1-3, 9", 24), { numbers: [1, 2, 3, 9] });
  assert.match((runNumbers("25", 24) as { refusal: string }).refusal, /numbered 1 to 24/);
  assert.match((runNumbers("six", 24) as { refusal: string }).refusal, /given as/);
  assert.match((runNumbers("", 24) as { refusal: string }).refusal, /no run number/);
});

test("keep1: more runs of a batch are numbered on, each as one of its first runs in turn, in a new world", () => {
  const firsts = ["Toby", "Toby", "Clara"].map((bot, i) => ({
    ...jobOf(SETTINGS, { ...PLAN, hours: 3, seed: `${100 + i}` }, { batch: "k1", vm: vmName("k1", i + 1, bot), bot, commit: "abc", profile: `# ${bot}` }),
    ...(i === 2 ? { held: true } : {})
  }));
  const record = { batch: "k1", jobs: [...firsts, nextTry(SETTINGS, firsts[0])] };
  let drawn = 0;
  const draw = (): string => `${900 + drawn++}`;
  const more = moreRuns(SETTINGS, record, 4, draw);
  assert.deepEqual(more.map((j) => j.vm), ["vb-k1-04-toby", "vb-k1-05-toby", "vb-k1-06-clara", "vb-k1-07-toby"], "numbered after the first tries; a later try is no run of its own");
  assert.deepEqual(more.map((j) => j.like), ["vb-k1-01-toby", "vb-k1-02-toby", "vb-k1-03-clara", "vb-k1-01-toby"]);
  assert.deepEqual(more.map((j) => j.env.EVAL_WORLD_SEED), ["900", "901", "902", "903"], "a new world each");
  for (const job of more) {
    const like = firsts.find((f) => f.vm === job.like);
    assert.ok(like);
    assert.equal(job.dest, destUrl(SETTINGS, "k1", job.vm));
    assert.equal(job.held, undefined, "started at once, whatever its first run was");
    assert.deepEqual({ ...job.env, EVAL_WORLD_SEED: "" }, { ...like.env, EVAL_WORLD_SEED: "" }, "the settings are its first run's");
    assert.deepEqual([job.bot, job.profile, job.commit, job.code, job.scenario, job.agent, job.limitSeconds, job.check], [like.bot, like.profile, like.commit, like.code, like.scenario, like.agent, like.limitSeconds, like.check]);
  }
  // A batch that was kept going before: its added runs are numbered on and take the first runs' settings in turn still.
  const later = moreRuns(SETTINGS, { batch: "k1", jobs: [...record.jobs, ...more] }, 2, draw);
  assert.deepEqual(later.map((j) => [j.vm, j.like]), [["vb-k1-08-toby", "vb-k1-02-toby"], ["vb-k1-09-clara", "vb-k1-03-clara"]]);
  assert.equal(runNumber({ jobs: [...record.jobs, ...more, ...later] }, "vb-k1-09-clara"), 9);
  // A run whose job named no seed (its VM drew one) gets none here either: its VM draws a new one.
  const old = { batch: "m1", jobs: [jobOf(SETTINGS, PLAN, { batch: "m1", vm: "vb-m1-01-benny", bot: "Benny", commit: "abc", profile: null })] };
  assert.equal(moreRuns(SETTINGS, old, 1, draw)[0].env.EVAL_WORLD_SEED, undefined);
  assert.deepEqual(moreRuns(SETTINGS, { batch: "e", jobs: [] }, 2, draw), []);
});

test("biome2: a drawn world's spawn is judged on the VM; status, again and --seeds-of go by the world the run played", () => {
  assert.equal(SPAWN_CHECK, "EVAL_SPAWN_CHECK", "the eval's switch (src/eval/spawnBiomes.ts)");
  assert.equal(runEnv({ ...PLAN, seed: "100", spawnCheck: true }, "Toby")[SPAWN_CHECK], "on");
  assert.equal(runEnv({ ...PLAN, seed: "100" }, "Toby")[SPAWN_CHECK], undefined, "a plan of before, or one with a world named");

  const jobs = ["100", "101", "102"].map((seed, i) => jobOf(SETTINGS, { ...PLAN, seed, spawnCheck: true }, { batch: "b2", vm: `vb-b2-0${i + 1}-toby`, bot: "Toby", commit: "abc", profile: null }));
  // Run 1 played its world; run 2 threw its world away and played 555, then its VM was taken away; run 3 is not that far yet.
  const at = "2026-12-15T12:00:00Z";
  const status = (vm: string, phase: VmStatus["phase"], seed?: string | null): VmStatus => ({ vm, batch: "b2", bot: "Toby", scenario: PLAN.scenario, agent: PLAN.agent, commit: "abc", phase, at, startedAt: at, outcome: null, detail: null, seconds: null, note: "", ...(seed !== undefined ? { seed } : {}) });
  const statuses = parseStatuses([JSON.stringify(status("vb-b2-01-toby", "running", "100")), JSON.stringify(status("vb-b2-02-toby", "preempted", "555")), JSON.stringify(status("vb-b2-03-toby", "starting", null))].join("\n"));
  assert.equal(statuses[1].seed, "555");
  const rows = batchRows({ jobs }, statuses, new Map([["vb-b2-01-toby", "RUNNING"], ["vb-b2-03-toby", "RUNNING"]]));
  assert.deepEqual(rows.map((r) => r.seed), ["100", "555", "102"], "the world played where the VM said one, else the job's");
  assert.match(rowLine(rows[1]), /vb-b2-02-toby .* seed 555/);

  // again: the lost run in the world it played, as it is (no check: that world was taken already).
  const second = nextTry(SETTINGS, jobs[1], rows[1].status?.seed ?? null);
  assert.equal(second.vm, "vb-b2-02-toby-r2");
  assert.equal(second.env.EVAL_WORLD_SEED, "555");
  assert.equal(second.env[SPAWN_CHECK], undefined);
  // A try that said no world (lost before its spawn was judged) goes again as it was: its job's seed, judged.
  const third = nextTry(SETTINGS, jobs[2], null);
  assert.deepEqual([third.env.EVAL_WORLD_SEED, third.env[SPAWN_CHECK]], ["102", "on"]);

  // --seeds-of: the worlds played, the newest try's word first; a run that said none keeps its job's seed.
  const record = { jobs: [...jobs, second] };
  assert.deepEqual(seedsOf(record, [...statuses, status("vb-b2-02-toby-r2", "done", "555")]), ["100", "555", "102"]);
  assert.deepEqual(seedsOf(record), ["100", "101", "102"], "without statuses, the jobs' seeds as before");
  assert.deepEqual(seedsOf(record, [status("vb-b2-01-toby", "done", ""), status("vb-b2-01-toby-r3", "done", "777"), status("vb-b2-01-toby-r2", "done", "666")]), ["777", "101", "102"], "the newest try that says one");
});

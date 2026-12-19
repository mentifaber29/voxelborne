# Round cloud1: runs in the cloud, one VM per run

The owner, 2026-12-08, after reading [`docs/plans/cloud-runs.md`](../plans/cloud-runs.md) with the
accounts prepared and nothing built:

> yes, I want to build it all to the end now, with a start script etc. the agent can just run as a
> normal node process on the VM, since the VM is already the sandbox.

and what it is for: on each VM a Minecraft server with one agent, whole runs to the End "like
eval runs but with personality", recorded with ServerReplay, and all of a run's data in the
bucket by itself: after its time limit, at its end, or when the Spot VM is shut down; with the
trace, from which the dashboard's overlay is made for the later videos.

The recording itself is round rec1 ([`rec1.md`](rec1.md)); this round is everything around it.

## The shape

```text
  the PC (npm run cloud, src/cloud)                       a run's VM (cloud/vm)
  ---------------------------------                       ---------------------
  git archive HEAD  ->  gs://<bucket>/code/<commit>.tar.gz
  instances create (Spot, the project's image,
    the job as metadata, --max-run-duration)   ---------> boots
  ssh: the key file, cloud/vm/start.sh         ---------> start.sh (root): the key to /etc/voxelborne,
                                                           the code from the bucket, run.sh as a unit
                                                          run.sh (runner): npm run eval ... --out runs/cloud
                                                            the eval makes the server (Docker) and a new
                                                            world, the agent is a process beside it
  status / again / fetch / sweep   <--- gs://<bucket>/runs/<batch>/<vm>/ <--- every minute, and at the end
```

- **The image** (`npm run cloud -- image`, `cloud/vm/setup-image.sh`): Ubuntu 24.04 with Docker and
  compose, Node 22 from nodejs.org (checked against the release's sums), `jq`, `zstd`, the user
  `runner` in Docker's group, the server's image pulled, the project's packages installed once
  (a run whose `package-lock.json` is the same skips `npm ci`), Ubuntu's own updates off. It holds
  no key, no `.env`, no world, and no code that a run uses: the family is `voxelborne-run`, the two
  newest images stay.
- **The code** of a run is the commit the PC is at, as `git archive` (so
  `src/stats/archived-version.txt` names the commit in the run's record), uploaded once per
  commit. What is not committed does not run, and the command says so.
- **The key** (section 5 of the plan: no Secret Manager): the owner's file on the PC
  (`~/.config/voxelborne/run.env`, `CLOUD_KEY_FILE`; `cloud/run.env.example`) with the provider's
  key and `MC_EULA=TRUE`. `npm run cloud` reads its names only, refuses a run without the EULA or
  the provider's key, and copies the file to each VM by `gcloud compute scp` through Google's
  tunnel when the run is started. `start.sh` moves it to `/etc/voxelborne/run.env` (mode 600,
  `runner`), `run.sh` makes the checkout's `.env` from it and adds an RCON password made on the
  VM. The job in the VM's metadata holds no secret, and `--env` refuses a name that ends in `KEY`,
  `TOKEN`, `SECRET` or `PASSWORD`.
- **The run** is an eval with nothing named, so the eval makes its own server and, for a whole
  run, a new world of a random seed that the bot joins as a player does (fw1). The job sets
  `EVAL_BOT_USERNAME`, `BRAIN_PERSONALITY=on`, `BRAIN_CHAT=on` (a bot's profile is the shipped
  `profiles/<Name>.md`, or one of `--profiles <dir>`, which travels in the job), `EVAL_RECORD=players`
  with `EVAL_RECORD_PIECE=30m`, `EVAL_KEEP_WORLDS=all`. The agent is a process of the VM (the eval
  is not held to the box).
- **The bucket**, per VM under `runs/<batch>/<vm>/`: `status.json`, `run-01.jsonl`,
  `summary.json`, `eval.log`, `run-01.replay/players/<uuid>/<time>.mcpr`, `run-01.server.log`,
  `run-01.world.tar.zst` with `run-01.world.json`, `run-stats.jsonl`, `test-servers.log`; per
  batch `batch.json` (the jobs as they were started).
- **The time limit** (the owner, 2026-12-08, while the round was built: "for the time limit I want
  only 5 hours by default, too"): a run in the cloud has five hours (`DEFAULT_HOURS`;
  `--hours`, `CLOUD_HOURS`), never more than its scenario's budget. The job sets
  `EVAL_MAX_SECONDS`, and `cappedBudget` (`src/eval/stages.ts`, used by the runner) cuts the
  scenario's time to it: the run ends in order as a timeout, with its result and the trace closed.
  The scenario's stages past the limit (z1's at 8 hours) are then never reached.
- **Three ends of a VM:**
  1. *The run's own end* (success, a death, the time limit above): everything is copied, the
     world packed, `status.json` says `done` with the run's outcome. The VM then deletes itself
     (one call with its own token) if the role `voxelborneRunVmSelfDelete` exists and is bound to
     it; else it waits.
  2. *The VM's own limits*: `run.sh` ends an eval that is still there 30 minutes after the run's
     time limit (the room for the server's start), then as 1. Google deletes the VM 45 minutes
     after that (`--max-run-duration`, `--instance-termination-action=DELETE`), whatever the VM
     or the PC does.
  3. *A shutdown from outside* (the Spot VM taken away, a delete): `run.sh` is a unit of systemd
     ordered after the network and Docker, so it is told first. It writes `preempted` or
     `shutdown` into the status, copies the trace, then the recordings that are whole, and goes
     on copying until the VM is off. The world is not copied then (a server that is running has
     it), nor the piece of the recording that was being written.
- **A batch from the PC**: `status` (the bucket's statuses and which VMs exist: `gone` is a run
  that said it was running and whose VM is no more), `again` (the lost runs on VMs named `-r2`,
  with the first try's code), `fetch`, `sweep`, `delete`, `ssh`.

## What it does to the project in Google's cloud

Nothing was changed but by `npm run cloud`: an image family `voxelborne-run`, the objects under
`code/` and `runs/` in the bucket, the VMs of a batch (label `voxelborne-batch`), and SSH keys for
the login `ops` in the project's metadata (Google's CLI adds them). The role for a VM's own
deletion is made only by `npm run cloud -- setup --self-delete`.

## Tests

`src/cloud/plan.test.ts` (7): the settings; names; time limits; the job and that it holds no
secret; the VM's arguments; the key file read for names only, the example in the repository being
a file that will not do; a batch's runs told apart and which are started again.

`src/eval/cappedBudget.test.ts` (1): `EVAL_MAX_SECONDS` ends a run sooner than its scenario, never
later, and leaves the rest of the budget.

`npm run typecheck` clean; `npm test` as in [`rec1.md`](rec1.md) (the same five, none of this
round's files).

## Tried in the cloud (2026-12-08, no model: the agent `idle`, `--check`)

The key file of these runs held `MC_EULA=TRUE` alone, taken from the owner's `.env`; no model key
was on any VM.

- **The image**, twice (`voxelborne-run-20261208-0229`, then `-0251` after the fix below): about
  ten minutes each on an `e2-custom-4-8192`, 5.1 GB of the 30 GB disk used.
- **t1** (`--bots Anna,Leo --hours 0.2 --record 1m`, the code before the five hours' default, so
  the limit was the VM's own): both VMs made and started in about a minute and a half; the server
  was up and the bot in the game 50 seconds after the run's start. Every minute the trace, the
  eval's console, the server's log and each finished piece of the recording (2.2 to 2.9 MB a
  minute for a bot that stands) were in the bucket. With an idle bot the VM used 3.6 GB of 7.9
  (the server's container 2.5 GiB), load 0.3, the server's tick 10 ms.
  - Leo's VM was deleted from the PC three minutes in: three seconds later `status.json` said
    `shutdown`, six seconds later the trace was copied, and both whole pieces of the recording
    were there. The piece being written was lost.
  - `npm run cloud -- again t1` started that run on `vb-t1-02-leo-r2`, with the first try's code.
  - Anna's run was ended by the VM at 720 seconds. **Found:** the eval failed at its end with
    `EACCES: permission denied, rmdir .../server-data-test-1/.cache`: the server's container
    writes its data as user 1000 and `runner` was another user, so the world could not be moved
    nor the data deleted (Docker Desktop hides this on the PC). **Fixed** in the image: `runner`
    is user 1000 (Ubuntu's own user of that number gets another).
  - **Found:** a VM named itself by its host name (`<name>.<zone>.c.<project>.internal`) in its
    status, so `status` did not find it. **Fixed:** the instance's name from the metadata server,
    and `parseStatuses` reads a host name as the name.
- **t2** (`--hours 0.1`, the five hours' code): the run ended in order, `timeout after 360.2s`
  with `run_end` in the trace; then the same `EACCES` (the image before the fix).
- **t3** (the same on the fixed image): `timeout after 360.0s`; in the bucket `summary.json`,
  `run-01.jsonl`, `eval.log`, `run-01.server.log`, `run-01.world.tar.zst` (5.7 MB) with
  `run-01.world.json`, and seven recordings (17.4 MB), the last piece among them; `status` said
  `done ... timeout after 6 min`. The VM stayed (no role for its own deletion) and
  `npm run cloud -- sweep t3` deleted it.
- `npm run cloud -- fetch t1` copied the batch to `runs/cloud/t1`, and
  `npx tsx src/overlay/replayLive.ts runs/cloud/t1/vb-t1-01-anna/run-01.jsonl` served the
  dashboard's overlay from the fetched trace.

The batches `t1`, `t2` and `t3` are still in the bucket (about 60 MB), `m1` too (20 MB); no VM is left.

## Tried with a model (2026-12-08, batch `m1`)

The owner's word for one short run ("just start it up briefly so that the agent then runs around
for 2-3 minutes, makes llm calls"), with the key of the owner's key file and the first of the test
profiles of `cloud/profiles` (Clara professional, Benny relaxed, Nora neutral; made for the runs
that compare personalities):

`npm run cloud -- run --bots Benny --profiles cloud/profiles --hours 0.06 --record 1m --check --label m1`

- **Google took the first VM away** a minute after it was made, eight seconds into the run, while
  the server's container was starting (`compute.instances.preempted`). The status said `preempted`
  within a second, the eval's console was copied, the VM was deleted by Google. `status m1` named
  the run as lost and `again m1` started it on `vb-m1-01-benny-r2`. The first real preemption seen.
- **The second try ran to its end**: `timeout after 216.1s` in order, no death, five model calls
  (72,913 tokens in, 56,015 of them cached; 724 out; 1.3 to 3.7 s a call), three programs (wood,
  a failed craft, food). The profile travelled in the job: Benny's status lines in the game's chat
  were his ("brb gearing up for a dragon bonk lol", "oops forgot sticks, classic. now food hunt
  time").
- The server's tick beside the working agent: 9.8 ms mean, 32.8 ms the worst average, no sample
  behind; the agent's loop late by 416 ms at most in the first minute, 85 and 135 ms after. A
  minute into the run the VM used 3.6 GB of 7.9 (the server 2.4 GiB).
- A minute of a moving bot's recording is 2.7 to 3.9 MB (four pieces, 12.5 MB): about 100 MB for
  a piece of 30 minutes, about a gigabyte for five hours.
- **The VM deleted itself** 2 seconds after its status said `done` (the role
  `voxelborneRunVmSelfDelete`, made on the owner's word: the delete is the service account's own
  operation). No VM was left; nothing was swept.
- `fetch m1` copied both tries to `runs/cloud/m1`.

## Open

- **No whole run with a model was made in the cloud**: the short one above says nothing of hours
  (the Nether and the End loaded, the server's heap after hours, 8 GB). Three whole runs on the PC
  took 228 to 300 minutes to the dragon: the default of five hours ends the slowest of them just short.
- A preemption in mid-run (a trace, pieces of a recording and a world there) was only seen as a
  delete from the PC (t1), which gives 90 seconds where Google gives 30.
- More than three VMs at once were not tried.
- An eval the VM has to end from outside ends as `harness_error` with no end in its trace.
- On another Linux machine the user who runs the eval must be user 1000 too; nothing sets the
  container's user.
- Hetzner (section 4 of the plan) is not reached by any of this.

## world1: the world stays on the VM unless asked for (2026-12-08)

The owner: "I really only need the traces and maybe the logs, but not the whole VM, or rather not
the world either (I have that through the seed anyway), and of course the ServerReplay recording,
definitely". A VM never copied itself: only the run's files under `runs/cloud`. Of
those the world as the run left it is now left out unless the batch is started with `--world`
(`Job.world`, `KEEP_WORLD` in `cloud/vm/run.sh`); its seed is in `run-NN.world.json` as before, and
a world of that seed is made again by `--seed` or `--seeds-of` ([`seed1.md`](seed1.md)). What a run
did to its world (what it built, where it died) is then only in the trace and the recording.

Tried (no model, `idle`, `--check`): batch `w1` left its world unpacked for the first time, and
the whole directory went to the bucket file by file. **Found:** the copies' `--exclude` was a
pattern anchored at the path's start (`^run-NN.world/`), which `gcloud storage rsync` matches
against more than the path below the copied directory: it never matched, and no run had shown it
because a packed world's directory was removed before the copy. **Fixed:** the pattern is not
anchored (`NOT_THE_WORLD` in `run.sh`; tried against the bucket with a made-up directory). Batch
`w2` (two runs): per run the trace, `summary.json`, `eval.log`, the server's log, the three pieces
of the recording, `run-01.world.json` and `status.json`, 9 MB; no world. The unpacked world of
`w1` was removed from the bucket.

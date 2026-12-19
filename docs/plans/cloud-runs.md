# Cloud runs: one VM per run

State of 2026-12-08: **built** (round cloud1, [`../phases/cloud1.md`](../phases/cloud1.md); the
recording is round rec1). `npm run cloud` makes the image, starts a batch of runs with a VM each,
tells where they are, starts lost ones again and fetches their data; AGENTS.md, section 7, is the
short reference. Tried with runs that ask no model; no run with a model was made in the cloud yet.
This file holds what was set up in the accounts, what was measured, the decisions, and what is
still open (section 6). Where a section below says how something "is to be" done, cloud1 is how it
is done.

Marked **checked** is what was read from the account or tried; everything else is from memory and
has to be looked up before it is relied on (prices above all).

## 1. The idea

- One VM per run: the Minecraft server (Docker) and the agent on the same machine, over localhost.
  Runs do not share cores, so a measured run is not slowed by a neighbour.
- Mainly for the whole run (`z1-dragon-from-nothing`, about 5 hours), many at once.
- A VM lives for one run: created from an image, started by a script on the MacBook, its trace
  copied to a bucket while it runs, deleted at the end.
- The VM's cost is small beside the model's (about 500 model calls a run).

## 2. Google Cloud (the main way)

### What exists (checked)

| Thing | Value |
| --- | --- |
| Project | `<project>` |
| CLI | `gcloud` by Homebrew, component `beta` installed; default region `europe-west4`, zone `europe-west4-a` |
| APIs on | `compute.googleapis.com`, `storage.googleapis.com` |
| Bucket | `gs://<project>-runs`, region `europe-west4`, class Standard, private (public access prevention enforced, uniform bucket-level access) |
| Service account of the VMs | `run-vm@<project>.iam.gserviceaccount.com`, `roles/storage.objectAdmin` on that bucket only |
| Firewall | `run-vm-ssh-iap`: tcp 22 from `35.235.240.0/20` (Google's IAP tunnel) to the tag `run-vm`. `default-allow-ssh` and `default-allow-rdp` are deleted. `default-allow-icmp` and `default-allow-internal` remain. |
| Budget | A budget on the project with mails only ("notification"), all services. It warns and stops nothing. |
| Secret Manager | Not used, by decision (section 5). |

### Quotas (checked)

| Quota | Limit | Enough for |
| --- | --- | --- |
| `CPUs (all regions)` | 96 (raised from 32) | 24 VMs of 4 cores |
| `CPUs` in `europe-west4` | 200 | 50 VMs |
| In-use regional external IPv4 addresses, `europe-west4` | 24 (raised from 8) | 24 VMs |
| VM instances, `europe-west4` | 24 | 24 VMs |
| `SSD_TOTAL_GB` in `europe-west4` (balanced disks count here) | 500 | 16 VMs of 30 GB, 25 of 20 GB: the reason a VM's disk is 20 GB since seed1 |
| `PREEMPTIBLE_CPUS` | 0 | no quota of its own: Spot counts against the CPU quotas above |

- **24 VMs at once is the limit and the plan.** Three quotas meet there: all-region CPUs,
  addresses, instances. A fourth was overlooked until seed1 (2026-12-08): the balanced boot disks
  count against `SSD_TOTAL_GB`, so 24 VMs of 30 GB (720 GB) would have failed at the 17th.
  `npm run cloud -- run` now reads the quotas and refuses a batch that does not fit before its
  first VM.
- **E2 counts against `CPUs`.** `gcloud compute regions describe` shows `E2_CPUS: 24`, but the
  quota system has no E2 entry (it cannot be raised), and seven E2 VMs of 4 cores (28 cores) were
  created at once without an error. The 24 is not enforced.
- The quota is per project over all regions, so spreading over regions gains nothing.
- More than 24: raise all three together (`CPUs (all regions)`, addresses, instances) in the
  console under "IAM & Admin" → "Quotas & System Limits"; the filter takes the names above.

### The VM

| Setting | Value | Why |
| --- | --- | --- |
| Machine type | `e2-custom-4-8192` (4 vCPU, 8 GB) | A pool server holds about 3.8 GiB in Docker (`MEMORY: "2560M"`); 4 GB is too little. E2 is the cheapest series and allows this size. |
| Provisioning | Spot, `--instance-termination-action=DELETE` | A fraction of the regular price. |
| Lifetime | `--max-run-duration=8h` for a whole run | Google deletes the VM by itself, whatever the script or the MacBook does. The guard against a forgotten VM. |
| Boot disk | 20 GB, `pd-balanced` (30 GB until seed1) | 20 GB holds Docker, Node, the repository (5 GB together), a world (120 MB at most so far) and hours of recording (about 1 GB in five). The standard disk is slow at this size (the warning "under 200 GB"); the server writes much while chunks are made. A larger disk only costs more. The warning may still appear and can be ignored. |
| Image | `ubuntu-2404-lts-amd64` of `ubuntu-os-cloud` until there is an own image | x86. |
| Tag | `run-vm` | The firewall rule. |
| Service account | `run-vm@<project>.iam.gserviceaccount.com`, `--scopes=cloud-platform` | Writes to the bucket and nothing else. |

Create one (checked: the probe was created, reached and wrote to the bucket):

```bash
gcloud compute instances create probe --machine-type=e2-custom-4-8192 --provisioning-model=SPOT --instance-termination-action=DELETE --max-run-duration=1h --image-family=ubuntu-2404-lts-amd64 --image-project=ubuntu-os-cloud --boot-disk-size=30GB --boot-disk-type=pd-balanced --tags=run-vm --service-account=run-vm@<project>.iam.gserviceaccount.com --scopes=cloud-platform
```

Several at once: name them all in the one command (`t1 t2 t3 ...`).

```bash
gcloud compute ssh probe --tunnel-through-iap          # a shell on it
gcloud compute scp <file> probe:<path> --tunnel-through-iap
gcloud compute instances delete probe --quiet
gcloud compute instances list                          # empty: only the bucket costs
```

The dashboard (port 8770) is reached through the SSH tunnel only:
`gcloud compute ssh <vm> --tunnel-through-iap -- -L 8770:127.0.0.1:8770`. The game port and the
dashboard are never opened in the firewall; the servers run in offline mode.

### Costs (from memory, not looked up)

- `e2-custom-4-8192` regular about 0.11 $ an hour; as Spot about 0.03 to 0.04 $, by region.
  A 5-hour run about 0.15 to 0.20 $; 24 at once about 4 to 5 $.
- Disk: `pd-balanced` about 0.10 $ a GB and month, so 20 GB for 5 hours is about 1 cent.
- Bucket: about 0.02 $ a GB and month; traces are small. Same region as the VMs, so no transfer
  cost.
- Billed by the second. A stopped VM still costs its disk; only a deleted one costs nothing.
- Spot prices differ by region and series; look at Google's Spot price page before a large batch.

### Spot: a VM can be taken away

- Google's own figure, from memory: 5 to 15 % of a project's Spot VMs a day on average, more at
  times; newly started ones first. For a 5-hour run roughly 1 to 3 %; with 24 at once, one is hit
  every few batches. **Measured on 2026-12-08 (batch clara1, `europe-west4-a`): 27 VMs
  taken away in seven hours on 24 VMs, ten in the worst hour**: more than half of the runs were hit
  at least once, and a run that needs five hours in one piece seldom got them
  ([`docs/phases/hold1.md`](../phases/hold1.md)). The figure above does not hold there on a
  weekday.
- 30 seconds of warning: enough to write the trace out, not to save the run. An eval run cannot
  be taken up again; it is started anew.
- The loss is the model calls paid until then, not the VM's cents.
- The launch script has to tell a failed run from a VM that was taken, and start only the taken
  ones again.

### Other series, if E2 is too slow

E2 has the lowest speed per core and it varies; a Minecraft server's tick hangs on one core.
Whether it is enough shows only in a run. In `europe-west4` there is quota for:
`n2-custom-4-8192` (N2: 200 cores), `c2d-highcpu-4` (4 cores, 8 GB; C2D: 100 cores),
`t2a-standard-4` (ARM, 4 cores, 16 GB; T2A: 96 cores). All dearer than E2; all end at the 96
cores, 24 addresses and 24 instances above.

## 3. The bucket's layout (as built in cloud1)

```text
gs://<project>-runs/code/<commit>.tar.gz                 the code a run fetches (git archive of the commit)
gs://<project>-runs/runs/<batch>/batch.json              the batch's jobs as they were started
gs://<project>-runs/runs/<batch>/<vm>/                   one run:
    status.json                                           starting, running, done, failed, preempted, shutdown
    run-01.jsonl, summary.json, eval.log                  the trace (the overlay is made from it), the result, the console
    run-01.replay/players/<uuid>/<time>.mcpr              the recordings, one file a piece
    run-01.server.log                                     the Minecraft server's log
    run-01.world.tar.zst, run-01.world.json               the world as the run left it, and its seed
    run-stats.jsonl, test-servers.log                     the run's record of the statistics
gs://<project>-runs/probe/                               the test file of the setup (can go)
```

- Copied every minute while the run goes on (all but the world), so that a VM taken away leaves
  its trace and the pieces of the recording that were whole; everything at the run's end.
- Never the `.env` or the key file.
- To the MacBook: `npm run cloud -- fetch <batch>` (to `runs/cloud/<batch>`).

## 4. Hetzner (the cheaper second way)

Prepared (checked): an account with a project, the CLI `hcloud` with a context for these
runs, an SSH key of its own (`~/.ssh/<key>`), the firewall `runs` (tcp 22
only). A `cx33` was created, reached and deleted.

Prices read from the API on 2026-12-04, with VAT, by the hour:

| Type | Cores / RAM | An hour | A 5-hour run |
| --- | --- | --- | --- |
| `cx33` | 4 / 8 GB, x86 | 0.016 € | 0.08 € |
| `cax21` | 4 / 8 GB, ARM | 0.020 € | 0.10 € |
| `cx43` | 8 / 16 GB, x86 (two runs) | 0.030 € | 0.076 € a run |
| `cpx32` | 4 / 8 GB, x86 | 0.057 € in `hel1`, 0.068 € in `fsn1`/`nbg1` | 0.29 € |

- Billed by the started hour: every create is a new hour. A stopped server costs on; only a
  deleted one does not. No Spot, nothing is taken away.
- **Availability is the open point.** The API said `available: false` for `cx33`, `cax21` and
  `cx43` at every location while a `cx33` could be created shortly before. Only
  `hcloud server create` tells; a type that is sold out fails with `resource_unavailable`.
  The cheap `cx` series is often short. Whether 20 at once can be had was not tried.
- The account's server limit was not read (console → "Limits").
- ARM works: this MacBook is ARM and Docker here runs `linux/arm64`, so every run so far was on
  Linux ARM. x86 is the side not yet run.

Use: Hetzner when the cheap types can be had, Google Spot otherwise. `cpx32` is dearer than
Google Spot.

## 5. The model key

- Decision: no Secret Manager. An own key for these runs with a tight spending limit, rotated
  often.
- The key goes from the MacBook to the running VM by `gcloud compute scp` after the VM is
  created (a file outside the repository, for example `~/.config/voxelborne/run.env`), or as
  instance metadata (`--metadata-from-file`; then readable by everyone with Compute read rights
  in the project and shown in the console).
- Never in the image, the bucket or the repository. A snapshot with a key hands it to every VM
  and outlives every rotation.
- The VM is closed from outside, but it runs code the model writes, and the agent process holds
  the key. The spending limit is the protection.

## 6. Done in cloud1, and still open

Done (2026-12-08):

1. **The image**: `npm run cloud -- image` (family `voxelborne-run`; x86 only). It holds Docker,
   Node 22, the server's image and the packages, and no code that changes: a run fetches the
   commit's archive from the bucket (`code/<commit>.tar.gz`). No `.env` at all is in it.
2. **The launch script**: `npm run cloud -- run`, with `status`, `again` (a taken VM is told from
   a run that ended: `status.json` in the bucket and whether the VM exists), `fetch`, `sweep`,
   `delete`, `ssh`. The key is copied by `gcloud compute scp` to each VM (section 5's first way).
4. **Not in the box**: the owner's word, the VM is the sandbox. The agent is a process of the VM.

Open:

3. **One measured run with a model on `e2-custom-4-8192`**: does the server keep its ticks (the
   keepalive kick), does 8 GB hold with the agent beside the server, how large a bot's recording
   of hours gets and what it costs the tick. If E2 is too slow: `CLOUD_MACHINE=n2-custom-4-8192`.
5. Hetzner: nothing of cloud1 is for it (the commands call Google's CLI). The account's limit and
   whether several `cx33` can be had at once are as before.
6. A VM's own deletion at its run's end needs the role of `npm run cloud -- setup --self-delete`
   (the owner's decision: it is a change of the project's IAM). Without it a VM whose run is over
   costs until `npm run cloud -- sweep` or its time limit.
7. A batch larger than 24 VMs needs the three quotas of section 2 raised; `run` does not check
   them and a VM past them fails to be made, said per VM.
8. ARM types (`t2a`): the image and the command are x86.

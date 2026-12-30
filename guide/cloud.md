# Runs in the cloud

Many whole runs at once need more machines than a PC. `npm run cloud` starts each run on a
virtual machine of its own in Google Cloud: the Minecraft server and the agent side by side, the
results copied to a storage bucket, the machine deleted afterwards.

This is a tool for measuring the agent over many runs. To play with the agent, you do not need
it.

> [!WARNING]
> Every run pays for a machine and, far more, for its model calls, and nobody watches a batch for
> you. Use a model key made for these runs with a spending limit at the provider, and start with
> one run.

## What you need

- A Google Cloud project with billing, and Google's command line tool `gcloud`, signed in, with
  that project as its default. Compute Engine only, x86 only.
- The repository on your PC. A run uses the **committed** code: what you have not committed does
  not go.
- A key file for the model, outside the repository (see below).

## One-time setup

**1. The project's parts.** Three things have to exist in the project. The names are the
defaults; `<project>` is your project's id.

| What | Default name | Notes |
| --- | --- | --- |
| A storage bucket | `<project>-runs` | Private. The runs' data goes here. |
| A service account for the machines | `run-vm@<project>.iam.gserviceaccount.com` | May write to that bucket and nothing else. |
| A firewall rule | any | SSH (tcp 22) from Google's tunnel range `35.235.240.0/20` to machines tagged `run-vm`. |

With `gcloud`, the bucket in the region of the machines (their zone is `europe-west4-a` unless
`CLOUD_ZONE` or your `gcloud` configuration names another):

```bash
gcloud services enable compute.googleapis.com storage.googleapis.com
gcloud storage buckets create gs://<project>-runs --location=europe-west4 --uniform-bucket-level-access --public-access-prevention
gcloud iam service-accounts create run-vm
gcloud storage buckets add-iam-policy-binding gs://<project>-runs --member=serviceAccount:run-vm@<project>.iam.gserviceaccount.com --role=roles/storage.objectAdmin
gcloud compute firewall-rules create run-vm-ssh-iap --allow=tcp:22 --source-ranges=35.235.240.0/20 --target-tags=run-vm
```

The project opens no port of a machine: the shell goes through Google's tunnel.

**2. The key file.** Copy `cloud/run.env.example` to `~/.config/voxelborne/run.env`, make it
readable by you alone (`chmod 600`) and fill in the provider, its key (for `openrouter` and
`compatible` also the model) and `MC_EULA=TRUE`. The file is copied to each machine over SSH when
its run starts. It is never in the repository, the machines' image, the bucket or a machine's
metadata.

**3. Check, then make the image.**

```bash
npm run cloud -- setup
```

says what is there and what is missing.

```bash
npm run cloud -- image
```

makes the image the machines start from (Docker, Node, the server). It takes about ten minutes
and is needed again only when those parts change, not for a change of the code.

## A batch of runs

```bash
npm run cloud -- run --bots Anna,Leo
```

starts two machines, one whole run each (`z1-dragon-from-nothing`), the bots named Anna and Leo
with their [profiles](./tasks-and-chat.md#personality). Useful options:

| Option | Meaning |
| --- | --- |
| `-n 8` | Eight runs instead of named bots; the bots take the names of the shipped profiles in turn. |
| `-s <scenario>` | Another scenario. |
| `--hours 3` | A run's time limit; the default is 5. The run ends in order then. |
| `--standard` | Ordinary machines instead of Spot machines: dearer, never taken away. |
| `--no-personality` | Plain eval runs with no profile. |
| `--seeds-of <batch>` | The same worlds as an earlier batch, run by run, to compare two versions. |
| `--any-spawn` | Play every world as it comes. Without it a run whose spawn lies mostly in ice, snowy mountains, desert, jungle or badlands gets a new world first. |
| `--world` | Keep each run's world in the bucket, not only its seed. |
| `--hold <numbers>` | Writes these runs (`6,14`) into the batch without starting them. |
| `--dry-run` | Say what would be started, and start nothing. |

The command reads the project's quotas first and refuses a batch that does not fit.

## Watching and collecting

```bash
npm run cloud -- status
```

lists the batches; with a batch's name, its runs: running, done with the outcome, taken away.

| Command | What it does |
| --- | --- |
| `npm run cloud -- start <batch> [numbers]` | Starts the runs held back with `--hold`. |
| `npm run cloud -- again <batch>` | Starts the runs again whose machines were taken away. |
| `npm run cloud -- more <batch> [count]` | Adds runs to the batch and starts them, each with the settings of one of its first runs and in a new world. |
| `npm run cloud -- fetch <batch>` | Copies the batch's data to `runs/cloud/<batch>`. |
| `npm run cloud -- sweep` | Deletes the machines whose runs are over. |
| `npm run cloud -- delete <batch>` | Deletes every machine of the batch. |
| `npm run cloud -- ssh <vm>` | A shell on a running machine. |

Each run copies its trace and its summary to the bucket every minute, so a run that is cut off
leaves those. Its recording is one file that goes to the bucket when the run is over: a run that
is cut off leaves none. Fetched data works like a local run's: the
[Replay tab](./evals.md#replaying-a-run) of a running agent plays its trace, and
`npm run stats -- backfill runs/cloud/<batch>` adds it to the run statistics.

## Machines that are taken away

By default the machines are Spot machines: a fraction of the price, and Google may take one away
at any time with 30 seconds of warning. A run cannot be taken up where it stopped: `again` starts
it from nothing.

In two of the project's early batches this happened far more often than planned, 49 times in
sixteen hours on 24 machines, and none of those runs reached the dragon. For runs of several hours,
`--standard` is the safer choice: of the 24 runs of 30 December 2026, up to eight hours each on
ordinary machines, none was cut off.

## Machines that stay

A machine deletes itself when its run is over, once you have allowed it to:

```bash
npm run cloud -- setup --self-delete
```

Without that, `sweep` removes it, and Google deletes every machine a good hour after its run's
time limit, whatever happens. Check with `npm run cloud -- status` that nothing is left: a
machine that stays costs money.

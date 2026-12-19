#!/usr/bin/env bash
# cloud1: one run on its VM, from the code's arrival to the VM's end (started by cloud/vm/start.sh as the
# user `runner`, in the checkout).
#
# The VM is the run's own: the Minecraft server in Docker (the eval makes it, a new world of a random seed
# for a whole run) and the agent as a process beside it, over localhost. The VM is the sandbox, so the
# agent is no container here.
#
# What reaches the bucket, under the job's `dest` (gs://<bucket>/runs/<batch>/<vm>/):
#   status.json            where the run is: starting, running, done, failed, preempted, shutdown
#   run-NN.jsonl           the trace (the dashboard's overlay is made from it), summary.json, eval.log
#   run-NN.replay/         ServerReplay's recording of the bot, one file for the run (rec3), at the run's end
#   run-NN.server.log      the Minecraft server's log
#   run-NN.world.json      the world's seed and the run's outcome
#   run-NN.world.tar.zst   the world as the run left it, only when the job asks for it (--world; world1):
#                          a world of the same seed can be made again, what the run did to it cannot
#   run-stats.jsonl        the run's record of the run statistics
#
# While the run goes on, the trace, the logs and the status are copied every minute, so a VM that is taken away
# (Spot) leaves those. The recording is one file that the mod packs when the bot leaves (rec3: no pieces), so
# it is there only at the run's own end, beside the trace, and goes with the last copy: a VM taken away leaves
# no recording. At a shutdown (taken away, the VM's time limit, a stop) there are about 30 seconds: the status
# and the trace go first. At the run's own end everything goes, and the VM deletes itself when it may; else it
# waits for its time limit, which deletes it.
set -u
export PATH="/usr/local/bin:/usr/bin:/bin:/snap/bin"
export CLOUDSDK_CORE_DISABLE_PROMPTS=1

JOB=/etc/voxelborne/job.json
KEY_FILE=/etc/voxelborne/run.env
META="http://metadata.google.internal/computeMetadata/v1"
OUT="$PWD/runs/cloud"
EVAL_LOG="$HOME/eval.log"
STARTED_AT="$(date -u +%FT%TZ)"

job() { jq -er "$1" "$JOB"; }
meta() { curl -fsS -H "Metadata-Flavor: Google" "$META/$1" 2>/dev/null; }
say() { echo "$(date -u +%T) $*"; }

# The instance's own name (the host name is the long one: <name>.<zone>.c.<project>.internal).
VM="$(meta instance/name)"
ZONE="$(basename "$(meta instance/zone)")"
DEST="$(job .dest)"
SCENARIO="$(job .scenario)"
AGENT="$(job .agent)"
LIMIT_SECONDS="$(job .limitSeconds)"
CHECK="$(jq -r '.check // false' "$JOB")"
KEEP_WORLD="$(jq -r '.world // false' "$JOB")"

PHASE=starting
EVAL_PID=""
SYNC_PID=""
SHUTTING_DOWN=0

# The world's directory is never copied file by file. The pattern is matched against more than the path below
# the copied directory, so it is not anchored at its start (world1: an anchored one let the whole world through).
NOT_THE_WORLD='.*run-[0-9]+\.world/.*$'

run_dir() { ls -d "$OUT"/*/ 2>/dev/null | head -1; }

# biome2: the seed of the world the run plays, from its trace's `fresh_world` (empty before the world is chosen: with the
# spawn check a world thrown away for its spawn's biomes is followed by a new one, and only the one played is named there).
played_seed() {
  local dir
  dir="$(run_dir)"
  [ -n "$dir" ] || return 0
  grep -h -m1 '"type":"fresh_world"' "$dir"run-*.jsonl 2>/dev/null | head -1 | jq -r '.seed // empty' 2>/dev/null
}

# The status as one small file: what `npm run cloud -- status` reads.
put_status() {
  PHASE="$1"
  local dir outcome=null detail=null seconds=null
  dir="$(run_dir)"
  if [ -n "$dir" ] && [ -f "$dir/summary.json" ]; then
    outcome="$(jq -c '.results[0].outcome // null' "$dir/summary.json" 2>/dev/null || echo null)"
    detail="$(jq -c '(.results[0].detail // .results[0].error) // null' "$dir/summary.json" 2>/dev/null || echo null)"
    seconds="$(jq -c '.results[0].seconds // null' "$dir/summary.json" 2>/dev/null || echo null)"
  fi
  jq -cn --arg vm "$VM" --arg phase "$PHASE" --arg at "$(date -u +%FT%TZ)" --arg startedAt "$STARTED_AT" --arg note "${2:-}" --arg seed "$(played_seed)" \
    --argjson outcome "${outcome:-null}" --argjson detail "${detail:-null}" --argjson seconds "${seconds:-null}" --slurpfile job "$JOB" \
    '{vm: $vm, batch: $job[0].batch, bot: $job[0].bot, scenario: $job[0].scenario, agent: $job[0].agent, commit: $job[0].commit, phase: $phase, at: $at, startedAt: $startedAt, outcome: $outcome, detail: $detail, seconds: $seconds, note: $note, seed: (if $seed == "" then null else $seed end)}' \
    > "$HOME/status.json"
  gcloud storage cp --quiet "$HOME/status.json" "$DEST/status.json" >/dev/null 2>&1 || say "the status could not be copied to the bucket"
}

# Everything of the run that is small or whole, never the world's directory (thousands of files; it goes packed, at the end).
sync_run() {
  local dir
  dir="$(run_dir)"
  [ -n "$dir" ] || return 0
  cp -f "$EVAL_LOG" "$dir/eval.log" 2>/dev/null
  gcloud storage rsync --quiet --recursive --exclude="$NOT_THE_WORLD" "$dir" "$DEST" >/dev/null 2>&1
}

# The server's log, while the server still has it. (Not the recording: until the run's end it is the mod's
# unfinished files, rec3.)
sync_live() {
  local data
  for data in "$PWD"/server-data-test-*; do
    [ -d "$data" ] || continue
    if [ -f "$data/logs/latest.log" ]; then
      gcloud storage cp --quiet "$data/logs/latest.log" "$DEST/run-01.server.log" >/dev/null 2>&1
    fi
  done
}

sync_loop() {
  local told=""
  while true; do
    sleep 60
    sync_run
    sync_live
    # biome2: the status names the world played once the trace does (`status`, `again` and `--seeds-of` read it).
    if [ -z "$told" ]; then
      told="$(played_seed)"
      [ -n "$told" ] && put_status running
    fi
  done
}

stop_sync_loop() {
  if [ -n "$SYNC_PID" ]; then
    kill "$SYNC_PID" 2>/dev/null
    wait "$SYNC_PID" 2>/dev/null
    SYNC_PID=""
  fi
}

# The VM is going down (taken away, its time limit, a stop): about 30 seconds. The status and the trace first.
on_shutdown() {
  [ "$SHUTTING_DOWN" = 1 ] && return
  SHUTTING_DOWN=1
  local why=shutdown
  [ "$(meta instance/preempted)" = "TRUE" ] && why=preempted
  say "the VM is going down ($why)"
  stop_sync_loop
  [ "$PHASE" = done ] || [ "$PHASE" = failed ] || put_status "$why" "the VM went down while the run was ${PHASE}"
  [ -n "$EVAL_PID" ] && kill -TERM "$EVAL_PID" 2>/dev/null
  while true; do
    sync_run
    sync_live
    sleep 2
  done
}
trap on_shutdown TERM INT

# --- the run's settings ---
umask 077
cp "$KEY_FILE" .env
grep -q '^RCON_PASSWORD=..*' .env || echo "RCON_PASSWORD=$(openssl rand -hex 16)" >> .env
umask 022

# What the job sets (the bot's name, the recording, the personality): the shell's value wins over .env.
while IFS= read -r line; do
  export "$line"
done < <(jq -r '.env // {} | to_entries[] | "\(.key)=\(.value)"' "$JOB")

profile="$(jq -r '.profile // empty' "$JOB")"
if [ -n "$profile" ]; then
  mkdir -p "$HOME/profiles"
  printf '%s\n' "$profile" > "$HOME/profiles/$(job .bot).md"
  export BRAIN_PROFILES_DIR="$HOME/profiles"
fi

put_status starting

if [ "$(sha256sum package-lock.json | cut -d' ' -f1)" != "$(cat "$HOME/packages.lock-sha" 2>/dev/null)" ]; then
  say "the packages differ from the image's: npm ci"
  if ! npm ci --no-audit --no-fund > "$HOME/npm-ci.log" 2>&1; then
    tail -20 "$HOME/npm-ci.log"
    put_status failed "npm ci failed on the VM"
    gcloud storage cp --quiet "$HOME/npm-ci.log" "$DEST/npm-ci.log" >/dev/null 2>&1
    exit 1
  fi
fi

# --- the run ---
mkdir -p "$OUT"
args=(-s "$SCENARIO" -a "$AGENT" --out "$OUT")
[ "$CHECK" = true ] && args+=(--check)
say "eval ${args[*]} (at most ${LIMIT_SECONDS} s)"
timeout --signal=TERM --kill-after=900 "$LIMIT_SECONDS" node --import tsx src/eval/cli.ts "${args[@]}" > "$EVAL_LOG" 2>&1 &
EVAL_PID=$!
sync_loop &
SYNC_PID=$!
put_status running

wait "$EVAL_PID"
EVAL_EXIT=$?
# A shutdown's handler does not come back; this is the run's own end (or its time limit: 124).
EVAL_PID=""
stop_sync_loop
say "the eval ended with code $EVAL_EXIT"

# --- the run's data, whole ---
DIR="$(run_dir)"
if [ -z "$DIR" ]; then
  mkdir -p "$OUT/no-run"
  DIR="$OUT/no-run/"
fi
cp -f "$EVAL_LOG" "$DIR/eval.log" 2>/dev/null
cp -f "$HOME/.cache/voxelborne/run-stats.jsonl" "$DIR/run-stats.jsonl" 2>/dev/null
cp -f "$HOME/.cache/voxelborne/test-servers.log" "$DIR/test-servers.log" 2>/dev/null
for world in "$DIR"run-*.world; do
  [ -d "$world" ] || continue
  if [ "$KEEP_WORLD" != true ]; then
    say "$(basename "$world") is not copied (its seed is in $(basename "$world").json; --world copies it)"
    continue
  fi
  say "packing $(basename "$world")"
  if tar --zstd -cf "$world.tar.zst" -C "$DIR" "$(basename "$world")"; then
    rm -rf "$world"
  else
    say "$(basename "$world") could not be packed"
    rm -f "$world.tar.zst"
  fi
done
# A world that is not wanted or could not be packed stays on the VM: its thousands of files are not copied one by one.
gcloud storage rsync --quiet --recursive --exclude="$NOT_THE_WORLD" "$DIR" "$DEST" || say "the last copy to the bucket failed"

if [ "$EVAL_EXIT" = 124 ] || [ "$EVAL_EXIT" = 137 ]; then
  put_status done "the VM's time limit of ${LIMIT_SECONDS} s ended the run"
elif [ -f "$DIR/summary.json" ]; then
  put_status done
else
  put_status failed "the eval ended with code $EVAL_EXIT and left no summary (eval.log)"
fi
say "everything is in $DEST"

# The VM's own end: deleted by itself when its service account may (npm run cloud -- setup), else by
# `npm run cloud -- sweep` from the PC, else by its time limit.
PROJECT="$(meta project/project-id)"
TOKEN="$(meta instance/service-accounts/default/token | jq -r .access_token)"
code="$(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "Authorization: Bearer $TOKEN" "https://compute.googleapis.com/compute/v1/projects/$PROJECT/zones/$ZONE/instances/$VM")"
if [ "$code" = 200 ]; then
  say "the VM is being deleted"
else
  say "the VM may not delete itself (HTTP $code): it waits for a sweep or its time limit"
fi
while true; do sleep 60; done

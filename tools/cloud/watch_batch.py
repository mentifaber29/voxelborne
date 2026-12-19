#!/usr/bin/env python3
"""Watches a batch of runs in the cloud from the PC (round hold1; written while the first batches ran).

Every few minutes: `npm run cloud -- status <batch>`; runs whose VMs were taken away are started again
(`again`), a VM that stays after its run is over is swept, and a running run whose trace has not been copied
for a while is reported. Ends when every run is over and no VM is left (DONE), on something to look at
(ALERT), or after the given minutes (TIME), each with a summary on stdout. The log is <batch>.watch.log.

  python3 tools/cloud/watch_batch.py <batch> [minutes=45] [release-from-batch]

What it keeps to: a run that ended (a death, a success, its time limit) is never started again; a run once
seen over stays over (<batch>.over.txt), and a read of the statuses that takes that back is skipped; a run is
started again only when it is seen lost twice. Its files (<batch>.watch.log, <batch>.over.txt, and
<batch>.standard to have `again` use VMs that are not taken away) are in runs/cloud. A batch's name must hold no
dash for the held runs' numbers to be read from the VMs' names. It is a tool beside `npm run cloud`, not yet a
command of it.

With a third argument: a run of <batch> that is held back (run --hold) is started (`start <batch> <n>`) once
the run of the same number in that other batch is over and its VM gone, seen twice in a row.

keep1, the owner's word of 2026-12-13 ("so that practically all 24 are running all the time", each new run in a new world):
  python3 tools/cloud/watch_batch.py <batch> [minutes] --keep 24 --until <YYYY-MM-DD>T<HH:MM>Z
keeps 24 runs of the batch going until that time (UTC): when fewer runs are going than that (a run over: a
death, a success, its time limit; a lost one counts as going, `again` starts it), `npm run cloud -- more
<batch> <missing>` adds new ones, each with the settings of one of the batch's first runs and a world of its
own. After the time nothing is added; the watch ends DONE when the last run is over. Three runs in a row
that end agent_error (keep1b: the model's key at its spend limit) stop the adding with an ALERT. In this mode a run that
failed by itself is reported once (ALERT) and not again on the next watch (<batch>.alerted.txt), and the
status is read every two minutes.

keep2, the owner's word of 2026-12-13 ("all runs that after 2 hours have neither the full rods nor the full
pearls: stop them and start new ones; they need not be kept, they can be deleted; the 2-hour rule holds from now on;
new runs start again after a death or a VM taken away, until I say stop"):
  python3 tools/cloud/watch_batch.py <batch> [minutes] --keep 24 --until <far> --cull 120 [--share <other batch>] [--dry]
--cull <minutes>: a running run whose trace is that old is judged once: it goes on when it carries the rods (7, a rod
counted for two powder or two eyes) or the pearls (12, eyes counted) or is in the End; otherwise its VM is deleted, its
status is written `done` with the outcome `culled` (so that `again` never starts it and the keep adds a run for it), and
its other files in the bucket are deleted. <batch>.judged.txt and <batch>.culled.txt hold the decisions. --share <other
batch>: that batch's runs going count toward --keep too (two batches of different code beside each other in one
project's 24 VMs). --dry: the decisions only noted, nothing deleted.

keep3, the owner's word of 2026-12-14 ("let all runs run out"; asked whether a run whose VM is taken away is started
again: "no, not started again"):
  python3 tools/cloud/watch_batch.py <batch> [minutes] --keep 24 --until <past> --cull 120 --no-again
--no-again: a run seen lost twice is not started again; its status is written `done` with the outcome `lost`, so that
`again` never starts it and the watch ends DONE when the other runs are over.
"""
import datetime
import json
import os
import re
import subprocess
import sys
import time

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
def bucket_of():
    """pub1: the bucket of `npm run cloud` (src/cloud/plan.ts cloudSettings): CLOUD_BUCKET, else <project>-runs with the
    project from CLOUD_PROJECT or Google's CLI. .env's values count, the shell's win, as for the CLI. Before, the default
    was one project's own bucket, which another user's watch read and wrote in vain."""
    env = {}
    try:
        with open(os.path.join(REPO, ".env"), encoding="utf-8") as f:
            for line in f:
                m = re.match(r"^\s*(?:export\s+)?(CLOUD_BUCKET|CLOUD_PROJECT)\s*=\s*(.*?)\s*$", line)
                if m:
                    env[m.group(1)] = m.group(2).strip("\"'")
    except OSError:
        pass
    env.update({k: os.environ[k].strip() for k in ("CLOUD_BUCKET", "CLOUD_PROJECT") if os.environ.get(k, "").strip()})
    name = env.get("CLOUD_BUCKET", "")
    if not name:
        project = env.get("CLOUD_PROJECT", "")
        if not project:
            try:
                project = subprocess.run(["gcloud", "config", "get-value", "project"], capture_output=True, text=True, timeout=60).stdout.strip()
            except (OSError, subprocess.TimeoutExpired):
                project = ""
        if not project or project == "(unset)":
            sys.exit("no project: set CLOUD_PROJECT or CLOUD_BUCKET, or `gcloud config set project <id>`")
        name = f"{project}-runs"
    return "gs://" + name.replace("gs://", "").rstrip("/")


BUCKET = bucket_of()
def flag(name):
    """keep1: --name value (or --name=value), taken out of the arguments."""
    for i, arg in enumerate(sys.argv):
        if arg == f"--{name}" and i + 1 < len(sys.argv):
            value = sys.argv[i + 1]
            del sys.argv[i:i + 2]
            return value
        if arg.startswith(f"--{name}="):
            del sys.argv[i]
            return arg.split("=", 1)[1]
    return None


keep_text = flag("keep")
until_text = flag("until")
cull_text = flag("cull")
share = flag("share")
dry = "--dry" in sys.argv
if dry:
    sys.argv.remove("--dry")
# keep3: a lost run is not started again; its status is written `done` with the outcome `lost`.
no_again = "--no-again" in sys.argv
if no_again:
    sys.argv.remove("--no-again")
cull = float(cull_text) if cull_text else 0
CULL_RODS = 7
CULL_PEARLS = 12
keep = int(keep_text) if keep_text else 0
until = datetime.datetime.strptime(until_text.rstrip("Z"), "%Y-%m-%dT%H:%M").replace(tzinfo=datetime.timezone.utc) if until_text else None
if keep and until is None:
    print("--keep needs --until <YYYY-MM-DDTHH:MMZ>: when to stop adding runs")
    sys.exit(2)
batch = sys.argv[1]
max_minutes = float(sys.argv[2]) if len(sys.argv) > 2 else 45
release_from = sys.argv[3] if len(sys.argv) > 3 else None
EVERY = 120 if keep else 240
STALE = 600
log_path = os.path.join(REPO, "runs", "cloud", f"{batch}.watch.log")


def note(text):
    line = f"{datetime.datetime.now(datetime.timezone.utc).strftime('%H:%M:%SZ')} {text}"
    with open(log_path, "a") as f:
        f.write(line + "\n")


def sh(cmd, timeout=900):
    try:
        return subprocess.run(cmd, cwd=REPO, capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        return subprocess.CompletedProcess(cmd, 124, "", "timeout")


ROW = re.compile(r"^\s+(vb-\S+)\s+(\S+)\s+(\S+)\s+(no VM|\S+)\s*(.*)$")


def number_of(vm):
    m = re.match(r"^vb-[a-z0-9]+-(\d+)-", vm)
    return int(m.group(1)) if m else None


def rows(of=None):
    r = sh(["npm", "run", "-s", "cloud", "--", "status", of or batch])
    out = []
    for line in r.stdout.splitlines():
        m = ROW.match(line)
        if m:
            vm, bot, state, instance, what = m.groups()
            what = re.sub(r"^seed -?\d+\s*", "", what)
            tm = re.match(r"^(.*)-r(\d+)$", vm)
            out.append({"vm": vm, "base": tm.group(1) if tm else vm, "try": int(tm.group(2)) if tm else 1, "state": state, "instance": instance, "what": what})
    return out, r


def trace_ages():
    r = sh(["gcloud", "storage", "ls", "-l", f"{BUCKET}/runs/{batch}/*/run-01.jsonl"], timeout=120)
    ages = {}
    now = datetime.datetime.now(datetime.timezone.utc)
    for line in r.stdout.splitlines():
        m = re.match(r"^\s*(\d+)\s+(\S+)\s+gs://\S+/([^/]+)/run-01\.jsonl$", line)
        if m:
            at = datetime.datetime.strptime(m.group(2), "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=datetime.timezone.utc)
            ages[m.group(3)] = ((now - at).total_seconds(), int(m.group(1)))
    return ages


def statuses():
    """keep2: every run's status.json of the batch, by VM (one read)."""
    r = sh(["gcloud", "storage", "cat", f"{BUCKET}/runs/{batch}/*/status.json"], timeout=120)
    found = {}
    for line in r.stdout.splitlines():
        line = line.strip()
        if line.startswith("{"):
            try:
                s = json.loads(line)
                found[s["vm"].split(".")[0]] = s
            except (ValueError, KeyError):
                pass
    return found


def progress(vm):
    """keep2: from the last 600 kB of a run's trace: its time (minutes), dimension, rods and pearls as the rule counts them."""
    r = sh(["gcloud", "storage", "cat", "--range=-600000", f"{BUCKET}/runs/{batch}/{vm}/run-01.jsonl"], timeout=120)
    if r.returncode != 0:
        return None
    t = None
    state = None
    for line in r.stdout.splitlines()[1:]:
        try:
            rec = json.loads(line)
        except ValueError:
            continue
        t = rec.get("t", t)
        if rec.get("type") == "state" and rec.get("inventory") is not None:
            state = rec
    if t is None or state is None:
        return None
    inv = state["inventory"]
    if isinstance(inv, list):
        counted = {}
        for item in inv:
            counted[item.get("name")] = counted.get(item.get("name"), 0) + item.get("count", 0)
        inv = counted
    eyes = inv.get("ender_eye", 0)
    rods = inv.get("blaze_rod", 0) + (inv.get("blaze_powder", 0) + eyes) / 2
    pearls = inv.get("ender_pearl", 0) + eyes
    return {"minutes": t / 60000, "dimension": state.get("dimension"), "rods": rods, "pearls": pearls}


def summary(newest):
    by = {}
    for row in newest.values():
        key = row["state"] if row["state"] not in ("done", "failed") else f"{row['state']}: {(row['what'].split(' after ')[0] or '?')[:40]}"
        by[key] = by.get(key, 0) + 1
    return ", ".join(f"{n} {k}" for k, n in sorted(by.items()))


started = time.time()
restarts = []
swept = []
lingering = {}
empty = 0
again_failed = 0
over_path = os.path.join(REPO, "runs", "cloud", f"{batch}.over.txt")
over_seen = set(open(over_path).read().split()) if os.path.exists(over_path) else set()
known_bases = set()
release_seen = {}
released = []
added = []
culls = []
more_failed = 0
agent_errors = 0
alerted_path = os.path.join(REPO, "runs", "cloud", f"{batch}.alerted.txt")
alerted = set(open(alerted_path).read().split()) if os.path.exists(alerted_path) else set()
judged_path = os.path.join(REPO, "runs", "cloud", f"{batch}.judged.txt")
judged = set(open(judged_path).read().split()) if os.path.exists(judged_path) else set()
culled_path = os.path.join(REPO, "runs", "cloud", f"{batch}.culled.txt")
culled = set(open(culled_path).read().split()) if os.path.exists(culled_path) else set()


def write_set(path, values):
    with open(path, "w") as f:
        f.write("\n".join(sorted(values)) + "\n")


def cull_runs(newest):
    """keep2: the runs past `cull` minutes judged once; those short of the rods and the pearls stopped and deleted."""
    stats = statuses()
    now = datetime.datetime.now(datetime.timezone.utc)
    to_cull = []
    for r in newest.values():
        if r["state"] != "running" or r["vm"] in judged or r["vm"] in culled:
            continue
        s = stats.get(r["vm"])
        if not s or not s.get("startedAt"):
            continue
        at = datetime.datetime.strptime(s["startedAt"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=datetime.timezone.utc)
        if (now - at).total_seconds() < cull * 60:
            continue
        p = progress(r["vm"])
        if p is None or p["minutes"] < cull:
            continue
        what = f"{r['vm']} at {p['minutes']:.0f} min: {p['rods']:g} rods, {p['pearls']:g} pearls, {p['dimension']}"
        if p["dimension"] == "the_end" or p["rods"] >= CULL_RODS or p["pearls"] >= CULL_PEARLS:
            note(f"cull: {what}: goes on")
            if not dry:
                judged.add(r["vm"])
                write_set(judged_path, judged)
        else:
            to_cull.append((r, s, p, what))
    if not to_cull:
        return []
    for _, _, _, what in to_cull:
        note(f"cull: {what}: {'would be stopped (dry)' if dry else 'stopped'}")
    if dry:
        return []
    names = [r["vm"] for r, _, _, _ in to_cull]
    culled.update(names)
    write_set(culled_path, culled)
    delete_vms(names)
    for r, s, p, _ in to_cull:
        sh(["gcloud", "storage", "rm", "-r", f"{BUCKET}/runs/{batch}/{r['vm']}/**"], timeout=300)
        c = write_culled(r["vm"], s, f"the owner's 2-hour rule (keep2): {p['rods']:g} rods, {p['pearls']:g} pearls at {p['minutes']:.0f} min", p["minutes"] * 60)
        note(f"cull: {r['vm']}: files deleted, status culled ({c})")
    return names


def delete_vms(names):
    """keep2: the named VMs deleted where they still are; the call waits until they are gone (their shutdown included)."""
    listed = sh(["gcloud", "compute", "instances", "list", "--format=value(name,zone.basename())"], timeout=120)
    zones = {}
    for line in listed.stdout.splitlines():
        parts = line.split()
        if len(parts) == 2 and parts[0] in names:
            zones.setdefault(parts[1], []).append(parts[0])
    for zone, vms in zones.items():
        d = sh(["gcloud", "compute", "instances", "delete", *vms, "--zone", zone, "--quiet"], timeout=900)
        note(f"cull: deleted {len(vms)} VM(s) in {zone} ({d.returncode}): {d.stderr.strip()[-200:]}")


def write_culled(vm, s, detail, seconds):
    """keep2: the run's status.json written `done`, outcome `culled`: `again` never starts it, the keep counts it over."""
    return write_done(vm, s, "culled", detail, seconds)


def write_done(vm, s, outcome, detail, seconds):
    """The run's status.json written `done` with the given outcome (keep2's `culled`, keep3's `lost`)."""
    status = dict(s or {"vm": vm, "batch": batch})
    status.update({
        "phase": "done",
        "outcome": outcome,
        "detail": detail,
        "at": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "seconds": round(seconds, 1) if seconds is not None else status.get("seconds"),
    })
    tmp = os.path.join(REPO, "runs", "cloud", f".{batch}.cull-status.json")
    with open(tmp, "w") as f:
        f.write(json.dumps(status) + "\n")
    c = sh(["gcloud", "storage", "cp", tmp, f"{BUCKET}/runs/{batch}/{vm}/status.json"], timeout=120)
    os.remove(tmp)
    return c.returncode
while True:
    all_rows, raw = rows()
    if not all_rows:
        empty += 1
        note(f"status gave no rows ({raw.returncode}): {raw.stderr.strip()[-200:]}")
        if empty >= 3:
            print(f"ALERT {batch}: status gave no rows three times: {raw.stderr.strip()[-300:]}")
            sys.exit(2)
        time.sleep(EVERY)
        continue
    empty = 0
    newest = {}
    for row in all_rows:
        if row["base"] not in newest or row["try"] > newest[row["base"]]["try"]:
            newest[row["base"]] = row
    # keep2: a culled run that reads as anything but over (its VM's own last word, written at its delete) is
    # written culled again, its VM deleted if it is still there; else `again` would start it and the read would
    # look like one that takes back what was known.
    back = [r for r in newest.values() if r["vm"] in culled and r["state"] not in ("done", "failed")]
    if back:
        delete_vms([r["vm"] for r in back if r["instance"] != "no VM"])
        known = statuses()
        for r in back:
            c = write_culled(r["vm"], known.get(r["vm"]), "the owner's 2-hour rule (keep2)", None)
            note(f"cull: {r['vm']} read {r['state']}: written culled again ({c})")
            r["state"] = "done"
            r["instance"] = "no VM"
    note(summary(newest))

    alerts = []
    # keep1b: the runs seen over for the first time in this pass. tobycm1 (2026-12-13): the model's key reached its
    # spend limit, and the watch went on adding runs that each ended agent_error four minutes after their
    # start (42 of them), because a run that ends so is "done". Three such ends in a row stop the adding: ALERT.
    fresh = [r for r in newest.values() if r["state"] in ("done", "failed") and r["base"] not in over_seen]
    for r in sorted(fresh, key=lambda r: r["vm"]):
        agent_errors = agent_errors + 1 if r["what"].startswith("agent_error") else 0
    # A run once seen over stays over: a bad read of the statuses must never make it look lost (clara1).
    for r in newest.values():
        if r["state"] in ("done", "failed"):
            over_seen.add(r["base"])
    with open(over_path, "w") as f:
        f.write("\n".join(sorted(over_seen)) + "\n")
    # unstarted: a try whose start failed (its VM is deleted then); `again` starts it anew like a lost one.
    lost = [r for r in newest.values() if r["state"] in ("preempted", "shutdown", "gone", "unstarted") and r["base"] not in over_seen]
    regressed = [r for r in newest.values() if r["base"] in over_seen and r["state"] not in ("done", "failed")]
    if regressed or len(newest) < len(known_bases):
        note(f"a read that takes back what was known ({len(regressed)} run(s) over before, {len(newest)} of {len(known_bases)} runs): skipped")
        time.sleep(60)
        continue
    known_bases.update(newest.keys())
    if cull:
        stopped = cull_runs(newest)
        if stopped:
            culls.append(f"{len(stopped)}")
        if dry:
            print(f"DRY {batch}: one pass, the decisions are in the log; nothing was started, stopped or deleted")
            sys.exit(0)
    if lost:
        # Twice the same before anything is started.
        time.sleep(20)
        again_rows, _ = rows()
        still = {r["vm"] for r in again_rows if r["state"] in ("preempted", "shutdown", "gone", "unstarted")}
        lost = [r for r in lost if r["vm"] in still]
    odd = [r for r in newest.values() if r["state"] == "failed" and not (keep and r["vm"] in alerted)]
    for r in odd:
        alerts.append(f"{r['vm']} is {r['state']}: {r['what'][:160]}")
    if keep and odd:
        alerted.update(r["vm"] for r in odd)
        with open(alerted_path, "w") as f:
            f.write("\n".join(sorted(alerted)) + "\n")

    # Held runs: started when the other batch's run of the same number is over and its VM gone (twice in a row).
    held = [r for r in newest.values() if r["state"] == "held"]
    if held and release_from:
        other_rows, _ = rows(release_from)
        other_newest = {}
        for row in other_rows:
            if row["base"] not in other_newest or row["try"] > other_newest[row["base"]]["try"]:
                other_newest[row["base"]] = row
        free = set()
        for row in other_newest.values():
            n = number_of(row["vm"])
            vm_left = any(o["base"] == row["base"] and o["instance"] != "no VM" for o in other_rows)
            if row["state"] in ("done", "failed") and not vm_left:
                free.add(n)
        for r in held:
            n = number_of(r["vm"])
            if other_rows and n in free:
                release_seen[n] = release_seen.get(n, 0) + 1
            else:
                release_seen[n] = 0
            if release_seen[n] >= 2:
                st = sh(["npm", "run", "-s", "cloud", "--", "start", batch, str(n)])
                tail = " | ".join(l for l in (st.stdout + st.stderr).splitlines() if "run started" in l or "Starting" in l or "quota" in l.lower() or "not" in l.lower())[-400:]
                note(f"start held {n} ({st.returncode}): {tail}")
                released.append(f"{n} (exit {st.returncode})")
                release_seen[n] = 0

    if lost and no_again and not dry:
        # keep3, the owner's word of 2026-12-14 ("let all runs run out"; a run whose VM was taken away: "not started
        # again"): written over, so that `again` never starts it and the watch ends when the rest are over.
        known = statuses()
        for r in lost:
            c = write_done(r["vm"], known.get(r["vm"]), "lost", "the VM was taken away; not started again (keep3)", None)
            note(f"lost: {r['vm']}: not started again, written done/lost ({c})")
            r["state"] = "done"
        lost = []
    elif lost and no_again:
        note(f"lost: {', '.join(r['vm'] for r in lost)}: would be written done/lost (dry)")
        lost = []
    if lost:
        names = ", ".join(r["vm"] for r in lost)
        note(f"lost: {names}: again")
        a = sh(["npm", "run", "-s", "cloud", "--", "again", batch] + (["--standard"] if os.path.exists(os.path.join(REPO, "runs", "cloud", f"{batch}.standard")) else []))
        tail = " | ".join(l for l in a.stdout.splitlines() if "run started" in l or "Starting" in l or "not" in l.lower())[-600:]
        note(f"again ({a.returncode}): {tail}")
        restarts.append(f"{names} (exit {a.returncode})")
        again_failed = again_failed + 1 if a.returncode != 0 else 0
        if again_failed >= 3:
            alerts.append(f"again failed three times in a row, last for {names}: {(a.stdout + a.stderr).strip()[-400:]}")

    # keep1: runs added while fewer than `keep` are going (a lost run counts as going: `again` above starts it).
    keeping = bool(keep) and datetime.datetime.now(datetime.timezone.utc) < until
    if keeping and agent_errors >= 3:
        alerts.append(f"{agent_errors} runs in a row ended agent_error (the model unreachable? its key's spend limit?): nothing more is added; the eval.log of one says why")
        keeping = False
    if keeping:
        going = [r for r in newest.values() if r["state"] not in ("done", "failed")]
        # A VM whose run is over still holds its place in the quotas until it has deleted itself (or is swept).
        leaving = [r for r in all_rows if r["state"] in ("done", "failed") and r["instance"] != "no VM"]
        missing = keep - len(going) - len(leaving)
        if share:
            # keep2: the other batch's runs going (and its VMs leaving) hold places of the same 24 VMs.
            other_rows, _ = rows(share)
            other_newest = {}
            for row in other_rows:
                if row["base"] not in other_newest or row["try"] > other_newest[row["base"]]["try"]:
                    other_newest[row["base"]] = row
            other_going = [r for r in other_newest.values() if r["state"] not in ("done", "failed", "held")]
            other_leaving = [r for r in other_rows if r["state"] in ("done", "failed") and r["instance"] != "no VM"]
            missing -= len(other_going) + len(other_leaving)
            if not other_rows:
                missing = 0
        if missing > 0:
            m = sh(["npm", "run", "-s", "cloud", "--", "more", batch, str(missing)])
            tail = " | ".join(l for l in (m.stdout + m.stderr).splitlines() if "run started" in l or "more run" in l or "quota" in l.lower() or "not" in l.lower() or "started." in l)[-600:]
            note(f"more {missing} ({m.returncode}): {tail}")
            added.append(f"{missing} (exit {m.returncode})")
            more_failed = more_failed + 1 if m.returncode != 0 else 0
            if more_failed >= 3:
                alerts.append(f"more failed three times in a row: {(m.stdout + m.stderr).strip()[-400:]}")

    # A VM that is still there though its run is over: it deletes itself within a minute; swept when it stays.
    over_with_vm = [r["vm"] for r in all_rows if r["state"] in ("done", "failed") and r["instance"] != "no VM"]
    for vm in list(lingering):
        if vm not in over_with_vm:
            del lingering[vm]
    for vm in over_with_vm:
        lingering[vm] = lingering.get(vm, 0) + 1
    if any(n >= 2 for n in lingering.values()):
        s = sh(["npm", "run", "-s", "cloud", "--", "sweep", batch])
        note(f"sweep ({s.returncode}): {s.stdout.strip()[-300:]}")
        swept.extend(vm for vm, n in lingering.items() if n >= 2)
        lingering.clear()

    ages = trace_ages()
    for r in newest.values():
        if r["state"] == "running" and r["vm"] in ages and ages[r["vm"]][0] > STALE:
            # keep2: in the keep mode said once a run, as a run that failed by itself is (the loop around the watch
            # starts it again after an ALERT, and a run whose copies stopped would alert it every pass).
            if keep and f"stale:{r['vm']}" in alerted:
                continue
            alerts.append(f"{r['vm']} runs and its trace was last copied {ages[r['vm']][0] / 60:.0f} min ago")
            if keep:
                alerted.add(f"stale:{r['vm']}")
                write_set(alerted_path, alerted)

    active = [r for r in newest.values() if r["state"] in ("starting", "running")]
    vms_left = [r["vm"] for r in all_rows if r["instance"] != "no VM"]
    head = f"{batch}: {summary(newest)}; restarted this watch: {'; '.join(restarts) or 'none'}; held runs started: {', '.join(released) or 'none'}; added (keep): {'; '.join(added) or 'none'}; culled (keep2): {'; '.join(culls) or 'none'}; swept: {', '.join(swept) or 'none'}; VMs left: {len(vms_left)}"
    if alerts:
        note("ALERT " + " || ".join(alerts))
        print("ALERT " + head)
        for a in alerts:
            print("  " + a)
        sys.exit(2)
    if not active and not lost and not vms_left and not held and not keeping:
        note("DONE")
        print("DONE " + head)
        for row in sorted(newest.values(), key=lambda r: r["vm"]):
            print(f"  {row['vm']}: {row['state']} {row['what'][:110]}")
        sys.exit(0)
    if time.time() - started > max_minutes * 60:
        print("TIME " + head)
        sys.exit(0)
    time.sleep(EVERY)

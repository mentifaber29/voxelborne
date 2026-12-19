# keep3: a batch let run out

## The case

On 2026-12-14 the owner had rloop1 pushed and asked for no new batch: more changes are to
come first, and all runs are to run out. Asked whether a run whose VM Google takes away is still started again (the
rule of keep2: "new runs start again after a death or a VM taken away, until I say stop"), the owner said
no.

`tools/cloud/watch_batch.py` had no switch for that: every lost run, seen twice, went to `npm run cloud -- again`,
which starts it anew in its world from nothing, on its batch's code. With the adding off (`--until` in the past),
such a restart is the only way a run of old code could still begin.

## The change

`--no-again`: a run seen lost twice is not started again. Its status.json is written `done` with the outcome `lost`
and the detail "the VM was taken away; not started again (keep3)" (`write_done`, which keep2's `write_culled` now
calls with `culled`). `again` never starts a run that is done, the watch counts it over (`<batch>.over.txt`), and the
watch ends DONE when the last other run is over. Its files in the bucket stay. With `--dry` (and no `--cull`, which
ends a dry watch first) the decision is only noted.

## How it runs

Both watches run detached from the session (`runs/cloud/watchers.pids`):

    keep_loop.sh tobycm5 --keep 24 --until 2026-12-14 --cull 120 --no-again
    keep_loop.sh tobycm6 --keep 24 --until 2026-12-14 --cull 120 --no-again

The two-hour rule (keep2) holds; nothing is added (keep1's `--until` in the past) and nothing is started again.

## Tests

`python3 -m py_compile`. The branch is plain and was not run on a lost run before the commit: the first run lost in
either batch will show it in `<batch>.watch.log` (`lost: <vm>: not started again, written done/lost`).

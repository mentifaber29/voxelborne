# Round keep2: the owner's two-hour rule for a kept batch

## The case

tobycm3 (2026-12-13, 24 runs of Toby kept going, `z1-complete-minecraft`, three hours a run, code
22754d68): at about two hours, three runs had their rods (run 18 with 10, runs 04 and 23 with 7) and none
had pearls. Ten runs were still searching the Nether for a fortress, and nine had not left the overworld. The owner's
word: "Can you at least stop all the runs that after 2 hours still have neither complete rods nor complete pearls
and start new runs in their place", and then: they need not be kept and can be deleted; the
two-hour rule holds from now on; new runs start again after a death or a VM taken away, until the owner says stop.

## The change

`tools/cloud/watch_batch.py`:

- `--cull <minutes>` judges each running run once, when its VM's status says it started that long ago and its trace is
  that old. It reads the last 600 kB of the trace from the bucket (the newest `state` record, with the inventory as a
  list or as a map). The run goes on when it carries 7 rods (a rod counts for two powder or two eyes), 12 pearls (eyes
  counted), or is in the End. Any other run is stopped:
  - its VM is deleted; the call waits until the VM is gone, its own last copies included;
  - its files in the bucket are deleted;
  - its `status.json` is written `done` with the outcome `culled` and the counts. So `again` never starts it, and the
    keep counts it over and adds a run in its place.

  `<batch>.judged.txt` and `<batch>.culled.txt` hold the decisions. A culled run that reads as anything else later is
  written culled again, its VM deleted if it is still there; otherwise the read would look like one that takes back
  what was known, and every pass would be skipped. `--dry` notes the decisions of one pass and changes nothing.
- `--share <batch>`: that batch's runs going, and its VMs still leaving, count toward `--keep` too. This lets a batch of
  new code fill the project's 24 VMs beside the last runs of an older one.
- In the keep mode a run whose trace stopped being copied is reported once (ALERT), as a run that failed by itself is.
  The loop round the watch (below) starts it again after an ALERT, and a stale run would have alerted every pass.

Beside it, not in the repository: `keep_loop.sh` in the review tools starts the watch again after an ALERT. It stops on
DONE, on the agent_error streak (keep1b), or after ten restarts within an hour.

## Tried

- **The dry pass on tobycm3:** 4 runs go on (03 with 9 rods, 04 and 23 with 7, 18 with 10 and 4 pearls).
  16 would be stopped, among them 11 and 16 with 2 and 3 pearls. The runs 13 and 24, taken away by Google in the half
  hour before and started again in their worlds, and the young runs 25 and 26 were not yet due.
- **The real pass:** the 16 stopped, their VMs deleted in one call (64 s), files deleted, statuses `culled`;
  `status` reads them "culled after 135 to 139 min".
- **tobycm4**, 16 runs on c27fd336 (lavaedge1b in), was then started beside tobycm3's 8. Its watch runs with
  `--keep 24 --until 2027-01-31 --share tobycm3 --cull 120`, tobycm3's with `--keep 24 --until <past> --cull 120`
  (no run added, lost runs started again, the rule held). The first passes added nothing (24 going).

## Open

- No test of the script's own; Python's parse and the passes above.
- The rule judges by the trace's last state record, two hours after the run's own start. A try started again after its
  VM was taken away has two hours of its own, in the same world.

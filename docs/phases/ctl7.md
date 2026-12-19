# Round ctl7: a start clears the lock a killed run of the box left on its server

The owner, 2026-12-15: "I can't start an agent in the dashboard at the moment, there is none on
it yet, but it says there that there is one on the server already". Asked whether the page should
clear such a lock itself: "yes, build it in. I had shut everything down in Docker Desktop manually
myself, am I sort of not allowed to do that, then?"

## The case

- Run `734283459dd7` (an agent, Toby, pool server 1) was launched from the Control page on
  2026-12-14. Its container ended on 2026-12-15 with exit code 137, the
  server a second later, and the supervisor's activity has no stop: the owner had stopped the
  containers in Docker Desktop, all at once.
- The run's lock (`server-127.0.0.1-25565.lock`: pid 2268, hostname `voxelborne-box`, job
  `npm run agent (Toby)`) and its seat file stayed. The seat's last heartbeat was 2.3 s before the
  container's end: no orderly end ran.
- The next day, with the server and the box up again and no run in the box, the Launch form showed
  server 1 as "one more agent beside npm run agent (Toby)" and refused a bot named Toby there
  ("Toby plays on server 1 already: an agent beside it needs a name of its own"). With another name
  the supervisor refused the start: "server 1's lock is held by a process of the box (...), but no
  run container of the box is on it: a run that was killed left it. Clear it on Running if no run of
  the box uses the server".

## The cause

- **Why the run was killed.** A run's container joins the box's container for its network and its
  processes (`compose.agent.yaml`: `network_mode` and `pid` `container:voxelborne-box`). When the
  box's container stops, every process that shares its processes is killed outright. Tried with two
  containers of the box's image (`sleep 300` each, the second with `--pid container:<first>` and
  stop signal SIGINT): `docker stop` of the first ended the second 7 ms later with exit code 137.
  So a stop of the box before its runs, or with them, is no Ctrl-C for the agent: nothing of its
  end runs, and the lock stays. `npm run box:down` and the Box card's Stop stop the runs first for
  that reason; Docker Desktop's stop of the project does not.
- **Why the lock held.** A lock is looked into only on the machine that wrote it, and the box is
  one of its own: the PC reads a lock of the box as held for good (ctl2's review, point 7). The
  supervisor knew the case (no run container of the box is, or may be, on the server) and offered a
  button on Running for it, after a question. A start only named that button.
- **Why the form said an agent played there.** The form reads the server's lock: held by
  `npm run agent (...)` means an agent to sit beside (ag1). It did not ask whether the lock was one
  the box left behind, though the list of runs it is given says so (`boxLocks`).

## What `npm run up` does with such a lock

Nothing was to mend there: the start of `npm run up` asks no lock on the PC, and its agent takes
the server's lock inside the box, where the holder can be looked into (the same hostname, the
box's processes). Tried in the real box with the owner's left lock written again for the unused
pool server 16: read on the PC it is `held`; read in a container that joined the box it is
`dead` ("process 2268 is gone"), `tryAcquire` took it over, and after the release the file was
gone. So after a stop that killed its runs, `npm run up` starts as ever. Only a job on the PC
meets the lock as held: the supervisor (this round), and an agent, an eval or a test started on
the PC by hand with that server named, for which Running's button or deleting the file is the
way.

## The change

- `Runs.refuseServer` (`src/supervisor/runs.ts`): where a start met such a lock and was refused,
  it now clears it (`clearLeft`) and goes on as on a free server, with no `--beside`. Looked at
  again at that moment: the containers are read anew after the lock (a process of the box writes
  its lock inside a container that runs, so a run that took the lock since the start's first list
  is in the second one and keeps it: "a run of the box came onto server n ...: start again"), and
  only the file that still names the same holder is removed (`removeLockIfSame`, as the button).
  A lock that could not be removed and is still held refuses the start; one its holder gave back
  at that moment lets it go on.
- The activity has the line: `lock-clear` with the server, the run and who started it (`failed`
  when the file changed meanwhile).
- `RunsView.boxLocks[].startClears`: true for a lock of a process of the box, false for the lock of
  this supervisor's own step (ctl3's review, point 4: it tries that one again in the background,
  and a start is refused until then, as before).
- The Launch form (`LaunchForm.svelte`): a server whose lock a start clears is free ("up and free
  (a killed run's lock is cleared at the start)"), nobody is beside anyone there, a bot of the dead
  job's name is taken, and a line under the server says what will happen. Running's notice says the
  same; its button stays, for a lock no start meets.
- The review (`preview`, which asks Docker nothing) shows no `--beside` for a server whose lock the
  last list found left behind (`leftSeen`).
- Unchanged: a server's own actions (stop, settings, a reset, a check, a recording's status) count
  such a lock as in use until a start or the button has cleared it; the Box card lists it among the
  locks the box holds.

## Tests

- `src/supervisor/runsLeftLockCtl7.test.ts` (five, against the recorded Docker): the start of an
  agent of the dead job's name clears the lock and starts alone, with the activity's line and the
  review without `--beside`; an eval's start clears it too; nothing is cleared while another's run
  whose server is not known runs (the start is refused for the name, as before) or an agent's
  container is on the server (the start sits beside it); a run that came onto the server between
  the two looks keeps its lock; a lock that changed while it was cleared.
- `runs.test.ts` (review 7) and `runsReview5.test.ts` (review 4) follow: the list's new field, and
  the start that review 7 expected refused is the new file's first case.
- With `runsBesideAg1`, `runsBuildServicesCtl6` and `runsHttp`: 53 of 53. `npm run typecheck`
  clean; `npm run check` in `pipeline/ui`: 0 errors in 758 files, and the page builds.
- `npm test`: 6068 tests, 6057 pass, 7 fail, 4 skipped. The seven: one each of
  `boxControl.test.ts`, `programs.test.ts` and `supervisor.test.ts` and `offLoop28c4.test.ts`, red
  on this Mac before the round, and three tests of timing that pass alone (`lavaHandover10z`,
  `offLoop28c3`, `vines19f5`; the Mac was under load, its memory at the warning level).
- The kill itself: two containers of the box's image, the second in the first one's processes;
  `docker stop` of the first ended the second 7 ms later with exit code 137.

## Open

- Not tried with the real supervisor and the real Docker: the owner's own lock had been removed by
  hand before the round (the file only, after a look that no run was in the box), and no run was
  killed again to see a start clear one.
- The form is the dashboard's build. The supervisor serves the PC's (`npm run build` in
  `pipeline/ui`; `npm run up` builds it when its sources are newer, the supervisor does not), and
  the code of a running supervisor is its start's: both need a new build and a new start. With an
  older page the form still refuses a bot of the dead job's name by itself; the supervisor's half
  alone clears the lock for a start that reaches it.
- A process of the box that is no one-off container of the `agent` service (a `docker exec` into
  the box by hand) is not in the supervisor's list: its lock would read as left behind. Nothing of
  the project starts one.
- The seat file of a killed run stays until an agent process on that server tidies it; it is stale
  after 30 s and read by nobody as an agent.
- A task the killed agent was working on stays in its queue as begun; what the next start of that
  agent does with it is the queue's rule and was not looked at here.

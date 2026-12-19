# up2: `npm run up` renews a box that runs the code of an older commit

2026-12-09. The owner's word: "`npm run up` should see by itself when the image is older than the current commit,
so that I need one command only."

## The case

After each round I had told the owner that a change reaches the agent only after `npm run box:up` and `npm run up`.
Looked at, that was half wrong, and the half that was right was worse than said:

- **The agent's own container had the checkout's code all along.** `npm run up` starts it as a one-off container
  with `--build` (`runArgs` in `src/container/box.ts`): the image is built from the checkout at every start, cached
  when nothing changed. So `npm run up` alone was enough for the agent, files not yet committed included.
- **The box's two containers that stay were never renewed.** The forwarder (`voxelborne-box`) and the dashboard
  (`voxelborne-box-dashboard-1`) keep the image they were started from. A box that runs was "left as it is" by
  `npm run up` and by `npm run box:up` alike, so only `npm run box:down` first brought new code to them. On
  2026-12-09 both ran the image of `edfb135c` (pvp1, of the day before), eleven commits behind the checkout:
  the dashboard's pages and the control service were that old.

## The change

`npm run up` (`boxUp` in `src/up.ts`) now asks a running box which commit it is of and compares it with the
checkout's:

| The box that runs | No run in it | A run in it |
| --- | --- | --- |
| of the checkout's commit, with the ports this start needs | left as it is | left as it is |
| of another commit | renewed (down, built, up), said in a line with both commits | left as it is, said in a note: its dashboard and forwarder stay the older code, the agent started now has the checkout's; the next start with no run in it renews it |
| lacks a port this start needs (sw2, as before) | renewed | the start is refused |

The decision is two pure functions in `src/container/box.ts`: `boxBehind(checkout, running)` and `boxMove(...)`.

**How the box's commit is read.** From the running containers themselves: the image holds
`src/stats/archived-version.txt` (`<commit>|<date>|<subject>`, written by `docker/agent.Dockerfile` from
`BOX_CODE_VERSION` for the run statistics), read with `docker exec ... cat`. Not from the image, for two reasons
found by trying on Docker Desktop:

- two builds of the same checkout a second apart, fully cached, got two different image ids, so "the box's image
  is not the newest build" says nothing;
- the image a running container was made from can no longer be inspected by its id once its name went to a newer
  build ("No such image").

One commit that begins the other is the same (git's short commit grows with the repository). With no git (a
snapshot of the code) or a container that cannot be read, nothing is said and nothing renewed.

`npm run box:up` still leaves a running box as it is; it now names both commits when they differ and says that
`npm run up` renews the box by itself.

## Tried

- `src/container/box.test.ts`, two tests of the decision (15 of 15 in the file).
- On the owner's Docker (macOS, Docker Desktop), with `npm run up -- --no-agent` (no bot, no model, the Minecraft
  server not touched):
  1. the box of `edfb135c`, no run in it: renewed; both containers then of the checkout's commit, the dashboard
     answering;
  2. again: "the box is up already and is left as it is";
  3. a commit later, with an idle one-off container in the box (`npm run box -- --no-build node -e ...`): the note,
     the box left as it was;
  4. once that container had ended: "the box runs the code of dfd53516 (2026-12-09), this checkout is at
     bd3ab12d (2026-12-09), and no run is in it: renewing it", and both containers of the new commit.
- `npx tsc --noEmit -p .` clean. The full `npm test` was not run again for this round (the change is in
  `src/container/box.ts` and `src/up.ts`; `box.test.ts` and `upStop.test.ts` ran: 18 of 18).

## Open

- Files changed since the commit are not seen: the image names its commit only. The agent's own container has them
  (it is built from the checkout), the dashboard and the forwarder get them with the next commit's start or with
  `npm run box:down`.
- Every commit renews the box at the next start, also one that changed nothing the box runs (a record, a test):
  about ten seconds in which the dashboard's page reconnects.
- A run in the box that never ends keeps the box old; the note says so at each start.
- Windows was not tried.

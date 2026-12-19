# Round site2: the ground kept clear is the world's

Directly on `main`, in the owner's session of 2026-12-10, while an agent of `npm run up` played on pool server 1 (the box).
Another session changed docs and usage texts in the same checkout at the same time; this round's commit holds only its own
hunks.

## 1. The case

The owner, testing `npm run agent` in the beach village's world (`memory/world-b5b04c3088a82c4b`): "and right now he's taking
down a building built a few days ago to get wood, I thought buildings are locked and must not be taken down".

`runs/2026-12-10_agent_Dieter.jsonl`: after his death at 1815 s Dieter's plan step was "Rebuild a safe travel kit at
spawn" (`*_log` 8 or more). At 1828 s at (150, 64, 70) he ran `mc.collect('*_log', 24, { maxDistance: 64 })`: 27 logs in 120 s,
then a second collect from (163, 61, 65). Within that reach stand the settlement of 2026-12-08 (`plan_4b076b7da2090028`: the
gable house at (145..152, 62..68, 42..48) and the hip-roof house at (137..147, 62..69, 53..61), both `applied`, framed in oak logs)
and Dieter's own beach house (`design-2`, (122..136, 64..73, 20..34), `build_structure` of 2026-12-08).

## 2. The cause

`src/body/keepClear.ts` closes a settlement's buildings to `mc.collect`, `mc.mine` and `mc.place` for every agent and every task
(w17 `guardedAt`). Its registry was a `Map` of the process. Only the build tools fill it: `PackageTools.hold` and `heldPlan` (a
settlement's tools, in a building task), `BuildTools.keepSite` (an agent's own designs and builds). Dieter's process was a new
one, its task had no building group (`agent_task_route` `groups: []`), so no tool ran and the registry was empty: the houses were
logs like any tree.

## 3. The change

- `src/body/keepClear.ts`: `storeKeepClear(fn)`, told every change (`keepClear` and `keepClearFrom`, so a worker's relayed change
  too); `restoreKeepClear(entries)` puts entries back without storing or relaying them; `keptBy(owner)`.
- `src/brain/memory/sitesFile.ts` (new): the world's `sites.json`, `{ owners: { <owner>: { sites, at } } }`. `SitesKeeper` writes
  one owner at a time under the file's lock (a town's site managers are processes of their own in one world), skips a list the
  file has already (a settlement's poll names its sites every 10 s), takes an owner out on an empty list, and tries a write again
  after 2 s when the lock was held (an agent waits only briefly for one). Damaged entries are left out, a damaged file is kept
  aside. `keepSitesOfWorld(root, world)` reads it, restores it and installs the store.
- `src/brain/cli.ts`: right after the world is entered (before any agent starts) `keepSitesOfWorld`, with a console line;
  `close()` at the process's end writes what is pending. Workers do not write (their main process writes what they relay); an
  eval run never comes here.
- `src/build/agentTools.ts` `keepSite`: the owner's list is named whole, so the builds of before (restored) are read into
  `ownSites` first; a new build no longer drops them.

The planner is not asked at the start: its settlements are every world's (MrBob's town of server 7 lies in the same planner), and
their boxes would close ground where they do not stand.

## 4. Tests

- `src/brain/memory/sites2.test.ts` (6): a box named in one process closed in the next; owners written one by one, an unchanged
  list not rewritten, an empty one taken out; a relayed change stored, a restore not; a held lock tried again; damaged entries and
  file; an agent's earlier build kept beside its new design.
- `npm run typecheck` green. `npm test`: 5251 tests, 4 red; the three supervisor tests (Windows paths and taskkill, a remake's
  compose call) are red on HEAD too (a copy of HEAD's `src`), and `lavaHandover10z` (a timing of 197 ms) was green when run again.
- No server test: the body's part is a hook that does nothing without a store; no run with a model.

## 5. The world of the case

The two houses of `plan_4b076b7da2090028` (their package boxes, as `sitesOf` names them) and the beach house (`build:Dieter`,
`stands`) were written into `memory/world-b5b04c3088a82c4b/sites.json` once by hand (a scratch script on the same code), so that
the next start of the agent knows them.

## 6. Open

- An agent's own build that stands closes no box (as since site1): outside building work `mc.collect` may still take the beach
  house's blocks. Whether own builds close their box as a settlement's buildings do (then "tear the house down" by hand is refused
  as it is for a settlement's) is the owner's to decide.
- Buildings of before this round are known only once a building task holds their settlement again (or by an edit of the file).
- A site of a plan that was given up stays in the file; nothing takes it out but its owner naming it anew.

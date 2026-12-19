# boxlock1: a stale lock whose pid is a thread's in the box

## 1. Case

The owner's game of 2026-12-11 (cancel1's test in the game). The agent of `npm run up` was ended by force when its
terminal was closed (exit 137) and left server 1's lock behind: pid 171, hostname `voxelborne-box`.
The next `npm run up` made the box anew for the next commit and started the agent in it, and the agent refused the
server: "server 1 (127.0.0.1:25565) is in use by npm run agent (Toby) (pid 171 in /app, since ...)". No agent
process ran anywhere (`docker ps`, the box's `ps`); the lock was moved aside by hand (renamed with the suffix
`.stale-cancel1`) and the start went on.

## 2. Cause

`holderState` (`src/server/lock.ts`) reads a holder as dead when its pid is gone or runs with another start. The box
has no machine id, so its locks are judged by the hostname, which every container of the box shares; the pid is looked
at in the new box's pid namespace. There, on Linux, `kill(id, 0)` answers for a thread's id as for a process's, while
`ps -o etime= -p <id>` finds no process under it: `alive` true, `startedAt` null, and a start that cannot be read counts
as the holder. So a stale lock whose pid had become a thread's id was held for as long as that thread lived.

In the box thread ids are most of the ids in use: a probe in a one-off box container counted 171 thread ids (Node's and
esbuild's) against about 25 processes, and every one of them gave `alive true, startedAt null, held`; every process id
gave `dead` against the stale holder. Pid 171 was very likely a thread of the new agent's own Node process (the
dashboard's processes end at 91 in a new box, and an agent's start uses about 50 ids).

A first idea, telling boxes apart by their pid namespace (`/proc/self/ns/pid` written into the lock), was written and
dropped: it adds a mechanism where one probe was wrong.

## 3. Change

`systemProbe.alive` reads the "Tgid:" line of `/proc/<id>/status` first (`threadGroupOf`): an id whose thread group is
another's is a thread, not the holder, and is `false`. Where there is no `/proc` (macOS, Windows) or the id is gone,
nothing changes.

## 4. Tests

- `src/server/lock.test.ts`: `threadGroupOf` on a thread's and a process's status, and this process alive (8 of 8).
- The lock's users' unit tests (`servers.test.ts`, the supervisor's nine): 103 of 105; the two reds
  (`stop and remake ...`, `the guard and taskkill ...`) are red without the change too.
- In a one-off box container (`npm run box -- npx tsx <probe>`): every thread id now `alive false`, `dead`; the box's
  processes 1 and 7 and the probe itself `held`; `ServerLock.acquire` over a lock file of a thread's id (21) took it
  over: "process 21 is gone".
- `npm run typecheck`.

## 5. Open

- A stale pid that is a process again with a start within 3 s of the holder's, or one that ends between `kill` and `ps`
  (a healthcheck's), still reads as held: not seen.
- An agent killed outright still leaves its lock; it is taken over at the next start, now in the box as well.

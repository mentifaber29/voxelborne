# Round up1: `npm run up` brings the Minecraft server along

The owner, 2026-12-08:

> does it still make sense to put the actual minecraft server into npm run up too? so that it checks
> whether a server is already running on the default port where he could join, and if not, starts
> the server too?

and, to the design that was put to them: "yes, build it in, also make sure the docs are up to date
with the changes here".

After sw2 one step was still by hand before `npm run up`: `npm run server:up`. Without it the box
came up, the agent started and then failed to join, a minute into the start.

## The change

`src/server/ensureServer.ts` (`ensureServer`), called by `src/up.ts` as step 2b, before `/v1`, the
box and the agent:

1. **Where.** The place the agent will join, read the way the agent reads it (`selectServer`):
   `MC_SERVER` or `--server` (default 1, game port 25565), or `MC_PORT` and `RCON_PORT` of the
   shell, on `MC_HOST`.
2. **A server answers there** (one connection attempt): it is used as it is, whoever's it is.
   - The pool's own container still starting (`health: starting`; it takes connections before its
     world is there): waited for.
   - The pool's own container out of heap (`outOfMemorySince`: it takes connections and no
     player, and Docker calls it healthy): refused, with `docker restart <name>`.
   - No container of the pool on that port (the owner's own server): used, and a line says that
     the build aids' console does not reach it.
3. **Nothing answers**: the pool server of that number is started as `npm run server:up` and
   `npm run servers:up` start it (`planStart`, `executeStart`: compose for one that does not
   exist, `docker start` for a stopped one) and waited for until it is healthy and its port
   answers, 15 minutes at most (a first start downloads the server).
4. **Refused, in red, with nothing started**:
   - `MC_EULA` is not `TRUE`: the EULA is the owner's to accept; the text names the line to set;
   - `RCON_PASSWORD` is missing (compose needs it);
   - Docker does not answer;
   - one more server does not fit into Docker's memory beside the ones that run (`memoryFit`);
   - the place is not this PC's pool: another `MC_HOST`, or ports outside the pool.
5. **Never stopped.** The server stays up when the command ends, as the box does; the closing line
   names the command that stops it.

Not asked with `--mode agents --no-agent` (no bot joins). In admin mode it is asked for the
observer's server. `--servers <n>` still starts the pool before it. On macOS a line says when the
system is short of memory (`kern.memorystatus_vm_pressure_level` of 2 or more); it is a note, never
a refusal.

An eval, the server tests and `npm run agent` itself are as before: an eval and the tests make
their own servers (fw1), and `npm run agent` joins what is there.

## Tests

`src/server/ensureServer.test.ts`, ten tests on the fake Docker (`src/server/fakeDocker.ts`): a pool
server that answers; the owner's own server on the port; nothing answers (compose with the ports
and the world's directory, waited for); a stopped container started; no EULA; another host and
ports outside the pool; Docker missing and too small; out of heap; still starting, a start that
fails and a port that never answers; `listening` on a real socket.

`npm run typecheck` clean; `npm test` as before the round but for these ten.

## Tried by hand (macOS, Docker 29.8.1, no model)

- `npm run up -- --skip-ui -- --list` with pool server 1 running (an agent of the owner's was in
  the game on it): "pool server 1 (127.0.0.1:25565) answers and is used as it is", then the box
  left as it is and the agent's container; the running agent was not touched.
- `MC_SERVER=9 npm run up -- --skip-ui -- --list` with no server 9: the compose project
  `voxelborne-server-9` was made with a new world in `server-data-9/` and was healthy before the
  agent's container started. (Meant as the EULA check, with `MC_EULA=` in the shell: an emptied
  variable does not win over `.env`'s value, `settingsNow` in `src/up.ts`. The server and its
  world were removed again.)
- `ensureServer` with the real Docker and changed settings, nothing started: no EULA, no
  `RCON_PASSWORD`, another host (192.0.2.1): the three refusals as written.
- The machine was at memory pressure level 2 throughout: the note was printed.

## Open

- No bot joined a server that this command started (the check above ended at the queue's list).
- A first start on a machine without the server's image, and anything on Windows, are untried.
- The owner's own server on the port (no container of the pool) is covered by the unit test only.
- `--no-agent` in agents mode starts no server even with building on; the planner then has no
  world until an agent is started some other way, as before.

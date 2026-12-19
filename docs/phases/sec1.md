# sec1: a security check of the repository, and its two mends

2026-12-11 and 12. The owner's words: a short security check of the repository for anything that stands out, as
fast as possible, with as many sub-agents as needed, in six minutes. Then: the project becomes open source and
runs locally at its users; it has to be safe from outside and in its packages. Then: update `pipeline/ui`, check
its build, and mend the Host and Origin gap of the world API.

## The check

A sweep by pattern and by reading the places the patterns found, not an audit.

- **Seven sub-agents**, read-only, one area each: the HTTP services' attack surface; command and RCON
  injection; the sandbox for the model's code; Docker, compose and CI; the cloud's run scripts; the Python
  pipeline and the dashboard's page; dependencies and the supply chain.
- **My own scans**: the tracked files and the diffs of all 4,628 commits for the usual key formats (four model
  providers', GitHub's, AWS's, private key blocks), and the names of all files ever committed; the two secret
  values of the local `.env` against the tracked files (never shown); the ignore rules, the remote, git's
  hooks, the key files' modes; the uncommitted changes of that hour (mount2); the ports listening on the Mac.
- For this record the statements below were held against the code once more, and `npm audit` asked again.

### Clean

- **Secrets.** The strings with a key's form stand in five test files (`src/brain/llm/anthropicClient.test.ts`,
  `chatClient.test.ts`, `geminiClient.test.ts`, `openaiClient.test.ts`, `src/core/setupSkill.test.ts`) and are
  made up (they spell `abc`, `123`, `test`); no commit of the history has one in any other file. No `.env`, key
  file or `llm-providers.json` was ever committed. The model's key and the RCON password of the local `.env`
  stand in no tracked file, and the RCON password is not the example's. `.env`, `llm-providers.json`, `memory/`
  and `runs/` are ignored. No hook, no token in the remote's address; the repository on GitHub is private.
- **The dashboard and the supervisor** bind 127.0.0.1, check `Host` on every route and `Origin` on writes; the
  supervisor asks for its pairing key; the page's files are held to their directory (`src/control/staticPage.ts`).
- **Commands.** No shell command with a value from outside (a sub-agent's reading); player names in RCON
  commands are held to `^[A-Za-z0-9_]{1,16}$`; no `eval` and no `new Function` in `src`, and `node:vm` only in
  `src/body/program.ts`.
- **The sandbox.** No way out found (a sub-agent's reading): no host object in the context, code generation
  from strings off, every call across as JSON.
- **Docker.** RCON, the box's dashboard and its world API port are published on 127.0.0.1; compose refuses to
  start a server without `RCON_PASSWORD`; the box runs as `node`, read-only, with no capability,
  `no-new-privileges` and no Docker socket.
- **The pipeline.** The `/v1` token is compared in constant time, a stored blob's path is held to its root, an
  upload's size is capped; no `shell=True`, `os.system`, `eval`, `pickle` or `yaml.load` in `pipeline/src`. The
  page's one `{@html}` draws a fixed table of icons (`pipeline/ui/src/ui/Icon.svelte`).
- **The cloud.** The key file goes by scp through Google's tunnel and is installed with mode 600 for the run's
  user; a bot's name, a batch's name and a seed are held to strict forms; Node's download for the image is
  checked against its published checksums.
- **Packages.** The three lockfiles (165, 81 and 173 packages) take every package from registry.npmjs.org with
  an integrity hash; the three `package.json` have no install script, no dependency from a URL or a git
  address, no `*` or `latest`.
- **On the Mac at that hour**: of the project only a test server's game port (25801) listened on every
  interface, as meant.

### Found

| What | Where | Weight | What became of it |
| --- | --- | --- | --- |
| The world API checks neither `Host` nor where a request comes from, and its token is optional | `src/build/worldApi.ts` | low (rated medium until its routes were read) | mended, below |
| `npm audit`: 3 high in the dashboard's build tools (vite 8.2.2, devalue 5.9.2, source-map-js 1.2.1) | `pipeline/ui` | none for a user, who never runs its dev server | mended, below |
| **The `/v1` service and the planner check neither `Host` nor `Origin`** (no middleware in either; read, not run). Seen only while this record was checked: the answer to the owner had said that the world API alone asked nothing | `pipeline/src/building_inference/api/app.py`, `pipeline/src/settlement_planner/service/app.py` | the same kind as the world API's, while building is on: a page whose name is pointed at 127.0.0.1 is answered as the planner's own page is. What a page's blind request can start there was not looked at | mended in sec2 ([`sec2.md`](sec2.md)) |
| With no key set the `/v1` service admits every caller, and no route of the planner asks for one (by a search; its routes were not read) | `pipeline/src/building_inference/api/app.py:59` | none from another machine: both bind 127.0.0.1 unless `PIPELINE_HOST` or `PIPELINE_PLANNER_HOST` says otherwise | open |
| `npm audit`: 1 high, 2 moderate: vite 5.4.21 and esbuild 0.21.5 under vitepress 1.6.4 (the dev server's: among them that any site can ask esbuild's dev server and read the answer) | `guide` | only while `npm run dev` runs there | open: npm has no fix, VitePress 2 is an alpha |
| `npm audit`: 6 moderate, all one advisory (`uuid` before 11.1.1: v3, v5 and v6 with a buffer of the caller's) through mineflayer's login libraries, which call `v4` only; 1 low (esbuild 0.27.3 under tsx: its dev server on Windows, which nothing here starts) | root | not reachable | open: mineflayer 4.39.0 is the newest. **Never `npm audit fix --force` there: npm's fix is mineflayer 1.4.0.** The low one has a fix without a leap; not taken, tsx runs every command of the project |
| The run's VM and the image's VM have `--scopes=cloud-platform` | `src/cloud/plan.ts:344`, `:366` | medium for the owner's own runs: the agent runs there without the box, and code out of the sandbox gets the service account's token | open; what the token may do is the account's roles, which are not in the code |
| `--env` refuses a secret by the ending of its name only (`..._KEY_2` passes) and the job is metadata | `src/cloud/plan.ts:201` | low | open |
| The job's `code` is pasted between single quotes into the text of a `bash -c`: a value with a quote in it would run as a command | `cloud/vm/start.sh:36` | low: only who may write a VM's metadata | open |
| a checkout's `.env` readable by every local user (mode 644) holds the model's key | the user's machine | low | `chmod 600 .env`, then one `npm run up` (the box mounts it) |
| Python's dependencies are ranges with no lockfile | `pipeline/pyproject.toml` | low | open |
| `build.yml` has no `permissions:`; actions and images are named by tag, the servers' mods by version | `.github/workflows`, `compose.yaml`, `docker/agent.Dockerfile` | low | open |
| A program blocks the process after its first `await` (known, AGENTS.md section 14); read and not run: a rejected promise of a program that is not of its realm's kind is thrown again by the rejection guard, which ends the process; no cap on memory in the context | `src/body/program.ts:396`, `:198` | the agent against itself, no way out of the sandbox | open |

### Not looked at

The supervisor's routes that build Docker's arguments from a request; the planner's routes; `runs/` for a key in
a trace; Google's side (the bucket's rights, the firewall, the account's roles); key formats beyond the usual
ones.

## The world API

It listens on 127.0.0.1, which keeps other machines out and not the browser on the same PC: a page of any site
can send requests there, and a page whose name is pointed at 127.0.0.1 (DNS rebinding) is let read the answers.
The dashboard and the supervisor refuse both; the world API (w5) asked nothing. What a page could do:

- **Read**, by rebinding: the ground and the blocks round the bot (`/world/terrain`, `/world/capture`).
- **Load**, blind: a survey may be 2048 by 2048 columns, read through the bot in the agent's own process (in
  slices since ct4), and the planner's own questions wait behind it (one request at a time).
- **Write**: nothing with an agent's bot (`/world/apply` and `/world/undo` are refused without a placement). In
  admin mode only while a placement window is open, which is opened in the backend's terminal and never over
  HTTP; over HTTP a page could shut it.

It runs only with building on (`AGENT_WORLD_API_PORT`), or as `npm run world-api` and the admin backend.

**The change** (`worldApiRefusal` and `worldApiNames` in `src/build/worldApi.ts`, pure; `startWorldApi` asks them
first):

1. A request is answered only under one of the API's names: `127.0.0.1`, `localhost` or `[::1]` with its port
   (421 `wrong_host` otherwise, as the dashboard answers). Bound to an address of its own (`host`, which no caller
   sets today) it answers under that too, and bound to all of them under each address of the machine.
2. No request that a browser marks as a page's is answered (403 `from_a_web_page`): an `Origin` that is not the
   API's own, or a `Sec-Fetch-Site` other than `same-origin` and `none` (an address typed into the browser).

Decisions in it:

- **`Sec-Fetch-Site` beside `Origin`.** A browser sends an `Origin` with a write and with a fetch that wants the
  answer, not with an image or a `no-cors` fetch: the blind survey has none. The dashboard and the supervisor
  were left as they are: they serve a page, whose own requests carry these marks.
- **Before the token, the body and the reader**: a refused request reads nothing of the world and none of its
  body is parsed.
- **Written to the log once a minute**, the refusals between counted (`unsaidBefore`): the log is the agent's
  trace, and a page that keeps asking is not to fill it. What is said of a header is cut at 120 characters.
- **No `application/json` asked for**, which the dashboard asks of a write: the `Origin` rule covers a browser's
  write, and a client that sends JSON without the header keeps working.
- The token stays optional, as it was.

The clients are not touched. The planner's (`settlement_planner/world_client.py`, httpx: the only place of the
pipeline that asks the world API over HTTP) and Node's fetch send neither mark. The planner is given
`http://127.0.0.1:<port>` (`src/up.ts`; its own default is `http://127.0.0.1:8767`). Into the box the forwarder
passes TCP from the container's addresses to 127.0.0.1 at the same port (`src/container/portForward.ts`), so
the `Host` a world API in the box sees is the planner's own `127.0.0.1:18770`. The dashboard's page asks the
planner, never the world API.

## `pipeline/ui`

`npm audit fix` there (no version leap; only `package-lock.json` changed): vite 8.2.2 to 8.4.2, devalue 5.9.2 to
5.9.4, source-map-js 1.2.1 to 1.3.0, and with them rolldown 1.2.6 to 1.4.0, postcss 8.5.26 to 8.5.35, nanoid
3.3.18 to 3.3.20. Two packages are new, both optional: rolldown's `@rolldown/binding-wasm32-wasi`, and vite's
`napi-windows-process-start-time` 0.1.0 (Windows only, no install script, by a maintainer of Vite). Every entry
is from registry.npmjs.org with its hash.

What the advisories were: vite's six are its dev server's (files outside the allowed directory served, or their
first bytes shown; a script of another origin through an own middleware; three in the helper that opens an
editor, the high one on Windows only); devalue's seven are about serialising and parsing hostile data (four of
them high); source-map-js's one is a made-up source map that holds the event loop. A user's dashboard is built
once in the image with `vite build`; the dev server never runs there.

## Tried

- `src/build/worldApi.test.ts`: two new tests (the rule as a pure function; over HTTP with the headers a page
  sends: 421 for a foreign `Host`, 403 for a `Sec-Fetch-Site` of `cross-site` and for a foreign `Origin`, the
  reader not asked once, one line in the log; then the same requests without a mark answered). With
  `src/build/adminWorld.test.ts`, which places and takes back over HTTP: 11 of 11.
- `npm run typecheck` clean.
- `npm test`: 5,573 tests, 5,564 pass, 4 skipped, 5 fail. Three are the supervisor's that fail on this Mac before
  the round too (Windows paths: `boxControl.test.ts`, `programs.test.ts`, `supervisor.test.ts`). Two are the
  body's (`lavaHandover10z.test.ts`: escape_lava 213 ms after the cut; `vines19f5.test.ts`: its `wall24` line
  `reached` where the test expects it held); both passed when their files were run again alone, neither reaches the world API, and
  the suite ran beside the browser check and another session's work in the same checkout (mount2, uncommitted).
  Why 19f5 failed in the suite was not looked into.
- **The planner's own client** (`HttpWorldTransport` from the pipeline's environment) against a world API over a
  made-up world: `/world/blocks`, `/world/terrain`, `/world/capture` answered, by `127.0.0.1` and by `localhost`;
  httpx sends neither `Origin` nor `Sec-Fetch-Site`; with a foreign `Origin` 403, a foreign `Host` 421, the
  mark `cross-site` 403, and the planner's error for a refusal names the reason.
- **A real browser** (the desktop app's own, Chromium) against the same: the address typed in is answered; from
  that page (`http://localhost:<port>`) a `no-cors` GET, a `no-cors` POST and a fetch to
  `http://127.0.0.1:<port>` were sent and refused (the log: `from_a_web_page`, `Sec-Fetch-Site "cross-site"`; no
  survey and no capture for them), the same-origin fetch was answered.
- `pipeline/ui`: `npm ci` as the image does it, `npm run build` (built), `npm run check` (755 files, no error,
  no warning), `npm audit` (none).
- After the record's corrections (a comment in `worldApi.ts`, the documents): the two files above and the two
  tests that read `AGENTS.md` (`src/core/guide.test.ts`, `src/core/setupSkill.test.ts`) 29 of 29, the typecheck
  clean.

## Open

- **The `/v1` service and the planner** ask a request for neither its `Host` nor its `Origin` (the table above):
  the same mend is theirs, with their own page and the agent's requests kept working. Mended in sec2
  ([`sec2.md`](sec2.md)).
- No run with a planner: no building task asked the world API through the box since the change. Asked through
  the box with a made-up world by the planner and its client on 2026-12-12 ([`sec2.md`](sec2.md)): answered, other
  names and pages refused. The image of the box was not built with the new lockfile (`npm ci` and the build ran on
  the PC).
- A world API asked under another name (through `host.docker.internal`, or a name of the machine in the DNS) is
  refused, and the answer names the names it has. Nothing in the repository asks it so.
- A browser that sends no `Sec-Fetch-Site` (Safari before 16.4) still has a blind GET answered into the void:
  the page reads nothing, the bot does the survey.
- The names of a world API bound to all addresses are the machine's addresses when it starts, not an address it
  gets later.
- Everything in the table above that says open.

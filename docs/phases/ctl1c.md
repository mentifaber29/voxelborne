# Round ctl1c: the supervisor serves the dashboard; the box is data

Branch `claude/ctl1-supervisor-ac93b4`, on `8402343` (ctl1b after its second review). Follows
[ctl1b](ctl1b.md); the decision is the owner's (2026-11-25): the whole dashboard is served by the
supervisor on the PC, and the box's dashboard becomes a source of data only.

Why: whoever listens on the box's 127.0.0.1:8770 is the address a browser that opened the box's
dashboard trusts, and a program that got out of the sandbox in an agent's container can become that
listener (the containers share the box's processes, network and user: it ends the dashboard and
listens there, or an agent started while the dashboard is down takes 8770 by itself). A port on the
PC cannot be taken from a container. So the page that holds the key comes from the PC, and nothing a
container sends is ever more than data to it (this held only after the third review, section 7: a
download's name, the banner's links and a PNG's lifetime were the upstream's before).

What "done" means: the key lives only in the storage of the supervisor's own address, is sent only to
the supervisor, and no answer that the supervisor serves under its address can carry a script or a
page that did not come from the checkout's own build.

## 1. What was built

- **The supervisor serves the page** (`src/supervisor/http.ts`, `front`): on 127.0.0.1:8780, `/`,
  `/static/...` and `/overlay` from the checkout's build (`pipeline/src/settlement_planner/service/
  static`), with the "not built" page when there is none. The code is the control service's, moved
  into `src/control/staticPage.ts` (`servePage`, `UI_BUILD_DIR`, `FALLBACK_PAGE`), which both use, each
  with its own headers. One address for everything: `http://127.0.0.1:8780/`.
- **The supervisor is the front for the data.** `/control/...` (all but `/control/supervisor/...`)
  goes on to one dashboard: `SUPERVISOR_DASHBOARD_URL`, default `http://127.0.0.1:<BOX_CONTROL_PORT,
  else CONTROL_PORT, else 8770>`, loopback http only (`config.ts` `supervisorDashboard`). `/api/...`
  goes to the planner (`PIPELINE_PLANNER_URL`, default `http://127.0.0.1:8768`). Both through one
  function that the control service (its peers, its planner) and the supervisor share:
  `passOn` in `src/control/answerFilter.ts`. Of an answer only JSON, an event stream (passed chunk by
  chunk), a trace or a schematic (as downloads) and a PNG come back, with fixed headers, `nosniff` and
  `Content-Security-Policy: sandbox`; anything else, a redirect among it, is a 502. The key, cookies,
  Authorization, Origin and Referer never go on. A write is checked by the supervisor first (its own
  Origin, JSON for the dashboard) and goes on without an Origin, which the control service takes as
  its own page's. The dashboard behind it is not trusted: what it answers is data.
- **`/control/supervisor/...` is the supervisor's own**, the page's paths as they were. Its requests
  now come from the browser itself, so "a request with an Origin is refused" became "an Origin other
  than the supervisor's own is refused" (127.0.0.1 and localhost with its port; [::1] since the third review no more; no development
  origin). The Host check stays first; the key is needed as before, reads too; `hello` (is this the
  supervisor's page, and which dashboard it reads) needs none. The pairing commands stay at `/admin/...`
  with the admin token and no Origin at all, and are 404 under `/control/supervisor/`.
- **The control service passes nothing to the supervisor**: `src/control/supervisorProxy.ts` and its
  wiring in `server.ts` and `wire.ts` are gone, and with them `SUPERVISOR_URL`. Every
  `/control/supervisor/...` request to a control service is a JSON 404 that names where Control lives
  (`{"supervisor": "http://127.0.0.1:<SUPERVISOR_PORT>/#/control"}`).
- **The page** (`pipeline/ui/src/supervisor/`): the store asks `hello` once. On the supervisor's page
  it works as before; on a control service's page it sends no key and nothing more, drops a key kept
  there from before, and the Control page shows an `EmptyState` "Control lives at the supervisor" with
  the link. A code is sent to the supervisor's own page only.
- **The box has nothing of the supervisor**: `compose.agent.yaml` and `src/container/box.ts` are as
  they were before ctl1 (no `SUPERVISOR_URL`, no mount, `BOX_OUT_PORTS` back to `8768`, no port
  added). The box needs no restart for any of this.
- **The pairing link** points at the supervisor's own address
  (`http://127.0.0.1:<SUPERVISOR_PORT>/#/control/pair/<code>`).
- **The page's policy** (`PAGE_POLICY`, `pagePolicy` in `src/supervisor/http.ts`):
  `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self';
  connect-src 'self'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self';
  frame-ancestors 'none'`, with `nosniff`. No `'unsafe-inline'` at all: the build's compiled
  templates hold no style attribute and no `<style>` (Svelte sets its styles through the DOM, which a
  policy allows), and every view ran under it. The one exception: a page of the build with an inline
  `<style>` block (the overlay's, the "not built" page's) gets that block's own SHA-256 in `style-src`,
  computed when the page is served (`inlineStyleHashes` in `staticPage.ts`). Without it the overlay's
  body was no longer transparent and clipped (tried: `overflow` came out `visible`).
- **The shell** (`pipeline/ui/src/Shell.svelte`, the least that point 7 needed): it asks the
  supervisor's `hello` beside the control probe. On the supervisor's page Control is open whatever
  else answers (true only since the third review: before, a dashboard that accepted and never answered
  held the whole page, section 7); with no dashboard behind it the page opens on Control, nothing in the menu is greyed
  out, and Overview, Agents, Usage, Run statistics and Settings show `supervisor/NoDashboard.svelte`:
  no dashboard answers at the address the supervisor asks, and how to start one (`npm run box:up`, or
  `npm run control`). The sidebar's foot says "no dashboard behind the supervisor".
- **The Vite dev server is no place for the key**: the supervisor takes no development origin. The
  Control page is tried on the supervisor's own page after `npm run build`; on the dev server it says
  that Control lives at the supervisor (its `/control` goes to a control service).

## 2. Security, rule by rule

| Rule | Code | Test |
| --- | --- | --- |
| The page and its files come from the build only; nothing outside it (traversal) | `staticPage.ts` `servePage` | `src/supervisor/front.test.ts` "the supervisor serves the page and its files ... and nothing outside the build" |
| The page's policy: its own scripts, nothing inline, its own address, no worker, no frame, no other base or form target; an inline `<style>` of the build by its hash only | `http.ts` `PAGE_POLICY`, `pagePolicy`; `staticPage.ts` `inlineStyleHashes` | `front.test.ts` "the page's policy", "a page's inline `<style>` is allowed by its own hash only"; live: every view and the 3D tab, no violation |
| An answer of the dashboard or the planner is data: a page, a script, a redirect or another type is a 502, never HTML under the supervisor's address; JSON and a stream come back with fixed headers, `nosniff`, `sandbox` | `answerFilter.ts` `answerHeaders`, `passOn` | `front.test.ts` "the dashboard's answers come back as data"; `src/control/proxiedAnswers.test.ts` |
| The key, cookies and Authorization never go on to the dashboard or the planner | `answerFilter.ts` `requestHeaders` | `front.test.ts` "the key, cookies and Authorization never go on" |
| A write under `/control/...` from a foreign Origin (a development one too) is refused; one from the supervisor's own goes on without an Origin; the dashboard gets JSON only | `http.ts` `writeRefused` | `front.test.ts` "a write to the dashboard" |
| `/control/supervisor/...`: the Host first, a foreign Origin 403, no key 401, a key 200; `hello` needs none | `http.ts` `front`, `own` | `front.test.ts` "the supervisor's own routes"; `http.test.ts` "another Host is refused before anything else; an Origin other than its own is refused" |
| The pairing commands are unreachable under `/control/supervisor/`; a request with an Origin (a browser's page) is refused at `/admin/...`, one without reaches the token check: the admin token is what protects them | `http.ts` `own` (404), `front` (`/admin` with no Origin), `admin` | `front.test.ts` "the pairing commands are not reached"; `pairing.test.ts` "the admin token makes codes ..." |
| A control service has nothing of the supervisor: `/control/supervisor/...` is a 404 that names it; no key or code goes anywhere | `src/control/server.ts` (the 404), no pass-through | `src/control/noSupervisor.test.ts` |
| The page sends a key only to the supervisor's own page; on another it drops one and sends nothing | `pipeline/ui/src/supervisor/supervisor.svelte.ts` (`hello`, `call`) | live: a control service's page sends only `hello` (404) |
| `compose.agent.yaml` names nothing of the supervisor; no port of it goes out of the box | `compose.agent.yaml`, `src/container/box.ts` | `src/container/box.test.ts` "the box has nothing of the supervisor"; `docker compose config` (below) |
| What ctl1, ctl1b and the second review built for the supervisor's own routes holds as it was (codes, keys, closed sets, locks, secrets) | `src/supervisor/*` | the suites of `src/supervisor/` (their requests now under `/control/supervisor/`) |

Rules of ctl1b that changed with this round: pairing is no longer refused by a read-only control
service (the page's writes to the supervisor no longer pass a control service; `CONTROL_READONLY`
binds a control service's own writes, which the supervisor's page still sends through it); the box's
dashboard no longer reaches the supervisor at all.

All new tests fail on 8402343 (run there in a worktree of their own: the nine of `front.test.ts`,
`noSupervisor.test.ts`, and the new box test with the one whose ports changed).

## 3. Checked

- `npx tsc -p tsconfig.json --noEmit`: clean. `npm test`: 1,994 tests, 1,992 passed, 2 skipped, none
  failed. `npm run check` in `pipeline/ui`: 0 errors, 0 warnings; `npm run build`: built.
- `docker compose -f compose.agent.yaml --profile run config` (reading): no service names a variable,
  a mount or a port of the supervisor (the word appears only in this worktree's own path); the box's
  `BOX_OUT_PORTS` is `8768`.
- Live, with a supervisor of my own (port 8781, its directory temporary), the pool read only, no click
  on Start, Stop or Restart:
  - **With the box's running dashboard behind it** (`SUPERVISOR_DASHBOARD_URL=http://127.0.0.1:8770`,
    reading only): Overview; Agents with a process opened (an eval run of the coordinator in the box,
    its state and event stream through the supervisor, the box's dashboard and its peer; "stream:
    live"); Usage; Run statistics; Settings shown, not saved; the Build pipeline with its 3D tab opened
    (three.js loaded, its canvas drawn; no planner running, so its `/api` answered 502); the kit;
    `/overlay`. No content-policy violation in the console under the final policy.
  - **The policy tried strict first**: the build under `style-src 'self'` without any exception ran on
    every view with no violation; the overlay's `<style>` was blocked, so it got its hash.
  - **Pairing on the supervisor's page**: `npm run supervisor:pair` printed
    `http://127.0.0.1:8781/#/control/pair/<code>`; the link filled the field and sent nothing, the
    click paired; the Control page showed the nine servers. Unpaired (asked first), then a typed code
    in lower case with a space: paired.
  - **With a control service of my own behind it** (8791, temporary memory and registry): the settings
    saved through the supervisor's page (`settings.json` written in the temporary directory), the
    budget reset (asked first; `budget.json` written there). The control service's own
    `/control/supervisor/state` with a key header: the 404 that names `http://127.0.0.1:8781/#/control`.
  - **The control service's own page** (8791) on Control: "Control lives at the supervisor" with the
    link to `http://127.0.0.1:8781/#/control`; its only request under `/control/supervisor/` was
    `hello` (404), and no key was kept.
  - **No dashboard behind it**: the page opened on Control and showed the pool; nothing in the menu
    greyed out; Agents, Usage and the others said that no dashboard answers at
    `http://127.0.0.1:8791`, and how to start one.
  - Afterwards: every process of mine ended, the temporary directories removed, the box and the pool
    as they were.

## 4. Not checked

- A process in the box answering wrong data on purpose, live: held by the unit tests (`front.test.ts`,
  `proxiedAnswers.test.ts`) only.
- The 3D tab with a planner and a building in it (no planner was running): three.js and its canvas ran
  under the policy, the drawing of a schematic did not.
- Settings or a budget saved through the supervisor into the box's dashboard (only into my own control
  service, on purpose).
- A dashboard on another machine or behind `localhost` instead of `127.0.0.1` (both loopback; the
  supervisor names its Host as it is configured).

## 5. Holes

- **A paired browser of before** (corrected after the third review). A browser paired in ctl1b was
  paired on a control service's address, which a container can serve; opening that page "so it drops
  the key" was the wrong advice. Since the third review `paired.json` is version 2, and a file of
  version 1 counts as nothing paired: those keys are refused at once, the supervisor says so once at
  its start, and the browser pairs again at the supervisor's own address. The key may still sit in
  that old origin's storage; it opens nothing.
- **Wrong data looks like data.** The box's dashboard, or a process a container lists, can show
  wrong agents, wrong usage, a wrong run; the page shows what it is sent. It cannot act on the
  supervisor or run anything under its address.
- **Spending codes.** A container reaches the supervisor's port through `host.docker.internal` and
  can spend a code's five tries; pairing then needs a new code. Guessing one stays out of reach.
- **The overlay's hash** is computed from the file at each request: a build that changes the overlay's
  `<style>` keeps working; a `<style>` that is not the build's cannot be in the file without write
  access to the checkout.
- **`localStorage` is on the PC's disk** in the browser's profile, as before.

## 6. Outside this round's files

`README.md` and `docs/plans/dashboard-control.md` (the starting session's): the dashboard's address is
now `http://127.0.0.1:8780/` (the supervisor's); the box no longer needs a restart for the supervisor.

## 7. After the third review

The third review of 12b5a1d found no way to read the key, send it elsewhere, or run a page or a script
that is not the build's under the supervisor's address. It found six points; each is fixed with a test
that fails on 12b5a1d: `src/supervisor/thirdReview.test.ts` cannot load there (its functions are
new), and the `[::1]` lines of `http.test.ts` assert the opposite of what 12b5a1d does (read from the
code; that file was not run there).

| # | Found | Fixed | Test |
| --- | --- | --- | --- |
| 1 | A download's name, its extension too, was the untrusted upstream's: a trace as `trace.cmd`, a schematic as `pk.hta` | `answerFilter.ts` `downloadName`: a trace keeps its name only if it ends in `.ndjson` or `.jsonl` (the agent names its traces `run-01.jsonl`, found live), else `trace.ndjson`; a schematic only if it ends in `.schem`, else `download.bin`; plain characters only | `thirdReview.test.ts` (1); live: a trace of the box's eval run through the supervisor came as `attachment; filename="run-01.jsonl"` |
| 2 | The supervisor's page showed the banner "this page's process has ended" with links built from the peers' data or to `http://127.0.0.1:8770/`, the one address a container can serve, where a typed code is redeemed from the box | On the supervisor's page the banner is text only: "The dashboard behind the supervisor stopped answering ...". The start-up line, `npm run supervisor:pair` and the Pair panel say that a code is typed only at the supervisor's own address, naming it | live: the banner after my control service behind it was stopped, no link in it; the panel's and the commands' words |
| 3 | A dashboard that accepted a request and never answered held the whole page, Control included: `passOn` had no limit and left an answer open when the upstream broke off; the shell started the router only after the probe and `hello` | `passOn`: 5 s until the upstream's headers (then 502), a body ends in 15 s (a download in 60 s) or is cut off, an event stream has no limit; an upstream that breaks off its body breaks the answer off. The shell starts the router as soon as `hello` says this is the supervisor's page and shows Control at once; the probe gets 8 s of its own | `thirdReview.test.ts` (3: silent, cut, and cut through the supervisor); the review's own stall test now answers 502 after 5 s and "cut" breaks off; live: a listener that accepts and stays silent behind the supervisor, the page showed Control after 65 ms |
| 4 | A passed PNG kept the upstream's cache lifetime on any path (`/control/state` as a PNG for years) | `imageCache`: a lifetime only on the image routes (icons, textures, a decision's images), at most a day, `immutable` dropped; any other path `no-store` | `thirdReview.test.ts` (4); `proxiedAnswers.test.ts` (the cap); live: `/control/icons/diamond` `public, max-age=3600` |
| 5 | A key paired in ctl1b on a control service's address stayed valid at the supervisor | `paired.json` is version 2; a file of version 1 counts as nothing paired, and the supervisor says so once at its start (pair again at its own address) | `thirdReview.test.ts` (5); live: the supervisor started on a version-1 file and said so |
| 6 | `[::1]` counted as the supervisor's own Host and Origin though it listens on IPv4 only; a file removed between the look and the read ended the supervisor (no error handler on the stream); `.env.example` said no container reaches the supervisor; the record said more than held | `[::1]` dropped; the page's files read with an error handler (the answer breaks off, the service goes on), and NTFS spellings (`index.html::$DATA`, `INDEX~1.HTM`, found by the review's own test) are no files; `.env.example` corrected (a container reaches the PC's loopback ports through `host.docker.internal`, can try codes and acts on nothing); this record's sentences corrected where they said more | `http.test.ts` (`[::1]` as Host 421, as Origin 403); `thirdReview.test.ts` (6) |

The second review's test R6 ("pair() with no code returns before any hashing") passes on 12b5a1d
because it asserts nothing: it only prints two timings, and passes on any code. Run there, it printed
about 25 µs per call with no code and about 28 µs with a live one, both mostly the reading of
`paired.json`. The fix holds: `pairingReview.test.ts` (7) asserts that a try with no code alive makes
the same constant-time comparison (against a dummy hash) as one with a code. The test was wrong, not
the fix.

Checked after the fixes: `npx tsc -p tsconfig.json --noEmit` clean; `npm test` 1,999 tests, 1,997
passed, 2 skipped, none failed; `npm run check` in `pipeline/ui` 0 errors, 0 warnings; `npm run build` built. Live,
with a supervisor of my own (8781, temporary directories), the pool read only, no Start, Stop or
Restart click: a silent listener behind it (the page on Control after 65 ms; `/control/state` a 502
after 5 s); pairing by the link and a click; my own control service behind it, the agents' view, then
that service stopped: the banner as text without a link; the box's dashboard behind it, read only: a
trace of its eval run downloaded through the supervisor as `run-01.jsonl` with `nosniff` and
`sandbox`, an icon with a lifetime of an hour; a supervisor started on a `paired.json` of version 1
said that its browsers count for nothing. Afterwards every process of mine ended and the temporary
directories removed.

Not checked: the trace link clicked in the page (the download's headers were read with curl); a
build running while a file is served (held by the unit test that makes the read fail).

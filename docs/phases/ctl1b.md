# Round ctl1b: the supervisor's secret is the browser's (a pairing link)

Branch `claude/ctl1-supervisor-ac93b4`, brought up to `c5aed6d` of
`claude/ui-redesign-composition-a59675` (a fast-forward over the merge of ctl1 and ui2). Follows
[ctl1](ctl1.md); the decision is the owner's, recorded in
[docs/plans/dashboard-control.md](../plans/dashboard-control.md), "The supervisor's secret".

Why: in ctl1 the supervisor's token was given to the box's dashboard, which added it to whatever the
Control page sent. A program that got out of the sandbox in an agent's container shares the box's
network, so it called the dashboard as the browser does and got everything the page can; the token
was most likely readable through the shared process list too, and a dashboard on the PC was reached
through `host.docker.internal`. What "done" means now: no container and no control service holds
anything that lets it act on the supervisor. Only a browser that a person at the PC paired does.

## 1. What was built

- **Pairing codes** (`src/supervisor/pairing.ts`). At its start the supervisor makes a one-time code
  (since the second review: only when no browser is paired, and only to a terminal) and prints a
  pairing link (`http://127.0.0.1:<CONTROL_PORT, 8770>/#/control/pair/ABCD-EFGH`) and
  the code alone. A code is 8 characters of Crockford's base 32 (no I, L, O or U), shown as two groups
  of four: 2^40 codes. Typed, case, spaces and the dash do not matter, and O reads as 0, I and L as 1.
  One code at a time; good for 10 minutes; used once; dead after 5 wrong tries. A wrong try, a code
  that expired, was used, died or was never made: the same answer (403, "wrong, used or expired").
  The code is compared as a SHA-256 in constant time (`timingSafeEqual`).
- **Keys.** A right code is answered once with a key of 32 random bytes (hex). The supervisor keeps
  its SHA-256, a label (`browser-1`, ...) and the time in `paired.json` of its directory (written
  whole, for this user only), so a paired browser survives a restart. A request's key is hashed and
  compared with every entry in constant time.
- **`npm run supervisor:pair`** (`src/supervisor/pairCli.ts`): a new code from the running supervisor
  (printed with its link); `-- --list` the paired browsers (label, when); `-- --forget <label|all>`.
  It proves itself with the supervisor's admin token, made at each start in `SUPERVISOR_DIR/token`
  (the token file of ctl1, now for this alone). With no supervisor running, `--list` and `--forget`
  work on `paired.json` itself; a code needs the supervisor, which holds it.
- **The supervisor's routes** (`src/supervisor/http.ts`): `POST /pair {code}` needs no key; every
  other route about the pool (reads too: the state, a log) needs a paired browser's key in
  `X-Supervisor-Key`, else 401 with `pair: true`, which tells the page to pair; `POST /unpair {}`
  forgets the key it carries. `POST /admin/code`, `GET /admin/paired`, `POST /admin/forget {which}`
  need the admin token (`Authorization: Bearer`), which is good for nothing else. The Host check
  comes first and a request with an Origin is refused, as before.
- **The control service holds nothing** (`src/control/supervisorProxy.ts`, `server.ts`, `wire.ts`).
  It no longer reads a token: `SUPERVISOR_TOKEN_FILE` is gone. It passes the browser's
  `X-Supervisor-Key` on as it came (only when it has the form of a key) and adds nothing; no other
  header of the browser's goes on, and `Authorization` never. The key is cut out of any answer that
  carries it; the pairing's answer, whose request carries none, comes back whole. A write is checked
  as before (read-only, the Origin, JSON), so a read-only service pairs no browser.
  `/control/supervisor/admin/...` is refused: the pairing commands are the PC's own.
- **The box** (`compose.agent.yaml`, `src/container/box.ts`): the dashboard is back on the agents'
  own volumes; no service mounts the supervisor's directory or names a variable of it but
  `SUPERVISOR_URL` (the dashboard's) and `SUPERVISOR_PORT` in it. `box.ts` no longer names
  `SUPERVISOR_DIR` to compose or makes it; it still adds the supervisor's port to the forwarder's.
- **The page** (`pipeline/ui/src/supervisor/`): without a key, or after a 401 that asks to pair (a
  forgotten key), the Control page shows "Pair this browser" (`PairPanel.svelte`): where the code is
  (the supervisor's terminal, or `npm run supervisor:pair`), a field for it, and a plain line when it
  is wrong, used or expired. `#/control/pair/<code>` paired by itself in this first pass (since the
  second review it only fills the field, and pairing waits for the click): the Control page reads its
  part of the address and takes the code out of it at once (`router.keep`, a replaced history entry). The key is kept in `localStorage` of the dashboard's address
  (`control.supervisorKey`), sent in its header with every request, never in an address and never
  shown. Paired, the header shows a "paired" badge and Unpair (asked first), which asks the
  supervisor to forget the key and drops it here.

## 2. Security, rule by rule

| Rule | Code | Test |
| --- | --- | --- |
| A code is single use, expires after 10 minutes, dies after 5 wrong tries; a new code ends the one before | `pairing.ts` `pair`, `newCode` | `pairing.test.ts` "a code pairs once", "a code expires after 10 minutes, and dies after 5 wrong tries" |
| A wrong try does not say whether a code exists | `pairing.ts` `pair`; `http.ts` `/pair` (one answer for every failure) | `pairing.test.ts` "a wrong try answers as a code that is not there" |
| A code has at least 40 bits, no look-alikes | `pairing.ts` `CODE_ALPHABET`, `newCode` (`crypto.randomInt`) | `pairing.test.ts` "a code is two groups of four" |
| The key is 32 random bytes; the supervisor keeps only its SHA-256 (a paired browser survives a restart) | `pairing.ts` `pair`, `writePaired` | `pairing.test.ts` "a code pairs once, and the key ... is kept only as its hash" |
| The key is in no answer but the one that makes it, in no log line, never taken from a URL or as a bearer | `http.ts` (`/pair`, the key header alone); `supervisorProxy.ts` (cut out of answers) | `pairing.test.ts` "the key comes once"; `supervisorProxy.test.ts` "the browser's key never comes back" |
| Comparisons in constant time: the code and every key as hashes of one length; the admin token as before | `pairing.ts` `pair`, `check`; `config.ts` `tokenMatches` | by reading (no timing test); `pairing.test.ts` holds what they decide |
| The pairing route takes `{code}` alone, a text of at most 32 characters, JSON only | `http.ts` `codeOf`, `writeBody` | `pairing.test.ts` "the pairing route takes {code} alone" |
| Pairing is refused when the control service is read-only (and from a foreign Origin) | `server.ts` `toSupervisor` (`writeRefused`) | `supervisorProxy.test.ts` "a write, pairing among them, is checked as the service's own"; "through to a real supervisor" |
| The supervisor refuses a request with an Origin and checks the Host first, `/pair` too | `http.ts` (before any route) | `pairing.test.ts` (the pairing route); `http.test.ts` (the rest) |
| Every request about the pool needs a paired key, reads too; without one 401 with `pair: true` | `http.ts` `route` | `http.test.ts` "no key, a wrong one, or the admin token alone"; `supervisorProxy.test.ts` "through to a real supervisor" |
| The admin token is good for the pairing commands only, not for the pool; a key is not good for the pairing commands | `http.ts` `admin`, `route` | `http.test.ts` (the token on `/state`, a log, a start: 401); `pairing.test.ts` "the admin token makes codes, lists and forgets; a key does not" |
| A forgotten key is refused at once when it is forgotten through the running supervisor (by label, all, or its own Unpair); a forget on the file (no supervisor running) holds from the next start, and a running supervisor reads a changed file again (second review, 3) | `pairing.ts` `forget`, `forgetKey`; `http.ts` `/unpair`, `/admin/forget` | `pairing.test.ts` "forgetting"; "the admin token makes codes ..."; `supervisorProxy.test.ts` "through to a real supervisor" |
| The control service holds nothing: no token read, no key of its own; it passes the browser's key header on to the supervisor alone, and only in a key's form. Before the second review this held for `/control/supervisor` only: `/control/peers/...` and `/api` passed every header of the browser's on, the key among them (second review, 1) | `supervisorProxy.ts` `browserKey`, `passToSupervisor` | `supervisorProxy.test.ts` "a read goes on with the browser's key as it came", "without a key, or with a header that is not one, nothing is added" |
| The pairing commands are not reached through a dashboard | `supervisorProxy.ts` (`admin` refused) | `supervisorProxy.test.ts` "the pairing commands ... are refused" |
| Nothing in `compose.agent.yaml` gives a container the supervisor's directory; of its variables only the address, for the dashboard | `compose.agent.yaml` | `box.test.ts` "no container gets the supervisor's directory or anything that acts on it"; `docker compose config` (below) |
| The supervisor's directory lies outside every directory the box mounts into an agent's container (ctl1, unchanged) | `config.ts` `dirRefused` | `config.test.ts` |
| The page keeps the key out of the address and never shows it; the link's code leaves the address at once and only fills the field (second review, 4) | `ControlPage.svelte`, `supervisor.svelte.ts` | live (below): the address after the link, the page's text |

## 3. Checked

- `npx tsc -p tsconfig.json --noEmit`: clean. `npm test`: 1,978 tests, 1,975 passed, 2 skipped, 1
  failed: a timing test of `src/body/cosmetics.test.ts` ("6g presenter on mineflayer's physics"), a
  different case of it in each of two whole runs, and in one of two runs of the file alone, with eight
  servers and their runs busy on the PC. `src/body/` is unchanged since before ctl1; nothing of this
  round is near it. `npm run check` in
  `pipeline/ui`: 0 errors, 0 warnings; `npm run build`: built.
- `docker compose -f compose.agent.yaml --profile run config` (reading): `agent` and `dashboard` have
  the same nine mounts, none of them the supervisor's directory; the dashboard's only supervisor
  variable is `SUPERVISOR_URL=http://127.0.0.1:8780`; the box's `BOX_OUT_PORTS` is `8768 8780`.
- Live on the PC, with a supervisor (port 8781, its directory in a temporary place) and a control
  service of my own (8791, temporary memory and registry), the real pool read only, nothing started,
  stopped or restarted, no click on Start, Stop or Restart:
  - the supervisor printed `http://127.0.0.1:8791/#/control/pair/<code>` and the code;
  - without a key, `GET /control/supervisor/state` through the control service: 401 with the line to
    pair; the admin token alone at the supervisor: 401; `/control/supervisor/admin/paired`: 400;
  - the page before pairing: "Pair this browser" with the field; the printed link opened in the
    browser: paired, the address `#/control/servers` (the code gone, history without it), the nine
    servers' cards, "paired" in the header, the key in `localStorage` and nowhere in the page;
  - the link's code once more: 403 (used); a new code from `npm run supervisor:pair`, five wrong
    tries (403 each) and then the right code: 403 (dead);
  - Unpair on the page (asked first): the key dropped, the supervisor's log "a browser unpaired
    itself", the page back on "Pair this browser"; a wrong code typed: "This code is wrong, used or
    expired. Ask for a new one: npm run supervisor:pair"; a new code typed in lower case with a
    space: paired;
  - `--list` named `browser-1` with its time; `--forget browser-1`: "Forgot 1 paired browser", and the
    page went back to "Pair this browser" at its next look; `--forget ../x` refused;
  - `paired.json` held the label, a 64-digit hash and the time; neither log held a 64-digit hex value;
    the supervisor's log names pairings and failed tries, never a code or a key;
  - afterwards both processes ended, the temporary directories removed, the box and server 9 as
    they were.

## 4. Not checked

- **An expired code, live**: waiting 10 minutes was left to the unit test (a clock of its own).
- **The box**: not restarted (runs are in it), so the box's dashboard was not paired; its Control page
  says the supervisor does not answer until the owner restarts the box once, when no run is in it.
- **Reading a key out of the dashboard's memory** from a container: not tried (see below).
- Several browsers paired at once, and a dashboard under `localhost` beside `127.0.0.1` (each is an
  origin of its own and pairs on its own; by design, not tried).

## 5. Holes in the design (said, not built around)

- **A key of a browser paired on the box's dashboard can be taken** (corrected after the second
  review). No memory needs reading: the agents' containers share the box's processes, network and
  user with the dashboard, so a program can end the dashboard's process and listen on 127.0.0.1:8770
  itself (an agent started while it is down takes 8770 by itself). Whoever listens there is the
  paired address: the open page sends its key with its next look, and a reload serves that program's
  page, which reads the key from the browser's storage. Reading the dashboard's memory is a second
  way; a user of its own for the dashboard closes neither the first nor, with the shared network, the
  page's address. **The printed link names 8770, which is the box's dashboard whenever the box is
  up.** Until the owner decides where the page that holds the key is served, pair and use the Control
  page on a dashboard of the PC on another port (`CONTROL_PORT=8790 npm run control`), and look at
  `--list` for a browser nobody paired. Before the second review a process in the registry could also
  serve a page under the dashboard's address (section 7, point 1).
- **Pairing can be blocked.** The pairing route needs no key and every dashboard reaches it (in the
  box, and on the PC through `host.docker.internal`), so a program can spend every code's five tries.
  Guessing a code is out of reach (2^40, five tries); paired browsers are not affected; a new code is
  `npm run supervisor:pair`.
- **"Never in clear on the PC" does not hold for the browser.** `localStorage` is kept in the browser
  profile on the PC's disk. Any page served under the dashboard's address can read it: since the
  second review that is the dashboard's own page and the overlay only; a peer's or the planner's
  answer comes back filtered and sandboxed (section 7, point 1).
- **The code can stay in the browser's list of visited addresses** (the link as opened). It is used
  once and dead after 10 minutes.
- **A label says nothing about the browser** (`browser-3` and a time): which one to forget is told by
  the time it was paired.

## 6. Outside this round's files

None needed: the shell, `app.css` and the kit are unchanged (the Control page reads its own part of
the address). The plan's table and the README are brought up to date at the merge.

## 7. After the second review

Two reviews read e613647. The pairing itself held; a key that passes through a dashboard in the box
can still be taken (section 5, first point), which the owner decides on. Fixed now, each with a test
that fails on e613647 (run there in a worktree of its own: the six tests of
`src/control/proxiedAnswers.test.ts` failed, and `src/supervisor/pairingReview.test.ts` cannot run
there, its functions being new):

| # | Found | Fixed | Test |
| --- | --- | --- | --- |
| 1 | `Peers.proxy` and the `/api` proxy sent an upstream's status, headers and body back unchanged, and every request header on. Any container can list a process (the registry is shared, an entry of another hostname is never probed): its answer, a page with a script or a service worker, ran under the dashboard's address, where the key is. "A process's own peers" compared the raw text (`%70eers` went two processes deep) | `src/control/answerFilter.ts`: of a peer only JSON, `text/event-stream`, `application/x-ndjson` (as an attachment) and `image/png`; of the planner JSON, its event stream and `application/octet-stream` (a package's schematic, as an attachment), which is what its routes send; no redirect; a fixed set of headers, always `X-Content-Type-Options: nosniff` and `Content-Security-Policy: sandbox`; anything else 502. `x-supervisor-key`, `cookie`, `authorization`, `origin`, `referer` never go on. The peers' refusal reads the first part decoded and not empty. The own trace download is an attachment too | `src/control/proxiedAnswers.test.ts` (a page, a service worker, a redirect: 502; JSON, a 404, the stream, a trace, an image: through, filtered; the headers that never go on; `%70eers` and `//peers`; the planner's three types and a page of it) |
| 2 | The page had no frame rule and no content policy | The page and its files: `nosniff` and `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'` (`PAGE_POLICY` in `server.ts`). The build has no inline script; the overlay and the fallback page have inline styles. JSON answers carry `nosniff` | `proxiedAnswers.test.ts` "the page and its files"; live: every view and the overlay, no violation in the console |
| 3 | `--forget` fell back to the file whenever `/admin/paired` was not a 200 and said "refused from now on", while a running supervisor kept the key | The file only when the connection is refused, said as "applies at the supervisor's next start"; another token, another answer or no answer in time: an error with what to do, nothing changed. A running supervisor reads `paired.json` again when its time or size changed | `src/supervisor/pairingReview.test.ts` (3, both) |
| 4 | `#/control/pair/<code>` paired with no click on every change of the address: a page elsewhere could spend a code's tries | The link's code goes into the field with a note; pairing waits for the click. A paired browser drops a link's code and says so | live: the field filled, nothing sent, the address clean, then paired by the click |
| 5 | A code was made and printed at every start | Only when no browser is paired, and only to a terminal; else a line names `npm run supervisor:pair` (`startupPairing`) | `pairingReview.test.ts` (5); live: started with its output to a file, no code printed |
| 6 | Every failed try was a log line (any container can scroll the terminal) | One line per code (and one while none is alive), and one when a code ends after five | `pairingReview.test.ts` (6); live: twelve wrong tries, one line |
| 7 | `pair()` returned before hashing when no code was alive | The same comparison against a dummy hash | `pairingReview.test.ts` (7) |
| 8 | A `paired.json` that could not be read for a moment made the next pairing write it anew with the new browser alone; labels were given again after a forget | "missing" (nothing paired) and "unreadable" (pairing and forgetting refused, 503, the code not looked at and not spent, the known browsers kept) are told apart; the file counts its labels (`next`), so none is given twice | `pairingReview.test.ts` (8, both, and the 503) |
| 9 | The record and docs/docker.md said more than holds | Section 2 and section 5 corrected (a forgotten key "at once"; the key header "alone"; the first hole needs no memory reading, a user of its own does not close it; the printed link points at the box's dashboard whenever the box is up), and docs/docker.md likewise | — |

Found live on the way and fixed: the first filter refused every status from 300 up, so a peer's 404
(its JSON) became a 502; only redirects are refused now (`proxiedAnswers.test.ts`, the 404).

The review's other findings, as they stand: twenty requests with the right code at once give one key
(the pairing is synchronous); a guess comes back as the same answer as no code; the admin token can
make a code and so a key (it is the PC's own, in no container). Not built, on the review's word: the
page served from the supervisor, and the pass-through removed; the owner decides that.

Checked after the fixes: `npx tsc -p tsconfig.json --noEmit` clean; `npm test` 1,992 tests, 1,989
passed, 2 skipped, 1 failed (the timing test of `src/body/cosmetics.test.ts` of section 3, again);
`npm run check` in `pipeline/ui` 0 errors, 0 warnings; `npm run build` built. Live, with a
supervisor (8781) and two control services of my own (8791 and 8792, one temporary registry, so the
second is a peer of the first), the pool read only: the supervisor started with its output in a
file printed no code; the state, a 404 and the event stream of the second through the first with
`nosniff` and `sandbox`; the page's policy on `/`; the link filled the field and sent nothing, the
click paired; Overview, Agents (the second process, its state and stream through the peer), Run
statistics, Usage, Settings, Build pipeline (no planner running: its 502s), the kit, Control and
`/overlay`: no content-policy violation in the console; twelve wrong tries, one log line;
`--forget browser-1` through the running supervisor, the page back on "Pair this browser"; with
the supervisor ended, `--list` from the file and a code refused with the line to start it. A trace
and a navigator's image through a peer need an agent process with a bot, which needs a server: they
are held by the unit test only.

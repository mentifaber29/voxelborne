# Round ctl1d: the first live test, and the card says when a start makes the container again

On the working branch `claude/ui-redesign-composition-a59675`, after ctl3 (`989e444`). Follows
[ctl1c](ctl1c.md). Two things: the first start and stop of a pool server from the page (server 9,
2026-11-26), and what that test found and this round built.

What "done" means: before Start is clicked, the card says whether compose makes the container
again and what that changes; a container that is as compose would make it says nothing; no value
that may not be shown reaches the page.

## 1. The live test (server 9, 2026-11-26)

One test was approved: start and stop pool server 9 from the page, by a supervisor of the test's own
(port 8781, a temporary directory, the box's dashboard read only), in a session of its own. Eight
servers ran with their locks held, which is the owner's limit for this PC; server 9 was a ninth for
about three minutes.

**First try, stopped before the first click.** The test compared what a start would apply with the
container: `compose.yaml` said `VIEW_DISTANCE` 12 (since 969162a), the container (made 2026-11-23)
had 10, so the start would make the container again, and its brief said to stop on any difference.
The card had shown nothing. The owner then said: yes, with view distance 12.

**Second try.**

| Step | From the page | Docker |
| --- | --- | --- |
| Start, a container there | toast "Server 9 is starting" after 1 s, the card "starting" after 2.5 s, the toast "is up" after 39 s, the card "up" after 47 s | compose removed the old container and made a new one; healthy after 37 s; the same `/data`, the world loaded, not made new |
| Stop | asked "Stop server 9? Its container is removed; its world stays on the disk and is there at its next start." (Cancel, Stop server; no "anyway"); the card "not created" after 6 s | the container gone after 3 s; the world untouched |
| Start, no container | the toast "is up" after 33.5 s, the card "up" after 41.5 s | healthy after 35 s; the world found, not made new |

The card (type, mods, difficulty, seed, lock free, memory 1.4 GiB, CPU), the Logs panel (102 lines
to "Done" and "RCON running"), the Overview's row ("9 up, free") and the Activity ("started a
server, server 9, ok 202"; "server-stop, ok 202, forced=false") agreed with Docker. No RCON was
sent. Server 9 was left as it was found, a stopped container (`docker stop`), now with view distance
12; checked afterwards here: its world there, no lock, every other container as before, no process
or directory of the test left.

**Start and stop of a server work from the page.** Not tried live: Restart (apply), a settings
change, a start that is refused, a forced stop, and anything of stages 4 and 5 (an agent, an eval, a
preset, the difficulty over RCON).

What the test found:

1. **The card did not say that a start makes the container again.** Built in this round (section 2).
2. **The memory check counts against Docker's total, not what is free.** It let the ninth server
   start: nine times 2.8 GiB plus 1.5 GiB fits 31 GiB, while the test measured about 3.6 GB free
   before and 2.6 GB with server 9 up (no swap used). The limit of eight servers is the owner's rule
   and is in no code. Not changed here.
3. **A container made by the page belongs to this checkout's compose.yaml.** compose writes the
   file and the directory it was called from on the container (`com.docker.compose.project.
   config_files`, `.working_dir`): server 9's now name the worktree the test's supervisor ran in.
   compose goes by the project's name, so `npm run servers:up` from the main checkout still finds
   it. Not changed.
4. **The card follows Docker late**: "up" 7 to 8 s after the toast (the page's look comes every few
   seconds and takes about 3 s with nine servers). There is no "stopping" state on the card, only
   the toast. Not changed.
5. Small ones: "Fabric with ServerReplay(at its start)" had no space (fixed here). After pairing by
   the link the page said "This browser is paired already; the link's code was not used", although
   that click was the pairing (by a typed code it did not); the header showed "paired" for about two
   seconds after the unpairing; the state's `health` of a stopped container is Docker's last answer
   ("unhealthy") while the card says "stopped". Those three are not changed.

## 2. What was built

**The question is put to compose itself.** A start of a container whose world is this checkout's is
`docker compose up -d`, and compose makes a container again when its hash of the service is not the
one it wrote on the container (the `com.docker.compose.config-hash` label). The supervisor asks for
that hash with the variables the start would give compose (`docker compose config --hash mc`:
compose.yaml, the supervisor's environment with `.env`, the server's wanted settings, its ports and
world), and compares. Checked against the real pool before it was built: for servers 1, 2, 4 and 9
compose's answer was each container's own label.

Only when the two differ, compose's resolved configuration is read (`docker compose config --format
json`) to name the variables whose value is not the container's. Both calls read; nothing is made.

- `src/server/dockerPool.ts`: `composeHash`, `composeVariables`, `variableChanges`; a container now
  carries its hash and its variables (`configHash`, `variables`).
- `src/supervisor/remake.ts`: `RemakeWatch` keeps compose's answers per server until what they
  depend on changes: compose.yaml and the `.env` beside it (each by its time and size; compose reads
  both itself at every call), the server's settings, its world's directory. A look at the pool comes
  every few seconds; after the first, it asks compose nothing. After a question failed, nothing new
  is asked for 30 s (counted from the failure), so a compose that hangs holds one look for its 10 s
  and not every look.
- `src/supervisor/supervisor.ts`: each server's `remake` in the state (`differs`, `changes`). When
  compose cannot say, nothing is claimed and the state's `problems` say so in fixed words (section
  5, point 6). **compose.yaml is read again when it
  changes** (`readCompose`): the mods and the defaults the supervisor gives compose are the file's
  as it is now, as compose's own reading of it is; before, they were those of the supervisor's
  start. Start itself is as it was: it waits for no question to compose.
- `src/supervisor/cardText.ts`: the card's line, with a test (the page takes it through
  `pipeline/ui/src/supervisor/describe.ts`, as it takes the addresses from `src/control/route.ts`).
- `src/supervisor/presetStart.ts`: a preset's plan says the same in its start line ("compose makes
  its container again for it (...)"), so the plan that is reviewed, and whose digest the start is
  tied to, names it.

**What the card says** (`ServerCard.svelte`):

| The container | The line |
| --- | --- |
| stopped, compose starts it, it differs | "Its next start makes the container again: VIEW_DISTANCE 10 → 12. Its world stays." The start's toast says it once more. |
| up, it differs | "Restart to apply: VIEW_DISTANCE 10 → 12." with the Restart button (before: only for the page's four settings) |
| as compose would make it | nothing |
| its world another checkout's (a start is `docker start`: as it is) | its own line, as before |
| no hash on it, or compose could not say | the page's settings as before ("Its next start applies: ...") |

A setting of the page is named as before ("difficulty", "ServerReplay") and its variable not once
more; the mods by what differs ("fabric-api 0.141.6 → 0.142.0, carpet added"); when the hash differs
but no variable does (the ports, the image's name, a variable compose.yaml lost), "what changed in
compose.yaml or .env since it was made". The seed of a world that exists is no reason to restart a
server that is up (the world keeps its own), but is said before a start that remakes the container
for it. The question before a restart names the same changes.

**No secret on the page.** A container's environment holds `RCON_PASSWORD`. Of a container's
variables only a digest is kept (an HMAC with a key made in each process and written nowhere), and
the value itself only for the variables of `SHOWN_VARIABLES` (type, version, mods, seed, difficulty,
view distance, players, memory and the like). Any other variable that differs is named without a
value ("RCON_PASSWORD (not shown)"), also one compose.yaml gets later. A shown value from
compose.yaml or .env passes the supervisor's list of secrets and is cut to 200 characters; the four
settings' values are given as they are, as the state has them already (section 5, point 5).

## 3. Checks

- `src/supervisor/remake.test.ts` (20 with section 6's), `cardText.test.ts` (9) and two more in
  `presetStart.test.ts`: the live test's case (made with 10, compose.yaml 12: said, and the start
  as it was), a container as compose would make it (nothing said, compose asked once for many
  looks), a hidden variable (named, the password in no answer), a password with a dollar sign, a
  long value cut and without a secret, a seed that holds a secret (given as sent, no answer differs
  by it), the mods given whole, a saved setting, compose.yaml or .env edited while the supervisor
  runs, compose.yaml's mods edited (read again; a broken file leaves the last good one), a container
  a start leaves alone and one that runs, the same directory written another way, one with no hash,
  compose failing (no claim, the reason once, nothing asked for 30 s, then again), the hash known
  but the configuration unreadable, compose's printed shape as recorded here, the test Docker's
  reading of the real compose.yaml (all 17 variables); the card's lines case by case; the preset's
  plan lines.
- The suites of the supervisor, the control service, the pool and the box: 343 tests, all pass
  (313 before). `tsc`, `svelte-check` (0 errors, 0 warnings), the page's build, the planner's 28 page
  tests.
- **Against the real pool, reading only** (a supervisor of this session's own on 8781, paired with a
  code; twice, before and after the review): nine containers, each as compose would make it: no line
  on any card, no problem, no false alarm. Then this worktree's `compose.yaml` was changed for a
  moment (`VIEW_DISTANCE` 14): within one look the eight running servers said "Restart to apply:
  VIEW_DISTANCE 12 → 14." with the Restart button, and server 9 "Its next start makes the container
  again: VIEW_DISTANCE 12 → 14. Its world stays."; with the file put back, every line was gone.
  Nothing was clicked; the pool was as before afterwards.

## 4. Limits

- **An image pulled anew** also makes compose remake a container; that is not seen here (compose
  compares a digest of the image it writes on the container, which is not the image's id as Docker
  shows it).
- **`.env` edited while the supervisor runs.** A variable the supervisor loaded at its start keeps
  that value for the notice and for a start alike (the process's environment goes before the file,
  for compose too), so the two agree; restart the supervisor to take the new value. A variable added
  to the file later reaches compose at the next start, and the notice asks compose again when the
  file changes.
- **A start of a coordinator-made container from the page was not tried live** (section 6): the
  rule that now lets compose start it is tested with the test Docker and was read against the nine
  real containers, none of which was stopped and started.
- Start does not ask before a remake: the line on the card is the notice.
- A variable the container has and compose.yaml no longer names is not named (the general line is
  given); with a setting named, another difference in the same variable is not named beside it
  ("ServerReplay" also covers a mod's version bumped with it).

## 5. After the review

Read by an independent reviewer before the commit (the change as it stood after section 3's first
run). No way found for a hidden variable's value, a digest or compose's resolved values to reach an
answer, nothing a browser sends reaches compose's arguments or environment beyond the four checked
settings, `config` writes and starts nothing, an unpaired browser causes no compose call, and the
hash is asked with the same variables as the start and the restart in all of `planStart`'s cases.
Fourteen points, and what was done:

1. **A variable added to `.env` while the supervisor runs** reached compose at the next start but
   not the kept hash: the card stayed silent. The stamp now covers the `.env` beside compose.yaml.
2. **compose.yaml's mods and defaults were those of the supervisor's start**: after the pins were
   edited, a start from the page brought the old ones back, and a container made elsewhere with the
   new ones was offered "Restart to apply" for a downgrade. compose.yaml is read again when it
   changes.
3. **A preset's plan did not say the remake**, and for a container a start leaves as it is it saved
   the preset's settings, started the server with nothing applied, and only the run's step refused
   it. The plan's start line says the remake. (The second half is gone with section 6: the only
   container a start leaves as it is has its world in another checkout, which the plan blocked
   already.)
4. **Start waited for compose** (an added question before the start was taken, whose answer no one
   read: the page's toast was fixed). Taken out: Start is as it was, and the toast says the remake
   from what the card already knows.
5. **Hiding secrets in a seed's text gave a guess its answer**: a seed is the browser's own text,
   and "[hidden]" in the change said that a guess sent as a seed held a secret. The four settings'
   values are given as they are; the state has them so already.
6. **compose's error text was given on** to the state's problems: an error of its `.env` reading can
   quote a line of that file. Fixed words now; only the name of a required variable is taken from
   compose.
7. **A question that failed by its timeout was asked again at once**, and a compose that hangs held
   every look for nine timeouts. The wait counts from the failure, nothing new is asked during it,
   and compose's read has 10 s, not 30.
8. **The old, false line came back when compose could not say** ("Its next start applies: ..." for a
   container a start leaves as it is). Gone with section 6: such a container is another checkout's,
   which has its own line whatever compose says.
9. **Restart was offered for a seed alone** on a world that exists. Not any more (section 2).
10. **The mods were cut to 200 characters before the card compared them.** Given whole.
11. **compose prints a dollar sign doubled**: a password with one in it was listed as differing
    whenever anything else did. Taken back when read (seen with a made-up value against the real
    compose).
12. **Long text ran out of the card and the question.** They wrap now.
13. Wording: an empty value reads "(empty)"; the settings panel's toast says "a start leaves its
    container as it is" where that holds. Left: the two cases of section 4's last point.
14. Tests added for all of the above that can be tested here (section 3).

**Found while looking at the real pool again, and fixed: a second tab took a new pairing away.** A
tab of the page without a key answers the supervisor's "not paired" by clearing the stored key, and
the storage is shared by every tab: with two tabs open, the one that had just paired lost its key
within seconds. Now only the key a look was sent with is forgotten; another key in the storage is a
pairing made meanwhile and is kept (`pipeline/ui/src/supervisor/supervisor.svelte.ts`). Seen live:
three tabs open, one paired, all three paired and stayed so; unpaired in one, and another asked for
pairing again.

## 6. The pool's rule: the same directory is the same, however it is written

The owner's word (2026-11-26), after the review's and the live test's finding: a start left every
stopped container the coordinator had made as it was. `planStart` (`src/server/dockerPool.ts`,
which `npm run servers:up` and the supervisor share) took a world for another checkout's when the
container's directory was not this checkout's letter for letter, and Docker gave those eight
containers' directory back as `C:/Users/...` while this checkout writes `C:\Users\...`. So the
page's Start was `docker start` for them: no setting of the page was ever applied, and a
compose.yaml that had changed was not either.

- **`sameDirectory`**: two paths name the same directory when they resolve to the same one: slashes
  either way, a slash at the end, and on Windows and macOS the letters' case. `planStart` and the
  state's `foreignWorld` both go by it (`worldElsewhere`), so the card and the start cannot
  disagree. Another directory is another checkout's as before: started as it is, never moved.
- **compose gets the directory as the container has it.** Its hash of the service covers that text:
  asked of the real compose, server 2's hash with `C:/...` was the container's and with `C:\...`
  another, so the same directory in this checkout's writing would have made compose remake every
  such container at its next start, for nothing. `planStart`'s plan carries the container's own
  writing; a server with no container gets this checkout's.
- With that, the field of section 5's point 8 (`keptAtStart`) and its lines on the card and in the
  preset's plan had no case left and are taken out again: a start leaves a container as it is
  exactly when its world is another checkout's.

What changes for the pool: `npm run servers:up` and the page's Start now start a stopped container
of this checkout through compose, whoever made it. As long as compose.yaml, .env and its settings are
what it was made with, compose only starts it; when they changed, compose makes it again (the world
stays), and the card says so before the click.

Checks: `sameDirectory` and a start of a container whose directory is written another way
(`remake.test.ts`: compose asked and started with the container's writing, a saved setting applied);
344 tests, `tsc`, `svelte-check`, the build, the planner's 28 page tests. Read against the real
pool: for each of the nine containers, were it stopped, the plan is compose with the directory as
the container writes it, and compose's hash for it is the container's own (it would be started as it
is). No container was stopped or started for it.

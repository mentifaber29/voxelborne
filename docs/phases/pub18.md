# pub18: the check before the task modes and the Benchmarks pages are published

Round of 2026-12-30. The owner (translated): "Go through all commits and changes once and see whether anything is missing or
otherwise, thoroughly, before I push into the public one."

## The case

The public repository stood at pub17. Since then `main` had 80 commits in 282 files that a publication takes, with about
29,000 added lines beside the Benchmarks pages' data: the task modes (the deep dark, the iron golem, the wither) with 14
scenarios and three packs, twelve rounds on the body that every task has (wood1, door2, door3, rise1, web1, creep1, ladder1,
nest1, down1, down2, path1, star1; pass1 and pass2 with the modes' rounds), and the Benchmarks part of the guide's site with 27
series of 1,284 whole runs. While the round ran, corner1 and breath1 came to `main` and were taken into it. A push that touches
`guide/` or `src/stats/` builds the site and publishes it by itself (`.github/workflows/guide.yml`), so the Benchmarks pages go
live with the push. The unit tests' workflow starts by hand only.

## What was looked at

- **Every added line by pattern**: names, accounts, addresses, home paths, machines, cloud names, keys, clock times, run
  folders named by their start, sentences that are not English. The export's own scan beside it.
- **Read in full**: the 36 new records and the roadmap's new entries; the README, the guide's changed pages and the six
  Benchmarks pages; `AGENTS.md`'s difference, statement by statement against the code and the data; the three packs; the
  site's code and its workflow. The site was built and its pages read as a reader gets them.
- **The series files**: every distinct value of every field of the 27 files. They hold models, days, seeds, outcomes,
  minutes, milestones, deaths, tokens and prices, and no label, path, name, commit or time of day. The prices of the Claude
  models were compared with their provider's price page; the other model's were not.
- **The code**: the 92 changed files of `src/` that are no tests, and the 85 new and changed test files, read in groups
  (corner1's and breath1's four after them), each for private things, for a file or setting that is named and missing, for a
  statement that no longer holds, and for faults a user would meet. A finding was checked in the code before it was written
  down here. The two packed places of recorded worlds that are new (`nest1-three-spawners`, `corner1-shaft`) hold block
  names and a line on where they are from.
- **The exported tree on its own**, unpacked into a folder outside the repository, on Linux with Node 22 and on macOS with
  Node 26: `npm ci`, the typecheck, the unit tests, the guide's site built with the guide's packages alone and the
  workflow's three settings, the dashboard's build, and the Python tests of `pipeline/` in an environment made new.

## Mended

One fault of the Benchmarks pages' figures; the rest is text.

- **A series' first and last day were each other's** (`seriesView` in `src/stats/benchmark.ts`). bench5 turned a series'
  runs to newest first, and the two days were still read off the list's ends. The four series whose runs span two days
  or more said "Runs made: 2026-12-13 to 2026-11-29"; the comparisons stood by a group's oldest day where the newest was
  meant, and the list of the search for a fast run by a series' last day where bench3 had its first. The days are sorted
  where they are read now, with a test. Read against the 27 files: the order of the series on the other pages is the same
  as before, one pair of comparisons changes places, and the fast runs' list is in the order of its ids' days again.
- **What the dashboard's dollar count leaves out** (`guide/models-and-cost.md`, the comment over `DEFAULT_PRICES`): the
  price list has one price for each kind of token, and Claude Haiku 5.5 costs five times as much in a call whose prompt is
  over 100,000 tokens. The comment said that the loop compacts at 100,000; it compacts once a call has reached them, so
  such calls are made. Reckoned over the 203 runs of that model in the series files, both ways with the files' own
  tokens: $43.64 as the budget counted and $62.09 at the provider's prices, 70 %. The count itself was mended after the
  owner's word, as a round of its own (llm5, below), and the guide says what holds since.
- **The format's page** (`guide/benchmarks/data.md`) names the fields its table had left out (`provider`, `personality`,
  `spawnCheck`, `allowedDeaths`, `costDollars`) and the three options that set a title, a remark and the code's version.
- **Two texts of tests** that were of an earlier day: a test's name in `src/eval/deepDark.test.ts` (two scenarios; four
  are asserted) and a comment in `src/eval/eval.test.ts` (the deep dark's two; ten, and the wither's two).
- **The owner's words in German** in two records, now translated and marked: `wither1.md` (section 7b), `wood1.md` (section 2).
- **Run folders named by their start**, which carry a time of day, in `wither1.md` and `star1.md`: the runs are named by
  scenario and day now. No record published before names such a folder.
- **Files that are not in the repository** named by path (`door2.md`, `rise1.md`, `ladder1.md`): the path is gone and the
  text says that they are not here.
- **A time of day and what else ran on the machine** in `nest1.md`.
- **"(translated)"** where the owner's words stood quoted without it: `golem1.md`, `mode3.md`, `mode4.md`, `mode5.md`,
  `mode8.md`, `pass1.md`.
- **Slips against a record's own table**: `mode4.md` (which of the 18 runs were warned; a warning at 2 s in seven of the ten
  runs at city C, not in every one), `mode8.md` (a section's number; which three runs were not run), and in the roadmap the
  golem's mended case (0 lost in 7) and the place of the newest entries, which broke the list.
- **The guide's page on tasks** says of the wither what `AGENTS.md` said already: it breaks the blocks around it, and one
  that outlives a failed fight stays in the world.
- **`AGENTS.md`**, where the code does more than it said: `woodReserve.ts` in the map of the body (wood1 had no line); the
  standstill watch's part of star1; that rise1's way through a sea's bed and its stage straight up are every climb's; that
  nest1 holds for `mc.collect` and that `leave_nest` cuts a skill inside a nest. And as known gaps, what the reading found
  and a line can say: a mode given by its words alone where no model routes the task, a mode's rules kept by the body after
  its task, a golem of another's hands, the wither's skill outside the overworld.
- The labelled tasks in German in three series files (`golem1`, `mode1`, `wither1`) are test data and stay, as the router's
  series has had them since the first publication.

Left as they are, on purpose: the records' "nothing of it is in `main`" and their words on the setting `BRAIN_MODES` (the
state of their day; `AGENTS.md` and mode13 say what holds now), and commit ids and branch names, which older records have too.

## Found and not mended

Faults and gaps in code, each read in the code and none run. A mend would change what the bot does, or lies in the body's
code, which this round left alone: they are rounds of their own. The owner read the list before the publication and
decided the first of them ("After the owner's answers", below); what is marked so is no longer open.

**In what every task has**

- **mode11's slide down a ladder in pass1's walk** (`src/body/sneakWalk.ts`, `slidesDown`): the sneaking walk lets the sneak
  key go for a ladder's way down. `mc.sneakTo` leaves out a ladder that would be heard; the walk of every task in a city's
  zone (`cityPass.ts`, with digs) has the slide and not that check. mode11's record says a task without the mode has the body
  it had. Left as it is (below).
- **A mode by its words** (`routeByRules` in `src/brain/router.ts`, the words in `src/core/taskModes.ts`): where the router's
  call failed, or with `BRAIN_ROUTER=rules`, "Mine 12 diamonds and keep out of the ancient city." gets the deep dark's mode,
  and with it the city's zone off: the opposite of what it asks. Before the modes a failed call could only add building
  tools. Now in the known gaps, and left as it is (below).
- **A mode after its task** (`src/brain/loop.ts`): the body is told a task's modes at the task's start and keeps them until
  the next task; an agent that waited after a task of the deep dark had the city's zone off still. Mended in mode14.
- **nest1's words for a spawner already gone** (`src/body/spawners.ts`): where the block is no spawner any more when the
  body gets to it, the model reads "broke ... with the pickaxe in 0.0 s".
- **path1's watch is never stopped** (`src/eval/runner.ts`, `watchSearches`): an eval of several runs in one process keeps a
  timer and each ended run's bot until the process ends. An eval's only.
- **The spending limit counted a long prompt at the short price** (`costOf` in `src/control/price.ts`): for Claude Haiku
  5.5 a dollar limit was passed by about four tenths before it ended a task (above). The series' format had the second
  price already (`long`); the dashboard's price had not. And the list had no price for three models the Benchmarks pages
  show runs of (claude-opus-5-6, claude-sonnet-5-6, claude-fable-5-2): with those a dollar limit counted tokens only.
  Both mended in llm5.
- **A series file's free text** is published as the run had it or as it was typed: the task's words, the model's and
  the provider's name as configured (an entry of `llm-providers.json`, a local model's file name), and a death's label,
  which is the text after "by" in the game's message: a mob, and a player's name where a player killed the bot. The 27
  files hold none of that (mobs only; two deaths by the warden's boom read `a_sonically-charged_shriek`). The export's
  header says "no name"; nothing checks it.
- **`npm run stats -- export`**: the id of `--set` is checked for its form only after the file of that name was read (a
  made-up id writes nothing and reads a `.json` elsewhere); and a statistics file on another drive than a batch's folder
  counts as lying in it on Windows (`path.relative` gives an absolute path there), so that batch's stopped runs would go
  into the series.

**In a mode's skill** (each in a test phase)

- `mc.buryWarden`: the kit is counted over every colour of wool and over sand, red sand and gravel together, and the trap is
  built of one of each (`sandTrap.ts`, `sandTrapPlan.ts` `trapNeeds`): with a mixed kit the ring ends `missing_item` with the
  warden called. The phase "buried", under which the reflex tick ends early, can outlast its task by up to six minutes
  (`trapPhase.ts`).
- `mc.fightGolem`: the weapon is asked for after the golem is built; iron blocks are crafted for the first plan of three
  only (`golemBuild.ts`).
- `mc.fightWither`: a second skull's withering while the first lasts is reckoned from the first one's start, so no milk is
  drunk for it; the pack's "call again, it goes for the star alone" holds for a star in sight when the call ended, and for
  another the second call asks for the whole kit again.
- The scenarios `ac1-warden` and `ac5-warden-called` take a sculk catalyst carried for the kill, and a city's chest can hold
  one; `ac5`'s goal alone does not say that a death ends the run.

**In the server tests** (none was run)

- Three files switch the game's own spawning of mobs off for their arena and do not switch it on again
  (`sensorsPass2.itest.ts`, `spawnerHeldMode12.itest.ts`, `nest1.itest.ts`; the others that do set it back in `after`): in a
  run of all files the ones after them on that test server have no natural mobs until a file sets the rule itself. A test
  server's only. Of the same kind: `nest1.itest.ts` ends with its knobs in the line's state, and `witherFightWither1.itest.ts`
  leaves its last fight's ground loaded by force.
- Asserts that cannot fail in files whose word is "read the lines, not the green" (`sandTrapMode6.itest.ts`,
  `deepDarkStartMode7.itest.ts`), knobs set before the `try` that puts them back (`quietWayMode5.itest.ts`,
  `wardenRunMode5.itest.ts`), an `after` that throws when no server was reached (`chestShieldMode11.itest.ts`,
  `wardenRunMode5.itest.ts`), and a fixed wait of nine seconds before chunks are asserted loaded (`cityDepthMode8.itest.ts`).

**Comments** that no longer held or were not as the rules have them, mended in the round's second part, comment lines only:
`cityPass.ts` (12 for `LOUD_CLEAR`'s 14), `taskMode.ts` and `loop.ts` ("a mode ends with its task": true since mode14),
`witherFight.ts`'s header (two golems; one since wither1b), `api.ts` (`sneakTo` "nothing dug, no block placed"; `fightGolem`
without `fight: false`), `router.ts` (`BRAIN_ROUTER=rules`: "no routing at all"), `src/eval/scenarios/deepDark.ts` and
`wither.ts` on what a scenario's `modes` is (the label since mode13); two words of the owner left in German in
`woodReserve.ts`; the owner's words without "(translated)" in three headers of the deep dark's files and in two server
tests' (`sandTrapMode3.itest.ts`, `golemStandsGolem1.itest.ts`); a comment in `sandTrap.test.ts`, the counts in
`mode1.series.ts`'s header, a header's order of probes in `chestShieldMode11.itest.ts`, and in two older files that the
difference touched (`webDigs20e3.itest.ts`, `dayUp14w.itest.ts`) a header's command that named a pool server, which a
server test refuses since fw1.

Left, being code or text that is printed: the knobs `DOWN1`, `MODE5` and `PASS1_STEP`, read without the trim the others
have; a test's name in `cityPass.test.ts` (a case it does not try); a printed "1 west" for a cell to the east in
`sandTrapMode6.itest.ts`.

## After the owner's answers

The owner read the list above and answered it (translated), and the export was staged a second time from what follows.

- **"Haiku should count correctly."** Round llm5 (`docs/phases/llm5.md`): the budget counts a call whose prompt is over
  100,000 tokens at the model's prices for such a call, and the three newer Claude models have a price.
- **A mode after its task**: "It would be better if the bot gave it up again once the task is reached", with the question
  whether the bot is then unsafe on its way out of a city. Round mode14 (`docs/phases/mode14.md`): the modes end with the
  task's run, and the body then has the rules of every task, which took eight of eight runs out of a city unwarned.
- **A mode by its words**: the owner asked whether it can stay, the router's call being a standard function: where it
  fails, the rest fails too. It can. The one case that is nobody's failure, `BRAIN_ROUTER=rules`, is a setting somebody
  chose, and the known gaps say what it does.
- **The slide down a ladder in every task's walk**: the owner asked what is wrong with it where it holds everywhere as the
  normal behaviour. Nothing: before mode11 that walk hung on the ladder until its time was over. What is left of the
  finding is that the walk of a task without the mode takes a ladder a sensor hears without looking for another way first.
- **The German words** in `woodReserve.ts` are translated, and with them the comments listed above were mended. The
  difference of `src/body` in that part is comment lines only.

While the round went on, corner1's and breath1's server tests were run by their own rounds (three commits of tests and
records; the code of both fixes is as it was read here). Their records and `AGENTS.md` were read again.

Then the owner asked for a server test and a run with a model of the two changes before they are published (translated:
"so that everything is complete"), and the export was staged a third time from what follows. Both are in their rounds'
records: llm5's count against five real calls of the model, two of them with a prompt of about 130,000 tokens
(`src/control/llm5.series.ts`), and mode14's body in a real ancient city on a test server, with no model and in one run
of two tasks with one (`src/eval/taskEndMode14.itest.ts`). Neither found a fault in its round.

## Checks

The tree as the round leaves it, unpacked into a folder outside the repository and run there with nothing else.

- **Linux, Node 22** (a container on an arm64 machine; what the two workflows do): `npm ci` clean. The typecheck clean with
  the heap a public runner gives it (4,144 MB at 16 GB of memory). The unit tests: 6,510, of which 6,502 pass, 5 are skipped
  (one for want of git in the container) and 3 fail, three of clean1's digests. The guide's site built as its workflow
  builds it, with the guide's packages alone and the workflow's three settings. The dashboard built.
- **macOS, Node 26**: the typecheck clean; the unit tests 6,510, 6,502 pass, 4 skipped, 4 fail, clean1's four digests.
- **clean1's digests** fail on an arm64 machine on the published code too (`nest1.md`, section 9). The digest tests, the
  modules they read and every lock file are the same, byte for byte, as in the published commit whose run of the workflow
  (Linux on x64, Node 22) was green.
- **The site** as built: 23 pages in the sitemap, the search engine's verification file, the downloads `benchmarks/runs.json`
  and `runs.csv`; 27 series, 1,284 runs, 53 that finished the game, the fastest in 2 h 43 min.
- **The second part** (after the owner's answers; macOS, Node 26): the typecheck clean; the unit tests 6,513, of which 6,505
  pass, 4 are skipped and 4 fail, clean1's four digests as before; the dashboard's type check clean. The guide's site built
  again from a copy of the files with the guide's packages alone: 23 pages, the two downloads byte for byte what they were,
  and every dollar figure of the Benchmarks pages the same. Then on Linux with Node 22, the tree as it was staged before this
  line was written: `npm ci` clean, the typecheck clean, the unit tests 6,513, of which 6,505 pass, 5 are skipped and 3 fail,
  the same three digests.
- **The third part** (after the owner's word for a server test and a run with a model; macOS, Node 26): the two new
  files are a server test and a series, which the unit tests do not run. The typecheck clean; the unit tests 6,513, of
  which 6,505 pass, 4 are skipped and 4 fail, clean1's four digests as before. The server test's two probes without a
  model passed in each of three worlds once their check held for both ways the walk ends; the series and the run with a
  model passed once each (`docs/phases/llm5.md`, `docs/phases/mode14.md`).
- **Python**, on the tree of bench6 (`pipeline/` has not changed since): 931 tests, 930 pass and 1 fails, the road test that
  the records have named since w8.

## Open

- **The typecheck's memory.** In a container of 7 GB the typecheck ended "heap out of memory": Node 22 gives a process 2,096
  MB of heap there, and the typecheck uses about 2.5 GB (2.4 GB on the last published code). A public runner has 16 GB and
  passes; a machine with less memory needs `NODE_OPTIONS=--max-old-space-size=4096`. Now in the known gaps.
- The unit tests were not run on x64 in this round: the three digests are shown green only by the files being the same as
  the published ones. The workflow, started by hand after the publication, runs them there.
- The round's server test and its runs with a model are those of llm5 and mode14 alone (their records): everything else
  of the check reads and builds. corner1's and breath1's server tests were run by their own rounds while this one went
  on, and their records have the figures.
- The ids of the runs in the series files are the first eight hex digits of a hash of each run's start in milliseconds: who
  knows a run's start to the millisecond can tell which run it is. Nothing else leads back from an id.

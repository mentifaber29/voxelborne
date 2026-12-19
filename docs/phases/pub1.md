# pub1: the public copy, and no owner's path, host name, hardware id, player name or cloud project in the code

2026-12-19. The owner's word (translated): check the whole repository once more so that it can be published, not
as this repository but as a new public one with only what is needed and without git history; check it for
information that is not to go public, and that the documentation is current and accurate, with several agents.
And: "There should be no private information, names, paths or anything else in it, and everything in the project
adjusted to that; the Markdown files of the rounds can stay, since the code cites them often." The author is named
by the owner's pseudonym alone, as `LICENSE` and the README already do.

## The way

- Reviewers, one per topic: secrets; private data; records and names; licences; the settings and `.env.example`;
  the guide (three parts); `AGENTS.md` (three parts); the setup skill; the pipeline's documents; later the kept
  records, by people, machines and content. Each finding was given to a second reviewer that read the files itself
  and tried to refute it before it counted. What held was mended in the rounds below; what is a decision of the
  owner's or a bug of the code was listed for the owner, not changed.
- The public repository is made from this one's files, not from its history: the tracked files of the last commit,
  with LF line ends, into a new directory with a new repository of its own and no commit; its first commit is the
  owner's.
- Not published: the coordinator's working notes (`docs/coordinator-memory/`), its two hand-over notes
  (`docs/handoff-coordinator.md`, `docs/handoff-windows.md`) and four folders of scratch tools of single rounds
  (`tools/endbow1/`, `tools/fort1/`, `tools/sea1/`, `tools/toss1/`). Everything else of `docs/` is published:
  the rounds' records, the plans, `DEVELOPMENT.md` and `docker.md`.

The rounds: env1 (`.env` holds what a start needs), pub1 to pub1c (the code; pub1c: the scratch tools that are not
published, said so where the code cites them), pub1d to pub1h (these records; the public copy's checks, and again after
origin/main moved; the owner's answers), pub2 (the records' paths and names), pub3 and pub3b (the notices of the code
written again and of the data it was made from), pub4 to pub4c (`AGENTS.md`), pub5 and pub5b (the README and the guide),
pub6 (the setup skill), pub7 (the pipeline's documents and the texts of the code they name), pub8 to pub8e (clock times
out, run labels made of start times renumbered), pub9 to pub9h (the records and the comments in English and without
clock times), pub10 to pub10c (the game's behaviour in the project's own words), en1 (the small model's instructions
with English examples, measured), clean1 and clean1b (files written anew from a description) and pub11 (LF line ends in
every checkout).

## pub1: the code and the recorded world pieces

- **The world pieces** (`src/**/fixtures/**/*.json.gz`, 208 of 302): their provenance line `from` held the paths they
  were made from, with the home directories and scratch folders of the machines they were made on. Now a path below
  the checkout, a scratch copy by its last parts, a home directory as `~`. Only `from` changed; every block is the same.
  `regionSite.ts` writes a region folder by its last three parts and `replaySite.ts` a recording by its file name
  (also from a path typed with backslashes), so a new piece holds none either.
- **The machines**: the host names and the hardware id of ct44's case (`src/core/machine.ts`, its test,
  `src/server/lock.test.ts`, `src/control/registry.test.ts`, `docs/phases/ct44.md`) are made-up values of the same form.
- **The owner's player name** (`worlds21h.test.ts`, `own1.test.ts`, `lately.ts`, the records mem1 and seat1): a neutral
  name. The two series that keep player names out of their model calls (`pillarBack25a2.series.ts`,
  `stuck.series.ts`) read the names to hide from `SERIES_HIDE_NAMES` (`.env` or the shell) instead of the code.
- **The cloud's project** in `src/cloud/plan.test.ts`: a made-up one where a value is the project's (bucket, service
  account, flags). `tools/cloud/watch_batch.py`'s default bucket was one project's; now it follows the CLI's rule
  (`CLOUD_BUCKET`, else `<project>-runs`; `.env` read too, the shell wins).
- `tools/coordinator/README.md` without the machines' history; its example a series, since a server test on a pool
  server is refused since fw1.
- `.gitignore`: copies of `.env` (`.env.local`, `.env.bak`; `.env.example` stays tracked) and a coding tool's local
  folder.

## pub1b

The machine tests' router-made host names had kept their real prefixes (pub1 had changed only their domain): made up
too, in the same five files.

## Checked

- `npm run typecheck`; the touched unit tests and the 190 test files that read world pieces (1,365 tests): all pass.
- After pub1b: the machine, lock and registry tests, 15 of 15.

## The public copy

Made with the export script on 2026-12-19 from the commit that adds this section (pub1e: the files of clean1b's
`059ff988` with this section, pub10.md's Checked and the roadmap's entry filled in): 3,848 files, the 153 of the paths
left out not among them, LF line ends, three of them executable (`cloud/vm/*.sh`), in a new directory beside the
checkout with a repository of its own: everything staged, no commit, no remote.

Checked on a copy made the same way from `059ff988` (Windows 11, Node 24.11.1):

- `npm ci` (139 packages) and `npm run typecheck`: clean.
- `npm test`: 6,259 tests, 6,244 pass, 5 skipped, 10 fail. Eight of the ten fail the same way on the code of before the
  publication's rounds in such a copy on that machine: Windows' PowerShell and processes, and long tests that run out of
  time there (`lavaHandover10z`, `vines19f5` twice, `magmaColumn8h`, `managers` twice, `runDescription`'s PowerShell
  line, `veinFloor13b`). The other two (`trail25e`, `swim`) pass when their files are run alone: the machine had other
  work at the time. A checkout with Windows line ends fails about seven more, on the code of before as well.
- The guide: `npm ci` and `npm run build` with its dead-link check: clean.
- The dashboard (`pipeline/ui`): `npm ci`, `npm run build` and `npm run check`: clean.
- The last scans over every published file: private data (names, handles, addresses, home paths, host names, cloud
  ids, the project's earlier names): only the pseudonym in `LICENSE` and the README, and made-up values in tests; no
  German word; the game's names as pub10.md, section Checked, says; each record that names a path left out says that
  it is not published.

Not run: the server tests and the evals (no Docker on that machine), the series with a model other than en1's (en1.md),
the pipeline's Python tests (no Python 3.12 there), and Node 22, which the CI uses.

## After origin/main moved (pub1f)

Two commits came to origin/main after the copy was made: ov5, line for line this branch's, and ov6 (the boss bar in the
overlay). They were merged into the branch, `AGENTS.md` was brought in step with ov6 (pub4c), and the copy was brought
to that state: 3,852 files, its index the same as a new export's of the merged commit.

- ov6's files went through the rounds' scans: no private data, no German, and of the game's names only the client jar
  that is read at run time and a field name of minecraft-data. Its record keeps its places in the recording (hours,
  minutes and seconds from the recording's start): no clock times.
- On the copy again: `npm run typecheck` clean. `npm test`: 6,264 tests (five new ones, ov6's), 6,253 pass, 5
  skipped, 6 fail: five of the eight named above (`lavaHandover10z`, `vines19f5` once, `managers` twice,
  `runDescription`'s PowerShell line) and `trail25e`, which passes when its file is run alone. The guide's build
  clean; the dashboard's build and check clean. `npm ci` was not run again: no lock file changed.

## The owner's answers (pub1g)

The owner answered the report's open points on 2026-12-19:

- The dragon count stands: at least 40 kills as of 17 December 2026.
- The pipeline's 3D viewer, the dashboard's palette and the table of block colours are the owner's own work. The
  comments that named a private repository or a tool of it as their source (`geometry.py`, `responses.py`,
  `viewer.ts`, `app.css`) say what the thing is and name no source (pub1g, pub1h: the owner's word, "reword it
  neutrally, with no reference to private repositories", translated); the planner's schema file and the UI's types
  follow the one docstring among them, changed by hand as their generators write them.
- The public repository is named voxelborne, as the package is.
- `MC_VERSION` stays 1.21.11; the profiles keep their words.
- The dependencies under MPL-2.0 and PSF-2.0 are accepted: npm and pip install them, and the repository holds none of
  their files (`AGENTS.md`, section 13).
- Text files are checked out with LF on every system (pub11).

The copy was brought to the commit that adds this section, its index the same as a new export's. On it: the
dashboard's build and check, the guide's and the setup skill's tests and the private-data scan again, all clean; the
whole suite was not run again (comments, the attributes file and Markdown changed since its run). Not run: the
pipeline's test that holds the schema file to the service (no Python 3.12 there); the docstring's text as the schema
has it was read with Python's own `inspect.cleandoc`.

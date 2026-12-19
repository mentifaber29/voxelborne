# Tools for reviewing a round

Small tools of the project's development: they review a round (section 12 of `AGENTS.md`) and make the runs that are
counted for it. They work on Windows, macOS and Linux.

- `lockrun.ts <server> <label> [--limit <minutes>] -- <command...>` (`npx tsx tools/coordinator/lockrun.ts ...`): runs a
  command under a pool server's lock, waiting while another job holds it. It is for a series file or a scratch tool on a
  pool server: the agent and the eval take their server's lock themselves, and the server tests run on test servers of
  their own (`npm run test:file -- <file>`; a direct `tsx --test src/body/<x>.itest.ts` on a pool server is refused).
  `--limit` kills the command and everything it started once it has run that long (exit code 124), so that a hung
  command frees the server: `lockrun.ts 3 my-series --limit 60 -- npx tsx src/body/<x>.series.ts`.
- `gate.mjs <label> [log]`: the CPU gate before a counted run. It waits for three checks in a row, 20 s apart, with the
  CPU 50 % idle or more and the probe at 25 or more.
- `cpuprobe.mjs <minutes>`: the probe alone, one line every 10 s.

Reviewing a round:

1. Make a frozen snapshot of its commit: `git archive <commit> | tar -x -C <dir>`, then a `node_modules` link (on
   Windows: `mklink /J`) and a copy of `.env`. `git archive` writes the commit into `src/stats/archived-version.txt`
   (`.gitattributes`), so a run from the snapshot knows the code it came from.
2. In that snapshot, run `npm run typecheck`, `npm test` and the touched topic's server tests
   (`npm run test:file -- <file>`).
3. Make the counted runs behind `gate.mjs`.
4. Write a "Review (coordinator)" section at the end of the round's record `docs/phases/<id>.md`.

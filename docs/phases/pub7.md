# pub7: the pipeline's documents and the code texts they name, checked against the code

2026-12-19, for the public copy (pub1.md). A review of the pipeline's documents, with a counter-review, and the reviews
of the reference, the dashboard and the cloud found sentences that no longer said what the code does. One mender
changed them in 47 files: 36 under `pipeline/`, and `.gitignore`, `compose.yaml`, `src/body/reflexes.ts`,
`src/brain/cli.ts`, `src/cloud/cli.ts`, `src/core/stuck.ts`, `src/eval/agents/brainAgent.ts`,
`src/server/ensureServer.ts`, `src/supervisor/runDescription.ts` with its test and `src/supervisor/types.ts`. In the
same files German, clock times and notes of usage limits went (pub8, pub9).

## What changed

- `pipeline/.env.example`: the survey's limit is the code's default again; the ceiling of 48 is commented out, with a
  line that there is none unless set; the composer's key is `PIPELINE_PLANNER_LLM_API_KEY`, else the provider's
  variable of the process's environment (not of a `.env`).
- `pipeline/README.md`, `pipeline/AGENTS.md` and the contract (`building-inference-v1.yaml`): what `--provider
  anthropic` writes (a drafter of that provider and no composer), whose keys the services read, the maps of files, the
  planner as a client of the world API as the agent is, the tools that are left; the contract names its settings and
  has no `snapshot` event.
- Texts of the Fabric mod that is no longer in the repository: the planner's blocked reasons and the dashboard's tip
  for the survey say what a user meets now. The two generated schema files (`pipeline/ui/openapi.json`,
  `api-schema.d.ts`) were mended by hand to the route's docstring, as FastAPI cleans it.
- The dashboard's package says `"license": "MIT"`.
- `src/cloud/cli.ts`: its header lists `start` and `more`; `--dashboard` says what it forwards and that nothing on the
  VM answers there yet.
- `src/core/stuck.ts`, the reflexes' comment and `brainAgent.ts`: the body's `reaction_loop` reaches no trace.
- **One change of behaviour**: an agent's run of the Control page sent with no bots joins under the default name
  (`DEFAULT_BOT_NAME`) instead of being refused; an empty list sent on purpose is still refused
  (`runDescription.ts`, a unit test beside it).

## Checked

`npx tsc --noEmit` clean. Ten test files, 111 of 112: the one is `runDescription.test.ts` "review 4" (PowerShell's
execution policy on the machine of the check), as at the base. `npx tsx src/brain/cli.ts --help` and the cloud's
`--help` print the changed lines. Every changed Python file parses as Python 3.12 and the contract parses as YAML;
`pytest` and the dashboard's build did not run (no Python 3.12 and no `node_modules` of `pipeline/ui` there).

## Left as follow-ups

- `pipeline/tools/walk_audit.py:70` reads `pipeline.sqlite3`; the service writes `inference.sqlite3`.
- `src/brain/town/townSide.ts:131` and `src/server/rconRelay.ts:159` take an empty `MC_SERVER=` as server 0.
- `.gitignore`: the four patterns of the removed mod's Gradle build (`.gradle`, `/build`, `run`, `run-data`); the
  unanchored `run` ignores every directory of that name.
- Whether `npm run cloud -- ssh <vm> --dashboard` is dropped or refused while nothing answers there.
